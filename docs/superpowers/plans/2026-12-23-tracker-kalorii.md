# Tracker kalorii: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sekcja Kalorie: dziennik dnia z przyklejonym podsumowaniem makro, produkty (moje + ~150 wbudowanych + Open Food Facts, każdy do poprawienia), cel z Mifflin-St Jeor i dziennik masy.

**Architecture:** Lista wbudowana w `js/kalorie-produkty.js` (stała), logika i interfejs w `js/kalorie.js` (prefiks `kc`), HTML w `app.html`, tabele `kc_*` w `sql/kalorie.sql`. Wpis dziennika ma kopię wartości z chwili dodania (sposób 1). Czas w Kalorie ukryty dla innych w RLS, dopóki właściciel nie włączy flagi.

**Tech Stack:** Vanilla JS, Supabase (Postgres + RLS), Chart.js (wykres masy), `fetch` do Open Food Facts, `BarcodeDetector` gdzie dostępny.

**Spec:** `docs/superpowers/specs/2026-12-23-tracker-kalorii-design.md`

## Global Constraints

- Wszystko po polsku: teksty, komentarze, nazwy funkcji, id i klas. Prefiks funkcji, stałych i id: `kc` (`kal` = Kalendarz). Sekcja `#kalorie`.
- Bez `user_id` z klienta; teksty użytkownika i z Open Food Facts przez `textContent`.
- Przyciski akcji `btn`, usuwanie `btn-usun`.
- Daty lokalne (`kcDzis()`), przecinek dziesiętny przy wyświetlaniu i wpisywaniu (przecinek i kropka przyjmowane).
- Kolory CSS wyglądu tylko z palety: `#080A0F #0A1123 #E5E7EB #A7A7E1 #9CA3AF #423B49 #7272B0 white black` (+ czerwony/zielony stanów).
- Listy, które rosną (`kc_produkty`, `kc_masa`), pobierane porcjami `.range` po 1000.
- Brak sieci / błąd Open Food Facts nie blokuje moich i wbudowanych produktów; do OFF idzie tylko fraza albo kod.
- Bez SQL (`42P01`): sekcja pokazuje w `#kcBlad`, który plik uruchomić; wbudowane produkty i liczenie dalej działają w pamięci.
- Kolizje: po każdym zadaniu `grep -ohE "^(async )?function \w+" js/*.js | sed -E 's/async //' | sort | uniq -d` puste; brak dosłownego `\x{200B}` w `js/*.js`.
- Brak gita: zamiast commitów linia w ledgerze (`$S/kc-ledger.md`).

## Review Focus

1. Nazwa z Open Food Facts z HTML-em / bardzo długa albo pusta → wstawiona jako tekst, ucięta do 100 znaków, pusta = pominięty produkt (test w Zadaniu 2).
2. Gramy `0`, ujemne, `abc`, `1,5` → Dodaj zablokowany z komunikatem dla złych, `1,5` = 1,5 g (test w Zadaniu 4).
3. Zmiana dnia ◀ ▶ w trakcie wczytywania poprzedniego → rysowany tylko ostatnio wybrany dzień (test w Zadaniu 3).
4. Cel bez masy w dzienniku albo bez roku urodzenia → brak liczby celu, komunikat „Uzupełnij…”, pasek dnia pokazuje same sumy (test w Zadaniu 5).
5. Poprawiona wersja produktu podstawowego usunięta w Moich produktach → oryginał wraca w wynikach, dawne wpisy bez zmian (test w Zadaniu 6).

---

### Task 1: SQL, szkielet sekcji i wpięcie

**Files:**
- Create: `sql/kalorie.sql`, `js/kalorie-produkty.js`, `js/kalorie.js`, `css/kalorie.css`
- Modify: `sql/czas.sql`, `sql/rangi.sql`, `app.html`, `js/app.js`, `js/menu.js`, `js/czas.js`
- Test: `$S/atrapa-kc.js`, `$S/kc1.txt`

