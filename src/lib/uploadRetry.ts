export function isTemporaryUploadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { status?: number; statusCode?: string | number; message?: string };
  const status = Number(value.statusCode ?? value.status ?? value.message?.match(/\b(5\d\d)\b/)?.[1]);
  return status >= 500 && status <= 599 || /failed to fetch|network error|network request failed/i.test(value.message ?? '');
}

/** Only use with an operation that safely repeats the same upload destination. */
export async function retryUpload<T extends { error?: unknown }>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await operation();
      if (!isTemporaryUploadError(result.error) || attempt === 2) return result;
    } catch (error) {
      if (!isTemporaryUploadError(error) || attempt === 2) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
  }
}
