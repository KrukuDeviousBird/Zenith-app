-- =====================================================================
-- Zenith: kategorie zadań (tagi, jak w Linkach i Hasłach)
-- Supabase → SQL Editor → New query → wklej całość → Run
-- Bezpieczne do ponownego uruchomienia.
-- Tabela tasks istnieje w bazie (nie ma SQL tworzącego w repozytorium),
-- tu dodajemy tylko kolumnę. RLS tabeli tasks zostaje bez zmian:
-- kategorie widzi każdy, kto widzi zadanie, a zmienia ten, kto może edytować zadanie.
-- =====================================================================

alter table public.tasks
  add column if not exists kategorie text[] not null default '{}';

-- najwyżej 10 kategorii na zadanie
alter table public.tasks drop constraint if exists tasks_kategorie_limit;
alter table public.tasks
  add constraint tasks_kategorie_limit check (coalesce(array_length(kategorie, 1), 0) <= 10);
