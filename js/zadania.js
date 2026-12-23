let otwarteId = null;       // id aktualnie otwartego zadania
let zadArchiwum = null;     // archiwum w sekcji Zadania (arPodepnijSekcje z archiwum.js)
let otwarteZadanie = null;  // jego dane

// Wygląd listy (przycisk Widok ▾): lista (dawny wygląd), karty, kanban, tabela, grupy po terminie, grupy po kategoriach.
// Układ strony (przycisk Układ ▾): lista + szczegóły obok (domyślny), formularz w okienku, obecny
// (formularz na górze, szczegóły zamiast listy). Oba wybory zapamiętane w przeglądarce.
const ZAD_WIDOKI = ['lista', 'karty', 'kanban', 'tabela', 'terminy', 'kategorie'];   // kolejność jak w menu
const ZAD_WIDOK_ZNAK = { lista: '☰', karty: '▤', kanban: '▥', tabela: '▦', terminy: '◷', kategorie: '#' };
const ZAD_UKLADY = ['obok', 'okienko', 'klasyczny'];
const ZAD_UKLAD_ZNAK = { obok: '◫', okienko: '⧉', klasyczny: '▭' };
const ZAD_WIDOK_KLUCZ = 'zenithWidokZadan';
const ZAD_UKLAD_KLUCZ = 'zenithUkladZadan';
const ZAD_SZEROKI = window.matchMedia('(min-width: 800px)');   // węższy ekran: układ „obok” działa jak obecny

let zadWidok = 'lista';
let zadUklad = 'obok';
try {
  const w = localStorage.getItem(ZAD_WIDOK_KLUCZ);
  if (ZAD_WIDOKI.includes(w)) zadWidok = w;
  const u = localStorage.getItem(ZAD_UKLAD_KLUCZ);
  if (ZAD_UKLADY.includes(u)) zadUklad = u;
} catch (e) { /* brak localStorage: wartości domyślne */ }
let zadDane = [];                              // zadania z bazy (od najnowszych)
let zadLicznik = {};                           // task_id -> { razem, zrobione } podzadań
let zadNazwy = {};                             // user_id -> nazwa
let zadWczytano = false;
let zadSort = { kol: null, rosnaco: true };    // tabela: null = od najnowszych

// ===== pomocniki =====

function zadEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

// dzisiejsza data liczona lokalnie (nie z serwera), RRRR-MM-DD
function zadTekstDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const zadDzis = () => zadTekstDaty(new Date());

function zadDodajDni(iso, n) {
  const [r, m, d] = iso.split('-').map(Number);
  return zadTekstDaty(new Date(r, m - 1, d + n));
}

// termin po ludzku: dziś, jutro, wczoraj, „14 gru” (z rokiem, gdy inny niż bieżący)
function zadOpisTerminu(iso) {
  if (!iso) return '';
  const dzis = zadDzis();
  if (iso === dzis) return 'dziś';
  if (iso === zadDodajDni(dzis, 1)) return 'jutro';
  if (iso === zadDodajDni(dzis, -1)) return 'wczoraj';
  const [r, m, d] = iso.split('-').map(Number);
  const opcje = { day: 'numeric', month: 'short' };
  if (r !== new Date().getFullYear()) opcje.year = 'numeric';
  return new Date(r, m - 1, d).toLocaleDateString('pl-PL', opcje);
}

const zadPoTerminie = (z) => !z.done && !!z.due_date && z.due_date < zadDzis();
const zadMoje = (z) => z.user_id === mojeId;
const zadSzerokiObok = () => zadUklad === 'obok' && ZAD_SZEROKI.matches;

// przycisk z tytułem (otwiera zadanie)
function zadTytulBtn(z) {
  const b = zadEl('button', 'btn zadTytulBtn');
  b.type = 'button';
  b.append(zadEl('span', 'zadTytul', z.title));
  b.onclick = () => otworzZadanie(z.id);
  return b;
}

// kliknięcie w kartę/wiersz poza przyciskami i polami też otwiera zadanie
function zadKlikOtwiera(e, z) {
  e.addEventListener('click', (ev) => {
    if (ev.target.closest('button, input, a, summary, label')) return;
    otworzZadanie(z.id);
  });
}

// termin, podzadania i autor (przy cudzych zadaniach)
function zadMeta(z) {
  const meta = zadEl('span', 'zadMeta');
  if (z.due_date) {
    const t = zadEl('span', 'zadTermin' + (zadPoTerminie(z) ? ' poTerminie' : ''), zadOpisTerminu(z.due_date));
    t.title = 'Termin: ' + z.due_date + (zadPoTerminie(z) ? ' (po terminie)' : '');
    meta.append(t);
  }
  const l = zadLicznik[z.id];
  if (l) {
    const p = zadEl('span', 'zadPodzadania', '☑ ' + l.zrobione + '/' + l.razem);
    p.title = 'Podzadania: ' + l.zrobione + ' z ' + l.razem;
    meta.append(p);
  }
  if (!zadMoje(z)) meta.append(zadEl('span', 'zadAutor', 'od: ' + (zadNazwy[z.user_id] || 'nieznany')));
  const tagi = zadTagi(z);
  if (tagi) meta.append(tagi);
  return meta;
}

// ===== KATEGORIE (tagi w kolumnie tasks.kategorie, sql/sekcje/zadania.sql) =====
// Zadanie może mieć kilka kategorii. Ustawia je właściciel (formularz i edycja),
// osoby w zadaniu widzą te same. Filtr: przyciski nad listą, działa we wszystkich widokach.
const ZAD_MAX_KATEGORII = 10;
const ZAD_MAX_DL_KATEGORII = 30;
const ZAD_BRAK_SQL = 'Kategorie zadań wymagają jednego polecenia SQL: uruchom sql/sekcje/zadania.sql w Supabase (SQL Editor). Zadanie zapisano bez kategorii.';
let zadFiltrKat = null;              // null = wszystkie, '' = bez kategorii, inaczej nazwa kategorii
let zadKatZwiniete = new Set();      // widok „Kategorie”: zwinięte grupy (do przeładowania strony)

const zadKategorie = (z) => (Array.isArray(z.kategorie) ? z.kategorie : []);

// "Praca, #dom;  praca" -> ['praca', 'dom']
function zadParsujKategorie(tekst) {
  const wynik = [];
  String(tekst || '').split(/[,;#]+/).forEach((k) => {
    const czysta = k.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, ZAD_MAX_DL_KATEGORII);
    if (czysta && !wynik.includes(czysta)) wynik.push(czysta);
  });
  return wynik.slice(0, ZAD_MAX_KATEGORII);
}

function zadWszystkieKategorie() {
  const zbior = new Set();
  zadDane.forEach((z) => zadKategorie(z).forEach((k) => zbior.add(k)));
  return [...zbior].sort((a, b) => a.localeCompare(b, 'pl'));
}

function zadPasujeDoFiltra(z) {
  if (zadFiltrKat === null) return true;
  if (zadFiltrKat === GW_FILTR) return gwJest('zadanie', z.id);   // „★ Z gwiazdką” (gwiazdki.js)
  if (zadFiltrKat === '') return zadKategorie(z).length === 0;
  return zadKategorie(z).includes(zadFiltrKat);
}

// błąd z bazy o brakującej kolumnie kategorie (nie uruchomiono sql/sekcje/zadania.sql)
function zadBrakKolumnyKat(error) {
  return !!error && /kategorie/i.test(error.message || '');
}

// wybór kategorii w filtrze; klik w już wybraną kategorię (np. w tag) wraca do „Wszystkie”
function zadWybierzKategorie(k, zFiltra) {
  zadFiltrKat = (!zFiltra && zadFiltrKat === k) ? null : k;
  rysujZadania();
  if (zFiltra) {
    const b = [...el('zadKategorie').querySelectorAll('.zadKatFiltr')]
      .find((x) => x.dataset.kat === zadKluczFiltra(k));
    if (b) b.focus();
  }
}

// tagi „#praca” przy zadaniu (klik filtruje listę)
function zadTagi(z) {
  const kat = zadKategorie(z);
  if (!kat.length) return null;
  const box = zadEl('span', 'zadTagi');
  kat.forEach((k) => {
    const b = zadEl('button', 'btn zadTag', '#' + k);
    b.type = 'button';
    b.dataset.kat = k;
    const wybrana = zadFiltrKat === k;
    b.setAttribute('aria-pressed', wybrana ? 'true' : 'false');
    b.title = wybrana ? 'Pokaż wszystkie zadania' : 'Pokaż tylko kategorię ' + k;
    b.onclick = (e) => {
      e.stopPropagation();
      zadWybierzKategorie(k, false);
    };
    box.append(b);
  });
  return box;
}

// data-kat przycisku filtra: '*' = Wszystkie, '★' = Z gwiazdką, inaczej nazwa kategorii ('' = bez)
const zadKluczFiltra = (k) => (k === null ? '*' : k === GW_FILTR ? '★' : k);

// przyciski nad listą: Wszystkie, ★ Z gwiazdką, każda kategoria, Bez kategorii (z licznikami)
function zadRysujFiltrKategorii() {
  const box = el('zadKategorie');
  const kategorie = zadWszystkieKategorie();
  const oznaczone = gwIle('zadanie', zadDane);
  if (zadFiltrKat === GW_FILTR ? !oznaczone : (zadFiltrKat && !kategorie.includes(zadFiltrKat))) zadFiltrKat = null;   // filtr zniknął
  box.replaceChildren();
  box.hidden = kategorie.length === 0 && !oznaczone;
  if (box.hidden) { zadFiltrKat = null; return; }

  const bez = zadDane.filter((z) => zadKategorie(z).length === 0).length;
  const przycisk = (klucz, nazwa, ile, klasa) => {
    const b = zadEl('button', 'btn zadKatFiltr' + (klasa ? ' ' + klasa : ''));
    b.type = 'button';
    b.dataset.kat = zadKluczFiltra(klucz);
    const wybrany = zadFiltrKat === klucz;
    b.classList.toggle('aktywna', wybrany);
    b.setAttribute('aria-pressed', wybrany ? 'true' : 'false');
    b.append(zadEl('span', 'zadKatNazwa', nazwa), zadEl('span', 'zadKatLicznik', String(ile)));
    b.onclick = () => zadWybierzKategorie(klucz, true);
    box.append(b);
  };
  przycisk(null, 'Wszystkie', zadDane.length, 'wszystkie');
  if (oznaczone) przycisk(GW_FILTR, '★ Z gwiazdką', oznaczone, 'gwFiltr');
  kategorie.forEach((k) => przycisk(k, '#' + k, zadDane.filter((z) => zadKategorie(z).includes(k)).length));
  if (bez && kategorie.length) przycisk('', 'Bez kategorii', bez, 'bezKategorii');
}

// ★ w tytule otwartego zadania (po prawej) i stan przycisku „Oznacz gwiazdką”
function zadRysujGwTytul() {
  const z = otwarteZadanie;
  if (!z) return;
  el('szTytul').textContent = z.title;
  const znak = gwZnak('zadanie', z.id);
  if (znak) el('szTytul').append(znak);
  gwUstawPrzycisk(el('szGwiazdkaBtn'), 'zadanie', z.id);
}


