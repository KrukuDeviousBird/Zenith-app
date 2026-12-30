// ===== USTAWIENIA NA KONCIE =====
// Moduły zapisują wybrane widoki i układy (Widok ▾, Układ ▾, Dostosuj na stronie głównej...)
// w localStorage tej przeglądarki. Ten plik trzyma je dodatkowo w tabeli `ustawienia`
// (sql/uzytkownicy/ustawienia.sql), więc nie giną po wyczyszczeniu danych przeglądarki i są takie same
// na komputerze i telefonie.
// - zapis: każda zmiana klucza z UST_KLUCZE trafia do bazy (po 0,8 s); zanim się uda, klucz
//   czeka na liście „niewysłanych” w localStorage, więc zamknięta karta albo brak sieci nic nie gubią,
// - start (app.js, zanim pokaże aplikację): ustawienia z bazy trafiają do localStorage; gdy coś
//   się zmieniło, strona przeładowuje się raz, żeby moduły wczytały nowe wartości;
//   niewysłana zmiana z tej przeglądarki wygrywa z bazą,
// - powrót do karty (po min. 1 min): ustawienia z bazy trafiają do localStorage bez przeładowania,
// - druga karta: zdarzenie `storage` odświeża stan modułów, które trzymają ustawienia jako obiekt
//   (trening, strona główna), żeby starsza karta nie nadpisała nowszego wyboru.
// Moduły nic o tym nie wiedzą: zapis do localStorage jest przechwytywany niżej.
// Ładowany zaraz po baza.js, przed modułami.

const UST_KLUCZE = [
  'zenithWidokGlownej', 'zenithUkladGlownej', 'zenithGlownaKalZakres',
  'zenithWidokKalendarza', 'zenithKalendarzZadania',
  'zenithWidokZadan', 'zenithUkladZadan', 'zenithWidokPodzadan', 'zenithEksportZadan',
  'zenithWidokTreningu', 'zenithUkladTreningu',
  'zenithWidokLinkow', 'zenithWidokHasel', 'zenithWidokChangelog',
  'zenithAdminPrefiks', 'zenithAdminCzas', 'zenithAdminKolor',
  'zenithMotyw', 'zenithWidokCzasu', 'zenithArchiwumDni', 'zenithWidokCyklu', 'zenithCyklWlaczony', 'zenithWidokFinansow'
];
const UST_NIEWYSLANE = 'zenithUstawieniaNiewyslane';     // localStorage: JSON z listą kluczy do wysłania
const UST_PRZELADOWANO = 'zenithUstawieniaPrzeladowano'; // sessionStorage: chroni przed pętlą przeładowań
const UST_CZEKAJ_MS = 4000;      // dłużej start aplikacji na bazę nie czeka
const UST_ODSTEP_MS = 800;       // zbiera kilka szybkich zmian w jeden zapis
const UST_POWROT_MS = 60000;     // po powrocie do karty pobiera z bazy najwyżej co minutę
const UST_PONOW_MS = 30000;      // po błędzie sieci ponawia pobranie ustawień

let ustGotowe = false;     // true po pierwszym udanym wczytaniu z bazy (dopiero wtedy wysyła)
let ustBezTabeli = false;  // sql/uzytkownicy/ustawienia.sql nieuruchomiony: działa samo localStorage
let ustWczytuje = false;   // wpisywanie wartości z bazy nie jest „zmianą do wysłania”
let ustCzasomierz = null;
let ustWysylanie = null;   // trwający zapis (Promise)
let ustOstatnio = 0;       // czas ostatniego wczytania z bazy

function ustCzytaj(klucz) {
  try { return localStorage.getItem(klucz); } catch (e) { return null; }
}

function ustOczekujace() {
  try {
    const lista = JSON.parse(localStorage.getItem(UST_NIEWYSLANE) || '[]');
    return Array.isArray(lista) ? lista.filter((k) => UST_KLUCZE.includes(k)) : [];
  } catch (e) { return []; }
}

function ustZapiszOczekujace(lista) {
  try {
    if (lista.length) localStorage.setItem(UST_NIEWYSLANE, JSON.stringify([...new Set(lista)]));
    else localStorage.removeItem(UST_NIEWYSLANE);
  } catch (e) { /* bez localStorage: nic do pamiętania */ }
}

// zmiana ustawienia w tej karcie: zapamiętaj klucz i wyślij za chwilę
function ustPoZmianie(klucz) {
  if (ustWczytuje) return;
  ustZapiszOczekujace(ustOczekujace().concat(klucz));
  clearTimeout(ustCzasomierz);
  ustCzasomierz = setTimeout(ustWyslij, UST_ODSTEP_MS);
}

