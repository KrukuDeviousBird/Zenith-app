-- Zenith: gwiazdki (oznaczanie zadań, linków, haseł i notatek gwiazdką).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcja czy_zablokowany()).
--
-- Każdy ma własne gwiazdki: gwiazdka przy wspólnym zadaniu nie zmienia nic u innych osób w zadaniu.
-- Jeden wiersz = jedna gwiazdka (rodzaj + id obiektu jako tekst, bo tabele mają różne typy id).

create table if not exists public.gwiazdki (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rodzaj text not null check (rodzaj in ('zadanie', 'link', 'haslo', 'notatka')),
  obiekt_id text not null check (char_length(obiekt_id) between 1 and 100),
  created_at timestamptz not null default now(),
  primary key (user_id, rodzaj, obiekt_id)
);

alter table public.gwiazdki enable row level security;

-- tylko swoje gwiazdki: czytanie, dodawanie, usuwanie
drop policy if exists "gwiazdki_czytaj" on public.gwiazdki;
create policy "gwiazdki_czytaj" on public.gwiazdki for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "gwiazdki_dodaj" on public.gwiazdki;
create policy "gwiazdki_dodaj" on public.gwiazdki for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "gwiazdki_usun" on public.gwiazdki;
create policy "gwiazdki_usun" on public.gwiazdki for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "zablokowani_stop" on public.gwiazdki;
create policy "zablokowani_stop" on public.gwiazdki as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

-- usunięte zadanie / link / hasło / notatka: znikają też gwiazdki wszystkich osób
create or replace function public.gwiazdki_sprzatnij()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from gwiazdki where rodzaj = tg_argv[0] and obiekt_id = old.id::text;
  return old;
end $$;

do $$
declare
  t record;
begin
  for t in select * from (values ('tasks', 'zadanie'), ('linki', 'link'), ('passwords', 'haslo'), ('notes', 'notatka')) as x(tabela, rodzaj)
  loop
    if to_regclass('public.' || t.tabela) is not null then
      execute format('drop trigger if exists gwiazdki_sprzatnij on public.%I', t.tabela);
      execute format('create trigger gwiazdki_sprzatnij after delete on public.%I for each row execute function public.gwiazdki_sprzatnij(%L)', t.tabela, t.rodzaj);
    end if;
  end loop;
end $$;