**Interfaces:**
- Produces: `pokazKc(id)` dla `'kcDzien' | 'kcCel' | 'kcProdukty'` (chowa pozostałe, woła `kcWczytajDzien` / `kcWczytajCel` / `kcWczytajProdukty`, jeśli istnieją); `KC_PODSTAWOWE: Array<{id:string, nazwa:string, kcal:number, b:number, t:number, w:number, porcja?:number}>`; `KC_POSILKI = [['sniadanie','Śniadanie'],['drugie','II śniadanie'],['obiad','Obiad'],['podwieczorek','Podwieczorek'],['kolacja','Kolacja'],['przekaski','Przekąski']]`; `kcEl(tag, klasa, tekst)`, `kcBtn(tekst, klasa, klik)`.
- HTML: `#kalorie > #kcNav, #kcBlad, #kcDzien, #kcCel[hidden], #kcProdukty[hidden]`; menu `button#menuKalorie.menu-grupa[data-sekcja=kalorie][aria-controls=menuKaloriePod]` z `data-pod` kcDzien/kcCel/kcProdukty, po grupie Trening; `<dialog id="kcOkno">` w `#aplikacja` poza sekcjami.

- [ ] **Step 1: Atrapa i test.** `atrapa-kc.js`: `window.KC_TRYB = { brakTabeli:false, off:{}, offBlad:false, offZapytania:[] }`; przy `brakTabeli` tabele `kc_*` zwracają `42P01`; podmiana `window.fetch` dla adresów `openfoodfacts.org` (zapisuje URL w `offZapytania`, zwraca `KC_TRYB.off[fraza|kod]` albo błąd przy `offBlad`). `kc1.txt` sprawdza: klik `#menuKalorie` i podpozycji „Dzień” pokazuje `#kalorie` i `#kcDzien`; `pokazKc('kcCel')` chowa `#kcDzien`; `KC_PODSTAWOWE.length >= 140`, id unikalne, każdy produkt ma `kcal` 0–900 i `b+t+w <= 100`; `CZ_SEKCJE.kalorie === 'Kalorie'`; `ZAKLADKI.includes('kalorie')`.
- [ ] **Step 2: Uruchom, ma nie przejść.** `cat ar-gora.txt kc1.txt ar-dol.txt > scenariusz-kc.js; bash ar-run.sh kc "atrapa2.js;atrapa-zal.js;atrapa-uz.js;atrapa-arch.js;atrapa-rangi.js;atrapa-tp.js;atrapa-kc.js" scenariusz-kc.js` (po dopisaniu w `gen.sh`/atrapie skryptów `kalorie-produkty.js` i `kalorie.js` jeśli lista jest ręczna). Expected: BLAD (brak sekcji).
- [ ] **Step 3: SQL `sql/kalorie.sql`** dokładnie według spec 6.2 (`kc_produkty`, `kc_wpisy`, `kc_cel`, `kc_masa`, RLS „tylko swoje”, `zablokowani_stop`, wyzwalacze `updated_at`, indeks `(user_id, dzien)`, częściowy unikalny indeks `(user_id, zrodlo, zrodlo_id) where zrodlo_id is not null`), nagłówek z kolejnością uruchamiania (po `uzytkownicy.sql`). Na końcu pliku (żeby jedno uruchomienie wystarczyło) kolumna `profile_dodatki.czas_kalorie boolean not null default false`.
- [ ] **Step 4: `sql/czas.sql`**: `'kalorie'` w obu listach sekcji; po `create table` blok `alter table czas_sekcji drop constraint if exists czas_sekcji_sekcja_check; alter table ... add constraint czas_sekcji_sekcja_check check (sekcja in (...))`; polityka `czas_czytaj` `using (sekcja <> 'kalorie' or user_id = auth.uid() or exists (select 1 from profile_dodatki p where p.user_id = czas_sekcji.user_id and p.czas_kalorie))` — opakowane w `do $$ ... $$`, które bez kolumny `czas_kalorie` tworzy wersję `sekcja <> 'kalorie' or user_id = auth.uid()`. `sql/rangi.sql`: `rangi_czas()` z `where c.sekcja <> 'kalorie'`.
- [ ] **Step 5: Wpięcie.** `ZAKLADKI` i `SEKCJE` (+ `'kalorie'` po `'trening'`), `PRZELACZNIKI.kalorie = 'pokazKc'`, `CZ_SEKCJE.kalorie = 'Kalorie'`, `CZ_KOLORY.kalorie = '#FACC15'`; HTML sekcji i menu; `<link>` `css/kalorie.css` po `trprofil.css`; skrypty `kalorie-produkty.js`, `kalorie.js` po `trprofil.js`. `kalorie-produkty.js`: ~150 produktów z przybliżonymi wartościami (spec 6.1). `kalorie.js`: stałe, `kcEl`, `kcBtn`, `pokazKc`.
- [ ] **Step 6: Uruchom test.** Expected: same OK, `RAZEM: N/N`.
- [ ] **Step 7: Ledger** `Task 1: complete (kc1 N/N)`.

