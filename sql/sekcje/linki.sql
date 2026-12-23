-- Zenith: schemat bazy dla sekcji Linki.
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.

create table if not exists linki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text,                         -- opcjonalna; bez niej aplikacja pokazuje adres
  url text not null,
  ikona text,                         -- obrazek przeskalowany w przeglądarce do 64x64, zapisany jako data:image/png;base64
  opis text,
  created_at timestamptz not null default now(),
  -- tylko zwykłe adresy (bez javascript: itp.), ikonka tylko jako mały obrazek PNG
  constraint linki_url_http check (url ~* '^https?://'),
  constraint linki_ikona_png check (ikona is null or (ikona like 'data:image/png;base64,%' and length(ikona) <= 60000))
);

-- kategorie (tagi) linku, np. {szkoła,matma}; dopisane 2026-12-11, działa też na istniejącej tabeli
alter table linki add column if not exists kategorie text[] not null default '{}';

alter table linki enable row level security;

drop policy if exists "linki_moje" on linki;
create policy "linki_moje" on linki for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
