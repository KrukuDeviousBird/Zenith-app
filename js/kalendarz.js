// Kalendarz: wydarzenia (z powtarzaniem, kolorem/kategorią, miejscem i przypomnieniem), wspólne wydarzenia
// z uprawnieniami (edycja, zapraszanie; usunięcie zatwierdza właściciel) i terminy zadań.
// Cztery widoki (przycisk Widok ▾): miesiąc (domyślny), tydzień z godzinami, lista, miesiąc + lista.
// Baza: sql/kalendarz/kalendarz.sql (tabele wydarzenia i wydarzenia_osoby, RLS i wyzwalacze pilnują uprawnień).
// Wczytywany przy starcie (app.js), bo przypomnienia działają w każdej sekcji, i przy każdym wejściu do sekcji.
// Powtórzenia liczy przeglądarka: w bazie jest jeden wiersz na serię, zmiana dotyczy całej serii.

const KAL_WIDOKI = ['miesiac', 'tydzien', 'lista', 'obok'];
const KAL_WIDOK_ZNAK = { miesiac: '▦', tydzien: '▥', lista: '☰', obok: '◧' };
const KAL_WIDOK_KLUCZ = 'zenithWidokKalendarza';
const KAL_ZADANIA_KLUCZ = 'zenithKalendarzZadania';
const KAL_PRZYPOMNIANE_KLUCZ = 'zenithKalPrzypomniane';
const KAL_KOLORY = ['#A7A7E1', '#60A5FA', '#2DD4BF', '#45FD3E', '#F59E0B', '#F87171', '#F472B6', '#9CA3AF'];
const KAL_DNI = ['pn', 'wt', 'śr', 'cz', 'pt', 'so', 'nd'];
const KAL_GODZINA_PX = 44;           // wysokość godziny w widoku tygodnia
const KAL_CHIPOW = 3;                // wydarzeń w kratce miesiąca (reszta jako „+N”)
const KAL_POWTARZANIE = { brak: '', dzien: 'co dzień', tydzien: 'co tydzień', miesiac: 'co miesiąc', rok: 'co rok' };
const KAL_CO_MS = 30000;             // sprawdzanie przypomnień
const KAL_ODSWIEZ_MS = 5 * 60000;    // odświeżanie danych w tle (zmiany innych osób)

let kalWidok = 'miesiac';
try { if (KAL_WIDOKI.includes(localStorage.getItem(KAL_WIDOK_KLUCZ))) kalWidok = localStorage.getItem(KAL_WIDOK_KLUCZ); } catch (e) { /* domyślny */ }
let kalPokazZadania = true;
try { kalPokazZadania = localStorage.getItem(KAL_ZADANIA_KLUCZ) !== '0'; } catch (e) { /* domyślnie tak */ }

let kalData = null;                  // wybrany dzień (YYYY-MM-DD), ustawiany przy starcie
let kalWydarzenia = [];              // wiersze tabeli wydarzenia (moje i te, do których mnie dodano)
let kalOsoby = [];                   // wiersze wydarzenia_osoby
let kalZadania = [];                 // zadania z terminem
let kalZadaniaWszystkie = [];         // wszystkie widoczne zadania (do przypinania do wydarzeń)
let kalPrzypiete = [];                // wiersze wydarzenia_zadania (zadania przypięte do wydarzeń)
let kalBrakPrzypiec = false;          // brak tabeli wydarzenia_zadania (nie uruchomiono sql/kalendarz/kalendarz_zadania.sql)
let kalWydatki = [];                  // moje wydatki z Finansów przypięte do wydarzeń (kwota w groszach)
let kalBrakWydatkow = false;          // brak kolumny fi_wydatki.wydarzenie_id (nie uruchomiono sql/finanse/finanse_kalendarz.sql)
let kalNazwy = {};                   // user_id -> nazwa
let kalFiltr = null;                 // null = wszystko, '' = bez kategorii, inaczej nazwa kategorii
let kalListaDni = 60;                // zasięg widoku listy
let kalOtwarte = null;               // { id, data } wydarzenia w okienku
let kalEdytowane = null;             // id edytowanego wydarzenia (null = nowe)
let kalWczytano = 0;                 // czas ostatniego wczytania
let kalBrakTabel = false;
let kalPrzewinTydzien = true;        // przy pierwszym pokazaniu tygodnia przewiń do 7:00
let kalCzasPrzypomnien = null;

// ===== pomocniki =====

function kalEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function kalBtn(tekst, klasa, akcja) {
  const b = kalEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (akcja) b.addEventListener('click', akcja);
  return b;
}

// daty lokalne YYYY-MM-DD (nie z serwera: strefa czasowa psuje dzień po północy)
function kalTekstDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const kalDzis = () => kalTekstDaty(new Date());

function kalNaDate(tekst) {
  const [r, m, d] = tekst.split('-').map(Number);
  return new Date(r, m - 1, d);
}

function kalDodajDni(tekst, n) {
  const d = kalNaDate(tekst);
  d.setDate(d.getDate() + n);
  return kalTekstDaty(d);
}

function kalRoznicaDni(od, doDnia) {
  return Math.round((kalNaDate(doDnia) - kalNaDate(od)) / 86400000);
}

function kalPoniedzialek(tekst) {
  return kalDodajDni(tekst, -((kalNaDate(tekst).getDay() + 6) % 7));
}

const kalPierwszyMiesiaca = (tekst) => tekst.slice(0, 8) + '01';

// przesuwa o n miesięcy, dzień przycięty do długości miesiąca (31 sty + 1 = 28/29 lut)
function kalDodajMiesiace(tekst, n) {
  const [r, m, d] = tekst.split('-').map(Number);
  const ostatni = new Date(r, m - 1 + n + 1, 0).getDate();
  return kalTekstDaty(new Date(r, m - 1 + n, Math.min(d, ostatni)));
}

const kalGodzina = (t) => (t ? String(t).slice(0, 5) : '');              // '10:30:00' -> '10:30'
function kalMinuty(t) {
  if (!t) return null;
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + (m || 0);
}

