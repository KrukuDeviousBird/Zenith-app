// ===== FINANSE =====
// Zarobki za miesiąc, plan w kategoriach i celach, wydatki, cele z ratą albo prognozą, statystyki.
// Tabele fi_* (sql/finanse/finanse.sql), widzi je tylko właściciel. Prefiks fi.
// Kwoty w pamięci są w groszach (liczby całkowite), do bazy idą jako złote z dwoma miejscami.

const FI_ZAKLADKI = { fiMiesiac: 'fiWczytajMiesiac', fiCele: 'fiWczytajCele', fiStaty: 'fiWczytajStaty' };
// kolory kategorii i celów (spoza palety motywu, ustawiane z JS jak CZ_KOLORY)
const FI_KOLORY = ['#60A5FA', '#34D399', '#F59E0B', '#F472B6', '#A78BFA', '#22D3EE', '#FB7185', '#FACC15', '#4ADE80', '#F97316'];
const FI_MAX_GR = 1000000000;   // 10 000 000 zł

let fiBrakTabeli = false;

function fiEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function fiBtn(tekst, klasa, klik) {
  const b = fiEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (klik) b.addEventListener('click', klik);
  return b;
}

// podstrony Finansów (wywołuje menu.js przez PRZELACZNIKI)
function pokazFi(id) {
  if (!FI_ZAKLADKI[id]) id = 'fiMiesiac';
  Object.keys(FI_ZAKLADKI).forEach((x) => { const e = el(x); if (e) e.hidden = (x !== id); });
  const f = window[FI_ZAKLADKI[id]];
  if (typeof f === 'function') f();
}

function fiJestBrakTabeli(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || ''));
}

// pokazuje (albo chowa, gdy error = null) komunikat nad podstronami; zwraca true, gdy brak tabel
function fiBlad(error, opis) {
  const p = el('fiBlad');
  if (!error) { fiBrakTabeli = false; if (p) { p.hidden = true; p.textContent = ''; } return false; }
  fiBrakTabeli = fiJestBrakTabeli(error);
  if (p) {
    p.textContent = fiBrakTabeli
      ? 'Finanse nie mają jeszcze tabel w bazie. Uruchom plik sql/finanse/finanse.sql w Supabase (SQL Editor → New query → wklej → Run).'
      : (opis || 'Nie udało się wczytać danych') + ': ' + (error.message || error);
    p.hidden = false;
  }
  return fiBrakTabeli;
}

// ===== rachunki: kwoty w groszach =====
const FI_MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const FI_MIESIACE_D = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

