-- =====================================================================
-- Hasła: kategorie (tagi) wpisów sejfu
-- Supabase → SQL Editor → New query → wklej całość → Run
-- Można uruchomić wiele razy.
--
-- Kategorie są zapisywane JAWNIE (jak nazwa serwisu w kolumnie service),
-- żeby filtr i liczniki działały bez odszyfrowywania wpisów.
-- Login i hasło dalej są szyfrowane w przeglądarce (secret_enc).
-- Polityki RLS tabeli passwords zostają bez zmian (dotyczą całych wierszy).
-- =====================================================================

alter table public.passwords
  add column if not exists kategorie text[] not null default '{}';

-- maks. 10 kategorii (długość każdej pilnuje aplikacja: do 30 znaków)
alter table public.passwords drop constraint if exists passwords_kategorie_ile;
alter table public.passwords
  add constraint passwords_kategorie_ile check (coalesce(array_length(kategorie, 1), 0) <= 10);
