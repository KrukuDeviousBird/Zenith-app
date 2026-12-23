// =====================================================================
// ZAŁĄCZNIKI: pliki i zdjęcia wstawiane w treść (opis zadania, komentarz, notatka)
// ---------------------------------------------------------------------
// Pole <textarea data-zalaczniki> dostaje edytor (contenteditable), do którego można
// przeciągnąć, wkleić (Ctrl+V) albo dodać przyciskiem 📎 plik. Plik trafia do Supabase Storage
// (kubełek „zalaczniki”) i do tabeli zalaczniki, a w treści zostaje znacznik:
//   plik:    [[zal:<id>]]
//   zdjęcie: [[zal:<id>|szerokość_px]]
//   link:    [nazwa](https://adres)   (przycisk 🔗 Link: z moich Linków albo nowy; zapis jak w Markdown)
// Treść dalej jest zwykłym tekstem w tych samych kolumnach (description, body, content),
// więc stare wpisy działają bez zmian. Pole textarea zostaje (ukryte) i jego .value zwraca
// treść z edytora, a przypisanie .value wczytuje treść do edytora, więc dotychczasowy kod
// (np. el('zadanieOpis').value = '') działa jak wcześniej.
// Plik przy wysłaniu nie jest jeszcze przypisany; zalPrzypisz() wiąże go z zadaniem lub notatką
// po zapisaniu treści. Nieprzypisane starsze niż 1 dzień sprząta zalSprzatnij() po zalogowaniu.
// SQL: sql/dodatki/zalaczniki.sql. Wymaga uzytkownicy.sql.
// =====================================================================

const ZAL_KUBELEK = 'zalaczniki';
const ZAL_MAX_MB = 50;                    // limit Supabase Free na jeden plik
const ZAL_URL_SEKUNDY = 3600;             // ważność podpisanego adresu
const ZAL_SZER_MIN = 48;                  // najmniejsza szerokość zdjęcia (px)
const ZAL_SZER_DOMYSLNA = 600;            // największa szerokość nowo wstawionego zdjęcia
const ZAL_TYPY_OBRAZOW = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/svg+xml'];

let zalDane = {};          // id -> wiersz z tabeli zalaczniki, null = brak (usunięty albo bez dostępu)
let zalUrle = {};          // id -> { url, do } (podpisany adres albo lokalny blob: świeżo wysłanego pliku)
let zalTrwajace = new Set();   // obietnice trwających wysyłek (zalGotowe czeka na nie przed zapisem)
let zalSprzatniete = false;

// ----- pomocniki -----
const zalWzor = () => /\[\[zal:([0-9a-f-]{36})(?:\|(\d{1,4}))?\]\]/gi;
// link w treści: [nazwa](adres) albo [nazwa][adres], adres z https:// albo bez (np. [Repo][github.com/x]);
// adres sprawdza zalPoprawAdres, a zły zostaje zwykłym tekstem. Nazwa bez [ ], adres bez spacji i nawiasów.
const ZAL_LINK = '\\[([^\\[\\]\\n]{1,200})\\](?:\\(([^\\s()<>\\[\\]]+)\\)|\\[([^\\s()<>\\[\\]]+)\\])';
// m[1] nazwa, m[2] || m[3] adres
const zalWzorLinku = () => new RegExp(ZAL_LINK, 'gi');
// załącznik albo link (w kolejności w tekście): m[1], m[2] = załącznik; m[3] nazwa, m[4] || m[5] adres linku
const zalWzorTresci = () => new RegExp('\\[\\[zal:([0-9a-f-]{36})(?:\\|(\\d{1,4}))?\\]\\]|' + ZAL_LINK, 'gi');
// goły adres w tekście (w podglądzie też jest klikalny)
const zalWzorAdresu = () => /https?:\/\/[^\s<>()\[\]]+/gi;
const ZAL_ZW = String.fromCharCode(0x200b);   // niewidoczny znak: miejsce na kursor za wstawionym elementem

