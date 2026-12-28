// Użytkownicy: mój profil, lista użytkowników, profil innej osoby, udostępnianie, role (admin) i blokada kont.
// Podstrony przełączane pokazUz(): uzProfil, uzLista, uzOsoba (profil innej osoby, bez pozycji w menu), uzUdostepnione.
// Statystyki liczy funkcja SQL statystyki_uzytkownikow() (same liczby, bez treści).
// Udostępniać można: link, notatkę, ściągę, talię fiszek i plan treningowy, z prawem "odczyt" albo "edycja".
// Tabele i polityki: uzytkownicy.sql.

const UZ_AVATAR_PX = 96;                     // avatar skalowany do kwadratu 96x96
const UZ_ZAKLADKI = ['uzProfil', 'uzLista', 'uzOsoba', 'uzUdostepnione', 'uzWyglad', 'uzRangi'];

// typy udostępnień: tabela, pola, nazwa do wyświetlenia
const UZ_TYPY = {
  link:    { tabela: 'linki',  etykieta: 'Link',            pola: 'id, nazwa, url, opis, kategorie', sort: 'created_at',
             nazwa: (o) => (o.nazwa || '').trim() || (o.url || '').replace(/^https?:\/\//i, '').replace(/\/$/, '') },
  notatka: { tabela: 'notes',  etykieta: 'Notatka',         pola: 'id, title, content', sort: 'created_at', nazwa: (o) => o.title || '(bez tytułu)' },
  sciaga:  { tabela: 'sciagi', etykieta: 'Ściąga',          pola: 'id, tytul, tresc', sort: 'tytul', nazwa: (o) => o.tytul },
  talia:   { tabela: 'talie',  etykieta: 'Talia fiszek',    pola: 'id, nazwa', sort: 'nazwa', nazwa: (o) => o.nazwa },
  plan:    { tabela: 'plany',  etykieta: 'Plan treningowy', pola: 'id, nazwa', sort: 'nazwa', nazwa: (o) => o.nazwa },
};

let jestemAdminem = null;                    // null = system ról niedostępny (nie uruchomiono uzytkownicy.sql)
let uzStaty = [];                            // wynik statystyki_uzytkownikow()
let uzDodatki = {};                          // user_id -> { avatar, opis }
let uzRole = {};                             // user_id -> { rola, zablokowany }
let uzOsobaId = null;                        // profil, który oglądamy
let uzNowyAvatar;                            // undefined = bez zmian, null = usuń, tekst = nowy
let uzOtwarte = null;                        // udostępniona rzecz w okienku: { u, obiekt, dzieci }

// ===== pomocniki =====

function uzEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function uzBtn(tekst, onclick, klasa = 'btn') {
  const b = uzEl('button', klasa, tekst);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}

function uzNormalizuj(t) {
  return (t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function uzData(iso) {
  return iso ? new Date(iso).toLocaleDateString('pl-PL') : '–';
}

function uzKiedy(iso) {
  if (!iso) return 'nigdy';
  const d = new Date(iso);
  const dni = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (dni <= 0 && new Date().toDateString() === d.toDateString()) return 'dziś';
  if (dni <= 1) return 'wczoraj';
  if (dni < 30) return dni + ' dni temu';
  return d.toLocaleDateString('pl-PL');
}

function uzDzis() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function uzBlad(tekst) {
  const p = el('uzBlad');
  p.textContent = tekst || '';
  p.hidden = !tekst;
}

// obrazek z pliku -> kwadrat UZ_AVATAR_PX (kadrowany do środka), PNG jako data URL
function uzPrzeskalujAvatar(plik) {
  return new Promise((ok, blad) => {
    if (!plik.type.startsWith('image/')) { blad(new Error('To nie jest obrazek.')); return; }
    if (plik.size > 10 * 1024 * 1024) { blad(new Error('Plik jest za duży (maks. 10 MB).')); return; }
    const adres = URL.createObjectURL(plik);
    const obraz = new Image();
    obraz.onload = () => {
      const p = UZ_AVATAR_PX;
      const plotno = document.createElement('canvas');
      plotno.width = p;
      plotno.height = p;
      const ctx = plotno.getContext('2d');
      const w = obraz.naturalWidth || p;
      const h = obraz.naturalHeight || p;
      const skala = Math.max(p / w, p / h);
      const nw = w * skala;
      const nh = h * skala;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(obraz, (p - nw) / 2, (p - nh) / 2, nw, nh);
      URL.revokeObjectURL(adres);
      ok(plotno.toDataURL('image/png'));
    };
    obraz.onerror = () => { URL.revokeObjectURL(adres); blad(new Error('Nie udało się odczytać obrazka.')); };
    obraz.src = adres;
  });
}

// avatar albo pierwsza litera nazwy
function uzAvatar(u, klasa = 'uzAvatar') {
  const dod = uzDodatki[u.user_id] || {};
  if (dod.avatar) {
    const img = uzEl('img', klasa);
    img.src = dod.avatar;
    img.alt = '';
    return img;
  }
  const s = uzEl('span', klasa + ' uzLitera', (u.nazwa || '?').charAt(0).toUpperCase());
  s.setAttribute('aria-hidden', 'true');
  return s;
}

function uzRolaOsoby(id) {
  return (uzRole[id] && uzRole[id].rola) || 'uzytkownik';
}

function uzZablokowany(id) {
  return !!(uzRole[id] && uzRole[id].zablokowany);
}

// ===== start: czy konto nie jest zablokowane, czy jestem adminem (wywołuje app.js) =====

async function sprawdzKontoUzytkownika() {
  const { data, error } = await db.from('role_uzytkownikow').select('rola, zablokowany').eq('user_id', mojeId).maybeSingle();
  if (error) {
    // brak tabeli (nie uruchomiono uzytkownicy.sql): aplikacja działa jak dawniej
    console.warn('Role użytkowników niedostępne (uruchom uzytkownicy.sql):', error.message);
    jestemAdminem = null;
    return true;
  }
  if (data && data.zablokowany) return false;
  jestemAdminem = !!(data && data.rola === 'admin');

  // Resources tylko dla admina
  const resources = document.querySelector('.menu-pozycja[data-sekcja="zasoby"]');
  if (resources && !jestemAdminem) resources.closest('li').hidden = true;
  // Admin (konsola) też tylko dla admina; domyślnie ukryte w app.html
  const adminLi = el('menuAdminLi');
  if (adminLi) adminLi.hidden = !jestemAdminem;
  // ustawienia rang (Użytkownicy → Rangi) też tylko dla admina
  const rangiLi = el('menuRangiLi');
  if (rangiLi) rangiLi.hidden = !jestemAdminem;
  return true;
}

// ===== podstrony =====

function pokazUz(id, bezWczytania) {
  UZ_ZAKLADKI.forEach((x) => { el(x).hidden = (x !== id); });
  if (bezWczytania) return Promise.resolve();
  const akcje = {
    uzProfil: () => wczytajUzytkownikow().then(rysujMojProfil),
    uzLista: () => wczytajUzytkownikow().then(rysujListeUzytkownikow),
    uzOsoba: () => wczytajUzytkownikow().then(() => rysujOsobe(uzOsobaId)),
    uzUdostepnione: wczytajUdostepnienia,
    uzWyglad: () => (typeof wczytajWyglad === 'function' ? wczytajWyglad() : null),
    uzRangi: () => (typeof raRysujAdmin === 'function' ? raRysujAdmin() : null),   // ustawienia rang (rangi.js)
  };
  return Promise.resolve(akcje[id]()).catch((e) => console.error('Użytkownicy:', e));
}

// statystyki + avatary/opisy + role wszystkich
async function wczytajUzytkownikow() {
  const [s, d, r] = await Promise.all([
    db.rpc('statystyki_uzytkownikow'),
    db.from('profile_dodatki').select('user_id, avatar, opis'),
    db.from('role_uzytkownikow').select('user_id, rola, zablokowany'),
  ]);
  const blad = [s, d, r].find((x) => x.error);
  if (blad) {
    uzBlad('Nie udało się wczytać użytkowników (' + blad.error.message + '). Czy uruchomiono uzytkownicy.sql?');
    return false;
  }
  uzBlad('');
  uzStaty = s.data || [];
  // archiwum (archiwum.js, sql/dodatki/archiwum.sql): liczby nie maleją, kolumny „w archiwum”; błąd = bez nich
  if (typeof arPolaczStatystyki === 'function') {
    const a = await db.rpc('statystyki_archiwum');
    if (!a.error) arPolaczStatystyki(uzStaty, a.data);
  }
  // rangi (rangi.js, sql/uzytkownicy/rangi.sql): czas w sekcjach, ustawienia admina, ukryte rangi
  if (typeof raWczytaj === 'function') await raWczytaj();
  uzDodatki = {};
  (d.data || []).forEach((x) => { uzDodatki[x.user_id] = x; });
  uzRole = {};
  (r.data || []).forEach((x) => { uzRole[x.user_id] = x; });
  return true;
}

// ===== wizytówka i kafelki statystyk =====

function zbudujWizytowke(u) {
  const w = uzEl('div', 'uzWizytowka');
  const dane = uzEl('div', 'uzDane');
  const naglowek = uzEl('div', 'uzNaglowek');
  naglowek.append(uzEl('h3', 'uzNazwa', u.nazwa));
  const rola = uzRolaOsoby(u.user_id);
  naglowek.append(uzEl('span', 'uzRola uzRola-' + rola, rola === 'admin' ? 'admin' : 'użytkownik'));
  if (uzZablokowany(u.user_id)) naglowek.append(uzEl('span', 'uzZablokowanyZnak', 'zablokowany'));
  if (u.user_id === mojeId) naglowek.append(uzEl('span', 'uzTy', 'to Ty'));
  if (typeof raZnaczki === 'function') naglowek.append(raZnaczki(u));   // rangi (rangi.js)
  dane.append(naglowek);

  const opis = (uzDodatki[u.user_id] || {}).opis;
  const p = uzEl('p', 'uzOpis');
  if (opis) tekstZLiniami(p, opis);
  else { p.textContent = 'Brak opisu.'; p.classList.add('pusty'); }
  dane.append(p, uzEl('p', 'uzDolaczyl', 'Dołączył(a): ' + uzData(u.dolaczyl)));

  w.append(uzAvatar(u), dane);
  return w;
}

// „, w archiwum N” przy liczbie (archiwum.js)
function uzWArchiwum(u, rodzaj) {
  const n = (u.archiwum || {})[rodzaj] || 0;
  return n ? ', w archiwum ' + n : '';
}

// kafelek „Archiwum”: ile teraz w archiwum (hasła tylko we własnym profilu, bo baza zwraca je tylko właścicielowi)
function uzWierszeArchiwum(u) {
  const a = u.archiwum || {};
  const nauka = (a.talia || 0) + (a.sciaga || 0) + (a.sesja || 0) + (a.przedmiot || 0);
  const wiersze = [['Teraz w archiwum', u.archiwumRazem || 0], ['Zadania', a.zadanie || 0], ['Notatki', a.notatka || 0],
    ['Linki', a.link || 0], ['Nauka', nauka], ['Wydarzenia', a.wydarzenie || 0]];
  if (a.haslo) wiersze.push(['Hasła', a.haslo]);
  wiersze.push(['Utworzono łącznie', u.utworzonoLacznie || 0]);
  return wiersze;
}

function zbudujKafelki(u) {
  const grupy = [
    ['Aktywność', [
      ['Dołączył(a)', uzData(u.dolaczyl)],
      ['Ostatnio', uzKiedy(u.ostatnio)],
      ['Dni aktywności', u.dni_aktywnosci]]],
    ['Zadania i notatki', [
      ['Zadania', u.zadania + ' (' + u.zadania_zrobione + ' zrobionych' + uzWArchiwum(u, 'zadanie') + ')'],
      ['Notatki', u.notatki],
      ['Komentarze', u.komentarze]]],
    ['Trening', [
      ['Treningi', u.treningi],
      ['Plany', u.plany],
      ['Serie', u.serie],
      ['Osiągi', u.osiagi],
      ['Ostatni trening', u.ostatni_trening ? uzData(u.ostatni_trening) : '–']]],
    ['Nauka i linki', [
      ['Nauka', (Math.round((u.minuty_nauki || 0) / 6) / 10).toLocaleString('pl-PL') + ' h'],
      ['Fiszki', u.fiszki],
      ['Powtórki', u.powtorki],
      ['Ściągi', u.sciagi],
      ['Linki', u.linki]]],
  ];
  if (u.archiwum) grupy.push(['Archiwum', uzWierszeArchiwum(u)]);
  const k = uzEl('div', 'uzKafelki');
  grupy.forEach(([tytul, wiersze]) => {
    const kafel = uzEl('section', 'uzKafel');
    kafel.append(uzEl('h4', 'uzKafelTytul', tytul));
    const dl = uzEl('dl', 'uzKafelDane');
    wiersze.forEach(([nazwa, wartosc]) => {
      const wiersz = uzEl('div', 'uzKafelWiersz');
      wiersz.append(uzEl('dt', null, nazwa), uzEl('dd', null, String(wartosc ?? 0)));
      dl.append(wiersz);
    });
    kafel.append(dl);
    k.append(kafel);
  });
  return k;
}

// ===== mój profil =====

function rysujMojProfil() {
  const ja = uzStaty.find((u) => u.user_id === mojeId);
  const kontener = el('uzMojProfil');
  kontener.replaceChildren();
  el('uzEdytujBtn').hidden = !ja;
  if (!ja) {
    kontener.append(uzEl('p', 'uzPusty', 'Nie znaleziono Twojego profilu.'));
    return;
  }
  kontener.append(zbudujWizytowke(ja), zbudujKafelki(ja));
  if (typeof czPanel === 'function') kontener.append(czPanel(mojeId));   // czas w sekcjach (czas.js)
  if (typeof raPanel === 'function') kontener.append(raPanel(ja, true));   // rangi z przełącznikami (rangi.js)
  if (typeof arPanelUstawien === 'function') kontener.append(arPanelUstawien());   // po ilu dniach archiwum znika (archiwum.js)
  if (typeof cyPrzelacznikProfilu === 'function') kontener.append(cyPrzelacznikProfilu());   // włączenie sekcji Cykl (cykl.js)
}

function edytujMojProfil() {
  const dod = uzDodatki[mojeId] || {};
  uzNowyAvatar = undefined;
  el('uzOpisPole').value = dod.opis || '';
  el('uzAvatarPlik').value = '';
  const img = el('uzAvatarPodglad');
  img.hidden = !dod.avatar;
  if (dod.avatar) img.src = dod.avatar;
  el('uzUsunAvatar').hidden = !dod.avatar;
  el('uzEdycjaProfilu').hidden = false;
  el('uzEdytujBtn').hidden = true;
  el('uzOpisPole').focus();
}

function anulujEdycjeProfilu() {
  el('uzEdycjaProfilu').hidden = true;
  el('uzEdytujBtn').hidden = false;
}

function usunMojAvatar() {
  uzNowyAvatar = null;
  el('uzAvatarPlik').value = '';
  el('uzAvatarPodglad').hidden = true;
  el('uzUsunAvatar').hidden = true;
}

async function zapiszMojProfil() {
  const dane = { opis: el('uzOpisPole').value.trim() || null, updated_at: new Date().toISOString() };
  if (uzNowyAvatar !== undefined) dane.avatar = uzNowyAvatar;

  // najpierw update; gdy nie ma jeszcze wiersza, insert (bez wysyłania user_id: domyślnie auth.uid())
  const { data, error } = await db.from('profile_dodatki').update(dane).eq('user_id', mojeId).select('user_id');
  if (error) { alert('Błąd: ' + error.message); return; }
  if (!data || data.length === 0) {
    const { error: e2 } = await db.from('profile_dodatki').insert(dane);
    if (e2) { alert('Błąd: ' + e2.message); return; }
  }
  anulujEdycjeProfilu();
  await wczytajUzytkownikow();
  rysujMojProfil();
}

// ===== lista użytkowników =====

function rysujListeUzytkownikow() {
  const lista = el('uzListaOsob');
  lista.replaceChildren();
  const slowa = uzNormalizuj(el('uzSzukaj').value).split(/\s+/).filter(Boolean);
  const widoczni = uzStaty.filter((u) => slowa.every((s) => uzNormalizuj(u.nazwa).includes(s)));
  el('uzListaInfo').textContent = slowa.length ? 'Znaleziono: ' + widoczni.length : 'Użytkowników: ' + uzStaty.length;
  if (widoczni.length === 0) {
    lista.append(uzEl('p', 'uzPusty', slowa.length ? 'Nikogo nie znaleziono.' : 'Brak użytkowników.'));
    return;
  }
  widoczni.forEach((u) => {
    const b = uzEl('button', 'btn uzOsobaWiersz');
    b.type = 'button';
    if (uzZablokowany(u.user_id)) b.classList.add('zablokowany');
    const nazwa = uzEl('span', 'uzOsobaNazwa', u.nazwa);
    const znaki = uzEl('span', 'uzOsobaZnaki');
    if (uzRolaOsoby(u.user_id) === 'admin') znaki.append(uzEl('span', 'uzRola uzRola-admin', 'admin'));
    if (uzZablokowany(u.user_id)) znaki.append(uzEl('span', 'uzZablokowanyZnak', 'zablokowany'));
    if (u.user_id === mojeId) znaki.append(uzEl('span', 'uzTy', 'to Ty'));
    if (typeof raZnaczki === 'function') znaki.append(raZnaczki(u, { max: 3 }));   // rangi (rangi.js)
    const skrot = uzEl('span', 'uzOsobaSkrot',
      'zadania ' + u.zadania + ' · treningi ' + u.treningi + ' · nauka ' +
      (Math.round((u.minuty_nauki || 0) / 6) / 10).toLocaleString('pl-PL') + ' h · ostatnio ' + uzKiedy(u.ostatnio) +
      (u.archiwumRazem ? ' · 🗄 ' + u.archiwumRazem : ''));
    const tekst = uzEl('span', 'uzOsobaTekst');
    tekst.append(nazwa, znaki, skrot);
    b.append(uzAvatar(u, 'uzAvatarMaly'), tekst);
    b.onclick = () => otworzOsobe(u.user_id);
    lista.append(b);
  });
}

function otworzOsobe(id) {
  if (id === mojeId) { pokazUz('uzProfil'); return; }
  uzOsobaId = id;
  pokazUz('uzOsoba', true);
  rysujOsobe(id);
}

// ===== profil innej osoby =====

function rysujOsobe(id) {
  const u = uzStaty.find((x) => x.user_id === id);
  const kontener = el('uzOsobaProfil');
  kontener.replaceChildren();
  el('uzOsobaAkcje').hidden = !u;
  if (!u) {
    kontener.append(uzEl('p', 'uzPusty', 'Ten profil nie istnieje (mógł zostać usunięty).'));
    return;
  }
  kontener.append(zbudujWizytowke(u), zbudujKafelki(u));
  if (typeof czPanel === 'function') kontener.append(czPanel(id));       // czas w sekcjach (czas.js)
  if (typeof raPanel === 'function') kontener.append(raPanel(u, false));   // rangi (rangi.js)

  // panel admina (nie na własnym profilu)
  const admin = el('uzAdmin');
  admin.hidden = !jestemAdminem;
  if (jestemAdminem) {
    el('uzRola').value = uzRolaOsoby(id);
    el('uzBlokuj').textContent = uzZablokowany(id) ? 'Odblokuj konto' : 'Zablokuj konto';
  }
  wczytajZadaniaDoZaproszenia();
  wczytajObiektyDoUdostepnienia();
  wczytajUdostepnieniaOsobie();
  if (typeof wygRysujMotywyOsoby === 'function') wygRysujMotywyOsoby(id);
}

// --- zaproszenie do zadania ---

async function wczytajZadaniaDoZaproszenia() {
  const select = el('uzZaprosZadanie');
  select.replaceChildren();
  const { data, error } = await db.from('tasks').select('id, title').eq('user_id', mojeId)
    .order('created_at', { ascending: false });
  if (error) { console.error('Zadania do zaproszenia:', error.message); return; }
  (data || []).forEach((z) => {
    const o = uzEl('option', null, z.title);
    o.value = z.id;
    select.append(o);
  });
  el('uzZaprosBtn').disabled = !data || data.length === 0;
  if (!data || data.length === 0) {
    const o = uzEl('option', null, 'Nie masz własnych zadań');
    o.value = '';
    select.append(o);
  }
}

async function zaprosDoZadania() {
  const taskId = el('uzZaprosZadanie').value;
  if (!taskId || !uzOsobaId) return;
  const { error } = await db.from('task_members').insert({ task_id: taskId, user_id: uzOsobaId });
  if (error) {
    alert(error.code === '23505' ? 'Ta osoba już jest w tym zadaniu.' : 'Błąd: ' + error.message);
    return;
  }
  alert('Zaproszono do zadania „' + el('uzZaprosZadanie').selectedOptions[0].textContent + '”.');
}

// --- udostępnianie tej osobie ---

async function wczytajObiektyDoUdostepnienia() {
  const typ = el('uzUdTyp').value;
  const t = UZ_TYPY[typ];
  const select = el('uzUdObiekt');
  select.replaceChildren();
  const { data, error } = await db.from(t.tabela).select(t.pola).eq('user_id', mojeId)
    .order(t.sort, { ascending: t.sort !== 'created_at' });
  if (error) { console.error('Udostępnianie:', error.message); return; }
  (data || []).forEach((o) => {
    const opt = uzEl('option', null, t.nazwa(o));
    opt.value = o.id;
    select.append(opt);
  });
  if (!data || data.length === 0) {
    const opt = uzEl('option', null, 'Nie masz nic tego typu');
    opt.value = '';
    select.append(opt);
  }
}

async function udostepnijOsobie() {
  const typ = el('uzUdTyp').value;
  const obiekt = el('uzUdObiekt').value;
  const prawo = el('uzUdPrawo').value;
  if (!obiekt || !uzOsobaId) return;
  const { error } = await db.from('udostepnienia').insert({ odbiorca: uzOsobaId, typ, obiekt_id: String(obiekt), prawo });
  if (error && error.code === '23505') {
    // już udostępnione: zmieniamy tylko prawo
    const { error: e2 } = await db.from('udostepnienia').update({ prawo })
      .eq('typ', typ).eq('obiekt_id', String(obiekt)).eq('odbiorca', uzOsobaId);
    if (e2) { alert('Błąd: ' + e2.message); return; }
  } else if (error) {
    alert('Błąd: ' + error.message);
    return;
  }
  wczytajUdostepnieniaOsobie();
}

async function wczytajUdostepnieniaOsobie() {
  const ul = el('uzUdTejOsobie');
  ul.replaceChildren();
  const { data, error } = await db.from('udostepnienia').select('*')
    .eq('wlasciciel', mojeId).eq('odbiorca', uzOsobaId).order('created_at');
  if (error) { console.error('Udostępnienia:', error.message); return; }
  const nazwy = await nazwyObiektow(data || []);
  if (!data || data.length === 0) ul.append(uzEl('li', 'uzPusty', 'Nic jeszcze nie udostępniasz tej osobie.'));
  (data || []).forEach((u) => ul.append(wierszMojegoUdostepnienia(u, nazwy, null)));
}

// nazwy obiektów z udostępnień: { 'typ:id': nazwa } (brak = usunięty)
async function nazwyObiektow(lista) {
  const wynik = {};
  const wgTypu = {};
  lista.forEach((u) => { (wgTypu[u.typ] = wgTypu[u.typ] || []).push(u.obiekt_id); });
  await Promise.all(Object.entries(wgTypu).map(async ([typ, ids]) => {
    const t = UZ_TYPY[typ];
    if (!t) return;
    const { data } = await db.from(t.tabela).select(t.pola).in('id', ids);
    (data || []).forEach((o) => { wynik[typ + ':' + o.id] = t.nazwa(o); });
  }));
  return wynik;
}

// wiersz "udostępniam": typ, nazwa, (komu), prawo do zmiany, Cofnij
function wierszMojegoUdostepnienia(u, nazwy, komu) {
  const li = uzEl('li', 'uzUdWiersz');
  const nazwa = nazwy[u.typ + ':' + u.obiekt_id];
  li.append(uzEl('span', 'uzUdTyp', (UZ_TYPY[u.typ] || {}).etykieta || u.typ));
  li.append(uzEl('span', 'uzUdNazwa' + (nazwa ? '' : ' usuniety'), nazwa || '(usunięte)'));
  if (komu) li.append(uzEl('span', 'uzUdKto', 'dla: ' + komu));
  const prawo = document.createElement('select');
  prawo.className = 'uzUdPrawoSelect';
  prawo.setAttribute('aria-label', 'Prawo dostępu');
  [['odczyt', 'Tylko odczyt'], ['edycja', 'Odczyt i edycja']].forEach(([v, t]) => {
    const o = uzEl('option', null, t);
    o.value = v;
    prawo.append(o);
  });
  prawo.value = u.prawo;
  prawo.onchange = async () => {
    const { error } = await db.from('udostepnienia').update({ prawo: prawo.value }).eq('id', u.id);
    if (error) alert('Błąd: ' + error.message);
  };
  li.append(prawo, uzBtn('Cofnij', async () => {
    const { error } = await db.from('udostepnienia').delete().eq('id', u.id);
    if (error) { alert('Błąd: ' + error.message); return; }
    li.remove();
  }, 'btn-usun'));
  return li;
}

// --- panel admina ---

async function zapiszRoleOsoby(zmiany) {
  const obecne = uzRole[uzOsobaId] || { rola: 'uzytkownik', zablokowany: false };
  const dane = { user_id: uzOsobaId, rola: obecne.rola, zablokowany: obecne.zablokowany, ...zmiany, updated_at: new Date().toISOString() };
  const { error } = await db.from('role_uzytkownikow').upsert(dane, { onConflict: 'user_id' });
  if (error) { alert('Błąd: ' + error.message); return false; }
  uzRole[uzOsobaId] = dane;
  rysujOsobe(uzOsobaId);
  return true;
}

function zapiszRole() {
  return zapiszRoleOsoby({ rola: el('uzRola').value });
}

function przelaczBlokade() {
  const blok = !uzZablokowany(uzOsobaId);
  const u = uzStaty.find((x) => x.user_id === uzOsobaId);
  if (blok && !confirm('Zablokować konto „' + (u ? u.nazwa : '') + '”? Ta osoba straci dostęp do danych, dopóki jej nie odblokujesz.')) return;
  return zapiszRoleOsoby({ zablokowany: blok });
}

async function usunProfilUzytkownika() {
  const u = uzStaty.find((x) => x.user_id === uzOsobaId);
  if (!u) return;
  if (!confirm('Usunąć profil „' + u.nazwa + '”? Zniknie z listy, z zadań i udostępnień, a konto zostanie zablokowane. ' +
    'Samo konto logowania usuniesz w Supabase -> Authentication -> Users.')) return;
  const { error } = await db.rpc('usun_profil', { p_user: uzOsobaId });
  if (error) { alert('Błąd: ' + error.message); return; }
  uzOsobaId = null;
  pokazUz('uzLista');
}

// ===== udostępnione (mi i przeze mnie) =====

async function wczytajUdostepnienia() {
  const { data, error } = await db.from('udostepnienia').select('*').order('created_at', { ascending: false });
  if (error) { uzBlad('Nie udało się wczytać udostępnień (' + error.message + '). Czy uruchomiono uzytkownicy.sql?'); return; }
  uzBlad('');
  const mi = (data || []).filter((u) => u.odbiorca === mojeId);
  const ja = (data || []).filter((u) => u.wlasciciel === mojeId);
  const [nazwy, ludzie] = await Promise.all([
    nazwyObiektow(data || []),
    nazwyUzytkownikow((data || []).flatMap((u) => [u.wlasciciel, u.odbiorca])),
  ]);

  const ulMi = el('uzMi');
  ulMi.replaceChildren();
  if (mi.length === 0) ulMi.append(uzEl('li', 'uzPusty', 'Nikt Ci jeszcze niczego nie udostępnił.'));
  mi.forEach((u) => {
    const li = uzEl('li', 'uzUdWiersz');
    const nazwa = nazwy[u.typ + ':' + u.obiekt_id];
    li.append(
      uzEl('span', 'uzUdTyp', (UZ_TYPY[u.typ] || {}).etykieta || u.typ),
      uzEl('span', 'uzUdNazwa' + (nazwa ? '' : ' usuniety'), nazwa || '(usunięte przez właściciela)'),
      uzEl('span', 'uzUdKto', 'od: ' + (ludzie[u.wlasciciel] || '?')),
      uzEl('span', 'uzUdPrawo', u.prawo === 'edycja' ? 'odczyt i edycja' : 'tylko odczyt'));
    if (nazwa) li.append(uzBtn('Otwórz', () => otworzUdostepnione(u, ludzie[u.wlasciciel])));
    li.append(uzBtn('Usuń z listy', async () => {
      const { error: e } = await db.from('udostepnienia').delete().eq('id', u.id);
      if (e) { alert('Błąd: ' + e.message); return; }
      li.remove();
    }, 'btn-usun'));
    ulMi.append(li);
  });

  const ulJa = el('uzJa');
  ulJa.replaceChildren();
  if (ja.length === 0) ulJa.append(uzEl('li', 'uzPusty', 'Niczego nie udostępniasz. Udostępnisz z profilu osoby (Wszyscy użytkownicy → osoba).'));
  ja.forEach((u) => ulJa.append(wierszMojegoUdostepnienia(u, nazwy, ludzie[u.odbiorca] || '?')));
}

// ===== okienko z udostępnioną rzeczą =====

async function otworzUdostepnione(u, odKogo) {
  const t = UZ_TYPY[u.typ];
  const { data: obiekt, error } = await db.from(t.tabela).select(t.pola).eq('id', u.obiekt_id).maybeSingle();
  if (error || !obiekt) { alert(error ? 'Błąd: ' + error.message : 'Ta rzecz została usunięta.'); return; }
  let dzieci = [];
  if (u.typ === 'talia') {
    const r = await db.from('fiszki').select('id, przod, tyl').eq('talia_id', obiekt.id).order('id');
    if (r.error) { alert('Błąd: ' + r.error.message); return; }
    dzieci = r.data || [];
  }
  if (u.typ === 'plan') {
    const r = await db.from('plan_cwiczenia').select('id, nazwa, serie').eq('plan_id', obiekt.id).order('id');
    if (r.error) { alert('Błąd: ' + r.error.message); return; }
    dzieci = r.data || [];
  }
  uzOtwarte = { u, obiekt, dzieci, odKogo };
  rysujPodgladUd();
  const okno = el('uzOkno');
  if (!okno.open) okno.showModal();
}

function zamknijOknoUd() {
  el('uzOkno').close();
}

function rysujPodgladUd() {
  const { u, obiekt, dzieci, odKogo } = uzOtwarte;
  const t = UZ_TYPY[u.typ];
  el('uzOknoTytul').textContent = t.nazwa(obiekt);
  el('uzOknoMeta').textContent = t.etykieta + ' · od: ' + (odKogo || '?') + ' · ' +
    (u.prawo === 'edycja' ? 'możesz edytować' : 'tylko odczyt');
  const tresc = el('uzOknoTresc');
  tresc.replaceChildren();

  if (u.typ === 'link') {
    const a = uzEl('a', 'uzUdLink', obiekt.url);
    if (/^https?:\/\//i.test(obiekt.url)) { a.href = obiekt.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    tresc.append(a);
    if (Array.isArray(obiekt.kategorie) && obiekt.kategorie.length) tresc.append(uzEl('p', 'uzUdKategorie', '#' + obiekt.kategorie.join(' #')));
    if (obiekt.opis) { const p = uzEl('p', 'uzUdOpis'); tekstZLiniami(p, obiekt.opis); tresc.append(p); }
  } else if (u.typ === 'notatka') {
    const d = uzEl('div', 'uzUdNotatka');
    zalRenderuj(d, obiekt.content || '');   // z plikami i zdjęciami
    tresc.append(d);
  } else if (u.typ === 'sciaga') {
    const d = uzEl('div', 'uzUdSciaga');
    if (typeof renderujSciage === 'function') renderujSciage(obiekt.tresc || '', d);
    else tekstZLiniami(d, obiekt.tresc || '');
    tresc.append(d);
  } else if (u.typ === 'talia') {
    const ul = uzEl('ul', 'uzUdFiszki');
    dzieci.forEach((f) => {
      const li = uzEl('li', 'uzUdFiszka');
      li.append(uzEl('span', 'uzUdPrzod', f.przod), uzEl('span', 'uzUdSep', ' — '), uzEl('span', 'uzUdTyl', f.tyl));
      ul.append(li);
    });
    if (dzieci.length === 0) ul.append(uzEl('li', 'uzPusty', 'Talia jest pusta.'));
    tresc.append(ul);
  } else if (u.typ === 'plan') {
    const ol = uzEl('ol', 'uzUdCwiczenia');
    dzieci.forEach((c) => ol.append(uzEl('li', 'uzUdCwiczenie', c.nazwa + ' × ' + c.serie + ' serii')));
    if (dzieci.length === 0) ol.append(uzEl('li', 'uzPusty', 'Plan nie ma ćwiczeń.'));
    tresc.append(ol);
  }

  const przyciski = el('uzOknoPrzyciski');
  przyciski.replaceChildren();
  if (u.prawo === 'edycja') przyciski.append(uzBtn('Edytuj', rysujEdycjeUd));
  przyciski.append(uzBtn('Kopiuj do moich', kopiujUdostepnione));
}

// pole formularza z etykietą
function uzPoleUd(etykieta, wartosc, wielolinijkowe) {
  const p = uzEl('p', 'uzUdPole');
  const pole = document.createElement(wielolinijkowe ? 'textarea' : 'input');
  if (!wielolinijkowe) pole.type = 'text';
  pole.value = wartosc ?? '';
  pole.setAttribute('aria-label', etykieta);
  pole.placeholder = etykieta;
  p.append(pole);
  return { p, pole };
}

function rysujEdycjeUd() {
  const { u, obiekt, dzieci } = uzOtwarte;
  const tresc = el('uzOknoTresc');
  tresc.replaceChildren();
  const pola = {};
  const dodaj = (klucz, etykieta, wartosc, wiele) => {
    const x = uzPoleUd(etykieta, wartosc, wiele);
    pola[klucz] = x.pole;
    tresc.append(x.p);
  };
  const polaDzieci = [];

  if (u.typ === 'link') {
    dodaj('nazwa', 'Nazwa (opcjonalnie)', obiekt.nazwa);
    dodaj('url', 'Adres', obiekt.url);
    dodaj('opis', 'Opis', obiekt.opis, true);
  } else if (u.typ === 'notatka') {
    dodaj('title', 'Tytuł', obiekt.title);
    dodaj('content', 'Treść', obiekt.content, true);
  } else if (u.typ === 'sciaga') {
    dodaj('tytul', 'Tytuł', obiekt.tytul);
    dodaj('tresc', 'Treść ściągi', obiekt.tresc, true);
  } else if (u.typ === 'talia' || u.typ === 'plan') {
    dodaj('nazwa', u.typ === 'talia' ? 'Nazwa talii' : 'Nazwa planu', obiekt.nazwa);
    dzieci.forEach((d) => {
      const wiersz = uzEl('p', 'uzUdDziecko');
      const a = document.createElement('input');
      const b = document.createElement('input');
      if (u.typ === 'talia') {
        a.type = 'text'; a.value = d.przod; a.setAttribute('aria-label', 'Przód');
        b.type = 'text'; b.value = d.tyl; b.setAttribute('aria-label', 'Tył');
      } else {
        a.type = 'text'; a.value = d.nazwa; a.setAttribute('aria-label', 'Ćwiczenie');
        b.type = 'number'; b.min = '1'; b.value = d.serie; b.setAttribute('aria-label', 'Serie');
      }
      wiersz.append(a, b);
      tresc.append(wiersz);
      polaDzieci.push({ d, a, b });
    });
  }

  const przyciski = el('uzOknoPrzyciski');
  przyciski.replaceChildren(
    uzBtn('Zapisz', () => zapiszEdycjeUd(pola, polaDzieci)),
    uzBtn('Anuluj', rysujPodgladUd));
  const pierwsze = tresc.querySelector('input, textarea');
  if (pierwsze) pierwsze.focus();
}

async function zapiszEdycjeUd(pola, polaDzieci) {
  const { u, obiekt } = uzOtwarte;
  const t = UZ_TYPY[u.typ];
  const zmiany = {};
  Object.entries(pola).forEach(([k, pole]) => { zmiany[k] = pole.value.trim(); });

  if (u.typ === 'link') {
    let url = zmiany.url;
    if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)) { alert('Podaj poprawny adres http(s).'); return; }
    zmiany.url = url;
    zmiany.nazwa = zmiany.nazwa || null;
    zmiany.opis = zmiany.opis || null;
  }
  if (u.typ === 'notatka' && !zmiany.title) { alert('Podaj tytuł.'); return; }
  if (u.typ === 'sciaga') {
    if (!zmiany.tytul) { alert('Podaj tytuł.'); return; }
    zmiany.tresc = pola.tresc.value;          // treść ściągi bez obcinania spacji
    zmiany.updated_at = new Date().toISOString();
  }
  if (u.typ === 'notatka') zmiany.content = pola.content.value;
  if ((u.typ === 'talia' || u.typ === 'plan') && !zmiany.nazwa) { alert('Podaj nazwę.'); return; }

  const { error } = await db.from(t.tabela).update(zmiany).eq('id', obiekt.id);
  if (error) { alert('Błąd: ' + error.message); return; }

  // fiszki / ćwiczenia: zapisujemy tylko zmienione
  for (const { d, a, b } of polaDzieci) {
    let dane = null;
    if (u.typ === 'talia' && (a.value.trim() !== d.przod || b.value.trim() !== d.tyl)) {
      if (!a.value.trim() || !b.value.trim()) { alert('Fiszka musi mieć przód i tył.'); return; }
      dane = { przod: a.value.trim(), tyl: b.value.trim() };
    }
    if (u.typ === 'plan' && (a.value.trim() !== d.nazwa || Number(b.value) !== d.serie)) {
      if (!a.value.trim() || !(Number(b.value) >= 1)) { alert('Ćwiczenie musi mieć nazwę i co najmniej 1 serię.'); return; }
      dane = { nazwa: a.value.trim(), serie: Math.round(Number(b.value)) };
    }
    if (dane) {
      const { error: e } = await db.from(u.typ === 'talia' ? 'fiszki' : 'plan_cwiczenia').update(dane).eq('id', d.id);
      if (e) { alert('Błąd: ' + e.message); return; }
    }
  }
  await otworzUdostepnione(u, uzOtwarte.odKogo);
  wczytajUdostepnienia();
}

// kopia udostępnionej rzeczy jako moja własna
async function kopiujUdostepnione() {
  const { u, obiekt, dzieci } = uzOtwarte;
  const t = UZ_TYPY[u.typ];
  let blad = null;
  if (u.typ === 'link') {
    ({ error: blad } = await db.from('linki').insert({ nazwa: obiekt.nazwa, url: obiekt.url, opis: obiekt.opis, kategorie: obiekt.kategorie || [] }));
  } else if (u.typ === 'notatka') {
    ({ error: blad } = await db.from('notes').insert({ title: obiekt.title, content: obiekt.content }));
  } else if (u.typ === 'sciaga') {
    ({ error: blad } = await db.from('sciagi').insert({ tytul: obiekt.tytul, tresc: obiekt.tresc, updated_at: new Date().toISOString() }));
  } else if (u.typ === 'talia') {
    const { data, error } = await db.from('talie').insert({ nazwa: obiekt.nazwa }).select().single();
    blad = error;
    if (!blad && dzieci.length) {
      ({ error: blad } = await db.from('fiszki').insert(dzieci.map((f) => ({ talia_id: data.id, przod: f.przod, tyl: f.tyl, nastepna: uzDzis() }))));
    }
  } else if (u.typ === 'plan') {
    const { data, error } = await db.from('plany').insert({ nazwa: obiekt.nazwa }).select().single();
    blad = error;
    if (!blad && dzieci.length) {
      ({ error: blad } = await db.from('plan_cwiczenia').insert(dzieci.map((c) => ({ plan_id: data.id, nazwa: c.nazwa, serie: c.serie }))));
    }
  }
  if (blad) { alert('Błąd: ' + blad.message); return; }

  // odśwież moduł, do którego trafiła kopia
  const odswiez = { link: 'wczytajLinki', notatka: 'wczytajNotatki', sciaga: 'wczytajSciagi', talia: 'wczytajTalie', plan: 'wczytajPlany' }[u.typ];
  if (typeof window[odswiez] === 'function') Promise.resolve(window[odswiez]()).catch(() => {});
  alert('Skopiowano do Twoich: ' + t.etykieta.toLowerCase() + ' „' + t.nazwa(obiekt) + '”.');
}

// ===== podpięcie zdarzeń =====
(function () {
  if (!el('uzytkownicy')) { console.error('Brak #uzytkownicy w app.html'); return; }

  el('uzSzukaj').addEventListener('input', rysujListeUzytkownikow);
  el('uzSzukaj').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = ''; rysujListeUzytkownikow(); }
  });
  el('uzUdTyp').addEventListener('change', wczytajObiektyDoUdostepnienia);

  el('uzAvatarPlik').addEventListener('change', async (e) => {
    const plik = e.target.files && e.target.files[0];
    if (!plik) return;
    try {
      uzNowyAvatar = await uzPrzeskalujAvatar(plik);
      el('uzAvatarPodglad').src = uzNowyAvatar;
      el('uzAvatarPodglad').hidden = false;
      el('uzUsunAvatar').hidden = false;
    } catch (err) {
      alert(err.message);
      e.target.value = '';
    }
  });

  const okno = el('uzOkno');
  okno.addEventListener('click', (e) => { if (e.target === okno) zamknijOknoUd(); });
  okno.addEventListener('close', () => { if (!okno.open) uzOtwarte = null; });
})();
