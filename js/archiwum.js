// ===== ARCHIWUM =====
// Usunięte zadania, notatki, linki, hasła, talie, ściągi, sesje nauki, przedmioty i wydarzenia trafiają do archiwum
// swojej sekcji (sql/dodatki/archiwum.sql). Zwykłe zapytania ich nie widzą (pilnuje tego baza), więc moduły tylko:
// * usuwają przez arPrzenies(...) albo arPrzyciskUsun(...),
// * dokładają do paska przycisk arPrzycisk(...) i pokazują widok arWidok(...).
// Po N dniach (ustawienie w profilu: zenithArchiwumDni, domyślnie 30, '0' = nigdy) rzeczy usuwają się na stałe
// przy logowaniu właściciela (arSprzatnij). Bez uruchomionego SQL usuwanie działa jak dawniej (na zawsze).

const AR_RODZAJE = {
  zadanie:    { sekcja: 'Zadania',     tabela: 'tasks',       pliki: 'zadanie' },
  notatka:    { sekcja: 'Notatki',     tabela: 'notes',       pliki: 'notatka' },
  link:       { sekcja: 'Linki',       tabela: 'linki',       pliki: null },
  haslo:      { sekcja: 'Hasła',       tabela: 'passwords',   pliki: null },
  talia:      { sekcja: 'Talie',       tabela: 'talie',       pliki: null },
  sciaga:     { sekcja: 'Ściągi',      tabela: 'sciagi',      pliki: null },
  sesja:      { sekcja: 'Sesje nauki', tabela: 'sesje_nauki', pliki: null },
  przedmiot:  { sekcja: 'Przedmioty',  tabela: 'przedmioty',  pliki: null },
  wydarzenie: { sekcja: 'Kalendarz',   tabela: 'wydarzenia',  pliki: null }
};
const AR_KLUCZ_DNI = 'zenithArchiwumDni';
const AR_DNI_OPCJE = [['7', '7 dni'], ['14', '14 dni'], ['30', '30 dni'], ['60', '60 dni'], ['90', '90 dni'], ['0', 'Nigdy']];
const AR_DZIEN_MS = 86400000;

let arLiczby = {};          // rodzaj -> ile w archiwum (widoczne dla mnie)
let arBrakSql = false;      // sql/dodatki/archiwum.sql nieuruchomiony
let arSprzatniete = false;
let arKomunikatCzas = null;

function arDni() {
  const w = localStorage.getItem(AR_KLUCZ_DNI);
  return /^\d{1,4}$/.test(w || '') ? Number(w) : 30;
}

// brak funkcji w bazie = SQL nieuruchomiony
function arJestBrakSql(error) {
  if (!error) return false;
  const m = String(error.message || '');
  return error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(m);
}

function arKomunikat(tekst) {
  let k = document.getElementById('arKomunikat');
  if (!k) {
    k = document.createElement('div');
    k.id = 'arKomunikat';
    k.setAttribute('role', 'status');
    (document.getElementById('aplikacja') || document.body).appendChild(k);
  }
  k.textContent = tekst;
  k.hidden = false;
  clearTimeout(arKomunikatCzas);
  arKomunikatCzas = setTimeout(() => { k.hidden = true; }, 2500);
}

// liczby do przycisków „🗄 Archiwum (N)”
async function arIle() {
  if (!arBrakSql) {
    const { data, error } = await db.rpc('archiwum_ile');
    if (error) {
      if (arJestBrakSql(error)) arBrakSql = true;
      else console.warn('Archiwum: nie udało się policzyć:', error.message);
    } else {
      arLiczby = {};
      (data || []).forEach((w) => { arLiczby[w.rodzaj] = Number(w.ile) || 0; });
    }
  }
  arOdswiezPrzyciski();
}

function arOdswiezPrzyciski() {
  document.querySelectorAll('.arPrzycisk[data-rodzaj]').forEach((b) => {
    const n = arLiczby[b.dataset.rodzaj] || 0;
    b.textContent = '🗄 Archiwum (' + n + ')';
    b.hidden = arBrakSql || (n === 0 && b.getAttribute('aria-pressed') !== 'true');
  });
}

