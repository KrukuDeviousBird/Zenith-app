-- =====================================================================
-- ZAŁĄCZNIKI: pliki i zdjęcia wstawiane w treść zadań, komentarzy i notatek
-- Wymaga: uzytkownicy.sql (udostepniono_mi, czy_zablokowany).
-- Uruchom w Supabase → SQL Editor → New query → wklej całość → Run.
-- Skrypt można uruchamiać wielokrotnie.
--
-- Pliki leżą w prywatnym kubełku Storage „zalaczniki” (ścieżka: id_użytkownika/id_załącznika/nazwa),
-- a tabela public.zalaczniki trzyma nazwę, typ, rozmiar i to, do czego plik należy.
-- W treści (tasks.description, task_comments.body, notes.content) plik jest znacznikiem
-- [[zal:<id>]], a zdjęcie [[zal:<id>|szerokość_px]].
-- Plik widzi ten, kto go wysłał, i każdy, kto ma dostęp do zadania (właściciel i osoby w zadaniu)
-- albo notatki (właściciel i osoby, którym ją udostępniono).
-- =====================================================================

-- ===== 1. Tabela =====
create table if not exists public.zalaczniki (
  id         uuid primary key,                                  -- nadaje przeglądarka (jest w znaczniku w treści)
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,   -- kto wysłał
  rodzaj     text check (rodzaj in ('zadanie', 'notatka')),     -- null = jeszcze nie zapisany w treści
  obiekt_id  text,                                              -- id zadania albo notatki
  nazwa      text not null check (char_length(nazwa) between 1 and 200),
  typ        text not null default '' check (char_length(typ) <= 150),
  rozmiar    bigint not null default 0 check (rozmiar >= 0),
  sciezka    text not null unique check (char_length(sciezka) <= 400),
  created_at timestamptz not null default now(),
  constraint zalaczniki_obiekt_razem check ((rodzaj is null) = (obiekt_id is null))
);
create index if not exists zalaczniki_obiekt on public.zalaczniki (rodzaj, obiekt_id);
create index if not exists zalaczniki_user on public.zalaczniki (user_id);

-- ===== 2. Funkcje dostępu (security definer, żeby nie wpaść w rekurencję RLS) =====
-- dostęp do zadania (właściciel albo osoba w zadaniu) albo notatki (właściciel albo udostępniona;
-- p_edycja = true wymaga prawa edycji udostępnionej notatki)
create or replace function public.zal_dostep(p_rodzaj text, p_obiekt text, p_edycja boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_rodzaj
    when 'zadanie' then exists (
      select 1 from tasks t
      where t.id::text = p_obiekt
        and (t.user_id = auth.uid()
             or exists (select 1 from task_members m where m.task_id = t.id and m.user_id = auth.uid())))
    when 'notatka' then exists (
      select 1 from notes n
      where n.id::text = p_obiekt
        and (n.user_id = auth.uid() or udostepniono_mi('notatka', p_obiekt, p_edycja)))
    else false
  end;
$$;

-- właściciel zadania albo notatki (może usuwać wszystkie jej załączniki)
create or replace function public.zal_wlasciciel_obiektu(p_rodzaj text, p_obiekt text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_rodzaj
    when 'zadanie' then exists (select 1 from tasks t where t.id::text = p_obiekt and t.user_id = auth.uid())
    when 'notatka' then exists (select 1 from notes n where n.id::text = p_obiekt and n.user_id = auth.uid())
    else false
  end;
$$;

-- dla polityk Storage: czy zalogowany może pobrać / usunąć plik o tej ścieżce
create or replace function public.zal_moze_czytac(p_sciezka text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from zalaczniki z
                 where z.sciezka = p_sciezka
                   and (z.user_id = auth.uid() or zal_dostep(z.rodzaj, z.obiekt_id, false)));
$$;

create or replace function public.zal_moze_usunac(p_sciezka text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from zalaczniki z
                 where z.sciezka = p_sciezka
                   and (z.user_id = auth.uid() or zal_wlasciciel_obiektu(z.rodzaj, z.obiekt_id)));
$$;

revoke all on function public.zal_dostep(text, text, boolean) from public, anon;
revoke all on function public.zal_wlasciciel_obiektu(text, text) from public, anon;
revoke all on function public.zal_moze_czytac(text) from public, anon;
revoke all on function public.zal_moze_usunac(text) from public, anon;
grant execute on function public.zal_dostep(text, text, boolean) to authenticated;
grant execute on function public.zal_wlasciciel_obiektu(text, text) to authenticated;
grant execute on function public.zal_moze_czytac(text) to authenticated;
grant execute on function public.zal_moze_usunac(text) to authenticated;

-- ===== 3. RLS tabeli =====
alter table public.zalaczniki enable row level security;

drop policy if exists "zalaczniki_czytaj" on public.zalaczniki;
create policy "zalaczniki_czytaj" on public.zalaczniki for select to authenticated
  using (user_id = auth.uid() or zal_dostep(rodzaj, obiekt_id, false));

-- wysłać plik może każdy zalogowany (najpierw bez przypisania), przypisać tylko tam, gdzie może pisać
drop policy if exists "zalaczniki_dodaj" on public.zalaczniki;
create policy "zalaczniki_dodaj" on public.zalaczniki for insert to authenticated
  with check (user_id = auth.uid() and (rodzaj is null or zal_dostep(rodzaj, obiekt_id, true)));

drop policy if exists "zalaczniki_przypisz" on public.zalaczniki;
create policy "zalaczniki_przypisz" on public.zalaczniki for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (rodzaj is null or zal_dostep(rodzaj, obiekt_id, true)));

-- usuwa ten, kto wysłał, albo właściciel zadania / notatki
drop policy if exists "zalaczniki_usun" on public.zalaczniki;
create policy "zalaczniki_usun" on public.zalaczniki for delete to authenticated
  using (user_id = auth.uid() or zal_wlasciciel_obiektu(rodzaj, obiekt_id));

-- zablokowane konto nic nie zrobi (jak na pozostałych tabelach)
drop policy if exists "zablokowani_stop" on public.zalaczniki;
create policy "zablokowani_stop" on public.zalaczniki as restrictive for all to authenticated
  using (not czy_zablokowany()) with check (not czy_zablokowany());

-- ===== 4. Kubełek Storage (prywatny, do 50 MB na plik) =====
insert into storage.buckets (id, name, public, file_size_limit)
values ('zalaczniki', 'zalaczniki', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "zalaczniki_storage_czytaj" on storage.objects;
create policy "zalaczniki_storage_czytaj" on storage.objects for select to authenticated
  using (bucket_id = 'zalaczniki'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.zal_moze_czytac(name)));

-- wysyłać można tylko do własnego folderu
drop policy if exists "zalaczniki_storage_wyslij" on storage.objects;
create policy "zalaczniki_storage_wyslij" on storage.objects for insert to authenticated
  with check (bucket_id = 'zalaczniki'
              and (storage.foldername(name))[1] = auth.uid()::text
              and not public.czy_zablokowany());

drop policy if exists "zalaczniki_storage_usun" on storage.objects;
create policy "zalaczniki_storage_usun" on storage.objects for delete to authenticated
  using (bucket_id = 'zalaczniki'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.zal_moze_usunac(name)));
