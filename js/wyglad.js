// ===== WYGLĄD: WŁASNE MOTYWY KOLORÓW =====
// Kolory są wpisane na sztywno w plikach CSS (#080A0F, #A7A7E1, #423B49...). Zamiast przepisywać
// pliki, ten skrypt przy starcie przegląda reguły arkuszy i podmienia te kolory na zmienne CSS
// (--wyg-tlo, --wyg-ramki...), wybierane według tego, czego kolor dotyczy (tło, tekst, ramka).
// Domyślne wartości zmiennych to obecne kolory, więc bez własnego motywu nic się nie zmienia.
// - aktywny motyw: localStorage `zenithMotyw` (JSON { nazwa, zrodlo, kolory }), na koncie przez ustawienia.js,
// - własne motywy: tabela `motywy` (sql/uzytkownicy/motywy.sql), widoczne też w profilu (Użytkownicy → profil osoby),
// - edytor: Użytkownicy → Wygląd (#uzWyglad), zmiany od razu widać w całej aplikacji,
// - przymierzanie cudzego motywu: pasek #wygPrzymiarka na dole strony,
// - grafika tła (część motywu): warstwy #wygGrafika i #wygNakladka pod stroną; zwykłe elementy
//   dostają wtedy przezroczyste tło (--wyg-tloEl), kafelki wybrane krycie (--wyg-kafelkiEl).
// Ładowany zaraz po ustawienia.js (arkusze z <head> są już wczytane).

const WYG_KLUCZ = 'zenithMotyw';
const WYG_MAX_NAZWA = 40;

// kolory motywu: klucz, grupa, nazwa, opis, wartość domyślna (obecny wygląd)
const WYG_KOLORY = [
  { k: 'tlo', grupa: 'Tło', nazwa: 'Tło strony', opis: 'tło całej aplikacji i okienek', dom: '#080A0F' },
  { k: 'pasek', grupa: 'Tło', nazwa: 'Górny pasek', opis: 'pasek z nazwą i przyciskami u góry', dom: '#0A1123' },
  { k: 'tekst', grupa: 'Czcionki', nazwa: 'Tekst główny', opis: 'zwykły tekst', dom: '#E5E7EB' },
  { k: 'tekstAkcent', grupa: 'Czcionki', nazwa: 'Tekst wyróżniony', opis: 'nagłówki, nazwy, linki (dziś fioletowy)', dom: '#A7A7E1' },
  { k: 'tekstSzary', grupa: 'Czcionki', nazwa: 'Tekst przygaszony', opis: 'daty, podpowiedzi, liczniki', dom: '#9CA3AF' },
  { k: 'ramki', grupa: 'Obramowania i linie', nazwa: 'Ramki', opis: 'ramki pól, kafelków i przycisków', dom: '#A7A7E1' },
  { k: 'linie', grupa: 'Obramowania i linie', nazwa: 'Cienkie linie', opis: 'separatory i delikatne ramki', dom: '#423B49' },
  { k: 'pasekAkcent', grupa: 'Obramowania i linie', nazwa: 'Linia pod górnym paskiem', opis: 'też przyciski w pasku po najechaniu', dom: '#7272B0' },
  { k: 'kafelki', grupa: 'Kafelki i przyciski', nazwa: 'Kafelki, pola i przyciski', opis: 'tło przycisków, pól tekstowych i kart', dom: '#423B49' },
  { k: 'tekstPrzyciskow', grupa: 'Kafelki i przyciski', nazwa: 'Tekst przycisków', opis: 'biały tekst na przyciskach i w pasku', dom: '#FFFFFF' },
  { k: 'podswietlenie', grupa: 'Podświetlenia', nazwa: 'Tło podświetlenia', opis: 'przycisk po najechaniu, wybrana opcja', dom: '#A7A7E1' },
  { k: 'tekstPodswietlenia', grupa: 'Podświetlenia', nazwa: 'Tekst na podświetleniu', opis: 'tekst na podświetlonym tle', dom: '#000000' },
];
const WYG_DOMYSLNE = Object.fromEntries(WYG_KOLORY.map((x) => [x.k, x.dom]));

// gotowe motywy (klucz -> kolory; brakujące klucze biorą wartość domyślną)
const WYG_GOTOWE = [
  { id: 'domyslny', nazwa: 'Domyślny', kolory: {} },
  { id: 'jasny', nazwa: 'Jasny', kolory: {
    tlo: '#F4F5F7', pasek: '#E3E6EE', tekst: '#1F2328', tekstAkcent: '#4F4FC4', tekstSzary: '#6B7280',
    ramki: '#5B5BD6', linie: '#D0D4DC', pasekAkcent: '#5B5BD6', kafelki: '#FFFFFF', tekstPrzyciskow: '#1F2328',
    podswietlenie: '#5B5BD6', tekstPodswietlenia: '#FFFFFF' } },
  { id: 'morski', nazwa: 'Morski', kolory: {
    tlo: '#06141B', pasek: '#0B2530', tekst: '#E0F2F1', tekstAkcent: '#4FD1C5', tekstSzary: '#8AA8A8',
    ramki: '#4FD1C5', linie: '#1E3A44', pasekAkcent: '#2C7A7B', kafelki: '#12303A', tekstPrzyciskow: '#E0F2F1',
    podswietlenie: '#4FD1C5', tekstPodswietlenia: '#06141B' } },
  { id: 'terminal', nazwa: 'Zielony terminal', kolory: {
    tlo: '#000000', pasek: '#001A00', tekst: '#33FF66', tekstAkcent: '#00FF41', tekstSzary: '#1F9E3F',
    ramki: '#00FF41', linie: '#0F3D1A', pasekAkcent: '#00B32C', kafelki: '#0A1F0F', tekstPrzyciskow: '#33FF66',
    podswietlenie: '#00FF41', tekstPodswietlenia: '#000000' } },
  { id: 'bursztyn', nazwa: 'Bursztyn', kolory: {
    tlo: '#120D08', pasek: '#1E150C', tekst: '#F3E9DC', tekstAkcent: '#F0B35A', tekstSzary: '#A8957F',
    ramki: '#F0B35A', linie: '#3A2C1E', pasekAkcent: '#C7852F', kafelki: '#2A1F14', tekstPrzyciskow: '#F3E9DC',
    podswietlenie: '#F0B35A', tekstPodswietlenia: '#120D08' } },
  { id: 'kontrast', nazwa: 'Wysoki kontrast', kolory: {
    tlo: '#000000', pasek: '#000000', tekst: '#FFFFFF', tekstAkcent: '#FFFF00', tekstSzary: '#D0D0D0',
    ramki: '#FFFF00', linie: '#FFFFFF', pasekAkcent: '#FFFF00', kafelki: '#1A1A1A', tekstPrzyciskow: '#FFFFFF',
    podswietlenie: '#FFFF00', tekstPodswietlenia: '#000000' } },
];