// tekst wpisany przez użytkownika → grosze albo null (przecinek lub kropka, maks. 2 miejsca, 0,01–10 000 000 zł)
function fiKwota(tekst) {
  if (tekst === null || tekst === undefined) return null;
  const s = String(tekst).replace(/[\s\u00a0]/g, '');
  const m = s.match(/^(\d+)(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const gr = Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0'));
  return gr >= 1 && gr <= FI_MAX_GR ? gr : null;
}

// grosze → '1 234,50 zł' (twarda spacja między tysiącami)
function fiZl(grosze) {
  const g = Math.round(Number(grosze) || 0);
  const abs = Math.abs(g);
  const zl = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return (g < 0 ? '−' : '') + zl + ',' + String(abs % 100).padStart(2, '0') + ' zł';
}

function fiDoBazy(grosze) { return Math.round(grosze) / 100; }
function fiZBazy(liczba) { return Math.round(Number(liczba) * 100); }

// ===== daty (lokalnie) =====
function fiTekstDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fiDzis() { return fiTekstDaty(new Date()); }
function fiMiesiacZ(data) { return String(data).slice(0, 7) + '-01'; }
function fiDodajMiesiace(miesiac, n) {
  const r = Number(miesiac.slice(0, 4)), m = Number(miesiac.slice(5, 7)) - 1 + n;
  const rok = r + Math.floor(m / 12), mies = ((m % 12) + 12) % 12;
  return rok + '-' + String(mies + 1).padStart(2, '0') + '-01';
}
function fiOstatniDzien(miesiac) {
  const d = new Date(Number(miesiac.slice(0, 4)), Number(miesiac.slice(5, 7)), 0);
  return fiTekstDaty(d);
}
function fiRoznicaMiesiecy(a, b) {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}
function fiNazwaMiesiaca(miesiac) {
  const n = FI_MIESIACE[Number(miesiac.slice(5, 7)) - 1];
  return n.charAt(0).toUpperCase() + n.slice(1) + ' ' + miesiac.slice(0, 4);
}
function fiKrotkiMiesiac(miesiac) { return FI_MIESIACE[Number(miesiac.slice(5, 7)) - 1] + ' ' + miesiac.slice(0, 4); }
function fiDoMiesiaca(miesiac) { return 'do ' + FI_MIESIACE_D[Number(miesiac.slice(5, 7)) - 1] + ' ' + miesiac.slice(0, 4); }

// ===== sumy i pozycje miesiąca =====
const fiSuma = (lista) => lista.reduce((s, x) => s + (Number(x.kwota) || 0), 0);

function fiSumy({ zarobki, wydatki }) {
  const zarobek = fiSuma(zarobki || []), wydane = fiSuma(wydatki || []);
  return { zarobek, wydane, zostaje: zarobek - wydane };
}

function fiKlucz(p) { return p.rodzaj === 'bez' ? 'bez' : (p.rodzaj === 'cel' ? 'c:' : 'k:') + p.id; }

function fiStanPozycji(plan, wydane) {
  if (!plan) return wydane > 0 ? 'bezPlanu' : 'ok';
  if (wydane > plan) return 'ponad';
  return wydane * 100 >= plan * 80 ? 'blisko' : 'ok';
}

// pozycje planu: kategorie (wg kolejnosc), aktywne cele (osiągnięty tylko gdy ma w tym miesiącu wpłatę albo plan), na końcu „Bez kategorii”
function fiPozycje({ kategorie, cele, plan, wydatki }) {
  const wyd = wydatki || [], pl = plan || [];
  const poKolejnosci = (a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl');
  const pozycja = (rodzaj, o, pole) => {
    const w = pl.find((r) => String(r[pole]) === String(o.id));
    const wydane = fiSuma(wyd.filter((x) => String(x[pole]) === String(o.id)));
    const planKw = w ? Number(w.kwota) : null;
    const stan = fiStanPozycji(planKw, wydane);
    return { rodzaj, id: o.id, nazwa: o.nazwa, kolor: o.kolor, plan: planKw, wydane, stan, ponad: stan === 'ponad' ? wydane - planKw : 0, obiekt: o, maPlan: !!w };
  };
  const wynik = (kategorie || []).slice().sort(poKolejnosci).map((k) => pozycja('kategoria', k, 'kategoria_id'));
  (cele || []).slice().sort(poKolejnosci).forEach((c) => {
    const p = pozycja('cel', c, 'cel_id');
    if (!c.osiagniety || p.maPlan || p.wydane > 0) wynik.push(p);
  });
  const katIds = new Set((kategorie || []).map((k) => String(k.id)));
  const celIds = new Set((cele || []).map((c) => String(c.id)));
  const bez = wyd.filter((x) => (x.kategoria_id === null || x.kategoria_id === undefined || !katIds.has(String(x.kategoria_id)))
    && (x.cel_id === null || x.cel_id === undefined || !celIds.has(String(x.cel_id))));
  if (bez.length) {
    const wydane = fiSuma(bez);
    wynik.push({ rodzaj: 'bez', id: null, nazwa: 'Bez kategorii', kolor: '#9CA3AF', plan: null, wydane, stan: 'bezPlanu', ponad: 0, obiekt: null, maPlan: false });
  }
  return wynik;
}

// ===== cele =====
function fiZebrane(cel, wplaty, przed) {
  return fiSuma((wplaty || []).filter((w) => String(w.cel_id) === String(cel.id) && (!przed || w.dzien < przed)));
}

// miesięczna rata do terminu (zaokrąglona w górę do złotówki); null bez terminu
function fiRata(cel, wplaty, biezacy) {
  if (!cel.termin) return null;
  const brak = Number(cel.kwota) - fiZebrane(cel, wplaty, biezacy);
  if (brak <= 0) return 0;
  const n = Math.max(1, fiRoznicaMiesiecy(biezacy, fiMiesiacZ(cel.termin)) + 1);
  return Math.ceil(brak / n / 100) * 100;
}

// szacowany miesiąc zebrania całej kwoty przy średniej z ostatnich 3 miesięcy z wpłatami; null bez wpłat
function fiPrognoza(cel, wplaty, biezacy) {
  const moje = (wplaty || []).filter((w) => String(w.cel_id) === String(cel.id));
  const zebrane = fiSuma(moje);
  if (zebrane >= Number(cel.kwota)) return biezacy;
  const poMiesiacach = {};
  moje.filter((w) => fiMiesiacZ(w.dzien) <= biezacy).forEach((w) => {
    const m = fiMiesiacZ(w.dzien); poMiesiacach[m] = (poMiesiacach[m] || 0) + Number(w.kwota);
  });
  const ostatnie = Object.keys(poMiesiacach).sort().slice(-3);
  if (!ostatnie.length) return null;
  const srednia = ostatnie.reduce((s, m) => s + poMiesiacach[m], 0) / ostatnie.length;
  if (srednia <= 0) return null;
  return fiDodajMiesiace(biezacy, Math.ceil((Number(cel.kwota) - zebrane) / srednia));
}

// ===== stan miesiąca (w pamięci; zmiana widoku nie pyta bazy) =====
const FI_WIDOKI = [['lista', 'Lista z paskami', '≡'], ['kolumny', 'Dwie kolumny', '▥'], ['kafelki', 'Kafelki', '▦'], ['pierscien', 'Pierścień + lista', '◔']];

function fiOdczytajWidok() {
  const w = localStorage.getItem('zenithWidokFinansow');
  return FI_WIDOKI.some((x) => x[0] === w) ? w : 'lista';
}

const fiStan = {
  miesiac: null, kategorie: [], cele: [], zarobki: [], plan: [], wydatki: [], wplaty: [],
  widok: fiOdczytajWidok(), rozwiniete: new Set(), filtr: null, kafel: null
};
let fiWczytywany = 0;
let fiSlownikiWczytane = false;   // kategorie i cele są w fiStan (okienko wydatku otwierane też z kalendarza)

// kategorie i cele, gdy Finanse nie były jeszcze otwierane (okienko wydatku z kalendarza)
async function fiZapewnijSlowniki() {
  if (fiSlownikiWczytane) return;
  const [kat, cele] = await Promise.all([
    db.from('fi_kategorie').select('id, nazwa, kolor, kolejnosc').order('kolejnosc').order('id'),
    db.from('fi_cele').select('id, nazwa, kwota, termin, kolor, kolejnosc, osiagniety').order('kolejnosc').order('id')
  ]);
  if (kat.error || cele.error) return;
  fiStan.kategorie = kat.data || [];
  fiStan.cele = (cele.data || []).map(fiMapuj);
  fiSlownikiWczytane = true;
}

// wiersz z bazy → kwota w groszach
function fiMapuj(r) { return { ...r, kwota: fiZBazy(r.kwota) }; }

// pobiera wszystkie wiersze porcjami po 1000 (limit Supabase); zapytanie(a, b) zwraca zapytanie z .range(a, b)
async function fiPobierzWszystko(zapytanie) {
  const wynik = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await zapytanie(a, a + 999);
    if (error) throw error;
    wynik.push(...(data || []));
    if (!data || data.length < 1000) return wynik;
  }
}

function fiZapytanieWplat(a, b) {
  return db.from('fi_wydatki').select('id, dzien, kwota, cel_id, kategoria_id, opis').not('cel_id', 'is', null).order('dzien').order('id').range(a, b);
}

async function fiWczytajMiesiac() {
  if (!fiStan.miesiac) fiStan.miesiac = fiMiesiacZ(fiDzis());
  const nr = ++fiWczytywany;
  const m = fiStan.miesiac;
  if (el('fiTytul')) el('fiTytul').textContent = fiNazwaMiesiaca(m);
  let wyniki;
  try {
    wyniki = await Promise.all([
      db.from('fi_wydatki').select('id, dzien, kwota, kategoria_id, cel_id, opis').gte('dzien', m).lte('dzien', fiOstatniDzien(m)).order('dzien').order('id'),
      fiPobierzWszystko(fiZapytanieWplat).then((data) => ({ data, error: null }), (error) => ({ data: null, error })),
      db.from('fi_kategorie').select('id, nazwa, kolor, kolejnosc').order('kolejnosc').order('id'),
      db.from('fi_cele').select('id, nazwa, kwota, termin, kolor, kolejnosc, osiagniety').order('kolejnosc').order('id'),
      db.from('fi_zarobki').select('id, miesiac, kwota, opis').eq('miesiac', m).order('id'),
      db.from('fi_plan').select('id, miesiac, kategoria_id, cel_id, kwota').eq('miesiac', m)
    ]);
  } catch (e) { wyniki = [{ error: e }]; }
  if (nr !== fiWczytywany) return;   // w międzyczasie wybrano inny miesiąc
  const blad = wyniki.map((w) => w.error).find(Boolean);
  if (blad) {
    fiBlad(blad, 'Nie udało się wczytać miesiąca');
    Object.assign(fiStan, { kategorie: [], cele: [], zarobki: [], plan: [], wydatki: [], wplaty: [] });
    fiRysujMiesiac();
    return;
  }
  fiBlad(null);
  const [wyd, wpl, kat, cele, zar, plan] = wyniki.map((w) => w.data || []);
  Object.assign(fiStan, {
    wydatki: wyd.map(fiMapuj), wplaty: wpl.map(fiMapuj), kategorie: kat, cele: cele.map(fiMapuj),
    zarobki: zar.map(fiMapuj), plan: plan.map(fiMapuj)
  });
  fiSlownikiWczytane = true;
  if (!fiStan.plan.length && m >= fiMiesiacZ(fiDzis())) {
    await fiKopiujPlan(m, { auto: true });
    if (nr !== fiWczytywany) return;
  }
  fiRysujMiesiac();
}

// kopiuje plan z najbliższego wcześniejszego miesiąca z planem (maks. 12 wstecz): tylko istniejące kategorie i aktywne cele.
// auto: tylko bieżący i przyszły miesiąc i tylko, gdy miesiąc nie ma jeszcze planu. Zwraca liczbę skopiowanych wierszy.
async function fiKopiujPlan(miesiac, opcje) {
  const auto = !!(opcje && opcje.auto);
  if (auto && miesiac < fiMiesiacZ(fiDzis())) return 0;
  const ist = await db.from('fi_plan').select('id').eq('miesiac', miesiac).limit(1);
  if (ist.error || (ist.data && ist.data.length)) return 0;
  const { data, error } = await db.from('fi_plan').select('miesiac, kategoria_id, cel_id, kwota')
    .gte('miesiac', fiDodajMiesiace(miesiac, -12)).lte('miesiac', fiDodajMiesiace(miesiac, -1)).order('miesiac', { ascending: false });
  if (error || !data || !data.length) return 0;
  const zrodlo = data[0].miesiac;
  const katIds = new Set(fiStan.kategorie.map((k) => String(k.id)));
  const aktywneCele = new Set(fiStan.cele.filter((c) => !c.osiagniety).map((c) => String(c.id)));
  const wiersze = data.filter((r) => r.miesiac === zrodlo)
    .filter((r) => (r.kategoria_id !== null && katIds.has(String(r.kategoria_id))) || (r.cel_id !== null && aktywneCele.has(String(r.cel_id))))
    .map((r) => ({ miesiac, kategoria_id: r.kategoria_id, cel_id: r.cel_id, kwota: r.kwota }));
  if (!wiersze.length) return 0;
  const zapis = await db.from('fi_plan').insert(wiersze).select('id, miesiac, kategoria_id, cel_id, kwota');
  if (zapis.error) { fiBlad(zapis.error, 'Nie udało się skopiować planu'); return 0; }
  if (miesiac === fiStan.miesiac) fiStan.plan = (zapis.data || []).map(fiMapuj);
  return wiersze.length;
}

function fiZmienMiesiac(n) {
  fiStan.miesiac = fiDodajMiesiace(fiStan.miesiac || fiMiesiacZ(fiDzis()), n);
  fiStan.rozwiniete.clear(); fiStan.filtr = null; fiStan.kafel = null;
  fiWczytajMiesiac();
}

function fiNaDzis() {
  fiStan.miesiac = fiMiesiacZ(fiDzis());
  fiStan.rozwiniete.clear(); fiStan.filtr = null; fiStan.kafel = null;
  fiWczytajMiesiac();
}

// ===== rysowanie miesiąca =====
function fiPozycjeMiesiaca() {
  return fiPozycje({ kategorie: fiStan.kategorie, cele: fiStan.cele, plan: fiStan.plan, wydatki: fiStan.wydatki });
}

// klucz pozycji, do której należy wydatek ('k:1', 'c:2' albo 'bez')
function fiKluczWydatku(w) {
  if (w.kategoria_id !== null && w.kategoria_id !== undefined && fiStan.kategorie.some((k) => String(k.id) === String(w.kategoria_id))) return 'k:' + w.kategoria_id;
  if (w.cel_id !== null && w.cel_id !== undefined && fiStan.cele.some((c) => String(c.id) === String(w.cel_id))) return 'c:' + w.cel_id;
  return 'bez';
}

function fiNazwaKlucza(klucz) {
  if (klucz === 'bez') return 'Bez kategorii';
  const [r, id] = klucz.split(':');
  const o = (r === 'k' ? fiStan.kategorie : fiStan.cele).find((x) => String(x.id) === id);
  return o ? o.nazwa : 'Bez kategorii';
}

function fiDataKrotka(dzien) { return dzien.slice(8, 10) + '.' + dzien.slice(5, 7); }

function fiRysujMiesiac() {
  const m = fiStan.miesiac || fiMiesiacZ(fiDzis());
  if (el('fiTytul')) el('fiTytul').textContent = fiNazwaMiesiaca(m);
  const s = fiSumy(fiStan);
  const pole = (r) => document.querySelector('#fiPodsumowanie .fiSuma[data-rodzaj="' + r + '"]');
  [['zarobek', s.zarobek], ['wydane', s.wydane], ['zostaje', s.zostaje]].forEach(([r, v]) => {
    const p = pole(r); if (!p) return;
    p.querySelector('.fiSumaLiczba').textContent = fiZl(v);
    p.classList.toggle('fiUjemne', r === 'zostaje' && v < 0);
  });
  fiRysujZarobki();
  const kop = el('fiKopiujPlan');
  if (kop) { kop.hidden = !(m < fiMiesiacZ(fiDzis()) && !fiStan.plan.length && !fiBrakTabeli); kop.disabled = false; }
  if (typeof fiPokazPrzenies === 'function') fiPokazPrzenies();
  fiRysujWidok();
}

function fiRysujZarobki() {
  const lista = el('fiZarobkiLista');
  if (!lista) return;
  el('fiZarobki').querySelector('summary').textContent = 'Zarobki (' + fiStan.zarobki.length + ')';
  lista.replaceChildren();
  if (!fiStan.zarobki.length) { lista.append(fiEl('li', 'fiPusto', 'Brak zarobków w tym miesiącu.')); return; }
  fiStan.zarobki.forEach((z) => {
    const li = fiEl('li', 'fiZarobek');
    li.dataset.id = z.id;
    li.append(fiEl('span', 'fiZarKwota', fiZl(z.kwota)), fiEl('span', 'fiZarOpis', z.opis || ''),
      fiBtn('✎', 'fiEdytuj', () => { if (typeof fiOtworzOkno === 'function') fiOtworzOkno({ rodzaj: 'zarobek', wpis: z }); }),
      fiBtn('✕', 'btn-usun fiUsun', () => { if (typeof fiUsunWpis === 'function') fiUsunWpis('zarobek', z.id); }));
    li.querySelector('.fiEdytuj').setAttribute('aria-label', 'Edytuj zarobek');
    li.querySelector('.fiUsun').setAttribute('aria-label', 'Usuń zarobek');
    lista.append(li);
  });
}

// id wydarzenia, do którego przypięty jest wydatek (z danych kalendarza), albo null
function fiWydarzenieWydatku(idWydatku) {
  if (typeof kalWydatki === 'undefined') return null;
  const x = kalWydatki.find((k) => String(k.id) === String(idWydatku));
  return x && x.wydarzenie_id != null ? x.wydarzenie_id : null;
}

// wydarzenie z kalendarza (widoczne dla mnie) albo null
function fiWydarzenieZKalendarza(id) {
  if (id == null || typeof kalWydarzenia === 'undefined') return null;
  return kalWydarzenia.find((w) => String(w.id) === String(id)) || null;
}

// czy pole „Wydarzenie” ma sens (kalendarz wczytany i jest kolumna w bazie)
function fiWydarzeniaDostepne() {
  return typeof kalWydatki !== 'undefined' && typeof kalBrakWydatkow !== 'undefined' && !kalBrakWydatkow;
}

// lista „Wydarzenie” w okienku: brak + wydarzenia z danego dnia (+ wybrane z innego dnia albo niedostępne)
function fiWypelnijWydarzenia(dzien, wybrane) {
  const sel = el('fiOkWydarzenie');
  sel.replaceChildren(new Option('— brak —', ''));
  const juz = new Set();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dzien || '') && typeof kalElementy === 'function') {
    kalElementy(dzien, dzien, { zadania: false }).filter((e) => e.typ === 'wydarzenie').forEach((e) => {
      if (juz.has(String(e.w.id))) return;
      juz.add(String(e.w.id));
      sel.append(new Option(e.w.tytul + (e.w.caly_dzien || !e.w.od ? '' : ' · ' + String(e.w.od).slice(0, 5)), String(e.w.id)));
    });
  }
  if (wybrane != null && wybrane !== '' && !juz.has(String(wybrane))) {
    const w = fiWydarzenieZKalendarza(wybrane);
    sel.append(new Option(w ? w.tytul + ' · ' + fiDataKrotka(w.data) : '(wydarzenie niedostępne)', String(wybrane)));
  }
  sel.value = wybrane == null ? '' : String(wybrane);
  if (sel.selectedIndex < 0) sel.selectedIndex = 0;
}

