// ===== Trening → Profil: ludzik z partiami ciała i rangami treningowymi =====
// Ranga partii liczy się ze średniej wszystkich jej ćwiczeń: średnie najlepsze szacowane maksimum (e1RM)
// i średni progres (od pierwszego dnia ćwiczenia) muszą naraz przekroczyć próg.
// Progi, nazwy i kolory ustawia admin (Użytkownicy → Rangi, rangi_ustawienia.dane.trening).
// Partię ćwiczenia podpowiada nazwa, a wybór użytkownika zapisuje się w tabeli cwiczenia_partie.
// Profil widzi tylko właściciel (wyniki treningu są prywatne). SQL: sql/trening/trening_profil.sql.

// ----- stałe -----
const TP_PARTIE = [
  { id: 'klatka', nazwa: 'Klatka', widok: 'przod' },
  { id: 'plecy', nazwa: 'Plecy', widok: 'tyl' },
  { id: 'barki', nazwa: 'Barki', widok: 'oba' },
  { id: 'biceps', nazwa: 'Biceps', widok: 'przod' },
  { id: 'triceps', nazwa: 'Triceps', widok: 'tyl' },
  { id: 'przedramiona', nazwa: 'Przedramiona', widok: 'oba' },
  { id: 'brzuch', nazwa: 'Brzuch', widok: 'przod' },
  { id: 'uda_przod', nazwa: 'Uda przód', widok: 'przod' },
  { id: 'posladki', nazwa: 'Pośladki i uda tył', widok: 'tyl' },
  { id: 'lydki', nazwa: 'Łydki', widok: 'oba' }
];
const TP_RANGI_DOM = [
  { nazwa: 'Początkujący', kolor: '#9CA3AF' },
  { nazwa: 'Amator', kolor: '#CD7F32' },
  { nazwa: 'Zaawansowany', kolor: '#C0C0C0' },
  { nazwa: 'Silny', kolor: '#FFD700' },
  { nazwa: 'Elita', kolor: '#E040FB' }
];
const TP_PROGRES_DOM = [0, 10, 25, 50, 100];   // % progresu, wspólne dla wszystkich partii
const TP_KG_DOM = {                             // najlepsze e1RM ćwiczenia w partii
  klatka: [40, 60, 80, 100, 130],
  plecy: [40, 60, 80, 100, 130],
  barki: [25, 40, 55, 70, 90],
  biceps: [15, 25, 35, 45, 55],
  triceps: [15, 25, 35, 45, 60],
  przedramiona: [10, 20, 30, 40, 50],
  brzuch: [10, 20, 30, 45, 60],
  uda_przod: [50, 80, 110, 140, 180],
  posladki: [50, 80, 120, 160, 200],
  lydki: [30, 50, 80, 110, 150]
};
// podpowiedź partii z nazwy: pierwsza pasująca fraza (tekst bez polskich znaków);
// szczegółowe frazy stoją przed ogólnymi („uginanie nog” przed „uginanie”, „rumunsk” przed „martwy”)
const TP_FRAZY = [
  ['uginanie nog', 'posladki'], ['leg curl', 'posladki'], ['rumunsk', 'posladki'], ['rdl', 'posladki'],
  ['hip thrust', 'posladki'], ['glute', 'posladki'], ['mostek', 'posladki'], ['unoszenie bioder', 'posladki'],
  ['odwodzenie', 'posladki'], ['posladk', 'posladki'], ['na prostych nogach', 'posladki'],
  ['prostowanie nog', 'uda_przod'], ['wyprost nog', 'uda_przod'], ['leg extension', 'uda_przod'],
  ['unoszenie nog', 'brzuch'], ['wznosy nog', 'brzuch'], ['nog w zwisie', 'brzuch'], ['kolan w zwisie', 'brzuch'], ['rowerek', 'brzuch'],
  ['przysiad', 'uda_przod'], ['squat', 'uda_przod'], ['wypych', 'uda_przod'], ['leg press', 'uda_przod'], ['suwnic', 'uda_przod'],
  ['wykrok', 'uda_przod'], ['bulgar', 'uda_przod'], ['lunge', 'uda_przod'], ['hack', 'uda_przod'], ['uda', 'uda_przod'],
  ['wspiec', 'lydki'], ['lydk', 'lydki'], ['calf', 'lydki'],
  ['face pull', 'barki'], ['odwrotne rozpietki', 'barki'], ['nad glowe', 'barki'], ['ohp', 'barki'], ['zolniersk', 'barki'],
  ['militar', 'barki'], ['arnold', 'barki'], ['wznos', 'barki'], ['barki', 'barki'], ['bark', 'barki'], ['overhead', 'barki'], ['lateral', 'barki'],
  ['martwy', 'plecy'], ['deadlift', 'plecy'], ['wioslow', 'plecy'], ['podciag', 'plecy'], ['sciag', 'plecy'], ['drazk', 'plecy'],
  ['przyciag', 'plecy'], ['pull up', 'plecy'], ['pullup', 'plecy'], ['szrug', 'plecy'], ['shrug', 'plecy'], ['plecy', 'plecy'], ['plec', 'plecy'],
  ['francusk', 'triceps'], ['triceps', 'triceps'], ['prostowanie ram', 'triceps'], ['prostowanie przedramion', 'triceps'],
  ['pushdown', 'triceps'], ['dipy', 'triceps'], ['porecz', 'triceps'], ['waskim', 'triceps'], ['waskie', 'triceps'],
  ['kickback', 'triceps'], ['skull', 'triceps'],
  ['nadgarst', 'przedramiona'], ['przedrami', 'przedramiona'], ['farmer', 'przedramiona'], ['wrist', 'przedramiona'],
  ['uginanie', 'biceps'], ['biceps', 'biceps'], ['curl', 'biceps'], ['mlotk', 'biceps'], ['modlitewn', 'biceps'],
  ['brzuch', 'brzuch'], ['plank', 'brzuch'], ['deska', 'brzuch'], ['allah', 'brzuch'], ['spiec', 'brzuch'], ['crunch', 'brzuch'],
  ['skret', 'brzuch'], ['russian', 'brzuch'], ['scyzoryk', 'brzuch'], ['rolka', 'brzuch'], ['kolko', 'brzuch'],
  ['wycisk', 'klatka'], ['bench', 'klatka'], ['rozpietk', 'klatka'], ['pompk', 'klatka'], ['butterfly', 'klatka'],
  ['pec deck', 'klatka'], ['krzyzowanie', 'klatka'], ['klatk', 'klatka'], ['dips', 'triceps']
];