const kalDlugaData = (tekst) => kalNaDate(tekst).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const kalKrotkaData = (tekst) => kalNaDate(tekst).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });
// „grudzień 2026” -> „Grudzień 2026” (tylko pierwsza litera, nie każde słowo)
const kalWielka = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const kalPoprawnyKolor = (k) => (/^#[0-9A-Fa-f]{6}$/.test(k || '') ? k : KAL_KOLORY[0]);
const kalNazwa = (id) => (id === mojeId ? (mojaNazwa || 'Ty') + ' (Ty)' : kalNazwy[id] || 'nieznany');

function kalOdmiana(n, jeden, kilka, wiele) {
  const d = n % 10;
  const s = n % 100;
  if (n === 1) return n + ' ' + jeden;
  if (d >= 2 && d <= 4 && (s < 12 || s > 14)) return n + ' ' + kilka;
  return n + ' ' + wiele;
}

async function kalPobierzWszystko(budujZapytanie) {
  const PORCJA = 1000;
  const wynik = [];
  for (let od = 0; ; od += PORCJA) {
    const { data, error } = await budujZapytanie().range(od, od + PORCJA - 1);
    if (error) return { data: null, error };
    wynik.push(...(data || []));
    if (!data || data.length < PORCJA) return { data: wynik, error: null };
  }
}

// ===== wydatki z Finansów przypięte do wydarzeń (sql/finanse/finanse_kalendarz.sql) =====

let kalOstrzezenieWydatkow = false;

// moje wydatki z wydarzenie_id; błąd (brak kolumny albo tabel Finansów) wyłącza funkcję bez psucia kalendarza
async function kalWczytajWydatki() {
  // każdy błąd (też wyjątek) wyłącza tylko wydatki, nigdy całego kalendarza
  let r;
  try {
    r = await kalPobierzWszystko(() => db.from('fi_wydatki')
      .select('id, dzien, kwota, kategoria_id, cel_id, opis, wydarzenie_id').not('wydarzenie_id', 'is', null).order('dzien').order('id'));
  } catch (e) { r = { error: { message: e && e.message ? e.message : String(e) } }; }
  if (!r || r.error) {
    r = r || { error: { message: 'brak odpowiedzi' } };
    kalBrakWydatkow = true;
    kalWydatki = [];
    if (!kalOstrzezenieWydatkow) { kalOstrzezenieWydatkow = true; console.warn('Kalendarz: wydatki przy wydarzeniach wyłączone (uruchom sql/finanse/finanse_kalendarz.sql):', r.error.message); }
    return;
  }
  kalBrakWydatkow = false;
  const naGrosze = (k) => (typeof fiZBazy === 'function' ? fiZBazy(k) : Math.round(Number(k) * 100));
  kalWydatki = (r.data || []).map((x) => ({ ...x, kwota: naGrosze(x.kwota) }));
}

// wydatki wydarzenia: jednorazowe = wszystkie, powtarzane = z dnia wystąpienia + suma całej serii
function kalWydatkiWydarzenia(w, data) {
  const wszystkie = kalWydatki.filter((x) => String(x.wydarzenie_id) === String(w.id))
    .sort((a, b) => a.dzien.localeCompare(b.dzien) || a.id - b.id);
  if (!w.powtarzanie || w.powtarzanie === 'brak') return { lista: wszystkie, seria: null };
  return {
    lista: wszystkie.filter((x) => x.dzien === data),
    seria: { suma: wszystkie.reduce((s, x) => s + x.kwota, 0), ile: wszystkie.length }
  };
}

function kalSumaWydatkow(w, data) {
  return kalWydatkiWydarzenia(w, data).lista.reduce((s, x) => s + x.kwota, 0);
}

const KAL_WYD_WYNIKOW = 20;           // maks. wyników przy przypinaniu wydatku
const KAL_WYD_DNI = 30;               // kandydaci do przypięcia: ± tyle dni od dnia wystąpienia
let kalWydDoPrzypiecia = [];          // moje nieprzypięte wydatki z okolic dnia (pobierane przy otwarciu formularza)
const kalZl = (gr) => (typeof fiZl === 'function' ? fiZl(gr) : (gr / 100).toFixed(2).replace('.', ',') + ' zł');
const kalNazwaWydatku = (x) => (typeof fiNazwaKlucza === 'function' ? fiNazwaKlucza(fiKluczWydatku(x)) : '');

// sekcja „Wydatki” w okienku wydarzenia (każdy widzi tylko swoje, więc prawo edycji wydarzenia nie jest potrzebne)
function kalRysujWydatkiWyd(w) {
  const box = el('kalWydatkiWyd');
  if (!box) return;
  const lista = el('kalWydLista');
  lista.replaceChildren();
  box.hidden = false;
  if (kalBrakWydatkow) {
    el('kalWydSuma').textContent = '';
    el('kalWydSeria').hidden = true;
    el('kalWydInfo').textContent = 'Wydatki przy wydarzeniach wymagają jednego pliku SQL: uruchom sql/finanse/finanse_kalendarz.sql w Supabase (SQL Editor).';
    el('kalWydInfo').hidden = false;
    el('kalWydAkcje').hidden = true;
    kalWydZamknijFormularz();
    return;
  }
  el('kalWydInfo').hidden = true;
  el('kalWydAkcje').hidden = false;
  // nazwy kategorii z Finansów: gdy jeszcze nie wczytane, dociągnij i narysuj ponownie
  if (typeof fiZapewnijSlowniki === 'function' && !fiSlownikiWczytane) fiZapewnijSlowniki().then(() => kalOdswiezOkno());
  const data = (kalOtwarte && kalOtwarte.data) || w.data;
  const { lista: wydatki, seria } = kalWydatkiWydarzenia(w, data);
  const suma = wydatki.reduce((s, x) => s + x.kwota, 0);
  el('kalWydSuma').textContent = wydatki.length ? '· ' + kalZl(suma) : '';
  if (!wydatki.length) lista.append(kalEl('li', 'kalPusto', seria ? 'Brak wydatków tego dnia.' : 'Brak wydatków. Dodaj nowy albo przypnij istniejący.'));
  wydatki.forEach((x) => {
    const li = kalEl('li', 'kalWydatek');
    li.dataset.id = x.id;
    const ed = kalBtn('✎', 'kalWydEdytuj', () => kalWydEdytuj(x));
    ed.setAttribute('aria-label', 'Edytuj wydatek ' + (x.opis || ''));
    const od = kalBtn('✕', 'btn-usun kalWydOdepnij', () => kalWydOdepnij(x.id));
    od.setAttribute('aria-label', 'Odepnij wydatek ' + (x.opis || ''));
    od.title = 'Odepnij (wydatek zostaje w Finansach)';
    li.append(kalEl('span', 'kalWydData', x.dzien.slice(8, 10) + '.' + x.dzien.slice(5, 7)),
      kalEl('span', 'kalWydOpis', x.opis || '—'), kalEl('span', 'kalWydKat', kalNazwaWydatku(x)),
      kalEl('span', 'kalWydKwota', kalZl(x.kwota)), ed, od);
    lista.append(li);
  });
  el('kalWydSeria').hidden = !seria || !seria.ile;
  if (seria) el('kalWydSeria').textContent = 'Cała seria: ' + kalZl(seria.suma) + ' (' + seria.ile + ')';
  if (!el('kalWydPrzypnij').hidden) kalWydRysujWyniki();
}

// znaczek „💸 230,00 zł” przy wydarzeniu (suma moich wydatków tego wystąpienia)
function kalZnaczekWydatkow(gr) {
  const s = kalEl('span', 'kalWydZnaczek', '💸 ' + kalZl(gr));
  s.setAttribute('aria-label', 'wydatki: ' + kalZl(gr));
  return s;
}

// po każdej zmianie wydatków: dane, kalendarz, okienko, strona główna
async function kalPoZmianieWydatkow() {
  await kalWczytajWydatki();
  kalRysuj();
  kalOdswiezOkno();
  if (typeof glRysujKalendarz === 'function') glRysujKalendarz();
}

async function kalWydOdepnij(id) {
  const { error } = await db.from('fi_wydatki').update({ wydarzenie_id: null }).eq('id', id);
  if (error) { kalInfoOkna('Nie udało się odpiąć wydatku: ' + error.message); return; }
  await kalPoZmianieWydatkow();
  if (typeof fiRysujMiesiac === 'function' && el('finanse') && !el('finanse').hidden) fiRysujMiesiac();
}

async function kalWydPrzypnij(id) {
  if (!kalOtwarte) return;
  const { error } = await db.from('fi_wydatki').update({ wydarzenie_id: kalOtwarte.id }).eq('id', id);
  if (error) { kalInfoOkna('Nie udało się przypiąć wydatku: ' + error.message); return; }
  kalWydZamknijFormularz();
  await kalPoZmianieWydatkow();
  if (typeof fiWczytajMiesiac === 'function' && el('finanse') && !el('finanse').hidden) fiWczytajMiesiac();
  el('kalWydPrzypnijBtn').focus();
}

// okienko wydatku z Finansów nad okienkiem wydarzenia
async function kalWydNowy() {
  if (!kalOtwarte || typeof fiOtworzOkno !== 'function') return;
  await fiZapewnijSlowniki();
  fiOtworzOkno({ rodzaj: 'wydatek', dzien: kalOtwarte.data, wydarzenie: kalOtwarte.id });
}

async function kalWydEdytuj(x) {
  if (typeof fiOtworzOkno !== 'function') return;
  await fiZapewnijSlowniki();
  fiOtworzOkno({ rodzaj: 'wydatek', wpis: x });
}

function kalWydZamknijFormularz() {
  const f = el('kalWydPrzypnij');
  if (!f) return;
  f.hidden = true;
  el('kalWydPrzypnijBtn').setAttribute('aria-expanded', 'false');
}

async function kalWydPokazFormularz() {
  if (!kalOtwarte) return;
  if (!el('kalWydPrzypnij').hidden) { kalWydZamknijFormularz(); return; }
  el('kalWydPrzypnij').hidden = false;
  el('kalWydPrzypnijBtn').setAttribute('aria-expanded', 'true');
  el('kalWydSzukaj').value = '';
  el('kalWydSzukaj').focus();
  el('kalWydWyniki').replaceChildren(kalEl('li', 'kalPusto', 'Wczytuję…'));
  const d = kalOtwarte.data;
  let r;
  try {
    [r] = await Promise.all([
      kalPobierzWszystko(() => db.from('fi_wydatki').select('id, dzien, kwota, kategoria_id, cel_id, opis, wydarzenie_id')
        .is('wydarzenie_id', null).gte('dzien', kalDodajDni(d, -KAL_WYD_DNI)).lte('dzien', kalDodajDni(d, KAL_WYD_DNI)).order('dzien').order('id')),
      typeof fiZapewnijSlowniki === 'function' ? fiZapewnijSlowniki() : null
    ]);
  } catch (e) { r = { error: { message: e && e.message ? e.message : String(e) } }; }
  const naGrosze = (k) => (typeof fiZBazy === 'function' ? fiZBazy(k) : Math.round(Number(k) * 100));
  kalWydDoPrzypiecia = r.error ? [] : (r.data || []).map((x) => ({ ...x, kwota: naGrosze(x.kwota) }));
  if (r.error) { el('kalWydWyniki').replaceChildren(kalEl('li', 'kalPusto', 'Nie udało się wczytać wydatków: ' + r.error.message)); return; }
  kalWydRysujWyniki();
}

// lista kandydatów: najbliżej dnia wystąpienia, filtr po opisie i kategorii (bez polskich znaków)
function kalWydRysujWyniki() {
  const ul = el('kalWydWyniki');
  ul.replaceChildren();
  if (!kalOtwarte) return;
  const norm = typeof fiNormalizuj === 'function' ? fiNormalizuj : (t) => String(t || '').toLowerCase();
  const slowa = norm(el('kalWydSzukaj').value).split(/\s+/).filter(Boolean);
  const d = kalOtwarte.data;
  const wyniki = kalWydDoPrzypiecia
    .filter((x) => x.wydarzenie_id === null || x.wydarzenie_id === undefined)
    .filter((x) => { const t = norm((x.opis || '') + ' ' + kalNazwaWydatku(x)); return slowa.every((s) => t.includes(s)); })
    .sort((a, b) => Math.abs(kalRoznicaDni(d, a.dzien)) - Math.abs(kalRoznicaDni(d, b.dzien)) || a.id - b.id);
  if (!wyniki.length) {
    ul.append(kalEl('li', 'kalPusto', kalWydDoPrzypiecia.length ? 'Nic nie pasuje.' : 'Brak wolnych wydatków z ' + KAL_WYD_DNI + ' dni przed i po. Użyj „+ Nowy wydatek”.'));
    return;
  }
  wyniki.slice(0, KAL_WYD_WYNIKOW).forEach((x, i) => {
    const li = kalEl('li', 'kalWydWynik');
    li.id = 'kalWydWynik-' + i;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.dataset.id = x.id;
    li.append(kalEl('span', 'kalWydWynikTytul', (x.opis || '—') + ' · ' + kalZl(x.kwota)),
      kalEl('span', 'kalWydWynikMeta', kalKrotkaData(x.dzien) + (kalNazwaWydatku(x) ? ' · ' + kalNazwaWydatku(x) : '')));
    li.addEventListener('mousedown', (e) => e.preventDefault());
    li.addEventListener('click', () => kalWydPrzypnij(x.id));
    ul.append(li);
  });
  if (wyniki.length > KAL_WYD_WYNIKOW) ul.append(kalEl('li', 'kalZadWiecej', 'i jeszcze ' + (wyniki.length - KAL_WYD_WYNIKOW) + '… (wpisz więcej liter)'));
}

// ↑/↓, Enter i Esc w wyszukiwarce wydatków
function kalWydKlawisze(e) {
  const opcje = [...el('kalWydWyniki').querySelectorAll('.kalWydWynik')];
  const i = opcje.findIndex((o) => o.getAttribute('aria-selected') === 'true');
  const ustaw = (n) => {
    opcje.forEach((o, j) => { o.setAttribute('aria-selected', j === n ? 'true' : 'false'); o.classList.toggle('aktywna', j === n); });
    if (opcje[n]) { el('kalWydSzukaj').setAttribute('aria-activedescendant', opcje[n].id); opcje[n].scrollIntoView({ block: 'nearest' }); }
  };
  if (e.key === 'ArrowDown' && opcje.length) { e.preventDefault(); ustaw((i + 1) % opcje.length); }
  else if (e.key === 'ArrowUp' && opcje.length) { e.preventDefault(); ustaw(i <= 0 ? opcje.length - 1 : i - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); const cel = opcje[i >= 0 ? i : 0]; if (cel) cel.click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kalWydZamknijFormularz(); el('kalWydPrzypnijBtn').focus(); }
}

// ===== uprawnienia =====

const kalJestemWlascicielem = (w) => w.user_id === mojeId;
const kalCzlonkostwo = (w) => kalOsoby.find((o) => o.wydarzenie_id === w.id && o.user_id === mojeId) || null;
const kalOsobyWydarzenia = (w) => kalOsoby.filter((o) => o.wydarzenie_id === w.id);
function kalMogeEdytowac(w) {
  const c = kalCzlonkostwo(w);
  return kalJestemWlascicielem(w) || !!(c && c.moze_edytowac);
}
function kalMogeZapraszac(w) {
  const c = kalCzlonkostwo(w);
  return kalJestemWlascicielem(w) || !!(c && c.moze_zapraszac);
}

// ===== dane =====

async function wczytajKalendarz() {
  if (!kalData) kalData = kalDzis();
  const blad = el('kalBlad');
  const [w, o, z, p] = await Promise.all([
    kalPobierzWszystko(() => db.from('wydarzenia').select('*').order('data').order('id')),
    kalPobierzWszystko(() => db.from('wydarzenia_osoby').select('wydarzenie_id, user_id, moze_edytowac, moze_zapraszac')),
    db.from('tasks').select('id, title, due_date, done, user_id'),
    kalPobierzWszystko(() => db.from('wydarzenia_zadania').select('wydarzenie_id, task_id, dodal')),
    kalWczytajWydatki(),
  ]);
  kalWczytano = Date.now();

  if (w.error) {
    kalBrakTabel = /wydarzenia|relation|schema cache|does not exist/i.test(w.error.message);
    blad.textContent = kalBrakTabel
      ? 'Brak tabel kalendarza w bazie. Uruchom plik sql/kalendarz/kalendarz.sql w Supabase (SQL Editor). Terminy zadań działają bez niego.'
      : 'Nie udało się wczytać wydarzeń: ' + w.error.message;
    blad.hidden = false;
    kalWydarzenia = [];
    kalOsoby = [];
  } else {
    kalBrakTabel = false;
    blad.hidden = true;
    kalWydarzenia = w.data;
    kalOsoby = o.error ? [] : o.data;
  }
  kalZadaniaWszystkie = z.data || [];
  kalZadania = kalZadaniaWszystkie.filter((t) => t.due_date);
  kalBrakPrzypiec = !!p.error;
  kalPrzypiete = p.error ? [] : p.data;
  if (p.error && !w.error) console.warn('Kalendarz: brak przypiętych zadań (uruchom sql/kalendarz/kalendarz_zadania.sql):', p.error.message);

  const ids = kalWydarzenia.map((x) => x.user_id).concat(kalOsoby.map((x) => x.user_id),
    kalWydarzenia.map((x) => x.usun_prosba).filter(Boolean));
  try { kalNazwy = await nazwyUzytkownikow(ids); } catch (e) { kalNazwy = {}; }

  kalRysuj();
  kalOdswiezOkno();
  kalStartPrzypomnien();
  if (typeof glRysujKalendarz === 'function') glRysujKalendarz();   // blok kalendarza na stronie głównej
}

// dni wystąpień wydarzenia w przedziale [od, doDnia] (powtarzanie liczone tutaj, nie w bazie)
function kalWystapienia(w, od, doDnia) {
  const start = w.data;
  const koniec = w.powtarzanie_do && w.powtarzanie_do < doDnia ? w.powtarzanie_do : doDnia;
  if (start > koniec) return [];
  const wynik = [];
  const dodaj = (d) => { if (d >= od && d <= koniec) wynik.push(d); };

  if (w.powtarzanie === 'dzien') {
    for (let d = start < od ? od : start; d <= koniec; d = kalDodajDni(d, 1)) wynik.push(d);
  } else if (w.powtarzanie === 'tydzien') {
    let d = start;
    if (start < od) d = kalDodajDni(start, Math.ceil(kalRoznicaDni(start, od) / 7) * 7);
    for (; d <= koniec; d = kalDodajDni(d, 7)) wynik.push(d);
  } else if (w.powtarzanie === 'miesiac' || w.powtarzanie === 'rok') {
    const [r, m, dz] = start.split('-').map(Number);
    const [or, om] = od.split('-').map(Number);
    const krok = w.powtarzanie === 'rok' ? 12 : 1;
    let i = Math.max(0, Math.floor(((or - r) * 12 + (om - m)) / krok) - 1);
    for (let n = 0; n < 2000; n++, i++) {
      const data = new Date(r, m - 1 + i * krok, dz);
      if (data.getDate() !== dz) continue;          // 31. w krótszym miesiącu, 29 lutego poza rokiem przestępnym
      const d = kalTekstDaty(data);
      if (d > koniec) break;
      dodaj(d);
    }
  } else {
    dodaj(start);
  }
  return wynik;
}

const kalKategoria = (w) => (w.kategoria || '').trim().toLowerCase();

function kalKategorie() {
  return [...new Set(kalWydarzenia.map(kalKategoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl'));
}

function kalPasujeDoFiltra(w) {
  if (kalFiltr === null) return true;
  return kalKategoria(w) === kalFiltr;
}

// wszystko, co ma się pokazać w przedziale: wystąpienia wydarzeń i terminy zadań, posortowane.
// opcje (strona główna): { zadania: true/false } = bez filtra kategorii z sekcji Kalendarz, z własnym ustawieniem zadań
function kalElementy(od, doDnia, opcje) {
  const wynik = [];
  const bezFiltra = !!opcje;
  const zadania = opcje ? !!opcje.zadania : kalPokazZadania;
  kalWydarzenia.forEach((w) => {
    if (!bezFiltra && !kalPasujeDoFiltra(w)) return;
    kalWystapienia(w, od, doDnia).forEach((data) => wynik.push({ typ: 'wydarzenie', w, data }));
  });
  if (zadania && (bezFiltra || kalFiltr === null)) {
    kalZadania.forEach((z) => { if (z.due_date >= od && z.due_date <= doDnia) wynik.push({ typ: 'zadanie', z, data: z.due_date }); });
  }
  const klucz = (e) => (e.typ === 'zadanie' ? 1 : e.w.caly_dzien ? 0 : 2);
  return wynik.sort((a, b) => a.data.localeCompare(b.data) || klucz(a) - klucz(b)
    || (a.typ === 'wydarzenie' && b.typ === 'wydarzenie' ? (kalMinuty(a.w.od) || 0) - (kalMinuty(b.w.od) || 0) : 0)
    || kalTytulElementu(a).localeCompare(kalTytulElementu(b), 'pl'));
}

const kalTytulElementu = (e) => (e.typ === 'zadanie' ? e.z.title : e.w.tytul);

function kalPoDniach(elementy) {
  const mapa = {};
  elementy.forEach((e) => { (mapa[e.data] = mapa[e.data] || []).push(e); });
  return mapa;
}

function kalOpisGodzin(w) {
  if (w.caly_dzien) return 'cały dzień';
  return kalGodzina(w.od) + (w.do ? '–' + kalGodzina(w.do) : '');
}

// ===== rysowanie =====

function kalRysuj() {
  if (!kalData) kalData = kalDzis();
  const tresc = el('kalTresc');
  tresc.dataset.widok = kalWidok;
  tresc.replaceChildren();
  kalRysujFiltry();
  if (kalWidok === 'tydzien') kalRysujTydzien(tresc);
  else if (kalWidok === 'lista') kalRysujListe(tresc);
  else if (kalWidok === 'obok') kalRysujObok(tresc);
  else kalRysujMiesiac(tresc);
}

function kalRysujFiltry() {
  const box = el('kalKategorie');
  box.replaceChildren();
  const kategorie = kalKategorie();
  if (kalFiltr !== null && kalFiltr !== '' && !kategorie.includes(kalFiltr)) kalFiltr = null;
  if (!kategorie.length) return;
  const przycisk = (tekst, wartosc) => {
    const b = kalBtn(tekst, 'kalFiltrBtn', () => { kalFiltr = wartosc; kalRysuj(); });
    b.setAttribute('aria-pressed', kalFiltr === wartosc ? 'true' : 'false');
    if (wartosc) {
      const w = kalWydarzenia.find((x) => kalKategoria(x) === wartosc);
      if (w) b.style.setProperty('--kal-kolor', kalPoprawnyKolor(w.kolor));
    }
    return b;
  };
  box.append(przycisk('Wszystko', null));
  kategorie.forEach((k) => box.append(przycisk('#' + k, k)));
  el('kalZadaniaPrzelacznik').classList.toggle('wylaczony', kalFiltr !== null);
}

// mały element wydarzenia/zadania (kratka miesiąca, pasek całodniowy)
function kalChip(e) {
  const b = kalEl('button', 'kalChip');
  b.type = 'button';
  if (e.typ === 'zadanie') {
    b.classList.add('zadanie');
    if (e.z.done) b.classList.add('zrobione');
    b.textContent = (e.z.done ? '☑ ' : '☐ ') + e.z.title;
    b.title = 'Termin zadania: ' + e.z.title;
  } else {
    b.style.setProperty('--kal-kolor', kalPoprawnyKolor(e.w.kolor));
    if (e.w.usun_prosba) b.classList.add('kalDoUsuniecia');
    if (kalOsobyWydarzenia(e.w).length || !kalJestemWlascicielem(e.w)) b.classList.add('wspolne');
    b.textContent = (e.w.caly_dzien ? '' : kalGodzina(e.w.od) + ' ') + e.w.tytul;
    b.title = e.w.tytul + ' · ' + kalOpisGodzin(e.w) + (e.w.miejsce ? ' · ' + e.w.miejsce : '')
    const licz = kalLicznikZadan(e.w);
    if (licz) {
      b.append(' ', kalZnaczekZadan(licz));
      b.title += ' · zadania: ' + licz.zrobione + '/' + licz.razem;
    }
    const wydane = kalSumaWydatkow(e.w, e.data);
    if (wydane > 0) {
      b.append(' ', kalZnaczekWydatkow(wydane));
      b.title += ' · wydatki: ' + kalZl(wydane);
    }
  }
  b.addEventListener('click', (ev) => { ev.stopPropagation(); kalOtworzElement(e); });
  return b;
}

// wiersz listy (panel dnia, widok listy, „Wkrótce”)
function kalPozycja(e, zData) {
  const b = kalEl('button', 'kalPozycja');
  b.type = 'button';
  const godz = kalEl('span', 'kalPozGodzina');
  const kolor = kalEl('span', 'kalPozKolor');
  kolor.setAttribute('aria-hidden', 'true');
  const tytul = kalEl('span', 'kalPozTytul');
  const meta = kalEl('span', 'kalPozMeta');
  if (e.typ === 'zadanie') {
    b.classList.add('zadanie');
    if (e.z.done) b.classList.add('zrobione');
    godz.textContent = zData ? kalKrotkaData(e.data) : 'termin';
    tytul.textContent = (e.z.done ? '☑ ' : '☐ ') + e.z.title;
    meta.textContent = 'zadanie' + (e.z.user_id !== mojeId ? ' · od: ' + kalNazwa(e.z.user_id) : '');
  } else {
    const w = e.w;
    b.style.setProperty('--kal-kolor', kalPoprawnyKolor(w.kolor));
    if (w.usun_prosba) b.classList.add('kalDoUsuniecia');
    godz.textContent = (zData ? kalKrotkaData(e.data) + ' · ' : '') + kalOpisGodzin(w);
    tytul.textContent = w.tytul;
    const czesci = [];
    if (w.miejsce) czesci.push('📍 ' + w.miejsce);
    if (kalKategoria(w)) czesci.push('#' + kalKategoria(w));
    const osoby = kalOsobyWydarzenia(w).length;
    if (osoby || !kalJestemWlascicielem(w)) czesci.push('👥 ' + (kalJestemWlascicielem(w) ? kalOdmiana(osoby, 'osoba', 'osoby', 'osób') : 'od: ' + kalNazwa(w.user_id)));
    const licz = kalLicznikZadan(w);
    if (licz) czesci.push('☑ ' + licz.zrobione + '/' + licz.razem);
    const wydane = kalSumaWydatkow(w, e.data);
    if (wydane > 0) czesci.push('💸 ' + kalZl(wydane));
    if (w.powtarzanie !== 'brak') czesci.push('↻ ' + KAL_POWTARZANIE[w.powtarzanie]);
    if (w.usun_prosba) czesci.push('prośba o usunięcie');
    meta.textContent = czesci.join(' · ');
  }
  b.append(godz, kolor, tytul, meta);
  b.addEventListener('click', () => kalOtworzElement(e));
  return b;
}

function kalListaElementow(elementy, pusto, zData) {
  const box = kalEl('div', 'kalLista');
  if (!elementy.length) box.append(kalEl('p', 'kalPusto', pusto));
  elementy.forEach((e) => box.append(kalPozycja(e, zData)));
  return box;
}

function kalTytulOkresu(tekst) {
  el('kalTytul').textContent = kalWielka(tekst);
}

function kalWybierzDzien(d, fokus) {
  kalData = d;
  kalRysuj();
  if (fokus) {
    const k = el('kalTresc').querySelector('[data-data="' + d + '"].wybrany');
    if (k) k.focus();
  }
}

// --- miesiąc ---
function kalRysujMiesiac(tresc) {
  const pierwszy = kalPierwszyMiesiaca(kalData);
  const start = kalPoniedzialek(pierwszy);
  const ostatni = kalDodajDni(kalDodajMiesiace(pierwszy, 1), -1);
  const tygodnie = Math.ceil((kalRoznicaDni(start, ostatni) + 1) / 7);
  const koniec = kalDodajDni(start, tygodnie * 7 - 1);
  const dni = kalPoDniach(kalElementy(start, koniec));
  const dzis = kalDzis();
  kalTytulOkresu(kalNaDate(pierwszy).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' }));

  const miesiac = kalEl('div', 'kalMiesiac');
  const naglowek = kalEl('div', 'kalDniTygodnia');
  KAL_DNI.forEach((n) => naglowek.append(kalEl('span', 'kalDzienNazwa', n)));
  const siatka = kalEl('div', 'kalSiatka');
  siatka.setAttribute('role', 'grid');
  siatka.setAttribute('aria-label', el('kalTytul').textContent);

  for (let i = 0; i < tygodnie * 7; i++) {
    const d = kalDodajDni(start, i);
    const elementy = dni[d] || [];
    const kom = kalEl('div', 'kalKomorka');
    kom.dataset.data = d;
    kom.setAttribute('role', 'gridcell');
    kom.tabIndex = d === kalData ? 0 : -1;
    if (d.slice(0, 7) !== pierwszy.slice(0, 7)) kom.classList.add('innyMiesiac');
    if (d === dzis) kom.classList.add('dzis');
    if (d === kalData) { kom.classList.add('wybrany'); kom.setAttribute('aria-selected', 'true'); }
    if (i % 7 >= 5) kom.classList.add('weekend');
    kom.setAttribute('aria-label', kalDlugaData(d) + (elementy.length ? ', ' + kalOdmiana(elementy.length, 'wpis', 'wpisy', 'wpisów') : ''));
    kom.append(kalEl('span', 'kalNumer', String(Number(d.slice(8)))));
    const chipy = kalEl('div', 'kalChipy');
    elementy.slice(0, KAL_CHIPOW).forEach((e) => chipy.append(kalChip(e)));
    if (elementy.length > KAL_CHIPOW) chipy.append(kalEl('span', 'kalWiecej', '+' + (elementy.length - KAL_CHIPOW) + ' więcej'));
    kom.append(chipy);
    kom.addEventListener('click', () => kalWybierzDzien(d, true));
    kom.addEventListener('dblclick', () => kalOtworzEdycje(null, { data: d }));
    siatka.append(kom);
  }
  siatka.addEventListener('keydown', kalKlawiszeSiatki);
  miesiac.append(naglowek, siatka);
  tresc.append(miesiac, kalPanelDnia(dni[kalData] || []));
}

// strzałki ±1 / ±7 dni, Home/End początek/koniec tygodnia, PageUp/PageDown miesiąc, Enter nowe wydarzenie
function kalKlawiszeSiatki(e) {
  const przesun = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  let d = null;
  if (przesun) d = kalDodajDni(kalData, przesun);
  else if (e.key === 'Home') d = kalPoniedzialek(kalData);
  else if (e.key === 'End') d = kalDodajDni(kalPoniedzialek(kalData), 6);
  else if (e.key === 'PageUp') d = kalDodajMiesiace(kalData, -1);
  else if (e.key === 'PageDown') d = kalDodajMiesiace(kalData, 1);
  else if (e.key === 'Enter' && e.target.classList.contains('kalKomorka')) { e.preventDefault(); kalOtworzEdycje(null, { data: kalData }); return; }
  if (!d) return;
  e.preventDefault();
  kalWybierzDzien(d, true);
}

function kalPanelDnia(elementy) {
  const panel = kalEl('div', 'kalDzienPanel');
  const gora = kalEl('div', 'kalDzienPanelGora');
  gora.append(kalEl('h4', 'kalDzienTytul', kalData === kalDzis() ? 'Dziś · ' + kalDlugaData(kalData) : kalWielka(kalDlugaData(kalData))),
    kalBtn('+ Wydarzenie tego dnia', 'kalNoweDnia', () => kalOtworzEdycje(null, { data: kalData })));
  panel.append(gora, kalListaElementow(elementy, 'Brak wydarzeń tego dnia.'));
  return panel;
}

// --- tydzień ---
function kalUkladTygodnia(elementy) {
  // wydarzenia z godziną: ułożenie w kolumnach, gdy się nakładają
  const wyd = elementy.map((e) => {
    const start = kalMinuty(e.w.od);
    const koniec = Math.min(1440, e.w.do ? kalMinuty(e.w.do) : start + 60);
    return { e, start, koniec: Math.max(koniec, start + 15) };
  }).sort((a, b) => a.start - b.start || b.koniec - a.koniec);
  let klaster = [];
  let kolumny = [];
  let koniecKlastra = -1;
  const zamknij = () => { klaster.forEach((x) => { x.kolumn = kolumny.length; }); };
  wyd.forEach((x) => {
    if (klaster.length && x.start >= koniecKlastra) { zamknij(); klaster = []; kolumny = []; }
    let i = kolumny.findIndex((k) => k <= x.start);
    if (i < 0) { i = kolumny.length; kolumny.push(0); }
    kolumny[i] = x.koniec;
    x.kolumna = i;
    klaster.push(x);
    koniecKlastra = Math.max(koniecKlastra, x.koniec);
  });
  zamknij();
  return wyd;
}

function kalRysujTydzien(tresc) {
  const start = kalPoniedzialek(kalData);
  const koniec = kalDodajDni(start, 6);
  const dni = kalPoDniach(kalElementy(start, koniec));
  const dzis = kalDzis();
  const opcje = { day: 'numeric', month: 'short' };
  kalTytulOkresu(kalNaDate(start).toLocaleDateString('pl-PL', opcje) + ' – ' + kalNaDate(koniec).toLocaleDateString('pl-PL', { ...opcje, year: 'numeric' }));

  const tydzien = kalEl('div', 'kalTydzien');
  const glowa = kalEl('div', 'kalTydzienGlowa');
  const calodniowe = kalEl('div', 'kalCalodniowe');
  glowa.append(kalEl('span', 'kalRog'));
  calodniowe.append(kalEl('span', 'kalRog', 'cały dzień'));
  const przewijanie = kalEl('div', 'kalTydzienPrzewijanie');
  const siatka = kalEl('div', 'kalTydzienSiatka');
  siatka.style.setProperty('--kal-godzina', KAL_GODZINA_PX + 'px');
  const godziny = kalEl('div', 'kalGodziny');
  for (let h = 0; h < 24; h++) godziny.append(kalEl('span', 'kalGodzinaEtykieta', String(h).padStart(2, '0') + ':00'));
  siatka.append(godziny);

  for (let i = 0; i < 7; i++) {
    const d = kalDodajDni(start, i);
    const elementy = dni[d] || [];
    const nazwa = kalBtn(KAL_DNI[i] + ' ' + Number(d.slice(8)), 'kalTDzien', () => kalWybierzDzien(d));
    nazwa.dataset.data = d;
    if (d === dzis) nazwa.classList.add('dzis');
    if (d === kalData) nazwa.classList.add('wybrany');
    nazwa.setAttribute('aria-label', kalDlugaData(d));
    glowa.append(nazwa);

    const caly = kalEl('div', 'kalCalyDzien');
    elementy.filter((e) => e.typ === 'zadanie' || e.w.caly_dzien).forEach((e) => caly.append(kalChip(e)));
    calodniowe.append(caly);

    const kol = kalEl('div', 'kalTKolumna');
    kol.dataset.data = d;
    if (d === dzis) kol.classList.add('dzis');
    kol.title = 'Kliknij, żeby dodać wydarzenie';
    kol.addEventListener('click', (ev) => {
      if (ev.target !== kol) return;
      const h = Math.min(23, Math.max(0, Math.floor(ev.offsetY / KAL_GODZINA_PX)));
      kalOtworzEdycje(null, { data: d, od: String(h).padStart(2, '0') + ':00' });
    });
    kalUkladTygodnia(elementy.filter((e) => e.typ === 'wydarzenie' && !e.w.caly_dzien)).forEach((x) => {
      const blok = kalChip(x.e);
      blok.classList.add('kalBlok');
      blok.style.top = (x.start / 60) * KAL_GODZINA_PX + 'px';
      blok.style.height = Math.max(18, ((x.koniec - x.start) / 60) * KAL_GODZINA_PX - 2) + 'px';
      blok.style.left = (x.kolumna / x.kolumn) * 100 + '%';
      blok.style.width = 'calc(' + 100 / x.kolumn + '% - 2px)';
      kol.append(blok);
    });
    if (d === dzis) {
      const teraz = new Date();
      const linia = kalEl('div', 'kalTeraz');
      linia.style.top = ((teraz.getHours() * 60 + teraz.getMinutes()) / 60) * KAL_GODZINA_PX + 'px';
      linia.setAttribute('aria-hidden', 'true');
      kol.append(linia);
    }
    siatka.append(kol);
  }
  przewijanie.append(siatka);
  tydzien.append(glowa, calodniowe, przewijanie);
  tresc.append(tydzien);
  if (kalPrzewinTydzien) {
    przewijanie.scrollTop = 7 * KAL_GODZINA_PX;
    kalPrzewinTydzien = false;
  }
}

// --- lista ---
function kalRysujListe(tresc) {
  const koniec = kalDodajDni(kalData, kalListaDni - 1);
  kalTytulOkresu('od ' + kalNaDate(kalData).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }));
  const dni = kalPoDniach(kalElementy(kalData, koniec));
  const lista = kalEl('div', 'kalAgenda');
  const daty = Object.keys(dni).sort();
  if (!daty.length) lista.append(kalEl('p', 'kalPusto', 'Brak wydarzeń w ciągu ' + kalListaDni + ' dni.'));
  const dzis = kalDzis();
  daty.forEach((d) => {
    const grupa = kalEl('div', 'kalAgendaDzien');
    if (d === dzis) grupa.classList.add('dzis');
    const n = kalRoznicaDni(dzis, d);
    const przed = n === 0 ? 'Dziś · ' : n === 1 ? 'Jutro · ' : '';
    grupa.append(kalEl('h4', 'kalAgendaData', kalWielka(przed + kalNaDate(d).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }))),
      kalListaElementow(dni[d], ''));
    lista.append(grupa);
  });
  lista.append(kalBtn('Pokaż więcej', 'kalWiecejBtn', () => { kalListaDni += 60; kalRysuj(); }));
  tresc.append(lista);
}

// --- miesiąc + lista ---
function kalRysujObok(tresc) {
  const pierwszy = kalPierwszyMiesiaca(kalData);
  const start = kalPoniedzialek(pierwszy);
  const koniec = kalDodajDni(start, 41);
  const dni = kalPoDniach(kalElementy(start, kalDodajDni(kalData, 14) > koniec ? kalDodajDni(kalData, 14) : koniec));
  const dzis = kalDzis();
  kalTytulOkresu(kalNaDate(pierwszy).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' }));

  const uklad = kalEl('div', 'kalObok');
  const mini = kalEl('div', 'kalMini');
  mini.append(kalEl('p', 'kalMiniTytul', el('kalTytul').textContent));
  const siatka = kalEl('div', 'kalMiniSiatka');
  KAL_DNI.forEach((n) => siatka.append(kalEl('span', 'kalDzienNazwa', n)));
  for (let i = 0; i < 42; i++) {
    const d = kalDodajDni(start, i);
    const b = kalBtn(String(Number(d.slice(8))), 'kalMiniDzien', () => kalWybierzDzien(d, true));
    b.dataset.data = d;
    b.tabIndex = d === kalData ? 0 : -1;
    if (d.slice(0, 7) !== pierwszy.slice(0, 7)) b.classList.add('innyMiesiac');
    if (d === dzis) b.classList.add('dzis');
    if (d === kalData) { b.classList.add('wybrany'); b.setAttribute('aria-pressed', 'true'); }
    if ((dni[d] || []).length) b.classList.add('maWpisy');
    b.setAttribute('aria-label', kalDlugaData(d) + ((dni[d] || []).length ? ', ' + kalOdmiana(dni[d].length, 'wpis', 'wpisy', 'wpisów') : ''));
    siatka.append(b);
  }
  siatka.addEventListener('keydown', kalKlawiszeSiatki);
  mini.append(siatka);

  const prawa = kalEl('div', 'kalObokPrawa');
  prawa.append(kalPanelDnia(dni[kalData] || []));
  const wkrotce = [];
  for (let i = 1; i <= 14; i++) wkrotce.push(...(dni[kalDodajDni(kalData, i)] || []));
  const w = kalEl('div', 'kalWkrotce');
  w.append(kalEl('h4', 'kalDzienTytul', 'Wkrótce (14 dni)'), kalListaElementow(wkrotce.slice(0, 8), 'Nic w najbliższych dniach.', true));
  prawa.append(w);
  uklad.append(mini, prawa);
  tresc.append(uklad);
}

// ===== nawigacja =====

function kalPrzesun(kierunek) {
  if (!kalData) kalData = kalDzis();
  if (kalWidok === 'tydzien' || kalWidok === 'lista') kalData = kalDodajDni(kalData, 7 * kierunek);
  else kalData = kalDodajMiesiace(kalData, kierunek);
  kalRysuj();
}

function kalNaDzis() {
  kalData = kalDzis();
  kalPrzewinTydzien = true;
  kalRysuj();
}

// ===== okienko: szczegóły wydarzenia =====

function kalOtworzElement(e) {
  if (e.typ === 'zadanie') {
    if (typeof pokaz === 'function') pokaz('zadania');
    if (typeof otworzZadanie === 'function') otworzZadanie(e.z.id);
    return;
  }
  kalOtworzWydarzenie(e.w.id, e.data);
}

function kalOtworzWydarzenie(id, data) {
  kalOtwarte = { id, data };
  kalEdytowane = null;
  kalZadZamknijFormularze();
  kalWydZamknijFormularz();
  el('kalOknoInfo').textContent = '';
  kalRysujOkno();
  const okno = el('kalOkno');
  if (!okno.open) okno.showModal();
}

function kalPokazTrybOkna(edycja) {
  el('kalOknoWidok').hidden = edycja;
  el('kalOknoEdycja').hidden = !edycja;
}

function kalWiersz(dl, etykieta, wartosc) {
  dl.append(kalEl('dt', null, etykieta));
  const dd = kalEl('dd');
  if (wartosc instanceof Node) dd.append(wartosc); else dd.textContent = wartosc;
  dl.append(dd);
  return dd;
}

function kalOpisPowtarzania(w) {
  if (w.powtarzanie === 'brak') return '';
  return KAL_POWTARZANIE[w.powtarzanie] + (w.powtarzanie_do ? ' do ' + kalNaDate(w.powtarzanie_do).toLocaleDateString('pl-PL') : '');
}

function kalOpisPrzypomnienia(m) {
  if (m === null || m === undefined) return '';
  if (m === 0) return 'w chwili rozpoczęcia';
  if (m % 1440 === 0) return kalOdmiana(m / 1440, 'dzień', 'dni', 'dni') + ' wcześniej';
  if (m % 60 === 0) return kalOdmiana(m / 60, 'godzinę', 'godziny', 'godzin') + ' wcześniej';
  return m + ' min wcześniej';
}

function kalRysujOkno() {
  const w = kalWydarzenia.find((x) => x.id === (kalOtwarte && kalOtwarte.id));
  if (!w) { el('kalOkno').close(); return; }
  const wlasciciel = kalJestemWlascicielem(w);
  const czl = kalCzlonkostwo(w);
  kalPokazTrybOkna(false);
  el('kalOknoTytul').textContent = w.tytul;
  el('kalOknoKolor').style.backgroundColor = kalPoprawnyKolor(w.kolor);

  // prośba o usunięcie
  const prosba = el('kalProsba');
  prosba.replaceChildren();
  prosba.hidden = !w.usun_prosba;
  if (w.usun_prosba) {
    if (wlasciciel) {
      prosba.append(kalEl('span', null, kalNazwa(w.usun_prosba) + ' prosi o usunięcie tego wydarzenia. '),
        kalBtn('Usuń wydarzenie', 'btn-usun kalZatwierdzUsuniecie', () => kalUsunWydarzenie(w)),
        kalBtn('Odrzuć prośbę', 'kalOdrzucProsbe', () => kalUstawProsbe(w, null)));
    } else if (w.usun_prosba === mojeId) {
      prosba.append(kalEl('span', null, 'Poprosiłeś o usunięcie. Czeka na zatwierdzenie przez właściciela. '),
        kalBtn('Cofnij prośbę', 'kalCofnijProsbe', () => kalUstawProsbe(w, null)));
    } else {
      prosba.append(kalEl('span', null, kalNazwa(w.usun_prosba) + ' poprosił(a) o usunięcie. Czeka na właściciela.'));
    }
  }

  // szczegóły
  const dl = el('kalSzczegoly');
  dl.replaceChildren();
  const data = kalOtwarte.data || w.data;
  kalWiersz(dl, 'Kiedy', kalDlugaData(data) + ', ' + kalOpisGodzin(w));
  if (w.powtarzanie !== 'brak') kalWiersz(dl, 'Powtarzanie', kalOpisPowtarzania(w) + ' (od ' + kalNaDate(w.data).toLocaleDateString('pl-PL') + ')');
  if (w.miejsce) {
    const m = kalEl('span');
    const mapa = kalEl('a', 'kalMapa', 'mapa ↗');
    mapa.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(w.miejsce);
    mapa.target = '_blank';
    mapa.rel = 'noopener noreferrer';
    m.append(w.miejsce + ' ', mapa);
    kalWiersz(dl, 'Miejsce', m);
  }
  if (kalKategoria(w)) kalWiersz(dl, 'Kategoria', '#' + kalKategoria(w));
  if (w.przypomnienie !== null && w.przypomnienie !== undefined) kalWiersz(dl, 'Przypomnienie', kalOpisPrzypomnienia(w.przypomnienie));
  if (w.opis) tekstZLiniami(kalWiersz(dl, 'Opis', ''), w.opis);
  kalWiersz(dl, 'Właściciel', kalNazwa(w.user_id));

  // osoby
  const lista = el('kalOsobyLista');
  lista.replaceChildren();
  const osoby = kalOsobyWydarzenia(w);
  if (!osoby.length) lista.append(kalEl('li', 'kalPusto', wlasciciel ? 'Tylko Ty. Dodaj osoby poniżej, żeby wydarzenie było wspólne.' : 'Brak innych osób.'));
  osoby.forEach((o) => lista.append(kalOsobaEl(w, o, wlasciciel)));
  const mogeZapraszac = kalMogeZapraszac(w);
  el('kalDodajOsobe').hidden = !mogeZapraszac;
  el('kalOsobaZapraszanieL').hidden = !wlasciciel;
  el('kalOsobaEdycja').disabled = !kalMogeEdytowac(w);
  if (!kalMogeEdytowac(w)) el('kalOsobaEdycja').checked = false;

  kalRysujZadaniaWyd(w);
  kalRysujWydatkiWyd(w);

  // przyciski
  const p = el('kalOknoPrzyciski');
  p.replaceChildren();
  if (kalMogeEdytowac(w)) p.append(kalBtn('Edytuj', 'kalEdytujBtn', () => kalOtworzEdycje(w)));
  if (wlasciciel) p.append(kalBtn(w.powtarzanie === 'brak' ? 'Usuń' : 'Usuń całą serię', 'btn-usun kalUsunBtn', () => kalUsunWydarzenie(w)));
  if (!wlasciciel && czl && czl.moze_edytowac && !w.usun_prosba) p.append(kalBtn('Poproś o usunięcie', 'kalProsbaBtn', () => kalUstawProsbe(w, mojeId)));
  if (!wlasciciel && czl) p.append(kalBtn('Opuść wydarzenie', 'btn-usun kalOpuscBtn', () => kalOpusc(w)));
}

function kalOsobaEl(w, o, wlasciciel) {
  const li = kalEl('li', 'kalOsoba');
  li.append(kalEl('span', 'kalOsobaNazwa', kalNazwa(o.user_id)));
  const prawa = kalEl('span', 'kalOsobaPrawa');
  if (wlasciciel) {
    const pole = (etykieta, kolumna) => {
      const l = kalEl('label', 'kalPrawo');
      const c = kalEl('input');
      c.type = 'checkbox';
      c.checked = !!o[kolumna];
      c.addEventListener('change', () => kalZmienPrawo(w, o, kolumna, c));
      l.append(c, ' ' + etykieta);
      return l;
    };
    prawa.append(pole('edycja', 'moze_edytowac'), pole('zapraszanie', 'moze_zapraszac'));
    const usun = kalBtn('✕', 'btn-usun kalUsunOsobe', () => kalUsunOsobe(w, o));
    usun.setAttribute('aria-label', 'Usuń z wydarzenia: ' + kalNazwa(o.user_id));
    li.append(prawa, usun);
  } else {
    const opis = [o.moze_edytowac ? 'edycja' : 'podgląd'];
    if (o.moze_zapraszac) opis.push('zapraszanie');
    prawa.textContent = opis.join(', ');
    li.append(prawa);
  }
  return li;
}

// po przeładowaniu danych okienko pokazuje aktualny stan (albo się zamyka, gdy wydarzenia już nie ma)
function kalOdswiezOkno() {
  const okno = el('kalOkno');
  if (!okno || !okno.open || !kalOtwarte || !el('kalOknoEdycja').hidden) return;
  kalRysujOkno();
}

function kalInfoOkna(tekst) {
  el('kalOknoInfo').textContent = tekst;
}

// ===== ZADANIA PRZYPIĘTE DO WYDARZENIA (tabela wydarzenia_zadania, sql/kalendarz/kalendarz_zadania.sql) =====
// W okienku wydarzenia checklista: odhaczanie (tylko własne zadania, jak w sekcji Zadania), tytuł otwiera
// zadanie, ✕ odpina. Przypinać może osoba, która może edytować wydarzenie: istniejące zadanie
// (wyszukiwarka) albo nowe (tytuł, termin = dzień wydarzenia). Opcjonalnie osoby z wydarzenia trafiają
// do zadania (task_members), żeby je widziały. Licznik „☑ 1/3” przy wydarzeniach w kalendarzu.

const KAL_ZAD_WYNIKOW = 20;   // pozycji w wyszukiwarce zadań do przypięcia

const kalZadanieId = (id) => kalZadaniaWszystkie.find((t) => String(t.id) === String(id)) || null;
const kalPrzypieteDo = (w) => kalPrzypiete.filter((p) => p.wydarzenie_id === w.id);

// { razem, zrobione } przypiętych zadań albo null, gdy nie ma żadnego
function kalLicznikZadan(w) {
  const przyp = kalPrzypieteDo(w);
  if (!przyp.length) return null;
  const zrobione = przyp.filter((p) => { const z = kalZadanieId(p.task_id); return z && z.done; }).length;
  return { razem: przyp.length, zrobione };
}

function kalZnaczekZadan(licz) {
  const s = kalEl('span', 'kalZadZnaczek' + (licz.zrobione === licz.razem ? ' gotowe' : ''), '☑ ' + licz.zrobione + '/' + licz.razem);
  s.setAttribute('aria-label', 'zadania: ' + licz.zrobione + ' z ' + licz.razem + ' zrobione');
  return s;
}

// najbliższe wystąpienie od dziś (seria), inaczej data wydarzenia
function kalNastepneWystapienie(w) {
  const dzis = kalDzis();
  return kalWystapienia(w, dzis, kalDodajDni(dzis, 800))[0] || w.data;
}

function kalZadInfo(tekst) {
  kalInfoOkna(tekst);
}

function kalZadZamknijFormularze() {
  ['kalZadPrzypnij', 'kalZadNowe'].forEach((id) => { if (el(id)) el(id).hidden = true; });
  ['kalZadPrzypnijBtn', 'kalZadNoweBtn'].forEach((id) => { if (el(id)) el(id).setAttribute('aria-expanded', 'false'); });
  if (el('kalZadOsobyL')) el('kalZadOsobyL').hidden = true;
}

// inne osoby wydarzenia (właściciel i dodani), bez mnie
function kalInneOsoby(w) {
  return [w.user_id, ...kalOsobyWydarzenia(w).map((o) => o.user_id)].filter((id, i, t) => id && id !== mojeId && t.indexOf(id) === i);
}

function kalRysujZadaniaWyd(w) {
  const box = el('kalZadaniaWyd');
  if (!box) return;
  const lista = el('kalZadLista');
  lista.replaceChildren();
  const mogeEdytowac = kalMogeEdytowac(w);
  const przyp = kalPrzypieteDo(w);

  if (kalBrakPrzypiec) {
    box.hidden = false;
    el('kalZadLicznik').textContent = '';
    el('kalZadPasek').hidden = true;
    lista.append(kalEl('li', 'kalPusto', 'Przypinanie zadań wymaga jednego pliku SQL: uruchom sql/kalendarz/kalendarz_zadania.sql w Supabase (SQL Editor).'));
    el('kalZadAkcje').hidden = true;
    kalZadZamknijFormularze();
    return;
  }

  const licz = kalLicznikZadan(w);
  el('kalZadLicznik').textContent = licz ? '(' + licz.zrobione + '/' + licz.razem + ')' : '';
  el('kalZadPasek').hidden = !licz;
  if (licz) { el('kalZadPasek').max = licz.razem; el('kalZadPasek').value = licz.zrobione; }
  el('kalZadPasek').setAttribute('aria-label', licz ? 'Zrobione zadania: ' + licz.zrobione + ' z ' + licz.razem : 'Brak zadań');

  if (!przyp.length) {
    lista.append(kalEl('li', 'kalPusto', mogeEdytowac ? 'Brak zadań. Przypnij istniejące albo dodaj nowe.' : 'Brak przypiętych zadań.'));
  }
  // widoczne: niezrobione od najbliższego terminu, potem zrobione; bez dostępu na końcu
  const widoczne = przyp.map((p) => ({ p, z: kalZadanieId(p.task_id) })).filter((x) => x.z);
  const ukryte = przyp.length - widoczne.length;
  widoczne.sort((a, b) => (!!a.z.done - !!b.z.done) || (a.z.due_date || '9999').localeCompare(b.z.due_date || '9999')
    || a.z.title.localeCompare(b.z.title, 'pl'));
  widoczne.forEach(({ p, z }) => {
    const li = kalEl('li', 'kalZadanie' + (z.done ? ' zrobione' : ''));
    li.dataset.id = z.id;
    const cb = kalEl('input', 'kalZadCheck');
    cb.type = 'checkbox';
    cb.checked = !!z.done;
    cb.setAttribute('aria-label', (z.done ? 'Zrobione: ' : 'Oznacz jako zrobione: ') + z.title);
    if (z.user_id !== mojeId) { cb.disabled = true; cb.title = 'Stan zmienia tylko właściciel zadania'; }
    cb.addEventListener('change', () => kalZadPrzelacz(z, cb.checked, cb));
    const tytul = kalBtn(z.title, 'kalZadTytulBtn', () => kalZadOtworz(z.id));
    tytul.title = 'Otwórz zadanie';
    li.append(cb, tytul);
    if (z.due_date) {
      const po = !z.done && z.due_date < kalDzis();
      const t = kalEl('span', 'kalZadTermin' + (po ? ' poTerminie' : ''), z.due_date === kalDzis() ? 'dziś' : kalKrotkaData(z.due_date));
      t.title = 'Termin: ' + z.due_date + (po ? ' (po terminie)' : '');
      li.append(t);
    }
    if (z.user_id !== mojeId) li.append(kalEl('span', 'kalZadAutor', 'od: ' + kalNazwa(z.user_id)));
    if (mogeEdytowac || p.dodal === mojeId) {
      const odepnij = kalBtn('✕', 'btn-usun kalZadOdepnij', () => kalZadOdepnij(w, z.id, z.title));
      odepnij.setAttribute('aria-label', 'Odepnij od wydarzenia: ' + z.title);
      odepnij.title = 'Odepnij (zadanie zostaje w sekcji Zadania)';
      li.append(odepnij);
    }
    lista.append(li);
  });
  if (ukryte) lista.append(kalEl('li', 'kalZadUkryte', '+ ' + kalOdmiana(ukryte, 'zadanie', 'zadania', 'zadań') + ' innych osób, do których nie masz dostępu'));

  el('kalZadAkcje').hidden = !mogeEdytowac;
  if (!mogeEdytowac) kalZadZamknijFormularze();
  else if (!el('kalZadPrzypnij').hidden) kalZadRysujWyniki();
  kalZadPokazOsoby(w);
}

// „Dodaj też osoby z wydarzenia do zadania”: tylko przy otwartym formularzu i gdy są inne osoby
function kalZadPokazOsoby(w) {
  const otwarty = !el('kalZadPrzypnij').hidden || !el('kalZadNowe').hidden;
  el('kalZadOsobyL').hidden = !otwarty || !kalInneOsoby(w).length;
}

function kalZadPokazFormularz(rodzaj) {
  const w = kalWydarzenia.find((x) => x.id === (kalOtwarte && kalOtwarte.id));
  if (!w) return;
  const przypnij = rodzaj === 'przypnij';
  const cel = el(przypnij ? 'kalZadPrzypnij' : 'kalZadNowe');
  const otworz = cel.hidden;
  kalZadZamknijFormularze();
  if (!otworz) return;
  cel.hidden = false;
  el(przypnij ? 'kalZadPrzypnijBtn' : 'kalZadNoweBtn').setAttribute('aria-expanded', 'true');
  if (przypnij) {
    el('kalZadSzukaj').value = '';
    kalZadRysujWyniki();
    el('kalZadSzukaj').focus();
  } else {
    el('kalZadNowyTytul').value = '';
    el('kalZadNowyTermin').value = (kalOtwarte && kalOtwarte.data) || w.data;
    el('kalZadNowyTytul').focus();
  }
  kalZadPokazOsoby(w);
}

// wyniki wyszukiwania: widoczne zadania, jeszcze nieprzypięte; niezrobione od najbliższego terminu
function kalZadRysujWyniki() {
  const w = kalWydarzenia.find((x) => x.id === (kalOtwarte && kalOtwarte.id));
  const ul = el('kalZadWyniki');
  ul.replaceChildren();
  if (!w) return;
  const przypiete = new Set(kalPrzypieteDo(w).map((p) => String(p.task_id)));
  const norm = (t) => String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '');
  const slowa = norm(el('kalZadSzukaj').value).split(/\s+/).filter(Boolean);
  const wyniki = kalZadaniaWszystkie
    .filter((z) => !przypiete.has(String(z.id)) && slowa.every((s) => norm(z.title).includes(s)))
    .sort((a, b) => (!!a.done - !!b.done) || (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.title.localeCompare(b.title, 'pl'));
  if (!wyniki.length) {
    ul.append(kalEl('li', 'kalPusto', kalZadaniaWszystkie.length ? 'Nic nie pasuje.' : 'Nie masz jeszcze zadań. Użyj „+ Nowe zadanie”.'));
    return;
  }
  wyniki.slice(0, KAL_ZAD_WYNIKOW).forEach((z, i) => {
    const li = kalEl('li', 'kalZadWynik' + (z.done ? ' zrobione' : ''));
    li.id = 'kalZadWynik-' + i;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.dataset.id = z.id;
    li.append(kalEl('span', 'kalZadWynikTytul', (z.done ? '☑ ' : '☐ ') + z.title));
    const meta = [];
    if (z.due_date) meta.push(kalKrotkaData(z.due_date));
    if (z.user_id !== mojeId) meta.push('od: ' + kalNazwa(z.user_id));
    if (meta.length) li.append(kalEl('span', 'kalZadWynikMeta', meta.join(' · ')));
    li.addEventListener('mousedown', (e) => e.preventDefault());
    li.addEventListener('click', () => kalZadPrzypnij(w, z));
    ul.append(li);
  });
  if (wyniki.length > KAL_ZAD_WYNIKOW) ul.append(kalEl('li', 'kalZadWiecej', 'i jeszcze ' + (wyniki.length - KAL_ZAD_WYNIKOW) + '… (wpisz więcej liter)'));
}

// ↑/↓ i Enter w wyszukiwarce
function kalZadKlawisze(e) {
  const opcje = [...el('kalZadWyniki').querySelectorAll('.kalZadWynik')];
  const i = opcje.findIndex((o) => o.getAttribute('aria-selected') === 'true');
  const ustaw = (n) => {
    opcje.forEach((o, j) => { o.setAttribute('aria-selected', j === n ? 'true' : 'false'); o.classList.toggle('aktywna', j === n); });
    if (opcje[n]) { el('kalZadSzukaj').setAttribute('aria-activedescendant', opcje[n].id); opcje[n].scrollIntoView({ block: 'nearest' }); }
  };
  if (e.key === 'ArrowDown' && opcje.length) { e.preventDefault(); ustaw((i + 1) % opcje.length); }
  else if (e.key === 'ArrowUp' && opcje.length) { e.preventDefault(); ustaw(i <= 0 ? opcje.length - 1 : i - 1); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    const cel = opcje[i >= 0 ? i : 0];
    if (cel) cel.click();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();   // zamyka formularz, nie całe okienko
    kalZadZamknijFormularze();
    el('kalZadPrzypnijBtn').focus();
  }
}

// osoby z wydarzenia dodane do zadania (tylko przy własnym zadaniu: osoby do zadania dodaje właściciel)
async function kalZadDodajOsoby(w, z) {
  if (el('kalZadOsobyL').hidden || !el('kalZadOsoby').checked) return '';
  if (z.user_id !== mojeId) return ' Osoby dodaje do zadania tylko jego właściciel.';
  const osoby = kalInneOsoby(w);
  let dodane = 0;
  for (const id of osoby) {
    const { error } = await db.from('task_members').insert({ task_id: z.id, user_id: id });
    if (!error) dodane++;
    else if (error.code !== '23505') return ' Nie udało się dodać osób: ' + error.message;
  }
  return dodane ? ' Dodano do zadania: ' + kalOdmiana(dodane, 'osoba', 'osoby', 'osób') + '.' : ' Osoby już były w zadaniu.';
}

async function kalZadPrzypnij(w, z) {
  const { error } = await db.from('wydarzenia_zadania').insert({ wydarzenie_id: w.id, task_id: z.id });
  if (error && error.code !== '23505') { kalZadInfo('Błąd: ' + error.message); return; }
  const osoby = await kalZadDodajOsoby(w, z);
  kalZadZamknijFormularze();
  await kalPoZmianieZadan('Przypięto „' + z.title + '”.' + osoby);
  el('kalZadPrzypnijBtn').focus();
}

async function kalZadNowe() {
  const w = kalWydarzenia.find((x) => x.id === (kalOtwarte && kalOtwarte.id));
  const tytul = el('kalZadNowyTytul').value.trim();
  if (!w) return;
  if (!tytul) { kalZadInfo('Wpisz tytuł zadania.'); el('kalZadNowyTytul').focus(); return; }
  const { data, error } = await db.from('tasks')
    .insert({ title: tytul, description: '', due_date: el('kalZadNowyTermin').value || null })
    .select('id').single();
  if (error) { kalZadInfo('Błąd: ' + error.message); return; }
  const z = { id: data.id, title: tytul, user_id: mojeId };
  const { error: e2 } = await db.from('wydarzenia_zadania').insert({ wydarzenie_id: w.id, task_id: z.id });
  if (e2) { kalZadInfo('Zadanie dodano, ale nie udało się go przypiąć: ' + e2.message); await kalPoZmianieZadan(); return; }
  const osoby = await kalZadDodajOsoby(w, z);
  kalZadZamknijFormularze();
  await kalPoZmianieZadan('Dodano i przypięto „' + tytul + '”.' + osoby);
  el('kalZadNoweBtn').focus();
}

async function kalZadOdepnij(w, taskId, tytul) {
  const { error } = await db.from('wydarzenia_zadania').delete().eq('wydarzenie_id', w.id).eq('task_id', taskId);
  if (error) { kalZadInfo('Błąd: ' + error.message); return; }
  await kalPoZmianieZadan('Odpięto „' + tytul + '” (zadanie zostało w sekcji Zadania).');
}

async function kalZadPrzelacz(z, zrobione, cb) {
  const { error } = await db.from('tasks').update({ done: zrobione }).eq('id', z.id);
  if (error) { cb.checked = !zrobione; kalZadInfo('Błąd: ' + error.message); return; }
  await kalPoZmianieZadan();
}

function kalZadOtworz(id) {
  el('kalOkno').close();
  if (typeof pokaz === 'function') pokaz('zadania');
  if (typeof otworzZadanie === 'function') otworzZadanie(id);
}

// po zmianie: kalendarz, sekcja Zadania (lista i otwarte zadanie) i komunikat w okienku
async function kalPoZmianieZadan(info) {
  await wczytajKalendarz();
  if (info) kalZadInfo(info);
  if (typeof wczytajZadania === 'function' && typeof zadWczytano !== 'undefined' && zadWczytano) wczytajZadania();
  if (typeof otwarteId !== 'undefined' && otwarteId !== null && typeof odswiezSzczegoly === 'function') odswiezSzczegoly();
}

// szczegóły zadania (sekcja Zadania): „📅 wydarzenie · data”, klik otwiera wydarzenie
function kalRysujWydarzeniaZadania(kontener, taskId) {
  if (!kontener) return;
  kontener.replaceChildren();
  const wyd = kalPrzypiete.filter((p) => String(p.task_id) === String(taskId))
    .map((p) => kalWydarzenia.find((w) => w.id === p.wydarzenie_id)).filter(Boolean)
    .map((w) => ({ w, data: kalNastepneWystapienie(w) }))
    .sort((a, b) => a.data.localeCompare(b.data));
  kontener.hidden = !wyd.length;
  if (!wyd.length) return;
  kontener.append(kalEl('span', 'szWydEtykieta', wyd.length === 1 ? 'Wydarzenie: ' : 'Wydarzenia: '));
  wyd.forEach(({ w, data }) => {
    const b = kalBtn('📅 ' + w.tytul + ' · ' + kalKrotkaData(data) + (w.caly_dzien ? '' : ' ' + kalGodzina(w.od)), 'szWydarzenie',
      () => kalOtworzWydarzenie(w.id, data));
    b.style.setProperty('--kal-kolor', kalPoprawnyKolor(w.kolor));
    b.title = 'Otwórz wydarzenie w kalendarzu';
    kontener.append(b);
  });
}

// ===== akcje na wydarzeniu =====

async function kalPoZmianie(info) {
  await wczytajKalendarz();
  if (info) kalInfoOkna(info);
}

// Usuń (też całą serię i zatwierdzenie prośby o usunięcie) = przeniesienie do archiwum (archiwum.js);
// osoby z wydarzenia widzą je w swoim archiwum, przywraca tylko właściciel
async function kalUsunWydarzenie(w) {
  await arPrzenies('wydarzenie', w.id, async () => {
    if (el('kalOkno').open) el('kalOkno').close();
    await wczytajKalendarz();
  });
}

// archiwum: przycisk w #kalPrawa, widok zamiast filtrów i kalendarza
const kalArchiwum = el('kalPrawa') ? arPodepnijSekcje({
  rodzaj: 'wydarzenie', kontener: el('kalendarz'), pasek: el('kalPrawa'), idWidoku: 'kalArchiwum',
  zostaw: [el('kalPasek')], przed: el('kalWidok'), poZmianie: () => wczytajKalendarz()
}) : null;

async function kalUstawProsbe(w, kto) {
  const { error } = await db.from('wydarzenia').update({ usun_prosba: kto }).eq('id', w.id);
  if (error) { kalInfoOkna('Błąd: ' + error.message); return; }
  await kalPoZmianie(kto ? 'Wysłano prośbę o usunięcie.' : 'Prośba wycofana.');
}

async function kalOpusc(w) {
  if (!confirm('Opuścić wydarzenie „' + w.tytul + '”? Zniknie z Twojego kalendarza.')) return;
  const { error } = await db.from('wydarzenia_osoby').delete().eq('wydarzenie_id', w.id).eq('user_id', mojeId);
  if (error) { kalInfoOkna('Błąd: ' + error.message); return; }
  el('kalOkno').close();
  await wczytajKalendarz();
}

async function kalDodajOsobe() {
  const w = kalWydarzenia.find((x) => x.id === kalOtwarte.id);
  const nazwa = el('kalOsobaNazwa').value.trim();
  if (!w || !nazwa) return;
  const { data: profil, error: e1 } = await db.from('profiles')
    .select('user_id, username').eq('username_lower', nazwa.toLowerCase()).maybeSingle();
  if (e1) { kalInfoOkna('Błąd: ' + e1.message); return; }
  if (!profil) { kalInfoOkna('Nie znaleziono użytkownika o nazwie „' + nazwa + '”.'); return; }
  if (profil.user_id === w.user_id) { kalInfoOkna('Ta osoba jest właścicielem wydarzenia.'); return; }
  if (profil.user_id === mojeId) { kalInfoOkna('Już jesteś w tym wydarzeniu.'); return; }
  const wpis = {
    wydarzenie_id: w.id,
    user_id: profil.user_id,
    moze_edytowac: kalMogeEdytowac(w) && el('kalOsobaEdycja').checked,
    moze_zapraszac: kalJestemWlascicielem(w) && el('kalOsobaZapraszanie').checked,
  };
  const { error } = await db.from('wydarzenia_osoby').insert(wpis);
  if (error) {
    kalInfoOkna(error.code === '23505' ? 'Ta osoba już jest w wydarzeniu.' : 'Błąd: ' + error.message);
    return;
  }
  el('kalOsobaNazwa').value = '';
  await kalPoZmianie('Dodano: ' + profil.username + '.');
}

async function kalZmienPrawo(w, o, kolumna, check) {
  check.disabled = true;
  const { error } = await db.from('wydarzenia_osoby').update({ [kolumna]: check.checked })
    .eq('wydarzenie_id', w.id).eq('user_id', o.user_id);
  check.disabled = false;
  if (error) { check.checked = !check.checked; kalInfoOkna('Błąd: ' + error.message); return; }
  await kalPoZmianie('Zapisano uprawnienia.');
}

async function kalUsunOsobe(w, o) {
  if (!confirm('Usunąć ' + kalNazwa(o.user_id) + ' z wydarzenia?')) return;
  const { error } = await db.from('wydarzenia_osoby').delete().eq('wydarzenie_id', w.id).eq('user_id', o.user_id);
  if (error) { kalInfoOkna('Błąd: ' + error.message); return; }
  await kalPoZmianie('Usunięto osobę.');
}

// ===== okienko: formularz =====

function kalZbudujKolory() {
  const box = el('kalEdKolory');
  if (box.children.length) return;
  KAL_KOLORY.forEach((k, i) => {
    const l = kalEl('label', 'kalKolor');
    const r = kalEl('input');
    r.type = 'radio';
    r.name = 'kalKolor';
    r.value = k;
    r.setAttribute('aria-label', 'Kolor ' + (i + 1));
    const probka = kalEl('span', 'kalKolorProbka');
    probka.style.backgroundColor = k;
    l.append(r, probka);
    box.append(l);
  });
  // własny kolor: tęczowe kółko, klik otwiera koło barw w dymku
  const l = kalEl('label', 'kalKolor kalKolorWlasny');
  l.title = 'Własny kolor';
  const r = kalEl('input');
  r.type = 'radio';
  r.name = 'kalKolor';
  r.value = '';
  r.id = 'kalKolorWlasnyRadio';
  r.setAttribute('aria-label', 'Własny kolor');
  r.setAttribute('aria-haspopup', 'dialog');
  r.setAttribute('aria-expanded', 'false');
  r.setAttribute('aria-controls', 'kalKoloDymek');
  r.addEventListener('click', () => (el('kalKoloDymek').hidden ? kalOtworzKolo() : kalZamknijKolo(false)));
  r.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kalOtworzKolo(); } });
  l.append(r, kalEl('span', 'kalKolorProbka'));
  box.append(l);
}

