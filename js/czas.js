// ===== CZAS W SEKCJACH =====
// Liczy faktyczny czas korzystania z sekcji (Strona główna, Zadania, Trening...) i pokazuje go w profilu.
// - liczy się tylko widoczna sekcja w widocznej karcie z fokusem,
// - AFK: 5 min bez ruchu myszy, klawiatury, dotyku i przewijania; czas od ostatniego ruchu do AFK
//   jest wyrzucany (czBufor), więc AFK w ogóle się nie zapisuje; krótsze przerwy (czytanie) się liczą,
// - zebrany czas czeka w localStorage (zenithCzasNiewyslane, poza ustawieniami na koncie) i co minutę
//   trafia do bazy przez RPC czas_dodaj (sql/uzytkownicy/czas.sql); zamknięta karta nic nie gubi,
// - w profilu (Mój profil i profil innej osoby) panel z wyborem układu: paski, kafelek z dniami,
//   tabela, pierścień; zapamiętany w zenithWidokCzasu (na koncie, patrz ustawienia.js).
// Czas widzą wszyscy zalogowani (decyzja użytkownika).

const CZ_SEKCJE = {
  glowna: 'Strona główna', kalendarz: 'Kalendarz', zadania: 'Zadania', notatki: 'Notatki',
  trening: 'Trening', kalorie: 'Kalorie', finanse: 'Finanse', cykl: 'Cykl', nauka: 'Nauka', linki: 'Linki', hasla: 'Hasła', uzytkownicy: 'Użytkownicy',
  changelog: 'Changelog', admin: 'Admin', zasoby: 'Resources'
};
// kolory sekcji w wykresach (spoza palety motywu, więc stałe; ustawiane jako zmienna --cz-kolor)
const CZ_KOLORY = {
  glowna: '#A7A7E1', kalendarz: '#7272B0', zadania: '#60A5FA', notatki: '#F59E0B', trening: '#34D399', kalorie: '#FACC15', finanse: '#22C55E', cykl: '#FB7185',
  nauka: '#F472B6', linki: '#22D3EE', hasla: '#F87171', uzytkownicy: '#C084FC', changelog: '#94A3B8',
  admin: '#FB923C', zasoby: '#84CC16'
};
const CZ_AFK_MS = 5 * 60 * 1000;      // bez ruchu dłużej = AFK
const CZ_TYK_MS = 1000;               // co ile sprawdzać
const CZ_WYSYLAJ_MS = 60 * 1000;      // co ile wysyłać do bazy
const CZ_ZAPIS_MS = 10 * 1000;        // co ile zapisywać niewysłane w localStorage
const CZ_KLUCZ = 'zenithCzasNiewyslane';
const CZ_WIDOK_KLUCZ = 'zenithWidokCzasu';
const CZ_WIDOKI = ['paski', 'kafelek', 'tabela', 'pierscien'];
const CZ_WIDOK_NAZWY = { paski: 'Paski', kafelek: 'Kafelek z dniami', tabela: 'Tabela', pierscien: 'Pierścień' };
const CZ_WIDOK_ZNAK = { paski: '▤', kafelek: '▦', tabela: '☰', pierscien: '◔' };
const CZ_OKRESY = [['dzis', 'Dziś'], ['tydzien', 'Tydzień'], ['miesiac', 'Miesiąc'], ['caly', 'Całość']];
const CZ_DNI = 14;                    // słupki w kafelku
const CZ_SLUPEK_PX = 80;              // wysokość najwyższego słupka
const CZ_BRAK_SQL = 'Czas w sekcjach zapisze się na koncie po uruchomieniu sql/uzytkownicy/czas.sql w Supabase.';

let czOstatniRuch = Date.now();
let czOstatniTyk = Date.now();
let czOstatniZapis = 0;
let czBylRuch = false;               // ruch od ostatniego sprawdzenia (czTyk)
let czBufor = {};                     // sekcja -> ms od ostatniego ruchu (wyrzucane przy AFK)
let czZebrane = czCzytajZebrane();    // dzień -> sekcja -> ms, jeszcze niewysłane
let czWysylanie = null;
let czBrakSql = false;
let czWidok = 'paski';
try { if (CZ_WIDOKI.includes(localStorage.getItem(CZ_WIDOK_KLUCZ))) czWidok = localStorage.getItem(CZ_WIDOK_KLUCZ); } catch (e) { /* domyślny */ }
let czOkres = 'tydzien';
let czSort = { kolumna: 'caly', malejaco: true };
let czDane = {};                      // osoba -> { czas, sumy: { sekcja: {dzis,tydzien,miesiac,caly} }, dni: { dzien: { sekcja: s } }, blad }

