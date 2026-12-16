/** The per-learner row is authoritative; the aggregate register is only a cache. */
export async function saveAttendanceRow(
  key: string,
  value: string,
  writeLocal: (key: string, value: string) => void,
  writeCloud: (key: string, value: string) => Promise<void>,
  onSaved: () => void,
): Promise<'synced' | 'local' | 'cloud'> {
  let local = false;
  try {
    writeLocal(key, value);
    local = true;
  } catch {
    // A full localStorage must not prevent an authenticated cloud save.
  }
  if (local) onSaved();
  try {
    await writeCloud(key, value);
  } catch (error) {
    if (local) return 'local';
    throw error;
  }
  if (!local) onSaved();
  return local ? 'synced' : 'cloud';
}
