# Rangi za sekcje: projekt

Data: 2026-12-23. Trzecia funkcja z zadania użytkownika „zenith update”.

## 1. Cel i powód

Tekst użytkownika: „rangi do każdej sekcji: dodatkowe role wyświetlane na profilach, możliwość ukrywania ról otrzymanych za korzystanie z danej sekcji”.

Rangi nagradzają korzystanie z aplikacji i są widoczne dla innych, tak jak profil z kafelkami statystyk. Opierają się na dwóch rzeczach zbudowanych wcześniej: czasie w sekcjach (`czas_sekcji`) i licznikach, które nie maleją (`liczniki` + `statystyki_uzytkownikow`).

- **Cele:** ranga w każdej sensownej sekcji, 5 poziomów, znaczek przy nazwie w profilu i na liście osób, panel postępu w Moim profilu, ukrywanie pojedynczych rang.
- **Poza zakresem:** rangi partii ciała w Treningu (osobny punkt „profil treningowy”), powiadomienia o awansie, ranking osób, edycja progów przez zwykłego użytkownika.
- **Czego nie wolno:** ranga nie może zdradzić liczby haseł (dziś widzi ją tylko właściciel), nie może pokazać ukrytej rangi innym osobom ani być liczona z danych, których inni nie mogą czytać.

## 2. Decyzje użytkownika

| Sprawa | Decyzja |
| --- | --- |
| Za co rośnie ranga | **b) czas albo aktywność, liczy się wyższy poziom** |
| Znaczki | **pigułki z nazwą** „Zadania · Mistrz” w kolorze sekcji, obok znaczka roli; na liście osób najwyżej 3 najwyższe + „+N” |
| Panel w profilu | **lista z paskami**: wiersz na sekcję, znaczek, pasek do następnego poziomu, czego brakuje, przełącznik „Pokazuj w profilu” |
| Ustawienia rang | **admin w Użytkownicy → Rangi** (nowa podstrona tylko dla admina): progi, nazwy poziomów, kolory sekcji, włączanie sekcji |

## 3. Podejście

Rozważane:
1. **Liczenie w przeglądarce z danych, które już są czytelne dla wszystkich** (statystyki, liczniki, czas), plus jedna funkcja SQL z sumami czasu wszystkich osób i jedna kolumna z ukrytymi rangami. Mało SQL, progi w jednym miejscu w JS. **Wybrane.**
2. Liczenie w SQL (funkcja zwraca gotowe poziomy). Progi w bazie, trudniej je zmieniać i testować na atrapie.
3. Zapisywanie zdobytych rang w tabeli wyzwalaczami. Rangi zostają na zawsze, ale dużo wyzwalaczy i problem z progami opartymi na czasie.

Ranga jest liczona na bieżąco, więc nie może spaść: czas tylko rośnie, a liczniki nie maleją.

## 4. Sekcje, poziomy i progi (domyślne, wybór Claude'a; admin zmienia je w Użytkownicy → Rangi)

Poziomy: 1 Nowicjusz, 2 Bywalec, 3 Znawca, 4 Mistrz, 5 Legenda. Poziom 0 = brak rangi (bez znaczka).

Próg czasu jest wspólny dla wszystkich sekcji: **1 h, 5 h, 20 h, 50 h, 150 h** czasu w danej sekcji.

| Sekcja | Aktywność (próg poziomów 1–5) | Źródło |
| --- | --- | --- |
| Zadania | zrobione zadania: 5, 25, 100, 300, 1000 | `zadania_zrobione` |
| Notatki | notatki: 3, 15, 50, 150, 500 | `notatki` |
| Kalendarz | wydarzenia: 3, 15, 50, 150, 500 | licznik `wydarzenia` |
| Trening | treningi: 1, 10, 50, 150, 400 | `treningi` |
| Nauka | powtórki fiszek: 50, 250, 1000, 3000, 10000 **albo** minuty nauki: 60, 300, 1200, 3000, 9000 | `powtorki`, `minuty_nauki` |
| Linki | linki: 5, 25, 75, 200, 500 | `linki` |
| Hasła | **tylko czas** (liczba haseł jest prywatna) | — |

Bez rang: Strona główna, Użytkownicy, Changelog, Admin, Resources. Kolor znaczka = kolor sekcji z `CZ_KOLORY`.

Poziom sekcji = najwyższy z poziomów wyliczonych z każdego źródła (czas i każda aktywność osobno).

## 5. Jak działa

- **Dane:**
  - Statystyki i liczniki: te same, które wczytuje już zakładka Użytkownicy (`statystyki_uzytkownikow` + `statystyki_archiwum`, połączone w `arPolaczStatystyki`). Licznik wydarzeń dochodzi do tego samego połączenia.
  - Czas: nowa funkcja SQL `rangi_czas()`, która zwraca `user_id, sekcja, sekundy` (suma z całej historii, wszyscy użytkownicy; `czas_sekcji` jest i tak czytelny dla wszystkich). W moim profilu doliczany jest jeszcze niewysłany czas z tej przeglądarki (`czLokalne`).
  - Ukryte rangi: nowa kolumna `profile_dodatki.rangi_ukryte text[]` (domyślnie `{}`, tylko nazwy sekcji z listy, maks. 12). Czytają wszyscy, zmienia właściciel (istniejące polityki `profile_dodatki`).
