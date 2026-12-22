-- Zenith: zadania przypięte do wydarzeń w kalendarzu.
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionych: uzytkownicy.sql (czy_zablokowany) i kalendarz.sql (wydarzenia, funkcje kal_*).
--
-- Zasady:
--  * przypięcia widzi każdy, kto widzi wydarzenie (właściciel i dodane osoby); treść zadania nadal
--    chroni RLS tabeli tasks, więc osoba bez dostępu do zadania widzi tylko, że takie jest,
--  * przypiąć zadanie może właściciel wydarzenia albo osoba z prawem edycji, i tylko zadanie,
--    które sama widzi (własne albo takie, do którego ją dodano),
--  * odpiąć może właściciel wydarzenia, osoba z prawem edycji albo ten, kto przypiął,
--  * usunięcie wydarzenia albo zadania usuwa przypięcie.

-- task_id ma ten sam typ co tasks.id (tabela tasks nie ma SQL w repozytorium, więc typ czytamy z bazy)
do $$
declare
  typ text;
begin
  select format_type(a.atttypid, a.atttypmod) into typ
  from pg_attribute a
  where a.attrelid = 'public.tasks'::regclass and a.attname = 'id' and not a.attisdropped;
  if typ is null then
    raise exception 'Brak kolumny tasks.id: najpierw musi istnieć tabela zadań';
  end if;
  execute format($f$
    create table if not exists public.wydarzenia_zadania (
      wydarzenie_id bigint not null references public.wydarzenia (id) on delete cascade,
      task_id %s not null references public.tasks (id) on delete cascade,
      dodal uuid not null default auth.uid(),
      created_at timestamptz not null default now(),
      primary key (wydarzenie_id, task_id)
    )$f$, typ);
end $$;

create index if not exists wydarzenia_zadania_task on public.wydarzenia_zadania (task_id);

alter table public.wydarzenia_zadania enable row level security;

drop policy if exists "wydarzenia_zadania_czytaj" on public.wydarzenia_zadania;
create policy "wydarzenia_zadania_czytaj" on public.wydarzenia_zadania for select to authenticated
  using (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or kal_czlonek(wydarzenie_id));

drop policy if exists "wydarzenia_zadania_dodaj" on public.wydarzenia_zadania;
create policy "wydarzenia_zadania_dodaj" on public.wydarzenia_zadania for insert to authenticated
  with check (
    dodal = (select auth.uid())
    and (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or kal_moze_edytowac(wydarzenie_id))
    -- zadanie musi być widoczne dla przypinającego (zapytanie działa z jego RLS na tasks)
    and exists (select 1 from public.tasks t where t.id = wydarzenia_zadania.task_id)
  );

drop policy if exists "wydarzenia_zadania_usun" on public.wydarzenia_zadania;
create policy "wydarzenia_zadania_usun" on public.wydarzenia_zadania for delete to authenticated
  using (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or kal_moze_edytowac(wydarzenie_id)
         or dodal = (select auth.uid()));

-- zablokowane konto: brak dostępu (jak w uzytkownicy.sql)
drop policy if exists "zablokowani_stop" on public.wydarzenia_zadania;
create policy "zablokowani_stop" on public.wydarzenia_zadania as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));
