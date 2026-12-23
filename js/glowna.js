// Strona główna: pierwsza sekcja po zalogowaniu (app.js woła pokaz('glowna')).
// Bloki: powitanie z zegarem, wyszukiwarka po wszystkim, szybkie dodawanie, zadania na dziś, kalendarz, trening.
// Cztery widoki (przycisk Widok ▾): plan dnia (domyślny), kafelki, panel z liczbami, minimalny.
// „Dostosuj” pozwala zmienić kolejność bloków i ukryć niepotrzebne (zapamiętane w localStorage).
// Dane wczytują się przy każdym pokazaniu sekcji. Moduł nie zależy od funkcji innych modułów
// poza przejściem do nich (otworzZadanie, zacznijTreningZPlanu, otworzSciageZ...), sprawdzanym przez typeof.

const GL_WIDOKI = ['dzien', 'kafelki', 'liczby', 'minimalny'];
const GL_WIDOK_ZNAK = { dzien: '☰', kafelki: '▦', liczby: '▤', minimalny: '○' };
const GL_WIDOK_KLUCZ = 'zenithWidokGlownej';
const GL_UKLAD_KLUCZ = 'zenithUkladGlownej';
const GL_BLOKI = ['powitanie', 'szukaj', 'szybkie', 'zadania', 'ulubione', 'kalendarz', 'trening'];
const GL_KAL_ZAKRESY = [1, 7, 14, 30];   // dni w bloku kalendarza (Dziś, Tydzień, 2 tygodnie, Miesiąc)
const GL_KAL_KLUCZ = 'zenithGlownaKalZakres';
const GL_KAL_MAKS = 40;             // pozycji w liście bloku kalendarza (reszta: „i jeszcze N”)
const GL_MAKS_WYNIKOW = 5;          // wyników wyszukiwania na rodzaj
const GL_TYGODNIE = 8;              // słupki treningów w panelu z liczbami

let glWidok = 'dzien';
try { if (GL_WIDOKI.includes(localStorage.getItem(GL_WIDOK_KLUCZ))) glWidok = localStorage.getItem(GL_WIDOK_KLUCZ); } catch (e) { /* bez localStorage: domyślny */ }

let glUklad = glWczytajUklad();      // { kolejnosc: [...], ukryte: [...] }
let glEdycja = false;                // tryb „Dostosuj”
let glDane = null;                   // { zadania, zadaniaBlad, plany, treningi, treningBlad }
let glSzukajDane = null;             // dane wyszukiwarki, pobierane przy pierwszym wpisaniu po wejściu
let glSzukajObietnica = null;
let glSzukajCzas = null;             // opóźnienie wyszukiwania przy pisaniu
let glRodzaj = 'zadanie';            // rodzaj w okienku szybkiego dodawania
let glZegarCzas = null;
let glKalDni = 7;                    // wybrany zakres bloku kalendarza
try { const z = Number(localStorage.getItem(GL_KAL_KLUCZ)); if (GL_KAL_ZAKRESY.includes(z)) glKalDni = z; } catch (e) { /* domyślny tydzień */ }

// ===== pomocniki =====

function glEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function glBtn(tekst, klasa, akcja) {
  const b = glEl('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (akcja) b.addEventListener('click', akcja);
  return b;
}

// data lokalna YYYY-MM-DD (nie z serwera: strefa czasowa psuje dzień po północy)
function glData(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const glDzis = () => glData(new Date());

function glDodajDni(tekst, n) {
  const [r, m, d] = tekst.split('-').map(Number);
  return glData(new Date(r, m - 1, d + n));
}

function glRoznicaDni(od, doDnia) {
  const a = od.split('-').map(Number);
  const b = doDnia.split('-').map(Number);
  return Math.round((new Date(b[0], b[1] - 1, b[2]) - new Date(a[0], a[1] - 1, a[2])) / 86400000);
}

function glPoniedzialek(tekst) {
  const [r, m, d] = tekst.split('-').map(Number);
  const dzien = new Date(r, m - 1, d).getDay();   // 0 = niedziela
  return glDodajDni(tekst, -((dzien + 6) % 7));
}

// „2 treningi”, „5 treningów”
function glOdmiana(n, jeden, kilka, wiele) {
  const d = n % 10;
  const s = n % 100;
  if (n === 1) return n + ' ' + jeden;
  if (d >= 2 && d <= 4 && (s < 12 || s > 14)) return n + ' ' + kilka;
  return n + ' ' + wiele;
}

function glKrotkaData(tekst) {
  const [r, m, d] = tekst.split('-').map(Number);
  return new Date(r, m - 1, d).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });
}

// „dziś”, „wczoraj”, „3 dni temu”, „jutro”, „za 4 dni”
function glKiedy(tekst) {
  const n = glRoznicaDni(glDzis(), tekst);
  if (n === 0) return 'dziś';
  if (n === -1) return 'wczoraj';
  if (n === 1) return 'jutro';
  if (n < 0) return glOdmiana(-n, 'dzień', 'dni', 'dni') + ' temu';
  return 'za ' + glOdmiana(n, 'dzień', 'dni', 'dni');
}

