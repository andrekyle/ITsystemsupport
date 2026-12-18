import { readDeviceSession, writeDeviceSession } from "./deviceSession";

/** Keep verified cloud credentials available when localStorage is full.
 * The fallback is tab-local sessionStorage, then memory; sign-out clears it. */
export const authSessionStorage = {
  getItem: (key: string) => readDeviceSession(key),
  setItem: (key: string, value: string) => writeDeviceSession(key, value),
  removeItem: (key: string) => writeDeviceSession(key, null),
};
