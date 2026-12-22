type DocumentStorageClient = {
  storage: { from: (bucket: string) => {
    download: (path: string) => Promise<{ data: Blob | null; error: unknown }>;
    createSignedUrl?: (path: string, expiresIn: number, options?: { download?: string }) => Promise<{ data: { signedUrl: string } | null; error: unknown }>;
  } };
  auth?: {
    getSession?: () => Promise<{ data: { session: { access_token: string; expires_at?: number; user?: { user_metadata?: Record<string, unknown> } } | null }; error: unknown }>;
    refreshSession: () => Promise<{ error: unknown; data?: { session: { access_token: string } | null } }>;
  };
};

export async function ensureDocumentSession(client: DocumentStorageClient): Promise<boolean> {
  if (client.auth?.getSession) {
    const current = await client.auth.getSession().catch(() => ({ data: { session: null }, error: true }));
    const session = current.data.session;
    const legacyPicture = typeof session?.user?.user_metadata?.client_account_image === 'string';
    if (current.error || !session?.access_token || legacyPicture || (session.expires_at && session.expires_at * 1000 <= Date.now() + 30_000)) {
      const renewed = await client.auth.refreshSession().catch(() => ({ error: true, data: undefined }));
      if (renewed.error || !renewed.data?.session?.access_token) throw new Error('Your session has expired. Sign in again to view documents.');
      return true;
    }
  }
  return false;
}

export async function signedDocumentUrl(client: DocumentStorageClient, bucket: string, path: string, download?: string, expiresIn = download ? 300 : 3600): Promise<string> {
  await ensureDocumentSession(client);
  const storage = client.storage.from(bucket);
  if (!storage.createSignedUrl) throw new Error('Document links are unavailable. Reload the app and try again.');
  const result = await storage.createSignedUrl(path, expiresIn, download ? { download } : undefined);
  if (result.error || !result.data) throw documentReadError(result.error);
  return result.data.signedUrl;
}

function documentReadError(error: unknown): Error {
  const value = error && typeof error === 'object' ? error as { status?: number; statusCode?: string | number; message?: string } : {};
  const status = Number(value.statusCode ?? value.status);
  const message = value.message ?? '';
  if (status === 401) return new Error('Your session has expired. Sign in again to view documents.');
  if (status === 403 || /row.level security|permission denied|not authorized|unauthorized/i.test(message)) return new Error('Your account does not have permission to read this document. Ask the provider to check document access.');
  if (/bucket not found|NoSuchBucket/i.test(message)) return new Error('Document storage could not be accessed. Ask the provider to check the storage project and bucket configuration.');
  if (status === 404 || /object not found|not_found|not found/i.test(message)) return new Error('This file is missing or is not accessible to your account. Ask the provider to check it.');
  if (status >= 500 || /failed to fetch|network error|network request failed/i.test(message)) return new Error('Document storage is temporarily unavailable. Please try again.');
  return new Error(`Could not open the document${Number.isFinite(status) ? ` (storage ${status})` : ''}.${message ? ` ${message}` : ' Please retry.'}`);
}

/** Both routes enforce the signed-in user's existing storage permissions. */
export async function readStorageDocument(client: DocumentStorageClient, bucket: string, path: string, wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)), send: typeof fetch = fetch): Promise<Blob> {
  let refreshed = await ensureDocumentSession(client);
  for (let attempt = 0; ; attempt++) {
    let error: unknown;
    try {
      const result = await client.storage.from(bucket).download(path);
      if (!result.error && result.data) return result.data;
      error = result.error || new Error('Storage returned no file.');
    } catch (cause) { error = cause; }
    const value = error && typeof error === 'object' ? error as { status?: number; statusCode?: string | number; message?: string } : {};
    const status = Number(value.statusCode ?? value.status);
    const message = value.message ?? '';
    if (!refreshed && client.auth && (status === 401 || /jwt.*expired|token.*expired/i.test(message))) {
      refreshed = true;
      const result = await client.auth.refreshSession().catch(() => ({ error: true, data: undefined }));
      if (result.error || !result.data?.session?.access_token) throw new Error('Your session has expired. Sign in again to view documents.');
      continue;
    }
    if ((status === 400 || status === 404 || /bucket not found/i.test(message)) && client.storage.from(bucket).createSignedUrl) {
      const url = await signedDocumentUrl(client, bucket, path, undefined, 300);
      const response = await send(url, { cache: 'no-store' });
      if (response.ok) return response.blob();
      let detail: unknown;
      try { detail = await response.json(); } catch { detail = { status: response.status }; }
      throw documentReadError(detail);
    }
    if (attempt < 2 && (status >= 500 || /failed to fetch|network error|network request failed|\b5\d\d\b/i.test(message))) {
      await wait(500 * 2 ** attempt); continue;
    }
    throw documentReadError(error);
  }
}

export function readClientDocument(client: DocumentStorageClient, path: string): Promise<Blob> {
  return readStorageDocument(client, 'client-evidence', path);
}
