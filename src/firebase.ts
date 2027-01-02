import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Keep Firebase Auth session persisted locally in the browser across refreshes
// without performing any extra Firestore reads.
export const persistenceReadyPromise: Promise<void> =
  typeof window !== 'undefined'
    ? setPersistence(auth, browserLocalPersistence).catch(() => {
        // Fallback silently to default persistence if restricted by browser privacy mode
      })
    : Promise.resolve();

export const ADMIN_EMAIL = 'rokyg095@gmail.com';
export const LOCAL_AUTH_SESSION_KEY = 'aniverse_auth_session_v1';

export interface LocalAuthSessionMarker {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  provider: 'google' | 'password' | 'other';
  signedInAt: number;
}

export function saveLocalAuthSessionMarker(user: User | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      window.localStorage.removeItem(LOCAL_AUTH_SESSION_KEY);
      return;
    }
    const providerId = user.providerData?.[0]?.providerId || '';
    const provider: LocalAuthSessionMarker['provider'] =
      providerId === 'google.com'
        ? 'google'
        : providerId === 'password'
        ? 'password'
        : 'other';

    // Store strictly non-sensitive display metadata (never passwords or tokens)
    const marker: LocalAuthSessionMarker = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'مستخدم',
      photoURL: user.photoURL || undefined,
      provider,
      signedInAt: Date.now(),
    };
    window.localStorage.setItem(LOCAL_AUTH_SESSION_KEY, JSON.stringify(marker));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalAuthSessionMarker(): LocalAuthSessionMarker | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAuthSessionMarker>;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    return {
      uid: parsed.uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName
          : 'مستخدم',
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : undefined,
      provider:
        parsed.provider === 'google' || parsed.provider === 'password'
          ? parsed.provider
          : 'other',
      signedInAt: typeof parsed.signedInAt === 'number' ? parsed.signedInAt : 0,
    };
  } catch {
    return null;
  }
}

export type AuthErrorKind = 'credentials' | 'network' | 'config' | 'cancelled' | 'other';

export interface ClassifiedAuthError {
  kind: AuthErrorKind;
  messageAr: string;
}

export function classifyFirebaseAuthError(error: unknown): ClassifiedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  const lower = `${code} ${msg}`.toLowerCase();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      kind: 'network',
      messageAr: 'أنت غير متصل بالإنترنت حالياً. تحقّق من الاتصال وحاول مرة أخرى.',
    };
  }

  if (
    code === 'auth/network-request-failed' ||
    code === 'auth/timeout' ||
    /network|fetch|offline|unavailable|connection/i.test(lower)
  ) {
    return {
      kind: 'network',
      messageAr: 'مشكلة اتصال مؤقتة بالخادم. تحقّق من الإنترنت وأعد المحاولة بعد لحظات.',
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      kind: 'credentials',
      messageAr: 'بيانات الدخول غير صحيحة. تأكد من البريد الإلكتروني وكلمة المرور وحاول مرة أخرى.',
    };
  }

  if (code === 'auth/invalid-email') {
    return {
      kind: 'credentials',
      messageAr: 'صيغة البريد الإلكتروني غير صحيحة. أدخل بريداً إلكترونياً صالحاً.',
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      kind: 'credentials',
      messageAr: 'هذا البريد الإلكتروني مسجّل مسبقاً. اختر «تسجيل الدخول» بدلاً من إنشاء حساب جديد.',
    };
  }

  if (code === 'auth/weak-password') {
    return {
      kind: 'credentials',
      messageAr: 'كلمة المرور ضعيفة. يرجى استخدام 6 أحرف أو أرقام على الأقل.',
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      kind: 'network',
      messageAr: 'تم إيقاف المحاولات مؤقتاً بسبب كثرة الطلبات. انتظر قليلاً ثم حاول مجدداً.',
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      kind: 'cancelled',
      messageAr: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.',
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      kind: 'config',
      messageAr:
        'قام المتصفح بحظر النافذة المنبثقة (popup-blocked). جاري التحويل لطريقة الدخول البديلة أو استخدم البريد الإلكتروني.',
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      kind: 'config',
      messageAr:
        'مزوّد الدخول غير مفعّل في Firebase (operation-not-allowed). فعّل Email/Password وGoogle من Authentication → Sign-in method.',
    };
  }

  if (code === 'auth/unauthorized-domain') {
    const host =
      typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : 'نطاق الموقع الحالي';
    return {
      kind: 'config',
      messageAr: `النطاق غير مصرّح به في Firebase (auth/unauthorized-domain). أضف «${host}» إلى Firebase Console → Authentication → Settings → Authorized domains ثم أعد المحاولة.`,
    };
  }

  if (code === 'auth/web-storage-unsupported' || code === 'auth/missing-initial-state') {
    return {
      kind: 'config',
      messageAr:
        'تعذّر إتمام التحويل لأن المتصفح يحظر التخزين المؤقت أو ملفات تعريف الارتباط داخل المعاينة. جرّب فتح الرابط في متصفح مستقل أو سجّل الدخول بالبريد الإلكتروني وكلمة المرور.',
    };
  }

  return {
    kind: 'other',
    messageAr: 'تعذّر إتمام تسجيل الدخول حالياً. تأكد من بياناتك وحاول مرة أخرى.',
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'unavailable' ||
    /client is offline|could not reach cloud firestore backend|network|unavailable/i.test(msg)
  );
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const safeError = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: safeError,
    authInfo: {
      userId: null,
      email: null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: null,
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', { operationType, path, error: safeError });
  throw new Error(JSON.stringify(errInfo));
}

