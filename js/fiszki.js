// ===== NAUKA: talie, fiszki, powtórka (algorytm SM-2) i quiz =====
// Powtórki rozłożone w czasie: po każdej odpowiedzi oceniasz się (1 Nie wiem, 2 Trudne, 3 Dobrze, 4 Łatwe),
// a nastepnaPowtorka() wylicza, za ile dni pokazać kartę znowu. Każda odpowiedź trafia do tabeli powtorki
// (statystyki). Pomocniki n...() są w nauka.js.

let talieLista = [];    // talie użytkownika
let fiszkiTalii = {};   // { idTalii: [fiszki] }
let talieStan = {};     // { idTalii: { otwarty, edycja } }, pamiętane przy odświeżaniu listy

const OCENY = { 1: 'Nie wiem', 2: 'Trudne', 3: 'Dobrze', 4: 'Łatwe' };

// ===================== DANE =====================

async function wczytajDaneFiszek() {
  const [t, f] = await Promise.all([
    db.from('talie').select('*').eq('user_id', mojeId).order('nazwa'),   // tylko moje (udostępnione są w Użytkownicy)
    nPobierzWszystko(() => db.from('fiszki').select('*').eq('user_id', mojeId).order('id'))
  ]);
  const blad = t.error || f.error;
  if (blad) { alert('Błąd: ' + blad.message); return false; }
  talieLista = t.data;
  fiszkiTalii = {};
  talieLista.forEach((x) => { fiszkiTalii[x.id] = []; });
  f.data.forEach((x) => { (fiszkiTalii[x.talia_id] = fiszkiTalii[x.talia_id] || []).push(x); });
  return true;
}

function wszystkieFiszki() {
  return Object.values(fiszkiTalii).flat();
}

// opanowana = przerwa co najmniej 3 tygodnie; nowa = jeszcze bez udanej powtórki
function statusFiszki(f) {
  if (f.interwal >= 21) return 'opanowana';
  if (f.powtorzen > 0 || f.interwal > 0) return 'wNauce';
  return 'nowa';
}

function czyDoPowtorki(f) {
  return f.nastepna <= nDzis();   // daty RRRR-MM-DD porównują się jak tekst
}

function nazwaInterwalu(dni) {
  return dni <= 0 ? 'dziś' : nOdmiana(dni, ['dzień', 'dni', 'dni']);
}

// algorytm SM-2 (uproszczony jak w Anki): zwraca nowe wartości do zapisania w fiszce
function nastepnaPowtorka(f, ocena) {
  let latwosc = Number(f.latwosc) || 2.5;
  let interwal = f.interwal || 0;
  let powtorzen = f.powtorzen || 0;

  if (ocena === 1) {                       // nie wiem: od nowa, karta wraca jeszcze dziś
    latwosc = Math.max(1.3, latwosc - 0.2);
    interwal = 0;
    powtorzen = 0;
  } else {
    if (ocena === 2) latwosc = Math.max(1.3, latwosc - 0.15);
    if (ocena === 4) latwosc += 0.15;
    if (powtorzen === 0) interwal = { 2: 1, 3: 1, 4: 3 }[ocena];
    else if (powtorzen === 1) interwal = { 2: 3, 3: 4, 4: 7 }[ocena];
    else interwal = Math.round(interwal * (ocena === 2 ? 1.2 : ocena === 3 ? latwosc : latwosc * 1.3));
    interwal = Math.max(1, Math.min(interwal, 365));
    powtorzen++;
  }
  return {
    latwosc: Math.round(latwosc * 100) / 100,
    interwal,
    powtorzen,
    nastepna: nDodajDni(nDzis(), interwal)
  };
}

// ===================== TALIE =====================

async function wczytajTalie() {
  if (!(await wczytajDaneFiszek())) return;
  Object.keys(talieStan).forEach((id) => {
    if (!talieLista.some((t) => String(t.id) === id)) delete talieStan[id];
  });
  const box = el('listaTalii');
  box.replaceChildren();
  if (talieLista.length === 0) {
    box.textContent = 'Nie masz jeszcze talii. Utwórz pierwszą powyżej.';
    return;
  }
  talieLista.forEach((t) => box.append(zbudujTalie(t)));
}

