-- Zenith: własne motywy kolorów (Użytkownicy → Wygląd).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcja czy_zablokowany()).
--
-- Motyw = nazwa + kolory (jsonb: klucz -> "#RRGGBB") + opcjonalna grafika tła (jsonb, niżej). Motyw z widoczny = true widzą wszyscy
-- zalogowani (w profilu autora, żeby móc go wypróbować); zmienia i usuwa tylko autor.
-- Wybrany (aktywny) motyw nie jest tutaj: zapisuje go tabela ustawienia (klucz zenithMotyw).

create table if not exists public.motywy (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nazwa text not null check (char_length(nazwa) between 1 and 40),
  kolory jsonb not null default '{}'::jsonb check (jsonb_typeof(kolory) = 'object' and length(kolory::text) <= 2000),
  widoczny boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists motywy_user_idx on public.motywy (user_id);

-- grafika tła (od 2026-12-22): { src: data:image/... albo https://..., dopasowanie, polozenie,
-- nakladka, rozmycie, nieruchoma, kafelki, krycie }; plik jest zmniejszany w przeglądarce
alter table public.motywy add column if not exists grafika jsonb;
alter table public.motywy drop constraint if exists motywy_grafika_rozmiar;
alter table public.motywy add constraint motywy_grafika_rozmiar
  check (grafika is null or (jsonb_typeof(grafika) = 'object' and length(grafika::text) <= 900000));

alter table public.motywy enable row level security;

drop policy if exists "motywy_czytaj" on public.motywy;
create policy "motywy_czytaj" on public.motywy for select to authenticated
  using (user_id = auth.uid() or widoczny);

drop policy if exists "motywy_dodaj" on public.motywy;
create policy "motywy_dodaj" on public.motywy for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "motywy_zmien" on public.motywy;
create policy "motywy_zmien" on public.motywy for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "motywy_usun" on public.motywy;
create policy "motywy_usun" on public.motywy for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "zablokowani_stop" on public.motywy;
create policy "zablokowani_stop" on public.motywy as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

-- maks. 20 motywów na osobę i aktualna data zmiany
create or replace function public.motywy_straz()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from motywy where user_id = new.user_id) >= 20 then
      raise exception 'Możesz mieć najwyżej 20 motywów.';
    end if;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists motywy_straz on public.motywy;
create trigger motywy_straz before insert or update on public.motywy
  for each row execute function public.motywy_straz();
