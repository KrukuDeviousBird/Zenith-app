# Sekcja „Cykl”: projekt

Data: 2026-12-28. Stan: do zatwierdzenia przez użytkownika.

## 1. Cel i dlaczego

Partnerka użytkownika prowadzi w Zenith dziennik cyklu (okres, objawy, przewidywania), a użytkownik dostaje podgląd: fazę, przewidywany okres, dzisiejsze samopoczucie, wspólne serduszka i **wskazówki, co może dla niej zrobić** („znajdź dla niej więcej czasu”, „kup coś słodkiego”). Sekcja powstaje **na próbę** (jak Nauka): po testach użytkownik zdecyduje, co zostaje. Wzorem funkcji jest Flo (analiza w rozmowie 2026-12-28), bez jego wad (paywall, wysyłanie danych do firm reklamowych).

## 2. Cele, nie-cele, anty-cele

**Cele**
- Dziennik okresu i codziennych wpisów, w którym partnerka sama włącza w ustawieniach, czego używa.
- Przewidywania (okres jako przedział, owulacja, okno płodne, fazy) z uczciwą informacją o niepewności.
- Jeden kalendarz z okresem, owulacją i serduszkami naraz.
- Podgląd dla jednej wybranej osoby (partnera) z wskazówkami i powiadomieniem o ich zmianie.
- Cztery tryby, statystyki, raport dla lekarza, przypomnienia, import i szybkie dodanie przeszłych okresów.

**Nie-cele**
- Powiązania z innymi sekcjami (Kalendarz, strona główna, Trening, Kalorie): decyzja użytkownika „bez powiązań”.
- Szyfrowanie wpisów (decyzja: „tylko RLS”; admin w konsoli technicznie widzi dane).
- Eksport i „usuń wszystkie dane” (nie wybrane).
- AI i zewnętrzne usługi.

**Anty-cele (porażka, nawet jeśli działa)**
- Notatka albo nieudostępnione objawy partnerki widoczne dla partnera lub innych użytkowników.
- Cokolwiek z tej sekcji w profilu (kafelek, ranga, czas) widoczne dla innych.
- Przewidywanie owulacji podane jak pewnik albo jak metoda antykoncepcji.
- Sekcja w menu u osób, które jej nie używają.

## 3. Ograniczenia

- Zasady z `.claude/CLAUDE.md`: polskie nazwy, vanilla JS w jednym zasięgu globalnym, `btn` / `btn-usun`, kolory z palety, `textContent`, bez `user_id` z klienta, RLS na każdej tabeli + `zablokowani_stop`, daty liczone lokalnie, porcje po 1000 wierszy.
- Prefiks w kodzie: **`cy`** (`kal` = Kalendarz, `kc` = Kalorie).
- Wykresy: Chart.js (jedyna dozwolona biblioteka wykresów).
- Przypomnienia i powiadomienia działają tylko przy otwartej aplikacji (jak w Kalendarzu); systemowe przez Notification API, gdy karta w tle.

## 4. Podejścia (jak partner dostaje podgląd)

RLS działa na wierszach, nie kolumnach, więc partner nie może czytać jej dziennika bez notatki.

1. **Migawka podglądu (wybrane).** Przeglądarka partnerki po każdej zmianie wylicza podgląd i zapisuje go w `cy_podglad`; partner czyta tylko tę tabelę. Logika w jednym miejscu (JS), notatka nie opuszcza jej tabel, zmiana wskazówki = porównanie z ostatnio widzianą migawką.
2. Funkcja `security definer` licząca podgląd w SQL: zawsze świeże, ale przewidywania i wskazówki trzeba by napisać drugi raz w SQL.
3. Podział tabel na udostępniane i prywatne: partner liczy sam, ale wskazówka z notatki nie zadziała.