// wiersz wydatku (z nazwą pozycji w widoku dwóch kolumn)
function fiWydatekEl(w, zNazwa) {
  const li = fiEl('li', 'fiWydatek');
  li.dataset.id = w.id;
  li.append(fiEl('span', 'fiWydData', fiDataKrotka(w.dzien)));
  const opis = fiEl('span', 'fiWydOpis', w.opis || (zNazwa ? '' : '—'));
  if (zNazwa) opis.prepend(fiEl('span', 'fiWydKat', fiNazwaKlucza(fiKluczWydatku(w))));
  const wyd = fiWydarzenieZKalendarza(fiWydarzenieWydatku(w.id));
  if (wyd) {
    const b = fiBtn('📅 ' + wyd.tytul, 'fiWydWydarzenie', () => { if (typeof kalOtworzWydarzenie === 'function') kalOtworzWydarzenie(wyd.id, w.dzien); });
    b.setAttribute('aria-label', 'Otwórz wydarzenie ' + wyd.tytul);
    opis.append(' ', b);
  }
  li.append(opis, fiEl('span', 'fiWydKwota', fiZl(w.kwota)),
    fiBtn('✎', 'fiEdytuj', () => { if (typeof fiOtworzOkno === 'function') fiOtworzOkno({ rodzaj: 'wydatek', wpis: w }); }),
    fiBtn('✕', 'btn-usun fiUsun', () => { if (typeof fiUsunWpis === 'function') fiUsunWpis('wydatek', w.id); }));
  li.querySelector('.fiEdytuj').setAttribute('aria-label', 'Edytuj wydatek');
  li.querySelector('.fiUsun').setAttribute('aria-label', 'Usuń wydatek');
  return li;
}

function fiWydatkiKlucza(klucz) {
  return fiStan.wydatki.filter((w) => !klucz || fiKluczWydatku(w) === klucz)
    .slice().sort((a, b) => (a.dzien < b.dzien ? 1 : a.dzien > b.dzien ? -1 : b.id - a.id));
}

function fiListaWydatkow(klucz, zNazwa) {
  const ul = fiEl('ul', 'fiWydatki');
  const lista = fiWydatkiKlucza(klucz);
  if (!lista.length) ul.append(fiEl('li', 'fiPusto', 'Brak wydatków.'));
  lista.forEach((w) => ul.append(fiWydatekEl(w, zNazwa)));
  return ul;
}

function fiProcentPaska(p) {
  if (p.plan > 0) return Math.min(100, Math.round(p.wydane / p.plan * 100));
  return p.wydane > 0 ? 100 : 0;
}

// wiersz pozycji (kategoria / cel / bez kategorii); klik = zrobione przez wywołującego
function fiPozycjaEl(p) {
  const klucz = fiKlucz(p);
  const d = fiEl('div', 'fiPozycja');
  d.dataset.klucz = klucz; d.dataset.stan = p.stan;
  d.style.setProperty('--fi-kolor', p.kolor || '#9CA3AF');
  const gora = fiEl('div', 'fiPozGora');
  gora.append(fiEl('span', 'fiPozKolor'), fiEl('span', 'fiPozNazwa', p.nazwa),
    fiEl('span', 'fiPozKwoty', p.plan ? fiZl(p.wydane) + ' / ' + fiZl(p.plan) : fiZl(p.wydane)));
  const pasek = fiEl('div', 'fiPasekPoz');
  const wyp = fiEl('div', 'fiPasekWyp'); wyp.style.width = fiProcentPaska(p) + '%';
  pasek.append(wyp);
  d.append(gora, pasek);
  if (p.stan === 'ponad') d.append(fiEl('span', 'fiPozUwaga', 'ponad o ' + fiZl(p.ponad)));
  else if (p.stan === 'bezPlanu') d.append(fiEl('span', 'fiPozUwaga', 'bez planu'));
  return d;
}

// pozycja z rozwijaną listą wydatków (widok lista i pierścień)
function fiBlokPozycji(p) {
  const blok = fiEl('div', 'fiPozBlok');
  const d = fiPozycjaEl(p);
  const klucz = d.dataset.klucz;
  const otwarta = fiStan.rozwiniete.has(klucz);
  d.setAttribute('role', 'button'); d.tabIndex = 0;
  d.setAttribute('aria-expanded', otwarta ? 'true' : 'false');
  const przelacz = () => {
    if (fiStan.rozwiniete.has(klucz)) fiStan.rozwiniete.delete(klucz); else fiStan.rozwiniete.add(klucz);
    const nowy = fiBlokPozycji(p);
    blok.replaceWith(nowy);
    nowy.querySelector('.fiPozycja').focus();
  };
  d.addEventListener('click', (e) => { if (!e.target.closest('input, button, select')) przelacz(); });
  d.addEventListener('keydown', (e) => {
    if (e.target !== d) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); przelacz(); }
  });
  if (typeof fiDodajEdycjePlanu === 'function') fiDodajEdycjePlanu(d, p);
  blok.append(d);
  if (otwarta) blok.append(fiListaWydatkow(klucz));
  return blok;
}

function fiRysujListe(kontener, pozycje) {
  const lista = fiEl('div', 'fiLista');
  pozycje.forEach((p) => lista.append(fiBlokPozycji(p)));
  kontener.append(lista);
}

function fiRysujWidok() {
  const k = el('fiWidok');
  if (!k) return;
  const edycja = typeof fiEdycjaPlanu !== 'undefined' && fiEdycjaPlanu;
  k.dataset.widok = edycja ? 'lista' : fiStan.widok;
  k.classList.toggle('fiEdycja', edycja);
  k.replaceChildren();
  const pozycje = fiPozycjeMiesiaca();
  if (!pozycje.length) {
    k.append(fiEl('p', 'fiPusto', fiBrakTabeli ? '' : 'Brak kategorii. Kliknij ✎ Plan, żeby dodać pierwszą.'));
    return;
  }
  const rys = { kolumny: window.fiRysujKolumny, kafelki: window.fiRysujKafelki, pierscien: window.fiRysujPierscien }[fiStan.widok];
  if (!edycja && typeof rys === 'function') rys(k, pozycje); else fiRysujListe(k, pozycje);
}

async function fiKopiujPlanKlik() {
  const b = el('fiKopiujPlan');
  b.disabled = true;
  const n = await fiKopiujPlan(fiStan.miesiac, { auto: false });
  if (!n) { b.textContent = 'Brak planu do skopiowania'; return; }
  b.textContent = 'Skopiuj plan z poprzedniego miesiąca';
  fiRysujMiesiac();
}

// ===== podpięcie przycisków =====
(function () {
  if (!el('finanse')) return;
  el('fiPoprzedni').addEventListener('click', () => fiZmienMiesiac(-1));
  el('fiNastepny').addEventListener('click', () => fiZmienMiesiac(1));
  el('fiDzisBtn').addEventListener('click', fiNaDzis);
  el('fiKopiujPlan').addEventListener('click', fiKopiujPlanKlik);
})();

// ===== okienko wpisu: wydatek, zarobek, przeniesienie reszty =====
let fiOknoStan = { rodzaj: 'wydatek', wpis: null };

