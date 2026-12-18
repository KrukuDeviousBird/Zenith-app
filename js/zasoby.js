// Resources (dawniej "Database resources"): zakładka z zużyciem zasobów bazy (dysk, połączenia, CPU, RAM)
// oraz limitów GitHub Pages (rozmiar repozytorium, wdrożenia, zapytania API).
// Plik sam buduje sekcję #zasoby i dopisuje pozycję na końcu menu bocznego,
// dlatego w app.html musi być wczytany PRZED menu.js (menu.js podpina kliknięcia przy starcie).
//
// Źródła danych:
// - dysk i połączenia: funkcja SQL database_resources() z schema.sql (RPC, tylko zalogowani),
// - CPU i RAM: opcjonalna Supabase Edge Function "db-resources". Bez niej paski pokazują "n/d".
//   Funkcja ma zwracać JSON { "cpu": liczba_procent, "ram": liczba_procent },
// - GitHub Pages: publiczne API GitHuba bez logowania (limit 60 zapytań na godzinę z jednego IP,
//   dlatego dane z GitHuba odświeżają się co 10 minut, a nie co 30 s).

const LIMIT_BAZY_MB = 500;           // limit rozmiaru bazy na planie Free; sprawdź w Supabase -> Usage
const ZASOBY_SEGMENTY = 40;          // liczba kresek w pasku
const ZASOBY_CO_MS = 30000;          // odświeżanie bazy co 30 s (tylko przy otwartej zakładce)
const ZASOBY_FUNKCJA_CPU = false;    // ustaw na true dopiero po wdrożeniu Edge Function db-resources

// Repozytorium strony. Puste = odczyt z adresu https://wlasciciel.github.io/repozytorium/
// (przy własnej domenie wpisz oba pola ręcznie, np. { wlasciciel: 'jan', repo: 'zenith' }).
const GITHUB = { wlasciciel: 'KrukuDeviousBird', repo: 'Zenith-app' };
const GITHUB_CO_MS = 10 * 60000;     // dane z GitHuba odświeżane co 10 minut
const LIMIT_REPO_MB = 1024;          // zalecany limit repozytorium GitHub Pages: 1 GB
const LIMIT_BUILDOW_H = 10;          // miękki limit: 10 buildów na godzinę (publikacja z gałęzi)

let zasobyTimer = null;
let githubOstatnio = 0;              // kiedy ostatnio pytaliśmy GitHuba (ms)
let githubDane = null;               // ostatni wynik, pokazywany między odświeżeniami

// zielony < 70%, pomarańczowy 70-84%, czerwony >= 85%, brak = brak danych
function poziomZasobu(proc) {
  if (proc === null) return 'brak';
  if (proc >= 85) return 'krytyczny';
  if (proc >= 70) return 'ostrzezenie';
  return 'ok';
}

function liczbaPl(x, miejsc) {
  return x.toLocaleString('pl-PL', { minimumFractionDigits: miejsc, maximumFractionDigits: miejsc });
}

// sekcja w #aplikacja i pozycja na końcu menu
function zbudujZasobyUI() {
  const app = el('aplikacja');
  if (!app || el('zasoby')) return;

  const sekcja = document.createElement('div');
  sekcja.id = 'zasoby';
  sekcja.hidden = true;

  const tytul = document.createElement('h2');
  tytul.textContent = 'Resources';

  // grupa bazy danych
  const bazaTytul = document.createElement('h3');
  bazaTytul.id = 'bazaTytul';
  bazaTytul.textContent = 'Baza danych (Supabase)';
  const lista = document.createElement('div');
  lista.id = 'zasobyLista';

  // grupa GitHub Pages
  const ghTytul = document.createElement('h3');
  ghTytul.id = 'githubTytul';
  ghTytul.textContent = 'GitHub Pages';
  const ghRepo = document.createElement('p');
  ghRepo.id = 'githubRepo';
  const ghLista = document.createElement('div');
  ghLista.id = 'zasobyGithub';
  const ghWdrozenie = document.createElement('p');
  ghWdrozenie.id = 'githubWdrozenie';

  const dol = document.createElement('p');
  dol.id = 'zasobyDol';
  const odswiez = document.createElement('button');
  odswiez.id = 'zasobyOdswiez';
  odswiez.className = 'btn';
  odswiez.textContent = 'Odśwież';
  odswiez.onclick = () => wczytajZasoby(true);   // ręcznie: także GitHub od razu
  const czas = document.createElement('span');
  czas.id = 'zasobyCzas';
  dol.append(odswiez, ' ', czas);

  sekcja.append(tytul, bazaTytul, lista, ghTytul, ghRepo, ghLista, ghWdrozenie, dol);
  app.append(sekcja);   // bezpośrednio w #aplikacja, tego wymaga pokaz() z app.js

  const menu = el('menuLista');
  if (menu) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'btn menu-pozycja';
    b.dataset.sekcja = 'zasoby';
    b.textContent = 'Resources';
    li.append(b);
    menu.append(li);
  }
}

