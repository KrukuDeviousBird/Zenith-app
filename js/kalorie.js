// ===== KALORIE (sekcja #kalorie, sql/kalorie/kalorie.sql) =====
// Dziennik jedzenia: posiłki dnia, produkty z gramami, kcal i makroskładniki, cel z masy ciała.
// Produkty: moje (tabela kc_produkty), podstawowe (KC_PODSTAWOWE z kalorie-produkty.js) i Open Food Facts.
// Wpis w dzienniku (kc_wpisy) pamięta nazwę i wartości na 100 g z chwili dodania, więc poprawka produktu
// nie zmienia dawnych dni. Poprawka produktu podstawowego albo z Open Food Facts zapisuje się jako mój produkt.
// Wszystko prywatne (RLS: każdy tylko swoje). Prefiks kc (kal = Kalendarz).

const KC_POSILKI = [
  ['sniadanie', 'Śniadanie'], ['drugie', 'II śniadanie'], ['obiad', 'Obiad'],
  ['podwieczorek', 'Podwieczorek'], ['kolacja', 'Kolacja'], ['przekaski', 'Przekąski']
];
const KC_ZAKLADKI = { kcDzien: 'kcWczytajDzien', kcCel: 'kcWczytajCel', kcProdukty: 'kcWczytajProdukty' };

function kcEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function kcBtn(tekst, klasa, klik) {
  const b = kcEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (klik) b.addEventListener('click', klik);
  return b;
}

// podstrony Kalorii (wywołuje menu.js przez PRZELACZNIKI)
function pokazKc(id) {
  if (!KC_ZAKLADKI[id]) id = 'kcDzien';
  Object.keys(KC_ZAKLADKI).forEach((x) => { const e = el(x); if (e) e.hidden = (x !== id); });
  const f = window[KC_ZAKLADKI[id]];
  if (typeof f === 'function') f();
}

// ===== daty (lokalnie, nie z serwera) =====
function kcTekstDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function kcDzis() { return kcTekstDaty(new Date()); }

function kcDodajDni(dzien, n) {
  const [r, m, d] = dzien.split('-').map(Number);
  return kcTekstDaty(new Date(r, m - 1, d + n));
}

// ===== liczby =====
// tekst → liczba; przecinek i kropka, puste albo złe = null
function kcLiczba(tekst) {
  if (tekst === null || tekst === undefined) return null;
  const s = String(tekst).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

// liczba → tekst z przecinkiem i spacjami tysięcy
function kcFormat(x, miejsca = 0) {
  const n = Number(x) || 0;
  let s = n.toFixed(miejsca);
  if (Number(s) === 0) s = (0).toFixed(miejsca);
  const [cala, ulamek] = s.split('.');
  const z = cala.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return ulamek ? z + ',' + ulamek : z;
}

// kcal i makro dla podanych gramów (p: wartości na 100 g)
function kcNaGramy(p, gramy) {
  const k = (Number(gramy) || 0) / 100;
  return { kcal: (p.kcal || 0) * k, b: (p.b || 0) * k, t: (p.t || 0) * k, w: (p.w || 0) * k };
}

// suma wpisów dziennika (kolumny jak w kc_wpisy)
function kcSumy(wpisy) {
  return (wpisy || []).reduce((s, x) => {
    const v = kcNaGramy({ kcal: x.kcal, b: x.bialko, t: x.tluszcz, w: x.wegle }, x.gramy);
    return { kcal: s.kcal + v.kcal, b: s.b + v.b, t: s.t + v.t, w: s.w + v.w };
  }, { kcal: 0, b: 0, t: 0, w: 0 });
}

// ===== szukanie produktów =====
function kcNormalizuj(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();
}

// 0 = nie pasuje, 2 = nazwa zaczyna się od któregoś słowa frazy, 1 = zawiera; każde słowo musi pasować
function kcPasuje(nazwa, fraza) {
  const n = kcNormalizuj(nazwa);
  const slowa = kcNormalizuj(fraza).split(' ').filter(Boolean);
  if (!slowa.length || !slowa.every((s) => n.includes(s))) return 0;
  return slowa.some((s) => n.startsWith(s)) ? 2 : 1;
}

function kcDopasuj(lista, fraza) {
  return lista.map((p) => [p, kcPasuje(p.nazwa, fraza)]).filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1] || a[0].nazwa.localeCompare(b[0].nazwa, 'pl'))
    .slice(0, 20).map(([p]) => p);
}

// wyniki z moich i podstawowych; podstawowy z moją poprawioną wersją jest ukryty
function kcWyniki(fraza, moje, podstawowe = KC_PODSTAWOWE) {
  if (!kcNormalizuj(fraza)) return { moje: [], podstawowe: [] };
  const poprawione = new Set((moje || []).filter((p) => p.zrodlo === 'podstawowy' && p.zrodlo_id).map((p) => p.zrodlo_id));
  return {
    moje: kcDopasuj(moje || [], fraza),
    podstawowe: kcDopasuj(podstawowe.filter((p) => !poprawione.has(p.id)), fraza)
  };
}

// produkt z Open Food Facts → { nazwa, kcal, b, t, w, porcja, kod } albo null (bez nazwy albo bez kcal)
function kcZOff(p) {
  if (!p || typeof p !== 'object') return null;
  const nut = p.nutriments || {};
  const liczba = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  let kcal = liczba(nut['energy-kcal_100g']);
  if (kcal === null && liczba(nut.energy_100g) !== null) kcal = liczba(nut.energy_100g) / 4.184;
  const nazwaBaza = String(p.product_name_pl || p.product_name || '').replace(/\s+/g, ' ').trim();
  if (kcal === null || !nazwaBaza) return null;
  const marka = String(p.brands || '').split(',')[0].trim();
  const nazwa = (marka ? nazwaBaza + ' (' + marka + ')' : nazwaBaza).slice(0, 100);
  let b = Math.min(100, liczba(nut.proteins_100g) || 0);
  let t = Math.min(100, liczba(nut.fat_100g) || 0);
  let w = Math.min(100, liczba(nut.carbohydrates_100g) || 0);
  const suma = b + t + w;
  if (suma > 100) { b = b * 100 / suma; t = t * 100 / suma; w = w * 100 / suma; }
  const zaokr = (x) => Math.round(x * 10) / 10;
  const porcja = liczba(p.serving_quantity);
  const kod = /^\d{8,14}$/.test(String(p.code || '')) ? String(p.code) : null;
  return {
    nazwa, kcal: Math.min(900, Math.round(kcal * 10) / 10),
    b: zaokr(b), t: zaokr(t), w: Math.min(zaokr(w), Math.floor((100 - zaokr(b) - zaokr(t)) * 10) / 10),
    porcja: porcja && porcja >= 1 && porcja <= 2000 ? porcja : null, kod
  };
}

// ===== błędy i brak SQL =====
let kcBrakTabeli = false;

function kcJestBrakTabeli(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || ''));
}

// pokazuje (albo chowa, gdy error = null) komunikat nad podstronami
function kcBlad(error, opis) {
  const p = el('kcBlad');
  if (!p) return;
  if (!error) { p.hidden = true; p.textContent = ''; return; }
  kcBrakTabeli = kcJestBrakTabeli(error);
  p.textContent = kcBrakTabeli
    ? 'Kalorie nie mają jeszcze tabel w bazie. Uruchom plik sql/kalorie/kalorie.sql w Supabase (SQL Editor → New query → wklej → Run).'
    : (opis || 'Nie udało się wczytać danych') + ': ' + (error.message || error);
  p.hidden = false;
}

// ===== DZIEŃ =====
let kcDzien = kcDzis();
let kcWpisy = [];
let kcWczytywanyDzien = null;
const KC_DNI = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const KC_MIESIACE = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

function kcTytulDnia(dzien) {
  const [r, m, d] = dzien.split('-').map(Number);
  const data = new Date(r, m - 1, d);
  let t = KC_DNI[data.getDay()] + ' ' + d + ' ' + KC_MIESIACE[m - 1];
  if (r !== new Date().getFullYear()) t += ' ' + r;
  const dzis = kcDzis();
  if (dzien === dzis) return 'Dziś, ' + t;
  if (dzien === kcDodajDni(dzis, -1)) return 'Wczoraj, ' + t;
  if (dzien === kcDodajDni(dzis, 1)) return 'Jutro, ' + t;
  return t;
}

