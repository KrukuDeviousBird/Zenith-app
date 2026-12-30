// Linki: panel kategorii z lewej, z prawej wyszukiwarka i siatka ikonek jak skróty na pulpicie.
// Kliknięcie ikonki lub podpisu otwiera link w nowej karcie, przycisk ⋮ otwiera okienko
// (<dialog id="linkOkno">) z pełnym adresem, kategoriami, opisem i przyciskami Kopiuj / Edytuj / Usuń na dole.
// Nazwa jest opcjonalna (bez niej podpisem jest adres). Link może mieć kilka kategorii (tagi, kolumna text[]).
// Wyszukiwarka szuka w nazwie, adresie, opisie i kategoriach (bez wielkości liter i polskich znaków;
// kilka słów = link musi zawierać każde). Ikonka jest skalowana w przeglądarce do LINK_IKONA_PX
// i zapisywana w bazie jako mały obrazek PNG (data URL). Tabela: linki (linki.sql).

const LINK_IKONA_PX = 64;                    // rozmiar, do którego skalowana jest każda ikonka
const LINK_MAX_PLIK_MB = 10;                 // większych plików nawet nie próbujemy wczytać
const LINK_MAX_KATEGORII = 10;               // na jeden link
const LINK_MAX_DL_KATEGORII = 30;            // znaków w nazwie kategorii

let linkiDane = [];                          // linki z bazy
let linkOtwarty = null;                      // link pokazany w okienku
let linkNowaIkona = null;                    // ikonka w formularzu dodawania
let linkEdIkona = null;                      // ikonka w formularzu edycji
let linkFiltr = null;                        // wybrana kategoria: null = wszystkie, '' = bez kategorii, tekst = kategoria
const LINK_WIDOKI = ['siatka', 'lista', 'kafelki', 'kompakt', 'tabela'];   // kolejność jak w menu Widok
const LINK_WIDOK_KLUCZ = 'zenithWidokLinkow';    // wybrany widok zapamiętany w tej przeglądarce
const LINK_WIDOK_ZNAK = { siatka: '▦', lista: '☰', kafelki: '▤', kompakt: '∷', tabela: '▥' };
let linkWidok = 'siatka';
try {
  const zapisany = localStorage.getItem(LINK_WIDOK_KLUCZ);
  if (LINK_WIDOKI.includes(zapisany)) linkWidok = zapisany;
} catch (e) { /* brak localStorage: zostaje siatka */ }
let linkSort = { kol: null, rosnaco: true };     // sortowanie w widoku Tabela (null = kolejność dodania)

// ===== pomocniki =====

// dopisuje https:// gdy brak, przepuszcza tylko adresy http(s); zwraca null przy złym adresie
function poprawAdresLinku(tekst) {
  let t = (tekst || '').trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch {
    return null;
  }
}

