// ===== CYKL: dziennik cyklu partnerki z podglądem dla partnera =====
// Sekcja „na próbę”, tylko dla wybranych: menu pojawia się, gdy użytkownik włączył ją w Moim profilu
// (klucz zenithCyklWlaczony, zapisany na koncie) albo gdy ktoś udostępnił mu podgląd (wiersz cy_podglad
// z partner = ja). Tabele cy_*: sql/cykl/cykl.sql. Prefiks cy; listy objawów i wskazówek w cykl-wskazowki.js.
// Ten plik na razie ma szkielet (podstrony, menu, widoczność); zawartość podstron dochodzi w kolejnych zadaniach.

// podstrona → funkcja wczytująca jej dane (puste, dopóki podstrona nie ma zawartości)
const CY_ZAKLADKI = { cyDzis: 'cyWczytajDzis', cyStaty: 'cyWczytajStaty', cyUstawienia: 'cyWczytajUstawienia', cyPodglad: 'cyWczytajPodglad' };
const CY_KOMUNIKAT_BRAK_SQL = 'Sekcja Cykl wymaga tabel w bazie. Uruchom plik sql/cykl/cykl.sql (Supabase → SQL Editor → New query → wklej → Run).';

let cyWlaczona = false;    // czy użytkownik włączył sekcję w Moim profilu
let cyPodgladOd = null;    // migawka od partnerki { user_id, dane, updated_at } albo null
let cyPodgladNazwa = '';   // nazwa osoby, która udostępnia mi podgląd
const cyCzasy = { migawka: null, przypomnienia: null };   // zegary (5 min, 30 s), uruchamiane raz
let cyBrakTabeli = false;  // true, gdy tabele cy_* nie istnieją (42P01)

const CY_TRYBY = [['zwykly', 'Zwykłe śledzenie'], ['starania', 'Staranie się o dziecko'], ['ciaza', 'Ciąża'], ['poporodzie', 'Po porodzie / perimenopauza']];

// ustawienia domyślne; w bazie (cy_ustawienia.dane) są pełne, przy odczycie uzupełniane przez cyPelneUstawienia
const CY_USTAWIENIA_DOM = {
  tryb: 'zwykly',
  funkcje: { okresPoczatekKoniec: true, intensywnosc: true, plamienia: true, srodki: true, przewOkres: true, przewOwulacja: true, przewFazy: true, objawy: true, sluzTemp: true, intymne: true, wlasne: true },
  wlasneObjawy: [],
  przypomnienia: {
    okresPrzed: { wl: true, dni: 2, godz: '09:00' },
    spoznienie: { wl: true, dni: 3 },
    tabletka: { wl: false, godz: '21:00' },
    wpis: { wl: false, godz: '20:00' },
    temperatura: { wl: false, godz: '07:00' }
  },
  udostepnianie: { faza: true, okres: true, dzis: true, owulacja: true, wskazowki: true, przypomnienia: true },
  dlugoscCyklu: 28,
  dlugoscOkresu: 5,
  ostatniOkres: null,
  termin: null,
  podsekcje: { dzis: true, staty: true, podglad: true }
};

let cyUst = cyPelneUstawienia({});  // bieżące, pełne ustawienia
let cyUstWiersz = false;             // czy w bazie jest wiersz cy_ustawienia
let cyOkresy = [];                   // zapisane okresy { id, od, do }, od najstarszego
let cyDni = {};                      // dzien → wiersz cy_dni (ostatnie 400 dni)
let cyPartnerId = null;              // user_id partnera (cy_ustawienia.partner)
let cyPartnerImie = '';
let cyPrzew = null;                  // ostatnie przewidywania
let cyBiezaca = null;                // ostatnio pokazana podstrona

function cyEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

// przycisk akcji (klasa btn)
function cyBtn(tekst, klasa, klik) {
  const b = cyEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (klik) b.addEventListener('click', klik);
  return b;
}

// dzisiejsza data lokalna jako RRRR-MM-DD (nie z serwera, bo strefa czasowa psuje dzień po północy)
function cyDzis() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function cyCzyWlaczona() {
  try { return localStorage.getItem('zenithCyklWlaczony') === '1'; } catch (e) { return false; }
}

// podstrony dostępne teraz: Dziś, Statystyki i Ustawienia dla włączonej sekcji, Podgląd przy migawce
function cyDostepne() {
  const lista = [];
  if (cyWlaczona) {
    if (cyPodsekcjaWlaczona('cyDzis')) lista.push('cyDzis');
    if (cyPodsekcjaWlaczona('cyStaty')) lista.push('cyStaty');
    lista.push('cyUstawienia');
  }
  if (cyPodgladOd && (!cyWlaczona || cyPodsekcjaWlaczona('cyPodglad'))) lista.push('cyPodglad');
  return lista;
}

// Ustawienia są zawsze; reszta według przełączników „Podstrony sekcji”
function cyPodsekcjaWlaczona(id) {
  if (id === 'cyUstawienia') return true;
  const klucz = { cyDzis: 'dzis', cyStaty: 'staty', cyPodglad: 'podglad' }[id];
  return !klucz || cyUst.podsekcje[klucz] !== false;
}

// pokazuje jedną podstronę; niedostępna (np. Dziś przy wyłączonej sekcji) zastępowana pierwszą dostępną
function pokazCy(id) {
  const dostepne = cyDostepne();
  if (!CY_ZAKLADKI[id] || !dostepne.includes(id)) id = dostepne[0] || 'cyDzis';
  cyBiezaca = id;
  Object.keys(CY_ZAKLADKI).forEach((x) => { const e = el(x); if (e) e.hidden = (x !== id); });
  const f = window[CY_ZAKLADKI[id]];
  if (typeof f === 'function') f();
}

// menu: grupa „Cykl” tylko dla wybranych, podpozycje według dostępności
function cyOdswiezMenu() {
  const dostepne = cyDostepne();
  const li = el('menuCyklLi');
  if (li) li.hidden = dostepne.length === 0;
  document.querySelectorAll('#menuCyklPod [data-pod]').forEach((b) => {
    const wiersz = b.closest('li');
    if (wiersz) wiersz.hidden = !dostepne.includes(b.dataset.pod);
    if (b.dataset.pod === 'cyPodglad') b.textContent = cyPodgladOd && cyPodgladNazwa ? 'Podgląd: ' + cyPodgladNazwa : 'Podgląd';
  });
}

// brak tabeli: 42P01 (Postgres) albo PGRST205 (PostgREST: schema cache)
function cyJestBrakTabeli(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || ''));
}

function cyPokazBlad(tekst) {
  const p = el('cyBlad');
  if (!p) return;
  p.textContent = tekst || '';
  p.hidden = !tekst;
}

// ustala widoczność menu; lista startowa w app.js. Brak tabel cy_* nie jest błędem: menu idzie wtedy wg flagi.
async function cyStart() {
  cyWlaczona = cyCzyWlaczona();
  cyWidok = cyOdczytajWidok();
  cyPodgladOd = null;
  cyPodgladNazwa = '';
  cyBrakTabeli = false;
  try {
    const { data, error } = await db.from('cy_podglad').select('user_id, dane, updated_at').eq('partner', mojeId).limit(1);
    if (error) {
      if (cyJestBrakTabeli(error)) cyBrakTabeli = true;
      else console.warn('Cykl: nie udało się sprawdzić podglądu:', error.message);
    } else if (data && data.length) {
      cyPodgladOd = data[0];
      await cyWczytajNazwePodgladu();
    }
  } catch (e) {
    console.warn('Cykl: błąd sieci przy sprawdzaniu podglądu:', e);
  }
  if (cyWlaczona) await cyWczytaj();
  else { cyUst = cyPelneUstawienia({}); cyUstWiersz = false; cyOkresy = []; cyDni = {}; cyPartnerId = null; cyPartnerImie = ''; }
  cyOdswiezMenu();
  cyPokazBlad(cyBrakTabeli && cyWlaczona ? CY_KOMUNIKAT_BRAK_SQL : '');
  cyOdswiezKreator();
  cyRysujUstawienia();
  cyRysujDzis();
  cyRysujPodglad();
  cyPorownajWskazowke();
  cyStartZegarow();
}

// przełącznik „Sekcja Cykl” w Moim profilu (wołany z rysujMojProfil)
function cyPrzelacznikProfilu() {
  const etykieta = cyEl('label', 'cyWlaczL');
  const pole = document.createElement('input');
  pole.type = 'checkbox';
  pole.id = 'cyWlacz';
  pole.checked = cyCzyWlaczona();
  pole.addEventListener('change', async () => {
    // wyłączenie sekcji kończy udostępnianie podglądu (inaczej partner widziałby zamrożoną migawkę i dostawał przypomnienia)
    if (!pole.checked && cyPartnerId) {
      if (!confirm('Wyłączyć sekcję Cykl? Przestaniesz udostępniać podgląd ' + (cyPartnerImie || 'partnerowi') + '.')) { pole.checked = true; return; }
      const w = await cyUsunPartnera();
      if (!w.ok) { pole.checked = true; alert(w.blad); return; }
    }
    try { localStorage.setItem('zenithCyklWlaczony', pole.checked ? '1' : '0'); } catch (e) { /* tryb prywatny */ }
    cyStart();
  });
  etykieta.append(pole, document.createTextNode(' Sekcja Cykl'));
  return etykieta;
}

// ===== Przewidywania i fazy (funkcje czyste, bez bazy i DOM) =====

const CY_TYPOWY_CYKL = 28;
const CY_TYPOWY_OKRES = 5;

