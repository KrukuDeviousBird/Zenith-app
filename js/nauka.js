// ===== NAUKA: część wspólna, przedmioty i egzaminy, cele, statystyki =====
// Moduł Nauka to cztery pliki (wszystkie przed menu.js i app.js):
//   nauka.js  – pomocniki, zakładki (pokazNa), przedmioty, tematy, egzaminy, cele, statystyki
//   fiszki.js – talie, fiszki, powtórka (algorytm SM-2), quiz, import i eksport
//   sciagi.js – ściągi: formatowanie, zasłona, pełny ekran, druk, zamiana na fiszki
//   sesje.js  – stoper, Pomodoro i ręcznie dopisane sesje nauki
// Tabele i funkcja SQL: nauka.sql. Wczytanie po zalogowaniu: wczytajNauke() z app.js.

// zakładka -> funkcja, która ją wczytuje
const NA_ZAKLADKI = {
  naTalie: 'wczytajTalie',
  naPowtorka: 'przygotujPowtorke',
  naSciagi: 'wczytajSciagi',
  naSesje: 'wczytajSesje',
  naStaty: 'wczytajStatyNauki',
  naPrzedmioty: 'wczytajPrzedmiotyWidok'
};

let naPrzedmiotyLista = [];   // przedmioty użytkownika (do list wyboru we wszystkich zakładkach)
let naPrzedmiotyWczytane = false;   // lista przyszła z bazy (brak id na liście = przedmiot w archiwum)

// ===================== POMOCNIKI =====================

// nEl('b', 'klasa', 'tekst') = nowy element z klasą i bezpiecznym tekstem
function nEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

// przycisk akcji (domyślnie klasa btn)
function nBtn(tekst, akcja, klasa) {
  const b = nEl('button', klasa || 'btn', tekst);
  b.type = 'button';
  b.onclick = akcja;
  return b;
}

function nPole(typ, klasa, placeholder, wartosc) {
  const i = nEl('input', klasa);
  i.type = typ;
  if (placeholder) i.placeholder = placeholder;
  if (wartosc !== undefined && wartosc !== null) i.value = wartosc;
  return i;
}

// krótkie "Zapisano ✓" na przycisku
function nMignij(przycisk) {
  const stary = przycisk.textContent;
  przycisk.textContent = 'Zapisano ✓';
  setTimeout(() => { przycisk.textContent = stary; }, 1200);
}

