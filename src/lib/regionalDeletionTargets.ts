import type { RegionalFolder } from './mpactRegionalFolders';
import type { ClientDocument } from './clientPortal';

export function regionalDeletionTargets(folderId: string, folders: RegionalFolder[], documents: ClientDocument[]) {
  const ids = new Set(folders.some(folder => folder.id === folderId) ? [folderId] : []);
  let changed = true;
  while (changed) {
    changed = false;
    for (const folder of folders) {
      if (ids.has(folder.parent) && !ids.has(folder.id)) { ids.add(folder.id); changed = true; }
    }
  }
  return {
    folders: folders.filter(folder => ids.has(folder.id)),
    files: documents.filter(document => [...ids].some(id => document.storage_path.startsWith(`mpact/regional/${id}/`))),
  };
}