function zalNowyId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// identyfikatory załączników w treści (bez powtórzeń, w kolejności)
function zalIdy(tekst) {
  const ids = [];
  for (const m of String(tekst || '').matchAll(zalWzor())) {
    const id = m[1].toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function zalRozmiar(b) {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
  return (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}

function zalCzyObraz(typ) {
  return ZAL_TYPY_OBRAZOW.includes(String(typ || '').toLowerCase());
}

function zalIkona(w) {
  const typ = (w && w.typ) || '';
  const ext = ((w && w.nazwa) || '').split('.').pop().toLowerCase();
  if (typ.startsWith('image/')) return '🖼';
  if (typ === 'application/pdf' || ext === 'pdf') return '📕';
  if (typ.startsWith('video/')) return '🎞';
  if (typ.startsWith('audio/')) return '🎵';
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return '🗜';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return '📊';
  if (['doc', 'docx', 'odt', 'rtf', 'txt', 'md'].includes(ext)) return '📝';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📽';
  return '📄';
}

// nazwa pliku bezpieczna dla Storage (bez polskich znaków i spacji, z rozszerzeniem)
function zalNazwaPliku(nazwa) {
  const czysta = String(nazwa || 'plik').replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '');
  return (czysta || 'plik').slice(-100);
}

// treść do wyszukiwarki, list i eksportu: znaczniki zamienione na „📎 nazwa”, linki na „🔗 nazwa”
// (zostawLinki = true: linki zostają jako [nazwa](adres), np. w eksporcie Markdown)
function zalTekst(tekst, zostawLinki) {
  let t = String(tekst || '').replace(zalWzor(), (_, id, szer) => {
    const w = zalDane[id.toLowerCase()];
    return (szer ? '🖼 ' : '📎 ') + (w ? w.nazwa : (szer ? 'zdjęcie' : 'załącznik'));
  });
  t = t.replace(zalWzorLinku(), (calosc, nazwa, u1, u2) => {
    const url = zalPoprawAdres(u1 || u2);
    if (!url) return calosc;
    // z protokołem zostaje tak, jak wpisano; bez niego dostaje https://
    const adres = /^[a-z][a-z0-9+.-]*:/i.test(u1 || u2) ? (u1 || u2) : url;
    return zostawLinki ? '[' + nazwa + '](' + adres + ')' : '🔗 ' + nazwa;
  });
  return t;
}

// ----- linki -----
// adres wpisany przez użytkownika: bez protokołu dopisuje https://, przepuszcza tylko http/https
function zalPoprawAdres(tekst) {
  let t = String(tekst || '').trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    // nawiasy kończyłyby znacznik [nazwa](adres)
    return u.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
  } catch (e) {
    return null;
  }
}

function zalKrotkiAdres(url) {
  return String(url || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

// nazwa linku w treści: jedna linia, bez [ ] (zamienione na ( )), do 200 znaków
function zalNazwaLinku(nazwa) {
  return String(nazwa || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim().slice(0, 200);
}

function zalNormalizuj(t) {
  return String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// klikalny link: w treści otwiera stronę w nowej karcie, w edytorze jest jednym nieedytowalnym elementem
function zalLinkElement(nazwa, url, wEdytorze) {
  const a = document.createElement('a');
  a.className = 'zalLink';
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dataset.url = url;
  a.dataset.nazwa = nazwa;
  a.title = wEdytorze ? url + ' (Ctrl+klik otwiera)' : url;
  a.append(Object.assign(document.createElement('span'), { className: 'zalLinkNazwa', textContent: nazwa }),
    Object.assign(document.createElement('span'), { className: 'zalLinkZnak', textContent: '↗' }));
  a.lastChild.setAttribute('aria-hidden', 'true');
  if (wEdytorze) a.contentEditable = 'false';
  return a;
}

// znaleziony w tekście link: element (albo null, gdy adres jest zły)
function zalLinkZDopasowania(nazwa, adres, wEdytorze) {
  const url = zalPoprawAdres(adres);
  const n = zalNazwaLinku(nazwa);
  return url && n ? zalLinkElement(n, url, wEdytorze) : null;
}

// wpisane w edytorze [nazwa](adres) albo [nazwa][adres] od razu zamienia się w link;
// zwraca true, gdy coś zamieniło (kursor staje za ostatnim nowym linkiem)
function zalZamienWpisaneLinki(ed) {
  const sel = window.getSelection();
  const kursor = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
  const wezly = [];
  const chodz = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  while (chodz.nextNode()) {
    const w = chodz.currentNode;
    if (!w.parentElement.closest('[contenteditable="false"]') && w.data.includes('[')) wezly.push(w);
  }
  let zmiana = false;
  wezly.forEach((wezel) => {
    const t = wezel.data;
    const frag = document.createDocumentFragment();
    let ost = 0;
    let ostatniLink = null;
    for (const m of t.matchAll(zalWzorLinku())) {
      const a = zalLinkZDopasowania(m[1], m[2] || m[3], true);
      if (!a) continue;
      if (m.index > ost) frag.append(t.slice(ost, m.index));
      frag.append(a);
      ostatniLink = a;
      ost = m.index + m[0].length;
    }
    if (!ostatniLink) return;
    const reszta = t.slice(ost);
    const za = document.createTextNode(reszta || ZAL_ZW);   // miejsce na kursor za linkiem
    frag.append(za);
    const bylKursor = kursor === wezel;
    wezel.replaceWith(frag);
    zmiana = true;
    if (bylKursor) {
      const r = document.createRange();
      r.setStart(za, reszta ? 0 : za.length);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      ed._zakres = r.cloneRange();
    }
  });
  return zmiana;
}

// tekst z nowymi liniami; w podglądzie gołe adresy http(s) też są klikalne
function zalDopiszTekst(kontener, s, linkuj) {
  s.split('\n').forEach((linia, i) => {
    if (i > 0) kontener.append(document.createElement('br'));
    if (!linia) return;
    if (!linkuj) { kontener.append(document.createTextNode(linia)); return; }
    let ost = 0;
    for (const m of linia.matchAll(zalWzorAdresu())) {
      const url = m[0].replace(/[.,;:!?'"]+$/, '');
      if (!zalPoprawAdres(url)) continue;
      if (m.index > ost) kontener.append(linia.slice(ost, m.index));
      const a = zalLinkElement(url, url, false);
      a.classList.add('zalGoly');
      kontener.append(a);
      ost = m.index + url.length;
    }
    if (ost < linia.length) kontener.append(linia.slice(ost));
  });
}

// ----- dane i adresy -----
// pobiera wiersze (i podpisane adresy) brakujących załączników; błędy tylko w konsoli
async function zalPobierzDane(ids, bezAdresow) {
  const brak = ids.map((x) => x.toLowerCase()).filter((id) => !(id in zalDane));
  for (let i = 0; i < brak.length; i += 100) {
    const czesc = brak.slice(i, i + 100);
    const { data, error } = await db.from('zalaczniki').select('id, user_id, rodzaj, obiekt_id, nazwa, typ, rozmiar, sciezka').in('id', czesc);
    if (error) { console.warn('Załączniki: ' + error.message + ' (czy uruchomiono sql/dodatki/zalaczniki.sql?)'); return; }
    czesc.forEach((id) => { zalDane[id] = null; });
    data.forEach((w) => { zalDane[String(w.id).toLowerCase()] = w; });
  }
  if (bezAdresow) return;
  const teraz = Date.now();
  const doPodpisu = ids.map((x) => x.toLowerCase())
    .filter((id) => zalDane[id] && !(zalUrle[id] && zalUrle[id].do > teraz + 60000));
  if (!doPodpisu.length) return;
  const sciezki = doPodpisu.map((id) => zalDane[id].sciezka);
  const { data, error } = await db.storage.from(ZAL_KUBELEK).createSignedUrls(sciezki, ZAL_URL_SEKUNDY);
  if (error) { console.warn('Załączniki (adresy): ' + error.message); return; }
  (data || []).forEach((d, i) => {
    if (d && d.signedUrl) zalUrle[doPodpisu[i]] = { url: d.signedUrl, do: teraz + ZAL_URL_SEKUNDY * 1000 };
  });
}

function zalAdres(id) {
  const u = zalUrle[id];
  return u && u.do > Date.now() ? u.url : null;
}

// ----- wygląd załącznika (w treści i w edytorze) -----
// zdjęcie: <span class="zalObraz" data-zal data-szer><img></span>, plik: <a class="zalPlik" data-zal>
function zalElement(id, szer, wEdytorze) {
  id = id.toLowerCase();
  let e;
  if (szer) {
    e = document.createElement('span');
    e.className = 'zalObraz';
    e.dataset.szer = String(szer);
    e.style.width = szer + 'px';
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    e.append(img);
    if (wEdytorze) {
      ['lewy', 'prawy'].forEach((strona) => {
        const u = document.createElement('span');
        u.className = 'zalUchwyt zalUchwyt-' + strona;
        u.dataset.strona = strona;
        u.title = 'Przeciągnij, żeby zmienić rozmiar (dwuklik: oryginalny rozmiar)';
        e.append(u);
      });
    } else {
      e.tabIndex = 0;
      e.setAttribute('role', 'button');
    }
  } else {
    e = document.createElement(wEdytorze ? 'span' : 'a');
    e.className = 'zalPlik';
    if (!wEdytorze) { e.target = '_blank'; e.rel = 'noopener noreferrer'; }
    e.append(Object.assign(document.createElement('span'), { className: 'zalPlikIkona' }),
      Object.assign(document.createElement('span'), { className: 'zalPlikNazwa' }),
      Object.assign(document.createElement('span'), { className: 'zalPlikRozmiar' }));
  }
  e.dataset.zal = id;
  if (wEdytorze) e.contentEditable = 'false';
  zalUzupelnij(e);
  return e;
}

// wpisuje nazwę, ikonę i adres, gdy dane są już w pamięci
function zalUzupelnij(e) {
  const id = e.dataset.zal;
  const w = zalDane[id];
  const url = zalAdres(id);
  e.classList.toggle('zalBrak', w === null);
  if (e.classList.contains('zalObraz')) {
    const img = e.querySelector('img');
    img.alt = w ? w.nazwa : (w === null ? 'Zdjęcie usunięte albo bez dostępu' : 'Wczytywanie zdjęcia…');
    e.title = w ? w.nazwa + ' · ' + zalRozmiar(w.rozmiar) : img.alt;
    if (url && img.getAttribute('src') !== url) img.src = url;
    return;
  }
  e.querySelector('.zalPlikIkona').textContent = w ? zalIkona(w) : '📎';
  e.querySelector('.zalPlikNazwa').textContent = w ? w.nazwa : (w === null ? 'załącznik usunięty' : 'wczytywanie…');
  e.querySelector('.zalPlikRozmiar').textContent = w ? zalRozmiar(w.rozmiar) : '';
  e.title = w ? 'Otwórz ' + w.nazwa : '';
  if (e.tagName === 'A') {
    if (url) e.href = url; else e.removeAttribute('href');
  }
}

// ----- wyświetlanie treści -----
// zamiast tekstZLiniami: tekst z nowymi liniami, pliki jako odnośniki, zdjęcia od razu widoczne
function zalRenderuj(kontener, tekst) {
  kontener.innerHTML = '';
  kontener.classList.add('zalTresc');
  const t = String(tekst || '');
  let ostatni = 0;
  for (const m of t.matchAll(zalWzorTresci())) {
    zalDopiszTekst(kontener, t.slice(ostatni, m.index), true);
    if (m[1]) kontener.append(zalElement(m[1], m[2] ? Number(m[2]) : 0, false));
    else {
      const a = zalLinkZDopasowania(m[3], m[4] || m[5], false);
      if (a) kontener.append(a); else zalDopiszTekst(kontener, m[0], true);
    }
    ostatni = m.index + m[0].length;
  }
  zalDopiszTekst(kontener, t.slice(ostatni), true);
  const ids = zalIdy(t);
  if (ids.length) {
    zalPobierzDane(ids).then(() => kontener.querySelectorAll('[data-zal]').forEach(zalUzupelnij));
  }
}

// klik w zdjęcie w treści: podgląd na całym ekranie; klik w plik z wygasłym adresem: nowy adres
document.addEventListener('click', async (e) => {
  const obraz = e.target.closest('.zalTresc .zalObraz');
  if (obraz) { zalPokazPodglad(obraz.dataset.zal); return; }
  const plik = e.target.closest('.zalTresc a.zalPlik');
  if (plik && !zalAdres(plik.dataset.zal)) {
    e.preventDefault();
    const id = plik.dataset.zal;
    if (zalUrle[id]) delete zalUrle[id];
    await zalPobierzDane([id]);
    zalUzupelnij(plik);
    if (zalAdres(id)) window.open(zalAdres(id), '_blank', 'noopener');
  }
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.zalTresc .zalObraz')) {
    e.preventDefault();
    zalPokazPodglad(e.target.dataset.zal);
  }
});

// ----- podgląd zdjęcia na całym ekranie -----
function zalOknoPodgladu() {
  let okno = el('zalPodglad');
  if (okno) return okno;
  okno = document.createElement('dialog');
  okno.id = 'zalPodglad';
  okno.setAttribute('aria-label', 'Podgląd zdjęcia');
  okno.innerHTML = `
    <div class="zalPodgladGora">
      <span id="zalPodgladNazwa"></span>
      <a id="zalPodgladOtworz" class="btn" target="_blank" rel="noopener noreferrer">Otwórz oryginał ↗</a>
      <button id="zalPodgladZamknij" class="btn" type="button" aria-label="Zamknij">✕</button>
    </div>
    <img id="zalPodgladObraz" alt="">`;
  (el('aplikacja') || document.body).append(okno);
  el('zalPodgladZamknij').onclick = () => okno.close();
  okno.addEventListener('click', (e) => { if (e.target === okno || e.target.id === 'zalPodgladObraz') okno.close(); });
  return okno;
}

async function zalPokazPodglad(id) {
  await zalPobierzDane([id]);
  const w = zalDane[id];
  const url = zalAdres(id);
  if (!w || !url) return;
  const okno = zalOknoPodgladu();
  el('zalPodgladNazwa').textContent = w.nazwa + ' · ' + zalRozmiar(w.rozmiar);
  el('zalPodgladObraz').src = url;
  el('zalPodgladObraz').alt = w.nazwa;
  el('zalPodgladOtworz').href = url;
  if (!okno.open) okno.showModal();
  el('zalPodgladZamknij').focus();
}

// ----- edytor -----
// zamienia treść edytora na tekst ze znacznikami
function zalSerializuj(ed) {
  let s = '';
  const chodz = (wezel) => {
    wezel.childNodes.forEach((c) => {
      if (c.nodeType === 3) { s += c.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' '); return; }
      if (c.nodeType !== 1) return;
      if (c.dataset.zal) {
        if (c.classList.contains('zalWysylanie')) return;
        s += '[[zal:' + c.dataset.zal + (c.dataset.szer ? '|' + c.dataset.szer : '') + ']]';
        return;
      }
      if (c.classList.contains('zalLink') && c.dataset.url) {
        s += '[' + zalNazwaLinku(c.dataset.nazwa || c.textContent) + '](' + c.dataset.url + ')';
        return;
      }
      if (c.tagName === 'BR') { s += '\n'; return; }
      const blok = /^(DIV|P|LI|H[1-6]|PRE|BLOCKQUOTE)$/.test(c.tagName);
      if (blok && s && !s.endsWith('\n')) s += '\n';
      chodz(c);
      if (blok && !s.endsWith('\n')) s += '\n';
    });
  };
  chodz(ed);
  // <br> na samym końcu przeglądarka dokłada tylko dla kursora (nasze nowe linie kończą się znakiem \u200b)
  return ed.lastChild && ed.lastChild.nodeName === 'BR' ? s.replace(/\n$/, '') : s;
}

function zalWczytajDoEdytora(ed, tekst) {
  ed.innerHTML = '';
  const t = String(tekst || '');
  let ostatni = 0;
  for (const m of t.matchAll(zalWzorTresci())) {
    zalDopiszTekst(ed, t.slice(ostatni, m.index), false);
    if (m[1]) ed.append(zalElement(m[1], m[2] ? Number(m[2]) : 0, true));
    else {
      const a = zalLinkZDopasowania(m[3], m[4] || m[5], true);
      if (a) ed.append(a); else zalDopiszTekst(ed, m[0], false);
    }
    ostatni = m.index + m[0].length;
  }
  zalDopiszTekst(ed, t.slice(ostatni), false);
  // pusta ostatnia linia potrzebuje znaku, żeby była widoczna (i żeby dało się w niej pisać)
  if (t.endsWith('\n')) ed.append(document.createTextNode('\u200b'));
  ed.classList.toggle('zalPusty', !t);
  // stary zapamiętany kursor wskazywałby początek; nowe pliki mają trafić na koniec treści
  ed._zakres = null;
  ed._zakresPliku = null;
  const sel = window.getSelection();
  if (sel && sel.rangeCount && ed.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    const r = document.createRange();
    r.selectNodeContents(ed);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  const ids = zalIdy(t);
  if (ids.length) zalPobierzDane(ids).then(() => ed.querySelectorAll('[data-zal]').forEach(zalUzupelnij));
}

// zakres kursora w edytorze (zapamiętany przy każdej zmianie zaznaczenia)
function zalZakres(ed) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount && ed.contains(sel.getRangeAt(0).commonAncestorContainer)) return sel.getRangeAt(0);
  if (ed._zakres && ed.contains(ed._zakres.commonAncestorContainer)) return ed._zakres;
  const r = document.createRange();
  r.selectNodeContents(ed);
  r.collapse(false);
  return r;
}

function zalUstawKursorZa(wezel) {
  const r = document.createRange();
  r.setStartAfter(wezel);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  return r;
}

// wstawia węzły w miejscu kursora (albo podanego zakresu) i ustawia kursor za nimi
function zalWstaw(ed, wezly, zakres) {
  const r = zakres || zalZakres(ed);
  r.deleteContents();
  const frag = document.createDocumentFragment();
  wezly.forEach((w) => frag.append(w));
  const ostatni = wezly[wezly.length - 1];
  r.insertNode(frag);
  ed._zakres = zalUstawKursorZa(ostatni);
  zalPoZmianie(ed);
}

function zalWstawTekst(ed, tekst) {
  const wezly = [];
  tekst.replace(/\r\n?/g, '\n').split('\n').forEach((linia, i) => {
    if (i > 0) wezly.push(document.createElement('br'));
    if (linia) wezly.push(document.createTextNode(linia));
  });
  if (!wezly.length) return;
  // <br> na samym końcu potrzebuje drugiego, żeby kursor przeszedł do nowej linii
  if (wezly[wezly.length - 1].tagName === 'BR') wezly.push(document.createTextNode('\u200b'));
  zalWstaw(ed, wezly);
  if (zalZamienWpisaneLinki(ed)) zalPoZmianie(ed);   // wklejone [nazwa](adres) od razu jako link
}

function zalPoZmianie(ed) {
  ed.classList.toggle('zalPusty', zalSerializuj(ed) === '' && !ed.querySelector('.zalWysylanie'));
  ed._pole.dispatchEvent(new Event('input', { bubbles: true }));
}

// wysyła pliki i wstawia je w miejscu kursora
function zalDodajPliki(ed, pliki, zakres) {
  [...pliki].forEach((plik, i) => zalWyslij(ed, plik, i === 0 ? zakres : null));
}

async function zalWyslij(ed, plik, zakres) {
  if (plik.size > ZAL_MAX_MB * 1024 * 1024) {
    alert(`Plik „${plik.name}” ma ${zalRozmiar(plik.size)}. Limit to ${ZAL_MAX_MB} MB.`);
    return;
  }
  const id = zalNowyId();
  const obraz = zalCzyObraz(plik.type);
  const znak = document.createElement('span');
  znak.className = 'zalWysylanie';
  znak.contentEditable = 'false';
  znak.dataset.zal = id;
  znak.textContent = '⏳ ' + plik.name;
  znak.title = 'Wysyłanie…';
  zalWstaw(ed, [znak, document.createTextNode('\u200b')], zakres);   // niewidoczny znak: miejsce na kursor za plikiem

  const praca = (async () => {
    const sciezka = `${mojeId}/${id}/${zalNazwaPliku(plik.name)}`;
    const typ = plik.type || 'application/octet-stream';
    const { error: e1 } = await db.storage.from(ZAL_KUBELEK).upload(sciezka, plik, { contentType: typ, upsert: false });
    if (e1) throw new Error(e1.message + (/bucket/i.test(e1.message) ? ' (uruchom sql/dodatki/zalaczniki.sql w Supabase)' : ''));
    const wiersz = { id, nazwa: (plik.name || 'plik').slice(0, 200), typ: plik.type || '', rozmiar: plik.size, sciezka };
    const { error: e2 } = await db.from('zalaczniki').insert(wiersz);
    if (e2) {
      await db.storage.from(ZAL_KUBELEK).remove([sciezka]);
      throw new Error(e2.message);
    }
    zalDane[id] = Object.assign({ user_id: mojeId, rodzaj: null, obiekt_id: null }, wiersz);
    zalUrle[id] = { url: URL.createObjectURL(plik), do: Infinity };   // podgląd bez pobierania z powrotem
    let szer = 0;
    if (obraz) szer = await zalSzerokoscPoczatkowa(ed, zalUrle[id].url);
    const gotowy = zalElement(id, szer, true);
    if (znak.isConnected) {
      znak.replaceWith(gotowy);
      zalPoZmianie(ed);
    }
  })();
  zalTrwajace.add(praca);
  try {
    await praca;
  } catch (e) {
    if (znak.isConnected) { znak.remove(); zalPoZmianie(ed); }
    alert(`Nie udało się wysłać „${plik.name}”: ${e.message || e}`);
  } finally {
    zalTrwajace.delete(praca);
  }
}

// nowe zdjęcie: naturalna szerokość, ale nie szersze niż edytor i ZAL_SZER_DOMYSLNA
function zalSzerokoscPoczatkowa(ed, url) {
  return new Promise((ok) => {
    const img = new Image();
    const koniec = () => {
      const max = Math.max(ZAL_SZER_MIN, Math.min(ZAL_SZER_DOMYSLNA, (ed.clientWidth || ZAL_SZER_DOMYSLNA) - 24));
      ok(Math.max(ZAL_SZER_MIN, Math.round(Math.min(img.naturalWidth || max, max))));
    };
    img.onload = koniec;
    img.onerror = koniec;
    img.src = url;
    setTimeout(koniec, 3000);
  });
}

// czeka, aż skończą się wysyłki (wywoływane przed zapisem treści)
async function zalGotowe() {
  while (zalTrwajace.size) await Promise.allSettled([...zalTrwajace]);
}

// zmiana rozmiaru zdjęcia uchwytami (jak w Jirze: oba boki, proporcje zachowane)
function zalStartSkalowania(e, ed) {
  const uchwyt = e.target.closest('.zalUchwyt');
  if (!uchwyt) return;
  e.preventDefault();
  const obraz = uchwyt.closest('.zalObraz');
  const start = obraz.getBoundingClientRect().width;
  const x0 = e.clientX;
  const znak = uchwyt.dataset.strona === 'lewy' ? -1 : 1;
  const max = Math.max(ZAL_SZER_MIN, ed.clientWidth - 16);
  obraz.classList.add('zalSkalowany');
  const ruch = (ev) => {
    const szer = Math.round(Math.min(max, Math.max(ZAL_SZER_MIN, start + znak * (ev.clientX - x0))));
    obraz.style.width = szer + 'px';
    obraz.dataset.szer = String(szer);
    obraz.dataset.rozmiar = szer + ' px';
  };
  const koniec = () => {
    document.removeEventListener('pointermove', ruch);
    document.removeEventListener('pointerup', koniec);
    obraz.classList.remove('zalSkalowany');
    delete obraz.dataset.rozmiar;
    zalPoZmianie(ed);
  };
  document.addEventListener('pointermove', ruch);
  document.addEventListener('pointerup', koniec);
}

// zamienia <textarea data-zalaczniki> w edytor z załącznikami
function zalEdytor(pole) {
  if (pole._edytor) return pole._edytor;
  const opis = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  const tylkoLinki = pole.dataset.zalaczniki === 'linki';   // tylko linki, bez plików
  const box = document.createElement('div');
  box.className = 'zalPole';
  const ed = document.createElement('div');
  ed.className = 'zalEdytor';
  ed.contentEditable = 'true';
  ed.spellcheck = true;
  ed.setAttribute('role', 'textbox');
  ed.setAttribute('aria-multiline', 'true');
  ed.setAttribute('aria-label', pole.getAttribute('aria-label') || pole.placeholder || 'Treść');
  ed.dataset.placeholder = pole.placeholder || '';
  ed.id = pole.id + 'Edytor';
  ed._pole = pole;

  const pasek = document.createElement('div');
  pasek.className = 'zalPasekEdytora';
  const wybor = document.createElement('input');
  wybor.type = 'file';
  wybor.multiple = true;
  wybor.hidden = true;
  wybor.className = 'zalWyborPliku';
  const dodaj = document.createElement('button');
  dodaj.type = 'button';
  dodaj.className = 'btn zalDodajBtn';
  dodaj.textContent = '📎 Dodaj plik';
  dodaj.title = 'Dodaj plik lub zdjęcie w miejscu kursora';
  const podpowiedz = document.createElement('span');
  podpowiedz.className = 'zalPodpowiedz';
  podpowiedz.textContent = tylkoLinki ? 'albo wpisz [nazwa][adres]' : 'albo przeciągnij plik / wklej zdjęcie (Ctrl+V) · link: [nazwa][adres]';
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'btn zalLinkBtn';
  link.textContent = '🔗 Link';
  link.title = 'Wstaw link (z moich Linków albo nowy) w miejscu kursora; zaznaczony tekst będzie jego nazwą';
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('mousedown', (e) => e.preventDefault());   // zaznaczenie zostaje w edytorze
  link.onclick = () => zalOtworzLinkOkno(ed);
  if (tylkoLinki) pasek.append(link, podpowiedz);   // data-zalaczniki="linki": bez plików (np. opis podzadania)
  else pasek.append(dodaj, link, wybor, podpowiedz);

  pole.before(box);
  box.append(ed, pasek, pole);
  pole.hidden = true;
  pole.tabIndex = -1;
  const poczatek = opis.get.call(pole);
  Object.defineProperty(pole, 'value', {
    configurable: true,
    get: () => zalSerializuj(ed),
    set: (v) => zalWczytajDoEdytora(ed, v)
  });
  pole.focus = () => ed.focus();
  zalWczytajDoEdytora(ed, poczatek);

  // przycisk 📎: wstawia w ostatnim miejscu kursora
  dodaj.addEventListener('mousedown', (e) => e.preventDefault());   // nie zabiera zaznaczenia z edytora
  dodaj.onclick = () => { ed._zakresPliku = zalZakres(ed).cloneRange(); wybor.click(); };
  wybor.onchange = () => {
    if (wybor.files.length) zalDodajPliki(ed, wybor.files, ed._zakresPliku);
    wybor.value = '';
  };

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel.rangeCount && ed.contains(sel.getRangeAt(0).commonAncestorContainer)) ed._zakres = sel.getRangeAt(0).cloneRange();
  });

  ed.addEventListener('input', () => { zalZamienWpisaneLinki(ed); zalPoZmianie(ed); });
  ed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      // Ctrl+Enter dalej działa jak w zwykłym polu (np. dodaje zadanie)
      e.preventDefault();
      pole.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: e.ctrlKey, metaKey: e.metaKey, bubbles: true, cancelable: true }));
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); zalWstawTekst(ed, '\n'); return; }
    // bez pogrubień i kursywy: treść jest zwykłym tekstem
    if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) e.preventDefault();
  });
  ed.addEventListener('paste', (e) => {
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    if (dt.files && dt.files.length && !tylkoLinki) zalDodajPliki(ed, dt.files);
    else zalWstawTekst(ed, dt.getData('text/plain') || '');
  });
  ed.addEventListener('dragover', (e) => {
    if (!tylkoLinki && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); box.classList.add('zalNadPolem'); }
  });
  ed.addEventListener('dragleave', () => box.classList.remove('zalNadPolem'));
  ed.addEventListener('drop', (e) => {
    box.classList.remove('zalNadPolem');
    if (tylkoLinki) { e.preventDefault(); return; }
    if (!e.dataTransfer || !e.dataTransfer.files.length) { e.preventDefault(); return; }   // bez przeciągania HTML
    e.preventDefault();
    let zakres = null;
    if (document.caretRangeFromPoint) zakres = document.caretRangeFromPoint(e.clientX, e.clientY);
    else if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(e.clientX, e.clientY);
      if (p) { zakres = document.createRange(); zakres.setStart(p.offsetNode, p.offset); zakres.collapse(true); }
    }
    if (zakres && !ed.contains(zakres.startContainer)) zakres = null;
    zalDodajPliki(ed, e.dataTransfer.files, zakres);
  });
  // link w edytorze: zwykły klik nie wychodzi ze strony, Ctrl+klik otwiera
  ed.addEventListener('click', (e) => {
    const a = e.target.closest('a.zalLink');
    if (!a) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) window.open(a.href, '_blank', 'noopener');
  });
  ed.addEventListener('pointerdown', (e) => zalStartSkalowania(e, ed));
  ed.addEventListener('dblclick', async (e) => {
    const obraz = e.target.closest('.zalObraz');
    if (!obraz) return;
    // dwuklik: oryginalna szerokość (nie szersza niż edytor)
    const img = obraz.querySelector('img');
    const szer = Math.round(Math.max(ZAL_SZER_MIN, Math.min(img.naturalWidth || ZAL_SZER_DOMYSLNA, ed.clientWidth - 16)));
    obraz.style.width = szer + 'px';
    obraz.dataset.szer = String(szer);
    zalPoZmianie(ed);
  });
  pole._edytor = ed;
  return ed;
}