// ----- stan -----
let tpPartie = {};          // klucz nazwy ćwiczenia → partia zapisana w bazie (albo 'brak')
let tpDaneAdmina = {};      // różnice od domyślnych z rangi_ustawienia.dane.trening
let tpSerie = null;         // moje serie z datą treningu (null = jeszcze nie wczytane)
let tpBrakTabeli = false;   // brak tabeli cwiczenia_partie (nie uruchomiono sql/trening/trening_profil.sql)
let tpBladSerii = '';
let tpWybrana = null;       // partia podświetlona na liście
let tpPartieWczytane = false; // czy partie z tabeli są już w pamięci (też bez otwierania Profilu)
let tpPartieObietnica = null;

// ----- czyste funkcje -----
function tpKlucz(nazwa) {
  return String(nazwa || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function tpBezZnakow(t) {
  const z = { 'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z' };
  return tpKlucz(t).replace(/[ąćęłńóśźż]/g, (c) => z[c]);
}

function tpPodpowiedz(nazwa) {
  const t = tpBezZnakow(nazwa);
  if (!t) return null;
  const f = TP_FRAZY.find(([fraza]) => t.includes(fraza));
  return f ? f[1] : null;
}

// partia ćwiczenia: zapisana w bazie wygrywa z podpowiedzią; 'brak' = świadomie bez partii
function tpPartiaCwiczenia(nazwa) {
  const k = tpKlucz(nazwa);
  if (Object.prototype.hasOwnProperty.call(tpPartie, k)) {
    const p = tpPartie[k];
    return { partia: p === 'brak' ? null : p, zapisana: true };
  }
  return { partia: tpPodpowiedz(nazwa), zapisana: false };
}

function tpNazwaPartii(id) {
  const p = TP_PARTIE.find((x) => x.id === id);
  return p ? p.nazwa : '';
}

function tpRosnace(p, odZera) {
  return Array.isArray(p) && p.length === 5
    && p.every((x, i) => typeof x === 'number' && isFinite(x) && (odZera ? x >= 0 : x > 0) && (i === 0 || x > p[i - 1]));
}

// zostawia tylko poprawne ustawienia (dane z bazy mogą być dowolne)
function tpPoprawUstawienia(dane) {
  const wynik = {};
  if (!dane || typeof dane !== 'object') return wynik;
  if (Array.isArray(dane.rangi) && dane.rangi.length === 5 && dane.rangi.every((r) => r && typeof r === 'object'
    && typeof r.nazwa === 'string' && r.nazwa.trim().length >= 1 && r.nazwa.trim().length <= 20
    && typeof r.kolor === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.kolor)))
    wynik.rangi = dane.rangi.map((r) => ({ nazwa: r.nazwa.trim(), kolor: r.kolor.toUpperCase() }));
  if (tpRosnace(dane.progres, true)) wynik.progres = dane.progres.slice();
  if (dane.kg && typeof dane.kg === 'object') {
    TP_PARTIE.forEach(({ id }) => {
      if (tpRosnace(dane.kg[id], false)) (wynik.kg || (wynik.kg = {}))[id] = dane.kg[id].slice();
    });
  }
  return wynik;
}

// pełne ustawienia: domyślne + różnice od admina
function tpUstawienia(roznice) {
  const r = tpPoprawUstawienia(roznice === undefined ? tpDaneAdmina : roznice);
  const kg = {};
  TP_PARTIE.forEach(({ id }) => { kg[id] = (r.kg && r.kg[id] ? r.kg[id] : TP_KG_DOM[id]).slice(); });
  return {
    rangi: (r.rangi || TP_RANGI_DOM).map((x) => ({ ...x })),
    progres: (r.progres || TP_PROGRES_DOM).slice(),
    kg
  };
}

// ćwiczenia z serii: najlepsza seria każdego dnia, potem najlepsze e1RM i progres od pierwszego dnia
function tpCwiczenia(serie) {
  const dni = {};
  const nazwy = {};
  (serie || []).forEach((s) => {
    const kg = Number(s.kg) || 0;
    const powt = Number(s.powtorzenia) || 0;
    const data = s.treningi && s.treningi.data;
    if (kg <= 0 || powt <= 0 || !data || !String(s.cwiczenie || '').trim()) return;
    const k = tpKlucz(s.cwiczenie);
    if (!nazwy[k]) nazwy[k] = String(s.cwiczenie).trim();
    const d = dni[k] || (dni[k] = {});
    d[data] = Math.max(d[data] || 0, e1rm(kg, powt));
  });
  const wynik = {};
  Object.entries(dni).forEach(([k, d]) => {
    const daty = Object.keys(d).sort();
    const pierwsze = d[daty[0]];
    const najlepsze = Math.max(...daty.map((x) => d[x]));
    wynik[k] = { nazwa: nazwy[k], najlepsze, pierwsze, progres: pierwsze > 0 ? (najlepsze - pierwsze) / pierwsze * 100 : 0, dni: daty.length };
  });
  return wynik;
}

function tpPoziom(najlepsze, progres, progiKg, progiProgres) {
  let p = 0;
  while (p < 5 && najlepsze >= progiKg[p] && progres >= progiProgres[p]) p++;
  return p;
}

function tpLiczba(x) {
  return String(Math.round(x * 10) / 10).replace('.', ',');
}

// rangi wszystkich partii: średnia ze wszystkich ćwiczeń partii (najlepsze e1RM i progres)
function tpRangiPartii(cwiczenia, us) {
  const wynik = {};
  TP_PARTIE.forEach(({ id }) => { wynik[id] = { poziom: 0, cwiczenia: [], srednia: null, ulamek: 0, brakuje: 'Brak ćwiczeń z ciężarem w tej partii.' }; });
  Object.values(cwiczenia || {}).forEach((c) => {
    const partia = tpPartiaCwiczenia(c.nazwa).partia;
    if (partia && wynik[partia]) wynik[partia].cwiczenia.push({ nazwa: c.nazwa, najlepsze: c.najlepsze, progres: c.progres });
  });
  Object.entries(wynik).forEach(([id, w]) => {
    if (!w.cwiczenia.length) return;
    w.cwiczenia.sort((a, b) => b.najlepsze - a.najlepsze);
    const n = w.cwiczenia.length;
    const s = { kg: w.cwiczenia.reduce((x, c) => x + c.najlepsze, 0) / n, progres: w.cwiczenia.reduce((x, c) => x + c.progres, 0) / n };
    w.srednia = s;
    const kg = us.kg[id];
    const pr = us.progres;
    const p = w.poziom = tpPoziom(s.kg, s.progres, kg, pr);
    if (p >= 5) { w.ulamek = 1; w.brakuje = 'Najwyższa ranga.'; return; }
    const kgPrzed = p > 0 ? kg[p - 1] : 0;
    const prPrzed = p > 0 ? pr[p - 1] : 0;
    const uKg = Math.min(1, Math.max(0, (s.kg - kgPrzed) / (kg[p] - kgPrzed)));
    const uPr = pr[p] - prPrzed <= 0 ? 1 : Math.min(1, Math.max(0, (s.progres - prPrzed) / (pr[p] - prPrzed)));
    w.ulamek = Math.min(uKg, uPr);
    const braki = [];
    if (s.kg < kg[p]) braki.push(tpLiczba(kg[p] - s.kg) + ' kg');
    if (s.progres < pr[p]) braki.push(Math.ceil(pr[p] - s.progres) + '% progresu');
    w.brakuje = 'Do rangi ' + us.rangi[p].nazwa + ': średnio jeszcze ' + braki.join(' i ') + '.';
  });
  return wynik;
}

function tpOdmianaCwiczen(n) {
  if (n === 1) return '1 ćwiczenie';
  const k = n % 10, s = n % 100;
  return n + ((k >= 2 && k <= 4 && !(s >= 12 && s <= 14)) ? ' ćwiczenia' : ' ćwiczeń');
}

function tpProcent(x) {
  return (x >= 0 ? '+' : '') + Math.round(x) + '%';
}

// ===== dane =====
function tpJestBrakTabeli(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find/i.test(error.message || ''));
}

