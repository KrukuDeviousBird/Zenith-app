// ===== RANGI ZA SEKCJE =====
// Ranga w sekcji ma 5 poziomów. Poziom to wyższy z dwóch: według czasu w sekcji (czas.js, sql/uzytkownicy/czas.sql)
// albo według aktywności (statystyki użytkowników + liczniki archiwum, które nie maleją).
// Progi, nazwy poziomów, kolory i włączanie sekcji zmienia admin (Użytkownicy → Rangi, tabela rangi_ustawienia).
// Właściciel może ukryć rangę (profile_dodatki.rangi_ukryte). SQL: sql/uzytkownicy/rangi.sql.

const RA_POZIOMY_DOM = ['Nowicjusz', 'Bywalec', 'Znawca', 'Mistrz', 'Legenda'];
const RA_CZAS_DOM = [1, 5, 20, 50, 150];   // godziny w sekcji, wspólne dla wszystkich sekcji
const RA_SEKCJE_DOM = {
  zadania: { nazwa: 'Zadania', zrodla: [
    { pole: 'zadania_zrobione', opis: ['zrobione zadanie', 'zrobione zadania', 'zrobionych zadań'], progi: [5, 25, 100, 300, 1000] }] },
  notatki: { nazwa: 'Notatki', zrodla: [
    { pole: 'notatki', opis: ['notatka', 'notatki', 'notatek'], progi: [3, 15, 50, 150, 500] }] },
  kalendarz: { nazwa: 'Kalendarz', zrodla: [
    { pole: 'wydarzenia', opis: ['wydarzenie', 'wydarzenia', 'wydarzeń'], progi: [3, 15, 50, 150, 500] }] },
  trening: { nazwa: 'Trening', zrodla: [
    { pole: 'treningi', opis: ['trening', 'treningi', 'treningów'], progi: [1, 10, 50, 150, 400] }] },
  nauka: { nazwa: 'Nauka', zrodla: [
    { pole: 'powtorki', opis: ['powtórka', 'powtórki', 'powtórek'], progi: [50, 250, 1000, 3000, 10000] },
    { pole: 'minuty_nauki', opis: ['minuta nauki', 'minuty nauki', 'minut nauki'], progi: [60, 300, 1200, 3000, 9000] }] },
  linki: { nazwa: 'Linki', zrodla: [
    { pole: 'linki', opis: ['link', 'linki', 'linków'], progi: [5, 25, 75, 200, 500] }] },
  hasla: { nazwa: 'Hasła', zrodla: [] },   // tylko czas: liczba haseł jest prywatna
};
const RA_KOLOR_ZAPAS = '#A7A7E1';

let raCzas = {};          // user_id → { sekcja → sekundy } (rangi_czas)
let raUkryte = {};        // user_id → [sekcje ukryte przez właściciela]
let raDaneAdmina = {};    // różnice od domyślnych z tabeli rangi_ustawienia
let raBrakCzasu = false;  // brak funkcji rangi_czas (nie uruchomiono rangi.sql)
let raBrakTabeli = false; // brak tabeli rangi_ustawienia
let raBrakKolumny = false;// brak kolumny profile_dodatki.rangi_ukryte

function raOdmiana(n, formy) {
  const c = Math.abs(Math.round(n));
  if (c === 1) return formy[0];
  const d = c % 10, s = c % 100;
  return d >= 2 && d <= 4 && (s < 12 || s > 14) ? formy[1] : formy[2];
}

function raKolorSekcji(s) {
  return (typeof CZ_KOLORY === 'object' && CZ_KOLORY[s]) || RA_KOLOR_ZAPAS;
}

// 5 liczb > 0, ściśle rosnących (całkowite, gdy calkowite)
function raPoprawneProgi(p, calkowite) {
  if (!Array.isArray(p) || p.length !== 5) return false;
  return p.every((x, i) => typeof x === 'number' && isFinite(x) && x > 0 && x <= 1000000
    && (!calkowite || Number.isInteger(x)) && (i === 0 || x > p[i - 1]));
}