// ----- przypisanie i sprzątanie -----
// po zapisaniu treści: świeżo wysłane pliki należą od teraz do zadania / notatki
async function zalPrzypisz(tekst, rodzaj, obiektId) {
  const ids = zalIdy(tekst).filter((id) => !zalDane[id] || (zalDane[id].user_id === mojeId && !zalDane[id].obiekt_id));
  if (!ids.length) return;
  const { error } = await db.from('zalaczniki').update({ rodzaj, obiekt_id: String(obiektId) })
    .in('id', ids).eq('user_id', mojeId).is('obiekt_id', null);
  if (error) { console.warn('Załączniki (przypisanie): ' + error.message); return; }
  ids.forEach((id) => { if (zalDane[id]) Object.assign(zalDane[id], { rodzaj, obiekt_id: String(obiektId) }); });
}

// usuwa pliki i wiersze (najpierw plik, bo uprawnienie Storage sprawdza wiersz)
async function zalUsun(ids) {
  if (!ids.length) return;
  const { data, error } = await db.from('zalaczniki').select('id, sciezka').in('id', ids);
  if (error || !data || !data.length) return;
  const { error: e1 } = await db.storage.from(ZAL_KUBELEK).remove(data.map((w) => w.sciezka));
  if (e1) { console.warn('Załączniki (usuwanie plików): ' + e1.message); return; }
  const { error: e2 } = await db.from('zalaczniki').delete().in('id', data.map((w) => w.id));
  if (e2) console.warn('Załączniki (usuwanie): ' + e2.message);
  data.forEach((w) => { zalDane[String(w.id).toLowerCase()] = null; delete zalUrle[String(w.id).toLowerCase()]; });
}

