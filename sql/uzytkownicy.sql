-- Zenith: sekcja Użytkownicy (profile, statystyki, role, blokowanie kont, udostępnianie).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionych: schema.sql, nauka.sql, linki.sql (oraz istniejących tabel zadań, notes, profiles).
--
-- Zasada: istniejących polityk RLS NIE zmieniamy. Dokładamy tylko:
--  * polityki "dopuszczające" (permissive) do odczytu/edycji rzeczy, które ktoś Ci udostępnił,
--  * polityki "ograniczające" (restrictive), które odcinają zablokowane konta od danych.
-- Polityki permissive łączą się przez OR, restrictive przez AND, więc dotychczasowe zasady działają dalej.

-- ===== 0. sprawdzenie: tabela notes musi mieć kolumnę user_id (aplikacja filtruje po niej) =====
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notes' and column_name = 'user_id') then
    raise exception 'Tabela notes nie ma kolumny user_id. Napisz, jak nazywa się kolumna właściciela notatki.';
  end if;
end $$;

-- ===== 1. profil: avatar i opis (nazwa zostaje w profiles) =====
create table if not exists profile_dodatki (
  user_id uuid primary key default auth.uid(),
  avatar text,                             -- PNG 96x96 przeskalowany w przeglądarce (data URL)
  opis text,
  updated_at timestamptz not null default now(),
  constraint profile_dodatki_avatar_png check (avatar is null or (avatar like 'data:image/png;base64,%' and length(avatar) <= 80000)),
  constraint profile_dodatki_opis_dl check (opis is null or length(opis) <= 500)
);

-- ===== 2. role i blokada kont =====
create table if not exists role_uzytkownikow (
  user_id uuid primary key,
  rola text not null default 'uzytkownik' check (rola in ('admin', 'uzytkownik')),
  zablokowany boolean not null default false,
  updated_at timestamptz not null default now()
);

-- security definer: działa niezależnie od RLS, więc można go używać w politykach bez zapętlenia
create or replace function public.czy_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from role_uzytkownikow
                 where user_id = auth.uid() and rola = 'admin' and not zablokowany);
$$;

create or replace function public.czy_zablokowany()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select zablokowany from role_uzytkownikow where user_id = auth.uid()), false);
$$;

-- ===== 3. udostępnienia =====
create table if not exists udostepnienia (
  id bigint generated always as identity primary key,
  wlasciciel uuid not null default auth.uid(),
  odbiorca uuid not null,
  typ text not null check (typ in ('link', 'notatka', 'sciaga', 'talia', 'plan')),
  obiekt_id text not null,                 -- id jako tekst, bo tabele mogą mieć różne typy id
  prawo text not null default 'odczyt' check (prawo in ('odczyt', 'edycja')),
  created_at timestamptz not null default now(),
  constraint udostepnienia_unikalne unique (typ, obiekt_id, odbiorca),
  constraint udostepnienia_nie_sobie check (odbiorca <> wlasciciel)
);
create index if not exists udostepnienia_odbiorca_idx on udostepnienia (odbiorca, typ);

-- czy obiekt danego typu należy do zalogowanego (udostępniać można tylko swoje)
create or replace function public.czy_moj_obiekt(p_typ text, p_id text)
returns boolean language plpgsql stable security invoker set search_path = public as $$
begin
  return case p_typ
    when 'link'    then exists (select 1 from linki   where id::text = p_id and user_id = auth.uid())
    when 'notatka' then exists (select 1 from notes   where id::text = p_id and user_id = auth.uid())
    when 'sciaga'  then exists (select 1 from sciagi  where id::text = p_id and user_id = auth.uid())
    when 'talia'   then exists (select 1 from talie   where id::text = p_id and user_id = auth.uid())
    when 'plan'    then exists (select 1 from plany   where id::text = p_id and user_id = auth.uid())
    else false
  end;
end $$;

-- czy zalogowanemu udostępniono obiekt (opcjonalnie: z prawem edycji)
create or replace function public.udostepniono_mi(p_typ text, p_id text, p_edycja boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from udostepnienia
                 where typ = p_typ and obiekt_id = p_id and odbiorca = auth.uid()
                   and (not p_edycja or prawo = 'edycja'));
$$;

-- ===== 4. RLS nowych tabel =====
alter table profile_dodatki enable row level security;
alter table role_uzytkownikow enable row level security;
alter table udostepnienia enable row level security;

drop policy if exists "dodatki_czytaj" on profile_dodatki;
drop policy if exists "dodatki_moje" on profile_dodatki;
drop policy if exists "dodatki_admin_usun" on profile_dodatki;
create policy "dodatki_czytaj" on profile_dodatki for select to authenticated using (true);
create policy "dodatki_moje" on profile_dodatki for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "dodatki_admin_usun" on profile_dodatki for delete to authenticated using ((select czy_admin()));

