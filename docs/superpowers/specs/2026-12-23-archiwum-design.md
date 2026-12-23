# Archiwum: projekt

Data: 2026-12-23. Druga funkcja z zadania użytkownika „zenith update” (po „Czas w sekcjach”, KONTEKST 3.18).

## 1. Po co

Słowa użytkownika: „każde zadanie, które się usunie/zakończy, niech daje statystykę, a nie znika po prostu, licznik będzie większy i fajniej wyglądał; dodatkowo w userach i ich statach dodać kolumny archiwum” oraz „osobna kategoria archiwum w każdej sekcji, domyślnie po 30 dniach usuwa na stałe, ale staty zostają, dodać możliwość edycji usuwania archiwum w profilu usera”.

Cel:
- usunięta rzecz trafia do archiwum swojej sekcji, skąd można ją przywrócić;
- po N dniach (domyślnie 30, ustawiane w profilu) znika na stałe;
- liczby w statystykach nigdy nie maleją.

Liczniki są też podstawą przyszłych rang za sekcje (następny punkt backlogu).

## 2. Decyzje użytkownika

| Sprawa | Decyzja |
| --- | --- |
| Sekcje z archiwum | Zadania, Notatki, Linki, Hasła, Nauka (talie z fiszkami, ściągi, sesje nauki, przedmioty), Kalendarz (wydarzenia). **Bez Treningu.** |
| Zrobione, nieusunięte zadania | zostają na liście; przy zrobionym zadaniu jest przycisk **Archiwizuj** (ręcznie) |
| Wspólne zadanie usunięte przez właściciela | **w archiwum u wszystkich** osób z zadania, przywrócić może tylko właściciel |
| Wygląd w sekcji | przycisk **„🗄 Archiwum (N)”** w pasku sekcji przełącza widok na listę archiwum z przyciskami **Przywróć** i **Usuń na zawsze** (`btn-usun`), nad listą „← Wróć do listy” |
| Sposób budowy | wariant **C** (patrz 3) |
| Wspólne wydarzenie usunięte przez właściciela | **w archiwum u wszystkich** osób z wydarzenia (`wydarzenia_osoby`), przywrócić może tylko właściciel |
| Sesja nauki w archiwum | **nie liczy się** w statystykach Nauki (`nauka_dni` widzi tylko aktywne, bez zmian w SQL Nauki); łączne minuty w profilu i tak nie maleją |

## 3. Rozważone sposoby

- **A. Kolumna `archiwum` i warunek w każdym zapytaniu.** Prosty pomysł, ale ok. 80 zapytań w 12 plikach (listy, wyszukiwarka i blok ★ na stronie głównej, kalendarz, Udostępnione, eksport, podpowiedzi kategorii) musiałoby dostać warunek. Każde pominięte pokazuje archiwum tam, gdzie nie powinno. Odrzucone.
- **B. Przenoszenie kopii do osobnej tabeli.** Obecne zapytania bez zmian, ale przywracanie jest kruche: trzeba odtworzyć wiersz z tym samym id i dzieci, a w tym czasie wyzwalacze kasują gwiazdki, osoby w zadaniu, przypięcia do wydarzeń i powiązania plików. „Archiwum u wszystkich” przy wspólnym zadaniu jest trudne do zrobienia. Odrzucone.
- **C. Kolumna `archiwum`, którą ukrywa baza (wybrany).** Restrykcyjna polityka RLS dla `select` (`archiwum is null`) sprawia, że zwykłe zapytania nie widzą archiwum, więc obecny kod działa bez zmian. Archiwizowanie, lista archiwum, przywracanie i trwałe usuwanie idą przez funkcje `security definer`, które same sprawdzają uprawnienia. Wiersz zostaje w tabeli, więc gwiazdki, osoby, przypięcia i pliki przetrwają, a przywrócenie jest pełne.

## 4. Cele, poza zakresem, porażka

**Cele**
- Usuń w 9 rodzajach rzeczy przenosi do archiwum.
- Archiwum widać tylko w widoku archiwum swojej sekcji.
- Przywrócenie odtwarza rzecz razem ze wszystkim, co do niej należało.
- Trwałe usunięcie po N dniach albo ręcznie.
- Liczby w statystykach nigdy nie maleją.
- Kolumny archiwum w statystykach (profil, lista użytkowników).

