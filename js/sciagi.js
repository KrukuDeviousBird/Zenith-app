// ===== NAUKA: ściągi =====
// Ściąga to tekst z prostym formatowaniem, zamieniany na elementy DOM (bez innerHTML, więc bezpiecznie):
//   # Nagłówek            -> zwijana sekcja
//   ## Podtytuł           -> podtytuł w sekcji
//   - punkt               -> lista
//   pojęcie :: definicja  -> para (definicja zakrywana w trybie zasłony)
//   | a | b |             -> tabela (pierwszy wiersz to nagłówek, "|---|" jest pomijany)
//   **tekst**             -> pogrubienie
//   ==tekst==             -> fragment zakrywany w trybie zasłony
//   `wzór`                -> wzór / kod
// Trzy widoki w #naSciagi: lista (#scLista), podgląd (#scWidok), edytor (#scEdycja).

let sciagiLista = [];
let scOtwarta = null;     // id otwartej ściągi
let scEdytowana = null;   // id edytowanej ściągi albo 'nowa'
let scZmiany = false;     // niezapisane zmiany w edytorze
let scZaslona = false;    // tryb zasłony (pamiętany między ściągami)

const SC_SYMBOLE = '² ³ ½ √ π ∞ ≤ ≥ ≠ ≈ ± × ÷ · ∫ ∑ Δ α β γ λ μ ω ° → ⇒ ⇔ ∈ ∉ ⊂ ∪ ∩ ∅'.split(' ');

// [etykieta, tekst przed zaznaczeniem, tekst po zaznaczeniu]
const SC_FORMAT = [
  ['# Nagłówek', '\n# ', ''],
  ['- Punkt', '\n- ', ''],
  ['pojęcie :: definicja', ' :: ', ''],
  ['**Pogrubienie**', '**', '**'],
  ['==Ukryte==', '==', '=='],
  ['`Wzór`', '`', '`'],
  ['Tabela', '\n| kolumna 1 | kolumna 2 |\n|---|---|\n| ', ' |  |\n']
];

const SC_SZABLONY = {
  slowka: '# Słówka\n| słowo | tłumaczenie |\n|---|---|\n| apple | jabłko |\n| house | dom |\n\n# Zwroty\n- How are you? :: Jak się masz?\n',
  wzory: '# Wzory\n- pole koła :: `P = πr²`\n- obwód koła :: `L = 2πr`\n- twierdzenie Pitagorasa :: `a² + b² = c²`\n\n## Uwagi\n- ...\n',
  daty: '# Daty\n| data | wydarzenie |\n|---|---|\n| 966 | chrzest Polski |\n| 1410 | bitwa pod Grunwaldem |\n',
  definicje: '# Pojęcia\n- pojęcie :: definicja\n- pojęcie :: definicja\n',
  gramatyka: '# Reguła\n**Kiedy używamy:** ...\n- zdanie twierdzące :: ...\n- zdanie przeczące :: ...\n- pytanie :: ...\n\n## Przykłady\n- ...\n'
};

// ===================== LISTA =====================

async function wczytajSciagi() {
  const { data, error } = await db.from('sciagi').select('*').eq('user_id', mojeId).order('updated_at', { ascending: false });   // tylko moje
  if (error) return alert('Błąd: ' + error.message);
  sciagiLista = data;
  odswiezFiltrTagow();
  rysujListeSciag();
  if (el('scWidok').hidden && el('scEdycja').hidden) el('scLista').hidden = false;
}

// "matura, wzory #fizyka" -> ['#matura', '#wzory', '#fizyka']
function tagiSciagi(s) {
  return [...new Set((s.tagi || '').split(/[\s,]+/).filter((t) => t && t !== '#')
    .map((t) => (t.startsWith('#') ? t : '#' + t).toLowerCase()))];
}