// wartości wpisu na 100 g w formie { kcal, b, t, w }
function kcNa100(x) { return { kcal: x.kcal, b: x.bialko, t: x.tluszcz, w: x.wegle }; }

async function kcWczytajDzien() {
  const dzien = kcDzien;
  kcWczytywanyDzien = dzien;
  kcRysujNaglowekDnia();
  const [{ data, error }] = await Promise.all([
    db.from('kc_wpisy').select('*').eq('user_id', mojeId).eq('dzien', dzien).order('created_at').order('id'),
    kcCelWczytany ? null : kcWczytajCelDane()
  ]);
  if (kcWczytywanyDzien !== dzien || kcDzien !== dzien) return; // w międzyczasie wybrano inny dzień
  if (error) { kcBlad(error, 'Nie udało się wczytać dnia'); kcWpisy = []; }
  else { kcBlad(null); kcWpisy = data || []; }
  kcRysujDzien();
}

function kcRysujNaglowekDnia() {
  el('kcDzienTytul').textContent = kcTytulDnia(kcDzien);
  el('kcDzisBtn').hidden = (kcDzien === kcDzis());
}

function kcZmienDzien(dzien) {
  kcDzien = dzien;
  kcWczytajDzien();
}

function kcWierszWpisu(x) {
  const v = kcNaGramy(kcNa100(x), x.gramy);
  const li = kcEl('li', 'kcWpis');
  li.dataset.id = x.id;
  li.title = 'B ' + kcFormat(v.b, 1) + ' g · T ' + kcFormat(v.t, 1) + ' g · W ' + kcFormat(v.w, 1) + ' g';
  li.append(
    kcEl('span', 'kcWpisNazwa', x.nazwa),
    kcEl('span', 'kcWpisGramy', kcFormat(x.gramy, Number(x.gramy) % 1 ? 1 : 0) + ' g'),
    kcEl('span', 'kcWpisKcal', kcFormat(v.kcal) + ' kcal')
  );
  const edytuj = kcBtn('✎', 'kcEdytuj', () => { if (typeof kcOtworzEdycje === 'function') kcOtworzEdycje(x); });
  edytuj.setAttribute('aria-label', 'Popraw: ' + x.nazwa);
  const usun = kcBtn('✕', 'btn-usun kcUsun', () => kcUsunWpis(x.id));
  usun.setAttribute('aria-label', 'Usuń: ' + x.nazwa);
  li.append(edytuj, usun);
  return li;
}

function kcRysujDzien() {
  kcRysujNaglowekDnia();
  const box = el('kcPosilki');
  box.replaceChildren();
  KC_POSILKI.forEach(([klucz, nazwa]) => {
    const wpisy = kcWpisy.filter((x) => x.posilek === klucz);
    const sekcja = kcEl('section', 'kcPosilek');
    sekcja.dataset.posilek = klucz;
    const gora = kcEl('div', 'kcPosilekGora');
    gora.append(kcEl('h4', 'kcPosilekNazwa', nazwa), kcEl('span', 'kcPosilekKcal', kcFormat(kcSumy(wpisy).kcal) + ' kcal'));
    const ul = kcEl('ul', 'kcWpisy');
    wpisy.forEach((x) => ul.append(kcWierszWpisu(x)));
    const dodaj = kcBtn('+ Dodaj', 'kcDodaj', () => { if (typeof kcOtworzOkno === 'function') kcOtworzOkno(klucz); });
    dodaj.setAttribute('aria-label', 'Dodaj do: ' + nazwa);
    sekcja.append(gora, ul, dodaj);
    box.append(sekcja);
  });
  kcRysujPodsumowanie();
}

function kcRysujPodsumowanie() {
  const box = el('kcPodsumowanie');
  const s = kcSumy(kcWpisy);
  const cel = kcCelDnia();
  box.replaceChildren();
  const gora = kcEl('div', 'kcPodsumowanieGora');
  const suma = kcEl('span', 'kcSumaKcal', kcFormat(s.kcal) + (cel ? ' / ' + kcFormat(cel.kcal) : '') + ' kcal');
  gora.append(suma);
  if (cel) {
    const roznica = cel.kcal - s.kcal;
    const zo = kcEl('span', 'kcZostalo', roznica >= 0 ? 'zostało ' + kcFormat(roznica) : 'ponad cel o ' + kcFormat(-roznica));
    if (roznica < 0) zo.classList.add('kcPonad');
    gora.append(zo);
  } else {
    gora.append(kcBtn('Ustaw cel →', 'kcUstawCel', () => pokazKc('kcCel')));
  }
  const makra = kcEl('div', 'kcMakra');
  [['b', 'Białko'], ['t', 'Tłuszcze'], ['w', 'Węglowodany']].forEach(([k, nazwa]) => {
    const m = kcEl('div', 'kcMakro');
    m.dataset.makro = k;
    const maCel = !!cel && cel[k] !== null && cel[k] !== undefined;
    const liczby = kcFormat(s[k], 0) + (maCel ? ' / ' + kcFormat(cel[k], 0) : '') + ' g';
    const pasek = kcEl('div', 'kcMakroPasek');
    const wyp = kcEl('div', 'kcMakroWypelnienie');
    const proc = maCel && cel[k] > 0 ? Math.min(100, s[k] / cel[k] * 100) : 0;
    wyp.style.width = proc.toFixed(1) + '%';
    if (maCel && s[k] > cel[k]) m.classList.add('kcPonad');
    pasek.setAttribute('role', 'progressbar');
    pasek.setAttribute('aria-label', nazwa);
    pasek.setAttribute('aria-valuemin', '0');
    pasek.setAttribute('aria-valuemax', '100');
    pasek.setAttribute('aria-valuenow', String(Math.round(proc)));
    pasek.append(wyp);
    m.append(kcEl('span', 'kcMakroNazwa', nazwa), kcEl('span', 'kcMakroLiczby', liczby), pasek);
    makra.append(m);
  });
  box.append(gora, makra);
}

async function kcUsunWpis(id) {
  const x = kcWpisy.find((w) => String(w.id) === String(id));
  if (!x || !confirm('Usunąć „' + x.nazwa + '” z dziennika?')) return;
  const { error } = await db.from('kc_wpisy').delete().eq('id', id).eq('user_id', mojeId);
  if (error) { alert('Nie udało się usunąć: ' + error.message); return; }
  kcWpisy = kcWpisy.filter((w) => w !== x);
  kcRysujDzien();
}

(function kcPodepnijDzien() {
  const p = el('kcPoprzedni');
  if (!p) return;
  p.addEventListener('click', () => kcZmienDzien(kcDodajDni(kcDzien, -1)));
  el('kcNastepny').addEventListener('click', () => kcZmienDzien(kcDodajDni(kcDzien, 1)));
  el('kcDzisBtn').addEventListener('click', () => kcZmienDzien(kcDzis()));
})();


// ===== MOJE PRODUKTY: dane =====
let kcMoje = [];
let kcMojeWczytane = false;

// wiersz kc_produkty → produkt w pamięci
function kcMapujProdukt(r) {
  return {
    id: r.id, nazwa: r.nazwa, kcal: Number(r.kcal) || 0, b: Number(r.bialko) || 0, t: Number(r.tluszcz) || 0,
    w: Number(r.wegle) || 0, porcja: r.porcja_g ? Number(r.porcja_g) : null, kod: r.kod || null,
    zrodlo: r.zrodlo || 'wlasny', zrodlo_id: r.zrodlo_id || null
  };
}

// wszystkie wiersze porcjami po 1000 (Supabase oddaje najwyżej 1000 naraz)
async function kcPobierzWszystko(zapytanie) {
  const wynik = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await zapytanie().range(od, od + 999);
    if (error) return { data: null, error };
    wynik.push(...(data || []));
    if (!data || data.length < 1000) return { data: wynik, error: null };
  }
}

async function kcWczytajMoje() {
  const { data, error } = await kcPobierzWszystko(() => db.from('kc_produkty').select('*').eq('user_id', mojeId).order('id'));
  if (error) { kcBlad(error, 'Nie udało się wczytać moich produktów'); return false; }
  kcMoje = data.map(kcMapujProdukt);
  kcMojeWczytane = true;
  return true;
}