Słabość wariantu 1 (migawka starzeje się, gdy partnerka nie otwiera aplikacji) łagodzi to, że migawka zawiera daty, a nie „dzień 18”: przeglądarka partnera sama dolicza dzień cyklu i fazę od dzisiejszej daty.

## 5. Interfejs

### 5.1 Menu, podstrony, widoczność

- Sekcja `#cykl` (bezpośrednie dziecko `#aplikacja`), wpisy w `ZAKLADKI` (`app.js`), `SEKCJE` (`menu.js`), grupa menu „Cykl” (`#menuCykl` → `#menuCyklPod`, `PRZELACZNIKI.cykl = 'pokazCy'`), pod Kaloriami.
- **Tylko dla wybranych:** `#menuCyklLi` domyślnie `hidden`. Odsłaniany, gdy (a) użytkownik włączył sekcję przełącznikiem „Sekcja Cykl” w Moim profilu (klucz ustawień `zenithCyklWlaczony` w `UST_KLUCZE`) albo (b) ktoś udostępnił mu podgląd (wiersz w `cy_podglad` z `partner = mojeId`).
- Podstrony `pokazCy(...)`:
  - `cyDzis` „Dziś” (tylko gdy sekcja włączona),
  - `cyStaty` „Statystyki” (j.w.),
  - `cyUstawienia` „Ustawienia” (j.w.),
  - `cyPodglad` „Podgląd: <nazwa>” (tylko gdy ktoś mi udostępnił).
- Pierwsze wejście (brak `cy_ustawienia` i okresów): kreator: tryb, typowa długość cyklu i okresu (domyślnie 28 / 5), **daty 2–3 ostatnich okresów** (pomijalne), wybór funkcji (wszystko włączone domyślnie), potem „Dziś”.

### 5.2 Dziś: cztery układy (`Widok ▾`)

Przycisk **Widok ▾** jak w innych sekcjach (menu z ✓, klawiatura, Esc), wybór w `localStorage` `zenithWidokCyklu` (dopisać do `UST_KLUCZE`). `#cyDzis[data-widok]`:
- **pierscien** (domyślny): pierścień SVG/`conic-gradient` z segmentami faz i znacznikiem dziś, w środku „Dzień 18”, faza, „okres za 3–5 dni”; pod nim **+ Wpis dnia** i kalendarz.
- **kalendarz**: kalendarz miesiąca z lewej, panel wybranego dnia z wpisem z prawej (≥ 900 px), węziej pod spodem.
- **kafelki**: kafelki Dzień/faza, Okres za, Okno płodne (albo tydzień ciąży), Dziś (skrót wpisu) + **+ Wpis dnia**, pod nimi kalendarz.
- **pasek**: przewijany pasek dni (◀ ▶) ze znacznikami, pod nim wpis wybranego dnia od razu w formie klikanych tagów, przycisk „Kalendarz miesiąca”.

**Jeden kalendarz** (wspólny dla układów, ten sam w podglądzie partnera): siatka pn–nd, ◀ ▶ Dziś; w dniu naraz: okres zapisany (pełne kółko, odcień wg intensywności), przewidywany (kontur), plamienie, okno płodne, owulacja (wyróżniona), ♥ serduszko, kropka „jest wpis”. Legenda pod siatką. Klik w dzień = wybór dnia (wpis tego dnia). Przewidywania pokazywane na 3 cykle naprzód. Elementy wyłączone w ustawieniach nie są rysowane.