// grosze → tekst do pola ('1000,00')
function fiKwotaTekst(gr) { return Math.floor(gr / 100) + ',' + String(gr % 100).padStart(2, '0'); }

// lista „Na co”: kategorie, aktywne cele (i cel edytowanego wpisu), Bez kategorii; tylkoCele = same cele
function fiWypelnijKategorie(select, opcje) {
  const { tylkoCele, celWpisu } = opcje || {};
  select.replaceChildren();
  if (!tylkoCele) fiStan.kategorie.slice().sort((a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0))
    .forEach((k) => select.append(new Option(k.nazwa, 'k:' + k.id)));
  const cele = fiStan.cele.filter((c) => !c.osiagniety || String(c.id) === String(celWpisu));
  if (cele.length) {
    const g = document.createElement('optgroup'); g.label = 'Cele';
    cele.forEach((c) => g.append(new Option(c.nazwa, 'c:' + c.id)));
    select.append(g);
  }
  if (!tylkoCele) select.append(new Option('Bez kategorii', ''));
}

function fiOtworzOkno(opcje) {
  const { rodzaj, wpis, kategoria, kwota, dzien, wydarzenie } = opcje || {};
  fiOknoStan = { rodzaj: rodzaj || 'wydatek', wpis: wpis || null };
  const r = fiOknoStan.rodzaj;
  const tytuly = { wydatek: ['Nowy wydatek', 'Edytuj wydatek'], zarobek: ['Nowy zarobek', 'Edytuj zarobek'], przenies: ['Przenieś resztę na cel', ''] };
  el('fiOknoTytul').textContent = tytuly[r][wpis ? 1 : 0];
  el('fiOkCelWiersz').hidden = r === 'zarobek';
  el('fiOkDataWiersz').hidden = r !== 'wydatek';
  el('fiOkOpisWiersz').hidden = r === 'przenies';
  fiWypelnijKategorie(el('fiOkKategoria'), { tylkoCele: r === 'przenies', celWpisu: wpis && wpis.cel_id });
  el('fiOkKwota').value = wpis ? fiKwotaTekst(wpis.kwota) : (kwota ? fiKwotaTekst(kwota) : '');
  el('fiOkKwota').classList.remove('zly');
  el('fiOkOpis').value = (wpis && wpis.opis) || '';
  el('fiOkBlad').textContent = '';
  const m = fiStan.miesiac || fiMiesiacZ(fiDzis());
  el('fiOkData').value = wpis && wpis.dzien ? wpis.dzien : dzien || (fiMiesiacZ(fiDzis()) === m ? fiDzis() : m);
  // pole „Wydarzenie”: tylko przy wydatku i gdy kalendarz zna wydatki (jest kolumna w bazie)
  const zWydarzeniem = r === 'wydatek' && fiWydarzeniaDostepne();
  el('fiOkWydWiersz').hidden = !zWydarzeniem;
  fiOknoStan.zWydarzeniem = zWydarzeniem;
  if (zWydarzeniem) fiWypelnijWydarzenia(el('fiOkData').value, wydarzenie !== undefined ? wydarzenie : (wpis ? fiWydarzenieWydatku(wpis.id) : null));
  if (r === 'wydatek' || r === 'przenies') {
    const sel = el('fiOkKategoria');
    const klucz = wpis ? fiKluczWydatku(wpis) : kategoria;
    if (klucz !== undefined && klucz !== null) sel.value = klucz === 'bez' ? '' : klucz;
    if (sel.selectedIndex < 0) sel.selectedIndex = 0;
  }
  const okno = el('fiOkno');
  if (!okno.open) okno.showModal();
  el('fiOkKwota').focus();
}

function fiZamknijOkno() {
  const okno = el('fiOkno');
  if (okno.open) okno.close();
}

function fiOknoBlad(tekst, pole) {
  el('fiOkBlad').textContent = tekst;
  if (pole) { pole.classList.add('zly'); pole.focus(); }
  return false;
}

// zapis z okienka; true = zapisano
async function fiZapiszOkno() {
  const { rodzaj, wpis } = fiOknoStan;
  const poleK = el('fiOkKwota');
  poleK.classList.remove('zly');
  const gr = fiKwota(poleK.value);
  if (gr === null) return fiOknoBlad('Podaj kwotę od 0,01 do 10 000 000 zł (np. 12,50).', poleK);
  const opis = el('fiOkOpis').value.trim().slice(0, 100) || null;
  let tabela, dane;
  if (rodzaj === 'zarobek') {
    tabela = 'fi_zarobki';
    dane = wpis ? { kwota: fiDoBazy(gr), opis } : { miesiac: fiStan.miesiac, kwota: fiDoBazy(gr), opis };
  } else {
    const dzien = rodzaj === 'przenies' ? fiOknoStan.dzien : el('fiOkData').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dzien || '')) return fiOknoBlad('Wybierz datę wydatku.', el('fiOkData'));
    const klucz = el('fiOkKategoria').value;
    if (rodzaj === 'przenies' && !klucz) return fiOknoBlad('Wybierz cel.', el('fiOkKategoria'));
    tabela = 'fi_wydatki';
    dane = {
      dzien, kwota: fiDoBazy(gr),
      kategoria_id: klucz.startsWith('k:') ? Number(klucz.slice(2)) : null,
      cel_id: klucz.startsWith('c:') ? Number(klucz.slice(2)) : null,
      opis: rodzaj === 'przenies' ? 'Reszta z miesiąca: ' + fiKrotkiMiesiac(fiStan.miesiac) : opis
    };
    if (rodzaj === 'wydatek' && fiOknoStan.zWydarzeniem) {
      const v = el('fiOkWydarzenie').value;
      // przy dodawaniu tylko wybrane wydarzenie, przy edycji zawsze (pusty wybór = odpięcie)
      if (v || wpis) dane.wydarzenie_id = v ? Number(v) : null;
    }
  }
  const zapytanie = wpis ? db.from(tabela).update(dane).eq('id', wpis.id) : db.from(tabela).insert(dane);
  const { error } = await zapytanie;
  if (error) return fiOknoBlad(fiJestBrakTabeli(error) ? 'Brak tabel: uruchom sql/finanse/finanse.sql.' : 'Nie udało się zapisać: ' + (error.message || error));
  fiZamknijOkno();
  await fiPoZmianie();
  return true;
}

// po każdej zmianie danych: miesiąc i (gdy otwarte) cele
async function fiPoZmianie() {
  if (typeof kalPoZmianieWydatkow === 'function') await kalPoZmianieWydatkow();
  await fiWczytajMiesiac();
  if (el('fiCele') && !el('fiCele').hidden && typeof fiRysujCele === 'function') fiRysujCele();
}

async function fiUsunWpis(rodzaj, id) {
  if (!confirm(rodzaj === 'zarobek' ? 'Usunąć ten zarobek?' : 'Usunąć ten wydatek?')) return;
  const { error } = await db.from(rodzaj === 'zarobek' ? 'fi_zarobki' : 'fi_wydatki').delete().eq('id', id);
  if (error) { fiBlad(error, 'Nie udało się usunąć'); return; }
  await fiPoZmianie();
}

(function () {
  const okno = el('fiOkno');
  if (!okno) return;
  el('fiWydatekBtn').addEventListener('click', () => fiOtworzOkno({ rodzaj: 'wydatek' }));
  el('fiZarobekBtn').addEventListener('click', () => fiOtworzOkno({ rodzaj: 'zarobek' }));
  el('fiOknoZamknij').addEventListener('click', fiZamknijOkno);
  el('fiOkAnuluj').addEventListener('click', fiZamknijOkno);
  el('fiOkZapisz').addEventListener('click', fiZapiszOkno);
  okno.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); fiZapiszOkno(); }
  });
  el('fiOkKwota').addEventListener('input', () => el('fiOkKwota').classList.remove('zly'));
  // nowa data = wydarzenia z tego dnia (wybrane zostaje na liście)
  el('fiOkData').addEventListener('change', () => {
    if (fiOknoStan.zWydarzeniem) fiWypelnijWydarzenia(el('fiOkData').value, el('fiOkWydarzenie').value || null);
  });
  okno.addEventListener('click', (e) => { if (e.target === okno) fiZamknijOkno(); });
})();

// ===== ✎ Plan: kwoty planu, kategorie, kolejność =====
let fiEdycjaPlanu = false;

function fiNormalizuj(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();
}

function fiOdmiana(n, [jeden, kilka, wiele]) {
  if (n === 1) return jeden;
  const j = n % 10, d = n % 100;
  return j >= 2 && j <= 4 && (d < 12 || d > 14) ? kilka : wiele;
}

function fiPrzelaczPlan() {
  fiEdycjaPlanu = !fiEdycjaPlanu;
  const b = el('fiPlanBtn');
  b.textContent = fiEdycjaPlanu ? 'Gotowe' : '✎ Plan';
  b.setAttribute('aria-pressed', fiEdycjaPlanu ? 'true' : 'false');
  el('fiPlanDol').hidden = !fiEdycjaPlanu;
  el('fiPlanBlad').textContent = '';
  fiRysujWidok();
}

// przerysowanie z przywróceniem fokusu na to samo pole tej samej pozycji
function fiZachowajFokus(rysuj) {
  const a = document.activeElement;
  const poz = a && a.closest ? a.closest('#fiWidok .fiPozycja') : null;
  const klasa = poz && a !== poz ? [...a.classList].find((c) => c.startsWith('fi')) : null;
  const klucz = poz ? poz.dataset.klucz : null;
  rysuj();
  if (!klucz) return;
  const nowa = document.querySelector('#fiWidok .fiPozycja[data-klucz="' + klucz + '"]');
  const cel = nowa && (klasa ? nowa.querySelector('.' + klasa) : nowa);
  if (cel) cel.focus();
}

