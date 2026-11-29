import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { waitFor } from '@testing-library/react-native';
import { api, setSiteAccessToken, setOnTokenRefreshed } from '@/lib/api/alsorayiaClient';
import { clearStoredSession } from '@/lib/auth/sessionStorage';

jest.mock('axios', () => {
  const original = globalThis.fetch;
  globalThis.fetch = undefined as any;
  const actual = jest.requireActual('axios');
  globalThis.fetch = original;
  return actual;
});
jest.mock('@/lib/utils/logger', () => ({ logger: { debug: jest.fn(), warn: jest.fn(), error: jest.fn() } }));

const disk = new Map<string, string>();
beforeEach(() => {
  jest.clearAllMocks();
  disk.clear();
  setSiteAccessToken(null);
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => disk.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { disk.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async key => { disk.delete(key); });
});
afterEach(() => jest.restoreAllMocks());

test('regular requests never read or attach the independent biometric credential', async () => {
  disk.set('device_biometric_enrollment_v2', JSON.stringify({ personId: 23 }));
  disk.set('device_biometric_token_v2.test', 'a'.repeat(64));
  api.defaults.adapter = async config => {
    expect(config.headers.Authorization).toBeUndefined();
    return { config, data: { success: true }, status: 200, statusText: 'OK', headers: {} };
  };
  await api.get('/site-password/status');
  expect(jest.mocked(SecureStore.getItemAsync).mock.calls.some(([key]) => key.startsWith('device_biometric'))).toBe(false);
});

test('an independent biometric enrollment cannot automatically refresh an expired normal session', async () => {
  disk.set('device_biometric_token_v2.test', 'a'.repeat(64));
  const refresh = jest.spyOn(axios, 'post');
  api.defaults.adapter = async config => { throw { config, response: { status: 401, data: {} } }; };
  await expect(api.get('/v1/me', { skipGlobalErrorHandler: true })).rejects.toBeDefined();
  expect(refresh).not.toHaveBeenCalled();
});

test('a biometric login failure is not retried through the ordinary refresh-token endpoint', async () => {
  disk.set('site_refresh_token', 'normal-refresh');
  const refresh = jest.spyOn(axios, 'post');
  api.defaults.adapter = async config => { throw { config, response: { status: 401, data: {} } }; };
  await expect(api.post('/v1/auth/biometric-login', {}, { skipGlobalErrorHandler: true })).rejects.toBeDefined();
  expect(refresh).not.toHaveBeenCalled();
});

test('a pending refresh cannot resurrect a signed-out normal session', async () => {
  disk.set('site_refresh_token', 'normal-refresh');
  setSiteAccessToken('old-access');
  const onRefreshed = jest.fn();
  setOnTokenRefreshed(onRefreshed);
  let resolveRefresh!: (value: any) => void;
  const refresh = jest.spyOn(axios, 'post').mockImplementation(() => new Promise(resolve => { resolveRefresh = resolve; }));
  api.defaults.adapter = async config => { throw { config, response: { status: 401, data: {} } }; };
  const pending = api.get('/v1/me', { skipGlobalErrorHandler: true });
  const failure = expect(pending).rejects.toBeDefined();
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  setSiteAccessToken(null);
  await clearStoredSession();
  resolveRefresh({ data: { success: true, data: { access_token: 'stale' } } });
  await failure;
  expect(onRefreshed).not.toHaveBeenCalled();
  expect(disk.has('site_access_token')).toBe(false);
});

test('logout also wins if it occurs while renewed tokens are being persisted', async () => {
  disk.set('site_refresh_token', 'normal-refresh');
  setSiteAccessToken('old-access');
  let finishWrite!: () => void;
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
    if (key === 'site_access_token') await new Promise<void>(resolve => { finishWrite = resolve; });
    disk.set(key, value);
  });
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, data: { access_token: 'renewed', refresh_token: 'normal-refresh' } } });
  api.defaults.adapter = async config => { throw { config, response: { status: 401, data: {} } }; };
  const request = api.get('/v1/me', { skipGlobalErrorHandler: true });
  const failure = expect(request).rejects.toBeDefined();
  await waitFor(() => expect(finishWrite).toBeDefined());
  setSiteAccessToken(null);
  const clearing = clearStoredSession();
  finishWrite();
  await clearing;
  await failure;
  expect(disk.has('site_access_token')).toBe(false);
  expect(disk.has('site_refresh_token')).toBe(false);
});
