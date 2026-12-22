type DocumentStorageClient = {
  storage: { from: (bucket: string) => { download: (path: string) => Promise<{ data: Blob | null; error: unknown }> } };
  auth?: { refreshSession: () => Promise<{ error: unknown }> };
};

/** Read private evidence using the signed-in user's existing permissions. */
export async function readClientDocument(client: DocumentStorageClient, path: string, wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))): Promise<Blob> {
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    let error: unknown;
    try {
      const result = await client.storage.from('client-evidence').download(path);
      if (!result.error && result.data) return result.data;
      error = result.error || new Error('Storage returned no file.');
    } catch (cause) { error = cause; }
    const value = error && typeof error === 'object' ? error as { status?: number; statusCode?: string | number; message?: string } : {};
    const status = Number(value.statusCode ?? value.status);
    const message = value.message ?? '';
    if (!refreshed && client.auth && (status === 401 || /jwt.*expired|token.*expired/i.test(message))) {
      refreshed = true;
      const result = await client.auth.refreshSession().catch(() => ({ error: true }));
      if (result.error) throw new Error('Your session has expired. Sign in again to view documents.');
      continue;
    }
    if (attempt < 2 && (status >= 500 || /failed to fetch|network error|network request failed|\b5\d\d\b/i.test(message))) {
      await wait(500 * 2 ** attempt); continue;
    }
    if (status === 401) throw new Error('Your session has expired. Sign in again to view documents.');
    if (status === 403 || /row.level security|permission denied|not authorized|unauthorized/i.test(message)) throw new Error('Your account does not have permission to read this document. Ask the provider to check document access.');
    if (status === 404 || /object not found|not_found|not found/i.test(message)) throw new Error('This file is missing or is not accessible to your account. Ask the provider to check it.');
    if (status >= 500 || /failed to fetch|network error|network request failed/i.test(message)) throw new Error('Document storage is temporarily unavailable. Please try again.');
    throw new Error(`Could not open the document${Number.isFinite(status) ? ` (storage ${status})` : ''}.${message ? ` ${message}` : ' Please retry.'}`);
  }
}