function zbudujTalie(t) {
  const stan = talieStan[t.id] || (talieStan[t.id] = { otwarty: false, edycja: false });
  const fiszki = fiszkiTalii[t.id] || [];
  const ile = { opanowana: 0, wNauce: 0, nowa: 0 };
  fiszki.forEach((f) => { ile[statusFiszki(f)]++; });
  const doPowtorki = fiszki.filter(czyDoPowtorki).length;

  const div = nEl('div', 'talia');
  div.id = 'talia-' + t.id;

  // ---- zwinięty wiersz ----
  const wiersz = nEl('div', 'taliaWiersz');
  const strzalka = nEl('span', 'taliaStrzalka');
  const stanEl = nEl('span', 'taliaStan');
  stanEl.append(
    nEl('span', 'stanOpanowane', 'opanowane ' + ile.opanowana), ' · ',
    nEl('span', 'stanWNauce', 'w nauce ' + ile.wNauce), ' · ',
    nEl('span', 'stanNowe', 'nowe ' + ile.nowa)
  );
  const akcje = nEl('span', 'taliaAkcje');
  akcje.append(
    nBtn('Powtórka', () => powtorkaTalii(t.id)),
    nBtn(stan.edycja ? 'Gotowe' : 'Edytuj', () => {
      stan.edycja = !stan.edycja;
      if (stan.edycja) stan.otwarty = true;
      wczytajTalie();
    })
  );
  wiersz.append(
    strzalka,
    nEl('b', 'taliaNazwa', t.nazwa),
    nEl('span', 'taliaPrzedmiot', nazwaPrzedmiotu(t.przedmiot_id)),
    nEl('span', 'taliaLicznik', nOdmiana(fiszki.length, ['fiszka', 'fiszki', 'fiszek']) + ' · do powtórki: ' + doPowtorki),
    stanEl,
    akcje
  );

  // ---- rozwinięta część: odczyt albo edycja ----
  const szczegoly = nEl('div', 'taliaSzczegoly');
  szczegoly.append(...(stan.edycja ? edycjaTalii(t, fiszki) : odczytTalii(fiszki)));

  nWierszKlik(wiersz, () => {
    stan.otwarty = !stan.otwarty;
    nUstawOtwarcie(wiersz, szczegoly, strzalka, stan.otwarty);
  });
  nUstawOtwarcie(wiersz, szczegoly, strzalka, stan.otwarty);

  div.append(wiersz, szczegoly);
  return div;
}

function odczytTalii(fiszki) {
  if (fiszki.length === 0) {
    return [nEl('p', 'taliaPusta', 'Ta talia nie ma jeszcze fiszek. Kliknij Edytuj, żeby je dodać.')];
  }
  return fiszki.map((f) => {
    const w = nEl('div', 'fiszkaWiersz');
    w.append(
      nEl('span', 'fiszkaPrzod', f.przod),
      nEl('span', 'fiszkaTyl', f.tyl),
      nEl('span', 'fiszkaTermin', czyDoPowtorki(f) ? 'do powtórki' : nZaIle(f.nastepna))
    );
    return w;
  });
}

function edycjaTalii(t, fiszki) {
  // nazwa, przedmiot, usuwanie, eksport
  const gora = nEl('p', 'taliaEdycja');
  const nazwa = nPole('text', 'taliaNazwaInput', 'Nazwa talii', t.nazwa);
  const przedmiot = selectPrzedmiotu(t.przedmiot_id);
  const zapisz = nBtn('Zapisz', async () => {
    const n = nazwa.value.trim();
    if (!n) return alert('Nazwa talii nie może być pusta');
    const { error } = await db.from('talie').update({ nazwa: n, przedmiot_id: wartoscPrzedmiotu(przedmiot) }).eq('id', t.id);
    if (error) return alert('Błąd: ' + error.message);
    wczytajTalie();
  });
  gora.append(nazwa, ' ', przedmiot, ' ', zapisz, ' ',
    nBtn('Eksport CSV', () => eksportujTalie(t)), ' ',
    nBtn('Usuń talię', () => usunTalie(t.id), 'btn-usun'));

  // istniejące fiszki
  const ul = nEl('ul', 'fiszkiEdycja');
  fiszki.forEach((f) => ul.append(zbudujFiszkeEdycja(f)));

  // nowa fiszka: Enter w "przód" przechodzi do "tył", Enter w "tył" dodaje
  const nowa = nEl('p', 'nowaFiszka');
  const przod = nPole('text', 'nPrzod', 'Przód (pytanie)');
  przod.id = 'nowaPrzod-' + t.id;
  const tyl = nPole('text', 'nTyl', 'Tył (odpowiedź)');
  const dodaj = () => dodajFiszke(t.id, przod, tyl);
  przod.addEventListener('keydown', (e) => { if (e.key === 'Enter') tyl.focus(); });
  tyl.addEventListener('keydown', (e) => { if (e.key === 'Enter') dodaj(); });
  nowa.append(przod, ' ', tyl, ' ', nBtn('Dodaj fiszkę', dodaj));

  // import wielu fiszek
  const imp = nEl('details', 'importFiszek');
  const tekst = nEl('textarea', 'importTekst');
  tekst.rows = 6;
  tekst.placeholder = 'dog ; pies\ncat ; kot';
  imp.append(
    nEl('summary', null, 'Import wielu fiszek'),
    nEl('p', 'importPomoc', 'Jedna fiszka w linii: przód ; tył. Działa też tabulator (wklejka z Excela), „przód :: tył” i plik CSV z eksportu.'),
    tekst,
    nEl('br'),
    nBtn('Importuj', () => importujFiszki(t.id, tekst))
  );

  return [gora, ul, nowa, imp];
}