// przycisk do paska sekcji
function arPrzycisk(rodzaj, naKlik) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn arPrzycisk';
  b.dataset.rodzaj = rodzaj;
  b.setAttribute('aria-pressed', 'false');
  b.addEventListener('click', naKlik);
  const n = arLiczby[rodzaj] || 0;
  b.textContent = '🗄 Archiwum (' + n + ')';
  b.hidden = arBrakSql || n === 0;
  return b;
}

// przeniesienie do archiwum; true = rzecz zniknęła z listy (archiwum albo, bez SQL, usunięcie na zawsze)
async function arPrzenies(rodzaj, id, odswiez) {
  const r = AR_RODZAJE[rodzaj];
  if (!confirm('Przenieść do archiwum?')) return false;
  if (!arBrakSql) {
    const { error } = await db.rpc('archiwum_przenies', { rodzaj, id: String(id) });
    if (!error) {
      if (odswiez) await odswiez();
      await arIle();
      arKomunikat('Przeniesiono do archiwum ✓');
      return true;
    }
    if (!arJestBrakSql(error)) { alert('Nie udało się przenieść do archiwum: ' + error.message); return false; }
    arBrakSql = true;
    arOdswiezPrzyciski();
  }
  // bez sql/dodatki/archiwum.sql: jak dawniej
  if (!confirm('Archiwum nie jest włączone (uruchom sql/dodatki/archiwum.sql w Supabase). Usunąć na zawsze?')) return false;
  if (r.pliki && typeof zalUsunObiektu === 'function') await zalUsunObiektu(r.pliki, id);
  const { error } = await db.from(r.tabela).delete().eq('id', id);
  if (error) { alert('Nie udało się usunąć: ' + error.message); return false; }
  if (odswiez) await odswiez();
  return true;
}

// odpowiednik przyciskUsun (baza.js), ale przez archiwum
function arPrzyciskUsun(rodzaj, id, odswiez) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn btn-usun';
  b.id = 'usun-' + AR_RODZAJE[rodzaj].tabela + '-' + id;
  b.textContent = 'Usuń';
  b.addEventListener('click', (e) => { e.stopPropagation(); arPrzenies(rodzaj, id, odswiez); });
  return b;
}

async function arUsunNaZawsze(rodzaj, id) {
  if (!confirm('Usunąć na zawsze? Tego nie da się cofnąć.')) return false;
  const r = AR_RODZAJE[rodzaj];
  if (r.pliki && typeof zalUsunObiektu === 'function') await zalUsunObiektu(r.pliki, id);
  const { error } = await db.rpc('archiwum_usun', { rodzaj, id: String(id) });
  if (error) { alert('Nie udało się usunąć: ' + error.message); return false; }
  return true;
}

async function arPrzywroc(rodzaj, id) {
  const { error } = await db.rpc('archiwum_przywroc', { rodzaj, id: String(id) });
  if (error) { alert('Nie udało się przywrócić: ' + error.message); return false; }
  arKomunikat('Przywrócono ✓');
  return true;
}

function arIleTemu(iso) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'przed chwilą';
  if (min < 60) return min + ' min temu';
  const h = Math.round(min / 60);
  if (h < 24) return h + ' h temu';
  const d = Math.round(h / 24);
  return d === 1 ? 'wczoraj' : d + ' dni temu';
}

function arZostalo(iso) {
  if (!iso) return null;
  const d = Math.ceil((new Date(iso).getTime() - Date.now()) / AR_DZIEN_MS);
  if (d <= 0) return 'usunie się przy następnym logowaniu';
  return 'zostało ' + d + (d === 1 ? ' dzień' : ' dni');
}

