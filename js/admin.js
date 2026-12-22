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
let adOstatniWynik = null;                   // wiersze ostatniego wyniku (do /eksport)
const AD_CZAS_KLUCZ = 'zenithAdminCzas';
let adCzasPelny = false;                     // /czas wł: czas razem z siecią i godzina pod wynikiem
try { adCzasPelny = localStorage.getItem(AD_CZAS_KLUCZ) === '1'; } catch (e) { /* domyślnie wył. */ }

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
    AD_TRYBY_TEKST.includes(tryb) || (tryb === 'potw' && adPotwRodzaj === 'bypass' && adMaBypass)
      || (tryb === 'pin' && adMaBypass) ? 'text' : 'numeric');   // przy odblokowaniu działa też kod awaryjny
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
  adZatrzymajMatrix();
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
  el('adPin').setAttribute('inputmode', adTryb === 'pin' && adMaBypass ? 'text' : 'numeric');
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
        // stara wersja admin.sql: kod awaryjny tylko zdjął blokadę (nowa od razu odblokowuje, ok: true)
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
    adDopisz('Odblokowano (' + (data.bypass || data.nr === 0 ? 'kod awaryjny' : 'PIN ' + data.nr) + '). Sesja wygasa po 15 min bez zapytań. Tryb tylko do odczytu jest włączony.', 'adOk');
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
      adDopisz('Teraz kod awaryjny (bypass), min. 6 znaków. Działa zamiast PIN-u, a wpisany w zablokowanej konsoli zdejmuje blokadę 15 min.', 'adInfo');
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
  const start = performance.now();
  const { data, error } = await db.rpc('admin_sql', { p_token: adToken, p_sql: sql, p_tylko_odczyt: tylkoOdczyt, p_dziennik: dziennik });
  if (error) { adDopisz('Błąd połączenia: ' + error.message, 'adBlad'); return null; }
  if (!data || data.sesja === false) { adSesjaWygasla(); return null; }
  data.msRazem = Math.round(performance.now() - start);
  adOdnowSesje();
  return data;
}

// opis czasu pod wynikiem: sam czas w bazie, a po /czas wł też czas z siecią i godzina
function adOpisCzasu(w) {
  if (!adCzasPelny) return w.ms + ' ms';
  return w.ms + ' ms w bazie, ' + (w.msRazem === undefined ? '?' : w.msRazem) + ' ms razem, ' +
    new Date().toLocaleTimeString('pl-PL');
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
    if (wiersze.length) {
      adTabelaTekst(wiersze).forEach((l) => adDopisz(l, 'adTabelaWynik'));
      adOstatniWynik = wiersze;
    }
    adDopisz('(' + w.ile + ' ' + adOdmiana(w.ile) + (w.wiecej ? ', pokazano pierwsze 500' : '') + ', ' + adOpisCzasu(w) + ')', 'adSzary');
  } else {
    const zIloscia = ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(w.komenda);
    adDopisz((w.komenda || 'OK') + (zIloscia ? ' ' + w.ile : '') + '  (' + adOpisCzasu(w) + ')', 'adOk');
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
  // !n / !! wpisuje polecenie z historii do pola (bez wykonania: Enter wykonuje)
  const zHistorii = tekst.trim().match(/^!(!|\d+)$/);
  if (zHistorii) {
    adEcho(tekst.trim());
    const nr = zHistorii[1] === '!' ? adKomendy.length : Number(zHistorii[1]);
    if (!adKomendy.length || nr < 1 || nr > adKomendy.length) {
      pole.value = '';
      adDopisz(adKomendy.length ? 'Nie ma polecenia nr ' + nr + ' (historia: 1–' + adKomendy.length + ').' : 'Historia jest pusta.', 'adBlad');
    } else {
      pole.value = adKomendy[nr - 1];
      adDopisz('Wpisano polecenie nr ' + nr + '. Enter wykonuje, Esc czyści.', 'adSzary');
    }
    adDopasujWejscie();
    adKomendaNr = adKomendy.length;
    pole.focus({ preventScroll: true });
    return;
  }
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

// ----- pomocniki nowych poleceń -----

// zapytanie pomocnicze konsoli (tylko odczyt, bez dziennika); null = błąd (już wypisany)
async function adInfoZapytanie(sql) {
  const w = await adZapytanie(sql, true, false);
  if (!w) return null;
  if (!w.ok) { adPokazWynik(w); return null; }
  return w;
}

// wiersze jako tabelka (z opisem pod spodem, jak wynik SQL)
function adPokazWiersze(wiersze, opis) {
  if (wiersze.length) {
    adTabelaTekst(wiersze).forEach((l) => adDopisz(l, 'adTabelaWynik'));
    adOstatniWynik = wiersze;
  }
  adDopisz('(' + (opis || wiersze.length + ' ' + adOdmiana(wiersze.length)) + ')', 'adSzary');
}

const adTak = (v) => v === true || v === 't' || v === 'true';
const adCzasLokalny = (iso) => (iso ? new Date(iso).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) : '');
const adMB = (b) => (Number(b) / 1048576).toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + ' MB';

// polecenia zmieniające bazę działają tylko w trybie zapisu
function adTylkoWZapisie() {
  if (!adTylkoOdczyt) return true;
  adDopisz('To polecenie zmienia bazę. Najpierw włącz tryb zapisu: ' + adPrefiks + 'zapis', 'adBlad');
  return false;
}

// użytkownik po nazwie (z rolą i liczbą aktywnych administratorów poza nim)
async function adZnajdzOsobe(nazwa) {
  if (!nazwa) return null;
  const w = await adInfoZapytanie("select p.user_id, p.username, coalesce(r.rola, 'uzytkownik') as rola, " +
    'coalesce(r.zablokowany, false) as zablokowany, ' +
    "(select count(*) from role_uzytkownikow x where x.rola = 'admin' and not x.zablokowany and x.user_id <> p.user_id) as inni_admini " +
    'from profiles p left join role_uzytkownikow r on r.user_id = p.user_id ' +
    'where p.username_lower = ' + adLit(nazwa.trim().toLowerCase()));
  if (!w) return null;
  if (!w.wiersze || !w.wiersze.length) { adDopisz('Nie ma użytkownika „' + nazwa + '”. ' + adPrefiks + 'uzytkownicy pokazuje listę.', 'adBlad'); return null; }
  const o = w.wiersze[0];
  return { ...o, zablokowany: adTak(o.zablokowany), inni_admini: Number(o.inni_admini) };
}

