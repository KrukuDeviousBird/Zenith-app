-- Zenith: schemat bazy dla modułu Nauka
-- (przedmioty, tematy, egzaminy, cele, talie, fiszki, powtórki, sesje nauki, ściągi).
-- Uruchom w Supabase: SQL Editor -> New query -> wklej całość -> Run. Skrypt można uruchamiać wielokrotnie.

-- ===== przedmioty i ich tematy =====
create table if not exists przedmioty (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text not null
);

-- ściągi są przed tematami, bo temat może wskazywać na ściągę
create table if not exists sciagi (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  przedmiot_id bigint references przedmioty(id) on delete set null,
  tytul text not null,
  tagi text not null default '',          -- np. "#matura #wzory"
  tresc text not null default '',
  przypieta boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists tematy (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  przedmiot_id bigint not null references przedmioty(id) on delete cascade,
  nazwa text not null,
  zrobiony boolean not null default false,
  link text,                               -- tylko http(s), sprawdzane w przeglądarce
  sciaga_id bigint references sciagi(id) on delete set null
);

create table if not exists egzaminy (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  przedmiot_id bigint not null references przedmioty(id) on delete cascade,
  nazwa text not null,
  data date not null
);

-- cele tygodniowe: jeden wiersz na użytkownika
create table if not exists cele_nauki (
  user_id uuid primary key default auth.uid(),
  minuty_tydzien int not null default 300 check (minuty_tydzien >= 0),
  powtorki_tydzien int not null default 200 check (powtorki_tydzien >= 0)
);

-- ===== talie, fiszki i historia powtórek =====
create table if not exists talie (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  przedmiot_id bigint references przedmioty(id) on delete set null,
  nazwa text not null
);

create table if not exists fiszki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  talia_id bigint not null references talie(id) on delete cascade,
  przod text not null,
  tyl text not null,
  interwal int not null default 0,          -- dni do następnej powtórki
  latwosc numeric not null default 2.5,     -- współczynnik łatwości (algorytm SM-2)
  powtorzen int not null default 0,         -- udane powtórki z rzędu
  nastepna date not null default current_date
);
create index if not exists fiszki_talia_idx on fiszki (talia_id);

-- każda odpowiedź w powtórce (do statystyk); usunięcie fiszki nie kasuje historii
create table if not exists powtorki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  fiszka_id bigint references fiszki(id) on delete set null,
  ocena smallint not null check (ocena between 1 and 4),   -- 1 nie wiem, 2 trudne, 3 dobrze, 4 łatwe
  data date not null default current_date
);
create index if not exists powtorki_user_data_idx on powtorki (user_id, data);

-- ===== sesje nauki (stoper, Pomodoro, wpisy ręczne) =====
create table if not exists sesje_nauki (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  przedmiot_id bigint references przedmioty(id) on delete set null,
  minuty int not null check (minuty > 0),
  data date not null default current_date,
  opis text
);
create index if not exists sesje_user_data_idx on sesje_nauki (user_id, data);

-- ===== Row Level Security: każdy widzi i zmienia tylko swoje wiersze =====
do $$
declare t text;
begin
  foreach t in array array['przedmioty', 'sciagi', 'tematy', 'egzaminy', 'cele_nauki',
                           'talie', 'fiszki', 'powtorki', 'sesje_nauki'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_moje', t);
    execute format('create policy %I on %I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_moje', t);
  end loop;
end $$;

-- ===== statystyki: suma minut i powtórek na dzień =====
-- Liczone w bazie, bo surowych powtórek może być więcej niż 1000 (limit wierszy jednego zapytania).
-- security invoker = działa z uprawnieniami użytkownika, więc RLS nadal obowiązuje.
create or replace function public.nauka_dni(od date)
returns table (dzien date, minuty bigint, powtorki bigint, udane bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select x.dzien, sum(x.minuty)::bigint, sum(x.powtorki)::bigint, sum(x.udane)::bigint
  from (
    select s.data as dzien, s.minuty, 0 as powtorki, 0 as udane
      from sesje_nauki s where s.user_id = auth.uid() and s.data >= od
    union all
    select p.data, 0, 1, case when p.ocena >= 2 then 1 else 0 end
      from powtorki p where p.user_id = auth.uid() and p.data >= od
  ) x
  group by x.dzien
  order by x.dzien;
$$;

revoke all on function public.nauka_dni(date) from public, anon;
grant execute on function public.nauka_dni(date) to authenticated;
