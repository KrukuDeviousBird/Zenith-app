// ===== GWIAZDKI: oznaczanie zadań, linków, haseł i notatek (sql/dodatki/gwiazdki.sql) =====
// Każdy ma własne gwiazdki (tabela gwiazdki: rodzaj + id obiektu jako tekst).
// Oznaczanie: przycisk „Oznacz gwiazdką” w akcjach (szczegóły zadania, okienko linku i hasła,
// przyciski notatki); oznaczone mają ★ po prawej stronie. Pustej gwiazdki nie ma.
// Moduły pytają gwJest(rodzaj, id), dodają gwZnak(...) i filtr GW_FILTR („★ Z gwiazdką”).

const GW_RODZAJE = ['zadanie', 'link', 'haslo', 'notatka'];
const GW_FILTR = Object.freeze({ gwiazdka: true });   // wartość filtra „★ Z gwiazdką” (porównywana przez ===)
const GW_BRAK_SQL = 'Gwiazdki wymagają jednego polecenia SQL: uruchom sql/dodatki/gwiazdki.sql w Supabase (SQL Editor → New query → wklej → Run).';
const GW_NAZWY = { zadanie: 'zadanie', link: 'link', haslo: 'hasło', notatka: 'notatkę' };

let gwZbior = Object.fromEntries(GW_RODZAJE.map((r) => [r, new Set()]));
let gwWczytano = false;
let gwBrakTabeli = false;

const gwJest = (rodzaj, id) => !!gwZbior[rodzaj] && gwZbior[rodzaj].has(String(id));
const gwIle = (rodzaj, lista, id) => lista.filter((x) => gwJest(rodzaj, id ? id(x) : x.id)).length;

function gwBrakTabeliBlad(error) {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /gwiazdki/i.test(error.message || ''));
}

async function gwWczytaj() {
  const { data, error } = await db.from('gwiazdki').select('rodzaj, obiekt_id').eq('user_id', mojeId);
  if (error) {
    gwBrakTabeli = gwBrakTabeliBlad(error);
    console.warn(gwBrakTabeli ? GW_BRAK_SQL : 'Gwiazdki: ' + error.message);
    return;
  }
  gwBrakTabeli = false;
  gwZbior = Object.fromEntries(GW_RODZAJE.map((r) => [r, new Set()]));
  (data || []).forEach((w) => { if (gwZbior[w.rodzaj]) gwZbior[w.rodzaj].add(String(w.obiekt_id)); });
  gwWczytano = true;
  GW_RODZAJE.forEach(gwOdswiezWidoki);
}

// ★ po prawej stronie oznaczonego elementu (null, gdy bez gwiazdki)
function gwZnak(rodzaj, id) {
  if (!gwJest(rodzaj, id)) return null;
  const s = document.createElement('span');
  s.className = 'gwZnak';
  s.textContent = '★';
  s.title = 'Z gwiazdką';
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', 'z gwiazdką');
  return s;
}

// przycisk akcji (stały z app.html albo nowy): tekst zależny od stanu, klik przełącza
function gwUstawPrzycisk(b, rodzaj, id) {
  if (!b) return;
  const jest = gwJest(rodzaj, id);
  b.classList.add('gwPrzycisk');
  b.classList.toggle('gwOznaczony', jest);
  b.dataset.gwRodzaj = rodzaj;
  b.dataset.gwId = String(id);
  b.textContent = '★';   // mały kwadratowy przycisk jak przy tworzeniu (.gwNowy); stan pokazuje kolor i aria-pressed
  b.setAttribute('aria-label', jest ? 'Usuń gwiazdkę' : 'Oznacz gwiazdką');
  b.setAttribute('aria-pressed', jest ? 'true' : 'false');
  b.title = jest ? 'Usuń gwiazdkę z tego elementu' : 'Oznacz ' + GW_NAZWY[rodzaj] + ' gwiazdką';
}

function gwPrzycisk(rodzaj, id) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn';
  gwUstawPrzycisk(b, rodzaj, id);
  return b;
}