function kalUstawKolor(k) {
  const kolor = kalPoprawnyKolor(k).toUpperCase();
  const gotowy = [...el('kalEdKolory').querySelectorAll('input')]
    .find((r) => r.id !== 'kalKolorWlasnyRadio' && r.value.toUpperCase() === kolor);
  kalZamknijKolo(false);
  if (gotowy) {
    kalUstawWlasny(null);
    gotowy.checked = true;
  } else {
    kalUstawWlasny(kolor);
    el('kalKolorWlasnyRadio').checked = true;
  }
  kalKolorOstatni = kolor;
}

// ===== własny kolor: koło barw (odcień = kąt, nasycenie = odległość od środka, jasność = suwak) =====

let kalKolo = { h: 0, s: 0, v: 1 };   // h 0–360, s i v 0–1
let kalKoloRysowaneV = null;           // jasność, przy której koło jest narysowane
let kalKolorOstatni = KAL_KOLORY[0];   // ostatni wybrany kolor (start koła, gdy własnego jeszcze nie ma)

function kalHsvNaHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function kalHexNaHsv(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16 & 255) / 255;
  const g = (n >> 8 & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = kalKolo.h;   // szary: odcień bez znaczenia, zostaje poprzedni
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

// tęczowe kółko pokazuje wybrany własny kolor w środku (null = jeszcze brak)
function kalUstawWlasny(kolor) {
  const radio = el('kalKolorWlasnyRadio');
  if (!radio) return;
  const l = radio.parentElement;
  radio.value = kolor || '';
  l.classList.toggle('maKolor', !!kolor);
  if (kolor) l.style.setProperty('--kal-wlasny', kolor);
  else l.style.removeProperty('--kal-wlasny');
  l.title = kolor ? 'Własny kolor: ' + kolor : 'Własny kolor';
}

function kalRysujKolo() {
  const c = el('kalKolo');
  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const rozmiar = Math.round(180 * dpr);
  if (c.width !== rozmiar) { c.width = rozmiar; c.height = rozmiar; kalKoloRysowaneV = null; }
  if (kalKoloRysowaneV === kalKolo.v) return;
  const ctx = c.getContext('2d');
  const obraz = ctx.createImageData(rozmiar, rozmiar);
  const r = rozmiar / 2;
  for (let y = 0; y < rozmiar; y++) {
    for (let x = 0; x < rozmiar; x++) {
      const dx = x + 0.5 - r;
      const dy = y + 0.5 - r;
      const odl = Math.sqrt(dx * dx + dy * dy);
      const krycie = Math.max(0, Math.min(1, r - odl));   // wygładzony brzeg
      if (!krycie) continue;
      let h = Math.atan2(dy, dx) * 180 / Math.PI;
      if (h < 0) h += 360;
      const hex = kalHsvNaHex(h, Math.min(1, odl / r), kalKolo.v);
      const n = parseInt(hex.slice(1), 16);
      const i = (y * rozmiar + x) * 4;
      obraz.data[i] = n >> 16 & 255;
      obraz.data[i + 1] = n >> 8 & 255;
      obraz.data[i + 2] = n & 255;
      obraz.data[i + 3] = Math.round(krycie * 255);
    }
  }
  ctx.putImageData(obraz, 0, 0);
  kalKoloRysowaneV = kalKolo.v;
}

// zrodlo: 'hex' (nie nadpisuj wpisywanego tekstu)
function kalKoloPokaz(zrodlo) {
  const hex = kalHsvNaHex(kalKolo.h, kalKolo.s, kalKolo.v);
  kalRysujKolo();
  const c = el('kalKolo');
  const r = c.clientWidth / 2 || 90;
  const kat = kalKolo.h * Math.PI / 180;
  const z = el('kalKoloZnacznik');
  z.style.left = (r + Math.cos(kat) * kalKolo.s * r) + 'px';
  z.style.top = (r + Math.sin(kat) * kalKolo.s * r) + 'px';
  z.style.backgroundColor = hex;
  c.setAttribute('aria-valuetext', 'odcień ' + Math.round(kalKolo.h) + '°, nasycenie ' + Math.round(kalKolo.s * 100) + '%, ' + hex);
  el('kalKoloJasnosc').value = String(Math.round(kalKolo.v * 100));
  el('kalKoloPodglad').style.backgroundColor = hex;
  if (zrodlo !== 'hex') el('kalKoloHex').value = hex;
  // od razu w formularzu: zaznaczone tęczowe kółko i kolor w nagłówku okienka
  kalUstawWlasny(hex);
  el('kalKolorWlasnyRadio').checked = true;
  el('kalOknoKolor').style.backgroundColor = hex;
  kalKolorOstatni = hex;
}

function kalOtworzKolo() {
  const d = el('kalKoloDymek');
  const radio = el('kalKolorWlasnyRadio');
  const start = radio.value || kalKolorOstatni;
  kalKolo = kalHexNaHsv(kalPoprawnyKolor(start));
  d.hidden = false;
  radio.setAttribute('aria-expanded', 'true');
  kalKoloPokaz();
  d.scrollIntoView({ block: 'nearest' });
  el('kalKolo').focus();
}

function kalZamknijKolo(fokusNaKolko) {
  const d = el('kalKoloDymek');
  if (!d || d.hidden) return;
  d.hidden = true;
  const radio = el('kalKolorWlasnyRadio');
  if (radio) {
    radio.setAttribute('aria-expanded', 'false');
    if (fokusNaKolko) radio.focus();
  }
}

// punkt na kole (współrzędne ekranu) → odcień i nasycenie; poza kołem = brzeg
function kalKoloZPunktu(e) {
  const p = el('kalKolo').getBoundingClientRect();
  const r = p.width / 2;
  const dx = e.clientX - p.left - r;
  const dy = e.clientY - p.top - r;
  let h = Math.atan2(dy, dx) * 180 / Math.PI;
  if (h < 0) h += 360;
  kalKolo.h = h;
  kalKolo.s = Math.min(1, Math.sqrt(dx * dx + dy * dy) / r);
  kalKoloPokaz();
}

function kalPodepnijKolo() {
  const c = el('kalKolo');
  const d = el('kalKoloDymek');
  c.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    c.focus();
    try { c.setPointerCapture(e.pointerId); } catch (blad) { /* starsza przeglądarka */ }
    kalKoloZPunktu(e);
  });
  c.addEventListener('pointermove', (e) => { if (e.buttons & 1) kalKoloZPunktu(e); });
  c.addEventListener('keydown', (e) => {
    const krok = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowLeft') kalKolo.h = (kalKolo.h - krok + 360) % 360;
    else if (e.key === 'ArrowRight') kalKolo.h = (kalKolo.h + krok) % 360;
    else if (e.key === 'ArrowUp') kalKolo.s = Math.min(1, kalKolo.s + krok / 100);
    else if (e.key === 'ArrowDown') kalKolo.s = Math.max(0, kalKolo.s - krok / 100);
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); kalZamknijKolo(true); return; }
    else return;
    e.preventDefault();
    kalKoloPokaz();
  });
  el('kalKoloJasnosc').addEventListener('input', () => {
    kalKolo.v = Number(el('kalKoloJasnosc').value) / 100;
    kalKoloPokaz();
  });
  const hex = el('kalKoloHex');
  hex.addEventListener('input', () => {
    let t = hex.value.trim();
    if (t && t[0] !== '#') t = '#' + t;
    if (/^#[0-9A-Fa-f]{6}$/.test(t)) {
      kalKolo = kalHexNaHsv(t.toUpperCase());
      kalKoloPokaz('hex');
    }
  });
  hex.addEventListener('blur', () => { hex.value = kalHsvNaHex(kalKolo.h, kalKolo.s, kalKolo.v); });
  hex.addEventListener('keydown', (e) => {
    // Enter nie zapisuje całego wydarzenia, tylko zamyka dymek
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); kalZamknijKolo(true); }
  });
  el('kalKoloOk').addEventListener('click', () => kalZamknijKolo(true));
  // Esc zamyka tylko dymek, nie całe okienko
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kalZamknijKolo(true); }
  });
  el('kalOkno').addEventListener('cancel', (e) => {
    if (!d.hidden) { e.preventDefault(); kalZamknijKolo(true); }
  });
  // klik poza dymkiem i poza tęczowym kółkiem zamyka
  document.addEventListener('pointerdown', (e) => {
    if (d.hidden) return;
    const kolko = el('kalKolorWlasnyRadio');
    if (d.contains(e.target) || (kolko && kolko.parentElement.contains(e.target))) return;
    kalZamknijKolo(false);
  }, true);
}