// pasek postępu podzadań (gdy zadanie je ma)
function zadPostep(z) {
  const l = zadLicznik[z.id];
  if (!l) return null;
  const p = zadEl('progress', 'zadPasek');
  p.max = l.razem;
  p.value = l.zrobione;
  p.setAttribute('aria-label', 'Podzadania: ' + l.zrobione + ' z ' + l.razem);
  return p;
}

// checkbox „zrobione”: zmienia tylko właściciel (jak edycja w szczegółach)
function zadCheckbox(z) {
  const cb = zadEl('input', 'zadCheck');
  cb.type = 'checkbox';
  cb.checked = !!z.done;
  cb.setAttribute('aria-label', (z.done ? 'Zrobione: ' : 'Oznacz jako zrobione: ') + z.title);
  if (!zadMoje(z)) {
    cb.disabled = true;
    cb.title = 'Stan zmienia tylko właściciel zadania';
  }
  cb.onchange = () => zadPrzelaczZrobione(z, cb.checked);
  return cb;
}

async function zadPrzelaczZrobione(z, zrobione) {
  const { error } = await db.from('tasks').update({ done: zrobione }).eq('id', z.id);
  if (error) { alert('Błąd: ' + error.message); rysujZadania(); return; }
  z.done = zrobione;
  rysujZadania();
  if (otwarteId === z.id) odswiezSzczegoly();
}

// klasy wspólne dla elementu zadania
function zadKlasy(bazowa, z) {
  return bazowa + (z.done ? ' zrobione' : '') + (zadPoTerminie(z) ? ' poTerminie' : '') + (otwarteId === z.id ? ' otwarte' : '');
}

// ====================== LISTA ZADAŃ ======================

async function wczytajZadania() {
  // RLS zwraca Twoje zadania i te, do których Cię dodano
  const { data: zadania, error } = await db.from('tasks').select('*')
    .order('created_at', { ascending: false });
  if (error) { alert('Błąd: ' + error.message); return; }

  // liczba podzadań i ukończonych (dla każdego zadania)
  const { data: podzadania } = await db.from('subtasks').select('task_id, done');
  const licznik = {};
  (podzadania || []).forEach((p) => {
    if (!licznik[p.task_id]) licznik[p.task_id] = { razem: 0, zrobione: 0 };
    licznik[p.task_id].razem++;
    if (p.done) licznik[p.task_id].zrobione++;
  });

  zadDane = zadania || [];
  zadLicznik = licznik;
  zadNazwy = await nazwyUzytkownikow(zadDane.map((z) => z.user_id));
  zadWczytano = true;
  rysujZadania();
  // nazwy załączników z opisów (widok kart pokazuje opis jako „📎 nazwa”)
  const zal = zadDane.flatMap((z) => zalIdy(z.description));
  if (zal.length) zalPobierzDane(zal, true).then(rysujZadania);
}

// rysuje wybrany wygląd z danych w pamięci (bez zapytania do bazy)
function rysujZadania() {
  const ul = el('listaZadan');
  const inne = el('zadWidoki');
  // fokus wraca na ten sam element po przerysowaniu (np. po odhaczeniu)
  const aktywny = document.activeElement;
  let fokus = null;
  if (aktywny && (ul.contains(aktywny) || inne.contains(aktywny))) {
    const nosnik = aktywny.closest('[data-id]');
    fokus = nosnik ? { id: nosnik.dataset.id, klasa: aktywny.classList[aktywny.classList.length - 1] } : null;
  }

  ul.innerHTML = '';
  inne.replaceChildren();
  inne.dataset.widok = zadWidok;
  ul.hidden = zadWidok !== 'lista';
  inne.hidden = zadWidok === 'lista';

  zadRysujFiltrKategorii();
  const dane = zadDane.filter(zadPasujeDoFiltra);

  if (dane.length === 0) {
    const tekst = zadDane.length === 0 ? 'Brak zadań.' : zadFiltrKat === GW_FILTR ? 'Brak zadań z gwiazdką.' : 'Brak zadań w tej kategorii.';
    if (zadWidok === 'lista') {
      const pusty = document.createElement('li');
      pusty.textContent = tekst;
      ul.append(pusty);
    } else {
      inne.append(zadEl('p', 'zadPusto', tekst));
    }
    return;
  }

  if (zadWidok === 'lista') dane.forEach((z) => ul.append(zbudujZadLi(z)));
  else if (zadWidok === 'karty') inne.append(zbudujZadKarty(dane));
  else if (zadWidok === 'kanban') inne.append(zbudujZadKanban(dane));
  else if (zadWidok === 'tabela') inne.append(zbudujZadTabele(dane));
  else if (zadWidok === 'kategorie') inne.append(zbudujZadKategorie(dane));
  else inne.append(zbudujZadTerminy(dane));

  if (fokus) {
    const cel = document.querySelector('#zadaniaLista [data-id="' + fokus.id + '"] .' + fokus.klasa);
    if (cel) cel.focus();
  }
}

// ===== Lista: dawny wygląd (tytuł | termin | podzadania | od kogo | Otwórz) =====
function zbudujZadLi(z) {
  const li = document.createElement('li');
  li.dataset.id = z.id;
  if (otwarteId === z.id) li.className = 'otwarte';

  const tytul = document.createElement(z.done ? 's' : 'b'); // <s> = przekreślenie, bez CSS
  tytul.textContent = z.title;

  let info = '';
  if (z.due_date) info += ' | termin: ' + z.due_date;
  const l = zadLicznik[z.id];
  if (l) info += ' | podzadania: ' + l.zrobione + '/' + l.razem;
  if (z.user_id !== mojeId) info += ' | od: ' + (zadNazwy[z.user_id] || 'nieznany');
  const opis = document.createElement('span');
  opis.textContent = info + ' ';

  const otworz = document.createElement('button');
  otworz.className = 'btn zadOtworz';
  otworz.textContent = 'Otwórz';
  otworz.onclick = () => otworzZadanie(z.id);

  li.append(tytul, opis);
  const tagi = zadTagi(z);
  if (tagi) li.append(tagi, ' ');
  li.append(otworz);
  const znak = gwZnak('zadanie', z.id);   // ★ po prawej (gwiazdki.js)
  if (znak) li.append(znak);
  return li;
}

// ===== Karty: tytuł, termin, postęp podzadań, początek opisu =====
function zbudujZadKarte(z) {
  const karta = zadEl('div', zadKlasy('zadKarta', z));
  karta.dataset.id = z.id;
  const gora = zadEl('div', 'zadKartaGora');
  gora.append(zadCheckbox(z), zadTytulBtn(z));
  const znak = gwZnak('zadanie', z.id);
  if (znak) gora.append(znak);
  karta.append(gora, zadMeta(z));
  const pasek = zadPostep(z);
  if (pasek) karta.append(pasek);
  if (z.description) karta.append(zadEl('div', 'zadOpis', zalTekst(z.description)));
  zadKlikOtwiera(karta, z);
  return karta;
}

function zbudujZadKarty(dane) {
  const box = zadEl('div', 'zadKarty');
  dane.forEach((z) => box.append(zbudujZadKarte(z)));
  return box;
}

// ===== Kanban: Do zrobienia / Zrobione, strzałka przenosi (tylko własne) =====
function zbudujZadKanban(dane) {
  const box = zadEl('div', 'zadKanban');
  [
    { stan: 'doZrobienia', tytul: 'Do zrobienia', lista: dane.filter((z) => !z.done) },
    { stan: 'zrobione', tytul: 'Zrobione', lista: dane.filter((z) => z.done) },
  ].forEach((k) => {
    const kolumna = zadEl('section', 'zadKolumna');
    kolumna.dataset.stan = k.stan;
    kolumna.setAttribute('aria-label', k.tytul);
    kolumna.append(zadEl('h4', 'zadKolumnaTytul', k.tytul + ' (' + k.lista.length + ')'));
    if (!k.lista.length) kolumna.append(zadEl('p', 'zadPusto', k.stan === 'zrobione' ? 'Nic jeszcze nie zrobiono.' : 'Wszystko zrobione ✓'));
    k.lista.forEach((z) => {
      const karta = zadEl('div', zadKlasy('zadKanbanKarta', z));
      karta.dataset.id = z.id;
      const gora = zadEl('div', 'zadKartaGora');
      gora.append(zadTytulBtn(z));
      const znak = gwZnak('zadanie', z.id);
      if (znak) gora.append(znak);
      if (zadMoje(z)) {
        const przenies = zadEl('button', 'btn zadPrzenies', z.done ? '←' : '→');
        przenies.type = 'button';
        przenies.title = z.done ? 'Przywróć do zrobienia' : 'Oznacz jako zrobione';
        przenies.setAttribute('aria-label', przenies.title + ': ' + z.title);
        przenies.onclick = () => zadPrzelaczZrobione(z, !z.done);
        if (z.done) gora.prepend(przenies); else gora.append(przenies);
      }
      karta.append(gora, zadMeta(z));
      const pasek = zadPostep(z);
      if (pasek) karta.append(pasek);
      zadKlikOtwiera(karta, z);
      kolumna.append(karta);
    });
    box.append(kolumna);
  });
  return box;
}

// ===== Tabela: ✓, Tytuł, Termin, Podzadania, Od kogo, Dodano; nagłówki sortują =====
const ZAD_KOLUMNY = [
  { kol: 'zrobione', tytul: '✓', klucz: (z) => (z.done ? '1' : '0') },
  { kol: 'tytul', tytul: 'Tytuł', klucz: (z) => (z.title || '').toLowerCase() },
  { kol: 'termin', tytul: 'Termin', klucz: (z) => z.due_date || '' },
  { kol: 'podzadania', tytul: 'Podzadania', klucz: (z) => {
    const l = zadLicznik[z.id];
    return l ? String(Math.round((l.zrobione / l.razem) * 1000)).padStart(4, '0') : '';
  } },
  { kol: 'autor', tytul: 'Od kogo', klucz: (z) => (zadMoje(z) ? '' : (zadNazwy[z.user_id] || '').toLowerCase()) },
  { kol: 'dodano', tytul: 'Dodano', klucz: (z) => z.created_at || '' },
];

function sortujZadania(dane) {
  const k = ZAD_KOLUMNY.find((c) => c.kol === zadSort.kol);
  if (!k) return dane;
  const kierunek = zadSort.rosnaco ? 1 : -1;
  return [...dane].sort((a, b) => {
    const ka = k.klucz(a);
    const kb = k.klucz(b);
    if (ka === '' && kb !== '') return 1;        // puste zawsze na końcu
    if (kb === '' && ka !== '') return -1;
    return ka.localeCompare(kb, 'pl') * kierunek;
  });
}