// ===== 1. podmiana kolorów w arkuszach na zmienne =====

// który kolor z CSS staje się którą zmienną, zależnie od rodzaju właściwości
const WYG_MAPA = {
  tlo: { '080a0f': 'tlo', '0a1123': 'pasek', '423b49': 'kafelki', 'a7a7e1': 'podswietlenie',
    '7272b0': 'pasekAkcent', 'e5e7eb': 'tekst', '9ca3af': 'tekstSzary' },
  tekst: { 'e5e7eb': 'tekst', 'ffffff': 'tekstPrzyciskow', 'a7a7e1': 'tekstAkcent', '9ca3af': 'tekstSzary',
    '000000': 'tekstPodswietlenia', '080a0f': 'tekstPodswietlenia', '423b49': 'linie', '7272b0': 'pasekAkcent' },
  ramka: { 'a7a7e1': 'ramki', '423b49': 'linie', '7272b0': 'pasekAkcent', '080a0f': 'tlo',
    '9ca3af': 'tekstSzary', 'e5e7eb': 'tekst' },
};
// reguły pomijane: konsola Admin ma własne kolory (/color)
const WYG_POMIN = /adTerminal|adMatrix|adProbka/;
const WYG_WZOR = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b|\b(?:black|white)\b/g;

let wygPrzerobiono = 0;   // ile wartości w arkuszach zamieniono na zmienne (do testów)

function wygRodzaj(wlasciwosc) {
  if (wlasciwosc.startsWith('--')) return null;
  if (wlasciwosc === 'background-color' || wlasciwosc === 'background-image' || wlasciwosc === 'accent-color'
    || wlasciwosc === 'scrollbar-color') return 'tlo';
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color$/.test(wlasciwosc)
    || wlasciwosc === 'outline-color' || wlasciwosc === 'box-shadow' || wlasciwosc === 'column-rule-color') return 'ramka';
  if (wlasciwosc === 'color' || wlasciwosc === 'caret-color' || wlasciwosc === 'text-decoration-color'
    || wlasciwosc === 'fill' || wlasciwosc === 'stroke' || wlasciwosc === 'text-shadow'
    || wlasciwosc === '-webkit-text-fill-color') return 'tekst';
  return null;
}

// tekst koloru z CSS -> { hex: 'rrggbb', a: 0..1 } albo null
function wygParsuj(t) {
  const s = t.toLowerCase();
  if (s === 'black') return { hex: '000000', a: 1 };
  if (s === 'white') return { hex: 'ffffff', a: 1 };
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return { hex: h.slice(0, 6), a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  const hex = [m[1], m[2], m[3]].map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('');
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : Number(m[4]);
  return { hex, a };
}

function wygRgb(hex) {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function wygProcent(x) {
  return Math.round(x * 1000) / 10 + '%';
}

// ciemne szarości (np. #11131A) liczone jako mieszanka tła i tekstu, żeby pasowały do motywu
function wygPochodny(hex, tloEl) {
  const c = wygRgb(hex), tlo = wygRgb('080a0f'), tekst = wygRgb('e5e7eb');
  const t = c.reduce((s, x, i) => s + (x - tlo[i]) / (tekst[i] - tlo[i]), 0) / 3;
  if (t <= 0.005 || t > 0.2) return null;
  const blad = Math.max(...c.map((x, i) => Math.abs(tlo[i] + t * (tekst[i] - tlo[i]) - x)));
  if (blad > 6) return null;
  return 'color-mix(in srgb, var(--wyg-tekst) ' + wygProcent(t) + ', var(--wyg-' + (tloEl ? 'tloEl' : 'tlo') + '))';
}

// Tło zwykłych elementów idzie przez --wyg-tloEl i --wyg-kafelkiEl: przy grafice tła tloEl jest
// przezroczyste (grafika prześwituje), a kafelkiEl ma wybrane krycie. Okienka, menu, listy i dymki
// (WYG_WYSKAKUJACE w selektorze albo position: absolute/fixed w tej samej regule) zostają pełne.
const WYG_WYSKAKUJACE = /dialog|[Mm]enu|Okno|Dymek|Powiadom|katLista|backdrop|Podglad|Przymiarka/;

function wygZamienKolor(token, rodzaj, pelne) {
  const k = wygParsuj(token);
  if (!k) return token;
  let klucz = WYG_MAPA[rodzaj][k.hex];
  if (rodzaj === 'tlo' && !pelne && (klucz === 'tlo' || klucz === 'kafelki')) klucz += 'El';
  let wynik = klucz ? 'var(--wyg-' + klucz + ')' : (rodzaj !== 'tekst' ? wygPochodny(k.hex, rodzaj === 'tlo' && !pelne) : null);
  if (!wynik) return token;
  if (k.a < 1) wynik = 'color-mix(in srgb, ' + wynik + ' ' + wygProcent(k.a) + ', transparent)';
  return wynik;
}

function wygPrzerobStyl(styl, pelne) {
  const zmiany = [];
  let kafelek = false;
  for (let i = 0; i < styl.length; i++) {
    const p = styl[i];
    const rodzaj = wygRodzaj(p);
    if (!rodzaj) continue;
    const v = styl.getPropertyValue(p);
    if (!v || v.includes('var(')) continue;
    const nowa = v.replace(WYG_WZOR, (t) => wygZamienKolor(t, rodzaj, pelne));
    if (nowa !== v) zmiany.push([p, nowa, styl.getPropertyPriority(p)]);
    if (p === 'background-color' && nowa.includes('--wyg-kafelkiEl')) kafelek = true;
  }
  zmiany.forEach(([p, v, waga]) => { styl.setProperty(p, v, waga); wygPrzerobiono++; });
  // kafelki „szklane”: rozmycie tła pod kafelkiem (--wyg-szklo = none, gdy wyłączone)
  if (kafelek && !styl.getPropertyValue('backdrop-filter')) styl.setProperty('backdrop-filter', 'var(--wyg-szklo)');
}

function wygPrzerobReguly(reguly) {
  for (const r of reguly) {
    if (r.style && !(r.selectorText && WYG_POMIN.test(r.selectorText))) {
      const pelne = WYG_WYSKAKUJACE.test(r.selectorText || '') || ['absolute', 'fixed'].includes(r.style.position);
      wygPrzerobStyl(r.style, pelne);
    }
    if (r.cssRules) wygPrzerobReguly(r.cssRules);   // @media, @supports, @keyframes, zagnieżdżone
  }
}

function wygPrzerobArkusze() {
  for (const arkusz of document.styleSheets) {
    let reguly;
    try { reguly = arkusz.cssRules; } catch (e) { continue; }   // arkusz z innej domeny
    try { wygPrzerobReguly(reguly); } catch (e) { console.warn('Wygląd: arkusz', arkusz.href, e); }
  }
}

// ===== 2. stosowanie motywu =====

function wygPoprawny(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex);
}

function wygNormalizujHex(t) {
  let s = String(t || '').trim();
  if (!s.startsWith('#')) s = '#' + s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) s = '#' + s.slice(1).split('').map((c) => c + c).join('');
  return wygPoprawny(s) ? s.toUpperCase() : null;
}