// ===== pomocniki =====

function czDzien(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function czDodajDni(tekst, n) {
  const [r, m, d] = tekst.split('-').map(Number);
  return czDzien(new Date(r, m - 1, d + n));
}

function czPoniedzialek(tekst) {
  const [r, m, d] = tekst.split('-').map(Number);
  return czDodajDni(tekst, -((new Date(r, m - 1, d).getDay() + 6) % 7));
}

// 0 -> „—”, 40 s -> „< 1 min”, 2400 -> „40 min”, 45600 -> „12 h 40 min”
function czFormat(sekundy) {
  const s = Math.floor(sekundy || 0);
  if (s <= 0) return '—';
  if (s < 60) return '< 1 min';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (!h) return m + ' min';
  return m ? h + ' h ' + String(m).padStart(2, '0') + ' min' : h + ' h';
}

function czEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function czBtn(tekst, klasa, akcja) {
  const b = czEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (akcja) b.addEventListener('click', akcja);
  return b;
}

function czBrakTabeliBlad(blad) {
  const t = String((blad && (blad.message || blad.code)) || blad);
  return ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(blad && blad.code) || /czas_(sekcji|dodaj|podsumowanie)/.test(t);
}

// ===== licznik =====

function czCzytajZebrane() {
  try {
    const z = JSON.parse(localStorage.getItem(CZ_KLUCZ) || '{}');
    return z && typeof z === 'object' && !Array.isArray(z) ? z : {};
  } catch (e) { return {}; }
}

function czZapiszZebrane() {
  czOstatniZapis = Date.now();
  // starsze niż 7 dni baza i tak odrzuci
  const granica = czDodajDni(czDzien(), -7);
  Object.keys(czZebrane).forEach((d) => { if (d < granica) delete czZebrane[d]; });
  try {
    if (Object.keys(czZebrane).length) localStorage.setItem(CZ_KLUCZ, JSON.stringify(czZebrane));
    else localStorage.removeItem(CZ_KLUCZ);
  } catch (e) { /* pełny localStorage: zostaje w pamięci do wysłania */ }
}

// bieżąca sekcja albo null (aplikacja ukryta, ekran blokady)
function czSekcja() {
  const app = el('aplikacja');
  if (!app || app.hidden) return null;
  return Object.keys(CZ_SEKCJE).find((n) => { const s = el(n); return s && !s.hidden; }) || null;
}

// osobna funkcja, żeby test mógł ją podmienić (headless nie ma fokusu)
function czFokus() {
  return document.hasFocus();
}

function czAktywna() {
  return document.visibilityState === 'visible' && czFokus();
}

// czas z bufora (od ostatniego ruchu) staje się zebranym czasem dzisiejszego dnia
function czZatwierdz() {
  const sekcje = Object.keys(czBufor);
  if (!sekcje.length) return;
  const d = czDzien();
  const dzien = czZebrane[d] || (czZebrane[d] = {});
  sekcje.forEach((s) => { dzien[s] = (dzien[s] || 0) + czBufor[s]; });
  czBufor = {};
  if (Date.now() - czOstatniZapis >= CZ_ZAPIS_MS) czZapiszZebrane();
}

function czTyk() {
  const teraz = Date.now();
  const poprzedni = czOstatniTyk;
  const dt = Math.max(0, Math.min(teraz - poprzedni, CZ_TYK_MS * 5));   // uśpiony komputer nie dolicza godzin
  czOstatniTyk = teraz;
  const s = czSekcja();
  if (!s || !czAktywna()) return;
  if (teraz - czOstatniRuch >= CZ_AFK_MS) { czBufor = {}; czBylRuch = false; return; }   // AFK: nic się nie liczy, a czekający czas przepada
  czBufor[s] = (czBufor[s] || 0) + dt;
  if (czBylRuch) { czBylRuch = false; czZatwierdz(); }                 // był ruch: czas od poprzedniego ruchu się liczy
}

function czRuch() {
  // ruch po AFK zaczyna liczenie od nowa (bez doliczania przerwy)
  if (Date.now() - czOstatniRuch >= CZ_AFK_MS) { czBufor = {}; czOstatniTyk = Date.now(); }
  czOstatniRuch = Date.now();
  czBylRuch = true;
}

// wysyła pełne sekundy, reszta (ułamki) czeka na następny raz
async function czWyslij() {
  if (czWysylanie) return czWysylanie;
  if (czBrakSql || typeof mojeId === 'undefined' || !mojeId) return;
  const wpisy = {};
  Object.entries(czZebrane).forEach(([d, sekcje]) => {
    Object.entries(sekcje).forEach(([s, ms]) => {
      const sek = Math.floor(ms / 1000);
      if (sek > 0) (wpisy[d] || (wpisy[d] = {}))[s] = sek;
    });
  });
  if (!Object.keys(wpisy).length) return;
  czWysylanie = (async () => {
    let wynik;
    try { wynik = await db.rpc('czas_dodaj', { wpisy }); } catch (e) { wynik = { error: e }; }
    if (wynik && wynik.error) {
      if (czBrakTabeliBlad(wynik.error)) { czBrakSql = true; console.warn(CZ_BRAK_SQL); }
      else console.warn('Czas w sekcjach: zapis się nie udał (spróbuję później):', wynik.error.message || wynik.error);
      return;
    }
    // odejmij wysłane (w międzyczasie mogło dojść więcej)
    Object.entries(wpisy).forEach(([d, sekcje]) => {
      Object.entries(sekcje).forEach(([s, sek]) => {
        if (!czZebrane[d]) return;
        const zostaje = (czZebrane[d][s] || 0) - sek * 1000;
        if (zostaje > 0) czZebrane[d][s] = zostaje; else delete czZebrane[d][s];
      });
      if (czZebrane[d] && !Object.keys(czZebrane[d]).length) delete czZebrane[d];
    });
    czZapiszZebrane();
  })();
  try { await czWysylanie; } finally { czWysylanie = null; }
}

(function czStart() {
  ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'pointerdown', 'scroll', 'input']
    .forEach((z) => document.addEventListener(z, czRuch, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      czTyk();
      czZatwierdz();       // do schowania karty użytkownik był przy komputerze
      czZapiszZebrane();
      czWyslij();
    } else {
      czOstatniTyk = Date.now();
      czRuch();
    }
  });
  window.addEventListener('pagehide', () => { czZatwierdz(); czZapiszZebrane(); });
  window.addEventListener('focus', () => { czOstatniTyk = Date.now(); });
  setInterval(czTyk, CZ_TYK_MS);
  setInterval(() => { czZatwierdzJesliRuch(); czWyslij(); }, CZ_WYSYLAJ_MS);
  setTimeout(czWyslij, 10000);   // zaległe z poprzedniego razu
})();

