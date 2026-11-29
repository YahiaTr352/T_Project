import { useAlert } from '@/components/ui/AlertModal';
import {
  api,
  API_BASE_URL,
  setOnSessionExpired,
  setOnSitePasswordRequired,
  setOnTokenRefreshed,
  setSiteAccessToken,
} from '@/lib/api/alsorayiaClient';
import {
  getSitePasswordStatus,
  revokeSitePassword,
} from '@/lib/api/sitePasswordApi';
import {
  getSessionItem, setSessionItem, removeSessionItem, clearStoredSession, writeSessionItems,
} from '@/lib/auth/sessionStorage';
import {
  BIOMETRIC_LABEL, BIOMETRIC_MESSAGES, deleteBiometricCredential, enrollBiometricLogin,
  enrollmentMatches, getBiometricAvailability, getBiometricEnrollment,
  keepBiometricEnrollmentForAccount, migrateLegacyBiometricCredential, openBiometricSettings,
  readBiometricCredential, rememberBiometricSetupChoice, shouldOfferBiometricSetup,
  type BiometricStatus,
} from '@/lib/auth/deviceBiometrics';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Alert, AppState } from 'react-native';
import { getDeviceMetadata } from '@/lib/api/devices';

import { refreshAuthToken, type AuthPerson, type AuthTokenResponse } from '@/lib/api/authApi';
import { fetchMyProfile, type MyContact } from '@/lib/api/myProfile';
import { logger } from '@/lib/utils/logger';
import { clearWalkingLedger } from '@/lib/walking/ledger';
import { resetWalkingSyncState } from '@/lib/walking/syncService';

// ==================== الأنواع ====================

export interface AuthenticateOptions {
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  user?: AuthPerson | null;
}

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  hasIdentity: boolean;
  authenticate: (opts?: AuthenticateOptions) => Promise<void>;
  lock: () => Promise<void>;
  lastAuthTime: number | null;
  logout: () => Promise<void>;
  user: AuthPerson | null;
  refreshIdentityProfile: () => Promise<boolean>;
  biometricAvailable: boolean;
  biometricEnabled: boolean;
  biometricBusy: boolean;
  biometricLabel: string;
  biometricStatus: BiometricStatus;
  biometricHasEnrollment: boolean;
  biometricMessage: string;
  enableBiometricLogin: () => Promise<void>;
  disableBiometricLogin: () => Promise<void>;
  loginWithBiometrics: () => Promise<void>;
}

// ==================== الثوابت ====================

const SITE_ACCESS_TOKEN_KEY = 'site_access_token';
const SITE_REFRESH_TOKEN_KEY = 'site_refresh_token';
const SITE_TOKEN_EXPIRES_AT_KEY = 'site_token_expires_at';
const USER_DATA_KEY = 'authenticated_user_data';
const SITE_PASSWORD_STATUS_CACHE_KEY = 'site_password_status_cache';
/** مفاتيح قديمة — تُزال عند القفل */
const LEGACY_AUTH_KEY = 'app_authenticated';
const LEGACY_AUTH_TIME_KEY = 'app_auth_time';

// ==================== دوال التخزين الآمن ====================

export const storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return await getSessionItem(key);
    } catch (error) {
      logger.warn('Storage getItem error:', error);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<boolean> {
    try {
      await setSessionItem(key, value);
      return true;
    } catch (error) {
      logger.warn('Storage setItem error:', error);
      return false;
    }
  },

  async removeItem(key: string): Promise<boolean> {
    try {
      await removeSessionItem(key);
      return true;
    } catch (error) {
      logger.warn('Storage removeItem error:', error);
      return false;
    }
  },
};

