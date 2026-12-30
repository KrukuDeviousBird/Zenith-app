# Wydatki przypięte do wydarzeń w kalendarzu: projekt

Data: 2026-12-30. Stan: do zatwierdzenia.

## Po co

Użytkownik chce przy wydarzeniu w kalendarzu widzieć i dodawać wydatki z sekcji Finanse (np. wyjazd: paliwo, parking, bilety), a w Finansach widzieć, z jakim wydarzeniem wiąże się wydatek.

## Decyzje użytkownika

- W okienku wydarzenia: **nowy wydatek** (trafia do Finansów) i **przypięcie istniejącego**.
- Wygląd: **sekcja „Wydatki” jak „Zadania”**: suma, lista z ✎ i ✕, przyciski pod spodem.
- Dodatkowo: **znaczek „💸 230 zł” na wydarzeniu** w kalendarzu, **„📅 nazwa wydarzenia” przy wydatku w Finansach** (klik otwiera wydarzenie), **pole „Wydarzenie” w okienku wydatku** w Finansach.
- Zapis: **kolumna `fi_wydatki.wydarzenie_id`** (wariant A). Wydatek należy do najwyżej jednego wydarzenia.

## Podejścia (rozważone)

- **A (wybrane): kolumna przy wydatku.** RLS „tylko właściciel” zostaje, więc przy wspólnym wydarzeniu każdy widzi tylko swoje wydatki. Najmniej kodu.
- B: osobna tabela powiązań jak `wydarzenia_zadania`. Pozwala na kilka wydarzeń na wydatek, ale trzeba pilnować prywatności powiązań; więcej zapytań. Odrzucone.
- Zapis kwot w samym wydarzeniu: odpada, bo wydarzenia bywają wspólne.

## Baza (`sql/finanse/finanse_kalendarz.sql`, nowy plik)

Wymaga `finanse.sql` i `kalendarz.sql`. Można uruchamiać wiele razy.

- `alter table fi_wydatki add column if not exists wydarzenie_id bigint references wydarzenia(id) on delete set null`, indeks `(user_id, wydarzenie_id)`.
- Wyzwalacz (security definer, osobne `if` na kolumny): przy wstawieniu albo zmianie `wydarzenie_id` na niepuste wydarzenie musi być widoczne dla właściciela wydatku (`kal_wlasciciel(id) = user_id` albo osoba w `wydarzenia_osoby`). Inaczej błąd „Nie masz dostępu do tego wydarzenia”.
- Usunięcie wydarzenia na zawsze odpina wydatek (set null); wydatek zostaje. Wydarzenie w archiwum: powiązanie zostaje, wydarzenie po prostu nie jest widoczne.

## Kalendarz

- `wczytajKalendarz` pobiera dodatkowo moje wydatki z `wydarzenie_id is not null` (porcjami po 1000) → `kalWydatki`. Błąd brakującej kolumny = funkcja wyłączona bez psucia kalendarza.
- **Okienko wydarzenia**, sekcja `#kalWydatkiWyd` pod Zadaniami, widoczna dla każdego, kto widzi wydarzenie (wydatek jest prywatny, więc prawo edycji wydarzenia nie jest potrzebne):
  - Wydarzenie jednorazowe: wszystkie przypięte wydatki. Powtarzane: wydatki z dnia otwartego wystąpienia, pod spodem „Cała seria: 920,00 zł (6)”.
  - Nagłówek „Wydatki · 230,00 zł”, wiersz: data, opis, kategoria albo cel, kwota, ✎ (okienko wydatku z Finansów), ✕ (odepnij; wydatek zostaje w Finansach).
  - **+ Nowy wydatek**: okienko wydatku z Finansów (`fiOkno`) z datą otwartego wystąpienia i ustawionym wydarzeniem. Okienko Finansów otwiera się nad okienkiem wydarzenia; po zapisie sekcja się odświeża.
  - **+ Przypnij wydatek**: wyszukiwarka moich nieprzypiętych wydatków (po opisie i kategorii, bez polskich znaków), domyślnie z ±30 dni od dnia wystąpienia, maks. 20, ↑/↓ + Enter albo klik; Esc zamyka formularz.
- **Znaczek** `.kalWydZnaczek` „💸 230 zł” w chipach (miesiąc, tydzień) i w metadanych wierszy (lista, panel dnia, strona główna), tak jak `.kalZadZnaczek`. Suma moich wydatków tego wystąpienia (powtarzane) albo wszystkich (jednorazowe).

## Finanse

- Przy wydatku z `wydarzenie_id` przycisk „📅 tytuł” (tytuł z `kalWydarzenia`), klik otwiera wydarzenie w dniu wydatku. Wydarzenie niewidoczne (archiwum, brak dostępu): bez przycisku.
- Okienko wydatku: pole **Wydarzenie** (`select`): „— brak —” + wydarzenia z wybranego dnia (z `kalElementy`), odświeżane przy zmianie daty; przy edycji przypięte wydarzenie z innego dnia zostaje na liście. Tylko dla wydatku (nie zarobku i nie przeniesienia reszty).
- Okienko otwierane z kalendarza wczytuje kategorie i cele, jeśli Finanse nie były jeszcze otwierane.
- Bez nowego SQL pole jest ukryte, a zapis idzie bez kolumny.

## Decyzje Claude (do poprawienia)

- Plik SQL osobny, bo wymaga obu sekcji naraz.
- ✕ w kalendarzu odpina, a nie usuwa (usuwanie zostaje w Finansach, jak przy zadaniach).
- Przypinać wydatek może każdy, kto widzi wydarzenie, bez prawa edycji.
- Bez wydatków w podglądzie Cyklu, na stronie głównej tylko znaczek przy wydarzeniu.

## Testy

Atrapa `db`: wczytanie, sekcja w okienku (jednorazowe, powtarzane, seria), nowy wydatek z kalendarza, przypinanie z wyszukiwarką i klawiaturą, odpinanie, znaczek w widokach, „📅” w Finansach z otwarciem wydarzenia, pole Wydarzenie przy zmianie daty i edycji, brak SQL, regresje Kalendarza, Finansów i strony głównej. Nie na prawdziwym Supabase.
