import type { RegionalFolder } from './mpactRegionalFolders';
import type { ClientDocument } from './clientPortal';
import { selectedRegionalDeletionTargets } from './regionalDeletionTargets';

/** Descendants travel with their selected ancestor; their files keep stable paths. */
export function regionalMoveSelection(selection: string[], folders: RegionalFolder[], documents: ClientDocument[]) {
  const nested = selectedRegionalDeletionTargets(selection.filter(key => key.startsWith('folder:')), folders, documents);
  const nestedIds = new Set(nested.folders.map(folder => folder.id));
  return {
    folders: nested.folders.filter(folder => selection.includes(`folder:${folder.id}`) && !nestedIds.has(folder.parent)),
    files: documents.filter(doc => selection.includes(`file:${doc.id}`) && !nested.files.some(file => file.id === doc.id)),
    excluded: nestedIds,
  };
}

export function regionalMoveFilePath(path: string, destination: string, id: string) {
  const match = /^mpact\/regional\/[^/]+\/(.+)$/.exec(path);
  if (!match) throw new Error('Only regional documents can be moved.');
  // Retain checklist assignment, while a unique directory prevents overwrites.
  const checklist = /^(checklist-\d+\/)/.exec(match[1])?.[1] ?? '';
  const filename = path.slice(path.lastIndexOf('/') + 1);
  return `mpact/regional/${destination}/${checklist}${id}/${filename}`;
}