**Wpis dnia** (okienko `<dialog id="cyOkno">` w `#aplikacja` poza sekcjami albo panel w układach „kalendarz” i „pasek”). Grupy pokazywane według ustawień:
- Okres: „Okres zaczął się” / „Skończył się” (tryb początek–koniec) i/lub intensywność dnia (plamienie, lekkie, średnie, obfite); plamienie poza okresem; środki higieniczne (rodzaj + liczba).
- Objawy fizyczne, nastrój (tagi z listy `CY_OBJAWY`, `CY_NASTROJE`) + własne pozycje dopisane w ustawieniach.
- Śluz (suchy, lepki, kremowy, wodnisty, jak białko jaja), temperatura (35,0–42,0 °C, krok 0,01), test LH, test ciążowy (pozytywny / negatywny).
- Życie intymne: ♥ (z zabezpieczeniem / bez / nie podano; zapis do `cy_serduszka`, 5.8), leki (tekst, lista), tabletka antykoncepcyjna (odhaczenie).
- Notatka (zwykłe `textarea`, bez załączników).
- Przy objawach i nastroju przełącznik „pokaż partnerowi” per wpis dnia (domyślnie wg ustawień udostępniania).
- Zapis: `upsert` dnia (`onConflict: 'user_id,dzien'`), potem przeliczenie i zapis migawki (5.6).

### 5.3 Statystyki (`cyStaty`, widzi tylko właścicielka)

- **Cykle**: średnia, najkrótszy, najdłuższy cykl i okres, regularność („regularne” gdy odchylenie ≤ 3 dni), wykres słupkowy długości cykli (Chart.js), tabela cykli.
- **Temperatura**: wykres liniowy bieżącego i wybranego poprzedniego cyklu, zaznaczona wykryta owulacja (reguła 3 nad 6, 5.5).
- **Objawy na tle faz**: dla każdego objawu/nastroju z ≥ 3 wystąpieniami w ≥ 2 cyklach zdanie typu „ból głowy: zwykle 2 dni przed okresem” albo „najczęściej w fazie lutealnej” + mała tabela objaw × faza.
- **Raport dla lekarza**: przycisk **Drukuj raport** (wzór: druk ściągi, `body.drukCyklu` + `@media print`): ostatnie 3 albo 6 cykli (wybór), długości, okresy z intensywnością, częste objawy, leki, wykres temperatury jako tabela liczb. Bez nowych bibliotek.

### 5.4 Ustawienia (`cyUstawienia`)

- **Podstrony** (dopisane 2026-12-28 na prośbę użytkownika): checkboxy „Dziś”, „Statystyki”, „Podgląd” (`dane.podsekcje`, domyślnie wszystkie włączone). Wyłączona podstrona znika z podmenu i nie da się jej otworzyć (`pokazCy` przekierowuje na pierwszą włączoną, a gdy żadnej, na Ustawienia). Ustawień nie da się wyłączyć. Wyłączenie Dziś nie zatrzymuje migawki dla partnera ani przypomnień. Podgląd wyłącza się u osoby, której ktoś udostępnił swój cykl; żeby to zrobić, ta osoba musi włączyć sekcję (wtedy ma Ustawienia).
- **Tryb**: zwykłe śledzenie, staranie się o dziecko, ciąża (pole: data ostatniego okresu albo termin porodu), po porodzie / perimenopauza.
- **Funkcje** (checkboxy): okres początek–koniec, intensywność, plamienia, środki; przewidywanie okresu, owulacji i okna płodnego, faz; grupy wpisu (objawy i nastrój, śluz/temperatura/testy, życie intymne i leki, własne objawy i notatka).
- **Własne objawy**: lista do dopisywania i usuwania (maks. 30, do 30 znaków).
- **Przypomnienia** (każde z godziną): okres za N dni (domyślnie 2) i spóźniony o N dni (domyślnie 3), tabletka (godzina), codzienny wpis (godzina), temperatura (godzina).
- **Partner**: pole nazwy użytkownika (szukanie w `profiles.username_lower`, jak przy osobach w zadaniu), jedna osoba; **Przestań udostępniać** usuwa migawkę i partnera. Checkboxy zakresu: faza i dzień, przewidywany okres, dzisiejszy nastrój i objawy, okno płodne i owulacja, wskazówki, przypomnienia dla partnera. Serduszka są wspólne zawsze, gdy partner jest ustawiony.
- **Dane**: „Dodaj przeszłe okresy” (lista od–do), **Import z pliku** (5.7), lista okresów z edycją i usuwaniem.
- **Typowa długość** cyklu i okresu (używana, dopóki brak historii).

