// ===== NAUKA: sesje nauki (stoper, Pomodoro, ręczne dopisanie) =====
// Czas liczony ze znaczników Date.now(), a nie z liczby "tyknięć", więc stoper się nie spóźnia,
// gdy karta jest w tle. Zapisywany jest tylko czas pracy (bez przerw Pomodoro), w pełnych minutach.

const POMODORO_PRACA_MS = 25 * 60000;
const POMODORO_PRZERWA_MS = 5 * 60000;
const STOPER_TYTUL = document.title;   // tytuł karty sprzed uruchomienia stopera

// { tryb: 'stoper'|'pomodoro', faza: 'praca'|'przerwa', fazaMs, fazaOd, pracaMs, nrPracy }
// fazaMs = czas fazy zebrany przed ostatnią pauzą, fazaOd = start bieżącego odcinka (null = pauza)
let stoper = null;
let stoperTimer = null;
let stoperAudio = null;

function stoperFaza(s) {
  return s.fazaMs + (s.fazaOd ? Date.now() - s.fazaOd : 0);
}

function stoperPraca(s) {
  return s.pracaMs + (s.faza === 'praca' ? stoperFaza(s) : 0);
}

// 754000 -> "12:34", 3723000 -> "1:02:03"
function formatStopera(ms) {
  const sek = Math.max(0, Math.floor(ms / 1000));
  const dwa = (x) => String(x).padStart(2, '0');
  const h = Math.floor(sek / 3600);
  const m = Math.floor(sek % 3600 / 60);
  return (h ? h + ':' + dwa(m) : dwa(m)) + ':' + dwa(sek % 60);
}

function ustawPrzyciskiStopera(dziala) {
  el('seStart').hidden = dziala;
  el('sePauza').hidden = !dziala;
  el('seZapisz').hidden = !dziala;
  el('seAnuluj').hidden = !dziala;
  el('seStTryb').disabled = dziala;
  el('seStPrzedmiot').disabled = dziala;
}

function startStopera() {
  if (stoper) return;
  // dźwięk tworzymy przy kliknięciu, bo przeglądarki blokują audio bez gestu użytkownika
  try { stoperAudio = stoperAudio || new AudioContext(); } catch (e) { stoperAudio = null; }
  stoper = { tryb: el('seStTryb').value, faza: 'praca', fazaMs: 0, fazaOd: Date.now(), pracaMs: 0, nrPracy: 1 };
  ustawPrzyciskiStopera(true);
  el('sePauza').textContent = 'Pauza';
  el('seSygnal').textContent = '';
  stoperTimer = setInterval(tykStopera, 1000);
  tykStopera();
}

function pauzaStopera() {
  if (!stoper) return;
  if (stoper.fazaOd) {
    stoper.fazaMs = stoperFaza(stoper);
    stoper.fazaOd = null;
    el('sePauza').textContent = 'Wznów';
  } else {
    stoper.fazaOd = Date.now();
    el('sePauza').textContent = 'Pauza';
  }
  tykStopera();
}

function tykStopera() {
  const s = stoper;
  if (!s) return;

  if (s.tryb === 'pomodoro') {
    const limit = s.faza === 'praca' ? POMODORO_PRACA_MS : POMODORO_PRZERWA_MS;
    const teraz = stoperFaza(s);
    if (teraz >= limit) {   // koniec fazy: praca <-> przerwa
      if (s.faza === 'praca') s.pracaMs += limit;
      s.faza = s.faza === 'praca' ? 'przerwa' : 'praca';
      if (s.faza === 'praca') s.nrPracy++;
      s.fazaMs = teraz - limit;
      if (s.fazaOd) s.fazaOd = Date.now();
      sygnalStopera(s.faza === 'przerwa' ? 'Koniec pracy, czas na 5 minut przerwy!' : 'Koniec przerwy, wracamy do nauki!');
      tykStopera();   // gdyby karta była długo w tle, nadrabia kolejne fazy
      return;
    }
    el('seFaza').textContent = (s.faza === 'praca' ? 'Praca #' + s.nrPracy : 'Przerwa') +
      (s.fazaOd ? '' : ' (pauza)') + ' · nauka razem: ' + formatStopera(stoperPraca(s));
    el('seCzas').textContent = formatStopera(limit - teraz);
  } else {
    el('seFaza').textContent = s.fazaOd ? 'Stoper działa' : 'Pauza';
    el('seCzas').textContent = formatStopera(stoperPraca(s));
  }
  document.title = el('seCzas').textContent + ' · ' + STOPER_TYTUL;
}