// przed wysłaniem: bufor po niedawnym ruchu też idzie (żeby wysłany czas był świeży)
function czZatwierdzJesliRuch() {
  if (Date.now() - czOstatniRuch < CZ_AFK_MS) czZatwierdz();
}

// ===== dane do profilu =====

// niewysłany czas z tej przeglądarki (tylko dla mnie): dzień -> sekcja -> s
function czLokalne() {
  const wynik = {};
  const dodaj = (d, s, ms) => { (wynik[d] || (wynik[d] = {}))[s] = ((wynik[d] && wynik[d][s]) || 0) + ms / 1000; };
  Object.entries(czZebrane).forEach(([d, sekcje]) => Object.entries(sekcje).forEach(([s, ms]) => dodaj(d, s, ms)));
  if (Date.now() - czOstatniRuch < CZ_AFK_MS) Object.entries(czBufor).forEach(([s, ms]) => dodaj(czDzien(), s, ms));
  return wynik;
}

async function czPobierz(osoba) {
  const dzis = czDzien();
  const od = czDodajDni(dzis, -(CZ_DNI - 1));
  const [p, d] = await Promise.all([
    db.rpc('czas_podsumowanie', { osoba, dzis }),
    db.from('czas_sekcji').select('dzien, sekcja, sekundy').eq('user_id', osoba).gte('dzien', od),
  ]);
  const blad = [p, d].find((x) => x && x.error);
  const dane = { czas: Date.now(), sumy: {}, dni: {}, blad: null };
  if (blad) {
    dane.blad = czBrakTabeliBlad(blad.error) ? CZ_BRAK_SQL : 'Nie udało się wczytać czasu (' + (blad.error.message || blad.error) + ').';
  } else {
    (p.data || []).forEach((w) => {
      dane.sumy[w.sekcja] = { dzis: Number(w.dzis_s) || 0, tydzien: Number(w.tydzien_s) || 0, miesiac: Number(w.miesiac_s) || 0, caly: Number(w.caly_s) || 0 };
    });
    (d.data || []).forEach((w) => { (dane.dni[w.dzien] || (dane.dni[w.dzien] = {}))[w.sekcja] = Number(w.sekundy) || 0; });
  }
  czDane[osoba] = dane;
  return dane;
}

