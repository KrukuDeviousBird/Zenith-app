async function wczytajNotatki() {
  // tylko moje: udostępnione mi notatki są w Użytkownicy → Udostępnione
  const { data, error } = await db.from('notes').select('*').eq('user_id', mojeId).order('created_at', { ascending: false });
  if (error) { alert('Błąd: ' + error.message); return; }

  const lista = el('listaNotatek');
  lista.innerHTML = '';
  data.forEach((n) => {
    const li = document.createElement('li');
    const tytul = document.createElement('b');
    tytul.textContent = n.title;

    // treść z nowymi liniami, plikami (nazwa.rozszerzenie, klik otwiera) i zdjęciami (zalaczniki.js)
    const tresc = document.createElement('div');
    tresc.className = 'notatka-tresc';
    zalRenderuj(tresc, n.content || '');

    li.append(tytul, ' ', przyciskUsunNotatke(n), tresc);
    lista.append(li);
  });
}

// Usuń: najpierw pliki z notatki (uprawnienie w Storage sprawdza notatkę), potem notatka
function przyciskUsunNotatke(n) {
  const b = document.createElement('button');
  b.textContent = 'Usuń';
  b.id = `usun-notes-${n.id}`;
  b.className = 'btn-usun';
  b.onclick = async () => {
    await zalUsunObiektu('notatka', n.id);
    const { error } = await db.from('notes').delete().eq('id', n.id);
    if (error) alert('Błąd: ' + error.message);
    wczytajNotatki();
  };
  return b;
}

async function dodajNotatke() {
  const tytul = el('notatkaTytul').value.trim();
  if (!tytul) return;
  await zalGotowe();   // pliki wrzucone w treść muszą się dosłać

  const tresc = el('notatkaTresc').value;
  const { data, error } = await db.from('notes').insert({ title: tytul, content: tresc }).select('id').single();
  if (error) { alert('Błąd: ' + error.message); return; }
  await zalPrzypisz(tresc, 'notatka', data.id);

  el('notatkaTytul').value = '';
  el('notatkaTresc').value = '';
  wczytajNotatki();
}
