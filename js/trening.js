// ===== stan =====
let aktywnyTrening = null;   // trening, do którego zapisujesz wyniki
let aktywneCw = [];          // ćwiczenia w otwartym treningu: [{ nazwa, serie }]
let zapisane = {};           // zapisane serie otwartego treningu: { ćwiczenie: [wiersze z bazy] }
let statDane = {};           // { ćwiczenie: { data: najlepszy szacowany max } }
let wykres1 = null;
let wykres2 = null;

function trEsc(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// przycisk usuwania z klasą btn-usun (opakowuje przyciskUsun)
function usunBtn(tabela, id, odswiez) {
  const b = przyciskUsun(tabela, id, odswiez);
  b.classList.add('btn-usun');
  return b;
}

// wywoływane automatycznie po zalogowaniu (obserwator na końcu tego pliku)
async function wczytajTrening() {
  await wczytajZgode();
  await wczytajPlany();
  await wczytajTreningi();
  pokazTr('trPlany');
}

function pokazTr(id) {
  ['trPlany', 'trSesja', 'trStaty', 'trOsiagi', 'trProfil'].forEach(x => {
    const e = document.getElementById(x);
    if (e) e.hidden = (x !== id);
  });
  trZakladka = id;
  trPoZmianieZakladki();   // pasek Widok / + Plan, pulpit (część „Widoki i układy” na końcu pliku)
  if (id === 'trStaty') wczytajStaty();
  if (id === 'trOsiagi') wczytajOsiagi();
  if (id === 'trProfil' && typeof tpWczytaj === 'function') tpWczytaj();   // Profil (js/trprofil.js)
}

// ===== PLANY =====
// Plany są zwinięte, kliknięcie rozwija listę ćwiczeń (tylko do odczytu).
// "Edytuj" przełącza plan w tryb edycji, "Zacznij trening" otwiera trening z tego planu.
let planyStan = {};   // { idPlanu: { otwarty, edycja } }, pamiętane przy każdym odświeżeniu listy

// 1 ćwiczenie, 2 ćwiczenia, 5 ćwiczeń, 12 ćwiczeń, 22 ćwiczenia
function liczbaCwiczen(n) {
  if (n === 1) return '1 ćwiczenie';
  const k = n % 10;
  const s = n % 100;
  return n + ((k >= 2 && k <= 4 && !(s >= 12 && s <= 14)) ? ' ćwiczenia' : ' ćwiczeń');
}

async function wczytajPlany() {
  // tylko moje plany (udostępnione są w Użytkownicy → Udostępnione)
  const { data, error } = await db.from('plany')
    .select('id, nazwa, plan_cwiczenia(id, nazwa, serie)').eq('user_id', mojeId)
    .order('nazwa');
  if (error) return alert('Błąd: ' + error.message);

  // lista planów w zakładce Treningi (start treningu z planu)
  document.getElementById('sesjaPlan').innerHTML =
    data.map(p => `<option value="${p.id}">${trEsc(p.nazwa)}</option>`).join('');

  // usuwamy zapamiętany stan planów, których już nie ma
  Object.keys(planyStan).forEach(id => {
    if (!data.some(p => String(p.id) === id)) delete planyStan[id];
  });

  // lista planów w zakładce Plany (w wybranym widoku), panel lub okienko wybranego planu, pulpit
  trPlanyDane = data;
  trRysujPlany();
}

// rozwija lub zwija plan (bez przebudowy listy)
function ustawOtwarcie(div, otwarty) {
  div.querySelector('.planSzczegoly').hidden = !otwarty;
  div.querySelector('.planWiersz').setAttribute('aria-expanded', otwarty ? 'true' : 'false');
  div.querySelector('.planStrzalka').textContent = otwarty ? '\u25BE' : '\u25B8';
}

function zbudujPlan(p) {
  const stan = planyStan[p.id] || (planyStan[p.id] = { otwarty: false, edycja: false });
  const cwiczenia = p.plan_cwiczenia.sort((a, b) => a.id - b.id);

  const div = document.createElement('div');
  div.className = 'plan';
  div.id = `plan-${p.id}`;

  // ---- zwinięty wiersz: strzałka, nazwa, liczba ćwiczeń, przyciski ----
  const wiersz = document.createElement('div');
  wiersz.className = 'planWiersz';
  wiersz.setAttribute('role', 'button');
  wiersz.tabIndex = 0;

  const strzalka = document.createElement('span');
  strzalka.className = 'planStrzalka';
  const nazwa = document.createElement('b');
  nazwa.className = 'planNazwa';
  nazwa.textContent = p.nazwa;
  const licznik = document.createElement('span');
  licznik.className = 'planLicznik';
  licznik.textContent = liczbaCwiczen(cwiczenia.length);

  const akcje = document.createElement('span');
  akcje.className = 'planAkcje';
  const start = document.createElement('button');
  start.className = 'btn';
  start.textContent = 'Zacznij trening';
  start.onclick = () => zacznijTreningZPlanu(p.id);
  const edytuj = document.createElement('button');
  edytuj.className = 'btn';
  edytuj.textContent = stan.edycja ? 'Gotowe' : 'Edytuj';
  edytuj.onclick = () => {
    stan.edycja = !stan.edycja;
    if (stan.edycja) stan.otwarty = true;
    if (trPanelPlanu()) trWybranyPlan = p.id;   // plan obok listy: edycja w panelu
    wczytajPlany();   // świeże dane z bazy, stan planów jest zapamiętany
  };
  akcje.append(start, ' ', edytuj);
  wiersz.append(strzalka, nazwa, licznik, akcje);

  const przelacz = () => {
    if (trPanelPlanu()) return trPokazPlan(p.id);   // plan obok listy: klik wybiera plan
    stan.otwarty = !stan.otwarty;
    ustawOtwarcie(div, stan.otwarty);
  };
  wiersz.addEventListener('click', e => {
    if (e.target.closest('button')) return;   // przyciski mają własne akcje
    przelacz();
  });
  wiersz.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === wiersz) {
      e.preventDefault();
      przelacz();
    }
  });

  // ---- rozwinięta część: odczyt albo edycja ----
  const szczegoly = document.createElement('div');
  szczegoly.className = 'planSzczegoly';
  // przy panelu obok edycja jest w panelu, więc tu zostaje sam odczyt (bez zdublowanych pól)
  szczegoly.append(...(stan.edycja && !trPanelPlanu() ? edycjaPlanu(p, cwiczenia) : odczytPlanu(cwiczenia)));

  div.append(wiersz, szczegoly);
  const panel = trPanelPlanu();
  div.classList.toggle('wybrany', panel && trWybranyPlan === p.id);
  ustawOtwarcie(div, stan.otwarty && !panel);   // przy panelu obok szczegóły są w panelu
  return div;
}

// lista ćwiczeń tylko do odczytu + podsumowanie
function odczytPlanu(cwiczenia) {
  if (cwiczenia.length === 0) {
    const pusty = document.createElement('p');
    pusty.className = 'planPusty';
    pusty.textContent = 'Ten plan nie ma jeszcze ćwiczeń. Kliknij Edytuj, żeby je dodać.';
    return [pusty];
  }
  const elementy = cwiczenia.map((c, i) => {
    const w = document.createElement('div');
    w.className = 'planCw';
    const nr = document.createElement('span');
    nr.className = 'planNr';
    nr.textContent = (i + 1) + '.';
    const n = document.createElement('span');
    n.className = 'planCwNazwa';
    n.textContent = c.nazwa;
    const serie = document.createElement('span');
    serie.className = 'planCwSerie';
    serie.textContent = liczbaSerii(c.serie);
    w.append(nr, n, serie);
    return w;
  });
  const razem = document.createElement('div');
  razem.className = 'planRazem';
  const sumaSerii = cwiczenia.reduce((suma, c) => suma + (c.serie || 0), 0);
  razem.textContent = `Razem: ${liczbaCwiczen(cwiczenia.length)}, ${liczbaSerii(sumaSerii)}`;
  return [...elementy, razem];
}

// edycja: nazwa planu, ćwiczenia (nazwa + serie) i dodawanie nowych
function edycjaPlanu(p, cwiczenia) {
  const naglowek = document.createElement('p');
  naglowek.className = 'planEdycjaNazwa';
  const nazwaInput = document.createElement('input');
  nazwaInput.type = 'text';
  nazwaInput.className = 'planNazwaInput';
  nazwaInput.value = p.nazwa;
  const zapiszNazwa = document.createElement('button');
  zapiszNazwa.className = 'btn';
  zapiszNazwa.textContent = 'Zapisz nazwę';
  zapiszNazwa.onclick = () => zapiszNazwePlanu(p.id, nazwaInput.value, zapiszNazwa);
  const usun = document.createElement('button');
  usun.className = 'btn-usun';
  usun.textContent = 'Usuń plan';
  usun.onclick = () => usunPlan(p.id);
  naglowek.append(nazwaInput, ' ', zapiszNazwa, ' ', usun);

  const ul = document.createElement('ul');
  cwiczenia.forEach(c => ul.appendChild(zbudujCwiczenie(c)));

  const nowe = document.createElement('p');
  nowe.className = 'noweCw';
  nowe.innerHTML = `<input type="text" class="nNazwa" placeholder="Nowe ćwiczenie">
    <input type="number" class="nSerie" placeholder="Serie"> `;
  const nPartia = typeof tpListaPartii === 'function' ? tpListaPartii('nPartia', true) : null;   // partia ciała (js/trprofil.js)
  if (nPartia) { nowe.append(nPartia, ' '); tpPodepnijPodpowiedz(nowe.querySelector('.nNazwa'), nPartia); }
  const dodaj = document.createElement('button');
  dodaj.className = 'btn';
  dodaj.textContent = 'Dodaj ćwiczenie';
  dodaj.onclick = () => dodajCwiczeniePlanu(p.id, nowe);
  nowe.appendChild(dodaj);

  return [naglowek, ul, nowe];
}

// jedno ćwiczenie w trybie edycji planu
function zbudujCwiczenie(c) {
  const li = document.createElement('li');
  li.id = `cw-${c.id}`;
  li.innerHTML = `<input type="text" class="eNazwa" value="${trEsc(c.nazwa)}">
    <input type="number" class="eSerie" value="${c.serie}"> serie `;
  const ePartia = typeof tpListaPartii === 'function' ? tpListaPartii('ePartia', true) : null;   // partia ciała (js/trprofil.js)
  if (ePartia) { li.append(ePartia, ' '); tpPodepnijPodpowiedz(li.querySelector('.eNazwa'), ePartia); }
  const zapisz = document.createElement('button');
  zapisz.className = 'btn';
  zapisz.textContent = 'Zapisz';
  zapisz.onclick = () => zapiszCwiczeniePlanu(c.id, li, zapisz);
  li.append(zapisz, ' ', usunBtn('plan_cwiczenia', c.id, wczytajPlany));
  return li;
}

// szybki start: przechodzi do zakładki Treningi i otwiera trening z tego planu
async function zacznijTreningZPlanu(planId) {
  pokazTr('trSesja');
  document.getElementById('sesjaPlan').value = String(planId);
  await zacznijZPlanu();
}

function mignij(przycisk) {
  const stary = przycisk.textContent;
  przycisk.textContent = 'Zapisano ✓';
  setTimeout(() => przycisk.textContent = stary, 1200);
}

async function dodajPlan() {
  const nazwa = document.getElementById('planNazwa').value.trim();
  if (!nazwa) return alert('Podaj nazwę planu');
  const { data, error } = await db.from('plany').insert({ nazwa }).select().single();
  if (error) return alert('Błąd: ' + error.message);
  document.getElementById('planNazwa').value = '';
  planyStan[data.id] = { otwarty: true, edycja: true };   // nowy plan od razu w edycji, żeby dodać ćwiczenia
  trZamknijOkno();
  await wczytajPlany();
  if (trWidoki.plany !== 'lista' || trPanelPlanu()) trPokazPlan(data.id);   // w panelu obok albo w okienku
}

async function zapiszNazwePlanu(id, nazwa, przycisk) {
  nazwa = nazwa.trim();
  if (!nazwa) return alert('Nazwa planu nie może być pusta');
  const { error } = await db.from('plany').update({ nazwa }).eq('id', id);
  if (error) return alert('Błąd: ' + error.message);
  wczytajPlany();   // odświeża nazwę w wierszu planu i na liście wyboru
}

async function usunPlan(id) {
  if (!confirm('Usunąć plan razem z jego ćwiczeniami?')) return;
  const { error } = await db.from('plany').delete().eq('id', id);
  if (error) return alert('Błąd: ' + error.message);
  delete planyStan[id];
  wczytajPlany();
}

async function dodajCwiczeniePlanu(plan_id, wiersz) {
  const nazwa = wiersz.querySelector('.nNazwa').value.trim();
  const serie = parseInt(wiersz.querySelector('.nSerie').value);
  if (!nazwa || !serie) {
    return alert('Uzupełnij nazwę ćwiczenia i liczbę serii');
  }
  const { error } = await db.from('plan_cwiczenia').insert({ plan_id, nazwa, serie });
  if (error) return alert('Błąd: ' + error.message);
  const lista = wiersz.querySelector('.nPartia');
  if (lista && typeof tpZapiszPoDodaniu === 'function') await tpZapiszPoDodaniu(nazwa, lista.value);
  wczytajPlany();
}

// (wcześniej ta funkcja nazywała się tak samo jak zapis ćwiczenia w treningu i była przez nią nadpisana)
async function zapiszCwiczeniePlanu(id, li, przycisk) {
  const nazwa = li.querySelector('.eNazwa').value.trim();
  const serie = parseInt(li.querySelector('.eSerie').value);
  if (!nazwa || !serie) {
    return alert('Uzupełnij nazwę ćwiczenia i liczbę serii');
  }
  const { error } = await db.from('plan_cwiczenia')
    .update({ nazwa, serie }).eq('id', id);
  if (error) return alert('Błąd: ' + error.message);
  const lista = li.querySelector('.ePartia');
  if (lista && typeof tpZapiszPoDodaniu === 'function') await tpZapiszPoDodaniu(nazwa, lista.value);
  mignij(przycisk);
}

// ===== TRENING (sesja) =====
// data lokalna (RRRR-MM-DD), żeby "dzisiaj" zgadzało się z Twoją strefą czasową
function dzisiaj() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function ustawAktywny(tr) {
  aktywnyTrening = tr;
  document.getElementById('aktywnyNazwa').textContent = tr ? `${tr.nazwa} (${tr.data})` : 'brak';
  document.getElementById('zapiszWyniki').hidden = !tr;
  trRysujPulpit();
}

