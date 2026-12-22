// ===== KATEGORIE: lista podpowiedzi pod polem (wspólna dla wszystkich sekcji) =====
// Pod polem kategorii rozwija się lista istniejących kategorii (jak autouzupełnianie),
// tylko gdy jakieś są. Klik w pole, pisanie albo ↓ otwiera; ↑/↓ wybierają, Enter albo klik
// dopisuje, Esc zamyka. Nową kategorię wpisuje się normalnie.
// Użycie: katPodepnij('idPola', () => ['praca', 'dom'], { wiele: true })
//   wiele: true  = kilka kategorii oddzielonych , ; #  (Zadania, Linki, Hasła)
//   wiele: false = jedna kategoria (Kalendarz)

const KAT_MAX_POZYCJI = 50;   // więcej się nie pokazuje (pisanie zawęża listę)
let katNr = 0;

// małe litery, bez polskich znaków (do porównywania)
function katNormalizuj(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').trim();
}

// pole „praca, do” -> { wpisane: ['praca'], fraza: 'do', poczatek: 'praca, ' }
function katRozbij(wartosc, wiele) {
  if (!wiele) return { wpisane: [], fraza: wartosc.replace(/^#+/, ''), poczatek: '' };
  const m = wartosc.match(/^(.*[,;#])?\s*([^,;#]*)$/);
  const poczatek = (m && m[1]) || '';
  const fraza = (m && m[2]) || '';
  const wpisane = poczatek.split(/[,;#]+/).map((k) => katNormalizuj(k)).filter(Boolean);
  return { wpisane, fraza, poczatek };
}

function katPodepnij(poleId, zrodlo, opcje) {
  const pole = document.getElementById(poleId);
  if (!pole) { console.error('Brak pola kategorii #' + poleId); return; }
  const wiele = !opcje || opcje.wiele !== false;

  const lista = document.createElement('ul');
  lista.className = 'katLista';
  lista.id = poleId + 'Lista';
  lista.setAttribute('role', 'listbox');
  lista.setAttribute('aria-label', 'Istniejące kategorie');
  lista.hidden = true;
  pole.after(lista);   // w tym samym rodzicu, więc działa też w okienkach <dialog>

  pole.setAttribute('role', 'combobox');
  pole.setAttribute('aria-autocomplete', 'list');
  pole.setAttribute('aria-expanded', 'false');
  pole.setAttribute('aria-controls', lista.id);
  pole.setAttribute('autocomplete', 'off');
  if (pole.hasAttribute('list')) pole.removeAttribute('list');   // zamiast <datalist> przeglądarki

  let pozycje = [];
  let aktywna = -1;
  let frazaWpisana = false;   // ostatnie słowo pola uznane za gotową kategorię (patrz otworz)

  function ustawAktywna(i) {
    aktywna = i;
    [...lista.children].forEach((li, j) => {
      const tak = j === i;
      li.classList.toggle('aktywna', tak);
      li.setAttribute('aria-selected', tak ? 'true' : 'false');
      if (tak) li.scrollIntoView({ block: 'nearest' });
    });
    if (i >= 0 && lista.children[i]) pole.setAttribute('aria-activedescendant', lista.children[i].id);
    else pole.removeAttribute('aria-activedescendant');
  }

  // lista „przyklejona” pod polem (position: fixed, żeby nie ucinały jej okienka z przewijaniem)
  function ustawPolozenie() {
    const r = pole.getBoundingClientRect();
    const dol = window.innerHeight - r.bottom;
    lista.style.left = Math.round(r.left) + 'px';
    lista.style.minWidth = Math.round(r.width) + 'px';
    if (dol < 160 && r.top > dol) {   // brak miejsca pod polem: nad nim
      lista.style.top = 'auto';
      lista.style.bottom = Math.round(window.innerHeight - r.top + 2) + 'px';
      lista.style.maxHeight = Math.max(80, Math.min(240, r.top - 8)) + 'px';
    } else {
      lista.style.bottom = 'auto';
      lista.style.top = Math.round(r.bottom + 2) + 'px';
      lista.style.maxHeight = Math.max(80, Math.min(240, dol - 8)) + 'px';
    }
  }

  function zamknij() {
    if (lista.hidden) return;
    lista.hidden = true;
    pole.setAttribute('aria-expanded', 'false');
    pole.removeAttribute('aria-activedescendant');
    aktywna = -1;
  }

  // zWejscia: otwarcie przy wejściu w pole (fokus, klik), a nie przy pisaniu; wtedy ostatnie słowo,
  // które jest całą istniejącą kategorią (np. wczytane do edycji „praca, dom”), liczy się jako wpisane
  function otworz(zWejscia) {
    let wszystkie = [];
    try { wszystkie = (zrodlo() || []).filter(Boolean); } catch (e) { wszystkie = []; }
    const { wpisane, fraza } = katRozbij(pole.value, wiele);
    let szukane = katNormalizuj(fraza);
    frazaWpisana = false;
    if (wiele && zWejscia === true && szukane && wszystkie.some((k) => katNormalizuj(k) === szukane)) {
      wpisane.push(szukane);
      szukane = '';
      frazaWpisana = true;
    }
    const wolne = wszystkie.filter((k) => !wpisane.includes(katNormalizuj(k)));
    // najpierw zaczynające się od wpisanego tekstu, potem zawierające go
    pozycje = szukane
      ? [...wolne.filter((k) => katNormalizuj(k).startsWith(szukane)),
         ...wolne.filter((k) => !katNormalizuj(k).startsWith(szukane) && katNormalizuj(k).includes(szukane))]
      : wolne;
    // jedna kategoria (kalendarz): wpisana dokładnie istniejąca nie potrzebuje listy
    if (!wiele && pozycje.length === 1 && katNormalizuj(pozycje[0]) === szukane) pozycje = [];
    pozycje = pozycje.slice(0, KAT_MAX_POZYCJI);
    if (!pozycje.length) { zamknij(); return; }

    lista.replaceChildren();
    pozycje.forEach((k, i) => {
      const li = document.createElement('li');
      li.className = 'katPozycja';
      li.id = lista.id + '-' + (++katNr);
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.dataset.kat = k;
      li.textContent = k;
      li.addEventListener('mousedown', (e) => e.preventDefault());   // pole nie traci fokusu
      li.addEventListener('click', () => wybierz(i));
      lista.append(li);
    });
    lista.hidden = false;
    pole.setAttribute('aria-expanded', 'true');
    ustawPolozenie();
    // z wpisanym tekstem pierwsza pasująca od razu podświetlona (Enter ją dopisuje);
    // przy pustej frazie nic, więc Enter działa jak wcześniej (dodaje / zapisuje)
    ustawAktywna(szukane ? 0 : -1);
  }

  function wybierz(i) {
    const k = pozycje[i];
    if (k === undefined) return;
    if (wiele) {
      const { poczatek, fraza } = katRozbij(pole.value, true);
      let przed = poczatek ? poczatek.replace(/\s*$/, '') + ' ' : '';
      if (frazaWpisana && fraza.trim()) przed += fraza.trim() + ', ';   // np. „praca” + wybrane „dom”
      pole.value = przed + k + ', ';
    } else {
      pole.value = k;
    }
    pole.dispatchEvent(new Event('input', { bubbles: true }));   // moduły i lista widzą zmianę
    pole.focus();
    const koniec = pole.value.length;
    try { pole.setSelectionRange(koniec, koniec); } catch (e) { /* np. type=search */ }
    if (wiele) otworz(); else zamknij();
  }

  pole.addEventListener('focus', () => otworz(true));
  pole.addEventListener('click', () => { if (lista.hidden) otworz(true); });
  pole.addEventListener('input', () => otworz(false));
  pole.addEventListener('blur', zamknij);
  pole.addEventListener('keydown', (e) => {
    const otwarta = !lista.hidden;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!otwarta) { otworz(); if (!lista.hidden) ustawAktywna(0); return; }
      ustawAktywna((aktywna + 1) % pozycje.length);
    } else if (e.key === 'ArrowUp' && otwarta) {
      e.preventDefault();
      ustawAktywna(aktywna <= 0 ? pozycje.length - 1 : aktywna - 1);
    } else if (e.key === 'Enter' && otwarta && aktywna >= 0 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();   // Enter wybiera kategorię, nie dodaje / nie zapisuje
      wybierz(aktywna);
    } else if (e.key === 'Escape' && otwarta) {
      e.preventDefault();      // nie zamyka okienka <dialog> ani edycji
      e.stopImmediatePropagation();
      zamknij();
    } else if (e.key === 'Tab') {
      zamknij();
    }
  }, true);   // faza przechwytywania: przed obsługą Enter/Esc z modułów na tym samym polu
  // przewinięcie strony albo okienka i zmiana rozmiaru: lista idzie za polem
  window.addEventListener('scroll', () => { if (!lista.hidden) ustawPolozenie(); }, true);
  window.addEventListener('resize', () => { if (!lista.hidden) ustawPolozenie(); });
}