### 5.5 Przewidywania (rachunek w `js/cykl.js`)

- Cykl = od początku okresu do dnia przed następnym początkiem. Do średniej brane ostatnie ≤ 6 zakończonych cykli o długości 15–60 dni (poza zakresem = pomijane w średniej, widoczne w statystykach). Brak historii = typowa długość z ustawień.
- **Następny okres**: start = ostatni start + średnia; przedział ± max(1, zaokrąglone odchylenie standardowe), maks. ± 7. Odchylenie > 7 dni albo tryb po porodzie / perimenopauza → komunikat „cykle nieregularne, przewidywanie mało pewne”. Mniej niż 2 cykle → „przewidywanie z ustawień, nabierze dokładności po kilku cyklach”.
- **Owulacja** = przewidywany start − 14; **okno płodne** = owulacja − 5 … owulacja. Gdy w bieżącym cyklu temperatura wykazała owulację (reguła: pierwszy dzień, po którym 3 kolejne pomiary są ≥ 0,2 °C wyższe od najwyższego z 6 poprzednich), owulacja w bieżącym cyklu = ten dzień. Pozytywny test LH: owulacja przewidywana na dzień po teście (jeśli brak temperatury).
- Stały dopisek przy oknie płodnym: „Przewidywanie, nie metoda antykoncepcji.”
- **Fazy**: menstruacyjna (dni okresu), folikularna (do początku okna), owulacyjna (okno płodne), lutealna (po owulacji do okresu).
- **Ciąża**: tydzień i dzień = od daty ostatniego okresu (albo termin − 280 dni), termin porodu = ostatni okres + 280; przewidywania okresu, owulacji i faz wyłączone; pierścień pokazuje tydzień z 40.
- **Staranie się o dziecko**: na pierwszym planie okno płodne i dzień owulacji; dzienne pytanie o test LH w oknie.
- **Spóźnienie**: po przewidywanym przedziale „okres spóźnia się o N dni” (w trybie starania: podpowiedź testu ciążowego).

### 5.6 Migawka i podgląd partnera

**Migawka** (`cy_podglad.dane`, zapisywana przez przeglądarkę partnerki po każdej zmianie wpisu, okresu albo ustawień, oraz przy wejściu do sekcji, gdy ostatnia jest z innego dnia). Zawiera tylko pola z włączonego zakresu:
- `tryb`, `ostatniStart`, `srednia`, `niepewne`,
- `okresy`: zapisane okresy z ostatnich 6 miesięcy (od, do) i przewidywane przedziały na 3 cykle,
- `owulacje`: daty owulacji i okna płodne (jeśli udostępnione),
- `dzis`: { `dzien`, `objawy`, `nastroj` } tylko z wpisów oznaczonych „pokaż partnerowi”,
- `wskazowka`: { `id`, `tekst`, `dzien` },
- `ciaza`: { `termin` } w trybie ciąży,
- `przypomnienia`: czy włączone dla partnera.
Notatka i nieudostępnione pola nigdy nie trafiają do migawki.

**Podgląd** (`cyPodglad`): ten sam kalendarz (okres, owulacja jeśli udostępniona, serduszka), nad nim w układzie zgodnym z `zenithWidokCyklu` (pierścień domyślnie): dzień cyklu i faza **liczone w przeglądarce partnera od dzisiejszej daty** z `ostatniStart` i przewidywań, przewidywany okres, dzisiejsze objawy i nastrój (gdy `dzis.dzien` = dziś), **karta wskazówki**. Partner może dodać i usunąć ♥ (5.8). Brak migawki = „<nazwa> jeszcze nic nie udostępniła”.

