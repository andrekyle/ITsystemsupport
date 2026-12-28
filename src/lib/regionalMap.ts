import { MPACT_REGIONAL_FOLDERS, type RegionalFolder } from './mpactRegionalFolders';
import type { ClientDocument } from './clientPortal';

// Approximate town centres, not plant addresses or learner locations.
// Geographic references: https://www.geonames.org/ and https://www.statssa.gov.za/?page_id=4286
export const OPERATION_LOCATIONS: Record<string, { lat: number; lng: number; province: string }> = {
  Atlantis: { lat: -33.57, lng: 18.49, province: 'Western Cape' },
  Brakpan: { lat: -26.24, lng: 28.37, province: 'Gauteng' },
  'East London': { lat: -33.02, lng: 27.91, province: 'Eastern Cape' },
  Felixton: { lat: -28.83, lng: 31.89, province: 'KwaZulu-Natal' },
  Mkhondo: { lat: -27.01, lng: 30.81, province: 'Mpumalanga' },
  Pinetown: { lat: -29.84, lng: 30.85, province: 'KwaZulu-Natal' },
  'Port Elizabeth': { lat: -33.96, lng: 25.60, province: 'Eastern Cape' },
  Springs: { lat: -26.25, lng: 28.44, province: 'Gauteng' },
  Wadeville: { lat: -26.27, lng: 28.18, province: 'Gauteng' },
};
export const EMPLOYED_GROUP = MPACT_REGIONAL_FOLDERS.find(folder => folder.name === 'Employed learners')!;

export function regionalFolderLocation(folder: RegionalFolder) {
  if (typeof folder.latitude === 'number' && typeof folder.longitude === 'number'
    && Number.isFinite(folder.latitude) && Number.isFinite(folder.longitude)
    && Math.abs(folder.latitude) <= 90 && Math.abs(folder.longitude) <= 180) {
    return { lat: folder.latitude, lng: folder.longitude, province: folder.province || 'Other locations' };
  }
  return OPERATION_LOCATIONS[folder.name];
}

export function isRegionalMapGroup(folder: RegionalFolder, folders: RegionalFolder[]) {
  const name = folder.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return folder.id === EMPLOYED_GROUP.id || name === 'employed learners' || name === 'employed learners mpact operations'
    || folders.some(child => child.parent === folder.id && !!regionalFolderLocation(child));
}

export function regionalMapOperations(documents: ClientDocument[], search = '', folders: RegionalFolder[] = MPACT_REGIONAL_FOLDERS, groupId?: string) {
  const query = search.trim().toLowerCase();
  const groups = new Set(folders.filter(folder => isRegionalMapGroup(folder, folders) && (!groupId || folder.id === groupId)).map(folder => folder.id));
  return folders.filter(folder => groups.has(folder.parent)).flatMap(folder => {
    const location = regionalFolderLocation(folder);
    if (!location) return [];
    const descendants = folders.filter(candidate => candidate.path.startsWith(`${folder.path}/`));
    if (query && !folder.name.toLowerCase().includes(query) && !location.province.toLowerCase().includes(query)
      && !descendants.some(candidate => candidate.name.toLowerCase().includes(query))) return [];
    const ids = new Set([folder.id, ...descendants.map(candidate => candidate.id)]);
    const learners = descendants.filter(candidate => !/register/i.test(candidate.name) && !folders.some(child => child.parent === candidate.id));
    return [{ ...folder, ...location, learners: learners.length,
      documents: documents.filter(document => {
        const match = /^mpact\/regional\/([^/]+)\//.exec(document.storage_path);
        return !!match && ids.has(match[1]);
      }).length }];
  });
}
