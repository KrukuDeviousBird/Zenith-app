# Profil treningowy: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nowa podstrona Trening → Profil: ludzik SVG z 10 partiami w kolorach rang treningowych (kg + progres), przypisanie ćwiczeń do partii z podpowiedzią i ustawienia rang dla admina.

**Architecture:** Nowy plik `js/trprofil.js` (prefiks `tp`) z czystymi funkcjami liczenia (ustawienia, podpowiedź, rangi) oraz rysowaniem podstrony. Dane: moje serie porcjami, tabela `cwiczenia_partie`, `rangi_ustawienia.dane.trening`. `trening.js` dostaje listy wyboru partii przy tworzeniu ćwiczenia, `rangi.js` drugą część formularza admina.

**Tech Stack:** vanilla JS (jeden zasięg globalny), SVG, Supabase (RLS), testy na atrapie `db` w headless Chrome (`ar-run.sh`).

**Spec:** `docs/superpowers/specs/2026-12-23-profil-treningowy-design.md`

## Global Constraints

- Polskie nazwy funkcji, id i klas; prefiks `tp` dla nowego pliku; nazwy unikalne w całym projekcie (grep kolizji).
- Przyciski `btn`, usuwanie `btn-usun`; teksty od użytkownika przez `textContent`.
- Nie wysyłać `user_id` z klienta; RLS na nowej tabeli; profil widzi tylko właściciel.
- Kolory CSS z palety aplikacji; kolory rang ustawiane z JS (spoza palety).
- Kolejność skryptów: `trprofil.js` zaraz po `trening.js`.
- Brak SQL nie psuje Treningu ani dodawania ćwiczeń.
- Po zapisie sprawdzić brak `\u200b` dosłownie i mojibake w dokumentacji.

## Review Focus

1. Ćwiczenie z jednym dniem treningu (progres 0%) a próg progresu 0% na poziomie 1 → ranga 1 możliwa, poziom 2 nie.
2. Więcej niż 1000 serii → wszystkie liczone (pobieranie porcjami).
3. Nazwa ćwiczenia różniąca się wielkością liter / spacjami → ta sama partia.
4. Zapis partii nieudany (brak tabeli) → ćwiczenie i tak dodane, komunikat zamiast błędu.
5. Ustawienia admina z błędnymi wartościami w bazie (malejące progi, zły kolor) → pomijane, domyślne w ich miejscu.

Każdy punkt ma test w zadaniu, które go dotyczy (zadanie 1: 1, 3, 5; zadanie 2: 2, 4 w wersji Profilu; zadanie 3: 4).

---

### Task 1: SQL i rdzeń liczenia

**Files:**
- Create: `sql/trening_profil.sql`, `js/trprofil.js` (część „rdzeń”)
- Test: scratchpad `scenariusz-tp.js` (część 1), `atrapa-tp.js`