// sumy i dni z bazy + (dla mnie) niewysłany czas z tej przeglądarki
function czPolaczone(osoba) {
  const dane = czDane[osoba] || { sumy: {}, dni: {} };
  const sumy = {};
  Object.entries(dane.sumy).forEach(([s, w]) => { sumy[s] = { ...w }; });
  const dni = {};
  Object.entries(dane.dni).forEach(([d, w]) => { dni[d] = { ...w }; });
  if (osoba === mojeId) {
    const dzis = czDzien();
    const pon = czPoniedzialek(dzis);
    const miesiac = dzis.slice(0, 8) + '01';
    Object.entries(czLokalne()).forEach(([d, sekcje]) => {
      Object.entries(sekcje).forEach(([s, sek]) => {
        const w = sumy[s] || (sumy[s] = { dzis: 0, tydzien: 0, miesiac: 0, caly: 0 });
        w.caly += sek;
        if (d === dzis) w.dzis += sek;
        if (d >= pon && d <= dzis) w.tydzien += sek;
        if (d >= miesiac && d <= dzis) w.miesiac += sek;
        (dni[d] || (dni[d] = {}))[s] = ((dni[d] && dni[d][s]) || 0) + sek;
      });
    });
  }
  return { sumy, dni };
}

// ===== panel w profilu =====

// zwraca panel (od razu), dane dociąga w tle; wołane z rysujMojProfil i rysujOsobe (uzytkownicy.js)
function czPanel(osoba) {
  const panel = czEl('section', 'czPanel');
  panel.dataset.osoba = osoba;
  const gora = czEl('div', 'czGora');
  gora.append(czEl('h4', 'czTytul', 'Czas w sekcjach'));

  const okresy = czEl('div', 'czOkresy');
  okresy.setAttribute('role', 'group');
  okresy.setAttribute('aria-label', 'Okres');
  CZ_OKRESY.forEach(([klucz, nazwa]) => {
    const b = czBtn(nazwa, 'czOkresBtn', () => { czOkres = klucz; czRysujWszystkie(); });
    b.dataset.okres = klucz;
    okresy.append(b);
  });

  const box = czEl('div', 'czMenuBox');
  const wybor = czBtn('', 'czWidokBtn', (e) => { e.stopPropagation(); czPrzelaczMenu(box); });
  wybor.setAttribute('aria-haspopup', 'menu');
  wybor.setAttribute('aria-expanded', 'false');
  const menu = czEl('div', 'czMenu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  CZ_WIDOKI.forEach((w) => {
    const o = czBtn('', 'czMenuOpcja', () => { czUstawWidok(w); czZamknijMenu(box, true); });
    o.setAttribute('role', 'menuitemradio');
    o.dataset.widok = w;
    o.append(czEl('span', 'czMenuZnak', CZ_WIDOK_ZNAK[w]), czEl('span', 'czMenuNazwa', CZ_WIDOK_NAZWY[w]), czEl('span', 'czMenuWybrany', '✓'));
    menu.append(o);
  });
  menu.addEventListener('keydown', (e) => czKlawiszeMenu(e, box));
  box.append(wybor, menu);

  const prawa = czEl('div', 'czPrawa');
  prawa.append(okresy, box);
  gora.append(prawa);
  const tresc = czEl('div', 'czTresc');
  tresc.append(czEl('p', 'czPusto', 'Wczytywanie…'));
  panel.append(gora, tresc);
  if (typeof mojeId !== 'undefined' && osoba === mojeId) panel.append(czPrzelacznikKalorii());
  czRysujPanel(panel);

  czPobierz(osoba).then(() => { if (panel.isConnected || panel.parentNode) czRysujPanel(panel); })
    .catch((e) => { console.error('Czas w sekcjach:', e); });
  return panel;
}