// pyta o zgodę, jeśli w otwartym treningu są niezapisane zmiany
function potwierdzPrzelaczenie() {
  const niezapisane = document.querySelector('#formularzSerii .cwBlok[data-zmienione="1"]');
  return !niezapisane || confirm('Masz niezapisane zmiany w ćwiczeniach. Przełączyć trening mimo to?');
}

async function zacznijZPlanu() {
  const select = document.getElementById('sesjaPlan');
  const planId = select.value;
  if (!planId) return alert('Najpierw utwórz plan w zakładce Plany');
  if (!potwierdzPrzelaczenie()) return;

  // jeśli dziś już zacząłeś trening z tego planu, można do niego wrócić
  const { data: istn } = await db.from('treningi')
    .select('id, nazwa, data, plan_id')
    .eq('plan_id', planId).eq('data', dzisiaj())
    .order('id', { ascending: false }).limit(1);
  if (istn && istn.length > 0 &&
      confirm('Masz już dziś rozpoczęty trening z tego planu.\nOK = kontynuuj go, Anuluj = zacznij nowy.')) {
    return otworzTrening(istn[0]);
  }

  const { data: tr, error } = await db.from('treningi')
    .insert({ nazwa: select.selectedOptions[0].text, plan_id: planId, data: dzisiaj() })
    .select().single();
  if (error) return alert('Błąd: ' + error.message);
  await otworzTrening(tr);
}

async function dodajTrening() {
  const nazwa = document.getElementById('trNazwa').value.trim();
  if (!nazwa) return alert('Podaj nazwę treningu');
  if (!potwierdzPrzelaczenie()) return;
  const { data, error } = await db.from('treningi')
    .insert({ nazwa, data: dzisiaj() }).select().single();
  if (error) return alert('Błąd: ' + error.message);
  document.getElementById('trNazwa').value = '';
  await otworzTrening(data);
}

// wraca do wybranego treningu z historii, żeby go uzupełnić lub poprawić
async function edytujWybranyTrening() {
  const id = document.getElementById('trWybor').value;
  if (!id) return alert('Wybierz trening z listy');
  if (!potwierdzPrzelaczenie()) return;
  const { data, error } = await db.from('treningi')
    .select('id, nazwa, data, plan_id').eq('id', id).single();
  if (error) return alert('Błąd: ' + error.message);
  await otworzTrening(data);
  document.getElementById('formularzSerii').scrollIntoView({ behavior: 'smooth' });
}

// otwiera trening: ćwiczenia z planu + to, co już zapisano
async function otworzTrening(tr) {
  trZamknijOkno();   // start z okienka (formularz albo plan w okienku)
  let zPlanu = [];
  if (tr.plan_id) {
    const { data, error } = await db.from('plan_cwiczenia')
      .select('nazwa, serie').eq('plan_id', tr.plan_id).order('id');
    if (error) return alert('Błąd: ' + error.message);
    zPlanu = data;
  }

  const { data: serie, error: e2 } = await db.from('serie')
    .select('*').eq('trening_id', tr.id).order('id');
  if (e2) return alert('Błąd: ' + e2.message);

  zapisane = {};
  serie.forEach(s => { (zapisane[s.cwiczenie] = zapisane[s.cwiczenie] || []).push(s); });
  Object.values(zapisane).forEach(lista =>
    lista.sort((x, y) => (x.nr_serii ?? x.id) - (y.nr_serii ?? y.id)));

  aktywneCw = zPlanu.map(c => ({ nazwa: c.nazwa, serie: c.serie }));
  Object.keys(zapisane).forEach(nazwa => {
    if (!aktywneCw.some(c => c.nazwa === nazwa)) {
      aktywneCw.push({ nazwa, serie: zapisane[nazwa].length });
    }
  });

  ustawAktywny(tr);
  zbudujFormularz();
  await wczytajTreningi(tr.id);
}

function zbudujFormularz() {
  const box = document.getElementById('formularzSerii');
  box.innerHTML = '';
  if (!aktywnyTrening) return;

  const gora = document.createElement('p');
  const zamknij = document.createElement('button');
  zamknij.id = 'zamknijTrening';
  zamknij.className = 'btn';
  zamknij.textContent = 'Zamknij trening';
  zamknij.onclick = zamknijTrening;
  gora.append(zamknij);
  box.append(gora);

  const bloki = document.createElement('div');
  bloki.id = 'blokiCw';
  if (aktywneCw.length === 0) {
    const info = document.createElement('p');
    info.id = 'pustyTrening';
    info.textContent = 'Ten trening nie ma jeszcze ćwiczeń. Dodaj pierwsze poniżej.';
    bloki.append(info);
  }
  aktywneCw.forEach(c => bloki.append(zbudujBlok(c)));
  box.append(bloki);

  // dodawanie ćwiczenia spoza planu
  const dod = document.createElement('p');
  dod.id = 'dodajCwWiersz';
  dod.innerHTML = `<input type="text" id="dodCwNazwa" placeholder="Nowe ćwiczenie">
    <input type="number" id="dodCwSerie" min="1" placeholder="Serie (domyślnie 3)"> `;
  const dodPartia = typeof tpListaPartii === 'function' ? tpListaPartii('#dodCwPartia', true) : null;   // partia ciała (js/trprofil.js)
  if (dodPartia) { dod.append(dodPartia, ' '); tpPodepnijPodpowiedz(dod.querySelector('#dodCwNazwa'), dodPartia); }
  const dodaj = document.createElement('button');
  dodaj.id = 'dodajCwDoTreningu';
  dodaj.className = 'btn';
  dodaj.textContent = 'Dodaj ćwiczenie do treningu';
  dodaj.onclick = dodajCwiczenieDoTreningu;
  dod.append(dodaj);
  box.append(dod);
  trPoBudowieFormularza();   // tryb skupienia albo tabela serii
}

// ===== lista ćwiczeń: zwinięty wiersz z kropkami postępu, po kliknięciu rozwijają się serie =====
// 1 seria, 2 serie, 5 serii, 12 serii, 22 serie
function liczbaSerii(n) {
  if (n === 1) return '1 seria';
  const k = n % 10;
  const s = n % 100;
  return n + ((k >= 2 && k <= 4 && !(s >= 12 && s <= 14)) ? ' serie' : ' serii');
}

// kropki postępu: pełne = zapisane serie, puste = jeszcze nie zapisane
function kropki(zapisanych, wszystkich) {
  const box = document.createElement('span');
  box.className = 'cwKropki';
  for (let i = 0; i < wszystkich; i++) {
    const k = document.createElement('span');
    k.className = 'kropka' + (i < zapisanych ? ' zapisana' : '');
    box.append(k);
  }
  return box;
}

// rozwija lub zwija ćwiczenie (blok w treningu albo pozycję w historii)
function przelaczCw(kont, rozwin) {
  const szczegoly = kont.querySelector('.cwSzczegoly');
  const otwarty = rozwin === undefined ? szczegoly.hidden : rozwin;
  szczegoly.hidden = !otwarty;
  kont.querySelector('.cwNaglowek').setAttribute('aria-expanded', otwarty ? 'true' : 'false');
  kont.querySelector('.cwStrzalka').textContent = otwarty ? '\u25BE' : '\u25B8';
}

// przelicza kropki i licznik (zapisane serie / wszystkie wiersze) w bloku ćwiczenia
function odswiezPostep(blok) {
  const zap = (zapisane[blok.dataset.cw] || []).length;
  const wszystkich = Math.max(blok.querySelectorAll('.wiersz').length, zap);
  blok.querySelector('.cwKropki').replaceWith(kropki(zap, wszystkich));
  blok.querySelector('.cwLicznik').textContent = zap + '/' + wszystkich;
}

// jeden blok = jedno ćwiczenie ze swoimi seriami i własnym przyciskiem zapisu
function zbudujBlok(c) {
  const zap = zapisane[c.nazwa] || [];
  const blok = document.createElement('div');
  blok.className = 'cwBlok';
  blok.dataset.cw = c.nazwa;

  // zwinięty wiersz: strzałka, nazwa, status i postęp (kropki + licznik)
  const naglowek = document.createElement('button');
  naglowek.className = 'btn cwNaglowek';
  naglowek.setAttribute('aria-expanded', 'false');
  const strzalka = document.createElement('span');
  strzalka.className = 'cwStrzalka';
  strzalka.textContent = '\u25B8';
  const nazwa = document.createElement('span');
  nazwa.className = 'cwNazwa';
  nazwa.textContent = c.nazwa;
  const status = document.createElement('span');
  status.className = 'cwStatus';
  status.textContent = zap.length ? '✓ zapisane' : '';
  const postep = document.createElement('span');
  postep.className = 'cwPostep';
  const licznik = document.createElement('span');
  licznik.className = 'cwLicznik';
  postep.append(kropki(0, 0), licznik);
  naglowek.append(strzalka, nazwa, status, postep);
  naglowek.onclick = () => przelaczCw(blok);

  // rozwijana część: serie i przyciski
  const szczegoly = document.createElement('div');
  szczegoly.className = 'cwSzczegoly';
  szczegoly.hidden = true;

  const wiersze = document.createElement('div');
  wiersze.className = 'cwWiersze';
  const ile = Math.max(c.serie || 1, zap.length, 1);
  for (let i = 0; i < ile; i++) wiersze.append(zbudujWiersz(i + 1, zap[i]));

  const przyciski = document.createElement('p');
  przyciski.className = 'cwPrzyciski';
  const zapisz = document.createElement('button');
  zapisz.className = 'btn';
  zapisz.textContent = 'Zapisz ćwiczenie';
  zapisz.onclick = () => zapiszCwiczenie(blok, zapisz);
  const plus = document.createElement('button');
  plus.className = 'btn';
  plus.textContent = 'Dodaj serię';
  plus.onclick = () => {
    wiersze.append(zbudujWiersz(wiersze.children.length + 1));
    blok.dataset.zmienione = '1';
    status.textContent = 'niezapisane zmiany';
    odswiezPostep(blok);
  };
  przyciski.append(zapisz, ' ', plus);

  szczegoly.append(wiersze, przyciski);
  blok.append(naglowek, szczegoly);

  blok.addEventListener('input', () => {
    blok.dataset.zmienione = '1';
    status.textContent = 'niezapisane zmiany';
  });

  odswiezPostep(blok);
  return blok;
}

// kolejność: ciężar, potem powtórzenia
function zbudujWiersz(nr, s) {
  const p = document.createElement('p');
  p.className = 'wiersz';
  p.innerHTML = `Seria ${nr}:
    <input type="number" class="wKg" step="0.5" min="0" placeholder="Kg" value="${s ? s.kg : ''}"> kg ×
    <input type="number" class="wPow" min="1" placeholder="Powt." value="${s ? s.powtorzenia : ''}"> powt.`;
  return p;
}

function dodajCwiczenieDoTreningu() {
  if (!aktywnyTrening) return alert('Najpierw zacznij trening');
  const nazwa = document.getElementById('dodCwNazwa').value.trim();
  const serie = parseInt(document.getElementById('dodCwSerie').value) || 3;
  if (!nazwa) return alert('Podaj nazwę ćwiczenia');
  if (aktywneCw.some(c => c.nazwa.toLowerCase() === nazwa.toLowerCase())) {
    return alert('To ćwiczenie jest już w treningu');
  }
  const c = { nazwa, serie };
  aktywneCw.push(c);
  const listaPartii = document.getElementById('dodCwPartia');
  if (listaPartii && typeof tpZapiszPoDodaniu === 'function') {
    tpZapiszPoDodaniu(nazwa, listaPartii.value);   // w tle: błąd zapisu partii nie blokuje ćwiczenia
    tpWyczyscListe(listaPartii);
  }
  if (trWidoki.trening !== 'lista') {
    if (trWidoki.trening === 'skupienie') trSkupienieNr = aktywneCw.length - 1;   // od razu nowe ćwiczenie
    trPrzebudujFormularz();
    document.getElementById('dodCwNazwa').value = '';
    document.getElementById('dodCwSerie').value = '';
    return;
  }
  const pusty = document.getElementById('pustyTrening');
  if (pusty) pusty.remove();
  const blok = zbudujBlok(c);
  document.getElementById('blokiCw').append(blok);
  przelaczCw(blok, true);   // nowe ćwiczenie od razu rozwinięte
  document.getElementById('dodCwNazwa').value = '';
  document.getElementById('dodCwSerie').value = '';
}

// zapisuje jedno ćwiczenie: nowe serie zastępują poprzednio zapisane dla tego ćwiczenia
async function zapiszBlok(blok, cicho) {
  const cw = blok.dataset.cw;
  const rekordy = [];
  blok.querySelectorAll('.wiersz').forEach(w => {
    const kg = parseFloat(w.querySelector('.wKg').value);
    const powtorzenia = parseInt(w.querySelector('.wPow').value);
    if (kg >= 0 && powtorzenia > 0) {   // puste lub błędne wiersze są pomijane
      rekordy.push({ trening_id: aktywnyTrening.id, cwiczenie: cw, nr_serii: rekordy.length + 1, kg, powtorzenia });
    }
  });
  const stare = (zapisane[cw] || []).map(s => s.id);

  if (rekordy.length === 0) {
    if (cicho) return false;
    if (stare.length === 0) { alert('Uzupełnij przynajmniej jedną serię (kg i powtórzenia)'); return false; }
    if (!confirm('Wszystkie serie są puste. Usunąć zapisane wyniki tego ćwiczenia?')) return false;
  }

  let nowe = [];
  if (rekordy.length > 0) {
    const { data, error } = await db.from('serie').insert(rekordy).select();
    if (error) { alert('Błąd: ' + error.message); return false; }
    nowe = data;
  }
  if (stare.length > 0) {
    const { error } = await db.from('serie').delete().in('id', stare);
    if (error) { alert('Błąd przy zastępowaniu starych wyników: ' + error.message); return false; }
  }

  zapisane[cw] = nowe.sort((x, y) => x.nr_serii - y.nr_serii);
  blok.dataset.zmienione = '';
  blok.querySelector('.cwStatus').textContent = nowe.length ? '✓ zapisane' : '';
  odswiezPostep(blok);
  trPoZapisieCwiczenia();
  await aktualizujOsiagi(aktywnyTrening.id, cw, rekordy);
  return true;
}

