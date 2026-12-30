# Sekcja Finanse: projekt

Data: 2026-12-30. Stan: zatwierdzony przez użytkownika 2026-12-30.

## Po co

Użytkownik chce w jednym miejscu: wpisać, ile zarobił w danym miesiącu, podzielić to na własne kategorie wydatków (plan), dopisywać faktyczne wydatki i widzieć, ile odłożyć na swoje cele. Sekcja jest osobista: dane widzi tylko właściciel.

## Decyzje użytkownika

- Zarobek wpisywany za miesiąc (kilka wpisów w miesiącu sumuje się).
- Własne kategorie wydatków.
- **Plan i faktyczne wydatki razem** (wariant 3): plan na miesiąc w kategoriach + dopisywanie wydatków, pasek „wydane / plan” z ostrzeżeniem.
- **Cele z opcjonalnym terminem** (wariant 3): z terminem sekcja liczy miesięczną ratę i ostrzega, gdy nie zdążasz; bez terminu szacuje datę z dotychczasowego tempa.
- **Zapis: osobne tabele, RLS „tylko właściciel”** (wariant A), bez szyfrowania. Admin bazy (konsola, panel Supabase) widzi kwoty, tak jak w Cyklu.
- Ekran Miesiąc: **wszystkie 4 układy z przyciskiem Widok ▾** (lista z paskami, dwie kolumny, kafelki, pierścień + lista).

## Decyzje Claude (do poprawienia przez użytkownika)

- Domyślny układ Miesiąca: **lista z paskami**.
- Sekcja widoczna dla wszystkich w menu (jak Kalorie). **Pozycja: nad Cyklem** (Kalorie, Finanse, Cykl, Nauka), także w `ZAKLADKI` i `SEKCJE` (decyzja użytkownika). Podmenu: **Miesiąc**, **Cele**, **Statystyki**.
- Tylko złotówki. Kwoty z dwoma miejscami po przecinku, wpis przyjmuje przecinek i kropkę, format `1 234,50 zł`.
- Nowy miesiąc (bieżący albo przyszły, przy pierwszym otwarciu, gdy nie ma planu) dostaje **kopię planu z poprzedniego miesiąca**. Miesiące przeszłe bez planu zostają puste (przycisk „Skopiuj plan z poprzedniego miesiąca”).
- **Cel jest pozycją planu**: aktywny cel pojawia się w planie każdego miesiąca. „Odłożenie” to wydatek przypisany do celu, więc liczy się w wydatkach miesiąca i jednocześnie w postępie celu.
- Pasek kategorii: od 80% planu pomarańczowy, powyżej 100% czerwony z „ponad o N zł”. Kategoria bez planu, ale z wydatkami: sama suma, „bez planu”.
- „Zostaje” w miesiącu = suma zarobków − suma wszystkich wydatków (w tym wpłat na cele).
- Przy zakończonym (przeszłym) miesiącu z dodatnim „Zostaje” przycisk **„Przenieś resztę na cel”** (wybór celu) tworzy wpłatę na cel z datą ostatniego dnia tego miesiąca. W bieżącym miesiącu przycisk też jest, z datą dziś.
- Usunięcie kategorii: jej wydatki przechodzą do „Bez kategorii”, wiersze planu znikają (z potwierdzeniem, które mówi ile wydatków to dotyczy).
- Cel osiągnięty: przycisk „Osiągnięty” (albo automatycznie proponowany, gdy zebrane ≥ kwota) przenosi go do listy osiągniętych i usuwa z planu kolejnych miesięcy; dane zostają. Usunięcie celu: wpłaty przechodzą do „Bez kategorii”.
- Kolory kategorii i celów: automatycznie z 10 kolorów stanów (spoza palety motywu, jak `CZ_KOLORY`), do zmiany w edycji kategorii.
- Czas w sekcji `finanse` liczony, ale widoczny tylko dla właściciela (jak Cykl), bez rangi i bez kafelka w profilu.
- Bez archiwum, gwiazdek i udostępniania (YAGNI; usuwanie z potwierdzeniem).

- **Telefon (decyzja użytkownika):** CSS dopasowany do korzystania na telefonie od 360 px szerokości: pasek przycisków zawija się, przyciski dotykowe min. 40 px wysokości, pola kwot `inputmode="decimal"`, okienko wpisu na pełną szerokość (maks. 92vw) z przyciskami na dole, kafelki w 2 kolumnach (< 500 px), kolumny i pierścień układają się w jedną kolumnę (< 900 px), tabela statystyk przewijana w poziomie, nic nie wychodzi poza ekran (brak przewijania w poziomie strony). Testy sprawdzają szerokość 375 px.

## Poza zakresem (na teraz)

Wiele walut, konta bankowe i salda, import z banku, wypłata pieniędzy z celu (kwoty tylko dodatnie), cykliczne wydatki dodawane automatycznie, udostępnianie, szyfrowanie.

## Ekrany

### Miesiąc (`#fiMiesiac`)

Pasek: `Grudzień 2026 ◀ ▶ Dziś`, **+ Wydatek**, **+ Zarobek**, **✎ Plan**, **Widok ▾**.
Podsumowanie: Zarobek · Wydane · Zostaje (czerwone, gdy ujemne).
Zarobki miesiąca: zwijana lista wpisów (kwota, opis, ✎, ✕).