const dynamicAdminEmailsSet = new Set<string>([ADMIN_EMAIL]);
export const ADMIN_EMAILS_CHANGED_EVENT = 'aniverse:admin-emails-changed';

export function updateDynamicAdminEmailsCache(emails: string[]): void {
  dynamicAdminEmailsSet.clear();
  dynamicAdminEmailsSet.add(ADMIN_EMAIL);
  for (const raw of emails) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().toLowerCase();
    if (clean) dynamicAdminEmailsSet.add(clean);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_EMAILS_CHANGED_EVENT));
  }
}

export function clearCachedAdminSession(): void {
  cachedServerAdminCheck = null;
  dynamicAdminEmailsSet.clear();
  dynamicAdminEmailsSet.add(ADMIN_EMAIL);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_EMAILS_CHANGED_EVENT));
  }
}

export function isPrimaryOwnerAdmin(user: User | null): boolean {
  if (!user || !user.email) return false;
  return Boolean(user.emailVerified && user.email.trim().toLowerCase() === ADMIN_EMAIL);
}

export function isVerifiedAdminUser(user: User | null): boolean {
  if (!user || !user.email) return false;
  const cleanEmail = user.email.trim().toLowerCase();
  return Boolean(
    user.emailVerified &&
      (cleanEmail === ADMIN_EMAIL || dynamicAdminEmailsSet.has(cleanEmail))
  );
}

let cachedServerAdminCheck: { uid: string; isAdmin: boolean; checkedAt: number } | null = null;

/**
 * Verifies admin privileges via backend RS256 ID token verification and Firestore config/admins.
 * Strictly non-blocking: errors or permission-denied never throw or sign out a normal user.
 */
