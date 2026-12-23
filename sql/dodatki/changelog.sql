-- Zenith: sekcja Changelog (wpisy administratora; commity i wydania pobiera strona prosto z GitHuba).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcje czy_admin() i czy_zablokowany()).
--
-- Czytać mogą wszyscy zalogowani, dodawać, zmieniać i usuwać tylko administrator.

create table if not exists changelog (
  id bigint generated always as identity primary key,
  wersja text check (wersja is null or length(wersja) <= 30),
  typ text not null default 'nowosc' check (typ in ('nowosc', 'poprawka', 'zmiana')),
  tytul text not null check (length(btrim(tytul)) between 1 and 150),
  tresc text not null default '' check (length(tresc) <= 5000),
  autor uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists changelog_created_idx on changelog (created_at desc);

alter table changelog enable row level security;

drop policy if exists "changelog_czytaj" on changelog;
create policy "changelog_czytaj" on changelog for select to authenticated using (true);

drop policy if exists "changelog_admin_dodaj" on changelog;
create policy "changelog_admin_dodaj" on changelog for insert to authenticated
  with check ((select czy_admin()));

drop policy if exists "changelog_admin_zmien" on changelog;
create policy "changelog_admin_zmien" on changelog for update to authenticated
  using ((select czy_admin())) with check ((select czy_admin()));

drop policy if exists "changelog_admin_usun" on changelog;
create policy "changelog_admin_usun" on changelog for delete to authenticated
  using ((select czy_admin()));

-- zablokowane konto: brak dostępu (jak w uzytkownicy.sql)
drop policy if exists "zablokowani_stop" on changelog;
create policy "zablokowani_stop" on changelog as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

-- autor zawsze ten, kto dodał (nie da się podszyć ani zmienić przy edycji); updated_at przy zmianie
create or replace function public.changelog_autor()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.autor := auth.uid();
    new.created_at := now();
    new.updated_at := null;
  else
    new.autor := old.autor;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists changelog_autor on changelog;
create trigger changelog_autor before insert or update on changelog
  for each row execute function changelog_autor();

-- ===== pozycje z GitHuba usunięte z changeloga przez admina =====
-- Commitów i wydań nie da się skasować z GitHuba, więc zapamiętujemy, których nie pokazywać
-- (rodzaj 'commit' + pełny sha albo 'wydanie' + tag). Czytają wszyscy zalogowani, zmienia tylko admin.
create table if not exists changelog_ukryte (
  rodzaj text not null check (rodzaj in ('commit', 'wydanie')),
  klucz text not null check (length(klucz) between 1 and 200),
  ukryl uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (rodzaj, klucz)
);

alter table changelog_ukryte enable row level security;

drop policy if exists "changelog_ukryte_czytaj" on changelog_ukryte;
create policy "changelog_ukryte_czytaj" on changelog_ukryte for select to authenticated using (true);

drop policy if exists "changelog_ukryte_dodaj" on changelog_ukryte;
create policy "changelog_ukryte_dodaj" on changelog_ukryte for insert to authenticated
  with check ((select czy_admin()));

drop policy if exists "changelog_ukryte_usun" on changelog_ukryte;
create policy "changelog_ukryte_usun" on changelog_ukryte for delete to authenticated
  using ((select czy_admin()));

drop policy if exists "zablokowani_stop" on changelog_ukryte;
create policy "zablokowani_stop" on changelog_ukryte as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));