// napis RRRR-MM-DD → [r, m, d] albo null
function cyRozbij(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof d === 'string' ? d : '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// data + n dni (lokalnie, bez przesunięć UTC)
function cyDodajDni(d, n) {
  const p = cyRozbij(d);
  if (!p) return null;
  const x = new Date(p[0], p[1] - 1, p[2] + Math.round(n || 0));
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}

// liczba dni od a do b (b − a)
function cyRoznica(a, b) {
  const pa = cyRozbij(a), pb = cyRozbij(b);
  if (!pa || !pb) return NaN;
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

// okresy {od, do} → cykle {od, dlugosc, okres}; posortowane, nakładające się scalone, ostatni bez dlugosc
function cyCykle(okresy) {
  const lista = (Array.isArray(okresy) ? okresy : [])
    .filter((o) => o && cyRozbij(o.od))
    .map((o) => ({ od: o.od, do: cyRozbij(o.do) && cyRoznica(o.od, o.do) >= 0 ? o.do : null }))
    .sort((a, b) => (a.od < b.od ? -1 : a.od > b.od ? 1 : 0));
  const scalone = [];
  lista.forEach((o) => {
    const ost = scalone[scalone.length - 1];
    if (ost && (o.od === ost.od || (ost.do && o.od <= ost.do))) {
      if (o.do && (!ost.do || o.do > ost.do)) ost.do = o.do;
    } else {
      scalone.push({ od: o.od, do: o.do });
    }
  });
  return scalone.map((o, i) => {
    const c = { od: o.od, okres: o.do ? cyRoznica(o.od, o.do) + 1 : null };
    if (i + 1 < scalone.length) c.dlugosc = cyRoznica(o.od, scalone[i + 1].od);
    return c;
  });
}

// średnia, odchylenie (populacyjne) i długość okresu z ostatnich ≤ 6 zakończonych cykli 15–60 dni
function cyStatystykaCykli(cykle, ustawienia) {
  const u = ustawienia || {};
  const typowy = Number(u.dlugoscCyklu) > 0 ? Number(u.dlugoscCyklu) : CY_TYPOWY_CYKL;
  const typowyOkres = Number(u.dlugoscOkresu) > 0 ? Number(u.dlugoscOkresu) : CY_TYPOWY_OKRES;
  const uzyte = (Array.isArray(cykle) ? cykle : []).filter((c) => c && c.dlugosc >= 15 && c.dlugosc <= 60).slice(-6);
  const okresy = uzyte.map((c) => c.okres).filter((x) => x > 0);
  const srOkres = okresy.length ? okresy.reduce((a, b) => a + b, 0) / okresy.length : typowyOkres;
  const poporodzie = u.tryb === 'poporodzie';
  if (uzyte.length < 2) return { srednia: typowy, odchylenie: 0, liczba: uzyte.length, srOkres, niepewne: poporodzie, zUstawien: true };
  const srednia = uzyte.reduce((a, c) => a + c.dlugosc, 0) / uzyte.length;
  const odchylenie = Math.sqrt(uzyte.reduce((a, c) => a + Math.pow(c.dlugosc - srednia, 2), 0) / uzyte.length);
  return { srednia, odchylenie, liczba: uzyte.length, srOkres, niepewne: odchylenie > 7 || poporodzie, zUstawien: false };
}

// reguła 3 nad 6: pierwszy dzień, od którego 3 kolejne pomiary są ≥ 0,2 °C nad najwyższym z 6 poprzednich → owulacja = dzień przed nim
function cyOwulacjaTemp(pomiary) {
  const p = (Array.isArray(pomiary) ? pomiary : [])
    .filter((x) => x && cyRozbij(x.dzien) && x.temperatura !== null && x.temperatura !== undefined && x.temperatura !== '' && Number.isFinite(Number(x.temperatura)))
    .map((x) => ({ dzien: x.dzien, t: Number(x.temperatura) }))
    .sort((a, b) => (a.dzien < b.dzien ? -1 : a.dzien > b.dzien ? 1 : 0));
  for (let i = 6; i + 2 < p.length; i++) {
    const prog = Math.max(...p.slice(i - 6, i).map((x) => x.t)) + 0.2 - 1e-9;
    if (p[i].t >= prog && p[i + 1].t >= prog && p[i + 2].t >= prog) return cyDodajDni(p[i].dzien, -1);
  }
  return null;
}

function cyPozytywnyTest(t) {
  return typeof t === 'string' ? /^(poz|tak|\+)/i.test(t.trim()) : t === true;
}

// przewidywania na dziś; przed bieżącym cyklem (od ostatniego początku okresu) i 3 cykle do przodu
function cyPrzewidywania(okresy, dni, ustawienia, dzis) {
  const u = ustawienia || {};
  const mapa = dni && typeof dni === 'object' ? dni : {};
  const wynik = { start: null, przedzial: null, owulacja: null, okno: null, spoznienie: 0, cykle: [], ciaza: null, srednia: null, srOkres: null, ostatniStart: null };
  if (u.tryb === 'ciaza') {
    const ost = cyRozbij(u.ostatniOkres) ? u.ostatniOkres : (cyRozbij(u.termin) ? cyDodajDni(u.termin, -280) : null);
    const roz = ost ? cyRoznica(ost, dzis) : NaN;
    if (ost && roz >= 0) wynik.ciaza = { tydzien: Math.floor(roz / 7), dzien: roz % 7, termin: cyDodajDni(ost, 280) };
    return wynik;
  }
  const cykle = cyCykle(okresy);
  const ostatni = cykle.length ? cykle[cykle.length - 1].od : (cyRozbij(u.ostatniOkres) ? u.ostatniOkres : null);
  const st = cyStatystykaCykli(cykle, u);
  wynik.srednia = st.srednia;
  wynik.srOkres = st.srOkres;
  wynik.ostatniStart = ostatni;
  if (!ostatni) return wynik;
  const dl = Math.max(1, Math.round(st.srednia));
  const d = Math.min(7, Math.max(1, Math.round(st.odchylenie)));
  const budujCykl = (start) => {
    const ow = cyDodajDni(start, -14);
    return { start, przedzial: [cyDodajDni(start, -d), cyDodajDni(start, d)], owulacja: ow, okno: [cyDodajDni(ow, -5), ow] };
  };
  wynik.cykle = [1, 2, 3].map((i) => budujCykl(cyDodajDni(ostatni, dl * i)));
  // owulacja bieżącego cyklu: temperatura, w drugiej kolejności pozytywny LH
  const wDniach = Object.keys(mapa).filter((k) => cyRozbij(k) && k >= ostatni && (!cyRozbij(dzis) || k <= dzis)).sort();
  let ow = cyOwulacjaTemp(wDniach.map((k) => ({ dzien: k, temperatura: mapa[k] && mapa[k].temperatura })));
  if (!ow) {
    const lh = wDniach.filter((k) => mapa[k] && cyPozytywnyTest(mapa[k].test_lh));
    if (lh.length) ow = cyDodajDni(lh[lh.length - 1], 1);
  }
  if (ow) {
    wynik.cykle[0].owulacja = ow;
    wynik.cykle[0].okno = [cyDodajDni(ow, -5), ow];
  }
  Object.assign(wynik, wynik.cykle[0]);
  if (cyRozbij(dzis)) wynik.spoznienie = Math.max(0, cyRoznica(wynik.przedzial[1], dzis));
  return wynik;
}

// cykl, w którym leży dzień: { od, dlugosc, okres, owulacja, okno, ostatni } albo null
function cyKontekstCyklu(dzien, okresy, przew) {
  if (!cyRozbij(dzien) || (przew && przew.ciaza)) return null;
  const cykle = cyCykle(okresy);
  const ostatniStart = cykle.length ? cykle[cykle.length - 1].od : (przew && przew.ostatniStart) || null;
  if (!ostatniStart || dzien < (cykle.length ? cykle[0].od : ostatniStart)) return null;
  const typowyOkres = Math.max(1, Math.round((przew && przew.srOkres) || CY_TYPOWY_OKRES));
  const dl = Math.max(1, Math.round((przew && przew.srednia) || CY_TYPOWY_CYKL));
  const zOkresem = (od, dlugosc, okres, ow, okno) => ({ od, dlugosc, okres: okres > 0 ? okres : typowyOkres, owulacja: ow, okno });
  if (dzien < ostatniStart) {
    // cykl historyczny: owulacja = początek następnego okresu − 14
    const c = cykle.filter((x) => x.od <= dzien).pop();
    const ow = cyDodajDni(c.od, c.dlugosc - 14);
    return zOkresem(c.od, c.dlugosc, c.okres, ow, [cyDodajDni(ow, -5), ow]);
  }
  const cyklOd = cykle.find((c) => c.od === ostatniStart);
  const ostatni = przew && przew.ostatniStart === ostatniStart;
  if (!przew || !przew.start || !ostatni) {
    // brak przewidywań: ostatni cykl liczony z typowej długości
    const dlOst = dl;
    const ow = cyDodajDni(ostatniStart, dlOst - 14);
    return zOkresem(ostatniStart, dlOst, cyklOd && cyklOd.okres, ow, [cyDodajDni(ow, -5), ow]);
  }
  if (dzien < przew.start) {
    return zOkresem(ostatniStart, cyRoznica(ostatniStart, przew.start), cyklOd && cyklOd.okres, przew.owulacja, przew.okno);
  }
  const doKonca = cyDodajDni(przew.przedzial[1], przew.spoznienie || 0);
  if (przew.spoznienie > 0 && dzien <= doKonca) {
    // okres się spóźnia: cykl trwa dalej, faza lutealna
    return { od: ostatniStart, dlugosc: cyRoznica(ostatniStart, doKonca) + 1, okres: typowyOkres, owulacja: przew.owulacja, okno: przew.okno, spozniony: true };
  }
  const k = Math.floor(cyRoznica(przew.start, dzien) / dl);
  const od = cyDodajDni(przew.start, k * dl);
  const ow = cyDodajDni(od, dl - 14);
  return zOkresem(od, dl, null, ow, [cyDodajDni(ow, -5), ow]);
}

// faza dnia: menstruacyjna / folikularna / owulacyjna / lutealna albo null (przed pierwszym okresem, ciąża, brak danych)
function cyFaza(dzien, okresy, przew) {
  const k = cyKontekstCyklu(dzien, okresy, przew);
  if (!k) return null;
  if (!k.spozniony) {
    if (dzien <= cyDodajDni(k.od, k.okres - 1)) return 'menstruacyjna';
    if (k.okno && dzien >= k.okno[0] && dzien <= k.okno[1]) return 'owulacyjna';
    if (k.owulacja && dzien > k.owulacja) return 'lutealna';
    return 'folikularna';
  }
  return 'lutealna';
}

// dzień cyklu (1 = początek okresu) albo null
function cyDzienCyklu(dzien, okresy, przew) {
  const k = cyKontekstCyklu(dzien, okresy, przew);
  return k ? cyRoznica(k.od, dzien) + 1 : null;
}

// ===== Ustawienia, kreator, partner, okresy, import =====

const CY_FUNKCJE = [
  ['okresPoczatekKoniec', 'Okres: początek i koniec'], ['intensywnosc', 'Intensywność krwawienia'], ['plamienia', 'Plamienia'], ['srodki', 'Środki higieniczne'],
  ['przewOkres', 'Przewidywanie okresu'], ['przewOwulacja', 'Przewidywanie owulacji i okna płodnego'], ['przewFazy', 'Fazy cyklu'],
  ['objawy', 'Objawy fizyczne i nastrój'], ['sluzTemp', 'Śluz, temperatura, testy'], ['intymne', 'Życie intymne i leki'], ['wlasne', 'Własne objawy i notatka']
];
const CY_MAX_WLASNYCH = 30;
const CY_MAX_ZNAKOW_OBJAWU = 30;
const CY_KROKI_KREATORA = ['tryb', 'dlugosci', 'okresy', 'funkcje'];
let cyKolejka = Promise.resolve();   // zapisy ustawień idą po kolei
let cyKreatorKrok = 0;
let cyKreatorBudowany = false;
let cyImportLista = [];

function cyKlon(x) { return JSON.parse(JSON.stringify(x)); }
function cyObiekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

// głębokie scalanie zwykłych obiektów (tablice i wartości podmieniane)
function cyScal(a, b) {
  const w = Object.assign({}, a);
  Object.keys(b || {}).forEach((k) => { w[k] = cyObiekt(w[k]) && cyObiekt(b[k]) ? cyScal(w[k], b[k]) : b[k]; });
  return w;
}

// liczba całkowita z zakresu albo wartość domyślna
function cyLiczbaZ(x, min, max, dom) {
  const n = typeof x === 'string' && x.trim() === '' ? NaN : Number(x);
  return Number.isInteger(n) && n >= min && n <= max ? n : dom;
}

// uzupełnia zapisane dane domyślnymi i odrzuca nieznane klucze oraz złe wartości
function cyPelneUstawienia(dane) {
  const d = cyObiekt(dane) ? dane : {};
  const dom = CY_USTAWIENIA_DOM;
  const w = cyKlon(dom);
  if (CY_TRYBY.some((t) => t[0] === d.tryb)) w.tryb = d.tryb;
  const wlogiczne = (cel, zrodlo) => { Object.keys(cel).forEach((k) => { if (cyObiekt(zrodlo) && typeof zrodlo[k] === 'boolean') cel[k] = zrodlo[k]; }); };
  wlogiczne(w.funkcje, d.funkcje);
  wlogiczne(w.udostepnianie, d.udostepnianie);
  wlogiczne(w.podsekcje, d.podsekcje);
  if (Array.isArray(d.wlasneObjawy)) {
    const widziane = new Set();
    w.wlasneObjawy = [];
    d.wlasneObjawy.forEach((o) => {
      if (typeof o !== 'string') return;
      const t = o.trim().slice(0, CY_MAX_ZNAKOW_OBJAWU);
      if (!t || widziane.has(t.toLowerCase()) || w.wlasneObjawy.length >= CY_MAX_WLASNYCH) return;
      widziane.add(t.toLowerCase());
      w.wlasneObjawy.push(t);
    });
  }
  if (cyObiekt(d.przypomnienia)) {
    Object.keys(w.przypomnienia).forEach((k) => {
      const z = d.przypomnienia[k];
      if (!cyObiekt(z)) return;
      const c = w.przypomnienia[k];
      if (typeof z.wl === 'boolean') c.wl = z.wl;
      if ('dni' in c) c.dni = cyLiczbaZ(z.dni, 1, 14, c.dni);
      if ('godz' in c && typeof z.godz === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(z.godz)) c.godz = z.godz;
    });
  }
  w.dlugoscCyklu = cyLiczbaZ(d.dlugoscCyklu, 15, 60, dom.dlugoscCyklu);
  w.dlugoscOkresu = cyLiczbaZ(d.dlugoscOkresu, 1, 14, dom.dlugoscOkresu);
  w.ostatniOkres = cyRozbij(d.ostatniOkres) ? d.ostatniOkres : null;
  w.termin = cyRozbij(d.termin) ? d.termin : null;
  return w;
}

// ----- wczytanie danych -----

// pobiera wszystkie wiersze porcjami po 1000 (limit zapytania Supabase)
async function cyPobierzWszystko(zapytanie) {
  const wszystko = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await zapytanie().range(od, od + 999);
    if (error) return { error };
    wszystko.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: wszystko };
}

function cyObsluzBlad(error) {
  if (cyJestBrakTabeli(error)) { cyBrakTabeli = true; cyPokazBlad(CY_KOMUNIKAT_BRAK_SQL); return true; }
  return false;
}

async function cyWczytajOkresy() {
  const { data, error } = await cyPobierzWszystko(() => db.from('cy_okresy').select('id, od, do').eq('user_id', mojeId).order('od', { ascending: true }));
  if (error) { if (!cyObsluzBlad(error)) console.warn('Cykl: nie udało się wczytać okresów:', error.message); return false; }
  cyOkresy = data.map((o) => ({ id: o.id, od: o.od, do: o.do || null }));
  return true;
}

// ustawienia, okresy i dni z ostatnich 400 dni; brak tabel nie jest błędem (rachunki działają w pamięci)
async function cyWczytaj() {
  cyUst = cyPelneUstawienia({}); cyUstWiersz = false; cyOkresy = []; cyDni = {}; cyPartnerId = null; cyPartnerImie = '';
  try {
    const u = await db.from('cy_ustawienia').select('dane, partner').eq('user_id', mojeId).maybeSingle();
    if (u.error) { if (!cyObsluzBlad(u.error)) console.warn('Cykl: nie udało się wczytać ustawień:', u.error.message); return; }
    if (u.data) { cyUst = cyPelneUstawienia(u.data.dane); cyUstWiersz = true; cyPartnerId = u.data.partner || null; }
    await cyWczytajOkresy();
    const od = cyDodajDni(cyDzis(), -400);
    const d = await cyPobierzWszystko(() => db.from('cy_dni').select('*').eq('user_id', mojeId).gte('dzien', od).order('dzien', { ascending: true }));
    if (d.error) { if (!cyObsluzBlad(d.error)) console.warn('Cykl: nie udało się wczytać dni:', d.error.message); }
    else d.data.forEach((r) => { cyDni[r.dzien] = r; });
    if (cyPartnerId) {
      const p = await db.from('profiles').select('username').eq('user_id', cyPartnerId).maybeSingle();
      cyPartnerImie = p && p.data ? p.data.username : '';
    }
    await cyWczytajSerduszka(mojeId);
  } catch (e) {
    console.warn('Cykl: błąd sieci przy wczytywaniu:', e);
  } finally {
    cyPrzew = cyPrzewidywania(cyOkresy, cyDni, cyUst, cyDzis());  // na każdej ścieżce, także po błędzie odczytu
  }
  try { await cyOdswiezStaraMigawke(); } catch (e) { console.warn('Cykl: migawka:', e); }
}

// ----- zapis ustawień -----

async function cyZapiszWierszRaz(pola) {
  let blad = null;
  try {
    const r = await db.from('cy_ustawienia').update(pola).eq('user_id', mojeId).select('user_id');
    blad = r.error;
    if (!blad && (!r.data || !r.data.length)) blad = (await db.from('cy_ustawienia').insert(Object.assign({ dane: cyKlon(cyUst) }, pola))).error;
  } catch (e) { blad = e; }
  if (blad) {
    if (cyObsluzBlad(blad)) return { ok: false, blad: CY_KOMUNIKAT_BRAK_SQL };
    return { ok: false, blad: 'Nie udało się zapisać: ' + (blad.message || blad) };
  }
  cyUstWiersz = true;
  return { ok: true };
}

function cyZapiszWiersz(pola) {
  const kopia = cyKlon(pola);
  const p = cyKolejka.then(() => cyZapiszWierszRaz(kopia));
  cyKolejka = p.catch(() => {});
  return p;
}

// zmiany scalane z bieżącymi ustawieniami (w pamięci od razu), potem zapis w bazie
async function cyZapiszUstawienia(zmiany) {
  cyUst = cyPelneUstawienia(cyScal(cyUst, zmiany || {}));
  return cyZapiszWiersz({ dane: cyUst });
}

function cyInfoUst(tekst) { const e = el('cyUstInfo'); if (e) e.textContent = tekst || ''; }

// ----- partner -----

async function cyUstawPartnera(nazwa) {
  const n = String(nazwa || '').trim().toLowerCase();
  if (!n) return { ok: false, blad: 'Wpisz nazwę użytkownika.' };
  const { data: profil, error } = await db.from('profiles').select('user_id, username').eq('username_lower', n).maybeSingle();
  if (error) return { ok: false, blad: 'Błąd: ' + error.message };
  if (!profil) return { ok: false, blad: 'Nie znaleziono użytkownika o nazwie „' + String(nazwa).trim() + '”.' };
  if (profil.user_id === mojeId) return { ok: false, blad: 'Nie możesz udostępnić podglądu samej sobie.' };
  const poprzedni = cyPartnerId;
  const staryImie = cyPartnerImie;
  // pamięć przełączona przed jakimkolwiek await, żeby zakolejkowany zapis migawki nie trafił do starego partnera
  cyPartnerId = profil.user_id;
  cyPartnerImie = profil.username;
  const w = await cyZapiszWiersz({ partner: profil.user_id });
  if (!w.ok) { cyPartnerId = poprzedni; cyPartnerImie = staryImie; return w; }
  if (poprzedni && poprzedni !== profil.user_id) await cyUsunMigawke();
  return { ok: true, partner: profil.username };
}

async function cyUsunPartnera() {
  const poprzedni = cyPartnerId;
  const staryImie = cyPartnerImie;
  cyPartnerId = null;   // przed await: zakolejkowany zapis migawki zobaczy brak partnera
  cyPartnerImie = '';
  const w = await cyZapiszWiersz({ partner: null });
  if (!w.ok) { cyPartnerId = poprzedni; cyPartnerImie = staryImie; return w; }
  await cyUsunMigawke();
  return { ok: true };
}

// ----- okresy i import -----

// „2026-11-02”, „02.11.2026”, „2/11/2026” → RRRR-MM-DD albo null (też dla nieistniejących dat)
function cyDataZImportu(s) {
  let r, m, d;
  let t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (t) { r = +t[1]; m = +t[2]; d = +t[3]; }
  else if ((t = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s))) { d = +t[1]; m = +t[2]; r = +t[3]; }
  else return null;
  const x = new Date(r, m - 1, d);
  if (r < 1990 || x.getFullYear() !== r || x.getMonth() !== m - 1 || x.getDate() !== d) return null;
  return r + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

// tekst pliku → [{ od, do? }] posortowane; duplikaty (początek ± 2 dni) scalane, śmieci pomijane
function cyParsujImport(tekst) {
  const wynik = [];
  String(tekst === null || tekst === undefined ? '' : tekst).split(/\r?\n/).forEach((linia) => {
    const daty = (linia.match(/\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4}/g) || []).map(cyDataZImportu).filter(Boolean);
    const nowe = daty.length === 2 ? [{ od: daty[0], do: cyRoznica(daty[0], daty[1]) >= 0 ? daty[1] : null }] : daty.map((d) => ({ od: d, do: null }));
    nowe.forEach((o) => {
      const dup = wynik.find((x) => Math.abs(cyRoznica(x.od, o.od)) <= 2);
      if (dup) { if (!dup.do && o.do) dup.do = o.do; return; }
      wynik.push({ od: o.od, do: o.do });
    });
  });
  wynik.sort((a, b) => (a.od < b.od ? -1 : a.od > b.od ? 1 : 0));
  return wynik.map((o) => (o.do ? { od: o.od, do: o.do } : { od: o.od }));
}

// zapisuje okresy pomijając te, których początek jest ≤ 2 dni od już zapisanego
async function cyZapiszOkresy(lista) {
  const znane = cyOkresy.slice();
  const nowe = [];
  let pominieto = 0;
  (Array.isArray(lista) ? lista : []).forEach((o) => {
    if (!o || !cyRozbij(o.od) || znane.some((x) => Math.abs(cyRoznica(x.od, o.od)) <= 2)) { pominieto++; return; }
    const wpis = { od: o.od, do: cyRozbij(o.do) && cyRoznica(o.od, o.do) >= 0 ? o.do : null };
    znane.push(wpis);
    nowe.push(wpis);
  });
  if (!nowe.length) return { zapisano: 0, pominieto };
  const { error } = await db.from('cy_okresy').insert(nowe.map((o) => ({ od: o.od, do: o.do })));
  if (error) { cyObsluzBlad(error); return { zapisano: 0, pominieto, blad: error.message }; }
  await cyWczytajOkresy();
  return { zapisano: nowe.length, pominieto };
}

async function cyUsunOkres(o) {
  const { error } = await db.from('cy_okresy').delete().eq('id', o.id);
  if (error) { cyInfoUst('Nie udało się usunąć: ' + error.message); return; }
  await cyWczytajOkresy();
  await cyPoZmianie();
}

async function cyZmienOkres(o, od, doo) {
  if (!cyRozbij(od)) { cyInfoUst('Podaj początek okresu.'); return false; }
  if (doo && cyRoznica(od, doo) < 0) { cyInfoUst('Koniec okresu nie może być przed początkiem.'); return false; }
  const { error } = await db.from('cy_okresy').update({ od, do: doo || null }).eq('id', o.id);
  if (error) { cyInfoUst('Nie udało się zapisać: ' + error.message); return false; }
  await cyWczytajOkresy();
  await cyPoZmianie();
  return true;
}

function cyOpisOkresu(o) {
  return cyRozbij(o.od) ? o.od + (o.do ? ' – ' + o.do : ' (bez końca)') : '';
}

function cyRysujListeOkresow() {
  const ul = el('cyOkresyLista');
  if (!ul) return;
  ul.replaceChildren();
  if (!cyOkresy.length) { ul.append(cyEl('li', 'cyPusto', 'Brak zapisanych okresów.')); return; }
  cyOkresy.slice().reverse().forEach((o) => {
    const li = cyEl('li', 'cyOkresWiersz');
    li.dataset.id = o.id;
    const tekst = cyEl('span', 'cyOkresTekst', cyOpisOkresu(o));
    const edytuj = cyBtn('✎ Edytuj', 'cyOkresEdytuj', () => {
      const od = document.createElement('input'); od.type = 'date'; od.value = o.od; od.className = 'cyOkresEdOd';
      const doo = document.createElement('input'); doo.type = 'date'; doo.value = o.do || ''; doo.className = 'cyOkresEdDo';
      const zapisz = cyBtn('Zapisz', 'cyOkresEdZapisz', () => cyZmienOkres(o, od.value, doo.value));
      const anuluj = cyBtn('Anuluj', 'cyOkresEdAnuluj', cyRysujListeOkresow);
      li.replaceChildren(od, doo, zapisz, anuluj);
    });
    const usun = cyBtn('Usuń', 'btn-usun cyOkresUsun', () => { if (confirm('Usunąć okres ' + cyOpisOkresu(o) + '?')) cyUsunOkres(o); });
    li.append(tekst, edytuj, usun);
    ul.append(li);
  });
}

async function cyDodajOkresZFormularza() {
  const od = el('cyOkresOd').value, doo = el('cyOkresDo').value;
  if (!cyRozbij(od)) { cyInfoUst('Podaj początek okresu.'); return; }
  if (doo && cyRoznica(od, doo) < 0) { cyInfoUst('Koniec okresu nie może być przed początkiem.'); return; }
  const w = await cyZapiszOkresy([{ od, do: doo || null }]);
  if (w.blad) { cyInfoUst('Nie udało się zapisać: ' + w.blad); return; }
  if (!w.zapisano) { cyInfoUst('Okres z tą datą początku (± 2 dni) już jest zapisany.'); return; }
  el('cyOkresOd').value = ''; el('cyOkresDo').value = '';
  cyInfoUst('Dodano okres ✓');
  await cyPoZmianie();
}

// podgląd importu: lista okresów z checkboxami
function cyImportPokaz(tekst) {
  cyImportLista = cyParsujImport(tekst);
  const kont = el('cyImportPodglad');
  kont.replaceChildren();
  el('cyImportZapisz').hidden = !cyImportLista.length;
  kont.append(cyEl('p', 'cyPomoc', cyImportLista.length ? 'Znaleziono okresów: ' + cyImportLista.length + '. Odznacz te, których nie chcesz zapisać (już zapisane zostaną pominięte).' : 'Nie znaleziono żadnych dat.'));
  cyImportLista.forEach((o, i) => {
    const l = cyEl('label', 'cyImportWiersz');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.checked = true; c.dataset.nr = i;
    l.append(c, document.createTextNode(' ' + cyOpisOkresu({ od: o.od, do: o.do || null })));
    kont.append(l);
  });
}

async function cyImportZapisz() {
  const wybrane = [...el('cyImportPodglad').querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).map((c) => cyImportLista[Number(c.dataset.nr)]).filter(Boolean);
  const w = await cyZapiszOkresy(wybrane);
  if (w.blad) { cyInfoUst('Nie udało się zapisać: ' + w.blad); return; }
  cyInfoUst('Import: zapisano ' + w.zapisano + ', pominięto ' + w.pominieto + '.');
  cyImportLista = [];
  el('cyImportPodglad').replaceChildren();
  el('cyImportZapisz').hidden = true;
  el('cyImportPlik').value = '';
  await cyPoZmianie();
}

// ----- formularz ustawień -----

function cyOstatniStartOkresu() {
  const c = cyCykle(cyOkresy);
  return c.length ? c[c.length - 1].od : null;
}

function cyRysujListeWlasnych() {
  const ul = el('cyWlasneLista');
  if (!ul) return;
  ul.replaceChildren();
  cyUst.wlasneObjawy.forEach((o) => {
    const li = cyEl('li', 'cyWlasny');
    li.append(cyEl('span', 'cyWlasnyTekst', o), cyBtn('Usuń', 'btn-usun cyWlasnyUsun', () => cyUsunWlasny(o)));
    ul.append(li);
  });
}

function cyRysujPartnera() {
  const info = el('cyPartnerInfo');
  if (info) info.textContent = cyPartnerId ? 'Podgląd udostępniony: ' + (cyPartnerImie || 'wybrana osoba') + '.' : 'Nikomu nie udostępniasz podglądu.';
  const usun = el('cyPartnerUsun');
  if (usun) usun.hidden = !cyPartnerId;
}