function tpKomunikatBrakTabeli() {
  return 'Wybrane partie zapiszą się po uruchomieniu sql/trening/trening_profil.sql w Supabase. Do tego czasu działają do odświeżenia strony.';
}

// moje serie z datą treningu, porcjami po 1000 (zwykłe zapytanie oddaje najwyżej 1000 wierszy)
async function tpPobierzSerie() {
  const wynik = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await db.from('serie').select('cwiczenie, kg, powtorzenia, treningi(data)')
      .gt('kg', 0).order('id').range(od, od + 999);
    if (error) throw error;
    wynik.push(...(data || []));
    if (!data || data.length < 1000) return wynik;
  }
}

async function tpWczytaj() {
  if (!el('trProfil')) return;
  const [serie, partie, ustawienia] = await Promise.all([
    tpPobierzSerie().then((d) => ({ d }), (e) => ({ e })),
    tpWczytajPartie(true),
    db.from('rangi_ustawienia').select('dane').eq('id', 1).maybeSingle()
  ]);
  tpBladSerii = serie.e ? 'Nie udało się wczytać treningów: ' + (serie.e.message || serie.e) : '';
  tpSerie = serie.d || [];
  if (!ustawienia.error) tpDaneAdmina = (ustawienia.data && ustawienia.data.dane && ustawienia.data.dane.trening) || {};
  tpRysuj();
}