// tylko znane klucze i poprawne kolory; brakujące = domyślne
function wygPelne(kolory) {
  const w = { ...WYG_DOMYSLNE };
  if (kolory && typeof kolory === 'object') {
    WYG_KOLORY.forEach(({ k }) => { if (wygPoprawny(kolory[k])) w[k] = kolory[k].toUpperCase(); });
  }
  return w;
}

// tylko kolory różne od domyślnych (tak zapisujemy)
function wygRoznice(kolory) {
  const p = wygPelne(kolory);
  const w = {};
  WYG_KOLORY.forEach(({ k, dom }) => { if (p[k] !== dom) w[k] = p[k]; });
  return w;
}

// ----- grafika tła -----
// { src, dopasowanie, polozenie, nakladka 0-90, rozmycie 0-20, nieruchoma, kafelki, krycie 30-100 }
const WYG_GRAFIKA_DOM = { dopasowanie: 'wypelnij', polozenie: 'srodek', nakladka: 40, rozmycie: 0, nieruchoma: true, kafelki: 'przezroczyste', krycie: 80 };
const WYG_DOPASOWANIA = { wypelnij: 'cover', dopasuj: 'contain', rozciagnij: '100% 100%', kafelki: 'auto' };
const WYG_POLOZENIA = { srodek: 'center', gora: 'center top', dol: 'center bottom' };
const WYG_KAFELKI = ['pelne', 'przezroczyste', 'szklane'];
const WYG_GRAFIKA_MAX = 850000;                 // znaków w data URL (baza przyjmie do 900 000 z opcjami)
const WYG_GRAFIKA_CACHE = 'zenithMotywGrafika'; // localStorage: { zrodlo, src } obrazka z pliku (nie idzie na konto)

function wygPoprawneZrodlo(src) {
  if (typeof src !== 'string' || !src || src.length > WYG_GRAFIKA_MAX) return false;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src)) return true;
  try { const u = new URL(src); return u.protocol === 'https:' && src.length <= 2000; } catch (e) { return false; }
}

function wygLiczba(v, min, max, dom) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dom;
}

// poprawna grafika (z obrazkiem) albo null
function wygGrafikaNorm(g) {
  if (!g || typeof g !== 'object' || !wygPoprawneZrodlo(g.src)) return null;
  const d = WYG_GRAFIKA_DOM;
  return {
    src: g.src,
    dopasowanie: WYG_DOPASOWANIA[g.dopasowanie] ? g.dopasowanie : d.dopasowanie,
    polozenie: WYG_POLOZENIA[g.polozenie] ? g.polozenie : d.polozenie,
    nakladka: wygLiczba(g.nakladka, 0, 90, d.nakladka),
    rozmycie: wygLiczba(g.rozmycie, 0, 20, d.rozmycie),
    nieruchoma: g.nieruchoma === undefined ? d.nieruchoma : !!g.nieruchoma,
    kafelki: WYG_KAFELKI.includes(g.kafelki) ? g.kafelki : d.kafelki,
    krycie: wygLiczba(g.krycie, 30, 100, d.krycie),
  };
}

// adres do CSS url("..."): znaki, które mogłyby zamknąć napis, zakodowane
function wygUrlCss(src) {
  return 'url("' + src.replace(/["'\\\n\r\t()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) + '")';
}

function wygWarstwy() {
  let g = el('wygGrafika');
  if (!g) {
    g = document.createElement('div');
    g.id = 'wygGrafika';
    const n = document.createElement('div');
    n.id = 'wygNakladka';
    g.setAttribute('aria-hidden', 'true');
    n.setAttribute('aria-hidden', 'true');
    document.body.prepend(g, n);
  }
  return [g, el('wygNakladka')];
}

function wygZastosuj(kolory, grafika) {
  const p = wygPelne(kolory);
  const root = document.documentElement;
  const s = root.style;
  WYG_KOLORY.forEach(({ k }) => s.setProperty('--wyg-' + k, p[k]));
  const g = wygGrafikaNorm(grafika);
  root.classList.toggle('wygZGrafika', !!g);
  root.classList.toggle('wygGrafikaPrzewijana', !!g && !g.nieruchoma);
  if (g) {
    root.dataset.wygKafelki = g.kafelki;
    const [w, n] = wygWarstwy();
    w.hidden = n.hidden = false;
    w.style.backgroundImage = wygUrlCss(g.src);
    w.style.backgroundSize = WYG_DOPASOWANIA[g.dopasowanie];
    w.style.backgroundRepeat = g.dopasowanie === 'kafelki' ? 'repeat' : 'no-repeat';
    w.style.backgroundPosition = WYG_POLOZENIA[g.polozenie];
    w.style.filter = g.rozmycie ? 'blur(' + g.rozmycie + 'px)' : '';
    w.style.inset = g.rozmycie ? -(g.rozmycie * 2) + 'px' : '';   // rozmyte brzegi poza ekranem
    n.style.opacity = String(g.nakladka / 100);
    s.setProperty('--wyg-tloEl', 'transparent');
    s.setProperty('--wyg-kafelkiEl', g.kafelki === 'pelne' ? 'var(--wyg-kafelki)'
      : 'color-mix(in srgb, var(--wyg-kafelki) ' + g.krycie + '%, transparent)');
    s.setProperty('--wyg-szklo', g.kafelki === 'szklane' ? 'blur(10px)' : 'none');
  } else {
    delete root.dataset.wygKafelki;
    const w = el('wygGrafika');
    if (w) { w.hidden = true; el('wygNakladka').hidden = true; w.style.backgroundImage = ''; }
    s.setProperty('--wyg-tloEl', 'var(--wyg-tlo)');
    s.setProperty('--wyg-kafelkiEl', 'var(--wyg-kafelki)');
    s.setProperty('--wyg-szklo', 'none');
  }
  // pasek przeglądarki na telefonie
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.append(meta); }
  meta.content = p.pasek;
}

function wygCzytajCache() {
  try { return JSON.parse(localStorage.getItem(WYG_GRAFIKA_CACHE) || 'null'); } catch (e) { return null; }
}

