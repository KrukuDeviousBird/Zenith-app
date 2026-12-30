-- Zenith: Finanse (js/finanse.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Wymaga: uzytkownicy.sql (czy_zablokowany). Można uruchamiać wiele razy.
-- Po tym pliku uruchom jeszcze raz uzytkownicy/czas.sql i uzytkownicy/rangi.sql
-- (dopisują sekcję Finanse do czasu w sekcjach: czas widzi tylko właściciel, bez rangi).
--
-- Wszystko prywatne: każdy widzi i zmienia tylko swoje (bez szyfrowania; admin bazy widzi kwoty).
--   fi_kategorie – moje kategorie wydatków
--   fi_cele      – cele oszczędzania (kwota, opcjonalny termin = 1. dzień miesiąca, osiągnięty)
--   fi_zarobki   – zarobki przypisane do miesiąca (kilka wpisów sumuje się)
--   fi_plan      – plan miesiąca: kwota na kategorię albo na cel
--   fi_wydatki   – wydatki; wydatek z cel_id to wpłata na cel

-- ===== 1. kategorie =====
create table if not exists public.fi_kategorie (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nazwa text not null check (length(btrim(nazwa)) between 1 and 30),
  kolor text not null default '#60A5FA' check (kolor ~ '^#[0-9A-Fa-f]{6}$'),
  kolejnosc int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists fi_kategorie_nazwa on public.fi_kategorie (user_id, lower(btrim(nazwa)));

-- ===== 2. cele =====
create table if not exists public.fi_cele (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nazwa text not null check (length(btrim(nazwa)) between 1 and 40),
  kwota numeric(12,2) not null check (kwota > 0 and kwota <= 10000000),
  termin date check (termin is null or extract(day from termin) = 1),
  kolor text not null default '#34D399' check (kolor ~ '^#[0-9A-Fa-f]{6}$'),
  kolejnosc int not null default 0,
  osiagniety timestamptz,
  created_at timestamptz not null default now()
);

-- ===== 3. zarobki =====
create table if not exists public.fi_zarobki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  miesiac date not null check (extract(day from miesiac) = 1),
  kwota numeric(12,2) not null check (kwota > 0 and kwota <= 10000000),
  opis text check (opis is null or length(opis) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists fi_zarobki_miesiac on public.fi_zarobki (user_id, miesiac);

-- ===== 4. plan miesiąca =====
create table if not exists public.fi_plan (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  miesiac date not null check (extract(day from miesiac) = 1),
  kategoria_id bigint references public.fi_kategorie(id) on delete cascade,
  cel_id bigint references public.fi_cele(id) on delete cascade,
  kwota numeric(12,2) not null default 0 check (kwota >= 0 and kwota <= 10000000),
  created_at timestamptz not null default now(),
  check ((kategoria_id is null) <> (cel_id is null))
);
create unique index if not exists fi_plan_kategoria on public.fi_plan (user_id, miesiac, kategoria_id) where kategoria_id is not null;
create unique index if not exists fi_plan_cel on public.fi_plan (user_id, miesiac, cel_id) where cel_id is not null;
create index if not exists fi_plan_miesiac on public.fi_plan (user_id, miesiac);

-- ===== 5. wydatki (i wpłaty na cele) =====
create table if not exists public.fi_wydatki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dzien date not null,
  kwota numeric(12,2) not null check (kwota > 0 and kwota <= 10000000),
  kategoria_id bigint references public.fi_kategorie(id) on delete set null,
  cel_id bigint references public.fi_cele(id) on delete set null,
  opis text check (opis is null or length(opis) <= 100),
  created_at timestamptz not null default now(),
  check (kategoria_id is null or cel_id is null)
);
create index if not exists fi_wydatki_dzien on public.fi_wydatki (user_id, dzien);
create index if not exists fi_wydatki_cel on public.fi_wydatki (user_id, cel_id);

-- ===== RLS: tylko właściciel + blokada kont =====
do $$
declare t text;
begin
  foreach t in array array['fi_kategorie', 'fi_cele', 'fi_zarobki', 'fi_plan', 'fi_wydatki'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "fi_wlasne" on public.%I', t);
    execute format('drop policy if exists "zablokowani_stop" on public.%I', t);
    execute format('create policy "fi_wlasne" on public.%I for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy "zablokowani_stop" on public.%I as restrictive for all to authenticated
      using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()))', t);
  end loop;
end $$;

-- ===== kategoria i cel w planie / wydatku muszą być moje =====
-- (osobne if-y na kolumny: and w PL/pgSQL nie jest skracane)
create or replace function public.fi_sprawdz_wlasciciela()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kategoria_id is not null then
    if not exists (select 1 from fi_kategorie k where k.id = new.kategoria_id and k.user_id = new.user_id) then
      raise exception 'Kategoria należy do innej osoby';
    end if;
  end if;
  if new.cel_id is not null then
    if not exists (select 1 from fi_cele c where c.id = new.cel_id and c.user_id = new.user_id) then
      raise exception 'Cel należy do innej osoby';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists fi_plan_wlasciciel on public.fi_plan;
create trigger fi_plan_wlasciciel before insert or update on public.fi_plan
  for each row execute function public.fi_sprawdz_wlasciciela();
drop trigger if exists fi_wydatki_wlasciciel on public.fi_wydatki;
create trigger fi_wydatki_wlasciciel before insert or update on public.fi_wydatki
  for each row execute function public.fi_sprawdz_wlasciciela();