function kalPokazPolaZalezne() {
  el('kalEdGodziny').hidden = el('kalEdCalyDzien').checked;
  el('kalEdPowtarzanieDoL').hidden = el('kalEdPowtarzanie').value === 'brak';
}

// w = null: nowe wydarzenie (domyslne: { data, od })
function kalOtworzEdycje(w, domyslne) {
  if (kalBrakTabel) { alert('Najpierw uruchom sql/kalendarz/kalendarz.sql w Supabase (SQL Editor).'); return; }
  kalZbudujKolory();
  kalEdytowane = w ? w.id : null;
  if (!w) kalOtwarte = null;
  const d = domyslne || {};
  el('kalOknoTytul').textContent = w ? 'Edytuj wydarzenie' : 'Nowe wydarzenie';
  el('kalOknoKolor').style.backgroundColor = kalPoprawnyKolor(w ? w.kolor : KAL_KOLORY[0]);
  el('kalEdTytul').value = w ? w.tytul : '';
  el('kalEdData').value = w ? w.data : (d.data || kalData || kalDzis());
  el('kalEdCalyDzien').checked = w ? !!w.caly_dzien : false;
  const od = w ? kalGodzina(w.od) : (d.od || '');
  el('kalEdOd').value = od || (w ? '' : '10:00');
  el('kalEdDo').value = w ? kalGodzina(w.do) : (od ? String(Math.min(23, Number(od.slice(0, 2)) + 1)).padStart(2, '0') + ':00' : '11:00');
  el('kalEdMiejsce').value = w ? w.miejsce || '' : '';
  el('kalEdKategoria').value = w ? kalKategoria(w) : (kalFiltr || '');
  kalUstawKolor(w ? w.kolor : KAL_KOLORY[0]);
  el('kalEdPowtarzanie').value = w ? w.powtarzanie : 'brak';
  el('kalEdPowtarzanieDo').value = w ? w.powtarzanie_do || '' : '';
  el('kalEdPrzypomnienie').value = w && w.przypomnienie !== null && w.przypomnienie !== undefined ? String(w.przypomnienie) : '';
  if (el('kalEdPrzypomnienie').value === '' && w && w.przypomnienie !== null && w.przypomnienie !== undefined) {
    // wartość spoza listy (np. ustawiona w bazie ręcznie): dopisz ją
    const o = kalEl('option', null, kalOpisPrzypomnienia(w.przypomnienie));
    o.value = String(w.przypomnienie);
    el('kalEdPrzypomnienie').append(o);
    el('kalEdPrzypomnienie').value = o.value;
  }
  el('kalEdOpis').value = w ? w.opis || '' : '';
  el('kalEdBlad').hidden = true;
  el('kalEdZapisz').disabled = false;
  el('kalEdZapisz').textContent = w ? 'Zapisz' : 'Dodaj';

  kalPokazPolaZalezne();
  kalPokazTrybOkna(true);
  const okno = el('kalOkno');
  if (!okno.open) okno.showModal();
  el('kalEdTytul').focus();
}

