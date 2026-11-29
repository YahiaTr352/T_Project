import Constants, { ExecutionEnvironment } from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Linking, Platform } from 'react-native';
import { api, API_BASE_URL } from '@/lib/api/alsorayiaClient';
import { getSessionItem, setSessionItem, removeSessionItem } from './sessionStorage';

export const BIOMETRIC_METADATA_KEY = 'device_biometric_enrollment_v2';
export const BIOMETRIC_TOKEN_PREFIX = 'device_biometric_token_v2.';
export const BIOMETRIC_LABEL = 'الدخول بالوجه أو البصمة';
export type BiometricMethod = 'face' | 'fingerprint' | 'biometric';
export type BiometricStatus = 'ready' | 'setup' | 'weak' | 'unsupported' | 'unavailable' | 'expoGo' | 'insecureServer';
export interface BiometricAvailability { status: BiometricStatus; method?: BiometricMethod }
export interface BiometricEnrollment {
  personId: number;
  server: string;
  enrollmentId: string;
  method: BiometricMethod;
}

export const BIOMETRIC_MESSAGES: Record<BiometricStatus, string> = {
  ready: 'فعّل الدخول لهذا الحساب على هذا الهاتف. يبقى التفعيل بعد تسجيل الخروج.',
  setup: 'سجّل وسيلة التحقق في إعدادات هاتفك أولاً.',
  weak: 'سجّل وسيلة تحقق آمنة أخرى يدعمها الهاتف لتسجيل الدخول.',
  unsupported: 'الجهاز لا يدعم الدخول بالوجه أو البصمة داخل التطبيق.',
  unavailable: 'الدخول بالوجه أو البصمة غير متاح الآن.',
  expoGo: 'افتح نسخة التطبيق المثبّتة لاستخدام الدخول بالوجه أو البصمة على iPhone.',
  insecureServer: 'يتطلب الدخول بالوجه أو البصمة اتصالاً آمناً بالخادم.',
};

function nativeAuthentication(): typeof import('expo-local-authentication') {
  // Older installed binaries may not include this native module yet.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-local-authentication');
}