// po edycji: załączniki, które zniknęły z treści
async function zalUsunZbedne(stary, nowy) {
  const zostaja = new Set(zalIdy(nowy));
  await zalUsun(zalIdy(stary).filter((id) => !zostaja.has(id)));
}

// przed usunięciem zadania / notatki: wszystkie jej załączniki
async function zalUsunObiektu(rodzaj, obiektId) {
  const { data, error } = await db.from('zalaczniki').select('id').eq('rodzaj', rodzaj).eq('obiekt_id', String(obiektId));
  if (error || !data) return;
  await zalUsun(data.map((w) => w.id));
}

// pliki wysłane, ale nigdy niezapisane w treści (np. porzucony formularz), starsze niż 1 dzień
async function zalSprzatnij() {
  if (zalSprzatniete || !mojeId) return;
  zalSprzatniete = true;
  const wczoraj = new Date(Date.now() - 86400000).toISOString();
  const { data, error } = await db.from('zalaczniki').select('id').eq('user_id', mojeId).is('obiekt_id', null).lt('created_at', wczoraj);
  if (error || !data || !data.length) return;
  await zalUsun(data.map((w) => w.id));
}

// ----- okienko „Wstaw link” (#zalLinkOkno w app.html) -----
let zalLinkEd = null;        // edytor, do którego trafi link
let zalLinkZakres = null;    // miejsce kursora (albo zaznaczenie) w chwili kliknięcia 🔗
let zalLinkZaznaczenie = ''; // zaznaczony tekst: nazwa wstawianego linku
let zalLinkiDane = [];       // moje linki z tabeli linki
let zalLinkWidoczne = [];    // po filtrze wyszukiwarki
let zalLinkWybrany = 0;      // podświetlona pozycja (strzałki + Enter)

