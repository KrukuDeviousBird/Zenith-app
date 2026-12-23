-- Zenith: Kalorie (js/kalorie.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Wymaga: uzytkownicy.sql (czy_zablokowany, profile_dodatki). Można uruchamiać wiele razy.
-- Po tym pliku uruchom jeszcze raz czas.sql i rangi.sql (dopisują sekcję Kalorie do czasu w sekcjach).
--
-- Wszystko prywatne: każdy widzi i zmienia tylko swoje.
--   kc_produkty – moje produkty (własne, poprawione podstawowe, zapisane z Open Food Facts), wartości na 100 g
--   kc_wpisy    – dziennik: wpis pamięta nazwę i wartości na 100 g z chwili dodania (poprawka produktu nie zmienia historii)
--   kc_cel      – dane do wyliczenia zapotrzebowania i własny cel
--   kc_masa     – dziennik masy ciała (jeden wpis na dzień)
--   profile_dodatki.czas_kalorie – czy inni widzą mój czas w sekcji Kalorie (domyślnie nie; czas.sql to wymusza)

-- ===== 1. moje produkty =====
create table if not exists public.kc_produkty (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nazwa text not null check (length(btrim(nazwa)) between 1 and 100),
  kcal numeric not null check (kcal between 0 and 900),
  bialko numeric not null default 0 check (bialko between 0 and 100),
  tluszcz numeric not null default 0 check (tluszcz between 0 and 100),
  wegle numeric not null default 0 check (wegle between 0 and 100),
  porcja_g numeric check (porcja_g is null or porcja_g between 1 and 2000),
  kod text check (kod is null or kod ~ '^\d{8,14}$'),
  zrodlo text not null default 'wlasny' check (zrodlo in ('wlasny', 'podstawowy', 'off')),
  zrodlo_id text check (zrodlo_id is null or length(zrodlo_id) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (bialko + tluszcz + wegle <= 100)
);

create unique index if not exists kc_produkty_zrodlo on public.kc_produkty (user_id, zrodlo, zrodlo_id)
  where zrodlo_id is not null;

-- ===== 2. dziennik =====
create table if not exists public.kc_wpisy (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dzien date not null,
  posilek text not null check (posilek in ('sniadanie', 'drugie', 'obiad', 'podwieczorek', 'kolacja', 'przekaski')),
  nazwa text not null check (length(btrim(nazwa)) between 1 and 100),
  gramy numeric not null check (gramy > 0 and gramy <= 5000),
  kcal numeric not null check (kcal between 0 and 900),
  bialko numeric not null default 0 check (bialko between 0 and 100),
  tluszcz numeric not null default 0 check (tluszcz between 0 and 100),
  wegle numeric not null default 0 check (wegle between 0 and 100),
  produkt_id bigint references public.kc_produkty(id) on delete set null,
  zrodlo text check (zrodlo is null or zrodlo in ('wlasny', 'podstawowy', 'off')),
  zrodlo_id text check (zrodlo_id is null or length(zrodlo_id) <= 40),
  created_at timestamptz not null default now()
);

create index if not exists kc_wpisy_dzien on public.kc_wpisy (user_id, dzien);

-- ===== 3. cel =====
create table if not exists public.kc_cel (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  plec text check (plec is null or plec in ('m', 'k')),
  rok_urodzenia integer check (rok_urodzenia is null or rok_urodzenia between 1900 and 2100),
  wzrost_cm numeric check (wzrost_cm is null or wzrost_cm between 80 and 260),
  aktywnosc numeric check (aktywnosc is null or aktywnosc in (1.2, 1.375, 1.55, 1.725, 1.9)),
  masa_cel numeric check (masa_cel is null or masa_cel between 20 and 400),
  tempo numeric check (tempo is null or tempo in (0.25, 0.5, 0.75, 1)),
  wlasne_kcal numeric check (wlasne_kcal is null or wlasne_kcal between 500 and 10000),
  wlasne_bialko numeric check (wlasne_bialko is null or wlasne_bialko between 0 and 1000),
  wlasne_tluszcz numeric check (wlasne_tluszcz is null or wlasne_tluszcz between 0 and 1000),
  wlasne_wegle numeric check (wlasne_wegle is null or wlasne_wegle between 0 and 2000),
  updated_at timestamptz not null default now()
);

-- ===== 4. masa ciała =====
create table if not exists public.kc_masa (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dzien date not null,
  kg numeric not null check (kg between 20 and 400),
  primary key (user_id, dzien)
);

-- ===== 5. uprawnienia: każdy tylko swoje =====
do $$
declare t text;
begin
  foreach t in array array['kc_produkty', 'kc_wpisy', 'kc_cel', 'kc_masa'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "kc_wlasne" on public.%I', t);
    execute format('drop policy if exists "zablokowani_stop" on public.%I', t);
    execute format('create policy "kc_wlasne" on public.%I for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy "zablokowani_stop" on public.%I as restrictive for all to authenticated
      using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()))', t);
  end loop;
end $$;

-- ===== 6. updated_at =====
create or replace function public.kc_czas_zmiany()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists kc_produkty_czas on public.kc_produkty;
create trigger kc_produkty_czas before update on public.kc_produkty
  for each row execute function public.kc_czas_zmiany();
drop trigger if exists kc_cel_czas on public.kc_cel;
create trigger kc_cel_czas before update on public.kc_cel
  for each row execute function public.kc_czas_zmiany();

-- ===== 7. czy inni widzą mój czas w Kalorie (domyślnie nie) =====
alter table public.profile_dodatki add column if not exists czas_kalorie boolean not null default false;
