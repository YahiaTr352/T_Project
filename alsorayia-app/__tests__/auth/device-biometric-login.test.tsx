import { Alert, Platform } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { useAlert, type ShowAlertConfig } from '@/components/ui/AlertModal';
import { api, setOnSessionExpired } from '@/lib/api/alsorayiaClient';
import { refreshAuthToken } from '@/lib/api/authApi';
import { fetchMyProfile, type MyProfileApiResponse } from '@/lib/api/myProfile';
import { getSitePasswordStatus } from '@/lib/api/sitePasswordApi';
import {
  BIOMETRIC_METADATA_KEY, BIOMETRIC_TOKEN_PREFIX,
  getBiometricAvailability, rememberBiometricSetupChoice,
} from '@/lib/auth/deviceBiometrics';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn(() => null) }));
jest.mock('@/components/ui/AlertModal', () => ({ useAlert: jest.fn() }));
jest.mock('expo-constants', () => ({
  __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('crypto').randomUUID(),
  digestStringAsync: async (_algorithm: string, value: string) => jest.requireActual('crypto').createHash('sha256').update(value).digest('hex'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('expo-local-authentication', () => ({
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
  SecurityLevel: { NONE: 0, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  supportedAuthenticationTypesAsync: jest.fn(async () => [2]),
  isEnrolledAsync: jest.fn(async () => true),
  getEnrolledLevelAsync: jest.fn(async () => 3),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
  canUseBiometricAuthentication: jest.fn(() => true), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
}));
jest.mock('@/lib/api/alsorayiaClient', () => ({
  api: { post: jest.fn(), get: jest.fn() }, setSiteAccessToken: jest.fn(),
  setOnSessionExpired: jest.fn(), setOnSitePasswordRequired: jest.fn(), setOnTokenRefreshed: jest.fn(),
  get API_BASE_URL() { return mockServer; },
}));
jest.mock('@/lib/api/devices', () => ({ getDeviceMetadata: jest.fn(async () => ({ device_uuid: 'test-phone' })) }));
jest.mock('@/lib/api/authApi', () => ({ refreshAuthToken: jest.fn() }));
jest.mock('@/lib/api/myProfile', () => ({ fetchMyProfile: jest.fn() }));
jest.mock('@/lib/api/sitePasswordApi', () => ({ getSitePasswordStatus: jest.fn(), revokeSitePassword: jest.fn() }));
jest.mock('@/lib/walking/ledger', () => ({ clearWalkingLedger: jest.fn(async () => {}) }));
jest.mock('@/lib/walking/syncService', () => ({ resetWalkingSyncState: jest.fn() }));
jest.mock('@/lib/utils/logger', () => ({ logger: { warn: jest.fn() } }));

let mockServer = 'https://alsorayia.com/api';
const person = { id: 23, first_name: 'محمد', last_name: 'السريع', full_name: 'محمد السريع' };
const profile = { success: true, data: { person, auth_method: 'whatsapp', contacts: [] } } as unknown as MyProfileApiResponse;
const disk = new Map<string, string>();
const enrollmentId = '11111111-1111-4111-8111-111111111111';
const protectedEntry = BIOMETRIC_TOKEN_PREFIX + enrollmentId;
const biometricToken = 'a'.repeat(64);
const read = jest.mocked(SecureStore.getItemAsync);
const write = jest.mocked(SecureStore.setItemAsync);
const originalOS = Platform.OS;
const originalDev = __DEV__;
const showAlert = jest.fn<void, [ShowAlertConfig]>();

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAlert).mockReturnValue({ showAlert, hideAlert: jest.fn() });
  disk.clear();
  mockServer = 'https://alsorayia.com/api';
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: true });
  (Constants as any).executionEnvironment = 'standalone';
  jest.mocked(requireOptionalNativeModule).mockReturnValue(null);
  jest.mocked(SecureStore.canUseBiometricAuthentication).mockReturnValue(true);
  read.mockImplementation(async (key) => disk.get(key) ?? null);
  write.mockImplementation(async (key, value) => { disk.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { disk.delete(key); });
  jest.mocked(LocalAuthentication.supportedAuthenticationTypesAsync).mockResolvedValue([2]);
  jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValue(true);
  jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(3);
  jest.mocked(getSitePasswordStatus).mockResolvedValue({ success: true, requires_password: true } as any);
  jest.mocked(fetchMyProfile).mockResolvedValue(profile);
  jest.mocked(refreshAuthToken).mockResolvedValue({ success: false });
  jest.mocked(api.post).mockImplementation(async (url) => url === '/v1/auth/biometric-enrollment'
    ? { success: true, data: { biometric_token: biometricToken } } as any
    : { success: true, data: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 90, person } } as any);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: originalDev });
  jest.restoreAllMocks();
});