// przechwycenie zapisu do localStorage (setItem i removeItem)
(function ustPodepnijZapis() {
  try {
    const proto = Storage.prototype;
    const zapisz = proto.setItem;
    const usun = proto.removeItem;
    proto.setItem = function (klucz, wartosc) {
      const przed = this.getItem(klucz);
      zapisz.call(this, klucz, wartosc);
      if (this === window.localStorage && UST_KLUCZE.includes(klucz) && przed !== String(wartosc)) ustPoZmianie(klucz);
    };
    proto.removeItem = function (klucz) {
      const przed = this.getItem(klucz);
      usun.call(this, klucz);
      if (this === window.localStorage && UST_KLUCZE.includes(klucz) && przed !== null) ustPoZmianie(klucz);
    };
  } catch (e) { /* przeglądarka bez Storage: ustawienia tylko do przeładowania */ }
})();

// brak tabeli albo funkcji = nieuruchomiony sql/uzytkownicy/ustawienia.sql
function ustBlad(blad) {
  const tekst = String((blad && (blad.message || blad.code)) || blad);
  const kod = blad && blad.code;
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(kod) || /ustawienia/.test(tekst)) {
    if (!ustBezTabeli) console.warn('Ustawienia zapisują się tylko w tej przeglądarce. Uruchom sql/uzytkownicy/ustawienia.sql w Supabase.', tekst);
    ustBezTabeli = true;
  } else {
    console.warn('Ustawienia: nie udało się połączyć z bazą (zostają w przeglądarce, wyślą się później):', tekst);
  }
}

// wysyła niewysłane klucze (null = usunięte ustawienie)
async function ustWyslij() {
  clearTimeout(ustCzasomierz);
  ustCzasomierz = null;
  if (ustWysylanie) {   // jeden zapis naraz; po nim jeszcze raz, jeśli w międzyczasie coś doszło
    await ustWysylanie;
    if (!ustOczekujace().length) return;
  }
  if (!ustGotowe || ustBezTabeli || !mojeId) return;
  const klucze = ustOczekujace();
  if (!klucze.length) return;
  const zmiany = {};
  klucze.forEach((k) => { zmiany[k] = ustCzytaj(k); });
  ustWysylanie = (async () => {
    let wynik;
    try { wynik = await db.rpc('ustawienia_zapisz', { zmiany }); } catch (e) { wynik = { error: e }; }
    if (wynik && wynik.error) { ustBlad(wynik.error); return; }
    // z listy znikają tylko klucze, które od wysłania się nie zmieniły
    ustZapiszOczekujace(ustOczekujace().filter((k) => !(k in zmiany) || zmiany[k] !== ustCzytaj(k)));
  })();
  try { await ustWysylanie; } finally { ustWysylanie = null; }
}

// stan modułów trzymany w pamięci jako obiekt (inaczej stara karta zapisałaby go w całości)
function ustOdswiezModul(klucz) {
  try {
    if (klucz === 'zenithMotyw' && typeof wygWczytajAktywny === 'function') wygWczytajAktywny();
    if (klucz === 'zenithWidokCyklu' && typeof cyOdczytajWidok === 'function') {
      cyWidok = cyOdczytajWidok();
      if (typeof cyRysujDzis === 'function') cyRysujDzis(true);
    }
    if (klucz === 'zenithCyklWlaczony' && typeof cyStart === 'function') cyStart();
    if (klucz === 'zenithWidokFinansow' && typeof fiOdczytajWidok === 'function' && typeof fiStan === 'object') {
      fiStan.widok = fiOdczytajWidok();
      if (typeof fiRysujWidok === 'function') fiRysujWidok();
    }
    if (klucz === 'zenithWidokTreningu' && typeof trWczytajWidoki === 'function') trWidoki = trWczytajWidoki();
    if (klucz === 'zenithUkladGlownej' && typeof glWczytajUklad === 'function') {
      glUklad = glWczytajUklad();
      if (typeof glPokazUklad === 'function') glPokazUklad();
    }
  } catch (e) { console.warn('Ustawienia: odświeżenie modułu', klucz, e); }
}