function czRysujWszystkie() {
  document.querySelectorAll('.czPanel').forEach(czRysujPanel);
}

function czUstawWidok(w) {
  if (!CZ_WIDOKI.includes(w)) return;
  czWidok = w;
  try { localStorage.setItem(CZ_WIDOK_KLUCZ, w); } catch (e) { /* tylko do przeładowania */ }
  czRysujWszystkie();
}

function czPrzelaczMenu(box) {
  if (box.querySelector('.czMenu').hidden) czOtworzMenu(box); else czZamknijMenu(box, true);
}

function czOtworzMenu(box) {
  document.querySelectorAll('.czMenuBox').forEach((b) => { if (b !== box) czZamknijMenu(b); });
  const menu = box.querySelector('.czMenu');
  menu.hidden = false;
  box.querySelector('.czWidokBtn').setAttribute('aria-expanded', 'true');
  (menu.querySelector('.czMenuOpcja.aktywna') || menu.querySelector('.czMenuOpcja')).focus();
}

function czZamknijMenu(box, fokus) {
  const menu = box.querySelector('.czMenu');
  if (menu.hidden) return;
  menu.hidden = true;
  box.querySelector('.czWidokBtn').setAttribute('aria-expanded', 'false');
  if (fokus) box.querySelector('.czWidokBtn').focus();
}

function czKlawiszeMenu(e, box) {
  const opcje = [...box.querySelectorAll('.czMenuOpcja')];
  const i = opcje.indexOf(document.activeElement);
  let j = null;
  if (e.key === 'ArrowDown') j = (i + 1) % opcje.length;
  else if (e.key === 'ArrowUp') j = (i - 1 + opcje.length) % opcje.length;
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = opcje.length - 1;
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); czZamknijMenu(box, true); return; }
  else if (e.key === 'Tab') { czZamknijMenu(box); return; }
  if (j !== null) { e.preventDefault(); opcje[j].focus(); }
}

document.addEventListener('click', (e) => {
  document.querySelectorAll('.czMenuBox').forEach((b) => { if (!b.contains(e.target)) czZamknijMenu(b); });
});

function czRysujPanel(panel) {
  const osoba = panel.dataset.osoba;
  panel.dataset.widok = czWidok;
  const btn = panel.querySelector('.czWidokBtn');
  btn.textContent = CZ_WIDOK_ZNAK[czWidok] + ' Układ ▾';
  btn.setAttribute('aria-label', 'Układ: ' + CZ_WIDOK_NAZWY[czWidok]);
  panel.querySelectorAll('.czMenuOpcja').forEach((o) => {
    const ten = o.dataset.widok === czWidok;
    o.classList.toggle('aktywna', ten);
    o.setAttribute('aria-checked', ten ? 'true' : 'false');
  });
  panel.querySelector('.czOkresy').hidden = czWidok === 'tabela';
  panel.querySelectorAll('.czOkresBtn').forEach((b) => {
    const ten = b.dataset.okres === czOkres;
    b.classList.toggle('aktywna', ten);
    b.setAttribute('aria-pressed', ten ? 'true' : 'false');
  });

  const tresc = panel.querySelector('.czTresc');
  tresc.replaceChildren();
  const dane = czDane[osoba];
  if (!dane) { tresc.append(czEl('p', 'czPusto', 'Wczytywanie…')); return; }
  if (dane.blad && osoba !== mojeId) { tresc.append(czEl('p', 'czBlad', dane.blad)); return; }
  if (dane.blad) tresc.append(czEl('p', 'czBlad', dane.blad));
  const { sumy, dni } = czPolaczone(osoba);
  const rysuj = { paski: czRysujPaski, kafelek: czRysujKafelek, tabela: czRysujTabele, pierscien: czRysujPierscien }[czWidok];
  rysuj(tresc, sumy, dni);
}

// sekcje z czasem w okresie, od najdłuższego
function czLista(sumy, okres) {
  return Object.keys(CZ_SEKCJE)
    .map((s) => ({ s, sek: (sumy[s] && sumy[s][okres]) || 0 }))
    .filter((x) => x.sek >= 1)
    .sort((a, b) => b.sek - a.sek);
}

function czNazwaOkresu() {
  return (CZ_OKRESY.find(([k]) => k === czOkres) || [, ''])[1].toLowerCase();
}

