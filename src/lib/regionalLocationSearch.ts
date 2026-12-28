import { authenticatedApiFetch } from './authenticatedApiFetch';

export interface RegionalLocation { name: string; label: string; province: string; lat: number; lng: number }

export async function searchRegionalLocations(query: string): Promise<RegionalLocation[]> {
  const response = await authenticatedApiFetch('/api/regional-location-search', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Location search is unavailable. Please retry.');
  if (!Array.isArray(result.locations)) throw new Error('Location search returned an invalid result.');
  return result.locations;
}