export async function verifyServerAdminSession(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) {
    cachedServerAdminCheck = null;
    return false;
  }
  const normalizedEmail = (user.email || '').trim().toLowerCase();
  const now = Date.now();
  if (
    cachedServerAdminCheck &&
    cachedServerAdminCheck.uid === user.uid &&
    now - cachedServerAdminCheck.checkedAt < 60 * 1000
  ) {
    return cachedServerAdminCheck.isAdmin;
  }

  // 1) Preferred: server-side RS256 ID token + dynamic config/admins verification
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/admin-status', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; isAdmin?: boolean; email?: string };
      if (data?.ok && data.isAdmin === true) {
        if (normalizedEmail) {
          dynamicAdminEmailsSet.add(normalizedEmail);
        }
        cachedServerAdminCheck = { uid: user.uid, isAdmin: true, checkedAt: now };
        return true;
      }
      // If server returned isAdmin: false, still double-check direct Firestore rules for freshest dynamic change
    }
  } catch {
    // Non-fatal: proceed to Firestore fallback without blocking login
  }

  // 2) Fallback: check Firestore /config/admins safely (allow get requires isAdmin(), so non-admins simply get permission-denied)
  try {
    const configSnap = await getDoc(doc(db, 'config', 'admins'));
    if (configSnap.exists()) {
      const rawEmails = (configSnap.data() as { emails?: unknown })?.emails;
      if (Array.isArray(rawEmails)) {
        const cleanList = rawEmails.filter((e): e is string => typeof e === 'string');
        updateDynamicAdminEmailsCache(cleanList);
        if (normalizedEmail && dynamicAdminEmailsSet.has(normalizedEmail)) {
          cachedServerAdminCheck = { uid: user.uid, isAdmin: true, checkedAt: now };
          return true;
        }
      }
    }
  } catch {
    // Non-fatal: permission-denied / RESOURCE_EXHAUSTED must never block normal login
  }

  // 3) Fallback: check Firestore admins/{uid} registry safely (swallow quota/permission errors)
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      const data = adminSnap.data() as { role?: unknown } | undefined;
      if (data?.role === 'admin') {
        if (normalizedEmail) {
          dynamicAdminEmailsSet.add(normalizedEmail);
        }
        cachedServerAdminCheck = { uid: user.uid, isAdmin: true, checkedAt: now };
        return true;
      }
    }
  } catch {
    // Non-fatal: RESOURCE_EXHAUSTED / permission-denied must never block normal login
  }

  // 4) Safe final fallback: verified owner / cached admin email check only
  const isOwnerFallback = isVerifiedAdminUser(user);
  cachedServerAdminCheck = { uid: user.uid, isAdmin: isOwnerFallback, checkedAt: now };
  return isOwnerFallback;
}

export async function signInWithGoogleUser(): Promise<User> {
  await persistenceReadyPromise;
  const result = await signInWithPopup(auth, googleProvider);
  saveLocalAuthSessionMarker(result.user);
  return result.user;
}

const GOOGLE_REDIRECT_PENDING_KEY = 'aniverse_google_redirect_pending_v1';

export type GoogleRedirectReason =
  | 'mobile'
  | 'iframe'
  | 'popup-blocked'
  | 'popup-closed'
  | 'unsupported';

export function isCapacitorNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  try {
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch {
    return false;
  }
}

function normalizeAndroidEmail(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    const err = new Error('يرجى إدخال بريد إلكتروني صحيح.') as Error & { code?: string };
    err.code = 'auth/invalid-email';
    throw err;
  }
  return normalized;
}

function isMobileAuthEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  return Boolean(
    navigator.maxTouchPoints > 1 &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
  );
}

function isEmbeddedIframeEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasPendingGoogleRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY));
  } catch {
    return false;
  }
}

function markGoogleRedirectPending(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, String(Date.now()));
  } catch {
    // Ignore storage restrictions
  }
}

function consumeGoogleRedirectPending(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const hadPending = Boolean(window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY));
    if (hadPending) {
      window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    }
    return hadPending;
  } catch {
    return false;
  }
}

async function beginGoogleRedirect(): Promise<void> {
  if (isCapacitorNativePlatform()) {
    const err = new Error(
      'تسجيل الدخول عبر إعادة توجيه Google غير مدعوم داخل تطبيق Android. يرجى استخدام البريد الإلكتروني وكلمة المرور.'
    ) as Error & { code?: string };
    err.code = 'auth/operation-not-supported-in-this-environment';
    throw err;
  }
  await persistenceReadyPromise;
  markGoogleRedirectPending();
  await signInWithRedirect(auth, googleProvider);
}