// z dowolnego obiektu zostawia tylko poprawne ustawienia (do wczytania z bazy i zapisu z formularza)
function raPoprawUstawienia(dane) {
  const wynik = {};
  if (!dane || typeof dane !== 'object') return wynik;
  if (Array.isArray(dane.poziomy) && dane.poziomy.length === 5
    && dane.poziomy.every((x) => typeof x === 'string' && x.trim().length >= 1 && x.trim().length <= 20))
    wynik.poziomy = dane.poziomy.map((x) => x.trim());
  if (raPoprawneProgi(dane.czas, false)) wynik.czas = dane.czas.slice();
  if (dane.sekcje && typeof dane.sekcje === 'object') {
    Object.entries(dane.sekcje).forEach(([s, d]) => {
      const dom = RA_SEKCJE_DOM[s];
      if (!dom || !d || typeof d !== 'object') return;
      const sek = {};
      if (typeof d.kolor === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.kolor)) sek.kolor = d.kolor.toUpperCase();
      if (typeof d.wlaczona === 'boolean') sek.wlaczona = d.wlaczona;
      if (d.progi && typeof d.progi === 'object') {
        const progi = {};
        dom.zrodla.forEach((z) => { if (raPoprawneProgi(d.progi[z.pole], true)) progi[z.pole] = d.progi[z.pole].slice(); });
        if (Object.keys(progi).length) sek.progi = progi;
      }
      if (Object.keys(sek).length) (wynik.sekcje || (wynik.sekcje = {}))[s] = sek;
    });
  }
  // rangi treningowe (js/trprofil.js)
  if (dane.trening && typeof tpPoprawUstawienia === 'function') {
    const t = tpPoprawUstawienia(dane.trening);
    if (Object.keys(t).length) wynik.trening = t;
  }
  return wynik;
}

// pełne ustawienia: domyślne + poprawne różnice od admina
function raUstawienia(roznice) {
  const r = raPoprawUstawienia(roznice === undefined ? raDaneAdmina : roznice);
  const sekcje = {};
  Object.entries(RA_SEKCJE_DOM).forEach(([s, dom]) => {
    const d = (r.sekcje || {})[s] || {};
    sekcje[s] = {
      nazwa: dom.nazwa,
      kolor: d.kolor || raKolorSekcji(s),
      wlaczona: d.wlaczona !== false,
      zrodla: dom.zrodla.map((z) => ({ pole: z.pole, opis: z.opis, progi: ((d.progi || {})[z.pole] || z.progi).slice() })),
    };
  });
  return { poziomy: (r.poziomy || RA_POZIOMY_DOM).slice(), czas: (r.czas || RA_CZAS_DOM).slice(), sekcje, trening: r.trening || {} };
}

function raPoziom(wartosc, progi) {
  const w = Number(wartosc) || 0;
  return progi.filter((p) => w >= p).length;
}

// czas osoby w sekcjach (s); u mnie doliczony czas jeszcze niewysłany z tej przeglądarki
function raCzasOsoby(id) {
  const wynik = Object.assign({}, raCzas[id] || {});
  if (id === mojeId && typeof czLokalne === 'function') {
    try {
      Object.values(czLokalne()).forEach((sekcje) => Object.entries(sekcje).forEach(([s, sek]) => {
        wynik[s] = (wynik[s] || 0) + sek;
      }));
    } catch (e) { /* bez niewysłanego czasu */ }
  }
  return wynik;
}

function raTekstCzasu(godziny) {
  if (godziny < 1) return Math.max(1, Math.ceil(godziny * 60)) + ' min';
  const g = Math.ceil(godziny * 10) / 10;
  return g.toLocaleString('pl-PL') + ' h';
}

