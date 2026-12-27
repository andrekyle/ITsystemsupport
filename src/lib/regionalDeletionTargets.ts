import type { RegionalFolder } from './mpactRegionalFolders';
import type { ClientDocument } from './clientPortal';

export function selectedRegionalDeletionTargets(selection: string[], folders: RegionalFolder[], documents: ClientDocument[]) {
  const selectedFolders = new Map<string, RegionalFolder>();
  const selectedDocuments = new Map<string, ClientDocument>();
  for (const key of selection) {
    if (key.startsWith('folder:')) {
      const nested = regionalDeletionTargets(key.slice(7), folders, documents);
      nested.folders.forEach(entry => selectedFolders.set(entry.id, entry));
      nested.files.forEach(entry => selectedDocuments.set(entry.id, entry));
    } else {
      const doc = documents.find(entry => `file:${entry.id}` === key);
      if (doc) selectedDocuments.set(doc.id, doc);
    }
  }
  return { folders: [...selectedFolders.values()], files: [...selectedDocuments.values()] };
}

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