async function zalOtworzLinkOkno(ed) {
  const okno = el('zalLinkOkno');
  if (!okno) return;
  zalLinkEd = ed;
  zalLinkZakres = zalZakres(ed).cloneRange();
  zalLinkZaznaczenie = zalNazwaLinku(zalLinkZakres.toString());
  el('zalLinkSzukaj').value = '';
  el('zalLinkUrl').value = '';
  el('zalLinkNazwa').value = zalLinkZaznaczenie;
  el('zalLinkZapisz').checked = true;
  el('zalLinkWstaw').disabled = false;
  zalLinkBlad('');
  zalLinkWybrany = 0;
  zalLinkiDane = [];
  el('zalLinkLista').innerHTML = '';
  el('zalLinkInfo').textContent = 'Wczytywanie…';
  if (!okno.open) okno.showModal();
  zalLinkZakladka('moje');
  const { data, error } = await db.from('linki').select('id, nazwa, url, ikona, kategorie')
    .eq('user_id', mojeId).order('created_at', { ascending: false });
  if (!okno.open || zalLinkEd !== ed) return;
  if (error) {
    el('zalLinkInfo').textContent = 'Nie udało się wczytać linków (' + error.message + '). Dodaj link w zakładce Nowy link.';
    zalLinkZakladka('nowy');
    return;
  }
  zalLinkiDane = (data || []).filter((l) => zalPoprawAdres(l.url));
  zalLinkRysuj();
  if (!zalLinkiDane.length) zalLinkZakladka('nowy');
}