async function mountAuth() {
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

function seedEnrollment() {
  disk.set(BIOMETRIC_METADATA_KEY, JSON.stringify({ personId: person.id, server: mockServer, method: 'face', enrollmentId }));
  disk.set(protectedEntry, biometricToken);
}

async function primaryLogin(hook: Awaited<ReturnType<typeof mountAuth>>, user = person) {
  await act(async () => hook.result.current.authenticate({ accessToken: 'access', refreshToken: 'refresh', expiresInSeconds: 90, user }));
}

test('offers setup after a verified original login, but not for PIN-only access', async () => {
  const hook = await mountAuth();
  await act(async () => hook.result.current.authenticate({ accessToken: 'pin-access' }));
  expect(showAlert).not.toHaveBeenCalled();
  await primaryLogin(hook);
  expect(showAlert).toHaveBeenCalledWith(expect.objectContaining({ title: 'فعّل الدخول ببصمة الجهاز', type: 'info' }));
  expect(Alert.alert).not.toHaveBeenCalled();
});

test('a visitor cannot request an independent biometric enrollment', async () => {
  const hook = await mountAuth();
  await act(async () => { await expect(hook.result.current.enableBiometricLogin()).rejects.toThrow('يلزم تسجيل الدخول'); });
  expect(api.post).not.toHaveBeenCalled();
});

test('activation gets an independent server token and protects it in a new native entry', async () => {
  const hook = await mountAuth();
  await primaryLogin(hook);
  const activate = showAlert.mock.calls[0][0].buttons?.find(button => button.text === 'تفعيل الدخول بالبصمة');
  expect(activate?.onPress).toBeDefined();
  await act(async () => { await activate?.onPress?.(); });
  expect(api.post).toHaveBeenCalledWith('/v1/auth/biometric-enrollment', {}, expect.any(Object));
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/^device_biometric_token_v2\./), biometricToken, expect.objectContaining({ requireAuthentication: true }));
  expect(hook.result.current.biometricEnabled).toBe(true);
  expect(disk.get('site_refresh_token')).toBe('refresh');
  expect(disk.get('site_access_token')).toBe('access');
});

test('cancelled activation keeps the existing session and does not enable biometric login', async () => {
  const hook = await mountAuth();
  await primaryLogin(hook);
  write.mockImplementation(async (key, value) => {
    if (key.startsWith(BIOMETRIC_TOKEN_PREFIX)) throw new Error('User canceled');
    disk.set(key, value);
  });
  await act(async () => { await expect(hook.result.current.enableBiometricLogin()).rejects.toThrow(); });
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(disk.get('site_refresh_token')).toBe('refresh');
});

test('startup never reads the protected biometric token automatically', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  expect(hook.result.current.biometricEnabled).toBe(true);
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(read).not.toHaveBeenCalledWith(protectedEntry, expect.anything());
  expect(api.post).not.toHaveBeenCalled();
});

test('public-access auto entry does not hide the enrolled account login option after logout', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await act(async () => hook.result.current.authenticate());
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(hook.result.current.biometricEnabled).toBe(true);
});