// partie z tabeli; przy błędzie zostają wybory z pamięci (bez tabeli działają do odświeżenia strony)
function tpWczytajPartie(odNowa) {
  if (tpPartieObietnica && !odNowa) return tpPartieObietnica;
  tpPartieObietnica = db.from('cwiczenia_partie').select('nazwa, partia').then(({ data, error }) => {
    tpPartieWczytane = true;
    if (error) {
      tpBrakTabeli = tpJestBrakTabeli(error);
      if (!tpBrakTabeli) console.warn('Profil treningowy: partie ćwiczeń', error.message);
      return;
    }
    tpBrakTabeli = false;
    tpPartie = {};
    (data || []).forEach((r) => { tpPartie[tpKlucz(r.nazwa)] = r.partia; });
  });
  return tpPartieObietnica;
}

// zapisuje partię ćwiczenia; przy błędzie zostaje w pamięci (do odświeżenia strony)
async function tpZapiszPartie(nazwa, partia) {
  const k = tpKlucz(nazwa);
  if (!k) return false;
  tpPartie[k] = partia;
  if (tpBrakTabeli) return false;
  const { error } = await db.from('cwiczenia_partie').upsert({ nazwa: k, partia }, { onConflict: 'user_id,nazwa' });
  if (error) {
    tpBrakTabeli = tpJestBrakTabeli(error);
    if (!tpBrakTabeli) console.warn('Profil treningowy: zapis partii', error.message);
    return false;
  }
  return true;
}

// ===== rysowanie =====
function tpEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