// klik w nagłówek: rosnąco, malejąco, potem od najnowszych
function sortujTabeleZadan(kol) {
  if (zadSort.kol !== kol) zadSort = { kol, rosnaco: true };
  else if (zadSort.rosnaco) zadSort.rosnaco = false;
  else zadSort = { kol: null, rosnaco: true };
  rysujZadania();
  const b = document.querySelector('#zadTabela th[data-kol="' + kol + '"] button');
  if (b) b.focus();
}

function zbudujZadTabele(dane) {
  const tabela = zadEl('table', 'zadTabela');
  tabela.id = 'zadTabela';
  const naglowek = document.createElement('tr');
  ZAD_KOLUMNY.forEach((c) => {
    const th = document.createElement('th');
    th.dataset.kol = c.kol;
    const aktywna = zadSort.kol === c.kol;
    th.setAttribute('aria-sort', aktywna ? (zadSort.rosnaco ? 'ascending' : 'descending') : 'none');
    const b = zadEl('button', 'btn zadSortuj', c.tytul + (aktywna ? (zadSort.rosnaco ? ' ▲' : ' ▼') : ''));
    b.type = 'button';
    if (c.kol === 'zrobione') b.setAttribute('aria-label', 'Sortuj po stanie (zrobione)');
    b.onclick = () => sortujTabeleZadan(c.kol);
    th.append(b);
    naglowek.append(th);
  });
  const thead = document.createElement('thead');
  thead.append(naglowek);
  const tbody = document.createElement('tbody');
  sortujZadania(dane).forEach((z) => {
    const tr = zadEl('tr', zadKlasy('zadWierszTabeli', z));
    tr.dataset.id = z.id;
    const komorka = (klasa, ...dzieci) => {
      const td = zadEl('td', klasa);
      td.append(...dzieci);
      tr.append(td);
      return td;
    };
    komorka('zadTabCheck', zadCheckbox(z));
    komorka('zadTabTytul', ...[zadTytulBtn(z), gwZnak('zadanie', z.id)].filter(Boolean));
    const termin = komorka('zadTermin' + (zadPoTerminie(z) ? ' poTerminie' : ''), zadOpisTerminu(z.due_date));
    if (z.due_date) termin.title = z.due_date;
    const l = zadLicznik[z.id];
    komorka('zadPodzadania', l ? l.zrobione + '/' + l.razem : '');
    komorka('zadAutor', zadMoje(z) ? 'Ty' : (zadNazwy[z.user_id] || 'nieznany'));
    komorka('zadData', z.created_at ? new Date(z.created_at).toLocaleDateString('pl-PL') : '');
    zadKlikOtwiera(tr, z);
    tbody.append(tr);
  });
  tabela.append(thead, tbody);
  return tabela;
}

// ===== Grupy po terminie: Po terminie, Dziś, Ten tydzień, Później, Bez terminu, Zrobione (zwinięte) =====
function zadGrupy(dane) {
  const dzis = zadDzis();
  const dzienTygodnia = (new Date().getDay() + 6) % 7;          // pn = 0
  const niedziela = zadDodajDni(dzis, 6 - dzienTygodnia);
  const grupy = [
    { klucz: 'poTerminie', tytul: 'Po terminie', lista: [] },
    { klucz: 'dzis', tytul: 'Dziś', lista: [] },
    { klucz: 'tydzien', tytul: 'Ten tydzień', lista: [] },
    { klucz: 'pozniej', tytul: 'Później', lista: [] },
    { klucz: 'bezTerminu', tytul: 'Bez terminu', lista: [] },
    { klucz: 'zrobione', tytul: 'Zrobione', lista: [] },
  ];
  const g = Object.fromEntries(grupy.map((x) => [x.klucz, x.lista]));
  dane.forEach((z) => {
    if (z.done) g.zrobione.push(z);
    else if (!z.due_date) g.bezTerminu.push(z);
    else if (z.due_date < dzis) g.poTerminie.push(z);
    else if (z.due_date === dzis) g.dzis.push(z);
    else if (z.due_date <= niedziela) g.tydzien.push(z);
    else g.pozniej.push(z);
  });
  // w grupach z terminem: od najbliższego
  ['poTerminie', 'tydzien', 'pozniej'].forEach((k) => g[k].sort((a, b) => a.due_date.localeCompare(b.due_date)));
  return grupy.filter((x) => x.lista.length);
}

function zbudujZadWiersz(z) {
  const li = zadEl('li', zadKlasy('zadWiersz', z));
  li.dataset.id = z.id;
  li.append(zadCheckbox(z), zadTytulBtn(z), zadMeta(z));
  const znak = gwZnak('zadanie', z.id);
  if (znak) li.append(znak);
  zadKlikOtwiera(li, z);
  return li;
}

function zbudujZadTerminy(dane) {
  const box = zadEl('div', 'zadTerminy');
  zadGrupy(dane).forEach((gr) => {
    const zwijana = gr.klucz === 'zrobione';
    const sekcja = zadEl(zwijana ? 'details' : 'section', 'zadGrupa');
    sekcja.dataset.grupa = gr.klucz;
    const tytul = zadEl(zwijana ? 'summary' : 'h4', 'zadGrupaTytul', gr.tytul + ' (' + gr.lista.length + ')');
    const ul = zadEl('ul', 'zadGrupaLista');
    gr.lista.forEach((z) => ul.append(zbudujZadWiersz(z)));
    sekcja.append(tytul, ul);
    box.append(sekcja);
  });
  return box;
}

// ===== Grupy po kategoriach: każda kategoria (alfabetycznie), Bez kategorii; grupy zwijane =====
// Zadanie z kilkoma kategoriami jest w każdej z nich. W grupie: niezrobione od najbliższego
// terminu (bez terminu na końcu), potem zrobione.
function zbudujZadKategorie(dane) {
  const box = zadEl('div', 'zadKategorieWidok');
  const grupy = zadWszystkieKategorie()
    .map((k) => ({ klucz: k, tytul: '#' + k, lista: dane.filter((z) => zadKategorie(z).includes(k)) }));
  grupy.push({ klucz: '', tytul: 'Bez kategorii', lista: dane.filter((z) => zadKategorie(z).length === 0) });
  const kolejnosc = (a, b) => {
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;
    if (!a.done && (a.due_date || '') !== (b.due_date || '')) {
      if (!a.due_date) return 1;
      if (!b.due_date) return -1;
      return a.due_date.localeCompare(b.due_date);
    }
    return 0;
  };
  grupy.filter((g) => g.lista.length).forEach((g) => {
    const sekcja = zadEl('details', 'zadGrupa zadKatGrupa' + (g.klucz === '' ? ' bezKategorii' : ''));
    sekcja.dataset.kat = g.klucz;
    sekcja.open = !zadKatZwiniete.has(g.klucz);
    const zrobione = g.lista.filter((z) => z.done).length;
    const tytul = zadEl('summary', 'zadGrupaTytul', g.tytul + ' (' + g.lista.length + ')');
    if (zrobione) tytul.append(zadEl('span', 'zadKatZrobione', ' · zrobione ' + zrobione));
    const ul = zadEl('ul', 'zadGrupaLista');
    [...g.lista].sort(kolejnosc).forEach((z) => ul.append(zbudujZadWiersz(z)));
    sekcja.append(tytul, ul);
    sekcja.addEventListener('toggle', () => {
      if (sekcja.open) zadKatZwiniete.delete(g.klucz); else zadKatZwiniete.add(g.klucz);
    });
    box.append(sekcja);
  });
  return box;
}

// ===== układ strony i panele =====

// które części widać: lista, szczegóły, podpowiedź „wybierz zadanie”
function zadPokazPanele() {
  const obok = zadSzerokiObok();
  const otwarte = otwarteId !== null;
  el('zadania').dataset.uklad = zadUklad;
  el('zadania').classList.toggle('zadObok', obok);
  el('zadaniaLista').hidden = otwarte && !obok;
  el('zadanieSzczegoly').hidden = !otwarte;
  el('zadWybierz').hidden = !obok || otwarte;
  el('zamknijZadanie').textContent = obok ? '✕ Zamknij' : '← Wróć do listy';
  // formularz: na stałe tylko w obecnym układzie, w pozostałych w okienku (+ Zadanie)
  const wOknie = el('zadOkno').open;
  el('zadFormularz').hidden = zadUklad !== 'klasyczny' && !wOknie;
  el('zadNowyBtn').hidden = zadUklad === 'klasyczny';
}

function zadOtworzOkno() {
  const okno = el('zadOkno');
  if (okno.open) return;
  const formularz = el('zadFormularz');
  el('zadOknoTresc').append(formularz);
  formularz.hidden = false;
  okno.showModal();
  el('zadanieTytul').focus();
}

function zadZamknijOkno() {
  const okno = el('zadOkno');
  if (!okno.open) return;
  okno.close();
  zadPoZamknieciuOkna();   // od razu, bo zdarzenie „close” przychodzi z opóźnieniem
}

// po zamknięciu okienka formularz wraca na swoje miejsce pod paskiem
// (wołane z zadZamknijOkno i ze zdarzenia „close” po Esc; drugie wywołanie nic nie zmienia)
function zadPoZamknieciuOkna() {
  const formularz = el('zadFormularz');
  if (el('zadPasek').nextElementSibling === formularz) return;
  el('zadPasek').after(formularz);
  zadPokazPanele();
  if (!el('zadNowyBtn').hidden) el('zadNowyBtn').focus();
}

// ===== przyciski Widok ▾ i Układ ▾ (wspólna obsługa menu) =====

const ZAD_MENU = {
  widok: { box: 'zadWidok', btn: 'zadWidokBtn', menu: 'zadWidokMenu', ikona: 'zadWidokIkona', znaki: ZAD_WIDOK_ZNAK, wartosc: () => zadWidok },
  uklad: { box: 'zadUklad', btn: 'zadUkladBtn', menu: 'zadUkladMenu', ikona: 'zadUkladIkona', znaki: ZAD_UKLAD_ZNAK, wartosc: () => zadUklad },
};

function pokazWybraneZadan() {
  Object.values(ZAD_MENU).forEach((m) => {
    el(m.ikona).textContent = m.znaki[m.wartosc()];
    el(m.menu).querySelectorAll('.zadMenuOpcja').forEach((o) => {
      const wybrany = o.dataset.wartosc === m.wartosc();
      o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
      o.classList.toggle('aktywna', wybrany);
      o.querySelector('.zadMenuWybrany').textContent = wybrany ? ' ✓' : '';
    });
  });
}

