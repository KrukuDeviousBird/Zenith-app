// ===== CYKL: listy objawów, nastrojów, śluzu i wskazówek dla partnera (js/cykl.js) =====
// Pary [klucz, etykieta]; klucz trafia do bazy, etykieta do interfejsu.

const CY_OBJAWY = [
  ['skurcze', 'Skurcze'], ['bol_glowy', 'Ból głowy'], ['bol_plecow', 'Ból pleców'], ['wzdecia', 'Wzdęcia'],
  ['tkliwe_piersi', 'Tkliwe piersi'], ['mdlosci', 'Nudności'], ['zmeczenie', 'Zmęczenie'], ['tradzik', 'Trądzik'],
  ['apetyt', 'Zwiększony apetyt'], ['bezsennosc', 'Bezsenność'], ['biegunka', 'Biegunka'], ['zaparcia', 'Zaparcia']
];

const CY_NASTROJE = [
  ['dobry', 'Dobry'], ['energiczna', 'Pełna energii'], ['spokojna', 'Spokojna'], ['rozdrazniona', 'Rozdrażniona'],
  ['smutna', 'Smutna'], ['lekowa', 'Lękowa'], ['wrazliwa', 'Wrażliwa'], ['wahania', 'Wahania nastroju']
];

const CY_SLUZ = [
  ['brak', 'Brak'], ['suchy', 'Suchy'], ['kremowy', 'Kremowy'], ['wodnisty', 'Wodnisty'], ['bialko', 'Jak białko jaja']
];