function odswiezFiltrTagow() {
  const sel = el('scFiltrTag');
  const stara = sel.value;
  const tagi = [...new Set(sciagiLista.flatMap(tagiSciagi))].sort((a, b) => a.localeCompare(b, 'pl'));
  sel.replaceChildren(new Option('Wszystkie tagi', ''), ...tagi.map((t) => new Option(t, t)));
  sel.value = stara;
  if (sel.value !== stara) sel.value = '';
}

function rysujListeSciag() {
  const szukaj = nNormalizuj(el('scSzukaj').value);
  const przedmiot = el('scFiltrPrzedmiot').value;
  const tag = el('scFiltrTag').value;

  const lista = sciagiLista
    .filter((s) => (!przedmiot || String(s.przedmiot_id) === przedmiot) &&
      (!tag || tagiSciagi(s).includes(tag)) &&
      (!szukaj || nNormalizuj([s.tytul, s.tresc, s.tagi, nazwaPrzedmiotu(s.przedmiot_id)].join(' ')).includes(szukaj)))
    .sort((a, b) => (b.przypieta - a.przypieta) || String(b.updated_at).localeCompare(String(a.updated_at)));

  const box = el('listaSciag');
  box.replaceChildren();
  if (sciagiLista.length === 0) { box.textContent = 'Nie masz jeszcze ściąg. Kliknij „Nowa ściąga”.'; return; }
  if (lista.length === 0) { box.textContent = 'Nic nie pasuje do wyszukiwania.'; return; }

  lista.forEach((s) => {
    const w = nEl('div', 'sciagaWiersz' + (s.przypieta ? ' przypieta' : ''));
    if (s.przypieta) w.append(nEl('span', 'sciagaPin', '📌'));
    w.append(
      nEl('b', 'sciagaTytul', s.tytul),
      nEl('span', 'sciagaPrzedmiot', nazwaPrzedmiotu(s.przedmiot_id)),
      nEl('span', 'sciagaTagi', tagiSciagi(s).join(' ')),
      nEl('span', 'sciagaData', nKrotkaData(s.updated_at))
    );
    nWierszKlik(w, () => otworzSciage(s.id));
    box.append(w);
  });
}

function pokazWidokSciag(ktory) {
  ['scLista', 'scWidok', 'scEdycja'].forEach((x) => { el(x).hidden = (x !== ktory); });
}

function porzucicZmiany() {
  return el('scEdycja').hidden || !scZmiany || confirm('Masz niezapisane zmiany w ściądze. Porzucić je?');
}

function pokazListeSciag() {
  if (!porzucicZmiany()) return;
  if (document.fullscreenElement) document.exitFullscreen();
  scOtwarta = null;
  scEdytowana = null;
  scZmiany = false;
  rysujListeSciag();
  pokazWidokSciag('scLista');
}

// ===================== PODGLĄD =====================

function otworzSciage(id) {
  const s = sciagiLista.find((x) => x.id === id);
  if (!s) return pokazListeSciag();
  if (!porzucicZmiany()) return;
  scOtwarta = id;
  scZmiany = false;
  el('scTytul').textContent = s.tytul;
  el('scMeta').textContent = [nazwaPrzedmiotu(s.przedmiot_id), tagiSciagi(s).join(' '), 'zmieniono ' + nKrotkaData(s.updated_at)]
    .filter(Boolean).join(' · ');
  renderujSciage(s.tresc, el('scTresc'));
  ustawZaslone(scZaslona);
  el('scPrzypnij').textContent = s.przypieta ? 'Odepnij' : 'Przypnij';
  el('scNaFiszkiPanel').hidden = true;
  pokazWidokSciag('scWidok');
}

// otwarcie ściągi z innej zakładki (np. z tematu w Przedmiotach)
async function otworzSciageZ(id) {
  await pokazNa('naSciagi', true);
  await wczytajSciagi();
  otworzSciage(id);
}