// ustawia pola formularza według cyUst (bez przebudowy kontrolek, żeby nie gubić fokusu)
function cyRysujUstawienia() {
  const k = el('cyUstawienia');
  if (!k || !el('cyTryb')) return;
  cyBudujFormularze();
  k.querySelectorAll('[data-podsekcja]').forEach((c) => { c.checked = cyUst.podsekcje[c.dataset.podsekcja] !== false; });
  el('cyTryb').value = cyUst.tryb;
  el('cyTerminWiersz').hidden = cyUst.tryb !== 'ciaza';
  el('cyOstatniOkres').value = cyUst.ostatniOkres || '';
  el('cyTermin').value = cyUst.termin || '';
  el('cyDlugoscCyklu').value = cyUst.dlugoscCyklu;
  el('cyDlugoscOkresu').value = cyUst.dlugoscOkresu;
  k.querySelectorAll('#cyFunkcje input[data-funkcja]').forEach((c) => { c.checked = cyUst.funkcje[c.dataset.funkcja] !== false; });
  k.querySelectorAll('[data-przyp]').forEach((c) => { c.checked = !!cyUst.przypomnienia[c.dataset.przyp].wl; });
  k.querySelectorAll('[data-przyp-dni]').forEach((c) => { c.value = cyUst.przypomnienia[c.dataset.przypDni].dni; });
  k.querySelectorAll('[data-przyp-godz]').forEach((c) => { c.value = cyUst.przypomnienia[c.dataset.przypGodz].godz; });
  k.querySelectorAll('[data-zakres]').forEach((c) => { c.checked = cyUst.udostepnianie[c.dataset.zakres] !== false; });
  cyRysujListeWlasnych();
  cyRysujPartnera();
  cyRysujListeOkresow();
}

function cyWczytajUstawienia() { cyRysujUstawienia(); }

// jednorazowo buduje listy rozwijane i checkboxy funkcji (w Ustawieniach i w kreatorze)
function cyBudujFormularze() {
  if (cyKreatorBudowany) return;
  cyKreatorBudowany = true;
  [el('cyTryb'), el('cyKrTryb')].forEach((s) => {
    CY_TRYBY.forEach(([id, nazwa]) => { const o = document.createElement('option'); o.value = id; o.textContent = nazwa; s.append(o); });
  });
  CY_FUNKCJE.forEach(([id, nazwa]) => {
    const budowa = (kont, atr) => {
      const l = cyEl('label', 'cyFunkcja');
      const c = document.createElement('input');
      c.type = 'checkbox'; c.checked = true; c.setAttribute(atr, id);
      l.append(c, document.createTextNode(' ' + nazwa));
      kont.append(l);
    };
    budowa(el('cyFunkcje'), 'data-funkcja');
    budowa(el('cyKrFunkcje'), 'data-krfunkcja');
  });
}

async function cyUsunWlasny(nazwa) {
  const w = await cyZapiszUstawienia({ wlasneObjawy: cyUst.wlasneObjawy.filter((o) => o !== nazwa) });
  cyInfoUst(w.ok ? '' : w.blad);
  await cyPoZmianie();
}

async function cyDodajWlasny() {
  const pole = el('cyWlasneNowy');
  const t = pole.value.trim().slice(0, CY_MAX_ZNAKOW_OBJAWU);
  if (!t) return;
  if (cyUst.wlasneObjawy.length >= CY_MAX_WLASNYCH) { cyInfoUst('Maksymalnie ' + CY_MAX_WLASNYCH + ' własnych objawów.'); return; }
  if (cyUst.wlasneObjawy.some((o) => o.toLowerCase() === t.toLowerCase())) { cyInfoUst('Taki objaw już jest na liście.'); return; }
  pole.value = '';
  cyUst.wlasneObjawy = cyUst.wlasneObjawy.concat(t);
  cyRysujListeWlasnych();
  const w = await cyZapiszUstawienia({ wlasneObjawy: cyUst.wlasneObjawy });
  cyInfoUst(w.ok ? '' : w.blad);
  await cyPoZmianie();
}

// zmiany ustawień sprowadzone do cyZapiszUstawienia; zła wartość = formularz wraca do zapisanej
async function cyZmianaUstawien(e) {
  const t = e.target;
  let zmiany = null;
  if (t.dataset.podsekcja) zmiany = { podsekcje: { [t.dataset.podsekcja]: t.checked } };
  else if (t.dataset.funkcja) zmiany = { funkcje: { [t.dataset.funkcja]: t.checked } };
  else if (t.dataset.zakres) zmiany = { udostepnianie: { [t.dataset.zakres]: t.checked } };
  else if (t.dataset.przyp) zmiany = { przypomnienia: { [t.dataset.przyp]: { wl: t.checked } } };
  else if (t.dataset.przypDni) {
    const n = cyLiczbaZ(t.value, 1, 14, null);
    if (n === null) { cyInfoUst('Liczba dni: od 1 do 14.'); cyRysujUstawienia(); return; }
    zmiany = { przypomnienia: { [t.dataset.przypDni]: { dni: n } } };
  } else if (t.dataset.przypGodz) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.value)) { cyInfoUst('Podaj godzinę.'); cyRysujUstawienia(); return; }
    zmiany = { przypomnienia: { [t.dataset.przypGodz]: { godz: t.value } } };
  } else if (t.id === 'cyTryb') {
    zmiany = { tryb: t.value };
    // przewidywania w ciąży czytają ostatni okres tylko z ustawień
    if (t.value === 'ciaza' && !cyUst.ostatniOkres && cyOstatniStartOkresu()) zmiany.ostatniOkres = cyOstatniStartOkresu();
  } else if (t.id === 'cyOstatniOkres') zmiany = { ostatniOkres: t.value || null };
  else if (t.id === 'cyTermin') zmiany = { termin: t.value || null };
  else if (t.id === 'cyDlugoscCyklu') {
    const n = cyLiczbaZ(t.value, 15, 60, null);
    if (n === null) { cyInfoUst('Długość cyklu: od 15 do 60 dni.'); cyRysujUstawienia(); return; }
    zmiany = { dlugoscCyklu: n };
  } else if (t.id === 'cyDlugoscOkresu') {
    const n = cyLiczbaZ(t.value, 1, 14, null);
    if (n === null) { cyInfoUst('Długość okresu: od 1 do 14 dni.'); cyRysujUstawienia(); return; }
    zmiany = { dlugoscOkresu: n };
  }
  if (!zmiany) return;
  const w = await cyZapiszUstawienia(zmiany);
  cyInfoUst(w.ok ? 'Zapisano ✓' : w.blad);
  await cyPoZmianie();
}

// ----- kreator pierwszego wejścia -----

function cyKreatorPotrzebny() {
  return cyWlaczona && !cyBrakTabeli && !cyUstWiersz && cyOkresy.length === 0;
}

function cyOdswiezKreator() {
  const k = el('cyKreator');
  if (!k) return;
  const pokaz = cyKreatorPotrzebny();
  if (pokaz) cyBudujFormularze();
  if (pokaz && k.hidden) { cyKreatorKrok = 0; cyKreatorPokaz(); }
  k.hidden = !pokaz;
  el('cykl').classList.toggle('cyKreatorAktywny', pokaz);
}

function cyKreatorPokaz() {
  document.querySelectorAll('#cyKreator .cyKrok').forEach((k) => { k.hidden = k.dataset.krok !== CY_KROKI_KREATORA[cyKreatorKrok]; });
  el('cyKreatorWstecz').hidden = cyKreatorKrok === 0;
  el('cyKreatorDalej').textContent = cyKreatorKrok === CY_KROKI_KREATORA.length - 1 ? 'Zakończ' : 'Dalej →';
  const info = el('cyKreatorInfo');
  info.hidden = true; info.textContent = '';
}

function cyKreatorBlad(tekst) {
  const info = el('cyKreatorInfo');
  info.textContent = tekst; info.hidden = !tekst;
}

function cyKreatorOkresy() {
  const lista = [];
  for (let i = 1; i <= 3; i++) {
    const od = el('cyKrOkresOd' + i).value, doo = el('cyKrOkresDo' + i).value;
    if (!od && !doo) continue;
    if (!cyRozbij(od)) return { blad: 'Okres ' + i + ': podaj początek.' };
    if (doo && cyRoznica(od, doo) < 0) return { blad: 'Okres ' + i + ': koniec jest przed początkiem.' };
    lista.push({ od, do: doo || null });
  }
  return { lista };
}

async function cyKreatorDalej() {
  const krok = CY_KROKI_KREATORA[cyKreatorKrok];
  if (krok === 'dlugosci') {
    if (cyLiczbaZ(el('cyKrDlugoscCyklu').value, 15, 60, null) === null) { cyKreatorBlad('Długość cyklu: od 15 do 60 dni.'); return; }
    if (cyLiczbaZ(el('cyKrDlugoscOkresu').value, 1, 14, null) === null) { cyKreatorBlad('Długość okresu: od 1 do 14 dni.'); return; }
  }
  if (krok === 'okresy') {
    const o = cyKreatorOkresy();
    if (o.blad) { cyKreatorBlad(o.blad); return; }
  }
  if (cyKreatorKrok < CY_KROKI_KREATORA.length - 1) { cyKreatorKrok++; cyKreatorPokaz(); return; }
  await cyKreatorZakoncz(false);
}

// zapisuje wybory (albo same domyślne przy pominięciu) i przechodzi do Dziś
async function cyKreatorZakoncz(pomin) {
  let zmiany = {};
  let okresy = [];
  if (!pomin) {
    const o = cyKreatorOkresy();
    if (o.blad) { cyKreatorBlad(o.blad); return; }
    okresy = o.lista;
    zmiany = { tryb: el('cyKrTryb').value, dlugoscCyklu: cyLiczbaZ(el('cyKrDlugoscCyklu').value, 15, 60, 28), dlugoscOkresu: cyLiczbaZ(el('cyKrDlugoscOkresu').value, 1, 14, 5), funkcje: {} };
    document.querySelectorAll('#cyKreator input[data-krfunkcja]').forEach((c) => { zmiany.funkcje[c.dataset.krfunkcja] = c.checked; });
  }
  if (zmiany.tryb === 'ciaza') {
    const najnowszy = okresy.map((o) => o.od).sort().pop() || cyOstatniStartOkresu();
    if (najnowszy) zmiany.ostatniOkres = najnowszy;
  }
  // najpierw ustawienia: gdy ich zapis się nie uda, kreator zostaje (okresów jeszcze nie ma) i można spróbować ponownie
  const w = await cyZapiszUstawienia(zmiany);
  if (!w.ok) { cyKreatorBlad(w.blad); return; }
  if (okresy.length) {
    const z = await cyZapiszOkresy(okresy);
    if (z.blad) { cyKreatorBlad('Nie udało się zapisać okresów: ' + z.blad); return; }
  }
  await cyPoZmianie();
  pokazCy('cyDzis');
}

// ----- wspólny hak po zmianie danych -----

// przelicza, odświeża menu i widoki; kolejne zadania dopisują swoje funkcje (rysowanie Dziś, statystyk, migawka)
async function cyPoZmianie() {
  cyPrzew = cyPrzewidywania(cyOkresy, cyDni, cyUst, cyDzis());
  cyOdswiezMenu();
  cyOdswiezKreator();
  cyRysujUstawienia();
  if (cyBiezaca && !cyDostepne().includes(cyBiezaca)) pokazCy(cyBiezaca);
  for (const nazwa of ['cyRysujDzis', 'cyRysujStaty', 'cyRysujPodglad', 'cyZapiszMigawke']) {
    if (typeof window[nazwa] === 'function') {
      try { await window[nazwa](); } catch (e) { console.warn('Cykl: ' + nazwa + ':', e); }
    }
  }
}

// ===== Wskazówki dla partnera i migawka podglądu =====

