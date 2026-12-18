-- =====================================================================
-- Zenith: ustawienia wyglądu zapisane na koncie (js/ustawienia.js)
-- Widoki i układy sekcji (Widok ▾, Układ ▾, Dostosuj na stronie głównej, zakres kalendarza,
-- wygląd konsoli Admin...) są zapisywane w przeglądarce i dodatkowo tutaj, więc nie giną
-- po wyczyszczeniu danych przeglądarki i są takie same na każdym urządzeniu.
-- Wymaga uzytkownicy.sql (funkcja czy_zablokowany). Można uruchamiać wiele razy.
-- =====================================================================

-- ===== 1. Tabela: jeden wiersz na użytkownika =====
create table if not exists public.ustawienia (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  dane       jsonb not null default '{}'::jsonb,   -- { "zenithWidokZadan": "karty", ... }
  updated_at timestamptz not null default now(),
  constraint ustawienia_obiekt check (jsonb_typeof(dane) = 'object'),
  constraint ustawienia_rozmiar check (pg_column_size(dane) < 20000)
);

-- ===== 2. RLS: każdy widzi i zmienia tylko swoje =====
alter table public.ustawienia enable row level security;

drop policy if exists "ustawienia_wlasne" on public.ustawienia;
create policy "ustawienia_wlasne" on public.ustawienia for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "zablokowani_stop" on public.ustawienia;
create policy "zablokowani_stop" on public.ustawienia as restrictive for all to authenticated
  using (not czy_zablokowany()) with check (not czy_zablokowany());

-- ===== 3. Zapis zmienionych ustawień =====
-- Dokleja tylko przesłane klucze do zapisanych (dane || zmiany), w jednym poleceniu,
-- więc dwa urządzenia zmieniające różne ustawienia nie nadpisują sobie nawzajem.
-- Wartość null oznacza ustawienie usunięte (np. /color bez argumentu w konsoli Admin).
-- security invoker: działa z prawami użytkownika, więc obowiązują polityki RLS powyżej.
create or replace function public.ustawienia_zapisz(zmiany jsonb)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.ustawienia (user_id, dane)
  values (auth.uid(), coalesce(zmiany, '{}'::jsonb))
  on conflict (user_id) do update
    set dane = public.ustawienia.dane || excluded.dane,
        updated_at = now();
$$;

revoke all on function public.ustawienia_zapisz(jsonb) from public, anon;
grant execute on function public.ustawienia_zapisz(jsonb) to authenticated;