drop policy if exists "role_czytaj" on role_uzytkownikow;
drop policy if exists "role_admin" on role_uzytkownikow;
create policy "role_czytaj" on role_uzytkownikow for select to authenticated using (true);
create policy "role_admin" on role_uzytkownikow for all to authenticated
  using ((select czy_admin())) with check ((select czy_admin()));

drop policy if exists "udost_czytaj" on udostepnienia;
drop policy if exists "udost_dodaj" on udostepnienia;
drop policy if exists "udost_zmien" on udostepnienia;
drop policy if exists "udost_usun" on udostepnienia;
create policy "udost_czytaj" on udostepnienia for select to authenticated
  using (wlasciciel = auth.uid() or odbiorca = auth.uid());
create policy "udost_dodaj" on udostepnienia for insert to authenticated
  with check (wlasciciel = auth.uid() and czy_moj_obiekt(typ, obiekt_id));
create policy "udost_zmien" on udostepnienia for update to authenticated
  using (wlasciciel = auth.uid()) with check (wlasciciel = auth.uid());
-- odbiorca może usunąć udostępnienie ze swojej listy, właściciel może je cofnąć
create policy "udost_usun" on udostepnienia for delete to authenticated
  using (wlasciciel = auth.uid() or odbiorca = auth.uid());

-- ===== 5. odczyt i edycja udostępnionych rzeczy (dodatkowe polityki, stare zostają) =====
do $$
declare
  -- tabela, typ udostępnienia, wyrażenie z id obiektu
  t record;
begin
  for t in select * from (values
      ('linki',          'link',    'id::text'),
      ('notes',          'notatka', 'id::text'),
      ('sciagi',         'sciaga',  'id::text'),
      ('talie',          'talia',   'id::text'),
      ('fiszki',         'talia',   'talia_id::text'),
      ('plany',          'plan',    'id::text'),
      ('plan_cwiczenia', 'plan',    'plan_id::text')
    ) as x(tabela, typ, klucz)
  loop
    execute format('drop policy if exists "udostepnione_czytaj" on %I', t.tabela);
    execute format('drop policy if exists "udostepnione_edytuj" on %I', t.tabela);
    execute format('create policy "udostepnione_czytaj" on %I for select to authenticated '
                   'using (udostepniono_mi(%L, %s, false))', t.tabela, t.typ, t.klucz);
    execute format('create policy "udostepnione_edytuj" on %I for update to authenticated '
                   'using (udostepniono_mi(%L, %s, true)) with check (udostepniono_mi(%L, %s, true))',
                   t.tabela, t.typ, t.klucz, t.typ, t.klucz);
  end loop;
end $$;

-- przy edycji udostępnionej rzeczy nie da się przejąć jej na własność ani przenieść fiszki/ćwiczenia
-- Uwaga: warunki na kolumny konkretnej tabeli muszą być w zagnieżdżonym if. PL/pgSQL nie skraca "and",
-- więc np. new.talia_id w tym samym warunku co tg_table_name psuje update na tabelach bez tej kolumny
-- (błąd: record "new" has no field "talia_id").
create or replace function public.blokuj_zmiane_wlasciciela()
returns trigger language plpgsql as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Nie można zmienić właściciela.';
  end if;
  if tg_table_name = 'fiszki' then
    if new.talia_id is distinct from old.talia_id and old.user_id <> auth.uid() then
      raise exception 'Nie można przenieść cudzej fiszki.';
    end if;
  elsif tg_table_name = 'plan_cwiczenia' then
    if new.plan_id is distinct from old.plan_id and old.user_id <> auth.uid() then
      raise exception 'Nie można przenieść cudzego ćwiczenia.';
    end if;
  end if;
  return new;
end $$;

do $$
declare
  tabela text;
begin
  foreach tabela in array array['linki', 'notes', 'sciagi', 'talie', 'fiszki', 'plany', 'plan_cwiczenia'] loop
    execute format('drop trigger if exists blokuj_wlasciciela on %I', tabela);
    execute format('create trigger blokuj_wlasciciela before update on %I '
                   'for each row execute function blokuj_zmiane_wlasciciela()', tabela);
  end loop;
end $$;

-- ===== 6. zablokowane konto: brak dostępu do danych (polityki ograniczające) =====
do $$
declare
  tabela text;
begin
  foreach tabela in array array[
      'tasks', 'subtasks', 'task_members', 'task_comments', 'profiles', 'notes', 'passwords',
      'plany', 'plan_cwiczenia', 'treningi', 'serie', 'osiagi_zgoda', 'osiagi',
      'przedmioty', 'tematy', 'egzaminy', 'cele_nauki', 'talie', 'fiszki', 'powtorki', 'sesje_nauki', 'sciagi',
      'linki', 'profile_dodatki', 'udostepnienia'] loop
    if to_regclass('public.' || tabela) is not null then
      execute format('drop policy if exists "zablokowani_stop" on %I', tabela);
      execute format('create policy "zablokowani_stop" on %I as restrictive for all to authenticated '
                     'using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()))', tabela);
    end if;
  end loop;
