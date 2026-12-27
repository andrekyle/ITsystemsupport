import type { RegionalFolder } from './mpactRegionalFolders';

/** Imported folders carry kind="folder" even when they contain learner documents.
 * That flag describes how they were created, not whether they need a checklist.
 */
export function isRegionalLearnerFolder(folder: RegionalFolder | undefined, folders: RegionalFolder[]): boolean {
  return !!folder && folder.kind !== 'region' && !/register/i.test(folder.name)
    && !folders.some(child => child.parent === folder.id);
}

/** Older imports can wrap a learner in one or more identically named folders.
 * Open the document folder directly without changing stored folders or files.
 */
export function resolveRegionalLearnerFolder(id: string, folders: RegionalFolder[], documents: { storage_path: string }[] = []): RegionalFolder | undefined {
  let current = folders.find(folder => folder.id === id);
  const visited = new Set<string>();
  const nameKey = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (current.kind === 'region' || /register/i.test(current.name)) return undefined;
    if (isRegionalLearnerFolder(current, folders)) return current;
    const children = folders.filter(folder => folder.parent === current!.id);
    if (children.length !== 1 || nameKey(children[0].name) !== nameKey(current.name)
      || documents.some(doc => doc.storage_path.startsWith(`mpact/regional/${current!.id}/`))) return undefined;
    current = children[0];
  }
  return undefined;
}
