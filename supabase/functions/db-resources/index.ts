// Zenith: Edge Function "db-resources" dla zakładki Resources (zasoby.js).
// Zwraca { "cpu": procent, "ram": procent } dla serwera bazy danych.
//
// Dane pochodzą z Metrics API Supabase (format Prometheus):
//   https://<projekt>.supabase.co/customer/v1/privileged/metrics
// Dostęp do niego wymaga klucza service_role. Funkcja bierze go ze zmiennej
// środowiskowej SUPABASE_SERVICE_ROLE_KEY, którą Supabase ustawia sam.
// Klucz NIGDY nie trafia do przeglądarki ani do repozytorium.
//
// Wdrożenie: Supabase -> Edge Functions -> Deploy a new function -> Via Editor,
// nazwa "db-resources", wklej ten plik, Deploy.

const ADRES = Deno.env.get('SUPABASE_URL') ?? '';
const KLUCZ_SERWISU = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const KLUCZ_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function odpowiedz(dane: unknown, status = 200) {
  return new Response(JSON.stringify(dane), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

// Czy wywołuje zalogowany administrator aplikacji (token sesji z przeglądarki + funkcja SQL czy_admin()
// z uzytkownicy.sql; zakładka Resources jest tylko dla admina)
async function czyZalogowany(req: Request) {
  const naglowek = req.headers.get('Authorization') ?? '';
  if (!naglowek.startsWith('Bearer ')) return false;
  const r = await fetch(`${ADRES}/rest/v1/rpc/czy_admin`, {
    method: 'POST',
    headers: { Authorization: naglowek, apikey: KLUCZ_ANON, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!r.ok) return false;
  return (await r.json()) === true;
}

// Pobiera metryki i zamienia tekst Prometheusa na listę { nazwa, etykiety, wartosc }
async function pobierzMetryki() {
  const r = await fetch(`${ADRES}/customer/v1/privileged/metrics`, {
    headers: { Authorization: 'Basic ' + btoa('service_role:' + KLUCZ_SERWISU) },
  });
  if (!r.ok) throw new Error('Metrics API: HTTP ' + r.status);
  const tekst = await r.text();
  const wynik: { nazwa: string; etykiety: string; wartosc: number }[] = [];
  for (const linia of tekst.split('\n')) {
    if (!linia || linia.startsWith('#')) continue;
    const m = linia.match(/^(\w+)(\{[^}]*\})?\s+(\S+)/);
    if (m) wynik.push({ nazwa: m[1], etykiety: m[2] ?? '', wartosc: Number(m[3]) });
  }
  return wynik;
}

function suma(metryki: Awaited<ReturnType<typeof pobierzMetryki>>, nazwa: string, warunek = '') {
  return metryki
    .filter((x) => x.nazwa === nazwa && x.etykiety.includes(warunek))
    .reduce((s, x) => s + x.wartosc, 0);
}

// CPU: liczniki czasu procesora rosną, więc potrzebne są dwa odczyty w odstępie
function czasyCpu(metryki: Awaited<ReturnType<typeof pobierzMetryki>>) {
  return {
    bezczynny: suma(metryki, 'node_cpu_seconds_total', 'mode="idle"'),
    razem: suma(metryki, 'node_cpu_seconds_total'),
  };
}

const zaokraglij = (x: number) => Math.round(Math.min(100, Math.max(0, x)) * 10) / 10;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    if (!(await czyZalogowany(req))) return odpowiedz({ error: 'tylko administrator' }, 403);

    const pierwszy = await pobierzMetryki();
    await new Promise((r) => setTimeout(r, 2000));
    const drugi = await pobierzMetryki();

    // RAM: zajęta = całkowita - dostępna
    const calkowita = suma(drugi, 'node_memory_MemTotal_bytes');
    const dostepna = suma(drugi, 'node_memory_MemAvailable_bytes');
    const ram = calkowita > 0 ? zaokraglij((1 - dostepna / calkowita) * 100) : null;

    // CPU: udział czasu nie-bezczynnego między odczytami
    const a = czasyCpu(pierwszy);
    const b = czasyCpu(drugi);
    const dRazem = b.razem - a.razem;
    let cpu: number | null = null;
    if (dRazem > 0) {
      cpu = zaokraglij((1 - (b.bezczynny - a.bezczynny) / dRazem) * 100);
    } else {
      // metryki odświeżają się rzadziej niż 2 s: przybliżenie średnim obciążeniem z 1 minuty
      const rdzenie = new Set(
        drugi.filter((x) => x.nazwa === 'node_cpu_seconds_total')
          .map((x) => x.etykiety.match(/cpu="(\d+)"/)?.[1]),
      ).size;
      const obciazenie = suma(drugi, 'node_load1');
      if (rdzenie > 0) cpu = zaokraglij((obciazenie / rdzenie) * 100);
    }

    return odpowiedz({ cpu, ram });
  } catch (e) {
    return odpowiedz({ error: String(e) }, 500);
  }
});