// rangi osoby we wszystkich włączonych sekcjach (także poziom 0)
function raRangi(u, ustawienia) {
  const us = ustawienia || raUstawienia();
  const czas = raCzasOsoby(u.user_id);
  const ukryte = raUkryte[u.user_id] || [];
  const wynik = [];
  Object.entries(us.sekcje).forEach(([s, sek]) => {
    if (!sek.wlaczona) return;
    const zrodla = [{ czas: true, wartosc: (czas[s] || 0) / 3600, progi: us.czas }]
      .concat(sek.zrodla.map((z) => ({ wartosc: Number(u[z.pole]) || 0, progi: z.progi, opis: z.opis })));
    const poziom = Math.max(...zrodla.map((z) => raPoziom(z.wartosc, z.progi)));
    let ulamek = 1;
    let brakuje = 'najwyższy poziom';
    if (poziom < 5) {
      ulamek = Math.max(...zrodla.map((z) => {
        const od = poziom ? z.progi[poziom - 1] : 0;
        return Math.min(1, Math.max(0, (z.wartosc - od) / (z.progi[poziom] - od)));
      }));
      const teksty = [];
      zrodla.forEach((z) => {
        if (z.czas) {
          if (!raBrakCzasu) teksty.push(raTekstCzasu(z.progi[poziom] - z.wartosc));
          return;
        }
        const n = Math.ceil(z.progi[poziom] - z.wartosc);
        teksty.push(n + ' ' + raOdmiana(n, z.opis));
      });
      // czas na końcu: „jeszcze 12 zadań albo 3 h”
      if (!raBrakCzasu && teksty.length > 1) teksty.push(teksty.shift());
      brakuje = teksty.length ? 'jeszcze ' + teksty.join(' albo ') : 'liczy się tylko czas w sekcji';
    }
    wynik.push({
      sekcja: s, nazwa: sek.nazwa, kolor: sek.kolor, poziom,
      nazwaPoziomu: poziom ? us.poziomy[poziom - 1] : '',
      ukryta: ukryte.includes(s),
      postep: { ulamek, brakuje },
    });
  });
  return wynik;
}

// czas, ustawienia admina i ukryte rangi z bazy; błędy = działamy na tym, co jest
async function raWczytaj() {
  const [c, u, k] = await Promise.all([
    db.rpc('rangi_czas'),
    db.from('rangi_ustawienia').select('dane').eq('id', 1).maybeSingle(),
    db.from('profile_dodatki').select('user_id, rangi_ukryte'),
  ]);
  raBrakCzasu = !!c.error;
  raCzas = {};
  if (!c.error) (c.data || []).forEach((w) => {
    (raCzas[w.user_id] || (raCzas[w.user_id] = {}))[w.sekcja] = Number(w.sekundy) || 0;
  });
  raBrakTabeli = !!u.error;
  raDaneAdmina = !u.error && u.data && u.data.dane ? u.data.dane : {};
  if (!u.error && typeof tpDaneAdmina !== 'undefined') tpDaneAdmina = raDaneAdmina.trening || {};   // Trening → Profil
  raBrakKolumny = !!k.error;
  raUkryte = {};
  if (!k.error) (k.data || []).forEach((w) => { raUkryte[w.user_id] = Array.isArray(w.rangi_ukryte) ? w.rangi_ukryte : []; });
  const braki = [c, u, k].filter((x) => x.error).map((x) => x.error.message);
  if (braki.length) console.warn('Rangi: uruchom sql/uzytkownicy/rangi.sql (' + braki.join('; ') + ')');
}

// ===== znaczki i panel w profilu =====