const TP_SVG = 'http://www.w3.org/2000/svg';
function tpSvg(tag, atrybuty) {
  const e = document.createElementNS(TP_SVG, tag);
  Object.entries(atrybuty || {}).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

// kształty partii: [cx, cy, rx, ry] w układzie 120 × 260, osobno dla przodu i tyłu
const TP_KSZTALTY = {
  przod: {
    barki: [[34, 58, 11, 9], [86, 58, 11, 9]],
    klatka: [[49, 73, 13, 11], [71, 73, 13, 11]],
    biceps: [[26, 88, 6, 13], [94, 88, 6, 13]],
    przedramiona: [[24, 118, 5, 14], [96, 118, 5, 14]],
    brzuch: [[60, 106, 11, 20]],
    uda_przod: [[50, 162, 9, 27], [70, 162, 9, 27]],
    lydki: [[49, 214, 6, 18], [71, 214, 6, 18]]
  },
  tyl: {
    barki: [[34, 58, 11, 9], [86, 58, 11, 9]],
    plecy: [[49, 84, 12, 24], [71, 84, 12, 24]],
    triceps: [[26, 88, 6, 13], [94, 88, 6, 13]],
    przedramiona: [[24, 118, 5, 14], [96, 118, 5, 14]],
    posladki: [[51, 136, 10, 10], [69, 136, 10, 10], [50, 167, 8, 21], [70, 167, 8, 21]],
    lydki: [[49, 214, 7, 19], [71, 214, 7, 19]]
  }
};

function tpSylwetka(svg) {
  const g = tpSvg('g', { class: 'tpSylwetka', 'aria-hidden': 'true' });
  g.append(
    tpSvg('circle', { cx: 60, cy: 24, r: 14 }),
    tpSvg('rect', { x: 54, y: 36, width: 12, height: 10, rx: 3 }),
    tpSvg('rect', { x: 33, y: 46, width: 54, height: 94, rx: 18 }),
    tpSvg('rect', { x: 18, y: 50, width: 15, height: 84, rx: 7 }),
    tpSvg('rect', { x: 87, y: 50, width: 15, height: 84, rx: 7 }),
    tpSvg('circle', { cx: 25, cy: 140, r: 6 }),
    tpSvg('circle', { cx: 95, cy: 140, r: 6 }),
    tpSvg('rect', { x: 40, y: 128, width: 19, height: 112, rx: 9 }),
    tpSvg('rect', { x: 61, y: 128, width: 19, height: 112, rx: 9 }),
    tpSvg('ellipse', { cx: 49, cy: 246, rx: 9, ry: 4 }),
    tpSvg('ellipse', { cx: 71, cy: 246, rx: 9, ry: 4 })
  );
  svg.append(g);
}

function tpLudzik(rangi, us, widok) {
  const svg = tpSvg('svg', { viewBox: '0 0 120 260', class: 'tpSvg', 'data-widok': widok, role: 'group',
    'aria-label': widok === 'przod' ? 'Przód' : 'Tył' });
  tpSylwetka(svg);
  Object.entries(TP_KSZTALTY[widok]).forEach(([id, ksztalty]) => {
    const r = rangi[id];
    const opis = tpNazwaPartii(id) + ' · ' + (r.poziom ? us.rangi[r.poziom - 1].nazwa : 'bez rangi');
    const g = tpSvg('g', { class: 'tpPartiaSvg' + (r.poziom ? '' : ' tpBezRangi') + (tpWybrana === id ? ' tpWybrana' : ''),
      'data-partia': id, 'data-poziom': r.poziom, tabindex: '0', role: 'button', 'aria-label': opis });
    if (r.poziom) g.style.setProperty('--tp-kolor', us.rangi[r.poziom - 1].kolor);
    const t = tpSvg('title');
    t.textContent = opis;
    g.append(t);
    const skala = (r.poziom ? 1 + 0.07 * r.poziom : 0.9).toFixed(2);   // mięśnie rosną razem z rangą
    ksztalty.forEach(([cx, cy, rx, ry]) => g.append(tpSvg('ellipse', { cx, cy, rx, ry,
      transform: `translate(${cx} ${cy}) scale(${skala}) translate(${-cx} ${-cy})` })));
    svg.append(g);
  });
  return svg;
}

function tpWybierz(id, przewin) {
  tpWybrana = tpWybrana === id && !przewin ? null : id;
  document.querySelectorAll('#trProfil [data-partia]').forEach((e) =>
    e.classList.toggle('tpWybrana', e.dataset.partia === tpWybrana));
  const w = document.querySelector('.tpPartia[data-partia="' + id + '"]');
  if (przewin && w && w.scrollIntoView) w.scrollIntoView({ block: 'nearest' });
}

function tpWierszPartii(p, r, us) {
  const w = tpEl('div', 'tpPartia' + (r.poziom ? '' : ' tpBezRangi') + (tpWybrana === p.id ? ' tpWybrana' : ''));
  w.dataset.partia = p.id;
  w.setAttribute('role', 'button');
  w.tabIndex = 0;
  const gora = tpEl('div', 'tpPartiaGora');
  const ranga = tpEl('span', 'tpRanga', r.poziom ? us.rangi[r.poziom - 1].nazwa : '—');
  if (r.poziom) ranga.style.setProperty('--tp-kolor', us.rangi[r.poziom - 1].kolor);
  gora.append(tpEl('span', 'tpPartiaNazwa', p.nazwa), ranga);
  const cw = tpEl('div', 'tpCw', r.srednia
    ? tpOdmianaCwiczen(r.cwiczenia.length) + ' · średnio ' + tpLiczba(r.srednia.kg) + ' kg · ' + tpProcent(r.srednia.progres)
    : 'Brak ćwiczeń');
  const lista = tpEl('ul', 'tpCwPartiiLista');
  r.cwiczenia.forEach((c) => lista.append(tpEl('li', '', c.nazwa + ' · ' + tpLiczba(c.najlepsze) + ' kg · ' + tpProcent(c.progres))));
  if (!r.cwiczenia.length) lista.hidden = true;
  const pasek = tpEl('div', 'tpPasek');
  const proc = Math.round(r.ulamek * 100);
  pasek.setAttribute('role', 'progressbar');
  pasek.setAttribute('aria-valuemin', '0');
  pasek.setAttribute('aria-valuemax', '100');
  pasek.setAttribute('aria-valuenow', String(proc));
  pasek.setAttribute('aria-label', 'Postęp do następnej rangi: ' + p.nazwa);
  const wyp = tpEl('div', 'tpPasekWypelnienie');
  wyp.style.width = proc + '%';
  if (r.poziom) wyp.style.setProperty('--tp-kolor', us.rangi[r.poziom - 1].kolor); // kolor paska = kolor obecnej rangi
  pasek.append(wyp);
  w.append(gora, cw, lista, pasek, tpEl('div', 'tpBrakuje', r.brakuje));
  return w;
}

function tpListaPartii(klasaLubId, zPusta) {
  const s = document.createElement('select');
  if (klasaLubId.startsWith('#')) s.id = klasaLubId.slice(1); else s.className = klasaLubId;
  s.setAttribute('aria-label', 'Partia ciała');
  const opcje = (zPusta ? [['', '— partia —']] : []).concat([['brak', '— brak —']], TP_PARTIE.map((p) => [p.id, p.nazwa]));
  opcje.forEach(([v, n]) => { const o = document.createElement('option'); o.value = v; o.textContent = n; s.append(o); });
  return s;
}

// ćwiczenia z historii serii i z moich planów (bez powtórzeń po kluczu nazwy)
function tpWszystkieCwiczenia(cwiczenia) {
  const lista = {};
  Object.entries(cwiczenia).forEach(([k, c]) => { lista[k] = { nazwa: c.nazwa, najlepsze: c.najlepsze }; });
  (typeof trPlanyDane !== 'undefined' && trPlanyDane ? trPlanyDane : []).forEach((p) =>
    (p.plan_cwiczenia || []).forEach((c) => {
      const k = tpKlucz(c.nazwa);
      if (k && !lista[k]) lista[k] = { nazwa: String(c.nazwa).trim(), najlepsze: 0 };
    }));
  return Object.values(lista).sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
}

function tpRysujCwiczenia(cwiczenia) {
  const ul = el('tpCwLista');
  const wszystkie = tpWszystkieCwiczenia(cwiczenia);
  el('tpCwTytul').textContent = 'Ćwiczenia i partie (' + wszystkie.length + ')';
  ul.replaceChildren();
  if (!wszystkie.length) { ul.append(tpEl('li', 'tpPusto', 'Brak ćwiczeń w planach i treningach.')); return; }
  wszystkie.forEach((c) => {
    const li = tpEl('li', 'tpCwWiersz');
    const { partia, zapisana } = tpPartiaCwiczenia(c.nazwa);
    const s = tpListaPartii('tpCwPartia', false);
    s.value = partia || 'brak';
    s.setAttribute('aria-label', 'Partia ćwiczenia ' + c.nazwa);
    s.addEventListener('change', async () => {
      await tpZapiszPartie(c.nazwa, s.value);
      tpRysuj();
    });
    li.append(tpEl('span', 'tpCwNazwa', c.nazwa), s);
    if (!zapisana) li.append(tpEl('span', 'tpPodpowiedzZnak', 'podpowiedź'));
    if (c.najlepsze) li.append(tpEl('span', 'tpCwE1rm', tpLiczba(c.najlepsze) + ' kg'));
    ul.append(li);
  });
}

function tpRysuj() {
  if (!el('trProfil') || tpSerie === null) return;
  const us = tpUstawienia();
  const cwiczenia = tpCwiczenia(tpSerie);
  const rangi = tpRangiPartii(cwiczenia, us);
  el('tpBlad').textContent = [tpBladSerii, tpBrakTabeli ? tpKomunikatBrakTabeli() : ''].filter(Boolean).join(' ');

  const L = el('tpLudzik');
  L.replaceChildren(tpLudzik(rangi, us, 'przod'), tpLudzik(rangi, us, 'tyl'));
  if (!Object.keys(cwiczenia).length) L.append(tpEl('p', 'tpPusto', 'Zapisz kilka treningów z ciężarem, żeby zobaczyć rangi partii.'));

  const leg = el('tpLegenda');
  leg.replaceChildren(...us.rangi.map((r, i) => {
    const e = tpEl('span', 'tpLegendaPoz');
    const k = tpEl('span', 'tpLegendaKolor');
    k.style.setProperty('--tp-kolor', r.kolor);
    e.append(k, (i + 1) + '. ' + r.nazwa);
    return e;
  }));

  el('tpLista').replaceChildren(...TP_PARTIE.map((p) => tpWierszPartii(p, rangi[p.id], us)));
  tpRysujCwiczenia(cwiczenia);
}

// klik i klawiatura: partia na ludziku ↔ wiersz na liście
(function () {
  const sekcja = el('trProfil');
  if (!sekcja) return;
  const cel = (e) => e.target.closest && e.target.closest('#tpLudzik [data-partia], #tpLista .tpPartia');
  sekcja.addEventListener('click', (e) => {
    const c = cel(e);
    if (c) tpWybierz(c.dataset.partia || c.getAttribute('data-partia'), !!c.closest('#tpLudzik'));
  });
  sekcja.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const c = cel(e);
    if (!c || c !== e.target) return;
    e.preventDefault();
    tpWybierz(c.getAttribute('data-partia'), !!c.closest('#tpLudzik'));
  });
})();