function otworzMenuZadan(rodzaj) {
  Object.keys(ZAD_MENU).forEach((k) => { if (k !== rodzaj) zamknijMenuZadan(k, false); });
  const m = ZAD_MENU[rodzaj];
  el(m.menu).hidden = false;
  el(m.btn).setAttribute('aria-expanded', 'true');
  const wybrany = el(m.menu).querySelector('.zadMenuOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuZadan(rodzaj, wrocFokus) {
  const m = ZAD_MENU[rodzaj];
  if (el(m.menu).hidden) return;
  el(m.menu).hidden = true;
  el(m.btn).setAttribute('aria-expanded', 'false');
  if (wrocFokus) el(m.btn).focus();
}

function ustawWidokZadan(widok) {
  if (!ZAD_WIDOKI.includes(widok)) return;
  zadWidok = widok;
  try { localStorage.setItem(ZAD_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybraneZadan();
  zamknijMenuZadan('widok', true);
  rysujZadania();
}

function ustawUkladZadan(uklad) {
  if (!ZAD_UKLADY.includes(uklad)) return;
  zadUklad = uklad;
  try { localStorage.setItem(ZAD_UKLAD_KLUCZ, uklad); } catch (e) { /* tylko do przeładowania */ }
  pokazWybraneZadan();
  zamknijMenuZadan('uklad', true);
  zadPokazPanele();
}

// podpięcie zdarzeń paska, menu i okienka (HTML jest w app.html)
(function () {
  if (!el('zadPasek')) { console.error('Brak #zadPasek w app.html'); return; }
  pokazWybraneZadan();
  zadPokazPanele();
  ZAD_SZEROKI.addEventListener('change', zadPokazPanele);

  Object.entries(ZAD_MENU).forEach(([rodzaj, m]) => {
    const menu = el(m.menu);
    const ustaw = rodzaj === 'widok' ? ustawWidokZadan : ustawUkladZadan;
    el(m.btn).addEventListener('click', () => (menu.hidden ? otworzMenuZadan(rodzaj) : zamknijMenuZadan(rodzaj, true)));
    el(m.btn).addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); otworzMenuZadan(rodzaj); }
    });
    menu.querySelectorAll('.zadMenuOpcja').forEach((o) => o.addEventListener('click', () => ustaw(o.dataset.wartosc)));
    menu.addEventListener('keydown', (e) => {
      const opcje = [...menu.querySelectorAll('.zadMenuOpcja')];
      const i = opcje.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); zamknijMenuZadan(rodzaj, true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
      else if (e.key === 'Tab') zamknijMenuZadan(rodzaj, false);
    });
    document.addEventListener('click', (e) => { if (!el(m.box).contains(e.target)) zamknijMenuZadan(rodzaj, false); });
  });

  // okienko dodawania: + Zadanie, Anuluj, klik w tło, Esc (sam dialog)
  const okno = el('zadOkno');
  el('zadNowyBtn').addEventListener('click', zadOtworzOkno);
  el('zadOknoAnuluj').addEventListener('click', zadZamknijOkno);
  okno.addEventListener('click', (e) => { if (e.target === okno) zadZamknijOkno(); });
  okno.addEventListener('close', zadPoZamknieciuOkna);

  // Enter w tytule, terminie albo kategoriach i Ctrl+Enter w opisie dodaje zadanie
  ['zadanieTytul', 'zadanieTermin', 'zadanieKat'].forEach((id) => el(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); dodajZadanie(); }
  }));
  el('zadanieOpis').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); dodajZadanie(); }
  });

  // lista istniejących kategorii pod polem (kategorie.js)
  katPodepnij('zadanieKat', zadWszystkieKategorie);
  katPodepnij('edKat', zadWszystkieKategorie);
})();

async function dodajZadanie() {
  const tytul = el('zadanieTytul').value.trim();
  if (!tytul) return;
  await zalGotowe();   // pliki wrzucone w opis muszą się dosłać

  const opis = el('zadanieOpis').value;
  const nowe = {
    title: tytul,
    description: opis,
    due_date: el('zadanieTermin').value || null
  };
  const kategorie = zadParsujKategorie(el('zadanieKat').value);
  if (kategorie.length) nowe.kategorie = kategorie;   // bez kategorii działa też bez sql/sekcje/zadania.sql
  let { data, error } = await db.from('tasks').insert(nowe).select('id').single();
  if (error && nowe.kategorie && zadBrakKolumnyKat(error)) {
    delete nowe.kategorie;
    ({ data, error } = await db.from('tasks').insert(nowe).select('id').single());
    if (!error) alert(ZAD_BRAK_SQL);
  }
  if (error) { alert('Błąd: ' + error.message); return; }
  await zalPrzypisz(opis, 'zadanie', data.id);
  await gwPoUtworzeniu('zadanieGw', 'zadanie', data.id);   // ★ przy tytule (gwiazdki.js)

  el('zadanieTytul').value = '';
  el('zadanieOpis').value = '';
  el('zadanieTermin').value = '';
  el('zadanieKat').value = '';
  zadZamknijOkno();
  wczytajZadania();
}

// ====================== SZCZEGÓŁY ZADANIA ======================

async function otworzZadanie(id) {
  if (zadEdycja) zadKoniecEdycji();
  otwarteId = id;
  zadPokazPanele();
  if (zadWczytano) rysujZadania();   // podświetlenie otwartego na liście (układ obok)
  await odswiezSzczegoly();
}

function zamknijZadanie() {
  if (zadEdycja) zadKoniecEdycji();
  otwarteId = null;
  otwarteZadanie = null;
  zadPokazPanele();
  wczytajZadania();
}

async function odswiezSzczegoly() {
  const { data, error } = await db.from('tasks').select('*').eq('id', otwarteId).single();
  if (error) {
    alert('Nie udało się wczytać zadania (może zostało usunięte albo straciłeś do niego dostęp).');
    zamknijZadanie();
    return;
  }
  otwarteZadanie = data;
  // lista obok widzi od razu nowy tytuł, termin i stan
  const iLista = zadDane.findIndex((z) => z.id === data.id);
  if (iLista >= 0) { zadDane[iLista] = data; rysujZadania(); }
  const wlasciciel = data.user_id === mojeId;
  const nazwy = await nazwyUzytkownikow([data.user_id]);

  zadRysujGwTytul();   // tytuł z ★ i przycisk „Oznacz gwiazdką”
  el('szInfo').textContent =
    'Właściciel: ' + (nazwy[data.user_id] || 'nieznany') +
    ' | Termin: ' + (data.due_date || 'brak') +
    ' | Status: ' + (data.done ? 'zrobione' : 'w toku');
  const tagi = zadTagi(data);
  el('szKategorie').replaceChildren(...(tagi ? [tagi] : []));
  el('szKategorie').hidden = !tagi;
  // wydarzenia z kalendarza, do których przypięto to zadanie (kalendarz.js, sql/kalendarz/kalendarz_zadania.sql)
  if (typeof kalRysujWydarzeniaZadania === 'function') kalRysujWydarzeniaZadania(el('szWydarzenia'), data.id);
  zalRenderuj(el('szOpis'), data.description || '(brak opisu)');   // tekst z plikami i zdjęciami

  // edycja (przycisk ✎ Edytuj w rogu pola) i dodawanie osób tylko dla właściciela
  if (!wlasciciel && zadEdycja) zadKoniecEdycji();
  el('szEdytujBtn').hidden = !wlasciciel || zadEdycja;
  el('szArchiwizujBtn').hidden = !wlasciciel || !data.done;
  el('szDodajCzlonka').hidden = !wlasciciel;

  await Promise.all([wczytajCzlonkow(), wczytajPodzadania(), wczytajKomentarze()]);
}

// ===== EDYCJA W POLU ZADANIA =====
// Podgląd (#szWidok) i formularz (#szEdycja) są w tym samym polu #szSzczegolyCon;
// „✎ Edytuj” w prawym dolnym rogu przełącza na formularz.
let zadEdycja = false;

function zadEdytuj() {
  const z = otwarteZadanie;
  if (!z || z.user_id !== mojeId) return;
  el('edTytul').value = z.title;
  el('edOpis').value = z.description || '';
  el('edTermin').value = z.due_date || '';
  el('edGotowe').checked = !!z.done;
  el('edKat').value = zadKategorie(z).join(', ');
  zadEdycja = true;
  el('szWidok').hidden = true;
  el('szEdytujBtn').hidden = true;
  el('szEdycja').hidden = false;
  el('edTytul').focus();
}

function zadKoniecEdycji() {
  zadEdycja = false;
  el('szEdycja').hidden = true;
  el('szWidok').hidden = false;
  const z = otwarteZadanie;
  el('szEdytujBtn').hidden = !z || z.user_id !== mojeId;
}

// Enter w tytule, terminie i kategoriach oraz Ctrl+Enter w opisie zapisują, Esc anuluje
(function zadPodepnijEdycje() {
  const pole = el('szEdycja');
  if (!pole) return;
  pole.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.querySelector('dialog[open]')) return;   // np. okienko linku
      e.preventDefault();
      zadKoniecEdycji();
      el('szEdytujBtn').focus();
    } else if (e.key === 'Enter' && !e.target.closest('.zalEdytor') &&   // edytor opisu sam przesyła Ctrl+Enter do #edOpis
               (e.target.id === 'edTytul' || e.target.id === 'edTermin' || e.target.id === 'edKat' || e.ctrlKey)) {
      e.preventDefault();
      zapiszZadanie();
    }
  });
})();

async function zapiszZadanie() {
  const tytul = el('edTytul').value.trim();
  if (!tytul) { alert('Tytuł nie może być pusty.'); return; }
  await zalGotowe();

  const stary = (otwarteZadanie && otwarteZadanie.description) || '';
  const opis = el('edOpis').value;
  const zmiany = {
    title: tytul,
    description: opis,
    due_date: el('edTermin').value || null,
    done: el('edGotowe').checked
  };
  // kategorie wysyłane, gdy kolumna istnieje (select * ją zwraca) albo coś wpisano
  const kategorie = zadParsujKategorie(el('edKat').value);
  if ((otwarteZadanie && 'kategorie' in otwarteZadanie) || kategorie.length) zmiany.kategorie = kategorie;
  let { error } = await db.from('tasks').update(zmiany).eq('id', otwarteId);
  if (error && 'kategorie' in zmiany && zadBrakKolumnyKat(error)) {
    delete zmiany.kategorie;
    ({ error } = await db.from('tasks').update(zmiany).eq('id', otwarteId));
    if (!error) alert(ZAD_BRAK_SQL.replace('Zadanie zapisano', 'Zmiany zapisano'));
  }
  if (error) { alert('Błąd: ' + error.message); return; }
  await zalPrzypisz(opis, 'zadanie', otwarteId);
  await zalUsunZbedne(stary, opis);   // pliki usunięte z opisu znikają też z Storage

  zadKoniecEdycji();
  odswiezSzczegoly();
}

// usunięcie = przeniesienie do archiwum (archiwum.js): podzadania, komentarze, pliki i osoby zostają do przywrócenia
async function usunZadanie() {
  if (otwarteId === null) return;
  await arPrzenies('zadanie', otwarteId, async () => { zamknijZadanie(); });
}

// „Archiwizuj” przy zrobionym własnym zadaniu: to samo co usunięcie, z innym pytaniem w przycisku
async function zadArchiwizuj() {
  if (otwarteId === null) return;
  await arPrzenies('zadanie', otwarteId, async () => { zamknijZadanie(); });
}

// ====================== UŻYTKOWNICY W ZADANIU ======================