**Interfaces:**
- Produces:
  - `TP_PARTIE` — tablica `[{ id, nazwa, widok: 'przod'|'tyl'|'oba' }]` w kolejności: klatka, plecy, barki, biceps, triceps, przedramiona, brzuch, uda_przod, posladki, lydki.
  - `TP_RANGI_DOM` (5 × `{ nazwa, kolor }`), `TP_PROGRES_DOM = [0,10,25,50,100]`, `TP_KG_DOM` (partia → 5 liczb, z tabeli w specyfikacji).
  - `tpPoprawUstawienia(dane) → obiekt różnic` (tylko poprawne klucze: `rangi` 5 × {nazwa 1–20, kolor #RRGGBB wielkimi}, `progres` 5 rosnąco ≥ 0, `kg` partia → 5 rosnąco > 0).
  - `tpUstawienia(roznice?) → { rangi, progres, kg }` pełne (domyślnie z `raDaneAdmina.trening` albo `tpDaneAdmina`).
  - `tpKlucz(nazwa) → string` (trim + małe litery).
  - `tpPodpowiedz(nazwa) → id partii | null`.
  - `tpPartiaCwiczenia(nazwa) → { partia: id|null, zapisana: bool }` (z `tpPartie` mapy klucz → partia; `'brak'` → null, zapisana).
  - `tpCwiczenia(serie) → { klucz: { nazwa, najlepsze, pierwsze, progres, dni } }` z wierszy `{ cwiczenie, kg, powtorzenia, treningi: { data } }`, kg ≤ 0 pomijane.
  - `tpPoziom(najlepsze, progres, progiKg, progiProgres) → 0..5`.
  - `tpRangiPartii(cwiczenia, ustawienia) → { partia: { poziom, cw: {nazwa,najlepsze,progres}|null, ulamek, brakuje: string } }`.

- [ ] **Step 1: Napisz test (część 1 scenariusza):** `tpPoziom(85, 30, [40,60,80,100,130], [0,10,25,50,100]) === 3`; `tpPoziom(85, 0, …) === 1`; `tpPoziom(30, 200, …) === 0`; `tpPodpowiedz('Wyciskanie leżąc') === 'klatka'`, `'Uginanie nóg leżąc' → 'posladki'`, `'Uginanie ramion ze sztangą' → 'biceps'`, `'Martwy ciąg rumuński' → 'posladki'`, `'Martwy ciąg' → 'plecy'`, `'Prostowanie nóg' → 'uda_przod'`, `'Prostowanie ramion na wyciągu' → 'triceps'`, `'Przysiad' → 'uda_przod'`, `'Wspięcia na palce' → 'lydki'`, `'Xyz' → null`; `tpKlucz('  Przysiad ') === tpKlucz('przysiad')`; `tpCwiczenia` dla serii z dwóch dni (60×5, potem 80×5) daje `pierwsze=70`, `najlepsze≈93.3`, `progres≈33.3`, jeden dzień → progres 0; `tpPoprawUstawienia({ progres:[0,5,5,9,9], kg:{ klatka:[1,2,3,4,5], zla:[1,2,3,4,5] }, rangi:[…z kolorem 'red'] })` → tylko `kg.klatka`; `tpRangiPartii` z ćwiczeniem w klatce (najlepsze 85, progres 30) → poziom 3, `brakuje` zawiera „15 kg” i „20%”.
- [ ] **Step 2: Uruchom:** `bash ar-run.sh tp "atrapa2.js;atrapa-zal.js;atrapa-uz.js;atrapa-arch.js;atrapa-rangi.js;atrapa-tp.js" scenariusz-tp.js` — Expected: BLAD (brak funkcji `tp…`).
- [ ] **Step 3: Zaimplementuj** SQL (tabela, RLS select/insert/update/delete `user_id = auth.uid()`, `zablokowani_stop`, check `partia in (…10, 'brak')`, `nazwa = lower(nazwa)` i długość 1–100) i rdzeń w `js/trprofil.js`; dodaj `<script src="js/trprofil.js">` po `trening.js` w `app.html`. Podpowiedź: lista `[fraza, partia]` na tekście bez polskich znaków, pierwsza pasująca.
- [ ] **Step 4: Uruchom ponownie** — Expected: wszystkie OK.

### Task 2: Podstrona Profil (ludzik, lista partii, ćwiczenia i partie)

**Files:**
- Modify: `app.html` (pozycja podmenu `data-pod="trProfil"` po Nowe osiągi, `<div id="trProfil" hidden>` w `#trening`, link `css/trprofil.css`), `js/trening.js` (`pokazTr`: lista zakładek z `trProfil`, `if (id === 'trProfil') tpWczytaj()`; `TR_WIDOKI.profil = [['ludzik','🧍','Ludzik i partie']]`, `TR_GRUPY.trProfil = [['profil', null]]`, `TR_DOMYSLNE.profil = 'ludzik'`; `trOsiagi` jest tworzony w JS, więc lista w `pokazTr` musi tolerować brak elementu jak dotąd), `js/trprofil.js`
- Create: `css/trprofil.css`
- Test: `scenariusz-tp.js` (część 2), zrzut

**Interfaces:**
- Consumes: rdzeń z zadania 1, `e1rm`, `el`, `db`, `mojeId`, `trPlanyDane`.
- Produces: `tpWczytaj()`, `tpRysuj()`, `tpLudzik(rangi, ustawienia) → SVGElement`, `tpZapiszPartie(nazwa, partia) → Promise<boolean>` (upsert `onConflict: 'user_id,nazwa'`; `false` i `tpBrakTabeli = true` przy błędzie 42P01/PGRST205), `tpPartie` (mapa), `tpBrakTabeli`.

- [ ] **Step 1: Test (część 2):** atrapa `serie` z 2300 wierszami → `tpWczytaj` woła `.range` co najmniej 3 razy i liczy wszystkie; po `pokazTr('trProfil')` istnieją `#tpLudzik svg [data-partia="klatka"]` (×1 przód) i `[data-partia="barki"]` (×2), wiersz `.tpPartia[data-partia="klatka"]` z pigułką `.tpRanga` o nazwie poziomu 3 i `--tp-kolor`; partia bez ćwiczeń ma `.tpBezRangi`; klik w kształt klatki daje wierszowi `.tpWybrana`; partia z poziomem 3 ma `transform` ze skalą 1.21; `<details id="tpCwiczenia">` zawiera wiersz na każde ćwiczenie z serii i planów, z `.tpPodpowiedzZnak` przy niezapisanych; zmiana listy wyboru wysyła upsert bez `user_id` i przerysowuje rangę; przy `RA_TRYB`/`TP_TRYB.brakTabeli` komunikat `#tpBlad` zawiera „sql/trening_profil.sql”, a ludzik dalej się rysuje; przy braku serii `.tpPusto`.
- [ ] **Step 2: Uruchom** — Expected: BLAD (brak `#trProfil`).
- [ ] **Step 3: Zaimplementuj** HTML, zmiany w `trening.js`, `tpWczytaj` (serie porcjami `.range(od, od+999)` z `select('cwiczenie, kg, powtorzenia, treningi(data)')`, `cwiczenia_partie`, `rangi_ustawienia` id 1 do `tpDaneAdmina`), rysowanie (ludzik przód/tył, legenda, lista partii z paskiem `role=progressbar`, `<details>` z ćwiczeniami), CSS (mechanika siatki ludzik + lista od 900 px, potem wygląd w palecie, `[hidden]{display:none}` gdzie trzeba).
- [ ] **Step 4: Uruchom ponownie** — Expected: wszystkie OK. Zrzut `tp-profil.png` (1280×900) i wąski (420×900), obejrzyj.

### Task 3: Partia przy tworzeniu ćwiczenia

**Files:**
- Modify: `js/trening.js` (`edycjaPlanu`: `<select class="nPartia">` w `.noweCw`; `dodajCwiczeniePlanu`: po udanym insercie `tpZapiszPoDodaniu(nazwa, select)`; `zbudujFormularz` przy `#dodCwNazwa`: `<select id="dodCwPartia">`; `dodajCwiczenieDoTreningu`: to samo), `js/trprofil.js`
- Test: `scenariusz-tp.js` (część 3)

**Interfaces:**
- Produces: `tpListaPartii(klasa|id) → HTMLSelectElement` (opcja `''` „— partia —”, `brak` „— brak —”, 10 partii), `tpPodepnijPodpowiedz(poleNazwy, lista)` (input ustawia wartość z `tpPartiaCwiczenia`, dopóki `lista.dataset.recznie` nie jest ustawione przez `change`), `tpZapiszPoDodaniu(nazwa, lista) → Promise` (zapis tylko, gdy wartość ≠ podpowiedź/zapisana; błąd = cichy `console.warn` + `tpBrakTabeli`).

- [ ] **Step 1: Test:** w edycji planu wpisanie „Wyciskanie leżąc” ustawia `.nPartia` na `klatka`; ręczna zmiana na `barki`, potem dalsze pisanie, nie nadpisuje; Dodaj ćwiczenie → insert `plan_cwiczenia` bez zmian + upsert `cwiczenia_partie {nazwa:'wyciskanie leżąc', partia:'barki'}`; zostawienie podpowiedzi → brak upsertu; w otwartym treningu `#dodCwPartia` działa tak samo; przy błędzie upsertu ćwiczenie jest w `aktywneCw`.
- [ ] **Step 2: Uruchom** — Expected: BLAD.
- [ ] **Step 3: Zaimplementuj.**
- [ ] **Step 4: Uruchom** część 3 + regresje treningu (`bash ar-reg.sh 'trening|rtr'`) — Expected: 0 BLAD.

### Task 4: Ustawienia admina „Rangi treningowe”

**Files:**
- Modify: `js/rangi.js` (`raPoprawUstawienia`: `if (dane.trening && typeof tpPoprawUstawienia === 'function') { const t = tpPoprawUstawienia(dane.trening); if (Object.keys(t).length) wynik.trening = t; }`; `raAdmFormularz`: na końcu `if (typeof tpAdmFormularz === 'function') A.append(tpAdmFormularz(tpUstawienia(us.trening ? … )))`; `raZbierzFormularz`: dołącza `tpZbierzFormularz()` (`{ dane, bledy }`) pod `dane.trening`), `js/trprofil.js`, `css/trprofil.css`
- Test: `scenariusz-tp.js` (część 4)

**Interfaces:**
- Consumes: `raUstawienia`, `raDaneAdmina`, `raAdmLiczba`, `raAdmCzytajProgi`.
- Produces: `tpAdmFormularz(ustawienia) → HTMLElement #tpAdmin`, `tpZbierzFormularz() → { dane, bledy }`.

- [ ] **Step 1: Test:** jako admin `pokazUz('uzRangi')` pokazuje `#tpAdmin` z 5 nazwami, 5 kolorami, 5 progami progresu i 10×5 kg; zmiana kg klatki na „40;60;80;100;140” (pola) i nazwy rangi 5 → Zapisz → upsert `dane.trening` zawiera tylko te różnice i nie gubi `dane.poziomy`; malejące kg → `.zly`, brak zapisu; Przywróć domyślne → pola domyślne; po zapisie Profil liczy nowe progi.
- [ ] **Step 2: Uruchom** — Expected: BLAD.
- [ ] **Step 3: Zaimplementuj.**
- [ ] **Step 4: Uruchom** + `bash ar-reg.sh rangi` — Expected: 0 BLAD.

### Task 5: Dokumentacja i regresje

**Files:**
- Modify: `.claude/CLAUDE.md` (drzewo, listy css/js, kolejność skryptów, `pokazTr` z `trProfil`, linia konwencji, DB, stan), `.claude/KONTEKST_PROJEKTU.md` (3.1 menu, 3.2 Trening krótko, nowa 3.21, tabela `cwiczenia_partie`, backlog `[x]`), `README.md`.

- [ ] **Step 1:** Edytuj dokumentację; sprawdź `grep -c "Ã\|Å"` = 0 w trzech plikach.
- [ ] **Step 2:** Kolizje nazw (`grep -ohE "^(async )?function \w+" js/*.js | sort | uniq -d` pusty, to samo dla `const|let` najwyższego poziomu), brak `\u200b`.
- [ ] **Step 3:** Pełne regresje `bash ar-reg.sh` — Expected: 0 BLAD poza znanymi (rzadwid bez rozmiaru okna, rch `zalSprzatnij`).
