# Zenith

Osobista aplikacja webowa „wszystko w jednym": **strona główna** z planem dnia, **kalendarz**, **zadania**, **notatki**, **trening** (plany, wyniki, statystyki progresu), **nauka**, **linki**, **użytkownicy** (profile, statystyki, udostępnianie) i **sejf na hasła**. Napisana w czystym HTML, CSS i JavaScript, bez frameworków i bez kroku budowania. Dane trzyma w Supabase, a stronę można hostować za darmo na GitHub Pages.

## Funkcje

### Logowanie
- osobna strona logowania (`index.html`), konto zakładane z nazwą użytkownika i hasłem (Supabase Auth),
- aplikacja (`app.html`) jest dostępna tylko po zalogowaniu.

### Strona główna
- otwiera się zawsze po zalogowaniu: powitanie z zegarem i datą, zadania na dziś (z odhaczaniem, po terminie i wkrótce), **najbliższe wydarzenia z kalendarza** (zakres: dziś, tydzień, 2 tygodnie albo miesiąc, z przyciskiem + Wydarzenie) oraz trening (kontynuacja dzisiejszego albo start z planu),
- **wyszukiwarka** po zadaniach, notatkach, linkach i ściągach (skrót `/`),
- **szybkie dodawanie** zadania, notatki i linku w okienku,
- cztery widoki do wyboru przyciskiem **Widok ▾**: plan dnia (domyślny), kafelki, panel z liczbami, minimalny,
- **Dostosuj**: kolejność bloków i ukrywanie niepotrzebnych (zapamiętane w przeglądarce).

### Kalendarz
- wydarzenia z datą i godzinami (albo na cały dzień), miejscem, kategorią i kolorem (8 gotowych albo własny z koła barw), powtarzaniem (co dzień, tydzień, miesiąc, rok) i przypomnieniem na stronie,
- **wspólne wydarzenia**: dodajesz osoby po nazwie i nadajesz im prawa (edycja, zapraszanie innych); usunąć wydarzenie może tylko właściciel, a pozostali mogą poprosić o usunięcie, które właściciel zatwierdza albo odrzuca,
- w kalendarzu widać też terminy zadań,
- **zadania przypięte do wydarzenia**: w okienku wydarzenia checklista zadań (odhaczanie, otwieranie, odpinanie), przypinanie istniejących zadań z wyszukiwarki albo dodanie nowego z terminem w dniu wydarzenia, opcjonalnie z dodaniem osób z wydarzenia do zadania; przy wydarzeniu licznik „☑ 1/3”, a w szczegółach zadania link do wydarzenia (SQL: `sql/kalendarz/kalendarz_zadania.sql`),
- cztery widoki przyciskiem **Widok ▾**: miesiąc (domyślny), tydzień z godzinami, lista, miesiąc + lista; filtr po kategoriach.

### Zadania
- zadania z terminem i opisem, oznaczanie jako zrobione,
- **6 wyglądów listy** (przycisk Widok ▾): lista, karty z postępem podzadań, kanban (Do zrobienia / Zrobione), tabela z sortowaniem, grupy po terminie (po terminie, dziś, ten tydzień, później, bez terminu, zrobione), grupy po kategoriach (zwijane),
- **kategorie** (tagi, kilka na zadanie, np. `praca, dom`): pole w formularzu i edycji z listą podpowiedzi istniejących kategorii, przyciski filtra nad listą z licznikami i „Bez kategorii”, klik w tag przy zadaniu filtruje listę (SQL: `sql/sekcje/zadania.sql`),
- **3 układy strony** (przycisk Układ ▾): lista i otwarte zadanie obok siebie (domyślny), formularz dodawania w okienku, formularz na górze,
- **eksport do pliku Markdown (.md)**: przycisk ⬇ Eksport (wybrane, niezrobione albo wszystkie zadania, z opisami, podzadaniami, komentarzami i osobami do wyboru, z podglądem) i ⬇ Eksportuj to zadanie w szczegółach; plik można pobrać albo skopiować,
- podzadania z własnymi opisami (z linkami) i paskiem postępu,
- komentarze jako dymki czatu: Twoje po prawej, cudze po lewej z avatarem, nazwą i znaczkiem admin/właściciel; kliknięcie avatara pokazuje go w powiększeniu, kliknięcie nazwy otwiera profil tej osoby,
- **pliki i zdjęcia** w opisie zadania i w komentarzach (patrz „Załączniki”),
- dodawanie innych użytkowników do zadania (wspólna praca),
- edycja i usuwanie zadania dla jego właściciela: przycisk ✎ Edytuj w prawym dolnym rogu górnego pola zamienia podgląd w formularz (Enter w tytule albo Ctrl+Enter w opisie zapisuje, Esc anuluje).

### Notatki
- notatki z tytułem i treścią, z zachowaniem nowych linii,
- lista od najnowszej, usuwanie notatek.

