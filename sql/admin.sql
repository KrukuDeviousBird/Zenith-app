-- Zenith: sekcja Admin (konsola SQL i edytor tabel).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcja czy_admin()).
--
-- Jak to działa:
--  * konsolę odblokowuje JEDEN z dwóch PIN-ów (drugi na wypadek, gdybyś zapomniał pierwszego),
--  * PIN-y są zapisane tylko jako skrót bcrypt (pgcrypto) i sprawdzane w bazie, nigdy w kodzie strony,
--  * po poprawnym PIN-ie baza wydaje token sesji ważny 15 minut od ostatniego zapytania,
--  * 5 błędnych PIN-ów z rzędu = blokada konsoli na 15 minut,
--  * zapytania wykonuje funkcja admin_sql(): tylko admin, tylko z ważnym tokenem, z dziennikiem.
--    Działa z prawami właściciela bazy (omija RLS), więc widzi i zmienia dane wszystkich użytkowników.
--  * Zapomniałeś obu PIN-ów? SQL Editor: delete from admin_piny;  i ustaw nowe w aplikacji.
--  * Kod awaryjny (bypass): wpisany w zablokowanej konsoli (zamiast PIN-u) zdejmuje blokadę 15 min.
--    Maks. 3 próby kodu na jedną blokadę; potem nawet dobry kod nie działa, aż blokada minie.
--    Zmiana: polecenie /bypass w odblokowanej konsoli. Zapomniany: SQL Editor -> delete from admin_bypass;

create extension if not exists pgcrypto with schema extensions;