async function zapiszCwiczenie(blok, przycisk) {
  if (!aktywnyTrening) return;
  przycisk.disabled = true;
  const ok = await zapiszBlok(blok, false);
  przycisk.disabled = false;
  if (ok) mignij(przycisk);
}

// zapisuje wszystkie ćwiczenia, w których coś zmieniono
async function zapiszWyniki() {
  if (!aktywnyTrening) return alert('Najpierw zacznij trening');
  const bloki = [...document.querySelectorAll('#formularzSerii .cwBlok')]
    .filter(b => b.dataset.zmienione === '1');
  let zapisano = 0;
  for (const b of bloki) {
    if (await zapiszBlok(b, true)) zapisano++;
  }
  alert(zapisano > 0 ? 'Zapisano ćwiczeń: ' + zapisano : 'Brak zmian do zapisania');
}

function zamknijTrening() {
  const niezapisane = document.querySelector('#formularzSerii .cwBlok[data-zmienione="1"]');
  if (niezapisane && !confirm('Masz niezapisane zmiany w ćwiczeniach. Zamknąć trening mimo to?')) return;
  ustawAktywny(null);
  aktywneCw = [];
  zapisane = {};
  document.getElementById('formularzSerii').innerHTML = '';
  wczytajSerie();
}

// ===== historia treningów =====
async function wczytajTreningi(wybierzId) {
  const { data, error } = await db.from('treningi').select('id, nazwa, data, plan_id')
    .order('data', { ascending: false }).order('id', { ascending: false });
  if (error) return alert('Błąd: ' + error.message);
  const sel = document.getElementById('trWybor');
  sel.innerHTML = data.map(t => `<option value="${t.id}">${t.data} – ${trEsc(t.nazwa)}</option>`).join('');
  if (wybierzId) sel.value = wybierzId;
  trTreningiDane = data;
  trSerieCache = {};   // serie mogły się zmienić
  wczytajSerie();
  trRysujHistorie();   // oś czasu albo kalendarz
  if (trPlanyDane && trWidoki.plany === 'tabela') trRysujPlany();   // kolumny Ostatnio i Razy
  trRysujPulpit();
}

async function usunTrening() {
  const id = document.getElementById('trWybor').value;
  if (!id) return;
  if (!confirm('Usunąć ten trening razem ze wszystkimi seriami?')) return;
  const { error } = await db.from('treningi').delete().eq('id', id);
  if (error) return alert('Błąd: ' + error.message);
  await db.from('osiagi').delete().eq('trening_id', id);   // osiągi z tego treningu też znikają
  if (aktywnyTrening && String(aktywnyTrening.id) === String(id)) {
    ustawAktywny(null);
    aktywneCw = [];
    zapisane = {};
    document.getElementById('formularzSerii').innerHTML = '';
  }
  wczytajTreningi();
}

async function usunCwiczenieZTreningu(trening_id, cwiczenie) {
  if (!confirm('Usunąć ćwiczenie „' + cwiczenie + '” z tego treningu?')) return;
  const { error } = await db.from('serie').delete().eq('trening_id', trening_id).eq('cwiczenie', cwiczenie);
  if (error) return alert('Błąd: ' + error.message);
  await db.from('osiagi').delete().eq('trening_id', trening_id).eq('cwiczenie', cwiczenie);
  wczytajSerie();
}

// wyniki wybranego treningu: każde ćwiczenie jeden raz, a pod nim wszystkie serie w jednej linii
async function wczytajSerie() {
  const id = document.getElementById('trWybor').value;
  const ul = document.getElementById('listaSerii');
  ul.innerHTML = '';
  if (!id) return;

  const komunikat = tekst => {
    const li = document.createElement('li');
    li.textContent = tekst;
    ul.appendChild(li);
  };

  if (aktywnyTrening && String(aktywnyTrening.id) === String(id)) {
    komunikat('Ten trening jest otwarty wyżej, tam widzisz i poprawiasz wyniki.');
    return;
  }

  const { data, error } = await db.from('serie').select('*').eq('trening_id', id).order('id');
  if (error) return alert('Błąd: ' + error.message);
  if (data.length === 0) { komunikat('Ten trening nie ma jeszcze zapisanych wyników.'); return; }

  const grupy = {};
  data.forEach(s => { (grupy[s.cwiczenie] = grupy[s.cwiczenie] || []).push(s); });

  Object.keys(grupy).forEach(nazwa => {
    const serie = grupy[nazwa].sort((x, y) => (x.nr_serii ?? x.id) - (y.nr_serii ?? y.id));
    const li = document.createElement('li');
    li.className = 'cwWynik';

    // zwinięty wiersz: strzałka, nazwa, kropki (wszystkie zapisane) i liczba serii
    const naglowek = document.createElement('button');
    naglowek.className = 'btn cwNaglowek';
    naglowek.setAttribute('aria-expanded', 'false');
    const strzalka = document.createElement('span');
    strzalka.className = 'cwStrzalka';
    strzalka.textContent = '\u25B8';
    const nazwaEl = document.createElement('span');
    nazwaEl.className = 'cwNazwa';
    nazwaEl.textContent = nazwa;
    const postep = document.createElement('span');
    postep.className = 'cwPostep';
    const licznik = document.createElement('span');
    licznik.className = 'cwLicznik';
    licznik.textContent = liczbaSerii(serie.length);
    postep.append(kropki(serie.length, serie.length), licznik);
    naglowek.append(strzalka, nazwaEl, postep);
    naglowek.onclick = () => przelaczCw(li);

    // rozwijana część: serie i przycisk Usuń na końcu
    const szczegoly = document.createElement('div');
    szczegoly.className = 'cwSzczegoly';
    szczegoly.hidden = true;
    serie.forEach((s, i) => {
      const w = document.createElement('div');
      w.className = 'cwSeriaWiersz';
      w.textContent = `Seria ${i + 1}: ${s.kg}kg × ${s.powtorzenia}`;
      szczegoly.append(w);
    });
    const akcje = document.createElement('div');
    akcje.className = 'cwAkcje';
    const usun = document.createElement('button');
    usun.className = 'btn-usun';
    usun.textContent = 'Usuń ćwiczenie';
    usun.onclick = () => usunCwiczenieZTreningu(id, nazwa);
    akcje.append(usun);
    szczegoly.append(akcje);

    li.append(naglowek, szczegoly);
    ul.appendChild(li);
  });
}

// ===== STATYSTYKI =====
// wzór Epleya: szacowany maksymalny ciężar na 1 powtórzenie
function e1rm(kg, powt) {
  return kg * (1 + powt / 30);
}

async function wczytajStaty() {
  const { data, error } = await db.from('serie')
    .select('cwiczenie, powtorzenia, kg, treningi(data)')
    .gt('kg', 0)
    .order('id');
  if (error) return alert('Błąd: ' + error.message);

  // dla każdego ćwiczenia i dnia zostaje najlepsza seria
  statDane = {};
  data.forEach(s => {
    const dzien = s.treningi.data;
    const e = e1rm(s.kg, s.powtorzenia);
    statDane[s.cwiczenie] = statDane[s.cwiczenie] || {};
    statDane[s.cwiczenie][dzien] = Math.max(statDane[s.cwiczenie][dzien] || 0, e);
  });

  const sel = document.getElementById('statCw');
  const poprzednie = sel.value;
  sel.innerHTML = Object.keys(statDane).sort()
    .map(c => `<option value="${trEsc(c)}">${trEsc(c)}</option>`).join('');
  if (poprzednie && statDane[poprzednie]) sel.value = poprzednie;

  trSerieStat = data;
  rysujStaty();
  rysujWszystkie();
  trRysujStatyWidok();   // kafelki, rekordy albo siatka wykresów
}

function rysujStaty() {
  const cw = document.getElementById('statCw').value;
  const info = document.getElementById('statPodsumowanie');
  if (wykres1) wykres1.destroy();
  if (!cw || !statDane[cw]) {
    info.textContent = 'Brak danych. Zapisz kilka treningów z ciężarem.';
    return;
  }

  const dni = Object.keys(statDane[cw]).sort();
  const wart = dni.map(d => Math.round(statDane[cw][d] * 10) / 10);
  const pierwszy = wart[0];
  const ostatni = wart[wart.length - 1];

  if (wart.length < 2) {
    info.textContent = 'Potrzeba minimum 2 treningów tego ćwiczenia, żeby policzyć progres.';
  } else {
    const proc = ((ostatni - pierwszy) / pierwszy * 100).toFixed(1);
    info.textContent = `Start: ${pierwszy} kg → teraz: ${ostatni} kg (${proc >= 0 ? '+' : ''}${proc}%). Rekord: ${Math.max(...wart)} kg.`;
  }

  wykres1 = new Chart(document.getElementById('wykresCw'), {
    type: 'line',
    data: {
      labels: dni,
      datasets: [{
        label: 'Szacowany max na 1 powtórzenie (kg)',
        data: wart,
        tension: 0.3,
        fill: true
      }]
    },
    options: {
      plugins: {
        tooltip: {
          callbacks: {
            afterLabel: ctx => {
              const p = ((ctx.raw - pierwszy) / pierwszy * 100).toFixed(1);
              return `Zmiana od startu: ${p >= 0 ? '+' : ''}${p}%`;
            }
          }
        }
      }
    }
  });
}

function rysujWszystkie() {
  const nazwy = [];
  const proc = [];
  Object.keys(statDane).sort().forEach(cw => {
    const dni = Object.keys(statDane[cw]).sort();
    if (dni.length < 2) return;
    const start = statDane[cw][dni[0]];
    const teraz = statDane[cw][dni[dni.length - 1]];
    nazwy.push(cw);
    proc.push(Math.round((teraz - start) / start * 1000) / 10);
  });

  if (wykres2) wykres2.destroy();
  wykres2 = new Chart(document.getElementById('wykresWszystkie'), {
    type: 'bar',
    data: {
      labels: nazwy,
      datasets: [{
        label: 'Progres od pierwszego treningu (%)',
        data: proc,
        backgroundColor: proc.map(x => x >= 0 ? 'rgba(46,160,67,0.7)' : 'rgba(220,53,69,0.7)')
      }]
    },
    options: { indexAxis: 'y' }
  });
}

// ===== NOWE OSIĄGI =====
let zgodaOsiagi = false;   // czy użytkownik zgodził się na pokazywanie swoich osiągów
let zgodaNazwa = '';       // nazwa, pod jaką pokazują się jego osiągi

function zaokr(x) { return Math.round(x * 10) / 10; }

// buduje panel zakładki "Nowe osiągi" (przycisk wejścia jest w menu bocznym, w app.html)
function zbudujOsiagiUI() {
  const trening = document.getElementById('trening');
  if (!trening || document.getElementById('trOsiagi')) return;

  const div = document.createElement('div');
  div.id = 'trOsiagi';
  div.hidden = true;
  div.innerHTML = `
    <div id="osiagiZgodaPanel">
    <h3>Nowe osiągi</h3>
    <p id="osiagiInfo">Tu widać nowe rekordy siłowe użytkowników (wzrost szacowanego maksimum na 1 powtórzenie).
      Jeśli się zgodzisz, inni zobaczą Twoją nazwę użytkownika, nazwę ćwiczenia, szacowany max i procent progresu.
      Nie pokazujemy nic poza tym: ani pozostałych treningów, ani haseł, notatek czy zadań.
      Zgodę możesz w każdej chwili cofnąć, a Twoje opublikowane osiągi znikną.</p>
    <p>Twój status: <b id="osiagiStatus">sprawdzam…</b></p>
    <p>
      <button id="osiagiZgoda" class="btn" onclick="ustawZgode(true)">Zgadzam się na wyświetlanie moich osiągów</button>
      <button id="osiagiRezygnacja" class="btn" onclick="ustawZgode(false)">Rezygnuję z wyświetlania moich osiągów</button>
    </p>
    </div>
    <div id="osiagiListaPanel">
      <h4>Ostatnie osiągi użytkowników</h4>
      <p id="osiagiFiltr" role="group" aria-label="Pokaż osiągi">
        <button class="btn osiagiFiltrBtn" type="button" data-filtr="wszyscy" aria-pressed="true">Wszyscy</button>
        <button class="btn osiagiFiltrBtn" type="button" data-filtr="moje" aria-pressed="false">Tylko moje</button>
      </p>
      <ul id="listaOsiagow"></ul>
      <div id="osiagiKarty" hidden></div>
    </div>`;
  trening.appendChild(div);
}

async function idUzytkownika() {
  const { data: { user } } = await db.auth.getUser();
  return user ? user.id : null;
}

async function wczytajZgode() {
  try {
    const id = await idUzytkownika();
    if (!id) return;
    const { data, error } = await db.from('osiagi_zgoda').select('zgoda, nazwa').eq('user_id', id).maybeSingle();
    if (error) { console.warn('osiagi_zgoda:', error.message); return; }
    zgodaOsiagi = !!(data && data.zgoda);
    zgodaNazwa = data ? data.nazwa : '';
  } catch (e) { console.warn('osiagi_zgoda:', e); }
}

function odswiezStatusZgody() {
  document.getElementById('osiagiStatus').textContent = zgodaOsiagi
    ? 'zgoda udzielona, Twoje nowe osiągi są widoczne dla innych'
    : 'brak zgody, Twoje osiągi są ukryte';
  document.getElementById('osiagiZgoda').disabled = zgodaOsiagi;
  document.getElementById('osiagiRezygnacja').disabled = !zgodaOsiagi;
}

async function ustawZgode(zgoda) {
  const id = await idUzytkownika();
  if (!id) return alert('Nie jesteś zalogowany.');

  if (zgoda) {
    const nazwa = (document.getElementById('kto').textContent || '').trim();
    if (!nazwa) return alert('Nie udało się ustalić Twojej nazwy użytkownika.');
    if (!confirm('Inni użytkownicy zobaczą Twoją nazwę (' + nazwa + '), ćwiczenie, szacowany max i procent progresu. Zgadzasz się?')) return;
    const { error } = await db.from('osiagi_zgoda').upsert({ user_id: id, nazwa, zgoda: true });
    if (error) return alert('Błąd: ' + error.message);
    zgodaOsiagi = true;
    zgodaNazwa = nazwa;
  } else {
    if (!confirm('Cofnąć zgodę? Twoje dotychczas opublikowane osiągi zostaną usunięte.')) return;
    const { error } = await db.from('osiagi_zgoda').upsert({ user_id: id, nazwa: zgodaNazwa || '-', zgoda: false });
    if (error) return alert('Błąd: ' + error.message);
    const { error: e2 } = await db.from('osiagi').delete().eq('user_id', id);
    if (e2) return alert('Błąd: ' + e2.message);
    zgodaOsiagi = false;
  }
  odswiezStatusZgody();
  wczytajOsiagi();
}

