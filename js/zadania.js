let otwarteId = null;       // id aktualnie otwartego zadania
let otwarteZadanie = null;  // jego dane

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

  const nazwy = await nazwyUzytkownikow(zadania.map((z) => z.user_id));

  const lista = el('listaZadan');
  lista.innerHTML = '';
  if (zadania.length === 0) {
    const pusty = document.createElement('li');
    pusty.textContent = 'Brak zadań.';
    lista.append(pusty);
    return;
  }

  zadania.forEach((z) => {
    const li = document.createElement('li');

    const tytul = document.createElement(z.done ? 's' : 'b'); // <s> = przekreślenie, bez CSS
    tytul.textContent = z.title;

    let info = '';
    if (z.due_date) info += ' | termin: ' + z.due_date;
    const l = licznik[z.id];
    if (l) info += ' | podzadania: ' + l.zrobione + '/' + l.razem;
    if (z.user_id !== mojeId) info += ' | od: ' + (nazwy[z.user_id] || 'nieznany');
    const opis = document.createElement('span');
    opis.textContent = info + ' ';

    const otworz = document.createElement('button');
    otworz.className = 'btn';
    otworz.textContent = 'Otwórz';
    otworz.onclick = () => otworzZadanie(z.id);

    li.append(tytul, opis, otworz);
    lista.append(li);
  });
}

async function dodajZadanie() {
  const tytul = el('zadanieTytul').value.trim();
  if (!tytul) return;

  const { error } = await db.from('tasks').insert({
    title: tytul,
    description: el('zadanieOpis').value,
    due_date: el('zadanieTermin').value || null
  });
  if (error) { alert('Błąd: ' + error.message); return; }

  el('zadanieTytul').value = '';
  el('zadanieOpis').value = '';
  el('zadanieTermin').value = '';
  wczytajZadania();
}

// ====================== SZCZEGÓŁY ZADANIA ======================

async function otworzZadanie(id) {
  otwarteId = id;
  el('zadaniaLista').hidden = true;
  el('zadanieSzczegoly').hidden = false;
  await odswiezSzczegoly();
}

function zamknijZadanie() {
  otwarteId = null;
  otwarteZadanie = null;
  el('zadanieSzczegoly').hidden = true;
  el('zadaniaLista').hidden = false;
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
  const wlasciciel = data.user_id === mojeId;
  const nazwy = await nazwyUzytkownikow([data.user_id]);

  el('szTytul').textContent = data.title;
  el('szInfo').textContent =
    'Właściciel: ' + (nazwy[data.user_id] || 'nieznany') +
    ' | Termin: ' + (data.due_date || 'brak') +
    ' | Status: ' + (data.done ? 'zrobione' : 'w toku');
  tekstZLiniami(el('szOpis'), data.description || '(brak opisu)');

  // edycja i dodawanie osób tylko dla właściciela
  el('szEdycja').hidden = !wlasciciel;
  el('szDodajCzlonka').hidden = !wlasciciel;
  if (wlasciciel) {
    el('edTytul').value = data.title;
    el('edOpis').value = data.description || '';
    el('edTermin').value = data.due_date || '';
    el('edGotowe').checked = data.done;
  }

  await Promise.all([wczytajCzlonkow(), wczytajPodzadania(), wczytajKomentarze()]);
}

async function zapiszZadanie() {
  const tytul = el('edTytul').value.trim();
  if (!tytul) { alert('Tytuł nie może być pusty.'); return; }

  const { error } = await db.from('tasks').update({
    title: tytul,
    description: el('edOpis').value,
    due_date: el('edTermin').value || null,
    done: el('edGotowe').checked
  }).eq('id', otwarteId);
  if (error) { alert('Błąd: ' + error.message); return; }

  odswiezSzczegoly();
}

async function usunZadanie() {
  if (!confirm('Usunąć zadanie razem z podzadaniami, komentarzami i listą osób?')) return;
  const { error } = await db.from('tasks').delete().eq('id', otwarteId);
  if (error) { alert('Błąd: ' + error.message); return; }
  zamknijZadanie();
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
    tekstZLiniami(opis, s.description);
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
  tekstZLiniami(opis, s.description || '(brak opisu)');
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
        opis.textContent = s.description;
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
    komorka('podOpis', (s.description || '').replace(/\s+/g, ' ')).title = s.description || '';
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
  tekstZLiniami(opis, s.description || '(brak opisu)');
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

async function wczytajKomentarze() {
  const { data, error } = await db.from('task_comments').select('*')
    .eq('task_id', otwarteId).order('created_at');
  if (error) { alert('Błąd: ' + error.message); return; }

  const nazwy = await nazwyUzytkownikow(data.map((k) => k.user_id));
  const jestemWlascicielem = otwarteZadanie.user_id === mojeId;

  const lista = el('szKomentarze');
  lista.innerHTML = '';
  if (data.length === 0) {
    const pusty = document.createElement('li');
    pusty.textContent = 'Brak komentarzy.';
    lista.append(pusty);
    return;
  }

  data.forEach((k) => {
    const li = document.createElement('li');

    const autor = document.createElement('b');
    autor.textContent = nazwy[k.user_id] || 'nieznany';
    const czas = document.createElement('small');
    czas.textContent = ' (' + formatData(k.created_at) + ') ';
    li.append(autor, czas);

    // usuwać możesz swoje komentarze; właściciel zadania może usunąć każdy
    if (k.user_id === mojeId || jestemWlascicielem) {
      li.append(przyciskUsun('task_comments', k.id, wczytajKomentarze));
    }

    const tresc = document.createElement('div');
    tekstZLiniami(tresc, k.body);
    li.append(tresc);
    lista.append(li);
  });
}

async function dodajKomentarz() {
  const tresc = el('komTresc').value.trim();
  if (!tresc) return;

  const { error } = await db.from('task_comments').insert({ task_id: otwarteId, body: tresc });
  if (error) { alert('Błąd: ' + error.message); return; }

  el('komTresc').value = '';
  wczytajKomentarze();
}