test('an existing normal session restores normally without an additional biometric gate', async () => {
  seedEnrollment();
  disk.set('site_access_token', 'access');
  disk.set('site_refresh_token', 'refresh');
  disk.set('site_token_expires_at', String(Date.now() + 100_000));
  disk.set('authenticated_user_data', JSON.stringify(person));
  const hook = await mountAuth();
  expect(hook.result.current.isAuthenticated).toBe(true);
  expect(read).not.toHaveBeenCalledWith(protectedEntry, expect.anything());
});

test('biometric login sends the independent token and obtains a fresh account session', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await act(async () => hook.result.current.loginWithBiometrics());
  expect(read).toHaveBeenCalledWith(protectedEntry, expect.objectContaining({ requireAuthentication: true }));
  expect(api.post).toHaveBeenCalledWith('/v1/auth/biometric-login', { biometric_token: biometricToken, device_uuid: 'test-phone' }, expect.any(Object));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(hook.result.current.isAuthenticated).toBe(true);
  expect(hook.result.current.user?.id).toBe(person.id);
  expect(disk.get('site_refresh_token')).toBe('new-refresh');
});

test('logout keeps enrollment and the user can immediately return with biometrics only', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await act(async () => hook.result.current.loginWithBiometrics());
  await act(async () => hook.result.current.logout());
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(disk.has('site_refresh_token')).toBe(false);
  expect(hook.result.current.biometricEnabled).toBe(true);
  expect(disk.get(protectedEntry)).toBe(biometricToken);
  await act(async () => hook.result.current.loginWithBiometrics());
  expect(hook.result.current.isAuthenticated).toBe(true);
});

test('ordinary session expiry does not discard the independent biometric enrollment', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await act(async () => hook.result.current.loginWithBiometrics());
  const handler = jest.mocked(setOnSessionExpired).mock.calls[0][0];
  await act(async () => { handler?.(); });
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(hook.result.current.biometricEnabled).toBe(true);
});

test('cancelled biometric authentication does not contact the server or remove the enrollment', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  read.mockImplementation(async (key) => {
    if (key === protectedEntry) throw new Error('User canceled');
    return disk.get(key) ?? null;
  });
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow(); });
  expect(api.post).not.toHaveBeenCalled();
  expect(hook.result.current.biometricEnabled).toBe(true);
});

test.each([500, 429])('a temporary server failure %s keeps biometric enrollment for retry', async (status) => {
  seedEnrollment();
  const hook = await mountAuth();
  jest.mocked(api.post).mockRejectedValueOnce({ response: { status } });
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow(); });
  expect(hook.result.current.biometricEnabled).toBe(true);
  expect(disk.has(protectedEntry)).toBe(true);
});

test('a rejected independent token requires original login and new activation', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  jest.mocked(api.post).mockRejectedValueOnce({ response: { status: 401 } });
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow('لم يعد تفعيل البصمة صالحاً'); });
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(disk.has(BIOMETRIC_METADATA_KEY)).toBe(false);
});

test('a protected key invalidated by biometric changes requires original login', async () => {
  seedEnrollment();
  disk.delete(protectedEntry);
  const hook = await mountAuth();
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow('تغيّرت إعدادات'); });
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(api.post).not.toHaveBeenCalled();
});

test('a mismatched server account cannot be authenticated', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  jest.mocked(api.post).mockResolvedValueOnce({ success: true, data: { access_token: 'bad', person: { ...person, id: 99 } } });
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow('تعذر التحقق'); });
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(disk.has(BIOMETRIC_METADATA_KEY)).toBe(false);
});

test('same-account original login retains enrollment and does not repeat the setup offer', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await primaryLogin(hook);
  expect(hook.result.current.biometricEnabled).toBe(true);
  expect(disk.get(protectedEntry)).toBe(biometricToken);
  expect(showAlert).not.toHaveBeenCalled();
});

test('logging in as a different account removes the old enrollment', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await primaryLogin(hook, { ...person, id: 99 });
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(disk.has(BIOMETRIC_METADATA_KEY)).toBe(false);
});