// małe litery, bez polskich znaków i nadmiarowych odstępów (porównywanie słów z notatki)
function cyNormalizuj(t) {
  return String(t === undefined || t === null ? '' : t).toLowerCase().replace(/\u0142/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

// prosty stały skrót napisu (rozstrzyga remisy: ta sama wskazówka przez cały dzień)
function cySkrot(t) {
  let h = 7;
  const s = String(t || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003;
  return h;
}

// wybiera wskazówkę dla partnera z CY_WSKAZOWKI (liczone tylko w przeglądarce partnerki; notatka nie opuszcza tej funkcji)
// punkty: faza 2, tryb 2, każdy objaw i nastrój 3, każde słowo z notatki 4, plus waga; pozycje o niezgodnej fazie albo trybie odpadają,
// a pozycja z objawami, nastrojami lub słowami musi trafić w którekolwiek z nich
function cyWybierzWskazowke(o) {
  const x = o || {};
  const faza = x.faza || null;
  const tryb = x.tryb || 'zwykly';
  const objawy = Array.isArray(x.objawy) ? x.objawy : [];
  const nastroj = Array.isArray(x.nastroj) ? x.nastroj : [];
  const notatka = cyNormalizuj(x.notatka);
  let najlepszy = -Infinity;
  let kandydaci = [];
  CY_WSKAZOWKI.forEach((w) => {
    if (w.tryby && !w.tryby.includes(tryb)) return;
    if (w.okno && x.bezOkna) return;
    if (w.fazy && (!faza || !w.fazy.includes(faza))) return;
    let punkty = 0;
    if (w.fazy) punkty += 2;
    if (w.tryby) punkty += 2;
    const trafienia = (w.objawy ? w.objawy.filter((k) => objawy.includes(k)).length : 0)
      + (w.nastroje ? w.nastroje.filter((k) => nastroj.includes(k)).length : 0)
      + (w.slowa ? w.slowa.filter((s) => s && notatka.includes(s)).length : 0);
    if ((w.objawy || w.nastroje || w.slowa) && !trafienia) return;
    punkty += (w.objawy ? w.objawy.filter((k) => objawy.includes(k)).length * 3 : 0)
      + (w.nastroje ? w.nastroje.filter((k) => nastroj.includes(k)).length * 3 : 0)
      + (w.slowa ? w.slowa.filter((s) => s && notatka.includes(s)).length * 4 : 0)
      + (w.waga || 0);
    if (punkty > najlepszy) { najlepszy = punkty; kandydaci = [w]; }
    else if (punkty === najlepszy) kandydaci.push(w);
  });
  if (!kandydaci.length) kandydaci = CY_WSKAZOWKI.filter((w) => !w.fazy && !w.objawy && !w.nastroje && !w.slowa);
  const w = kandydaci[cySkrot(x.dzien || cyDzis()) % kandydaci.length];
  return { id: w.id, tekst: w.tekst };
}

// dane dla partnera (spec 5.6): tylko pola z włączonego zakresu; notatka nigdy, objawy i nastrój tylko z wpisu „pokaż partnerowi”
function cyMigawka() {
  const dzis = cyDzis();
  const u = cyUst;
  const ud = u.udostepnianie;
  const f = u.funkcje;
  const przew = cyPrzew || cyPrzewidywania(cyOkresy, cyDni, u, dzis);
  // tryb (ciąża, starania) i termin porodu tylko przy udostępnianiu fazy: bez zgody partner nie dowie się o ciąży
  const trybOk = ud.faza !== false;
  const m = { zapisano: dzis };
  if (trybOk) m.tryb = u.tryb;
  const ciaza = u.tryb === 'ciaza';
  if (ciaza) {
    if (przew.ciaza && trybOk) m.ciaza = { termin: przew.ciaza.termin };
  } else {
    if (ud.faza !== false && f.przewFazy !== false) {
      const st = cyStatystykaCykli(cyCykle(cyOkresy), u);
      m.ostatniStart = przew.ostatniStart || null;
      m.srednia = przew.srednia;
      m.srOkres = przew.srOkres;
      m.niepewne = !!st.niepewne;
    }
    if (ud.okres !== false) {
      const od = cyDodajDni(dzis, -183);
      m.okresy = {
        zapisane: cyOkresy.filter((o) => (o.do || o.od) >= od).map((o) => ({ od: o.od, do: o.do || null })),
        przewidywane: f.przewOkres !== false ? przew.cykle.map((c) => c.przedzial.slice()) : []
      };
    }
    if (ud.owulacja !== false && f.przewOwulacja !== false) m.owulacje = przew.cykle.map((c) => ({ owulacja: c.owulacja, okno: c.okno.slice() }));
  }
  // wpis dzisiejszego dnia liczy się tylko, gdy jest oznaczony „pokaż partnerowi”
  const w = cyDni[dzis];
  const wspolny = w && w.dla_partnera !== false ? w : null;
  const objawy = wspolny && f.objawy !== false ? (Array.isArray(wspolny.objawy) ? wspolny.objawy : []).filter((k) => f.wlasne !== false || CY_OBJAWY.some((p) => p[0] === k)) : [];
  const nastroj = wspolny && f.objawy !== false ? (Array.isArray(wspolny.nastroj) ? wspolny.nastroj : []) : [];
  if (ud.dzis !== false && (objawy.length || nastroj.length)) m.dzis = { dzien: dzis, objawy: objawy.slice(), nastroj: nastroj.slice() };
  if (ud.wskazowki !== false) {
    // wskazówka nie może zdradzić niczego, czego partner nie ma widzieć: objawy, nastrój i notatka tylko przy włączonym „dzis”, faza tylko przy włączonej fazie, okno tylko przy włączonej owulacji
    const dzisOk = ud.dzis !== false;
    const fazaOk = ud.faza !== false && f.przewFazy !== false;
    const oknoOk = ud.owulacja !== false && f.przewOwulacja !== false;
    const notatka = dzisOk && wspolny && f.wlasne !== false ? wspolny.notatka : '';
    let fazaDnia = ciaza || !fazaOk ? null : cyFaza(dzis, cyOkresy, przew);
    if (fazaDnia === 'owulacyjna' && !oknoOk) fazaDnia = 'folikularna';
    const wsk = cyWybierzWskazowke({ faza: fazaDnia, tryb: trybOk ? u.tryb : 'zwykly', objawy: dzisOk ? objawy : [], nastroj: dzisOk ? nastroj : [], notatka, dzien: dzis, bezOkna: !oknoOk });
    m.wskazowka = { id: wsk.id, tekst: wsk.tekst, dzien: dzis };
  }
  m.przypomnienia = ud.przypomnienia !== false;
  return m;
}

let cyMigawkaKolejka = Promise.resolve();   // zapisy migawki idą po kolei

// usunięcie migawki idzie tą samą kolejką co zapisy, więc nie wyprzedzi trwającego upsertu
function cyUsunMigawke() {
  const p = cyMigawkaKolejka.then(async () => {
    try { await db.from('cy_podglad').delete().eq('user_id', mojeId); } catch (e) { console.warn('Cykl: nie udało się usunąć migawki:', e); }
  });
  cyMigawkaKolejka = p.catch(() => {});
  return p;
}

// zapisuje migawkę dla partnera (upsert po user_id); bez partnera albo bez tabel nic nie robi
function cyZapiszMigawke() {
  const p = cyMigawkaKolejka.then(async () => {
    if (!cyWlaczona || !cyPartnerId || cyBrakTabeli) return;
    try {
      const { error } = await db.from('cy_podglad').upsert({ partner: cyPartnerId, dane: cyMigawka() }, { onConflict: 'user_id' });
      if (error && !cyObsluzBlad(error)) console.warn('Cykl: nie udało się zapisać migawki:', error.message);
    } catch (e) {
      console.warn('Cykl: błąd sieci przy zapisie migawki:', e);
    }
  });
  cyMigawkaKolejka = p.catch(() => {});
  return p;
}

// przy wejściu: migawka z innego dnia (albo jej brak przy ustawionym partnerze) jest odnawiana, żeby partner nie widział starych danych
async function cyOdswiezStaraMigawke() {
  if (!cyPartnerId || cyBrakTabeli) return;
  const { data, error } = await db.from('cy_podglad').select('updated_at').eq('user_id', mojeId).maybeSingle();
  if (error) { if (!cyObsluzBlad(error)) console.warn('Cykl: nie udało się sprawdzić migawki:', error.message); return; }
  const d = data && data.updated_at ? new Date(data.updated_at) : null;
  const dzienMigawki = d && !isNaN(d.getTime()) ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : null;
  if (dzienMigawki !== cyDzis()) await cyZapiszMigawke();
}

// ===== Kalendarz, wpis dnia i serduszka =====

const CY_MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const CY_DNI_TYGODNIA = ['pn', 'wt', 'śr', 'cz', 'pt', 'so', 'nd'];
const CY_INTENSYWNOSCI = [['', 'brak'], ['plamienie', 'Plamienie'], ['lekkie', 'Lekkie'], ['srednie', 'Średnie'], ['obfite', 'Obfite']];
const CY_SRODKI = [['', 'nie podano'], ['podpaska', 'Podpaska'], ['tampon', 'Tampon'], ['kubeczek', 'Kubeczek'], ['wkladka', 'Wkładka']];
const CY_TESTY = [['', 'nie robiono'], ['pozytywny', 'Pozytywny'], ['negatywny', 'Negatywny']];
const CY_MAX_NOTATKI = 2000;

let cySerduszka = [];                 // { id, dzien, zabezpieczenie, dodal } moje (jako właścicielki)
let cyPodSerduszka = [];              // serduszka osoby, która mi udostępnia podgląd (osobno: mogę być i właścicielką, i partnerem)
let cyKalMiesiac = cyDzis().slice(0, 8) + '01';
let cyKalWybrany = null;
let cyKalSerceTryb = false;
const cySercaWToku = new Set();       // dni, dla których serduszko jest właśnie zapisywane (ochrona przed podwójnym klikiem)


function cyPierwszyMiesiaca(d) {
  const p = cyRozbij(d);
  return p ? p[0] + '-' + String(p[1]).padStart(2, '0') + '-01' : cyDzis().slice(0, 8) + '01';
}

function cyPrzesunMiesiac(m, n) {
  const p = cyRozbij(m);
  if (!p) return cyDzis().slice(0, 8) + '01';
  const x = new Date(p[0], p[1] - 1 + n, 1);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-01';
}

// 0 = poniedziałek … 6 = niedziela
function cyDzienTygodnia(d) {
  const p = cyRozbij(d);
  return (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7;
}

function cyDataDluga(d) {
  const p = cyRozbij(d);
  return p ? p[2] + ' ' + CY_MIESIACE[p[1] - 1] + ' ' + p[0] : '';
}

// ----- serduszka: dane -----

// lista serduszek danej właścicielki: moje albo z podglądu
function cySercaWlascicielki(wlascicielka) { return wlascicielka && wlascicielka !== mojeId ? cyPodSerduszka : cySerduszka; }

function cyUstawSerca(wlascicielka, lista) {
  if (wlascicielka && wlascicielka !== mojeId) cyPodSerduszka = lista; else cySerduszka = lista;
  return lista;
}

async function cyWczytajSerduszka(wlascicielka) {
  cyUstawSerca(wlascicielka, []);
  if (!wlascicielka) return [];
  try {
    const { data, error } = await cyPobierzWszystko(() => db.from('cy_serduszka').select('id, dzien, zabezpieczenie, dodal').eq('wlascicielka', wlascicielka).order('dzien', { ascending: true }));
    if (error) { if (!cyObsluzBlad(error)) console.warn('Cykl: nie udało się wczytać serduszek:', error.message); return cySercaWlascicielki(wlascicielka); }
    cyUstawSerca(wlascicielka, data.map((s) => ({ id: s.id, dzien: s.dzien, zabezpieczenie: s.zabezpieczenie === null || s.zabezpieczenie === undefined ? null : !!s.zabezpieczenie, dodal: s.dodal || null })));
  } catch (e) {
    console.warn('Cykl: błąd sieci przy serduszkach:', e);
  }
  return cySercaWlascicielki(wlascicielka);
}

// bez właścicielki: moje serduszko tego dnia
function cySerceDnia(dzien, wlascicielka) { return cySercaWlascicielki(wlascicielka).find((s) => s.dzien === dzien) || null; }

// dodaje serduszko (wlascicielka z klienta, dodal ustawia baza); zwraca wiersz albo null
async function cySerceDodaj(wlascicielka, dzien, zabezpieczenie) {
  const wpis = { wlascicielka, dzien };
  if (zabezpieczenie === true || zabezpieczenie === false) wpis.zabezpieczenie = zabezpieczenie;
  const { data, error } = await db.from('cy_serduszka').insert(wpis).select('id').single();
  if (error) { if (!cyObsluzBlad(error)) cyPokazBlad('Nie udało się zapisać serduszka: ' + error.message); return null; }
  const s = { id: data ? data.id : null, dzien, zabezpieczenie: wpis.zabezpieczenie === undefined ? null : wpis.zabezpieczenie, dodal: mojeId };
  cySercaWlascicielki(wlascicielka).push(s);
  return s;
}

async function cySerceUsun(s) {
  const { error } = await db.from('cy_serduszka').delete().eq('id', s.id);
  if (error) { cyPokazBlad('Nie udało się usunąć serduszka: ' + error.message); return false; }
  cySerduszka = cySerduszka.filter((x) => x.id !== s.id);
  cyPodSerduszka = cyPodSerduszka.filter((x) => x.id !== s.id);
  return true;
}

// klik w dzień w trybie ♥: brak serduszka = dodaj, jest = okienko z zabezpieczeniem i Usuń
async function cyPrzelaczSerce(wlascicielka, dzien) {
  const jest = cySerceDnia(dzien, wlascicielka);
  if (jest) { cyOtworzSerce(jest); return; }
  const klucz = wlascicielka + '@' + dzien;
  if (cySercaWToku.has(klucz)) return;
  cySercaWToku.add(klucz);
  try { await cySerceDodaj(wlascicielka, dzien, null); } finally { cySercaWToku.delete(klucz); }
  cyPoSercu();
}

// wartosc: true / false / null albo „tak” / „nie” / „”
async function cyUstawZabezpieczenie(id, wartosc) {
  const w = wartosc === true || wartosc === 'tak' ? true : wartosc === false || wartosc === 'nie' ? false : null;
  const { error } = await db.from('cy_serduszka').update({ zabezpieczenie: w }).eq('id', id);
  if (error) { cyPokazBlad('Nie udało się zapisać zabezpieczenia: ' + error.message); return false; }
  const s = cySerduszka.find((x) => x.id === id) || cyPodSerduszka.find((x) => x.id === id);
  if (s) s.zabezpieczenie = w;
  cyPoSercu();
  return true;
}

// podpis autora: ja, druga strona (w podglądzie właścicielka, u mnie obecny partner) albo neutralnie (np. były partner)
function cyKtoDodalSerce(s) {
  if (!s.dodal || s.dodal === mojeId) return 'Dodane przez Ciebie.';
  const zPodgladu = cyPodSerduszka.includes(s);
  const druga = zPodgladu ? (cyPodgladOd ? cyPodgladOd.user_id : null) : cyPartnerId;
  if (druga && s.dodal === druga) return 'Dodane przez: ' + ((zPodgladu ? cyPodgladNazwa : cyPartnerImie) || 'partnera') + '.';
  return 'Dodane wcześniej.';
}

function cyZabezpieczenieNaTekst(z) { return z === true ? 'tak' : z === false ? 'nie' : ''; }

function cyOtworzSerce(s) {
  const kont = el('cyOknoTresc');
  kont.replaceChildren();
  el('cyOknoTytul').textContent = '♥ ' + cyDataDluga(s.dzien);
  const wpis = cyEl('div', 'cySerceOkno');
  wpis.append(cyEl('p', 'cySerceDodal', cyKtoDodalSerce(s)));
  const l = cyEl('label', 'cyPole', 'Zabezpieczenie ');
  const sel = document.createElement('select');
  sel.id = 'cySerceZabezp';
  [['', 'nie podano'], ['tak', 'z zabezpieczeniem'], ['nie', 'bez zabezpieczenia']].forEach(([v, n]) => { const o = document.createElement('option'); o.value = v; o.textContent = n; sel.append(o); });
  sel.value = cyZabezpieczenieNaTekst(s.zabezpieczenie);
  sel.addEventListener('change', () => cyUstawZabezpieczenie(s.id, sel.value));
  l.append(sel);
  const usun = cyBtn('Usuń', 'btn-usun', async () => { if (await cySerceUsun(s)) { cyZamknijOkno(); cyPoSercu(); } });
  usun.id = 'cySerceUsun';
  const zamknij = cyBtn('Zamknij', '', cyZamknijOkno);
  zamknij.id = 'cySerceZamknij';
  wpis.append(l, cyEl('div', 'cyOknoPrzyciski'));
  wpis.lastChild.append(usun, zamknij);
  kont.append(wpis);
  if (!el('cyOkno').open) el('cyOkno').showModal();
}

function cyZamknijOkno() { if (el('cyOkno').open) el('cyOkno').close(); }

// ----- kalendarz miesiąca -----

function cyDlugoscOkresuDoRysowania(przew) { return Math.max(1, Math.round((przew && przew.srOkres) || CY_TYPOWY_OKRES)); }

// okresy do rysowania: zapisane [od, do] i założone [od, do]. Okres bez końca liczy się jako zapisany najwyżej
// przez dl dni i nie dalej niż do dziś; jego dni po dziś są tylko założone (rysowane jak przewidywany okres)
function cyOkresyDoRysowania(okresy, dl, dzis) {
  const wynik = { zapisane: [], zalozone: [] };
  (Array.isArray(okresy) ? okresy : []).forEach((x) => {
    if (!x || !cyRozbij(x.od)) return;
    if (cyRozbij(x.do) && cyRoznica(x.od, x.do) >= 0) { wynik.zapisane.push([x.od, x.do]); return; }
    const koniec = cyDodajDni(x.od, dl - 1);
    if (x.od > dzis) { wynik.zalozone.push([x.od, koniec]); return; }
    wynik.zapisane.push([x.od, koniec < dzis ? koniec : dzis]);
    if (koniec > dzis) wynik.zalozone.push([cyDodajDni(dzis, 1), koniec]);
  });
  return wynik;
}

// wspólny dla Dziś i Podglądu; opcje: miesiac, okresy, przew, serduszka, dni, funkcje, wybrany, dzis, serceTryb, tryb 'moj' | 'podglad',
// naKlik(dzien, serceTryb), naMiesiac(m), naSerceTryb(bool), imiePartnera, idPartnera (autor ♥ podpisany imieniem)
function cyRysujKalendarz(kontener, opcje) {
  const o = opcje || {};
  const f = o.funkcje || {};
  const dzis = o.dzis || cyDzis();
  const miesiac = cyPierwszyMiesiaca(o.miesiac || dzis);
  o.miesiac = miesiac;
  const przew = o.przew || null;
  const moj = o.tryb === 'moj';
  const dl = cyDlugoscOkresuDoRysowania(przew);
  const dni = o.dni || {};
  const rys = cyOkresyDoRysowania(o.okresy, dl, dzis);
  const zapisane = rys.zapisane;
  const cykle = przew && !przew.ciaza && Array.isArray(przew.cykle) ? przew.cykle : [];
  const przewOkresy = f.przewOkres !== false ? cykle.map((c) => [c.start, cyDodajDni(c.start, dl - 1)]).concat(rys.zalozone) : [];
  const okna = f.przewOwulacja !== false ? cykle.filter((c) => c.okno) : [];
  const serca = {};
  if (f.intymne !== false) (o.serduszka || []).forEach((s) => { serca[s.dzien] = s; });

  kontener.replaceChildren();
  const przerysuj = () => cyRysujKalendarz(kontener, o);
  const idMoj = (id) => (moj ? id : '');

  // nawigacja
  const nav = cyEl('div', 'cyKalNaw');
  const poprz = cyBtn('◀', 'cyKalPoprz', () => { o.miesiac = cyPrzesunMiesiac(miesiac, -1); if (o.naMiesiac) o.naMiesiac(o.miesiac); przerysuj(); });
  poprz.setAttribute('aria-label', 'Poprzedni miesiąc');
  const tytul = cyEl('span', 'cyKalTytul', CY_MIESIACE[cyRozbij(miesiac)[1] - 1] + ' ' + cyRozbij(miesiac)[0]);
  tytul.setAttribute('aria-live', 'polite');
  const nast = cyBtn('▶', 'cyKalNast', () => { o.miesiac = cyPrzesunMiesiac(miesiac, 1); if (o.naMiesiac) o.naMiesiac(o.miesiac); przerysuj(); });
  nast.setAttribute('aria-label', 'Następny miesiąc');
  const dzisBtn = cyBtn('Dziś', 'cyKalDzis', () => { o.miesiac = cyDzis().slice(0, 8) + '01'; if (o.naMiesiac) o.naMiesiac(o.miesiac); przerysuj(); });
  const serceBtn = cyBtn('♥', 'cyKalSerceTryb', () => { o.serceTryb = !o.serceTryb; if (o.naSerceTryb) o.naSerceTryb(o.serceTryb); przerysuj(); });
  serceBtn.setAttribute('aria-pressed', o.serceTryb ? 'true' : 'false');
  serceBtn.title = 'Tryb serduszek: klik w dzień dodaje ♥';
  if (moj) { poprz.id = 'cyKalPoprz'; tytul.id = 'cyKalTytul'; nast.id = 'cyKalNast'; dzisBtn.id = 'cyKalDzis'; serceBtn.id = 'cyKalSerceTryb'; }
  nav.append(poprz, tytul, nast, dzisBtn);
  if (f.intymne !== false) nav.append(serceBtn);

  // siatka pn–nd
  const siatka = cyEl('div', 'cyKalSiatka');
  siatka.setAttribute('role', 'grid');
  CY_DNI_TYGODNIA.forEach((n) => siatka.append(cyEl('span', 'cyKalDzienTyg', n)));
  const start = cyDodajDni(miesiac, -cyDzienTygodnia(miesiac));
  const ostatni = cyDodajDni(cyPrzesunMiesiac(miesiac, 1), -1);
  const wierszy = Math.ceil((cyRoznica(start, ostatni) + 1) / 7);
  for (let i = 0; i < wierszy * 7; i++) {
    const d = cyDodajDni(start, i);
    const klasy = ['cyDzien'];
    const opisy = [];
    const wpis = dni[d] || null;
    if (d.slice(0, 7) !== miesiac.slice(0, 7)) klasy.push('innyMiesiac');
    const okres = zapisane.some((z) => d >= z[0] && d <= z[1]);
    if (okres) { klasy.push('okres'); opisy.push('okres'); }
    else if (przewOkresy.some((z) => d >= dzis && d >= z[0] && d <= z[1])) { klasy.push('okresPrzew'); opisy.push('przewidywany okres'); }
    if (!okres && wpis && (wpis.plamienie === true || wpis.intensywnosc === 'plamienie') && f.plamienia !== false) { klasy.push('plamienie'); opisy.push('plamienie'); }
    if (okna.some((c) => d >= c.okno[0] && d <= c.okno[1])) { klasy.push('okno'); opisy.push('okno płodne'); }
    if (okna.some((c) => c.owulacja === d)) { klasy.push('owulacja'); opisy.push('owulacja'); }
    if (d === dzis) klasy.push('dzis');
    if (d === o.wybrany) klasy.push('wybrany');
    if (wpis) { klasy.push('maWpis'); opisy.push('jest wpis'); }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = klasy.join(' ');
    b.dataset.dzien = d;
    if (okres && wpis && wpis.intensywnosc && f.intensywnosc !== false) b.dataset.intensywnosc = wpis.intensywnosc;
    b.append(cyEl('span', 'cyNumer', String(cyRozbij(d)[2])));
    if (serca[d]) {
      const s = serca[d];
      const serce = cyEl('span', 'cySerce', '♥');
      serce.title = !s.dodal || s.dodal === mojeId ? 'Dodane przez: Ty' : o.idPartnera && s.dodal === o.idPartnera ? 'Dodane przez: ' + (o.imiePartnera || 'druga osoba') : 'Dodane wcześniej';
      b.append(serce);
      opisy.push('serduszko');
    }
    b.setAttribute('aria-label', cyDataDluga(d) + (opisy.length ? ', ' + opisy.join(', ') : ''));
    b.addEventListener('click', () => { if (o.naKlik) o.naKlik(d, !!o.serceTryb); });
    siatka.append(b);
  }

  // legenda i dopisek
  const legenda = cyEl('div', 'cyLegenda');
  const poz = [['okres', 'Okres'], f.przewOkres !== false ? ['okresPrzew', 'Przewidywany okres'] : null, f.plamienia !== false ? ['plamienie', 'Plamienie'] : null,
    f.przewOwulacja !== false ? ['okno', 'Okno płodne'] : null, f.przewOwulacja !== false ? ['owulacja', 'Owulacja'] : null, f.intymne !== false ? ['serce', '♥ serduszko'] : null, ['maWpis', 'Jest wpis']].filter(Boolean);
  poz.forEach(([stan, nazwa]) => {
    const p = cyEl('span', 'cyLegendaPozycja');
    const znak = cyEl('span', 'cyLegendaZnak');
    znak.dataset.stan = stan;
    p.append(znak, document.createTextNode(' ' + nazwa));
    legenda.append(p);
  });
  kontener.append(nav, siatka, legenda);
  if (f.przewOwulacja !== false && !(przew && przew.ciaza)) {
    const a = cyEl('p', 'cyAntykoncepcja', 'Przewidywanie, nie metoda antykoncepcji.');
    kontener.append(a);
  }
}

// opcje kalendarza w widoku „Dziś” partnerki
function cyOpcjeKalendarza() {
  return {
    miesiac: cyKalMiesiac, okresy: cyOkresy, przew: cyPrzew, serduszka: cySerduszka, dni: cyDni, funkcje: cyUst.funkcje, wybrany: cyKalWybrany,
    serceTryb: cyKalSerceTryb, tryb: 'moj', dzis: cyDzis(), wlascicielka: mojeId, imiePartnera: cyPartnerImie, idPartnera: cyPartnerId,
    naKlik: cyKlikDnia, naMiesiac: (m) => { cyKalMiesiac = m; }, naSerceTryb: (v) => { cyKalSerceTryb = v; }
  };
}

// ----- Dziś: cztery układy (Widok ▾) -----

const CY_WIDOKI = [['pierscien', 'Pierścień cyklu'], ['kalendarz', 'Kalendarz + panel dnia'], ['kafelki', 'Pulpit kafelków'], ['pasek', 'Pasek dni + wpis']];
const CY_WIDOK_ZNAKI = { pierscien: '◎', kalendarz: '▦', kafelki: '▤', pasek: '▭' };
const CY_FAZY = { menstruacyjna: 'Faza menstruacyjna', folikularna: 'Faza folikularna', owulacyjna: 'Faza owulacyjna (okno płodne)', lutealna: 'Faza lutealna' };
const CY_TEKST_NIEPEWNE = 'Cykle nieregularne, przewidywanie mało pewne.';
const CY_TEKST_Z_USTAWIEN = 'Przewidywanie z ustawień, nabierze dokładności po kilku cyklach.';
const CY_PASEK_DNI = 14;

function cyOdczytajWidok() {
  try { const w = localStorage.getItem('zenithWidokCyklu'); return CY_WIDOKI.some((x) => x[0] === w) ? w : 'pierscien'; } catch (e) { return 'pierscien'; }
}

let cyWidok = cyOdczytajWidok();
let cyPanelPodpis = '';            // podpis ostatnio zbudowanego panelu wpisu (żeby go nie czyścić bez potrzeby)
let cyPasekOd = null;              // pierwszy dzień paska dni
let cyPasekOstatniWybrany = null;
let cyPasekKalendarz = false;      // czy w układzie „pasek” pokazano kalendarz miesiąca

function cyPanelowy() { return cyWidok === 'kalendarz' || cyWidok === 'pasek'; }
function cyOdmianaDni(n) { return n === 1 ? 'dzień' : 'dni'; }
function cyDataKrotka(d) { const p = cyRozbij(d); return p ? p[2] + ' ' + CY_MIESIACE[p[1] - 1].slice(0, 3) : ''; }

// dane do pierścienia z bieżących globali: { dzien, faza, dlugosc, okresZa, przedzial, ciaza, niepewne, brak, segmenty }
function cyInfoDzis() {
  const dzis = cyDzis();
  const f = cyUst.funkcje;
  const przew = cyPrzew || cyPrzewidywania(cyOkresy, cyDni, cyUst, dzis);
  const info = { dzien: null, faza: null, dlugosc: null, okresZa: null, przedzial: null, ciaza: null, niepewne: false, brak: false, segmenty: null };
  if (przew.ciaza) { info.ciaza = przew.ciaza; return info; }
  if (cyUst.tryb === 'ciaza') { info.brak = 'ciaza'; return info; }
  if (!przew.ostatniStart) { info.brak = 'okres'; return info; }
  const k = cyKontekstCyklu(dzis, cyOkresy, przew);
  if (k) {
    info.dzien = cyDzienCyklu(dzis, cyOkresy, przew);
    info.dlugosc = k.dlugosc;
    if (f.przewFazy !== false) {
      info.faza = cyFaza(dzis, cyOkresy, przew);
      // wyłączone przewidywanie owulacji: bez fazy owulacyjnej i bez segmentu okna (jak w podglądzie partnera)
      const owulOk = f.przewOwulacja !== false;
      if (info.faza === 'owulacyjna' && !owulOk) info.faza = 'folikularna';
      if (k.okno && owulOk) info.segmenty = { okres: k.okres, oknoOd: cyRoznica(k.od, k.okno[0]) + 1, oknoDo: cyRoznica(k.od, k.okno[1]) + 1 };
      else if (k.okno) info.segmenty = { okres: k.okres, oknoOd: k.dlugosc + 1, oknoDo: k.dlugosc };
    }
  }
  if (f.przewOkres !== false && przew.przedzial) {
    info.przedzial = przew.przedzial.slice();
    info.okresZa = [cyRoznica(dzis, przew.przedzial[0]), cyRoznica(dzis, przew.przedzial[1])];
    const st = cyStatystykaCykli(cyCykle(cyOkresy), cyUst);
    info.niepewne = st.niepewne ? CY_TEKST_NIEPEWNE : (st.zUstawien ? CY_TEKST_Z_USTAWIEN : false);
  }
  return info;
}

// napisy z info (czysta funkcja, wspólna dla pierścienia, kafelków i podglądu partnera)
function cyTekstyInfo(info) {
  const i = info && typeof info === 'object' ? info : {};
  const t = { glowny: '', faza: '', okres: '', niepewne: '' };
  if (i.brak) { t.glowny = i.brak === 'ciaza' ? 'Podaj datę ostatniego okresu w Ustawieniach' : 'Dodaj pierwszy okres'; return t; }
  if (i.ciaza && Number.isFinite(Number(i.ciaza.tydzien))) {
    t.glowny = 'Tydzień ' + Number(i.ciaza.tydzien) + ' z 40';
    const d = Number(i.ciaza.dzien);
    t.faza = (Number.isFinite(d) ? '+ ' + d + ' ' + cyOdmianaDni(d) : '') + (cyRozbij(i.ciaza.termin) ? (Number.isFinite(d) ? ', ' : '') + 'termin porodu: ' + cyDataKrotka(i.ciaza.termin) : '');
    return t;
  }
  t.glowny = Number.isFinite(Number(i.dzien)) && i.dzien !== null ? 'Dzień ' + Number(i.dzien) : '–';
  t.faza = CY_FAZY[i.faza] || '';
  if (Array.isArray(i.okresZa) && i.okresZa.length === 2 && i.okresZa.every((x) => Number.isFinite(Number(x)))) {
    const x = Number(i.okresZa[0]), y = Number(i.okresZa[1]);
    if (y < 0) t.okres = 'okres spóźnia się o ' + (-y) + ' ' + cyOdmianaDni(-y);
    else if (x <= 0) t.okres = 'okres lada dzień';
    else t.okres = x === y ? 'okres za ' + x + ' ' + cyOdmianaDni(x) : 'okres za ' + x + '–' + y + ' dni';
  }
  if (i.niepewne) t.niepewne = typeof i.niepewne === 'string' ? i.niepewne : CY_TEKST_NIEPEWNE;
  return t;
}

function cyGradientPierscienia(i) {
  const kol = { m: 'var(--cy-faza-menstruacyjna, #C0392B)', f: 'var(--cy-faza-folikularna, #7272B0)', o: 'var(--cy-faza-owulacyjna, #14B8A6)', l: 'var(--cy-faza-lutealna, #A7A7E1)', t: 'var(--cy-pierscien-tlo, #423B49)' };
  if (i.ciaza && Number.isFinite(Number(i.ciaza.tydzien))) {
    const p = Math.max(0, Math.min(100, (Number(i.ciaza.tydzien) + (Number(i.ciaza.dzien) || 0) / 7) / 40 * 100));
    return 'conic-gradient(' + kol.l + ' 0 ' + p + '%, ' + kol.t + ' ' + p + '% 100%)';
  }
  const dl = Number(i.dlugosc);
  const s = i.segmenty;
  if (!(dl > 0) || !s) return 'conic-gradient(' + kol.t + ' 0 100%)';
  const k = (n) => Math.max(0, Math.min(100, (Number(n) || 0) / dl * 100));
  const a = k(s.okres);
  const b = Math.max(a, k(s.oknoOd - 1));
  const c = Math.max(b, k(s.oknoDo));
  return 'conic-gradient(' + kol.m + ' 0 ' + a + '%, ' + kol.f + ' ' + a + '% ' + b + '%, ' + kol.o + ' ' + b + '% ' + c + '%, ' + kol.l + ' ' + c + '% 100%)';
}

// pierścień cyklu z samego info (bez globali): używany w Dziś i w Podglądzie partnera
function cyPierscien(info) {
  const i = info && typeof info === 'object' ? info : {};
  const t = cyTekstyInfo(i);
  const root = cyEl('div', 'cyPierscien');
  const kolo = cyEl('div', 'cyPierscienKolo');
  kolo.setAttribute('role', 'img');
  kolo.setAttribute('aria-label', [t.glowny, t.faza, t.okres].filter(Boolean).join(', '));
  kolo.style.background = cyGradientPierscienia(i);
  let kat = null;
  if (i.ciaza && Number.isFinite(Number(i.ciaza.tydzien))) kat = (Number(i.ciaza.tydzien) + (Number(i.ciaza.dzien) || 0) / 7) / 40 * 360;
  else if (Number(i.dlugosc) > 0 && Number.isFinite(Number(i.dzien)) && i.dzien !== null) kat = (Number(i.dzien) - 0.5) / Number(i.dlugosc) * 360;
  if (kat !== null) {
    const z = cyEl('span', 'cyPierscienZnacznik');
    z.style.setProperty('--cy-kat', Math.max(0, Math.min(360, kat)).toFixed(1) + 'deg');
    kolo.append(z);
  }
  const srodek = cyEl('div', 'cyPierscienSrodek');
  srodek.append(cyEl('p', 'cyPierscienDzien', t.glowny));
  if (t.faza) srodek.append(cyEl('p', 'cyPierscienFaza', t.faza));
  if (t.okres) srodek.append(cyEl('p', 'cyPierscienOkres', t.okres));
  kolo.append(srodek);
  root.append(kolo);
  if (t.niepewne) root.append(cyEl('p', 'cyNiepewne', t.niepewne));
  return root;
}

// tryb „staranie się o dziecko”: okno płodne, owulacja, pytanie o test LH, test ciążowy po przedziale
function cyBlokStarania(przew, dzis) {
  const f = cyUst.funkcje;
  const blok = cyEl('div', 'cyStaranie');
  if (f.przewOwulacja !== false && przew && przew.okno) {
    blok.append(cyEl('p', 'cyStaranieOkno', 'Okno płodne: ' + cyDataKrotka(przew.okno[0]) + ' – ' + cyDataKrotka(przew.okno[1])));
    blok.append(cyEl('p', 'cyStaranieOwulacja', 'Owulacja: ' + cyDataKrotka(przew.owulacja)));
    blok.append(cyEl('p', 'cyAntykoncepcja', 'Przewidywanie, nie metoda antykoncepcji.'));
    if (dzis >= przew.okno[0] && dzis <= przew.okno[1] && f.sluzTemp !== false) {
      const b = cyBtn('Test LH dzisiaj?', 'cyTestLh', () => cyOtworzDzien(cyDzis()));
      b.id = 'cyTestLh';
      blok.append(b);
    }
  }
  if (f.przewOkres !== false && przew && przew.spoznienie > 0) blok.append(cyEl('p', 'cyTestCiaza', 'Okres spóźnia się o ' + przew.spoznienie + ' ' + cyOdmianaDni(przew.spoznienie) + ': warto zrobić test ciążowy.'));
  return blok.childNodes.length ? blok : null;
}

function cyNazwaTagu(klucz) {
  const p = CY_OBJAWY.concat(CY_NASTROJE).find((x) => x[0] === klucz);
  return p ? p[1] : klucz;
}

// krótki opis dzisiejszego wpisu (bez notatki)
function cySkrotWpisu(dzien) {
  const f = cyUst.funkcje;
  const w = cyDni[dzien];
  const czesci = [];
  if (w) {
    if (f.objawy !== false) {
      const t = (Array.isArray(w.objawy) ? w.objawy : []).concat(Array.isArray(w.nastroj) ? w.nastroj : []).map(cyNazwaTagu);
      if (t.length) czesci.push(t.slice(0, 4).join(', ') + (t.length > 4 ? ' i ' + (t.length - 4) + ' więcej' : ''));
    }
    if (f.intensywnosc !== false && w.intensywnosc) czesci.push('krwawienie: ' + w.intensywnosc);
    if (f.sluzTemp !== false && w.temperatura !== null && w.temperatura !== undefined && w.temperatura !== '') czesci.push(String(w.temperatura).replace('.', ',') + ' °C');
  }
  if (f.intymne !== false && cySerceDnia(dzien)) czesci.push('♥');
  return czesci.length ? czesci.join(' · ') : 'Brak wpisu na dziś';
}

function cyKafelek(nazwa, tytul, wartosc, opis) {
  const k = cyEl('div', 'cyKafel');
  k.dataset.kafel = nazwa;
  k.append(cyEl('p', 'cyKafelTytul', tytul), cyEl('p', 'cyKafelWartosc', wartosc));
  if (opis) k.append(cyEl('p', 'cyKafelOpis', opis));
  return k;
}

function cyPrzyciskNowegoWpisu() {
  const b = cyBtn('+ Wpis dnia', 'cyNowyWpis', () => cyOtworzDzien(cyDzis()));
  b.id = 'cyNowyWpis';
  return b;
}

function cyRysujGlowe() {
  const g = el('cyGlowa');
  const dzis = cyDzis();
  const info = cyInfoDzis();
  const przew = cyPrzew || cyPrzewidywania(cyOkresy, cyDni, cyUst, dzis);
  const f = cyUst.funkcje;
  const t = cyTekstyInfo(info);
  const starania = cyUst.tryb === 'starania' && !info.ciaza && !info.brak;
  const blok = starania ? cyBlokStarania(przew, dzis) : null;
  g.replaceChildren();
  if (cyWidok === 'pierscien') {
    if (blok) g.append(blok);
    g.append(cyPierscien(info), cyPrzyciskNowegoWpisu());
  } else if (cyWidok === 'kafelki') {
    if (blok) g.append(blok);
    const kafle = cyEl('div', 'cyKafle');
    kafle.append(cyKafelek('dzien', info.ciaza ? 'Ciąża' : 'Dzień cyklu', t.glowny, t.faza));
    if (info.ciaza) {
      if (cyRozbij(info.ciaza.termin)) kafle.append(cyKafelek('termin', 'Termin porodu', cyDataKrotka(info.ciaza.termin)));
    } else {
      if (info.okresZa || info.brak) kafle.append(cyKafelek('okres', 'Najbliższy okres', t.okres || '–', t.niepewne));
      if (f.przewOwulacja !== false && przew.okno) kafle.append(cyKafelek('okno', 'Okno płodne', cyDataKrotka(przew.okno[0]) + ' – ' + cyDataKrotka(przew.okno[1]), 'owulacja: ' + cyDataKrotka(przew.owulacja) + '. Przewidywanie, nie metoda antykoncepcji.'));
    }
    g.append(kafle);
    const skrot = cyEl('div', 'cySkrotDzis');
    skrot.append(cyEl('p', 'cySkrotTytul', 'Dziś'), cyEl('p', 'cySkrotTekst', cySkrotWpisu(dzis)));
    g.append(skrot, cyPrzyciskNowegoWpisu());
  } else {
    if (blok) g.append(blok);
    g.append(cyEl('p', 'cyKrotko', [t.glowny, t.faza, t.okres].filter(Boolean).join(' · ')));
    if (t.niepewne) g.append(cyEl('p', 'cyNiepewne', t.niepewne));
  }
}

// stany dnia do pasku dni (te same pojęcia co w kalendarzu)
function cyStanyDnia(d, dzis, przew) {
  const f = cyUst.funkcje;
  const s = [];
  const dl = cyDlugoscOkresuDoRysowania(przew);
  const cykle = przew && !przew.ciaza && Array.isArray(przew.cykle) ? przew.cykle : [];
  const rys = cyOkresyDoRysowania(cyOkresy, dl, dzis);
  if (rys.zapisane.some((z) => d >= z[0] && d <= z[1])) s.push('okres');
  else if (f.przewOkres !== false && d >= dzis && (cykle.some((c) => d >= c.start && d <= cyDodajDni(c.start, dl - 1)) || rys.zalozone.some((z) => d >= z[0] && d <= z[1]))) s.push('okresPrzew');
  if (f.przewOwulacja !== false) {
    if (cykle.some((c) => c.okno && d >= c.okno[0] && d <= c.okno[1])) s.push('okno');
    if (cykle.some((c) => c.owulacja === d)) s.push('owulacja');
  }
  if (f.intymne !== false && cySerceDnia(d)) s.push('serce');
  if (cyDni[d]) s.push('maWpis');
  return s;
}

function cyRysujPasek(wybrany, dzis) {
  const k = el('cyPasekDni');
  const przew = cyPrzew || cyPrzewidywania(cyOkresy, cyDni, cyUst, dzis);
  if (cyPasekOd === null) cyPasekOd = cyDodajDni(wybrany, -3);
  if (wybrany !== cyPasekOstatniWybrany) {
    if (wybrany < cyPasekOd || wybrany > cyDodajDni(cyPasekOd, CY_PASEK_DNI - 1)) cyPasekOd = cyDodajDni(wybrany, -3);
    cyPasekOstatniWybrany = wybrany;
  }
  k.replaceChildren();
  const nav = cyEl('div', 'cyPasekNaw');
  const poprz = cyBtn('◀', 'cyPasekPoprz', () => { cyPasekOd = cyDodajDni(cyPasekOd, -7); cyRysujDzis(); });
  poprz.id = 'cyPasekPoprz'; poprz.setAttribute('aria-label', 'Wcześniejsze dni');
  const nast = cyBtn('▶', 'cyPasekNast', () => { cyPasekOd = cyDodajDni(cyPasekOd, 7); cyRysujDzis(); });
  nast.id = 'cyPasekNast'; nast.setAttribute('aria-label', 'Późniejsze dni');
  const lista = cyEl('div', 'cyPasekLista');
  for (let i = 0; i < CY_PASEK_DNI; i++) {
    const d = cyDodajDni(cyPasekOd, i);
    const stany = cyStanyDnia(d, dzis, przew);
    const b = cyBtn('', 'cyPasekDzien' + (d === dzis ? ' dzis' : '') + (d === wybrany ? ' wybrany' : '') + (stany.length ? ' ' + stany.join(' ') : ''), () => cyOtworzDzien(d));
    b.dataset.dzien = d;
    b.append(cyEl('span', 'cyPasekTydzien', CY_DNI_TYGODNIA[cyDzienTygodnia(d)]), cyEl('span', 'cyPasekNumer', String(cyRozbij(d)[2])));
    const znaki = cyEl('span', 'cyPasekZnaki');
    stany.forEach((s) => { const z = cyEl('span', 'cyPasekZnak'); z.dataset.stan = s; znaki.append(z); });
    b.append(znaki);
    b.setAttribute('aria-label', cyDataDluga(d) + (stany.length ? ', ' + stany.join(', ') : ''));
    b.setAttribute('aria-pressed', d === wybrany ? 'true' : 'false');
    lista.append(b);
  }
  const kal = cyBtn('Kalendarz miesiąca', 'cyPasekKalendarz', () => { cyPasekKalendarz = !cyPasekKalendarz; cyRysujDzis(); });
  kal.id = 'cyPasekKalendarz';
  kal.setAttribute('aria-expanded', cyPasekKalendarz ? 'true' : 'false');
  kal.setAttribute('aria-controls', 'cyKalendarz');
  nav.append(poprz, lista, nast);
  k.append(nav, kal);
}

function cyPodpisPanelu(dzien) {
  const s = cySerceDnia(dzien);
  return JSON.stringify([dzien, cyUst.funkcje, cyUst.wlasneObjawy, cyUst.udostepnianie && cyUst.udostepnianie.dzis, cyDni[dzien] || null, s ? [s.id, s.zabezpieczenie] : null]);
}

// wpis dnia w panelu (układy „kalendarz” i „pasek”); przebudowa tylko, gdy zmienił się dzień albo dane
function cyRysujPanel(wybrany, wymus) {
  const p = el('cyPanelDnia');
  const stary = el('cyOknoTresc') && el('cyOknoTresc').querySelector('#cyWpis');
  if (stary) { cyZamknijOkno(); el('cyOknoTresc').replaceChildren(); }   // id pól wpisu muszą być jedyne
  const podpis = cyPodpisPanelu(wybrany);
  if (!wymus && podpis === cyPanelPodpis && p.childNodes.length) return;
  cyPanelPodpis = podpis;
  cyZbudujWpis(p, wybrany, () => cyRysujDzis(true));
}

function cyRysujDzis(wymus) {
  const d = el('cyDzis');
  if (!d || !cyWlaczona) return;
  const dzis = cyDzis();
  d.dataset.widok = cyWidok;
  cyZaznaczWidok();
  const panelowy = cyPanelowy();
  if (panelowy && !cyKalWybrany) cyKalWybrany = dzis;
  const wybrany = cyKalWybrany || dzis;
  cyRysujGlowe();
  const kalendarz = el('cyKalendarz');
  kalendarz.hidden = cyWidok === 'pasek' && !cyPasekKalendarz;
  if (kalendarz.hidden) kalendarz.replaceChildren();
  else cyRysujKalendarz(kalendarz, cyOpcjeKalendarza());
  el('cyPasekDni').hidden = cyWidok !== 'pasek';
  if (cyWidok === 'pasek') cyRysujPasek(wybrany, dzis);
  else el('cyPasekDni').replaceChildren();
  el('cyPanelDnia').hidden = !panelowy;
  if (panelowy) cyRysujPanel(wybrany, wymus === true);
  else { el('cyPanelDnia').replaceChildren(); cyPanelPodpis = ''; }
}

async function cyWczytajDzis() {
  if (!cyWlaczona) return;
  await cyWczytajSerduszka(mojeId);
  cyRysujDzis();
}

// otwiera wpis dnia: w panelu (kalendarz, pasek) albo w okienku (pierścień, kafelki)
function cyOtworzDzien(dzien) {
  cyKalWybrany = dzien;
  if (cyPanelowy()) { cyRysujDzis(true); return; }
  cyRysujDzis();
  cyOtworzWpis(dzien);
}

async function cyKlikDnia(dzien, serceTryb) {
  cyKalWybrany = dzien;
  if (serceTryb) { await cyPrzelaczSerce(mojeId, dzien); return; }
  cyOtworzDzien(dzien);
}

// ----- menu Widok ▾ -----

function cyZaznaczWidok() {
  const ikona = el('cyWidokIkona');
  if (ikona) ikona.textContent = CY_WIDOK_ZNAKI[cyWidok];
  document.querySelectorAll('#cyWidokMenu .cyWidokOpcja').forEach((o) => {
    const w = o.dataset.widok === cyWidok;
    o.setAttribute('aria-checked', w ? 'true' : 'false');
    o.classList.toggle('aktywna', w);
    const z = o.querySelector('.cyWidokWybrany');
    if (z) z.textContent = w ? ' ✓' : '';
  });
}

function cyOtworzMenuWidoku() {
  el('cyWidokMenu').hidden = false;
  el('cyWidokBtn').setAttribute('aria-expanded', 'true');
  const w = el('cyWidokMenu').querySelector('.cyWidokOpcja[aria-checked="true"]');
  if (w) w.focus();
}

function cyZamknijMenuWidoku(wrocFokus) {
  if (el('cyWidokMenu').hidden) return;
  el('cyWidokMenu').hidden = true;
  el('cyWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('cyWidokBtn').focus();
}

function cyUstawWidok(id) {
  if (!CY_WIDOKI.some((x) => x[0] === id)) return;
  cyWidok = id;
  try { localStorage.setItem('zenithWidokCyklu', id); } catch (e) { /* tylko do przeładowania */ }
  cyZamknijMenuWidoku(true);
  cyRysujDzis(true);
}

(function () {
  const menu = el('cyWidokMenu');
  if (!menu) return;
  CY_WIDOKI.forEach(([id, nazwa]) => {
    const b = cyBtn('', 'cyWidokOpcja', () => cyUstawWidok(id));
    b.setAttribute('role', 'menuitemradio');
    b.dataset.widok = id;
    b.append(cyEl('span', 'cyWidokZnak', CY_WIDOK_ZNAKI[id]), document.createTextNode(' ' + nazwa), cyEl('span', 'cyWidokWybrany'));
    b.querySelector('.cyWidokZnak').setAttribute('aria-hidden', 'true');
    menu.append(b);
  });
  cyZaznaczWidok();
  el('cyWidokBtn').addEventListener('click', () => (menu.hidden ? cyOtworzMenuWidoku() : cyZamknijMenuWidoku(true)));
  el('cyWidokBtn').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); cyOtworzMenuWidoku(); } });
  menu.addEventListener('keydown', (e) => {
    const opcje = [...menu.querySelectorAll('.cyWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); cyZamknijMenuWidoku(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); opcje[i].click(); }
    else if (e.key === 'Tab') cyZamknijMenuWidoku(false);
  });
  document.addEventListener('click', (e) => { if (!el('cyWidok').contains(e.target)) cyZamknijMenuWidoku(false); });
})();

// ----- okres: początek i koniec -----

// zapisany okres, w którym (albo tuż po którego początku, gdy bez końca) leży dzień
function cyOkresDnia(dzien) {
  const lista = cyOkresy.filter((o) => o.od <= dzien).sort((a, b) => (a.od < b.od ? 1 : -1));
  const o = lista[0];
  if (!o) return null;
  if (o.do) return dzien <= o.do ? o : null;
  return cyRoznica(o.od, dzien) <= 29 ? o : null;
}

async function cyRozpocznijOkres(dzien) {
  if (!cyRozbij(dzien)) return { ok: false, blad: 'Zła data.' };
  const w = await cyZapiszOkresy([{ od: dzien, do: null }]);
  if (w.blad) return { ok: false, blad: 'Nie udało się zapisać: ' + w.blad };
  if (!w.zapisano) return { ok: false, blad: 'Okres z tą datą początku (± 2 dni) już jest zapisany.' };
  await cyPoZmianie();
  return { ok: true };
}

async function cyZakonczOkres(dzien) {
  if (!cyRozbij(dzien)) return { ok: false, blad: 'Zła data.' };
  const o = cyOkresy.filter((x) => x.od <= dzien).sort((a, b) => (a.od < b.od ? 1 : -1))[0];
  if (!o || cyRoznica(o.od, dzien) > 29) return { ok: false, blad: 'Nie ma okresu rozpoczętego przed tym dniem.' };
  const { error } = await db.from('cy_okresy').update({ do: dzien }).eq('id', o.id);
  if (error) { cyObsluzBlad(error); return { ok: false, blad: 'Nie udało się zapisać: ' + error.message }; }
  await cyWczytajOkresy();
  await cyPoZmianie();
  return { ok: true };
}

// ----- wpis dnia -----

// temperatura z przecinkiem lub kropką: { ok, wartosc } (null = puste) albo { ok: false }
function cyParsujTemperature(tekst) {
  const t = String(tekst === null || tekst === undefined ? '' : tekst).trim().replace(',', '.');
  if (t === '') return { ok: true, wartosc: null };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 35 || n > 42) return { ok: false };
  return { ok: true, wartosc: Math.round(n * 100) / 100 };
}

function cyTagi(id, lista, wybrane) {
  const kont = cyEl('div', 'cyTagi');
  kont.id = id;
  lista.forEach(([klucz, nazwa]) => {
    const b = cyBtn(nazwa, 'cyTag', () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'));
    b.dataset.klucz = klucz;
    b.setAttribute('aria-pressed', wybrane.includes(klucz) ? 'true' : 'false');
    kont.append(b);
  });
  return kont;
}

function cyWybraneTagi(id) {
  return [...el(id).querySelectorAll('.cyTag[aria-pressed="true"]')].map((b) => b.dataset.klucz);
}

function cySelect(id, opcje, wartosc) {
  const s = document.createElement('select');
  s.id = id;
  opcje.forEach(([v, n]) => { const o = document.createElement('option'); o.value = v; o.textContent = n; s.append(o); });
  s.value = wartosc || '';
  return s;
}

function cyPoleEtykieta(tekst, kontrolka) {
  const l = cyEl('label', 'cyPole', tekst + ' ');
  l.append(kontrolka);
  return l;
}

function cyGrupa(nazwa, tytul) {
  const g = cyEl('fieldset', 'cyGrupa');
  g.dataset.grupa = nazwa;
  g.append(cyEl('legend', 'cyGrupaTytul', tytul));
  return g;
}

// buduje formularz wpisu dnia w kontenerze (okienko albo panel); naZapis() po udanym zapisie
function cyZbudujWpis(kontener, dzien, naZapis) {
  const f = cyUst.funkcje;
  const w = cyDni[dzien] || {};
  const wl = (k) => f[k] !== false;
  const root = cyEl('div', 'cyWpis');
  root.id = 'cyWpis';
  root.dataset.dzien = dzien;
  root.append(cyEl('h4', 'cyWpisDzien', cyDataDluga(dzien)));

  if (wl('okresPoczatekKoniec') || wl('intensywnosc') || wl('plamienia') || wl('srodki')) {
    const g = cyGrupa('okres', 'Okres');
    if (wl('okresPoczatekKoniec')) {
      const start = cyBtn('Okres zaczął się', 'cyWpOkresStart', () => cyOkresZPanelu(dzien, 'start'));
      start.id = 'cyWpOkresStart';
      const koniec = cyBtn('Okres skończył się', 'cyWpOkresKoniec', () => cyOkresZPanelu(dzien, 'koniec'));
      koniec.id = 'cyWpOkresKoniec';
      g.append(start, koniec);
    }
    if (wl('intensywnosc')) g.append(cyPoleEtykieta('Intensywność', cySelect('cyWpIntens', CY_INTENSYWNOSCI, w.intensywnosc)));
    if (wl('plamienia')) {
      const c = document.createElement('input'); c.type = 'checkbox'; c.id = 'cyWpPlamienie'; c.checked = w.plamienie === true;
      g.append(cyPoleEtykieta('Plamienie', c));
    }
    if (wl('srodki')) {
      const sr = w.srodki && typeof w.srodki === 'object' ? w.srodki : {};
      const liczba = document.createElement('input'); liczba.type = 'number'; liczba.id = 'cyWpSrodkiLiczba'; liczba.min = '0'; liczba.max = '20'; liczba.value = sr.liczba || '';
      g.append(cyPoleEtykieta('Środki higieniczne', cySelect('cyWpSrodkiRodzaj', CY_SRODKI, sr.rodzaj)), cyPoleEtykieta('Liczba', liczba));
    }
    g.append(cyEl('p', 'cyWpInfo'));
    g.lastChild.id = 'cyWpInfo';
    root.append(g);
  }
  if (wl('objawy')) {
    const g = cyGrupa('objawy', 'Objawy i nastrój');
    const zapisane = Array.isArray(w.objawy) ? w.objawy : [];
    g.append(cyEl('p', 'cyGrupaOpis', 'Objawy'), cyTagi('cyWpObjawy', CY_OBJAWY, zapisane), cyEl('p', 'cyGrupaOpis', 'Nastrój'), cyTagi('cyWpNastroj', CY_NASTROJE, Array.isArray(w.nastroj) ? w.nastroj : []));
    root.append(g);
  }
  if (wl('sluzTemp')) {
    const g = cyGrupa('sluzTemp', 'Śluz, temperatura, testy');
    const t = document.createElement('input'); t.type = 'text'; t.id = 'cyWpTemp'; t.inputMode = 'decimal'; t.placeholder = '36,55';
    t.value = w.temperatura !== null && w.temperatura !== undefined && w.temperatura !== '' ? String(w.temperatura).replace('.', ',') : '';
    g.append(cyPoleEtykieta('Śluz', cySelect('cyWpSluz', [['', 'nie podano']].concat(CY_SLUZ), w.sluz)), cyPoleEtykieta('Temperatura (°C)', t),
      cyPoleEtykieta('Test LH', cySelect('cyWpLh', CY_TESTY, w.test_lh)), cyPoleEtykieta('Test ciążowy', cySelect('cyWpTestCiaza', CY_TESTY, w.test_ciaza)));
    root.append(g);
  }
  if (wl('intymne')) {
    const g = cyGrupa('intymne', 'Życie intymne i leki');
    const s = cySerceDnia(dzien);
    const serce = document.createElement('input'); serce.type = 'checkbox'; serce.id = 'cyWpSerce'; serce.checked = !!s;
    const lek = document.createElement('input'); lek.type = 'text'; lek.id = 'cyWpLeki'; lek.placeholder = 'oddziel przecinkami'; lek.value = Array.isArray(w.leki) ? w.leki.join(', ') : '';
    const tab = document.createElement('input'); tab.type = 'checkbox'; tab.id = 'cyWpTabletka'; tab.checked = w.tabletka === true;
    g.append(cyPoleEtykieta('♥ Aktywność', serce), cyPoleEtykieta('Zabezpieczenie', cySelect('cyWpZabezp', [['', 'nie podano'], ['tak', 'z zabezpieczeniem'], ['nie', 'bez zabezpieczenia']], s ? cyZabezpieczenieNaTekst(s.zabezpieczenie) : '')),
      cyPoleEtykieta('Leki', lek), cyPoleEtykieta('Tabletka antykoncepcyjna przyjęta', tab));
    root.append(g);
  }
  if (wl('wlasne')) {
    const g = cyGrupa('wlasne', 'Własne objawy i notatka');
    const znane = CY_OBJAWY.map((x) => x[0]);
    const zapisane = (Array.isArray(w.objawy) ? w.objawy : []).filter((x) => !znane.includes(x));
    const lista = cyUst.wlasneObjawy.concat(zapisane.filter((x) => !cyUst.wlasneObjawy.includes(x))).map((x) => [x, x]);
    if (lista.length) g.append(cyTagi('cyWpWlasne', lista, zapisane));
    else { g.append(cyEl('p', 'cyPomoc', 'Własne objawy dodasz w Ustawieniach.')); g.lastChild.id = 'cyWpWlasneBrak'; }
    const n = document.createElement('textarea'); n.id = 'cyWpNotatka'; n.rows = 3; n.maxLength = CY_MAX_NOTATKI; n.value = w.notatka || '';
    g.append(cyPoleEtykieta('Notatka', n));
    root.append(g);
  }
  const dp = document.createElement('input'); dp.type = 'checkbox'; dp.id = 'cyWpDlaPartnera';
  dp.checked = cyDni[dzien] ? w.dla_partnera !== false : cyUst.udostepnianie.dzis !== false;
  const dpL = cyPoleEtykieta('Pokaż partnerowi objawy i nastrój z tego dnia', dp);
  const blad = cyEl('p', 'cyBladPola'); blad.id = 'cyWpBlad';
  const zapisz = cyBtn('Zapisz', 'cyWpZapisz', () => cyZapiszZFormularza(dzien, naZapis)); zapisz.id = 'cyWpZapisz';
  const anuluj = cyBtn('Anuluj', 'cyWpAnuluj', cyZamknijOkno); anuluj.id = 'cyWpAnuluj';
  const przyc = cyEl('div', 'cyOknoPrzyciski'); przyc.append(zapisz, anuluj);
  root.append(dpL, blad, przyc);
  kontener.replaceChildren(root);
  cyOdswiezPrzyciskiOkresu(dzien);
}

function cyOdswiezPrzyciskiOkresu(dzien) {
  const s = el('cyWpOkresStart'), k = el('cyWpOkresKoniec');
  if (!s || !k) return;
  const o = cyOkresDnia(dzien);
  s.hidden = !!o;
  k.hidden = !o || o.do === dzien;
}

async function cyOkresZPanelu(dzien, co) {
  const w = co === 'start' ? await cyRozpocznijOkres(dzien) : await cyZakonczOkres(dzien);
  const info = el('cyWpInfo');
  if (info) info.textContent = w.ok ? (co === 'start' ? 'Okres zaczął się ✓' : 'Okres skończył się ✓') : w.blad;
  cyOdswiezPrzyciskiOkresu(dzien);
}

// zbiera pola tylko z włączonych grup; { pola } albo { blad }
function cyZbierzWpis(dzien) {
  const f = cyUst.funkcje;
  const wl = (k) => f[k] !== false;
  const w = cyDni[dzien] || {};
  const pola = {};
  if (wl('intensywnosc')) pola.intensywnosc = el('cyWpIntens').value || null;
  if (wl('plamienia')) pola.plamienie = el('cyWpPlamienie').checked;
  if (wl('srodki')) {
    const r = el('cyWpSrodkiRodzaj').value;
    const n = Number(el('cyWpSrodkiLiczba').value);
    pola.srodki = r ? { rodzaj: r, liczba: Number.isInteger(n) && n >= 0 && n <= 20 ? n : 1 } : null;
  }
  if (wl('objawy') || wl('wlasne')) {
    const znane = CY_OBJAWY.map((x) => x[0]);
    const stare = Array.isArray(w.objawy) ? w.objawy : [];
    const znaneWybrane = wl('objawy') ? cyWybraneTagi('cyWpObjawy') : stare.filter((x) => znane.includes(x));
    const wlasneWybrane = wl('wlasne') ? (el('cyWpWlasne') ? cyWybraneTagi('cyWpWlasne') : []) : stare.filter((x) => !znane.includes(x));
    pola.objawy = znaneWybrane.concat(wlasneWybrane);
  }
  if (wl('objawy')) pola.nastroj = cyWybraneTagi('cyWpNastroj');
  if (wl('sluzTemp')) {
    const t = cyParsujTemperature(el('cyWpTemp').value);
    if (!t.ok) return { blad: 'Temperatura: od 35,0 do 42,0 °C (np. 36,55).' };
    pola.sluz = el('cyWpSluz').value || null;
    pola.temperatura = t.wartosc;
    pola.test_lh = el('cyWpLh').value || null;
    pola.test_ciaza = el('cyWpTestCiaza').value || null;
  }
  if (wl('intymne')) {
    pola.leki = el('cyWpLeki').value.split(',').map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 20);
    pola.tabletka = el('cyWpTabletka').checked;
  }
  if (wl('wlasne')) {
    const n = el('cyWpNotatka').value.trim();
    if (n.length > CY_MAX_NOTATKI) return { blad: 'Notatka: maksymalnie ' + CY_MAX_NOTATKI + ' znaków.' };
    pola.notatka = n || null;
  }
  pola.dla_partnera = el('cyWpDlaPartnera').checked;
  return { pola };
}

// upsert dnia (kolumn niewysłanych baza nie rusza); zwraca { ok } albo { ok: false, blad }
async function cyZapiszDzien(dzien, pola) {
  if (!cyRozbij(dzien)) return { ok: false, blad: 'Zła data.' };
  const wiersz = Object.assign({}, pola, { dzien });
  const { error } = await db.from('cy_dni').upsert(wiersz, { onConflict: 'user_id,dzien' });
  if (error) {
    if (cyObsluzBlad(error)) return { ok: false, blad: CY_KOMUNIKAT_BRAK_SQL };
    return { ok: false, blad: 'Nie udało się zapisać: ' + error.message };
  }
  cyDni[dzien] = Object.assign({}, cyDni[dzien] || {}, wiersz);
  return { ok: true };
}

async function cyZapiszZFormularza(dzien, naZapis) {
  const blad = el('cyWpBlad');
  blad.textContent = '';
  const z = cyZbierzWpis(dzien);
  if (z.blad) { blad.textContent = z.blad; return; }
  const w = await cyZapiszDzien(dzien, z.pola);
  if (!w.ok) { blad.textContent = w.blad; return; }
  if (el('cyWpSerce')) {
    const chce = el('cyWpSerce').checked;
    const zab = el('cyWpZabezp').value;
    const jest = cySerceDnia(dzien);
    const wart = zab === 'tak' ? true : zab === 'nie' ? false : null;
    if (chce && !jest) await cySerceDodaj(mojeId, dzien, wart);
    else if (chce && jest && jest.zabezpieczenie !== wart) await cyUstawZabezpieczenie(jest.id, wart);
    else if (!chce && jest) await cySerceUsun(jest);
  }
  await cyPoZmianie();
  if (naZapis) naZapis();
}

function cyOtworzWpis(dzien) {
  cyKalWybrany = dzien;
  el('cyOknoTytul').textContent = 'Wpis dnia';
  if (el('cyPanelDnia') && el('cyPanelDnia').childNodes.length) { el('cyPanelDnia').replaceChildren(); cyPanelPodpis = ''; }   // id pól wpisu muszą być jedyne
  cyZbudujWpis(el('cyOknoTresc'), dzien, cyZamknijOkno);
  if (!el('cyOkno').open) el('cyOkno').showModal();
}

(function () {
  const ust = el('cyUstawienia');
  if (!ust) return;
  ust.addEventListener('change', cyZmianaUstawien);
  el('cyWlasneDodaj').addEventListener('click', cyDodajWlasny);
  el('cyWlasneNowy').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cyDodajWlasny(); } });
  el('cyPartnerDodaj').addEventListener('click', async () => {
    const w = await cyUstawPartnera(el('cyPartnerNazwa').value);
    if (!w.ok) { el('cyPartnerInfo').textContent = w.blad; return; }
    el('cyPartnerNazwa').value = '';
    await cyPoZmianie();
  });
  el('cyPartnerNazwa').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el('cyPartnerDodaj').click(); } });
  el('cyPartnerUsun').addEventListener('click', async () => {
    const w = await cyUsunPartnera();
    if (!w.ok) { el('cyPartnerInfo').textContent = w.blad; return; }
    await cyPoZmianie();
  });
  el('cyOkresDodaj').addEventListener('click', cyDodajOkresZFormularza);
  el('cyImportPlik').addEventListener('change', async () => {
    const plik = el('cyImportPlik').files && el('cyImportPlik').files[0];
    if (!plik) return;
    if (plik.size > 2 * 1024 * 1024) { cyInfoUst('Plik jest za duży (maks. 2 MB).'); return; }
    cyImportPokaz(await plik.text());
  });
  el('cyImportZapisz').addEventListener('click', cyImportZapisz);
  el('cyKreatorDalej').addEventListener('click', cyKreatorDalej);
  el('cyKreatorWstecz').addEventListener('click', () => { if (cyKreatorKrok > 0) { cyKreatorKrok--; cyKreatorPokaz(); } });
  el('cyKreatorPomin').addEventListener('click', () => cyKreatorZakoncz(true));
  el('cyOknoZamknij').addEventListener('click', cyZamknijOkno);
})();

