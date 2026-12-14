// Admin: terminal SQL i pod nim edytor tabel. Tylko dla administratora (jak Resources).
// Przy każdym wejściu do sekcji konsola prosi o PIN (jeden z dwóch). Sesja trwa 15 min od ostatniego zapytania.
// Wszystko sprawdza baza (admin, PIN, sesja, limit prób): funkcje z admin.sql. Token sesji żyje tylko w pamięci strony.

const AD_SESJA_MS = 15 * 60 * 1000;
const AD_NA_STRONE = 50;                     // wierszy na stronę w edytorze tabel
const AD_MAX_SZER = 40;                      // maks. szerokość kolumny w wyniku w terminalu (znaki)
const AD_CZYTAJACE = ['select', 'with', 'values', 'table', 'show', 'explain'];
const AD_TRYBY_PIN = ['pin', 'potw', 'nowy1', 'nowy1b', 'nowy2', 'nowy2b', 'nowy3', 'nowy3b', 'bypass1', 'bypass2'];
const AD_TRYBY_TEKST = ['nowy3', 'nowy3b', 'bypass1', 'bypass2'];   // kod awaryjny: dowolne znaki

let adToken = null;                          // token sesji z admin_odblokuj()
let adTylkoOdczyt = true;                    // domyślnie włączony przy każdym wejściu
let adTryb = 'czekaj';                       // pin | nowy1 | nowy1b | nowy2 | nowy2b | sql | czekaj
let adNowePiny = {};
let adPotwRodzaj = 'pin';                    // co potwierdzamy przed zmianą: 'pin' (/pin) albo 'bypass' (/bypass)
let adMaBypass = false;                      // czy kod awaryjny jest ustawiony (z admin_stan)
let adKomendy = [];                          // historia poleceń (strzałki)
let adKomendaNr = 0;
let adZegar = null;                          // koniec sesji po bezczynności
let adOdliczanie = null;                     // odświeżanie licznika w pasku
let adKoniecSesji = 0;
let adKoniecBlokady = null;                  // zdjęcie czerwonej blokady po czasie
let adMrugZegar = null;
let adGlitchZegar = null;
let adPotwierdzenie = null;                  // funkcja kończąca pytanie Tak/Nie
let adDziennikPokazany = false;
const AD_PREFIKS_KLUCZ = 'zenithAdminPrefiks';
let adPrefiks = '/';                         // prefiks poleceń konsoli (zmiana: /prefix znak), zapamiętany w localStorage
try {
  const zapisany = localStorage.getItem(AD_PREFIKS_KLUCZ);
  if (zapisany && adPoprawnyPrefiks(zapisany)) adPrefiks = zapisany;
} catch (e) { /* brak localStorage: zostaje / */ }
let adEd = { tabela: null, kolumny: [], pk: [], wiersze: [], strona: 0, ile: 0, zmiany: new Map(), nowe: [] };

// ===== pomocniki =====

