// Menu boczne: przycisk "Menu" wysuwa panel z lewej strony, w którym wybierasz sekcję.
// Grupy (.menu-grupa, np. Trening i Nauka) rozwijają listę opcji; wybór opcji pokazuje sekcję
// i wywołuje jej funkcję przełączającą zakładki (PRZELACZNIKI).
// Wysuwanie robi menu.css (klasa "otwarty"). Wybór sekcji korzysta z funkcji pokaz() z app.js.
// Pozycja "Resources" jest dopisywana przez zasoby.js, dlatego zasoby.js musi być wczytany przed tym plikiem.
(function () {
  const SEKCJE = ['glowna', 'kalendarz', 'zadania', 'notatki', 'trening', 'kalorie', 'finanse', 'cykl', 'nauka', 'linki', 'uzytkownicy', 'hasla', 'admin', 'changelog', 'zasoby'];
  // sekcja z podmenu -> nazwa funkcji, która przełącza jej zakładki
  const PRZELACZNIKI = { trening: 'pokazTr', kalorie: 'pokazKc', finanse: 'pokazFi', cykl: 'pokazCy', nauka: 'pokazNa', linki: 'pokazLi', uzytkownicy: 'pokazUz' };

  const przycisk = document.getElementById('menuBtn');
  const panel = document.getElementById('menuPanel');
  const tlo = document.getElementById('menuTlo');
  const zamknijBtn = document.getElementById('menuZamknij');
  const aplikacja = document.getElementById('aplikacja');
  if (!przycisk || !panel || !tlo) return;

  const grupy = [...panel.querySelectorAll('.menu-grupa')];
  const podlistaGrupy = (g) => document.getElementById(g.getAttribute('aria-controls'));
  const grupaPodpozycji = (b) => grupy.find((g) => podlistaGrupy(g) === b.closest('.menu-podlista'));

  const czyOtwarte = () => panel.classList.contains('otwarty');

  function pierwszaWidoczna(lista) {
    return lista.find(id => {
      const e = document.getElementById(id);
      return e && !e.hidden;
    });
  }
  const aktualnaSekcja = () => pierwszaWidoczna(SEKCJE);
  const aktualnaPodsekcja = (g) =>
    pierwszaWidoczna([...podlistaGrupy(g).querySelectorAll('.menu-podpozycja')].map(b => b.dataset.pod));

  // rozwija / zwija listę opcji grupy
  function ustawPodlista(g, rozwinieta) {
    const podlista = podlistaGrupy(g);
    if (!podlista) return;
    podlista.hidden = !rozwinieta;
    g.setAttribute('aria-expanded', rozwinieta ? 'true' : 'false');
    const strzalka = g.querySelector('.menu-strzalka');
    if (strzalka) strzalka.textContent = rozwinieta ? '▾' : '▸';
  }

  function oznacz(b, jest) {
    b.classList.toggle('aktywna', jest);
    if (jest) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }

  // zaznacza w panelu bieżącą sekcję i opcję (klasa "aktywna")
  function zaznaczAktywna() {
    const sekcja = aktualnaSekcja();
    panel.querySelectorAll('.menu-pozycja').forEach(b => oznacz(b, b.dataset.sekcja === sekcja));
    panel.querySelectorAll('.menu-podpozycja').forEach(b => {
      const g = grupaPodpozycji(b);
      oznacz(b, !!g && g.dataset.sekcja === sekcja && b.dataset.pod === aktualnaPodsekcja(g));
    });
  }

  function otworz() {
    zaznaczAktywna();
    const sekcja = aktualnaSekcja();
    grupy.forEach(g => ustawPodlista(g, g.dataset.sekcja === sekcja));   // opcje bieżącej sekcji od razu widać
    panel.classList.add('otwarty');
    tlo.classList.add('otwarty');
    document.body.classList.add('menu-otwarte');
    przycisk.setAttribute('aria-expanded', 'true');
    const start = panel.querySelector('.menu-podpozycja.aktywna')
      || panel.querySelector('.menu-pozycja.aktywna')
      || panel.querySelector('.menu-pozycja');
    if (start) start.focus();
  }

  function zamknij(przywrocFokus) {
    panel.classList.remove('otwarty');
    tlo.classList.remove('otwarty');
    document.body.classList.remove('menu-otwarte');
    przycisk.setAttribute('aria-expanded', 'false');
    if (przywrocFokus) przycisk.focus();
  }

  przycisk.addEventListener('click', () => (czyOtwarte() ? zamknij(true) : otworz()));
  zamknijBtn.addEventListener('click', () => zamknij(true));
  tlo.addEventListener('click', () => zamknij(false));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && czyOtwarte()) zamknij(true);
  });

  // zwykłe sekcje (Strona główna, Kalendarz, Zadania, Notatki, Hasła, Resources)
  panel.querySelectorAll('.menu-pozycja:not(.menu-grupa)').forEach(b => {
    b.addEventListener('click', () => {
      pokaz(b.dataset.sekcja);
      zamknij(true);
    });
  });

  // grupa tylko rozwija opcje, sekcja zmienia się po wyborze jednej z nich
  grupy.forEach(g => {
    g.addEventListener('click', () => ustawPodlista(g, podlistaGrupy(g).hidden));
  });
  panel.querySelectorAll('.menu-podpozycja').forEach(b => {
    b.addEventListener('click', () => {
      const g = grupaPodpozycji(b);
      if (!g) return;
      pokaz(g.dataset.sekcja);
      const przelacz = window[PRZELACZNIKI[g.dataset.sekcja]];
      if (typeof przelacz === 'function') przelacz(b.dataset.pod);
      zamknij(true);
    });
  });

  // po wylogowaniu (cała aplikacja znów ukryta) panel ma być zamknięty
  if (aplikacja) {
    new MutationObserver(() => { if (aplikacja.hidden) zamknij(false); })
      .observe(aplikacja, { attributes: true, attributeFilter: ['hidden'] });
  }
})();
