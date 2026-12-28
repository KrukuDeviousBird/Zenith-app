-- Zenith: Cykl (js/cykl.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Kolejność: najpierw uzytkownicy.sql (czy_zablokowany), potem ten plik, a po nim uruchom jeszcze raz
-- uzytkownicy/czas.sql i uzytkownicy/rangi.sql (dopisują sekcję Cykl do czasu i wyłączają ją z rang).
-- Można uruchamiać wiele razy.
--
--   cy_ustawienia – ustawienia sekcji partnerki i wybrany partner (tylko właścicielka)
--   cy_okresy     – zapisane okresy (od, do), tylko właścicielka
--   cy_dni        – dzienne wpisy (objawy, nastrój, temperatura, notatka...), tylko właścicielka
--   cy_podglad    – migawka dla partnera zapisywana przez przeglądarkę partnerki (bez notatki i pól
--                   nieoznaczonych „pokaż partnerowi”); czyta ją właścicielka i partner
--   cy_serduszka  – aktywność seksualna w kalendarzu, widzą i dodają oboje

-- ===== 1. ustawienia =====
create table if not exists public.cy_ustawienia (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  dane jsonb not null default '{}'::jsonb check (length(dane::text) <= 20000),
  partner uuid references auth.users(id) on delete set null,
  partner_od date,   -- dzień, od którego obecny partner jest partnerem (ustawia wyzwalacz)
  updated_at timestamptz not null default now()
);
-- baza, w której plik był już uruchomiony przed dodaniem kolumny
alter table public.cy_ustawienia add column if not exists partner_od date;

-- ===== 2. okresy =====
create table if not exists public.cy_okresy (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  od date not null,
  "do" date,
  created_at timestamptz not null default now(),
  check ("do" is null or "do" >= od),
  unique (user_id, od)
);

-- ===== 3. dzienne wpisy =====
create table if not exists public.cy_dni (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dzien date not null,
  intensywnosc text check (intensywnosc is null or intensywnosc in ('plamienie', 'lekkie', 'srednie', 'obfite')),
  plamienie boolean not null default false,
  srodki jsonb,
  objawy text[] not null default '{}',
  nastroj text[] not null default '{}',
  sluz text,
  temperatura numeric(4, 2) check (temperatura is null or temperatura between 35 and 42),
  test_lh text,
  test_ciaza text,
  leki text[] not null default '{}',
  tabletka boolean not null default false,
  notatka text check (notatka is null or length(notatka) <= 2000),
  dla_partnera boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, dzien)
);

-- ===== 4. migawka dla partnera =====
create table if not exists public.cy_podglad (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  partner uuid not null references auth.users(id) on delete cascade,
  dane jsonb not null default '{}'::jsonb check (length(dane::text) <= 50000),
  updated_at timestamptz not null default now()
);

-- ===== 5. serduszka =====
create table if not exists public.cy_serduszka (
  id bigint generated always as identity primary key,
  wlascicielka uuid not null references auth.users(id) on delete cascade,
  dzien date not null,
  zabezpieczenie boolean,
  dodal uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (wlascicielka, dzien)
);

-- czy ja jestem obecnym partnerem tej właścicielki (a z dniem: czy ten dzień jest od chwili, gdy nim zostałem).
-- Security definer, żeby polityki nie wpadały w rekurencję RLS; odpowiada tylko o wywołującym, więc nie zdradza,
-- kto z kim jest (dawna cy_partner_od zwracała partnera dowolnej osoby i jest usuwana niżej).
create or replace function public.cy_jestem_partnerem(wlascicielka uuid, dzien date default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.cy_ustawienia u
    where u.user_id = wlascicielka and u.partner = auth.uid()
      and (dzien is null or dzien >= u.partner_od)
  );
$$;
revoke all on function public.cy_jestem_partnerem(uuid, date) from public, anon;
grant execute on function public.cy_jestem_partnerem(uuid, date) to authenticated;

-- ===== 6. uprawnienia =====
alter table public.cy_ustawienia enable row level security;
alter table public.cy_okresy enable row level security;
alter table public.cy_dni enable row level security;
alter table public.cy_podglad enable row level security;
alter table public.cy_serduszka enable row level security;

drop policy if exists "cy_wlasne" on public.cy_ustawienia;
create policy "cy_wlasne" on public.cy_ustawienia for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "cy_wlasne" on public.cy_okresy;
create policy "cy_wlasne" on public.cy_okresy for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "cy_wlasne" on public.cy_dni;
create policy "cy_wlasne" on public.cy_dni for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- migawkę czyta właścicielka i jej partner; pisze, zmienia i usuwa tylko właścicielka
drop policy if exists "cy_podglad_czytaj" on public.cy_podglad;
create policy "cy_podglad_czytaj" on public.cy_podglad for select to authenticated
  using (user_id = auth.uid() or partner = auth.uid());
drop policy if exists "cy_podglad_dodaj" on public.cy_podglad;
create policy "cy_podglad_dodaj" on public.cy_podglad for insert to authenticated
  with check (user_id = auth.uid() and partner = (select u.partner from public.cy_ustawienia u where u.user_id = auth.uid()));
drop policy if exists "cy_podglad_zmien" on public.cy_podglad;
create policy "cy_podglad_zmien" on public.cy_podglad for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and partner = (select u.partner from public.cy_ustawienia u where u.user_id = auth.uid()));
drop policy if exists "cy_podglad_usun" on public.cy_podglad;
create policy "cy_podglad_usun" on public.cy_podglad for delete to authenticated
  using (user_id = auth.uid());