async function wczytajCzlonkow() {
  const { data, error } = await db.from('task_members').select('*').eq('task_id', otwarteId);
  if (error) { alert('Błąd: ' + error.message); return; }

  const jestemWlascicielem = otwarteZadanie.user_id === mojeId;
  const nazwy = await nazwyUzytkownikow([otwarteZadanie.user_id, ...data.map((m) => m.user_id)]);

  const lista = el('szCzlonkowie');
  lista.innerHTML = '';

  const wl = document.createElement('li');
  wl.textContent = (nazwy[otwarteZadanie.user_id] || 'nieznany') + ' (właściciel)';
  lista.append(wl);

  data.forEach((m) => {
    const li = document.createElement('li');
    li.append((nazwy[m.user_id] || 'nieznany') + ' ');

    const toJa = m.user_id === mojeId;
    if (jestemWlascicielem || toJa) {
      const b = document.createElement('button');
      b.className = 'btn-usun';
      b.textContent = toJa && !jestemWlascicielem ? 'Opuść zadanie' : 'Usuń z zadania';
      b.onclick = async () => {
        const { error: e } = await db.from('task_members').delete()
          .eq('task_id', otwarteId).eq('user_id', m.user_id);
        if (e) { alert('Błąd: ' + e.message); return; }
        if (toJa && !jestemWlascicielem) zamknijZadanie(); else wczytajCzlonkow();
      };
      li.append(b);
    }
    lista.append(li);
  });
}

async function dodajCzlonka() {
  const nazwa = el('czlonekNazwa').value.trim();
  if (!nazwa) return;

  const { data: profil, error: e1 } = await db.from('profiles')
    .select('user_id, username').eq('username_lower', nazwa.toLowerCase()).maybeSingle();
  if (e1) { alert('Błąd: ' + e1.message); return; }
  if (!profil) { alert('Nie znaleziono użytkownika o takiej nazwie.'); return; }
  if (profil.user_id === mojeId) { alert('Jesteś już właścicielem tego zadania.'); return; }

  const { error } = await db.from('task_members').insert({ task_id: otwarteId, user_id: profil.user_id });
  if (error) {
    alert(error.code === '23505' ? 'Ten użytkownik już ma dostęp do zadania.' : 'Błąd: ' + error.message);
    return;
  }
  el('czlonekNazwa').value = '';
  wczytajCzlonkow();
}

// ====================== PODZADANIA ======================

// Pięć widoków (przycisk Widok ▾, wybór zapamiętany w przeglądarce): checklista z paskiem postępu,
// karty z opisem, kanban (Do zrobienia / Zrobione), tabela z sortowaniem i klasyczny (dawny wygląd z <details>).
const POD_WIDOKI = ['checklista', 'karty', 'kanban', 'tabela', 'klasyczny'];   // kolejność jak w menu
const POD_WIDOK_KLUCZ = 'zenithWidokPodzadan';
const POD_WIDOK_ZNAK = { checklista: '☑', karty: '▤', kanban: '▥', tabela: '▦', klasyczny: '☰' };
let podWidok = 'checklista';
try {
  const zapisanyWidok = localStorage.getItem(POD_WIDOK_KLUCZ);
  if (POD_WIDOKI.includes(zapisanyWidok)) podWidok = zapisanyWidok;
} catch (e) { /* brak localStorage: zostaje checklista */ }
let podDane = [];                         // podzadania otwartego zadania
let podRozwiniete = new Set();            // checklista: id z rozwiniętym opisem (przetrwa odświeżenie)
let podSort = { kol: null, rosnaco: true };   // tabela: null = kolejność dodania

async function wczytajPodzadania() {
  const { data, error } = await db.from('subtasks').select('*')
    .eq('task_id', otwarteId).order('created_at');
  if (error) { alert('Błąd: ' + error.message); return; }
  podDane = data || [];
  rysujPodzadania();
}

function rysujPodzadania() {
  const zrobione = podDane.filter((s) => s.done).length;
  const procent = podDane.length ? Math.round((zrobione / podDane.length) * 100) : 0;
  el('szPostep').textContent = podDane.length
    ? 'Ukończono ' + zrobione + ' z ' + podDane.length + ' (' + procent + '%)'
    : 'Brak podzadań.';
  const pasek = el('podPasek');
  pasek.hidden = podWidok !== 'checklista' || !podDane.length;
  pasek.max = Math.max(podDane.length, 1);
  pasek.value = zrobione;
  pasek.setAttribute('aria-label', 'Postęp podzadań: ' + procent + '%');
  // licznik podzadań na liście zadań bez ponownego zapytania
  if (zadWczytano && otwarteId !== null) {
    if (podDane.length) zadLicznik[otwarteId] = { razem: podDane.length, zrobione };
    else delete zadLicznik[otwarteId];
    rysujZadania();
  }

  const lista = el('szPodzadania');
  lista.innerHTML = '';
  lista.dataset.widok = podWidok;
  if (!podDane.length) return;
  if (podWidok === 'kanban') { lista.append(...zbudujPodKanban(podDane)); return; }
  if (podWidok === 'tabela') { lista.append(zbudujPodTabele(podDane)); return; }
  if (podWidok === 'klasyczny') {
    const ul = document.createElement('ul');
    ul.className = 'podKlasyczna';
    podDane.forEach((s) => ul.append(zbudujPodKlasyczne(s)));
    lista.append(ul);
    return;
  }
  const budowniczy = podWidok === 'karty' ? zbudujPodKarte : zbudujPodWiersz;
  podDane.forEach((s) => lista.append(budowniczy(s)));
}

// ===== wspólne części =====

async function przelaczPodzadanie(s, zrobione) {
  const { error } = await db.from('subtasks').update({ done: zrobione }).eq('id', s.id);
  if (error) alert('Błąd: ' + error.message);
  wczytajPodzadania();
}

async function edytujPodzadanie(s) {
  const nowyTytul = prompt('Tytuł podzadania:', s.title);
  if (nowyTytul === null) return;
  const nowyOpis = prompt('Opis podzadania:', s.description || '');
  if (nowyOpis === null) return;
  if (!nowyTytul.trim()) { alert('Tytuł nie może być pusty.'); return; }
  const { error } = await db.from('subtasks')
    .update({ title: nowyTytul.trim(), description: nowyOpis }).eq('id', s.id);
  if (error) alert('Błąd: ' + error.message);
  wczytajPodzadania();
}

function checkboxPodzadania(s) {
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.className = 'podCheck';
  cb.checked = !!s.done;
  cb.setAttribute('aria-label', 'Zrobione: ' + s.title);
  cb.onchange = () => przelaczPodzadanie(s, cb.checked);
  return cb;
}

function podElement(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

function podData(s) {
  return s.created_at ? new Date(s.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }) : '';
}

// ⋮ z małym menu: Edytuj i Usuń (jedno menu otwarte naraz; Esc i klik obok zamykają)
function akcjePodzadania(s) {
  const kontener = podElement('span', 'podAkcje');
  const btn = podElement('button', 'btn podMenuBtn', '⋮');
  btn.type = 'button';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', 'Opcje podzadania: ' + s.title);
  const menu = podElement('span', 'podMenu');
  menu.hidden = true;
  const edytuj = podElement('button', 'btn', 'Edytuj');
  edytuj.type = 'button';
  edytuj.onclick = () => { zamknijMenuPodzadan(); edytujPodzadanie(s); };
  menu.append(edytuj, przyciskUsun('subtasks', s.id, wczytajPodzadania));
  btn.onclick = () => {
    const bylo = !menu.hidden;
    zamknijMenuPodzadan();
    if (bylo) return;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    edytuj.focus();
  };
  kontener.append(btn, menu);
  return kontener;
}

function zamknijMenuPodzadan(wrocFokus) {
  document.querySelectorAll('#szPodzadania .podMenu:not([hidden])').forEach((m) => {
    m.hidden = true;
    const btn = m.parentElement.querySelector('.podMenuBtn');
    btn.setAttribute('aria-expanded', 'false');
    if (wrocFokus) btn.focus();
  });
}

// ===== Checklista: wiersz z checkboxem, tytułem (rozwija opis) i ⋮ =====
function zbudujPodWiersz(s) {
  const wiersz = podElement('div', 'podWiersz' + (s.done ? ' zrobione' : ''));
  wiersz.dataset.id = s.id;
  const glowna = podElement('div', 'podWierszGlowny');
  let tytul;
  if (s.description) {
    const otwarty = podRozwiniete.has(s.id);
    tytul = podElement('button', 'btn podTytulBtn');
    tytul.type = 'button';
    tytul.setAttribute('aria-expanded', otwarty ? 'true' : 'false');
    tytul.append(podElement('span', 'podStrzalka', otwarty ? '▾' : '▸'), podElement('span', 'podTytul', s.title));
    tytul.onclick = () => {
      if (podRozwiniete.has(s.id)) podRozwiniete.delete(s.id); else podRozwiniete.add(s.id);
      rysujPodzadania();
      const nowy = document.querySelector('#szPodzadania .podWiersz[data-id="' + s.id + '"] .podTytulBtn');
      if (nowy) nowy.focus();
    };
  } else {
    tytul = podElement('span', 'podTytul', s.title);
  }
  glowna.append(checkboxPodzadania(s), tytul, akcjePodzadania(s));
  wiersz.append(glowna);
  if (s.description && podRozwiniete.has(s.id)) {
    const opis = podElement('div', 'podOpis');
    zalRenderuj(opis, s.description);   // z klikalnymi linkami
    wiersz.append(opis);
  }
  return wiersz;
}

// ===== Karty: opis widoczny od razu =====
function zbudujPodKarte(s) {
  const karta = podElement('div', 'podKarta' + (s.done ? ' zrobione' : ''));
  karta.dataset.id = s.id;
  const gora = podElement('div', 'podKartaGora');
  gora.append(checkboxPodzadania(s), podElement('span', 'podTytul', s.title), akcjePodzadania(s));
  const opis = podElement('div', 'podOpis' + (s.description ? '' : ' pusty'));
  zalRenderuj(opis, s.description || '(brak opisu)');
  karta.append(gora, opis, podElement('span', 'podData', 'dodano ' + podData(s)));
  return karta;
}