- **Znaczki** (`raZnaczki(u, { max })`): pigułki `span.raZnaczek` z `--ra-kolor`, tekst „Zadania · Mistrz”, w dymku (`title`) poziom i liczby. W wizytówce wszystkie widoczne, na liście osób 3 najwyższe (poziom malejąco, potem kolejność sekcji) i `span.raWiecej` „+N”. Ukryte rangi nie pojawiają się u innych. U mnie w wizytówce też nie (wizytówka pokazuje to, co widzą inni).
- **Panel „Rangi”** (`raPanel(u, moje)`) w Moim profilu, pod panelem czasu:
  - wiersz na każdą z 7 sekcji: nazwa, znaczek poziomu (albo „—”), pasek postępu do następnego poziomu (najbliższe ze źródeł), tekst „jeszcze 12 zadań albo 3 h” (dla Legendy „najwyższy poziom”);
  - przy zdobytej randze checkbox „Pokazuj w profilu”; zmiana od razu zapisuje `rangi_ukryte` (update, a gdy brak wiersza insert, jak w edycji profilu), przy błędzie checkbox wraca i pojawia się komunikat;
  - ukryta ranga jest w panelu przygaszona (`.raUkryta`).
  - W profilu innej osoby panel pokazuje tylko jej widoczne rangi z paskami, bez przełączników.
- **Brak SQL:** bez `rangi_czas()` rangi liczą się z samej aktywności (Hasła wtedy bez rangi), bez kolumny `rangi_ukryte` nic nie jest ukryte, a przełączniki mówią, co uruchomić.

## 5a. Ustawienia rang dla admina

- **Gdzie:** nowa podstrona `uzRangi` w Użytkownikach (`pokazUz('uzRangi')`), pozycja „Rangi” w podmenu Użytkownicy widoczna tylko dla admina (jak `#menuAdminLi`). Bez PIN-u konsoli, bo ustawienia rang nie dają dostępu do danych.
- **Co można zmienić:**
  - nazwy 5 poziomów (wspólne dla wszystkich sekcji, 1–20 znaków);
  - dla każdej z 7 sekcji: włączona / wyłączona (wyłączona nie daje rangi nikomu i znika z panelu), kolor pigułki (`<input type=color>` + pole `#RRGGBB`), progi każdego źródła aktywności (5 liczb całkowitych > 0, rosnących);
  - wspólne progi czasu w godzinach (5 liczb > 0, rosnących, mogą być ułamkowe, np. 0,5).
- **Formularz:** tabela sekcja × 5 poziomów, podgląd pigułek na żywo, **Przywróć domyślne** (wypełnia formularz domyślnymi, zapis dopiero po Zapisz), **Odrzuć**, **Zapisz** (z potwierdzeniem). Złe pole (puste, niemalejące, zły kolor) jest podświetlone (`.zly`); Zapisz wtedy pokazuje błąd i nic nie wysyła.
- **Zapis:** tabela `rangi_ustawienia` (jeden wiersz `id = 1`, `dane jsonb` tylko różnice od domyślnych, `zmienil`, `updated_at`). Czytają wszyscy zalogowani, zmienia tylko admin (`czy_admin()`), restrykcyjna `zablokowani_stop`. JS łączy domyślne z bazą (`raUstawienia`), nieznane klucze i złe wartości pomija. Po zapisie rangi na stronie od razu się przeliczają; inni zobaczą zmiany po ponownym wczytaniu Użytkowników.
- **Bez tabeli:** rangi działają na domyślnych, a podstrona mówi, co uruchomić.
- **Kolory:** kolor sekcji dotyczy rang (pigułki i paski panelu rang); panel czasu w sekcjach zostaje przy swoich kolorach. Poziomy nie mają osobnych kolorów (wybór Claude'a, do potwierdzenia).

## 6. Pliki

- `app.html`: podstrona `#uzRangi` i pozycja podmenu `[data-pod="uzRangi"]` (ukryta dla nie-adminów).
- `sql/rangi.sql`: tabela `rangi_ustawienia`, kolumna `profile_dodatki.rangi_ukryte` z `check`, funkcja `rangi_czas()` (security definer, tylko `authenticated`, zablokowany dostaje pusty wynik). Wymaga `uzytkownicy.sql` i `czas.sql`.
- `js/rangi.js` (po `archiwum.js`): `RA_POZIOMY`, `RA_SEKCJE`, wczytanie czasu i ukrytych, `raPoziom`, `raRangi(u)`, `raZnaczki`, `raPanel`, zapis ukrycia.
- `css/rangi.css`: mechanika, potem wygląd w kolorach aplikacji.
- `js/uzytkownicy.js`: wywołania w `wczytajUzytkownikow`, `zbudujWizytowke`, `rysujListeUzytkownikow`, `rysujMojProfil`, `rysujOsobe`; `js/archiwum.js`: licznik wydarzeń w połączeniu statystyk.
- `app.html`: link CSS i skrypt.
- Dokumentacja: CLAUDE.md, KONTEKST (nowa 3.20), README.

## 7. Testy (atrapa)

Poziomy z czasu i aktywności (granice progów, wyższy wygrywa, Nauka z dwóch źródeł, Hasła tylko z czasu), znaczki w wizytówce i na liście (+N, kolejność), ukrywanie (zapis, wycofanie przy błędzie, ukryta niewidoczna u innych, przygaszona u mnie), panel postępu (teksty „jeszcze…”, Legenda), profil innej osoby bez przełączników, ustawienia admina (podstrona i menu tylko dla admina, walidacja, zapis samych różnic, Przywróć domyślne, wyłączona sekcja, zmieniona nazwa poziomu i kolor w znaczkach), brak SQL, niewysłany czas doliczony u mnie, regresje Użytkowników, czasu i archiwum.

## 8. Zostawione wykonawcy

Dokładne teksty dymków, odmiana liczebników (`nOdmiana`-podobny pomocnik w `rangi.js`), kolejność wierszy panelu (kolejność sekcji z menu).