// komunikat (czytany też przez czytniki ekranu) i krótki sygnał dźwiękowy
function sygnalStopera(tekst) {
  el('seSygnal').textContent = tekst;
  if (!stoperAudio) return;
  try {
    const osc = stoperAudio.createOscillator();
    const glosnosc = stoperAudio.createGain();
    glosnosc.gain.value = 0.15;
    osc.connect(glosnosc).connect(stoperAudio.destination);
    osc.frequency.value = 880;
    osc.start();
    osc.stop(stoperAudio.currentTime + 0.4);
  } catch (e) { /* brak dźwięku nie przeszkadza */ }
}

function zatrzymajStoper() {
  clearInterval(stoperTimer);
  stoperTimer = null;
  stoper = null;
  ustawPrzyciskiStopera(false);
  el('seCzas').textContent = '00:00';
  el('seFaza').textContent = '';
  document.title = STOPER_TYTUL;
}

async function zakonczStoper() {
  if (!stoper) return;
  const minuty = Math.round(stoperPraca(stoper) / 60000);
  if (minuty < 1) {
    if (confirm('Sesja trwała krócej niż minutę, więc nie da się jej zapisać. Odrzucić ją?')) zatrzymajStoper();
    return;
  }
  const { error } = await db.from('sesje_nauki').insert({
    przedmiot_id: wartoscPrzedmiotu(el('seStPrzedmiot')),
    minuty,
    data: nDzis(),
    opis: el('seStOpis').value.trim() || null
  });
  if (error) return alert('Błąd: ' + error.message);
  zatrzymajStoper();
  el('seStOpis').value = '';
  el('seSygnal').textContent = 'Zapisano sesję: ' + nCzas(minuty) + '.';
  wczytajSesje();
}

function anulujStoper() {
  if (!stoper || !confirm('Odrzucić tę sesję bez zapisywania?')) return;
  zatrzymajStoper();
}

async function dodajSesjeRecznie() {
  const minuty = parseInt(el('seRMinuty').value);
  if (!(minuty > 0)) return alert('Podaj liczbę minut');
  const { error } = await db.from('sesje_nauki').insert({
    przedmiot_id: wartoscPrzedmiotu(el('seRPrzedmiot')),
    minuty,
    data: el('seRData').value || nDzis(),
    opis: el('seROpis').value.trim() || null
  });
  if (error) return alert('Błąd: ' + error.message);
  el('seRMinuty').value = '';
  el('seROpis').value = '';
  wczytajSesje();
}

async function wczytajSesje() {
  if (!el('seRData').value) el('seRData').value = nDzis();
  const { data, error } = await db.from('sesje_nauki').select('*')
    .order('data', { ascending: false }).order('id', { ascending: false }).limit(30);
  if (error) return alert('Błąd: ' + error.message);

  const dzis = nDzis();
  el('seDzis').textContent = 'Dziś: ' + nCzas(data.filter((s) => s.data === dzis).reduce((a, s) => a + s.minuty, 0));

  const ul = el('listaSesji');
  ul.replaceChildren();
  if (data.length === 0) {
    ul.append(nEl('li', 'sesjaPusta', 'Brak sesji. Włącz stoper albo dodaj sesję ręcznie.'));
    return;
  }
  data.forEach((s) => {
    const li = nEl('li', 'sesja');
    li.append(
      nEl('span', 'sesjaData', s.data), ' ',
      nEl('span', 'sesjaPrzedmiot', nazwaPrzedmiotu(s.przedmiot_id) || 'bez przedmiotu'), ' ',
      nEl('span', 'sesjaCzas', nCzas(s.minuty)), ' ',
      nEl('span', 'sesjaOpis', s.opis || ''), ' ',
      arPrzyciskUsun('sesja', s.id, wczytajSesje)
    );
    ul.append(li);
  });
}

// zamknięcie karty przy działającym stoperze: przeglądarka zapyta o potwierdzenie
window.addEventListener('beforeunload', (e) => {
  if (stoper) { e.preventDefault(); e.returnValue = ''; }
});

// archiwum sesji: przycisk nad listą, widok zamiast zakładki (sesja w archiwum nie liczy się w statystykach Nauki)
const seArchiwum = el('sePasek') ? arPodepnijSekcje({
  rodzaj: 'sesja', kontener: el('naSesje'), pasek: el('sePasek'), idWidoku: 'seArchiwum',
  zostaw: [el('sePasek')], poZmianie: () => wczytajSesje()
}) : null;