function kalBladFormularza(tekst, pole) {
  const b = el('kalEdBlad');
  b.textContent = tekst;
  b.hidden = false;
  if (pole) el(pole).focus();
}

async function kalZapiszWydarzenie() {
  const tytul = el('kalEdTytul').value.trim();
  const data = el('kalEdData').value;
  const caly = el('kalEdCalyDzien').checked;
  const od = el('kalEdOd').value;
  const doGodz = el('kalEdDo').value;
  const powtarzanie = el('kalEdPowtarzanie').value;
  const powtDo = el('kalEdPowtarzanieDo').value;
  if (!tytul) return kalBladFormularza('Podaj tytuł wydarzenia.', 'kalEdTytul');
  if (!data) return kalBladFormularza('Wybierz datę.', 'kalEdData');
  if (!caly && !od) return kalBladFormularza('Podaj godzinę rozpoczęcia albo zaznacz „cały dzień”.', 'kalEdOd');
  if (!caly && doGodz && doGodz <= od) return kalBladFormularza('Koniec musi być później niż początek (wydarzenie kończy się tego samego dnia).', 'kalEdDo');
  if (powtarzanie !== 'brak' && powtDo && powtDo < data) return kalBladFormularza('Koniec powtarzania nie może być przed pierwszym dniem.', 'kalEdPowtarzanieDo');
  const zaznaczony = el('kalEdKolory').querySelector('input:checked');
  const przyp = el('kalEdPrzypomnienie').value;

  const dane = {
    tytul,
    opis: el('kalEdOpis').value.replace(/\s+$/, ''),
    miejsce: el('kalEdMiejsce').value.trim() || null,
    data,
    caly_dzien: caly,
    od: caly ? null : od,
    do: caly ? null : (doGodz || null),
    kategoria: el('kalEdKategoria').value.trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase().slice(0, 30) || null,
    kolor: kalPoprawnyKolor(zaznaczony && zaznaczony.value),
    powtarzanie,
    powtarzanie_do: powtarzanie === 'brak' ? null : (powtDo || null),
    przypomnienie: przyp === '' ? null : Number(przyp),
  };

  el('kalEdZapisz').disabled = true;
  let id = kalEdytowane;
  let error;
  if (id) {
    ({ error } = await db.from('wydarzenia').update(dane).eq('id', id));
  } else {
    let wynik;
    ({ data: wynik, error } = await db.from('wydarzenia').insert(dane).select('id').single());
    if (wynik) id = wynik.id;
  }
  el('kalEdZapisz').disabled = false;
  if (error) return kalBladFormularza('Błąd: ' + error.message);

  if (dane.przypomnienie !== null && 'Notification' in window && Notification.permission === 'default') {
    try { Notification.requestPermission(); } catch (e) { /* stare przeglądarki: zostaje powiadomienie na stronie */ }
  }
  const nowe = !kalEdytowane;
  kalEdytowane = null;
  kalOtwarte = { id, data };
  kalData = data;
  await wczytajKalendarz();
  if (!kalWydarzenia.some((x) => x.id === id)) { el('kalOkno').close(); return; }
  kalOtworzWydarzenie(id, data);
  kalInfoOkna(nowe ? 'Dodano wydarzenie. Możesz teraz dodać do niego osoby.' : 'Zapisano zmiany.');
}

