# Wydatki przy wydarzeniach w kalendarzu: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wydatki z Finansów można przypinać do wydarzeń kalendarza (nowe i istniejące), widać je w okienku wydarzenia, jako znaczek na wydarzeniu i jako „📅 wydarzenie” w Finansach.

**Architecture:** Kolumna `fi_wydatki.wydarzenie_id` (RLS tylko właściciel bez zmian). Powiązania wczytuje `kalendarz.js` osobnym zapytaniem do `kalWydatki`, więc zapytania Finansów zostają nietknięte i działają bez nowego SQL. Okienko wydatku (`fiOkno`) jest wspólne: otwierane z Finansów i z okienka wydarzenia.

**Tech Stack:** Vanilla JS (jeden zasięg globalny), Supabase (Postgres, RLS), testy na atrapie `db` w headless Chrome.

**Spec:** `docs/superpowers/specs/2026-12-30-kalendarz-wydatki-design.md`

## Global Constraints

- Wszystko po polsku: teksty, komentarze, nazwy funkcji, id i klasy. Prefiksy: `kal` w `kalendarz.js`, `fi` w `finanse.js`.
- Kwoty w pamięci w groszach (`fiZBazy` przy odczycie, `fiDoBazy` przy zapisie), wyświetlanie `fiZl`.
- Bez `user_id` z klienta. Teksty od użytkownika przez `textContent`.
- Przyciski `btn`, usuwanie i odpinanie `btn-usun`.
- Kolory w CSS tylko z palety (#080A0F, #0A1123, #E5E7EB, #A7A7E1, #9CA3AF, #423B49, #7272B0, white, black); CSS mechaniki + wygląd na końcu `kalendarz.css` / `finanse.css`, blok telefonu (min. 40 px) dla nowych pól.
- Daty lokalnie. Nowe funkcje bez kolizji nazw (`grep -ohE "^(async )?function \w+" js/*.js | sort | uniq -d` puste).
- Bez nowego SQL: Kalendarz i Finanse działają jak dotąd, sekcja w okienku mówi „Uruchom sql/finanse/finanse_kalendarz.sql”.
- Przy wspólnym wydarzeniu każdy widzi tylko swoje wydatki.

## Review Focus

1. Brak kolumny `wydarzenie_id` (SQL nieuruchomiony): Finanse zapisują i wczytują wydatki bez błędu, pole Wydarzenie ukryte, sekcja w okienku z komunikatem (test w Zadaniu 1 i 4).
2. Wydatek przypięty do wydarzenia, którego już nie widzę (wyrzucony z wydarzenia, archiwum): w Finansach bez „📅”, a edycja wydatku nie odpina go po cichu (opcja „(wydarzenie niedostępne)”) (test w Zadaniu 4).
3. Okienko wydatku nad okienkiem wydarzenia: Esc zamyka tylko okienko wydatku, po zapisie okienko wydarzenia zostaje otwarte i ma nową listę (test w Zadaniu 2).
4. Powtarzane wydarzenie, wydatek z innego dnia niż wystąpienie: nie ma go w liście dnia ani w znaczku dnia, jest w „Cała seria” (test w Zadaniu 1 i 3).
5. Finanse nieotwierane przed kalendarzem: „+ Nowy wydatek” ma kategorie i cele w liście (test w Zadaniu 2).

---

## Pliki

- Create: `sql/finanse/finanse_kalendarz.sql`
- Modify: `js/kalendarz.js` (dane, sekcja w okienku, znaczek), `js/finanse.js` (okienko, „📅”), `app.html` (sekcja `#kalWydatkiWyd`, wiersz `#fiOkWydWiersz`), `css/kalendarz.css`, `css/finanse.css`, `.claude/KONTEKST_PROJEKTU.md`, `.claude/CLAUDE.md`
- Testy (scratchpad `$S`): `scenariusz-kw1.js` … `scenariusz-kw4.js`, uruchamiane `bash ar-run.sh kwN "atrapa2.js;atrapa-zal.js;atrapa-uz.js;atrapa-arch.js;atrapa-fi.js" scenariusz-kwN.js 40000`; wynik w `$S/kwN.out`, wiersze `OK`/`BLAD`. Dane testowe mają jawne `wydarzenie_id: null` (atrapa `.is` porównuje przez `eq`).

### Task 1: SQL i dane powiązań w kalendarzu

**Files:** Create `sql/finanse/finanse_kalendarz.sql`; Modify `js/kalendarz.js`; Test `$S/scenariusz-kw1.js`

**Interfaces:**
- Produces: `let kalWydatki = []` (wiersze `{ id, dzien, kwota /* grosze */, kategoria_id, cel_id, opis, wydarzenie_id }`, tylko moje z `wydarzenie_id` niepustym), `let kalBrakWydatkow = false`, `async function kalWczytajWydatki(): Promise<void>`, `function kalWydatkiWydarzenia(w, data): { lista: Wiersz[], seria: { suma: number, ile: number } | null }`, `function kalSumaWydatkow(w, data): number` (grosze).

- [ ] **Step 1: SQL.** `finanse_kalendarz.sql`: nagłówek (wymaga `finanse.sql` i `kalendarz.sql`, można uruchamiać wiele razy), `alter table public.fi_wydatki add column if not exists wydarzenie_id bigint references public.wydarzenia(id) on delete set null`, `create index if not exists fi_wydatki_wydarzenie on public.fi_wydatki (user_id, wydarzenie_id)`, funkcja `fi_sprawdz_wydarzenie()` (security definer, `set search_path = public`): gdy `new.wydarzenie_id is not null` (zagnieżdżony `if`), wydarzenie musi mieć `user_id = new.user_id` albo wiersz w `wydarzenia_osoby` z `user_id = new.user_id`, inaczej `raise exception 'Nie masz dostępu do tego wydarzenia'`; wyzwalacz `fi_wydatki_wydarzenie before insert or update of wydarzenie_id`.
- [ ] **Step 2: Test (czerwony).** `kw1`: dane: wydarzenie jednorazowe `id 1` (data 2026-12-15), powtarzane co tydzień `id 2` od 2026-12-01, wydatki: 3 przypięte do 1 (różne dni), 2 przypięte do 2 (2026-12-08 i 2026-12-15), 1 nieprzypięty. Asercje: po `wczytajKalendarz()` `kalWydatki.length === 5`, kwoty w groszach; `kalWydatkiWydarzenia(w1, '2026-12-15').lista.length === 3 && seria === null`; `kalWydatkiWydarzenia(w2, '2026-12-15')` → `lista.length === 1`, `seria.ile === 2`, `seria.suma` = suma obu; `kalSumaWydatkow(w2, '2026-12-22') === 0`; atrapa z błędem „column fi_wydatki.wydarzenie_id does not exist” → `kalBrakWydatkow === true`, `kalWydatki` puste, `kalWydarzenia` wczytane, `#kalBlad` ukryty.
- [ ] **Step 3:** Uruchom `kw1`. Expected: BLAD (funkcje nie istnieją).
- [ ] **Step 4: Implementacja.** `kalWczytajWydatki` pobiera porcjami (`kalPobierzWszystko`) `fi_wydatki.select('id, dzien, kwota, kategoria_id, cel_id, opis, wydarzenie_id').not('wydarzenie_id', 'is', null)`, mapuje kwotę `fiZBazy` (gdy brak funkcji: `Math.round(kwota * 100)`); błąd = `kalBrakWydatkow = true`, `kalWydatki = []`, jedno `console.warn`. Wołana w `Promise.all` w `wczytajKalendarz`. Jednorazowe (`powtarzanie === 'brak'`): `lista` = wszystkie wydatki wydarzenia, `seria` = null; powtarzane: `lista` = z `dzien === data`, `seria` = suma i liczba wszystkich. Lista posortowana po dniu, potem id.
- [ ] **Step 5:** Uruchom `kw1`. Expected: same OK.

### Task 2: Sekcja „Wydatki” w okienku wydarzenia

**Files:** Modify `app.html`, `js/kalendarz.js`, `js/finanse.js`, `css/kalendarz.css`; Test `$S/scenariusz-kw2.js`

**Interfaces:**
- Consumes: Task 1.
- Produces: `function kalRysujWydatkiWyd(w)`, `async function kalWydPrzypnij(id)`, `async function kalWydOdepnij(id)`, `async function kalWydNowy()`, `async function kalPoZmianieWydatkow()` (`await kalWczytajWydatki(); kalRysuj(); kalOdswiezOkno(); glRysujKalendarz?.()`); w `finanse.js`: `async function fiZapewnijSlowniki(): Promise<void>` (wczytuje `fiStan.kategorie` i `fiStan.cele`, gdy jeszcze nie wczytane), `fiOtworzOkno` przyjmuje dodatkowo `dzien` (data domyślna) i `wydarzenie` (id); po zapisie `fiZapiszOkno` woła `kalPoZmianieWydatkow` (gdy istnieje).

- [ ] **Step 1: HTML.** Po `#kalZadaniaWyd`: `<div id="kalWydatkiWyd">` z `h4.kalWydTytul` „Wydatki ” + `span#kalWydSuma`, `ul#kalWydLista`, `p#kalWydSeria`, `p#kalWydInfo`, `div#kalWydAkcje` (`#kalWydNowyBtn` „+ Nowy wydatek”, `#kalWydPrzypnijBtn` „+ Przypnij wydatek” z `aria-expanded`/`aria-controls`), `div#kalWydPrzypnij[hidden]` (`input#kalWydSzukaj[type=search]` „Szukaj w moich wydatkach…”, `ul#kalWydWyniki[role=listbox]`).
- [ ] **Step 2: Test (czerwony).** `kw2`: otwarcie wydarzenia jednorazowego → `#kalWydSuma` „· 230,00 zł”, 3 wiersze `li.kalWydatek` (data `.kalWydData`, opis `.kalWydOpis`, kategoria `.kalWydKat`, kwota `.kalWydKwota`, `✎ .kalWydEdytuj`, `✕ .btn-usun.kalWydOdepnij`), `#kalWydSeria` ukryte; powtarzane → `#kalWydSeria` „Cała seria: … (2)”; ✕ → `fi_wydatki.wydarzenie_id === null`, wiersz znika, wydatek dalej w bazie; „+ Przypnij” → lista kandydatów (tylko nieprzypięte z ±30 dni, maks. 20), wpisanie „biedr” filtruje bez polskich znaków, ↓ + Enter przypina; Esc w wyszukiwarce zamyka tylko formularz; „+ Nowy wydatek” przy `fiStan.kategorie` pustym → `#fiOkno` otwarte nad `#kalOkno`, lista kategorii niepusta, data = dzień wystąpienia; zapis → nowy wiersz w bazie z `wydarzenie_id`, `#kalOkno.open === true`, `li.kalWydatek` +1; Esc w `#fiOkno` → `#kalOkno` dalej otwarte; ✎ → `fiOkno` w trybie edycji z kwotą wydatku; wydarzenie cudze bez prawa edycji też ma przyciski; `kalBrakWydatkow` → `#kalWydInfo` „Uruchom sql/finanse/finanse_kalendarz.sql”, bez przycisków.
- [ ] **Step 3:** Uruchom `kw2`. Expected: BLAD.
- [ ] **Step 4: Implementacja.** `kalRysujWydatkiWyd(w)` wołane w `kalRysujOkno` obok `kalRysujZadaniaWyd`. Kandydaci: przy otwarciu formularza jedno zapytanie `fi_wydatki` `.is('wydarzenie_id', null)` z zakresu dzień wystąpienia ±30 dni, porównanie `fiNormalizuj` po opisie i nazwie kategorii/celu (`fiNazwaKlucza(fiKluczWydatku(x))` po `fiZapewnijSlowniki`); wiersz wyniku `li.kalWydWynik[role=option]` (`aria-selected`, `.aktywna`). `kalWydNowy`: `await fiZapewnijSlowniki(); fiOtworzOkno({ rodzaj: 'wydatek', dzien: kalOtwarte.data, wydarzenie: kalOtwarte.id })`. Esc w `#fiOkno` nie może zamykać `#kalOkno` (sprawdź `cancel` na obu oknach). CSS: lista jak `#kalZadLista`.
- [ ] **Step 5:** Uruchom `kw2` i `kw1`. Expected: same OK.

### Task 3: Znaczek „💸” na wydarzeniu

**Files:** Modify `js/kalendarz.js`, `css/kalendarz.css`; Test `$S/scenariusz-kw3.js`

**Interfaces:**
- Consumes: `kalSumaWydatkow` (Task 1).
- Produces: `function kalZnaczekWydatkow(gr): HTMLSpanElement` (`span.kalWydZnaczek`, tekst `'💸 ' + fiZl(gr)`, `aria-label` „wydatki: …”).

- [ ] **Step 1: Test (czerwony).** `kw3`: widok miesiąca → chip wydarzenia 1 ma `.kalWydZnaczek` „💸 230,00 zł”, chip bez wydatków go nie ma; powtarzane: chip z 2026-12-15 ma znaczek z kwotą tylko tego dnia, chip z 2026-12-22 bez znaczka; widok listy i panel dnia: `.kalPozMeta` zawiera „💸 230,00 zł”; strona główna (`glRysujKalendarz`): wiersz wydarzenia ma „💸”; `kalBrakWydatkow` → brak znaczków.
- [ ] **Step 2:** Uruchom `kw3`. Expected: BLAD.
- [ ] **Step 3: Implementacja.** W `kalChip` za znaczkiem zadań, gdy `kalSumaWydatkow(e.w, e.data) > 0` (dopisz też do `title`); w `kalPozycja` do `czesci` `'💸 ' + fiZl(suma)`.
- [ ] **Step 4:** Uruchom `kw3`, `kw2`, `kw1`. Expected: same OK.

### Task 4: Finanse: „📅” przy wydatku i pole „Wydarzenie”

**Files:** Modify `app.html`, `js/finanse.js`, `css/finanse.css`; Test `$S/scenariusz-kw4.js`

**Interfaces:**
- Consumes: `kalWydatki`, `kalBrakWydatkow`, `kalWydarzenia`, `kalElementy(od, do, { zadania: false })`, `kalOtworzWydarzenie(id, data)`, `kalPoZmianieWydatkow` (Task 1–2).
- Produces: `function fiWydarzenieWydatku(idWydatku): number | null`, `function fiWypelnijWydarzenia(dzien, wybrane)`.

- [ ] **Step 1: HTML.** W `#fiOkno` po `#fiOkDataWiersz`: `<label id="fiOkWydWiersz" class="fiPole" hidden>Wydarzenie <select id="fiOkWydarzenie"></select></label>`.
- [ ] **Step 2: Test (czerwony).** `kw4`: lista wydatków w Finansach → przy wydatku przypiętym `button.fiWydWydarzenie` „📅 Wyjazd”, klik → `#kalOkno.open` z tym wydarzeniem i datą wydatku; wydatek z `wydarzenie_id` nieznanym w `kalWydarzenia` → bez przycisku; okienko „+ Wydatek” → `#fiOkWydWiersz` widoczny, opcje: „— brak —” + wydarzenia z wybranego dnia (także wystąpienie powtarzanego), zmiana `#fiOkData` odświeża opcje; zapis z wybranym wydarzeniem → `wydarzenie_id` w bazie i `kalWydatki` zawiera wydatek; edycja wydatku przypiętego do wydarzenia z innego dnia → ta opcja jest na liście i wybrana; edycja wydatku z niedostępnym wydarzeniem → opcja „(wydarzenie niedostępne)” wybrana, zapis zostawia `wydarzenie_id`; okienko zarobku i „Przenieś resztę” → wiersz ukryty, zapis bez `wydarzenie_id`; `kalBrakWydatkow` → wiersz ukryty, zapis nie wysyła `wydarzenie_id`; usunięcie wydatku w Finansach → `kalWydatki` bez niego.
- [ ] **Step 3:** Uruchom `kw4`. Expected: BLAD.
- [ ] **Step 4: Implementacja.** `fiWydatekEl` dopisuje przycisk za opisem, gdy `fiWydarzenieWydatku(w.id)` zwraca id obecne w `kalWydarzenia`. `fiOtworzOkno`: wiersz widoczny tylko dla `rodzaj === 'wydatek'` przy `typeof kalWydatki !== 'undefined' && !kalBrakWydatkow`; wybrane = `opcje.wydarzenie` albo `fiWydarzenieWydatku(wpis.id)`; data z `opcje.dzien`, gdy podana. `fiZapiszOkno` dokłada `wydarzenie_id` (liczba albo null) tylko przy widocznym wierszu. `fiPoZmianie` i `fiUsunWpis` wołają `kalPoZmianieWydatkow` (gdy istnieje).
- [ ] **Step 5:** Uruchom `kw4` … `kw1`. Expected: same OK.

### Task 5: Telefon, dokumentacja, regresje

**Files:** Modify `css/kalendarz.css`, `css/finanse.css`, `.claude/KONTEKST_PROJEKTU.md`, `.claude/CLAUDE.md`

- [ ] **Step 1:** Zrzuty 375 px (ramka iframe jak `fitel-ramka.html`): okienko wydarzenia z sekcją Wydatki i formularzem przypinania, okienko wydatku z polem Wydarzenie; brak przewijania w poziomie, przyciski ≥ 40 px.
- [ ] **Step 2:** Dokumentacja: KONTEKST 3.12 (podsekcja „Wydatki przypięte do wydarzenia”: funkcje, klasy i id), 3.24 (pole Wydarzenie, „📅”), tabela w rozdziale 4 (`fi_wydatki.wydarzenie_id`), struktura `sql/finanse/ (finanse finanse_kalendarz)`; CLAUDE.md: struktura SQL, „Baza danych”, „Aktualny stan”.
- [ ] **Step 3:** Regresje: `bash ar-reg.sh` (wszystkie zestawy, w tym `fi`, kalendarz i strona główna) + `kw1`–`kw4`. Expected: 0 BLAD poza znanym `rzadwid` (wymaga okna 1200 px). Kolizje nazw i U+200B puste.