// adres bez protokołu i ukośnika na końcu, np. github.com/KrukuDeviousBird
function krotkiAdresLinku(url) {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

// to, co widać pod ikonką: nazwa albo sam adres
function podpisLinku(link) {
  return (link.nazwa || '').trim() || krotkiAdresLinku(link.url);
}

// tekst do porównań: małe litery, bez polskich znaków
function normalizujLinkTekst(t) {
  return (t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// "Szkoła, #matma;  szkoła" -> ['szkoła', 'matma'] (małe litery, bez duplikatów)
function parsujKategorieLinku(tekst) {
  const wynik = [];
  (tekst || '').split(/[,;#]+/).forEach((k) => {
    const czysta = k.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, LINK_MAX_DL_KATEGORII);
    if (czysta && !wynik.includes(czysta)) wynik.push(czysta);
  });
  return wynik.slice(0, LINK_MAX_KATEGORII);
}

const kategorieLinku = (link) => (Array.isArray(link.kategorie) ? link.kategorie : []);

// wszystkie kategorie użytkownika, alfabetycznie
function wszystkieKategorieLinkow() {
  const zbior = new Set();
  linkiDane.forEach((l) => kategorieLinku(l).forEach((k) => zbior.add(k)));
  return [...zbior].sort((a, b) => a.localeCompare(b, 'pl'));
}

// czy link pasuje do wpisanych słów (każde słowo musi wystąpić w nazwie, adresie, opisie albo kategoriach)
function pasujeLinkDoSzukania(link, slowa) {
  if (slowa.length === 0) return true;
  const tekst = normalizujLinkTekst([link.nazwa, link.url, link.opis, ...kategorieLinku(link)].join(' '));
  return slowa.every((s) => tekst.includes(s));
}

function pasujeLinkDoFiltra(link, filtr) {
  if (filtr === null) return true;
  if (filtr === GW_FILTR) return gwJest('link', link.id);   // „★ Z gwiazdką” (gwiazdki.js)
  if (filtr === '') return kategorieLinku(link).length === 0;
  return kategorieLinku(link).includes(filtr);
}

function slowaSzukaniaLinkow() {
  return normalizujLinkTekst(el('linkSzukaj').value).replace(/#/g, ' ').split(/\s+/).filter(Boolean);
}

// wczytuje obrazek z pliku i skaluje go do kwadratu LINK_IKONA_PX (proporcje zachowane, reszta przezroczysta)
function przeskalujIkone(plik) {
  return new Promise((ok, blad) => {
    if (!plik.type.startsWith('image/')) { blad(new Error('To nie jest obrazek.')); return; }
    if (plik.size > LINK_MAX_PLIK_MB * 1024 * 1024) {
      blad(new Error('Plik jest za duży (maks. ' + LINK_MAX_PLIK_MB + ' MB).'));
      return;
    }
    const adres = URL.createObjectURL(plik);
    const obraz = new Image();
    obraz.onload = () => {
      const p = LINK_IKONA_PX;
      const plotno = document.createElement('canvas');
      plotno.width = p;
      plotno.height = p;
      const ctx = plotno.getContext('2d');
      const w = obraz.naturalWidth || p;
      const h = obraz.naturalHeight || p;
      const skala = Math.min(p / w, p / h);
      const nw = Math.max(1, Math.round(w * skala));
      const nh = Math.max(1, Math.round(h * skala));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(obraz, Math.round((p - nw) / 2), Math.round((p - nh) / 2), nw, nh);
      URL.revokeObjectURL(adres);
      ok(plotno.toDataURL('image/png'));
    };
    obraz.onerror = () => {
      URL.revokeObjectURL(adres);
      blad(new Error('Nie udało się odczytać obrazka.'));
    };
    obraz.src = adres;
  });
}

// pokazuje podgląd ikonki w <img> (albo chowa go, gdy brak)
function podgladIkonyLinku(img, dataUrl) {
  img.hidden = !dataUrl;
  if (dataUrl) img.src = dataUrl;
  else img.removeAttribute('src');
}

// obsługa pola wyboru pliku: skaluje obrazek i przekazuje wynik do funkcji ustaw
async function wybranoIkoneLinku(pole, podglad, ustaw) {
  const plik = pole.files && pole.files[0];
  if (!plik) return;
  try {
    const dataUrl = await przeskalujIkone(plik);
    ustaw(dataUrl);
    podgladIkonyLinku(podglad, dataUrl);
  } catch (e) {
    alert(e.message);
    pole.value = '';
  }
}

// pola ikonki w formularzu dodawania ('nowa') i edycji ('edycja')
const LINK_IKONA_POLA = {
  nowa: { plik: 'linkIkonaPlik', podglad: 'linkIkonaPodglad', usun: 'linkUsunNowaIkone', ustaw: (d) => { linkNowaIkona = d; } },
  edycja: { plik: 'linkEdIkonaPlik', podglad: 'linkEdIkonaPodglad', usun: 'linkEdUsunIkone', ustaw: (d) => { linkEdIkona = d; } },
};

// obrazek ze schowka (zdarzenie paste); null, gdy w schowku jest tekst albo brak obrazka
function linkObrazZeSchowka(dane) {
  if (!dane) return null;
  if (dane.getData && dane.getData('text/plain').trim()) return null;   // zwykły tekst wkleja się jak zawsze
  for (const it of Array.from(dane.items || [])) {
    if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) return f; }
  }
  for (const f of Array.from(dane.files || [])) if (f.type.startsWith('image/')) return f;
  return null;
}

// ustawia ikonkę z pliku albo obrazka ze schowka (skalowanie jak przy wyborze pliku)
async function linkUstawIkone(plik, tryb) {
  const p = LINK_IKONA_POLA[tryb];
  try {
    const dataUrl = await przeskalujIkone(plik);
    p.ustaw(dataUrl);
    el(p.plik).value = '';
    podgladIkonyLinku(el(p.podglad), dataUrl);
    el(p.usun).hidden = false;
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

// przycisk „📋 Wklej”: czyta obrazek przez Clipboard API (przeglądarka może zapytać o zgodę)
async function linkWklejIkone(tryb) {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    alert('Ta przeglądarka nie pozwala czytać obrazków ze schowka przyciskiem. Kliknij w formularz i naciśnij Ctrl+V.');
    return;
  }
  try {
    const elementy = await navigator.clipboard.read();
    for (const it of elementy) {
      const typ = it.types.find((t) => t.startsWith('image/'));
      if (typ) {
        const blob = await it.getType(typ);
        await linkUstawIkone(new File([blob], 'schowek', { type: typ }), tryb);
        return;
      }
    }
    alert('W schowku nie ma obrazka.');
  } catch (e) {
    alert('Nie udało się odczytać schowka. Kliknij w formularz i naciśnij Ctrl+V.');
  }
}

// ikonka kafelka: obrazek albo pierwsza litera podpisu
function ikonaLinku(link) {
  if (link.ikona) {
    const img = document.createElement('img');
    img.className = 'linkObraz';
    img.src = link.ikona;
    img.alt = '';
    img.width = LINK_IKONA_PX;
    img.height = LINK_IKONA_PX;
    return img;
  }
  const litera = document.createElement('span');
  litera.className = 'linkLitera';
  litera.setAttribute('aria-hidden', 'true');
  litera.textContent = podpisLinku(link).charAt(0).toUpperCase();
  return litera;
}

// ===== podstrony: Dodaj link / Lista linków (wywołuje menu.js przez PRZELACZNIKI) =====

const LI_ZAKLADKI = ['liDodaj', 'liLista'];

function pokazLi(id) {
  LI_ZAKLADKI.forEach((x) => { el(x).hidden = (x !== id); });
  if (id === 'liDodaj') {
    el('linkDodanoInfo').textContent = '';
  }
}

// ===== lista =====

async function wczytajLinki() {
  const { data, error } = await db.from('linki')
    .select('id, nazwa, url, ikona, opis, kategorie, created_at').eq('user_id', mojeId)   // tylko moje
    .order('created_at', { ascending: true });
  if (error) { console.error('Linki:', error.message); return; }
  linkiDane = data || [];
  // wybrana kategoria mogła zniknąć (np. po edycji ostatniego linku z nią)
  if (linkFiltr && linkFiltr !== GW_FILTR && !wszystkieKategorieLinkow().includes(linkFiltr)) linkFiltr = null;
  rysujLinki();
}

// rysuje panel kategorii (z licznikami po uwzględnieniu wyszukiwania) i siatkę linków
function rysujLinki() {
  if (linkFiltr === GW_FILTR && !gwIle('link', linkiDane)) linkFiltr = null;   // ostatnia gwiazdka zniknęła
  const slowa = slowaSzukaniaLinkow();
  const znalezione = linkiDane.filter((l) => pasujeLinkDoSzukania(l, slowa));
  rysujKategorieLinkow(znalezione);

  const lista = el('listaLinkow');
  lista.innerHTML = '';
  lista.dataset.widok = linkWidok;
  const widoczne = znalezione.filter((l) => pasujeLinkDoFiltra(l, linkFiltr));

  const info = el('linkWynikInfo');
  if (linkiDane.length === 0) {
    info.textContent = '';
    const pusto = document.createElement('p');
    pusto.className = 'linkPusty';
    pusto.textContent = 'Nie masz jeszcze żadnych linków. Dodaj pierwszy w menu: Linki → Dodaj link.';
    lista.append(pusto);
    return;
  }
  info.textContent = slowa.length
    ? 'Znaleziono: ' + widoczne.length
    : '';
  if (widoczne.length === 0) {
    const pusto = document.createElement('p');
    pusto.className = 'linkPusty';
    pusto.textContent = slowa.length ? 'Nic nie znaleziono.' : linkFiltr === GW_FILTR ? 'Brak linków z gwiazdką.' : 'Brak linków w tej kategorii.';
    lista.append(pusto);
    return;
  }
  if (linkWidok === 'tabela') { lista.append(zbudujTabeleLinkow(widoczne)); return; }
  const budowniczy = { siatka: zbudujLink, lista: zbudujLinkWiersz, kafelki: zbudujLinkKarte, kompakt: zbudujLinkMini }[linkWidok];
  widoczne.forEach((link) => lista.append(budowniczy(link)));
}

// ===== tabelka kategorii rysowana znakami ramek =====
//  ┌──────────────────┬─────┐
//  │ KATEGORIA        │ ILE │
//  ╞══════════════════╪═════╡
//  │▸Wszystkie        │   6 │   <- każdy wiersz to przycisk
//  └──────────────────┴─────┘
const LINK_TAB_NAZWA = 18;                   // szerokość kolumny nazw (w znakach)

// Znaki ramek (─ │ ┌ ═ ...), ▸ i … często nie istnieją w czcionce o stałej szerokości
// (np. na Androidzie) i przychodzą z innej czcionki, o innej szerokości i wysokości.
// Dlatego ramki rysuje CSS: każdy znak ramki to pusta kratka szerokości 1 znaku
// (.linkZnak[data-z], linie z linear-gradient w linki.css), a ciąg kresek ─/═ to jeden pasek
// dokładnie na N znaków (.linkKreska[data-z]). ▸ i … zostają znakami, ale w kratce 1 znaku.
function wpiszZnakiTabeli(rodzic, tekst) {
  const znaki = [...tekst];
  let zwykly = '';
  const dopiszZwykly = () => { if (zwykly) rodzic.append(zwykly); zwykly = ''; };
  for (let i = 0; i < znaki.length; i++) {
    const z = znaki[i];
    if (z === '─' || z === '═') {
      let n = 1;
      while (znaki[i + n] === z) n++;
      dopiszZwykly();
      const kreska = document.createElement('span');
      kreska.className = 'linkKreska';
      kreska.dataset.z = z;
      kreska.style.width = n + 'ch';
      rodzic.append(kreska);
      i += n - 1;
    } else if (/[─-╿]/.test(z)) {
      dopiszZwykly();
      const kratka = document.createElement('span');
      kratka.className = 'linkZnak';
      kratka.dataset.z = z;
      rodzic.append(kratka);
    } else if (/[…▀-◿★]/.test(z)) {
      dopiszZwykly();
      const kratka = document.createElement('span');
      kratka.className = 'linkZnak';
      kratka.textContent = z;
      rodzic.append(kratka);
    } else {
      zwykly += z;
    }
  }
  dopiszZwykly();
}

// kawałek tekstu w tabelce; ramki dostają klasę linkRamka (osobny kolor)
function kawalekTabeli(tekst, klasa) {
  const s = document.createElement('span');
  s.className = klasa;
  wpiszZnakiTabeli(s, tekst);
  return s;
}

// linia samych ramek (góra, separator, dół), ukryta przed czytnikami ekranu
function liniaTabeliLinkow(lewy, srodek, prawy, znak) {
  const d = document.createElement('div');
  d.className = 'linkTabLinia linkRamka';
  d.setAttribute('aria-hidden', 'true');
  wpiszZnakiTabeli(d, lewy + znak.repeat(LINK_TAB_NAZWA + 2) + srodek + znak.repeat(5) + prawy);
  return d;
}

// nazwa przycięta lub dopełniona spacjami do szerokości kolumny
function komorkaNazwyLinkow(nazwa) {
  return [...nazwa].length > LINK_TAB_NAZWA
    ? nazwa.slice(0, LINK_TAB_NAZWA - 1) + '…'
    : nazwa.padEnd(LINK_TAB_NAZWA);
}

// lewy panel: Wszystkie, każda kategoria, Bez kategorii (z liczbą linków po uwzględnieniu wyszukiwania)
function rysujKategorieLinkow(znalezione) {
  const tabela = el('linkTabelaKategorii');
  tabela.innerHTML = '';
  const pozycje = [{ filtr: null, nazwa: 'Wszystkie' }];
  if (gwIle('link', linkiDane)) pozycje.push({ filtr: GW_FILTR, nazwa: '★ Z gwiazdką' });   // gwiazdki.js
  pozycje.push(...wszystkieKategorieLinkow().map((k) => ({ filtr: k, nazwa: k })));
  if (linkiDane.some((l) => kategorieLinku(l).length === 0)) pozycje.push({ filtr: '', nazwa: 'Bez kategorii' });

  tabela.append(liniaTabeliLinkow('┌', '┬', '┐', '─'));
  const naglowek = document.createElement('div');
  naglowek.className = 'linkTabNaglowek';
  naglowek.setAttribute('aria-hidden', 'true');
  naglowek.append(
    kawalekTabeli('│ ', 'linkRamka'),
    kawalekTabeli('KATEGORIA'.padEnd(LINK_TAB_NAZWA), 'linkTabTytul'),
    kawalekTabeli(' │ ', 'linkRamka'),
    kawalekTabeli('ILE', 'linkTabTytul'),
    kawalekTabeli(' │', 'linkRamka'));
  tabela.append(naglowek, liniaTabeliLinkow('╞', '╪', '╡', '═'));

  const ul = document.createElement('ul');
  ul.id = 'linkListaKategorii';
  pozycje.forEach((p) => {
    const ile = znalezione.filter((l) => pasujeLinkDoFiltra(l, p.filtr)).length;
    const wybrana = p.filtr === linkFiltr;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'btn linkKategoria';
    if (p.filtr === null) b.classList.add('wszystkie');
    if (p.filtr === '') b.classList.add('bezKategorii');
    if (p.filtr === GW_FILTR) b.classList.add('gwFiltr');
    if (ile === 0) b.classList.add('pusta');
    b.classList.toggle('aktywna', wybrana);
    b.setAttribute('aria-pressed', wybrana ? 'true' : 'false');
    b.setAttribute('aria-label', p.nazwa + ', ' + ile);
    b.title = p.nazwa;
    // ramki (│) osobno, komórki osobno: podświetlenie wiersza obejmuje tylko komórki
    b.append(
      kawalekTabeli('│', 'linkRamka'),
      kawalekTabeli(wybrana ? '▸' : ' ', 'linkTabZnacznik'),
      kawalekTabeli(komorkaNazwyLinkow(p.nazwa) + ' ', 'linkKatNazwa'),
      kawalekTabeli('│', 'linkRamka'),
      kawalekTabeli(' ' + String(ile).padStart(3) + ' ', 'linkKatLicznik'),
      kawalekTabeli('│', 'linkRamka'));
    b.onclick = () => wybierzKategorieLinkow(p.filtr);
    li.append(b);
    ul.append(li);
  });
  tabela.append(ul, liniaTabeliLinkow('└', '┴', '┘', '─'));
}

function wybierzKategorieLinkow(filtr) {
  linkFiltr = filtr;
  rysujLinki();
}

// kafelek: ikonka + podpis (razem jako link) i przycisk ⋮
function zbudujLink(link) {
  const kafel = document.createElement('div');
  kafel.className = 'link';
  kafel.dataset.id = link.id;

  const a = document.createElement('a');
  a.className = 'linkIkona';
  a.href = link.url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = link.url + (kategorieLinku(link).length ? '\n#' + kategorieLinku(link).join(' #') : '');
  a.append(ikonaLinku(link));
  const podpis = document.createElement('span');
  podpis.className = 'linkPodpis';
  podpis.textContent = podpisLinku(link);
  a.append(podpis);

  const menu = document.createElement('button');
  menu.className = 'btn linkMenu';
  menu.textContent = '⋮';
  menu.setAttribute('aria-haspopup', 'dialog');
  menu.setAttribute('aria-label', 'Opcje linku: ' + podpisLinku(link));
  menu.onclick = () => otworzOknoLinku(link.id);

  kafel.append(a, ...[gwZnak('link', link.id)].filter(Boolean), menu);   // ★ po prawej (gwiazdki.js)
  return kafel;
}

// ===== inne widoki listy (przycisk Widok ▾) =====

// przycisk ⋮ otwierający okienko linku (wspólny dla wszystkich widoków)
function przyciskMenuLinku(link) {
  const menu = document.createElement('button');
  menu.className = 'btn linkMenu';
  menu.type = 'button';
  menu.textContent = '⋮';
  menu.setAttribute('aria-haspopup', 'dialog');
  menu.setAttribute('aria-label', 'Opcje linku: ' + podpisLinku(link));
  menu.onclick = () => otworzOknoLinku(link.id);
  return menu;
}

// <a> otwierający link w nowej karcie, z klasą i dymkiem
function odnosnikLinku(link, klasa) {
  const a = document.createElement('a');
  a.className = klasa;
  a.href = link.url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = link.url + (kategorieLinku(link).length ? '\n#' + kategorieLinku(link).join(' #') : '');
  return a;
}

// span z tekstem i klasą
function spanLinku(klasa, tekst) {
  const s = document.createElement('span');
  s.className = klasa;
  s.textContent = tekst;
  return s;
}

const tagiLinku = (link) => kategorieLinku(link).map((k) => '#' + k).join(' ');

// Lista: jeden link w wierszu (ikonka, nazwa, adres, kategorie, ⋮)
function zbudujLinkWiersz(link) {
  const wiersz = document.createElement('div');
  wiersz.className = 'linkWiersz';
  wiersz.dataset.id = link.id;
  const a = odnosnikLinku(link, 'linkWierszLink');
  a.append(ikonaLinku(link), spanLinku('linkPodpis', podpisLinku(link)),
    spanLinku('linkAdres', krotkiAdresLinku(link.url)), spanLinku('linkTagi', tagiLinku(link)));
  wiersz.append(a, ...[gwZnak('link', link.id)].filter(Boolean), przyciskMenuLinku(link));
  return wiersz;
}

// Kafelki z opisem: większa karta z adresem, dwiema linijkami opisu i kategoriami
function zbudujLinkKarte(link) {
  const karta = document.createElement('div');
  karta.className = 'linkKarta';
  karta.dataset.id = link.id;
  const gora = document.createElement('div');
  gora.className = 'linkKartaGora';
  const a = odnosnikLinku(link, 'linkKartaLink');
  const teksty = document.createElement('span');
  teksty.className = 'linkKartaTeksty';
  teksty.append(spanLinku('linkPodpis', podpisLinku(link)), spanLinku('linkAdres', krotkiAdresLinku(link.url)));
  a.append(ikonaLinku(link), teksty);
  gora.append(a, ...[gwZnak('link', link.id)].filter(Boolean), przyciskMenuLinku(link));
  const opis = document.createElement('p');
  opis.className = 'linkKartaOpis' + (link.opis ? '' : ' pusty');
  opis.textContent = link.opis || 'Brak opisu';
  karta.append(gora, opis);
  if (kategorieLinku(link).length) karta.append(spanLinku('linkTagi', tagiLinku(link)));
  return karta;
}

// Kompaktowa: mini-ikonka i nazwa, jak zakładki w przeglądarce
function zbudujLinkMini(link) {
  const mini = document.createElement('div');
  mini.className = 'linkMini';
  mini.dataset.id = link.id;
  const a = odnosnikLinku(link, 'linkMiniLink');
  a.append(ikonaLinku(link), spanLinku('linkPodpis', podpisLinku(link)));
  mini.append(a, ...[gwZnak('link', link.id)].filter(Boolean), przyciskMenuLinku(link));
  return mini;
}

// klucze sortowania kolumn tabeli
const LINK_KOLUMNY = [
  { kol: 'nazwa', tytul: 'Nazwa', klucz: (l) => normalizujLinkTekst(podpisLinku(l)) },
  { kol: 'adres', tytul: 'Adres', klucz: (l) => normalizujLinkTekst(krotkiAdresLinku(l.url)) },
  { kol: 'kategorie', tytul: 'Kategorie', klucz: (l) => normalizujLinkTekst(kategorieLinku(l).join(' ')) },
  { kol: 'dodano', tytul: 'Dodano', klucz: (l) => l.created_at || '' },
];

function sortujLinki(linki) {
  const k = LINK_KOLUMNY.find((c) => c.kol === linkSort.kol);
  if (!k) return linki;
  const kierunek = linkSort.rosnaco ? 1 : -1;
  return [...linki].sort((a, b) => {
    const ka = k.klucz(a);
    const kb = k.klucz(b);
    if (ka === '' && kb !== '') return 1;        // puste zawsze na końcu
    if (kb === '' && ka !== '') return -1;
    return ka.localeCompare(kb, 'pl') * kierunek;
  });
}

// klik w nagłówek: rosnąco, potem malejąco, potem kolejność dodania
function sortujTabeleLinkow(kol) {
  if (linkSort.kol !== kol) linkSort = { kol, rosnaco: true };
  else if (linkSort.rosnaco) linkSort.rosnaco = false;
  else linkSort = { kol: null, rosnaco: true };
  rysujLinki();
  const th = document.querySelector('#linkTabela th[data-kol="' + kol + '"] button');
  if (th) th.focus();
}

// Tabela: ikonka, nazwa, adres, kategorie, data dodania, ⋮; nagłówki sortują
function zbudujTabeleLinkow(linki) {
  const tabela = document.createElement('table');
  tabela.id = 'linkTabela';
  tabela.className = 'linkTabela';
  const naglowek = document.createElement('tr');
  const pustyTh = document.createElement('th');
  pustyTh.className = 'linkTabIkona';
  naglowek.append(pustyTh);
  LINK_KOLUMNY.forEach((c) => {
    const th = document.createElement('th');
    th.dataset.kol = c.kol;
    const aktywna = linkSort.kol === c.kol;
    th.setAttribute('aria-sort', aktywna ? (linkSort.rosnaco ? 'ascending' : 'descending') : 'none');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn linkSortuj';
    b.textContent = c.tytul + (aktywna ? (linkSort.rosnaco ? ' ▲' : ' ▼') : '');
    b.onclick = () => sortujTabeleLinkow(c.kol);
    th.append(b);
    naglowek.append(th);
  });
  const akcjeTh = document.createElement('th');
  akcjeTh.className = 'linkTabAkcje';
  naglowek.append(akcjeTh);
  const thead = document.createElement('thead');
  thead.append(naglowek);

  const tbody = document.createElement('tbody');
  sortujLinki(linki).forEach((link) => {
    const tr = document.createElement('tr');
    tr.dataset.id = link.id;
    const komorka = (klasa, ...dzieci) => {
      const td = document.createElement('td');
      td.className = klasa;
      td.append(...dzieci);
      tr.append(td);
    };
    const a = odnosnikLinku(link, 'linkTabNazwa');
    a.textContent = podpisLinku(link);
    komorka('linkTabIkona', ikonaLinku(link));
    komorka('linkTabNazwaKom', a, ...[gwZnak('link', link.id)].filter(Boolean));
    komorka('linkAdres', krotkiAdresLinku(link.url));
    komorka('linkTagi', tagiLinku(link));
    komorka('linkData', link.created_at ? new Date(link.created_at).toLocaleDateString('pl-PL') : '');
    komorka('linkTabAkcje', przyciskMenuLinku(link));
    tbody.append(tr);
  });
  tabela.append(thead, tbody);
  return tabela;
}

// ===== przycisk Widok ▾ i jego menu =====

function pokazWybranyWidokLinkow() {
  el('linkWidokIkona').textContent = LINK_WIDOK_ZNAK[linkWidok];
  el('linkWidokMenu').querySelectorAll('.linkWidokOpcja').forEach((o) => {
    const wybrany = o.dataset.widok === linkWidok;
    o.setAttribute('aria-checked', wybrany ? 'true' : 'false');
    o.classList.toggle('aktywna', wybrany);
    o.querySelector('.linkWidokWybrany').textContent = wybrany ? ' ✓' : '';
  });
}

function otworzMenuWidoku() {
  el('linkWidokMenu').hidden = false;
  el('linkWidokBtn').setAttribute('aria-expanded', 'true');
  const wybrany = el('linkWidokMenu').querySelector('.linkWidokOpcja[aria-checked="true"]');
  if (wybrany) wybrany.focus();
}

function zamknijMenuWidoku(wrocFokus) {
  if (el('linkWidokMenu').hidden) return;
  el('linkWidokMenu').hidden = true;
  el('linkWidokBtn').setAttribute('aria-expanded', 'false');
  if (wrocFokus) el('linkWidokBtn').focus();
}

function ustawWidokLinkow(widok) {
  if (!LINK_WIDOKI.includes(widok)) return;
  linkWidok = widok;
  try { localStorage.setItem(LINK_WIDOK_KLUCZ, widok); } catch (e) { /* tylko do przeładowania */ }
  pokazWybranyWidokLinkow();
  zamknijMenuWidoku(true);
  rysujLinki();
}

// ===== dodawanie =====

async function dodajLink() {
  const url = poprawAdresLinku(el('linkUrl').value);
  if (!url) { alert('Podaj poprawny adres strony, np. youtube.com albo https://github.com'); el('linkUrl').focus(); return; }
  const nazwa = el('linkNazwa').value.trim() || null;
  const opis = el('linkOpis').value.trim() || null;
  const kategorie = parsujKategorieLinku(el('linkKat').value);

  const { data, error } = await db.from('linki').insert({ nazwa, url, opis, kategorie, ikona: linkNowaIkona }).select('id').single();
  if (error) { alert('Błąd: ' + error.message); return; }
  await gwPoUtworzeniu('linkGw', 'link', data.id);   // ★ przy nazwie (gwiazdki.js)

  el('linkUrl').value = '';
  el('linkNazwa').value = '';
  el('linkOpis').value = '';
  el('linkKat').value = '';
  usunNowaIkoneLinku();
  el('linkDodanoInfo').textContent = 'Dodano ✓ ' + podpisLinku({ nazwa, url }) + ' (widać go w Lista linków)';
  el('linkUrl').focus();
  wczytajLinki();
  linkZamknijNowe();   // dodane z okienka „+ Dodaj link” na liście: okienko się zamyka, link widać od razu
}

// ===== okienko „+ Dodaj link” na liście linków =====
// Formularz #linkDodawanie jest jeden: na czas otwarcia okienka przenoszony do #linkNowyTresc,
// po zamknięciu wraca do podstrony „Dodaj link” (tak jak formularz zadania w układzie okienka).

function linkOtworzNowe() {
  const okno = el('linkNowyOkno');
  if (okno.open) return;
  el('linkNowyTresc').append(el('linkDodawanie'));
  el('linkDodanoInfo').textContent = '';
  okno.showModal();
  el('linkUrl').focus();
}

function linkZamknijNowe() {
  const okno = el('linkNowyOkno');
  if (!okno || !okno.open) return;
  okno.close();
  linkPoZamknieciuNowego();   // od razu, bo zdarzenie „close” przychodzi z opóźnieniem
}

// wołane z linkZamknijNowe i ze zdarzenia „close” (Esc); drugie wywołanie nic nie zmienia
function linkPoZamknieciuNowego() {
  const formularz = el('linkDodawanie');
  if (formularz.parentElement === el('liDodaj')) return;
  el('liDodaj').append(formularz);
  el('linkDodanoInfo').textContent = '';
  if (!el('liLista').hidden) el('linkNowyBtn').focus();
}

function usunNowaIkoneLinku() {
  linkNowaIkona = null;
  el('linkIkonaPlik').value = '';
  podgladIkonyLinku(el('linkIkonaPodglad'), null);
  el('linkUsunNowaIkone').hidden = true;
}

// ===== okienko =====

function otworzOknoLinku(id) {
  const link = linkiDane.find((l) => l.id === id);
  if (!link) return;
  linkOtwarty = link;

  // widok
  el('linkOknoTytul').textContent = podpisLinku(link);
  podgladIkonyLinku(el('linkOknoIkona'), link.ikona);
  const adres = el('linkOknoAdres');
  adres.href = link.url;
  adres.textContent = link.url;
  el('linkKopiuj').textContent = 'Kopiuj link';
  gwUstawPrzycisk(el('linkGwiazdka'), 'link', link.id);   // „Oznacz gwiazdką” (gwiazdki.js)

  // kategorie jako przyciski: kliknięcie pokazuje linki z tej kategorii
  const kat = el('linkOknoKategorie');
  kat.innerHTML = '';
  kat.hidden = kategorieLinku(link).length === 0;
  kategorieLinku(link).forEach((k) => {
    const b = document.createElement('button');
    b.className = 'btn linkKat';
    b.textContent = '#' + k;
    b.setAttribute('aria-label', 'Pokaż linki z kategorii ' + k);
    b.onclick = () => {
      zamknijOknoLinku();
      el('linkSzukaj').value = '';
      wybierzKategorieLinkow(k);
    };
    kat.append(b);
  });

  // opis widoczny od razu (pod kategoriami), ukryty, gdy go brak
  const maOpis = !!(link.opis && link.opis.trim());
  el('linkOknoOpis').hidden = !maOpis;
  tekstZLiniami(el('linkOknoOpis'), link.opis || '');

  el('linkOknoWidok').hidden = false;
  el('linkOknoEdycja').hidden = true;

  const okno = el('linkOkno');
  if (!okno.open) okno.showModal();
}

function zamknijOknoLinku() {
  el('linkOkno').close();
}

async function kopiujLink() {
  if (!linkOtwarty) return;
  const b = el('linkKopiuj');
  try {
    await navigator.clipboard.writeText(linkOtwarty.url);
  } catch {
    // zapasowo (np. strona bez HTTPS): zaznaczenie tekstu i stare polecenie kopiowania
    const pole = document.createElement('textarea');
    pole.value = linkOtwarty.url;
    pole.setAttribute('readonly', '');
    pole.style.position = 'fixed';
    pole.style.opacity = '0';
    el('linkOkno').append(pole);
    pole.select();
    const udane = document.execCommand('copy');
    pole.remove();
    if (!udane) { alert('Nie udało się skopiować. Adres: ' + linkOtwarty.url); return; }
  }
  b.textContent = 'Skopiowano ✓';
  setTimeout(() => { if (b.textContent === 'Skopiowano ✓') b.textContent = 'Kopiuj link'; }, 1500);
}

// Usuń = przeniesienie do archiwum (archiwum.js)
async function usunLink() {
  if (!linkOtwarty) return;
  await arPrzenies('link', linkOtwarty.id, async () => { zamknijOknoLinku(); await wczytajLinki(); });
}

// ===== edycja w okienku =====

function edytujLink() {
  const link = linkOtwarty;
  if (!link) return;
  el('linkEdUrl').value = link.url;
  el('linkEdNazwa').value = link.nazwa || '';
  el('linkEdKat').value = kategorieLinku(link).join(', ');
  el('linkEdOpis').value = link.opis || '';
  el('linkEdIkonaPlik').value = '';
  linkEdIkona = link.ikona || null;
  podgladIkonyLinku(el('linkEdIkonaPodglad'), linkEdIkona);
  el('linkEdUsunIkone').hidden = !linkEdIkona;

  el('linkOknoWidok').hidden = true;
  el('linkOknoEdycja').hidden = false;
  el('linkEdUrl').focus();
}

function usunIkoneLinku() {
  linkEdIkona = null;
  el('linkEdIkonaPlik').value = '';
  podgladIkonyLinku(el('linkEdIkonaPodglad'), null);
  el('linkEdUsunIkone').hidden = true;
}

async function zapiszLink() {
  if (!linkOtwarty) return;
  const url = poprawAdresLinku(el('linkEdUrl').value);
  if (!url) { alert('Podaj poprawny adres strony, np. youtube.com albo https://github.com'); el('linkEdUrl').focus(); return; }
  const zmiany = {
    url,
    nazwa: el('linkEdNazwa').value.trim() || null,
    kategorie: parsujKategorieLinku(el('linkEdKat').value),
    opis: el('linkEdOpis').value.trim() || null,
    ikona: linkEdIkona,
  };
  const { error } = await db.from('linki').update(zmiany).eq('id', linkOtwarty.id);
  if (error) { alert('Błąd: ' + error.message); return; }

  const id = linkOtwarty.id;
  await wczytajLinki();
  otworzOknoLinku(id);      // wraca do widoku z nowymi danymi
}

function anulujEdycjeLinku() {
  if (linkOtwarty) otworzOknoLinku(linkOtwarty.id);
}

// ===== podpięcie zdarzeń (HTML jest w app.html, skrypt ładuje się na końcu strony) =====
// archiwum: przycisk w #linkPasek, widok w #linkPrawa zamiast listy (panel kategorii chowa CSS)
const linkArchiwum = el('linkPasek') ? arPodepnijSekcje({
  rodzaj: 'link', kontener: el('linkPrawa'), pasek: el('linkPasek'), idWidoku: 'linkArchiwum',
  zostaw: [el('linkPasek')], poZmianie: () => wczytajLinki()
}) : null;

(function () {
  const okno = el('linkOkno');
  if (!okno) { console.error('Brak #linkOkno w app.html'); return; }

  el('linkIkonaPlik').addEventListener('change', (e) =>
    wybranoIkoneLinku(e.target, el('linkIkonaPodglad'), (d) => {
      linkNowaIkona = d;
      el('linkUsunNowaIkone').hidden = false;
    }));
  el('linkEdIkonaPlik').addEventListener('change', (e) =>
    wybranoIkoneLinku(e.target, el('linkEdIkonaPodglad'), (d) => {
      linkEdIkona = d;
      el('linkEdUsunIkone').hidden = false;
    }));

  // obrazek wklejony (Ctrl+V) w formularzu dodawania albo edycji staje się ikonką
  [['linkDodawanie', 'nowa'], ['linkOknoEdycja', 'edycja']].forEach(([id, tryb]) => {
    el(id).addEventListener('paste', (e) => {
      const plik = linkObrazZeSchowka(e.clipboardData);
      if (!plik) return;
      e.preventDefault();
      linkUstawIkone(plik, tryb);
    });
  });
  el('linkWklejIkone').addEventListener('click', () => linkWklejIkone('nowa'));
  el('linkEdWklejIkone').addEventListener('click', () => linkWklejIkone('edycja'));

  // obrazek wklejony na liście linków (poza polami i okienkami): otwiera „+ Dodaj link” z tą ikonką
  document.addEventListener('paste', (e) => {
    if (el('linki').hidden || el('liLista').hidden) return;
    if (document.querySelector('dialog[open]')) return;
    const cel = e.target;
    if (cel && cel.closest && cel.closest('input, textarea, [contenteditable="true"]')) return;
    const plik = linkObrazZeSchowka(e.clipboardData);
    if (!plik) return;
    e.preventDefault();
    linkOtworzNowe();
    linkUstawIkone(plik, 'nowa');
  });

  // Enter w polach dodawania i edycji zapisuje
  ['linkUrl', 'linkNazwa', 'linkKat'].forEach((id) => el(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); dodajLink(); }
  }));
  ['linkEdUrl', 'linkEdNazwa', 'linkEdKat'].forEach((id) => el(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); zapiszLink(); }
  }));

  // „+ Dodaj link” w pasku listy otwiera formularz w okienku; ✕, Esc i klik w tło zamykają
  const nowyOkno = el('linkNowyOkno');
  el('linkNowyBtn').addEventListener('click', linkOtworzNowe);
  el('linkNowyZamknij').addEventListener('click', linkZamknijNowe);
  nowyOkno.addEventListener('close', linkPoZamknieciuNowego);
  nowyOkno.addEventListener('click', (e) => { if (e.target === nowyOkno) linkZamknijNowe(); });

  // lista istniejących kategorii pod polem (kategorie.js)
  katPodepnij('linkKat', wszystkieKategorieLinkow);
  katPodepnij('linkEdKat', wszystkieKategorieLinkow);

  // wyszukiwarka filtruje na bieżąco; Esc czyści
  const szukaj = el('linkSzukaj');
  szukaj.addEventListener('input', rysujLinki);
  szukaj.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && szukaj.value) { e.preventDefault(); szukaj.value = ''; rysujLinki(); }
  });

  // przycisk Widok ▾: menu z pięcioma widokami (strzałki, Home/End, Esc, klik poza menu zamyka)
  const menuWidoku = el('linkWidokMenu');
  pokazWybranyWidokLinkow();
  el('linkWidokBtn').addEventListener('click', () => (menuWidoku.hidden ? otworzMenuWidoku() : zamknijMenuWidoku(true)));
  el('linkWidokBtn').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && menuWidoku.hidden) { e.preventDefault(); otworzMenuWidoku(); }
  });
  menuWidoku.querySelectorAll('.linkWidokOpcja').forEach((o) => o.addEventListener('click', () => ustawWidokLinkow(o.dataset.widok)));
  menuWidoku.addEventListener('keydown', (e) => {
    const opcje = [...menuWidoku.querySelectorAll('.linkWidokOpcja')];
    const i = opcje.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); zamknijMenuWidoku(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); opcje[(i + 1) % opcje.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opcje[(i - 1 + opcje.length) % opcje.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opcje[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opcje[opcje.length - 1].focus(); }
    else if (e.key === 'Tab') zamknijMenuWidoku(false);
  });
  document.addEventListener('click', (e) => { if (!el('linkWidok').contains(e.target)) zamknijMenuWidoku(false); });

  // kliknięcie w tło (poza zawartością okienka) zamyka je; Esc zamyka sam <dialog>
  okno.addEventListener('click', (e) => { if (e.target === okno) zamknijOknoLinku(); });
  // zdarzenie close przychodzi z opóźnieniem: nie kasuj linku, jeśli okienko zdążyło się znowu otworzyć
  okno.addEventListener('close', () => { if (!okno.open) linkOtwarty = null; });
})();