-- serduszka: oboje (właścicielka i jej obecny partner) czytają, dodają i usuwają;
-- partner tylko serduszka z dni od chwili, gdy nim został (nowy partner nie widzi historii poprzedniego związku)
drop policy if exists "cy_serduszka_czytaj" on public.cy_serduszka;
create policy "cy_serduszka_czytaj" on public.cy_serduszka for select to authenticated
  using (wlascicielka = auth.uid() or public.cy_jestem_partnerem(wlascicielka, dzien));
drop policy if exists "cy_serduszka_dodaj" on public.cy_serduszka;
create policy "cy_serduszka_dodaj" on public.cy_serduszka for insert to authenticated
  with check (dodal = auth.uid() and (wlascicielka = auth.uid() or public.cy_jestem_partnerem(wlascicielka, dzien)));
drop policy if exists "cy_serduszka_zmien" on public.cy_serduszka;
create policy "cy_serduszka_zmien" on public.cy_serduszka for update to authenticated
  using (wlascicielka = auth.uid() or public.cy_jestem_partnerem(wlascicielka, dzien))
  with check (wlascicielka = auth.uid() or public.cy_jestem_partnerem(wlascicielka, dzien));
drop policy if exists "cy_serduszka_usun" on public.cy_serduszka;
create policy "cy_serduszka_usun" on public.cy_serduszka for delete to authenticated
  using (wlascicielka = auth.uid() or public.cy_jestem_partnerem(wlascicielka, dzien));

-- stara funkcja ujawniająca partnera dowolnej osoby: usuwana po przepięciu polityk, które jej używały
drop function if exists public.cy_partner_od(uuid);

-- zablokowane konta nie robią nic
do $$
declare t text;
begin
  foreach t in array array['cy_ustawienia', 'cy_okresy', 'cy_dni', 'cy_podglad', 'cy_serduszka'] loop
    execute format('drop policy if exists "zablokowani_stop" on public.%I', t);
    execute format('create policy "zablokowani_stop" on public.%I as restrictive for all to authenticated
      using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()))', t);
  end loop;
end $$;

-- ===== 7. wyzwalacze =====
create or replace function public.cy_czas_zmiany()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists cy_ustawienia_czas on public.cy_ustawienia;
create trigger cy_ustawienia_czas before update on public.cy_ustawienia
  for each row execute function public.cy_czas_zmiany();
drop trigger if exists cy_dni_czas on public.cy_dni;
create trigger cy_dni_czas before update on public.cy_dni
  for each row execute function public.cy_czas_zmiany();
drop trigger if exists cy_podglad_czas on public.cy_podglad;
create trigger cy_podglad_czas before update on public.cy_podglad
  for each row execute function public.cy_czas_zmiany();

-- partner_od: dzień wybrania obecnego partnera (null bez partnera); klient nie może go ustawić sam
create or replace function public.cy_ustawienia_partner_od()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.partner_od := case when new.partner is null then null else (now() at time zone 'Europe/Warsaw')::date end;
  elsif new.partner is distinct from old.partner then
    new.partner_od := case when new.partner is null then null else (now() at time zone 'Europe/Warsaw')::date end;
  else
    new.partner_od := old.partner_od;
  end if;
  return new;
end $$;

-- najpierw bez wyzwalacza uzupełnij istniejących partnerów (inaczej wyzwalacz zostawiłby stare null)
drop trigger if exists cy_ustawienia_partner_od on public.cy_ustawienia;
update public.cy_ustawienia set partner_od = (now() at time zone 'Europe/Warsaw')::date where partner is not null and partner_od is null;
create trigger cy_ustawienia_partner_od before insert or update on public.cy_ustawienia
  for each row execute function public.cy_ustawienia_partner_od();

-- partner w migawce musi być tym samym, którego wybrała w ustawieniach
create or replace function public.cy_podglad_straz()
returns trigger language plpgsql security definer set search_path = public as $$
declare p uuid;
begin
  select partner into p from public.cy_ustawienia where user_id = new.user_id;
  if p is null or p is distinct from new.partner then
    raise exception 'Partner w podglądzie musi być zgodny z ustawieniami sekcji Cykl';
  end if;
  return new;
end $$;

drop trigger if exists cy_podglad_straz on public.cy_podglad;
create trigger cy_podglad_straz before insert or update on public.cy_podglad
  for each row execute function public.cy_podglad_straz();

-- zmiana albo usunięcie partnera w ustawieniach kasuje starą migawkę (stary partner od razu traci podgląd)
create or replace function public.cy_ustawienia_partner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.cy_podglad where user_id = old.user_id;
    return old;
  end if;
  if new.partner is distinct from old.partner then
    delete from public.cy_podglad where user_id = new.user_id;
  end if;
  return new;
end $$;

drop trigger if exists cy_ustawienia_partner on public.cy_ustawienia;
create trigger cy_ustawienia_partner after update or delete on public.cy_ustawienia
  for each row execute function public.cy_ustawienia_partner();

-- serduszko: zmienić można tylko zabezpieczenie; właścicielka i autor wpisu zostają jak były
-- (zwykłe przypisanie bez sprawdzania nazw kolumn innych tabel, więc pułapka z wyzwalaczami wspólnymi nie dotyczy)
create or replace function public.cy_serduszka_straz()
returns trigger language plpgsql set search_path = public as $$
begin
  new.wlascicielka := old.wlascicielka;
  new.dodal := old.dodal;
  new.dzien := old.dzien;
  return new;
end $$;

drop trigger if exists cy_serduszka_straz on public.cy_serduszka;
create trigger cy_serduszka_straz before update on public.cy_serduszka
  for each row execute function public.cy_serduszka_straz();