// jeden zasób: "Nazwa (szczegół)" i procent w jednej linii, pod spodem pasek z kresek.
// Kreski mają kolor swojej pozycji na pasku (zielony, pomarańczowy od 70%, czerwony od 85%),
// zapalone są do bieżącego zużycia. Pełny opis jest w dymku (title) i dla czytników ekranu.
function zbudujZasob(nazwa, proc, szczegol, opis) {
  const box = document.createElement('div');
  box.className = 'zasob';
  box.dataset.poziom = poziomZasobu(proc);
  box.title = opis;

  const gora = document.createElement('div');
  gora.className = 'zasob-gora';
  const n = document.createElement('span');
  n.className = 'zasob-nazwa';
  n.textContent = nazwa + ' ';
  const s = document.createElement('span');
  s.className = 'zasob-szczegol';
  s.textContent = '(' + szczegol + ')';
  n.append(s);
  const p = document.createElement('span');
  p.className = 'zasob-proc';
  p.textContent = proc === null ? 'n/d' : Math.round(proc) + '%';
  gora.append(n, p);

  const pasek = document.createElement('div');
  pasek.className = 'zasob-pasek';
  pasek.setAttribute('role', 'progressbar');
  pasek.setAttribute('aria-label', nazwa + ': ' + opis);
  pasek.setAttribute('aria-valuemin', '0');
  pasek.setAttribute('aria-valuemax', '100');
  if (proc !== null) pasek.setAttribute('aria-valuenow', String(Math.round(proc)));

  let wlaczone = proc === null ? 0 : Math.round(Math.min(proc, 100) / 100 * ZASOBY_SEGMENTY);
  if (proc > 0 && wlaczone === 0) wlaczone = 1;   // każde zużycie > 0 widać choć jedną kreską
  for (let i = 0; i < ZASOBY_SEGMENTY; i++) {
    const seg = document.createElement('span');
    seg.className = 'zasob-seg' + (i < wlaczone ? ' on' : '');
    seg.dataset.strefa = poziomZasobu((i + 0.5) / ZASOBY_SEGMENTY * 100);   // kolor wg pozycji kreski
    pasek.append(seg);
  }

  box.append(gora, pasek);
  return box;
}