// ===== Kanban: Do zrobienia / Zrobione, strzałka przenosi =====
function zbudujPodKanban(dane) {
  return [
    { stan: 'doZrobienia', tytul: 'Do zrobienia', lista: dane.filter((s) => !s.done) },
    { stan: 'zrobione', tytul: 'Zrobione', lista: dane.filter((s) => s.done) },
  ].map((k) => {
    const kolumna = podElement('section', 'podKolumna');
    kolumna.dataset.stan = k.stan;
    kolumna.setAttribute('aria-label', k.tytul);
    kolumna.append(podElement('h4', 'podKolumnaTytul', k.tytul + ' (' + k.lista.length + ')'));
    if (!k.lista.length) kolumna.append(podElement('p', 'podPusto', k.stan === 'zrobione' ? 'Nic jeszcze nie zrobiono.' : 'Wszystko zrobione ✓'));
    k.lista.forEach((s) => {
      const karta = podElement('div', 'podKanbanKarta' + (s.done ? ' zrobione' : ''));
      karta.dataset.id = s.id;
      const gora = podElement('div', 'podKartaGora');
      const przenies = podElement('button', 'btn podPrzenies', s.done ? '←' : '→');
      przenies.type = 'button';
      przenies.setAttribute('aria-label', (s.done ? 'Przywróć do zrobienia: ' : 'Oznacz jako zrobione: ') + s.title);
      przenies.title = s.done ? 'Przywróć do zrobienia' : 'Oznacz jako zrobione';
      przenies.onclick = () => przelaczPodzadanie(s, !s.done);
      if (s.done) gora.append(przenies, podElement('span', 'podTytul', s.title), akcjePodzadania(s));
      else gora.append(podElement('span', 'podTytul', s.title), przenies, akcjePodzadania(s));
      karta.append(gora);
      if (s.description) {
        const opis = podElement('div', 'podOpis podOpisSkrot');
        zalRenderuj(opis, s.description);
        karta.append(opis);
      }
      kolumna.append(karta);
    });
    return kolumna;
  });
}

// ===== Tabela: ✓, Tytuł, Opis, Dodano, ⋮; nagłówki sortują =====
const POD_KOLUMNY = [
  { kol: 'zrobione', tytul: '✓', klucz: (s) => (s.done ? '1' : '0') },
  { kol: 'tytul', tytul: 'Tytuł', klucz: (s) => (s.title || '').toLowerCase() },
  { kol: 'opis', tytul: 'Opis', klucz: (s) => (s.description || '').toLowerCase() },
  { kol: 'dodano', tytul: 'Dodano', klucz: (s) => s.created_at || '' },
];

function sortujPodzadania(dane) {
  const k = POD_KOLUMNY.find((c) => c.kol === podSort.kol);
  if (!k) return dane;
  const kierunek = podSort.rosnaco ? 1 : -1;
  return [...dane].sort((a, b) => {
    const ka = k.klucz(a);
    const kb = k.klucz(b);
    if (ka === '' && kb !== '') return 1;        // puste zawsze na końcu
    if (kb === '' && ka !== '') return -1;
    return ka.localeCompare(kb, 'pl') * kierunek;
  });
}

// klik w nagłówek: rosnąco, malejąco, potem kolejność dodania
function sortujTabelePodzadan(kol) {
  if (podSort.kol !== kol) podSort = { kol, rosnaco: true };
  else if (podSort.rosnaco) podSort.rosnaco = false;
  else podSort = { kol: null, rosnaco: true };
  rysujPodzadania();
  const b = document.querySelector('#podTabela th[data-kol="' + kol + '"] button');
  if (b) b.focus();
}

function zbudujPodTabele(dane) {
  const tabela = podElement('table', 'podTabela');
  tabela.id = 'podTabela';
  const naglowek = document.createElement('tr');
  POD_KOLUMNY.forEach((c) => {
    const th = document.createElement('th');
    th.dataset.kol = c.kol;
    const aktywna = podSort.kol === c.kol;
    th.setAttribute('aria-sort', aktywna ? (podSort.rosnaco ? 'ascending' : 'descending') : 'none');
    const b = podElement('button', 'btn podSortuj', c.tytul + (aktywna ? (podSort.rosnaco ? ' ▲' : ' ▼') : ''));
    b.type = 'button';
    if (c.kol === 'zrobione') b.setAttribute('aria-label', 'Sortuj po stanie (zrobione)');
    b.onclick = () => sortujTabelePodzadan(c.kol);
    th.append(b);
    naglowek.append(th);
  });
  naglowek.append(podElement('th', 'podTabAkcje'));
  const thead = document.createElement('thead');
  thead.append(naglowek);
  const tbody = document.createElement('tbody');
  sortujPodzadania(dane).forEach((s) => {
    const tr = document.createElement('tr');
    tr.dataset.id = s.id;
    if (s.done) tr.className = 'zrobione';
    const komorka = (klasa, ...dzieci) => {
      const td = podElement('td', klasa);
      td.append(...dzieci);
      tr.append(td);
      return td;
    };
    komorka('podTabCheck', checkboxPodzadania(s));
    komorka('podTytul', s.title);
    komorka('podOpis', zalTekst(s.description || '').replace(/\s+/g, ' ')).title = zalTekst(s.description || '', true);
    komorka('podData', podData(s));
    komorka('podTabAkcje', akcjePodzadania(s));
    tbody.append(tr);
  });
  tabela.append(thead, tbody);
  return tabela;
}

// ===== Klasyczny: dawny wygląd (<details> z opisem, Edytuj i Usuń w środku) =====
function zbudujPodKlasyczne(s) {
  const li = document.createElement('li');
  li.dataset.id = s.id;
  // <details> = rozwijany opis, działa bez CSS i bez JS
  const szczegoly = document.createElement('details');
  const naglowek = document.createElement('summary');
  const tytul = document.createElement(s.done ? 's' : 'span');
  tytul.textContent = s.title;
  naglowek.append(tytul);
  const opis = document.createElement('div');
  zalRenderuj(opis, s.description || '(brak opisu)');
  const edytuj = podElement('button', 'btn', 'Edytuj');
  edytuj.onclick = () => edytujPodzadanie(s);
  szczegoly.append(naglowek, opis, edytuj, ' ', przyciskUsun('subtasks', s.id, wczytajPodzadania));
  li.append(checkboxPodzadania(s), ' ', szczegoly);
  return li;
}

// ===== przycisk Widok ▾ =====

function pokazWybranyWidokPodzadan() {
  el('podWidokIkona').textContent = POD_WIDOK_ZNAK[podWidok];
  el('podWidokMenu').querySelectorAll('.podWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === podWidok;
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.classList.toggle('aktywna', wybrany);
    o.querySelector('.podWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function otworzMenuWidokuPodzadan() {
  el('podWidokMenu').hidden = false;
  el('podWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('podWidokMenu').querySelector('.podWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuWidokuPodzadan(wrocFokus) {
  if (el('podWidokMenu').hidden) return;
  el('podWidokMenu').hidden = true;
  el('podWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('podWidokBtn').focus();
}

function ustawWidokPodzadan(widok) {
  if (!POD_WIDOKI.includes(widok)) return;
  podWidok = widok;
  try { localStorage.setItem(POD_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybranyWidokPodzadan();
  zamknijMenuWidokuPodzadan(true);
  rysujPodzadania();
}

// podpięcie zdarzeń przycisku Widok i menu ⋮ (HTML jest w app.html)
(function () {
  const menu = el('podWidokMenu');
  if (!menu) { console.error('Brak #podWidokMenu w app.html'); return; }
  pokazWybranyWidokPodzadan();
  el('podWidokBtn').addEventListener('click', () => (menu.hidden ? otworzMenuWidokuPodzadan() : zamknijMenuWidokuPodzadan(true)));
  el('podWidokBtn').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); otworzMenuWidokuPodzadan(); }
  });
  menu.querySelectorAll('.podWidokOpcja').forEach((o) => o.addEventListener('click', () => ustawWidokPodzadan(o.dataset.widok)));
  menu.addEventListener('keydown', (e) => {
    const opcje = [...menu.querySelectorAll('.podWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); zamknijMenuWidokuPodzadan(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Tab') zamknijMenuWidokuPodzadan(false);
  });
  document.addEventListener('click', (e) => {
    if (!el('podWidok').contains(e.target)) zamknijMenuWidokuPodzadan(false);
    if (!e.target.closest || !e.target.closest('#szPodzadania .podAkcje')) zamknijMenuPodzadan(false);
  });
  el('szPodzadania').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('#szPodzadania .podMenu:not([hidden])')) {
      e.preventDefault();
      zamknijMenuPodzadan(true);
    }
  });
})();

async function dodajPodzadanie() {
  const tytul = el('podTytul').value.trim();
  if (!tytul) return;

  const { error } = await db.from('subtasks').insert({
    task_id: otwarteId,
    title: tytul,
    description: el('podOpis').value
  });
  if (error) { alert('Błąd: ' + error.message); return; }

  el('podTytul').value = '';
  el('podOpis').value = '';
  wczytajPodzadania();
}

// ====================== KOMENTARZE ======================

// Dymki czatu: moje po prawej (w kolorze akcentu), cudze po lewej z avatarem i nazwą;
// klik w avatar albo nazwę otwiera profil w zakładce Użytkownicy.

// „przed chwilą”, „5 min temu”, „dziś 14:05”, „wczoraj 14:05”, „3 gru 14:05”
function zadKomCzas(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  const godz = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (min < 1) return 'przed chwilą';
  if (min < 60) return min + ' min temu';
  const dzis = new Date(); dzis.setHours(0, 0, 0, 0);
  const dzien = new Date(d); dzien.setHours(0, 0, 0, 0);
  const dni = Math.round((dzis - dzien) / 86400000);
  if (dni === 0) return 'dziś ' + godz;
  if (dni === 1) return 'wczoraj ' + godz;
  const MIES = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  return d.getDate() + ' ' + MIES[d.getMonth()] +
    (d.getFullYear() !== dzis.getFullYear() ? ' ' + d.getFullYear() : '') + ' ' + godz;
}

// profil osoby w zakładce Użytkownicy (siebie: Mój profil)
function zadOtworzProfil(id) {
  if (typeof pokazUz !== 'function') return;
  pokaz('uzytkownicy');
  if (id === mojeId) { pokazUz('uzProfil'); return; }
  uzOsobaId = id;
  pokazUz('uzOsoba');
}

// okrągły avatar (zdjęcie z profilu albo pierwsza litera) jako przycisk do profilu
function zadKomAvatar(id, nazwa, avatar) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'komAvatar';
  b.title = 'Powiększ: ' + nazwa;
  b.setAttribute('aria-label', 'Powiększ avatar: ' + nazwa);
  const zdjecie = avatar && /^data:image\//.test(avatar) ? avatar : null;
  if (zdjecie) {
    const img = document.createElement('img');
    img.src = zdjecie;
    img.alt = '';
    b.append(img);
  } else {
    b.classList.add('komLitera');
    b.textContent = (nazwa.trim()[0] || '?').toUpperCase();
  }
  b.onclick = () => zadKomPowieksz(nazwa, zdjecie);
  return b;
}

// powiększony avatar w okienku #komAvatarOkno (klik w okienko, ✕ albo Esc zamyka)
function zadKomPowieksz(nazwa, zdjecie) {
  const okno = el('komAvatarOkno');
  if (!okno) return;
  const duzy = el('komAvatarDuzy');
  duzy.innerHTML = '';
  duzy.classList.toggle('komLitera', !zdjecie);
  if (zdjecie) {
    const img = document.createElement('img');
    img.src = zdjecie;
    img.alt = 'Avatar: ' + nazwa;
    duzy.append(img);
  } else {
    duzy.textContent = (nazwa.trim()[0] || '?').toUpperCase();
  }
  el('komAvatarNazwa').textContent = nazwa;
  if (!okno.open) okno.showModal();
}