// moja wersja produktu z danego źródła (podstawowy: id z listy, off: kod)
function kcMojaWersja(zrodlo, zrodloId) {
  if (!zrodloId) return null;
  return kcMoje.find((p) => p.zrodlo === zrodlo && p.zrodlo_id === String(zrodloId)) || null;
}

// ===== OKIENKO: szukanie =====
const KC_OFF_POLA = 'code,product_name,product_name_pl,brands,nutriments,serving_quantity';
const KC_OFF_CZEKAJ_MS = 800;
let kcOkienko = { tryb: 'dodaj', posilek: 'sniadanie', zrodlo: null, produkt: null, wpis: null };
const kcOffPamiec = {};
let kcOffTimer = null;
let kcWynikiLista = [];

function kcFormatPole(x) {
  if (x === null || x === undefined || x === '') return '';
  return String(Math.round(Number(x) * 10) / 10).replace('.', ',');
}

function kcMetaProduktu(p) {
  return kcFormat(p.kcal) + ' kcal · B ' + kcFormat(p.b, 1) + ' · T ' + kcFormat(p.t, 1) + ' · W ' + kcFormat(p.w, 1) + ' na 100 g';
}

function kcJestKod(fraza) { return /^\d{8,14}$/.test(fraza); }

async function kcOffZapytanie(url) {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 429) return { blad: 'Open Food Facts chwilowo ogranicza wyszukiwanie. Spróbuj za minutę.' };
    if (!r.ok) return { blad: 'Open Food Facts nie odpowiada (' + r.status + ').' };
    return { dane: await r.json() };
  } catch (e) {
    return { blad: 'Brak połączenia z Open Food Facts.' };
  }
}

// { lista } albo { blad }; udane wyniki zostają w pamięci do przeładowania strony
async function kcSzukajOff(fraza) {
  const klucz = 's:' + kcNormalizuj(fraza);
  if (kcOffPamiec[klucz]) return kcOffPamiec[klucz];
  const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + encodeURIComponent(fraza) +
    '&search_simple=1&action=process&json=1&page_size=20&fields=' + KC_OFF_POLA;
  const w = await kcOffZapytanie(url);
  if (w.blad) return w;
  const lista = ((w.dane && w.dane.products) || []).map(kcZOff).filter(Boolean);
  return (kcOffPamiec[klucz] = { lista });
}

async function kcSzukajKod(kod) {
  const klucz = 'k:' + kod;
  if (kcOffPamiec[klucz]) return kcOffPamiec[klucz];
  const w = await kcOffZapytanie('https://world.openfoodfacts.org/api/v2/product/' + kod + '.json?fields=' + KC_OFF_POLA);
  if (w.blad) return w;
  const p = w.dane && w.dane.status === 1 ? kcZOff(Object.assign({ code: kod }, w.dane.product)) : null;
  return (kcOffPamiec[klucz] = { lista: p ? [p] : [] });
}

function kcOffZPamieci(fraza) {
  return kcOffPamiec[kcJestKod(fraza) ? 'k:' + fraza : 's:' + kcNormalizuj(fraza)] || null;
}

// 10 ostatnich różnych produktów z moich wpisów → [{ produkt, zrodlo }]
async function kcOstatnie() {
  const { data, error } = await db.from('kc_wpisy').select('*').eq('user_id', mojeId)
    .order('created_at', { ascending: false }).limit(200);
  if (error || !data) return [];
  const byly = new Set();
  const wynik = [];
  for (const x of data) {
    let pozycja;
    const moj = x.produkt_id ? kcMoje.find((p) => String(p.id) === String(x.produkt_id)) : null;
    if (moj) pozycja = { produkt: moj, zrodlo: 'moj' };
    else if (x.zrodlo === 'podstawowy' && x.zrodlo_id) {
      const wersja = kcMojaWersja('podstawowy', x.zrodlo_id);
      const p = KC_PODSTAWOWE.find((q) => q.id === x.zrodlo_id);
      if (wersja) pozycja = { produkt: wersja, zrodlo: 'moj' };
      else if (p) pozycja = { produkt: p, zrodlo: 'podstawowy' };
    }
    if (!pozycja) pozycja = { produkt: { nazwa: x.nazwa, kcal: Number(x.kcal), b: Number(x.bialko), t: Number(x.tluszcz), w: Number(x.wegle), porcja: null }, zrodlo: 'wpis' };
    const klucz = pozycja.zrodlo === 'moj' ? 'm' + pozycja.produkt.id
      : pozycja.zrodlo === 'podstawowy' ? 'p' + pozycja.produkt.id : 'n' + kcNormalizuj(x.nazwa);
    if (byly.has(klucz)) continue;
    byly.add(klucz);
    wynik.push(pozycja);
    if (wynik.length >= 10) break;
  }
  return wynik;
}

function kcGrupaWynikow(klucz, tytul, pozycje, info) {
  const g = kcEl('div', 'kcGrupa');
  g.dataset.grupa = klucz;
  g.append(kcEl('h4', 'kcGrupaTytul', tytul));
  if (info) g.append(kcEl('p', 'kcGrupaInfo', info));
  const ul = kcEl('ul');
  pozycje.forEach((poz) => {
    const nr = kcWynikiLista.length;
    kcWynikiLista.push(poz);
    const li = kcEl('li', 'kcWynik');
    li.id = 'kcWynik' + nr;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.append(kcEl('span', 'kcWynikNazwa', poz.produkt.nazwa), kcEl('span', 'kcWynikMeta', kcMetaProduktu(poz.produkt)));
    li.addEventListener('click', () => kcWybierz(poz.produkt, poz.zrodlo));
    ul.append(li);
  });
  g.append(ul);
  return g;
}

// rysuje wyniki dla bieżącej frazy; natychmiast = bez czekania na przerwę w pisaniu (skaner)
function kcRysujWyniki(natychmiast) {
  const box = el('kcWyniki');
  const fraza = el('kcSzukaj').value.trim();
  clearTimeout(kcOffTimer);
  kcWynikiLista = [];
  box.replaceChildren();
  el('kcSzukaj').removeAttribute('aria-activedescendant');
  if (!fraza) {
    kcOstatnie().then((lista) => {
      if (el('kcSzukaj').value.trim() || !el('kcOkno').open) return;
      kcWynikiLista = [];
      box.replaceChildren();
      if (lista.length) box.append(kcGrupaWynikow('ostatnie', 'Ostatnio używane', lista));
      else box.append(kcEl('p', 'kcPusto', 'Wpisz nazwę produktu albo kod kreskowy.'));
    });
    return;
  }
  const kod = kcJestKod(fraza);
  const lok = kcWyniki(fraza, kcMoje);
  let moje = lok.moje;
  if (kod) moje = kcMoje.filter((p) => p.kod === fraza).concat(moje.filter((p) => p.kod !== fraza));
  if (moje.length) box.append(kcGrupaWynikow('moje', 'Moje produkty', moje.map((p) => ({ produkt: p, zrodlo: 'moj' }))));
  if (lok.podstawowe.length) box.append(kcGrupaWynikow('podstawowe', 'Podstawowe (wartości przybliżone)', lok.podstawowe.map((p) => ({ produkt: p, zrodlo: 'podstawowy' }))));
  if (fraza.length >= 3) {
    const zPamieci = kcOffZPamieci(fraza);
    if (zPamieci) {
      const lista = zPamieci.lista.filter((p) => !kcMojaWersja('off', p.kod));
      box.append(kcGrupaWynikow('off', 'Open Food Facts', lista.map((p) => ({ produkt: p, zrodlo: 'off' })),
        lista.length ? '' : 'Brak wyników w Open Food Facts.'));
    } else {
      box.append(kcGrupaWynikow('off', 'Open Food Facts', [], 'Szukam w Open Food Facts…'));
      kcOffTimer = setTimeout(async () => {
        const w = kod ? await kcSzukajKod(fraza) : await kcSzukajOff(fraza);
        if (el('kcSzukaj').value.trim() !== fraza || !el('kcOkno').open) return;
        if (w.blad) {
          const g = box.querySelector('.kcGrupa[data-grupa="off"] .kcGrupaInfo');
          if (g) g.textContent = w.blad;
        } else kcRysujWyniki();
      }, natychmiast ? 0 : KC_OFF_CZEKAJ_MS);
    }
  }
  if (!box.children.length) box.append(kcEl('p', 'kcPusto', 'Nic nie znaleziono.'));
}

