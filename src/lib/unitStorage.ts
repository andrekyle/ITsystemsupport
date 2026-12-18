/** Published cloud content lives in the database; learner/offline state uses IndexedDB. */
import { TENANT_ID } from "./tenant";
import { supabase } from "./supabase";

const recoveryPrefix = "itssDevice.courseRecovery.";
const recoveryKey = () => `${recoveryPrefix}${TENANT_ID}.${Date.now()}.${crypto.randomUUID()}`;
const recoveryCopy = (key: string, value: string) => JSON.stringify({ tenantId: TENANT_ID, key, value, savedAt: new Date().toISOString() });
const cache = new Map<string, string | null>();
const pending = new Set<string>();
const loads = new Map<string, Promise<void>>();
let generation=0;
export const isUnitPackKey = (key:string) => /^itss\.unitbuilder\.(?:custom-[^.]+\.)?[^.]+\.(?:shared|deleted-backup)$/.test(key);
export const isProgressKey = (key: string) => /^itss\.progress\.(?:custom-[^.]+\.)?[^.]+$/.test(key);
/** Large shared records that must bypass quota-limited localStorage. */
export const isLargeStateKey = (key:string) => isUnitPackKey(key) || /^itss\.(?:workbookmemo|unittablayout)\..+\.shared$/.test(key) || /^itss\.progress\..+$/.test(key);
/** Published course content is database-owned; the open page keeps only a memory copy. */
const databaseContent = (key: string) => !!supabase && (isUnitPackKey(key) || /^itss\.(?:workbookmemo|unittablayout)\..+\.shared$/.test(key));
/** Free legacy quota before sign-in. Never remove a value until its copy commits. */
export async function migrateLegacyLargeState(): Promise<void> {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isLargeStateKey(key) && !databaseContent(key)) keys.push(key);
  }
  for (const key of keys) {
    const value = localStorage.getItem(key);
    if (value !== null) {
      try { await persistUnitPack(key, value, true); }
      catch (error) { console.warn("Kept original local record because migration failed:", key, error); }
    }
  }
}
let database: Promise<IDBDatabase> | undefined;
function db() {
  return database ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open("itss-unit-packs",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("packs");
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>{database=undefined;reject(request.error);};
  });
}
function notify(){ window.dispatchEvent(new Event("unit-built")); }
export function rememberUnitPack(key:string,value:string){cache.set(key,value);notify();}
export async function persistUnitPack(key:string,value:string, preservePrevious = false){
  // Database callers commit first. Never make a second persistent browser copy.
  if (databaseContent(key)) return;
  const legacyAtStart = localStorage.getItem(key);
  const database=await db();
  await new Promise<void>((resolve,reject)=>{
    const tx=database.transaction("packs","readwrite");
    const store = tx.objectStore("packs");
    if (isUnitPackKey(key) || (preservePrevious && isProgressKey(key))) {
      const previous = store.get(key);
      previous.onsuccess = () => {
        if (typeof previous.result === "string" && previous.result !== value) {
          store.put(recoveryCopy(key, previous.result), recoveryKey());
        }
      };
    }
    store.put(value,key);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
  // Bypass sync's removeItem wrapper: migration is not a shared deletion.
  try {
    if (localStorage.getItem(key) === legacyAtStart) Storage.prototype.removeItem.call(localStorage,key);
  } catch { /* cache cleanup is best effort */ }
}
/** Local recovery copies never enter the cloud sync upload list. */
export async function archiveCourseCopy(key: string, value: string): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("packs", "readwrite");
    tx.objectStore("packs").put(recoveryCopy(key, value), recoveryKey());
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
}
/** Make the latest cached value durable before a user leaves an editor. */
export async function flushUnitPack(key:string):Promise<string> {
  const value=unitPackSnapshot(key);
  if(value===null)throw new Error("The latest saved content is not available yet. Wait a moment and try again.");
  await persistUnitPack(key,value);
  return value;
}
export async function loadUnitPack(key:string):Promise<void> {
  if(cache.has(key))return;
  const existing=loads.get(key);
  if(existing)return existing;
  const started=generation;
  const loading=(databaseContent(key) ? (async () => {
    const { data, error } = await supabase!.from("shared_state").select("value")
      .eq("tenant_id", TENANT_ID).eq("key", key).maybeSingle();
    if (error) throw new Error(`Could not load saved course content: ${error.message}`);
    if (started === generation && !cache.has(key)) {
      cache.set(key, data?.value ?? null);
      notify();
    }
  })() : db().then(database=>new Promise<void>((resolve,reject)=>{
    const request=database.transaction("packs").objectStore("packs").get(key);
    request.onsuccess=()=>{if(started===generation&&typeof request.result==="string"&&!cache.has(key))rememberUnitPack(key,request.result);resolve();};
    request.onerror=()=>reject(request.error);
  }))).finally(()=>{if(loads.get(key)===loading)loads.delete(key);});
  loads.set(key,loading);
  return loading;
}
export function unitPackSnapshot(key:string):string|null {
  if(cache.has(key))return cache.get(key)!;
  const legacy=databaseContent(key) ? null : localStorage.getItem(key);
  if(legacy) {
    rememberUnitPack(key,legacy);
    void persistUnitPack(key,legacy).catch(()=>{});
    return legacy;
  }
  if(!pending.has(key)){
    pending.add(key);
    void loadUnitPack(key).catch(()=>{pending.delete(key);});
  }
  return null;
}
/** Cloud is already durable; cache it without letting local quota break sync. */
export function receiveUnitPack(key:string,value:string, preservePrevious = false){
  rememberUnitPack(key,value);
  void persistUnitPack(key,value,preservePrevious).catch(error =>
    console.error("Could not persist saved content and its recovery copy:", error));
}
/** A deleted published unit must not reappear from an older device copy. */
export function forgetUnitPack(key:string){
  cache.set(key,null);
  try { Storage.prototype.removeItem.call(localStorage,key); } catch { /* optional cleanup */ }
  if (databaseContent(key)) { notify(); return; }
  void db().then(database=>new Promise<void>((resolve,reject)=>{
    const tx=database.transaction("packs","readwrite");
    const store = tx.objectStore("packs");
    const previous = store.get(key);
    previous.onsuccess = () => {
      if (typeof previous.result === "string" && isUnitPackKey(key)) store.put(recoveryCopy(key, previous.result), recoveryKey());
    };
    store.delete(key);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  })).catch(()=>{});
  notify();
}
export async function storedUnitPacks():Promise<[string,string][]> {
  const database=await db();
  return new Promise((resolve,reject)=>{
    const rows:[string,string][]=[];
    const request=database.transaction("packs").objectStore("packs").openCursor();
    request.onsuccess=()=>{const c=request.result;if(c){if(!String(c.key).startsWith(recoveryPrefix))rows.push([String(c.key),c.value]);c.continue();}else resolve(rows);};
    request.onerror=()=>reject(request.error);
  });
}
export function clearUnitPacks(){
  generation++;cache.clear();pending.clear();loads.clear();
  void db().then(database=>{
    const request=database.transaction("packs","readwrite").objectStore("packs").openCursor();
    request.onsuccess=()=>{const cursor=request.result;if(cursor){if(!String(cursor.key).startsWith(recoveryPrefix))cursor.delete();cursor.continue();}};
  }).catch(()=>{});
  notify();
}
