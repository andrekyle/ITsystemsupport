import type { RegionalFolder } from './mpactRegionalFolders';
import type { UploadSelection } from './onboardingFiles';

export interface RegionalUploadFile { file: File; folder: RegionalFolder; id: string }

export function validRegionalName(name: string) {
  return !!name && name === name.trim() && name.length <= 200 && !/[\\/\u0000-\u001f]/.test(name) && !['.', '..'].includes(name);
}

/** Plan once so retries reuse the same folder and document IDs. */
export function planRegionalFolderUpload(files: (File | UploadSelection)[], parent: string, existing: RegionalFolder[], learnerTarget?: RegionalFolder) {
  if (!files.length) throw new Error('Choose a folder containing files. Empty folders cannot be uploaded.');
  const folders = [...existing];
  const created: RegionalFolder[] = [];
  const uploads: RegionalUploadFile[] = [];
  for (const selection of files) {
    const file = 'file' in selection ? selection.file : selection;
    if (file.size > 50 * 1024 * 1024) throw new Error(`${file.name} exceeds the 50 MB limit.`);
    const parts = ('file' in selection ? selection.relativePath : file.webkitRelativePath).split('/');
    if (parts.length < 2 || parts.some(part => !validRegionalName(part))) throw new Error('Choose a folder with valid file and folder names.');
    parts.pop();
    if (learnerTarget) {
      uploads.push({ file, folder: learnerTarget, id: crypto.randomUUID() });
      continue;
    }
    let current = parent;
    for (const name of parts) {
      let folder = folders.find(item => item.parent === current && item.name.toLowerCase() === name.toLowerCase());
      if (!folder) {
        const ancestor = folders.find(item => item.id === current);
        folder = { id: crypto.randomUUID(), parent: current, name, path: ancestor ? `${ancestor.path}/${name}` : name, kind: 'folder' };
        folders.push(folder); created.push(folder);
      }
      current = folder.id;
    }
    uploads.push({ file, folder: folders.find(item => item.id === current)!, id: crypto.randomUUID() });
  }
  return { folders: created, uploads };
}
