import { supabase } from "./supabase";

type ApiSession = {access_token: string; expires_at?: number};
type SessionResult = {data: {session: ApiSession | null}; error?: unknown};
type SessionClient = {auth: {
  getSession: () => Promise<SessionResult>;
  refreshSession: () => Promise<SessionResult>;
}};

/** A profile role is not an API credential. Restore the verified session
 * before sending a protected request, and renew it once if the server expires it. */
export function createAuthenticatedApiFetch(client: SessionClient | null, send: typeof fetch = (...args) => fetch(...args)) {
  let refreshing: Promise<string> | undefined;
  const refresh = () => refreshing ??= (async () => {
    try {
      const result = await client!.auth.refreshSession();
      const token = result.data.session?.access_token;
      if (result.error || !token) throw new Error();
      return token;
    } catch {
      throw new Error("Your cloud session could not be restored. Sign in again with your existing account, then retry the upload. Your Super User or Admin role has not changed.");
    } finally { refreshing = undefined; }
  })();
  return async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (!client) throw new Error("Cloud sign-in is unavailable in this browser. Reload the app to reconnect your account before retrying the upload.");
    let session: ApiSession | null = null;
    try {
      const result = await client.auth.getSession();
      if (!result.error) session = result.data.session;
    } catch { /* Restore the existing cloud session below. */ }
    let token = session?.access_token;
    if (!token || session?.expires_at && session.expires_at * 1000 <= Date.now() + 30_000) token = await refresh();
    const request = (accessToken: string) => {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      return send(input, {...init, headers});
    };
    let response = await request(token);
    if (response.status === 401) response = await request(await refresh());
    if (response.status === 401) throw new Error("Your cloud session could not be verified after renewal. Sign in again with your existing account, then retry the upload.");
    return response;
  };
}

export const authenticatedApiFetch = createAuthenticatedApiFetch(supabase);
