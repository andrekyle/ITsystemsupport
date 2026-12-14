import { getSession, setSession, getLastProfileId } from '../src/store';
import { migrateLegacyLargeState, storedUnitPacks } from '../src/lib/unitStorage';

async function test() {
  const nativeSet = Storage.prototype.setItem;
  localStorage.setItem('itss.profiles', JSON.stringify([{ id: 'quota-user', name: 'Test', role: 'Learner' }]));
  localStorage.setItem('itss.session', 'previous-user');
  localStorage.setItem('itss.unsynced-evidence', 'keep this work');
  Storage.prototype.setItem = function(key, value) {
    if (this === localStorage) throw new DOMException('Full', 'QuotaExceededError');
    nativeSet.call(this, key, value);
  };
  setSession('quota-user');
  if (getSession() !== 'quota-user' || getLastProfileId() !== 'quota-user') throw Error('Session fallback failed');
  setSession(null);
  if (getSession() !== null) throw Error('Logout restored a stale session');
  Storage.prototype.setItem = nativeSet;
  const key = 'itss.progress.quota-user';
  const value = JSON.stringify({ units: {}, evidence: 'x'.repeat(1000000) });
  localStorage.setItem(key, value);
  await migrateLegacyLargeState();
  if (localStorage.getItem(key) !== null) throw Error('Legacy quota was not freed');
  if ((await storedUnitPacks()).find(([k]) => k === key)?.[1] !== value) throw Error('Evidence changed during migration');
  if (localStorage.getItem('itss.unsynced-evidence') !== 'keep this work') throw Error('Unrelated unsynced work changed');
  // A failed IndexedDB transaction must retain the sole local copy.
  const transaction = IDBDatabase.prototype.transaction;
  localStorage.setItem(key, value + 'new');
  IDBDatabase.prototype.transaction = function(): never { throw new DOMException('Full', 'QuotaExceededError'); };
  await migrateLegacyLargeState();
  IDBDatabase.prototype.transaction = transaction;
  if (localStorage.getItem(key) !== value + 'new') throw Error('Failed migration lost local work');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: quota-safe session, logout, durable migration, failed migration preservation.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