// ----- zamiana tekstu na elementy -----
function renderujSciage(tekst, kontener) {
  kontener.replaceChildren();
  let cel = kontener;   // bieżąca sekcja (po "# Nagłówek") albo sam kontener
  let lista = null;
  let tabela = null;
  const przerwij = () => { lista = null; tabela = null; };

  (tekst || '').split('\n').forEach((surowa) => {
    const t = surowa.trim();
    let m;
    if (!t) { przerwij(); return; }

    if ((m = t.match(/^##\s+(.+)/))) {
      const p = nEl('p', 'sciagaPodtytul');
      wstawInline(p, m[1]);
      cel.append(p);
      przerwij();
      return;
    }
    if ((m = t.match(/^#\s+(.+)/))) {
      const sekcja = nEl('details', 'sciagaSekcja');
      sekcja.open = true;
      const naglowek = nEl('summary', 'sciagaNaglowek');
      wstawInline(naglowek, m[1]);
      sekcja.append(naglowek);
      kontener.append(sekcja);
      cel = sekcja;
      przerwij();
      return;
    }
    if (t.startsWith('|')) {
      const komorki = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((k) => k.trim());
      if (komorki.every((k) => /^:?-{2,}:?$/.test(k))) return;   // wiersz |---|---|
      if (!tabela) {
        tabela = nEl('table', 'sciagaTabela');
        cel.append(tabela);
        lista = null;
      }
      const naglowkowy = tabela.rows.length === 0;
      const tr = nEl('tr');
      komorki.forEach((k, i) => {
        const c = nEl(naglowkowy ? 'th' : 'td');
        if (!naglowkowy && i > 0) c.classList.add('sciagaUkryte');   // w zasłonie widać tylko 1. kolumnę
        wstawInline(c, k);
        tr.append(c);
      });
      tabela.append(tr);
      return;
    }
    if ((m = t.match(/^[-*•]\s+(.+)/))) {
      if (!lista) {
        lista = nEl('ul', 'sciagaLista');
        cel.append(lista);
        tabela = null;
      }
      const li = nEl('li');
      wstawPare(li, m[1]);
      lista.append(li);
      return;
    }
    przerwij();
    const linia = nEl('div', 'sciagaLinia');
    wstawPare(linia, t);
    cel.append(linia);
  });
}

function wstawPare(rodzic, tekst) {
  const i = tekst.indexOf('::');
  if (i < 0) { wstawInline(rodzic, tekst); return; }
  const pojecie = nEl('span', 'sciagaPojecie');
  wstawInline(pojecie, tekst.slice(0, i).trim());
  const definicja = nEl('span', 'sciagaDef sciagaUkryte');
  wstawInline(definicja, tekst.slice(i + 2).trim());
  rodzic.classList.add('sciagaPara');
  rodzic.append(pojecie, nEl('span', 'sciagaSep', ' – '), definicja);
}

function wstawInline(rodzic, tekst) {
  tekst.split(/(\*\*[^*]+\*\*|==[^=]+==|`[^`]+`)/).forEach((cz) => {
    if (!cz) return;
    if (cz.length > 4 && cz.startsWith('**') && cz.endsWith('**')) rodzic.append(nEl('b', null, cz.slice(2, -2)));
    else if (cz.length > 4 && cz.startsWith('==') && cz.endsWith('==')) rodzic.append(nEl('span', 'sciagaUkryte', cz.slice(2, -2)));
    else if (cz.length > 2 && cz.startsWith('`') && cz.endsWith('`')) rodzic.append(nEl('code', 'sciagaWzor', cz.slice(1, -1)));
    else rodzic.append(cz);
  });
}

// ----- tryb zasłony -----
function ustawZaslone(wlaczona) {
  scZaslona = wlaczona;
  const tresc = el('scTresc');
  tresc.classList.toggle('zaslonieta', wlaczona);
  tresc.querySelectorAll('.sciagaUkryte').forEach((u) => {
    u.classList.remove('odkryte');
    if (wlaczona) {
      u.tabIndex = 0;
      u.setAttribute('role', 'button');
      u.setAttribute('aria-label', 'Zakryte, kliknij, żeby odsłonić');
    } else {
      u.removeAttribute('tabindex');
      u.removeAttribute('role');
      u.removeAttribute('aria-label');
    }
  });
  const b = el('scZaslonaBtn');
  b.textContent = wlaczona ? 'Zasłona: wł.' : 'Zasłona: wył.';
  b.setAttribute('aria-pressed', wlaczona ? 'true' : 'false');
}

function przelaczUkryte(u) {
  if (!el('scTresc').classList.contains('zaslonieta')) return;
  // przy zagnieżdżeniu (==x== w definicji) odsłaniamy najpierw zewnętrzny element
  let zewn = u.parentElement && u.parentElement.closest('#scTresc .sciagaUkryte:not(.odkryte)');
  while (zewn) {
    u = zewn;
    zewn = u.parentElement && u.parentElement.closest('#scTresc .sciagaUkryte:not(.odkryte)');
  }
  const odkryte = u.classList.toggle('odkryte');
  if (odkryte) u.removeAttribute('aria-label');
  else u.setAttribute('aria-label', 'Zakryte, kliknij, żeby odsłonić');
}

el('scTresc').addEventListener('click', (e) => {
  const u = e.target.closest('.sciagaUkryte');
  if (u) przelaczUkryte(u);
});
el('scTresc').addEventListener('keydown', (e) => {
  const u = e.target.closest('.sciagaUkryte');
  if (u && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    przelaczUkryte(u);
  }
});

// ----- pełny ekran i druk -----
function pelnyEkranSciagi() {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  const w = el('scWidok');
  if (!w.requestFullscreen) { alert('Ta przeglądarka nie obsługuje pełnego ekranu.'); return; }
  w.requestFullscreen().catch(() => alert('Przeglądarka nie pozwoliła włączyć pełnego ekranu.'));
}

document.addEventListener('fullscreenchange', () => {
  el('scPelnyBtn').textContent = document.fullscreenElement ? 'Zamknij pełny ekran' : 'Pełny ekran';
});

// druk: wszystkie sekcje rozwinięte, bez zasłony; układ kolumn robi nauka.css (@media print)
function drukujSciage() {
  const tresc = el('scTresc');
  const sekcje = [...tresc.querySelectorAll('details')];
  const otwarte = sekcje.map((d) => d.open);
  const zaslona = tresc.classList.contains('zaslonieta');
  sekcje.forEach((d) => { d.open = true; });
  tresc.classList.remove('zaslonieta');
  document.body.classList.add('drukSciagi');
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('drukSciagi');
    sekcje.forEach((d, i) => { d.open = otwarte[i]; });
    if (zaslona) tresc.classList.add('zaslonieta');
  }, { once: true });
  window.print();
}

// ----- przypinanie i usuwanie -----
async function przypnijSciage() {
  const s = sciagiLista.find((x) => x.id === scOtwarta);
  if (!s) return;
  const { error } = await db.from('sciagi').update({ przypieta: !s.przypieta }).eq('id', s.id);
  if (error) return alert('Błąd: ' + error.message);
  s.przypieta = !s.przypieta;
  el('scPrzypnij').textContent = s.przypieta ? 'Odepnij' : 'Przypnij';
}

// Usuń = przeniesienie do archiwum (archiwum.js)
async function usunSciage() {
  if (!scOtwarta) return;
  await arPrzenies('sciaga', scOtwarta, async () => { await wczytajSciagi(); pokazListeSciag(); });
}

// ----- ściąga -> fiszki -----
// pary z linii "pojęcie :: definicja" i z tabel (1. kolumna -> 2. kolumna, bez nagłówka)
function paryZeSciagi(tekst) {
  const czysc = (s) => s.replace(/\*\*|==|`/g, '').trim();
  const pary = [];
  let wTabeli = false;
  (tekst || '').split('\n').forEach((surowa) => {
    const t = surowa.trim();
    if (t.startsWith('|')) {
      const komorki = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((k) => czysc(k));
      if (komorki.every((k) => /^:?-{2,}:?$/.test(k))) return;
      if (!wTabeli) { wTabeli = true; return; }   // nagłówek tabeli
      if (komorki.length >= 2 && komorki[0] && komorki[1]) pary.push([komorki[0], komorki[1]]);
      return;
    }
    wTabeli = false;
    const linia = t.replace(/^[-*•]\s+/, '');
    const i = linia.indexOf('::');
    if (i < 0 || linia.startsWith('#')) return;
    const a = czysc(linia.slice(0, i));
    const b = czysc(linia.slice(i + 2));
    if (a && b) pary.push([a, b]);
  });
  return pary;
}

async function pokazNaFiszki() {
  const s = sciagiLista.find((x) => x.id === scOtwarta);
  if (!s) return;
  const pary = paryZeSciagi(s.tresc);
  if (pary.length === 0) {
    return alert('Ta ściąga nie ma linii „pojęcie :: definicja” ani tabel, z których da się zrobić fiszki.');
  }
  if (!(await wczytajDaneFiszek())) return;
  el('scNaFiszkiTalia').replaceChildren(
    new Option('Nowa talia: ' + s.tytul, 'nowa'),
    ...talieLista.map((t) => new Option(t.nazwa, String(t.id)))
  );
  el('scNaFiszkiInfo').textContent = 'Znaleziono ' + nOdmiana(pary.length, ['parę', 'pary', 'par']) + ' do zamiany na fiszki. Dodaj do: ';
  el('scNaFiszkiPanel').hidden = false;
}

async function utworzFiszkiZeSciagi() {
  const s = sciagiLista.find((x) => x.id === scOtwarta);
  if (!s) return;
  let taliaId = el('scNaFiszkiTalia').value;
  if (taliaId === 'nowa') {
    const { data, error } = await db.from('talie').insert({ nazwa: s.tytul, przedmiot_id: s.przedmiot_id }).select().single();
    if (error) return alert('Błąd: ' + error.message);
    taliaId = data.id;
  } else {
    taliaId = Number(taliaId);
  }

  const istniejace = new Set((fiszkiTalii[taliaId] || []).map((f) => nNormalizuj(f.przod)));
  const rekordy = [];
  paryZeSciagi(s.tresc).forEach(([przod, tyl]) => {
    const klucz = nNormalizuj(przod);
    if (istniejace.has(klucz)) return;
    istniejace.add(klucz);
    rekordy.push({ talia_id: taliaId, przod, tyl, nastepna: nDzis() });
  });
  if (rekordy.length) {
    const { error } = await db.from('fiszki').insert(rekordy);
    if (error) return alert('Błąd: ' + error.message);
  }
  el('scNaFiszkiPanel').hidden = true;
  alert('Dodano: ' + nOdmiana(rekordy.length, ['fiszkę', 'fiszki', 'fiszek']) + '. Znajdziesz je w zakładce Talie i fiszki.');
}

// ===================== EDYTOR =====================

function nowaSciaga() { otworzEdytor(null); }

function edytujSciage() {
  otworzEdytor(sciagiLista.find((x) => x.id === scOtwarta) || null);
}

function otworzEdytor(s) {
  scEdytowana = s ? s.id : 'nowa';
  el('scEdTytul').value = s ? s.tytul : '';
  wypelnijSelectPrzedmiotu(el('scEdPrzedmiot'));
  el('scEdPrzedmiot').value = s && s.przedmiot_id ? String(s.przedmiot_id) : '';
  el('scEdTagi').value = s ? s.tagi : '';
  el('scEdTresc').value = s ? s.tresc : '';
  el('scPodglad').hidden = true;
  el('scPodgladBtn').textContent = 'Podgląd';
  scZmiany = false;
  if (document.fullscreenElement) document.exitFullscreen();
  pokazWidokSciag('scEdycja');
  el('scEdTytul').focus();
}

async function zapiszSciage() {
  const tytul = el('scEdTytul').value.trim();
  if (!tytul) return alert('Podaj tytuł ściągi');
  const dane = {
    tytul,
    przedmiot_id: wartoscPrzedmiotu(el('scEdPrzedmiot')),
    tagi: tagiSciagi({ tagi: el('scEdTagi').value }).join(' '),
    tresc: el('scEdTresc').value,
    updated_at: new Date().toISOString()
  };
  const zapytanie = scEdytowana === 'nowa'
    ? db.from('sciagi').insert(dane)
    : db.from('sciagi').update(dane).eq('id', scEdytowana);
  const { data, error } = await zapytanie.select().single();
  if (error) return alert('Błąd: ' + error.message);
  scZmiany = false;
  await wczytajSciagi();
  otworzSciage(data.id);
}

function anulujEdycjeSciagi() {
  if (!porzucicZmiany()) return;
  scZmiany = false;
  if (scEdytowana === 'nowa') pokazListeSciag();
  else otworzSciage(scEdytowana);
}

// wstawia tekst w miejscu kursora; z "po" otacza zaznaczenie (np. **...**)
function wstawWEdytorze(przed, po) {
  const ta = el('scEdTresc');
  const a = ta.selectionStart;
  const b = ta.selectionEnd;
  if (a === 0 || ta.value[a - 1] === '\n') przed = przed.replace(/^\n/, '');
  const zaznaczone = ta.value.slice(a, b);
  ta.setRangeText(przed + zaznaczone + (po || ''), a, b, 'end');
  if (!zaznaczone && po) {
    const poz = a + przed.length;   // kursor między znacznikami
    ta.setSelectionRange(poz, poz);
  }
  ta.focus();
  scZmiany = true;
}

function wstawSzablon() {
  const sel = el('scSzablon');
  const szablon = SC_SZABLONY[sel.value];
  sel.value = '';
  if (!szablon) return;
  const ta = el('scEdTresc');
  if (!ta.value.trim()) {
    ta.value = szablon;
    scZmiany = true;
  } else {
    wstawWEdytorze('\n' + szablon);
  }
}

function przelaczPodgladSciagi() {
  const p = el('scPodglad');
  p.hidden = !p.hidden;
  el('scPodgladBtn').textContent = p.hidden ? 'Podgląd' : 'Ukryj podgląd';
  if (!p.hidden) renderujSciage(el('scEdTresc').value, p);
}

// pasek symboli i formatowania w edytorze (budowany raz)
(function () {
  const pasek = el('scSymbole');
  if (!pasek) return;
  SC_FORMAT.forEach(([etykieta, przed, po]) => pasek.append(nBtn(etykieta, () => wstawWEdytorze(przed, po), 'btn scFormat')));
  SC_SYMBOLE.forEach((s) => {
    const b = nBtn(s, () => wstawWEdytorze(s), 'btn scSymbol');
    b.setAttribute('aria-label', 'Wstaw ' + s);
    pasek.append(b);
  });
  ['scEdTytul', 'scEdPrzedmiot', 'scEdTagi', 'scEdTresc'].forEach((id) => {
    el(id).addEventListener('input', () => { scZmiany = true; });
  });
  el('scEdTresc').addEventListener('input', () => {
    if (!el('scPodglad').hidden) renderujSciage(el('scEdTresc').value, el('scPodglad'));
  });
  // ostrzeżenie przy zamykaniu karty z niezapisaną ściągą
  window.addEventListener('beforeunload', (e) => {
    if (scZmiany && !el('scEdycja').hidden) { e.preventDefault(); e.returnValue = ''; }
  });
})();

// archiwum ściąg: przycisk pod tytułem listy, widok zamiast listy
const scArchiwum = el('scArchPasek') ? arPodepnijSekcje({
  rodzaj: 'sciaga', kontener: el('scLista'), pasek: el('scArchPasek'), idWidoku: 'scArchiwum',
  zostaw: [el('scLista').querySelector('h3'), el('scArchPasek')], poZmianie: () => wczytajSciagi()
}) : null;