// tekst do porównań: małe litery, bez polskich znaków
function glNormalizuj(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// „youtube.com” -> „https://youtube.com/”; tylko http i https
function glPoprawAdres(tekst) {
  let t = (tekst || '').trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch (e) {
    return null;
  }
}

function glKomunikat(tekst) {
  const info = el('glInfo');
  info.textContent = tekst;
  clearTimeout(glKomunikat.czas);
  glKomunikat.czas = setTimeout(() => { info.textContent = ''; }, 4000);
}

// przejście do innej sekcji (pokaz() z app.js)
function glIdzDo(sekcja) {
  if (typeof pokaz === 'function') pokaz(sekcja);
  window.scrollTo(0, 0);
}

// ===== układ (kolejność i ukryte bloki) =====

function glWczytajUklad() {
  let zapisany = null;
  try { zapisany = JSON.parse(localStorage.getItem(GL_UKLAD_KLUCZ)); } catch (e) { /* uszkodzony: domyślny */ }
  const kolejnosc = (zapisany && Array.isArray(zapisany.kolejnosc) ? zapisany.kolejnosc : []).filter((b) => GL_BLOKI.includes(b));
  // nowy blok (np. kalendarz) trafia za swojego poprzednika z GL_BLOKI, a nie na sam koniec
  GL_BLOKI.forEach((b, i) => {
    if (kolejnosc.includes(b)) return;
    kolejnosc.splice(i ? kolejnosc.indexOf(GL_BLOKI[i - 1]) + 1 : 0, 0, b);
  });
  const ukryte = (zapisany && Array.isArray(zapisany.ukryte) ? zapisany.ukryte : []).filter((b) => GL_BLOKI.includes(b));
  return { kolejnosc, ukryte };
}

function glZapiszUklad() {
  try { localStorage.setItem(GL_UKLAD_KLUCZ, JSON.stringify(glUklad)); } catch (e) { /* tylko do przeładowania */ }
}

const glBlok = (nazwa) => el('glBloki').querySelector('.glBlok[data-blok="' + nazwa + '"]');

// ustawia bloki w zapamiętanej kolejności, chowa ukryte (w trybie Dostosuj są widoczne, ale przygaszone)
function glPokazUklad() {
  const kontener = el('glBloki');
  glUklad.kolejnosc.forEach((nazwa, i) => {
    const blok = glBlok(nazwa);
    if (!blok) return;
    kontener.appendChild(blok);
    const ukryty = glUklad.ukryte.includes(nazwa);
    blok.hidden = ukryty && !glEdycja;
    blok.classList.toggle('glUkryty', ukryty);
    const ster = blok.querySelector('.glSterowanie');
    if (ster) {
      ster.hidden = !glEdycja;
      ster.querySelector('.glWGore').disabled = i === 0;
      ster.querySelector('.glWDol').disabled = i === glUklad.kolejnosc.length - 1;
      ster.querySelector('.glWidocznyCheck').checked = !ukryty;
    }
  });
  kontener.classList.toggle('glEdycja', glEdycja);
  el('glDostosujPanel').hidden = !glEdycja;
  el('glDostosujBtn').setAttribute('aria-pressed', glEdycja ? 'true' : 'false');
  el('glDostosujBtn').textContent = glEdycja ? 'Gotowe' : 'Dostosuj';
}

// pasek ↑ ↓ Widoczny doklejany na górze każdego bloku (widoczny tylko w trybie Dostosuj)
function glZbudujSterowanie(blok) {
  const nazwa = blok.dataset.blok;
  const ster = glEl('div', 'glSterowanie');
  ster.hidden = true;
  const etykieta = glEl('span', 'glSterNazwa', blok.dataset.nazwa || nazwa);
  const gora = glBtn('↑', 'glWGore', () => glPrzesunBlok(nazwa, -1));
  gora.setAttribute('aria-label', 'Przesuń wyżej: ' + (blok.dataset.nazwa || nazwa));
  const dol = glBtn('↓', 'glWDol', () => glPrzesunBlok(nazwa, 1));
  dol.setAttribute('aria-label', 'Przesuń niżej: ' + (blok.dataset.nazwa || nazwa));
  const label = glEl('label', 'glWidoczny');
  const check = glEl('input', 'glWidocznyCheck');
  check.type = 'checkbox';
  check.addEventListener('change', () => glUstawWidocznosc(nazwa, check.checked));
  label.append(check, ' Widoczny');
  ster.append(etykieta, gora, dol, label);
  blok.prepend(ster);
}

function glPrzesunBlok(nazwa, o) {
  const k = glUklad.kolejnosc;
  const i = k.indexOf(nazwa);
  const j = i + o;
  if (i < 0 || j < 0 || j >= k.length) return;
  [k[i], k[j]] = [k[j], k[i]];
  glZapiszUklad();
  glPokazUklad();
  // fokus zostaje na tym samym przycisku przesuniętego bloku
  const przycisk = glBlok(nazwa).querySelector(o < 0 ? '.glWGore' : '.glWDol');
  (przycisk.disabled ? glBlok(nazwa).querySelector(o < 0 ? '.glWDol' : '.glWGore') : przycisk).focus();
}

function glUstawWidocznosc(nazwa, widoczny) {
  glUklad.ukryte = glUklad.ukryte.filter((b) => b !== nazwa);
  if (!widoczny) glUklad.ukryte.push(nazwa);
  glZapiszUklad();
  glPokazUklad();
}

function glPrzelaczEdycje(wlacz) {
  glEdycja = wlacz === undefined ? !glEdycja : wlacz;
  glPokazUklad();
}

function glDomyslnyUklad() {
  glUklad = { kolejnosc: GL_BLOKI.slice(), ukryte: [] };
  glZapiszUklad();
  glPokazUklad();
}

// ===== powitanie i zegar =====

function glPowitanie() {
  const teraz = new Date();
  const h = teraz.getHours();
  const zwrot = h >= 5 && h < 18 ? 'Dzień dobry' : h >= 18 && h < 23 ? 'Dobry wieczór' : 'Dobranoc';
  const nazwa = (typeof mojaNazwa !== 'undefined' && mojaNazwa) ? mojaNazwa : '';
  el('glZegar').textContent = teraz.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  el('glWitaj').textContent = zwrot + (nazwa ? ', ' + nazwa : '') + '!';
  el('glData').textContent = teraz.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// zegar chodzi tylko, gdy strona główna jest widoczna
function glStartZegara() {
  glPowitanie();
  if (glZegarCzas) return;
  glZegarCzas = setInterval(() => {
    if (el('glowna').hidden || el('aplikacja').hidden) { clearInterval(glZegarCzas); glZegarCzas = null; return; }
    glPowitanie();
  }, 15000);
}

// ===== dane =====

async function wczytajGlowna() {
  glSzukajDane = null;   // wyszukiwarka pobierze świeże dane przy następnym wpisaniu
  glSzukajObietnica = null;
  const dzis = glDzis();
  const od = glDodajDni(glPoniedzialek(dzis), -7 * (GL_TYGODNIE - 1));
  const [zad, plany, tren, ostatni, notatki, linki, hasla] = await Promise.all([
    db.from('tasks').select('id, title, due_date, done, user_id'),
    db.from('plany').select('id, nazwa').eq('user_id', mojeId).order('nazwa'),
    db.from('treningi').select('id, nazwa, data, plan_id').eq('user_id', mojeId).gte('data', od)
      .order('data', { ascending: false }).order('id', { ascending: false }),
    db.from('treningi').select('id, nazwa, data, plan_id').eq('user_id', mojeId)
      .order('data', { ascending: false }).order('id', { ascending: false }).limit(1),
    // do bloku „Z gwiazdką” (gwiazdki.js): same tytuły; brak tabeli nie psuje reszty
    db.from('notes').select('id, title').eq('user_id', mojeId).order('created_at', { ascending: false }),
    db.from('linki').select('id, nazwa, url').eq('user_id', mojeId),
    db.from('passwords').select('id, service').order('service'),
  ]);
  glDane = {
    zadania: zad.data || [],
    zadaniaBlad: zad.error ? zad.error.message : null,
    plany: plany.data || [],
    treningi: tren.data || [],
    ostatni: (ostatni.data || [])[0] || null,
    treningBlad: (plany.error || tren.error) ? (plany.error || tren.error).message : null,
    notatki: notatki.error ? [] : notatki.data || [],
    linki: linki.error ? [] : linki.data || [],
    hasla: hasla.error ? [] : hasla.data || [],
  };
  glRysuj();
}

// zadania podzielone na grupy (porównanie tekstów YYYY-MM-DD działa jak porównanie dat)
function glGrupyZadan() {
  const dzis = glDzis();
  const za7 = glDodajDni(dzis, 7);
  const z = glDane.zadania.filter((t) => t.due_date);
  const poTytule = (a, b) => (a.due_date || '').localeCompare(b.due_date || '') || String(a.title).localeCompare(String(b.title), 'pl');
  return {
    poTerminie: z.filter((t) => !t.done && t.due_date < dzis).sort(poTytule),
    dzis: z.filter((t) => t.due_date === dzis).sort((a, b) => (a.done - b.done) || String(a.title).localeCompare(String(b.title), 'pl')),
    wkrotce: z.filter((t) => !t.done && t.due_date > dzis && t.due_date <= za7).sort(poTytule),
  };
}

function glStatyTreningu() {
  const dzis = glDzis();
  const pon = glPoniedzialek(dzis);
  const miesiac = dzis.slice(0, 7);
  const t = glDane.treningi;
  const tygodnie = [];
  for (let i = GL_TYGODNIE - 1; i >= 0; i--) {
    const start = glDodajDni(pon, -7 * i);
    const koniec = glDodajDni(start, 6);
    tygodnie.push({ start, ile: t.filter((x) => x.data >= start && x.data <= koniec).length });
  }
  return {
    dzisiejszy: t.find((x) => x.data === dzis) || null,
    ostatni: glDane.ostatni,
    tydzien: t.filter((x) => x.data >= pon && x.data <= dzis).length,
    miesiac: t.filter((x) => x.data.slice(0, 7) === miesiac).length,
    tygodnie,
  };
}

// ===== rysowanie =====

function glRysuj() {
  el('glBloki').dataset.widok = glWidok;
  glPowitanie();
  if (!glDane) return;
  glRysujZadania();
  glRysujUlubione();
  glRysujTrening();
  glRysujKalendarz();
}

// jeden wiersz zadania: checkbox (tylko własne), tytuł otwiera zadanie, termin
function glZadanieEl(t) {
  const li = glEl('li', 'glZadanie' + (t.done ? ' zrobione' : ''));
  if (t.user_id === mojeId) {
    const check = glEl('input', 'glZadanieCheck');
    check.type = 'checkbox';
    check.checked = !!t.done;
    check.setAttribute('aria-label', (t.done ? 'Oznacz jako niezrobione: ' : 'Oznacz jako zrobione: ') + t.title);
    check.addEventListener('change', () => glOdhaczZadanie(t, check));
    li.append(check);
  } else {
    li.append(glEl('span', 'glZadanieCudze', '•'));
  }
  const tytul = glBtn(t.title, 'glZadanieTytul', () => glOtworzZadanie(t.id));
  tytul.title = 'Otwórz zadanie';
  const termin = glEl('span', 'glZadanieTermin', t.due_date === glDzis() ? 'dziś' : glKiedy(t.due_date));
  if (!t.done && t.due_date < glDzis()) termin.classList.add('poTerminie');
  li.append(tytul, termin);
  return li;
}

function glListaZadan(tytul, zadania, klasa) {
  const grupa = glEl('div', 'glZadaniaGrupa' + (klasa ? ' ' + klasa : ''));
  if (tytul) grupa.append(glEl('p', 'glGrupaTytul', tytul));
  const ul = glEl('ul', 'glZadaniaLista');
  zadania.forEach((t) => ul.append(glZadanieEl(t)));
  grupa.append(ul);
  return grupa;
}

function glLicznik(liczba, opis, klasa) {
  const k = glEl('div', 'glLicznik' + (klasa ? ' ' + klasa : ''));
  k.append(glEl('span', 'glLicznikLiczba', String(liczba)), glEl('span', 'glLicznikOpis', opis));
  return k;
}

function glRysujZadania() {
  const box = el('glZadania');
  box.replaceChildren();
  if (glDane.zadaniaBlad) { box.append(glEl('p', 'glBlad', 'Nie udało się wczytać zadań: ' + glDane.zadaniaBlad)); return; }
  const g = glGrupyZadan();
  const doZrobienia = g.dzis.filter((t) => !t.done);
  const zrobioneDzis = g.dzis.length - doZrobienia.length;
  const pusto = !g.poTerminie.length && !g.dzis.length;
  const otworz = glBtn('Wszystkie zadania →', 'glDalej', () => glIdzDo('zadania'));

  if (glWidok === 'minimalny') {
    const czesci = [glOdmiana(doZrobienia.length, 'zadanie na dziś', 'zadania na dziś', 'zadań na dziś')];
    if (g.poTerminie.length) czesci.push(g.poTerminie.length + ' po terminie');
    if (zrobioneDzis) czesci.push(zrobioneDzis + ' zrobione');
    box.append(glEl('p', 'glPodsumowanie', czesci.join(' · ')), otworz);
    return;
  }

  if (glWidok === 'liczby') {
    const liczniki = glEl('div', 'glLiczniki');
    liczniki.append(
      glLicznik(doZrobienia.length, 'na dziś'),
      glLicznik(g.poTerminie.length, 'po terminie', g.poTerminie.length ? 'alarm' : ''),
      glLicznik(zrobioneDzis, 'zrobione dziś'),
      glLicznik(g.wkrotce.length, 'w ciągu 7 dni'));
    box.append(liczniki);
  }

  if (glWidok === 'kafelki') {
    const duze = glEl('p', 'glDuzaLiczba');
    duze.append(glEl('b', null, String(doZrobienia.length)), ' na dziś');
    if (g.poTerminie.length) duze.append(glEl('span', 'glAlarm', ' · ' + g.poTerminie.length + ' po terminie'));
    box.append(duze);
    const najwazniejsze = g.poTerminie.concat(doZrobienia).slice(0, 3);
    if (najwazniejsze.length) box.append(glListaZadan(null, najwazniejsze));
    else box.append(glEl('p', 'glPusto', 'Na dziś wszystko zrobione.'));
    box.append(otworz);
    return;
  }

  // plan dnia i panel z liczbami: pełne listy
  if (pusto) box.append(glEl('p', 'glPusto', 'Na dziś nie masz zadań z terminem.'));
  if (g.poTerminie.length) box.append(glListaZadan('Po terminie (' + g.poTerminie.length + ')', g.poTerminie, 'poTerminie'));
  if (g.dzis.length) box.append(glListaZadan('Dziś (' + doZrobienia.length + ' do zrobienia)', g.dzis));
  if (g.wkrotce.length) {
    if (glWidok === 'dzien') box.append(glListaZadan('Wkrótce', g.wkrotce.slice(0, 5), 'wkrotce'));
    else box.append(glEl('p', 'glWkrotce', 'Wkrótce: ' + g.wkrotce.slice(0, 5).map((t) => t.title + ' (' + glKiedy(t.due_date) + ')').join(', ')));
  }
  box.append(otworz);
}

// ===== blok „Z gwiazdką”: oznaczone zadania, notatki, linki i hasła (gwiazdki.js) =====
const GL_GW_RODZAJE = [
  { rodzaj: 'zadanie', tytul: 'Zadania', dane: () => glDane.zadania, nazwa: (x) => x.title },
  { rodzaj: 'notatka', tytul: 'Notatki', dane: () => glDane.notatki, nazwa: (x) => x.title },
  { rodzaj: 'link', tytul: 'Linki', dane: () => glDane.linki, nazwa: (x) => (x.nazwa || '').trim() || x.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') },
  { rodzaj: 'haslo', tytul: 'Hasła', dane: () => glDane.hasla, nazwa: (x) => x.service },
];

// oznaczone gwiazdką elementy każdego rodzaju
function glUlubione() {
  if (typeof gwJest !== 'function') return GL_GW_RODZAJE.map((r) => ({ ...r, lista: [] }));
  return GL_GW_RODZAJE.map((r) => ({ ...r, lista: (r.dane() || []).filter((x) => gwJest(r.rodzaj, x.id)) }));
}

// jeden wiersz: link otwiera stronę, reszta przenosi do swojej sekcji
function glUlubionyEl(r, x) {
  const li = glEl('li', 'glZadanie glUlubiony' + (r.rodzaj === 'zadanie' && x.done ? ' zrobione' : ''));
  li.dataset.rodzaj = r.rodzaj;
  let e;
  if (r.rodzaj === 'link') {
    e = glEl('a', 'btn glZadanieTytul glUlubionyTytul', r.nazwa(x) || '(bez nazwy)');
    e.href = x.url;
    e.target = '_blank';
    e.rel = 'noopener noreferrer';
    e.title = x.url;
  } else {
    e = glBtn(r.nazwa(x) || '(bez tytułu)', 'glZadanieTytul glUlubionyTytul', () => glOtworzUlubiony(r.rodzaj, x));
  }
  li.append(e);
  if (r.rodzaj === 'zadanie' && x.due_date) {
    const t = glEl('span', 'glZadanieTermin', x.due_date === glDzis() ? 'dziś' : glKiedy(x.due_date));
    if (!x.done && x.due_date < glDzis()) t.classList.add('poTerminie');
    li.append(t);
  }
  return li;
}

function glOtworzUlubiony(rodzaj, x) {
  if (rodzaj === 'zadanie') return glOtworzZadanie(x.id);
  if (rodzaj === 'notatka') return glOtworzWynik({ rodzaj: 'notatka', id: x.id, tytul: x.title });
  if (rodzaj === 'haslo') {
    glIdzDo('hasla');
    // przy odblokowanym sejfie od razu okienko wpisu; inaczej zostaje prośba o hasło główne
    if (typeof hasloGlowne !== 'undefined' && hasloGlowne && typeof hasOtworzOkno === 'function') hasOtworzOkno(x.id);
  }
}

function glRysujUlubione() {
  const box = el('glUlubione');
  if (!box || !glDane) return;
  box.replaceChildren();
  if (typeof gwBrakTabeli !== 'undefined' && gwBrakTabeli) { box.append(glEl('p', 'glBlad', GW_BRAK_SQL)); return; }
  const grupy = glUlubione();
  const razem = grupy.reduce((s, g) => s + g.lista.length, 0);
  if (!razem) {
    box.append(glEl('p', 'glPusto', 'Nic nie ma gwiazdki. Oznacz zadanie, notatkę, link albo hasło przyciskiem „Oznacz gwiazdką”.'));
    return;
  }
  const niepuste = grupy.filter((g) => g.lista.length);

  if (glWidok === 'minimalny') {
    box.append(glEl('p', 'glPodsumowanie', '★ ' + niepuste.map((g) => g.tytul.toLowerCase() + ': ' + g.lista.length).join(' · ')));
    return;
  }
  if (glWidok === 'liczby') {
    const liczniki = glEl('div', 'glLiczniki');
    grupy.forEach((g) => liczniki.append(glLicznik(g.lista.length, g.tytul.toLowerCase())));
    box.append(liczniki);
  }
  if (glWidok === 'kafelki') {
    const duze = glEl('p', 'glDuzaLiczba');
    duze.append(glEl('b', null, String(razem)), ' z gwiazdką');
    box.append(duze);
    const ul = glEl('ul', 'glZadaniaLista glUlubioneLista');
    niepuste.flatMap((g) => g.lista.map((x) => [g, x])).slice(0, 5).forEach(([g, x]) => ul.append(glUlubionyEl(g, x)));
    box.append(ul);
    return;
  }
  // plan dnia i panel z liczbami: listy w grupach
  niepuste.forEach((g) => {
    const grupa = glEl('div', 'glZadaniaGrupa glUlubioneGrupa');
    grupa.dataset.rodzaj = g.rodzaj;
    grupa.append(glEl('p', 'glGrupaTytul', g.tytul + ' (' + g.lista.length + ')'));
    const ul = glEl('ul', 'glZadaniaLista glUlubioneLista');
    g.lista.forEach((x) => ul.append(glUlubionyEl(g, x)));
    grupa.append(ul);
    box.append(grupa);
  });
}

// przyciski szybkiego startu z planów (maks. ile)
function glPrzyciskiPlanow(ile) {
  const p = glEl('div', 'glPlany');
  glDane.plany.slice(0, ile).forEach((plan) => {
    const b = glBtn('▶ ' + plan.nazwa, 'glPlanBtn', () => glZacznijTrening(plan.id));
    b.title = 'Zacznij trening z planu „' + plan.nazwa + '”';
    p.append(b);
  });
  if (glDane.plany.length > ile) p.append(glBtn('Więcej planów →', 'glDalej', () => glIdzDoTreningu('trPlany')));
  return p;
}

function glOstatniTekst(s) {
  if (!s.ostatni) return 'Nie masz jeszcze żadnego treningu.';
  return 'Ostatni: ' + s.ostatni.nazwa + ', ' + glKrotkaData(s.ostatni.data) + ' (' + glKiedy(s.ostatni.data) + ')';
}

function glRysujTrening() {
  const box = el('glTrening');
  box.replaceChildren();
  if (glDane.treningBlad) { box.append(glEl('p', 'glBlad', 'Nie udało się wczytać treningów: ' + glDane.treningBlad)); return; }
  const s = glStatyTreningu();
  const tydzien = glOdmiana(s.tydzien, 'trening', 'treningi', 'treningów') + ' w tym tygodniu';

  // dzisiejszy trening: można do niego wrócić
  const dzisiaj = () => {
    const d = glEl('div', 'glDzisTrening');
    d.append(glEl('span', null, 'Dziś: ' + s.dzisiejszy.nazwa + ' '),
      glBtn('Kontynuuj →', 'glKontynuuj', () => glKontynuujTrening(s.dzisiejszy.id)));
    return d;
  };
  // start z planu albo zachęta do utworzenia planu
  const start = (ile) => {
    if (glDane.plany.length) return glPrzyciskiPlanow(ile);
    const d = glEl('div', 'glPlany');
    d.append(glEl('span', 'glPusto', 'Nie masz jeszcze planów. '), glBtn('Utwórz plan →', 'glDalej', () => glIdzDoTreningu('trPlany')));
    return d;
  };

  if (glWidok === 'minimalny') {
    box.append(glEl('p', 'glPodsumowanie', tydzien + ' · ' + (s.ostatni ? 'ostatni ' + glKiedy(s.ostatni.data) : 'brak treningów')));
    box.append(s.dzisiejszy ? dzisiaj() : start(3));
    return;
  }

  if (glWidok === 'kafelki') {
    const duze = glEl('p', 'glDuzaLiczba');
    duze.append(glEl('b', null, String(s.tydzien)), ' w tym tygodniu');
    box.append(duze, glEl('p', 'glOstatni', glOstatniTekst(s)));
    box.append(s.dzisiejszy ? dzisiaj() : start(3));
    return;
  }

  if (glWidok === 'liczby') {
    const liczniki = glEl('div', 'glLiczniki');
    const dni = s.ostatni ? glRoznicaDni(s.ostatni.data, glDzis()) : '–';
    liczniki.append(
      glLicznik(s.tydzien, 'w tym tygodniu'),
      glLicznik(s.miesiac, 'w tym miesiącu'),
      glLicznik(dni, 'dni od ostatniego'),
      glLicznik(glDane.plany.length, 'planów'));
    box.append(liczniki, glSlupki(s.tygodnie));
  } else {
    box.append(glEl('p', 'glOstatni', tydzien + ' · ' + glOstatniTekst(s)));
  }
  if (s.dzisiejszy) box.append(dzisiaj());
  else {
    box.append(glEl('p', 'glGrupaTytul', 'Zacznij trening:'));
    box.append(start(6));
  }
}

// słupki: treningi w ostatnich tygodniach (sam CSS, bez Chart.js)
function glSlupki(tygodnie) {
  const max = Math.max(1, ...tygodnie.map((t) => t.ile));
  const wykres = glEl('div', 'glSlupki');
  wykres.setAttribute('role', 'img');
  wykres.setAttribute('aria-label', 'Treningi w ostatnich ' + tygodnie.length + ' tygodniach: ' + tygodnie.map((t) => t.ile).join(', '));
  tygodnie.forEach((t) => {
    const kol = glEl('div', 'glSlupekKol');
    kol.title = 'Tydzień od ' + glKrotkaData(t.start) + ': ' + glOdmiana(t.ile, 'trening', 'treningi', 'treningów');
    const slupek = glEl('div', 'glSlupek');
    slupek.style.height = Math.round((t.ile / max) * 100) + '%';
    if (!t.ile) slupek.classList.add('zero');
    kol.append(glEl('span', 'glSlupekLiczba', String(t.ile)), slupek, glEl('span', 'glSlupekPodpis', t.start.slice(8, 10) + '.' + t.start.slice(5, 7)));
    wykres.append(kol);
  });
  const opis = glEl('div', 'glWykres');
  opis.append(glEl('p', 'glGrupaTytul', 'Treningi w tygodniach'), wykres);
  return opis;
}

// ===== kalendarz (dane i okienko z kalendarz.js: kalWydarzenia, kalElementy, kalPozycja, kalOtworzEdycje) =====

const glKalGotowy = () => typeof kalElementy === 'function' && typeof kalPozycja === 'function';

// „Dziś · pon 14 gru”, „Jutro · wt 15 gru”, „śr 16 gru”
function glKalTytulDnia(d) {
  const n = glRoznicaDni(glDzis(), d);
  return (n === 0 ? 'Dziś · ' : n === 1 ? 'Jutro · ' : '') + glKrotkaData(d);
}

// czy pozycja jeszcze trwa albo dopiero będzie (dzisiejsze wydarzenie z godzinami: koniec, a bez końca początek, po teraz)
function glKalAktualne(e) {
  if (e.typ !== 'wydarzenie' || e.data > glDzis() || e.w.caly_dzien) return true;
  return String(e.w.do || e.w.od).slice(0, 5) >= new Date().toTimeString().slice(0, 5);
}

// najbliższe wydarzenie, które jeszcze się nie skończyło
function glKalNajblizsze(elementy) {
  return elementy.find((e) => e.typ === 'wydarzenie' && glKalAktualne(e)) || null;
}

// lista pogrupowana po dniach (plan dnia, panel z liczbami)
function glKalListaDni(elementy) {
  const box = glEl('div', 'glKalLista');
  const doPokazania = elementy.slice(0, GL_KAL_MAKS);
  let dzien = null;
  let lista = null;
  doPokazania.forEach((e) => {
    if (e.data !== dzien) {
      dzien = e.data;
      const grupa = glEl('div', 'glKalDzien' + (dzien === glDzis() ? ' dzis' : ''));
      grupa.append(glEl('p', 'glGrupaTytul glKalDzienTytul', glKalTytulDnia(dzien)));
      lista = glEl('div', 'kalLista');
      grupa.append(lista);
      box.append(grupa);
    }
    lista.append(kalPozycja(e, false));
  });
  if (elementy.length > doPokazania.length) box.append(glEl('p', 'glWiecej', 'i jeszcze ' + (elementy.length - doPokazania.length) + '…'));
  return box;
}

function glKalOpisZakresu() {
  return { 1: 'dziś', 7: 'w ciągu 7 dni', 14: 'w ciągu 14 dni', 30: 'w ciągu 30 dni' }[glKalDni];
}

function glRysujKalendarz() {
  const box = el('glKalendarz');
  if (!box) return;
  el('glKalZakres').querySelectorAll('.glKalZakresBtn').forEach((b) => {
    b.setAttribute('aria-pressed', Number(b.dataset.dni) === glKalDni ? 'true' : 'false');
  });
  box.replaceChildren();
  if (!glKalGotowy()) { box.append(glEl('p', 'glBlad', 'Brak modułu kalendarza (js/kalendarz.js).')); return; }
  if (!kalWczytano) { box.append(glEl('p', 'glPusto', 'Wczytuję kalendarz…')); return; }

  const dzis = glDzis();
  const doDnia = glDodajDni(dzis, glKalDni - 1);
  // liczniki zawsze na 30 dni, lista według wybranego zakresu
  const miesiac = kalElementy(dzis, glDodajDni(dzis, 29), { zadania: true });
  const elementy = miesiac.filter((e) => e.data <= doDnia);
  const wydarzenia = (lista) => lista.filter((e) => e.typ === 'wydarzenie');
  const ileDzis = wydarzenia(miesiac.filter((e) => e.data === dzis)).length;
  const ileTydzien = wydarzenia(miesiac.filter((e) => e.data <= glDodajDni(dzis, 6))).length;
  const prosby = kalWydarzenia.filter((w) => w.usun_prosba && w.user_id === mojeId).length;
  const najblizsze = glKalNajblizsze(miesiac);
  const otworz = glBtn('Otwórz kalendarz →', 'glDalej', () => glIdzDo('kalendarz'));

  if (kalBrakTabel) box.append(glEl('p', 'glBlad', 'Wydarzenia wymagają pliku sql/kalendarz/kalendarz.sql w Supabase. Widać tylko terminy zadań.'));
  const prosbyEl = () => glEl('p', 'glAlarm glKalProsby', glOdmiana(prosby, 'prośba', 'prośby', 'próśb') + ' o usunięcie czeka na Ciebie');

  if (glWidok === 'minimalny') {
    const czesci = [glOdmiana(ileDzis, 'wydarzenie dziś', 'wydarzenia dziś', 'wydarzeń dziś')];
    if (najblizsze) czesci.push('najbliższe: ' + najblizsze.w.tytul + ' (' + (najblizsze.data === dzis ? '' : glKiedy(najblizsze.data) + ', ') + kalOpisGodzin(najblizsze.w) + ')');
    box.append(glEl('p', 'glPodsumowanie', czesci.join(' · ')));
    if (prosby) box.append(prosbyEl());
    box.append(otworz);
    return;
  }

  if (glWidok === 'kafelki') {
    const duze = glEl('p', 'glDuzaLiczba');
    duze.append(glEl('b', null, String(ileDzis)), ' dziś');
    duze.append(glEl('span', null, ' · ' + wydarzenia(elementy).length + ' ' + glKalOpisZakresu()));
    box.append(duze);
    if (prosby) box.append(prosbyEl());
    const nastepne = elementy.filter(glKalAktualne).slice(0, 3);
    if (nastepne.length) {
      const lista = glEl('div', 'kalLista');
      nastepne.forEach((e) => lista.append(kalPozycja(e, true)));
      box.append(lista);
    } else {
      box.append(glEl('p', 'glPusto', 'Nic zaplanowanego ' + glKalOpisZakresu() + '.'));
    }
    box.append(otworz);
    return;
  }

  if (glWidok === 'liczby') {
    const liczniki = glEl('div', 'glLiczniki');
    liczniki.append(
      glLicznik(ileDzis, 'dziś'),
      glLicznik(ileTydzien, 'w ciągu 7 dni'),
      glLicznik(wydarzenia(miesiac).length, 'w ciągu 30 dni'),
      glLicznik(prosby, 'do zatwierdzenia', prosby ? 'alarm' : ''));
    box.append(liczniki);
  } else if (prosby) {
    box.append(prosbyEl());
  }

  if (!elementy.length) box.append(glEl('p', 'glPusto', 'Nic zaplanowanego ' + glKalOpisZakresu() + '.'));
  else box.append(glKalListaDni(elementy));
  box.append(otworz);
}

function glUstawZakresKalendarza(dni) {
  if (!GL_KAL_ZAKRESY.includes(dni)) return;
  glKalDni = dni;
  try { localStorage.setItem(GL_KAL_KLUCZ, String(dni)); } catch (e) { /* tylko do przeładowania */ }
  glRysujKalendarz();
}

// świeże wydarzenia przy wejściu na stronę główną (wspólne mogły się zmienić); przy starcie wczytuje je app.js
function glOdswiezKalendarz() {
  if (!glKalGotowy() || typeof wczytajKalendarz !== 'function') return;
  if (kalWczytano && Date.now() - kalWczytano > 60000) wczytajKalendarz().catch((e) => console.error('Kalendarz:', e));
}

function glNoweWydarzenie() {
  if (typeof kalOtworzEdycje === 'function') kalOtworzEdycje(null, { data: glDzis() });
}

// ===== akcje: zadania i trening =====

async function glOdhaczZadanie(t, check) {
  check.disabled = true;
  const { error } = await db.from('tasks').update({ done: check.checked }).eq('id', t.id);
  check.disabled = false;
  if (error) { check.checked = !check.checked; alert('Błąd: ' + error.message); return; }
  t.done = check.checked;
  glRysujZadania();
  if (typeof wczytajZadania === 'function') wczytajZadania();   // lista w sekcji Zadania też się zmienia
}

function glOtworzZadanie(id) {
  glIdzDo('zadania');
  if (typeof otworzZadanie === 'function') otworzZadanie(id);
}

function glIdzDoTreningu(zakladka) {
  glIdzDo('trening');
  if (typeof pokazTr === 'function') pokazTr(zakladka);
}

async function glZacznijTrening(planId) {
  glIdzDo('trening');
  if (typeof zacznijTreningZPlanu === 'function') await zacznijTreningZPlanu(planId);
}

async function glKontynuujTrening(id) {
  glIdzDoTreningu('trSesja');
  if (typeof wczytajTreningi !== 'function' || typeof edytujWybranyTrening !== 'function') return;
  await wczytajTreningi(String(id));
  await edytujWybranyTrening();
}

// ===== wyszukiwarka =====

async function glPobierzDoSzukania() {
  const [z, n, l, s] = await Promise.all([
    db.from('tasks').select('id, title, description, due_date, done'),
    db.from('notes').select('id, title, content').eq('user_id', mojeId),
    db.from('linki').select('id, nazwa, url, opis, kategorie').eq('user_id', mojeId),
    db.from('sciagi').select('id, tytul, tresc, tagi').eq('user_id', mojeId),
  ]);
  // brak tabeli (np. nieuruchomiony linki.sql) nie psuje reszty
  const dane = (w) => (w.error ? [] : w.data || []);
  const wpis = (rodzaj, id, tytul, tekst, extra) => ({ rodzaj, id, tytul: tytul || '', tekst: tekst || '', szukaj: glNormalizuj((tytul || '') + ' ' + (tekst || '')), ...extra });
  glSzukajDane = [].concat(
    dane(z).map((x) => wpis('zadanie', x.id, x.title, zalTekst(x.description))),
    dane(n).map((x) => wpis('notatka', x.id, x.title, zalTekst(x.content))),
    dane(l).map((x) => wpis('link', x.id, (x.nazwa || '').trim() || x.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
      [x.url, x.opis, (x.kategorie || []).map((k) => '#' + k).join(' ')].filter(Boolean).join(' '), { url: x.url })),
    dane(s).map((x) => wpis('sciaga', x.id, x.tytul, (x.tagi || '') + ' ' + (x.tresc || ''))),
  );
  return glSzukajDane;
}

const GL_RODZAJE = { zadanie: 'Zadania', notatka: 'Notatki', link: 'Linki', sciaga: 'Ściągi' };

// krótki fragment tekstu wokół pierwszego trafienia
function glFragment(tekst, slowo) {
  const plaski = String(tekst).replace(/\s+/g, ' ').trim();
  if (!plaski) return '';
  const i = glNormalizuj(plaski).indexOf(slowo);
  if (i < 0) return plaski.length > 90 ? plaski.slice(0, 90) + '…' : plaski;
  const od = Math.max(0, i - 30);
  return (od > 0 ? '…' : '') + plaski.slice(od, od + 90) + (od + 90 < plaski.length ? '…' : '');
}

async function glSzukaj() {
  const zapytanie = el('glSzukaj').value;
  const slowa = glNormalizuj(zapytanie).split(/\s+/).filter(Boolean);
  const wyniki = el('glWyniki');
  const info = el('glSzukajInfo');
  if (!slowa.length) { wyniki.replaceChildren(); info.textContent = ''; return; }

  if (!glSzukajDane) {
    info.textContent = 'Szukam…';
    if (!glSzukajObietnica) glSzukajObietnica = glPobierzDoSzukania();
    try { await glSzukajObietnica; } catch (e) { info.textContent = 'Nie udało się pobrać danych do wyszukiwania.'; glSzukajObietnica = null; return; }
    if (el('glSzukaj').value !== zapytanie) return;   // w międzyczasie wpisano coś innego
  }

  const trafione = glSzukajDane.filter((w) => slowa.every((s) => w.szukaj.includes(s)));
  wyniki.replaceChildren();
  info.textContent = trafione.length ? 'Znaleziono: ' + trafione.length : 'Nic nie znaleziono.';
  Object.keys(GL_RODZAJE).forEach((rodzaj) => {
    const z = trafione.filter((w) => w.rodzaj === rodzaj);
    if (!z.length) return;
    const grupa = glEl('div', 'glWynikiGrupa');
    grupa.dataset.rodzaj = rodzaj;
    grupa.append(glEl('p', 'glGrupaTytul', GL_RODZAJE[rodzaj] + ' (' + z.length + ')'));
    z.slice(0, GL_MAKS_WYNIKOW).forEach((w) => grupa.append(glWynikEl(w, slowa[0])));
    if (z.length > GL_MAKS_WYNIKOW) grupa.append(glEl('p', 'glWiecej', 'i jeszcze ' + (z.length - GL_MAKS_WYNIKOW) + '…'));
    wyniki.append(grupa);
  });
}

// wynik: link otwiera się w nowej karcie, reszta przenosi do swojej sekcji
function glWynikEl(w, slowo) {
  let e;
  if (w.rodzaj === 'link') {
    e = glEl('a', 'glWynik');
    e.href = w.url;
    e.target = '_blank';
    e.rel = 'noopener noreferrer';
  } else {
    e = glEl('button', 'btn glWynik');
    e.type = 'button';
    e.addEventListener('click', () => glOtworzWynik(w));
  }
  e.dataset.rodzaj = w.rodzaj;
  e.append(glEl('span', 'glWynikTytul', w.tytul || '(bez tytułu)'));
  const fragment = glFragment(w.tekst, slowo);
  if (fragment) e.append(glEl('span', 'glWynikTekst', fragment));
  return e;
}

function glOtworzWynik(w) {
  if (w.rodzaj === 'zadanie') return glOtworzZadanie(w.id);
  if (w.rodzaj === 'sciaga') {
    glIdzDo('nauka');
    if (typeof otworzSciageZ === 'function') otworzSciageZ(w.id);
    return;
  }
  if (w.rodzaj === 'notatka') {
    glIdzDo('notatki');
    // notatki nie mają osobnego widoku: przewijamy do notatki o tym tytule i ją podświetlamy
    const li = [...el('listaNotatek').children].find((x) => {
      if (w.id !== undefined && x.dataset.id !== undefined) return x.dataset.id === String(w.id);
      const b = x.querySelector('b');
      return b && b.textContent === w.tytul;
    });
    if (li) {
      li.scrollIntoView({ block: 'center' });
      li.classList.add('glPodswietlona');
      setTimeout(() => li.classList.remove('glPodswietlona'), 2500);
    }
  }
}

// ===== szybkie dodawanie =====

const GL_TYTULY_OKNA = { zadanie: 'Nowe zadanie', notatka: 'Nowa notatka', link: 'Nowy link' };

function glOtworzOkno(rodzaj) {
  glRodzaj = rodzaj;
  el('glOknoTytul').textContent = GL_TYTULY_OKNA[rodzaj];
  el('glOkno').querySelectorAll('.glFormularz').forEach((f) => {
    f.hidden = f.dataset.rodzaj !== rodzaj;
    f.querySelectorAll('input, textarea').forEach((p) => { p.value = ''; });
  });
  el('glZadTermin').value = glDzis();
  el('glOknoBlad').hidden = true;
  el('glZapisz').disabled = false;
  el('glOkno').showModal();
  el({ zadanie: 'glZadTytul', notatka: 'glNotTytul', link: 'glLinkUrl' }[rodzaj]).focus();
}

function glBladOkna(tekst, pole) {
  const b = el('glOknoBlad');
  b.textContent = tekst;
  b.hidden = false;
  if (pole) el(pole).focus();
}

async function glZapiszOkno() {
  let tabela;
  let dane;
  let odswiez;
  if (glRodzaj === 'zadanie') {
    const tytul = el('glZadTytul').value.trim();
    if (!tytul) return glBladOkna('Podaj tytuł zadania.', 'glZadTytul');
    tabela = 'tasks';
    dane = { title: tytul, description: el('glZadOpis').value, due_date: el('glZadTermin').value || null };
    odswiez = 'wczytajZadania';
  } else if (glRodzaj === 'notatka') {
    const tytul = el('glNotTytul').value.trim();
    if (!tytul) return glBladOkna('Podaj tytuł notatki.', 'glNotTytul');
    tabela = 'notes';
    dane = { title: tytul, content: el('glNotTresc').value };
    odswiez = 'wczytajNotatki';
  } else {
    const url = glPoprawAdres(el('glLinkUrl').value);
    if (!url) return glBladOkna('Podaj poprawny adres strony, np. youtube.com albo https://github.com', 'glLinkUrl');
    tabela = 'linki';
    dane = { url, nazwa: el('glLinkNazwa').value.trim() || null };
    odswiez = 'wczytajLinki';
  }

  el('glZapisz').disabled = true;
  const { error } = await db.from(tabela).insert(dane);
  el('glZapisz').disabled = false;
  if (error) return glBladOkna('Błąd: ' + error.message);

  el('glOkno').close();
  glKomunikat('Dodano ✓ ' + (dane.title || dane.nazwa || dane.url));
  if (typeof window[odswiez] === 'function') Promise.resolve(window[odswiez]()).catch((e) => console.error('Błąd w ' + odswiez + ':', e));
  wczytajGlowna().catch((e) => console.error('Strona główna:', e));
}

// ===== menu Widok ▾ =====

function pokazWybranyWidokGlownej() {
  el('glWidokIkona').textContent = GL_WIDOK_ZNAK[glWidok];
  el('glWidokMenu').querySelectorAll('.glWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === glWidok;
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.classList.toggle('aktywna', wybrany);
    o.querySelector('.glWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function otworzMenuWidokuGlownej() {
  el('glWidokMenu').hidden = false;
  el('glWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('glWidokMenu').querySelector('.glWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuWidokuGlownej(wrocFokus) {
  if (el('glWidokMenu').hidden) return;
  el('glWidokMenu').hidden = true;
  el('glWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('glWidokBtn').focus();
}

function ustawWidokGlownej(widok) {
  if (!GL_WIDOKI.includes(widok)) return;
  glWidok = widok;
  try { localStorage.setItem(GL_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybranyWidokGlownej();
  zamknijMenuWidokuGlownej(true);
  glRysuj();
}

// ===== start i zdarzenia =====

(function () {
  const sekcja = el('glowna');
  if (!sekcja) { console.error('Brak #glowna w app.html'); return; }

  el('glBloki').querySelectorAll('.glBlok').forEach(glZbudujSterowanie);
  glPokazUklad();
  pokazWybranyWidokGlownej();
  el('glBloki').dataset.widok = glWidok;

  // przy każdym pokazaniu strony głównej: świeże dane i chodzący zegar
  const app = el('aplikacja');
  const wejscie = () => {
    if (sekcja.hidden || app.hidden) return;
    glStartZegara();
    wczytajGlowna().catch((e) => console.error('Strona główna:', e));
    glOdswiezKalendarz();
  };
  let bylaWidoczna = false;
  const obserwator = () => {
    const widoczna = !sekcja.hidden && !app.hidden;
    if (widoczna && !bylaWidoczna) wejscie();
    if (!widoczna && glEdycja) glPrzelaczEdycje(false);
    bylaWidoczna = widoczna;
  };
  new MutationObserver(obserwator).observe(sekcja, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(obserwator).observe(app, { attributes: true, attributeFilter: ['hidden'] });

  el('glOdswiez').addEventListener('click', () => {
    wczytajGlowna().catch((e) => console.error('Strona główna:', e));
    if (typeof wczytajKalendarz === 'function') wczytajKalendarz().catch((e) => console.error('Kalendarz:', e));
  });
  el('glDostosujBtn').addEventListener('click', () => glPrzelaczEdycje());
  el('glGotowe').addEventListener('click', () => { glPrzelaczEdycje(false); el('glDostosujBtn').focus(); });
  el('glDomyslne').addEventListener('click', glDomyslnyUklad);

  // wyszukiwarka: na bieżąco (z małym opóźnieniem), Esc czyści, Enter otwiera pierwszy wynik, ↓ przechodzi do wyników
  const szukaj = el('glSzukaj');
  szukaj.addEventListener('input', () => {
    clearTimeout(glSzukajCzas);
    glSzukajCzas = setTimeout(() => glSzukaj(), 200);
  });
  szukaj.addEventListener('keydown', (e) => {
    const pierwszy = el('glWyniki').querySelector('.glWynik');
    if (e.key === 'Escape' && szukaj.value) { e.preventDefault(); szukaj.value = ''; glSzukaj(); }
    else if (e.key === 'Enter' && pierwszy) { e.preventDefault(); pierwszy.click(); }
    else if (e.key === 'ArrowDown' && pierwszy) { e.preventDefault(); pierwszy.focus(); }
  });
  el('glWyniki').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const lista = [...el('glWyniki').querySelectorAll('.glWynik')];
    const i = lista.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) szukaj.focus();
    else lista[Math.max(0, Math.min(lista.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  // „/” na stronie głównej przenosi do wyszukiwarki (gdy nie piszesz w innym polu)
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || sekcja.hidden || app.hidden) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    if (document.querySelector('dialog[open]') || glBlok('szukaj').hidden) return;
    e.preventDefault();
    szukaj.focus();
  });

  // blok kalendarza: zakres dni i nowe wydarzenie (okienko z kalendarz.js)
  el('glKalZakres').querySelectorAll('.glKalZakresBtn').forEach((b) => b.addEventListener('click', () => glUstawZakresKalendarza(Number(b.dataset.dni))));
  el('glKalNowy').addEventListener('click', glNoweWydarzenie);

  // szybkie dodawanie
  el('glSzybkie').querySelectorAll('.glSzybkiBtn').forEach((b) => b.addEventListener('click', () => glOtworzOkno(b.dataset.rodzaj)));
  const okno = el('glOkno');
  el('glAnuluj').addEventListener('click', () => okno.close());
  el('glZapisz').addEventListener('click', glZapiszOkno);
  okno.addEventListener('click', (e) => { if (e.target === okno) okno.close(); });
  okno.addEventListener('keydown', (e) => {
    const wPolu = e.target.tagName === 'INPUT' && e.target.type !== 'date';
    if (e.key === 'Enter' && ((e.ctrlKey || e.metaKey) || wPolu)) { e.preventDefault(); glZapiszOkno(); }
  });

  // menu Widok ▾
  const menu = el('glWidokMenu');
  el('glWidokBtn').addEventListener('click', () => (menu.hidden ? otworzMenuWidokuGlownej() : zamknijMenuWidokuGlownej(true)));
  el('glWidokBtn').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); otworzMenuWidokuGlownej(); }
  });
  menu.querySelectorAll('.glWidokOpcja').forEach((o) => o.addEventListener('click', () => ustawWidokGlownej(o.dataset.widok)));
  menu.addEventListener('keydown', (e) => {
    const opcje = [...menu.querySelectorAll('.glWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); zamknijMenuWidokuGlownej(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Tab') zamknijMenuWidokuGlownej(false);
  });
  document.addEventListener('click', (e) => { if (!el('glWidok').contains(e.target)) zamknijMenuWidokuGlownej(false); });

  obserwator();   // na wypadek, gdyby aplikacja była już widoczna
})();