(function zadPodepnijAvatarOkno() {
  const okno = el('komAvatarOkno');
  if (!okno) return;
  okno.addEventListener('click', () => okno.close());   // klik gdziekolwiek (też ✕) zamyka
})();

// avatary i role autorów (bez uzytkownicy.sql po prostu ich nie ma)
async function zadKomProfile(ids) {
  const avatary = {};
  const admini = new Set();
  if (!ids.length) return { avatary, admini };
  try {
    const [d, r] = await Promise.all([
      db.from('profile_dodatki').select('user_id, avatar').in('user_id', ids),
      db.from('role_uzytkownikow').select('user_id, rola').in('user_id', ids),
    ]);
    ((d && d.data) || []).forEach((x) => { avatary[x.user_id] = x.avatar; });
    ((r && r.data) || []).forEach((x) => { if (x.rola === 'admin') admini.add(x.user_id); });
  } catch (e) { /* brak tabel: komentarze bez avatarów */ }
  return { avatary, admini };
}

async function wczytajKomentarze() {
  const { data, error } = await db.from('task_comments').select('*')
    .eq('task_id', otwarteId).order('created_at');
  if (error) { alert('Błąd: ' + error.message); return; }

  const ids = [...new Set(data.map((k) => k.user_id))];
  const [nazwy, { avatary, admini }] = await Promise.all([nazwyUzytkownikow(ids), zadKomProfile(ids)]);
  const jestemWlascicielem = otwarteZadanie.user_id === mojeId;

  const lista = el('szKomentarze');
  lista.innerHTML = '';
  if (data.length === 0) {
    const pusty = document.createElement('li');
    pusty.className = 'komPusto';
    pusty.textContent = 'Brak komentarzy.';
    lista.append(pusty);
    return;
  }

  data.forEach((k) => {
    const moj = k.user_id === mojeId;
    const nazwa = nazwy[k.user_id] || 'nieznany';
    const li = document.createElement('li');
    li.className = 'komWpis' + (moj ? ' moj' : '');

    const cialo = document.createElement('div');
    cialo.className = 'komCialo';

    const glowa = document.createElement('div');
    glowa.className = 'komGlowa';
    const autor = document.createElement('button');
    autor.type = 'button';
    autor.className = 'komAutor';
    autor.textContent = moj ? 'Ty' : nazwa;
    autor.title = 'Profil: ' + nazwa;
    autor.onclick = () => zadOtworzProfil(k.user_id);
    glowa.append(autor);
    if (admini.has(k.user_id)) {
      const rola = document.createElement('span');
      rola.className = 'komRola';
      rola.textContent = 'admin';
      glowa.append(rola);
    }
    if (k.user_id === otwarteZadanie.user_id) {
      const wl = document.createElement('span');
      wl.className = 'komWlasciciel';
      wl.textContent = 'właściciel';
      glowa.append(wl);
    }
    const czas = document.createElement('time');
    czas.className = 'komCzas';
    czas.dateTime = k.created_at;
    czas.textContent = zadKomCzas(k.created_at);
    czas.title = formatData(k.created_at);
    glowa.append(czas);

    // usuwać możesz swoje komentarze; właściciel zadania może usunąć każdy
    if (moj || jestemWlascicielem) {
      const usun = document.createElement('button');
      usun.type = 'button';
      usun.textContent = 'Usuń';
      usun.id = `usun-task_comments-${k.id}`;
      usun.className = 'btn-usun komUsun';
      usun.onclick = async () => {
        const { error: e } = await db.from('task_comments').delete().eq('id', k.id);
        if (e) { alert('Błąd: ' + e.message); return; }
        await zalUsun(zalIdy(k.body));   // pliki z komentarza
        wczytajKomentarze();
      };
      glowa.append(usun);
    }

    const dymek = document.createElement('div');
    dymek.className = 'komTresc komDymek';
    zalRenderuj(dymek, k.body);

    cialo.append(glowa, dymek);
    if (!moj) li.append(zadKomAvatar(k.user_id, nazwa, avatary[k.user_id]));   // swoje bez avatara
    li.append(cialo);
    lista.append(li);
  });
}

async function dodajKomentarz() {
  await zalGotowe();   // pliki wrzucone w komentarz muszą się dosłać
  const tresc = el('komTresc').value.trim();
  if (!tresc) return;

  const { error } = await db.from('task_comments').insert({ task_id: otwarteId, body: tresc });
  if (error) { alert('Błąd: ' + error.message); return; }
  await zalPrzypisz(tresc, 'zadanie', otwarteId);   // pliki z komentarza należą do zadania

  el('komTresc').value = '';
  wczytajKomentarze();
}

// ====================== EKSPORT DO PLIKU (Markdown .md) ======================
// Przycisk „⬇ Eksport” w pasku listy i „⬇ Eksportuj to zadanie” w szczegółach otwierają okienko #zadEksOkno:
// zakres (wszystkie / niezrobione / wybrane, domyślnie wybrane), co dołączyć, podgląd, Kopiuj i Pobierz plik.
// Podzadania, komentarze i osoby są pobierane raz przy otwarciu okienka, potem podgląd liczy się z pamięci.

const ZAD_EKS_KLUCZ = 'zenithEksportZadan';   // zapamiętane opcje „Dołącz”
const ZAD_EKS_OPCJE = { opisy: 'zadEksOpisy', podzadania: 'zadEksPodzadania', komentarze: 'zadEksKomentarze', osoby: 'zadEksOsoby' };
let zadEksWybrane = new Set();   // id zaznaczonych zadań (zostają do przeładowania strony)
let zadEksDane = null;           // { pod, kom, osoby, nazwy } dla zadań z listy
let zadEksNr = 0;                // numer otwarcia (spóźnione wczytanie z poprzedniego otwarcia jest pomijane)

// wszystkie zadania, które można wyeksportować (lista + otwarte zadanie, gdyby go na liście nie było)
function zadEksZadania() {
  const lista = zadDane.slice();
  if (otwarteZadanie && !lista.some((z) => z.id === otwarteZadanie.id)) lista.push(otwarteZadanie);
  // niezrobione na górze według terminu (bez terminu na końcu), potem zrobione; dalej od najnowszych
  return lista.sort((a, b) => (a.done - b.done)
    || ((a.due_date || '9999') < (b.due_date || '9999') ? -1 : (a.due_date || '9999') > (b.due_date || '9999') ? 1 : 0)
    || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

function zadEksZakres() {
  const z = document.querySelector('input[name="zadEksZakres"]:checked');
  return z ? z.value : 'wybrane';
}

function zadEksOpcje() {
  const o = {};
  Object.entries(ZAD_EKS_OPCJE).forEach(([k, id]) => { o[k] = el(id).checked; });
  return o;
}

function zadEksWczytajOpcje() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(ZAD_EKS_KLUCZ)) || {}; } catch (e) { o = {}; }
  Object.entries(ZAD_EKS_OPCJE).forEach(([k, id]) => { el(id).checked = o[k] !== false; });
}

function zadEksZapiszOpcje() {
  try { localStorage.setItem(ZAD_EKS_KLUCZ, JSON.stringify(zadEksOpcje())); } catch (e) { /* tylko do przeładowania */ }
}

// zadania, które trafią do pliku (w kolejności z okienka)
function zadEksDoEksportu() {
  const zakres = zadEksZakres();
  return zadEksZadania().filter((z) => zakres === 'wszystkie' || (zakres === 'niezrobione' ? !z.done : zadEksWybrane.has(z.id)));
}

// wiersze tabeli porcjami: id po 100 w zapytaniu i po 1000 wierszy (limit Supabase)
async function zadEksPobierz(tabela, kolumny, ids, porzadek) {
  const wynik = [];
  for (let i = 0; i < ids.length; i += 100) {
    const czesc = ids.slice(i, i + 100);
    for (let od = 0; ; od += 1000) {
      let q = db.from(tabela).select(kolumny).in('task_id', czesc);
      porzadek.forEach((k) => { q = q.order(k); });
      const { data, error } = await q.range(od, od + 999);
      if (error) throw error;
      wynik.push(...data);
      if (data.length < 1000) break;
    }
  }
  return wynik;
}

async function zadEksWczytajDane(nr) {
  const zadania = zadEksZadania();
  const ids = zadania.map((z) => z.id);
  const grupuj = (wiersze) => {
    const g = {};
    wiersze.forEach((w) => { (g[w.task_id] = g[w.task_id] || []).push(w); });
    return g;
  };
  try {
    const [pod, kom, osoby] = await Promise.all([
      zadEksPobierz('subtasks', 'id, task_id, title, description, done, created_at', ids, ['created_at', 'id']),
      zadEksPobierz('task_comments', 'id, task_id, user_id, body, created_at', ids, ['created_at', 'id']),
      zadEksPobierz('task_members', 'task_id, user_id', ids, ['task_id', 'user_id'])
    ]);
    const nazwy = await nazwyUzytkownikow([...zadania.map((z) => z.user_id), ...kom.map((k) => k.user_id), ...osoby.map((o) => o.user_id)]);
    // nazwy załączników z opisów i komentarzy (w pliku jako „📎 nazwa”)
    await zalPobierzDane([...zadania.map((z) => z.description), ...kom.map((k) => k.body)].flatMap(zalIdy), true);
    if (nr !== zadEksNr) return;
    zadEksDane = { pod: grupuj(pod), kom: grupuj(kom), osoby: grupuj(osoby), nazwy };
    el('zadEksInfo').classList.remove('zadEksBlad');
  } catch (e) {
    if (nr !== zadEksNr) return;
    zadEksDane = { pod: {}, kom: {}, osoby: {}, nazwy: zadNazwy, blad: e.message || String(e) };
  }
  zadEksOdswiez();
}

// termin opisowo: „2026-12-20 (za 3 dni)”, „2026-12-15 (po terminie: 2 dni)”
function zadEksTermin(z) {
  if (!z.due_date) return 'brak';
  const [r1, m1, d1] = zadDzis().split('-').map(Number);
  const [r2, m2, d2] = z.due_date.split('-').map(Number);
  const dni = Math.round((Date.UTC(r2, m2 - 1, d2) - Date.UTC(r1, m1 - 1, d1)) / 86400000);
  const ile = (n) => n + (n === 1 ? ' dzień' : ' dni');
  let opis;
  if (dni === 0) opis = 'dziś';
  else if (dni === 1) opis = 'jutro';
  else if (dni > 1) opis = 'za ' + ile(dni);
  else if (z.done) opis = dni === -1 ? 'wczoraj' : ile(-dni) + ' temu';
  else opis = 'po terminie: ' + ile(-dni);
  return z.due_date + ' (' + opis + ')';
}

// tekst wielolinijkowy jako cytat Markdown (nagłówki i listy z treści nie psują struktury pliku)
function zadEksCytat(tekst, wciecie) {
  return String(tekst).replace(/\r\n?/g, '\n').trim().split('\n')
    .map((l) => wciecie + '>' + (l.trim() ? ' ' + l : '')).join('\n');
}