async function wczytajOsiagi() {
  await wczytajZgode();
  odswiezStatusZgody();

  const ul = document.getElementById('listaOsiagow');
  ul.innerHTML = '';
  const { data, error } = await db.from('osiagi').select('*')
    .order('created_at', { ascending: false }).limit(30);
  if (error) { trOsiagiDane = null; ul.textContent = 'Błąd: ' + error.message; return; }
  trOsiagiDane = data;
  trRysujOsiagi();   // lista albo karty, z filtrem Wszyscy / Tylko moje
  trRysujPulpit();
}

// po zapisaniu ćwiczenia: jeśli jest zgoda, odświeża osiąg tego ćwiczenia w tym treningu
async function aktualizujOsiagi(trening_id, cwiczenie, rekordy) {
  if (!zgodaOsiagi || !zgodaNazwa) return;
  try {
    // dotychczasowy osiąg z tego treningu zastępujemy nowym (albo znika, jeśli progresu już nie ma)
    await db.from('osiagi').delete().eq('trening_id', trening_id).eq('cwiczenie', cwiczenie);

    let najlepszy = 0;
    rekordy.forEach(r => {
      if (r.kg > 0) najlepszy = Math.max(najlepszy, e1rm(r.kg, r.powtorzenia));
    });
    if (najlepszy === 0) return;

    // dotychczasowy rekord z innych treningów
    const { data, error } = await db.from('serie')
      .select('powtorzenia, kg')
      .eq('cwiczenie', cwiczenie)
      .neq('trening_id', trening_id)
      .gt('kg', 0);
    if (error) throw error;

    let poprzedni = 0;
    data.forEach(s => { poprzedni = Math.max(poprzedni, e1rm(s.kg, s.powtorzenia)); });
    if (poprzedni === 0 || najlepszy <= poprzedni) return;   // brak historii albo brak progresu

    const { error: e2 } = await db.from('osiagi').insert({
      nazwa: zgodaNazwa,
      trening_id,
      cwiczenie,
      poprzedni: zaokr(poprzedni),
      nowy: zaokr(najlepszy),
      procent: zaokr((najlepszy - poprzedni) / poprzedni * 100)
    });
    if (e2) throw e2;
  } catch (e) {
    console.warn('Nie udało się zaktualizować osiągów:', e);   // zapis ćwiczenia i tak się udał
  }
}

zbudujOsiagiUI();

// =====================================================================
// ===== WIDOKI I UKŁADY (przyciski Widok ▾ i Układ ▾ w nagłówku Treningu) =====
// Każda podstrona ma swój wygląd (Widok ▾), cała sekcja ma układ strony (Układ ▾).
// Wybory są zapamiętane w localStorage, a dane w pamięci (trPlanyDane, trTreningiDane,
// trSerieStat, trOsiagiDane), więc zmiana widoku nie pyta bazy.
// =====================================================================
const TR_WIDOKI = {
  plany: [['lista', '☰', 'Lista'], ['karty', '▤', 'Karty'], ['tabela', '▦', 'Tabela'], ['obok', '◫', 'Szczegóły obok'], ['kompakt', '≡', 'Kompakt']],
  trening: [['lista', '☰', 'Lista ćwiczeń'], ['skupienie', '◎', 'Tryb skupienia'], ['tabela', '▦', 'Tabela serii']],
  historia: [['lista', '☰', 'Lista z wyborem'], ['os', '┆', 'Oś czasu'], ['kalendarz', '▣', 'Kalendarz']],
  staty: [['wykresy', '∿', 'Wykresy'], ['kafelki', '▤', 'Kafelki z liczbami'], ['rekordy', '▦', 'Rekordy (tabela)'], ['siatka', '▩', 'Siatka wykresów']],
  osiagi: [['lista', '☰', 'Lista'], ['karty', '▤', 'Karty']],
  profil: [['ludzik', '🧍', 'Ludzik i partie']]
};
// które grupy widoków pokazuje menu na danej podstronie (podstrona Treningi ma dwie)
const TR_GRUPY = {
  trPlany: [['plany', null]],
  trSesja: [['trening', 'Otwarty trening'], ['historia', 'Historia']],
  trStaty: [['staty', null]],
  trOsiagi: [['osiagi', null]],
  trProfil: [['profil', null]]
};
const TR_UKLADY = [['kolumny', '◫', 'Dwie kolumny'], ['okienko', '⧉', 'Formularz w okienku'], ['klasyczny', '▭', 'Klasyczny'], ['pulpit', '⊞', 'Pulpit treningu']];
const TR_DOMYSLNE = { plany: 'lista', trening: 'lista', historia: 'lista', staty: 'wykresy', osiagi: 'lista', profil: 'ludzik' };
const TR_SZEROKI = window.matchMedia('(min-width: 900px)');   // od tej szerokości działa układ „Dwie kolumny”

let trZakladka = 'trPlany';
let trWidoki = trWczytajWidoki();
let trUklad = trWczytajUklad();
let trPlanyDane = null;       // plany z ćwiczeniami (wczytajPlany)
let trTreningiDane = null;    // wszystkie treningi: id, nazwa, data, plan_id (wczytajTreningi)
let trSerieStat = null;       // serie z ciężarem z datą treningu (wczytajStaty)
let trOsiagiDane = null;      // ostatnie osiągi (wczytajOsiagi)
let trSerieCache = {};        // { idTreningu: [serie] } dla osi czasu i kalendarza
let trWybranyPlan = null;     // plan pokazany w panelu obok listy
let trPlanSort = { kol: null, kier: 1 };
let trRekordySort = { kol: 'e1rm', kier: -1 };
let trSkupienieNr = 0;        // bieżące ćwiczenie w trybie skupienia
let trSkupienieTrening = null;
let trHistoriaIle = 20;       // ile treningów pokazuje oś czasu
let trHistoriaOtwarte = new Set();
let trHistoriaNr = 0;         // licznik rysowań historii (stare, spóźnione rysowanie jest pomijane)
let trKalMiesiac = null;      // pierwszy dzień miesiąca w kalendarzu treningów
let trKalDzien = null;        // wybrany dzień w kalendarzu
let trOsiagiFiltr = 'wszyscy';
let trWykresySiatki = [];
let trOknoTryb = null;        // 'formularz' albo 'plan'
let trOknoPlan = null;
let trOtwarteMenu = null;     // 'widok' albo 'uklad'
let trOsiagiPulpitPobrane = false;

function trWczytajWidoki() {
  let z = {};
  try { z = JSON.parse(localStorage.getItem('zenithWidokTreningu')) || {}; } catch (e) { z = {}; }
  const w = {};
  Object.keys(TR_DOMYSLNE).forEach(k => {
    w[k] = TR_WIDOKI[k].some(o => o[0] === z[k]) ? z[k] : TR_DOMYSLNE[k];
  });
  return w;
}

function trWczytajUklad() {
  let u = null;
  try { u = localStorage.getItem('zenithUkladTreningu'); } catch (e) { u = null; }
  return TR_UKLADY.some(o => o[0] === u) ? u : 'kolumny';
}

// ----- małe pomocniki -----
function trElement(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  return e;
}

function trPrzycisk(tekst, klasa, akcja) {
  const b = trElement('button', 'btn' + (klasa ? ' ' + klasa : ''), tekst);
  b.type = 'button';
  if (akcja) b.onclick = akcja;
  return b;
}

// klik w kartę lub wiersz (poza przyciskami i polami) też otwiera
function trKlikOtwiera(e, akcja) {
  e.addEventListener('click', ev => {
    if (ev.target.closest('button, a, input, select, textarea')) return;
    akcja();
  });
}

// odmiana: 1 trening, 2 treningi, 5 treningów (zwraca samo słowo)
function trSlowo(n, jeden, kilka, wiele) {
  if (n === 1) return jeden;
  const k = n % 10;
  const s = n % 100;
  return (k >= 2 && k <= 4 && !(s >= 12 && s <= 14)) ? kilka : wiele;
}

function trDataZ(tekst) {
  const [r, m, d] = tekst.split('-').map(Number);
  return new Date(r, m - 1, d);
}

function trTekstDaty(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function trDodajDni(tekst, n) {
  const d = trDataZ(tekst);
  d.setDate(d.getDate() + n);
  return trTekstDaty(d);
}

function trPoniedzialek(tekst) {
  const d = trDataZ(tekst);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return trTekstDaty(d);
}

// ile dni od a do b
function trRoznicaDni(a, b) {
  return Math.round((trDataZ(b) - trDataZ(a)) / 86400000);
}

function trKrotkaData(tekst) {
  return trDataZ(tekst).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });
}

function trIleTemu(tekst) {
  if (!tekst) return '–';
  const n = trRoznicaDni(tekst, dzisiaj());
  if (n < 0) return trKrotkaData(tekst);
  if (n === 0) return 'dziś';
  if (n === 1) return 'wczoraj';
  return n + ' dni temu';
}

function trLiczba(x) {
  return Math.round(x).toLocaleString('pl-PL');
}

function trObjetosc(serie) {
  return serie.reduce((s, x) => s + (Number(x.kg) || 0) * (Number(x.powtorzenia) || 0), 0);
}

// ----- pasek: Widok ▾, Układ ▾, + Plan / + Trening -----
function trUstawIkonyPaska() {
  const grupa = TR_GRUPY[trZakladka][0][0];
  const opcja = TR_WIDOKI[grupa].find(o => o[0] === trWidoki[grupa]);
  el('trWidokIkona').textContent = opcja[1];
  el('trWidokBtn').title = 'Widok: ' + opcja[2];
  const u = TR_UKLADY.find(o => o[0] === trUklad);
  el('trUkladIkona').textContent = u[1];
  el('trUkladBtn').title = 'Układ: ' + u[2];
}

function trPoZmianieZakladki() {
  trZamknijMenu();
  const nowy = el('trNowyBtn');
  nowy.hidden = !(trUklad === 'okienko' && (trZakladka === 'trPlany' || trZakladka === 'trSesja'));
  nowy.textContent = trZakladka === 'trSesja' ? '+ Trening' : '+ Plan';
  trUstawIkonyPaska();
  trRysujPulpit();
}

function trOpcjaMenu(ikona, nazwa, wybrana, akcja) {
  const b = trElement('button', 'btn trMenuOpcja' + (wybrana ? ' aktywna' : ''));
  b.type = 'button';
  b.setAttribute('role', 'menuitemradio');
  b.setAttribute('aria-checked', wybrana ? 'true' : 'false');
  const znak = trElement('span', 'trMenuZnak', ikona);
  const ptaszek = trElement('span', 'trMenuWybrany', wybrana ? '✓' : '');
  znak.setAttribute('aria-hidden', 'true');
  ptaszek.setAttribute('aria-hidden', 'true');
  b.append(znak, ' ' + nazwa, ptaszek);
  b.onclick = () => { trZamknijMenu(true); akcja(); };
  return b;
}

function trZbudujMenu(rodzaj) {
  const menu = el(rodzaj === 'widok' ? 'trWidokMenu' : 'trUkladMenu');
  menu.innerHTML = '';
  if (rodzaj === 'uklad') {
    TR_UKLADY.forEach(([u, ik, n]) => menu.append(trOpcjaMenu(ik, n, trUklad === u, () => trUstawUklad(u))));
    return;
  }
  TR_GRUPY[trZakladka].forEach(([grupa, tytul]) => {
    if (tytul) {
      const t = trElement('div', 'trMenuGrupa', tytul);
      t.setAttribute('role', 'presentation');
      menu.append(t);
    }
    TR_WIDOKI[grupa].forEach(([w, ik, n]) =>
      menu.append(trOpcjaMenu(ik, n, trWidoki[grupa] === w, () => trUstawWidok(grupa, w))));
  });
}

function trOtworzMenu(rodzaj) {
  if (trOtwarteMenu === rodzaj) return trZamknijMenu(true);
  trZamknijMenu();
  trZbudujMenu(rodzaj);
  const menu = el(rodzaj === 'widok' ? 'trWidokMenu' : 'trUkladMenu');
  menu.hidden = false;
  el(rodzaj === 'widok' ? 'trWidokBtn' : 'trUkladBtn').setAttribute('aria-expanded', 'true');
  trOtwarteMenu = rodzaj;
  const opcje = [...menu.querySelectorAll('.trMenuOpcja')];
  (opcje.find(o => o.classList.contains('aktywna')) || opcje[0]).focus();
}

function trZamknijMenu(oddajFokus) {
  if (!trOtwarteMenu) return;
  const przycisk = el(trOtwarteMenu === 'widok' ? 'trWidokBtn' : 'trUkladBtn');
  el('trWidokMenu').hidden = true;
  el('trUkladMenu').hidden = true;
  el('trWidokBtn').setAttribute('aria-expanded', 'false');
  el('trUkladBtn').setAttribute('aria-expanded', 'false');
  trOtwarteMenu = null;
  if (oddajFokus) przycisk.focus();
}

function trKlawiszeMenu(e) {
  const opcje = [...e.currentTarget.querySelectorAll('.trMenuOpcja')];
  const i = opcje.indexOf(document.activeElement);
  let n = null;
  if (e.key === 'ArrowDown') n = (i + 1) % opcje.length;
  else if (e.key === 'ArrowUp') n = (i - 1 + opcje.length) % opcje.length;
  else if (e.key === 'Home') n = 0;
  else if (e.key === 'End') n = opcje.length - 1;
  else if (e.key === 'Escape') { e.preventDefault(); trZamknijMenu(true); return; }
  else if (e.key === 'Tab') { trZamknijMenu(); return; }
  if (n !== null) { e.preventDefault(); opcje[n].focus(); }
}

function trUstawWidok(grupa, w) {
  trWidoki[grupa] = w;
  try { localStorage.setItem('zenithWidokTreningu', JSON.stringify(trWidoki)); } catch (e) { /* bez zapamiętania */ }
  trUstawIkonyPaska();
  if (grupa === 'plany') trRysujPlany();
  if (grupa === 'trening') {
    el('formularzSerii').dataset.widok = w;
    if (aktywnyTrening) trPrzebudujFormularz();   // wpisane, niezapisane wartości zostają
  }
  if (grupa === 'historia') trRysujHistorie();
  if (grupa === 'staty') trRysujStatyWidok();
  if (grupa === 'osiagi') trRysujOsiagi();
}