function raEl(tag, klasa, tekst) {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

// zdobyte, widoczne rangi: od najwyższego poziomu, przy remisie kolejność sekcji
function raWidoczne(u) {
  return raRangi(u).filter((r) => r.poziom > 0 && !r.ukryta)
    .map((r, i) => ({ r, i })).sort((a, b) => b.r.poziom - a.r.poziom || a.i - b.i).map((x) => x.r);
}

function raZnaczek(r, tekst) {
  const z = raEl('span', 'raZnaczek', tekst);
  z.dataset.sekcja = r.sekcja;
  z.style.setProperty('--ra-kolor', r.kolor);
  z.title = r.nazwa + ': ' + r.nazwaPoziomu + ' (poziom ' + r.poziom + ' z 5)';
  return z;
}

// pigułki „Zadania · Mistrz”; max = ile pokazać, reszta jako „+N”
function raZnaczki(u, opcje) {
  const max = (opcje && opcje.max) || Infinity;
  const kont = raEl('span', 'raZnaczki');
  const rangi = raWidoczne(u);
  rangi.slice(0, max).forEach((r) => kont.append(raZnaczek(r, r.nazwa + ' · ' + r.nazwaPoziomu)));
  if (rangi.length > max) {
    const wiecej = raEl('span', 'raWiecej', '+' + (rangi.length - max));
    wiecej.title = rangi.slice(max).map((r) => r.nazwa + ' · ' + r.nazwaPoziomu).join(', ');
    kont.append(wiecej);
  }
  return kont;
}

function raWiersz(r, moje) {
  const w = raEl('div', 'raWiersz');
  w.dataset.sekcja = r.sekcja;
  w.style.setProperty('--ra-kolor', r.kolor);
  if (r.ukryta) w.classList.add('raUkryta');
  if (!r.poziom) w.classList.add('raBrak');
  w.append(raEl('span', 'raNazwa', r.nazwa));
  w.append(r.poziom ? raZnaczek(r, r.nazwaPoziomu) : raEl('span', 'raBezPoziomu', '—'));
  const pasek = raEl('div', 'raPasek');
  const wyp = raEl('div', 'raPasekWypelnienie');
  wyp.style.width = Math.round(r.postep.ulamek * 1000) / 10 + '%';
  pasek.append(wyp);
  pasek.setAttribute('role', 'progressbar');
  pasek.setAttribute('aria-label', r.nazwa + ': postęp do następnego poziomu');
  pasek.setAttribute('aria-valuemin', '0');
  pasek.setAttribute('aria-valuemax', '100');
  pasek.setAttribute('aria-valuenow', String(Math.round(r.postep.ulamek * 100)));
  w.append(pasek, raEl('span', 'raBrakuje', r.postep.brakuje));
  if (moje && r.poziom) {
    const l = raEl('label', 'raPokazL');
    const c = raEl('input', 'raPokaz');
    c.type = 'checkbox';
    c.checked = !r.ukryta;
    c.disabled = raBrakKolumny;
    c.onchange = () => raPrzelaczPokazywanie(c, r.sekcja);
    l.append(c, document.createTextNode(' Pokazuj w profilu'));
    w.append(l);
  } else if (moje) {
    w.append(raEl('span', 'raPokazPusty'));   // ta sama siatka co w wierszach z przełącznikiem
  }
  return w;
}

// panel „Rangi” pod czasem w sekcjach; moje = przełączniki „Pokazuj w profilu”
function raPanel(u, moje) {
  const p = raEl('section', 'raPanel' + (moje ? ' raMoje' : ''));
  p.append(raEl('h3', 'raTytul', 'Rangi'));
  if (moje && raBrakKolumny) p.append(raEl('p', 'raInfo', 'Ukrywanie rang zadziała po uruchomieniu sql/uzytkownicy/rangi.sql.'));
  const lista = raEl('div', 'raLista');
  const rangi = raRangi(u).filter((r) => moje || !r.ukryta);
  rangi.forEach((r) => lista.append(raWiersz(r, moje)));
  if (!rangi.length) lista.append(raEl('p', 'raPusto', 'Brak rang do pokazania.'));
  const kom = raEl('p', 'raKomunikat');
  kom.setAttribute('role', 'status');
  p.append(lista, kom);
  return p;
}

// zapis listy ukrytych rang (update, a gdy nie ma wiersza profilu: insert, bez user_id)
async function raUstawUkrycie(sekcja, ukryj) {
  const stare = raUkryte[mojeId] || [];
  const nowe = ukryj ? Array.from(new Set(stare.concat(sekcja))) : stare.filter((s) => s !== sekcja);
  const dane = { rangi_ukryte: nowe };
  const { data, error } = await db.from('profile_dodatki').update(dane).eq('user_id', mojeId).select('user_id');
  if (error) return false;
  if (!data || data.length === 0) {
    const { error: e2 } = await db.from('profile_dodatki').insert(dane);
    if (e2) return false;
  }
  raUkryte[mojeId] = nowe;
  return true;
}

async function raPrzelaczPokazywanie(c, sekcja) {
  const panel = c.closest('.raPanel');
  const kom = panel.querySelector('.raKomunikat');
  const ukryj = !c.checked;
  c.disabled = true;
  kom.textContent = '';
  const ok = await raUstawUkrycie(sekcja, ukryj);
  c.disabled = false;
  if (!ok) {
    c.checked = ukryj;
    kom.textContent = 'Nie udało się zapisać. Spróbuj ponownie.';
    return;
  }
  c.closest('.raWiersz').classList.toggle('raUkryta', ukryj);
  // odśwież pigułki w mojej wizytówce
  const profil = panel.parentElement;
  const stare = profil && profil.querySelector('.uzWizytowka .raZnaczki');
  const ja = typeof uzStaty !== 'undefined' && uzStaty.find((u) => u.user_id === mojeId);
  if (stare && ja) stare.replaceWith(raZnaczki(ja));
}

// ===== ustawienia rang dla admina (Użytkownicy → Rangi) =====

function raAdmPole(klasa, wartosc, opis, dane) {
  const p = raEl('input', klasa);
  p.type = 'text';
  p.value = String(wartosc);
  p.setAttribute('aria-label', opis);
  Object.entries(dane || {}).forEach(([k, v]) => { p.dataset[k] = v; });
  return p;
}

function raAdmProgi(sekcja, pole, progi, opis) {
  const kont = raEl('span', 'raAdmProgi');
  progi.forEach((x, i) => kont.append(raAdmPole('raAdmProg', String(x).replace('.', ','), opis + ', poziom ' + (i + 1),
    { sekcja, pole })));
  return kont;
}

// formularz z ustawieniami us (pełnymi, z raUstawienia)
function raAdmFormularz(us) {
  const A = el('raAdmin');
  A.replaceChildren();
  const poz = raEl('fieldset', 'raAdmGrupa');
  poz.append(raEl('legend', '', 'Nazwy poziomów'));
  const pozLista = raEl('div', '');
  pozLista.id = 'raAdmPoziomy';
  us.poziomy.forEach((n, i) => pozLista.append(raAdmPole('raAdmPoziom', n, 'Nazwa poziomu ' + (i + 1))));
  poz.append(pozLista);

  const czas = raEl('fieldset', 'raAdmGrupa');
  czas.append(raEl('legend', '', 'Czas w sekcji (godziny, wspólny dla wszystkich sekcji)'));
  const czasP = raAdmProgi('', 'czas', us.czas, 'Czas w godzinach');
  czasP.id = 'raAdmCzas';
  czas.append(czasP);

  const sek = raEl('fieldset', 'raAdmGrupa');
  sek.append(raEl('legend', '', 'Sekcje'));
  Object.entries(us.sekcje).forEach(([s, d]) => {
    const w = raEl('div', 'raAdmSekcja');
    w.dataset.sekcja = s;
    const gora = raEl('div', 'raAdmSekcjaGora');
    gora.append(raEl('strong', 'raAdmNazwa', d.nazwa));
    const wl = raEl('label', 'raAdmWlaczonaL');
    const c = raEl('input', 'raAdmWlaczona');
    c.type = 'checkbox';
    c.checked = d.wlaczona;
    wl.append(c, document.createTextNode(' Włączona'));
    const kolor = raEl('input', 'raAdmKolor');
    kolor.type = 'color';
    kolor.value = d.kolor.toLowerCase();
    kolor.setAttribute('aria-label', 'Kolor sekcji ' + d.nazwa);
    const hex = raAdmPole('raAdmKolorHex', d.kolor.toUpperCase(), 'Kolor sekcji ' + d.nazwa + ' (#RRGGBB)');
    hex.maxLength = 7;
    gora.append(wl, kolor, hex, raEl('span', 'raAdmPodglad'));
    w.append(gora);
    if (!d.zrodla.length) w.append(raEl('p', 'raAdmBezZrodel', 'Tylko czas w sekcji (bez progów aktywności).'));
    d.zrodla.forEach((z) => {
      const linia = raEl('div', 'raAdmZrodlo');
      linia.append(raEl('span', 'raAdmZrodloNazwa', z.opis[2]), raAdmProgi(s, z.pole, z.progi, d.nazwa + ': ' + z.opis[2]));
      w.append(linia);
    });
    sek.append(w);
  });

  const przyciski = raEl('p', 'raAdmPrzyciski');
  const dom = raEl('button', 'btn', 'Przywróć domyślne');
  dom.id = 'raAdmDomyslne';
  dom.type = 'button';
  dom.onclick = () => { raAdmFormularz(raUstawienia({})); el('raAdmInfo').textContent = 'Wypełniono domyślnymi. Zapisz, żeby zatwierdzić.'; };
  const odrzuc = raEl('button', 'btn', 'Odrzuć');
  odrzuc.id = 'raAdmOdrzuc';
  odrzuc.type = 'button';
  odrzuc.onclick = () => { raAdmFormularz(raUstawienia()); el('raAdmBlad').textContent = ''; el('raAdmInfo').textContent = ''; };
  const zapisz = raEl('button', 'btn', 'Zapisz');
  zapisz.id = 'raAdmZapisz';
  zapisz.type = 'button';
  zapisz.disabled = raBrakTabeli;
  zapisz.onclick = raZapiszAdmin;
  przyciski.append(dom, odrzuc, zapisz);

  const trening = typeof tpAdmFormularz === 'function' ? tpAdmFormularz(tpUstawienia(us.trening || {})) : null;   // rangi treningowe
  A.append(poz, czas, sek, ...(trening ? [trening] : []), przyciski);
  raAdmPodglad();
}

// pigułka „Sekcja · nazwa poziomu 4” w kolorze z formularza
function raAdmPodglad() {
  const A = el('raAdmin');
  const poz = [...A.querySelectorAll('.raAdmPoziom')].map((p) => p.value.trim());
  A.querySelectorAll('.raAdmSekcja').forEach((w) => {
    const hex = w.querySelector('.raAdmKolorHex').value.trim();
    const kolor = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : w.querySelector('.raAdmKolor').value;
    const r = { sekcja: w.dataset.sekcja, nazwa: w.querySelector('.raAdmNazwa').textContent, kolor, poziom: 4, nazwaPoziomu: poz[3] || '…' };
    w.querySelector('.raAdmPodglad').replaceChildren(raZnaczek(r, r.nazwa + ' · ' + r.nazwaPoziomu));
    w.classList.toggle('raAdmWylaczona', !w.querySelector('.raAdmWlaczona').checked);
  });
}

function raAdmLiczba(tekst, calkowita) {
  const t = String(tekst).trim().replace(',', '.');
  if (calkowita ? !/^\d+$/.test(t) : !/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

// 5 pól progów: liczby > 0, rosnące; złe pola dostają .zly
function raAdmCzytajProgi(pola, calkowite) {
  let ok = true;
  const wart = pola.map((p) => raAdmLiczba(p.value, calkowite));
  pola.forEach((p, i) => {
    const zly = !(wart[i] > 0 && wart[i] <= 1000000) || (i > 0 && !(wart[i] > wart[i - 1]));
    p.classList.toggle('zly', zly);
    if (zly) ok = false;
  });
  return ok ? wart : null;
}

const raRowne = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// formularz → { dane: różnice od domyślnych, bledy: [] }
function raZbierzFormularz() {
  const A = el('raAdmin');
  const bledy = [];
  const dane = {};
  const pozPola = [...A.querySelectorAll('.raAdmPoziom')];
  const poz = pozPola.map((p) => p.value.trim());
  pozPola.forEach((p, i) => p.classList.toggle('zly', !(poz[i].length >= 1 && poz[i].length <= 20)));
  if (pozPola.some((p) => p.classList.contains('zly'))) bledy.push('Nazwa poziomu musi mieć od 1 do 20 znaków.');
  else if (!raRowne(poz, RA_POZIOMY_DOM)) dane.poziomy = poz;

  const czas = raAdmCzytajProgi([...A.querySelectorAll('.raAdmProg[data-pole="czas"]')], false);
  if (!czas) bledy.push('Progi czasu muszą być liczbami większymi od zera, rosnąco.');
  else if (!raRowne(czas, RA_CZAS_DOM)) dane.czas = czas;

  let zleProgi = false;
  A.querySelectorAll('.raAdmSekcja').forEach((w) => {
    const s = w.dataset.sekcja;
    const dom = RA_SEKCJE_DOM[s];
    const roz = {};
    const hexPole = w.querySelector('.raAdmKolorHex');
    const hex = hexPole.value.trim().toUpperCase();
    const dobryKolor = /^#[0-9A-F]{6}$/.test(hex);
    hexPole.classList.toggle('zly', !dobryKolor);
    if (!dobryKolor) bledy.push(dom.nazwa + ': kolor musi mieć postać #RRGGBB.');
    else if (hex !== raKolorSekcji(s).toUpperCase()) roz.kolor = hex;
    if (!w.querySelector('.raAdmWlaczona').checked) roz.wlaczona = false;
    dom.zrodla.forEach((z) => {
      const p = raAdmCzytajProgi([...w.querySelectorAll('.raAdmProg[data-pole="' + z.pole + '"]')], true);
      if (!p) zleProgi = true;
      else if (!raRowne(p, z.progi)) (roz.progi || (roz.progi = {}))[z.pole] = p;
    });
    if (Object.keys(roz).length) (dane.sekcje || (dane.sekcje = {}))[s] = roz;
  });
  if (zleProgi) bledy.push('Progi aktywności muszą być liczbami całkowitymi większymi od zera, rosnąco.');
  if (typeof tpZbierzFormularz === 'function') {
    const t = tpZbierzFormularz();
    bledy.push(...t.bledy);
    if (Object.keys(t.dane).length) dane.trening = t.dane;
  }
  return { dane, bledy };
}

async function raZapiszAdmin() {
  const blad = el('raAdmBlad');
  const info = el('raAdmInfo');
  info.textContent = '';
  const { dane, bledy } = raZbierzFormularz();
  if (bledy.length) { blad.textContent = bledy.join(' '); return; }
  blad.textContent = '';
  if (!confirm('Zapisać ustawienia rang? Zmiana dotyczy wszystkich użytkowników.')) return;
  const przycisk = el('raAdmZapisz');
  przycisk.disabled = true;
  const { error } = await db.from('rangi_ustawienia').upsert({ id: 1, dane });
  przycisk.disabled = false;
  if (error) { blad.textContent = 'Nie udało się zapisać: ' + error.message; return; }
  raDaneAdmina = dane;
  if (typeof tpDaneAdmina !== 'undefined') { tpDaneAdmina = dane.trening || {}; if (tpSerie !== null) tpRysuj(); }
  raAdmFormularz(raUstawienia());
  info.textContent = 'Zapisano ✓ Inni zobaczą zmiany po ponownym wczytaniu Użytkowników.';
}

async function raRysujAdmin() {
  const A = el('raAdmin');
  const blad = el('raAdmBlad');
  el('raAdmInfo').textContent = '';
  blad.textContent = '';
  if (jestemAdminem !== true) {
    A.replaceChildren(raEl('p', 'raPusto', 'Ustawienia rang może zmieniać tylko administrator.'));
    return;
  }
  await raWczytaj();
  if (raBrakTabeli) blad.textContent = 'Ustawienia rang zadziałają po uruchomieniu sql/uzytkownicy/rangi.sql w Supabase. Na razie rangi liczą się z domyślnych progów.';
  raAdmFormularz(raUstawienia());
}

// podgląd na żywo i synchronizacja koloru (jeden nasłuch na całą podstronę)
document.addEventListener('input', (e) => {
  const A = el('raAdmin');
  if (!A || !A.contains(e.target)) return;
  const w = e.target.closest('.raAdmSekcja');
  if (e.target.classList.contains('raAdmKolor') && w) w.querySelector('.raAdmKolorHex').value = e.target.value.toUpperCase();
  if (e.target.classList.contains('raAdmKolorHex') && w && /^#[0-9a-fA-F]{6}$/.test(e.target.value.trim()))
    w.querySelector('.raAdmKolor').value = e.target.value.trim().toLowerCase();
  e.target.classList.remove('zly');
  raAdmPodglad();
});
document.addEventListener('change', (e) => {
  const A = el('raAdmin');
  if (A && A.contains(e.target) && e.target.classList.contains('raAdmWlaczona')) raAdmPodglad();
});