function kcPrzesunWybor(o) {
  const li = [...el('kcWyniki').querySelectorAll('.kcWynik')];
  if (!li.length) return;
  let i = li.findIndex((x) => x.getAttribute('aria-selected') === 'true');
  i = i < 0 ? (o > 0 ? 0 : li.length - 1) : (i + o + li.length) % li.length;
  li.forEach((x, n) => x.setAttribute('aria-selected', n === i ? 'true' : 'false'));
  el('kcSzukaj').setAttribute('aria-activedescendant', li[i].id);
  li[i].scrollIntoView({ block: 'nearest' });
}

// ===== OKIENKO: otwieranie, krok produktu, zapis =====
function kcPokazKrok(produkt) {
  el('kcKrokSzukaj').hidden = produkt;
  el('kcKrokProdukt').hidden = !produkt;
}

async function kcOtworzOkno(posilek) {
  kcOkienko = { tryb: 'dodaj', posilek: posilek || 'sniadanie', zrodlo: null, produkt: null, wpis: null };
  el('kcOknoTytul').textContent = 'Dodaj: ' + (KC_POSILKI.find((p) => p[0] === kcOkienko.posilek) || ['', ''])[1];
  el('kcSzukaj').value = '';
  el('kcOknoBlad').textContent = '';
  kcPokazKrok(false);
  if (!el('kcOkno').open) el('kcOkno').showModal();
  el('kcSzukaj').focus();
  if (!kcMojeWczytane) await kcWczytajMoje();
  kcRysujWyniki();
}

function kcOtworzEdycje(wpis) {
  kcOkienko = { tryb: 'edycja', posilek: wpis.posilek, zrodlo: null, produkt: null, wpis };
  el('kcOknoTytul').textContent = 'Popraw wpis';
  if (!el('kcOkno').open) el('kcOkno').showModal();
  kcWypelnijKrok({ nazwa: wpis.nazwa, kcal: Number(wpis.kcal), b: Number(wpis.bialko), t: Number(wpis.tluszcz), w: Number(wpis.wegle), porcja: null }, wpis.gramy);
}

function kcZamknijOkno() {
  if (el('kcOkno').open) el('kcOkno').close();
}

function kcWypelnijKrok(p, gramy) {
  const edycja = kcOkienko.tryb === 'edycja';
  el('kcPNazwa').value = p.nazwa || '';
  el('kcPKcal').value = kcFormatPole(p.kcal);
  el('kcPB').value = kcFormatPole(p.b);
  el('kcPT').value = kcFormatPole(p.t);
  el('kcPW').value = kcFormatPole(p.w);
  el('kcPGramy').value = gramy ? kcFormatPole(gramy) : '';
  el('kcPPosilek').value = kcOkienko.posilek;
  el('kcPPorcja').hidden = !p.porcja;
  if (p.porcja) el('kcPPorcja').textContent = '1 porcja (' + kcFormat(p.porcja, p.porcja % 1 ? 1 : 0) + ' g)';
  el('kcPWstecz').hidden = edycja;
  el('kcPDodaj').textContent = edycja ? 'Zapisz' : 'Dodaj';
  el('kcOknoBlad').textContent = '';
  kcPokazKrok(true);
  kcPoZmianiePol();
  (p.nazwa ? el('kcPGramy') : el('kcPNazwa')).focus();
}

// produkt wybrany w wynikach (zrodlo: moj, podstawowy, off, wpis) albo nowy (p = null)
function kcWybierz(p, zrodlo) {
  if (zrodlo === 'off') {
    const wersja = kcMojaWersja('off', p.kod);
    if (wersja) { p = wersja; zrodlo = 'moj'; }
  }
  kcOkienko.zrodlo = zrodlo;
  kcOkienko.produkt = p;
  kcWypelnijKrok(p || { nazwa: '', kcal: null, b: null, t: null, w: null, porcja: null }, null);
}

function kcPolaKroku() {
  const pole = (id) => kcLiczba(el(id).value);
  const zero = (id) => (el(id).value.trim() === '' ? 0 : pole(id));
  return {
    nazwa: el('kcPNazwa').value.replace(/\s+/g, ' ').trim(), gramy: pole('kcPGramy'), posilek: el('kcPPosilek').value,
    kcal: pole('kcPKcal'), b: zero('kcPB'), t: zero('kcPT'), w: zero('kcPW')
  };
}

// czy nazwa albo wartości na 100 g różnią się od wybranego produktu
function kcZmienione() {
  const p = kcOkienko.produkt;
  if (!p) return true;
  const v = kcPolaKroku();
  const r = (x) => Math.round(Number(x) * 10) / 10;
  return v.nazwa !== p.nazwa || ['kcal', 'b', 't', 'w'].some((k) => v[k] === null || r(v[k]) !== r(p[k]));
}

function kcPoZmianiePol() {
  const v = kcPolaKroku();
  const wynik = el('kcPWynik');
  if (v.gramy > 0 && v.kcal !== null && [v.b, v.t, v.w].every((x) => x !== null)) {
    const n = kcNaGramy(v, v.gramy);
    wynik.textContent = kcFormat(n.kcal) + ' kcal · B ' + kcFormat(n.b, 1) + ' g · T ' + kcFormat(n.t, 1) + ' g · W ' + kcFormat(n.w, 1) + ' g';
  } else wynik.textContent = '';
  let uwaga = '';
  if (kcOkienko.tryb === 'dodaj') {
    const z = kcOkienko.zrodlo;
    if (z === 'nowy') uwaga = 'Zapiszę jako nowy produkt w „Moich produktach”.';
    else if (z === 'off') uwaga = 'Zapiszę go w „Moich produktach”' + (kcZmienione() ? ' z Twoimi poprawkami.' : '.');
    else if (kcZmienione() && z === 'podstawowy') uwaga = 'Zapiszę jako Twoją wersję produktu w „Moich produktach”.';
    else if (kcZmienione() && z === 'moj') uwaga = 'Zaktualizuję Twój produkt (dawne dni się nie zmienią).';
  }
  el('kcPUwaga').textContent = uwaga;
}

// komunikat o złych polach albo ''
function kcSprawdzPola(v) {
  if (!v.nazwa || v.nazwa.length > 100) return 'Podaj nazwę (do 100 znaków).';
  if (v.gramy === null || v.gramy <= 0 || v.gramy > 5000) return 'Podaj gramy: więcej niż 0, najwyżej 5000.';
  if (v.kcal === null || v.kcal < 0 || v.kcal > 900) return 'Podaj kcal na 100 g (od 0 do 900).';
  if ([v.b, v.t, v.w].some((x) => x === null || x < 0 || x > 100)) return 'Białko, tłuszcze i węglowodany: od 0 do 100 g na 100 g.';
  if (v.b + v.t + v.w > 100.05) return 'Białko, tłuszcze i węglowodany razem nie mogą przekraczać 100 g na 100 g produktu.';
  return '';
}

function kcDaneProduktu(v) {
  return { nazwa: v.nazwa, kcal: v.kcal, bialko: v.b, tluszcz: v.t, wegle: v.w };
}

async function kcWstawProdukt(dane) {
  const { data, error } = await db.from('kc_produkty').insert(dane).select('*').single();
  if (error) return { blad: error };
  const p = kcMapujProdukt(data);
  kcMoje.push(p);
  return { produkt: p };
}