// Wskazówki dla partnera. Pozycja: { id, tekst, fazy?, tryby?, objawy?, nastroje?, slowa?, waga }.
// fazy: menstruacyjna | folikularna | owulacyjna | lutealna; tryby: zwykly | starania | ciaza | poporodzie;
// okno: true oznacza wskazówkę o oknie płodnym / owulacji (pomijana, gdy partner nie ma jej widzieć);
// objawy i nastroje to klucze z list wyżej; slowa to rdzenie bez polskich znaków (dopasowanie do notatki po normalizacji).
// Pozycja z objawami / nastrojami / słowami pasuje tylko, gdy trafiło którekolwiek z nich; pozycja bez nich jest ogólna.
// Wybiera je cyWybierzWskazowke w przeglądarce partnerki; partner dostaje tylko { id, tekst, dzien }.
const CY_WSKAZOWKI = [
  // ogólne dla faz
  { id: 'faza-mens-1', fazy: ['menstruacyjna'], waga: 0, tekst: 'Pierwsze dni okresu bywają ciężkie. Zaproponuj, że zajmiesz się dziś obiadem i zakupami, żeby mogła odpocząć.' },
  { id: 'faza-mens-2', fazy: ['menstruacyjna'], waga: 0, tekst: 'Przygotuj jej ciepły napój i termofor, zanim o to poprosi. Drobna troska działa najlepiej bez pytania.' },
  { id: 'faza-mens-3', fazy: ['menstruacyjna'], waga: 0, tekst: 'Zaplanuj spokojny wieczór: film, koc i jej ulubiona przekąska. Dziś lepiej bez wielkich planów na wyjście.' },
  { id: 'faza-fol-1', fazy: ['folikularna'], waga: 0, tekst: 'Zwykle ma teraz więcej energii. Zaproponuj wspólny spacer, trening albo wyjście, na które od dawna się zbieraliście.' },
  { id: 'faza-fol-2', fazy: ['folikularna'], waga: 0, tekst: 'To dobry czas na wspólne planowanie: weekendu, wyjazdu albo czegoś nowego do spróbowania razem.' },
  { id: 'faza-owu-1', fazy: ['owulacyjna'], waga: 0, tekst: 'Często czuje się teraz najpewniej i najchętniej spędza czas z ludźmi. Zaplanuj coś ładnego we dwoje i powiedz jej komplement.' },
  { id: 'faza-owu-2', fazy: ['owulacyjna'], waga: 0, tekst: 'Znajdź dla niej więcej czasu i uwagi. Wspólna kolacja poza domem to dobry pomysł na dziś.' },
  { id: 'faza-lut-1', fazy: ['lutealna'], waga: 0, tekst: 'W drugiej połowie cyklu nastrój i energia mogą falować. Bądź cierpliwy i nie bierz drobnych uwag do siebie.' },
  { id: 'faza-lut-2', fazy: ['lutealna'], waga: 0, tekst: 'Kup jej coś słodkiego albo ulubioną przekąskę. Apetyt na słodycze przed okresem jest zupełnie normalny.' },
  { id: 'faza-lut-3', fazy: ['lutealna'], waga: 0, tekst: 'Weź na siebie część domowych obowiązków. Mniej spraw na głowie bardzo pomaga w tych dniach.' },
  // ogólne dla trybów
  { id: 'tryb-zwykly-1', tryby: ['zwykly'], waga: -1, tekst: 'Zapytaj, jak się dziś czuje, i naprawdę wysłuchaj odpowiedzi. Bez rad, chyba że o nie poprosi.' },
  { id: 'tryb-star-1', tryby: ['starania'], waga: 0, tekst: 'Starania mogą być stresujące dla obojga. Rozmawiajcie o uczuciach, nie tylko o terminach, i znajdźcie czas także na sprawy niezwiązane z dzieckiem.' },
  { id: 'tryb-star-2', tryby: ['starania'], waga: 0, tekst: 'Nie narzucaj presji i nie licz głośno dni. Zapytaj raczej, czego dziś potrzebuje od ciebie, żeby czuła się spokojna.' },
  { id: 'tryb-ciaza-1', tryby: ['ciaza'], waga: 0, tekst: 'Zapytaj, jak minął dzień, i zaproponuj, że zajmiesz się czymś, co ją męczy: zakupami, gotowaniem albo sprzątaniem.' },
  { id: 'tryb-ciaza-2', tryby: ['ciaza'], waga: 0, tekst: 'Zaplanujcie razem coś związanego z dzieckiem: pokój, wózek albo wizytę u lekarza. Twoje zaangażowanie dużo dla niej znaczy.' },
  { id: 'tryb-ciaza-3', tryby: ['ciaza'], waga: 0, tekst: 'Zadbaj o jej odpoczynek: zaproponuj masaż stóp, wcześniejsze pójście spać albo spokojny spacer.' },
  { id: 'tryb-popor-1', tryby: ['poporodzie'], waga: 0, tekst: 'Ten czas bywa męczący i pełen zmian. Zaproponuj, że zajmiesz się dzieckiem albo domem, żeby mogła odpocząć lub pobyć sama.' },
  { id: 'tryb-popor-2', tryby: ['poporodzie'], waga: 0, tekst: 'Zapytaj, czego potrzebuje, i bądź cierpliwy. Nastrój i samopoczucie mogą się teraz zmieniać z dnia na dzień.' },
  // objawy
  { id: 'obj-skurcze-1', objawy: ['skurcze'], fazy: ['menstruacyjna', 'lutealna'], waga: 1, tekst: 'Boli ją brzuch. Przynieś termofor, zrób herbatę i weź na siebie dzisiejsze obowiązki.' },
  { id: 'obj-skurcze-2', objawy: ['skurcze'], waga: 0, tekst: 'Skurcze potrafią być naprawdę dokuczliwe. Zapytaj, czy kupić coś z apteki, i nie planuj na dziś aktywności.' },
  { id: 'obj-glowa-1', objawy: ['bol_glowy'], waga: 1, tekst: 'Boli ją głowa. Przyciemnij światło, ogranicz hałas i przynieś szklankę wody.' },
  { id: 'obj-plecy-1', objawy: ['bol_plecow'], waga: 1, tekst: 'Bolą ją plecy. Zaproponuj delikatny masaż i ciepły okład, a obowiązki, przy których trzeba się schylać, weź na siebie.' },
  { id: 'obj-wzdecia-1', objawy: ['wzdecia'], waga: 1, tekst: 'Wzdęcia potrafią psuć humor. Nie komentuj wyglądu, zaproponuj spokojny spacer albo ciepłą herbatę z imbirem.' },
  { id: 'obj-piersi-1', objawy: ['tkliwe_piersi'], waga: 1, tekst: 'Jest teraz wyjątkowo wrażliwa na dotyk. Pytaj, zanim ją przytulisz, i bądź delikatny.' },
  { id: 'obj-mdlosci-1', objawy: ['mdlosci'], waga: 1, tekst: 'Ma mdłości. Przynieś krakersy albo imbirową herbatę, otwórz okno i nie zmuszaj do jedzenia czegoś, na co nie ma ochoty.' },
  { id: 'obj-zmecz-1', objawy: ['zmeczenie'], fazy: ['lutealna', 'menstruacyjna'], waga: 1, tekst: 'Jest zmęczona. Weź na siebie dziś obiad i sprzątanie, a wieczorem zaproponuj wcześniejsze pójście spać.' },
  { id: 'obj-zmecz-2', objawy: ['zmeczenie'], waga: 0, tekst: 'Zmęczenie bywa większe, niż widać. Znajdź dla niej więcej czasu na odpoczynek i nie dokładaj nowych zobowiązań.' },
  { id: 'obj-tradzik-1', objawy: ['tradzik'], waga: 0, tekst: 'Skóra potrafi mocno obniżać pewność siebie. Powiedz jej coś miłego i nie komentuj cery.' },
  { id: 'obj-apetyt-1', objawy: ['apetyt'], waga: 1, tekst: 'Ma większy apetyt. Zaskocz ją ulubionym jedzeniem albo czymś słodkim i nie komentuj, ile je.' },
  { id: 'obj-sen-1', objawy: ['bezsennosc'], waga: 1, tekst: 'Źle śpi. Zadbaj o ciszę wieczorem, weź nocne sprawy na siebie i zaproponuj, żeby dziś odespała.' },
  { id: 'obj-brzuch-1', objawy: ['biegunka', 'zaparcia'], waga: 1, tekst: 'Brzuch jej dziś dokucza. Zaproponuj lekki posiłek, ciepłą herbatę i spokojny, domowy dzień.' },
  // nastroje
  { id: 'nas-smutna-1', nastroje: ['smutna'], waga: 1, tekst: 'Jest jej smutno. Posiedź przy niej, przytul, jeśli będzie chciała, i nie szukaj od razu rozwiązań. Wystarczy, że jesteś.' },
  { id: 'nas-rozdr-1', nastroje: ['rozdrazniona'], waga: 1, tekst: 'Jest rozdrażniona. Nie kłóć się o drobiazgi, daj jej trochę przestrzeni i zapytaj, czy czegoś potrzebuje.' },
  { id: 'nas-leki-1', nastroje: ['lekowa'], waga: 1, tekst: 'Czuje niepokój. Zapytaj spokojnie, co jej leży na sercu, i powiedz, że jesteś blisko. Spokojny głos pomaga.' },
  { id: 'nas-wraz-1', nastroje: ['wrazliwa'], waga: 1, tekst: 'Jest dziś bardzo wrażliwa. Mów łagodnie, doceń to, co dla ciebie robi, i nie żartuj z jej uczuć.' },
  { id: 'nas-wahania-1', nastroje: ['wahania'], waga: 1, tekst: 'Jej nastrój się zmienia. Nie bierz tego do siebie, zachowaj spokój i bądź cierpliwy.' },
  { id: 'nas-dobry-1', nastroje: ['dobry', 'energiczna'], waga: 0, tekst: 'Ma dobry dzień. Wykorzystajcie go: wspólna kolacja, spacer albo krótki wypad poza dom.' },
  { id: 'nas-spokojna-1', nastroje: ['spokojna'], waga: 0, tekst: 'Jest spokojna. To dobry moment na rozmowę o planach albo po prostu na bycie razem bez pośpiechu.' },
  // słowa z notatki
  { id: 'slowo-stres-1', slowa: ['stres', 'prac', 'szef', 'deadline'], waga: 1, tekst: 'Wygląda na to, że ma dużo na głowie. Zapytaj, czy chce o tym pogadać, albo odciąż jej wieczór: zrób kolację i zadbaj o spokój.' },
  { id: 'slowo-egzamin-1', slowa: ['egzamin', 'kolokwium', 'sesja', 'uczyc', 'nauk'], waga: 1, tekst: 'Czeka ją ważny sprawdzian albo nauka. Zadbaj o ciszę, przynieś coś do jedzenia i trzymaj za nią kciuki.' },
  { id: 'slowo-boli-1', slowa: ['boli', 'bolesn', 'cierp', 'migren'], waga: 1, tekst: 'Pisze, że coś ją boli. Zapytaj, jak możesz pomóc, i zajmij się tym, co dziś trzeba zrobić w domu.' },
  { id: 'slowo-klotnia-1', slowa: ['klotn', 'pokloc', 'przepraszam', 'pretens', 'zlosc', 'wsciek'], waga: 1, tekst: 'Wygląda na to, że coś ją zdenerwowało. Wysłuchaj bez przerywania, przeproś, jeśli trzeba, i daj jej czas.' },
  { id: 'slowo-samotna-1', slowa: ['samotn', 'brakuje', 'tesk', 'opuszcz'], waga: 1, tekst: 'Może brakować jej bliskości. Znajdź dla niej więcej czasu, napisz coś miłego w ciągu dnia i wieczorem bądź przy niej.' },
  { id: 'slowo-chora-1', slowa: ['chora', 'grypa', 'przezieb', 'katar', 'goraczk', 'gardl'], waga: 1, tekst: 'Jest przeziębiona albo słabo się czuje. Przynieś ciepły napój, zajmij się domem i pilnuj, żeby odpoczywała.' },
  { id: 'slowo-brzuch-1', slowa: ['brzuch', 'brzuszek'], waga: 0, tekst: 'Brzuch jej dokucza. Przygotuj termofor i herbatę i nie wymagaj od niej dziś zbyt wiele.' },
  { id: 'slowo-sen-1', slowa: ['niewyspan', 'nie spala', 'zmecz', 'padam'], waga: 1, tekst: 'Jest bardzo zmęczona. Weź na siebie wieczorne obowiązki i pozwól jej odpocząć albo wcześniej położyć się spać.' },
  { id: 'slowo-glod-1', slowa: ['glodna', 'czekolad', 'slodyc', 'ochota na', 'ciastk', 'lody'], waga: 1, tekst: 'Ma na coś ochotę. Kup jej coś słodkiego albo ulubiony smakołyk, to prosty gest, który naprawdę cieszy.' },
  { id: 'slowo-rodzina-1', slowa: ['mama', 'rodzin', 'tesciow', 'dzieci'], waga: 0, tekst: 'Wygląda na to, że rodzina zajmuje jej dziś myśli. Zapytaj, co u niej słychać, i zaoferuj pomoc w konkretnej sprawie.' },
  // fazy lub tryby z objawami albo nastrojem
  { id: 'fn-lut-rozdr-1', fazy: ['lutealna'], nastroje: ['rozdrazniona', 'wahania', 'wrazliwa'], waga: 2, tekst: 'Przed okresem emocje bywają silniejsze. Nie oceniaj, nie dyskutuj o drobiazgach i pokaż, że ją rozumiesz.' },
  { id: 'fn-mens-smutna-1', fazy: ['menstruacyjna'], nastroje: ['smutna', 'lekowa'], waga: 2, tekst: 'Okres i gorszy nastrój to trudne połączenie. Bądź blisko, przytul, jeśli chce, i weź na siebie domowe sprawy.' },
  { id: 'fn-star-owu-1', tryby: ['starania'], fazy: ['owulacyjna'], okno: true, waga: 2, tekst: 'Okno płodne to czas bliskości, ale bez presji. Zaplanujcie przyjemny wieczór i skupcie się na sobie nawzajem, a nie na kalendarzu.' },
  { id: 'fn-ciaza-mdl-1', tryby: ['ciaza'], objawy: ['mdlosci', 'zmeczenie'], waga: 2, tekst: 'W ciąży zmęczenie i mdłości są częste. Weź na siebie gotowanie i zakupy, a obiad niech będzie lekki i taki, na jaki ma ochotę.' },
  { id: 'fn-popor-zmecz-1', tryby: ['poporodzie'], objawy: ['zmeczenie', 'bezsennosc'], waga: 2, tekst: 'Niewyspanie po porodzie jest bardzo wyczerpujące. Przejmij nocną zmianę albo daj jej kilka godzin ciągłego snu.' },
  { id: 'fn-popor-smutna-1', tryby: ['poporodzie'], nastroje: ['smutna', 'lekowa', 'wahania'], waga: 2, tekst: 'Wahania nastroju po porodzie są częste, ale jeśli trwają, namów ją łagodnie na rozmowę z lekarzem. Bądź blisko i wspieraj.' }
];