function zalLinkZakladka(ktora) {
  const moje = ktora === 'moje';
  el('zalLinkZakMoje').setAttribute('aria-selected', String(moje));
  el('zalLinkZakNowy').setAttribute('aria-selected', String(!moje));
  el('zalLinkZakMoje').tabIndex = moje ? 0 : -1;
  el('zalLinkZakNowy').tabIndex = moje ? -1 : 0;
  el('zalLinkMoje').hidden = !moje;
  el('zalLinkNowy').hidden = moje;
  (moje ? el('zalLinkSzukaj') : el('zalLinkUrl')).focus();
}

function zalLinkBlad(tekst) {
  el('zalLinkBlad').textContent = tekst;
  el('zalLinkBlad').hidden = !tekst;
}

function zalLinkPodpis(l) {
  return (l.nazwa || '').trim() || zalKrotkiAdres(l.url);
}

function zalLinkRysuj() {
  const slowa = zalNormalizuj(el('zalLinkSzukaj').value).replace(/#/g, ' ').split(/\s+/).filter(Boolean);
  zalLinkWidoczne = zalLinkiDane.filter((l) => {
    const tekst = zalNormalizuj([l.nazwa, l.url, (l.kategorie || []).join(' ')].join(' '));
    return slowa.every((s) => tekst.includes(s));
  });
  zalLinkWybrany = Math.min(zalLinkWybrany, Math.max(0, zalLinkWidoczne.length - 1));
  const lista = el('zalLinkLista');
  lista.innerHTML = '';
  zalLinkWidoczne.forEach((l, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn zalLinkPozycja';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(i === zalLinkWybrany));
    b.tabIndex = -1;
    b.title = l.url;
    if (l.ikona && /^data:image\//.test(l.ikona)) {
      const img = document.createElement('img');
      img.className = 'zalLinkIkona';
      img.src = l.ikona;
      img.alt = '';
      b.append(img);
    } else {
      b.append(Object.assign(document.createElement('span'), { className: 'zalLinkLitera', textContent: zalLinkPodpis(l).charAt(0).toUpperCase() }));
    }
    const teksty = document.createElement('span');
    teksty.className = 'zalLinkPozTeksty';
    teksty.append(Object.assign(document.createElement('span'), { className: 'zalLinkPozNazwa', textContent: zalLinkPodpis(l) }),
      Object.assign(document.createElement('span'), { className: 'zalLinkPozAdres', textContent: zalKrotkiAdres(l.url) }));
    b.append(teksty);
    b.onclick = () => zalLinkWstawElement(zalLinkZaznaczenie || zalLinkPodpis(l), l.url);
    li.append(b);
    lista.append(li);
  });
  const info = el('zalLinkInfo');
  if (!zalLinkiDane.length) info.textContent = 'Nie masz jeszcze zapisanych linków. Dodaj nowy w zakładce Nowy link.';
  else if (!zalLinkWidoczne.length) info.textContent = 'Brak wyników. Nowy link dodasz w zakładce Nowy link.';
  else if (slowa.length) info.textContent = 'Znaleziono: ' + zalLinkWidoczne.length;
  else info.textContent = 'Kliknij link albo wybierz strzałkami i Enter.' + (zalLinkZaznaczenie ? ' Nazwa w treści: „' + zalLinkZaznaczenie + '”.' : '');
}

function zalLinkPrzesun(o) {
  if (!zalLinkWidoczne.length) return;
  zalLinkWybrany = (zalLinkWybrany + o + zalLinkWidoczne.length) % zalLinkWidoczne.length;
  el('zalLinkLista').querySelectorAll('.zalLinkPozycja').forEach((b, i) => b.setAttribute('aria-selected', String(i === zalLinkWybrany)));
  const b = el('zalLinkLista').querySelectorAll('.zalLinkPozycja')[zalLinkWybrany];
  if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
}

// wstawia link w zapamiętanym miejscu edytora (zaznaczony tekst zostaje zastąpiony)
function zalLinkWstawElement(nazwa, url) {
  const adres = zalPoprawAdres(url);
  const ed = zalLinkEd;
  if (!adres || !ed) return;
  el('zalLinkOkno').close();
  const a = zalLinkElement(zalNazwaLinku(nazwa) || zalKrotkiAdres(adres), adres, true);
  ed.focus();
  const zakres = zalLinkZakres && ed.contains(zalLinkZakres.commonAncestorContainer) ? zalLinkZakres : null;
  zalWstaw(ed, [a, document.createTextNode(ZAL_ZW)], zakres);
}

// zakładka Nowy link: wstawia i (gdy zaznaczone) zapisuje w moich Linkach
async function zalLinkWstawNowy() {
  const url = zalPoprawAdres(el('zalLinkUrl').value);
  if (!url) {
    zalLinkBlad('Podaj poprawny adres strony, np. github.com albo https://example.com/strona');
    el('zalLinkUrl').focus();
    return;
  }
  const nazwa = zalNazwaLinku(el('zalLinkNazwa').value);
  if (el('zalLinkZapisz').checked && !zalLinkiDane.some((l) => zalPoprawAdres(l.url) === url)) {
    el('zalLinkWstaw').disabled = true;
    const { error } = await db.from('linki').insert({ url, nazwa: nazwa || null });
    el('zalLinkWstaw').disabled = false;
    if (error) {
      zalLinkBlad('Nie udało się zapisać w Linkach: ' + error.message + '. Odznacz „Zapisz też w moich Linkach”, żeby wstawić link tylko tutaj.');
      return;
    }
    if (typeof wczytajLinki === 'function') wczytajLinki();
  }
  zalLinkWstawElement(nazwa || zalKrotkiAdres(url), url);
}

(function zalPodepnijLinkOkno() {
  const okno = el('zalLinkOkno');
  if (!okno) return;
  el('zalLinkZamknij').onclick = () => okno.close();
  el('zalLinkAnuluj').onclick = () => okno.close();
  okno.addEventListener('click', (e) => { if (e.target === okno) okno.close(); });
  okno.addEventListener('close', () => { if (zalLinkEd && document.activeElement === document.body) zalLinkEd.focus(); });
  el('zalLinkZakMoje').onclick = () => zalLinkZakladka('moje');
  el('zalLinkZakNowy').onclick = () => zalLinkZakladka('nowy');
  el('zalLinkZakladki').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      zalLinkZakladka(el('zalLinkZakMoje').getAttribute('aria-selected') === 'true' ? 'nowy' : 'moje');
    }
  });
  el('zalLinkSzukaj').addEventListener('input', () => { zalLinkWybrany = 0; zalLinkRysuj(); });
  el('zalLinkSzukaj').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); zalLinkPrzesun(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); zalLinkPrzesun(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const l = zalLinkWidoczne[zalLinkWybrany];
      if (l) zalLinkWstawElement(zalLinkZaznaczenie || zalLinkPodpis(l), l.url);
    }
  });
  el('zalLinkWstaw').onclick = zalLinkWstawNowy;
  ['zalLinkUrl', 'zalLinkNazwa'].forEach((id) => el(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); zalLinkWstawNowy(); }
  }));
  el('zalLinkUrl').addEventListener('input', () => zalLinkBlad(''));
})();

// pola z atrybutem data-zalaczniki dostają edytor od razu
document.querySelectorAll('textarea[data-zalaczniki]').forEach(zalEdytor);