async function kcZapiszWOknie() {
  const v = kcPolaKroku();
  const blad = kcSprawdzPola(v);
  el('kcOknoBlad').textContent = blad;
  if (blad) return false;
  const przycisk = el('kcPDodaj');
  przycisk.disabled = true;
  try {
    if (kcOkienko.tryb === 'edycja') {
      const zmiany = { posilek: v.posilek, nazwa: v.nazwa, gramy: v.gramy, kcal: v.kcal, bialko: v.b, tluszcz: v.t, wegle: v.w };
      const { error } = await db.from('kc_wpisy').update(zmiany).eq('id', kcOkienko.wpis.id).eq('user_id', mojeId);
      if (error) { el('kcOknoBlad').textContent = 'Nie udało się zapisać: ' + error.message; return false; }
      kcZamknijOkno();
      await kcWczytajDzien();
      return true;
    }
    const p = kcOkienko.produkt;
    const z = kcOkienko.zrodlo;
    const zmienione = kcZmienione();
    let produktId = null, zrodlo = null, zrodloId = null, bladProduktu = null;
    if (z === 'moj') {
      produktId = p.id; zrodlo = p.zrodlo; zrodloId = p.zrodlo_id;
      if (zmienione) {
        const dane = kcDaneProduktu(v);
        const { error } = await db.from('kc_produkty').update(dane).eq('id', p.id).eq('user_id', mojeId);
        if (error) bladProduktu = error;
        else Object.assign(p, { nazwa: v.nazwa, kcal: v.kcal, b: v.b, t: v.t, w: v.w });
      }
    } else if (z === 'podstawowy') {
      zrodlo = 'podstawowy'; zrodloId = p.id;
      if (zmienione) {
        const w = await kcWstawProdukt(Object.assign(kcDaneProduktu(v), { porcja_g: p.porcja || null, zrodlo, zrodlo_id: p.id }));
        if (w.blad) bladProduktu = w.blad; else produktId = w.produkt.id;
      }
    } else if (z === 'off') {
      zrodlo = 'off'; zrodloId = p.kod || null;
      const w = await kcWstawProdukt(Object.assign(kcDaneProduktu(v), { porcja_g: p.porcja || null, kod: p.kod || null, zrodlo, zrodlo_id: zrodloId }));
      if (w.blad) bladProduktu = w.blad; else produktId = w.produkt.id;
    } else if (z === 'nowy') {
      zrodlo = 'wlasny';
      const w = await kcWstawProdukt(Object.assign(kcDaneProduktu(v), { zrodlo }));
      if (w.blad) bladProduktu = w.blad; else produktId = w.produkt.id;
    }
    const wpis = {
      dzien: kcDzien, posilek: v.posilek, nazwa: v.nazwa, gramy: v.gramy, kcal: v.kcal, bialko: v.b, tluszcz: v.t, wegle: v.w,
      produkt_id: produktId, zrodlo, zrodlo_id: zrodloId
    };
    const { error } = await db.from('kc_wpisy').insert(wpis);
    if (error) {
      el('kcOknoBlad').textContent = kcJestBrakTabeli(error)
        ? 'Brak tabel Kalorii w bazie. Uruchom sql/kalorie/kalorie.sql.' : 'Nie udało się dodać: ' + error.message;
      return false;
    }
    kcZamknijOkno();
    await kcWczytajDzien();
    if (bladProduktu) alert('Dodano do dziennika, ale nie udało się zapisać produktu w „Moich produktach”: ' + (bladProduktu.message || bladProduktu));
    return true;
  } finally {
    przycisk.disabled = false;
  }
}

// ===== skaner kodów (tylko przeglądarki z BarcodeDetector) =====
let kcStrumien = null;
let kcSkanTimer = null;

function kcZatrzymajKamere() {
  clearInterval(kcSkanTimer);
  kcSkanTimer = null;
  if (kcStrumien) kcStrumien.getTracks().forEach((t) => t.stop());
  kcStrumien = null;
  const k = el('kcKamera');
  if (k) { k.hidden = true; k.querySelector('video').srcObject = null; }
}

async function kcSkanuj() {
  try {
    const detektor = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    kcStrumien = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = el('kcKamera').querySelector('video');
    video.srcObject = kcStrumien;
    el('kcKamera').hidden = false;
    await video.play();
    kcSkanTimer = setInterval(async () => {
      let kody = [];
      try { kody = await detektor.detect(video); } catch (e) { return; }
      const kod = kody.map((k) => k.rawValue).find((x) => kcJestKod(x));
      if (!kod) return;
      kcZatrzymajKamere();
      el('kcSzukaj').value = kod;
      kcRysujWyniki(true);
    }, 300);
  } catch (e) {
    kcZatrzymajKamere();
    alert('Nie udało się włączyć aparatu: ' + (e.message || e));
  }
}

(function kcPodepnijOkno() {
  const okno = el('kcOkno');
  if (!okno) return;
  const posilek = el('kcPPosilek');
  KC_POSILKI.forEach(([k, n]) => { const o = kcEl('option', null, n); o.value = k; posilek.append(o); });
  el('kcSkanuj').hidden = !('BarcodeDetector' in window && navigator.mediaDevices);
  el('kcSkanuj').addEventListener('click', kcSkanuj);
  el('kcKameraStop').addEventListener('click', kcZatrzymajKamere);
  el('kcOknoZamknij').addEventListener('click', kcZamknijOkno);
  okno.addEventListener('close', () => { clearTimeout(kcOffTimer); kcZatrzymajKamere(); });
  okno.addEventListener('click', (e) => { if (e.target === okno) kcZamknijOkno(); });
  el('kcSzukaj').addEventListener('input', () => kcRysujWyniki());
  el('kcSzukaj').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); kcPrzesunWybor(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const li = el('kcWyniki').querySelector('.kcWynik[aria-selected="true"]') || el('kcWyniki').querySelector('.kcWynik');
      if (li) li.click();
    }
  });
  el('kcNowyProdukt').addEventListener('click', () => kcWybierz(null, 'nowy'));
  el('kcPWstecz').addEventListener('click', () => { kcPokazKrok(false); el('kcSzukaj').focus(); });
  el('kcPPorcja').addEventListener('click', () => {
    if (kcOkienko.produkt && kcOkienko.produkt.porcja) { el('kcPGramy').value = kcFormatPole(kcOkienko.produkt.porcja); kcPoZmianiePol(); }
  });
  el('kcKrokProdukt').addEventListener('input', kcPoZmianiePol);
  el('kcKrokProdukt').addEventListener('submit', (e) => { e.preventDefault(); kcZapiszWOknie(); });
})();

// ===== CEL I MASA =====
const KC_AKTYWNOSC = [[1.2, 'Siedzący (brak ćwiczeń)'], [1.375, 'Lekka (1–3 treningi w tygodniu)'],
  [1.55, 'Umiarkowana (3–5 treningów)'], [1.725, 'Duża (6–7 treningów)'], [1.9, 'Bardzo duża (praca fizyczna + treningi)']];
const KC_TEMPO = [0.25, 0.5, 0.75, 1];
const KC_KCAL_KG = 7700;      // kcal w 1 kg tkanki tłuszczowej (przybliżenie)
const KC_BIALKO_KG = 1.8;     // domyślne białko: g na kg masy obecnej
const KC_TLUSZCZ_PROC = 0.25; // domyślne tłuszcze: część kcal
let kcCelDane = null;   // wiersz kc_cel albo null
let kcMasaDane = [];    // wpisy kc_masa od najnowszego
let kcCelWczytany = false;
let kcWykresMasy = null;