### Task 2: Liczenie i dopasowanie produktów (funkcje czyste)

**Files:** Modify `js/kalorie.js`; Test `$S/kc2.txt`

**Interfaces:**
- Produces:
  - `kcDzis(): string` (RRRR-MM-DD lokalnie), `kcDodajDni(d: string, n: number): string`
  - `kcLiczba(tekst): number|null` (przecinek/kropka, puste lub złe = null)
  - `kcFormat(x: number, miejsca = 0): string` (przecinek, spacje tysięcy)
  - `kcNaGramy(p: {kcal,b,t,w}, gramy): {kcal,b,t,w}` (kcal i makro dla gramów)
  - `kcSumy(wpisy: Array<{gramy,kcal,bialko,tluszcz,wegle}>): {kcal,b,t,w}`
  - `kcNormalizuj(s): string` (małe litery, bez polskich znaków, pojedyncze spacje)
  - `kcPasuje(nazwa, fraza): 0|1|2` (0 nie, 2 zaczyna się od frazy, 1 zawiera; każde słowo frazy musi pasować)
  - `kcWyniki(fraza, moje: Array<produkt>, podstawowe = KC_PODSTAWOWE): {moje: Array, podstawowe: Array}` — podstawowe z `id` równym `zrodlo_id` mojego produktu o `zrodlo='podstawowy'` są ukryte; sortowanie: 2 przed 1, potem alfabetycznie; maks. 20 na grupę.
  - `kcZOff(p: object): {nazwa, kcal, b, t, w, porcja, kod}|null` (spec 6.3; nazwa `product_name_pl || product_name` + ` (marka)`, ucięta do 100; bez kcal albo bez nazwy = null; wartości przycięte do zakresów SQL).
  - Produkt w pamięci (moje): `{id, nazwa, kcal, b, t, w, porcja, kod, zrodlo, zrodlo_id}` (mapowane z kolumn `bialko/tluszcz/wegle`).

- [ ] **Step 1: Test `kc2.txt`**: `kcNaGramy({kcal:350,b:12,t:7,w:60},150)` → `{kcal:525,b:18,t:10.5,w:90}`; `kcSumy` dwóch wpisów; `kcLiczba('1,5')===1.5`, `kcLiczba('abc')===null`, `kcLiczba('')===null`; `kcFormat(1240.4)==='1 240'`, `kcFormat(10.55,1)==='10,6'`; `kcPasuje('Jogurt naturalny','jog')===2`, `kcPasuje('Mleko 2%','jogurt')===0`, `kcPasuje('Chleb żytni','zytni')===1`; `kcWyniki('jogurt', [{zrodlo:'podstawowy', zrodlo_id:<id jogurtu z listy>, nazwa:'Jogurt naturalny', kcal:66,...}])` ma mój jogurt, a w podstawowych brak tego id; `kcZOff({product_name:'<b>X</b>', brands:'Y', nutriments:{'energy-kcal_100g':100}})` ma nazwę `'<b>X</b> (Y)'` (tekst); bez kcal → null; `energy_100g: 418.4` bez kcal → kcal 100; pusta nazwa → null; nazwa 300 znaków → długość 100. `kcDodajDni('2026-12-31',1)==='2027-01-01'`.
- [ ] **Step 2: Uruchom, BLAD** (funkcje nie istnieją).
- [ ] **Step 3: Implementacja** w `js/kalorie.js`.
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 3: Widok dnia i przyklejone podsumowanie

**Files:** Modify `js/kalorie.js`, `app.html`, `css/kalorie.css`; Test `$S/kc3.txt`

