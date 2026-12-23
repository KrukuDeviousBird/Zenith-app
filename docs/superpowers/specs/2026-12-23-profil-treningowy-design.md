# Trening → Profil: ludzik z partiami ciała i rangami treningowymi

Projekt zatwierdzony przez użytkownika 2026-12-23. Czwarta część zadania „zenith update”.

## Cel i powód

Użytkownik napisał: „dodać ludzika, który rośnie wraz z treningami i progresami. Oznaczenie kolorami partii ciała. Domyślne rangi, ale z możliwością edycji progu wagi, progresu, koloru i nazwy. Kolejna sekcja w trening – profil”.

Chodzi o motywację: po zapisanych treningach widać, które partie ciała są mocne, a które zaniedbane, i ile brakuje do następnej rangi.

## Decyzje użytkownika

- Ranga wymaga **obu progów naraz**: ciężaru (kg) i progresu (%).
- Nazwy, kolory i progi rang ustawia **admin dla wszystkich** (Użytkownicy → Rangi, druga część „Rangi treningowe”), tak jak rangi za sekcje.
- **Mięśnie rosną**: partia z wyższą rangą jest na ludziku większa i w kolorze rangi.
- Partia ćwiczenia: przy tworzeniu ćwiczenia aplikacja **podpowiada partię i można ją zostawić albo zmienić**.
- Układ podstrony: **ludzik + lista partii**.

## Cele

1. Nowa podstrona Trening → **Profil** (`trProfil`, pozycja w podmenu Trening po „Nowe osiągi”).
2. Ludzik SVG z przodu i z tyłu, 10 partii: klatka, plecy, barki, biceps, triceps, przedramiona, brzuch, uda przód, pośladki i uda tył, łydki.
3. Lista partii obok ludzika: nazwa, ranga (pigułka w kolorze), najlepsze ćwiczenie, jego e1RM i progres, pasek i tekst „do następnej rangi”.
4. Przypisanie ćwiczeń do partii: podpowiedź z nazwy, wybór przy tworzeniu ćwiczenia, lista „Ćwiczenia i partie” w Profilu do zmiany.
5. Ustawienia admina: 5 rang (nazwa, kolor), progi progresu (wspólne), progi kg dla każdej partii.

## Poza zakresem (non-goals)

- Ludzik innych osób. Profil widzi tylko właściciel, bo wyniki treningu są prywatne (zasada osiągów: nic bez zgody).
- Zapisywanie rang w bazie. Liczą się na bieżąco z serii.
- Ćwiczenia bez ciężaru (kg = 0) nie dają rangi.
- Kilka partii na jedno ćwiczenie. Jedno ćwiczenie = jedna partia (albo „brak”).

## Antycele

- Profil nie może ujawnić wyników treningu innym osobom (żadnych nowych odczytów cudzych serii, żadnej funkcji `security definer` z seriami).
- Nie może psuć dotychczasowego dodawania ćwiczeń: bez wybranej partii ćwiczenie dodaje się jak dawniej.
- Brak SQL nie może psuć Treningu.

## Jak liczona jest ranga

> **Zmiana 2026-12-23 (prośba użytkownika):** partia liczy się ze **średniej wszystkich swoich ćwiczeń** (średnie najlepsze e1RM i średni progres muszą naraz przekroczyć próg), a nie z jednego najlepszego ćwiczenia. Poniższy opis „poziom partii = najwyższy poziom spośród jej ćwiczeń” jest nieaktualny.

- **e1RM** jak w statystykach: `kg × (1 + powt/30)` (`e1rm` z `trening.js`). Dla każdego ćwiczenia i dnia najlepsza seria.
- Dla każdego ćwiczenia: **najlepsze e1RM** (maksimum ze wszystkich dni) i **progres** = `(najlepsze − e1RM pierwszego dnia) / e1RM pierwszego dnia × 100`. Ćwiczenie z jednym dniem ma progres 0%.
- **Poziom ćwiczenia** = liczba progów `i` (od 1 do 5, kolejno), dla których jednocześnie `najlepsze ≥ kg[i]` i `progres ≥ progres[i]`. Liczenie kończy się na pierwszym niespełnionym progu.
- **Poziom partii** = najwyższy poziom spośród jej ćwiczeń. Przy remisie wygrywa ćwiczenie z wyższym e1RM; ono jest „najlepszym ćwiczeniem” w wierszu.
- **Do następnej rangi**: tekst z brakującymi wartościami najlepszego ćwiczenia, np. „jeszcze 12,5 kg i 8% progresu”, albo tylko jedno z nich, albo „najwyższa ranga”. Pasek = mniejszy z dwóch ułamków drogi (kg i progres) od progu bieżącego do następnego.

### Domyślne wartości

- Rangi: Początkujący `#9CA3AF`, Amator `#CD7F32`, Zaawansowany `#C0C0C0`, Silny `#FFD700`, Elita `#E040FB`. Kolory spoza palety motywu (jak kolory sekcji w czasie), ustawiane z JS.
- Progres (wspólny dla wszystkich partii): 0, 10, 25, 50, 100%.
- Progi kg (najlepsze e1RM ćwiczenia):

| Partia | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| klatka | 40 | 60 | 80 | 100 | 130 |
| plecy | 40 | 60 | 80 | 100 | 130 |
| barki | 25 | 40 | 55 | 70 | 90 |
| biceps | 15 | 25 | 35 | 45 | 55 |
| triceps | 15 | 25 | 35 | 45 | 60 |
| przedramiona | 10 | 20 | 30 | 40 | 50 |
| brzuch | 10 | 20 | 30 | 45 | 60 |
| uda przód | 50 | 80 | 110 | 140 | 180 |
| pośladki i uda tył | 50 | 80 | 120 | 160 | 200 |
| łydki | 30 | 50 | 80 | 110 | 150 |