// kontrolki edycji w wierszu pozycji (wołane z fiBlokPozycji)
function fiDodajEdycjePlanu(d, p) {
  if (!fiEdycjaPlanu || p.rodzaj === 'bez') return;
  const klucz = d.dataset.klucz;
  const ed = fiEl('div', 'fiPlanEd');
  if (p.rodzaj === 'kategoria') {
    const nazwa = fiEl('input', 'fiKatNazwaPole');
    nazwa.type = 'text'; nazwa.maxLength = 30; nazwa.value = p.nazwa;
    nazwa.setAttribute('aria-label', 'Nazwa kategorii');
    nazwa.addEventListener('change', () => fiZmienKategorie(p.id, { nazwa: nazwa.value }));
    nazwa.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nazwa.blur(); } });
    const kolor = fiEl('input', 'fiKatKolor');
    kolor.type = 'color'; kolor.value = p.kolor || '#60A5FA';
    kolor.setAttribute('aria-label', 'Kolor kategorii ' + p.nazwa);
    kolor.addEventListener('change', () => fiZmienKategorie(p.id, { kolor: kolor.value }));
    ed.append(nazwa, kolor);
  }
  const pole = fiEl('input', 'fiPlanPole');
  pole.type = 'text'; pole.setAttribute('inputmode', 'decimal'); pole.autocomplete = 'off';
  pole.placeholder = 'plan, zł';
  pole.value = p.maPlan ? fiKwotaTekst(p.plan) : '';
  pole.setAttribute('aria-label', 'Plan: ' + p.nazwa);
  pole.addEventListener('change', () => fiZapiszKwotePlanu(klucz, pole));
  pole.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fiZapiszKwotePlanu(klucz, pole); } });
  pole.addEventListener('input', () => pole.classList.remove('zly'));
  ed.append(pole);
  if (p.rodzaj === 'cel') {
    const rata = fiRata(p.obiekt, fiStan.wplaty, fiStan.miesiac);
    if (rata !== null) ed.append(fiEl('span', 'fiRataPodpowiedz', 'rata: ' + fiZl(rata)));
  } else {
    const kat = fiStan.kategorie.slice().sort((a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0) || a.id - b.id);
    const i = kat.findIndex((k) => String(k.id) === String(p.id));
    const gora = fiBtn('↑', 'fiWGore', () => fiPrzesunKategorie(p.id, -1));
    const dol = fiBtn('↓', 'fiWDol', () => fiPrzesunKategorie(p.id, 1));
    gora.disabled = i <= 0; dol.disabled = i >= kat.length - 1;
    gora.setAttribute('aria-label', 'Przesuń w górę: ' + p.nazwa);
    dol.setAttribute('aria-label', 'Przesuń w dół: ' + p.nazwa);
    const usun = fiBtn('✕', 'btn-usun fiKatUsun', () => fiUsunKategorie(p.id));
    usun.setAttribute('aria-label', 'Usuń kategorię ' + p.nazwa);
    ed.append(gora, dol, usun);
  }
  d.append(ed);
}

// tekst pola planu → grosze (puste i zero = 0) albo null
function fiKwotaPlanu(tekst) {
  const s = String(tekst || '').replace(/[\s\u00a0]/g, '');
  if (s === '' || /^0+([.,]0{1,2})?$/.test(s)) return 0;
  return fiKwota(s);
}

async function fiZapiszKwotePlanu(klucz, pole) {
  const gr = fiKwotaPlanu(pole.value);
  if (gr === null) { pole.classList.add('zly'); el('fiPlanBlad').textContent = 'Podaj kwotę planu (np. 500 albo 499,99).'; return false; }
  const [r, id] = klucz.split(':');
  const polaId = r === 'k' ? 'kategoria_id' : 'cel_id';
  const wiersz = fiStan.plan.find((x) => String(x[polaId]) === id);
  if (wiersz && wiersz.kwota === gr) return true;
  const { data, error } = wiersz
    ? await db.from('fi_plan').update({ kwota: fiDoBazy(gr) }).eq('id', wiersz.id).select('id, miesiac, kategoria_id, cel_id, kwota')
    : await db.from('fi_plan').insert({ miesiac: fiStan.miesiac, kategoria_id: r === 'k' ? Number(id) : null, cel_id: r === 'c' ? Number(id) : null, kwota: fiDoBazy(gr) })
      .select('id, miesiac, kategoria_id, cel_id, kwota');
  if (error) { el('fiPlanBlad').textContent = 'Nie udało się zapisać planu: ' + (error.message || error); return false; }
  el('fiPlanBlad').textContent = '';
  const nowy = data && data[0] ? fiMapuj(data[0]) : null;
  if (wiersz) wiersz.kwota = gr; else if (nowy) fiStan.plan.push(nowy);
  fiZachowajFokus(fiRysujMiesiac);
  return true;
}

function fiSprawdzNazweKategorii(nazwa, pomijajId) {
  const n = String(nazwa || '').trim();
  if (n.length < 1 || n.length > 30) return 'Nazwa kategorii: od 1 do 30 znaków.';
  if (fiStan.kategorie.some((k) => String(k.id) !== String(pomijajId) && fiNormalizuj(k.nazwa) === fiNormalizuj(n))) return 'Taka kategoria już jest.';
  return '';
}

async function fiDodajKategorie(nazwa) {
  const blad = fiSprawdzNazweKategorii(nazwa);
  if (blad) { el('fiPlanBlad').textContent = blad; return false; }
  const kolejnosc = fiStan.kategorie.reduce((m, k) => Math.max(m, k.kolejnosc || 0), 0) + 1;
  const { error } = await db.from('fi_kategorie').insert({ nazwa: nazwa.trim(), kolor: FI_KOLORY[fiStan.kategorie.length % FI_KOLORY.length], kolejnosc });
  if (error) {
    el('fiPlanBlad').textContent = error.code === '23505' ? 'Taka kategoria już jest.' : 'Nie udało się dodać kategorii: ' + (error.message || error);
    return false;
  }
  el('fiPlanBlad').textContent = '';
  el('fiNowaKat').value = '';
  await fiWczytajMiesiac();
  el('fiNowaKat').focus();
  return true;
}

async function fiZmienKategorie(id, zmiany) {
  const dane = {};
  if (zmiany.nazwa !== undefined) {
    const blad = fiSprawdzNazweKategorii(zmiany.nazwa, id);
    if (blad) { el('fiPlanBlad').textContent = blad; fiZachowajFokus(fiRysujWidok); return false; }
    dane.nazwa = zmiany.nazwa.trim();
  }
  if (zmiany.kolor !== undefined) {
    if (!/^#[0-9A-Fa-f]{6}$/.test(zmiany.kolor)) return false;
    dane.kolor = zmiany.kolor;
  }
  const { error } = await db.from('fi_kategorie').update(dane).eq('id', id);
  if (error) { el('fiPlanBlad').textContent = error.code === '23505' ? 'Taka kategoria już jest.' : 'Nie udało się zapisać: ' + (error.message || error); return false; }
  el('fiPlanBlad').textContent = '';
  const k = fiStan.kategorie.find((x) => String(x.id) === String(id));
  if (k) Object.assign(k, dane);
  fiZachowajFokus(fiRysujMiesiac);
  return true;
}

async function fiPrzesunKategorie(id, kierunek) {
  const kat = fiStan.kategorie.slice().sort((a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0) || a.id - b.id);
  const i = kat.findIndex((k) => String(k.id) === String(id));
  const j = i + kierunek;
  if (i < 0 || j < 0 || j >= kat.length) return;
  // równe albo puste wartości: najpierw ponumeruj po kolei
  kat.forEach((k, n) => { k.kolejnosc = n + 1; });
  const a = kat[i], b = kat[j];
  [a.kolejnosc, b.kolejnosc] = [b.kolejnosc, a.kolejnosc];
  const wyniki = await Promise.all([
    db.from('fi_kategorie').update({ kolejnosc: a.kolejnosc }).eq('id', a.id),
    db.from('fi_kategorie').update({ kolejnosc: b.kolejnosc }).eq('id', b.id)
  ]);
  const blad = wyniki.map((w) => w.error).find(Boolean);
  if (blad) { el('fiPlanBlad').textContent = 'Nie udało się zmienić kolejności: ' + (blad.message || blad); await fiWczytajMiesiac(); return; }
  fiRysujMiesiac();
  const przycisk = document.querySelector('#fiWidok .fiPozycja[data-klucz="k:' + id + '"] ' + (kierunek < 0 ? '.fiWGore' : '.fiWDol'));
  if (przycisk && !przycisk.disabled) przycisk.focus();
}

async function fiUsunKategorie(id) {
  const k = fiStan.kategorie.find((x) => String(x.id) === String(id));
  if (!k) return;
  let ile = 0;
  try {
    ile = (await fiPobierzWszystko((a, b) => db.from('fi_wydatki').select('id').eq('kategoria_id', id).order('id').range(a, b))).length;
  } catch (e) { el('fiPlanBlad').textContent = 'Nie udało się sprawdzić wydatków: ' + (e.message || e); return; }
  const tekst = 'Usunąć kategorię „' + k.nazwa + '”?' + (ile ? ' ' + ile + ' ' + fiOdmiana(ile, ['wydatek', 'wydatki', 'wydatków'])
    + ' (ze wszystkich miesięcy) przejdzie do „Bez kategorii”.' : '') + ' Plan tej kategorii zniknie.';
  if (!confirm(tekst)) return;
  if (ile) {
    const z = await db.from('fi_wydatki').update({ kategoria_id: null }).eq('kategoria_id', id);
    if (z.error) { el('fiPlanBlad').textContent = 'Nie udało się przenieść wydatków: ' + (z.error.message || z.error); return; }
  }
  const { error } = await db.from('fi_kategorie').delete().eq('id', id);
  if (error) { el('fiPlanBlad').textContent = 'Nie udało się usunąć kategorii: ' + (error.message || error); return; }
  fiStan.rozwiniete.delete('k:' + id);
  await fiWczytajMiesiac();
}

(function () {
  if (!el('fiPlanBtn')) return;
  el('fiPlanBtn').addEventListener('click', fiPrzelaczPlan);
  el('fiNowaKatBtn').addEventListener('click', () => fiDodajKategorie(el('fiNowaKat').value));
  el('fiNowaKat').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fiDodajKategorie(el('fiNowaKat').value); } });
})();

