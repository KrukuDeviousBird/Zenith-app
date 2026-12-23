# Tracker kalorii: projekt

Data: 2026-12-23. Ostatnia, piąta część zadania użytkownika „zenith update”.

## 1. Cel i dlaczego

Słowa użytkownika: „coś na zasadzie fitatu. podajesz co zjadłeś, ile zjadłeś. przekminić odnośnie automatycznych liczników kalorii opartych o bazę produktów wewnętrznie lub zewnętrznie. przeliczanie zapotrzebowania dziennego opartego o obecną masę ciała i cel masy ciała”.

Użytkownik chce w Zenith prowadzić dziennik jedzenia, bez osobnej aplikacji:
- wpisuje produkt i gramy, a aplikacja sama liczy kalorie i makroskładniki;
- widzi, ile jeszcze może zjeść danego dnia;
- dzienny cel wynika z obecnej i docelowej masy ciała.

## 2. Cele, nie-cele, anty-cele

**Cele**
- Dziennik dnia z posiłkami i produktami, dodawanie produktu w kilka sekund (szukanie, gramy, Enter).
- Podsumowanie dnia (kcal / cel i 3 paski makro) **przyklejone na dole ekranu, widoczne przez cały czas przewijania posiłków** (wymaganie użytkownika).
- Produkty z trzech źródeł (opcja c): moje produkty, około 150 podstawowych produktów wbudowanych, Open Food Facts.
- **Każdy produkt można poprawić** (wymaganie użytkownika): po wybraniu produktu przy dodawaniu widać kcal, białko, tłuszcze i węglowodany na 100 g w polach do zmiany.
- Zapotrzebowanie z Mifflin-St Jeor × aktywność, deficyt albo nadwyżka do celu masy, dziennik masy z wykresem.

**Nie-cele (na teraz)**
- Udostępnianie, rangi, osiągi, gwiazdki, archiwum, blok na stronie głównej. Kalorie i masa są prywatne.
- Przepisy złożone z kilku produktów, kopiowanie posiłku z innego dnia, mikroelementy, woda, aktywność spalona.
- Formularz admina do poprawiania listy wbudowanej (to wariant 3, do dobudowania później bez przebudowy).

**Anty-cele (porażka, nawet jeśli działa)**
- Poprawka produktu zmienia dawne dni (historia ma być wiarygodna).
- Masa ciała albo dziennik widoczne dla kogokolwiek poza właścicielem.
- Brak sieci lub awaria Open Food Facts blokuje dodawanie z moich i wbudowanych produktów.
- Wysyłanie do Open Food Facts czegokolwiek poza wpisaną frazą albo kodem kreskowym.

## 3. Ograniczenia

- Vanilla JS, jeden zasięg globalny, bez bundlera; nowy interfejs od razu w `app.html`.
- Bez nowych skryptów z CDN (dozwolone tylko Supabase i Chart.js). Open Food Facts przez `fetch` do publicznego API (jak API GitHuba w Resources), bez biblioteki.
- RLS na każdej tabeli, `user_id default auth.uid()`, bez wysyłania `user_id` z klienta. Teksty przez `textContent`.
- Supabase zwraca maks. 1000 wierszy: listy, które rosną (moje produkty, masa), pobierane porcjami `.range`.
- Daty liczone lokalnie (`kcDzis()`), nie z serwera.
- Prefiks funkcji i id: **`kc`** (`kal` jest zajęty przez Kalendarz). Sekcja `#kalorie`.
- Wygląd w kolorach palety aplikacji; mechanika osobno od wyglądu; lista klas dla użytkownika.

## 4. Podejścia

1. **Wpis pamięta wartości z chwili dodania** (wybrany przez użytkownika). Lista wbudowana w pliku JS, moje produkty w tabeli, wpis w dzienniku zapisuje nazwę, gramy i wartości na 100 g. Poprawka produktu działa od teraz, historia się nie zmienia, każdy wpis da się poprawić osobno. Trochę więcej danych w bazie.
2. **Wpis wskazuje na produkt.** Mniej danych, ale poprawka przelicza dawne dni, a usunięcie produktu psuje stare wpisy. Odrzucone (anty-cel).
3. **Jak 1, lista wbudowana w tabeli** z edycją przez admina. Dodatkowy SQL z około 150 wierszami i formularz. Odłożone; da się dobudować na wariancie 1.

## 5. Interfejs

### 5.1 Menu i podstrony

Grupa **Kalorie** w menu (zaraz po Treningu) z podstronami, przełączane `pokazKc(id)`:
- **Dzień** `kcDzien` (domyślna),
- **Cel i masa** `kcCel`,
- **Moje produkty** `kcProdukty`.

