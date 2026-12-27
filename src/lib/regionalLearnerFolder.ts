import type { RegionalFolder } from './mpactRegionalFolders';

/** Imported folders carry kind="folder" even when they contain learner documents.
 * That flag describes how they were created, not whether they need a checklist.
 */
export function isRegionalLearnerFolder(folder: RegionalFolder | undefined, folders: RegionalFolder[]): boolean {
  return !!folder && folder.kind !== 'region' && !/register/i.test(folder.name)
    && !folders.some(child => child.parent === folder.id);
}
