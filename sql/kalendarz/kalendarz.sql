-- Zenith: sekcja Kalendarz (wydarzenia, wspólne wydarzenia z uprawnieniami, prośby o usunięcie).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.
-- Wymaga wcześniej uruchomionego uzytkownicy.sql (funkcja czy_zablokowany()).
--
-- Zasady:
--  * wydarzenie widzi właściciel i dodane do niego osoby,
--  * właściciel zmienia wszystko, dodaje osoby i nadaje im prawa (edycja, zapraszanie),
--  * osoba z prawem edycji zmienia szczegóły wydarzenia, ale go nie usuwa: może tylko poprosić
--    o usunięcie (kolumna usun_prosba), a usuwa (albo odrzuca prośbę) właściciel,
--  * osoba z prawem zapraszania dodaje kolejne osoby, ale nie może dać im więcej, niż sama ma,
--  * każda dodana osoba może sama opuścić wydarzenie.

create table if not exists wydarzenia (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),                 -- właściciel
  tytul text not null check (length(btrim(tytul)) between 1 and 200),
  opis text not null default '' check (length(opis) <= 5000),
  miejsce text check (miejsce is null or length(miejsce) <= 200),
  data date not null,                                       -- dzień (pierwszego) wystąpienia
  caly_dzien boolean not null default false,
  od time,                                                  -- null przy całym dniu
  "do" time,
  kategoria text check (kategoria is null or length(kategoria) <= 30),
  kolor text not null default '#A7A7E1' check (kolor ~ '^#[0-9A-Fa-f]{6}$'),
  powtarzanie text not null default 'brak' check (powtarzanie in ('brak', 'dzien', 'tydzien', 'miesiac', 'rok')),
  powtarzanie_do date,                                      -- ostatni dzień powtarzania (null = bez końca)
  przypomnienie int check (przypomnienie is null or przypomnienie between 0 and 10080),   -- minuty przed
  usun_prosba uuid,                                         -- kto prosi o usunięcie (czeka na właściciela)
  usun_prosba_czas timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  check (powtarzanie_do is null or powtarzanie_do >= data),
  check (caly_dzien or od is not null),
  check ("do" is null or od is null or "do" > od)
);
create index if not exists wydarzenia_user_idx on wydarzenia (user_id);
create index if not exists wydarzenia_data_idx on wydarzenia (data);

create table if not exists wydarzenia_osoby (
  wydarzenie_id bigint not null references wydarzenia (id) on delete cascade,
  user_id uuid not null,
  moze_edytowac boolean not null default false,
  moze_zapraszac boolean not null default false,
  dodal uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (wydarzenie_id, user_id)
);
create index if not exists wydarzenia_osoby_user_idx on wydarzenia_osoby (user_id);

alter table wydarzenia enable row level security;
alter table wydarzenia_osoby enable row level security;

-- ===== funkcje pomocnicze (security definer: polityki obu tabel odwołują się do siebie nawzajem,
--       bez tego RLS wpadałby w nieskończoną rekurencję) =====

