/** Storage failures must not all be reported as a missing database migration. */
export function pageStorageError(error: { message: string; statusCode?: string | number }): Error {
  const message = error.message || "Unknown storage error.";
  if (/row.level security|permission denied|unauthorized/i.test(message) || String(error.statusCode) === "403") {
    return new Error("Your account does not have permission to upload page images. Ask an administrator to check your course upload access, then retry.");
  }
  if (/bucket.*not found/i.test(message)) {
    return new Error("Page image storage is not available. Ask an administrator to set up the form-pages bucket, then retry.");
  }
  if (String(error.statusCode) === "413" || /exceed.*size|too large|maximum.*size/i.test(message)) {
    return new Error("A page image is too large to upload. Reduce the PDF image quality or page size, then retry.");
  }
  return new Error(`The page images could not be stored: ${message} Retry the upload.`);
}