function zbudujFiszkeEdycja(f) {
  const li = nEl('li', 'fiszkaEdycja');
  const przod = nPole('text', 'fPrzod', 'Przód', f.przod);
  const tyl = nPole('text', 'fTyl', 'Tył', f.tyl);
  const zapisz = nBtn('Zapisz', async () => {
    const p = przod.value.trim();
    const t = tyl.value.trim();
    if (!p || !t) return alert('Uzupełnij przód i tył fiszki');
    const { error } = await db.from('fiszki').update({ przod: p, tyl: t }).eq('id', f.id);
    if (error) return alert('Błąd: ' + error.message);
    f.przod = p;
    f.tyl = t;
    nMignij(zapisz);
  });
  li.append(przod, ' ', tyl, ' ', zapisz, ' ', przyciskUsun('fiszki', f.id, wczytajTalie));
  return li;
}

async function dodajTalie() {
  const nazwa = el('taliaNazwa').value.trim();
  if (!nazwa) return alert('Podaj nazwę talii');
  const { data, error } = await db.from('talie')
    .insert({ nazwa, przedmiot_id: wartoscPrzedmiotu(el('taliaPrzedmiot')) }).select().single();
  if (error) return alert('Błąd: ' + error.message);
  el('taliaNazwa').value = '';
  talieStan[data.id] = { otwarty: true, edycja: true };   // od razu w edycji, żeby dodać fiszki
  await wczytajTalie();
  const pole = el('nowaPrzod-' + data.id);
  if (pole) pole.focus();
}

// Usuń = przeniesienie do archiwum razem z fiszkami (archiwum.js); fiszki talii w archiwum nie trafiają do powtórki
async function usunTalie(id) {
  await arPrzenies('talia', id, async () => { delete talieStan[id]; await wczytajTalie(); });
}

async function dodajFiszke(talia_id, przodIn, tylIn) {
  const przod = przodIn.value.trim();
  const tyl = tylIn.value.trim();
  if (!przod || !tyl) return alert('Uzupełnij przód i tył fiszki');
  const { error } = await db.from('fiszki').insert({ talia_id, przod, tyl, nastepna: nDzis() });
  if (error) return alert('Błąd: ' + error.message);
  await wczytajTalie();
  const pole = el('nowaPrzod-' + talia_id);   // lista się przebudowała, więc szukamy pola od nowa
  if (pole) pole.focus();
}

// dzieli linię importu na [przód, tył]; null = linia niepoprawna
function podzielLinieFiszki(linia) {
  if (linia.includes('\t')) {
    const i = linia.indexOf('\t');
    return [linia.slice(0, i), linia.slice(i + 1)];
  }
  if (linia.includes('::')) {
    const i = linia.indexOf('::');
    return [linia.slice(0, i), linia.slice(i + 2)];
  }
  // ";" z obsługą pól w cudzysłowach (jak w CSV z eksportu); dzielimy tylko na pierwszym średniku
  const pola = [];
  let biezace = '';
  let wCudzyslowie = false;
  for (let i = 0; i < linia.length; i++) {
    const z = linia[i];
    if (wCudzyslowie) {
      if (z === '"' && linia[i + 1] === '"') { biezace += '"'; i++; }
      else if (z === '"') wCudzyslowie = false;
      else biezace += z;
    } else if (z === '"' && biezace.trim() === '') {
      wCudzyslowie = true;
      biezace = '';
    } else if (z === ';' && pola.length === 0) {
      pola.push(biezace);
      biezace = '';
    } else {
      biezace += z;
    }
  }
  pola.push(biezace);
  return pola.length === 2 ? pola : null;
}