function wygZapiszCache(zrodlo, src) {
  try { localStorage.setItem(WYG_GRAFIKA_CACHE, JSON.stringify({ zrodlo, src })); }
  catch (e) { console.warn('Wygląd: nie zmieściła się kopia grafiki tła', e); }
}

// Aktywny motyw. Obrazek z pliku nie mieści się w ustawieniach na koncie (limit 20 KB), więc w
// zenithMotyw jest tylko { ...opcje, dane: true }, a obrazek w kopii zenithMotywGrafika albo w tabeli motywy.
function wygAktywny() {
  try {
    const m = JSON.parse(localStorage.getItem(WYG_KLUCZ) || 'null');
    if (m && typeof m === 'object') {
      const zrodlo = String(m.zrodlo || '');
      let grafika = null;
      let czekaGrafika = false;
      if (m.grafika && typeof m.grafika === 'object') {
        let src = m.grafika.src;
        if (m.grafika.dane) {
          const c = wygCzytajCache();
          src = c && c.zrodlo === zrodlo ? c.src : null;
          czekaGrafika = !src;
        }
        grafika = wygGrafikaNorm({ ...m.grafika, src });
      }
      return { nazwa: String(m.nazwa || 'Własny'), zrodlo, kolory: wygPelne(m.kolory), grafika, czekaGrafika };
    }
  } catch (e) { /* zły zapis = domyślny */ }
  return { nazwa: 'Domyślny', zrodlo: 'gotowy:domyslny', kolory: wygPelne({}), grafika: null, czekaGrafika: false };
}

// ustawia motyw jako mój wygląd (zapis w localStorage, a ustawienia.js wyśle go na konto)
function wygUstawAktywny(nazwa, zrodlo, kolory, grafika) {
  const roznice = wygRoznice(kolory);
  const g = wygGrafikaNorm(grafika);
  if (zrodlo === 'gotowy:domyslny' && !g) localStorage.removeItem(WYG_KLUCZ);
  else {
    const zapis = { nazwa, zrodlo, kolory: roznice };
    if (g) {
      if (g.src.startsWith('data:')) { wygZapiszCache(zrodlo, g.src); zapis.grafika = { ...g, src: null, dane: true }; }
      else zapis.grafika = g;
    }
    localStorage.setItem(WYG_KLUCZ, JSON.stringify(zapis));
  }
  wygPrzymiarka = null;
  wygPokazPrzymiarke();
  wygZastosuj(roznice, g);
  wygRysujListe();
}

// obrazek aktywnego motywu, którego nie ma w kopii na tym urządzeniu: pobierz z tabeli motywy
async function wygDociagnijGrafike() {
  const akt = wygAktywny();
  if (!akt.czekaGrafika) return;
  const id = Number(akt.zrodlo.split(':')[1]);
  if (!id || typeof db === 'undefined') return;
  try {
    const { data, error } = await db.from('motywy').select('grafika').eq('id', id).maybeSingle();
    if (error || !data) return;
    const g = wygGrafikaNorm(data.grafika);
    if (!g || !g.src.startsWith('data:')) return;
    wygZapiszCache(akt.zrodlo, g.src);
    if (!wygPrzymiarka && !wygEdycja) { const a = wygAktywny(); wygZastosuj(a.kolory, a.grafika); }
  } catch (e) { console.warn('Wygląd: pobranie grafiki tła', e); }
}

// wywoływane przez ustawienia.js, gdy motyw zmienił się w innej karcie albo na innym urządzeniu
function wygWczytajAktywny() {
  if (wygPrzymiarka || wygEdycja) return;   // nie psuj trwającego podglądu
  const a = wygAktywny();
  wygZastosuj(a.kolory, a.grafika);
  if (a.czekaGrafika) wygDociagnijGrafike();
  if (el('uzWyglad') && !el('uzWyglad').hidden) wygRysujListe();
}

// start: zmienne + podmiana arkuszy
(function wygStart() {
  const a = wygAktywny();
  wygZastosuj(a.kolory, a.grafika);
  wygPrzerobArkusze();
  if (a.czekaGrafika) setTimeout(wygDociagnijGrafike, 0);
})();

// ===== 3. edytor i listy (Użytkownicy → Wygląd) =====

let wygMoje = [];            // moje motywy z bazy: { id, nazwa, kolory, widoczny, grafika }
let wygBrakTabeli = false;   // sql/uzytkownicy/motywy.sql nieuruchomiony
let wygBrakGrafiki = false;  // tabela jest, ale bez kolumny grafika (stara wersja motywy.sql)
let wygEdycja = null;        // { id (null = nowy), nazwa, kolory, widoczny, grafika }
let wygPrzymiarka = null;    // przymierzany motyw: { nazwa, autor, kolory, grafika, zrodlo }

function wygEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

function wygBtn(tekst, onclick, klasa = 'btn') {
  const b = wygEl('button', klasa, tekst);
  b.type = 'button';
  b.addEventListener('click', onclick);
  return b;
}

function wygBlad(tekst, id = 'wygBlad') {
  const p = el(id);
  if (!p) return;
  p.textContent = tekst || '';
  p.hidden = !tekst;
}

function wygBrakKolumnyGrafiki(error) {
  return !!error && /grafika/.test(error.message || '');
}

function wygBrakTabeliBlad(error) {
  if (wygBrakKolumnyGrafiki(error)) return false;
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /motywy/.test(error.message || '') && /exist|find|schema/i.test(error.message || ''));
}

const WYG_SQL = 'Własne motywy wymagają tabeli w bazie: uruchom sql/uzytkownicy/motywy.sql (Supabase → SQL Editor). Gotowe motywy działają bez niej.';
const WYG_SQL_GRAFIKA = 'Grafika tła wymaga nowej wersji tabeli: uruchom jeszcze raz sql/uzytkownicy/motywy.sql (Supabase → SQL Editor). Kolory działają bez tego.';

// motywy z tabeli; gdy brak kolumny grafika, pobiera bez niej
async function wygPobierzMotywy(filtr) {
  const pola = 'id, nazwa, kolory, widoczny, created_at';
  let w = await filtr(db.from('motywy').select(pola + (wygBrakGrafiki ? '' : ', grafika')));
  if (w.error && wygBrakKolumnyGrafiki(w.error)) {
    wygBrakGrafiki = true;
    w = await filtr(db.from('motywy').select(pola));
  }
  if (!w.error) w.data = (w.data || []).map((m) => ({ ...m, kolory: wygPelne(m.kolory), grafika: wygGrafikaNorm(m.grafika) }));
  return w;
}

function wygTaSamaGrafika(a, b) {
  return JSON.stringify(a || null) === JSON.stringify(b || null);
}