// wyliczenie celu (Mifflin-St Jeor × aktywność ± tempo); własne wartości zastępują wyliczone pojedynczo
function kcObliczCel(cel, masa, rok) {
  cel = cel || {};
  const n = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
  const brakuje = [];
  if (!cel.plec) brakuje.push('płeć');
  if (!n(cel.rok_urodzenia)) brakuje.push('rok urodzenia');
  if (!n(cel.wzrost_cm)) brakuje.push('wzrost');
  if (!n(cel.aktywnosc)) brakuje.push('aktywność');
  if (!n(masa)) brakuje.push('masa');
  if (!n(cel.masa_cel)) brakuje.push('masa docelowa');
  if (!n(cel.tempo)) brakuje.push('tempo');
  const wynik = { brakuje, bmr: null, tdee: null, kcal: null, b: null, t: null, w: null, kierunek: null, ponizejBmr: false, tygodnie: null, wiek: null };
  if (!brakuje.length) {
    const wiek = rok - n(cel.rok_urodzenia);
    wynik.wiek = wiek;
    wynik.bmr = 10 * masa + 6.25 * n(cel.wzrost_cm) - 5 * wiek + (cel.plec === 'm' ? 5 : -161);
    wynik.tdee = wynik.bmr * n(cel.aktywnosc);
    const roznica = n(cel.masa_cel) - masa;
    const zmiana = n(cel.tempo) * KC_KCAL_KG / 7;
    if (Math.abs(roznica) <= 0.5) { wynik.kierunek = 'utrzymanie'; wynik.kcal = wynik.tdee; }
    else {
      wynik.kierunek = roznica < 0 ? 'chudniecie' : 'przybieranie';
      wynik.kcal = wynik.tdee + (roznica < 0 ? -zmiana : zmiana);
      wynik.tygodnie = Math.ceil(Math.abs(roznica) / n(cel.tempo) - 1e-9);
    }
    wynik.b = KC_BIALKO_KG * masa;
  }
  if (n(cel.wlasne_kcal)) wynik.kcal = n(cel.wlasne_kcal);
  if (n(cel.wlasne_bialko) !== null) wynik.b = n(cel.wlasne_bialko);
  if (wynik.kcal !== null) {
    wynik.t = n(cel.wlasne_tluszcz) !== null ? n(cel.wlasne_tluszcz) : wynik.kcal * KC_TLUSZCZ_PROC / 9;
    if (n(cel.wlasne_wegle) !== null) wynik.w = n(cel.wlasne_wegle);
    else if (wynik.b !== null) wynik.w = Math.max(0, (wynik.kcal - 4 * wynik.b - 9 * wynik.t) / 4);
  }
  if (wynik.bmr !== null && wynik.kcal !== null) wynik.ponizejBmr = wynik.kcal < wynik.bmr;
  return wynik;
}

function kcOstatniaMasa() { return kcMasaDane.length ? Number(kcMasaDane[0].kg) : null; }

// cel dnia { kcal, b, t, w } (makro może być null) albo null
function kcCelDnia() {
  if (!kcCelDane) return null;
  const c = kcObliczCel(kcCelDane, kcOstatniaMasa(), new Date().getFullYear());
  if (c.kcal === null) return null;
  return { kcal: c.kcal, b: c.b, t: c.t, w: c.w };
}

async function kcWczytajCelDane() {
  const [cel, masa] = await Promise.all([
    db.from('kc_cel').select('*').eq('user_id', mojeId).maybeSingle(),
    kcPobierzWszystko(() => db.from('kc_masa').select('*').eq('user_id', mojeId).order('dzien', { ascending: false }))
  ]);
  const error = cel.error || masa.error;
  if (error) { kcBlad(error, 'Nie udało się wczytać celu'); return false; }
  kcCelDane = cel.data || null;
  kcMasaDane = masa.data || [];
  kcCelWczytany = true;
  return true;
}

async function kcWczytajCel() {
  const ok = await kcWczytajCelDane();
  if (ok) kcBlad(null);
  kcWypelnijFormularzCelu();
  kcRysujCel();
}

function kcWypelnijFormularzCelu() {
  const c = kcCelDane || {};
  const pole = (id, v) => { el(id).value = v === null || v === undefined ? '' : kcFormatPole(v); };
  el('kcPlec').value = c.plec || '';
  el('kcRok').value = c.rok_urodzenia ? String(c.rok_urodzenia) : '';
  pole('kcWzrost', c.wzrost_cm);
  el('kcAktywnosc').value = c.aktywnosc ? String(Number(c.aktywnosc)) : '';
  pole('kcMasaCel', c.masa_cel);
  el('kcTempo').value = c.tempo ? String(Number(c.tempo)) : '0.5';
  pole('kcWlKcal', c.wlasne_kcal); pole('kcWlB', c.wlasne_bialko); pole('kcWlT', c.wlasne_tluszcz); pole('kcWlW', c.wlasne_wegle);
  el('kcWlasne').open = [c.wlasne_kcal, c.wlasne_bialko, c.wlasne_tluszcz, c.wlasne_wegle].some((x) => x !== null && x !== undefined);
  if (!el('kcMasaDzien').value) el('kcMasaDzien').value = kcDzis();
}

function kcRysujCel() {
  kcRysujWyliczenie();
  kcRysujListeMasy();
  kcRysujWykresMasy();
}

function kcRysujWyliczenie() {
  const box = el('kcWyliczenie');
  box.replaceChildren();
  const masa = kcOstatniaMasa();
  const c = kcObliczCel(kcCelDane, masa, new Date().getFullYear());
  const cel = kcCelDane || {};
  box.append(kcEl('h4', null, 'Twoje zapotrzebowanie'));
  if (c.brakuje.length) {
    box.append(kcEl('p', 'kcBrakuje', 'Uzupełnij: ' + c.brakuje.join(', ') + '.' +
      (c.brakuje.includes('masa') ? ' Masę wpisz w dzienniku masy poniżej.' : '')));
  }
  const ul = kcEl('ul', 'kcKroki');
  const krok = (t) => ul.append(kcEl('li', 'kcKrok', t));
  if (c.bmr !== null) {
    krok('Wiek: ' + c.wiek + ' lat, masa obecna: ' + kcFormat(masa, 1) + ' kg.');
    krok('Podstawowa przemiana materii (Mifflin-St Jeor): 10 × ' + kcFormat(masa, 1) + ' + 6,25 × ' + kcFormat(cel.wzrost_cm, 0) +
      ' − 5 × ' + c.wiek + (cel.plec === 'm' ? ' + 5' : ' − 161') + ' = ' + kcFormat(c.bmr) + ' kcal.');
    krok('Zapotrzebowanie: ' + kcFormat(c.bmr) + ' × ' + kcFormatPole(cel.aktywnosc) + ' (aktywność) = ' + kcFormat(c.tdee) + ' kcal.');
    if (c.kierunek === 'utrzymanie') krok('Masa docelowa jest bliska obecnej: utrzymanie, ' + kcFormat(c.tdee) + ' kcal.');
    else {
      const zm = Number(cel.tempo) * KC_KCAL_KG / 7;
      krok((c.kierunek === 'chudniecie' ? 'Chudnięcie' : 'Przybieranie') + ' ' + kcFormatPole(cel.tempo) + ' kg na tydzień: ' +
        kcFormat(c.tdee) + (c.kierunek === 'chudniecie' ? ' − ' : ' + ') + kcFormat(zm) + ' = ' + kcFormat(c.tdee + (c.kierunek === 'chudniecie' ? -zm : zm)) + ' kcal.');
      const data = new Date(); data.setDate(data.getDate() + c.tygodnie * 7);
      krok('Masa docelowa ' + kcFormatPole(cel.masa_cel) + ' kg za około ' + c.tygodnie + ' tyg. (' + data.getDate() + ' ' + KC_MIESIACE[data.getMonth()] + ' ' + data.getFullYear() + ').');
    }
  }
  if (c.kcal !== null) {
    const wlasne = Number(cel.wlasne_kcal) > 0;
    const p = kcEl('p', 'kcCelWynik', 'Cel dzienny: ' + kcFormat(c.kcal) + ' kcal' + (wlasne ? ' (własny)' : ''));
    box.append(p);
    if (c.b !== null) krok('Białko: ' + kcFormat(c.b) + ' g' + (cel.wlasne_bialko ? ' (własne)' : ' (' + kcFormatPole(KC_BIALKO_KG) + ' g na kg)') + '.');
    if (c.t !== null) krok('Tłuszcze: ' + kcFormat(c.t) + ' g' + (cel.wlasne_tluszcz ? ' (własne)' : ' (25% kcal)') + '.');
    if (c.w !== null) krok('Węglowodany: ' + kcFormat(c.w) + ' g' + (cel.wlasne_wegle ? ' (własne)' : ' (reszta kcal)') + '.');
  }
  box.append(ul);
  if (c.ponizejBmr) box.append(kcEl('p', 'kcOstrzezenie', 'Uwaga: cel jest niższy niż podstawowa przemiana materii (' + kcFormat(c.bmr) + ' kcal). Rozważ wolniejsze tempo.'));
}