// odswiezGithub = true wymusza zapytanie do GitHuba (przycisk "Odśwież")
async function wczytajZasoby(odswiezGithub) {
  const lista = el('zasobyLista');
  if (!lista) return;

  // dysk i połączenia z funkcji SQL ("szczegol" idzie w nawias przy nazwie, "opis" do dymka)
  let dysk = { proc: null, szczegol: 'błąd', opis: '' };
  let pol = { proc: null, szczegol: 'błąd', opis: '' };
  const { data, error } = await db.rpc('database_resources');
  if (error) {
    dysk.opis = pol.opis = 'Błąd: ' + error.message + ' (czy funkcja database_resources() z schema.sql jest w bazie?)';
  } else {
    const mb = data.db_size_bytes / 1048576;
    dysk = {
      proc: mb / LIMIT_BAZY_MB * 100,
      szczegol: liczbaPl(mb, 1) + ' / ' + LIMIT_BAZY_MB + ' MB',
      opis: 'Rozmiar bazy: ' + liczbaPl(mb, 1) + ' MB z ' + LIMIT_BAZY_MB + ' MB'
    };
    pol = {
      proc: data.max_connections ? data.connections / data.max_connections * 100 : null,
      szczegol: data.connections + ' / ' + data.max_connections,
      opis: data.connections + ' z ' + data.max_connections + ' połączeń'
    };
  }

  // CPU i RAM z opcjonalnej Edge Function
  let cpu = { proc: null, szczegol: 'brak danych', opis: 'Wymaga funkcji db-resources (Edge Function)' };
  let ram = { ...cpu };
  if (ZASOBY_FUNKCJA_CPU) {
    try {
      const { data: m, error: e } = await db.functions.invoke('db-resources');
      if (e) throw e;
      if (typeof m.cpu === 'number') cpu = { proc: m.cpu, szczegol: 'procesor', opis: 'Użycie procesora' };
      if (typeof m.ram === 'number') ram = { proc: m.ram, szczegol: 'pamięć', opis: 'Użycie pamięci' };
    } catch (e) {
      console.warn('db-resources:', e);
      cpu.opis = ram.opis = 'Funkcja db-resources nie odpowiada';
    }
  }

  lista.replaceChildren(
    zbudujZasob('Dysk', dysk.proc, dysk.szczegol, dysk.opis),
    zbudujZasob('Połączenia', pol.proc, pol.szczegol, pol.opis),
    zbudujZasob('CPU', cpu.proc, cpu.szczegol, cpu.opis),
    zbudujZasob('RAM', ram.proc, ram.szczegol, ram.opis)
  );
  el('zasobyCzas').textContent = 'Odświeżono: ' + new Date().toLocaleTimeString('pl-PL');

  await wczytajGithub(odswiezGithub === true);
}

// ===================== GITHUB PAGES =====================

// { wlasciciel, repo } z ustawień albo z adresu strony; null = nie da się ustalić
function repoGithub() {
  if (GITHUB.wlasciciel && GITHUB.repo) return { wlasciciel: GITHUB.wlasciciel, repo: GITHUB.repo };
  const host = location.hostname.toLowerCase();
  if (!host.endsWith('.github.io')) return null;
  const wlasciciel = host.slice(0, -'.github.io'.length);
  const pierwszy = location.pathname.split('/').filter(Boolean)[0];
  // https://jan.github.io/zenith/app.html -> repo "zenith"; https://jan.github.io/app.html -> repo "jan.github.io"
  const repo = pierwszy && !pierwszy.includes('.') ? pierwszy : host;
  return { wlasciciel, repo };
}

// GET do api.github.com; zwraca { dane, pozostalo, limit } albo rzuca błąd z polskim opisem
async function zapytanieGithub(r, sciezka) {
  const adres = 'https://api.github.com/repos/' + encodeURIComponent(r.wlasciciel) + '/' +
    encodeURIComponent(r.repo) + sciezka;
  const odp = await fetch(adres, { headers: { Accept: 'application/vnd.github+json' } });
  const pozostalo = odp.headers.get('X-RateLimit-Remaining');
  const limit = odp.headers.get('X-RateLimit-Limit');
  if (odp.status === 403 || odp.status === 429) {
    const reset = Number(odp.headers.get('X-RateLimit-Reset')) * 1000;
    throw new Error('wyczerpany limit zapytań GitHub' + (reset ? ', odnowi się o ' + new Date(reset).toLocaleTimeString('pl-PL') : ''));
  }
  if (odp.status === 404) throw new Error('nie znaleziono repozytorium ' + r.wlasciciel + '/' + r.repo + ' (prywatne albo zła nazwa?)');
  if (!odp.ok) throw new Error('GitHub odpowiedział kodem ' + odp.status);
  return { dane: await odp.json(), pozostalo: pozostalo === null ? null : Number(pozostalo), limit: limit === null ? null : Number(limit) };
}