function trUstawUklad(u) {
  trUklad = u;
  try { localStorage.setItem('zenithUkladTreningu', u); } catch (e) { /* bez zapamiętania */ }
  el('trening').dataset.uklad = u;
  if (u !== 'okienko' && trOknoTryb === 'formularz') trZamknijOkno();
  trPoZmianieZakladki();
  trRysujPlany();   // panel obok listy zależy od układu
}

// ===== PLANY: widoki =====
// panel z wybranym planem obok listy: widok „Szczegóły obok” albo układ „Dwie kolumny” na szerokim ekranie
function trPanelPlanu() {
  return trWidoki.plany === 'obok' || (trUklad === 'kolumny' && TR_SZEROKI.matches);
}

function trCwiczeniaPlanu(p) {
  return (p.plan_cwiczenia || []).slice().sort((a, b) => a.id - b.id);
}

function trSumaSerii(cw) {
  return cw.reduce((s, c) => s + (c.serie || 0), 0);
}

// ile razy i kiedy ostatnio zaczęto trening z planu
function trUzyciaPlanu(id) {
  const t = (trTreningiDane || []).filter(x => String(x.plan_id) === String(id));
  return { razy: t.length, ostatnio: t.length ? t.map(x => x.data).sort().pop() : null };
}

function trRysujPlany() {
  if (!trPlanyDane) return;
  const box = el('listaPlanow');
  box.innerHTML = '';
  box.dataset.widok = trWidoki.plany;
  if (trWybranyPlan !== null && !trPlanyDane.some(p => p.id === trWybranyPlan)) trWybranyPlan = null;
  const panel = trPanelPlanu();
  el('trPlany').classList.toggle('trZPanelem', panel);
  el('trPlanPanel').hidden = !panel;

  if (trPlanyDane.length === 0) {
    box.textContent = 'Nie masz jeszcze żadnych planów.';
  } else if (trWidoki.plany === 'karty') box.append(trZbudujPlanKarty());
  else if (trWidoki.plany === 'tabela') box.append(trZbudujPlanTabele());
  else if (trWidoki.plany === 'obok') box.append(trZbudujPlanNazwy());
  else if (trWidoki.plany === 'kompakt') box.append(trZbudujPlanKompakt());
  else trPlanyDane.forEach(p => box.append(zbudujPlan(p)));

  if (panel) trRysujPanelPlanu();
  if (trOknoTryb === 'plan') {
    const p = trPlanyDane.find(x => x.id === trOknoPlan);
    if (p && !panel) trRysujOknoPlanu(p);
    else trZamknijOkno();
  }
  trRysujPulpit();
}

// nazwa planu jako przycisk otwierający plan (w panelu albo w okienku)
function trNazwaPlanuBtn(p, klasa) {
  const b = trPrzycisk(p.nazwa, 'trPlanNazwaBtn' + (klasa ? ' ' + klasa : ''), () => trPokazPlan(p.id));
  b.title = 'Pokaż ćwiczenia planu';
  return b;
}

function trStartPlanuBtn(p, tekst) {
  const b = trPrzycisk(tekst, 'trStartBtn', () => zacznijTreningZPlanu(p.id));
  b.setAttribute('aria-label', 'Zacznij trening: ' + p.nazwa);
  return b;
}

function trWybranyWPanelu(p) {
  return trPanelPlanu() && trWybranyPlan === p.id;
}

function trZbudujPlanKarty() {
  const siatka = trElement('div', 'trPlanKarty');
  trPlanyDane.forEach(p => {
    const cw = trCwiczeniaPlanu(p);
    const karta = trElement('div', 'trPlanKarta' + (trWybranyWPanelu(p) ? ' wybrany' : ''));
    karta.dataset.id = p.id;
    const tytul = trElement('h4', 'trPlanKartaNazwa');
    tytul.append(trNazwaPlanuBtn(p));
    const meta = trElement('div', 'trPlanMeta', liczbaCwiczen(cw.length) + ' · ' + liczbaSerii(trSumaSerii(cw)));
    const ul = trElement('ul', 'trPlanKartaCw');
    cw.slice(0, 3).forEach(c => ul.append(trElement('li', null, c.nazwa)));
    if (cw.length > 3) ul.append(trElement('li', 'trPlanWiecej', 'i jeszcze ' + (cw.length - 3) + '…'));
    if (cw.length === 0) ul.append(trElement('li', 'trPlanWiecej', 'bez ćwiczeń'));
    const akcje = trElement('div', 'trPlanAkcje');
    akcje.append(trStartPlanuBtn(p, '▶ Zacznij'), trPrzycisk('Edytuj', 'trEdytujBtn', () => trPokazPlan(p.id, true)));
    karta.append(tytul, meta, ul, akcje);
    trKlikOtwiera(karta, () => trPokazPlan(p.id));
    siatka.append(karta);
  });
  return siatka;
}

// przycisk sortowania w nagłówku tabeli: rosnąco, malejąco, potem kolejność domyślna
function trNaglowekSortu(tekst, kol, stan, rysuj, klasa) {
  const th = trElement('th', klasa || null);
  th.scope = 'col';
  const b = trPrzycisk(tekst, 'trSortuj', () => {
    if (stan.kol !== kol) { stan.kol = kol; stan.kier = 1; }
    else if (stan.kier === 1) stan.kier = -1;
    else stan.kol = null;
    rysuj();
    const nowy = document.querySelector(`.trSortuj[data-kol="${kol}"]`);
    if (nowy) nowy.focus();
  });
  b.dataset.kol = kol;
  if (stan.kol === kol) {
    b.append(stan.kier === 1 ? ' ▲' : ' ▼');
    th.setAttribute('aria-sort', stan.kier === 1 ? 'ascending' : 'descending');
  }
  th.append(b);
  return th;
}

// sortowanie: puste wartości zawsze na końcu
function trSortuj(wiersze, stan) {
  if (!stan.kol) return wiersze;
  const k = stan.kol;
  return wiersze.slice().sort((a, b) => {
    const x = a[k];
    const y = b[k];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'pl') : x - y) * stan.kier;
  });
}

function trZbudujPlanTabele() {
  const wiersze = trPlanyDane.map(p => {
    const cw = trCwiczeniaPlanu(p);
    const u = trUzyciaPlanu(p.id);
    return { p, nazwa: p.nazwa, cw: cw.length, serie: trSumaSerii(cw), ostatnio: u.ostatnio, razy: u.razy };
  });
  const tabela = trElement('table', 'trTabela trPlanTabela');
  tabela.id = 'trPlanTabela';
  const glowa = document.createElement('thead');
  const tr = document.createElement('tr');
  [['nazwa', 'Nazwa'], ['cw', 'Ćw.'], ['serie', 'Serii'], ['ostatnio', 'Ostatnio'], ['razy', 'Razy']]
    .forEach(([k, t]) => tr.append(trNaglowekSortu(t, k, trPlanSort, trRysujPlany, k === 'nazwa' ? null : 'trLiczbaKol')));
  const pusty = trElement('th', 'trAkcjeKol');
  pusty.append(trElement('span', 'trUkryty', 'Akcje'));
  tr.append(pusty);
  glowa.append(tr);
  const cialo = document.createElement('tbody');
  trSortuj(wiersze, trPlanSort).forEach(w => {
    const r = trElement('tr', 'trPlanWiersz' + (trWybranyWPanelu(w.p) ? ' wybrany' : ''));
    r.dataset.id = w.p.id;
    const nazwa = document.createElement('td');
    nazwa.append(trNazwaPlanuBtn(w.p));
    const start = trElement('td', 'trAkcjeKol');
    start.append(trStartPlanuBtn(w.p, '▶'));
    r.append(nazwa, trElement('td', 'trLiczbaKol', w.cw), trElement('td', 'trLiczbaKol', w.serie),
      trElement('td', 'trLiczbaKol trData', trIleTemu(w.ostatnio)), trElement('td', 'trLiczbaKol', w.razy), start);
    trKlikOtwiera(r, () => trPokazPlan(w.p.id));
    cialo.append(r);
  });
  tabela.append(glowa, cialo);
  return tabela;
}

// widok „Szczegóły obok”: same nazwy planów (szczegóły w panelu)
function trZbudujPlanNazwy() {
  const lista = trElement('div', 'trPlanNazwy');
  trPlanyDane.forEach(p => {
    const cw = trCwiczeniaPlanu(p);
    const wybrany = trWybranyPlan === p.id;
    const b = trPrzycisk('', 'trPlanNazwa' + (wybrany ? ' wybrany' : ''), () => trPokazPlan(p.id));
    b.dataset.id = p.id;
    b.setAttribute('aria-pressed', wybrany ? 'true' : 'false');
    b.append(trElement('span', 'trPlanNazwaTekst', p.nazwa), trElement('span', 'trPlanMeta', liczbaCwiczen(cw.length)));
    lista.append(b);
  });
  return lista;
}

function trZbudujPlanKompakt() {
  const lista = trElement('div', 'trPlanKompakt');
  trPlanyDane.forEach(p => {
    const cw = trCwiczeniaPlanu(p);
    const linia = trElement('div', 'trPlanLinia' + (trWybranyWPanelu(p) ? ' wybrany' : ''));
    linia.dataset.id = p.id;
    linia.append(trNazwaPlanuBtn(p), trElement('span', 'trPlanMeta', cw.length + ' ćw / ' + liczbaSerii(trSumaSerii(cw))),
      trStartPlanuBtn(p, '▶'));
    lista.append(linia);
  });
  return lista;
}

// pokazuje plan: w panelu obok, w liście (rozwinięty) albo w okienku
function trPokazPlan(id, edycja) {
  const p = (trPlanyDane || []).find(x => x.id === id);
  if (!p) return;
  const stan = planyStan[id] || (planyStan[id] = { otwarty: false, edycja: false });
  if (edycja !== undefined) stan.edycja = edycja;
  if (trPanelPlanu()) {
    trWybranyPlan = id;
    trRysujPlany();
    const panel = el('trPlanPanel');
    if (!TR_SZEROKI.matches && panel.scrollIntoView) panel.scrollIntoView({ block: 'start' });
    return;
  }
  if (trWidoki.plany === 'lista') {
    stan.otwarty = true;
    trRysujPlany();
    return;
  }
  trOtworzOkno('plan', p);
}

function trRysujPanelPlanu() {
  const panel = el('trPlanPanel');
  panel.innerHTML = '';
  const p = trPlanyDane.find(x => x.id === trWybranyPlan);
  if (!p) {
    panel.append(trElement('p', 'trPanelPusty', trPlanyDane.length
      ? 'Wybierz plan z listy, żeby zobaczyć jego ćwiczenia.'
      : 'Utwórz pierwszy plan, a pojawi się tutaj.'));
    return;
  }
  panel.append(trSzczegolyPlanu(p, true));
}

// szczegóły planu (panel i okienko): nagłówek z przyciskami, potem odczyt albo edycja
function trSzczegolyPlanu(p, zTytulem) {
  const stan = planyStan[p.id] || (planyStan[p.id] = { otwarty: false, edycja: false });
  const cw = trCwiczeniaPlanu(p);
  const box = trElement('div', 'trPlanSzczegoly');
  box.dataset.id = p.id;
  const gora = trElement('div', 'trPlanGora');
  if (zTytulem) gora.append(trElement('h3', 'trPlanTytul', p.nazwa));
  const akcje = trElement('span', 'planAkcje');
  akcje.append(trStartPlanuBtn(p, '▶ Zacznij trening'), ' ',
    trPrzycisk(stan.edycja ? 'Gotowe' : 'Edytuj', 'trEdytujBtn', () => {
      stan.edycja = !stan.edycja;
      wczytajPlany();
    }));
  gora.append(akcje);
  const tresc = trElement('div', 'planSzczegoly');
  tresc.append(...(stan.edycja ? edycjaPlanu(p, cw) : odczytPlanu(cw)));
  box.append(gora, tresc);
  return box;
}

// ===== okienko: formularz (układ „Formularz w okienku”) albo plan (widoki bez panelu) =====
function trOtworzOkno(tryb, p) {
  const okno = el('trOkno');
  if (okno.open || trOknoTryb) trZamknijOkno();
  trOknoTryb = tryb;
  const tresc = el('trOknoTresc');
  tresc.innerHTML = '';
  okno.dataset.tryb = tryb;
  if (tryb === 'formularz') {
    const formularz = el(trZakladka === 'trSesja' ? 'trStart' : 'trNowyPlan');
    el('trOknoTytul').textContent = trZakladka === 'trSesja' ? 'Zacznij trening' : 'Nowy plan';
    tresc.append(formularz);
    okno.dataset.formularz = formularz.id;
  } else {
    trOknoPlan = p.id;
    trRysujOknoPlanu(p);
  }
  okno.showModal();
  const pole = tresc.querySelector('input, select, button');
  if (pole) pole.focus();
}

function trRysujOknoPlanu(p) {
  el('trOknoTytul').textContent = p.nazwa;
  const tresc = el('trOknoTresc');
  tresc.innerHTML = '';
  tresc.append(trSzczegolyPlanu(p, false));
}

// sprzątanie od razu po close() (zdarzenie close przychodzi asynchronicznie)
function trZamknijOkno() {
  const okno = el('trOkno');
  if (okno.open) okno.close();
  trPoZamknieciuOkna();
}

function trPoZamknieciuOkna() {
  const okno = el('trOkno');
  const id = okno.dataset.formularz;
  if (id) {
    const formularz = el(id);
    const cel = el(id === 'trStart' ? 'trSesja' : 'trPlany');
    if (formularz.parentElement !== cel) cel.prepend(formularz);   // formularz wraca na swoje miejsce
    delete okno.dataset.formularz;
  }
  if (trOknoTryb) {
    trOknoTryb = null;
    trOknoPlan = null;
    delete okno.dataset.tryb;
    el('trOknoTresc').innerHTML = '';
  }
}

// ===== OTWARTY TRENING: lista ćwiczeń, tryb skupienia, tabela serii =====
function trPoBudowieFormularza() {
  el('formularzSerii').dataset.widok = trWidoki.trening;
  if (!aktywnyTrening) return;
  if (trWidoki.trening === 'tabela') trZbudujTabeleSerii();
  else if (trWidoki.trening === 'skupienie') trUstawSkupienie();
}