function kcRysujListeMasy() {
  const ul = el('kcMasaLista');
  ul.replaceChildren();
  if (!kcMasaDane.length) { ul.append(kcEl('li', 'kcPusto', 'Brak wpisów masy.')); return; }
  kcMasaDane.forEach((m) => {
    const li = kcEl('li', 'kcMasaWpis');
    li.dataset.dzien = m.dzien;
    const usun = kcBtn('✕', 'btn-usun kcMasaUsun', () => kcUsunMase(m.dzien));
    usun.setAttribute('aria-label', 'Usuń masę z ' + m.dzien);
    li.append(kcEl('span', 'kcMasaData', kcTytulDnia(m.dzien)), kcEl('span', 'kcMasaKgTekst', kcFormat(m.kg, 1) + ' kg'), usun);
    ul.append(li);
  });
}

function kcRysujWykresMasy() {
  if (kcWykresMasy) { kcWykresMasy.destroy(); kcWykresMasy = null; }
  const box = document.querySelector('#kcCel .kcWykresMasy');
  box.hidden = kcMasaDane.length < 2;
  if (box.hidden || typeof Chart !== 'function') return;
  const dane = kcMasaDane.slice().reverse();
  const zbiory = [{ label: 'Masa (kg)', data: dane.map((m) => Number(m.kg)), borderColor: '#A7A7E1', backgroundColor: '#A7A7E1', tension: 0.2, pointRadius: dane.length > 60 ? 0 : 3 }];
  const cel = kcCelDane && kcCelDane.masa_cel ? Number(kcCelDane.masa_cel) : null;
  if (cel) zbiory.push({ label: 'Cel', data: dane.map(() => cel), borderColor: '#9CA3AF', borderDash: [6, 4], pointRadius: 0 });
  kcWykresMasy = new Chart(el('kcMasaWykres'), {
    type: 'line',
    data: { labels: dane.map((m) => m.dzien), datasets: zbiory },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { color: '#E5E7EB' } } },
      scales: { x: { ticks: { color: '#9CA3AF', maxTicksLimit: 8 } }, y: { ticks: { color: '#9CA3AF' } } } }
  });
}

// pole liczbowe formularza: null (puste), liczba w zakresie albo komunikat (string)
function kcPoleCelu(id, nazwa, min, max, calkowite) {
  const t = el(id).value.trim();
  if (!t) return null;
  const v = kcLiczba(t);
  if (v === null || v < min || v > max || (calkowite && v % 1)) return nazwa + ': podaj liczbę od ' + kcFormatPole(min) + ' do ' + kcFormatPole(max) + '.';
  return v;
}

async function kcZapiszCel() {
  const info = el('kcCelInfo');
  const rokTeraz = new Date().getFullYear();
  const pola = {
    rok_urodzenia: kcPoleCelu('kcRok', 'Rok urodzenia', 1900, rokTeraz, true),
    wzrost_cm: kcPoleCelu('kcWzrost', 'Wzrost', 80, 260),
    masa_cel: kcPoleCelu('kcMasaCel', 'Masa docelowa', 20, 400),
    wlasne_kcal: kcPoleCelu('kcWlKcal', 'Własne kcal', 500, 10000),
    wlasne_bialko: kcPoleCelu('kcWlB', 'Własne białko', 0, 1000),
    wlasne_tluszcz: kcPoleCelu('kcWlT', 'Własne tłuszcze', 0, 1000),
    wlasne_wegle: kcPoleCelu('kcWlW', 'Własne węglowodany', 0, 2000)
  };
  const blad = Object.values(pola).find((v) => typeof v === 'string');
  if (blad) { info.textContent = blad; return false; }
  const dane = Object.assign({
    plec: el('kcPlec').value || null,
    aktywnosc: el('kcAktywnosc').value ? Number(el('kcAktywnosc').value) : null,
    tempo: el('kcTempo').value ? Number(el('kcTempo').value) : null
  }, pola);
  info.textContent = 'Zapisuję…';
  const { data, error } = await db.from('kc_cel').update(dane).eq('user_id', mojeId).select('user_id');
  let blad2 = error;
  if (!error && (!data || !data.length)) blad2 = (await db.from('kc_cel').insert(dane)).error;
  if (blad2) { info.textContent = kcJestBrakTabeli(blad2) ? 'Brak tabel Kalorii w bazie. Uruchom sql/kalorie/kalorie.sql.' : 'Nie udało się zapisać: ' + blad2.message; return false; }
  kcCelDane = Object.assign({}, kcCelDane || {}, dane);
  info.textContent = 'Zapisano ✓';
  kcRysujCel();
  return true;
}

async function kcZapiszMase() {
  const info = el('kcMasaInfo');
  const dzien = el('kcMasaDzien').value || kcDzis();
  const kg = kcLiczba(el('kcMasaKg').value);
  if (kg === null || kg < 20 || kg > 400) { info.textContent = 'Podaj masę od 20 do 400 kg.'; return false; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dzien)) { info.textContent = 'Wybierz dzień.'; return false; }
  const { error } = await db.from('kc_masa').upsert({ dzien, kg }, { onConflict: 'user_id,dzien' });
  if (error) { info.textContent = kcJestBrakTabeli(error) ? 'Brak tabel Kalorii w bazie. Uruchom sql/kalorie/kalorie.sql.' : 'Nie udało się zapisać: ' + error.message; return false; }
  kcMasaDane = kcMasaDane.filter((m) => m.dzien !== dzien).concat({ dzien, kg }).sort((a, b) => b.dzien.localeCompare(a.dzien));
  info.textContent = 'Zapisano ✓';
  el('kcMasaKg').value = '';
  kcRysujCel();
  return true;
}

async function kcUsunMase(dzien) {
  if (!confirm('Usunąć wpis masy z ' + kcTytulDnia(dzien) + '?')) return;
  const { error } = await db.from('kc_masa').delete().eq('user_id', mojeId).eq('dzien', dzien);
  if (error) { alert('Nie udało się usunąć: ' + error.message); return; }
  kcMasaDane = kcMasaDane.filter((m) => m.dzien !== dzien);
  kcRysujCel();
}

(function kcPodepnijCel() {
  const form = el('kcCelForm');
  if (!form) return;
  KC_AKTYWNOSC.forEach(([v, n]) => { const o = kcEl('option', null, n); o.value = String(v); el('kcAktywnosc').append(o); });
  const pusta = kcEl('option', null, '—'); pusta.value = ''; el('kcAktywnosc').prepend(pusta);
  KC_TEMPO.forEach((v) => { const o = kcEl('option', null, kcFormatPole(v) + ' kg na tydzień'); o.value = String(v); el('kcTempo').append(o); });
  form.addEventListener('submit', (e) => { e.preventDefault(); kcZapiszCel(); });
  el('kcMasaZapisz').addEventListener('click', kcZapiszMase);
  el('kcMasaKg').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kcZapiszMase(); } });
})();

// ===== MOJE PRODUKTY: podstrona =====
const KC_ZRODLA = { wlasny: 'własny', podstawowy: 'poprawiony podstawowy', off: 'Open Food Facts' };
const KC_PROD_MAX = 200;   // tyle wierszy listy naraz (reszta po zawężeniu wyszukiwaniem)
let kcProdEdytowany = null; // id produktu w edycji, 'nowy' albo null

async function kcWczytajProdukty() {
  const ok = await kcWczytajMoje();
  if (ok) kcBlad(null);
  kcRysujProdukty();
}

function kcRysujProdukty() {
  const ul = el('kcProdLista');
  const fraza = el('kcProdSzukaj').value.trim();
  ul.replaceChildren();
  let lista = kcMoje.slice();
  if (fraza) lista = lista.filter((p) => kcPasuje(p.nazwa, fraza) > 0);
  lista.sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  if (kcProdEdytowany === 'nowy') {
    const li = kcEl('li', 'kcProd kcProdNowyWiersz');
    li.append(kcFormularzProduktu(null));
    ul.append(li);
  }
  lista.slice(0, KC_PROD_MAX).forEach((p) => {
    const li = kcEl('li', 'kcProd');
    li.dataset.id = p.id;
    if (String(kcProdEdytowany) === String(p.id)) li.append(kcFormularzProduktu(p));
    else kcWierszProduktu(li, p);
    ul.append(li);
  });
  const info = el('kcProdInfo');
  if (!kcMoje.length) info.textContent = 'Nie masz jeszcze własnych produktów. Zapisują się same, gdy poprawisz produkt przy dodawaniu albo użyjesz produktu z Open Food Facts.';
  else if (lista.length > KC_PROD_MAX) info.textContent = 'Moje produkty: ' + kcFormat(kcMoje.length) + '. Pokazuję ' + KC_PROD_MAX + ' pierwszych z ' + kcFormat(lista.length) + ', zawęź wyszukiwaniem.';
  else info.textContent = fraza ? 'Znaleziono: ' + kcFormat(lista.length) + ' z ' + kcFormat(kcMoje.length) + '.' : 'Moje produkty: ' + kcFormat(kcMoje.length) + '.';
}