// ===== Podgląd partnera, powiadomienia i przypomnienia =====

// nazwa osoby, która mi udostępnia (do tytułu i menu)
async function cyWczytajNazwePodgladu() {
  cyPodgladNazwa = '';
  if (!cyPodgladOd) return;
  try {
    const mapa = await nazwyUzytkownikow([cyPodgladOd.user_id]);
    cyPodgladNazwa = mapa[cyPodgladOd.user_id] || '';
  } catch (e) {
    console.warn('Cykl: nie udało się pobrać nazwy:', e);
  }
}

// model podglądu z migawki, liczony od podanego dnia (dzień cyklu i faza nie są zamrożone w dniu zapisu migawki);
// brakujące pola (wyłączone w zakresie udostępniania) zostają puste
function cyPodgladModel(dane, dzis) {
  const d = cyObiekt(dane) ? dane : {};
  const dz = cyRozbij(dzis) ? dzis : cyDzis();
  const dobryDzien = (x) => cyRozbij(x);
  const zapisane = d.okresy && Array.isArray(d.okresy.zapisane) ? d.okresy.zapisane.filter((x) => x && dobryDzien(x.od)).map((x) => ({ od: x.od, do: dobryDzien(x.do) ? x.do : null })) : [];
  const przewid = d.okresy && Array.isArray(d.okresy.przewidywane) ? d.okresy.przewidywane.filter((p) => Array.isArray(p) && dobryDzien(p[0]) && dobryDzien(p[1]) && p[1] >= p[0]) : [];
  const owul = Array.isArray(d.owulacje) ? d.owulacje.filter((o) => o && dobryDzien(o.owulacja) && Array.isArray(o.okno) && dobryDzien(o.okno[0]) && dobryDzien(o.okno[1])) : [];
  const info = { dzien: null, faza: null, dlugosc: null, okresZa: null, przedzial: null, ciaza: null, niepewne: false, brak: false, segmenty: null };
  const przew = { start: null, przedzial: null, owulacja: null, okno: null, spoznienie: 0, cykle: [], ciaza: null, srednia: null, srOkres: null, ostatniStart: null };
  const funkcje = { przewOkres: przewid.length > 0, przewOwulacja: owul.length > 0, plamienia: false, intensywnosc: false };
  const wynik = { info, przew, okresy: zapisane, funkcje, maDane: false };
  if (d.tryb === 'ciaza') {
    const termin = d.ciaza && dobryDzien(d.ciaza.termin) ? d.ciaza.termin : null;
    const roz = termin ? cyRoznica(cyDodajDni(termin, -280), dz) : NaN;
    if (termin && roz >= 0) { info.ciaza = { tydzien: Math.floor(roz / 7), dzien: roz % 7, termin }; przew.ciaza = info.ciaza; }
    wynik.maDane = !!info.ciaza;
    return wynik;
  }
  przew.srednia = Number(d.srednia) > 0 ? Number(d.srednia) : null;
  przew.srOkres = Number(d.srOkres) > 0 ? Number(d.srOkres) : null;
  const ost = dobryDzien(d.ostatniStart) ? d.ostatniStart : null;
  przew.ostatniStart = ost;
  const dl = Math.max(1, Math.round(przew.srednia || CY_TYPOWY_CYKL));
  const starty = [0, 1, 2].map((i) => (przewid[i] ? cyDodajDni(przewid[i][0], Math.round(cyRoznica(przewid[i][0], przewid[i][1]) / 2))
    : ost ? cyDodajDni(ost, dl * (i + 1))
    : owul[i] ? cyDodajDni(owul[i].owulacja, 14) : null));
  starty.forEach((s, i) => {
    if (!s) return;
    const o = owul[i] || null;
    przew.cykle.push({ start: s, przedzial: przewid[i] ? przewid[i].slice() : [cyDodajDni(s, -1), cyDodajDni(s, 1)], owulacja: o ? o.owulacja : null, okno: o ? o.okno.slice() : null });
  });
  if (przew.cykle.length) {
    Object.assign(przew, przew.cykle[0]);
    przew.spoznienie = Math.max(0, cyRoznica(przew.przedzial[1], dz));
  }
  if (ost && przew.start) {
    const k = cyKontekstCyklu(dz, zapisane, przew);
    if (k) {
      info.dzien = cyDzienCyklu(dz, zapisane, przew);
      info.dlugosc = k.dlugosc;
      info.faza = cyFaza(dz, zapisane, przew);
      if (info.faza === 'owulacyjna' && !owul.length) info.faza = 'folikularna';
      info.segmenty = owul.length && k.okno
        ? { okres: k.okres, oknoOd: cyRoznica(k.od, k.okno[0]) + 1, oknoDo: cyRoznica(k.od, k.okno[1]) + 1 }
        : { okres: k.okres, oknoOd: k.dlugosc + 1, oknoDo: k.dlugosc };
    }
  }
  if (przewid.length) {
    info.przedzial = przewid[0].slice();
    info.okresZa = [cyRoznica(dz, przewid[0][0]), cyRoznica(dz, przewid[0][1])];
    info.niepewne = d.niepewne ? CY_TEKST_NIEPEWNE : false;
  }
  wynik.maDane = info.dzien !== null || !!info.okresZa;
  return wynik;
}