function kalAnulujEdycje() {
  if (kalEdytowane && kalOtwarte) {
    kalEdytowane = null;
    kalRysujOkno();
  } else {
    el('kalOkno').close();
  }
}

// ===== przypomnienia =====

function kalPrzypomniane() {
  try { return JSON.parse(localStorage.getItem(KAL_PRZYPOMNIANE_KLUCZ)) || {}; } catch (e) { return {}; }
}

function kalSprawdzPrzypomnienia() {
  if (!mojeId || el('aplikacja').hidden) return;
  // dane w tle odświeżane co kilka minut (zmiany wprowadzone przez inne osoby)
  if (Date.now() - kalWczytano > KAL_ODSWIEZ_MS && el('kalendarz').hidden) {
    wczytajKalendarz().catch((e) => console.error('Kalendarz:', e));
    return;
  }
  const teraz = Date.now();
  const dzis = kalDzis();
  const zapisane = kalPrzypomniane();
  let zmiana = false;
  Object.keys(zapisane).forEach((k) => { if (teraz - zapisane[k] > 3 * 86400000) { delete zapisane[k]; zmiana = true; } });

  kalWydarzenia.forEach((w) => {
    if (w.przypomnienie === null || w.przypomnienie === undefined) return;
    const zapas = Math.ceil(w.przypomnienie / 1440) + 1;
    kalWystapienia(w, kalDodajDni(dzis, -1), kalDodajDni(dzis, zapas)).forEach((d) => {
      const poczatek = kalNaDate(d);
      const minuty = w.caly_dzien ? 9 * 60 : kalMinuty(w.od);
      poczatek.setHours(Math.floor(minuty / 60), minuty % 60, 0, 0);
      const moment = poczatek.getTime() - w.przypomnienie * 60000;
      const klucz = w.id + '@' + d + '@' + w.przypomnienie + '@' + (w.od || '');
      if (teraz < moment || teraz - moment > 2 * 3600000 || zapisane[klucz]) return;
      zapisane[klucz] = teraz;
      zmiana = true;
      kalPokazPrzypomnienie(w, d, poczatek.getTime());
    });
  });
  if (zmiana) { try { localStorage.setItem(KAL_PRZYPOMNIANE_KLUCZ, JSON.stringify(zapisane)); } catch (e) { /* nic */ } }
}