function czPustoTekst() {
  return { dzis: 'Dziś jeszcze bez czasu w sekcjach.', tydzien: 'W tym tygodniu jeszcze bez czasu.',
    miesiac: 'W tym miesiącu jeszcze bez czasu.', caly: 'Jeszcze nie ma zapisanego czasu.' }[czOkres];
}

function czKolor(e, s) {
  e.style.setProperty('--cz-kolor', CZ_KOLORY[s] || '#A7A7E1');
  return e;
}

function czRazem(sek) {
  const r = czEl('div', 'czRazem');
  r.append(czEl('span', 'czRazemNazwa', 'Razem'), czEl('span', 'czRazemCzas', czFormat(sek)));
  return r;
}

// --- paski poziome ---
function czRysujPaski(tresc, sumy) {
  const lista = czLista(sumy, czOkres);
  if (!lista.length) { tresc.append(czEl('p', 'czPusto', czPustoTekst())); return; }
  const max = lista[0].sek;
  const ul = czEl('ul', 'czPaski');
  lista.forEach(({ s, sek }) => {
    const li = czKolor(czEl('li', 'czPasekWiersz'), s);
    li.dataset.sekcja = s;
    const pasek = czEl('span', 'czPasek');
    const wypelnienie = czEl('span', 'czPasekWypelnienie');
    wypelnienie.style.width = Math.max(2, Math.round((sek / max) * 100)) + '%';
    pasek.append(wypelnienie);
    li.append(czEl('span', 'czNazwa', CZ_SEKCJE[s]), pasek, czEl('span', 'czCzas', czFormat(sek)));
    li.title = CZ_SEKCJE[s] + ': ' + czFormat(sek) + ' (' + czNazwaOkresu() + ')';
    ul.append(li);
  });
  tresc.append(ul, czRazem(lista.reduce((a, x) => a + x.sek, 0)));
}

// --- kafelek z sumą, top 3 i słupkami dni ---
function czRysujKafelek(tresc, sumy, dni) {
  const lista = czLista(sumy, czOkres);
  const kafel = czEl('div', 'czKafel');
  const suma = czEl('div', 'czKafelSuma');
  suma.append(czEl('span', 'czKafelLiczba', czFormat(lista.reduce((a, x) => a + x.sek, 0))),
    czEl('span', 'czKafelOpis', 'razem · ' + czNazwaOkresu()));
  const top = czEl('ol', 'czTop');
  lista.slice(0, 3).forEach(({ s, sek }) => {
    const li = czKolor(czEl('li', 'czTopWiersz'), s);
    li.dataset.sekcja = s;
    li.append(czEl('span', 'czNazwa', CZ_SEKCJE[s]), czEl('span', 'czCzas', czFormat(sek)));
    top.append(li);
  });
  if (!lista.length) top.append(czEl('li', 'czPusto', czPustoTekst()));
  kafel.append(suma, top);

  // słupki z CZ_DNI dni, klik pokazuje podział dnia
  const dzis = czDzien();
  const dniLista = [];
  for (let i = CZ_DNI - 1; i >= 0; i--) {
    const d = czDodajDni(dzis, -i);
    const sek = Object.values(dni[d] || {}).reduce((a, x) => a + x, 0);
    dniLista.push({ d, sek });
  }
  const max = Math.max(...dniLista.map((x) => x.sek), 1);
  const slupki = czEl('div', 'czSlupki');
  slupki.setAttribute('role', 'group');
  slupki.setAttribute('aria-label', 'Czas w ostatnich ' + CZ_DNI + ' dniach');
  const szczegoly = czEl('div', 'czDzienSzczegoly');
  szczegoly.hidden = true;
  dniLista.forEach(({ d, sek }) => {
    const [r, m, dd] = d.split('-').map(Number);
    const data = new Date(r, m - 1, dd);
    const b = czBtn('', 'czSlupekKol', () => {
      const ten = b.getAttribute('aria-pressed') === 'true';
      slupki.querySelectorAll('.czSlupekKol').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      if (ten) { szczegoly.hidden = true; return; }
      b.setAttribute('aria-pressed', 'true');
      czRysujDzien(szczegoly, d, dni[d] || {});
    });
    b.dataset.dzien = d;
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', data.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + czFormat(sek));
    b.title = b.getAttribute('aria-label');
    const slupek = czEl('span', 'czSlupek' + (sek ? '' : ' zero'));
    slupek.style.height = (sek ? Math.max(4, Math.round((sek / max) * CZ_SLUPEK_PX)) : 2) + 'px';
    b.append(slupek, czEl('span', 'czSlupekPodpis', d === dzis ? 'dziś' : String(dd)));
    slupki.append(b);
  });
  tresc.append(kafel, slupki, szczegoly);
}