async function importujFiszki(talia_id, poleTekstu) {
  const istniejace = new Set((fiszkiTalii[talia_id] || []).map((f) => nNormalizuj(f.przod)));
  const rekordy = [];
  let pominiete = 0;
  poleTekstu.value.split(/\r?\n/).forEach((linia) => {
    if (!linia.trim()) return;
    const pary = podzielLinieFiszki(linia);
    const przod = pary ? pary[0].trim() : '';
    const tyl = pary ? pary[1].trim() : '';
    const klucz = nNormalizuj(przod);
    if (klucz === 'przod' && nNormalizuj(tyl) === 'tyl') return;   // nagłówek CSV
    if (!przod || !tyl || istniejace.has(klucz)) { pominiete++; return; }
    istniejace.add(klucz);
    rekordy.push({ talia_id, przod, tyl, nastepna: nDzis() });
  });
  if (rekordy.length === 0) return alert('Nie znaleziono nowych fiszek do dodania (pominięto: ' + pominiete + ').');

  for (let i = 0; i < rekordy.length; i += 500) {
    const { error } = await db.from('fiszki').insert(rekordy.slice(i, i + 500));
    if (error) return alert('Błąd: ' + error.message + ' (dodano ' + i + ' fiszek)');
  }
  alert('Dodano: ' + nOdmiana(rekordy.length, ['fiszkę', 'fiszki', 'fiszek']) +
    (pominiete ? '. Pominięto ' + pominiete + ' (duplikaty albo zły format).' : '.'));
  poleTekstu.value = '';
  wczytajTalie();
}