// info do pierścienia i napisów (cyPierscien, cyTekstyInfo) z migawki; dzień i faza od podanego dnia
function cyInfoZMigawki(dane, dzis) { return cyPodgladModel(dane, dzis).info; }

let cyPodMiesiac = cyDzis().slice(0, 8) + '01';
let cyPodSerceTryb = false;

function cyPodgladWidoczny() {
  const k = el('cykl'), p = el('cyPodglad');
  return !!k && !!p && !k.hidden && !p.hidden;
}

// po zmianie serduszka odświeża widok, w którym się dzieje (podgląd albo Dziś)
function cyPoSercu() {
  if (cyBiezaca !== 'cyPodglad') cyRysujDzis();
  cyRysujPodglad();
}

function cyRysujPodglad() {
  const kor = el('cyPodglad');
  if (!kor) return;
  const dzis = cyDzis();
  const nazwa = cyPodgladNazwa;
  const pusto = el('cyPodPusto'), glowa = el('cyPodGlowa'), wsk = el('cyPodWskazowka'), dz = el('cyPodDzis'), kal = el('cyPodKalendarz');
  el('cyPodTytul').textContent = nazwa ? 'Podgląd: ' + nazwa : 'Podgląd';
  [glowa, wsk, dz, kal].forEach((e) => e.replaceChildren());
  wsk.hidden = true;
  dz.hidden = true;
  const d = cyPodgladOd && cyObiekt(cyPodgladOd.dane) && Object.keys(cyPodgladOd.dane).length ? cyPodgladOd.dane : null;
  pusto.hidden = !!d;
  if (!d) { pusto.textContent = (nazwa || 'Ta osoba') + ' jeszcze nic nie udostępniła.'; return; }
  pusto.textContent = '';
  const m = cyPodgladModel(d, dzis);
  if (m.maDane) {
    if (cyWidok === 'pierscien') glowa.append(cyPierscien(m.info));
    else {
      const t = cyTekstyInfo(m.info);
      [t.glowny, t.faza, t.okres, t.niepewne].filter(Boolean).forEach((x) => glowa.append(cyEl('p', 'cyPodTekst', x)));
    }
  } else {
    glowa.append(cyEl('p', 'cyPodTekst', 'Brak udostępnionych danych o cyklu.'));
  }
  const w = cyObiekt(d.wskazowka) && d.wskazowka.tekst ? d.wskazowka : null;
  if (w) {
    wsk.hidden = false;
    const stara = cyRozbij(w.dzien) && w.dzien !== dzis;
    wsk.append(cyEl('p', 'cyPodWskazowkaNaglowek', 'Wskazówka' + (stara ? ' (z ' + cyDataKrotka(w.dzien) + ')' : ' na dziś')), cyEl('p', 'cyPodWskazowkaTekst', String(w.tekst)));
  }
  const td = cyObiekt(d.dzis) && d.dzis.dzien === dzis ? d.dzis : null;
  const objawy = td && Array.isArray(td.objawy) ? td.objawy.map(cyNazwaTagu) : [];
  const nastroj = td && Array.isArray(td.nastroj) ? td.nastroj.map(cyNazwaTagu) : [];
  if (objawy.length || nastroj.length) {
    dz.hidden = false;
    if (objawy.length) dz.append(cyEl('p', 'cyPodObjawy', 'Objawy dziś: ' + objawy.join(', ')));
    if (nastroj.length) dz.append(cyEl('p', 'cyPodNastroj', 'Nastrój dziś: ' + nastroj.join(', ')));
  }
  const wlascicielka = cyPodgladOd.user_id;
  cyRysujKalendarz(kal, {
    miesiac: cyPodMiesiac, okresy: m.okresy, przew: m.przew, serduszka: cyPodSerduszka, dni: {}, funkcje: m.funkcje, wybrany: null, serceTryb: cyPodSerceTryb,
    tryb: 'podglad', dzis, wlascicielka, imiePartnera: nazwa, idPartnera: wlascicielka,
    naKlik: async (dzien, serceTryb) => { if (serceTryb || cySerceDnia(dzien, wlascicielka)) { await cyPrzelaczSerce(wlascicielka, dzien); } },
    naMiesiac: (x) => { cyPodMiesiac = x; }, naSerceTryb: (v) => { cyPodSerceTryb = v; }
  });
}