async function wygWczytajMoje() {
  const { data, error } = await wygPobierzMotywy((q) => q.eq('user_id', mojeId).order('created_at'));
  if (error) {
    wygBrakTabeli = wygBrakTabeliBlad(error);
    wygBlad(wygBrakTabeli ? WYG_SQL : 'Nie udało się wczytać motywów: ' + error.message);
    wygMoje = [];
    return false;
  }
  wygBrakTabeli = false;
  wygBlad(wygBrakGrafiki ? WYG_SQL_GRAFIKA : '');
  wygMoje = data;
  // aktywny motyw z mojej listy zmieniony na innym urządzeniu: weź nowe kolory i grafikę
  const akt = wygAktywny();
  const m = akt.zrodlo.startsWith('moj:') && wygMoje.find((x) => 'moj:' + x.id === akt.zrodlo);
  if (m && !wygPrzymiarka && !wygEdycja && (m.nazwa !== akt.nazwa || JSON.stringify(m.kolory) !== JSON.stringify(akt.kolory)
    || (!wygBrakGrafiki && !wygTaSamaGrafika(m.grafika, akt.grafika)))) {
    wygUstawAktywny(m.nazwa, akt.zrodlo, m.kolory, wygBrakGrafiki ? akt.grafika : m.grafika);
  }
  return true;
}

async function wczytajWyglad() {
  wygRysujListe();
  await wygWczytajMoje();
  wygRysujListe();
}

// miniatura motywu: tło (z grafiką), kafelek z ramką, tekst i podświetlony przycisk
function wygMiniatura(kolory, grafika) {
  const p = wygPelne(kolory);
  const g = wygGrafikaNorm(grafika);
  const m = wygEl('div', 'wygMini' + (g ? ' zGrafika' : ''));
  m.setAttribute('aria-hidden', 'true');
  m.style.backgroundColor = p.tlo;
  m.style.borderColor = p.linie;
  if (g) {
    m.style.backgroundImage = wygUrlCss(g.src);
    m.style.backgroundSize = g.dopasowanie === 'kafelki' ? 'auto' : WYG_DOPASOWANIA[g.dopasowanie];
    m.style.backgroundPosition = WYG_POLOZENIA[g.polozenie];
    m.style.backgroundRepeat = g.dopasowanie === 'kafelki' ? 'repeat' : 'no-repeat';
  }
  const pasek = wygEl('span', 'wygMiniPasek');
  pasek.style.backgroundColor = p.pasek;
  pasek.style.borderBottomColor = p.pasekAkcent;
  const kafel = wygEl('span', 'wygMiniKafel');
  kafel.style.backgroundColor = g && g.kafelki !== 'pelne'
    ? 'color-mix(in srgb, ' + p.kafelki + ' ' + g.krycie + '%, transparent)' : p.kafelki;
  kafel.style.borderColor = p.ramki;
  const t1 = wygEl('span', 'wygMiniTytul', 'Aa');
  t1.style.color = p.tekstAkcent;
  const t2 = wygEl('span', 'wygMiniTekst', 'tekst');
  t2.style.color = p.tekst;
  const t3 = wygEl('span', 'wygMiniSzary', 'data');
  t3.style.color = p.tekstSzary;
  kafel.append(t1, t2, t3);
  const przycisk = wygEl('span', 'wygMiniPrzycisk', 'OK');
  przycisk.style.backgroundColor = p.podswietlenie;
  przycisk.style.color = p.tekstPodswietlenia;
  m.append(pasek, kafel, przycisk);
  return m;
}

function wygKarta(nazwa, kolory, opcje = {}) {
  const karta = wygEl('div', 'wygMotyw' + (opcje.uzywany ? ' uzywany' : ''));
  const gora = wygEl('div', 'wygMotywGora');
  gora.append(wygEl('span', 'wygMotywNazwa', nazwa));
  if (opcje.uzywany) gora.append(wygEl('span', 'wygUzywany', '✓ używany'));
  if (opcje.grafika) gora.append(wygEl('span', 'wygZGrafikaZnak', '🖼 grafika'));
  if (opcje.ukryty) gora.append(wygEl('span', 'wygUkryty', 'tylko dla mnie'));
  karta.append(wygMiniatura(kolory, opcje.grafika), gora);
  const akcje = wygEl('div', 'wygMotywAkcje');
  (opcje.przyciski || []).forEach((b) => akcje.append(b));
  karta.append(akcje);
  return karta;
}

function wygRysujListe() {
  const gotowe = el('wygGotowe');
  if (!gotowe) return;
  const akt = wygAktywny();
  el('wygAktywnyInfo').textContent = 'Teraz używasz: ' + akt.nazwa
    + (akt.zrodlo.startsWith('cudzy:') ? ' (motyw innej osoby)' : '');

  gotowe.replaceChildren(...WYG_GOTOWE.map((g) => {
    const zrodlo = 'gotowy:' + g.id;
    return wygKarta(g.nazwa, g.kolory, {
      uzywany: akt.zrodlo === zrodlo,
      przyciski: [
        wygBtn('Ustaw', () => wygUstawAktywny(g.nazwa, zrodlo, g.kolory, null)),
        wygBtn('Na podstawie…', () => wygOtworzEdytor({ nazwa: g.nazwa === 'Domyślny' ? 'Mój motyw' : g.nazwa + ' (mój)', kolory: g.kolory })),
      ],
    });
  }));

  const moje = el('wygMoje');
  moje.replaceChildren();
  if (wygBrakTabeli) { moje.append(wygEl('p', 'wygPusto', 'Brak tabeli motywów (patrz komunikat wyżej).')); return; }
  if (!wygMoje.length) moje.append(wygEl('p', 'wygPusto', 'Nie masz jeszcze własnych motywów. Kliknij „+ Nowy motyw” albo „Na podstawie…” przy gotowym.'));
  wygMoje.forEach((m) => {
    const zrodlo = 'moj:' + m.id;
    moje.append(wygKarta(m.nazwa, m.kolory, {
      uzywany: akt.zrodlo === zrodlo,
      ukryty: !m.widoczny,
      grafika: m.grafika,
      przyciski: [
        wygBtn('Ustaw', () => wygUstawAktywny(m.nazwa, zrodlo, m.kolory, m.grafika)),
        wygBtn('Edytuj', () => wygOtworzEdytor(m)),
        wygBtn('Duplikuj', () => wygOtworzEdytor({ ...m, id: null, nazwa: (m.nazwa + ' (kopia)').slice(0, WYG_MAX_NAZWA) })),
        wygBtn('Eksport', (e) => wygEksport(m, e.currentTarget)),
        wygBtn('Usuń', () => wygUsun(m), 'btn-usun'),
      ],
    }));
  });
}

