// Profile selection is device state, not learner work. Keep it usable even
// when the persistent browser cache is full. A null override represents logout.
const overrides = new Map<string, string | null>();
const fallbackKey = (key: string) => `itssDevice.sessionFallback.${key}`;

export function clearDeviceSessions(): void {
  for (const key of ['itss.session', 'itss.lastprofile']) writeDeviceSession(key, null);
}

export function readDeviceSession(key: string): string | null {
  if (overrides.has(key)) return overrides.get(key)!;
  try {
    const fallback = sessionStorage.getItem(fallbackKey(key));
    if (fallback !== null) return JSON.parse(fallback) as string | null;
  } catch { /* Fall back to persistent state. */ }
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeDeviceSession(key: string, value: string | null): void {
  overrides.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    overrides.delete(key);
    try { sessionStorage.removeItem(fallbackKey(key)); } catch { /* optional */ }
  } catch {
    try { sessionStorage.setItem(fallbackKey(key), JSON.stringify(value)); }
    catch { /* The current tab can still use the in-memory selection. */ }
  }
}