function eksportujTalie(t) {
  const pole = (s) => '"' + String(s).replace(/"/g, '""') + '"';
  const linie = ['przod;tyl', ...(fiszkiTalii[t.id] || []).map((f) => pole(f.przod) + ';' + pole(f.tyl))];
  // ﻿: Excel rozpozna polskie znaki
  nPobierzPlik(t.nazwa + '.csv', '﻿' + linie.join('\r\n'), 'text/csv;charset=utf-8');
}

// przycisk "Powtórka" przy talii
async function powtorkaTalii(id) {
  pokaz('nauka');
  await pokazNa('naPowtorka');
  if (!el('powSesja').hidden) return;   // trwa inna powtórka
  el('powTalia').value = String(id);
  odswiezInfoPowtorki();
}

// ===================== POWTÓRKA =====================
let powKolejka = [];        // karty czekające w tej powtórce
let powKarta = null;        // bieżąca karta
let powTrybKarty = 'odwracanie';
let powOdkryta = false;
let powDodatkowa = false;   // powtórka dodatkowa nie zmienia terminów kart
let powPula = [];           // karty, z których losujemy błędne odpowiedzi w quizie
let powWynik = { dobrze: 0, zle: 0 };

async function przygotujPowtorke() {
  if (!el('powSesja').hidden) return;   // trwa powtórka: nic nie przebudowujemy
  if (!(await wczytajDaneFiszek())) return;
  const sel = el('powTalia');
  const stara = sel.value;
  const ileDo = (lista) => lista.filter(czyDoPowtorki).length;
  sel.replaceChildren(
    new Option('Wszystkie talie (' + ileDo(wszystkieFiszki()) + ')', ''),
    ...talieLista.map((t) => new Option(t.nazwa + ' (' + ileDo(fiszkiTalii[t.id] || []) + ')', String(t.id)))
  );
  sel.value = stara;
  if (sel.value !== stara) sel.value = '';
  odswiezInfoPowtorki();
}

function kartyWybranejTalii() {
  const id = el('powTalia').value;
  return id ? (fiszkiTalii[id] || []) : wszystkieFiszki();
}

function odswiezInfoPowtorki() {
  const karty = kartyWybranejTalii();
  const doPowtorki = karty.filter(czyDoPowtorki).length;
  let info;
  if (karty.length === 0) info = 'Brak fiszek. Dodaj je w zakładce Talie i fiszki.';
  else if (doPowtorki) info = 'Do powtórki dziś: ' + nOdmiana(doPowtorki, ['fiszka', 'fiszki', 'fiszek']) + '.';
  else info = 'Na dziś wszystko powtórzone ✓. Możesz zrobić powtórkę dodatkową (nie zmienia terminów).';
  el('powInfo').textContent = info;
  el('powZacznij').disabled = doPowtorki === 0;
  el('powWszystkie').disabled = karty.length === 0;
}

function zacznijPowtorke(dodatkowa) {
  const karty = kartyWybranejTalii();
  powKolejka = nTasuj((dodatkowa ? karty : karty.filter(czyDoPowtorki)).slice());
  if (powKolejka.length === 0) return;
  powPula = karty.length >= 4 ? karty : wszystkieFiszki();
  powDodatkowa = !!dodatkowa;
  powWynik = { dobrze: 0, zle: 0 };
  el('powStart').hidden = true;
  el('powKoniec').hidden = true;
  el('powSesja').hidden = false;
  pokazKarte();
}

function pokazKarte() {
  powKarta = powKolejka.shift();
  if (!powKarta) return zakonczPowtorke();
  powOdkryta = false;

  tekstZLiniami(el('powPrzod'), powKarta.przod);
  tekstZLiniami(el('powTyl'), powKarta.tyl);
  el('powTyl').hidden = true;
  el('powWynik').textContent = '';
  el('powWynik').className = '';
  el('powOceny').hidden = true;
  el('powPostep').textContent = 'Zostało: ' + (powKolejka.length + 1) +
    ' · dobrze: ' + powWynik.dobrze + ' · źle: ' + powWynik.zle +
    (powDodatkowa ? ' · powtórka dodatkowa' : '');

  const odp = el('powOdpowiedz');
  odp.replaceChildren();
  powTrybKarty = el('powTryb').value;

  if (powTrybKarty === 'wybor') {
    // błędne odpowiedzi: tyły innych kart (bez powtórzeń i bez tej samej odpowiedzi)
    const poprawna = nNormalizuj(powKarta.tyl);
    const inne = [...new Set(powPula.filter((f) => f.id !== powKarta.id).map((f) => f.tyl))]
      .filter((t) => nNormalizuj(t) !== poprawna);
    if (inne.length === 0) {
      powTrybKarty = 'odwracanie';   // za mało kart na quiz
    } else {
      nTasuj([powKarta.tyl, ...nTasuj(inne).slice(0, 3)]).forEach((o, i) => {
        const b = nBtn((i + 1) + '. ' + o, () => wybierzOdpowiedz(b), 'btn powOpcja');
        b.dataset.poprawna = o === powKarta.tyl ? '1' : '';
        odp.append(b);
      });
    }
  }
  if (powTrybKarty === 'wpisz') {
    const pole = nPole('text', null, 'Wpisz odpowiedź i naciśnij Enter');
    pole.id = 'powWpis';
    pole.autocomplete = 'off';
    pole.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); sprawdzWpis(); }
    });
    odp.append(pole, ' ', nBtn('Sprawdź', sprawdzWpis));
    setTimeout(() => pole.focus());
  }
  el('powPokazP').hidden = powTrybKarty !== 'odwracanie';
  if (powTrybKarty === 'odwracanie') el('powPokaz').focus();
}

// odpowiedź poprawna także, gdy pasuje do jednej z wersji oddzielonych przecinkiem, średnikiem lub "/"
function czyPoprawnaOdpowiedz(odp, tyl) {
  const a = nNormalizuj(odp);
  if (!a) return false;
  return a === nNormalizuj(tyl) || tyl.split(/[,;/\n]/).some((c) => nNormalizuj(c) === a);
}

function sprawdzWpis() {
  const pole = el('powWpis');
  if (!pole || powOdkryta) return;
  pole.disabled = true;
  odkryj(czyPoprawnaOdpowiedz(pole.value, powKarta.tyl));
}

function wybierzOdpowiedz(przycisk) {
  if (powOdkryta) return;
  el('powOdpowiedz').querySelectorAll('.powOpcja').forEach((b) => {
    b.disabled = true;
    if (b.dataset.poprawna) b.classList.add('poprawna');
  });
  const trafiona = !!przycisk.dataset.poprawna;
  if (!trafiona) przycisk.classList.add('bledna');
  odkryj(trafiona);
}