// krótki opis rzeczy w wierszu archiwum (bez treści)
function arDane(rodzaj, d) {
  d = d || {};
  const cz = [];
  if (rodzaj === 'zadanie') {
    if (d.done) cz.push('zrobione');
    if (d.due_date) cz.push('termin ' + d.due_date);
  } else if (rodzaj === 'link') {
    if (d.url && d.nazwa) cz.push(String(d.url).replace(/^https?:\/\/(www\.)?/, ''));
  } else if (rodzaj === 'sesja') {
    if (d.minuty) cz.push(d.minuty + ' min');
    if (d.data) cz.push(d.data);
  } else if (rodzaj === 'wydarzenie') {
    if (d.data) cz.push(d.data + (d.od ? ' ' + String(d.od).slice(0, 5) : ''));
  } else if (rodzaj === 'sciaga') {
    if (d.tagi) cz.push(d.tagi);
  }
  if (Array.isArray(d.kategorie) && d.kategorie.length) cz.push(d.kategorie.map((k) => '#' + k).join(' '));
  return cz.join(' · ');
}

// widok archiwum jednego rodzaju; opcje: { wroc, poZmianie }
async function arWidok(kontener, rodzaj, opcje) {
  opcje = opcje || {};
  const r = AR_RODZAJE[rodzaj];
  kontener.replaceChildren();
  const widok = document.createElement('div');
  widok.className = 'arWidok';
  widok.dataset.rodzaj = rodzaj;

  const gora = document.createElement('div');
  gora.className = 'arGora';
  const wroc = document.createElement('button');
  wroc.type = 'button';
  wroc.className = 'btn arWroc';
  wroc.textContent = '← Wróć do listy';
  wroc.addEventListener('click', () => { if (opcje.wroc) opcje.wroc(); });
  const tytul = document.createElement('h3');
  tytul.className = 'arTytul';
  tytul.textContent = 'Archiwum: ' + r.sekcja;
  gora.append(wroc, tytul);

  const info = document.createElement('p');
  info.className = 'arInfo';
  const dni = arDni();
  info.textContent = dni === 0 ? 'Nie usuwa się samo.' : 'Usuwane na stałe po ' + dni + ' dniach (zmień w profilu).';

  const lista = document.createElement('ul');
  lista.className = 'arLista';
  widok.append(gora, info, lista);
  kontener.appendChild(widok);

  const { data, error } = await db.rpc('archiwum_lista', { rodzaj });
  if (error) {
    const p = document.createElement('p');
    p.className = 'arPusto';
    p.textContent = arJestBrakSql(error) ? 'Archiwum nie jest włączone: uruchom sql/dodatki/archiwum.sql w Supabase.' : 'Nie udało się wczytać archiwum: ' + error.message;
    lista.replaceWith(p);
    return;
  }
  const wiersze = data || [];
  tytul.textContent = 'Archiwum: ' + r.sekcja + ' (' + wiersze.length + ')';
  if (!wiersze.length) {
    const p = document.createElement('p');
    p.className = 'arPusto';
    p.textContent = 'Archiwum jest puste.';
    lista.replaceWith(p);
    return;
  }
  const obce = wiersze.filter((w) => !w.moje).map((w) => w.wlasciciel);
  const nazwy = obce.length && typeof nazwyUzytkownikow === 'function' ? await nazwyUzytkownikow(obce) : {};

  const poZmianie = async () => {
    await arIle();
    if (opcje.poZmianie) await opcje.poZmianie();
    if (kontener.isConnected && kontener.contains(widok)) await arWidok(kontener, rodzaj, opcje);
  };

  wiersze.forEach((w) => {
    const li = document.createElement('li');
    li.className = 'arWiersz';
    li.dataset.id = w.id;
    const teksty = document.createElement('div');
    teksty.className = 'arTeksty';
    const nazwa = document.createElement('span');
    nazwa.className = 'arNazwa';
    nazwa.textContent = w.tytul || '(bez nazwy)';
    const meta = document.createElement('span');
    meta.className = 'arMeta';
    const dane = arDane(rodzaj, w.dane);
    if (dane) {
      const s = document.createElement('span');
      s.className = 'arDane';
      s.textContent = dane;
      meta.appendChild(s);
    }
    const kiedy = document.createElement('span');
    kiedy.className = 'arKiedy';
    kiedy.textContent = 'usunięto ' + arIleTemu(w.archiwum);
    meta.appendChild(kiedy);
    const zostalo = arZostalo(w.usuniecie_po);
    if (zostalo) {
      const s = document.createElement('span');
      s.className = 'arZostalo';
      s.textContent = zostalo;
      meta.appendChild(s);
    }
    if (!w.moje) {
      const s = document.createElement('span');
      s.className = 'arOd';
      s.textContent = 'od: ' + (nazwy[w.wlasciciel] || 'inna osoba');
      meta.appendChild(s);
    }
    teksty.append(nazwa, meta);
    li.appendChild(teksty);

    if (w.moje) {
      const akcje = document.createElement('div');
      akcje.className = 'arAkcje';
      const przywroc = document.createElement('button');
      przywroc.type = 'button';
      przywroc.className = 'btn arPrzywroc';
      przywroc.textContent = 'Przywróć';
      przywroc.addEventListener('click', async () => {
        przywroc.disabled = true;
        if (await arPrzywroc(rodzaj, w.id)) await poZmianie(); else przywroc.disabled = false;
      });
      const usun = document.createElement('button');
      usun.type = 'button';
      usun.className = 'btn btn-usun arUsun';
      usun.textContent = 'Usuń na zawsze';
      usun.addEventListener('click', async () => {
        if (await arUsunNaZawsze(rodzaj, w.id)) await poZmianie();
      });
      akcje.append(przywroc, usun);
      li.appendChild(akcje);
    }
    lista.appendChild(li);
  });
}