-- ===== 1. tabele (bez polityk dla klienta: dostęp tylko przez funkcje poniżej) =====
create table if not exists admin_piny (
  nr smallint primary key check (nr in (1, 2)),
  hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists admin_bypass (
  id smallint primary key default 1 check (id = 1),   -- jeden kod
  hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists admin_sesje (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  nr_pinu smallint,
  wygasa timestamptz not null
);
-- zgoda na zmianę PIN-ów / kodu awaryjnego po potwierdzeniu obecnym PIN-em / kodem (admin_potwierdz), ważna 2 min
alter table admin_sesje add column if not exists zgoda_rodzaj text;
alter table admin_sesje add column if not exists zgoda_do timestamptz;

create table if not exists admin_proby (
  user_id uuid primary key,
  bledne int not null default 0,
  blokada_do timestamptz
);
alter table admin_proby add column if not exists bypass_proby int not null default 0;

create table if not exists admin_dziennik (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  czas timestamptz not null default now(),
  zapytanie text not null,
  tylko_odczyt boolean not null,
  ok boolean not null,
  wierszy int,
  blad text
);
create index if not exists admin_dziennik_czas_idx on admin_dziennik (czas desc);

alter table admin_piny enable row level security;
alter table admin_sesje enable row level security;
alter table admin_proby enable row level security;
alter table admin_bypass enable row level security;
alter table admin_dziennik enable row level security;
revoke all on admin_piny, admin_sesje, admin_proby, admin_bypass from anon, authenticated;

drop policy if exists "dziennik_admin" on admin_dziennik;
create policy "dziennik_admin" on admin_dziennik for select to authenticated using ((select czy_admin()));

-- ===== 2. stan konsoli: czy PIN-y są ustawione, ile prób zostało, czy trwa blokada =====
create or replace function public.admin_stan()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_p admin_proby;
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  select * into v_p from admin_proby where user_id = auth.uid();
  return json_build_object(
    'piny', (select count(*) from admin_piny) = 2,
    'bypass', exists (select 1 from admin_bypass),
    'blokada_do', case when v_p.blokada_do > now() then v_p.blokada_do end,
    'pozostalo', case when v_p.blokada_do > now() then 0
                      when v_p.blokada_do is not null then 5
                      else 5 - coalesce(v_p.bledne, 0) end);
end $$;

-- ===== 3. odblokowanie PIN-em albo kodem awaryjnym (zwraca token sesji) =====
-- Kod awaryjny odblokowuje konsolę zawsze, także w czasie blokady (wtedy zdejmuje ją przy okazji).
-- Nie rzuca wyjątków po zliczeniu próby (wyjątek cofnąłby licznik), tylko zwraca JSON.
create or replace function public.admin_odblokuj(p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_nr smallint;
  v_p admin_proby;
  v_bledne int;
  v_blokada timestamptz;
  v_token uuid;
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;

  select * into v_p from admin_proby where user_id = auth.uid();
  if v_p.blokada_do > now() then
    -- blokada: działa tylko kod awaryjny, maks. 3 próby na jedną blokadę;
    -- dobry kod zdejmuje blokadę i od razu odblokowuje konsolę
    if v_p.bypass_proby < 3 and exists (
        select 1 from admin_bypass where hash = extensions.crypt(coalesce(p_pin, ''), hash)) then
      delete from admin_proby where user_id = auth.uid();
      delete from admin_sesje where user_id = auth.uid() or wygasa < now();
      insert into admin_sesje (user_id, nr_pinu, wygasa)
        values (auth.uid(), 0, now() + interval '15 minutes')
        returning token into v_token;
      return json_build_object('ok', true, 'token', v_token, 'nr', 0, 'bypass', true, 'zdjeto', true);
    end if;
    update admin_proby set bypass_proby = bypass_proby + 1 where user_id = auth.uid();
    return json_build_object('ok', false, 'blokada_do', v_p.blokada_do, 'pozostalo', 0);
  end if;
  if v_p.blokada_do is not null then
    -- blokada minęła: liczymy od nowa
    update admin_proby set bledne = 0, blokada_do = null, bypass_proby = 0 where user_id = auth.uid();
  end if;

  select nr into v_nr from admin_piny
    where hash = extensions.crypt(coalesce(p_pin, ''), hash)
    order by nr limit 1;

  -- kod awaryjny działa też zamiast PIN-u (sesja z nr_pinu = 0); zły kod liczy się jak zły PIN
  if v_nr is null and exists (
      select 1 from admin_bypass where hash = extensions.crypt(coalesce(p_pin, ''), hash)) then
    v_nr := 0;
  end if;

  if v_nr is null then
    insert into admin_proby (user_id, bledne) values (auth.uid(), 1)
      on conflict (user_id) do update set bledne = admin_proby.bledne + 1
      returning bledne into v_bledne;
    if v_bledne >= 5 then
      update admin_proby set blokada_do = now() + interval '15 minutes', bypass_proby = 0 where user_id = auth.uid()
        returning blokada_do into v_blokada;
      return json_build_object('ok', false, 'blokada_do', v_blokada, 'pozostalo', 0);
    end if;
    return json_build_object('ok', false, 'pozostalo', 5 - v_bledne);
  end if;

  delete from admin_proby where user_id = auth.uid();
  delete from admin_sesje where user_id = auth.uid() or wygasa < now();
  insert into admin_sesje (user_id, nr_pinu, wygasa)
    values (auth.uid(), v_nr, now() + interval '15 minutes')
    returning token into v_token;
  return json_build_object('ok', true, 'token', v_token, 'nr', v_nr, 'bypass', v_nr = 0);
end $$;

-- ===== 4. zablokowanie (wyjście z sekcji, przycisk Zablokuj) =====
create or replace function public.admin_zablokuj(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from admin_sesje where token = p_token and user_id = auth.uid();
$$;

-- ===== 5. potwierdzenie przed zmianą (polecenia /pin i /bypass) =====
-- p_rodzaj = 'pin': obecny PIN (1 lub 2); 'bypass': obecny kod awaryjny (gdy go nie ma: obecny PIN).
-- Dobra odpowiedź daje sesji zgodę na zmianę ważną 2 min. Zła liczy się do limitu 5 błędów jak przy odblokowaniu;
-- 5. błąd blokuje konsolę na 15 min i kończy sesję. Nie rzuca wyjątków po zliczeniu próby, tylko zwraca JSON.
create or replace function public.admin_potwierdz(p_token uuid, p_rodzaj text, p_kod text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
  v_bledne int;
  v_blokada timestamptz;
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  if p_rodzaj not in ('pin', 'bypass') then raise exception 'Nieznany rodzaj potwierdzenia.'; end if;
  if not exists (select 1 from admin_sesje where token = p_token and user_id = auth.uid() and wygasa > now()) then
    return json_build_object('sesja', false);
  end if;

  if p_rodzaj = 'bypass' and exists (select 1 from admin_bypass) then
    v_ok := exists (select 1 from admin_bypass where hash = extensions.crypt(coalesce(p_kod, ''), hash));
  else
    v_ok := exists (select 1 from admin_piny where hash = extensions.crypt(coalesce(p_kod, ''), hash));
  end if;

  if v_ok then
    delete from admin_proby where user_id = auth.uid();
    update admin_sesje set zgoda_rodzaj = p_rodzaj, zgoda_do = now() + interval '2 minutes',
                           wygasa = now() + interval '15 minutes'
      where token = p_token;
    return json_build_object('sesja', true, 'ok', true);
  end if;

  insert into admin_proby (user_id, bledne) values (auth.uid(), 1)
    on conflict (user_id) do update set bledne = admin_proby.bledne + 1
    returning bledne into v_bledne;
  if v_bledne >= 5 then
    update admin_proby set blokada_do = now() + interval '15 minutes', bypass_proby = 0 where user_id = auth.uid()
      returning blokada_do into v_blokada;
    delete from admin_sesje where user_id = auth.uid();
    return json_build_object('sesja', true, 'ok', false, 'blokada_do', v_blokada, 'pozostalo', 0);
  end if;
  return json_build_object('sesja', true, 'ok', false, 'pozostalo', 5 - v_bledne);
end $$;

-- ===== 6. ustawienie / zmiana PIN-ów i kodu awaryjnego =====
-- Pierwszy raz (brak PIN-ów) wystarczy być adminem. Zmiana: ważny token + zgoda z admin_potwierdz('pin').
-- p_bypass = null: kod awaryjny bez zmian.
drop function if exists public.admin_ustaw_piny(uuid, text, text);
create or replace function public.admin_ustaw_piny(p_token uuid, p_pin1 text, p_pin2 text, p_bypass text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  if (select count(*) from admin_piny) > 0 and not exists (
      select 1 from admin_sesje where token = p_token and user_id = auth.uid() and wygasa > now()
        and zgoda_rodzaj = 'pin' and zgoda_do > now()) then
    raise exception 'Najpierw potwierdź obecnym PIN-em (polecenie /pin).';
  end if;
  if coalesce(p_pin1, '') !~ '^[0-9]{4,12}$' or coalesce(p_pin2, '') !~ '^[0-9]{4,12}$' then
    raise exception 'PIN musi mieć od 4 do 12 cyfr.';
  end if;
  if p_pin1 = p_pin2 then raise exception 'PIN 1 i PIN 2 muszą się różnić.'; end if;
  if p_bypass is not null and (length(p_bypass) < 6 or p_bypass in (p_pin1, p_pin2)) then
    raise exception 'Kod awaryjny: min. 6 znaków, inny niż PIN-y.';
  end if;
  insert into admin_piny (nr, hash) values
      (1, extensions.crypt(p_pin1, extensions.gen_salt('bf', 8))),
      (2, extensions.crypt(p_pin2, extensions.gen_salt('bf', 8)))
    on conflict (nr) do update set hash = excluded.hash, updated_at = now();
  if p_bypass is not null then
    insert into admin_bypass (id, hash) values (1, extensions.crypt(p_bypass, extensions.gen_salt('bf', 8)))
      on conflict (id) do update set hash = excluded.hash, updated_at = now();
  end if;
  update admin_sesje set zgoda_rodzaj = null, zgoda_do = null where token = p_token;   -- zgoda jednorazowa
end $$;

-- zmiana samego kodu awaryjnego (polecenie /bypass): ważny token + zgoda z admin_potwierdz('bypass')
create or replace function public.admin_ustaw_bypass(p_token uuid, p_kod text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  if not exists (select 1 from admin_sesje where token = p_token and user_id = auth.uid() and wygasa > now()
                   and zgoda_rodzaj = 'bypass' and zgoda_do > now()) then
    raise exception 'Najpierw potwierdź obecnym kodem awaryjnym (polecenie /bypass).';
  end if;
  if length(coalesce(p_kod, '')) < 6 then raise exception 'Kod awaryjny musi mieć co najmniej 6 znaków.'; end if;
  if exists (select 1 from admin_piny where hash = extensions.crypt(p_kod, hash)) then
    raise exception 'Kod awaryjny musi być inny niż PIN-y.';
  end if;
  insert into admin_bypass (id, hash) values (1, extensions.crypt(p_kod, extensions.gen_salt('bf', 8)))
    on conflict (id) do update set hash = excluded.hash, updated_at = now();
  update admin_sesje set zgoda_rodzaj = null, zgoda_do = null where token = p_token;   -- zgoda jednorazowa
end $$;

-- ===== 6. wykonanie zapytania z konsoli =====
-- p_tylko_odczyt = true: zapytanie działa w trybie read only i zawsze jest cofane (nic się nie zmieni).
-- p_dziennik = false: zapytania pomocnicze konsoli (lista tabel, kolumny) nie trafiają do dziennika.
-- Zwraca JSON: { sesja, ok, komenda, zwraca, wiersze[], ile, wiecej, ms } albo { sesja, ok:false, blad, ... }.
create or replace function public.admin_sql(p_token uuid, p_sql text, p_tylko_odczyt boolean default true, p_dziennik boolean default true)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_sql text := regexp_replace(btrim(coalesce(p_sql, '')), ';\s*$', '');
  v_slowo text;
  v_zwraca boolean;
  v_wiersze text[] := '{}';
  v_ile int := 0;
  v_wiecej boolean := false;
  v_start timestamptz := clock_timestamp();
  v_blad text;
  v_szczeg text;
  v_wsk text;
  v_kod text;
  r record;
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  update admin_sesje set wygasa = now() + interval '15 minutes'
    where token = p_token and user_id = auth.uid() and wygasa > now();
  if not found then return json_build_object('sesja', false); end if;
  if v_sql = '' then return json_build_object('sesja', true, 'ok', true, 'komenda', '', 'ile', 0); end if;

  v_slowo := lower(substring(v_sql from '^([A-Za-z]+)'));
  v_zwraca := v_slowo in ('select', 'with', 'values', 'table', 'show', 'explain') or v_sql ~* '\mreturning\M';

  begin
    if p_tylko_odczyt then perform set_config('transaction_read_only', 'on', true); end if;
    begin
      if v_zwraca then
        for r in execute v_sql loop
          if v_ile >= 500 then v_wiecej := true; exit; end if;
          v_wiersze := v_wiersze || row_to_json(r)::text;
          v_ile := v_ile + 1;
        end loop;
      else
        execute v_sql;
        get diagnostics v_ile = row_count;
      end if;
    exception when sqlstate '42P11' then
      -- np. WITH ... DELETE bez RETURNING: polecenie jednak nie zwraca wierszy
      v_zwraca := false;
      v_wiersze := '{}';
      execute v_sql;
      get diagnostics v_ile = row_count;
    end;
    -- tryb tylko do odczytu: celowy wyjątek cofa wszystko, co zrobiło zapytanie
    if p_tylko_odczyt then raise exception using errcode = 'ZEN01'; end if;
  exception
    when sqlstate 'ZEN01' then null;
    when others then
      get stacked diagnostics v_blad = message_text, v_szczeg = pg_exception_detail,
                              v_wsk = pg_exception_hint, v_kod = returned_sqlstate;
  end;

  if p_dziennik then
    insert into admin_dziennik (zapytanie, tylko_odczyt, ok, wierszy, blad)
      values (left(v_sql, 10000), p_tylko_odczyt, v_blad is null, case when v_blad is null then v_ile end, v_blad);
  end if;

  if v_blad is not null then
    return json_build_object('sesja', true, 'ok', false, 'blad', v_blad, 'szczegoly', nullif(v_szczeg, ''),
      'wskazowka', nullif(v_wsk, ''), 'kod', v_kod,
      'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
  end if;
  return json_build_object('sesja', true, 'ok', true, 'komenda', upper(coalesce(v_slowo, '')), 'zwraca', v_zwraca,
    'wiersze', case when v_zwraca then ('[' || array_to_string(v_wiersze, ',') || ']')::json end,
    'ile', v_ile, 'wiecej', v_wiecej,
    'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;

-- ===== 7. uprawnienia do funkcji: tylko zalogowani (i tak sprawdzają czy_admin()) =====
revoke all on function public.admin_stan() from public, anon;
revoke all on function public.admin_odblokuj(text) from public, anon;
revoke all on function public.admin_zablokuj(uuid) from public, anon;
revoke all on function public.admin_ustaw_piny(uuid, text, text, text) from public, anon;
revoke all on function public.admin_ustaw_bypass(uuid, text) from public, anon;
revoke all on function public.admin_potwierdz(uuid, text, text) from public, anon;
revoke all on function public.admin_sql(uuid, text, boolean, boolean) from public, anon;
grant execute on function public.admin_stan() to authenticated;
grant execute on function public.admin_odblokuj(text) to authenticated;
grant execute on function public.admin_zablokuj(uuid) to authenticated;
grant execute on function public.admin_ustaw_piny(uuid, text, text, text) to authenticated;
grant execute on function public.admin_ustaw_bypass(uuid, text) to authenticated;
grant execute on function public.admin_potwierdz(uuid, text, text) to authenticated;
grant execute on function public.admin_sql(uuid, text, boolean, boolean) to authenticated;
