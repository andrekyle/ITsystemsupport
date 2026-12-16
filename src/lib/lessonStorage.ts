type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type LessonSaveResult = "local" | "cloud" | "session" | "memory";

/** Keep navigation and quiz state usable even when browser storage is full.
 * Never delete other saved work to make space. */
export function createLessonStorage(local: () => Store, session: () => Store, namespace: string) {
  const fallback = new Map<string, string>();
  const sessionKey = (key: string) => `lessonFallback:${namespace}:${key}`;
  return {
    read(key: string): string | null {
      if (fallback.has(key)) return fallback.get(key)!;
      try {
        const value = session().getItem(sessionKey(key));
        if (value !== null) return value;
      } catch { /* Storage may be disabled. */ }
      try { return local().getItem(key); } catch { return null; }
    },
    async save(key: string, value: string, cloud?: (key: string, value: string) => Promise<void>): Promise<LessonSaveResult> {
      try {
        local().setItem(key, value);
        fallback.delete(key);
        try { session().removeItem(sessionKey(key)); } catch { /* Optional cleanup. */ }
        return "local";
      } catch { /* A failed optional cache write must not crash React effects. */ }
      fallback.set(key, value);
      let savedInSession = false;
      try {
        session().setItem(sessionKey(key), value);
        savedInSession = true;
      } catch { /* Keep the current screen usable and report the limitation. */ }
      if (cloud) {
        try { await cloud(key, value); return "cloud"; }
        catch { /* The caller will show the actual remaining save status. */ }
      }
      return savedInSession ? "session" : "memory";
    },
  };
}