// wczytanie podstrony: świeża migawka (razem z serduszkami, gdy podgląd jest otwarty)
async function cyWczytajPodglad() {
  await cySprawdzMigawke();
  cyRysujPodglad();
}

// pobiera migawkę od partnerki, odświeża menu i widok, porównuje wskazówkę; co 5 min i przy starcie
async function cySprawdzMigawke() {
  if (!mojeId || cyBrakTabeli) return;
  let wiersz = null;
  try {
    const { data, error } = await db.from('cy_podglad').select('user_id, dane, updated_at').eq('partner', mojeId).limit(1);
    if (error) { if (!cyObsluzBlad(error)) console.warn('Cykl: nie udało się pobrać migawki:', error.message); return; }
    wiersz = data && data.length ? data[0] : null;
  } catch (e) {
    console.warn('Cykl: błąd sieci przy pobieraniu migawki:', e);
    return;
  }
  const bylo = cyPodgladOd;
  cyPodgladOd = wiersz;
  if (!wiersz) cyPodgladNazwa = '';
  else if (!bylo || bylo.user_id !== wiersz.user_id || !cyPodgladNazwa) await cyWczytajNazwePodgladu();
  cyOdswiezMenu();
  if (!wiersz || (bylo && bylo.user_id !== wiersz.user_id)) cyPodSerduszka = [];
  if (!wiersz) {
    if (cyBiezaca === 'cyPodglad') {
      if (cyDostepne().length) pokazCy(cyBiezaca);
      else { el('cyPodglad').hidden = true; if (!el('cykl').hidden && typeof pokaz === 'function') pokaz('glowna'); }
    }
    cyRysujPodglad();
    return;
  }
  if (cyPodgladWidoczny()) await cyWczytajSerduszka(wiersz.user_id);
  cyRysujPodglad();
  cyPorownajWskazowke();
}

// dymek, gdy wskazówka od partnerki jest inna niż ostatnio widziana na tym urządzeniu (zenithCyklWidziane, poza UST_KLUCZE)
function cyPorownajWskazowke() {
  const w = cyPodgladOd && cyObiekt(cyPodgladOd.dane) && cyObiekt(cyPodgladOd.dane.wskazowka) ? cyPodgladOd.dane.wskazowka : null;
  if (!w || !w.id) return;
  if (cyWlaczona && !cyPodsekcjaWlaczona('cyPodglad')) return;   // wyłączony Podgląd: bez dymków
  let widziane = null;
  try { widziane = localStorage.getItem('zenithCyklWidziane'); } catch (e) { /* tryb prywatny */ }
  if (widziane === String(w.id)) return;
  try { localStorage.setItem('zenithCyklWidziane', String(w.id)); } catch (e) { /* tryb prywatny */ }
  if (cyPodgladWidoczny()) return;
  cyPowiadom('Nowa wskazówka od ' + (cyPodgladNazwa || 'partnerki') + ': ' + String(w.tekst || ''), () => {
    if (typeof pokaz === 'function') pokaz('cykl');
    pokazCy('cyPodglad');
  });
}

// dymek w prawym dolnym rogu (jak przypomnienia Kalendarza) + powiadomienie systemowe, gdy karta w tle i jest zgoda
function cyPowiadom(tekst, naKlik) {
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { new Notification('Zenith: Cykl', { body: tekst, tag: 'zenith-cykl' }); } catch (e) { /* zostaje dymek na stronie */ }
  }
  const box = el('cyPowiadomienie');
  if (!box) return;
  const wpis = cyEl('div', 'cyPowiadomienieWpis');
  wpis.append(cyEl('span', 'cyPowiadomienieTekst', tekst));
  const zamknij = () => { wpis.remove(); box.hidden = !box.children.length; };
  if (typeof naKlik === 'function') wpis.append(cyBtn('Pokaż', 'cyPowiadomieniePokaz', () => { zamknij(); naKlik(); }));
  const x = cyBtn('✕', 'cyPowiadomienieZamknij', zamknij);
  x.setAttribute('aria-label', 'Zamknij');
  wpis.append(x);
  box.append(wpis);
  box.hidden = false;
}

function cyDataZDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function cyPoGodzinie(teraz, godz) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(godz || ''));
  if (!m) return true;
  return teraz.getHours() * 60 + teraz.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}

// przypomnienia (co 30 s przy otwartej aplikacji): raz na dzień i rodzaj, klucze w zenithCyklPrzypomniane (stan urządzenia)
function cySprawdzPrzypomnienia(teraz) {
  if (!mojeId || !el('aplikacja') || el('aplikacja').hidden) return;
  const t = teraz instanceof Date ? teraz : new Date();
  const dzis = cyDataZDaty(t);
  let zapisane = {};
  try { zapisane = JSON.parse(localStorage.getItem('zenithCyklPrzypomniane')) || {}; } catch (e) { zapisane = {}; }
  let zmiana = false;
  Object.keys(zapisane).forEach((k) => { if (t.getTime() - zapisane[k] > 3 * 86400000) { delete zapisane[k]; zmiana = true; } });
  const pokaz1 = (rodzaj, tekst, naKlik) => {
    const klucz = dzis + '@' + rodzaj;
    if (zapisane[klucz]) return;
    zapisane[klucz] = t.getTime();
    zmiana = true;
    cyPowiadom(tekst, naKlik);
  };
  const dni = (n) => n + ' ' + cyOdmianaDni(n);
  if (cyWlaczona && !cyBrakTabeli) {
    const p = cyUst.przypomnienia;
    const f = cyUst.funkcje;
    const przew = cyPrzewidywania(cyOkresy, cyDni, cyUst, dzis);
    const w = cyDni[dzis] || null;
    const idzDoDzis = () => { if (typeof pokaz === 'function') pokaz('cykl'); pokazCy(cyPodsekcjaWlaczona('cyDzis') ? 'cyDzis' : 'cyUstawienia'); };
    if (cyUst.tryb !== 'ciaza' && f.przewOkres !== false && przew.start) {
      if (p.okresPrzed.wl && cyPoGodzinie(t, p.okresPrzed.godz) && cyRoznica(dzis, przew.start) === Number(p.okresPrzed.dni)) pokaz1('okresPrzed', 'Okres za ' + dni(Number(p.okresPrzed.dni)) + '.', idzDoDzis);
      if (p.spoznienie.wl && cyPoGodzinie(t, '09:00') && przew.spoznienie >= Number(p.spoznienie.dni)) pokaz1('spoznienie', 'Okres spóźnia się o ' + dni(przew.spoznienie) + '.', idzDoDzis);
    }
    if (p.tabletka.wl && f.intymne !== false && cyPoGodzinie(t, p.tabletka.godz) && !(w && w.tabletka === true)) pokaz1('tabletka', 'Pora na tabletkę.', idzDoDzis);
    if (p.wpis.wl && cyPoGodzinie(t, p.wpis.godz) && !w) pokaz1('wpis', 'Uzupełnij dzisiejszy wpis.', idzDoDzis);
    if (p.temperatura.wl && f.sluzTemp !== false && cyPoGodzinie(t, p.temperatura.godz) && !(w && w.temperatura !== null && w.temperatura !== undefined && w.temperatura !== '')) pokaz1('temperatura', 'Zmierz i wpisz temperaturę.', idzDoDzis);
  }
  if (cyPodgladOd && !(cyWlaczona && !cyPodsekcjaWlaczona('cyPodglad')) && cyObiekt(cyPodgladOd.dane) && cyPodgladOd.dane.przypomnienia === true && cyPoGodzinie(t, '09:00')) {
    const info = cyInfoZMigawki(cyPodgladOd.dane, dzis);
    const kto = cyPodgladNazwa || 'Partnerka';
    const pokazPodglad = () => { if (typeof pokaz === 'function') pokaz('cykl'); pokazCy('cyPodglad'); };
    if (info.okresZa) {
      if (info.okresZa[0] === 2) pokaz1('p-okres', kto + ': okres za 2 dni.', pokazPodglad);
      if (info.okresZa[1] < 0) pokaz1('p-spoznienie', kto + ': okres spóźnia się o ' + dni(-info.okresZa[1]) + '.', pokazPodglad);
    }
  }
  if (zmiana) { try { localStorage.setItem('zenithCyklPrzypomniane', JSON.stringify(zapisane)); } catch (e) { /* tryb prywatny */ } }
}

// zegary uruchamiane raz: migawka co 5 min, przypomnienia co 30 s
function cyStartZegarow() {
  if (!cyCzasy.migawka) cyCzasy.migawka = setInterval(() => { cySprawdzMigawke(); }, 5 * 60000);
  if (!cyCzasy.przypomnienia) {
    cyCzasy.przypomnienia = setInterval(() => cySprawdzPrzypomnienia(), 30000);
    cySprawdzPrzypomnienia();
  }
}

// ===== Statystyki i raport dla lekarza =====

const CY_FAZY_MIEJSCOWNIK = { menstruacyjna: 'menstruacyjnej', folikularna: 'folikularnej', owulacyjna: 'owulacyjnej', lutealna: 'lutealnej' };
const CY_KOLOR_OWULACJI = '#2BB5A6';
let cyWykresCykli = null;
let cyWykresTemp = null;
let cyStTempWyjety = null;      // #cyStTemp wyjęty z DOM, gdy wyłączono śluz i temperaturę
let cyStTempWybor = '';         // poprzedni cykl wybrany do porównania (początek)