**Wskazówki** (`js/cykl-wskazowki.js`, tablica `CY_WSKAZOWKI`, ~40–60 pozycji pisanych po polsku): pozycja = `{ id, tekst, fazy?, tryby?, objawy?, nastroje?, slowa?, waga }`. Wybór liczy przeglądarka partnerki: punkty za zgodność fazy, trybu, objawów, nastroju i słów kluczowych z notatki (porównanie bez wielkości liter i polskich znaków, rdzenie typu `stres`, `prac`, `zmecz`, `boli`, `kłóc`); zwycięża najwyższy wynik, remis rozstrzyga stały skrót z daty (ta sama wskazówka przez cały dzień, jeśli dane się nie zmieniają). Wskazówka powstaje zawsze (bez notatki: faza + objawy; bez niczego: ogólne dla fazy). Notatka nie jest wysyłana, tylko `id` i `tekst` wskazówki.

**Powiadomienie o zmianie wskazówki** (u partnera): przeglądarka partnera pobiera migawkę przy starcie i co 5 min przy otwartej aplikacji; gdy `wskazowka.id` różni się od ostatnio widzianej (`localStorage` `zenithCyklWidziane`, stan urządzenia, poza `UST_KLUCZE`), dymek w prawym dolnym rogu (jak przypomnienia kalendarza) z **Pokaż** + powiadomienie systemowe, gdy karta w tle i jest zgoda.

**Przypomnienia dla partnera** (gdy włączone): „okres za 2 dni”, „okres się spóźnia” liczone z migawki.

### 5.7 Import i przeszłe okresy

- Kreator i Ustawienia → „Dodaj przeszłe okresy”: wiersze od–do (do można pominąć = typowa długość okresu).
- **Import z pliku** (`.csv`, `.txt`, `.json`): rozpoznawane linie z jedną datą (początek okresu) albo dwiema (od, do), formaty `RRRR-MM-DD`, `DD.MM.RRRR`, `DD/MM/RRRR`; separatory `;` `,` tab. Podgląd „znaleziono N okresów” z listą do odznaczenia, duplikaty (ten sam start ± 2 dni) pomijane. Format eksportu Flo i Clue: **zostawione na później**, do dopisania, gdy użytkownik dostarczy przykładowy plik.

### 5.8 Serduszka

Tabela `cy_serduszka`: dodaje i usuwa właścicielka albo jej partner; oboje widzą. Kto dodał, widać w dymku („dodane przez …”). ♥ ma opcjonalne `zabezpieczenie` (tak / nie / nie podano), widoczne i ustawiane przez oboje, bo dotyczy obojga. Klik w ♥ w kalendarzu: okienko z zabezpieczeniem i **Usuń**; klik w dzień bez ♥ w trybie „♥” (przycisk nad kalendarzem) dodaje serduszko.

## 6. Dane (`sql/cykl/cykl.sql`, wymaga `uzytkownicy.sql`)

