// 'glowna' to strona główna (glowna.js), pokazywana zawsze po zalogowaniu; 'zasoby' to sekcja budowana przez zasoby.js (Resources)
const ZAKLADKI = ['glowna', 'kalendarz', 'zadania', 'notatki', 'trening', 'kalorie', 'finanse', 'cykl', 'nauka', 'linki', 'uzytkownicy', 'hasla', 'admin', 'changelog', 'zasoby'];

// pokazuje jedną zakładkę, chowa pozostałe (i ostrzega, gdy HTML jest źle ułożony)
function pokaz(nazwa) {
  ZAKLADKI.forEach((n) => {
    const blok = el(n);
    if (!blok) { console.error('Brak elementu #' + n + ' w app.html'); return; }
    if (blok.parentElement.id !== 'aplikacja') {
      console.error('#' + n + ' jest wewnątrz #' + blok.parentElement.id +
        ' (brakuje albo jest za dużo </div> w app.html)');
    }
    blok.hidden = (n !== nazwa);
  });
}

async function wyloguj() {
  await db.auth.signOut();
  window.location.href = 'index.html';
}

// wylogowanie w innej karcie też przenosi tutaj do logowania
db.auth.onAuthStateChange((zdarzenie) => {
  if (zdarzenie === 'SIGNED_OUT') window.location.href = 'index.html';
});

async function start() {
  const { data } = await db.auth.getSession();
  if (!data.session) { window.location.href = 'index.html'; return; }

  mojeId = data.session.user.id;
  mojaNazwa = data.session.user.user_metadata.nazwa || '';
  el('kto').textContent = mojaNazwa;

  // widoki i układy sekcji zapisane na koncie (ustawienia.js); pobierane równolegle ze sprawdzeniem konta
  const ustawienia = typeof ustWczytaj === 'function'
    ? ustWczytaj().catch((e) => { console.warn('Ustawienia:', e); return false; })
    : Promise.resolve(false);

  // zablokowane konto (uzytkownicy.js) widzi tylko komunikat; tu też chowa się Resources dla nie-adminów
  if (typeof sprawdzKontoUzytkownika === 'function') {
    let mozna = true;
    try { mozna = await sprawdzKontoUzytkownika(); } catch (e) { console.error('Sprawdzanie konta:', e); }
    if (!mozna) { el('kontoZablokowane').hidden = false; return; }
  }
  if (await ustawienia) return;   // ustawienia z innego urządzenia: strona przeładowuje się z nimi
  pokaz('glowna');   // po zalogowaniu zawsze strona główna
  el('aplikacja').hidden = false;

  // każda zakładka ładuje się osobno: błąd w jednej nie zatrzymuje pozostałych
  // (sejf z hasłami wczytuje się dopiero po odblokowaniu hasłem głównym,
  //  kalendarz od razu, bo przypomnienia działają w każdej sekcji;
  //  a trening sam się wczytuje, gdy #aplikacja staje się widoczna: patrz koniec trening.js)
  ['gwWczytaj', 'wczytajZadania', 'wczytajNotatki', 'wczytajNauke', 'wczytajLinki', 'wczytajKalendarz', 'cyStart', 'zalSprzatnij', 'arIle', 'arSprzatnij'].forEach((nazwa) => {
    if (typeof window[nazwa] !== 'function') {
      console.error('Brak funkcji ' + nazwa + ' (plik z js/ się nie wczytał albo ma błąd składni)');
      return;
    }
    Promise.resolve(window[nazwa]()).catch((e) => console.error('Błąd w ' + nazwa + ':', e));
  });
}

start();