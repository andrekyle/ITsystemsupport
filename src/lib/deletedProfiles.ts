import { TENANT_ID } from './tenant';

const key = `itssDevice.deletedProfiles.${TENANT_ID}`;
export function deletedProfileIds(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]')); }
  catch { return new Set(); }
}
export function rememberDeletedProfiles(ids: string[]) {
  localStorage.setItem(key, JSON.stringify([...new Set([...deletedProfileIds(), ...ids])]));
}