function czRysujDzien(kontener, d, sekcje) {
  kontener.hidden = false;
  kontener.replaceChildren();
  const [r, m, dd] = d.split('-').map(Number);
  kontener.append(czEl('p', 'czDzienTytul', new Date(r, m - 1, dd).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })));
  const lista = Object.entries(sekcje).filter(([, s]) => s >= 1).sort((a, b) => b[1] - a[1]);
  if (!lista.length) { kontener.append(czEl('p', 'czPusto', 'Tego dnia bez czasu w sekcjach.')); return; }
  const ul = czEl('ul', 'czDzienLista');
  lista.forEach(([s, sek]) => {
    const li = czKolor(czEl('li', 'czDzienWiersz'), s);
    li.append(czEl('span', 'czNazwa', CZ_SEKCJE[s] || s), czEl('span', 'czCzas', czFormat(sek)));
    ul.append(li);
  });
  kontener.append(ul);
}

// --- tabela: sekcja × okresy, sortowanie po kliknięciu nagłówka ---
function czRysujTabele(tresc, sumy) {
  const wiersze = Object.keys(CZ_SEKCJE).filter((s) => sumy[s] && sumy[s].caly >= 1)
    .map((s) => ({ s, ...sumy[s] }));
  if (!wiersze.length) { tresc.append(czEl('p', 'czPusto', 'Jeszcze nie ma zapisanego czasu.')); return; }
  const { kolumna, malejaco } = czSort;
  wiersze.sort((a, b) => {
    const w = kolumna === 'nazwa' ? CZ_SEKCJE[a.s].localeCompare(CZ_SEKCJE[b.s], 'pl') : a[kolumna] - b[kolumna];
    return malejaco ? -w : w;
  });
  const przewijanie = czEl('div', 'czTabelaPrzewijanie');
  const tabela = czEl('table', 'czTabela');
  const thead = czEl('thead');
  const tr = czEl('tr');
  [['nazwa', 'Sekcja'], ...CZ_OKRESY].forEach(([k, nazwa]) => {
    const th = czEl('th');
    th.scope = 'col';
    if (k !== 'nazwa') th.className = 'czLiczbaKol';
    const b = czBtn(nazwa + (kolumna === k ? (malejaco ? ' ▼' : ' ▲') : ''), 'czSortuj', () => {
      czSort = kolumna === k ? { kolumna: k, malejaco: !malejaco } : { kolumna: k, malejaco: k !== 'nazwa' };
      czRysujWszystkie();
    });
    th.setAttribute('aria-sort', kolumna === k ? (malejaco ? 'descending' : 'ascending') : 'none');
    th.append(b);
    tr.append(th);
  });
  thead.append(tr);
  const tbody = czEl('tbody');
  wiersze.forEach((w) => {
    const r = czKolor(czEl('tr', 'czWierszTabeli'), w.s);
    r.dataset.sekcja = w.s;
    const nazwa = czEl('th', 'czTabNazwa');
    nazwa.scope = 'row';
    nazwa.append(czEl('span', 'czZnacznik'), document.createTextNode(CZ_SEKCJE[w.s]));
    r.append(nazwa);
    CZ_OKRESY.forEach(([k]) => r.append(czEl('td', 'czLiczbaKol', czFormat(w[k]))));
    tbody.append(r);
  });
  const tfoot = czEl('tfoot');
  const razem = czEl('tr', 'czRazemWiersz');
  const th = czEl('th', null, 'Razem');
  th.scope = 'row';
  razem.append(th);
  CZ_OKRESY.forEach(([k]) => razem.append(czEl('td', 'czLiczbaKol', czFormat(wiersze.reduce((a, w) => a + w[k], 0)))));
  tfoot.append(razem);
  tabela.append(thead, tbody, tfoot);
  przewijanie.append(tabela);
  tresc.append(przewijanie);
}