// ----- daty liczone lokalnie (RRRR-MM-DD), nie z serwera -----
function nFormat(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function nDzis() { return nFormat(new Date()); }
function nDataZ(s) {
  const [r, m, d] = s.split('-').map(Number);
  return new Date(r, m - 1, d);
}
function nDodajDni(s, n) {
  const d = nDataZ(s);
  d.setDate(d.getDate() + n);
  return nFormat(d);
}
function nRoznicaDni(od, doDnia) {
  return Math.round((nDataZ(doDnia) - nDataZ(od)) / 86400000);   // round: zmiana czasu letniego
}
function nPoniedzialek(s) {
  const d = nDataZ(s);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return nFormat(d);
}
function nZaIle(data) {
  const r = nRoznicaDni(nDzis(), data);
  if (r < 0) return 'minął';
  if (r === 0) return 'dziś';
  if (r === 1) return 'jutro';
  return 'za ' + r + ' dni';
}
function nKrotkaData(iso) {
  return iso ? new Date(iso).toLocaleDateString('pl-PL') : '';
}

// 1 fiszka, 2 fiszki, 5 fiszek: nOdmiana(n, ['fiszka', 'fiszki', 'fiszek'])
function nOdmiana(n, formy) {
  if (n === 1) return n + ' ' + formy[0];
  const k = n % 10;
  const s = n % 100;
  return n + ' ' + ((k >= 2 && k <= 4 && !(s >= 12 && s <= 14)) ? formy[1] : formy[2]);
}

// 75 -> "1 h 15 min"
function nCzas(min) {
  min = Math.round(min);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return m + ' min';
  return m ? h + ' h ' + m + ' min' : h + ' h';
}

// do porównań i wyszukiwania: małe litery, bez polskich znaków i interpunkcji
function nNormalizuj(s) {
  return String(s || '').toLowerCase().replace(/ł/g, 'l')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// zwraca adres tylko, jeśli to http(s); blokuje np. "javascript:"
function nBezpiecznyLink(s) {
  if (!s) return null;
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : null;
  } catch (e) { return null; }
}

function nTasuj(t) {
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

// pobranie pliku wygenerowanego w przeglądarce (eksport CSV)
function nPobierzPlik(nazwa, tresc, typ) {
  const url = URL.createObjectURL(new Blob([tresc], { type: typ }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nazwa.replace(/[\\/:*?"<>|]/g, '_');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Supabase zwraca maks. 1000 wierszy na zapytanie, więc duże tabele pobieramy porcjami
async function nPobierzWszystko(budujZapytanie) {
  const PORCJA = 1000;
  const wynik = [];
  for (let od = 0; ; od += PORCJA) {
    const { data, error } = await budujZapytanie().range(od, od + PORCJA - 1);
    if (error) return { data: null, error };
    wynik.push(...data);
    if (data.length < PORCJA) return { data: wynik, error: null };
  }
}

// wiersz-div działający jak przycisk (w środku mogą być własne przyciski)
function nWierszKlik(wiersz, akcja) {
  wiersz.setAttribute('role', 'button');
  wiersz.tabIndex = 0;
  wiersz.addEventListener('click', (e) => {
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    akcja();
  });
  wiersz.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === wiersz) {
      e.preventDefault();
      akcja();
    }
  });
}

function nUstawOtwarcie(wiersz, szczegoly, strzalka, otwarty) {
  szczegoly.hidden = !otwarty;
  wiersz.setAttribute('aria-expanded', otwarty ? 'true' : 'false');
  strzalka.textContent = otwarty ? '▾' : '▸';
}

// ===================== ZAKŁADKI =====================

// pokazuje zakładkę Nauki i wczytuje jej dane (bezWczytania = tylko przełącza)
function pokazNa(id, bezWczytania) {
  Object.keys(NA_ZAKLADKI).forEach((x) => {
    const e = el(x);
    if (e) e.hidden = (x !== id);
  });
  if (bezWczytania) return Promise.resolve();
  const nazwa = NA_ZAKLADKI[id];
  const f = window[nazwa];
  if (typeof f !== 'function') {
    console.error('Brak funkcji ' + nazwa + ' (plik modułu Nauka się nie wczytał?)');
    return Promise.resolve();
  }
  return Promise.resolve(f()).catch((e) => console.error('Błąd w ' + nazwa + ':', e));
}

// wywoływane z app.js po zalogowaniu
async function wczytajNauke() {
  await wczytajPrzedmiotyNauki();
  await pokazNa('naTalie');
}

// ===================== PRZEDMIOTY: lista wyboru =====================

async function wczytajPrzedmiotyNauki() {
  const { data, error } = await db.from('przedmioty').select('*').order('nazwa');
  if (error) { console.error('przedmioty:', error.message); return; }
  naPrzedmiotyLista = data;
  naPrzedmiotyWczytane = true;
  odswiezSelectyPrzedmiotow();
}

function nazwaPrzedmiotu(id) {
  const p = naPrzedmiotyLista.find((x) => String(x.id) === String(id));
  if (p) return p.nazwa;
  // przedmiot w archiwum (archiwum.js): talie, ściągi i sesje dalej na niego wskazują
  return id !== null && id !== undefined && id !== '' && naPrzedmiotyWczytane ? '(przedmiot w archiwum)' : '';
}

// wypełnia <select class="naPrzedmiotSelect"> (pierwsza opcja z data-pusta albo "bez przedmiotu")
function wypelnijSelectPrzedmiotu(s) {
  const stara = s.value;
  s.replaceChildren(
    new Option(s.dataset.pusta || '— bez przedmiotu —', ''),
    ...naPrzedmiotyLista.map((p) => new Option(p.nazwa, String(p.id)))
  );
  s.value = stara;
  if (s.value !== stara) s.value = '';
}

function odswiezSelectyPrzedmiotow() {
  document.querySelectorAll('select.naPrzedmiotSelect').forEach(wypelnijSelectPrzedmiotu);
}

// nowa lista wyboru przedmiotu z ustawioną wartością
function selectPrzedmiotu(wartosc) {
  const s = nEl('select', 'naPrzedmiotSelect');
  wypelnijSelectPrzedmiotu(s);
  s.value = wartosc == null ? '' : String(wartosc);
  return s;
}

function wartoscPrzedmiotu(select) {
  return select.value ? Number(select.value) : null;
}

// ===================== PRZEDMIOTY, TEMATY, EGZAMINY =====================
let przStan = {};   // { idPrzedmiotu: true/false } czy rozwinięty

async function wczytajPrzedmiotyWidok() {
  const [p, t, e, s] = await Promise.all([
    db.from('przedmioty').select('*').order('nazwa'),
    db.from('tematy').select('*').order('id'),
    db.from('egzaminy').select('*').order('data'),
    db.from('sciagi').select('id, tytul').eq('user_id', mojeId).order('tytul')
  ]);
  const blad = [p, t, e, s].find((x) => x.error);
  if (blad) return alert('Błąd: ' + blad.error.message);

  naPrzedmiotyLista = p.data;
  naPrzedmiotyWczytane = true;
  odswiezSelectyPrzedmiotow();
  rysujEgzaminy(e.data);

  const box = el('listaPrzedmiotow');
  box.replaceChildren();
  if (p.data.length === 0) {
    box.textContent = 'Nie masz jeszcze przedmiotów. Dodaj pierwszy powyżej.';
    return;
  }
  p.data.forEach((pr) => box.append(zbudujPrzedmiot(
    pr,
    t.data.filter((x) => x.przedmiot_id === pr.id),
    e.data.filter((x) => x.przedmiot_id === pr.id),
    s.data
  )));
}

// najbliższe egzaminy ze wszystkich przedmiotów
function rysujEgzaminy(egzaminy) {
  const ul = el('listaEgzaminow');
  ul.replaceChildren();
  const dzis = nDzis();
  const nadchodzace = egzaminy.filter((x) => x.data >= dzis);
  if (nadchodzace.length === 0) {
    ul.append(nEl('li', 'egzaminPusty', 'Brak zaplanowanych egzaminów.'));
    return;
  }
  nadchodzace.forEach((x) => {
    const li = nEl('li', 'egzamin');
    li.append(
      nEl('span', 'egzaminPrzedmiot', nazwaPrzedmiotu(x.przedmiot_id)), ' – ',
      nEl('span', 'egzaminNazwa', x.nazwa), ': ',
      nEl('span', 'egzaminData', x.data), ' ',
      nEl('span', 'egzaminZa', '(' + nZaIle(x.data) + ')')
    );
    ul.append(li);
  });
}

function zbudujPrzedmiot(pr, tematy, egzaminy, sciagi) {
  const div = nEl('div', 'przedmiot');
  div.id = 'przedmiot-' + pr.id;

  // ---- zwinięty wiersz: nazwa, postęp tematów, najbliższy egzamin ----
  const wiersz = nEl('div', 'przWiersz');
  const strzalka = nEl('span', 'przStrzalka');
  const zrobione = tematy.filter((x) => x.zrobiony).length;
  const pasek = nEl('progress', 'przPasek');
  pasek.max = tematy.length || 1;
  pasek.value = zrobione;
  pasek.setAttribute('aria-label', 'Postęp tematów');
  const najblizszy = egzaminy.find((x) => x.data >= nDzis());
  wiersz.append(
    strzalka,
    nEl('b', 'przNazwa', pr.nazwa),
    nEl('span', 'przPostep', tematy.length ? zrobione + '/' + tematy.length + ' tematów' : 'brak tematów'),
    pasek,
    nEl('span', 'przEgzamin', najblizszy ? najblizszy.nazwa + ': ' + nZaIle(najblizszy.data) : '')
  );

  // ---- rozwinięta część ----
  const szczegoly = nEl('div', 'przSzczegoly');

  // tematy
  szczegoly.append(nEl('h4', 'przNaglowek', 'Tematy'));
  const ulT = nEl('ul', 'przTematy');
  if (tematy.length === 0) ulT.append(nEl('li', 'przPusty', 'Dodaj pierwszy temat poniżej.'));
  tematy.forEach((t) => ulT.append(zbudujTemat(t, sciagi)));
  szczegoly.append(ulT);

  const nowy = nEl('p', 'nowyTemat');
  const tNazwa = nPole('text', 'tNazwa', 'Nowy temat');
  const tLink = nPole('url', 'tLink', 'Link do materiałów (opcjonalnie)');
  const tSciaga = selectSciagi(sciagi, null);
  const dodajT = () => dodajTemat(pr.id, tNazwa, tLink, tSciaga);
  tNazwa.addEventListener('keydown', (e) => { if (e.key === 'Enter') dodajT(); });
  nowy.append(tNazwa, ' ', tLink, ' ', tSciaga, ' ', nBtn('Dodaj temat', dodajT));
  szczegoly.append(nowy);

  // egzaminy
  szczegoly.append(nEl('h4', 'przNaglowek', 'Egzaminy'));
  const ulE = nEl('ul', 'przEgzaminy');
  egzaminy.forEach((x) => {
    const li = nEl('li', 'egzamin');
    li.append(x.nazwa + ': ' + x.data + ' (' + nZaIle(x.data) + ') ', przyciskUsun('egzaminy', x.id, wczytajPrzedmiotyWidok));
    ulE.append(li);
  });
  szczegoly.append(ulE);

  const nowyE = nEl('p', 'nowyEgzamin');
  const eNazwa = nPole('text', 'egNazwa', 'Nazwa, np. kolokwium');
  const eData = nPole('date', 'egData');
  nowyE.append(eNazwa, ' ', eData, ' ', nBtn('Dodaj egzamin', () => dodajEgzamin(pr.id, eNazwa, eData)));
  szczegoly.append(nowyE);

  // zmiana nazwy i usuwanie
  const zarz = nEl('p', 'przZarzadzanie');
  const nazwaIn = nPole('text', 'przNazwaInput', 'Nazwa przedmiotu', pr.nazwa);
  const zapisz = nBtn('Zapisz nazwę', () => zapiszNazwePrzedmiotu(pr.id, nazwaIn.value));
  zarz.append(nazwaIn, ' ', zapisz, ' ', nBtn('Usuń przedmiot', () => usunPrzedmiot(pr.id), 'btn-usun'));
  szczegoly.append(zarz);

  nWierszKlik(wiersz, () => {
    przStan[pr.id] = !przStan[pr.id];
    nUstawOtwarcie(wiersz, szczegoly, strzalka, przStan[pr.id]);
  });
  nUstawOtwarcie(wiersz, szczegoly, strzalka, !!przStan[pr.id]);

  div.append(wiersz, szczegoly);
  return div;
}

function selectSciagi(sciagi, wartosc) {
  const s = nEl('select', 'tematSciagaSelect');
  s.setAttribute('aria-label', 'Ściąga do tematu');
  s.append(new Option('— bez ściągi —', ''), ...sciagi.map((x) => new Option(x.tytul, String(x.id))));
  s.value = wartosc == null ? '' : String(wartosc);
  return s;
}

function zbudujTemat(t, sciagi) {
  const li = nEl('li', 'temat' + (t.zrobiony ? ' zrobiony' : ''));

  const cb = nEl('input', 'tematCheck');
  cb.type = 'checkbox';
  cb.checked = t.zrobiony;
  cb.setAttribute('aria-label', 'Zrobione: ' + t.nazwa);
  cb.onchange = async () => {
    const { error } = await db.from('tematy').update({ zrobiony: cb.checked }).eq('id', t.id);
    if (error) alert('Błąd: ' + error.message);
    wczytajPrzedmiotyWidok();
  };
  li.append(cb, ' ', nEl('span', 'tematNazwa', t.nazwa));

  const href = nBezpiecznyLink(t.link);
  if (href) {
    const a = nEl('a', 'tematLink', 'materiały ↗');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    li.append(' ', a);
  }
  const sc = sciagi.find((x) => x.id === t.sciaga_id);
  if (sc) li.append(' ', nBtn('📄 ' + sc.tytul, () => otworzSciageZ(sc.id), 'btn tematSciaga'));

  li.append(' ', nBtn('Edytuj', () => edytujTemat(li, t, sciagi)), ' ', przyciskUsun('tematy', t.id, wczytajPrzedmiotyWidok));
  return li;
}

// edycja tematu w miejscu: nazwa, link, ściąga
function edytujTemat(li, t, sciagi) {
  const nazwa = nPole('text', 'tNazwa', 'Temat', t.nazwa);
  const link = nPole('url', 'tLink', 'Link (opcjonalnie)', t.link || '');
  const sciaga = selectSciagi(sciagi, t.sciaga_id);
  const zapisz = nBtn('Zapisz', async () => {
    const dane = daneTematu(nazwa, link, sciaga);
    if (!dane) return;
    const { error } = await db.from('tematy').update(dane).eq('id', t.id);
    if (error) return alert('Błąd: ' + error.message);
    wczytajPrzedmiotyWidok();
  });
  li.replaceChildren(nazwa, ' ', link, ' ', sciaga, ' ', zapisz, ' ', nBtn('Anuluj', wczytajPrzedmiotyWidok));
  nazwa.focus();
}

// sprawdza pola tematu; null = błąd (komunikat już pokazany)
function daneTematu(nazwaIn, linkIn, sciagaSel) {
  const nazwa = nazwaIn.value.trim();
  const link = linkIn.value.trim();
  if (!nazwa) { alert('Podaj nazwę tematu'); return null; }
  if (link && !nBezpiecznyLink(link)) { alert('Link musi zaczynać się od http:// albo https://'); return null; }
  return { nazwa, link: link || null, sciaga_id: sciagaSel.value ? Number(sciagaSel.value) : null };
}

async function dodajTemat(przedmiot_id, nazwaIn, linkIn, sciagaSel) {
  const dane = daneTematu(nazwaIn, linkIn, sciagaSel);
  if (!dane) return;
  const { error } = await db.from('tematy').insert({ przedmiot_id, ...dane });
  if (error) return alert('Błąd: ' + error.message);
  await wczytajPrzedmiotyWidok();
  const nowe = document.querySelector('#przedmiot-' + przedmiot_id + ' .tNazwa');
  if (nowe) nowe.focus();
}

async function dodajEgzamin(przedmiot_id, nazwaIn, dataIn) {
  const nazwa = nazwaIn.value.trim();
  if (!nazwa || !dataIn.value) return alert('Podaj nazwę i datę egzaminu');
  const { error } = await db.from('egzaminy').insert({ przedmiot_id, nazwa, data: dataIn.value });
  if (error) return alert('Błąd: ' + error.message);
  wczytajPrzedmiotyWidok();
}

async function dodajPrzedmiot() {
  const nazwa = el('przNazwa').value.trim();
  if (!nazwa) return alert('Podaj nazwę przedmiotu');
  const { data, error } = await db.from('przedmioty').insert({ nazwa }).select().single();
  if (error) return alert('Błąd: ' + error.message);
  el('przNazwa').value = '';
  przStan[data.id] = true;   // nowy przedmiot od razu rozwinięty, żeby dodać tematy
  wczytajPrzedmiotyWidok();
}

async function zapiszNazwePrzedmiotu(id, nazwa) {
  nazwa = nazwa.trim();
  if (!nazwa) return alert('Nazwa nie może być pusta');
  const { error } = await db.from('przedmioty').update({ nazwa }).eq('id', id);
  if (error) return alert('Błąd: ' + error.message);
  wczytajPrzedmiotyWidok();
}

// Usuń = przeniesienie do archiwum z tematami i egzaminami (archiwum.js); talie, ściągi i sesje zachowują przedmiot
async function usunPrzedmiot(id) {
  await arPrzenies('przedmiot', id, async () => { delete przStan[id]; await wczytajPrzedmiotyWidok(); });
}

// ===================== STATYSTYKI I CELE =====================
let nsWykresy = {};   // wykresy Chart.js tej zakładki

function rysujWykresNauki(klucz, canvasId, konfig) {
  if (typeof Chart === 'undefined') return;
  if (nsWykresy[klucz]) nsWykresy[klucz].destroy();
  nsWykresy[klucz] = new Chart(el(canvasId), konfig);
}

async function wczytajStatyNauki() {
  const dzis = nDzis();
  const [dni, sesje, cele] = await Promise.all([
    db.rpc('nauka_dni', { od: nDodajDni(dzis, -365) }),
    db.from('sesje_nauki').select('przedmiot_id, minuty').gte('data', nDodajDni(dzis, -29)),
    db.from('cele_nauki').select('*').maybeSingle()
  ]);
  await wczytajDaneFiszek();
  el('nsDoPowtorki').textContent = String(wszystkieFiszki().filter(czyDoPowtorki).length);

  if (dni.error) {
    el('nsTydzien').textContent = 'błąd: ' + dni.error.message + ' (czy nauka.sql jest w bazie?)';
    return;
  }

  // dzień -> { minuty, powtorki, udane }
  const mapa = {};
  dni.data.forEach((d) => {
    mapa[d.dzien] = { minuty: Number(d.minuty), powtorki: Number(d.powtorki), udane: Number(d.udane) };
  });

  // bieżący tydzień i cele
  const pon = nPoniedzialek(dzis);
  let minTyg = 0;
  let powTyg = 0;
  Object.keys(mapa).forEach((d) => {
    if (d >= pon) { minTyg += mapa[d].minuty; powTyg += mapa[d].powtorki; }
  });
  const celMin = cele.data ? cele.data.minuty_tydzien : 300;
  const celPow = cele.data ? cele.data.powtorki_tydzien : 200;
  el('nsTydzien').textContent = nCzas(minTyg) + ' z ' + nCzas(celMin);
  el('nsTydzienPasek').max = celMin || 1;
  el('nsTydzienPasek').value = Math.min(minTyg, celMin || 1);
  el('nsPowtorki').textContent = powTyg + ' z ' + celPow;
  el('nsPowtorkiPasek').max = celPow || 1;
  el('nsPowtorkiPasek').value = Math.min(powTyg, celPow || 1);
  el('nsCelGodziny').value = Math.round(celMin / 60 * 10) / 10;
  el('nsCelPowtorki').value = celPow;

  // seria: kolejne dni z nauką (dzisiejszy dzień jeszcze nie przerywa serii)
  const aktywny = (d) => mapa[d] && (mapa[d].minuty > 0 || mapa[d].powtorki > 0);
  let seria = 0;
  let d = aktywny(dzis) ? dzis : nDodajDni(dzis, -1);
  while (aktywny(d)) { seria++; d = nDodajDni(d, -1); }
  el('nsSeria').textContent = nOdmiana(seria, ['dzień', 'dni', 'dni']);

  // ostatnie 8 tygodni
  const tygodnie = [];
  for (let i = 7; i >= 0; i--) tygodnie.push(nDodajDni(pon, -7 * i));
  const grupy = {};
  Object.keys(mapa).forEach((dz) => {
    const t = nPoniedzialek(dz);
    grupy[t] = grupy[t] || { minuty: 0, powtorki: 0, udane: 0 };
    grupy[t].minuty += mapa[dz].minuty;
    grupy[t].powtorki += mapa[dz].powtorki;
    grupy[t].udane += mapa[dz].udane;
  });
  const etykiety = tygodnie.map((t) => t.slice(8) + '.' + t.slice(5, 7));

  rysujWykresNauki('tygodnie', 'nsWykresTygodnie', {
    type: 'bar',
    data: {
      labels: etykiety,
      datasets: [{ label: 'Godziny nauki (tydzień od poniedziałku)', data: tygodnie.map((t) => Math.round((grupy[t] ? grupy[t].minuty : 0) / 6) / 10) }]
    },
    options: { scales: { y: { beginAtZero: true } } }
  });

  // podział na przedmioty z ostatnich 30 dni
  const naPrzedmiot = {};
  (sesje.data || []).forEach((s) => {
    const n = nazwaPrzedmiotu(s.przedmiot_id) || 'bez przedmiotu';
    naPrzedmiot[n] = (naPrzedmiot[n] || 0) + s.minuty;
  });
  rysujWykresNauki('przedmioty', 'nsWykresPrzedmioty', {
    type: 'doughnut',
    data: {
      labels: Object.keys(naPrzedmiot),
      datasets: [{ label: 'Godziny', data: Object.values(naPrzedmiot).map((m) => Math.round(m / 6) / 10) }]
    }
  });

  // skuteczność fiszek: % odpowiedzi ocenionych co najmniej "Trudne"
  rysujWykresNauki('skutecznosc', 'nsWykresSkutecznosc', {
    type: 'line',
    data: {
      labels: etykiety,
      datasets: [{
        label: 'Skuteczność powtórek (%)',
        data: tygodnie.map((t) => (grupy[t] && grupy[t].powtorki) ? Math.round(grupy[t].udane / grupy[t].powtorki * 100) : null),
        spanGaps: true,
        tension: 0.3
      }]
    },
    options: { scales: { y: { min: 0, max: 100 } } }
  });
}

async function zapiszCele() {
  const godziny = parseFloat(el('nsCelGodziny').value);
  const powtorki = parseInt(el('nsCelPowtorki').value);
  if (!(godziny >= 0) || !(powtorki >= 0)) return alert('Podaj cele: godziny i liczbę powtórek w tygodniu');
  const dane = { minuty_tydzien: Math.round(godziny * 60), powtorki_tydzien: powtorki };

  // jeden wiersz na użytkownika: najpierw próba zmiany, a gdy go nie ma, dodanie
  const { data, error } = await db.from('cele_nauki').update(dane).eq('user_id', mojeId).select();
  if (error) return alert('Błąd: ' + error.message);
  if (data.length === 0) {
    const { error: e2 } = await db.from('cele_nauki').insert(dane);
    if (e2) return alert('Błąd: ' + e2.message);
  }
  wczytajStatyNauki();
}

// archiwum przedmiotów: przycisk nad listą, widok zamiast zakładki
const przArchiwum = el('przPasek') ? arPodepnijSekcje({
  rodzaj: 'przedmiot', kontener: el('naPrzedmioty'), pasek: el('przPasek'), idWidoku: 'przArchiwum',
  zostaw: [el('przPasek')],
  poZmianie: async () => { await wczytajPrzedmiotyNauki(); await wczytajPrzedmiotyWidok(); }
}) : null;