// po zapisie ćwiczenia: postęp w trybie skupienia i pulpit
function trPoZapisieCwiczenia() {
  if (trWidoki.trening === 'skupienie') trPokazSkupienie();
  trRysujPulpit();
}

// niezapisane wartości z formularza: { ćwiczenie: [[kg, powt], ...] }
function trZbierzWpisane() {
  const w = {};
  document.querySelectorAll('#formularzSerii .cwBlok[data-zmienione="1"]').forEach(b => {
    w[b.dataset.cw] = [...b.querySelectorAll('.wiersz')]
      .map(x => [x.querySelector('.wKg').value, x.querySelector('.wPow').value]);
  });
  return w;
}

// buduje formularz w bieżącym widoku i przenosi do niego wpisane, niezapisane wartości
function trPrzebudujFormularz() {
  const wpisane = trZbierzWpisane();
  zbudujFormularz();
  document.querySelectorAll('#formularzSerii .cwBlok').forEach(b => {
    const w = wpisane[b.dataset.cw];
    if (!w) return;
    if (b.tagName === 'TR') {
      while (b.querySelectorAll('.trSeriaKom').length < w.length) trDodajKolumneSerii();
      [...b.querySelectorAll('.trSeriaKom')].slice(0, w.length).forEach(k => k.classList.add('wiersz'));
    } else {
      const wiersze = b.querySelector('.cwWiersze');
      while (wiersze.children.length < w.length) wiersze.append(zbudujWiersz(wiersze.children.length + 1));
    }
    const rzedy = [...b.querySelectorAll('.wiersz')];
    w.forEach(([kg, pow], i) => {
      rzedy[i].querySelector('.wKg').value = kg;
      rzedy[i].querySelector('.wPow').value = pow;
    });
    b.dataset.zmienione = '1';
    b.querySelector('.cwStatus').textContent = 'niezapisane zmiany';
    odswiezPostep(b);
  });
  if (trWidoki.trening === 'skupienie') trPokazSkupienie();
}

// --- tryb skupienia: jedno ćwiczenie na ekranie ---
function trUstawSkupienie() {
  if (trSkupienieTrening !== aktywnyTrening.id) {   // nowy trening: pierwsze niedokończone ćwiczenie
    trSkupienieTrening = aktywnyTrening.id;
    const i = aktywneCw.findIndex(c => (zapisane[c.nazwa] || []).length < (c.serie || 1));
    trSkupienieNr = i >= 0 ? i : 0;
  }
  const bloki = el('blokiCw');
  const gora = trElement('div', 'trSkupienieGora');
  gora.id = 'trSkupienie';
  const dol = trElement('div', 'trSkupieniePrzyciski');
  dol.id = 'trSkupienieDol';
  bloki.before(gora);
  bloki.after(dol);
  bloki.querySelectorAll('.cwBlok').forEach(b => przelaczCw(b, true));
  trPokazSkupienie();
}

function trPokazSkupienie() {
  const gora = el('trSkupienie');
  const dol = el('trSkupienieDol');
  if (!gora || !dol) return;
  const bloki = [...document.querySelectorAll('#blokiCw .cwBlok')];
  gora.innerHTML = '';
  dol.innerHTML = '';
  gora.hidden = dol.hidden = bloki.length === 0;
  if (bloki.length === 0) return;
  trSkupienieNr = Math.min(Math.max(trSkupienieNr, 0), bloki.length - 1);
  bloki.forEach((b, i) => b.classList.toggle('trBiezacy', i === trSkupienieNr));
  const gotowe = bloki.filter(b => (zapisane[b.dataset.cw] || []).length > 0).length;
  const pasek = document.createElement('progress');
  pasek.className = 'trSkupieniePasek';
  pasek.max = bloki.length;
  pasek.value = gotowe;
  pasek.setAttribute('aria-label', `Zapisane ćwiczenia: ${gotowe} z ${bloki.length}`);
  gora.append(trElement('span', 'trSkupienieNr', `Ćwiczenie ${trSkupienieNr + 1} z ${bloki.length}`), pasek,
    trElement('span', 'trSkupienieGotowe', `${gotowe}/${bloki.length} zapisane`));
  const poprz = trPrzycisk('← Poprzednie', 'trPoprzednie', () => trPrzejdzSkupienie(-1));
  const nast = trPrzycisk('Następne →', 'trNastepne', () => trPrzejdzSkupienie(1));
  poprz.disabled = trSkupienieNr === 0;
  nast.disabled = trSkupienieNr === bloki.length - 1;
  dol.append(poprz, nast);
}

// przejście do innego ćwiczenia zapisuje bieżące (puste serie są pomijane)
async function trPrzejdzSkupienie(o) {
  const bloki = [...document.querySelectorAll('#blokiCw .cwBlok')];
  const b = bloki[trSkupienieNr];
  if (b && b.dataset.zmienione === '1') await zapiszBlok(b, true);
  trSkupienieNr += o;
  trPokazSkupienie();
  const pole = document.querySelector('#blokiCw .cwBlok.trBiezacy .wKg');
  if (pole) pole.focus();
}

// --- tabela serii: wiersz = ćwiczenie, kolumny = serie ---
function trZbudujTabeleSerii() {
  const bloki = el('blokiCw');
  bloki.innerHTML = '';
  if (aktywneCw.length === 0) {
    const info = trElement('p', null, 'Ten trening nie ma jeszcze ćwiczeń. Dodaj pierwsze poniżej.');
    info.id = 'pustyTrening';
    bloki.append(info);
    return;
  }
  const kolumn = Math.max(...aktywneCw.map(c => Math.max(c.serie || 1, (zapisane[c.nazwa] || []).length, 1)));
  const tabela = trElement('table', 'trTabela trTabelaSerii');
  tabela.id = 'trTabelaSerii';
  const glowa = document.createElement('thead');
  const tr = document.createElement('tr');
  const pierwsza = trElement('th', null, 'Ćwiczenie');
  pierwsza.scope = 'col';
  tr.append(pierwsza);
  for (let i = 1; i <= kolumn; i++) {
    const th = trElement('th', 'trSeriaNaglowek', 'Seria ' + i);
    th.scope = 'col';
    tr.append(th);
  }
  const plus = trElement('th', 'trTabPlus');
  const dodaj = trPrzycisk('+ seria', 'trDodajKolumne', trDodajKolumneSerii);
  dodaj.title = 'Dodaj kolumnę serii do wszystkich ćwiczeń';
  plus.append(dodaj);
  const postep = trElement('th', 'trTabAkcje', 'Postęp');
  postep.scope = 'col';
  tr.append(plus, postep);
  glowa.append(tr);
  const cialo = document.createElement('tbody');
  aktywneCw.forEach(c => cialo.append(trWierszTabeliSerii(c, kolumn)));
  tabela.append(glowa, cialo);
  const przewijanie = trElement('div', 'trTabelaPrzewijanie');
  przewijanie.append(tabela);
  bloki.append(przewijanie);
}

function trKomorkaSerii(i, s, prawdziwa, cw) {
  const td = trElement('td', 'trSeriaKom' + (prawdziwa ? ' wiersz' : ''));
  const kg = document.createElement('input');
  kg.type = 'number';
  kg.className = 'wKg';
  kg.step = '0.5';
  kg.min = '0';
  kg.placeholder = 'kg';
  kg.value = s ? s.kg : '';
  kg.setAttribute('aria-label', `${cw}, seria ${i + 1}: kg`);
  const pow = document.createElement('input');
  pow.type = 'number';
  pow.className = 'wPow';
  pow.min = '1';
  pow.placeholder = 'powt.';
  pow.value = s ? s.powtorzenia : '';
  pow.setAttribute('aria-label', `${cw}, seria ${i + 1}: powtórzenia`);
  td.append(kg, trElement('span', 'trRazy', '×'), pow);
  return td;
}

// wiersz ćwiczenia ma klasę cwBlok, więc zapis (zapiszBlok, zapiszWyniki) działa jak w liście
function trWierszTabeliSerii(c, kolumn) {
  const zap = zapisane[c.nazwa] || [];
  const tr = trElement('tr', 'cwBlok');
  tr.dataset.cw = c.nazwa;
  const th = trElement('th', 'trTabCw');
  th.scope = 'row';
  th.append(trElement('span', 'cwNazwa', c.nazwa), trElement('span', 'cwStatus', zap.length ? '✓ zapisane' : ''));
  tr.append(th);
  const ile = Math.max(c.serie || 1, zap.length, 1);
  // kolumny ponad liczbę serii ćwiczenia są zapasowe: liczą się (klasa wiersz) dopiero po wpisaniu czegoś
  for (let i = 0; i < kolumn; i++) tr.append(trKomorkaSerii(i, zap[i], i < ile, c.nazwa));
  tr.append(trElement('td', 'trTabPlus'));
  const akcje = trElement('td', 'trTabAkcje');
  const postep = trElement('span', 'cwPostep');
  postep.append(kropki(0, 0), trElement('span', 'cwLicznik'));
  const zapisz = trPrzycisk('Zapisz', 'trTabZapisz', () => zapiszCwiczenie(tr, zapisz));
  akcje.append(postep, zapisz);
  tr.append(akcje);
  tr.addEventListener('input', e => {
    const kom = e.target.closest('.trSeriaKom');
    if (kom) kom.classList.add('wiersz');
    tr.dataset.zmienione = '1';
    th.querySelector('.cwStatus').textContent = 'niezapisane zmiany';
    odswiezPostep(tr);
  });
  odswiezPostep(tr);
  return tr;
}

function trDodajKolumneSerii() {
  const tabela = el('trTabelaSerii');
  if (!tabela) return;
  const naglowki = tabela.querySelectorAll('thead .trSeriaNaglowek');
  const th = trElement('th', 'trSeriaNaglowek', 'Seria ' + (naglowki.length + 1));
  th.scope = 'col';
  tabela.querySelector('thead .trTabPlus').before(th);
  tabela.querySelectorAll('tbody tr.cwBlok').forEach(r => {
    const n = r.querySelectorAll('.trSeriaKom').length;
    r.querySelector('.trTabPlus').before(trKomorkaSerii(n, null, false, r.dataset.cw));
  });
}

// ===== HISTORIA: lista z wyborem, oś czasu, kalendarz =====
function trPokazHistorie() {
  const lista = trWidoki.historia === 'lista';
  el('trHistoriaWybor').hidden = !lista;
  el('listaSerii').hidden = !lista;
  el('trHistoriaWidok').hidden = lista;
  el('trHistoriaWidok').dataset.widok = trWidoki.historia;
}

async function trRysujHistorie() {
  trPokazHistorie();
  if (trWidoki.historia === 'lista' || !trTreningiDane) return;
  const nr = ++trHistoriaNr;
  const box = el('trHistoriaWidok');
  try {
    if (trWidoki.historia === 'os') await trRysujOs(box, nr);
    else await trRysujKalendarzTreningow(box, nr);
  } catch (e) {
    if (nr !== trHistoriaNr) return;
    box.innerHTML = '';
    box.append(trElement('p', 'trBlad', 'Nie udało się wczytać historii: ' + (e.message || e)));
  }
}

// serie wielu treningów naraz (porcje po 100 treningów i po 1000 wierszy, bo Supabase zwraca maks. 1000)
async function trPobierzSerieTreningow(ids) {
  const brak = ids.filter(id => !trSerieCache[id]);
  for (let i = 0; i < brak.length; i += 100) {
    const czesc = brak.slice(i, i + 100);
    const nowe = {};
    czesc.forEach(id => { nowe[id] = []; });
    for (let od = 0; ; od += 1000) {
      const { data, error } = await db.from('serie')
        .select('id, trening_id, cwiczenie, nr_serii, kg, powtorzenia')
        .in('trening_id', czesc).order('id').range(od, od + 999);
      if (error) throw error;
      data.forEach(s => (nowe[s.trening_id] = nowe[s.trening_id] || []).push(s));
      if (data.length < 1000) break;
    }
    Object.assign(trSerieCache, nowe);
  }
}

// jeden trening w historii: nagłówek (data, nazwa, serie, objętość) i rozwijane ćwiczenia
function trTreningEl(t, otwarty) {
  const serie = trSerieCache[t.id] || [];
  const obj = trObjetosc(serie);
  const aktywny = !!aktywnyTrening && String(aktywnyTrening.id) === String(t.id);
  const div = trElement('div', 'trHistTrening' + (aktywny ? ' otwarty' : ''));
  div.dataset.id = t.id;
  const nag = trPrzycisk('', 'trHistNaglowek', null);
  nag.setAttribute('aria-expanded', otwarty ? 'true' : 'false');
  const strzalka = trElement('span', 'trHistStrzalka', otwarty ? '▾' : '▸');
  strzalka.setAttribute('aria-hidden', 'true');
  nag.append(strzalka, trElement('span', 'trHistData', trKrotkaData(t.data)), trElement('span', 'trHistNazwa', t.nazwa),
    trElement('span', 'trHistMeta', liczbaSerii(serie.length) + (obj ? ' · ' + trLiczba(obj) + ' kg' : '')));

  const sz = trElement('div', 'trHistSzczegoly');
  sz.hidden = !otwarty;
  if (aktywny) sz.append(trElement('p', 'trHistInfo', 'Ten trening jest otwarty wyżej, tam poprawiasz wyniki.'));
  const grupy = {};
  serie.forEach(s => { (grupy[s.cwiczenie] = grupy[s.cwiczenie] || []).push(s); });
  Object.keys(grupy).forEach(cw => {
    const lista = grupy[cw].sort((x, y) => (x.nr_serii ?? x.id) - (y.nr_serii ?? y.id));
    const w = trElement('div', 'trHistCw');
    w.append(trElement('span', 'trHistCwNazwa', cw),
      trElement('span', 'trHistCwSerie', lista.map(s => `${s.kg} × ${s.powtorzenia}`).join(', ')));
    sz.append(w);
  });
  if (serie.length === 0) sz.append(trElement('p', 'trHistInfo', 'Brak zapisanych wyników.'));
  const akcje = trElement('div', 'trHistAkcje');
  const edytuj = trPrzycisk(aktywny ? 'Przejdź do treningu' : 'Kontynuuj / edytuj', 'trHistEdytuj', () => {
    if (aktywny) return el('trAktywny').scrollIntoView({ behavior: 'smooth' });
    el('trWybor').value = String(t.id);
    edytujWybranyTrening();
  });
  const usun = trElement('button', 'btn-usun trHistUsun', 'Usuń trening');
  usun.type = 'button';
  usun.onclick = () => { el('trWybor').value = String(t.id); usunTrening(); };
  akcje.append(edytuj, usun);
  sz.append(akcje);

  nag.onclick = () => {
    const teraz = sz.hidden;
    sz.hidden = !teraz;
    nag.setAttribute('aria-expanded', teraz ? 'true' : 'false');
    strzalka.textContent = teraz ? '▾' : '▸';
    if (teraz) trHistoriaOtwarte.add(t.id); else trHistoriaOtwarte.delete(t.id);
  };
  div.append(nag, sz);
  return div;
}