**Poza zakresem**
- Trening (plany, treningi, serie).
- Rzeczy podrzędne usuwane pojedynczo: podzadania, komentarze, pojedyncze fiszki, tematy, egzaminy, osoby w wydarzeniu, udostępnienia. Te dalej usuwają się od razu.
- Archiwum zbiorcze w jednym miejscu.
- Automatyczne archiwizowanie zrobionych zadań.

**Porażka, nawet jeśli „działa”**
- Rzecz z archiwum wyskakuje gdziekolwiek poza widokiem archiwum (lista, wyszukiwarka, kalendarz, powtórka fiszek, blok ★, podpowiedzi kategorii, Udostępnione).
- Liczba w profilu maleje po usunięciu albo po sprzątaniu.
- Przywrócone zadanie lub notatka traci podzadania, osoby, gwiazdki albo pliki.
- Sprzątanie kasuje cudze rzeczy albo zostawia osierocone pliki w Storage.
- Jawne hasło z sejfu trafia do archiwum: archiwum ma tylko zaszyfrowany `secret_enc`, tak jak tabela.

## 5. Ograniczenia

- Tabele `tasks`, `notes`, `passwords` nie mają SQL w repozytorium. `archiwum.sql` dodaje kolumnę i politykę bez znajomości ich obecnych polityk. Polityki restrykcyjne łączą się z permisywnymi przez AND, więc istniejących nie trzeba znać. Typy `id` porównujemy jako tekst (`id::text`, jak w `zalaczniki.sql` i `gwiazdki.sql`).
- **Pułapka RLS:** w Postgresie `update` musi widzieć wiersz przez polityki `select`, a po ustawieniu `archiwum` wiersz przestaje być widoczny (znany błąd „new row violates row-level security policy” przy miękkim usuwaniu). Dlatego samo archiwizowanie też idzie przez funkcję `security definer`, nie przez `update` z klienta.
- Plików z Supabase Storage nie kasujemy z SQL. Trwałe usunięcie zadania lub notatki najpierw usuwa załączniki z przeglądarki (`zalUsunObiektu`), potem woła funkcję w bazie.
- Bez `user_id` z klienta. Kolory tylko z palety. Przyciski `btn` / `btn-usun`. Teksty przez `textContent`.
- `uzytkownicy.sql` i `nauka.sql` nadpisują swoje funkcje przy ponownym uruchomieniu, więc `archiwum.sql` **nie zmienia** `statystyki_uzytkownikow()` ani `nauka_dni()`. Dodaje osobne funkcje.
- Plik `sql/archiwum.sql` wymaga `uzytkownicy.sql`, `nauka.sql`, `linki.sql`, `kalendarz.sql` i `ustawienia.sql`. Tabelę, której nie ma, pomija (`to_regclass`), tak jak robi to `gwiazdki.sql`.

## 6. Projekt

### 6.1 Rodzaje

| rodzaj | tabela | kto archiwizuje / przywraca / usuwa na zawsze | co jeszcze ukryć razem z nim |
| --- | --- | --- | --- |
| `zadanie` | `tasks` | właściciel (`user_id`) | — (podzadania i komentarze są osiągalne tylko przez zadanie) |
| `notatka` | `notes` | właściciel | — |
| `link` | `linki` | właściciel | — |
| `haslo` | `passwords` | właściciel | — |
| `talia` | `talie` | właściciel | `fiszki` tej talii (powtórka i liczniki „do powtórki” czytają fiszki wprost) |
| `sciaga` | `sciagi` | właściciel | — |
| `sesja` | `sesje_nauki` | właściciel | — |
| `przedmiot` | `przedmioty` | właściciel | `tematy`, `egzaminy` przedmiotu (lista „najbliższe egzaminy”) |
| `wydarzenie` | `wydarzenia` | właściciel (dziś tylko on usuwa) | — |

### 6.2 SQL (`sql/archiwum.sql`)

