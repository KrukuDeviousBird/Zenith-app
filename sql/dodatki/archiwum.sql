-- Zenith: archiwum (js/archiwum.js) i liczniki, które nigdy nie maleją.
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionych: uzytkownicy.sql (czy_zablokowany), nauka.sql, linki.sql, kalendarz.sql
-- i ustawienia.sql. Tabele, których nie ma, są pomijane.
--
-- Jak działa:
-- * usunięta rzecz dostaje datę w kolumnie "archiwum" zamiast znikać;
-- * restrykcyjna polityka "archiwum_ukryj" sprawia, że zwykłe zapytania strony w ogóle jej nie widzą
--   (listy, wyszukiwarka, kalendarz, powtórka fiszek, udostępnione), więc kod modułów się nie zmienia;
-- * archiwizowanie, lista archiwum, przywracanie i trwałe usuwanie idą przez funkcje archiwum_*
--   (security definer), które same sprawdzają, kto co może. Samo archiwizowanie też, bo po ustawieniu
--   "archiwum" wiersz przestaje być widoczny dla polityk select i zwykły update by się nie udał;
-- * po N dniach (ustawienie zenithArchiwumDni w tabeli ustawienia, domyślnie 30, 0 = nigdy) przeglądarka
--   właściciela usuwa rzeczy na stałe przy logowaniu (najpierw pliki ze Storage, potem archiwum_usun);
-- * tabela "liczniki" liczy wszystko, co kiedykolwiek powstało (i zadania kiedykolwiek zrobione),
--   wyzwalacze tylko dodają, więc statystyki nie maleją po usunięciu.
--
-- Rodzaje: zadanie (tasks), notatka (notes), link (linki), haslo (passwords), talia (talie),
-- sciaga (sciagi), sesja (sesje_nauki), przedmiot (przedmioty), wydarzenie (wydarzenia).
-- Wspólne zadanie i wydarzenie w archiwum widzą wszystkie osoby, ale przywraca i usuwa tylko właściciel.

-- ===== 1. mapa rodzaj -> tabela, wyrażenie tytułu =====
create or replace function public.arch_mapa(p_rodzaj text, out tabela text, out tytul text)
language plpgsql immutable set search_path = public as $$
begin
  case p_rodzaj
    when 'zadanie'    then tabela := 'tasks';       tytul := 'x.title';
    when 'notatka'    then tabela := 'notes';       tytul := 'x.title';
    when 'link'       then tabela := 'linki';       tytul := 'coalesce(nullif(x.nazwa, ''''), x.url)';
    when 'haslo'      then tabela := 'passwords';   tytul := 'x.service';
    when 'talia'      then tabela := 'talie';       tytul := 'x.nazwa';
    when 'sciaga'     then tabela := 'sciagi';      tytul := 'x.tytul';
    when 'sesja'      then tabela := 'sesje_nauki'; tytul := 'coalesce(nullif(x.opis, ''''), ''Sesja nauki'')';
    when 'przedmiot'  then tabela := 'przedmioty';  tytul := 'x.nazwa';
    when 'wydarzenie' then tabela := 'wydarzenia';  tytul := 'x.tytul';
    else raise exception 'Nieznany rodzaj archiwum: %', p_rodzaj;
  end case;
end $$;

-- ===== 2. kolumna archiwum, indeks i polityka ukrywająca =====
do $$
declare
  t text;
begin
  foreach t in array array['tasks', 'notes', 'linki', 'passwords', 'talie', 'sciagi', 'sesje_nauki', 'przedmioty', 'wydarzenia']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I add column if not exists archiwum timestamptz', t);
      execute format('create index if not exists %I on public.%I (user_id, archiwum) where archiwum is not null', t || '_archiwum_idx', t);
      execute format('drop policy if exists "archiwum_ukryj" on public.%I', t);
      execute format('create policy "archiwum_ukryj" on public.%I as restrictive for select to authenticated using (archiwum is null)', t);
    end if;
  end loop;