function kalTekstPrzypomnienia(w, d, poczatek) {
  const min = Math.round((poczatek - Date.now()) / 60000);
  const kiedy = w.caly_dzien ? (d === kalDzis() ? 'dziś' : kalKrotkaData(d))
    : min <= 0 ? 'teraz (' + kalGodzina(w.od) + ')'
    : min < 60 ? 'za ' + min + ' min (' + kalGodzina(w.od) + ')'
    : (d === kalDzis() ? 'dziś' : kalKrotkaData(d)) + ' o ' + kalGodzina(w.od);
  return w.tytul + ': ' + kiedy + (w.miejsce ? ' · ' + w.miejsce : '');
}

function kalPokazPrzypomnienie(w, d, poczatek) {
  const tekst = kalTekstPrzypomnienia(w, d, poczatek);
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { new Notification('Zenith: przypomnienie', { body: tekst, tag: 'zenith-kal-' + w.id + '-' + d }); } catch (e) { /* zostaje powiadomienie na stronie */ }
  }
  const box = el('kalPowiadomienie');
  const wpis = kalEl('div', 'kalPowiadomienieWpis');
  wpis.style.setProperty('--kal-kolor', kalPoprawnyKolor(w.kolor));
  wpis.append(kalEl('span', 'kalPowiadomienieTekst', '⏰ ' + tekst));
  const zamknij = () => { wpis.remove(); box.hidden = !box.children.length; };
  wpis.append(
    kalBtn('Pokaż', 'kalPowiadomieniePokaz', () => {
      zamknij();
      if (typeof pokaz === 'function') pokaz('kalendarz');
      kalData = d;
      kalRysuj();
      kalOtworzWydarzenie(w.id, d);
    }),
    kalBtn('✕', 'kalPowiadomienieZamknij', zamknij));
  wpis.lastChild.setAttribute('aria-label', 'Zamknij przypomnienie');
  box.append(wpis);
  box.hidden = false;
}