1. **Kolumna** `archiwum timestamptz` (null = aktywne) w 9 tabelach, plus indeks częściowy `where archiwum is not null`.
2. **Polityka** `archiwum_ukryj`, `as restrictive for select to authenticated using (archiwum is null)` w 9 tabelach.
   - Dla `fiszki`: ukryte, gdy ich talia jest w archiwum, przez funkcję pomocniczą `security definer` `arch_talia_aktywna(id)`, żeby polityka nie ukrywała się przed sobą.
   - Dla `tematy` i `egzaminy` tak samo z `przedmioty` (`arch_przedmiot_aktywny(id)`).
3. **Funkcje** (`security definer`, `search_path = public`, tylko `authenticated`, każda sprawdza `czy_zablokowany()`):
   - `archiwum_przenies(rodzaj text, id text)`: tylko właściciel; ustawia `archiwum = now()`. Gdy rzecz jest już w archiwum, nic nie robi. Dla wydarzenia czyści też `usun_prosba` i `usun_prosba_czas`, żeby przywrócone wydarzenie nie wracało z prośbą o usunięcie.
   - `archiwum_przywroc(rodzaj, id)`: tylko właściciel; `archiwum = null`.
   - `archiwum_lista(rodzaj)` zwraca `id text, tytul text, archiwum timestamptz, usuniecie_po timestamptz, wlasciciel uuid, moje bool, dane jsonb`.
     - Zadania: moje oraz te, w których jestem w `task_members` (wspólne „u wszystkich”).
     - Wydarzenia: moje oraz te, w których jestem w `wydarzenia_osoby`.
     - Reszta: tylko moje.
     - `tytul` z kolumny tytułu danego rodzaju (`title`, `title`, `nazwa`/`url`, `service`, `nazwa`, `tytul`, opis/data sesji, `nazwa`, `tytul`).
     - `usuniecie_po`: data trwałego usunięcia liczona z ustawienia **właściciela** (null przy „Nigdy”). Przy wspólnym zadaniu członek nie zna cudzego N, więc „zostało N dni” liczy się z tej daty.
     - `dane`: kilka pól do wyświetlenia (np. termin i `done` zadania, kategorie, liczba fiszek, data i godziny wydarzenia, minuty sesji). Bez `secret_enc`, bo hasło w archiwum nie jest pokazywane.
   - `archiwum_ile()` zwraca `rodzaj, ile`: liczba widocznych dla mnie w archiwum (do przycisków „Archiwum (N)” i statystyk), według tych samych zasad co `archiwum_lista`.
   - `archiwum_usun(rodzaj, id)`: tylko właściciel i tylko rzecz w archiwum; `delete`. Kaskady i wyzwalacze (gwiazdki) robią resztę.
   - `archiwum_do_sprzatniecia()` zwraca `rodzaj, id` moich rzeczy z `archiwum < now() - N dni`.
     - N = `ustawienia.dane->>'zenithArchiwumDni'` (liczba; domyślnie 30; `'0'` = nigdy).
     - Funkcja tylko listuje: kasuje przeglądarka (pliki, potem `archiwum_usun`).
4. **Liczniki** (tabela `liczniki`: `user_id`, `rodzaj`, `ile bigint`, PK `(user_id, rodzaj)`). RLS: czytają wszyscy zalogowani, pisze tylko baza. Wyzwalacze `security definer`:
   - `after insert` na tabelach: `+1` dla `new.user_id` w rodzaju `zadania`, `notatki`, `linki`, `hasla`, `talie`, `fiszki`, `sciagi`, `sesje`, `przedmioty`, `wydarzenia`. Dla `sesje_nauki` dodatkowo `minuty_nauki += new.minuty`.
   - Zadania zrobione: nowa kolumna `tasks.kiedys_zrobione boolean default false`. Wyzwalacz `before insert or update`: gdy `new.done` i `not coalesce(old.kiedys_zrobione, false)`, ustawia `kiedys_zrobione = true` i dodaje `zadania_zrobione +1`. Odhaczanie w kółko liczy się raz.
   - **Uzupełnienie przy pierwszym uruchomieniu:** dla każdego rodzaju `insert ... select user_id, count(*) ... on conflict do update set ile = greatest(liczniki.ile, excluded.ile)`, więc ponowne uruchomienie skryptu niczego nie zawyża. `kiedys_zrobione` = `done` dla istniejących.
   - Licznik nigdy nie maleje: nie ma wyzwalaczy na `delete`.