// pokazuje odpowiedź i przyciski ocen (trafiona: true/false w quizie, undefined przy odwracaniu)
function odkryj(trafiona) {
  if (powOdkryta || !powKarta) return;
  powOdkryta = true;
  el('powTyl').hidden = false;
  el('powPokazP').hidden = true;
  const wynik = el('powWynik');
  wynik.textContent = trafiona === true ? 'Dobrze ✓' : trafiona === false ? 'Źle ✗' : '';
  wynik.className = trafiona === true ? 'poprawna' : trafiona === false ? 'bledna' : '';

  el('powOceny').querySelectorAll('button').forEach((b) => {
    const o = Number(b.dataset.ocena);
    b.textContent = o + '. ' + OCENY[o] +
      (powDodatkowa ? '' : ' (' + nazwaInterwalu(nastepnaPowtorka(powKarta, o).interwal) + ')');
    b.disabled = false;
  });
  el('powOceny').hidden = false;
  el('powOceny').querySelector('[data-ocena="' + (trafiona === false ? 1 : 3) + '"]').focus();
}

async function ocenKarte(ocena) {
  if (!powOdkryta || !powKarta) return;
  const f = powKarta;
  powOdkryta = false;   // blokuje podwójne kliknięcie w trakcie zapisu
  const przyciski = el('powOceny').querySelectorAll('button');
  przyciski.forEach((b) => { b.disabled = true; });

  if (!powDodatkowa) {
    const nowe = nastepnaPowtorka(f, ocena);
    const { error } = await db.from('fiszki').update(nowe).eq('id', f.id);
    if (error) {
      alert('Błąd: ' + error.message);
      powOdkryta = true;
      przyciski.forEach((b) => { b.disabled = false; });
      return;
    }
    Object.assign(f, nowe);   // ten sam obiekt jest w fiszkiTalii, więc liczniki się zgadzają
  }
  const { error: e2 } = await db.from('powtorki').insert({ fiszka_id: f.id, ocena, data: nDzis() });
  if (e2) console.warn('Nie zapisano powtórki do statystyk:', e2.message);

  if (ocena >= 2) powWynik.dobrze++;
  else {
    powWynik.zle++;
    powKolejka.push(f);   // "Nie wiem": karta wraca na koniec tej powtórki
  }
  pokazKarte();
}

function zakonczPowtorke() {
  const razem = powWynik.dobrze + powWynik.zle;
  el('powSesja').hidden = true;
  el('powKoniec').hidden = false;
  el('powPodsumowanie').textContent = razem
    ? 'Koniec powtórki. Odpowiedzi: ' + razem + ', dobrze: ' + powWynik.dobrze + ', źle: ' + powWynik.zle +
      ' (skuteczność ' + Math.round(powWynik.dobrze / razem * 100) + '%).'
    : 'Powtórka przerwana.';
  powKarta = null;
  powKolejka = [];
  el('powKoniecBtn').focus();
}

function wrocDoStartuPowtorki() {
  el('powKoniec').hidden = true;
  el('powStart').hidden = false;
  przygotujPowtorke();
}

// skróty: Spacja/Enter = pokaż odpowiedź, 1-4 = ocena (przed odkryciem w quizie: wybór odpowiedzi)
document.addEventListener('keydown', (e) => {
  const sesja = el('powSesja');
  if (!sesja || sesja.hidden || el('naPowtorka').hidden || el('nauka').hidden || !powKarta) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.target.matches('input, textarea, select')) return;

  if (e.key === ' ' || e.key === 'Enter') {
    if (e.target.matches('button')) return;   // przycisk sam obsłuży Spację i Enter
    if (!powOdkryta && powTrybKarty === 'odwracanie') { e.preventDefault(); odkryj(); }
    return;
  }
  if (/^[1-4]$/.test(e.key)) {
    e.preventDefault();
    if (powOdkryta) ocenKarte(Number(e.key));
    else if (powTrybKarty === 'wybor') {
      const b = el('powOdpowiedz').querySelectorAll('.powOpcja')[Number(e.key) - 1];
      if (b) b.click();
    }
  }
});

// archiwum talii: przycisk nad listą, widok zamiast zakładki
const taliaArchiwum = el('taliaPasek') ? arPodepnijSekcje({
  rodzaj: 'talia', kontener: el('naTalie'), pasek: el('taliaPasek'), idWidoku: 'taliaArchiwum',
  zostaw: [el('taliaPasek')], poZmianie: () => wczytajTalie()
}) : null;