function credentialOptions(enrollment: BiometricEnrollment): SecureStore.SecureStoreOptions {
  return {
    keychainService: `${BIOMETRIC_TOKEN_PREFIX}${enrollment.enrollmentId}`,
    requireAuthentication: true,
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    authenticationPrompt: 'تحقّق لتسجيل الدخول بالوجه أو البصمة',
  };
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return { status: 'unsupported' };
  try {
    const auth = nativeAuthentication();
    const types = await auth.supportedAuthenticationTypesAsync().catch((): import('expo-local-authentication').AuthenticationType[] => []);
    const method = types.length === 1 && types[0] === auth.AuthenticationType.FACIAL_RECOGNITION
      ? 'face' : types.length === 1 && types[0] === auth.AuthenticationType.FINGERPRINT ? 'fingerprint' : 'biometric';
    if (Platform.OS === 'ios' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
      return { status: 'expoGo', method };
    }
    const level = await auth.getEnrolledLevelAsync();
    if (Platform.OS === 'android') {
      const native = requireOptionalNativeModule<{
        getStrongBiometricInfoAsync(): Promise<{ status: 'ready' | 'setup' | 'unsupported' | 'unavailable' } | null>;
      }>('AlsorayiaBiometricDevice');
      const info = await native?.getStrongBiometricInfoAsync().catch(() => null);
      if (info && info.status !== 'ready') {
        return { status: info.status === 'unsupported' && level === auth.SecurityLevel.BIOMETRIC_WEAK ? 'weak' : info.status, method };
      }
    }
    if (!types.length && level !== auth.SecurityLevel.BIOMETRIC_STRONG) return { status: 'unsupported' };
    if (level === auth.SecurityLevel.BIOMETRIC_WEAK) return { status: 'weak', method };
    if (level !== auth.SecurityLevel.BIOMETRIC_STRONG) {
      return { status: await auth.isEnrolledAsync() ? 'unavailable' : 'setup', method };
    }
    if (!SecureStore.canUseBiometricAuthentication()) return { status: 'unavailable', method };
    if (!__DEV__ && !API_BASE_URL.startsWith('https://')) return { status: 'insecureServer' };
    return { status: 'ready', method };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function getBiometricEnrollment(): Promise<BiometricEnrollment | null> {
  const raw = await getSessionItem(BIOMETRIC_METADATA_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as BiometricEnrollment;
    return Number.isSafeInteger(value.personId) && value.personId > 0 &&
      typeof value.server === 'string' && /^https?:\/\//.test(value.server) &&
      /^[a-f0-9-]{36}$/i.test(value.enrollmentId) && ['face', 'fingerprint', 'biometric'].includes(value.method) ? value : null;
  } catch { return null; }
}

export function enrollmentMatches(enrollment: BiometricEnrollment | null, availability: BiometricAvailability, server = API_BASE_URL): boolean {
  return !!enrollment && enrollment.server === server && availability.status === 'ready' &&
    (enrollment.method === 'face') === (availability.method === 'face');
}

export async function deleteBiometricCredential(): Promise<void> {
  const old = await getBiometricEnrollment();
  // Clear the pointer first; failed native deletion cannot leave a usable entry.
  await removeSessionItem(BIOMETRIC_METADATA_KEY);
  if (old && Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(`${BIOMETRIC_TOKEN_PREFIX}${old.enrollmentId}`, credentialOptions(old)).catch(() => {});
  }
}

export async function keepBiometricEnrollmentForAccount(personId: number, server: string): Promise<void> {
  const old = await getBiometricEnrollment();
  if (old && (old.personId !== personId || old.server !== server)) await deleteBiometricCredential();
}

export async function saveBiometricCredential(biometricToken: string, personId: number, server: string): Promise<void> {
  const availability = await getBiometricAvailability();
  if (availability.status !== 'ready') throw new Error(BIOMETRIC_MESSAGES[availability.status]);
  if (server !== API_BASE_URL) throw new Error('تغيّر الخادم. سجّل الدخول مجدداً لتفعيل الميزة.');
  const previous = await getBiometricEnrollment();
  const enrollment: BiometricEnrollment = { personId, server, method: availability.method ?? 'biometric', enrollmentId: Crypto.randomUUID() };
  const entry = `${BIOMETRIC_TOKEN_PREFIX}${enrollment.enrollmentId}`;
  await SecureStore.setItemAsync(entry, biometricToken, credentialOptions(enrollment));
  try {
    if (server !== API_BASE_URL) throw new Error('تغيّر الخادم. سجّل الدخول مجدداً لتفعيل الميزة.');
    await setSessionItem(BIOMETRIC_METADATA_KEY, JSON.stringify(enrollment));
  } catch (error) {
    await SecureStore.deleteItemAsync(entry, credentialOptions(enrollment)).catch(() => {});
    throw error;
  }
  if (previous) await SecureStore.deleteItemAsync(`${BIOMETRIC_TOKEN_PREFIX}${previous.enrollmentId}`, credentialOptions(previous)).catch(() => {});
}

export async function readBiometricCredential(): Promise<{ biometricToken: string; enrollment: BiometricEnrollment } | null> {
  const enrollment = await getBiometricEnrollment();
  const availability = await getBiometricAvailability();
  if (!enrollmentMatches(enrollment, availability) || !enrollment) throw new Error('الدخول بالوجه أو البصمة غير مفعّل على هذا الخادم أو غير متاح على الجهاز.');
  const token = await SecureStore.getItemAsync(`${BIOMETRIC_TOKEN_PREFIX}${enrollment.enrollmentId}`, credentialOptions(enrollment));
  return token && /^[a-f0-9]{64}$/.test(token) ? { biometricToken: token, enrollment } : null;
}

async function setupChoiceKey(personId: number, server: string): Promise<string> {
  return 'device_biometric_setup_' + await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify([personId, server]));
}

export async function rememberBiometricSetupChoice(personId: number, server: string): Promise<void> {
  await setSessionItem(await setupChoiceKey(personId, server), 'true');
}

export async function shouldOfferBiometricSetup(personId: number, server: string): Promise<boolean> {
  if (server !== API_BASE_URL || (!__DEV__ && !server.startsWith('https://'))) return false;
  if (await getSessionItem(await setupChoiceKey(personId, server))) return false;
  const availability = await getBiometricAvailability();
  if (availability.status === 'ready') return !enrollmentMatches(await getBiometricEnrollment(), availability, server);
  return availability.status === 'setup' || availability.status === 'weak';
}

export async function openBiometricSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.BIOMETRIC_ENROLL', [{ key: 'android.provider.extra.BIOMETRIC_AUTHENTICATORS_ALLOWED', value: 15 }]);
      return;
    } catch { /* Some devices expose only fingerprint enrollment. */ }
    try { await Linking.sendIntent('android.settings.FINGERPRINT_ENROLL'); return; } catch { /* Use app settings. */ }
  }
  await Linking.openSettings();
}

export async function migrateLegacyBiometricCredential(): Promise<void> {
  if (Platform.OS === 'web') return;
  // Refresh-token credentials from the first implementation cannot act as
  // independent enrollments. Existing users opt in once to the new mechanism.
  await SecureStore.deleteItemAsync('device_biometric_enabled_v1').catch(() => {});
  await SecureStore.deleteItemAsync('device_biometric_credential_v1', {
    keychainService: 'alsorayia.device-biometric.v1', requireAuthentication: true,
  }).catch(() => {});
}

export async function enrollBiometricLogin(personId: number, server: string): Promise<void> {
  const response = await api.post('/v1/auth/biometric-enrollment', {}, {
    skipGlobalErrorHandler: true, skipRetry: true, _isTokenRetry: true,
  }) as unknown as { success: boolean; data?: { biometric_token?: string } };
  if (!response?.success || !response.data?.biometric_token) throw new Error('تعذّر تفعيل الدخول بالوجه أو البصمة.');
  await saveBiometricCredential(response.data.biometric_token, personId, server);
}