**Interfaces:**
- Consumes: Task 2 (`kcSumy`, `kcNaGramy`, `kcFormat`, `kcDzis`, `kcDodajDni`), `kcCelDnia()` z Task 5 (do czasu Task 5 zwraca `null`).
- Produces: stan `kcDzien: string`, `kcWpisy: Array<wpis>`; `kcWczytajDzien(): Promise` (select `kc_wpisy` `.eq('user_id', mojeId).eq('dzien', kcDzien).order('created_at')`, ignoruje odpowiedź, jeśli `kcDzien` zmienił się w trakcie); `kcRysujDzien()`; `kcRysujPodsumowanie()`; `kcUsunWpis(id)`.
- HTML w `#kcDzien`: `#kcDzienNawigacja` (`#kcPoprzedni`, `#kcDzienTytul`, `#kcDzisBtn`, `#kcNastepny`), `#kcPosilki`, `#kcPodsumowanie` (ostatnie dziecko). Posiłek: `section.kcPosilek[data-posilek]` > `.kcPosilekGora` (`.kcPosilekNazwa`, `.kcPosilekKcal`), `ul.kcWpisy` > `li.kcWpis[data-id]` (`.kcWpisNazwa`, `.kcWpisGramy`, `.kcWpisKcal`, `button.btn.kcEdytuj` ✎, `button.btn.btn-usun.kcUsun` ✕, `title` z B/T/W), `button.btn.kcDodaj` „+ Dodaj”. Podsumowanie: `.kcSumaKcal`, `.kcZostalo(.kcPonad)`, `.kcMakra` > 3× `.kcMakro[data-makro=b|t|w]` (`.kcMakroNazwa`, `.kcMakroLiczby`, `.kcMakroPasek > .kcMakroWypelnienie`), `a/button .kcUstawCel` gdy brak celu.
- CSS mechaniki: `#kcPodsumowanie { position: sticky; bottom: 0; z-index: 5 }`, `[hidden]{display:none}` dla elementów z `display`.

- [ ] **Step 1: Test `kc3.txt`** (dane w `BAZA.t.kc_wpisy` dla dziś i wczoraj): 6 posiłków w kolejności `KC_POSILKI`, puste też z „+ Dodaj”; wiersz pokazuje `250 g` i kcal z `kcNaGramy`; suma posiłku i `.kcSumaKcal` zgodne; bez celu jest `.kcUstawCel`, brak `.kcZostalo`; `kcCelDnia` podmieniony na `{kcal:2000,b:140,t:70,w:200}` → „zostało N”, przy przekroczeniu `.kcPonad`; ◀ pokazuje wczorajsze wpisy i `#kcDzisBtn` widoczny; szybkie ◀ ◀ z opóźnioną atrapą rysuje dzień przedwczorajszy (Review Focus 3); ✕ z `confirm`=true usuwa wiersz i przelicza sumę, z false nic; okno 500×600 z 30 wpisami: `#kcPodsumowanie.getBoundingClientRect().bottom <= innerHeight` po przewinięciu do środka listy; `brakTabeli` → `#kcBlad` zawiera `sql/kalorie.sql`.
- [ ] **Step 2: Uruchom, BLAD.**
- [ ] **Step 3: Implementacja.**
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 4: Okienko dodawania i edycji wpisu

**Files:** Modify `js/kalorie.js`, `app.html`, `css/kalorie.css`; Test `$S/kc4.txt`

**Interfaces:**
- Consumes: Task 2 (`kcWyniki`, `kcZOff`, `kcLiczba`, `kcNaGramy`), Task 3 (`kcWczytajDzien`), `kcMoje` i `kcWczytajMoje()` (Task 6 je rozbuduje; tu: pobranie `kc_produkty` porcjami, mapowanie jak w Task 2).
- Produces:
  - `kcOtworzOkno(posilek: string)`, `kcOtworzEdycje(wpis)`, `kcZamknijOkno()`
  - `kcSzukajOff(fraza): Promise<Array|null>` (pamięć `kcOffPamiec[fraza]`, null = błąd), `kcSzukajKod(kod): Promise<produkt|null>`
  - `kcOstatnie(): Promise<Array>` (10 ostatnich różnych `(zrodlo, zrodlo_id || nazwa)` z `kc_wpisy`, `.order('created_at', {ascending:false}).limit(200)`)
  - `kcWybierz(produkt, zrodlo: 'moj'|'podstawowy'|'off'|'nowy')` → krok 2
  - `kcZmienione(): boolean` (pola kcal/b/t/w/nazwa różne od źródła)
  - `kcZapiszWOknie(): Promise<boolean>` — zasady spec 5.3: mój zmieniony = `update kc_produkty`; podstawowy zmieniony = `insert` z `zrodlo:'podstawowy', zrodlo_id:id`; podstawowy niezmieniony = tylko wpis; OFF = `insert` przy braku mojego z `zrodlo:'off', zrodlo_id:kod` (gdy już mam, a zmieniony = `update`); nowy = `insert zrodlo:'wlasny'`; potem `insert kc_wpisy {dzien, posilek, nazwa, gramy, kcal, bialko, tluszcz, wegle, produkt_id, zrodlo, zrodlo_id}`. Edycja wpisu = tylko `update kc_wpisy`. Błąd zapisu produktu nie blokuje wpisu (komunikat w `#kcOknoBlad`).