// --- pierścień (conic-gradient) + lista z procentami ---
function czRysujPierscien(tresc, sumy) {
  const lista = czLista(sumy, czOkres);
  if (!lista.length) { tresc.append(czEl('p', 'czPusto', czPustoTekst())); return; }
  const suma = lista.reduce((a, x) => a + x.sek, 0);
  let kat = 0;
  const czesci = lista.map(({ s, sek }) => {
    const od = kat;
    kat += (sek / suma) * 360;
    return (CZ_KOLORY[s] || '#A7A7E1') + ' ' + od.toFixed(2) + 'deg ' + kat.toFixed(2) + 'deg';
  });
  const uklad = czEl('div', 'czPierscienUklad');
  const pierscien = czEl('div', 'czPierscien');
  pierscien.style.background = 'conic-gradient(' + czesci.join(', ') + ')';
  pierscien.setAttribute('role', 'img');
  pierscien.setAttribute('aria-label', 'Podział czasu: ' + lista.map(({ s, sek }) => CZ_SEKCJE[s] + ' ' + Math.round((sek / suma) * 100) + '%').join(', '));
  const srodek = czEl('div', 'czPierscienSrodek');
  srodek.append(czEl('span', 'czPierscienCzas', czFormat(suma)), czEl('span', 'czPierscienOpis', czNazwaOkresu()));
  pierscien.append(srodek);
  const ul = czEl('ul', 'czLegenda');
  lista.forEach(({ s, sek }) => {
    const li = czKolor(czEl('li', 'czLegendaWiersz'), s);
    li.dataset.sekcja = s;
    li.append(czEl('span', 'czZnacznik'), czEl('span', 'czNazwa', CZ_SEKCJE[s]),
      czEl('span', 'czProcent', Math.round((sek / suma) * 100) + '%'), czEl('span', 'czCzas', czFormat(sek)));
    ul.append(li);
  });
  uklad.append(pierscien, ul);
  tresc.append(uklad);
}

// ===== czas w Kalorie: domyślnie niewidoczny dla innych =====
// Flaga profile_dodatki.czas_kalorie (sql/kalorie/kalorie.sql). Ukrycie wymusza polityka czas_czytaj (sql/uzytkownicy/czas.sql),
// więc tu jest tylko przełącznik w moim panelu. czKalorieFlaga: undefined (nie wczytano), true, false, 'brak' (brak kolumny).
let czKalorieFlaga;
let czKalorieObietnica = null;

async function czWczytajFlage() {
  if (czKalorieFlaga !== undefined) return czKalorieFlaga;
  if (!czKalorieObietnica) {
    czKalorieObietnica = db.from('profile_dodatki').select('czas_kalorie').eq('user_id', mojeId).maybeSingle()
      .then(({ data, error }) => {
        czKalorieFlaga = error ? 'brak' : !!(data && data.czas_kalorie);
        czKalorieObietnica = null;
        return czKalorieFlaga;
      });
  }
  return czKalorieObietnica;
}

async function czUstawKalorie(wl) {
  const dane = { czas_kalorie: wl };
  const { data, error } = await db.from('profile_dodatki').update(dane).eq('user_id', mojeId).select('user_id');
  if (error) return false;
  if (!data || !data.length) {
    const { error: e2 } = await db.from('profile_dodatki').insert(dane);
    if (e2) return false;
  }
  czKalorieFlaga = wl;
  return true;
}

function czPrzelacznikKalorii() {
  const box = czEl('div', 'czKalorie');
  const l = czEl('label', 'czKalorieL');
  const c = czEl('input', 'czKalorieCheck');
  c.type = 'checkbox';
  c.disabled = true;
  l.append(c, document.createTextNode(' Pokazuj innym czas w Kalorie'));
  const info = czEl('p', 'czKalorieInfo', 'Domyślnie czas w Kalorie widzisz tylko Ty.');
  info.setAttribute('aria-live', 'polite');
  box.append(l, info);
  czWczytajFlage().then((f) => {
    if (f === 'brak') { info.textContent = 'Przełącznik zadziała po uruchomieniu pliku sql/kalorie/kalorie.sql.'; return; }
    c.checked = f;
    c.disabled = false;
  });
  c.addEventListener('change', async () => {
    const wl = c.checked;
    c.disabled = true;
    const ok = await czUstawKalorie(wl);
    c.disabled = false;
    if (!ok) { c.checked = !wl; info.textContent = 'Nie udało się zapisać. Spróbuj ponownie.'; return; }
    info.textContent = wl ? 'Inni widzą Twój czas w Kalorie (sam czas, bez tego, co jesz).' : 'Czas w Kalorie widzisz tylko Ty.';
  });
  return box;
}