function zadEksData(iso) {
  return iso ? new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
}

// cały plik Markdown
function zadEksMarkdown(zadania, opcje, dane) {
  const d = dane || { pod: {}, kom: {}, osoby: {}, nazwy: zadNazwy };
  const nazwa = (id) => (d.nazwy && d.nazwy[id]) || zadNazwy[id] || 'nieznany';
  const zrobione = zadania.filter((z) => z.done).length;
  const linie = [];
  linie.push('# ' + (zadania.length === 1 ? 'Zadanie' : 'Zadania') + ' – eksport ' + zadEksData(new Date().toISOString()));
  linie.push('');
  linie.push('Zadań: ' + zadania.length + ' · niezrobione: ' + (zadania.length - zrobione) + ' · zrobione: ' + zrobione);

  zadania.forEach((z) => {
    linie.push('', '---', '');
    linie.push('## [' + (z.done ? 'x' : ' ') + '] ' + z.title.replace(/\s*\n\s*/g, ' '));
    linie.push('');
    linie.push('- Termin: ' + zadEksTermin(z));
    linie.push('- Stan: ' + (z.done ? 'zrobione' : 'do zrobienia'));
    if (opcje.osoby) {
      linie.push('- Właściciel: ' + nazwa(z.user_id));
      const osoby = (d.osoby[z.id] || []).map((o) => nazwa(o.user_id));
      if (osoby.length) linie.push('- Osoby: ' + osoby.join(', '));
    }
    if (z.created_at) linie.push('- Dodano: ' + zadEksData(z.created_at));

    if (opcje.opisy && z.description && z.description.trim()) {
      linie.push('', '### Opis', '', zadEksCytat(zalTekst(z.description, true), ''));
    }
    const pod = d.pod[z.id] || [];
    if (opcje.podzadania && pod.length) {
      linie.push('', '### Podzadania (' + pod.filter((s) => s.done).length + '/' + pod.length + ')', '');
      pod.forEach((s) => {
        linie.push('- [' + (s.done ? 'x' : ' ') + '] ' + s.title.replace(/\s*\n\s*/g, ' '));
        if (opcje.opisy && s.description && s.description.trim()) linie.push(zadEksCytat(zalTekst(s.description, true), '  '));
      });
    }
    const kom = d.kom[z.id] || [];
    if (opcje.komentarze && kom.length) {
      linie.push('', '### Komentarze (' + kom.length + ')', '');
      kom.forEach((k) => {
        linie.push('- **' + nazwa(k.user_id) + '**, ' + zadEksData(k.created_at) + ':');
        linie.push(zadEksCytat(zalTekst(k.body || '', true), '  '));
      });
    }
  });
  return linie.join('\n') + '\n';
}

// nazwa pliku: zadania-2026-12-17.md albo zadanie-raport-kwartalny-2026-12-17.md
function zadEksNazwaPliku(zadania) {
  if (zadania.length !== 1) return 'zadania-' + zadDzis() + '.md';
  const slug = zadania[0].title.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return 'zadanie-' + (slug ? slug + '-' : '') + zadDzis() + '.md';
}

// lista zadań z checkboxami (zakres „wybrane”)
function zadEksRysujListe() {
  const ul = el('zadEksLista');
  ul.innerHTML = '';
  const zadania = zadEksZadania();
  if (zadania.length === 0) {
    ul.append(zadEl('li', 'zadEksPusto', 'Brak zadań.'));
    return;
  }
  zadania.forEach((z) => {
    const li = zadEl('li', 'zadEksZadanie' + (z.done ? ' zrobione' : '') + (zadPoTerminie(z) ? ' poTerminie' : ''));
    const label = document.createElement('label');
    const cb = zadEl('input', 'zadEksCheck');
    cb.type = 'checkbox';
    cb.value = z.id;
    cb.checked = zadEksWybrane.has(z.id);
    cb.onchange = () => {
      if (cb.checked) zadEksWybrane.add(z.id); else zadEksWybrane.delete(z.id);
      zadEksOdswiez();
    };
    label.append(cb, ' ', zadEl('span', 'zadEksNazwa', z.title));
    if (z.due_date) label.append(' ', zadEl('span', 'zadEksTermin', zadOpisTerminu(z.due_date)));
    if (!zadMoje(z)) label.append(' ', zadEl('span', 'zadEksAutor', 'od: ' + (zadNazwy[z.user_id] || 'nieznany')));
    li.append(label);
    ul.append(li);
  });
}

// podgląd, licznik i przyciski
function zadEksOdswiez() {
  const zakres = zadEksZakres();
  el('zadEksWybor').hidden = zakres !== 'wybrane';
  el('zadEksIleWybranych').textContent = '(' + zadEksZadania().filter((z) => zadEksWybrane.has(z.id)).length + ')';
  const zadania = zadEksDoEksportu();
  const info = el('zadEksInfo');
  const brak = zadania.length === 0;
  el('zadEksKopiuj').disabled = brak;
  el('zadEksPobierz').disabled = brak;
  if (brak) {
    el('zadEksPodglad').value = '';
    info.textContent = zakres === 'wybrane' ? 'Zaznacz zadania na liście powyżej.' : 'Brak zadań do eksportu.';
    return;
  }
  const md = zadEksMarkdown(zadania, zadEksOpcje(), zadEksDane);
  el('zadEksPodglad').value = md;
  const kb = new Blob([md]).size / 1024;
  let tekst = zadania.length + ' ' + (zadania.length === 1 ? 'zadanie' : (zadania.length % 10 >= 2 && zadania.length % 10 <= 4 && !(zadania.length % 100 >= 12 && zadania.length % 100 <= 14) ? 'zadania' : 'zadań'))
    + ' · ' + kb.toFixed(1).replace('.', ',') + ' KB · ' + zadEksNazwaPliku(zadania);
  if (!zadEksDane) tekst += ' · wczytuję podzadania i komentarze…';
  else if (zadEksDane.blad) tekst += ' · nie udało się wczytać podzadań, komentarzy i osób: ' + zadEksDane.blad;
  info.textContent = tekst;
  info.classList.toggle('zadEksBlad', !!(zadEksDane && zadEksDane.blad));
}

// otwiera okienko; z id (szczegóły) zaznacza tylko to zadanie
async function zadEksOtworz(id) {
  const okno = el('zadEksOkno');
  if (!zadWczytano) await wczytajZadania();
  if (id !== undefined && id !== null) zadEksWybrane = new Set([id]);
  const istniejace = new Set(zadEksZadania().map((z) => z.id));
  zadEksWybrane = new Set([...zadEksWybrane].filter((x) => istniejace.has(x)));
  document.querySelector('input[name="zadEksZakres"][value="wybrane"]').checked = true;
  el('zadEksTytul').textContent = id !== undefined && id !== null ? 'Eksport zadania' : 'Eksport zadań';
  zadEksWczytajOpcje();
  zadEksDane = null;
  zadEksRysujListe();
  zadEksOdswiez();
  if (!okno.open) okno.showModal();
  const pierwszy = el('zadEksLista').querySelector('.zadEksCheck:checked') || el('zadEksLista').querySelector('.zadEksCheck');
  (id !== undefined && id !== null ? el('zadEksPobierz') : (pierwszy || el('zadEksZamknij'))).focus();
  await zadEksWczytajDane(++zadEksNr);
}

function zadEksZamknij() {
  const okno = el('zadEksOkno');
  if (okno.open) okno.close();
}

function zadEksZaznacz(co) {
  const zadania = zadEksZadania();
  if (co === 'wszystkie') zadEksWybrane = new Set(zadania.map((z) => z.id));
  else if (co === 'niezrobione') zadEksWybrane = new Set(zadania.filter((z) => !z.done).map((z) => z.id));
  else zadEksWybrane = new Set();
  zadEksRysujListe();
  zadEksOdswiez();
}

function zadEksPobierzPlik() {
  const zadania = zadEksDoEksportu();
  if (!zadania.length) return;
  const md = zadEksMarkdown(zadania, zadEksOpcje(), zadEksDane);
  const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = zadEksNazwaPliku(zadania);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  zadEksMignij(el('zadEksPobierz'), 'Pobrano ✓');
}

async function zadEksKopiuj() {
  const pole = el('zadEksPodglad');
  if (!pole.value) return;
  let udane = false;
  try {
    await navigator.clipboard.writeText(pole.value);
    udane = true;
  } catch (e) {
    // zapasowo (np. strona bez HTTPS): zaznaczenie podglądu i execCommand
    pole.focus();
    pole.select();
    try { udane = document.execCommand('copy'); } catch (e2) { udane = false; }
  }
  if (udane) zadEksMignij(el('zadEksKopiuj'), 'Skopiowano ✓');
  else alert('Nie udało się skopiować. Zaznacz podgląd (Ctrl+A) i skopiuj ręcznie (Ctrl+C).');
}

function zadEksMignij(przycisk, tekst) {
  if (!przycisk.dataset.tekst) przycisk.dataset.tekst = przycisk.textContent;
  przycisk.textContent = tekst;
  clearTimeout(przycisk._mig);
  przycisk._mig = setTimeout(() => { przycisk.textContent = przycisk.dataset.tekst; }, 1500);
}

// podpięcie zdarzeń okienka eksportu
(function () {
  const okno = el('zadEksOkno');
  if (!okno) { console.error('Brak #zadEksOkno w app.html'); return; }
  el('zadEksportBtn').addEventListener('click', () => zadEksOtworz());
  el('szEksportBtn').addEventListener('click', () => { if (otwarteId !== null) zadEksOtworz(otwarteId); });
  el('szArchiwizujBtn').addEventListener('click', zadArchiwizuj);
  // archiwum (archiwum.js): przycisk „🗄 Archiwum (N)” w pasku, widok zamiast listy
  zadArchiwum = arPodepnijSekcje({
    rodzaj: 'zadanie', kontener: el('zadaniaLista'), pasek: el('zadPasek'), idWidoku: 'zadArchiwum',
    zostaw: [el('zadaniaLista').querySelector('h2'), el('zadPasek')], przed: el('zadWidok'),
    poZmianie: () => wczytajZadania()
  });
  el('zadEksZamknij').addEventListener('click', zadEksZamknij);
  okno.addEventListener('click', (e) => { if (e.target === okno) zadEksZamknij(); });   // klik w tło
  document.querySelectorAll('input[name="zadEksZakres"]').forEach((r) => r.addEventListener('change', zadEksOdswiez));
  Object.values(ZAD_EKS_OPCJE).forEach((id) => el(id).addEventListener('change', () => { zadEksZapiszOpcje(); zadEksOdswiez(); }));
  okno.querySelectorAll('[data-zaznacz]').forEach((b) => b.addEventListener('click', () => zadEksZaznacz(b.dataset.zaznacz)));
  el('zadEksKopiuj').addEventListener('click', zadEksKopiuj);
  el('zadEksPobierz').addEventListener('click', zadEksPobierzPlik);
})();