### Gwiazdki
- zadania, linki, hasła i notatki oznaczasz przyciskiem „Oznacz gwiazdką” (w szczegółach zadania, w okienku linku i hasła, przy notatce); oznaczone mają ★ po prawej,
- gwiazdkę można dać już przy tworzeniu: przycisk ★ obok pola tytułu w formularzu nowego zadania, notatki, linku i hasła (szary = bez gwiazdki, w kolorze akcentu = z gwiazdką),
- w każdej z tych sekcji filtr „★ Z gwiazdką”, a na stronie głównej blok „★ Z gwiazdką” ze wszystkim, co oznaczone,
- każdy ma własne gwiazdki (też przy wspólnych zadaniach).

### Czas w sekcjach
- aplikacja sama liczy, ile czasu spędzasz w każdej sekcji; nie liczy, gdy karta jest w tle, a po 5 minutach bez ruchu myszy, klawiatury i dotyku uznaje Cię za nieobecnego i tego czasu nie zapisuje,
- w profilu (Twoim i innych osób) panel „Czas w sekcjach” z okresami Dziś / Tydzień / Miesiąc / Całość i czterema układami do wyboru (Układ ▾): paski, kafelek z wykresem 14 dni, tabela, pierścień.

### Rangi
- w każdej sekcji (Zadania, Notatki, Kalendarz, Trening, Nauka, Linki, Hasła) zdobywasz rangę: Nowicjusz, Bywalec, Znawca, Mistrz, Legenda; liczy się czas spędzony w sekcji albo aktywność (np. zrobione zadania, treningi, powtórki), co da wyższy poziom,
- rangi widać jako kolorowe znaczki przy nazwie w profilu i na liście użytkowników,
- w Moim profilu panel „Rangi” pokazuje postęp do następnego poziomu (np. „jeszcze 12 zadań albo 3 h”) i pozwala ukryć każdą rangę,
- administrator ustawia progi, nazwy poziomów, kolory i włączone sekcje w Użytkownicy → Rangi.

### Trening → Profil
- ludzik z przodu i z tyłu z 10 partiami ciała; partia z rangą jest w kolorze rangi i większa (mięśnie rosną razem z rangą),
- rangi: Początkujący, Amator, Zaawansowany, Silny, Elita; liczy się ze wszystkich ćwiczeń partii: średnie najlepsze szacowane maksimum i średni progres od pierwszego treningu muszą naraz przekroczyć próg,
- lista partii obok ludzika: ranga, średnie wartości, każde ćwiczenie partii i ile brakuje do następnej rangi,
- przy tworzeniu ćwiczenia (w planie i w treningu) aplikacja podpowiada partię z nazwy; można ją zmienić, a w Profilu poprawić na liście „Ćwiczenia i partie”,
- nazwy, kolory i progi rang treningowych ustawia administrator w Użytkownicy → Rangi; profil widzisz tylko Ty.

### Kalorie
- dziennik jedzenia w 6 posiłkach (śniadanie, II śniadanie, obiad, podwieczorek, kolacja, przekąski); na dole ekranu, przyklejony przy przewijaniu, pasek z kaloriami i makro (białko, tłuszcze, węglowodany) względem celu,
- dodawanie: wpisujesz nazwę i wybierasz produkt z moich produktów, ostatnio używanych, wbudowanej bazy (wartości przybliżone) albo Open Food Facts (też po kodzie kreskowym i skanerem w telefonie); przed dodaniem widzisz i możesz zmienić kalorie i makro na 100 g,
- Cel i masa: zapotrzebowanie wyliczane krok po kroku ze wzoru Mifflin-St Jeor, aktywności i tempa chudnięcia/tycia (albo własny cel), dziennik masy z wykresem,
- Moje produkty: lista z edycją i usuwaniem; dziennik i masa są prywatne, a czas w Kalorie domyślnie widzisz tylko Ty (można go pokazać innym w panelu czasu).

### Cykl
Sekcja **na próbę** („Cykl”), widoczna w menu tylko dla wybranych: włączasz ją przełącznikiem „Sekcja Cykl” w Moim profilu albo pojawia się sama, gdy ktoś udostępni Ci swój cykl (wtedy tylko podgląd).
- dziennik cyklu: początek i koniec okresu, intensywność, plamienia, środki higieniczne, objawy i nastrój (plus własne objawy), śluz, temperatura, testy, życie intymne i leki, notatka; wszystko, co chcesz widzieć, włączasz w Ustawieniach (też każdą podstronę poza Ustawieniami),
- 4 tryby: zwykłe śledzenie, staranie się o dziecko, ciąża, po porodzie / perimenopauza; przewidywany okres jako przedział, owulacja, okno płodne i fazy z informacją o niepewności („Przewidywanie, nie metoda antykoncepcji”),
- jeden kalendarz z okresem, przewidywaniami, owulacją i serduszkami naraz oraz 4 układy ekranu Dziś (pierścień cyklu, kalendarz z panelem dnia, kafelki, pasek dni),
- Statystyki: długość cykli i okresów, wykres temperatury, objawy na tle faz i **raport dla lekarza** do wydruku; przypomnienia (okres, spóźnienie, tabletka, wpis, temperatura), kreator pierwszego wejścia, przeszłe okresy i import z pliku,
- podgląd dla jednego wybranego partnera: faza i dzień cyklu, przewidywany okres, dzisiejszy nastrój i objawy (tylko to, co partnerka udostępni), wspólne serduszka (partner widzi je od dnia, w którym został wybrany) oraz wskazówki, co może zrobić (z faz, objawów i słów z notatki); gdy wskazówka się zmieni, partner dostaje powiadomienie. Notatka nigdy nie opuszcza dziennika partnerki, ciąża i tryb trafiają do podglądu tylko razem z fazą, a wyłączenie sekcji kończy udostępnianie; wpisy chroni tylko RLS (administrator bazy w konsoli technicznie je widzi); czas w sekcji widzi tylko właściciel.

