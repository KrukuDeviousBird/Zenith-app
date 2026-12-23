-- Zenith: schemat bazy dla modułu Trening, osiągów i zakładki Resources.
-- Uruchom w Supabase: SQL Editor -> New query -> wklej -> Run. Skrypt można uruchamiać wielokrotnie.
--
-- UWAGA: tabele zadań (zadania, podzadania, komentarze, uczestnicy), notes i passwords
-- NIE są tu opisane. Pobierz ich aktualny schemat z Supabase (np. `supabase db dump --schema public`).

-- ===== plany treningowe =====
create table if not exists plany (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text not null
);

create table if not exists plan_cwiczenia (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  plan_id bigint not null references plany(id) on delete cascade,
  nazwa text not null,
  serie int not null,
  powtorzenia int,      -- nieużywane (plan ma tylko nazwę i liczbę serii), zostawione jako nullable
  kg numeric            -- nieużywane
);
alter table plan_cwiczenia alter column powtorzenia drop not null;

-- ===== wykonane treningi i serie =====
create table if not exists treningi (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text not null,
  data date not null default current_date,
  plan_id bigint references plany(id) on delete set null
);
alter table treningi add column if not exists plan_id bigint references plany(id) on delete set null;

create table if not exists serie (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  trening_id bigint not null references treningi(id) on delete cascade,
  cwiczenie text not null,
  nr_serii int,
  powtorzenia int not null,
  kg numeric not null
);
alter table serie add column if not exists nr_serii int;

-- ===== osiągi (publikowane tylko za zgodą użytkownika) =====
create table if not exists osiagi_zgoda (
  user_id uuid primary key default auth.uid(),
  nazwa text not null,
  zgoda boolean not null default false
);

create table if not exists osiagi (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  trening_id bigint,
  nazwa text not null,
  cwiczenie text not null,
  poprzedni numeric not null,
  nowy numeric not null,
  procent numeric not null,
  created_at timestamptz not null default now()
);
alter table osiagi add column if not exists trening_id bigint;

-- ===== Row Level Security =====
alter table plany enable row level security;
alter table plan_cwiczenia enable row level security;
alter table treningi enable row level security;
alter table serie enable row level security;
alter table osiagi_zgoda enable row level security;
alter table osiagi enable row level security;

drop policy if exists "plany_moje" on plany;
drop policy if exists "plan_cw_moje" on plan_cwiczenia;
drop policy if exists "treningi_moje" on treningi;
drop policy if exists "serie_moje" on serie;
drop policy if exists "zgoda_moja" on osiagi_zgoda;
drop policy if exists "osiagi_czytaj" on osiagi;
drop policy if exists "osiagi_dodaj" on osiagi;
drop policy if exists "osiagi_usun" on osiagi;

create policy "plany_moje" on plany for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "plan_cw_moje" on plan_cwiczenia for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "treningi_moje" on treningi for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "serie_moje" on serie for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "zgoda_moja" on osiagi_zgoda for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- osiągi czytają wszyscy zalogowani
create policy "osiagi_czytaj" on osiagi for select to authenticated using (true);

-- dodać osiąg można tylko jako ja i tylko mając zgodę
create policy "osiagi_dodaj" on osiagi for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from osiagi_zgoda z where z.user_id = auth.uid() and z.zgoda)
  );

-- usunąć można tylko swoje
create policy "osiagi_usun" on osiagi for delete to authenticated
  using (user_id = auth.uid());

-- ===== zakładka Resources: rozmiar bazy i liczba połączeń =====
create or replace function public.database_resources()
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'db_size_bytes',   pg_database_size(current_database()),
    'connections',     (select count(*) from pg_stat_activity where datname = current_database()),
    'max_connections', current_setting('max_connections')::int
  );
$$;

revoke all on function public.database_resources() from public, anon;
grant execute on function public.database_resources() to authenticated;