// pobiera ustawienia z bazy do localStorage; zwraca listę kluczy, które się zmieniły (null = nie udało się).
// Czeka najwyżej UST_CZEKAJ_MS; odpowiedź, która przyjdzie później, nie przepada: trafia do przeglądarki
// i do modułów w tle (darmowy Supabase po przerwie potrafi odpowiadać kilka sekund), a dopiero potem
// zaczyna się wysyłanie zmian. Błąd sieci = ponowna próba za UST_PONOW_MS.
async function ustPobierz() {
  const zapytanie = (async () => {
    try { return await db.from('ustawienia').select('dane').eq('user_id', mojeId).maybeSingle(); }
    catch (e) { return { error: e }; }
  })();
  const CZAS = {};
  const wynik = await Promise.race([zapytanie, new Promise((ok) => setTimeout(() => ok(CZAS), UST_CZEKAJ_MS))]);
  if (wynik !== CZAS) return ustPrzyjmij(wynik);
  console.warn('Ustawienia: baza odpowiada wolno, aplikacja startuje z ustawieniami z przeglądarki.');
  zapytanie.then((pozny) => {
    const zmienione = ustPrzyjmij(pozny);
    if (zmienione) zmienione.forEach(ustOdswiezModul);
    if (zmienione && ustOczekujace().length) ustWyslij();
  });
  return null;
}

let ustPonowCzas = null;
function ustPonowPozniej() {
  if (ustGotowe || ustBezTabeli || ustPonowCzas) return;
  ustPonowCzas = setTimeout(async () => {
    ustPonowCzas = null;
    if (ustGotowe || ustBezTabeli) return;
    const zmienione = await ustPobierz();
    if (zmienione) zmienione.forEach(ustOdswiezModul);
    if (zmienione && ustOczekujace().length) ustWyslij();
  }, UST_PONOW_MS);
}

// odpowiedź bazy → localStorage; zwraca zmienione klucze albo null przy błędzie
function ustPrzyjmij(wynik) {
  if (!wynik || wynik.error) {
    ustBlad(wynik ? wynik.error : 'brak odpowiedzi');
    ustPonowPozniej();
    return null;
  }

  const zBazy = wynik.data && wynik.data.dane && typeof wynik.data.dane === 'object' ? wynik.data.dane : {};
  const oczekujace = ustOczekujace();
  const doWyslania = [];
  const zmienione = [];
  ustWczytuje = true;
  try {
    UST_KLUCZE.forEach((k) => {
      if (oczekujace.includes(k)) return;   // niewysłana zmiana z tej przeglądarki wygrywa
      const lokalnie = ustCzytaj(k);
      if (!(k in zBazy)) {                   // baza jeszcze nie zna: wyślij to, co jest tutaj
        if (lokalnie !== null) doWyslania.push(k);
        return;
      }
      const w = zBazy[k];
      if (w === null || w === undefined) {
        if (lokalnie !== null) { localStorage.removeItem(k); zmienione.push(k); }
      } else if (String(w) !== lokalnie) {
        localStorage.setItem(k, String(w));
        zmienione.push(k);
      }
    });
  } catch (e) {
    console.warn('Ustawienia: zapis w przeglądarce nie działa', e);
  } finally {
    ustWczytuje = false;
  }
  ustOstatnio = Date.now();
  ustGotowe = true;
  if (doWyslania.length) ustZapiszOczekujace(oczekujace.concat(doWyslania));
  return zmienione;
}

// jedno przeładowanie po zmianie ustawień; drugie w ciągu 15 s jest blokowane (np. pełne localStorage)
function ustPrzeladuj() {
  try {
    const ostatnio = Number(sessionStorage.getItem(UST_PRZELADOWANO)) || 0;
    if (Date.now() - ostatnio < 15000) return false;
    sessionStorage.setItem(UST_PRZELADOWANO, String(Date.now()));
  } catch (e) { return false; }
  location.reload();
  return true;
}

// wywoływane przez app.js przed pokazaniem aplikacji; true = strona się przeładowuje
async function ustWczytaj() {
  if (!mojeId) return false;
  const zmienione = await ustPobierz();
  if (zmienione === null) return false;
  if (ustOczekujace().length) await ustWyslij();
  return zmienione.length ? ustPrzeladuj() : false;
}

// powrót do karty: wyślij zaległe, pobierz zmiany z innych urządzeń (bez przeładowania)
document.addEventListener('visibilitychange', async () => {
  if (ustBezTabeli || !mojeId) return;
  if (document.visibilityState === 'hidden') { if (ustGotowe && ustOczekujace().length) ustWyslij(); return; }
  // jeszcze nie wczytano z bazy (wolny start, błąd sieci): spróbuj od razu
  if (ustGotowe && Date.now() - ustOstatnio < UST_POWROT_MS) return;
  const zmienione = await ustPobierz();
  if (zmienione) zmienione.forEach(ustOdswiezModul);
  if (ustOczekujace().length) ustWyslij();
});

// zmiana w innej karcie tej przeglądarki
window.addEventListener('storage', (e) => {
  if (e.storageArea === localStorage && UST_KLUCZE.includes(e.key)) ustOdswiezModul(e.key);
});