Każda podstrona wczytuje swoje dane przy pokazaniu (jak Nauka). Nic nie ładuje się przy starcie aplikacji.

### 5.2 Dzień

```
 Kalorie                              ◀  Dziś, wt 23 gru  ▶
 ┌ Śniadanie ─────────────────────────────── 412 kcal ┐
 │ Owsianka na mleku        250 g   310 kcal   ✎  ✕   │
 │ Banan                    120 g   107 kcal   ✎  ✕   │
 │ + Dodaj                                             │
 └─────────────────────────────────────────────────────┘
 ┌ II śniadanie ──────────────────────────────── 0 kcal ┐
 │ + Dodaj                                             │
 ...  Obiad, Podwieczorek, Kolacja, Przekąski
═══════════════ przyklejone do dołu ekranu ═══════════════
  1 240 / 2 150 kcal   zostało 910
  Białko  62 / 140 g ███████░░░   Tłuszcze 40 / 70 g █████░░░
  Węglowodany 150 / 240 g ██████░░░
```

- Posiłki: śniadanie, II śniadanie, obiad, podwieczorek, kolacja, przekąski (stała lista; w bazie `sniadanie drugie obiad podwieczorek kolacja przekaski`). Puste posiłki widoczne zawsze (z „+ Dodaj”).
- Wiersz wpisu: nazwa, gramy, kcal, ✎ (otwiera okienko w trybie edycji wpisu), ✕ (`btn-usun`, z potwierdzeniem). Najechanie / dymek pokazuje B/T/W wpisu.
- ◀ ▶ zmieniają dzień, „Dziś” wraca (pokazuje się, gdy oglądany dzień nie jest dzisiejszy). Dni przyszłe dozwolone (planowanie).
- **Pasek podsumowania** `#kcPodsumowanie`: `position: sticky; bottom: 0` jako ostatnie dziecko `#kcDzien`, więc jest widoczny przez cały czas przewijania posiłków. Pokazuje zjedzone / cel kcal, „zostało N” (albo „ponad cel o N” na czerwono), paski białka, tłuszczów i węglowodanów (g / cel). Bez ustawionego celu: same sumy i link „Ustaw cel →”.
- Zaokrąglenia: kcal do całości, gramy makro do 1 miejsca po przecinku, przecinek dziesiętny.

### 5.3 Okienko dodawania `<dialog id="kcOkno">`

Krok 1, szukanie:
- pole szukania (fokus od razu), posiłek wstępnie ten, w którym kliknięto „+ Dodaj”;
- puste pole: **Ostatnio używane** (10 ostatnich różnych produktów z moich wpisów);
- wyniki na bieżąco, bez wielkości liter i polskich znaków, w grupach **Moje produkty**, **Podstawowe**, **Open Food Facts** (każda maks. 20);
- Open Food Facts szuka po przerwie w pisaniu (ok. 800 ms, min. 3 znaki), wyniki fraz trzymane w pamięci; błąd albo brak sieci daje szary komunikat w swojej grupie, reszta działa;
- 8–14 cyfr w polu = szukanie po kodzie kreskowym; przycisk **📷 Skanuj** tylko tam, gdzie przeglądarka ma `BarcodeDetector` (kamera w okienku, zatrzymywana przy zamknięciu);
- ↑/↓ + Enter albo klik wybiera produkt; **+ Nowy produkt** otwiera krok 2 z pustymi polami.

Krok 2, produkt i ilość:
- pola: nazwa, **gramy** (fokus), posiłek, kcal / białko / tłuszcze / węglowodany **na 100 g** (wszystkie do zmiany), przy produkcie z porcją przycisk „1 porcja (N g)”;
- na żywo: wyliczone kcal i makro dla wpisanych gramów;
- gdy wartości różnią się od źródła, napis: „Zapiszę jako Twoją wersję produktu” (podstawowy, Open Food Facts) albo „Zaktualizuję Twój produkt” (mój);
- **Dodaj** (Enter): wpis do dziennika z wartościami z pól; okienko się zamyka, dzień się przerysowuje.

Zasady zapisu produktu przy dodawaniu:
- mój produkt, zmieniony: aktualizacja mojego produktu (dawne wpisy bez zmian);
- podstawowy, zmieniony: nowy mój produkt `zrodlo = 'podstawowy'`, `zrodlo_id = id z listy`; odtąd w wynikach zamiast podstawowego;
- podstawowy, niezmieniony: tylko wpis, bez produktu;
- Open Food Facts, zmieniony albo nie: przy pierwszym użyciu zapisuje się jako mój produkt `zrodlo = 'off'`, `zrodlo_id = kod` (z poprawkami, jeśli były);
- nowy produkt: mój produkt `zrodlo = 'wlasny'`.