// ===== widoki miesiąca i menu Widok ▾ =====
function fiUstawWidok(nazwa) {
  if (!FI_WIDOKI.some((w) => w[0] === nazwa)) nazwa = 'lista';
  fiStan.widok = nazwa;
  localStorage.setItem('zenithWidokFinansow', nazwa);
  fiZaznaczWidok();
  fiRysujWidok();
}

function fiZaznaczWidok() {
  const w = FI_WIDOKI.find((x) => x[0] === fiStan.widok) || FI_WIDOKI[0];
  if (el('fiWidokIkona')) el('fiWidokIkona').textContent = w[2];
  document.querySelectorAll('#fiWidokMenu .fiWidokOpcja').forEach((b) => {
    const tak = b.dataset.widok === fiStan.widok;
    b.classList.toggle('aktywna', tak);
    b.setAttribute('aria-checked', tak ? 'true' : 'false');
  });
}

function fiZbudujMenuWidoku() {
  const menu = el('fiWidokMenu');
  menu.replaceChildren();
  FI_WIDOKI.forEach(([nazwa, opis, znak]) => {
    const li = fiEl('li'); li.setAttribute('role', 'none');
    const b = fiBtn('', 'fiWidokOpcja', () => { fiZamknijMenuWidoku(true); fiUstawWidok(nazwa); });
    b.dataset.widok = nazwa;
    b.setAttribute('role', 'menuitemradio');
    b.append(fiEl('span', 'fiWidokZnak', znak), fiEl('span', 'fiWidokNazwa', opis), fiEl('span', 'fiWidokWybrany', '✓'));
    li.append(b); menu.append(li);
  });
  fiZaznaczWidok();
}

function fiOtworzMenuWidoku() {
  const menu = el('fiWidokMenu');
  if (!menu.children.length) fiZbudujMenuWidoku();
  fiZaznaczWidok();
  menu.hidden = false;
  el('fiWidokBtn').setAttribute('aria-expanded', 'true');
  (menu.querySelector('.fiWidokOpcja.aktywna') || menu.querySelector('.fiWidokOpcja')).focus();
}

function fiZamknijMenuWidoku(fokus) {
  const menu = el('fiWidokMenu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  el('fiWidokBtn').setAttribute('aria-expanded', 'false');
  if (fokus) el('fiWidokBtn').focus();
}

function fiKlawiszeMenu(e) {
  const opcje = [...el('fiWidokMenu').querySelectorAll('.fiWidokOpcja')];
  const i = opcje.indexOf(document.activeElement);
  const idz = (n) => { e.preventDefault(); opcje[(n + opcje.length) % opcje.length].focus(); };
  if (e.key === 'ArrowDown') idz(i + 1);
  else if (e.key === 'ArrowUp') idz(i - 1);
  else if (e.key === 'Home') idz(0);
  else if (e.key === 'End') idz(opcje.length - 1);
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fiZamknijMenuWidoku(true); }
  else if (e.key === 'Tab') fiZamknijMenuWidoku(false);
}

// widok 2: plan z lewej, wydatki miesiąca z prawej (klik pozycji filtruje)
function fiRysujKolumny(k, pozycje) {
  const uklad = fiEl('div', 'fiKolumny');
  const lewa = fiEl('div', 'fiKolPlan');
  pozycje.forEach((p) => {
    const d = fiPozycjaEl(p);
    const klucz = d.dataset.klucz;
    const tak = fiStan.filtr === klucz;
    d.setAttribute('role', 'button'); d.tabIndex = 0;
    d.setAttribute('aria-pressed', tak ? 'true' : 'false');
    d.classList.toggle('aktywna', tak);
    const wybierz = () => { fiStan.filtr = tak ? null : klucz; fiRysujWidok(); const n = document.querySelector('#fiWidok .fiKolPlan .fiPozycja[data-klucz="' + klucz + '"]'); if (n) n.focus(); };
    d.addEventListener('click', wybierz);
    d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wybierz(); } });
    lewa.append(d);
  });
  const prawa = fiEl('div', 'fiKolWydatki');
  const gora = fiEl('div', 'fiKolGora');
  gora.append(fiEl('h4', 'fiKolTytul', fiStan.filtr ? 'Wydatki: ' + fiNazwaKlucza(fiStan.filtr) : 'Wydatki miesiąca'));
  if (fiStan.filtr) gora.append(fiBtn('✕ wszystkie', 'fiKolWszystkie', () => { fiStan.filtr = null; fiRysujWidok(); }));
  prawa.append(gora, fiListaWydatkow(fiStan.filtr, true));
  uklad.append(lewa, prawa);
  k.append(uklad);
}

// widok 3: kafelki z procentem; klik otwiera wydatki i szybki wpis
function fiRysujKafelki(k, pozycje) {
  const siatka = fiEl('div', 'fiKafelki');
  pozycje.forEach((p) => {
    const klucz = fiKlucz(p);
    const otwarty = fiStan.kafel === klucz;
    const kaf = fiEl('div', 'fiKafel');
    kaf.dataset.klucz = klucz; kaf.dataset.stan = p.stan;
    kaf.style.setProperty('--fi-kolor', p.kolor || '#9CA3AF');
    kaf.setAttribute('role', 'button'); kaf.tabIndex = 0;
    kaf.setAttribute('aria-expanded', otwarty ? 'true' : 'false');
    kaf.append(fiEl('span', 'fiKafelNazwa', p.nazwa),
      fiEl('span', 'fiKafelProcent', p.plan > 0 ? Math.round(p.wydane / p.plan * 100) + '%' : 'bez planu'),
      fiEl('span', 'fiKafelKwoty', p.plan > 0 ? fiZl(p.wydane) + ' / ' + fiZl(p.plan) : fiZl(p.wydane)));
    const pasek = fiEl('div', 'fiPasekPoz'); const wyp = fiEl('div', 'fiPasekWyp'); wyp.style.width = fiProcentPaska(p) + '%';
    pasek.append(wyp); kaf.append(pasek);
    const przelacz = () => { fiStan.kafel = otwarty ? null : klucz; fiRysujWidok(); const n = document.querySelector('#fiWidok .fiKafel[data-klucz="' + klucz + '"]'); if (n) n.focus(); };
    kaf.addEventListener('click', przelacz);
    kaf.addEventListener('keydown', (e) => { if (e.target === kaf && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); przelacz(); } });
    siatka.append(kaf);
    if (otwarty) {
      const sz = fiEl('div', 'fiKafelSzczegoly');
      sz.style.setProperty('--fi-kolor', p.kolor || '#9CA3AF');
      sz.append(fiEl('h4', 'fiKafelTytul', p.nazwa), fiListaWydatkow(klucz),
        fiBtn('+ Wydatek', 'fiKafelDodaj', () => fiOtworzOkno({ rodzaj: 'wydatek', kategoria: klucz === 'bez' ? '' : klucz })));
      siatka.append(sz);
    }
  });
  k.append(siatka);
}

// widok 4: pierścień udziału w wydanych + lista
function fiRysujPierscien(k, pozycje) {
  const uklad = fiEl('div', 'fiPierscienUklad');
  const s = fiSumy(fiStan);
  const zWydatkami = pozycje.filter((p) => p.wydane > 0);
  const razem = zWydatkami.reduce((a, p) => a + p.wydane, 0);
  const kolo = fiEl('div', 'fiPierscien');
  if (razem > 0) {
    let od = 0;
    const czesci = zWydatkami.map((p) => {
      const doP = od + p.wydane / razem * 100;
      const t = (p.kolor || '#9CA3AF') + ' ' + od.toFixed(2) + '% ' + doP.toFixed(2) + '%';
      od = doP; return t;
    });
    kolo.style.background = 'conic-gradient(' + czesci.join(', ') + ')';
  } else kolo.classList.add('fiPierscienPusty');
  const srodek = fiEl('div', 'fiPierscienSrodek');
  srodek.append(fiEl('span', 'fiPierscienProcent', s.zarobek > 0 ? Math.round(s.wydane / s.zarobek * 100) + '%' : '—'),
    fiEl('span', 'fiPierscienOpis', 'zarobku wydane'));
  kolo.append(srodek);
  const legenda = fiEl('ul', 'fiLegenda');
  zWydatkami.forEach((p) => {
    const li = fiEl('li', 'fiLegendaPoz');
    li.style.setProperty('--fi-kolor', p.kolor || '#9CA3AF');
    li.append(fiEl('span', 'fiLegendaKolor'), fiEl('span', 'fiLegendaNazwa', p.nazwa), fiEl('span', 'fiLegendaProcent', Math.round(p.wydane / razem * 100) + '%'));
    legenda.append(li);
  });
  if (!zWydatkami.length) legenda.append(fiEl('li', 'fiPusto', 'Brak wydatków w tym miesiącu.'));
  uklad.append(kolo, legenda);
  k.append(uklad);
  fiRysujListe(k, pozycje);
}

(function () {
  if (!el('fiWidokBtn')) return;
  fiZbudujMenuWidoku();
  el('fiWidokBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (el('fiWidokMenu').hidden) fiOtworzMenuWidoku(); else fiZamknijMenuWidoku(true);
  });
  el('fiWidokMenu').addEventListener('keydown', fiKlawiszeMenu);
  document.addEventListener('click', (e) => { if (!e.target.closest('.fiMenuBox')) fiZamknijMenuWidoku(false); });
})();

