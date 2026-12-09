/** Large local workbook PDFs are stored once, outside the small settings quota. */
async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("itss-workbook-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Close other app tabs and retry saving the workbook."));
  });
}

export async function localWorkbookFile(path: string, action: "read" | "write" | "delete", file?: Blob): Promise<Blob | null> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("files", action === "read" ? "readonly" : "readwrite");
      const store = transaction.objectStore("files");
      const request = action === "read" ? store.get(path) : action === "write" ? store.put(file, path) : store.delete(path);
      let result: Blob | null = null;
      request.onsuccess = () => { if (request.result instanceof Blob) result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? request.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("The workbook file could not be saved."));
    });
  } finally { db.close(); }
}