Tryb edycji wpisu (✎): krok 2 z wartościami wpisu; zmienia **tylko ten wpis** (gramy, posiłek, nazwa, wartości), produktów nie rusza.

### 5.4 Cel i masa

Formularz (`kc_cel`): płeć, rok urodzenia, wzrost (cm), aktywność, masa docelowa (kg), tempo (0,25 / 0,5 / 0,75 / 1 kg na tydzień). Masa obecna to **ostatni wpis z dziennika masy**.

Wyliczenie (pokazane krok po kroku pod formularzem):
- BMR (Mifflin-St Jeor) = 10 × masa + 6,25 × wzrost − 5 × wiek + 5 (mężczyzna) albo − 161 (kobieta); wiek = bieżący rok − rok urodzenia.
- Zapotrzebowanie = BMR × aktywność: 1,2 siedzący, 1,375 lekka, 1,55 umiarkowana, 1,725 duża, 1,9 bardzo duża.
- Cel kcal = zapotrzebowanie − tempo × 7700 / 7 (chudnięcie) albo + (przybieranie); masa docelowa równa obecnej (±0,5 kg) = utrzymanie.
- Cel poniżej BMR: ostrzeżenie (bez blokowania).
- Szacowana data osiągnięcia celu.
- Makro domyślnie: białko 1,8 g/kg masy obecnej, tłuszcze 25% kcal, węglowodany reszta.
- Opcjonalnie **własny cel**: kcal i gramy makro wpisane ręcznie zastępują wyliczone (puste = wyliczone).

Dziennik masy (`kc_masa`): pole „Masa dziś” (data do zmiany), jeden wpis na dzień (ponowny zapis nadpisuje), wykres liniowy Chart.js z linią celu, lista wpisów od najnowszego z ✕.

### 5.5 Moje produkty

Lista moich produktów z wyszukiwarką (nazwa, kcal i makro na 100 g, porcja, znaczek źródła: własny / poprawiony podstawowy / Open Food Facts), **+ Nowy produkt**, ✎ edycja w miejscu albo w okienku, ✕ usunięcie (z potwierdzeniem; wpisy w dzienniku zostają, bo mają swoje wartości). Usunięcie poprawionej wersji przywraca w wynikach oryginał.

## 6. Dane

### 6.1 Lista wbudowana `js/kalorie-produkty.js`

Stała `KC_PODSTAWOWE`: około 150 obiektów `{ id: 'p001', nazwa, kcal, b, t, w, porcja? }` (wartości na 100 g, przybliżone, z polskich tabel składu żywności i USDA): pieczywo, kasze, makarony, ryż, płatki, mleko i nabiał, jaja, mięso, ryby, wędliny, warzywa, owoce, orzechy, tłuszcze, słodycze, napoje. Wczytywana przed `kalorie.js`. W interfejsie podpis „wartości przybliżone”.

### 6.2 SQL `sql/kalorie.sql` (wymaga `uzytkownicy.sql`)

- `kc_produkty`: `id bigint identity`, `user_id default auth.uid()`, `nazwa` 1–100, `kcal` 0–900, `bialko` `tluszcz` `wegle` 0–100 (na 100 g), `porcja_g` null albo 1–2000, `kod` null albo 8–14 cyfr, `zrodlo` (`wlasny` / `podstawowy` / `off`), `zrodlo_id` text null, `created_at`, `updated_at`; unikalne `(user_id, zrodlo, zrodlo_id)` przy `zrodlo_id` niepustym.
- `kc_wpisy`: `id`, `user_id`, `dzien date`, `posilek` (6 wartości), `nazwa`, `gramy` > 0 i ≤ 5000, `kcal bialko tluszcz wegle` na 100 g (kopia z chwili dodania), `produkt_id` null → `kc_produkty on delete set null`, `zrodlo`, `zrodlo_id` (do „Ostatnio używanych”), `created_at`; indeks `(user_id, dzien)`.
- `kc_cel`: `user_id` PK, `plec` (`m` / `k`), `rok_urodzenia`, `wzrost_cm`, `aktywnosc` (5 wartości), `masa_cel`, `tempo`, `wlasne_kcal` `wlasne_bialko` `wlasne_tluszcz` `wlasne_wegle` null, `updated_at`. Zapis przez `update`, a gdy brak wiersza `insert` (jak cele nauki).
- `kc_masa`: `user_id`, `dzien`, `kg` 20–400; PK `(user_id, dzien)`; zapis `upsert onConflict 'user_id,dzien'`.
- RLS na wszystkich: każdy tylko swoje (select, insert, update, delete), restrykcyjna `zablokowani_stop`, wyzwalacz `updated_at`.

