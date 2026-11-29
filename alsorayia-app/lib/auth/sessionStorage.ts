import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SESSION_KEYS = [
  'site_access_token',
  'site_refresh_token',
  'site_token_expires_at',
  'authenticated_user_data',
];
let sessionRevision = 0;
let sessionWrites: Promise<unknown> = Promise.resolve();

function queueSessionWrite<T>(write: () => Promise<T>): Promise<T> {
  const pending = sessionWrites.then(write, write);
  sessionWrites = pending.catch(() => {});
  return pending;
}

export function getSessionRevision(): number { return sessionRevision; }

async function rawSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

async function rawRemove(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } else await SecureStore.deleteItemAsync(key);
}

export async function writeSessionItems(items: Record<string, string>, revision = sessionRevision): Promise<boolean> {
  return queueSessionWrite(async () => {
    if (revision !== sessionRevision) return false;
    for (const [key, value] of Object.entries(items)) await rawSet(key, value);
    return revision === sessionRevision;
  });
}
// Normal sessions and biometric enrollment have separate lifecycles.
export async function getSessionItem(key: string): Promise<string | null> {
  const revision = sessionRevision;
  if (SESSION_KEYS.includes(key)) await sessionWrites;
  if (SESSION_KEYS.includes(key) && revision !== sessionRevision) return null;
  if (Platform.OS === 'web') {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

export async function setSessionItem(key: string, value: string): Promise<void> {
  if (SESSION_KEYS.includes(key)) await writeSessionItems({ [key]: value });
  else await rawSet(key, value);
}

export async function removeSessionItem(key: string): Promise<void> {
  if (SESSION_KEYS.includes(key)) await queueSessionWrite(() => rawRemove(key));
  else await rawRemove(key);
}

export async function clearStoredSession(): Promise<void> {
  sessionRevision += 1;
  await queueSessionWrite(async () => {
    for (const key of SESSION_KEYS) await rawRemove(key);
  });
}