5. **Statystyki:** `statystyki_archiwum()` zwraca `user_id, rodzaj, lacznie bigint, w_archiwum bigint` dla wszystkich (same liczby, jak `statystyki_uzytkownikow`).

### 6.3 Przeglądarka: wspólny moduł `js/archiwum.js`

Wczytywany po `czas.js`, przed `zalaczniki.js`. Funkcje z prefiksem `ar`.

- `arPrzenies(rodzaj, id)`:
  - wywołuje RPC;
  - przy błędzie „brak funkcji” (SQL nie uruchomiony) pyta, czy usunąć na zawsze tak jak dawniej, i wtedy usuwa po staremu (łącznie z plikami), żeby moduły działały bez SQL;
  - po sukcesie mignie komunikat „Przeniesiono do archiwum ✓”.
- `arPrzyciskUsun(rodzaj, id, odswiez)`: odpowiednik `przyciskUsun` z `baza.js` (klasa `btn btn-usun`, potwierdzenie „Przenieść do archiwum?”). Wspólnego `przyciskUsun` **nie zmieniamy**, bo używają go też fiszki, tematy, egzaminy i podzadania.
- `arIle()`: liczby do przycisków, w pamięci (`arLiczby`), odświeżane po każdej zmianie.
- `arPrzycisk(rodzaj, naKlik)`: zwraca `button.btn.arPrzycisk` z tekstem „🗄 Archiwum (N)”, ukryty przy N = 0 (chyba że widok archiwum jest otwarty).
- `arWidok(kontener, rodzaj, opcje)` rysuje widok archiwum:
  - nagłówek „← Wróć do listy” + „Archiwum: <sekcja> (N)”;
  - pod spodem informacja „Usuwane na stałe po N dniach (zmień w profilu)” albo „Nie usuwa się samo”;
  - wiersz `.arWiersz`: tytuł, krótkie dane, „usunięto 2 dni temu”, „zostało 28 dni” (z `usuniecie_po`), „od: X” przy cudzym zadaniu, **Przywróć** i **Usuń na zawsze** (`btn-usun`, z potwierdzeniem; oba tylko dla właściciela);
  - pusto: „Archiwum jest puste.”
  - `opcje.poPrzywroceniu` odświeża moduł.
- `arUsunNaZawsze(rodzaj, id)`: dla zadania i notatki najpierw `zalUsunObiektu`, potem RPC.
- `arSprzatnij()` jest na liście startowej w `app.js` (jak `zalSprzatnij`), raz po zalogowaniu. Sprzątanie działa więc, gdy właściciel się loguje; rzeczy kogoś, kto przestał się logować, zostają w archiwum (na planie Free bez pg_cron, do opisania w dokumentacji).
- Ustawienie dni: pole w Moim profilu (panel w `rysujMojProfil`, pod czasem w sekcjach). `<select>` 7 / 14 / 30 / 60 / 90 dni / Nigdy, zapis do `localStorage` `zenithArchiwumDni` (dopisany do `UST_KLUCZE`, więc trafia do tabeli `ustawienia`, którą czyta SQL).

### 6.4 Zmiany w sekcjach

W każdej sekcji: dotychczasowe usunięcie woła `arPrzenies` zamiast `delete` (potwierdzenie „Przenieść do archiwum?”, przycisk dalej „Usuń”); w pasku przycisk „🗄 Archiwum (N)”; widok archiwum zastępuje listę sekcji do kliknięcia „← Wróć do listy”.

| Sekcja | Gdzie jest dziś usunięcie | Gdzie przycisk Archiwum |
| --- | --- | --- |
| Zadania | `usunZadanie` (`zadania.js`; dziś najpierw `zalUsunObiektu`, teraz **nie**: pliki zostają do trwałego usunięcia) | `#zadPasek`; dodatkowo **Archiwizuj** (`#szArchiwizujBtn`) w szczegółach przy zrobionym własnym zadaniu |
| Notatki | `przyciskUsunNotatke` (dziś najpierw `zalUsunObiektu`, teraz **nie**) | nad listą, obok `#notFiltr` |
| Linki | `usunLink` | `#linkPasek` |
| Hasła | `przyciskUsun('passwords')` w karcie (zamiana na `arPrzyciskUsun`) i `hasUsunZOkna` | `#hasPasek` |
| Talie | `usunTalie` | nad `#listaTalii` |
| Ściągi | `usunSciage` | pasek listy `#scLista` |
| Sesje nauki | `przyciskUsun('sesje_nauki')` (zamiana na `arPrzyciskUsun`) | nad `#listaSesji` |
| Przedmioty | `usunPrzedmiot` | nad `#listaPrzedmiotow` |
| Kalendarz | `kalUsunWydarzenie` (też zatwierdzenie prośby o usunięcie) | `#kalPrawa` |