function kalStartPrzypomnien() {
  if (kalCzasPrzypomnien) return;
  kalCzasPrzypomnien = setInterval(kalSprawdzPrzypomnienia, KAL_CO_MS);
  kalSprawdzPrzypomnienia();
}

// ===== menu Widok ▾ =====

function pokazWybranyWidokKalendarza() {
  el('kalWidokIkona').textContent = KAL_WIDOK_ZNAK[kalWidok];
  el('kalWidokMenu').querySelectorAll('.kalWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === kalWidok;
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.classList.toggle('aktywna', wybrany);
    o.querySelector('.kalWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function otworzMenuWidokuKalendarza() {
  el('kalWidokMenu').hidden = false;
  el('kalWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('kalWidokMenu').querySelector('.kalWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuWidokuKalendarza(wrocFokus) {
  if (el('kalWidokMenu').hidden) return;
  el('kalWidokMenu').hidden = true;
  el('kalWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('kalWidokBtn').focus();
}

function ustawWidokKalendarza(widok) {
  if (!KAL_WIDOKI.includes(widok)) return;
  kalWidok = widok;
  if (widok === 'tydzien') kalPrzewinTydzien = true;
  try { localStorage.setItem(KAL_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybranyWidokKalendarza();
  zamknijMenuWidokuKalendarza(true);
  kalRysuj();
}

// ===== start i zdarzenia =====

(function () {
  const sekcja = el('kalendarz');
  if (!sekcja) { console.error('Brak #kalendarz w app.html'); return; }
  pokazWybranyWidokKalendarza();
  el('kalTresc').dataset.widok = kalWidok;
  el('kalPokazZadania').checked = kalPokazZadania;

  // wejście do sekcji: świeże dane (wspólne wydarzenia mogły się zmienić)
  new MutationObserver(() => {
    if (!sekcja.hidden && mojeId) wczytajKalendarz().catch((e) => console.error('Kalendarz:', e));
  }).observe(sekcja, { attributes: true, attributeFilter: ['hidden'] });

  el('kalPoprzedni').addEventListener('click', () => kalPrzesun(-1));
  el('kalNastepny').addEventListener('click', () => kalPrzesun(1));
  el('kalDzis').addEventListener('click', kalNaDzis);
  el('kalNowyBtn').addEventListener('click', () => kalOtworzEdycje(null, { data: kalData }));
  el('kalOdswiez').addEventListener('click', () => wczytajKalendarz().catch((e) => console.error('Kalendarz:', e)));
  el('kalPokazZadania').addEventListener('change', () => {
    kalPokazZadania = el('kalPokazZadania').checked;
    try { localStorage.setItem(KAL_ZADANIA_KLUCZ, kalPokazZadania ? '1' : '0'); } catch (e) { /* nic */ }
    kalRysuj();
  });

  // okienko
  const okno = el('kalOkno');
  el('kalOknoZamknij').addEventListener('click', () => okno.close());
  okno.addEventListener('click', (e) => { if (e.target === okno) okno.close(); });
  okno.addEventListener('close', () => { kalEdytowane = null; });
  el('kalEdAnuluj').addEventListener('click', kalAnulujEdycje);
  el('kalEdZapisz').addEventListener('click', kalZapiszWydarzenie);
  el('kalEdCalyDzien').addEventListener('change', kalPokazPolaZalezne);
  el('kalEdPowtarzanie').addEventListener('change', kalPokazPolaZalezne);
  el('kalEdKolory').addEventListener('change', () => {
    const z = el('kalEdKolory').querySelector('input:checked');
    if (!z) return;
    if (z.id !== 'kalKolorWlasnyRadio') { kalZamknijKolo(false); kalKolorOstatni = z.value; }
    if (z.value) el('kalOknoKolor').style.backgroundColor = z.value;
  });
  kalPodepnijKolo();
  katPodepnij('kalEdKategoria', kalKategorie, { wiele: false });   // lista istniejących kategorii pod polem (kategorie.js)
  // zamknięcie okienka chowa dymek (atrybut open znika od razu, zdarzenie close przychodzi później)
  new MutationObserver(() => { if (!okno.open) kalZamknijKolo(false); })
    .observe(okno, { attributes: true, attributeFilter: ['open'] });
  el('kalOknoEdycja').addEventListener('keydown', (e) => {
    const wPolu = e.target.tagName === 'INPUT' && e.target.type === 'text';
    if (e.key === 'Enter' && ((e.ctrlKey || e.metaKey) || wPolu)) { e.preventDefault(); kalZapiszWydarzenie(); }
  });
  el('kalOsobaDodaj').addEventListener('click', kalDodajOsobe);
  el('kalOsobaNazwa').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kalDodajOsobe(); } });

  // zadania przypięte do wydarzenia
  el('kalZadPrzypnijBtn').addEventListener('click', () => kalZadPokazFormularz('przypnij'));
  el('kalZadNoweBtn').addEventListener('click', () => kalZadPokazFormularz('nowe'));
  el('kalZadSzukaj').addEventListener('input', kalZadRysujWyniki);
  el('kalZadSzukaj').addEventListener('keydown', kalZadKlawisze);
  el('kalZadNoweDodaj').addEventListener('click', kalZadNowe);
  el('kalZadNowe').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); kalZadNowe(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kalZadZamknijFormularze(); el('kalZadNoweBtn').focus(); }
  });

  // wydatki przypięte do wydarzenia
  el('kalWydNowyBtn').addEventListener('click', kalWydNowy);
  el('kalWydPrzypnijBtn').addEventListener('click', kalWydPokazFormularz);
  el('kalWydSzukaj').addEventListener('input', kalWydRysujWyniki);
  el('kalWydSzukaj').addEventListener('keydown', kalWydKlawisze);

  // menu Widok ▾
  const menu = el('kalWidokMenu');
  el('kalWidokBtn').addEventListener('click', () => (menu.hidden ? otworzMenuWidokuKalendarza() : zamknijMenuWidokuKalendarza(true)));
  el('kalWidokBtn').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); otworzMenuWidokuKalendarza(); }
  });
  menu.querySelectorAll('.kalWidokOpcja').forEach((o) => o.addEventListener('click', () => ustawWidokKalendarza(o.dataset.widok)));
  menu.addEventListener('keydown', (e) => {
    const opcje = [...menu.querySelectorAll('.kalWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); zamknijMenuWidokuKalendarza(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Tab') zamknijMenuWidokuKalendarza(false);
  });
  document.addEventListener('click', (e) => { if (!el('kalWidok').contains(e.target)) zamknijMenuWidokuKalendarza(false); });
})();