async function trRysujOs(box, nr) {
  const lista = trTreningiDane.slice(0, trHistoriaIle);
  await trPobierzSerieTreningow(lista.map(t => t.id));
  if (nr !== trHistoriaNr) return;
  box.innerHTML = '';
  if (lista.length === 0) {
    box.append(trElement('p', 'trHistPusto', 'Nie masz jeszcze żadnych treningów.'));
    return;
  }
  const ten = trPoniedzialek(dzisiaj());
  const tygodnie = [];
  lista.forEach(t => {
    const pon = trPoniedzialek(t.data);
    if (!tygodnie.length || tygodnie[tygodnie.length - 1].pon !== pon) tygodnie.push({ pon, treningi: [] });
    tygodnie[tygodnie.length - 1].treningi.push(t);
  });
  tygodnie.forEach(({ pon, treningi }) => {
    const tyg = trRoznicaDni(pon, ten) / 7;
    const tytul = tyg === 0 ? 'Ten tydzień' : tyg === 1 ? 'Poprzedni tydzień'
      : 'Tydzień od ' + trDataZ(pon).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
    const obj = treningi.reduce((s, t) => s + trObjetosc(trSerieCache[t.id] || []), 0);
    const sekcja = trElement('section', 'trHistTydzien');
    const h = trElement('h4', 'trHistTydzienTytul', tytul);
    h.append(trElement('span', 'trHistTydzienMeta',
      ` · ${treningi.length} ${trSlowo(treningi.length, 'trening', 'treningi', 'treningów')}` + (obj ? ` · ${trLiczba(obj)} kg` : '')));
    sekcja.append(h);
    treningi.forEach(t => sekcja.append(trTreningEl(t, trHistoriaOtwarte.has(t.id))));
    box.append(sekcja);
  });
  if (trTreningiDane.length > trHistoriaIle) {
    box.append(trPrzycisk('Pokaż więcej', 'trHistWiecej', () => { trHistoriaIle += 20; trRysujHistorie(); }));
  }
}

async function trRysujKalendarzTreningow(box, nr) {
  if (!trKalMiesiac) trKalMiesiac = dzisiaj().slice(0, 8) + '01';
  const dni = {};
  trTreningiDane.forEach(t => { (dni[t.data] = dni[t.data] || []).push(t); });
  const wybrane = trKalDzien ? (dni[trKalDzien] || []) : [];
  if (wybrane.length) await trPobierzSerieTreningow(wybrane.map(t => t.id));
  if (nr !== trHistoriaNr) return;
  box.innerHTML = '';

  const pierwszy = trDataZ(trKalMiesiac);
  const gora = trElement('div', 'trKalGora');
  const poprz = trPrzycisk('◀', 'trKalPoprzedni', () => trPrzesunKalendarz(-1));
  poprz.setAttribute('aria-label', 'Poprzedni miesiąc');
  const nast = trPrzycisk('▶', 'trKalNastepny', () => trPrzesunKalendarz(1));
  nast.setAttribute('aria-label', 'Następny miesiąc');
  const tytul = trElement('h4', 'trKalTytul', pierwszy.toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' }));
  const wMiesiacu = trTreningiDane.filter(t => t.data.slice(0, 7) === trKalMiesiac.slice(0, 7)).length;
  gora.append(poprz, tytul, nast, trPrzycisk('Dziś', 'trKalDzis', () => {
    trKalMiesiac = dzisiaj().slice(0, 8) + '01';
    trKalDzien = dzisiaj();
    trRysujHistorie();
  }), trElement('span', 'trKalLicznik', `${wMiesiacu} ${trSlowo(wMiesiacu, 'trening', 'treningi', 'treningów')} w miesiącu`));

  const siatka = trElement('div', 'trKalSiatka');
  ['pn', 'wt', 'śr', 'cz', 'pt', 'so', 'nd'].forEach(d => siatka.append(trElement('span', 'trKalNazwaDnia', d)));
  const start = trPoniedzialek(trKalMiesiac);
  const ostatni = new Date(pierwszy.getFullYear(), pierwszy.getMonth() + 1, 0);
  const koniec = trDodajDni(trPoniedzialek(trTekstDaty(ostatni)), 6);
  const dzis = dzisiaj();
  for (let d = start; d <= koniec; d = trDodajDni(d, 1)) {
    const lista = dni[d] || [];
    const data = d;
    const b = trPrzycisk('', 'trKalDzien', () => { trKalDzien = data; trRysujHistorie(); });
    b.dataset.data = d;
    if (d.slice(0, 7) !== trKalMiesiac.slice(0, 7)) b.classList.add('innyMiesiac');
    if (d === dzis) b.classList.add('dzis');
    if (d === trKalDzien) { b.classList.add('wybrany'); b.setAttribute('aria-pressed', 'true'); }
    if (lista.length) b.classList.add('maTrening');
    b.append(trElement('span', 'trKalNumer', String(trDataZ(d).getDate())),
      trElement('span', 'trKalKropki', '●'.repeat(Math.min(lista.length, 3))));
    b.setAttribute('aria-label', trDataZ(d).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
      + (lista.length ? `: ${lista.length} ${trSlowo(lista.length, 'trening', 'treningi', 'treningów')}` : ''));
    siatka.append(b);
  }
  box.append(gora, siatka);

  if (trKalDzien) {
    const panel = trElement('div', 'trKalWybrany');
    panel.append(trElement('h4', 'trKalWybranyTytul',
      trDataZ(trKalDzien).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })));
    if (wybrane.length === 0) panel.append(trElement('p', 'trHistPusto', 'Tego dnia nie było treningu.'));
    wybrane.forEach(t => panel.append(trTreningEl(t, true)));
    box.append(panel);
  } else {
    box.append(trElement('p', 'trHistPusto', 'Kliknij dzień z kropką, żeby zobaczyć trening.'));
  }
}

function trPrzesunKalendarz(o) {
  const d = trDataZ(trKalMiesiac);
  trKalMiesiac = trTekstDaty(new Date(d.getFullYear(), d.getMonth() + o, 1));
  trRysujHistorie();
}

// ===== STATYSTYKI: wykresy, kafelki, rekordy, siatka wykresów =====
function trRysujStatyWidok() {
  const w = trWidoki.staty;
  el('trStaty').dataset.widok = w;
  const wykresy = w === 'wykresy' || w === 'kafelki';
  el('trStatyKafelki').hidden = w !== 'kafelki';
  el('trStatyCw').hidden = !wykresy;
  el('trStatyWszystkie').hidden = !wykresy;
  el('trRekordy').hidden = w !== 'rekordy';
  el('trSiatka').hidden = w !== 'siatka';
  if (w !== 'siatka') trZniszczSiatke();
  if (!trSerieStat) return;
  if (w === 'kafelki') trRysujKafelki();
  if (w === 'rekordy') trRysujRekordy();
  if (w === 'siatka') trRysujSiatke();
}

// dla każdego ćwiczenia: najlepszy szacowany max (e1RM), seria i dzień rekordu, progres
function trRekordyCwiczen() {
  const r = {};
  (trSerieStat || []).forEach(s => {
    const d = s.treningi && s.treningi.data;
    if (!d) return;
    const e = e1rm(s.kg, s.powtorzenia);
    const x = r[s.cwiczenie] || (r[s.cwiczenie] = { cw: s.cwiczenie, e1rm: 0, kg: 0, powt: 0, data: null, dni: {} });
    x.dni[d] = Math.max(x.dni[d] || 0, e);
    if (e > x.e1rm || (e === x.e1rm && d < x.data)) { x.e1rm = e; x.kg = s.kg; x.powt = s.powtorzenia; x.data = d; }
  });
  return Object.values(r).map(x => {
    const dni = Object.keys(x.dni).sort();
    const start = x.dni[dni[0]];
    const teraz = x.dni[dni[dni.length - 1]];
    return Object.assign(x, {
      pierwszyDzien: dni[0],
      liczbaDni: dni.length,
      progres: dni.length >= 2 ? Math.round((teraz - start) / start * 1000) / 10 : null,
      e1rm: Math.round(x.e1rm * 10) / 10
    });
  });
}

function trKafel(liczba, opis, klasa) {
  const k = trElement('div', 'trKafel' + (klasa ? ' ' + klasa : ''));
  k.append(trElement('div', 'trKafelLiczba', liczba), trElement('div', 'trKafelOpis', opis));
  return k;
}

function trRysujKafelki() {
  const box = el('trStatyKafelki');
  box.innerHTML = '';
  const dzis = dzisiaj();
  const pon = trPoniedzialek(dzis);
  const daty = (trTreningiDane || []).map(t => t.data).filter(d => d <= dzis);
  const wTyg = daty.filter(d => d >= pon).length;
  const wMies = daty.filter(d => d.slice(0, 7) === dzis.slice(0, 7)).length;
  // tygodnie z rzędu z co najmniej jednym treningiem (bieżący tydzień bez treningu jeszcze nie przerywa)
  const tygodnie = new Set(daty.map(trPoniedzialek));
  let seria = 0;
  let t = tygodnie.has(pon) ? pon : trDodajDni(pon, -7);
  while (tygodnie.has(t)) { seria++; t = trDodajDni(t, -7); }
  const obj = trObjetosc((trSerieStat || []).filter(s => s.treningi && s.treningi.data >= pon && s.treningi.data <= dzis));
  const od30 = trDodajDni(dzis, -30);
  const rekordy = trRekordyCwiczen().filter(x => x.data >= od30 && x.data !== x.pierwszyDzien).length;
  box.append(
    trKafel(wTyg, trSlowo(wTyg, 'trening', 'treningi', 'treningów') + ' w tym tygodniu'),
    trKafel(wMies, trSlowo(wMies, 'trening', 'treningi', 'treningów') + ' w tym miesiącu'),
    trKafel(seria, trSlowo(seria, 'tydzień', 'tygodnie', 'tygodni') + ' z rzędu'),
    trKafel(trLiczba(obj), 'kg objętości w tym tygodniu'),
    trKafel(rekordy, trSlowo(rekordy, 'rekord', 'rekordy', 'rekordów') + ' w 30 dni', rekordy ? 'trKafelRekord' : ''));
}

function trRysujRekordy() {
  const box = el('trRekordy');
  box.innerHTML = '';
  const gora = trElement('div', 'trRekordyGora');
  gora.append(trElement('h3', null, 'Rekordy ćwiczeń'), trPrzycisk('Odśwież', 'trOdswiezStaty', wczytajStaty));
  box.append(gora);
  const dane = trRekordyCwiczen();
  if (dane.length === 0) {
    box.append(trElement('p', 'trPusto', 'Brak danych. Zapisz kilka treningów z ciężarem.'));
    return;
  }
  const tabela = trElement('table', 'trTabela trRekordyTabela');
  tabela.id = 'trRekordyTabela';
  const glowa = document.createElement('thead');
  const tr = document.createElement('tr');
  [['cw', 'Ćwiczenie'], ['e1rm', 'e1RM (kg)'], ['kg', 'Najlepsza seria'], ['data', 'Data'], ['progres', 'Progres']]
    .forEach(([k, t]) => tr.append(trNaglowekSortu(t, k, trRekordySort, trRysujRekordy, k === 'cw' ? null : 'trLiczbaKol')));
  glowa.append(tr);
  const cialo = document.createElement('tbody');
  const posortowane = trRekordySort.kol ? trSortuj(dane, trRekordySort) : dane.sort((a, b) => a.cw.localeCompare(b.cw, 'pl'));
  posortowane.forEach(x => {
    const r = trElement('tr', 'trRekordWiersz');
    r.dataset.cw = x.cw;
    const nazwa = document.createElement('td');
    nazwa.append(trPrzycisk(x.cw, 'trRekordCw', () => trPokazWykres(x.cw)));
    const progres = trElement('td', 'trLiczbaKol trProgres' + (x.progres > 0 ? ' wzrost' : x.progres < 0 ? ' spadek' : ''),
      x.progres === null ? '–' : (x.progres > 0 ? '+' : '') + String(x.progres).replace('.', ',') + '%');
    r.append(nazwa, trElement('td', 'trLiczbaKol', String(x.e1rm).replace('.', ',')),
      trElement('td', 'trLiczbaKol', `${x.kg} × ${x.powt}`),
      trElement('td', 'trLiczbaKol trData', trDataZ(x.data).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' })),
      progres);
    trKlikOtwiera(r, () => trPokazWykres(x.cw));
    cialo.append(r);
  });
  tabela.append(glowa, cialo);
  const przewijanie = trElement('div', 'trTabelaPrzewijanie');
  przewijanie.append(tabela);
  box.append(przewijanie);
}

function trZniszczSiatke() {
  trWykresySiatki.forEach(w => w.destroy());
  trWykresySiatki = [];
}

function trRysujSiatke() {
  trZniszczSiatke();
  const box = el('trSiatka');
  box.innerHTML = '';
  const gora = trElement('div', 'trRekordyGora');
  gora.append(trElement('h3', null, 'Wszystkie ćwiczenia'), trPrzycisk('Odśwież', 'trOdswiezStaty', wczytajStaty));
  box.append(gora);
  const nazwy = Object.keys(statDane).sort((a, b) => a.localeCompare(b, 'pl'));
  if (nazwy.length === 0) {
    box.append(trElement('p', 'trPusto', 'Brak danych. Zapisz kilka treningów z ciężarem.'));
    return;
  }
  const siatka = trElement('div', 'trSiatkaWykresow');
  box.append(siatka);
  nazwy.forEach(cw => {
    const dni = Object.keys(statDane[cw]).sort();
    const wart = dni.map(d => Math.round(statDane[cw][d] * 10) / 10);
    const zmiana = wart.length >= 2 ? Math.round((wart[wart.length - 1] - wart[0]) / wart[0] * 1000) / 10 : null;
    const karta = trPrzycisk('', 'trWykresKarta', () => trPokazWykres(cw));
    karta.dataset.cw = cw;
    karta.setAttribute('aria-label', `${cw}: pokaż duży wykres`);
    const g = trElement('span', 'trWykresGora');
    g.append(trElement('span', 'trWykresNazwa', cw),
      trElement('span', 'trWykresZmiana' + (zmiana > 0 ? ' wzrost' : zmiana < 0 ? ' spadek' : ''),
        zmiana === null ? '1 trening' : (zmiana > 0 ? '+' : '') + String(zmiana).replace('.', ',') + '%'));
    const pudelko = trElement('span', 'trWykresPudelko');
    const canvas = document.createElement('canvas');
    pudelko.append(canvas);
    karta.append(g, pudelko);
    siatka.append(karta);
    trWykresySiatki.push(new Chart(canvas, {
      type: 'line',
      data: { labels: dni, datasets: [{ data: wart, tension: 0.3, fill: true, pointRadius: 0, borderWidth: 2,
        borderColor: '#A7A7E1', backgroundColor: 'rgba(167, 167, 225, 0.15)' }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, events: [],
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } }
      }
    }));
  });
}