- HTML `#kcOkno`: `.kcOknoGora` (`#kcOknoTytul`, `#kcOknoZamknij`), krok `#kcKrokSzukaj` (`#kcSzukaj`, `#kcSkanuj[hidden]`, `#kcNowyProdukt`, `#kcWyniki` > `.kcGrupa[data-grupa=ostatnie|moje|podstawowe|off]` > `.kcGrupaTytul`, `.kcGrupaInfo`, `ul > li.kcWynik[aria-selected]` (`.kcWynikNazwa`, `.kcWynikMeta`)), `#kcKamera[hidden] > video`, krok `#kcKrokProdukt[hidden]` (`#kcPNazwa`, `#kcPGramy`, `#kcPPorcja[hidden]`, `#kcPPosilek`, `#kcPKcal #kcPB #kcPT #kcPW`, `#kcPWynik`, `#kcPUwaga`, `#kcOknoBlad`, `.kcOknoPrzyciski` z `#kcPWstecz`, `#kcPDodaj`).
- Zachowanie: OFF po 800 ms przerwy, min. 3 znaki, fraza 8–14 cyfr = `kcSzukajKod`; ↑/↓/Enter po wynikach; Enter w kroku 2 = Dodaj; Esc zamyka; `#kcSkanuj` widoczny tylko przy `'BarcodeDetector' in window`, kamera zatrzymywana przy zamknięciu okienka.

- [ ] **Step 1: Test `kc4.txt`**: „+ Dodaj” przy Obiedzie otwiera okienko z posiłkiem obiad i fokusem w `#kcSzukaj`; puste pole pokazuje Ostatnio używane; „jog” bez czekania pokazuje podstawowe, a OFF dopiero po 800 ms (`offZapytania` puste przed, 1 po), „jo” nie pyta OFF; ta sama fraza drugi raz bez nowego zapytania; `offBlad` → `.kcGrupa[data-grupa=off] .kcGrupaInfo` z komunikatem, podstawowe nadal; `5901234123457` pyta o kod; wybór podstawowego + 150 g + Enter → 1 insert `kc_wpisy` z wartościami z listy, 0 insertów `kc_produkty`, brak `user_id`; ten sam ze zmienionym kcal → `#kcPUwaga` „Twoją wersję”, insert produktu `zrodlo:'podstawowy'` i wpis ze zmienionym kcal; OFF → insert produktu `zrodlo:'off'`, ponowny wybór tego samego OFF (już mój) bez nowego insertu; mój zmieniony → update produktu, stary wpis w `BAZA` bez zmian; gramy `0`, `-5`, `abc` → brak insertu i komunikat, `1,5` → gramy 1.5 (Review Focus 2); nazwa OFF z `<b>` widoczna jako tekst (`innerHTML` zawiera `&lt;b&gt;`) (Review Focus 1); ✎ przy wpisie → zmiana gramów = 1 update `kc_wpisy`, 0 operacji na `kc_produkty`; błąd insertu produktu → wpis i tak dodany + `#kcOknoBlad`; `#kcSkanuj` ukryty bez `BarcodeDetector`.
- [ ] **Step 2: Uruchom, BLAD.**
- [ ] **Step 3: Implementacja.**
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 5: Cel i masa

**Files:** Modify `js/kalorie.js`, `app.html`, `css/kalorie.css`; Test `$S/kc5.txt`