// --- edytor ---

function wygPodgladEdycji() {
  if (wygEdycja) wygZastosuj(wygEdycja.kolory, wygEdycja.grafika);
}

function wygOtworzEdytor(m) {
  if (wygBrakTabeli) { wygBlad(WYG_SQL); return; }
  const widoczny = m.widoczny === undefined ? true : m.widoczny;
  wygEdycja = { id: m.id || null, nazwa: m.nazwa, kolory: wygPelne(m.kolory), widoczny, grafika: wygGrafikaNorm(m.grafika) };
  el('wygLista').hidden = true;
  el('wygEdytor').hidden = false;
  el('wygEdTytul').textContent = wygEdycja.id ? 'Edytuj motyw' : 'Nowy motyw';
  el('wygEdNazwa').value = m.nazwa;
  el('wygEdWidoczny').checked = widoczny;
  el('wygGrafLink').value = '';
  wygBlad('', 'wygEdBlad');
  wygBlad('', 'wygGrafBlad');
  wygRysujEdytor();
  wygRysujGrafike();
  wygPodgladEdycji();
  el('wygEdNazwa').focus();
}

function wygRysujEdytor() {
  const kontener = el('wygEdKolory');
  kontener.replaceChildren();
  const grupy = [...new Set(WYG_KOLORY.map((x) => x.grupa))];
  grupy.forEach((g) => {
    const fs = wygEl('fieldset', 'wygGrupa');
    fs.append(wygEl('legend', null, g));
    WYG_KOLORY.filter((x) => x.grupa === g).forEach((def) => {
      const wiersz = wygEl('div', 'wygKolor');
      wiersz.dataset.klucz = def.k;
      const pole = wygEl('input', 'wygKolorPole');
      pole.type = 'color';
      pole.id = 'wygKolor-' + def.k;
      const hex = wygEl('input', 'wygKolorHex');
      hex.type = 'text';
      hex.maxLength = 7;
      hex.spellcheck = false;
      hex.autocomplete = 'off';
      hex.setAttribute('aria-label', def.nazwa + ': kod koloru');
      const etykieta = wygEl('label', 'wygKolorNazwa', def.nazwa);
      etykieta.htmlFor = pole.id;
      const opis = wygEl('span', 'wygKolorOpis', def.opis);
      const reset = wygBtn('↺', () => ustaw(def.dom), 'btn wygKolorReset');
      reset.title = 'Przywróć domyślny (' + def.dom + ')';
      reset.setAttribute('aria-label', def.nazwa + ': przywróć domyślny');
      const ustaw = (v, zPola) => {
        const n = wygNormalizujHex(v);
        if (!n) { hex.classList.add('zly'); return; }
        hex.classList.remove('zly');
        wygEdycja.kolory[def.k] = n;
        if (zPola !== 'pole') pole.value = n.toLowerCase();
        if (zPola !== 'hex') hex.value = n;
        reset.disabled = n === def.dom;
        wygPodgladEdycji();
      };
      pole.addEventListener('input', () => ustaw(pole.value, 'pole'));
      hex.addEventListener('input', () => { if (wygNormalizujHex(hex.value) || hex.value.length >= 7) ustaw(hex.value, 'hex'); });
      hex.addEventListener('change', () => ustaw(hex.value));
      const teksty = wygEl('div', 'wygKolorTeksty');
      teksty.append(etykieta, opis);
      wiersz.append(pole, hex, teksty, reset);
      fs.append(wiersz);
      ustaw(wygEdycja.kolory[def.k]);
    });
    kontener.append(fs);
  });
}

// --- grafika tła w edytorze ---

// pola opcji grafiki: id -> [klucz, rodzaj]
const WYG_POLA_GRAFIKI = {
  wygGrafDopasowanie: ['dopasowanie', 'tekst'], wygGrafPolozenie: ['polozenie', 'tekst'],
  wygGrafNakladka: ['nakladka', 'liczba'], wygGrafRozmycie: ['rozmycie', 'liczba'],
  wygGrafNieruchoma: ['nieruchoma', 'check'], wygGrafKafelki: ['kafelki', 'tekst'], wygGrafKrycie: ['krycie', 'liczba'],
};

function wygRysujGrafike() {
  const g = wygEdycja && wygEdycja.grafika;
  el('wygGrafOpcje').hidden = !g;
  el('wygGrafUsun').hidden = !g;
  el('wygGrafPodglad').hidden = !g;
  el('wygGrafBrak').hidden = !!g;
  if (!g) return;
  el('wygGrafPodglad').style.backgroundImage = wygUrlCss(g.src);
  el('wygGrafInfo').textContent = g.src.startsWith('data:')
    ? 'Plik z dysku (' + Math.round(g.src.length * 0.75 / 1024) + ' KB po zmniejszeniu)'
    : 'Link: ' + g.src;
  Object.entries(WYG_POLA_GRAFIKI).forEach(([id, [klucz, rodzaj]]) => {
    const pole = el(id);
    if (rodzaj === 'check') pole.checked = g[klucz];
    else pole.value = String(g[klucz]);
  });
  el('wygGrafNakladkaWart').textContent = g.nakladka + '%';
  el('wygGrafRozmycieWart').textContent = g.rozmycie + ' px';
  el('wygGrafKrycieWart').textContent = g.krycie + '%';
  el('wygGrafKrycieL').hidden = g.kafelki === 'pelne';
}

function wygUstawGrafike(src) {
  const stara = (wygEdycja && wygEdycja.grafika) || WYG_GRAFIKA_DOM;
  const g = wygGrafikaNorm({ ...stara, src });
  if (!g) { wygBlad('Ten obrazek się nie nadaje.', 'wygGrafBlad'); return; }
  wygEdycja.grafika = g;
  wygBlad('', 'wygGrafBlad');
  wygRysujGrafike();
  wygPodgladEdycji();
}

function wygZmienOpcjeGrafiki(id) {
  if (!wygEdycja || !wygEdycja.grafika) return;
  const [klucz, rodzaj] = WYG_POLA_GRAFIKI[id];
  const pole = el(id);
  const v = rodzaj === 'check' ? pole.checked : rodzaj === 'liczba' ? Number(pole.value) : pole.value;
  wygEdycja.grafika = wygGrafikaNorm({ ...wygEdycja.grafika, [klucz]: v });
  wygRysujGrafike();
  wygPodgladEdycji();
}

// obrazek z pliku: zmniejszony w przeglądarce (najdłuższy bok 1920 px, potem 1280 px) do JPEG
function wygWczytajObraz(plik) {
  return new Promise((ok, zle) => {
    const adres = URL.createObjectURL(plik);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(adres); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(adres); zle(new Error('obraz')); };
    img.src = adres;
  });
}