Przy wspólnym zadaniu i wydarzeniu w archiwum pozostałe osoby widzą je w swoim archiwum z dopiskiem „od: właściciel” i bez przycisków.

### 6.5 Statystyki w Użytkownikach

`uzytkownicy.js` po `statystyki_uzytkownikow()` woła też `statystyki_archiwum()` (błąd = bez kolumn archiwum, reszta jak dziś).

- **Istniejące liczby nie mogą maleć** (użytkownik: „staty zostają”). Wszędzie, gdzie dziś jest liczba z `statystyki_uzytkownikow()` (`zadania`, `zadania_zrobione`, `notatki`, `fiszki`, `sciagi`, `linki`, `minuty_nauki`), pokazujemy `max(licznik łącznie, bieżąca liczba)`. Bieżąca liczba obejmuje archiwum (funkcja działa jako właściciel bazy), więc spada dopiero po trwałym usunięciu i wtedy przejmuje ją licznik.
- Przy zadaniach, notatkach, linkach, fiszkach i ściągach dochodzi wiersz „w archiwum N”.
- Nowy kafelek **Archiwum** (suma w archiwum, łącznie utworzonych rzeczy).
- Lista użytkowników: w skrócie statystyk dopisek „🗄 N”.

### 6.6 Co zostaje bez zmian, bo baza ukrywa

Wyszukiwarka i blok ★ na stronie głównej, kalendarz (zadania z terminem, przypięte zadania), powtórka fiszek, eksport zadań, podpowiedzi kategorii, Udostępnione (rzecz w archiwum pokazuje się jak usunięta: „usunięty”, bez Otwórz).

## 7. Zostawione wykonawcy

- Dokładny wygląd wiersza archiwum w każdej sekcji (wspólny `arWidok`, kolory z palety, CSS w `css/archiwum.css`: najpierw mechanika, potem wygląd).
- Licznik filtra „★ Z gwiazdką”: sprawdzić, czy liczy po `gwZbior` czy po widocznych danych; jeśli po zbiorze, liczyć tylko id obecne w danych modułu.
- Przedmiot w archiwum: talie, ściągi i sesje zachowują `przedmiot_id`, więc nazwa przedmiotu i filtry trafią na ukryty przedmiot. Pokazywać wtedy „(przedmiot w archiwum)” i nie psuć list wyboru. To samo z `tematy.sciaga_id` wskazującym ściągę w archiwum: przycisk 📄 ukryty albo z komunikatem.
- Licznik „+ N zadań innych osób, do których nie masz dostępu” w okienku wydarzenia policzy zarchiwizowane zadania jako niedostępne. Do przyjęcia; ewentualnie poprawić tekst.
- Testy na atrapie: atrapa RPC `archiwum_*` z prostą tabelą w pamięci; scenariusze dla każdej sekcji (przeniesienie, licznik w przycisku, widok, przywrócenie z plikami, usunięcie na zawsze z plikami, wspólne zadanie u członka, brak SQL = stare usuwanie, sprzątanie z ustawieniem dni, „Nigdy”, Archiwizuj przy zrobionym, liczby w profilu nie maleją), regresje istniejących testów modułów.
- Dokumentacja: CLAUDE.md, KONTEKST (nowa 3.19, tabele, kolejność skryptów, `UST_KLUCZE`), README (krok SQL).

## 8. Czego nie da się sprawdzić

Prawdziwego Supabase: polityk restrykcyjnych na `tasks` / `notes` / `passwords` (nieznane obecne polityki), wyzwalaczy liczników i funkcji `security definer`.