**Interfaces:**
- Produces:
  - `KC_AKTYWNOSC = [[1.2,'Siedzący'],[1.375,'Lekka'],[1.55,'Umiarkowana'],[1.725,'Duża'],[1.9,'Bardzo duża']]`, `KC_TEMPO = [0.25, 0.5, 0.75, 1]`
  - `kcObliczCel(cel: {plec, rok_urodzenia, wzrost_cm, aktywnosc, masa_cel, tempo, wlasne_kcal, wlasne_bialko, wlasne_tluszcz, wlasne_wegle}, masa: number|null, rok: number): {brakuje: string[], bmr, tdee, kcal, b, t, w, kierunek: 'chudniecie'|'utrzymanie'|'przybieranie', ponizejBmr: boolean, tygodnie: number|null}` — wzory spec 5.4; `brakuje` niepuste (np. `['masa','rok urodzenia']`) = pozostałe pola null; własne wartości zastępują wyliczone pojedynczo; węglowodany = (kcal − 4b − 9t) / 4, min. 0.
  - `kcCelDnia(): {kcal,b,t,w}|null` (z `kcCelDane` i ostatniej masy; null przy brakach)
  - `kcWczytajCel()`, `kcZapiszCel()` (update, a gdy 0 wierszy insert), `kcZapiszMase(dzien, kg)` (`upsert` `onConflict:'user_id,dzien'`), `kcUsunMase(dzien)`, `kcRysujWykresMasy()` (Chart.js, niszczy poprzedni)
- HTML `#kcCel`: `#kcCelForm` (`#kcPlec`, `#kcRok`, `#kcWzrost`, `#kcAktywnosc`, `#kcMasaCel`, `#kcTempo`, `details#kcWlasne` z `#kcWlKcal #kcWlB #kcWlT #kcWlW`, `#kcCelZapisz`, `#kcCelInfo`), `#kcWyliczenie` (lista kroków `.kcKrok`, `.kcOstrzezenie`), `#kcMasa` (`#kcMasaDzien`, `#kcMasaKg`, `#kcMasaZapisz`, `.kcWykresMasy > canvas#kcMasaWykres`, `ul#kcMasaLista > li.kcMasaWpis` z ✕).

- [ ] **Step 1: Test `kc5.txt`**: mężczyzna, 1996, 180 cm, 80 kg, 1,55, cel 75, 0,5 → (rok 2026, wiek 30) bmr 1780, tdee 2759, kcal 2209 (−550), b 144, t ≈ 61,4, w = reszta, kierunek chudnięcie, tygodnie 10; kobieta 60 kg, 165 cm, 30 lat, 1,2 → bmr 1320,25; cel 80,3 przy masie 80 → utrzymanie (kcal = tdee); przybieranie +; cel kcal < bmr → `ponizejBmr`; `wlasne_kcal: 1800` zastępuje tylko kcal (makro przeliczone z 1800); brak masy → `brakuje` zawiera `masa`, `#kcWyliczenie` mówi „Uzupełnij”, pasek dnia bez celu (Review Focus 4); zapis formularza = update, przy 0 wierszy insert, bez `user_id`; zapis masy dwa razy tego samego dnia = 2 upserty, lista ma 1 wpis; wykres tworzony (atrapa `Chart` dostaje 2 zbiory: masa i cel); ✕ usuwa wpis masy; masa > 1000 wpisów pobierana dwiema porcjami.
- [ ] **Step 2: Uruchom, BLAD.**
- [ ] **Step 3: Implementacja.**
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 6: Moje produkty

**Files:** Modify `js/kalorie.js`, `app.html`, `css/kalorie.css`; Test `$S/kc6.txt`

**Interfaces:**
- Consumes: `kcMoje`, `kcWczytajMoje()` (Task 4), `kcWyniki` (Task 2).
- Produces: `kcWczytajProdukty()`, `kcRysujProdukty()`, `kcZapiszProdukt(id|null, dane): Promise<boolean>`, `kcUsunProdukt(id)`.
- HTML `#kcProdukty`: `#kcProdSzukaj`, `#kcProdNowy`, `#kcProdInfo`, `ul#kcProdLista > li.kcProd[data-id]` (`.kcProdNazwa`, `.kcProdWartosci`, `.kcProdZrodlo[data-zrodlo]`, `button.btn.kcProdEdytuj`, `button.btn.btn-usun.kcProdUsun`), formularz w miejscu `.kcProdForm` (`.kcFNazwa .kcFKcal .kcFB .kcFT .kcFW .kcFPorcja .kcFKod`, `.kcFZapisz`, `.kcFAnuluj`).