async function wygZmniejszObraz(plik, kolorTla) {
  const img = await wygWczytajObraz(plik);
  for (const bok of [1920, 1280, 960]) {
    const skala = Math.min(1, bok / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * skala));
    c.height = Math.max(1, Math.round(img.naturalHeight * skala));
    const ctx = c.getContext('2d');
    ctx.fillStyle = kolorTla;                 // przezroczyste miejsca PNG w kolorze tła motywu
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    for (const jakosc of [0.82, 0.72, 0.6]) {
      const dane = c.toDataURL('image/jpeg', jakosc);
      if (dane.length <= WYG_GRAFIKA_MAX) return dane;
    }
  }
  throw new Error('za duży');
}

async function wygWybranoPlik() {
  const pole = el('wygGrafPlik');
  const plik = pole.files && pole.files[0];
  pole.value = '';
  if (!plik || !wygEdycja) return;
  if (!/^image\//.test(plik.type)) { wygBlad('To nie jest obrazek.', 'wygGrafBlad'); return; }
  if (plik.size > 40 * 1024 * 1024) { wygBlad('Plik jest za duży (maks. 40 MB).', 'wygGrafBlad'); return; }
  wygBlad('Zmniejszam obrazek…', 'wygGrafBlad');
  try {
    const dane = await wygZmniejszObraz(plik, wygEdycja.kolory.tlo);
    if (wygEdycja) wygUstawGrafike(dane);
  } catch (e) {
    wygBlad('Nie udało się wczytać obrazka' + (e.message === 'za duży' ? ' (za duży nawet po zmniejszeniu).' : '.'), 'wygGrafBlad');
  }
}

function wygUzyjLinku() {
  if (!wygEdycja) return;
  let adres = el('wygGrafLink').value.trim();
  if (!adres) { el('wygGrafLink').focus(); return; }
  if (!/^[a-z]+:\/\//i.test(adres)) adres = 'https://' + adres;
  if (!wygPoprawneZrodlo(adres)) { wygBlad('Podaj adres obrazka zaczynający się od https://', 'wygGrafBlad'); return; }
  wygBlad('Wczytuję obrazek…', 'wygGrafBlad');
  const img = new Image();
  img.onload = () => { if (wygEdycja) { wygUstawGrafike(adres); el('wygGrafLink').value = ''; } };
  img.onerror = () => wygBlad('Pod tym adresem nie ma obrazka (albo strona nie pozwala go wczytać).', 'wygGrafBlad');
  img.src = adres;
}

function wygUsunGrafike() {
  if (!wygEdycja) return;
  wygEdycja.grafika = null;
  wygBlad('', 'wygGrafBlad');
  wygRysujGrafike();
  wygPodgladEdycji();
}

function wygZamknijEdytor() {
  wygEdycja = null;
  el('wygEdytor').hidden = true;
  el('wygLista').hidden = false;
  const m = wygPrzymiarka || wygAktywny();
  wygZastosuj(m.kolory, m.grafika);
  wygRysujListe();
}

async function wygZapisz(ustawPoZapisie) {
  if (!wygEdycja) return;
  const nazwa = el('wygEdNazwa').value.trim().slice(0, WYG_MAX_NAZWA);
  if (!nazwa) { wygBlad('Podaj nazwę motywu.', 'wygEdBlad'); el('wygEdNazwa').focus(); return; }
  if (wygEdycja.grafika && wygBrakGrafiki) { wygBlad(WYG_SQL_GRAFIKA, 'wygEdBlad'); return; }
  const wiersz = { nazwa, kolory: wygRoznice(wygEdycja.kolory), widoczny: el('wygEdWidoczny').checked };
  if (!wygBrakGrafiki) wiersz.grafika = wygEdycja.grafika || null;
  const zapytanie = wygEdycja.id
    ? db.from('motywy').update(wiersz).eq('id', wygEdycja.id).select('id').single()
    : db.from('motywy').insert(wiersz).select('id').single();
  const { data, error } = await zapytanie;
  if (error) {
    if (wygBrakKolumnyGrafiki(error)) { wygBrakGrafiki = true; wygBlad(WYG_SQL_GRAFIKA, 'wygEdBlad'); return; }
    if (wygBrakTabeliBlad(error)) wygBrakTabeli = true;
    wygBlad(wygBrakTabeli ? WYG_SQL : 'Nie udało się zapisać: ' + error.message, 'wygEdBlad');
    return;
  }
  const id = wygEdycja.id || (data && data.id);
  const kolory = { ...wygEdycja.kolory };
  const grafika = wygEdycja.grafika;
  const akt = wygAktywny();
  wygEdycja = null;
  if (ustawPoZapisie || akt.zrodlo === 'moj:' + id) wygUstawAktywny(nazwa, 'moj:' + id, kolory, grafika);
  await wygWczytajMoje();
  wygZamknijEdytor();
}

async function wygUsun(m) {
  if (!confirm('Usunąć motyw „' + m.nazwa + '”?')) return;
  const { error } = await db.from('motywy').delete().eq('id', m.id);
  if (error) { wygBlad('Nie udało się usunąć: ' + error.message); return; }
  await wygWczytajMoje();
  wygRysujListe();
}

// --- eksport i import ---

function wygTekstEksportu(m) {
  const o = { zenith: 'motyw', nazwa: m.nazwa, kolory: wygPelne(m.kolory) };
  const g = wygGrafikaNorm(m.grafika);
  if (g) o.grafika = g;
  return JSON.stringify(o);
}

async function wygEksport(m, przycisk) {
  const tekst = wygTekstEksportu(m);
  let ok = false;
  try { await navigator.clipboard.writeText(tekst); ok = true; } catch (e) { ok = false; }
  if (!ok) { window.prompt('Skopiuj motyw (Ctrl+C):', tekst); return; }
  if (przycisk) {
    const stary = przycisk.textContent;
    przycisk.textContent = 'Skopiowano ✓';
    setTimeout(() => { przycisk.textContent = stary; }, 1500);
  }
}

function wygPokazImport(pokaz) {
  el('wygImport').hidden = !pokaz;
  wygBlad('', 'wygImportBlad');
  if (pokaz) { el('wygImportTekst').value = ''; el('wygImportTekst').focus(); }
}

// tekst z eksportu -> { nazwa, kolory, grafika } albo komunikat błędu
function wygParsujImport(tekst) {
  let o;
  try { o = JSON.parse(String(tekst || '').trim()); } catch (e) { return { blad: 'To nie jest poprawny motyw (oczekiwany tekst z „Eksport”).' }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { blad: 'To nie jest poprawny motyw.' };
  const kolory = o.kolory && typeof o.kolory === 'object' ? o.kolory : o;
  const znane = WYG_KOLORY.filter(({ k }) => wygNormalizujHex(kolory[k]));
  const grafika = wygGrafikaNorm(o.grafika);
  if (!znane.length && !grafika) return { blad: 'W tekście nie ma żadnego koloru motywu.' };
  const czyste = {};
  znane.forEach(({ k }) => { czyste[k] = wygNormalizujHex(kolory[k]); });
  const nazwa = (typeof o.nazwa === 'string' && o.nazwa.trim() ? o.nazwa.trim() : 'Zaimportowany').slice(0, WYG_MAX_NAZWA);
  return { nazwa, kolory: czyste, grafika };
}

function wygImportuj() {
  const w = wygParsujImport(el('wygImportTekst').value);
  if (w.blad) { wygBlad(w.blad, 'wygImportBlad'); return; }
  wygPokazImport(false);
  wygOtworzEdytor(w);
}

// ===== 4. motywy w profilu innej osoby i przymierzanie =====

async function wygRysujMotywyOsoby(userId) {
  const panel = el('uzMotywyOsoby');
  const lista = el('uzMotywyLista');
  if (!panel || !lista) return;
  lista.replaceChildren();
  panel.hidden = true;
  const { data, error } = await wygPobierzMotywy((q) => q.eq('user_id', userId).eq('widoczny', true).order('created_at'));
  if (error || !data || !data.length || uzOsobaId !== userId) return;
  const autor = (typeof uzStaty !== 'undefined' && (uzStaty.find((x) => x.user_id === userId) || {}).nazwa) || 'ta osoba';
  panel.hidden = false;
  data.forEach((m) => {
    lista.append(wygKarta(m.nazwa, m.kolory, {
      uzywany: wygAktywny().zrodlo === 'cudzy:' + m.id,
      grafika: m.grafika,
      przyciski: [
        wygBtn('Przymierz', () => wygPrzymierz({ nazwa: m.nazwa, autor, kolory: m.kolory, grafika: m.grafika, zrodlo: 'cudzy:' + m.id })),
        wygBtn('Skopiuj do moich', () => wygKopiujDoMoich(m)),
      ],
    }));
  });
}

function wygPrzymierz(motyw) {
  if (wygEdycja) wygZamknijEdytor();
  wygPrzymiarka = motyw;
  wygZastosuj(motyw.kolory, motyw.grafika);
  wygPokazPrzymiarke();
}

function wygPokazPrzymiarke() {
  const pasek = el('wygPrzymiarka');
  if (!pasek) return;
  pasek.hidden = !wygPrzymiarka;
  if (wygPrzymiarka) {
    el('wygPrzymiarkaTekst').textContent = 'Przymierzasz motyw „' + wygPrzymiarka.nazwa + '” (' + wygPrzymiarka.autor + ').';
    el('wygPrzymiarkaKopiuj').hidden = wygBrakTabeli;
  }
}

function wygPrzymiarkaUstaw() {
  const m = wygPrzymiarka;
  if (!m) return;
  wygUstawAktywny(m.nazwa + ' (' + m.autor + ')', m.zrodlo, m.kolory, m.grafika);
}

function wygPrzymiarkaWroc() {
  wygPrzymiarka = null;
  wygPokazPrzymiarke();
  const a = wygAktywny();
  wygZastosuj(a.kolory, a.grafika);
}

async function wygKopiujDoMoich(m) {
  const wiersz = { nazwa: m.nazwa.slice(0, WYG_MAX_NAZWA), kolory: wygRoznice(m.kolory), widoczny: true };
  if (m.grafika && !wygBrakGrafiki) wiersz.grafika = m.grafika;
  const { data, error } = await db.from('motywy').insert(wiersz).select('id').single();
  if (error) {
    alert(wygBrakKolumnyGrafiki(error) ? WYG_SQL_GRAFIKA : wygBrakTabeliBlad(error) ? WYG_SQL : 'Nie udało się skopiować motywu: ' + error.message);
    return null;
  }
  await wygWczytajMoje();
  wygRysujListe();
  alert('Skopiowano motyw „' + m.nazwa + '” do Twoich motywów (Użytkownicy → Wygląd).');
  return data && data.id;
}

async function wygPrzymiarkaKopiuj() {
  const m = wygPrzymiarka;
  if (!m) return;
  const id = await wygKopiujDoMoich(m);
  if (id) wygUstawAktywny(m.nazwa, 'moj:' + id, m.kolory, m.grafika);
}

// ===== 5. zdarzenia =====

(function wygPodepnij() {
  const ok = (id, fn) => { const e = el(id); if (e) e.addEventListener('click', fn); };
  ok('wygNowyBtn', () => { const a = wygAktywny(); wygOtworzEdytor({ nazwa: 'Mój motyw', kolory: a.kolory, grafika: a.grafika }); });
  ok('wygImportBtn', () => wygPokazImport(el('wygImport').hidden));
  ok('wygImportOk', wygImportuj);
  ok('wygImportAnuluj', () => wygPokazImport(false));
  ok('wygEdZapiszUstaw', () => wygZapisz(true));
  ok('wygEdZapisz', () => wygZapisz(false));
  ok('wygEdAnuluj', wygZamknijEdytor);
  ok('wygEdDomyslne', () => { if (wygEdycja) { wygEdycja.kolory = wygPelne({}); wygRysujEdytor(); wygPodgladEdycji(); } });
  ok('wygPrzymiarkaUstaw', wygPrzymiarkaUstaw);
  ok('wygPrzymiarkaKopiuj', wygPrzymiarkaKopiuj);
  ok('wygPrzymiarkaWroc', wygPrzymiarkaWroc);
  ok('wygGrafPlikBtn', () => el('wygGrafPlik').click());
  ok('wygGrafLinkBtn', wygUzyjLinku);
  ok('wygGrafUsun', wygUsunGrafike);
  const plik = el('wygGrafPlik');
  if (plik) plik.addEventListener('change', wygWybranoPlik);
  const link = el('wygGrafLink');
  if (link) link.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); wygUzyjLinku(); } });
  Object.keys(WYG_POLA_GRAFIKI).forEach((id) => {
    const pole = el(id);
    if (pole) pole.addEventListener(pole.type === 'range' ? 'input' : 'change', () => wygZmienOpcjeGrafiki(id));
  });
  const nazwa = el('wygEdNazwa');
  if (nazwa) nazwa.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); wygZapisz(false); } });
  const edytor = el('wygEdytor');
  if (edytor) edytor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); wygZamknijEdytor(); }
  });
  const imp = el('wygImportTekst');
  if (imp) imp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); wygImportuj(); } });
})();