function kcWierszProduktu(li, p) {
  const zrodlo = kcEl('span', 'kcProdZrodlo', KC_ZRODLA[p.zrodlo] || p.zrodlo);
  zrodlo.dataset.zrodlo = p.zrodlo;
  const wartosci = kcMetaProduktu(p) + (p.porcja ? ' · porcja ' + kcFormat(p.porcja, p.porcja % 1 ? 1 : 0) + ' g' : '') + (p.kod ? ' · kod ' + p.kod : '');
  const edytuj = kcBtn('✎ Edytuj', 'kcProdEdytuj', () => { kcProdEdytowany = p.id; kcRysujProdukty(); kcFokusFormularza(); });
  const usun = kcBtn('Usuń', 'btn-usun kcProdUsun', () => kcUsunProdukt(p.id));
  usun.setAttribute('aria-label', 'Usuń produkt: ' + p.nazwa);
  li.append(kcEl('span', 'kcProdNazwa', p.nazwa), zrodlo, kcEl('span', 'kcProdWartosci', wartosci), edytuj, usun);
}

function kcFokusFormularza() {
  const f = el('kcProdLista').querySelector('.kcProdForm .kcFNazwa');
  if (f) f.focus();
}

function kcFormularzProduktu(p) {
  const f = kcEl('form', 'kcProdForm');
  f.autocomplete = 'off';
  const pole = (klasa, etykieta, wartosc, tryb) => {
    const l = kcEl('label', 'kcFPole', etykieta + ' ');
    const i = kcEl('input', klasa);
    i.type = 'text';
    if (tryb) i.inputMode = tryb;
    i.value = wartosc === null || wartosc === undefined ? '' : (typeof wartosc === 'number' ? kcFormatPole(wartosc) : wartosc);
    l.append(i);
    return l;
  };
  f.append(
    pole('kcFNazwa', 'Nazwa', p ? p.nazwa : ''),
    pole('kcFKcal', 'kcal / 100 g', p ? p.kcal : null, 'decimal'),
    pole('kcFB', 'Białko (g)', p ? p.b : null, 'decimal'),
    pole('kcFT', 'Tłuszcze (g)', p ? p.t : null, 'decimal'),
    pole('kcFW', 'Węglowodany (g)', p ? p.w : null, 'decimal'),
    pole('kcFPorcja', 'Porcja (g)', p ? p.porcja : null, 'decimal'),
    pole('kcFKod', 'Kod kreskowy', p ? p.kod : '', 'numeric')
  );
  f.querySelector('.kcFNazwa').maxLength = 100;
  const blad = kcEl('p', 'kcFBlad');
  blad.setAttribute('aria-live', 'polite');
  const przyciski = kcEl('div', 'kcFPrzyciski');
  const zapisz = kcEl('button', 'btn kcFZapisz', p ? 'Zapisz' : 'Dodaj produkt');
  zapisz.type = 'submit';
  przyciski.append(kcBtn('Anuluj', 'kcFAnuluj', () => { kcProdEdytowany = null; kcRysujProdukty(); }), zapisz);
  f.append(blad, przyciski);
  f.addEventListener('submit', (e) => { e.preventDefault(); kcZapiszProdukt(p ? p.id : null, f); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); kcProdEdytowany = null; kcRysujProdukty(); } });
  return f;
}

// czyta i sprawdza formularz; { dane } albo { blad } (złe pola dostają klasę zly)
function kcCzytajFormularzProduktu(f) {
  f.querySelectorAll('.zly').forEach((x) => x.classList.remove('zly'));
  const zle = (klasa, tekst) => { f.querySelector(klasa).classList.add('zly'); return { blad: tekst }; };
  const t = (klasa) => f.querySelector(klasa).value.trim();
  const nazwa = t('.kcFNazwa').replace(/\s+/g, ' ');
  if (!nazwa || nazwa.length > 100) return zle('.kcFNazwa', 'Podaj nazwę (do 100 znaków).');
  const kcal = kcLiczba(t('.kcFKcal'));
  if (kcal === null || kcal < 0 || kcal > 900) return zle('.kcFKcal', 'kcal na 100 g: od 0 do 900.');
  const makro = {};
  for (const [klasa, k] of [['.kcFB', 'b'], ['.kcFT', 't'], ['.kcFW', 'w']]) {
    const v = t(klasa) === '' ? 0 : kcLiczba(t(klasa));
    if (v === null || v < 0 || v > 100) return zle(klasa, 'Białko, tłuszcze i węglowodany: od 0 do 100 g.');
    makro[k] = v;
  }
  if (makro.b + makro.t + makro.w > 100.05) { f.querySelector('.kcFB').classList.add('zly'); return { blad: 'Białko, tłuszcze i węglowodany razem nie mogą przekraczać 100 g na 100 g produktu.' }; }
  const porcja = t('.kcFPorcja') === '' ? null : kcLiczba(t('.kcFPorcja'));
  if (t('.kcFPorcja') !== '' && (porcja === null || porcja < 1 || porcja > 2000)) return zle('.kcFPorcja', 'Porcja: od 1 do 2000 g albo puste.');
  const kod = t('.kcFKod') || null;
  if (kod && !kcJestKod(kod)) return zle('.kcFKod', 'Kod kreskowy: od 8 do 14 cyfr albo puste.');
  return { dane: { nazwa, kcal, bialko: makro.b, tluszcz: makro.t, wegle: makro.w, porcja_g: porcja, kod } };
}

async function kcZapiszProdukt(id, f) {
  const w = kcCzytajFormularzProduktu(f);
  const blad = f.querySelector('.kcFBlad');
  blad.textContent = w.blad || '';
  if (w.blad) return false;
  if (id === null) {
    const r = await kcWstawProdukt(Object.assign(w.dane, { zrodlo: 'wlasny' }));
    if (r.blad) { blad.textContent = 'Nie udało się zapisać: ' + r.blad.message; return false; }
  } else {
    const { error } = await db.from('kc_produkty').update(w.dane).eq('id', id).eq('user_id', mojeId);
    if (error) { blad.textContent = 'Nie udało się zapisać: ' + error.message; return false; }
    const p = kcMoje.find((x) => String(x.id) === String(id));
    if (p) Object.assign(p, kcMapujProdukt(Object.assign({ id, zrodlo: p.zrodlo, zrodlo_id: p.zrodlo_id }, w.dane)));
  }
  kcProdEdytowany = null;
  kcRysujProdukty();
  return true;
}

async function kcUsunProdukt(id) {
  const p = kcMoje.find((x) => String(x.id) === String(id));
  if (!p) return;
  const dopisek = p.zrodlo === 'podstawowy' ? ' W wyszukiwarce wróci produkt podstawowy.' : '';
  if (!confirm('Usunąć „' + p.nazwa + '” z moich produktów? Wpisy w dzienniku zostaną bez zmian.' + dopisek)) return;
  const { error } = await db.from('kc_produkty').delete().eq('id', id).eq('user_id', mojeId);
  if (error) { alert('Nie udało się usunąć: ' + error.message); return; }
  kcMoje = kcMoje.filter((x) => x !== p);
  kcRysujProdukty();
}

(function kcPodepnijProdukty() {
  const s = el('kcProdSzukaj');
  if (!s) return;
  s.addEventListener('input', kcRysujProdukty);
  s.addEventListener('keydown', (e) => { if (e.key === 'Escape') { s.value = ''; kcRysujProdukty(); } });
  el('kcProdNowy').addEventListener('click', () => { kcProdEdytowany = 'nowy'; kcRysujProdukty(); kcFokusFormularza(); });
})();