### Archiwum
- usunięte zadania, notatki, linki, hasła, talie, ściągi, sesje nauki, przedmioty i wydarzenia nie znikają od razu, tylko trafiają do archiwum; zrobione zadanie możesz zarchiwizować przyciskiem 🗄 Archiwizuj,
- przycisk 🗄 Archiwum (N) w pasku każdej z tych sekcji pokazuje archiwum z przyciskami Przywróć i Usuń na zawsze,
- po 30 dniach archiwum usuwa się na stałe (zmienisz to w Moim profilu: 7, 14, 30, 60, 90 dni albo nigdy), ale liczniki w profilu nie maleją, a kafelek Archiwum pokazuje, ile czego było.

### Załączniki (zadania, komentarze, notatki)
- piszesz tekst i w dowolnym miejscu wrzucasz plik albo zdjęcie: przeciągnij je do pola, wklej (Ctrl+V) albo kliknij 📎 Dodaj plik,
- plik widać jako `nazwa.rozszerzenie` z rozmiarem, kliknięcie otwiera go w nowej karcie,
- zdjęcia wyświetlają się od razu; w edytorze zmienisz ich rozmiar uchwytami po bokach (jak w Jirze), dwuklik przywraca oryginalny rozmiar, a kliknięcie zdjęcia w treści pokazuje je na całym ekranie,
- pliki trafiają do prywatnego Supabase Storage (oryginały, do 50 MB na plik); widzi je tylko ten, kto ma dostęp do zadania albo notatki,
- usunięcie zadania, komentarza albo notatki usuwa też jej pliki.
- **linki**: przycisk 🔗 Link wstawia klikalny link (nazwa ↗) wybrany z Twoich Linków (z wyszukiwarką) albo nowy, który od razu możesz też zapisać w sekcji Linki; zaznaczony tekst staje się nazwą linku. Kliknięcie linku w treści otwiera stronę w nowej karcie, klikalne są też wklejone adresy https://…; w eksporcie .md linki zostają działające.
- link możesz też po prostu **wpisać**: `[nazwa][adres]` albo `[nazwa](adres)` (adres może być bez https://) zamienia się od razu w klikalny link; działa w opisie zadania, komentarzach, notatkach i w opisie podzadania (podzadania mają tylko linki, bez plików).

### Trening
- **Plany treningowe**: tworzysz plan, nadajesz mu nazwę i dodajesz ćwiczenia (nazwa + liczba serii). Plany i ćwiczenia edytujesz w miejscu.
- **Treningi**: start z planu albo wolny trening. Każde ćwiczenie ma własny blok i przycisk zapisu, więc zapisujesz je pojedynczo. Do rozpoczętego treningu można wrócić i poprawić wyniki (ciężar × powtórzenia). Historia pokazuje każde ćwiczenie jeden raz, z seriami w jednej linii.
- **Widoki i układy**: przycisk **Widok ▾** zmienia wygląd bieżącej podstrony (plany: lista, karty, tabela, szczegóły obok, kompakt; otwarty trening: lista, tryb skupienia, tabela serii; historia: lista, oś czasu, kalendarz; statystyki: wykresy, kafelki z liczbami, rekordy, siatka wykresów; osiągi: lista albo karty z filtrem „Tylko moje”), a **Układ ▾** układ całej sekcji: dwie kolumny (domyślny), formularz w okienku, klasyczny albo pulpit treningu. Wybór jest zapamiętany w przeglądarce.
- **Statystyki**: wykres progresu wybranego ćwiczenia oraz wykres procentowego progresu wszystkich ćwiczeń. Progres liczony jest z szacowanego maksimum na 1 powtórzenie (wzór Epleya: `kg × (1 + powtórzenia / 30)`).
- **Nowe osiągi**: lista nowych rekordów siłowych użytkowników. Udział jest dobrowolny: domyślnie nic nie jest publikowane, a przyciski zgody i rezygnacji pozwalają w każdej chwili włączyć lub wyłączyć wyświetlanie swoich osiągów (rezygnacja usuwa też już opublikowane wpisy).

### Nauka
- **Talie i fiszki**: przód i tył, import wielu fiszek naraz (wklejka `przód ; tył`, z Excela albo CSV), eksport do CSV.
- **Powtórka**: powtórki rozłożone w czasie (algorytm SM-2, jak w Anki). Po odpowiedzi oceniasz się (Nie wiem / Trudne / Dobrze / Łatwe), a aplikacja wylicza, kiedy pokazać kartę znowu. Tryby: odwracanie karty, wpisywanie odpowiedzi i quiz z 4 odpowiedziami. Skróty klawiszowe.
- **Ściągi**: notatki do szybkiej powtórki z prostym formatowaniem (sekcje, listy, `pojęcie :: definicja`, tabele, wzory, symbole), wyszukiwarka, tagi, przypinanie, tryb zasłony (definicje zakryte do kliknięcia), pełny ekran, druk w 3 kolumnach i zamiana ściągi na fiszki.
- **Sesje nauki**: stoper albo Pomodoro (25 + 5 min) i ręczne dopisywanie czasu.
- **Statystyki**: czas i powtórki w tygodniu względem własnych celów, seria dni nauki, wykresy czasu, podziału na przedmioty i skuteczności fiszek.
- **Przedmioty i egzaminy**: tematy do odhaczenia z paskiem postępu, linki do materiałów, przypięte ściągi, terminy egzaminów z odliczaniem.

### Linki
- podstrony Dodaj link i Lista linków: adres, opcjonalna nazwa, ikonka z pliku (skalowana do 64 px), kategorie-tagi, opis,
- lista jako siatka ikon z panelem kategorii (tabelka z ramek) i wyszukiwarką; kopiowanie, edycja i usuwanie w okienku.

### Użytkownicy
- **Mój profil**: avatar z pliku, opis i kafelki statystyk korzystania z aplikacji (aktywność, zadania i notatki, trening, nauka i linki),
- **Wszyscy użytkownicy**: lista z wyszukiwarką i profil każdej osoby (statystyki widzą wszyscy zalogowani),
- zaproszenie osoby do swojego zadania i **udostępnianie** linków, notatek, ściąg, talii fiszek i planów z prawem „tylko odczyt” albo „odczyt i edycja”; zakładka **Udostępnione** (podgląd, edycja, kopia do siebie),
- **role**: administrator nadaje role, blokuje konta, usuwa profile i jako jedyny widzi zakładkę Resources.
- **Wygląd**: własne motywy kolorów aplikacji w 5 grupach (tło, czcionki, obramowania i linie, kafelki i przyciski, podświetlenia), kilka własnych z przełączaniem, 6 gotowych (Domyślny, Jasny, Morski, Zielony terminal, Bursztyn, Wysoki kontrast), grafika tła z pliku albo linku (dopasowanie, położenie, przyciemnienie, rozmycie, nieruchoma przy przewijaniu, kafelki pełne, przezroczyste albo szklane), podgląd na żywo, eksport i import; motywy widać w profilach, więc można przymierzyć i skopiować czyjś motyw (SQL: `sql/uzytkownicy/motywy.sql`).

### Admin
- tylko dla administratora: **terminal SQL** i pod nim **edytor tabel** (podgląd, edycja komórek, dodawanie i usuwanie wierszy),
- przy każdym wejściu konsola prosi o jeden z dwóch PIN-ów (zapisanych w bazie jako bcrypt); sesja wygasa po 15 min bez zapytań, 5 błędnych PIN-ów blokuje konsolę na 15 min,
- domyślnie tryb tylko do odczytu, w trybie zapisu każda zmiana wymaga potwierdzenia, wszystkie zapytania trafiają do dziennika,
- polecenia konsoli w 4 kategoriach (`/?` pokazuje kategorie, `/? 1` albo `/? baza` ich polecenia, w tabelkach ASCII): rozmiar tabel, polityki RLS, indeksy, funkcje, lista użytkowników, blokada i role kont, sesje konsoli, plan zapytania (`/explain`), eksport wyniku do CSV/JSON, historia poleceń (`!n`), pomiar czasu , `/color` do zmiany kolorów terminala jak w cmd Windowsa i `/matrix`; każde polecenie działa po polsku i po angielsku (np. `/rozmiar` = `/size`, `/uzytkownicy` = `/users`).

### Changelog
- historia zmian aplikacji: wpisy administratora (wersja, typ: nowość, poprawka, zmiana, tytuł, treść) oraz commity i wydania (Releases) z GitHuba, pobierane z publicznego API najwyżej co 10 minut,
- trzy widoki do wyboru przyciskiem **Widok ▾**: oś czasu (z filtrem Wszystko / Wpisy / GitHub), dwie kolumny, zakładki Nowości / Commity,
- administrator dodaje wpisy przyciskiem **+ Nowy wpis** (okienko), może je też edytować i usuwać.

### Hasła (sejf)
- hasła są **szyfrowane w przeglądarce** (AES-GCM, klucz z hasła głównego przez PBKDF2, 200 000 iteracji) zanim trafią do bazy,
- hasło główne sejfu nigdy nie jest wysyłane ani zapisywane. Serwer widzi tylko szyfrogram,
- każdy wpis to zwinięta karta: po kliknięciu pokazuje login, hasło oraz przyciski kopiowania, edycji i usuwania,
- **kategorie** (tagi, kilka na wpis, np. `bank, praca`): filtr w tabelce z ramek jak w Linkach, z licznikami i pozycją „Bez kategorii”; kategorie są zapisane jawnie (jak nazwa serwisu), login i hasło dalej szyfrowane (SQL: `sql/sekcje/hasla.sql`),
- wyszukiwarka po nazwie serwisu i kategoriach,
- **Widok ▾** z pięcioma widokami: lista (domyślny), grupy po kategoriach, kafelki, kompakt (kopiowanie jednym kliknięciem), tabela z sortowaniem; okienko ⋮ ze szczegółami i edycją wpisu,
- sejf można w każdej chwili zablokować.

> **Uwaga:** hasła głównego nie da się odzyskać. Jeśli je zgubisz, zaszyfrowanych wpisów nie da się odczytać.

### Interfejs
- boczne menu wysuwane z lewej strony, z sekcjami Strona główna, Kalendarz, Zadania, Notatki, Trening, Nauka, Linki, Użytkownicy, Hasła, Admin, Changelog i Resources,
- „Trening" rozwija w menu cztery opcje: Plany, Treningi, Statystyki, Nowe osiągi,
- „Nauka" rozwija sześć opcji: Talie i fiszki, Powtórka, Ściągi, Sesje nauki, Statystyki, Przedmioty i egzaminy,
- wybrane widoki i układy sekcji (Widok ▾, Układ ▾, Dostosuj na stronie głównej) zapisują się na koncie, więc są takie same na każdym urządzeniu i nie giną po wyczyszczeniu danych przeglądarki (SQL: `sql/uzytkownicy/ustawienia.sql`).
- pola kategorii (Zadania, Linki, Hasła, Kalendarz) pokazują pod sobą listę istniejących kategorii: pisanie ją zawęża, strzałki + Enter albo klik dopisują kategorię, nową wpisuje się normalnie.

### Resources
- paski zużycia bazy: rozmiar bazy (względem limitu planu Free) i liczba połączeń, odświeżane co 30 s, gdy zakładka jest otwarta,
- CPU i RAM wymagają opcjonalnej Supabase Edge Function `db-resources` (bez niej widać „n/d”),
- grupa **GitHub Pages**: rozmiar repozytorium względem limitu 1 GB, wdrożenia w ostatniej godzinie (limit 10), zużycie limitu zapytań do API GitHuba i stan ostatniego wdrożenia. Dane z publicznego API (bez klucza), odświeżane co 10 minut. Repozytorium jest odczytywane z adresu strony `*.github.io`, a przy własnej domenie wpisz je w stałej `GITHUB` w `js/zasoby.js`.
- **lampka zmian** (tylko admin): czerwona kropka obok nazwy w prawym górnym rogu mruga, gdy pliki strony różnią się od plików na GitHubie (np. praca lokalna przed commitem); po najechaniu pokazuje listę plików, po commicie znika.

## Technologie

| Obszar | Rozwiązanie |
| --- | --- |
| Frontend | HTML, CSS, czysty JavaScript (bez frameworków) |
| Baza danych i logowanie | [Supabase](https://supabase.com) (PostgreSQL + Auth + Row Level Security) |
| Wykresy | [Chart.js](https://www.chartjs.org) 4 |
| Szyfrowanie haseł | Web Crypto API (AES-GCM, PBKDF2) |
| Hosting | GitHub Pages |

## Struktura projektu

```
zenith-app/
├── README.md
├── .claude/              # dokumentacja dla Claude Code (CLAUDE.md, KONTEKST_PROJEKTU.md)
├── sql/                  # pliki SQL w podfolderach według sekcji
│   ├── uzytkownicy/      # uzytkownicy.sql (role, blokada, udostępnienia, statystyki), admin.sql (konsola Admin),
│   │                     # ustawienia.sql (widoki na koncie), motywy.sql (Wygląd), czas.sql (czas w sekcjach), rangi.sql (rangi)
│   ├── dodatki/          # archiwum.sql (archiwum i liczniki), gwiazdki.sql, zalaczniki.sql (pliki + kubełek Storage), changelog.sql
│   ├── sekcje/           # zadania.sql (kategorie zadań), hasla.sql (kategorie w sejfie), linki.sql (Linki)
│   ├── trening/          # schema.sql (trening, osiągi, database_resources()), trening_profil.sql (partie ćwiczeń)
│   ├── nauka/            # nauka.sql (moduł Nauka)
│   ├── kalendarz/        # kalendarz.sql (wydarzenia i osoby), kalendarz_zadania.sql (zadania przypięte do wydarzeń)
│   ├── kalorie/          # kalorie.sql (tracker kalorii)
│   └── cykl/             # cykl.sql (sekcja Cykl: dziennik, podgląd dla partnera)
├── index.html            # strona logowania
├── app.html              # aplikacja (dostępna po zalogowaniu)
├── css/
│   ├── style.css         # wygląd ogólny aplikacji
│   ├── login.css         # wygląd strony logowania
│   ├── menu.css          # menu boczne wysuwane z lewej
│   ├── zadania.css       # sekcja Zadania
│   ├── notatki.css       # sekcja Notatki
│   ├── trening.css       # sekcja Trening
│   ├── nauka.css         # sekcja Nauka (układ, zasłona, pełny ekran, druk)
│   ├── linki.css         # sekcja Linki
│   ├── uzytkownicy.css   # sekcja Użytkownicy
│   ├── admin.css         # sekcja Admin (terminal, edytor tabel)
│   ├── changelog.css     # sekcja Changelog
│   ├── glowna.css        # strona główna
│   ├── kalendarz.css     # kalendarz
│   ├── zalaczniki.css    # edytor z plikami i zdjęciami, podgląd zdjęcia
│   ├── kategorie.css     # lista podpowiedzi kategorii
│   ├── wyglad.css        # edytor motywów kolorów
│   ├── gwiazdki.css      # ★ przy oznaczonych i filtr „Z gwiazdką”
│   ├── czas.css          # panel „Czas w sekcjach” w profilu
│   ├── archiwum.css      # widok archiwum w sekcjach i ustawienie w profilu
│   ├── rangi.css         # znaczki rang, panel w profilu, ustawienia admina
│   ├── trprofil.css      # Trening → Profil: ludzik, lista partii, rangi treningowe
│   ├── kalorie.css       # Kalorie: dziennik, pasek podsumowania, okienko, cel i masa
│   ├── cykl.css          # Cykl: kalendarz, układy Dziś, podgląd, raport do druku
│   ├── hasla.css         # sekcja Hasła
│   └── zasoby.css        # paski w zakładce Resources
├── img/
│   └── paper.png         # grafika tła
├── supabase/functions/db-resources/index.ts   # opcjonalna Edge Function (CPU i RAM w Resources)
└── js/
    ├── baza.js           # połączenie z Supabase (URL i klucz publiczny), funkcje wspólne
    ├── ustawienia.js     # zapis widoków i układów sekcji na koncie (tabela ustawienia)
    ├── wyglad.js         # motywy kolorów: zamiana kolorów CSS na zmienne, edytor, przymierzanie
    ├── kategorie.js      # lista podpowiedzi istniejących kategorii pod polami kategorii
    ├── gwiazdki.js       # gwiazdki: oznaczanie, ★, filtr, blok na stronie głównej
    ├── czas.js           # czas w sekcjach: licznik bez AFK i panel w profilu
    ├── archiwum.js       # archiwum: przenoszenie, widok w sekcjach, sprzątanie, liczniki w profilach
    ├── rangi.js          # rangi za sekcje: liczenie, znaczki, panel, ustawienia admina
    ├── trprofil.js       # Trening → Profil: ludzik, rangi treningowe, partie ćwiczeń
    ├── kalorie-produkty.js # Kalorie: wbudowana baza 160 produktów
    ├── kalorie.js        # Kalorie: dziennik, wyszukiwarka i Open Food Facts, cel i masa, moje produkty
    ├── cykl-wskazowki.js # Cykl: listy objawów, nastrojów i wskazówek dla partnera
    ├── cykl.js           # Cykl: przewidywania, wpisy dni, kalendarz, statystyki, raport, podgląd partnera
    ├── zalaczniki.js     # pliki i zdjęcia w zadaniach, komentarzach i notatkach (Supabase Storage)
    ├── auth.js           # logowanie i rejestracja
    ├── app.js            # sprawdzenie sesji, wylogowanie, przełączanie sekcji (pokaz)
    ├── menu.js           # menu boczne
    ├── zadania.js        # zadania, podzadania, komentarze, użytkownicy w zadaniu
    ├── notatki.js        # notatki
    ├── trening.js        # plany, treningi, statystyki, osiągi
    ├── nauka.js          # Nauka: wspólne funkcje, przedmioty, egzaminy, cele, statystyki
    ├── fiszki.js         # Nauka: talie, fiszki, powtórka i quiz
    ├── sciagi.js         # Nauka: ściągi
    ├── sesje.js          # Nauka: stoper, Pomodoro, sesje
    ├── linki.js          # Linki
    ├── uzytkownicy.js    # profile, lista użytkowników, udostępnianie, role
    ├── admin.js          # konsola Admin: terminal SQL, PIN, edytor tabel
    ├── changelog.js      # Changelog: wpisy administratora, commity i wydania z GitHuba
    ├── glowna.js         # strona główna: plan dnia, wyszukiwarka, szybkie dodawanie
    ├── kalendarz.js      # kalendarz: widoki, wydarzenia, osoby, przypomnienia
    ├── hasla.js          # sejf: szyfrowanie, kategorie i widoki haseł
    └── zasoby.js         # zakładka Resources (baza danych i GitHub Pages)
```

Kolejność skryptów w `app.html` ma znaczenie: najpierw biblioteki (Supabase, Chart.js), potem `baza.js` i `zalaczniki.js`, moduły sekcji, `zasoby.js`, `changelog.js`, `glowna.js` i `kalendarz.js` przed `menu.js`, a na końcu `app.js`.

## Uruchomienie

1. **Utwórz projekt w Supabase** (darmowy plan wystarczy).
2. **Utwórz tabele** w SQL Editor (patrz sekcja „Baza danych"): wklej i uruchom po kolei pliki z folderu `sql/`: `trening/schema.sql` (trening, osiągi), `nauka/nauka.sql` (Nauka), `sekcje/linki.sql` (Linki) , `uzytkownicy/uzytkownicy.sql` (Użytkownicy; potem odkomentuj i uruchom jego ostatni fragment ze swoją nazwą, żeby zostać administratorem) `uzytkownicy/admin.sql` (konsola Admin; PIN-y ustawisz przy pierwszym wejściu do sekcji) `dodatki/changelog.sql` (Changelog), `kalendarz/kalendarz.sql` (Kalendarz), `kalendarz/kalendarz_zadania.sql` (zadania przypięte do wydarzeń; po `kalendarz/kalendarz.sql`) `dodatki/zalaczniki.sql` (pliki i zdjęcia; tworzy też prywatny kubełek Storage) `sekcje/hasla.sql` (kategorie w sejfie; wymaga istniejącej tabeli `passwords`), `sekcje/zadania.sql` (kategorie zadań; wymaga istniejącej tabeli `tasks`), `uzytkownicy/ustawienia.sql` (widoki i układy sekcji na koncie) i `uzytkownicy/motywy.sql` (własne motywy kolorów), `dodatki/gwiazdki.sql` (gwiazdki), `uzytkownicy/czas.sql` (czas w sekcjach), `dodatki/archiwum.sql` (archiwum; po tabelach Nauki, Linków, Kalendarza, Użytkowników i Ustawień), `uzytkownicy/rangi.sql` (rangi; po `uzytkownicy/uzytkownicy.sql` i `uzytkownicy/czas.sql`), `trening/trening_profil.sql` (partie ćwiczeń w Trening → Profil; po `uzytkownicy/uzytkownicy.sql`), `kalorie/kalorie.sql` (Kalorie; po `uzytkownicy/uzytkownicy.sql`, a potem uruchom jeszcze raz `uzytkownicy/czas.sql` i `uzytkownicy/rangi.sql`), `cykl/cykl.sql` (sekcja Cykl; po `uzytkownicy/uzytkownicy.sql`, a potem znów uruchom `uzytkownicy/czas.sql` i `uzytkownicy/rangi.sql`, żeby czas w Cyklu widział tylko właściciel). Skrypty same włączają Row Level Security; dla pozostałych tabel włącz je ręcznie.
3. **Wyłącz potwierdzanie e-maili**: *Authentication → Sign In / Providers → Email → Confirm email* (logowanie używa nazwy użytkownika zamiast prawdziwego adresu).
4. **Wpisz dane projektu** w `js/baza.js`: adres projektu (Project URL) i klucz publiczny (`anon` / publishable key).
5. **Otwórz `index.html`** (strona logowania) lokalnie (najlepiej przez prosty serwer, np. rozszerzenie Live Server w VS Code albo `python -m http.server`). Szyfrowanie haseł wymaga bezpiecznego kontekstu, więc działa na `localhost` i na HTTPS, ale nie z adresu `file://` w niektórych przeglądarkach.
6. **Wdróż na GitHub Pages**: *Settings → Pages → Deploy from a branch → `main` / root*. Strona będzie dostępna pod adresem `https://<użytkownik>.github.io/<repozytorium>/`.

## Baza danych

Aplikacja korzysta z tabel (wszystkie z włączonym RLS, każdy użytkownik widzi tylko swoje dane):

| Tabela | Zawartość |
| --- | --- |
| `tasks`, `subtasks`, `task_comments`, `task_members` | zadania, podzadania, komentarze i użytkownicy przypisani do zadań (`tasks.kategorie`: tagi zadania, kolumna z `sql/sekcje/zadania.sql`) (widoczne dla właściciela i członków) |
| `profiles` | nazwy użytkowników (do wyszukiwania i wyświetlania autorów) |
| `notes` | notatki (`title`, `content`, `created_at`) |
| `passwords` | wpisy sejfu (`service`, `kategorie`: jawne tagi, `secret_enc`: zaszyfrowany login i hasło; kolumna kategorii z `sql/sekcje/hasla.sql`) |
| `ustawienia` | wybrane widoki i układy sekcji (jeden wiersz na użytkownika, `sql/uzytkownicy/ustawienia.sql`) |
| `motywy` | własne motywy kolorów (nazwa, kolory, czy widoczny w profilu; `sql/uzytkownicy/motywy.sql`); widoczne motywy czytają wszyscy zalogowani, zmienia tylko autor |
| `cwiczenia_partie` | partie ciała przypisane do ćwiczeń (`sql/trening/trening_profil.sql`); każdy widzi i zmienia tylko swoje |
| `czas_sekcji` | czas w sekcjach na dzień (`sql/uzytkownicy/czas.sql`); widzą wszyscy zalogowani, dopisuje tylko właściciel |
| `rangi_ustawienia` | progi, nazwy i kolory rang ustawiane przez admina (`sql/uzytkownicy/rangi.sql`, ten plik dodaje też kolumnę `rangi_ukryte` do `profile_dodatki`); czytają wszyscy, zmienia tylko admin |
| `liczniki` | liczniki rzeczy, które nie maleją (`sql/dodatki/archiwum.sql`, ten plik dodaje też kolumnę `archiwum` do tabel z archiwum); zmieniają tylko wyzwalacze |
| `gwiazdki` | gwiazdki przy zadaniach, linkach, hasłach i notatkach (rodzaj + id obiektu; `sql/dodatki/gwiazdki.sql`); każdy widzi tylko swoje |
| `plany` | plany treningowe |
| `plan_cwiczenia` | ćwiczenia w planie (nazwa, liczba serii) |
| `treningi` | rozpoczęte treningi (nazwa, data, powiązany plan) |
| `serie` | wyniki: ćwiczenie, numer serii, ciężar, powtórzenia |
| `osiagi_zgoda` | zgoda użytkownika na publikowanie osiągów |
| `osiagi` | opublikowane osiągi (czytają je wszyscy zalogowani) |
| `przedmioty`, `tematy`, `egzaminy`, `cele_nauki` | przedmioty z tematami i egzaminami, cele tygodniowe |
| `talie`, `fiszki`, `powtorki` | fiszki ze stanem powtórek i historia odpowiedzi |
| `sesje_nauki`, `sciagi` | czas nauki i ściągi |
| `changelog` | wpisy changelogu (czytają wszyscy zalogowani, dodaje i zmienia tylko administrator) |
| `wydarzenia`, `wydarzenia_osoby` | wydarzenia kalendarza i osoby w nich (widzi je właściciel i dodane osoby) |
| `zalaczniki` | pliki i zdjęcia z zadań, komentarzy i notatek (same pliki leżą w prywatnym kubełku Storage `zalaczniki`) |

<details>
<summary>Skrypt SQL dla modułu Trening i osiągów</summary>

```sql
create table if not exists plany (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text not null
);

create table if not exists plan_cwiczenia (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  plan_id bigint not null references plany(id) on delete cascade,
  nazwa text not null,
  serie int not null,
  powtorzenia int,
  kg numeric
);

create table if not exists treningi (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nazwa text not null,
  data date not null default current_date,
  plan_id bigint references plany(id) on delete set null
);

create table if not exists serie (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  trening_id bigint not null references treningi(id) on delete cascade,
  cwiczenie text not null,
  nr_serii int,
  powtorzenia int not null,
  kg numeric not null
);

create table if not exists osiagi_zgoda (
  user_id uuid primary key default auth.uid(),
  nazwa text not null,
  zgoda boolean not null default false
);

create table if not exists osiagi (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  trening_id bigint,
  nazwa text not null,
  cwiczenie text not null,
  poprzedni numeric not null,
  nowy numeric not null,
  procent numeric not null,
  created_at timestamptz not null default now()
);

alter table plany enable row level security;
alter table plan_cwiczenia enable row level security;
alter table treningi enable row level security;
alter table serie enable row level security;
alter table osiagi_zgoda enable row level security;
alter table osiagi enable row level security;

create policy "plany_moje" on plany for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "plan_cw_moje" on plan_cwiczenia for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "treningi_moje" on treningi for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "serie_moje" on serie for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "zgoda_moja" on osiagi_zgoda for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- osiągi czytają wszyscy zalogowani, dodać można tylko własne i tylko mając zgodę
create policy "osiagi_czytaj" on osiagi for select to authenticated using (true);
create policy "osiagi_dodaj" on osiagi for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from osiagi_zgoda z where z.user_id = auth.uid() and z.zgoda)
  );
create policy "osiagi_usun" on osiagi for delete to authenticated using (user_id = auth.uid());
```

</details>

## Bezpieczeństwo

- Klucz publiczny (`anon`) w `js/baza.js` jest przeznaczony do użycia w przeglądarce. Ochronę danych zapewnia **Row Level Security** w bazie, więc upewnij się, że jest włączone na każdej tabeli.
- **Nigdy nie umieszczaj w repozytorium klucza `service_role`** ani innych kluczy prywatnych.
- Hasła w sejfie są szyfrowane po stronie klienta, a hasło główne istnieje tylko w pamięci otwartej karty przeglądarki.
- Osiągi innych użytkowników są widoczne tylko dla tych, którzy wyrazili na to zgodę, i tylko w zakresie: nazwa użytkownika, ćwiczenie, szacowane maksimum i procent progresu.

## Plany rozwoju

- [x] kalendarz (wydarzenia, wspólne wydarzenia, terminy zadań, przypomnienia),
- [x] tracker kalorii (dziennik, cel, masa, moje produkty, Open Food Facts),
- [ ] treningi i egzaminy w kalendarzu,
- [ ] bot na Discordzie (JavaScript), np. powiadomienia o osiągach i terminach,
- [ ] zmiana kolejności ćwiczeń w planie,
- [ ] eksport historii treningów do CSV,
- [ ] minutnik przerw między seriami.

## Licencja

Projekt prywatny. Dodaj plik `LICENSE`, jeśli chcesz go udostępnić na określonych zasadach.