// zmiana z polecenia konsoli: zapis w dzienniku; zwraca liczbę zmienionych wierszy albo null (błąd)
async function adZmianaZKonsoli(sql) {
  const w = await adZapytanie(sql, false, true);
  if (!w) return null;
  if (!w.ok) { adPokazWynik(w); return null; }
  return w.ile;
}

// po zmianie ról lub blokady: odśwież to, co pokazuje zakładka Użytkownicy, i moje uprawnienia
function adPoZmianieRol() {
  if (typeof sprawdzKontoUzytkownika === 'function') sprawdzKontoUzytkownika().catch((e) => console.error('Admin:', e));
}

function adPobierzPlik(nazwa, tresc, typ) {
  const url = URL.createObjectURL(new Blob([tresc], { type: typ }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nazwa;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// CSV ze średnikiem (polski Excel) i BOM; tablice i JSON jako tekst JSON
function adCsv(wiersze) {
  const kolumny = Object.keys(wiersze[0]);
  const pole = (v) => {
    if (v === null || v === undefined) return '';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[";\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  return '﻿' + [kolumny.map(pole).join(';'), ...wiersze.map((w) => kolumny.map((k) => pole(w[k])).join(';'))].join('\r\n') + '\r\n';
}

async function adPolRozmiar() {
  const w = await adInfoZapytanie('select c.relname as tabela, pg_size_pretty(pg_total_relation_size(c.oid)) as rozmiar, ' +
    'pg_size_pretty(pg_indexes_size(c.oid)) as indeksy, greatest(c.reltuples, 0)::bigint as ok_wierszy, ' +
    'pg_total_relation_size(c.oid) as bajty, pg_database_size(current_database()) as baza ' +
    "from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' " +
    'order by pg_total_relation_size(c.oid) desc');
  if (!w) return;
  const wiersze = w.wiersze || [];
  const suma = wiersze.reduce((s, r) => s + Number(r.bajty || 0), 0);
  const baza = wiersze.length ? Number(wiersze[0].baza) : 0;
  adPokazWiersze(wiersze.map(({ bajty, baza: b, ...reszta }) => reszta), wiersze.length + ' ' + (wiersze.length === 1 ? 'tabela' : 'tabel') + ', ' + adOpisCzasu(w));
  const limit = typeof LIMIT_BAZY_MB === 'number' ? LIMIT_BAZY_MB : 500;
  const proc = baza / 1048576 / limit * 100;
  adDopisz('Tabele public: ' + adMB(suma) + ' · cała baza: ' + adMB(baza) + ' (' +
    proc.toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + '% z ' + limit + ' MB)', proc >= 85 ? 'adOstrzezenie' : 'adInfo');
}

async function adPolPolityki(tabela) {
  if (!tabela) {
    const w = await adInfoZapytanie('select c.relname as tabela, c.relrowsecurity as rls, ' +
      "(select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as polityk " +
      "from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' " +
      'order by c.relrowsecurity, c.relname');
    if (!w) return;
    const wiersze = (w.wiersze || []).map((r) => ({ tabela: r.tabela, rls: adTak(r.rls) ? 'tak' : 'NIE', polityk: r.polityk }));
    adPokazWiersze(wiersze);
    const bez = wiersze.filter((r) => r.rls === 'NIE').map((r) => r.tabela);
    const pustych = wiersze.filter((r) => r.rls === 'tak' && Number(r.polityk) === 0).map((r) => r.tabela);
    if (bez.length) adDopisz('⚠ Bez RLS: ' + bez.join(', ') + '. Każdy z dostępem do tabeli (GRANT) widzi wszystkie wiersze. ' +
      'Włącz: alter table nazwa enable row level security;', 'adOstrzezenie');
    else adDopisz('Wszystkie tabele mają włączone RLS.', 'adOk');
    if (pustych.length) adDopisz('RLS bez polityk (dostęp tylko przez funkcje security definer): ' + pustych.join(', '), 'adSzary');
    adDopisz('Szczegóły tabeli: ' + adPrefiks + 'polityki nazwa', 'adSzary');
    return;
  }
  const t = await adInfoZapytanie('select c.relrowsecurity as rls, c.relforcerowsecurity as wymuszone from pg_class c ' +
    "join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname = " + adLit(tabela));
  if (!t) return;
  if (!t.wiersze || !t.wiersze.length) { adDopisz('Nie ma tabeli „' + tabela + '”.', 'adBlad'); return; }
  const w = await adInfoZapytanie("select policyname as polityka, cmd as operacja, permissive as rodzaj, array_to_string(roles, ', ') as role, " +
    "qual as warunek, with_check as sprawdzenie from pg_policies where schemaname = 'public' and tablename = " + adLit(tabela) +
    ' order by cmd, policyname');
  if (!w) return;
  const rls = adTak(t.wiersze[0].rls);
  adDopisz('Tabela ' + tabela + ': RLS ' + (rls ? 'włączone' : 'WYŁĄCZONE') + (adTak(t.wiersze[0].wymuszone) ? ' (wymuszone także dla właściciela)' : ''), rls ? 'adInfo' : 'adOstrzezenie');
  const polityki = w.wiersze || [];
  if (!polityki.length) adDopisz(rls ? 'Brak polityk: zwykli użytkownicy nie mają dostępu do żadnego wiersza.' : 'Brak polityk.', 'adSzary');
  polityki.forEach((p) => {
    adDopisz('• ' + p.polityka + '  [' + p.operacja + ', ' + (p.rodzaj === 'RESTRICTIVE' ? 'restrykcyjna' : 'zezwalająca') + ', role: ' + (p.role || '-') + ']', 'adInfo');
    if (p.warunek) adDopisz('    using: ' + p.warunek, 'adTabelaWynik');
    if (p.sprawdzenie) adDopisz('    check: ' + p.sprawdzenie, 'adTabelaWynik');
  });
  adOstatniWynik = polityki.length ? polityki : adOstatniWynik;
  adDopisz('(' + polityki.length + ' ' + (polityki.length === 1 ? 'polityka' : polityki.length >= 2 && polityki.length <= 4 ? 'polityki' : 'polityk') + ')', 'adSzary');
}

async function adPolIndeksy(tabela) {
  const w = await adInfoZapytanie('select i.relname as indeks, t.relname as tabela, ' +
    "substring(pg_get_indexdef(i.oid) from '\\((.*)\\)') as kolumny, ix.indisprimary as pk, ix.indisunique as unikalny, " +
    'pg_size_pretty(pg_relation_size(i.oid)) as rozmiar, coalesce(s.idx_scan, 0) as uzyty ' +
    'from pg_index ix join pg_class i on i.oid = ix.indexrelid join pg_class t on t.oid = ix.indrelid ' +
    'join pg_namespace n on n.oid = t.relnamespace left join pg_stat_user_indexes s on s.indexrelid = i.oid ' +
    "where n.nspname = 'public'" + (tabela ? ' and t.relname = ' + adLit(tabela) : '') + ' order by t.relname, i.relname');
  if (!w) return;
  const wiersze = (w.wiersze || []).map((r) => {
    const o = { indeks: r.indeks };
    if (!tabela) o.tabela = r.tabela;
    o.kolumny = r.kolumny;
    o.rodzaj = adTak(r.pk) ? 'klucz główny' : adTak(r.unikalny) ? 'unikalny' : '';
    o.rozmiar = r.rozmiar;
    o.uzyty = r.uzyty;
    return o;
  });
  if (!wiersze.length) { adDopisz(tabela ? 'Brak indeksów albo tabeli „' + tabela + '”.' : 'Brak indeksów.', 'adSzary'); return; }
  adPokazWiersze(wiersze);
  const nieuzywane = wiersze.filter((r) => !r.rodzaj && Number(r.uzyty) === 0).map((r) => r.indeks);
  if (nieuzywane.length) adDopisz('Nieużywane od ostatniego resetu statystyk: ' + nieuzywane.join(', ') +
    '. Mogą być potrzebne rzadko (np. raz w miesiącu), sprawdź przed usunięciem.', 'adSzary');
}

async function adPolFunkcje() {
  const w = await adInfoZapytanie('select p.proname as funkcja, pg_get_function_arguments(p.oid) as argumenty, ' +
    'pg_get_function_result(p.oid) as zwraca, p.prosecdef as definer, ' +
    "has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as zalogowani " +
    "from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind in ('f', 'p') " +
    'order by p.proname');
  if (!w) return;
  const wiersze = (w.wiersze || []).map((r) => ({
    funkcja: r.funkcja,
    argumenty: r.argumenty,
    zwraca: r.zwraca,
    prawa: adTak(r.definer) ? '★ definer' : 'invoker',
    wywola: [adTak(r.anon) ? 'anon' : '', adTak(r.zalogowani) ? 'zalogowani' : ''].filter(Boolean).join(', ') || '-',
  }));
  adPokazWiersze(wiersze);
  adDopisz('★ definer = działa z prawami właściciela (omija RLS), więc sama musi sprawdzać, kto ją wywołuje.', 'adSzary');
  const ryzyko = wiersze.filter((r) => r.prawa !== 'invoker' && r.wywola.includes('anon') && r.zwraca !== 'trigger').map((r) => r.funkcja);
  if (ryzyko.length) adDopisz('⚠ Security definer dostępne bez logowania (anon): ' + ryzyko.join(', ') +
    '. Jeśli nie muszą: revoke execute on function nazwa from anon, public;', 'adOstrzezenie');
}

async function adPolUzytkownicy(fraza) {
  const w = await adInfoZapytanie("select p.username as nazwa, coalesce(r.rola, 'uzytkownik') as rola, " +
    'coalesce(r.zablokowany, false) as zablokowany, u.created_at as dolaczyl, u.last_sign_in_at as ostatnio ' +
    'from profiles p left join role_uzytkownikow r on r.user_id = p.user_id left join auth.users u on u.id = p.user_id ' +
    (fraza ? 'where position(' + adLit(fraza.toLowerCase()) + ' in p.username_lower) > 0 ' : '') + 'order by p.username_lower');
  if (!w) return;
  const wiersze = (w.wiersze || []).map((r) => ({
    nazwa: r.nazwa,
    rola: r.rola === 'admin' ? 'admin' : 'użytkownik',
    zablokowany: adTak(r.zablokowany) ? 'TAK' : '',
    'dołączył': r.dolaczyl ? new Date(r.dolaczyl).toLocaleDateString('pl-PL') : '',
    ostatnio: adCzasLokalny(r.ostatnio),
  }));
  if (!wiersze.length) { adDopisz(fraza ? 'Nikt nie pasuje do „' + fraza + '”.' : 'Brak użytkowników.', 'adSzary'); return; }
  const adminow = wiersze.filter((r) => r.rola === 'admin').length;
  const blok = wiersze.filter((r) => r.zablokowany).length;
  adPokazWiersze(wiersze, wiersze.length + ' ' + (wiersze.length === 1 ? 'konto' : wiersze.length <= 4 ? 'konta' : 'kont') +
    ', administratorów: ' + adminow + ', zablokowanych: ' + blok);
}

async function adPolBlokada(nazwa, blokuj) {
  if (!nazwa) { adDopisz('Podaj nazwę, np. ' + adPrefiks + (blokuj ? 'blokuj' : 'odblokuj') + ' ola', 'adBlad'); return; }
  if (!adTylkoWZapisie()) return;
  const o = await adZnajdzOsobe(nazwa);
  if (!o) return;
  if (o.user_id === mojeId && blokuj) { adDopisz('Nie możesz zablokować własnego konta.', 'adBlad'); return; }
  if (o.zablokowany === blokuj) { adDopisz('Konto „' + o.username + '” jest już ' + (blokuj ? 'zablokowane.' : 'odblokowane.'), 'adSzary'); return; }
  if (blokuj && o.rola === 'admin' && !o.inni_admini) { adDopisz('To ostatni aktywny administrator: nie można go zablokować.', 'adBlad'); return; }
  const tak = await adPotwierdz(blokuj
    ? '⚠ Zablokować konto „' + o.username + '”? Straci dostęp do aplikacji i danych, dopóki go nie odblokujesz.'
    : 'Odblokować konto „' + o.username + '”?');
  if (!tak) { adDopisz('Anulowano.', 'adSzary'); return; }
  // warunek w SQL pilnuje też ostatniego administratora (gdyby ktoś zmienił role w międzyczasie)
  const ile = await adZmianaZKonsoli('insert into role_uzytkownikow (user_id, zablokowany) values (' + adLit(o.user_id) + ', ' + blokuj + ') ' +
    'on conflict (user_id) do update set zablokowany = excluded.zablokowany, updated_at = now() ' +
    "where not excluded.zablokowany or role_uzytkownikow.rola <> 'admin' or exists (select 1 from role_uzytkownikow x " +
    "where x.rola = 'admin' and not x.zablokowany and x.user_id <> excluded.user_id)");
  if (ile === null) return;
  if (!ile) { adDopisz('Nie zmieniono: to ostatni aktywny administrator.', 'adBlad'); return; }
  adDopisz((blokuj ? 'Zablokowano' : 'Odblokowano') + ' konto „' + o.username + '”.', 'adOk');
  adPoZmianieRol();
}

async function adPolRola(argumenty) {
  const rolaTekst = (argumenty[argumenty.length - 1] || '').toLowerCase();
  const rola = { admin: 'admin', administrator: 'admin', uzytkownik: 'uzytkownik', 'użytkownik': 'uzytkownik', user: 'uzytkownik' }[rolaTekst];
  const nazwa = argumenty.slice(0, -1).join(' ');
  if (!nazwa || !rola) { adDopisz('Użycie: ' + adPrefiks + 'rola nazwa admin|uzytkownik', 'adBlad'); return; }
  if (!adTylkoWZapisie()) return;
  const o = await adZnajdzOsobe(nazwa);
  if (!o) return;
  if (o.rola === rola) { adDopisz('„' + o.username + '” ma już rolę ' + rola + '.', 'adSzary'); return; }
  if (rola === 'uzytkownik' && !o.inni_admini) { adDopisz('To ostatni aktywny administrator: nie można odebrać mu roli.', 'adBlad'); return; }
  const ja = o.user_id === mojeId;
  const tak = await adPotwierdz(rola === 'admin'
    ? '⚠ Nadać „' + o.username + '” rolę administratora? Zobaczy konsolę Admin, Resources i dane wszystkich (po ustawieniu własnej sesji PIN-em).'
    : '⚠ Odebrać „' + o.username + '” rolę administratora?' + (ja ? ' To Ty: stracisz dostęp do tej konsoli od razu.' : ''));
  if (!tak) { adDopisz('Anulowano.', 'adSzary'); return; }
  const ile = await adZmianaZKonsoli('insert into role_uzytkownikow (user_id, rola) values (' + adLit(o.user_id) + ', ' + adLit(rola) + ') ' +
    'on conflict (user_id) do update set rola = excluded.rola, updated_at = now() ' +
    "where excluded.rola = 'admin' or role_uzytkownikow.rola <> 'admin' or exists (select 1 from role_uzytkownikow x " +
    "where x.rola = 'admin' and not x.zablokowany and x.user_id <> excluded.user_id)");
  if (ile === null) return;
  if (!ile) { adDopisz('Nie zmieniono: to ostatni aktywny administrator.', 'adBlad'); return; }
  adDopisz('„' + o.username + '” ma teraz rolę ' + rola + '.', 'adOk');
  adPoZmianieRol();
}

async function adPolSesje(zakoncz) {
  if (zakoncz) {
    if (!adTylkoWZapisie()) return;
    const tak = await adPotwierdz('⚠ Zakończyć sesje konsoli wszystkich innych administratorów? Będą musieli podać PIN ponownie.');
    if (!tak) { adDopisz('Anulowano.', 'adSzary'); return; }
    const ile = await adZmianaZKonsoli('delete from admin_sesje where user_id <> auth.uid()');
    if (ile !== null) adDopisz('Zakończono sesji: ' + ile + '. Twoja trwa dalej.', 'adOk');
    return;
  }
  const w = await adInfoZapytanie('select coalesce(p.username, s.user_id::text) as kto, s.nr_pinu as pin, s.wygasa, ' +
    '(s.user_id = auth.uid()) as ty from admin_sesje s left join profiles p on p.user_id = s.user_id ' +
    'where s.wygasa > now() order by s.wygasa desc');
  if (!w) return;
  const sesje = (w.wiersze || []).map((r) => ({
    kto: r.kto + (adTak(r.ty) ? ' (Ty)' : ''),
    pin: r.pin === null || r.pin === undefined ? '' : (Number(r.pin) === 0 ? 'kod awaryjny' : 'PIN ' + r.pin),
    ostatnio: adCzasLokalny(new Date(new Date(r.wygasa).getTime() - AD_SESJA_MS).toISOString()),
    wygasa: adCzasLokalny(r.wygasa),
  }));
  adDopisz('Aktywne sesje konsoli:', 'adInfo');
  adPokazWiersze(sesje, sesje.length + ' ' + (sesje.length === 1 ? 'sesja' : sesje.length <= 4 ? 'sesje' : 'sesji'));
  const p = await adInfoZapytanie('select coalesce(pr.username, a.user_id::text) as kto, a.bledne, a.blokada_do, a.bypass_proby ' +
    'from admin_proby a left join profiles pr on pr.user_id = a.user_id order by a.blokada_do desc nulls last, a.bledne desc');
  if (!p) return;
  const proby = (p.wiersze || []).filter((r) => Number(r.bledne) > 0 || r.blokada_do);
  if (!proby.length) { adDopisz('Brak błędnych PIN-ów.', 'adSzary'); }
  else {
    adDopisz('Błędne PIN-y:', 'adOstrzezenie');
    adPokazWiersze(proby.map((r) => ({
      kto: r.kto,
      bledne_piny: r.bledne,
      blokada_do: r.blokada_do && new Date(r.blokada_do) > new Date() ? adCzasLokalny(r.blokada_do) : '',
      proby_kodu: r.bypass_proby,
    })));
  }
  if (sesje.length > 1) adDopisz('Zakończenie pozostałych: ' + adPrefiks + 'sesje zakoncz (w trybie zapisu)', 'adSzary');
}

async function adPolExplain(zapytanie) {
  const sql = zapytanie.replace(/;\s*$/, '').trim();
  if (!sql) { adDopisz('Użycie: ' + adPrefiks + 'explain select ...', 'adBlad'); return; }
  if (adPodzielSql(sql).length > 1) { adDopisz('Podaj jedno zapytanie.', 'adBlad'); return; }
  // ANALYZE naprawdę wykonuje zapytanie, dlatego zawsze w trybie tylko do odczytu (i z cofnięciem)
  let w = await adZapytanie('explain analyze ' + sql, true, true);
  if (!w) return;
  let bezAnalyze = false;
  if (!w.ok && w.kod === '25006') {
    bezAnalyze = true;
    w = await adZapytanie('explain ' + sql, true, true);
    if (!w) return;
  }
  if (!w.ok) { adPokazWynik(w); return; }
  if (bezAnalyze) adDopisz('Zapytanie zmienia dane, więc pokazuję plan bez wykonania (EXPLAIN bez ANALYZE).', 'adSzary');
  (w.wiersze || []).forEach((r) => adDopisz(String(Object.values(r)[0]), 'adTabelaWynik'));
  adDopisz('(' + adOpisCzasu(w) + (bezAnalyze ? '' : ', zmiany cofnięte') + ')', 'adSzary');
}

function adPolEksport(format) {
  const f = (format || 'csv').toLowerCase();
  if (f !== 'csv' && f !== 'json') { adDopisz('Użycie: ' + adPrefiks + 'eksport [csv|json]', 'adBlad'); return; }
  if (!adOstatniWynik || !adOstatniWynik.length) { adDopisz('Brak wyniku do eksportu: najpierw wykonaj zapytanie, które zwraca wiersze.', 'adBlad'); return; }
  const d = new Date();
  const znacznik = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
    '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  const nazwa = 'zenith-wynik-' + znacznik + '.' + f;
  if (f === 'csv') adPobierzPlik(nazwa, adCsv(adOstatniWynik), 'text/csv;charset=utf-8');
  else adPobierzPlik(nazwa, JSON.stringify(adOstatniWynik, null, 2), 'application/json');
  adDopisz('Pobrano ' + nazwa + ' (' + adOstatniWynik.length + ' ' + adOdmiana(adOstatniWynik.length) + ').', 'adOk');
}

function adPolHistoria(n) {
  if (!adKomendy.length) { adDopisz('Historia jest pusta.', 'adSzary'); return; }
  const ile = Math.min(Math.max(parseInt(n, 10) || 30, 1), adKomendy.length);
  const szer = String(adKomendy.length).length;
  adKomendy.slice(-ile).forEach((k, i) => {
    const nr = adKomendy.length - ile + i + 1;
    adDopisz('  ' + String(nr).padStart(szer) + '  ' + k.replace(/\s+/g, ' ').slice(0, 160), 'adInfo');
  });
  adDopisz('!n wpisuje polecenie nr n, !! ostatnie (Enter wykonuje).', 'adSzary');
}

function adPolCzas(arg) {
  const a = (arg || '').toLowerCase();
  if (['wł', 'wl', 'on', '1', 'tak'].includes(a)) adCzasPelny = true;
  else if (['wył', 'wyl', 'off', '0', 'nie'].includes(a)) adCzasPelny = false;
  else if (a) { adDopisz('Użycie: ' + adPrefiks + 'czas wł|wył', 'adBlad'); return; }
  else adCzasPelny = !adCzasPelny;
  try { localStorage.setItem(AD_CZAS_KLUCZ, adCzasPelny ? '1' : '0'); } catch (e) { /* tylko do przeładowania */ }
  adDopisz(adCzasPelny
    ? 'Czas: wł. Pod wynikiem czas w bazie, czas razem z siecią i godzina.'
    : 'Czas: wył. Pod wynikiem tylko czas w bazie.', 'adOk');
}

// ----- pomoc: kategorie i polecenia w tabelkach ASCII -----

// angielskie (i zapasowe polskie) nazwy poleceń -> nazwa, którą obsługuje adPolecenie
const AD_ALIASY = {
  help: 'pomoc', h: 'pomoc', '?': 'pomoc',
  size: 'rozmiar', policies: 'polityki', indexes: 'indeksy', indices: 'indeksy', functions: 'funkcje',
  users: 'uzytkownicy', 'użytkownicy': 'uzytkownicy', block: 'blokuj', ban: 'blokuj', unblock: 'odblokuj', unban: 'odblokuj',
  role: 'rola', sessions: 'sesje', export: 'eksport', history: 'historia', time: 'czas', timing: 'czas',
  log: 'dziennik', journal: 'dziennik', write: 'zapis', read: 'odczyt', readonly: 'odczyt', lock: 'zablokuj',
  clear: 'wyczysc', cls: 'wyczysc', 'wyczyść': 'wyczysc', kolor: 'color', prefiks: 'prefix',
};

// polecenia: [po polsku, po angielsku, opis]
function adKategoriePomocy() {
  const P = adPrefiks;
  return [
    { nazwa: 'Baza', en: ['database', 'db'], opis: 'tabele, rozmiar, RLS, indeksy, funkcje', polecenia: [
      [P + 'dt', P + 'dt', 'lista tabel'],
      [P + 'd tabela', P + 'd table', 'kolumny tabeli'],
      [P + 'rozmiar', P + 'size', 'tabele od największej, rozmiar bazy względem limitu'],
      [P + 'polityki [tabela]', P + 'policies [table]', 'RLS i polityki (bez nazwy: tabele bez RLS)'],
      [P + 'indeksy [tabela]', P + 'indexes [table]', 'indeksy: kolumny, rozmiar, ile razy użyte'],
      [P + 'funkcje', P + 'functions', 'funkcje public: security definer, kto może wywołać'],
    ] },
    { nazwa: 'Użytkownicy', en: ['users'], opis: 'konta, blokady, role, sesje konsoli', uwaga: 'Zmiany działają tylko w trybie zapisu, z potwierdzeniem, i trafiają do dziennika.', polecenia: [
      [P + 'uzytkownicy [fraza]', P + 'users [text]', 'konta: rola, blokada, dołączenie, ostatnie logowanie'],
      [P + 'blokuj nazwa', P + 'block name', 'zablokuj konto'],
      [P + 'odblokuj nazwa', P + 'unblock name', 'odblokuj konto'],
      [P + 'rola nazwa admin|uzytkownik', P + 'role name admin|user', 'zmiana roli (ostatni admin zostaje)'],
      [P + 'sesje [zakoncz]', P + 'sessions [end]', 'sesje konsoli i błędne PIN-y / zakończ sesje innych'],
    ] },
    { nazwa: 'Narzędzia', en: ['tools'], opis: 'plan zapytania, eksport, historia, czas', polecenia: [
      [P + 'explain zapytanie', P + 'explain query', 'plan zapytania (EXPLAIN ANALYZE, zmiany cofane)'],
      [P + 'eksport [csv|json]', P + 'export [csv|json]', 'pobierz ostatni wynik jako plik'],
      [P + 'historia [n]', P + 'history [n]', 'ponumerowane polecenia'],
      ['!n  /  !!', '!n  /  !!', 'wpisz polecenie nr n / ostatnie (Enter wykonuje)'],
      [P + 'czas [wł|wył]', P + 'time [on|off]', 'czas z siecią i godzina pod wynikiem (teraz: ' + (adCzasPelny ? 'wł.' : 'wył.') + ')'],
      [P + 'dziennik [n]', P + 'log [n]', 'ostatnie zapytania z dziennika (domyślnie 20)'],
    ] },
    { nazwa: 'Konsola', en: ['console'], opis: 'tryb, PIN, prefiks, kolory, ekran, matrix', polecenia: [
      [P + 'zapis / ' + P + 'odczyt', P + 'write / ' + P + 'read', 'wyłącz / włącz tryb tylko do odczytu'],
      [P + 'pin', P + 'pin', 'zmiana obu PIN-ów (wymaga obecnego PIN-u)'],
      [P + 'prefix [znak]', P + 'prefix [char]', 'pokaż / zmień prefiks poleceń (teraz: ' + P + ')'],
      [P + 'color [tło][tekst]', P + 'color [bg][fg]', 'kolory terminala jak w cmd, np. ' + P + 'color 0A (' + P + 'color /? lista)'],
      [P + 'matrix', P + 'matrix', 'deszcz znaków na ekranie konsoli; dowolny klawisz kończy'],
      [P + 'zablokuj', P + 'lock', 'zablokuj konsolę'],
      [P + 'wyczysc', P + 'clear, cls', 'wyczyść ekran (Ctrl+L)'],
    ] },
  ];
}

// tabelka ASCII: +---+ | a | (szerokość liczona w znakach, czcionka terminala jest stałej szerokości)
function adTabelaAscii(naglowki, wiersze, wDoPrawej) {
  const szer = naglowki.map((n, i) => Math.max(n.length, ...wiersze.map((w) => String(w[i]).length)));
  const kreska = '+' + szer.map((s) => '-'.repeat(s + 2)).join('+') + '+';
  const linia = (komorki) => '| ' + komorki.map((k, i) => (wDoPrawej && wDoPrawej.includes(i) ? String(k).padStart(szer[i]) : String(k).padEnd(szer[i]))).join(' | ') + ' |';
  return [kreska, linia(naglowki), kreska, ...wiersze.map(linia), kreska];
}

const adBezZnakow = (t) => String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function adPomoc(arg) {
  const P = adPrefiks;
  const kat = adKategoriePomocy();
  const pokazKategorie = (k, nr) => {
    adDopisz(nr + '. ' + k.nazwa + ' (' + k.en[0] + ')', 'adEcho');
    adTabelaAscii(['Polecenie', 'English', 'Opis'], k.polecenia).forEach((l) => adDopisz(l, 'adTabelaWynik'));
    if (k.uwaga) adDopisz(k.uwaga, 'adSzary');
  };
  const a = adBezZnakow(arg).trim();
  if (!a) {
    adTabelaAscii(['#', 'Kategoria', 'English', 'Poleceń', 'Zawartość'], kat.map((k, i) => [i + 1, k.nazwa, k.en[0], k.polecenia.length, k.opis]), [3])
      .forEach((l) => adDopisz(l, 'adTabelaWynik'));
    adDopisz('Polecenia kategorii: ' + P + '? numer albo ' + P + '? nazwa, np. ' + P + '? 1 lub ' + P + '? baza (albo ' + P + '? database). Wszystkie: ' + P + '? wszystko / all', 'adInfo');
    adDopisz('Każde polecenie działa po polsku i po angielsku (kolumna English w kategorii).', 'adSzary');
    adDopisz('Wszystko inne to SQL (kilka poleceń oddziel ;). Wynik pokazuje maks. 500 wierszy.', 'adSzary');
    adDopisz('Konsola działa z prawami właściciela bazy: widzi i zmienia dane wszystkich użytkowników (bez RLS).', 'adSzary');
    return;
  }
  if (['wszystko', 'all', '*'].includes(a)) { kat.forEach((k, i) => pokazKategorie(k, i + 1)); return; }
  const nr = /^\d+$/.test(a) ? Number(a) : 0;
  const i = nr ? nr - 1 : kat.findIndex((k) => [k.nazwa, ...k.en].some((n) => adBezZnakow(n).startsWith(a)));
  if (i < 0 || i >= kat.length) {
    adDopisz('Nie ma kategorii „' + arg.trim() + '”. Kategorie: ' + kat.map((k, j) => (j + 1) + ' ' + k.nazwa).join(', ') + '.', 'adBlad');
    return;
  }
  pokazKategorie(kat[i], i + 1);
}

// ----- /color: jak COLOR w cmd (dwie cyfry szesnastkowe: tło, tekst; bez argumentu: kolory domyślne) -----

// paleta Campbell (domyślna konsola Windows 10 i 11), nazwy jak w polskim cmd
const AD_KOLORY = {
  0: ['#0C0C0C', 'Czarny'], 1: ['#0037DA', 'Niebieski'], 2: ['#13A10E', 'Zielony'], 3: ['#3A96DD', 'Błękitny'],
  4: ['#C50F1F', 'Czerwony'], 5: ['#881798', 'Purpurowy'], 6: ['#C19C00', 'Żółty'], 7: ['#CCCCCC', 'Biały'],
  8: ['#767676', 'Szary'], 9: ['#3B78FF', 'Jasnoniebieski'], A: ['#16C60C', 'Jasnozielony'], B: ['#61D6D6', 'Jasnobłękitny'],
  C: ['#E74856', 'Jasnoczerwony'], D: ['#B4009E', 'Jasnopurpurowy'], E: ['#F9F1A5', 'Jasnożółty'], F: ['#F2F2F2', 'Jasnobiały'],
};
const AD_KOLOR_KLUCZ = 'zenithAdminKolor';

// ustawia kolory terminala ('0A' itd.); null = domyślne kolory aplikacji
function adUstawKolor(kod) {
  const t = el('adTerminal');
  if (!kod) {
    t.classList.remove('adKolor');
    t.style.removeProperty('--ad-tlo');
    t.style.removeProperty('--ad-tekst');
    return;
  }
  t.style.setProperty('--ad-tlo', AD_KOLORY[kod[0]][0]);
  t.style.setProperty('--ad-tekst', AD_KOLORY[kod[1]][0]);
  t.classList.add('adKolor');
}

function adPolKolor(arg) {
  const P = adPrefiks;
  if (arg === '/?' || arg === '?' || arg === '-?') {
    adDopisz('Ustawia kolory terminala: tło i tekst (jak COLOR w wierszu poleceń Windows).', 'adInfo');
    adDopisz(P + 'color [atr]   atr = DWIE cyfry szesnastkowe: pierwsza to tło, druga tekst.', 'adInfo');
    const pary = [];
    for (let i = 0; i < 8; i++) {
      const a = i.toString(16).toUpperCase();
      const b = (i + 8).toString(16).toUpperCase();
      pary.push([a, AD_KOLORY[a][1], b, AD_KOLORY[b][1]]);
    }
    adTabelaAscii(['Cyfra', 'Kolor', 'Cyfra', 'Kolor'], pary).forEach((l, nr) => {
      const d = adDopisz(l, 'adTabelaWynik');
      const p = pary[nr - 3];
      if (!p) return;
      // próbki kolorów za tabelką
      [p[0], p[2]].forEach((c) => {
        const s = document.createElement('span');
        s.className = 'adProbka';
        s.textContent = '    ';
        s.style.backgroundColor = AD_KOLORY[c][0];
        s.title = c + ' ' + AD_KOLORY[c][1];
        d.append(' ', s);
      });
    });
    adDopisz('Jedna cyfra ustawia sam tekst na czarnym tle. Bez argumentu wraca kolor domyślny.', 'adInfo');
    adDopisz('Tło i tekst nie mogą być takie same. Przykład: ' + P + 'color FC = jasnoczerwony tekst na jasnobiałym tle.', 'adInfo');
    adDopisz('Wybór jest zapamiętany w tej przeglądarce. Czerwone sygnały blokady konsoli zawsze mają pierwszeństwo.', 'adSzary');
    return;
  }
  if (!arg) {
    adUstawKolor(null);
    try { localStorage.removeItem(AD_KOLOR_KLUCZ); } catch (e) { /* nic */ }
    adDopisz('Przywrócono domyślne kolory.', 'adOk');
    return;
  }
  const kod = (arg.length === 1 ? '0' + arg : arg).toUpperCase();
  if (!/^[0-9A-F]{2}$/.test(kod)) { adDopisz('Podaj jedną albo dwie cyfry szesnastkowe (0–9, A–F), np. ' + P + 'color 0A. Lista: ' + P + 'color /?', 'adBlad'); return; }
  if (kod[0] === kod[1]) { adDopisz('Tło i tekst nie mogą mieć tego samego koloru (' + AD_KOLORY[kod[0]][1].toLowerCase() + ').', 'adBlad'); return; }
  adUstawKolor(kod);
  try { localStorage.setItem(AD_KOLOR_KLUCZ, kod); } catch (e) { /* tylko do przeładowania */ }
  adDopisz('Kolory: ' + AD_KOLORY[kod[1]][1].toLowerCase() + ' tekst na tle: ' + AD_KOLORY[kod[0]][1].toLowerCase() + '.', 'adOk');
}

// ----- /matrix: deszcz znaków na całym oknie terminala (dowolny klawisz albo klik kończy) -----

const AD_MATRIX_ZNAKI = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ABCDEFZ:.=*+-<>¦|';
const AD_MATRIX_PX = 16;          // wielkość znaku i szerokość kolumny
const AD_MATRIX_KLATKA_MS = 50;   // ok. 20 klatek na sekundę
let adMatrix = null;              // { canvas, zegar, koniec, dopasuj } gdy animacja trwa

function adPolMatrix() {
  if (adMatrix) return;
  const t = el('adTerminal');
  const styl = getComputedStyle(t);
  const kolorowy = t.classList.contains('adKolor');
  const tlo = kolorowy ? styl.getPropertyValue('--ad-tlo').trim() : '#000000';
  const znak = kolorowy ? styl.getPropertyValue('--ad-tekst').trim() : '#45FD3E';

  // canvas leży nad terminalem (w #admin), więc nie przewija się razem z tekstem
  const c = document.createElement('canvas');
  c.id = 'adMatrix';
  c.setAttribute('aria-hidden', 'true');
  c.title = 'Dowolny klawisz albo kliknięcie kończy';
  el('admin').append(c);
  const ctx = c.getContext('2d');
  let kolumny = [];
  const dopasuj = () => {
    c.style.left = t.offsetLeft + 'px';
    c.style.top = t.offsetTop + 'px';
    c.width = t.offsetWidth;
    c.height = t.offsetHeight;
    // każda kolumna zaczyna na losowej wysokości nad ekranem, więc deszcz nie spada równą linią
    kolumny = Array.from({ length: Math.ceil(c.width / AD_MATRIX_PX) }, () => -Math.floor(Math.random() * c.height / AD_MATRIX_PX));
    ctx.fillStyle = tlo;
    ctx.fillRect(0, 0, c.width, c.height);
  };
  dopasuj();

  const losowy = () => AD_MATRIX_ZNAKI[Math.floor(Math.random() * AD_MATRIX_ZNAKI.length)];
  const klatka = () => {
    // półprzezroczyste tło zostawia za kroplami gasnący ślad
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = tlo;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalAlpha = 1;
    ctx.font = AD_MATRIX_PX + 'px Consolas, "MS Gothic", monospace';
    ctx.textBaseline = 'top';
    kolumny.forEach((y, i) => {
      const x = i * AD_MATRIX_PX;
      if (y >= 0) {
        ctx.fillStyle = znak;
        ctx.fillText(losowy(), x, (y - 1) * AD_MATRIX_PX);
        ctx.fillStyle = '#FFFFFF';                 // jasna głowa kropli
        ctx.fillText(losowy(), x, y * AD_MATRIX_PX);
      }
      kolumny[i] = y * AD_MATRIX_PX > c.height && Math.random() > 0.975 ? 0 : y + 1;
    });
  };

  // ograniczenie ruchu w systemie: jedna nieruchoma klatka zamiast animacji
  const bezRuchu = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const koniec = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    adZatrzymajMatrix();
  };
  adMatrix = { canvas: c, zegar: null, koniec, dopasuj };
  // klawisz kończy animację i nie trafia do pola polecenia
  document.addEventListener('keydown', koniec, true);
  c.addEventListener('click', koniec);
  window.addEventListener('resize', dopasuj);

  if (bezRuchu) {
    kolumny = kolumny.map(() => Math.floor(Math.random() * c.height / AD_MATRIX_PX));
    for (let n = 0; n < 40; n++) klatka();
  } else {
    klatka();
    adMatrix.zegar = setInterval(klatka, AD_MATRIX_KLATKA_MS);   // w karcie w tle przeglądarka sama zwalnia zegar
  }
  adDopisz('Matrix: dowolny klawisz albo kliknięcie kończy.', 'adSzary');
}

function adZatrzymajMatrix() {
  if (!adMatrix) return;
  const m = adMatrix;
  adMatrix = null;
  clearInterval(m.zegar);
  document.removeEventListener('keydown', m.koniec, true);
  window.removeEventListener('resize', m.dopasuj);
  m.canvas.remove();
  if (adTryb === 'sql') el('adWejscie').focus({ preventScroll: true });
}

async function adPolecenie(tekst) {
  const [nazwa, ...arg] = tekst.split(/\s+/);
  const reszta = tekst.slice(nazwa.length).trim();   // argumenty z zachowanymi spacjami (np. /explain)
  // nazwa polecenia bez prefiksu (clear i cls działają bez prefiksu)
  const p0 = nazwa.startsWith(adPrefiks) ? nazwa.slice(adPrefiks.length).toLowerCase() : nazwa.toLowerCase();
  const p = AD_ALIASY[p0] || p0;   // angielskie nazwy działają tak samo jak polskie
  const P = adPrefiks;
  if (p === '?' || p === 'pomoc' || p === 'h') return adPomoc(reszta);
  if (p === 'color' || p === 'kolor') return adPolKolor(arg[0]);
  if (p === 'matrix') return adPolMatrix();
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
  if (p === 'rozmiar') return adPolRozmiar();
  if (p === 'polityki') return adPolPolityki(arg[0]);
  if (p === 'indeksy') return adPolIndeksy(arg[0]);
  if (p === 'funkcje') return adPolFunkcje();
  if (p === 'uzytkownicy' || p === 'użytkownicy') return adPolUzytkownicy(reszta);
  if (p === 'blokuj') return adPolBlokada(reszta, true);
  if (p === 'odblokuj') return adPolBlokada(reszta, false);
  if (p === 'rola') return adPolRola(arg);
  if (p === 'sesje') {
    if (arg[0] && !/^(zako[nń]cz|end|kill|terminate)$/i.test(arg[0])) { adDopisz('Użycie: ' + P + 'sesje [zakoncz]', 'adBlad'); return; }
    return adPolSesje(!!arg[0]);
  }
  if (p === 'explain') return adPolExplain(reszta);
  if (p === 'eksport' || p === 'export') return adPolEksport(arg[0]);
  if (p === 'historia') return adPolHistoria(arg[0]);
  if (p === 'czas') return adPolCzas(arg[0]);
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
  // kolory z /color (zapamiętane w tej przeglądarce)
  try { const k = localStorage.getItem(AD_KOLOR_KLUCZ); if (k && /^[0-9A-F]{2}$/.test(k) && k[0] !== k[1]) adUstawKolor(k); } catch (e) { /* domyślne */ }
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
    if (e.key === 'Escape' && wejscie.value && !adPotwierdzenie) {
      e.preventDefault();
      wejscie.value = '';
      adKomendaNr = adKomendy.length;
      adDopasujWejscie();
      return;
    }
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