create or replace function public.kal_wlasciciel(p_id bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select user_id from wydarzenia where id = p_id
$$;

create or replace function public.kal_czlonek(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wydarzenia_osoby where wydarzenie_id = p_id and user_id = auth.uid())
$$;

create or replace function public.kal_moze_edytowac(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wydarzenia_osoby
                 where wydarzenie_id = p_id and user_id = auth.uid() and moze_edytowac)
$$;

create or replace function public.kal_moze_zapraszac(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wydarzenia_osoby
                 where wydarzenie_id = p_id and user_id = auth.uid() and moze_zapraszac)
$$;

revoke all on function public.kal_wlasciciel(bigint), public.kal_czlonek(bigint),
  public.kal_moze_edytowac(bigint), public.kal_moze_zapraszac(bigint) from public, anon;
grant execute on function public.kal_wlasciciel(bigint), public.kal_czlonek(bigint),
  public.kal_moze_edytowac(bigint), public.kal_moze_zapraszac(bigint) to authenticated;

-- ===== polityki: wydarzenia =====

drop policy if exists "wydarzenia_czytaj" on wydarzenia;
create policy "wydarzenia_czytaj" on wydarzenia for select to authenticated
  using (user_id = (select auth.uid()) or kal_czlonek(id));

drop policy if exists "wydarzenia_dodaj" on wydarzenia;
create policy "wydarzenia_dodaj" on wydarzenia for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "wydarzenia_zmien" on wydarzenia;
create policy "wydarzenia_zmien" on wydarzenia for update to authenticated
  using (user_id = (select auth.uid()) or kal_moze_edytowac(id))
  with check (user_id = (select auth.uid()) or kal_moze_edytowac(id));

drop policy if exists "wydarzenia_usun" on wydarzenia;
create policy "wydarzenia_usun" on wydarzenia for delete to authenticated
  using (user_id = (select auth.uid()));

-- ===== polityki: osoby w wydarzeniu =====

drop policy if exists "wydarzenia_osoby_czytaj" on wydarzenia_osoby;
create policy "wydarzenia_osoby_czytaj" on wydarzenia_osoby for select to authenticated
  using (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or kal_czlonek(wydarzenie_id));

drop policy if exists "wydarzenia_osoby_dodaj" on wydarzenia_osoby;
create policy "wydarzenia_osoby_dodaj" on wydarzenia_osoby for insert to authenticated
  with check (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or kal_moze_zapraszac(wydarzenie_id));

drop policy if exists "wydarzenia_osoby_zmien" on wydarzenia_osoby;
create policy "wydarzenia_osoby_zmien" on wydarzenia_osoby for update to authenticated
  using (kal_wlasciciel(wydarzenie_id) = (select auth.uid()))
  with check (kal_wlasciciel(wydarzenie_id) = (select auth.uid()));

drop policy if exists "wydarzenia_osoby_usun" on wydarzenia_osoby;
create policy "wydarzenia_osoby_usun" on wydarzenia_osoby for delete to authenticated
  using (kal_wlasciciel(wydarzenie_id) = (select auth.uid()) or user_id = (select auth.uid()));

-- zablokowane konto: brak dostępu (jak w uzytkownicy.sql)
drop policy if exists "zablokowani_stop" on wydarzenia;
create policy "zablokowani_stop" on wydarzenia as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));
drop policy if exists "zablokowani_stop" on wydarzenia_osoby;
create policy "zablokowani_stop" on wydarzenia_osoby as restrictive for all to authenticated
  using (not (select czy_zablokowany())) with check (not (select czy_zablokowany()));

-- ===== wyzwalacze =====

-- wydarzenie: właściciel się nie zmienia; prośbę o usunięcie może złożyć (albo cofnąć) tylko osoba z prawem
-- edycji, a odrzucić właściciel; właściciel nie składa prośby (po prostu usuwa)
create or replace function public.wydarzenia_straz()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    new.usun_prosba := null;
    new.usun_prosba_czas := null;
    new.created_at := now();
    new.updated_at := null;
    return new;
  end if;

  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.updated_at := now();

  if new.usun_prosba is distinct from old.usun_prosba and auth.uid() is not null then
    if auth.uid() = old.user_id then
      -- właściciel: tylko odrzucenie prośby
      if new.usun_prosba is not null then
        raise exception 'Właściciel nie prosi o usunięcie, tylko usuwa wydarzenie';
      end if;
    elsif not (
      (old.usun_prosba is null and new.usun_prosba = auth.uid())         -- złożenie prośby
      or (old.usun_prosba = auth.uid() and new.usun_prosba is null)      -- cofnięcie własnej
    ) then
      raise exception 'Nie możesz zmienić cudzej prośby o usunięcie';
    end if;
    new.usun_prosba_czas := case when new.usun_prosba is null then null else now() end;
  else
    new.usun_prosba_czas := old.usun_prosba_czas;
  end if;
  return new;
end $$;

drop trigger if exists wydarzenia_straz on wydarzenia;
create trigger wydarzenia_straz before insert or update on wydarzenia
  for each row execute function wydarzenia_straz();

-- osoby: właściciela nie dodaje się do własnego wydarzenia; zapraszający nie-właściciel nie daje więcej,
-- niż sam ma (prawa zapraszania nie przekazuje wcale); przy zmianie nie da się przepiąć wiersza
create or replace function public.wydarzenia_osoby_straz()
returns trigger language plpgsql as $$
declare
  wlasc uuid := kal_wlasciciel(new.wydarzenie_id);
begin
  if tg_op = 'INSERT' then
    if new.user_id = wlasc then
      raise exception 'Ta osoba jest właścicielem wydarzenia';
    end if;
    new.dodal := auth.uid();
    new.created_at := now();
    if auth.uid() is not null and auth.uid() <> wlasc then
      new.moze_zapraszac := false;
      if not kal_moze_edytowac(new.wydarzenie_id) then
        new.moze_edytowac := false;
      end if;
    end if;
  else
    new.wydarzenie_id := old.wydarzenie_id;
    new.user_id := old.user_id;
    new.dodal := old.dodal;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

drop trigger if exists wydarzenia_osoby_straz on wydarzenia_osoby;
create trigger wydarzenia_osoby_straz before insert or update on wydarzenia_osoby
  for each row execute function wydarzenia_osoby_straz();
