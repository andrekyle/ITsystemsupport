export const config = { runtime: 'edge' };
declare const process: { env?: Record<string, string | undefined> };
const cache = new Map<string, { until: number; locations: unknown[] }>();
let lastSearch = 0;
const json = (value: unknown, status = 200) => Response.json(value, { status });

/** Explicit place searches only; never send learner/folder names automatically. */
export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const env = process.env ?? {};
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return json({ error: 'Cloud access is not configured.' }, 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer\s+\S+$/.test(authorization)) return json({ error: 'Sign in to find locations.' }, 401);
  try {
    const permission = await fetch(`${url}/rest/v1/rpc/can_manage_mpact_documents`, {
      method: 'POST', headers: { Authorization: authorization, apikey: anon, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(5000),
    });
    if (!permission.ok || await permission.json() !== true) return json({ error: 'Document management access is required.' }, 403);
    const raw = await request.text();
    if (raw.length > 2048) return json({ error: 'Location search is too long.' }, 400);
    const body = JSON.parse(raw);
    const query = typeof body.query === 'string' ? body.query.trim().replace(/\s+/g, ' ') : '';
    if (query.length < 2 || query.length > 200) return json({ error: 'Enter a location of 2–200 characters.' }, 400);
    const key = `za-first:${query.toLowerCase()}`;
    const saved = cache.get(key);
    if (saved && saved.until > Date.now()) return json({ locations: saved.locations });
    if (Date.now() - lastSearch < 1000) return json({ error: 'Please wait a moment before searching again.' }, 429);
    lastSearch = Date.now();
    // Photon API: https://github.com/komoot/photon/blob/master/docs/api-v1.md
    // Configurable for a hosted/self-managed provider; no client credentials.
    const endpoint = new URL(env.PHOTON_GEOCODING_URL || 'https://photon.komoot.io/api/');
    endpoint.searchParams.set('q', query); endpoint.searchParams.set('limit', '5'); endpoint.searchParams.set('lang', 'en');
    endpoint.searchParams.set('lat', '-29.5'); endpoint.searchParams.set('lon', '25.5');
    // A global proximity hint still ranks overseas namesakes first (Lansdowne,
    // for example). Search South Africa first, then broaden only if needed.
    endpoint.searchParams.set('countrycode', 'ZA');
    let response = await fetch(endpoint, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return json({ error: 'Map search is temporarily unavailable. Please retry.' }, 502);
    let result = await response.json();
    if (Array.isArray(result.features) && !result.features.length) {
      endpoint.searchParams.delete('countrycode');
      response = await fetch(endpoint, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) return json({ error: 'Map search is temporarily unavailable. Please retry.' }, 502);
      result = await response.json();
    }
    const locations = (Array.isArray(result.features) ? result.features : []).flatMap((feature: {
      geometry?: { type?: string; coordinates?: unknown[] }; properties?: Record<string, unknown>;
    }) => {
      const [lng, lat] = feature.geometry?.coordinates ?? [];
      const props = feature.properties ?? {};
      const name = [props.name, props.city, props.town, props.village].find(item => typeof item === 'string' && item.trim()) as string | undefined;
      if (feature.geometry?.type !== 'Point' || typeof lat !== 'number' || typeof lng !== 'number'
        || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !name) return [];
      const province = typeof props.state === 'string' ? props.state : typeof props.country === 'string' ? props.country : 'Other locations';
      const label = [...new Set([name, props.city, props.state, props.country].filter((item): item is string => typeof item === 'string' && !!item))].join(', ');
      return [{ name: name.trim(), label, province, lat, lng }];
    }).filter((place: { label: string }, index: number, all: { label: string }[]) => all.findIndex(other => other.label === place.label) === index).slice(0, 5);
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(key, { until: Date.now() + 86_400_000, locations });
    return json({ locations });
  } catch { return json({ error: 'Could not find the location. Check the name and try again.' }, 502); }
}