// ===== partia przy tworzeniu i edycji ćwiczenia (edycja planu, dodanie ćwiczenia do treningu) =====
// lista podąża za nazwą (zapisana partia albo podpowiedź), dopóki użytkownik sam jej nie zmieni
function tpPodepnijPodpowiedz(pole, lista) {
  if (!pole || !lista) return;
  lista.addEventListener('change', () => { lista.dataset.recznie = '1'; });
  const ustaw = () => {
    if (lista.dataset.recznie || !pole.value.trim()) return;
    const { partia, zapisana } = tpPartiaCwiczenia(pole.value);
    lista.value = partia || (zapisana ? 'brak' : '');
  };
  pole.addEventListener('input', ustaw);
  ustaw();   // istniejące ćwiczenie: od razu partia zapisana albo podpowiedziana
  if (!tpPartieWczytane) tpWczytajPartie().then(ustaw);   // zapisane partie także bez otwierania Profilu
}

function tpWyczyscListe(lista) {
  if (!lista) return;
  lista.value = '';
  delete lista.dataset.recznie;
}

// po dodaniu albo zapisie ćwiczenia: zapis tylko, gdy wybór różni się od tego, co i tak by wynikało
async function tpZapiszPoDodaniu(nazwa, wartosc) {
  if (!wartosc || !tpKlucz(nazwa)) return;
  const { partia, zapisana } = tpPartiaCwiczenia(nazwa);
  const obecna = zapisana ? (partia || 'brak') : partia;
  if (wartosc === obecna) return;
  const ok = await tpZapiszPartie(nazwa, wartosc);
  if (!ok && tpBrakTabeli) console.warn('Profil treningowy: ' + tpKomunikatBrakTabeli());
  if (tpSerie !== null) tpRysuj();
}

