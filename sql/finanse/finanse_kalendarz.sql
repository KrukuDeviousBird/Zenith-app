-- Zenith: wydatki z Finansów przypięte do wydarzeń w kalendarzu (js/kalendarz.js, js/finanse.js)
-- Uruchom w Supabase: SQL Editor → New query → wklej całość → Run.
-- Wymaga: finanse/finanse.sql i kalendarz/kalendarz.sql. Można uruchamiać wiele razy.
--
-- Zasady:
--  * wydatek należy do najwyżej jednego wydarzenia (kolumna fi_wydatki.wydarzenie_id),
--  * wydatki zostają prywatne (RLS „tylko właściciel” z finanse.sql bez zmian), więc przy wspólnym
--    wydarzeniu każdy widzi tylko swoje wydatki,
--  * przypiąć można tylko do wydarzenia, które się widzi (własne albo takie, do którego mnie dodano),
--  * usunięcie wydarzenia na zawsze odpina wydatek; sam wydatek zostaje w Finansach.

alter table public.fi_wydatki
  add column if not exists wydarzenie_id bigint references public.wydarzenia (id) on delete set null;

create index if not exists fi_wydatki_wydarzenie on public.fi_wydatki (user_id, wydarzenie_id);

-- wydarzenie musi być widoczne dla właściciela wydatku
create or replace function public.fi_sprawdz_wydarzenie()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.wydarzenie_id is not null then
    if not exists (select 1 from wydarzenia w where w.id = new.wydarzenie_id and w.user_id = new.user_id)
       and not exists (select 1 from wydarzenia_osoby o where o.wydarzenie_id = new.wydarzenie_id and o.user_id = new.user_id) then
      raise exception 'Nie masz dostępu do tego wydarzenia';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists fi_wydatki_wydarzenie on public.fi_wydatki;
create trigger fi_wydatki_wydarzenie before insert or update of wydarzenie_id on public.fi_wydatki
  for each row execute function public.fi_sprawdz_wydarzenie();