// sprzątanie: moje rzeczy starsze niż N dni usuwają się na stałe (raz po zalogowaniu)
async function arSprzatnij() {
  if (arSprzatniete || !mojeId) return;
  arSprzatniete = true;
  const { data, error } = await db.rpc('archiwum_do_sprzatniecia');
  if (error) {
    if (arJestBrakSql(error)) { arBrakSql = true; arOdswiezPrzyciski(); } else console.warn('Archiwum: sprzątanie nieudane:', error.message);
    return;
  }
  for (const w of data || []) {
    const r = AR_RODZAJE[w.rodzaj];
    if (!r) continue;
    try {
      if (r.pliki && typeof zalUsunObiektu === 'function') await zalUsunObiektu(r.pliki, w.id);
      const { error: e } = await db.rpc('archiwum_usun', { rodzaj: w.rodzaj, id: String(w.id) });
      if (e) console.warn('Archiwum: nie usunięto', w.rodzaj, w.id, e.message);
    } catch (e) { console.warn('Archiwum: błąd sprzątania', e); }
  }
  if ((data || []).length) arIle();
}

// panel w Moim profilu: po ilu dniach archiwum usuwa się na stałe
function arPanelUstawien() {
  const panel = document.createElement('section');
  panel.className = 'arUstawienia';
  const etykieta = document.createElement('label');
  etykieta.htmlFor = 'arDni';
  etykieta.textContent = 'Archiwum: usuwaj na stałe po';
  const wybor = document.createElement('select');
  wybor.id = 'arDni';
  AR_DNI_OPCJE.forEach(([w, t]) => {
    const o = document.createElement('option');
    o.value = w;
    o.textContent = t;
    wybor.appendChild(o);
  });
  wybor.value = String(arDni());
  const opis = document.createElement('span');
  opis.className = 'arUstawieniaInfo';
  const pokazOpis = () => {
    opis.textContent = wybor.value === '0'
      ? 'Rzeczy w archiwum zostają, dopóki sam ich nie usuniesz.'
      : 'Usunięte rzeczy można przywrócić z archiwum sekcji przez ' + wybor.value + ' dni.';
  };
  pokazOpis();
  wybor.addEventListener('change', () => {
    localStorage.setItem(AR_KLUCZ_DNI, wybor.value);
    pokazOpis();
    arKomunikat('Zapisano ✓');
  });
  panel.append(etykieta, ' ', wybor, opis);
  return panel;
}

