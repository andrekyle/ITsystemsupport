import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "./supabase";
import type { PoeDoc } from "../types";
import { TENANT_ID } from "./tenant";
import { localWorkbookFile } from "./localWorkbookFiles";

/**
 * File handling: uploads go to the Supabase Storage "files" bucket when cloud
 * sync is configured. In local-only mode, workbook PDFs use IndexedDB and
 * other uploads use inline data-URLs.
 */

export const FILES_BUCKET = "files";

export function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function sanitize(name: string) {
  return name.replace(/[^\w.\-]+/g, "_").slice(-80);
}

/** Ensure every cloud object is stored beneath the active tenant root. */
export function tenantFilePrefix(prefix: string): string {
  const clean = prefix.replace(/^\/+|\/+$/g, "");
  return clean === TENANT_ID || clean.startsWith(`${TENANT_ID}/`)
    ? clean
    : `${TENANT_ID}/${clean}`;
}

function uploadFailure(xhr: XMLHttpRequest): Error {
  let detail = xhr.responseText?.trim();
  if (detail) {
    try {
      const body = JSON.parse(detail) as { message?: string; error?: string };
      detail = body.message || body.error || detail;
    } catch {
      // Keep non-JSON responses as supplied by the storage service.
    }
  }
  return new Error(
    detail
      ? `Upload failed (${xhr.status}): ${detail.slice(0, 240)}`
      : `Upload failed (${xhr.status})`
  );
}

/** Storage prefix for the signed-in account's private files. */
export async function userPrefix(): Promise<string> {
  if (!supabase) return "local";
  const { data } = await supabase.auth.getUser();
  return data.user?.id ? `${TENANT_ID}/${data.user.id}` : "local";
}

/** Upload a file and return its cloud/local file path or inline data-URL. */
export async function uploadFile(
  prefix: string,
  file: File,
  onProgress?: (pct: number) => void,
  options: { signal?: AbortSignal; onStage?: (stage: "session" | "transfer") => void } = {}
): Promise<PoeDoc> {
  options.signal?.throwIfAborted();
  const meta = {
    name: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    uploadedAt: new Date().toISOString(),
  };
  if (supabase) {
    const path = `${tenantFilePrefix(prefix)}/${Date.now().toString(36)}-${sanitize(file.name)}`;
    options.onStage?.("session");
    const session = supabase.auth.getSession();
    // Auth refresh can stall before XHR's own timeout even starts.
    const { data: sess } = options.signal ? await new Promise<Awaited<typeof session>>((resolve, reject) => {
      const signal = options.signal!;
      const abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      session.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
    }) : await session;
    options.signal?.throwIfAborted();
    const token = sess.session?.access_token;
    if (!token) throw new Error("Not signed in");
    options.onStage?.("transfer");
    // XMLHttpRequest is used instead of the supabase client so that real
    // upload progress events can be reported to the UI.
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      const cleanup = () => options.signal?.removeEventListener("abort", abort);
      xhr.open("POST", `${SUPABASE_URL}/storage/v1/object/${FILES_BUCKET}/${path}`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("apikey", SUPABASE_ANON_KEY);
      xhr.setRequestHeader("x-upsert", "true");
      xhr.setRequestHeader("Content-Type", meta.type);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        cleanup();
        xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(uploadFailure(xhr));
      };
      xhr.onerror = () => { cleanup(); reject(new Error("Network error during upload")); };
      xhr.onabort = () => { cleanup(); reject(options.signal?.reason ?? new Error("Upload cancelled")); };
      xhr.timeout = 120000;
      xhr.ontimeout = () => { cleanup(); reject(new Error("The upload timed out. Check your connection and try again.")); };
      options.signal?.addEventListener("abort", abort, { once: true });
      if (options.signal?.aborted) { cleanup(); reject(options.signal.reason); return; }
      xhr.send(file);
    });
    onProgress?.(100);
    return { ...meta, path };
  }
  if (prefix.includes("/unit-workbook-")) {
    const path = `local-workbook:${TENANT_ID}/${crypto.randomUUID()}`;
    await localWorkbookFile(path, "write", file);
    onProgress?.(100);
    return { ...meta, path };
  }
  onProgress?.(50);
  const data = await readAsDataURL(file);
  onProgress?.(100);
  return { ...meta, data };
}

/** Resolve a viewable URL for a document (data-URL or a 1-hour signed URL). */
export async function getFileUrl(doc: Pick<PoeDoc, "data" | "path">): Promise<string | null> {
  if (doc.path?.startsWith("local-workbook:")) {
    const file = await localWorkbookFile(doc.path, "read");
    return file ? URL.createObjectURL(file) : null;
  }
  if (doc.data) return doc.data;
  if (doc.path && supabase) {
    const { data, error } = await supabase.storage
      .from(FILES_BUCKET)
      .createSignedUrl(doc.path, 3600);
    if (!error && data) return data.signedUrl;
  }
  return null;
}

/** Fetch the document contents as a Blob (used for ZIP exports). */
export async function getFileBlob(doc: Pick<PoeDoc, "data" | "path">): Promise<Blob | null> {
  if (doc.path?.startsWith("local-workbook:")) return localWorkbookFile(doc.path, "read");
  if (doc.data) {
    try {
      return await (await fetch(doc.data)).blob();
    } catch {
      return null;
    }
  }
  if (doc.path && supabase) {
    const { data, error } = await supabase.storage.from(FILES_BUCKET).download(doc.path);
    if (!error && data) return data;
  }
  return null;
}

/** Trigger a browser download of the document. */
export async function downloadDoc(doc: PoeDoc): Promise<void> {
  if (doc.path?.startsWith("local-workbook:")) {
    const url = await getFileUrl(doc);
    if (!url) throw new Error("The local workbook file is unavailable.");
    const link = document.createElement("a"); link.href = url; link.download = doc.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  if (doc.data) {
    const a = document.createElement("a");
    a.href = doc.data;
    a.download = doc.name;
    a.click();
    return;
  }
  if (doc.path && supabase) {
    const { data, error } = await supabase.storage
      .from(FILES_BUCKET)
      .createSignedUrl(doc.path, 300, { download: doc.name });
    if (!error && data) {
      const a = document.createElement("a");
      a.href = data.signedUrl;
      a.download = doc.name;
      a.click();
    }
  }
}

/** Remove the stored object backing a document (no-op for inline data-URLs). */
export async function deleteFile(path?: string): Promise<void> {
  if (path?.startsWith("local-workbook:")) { await localWorkbookFile(path, "delete"); return; }
  if (path && supabase) {
    await supabase.storage.from(FILES_BUCKET).remove([path]).catch(() => {});
  }
}