end $$;

-- fiszki talii w archiwum, tematy i egzaminy przedmiotu w archiwum też są ukryte
-- (funkcje security definer, żeby polityka nie zależała od polityk tabeli nadrzędnej)
create or replace function public.arch_talia_aktywna(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from talie where id = p_id and archiwum is not null);
$$;

create or replace function public.arch_przedmiot_aktywny(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from przedmioty where id = p_id and archiwum is not null);
$$;

do $$
begin
  if to_regclass('public.fiszki') is not null then
    drop policy if exists "archiwum_ukryj" on public.fiszki;
    create policy "archiwum_ukryj" on public.fiszki as restrictive for select to authenticated
      using (public.arch_talia_aktywna(talia_id));
  end if;
  if to_regclass('public.tematy') is not null then
    drop policy if exists "archiwum_ukryj" on public.tematy;
    create policy "archiwum_ukryj" on public.tematy as restrictive for select to authenticated
      using (public.arch_przedmiot_aktywny(przedmiot_id));
  end if;
  if to_regclass('public.egzaminy') is not null then
    drop policy if exists "archiwum_ukryj" on public.egzaminy;
    create policy "archiwum_ukryj" on public.egzaminy as restrictive for select to authenticated
      using (public.arch_przedmiot_aktywny(przedmiot_id));
  end if;
end $$;