function cyFormatLiczby(x, miejsca) {
  return String(Math.round(Number(x) * Math.pow(10, miejsca)) / Math.pow(10, miejsca)).replace('.', ',');
}

function cyEtykietaObjawu(klucz) {
  const p = CY_OBJAWY.concat(CY_NASTROJE).find((x) => x[0] === klucz);
  return p ? p[1] : String(klucz);
}

// kopia dni tylko z polami potrzebnymi w statystykach, bez notatki i tylko z włączonych grup (dane w bazie zostają)
function cyDniWgFunkcji(dni) {
  const f = cyUst.funkcje;
  const wl = (k) => f[k] !== false;
  const znane = CY_OBJAWY.map((x) => x[0]);
  const wynik = {};
  Object.keys(dni && typeof dni === 'object' ? dni : {}).forEach((d) => {
    const w = dni[d];
    if (!w || !cyRozbij(d)) return;
    const objawy = (Array.isArray(w.objawy) ? w.objawy : []).filter((x) => typeof x === 'string' && (znane.includes(x) ? wl('objawy') : wl('wlasne')));
    const t = wl('sluzTemp') && w.temperatura !== null && w.temperatura !== undefined && w.temperatura !== '' && Number.isFinite(Number(w.temperatura)) ? Number(w.temperatura) : null;
    wynik[d] = {
      dzien: d,
      objawy,
      nastroj: wl('objawy') && Array.isArray(w.nastroj) ? w.nastroj.filter((x) => typeof x === 'string') : [],
      leki: wl('intymne') && Array.isArray(w.leki) ? w.leki.filter((x) => typeof x === 'string') : [],
      temperatura: t,
      intensywnosc: wl('intensywnosc') ? (w.intensywnosc || null) : null
    };
  });
  return wynik;
}

// objaw / nastrój z ≥ 3 wystąpieniami w ≥ 2 cyklach: zdanie o typowym terminie i liczby w fazach
function cyObjawyFazy(dni, okresy) {
  const mapa = cyDniWgFunkcji(dni);
  const cykle = cyCykle(okresy);
  if (!cykle.length) return [];
  const dzis = cyDzis();
  const przew = cyPrzewidywania(okresy, mapa, {}, dzis);
  const grupy = {};
  Object.keys(mapa).sort().forEach((d) => {
    if (d < cykle[0].od || d > dzis) return;
    const cykl = cykle.filter((c) => c.od <= d).pop();
    const tagi = Array.from(new Set(mapa[d].objawy.concat(mapa[d].nastroj)));
    if (!tagi.length) return;
    const faza = cyFaza(d, okresy, przew);
    const przed = cykl.dlugosc ? cyRoznica(d, cyDodajDni(cykl.od, cykl.dlugosc)) : null;
    tagi.forEach((t) => {
      const g = grupy[t] = grupy[t] || { klucz: t, wystapienia: 0, cykle: new Set(), przed: [], wFazach: { menstruacyjna: 0, folikularna: 0, owulacyjna: 0, lutealna: 0 } };
      g.wystapienia++;
      g.cykle.add(cykl.od);
      if (przed !== null && przed >= 1) g.przed.push(przed);
      if (faza) g.wFazach[faza]++;
    });
  });
  return Object.values(grupy).filter((g) => g.wystapienia >= 3 && g.cykle.size >= 2).map((g) => {
    let m = 0, ile = 0, dokladne = 0;
    for (let k = 1; k <= 10; k++) {
      const c = g.przed.filter((o) => Math.abs(o - k) <= 1).length;
      const dk = g.przed.filter((o) => o === k).length;
      if (c > ile || (c === ile && dk > dokladne)) { m = k; ile = c; dokladne = dk; }
    }
    let zdanie;
    if (g.przed.length && ile / g.przed.length >= 0.6) {
      zdanie = 'zwykle ' + m + ' ' + cyOdmianaDni(m) + ' przed okresem';
    } else {
      const f = Object.keys(g.wFazach).sort((a, b) => g.wFazach[b] - g.wFazach[a])[0];
      zdanie = g.wFazach[f] > 0 ? 'najczęściej w fazie ' + CY_FAZY_MIEJSCOWNIK[f] : 'brak wyraźnego wzorca';
    }
    return { objaw: cyEtykietaObjawu(g.klucz), klucz: g.klucz, zdanie, wFazach: g.wFazach, wystapienia: g.wystapienia, cykle: g.cykle.size };
  }).sort((a, b) => b.wystapienia - a.wystapienia || (a.objaw < b.objaw ? -1 : 1));
}

// pomiary temperatury jednego cyklu: [{ dzien, dzienCyklu, t }]
function cyPomiaryCyklu(c, dni) {
  const koniec = c.dlugosc !== undefined ? cyDodajDni(c.od, c.dlugosc - 1) : cyDzis();
  const wynik = [];
  for (let i = 0; i < 120; i++) {
    const d = cyDodajDni(c.od, i);
    if (d > koniec) break;
    if (dni[d] && dni[d].temperatura !== null) wynik.push({ dzien: d, dzienCyklu: i + 1, t: dni[d].temperatura });
  }
  return wynik;
}

function cyOwulacjaCyklu(pomiary) {
  const ow = cyOwulacjaTemp(pomiary.map((p) => ({ dzien: p.dzien, temperatura: p.t })));
  const p = ow ? pomiary.find((x) => x.dzien === ow) : null;
  return p ? p.dzienCyklu : (ow ? cyRoznica(pomiary[0].dzien, ow) + pomiary[0].dzienCyklu : null);
}

function cyZniszczWykresyStat() {
  if (cyWykresCykli) { try { cyWykresCykli.destroy(); } catch (e) { /* już zniszczony */ } cyWykresCykli = null; }
  if (cyWykresTemp) { try { cyWykresTemp.destroy(); } catch (e) { /* już zniszczony */ } cyWykresTemp = null; }
}

const CY_OPCJE_OSI = { x: { ticks: { color: '#9CA3AF', maxTicksLimit: 12 } }, y: { ticks: { color: '#9CA3AF' } } };

function cyRysujStatyCykle() {
  const cykle = cyCykle(cyOkresy);
  const zak = cykle.filter((c) => c.dlugosc !== undefined);
  const st = cyStatystykaCykli(cykle, cyUst);
  const okresy = cykle.map((c) => c.okres).filter((x) => x > 0);
  const kafle = el('cyStKafle');
  kafle.replaceChildren();
  const kafel = (k, nazwa, wartosc) => {
    const d = cyEl('div', 'cyStKafel');
    d.dataset.k = k;
    d.append(cyEl('span', 'cyStKafelNazwa', nazwa), cyEl('strong', 'cyStKafelWartosc', wartosc));
    kafle.append(d);
  };
  const dl = zak.map((c) => c.dlugosc);
  kafel('srednia', 'Średnia długość cyklu', st.liczba >= 2 ? cyFormatLiczby(st.srednia, 1) + ' dni' : '—');
  kafel('min', 'Najkrótszy cykl', dl.length ? Math.min(...dl) + ' dni' : '—');
  kafel('max', 'Najdłuższy cykl', dl.length ? Math.max(...dl) + ' dni' : '—');
  kafel('okres', 'Średnia długość okresu', okresy.length ? cyFormatLiczby(okresy.reduce((a, b) => a + b, 0) / okresy.length, 1) + ' dni' : '—');
  kafel('regularnosc', 'Regularność', st.liczba < 2 ? 'za mało danych' : (st.odchylenie <= 3 ? 'regularne' : 'nieregularne') + ' (odchylenie ' + cyFormatLiczby(st.odchylenie, 1) + ' dni)');

  const tab = el('cyStTabela');
  tab.replaceChildren();
  if (cykle.length) {
    const t = document.createElement('table');
    t.className = 'cyStTabelaCykli';
    const glowa = t.createTHead().insertRow();
    ['Początek', 'Długość cyklu', 'Okres', 'Uwagi'].forEach((x) => glowa.append(cyEl('th', null, x)));
    const body = t.createTBody();
    cykle.slice().reverse().forEach((c) => {
      const r = body.insertRow();
      r.dataset.od = c.od;
      const uwaga = c.dlugosc === undefined ? 'trwa' : (c.dlugosc < 15 || c.dlugosc > 60 ? 'poza zakresem 15–60 dni, pominięty w średniej' : '');
      [c.od, c.dlugosc !== undefined ? c.dlugosc + ' dni' : '—', c.okres ? c.okres + ' ' + cyOdmianaDni(c.okres) : '—', uwaga].forEach((x) => r.insertCell().textContent = x);
    });
    tab.append(t);
  }
  if (zak.length === 0) tab.append(cyEl('p', 'cyStPusto', 'Za mało danych: dodaj co najmniej dwa okresy (Ustawienia → Dane).'));

  const pudelko = el('cyStWykresCykli').parentElement;
  pudelko.hidden = zak.length === 0 || typeof Chart !== 'function';
  if (!pudelko.hidden) {
    const ost = zak.slice(-12);
    cyWykresCykli = new Chart(el('cyStWykresCykli'), {
      type: 'bar',
      data: { labels: ost.map((c) => c.od), datasets: [{ label: 'Długość cyklu (dni)', data: ost.map((c) => c.dlugosc), backgroundColor: '#A7A7E1' }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { color: '#E5E7EB' } } }, scales: CY_OPCJE_OSI }
    });
  }
}

function cyRysujStatyTemp() {
  const f = cyUst.funkcje;
  if (f.sluzTemp === false) {
    if (el('cyStTemp')) { cyStTempWyjety = el('cyStTemp'); cyStTempWyjety.remove(); }
    return;
  }
  if (!el('cyStTemp') && cyStTempWyjety) el('cyStObjawy').before(cyStTempWyjety);
  const dni = cyDniWgFunkcji(cyDni);
  const cykle = cyCykle(cyOkresy);
  const biezacy = cykle.length ? cykle[cykle.length - 1] : null;
  const poprzednie = cykle.slice(0, -1).reverse();
  const sel = el('cyStTempCykl');
  sel.replaceChildren();
  if (!poprzednie.length) {
    sel.append(new Option('(brak poprzednich cykli)', ''));
    sel.disabled = true;
    cyStTempWybor = '';
  } else {
    sel.disabled = false;
    poprzednie.forEach((c) => sel.append(new Option('od ' + c.od + ' (' + c.dlugosc + ' dni)', c.od)));
    if (!poprzednie.some((c) => c.od === cyStTempWybor)) cyStTempWybor = poprzednie[0].od;
    sel.value = cyStTempWybor;
  }
  const wybrany = poprzednie.find((c) => c.od === cyStTempWybor) || null;
  const serie = [];
  [[biezacy, 'Bieżący cykl', '#A7A7E1'], [wybrany, wybrany ? 'Cykl od ' + wybrany.od : '', '#9CA3AF']].forEach(([c, nazwa, kolor]) => {
    if (!c) return;
    const p = cyPomiaryCyklu(c, dni);
    if (p.length) serie.push({ c, nazwa, kolor, p, ow: cyOwulacjaCyklu(p) });
  });
  const pusto = el('cyStTempPusto');
  const pudelko = el('cyStWykresTemp').parentElement;
  pusto.hidden = serie.length > 0;
  pusto.textContent = serie.length ? '' : 'Brak pomiarów temperatury w tych cyklach. Wpisuj temperaturę rano w dzienniku.';
  pudelko.hidden = !serie.length || typeof Chart !== 'function';
  if (pudelko.hidden) return;
  const maks = Math.max(...serie.map((s) => s.p[s.p.length - 1].dzienCyklu));
  const datasets = serie.map((s) => {
    const dane = Array.from({ length: maks }, () => null);
    s.p.forEach((x) => { dane[x.dzienCyklu - 1] = x.t; });
    return {
      label: s.nazwa + (s.ow ? ' (owulacja: dzień ' + s.ow + ')' : ''),
      data: dane, borderColor: s.kolor, backgroundColor: s.kolor, spanGaps: true, tension: 0.2,
      pointRadius: dane.map((_, i) => (s.ow && i === s.ow - 1 ? 7 : 3)),
      pointBackgroundColor: dane.map((_, i) => (s.ow && i === s.ow - 1 ? CY_KOLOR_OWULACJI : s.kolor))
    };
  });
  cyWykresTemp = new Chart(el('cyStWykresTemp'), {
    type: 'line',
    data: { labels: Array.from({ length: maks }, (_, i) => String(i + 1)), datasets },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { color: '#E5E7EB' } } }, scales: CY_OPCJE_OSI }
  });
}

function cyRysujStatyObjawy() {
  const box = el('cyStObjawy');
  box.replaceChildren();
  const f = cyUst.funkcje;
  box.hidden = f.objawy === false && f.wlasne === false;
  if (box.hidden) return;
  box.append(cyEl('h4', null, 'Objawy na tle faz'));
  const lista = cyObjawyFazy(cyDni, cyOkresy);
  if (!lista.length) {
    box.append(cyEl('p', 'cyStPusto', 'Za mało danych: objaw musi wystąpić co najmniej 3 razy w co najmniej 2 cyklach.'));
    return;
  }
  const ul = cyEl('ul', 'cyStObjawyLista');
  lista.forEach((x) => ul.append(cyEl('li', 'cyStObjaw', x.objaw + ': ' + x.zdanie)));
  const t = document.createElement('table');
  t.className = 'cyStObjawyTabela';
  const glowa = t.createTHead().insertRow();
  ['Objaw', 'Razem', 'Menstruacyjna', 'Folikularna', 'Owulacyjna', 'Lutealna'].forEach((x) => glowa.append(cyEl('th', null, x)));
  const body = t.createTBody();
  lista.forEach((x) => {
    const r = body.insertRow();
    [x.objaw, x.wystapienia, x.wFazach.menstruacyjna, x.wFazach.folikularna, x.wFazach.owulacyjna, x.wFazach.lutealna].forEach((v) => { r.insertCell().textContent = String(v); });
  });
  box.append(ul, t);
}

function cyRysujStaty() {
  if (!el('cyStaty') || !cyWlaczona) return;
  cyZniszczWykresyStat();
  cyRysujStatyCykle();
  cyRysujStatyTemp();
  cyRysujStatyObjawy();
}

function cyWczytajStaty() { cyRysujStaty(); }

// raport do wydruku: ostatnie 3 albo 6 cykli, bez notatek, życia intymnego i serduszek
function cyRaport(liczbaCykli) {
  const n = liczbaCykli === 6 ? 6 : 3;
  const f = cyUst.funkcje;
  const dni = cyDniWgFunkcji(cyDni);
  const cykle = cyCykle(cyOkresy).slice(-n);
  const root = cyEl('div', 'cyRaport');
  root.append(cyEl('h2', null, 'Raport cyklu'));
  root.append(cyEl('p', 'cyRapMeta', 'Data wydruku: ' + cyDzis() + '. Zakres: ' + (n === 3 ? 'ostatnie 3 cykle' : 'ostatnich 6 cykli') + ' (jeśli tyle zapisano).'));

  root.append(cyEl('h3', null, 'Cykle i okresy'));
  if (!cykle.length) {
    root.append(cyEl('p', 'cyRapPusto', 'Brak zapisanych okresów.'));
  } else {
    const t = document.createElement('table');
    t.className = 'cyRapCykle';
    const glowa = t.createTHead().insertRow();
    ['Początek okresu', 'Długość cyklu', 'Okres (dni)', 'Intensywność'].forEach((x) => glowa.append(cyEl('th', null, x)));
    const body = t.createTBody();
    cykle.forEach((c) => {
      const r = body.insertRow();
      r.className = 'cyRapCykl';
      const widziane = [];
      for (let i = 0; i < (c.okres || 7); i++) {
        const w = dni[cyDodajDni(c.od, i)];
        if (w && w.intensywnosc && !widziane.includes(w.intensywnosc)) widziane.push(w.intensywnosc);
      }
      const intens = CY_INTENSYWNOSCI.filter((p) => widziane.includes(p[0])).map((p) => p[1]).join(', ');
      [c.od, c.dlugosc !== undefined ? c.dlugosc + ' dni' : 'trwa (dzień ' + (cyRoznica(c.od, cyDzis()) + 1) + ')', c.okres ? String(c.okres) : '—', intens || '—'].forEach((x) => { r.insertCell().textContent = x; });
    });
    root.append(t);
  }

  const od = cykle.length ? cykle[0].od : null;
  const okno = Object.keys(dni).filter((d) => od && d >= od && d <= cyDzis()).sort();
  const policz = (wybierz) => {
    const m = {};
    okno.forEach((d) => wybierz(dni[d]).forEach((x) => { m[x] = (m[x] || 0) + 1; }));
    return Object.keys(m).map((k) => [k, m[k]]).filter((p) => p[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10);
  };
  const lista = (tytul, pary, etykieta, pusto) => {
    root.append(cyEl('h3', null, tytul));
    if (!pary.length) { root.append(cyEl('p', 'cyRapPusto', pusto)); return; }
    const ul = cyEl('ul', 'cyRapLista');
    pary.forEach((p) => ul.append(cyEl('li', null, etykieta(p[0]) + ': ' + p[1] + ' ' + cyOdmianaDni(p[1]))));
    root.append(ul);
  };
  if (f.objawy !== false || f.wlasne !== false) lista('Częste objawy', policz((w) => w.objawy), cyEtykietaObjawu, 'Brak często powtarzających się objawów.');
  if (f.objawy !== false) lista('Częsty nastrój', policz((w) => w.nastroj), cyEtykietaObjawu, 'Brak często powtarzających się nastrojów.');
  if (f.intymne !== false) lista('Leki', policz((w) => w.leki), (x) => x, 'Brak wpisanych leków.');

  if (f.sluzTemp !== false) {
    const wiersze = cykle.map((c) => ({ c, p: cyPomiaryCyklu(c, dni) })).filter((x) => x.p.length);
    if (wiersze.length) {
      root.append(cyEl('h3', null, 'Temperatura poranna (°C)'));
      const t = document.createElement('table');
      t.className = 'cyRapTemp';
      const glowa = t.createTHead().insertRow();
      ['Cykl od', 'Dzień cyklu: temperatura'].forEach((x) => glowa.append(cyEl('th', null, x)));
      const body = t.createTBody();
      wiersze.forEach((x) => {
        const r = body.insertRow();
        const ow = cyOwulacjaCyklu(x.p);
        r.insertCell().textContent = x.c.od + (ow ? ' (wykryta owulacja: dzień ' + ow + ')' : '');
        r.insertCell().textContent = x.p.map((p) => p.dzienCyklu + ': ' + p.t.toFixed(2).replace('.', ',')).join(' · ');
      });
      root.append(t);
    }
  }
  root.append(cyEl('p', 'cyRapStopka', 'Zestawienie z dziennika prowadzonego przez użytkowniczkę. Nie jest diagnozą ani zaleceniem lekarskim.'));
  return root;
}

function cyDrukuj() {
  const n = Number(el('cyRapCykle').value) === 6 ? 6 : 3;
  const cel = el('cyDoDruku');
  cel.replaceChildren(cyRaport(n));
  document.body.classList.add('drukCyklu');
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('drukCyklu');
    cel.replaceChildren();
  }, { once: true });
  window.print();
}

(function () {
  const sel = el('cyStTempCykl');
  const druk = el('cyRapDrukuj');
  if (!sel || !druk) return;
  sel.addEventListener('change', () => { cyStTempWybor = sel.value; cyRysujStaty(); });
  druk.addEventListener('click', cyDrukuj);
})();