// wpięcie archiwum w sekcję: przycisk w pasku + kontener widoku; w trybie archiwum klasa .arTryb na kontenerze
// chowa jego dzieci poza paskiem (i elementami z listy „zostaw”), więc moduł nie musi zmieniać swoich widoków.
// o: { rodzaj, kontener, pasek, zostaw: [elementy], idWidoku, poZmianie, przed (element w pasku, przed którym wstawić) }
function arPodepnijSekcje(o) {
  const kontener = o.kontener;
  const widok = document.createElement('div');
  widok.className = 'arKontener';
  if (o.idWidoku) widok.id = o.idWidoku;
  (o.zostaw || []).forEach((e) => { if (e) e.classList.add('arZostaw'); });
  let przycisk = null;
  const otwarte = () => kontener.classList.contains('arTryb');
  const zamknij = () => {
    kontener.classList.remove('arTryb');
    przycisk.setAttribute('aria-pressed', 'false');
    widok.replaceChildren();
    arOdswiezPrzyciski();
  };
  const otworz = () => {
    kontener.classList.add('arTryb');
    przycisk.setAttribute('aria-pressed', 'true');
    arOdswiezPrzyciski();
    return arWidok(widok, o.rodzaj, { wroc: zamknij, poZmianie: o.poZmianie });
  };
  przycisk = arPrzycisk(o.rodzaj, () => (otwarte() ? zamknij() : otworz()));
  if (o.przed && o.przed.parentNode === o.pasek) o.pasek.insertBefore(przycisk, o.przed);
  else o.pasek.appendChild(przycisk);
  // widok zaraz za paskiem (gdy pasek jest dzieckiem kontenera), inaczej na końcu kontenera
  let po = o.pasek;
  while (po && po.parentNode !== kontener) po = po.parentNode;
  if (po) po.after(widok); else kontener.appendChild(widok);
  return { otworz, zamknij, otwarte, przycisk, widok };
}

// ===== statystyki w zakładce Użytkownicy =====
// liczby z statystyki_uzytkownikow() liczą bieżące wiersze, więc po trwałym usunięciu by malały:
// pokazujemy większą z bieżącej i licznika „łącznie” (tabela liczniki), a do u.archiwum trafia, ile jest w archiwum
const AR_STAT_POLA = { zadania: 'zadania', zadania_zrobione: 'zadania_zrobione', notatki: 'notatki', fiszki: 'fiszki',
  sciagi: 'sciagi', linki: 'linki', minuty_nauki: 'minuty_nauki', wydarzenia: 'wydarzenia' };
const AR_LICZNIKI_RZECZY = ['zadania', 'notatki', 'linki', 'hasla', 'talie', 'fiszki', 'sciagi', 'sesje', 'przedmioty', 'wydarzenia'];

function arPolaczStatystyki(staty, wiersze) {
  const dane = {};
  (wiersze || []).forEach((w) => {
    const d = dane[w.user_id] || (dane[w.user_id] = { lacznie: {}, archiwum: {} });
    if (Number(w.lacznie)) d.lacznie[w.rodzaj] = Number(w.lacznie);
    if (Number(w.w_archiwum)) d.archiwum[w.rodzaj] = Number(w.w_archiwum);
  });
  (staty || []).forEach((u) => {
    const d = dane[u.user_id] || { lacznie: {}, archiwum: {} };
    Object.entries(AR_STAT_POLA).forEach(([pole, rodzaj]) => {
      if (d.lacznie[rodzaj] > (Number(u[pole]) || 0)) u[pole] = d.lacznie[rodzaj];
    });
    u.archiwum = d.archiwum;
    u.archiwumRazem = Object.values(d.archiwum).reduce((a, n) => a + n, 0);
    u.utworzonoLacznie = AR_LICZNIKI_RZECZY.reduce((a, r) => a + (d.lacznie[r] || 0), 0);
  });
}