// "5 min temu", "3 h temu", "2 dni temu"
function ileTemu(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'przed chwilą';
  if (min < 60) return min + ' min temu';
  if (min < 48 * 60) return Math.round(min / 60) + ' h temu';
  return Math.round(min / 1440) + ' dni temu';
}

const STAN_WDROZENIA = {
  success: '✓ udane',
  failure: '✗ nieudane',
  error: '✗ błąd',
  pending: '… oczekuje',
  queued: '… w kolejce',
  in_progress: '… w trakcie',
  inactive: 'zastąpione nowszym'
};

// pobiera dane z GitHuba (najwyżej co GITHUB_CO_MS, chyba że "wymus") i rysuje grupę
async function wczytajGithub(wymus) {
  const box = el('zasobyGithub');
  if (!box) return;
  const r = repoGithub();
  if (!r) {
    el('githubRepo').textContent = 'Strona nie działa pod adresem *.github.io. Wpisz właściciela i repozytorium w stałej GITHUB w js/zasoby.js.';
    box.replaceChildren();
    el('githubWdrozenie').textContent = '';
    return;
  }
  el('githubRepo').textContent = 'Repozytorium: ' + r.wlasciciel + '/' + r.repo;

  if (wymus || !githubDane || Date.now() - githubOstatnio >= GITHUB_CO_MS) {
    githubOstatnio = Date.now();
    githubDane = await pobierzGithub(r);
  }
  rysujGithub(githubDane);
}

async function pobierzGithub(r) {
  const wynik = { blad: null, repoKb: null, buildy: null, ostatnie: null, stan: null, pozostalo: null, limit: null, czas: new Date() };
  try {
    const repo = await zapytanieGithub(r, '');
    wynik.repoKb = repo.dane.size;

    const wdr = await zapytanieGithub(r, '/deployments?environment=github-pages&per_page=30');
    const godzinaTemu = Date.now() - 3600000;
    wynik.buildy = wdr.dane.filter((d) => new Date(d.created_at).getTime() >= godzinaTemu).length;
    wynik.pozostalo = wdr.pozostalo;
    wynik.limit = wdr.limit;

    if (wdr.dane.length) {
      wynik.ostatnie = wdr.dane[0].created_at;
      const st = await zapytanieGithub(r, '/deployments/' + wdr.dane[0].id + '/statuses?per_page=1');
      wynik.stan = st.dane.length ? st.dane[0].state : null;
      wynik.pozostalo = st.pozostalo;
      wynik.limit = st.limit;
    }
  } catch (e) {
    console.warn('GitHub:', e);
    // TypeError = brak sieci albo zablokowane zapytanie (komunikat przeglądarki jest po angielsku)
    wynik.blad = (e instanceof TypeError || !e.message) ? 'brak połączenia z GitHubem' : e.message;
  }
  return wynik;
}