export async function signInWithGoogleWithRedirectFallback(): Promise<{
  user: User | null;
  redirected: boolean;
  reason?: GoogleRedirectReason;
}> {
  if (isCapacitorNativePlatform()) {
    const err = new Error(
      'يرجى تسجيل الدخول باستخدام البريد الإلكتروني وكلمة المرور داخل تطبيق Android.'
    ) as Error & { code?: string };
    err.code = 'auth/operation-not-supported-in-this-environment';
    throw err;
  }
  await persistenceReadyPromise;
  const embeddedIframe = isEmbeddedIframeEnvironment();
  const mobileEnv = isMobileAuthEnvironment();

  // Always try popup first (including inside AI Studio preview iframes, where
  // third-party storage partitioning can drop signInWithRedirect state on return).
  try {
    const result = await signInWithPopup(auth, googleProvider);
    saveLocalAuthSessionMarker(result.user);
    return { user: result.user, redirected: false };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/popup-blocked') {
      await beginGoogleRedirect();
      return {
        user: null,
        redirected: true,
        reason: embeddedIframe ? 'iframe' : mobileEnv ? 'mobile' : 'popup-blocked',
      };
    }
    if (code === 'auth/operation-not-supported-in-this-environment') {
      await beginGoogleRedirect();
      return {
        user: null,
        redirected: true,
        reason: embeddedIframe ? 'iframe' : 'unsupported',
      };
    }
    if (
      !embeddedIframe &&
      (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request')
    ) {
      await beginGoogleRedirect();
      return {
        user: null,
        redirected: true,
        reason: mobileEnv ? 'mobile' : 'popup-closed',
      };
    }
    throw err;
  }
}

let isRedirectResolving = false;
let redirectResultPromise: Promise<{
  user: User | null;
  error?: ClassifiedAuthError;
  fromRedirect?: boolean;
}> | null = null;

export function resolveGoogleRedirectResult(): Promise<{
  user: User | null;
  error?: ClassifiedAuthError;
  fromRedirect?: boolean;
}> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ user: null });
  }
  if (redirectResultPromise) return redirectResultPromise;

  const hadPending = consumeGoogleRedirectPending();
  isRedirectResolving = true;
  redirectResultPromise = (async () => {
    await persistenceReadyPromise;
    try {
      const result = await getRedirectResult(auth);
      if (result?.user) {
        saveLocalAuthSessionMarker(result.user);
        return { user: result.user, fromRedirect: true };
      }
      await auth.authStateReady();
      if (auth.currentUser) {
        saveLocalAuthSessionMarker(auth.currentUser);
        return { user: auth.currentUser, fromRedirect: hadPending };
      }
      return { user: null, fromRedirect: hadPending };
    } catch (err) {
      return {
        user: null,
        fromRedirect: hadPending,
        error: classifyFirebaseAuthError(err),
      };
    } finally {
      isRedirectResolving = false;
    }
  })();

  return redirectResultPromise;
}

export async function signInWithGoogleAdmin(): Promise<User> {
  return signInWithGoogleUser();
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<User> {
  await persistenceReadyPromise;
  const targetEmail = isCapacitorNativePlatform() ? normalizeAndroidEmail(email) : email.trim();
  const result = await signInWithEmailAndPassword(auth, targetEmail, password);
  saveLocalAuthSessionMarker(result.user);
  return result.user;
}

export async function registerWithEmailAccount(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  await persistenceReadyPromise;
  const targetEmail = isCapacitorNativePlatform() ? normalizeAndroidEmail(email) : email.trim();
  const result = await createUserWithEmailAndPassword(auth, targetEmail, password);
  const cleanName = (displayName || '').trim().slice(0, 60);
  if (cleanName) {
    try {
      await updateProfile(result.user, { displayName: cleanName });
    } catch {
      // Non-fatal profile name update
    }
  }
  saveLocalAuthSessionMarker(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  clearCachedAdminSession();
  saveLocalAuthSessionMarker(null);
  await signOut(auth);
}

export async function signOutAdmin(): Promise<void> {
  await signOutUser();
}

export function subscribeAuthState(
  callback: (user: User | null, ready: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    const resolvedUser = user || auth.currentUser || null;
    if (resolvedUser) {
      saveLocalAuthSessionMarker(resolvedUser);
    } else if (typeof window !== 'undefined') {
      // Do not clear local session marker while a Google redirect result is still being consumed.
      let pendingRedirect = false;
      try {
        pendingRedirect = Boolean(window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY));
      } catch {
        pendingRedirect = false;
      }
      if (!pendingRedirect && !isRedirectResolving && redirectResultPromise) {
        saveLocalAuthSessionMarker(null);
      }
    }
    callback(resolvedUser, true);
  });
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage.getItem('aniverse_fb_conn_checked_v1')) {
      return;
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('aniverse_fb_conn_checked_v1', '1');
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
