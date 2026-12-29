import { isAdminRole, type Profile } from '../types';

/** Students may contact administrators without seeing their activity status. */
export function canViewActivity(viewer: Pick<Profile, 'role'>, person?: Pick<Profile, 'role' | 'cloudUserId'>, adminAuthId?: string, ownerId?: string): boolean {
  if (viewer.role !== 'Learner') return true;
  if (!person) return false;
  return !isAdminRole(person.role) && !(adminAuthId && (person.cloudUserId === adminAuthId || ownerId === adminAuthId));
}