function rysujGithub(w) {
  const brak = (nazwa) => zbudujZasob(nazwa, null, 'błąd', w.blad || 'brak danych');

  const repo = w.repoKb === null ? brak('Repozytorium') : zbudujZasob('Repozytorium',
    w.repoKb / 1024 / LIMIT_REPO_MB * 100,
    liczbaPl(w.repoKb / 1024, 1) + ' / ' + LIMIT_REPO_MB + ' MB',
    'Rozmiar repozytorium (z historią): ' + liczbaPl(w.repoKb / 1024, 1) + ' MB, zalecany limit GitHub Pages to 1 GB. GitHub aktualizuje tę liczbę z opóźnieniem.');

  const buildy = w.buildy === null ? brak('Wdrożenia / godzinę') : zbudujZasob('Wdrożenia / godzinę',
    w.buildy / LIMIT_BUILDOW_H * 100,
    w.buildy + ' / ' + LIMIT_BUILDOW_H,
    'Wdrożenia w ostatniej godzinie. Miękki limit GitHub Pages to 10 buildów na godzinę (nie dotyczy publikacji własnym workflow GitHub Actions).');

  const zuzyte = w.limit ? w.limit - w.pozostalo : null;
  const api = zuzyte === null ? brak('Zapytania API') : zbudujZasob('Zapytania API',
    zuzyte / w.limit * 100,
    zuzyte + ' / ' + w.limit,
    'Zapytania do API GitHuba bez logowania w tej godzinie, z Twojego adresu IP (wspólne dla wszystkich stron i programów w tej sieci).');

  el('zasobyGithub').replaceChildren(repo, buildy, api);

  const wdr = el('githubWdrozenie');
  if (w.blad) wdr.textContent = 'Błąd: ' + w.blad;
  else if (!w.ostatnie) wdr.textContent = 'Brak wdrożeń GitHub Pages w tym repozytorium.';
  else wdr.textContent = 'Ostatnie wdrożenie: ' + (STAN_WDROZENIA[w.stan] || w.stan || 'stan nieznany') +
    ', ' + ileTemu(w.ostatnie) + ' (sprawdzono o ' + w.czas.toLocaleTimeString('pl-PL') + ')';
  wdr.dataset.stan = w.blad ? 'blad' : (w.stan || '');
}

// ===================== ODŚWIEŻANIE =====================

function startZasoby() {
  if (zasobyTimer) return;
  wczytajZasoby();
  zasobyTimer = setInterval(() => {
    if (!document.hidden) wczytajZasoby();   // karta w tle: nie odpytujemy bazy ani GitHuba
  }, ZASOBY_CO_MS);
}

function stopZasoby() {
  clearInterval(zasobyTimer);
  zasobyTimer = null;
}

zbudujZasobyUI();

// odświeżanie działa tylko, gdy zakładka jest widoczna; po wylogowaniu (ukryta #aplikacja) staje
(function () {
  const sekcja = el('zasoby');
  const app = el('aplikacja');
  if (!sekcja || !app) return;
  const sprawdz = () => {
    if (!sekcja.hidden && !app.hidden) startZasoby();
    else stopZasoby();
  };
  const obs = new MutationObserver(sprawdz);
  obs.observe(sekcja, { attributes: true, attributeFilter: ['hidden'] });
  obs.observe(app, { attributes: true, attributeFilter: ['hidden'] });
})();

// ===== LAMPKA ZMIAN (tylko admin) =====
// Czerwona kropka obok nazwy w prawym górnym rogu (#lampkaZmian): pliki strony różnią się od plików
// na GitHubie (zmiany niewrzucone commitem). Gdy wszystko jest wrzucone, kropka znika całkowicie.
// Porównanie bez pobierania plików z GitHuba: jedno zapytanie o drzewo repozytorium
// (/git/trees/HEAD?recursive=1, z ETag, więc niezmienione drzewo nie zjada limitu 60 zapytań/h)
// daje skróty SHA-1 plików, a strona liczy takie same skróty („blob <rozmiar>\0<treść>”, jak git)
// dla swoich plików pobranych z własnego adresu. Pomijane: pliki, których strona nie serwuje
// (404, np. .md na GitHub Pages). Końce linii CRLF/LF i skrypt wstrzykiwany przez Live Server
// nie liczą się jako zmiana. Nowe pliki: skrypty i style wczytane przez stronę, których nie ma w repo.
// Na GitHub Pages pliki są zwykle takie jak w repo, więc kropka pojawia się głównie przy pracy
// lokalnej (Live Server) albo przez chwilę po commicie, zanim Pages się wdroży.

const LAMPKA_CO_MS = 5 * 60 * 1000;          // sprawdzanie co 5 min, gdy karta jest widoczna
const LAMPKA_PO_POWROCIE_MS = 60 * 1000;     // po powrocie do karty, jeśli minęła minuta
const LAMPKA_KLUCZ = 'zenithLampkaDrzewo';   // localStorage: { etag, pliki } (pamięć podręczna)
const LAMPKA_NARAZ = 8;                      // tyle plików pobieranych jednocześnie
const LAMPKA_MAX_BAJTOW = 5 * 1024 * 1024;   // większych plików nie porównuje