end $$;

-- ===== 7. statystyki korzystania (same liczby, bez treści; widoczne dla zalogowanych) =====
drop function if exists public.statystyki_uzytkownikow();
create or replace function public.statystyki_uzytkownikow()
returns table (
  user_id uuid, nazwa text, dolaczyl timestamptz, ostatnio timestamptz, dni_aktywnosci int,
  zadania int, zadania_zrobione int, notatki int, komentarze int,
  treningi int, plany int, serie int, osiagi int, ostatni_trening date,
  minuty_nauki int, fiszki int, powtorki int, sciagi int, linki int
)
language sql stable security definer set search_path = public, auth as $$
  select
    p.user_id, p.username, u.created_at, u.last_sign_in_at,
    (select count(*) from (
        select t.created_at::date from tasks t where t.user_id = p.user_id
        union select n.created_at::date from notes n where n.user_id = p.user_id
        union select tr.data from treningi tr where tr.user_id = p.user_id
        union select s.data from sesje_nauki s where s.user_id = p.user_id
        union select pw.data from powtorki pw where pw.user_id = p.user_id) d)::int,
    (select count(*) from tasks t where t.user_id = p.user_id)::int,
    (select count(*) from tasks t where t.user_id = p.user_id and t.done)::int,
    (select count(*) from notes n where n.user_id = p.user_id)::int,
    (select count(*) from task_comments c where c.user_id = p.user_id)::int,
    (select count(*) from treningi tr where tr.user_id = p.user_id)::int,
    (select count(*) from plany pl where pl.user_id = p.user_id)::int,
    (select count(*) from serie se where se.user_id = p.user_id)::int,
    (select count(*) from osiagi o where o.user_id = p.user_id)::int,
    (select max(tr.data) from treningi tr where tr.user_id = p.user_id),
    (select coalesce(sum(s.minuty), 0) from sesje_nauki s where s.user_id = p.user_id)::int,
    (select count(*) from fiszki f where f.user_id = p.user_id)::int,
    (select count(*) from powtorki pw where pw.user_id = p.user_id)::int,
    (select count(*) from sciagi sc where sc.user_id = p.user_id)::int,
    (select count(*) from linki l where l.user_id = p.user_id)::int
  from profiles p
  left join auth.users u on u.id = p.user_id
  where auth.uid() is not null and not (select czy_zablokowany())
  order by lower(p.username);
$$;
revoke all on function public.statystyki_uzytkownikow() from public, anon;
grant execute on function public.statystyki_uzytkownikow() to authenticated;

-- ===== 8. usunięcie profilu przez admina (konto w Supabase Auth zostaje; usuwa się je w panelu) =====
create or replace function public.usun_profil(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not czy_admin() then raise exception 'Tylko administrator może usuwać profile.'; end if;
  if p_user = auth.uid() then raise exception 'Nie możesz usunąć własnego profilu.'; end if;
  delete from udostepnienia where wlasciciel = p_user or odbiorca = p_user;
  delete from task_members where user_id = p_user;
  delete from profile_dodatki where user_id = p_user;
  delete from profiles where user_id = p_user;
  -- konto zostaje zablokowane, żeby po zalogowaniu nie miało dostępu do danych
  insert into role_uzytkownikow (user_id, rola, zablokowany) values (p_user, 'uzytkownik', true)
    on conflict (user_id) do update set rola = 'uzytkownik', zablokowany = true, updated_at = now();
end $$;
revoke all on function public.usun_profil(uuid) from public, anon;
grant execute on function public.usun_profil(uuid) to authenticated;

-- ===== 9. zakładka Resources tylko dla admina =====
-- (nadpisuje wersję ze schema.sql; jeśli kiedyś uruchomisz schema.sql ponownie, uruchom potem też ten plik)
create or replace function public.database_resources()
returns json language plpgsql security definer set search_path = public as $$
begin
  if not czy_admin() then raise exception 'Tylko administrator.'; end if;
  return json_build_object(
    'db_size_bytes',   pg_database_size(current_database()),
    'connections',     (select count(*) from pg_stat_activity where datname = current_database()),
    'max_connections', current_setting('max_connections')::int
  );
end $$;
revoke all on function public.database_resources() from public, anon;
grant execute on function public.database_resources() to authenticated;

-- ===== 10. PIERWSZY ADMIN (uruchom raz, wpisując swoją nazwę użytkownika małymi literami) =====
-- insert into role_uzytkownikow (user_id, rola)
--   select user_id, 'admin' from profiles where username_lower = 'twoja_nazwa'
--   on conflict (user_id) do update set rola = 'admin', zablokowany = false;