- [ ] **Step 1: Test `kc6.txt`**: lista z 3 produktami ze znaczkami własny / poprawiony podstawowy / Open Food Facts; szukanie bez polskich znaków; nowy produkt = insert `zrodlo:'wlasny'` bez `user_id`; edycja = update; złe pola (kcal 1000, pusta nazwa, b+t+w > 100) = brak zapisu i `.zly`; usunięcie poprawionego jogurtu → `kcWyniki('jogurt')` znów zawiera podstawowy (Review Focus 5), a wpis w `BAZA.t.kc_wpisy` z tym `produkt_id` nadal ma swoje kcal; 1500 produktów pobranych dwiema porcjami.
- [ ] **Step 2: Uruchom, BLAD.**
- [ ] **Step 3: Implementacja.**
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 7: Czas w Kalorie domyślnie ukryty dla innych

**Files:** Modify `js/czas.js`, `css/czas.css`; Test `$S/kc7.txt`

**Interfaces:**
- Produces: w `czPanel(osoba)` przy `osoba === mojeId` checkbox `input.czKalorieCheck` w `label.czKalorieL` „Pokazuj innym czas w Kalorie” + `.czKalorieInfo`; `czWczytajFlage(): Promise<boolean>` (select `profile_dodatki.czas_kalorie` dla mnie; błąd kolumny = checkbox wyłączony z informacją o `sql/kalorie.sql`); `czUstawKalorie(wl: boolean): Promise<boolean>` (update `profile_dodatki`, a gdy 0 wierszy insert, bez `user_id`; błąd = checkbox wraca + komunikat).
- Ukrywanie u innych robi RLS (Task 1); JS nic nie filtruje.

- [ ] **Step 1: Test `kc7.txt`**: w Moim profilu checkbox niezaznaczony domyślnie; zaznaczenie = update `{czas_kalorie:true}`, przy 0 wierszy insert; błąd zapisu = checkbox odznaczony + komunikat; brak kolumny (`42703`) = checkbox `disabled` z tekstem `sql/kalorie.sql`; profil innej osoby nie ma checkboxa; mój czas w Kalorie (z `czLokalne`) widoczny w moim panelu.
- [ ] **Step 2: Uruchom, BLAD.**
- [ ] **Step 3: Implementacja.**
- [ ] **Step 4: Uruchom, same OK.**
- [ ] **Step 5: Ledger.**

### Task 8: Wygląd, dokumentacja, regresje, zrzuty

**Files:** Modify `css/kalorie.css`, `.claude/CLAUDE.md`, `.claude/KONTEKST_PROJEKTU.md`, `README.md`, `$S/ar-regresje.txt`

- [ ] **Step 1: Wygląd** w drugiej części `kalorie.css` (paleta; pasek podsumowania z tłem `#0A1123` i górną linią `#423B49`, paski makro w `#A7A7E1`, przekroczenie na czerwono).
- [ ] **Step 2: Dokumentacja**: CLAUDE.md (drzewo, listy plików i skryptów, `pokazKc`, linia konwencji „Kalorie”, baza, stan), KONTEKST nowa sekcja 3.22 (wszystko z klasami i funkcjami), 3.1 menu, 3.18 (Kalorie w czasie, flaga), tabela 4 (`kc_*`), backlog `[x]`; README (sekcja, krok SQL: uruchom `kalorie.sql`, potem ponownie `czas.sql` i `rangi.sql`). Sprawdzenie mojibake `grep -c "Ã\|Å"` = 0.
- [ ] **Step 3: Regresje**: wpis `kc|...|scenariusz-kc.js` w `ar-regresje.txt`; `bash ar-reg.sh` → wszystkie 0 BLAD poza znanymi (rzadwid bez rozmiaru okna, rch `zalSprzatnij .is`); widoki treningu 1200 px 100/100; test czasu (`czas`) bez BLAD.
- [ ] **Step 4: Kolizje i `\u200b`** (Global Constraints) puste.
- [ ] **Step 5: Zrzuty** dnia (szeroki i 500 px, pasek na dole), okienka w kroku 1 i 2, Cel i masa z wykresem, Moje produkty; obejrzeć i poprawić czytelność.
- [ ] **Step 6: Ledger** + przegląd końcowy (self-review, bez subagenta, chyba że użytkownik poprosi).
