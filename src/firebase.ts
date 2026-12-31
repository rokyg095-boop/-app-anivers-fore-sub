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
  initializeFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

// Keep Firebase Auth session persisted locally in the browser across refreshes
// without performing any extra Firestore reads.
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback silently to default persistence if restricted by browser privacy mode
  });
}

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
      messageAr: `النطاق غير مصرح به في Firebase (unauthorized-domain). أضف «${host}» إلى Authentication → Settings → Authorized domains.`,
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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isVerifiedAdminUser(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified && user.email === ADMIN_EMAIL);
}

export async function signInWithGoogleUser(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  saveLocalAuthSessionMarker(result.user);
  return result.user;
}

export async function signInWithGoogleWithRedirectFallback(): Promise<{
  user: User | null;
  redirected: boolean;
}> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    saveLocalAuthSessionMarker(result.user);
    return { user: result.user, redirected: false };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

let redirectResultPromise: Promise<{ user: User | null; error?: ClassifiedAuthError }> | null =
  null;

export function resolveGoogleRedirectResult(): Promise<{
  user: User | null;
  error?: ClassifiedAuthError;
}> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ user: null });
  }
  if (redirectResultPromise) return redirectResultPromise;

  redirectResultPromise = getRedirectResult(auth)
    .then((result) => {
      if (result?.user) {
        saveLocalAuthSessionMarker(result.user);
        return { user: result.user };
      }
      return { user: null };
    })
    .catch((err) => ({
      user: null,
      error: classifyFirebaseAuthError(err),
    }));

  return redirectResultPromise;
}

export async function signInWithGoogleAdmin(): Promise<User> {
  return signInWithGoogleUser();
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  saveLocalAuthSessionMarker(result.user);
  return result.user;
}

export async function registerWithEmailAccount(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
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
    saveLocalAuthSessionMarker(user);
    callback(user, true);
  });
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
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