function adIdent(nazwa) {
  return '"' + String(nazwa).replace(/"/g, '""') + '"';
}

function adLit(wartosc) {
  return wartosc === null || wartosc === undefined ? 'NULL' : "'" + String(wartosc).replace(/'/g, "''") + "'";
}

function adOdmiana(n) {
  if (n === 1) return 'wiersz';
  const j = n % 10, d = n % 100;
  return j >= 2 && j <= 4 && (d < 12 || d > 14) ? 'wiersze' : 'wierszy';
}

function adGodzina(iso) {
  return new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}

// wyjście terminala dzieli się na bloki (.adBlok), po jednym na każde wejście do sekcji.
// Ostatni blok ma wysokość co najmniej okna terminala, więc po wejściu nowy tekst zaczyna się u góry,
// a poprzednie wejścia są ukryte nad nim (do odczytania po przewinięciu w górę).
function adBiezacyBlok() {
  const wyj = el('adWyjscie');
  let blok = wyj.lastElementChild;
  if (!blok || !blok.classList.contains('adBlok')) {
    blok = document.createElement('div');
    blok.className = 'adBlok';
    wyj.append(blok);
  }
  return blok;
}

function adNowyBlok() {
  const poprzedni = el('adWyjscie').lastElementChild;
  if (poprzedni) poprzedni.style.minHeight = '';
  const blok = document.createElement('div');
  blok.className = 'adBlok';
  el('adWyjscie').append(blok);
  adNaDol();
}

function adNaDol() {
  const t = el('adTerminal');
  const blok = el('adWyjscie').lastElementChild;
  if (blok && t.clientHeight) {
    const s = getComputedStyle(t);
    const wolne = t.clientHeight - parseFloat(s.paddingBottom) - el('adLinia').offsetHeight;
    blok.style.minHeight = Math.max(0, wolne) + 'px';
  }
  t.scrollTop = t.scrollHeight;
}

// dopisuje linię do terminala
function adDopisz(tekst, klasa) {
  const d = document.createElement('div');
  d.className = 'adWiersz' + (klasa ? ' ' + klasa : '');
  d.textContent = tekst;
  adBiezacyBlok().append(d);
  adNaDol();
  return d;
}

// echo polecenia z zachętą
function adEcho(tekst) {
  tekst.split('\n').forEach((linia, i) => adDopisz((i === 0 ? 'zenith=# ' : '       > ') + linia, 'adEcho'));
}

function adPrzycisk(tekst, onclick, klasa = 'btn') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = klasa + ' adMaly';
  b.textContent = tekst;
  b.onclick = onclick;
  return b;
}

// dzieli tekst na polecenia po ';' (z pominięciem napisów, $$...$$ i komentarzy)
function adPodzielSql(tekst) {
  const zdania = [];
  let biez = '';
  let i = 0;
  while (i < tekst.length) {
    const c = tekst[i];
    const dwa = tekst.substr(i, 2);
    if (dwa === '--') {
      const k = tekst.indexOf('\n', i);
      i = k < 0 ? tekst.length : k;
      continue;
    }
    if (dwa === '/*') {
      const k = tekst.indexOf('*/', i + 2);
      i = k < 0 ? tekst.length : k + 2;
      biez += ' ';
      continue;
    }
    if (c === "'" || c === '"') {
      let k = i + 1;
      while (k < tekst.length) {
        if (tekst[k] === c) {
          if (tekst[k + 1] === c) { k += 2; continue; }
          break;
        }
        k++;
      }
      biez += tekst.slice(i, k + 1);
      i = k + 1;
      continue;
    }
    if (c === '$') {
      const m = tekst.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (m) {
        const k = tekst.indexOf(m[0], i + m[0].length);
        const koniec = k < 0 ? tekst.length : k + m[0].length;
        biez += tekst.slice(i, koniec);
        i = koniec;
        continue;
      }
    }
    if (c === ';') {
      if (biez.trim()) zdania.push(biez.trim());
      biez = '';
      i++;
      continue;
    }
    biez += c;
    i++;
  }
  if (biez.trim()) zdania.push(biez.trim());
  return zdania;
}

// czy polecenie może zmienić bazę (wtedy w trybie zapisu pytamy o potwierdzenie)
function adCzyZmienia(sql) {
  const slowo = (sql.match(/^[A-Za-z]+/) || [''])[0].toLowerCase();
  if (!AD_CZYTAJACE.includes(slowo)) return true;
  if (slowo === 'with' || slowo === 'explain') return /\b(insert|update|delete|merge|truncate)\b/i.test(sql);
  return false;
}

// wartość z bazy jako tekst do tabelki w terminalu
function adTekstWartosci(v) {
  if (v === null || v === undefined) return 'NULL';
  const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
  const jednaLinia = t.replace(/\r?\n/g, '↵');
  return jednaLinia.length > AD_MAX_SZER ? jednaLinia.slice(0, AD_MAX_SZER - 1) + '…' : jednaLinia;
}

// wynik jako tabelka w stylu psql
function adTabelaTekst(wiersze) {
  const kolumny = Object.keys(wiersze[0]);
  const dane = wiersze.map((w) => kolumny.map((k) => adTekstWartosci(w[k])));
  const szer = kolumny.map((k, i) => Math.max(Math.min(k.length, AD_MAX_SZER), ...dane.map((d) => d[i].length)));
  const linia = (komorki) => ' ' + komorki.map((t, i) => t.padEnd(szer[i])).join(' | ');
  return [
    linia(kolumny.map((k) => (k.length > AD_MAX_SZER ? k.slice(0, AD_MAX_SZER - 1) + '…' : k))),
    szer.map((s) => '-'.repeat(s + 2)).join('+'),
    ...dane.map(linia),
  ];
}

// ===== zachęta: PIN albo SQL =====

function adUstawTryb(tryb, zacheta) {
  adTryb = tryb;
  const pin = AD_TRYBY_PIN.includes(tryb);
  el('adPin').hidden = !pin;
  if (pin && !el('adTerminal').classList.contains('adZablokowana')) el('adPin').setAttribute('inputmode',
    AD_TRYBY_TEKST.includes(tryb) || (tryb === 'potw' && adPotwRodzaj === 'bypass' && adMaBypass) ? 'text' : 'numeric');
  el('adWejscie').hidden = tryb !== 'sql';
  // w czasie blokady bez zachęty: nic nie zdradza, że pole przyjmuje kod awaryjny
  const zablokowana = el('adTerminal').classList.contains('adZablokowana');
  el('adZacheta').textContent = pin && zablokowana ? '' : (zacheta || '');
  el('adZacheta').htmlFor = pin ? 'adPin' : 'adWejscie';
  if (tryb !== 'czekaj' && !el('admin').hidden) (pin ? el('adPin') : el('adWejscie')).focus({ preventScroll: true });
  adNaDol();
}

function adPokazTryb() {
  const b = el('adTrybBtn');
  b.textContent = adTylkoOdczyt ? 'Tylko odczyt: wł.' : 'Tylko odczyt: wył. (zapis)';
  b.setAttribute('aria-pressed', String(adTylkoOdczyt));
  el('adTerminal').classList.toggle('zapis', !adTylkoOdczyt);
  el('admin').classList.toggle('adZapis', !adTylkoOdczyt);
}

function adPrzelaczTryb() {
  adTylkoOdczyt = !adTylkoOdczyt;
  adPokazTryb();
  adDopisz(adTylkoOdczyt
    ? 'Tryb: tylko do odczytu (zmiany są cofane).'
    : 'Tryb: ZAPIS. Zmiany zapisują się w bazie (przed każdą zapytam o potwierdzenie).', adTylkoOdczyt ? 'adInfo' : 'adOstrzezenie');
  if (adTryb === 'sql') el('adWejscie').focus({ preventScroll: true });
}

function adPokazCzas() {
  const s = Math.max(0, Math.round((adKoniecSesji - Date.now()) / 1000));
  el('adCzas').textContent = adToken ? 'sesja: ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '';
}

function adOdnowSesje() {
  adKoniecSesji = Date.now() + AD_SESJA_MS;
  clearTimeout(adZegar);
  adZegar = setTimeout(adSesjaWygasla, AD_SESJA_MS);
  if (!adOdliczanie) adOdliczanie = setInterval(adPokazCzas, 1000);
  adPokazCzas();
}

// czyści stan odblokowania w przeglądarce (bez wołania bazy)
function adZablokujLokalnie() {
  adToken = null;
  clearTimeout(adZegar);
  clearInterval(adOdliczanie);
  adZegar = null;
  adOdliczanie = null;
  if (adPotwierdzenie) adPotwierdzenie(false);
  el('adEdytor').hidden = true;
  el('adTrybBtn').disabled = true;
  el('adZablokujBtn').disabled = true;
  el('adStan').textContent = 'Konsola zablokowana';
  el('admin').classList.remove('odblokowana');
  adPokazCzas();
}

// zablokowanie także w bazie (token przestaje działać)
function adZablokuj(powod) {
  const token = adToken;
  adZablokujLokalnie();
  if (token) db.rpc('admin_zablokuj', { p_token: token }).then(({ error }) => { if (error) console.error('Admin:', error.message); });
  if (powod) adDopisz(powod, 'adSzary');
}

function adSesjaWygasla() {
  if (!adToken) return;
  adZablokuj('Sesja wygasła (15 min bez zapytań).');
  if (!el('admin').hidden) {
    adDopisz('Podaj PIN.', 'adInfo');
    adUstawTryb('pin', 'PIN:');
  } else {
    adUstawTryb('czekaj', '');
  }
}

// ===== wejście i wyjście z sekcji =====

async function adWejdz() {
  adZablokujLokalnie();
  adNowyBlok();
  adZdejmijBlokade();
  adTylkoOdczyt = true;
  adPokazTryb();
  adUstawTryb('czekaj', '');
  adDopisz('— ' + new Date().toLocaleString('pl-PL') + ' —', 'adSzary');
  const { data, error } = await db.rpc('admin_stan');
  if (el('admin').hidden) return;
  if (error) {
    adDopisz('Brak dostępu do konsoli: ' + error.message + ' (czy uruchomiono admin.sql i masz rolę admin?)', 'adBlad');
    return;
  }
  adMaBypass = !!data.bypass;
  if (!data.piny) {
    adDopisz('Nie ustawiono jeszcze PIN-ów. Ustaw dwa różne PIN-y (od 4 do 12 cyfr). Drugi przyda się, gdy zapomnisz pierwszego.', 'adInfo');
    adNowePiny = {};
    adUstawTryb('nowy1', 'Nowy PIN 1:');
    return;
  }
  if (data.blokada_do) {
    adUstawBlokade(data.blokada_do);
  } else {
    adOstrzezenieLinii(data.pozostalo);
    adDopisz('Podaj PIN.', 'adInfo');
  }
  adUstawTryb('pin', 'PIN:');
}

// ===== sygnały błędnego PIN-u i blokada =====

// mrugnięcie całej konsoli na czerwono (od 3. błędnego PIN-u)
function adMrugnij() {
  const t = el('adTerminal');
  t.classList.remove('adMrug');
  void t.offsetWidth;                         // restart animacji
  t.classList.add('adMrug');
  clearTimeout(adMrugZegar);
  adMrugZegar = setTimeout(() => t.classList.remove('adMrug'), 900);   // na wypadek braku animationend
}

// czerwona linia wpisywania, gdy zostały 2 próby lub mniej (przedostatnia i ostatnia)
function adOstrzezenieLinii(pozostalo) {
  el('adLinia').classList.toggle('adOstatnie', pozostalo !== undefined && pozostalo !== null && pozostalo <= 2);
}

// blokada po 5 błędach: cała konsola czerwona; pole zostaje (przyjmuje kod bypass, ale o tym nie mówimy)
function adUstawBlokade(doKiedy) {
  el('adTerminal').classList.remove('adMrug');
  el('adTerminal').classList.add('adZablokowana');
  el('adLinia').classList.remove('adOstatnie');
  el('adPin').setAttribute('inputmode', 'text');
  adDopisz('Za dużo błędnych PIN-ów. Konsola zablokowana do ' + adGodzina(doKiedy) + '.', 'adBlad');
  clearTimeout(adKoniecBlokady);
  adKoniecBlokady = setTimeout(() => {
    if (!el('adTerminal').classList.contains('adZablokowana')) return;
    adZdejmijBlokade();
    if (!el('admin').hidden && adTryb === 'pin') {
      adDopisz('Blokada minęła. Podaj PIN.', 'adInfo');
      adUstawTryb('pin', 'PIN:');
    }
  }, Math.max(0, new Date(doKiedy).getTime() - Date.now()) + 1000);
}

// krótkie, mocniejsze zakłócenie zablokowanej konsoli (po Enterze)
function adGlitchMocny() {
  const t = el('adTerminal');
  t.classList.remove('adGlitchMocny');
  void t.offsetWidth;
  t.classList.add('adGlitchMocny');
  clearTimeout(adGlitchZegar);
  adGlitchZegar = setTimeout(() => t.classList.remove('adGlitchMocny'), 450);
}

function adZdejmijBlokade() {
  clearTimeout(adKoniecBlokady);
  el('adTerminal').classList.remove('adZablokowana', 'adMrug', 'adGlitchMocny');
  el('adLinia').classList.remove('adOstatnie');
  el('adPin').setAttribute('inputmode', 'numeric');
}

function adWyjdz() {
  if (adToken) adZablokuj('— zablokowano (wyjście z sekcji Admin) —');
  else adZablokujLokalnie();
  adUstawTryb('czekaj', '');
}

// ===== PIN: odblokowanie i ustawianie =====

async function adObsluzPin() {
  const pole = el('adPin');
  const pin = pole.value;
  pole.value = '';
  if (adTryb === 'czekaj' || !pin) return;
  const tryb = adTryb;
  const zablokowana = el('adTerminal').classList.contains('adZablokowana');
  if (!zablokowana) adDopisz(el('adZacheta').textContent + ' ' + '•'.repeat(pin.length), 'adEcho');

  if (tryb === 'pin') {
    adUstawTryb('czekaj', '');
    const { data, error } = await db.rpc('admin_odblokuj', { p_pin: pin });
    if (error) { adDopisz('Błąd: ' + error.message, 'adBlad'); adUstawTryb('pin', 'PIN:'); return; }
    if (!data.ok) {
      const bylaBlokada = el('adTerminal').classList.contains('adZablokowana');
      if (data.zdjeto) {
        // kod awaryjny zdjął blokadę: konsola wraca do zwykłego wyglądu
        adZdejmijBlokade();
        adDopisz('Podaj PIN.', 'adInfo');
      } else if (data.blokada_do) {
        if (bylaBlokada) adGlitchMocny();          // bez echa i bez komunikatu, tylko mocniejsze zakłócenie
        else adUstawBlokade(data.blokada_do);
      } else {
        adDopisz('Błędny PIN. Pozostało prób: ' + data.pozostalo + '.', 'adBlad');
        if (5 - data.pozostalo >= 3) adMrugnij();
        adOstrzezenieLinii(data.pozostalo);
      }
      adUstawTryb('pin', 'PIN:');
      return;
    }
    adZdejmijBlokade();
    if (el('admin').hidden) {   // użytkownik zdążył wyjść z sekcji
      db.rpc('admin_zablokuj', { p_token: data.token });
      return;
    }
    adToken = data.token;
    adDopisz('Odblokowano (PIN ' + data.nr + '). Sesja wygasa po 15 min bez zapytań. Tryb tylko do odczytu jest włączony.', 'adOk');
    await adPoOdblokowaniu();
    return;
  }

  // potwierdzenie przed /pin / /bypass
  if (tryb === 'potw') {
    adUstawTryb('czekaj', '');
    const { data, error } = await db.rpc('admin_potwierdz', { p_token: adToken, p_rodzaj: adPotwRodzaj, p_kod: pin });
    if (error) { adDopisz('Błąd: ' + error.message, 'adBlad'); if (adToken) adUstawTryb('sql', 'zenith=#'); return; }
    if (data.sesja === false) { adSesjaWygasla(); return; }
    if (data.ok) {
      adOdnowSesje();
      adOstrzezenieLinii(5);
      if (adPotwRodzaj === 'pin') {
        adDopisz('Potwierdzono. Podaj dwa nowe, różne PIN-y (od 4 do 12 cyfr). Masz na to 2 minuty.', 'adOk');
        adUstawTryb('nowy1', 'Nowy PIN 1:');
      } else {
        adDopisz('Potwierdzono. Nowy kod awaryjny: min. 6 znaków, inny niż PIN-y. Masz na to 2 minuty.', 'adOk');
        adUstawTryb('bypass1', 'Kod awaryjny:');
      }
      return;
    }
    if (data.blokada_do) {
      // 5. błąd: konsola się blokuje (sesja w bazie już usunięta)
      adZablokujLokalnie();
      adUstawBlokade(data.blokada_do);
      adUstawTryb('pin', 'PIN:');
      return;
    }
    adDopisz((adPotwRodzaj === 'bypass' && adMaBypass ? 'Błędny kod.' : 'Błędny PIN.') + ' Pozostało prób: ' + data.pozostalo + '.', 'adBlad');
    if (5 - data.pozostalo >= 3) adMrugnij();
    adOstrzezenieLinii(data.pozostalo);
    adUstawTryb('sql', 'zenith=#');
    return;
  }

  // ustawianie nowych PIN-ów: PIN 1, powtórz, PIN 2, powtórz
  const blad = (tekst, wroc, zacheta) => { adDopisz(tekst, 'adBlad'); adUstawTryb(wroc, zacheta); };
  if ((tryb === 'nowy1' || tryb === 'nowy2') && !/^[0-9]{4,12}$/.test(pin)) {
    blad('PIN musi mieć od 4 do 12 cyfr.', tryb, tryb === 'nowy1' ? 'Nowy PIN 1:' : 'Nowy PIN 2:');
    return;
  }
  if (tryb === 'nowy1') { adNowePiny.p1 = pin; adUstawTryb('nowy1b', 'Powtórz PIN 1:'); return; }
  if (tryb === 'nowy1b') {
    if (pin !== adNowePiny.p1) { blad('PIN-y się różnią. Wpisz PIN 1 jeszcze raz.', 'nowy1', 'Nowy PIN 1:'); return; }
    adUstawTryb('nowy2', 'Nowy PIN 2:');
    return;
  }
  if (tryb === 'nowy2') {
    if (pin === adNowePiny.p1) { blad('PIN 2 musi być inny niż PIN 1.', 'nowy2', 'Nowy PIN 2:'); return; }
    adNowePiny.p2 = pin;
    adUstawTryb('nowy2b', 'Powtórz PIN 2:');
    return;
  }
  if (tryb === 'nowy2b') {
    if (pin !== adNowePiny.p2) { blad('PIN-y się różnią. Wpisz PIN 2 jeszcze raz.', 'nowy2', 'Nowy PIN 2:'); return; }
    if (!adToken) {
      // pierwsze ustawienie: od razu kod awaryjny (bypass) na wypadek blokady
      adDopisz('Teraz kod awaryjny (bypass), min. 6 znaków. Wpisany w zablokowanej konsoli zdejmuje blokadę 15 min.', 'adInfo');
      adUstawTryb('nowy3', 'Kod awaryjny:');
      return;
    }
  }
  if (tryb === 'nowy3' || tryb === 'bypass1') {
    if (pin.length < 6) { blad('Kod awaryjny musi mieć co najmniej 6 znaków.', tryb, el('adZacheta').textContent); return; }
    if (pin === adNowePiny.p1 || pin === adNowePiny.p2) { blad('Kod awaryjny musi być inny niż PIN-y.', tryb, el('adZacheta').textContent); return; }
    adNowePiny.bypass = pin;
    adUstawTryb(tryb === 'nowy3' ? 'nowy3b' : 'bypass2', 'Powtórz kod awaryjny:');
    return;
  }
  if (tryb === 'nowy3b' || tryb === 'bypass2') {
    const pierwszy = tryb === 'nowy3b' ? 'nowy3' : 'bypass1';
    if (pin !== adNowePiny.bypass) { blad('Kody się różnią. Wpisz kod awaryjny jeszcze raz.', pierwszy, 'Kod awaryjny:'); return; }
    if (tryb === 'bypass2') {
      adUstawTryb('czekaj', '');
      const { error } = await db.rpc('admin_ustaw_bypass', { p_token: adToken, p_kod: adNowePiny.bypass });
      adNowePiny = {};
      if (error) adDopisz('Nie zapisano kodu awaryjnego: ' + error.message, 'adBlad');
      else { adOdnowSesje(); adMaBypass = true; adDopisz('Zapisano kod awaryjny.', 'adOk'); }
      if (adToken) adUstawTryb('sql', 'zenith=#');
      return;
    }
  }
  if (tryb === 'nowy2b' || tryb === 'nowy3b') {
    adUstawTryb('czekaj', '');
    const { error } = await db.rpc('admin_ustaw_piny', { p_token: adToken, p_pin1: adNowePiny.p1, p_pin2: adNowePiny.p2, p_bypass: adNowePiny.bypass || null });
    if (!error && adNowePiny.bypass) adMaBypass = true;
    adNowePiny = {};
    if (error && adToken) { adDopisz('Nie zapisano PIN-ów: ' + error.message, 'adBlad'); adUstawTryb('sql', 'zenith=#'); return; }
    if (error) { blad('Nie zapisano PIN-ów: ' + error.message, 'nowy1', 'Nowy PIN 1:'); return; }
    if (adToken) {
      adOdnowSesje();
      adDopisz('Zapisano nowe PIN-y.', 'adOk');
      adUstawTryb('sql', 'zenith=#');
    } else {
      adDopisz('Zapisano PIN-y. Teraz odblokuj konsolę jednym z nich.', 'adOk');
      adUstawTryb('pin', 'PIN:');
    }
  }
}

async function adPoOdblokowaniu() {
  el('adTrybBtn').disabled = false;
  el('adZablokujBtn').disabled = false;
  el('adStan').textContent = 'Konsola odblokowana';
  el('admin').classList.add('odblokowana');
  adOdnowSesje();

  // dziennik: raz na załadowanie strony pokazujemy ostatnie zapytania (do przewinięcia w górę)
  const { data } = await db.from('admin_dziennik').select('czas, zapytanie, ok, wierszy, blad, tylko_odczyt')
    .eq('user_id', mojeId).order('id', { ascending: false }).limit(30);
  const wpisy = (data || []).reverse();
  if (adKomendy.length === 0) adKomendy = wpisy.map((w) => w.zapytanie);
  adKomendaNr = adKomendy.length;
  if (!adDziennikPokazany && wpisy.length) {
    adDziennikPokazany = true;
    adDopisz('Ostatnie zapytania z dziennika:', 'adSzary');
    wpisy.forEach((w) => adDopisz('  ' + new Date(w.czas).toLocaleString('pl-PL') + (w.ok ? '  ✓ ' : '  ✗ ') +
      w.zapytanie.replace(/\s+/g, ' ').slice(0, 120) + (w.tylko_odczyt ? '  [odczyt]' : ''), 'adSzary'));
  }
  adDopisz('Wpisz ' + adPrefiks + '? po listę poleceń konsoli.', 'adSzary');
  if (adToken) adUstawTryb('sql', 'zenith=#');
  el('adEdytor').hidden = !adToken;
  if (adToken) adWczytajTabele();
}

// ===== wykonywanie zapytań =====

// wywołanie admin_sql; null = błąd połączenia albo wygasła sesja
async function adZapytanie(sql, tylkoOdczyt, dziennik) {
  if (!adToken) return null;
  const { data, error } = await db.rpc('admin_sql', { p_token: adToken, p_sql: sql, p_tylko_odczyt: tylkoOdczyt, p_dziennik: dziennik });
  if (error) { adDopisz('Błąd połączenia: ' + error.message, 'adBlad'); return null; }
  if (!data || data.sesja === false) { adSesjaWygasla(); return null; }
  adOdnowSesje();
  return data;
}

function adPokazWynik(w) {
  if (!w.ok) {
    adDopisz('BŁĄD: ' + w.blad, 'adBlad');
    if (w.szczegoly) adDopisz('SZCZEGÓŁY: ' + w.szczegoly, 'adBlad');
    if (w.wskazowka) adDopisz('WSKAZÓWKA: ' + w.wskazowka, 'adBlad');
    if (w.kod === '25006') adDopisz('Włączony jest tryb tylko do odczytu. Wyłącz go przyciskiem nad terminalem albo poleceniem ' + adPrefiks + 'zapis.', 'adInfo');
    return;
  }
  if (w.zwraca) {
    const wiersze = w.wiersze || [];
    if (wiersze.length) adTabelaTekst(wiersze).forEach((l) => adDopisz(l, 'adTabelaWynik'));
    adDopisz('(' + w.ile + ' ' + adOdmiana(w.ile) + (w.wiecej ? ', pokazano pierwsze 500' : '') + ', ' + w.ms + ' ms)', 'adSzary');
  } else {
    const zIloscia = ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(w.komenda);
    adDopisz((w.komenda || 'OK') + (zIloscia ? ' ' + w.ile : '') + '  (' + w.ms + ' ms)', 'adOk');
  }
}

// pytanie Tak/Nie w terminalu (t/n, Esc = nie)
function adPotwierdz(tekst) {
  return new Promise((wynik) => {
    const d = adDopisz(tekst + ' ', 'adOstrzezenie');
    const koniec = (tak) => {
      if (adPotwierdzenie !== koniec) return;
      adPotwierdzenie = null;
      bTak.disabled = true;
      bNie.disabled = true;
      d.append(tak ? '  → tak' : '  → nie');
      wynik(tak);
    };
    const bTak = adPrzycisk('Tak', () => koniec(true));
    const bNie = adPrzycisk('Nie', () => koniec(false));
    d.append(bTak, ' ', bNie);
    adPotwierdzenie = koniec;
    adNaDol();
    bNie.focus({ preventScroll: true });
  });
}

async function adWykonajJedno(sql) {
  if (!adTylkoOdczyt && adCzyZmienia(sql)) {
    const pokaz = sql.replace(/\s+/g, ' ');
    const tak = await adPotwierdz('⚠ To zmieni bazę: „' + (pokaz.length > 80 ? pokaz.slice(0, 79) + '…' : pokaz) + '”. Wykonać?');
    if (!tak) { adDopisz('Anulowano.', 'adSzary'); return false; }
  }
  const w = await adZapytanie(sql, adTylkoOdczyt, true);
  if (!w) return false;
  adPokazWynik(w);
  return w.ok;
}

async function adWykonajWejscie() {
  const pole = el('adWejscie');
  const tekst = pole.value;
  if (!tekst.trim()) return;
  pole.value = '';
  adDopasujWejscie();
  if (adKomendy[adKomendy.length - 1] !== tekst) adKomendy.push(tekst);
  adKomendaNr = adKomendy.length;
  adEcho(tekst);
  adUstawTryb('czekaj', '');
  try {
    if (adJestPolecenie(tekst)) {
      await adPolecenie(tekst.trim());
    } else {
      const zdania = adPodzielSql(tekst);
      let zmiana = false;
      for (const z of zdania) {
        if (!await adWykonajJedno(z)) break;
        if (!adTylkoOdczyt && adCzyZmienia(z)) zmiana = true;
      }
      if (zmiana && adEd.tabela) adOtworzTabele(adEd.tabela, adEd.strona, true);
    }
  } finally {
    // polecenia takie jak /pin, /bypass czy /zablokuj same ustawiają zachętę
    if (adToken && adTryb === 'czekaj') adUstawTryb('sql', 'zenith=#');
  }
}

// ===== polecenia konsoli (zaczynają się od prefiksu, domyślnie /) =====

// prefiks: od 1 do 3 dowolnych znaków bez spacji
function adPoprawnyPrefiks(p) {
  return typeof p === 'string' && /^\S{1,3}$/u.test(p);
}

// czy prefiks może przechwycić zwykły SQL (litery, cyfry, nawiasy, cudzysłowy, ; itd.)
function adPrefiksKoliduje(p) {
  return /^[\p{L}\p{N};'"()[\],.$\-_]/u.test(p);
}

// polecenie konsoli czy SQL? Tekst zaczynający się od komentarza SQL (/* lub --) idzie do bazy,
// chyba że sam prefiks tak się zaczyna. Dzięki temu SQL kolidujący z prefiksem można poprzedzić /* */.
function adJestPolecenie(tekst) {
  const t = tekst.trimStart();
  if (/^(clear|cls)\s*$/i.test(t)) return true;
  const prefiksJakKomentarz = adPrefiks.startsWith('/*') || adPrefiks.startsWith('--');
  if (!prefiksJakKomentarz && (t.startsWith('/*') || t.startsWith('--'))) return false;
  return t.startsWith(adPrefiks);
}

async function adPolecenie(tekst) {
  const [nazwa, ...arg] = tekst.split(/\s+/);
  // nazwa polecenia bez prefiksu (clear i cls działają bez prefiksu)
  const p = nazwa.startsWith(adPrefiks) ? nazwa.slice(adPrefiks.length).toLowerCase() : nazwa.toLowerCase();
  const P = adPrefiks;
  if (p === '?' || p === 'pomoc' || p === 'h') {
    const linia = (polecenie, opis) => '  ' + polecenie.padEnd(18) + opis;
    [
      'Polecenia konsoli:',
      linia(P + 'dt', 'lista tabel'),
      linia(P + 'd tabela', 'kolumny tabeli'),
      linia(P + 'dziennik [n]', 'ostatnie zapytania z dziennika (domyślnie 20)'),
      linia(P + 'zapis / ' + P + 'odczyt', 'wyłącz / włącz tryb tylko do odczytu'),
      linia(P + 'pin', 'zmiana obu PIN-ów (wymaga obecnego PIN-u)'),
      linia(P + 'prefix [znak]', 'pokaż / zmień prefiks poleceń (teraz: ' + P + ')'),
      linia(P + 'zablokuj', 'zablokuj konsolę'),
      linia(P + 'wyczysc, clear', 'wyczyść ekran (Ctrl+L)'),
      'Wszystko inne to SQL (kilka poleceń oddziel ;). Wynik pokazuje maks. 500 wierszy.',
      'Konsola działa z prawami właściciela bazy: widzi i zmienia dane wszystkich użytkowników (bez RLS).',
    ].forEach((l) => adDopisz(l, 'adInfo'));
    return;
  }
  if (p === 'wyczysc' || p === 'wyczyść' || p === 'clear' || p === 'cls') { el('adWyjscie').replaceChildren(); return; }
  if (p === 'zablokuj') { adZablokuj('Zablokowano.'); adDopisz('Podaj PIN.', 'adInfo'); adUstawTryb('pin', 'PIN:'); return; }
  if (p === 'zapis') { if (adTylkoOdczyt) adPrzelaczTryb(); else adDopisz('Tryb zapisu jest już włączony.', 'adSzary'); return; }
  if (p === 'odczyt') { if (!adTylkoOdczyt) adPrzelaczTryb(); else adDopisz('Tryb tylko do odczytu jest już włączony.', 'adSzary'); return; }
  // prefiks poleceń: bez argumentu pokazuje obecny, z argumentem zmienia (zapamiętany w tej przeglądarce)
  if (p === 'prefix' || p === 'prefiks') {
    if (!arg[0]) { adDopisz('Prefiks poleceń: ' + P + '   Zmiana: ' + P + 'prefix znak (np. ' + P + 'prefix !)', 'adInfo'); return; }
    const nowy = arg[0];
    if (!adPoprawnyPrefiks(nowy)) {
      adDopisz('Prefiks: od 1 do 3 znaków bez spacji, np. / ! \\ # : > s', 'adBlad');
      return;
    }
    adPrefiks = nowy;
    try { localStorage.setItem(AD_PREFIKS_KLUCZ, nowy); } catch (e) { /* tryb prywatny: tylko do przeładowania */ }
    adDopisz('Prefiks poleceń: ' + nowy + '   Pomoc: ' + nowy + '?', 'adOk');
    if (adPrefiksKoliduje(nowy)) {
      adDopisz('Uwaga: SQL zaczynający się od „' + nowy + '” będzie teraz traktowany jak polecenie konsoli. ' +
        'Żeby go wykonać, poprzedź go komentarzem, np. /* */ ' + nowy + '...', 'adOstrzezenie');
    }
    return;
  }
  // zmiana PIN-ów / kodu awaryjnego: najpierw potwierdzenie obecnym PIN-em / kodem (sprawdza baza, błędy liczą się do limitu)
  if (p === 'pin') {
    adDopisz('Zmiana PIN-ów: najpierw podaj obecny PIN (1 lub 2). Esc przerywa.', 'adInfo');
    adNowePiny = {};
    adPotwRodzaj = 'pin';
    adUstawTryb('potw', 'Obecny PIN:');
    return;
  }
  if (p === 'bypass') {
    adDopisz(adMaBypass
      ? 'Zmiana kodu awaryjnego: najpierw podaj obecny kod awaryjny. Esc przerywa.'
      : 'Ustawienie kodu awaryjnego: najpierw podaj obecny PIN (1 lub 2). Esc przerywa.', 'adInfo');
    adNowePiny = {};
    adPotwRodzaj = 'bypass';
    adUstawTryb('potw', adMaBypass ? 'Obecny kod awaryjny:' : 'Obecny PIN:');
    return;
  }
  if (p === 'dt') {
    const w = await adZapytanie("select c.relname as tabela, greatest(c.reltuples, 0)::bigint as ok_wierszy, " +
      "c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid = c.relnamespace " +
      "where n.nspname = 'public' and c.relkind = 'r' order by 1", true, false);
    if (w) adPokazWynik(w);
    return;
  }
  if (p === 'd') {
    if (!arg[0]) { adDopisz('Podaj nazwę tabeli, np. ' + P + 'd linki', 'adBlad'); return; }
    const w = await adZapytanie('select column_name as kolumna, data_type as typ, is_nullable as pusta, column_default as domyslnie ' +
      "from information_schema.columns where table_schema = 'public' and table_name = " + adLit(arg[0]) + ' order by ordinal_position', true, false);
    if (w && w.ok && w.ile === 0) { adDopisz('Nie ma tabeli „' + arg[0] + '”.', 'adBlad'); return; }
    if (w) adPokazWynik(w);
    return;
  }
  if (p === 'dziennik') {
    const n = Math.min(Math.max(parseInt(arg[0], 10) || 20, 1), 200);
    const { data, error } = await db.from('admin_dziennik').select('czas, zapytanie, ok, wierszy, blad, tylko_odczyt')
      .order('id', { ascending: false }).limit(n);
    if (error) { adDopisz('Błąd: ' + error.message, 'adBlad'); return; }
    if (!data.length) { adDopisz('Dziennik jest pusty.', 'adSzary'); return; }
    data.reverse().forEach((w) => adDopisz(new Date(w.czas).toLocaleString('pl-PL') + (w.ok ? '  ✓ ' : '  ✗ ') +
      w.zapytanie.replace(/\s+/g, ' ').slice(0, 160) + (w.tylko_odczyt ? '  [odczyt]' : '') +
      (w.ok ? '' : '  → ' + w.blad), w.ok ? 'adInfo' : 'adBlad'));
    return;
  }
  adDopisz('Nieznane polecenie „' + nazwa + '”. ' + P + '? pokazuje listę.', 'adBlad');
}

// pole polecenia rośnie razem z liczbą linii
function adDopasujWejscie() {
  const pole = el('adWejscie');
  pole.rows = Math.min(Math.max(pole.value.split('\n').length, 1), 12);
}

// ===== edytor tabel =====

function adEdMaZmiany() {
  return adEd.zmiany.size > 0 || adEd.nowe.length > 0;
}

function adEdOdswiezPrzyciski() {
  const n = [...adEd.zmiany.values()].reduce((s, m) => s + m.size, 0) + adEd.nowe.length;
  el('adZapisz').disabled = n === 0;
  el('adOdrzuc').disabled = n === 0;
  el('adZapisz').textContent = n ? 'Zapisz zmiany (' + n + ')' : 'Zapisz zmiany';
}

async function adWczytajTabele() {
  const w = await adZapytanie("select table_name from information_schema.tables where table_schema = 'public' " +
    "and table_type = 'BASE TABLE' order by 1", true, false);
  if (!w || !w.ok) return;
  const sel = el('adTabela');
  const poprzednia = adEd.tabela || sel.value;
  sel.replaceChildren();
  (w.wiersze || []).forEach((r) => sel.append(new Option(r.table_name, r.table_name)));
  if (poprzednia && [...sel.options].some((o) => o.value === poprzednia)) sel.value = poprzednia;
  if (sel.value) await adOtworzTabele(sel.value, poprzednia === sel.value ? adEd.strona : 0, true);
}

async function adOtworzTabele(nazwa, strona = 0, bezPytania = false) {
  if (!bezPytania && adEdMaZmiany() && !confirm('Porzucić niezapisane zmiany w tabeli ' + adEd.tabela + '?')) {
    el('adTabela').value = adEd.tabela;
    return;
  }
  const t = adLit(nazwa);
  const [k, p, c] = await Promise.all([
    adZapytanie('select column_name, data_type from information_schema.columns ' +
      "where table_schema = 'public' and table_name = " + t + ' order by ordinal_position', true, false),
    adZapytanie('select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) ' +
      "where i.indrelid = to_regclass(format('public.%I', " + t + ')) and i.indisprimary', true, false),
    adZapytanie('select count(*) as ile from public.' + adIdent(nazwa), true, false),
  ]);
  if (!k || !p || !c) return;
  if (!k.ok || !p.ok || !c.ok) { adPokazWynik([k, p, c].find((x) => !x.ok)); return; }
  const kolumny = (k.wiersze || []).map((x) => ({ nazwa: x.column_name, typ: x.data_type }));
  const pk = (p.wiersze || []).map((x) => x.attname);
  const ile = Number(c.wiersze[0].ile);
  const stron = Math.max(1, Math.ceil(ile / AD_NA_STRONE));
  strona = Math.min(Math.max(strona, 0), stron - 1);

  let wiersze = [];
  if (kolumny.length) {
    const lista = kolumny.map((x) => adIdent(x.nazwa) + '::text as ' + adIdent(x.nazwa)).join(', ');
    const kolejnosc = pk.length ? pk.map(adIdent).join(', ') : '1';
    const w = await adZapytanie('select ' + lista + ' from public.' + adIdent(nazwa) + ' order by ' + kolejnosc +
      ' limit ' + AD_NA_STRONE + ' offset ' + strona * AD_NA_STRONE, true, false);
    if (!w) return;
    if (!w.ok) { adPokazWynik(w); return; }
    wiersze = w.wiersze || [];
  }
  adEd = { tabela: nazwa, kolumny, pk, wiersze, strona, ile, zmiany: new Map(), nowe: [] };
  el('adTabela').value = nazwa;
  adRysujSiatke();
}

function adRysujSiatke() {
  const { kolumny, pk, wiersze, strona, ile } = adEd;
  const tabela = el('adSiatka');
  tabela.replaceChildren();
  const stron = Math.max(1, Math.ceil(ile / AD_NA_STRONE));
  el('adStrona').textContent = 'strona ' + (strona + 1) + ' z ' + stron + ' · ' + ile + ' ' + adOdmiana(ile);
  el('adPoprzednia').disabled = strona === 0;
  el('adNastepna').disabled = strona >= stron - 1;
  el('adTabelaInfo').textContent = pk.length
    ? 'Klucz główny: ' + pk.join(', ') + '. Puste pole = NULL. Zmiany zapiszesz przyciskiem „Zapisz zmiany” (w trybie zapisu).'
    : 'Ta tabela nie ma klucza głównego: istniejące wiersze tylko do podglądu (zmieniaj je poleceniami w terminalu).';

  const thead = document.createElement('thead');
  const tr = document.createElement('tr');
  kolumny.forEach((k) => {
    const th = document.createElement('th');
    th.scope = 'col';
    const n = document.createElement('span');
    n.className = 'adKolNazwa';
    n.textContent = k.nazwa + (pk.includes(k.nazwa) ? ' 🔑' : '');
    const typ = document.createElement('span');
    typ.className = 'adKolTyp';
    typ.textContent = k.typ;
    th.append(n, typ);
    tr.append(th);
  });
  const thAkcje = document.createElement('th');
  thAkcje.className = 'adKolAkcje';
  tr.append(thAkcje);
  thead.append(tr);

  const tbody = document.createElement('tbody');
  adEd.nowe.forEach((nowy, i) => tbody.append(adWierszSiatki(nowy, null, i)));
  wiersze.forEach((w, i) => tbody.append(adWierszSiatki(w, i, null)));
  if (!wiersze.length && !adEd.nowe.length) {
    const pusty = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = kolumny.length + 1;
    td.className = 'adPusto';
    td.textContent = 'Tabela jest pusta.';
    pusty.append(td);
    tbody.append(pusty);
  }
  tabela.append(thead, tbody);
  adEdOdswiezPrzyciski();
}

// wiersz siatki: istniejący (nr) albo nowy (nrNowego)
function adWierszSiatki(dane, nr, nrNowego) {
  const { kolumny, pk } = adEd;
  const tr = document.createElement('tr');
  const nowy = nrNowego !== null;
  if (nowy) tr.className = 'adNowy';
  kolumny.forEach((k) => {
    const td = document.createElement('td');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'adKomorka';
    input.spellcheck = false;
    input.setAttribute('aria-label', k.nazwa);
    const v = dane[k.nazwa];
    input.value = v === null || v === undefined ? '' : v;
    input.placeholder = nowy ? 'domyślna' : 'NULL';
    if (!nowy && !pk.length) input.readOnly = true;
    input.addEventListener('input', () => {
      if (nowy) {
        dane[k.nazwa] = input.value;
      } else {
        const zmiany = adEd.zmiany.get(nr) || new Map();
        const nowa = input.value === '' ? null : input.value;
        if (nowa === (v === undefined ? null : v)) zmiany.delete(k.nazwa);
        else zmiany.set(k.nazwa, nowa);
        if (zmiany.size) adEd.zmiany.set(nr, zmiany);
        else adEd.zmiany.delete(nr);
        input.classList.toggle('zmieniona', zmiany.has(k.nazwa));
      }
      adEdOdswiezPrzyciski();
    });
    td.append(input);
    tr.append(td);
  });
  const td = document.createElement('td');
  td.className = 'adKolAkcje';
  if (nowy) {
    td.append(adPrzycisk('✕', () => { adEd.nowe.splice(nrNowego, 1); adRysujSiatke(); }, 'btn-usun'));
    td.lastChild.setAttribute('aria-label', 'Usuń nowy wiersz');
  } else if (pk.length) {
    td.append(adPrzycisk('✕', () => adUsunWiersz(nr), 'btn-usun'));
    td.lastChild.setAttribute('aria-label', 'Usuń wiersz');
  }
  tr.append(td);
  return tr;
}

function adWarunekPk(wiersz) {
  return adEd.pk.map((k) => adIdent(k) + ' = ' + adLit(wiersz[k])).join(' and ');
}

function adWymagajZapisu() {
  if (!adTylkoOdczyt) return true;
  alert('Włączony jest tryb tylko do odczytu. Wyłącz go przyciskiem „Tylko odczyt” nad terminalem.');
  return false;
}

// wykonuje polecenia z edytora (widoczne też w terminalu i dzienniku); po błędzie przerywa
async function adWykonajZEdytora(polecenia) {
  for (const { sql, poSukcesie } of polecenia) {
    adEcho(sql);
    const w = await adZapytanie(sql, false, true);
    if (!w) return false;
    adPokazWynik(w);
    if (!w.ok) { alert('Błąd: ' + w.blad + (w.szczegoly ? '\n' + w.szczegoly : '')); return false; }
    if (poSukcesie) poSukcesie();
  }
  return true;
}

async function adZapiszEdytor() {
  if (!adWymagajZapisu()) return;
  const t = 'public.' + adIdent(adEd.tabela);
  const polecenia = [];
  adEd.zmiany.forEach((zmiany, nr) => {
    const set = [...zmiany].map(([k, v]) => adIdent(k) + ' = ' + adLit(v)).join(', ');
    polecenia.push({ sql: 'update ' + t + ' set ' + set + ' where ' + adWarunekPk(adEd.wiersze[nr]), poSukcesie: () => adEd.zmiany.delete(nr) });
  });
  adEd.nowe.slice().forEach((nowy) => {
    const kol = adEd.kolumny.map((k) => k.nazwa).filter((k) => nowy[k] !== undefined && nowy[k] !== '');
    const sql = kol.length
      ? 'insert into ' + t + ' (' + kol.map(adIdent).join(', ') + ') values (' + kol.map((k) => adLit(nowy[k])).join(', ') + ')'
      : 'insert into ' + t + ' default values';
    polecenia.push({ sql, poSukcesie: () => adEd.nowe.splice(adEd.nowe.indexOf(nowy), 1) });
  });
  if (!polecenia.length) return;
  if (!confirm('Zapisać zmiany w tabeli ' + adEd.tabela + '? (' + polecenia.length + ' ' + (polecenia.length === 1 ? 'polecenie' : 'polecenia/poleceń') + ')')) return;
  const ok = await adWykonajZEdytora(polecenia);
  if (ok) await adOtworzTabele(adEd.tabela, adEd.strona, true);
  else adEdOdswiezPrzyciski();
}

async function adUsunWiersz(nr) {
  if (!adWymagajZapisu()) return;
  const w = adEd.wiersze[nr];
  if (!confirm('Usunąć wiersz ' + adEd.pk.map((k) => k + ' = ' + w[k]).join(', ') + ' z tabeli ' + adEd.tabela + '?')) return;
  const ok = await adWykonajZEdytora([{ sql: 'delete from public.' + adIdent(adEd.tabela) + ' where ' + adWarunekPk(w) }]);
  if (ok) await adOtworzTabele(adEd.tabela, adEd.strona, true);
}

function adDodajWiersz() {
  adEd.nowe.unshift({});
  adRysujSiatke();
  const pierwsze = el('adSiatka').querySelector('tr.adNowy input');
  if (pierwsze) pierwsze.focus();
}

// ===== podpięcie zdarzeń =====
(function () {
  const sekcja = el('admin');
  const app = el('aplikacja');
  if (!sekcja || !app) { console.error('Brak #admin w app.html'); return; }

  // wejście do sekcji = prośba o PIN, wyjście = zablokowanie
  let widoczna = false;
  const sprawdz = () => {
    const teraz = !sekcja.hidden && !app.hidden;
    if (teraz === widoczna) return;
    widoczna = teraz;
    if (teraz) adWejdz();
    else adWyjdz();
  };
  const obs = new MutationObserver(sprawdz);
  obs.observe(sekcja, { attributes: true, attributeFilter: ['hidden'] });
  obs.observe(app, { attributes: true, attributeFilter: ['hidden'] });

  // zmiana rozmiaru okna zmienia wysokość terminala: przeliczamy blok bieżącego wejścia
  if (window.ResizeObserver) new ResizeObserver(() => { if (!sekcja.hidden) adNaDol(); }).observe(el('adTerminal'));

  el('adPin').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); adObsluzPin(); }
    // Esc przerywa zmianę PIN-ów / kodu (tylko przy odblokowanej konsoli)
    else if (e.key === 'Escape' && adToken && adTryb !== 'pin' && adTryb !== 'czekaj') {
      e.preventDefault();
      el('adPin').value = '';
      adNowePiny = {};
      adDopisz('Przerwano.', 'adSzary');
      adUstawTryb('sql', 'zenith=#');
    }
  });

  const wejscie = el('adWejscie');
  wejscie.addEventListener('input', adDopasujWejscie);
  wejscie.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      adWykonajWejscie().catch((err) => console.error('Admin:', err));
      return;
    }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); el('adWyjscie').replaceChildren(); return; }
    const przed = wejscie.value.slice(0, wejscie.selectionStart);
    const po = wejscie.value.slice(wejscie.selectionEnd);
    if (e.key === 'ArrowUp' && !przed.includes('\n') && adKomendaNr > 0) {
      e.preventDefault();
      adKomendaNr--;
      wejscie.value = adKomendy[adKomendaNr];
      adDopasujWejscie();
    } else if (e.key === 'ArrowDown' && !po.includes('\n') && adKomendaNr < adKomendy.length) {
      e.preventDefault();
      adKomendaNr++;
      wejscie.value = adKomendy[adKomendaNr] || '';
      adDopasujWejscie();
    }
  });

  // t / n / Esc odpowiadają na pytanie Tak/Nie
  el('adTerminal').addEventListener('keydown', (e) => {
    if (!adPotwierdzenie) return;
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); adPotwierdzenie(true); }
    else if (e.key === 'n' || e.key === 'N' || e.key === 'Escape') { e.preventDefault(); adPotwierdzenie(false); }
    if (!adPotwierdzenie && adTryb === 'sql') wejscie.focus({ preventScroll: true });
  });

  // kliknięcie w terminal (bez zaznaczania tekstu) ustawia kursor w polu
  el('adTerminal').addEventListener('mouseup', (e) => {
    if (window.getSelection().toString() || e.target.closest('button, input, textarea')) return;
    if (adPotwierdzenie) return;
    if (AD_TRYBY_PIN.includes(adTryb)) el('adPin').focus({ preventScroll: true });
    else if (adTryb === 'sql') wejscie.focus({ preventScroll: true });
  });

  el('adTerminal').addEventListener('animationend', (e) => { if (e.target === el('adTerminal')) e.target.classList.remove('adMrug'); });
  el('adTrybBtn').addEventListener('click', adPrzelaczTryb);
  el('adZablokujBtn').addEventListener('click', () => {
    adZablokuj('Zablokowano.');
    adDopisz('Podaj PIN.', 'adInfo');
    adUstawTryb('pin', 'PIN:');
  });

  el('adTabela').addEventListener('change', (e) => adOtworzTabele(e.target.value, 0));
  el('adOdswiez').addEventListener('click', () => adOtworzTabele(adEd.tabela || el('adTabela').value, adEd.strona));
  el('adDodajWiersz').addEventListener('click', adDodajWiersz);
  el('adZapisz').addEventListener('click', adZapiszEdytor);
  el('adOdrzuc').addEventListener('click', () => { adEd.zmiany.clear(); adEd.nowe = []; adRysujSiatke(); });
  el('adPoprzednia').addEventListener('click', () => adOtworzTabele(adEd.tabela, adEd.strona - 1));
  el('adNastepna').addEventListener('click', () => adOtworzTabele(adEd.tabela, adEd.strona + 1));
})();