## Przypisanie ćwiczeń do partii

- Klucz: nazwa ćwiczenia po `trim()` i małymi literami. Ta sama nazwa w różnych planach i treningach = ta sama partia.
- **Podpowiedź** (`tpPodpowiedz(nazwa)`): nazwa bez polskich znaków, lista fraz sprawdzana po kolei, pierwsza pasująca wygrywa. Bardziej szczegółowe frazy stoją przed ogólnymi (np. „uginanie nóg” przed „uginanie”, „rumuński” przed „martwy”, „prostowanie nóg” przed „prostowanie”). Brak dopasowania = brak partii.
- **Zapisana partia** (tabela) ma pierwszeństwo przed podpowiedzią. Wartość `brak` = świadomie bez partii.
- **Tworzenie ćwiczenia**: obok pola nazwy lista wyboru partii (`— brak —` + 10 partii) w dwóch miejscach: nowe ćwiczenie w edycji planu (`.noweCw`, lista `.nPartia`) i dodanie ćwiczenia do treningu (`#dodCwNazwa`, lista `#dodCwPartia`). Pisanie nazwy ustawia listę na partię zapisaną albo podpowiedzianą, dopóki użytkownik sam jej nie zmieni. Po udanym dodaniu ćwiczenia zapis do tabeli, gdy wybrana partia różni się od tego, co wynikałoby bez zapisu (podpowiedź). Błąd zapisu partii nie blokuje dodania ćwiczenia.
- **Lista „Ćwiczenia i partie”** w Profilu (zwijana `<details>`): każde ćwiczenie z historii serii i z moich planów, lista wyboru partii, znaczek „podpowiedź” przy niezapisanych. Zmiana zapisuje od razu i przelicza ludzika.

## Ludzik

- SVG rysowany w JS, dwa widoki obok siebie: przód (barki, klatka, biceps, przedramiona, brzuch, uda przód, łydki) i tył (barki, plecy, triceps, przedramiona, pośladki i uda tył, łydki). Głowa, dłonie i stopy jako szare tło sylwetki.
- Każda partia to kształt (`ellipse` / `path`) z `data-partia`. Bez rangi: kolor kafelków (`var(--wyg-kafelki)`), cieńszy. Z rangą: kolor rangi i skala `1 + 0,07 × poziom` wokół środka kształtu („mięśnie rosną”).
- Klik albo Enter na partii podświetla jej wiersz na liście i przewija do niego; najechanie pokazuje dymek (`<title>`) „Klatka · Silny”.
- Pod ludzikiem legenda 5 rang z kolorami.
- Na szerokim ekranie ludzik z lewej, lista z prawej; na wąskim jedno pod drugim.

## Ustawienia admina

- Druga część podstrony Użytkownicy → Rangi: „Rangi treningowe”. Pola: nazwa i kolor każdej z 5 rang, 5 progów progresu (%), 10 wierszy po 5 progów kg.
- Walidacja: nazwa 1–20 znaków, kolor `#RRGGBB`, progi rosnąco; progres ≥ 0 (pierwszy może być 0), kg > 0, ułamki z przecinkiem dozwolone. Zły = `.zly`, wspólny komunikat.
- Zapis tym samym przyciskiem Zapisz co rangi za sekcje: w `rangi_ustawienia.dane` pod kluczem `trening` (tylko różnice od domyślnych). `raPoprawUstawienia` przepuszcza klucz `trening` przez `tpPoprawUstawienia`, więc nieznane i złe wartości są pomijane. Przywróć domyślne i Odrzuć obejmują obie części.

## Dane i SQL

- Nowy plik `sql/trening_profil.sql`: tabela `cwiczenia_partie` (`user_id` default `auth.uid()`, `nazwa` text 1–100 znaków małymi literami, `partia` z listy 10 + `brak`, `updated_at`; PK `(user_id, nazwa)`). RLS: każdy tylko swoje (select, insert, update, delete), restrykcyjna `zablokowani_stop`. Wymaga `uzytkownicy.sql`.
- Zapis: `upsert` z `onConflict: 'user_id,nazwa'`, bez `user_id` z klienta.
- Serie: moje serie z datą treningu, pobierane porcjami po 1000 (`.range`), bo zwykłe zapytanie oddaje najwyżej 1000 wierszy.
- Ustawienia rang: `rangi_ustawienia.dane.trening` (bez zmian w SQL; mieści się w limicie 20 000 znaków).
- Bez `trening_profil.sql`: ludzik liczy się z samych podpowiedzi, listy wyboru działają w pamięci, komunikat mówi, co uruchomić.

## Pliki

- Nowe: `js/trprofil.js` (prefiks `tp`, ładowany zaraz po `trening.js`), `css/trprofil.css`, `sql/trening_profil.sql`.
- Zmieniane: `app.html` (podmenu, sekcja `#trProfil`, link CSS i skrypt), `js/trening.js` (`pokazTr`, `TR_GRUPY`/`TR_WIDOKI` z jednym widokiem dla Profilu, listy partii przy tworzeniu ćwiczenia), `js/rangi.js` (klucz `trening` w ustawieniach, wywołanie części treningowej formularza), dokumentacja (`CLAUDE.md`, `KONTEKST_PROJEKTU.md` 3.21, `README.md`).

## Zostawione wykonawcy

- Dokładne kształty SVG i lista fraz podpowiedzi (z zasadą „szczegółowe przed ogólnymi”).
- Wygląd w kolorach aplikacji (CSS dopisuje Claude, użytkownik może go zmieniać), lista klas do stylowania w podsumowaniu.