// klik w ćwiczenie (rekordy, siatka): duży wykres tego ćwiczenia
function trPokazWykres(cw) {
  el('statCw').value = cw;
  trUstawWidok('staty', 'wykresy');
  rysujStaty();
  if (el('trStatyCw').scrollIntoView) el('trStatyCw').scrollIntoView({ block: 'start' });
}

// ===== NOWE OSIĄGI: lista albo karty, filtr Wszyscy / Tylko moje =====
function trRysujOsiagi() {
  const ul = el('listaOsiagow');
  const karty = el('osiagiKarty');
  if (!ul || !karty) return;
  ul.innerHTML = '';
  karty.innerHTML = '';
  document.querySelectorAll('.osiagiFiltrBtn').forEach(b =>
    b.setAttribute('aria-pressed', b.dataset.filtr === trOsiagiFiltr ? 'true' : 'false'));
  const lista = trWidoki.osiagi === 'lista';
  ul.hidden = !lista;
  karty.hidden = lista;
  if (!trOsiagiDane) return;
  const dane = trOsiagiFiltr === 'moje'
    ? trOsiagiDane.filter(o => String(o.user_id) === String(mojeId))
    : trOsiagiDane;
  if (dane.length === 0) {
    (lista ? ul : karty).textContent = trOsiagiFiltr === 'moje'
      ? 'Nie masz jeszcze opublikowanych osiągów.' + (zgodaOsiagi ? '' : ' Pokazują się dopiero po zgodzie powyżej.')
      : 'Na razie brak osiągów do pokazania.';
    return;
  }
  dane.forEach(o => {
    const data = new Date(o.created_at).toLocaleDateString('pl-PL');
    if (lista) {
      ul.appendChild(trElement('li', 'osiag',
        `${o.nazwa} – ${o.cwiczenie}: +${o.procent}% (szacowany max ${o.poprzedni} → ${o.nowy} kg) · ${data}`));
      return;
    }
    const k = trElement('div', 'osiagKarta' + (String(o.user_id) === String(mojeId) ? ' moj' : ''));
    k.append(trElement('div', 'osiagProcent', '+' + String(o.procent).replace('.', ',') + '%'),
      trElement('div', 'osiagKto', o.nazwa),
      trElement('div', 'osiagCw', o.cwiczenie),
      trElement('div', 'osiagKg', `${o.poprzedni} → ${o.nowy} kg`),
      trElement('div', 'osiagData', data));
    karty.append(k);
  });
}

// ===== PULPIT TRENINGU (układ „Pulpit treningu”): skrót wszystkich podstron =====
function trBlokPulpitu(klucz, tytul, zakladka) {
  const s = trElement('section', 'trPulpitBlok');
  s.dataset.blok = klucz;
  const g = trElement('div', 'trPulpitGora');
  g.append(trElement('h3', 'trPulpitTytul', tytul));
  if (zakladka) g.append(trPrzycisk('Otwórz →', 'trPulpitIdz', () => trIdzDoZakladki(zakladka)));
  s.append(g);
  return s;
}

function trIdzDoZakladki(zakladka, cel) {
  pokazTr(zakladka);
  const e = el(cel || zakladka);
  if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function trBlokDzis() {
  const s = trBlokPulpitu('dzis', 'Dziś', null);
  if (aktywnyTrening) {
    const zap = aktywneCw.filter(c => (zapisane[c.nazwa] || []).length).length;
    const pasek = document.createElement('progress');
    pasek.className = 'trPulpitPasek';
    pasek.max = Math.max(aktywneCw.length, 1);
    pasek.value = zap;
    s.append(trElement('p', 'trPulpitDuzy', aktywnyTrening.nazwa),
      trElement('p', 'trPulpitOpis', `${zap}/${aktywneCw.length} ${trSlowo(aktywneCw.length, 'ćwiczenie', 'ćwiczenia', 'ćwiczeń')} zapisane`),
      pasek, trPrzycisk('Przejdź do treningu →', 'trPulpitAkcja', () => trIdzDoZakladki('trSesja', 'trAktywny')));
    return s;
  }
  const dzis = (trTreningiDane || []).filter(t => t.data === dzisiaj());
  if (dzis.length) {
    s.append(trElement('p', 'trPulpitDuzy', dzis[0].nazwa), trElement('p', 'trPulpitOpis', 'Zaczęty dziś, teraz zamknięty.'),
      trPrzycisk('Kontynuuj →', 'trPulpitAkcja', async () => {
        pokazTr('trSesja');
        el('trWybor').value = String(dzis[0].id);
        await edytujWybranyTrening();
      }));
    return s;
  }
  s.append(trElement('p', 'trPulpitOpis', 'Dziś jeszcze bez treningu. Zacznij z planu obok albo wolny trening.'),
    trPrzycisk('Wolny trening', 'trPulpitAkcja', () => {
      pokazTr('trSesja');
      if (trUklad === 'okienko') trOtworzOkno('formularz');
      else el('trNazwa').focus();
    }));
  return s;
}

function trBlokPlany() {
  const s = trBlokPulpitu('plany', 'Plany', 'trPlany');
  if (!trPlanyDane) { s.append(trElement('p', 'trPulpitOpis', 'Wczytywanie…')); return s; }
  if (trPlanyDane.length === 0) {
    s.append(trElement('p', 'trPulpitOpis', 'Nie masz jeszcze planów.'));
    return s;
  }
  const lista = trElement('div', 'trPulpitPlany');
  trPlanyDane.slice(0, 6).forEach(p => lista.append(trStartPlanuBtn(p, '▶ ' + p.nazwa)));
  s.append(lista);
  if (trPlanyDane.length > 6) s.append(trElement('p', 'trPulpitOpis', `i jeszcze ${trPlanyDane.length - 6}`));
  return s;
}

function trBlokStaty() {
  const s = trBlokPulpitu('staty', 'Statystyki', 'trStaty');
  const dzis = dzisiaj();
  const pon = trPoniedzialek(dzis);
  const daty = (trTreningiDane || []).map(t => t.data).filter(d => d <= dzis);
  const wTyg = daty.filter(d => d >= pon).length;
  const wMies = daty.filter(d => d.slice(0, 7) === dzis.slice(0, 7)).length;
  s.append(trElement('p', 'trPulpitOpis',
    `${wTyg} ${trSlowo(wTyg, 'trening', 'treningi', 'treningów')} w tym tygodniu · ${wMies} w tym miesiącu`));
  // słupki: treningi w 8 ostatnich tygodniach (CSS, bez Chart.js)
  const tygodnie = [];
  for (let i = 7; i >= 0; i--) {
    const od = trDodajDni(pon, -7 * i);
    const doDnia = trDodajDni(od, 7);
    tygodnie.push({ od, ile: daty.filter(d => d >= od && d < doDnia).length });
  }
  const max = Math.max(1, ...tygodnie.map(t => t.ile));
  const slupki = trElement('div', 'trSlupki');
  slupki.setAttribute('role', 'img');
  slupki.setAttribute('aria-label', 'Treningi w ostatnich 8 tygodniach: ' + tygodnie.map(t => t.ile).join(', '));
  tygodnie.forEach(t => {
    const kol = trElement('div', 'trSlupekKol');
    const slupek = trElement('span', 'trSlupek' + (t.ile ? '' : ' zero'));
    slupek.style.height = Math.round(t.ile / max * 100) + '%';
    slupek.title = `Tydzień od ${trDataZ(t.od).toLocaleDateString('pl-PL')}: ${t.ile}`;
    kol.append(trElement('span', 'trSlupekLiczba', t.ile || ''), slupek,
      trElement('span', 'trSlupekPodpis', trDataZ(t.od).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' })));
    slupki.append(kol);
  });
  s.append(slupki);
  return s;
}

function trBlokOsiagi() {
  const s = trBlokPulpitu('osiagi', 'Nowe osiągi', 'trOsiagi');
  if (!trOsiagiDane) { s.append(trElement('p', 'trPulpitOpis', 'Wczytywanie…')); return s; }
  if (trOsiagiDane.length === 0) { s.append(trElement('p', 'trPulpitOpis', 'Na razie brak osiągów.')); return s; }
  const ul = trElement('ul', 'trPulpitOsiagi');
  trOsiagiDane.slice(0, 3).forEach(o => {
    const li = trElement('li');
    li.append(trElement('b', 'osiagProcent', '+' + String(o.procent).replace('.', ',') + '%'), ` ${o.nazwa} · ${o.cwiczenie}`);
    ul.append(li);
  });
  s.append(ul);
  return s;
}

function trRysujPulpit() {
  const box = el('trPulpit');
  if (!box) return;
  box.hidden = trUklad !== 'pulpit';
  if (trUklad !== 'pulpit') return;
  box.innerHTML = '';
  box.append(trBlokDzis(), trBlokPlany(), trBlokStaty(), trBlokOsiagi());
  // osiągi dla pulpitu, gdy zakładka Nowe osiągi jeszcze ich nie wczytała
  if (trOsiagiDane === null && !trOsiagiPulpitPobrane) {
    trOsiagiPulpitPobrane = true;
    db.from('osiagi').select('*').order('created_at', { ascending: false }).limit(30).then(({ data, error }) => {
      if (!error && data && trOsiagiDane === null) { trOsiagiDane = data; trRysujPulpit(); }
    });
  }
}

// ===== start: pasek, menu, okienko, skróty klawiszowe =====
(function () {
  const trening = el('trening');
  if (!trening || !el('trPasek')) return;
  trening.dataset.uklad = trUklad;
  el('trPulpit').hidden = trUklad !== 'pulpit';
  el('trWidokBtn').onclick = () => trOtworzMenu('widok');
  el('trUkladBtn').onclick = () => trOtworzMenu('uklad');
  el('trWidokMenu').addEventListener('keydown', trKlawiszeMenu);
  el('trUkladMenu').addEventListener('keydown', trKlawiszeMenu);
  document.addEventListener('click', e => {
    if (trOtwarteMenu && !e.target.closest('.trMenuBox')) trZamknijMenu();
  });
  el('trNowyBtn').onclick = () => trOtworzOkno('formularz');
  const okno = el('trOkno');
  el('trOknoZamknij').onclick = trZamknijOkno;
  okno.addEventListener('close', trPoZamknieciuOkna);
  okno.addEventListener('click', e => { if (e.target === okno) trZamknijOkno(); });   // klik w tło
  // Enter w polu nazwy tworzy plan / zaczyna wolny trening
  el('planNazwa').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); dodajPlan(); } });
  el('trNazwa').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); dodajTrening(); } });
  document.querySelectorAll('.osiagiFiltrBtn').forEach(b => {
    b.onclick = () => { trOsiagiFiltr = b.dataset.filtr; trRysujOsiagi(); };
  });
  // zmiana szerokości okna włącza lub wyłącza panel obok listy w układzie „Dwie kolumny”
  const zmiana = () => { if (trPlanyDane) trRysujPlany(); };
  if (TR_SZEROKI.addEventListener) TR_SZEROKI.addEventListener('change', zmiana);
  else if (TR_SZEROKI.addListener) TR_SZEROKI.addListener(zmiana);
  el('formularzSerii').dataset.widok = trWidoki.trening;
  trPokazHistorie();
  trRysujStatyWidok();
  trRysujOsiagi();
  trUstawIkonyPaska();
})();

// ===== dopasowanie układu z app.html (sam HTML zostaje bez zmian) =====
(function () {
  // przycisk powrotu do treningu obok listy historii
  const wybor = document.getElementById('trWybor');
  if (wybor && !document.getElementById('edytujTrening')) {
    const b = document.createElement('button');
    b.id = 'edytujTrening';
    b.className = 'btn';
    b.textContent = 'Kontynuuj / edytuj trening';
    b.onclick = edytujWybranyTrening;
    wybor.after(' ', b);
  }
  // stary wiersz ręcznego dodawania serii jest zbędny: ćwiczenia poprawia się w otwartym treningu
  const serCw = document.getElementById('serCw');
  if (serCw && serCw.closest('p')) serCw.closest('p').hidden = true;
  // nowe nazwy
  const zapisz = document.getElementById('zapiszWyniki');
  if (zapisz) zapisz.textContent = 'Zapisz wszystkie ćwiczenia';
  document.querySelectorAll('#trSesja h3').forEach(h => {
    if (h.textContent.trim() === 'Historia i wolne serie') h.textContent = 'Historia treningów';
  });
})();

// przycisk "Usuń trening" jest w app.html, klasa dodawana tutaj
document.querySelectorAll('button[onclick="usunTrening()"]').forEach(b => b.classList.add('btn-usun'));

// pozostałe przyciski z app.html w sekcji Trening dostają klasę btn
document.querySelectorAll('#trening button:not(.btn-usun)').forEach(b => b.classList.add('btn'));

// ===== automatyczne wczytanie po zalogowaniu =====
// działa niezależnie od app.js: gdy #aplikacja zostaje odkryta (po zalogowaniu),
// plany i treningi ładują się same
(function () {
  const app = document.getElementById('aplikacja');
  if (!app) return;
  let wczytano = false;
  function sprobuj() {
    if (!wczytano && !app.hidden && app.style.display !== 'none') {
      wczytano = true;
      wczytajTrening();
    }
  }
  new MutationObserver(sprobuj).observe(app, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
  sprobuj(); // na wypadek, gdyby aplikacja była już widoczna
})();