// ===== ustawienia admina: druga część Użytkownicy → Rangi =====
function tpAdmPole(klasa, wartosc, opis, dane) {
  const p = tpEl('input', klasa);
  p.type = 'text';
  p.value = String(wartosc);
  p.setAttribute('aria-label', opis);
  Object.entries(dane || {}).forEach(([k, v]) => { p.dataset[k] = v; });
  p.addEventListener('input', () => p.classList.remove('zly'));
  return p;
}

function tpAdmFormularz(us) {
  const f = tpEl('fieldset', 'raAdmGrupa');
  f.id = 'tpAdmin';
  f.append(tpEl('legend', '', 'Rangi treningowe (Trening → Profil)'),
    tpEl('p', 'raAdmPomoc', 'Ranga partii liczy się ze średniej wszystkich jej ćwiczeń: średnie najlepsze szacowane maksimum (kg) i średni progres od pierwszego treningu (%, próg wspólny dla wszystkich partii) muszą naraz przekroczyć próg.'));
  const rangi = tpEl('div', '');
  rangi.id = 'tpAdmRangi';
  us.rangi.forEach((r, i) => {
    const w = tpEl('div', 'tpAdmRanga');
    const kolor = tpEl('input', 'tpAdmKolor');
    kolor.type = 'color';
    kolor.value = r.kolor.toLowerCase();
    kolor.setAttribute('aria-label', 'Kolor rangi ' + (i + 1));
    const hex = tpAdmPole('tpAdmKolorHex', r.kolor.toUpperCase(), 'Kolor rangi ' + (i + 1) + ' (#RRGGBB)');
    hex.maxLength = 7;
    const nazwa = tpAdmPole('tpAdmNazwa', r.nazwa, 'Nazwa rangi ' + (i + 1));
    nazwa.maxLength = 20;
    const podglad = tpEl('span', 'tpRanga tpAdmPodglad');
    const odswiez = () => {
      podglad.textContent = nazwa.value.trim() || '…';
      if (/^#[0-9a-fA-F]{6}$/.test(hex.value.trim())) podglad.style.setProperty('--tp-kolor', hex.value.trim());
    };
    kolor.addEventListener('input', () => { hex.value = kolor.value.toUpperCase(); hex.classList.remove('zly'); odswiez(); });
    hex.addEventListener('input', () => { if (/^#[0-9a-fA-F]{6}$/.test(hex.value.trim())) kolor.value = hex.value.trim().toLowerCase(); odswiez(); });
    nazwa.addEventListener('input', odswiez);
    odswiez();
    w.append(tpEl('span', 'tpAdmNr', (i + 1) + '.'), nazwa, kolor, hex, podglad);
    rangi.append(w);
  });
  const progi = (pole, partia, wart, opis) => {
    const box = tpEl('span', 'raAdmProgi');
    wart.forEach((x, i) => box.append(tpAdmPole('raAdmProg tpAdmProg', String(x).replace('.', ','), opis + ', ranga ' + (i + 1),
      partia ? { partia } : { pole })));
    return box;
  };
  const progres = tpEl('div', 'raAdmZrodlo');
  progres.id = 'tpAdmProgres';
  progres.append(tpEl('span', 'raAdmZrodloNazwa', 'Progres (%)'), progi('progres', null, us.progres, 'Progres w procentach'));
  const kg = tpEl('div', '');
  kg.id = 'tpAdmKg';
  TP_PARTIE.forEach((p) => {
    const w = tpEl('div', 'raAdmZrodlo tpAdmPartia');
    w.dataset.partia = p.id;
    w.append(tpEl('span', 'raAdmZrodloNazwa', p.nazwa + ' (kg)'), progi(null, p.id, us.kg[p.id], p.nazwa + ' w kg'));
    kg.append(w);
  });
  f.append(rangi, progres, kg);
  return f;
}

function tpAdmProgi(pola, odZera) {
  let ok = true;
  const wart = pola.map((p) => raAdmLiczba(p.value, false));
  pola.forEach((p, i) => {
    const zly = !((odZera ? wart[i] >= 0 : wart[i] > 0) && wart[i] <= 100000) || (i > 0 && !(wart[i] > wart[i - 1]));
    p.classList.toggle('zly', zly);
    if (zly) ok = false;
  });
  return ok ? wart : null;
}

// różnice od domyślnych i lista błędów (pusta = można zapisać)
function tpZbierzFormularz() {
  const F = el('tpAdmin');
  const dane = {};
  const bledy = [];
  if (!F) return { dane, bledy };
  const rangi = [...F.querySelectorAll('.tpAdmRanga')].map((w) => {
    const n = w.querySelector('.tpAdmNazwa');
    const h = w.querySelector('.tpAdmKolorHex');
    const nazwa = n.value.trim();
    const kolor = h.value.trim().toUpperCase();
    n.classList.toggle('zly', !(nazwa.length >= 1 && nazwa.length <= 20));
    h.classList.toggle('zly', !/^#[0-9A-F]{6}$/.test(kolor));
    return { nazwa, kolor };
  });
  if (F.querySelector('.tpAdmRanga .zly')) bledy.push('Rangi treningowe: nazwa musi mieć od 1 do 20 znaków, a kolor postać #RRGGBB.');
  else if (!raRowne(rangi, TP_RANGI_DOM)) dane.rangi = rangi;
  const progres = tpAdmProgi([...F.querySelectorAll('.tpAdmProg[data-pole="progres"]')], true);
  if (!progres) bledy.push('Rangi treningowe: progi progresu muszą rosnąć (pierwszy może być 0).');
  else if (!raRowne(progres, TP_PROGRES_DOM)) dane.progres = progres;
  let zleKg = false;
  TP_PARTIE.forEach(({ id }) => {
    const p = tpAdmProgi([...F.querySelectorAll('.tpAdmProg[data-partia="' + id + '"]')], false);
    if (!p) zleKg = true;
    else if (!raRowne(p, TP_KG_DOM[id])) (dane.kg || (dane.kg = {}))[id] = p;
  });
  if (zleKg) bledy.push('Rangi treningowe: progi ciężaru muszą być większe od zera i rosnąć.');
  return { dane, bledy };
}