- `cy_ustawienia`: `user_id` PK default `auth.uid()`, `dane jsonb` (tryb, funkcje, własne objawy, przypomnienia, zakres udostępniania, typowe długości, termin ciąży; do 20 000 znaków), `partner uuid` null, `updated_at`. RLS: tylko właścicielka.
- `cy_okresy`: `id`, `user_id`, `od date`, `do date` null (`do >= od`), `created_at`; unikalne `(user_id, od)`. Tylko właścicielka.
- `cy_dni`: `user_id`, `dzien`, `intensywnosc` (plamienie/lekkie/srednie/obfite/null), `plamienie bool`, `srodki jsonb`, `objawy text[]`, `nastroj text[]`, `sluz text`, `temperatura numeric(4,2)` (35–42), `test_lh text`, `test_ciaza text`, `leki text[]`, `tabletka bool`, `notatka text` (do 2000), `dla_partnera bool` default wg ustawień, `updated_at`; PK `(user_id, dzien)`. Tylko właścicielka.
- `cy_podglad`: `user_id` PK (właścicielka) default `auth.uid()`, `partner uuid` not null, `dane jsonb` (do 50 000), `updated_at`. Czyta właścicielka i `partner = auth.uid()`; pisze, zmienia i usuwa tylko właścicielka. Wyzwalacz: `partner` musi być równy `cy_ustawienia.partner` właścicielki.
- `cy_serduszka`: `id`, `wlascicielka uuid`, `dzien`, `zabezpieczenie bool` null, `dodal` default `auth.uid()`, `created_at`; unikalne `(wlascicielka, dzien)`. Czyta, dodaje i usuwa: `wlascicielka = auth.uid()` albo `cy_partner_od(wlascicielka) = auth.uid()` (funkcja `security definer` czytająca `cy_ustawienia.partner`). Zmiana partnera nie kasuje serduszek, ale były partner traci do nich dostęp.
- Wszędzie `zablokowani_stop`, wyzwalacz `updated_at`.
- **Czas w sekcji**: `cykl` dopisany do `CZ_SEKCJE`, `CZ_KOLORY` i listy `check` w `sql/uzytkownicy/czas.sql`; polityka `czas_czytaj`: wiersze `cykl` czyta tylko właściciel (bez przełącznika). `rangi_czas` pomija `cykl`. Bez rangi, bez kafelka, bez archiwum (wpisy usuwa się wprost).

## 7. Wpięcie w aplikację

- `app.html`: sekcja `#cykl` (po `#kalorie`), grupa menu, `#cyOkno`, skrypty `cykl-wskazowki.js`, `cykl.js` po `kalorie.js`.
- `app.js` (`ZAKLADKI` + lista startowa: `cyStart()` sprawdza, czy pokazać menu i czy uruchomić przypomnienia / sprawdzanie migawki), `menu.js` (`SEKCJE`, `PRZELACZNIKI`), `ustawienia.js` (`UST_KLUCZE`: `zenithWidokCyklu`, `zenithCyklWlaczony`), `czas.js`, `uzytkownicy.js` (przełącznik „Sekcja Cykl” w Moim profilu), `sql/uzytkownicy/czas.sql`, `sql/uzytkownicy/rangi.sql`.
- `css/cykl.css`: mechanika, potem wygląd w kolorach palety; kolory okresu i owulacji (czerwienie, turkus) spoza palety jako stałe stanów.
- Dokumentacja: `CLAUDE.md`, `KONTEKST_PROJEKTU.md` (nowy rozdział 3.23), `README.md`.

## 8. Zostawione wykonawcy (decyzje Claude'a, do sprawdzenia przez użytkownika)

- Treść listy wskazówek (`CY_WSKAZOWKI`), objawów i nastrojów: pisze Claude, użytkownik może poprawić w pliku.
- Dokładny wygląd pierścienia i kafelków w ramach makiet.
- Liczby graniczne (15–60 dni, ± 7, odchylenie 3 dni dla „regularne”, 6 cykli do średniej).
- Serduszko ma `zabezpieczenie` widoczne dla obojga.
- Podgląd partnera jest tylko do odczytu poza serduszkami.

## 9. Testowanie

Atrapa `db` jak w innych modułach: rachunki przewidywań (granice, brak historii, nieregularne, ciąża, reguła 3 nad 6, LH), wpis dnia z ustawieniami włączającymi i wyłączającymi grupy, migawka (brak notatki i nieudostępnionych pól w zapisanych danych), podgląd partnera (dzień liczony od daty, brak migawki), wskazówki (wybór, stałość w dniu, słowa z notatki), powiadomienie o zmianie, serduszka obu stron, menu tylko dla wybranych, 4 układy, statystyki, druk, import, kreator, brak SQL. Zrzuty każdego układu i podglądu. **Bez prawdziwego Supabase** (polityki RLS i `cy_partner_od` niesprawdzone w realnej bazie).
