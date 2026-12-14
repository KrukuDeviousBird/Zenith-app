// Changelog: wpisy administratora (tabela changelog, sql/changelog.sql) oraz wydania (Releases) i commity
// z GitHuba (publiczne API bez tokenu; repozytorium i zapytania biorą funkcje repoGithub() i zapytanieGithub()
// z zasoby.js). Trzy wyglądy do wyboru przyciskiem Widok ▾: oś czasu (z filtrem), dwie kolumny, zakładki.
// Czytać mogą wszyscy zalogowani; przycisk „+ Nowy wpis”, Edytuj i Usuń widzi tylko admin (jestemAdminem
// z uzytkownicy.js), a bazę i tak chronią polityki RLS. Dane z GitHuba pobierane najwyżej co 10 min
// (zapamiętane też w localStorage, żeby przeładowanie strony nie zjadało limitu 60 zapytań na godzinę).

const CH_WIDOKI = ['os', 'kolumny', 'zakladki'];
const CH_WIDOK_ZNAK = { os: '┃', kolumny: '◫', zakladki: '▭' };
const CH_WIDOK_KLUCZ = 'zenithWidokChangelog';
const CH_GITHUB_KLUCZ = 'zenithChangelogGithub';
const CH_GITHUB_CO_MS = 10 * 60000;
const CH_TYPY = { nowosc: 'Nowość', poprawka: 'Poprawka', zmiana: 'Zmiana' };

let chWidok = 'os';
try {
  const zapisanyChWidok = localStorage.getItem(CH_WIDOK_KLUCZ);
  if (CH_WIDOKI.includes(zapisanyChWidok)) chWidok = zapisanyChWidok;
} catch (e) { /* brak localStorage */ }
let chFiltr = 'wszystko';                    // oś czasu: wszystko | wpisy | github
let chZakladka = 'nowosci';                  // zakładki: nowosci | commity
let chWpisy = [];                            // wpisy admina z bazy
let chAutorzy = {};                          // user_id -> nazwa
let chGithub = null;                         // { commity: [], wydania: [], czas, blad }
let chEdytowany = null;                      // id edytowanego wpisu (null = nowy)
let chWczytano = false;

// ===== pomocniki =====

function chEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function chDzien(iso) {
  return new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
}

function chGodzina(iso) {
  return new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}

function chDataKrotka(iso) {
  return new Date(iso).toLocaleDateString('pl-PL') + ' ' + chGodzina(iso);
}