// ===== Cele =====
let fiCelEdytowany = null;   // id celu z otwartym formularzem w miejscu karty

async function fiWczytajCele() {
  await fiWczytajMiesiac();   // kategorie, cele i wszystkie wpłaty
  fiRysujCele();
}

function fiCelKarta(c, biezacy) {
  const karta = fiEl('div', 'fiCel' + (c.osiagniety ? ' fiCelZrobiony' : ''));
  karta.dataset.id = c.id;
  karta.style.setProperty('--fi-kolor', c.kolor || '#34D399');
  const zebrane = fiZebrane(c, fiStan.wplaty);
  const gora = fiEl('div', 'fiCelGora');
  gora.append(fiEl('span', 'fiCelKolor'), fiEl('span', 'fiCelNazwa', c.nazwa));
  karta.append(gora, fiEl('div', 'fiCelKwoty', fiZl(zebrane) + ' / ' + fiZl(c.kwota)));
  const pasek = fiEl('div', 'fiPasekPoz'); const wyp = fiEl('div', 'fiPasekWyp');
  wyp.style.width = Math.min(100, Math.round(zebrane / c.kwota * 100)) + '%';
  pasek.append(wyp); karta.append(pasek);
  const akcje = fiEl('div', 'fiCelAkcje');
  if (c.osiagniety) {
    karta.append(fiEl('div', 'fiCelTermin', 'Osiągnięty ' + new Date(c.osiagniety).toLocaleDateString('pl-PL')));
    akcje.append(fiBtn('Przywróć', 'fiCelPrzywroc', () => fiPrzywrocCel(c.id)));
  } else {
    if (zebrane >= c.kwota) {
      karta.append(fiEl('div', 'fiCelPropozycja', 'Zebrane! Oznaczyć jako osiągnięty?'));
    } else if (c.termin) {
      const termin = fiMiesiacZ(c.termin);
      karta.append(fiEl('div', 'fiCelTermin', fiDoMiesiaca(termin)));
      const rata = fiRata(c, fiStan.wplaty, biezacy);
      if (termin < biezacy) {
        karta.append(fiEl('div', 'fiCelRata', 'Brakuje ' + fiZl(c.kwota - zebrane) + '.'), fiEl('div', 'fiCelOstrzezenie', 'Termin minął.'));
      } else {
        karta.append(fiEl('div', 'fiCelRata', 'Odkładaj ' + fiZl(rata) + '/mies.'));
        const wTym = fiSuma(fiStan.wplaty.filter((w) => String(w.cel_id) === String(c.id) && fiMiesiacZ(w.dzien) === biezacy));
        if (rata > 0 && wTym < rata) karta.append(fiEl('div', 'fiCelOstrzezenie', 'W tym miesiącu odłożono mniej niż rata.'));
      }
    } else {
      const p = fiPrognoza(c, fiStan.wplaty, biezacy);
      karta.append(fiEl('div', 'fiCelPrognoza', p ? 'Przy obecnym tempie: ' + fiKrotkiMiesiac(p) : 'Zacznij odkładać, żeby zobaczyć prognozę.'));
    }
    akcje.append(fiBtn('+ Wpłać', 'fiWplac', () => fiOtworzOkno({ rodzaj: 'wydatek', kategoria: 'c:' + c.id })),
      fiBtn('Edytuj', 'fiCelEdytuj', () => { fiCelEdytowany = c.id; fiRysujCele(); }),
      fiBtn('Osiągnięty', 'fiCelOsiagniety', () => fiOsiagniety(c.id)));
  }
  akcje.append(fiBtn('Usuń', 'btn-usun fiCelUsun', () => fiUsunCel(c.id)));
  karta.append(akcje);
  return karta;
}

function fiRysujCele() {
  const lista = el('fiCeleLista');
  if (!lista) return;
  const biezacy = fiMiesiacZ(fiDzis());
  const sort = (a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0) || a.id - b.id;
  const aktywne = fiStan.cele.filter((c) => !c.osiagniety).sort(sort);
  const zrobione = fiStan.cele.filter((c) => c.osiagniety).sort(sort);
  lista.replaceChildren();
  aktywne.forEach((c) => lista.append(fiCelEdytowany === c.id ? fiFormularzCelu(c) : fiCelKarta(c, biezacy)));
  if (!aktywne.length) lista.append(fiEl('p', 'fiPusto', fiBrakTabeli ? '' : 'Nie masz jeszcze celów. Kliknij + Nowy cel.'));
  const det = el('fiOsiagniete');
  det.hidden = !zrobione.length;
  det.querySelector('summary').textContent = 'Osiągnięte (' + zrobione.length + ')';
  el('fiOsiagnieteLista').replaceChildren(...zrobione.map((c) => fiCelKarta(c, biezacy)));
}

// formularz nowego celu (bez cel) albo edycji (w miejscu karty)
function fiFormularzCelu(cel) {
  const f = fiEl('div', 'fiCelForm');
  if (cel) f.dataset.id = cel.id;
  const pole = (etykieta, input) => { const l = fiEl('label', 'fiPole', etykieta); l.append(input); return l; };
  const nazwa = fiEl('input', 'fiCfNazwa'); nazwa.type = 'text'; nazwa.maxLength = 40;
  const kwota = fiEl('input', 'fiCfKwota'); kwota.type = 'text'; kwota.setAttribute('inputmode', 'decimal'); kwota.autocomplete = 'off';
  const termin = fiEl('input', 'fiCfTermin'); termin.type = 'month';
  const kolor = fiEl('input', 'fiCfKolor'); kolor.type = 'color';
  nazwa.value = cel ? cel.nazwa : '';
  kwota.value = cel ? fiKwotaTekst(cel.kwota) : '';
  termin.value = cel && cel.termin ? cel.termin.slice(0, 7) : '';
  kolor.value = cel ? cel.kolor : FI_KOLORY[(fiStan.cele.length + 5) % FI_KOLORY.length];
  const blad = fiEl('p', 'fiCfBlad fiBladPola'); blad.setAttribute('aria-live', 'polite');
  const anuluj = () => { if (cel) { fiCelEdytowany = null; fiRysujCele(); } else el('fiCelNowy').replaceChildren(); };
  const zapisz = () => fiZapiszCel({ nazwa: nazwa.value, kwota: kwota.value, termin: termin.value, kolor: kolor.value }, cel ? cel.id : null, blad);
  const przyciski = fiEl('div', 'fiCfPrzyciski');
  przyciski.append(fiBtn('Anuluj', 'fiCfAnuluj', anuluj), fiBtn('Zapisz', 'fiCfZapisz', zapisz));
  f.append(fiEl('h4', 'fiCfTytul', cel ? 'Edytuj cel' : 'Nowy cel'), pole('Nazwa', nazwa), pole('Kwota (zł)', kwota),
    pole('Termin (opcjonalnie)', termin), pole('Kolor', kolor), blad, przyciski);
  f.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'color') { e.preventDefault(); zapisz(); }
    if (e.key === 'Escape') { e.preventDefault(); anuluj(); }
  });
  setTimeout(() => { if (nazwa.isConnected) nazwa.focus(); }, 0);
  return f;
}