-- ===== 3. ustawienie dni (z tabeli ustawienia, klucz zenithArchiwumDni) =====
create or replace function public.arch_dni(p_user uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
declare
  w text;
begin
  if to_regclass('public.ustawienia') is null then return 30; end if;
  execute 'select dane->>''zenithArchiwumDni'' from ustawienia where user_id = $1' into w using p_user;
  if w ~ '^\d{1,4}$' then return w::integer; end if;
  return 30;
end $$;

-- ===== 4. funkcje archiwum =====
-- przeniesienie do archiwum (tylko właściciel)
create or replace function public.archiwum_przenies(rodzaj text, id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m record;
  wl uuid;
  ar timestamptz;
begin
  if auth.uid() is null or czy_zablokowany() then raise exception 'Brak uprawnień'; end if;
  m := arch_mapa(rodzaj);
  execute format('select user_id, archiwum from %I where id::text = $1', m.tabela) into wl, ar using id;
  if wl is null then raise exception 'Nie znaleziono'; end if;
  if wl <> auth.uid() then raise exception 'Brak uprawnień'; end if;
  if ar is not null then return; end if;
  if rodzaj = 'wydarzenie' then
    -- przywrócone wydarzenie nie wraca z prośbą o usunięcie
    update wydarzenia set archiwum = now(), usun_prosba = null where wydarzenia.id::text = archiwum_przenies.id;
  else
    execute format('update %I set archiwum = now() where id::text = $1', m.tabela) using id;
  end if;
end $$;

-- przywrócenie (tylko właściciel)
create or replace function public.archiwum_przywroc(rodzaj text, id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m record;
  wl uuid;
begin
  if auth.uid() is null or czy_zablokowany() then raise exception 'Brak uprawnień'; end if;
  m := arch_mapa(rodzaj);
  execute format('select user_id from %I where id::text = $1 and archiwum is not null', m.tabela) into wl using id;
  if wl is null then raise exception 'Nie znaleziono w archiwum'; end if;
  if wl <> auth.uid() then raise exception 'Brak uprawnień'; end if;
  execute format('update %I set archiwum = null where id::text = $1', m.tabela) using id;
end $$;

-- trwałe usunięcie (tylko właściciel i tylko z archiwum; pliki ze Storage usuwa wcześniej przeglądarka)
create or replace function public.archiwum_usun(rodzaj text, id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m record;
  wl uuid;
begin
  if auth.uid() is null or czy_zablokowany() then raise exception 'Brak uprawnień'; end if;
  m := arch_mapa(rodzaj);
  execute format('select user_id from %I where id::text = $1 and archiwum is not null', m.tabela) into wl using id;
  if wl is null then raise exception 'Nie znaleziono w archiwum'; end if;
  if wl <> auth.uid() then raise exception 'Brak uprawnień'; end if;
  execute format('delete from %I where id::text = $1', m.tabela) using id;
end $$;

-- warunek "widzę w archiwum": swoje, a przy zadaniu i wydarzeniu też te, w których jestem
create or replace function public.arch_warunek(p_rodzaj text)
returns text language sql immutable as $$
  select case p_rodzaj
    when 'zadanie' then 'x.user_id = auth.uid() or exists (select 1 from task_members tm where tm.task_id = x.id and tm.user_id = auth.uid())'
    when 'wydarzenie' then 'x.user_id = auth.uid() or exists (select 1 from wydarzenia_osoby wo where wo.wydarzenie_id = x.id and wo.user_id = auth.uid())'
    else 'x.user_id = auth.uid()'
  end;
$$;

-- lista archiwum jednego rodzaju (bez treści i bez zaszyfrowanych haseł)
create or replace function public.archiwum_lista(rodzaj text)
returns table (id text, tytul text, archiwum timestamptz, usuniecie_po timestamptz, wlasciciel uuid, moje boolean, dane jsonb)
language plpgsql stable security definer set search_path = public as $$
declare
  m record;
begin
  if auth.uid() is null or czy_zablokowany() then return; end if;
  m := arch_mapa(rodzaj);
  if to_regclass('public.' || m.tabela) is null then return; end if;
  return query execute format(
    'select x.id::text, (%s)::text, x.archiwum,
            case when d.dni = 0 then null else x.archiwum + make_interval(days => d.dni) end,
            x.user_id, x.user_id = auth.uid(),
            to_jsonb(x) - array[''secret_enc'', ''content'', ''description'', ''tresc'', ''ikona'', ''opis'', ''user_id'', ''archiwum'']
     from %I x
     cross join lateral (select arch_dni(x.user_id) as dni) d
     where x.archiwum is not null and (%s)
     order by x.archiwum desc
     limit 500', m.tytul, m.tabela, arch_warunek(rodzaj));
end $$;

-- ile mam w archiwum każdego rodzaju (do przycisków „Archiwum (N)”)
create or replace function public.archiwum_ile()
returns table (rodzaj text, ile bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  r text;
  m record;
begin
  if auth.uid() is null or czy_zablokowany() then return; end if;
  foreach r in array array['zadanie', 'notatka', 'link', 'haslo', 'talia', 'sciaga', 'sesja', 'przedmiot', 'wydarzenie']
  loop
    m := arch_mapa(r);
    if to_regclass('public.' || m.tabela) is not null then
      return query execute format('select %L::text, count(*) from %I x where x.archiwum is not null and (%s)',
        r, m.tabela, arch_warunek(r));
    end if;
  end loop;
end $$;

-- moje rzeczy do trwałego usunięcia (przeglądarka usuwa pliki, potem woła archiwum_usun)
create or replace function public.archiwum_do_sprzatniecia()
returns table (rodzaj text, id text)
language plpgsql stable security definer set search_path = public as $$
declare
  r text;
  m record;
  dni integer;
begin
  if auth.uid() is null or czy_zablokowany() then return; end if;
  dni := arch_dni(auth.uid());
  if dni = 0 then return; end if;
  foreach r in array array['zadanie', 'notatka', 'link', 'haslo', 'talia', 'sciaga', 'sesja', 'przedmiot', 'wydarzenie']
  loop
    m := arch_mapa(r);
    if to_regclass('public.' || m.tabela) is not null then
      return query execute format(
        'select %L::text, x.id::text from %I x where x.user_id = auth.uid() and x.archiwum < now() - make_interval(days => $1) limit 200',
        r, m.tabela) using dni;
    end if;
  end loop;
end $$;

-- ===== 5. liczniki (tylko rosną) =====
create table if not exists public.liczniki (
  user_id uuid not null references auth.users (id) on delete cascade,
  rodzaj text not null check (rodzaj in ('zadania', 'zadania_zrobione', 'notatki', 'linki', 'hasla', 'talie', 'fiszki',
                                         'sciagi', 'sesje', 'minuty_nauki', 'przedmioty', 'wydarzenia')),
  ile bigint not null default 0 check (ile >= 0),
  primary key (user_id, rodzaj)
);

alter table public.liczniki enable row level security;

-- czytają wszyscy zalogowani (jak statystyki), poza liczbą haseł (tylko właściciel); piszą tylko wyzwalacze
drop policy if exists "liczniki_czytaj" on public.liczniki;
create policy "liczniki_czytaj" on public.liczniki for select to authenticated
  using (rodzaj <> 'hasla' or user_id = auth.uid());

drop policy if exists "zablokowani_stop" on public.liczniki;
create policy "zablokowani_stop" on public.liczniki as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

create or replace function public.arch_licz(p_user uuid, p_rodzaj text, p_ile bigint)
returns void language sql security definer set search_path = public as $$
  insert into liczniki (user_id, rodzaj, ile) select p_user, p_rodzaj, p_ile where p_user is not null and p_ile > 0
  on conflict (user_id, rodzaj) do update set ile = liczniki.ile + excluded.ile;
$$;
revoke all on function public.arch_licz(uuid, text, bigint) from public, anon, authenticated;

-- nowa rzecz: +1 (sesja: też minuty)
create or replace function public.liczniki_po_dodaniu()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform arch_licz(new.user_id, tg_argv[0], 1);
  if tg_table_name = 'sesje_nauki' then
    perform arch_licz(new.user_id, 'minuty_nauki', coalesce(new.minuty, 0));
  end if;
  return null;
end $$;

do $$
declare
  t record;
begin
  for t in select * from (values ('tasks', 'zadania'), ('notes', 'notatki'), ('linki', 'linki'), ('passwords', 'hasla'),
                                 ('talie', 'talie'), ('fiszki', 'fiszki'), ('sciagi', 'sciagi'), ('sesje_nauki', 'sesje'),
                                 ('przedmioty', 'przedmioty'), ('wydarzenia', 'wydarzenia')) as x(tabela, rodzaj)
  loop
    if to_regclass('public.' || t.tabela) is not null then
      execute format('drop trigger if exists liczniki_po_dodaniu on public.%I', t.tabela);
      execute format('create trigger liczniki_po_dodaniu after insert on public.%I for each row execute function public.liczniki_po_dodaniu(%L)', t.tabela, t.rodzaj);
    end if;
  end loop;
end $$;

-- zadanie zrobione: liczy się raz na zadanie (kolumna kiedys_zrobione nie da się wyzerować z klienta)
alter table public.tasks add column if not exists kiedys_zrobione boolean not null default false;

create or replace function public.liczniki_zrobione()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.kiedys_zrobione := false;
  else
    new.kiedys_zrobione := old.kiedys_zrobione;
  end if;
  if coalesce(new.done, false) and not new.kiedys_zrobione then
    new.kiedys_zrobione := true;
    perform arch_licz(new.user_id, 'zadania_zrobione', 1);
  end if;
  return new;
end $$;

drop trigger if exists liczniki_zrobione on public.tasks;
create trigger liczniki_zrobione before insert or update on public.tasks
  for each row execute function public.liczniki_zrobione();

-- uzupełnienie z obecnych danych (ponowne uruchomienie niczego nie zawyża: greatest)
alter table public.tasks disable trigger liczniki_zrobione;
update public.tasks set kiedys_zrobione = true where done and not kiedys_zrobione;
alter table public.tasks enable trigger liczniki_zrobione;

do $$
declare
  t record;
begin
  for t in select * from (values ('tasks', 'zadania', 'count(*)', 'true'), ('tasks', 'zadania_zrobione', 'count(*)', 'kiedys_zrobione'),
                                 ('notes', 'notatki', 'count(*)', 'true'), ('linki', 'linki', 'count(*)', 'true'),
                                 ('passwords', 'hasla', 'count(*)', 'true'), ('talie', 'talie', 'count(*)', 'true'),
                                 ('fiszki', 'fiszki', 'count(*)', 'true'), ('sciagi', 'sciagi', 'count(*)', 'true'),
                                 ('sesje_nauki', 'sesje', 'count(*)', 'true'), ('sesje_nauki', 'minuty_nauki', 'coalesce(sum(minuty), 0)', 'true'),
                                 ('przedmioty', 'przedmioty', 'count(*)', 'true'), ('wydarzenia', 'wydarzenia', 'count(*)', 'true'))
                    as x(tabela, rodzaj, ile, warunek)
  loop
    if to_regclass('public.' || t.tabela) is not null then
      execute format(
        'insert into public.liczniki (user_id, rodzaj, ile)
         select user_id, %L, %s from public.%I where user_id is not null and %s group by user_id
         on conflict (user_id, rodzaj) do update set ile = greatest(liczniki.ile, excluded.ile)',
        t.rodzaj, t.ile, t.tabela, t.warunek);
    end if;
  end loop;
end $$;

-- ===== 6. statystyki archiwum dla zakładki Użytkownicy (same liczby) =====
-- wiersze z licznikami (rodzaje: zadania, notatki, ...) mają "lacznie", wiersze archiwum (zadanie, notatka, ...) "w_archiwum";
-- liczby haseł (hasla, haslo) widzi tylko ich właściciel
create or replace function public.statystyki_archiwum()
returns table (user_id uuid, rodzaj text, lacznie bigint, w_archiwum bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  r text;
  m record;
begin
  if auth.uid() is null or czy_zablokowany() then return; end if;
  return query select l.user_id, l.rodzaj, l.ile, 0::bigint from liczniki l
    where l.rodzaj <> 'hasla' or l.user_id = auth.uid();
  foreach r in array array['zadanie', 'notatka', 'link', 'haslo', 'talia', 'sciaga', 'sesja', 'przedmiot', 'wydarzenie']
  loop
    m := arch_mapa(r);
    if to_regclass('public.' || m.tabela) is not null then
      return query execute format(
        'select x.user_id, %L::text, 0::bigint, count(*) from %I x where x.archiwum is not null'
        || case when r = 'haslo' then ' and x.user_id = auth.uid()' else '' end || ' group by x.user_id', r, m.tabela);
    end if;
  end loop;
end $$;

-- ===== 7. uprawnienia =====
revoke all on function public.archiwum_przenies(text, text) from public, anon;
revoke all on function public.archiwum_przywroc(text, text) from public, anon;
revoke all on function public.archiwum_usun(text, text) from public, anon;
revoke all on function public.archiwum_lista(text) from public, anon;
revoke all on function public.archiwum_ile() from public, anon;
revoke all on function public.archiwum_do_sprzatniecia() from public, anon;
revoke all on function public.statystyki_archiwum() from public, anon;
revoke all on function public.arch_dni(uuid) from public, anon;
grant execute on function public.archiwum_przenies(text, text) to authenticated;
grant execute on function public.archiwum_przywroc(text, text) to authenticated;
grant execute on function public.archiwum_usun(text, text) to authenticated;
grant execute on function public.archiwum_lista(text) to authenticated;
grant execute on function public.archiwum_ile() to authenticated;
grant execute on function public.archiwum_do_sprzatniecia() to authenticated;
grant execute on function public.statystyki_archiwum() to authenticated;
grant execute on function public.arch_dni(uuid) to authenticated;
grant execute on function public.arch_talia_aktywna(bigint) to authenticated;
grant execute on function public.arch_przedmiot_aktywny(bigint) to authenticated;