// klucz dnia w czasie lokalnym (grupowanie osi czasu)
function chKluczDnia(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const chJestemAdminem = () => typeof jestemAdminem !== 'undefined' && jestemAdminem === true;

// treść: linie „- ” / „* ” to punkty listy, „#” na początku to nagłówek (z Releases), pusta linia dzieli akapity
function chTresc(tekst) {
  const box = chEl('div', 'chTresc');
  let lista = null;
  let akapit = null;
  (tekst || '').replace(/\r/g, '').split('\n').forEach((surowa) => {
    const linia = surowa.trim();
    const punkt = linia.match(/^[-*]\s+(.*)$/);
    if (punkt) {
      akapit = null;
      if (!lista) { lista = chEl('ul', 'chPunkty'); box.append(lista); }
      lista.append(chEl('li', null, punkt[1]));
      return;
    }
    lista = null;
    if (!linia) { akapit = null; return; }
    const naglowek = linia.match(/^#{1,6}\s+(.*)$/);
    if (naglowek) { akapit = null; box.append(chEl('p', 'chPodtytul', naglowek[1])); return; }
    if (!akapit) { akapit = chEl('p', 'chAkapit'); box.append(akapit); }
    else akapit.append(document.createElement('br'));
    akapit.append(linia);
  });
  return box;
}

function chLink(url, klasa, tekst) {
  const a = chEl('a', klasa, tekst);
  if (/^https:\/\/github\.com\//.test(url || '')) {
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

// ===== dane =====

async function chWczytajWpisy() {
  const { data, error } = await db.from('changelog')
    .select('id, wersja, typ, tytul, tresc, autor, created_at, updated_at')
    .order('created_at', { ascending: false }).limit(300);
  const blad = el('chBlad');
  if (error) {
    chWpisy = [];
    blad.textContent = 'Nie udało się wczytać wpisów (' + error.message + '). Czy uruchomiono sql/changelog.sql?';
    blad.hidden = false;
    return;
  }
  blad.hidden = true;
  chWpisy = data || [];
  chAutorzy = await nazwyUzytkownikow(chWpisy.map((w) => w.autor).filter(Boolean));
}

// GitHub: commity i wydania; najwyżej co CH_GITHUB_CO_MS, chyba że "wymus"
async function chWczytajGithub(wymus) {
  if (!chGithub) {
    try {
      const zapis = JSON.parse(localStorage.getItem(CH_GITHUB_KLUCZ) || 'null');
      if (zapis && Array.isArray(zapis.commity)) chGithub = zapis;
    } catch (e) { /* uszkodzony zapis: pobierzemy od nowa */ }
  }
  if (!wymus && chGithub && !chGithub.blad && Date.now() - chGithub.czas < CH_GITHUB_CO_MS) return;
  const r = typeof repoGithub === 'function' ? repoGithub() : null;
  if (!r) {
    chGithub = { commity: [], wydania: [], czas: Date.now(), blad: 'nie znam repozytorium (stała GITHUB w js/zasoby.js)' };
    return;
  }
  try {
    const [commity, wydania] = await Promise.all([
      zapytanieGithub(r, '/commits?per_page=50'),
      zapytanieGithub(r, '/releases?per_page=20'),
    ]);
    chGithub = {
      repo: r.wlasciciel + '/' + r.repo,
      czas: Date.now(),
      blad: null,
      pozostalo: commity.pozostalo,
      commity: (commity.dane || []).map((c) => {
        const wiadomosc = (c.commit && c.commit.message) || '';
        const [tytul, ...reszta] = wiadomosc.split('\n');
        return {
          sha: c.sha,
          tytul: tytul.trim() || '(bez opisu)',
          opis: reszta.join('\n').trim(),
          autor: (c.author && c.author.login) || (c.commit && c.commit.author && c.commit.author.name) || '?',
          data: (c.commit && c.commit.author && c.commit.author.date) || (c.commit && c.commit.committer && c.commit.committer.date),
          url: c.html_url,
        };
      }).filter((c) => c.data),
      wydania: (wydania.dane || []).filter((w) => !w.draft).map((w) => ({
        nazwa: w.name || w.tag_name,
        tag: w.tag_name,
        tresc: w.body || '',
        data: w.published_at || w.created_at,
        url: w.html_url,
        przed: !!w.prerelease,
      })).filter((w) => w.data),
    };
    try { localStorage.setItem(CH_GITHUB_KLUCZ, JSON.stringify(chGithub)); } catch (e) { /* pełny localStorage */ }
  } catch (e) {
    // błąd (limit, brak sieci): zostają poprzednie dane, jeśli były
    chGithub = Object.assign({ commity: [], wydania: [] }, chGithub || {}, { blad: e.message, czas: Date.now() });
  }
}

async function wczytajChangelog(wymus) {
  el('chNowyBtn').hidden = !chJestemAdminem();
  el('chLista').setAttribute('aria-busy', 'true');
  await Promise.all([chWczytajWpisy(), chWczytajGithub(wymus)]);
  chWczytano = true;
  el('chLista').removeAttribute('aria-busy');
  rysujChangelog();
}

function chInfoGithub() {
  const info = el('chGithubInfo');
  if (!chGithub) { info.textContent = ''; return; }
  const czesci = [];
  if (chGithub.repo) czesci.push('GitHub: ' + chGithub.repo);
  if (chGithub.czas) czesci.push('pobrano ' + chGodzina(new Date(chGithub.czas).toISOString()));
  if (chGithub.blad) czesci.push('błąd: ' + chGithub.blad);
  info.textContent = czesci.join(' · ');
  info.classList.toggle('chBladGithub', !!chGithub.blad);
}

// ===== elementy listy =====

function chWpisEl(w) {
  const art = chEl('article', 'chWpis');
  art.dataset.typ = w.typ;
  art.dataset.id = w.id;
  const gora = chEl('div', 'chWpisGora');
  gora.append(chEl('span', 'chZnak', '★'));
  if (w.wersja) gora.append(chEl('span', 'chWersja', w.wersja));
  gora.append(chEl('span', 'chTyp', CH_TYPY[w.typ] || w.typ), chEl('h4', 'chTytul', w.tytul));
  const meta = (chAutorzy[w.autor] || 'admin') + ' · ' + chDataKrotka(w.created_at) +
    (w.updated_at ? ' (edytowano)' : '');
  gora.append(chEl('span', 'chMeta', meta));
  art.append(gora);
  if (w.tresc) art.append(chTresc(w.tresc));
  if (chJestemAdminem()) {
    const akcje = chEl('div', 'chAkcje');
    const edytuj = chEl('button', 'btn', 'Edytuj');
    edytuj.type = 'button';
    edytuj.onclick = () => chOtworzOkno(w);
    const usun = chEl('button', 'btn-usun', 'Usuń');
    usun.type = 'button';
    usun.onclick = () => chUsunWpis(w);
    akcje.append(edytuj, usun);
    art.append(akcje);
  }
  return art;
}

function chWydanieEl(w) {
  const art = chEl('article', 'chWydanie');
  const gora = chEl('div', 'chWpisGora');
  gora.append(chEl('span', 'chZnak', '⬢'), chEl('span', 'chTyp', w.przed ? 'Wydanie testowe' : 'Wydanie'));
  const tytul = chEl('h4', 'chTytul');
  tytul.append(chLink(w.url, 'chWydanieLink', w.nazwa));
  if (w.tag && w.tag !== w.nazwa) tytul.append(' ', chEl('span', 'chWersja', w.tag));
  gora.append(tytul, chEl('span', 'chMeta', 'GitHub · ' + chDataKrotka(w.data)));
  art.append(gora);
  if (w.tresc) art.append(chTresc(w.tresc));
  return art;
}

function chCommitEl(c) {
  const div = chEl('div', 'chCommit');
  div.append(chEl('span', 'chZnak', '⎇'), chLink(c.url, 'chSha', c.sha.slice(0, 7)));
  if (c.opis) {
    const szcz = chEl('details', 'chCommitSzczegoly');
    szcz.append(chEl('summary', 'chCommitTytul', c.tytul), chTresc(c.opis));
    div.append(szcz);
  } else {
    div.append(chEl('span', 'chCommitTytul', c.tytul));
  }
  div.append(chEl('span', 'chMeta', c.autor + ' · ' + chGodzina(c.data)));
  return div;
}

function chPusto(tekst) {
  return chEl('p', 'chPusto', tekst);
}

// elementy osi czasu: { rodzaj, data, el }
function chElementy(wpisy, github) {
  const lista = [];
  if (wpisy) chWpisy.forEach((w) => lista.push({ data: w.created_at, el: () => chWpisEl(w) }));
  if (github && chGithub) {
    chGithub.wydania.forEach((w) => lista.push({ data: w.data, el: () => chWydanieEl(w) }));
    chGithub.commity.forEach((c) => lista.push({ data: c.data, el: () => chCommitEl(c) }));
  }
  return lista.sort((a, b) => new Date(b.data) - new Date(a.data));
}

// lista z nagłówkami dni
function chOsCzasu(elementy, pustyTekst) {
  const box = chEl('div', 'chOs');
  if (!elementy.length) { box.append(chPusto(pustyTekst)); return box; }
  let dzien = null;
  elementy.forEach((e) => {
    const klucz = chKluczDnia(e.data);
    if (klucz !== dzien) {
      dzien = klucz;
      box.append(chEl('h3', 'chDzien', chDzien(e.data)));
    }
    box.append(e.el());
  });
  return box;
}

const CH_PUSTE_WPISY = 'Brak wpisów.';
const chPusteGithub = () => (chGithub && chGithub.blad && !chGithub.commity.length
  ? 'Nie udało się pobrać danych z GitHuba.' : 'Brak commitów i wydań.');

// ===== rysowanie trzech wyglądów =====

function rysujChangelog() {
  const lista = el('chLista');
  lista.replaceChildren();
  lista.dataset.widok = chWidok;
  chInfoGithub();
  el('chFiltr').hidden = chWidok !== 'os';
  el('chZakladki').hidden = chWidok !== 'zakladki';
  if (!chWczytano) return;

  if (chWidok === 'os') {
    const wpisy = chFiltr !== 'github';
    const github = chFiltr !== 'wpisy';
    lista.append(chOsCzasu(chElementy(wpisy, github),
      chFiltr === 'wpisy' ? CH_PUSTE_WPISY : chFiltr === 'github' ? chPusteGithub() : 'Changelog jest pusty.'));
    return;
  }
  if (chWidok === 'kolumny') {
    const kolumny = chEl('div', 'chKolumny');
    const lewa = chEl('section', 'chKolumna');
    lewa.dataset.rodzaj = 'wpisy';
    lewa.append(chEl('h3', 'chKolumnaTytul', 'Wpisy'));
    if (chWpisy.length) chWpisy.forEach((w) => lewa.append(chWpisEl(w)));
    else lewa.append(chPusto(CH_PUSTE_WPISY));
    const prawa = chEl('section', 'chKolumna');
    prawa.dataset.rodzaj = 'github';
    prawa.append(chEl('h3', 'chKolumnaTytul', 'GitHub'), chOsCzasu(chElementy(false, true), chPusteGithub()));
    kolumny.append(lewa, prawa);
    lista.append(kolumny);
    return;
  }
  // zakładki
  el('chZakladki').querySelectorAll('.chZakladka').forEach((z) => {
    const wybrana = z.dataset.zakladka === chZakladka;
    z.setAttribute('aria-selected', wybrana ? 'true' : 'false');
    z.tabIndex = wybrana ? 0 : -1;
    z.classList.toggle('aktywna', wybrana);
  });
  lista.setAttribute('aria-labelledby', chZakladka === 'nowosci' ? 'chZakNowosci' : 'chZakCommity');
  if (chZakladka === 'nowosci') {
    const box = chEl('div', 'chKarty');
    if (chWpisy.length) chWpisy.forEach((w) => box.append(chWpisEl(w)));
    else box.append(chPusto(CH_PUSTE_WPISY));
    lista.append(box);
  } else {
    lista.append(chOsCzasu(chElementy(false, true), chPusteGithub()));
  }
}

// ===== filtr, zakładki, wygląd =====

function ustawFiltrChangelog(filtr) {
  chFiltr = filtr;
  el('chFiltr').querySelectorAll('.chFiltrBtn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filtr === filtr ? 'true' : 'false'));
  rysujChangelog();
}

function ustawZakladkeChangelog(zakladka, fokus) {
  chZakladka = zakladka;
  rysujChangelog();
  if (fokus) el(zakladka === 'nowosci' ? 'chZakNowosci' : 'chZakCommity').focus();
}

function pokazWybranyWidokChangelog() {
  el('chWidokIkona').textContent = CH_WIDOK_ZNAK[chWidok];
  el('chWidokMenu').querySelectorAll('.chWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === chWidok;
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.classList.toggle('aktywna', wybrany);
    o.querySelector('.chWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function otworzMenuWidokuChangelog() {
  el('chWidokMenu').hidden = false;
  el('chWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('chWidokMenu').querySelector('.chWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuWidokuChangelog(wrocFokus) {
  if (el('chWidokMenu').hidden) return;
  el('chWidokMenu').hidden = true;
  el('chWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('chWidokBtn').focus();
}

function ustawWidokChangelog(widok) {
  if (!CH_WIDOKI.includes(widok)) return;
  chWidok = widok;
  try { localStorage.setItem(CH_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybranyWidokChangelog();
  zamknijMenuWidokuChangelog(true);
  rysujChangelog();
}

// ===== okienko wpisu (admin) =====

function chOtworzOkno(wpis) {
  chEdytowany = wpis ? wpis.id : null;
  el('chOknoTytul').textContent = wpis ? 'Edytuj wpis' : 'Nowy wpis';
  el('chZapisz').textContent = wpis ? 'Zapisz' : 'Opublikuj';
  el('chWersja').value = wpis ? wpis.wersja || '' : '';
  el('chTyp').value = wpis ? wpis.typ : 'nowosc';
  el('chTytul').value = wpis ? wpis.tytul : '';
  el('chTresc').value = wpis ? wpis.tresc || '' : '';
  el('chOknoBlad').hidden = true;
  el('chOkno').showModal();
  el(wpis ? 'chTytul' : 'chWersja').focus();
}

function chZamknijOkno() {
  el('chOkno').close();
  chEdytowany = null;
}

async function chZapiszWpis() {
  const dane = {
    wersja: el('chWersja').value.trim() || null,
    typ: el('chTyp').value,
    tytul: el('chTytul').value.trim(),
    tresc: el('chTresc').value.replace(/\s+$/, ''),
  };
  const blad = el('chOknoBlad');
  if (!dane.tytul) { blad.textContent = 'Wpisz tytuł.'; blad.hidden = false; el('chTytul').focus(); return; }
  const przycisk = el('chZapisz');
  przycisk.disabled = true;
  const { error } = chEdytowany
    ? await db.from('changelog').update(dane).eq('id', chEdytowany)
    : await db.from('changelog').insert(dane);
  przycisk.disabled = false;
  if (error) { blad.textContent = 'Nie zapisano: ' + error.message; blad.hidden = false; return; }
  chZamknijOkno();
  await chWczytajWpisy();
  rysujChangelog();
}

async function chUsunWpis(w) {
  if (!confirm('Usunąć wpis „' + w.tytul + '”?')) return;
  const { error } = await db.from('changelog').delete().eq('id', w.id);
  if (error) { alert('Błąd: ' + error.message); return; }
  await chWczytajWpisy();
  rysujChangelog();
}

// ===== podpięcie zdarzeń (HTML jest w app.html) =====
(function () {
  const sekcja = el('changelog');
  if (!sekcja) { console.error('Brak #changelog w app.html'); return; }
  pokazWybranyWidokChangelog();

  // wejście do sekcji: wpisy zawsze świeże, GitHub z pamięci (najwyżej co 10 min)
  new MutationObserver(() => { if (!sekcja.hidden) wczytajChangelog(false); })
    .observe(sekcja, { attributes: true, attributeFilter: ['hidden'] });

  el('chOdswiez').addEventListener('click', () => wczytajChangelog(true));
  el('chNowyBtn').addEventListener('click', () => chOtworzOkno(null));
  el('chFiltr').querySelectorAll('.chFiltrBtn').forEach((b) => b.addEventListener('click', () => ustawFiltrChangelog(b.dataset.filtr)));

  // zakładki: klik, strzałki lewo/prawo, Home/End
  el('chZakladki').querySelectorAll('.chZakladka').forEach((z) => z.addEventListener('click', () => ustawZakladkeChangelog(z.dataset.zakladka)));
  el('chZakladki').addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const nastepna = e.key === 'Home' ? 'nowosci' : e.key === 'End' ? 'commity' : (chZakladka === 'nowosci' ? 'commity' : 'nowosci');
      ustawZakladkeChangelog(nastepna, true);
    }
  });

  // menu Widok ▾
  const menu = el('chWidokMenu');
  el('chWidokBtn').addEventListener('click', () => (menu.hidden ? otworzMenuWidokuChangelog() : zamknijMenuWidokuChangelog(true)));
  el('chWidokBtn').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && menu.hidden) { e.preventDefault(); otworzMenuWidokuChangelog(); }
  });
  menu.querySelectorAll('.chWidokOpcja').forEach((o) => o.addEventListener('click', () => ustawWidokChangelog(o.dataset.widok)));
  menu.addEventListener('keydown', (e) => {
    const opcje = [...menu.querySelectorAll('.chWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); zamknijMenuWidokuChangelog(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Tab') zamknijMenuWidokuChangelog(false);
  });
  document.addEventListener('click', (e) => { if (!el('chWidok').contains(e.target)) zamknijMenuWidokuChangelog(false); });

  // okienko: Anuluj, kliknięcie w tło, Ctrl+Enter zapisuje
  const okno = el('chOkno');
  el('chAnuluj').addEventListener('click', chZamknijOkno);
  el('chZapisz').addEventListener('click', chZapiszWpis);
  okno.addEventListener('click', (e) => { if (e.target === okno) chZamknijOkno(); });
  okno.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); chZapiszWpis(); } });
  okno.addEventListener('close', () => { if (!okno.open) chEdytowany = null; });
})();
