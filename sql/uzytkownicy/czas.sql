-- Zenith: faktyczny czas korzystania z sekcji (js/czas.js).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcja czy_zablokowany()).
--
-- Przeglądarka liczy czas w widocznej sekcji (bez karty w tle i bez AFK: 5 min bez ruchu myszy,
-- klawiatury i dotyku) i co minutę dopisuje sekundy funkcją czas_dodaj.
-- Jeden wiersz = jeden użytkownik, jeden dzień (lokalny dzień przeglądarki), jedna sekcja.
-- Czas widzą wszyscy zalogowani (decyzja użytkownika, jak reszta statystyk w profilu), poza sekcją Kalorie (patrz polityka czas_czytaj).

create table if not exists public.czas_sekcji (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dzien date not null,
  sekcja text not null check (sekcja in ('glowna', 'kalendarz', 'zadania', 'notatki', 'trening', 'kalorie', 'finanse', 'cykl', 'nauka',
                                         'linki', 'uzytkownicy', 'hasla', 'admin', 'changelog', 'zasoby')),
  sekundy integer not null default 0 check (sekundy between 0 and 86400),
  primary key (user_id, dzien, sekcja)
);

-- lista sekcji (tabela mogła powstać ze starszą listą, więc ograniczenie zakładane od nowa)
alter table public.czas_sekcji drop constraint if exists czas_sekcji_sekcja_check;
alter table public.czas_sekcji add constraint czas_sekcji_sekcja_check check (sekcja in ('glowna', 'kalendarz', 'zadania', 'notatki',
  'trening', 'kalorie', 'finanse', 'cykl', 'nauka', 'linki', 'uzytkownicy', 'hasla', 'admin', 'changelog', 'zasoby'));

alter table public.czas_sekcji enable row level security;

-- czytają wszyscy zalogowani, zmienia tylko właściciel (i tak przez czas_dodaj).
-- Wyjątek: czas w sekcji Kalorie widzi tylko właściciel, chyba że włączył profile_dodatki.czas_kalorie
-- (kolumna z kalorie.sql; bez niej Kalorie widzi zawsze tylko właściciel). czas_podsumowanie dziedziczy tę zasadę.
drop policy if exists "czas_czytaj" on public.czas_sekcji;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profile_dodatki' and column_name = 'czas_kalorie') then
    execute $p$create policy "czas_czytaj" on public.czas_sekcji for select to authenticated
      using ((sekcja <> 'kalorie' or user_id = auth.uid()
             or exists (select 1 from public.profile_dodatki p where p.user_id = czas_sekcji.user_id and p.czas_kalorie))
             and (sekcja <> 'cykl' or user_id = auth.uid())
             and (sekcja <> 'finanse' or user_id = auth.uid()))$p$;
  else
    execute $p$create policy "czas_czytaj" on public.czas_sekcji for select to authenticated
      using ((sekcja <> 'kalorie' or user_id = auth.uid())
             and (sekcja <> 'cykl' or user_id = auth.uid())
             and (sekcja <> 'finanse' or user_id = auth.uid()))$p$;
  end if;
end $$;

drop policy if exists "czas_dodaj" on public.czas_sekcji;
create policy "czas_dodaj" on public.czas_sekcji for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "czas_zmien" on public.czas_sekcji;
create policy "czas_zmien" on public.czas_sekcji for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "zablokowani_stop" on public.czas_sekcji;
create policy "zablokowani_stop" on public.czas_sekcji as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

-- dopisuje sekundy: wpisy = { "2026-12-23": { "zadania": 120, "trening": 45 }, ... }
-- Dni starsze niż 7 dni i z przyszłości (poza strefą czasową) oraz nieznane sekcje są pomijane.
-- Suma dnia w sekcji nie przekroczy 24 h.
create or replace function public.czas_dodaj(wpisy jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  d record;
  s record;
  dzien date;
  ile integer;
begin
  if auth.uid() is null or jsonb_typeof(wpisy) <> 'object' then return; end if;
  for d in select * from jsonb_each(wpisy) loop
    continue when d.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(d.value) <> 'object';
    dzien := d.key::date;
    continue when dzien < current_date - 7 or dzien > current_date + 1;
    for s in select * from jsonb_each(d.value) loop
      continue when jsonb_typeof(s.value) <> 'number';
      continue when s.key not in ('glowna', 'kalendarz', 'zadania', 'notatki', 'trening', 'kalorie', 'finanse', 'cykl', 'nauka',
                                  'linki', 'uzytkownicy', 'hasla', 'admin', 'changelog', 'zasoby');
      ile := least(86400, greatest(0, floor((s.value)::text::numeric)))::integer;
      continue when ile = 0;
      insert into czas_sekcji (user_id, dzien, sekcja, sekundy)
      values (auth.uid(), dzien, s.key, ile)
      on conflict (user_id, dzien, sekcja) do update
        set sekundy = least(86400, czas_sekcji.sekundy + excluded.sekundy);
    end loop;
  end loop;
end $$;

revoke all on function public.czas_dodaj(jsonb) from public, anon;
grant execute on function public.czas_dodaj(jsonb) to authenticated;

-- sumy osoby na sekcję: dziś, ten tydzień (od poniedziałku), ten miesiąc, całość.
-- "dzis" podaje przeglądarka (lokalna data), bo strefa czasowa serwera psuje dzień po północy.
create or replace function public.czas_podsumowanie(osoba uuid, dzis date)
returns table (sekcja text, dzis_s bigint, tydzien_s bigint, miesiac_s bigint, caly_s bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select c.sekcja,
         coalesce(sum(c.sekundy) filter (where c.dzien = dzis), 0),
         coalesce(sum(c.sekundy) filter (where c.dzien between date_trunc('week', dzis)::date and dzis), 0),
         coalesce(sum(c.sekundy) filter (where c.dzien between date_trunc('month', dzis)::date and dzis), 0),
         coalesce(sum(c.sekundy), 0)
  from czas_sekcji c
  where c.user_id = osoba
  group by c.sekcja;
$$;

revoke all on function public.czas_podsumowanie(uuid, date) from public, anon;
grant execute on function public.czas_podsumowanie(uuid, date) to authenticated;
