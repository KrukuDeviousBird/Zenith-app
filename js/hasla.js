let hasloGlowne = null; // trzymane tylko w pamięci strony, nigdy wysyłane ani zapisywane

function naBase64(bajty) { return btoa(String.fromCharCode(...bajty)); }
function zBase64(tekst) { return Uint8Array.from(atob(tekst), (c) => c.charCodeAt(0)); }

// z hasła głównego robi klucz szyfrujący (PBKDF2 spowalnia zgadywanie)
async function kluczZHasla(haslo, sol) {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(haslo), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: sol, iterations: 200000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// wynik: "sól.iv.szyfrogram" (wszystko w base64), zapisywane w jednej kolumnie
async function zaszyfruj(tekst, haslo) {
  const sol = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const klucz = await kluczZHasla(haslo, sol);
  const szyfr = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, klucz, new TextEncoder().encode(tekst)));
  return naBase64(sol) + '.' + naBase64(iv) + '.' + naBase64(szyfr);
}

// przy złym haśle głównym rzuca błąd, i dzięki temu wiemy, że hasło jest błędne
async function odszyfruj(zapis, haslo) {
  const [sol, iv, szyfr] = zapis.split('.').map(zBase64);
  const klucz = await kluczZHasla(haslo, sol);
  const bajty = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, klucz, szyfr);
  return new TextDecoder().decode(bajty);
}

// ===== STAN =====
// Kategorie są jawne (kolumna passwords.kategorie text[], jak nazwa serwisu), więc filtr
// i liczniki działają bez odszyfrowywania. Login i hasło zostają zaszyfrowane.

const HAS_WIDOKI = ['lista', 'grupy', 'kafelki', 'kompakt', 'tabela'];
const HAS_WIDOK_KLUCZ = 'zenithWidokHasel';
const HAS_MAX_KATEGORII = 10;
const HAS_MAX_DL_KATEGORII = 30;
const HAS_IKONY = { lista: '☰', grupy: '▤', kafelki: '▦', kompakt: '≡', tabela: '▥' };

let hasDane = [];               // wpisy z bazy (bez odszyfrowanych danych)
let hasFiltr = null;            // null = wszystkie, '' = bez kategorii, 'tekst' = kategoria
let hasSort = { kol: null, kier: 1 };
let hasZwiniete = new Set();    // zwinięte grupy w widoku „Grupy”
let hasOtwarty = null;          // id wpisu w okienku
let hasOknoDane = null;         // odszyfrowane dane wpisu w okienku (czyszczone po zamknięciu)
let hasWidok = (() => {
  try { const w = localStorage.getItem(HAS_WIDOK_KLUCZ); return HAS_WIDOKI.includes(w) ? w : 'lista'; }
  catch (e) { return 'lista'; }
})();

const hasKategorie = (p) => (Array.isArray(p.kategorie) ? p.kategorie : []);

// małe litery, bez polskich znaków
function hasNormalizuj(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '');
}

// "Bank, #praca;  bank" -> ['bank', 'praca']
function hasParsujKategorie(tekst) {
  const wynik = [];
  String(tekst || '').split(/[,;#]+/).forEach((k) => {
    const czysta = k.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, HAS_MAX_DL_KATEGORII);
    if (czysta && !wynik.includes(czysta)) wynik.push(czysta);
  });
  return wynik.slice(0, HAS_MAX_KATEGORII);
}

function hasWszystkieKategorie() {
  const zbior = new Set();
  hasDane.forEach((p) => hasKategorie(p).forEach((k) => zbior.add(k)));
  return [...zbior].sort((a, b) => a.localeCompare(b, 'pl'));
}

function hasPasujeDoSzukania(p, slowa) {
  const tekst = hasNormalizuj(p.service + ' ' + hasKategorie(p).join(' '));
  return slowa.every((s) => tekst.includes(s));
}

function hasPasujeDoFiltra(p, filtr) {
  if (filtr === null) return true;
  if (filtr === GW_FILTR) return gwJest('haslo', p.id);   // „★ Z gwiazdką” (gwiazdki.js)
  if (filtr === '') return hasKategorie(p).length === 0;
  return hasKategorie(p).includes(filtr);
}