// ==================== السياق ====================

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapToAuthPerson(
  p: any,
  fallbackPhone?: string | null,
  contacts?: MyContact[]
): AuthPerson {
  const whatsappContact = contacts
    ?.find((c) => c.type === 'whatsapp' && typeof c.value === 'string' && c.value.trim() !== '')
    ?.value?.trim();
  const hasWhatsapp =
    typeof p.has_whatsapp === 'boolean'
      ? p.has_whatsapp
      : whatsappContact
        ? true
        : contacts
          ? false
          : undefined;
  const whatsappNumber =
    p.whatsapp_number !== undefined ? p.whatsapp_number : (whatsappContact ?? null);

  return {
    id: p.id,
    first_name: p.first_name,
    last_name: p.last_name ?? '',
    full_name: p.full_name,
    avatar: p.avatar ?? null,
    phone: p.phone ?? fallbackPhone ?? null,
    has_whatsapp: hasWhatsapp,
    whatsapp_number: whatsappNumber,
    birth_date: p.birth_date ?? null,
    gender: p.gender ?? null,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { showAlert } = useAlert();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [lastAuthTime, setLastAuthTime] = useState<number | null>(null);
  const [user, setUser] = useState<AuthPerson | null>(null);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus>('unavailable');
  const [biometricHasEnrollment, setBiometricHasEnrollment] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const biometricBusyRef = useRef(false);
  const sessionVersion = useRef(0);
  const biometricLabel = BIOMETRIC_LABEL;
  const biometricMessage = biometricEnabled ? 'مفعّل على هذا الهاتف. يمكنك تسجيل الخروج والعودة بالوجه أو البصمة.'
    : biometricHasEnrollment && biometricStatus === 'ready' ? 'التفعيل المحفوظ يخص حساباً أو خادماً آخر. أوقفه ثم فعّله للحساب الحالي.'
      : BIOMETRIC_MESSAGES[biometricStatus];

  const hasIdentity = user?.id != null;
  const userRef = useRef<AuthPerson | null>(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refreshBiometricState = useCallback(async () => {
    const server = API_BASE_URL;
    const [availability, enrollment] = await Promise.all([getBiometricAvailability(), getBiometricEnrollment()]);
    if (server !== API_BASE_URL) return;
    setBiometricStatus(availability.status);
    setBiometricAvailable(availability.status === 'ready');
    setBiometricHasEnrollment(!!enrollment);
    const enabled = enrollmentMatches(enrollment, availability, server);
    setBiometricEnabled(enabled);
    return enabled;
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshBiometricState().catch(() => {});
    });
    return () => subscription.remove();
  }, [refreshBiometricState]);

  const clearLocalSession = useCallback(async (forgetBiometrics = false) => {
    sessionVersion.current += 1;
    setSiteAccessToken(null);
    userRef.current = null;
    setLastAuthTime(null);
    setUser(null);
    setIsAuthenticated(false);
    if (forgetBiometrics) {
      await deleteBiometricCredential();
      setBiometricEnabled(false);
      setBiometricHasEnrollment(false);
    }
    await clearStoredSession();
    await storage.removeItem(LEGACY_AUTH_KEY);
    await storage.removeItem(LEGACY_AUTH_TIME_KEY);
    await clearWalkingLedger();
    resetWalkingSyncState();
  }, []);

  const lock = useCallback(async () => {
    await clearLocalSession(false);
  }, [clearLocalSession]);

  const lockRef = useRef(clearLocalSession);
  useEffect(() => {
    lockRef.current = clearLocalSession;
  }, [clearLocalSession]);

  useEffect(() => {
    setOnSitePasswordRequired(() => {
      // Public requests made on the login screen cannot revoke an enrollment.
      void getSessionItem(SITE_ACCESS_TOKEN_KEY).then((token) => {
        if (token) return lockRef.current();
      }).catch(() => {});
    });
    setOnSessionExpired((reason?: string) => {
      if (reason === 'SESSION_DISPLACED') {
        // الطرد بسبب تسجيل دخول من جهاز آخر — نقفل الجلسة فوراً ثم نُعلم المستخدم
        void lockRef.current().then(() => {
          Alert.alert(
            'تنبيه أمان الجلسة',
            'تم تسجيل الدخول إلى حسابك من جهاز آخر، وتم إنهاء جلستك على هذا الجهاز لحماية خصوصيتك.',
            [{ text: 'حسناً' }],
            { cancelable: false }
          );
        });
      } else {
        void lockRef.current();
      }
    });
    setOnTokenRefreshed((newToken, expiresIn) => {
      const version = sessionVersion.current;
      setLastAuthTime(Date.now());
      void fetchMyProfile()
        .then((res) => {
          if (version === sessionVersion.current && res?.success && res.data?.person) {
            const mapped = mapToAuthPerson(
              res.data.person,
              userRef.current?.phone ?? null,
              res.data.contacts
            );
            setUser(mapped);
            void storage.setItem(USER_DATA_KEY, JSON.stringify(mapped));
          }
        })
        .catch(() => {});
    });
    return () => {
      setOnSitePasswordRequired(null);
      setOnSessionExpired(null);
      setOnTokenRefreshed(null);
    };
  }, []);

  const checkAuthStatus = useCallback(async () => {
    let version = sessionVersion.current;
    try {
      await migrateLegacyBiometricCredential();
      const biometricReady = await refreshBiometricState();
      if (version !== sessionVersion.current) return;
      const token = await storage.getItem(SITE_ACCESS_TOKEN_KEY);
      const refreshToken = await storage.getItem(SITE_REFRESH_TOKEN_KEY);
      const expStr = await storage.getItem(SITE_TOKEN_EXPIRES_AT_KEY);
      const cachedUserStr = await storage.getItem(USER_DATA_KEY);
      if (version !== sessionVersion.current) return;

      if (cachedUserStr) {
        try {
          setUser(JSON.parse(cachedUserStr));
        } catch {}
      }

      if (token) {
        let isExpired = false;
        if (expStr) {
          const exp = parseInt(expStr, 10);
          if (!Number.isNaN(exp) && Date.now() >= exp) {
            isExpired = true;
          }
        }

        if (!isExpired) {
          setSiteAccessToken(token);
          setIsAuthenticated(true);
          setLastAuthTime(Date.now());

          // التحقق الخلفي الآمن لتحديث بيانات المستخدم وتجديد الجلسة عند الحاجة دون تسجيل خروج مفاجئ
          void (async () => {
            try {
              // فقط إذا كان المستخدم موثقاً بهوية (وجه أو واتساب) نحاول جلب ملفه
              if (cachedUserStr || refreshToken) {
                const prof = await fetchMyProfile();
                if (version !== sessionVersion.current) return;
                if (prof?.success && prof?.data?.person) {
                  const mapped = mapToAuthPerson(
                    prof.data.person,
                    userRef.current?.phone ?? null,
                    prof.data.contacts
                  );
                  setUser(mapped);
                  await storage.setItem(USER_DATA_KEY, JSON.stringify(mapped));
                } else if (!prof?.success && refreshToken) {
                  try {
                    const refreshed = await refreshAuthToken(refreshToken);
                    if (version !== sessionVersion.current) return;
                    if (refreshed?.success && refreshed.data?.access_token) {
                      const newAccess = refreshed.data.access_token;
                      const newExp =
                        Date.now() + (refreshed.data.expires_in ?? 30 * 24 * 3600) * 1000;
                      await storage.setItem(SITE_ACCESS_TOKEN_KEY, newAccess);
                      await storage.setItem(SITE_TOKEN_EXPIRES_AT_KEY, newExp.toString());
                      setSiteAccessToken(newAccess);

                      const updatedProf = await fetchMyProfile();
                      if (version !== sessionVersion.current) return;
                      if (updatedProf?.success && updatedProf?.data?.person) {
                        const mapped = mapToAuthPerson(
                          updatedProf.data.person,
                          userRef.current?.phone ?? null,
                          updatedProf.data.contacts
                        );
                        setUser(mapped);
                        await storage.setItem(USER_DATA_KEY, JSON.stringify(mapped));
                      }
                    } else if (refreshed && !refreshed.success) {
                      // إذا رفض السيرفر التجديد، يجب مسح الجلسة فوراً لمنع بقاء بيانات المستخدم شبحية
                      await clearLocalSession();
                    }
                  } catch {
                    // خطأ شبكة مؤقت — نحافظ على الجلسة الحالية
                  }
                } else if (!prof?.success && !refreshToken) {
                  await clearLocalSession();
                }
              }
            } catch {
              // انقطاع مؤقت في الشبكة — نحافظ على الجلسة
            }
          })();

          return;
        }
      }

      // محاولة تجديد الجلسة تلقائياً عبر refresh_token إن وجد وكان الرمز منتهي الصلاحية
      if (refreshToken) {
        try {
          const refreshed = await refreshAuthToken(refreshToken);
          if (version !== sessionVersion.current) return;
          if (refreshed?.success && refreshed.data?.access_token) {
            const newAccess = refreshed.data.access_token;
            const newExp = Date.now() + (refreshed.data.expires_in ?? 30 * 24 * 3600) * 1000;
            await storage.setItem(SITE_ACCESS_TOKEN_KEY, newAccess);
            await storage.setItem(SITE_TOKEN_EXPIRES_AT_KEY, newExp.toString());
            setSiteAccessToken(newAccess);
            setIsAuthenticated(true);
            setLastAuthTime(Date.now());

            const prof = await fetchMyProfile();
            if (version !== sessionVersion.current) return;
            if (prof?.success && prof?.data?.person) {
              const mapped = mapToAuthPerson(
                prof.data.person,
                userRef.current?.phone ?? null,
                prof.data.contacts
              );
              setUser(mapped);
              await storage.setItem(USER_DATA_KEY, JSON.stringify(mapped));
            }
            return;
          } else if (refreshed && !refreshed.success) {
            await clearLocalSession();
            return;
          }
        } catch (e) {
          logger.warn('[AuthContext] فشل تجديد الرمز تلقائياً:', e);
        }
      }

      // إذا وصلنا هنا، لا يوجد رمز صالح ولا يمكن التجديد: مسح الجلسة والبيانات بالكامل
      if (version !== sessionVersion.current) return;
      await clearLocalSession();
      version = sessionVersion.current;
      // A saved independent enrollment should be usable immediately on the
      // login screen, even while the site's public-access check is pending.
      if (biometricReady) return;

      let requiresPassword = true;
      try {
        const status = await getSitePasswordStatus();
        if (version !== sessionVersion.current) return;
        if (status?.success) {
          requiresPassword = status.requires_password;
          await storage.setItem(
            SITE_PASSWORD_STATUS_CACHE_KEY,
            JSON.stringify({
              requires_password: requiresPassword,
              password_length: status.password_length,
              timestamp: Date.now(),
            })
          );
        }
      } catch (err) {
        if (version !== sessionVersion.current) return;
        logger.warn(
          '[AuthContext] فشل جلب حالة الحماية من الشبكة، محاولة استخدام الكاش المحلي:',
          err
        );
        const cachedStr = await storage.getItem(SITE_PASSWORD_STATUS_CACHE_KEY);
        if (cachedStr) {
          try {
            const cached = JSON.parse(cachedStr);
            requiresPassword = cached.requires_password;
          } catch {
            // تجاهل خطأ التحليل واستمر بالافتراضي
          }
        }
      }

      if (version !== sessionVersion.current) return;
      if (!requiresPassword) {
        setIsAuthenticated(true);
        setLastAuthTime(Date.now());
        return;
      }

      setIsAuthenticated(false);
    } catch {
      if (version !== sessionVersion.current) return;
      setSiteAccessToken(null);
      setIsAuthenticated(false);
    }
  }, [clearLocalSession, refreshBiometricState]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      await checkAuthStatus();
      if (!cancelled) setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [checkAuthStatus]);

  const enableBiometricLogin = useCallback(async () => {
    if (biometricBusyRef.current) return;
    biometricBusyRef.current = true;
    setBiometricBusy(true);
    const version = sessionVersion.current;
    const server = API_BASE_URL;
    try {
      const availability = await getBiometricAvailability();
      if (availability.status !== 'ready') throw new Error(BIOMETRIC_MESSAGES[availability.status]);
      const profile = await fetchMyProfile();
      const person = profile?.data?.person;
      if (!profile?.success || !person || person.id !== userRef.current?.id ||
          !['face', 'whatsapp'].includes(profile.data?.auth_method ?? '')) {
        throw new Error('يلزم تسجيل الدخول بالواتساب أو ببصمة الوجه أولاً لتفعيل الدخول السريع.');
      }
      if (version !== sessionVersion.current) return;
      await enrollBiometricLogin(person.id, server);
      if (version !== sessionVersion.current) {
        await deleteBiometricCredential();
        return;
      }
      await rememberBiometricSetupChoice(person.id, server).catch(() => {});
      await refreshBiometricState();
    } finally {
      biometricBusyRef.current = false;
      setBiometricBusy(false);
    }
  }, [refreshBiometricState]);

  const disableBiometricLogin = useCallback(async () => {
    if (biometricBusyRef.current) return;
    biometricBusyRef.current = true;
    setBiometricBusy(true);
    try {
      await deleteBiometricCredential();
      setBiometricEnabled(false);
      setBiometricHasEnrollment(false);
    } finally {
      biometricBusyRef.current = false;
      setBiometricBusy(false);
    }
  }, []);

  const authenticate = useCallback(async (opts?: AuthenticateOptions) => {
    // Public site access must not immediately dismiss an enrolled account's
    // login screen after logout. Existing normal sessions still restore above.
    if (!opts?.accessToken && enrollmentMatches(await getBiometricEnrollment(), await getBiometricAvailability())) return;
    sessionVersion.current += 1;
    const version = sessionVersion.current;
    const server = API_BASE_URL;
    setSiteAccessToken(null);
    await clearStoredSession();
    if (opts?.user?.id) await keepBiometricEnrollmentForAccount(opts.user.id, server);
    if (version !== sessionVersion.current) return;
    const THIRTY_DAYS_SEC = 30 * 24 * 3600;
    const durationSeconds =
      opts?.expiresInSeconds != null
        ? opts.expiresInSeconds
        : THIRTY_DAYS_SEC;

    const normalizedUser = opts?.user ? mapToAuthPerson(opts.user) : null;
    await writeSessionItems({
      ...(opts?.accessToken ? { [SITE_ACCESS_TOKEN_KEY]: opts.accessToken, [SITE_TOKEN_EXPIRES_AT_KEY]: String(Date.now() + durationSeconds * 1000) } : {}),
      ...(opts?.refreshToken ? { [SITE_REFRESH_TOKEN_KEY]: opts.refreshToken } : {}),
      ...(normalizedUser ? { [USER_DATA_KEY]: JSON.stringify(normalizedUser) } : {}),
    });
    if (version !== sessionVersion.current) return;
    setSiteAccessToken(opts?.accessToken ?? null);
    userRef.current = normalizedUser;
    setUser(normalizedUser);

    const now = Date.now();
    setLastAuthTime(now);
    setIsAuthenticated(true);
    await refreshBiometricState();
    if (opts?.user?.id && opts.accessToken && await shouldOfferBiometricSetup(opts.user.id, server).catch(() => false) && version === sessionVersion.current) {
      const personId = opts.user.id;
      const availability = await getBiometricAvailability();
      if (version !== sessionVersion.current) return;
      const rememberChoice = () => rememberBiometricSetupChoice(personId, server).catch(() => {});
      const ready = availability.status === 'ready';
      showAlert({
        title: 'فعّل الدخول ببصمة الجهاز',
        message: ready ? 'ادخل إلى حسابك على هذا الهاتف بالوجه أو البصمة، حتى بعد تسجيل الخروج.' : BIOMETRIC_MESSAGES[availability.status],
        type: 'info',
        icon: availability.method === 'face' ? 'scan-outline' : 'finger-print-outline',
        buttons: [
          {
            text: ready ? 'تفعيل الدخول بالبصمة' : 'إعدادات الهاتف',
            icon: ready ? 'shield-checkmark-outline' : 'settings-outline',
            onPress: async () => {
              if (version !== sessionVersion.current) return;
              try {
                if (ready) await enableBiometricLogin();
                else {
                  await openBiometricSettings();
                  await rememberChoice();
                }
              } catch (error) {
                if (version !== sessionVersion.current) return;
                showAlert({
                  title: 'تعذّر إعداد البصمة',
                  message: error instanceof Error ? error.message : 'حاول مرة أخرى من إعدادات التطبيق.',
                  type: 'error',
                });
              }
            },
          },
          { text: 'لاحقاً', style: 'cancel', onPress: rememberChoice },
        ],
      });
    }
  }, [enableBiometricLogin, refreshBiometricState, showAlert]);

  const loginWithBiometrics = useCallback(async () => {
    if (biometricBusyRef.current) return;
    biometricBusyRef.current = true;
    setBiometricBusy(true);
    const version = sessionVersion.current;
    const server = API_BASE_URL;
    try {
      // Only this explicit user action may read the protected credential.
      const credential = await readBiometricCredential();
      if (version !== sessionVersion.current) return;
      if (!credential) {
        await clearLocalSession(true);
        throw new Error('تغيّرت إعدادات بصمة الجهاز أو لم تعد بيانات الدخول متاحة. سجّل الدخول مجدداً بالواتساب أو ببصمة الوجه.');
      }
      const device = await getDeviceMetadata();
      if (version !== sessionVersion.current || server !== API_BASE_URL) return;
      const loggedIn = await api.post('/v1/auth/biometric-login', { biometric_token: credential.biometricToken, ...device }, {
        skipGlobalErrorHandler: true, skipRetry: true, _isTokenRetry: true,
      }) as unknown as AuthTokenResponse;
      if (version !== sessionVersion.current) return;
      if (!loggedIn?.success || !loggedIn.data?.access_token) {
        throw new Error('تعذر استعادة الجلسة. حاول مجدداً أو استخدم الواتساب أو بصمة الوجه.');
      }
      if (loggedIn.data.person?.id !== credential.enrollment.personId) {
        await clearLocalSession(true);
        throw new Error('تعذر التحقق من الحساب. سجّل الدخول مجدداً بالطريقة المعتادة.');
      }
      const normalized = mapToAuthPerson(loggedIn.data.person);
      await writeSessionItems({
        [SITE_ACCESS_TOKEN_KEY]: loggedIn.data.access_token,
        ...(loggedIn.data.refresh_token ? { [SITE_REFRESH_TOKEN_KEY]: loggedIn.data.refresh_token } : {}),
        [SITE_TOKEN_EXPIRES_AT_KEY]: String(Date.now() + (loggedIn.data.expires_in ?? 30 * 24 * 3600) * 1000),
        [USER_DATA_KEY]: JSON.stringify(normalized),
      });
      if (version !== sessionVersion.current) return;
      setSiteAccessToken(loggedIn.data.access_token);
      userRef.current = normalized;
      setUser(normalized);
      setLastAuthTime(Date.now());
      setIsAuthenticated(true);
    } catch (error: any) {
      if (version !== sessionVersion.current) {
        if (error instanceof Error) throw error;
        return;
      }
      setSiteAccessToken(null);
      if ([401, 403].includes(error?.response?.status)) {
        await clearLocalSession(true);
        throw new Error('لم يعد تفعيل البصمة صالحاً. سجّل الدخول بالطريقة المعتادة لتفعيله مجدداً.');
      }
      throw new Error(error?.response ? 'تعذر الاتصال بالخادم، حاول مجدداً.' :
        error?.message?.startsWith('تعذر') || error?.message?.startsWith('سجّل') ? error.message :
        'لم يكتمل التحقق ببصمة الجهاز. يمكنك إعادة المحاولة أو استخدام طرق الدخول الأخرى.');
    } finally {
      biometricBusyRef.current = false;
      setBiometricBusy(false);
    }
  }, [clearLocalSession]);

  const logout = useCallback(async () => {
    const token = await storage.getItem(SITE_ACCESS_TOKEN_KEY);
    if (token) {
      try {
        await revokeSitePassword(token);
      } catch {
        /* أفضل جهد */
      }
    }
    await clearLocalSession();
  }, [clearLocalSession]);

  const refreshIdentityProfile = useCallback(async (): Promise<boolean> => {
    const version = sessionVersion.current;
    try {
      const res = await fetchMyProfile();
      if (version !== sessionVersion.current || !res.success || !res.data?.person) {
        return false;
      }
      const nextUser = mapToAuthPerson(
        res.data.person,
        userRef.current?.phone ?? null,
        res.data.contacts
      );
      setUser(nextUser);
      await storage.setItem(USER_DATA_KEY, JSON.stringify(nextUser));
      return true;
    } catch {
      return false;
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        hasIdentity,
        authenticate,
        lock,
        lastAuthTime,
        logout,
        user,
        refreshIdentityProfile,
        biometricAvailable,
        biometricEnabled,
        biometricBusy,
        biometricLabel,
        biometricStatus,
        biometricHasEnrollment,
        biometricMessage,
        enableBiometricLogin,
        disableBiometricLogin,
        loginWithBiometrics,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
