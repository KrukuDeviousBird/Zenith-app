let notDane = [];          // moje notatki z bazy (od najnowszych)
let notWczytano = false;
let notTylkoGw = false;    // filtr „★ Z gwiazdką” (gwiazdki.js)

async function wczytajNotatki() {
  // tylko moje: udostępnione mi notatki są w Użytkownicy → Udostępnione
  const { data, error } = await db.from('notes').select('*').eq('user_id', mojeId).order('created_at', { ascending: false });
  if (error) { alert('Błąd: ' + error.message); return; }
  notDane = data || [];
  notWczytano = true;
  rysujNotatki();
}

// rysuje listę z danych w pamięci (bez zapytania do bazy)
function rysujNotatki() {
  const oznaczone = gwIle('notatka', notDane);
  if (!oznaczone) notTylkoGw = false;   // ostatnia gwiazdka zniknęła: wróć do wszystkich

  // filtr „★ Z gwiazdką” nad listą (widoczny, gdy jakaś notatka ma gwiazdkę)
  const filtr = el('notFiltr');
  if (filtr) {
    filtr.replaceChildren();
    filtr.hidden = !oznaczone;
    if (oznaczone) {
      const b = gwPrzyciskFiltra(oznaczone, notTylkoGw);
      b.id = 'notFiltrGw';
      b.onclick = () => { notTylkoGw = !notTylkoGw; rysujNotatki(); el('notFiltrGw').focus(); };
      filtr.append(b);
    }
  }

  const lista = el('listaNotatek');
  lista.innerHTML = '';
  notDane.filter((n) => !notTylkoGw || gwJest('notatka', n.id)).forEach((n) => {
    const li = document.createElement('li');
    li.dataset.id = n.id;
    const tytul = document.createElement('b');
    tytul.textContent = n.title;

    // treść z nowymi liniami, plikami (nazwa.rozszerzenie, klik otwiera) i zdjęciami (zalaczniki.js)
    const tresc = document.createElement('div');
    tresc.className = 'notatka-tresc';
    zalRenderuj(tresc, n.content || '');

    li.append(tytul, ' ', gwPrzycisk('notatka', n.id), ' ', przyciskUsunNotatke(n));
    const znak = gwZnak('notatka', n.id);
    if (znak) li.append(znak);
    li.append(tresc);
    lista.append(li);
  });
}

// Usuń = przeniesienie do archiwum (archiwum.js); pliki zostają do przywrócenia albo do usunięcia na zawsze
function przyciskUsunNotatke(n) {
  return arPrzyciskUsun('notatka', n.id, wczytajNotatki);
}

// archiwum: przycisk w #notPasek, widok zamiast formularza i listy
const notArchiwum = el('notPasek') ? arPodepnijSekcje({
  rodzaj: 'notatka', kontener: el('notatki'), pasek: el('notPasek'), idWidoku: 'notArchiwum',
  zostaw: [el('notatki').querySelector('h2'), el('notPasek')], poZmianie: () => wczytajNotatki()
}) : null;

async function dodajNotatke() {
  const tytul = el('notatkaTytul').value.trim();
  if (!tytul) return;
  await zalGotowe();   // pliki wrzucone w treść muszą się dosłać

  const tresc = el('notatkaTresc').value;
  const { data, error } = await db.from('notes').insert({ title: tytul, content: tresc }).select('id').single();
  if (error) { alert('Błąd: ' + error.message); return; }
  await zalPrzypisz(tresc, 'notatka', data.id);
  await gwPoUtworzeniu('notatkaGw', 'notatka', data.id);   // ★ przy tytule (gwiazdki.js)

  el('notatkaTytul').value = '';
  el('notatkaTresc').value = '';
  wczytajNotatki();
}