function hasData(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function hasEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

function hasBlad(tekst) {
  const b = el('hasBlad');
  b.textContent = tekst || '';
  b.hidden = !tekst;
}

// komunikat, gdy w bazie brakuje kolumny kategorie (nie uruchomiono sql/sekcje/hasla.sql)
function hasBrakKolumny(error) {
  return error && /kategorie/i.test(error.message || '');
}
const HAS_BRAK_SQL = 'Kategorie wymagają jednego polecenia SQL: uruchom sql/sekcje/hasla.sql w Supabase (SQL Editor). Hasło zapisano bez kategorii.';

// ===== SEJF: odblokowanie i blokada =====

async function odblokujSejf() {
  const haslo = el('glowne').value;
  if (!haslo) return;

  // jeśli w sejfie coś już jest, sprawdzamy hasło próbą odszyfrowania pierwszego wpisu
  const { data, error } = await db.from('passwords').select('secret_enc').limit(1);
  if (error) { alert('Błąd: ' + error.message); return; }
  if (data.length > 0) {
    try { await odszyfruj(data[0].secret_enc, haslo); }
    catch (e) { alert('Złe hasło główne.'); return; }
  }

  hasloGlowne = haslo;
  el('glowne').value = '';
  el('sejfBlokada').hidden = true;
  el('sejf').hidden = false;
  wczytajHasla();
}

function zablokujSejf() {
  hasZamknijOkno();
  hasloGlowne = null;
  hasDane = [];
  hasFiltr = null;
  el('glowne').value = '';
  el('hasSzukaj').value = '';
  el('listaHasel').innerHTML = '';
  el('hasWidoki').innerHTML = '';
  el('hasTabelaKategorii').innerHTML = '';
  el('hasWynikInfo').textContent = '';
  hasBlad('');
  el('sejf').hidden = true;
  el('sejfBlokada').hidden = false;
}

// ===== DODAWANIE =====

async function dodajHaslo() {
  const serwis = el('hasSerwis').value.trim();
  const sekret = el('hasSekret').value;
  if (!serwis || !sekret) { alert('Wpisz nazwę serwisu i hasło.'); return; }

  const zapis = await zaszyfruj(
    JSON.stringify({ login: el('hasLogin').value, haslo: sekret }), hasloGlowne);
  const kategorie = hasParsujKategorie(el('hasKat').value);
  let { data, error } = await db.from('passwords').insert({ service: serwis, secret_enc: zapis, kategorie }).select('id').single();
  if (hasBrakKolumny(error)) {
    ({ data, error } = await db.from('passwords').insert({ service: serwis, secret_enc: zapis }).select('id').single());
    if (!error) hasBlad(HAS_BRAK_SQL);
  } else if (!error) hasBlad('');
  if (error) { alert('Błąd: ' + error.message); return; }
  await gwPoUtworzeniu('hasGw', 'haslo', data.id);   // ★ przy serwisie (gwiazdki.js)

  el('hasSerwis').value = '';
  el('hasLogin').value = '';
  el('hasSekret').value = '';
  el('hasKat').value = '';
  wczytajHasla();
}

// ===== WSPÓLNE ELEMENTY =====

// przycisk z klasą btn
function przyciskKarty(tekst, akcja) {
  const b = document.createElement('button');
  b.className = 'btn';
  b.type = 'button';
  b.textContent = tekst;
  b.onclick = akcja;
  return b;
}

// jedno pole karty: etykieta + wartość (wypełniana dopiero po rozwinięciu)
function poleKarty(etykieta) {
  const wiersz = document.createElement('p');
  wiersz.className = 'karta-pole';
  const et = document.createElement('span');
  et.className = 'karta-etykieta';
  et.textContent = etykieta + ': ';
  const wartosc = document.createElement('span');
  wartosc.className = 'karta-wartosc';
  wiersz.append(et, wartosc);
  return { wiersz, wartosc };
}

// kategorie jako znaczki (klik filtruje po kategorii)
function hasTagi(p) {
  const d = hasEl('div', 'hasTagi');
  hasKategorie(p).forEach((k) => {
    const t = hasEl('button', 'btn hasTag', '#' + k);
    t.type = 'button';
    t.title = 'Pokaż kategorię ' + k;
    t.onclick = (e) => { e.stopPropagation(); hasZamknijOkno(); hasWybierzKategorie(k); };
    d.append(t);
  });
  return d;
}

// kopiuje login albo hasło (odszyfrowuje tylko na tę chwilę); potwierdzenie na przycisku
async function hasKopiuj(p, pole, przycisk, dane) {
  try {
    const d = dane || JSON.parse(await odszyfruj(p.secret_enc, hasloGlowne));
    await navigator.clipboard.writeText(d[pole] || '');
    if (przycisk) {
      if (!przycisk.dataset.tekst) przycisk.dataset.tekst = przycisk.textContent;
      przycisk.textContent = 'Skopiowano ✓';
      clearTimeout(przycisk._czas);
      przycisk._czas = setTimeout(() => { przycisk.textContent = przycisk.dataset.tekst; }, 1200);
    }
  } catch (e) { alert('Nie udało się skopiować.'); }
}

function hasPrzyciskKopiuj(p, pole, tekst) {
  const b = przyciskKarty(tekst, null);
  b.classList.add(pole === 'login' ? 'hasKopiujLogin' : 'hasKopiujHaslo');
  b.setAttribute('aria-label', (pole === 'login' ? 'Kopiuj login: ' : 'Kopiuj hasło: ') + p.service);
  b.onclick = (e) => { e.stopPropagation(); hasKopiuj(p, pole, b); };
  return b;
}

function hasPrzyciskOkna(p) {
  const b = przyciskKarty('⋮', (e) => { e.stopPropagation(); hasOtworzOkno(p.id); });
  b.classList.add('hasMenuBtn');
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-label', 'Szczegóły: ' + p.service);
  return b;
}

// ===== WIDOK „LISTA” i „GRUPY”: zwijane karty =====
// karta jest domyślnie zwinięta (widać nazwę serwisu i kategorie);
// kliknięcie nazwy odszyfrowuje wpis i pokazuje login, hasło i przyciski
function zbudujKarteHasla(p) {
  const karta = document.createElement('li');
  karta.className = 'karta-hasla';
  karta.dataset.id = p.id;

  const naglowek = document.createElement('button');
  naglowek.className = 'btn karta-naglowek';
  naglowek.type = 'button';
  naglowek.textContent = '▸ ' + p.service;
  naglowek.setAttribute('aria-expanded', 'false');

  const szczegoly = document.createElement('div');
  szczegoly.className = 'karta-szczegoly';
  szczegoly.hidden = true;

  const login = poleKarty('Login');
  const haslo = poleKarty('Hasło');

  let dane = null; // odszyfrowane dane, trzymane tylko gdy karta jest rozwinięta

  const kopiujLogin = przyciskKarty('Kopiuj login', () => hasKopiuj(p, 'login', kopiujLogin, dane));
  const kopiujHaslo = przyciskKarty('Kopiuj hasło', () => hasKopiuj(p, 'haslo', kopiujHaslo, dane));
  const edytuj = przyciskKarty('✎ Edytuj', () => hasOtworzOkno(p.id, true, dane));
  edytuj.classList.add('hasEdytujBtn');

  const usunBtn = arPrzyciskUsun('haslo', p.id, wczytajHasla);   // do archiwum (archiwum.js)

  const przyciski = document.createElement('p');
  przyciski.className = 'karta-przyciski';
  przyciski.append(kopiujLogin, ' ', kopiujHaslo, ' ', gwPrzycisk('haslo', p.id), ' ', edytuj, ' ', usunBtn);

  szczegoly.append(login.wiersz, haslo.wiersz, przyciski);

  naglowek.onclick = async () => {
    if (!szczegoly.hidden) {            // zwijanie: czyścimy odszyfrowane dane
      szczegoly.hidden = true;
      dane = null;
      login.wartosc.textContent = '';
      haslo.wartosc.textContent = '';
      naglowek.textContent = '▸ ' + p.service;
      naglowek.setAttribute('aria-expanded', 'false');
      return;
    }
    try {                               // rozwijanie: odszyfrowujemy wpis
      dane = JSON.parse(await odszyfruj(p.secret_enc, hasloGlowne));
      login.wartosc.textContent = dane.login || '(brak loginu)';
      haslo.wartosc.textContent = dane.haslo;
      szczegoly.hidden = false;
      naglowek.textContent = '▾ ' + p.service;
      naglowek.setAttribute('aria-expanded', 'true');
    } catch (e) { alert('Nie udało się odszyfrować wpisu.'); }
  };

  karta.append(naglowek, ...[gwZnak('haslo', p.id)].filter(Boolean));   // ★ po prawej (gwiazdki.js)
  if (hasKategorie(p).length) karta.append(hasTagi(p));
  karta.append(szczegoly);
  return karta;
}

function hasZbudujGrupy(wpisy) {
  const kont = hasEl('div', 'hasGrupy');
  const grupy = hasWszystkieKategorie()
    .filter((k) => hasFiltr === null || hasFiltr === GW_FILTR || hasFiltr === k)
    .map((k) => ({ klucz: k, nazwa: k, wpisy: wpisy.filter((p) => hasKategorie(p).includes(k)) }));
  if (hasFiltr === null || hasFiltr === '' || hasFiltr === GW_FILTR) {
    grupy.push({ klucz: '', nazwa: 'Bez kategorii', wpisy: wpisy.filter((p) => hasKategorie(p).length === 0) });
  }
  grupy.filter((g) => g.wpisy.length).forEach((g) => {
    const det = hasEl('details', 'hasGrupa');
    det.dataset.grupa = g.klucz;
    det.open = !hasZwiniete.has(g.klucz);
    const sum = hasEl('summary', 'hasGrupaTytul', g.nazwa + ' ');
    sum.append(hasEl('small', 'hasGrupaLicznik', '(' + g.wpisy.length + ')'));
    det.append(sum);
    det.addEventListener('toggle', () => {
      if (det.open) hasZwiniete.delete(g.klucz); else hasZwiniete.add(g.klucz);
    });
    const ul = hasEl('ul', 'hasGrupaLista');
    g.wpisy.forEach((p) => ul.append(zbudujKarteHasla(p)));
    det.append(ul);
    kont.append(det);
  });
  return kont;
}

// ===== WIDOK „KAFELKI” =====
function hasZbudujKafelki(wpisy) {
  const kont = hasEl('div', 'hasKafelki');
  wpisy.forEach((p) => {
    const k = hasEl('button', 'btn hasKafel');
    k.type = 'button';
    k.dataset.id = p.id;
    k.setAttribute('aria-haspopup', 'dialog');
    k.title = p.service + (hasKategorie(p).length ? '\n#' + hasKategorie(p).join(' #') : '');
    k.append(
      hasEl('b', 'hasLitera', (p.service.trim()[0] || '?').toUpperCase()),
      hasEl('strong', 'hasKafelNazwa', p.service),
      hasEl('small', 'hasKafelKat', hasKategorie(p).length ? '#' + hasKategorie(p).join(' #') : 'bez kategorii'));
    const znak = gwZnak('haslo', p.id);
    if (znak) k.append(znak);
    k.onclick = () => hasOtworzOkno(p.id);
    kont.append(k);
  });
  return kont;
}

// ===== WIDOK „KOMPAKT”: jedna linia, kopiowanie bez rozwijania =====
function hasZbudujKompakt(wpisy) {
  const kont = hasEl('div', 'hasKompakt');
  wpisy.forEach((p) => {
    const w = hasEl('div', 'hasLinia');
    w.dataset.id = p.id;
    const nazwa = hasEl('button', 'btn hasLiniaNazwa', p.service);
    nazwa.type = 'button';
    nazwa.setAttribute('aria-haspopup', 'dialog');
    nazwa.onclick = () => hasOtworzOkno(p.id);
    w.append(
      nazwa,
      hasEl('small', 'hasLiniaKat', hasKategorie(p).join(', ')),
      ...[gwZnak('haslo', p.id)].filter(Boolean),
      hasPrzyciskKopiuj(p, 'login', '⧉ login'),
      hasPrzyciskKopiuj(p, 'haslo', '⧉ hasło'),
      hasPrzyciskOkna(p));
    kont.append(w);
  });
  return kont;
}

// ===== WIDOK „TABELA” (sortowanie po kliknięciu nagłówka: ▲, ▼, bez) =====
const HAS_KOLUMNY = [
  { kol: 'serwis', tytul: 'Serwis', klucz: (p) => hasNormalizuj(p.service) },
  { kol: 'kategorie', tytul: 'Kategorie', klucz: (p) => hasNormalizuj(hasKategorie(p).join(' ')) || String.fromCharCode(0xffff) },
  { kol: 'login', tytul: 'Login' },
  { kol: 'dodano', tytul: 'Dodano', klucz: (p) => p.created_at || '' },
  { kol: 'akcje', tytul: 'Akcje' },
];

function hasSortujTabele(kol) {
  if (hasSort.kol !== kol) hasSort = { kol, kier: 1 };
  else if (hasSort.kier === 1) hasSort.kier = -1;
  else hasSort = { kol: null, kier: 1 };
  rysujHasla();
  const b = el('hasTabela') && el('hasTabela').querySelector(`.hasSortuj[data-kol="${kol}"]`);
  if (b) b.focus();
}

function hasZbudujTabele(wpisy) {
  const opis = HAS_KOLUMNY.find((k) => k.kol === hasSort.kol);
  if (opis) {
    wpisy = wpisy.slice().sort((a, b) => {
      const x = opis.klucz(a), y = opis.klucz(b);
      return (x < y ? -1 : x > y ? 1 : 0) * hasSort.kier;
    });
  }
  const przew = hasEl('div', 'hasTabelaPrzewijanie');
  const t = hasEl('table', 'hasTabela');
  t.id = 'hasTabela';
  const tr = document.createElement('tr');
  HAS_KOLUMNY.forEach((k) => {
    const th = document.createElement('th');
    th.dataset.kol = k.kol;
    th.scope = 'col';
    if (k.klucz) {
      const akt = hasSort.kol === k.kol;
      th.setAttribute('aria-sort', akt ? (hasSort.kier === 1 ? 'ascending' : 'descending') : 'none');
      const b = hasEl('button', 'btn hasSortuj', k.tytul + (akt ? (hasSort.kier === 1 ? ' ▲' : ' ▼') : ''));
      b.type = 'button';
      b.dataset.kol = k.kol;
      b.onclick = () => hasSortujTabele(k.kol);
      th.append(b);
    } else th.textContent = k.tytul;
    tr.append(th);
  });
  t.createTHead().append(tr);
  const tb = t.createTBody();
  wpisy.forEach((p) => {
    const w = tb.insertRow();
    w.className = 'hasWierszTabeli';
    w.dataset.id = p.id;
    const nazwa = hasEl('button', 'btn hasTabNazwa', p.service);
    nazwa.type = 'button';
    nazwa.setAttribute('aria-haspopup', 'dialog');
    nazwa.onclick = () => hasOtworzOkno(p.id);
    w.insertCell().append(nazwa, ...[gwZnak('haslo', p.id)].filter(Boolean));
    w.insertCell().textContent = hasKategorie(p).join(', ');

    // login ukryty do kliknięcia 👁 (odszyfrowany tylko na czas pokazania)
    const komLogin = w.insertCell();
    komLogin.className = 'hasTabLogin';
    const wartosc = hasEl('code', 'hasLoginWartosc', '•••••');
    const pokaz = hasEl('button', 'btn hasPokazLogin', '👁');
    pokaz.type = 'button';
    pokaz.setAttribute('aria-pressed', 'false');
    pokaz.setAttribute('aria-label', 'Pokaż login: ' + p.service);
    pokaz.onclick = async () => {
      if (pokaz.getAttribute('aria-pressed') === 'true') {
        wartosc.textContent = '•••••';
        pokaz.setAttribute('aria-pressed', 'false');
        return;
      }
      try {
        const d = JSON.parse(await odszyfruj(p.secret_enc, hasloGlowne));
        wartosc.textContent = d.login || '(brak)';
        pokaz.setAttribute('aria-pressed', 'true');
      } catch (e) { alert('Nie udało się odszyfrować wpisu.'); }
    };
    komLogin.append(wartosc, pokaz);

    const komData = w.insertCell();
    komData.className = 'hasData';
    komData.textContent = hasData(p.created_at);
    const akcje = w.insertCell();
    akcje.className = 'hasTabAkcje';
    akcje.append(hasPrzyciskKopiuj(p, 'login', '⧉L'), hasPrzyciskKopiuj(p, 'haslo', '⧉H'), hasPrzyciskOkna(p));
  });
  przew.append(t);
  return przew;
}

// ===== RYSOWANIE =====

// lewy panel: tabelka z ramek jak w Linkach (funkcje kawalekTabeli, liniaTabeliLinkow,
// komorkaNazwyLinkow z linki.js; ten sam wygląd z linki.css)
function hasRysujKategorie(znalezione) {
  const tabela = el('hasTabelaKategorii');
  tabela.innerHTML = '';
  if (typeof kawalekTabeli !== 'function') return;
  const pozycje = [{ filtr: null, nazwa: 'Wszystkie' }];
  if (gwIle('haslo', hasDane)) pozycje.push({ filtr: GW_FILTR, nazwa: '★ Z gwiazdką' });   // gwiazdki.js
  pozycje.push(...hasWszystkieKategorie().map((k) => ({ filtr: k, nazwa: k })));
  if (hasDane.some((p) => hasKategorie(p).length === 0)) pozycje.push({ filtr: '', nazwa: 'Bez kategorii' });

  tabela.append(liniaTabeliLinkow('┌', '┬', '┐', '─'));
  const naglowek = hasEl('div', 'linkTabNaglowek');
  naglowek.setAttribute('aria-hidden', 'true');
  naglowek.append(
    kawalekTabeli('│ ', 'linkRamka'),
    kawalekTabeli('KATEGORIA'.padEnd(LINK_TAB_NAZWA), 'linkTabTytul'),
    kawalekTabeli(' │ ', 'linkRamka'),
    kawalekTabeli('ILE', 'linkTabTytul'),
    kawalekTabeli(' │', 'linkRamka'));
  tabela.append(naglowek, liniaTabeliLinkow('╞', '╪', '╡', '═'));

  const ul = hasEl('ul');
  ul.id = 'hasListaKategorii';
  pozycje.forEach((p) => {
    const ile = znalezione.filter((h) => hasPasujeDoFiltra(h, p.filtr)).length;
    const wybrana = p.filtr === hasFiltr;
    const li = document.createElement('li');
    const b = hasEl('button', 'btn linkKategoria hasKategoria');
    b.type = 'button';
    if (p.filtr === null) b.classList.add('wszystkie');
    if (p.filtr === '') b.classList.add('bezKategorii');
    if (p.filtr === GW_FILTR) b.classList.add('gwFiltr');
    if (ile === 0) b.classList.add('pusta');
    b.classList.toggle('aktywna', wybrana);
    b.setAttribute('aria-pressed', wybrana ? 'true' : 'false');
    b.setAttribute('aria-label', p.nazwa + ', ' + ile);
    b.title = p.nazwa;
    b.append(
      kawalekTabeli('│', 'linkRamka'),
      kawalekTabeli(wybrana ? '▸' : ' ', 'linkTabZnacznik'),
      kawalekTabeli(komorkaNazwyLinkow(p.nazwa) + ' ', 'linkKatNazwa'),
      kawalekTabeli('│', 'linkRamka'),
      kawalekTabeli(' ' + String(ile).padStart(3) + ' ', 'linkKatLicznik'),
      kawalekTabeli('│', 'linkRamka'));
    b.onclick = () => hasWybierzKategorie(p.filtr);
    li.append(b);
    ul.append(li);
  });
  tabela.append(ul, liniaTabeliLinkow('└', '┴', '┘', '─'));
}

function hasWybierzKategorie(filtr) {
  hasFiltr = filtr;
  rysujHasla();
}

// rysuje panel kategorii i bieżący widok z danych w pamięci (bez zapytania do bazy)
function rysujHasla() {
  const slowa = hasNormalizuj(el('hasSzukaj').value).replace(/#/g, ' ').split(/\s+/).filter(Boolean);
  const znalezione = hasDane.filter((p) => hasPasujeDoSzukania(p, slowa));
  // wybrana kategoria zniknęła (np. po edycji): wróć do wszystkich
  if (hasFiltr !== null && !hasDane.some((p) => hasPasujeDoFiltra(p, hasFiltr))) hasFiltr = null;
  const wpisy = znalezione.filter((p) => hasPasujeDoFiltra(p, hasFiltr));
  hasRysujKategorie(znalezione);

  const info = el('hasWynikInfo');
  info.textContent = slowa.length || hasFiltr !== null ? 'Znaleziono: ' + wpisy.length : '';

  const lista = el('listaHasel');
  const widoki = el('hasWidoki');
  lista.innerHTML = '';
  widoki.innerHTML = '';
  widoki.dataset.widok = hasWidok;
  const naLiscie = hasWidok === 'lista';
  lista.hidden = !naLiscie;
  widoki.hidden = naLiscie;

  if (hasDane.length === 0 || wpisy.length === 0) {
    const pusty = hasEl('li', 'hasPusto', hasDane.length === 0
      ? 'Sejf jest pusty. Dodaj pierwsze hasło powyżej.'
      : 'Nic nie pasuje do wyszukiwania lub kategorii.');
    if (naLiscie) lista.append(pusty);
    else widoki.append(hasEl('p', 'hasPusto', pusty.textContent));
    return;
  }

  if (naLiscie) wpisy.forEach((p) => lista.append(zbudujKarteHasla(p)));
  else if (hasWidok === 'grupy') widoki.append(hasZbudujGrupy(wpisy));
  else if (hasWidok === 'kafelki') widoki.append(hasZbudujKafelki(wpisy));
  else if (hasWidok === 'kompakt') widoki.append(hasZbudujKompakt(wpisy));
  else widoki.append(hasZbudujTabele(wpisy));
}

// po zmianie gwiazdki (gwiazdki.js): w liście i grupach rozwinięte karty zostają otwarte,
// więc tylko ★ i tabelka kategorii się zmieniają; w pozostałych widokach i przy filtrze ★ całość od nowa
function hasOdswiezGwiazdki() {
  if (hasFiltr === GW_FILTR || (hasWidok !== 'lista' && hasWidok !== 'grupy')) { rysujHasla(); return; }
  document.querySelectorAll('#listaHasel .karta-hasla[data-id], #hasWidoki .karta-hasla[data-id]').forEach((karta) => {
    const stary = karta.querySelector(':scope > .gwZnak');
    if (stary) stary.remove();
    const p = hasDane.find((x) => String(x.id) === karta.dataset.id);
    const znak = p && gwZnak('haslo', p.id);
    if (znak) karta.querySelector(':scope > .karta-naglowek').after(znak);
  });
  const slowa = hasNormalizuj(el('hasSzukaj').value).replace(/#/g, ' ').split(/\s+/).filter(Boolean);
  hasRysujKategorie(hasDane.filter((p) => hasPasujeDoSzukania(p, slowa)));
}

async function wczytajHasla() {
  const { data, error } = await db.from('passwords').select('*').order('service');
  if (error) { alert('Błąd: ' + error.message); return; }
  hasDane = data || [];
  rysujHasla();
}

// ===== MENU „WIDOK ▾” =====

function hasPokazWybranyWidok() {
  el('hasWidokIkona').textContent = HAS_IKONY[hasWidok];
  el('hasWidokMenu').querySelectorAll('.hasWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === hasWidok;
    o.classList.toggle('aktywna', wybrany);
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.querySelector('.hasWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function hasOtworzMenu() {
  el('hasWidokMenu').hidden = false;
  el('hasWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('hasWidokMenu').querySelector('.hasWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function hasZamknijMenu(wrocFokus) {
  if (el('hasWidokMenu').hidden) return;
  el('hasWidokMenu').hidden = true;
  el('hasWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('hasWidokBtn').focus();
}

function ustawWidokHasel(widok) {
  if (!HAS_WIDOKI.includes(widok)) return;
  hasWidok = widok;
  try { localStorage.setItem(HAS_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  hasPokazWybranyWidok();
  hasZamknijMenu(true);
  if (hasloGlowne) rysujHasla();
}

// ===== OKIENKO HASŁA (podgląd i edycja) =====

function hasZamknijOkno() {
  const okno = el('hasOkno');
  if (okno && okno.open) okno.close();
  if (okno) hasPoZamknieciuOkna();   // od razu: zdarzenie „close” przychodzi później
}

// czyszczenie odszyfrowanych danych po zamknięciu (też Esc)
function hasPoZamknieciuOkna() {
  hasOtwarty = null;
  hasOknoDane = null;
  el('hasOknoLogin').textContent = '';
  el('hasOknoHaslo').textContent = '';
  ['hasEdSerwis', 'hasEdKat', 'hasEdLogin', 'hasEdHaslo'].forEach((id) => { el(id).value = ''; });
}

function hasUstawPokazanie(pokazane) {
  const b = el('hasOknoPokaz');
  b.setAttribute('aria-pressed', pokazane ? 'true' : 'false');
  b.textContent = pokazane ? '🙈 Ukryj' : '👁 Pokaż';
  el('hasOknoHaslo').textContent = pokazane && hasOknoDane ? hasOknoDane.haslo : '••••••••';
}

// edycja: true = od razu formularz; dane = już odszyfrowane (np. z rozwiniętej karty)
async function hasOtworzOkno(id, edycja, dane) {
  const p = hasDane.find((x) => x.id === id);
  if (!p) return;
  try { hasOknoDane = dane || JSON.parse(await odszyfruj(p.secret_enc, hasloGlowne)); }
  catch (e) { alert('Nie udało się odszyfrować wpisu.'); return; }
  hasOtwarty = id;
  el('hasOknoTytul').textContent = p.service;
  el('hasOknoLitera').textContent = (p.service.trim()[0] || '?').toUpperCase();
  const kat = el('hasOknoKategorie');
  kat.innerHTML = '';
  kat.append(...hasTagi(p).childNodes);
  kat.hidden = hasKategorie(p).length === 0;
  el('hasOknoLogin').textContent = hasOknoDane.login || '(brak loginu)';
  gwUstawPrzycisk(el('hasOknoGwiazdka'), 'haslo', p.id);   // „Oznacz gwiazdką” (gwiazdki.js)
  hasUstawPokazanie(false);
  hasPokazTrybOkna(!!edycja);
  const okno = el('hasOkno');
  if (!okno.open) okno.showModal();
  if (edycja) el('hasEdSerwis').focus(); else el('hasOknoKopiujHaslo').focus();
}

function hasPokazTrybOkna(edycja) {
  el('hasOknoWidok').hidden = edycja;
  el('hasOknoEdycja').hidden = !edycja;
  el('hasEdBlad').hidden = true;
  if (!edycja) return;
  const p = hasDane.find((x) => x.id === hasOtwarty);
  el('hasEdSerwis').value = p.service;
  el('hasEdKat').value = hasKategorie(p).join(', ');
  el('hasEdLogin').value = hasOknoDane.login || '';
  el('hasEdHaslo').value = hasOknoDane.haslo || '';
  el('hasEdHaslo').type = 'password';
  el('hasEdPokaz').setAttribute('aria-pressed', 'false');
}

function hasBladEdycji(tekst) {
  el('hasEdBlad').textContent = tekst;
  el('hasEdBlad').hidden = !tekst;
}

async function hasZapiszEdycje() {
  const p = hasDane.find((x) => x.id === hasOtwarty);
  if (!p) return;
  const serwis = el('hasEdSerwis').value.trim();
  const sekret = el('hasEdHaslo').value;
  if (!serwis || !sekret) { hasBladEdycji('Wpisz nazwę serwisu i hasło.'); return; }
  const zmiany = {
    service: serwis,
    kategorie: hasParsujKategorie(el('hasEdKat').value),
    secret_enc: await zaszyfruj(JSON.stringify({ login: el('hasEdLogin').value, haslo: sekret }), hasloGlowne),
  };
  let { error } = await db.from('passwords').update(zmiany).eq('id', p.id);
  if (hasBrakKolumny(error)) {
    delete zmiany.kategorie;
    ({ error } = await db.from('passwords').update(zmiany).eq('id', p.id));
    if (!error) hasBlad(HAS_BRAK_SQL.replace('Hasło zapisano bez kategorii.', 'Zmiany zapisano bez kategorii.'));
  }
  if (error) { hasBladEdycji('Błąd: ' + error.message); return; }
  hasZamknijOkno();
  await wczytajHasla();
}

// Usuń z okienka = przeniesienie do archiwum (archiwum.js); wpis zostaje zaszyfrowany
async function hasUsunZOkna() {
  const p = hasDane.find((x) => x.id === hasOtwarty);
  if (!p) return;
  await arPrzenies('haslo', p.id, async () => { hasZamknijOkno(); await wczytajHasla(); });
}

// archiwum: przycisk w #hasPasek, widok w #hasPrawa zamiast listy (panel kategorii chowa CSS)
const hasArchiwum = el('hasPasek') ? arPodepnijSekcje({
  rodzaj: 'haslo', kontener: el('hasPrawa'), pasek: el('hasPasek'), idWidoku: 'hasArchiwum',
  zostaw: [el('hasPasek')], poZmianie: () => wczytajHasla()
}) : null;

// ===== PODPIĘCIE ZDARZEŃ (HTML jest w app.html) =====
(function hasPodepnij() {
  if (!el('hasWidokBtn') || !el('hasOkno')) { console.error('Brak paska lub okienka haseł w app.html'); return; }
  hasPokazWybranyWidok();

  el('hasSzukaj').addEventListener('input', () => { if (hasloGlowne) rysujHasla(); });
  el('hasSzukaj').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el('hasSzukaj').value) { e.preventDefault(); el('hasSzukaj').value = ''; rysujHasla(); }
  });
  // lista istniejących kategorii pod polem (kategorie.js)
  katPodepnij('hasKat', hasWszystkieKategorie);
  katPodepnij('hasEdKat', hasWszystkieKategorie);
  ['hasSerwis', 'hasLogin', 'hasSekret', 'hasKat'].forEach((id) => el(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); dodajHaslo(); }
  }));

  // menu Widok: ✓ przy wybranym, strzałki/Home/End, Esc i klik obok zamykają
  el('hasWidokBtn').addEventListener('click', () => {
    if (el('hasWidokMenu').hidden) hasOtworzMenu(); else hasZamknijMenu(false);
  });
  el('hasWidokMenu').addEventListener('click', (e) => {
    const o = e.target.closest('.hasWidokOpcja');
    if (o) ustawWidokHasel(o.dataset.widok);
  });
  el('hasWidokMenu').addEventListener('keydown', (e) => {
    const opcje = [...el('hasWidokMenu').querySelectorAll('.hasWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); hasZamknijMenu(true); }
    else if (e.key === 'Tab') hasZamknijMenu(false);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#hasWidok')) hasZamknijMenu(false);
  });

  // okienko
  const okno = el('hasOkno');
  // Esc zamyka bez hasZamknijOkno; okienko otwarte w międzyczasie ponownie zostaje nietknięte
  okno.addEventListener('close', () => { if (!okno.open) hasPoZamknieciuOkna(); });
  okno.addEventListener('click', (e) => { if (e.target === okno) hasZamknijOkno(); });   // klik w tło
  el('hasOknoZamknij').onclick = hasZamknijOkno;
  el('hasOknoPokaz').onclick = () => hasUstawPokazanie(el('hasOknoPokaz').getAttribute('aria-pressed') !== 'true');
  el('hasOknoKopiujLogin').onclick = () => {
    const p = hasDane.find((x) => x.id === hasOtwarty);
    if (p) hasKopiuj(p, 'login', el('hasOknoKopiujLogin'), hasOknoDane);
  };
  el('hasOknoKopiujHaslo').onclick = () => {
    const p = hasDane.find((x) => x.id === hasOtwarty);
    if (p) hasKopiuj(p, 'haslo', el('hasOknoKopiujHaslo'), hasOknoDane);
  };
  el('hasOknoEdytuj').onclick = () => { hasPokazTrybOkna(true); el('hasEdSerwis').focus(); };
  el('hasOknoUsun').onclick = hasUsunZOkna;
  el('hasEdAnuluj').onclick = () => { hasPokazTrybOkna(false); el('hasOknoEdytuj').focus(); };
  el('hasEdZapisz').onclick = hasZapiszEdycje;
  el('hasEdPokaz').onclick = () => {
    const widac = el('hasEdHaslo').type === 'text';
    el('hasEdHaslo').type = widac ? 'password' : 'text';
    el('hasEdPokaz').setAttribute('aria-pressed', widac ? 'false' : 'true');
  };
  el('hasOknoEdycja').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); hasZapiszEdycje(); }
  });
})();

// przyciski z app.html w sekcji Hasła (Odblokuj, Zablokuj sejf, Zapisz) dostają klasę btn
document.querySelectorAll('#hasla button:not(.btn-usun)').forEach(b => b.classList.add('btn'));