let lampkaDrzewo = null;     // { etag, pliki: { 'js/app.js': 'sha', ... } }
let lampkaCzasomierz = null;
let lampkaOstatnio = 0;
let lampkaTrwa = false;
let lampkaWlaczona = false;
let lampkaZmiany = [];       // ostatni wynik: [{ sciezka, nowy }]

// skrót SHA-1 tak jak liczy go git dla pliku
async function lampkaShaGit(bajty) {
  const naglowek = new TextEncoder().encode('blob ' + bajty.length + String.fromCharCode(0));
  const calosc = new Uint8Array(naglowek.length + bajty.length);
  calosc.set(naglowek, 0);
  calosc.set(bajty, naglowek.length);
  const skrot = new Uint8Array(await crypto.subtle.digest('SHA-1', calosc));
  return [...skrot].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// CRLF → LF (git z ustawieniem text=auto trzyma pliki z LF)
function lampkaBezCR(bajty) {
  const wynik = [];
  for (let i = 0; i < bajty.length; i++) {
    if (bajty[i] === 13 && bajty[i + 1] === 10) continue;
    wynik.push(bajty[i]);
  }
  return new Uint8Array(wynik);
}

// wersje pliku do porównania: oryginał, bez CR, a w HTML także bez skryptu Live Servera
function lampkaWersje(sciezka, bajty) {
  const wersje = [bajty];
  if (/\.html?$/i.test(sciezka)) {
    const tekst = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bajty);
    const znacznik = '<!-- Code injected by live-server -->';
    if (tekst.includes(znacznik)) {
      const wzor = /<!-- Code injected by live-server -->[\s\S]*?<\/script>/;
      const enc = new TextEncoder();
      [tekst.replace(wzor, ''), tekst.replace(new RegExp('\\r?\\n?' + wzor.source + '\\r?\\n?'), ''),
        tekst.replace(new RegExp(wzor.source + '\\r?\\n?'), ''), tekst.replace(new RegExp('\\r?\\n?' + wzor.source), '')]
        .forEach((t) => wersje.push(enc.encode(t)));
    }
  }
  wersje.slice().forEach((b) => { if (b.includes(13)) wersje.push(lampkaBezCR(b)); });
  return wersje;
}

// drzewo repozytorium z GitHuba; null = nie udało się (limit, brak sieci)
async function lampkaPobierzDrzewo() {
  const r = repoGithub();
  if (!r) return null;
  if (!lampkaDrzewo) {
    try { lampkaDrzewo = JSON.parse(localStorage.getItem(LAMPKA_KLUCZ) || 'null'); } catch (e) { lampkaDrzewo = null; }
  }
  const adres = 'https://api.github.com/repos/' + encodeURIComponent(r.wlasciciel) + '/' +
    encodeURIComponent(r.repo) + '/git/trees/HEAD?recursive=1';
  const naglowki = { Accept: 'application/vnd.github+json' };
  if (lampkaDrzewo && lampkaDrzewo.etag) naglowki['If-None-Match'] = lampkaDrzewo.etag;
  let odp;
  try { odp = await fetch(adres, { headers: naglowki, cache: 'no-store' }); } catch (e) { return lampkaDrzewo; }
  if (odp.status === 304) return lampkaDrzewo;
  if (!odp.ok) {
    console.warn('Lampka zmian: GitHub odpowiedział kodem ' + odp.status);
    return lampkaDrzewo;   // stare dane (albo null): kropka bez zmian
  }
  const dane = await odp.json();
  const pliki = {};
  (dane.tree || []).forEach((p) => { if (p.type === 'blob') pliki[p.path] = p.sha; });
  lampkaDrzewo = { etag: odp.headers.get('ETag'), pliki };
  try { localStorage.setItem(LAMPKA_KLUCZ, JSON.stringify(lampkaDrzewo)); } catch (e) { /* tylko w pamięci */ }
  return lampkaDrzewo;
}

