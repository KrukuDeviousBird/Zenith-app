-- Zenith: rangi za sekcje (js/rangi.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Wymaga: uzytkownicy.sql (czy_admin, czy_zablokowany, profile_dodatki) i czas.sql (czas_sekcji).
-- Można uruchamiać wiele razy.
--
-- Rangi liczy przeglądarka z danych, które już są czytelne dla wszystkich zalogowanych
-- (statystyki użytkowników, liczniki archiwum, czas w sekcjach). Ten plik dodaje:
--   - rangi_ustawienia: progi, nazwy poziomów, kolory i włączanie sekcji ustawiane przez admina
--     (jeden wiersz, tylko różnice od domyślnych z rangi.js),
--   - profile_dodatki.rangi_ukryte: rangi, których właściciel nie chce pokazywać,
--   - rangi_czas(): suma czasu w każdej sekcji dla wszystkich osób (jedno zapytanie zamiast jednego na osobę).

-- ===== 1. ustawienia rang (admin) =====
create table if not exists public.rangi_ustawienia (
  id integer primary key default 1 check (id = 1),
  dane jsonb not null default '{}'::jsonb check (jsonb_typeof(dane) = 'object' and length(dane::text) <= 20000),
  zmienil uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table public.rangi_ustawienia enable row level security;

drop policy if exists "rangi_ustawienia_czytaj" on public.rangi_ustawienia;
drop policy if exists "rangi_ustawienia_admin" on public.rangi_ustawienia;
drop policy if exists "zablokowani_stop" on public.rangi_ustawienia;
create policy "rangi_ustawienia_czytaj" on public.rangi_ustawienia for select to authenticated using (true);
create policy "rangi_ustawienia_admin" on public.rangi_ustawienia for all to authenticated
  using ((select czy_admin())) with check ((select czy_admin()));
create policy "zablokowani_stop" on public.rangi_ustawienia as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

create or replace function public.rangi_ustawienia_straz()
returns trigger language plpgsql set search_path = public as $$
begin
  new.zmienil := auth.uid();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists rangi_ustawienia_straz on public.rangi_ustawienia;
create trigger rangi_ustawienia_straz before insert or update on public.rangi_ustawienia
  for each row execute function public.rangi_ustawienia_straz();

-- ===== 2. ukryte rangi w profilu =====
alter table public.profile_dodatki add column if not exists rangi_ukryte text[] not null default '{}';
alter table public.profile_dodatki drop constraint if exists profile_dodatki_rangi_ukryte;
alter table public.profile_dodatki add constraint profile_dodatki_rangi_ukryte check (
  cardinality(rangi_ukryte) <= 12
  and rangi_ukryte <@ array['zadania', 'notatki', 'kalendarz', 'trening', 'nauka', 'linki', 'hasla']::text[]
);

-- ===== 3. suma czasu w sekcjach wszystkich osób =====
create or replace function public.rangi_czas()
returns table (user_id uuid, sekcja text, sekundy bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or czy_zablokowany() then return; end if;
  return query select c.user_id, c.sekcja, sum(c.sekundy)::bigint from czas_sekcji c where c.sekcja not in ('kalorie', 'cykl', 'finanse') group by c.user_id, c.sekcja;
end $$;

revoke all on function public.rangi_czas() from public, anon;
grant execute on function public.rangi_czas() to authenticated;