async function fiZapiszCel(d, id, blad) {
  const nazwa = String(d.nazwa || '').trim();
  if (nazwa.length < 1 || nazwa.length > 40) { blad.textContent = 'Podaj nazwę celu (1–40 znaków).'; return false; }
  const gr = fiKwota(d.kwota);
  if (gr === null) { blad.textContent = 'Podaj kwotę celu od 0,01 do 10 000 000 zł.'; return false; }
  if (d.termin && !/^\d{4}-\d{2}$/.test(d.termin)) { blad.textContent = 'Wybierz miesiąc terminu.'; return false; }
  const dane = { nazwa, kwota: fiDoBazy(gr), termin: d.termin ? d.termin + '-01' : null, kolor: /^#[0-9A-Fa-f]{6}$/.test(d.kolor) ? d.kolor : FI_KOLORY[0] };
  if (!id) dane.kolejnosc = fiStan.cele.reduce((m, c) => Math.max(m, c.kolejnosc || 0), 0) + 1;
  const { error } = id ? await db.from('fi_cele').update(dane).eq('id', id) : await db.from('fi_cele').insert(dane);
  if (error) { blad.textContent = fiJestBrakTabeli(error) ? 'Brak tabel: uruchom sql/finanse/finanse.sql.' : 'Nie udało się zapisać celu: ' + (error.message || error); return false; }
  fiCelEdytowany = null;
  el('fiCelNowy').replaceChildren();
  await fiWczytajCele();
  return true;
}

function fiCeleBlad(error, opis) { el('fiCeleBlad').textContent = error ? opis + ': ' + (error.message || error) : ''; }

async function fiOsiagniety(id) {
  const { error } = await db.from('fi_cele').update({ osiagniety: new Date().toISOString() }).eq('id', id);
  if (error) { fiCeleBlad(error, 'Nie udało się zapisać'); return; }
  const plan = await db.from('fi_plan').delete().eq('cel_id', id).gt('miesiac', fiMiesiacZ(fiDzis()));
  fiCeleBlad(plan.error, 'Nie udało się usunąć celu z planu kolejnych miesięcy');
  await fiWczytajCele();
}

async function fiPrzywrocCel(id) {
  const { error } = await db.from('fi_cele').update({ osiagniety: null }).eq('id', id);
  fiCeleBlad(error, 'Nie udało się przywrócić');
  await fiWczytajCele();
}

async function fiUsunCel(id) {
  const c = fiStan.cele.find((x) => String(x.id) === String(id));
  if (!c) return;
  const ile = fiStan.wplaty.filter((w) => String(w.cel_id) === String(id)).length;
  const tekst = 'Usunąć cel „' + c.nazwa + '”?' + (ile ? ' ' + ile + ' ' + fiOdmiana(ile, ['wpłata', 'wpłaty', 'wpłat'])
    + ' przejdzie do „Bez kategorii” (zostanie w wydatkach).' : '');
  if (!confirm(tekst)) return;
  if (ile) {
    const z = await db.from('fi_wydatki').update({ cel_id: null }).eq('cel_id', id);
    if (z.error) { fiCeleBlad(z.error, 'Nie udało się przenieść wpłat'); return; }
  }
  const { error } = await db.from('fi_cele').delete().eq('id', id);
  fiCeleBlad(error, 'Nie udało się usunąć celu');
  await fiWczytajCele();
}

// ===== Przenieś resztę na cel =====
function fiPokazPrzenies() {
  const b = el('fiPrzeniesBtn');
  if (!b) return;
  const m = fiStan.miesiac || fiMiesiacZ(fiDzis());
  b.hidden = !(m <= fiMiesiacZ(fiDzis()) && fiSumy(fiStan).zostaje > 0 && fiStan.cele.some((c) => !c.osiagniety));
}

function fiPrzeniesReszte() {
  const zostaje = fiSumy(fiStan).zostaje;
  if (zostaje <= 0) return;
  const m = fiStan.miesiac;
  fiOtworzOkno({ rodzaj: 'przenies', kwota: zostaje });
  fiOknoStan.dzien = m === fiMiesiacZ(fiDzis()) ? fiDzis() : fiOstatniDzien(m);
}

(function () {
  if (!el('fiCele')) return;
  el('fiNowyCelBtn').addEventListener('click', () => {
    fiCelEdytowany = null;
    el('fiCelNowy').replaceChildren(fiFormularzCelu(null));
  });
  el('fiPrzeniesBtn').addEventListener('click', fiPrzeniesReszte);
})();

// ===== Statystyki =====
let fiStatZakres = '12';
let fiWykresy = [];
let fiWczytywaneStaty = 0;

// zakres miesięcy statystyk: '12' ostatnie 12 miesięcy, 'rok' ten rok, 'poprzedni' poprzedni rok
function fiZakresStat(rodzaj, dzis) {
  const m = fiMiesiacZ(dzis), rok = Number(m.slice(0, 4));
  if (rodzaj === 'rok') return { od: rok + '-01-01', do: rok + '-12-01' };
  if (rodzaj === 'poprzedni') return { od: (rok - 1) + '-01-01', do: (rok - 1) + '-12-01' };
  return { od: fiDodajMiesiace(m, -11), do: m };
}

function fiPoliczStaty({ zarobki, wydatki, kategorie }, zakres) {
  const miesiace = [];
  for (let m = zakres.od; m <= zakres.do; m = fiDodajMiesiace(m, 1)) miesiace.push({ miesiac: m, zarobek: 0, wydane: 0, naCele: 0, zostalo: 0 });
  const wg = Object.fromEntries(miesiace.map((x) => [x.miesiac, x]));
  const katMapa = Object.fromEntries((kategorie || []).map((k) => [String(k.id), k]));
  const grupy = {};
  (zarobki || []).forEach((z) => { const x = wg[fiMiesiacZ(z.miesiac)]; if (x) x.zarobek += z.kwota; });
  (wydatki || []).forEach((w) => {
    const x = wg[fiMiesiacZ(w.dzien)]; if (!x) return;
    x.wydane += w.kwota;
    if (w.cel_id !== null && w.cel_id !== undefined) x.naCele += w.kwota;
    const k = w.cel_id !== null && w.cel_id !== undefined ? { klucz: 'cele', nazwa: 'Cele', kolor: '#34D399' }
      : katMapa[String(w.kategoria_id)] ? { klucz: 'k:' + w.kategoria_id, nazwa: katMapa[String(w.kategoria_id)].nazwa, kolor: katMapa[String(w.kategoria_id)].kolor }
        : { klucz: 'bez', nazwa: 'Bez kategorii', kolor: '#9CA3AF' };
    (grupy[k.klucz] = grupy[k.klucz] || { nazwa: k.nazwa, kolor: k.kolor, wydane: 0 }).wydane += w.kwota;
  });
  miesiace.forEach((x) => { x.zostalo = x.zarobek - x.wydane; });
  const razem = miesiace.reduce((r, x) => ({ zarobek: r.zarobek + x.zarobek, wydane: r.wydane + x.wydane, naCele: r.naCele + x.naCele }), { zarobek: 0, wydane: 0, naCele: 0 });
  return {
    miesiace, razem,
    srednioNaCele: miesiace.length ? Math.round(razem.naCele / miesiace.length) : 0,
    procentNaCele: razem.zarobek > 0 ? Math.round(razem.naCele / razem.zarobek * 100) : null,
    kategorie: Object.values(grupy).sort((a, b) => b.wydane - a.wydane)
  };
}

async function fiWczytajStaty() {
  const nr = ++fiWczytywaneStaty;
  const z = fiZakresStat(fiStatZakres, fiDzis());
  document.querySelectorAll('#fiStZakres .fiStZakresBtn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.zakres === fiStatZakres ? 'true' : 'false'));
  let dane;
  try {
    const [kat, zar, wyd] = await Promise.all([
      db.from('fi_kategorie').select('id, nazwa, kolor').then((r) => { if (r.error) throw r.error; return r.data || []; }),
      fiPobierzWszystko((a, b) => db.from('fi_zarobki').select('id, miesiac, kwota').gte('miesiac', z.od).lte('miesiac', z.do).order('id').range(a, b)),
      fiPobierzWszystko((a, b) => db.from('fi_wydatki').select('id, dzien, kwota, kategoria_id, cel_id').gte('dzien', z.od).lte('dzien', fiOstatniDzien(z.do)).order('id').range(a, b))
    ]);
    dane = { kategorie: kat, zarobki: zar.map(fiMapuj), wydatki: wyd.map(fiMapuj) };
  } catch (e) {
    if (nr !== fiWczytywaneStaty) return;
    fiBlad(e, 'Nie udało się wczytać statystyk');
    dane = { kategorie: [], zarobki: [], wydatki: [] };
  }
  if (nr !== fiWczytywaneStaty) return;
  if (!fiBrakTabeli) fiBlad(null);
  fiRysujStaty(fiPoliczStaty(dane, z));
}

function fiNazwaWykresu(m) { return FI_MIESIACE[Number(m.slice(5, 7)) - 1].slice(0, 3) + ' ' + m.slice(2, 4); }

function fiRysujStaty(st) {
  const kafle = el('fiStKafle');
  if (!kafle) return;
  const kafel = (liczba, opis) => { const d = fiEl('div', 'fiStKafel'); d.append(fiEl('span', 'fiStKafelLiczba', liczba), fiEl('span', 'fiStKafelOpis', opis)); return d; };
  kafle.replaceChildren(
    kafel(fiZl(st.razem.zarobek), 'Zarobki razem'),
    kafel(fiZl(st.razem.wydane), 'Wydatki razem'),
    kafel(fiZl(st.razem.naCele), 'Odłożone na cele'),
    kafel(fiZl(st.srednioNaCele), 'Średnio odkładane miesięcznie' + (st.procentNaCele === null ? '' : ' (' + st.procentNaCele + '% zarobków)')));
  fiWykresy.forEach((w) => { try { w.destroy(); } catch (e) { /* już zniszczony */ } });
  fiWykresy = [];
  if (typeof Chart === 'function') {
    fiWykresy.push(new Chart(el('fiStSlupki'), {
      type: 'bar',
      data: {
        labels: st.miesiace.map((x) => fiNazwaWykresu(x.miesiac)),
        datasets: [{ label: 'Zarobki', data: st.miesiace.map((x) => x.zarobek / 100), backgroundColor: '#A7A7E1' },
          { label: 'Wydatki', data: st.miesiace.map((x) => x.wydane / 100), backgroundColor: '#7272B0' }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => c.dataset.label + ': ' + fiZl(Math.round(c.raw * 100)) } } } }
    }));
    fiWykresy.push(new Chart(el('fiStKategorie'), {
      type: 'doughnut',
      data: { labels: st.kategorie.map((k) => k.nazwa), datasets: [{ data: st.kategorie.map((k) => k.wydane / 100), backgroundColor: st.kategorie.map((k) => k.kolor) }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => c.label + ': ' + fiZl(Math.round(c.raw * 100)) } } } }
    }));
  }
  const t = el('fiStTabela');
  t.replaceChildren();
  const wiersz = (tag, komorki) => { const tr = fiEl('tr'); komorki.forEach((x, i) => tr.append(fiEl(i === 0 && tag === 'td' ? 'th' : tag, i ? 'fiStLiczba' : '', x))); return tr; };
  const thead = fiEl('thead'); thead.append(wiersz('th', ['Miesiąc', 'Zarobek', 'Wydane', 'Na cele', 'Zostało']));
  const tbody = fiEl('tbody');
  st.miesiace.forEach((x) => {
    const tr = wiersz('td', [fiKrotkiMiesiac(x.miesiac), fiZl(x.zarobek), fiZl(x.wydane), fiZl(x.naCele), fiZl(x.zostalo)]);
    tr.querySelector('th').setAttribute('scope', 'row');
    if (x.zostalo < 0) tr.classList.add('fiUjemne');
    tbody.append(tr);
  });
  const tfoot = fiEl('tfoot');
  tfoot.append(wiersz('td', ['Razem', fiZl(st.razem.zarobek), fiZl(st.razem.wydane), fiZl(st.razem.naCele), fiZl(st.razem.zarobek - st.razem.wydane)]));
  t.append(thead, tbody, tfoot);
}

(function () {
  if (!el('fiStZakres')) return;
  el('fiStZakres').addEventListener('click', (e) => {
    const b = e.target.closest('.fiStZakresBtn');
    if (!b) return;
    fiStatZakres = b.dataset.zakres;
    fiWczytajStaty();
  });
})();