test('disabling biometric login leaves the current session usable', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  await act(async () => hook.result.current.loginWithBiometrics());
  await act(async () => hook.result.current.disableBiometricLogin());
  expect(hook.result.current.isAuthenticated).toBe(true);
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(disk.get('site_refresh_token')).toBe('new-refresh');
});

test('setup choice is remembered once per account and server', async () => {
  const hook = await mountAuth();
  await primaryLogin(hook);
  const later = showAlert.mock.calls[0][0].buttons?.find((button) => button.text === 'لاحقاً');
  act(() => { later?.onPress?.(); });
  await waitFor(() => expect([...disk.keys()].some(key => key.startsWith('device_biometric_setup_'))).toBe(true));
  await act(async () => hook.result.current.logout());
  await primaryLogin(hook);
  expect(showAlert).toHaveBeenCalledTimes(1);
});

test('an enrollment for another server is not available for biometric login', async () => {
  seedEnrollment();
  mockServer = 'https://other.example/api';
  const hook = await mountAuth();
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(hook.result.current.biometricHasEnrollment).toBe(true);
  await act(async () => { await expect(hook.result.current.loginWithBiometrics()).rejects.toThrow(); });
  expect(api.post).not.toHaveBeenCalled();
});

test('an in-flight biometric login cannot sign in after a logout', async () => {
  seedEnrollment();
  const hook = await mountAuth();
  let resolveLogin!: (value: any) => void;
  jest.mocked(api.post).mockImplementationOnce(() => new Promise(resolve => { resolveLogin = resolve; }));
  let pending!: Promise<void>;
  act(() => { pending = hook.result.current.loginWithBiometrics(); });
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  await act(async () => hook.result.current.logout());
  await act(async () => { resolveLogin({ success: true, data: { access_token: 'stale', person } }); await pending; });
  expect(hook.result.current.isAuthenticated).toBe(false);
  expect(disk.has('site_access_token')).toBe(false);
});

test('existing refresh-token biometric credentials migrate without being treated as independent credentials', async () => {
  disk.set('device_biometric_enabled_v1', 'true');
  disk.set('device_biometric_credential_v1', JSON.stringify({ refreshToken: 'old', personId: 23 }));
  const hook = await mountAuth();
  expect(hook.result.current.biometricEnabled).toBe(false);
  expect(disk.has('device_biometric_credential_v1')).toBe(false);
});

test('Touch ID, Face ID, weak methods and device setup have the same availability rules as Takaful', async () => {
  expect(await getBiometricAvailability()).toEqual({ status: 'ready', method: 'face' });
  jest.mocked(LocalAuthentication.supportedAuthenticationTypesAsync).mockResolvedValue([1]);
  expect(await getBiometricAvailability()).toEqual({ status: 'ready', method: 'fingerprint' });
  jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(2);
  expect((await getBiometricAvailability()).status).toBe('weak');
  jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(0);
  jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValue(false);
  expect((await getBiometricAvailability()).status).toBe('setup');
});

test('iOS Expo Go explains that an installed app is required; web is unsupported', async () => {
  (Constants as any).executionEnvironment = 'storeClient';
  expect((await getBiometricAvailability()).status).toBe('expoGo');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  expect((await getBiometricAvailability()).status).toBe('unsupported');
});

test('release builds require HTTPS for biometric enrollment, while development supports local HTTP', async () => {
  mockServer = 'http://192.168.1.10:8000/api';
  Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: false });
  expect((await getBiometricAvailability()).status).toBe('insecureServer');
  Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: true });
  expect((await getBiometricAvailability()).status).toBe('ready');
});

test('setup choices on one server do not suppress another server setup offer', async () => {
  await rememberBiometricSetupChoice(person.id, 'https://old.example/api');
  const hook = await mountAuth();
  await primaryLogin(hook);
  expect(showAlert).toHaveBeenCalledTimes(1);
});