// dodaje albo usuwa gwiazdkę; widoki zmieniają się od razu, przy błędzie wracają
async function gwPrzelacz(rodzaj, id) {
  if (!gwZbior[rodzaj]) return;
  if (gwBrakTabeli) { alert(GW_BRAK_SQL); return; }
  const klucz = String(id);
  const dodaj = !gwZbior[rodzaj].has(klucz);
  if (dodaj) gwZbior[rodzaj].add(klucz); else gwZbior[rodzaj].delete(klucz);
  gwOdswiezWidoki(rodzaj);

  const { error } = dodaj
    ? await db.from('gwiazdki').insert({ rodzaj, obiekt_id: klucz })
    : await db.from('gwiazdki').delete().eq('user_id', mojeId).eq('rodzaj', rodzaj).eq('obiekt_id', klucz);
  if (error && !(dodaj && error.code === '23505')) {   // 23505 = już była (np. z innej karty)
    if (dodaj) gwZbior[rodzaj].delete(klucz); else gwZbior[rodzaj].add(klucz);
    gwOdswiezWidoki(rodzaj);
    if (gwBrakTabeliBlad(error)) { gwBrakTabeli = true; alert(GW_BRAK_SQL); }
    else alert('Błąd: ' + error.message);
  }
}

// przerysowanie modułów po zmianie (tylko tych, które mają już dane)
function gwOdswiezWidoki(rodzaj) {
  document.querySelectorAll('.gwPrzycisk[data-gw-rodzaj="' + rodzaj + '"]')
    .forEach((b) => gwUstawPrzycisk(b, rodzaj, b.dataset.gwId));
  const wolaj = (nazwa, ...arg) => { if (typeof window[nazwa] === 'function') window[nazwa](...arg); };
  if (rodzaj === 'zadanie') {
    if (typeof zadWczytano !== 'undefined' && zadWczytano) wolaj('rysujZadania');
    wolaj('zadRysujGwTytul');
  } else if (rodzaj === 'link') {
    if (typeof linkiDane !== 'undefined' && linkiDane.length) wolaj('rysujLinki');
  } else if (rodzaj === 'haslo') {
    if (typeof hasloGlowne !== 'undefined' && hasloGlowne) wolaj('hasOdswiezGwiazdki');
  } else if (rodzaj === 'notatka') {
    if (typeof notWczytano !== 'undefined' && notWczytano) wolaj('rysujNotatki');
  }
  if (typeof glDane !== 'undefined' && glDane) wolaj('glRysujUlubione');
}

// jeden przycisk-filtr „★ Z gwiazdką” z licznikiem (Zadania, Notatki)
function gwPrzyciskFiltra(ile, wlaczony, klasa) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn gwFiltr' + (klasa ? ' ' + klasa : '');
  b.classList.toggle('aktywna', wlaczony);
  b.setAttribute('aria-pressed', wlaczony ? 'true' : 'false');
  const nazwa = document.createElement('span');
  nazwa.className = 'gwFiltrNazwa';
  nazwa.textContent = '★ Z gwiazdką';
  const licznik = document.createElement('span');
  licznik.className = 'gwLicznik';
  licznik.textContent = String(ile);
  b.append(nazwa, licznik);
  return b;
}

// ===== ★ przy polu tytułu w formularzach tworzenia (#zadanieGw #notatkaGw #linkGw #hasGw) =====
// Przełącznik (aria-pressed): szary = bez gwiazdki, w kolorze akcentu = z gwiazdką.
// Gwiazdka trafia do bazy dopiero po zapisie elementu (gwPoUtworzeniu z dodajZadanie, dodajNotatke...).
function gwNowyUstaw(id, wlaczony) {
  const b = el(id);
  if (!b) return;
  b.setAttribute('aria-pressed', wlaczony ? 'true' : 'false');
  b.classList.toggle('gwOznaczony', wlaczony);
}

const gwNowyWlaczony = (id) => !!el(id) && el(id).getAttribute('aria-pressed') === 'true';

// po zapisie nowego elementu: gwiazdka, jeśli ★ była włączona; przełącznik wraca do „bez gwiazdki”
async function gwPoUtworzeniu(idPrzycisku, rodzaj, idObiektu) {
  if (!gwNowyWlaczony(idPrzycisku)) return;
  gwNowyUstaw(idPrzycisku, false);
  if (idObiektu !== undefined && idObiektu !== null && !gwJest(rodzaj, idObiektu)) await gwPrzelacz(rodzaj, idObiektu);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.gwNowy');
  if (b) gwNowyUstaw(b.id, b.getAttribute('aria-pressed') !== 'true');
});

// klik w dowolny przycisk „Oznacz gwiazdką” (także w okienkach z app.html)
document.addEventListener('click', (e) => {
  const b = e.target.closest('.gwPrzycisk[data-gw-rodzaj]');
  if (!b) return;
  e.stopPropagation();
  gwPrzelacz(b.dataset.gwRodzaj, b.dataset.gwId);
}, true);