### 6.3 Open Food Facts

- Szukanie: `https://world.openfoodfacts.org/cgi/search.pl?search_terms=…&search_simple=1&action=process&json=1&page_size=20&fields=code,product_name,product_name_pl,brands,nutriments,serving_quantity`.
- Kod: `https://world.openfoodfacts.org/api/v2/product/<kod>.json?fields=…`.
- kcal z `nutriments['energy-kcal_100g']`, zapasowo `energy_100g / 4,184`; produkty bez kcal pomijane; nazwa `product_name_pl` → `product_name`, z marką w nawiasie.
- Limit API (ok. 10 szukań na minutę): przerwa w pisaniu + pamięć wyników; przekroczenie = komunikat w grupie.
- Wysyłana jest tylko fraza albo kod.

## 7. Wpięcie w aplikację

- `app.html`: sekcja `#kalorie` (bezpośrednie dziecko `#aplikacja`), grupa menu `#menuKalorie` → `#menuKaloriePod`, `<dialog id="kcOkno">`, style `css/kalorie.css`, skrypty `kalorie-produkty.js` i `kalorie.js` po `trprofil.js`.
- `app.js` `ZAKLADKI`, `menu.js` `SEKCJE` i `PRZELACZNIKI.kalorie = 'pokazKc'`.
- Czas w sekcjach: `CZ_SEKCJE.kalorie = 'Kalorie'`, kolor w `CZ_KOLORY`, a w `sql/czas.sql` lista sekcji w `check` tabeli i w `czas_dodaj`. Tabela już istnieje, więc SQL musi zdjąć i założyć ograniczenie `check` od nowa (samo `create table if not exists` go nie zmieni).
- **Czas w Kalorie domyślnie niewidoczny dla innych** (decyzja użytkownika 2026-12-23: „kalorie niech zostaną domyślnie wyłączone”). Czas się liczy i właściciel widzi go w swoim panelu zawsze. Innym pokazuje się dopiero po włączeniu przełącznika „Pokazuj innym czas w Kalorie” w panelu czasu w Moim profilu.
  - Flaga: kolumna `profile_dodatki.czas_kalorie boolean not null default false` (zapis jak przy `rangi_ustawienia`/avatarze: `update`, a gdy brak wiersza `insert`, bez `user_id`).
  - Wymuszone w bazie, nie tylko w JS: polityka `czas_czytaj` na `czas_sekcji` przepuszcza wiersze `sekcja = 'kalorie'` tylko właścicielowi albo gdy jego `profile_dodatki.czas_kalorie` jest włączone (`czas_podsumowanie` jest `security invoker`, więc dziedziczy politykę).
  - `rangi_czas()` (security definer, `sql/rangi.sql`) pomija sekcję `kalorie` (i tak nie ma rangi).
  - W profilu innej osoby panel czasu po prostu nie ma wiersza Kalorie, gdy jest ukryty.
- Rangi: bez rangi za Kalorie (prywatność, zgodnie z nie-celami).
- Dokumentacja: `CLAUDE.md`, `KONTEKST_PROJEKTU.md` (nowa sekcja 3.22, tabela, backlog), `README.md`.

## 8. Zostawione wykonawcy

- Dokładne wartości 150 produktów (rozsądne, przybliżone, bez marek).
- Wygląd w kolorach palety, ikonki, odstępy; lista klas na końcu pracy.
- Ułożenie kodu w `kalorie.js` (może być podzielony, jeśli urośnie), nazwy funkcji z prefiksem `kc`.
- Obsługa klawiatury w okienku i w kroku 2 (Enter, Esc, strzałki) w stylu reszty aplikacji.

## 9. Testowanie

Atrapa `db` (tabele `kc_*`) i atrapa `fetch` dla Open Food Facts (wyniki, brak kcal, błąd, limit, kod kreskowy), headless Chrome jak w innych modułach. Scenariusze: liczenie sum i zaokrągleń, przyklejony pasek przy długiej liście, wszystkie zasady zapisu produktu z 5.3, edycja wpisu bez ruszania produktu, poprawiona wersja ukrywa oryginał, usunięcie produktu nie psuje dziennika, Mifflin-St Jeor dla obu płci i trzech kierunków celu, własny cel, dziennik masy z nadpisaniem dnia, czas w Kalorie ukryty u innych domyślnie i widoczny po włączeniu przełącznika, brak SQL, brak sieci, > 1000 produktów. Zrzuty ekranu dnia, okienka i Cel i masa. **Bez prawdziwego Supabase i prawdziwego Open Food Facts.**
