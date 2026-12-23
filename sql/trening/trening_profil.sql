-- Zenith: Trening → Profil (js/trprofil.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Wymaga: uzytkownicy.sql (czy_zablokowany). Można uruchamiać wiele razy.
--
-- Partie ciała przypisane do ćwiczeń (po nazwie ćwiczenia, małymi literami).
-- Każdy widzi i zmienia tylko swoje. Rangi treningowe liczy przeglądarka z własnych serii,
-- a progi, nazwy i kolory rang ustawia admin w rangi_ustawienia.dane.trening (rangi.sql).

create table if not exists public.cwiczenia_partie (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nazwa text not null check (length(nazwa) between 1 and 100 and nazwa = lower(nazwa)),
  partia text not null check (partia in ('klatka', 'plecy', 'barki', 'biceps', 'triceps', 'przedramiona',
    'brzuch', 'uda_przod', 'posladki', 'lydki', 'brak')),
  updated_at timestamptz not null default now(),
  primary key (user_id, nazwa)
);

alter table public.cwiczenia_partie enable row level security;

drop policy if exists "cwiczenia_partie_wlasne" on public.cwiczenia_partie;
drop policy if exists "zablokowani_stop" on public.cwiczenia_partie;
create policy "cwiczenia_partie_wlasne" on public.cwiczenia_partie for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "zablokowani_stop" on public.cwiczenia_partie as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

create or replace function public.cwiczenia_partie_czas()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists cwiczenia_partie_czas on public.cwiczenia_partie;
create trigger cwiczenia_partie_czas before update on public.cwiczenia_partie
  for each row execute function public.cwiczenia_partie_czas();