Widoki (`zenithWidokFinansow`, klucz w `UST_KLUCZE`):
1. **lista** (domyślny): wiersz kategorii/celu: nazwa, `wydane / plan`, pasek; klik rozwija wydatki kategorii (data, opis, kwota, ✎, ✕).
2. **kolumny**: od 900 px plan z lewej, lista wydatków miesiąca z prawej; klik w kategorię filtruje wydatki; węziej jak lista.
3. **kafelki**: siatka kafelków z procentem; klik otwiera wydatki kategorii i pole szybkiego wpisu z tą kategorią.
4. **pierścień**: `conic-gradient` z udziałem kategorii w wydanych (środek: % zarobku wydany), pod spodem lista jak w 1.

**✎ Plan**: tryb edycji w miejscu: kwota planu przy każdej kategorii i celu, dodaj kategorię (nazwa 1–30 znaków, bez duplikatów bez wielkości liter), zmień nazwę/kolor, usuń, kolejność ↑↓. Przy celu z terminem podpowiedź „rata: 550 zł”.

**Okienko wpisu** (`<dialog id="fiOkno">`, w `#aplikacja`): wydatek (kwota, kategoria albo cel, data domyślnie dziś w bieżącym miesiącu / 1. dzień w innym, opis do 100 znaków) albo zarobek (kwota, opis). Enter zapisuje. Kwota > 0, maks. 10 000 000. Edycja tym samym okienkiem.

### Cele (`#fiCele`)

Karty aktywnych celów: nazwa, `zebrane / kwota`, pasek, termin („do maja 2027”) i rata („odkładaj 550 zł/mies.”), ostrzeżenie „w tym miesiącu odłożono mniej niż rata” albo „termin minął”; bez terminu prognoza „przy obecnym tempie: sierpień 2027” (średnia wpłat z ostatnich 3 miesięcy z wpłatami; brak wpłat = „zacznij odkładać, żeby zobaczyć prognozę”). Przyciski: **+ Wpłać** (okienko z wybranym celem), **Edytuj**, **Osiągnięty**, **Usuń**. Niżej zwinięte „Osiągnięte (N)”. **+ Nowy cel**: nazwa, kwota, termin (miesiąc, opcjonalny), kolor.

Rata = (kwota − zebrane przed bieżącym miesiącem) / liczba miesięcy od bieżącego do terminu włącznie, zaokrąglona w górę do złotówki; termin w przeszłości = cała brakująca kwota.

### Statystyki (`#fiStaty`)

Zakres: ostatnie 12 miesięcy / ten rok / poprzedni rok. Kafelki: zarobki razem, wydatki razem, odłożone na cele, średnio odkładane miesięcznie (% zarobków). Wykres słupkowy Chart.js zarobki vs wydatki po miesiącach, pierścień kategorii w zakresie, tabela miesięcy (zarobek, wydane, na cele, zostało).

## Baza (`sql/finanse/finanse.sql`, wymaga `uzytkownicy.sql`)

Wszystkie tabele: `user_id uuid default auth.uid()`, RLS tylko właściciel (select/insert/update/delete), restrykcyjna `zablokowani_stop`, `created_at`.

- `fi_kategorie`: `id`, `nazwa` (1–30), `kolor` (#RRGGBB), `kolejnosc int`; unikalne `(user_id, lower(nazwa))`.
- `fi_cele`: `id`, `nazwa` (1–40), `kwota numeric(12,2) > 0`, `termin date null` (1. dzień miesiąca), `kolor`, `kolejnosc`, `osiagniety timestamptz null`.
- `fi_zarobki`: `id`, `miesiac date` (1. dzień), `kwota numeric(12,2) > 0`, `opis` (≤ 100).
- `fi_plan`: `id`, `miesiac date`, `kategoria_id` → `fi_kategorie` on delete cascade, `cel_id` → `fi_cele` on delete cascade, `kwota numeric(12,2) >= 0`; check: dokładnie jedno z `kategoria_id`/`cel_id`; unikalne `(user_id, miesiac, kategoria_id)` i `(user_id, miesiac, cel_id)`.
- `fi_wydatki`: `id`, `dzien date`, `kwota numeric(12,2) > 0`, `kategoria_id` on delete set null, `cel_id` on delete set null, `opis` (≤ 100); check: nie oba naraz.
- Indeksy po `(user_id, dzien)`, `(user_id, miesiac)`, `(user_id, cel_id)`.
- Klucze obce do kategorii i celów muszą należeć do tego samego użytkownika (wyzwalacz albo polityka z `exists`).

Po nim ponownie `uzytkownicy/czas.sql` (sekcja `finanse` w `check`, czytanie tylko przez właściciela) i `uzytkownicy/rangi.sql` (`rangi_czas` bez `finanse`).

Pobieranie: miesiąc = zarobki, plan i wydatki z jego zakresu dat; wpłaty na cele (`cel_id is not null`) i statystyki porcjami po 1000 (`.range`).

## Integracja z aplikacją

Prefiks `fi`. `js/finanse.js`, `css/finanse.css` (mechanika, potem wygląd w kolorach palety), HTML w `app.html`. `ZAKLADKI`, `SEKCJE`, `PRZELACZNIKI` (`finanse: pokazFi`), `CZ_SEKCJE` i `CZ_KOLORY`. Daty lokalnie. Bez `user_id` z klienta. Teksty przez `textContent`. Przyciski `btn` / `btn-usun`. Bez SQL sekcja pokazuje w `#fiBlad`, co uruchomić.

## Testy

Atrapa `db`: rachunki (sumy, Zostaje, rata, prognoza, granice terminu), kopiowanie planu, 4 widoki, okienko z walidacją, edycja planu, usunięcie kategorii i celu, przeniesienie reszty, cele osiągnięte, statystyki, brak SQL, kolizje nazw. Nie na prawdziwym Supabase.