// skrypty i style wczytane przez stronę z jej własnego adresu (żeby złapać nowe pliki)
function lampkaPlikiStrony() {
  const baza = new URL('.', location.href).href;
  const sciezki = new Set(['app.html']);
  document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach((e) => {
    const adres = new URL(e.getAttribute('src') || e.getAttribute('href'), location.href);
    adres.search = ''; adres.hash = '';
    if (adres.href.startsWith(baza)) sciezki.add(decodeURIComponent(adres.href.slice(baza.length)));
  });
  return [...sciezki];
}

// porównuje jeden plik; zwraca { sciezka, nowy } przy różnicy, null gdy taki sam albo niedostępny
async function lampkaPorownajPlik(sciezka, sha) {
  let odp;
  try { odp = await fetch(sciezka.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' }); } catch (e) { return null; }
  if (!odp.ok) return null;
  const bajty = new Uint8Array(await odp.arrayBuffer());
  if (bajty.length > LAMPKA_MAX_BAJTOW) return null;
  if (!sha) return { sciezka, nowy: true };
  for (const w of lampkaWersje(sciezka, bajty)) {
    if (await lampkaShaGit(w) === sha) return null;
  }
  return { sciezka, nowy: false };
}

function lampkaPokaz() {
  const l = el('lampkaZmian');
  if (!l) return;
  if (!lampkaWlaczona || !lampkaZmiany.length) { l.hidden = true; l.removeAttribute('title'); l.removeAttribute('aria-label'); return; }
  const n = lampkaZmiany.length;
  const lista = lampkaZmiany.map((z) => z.sciezka + (z.nowy ? ' (nowy)' : '')).join('\n');
  const opis = 'Zmiany bez commita na GitHubie: ' + n + ' ' + (n === 1 ? 'plik' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'pliki' : 'plików');
  l.title = opis + '\n' + lista;
  l.setAttribute('aria-label', opis + ': ' + lampkaZmiany.map((z) => z.sciezka).join(', '));
  l.hidden = false;
}

async function lampkaSprawdz() {
  if (!lampkaWlaczona || lampkaTrwa) return;
  if (!window.crypto || !crypto.subtle) return;   // brak bezpiecznego kontekstu (file://)
  lampkaTrwa = true;
  try {
    const drzewo = await lampkaPobierzDrzewo();
    if (!drzewo) return;   // pierwsze sprawdzenie bez GitHuba: kropka zostaje ukryta
    const sciezki = new Set(Object.keys(drzewo.pliki));
    lampkaPlikiStrony().forEach((s) => sciezki.add(s));
    const lista = [...sciezki];
    const zmiany = [];
    for (let i = 0; i < lista.length; i += LAMPKA_NARAZ) {
      const wyniki = await Promise.all(lista.slice(i, i + LAMPKA_NARAZ).map((s) => lampkaPorownajPlik(s, drzewo.pliki[s])));
      wyniki.forEach((w) => { if (w) zmiany.push(w); });
    }
    lampkaZmiany = zmiany.sort((a, b) => a.sciezka.localeCompare(b.sciezka));
    lampkaOstatnio = Date.now();
    lampkaPokaz();
  } catch (e) {
    console.warn('Lampka zmian:', e);
  } finally {
    lampkaTrwa = false;
  }
}

function lampkaStart() {
  if (lampkaWlaczona || jestemAdminem !== true) return;
  lampkaWlaczona = true;
  lampkaSprawdz();
  lampkaCzasomierz = setInterval(() => { if (!document.hidden) lampkaSprawdz(); }, LAMPKA_CO_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lampkaOstatnio > LAMPKA_PO_POWROCIE_MS) lampkaSprawdz();
  });
}

// start, gdy aplikacja jest widoczna (app.js sprawdził już rolę)
(function lampkaCzekajNaStart() {
  const apl = el('aplikacja');
  if (!apl) return;
  const sprobuj = () => { if (!apl.hidden) lampkaStart(); };
  new MutationObserver(sprobuj).observe(apl, { attributes: true, attributeFilter: ['hidden'] });
  sprobuj();
})();
