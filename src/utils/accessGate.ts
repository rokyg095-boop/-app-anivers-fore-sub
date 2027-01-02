import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  isVerifiedAdminUser,
  isFirestoreOfflineError,
  OperationType,
  handleFirestoreError,
} from '../firebase.ts';

export const ACCESS_GATE_STORAGE_KEY = 'aniverse_access_unlock_v1';
export const ACCESS_GATE_UPDATED_EVENT = 'aniverse-access-gate-updated';

// No hardcoded passcode hash in client bundle; configured strictly via Firestore/admin panel.
const DEFAULT_PASSCODE_HASH = '';
const ACCESS_GATE_CACHE_TTL_MS = 10 * 60 * 1000;
let cachedGateConfig: { config: AccessGateConfig; fetchedAt: number } | null = null;

export interface AccessGateConfig {
  enabled: boolean;
  passcodeHash: string;
  gateVersion: number;
  source: 'cloud' | 'default';
}

export async function hashPasscode(code: string): Promise<string> {
  const normalized = code.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function getDefaultAccessGateConfig(): AccessGateConfig {
  return {
    // Email/Google auth is now the primary entry gate; invite code is backup/disabled by default.
    enabled: false,
    passcodeHash: DEFAULT_PASSCODE_HASH,
    gateVersion: 1,
    source: 'default',
  };
}

/**
 * Returns the local/default access gate config without performing any Firestore reads
 * during normal visitor sign-in so quota errors can never block regular users.
 */
export async function fetchAccessGateConfig(
  options: { checkCloud?: boolean; forceRefresh?: boolean } = {}
): Promise<AccessGateConfig> {
  if (!options.checkCloud) {
    return getDefaultAccessGateConfig();
  }
  if (
    !options.forceRefresh &&
    cachedGateConfig &&
    Date.now() - cachedGateConfig.fetchedAt < ACCESS_GATE_CACHE_TTL_MS
  ) {
    return cachedGateConfig.config;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cachedGateConfig?.config || getDefaultAccessGateConfig();
  }
  const ref = doc(db, 'siteSettings', 'accessGate');
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    const snap = await Promise.race([
      getDoc(ref),
      new Promise<null>((resolve) => {
        timerId = setTimeout(() => resolve(null), 3500);
      }),
    ]);
    if (timerId) clearTimeout(timerId);
    if (!snap || !snap.exists()) {
      const def = getDefaultAccessGateConfig();
      cachedGateConfig = { config: def, fetchedAt: Date.now() };
      return def;
    }
    const data = snap.data() as Record<string, unknown>;
    const enabled = typeof data.enabled === 'boolean' ? data.enabled : false;
    const passcodeHash =
      typeof data.passcodeHash === 'string' && /^[a-f0-9]{64}$/.test(data.passcodeHash)
        ? data.passcodeHash
        : DEFAULT_PASSCODE_HASH;
    const gateVersion =
      typeof data.gateVersion === 'number' && data.gateVersion >= 1
        ? Math.floor(data.gateVersion)
        : 1;

    const resolved: AccessGateConfig = {
      enabled,
      passcodeHash,
      gateVersion,
      source: 'cloud',
    };
    cachedGateConfig = { config: resolved, fetchedAt: Date.now() };
    return resolved;
  } catch (error) {
    if (timerId) clearTimeout(timerId);
    if (isFirestoreOfflineError(error)) {
      console.warn('Access gate check fell back to defaults while offline.');
    } else {
      console.warn('Access gate cloud read skipped (users are not blocked):', error);
    }
    return cachedGateConfig?.config || getDefaultAccessGateConfig();
  }
}

interface StoredUnlockPayload {
  hash: string;
  gateVersion: number;
  unlockedAt: number;
}

export function isAccessUnlockedLocally(config: AccessGateConfig): boolean {
  if (!config.enabled) return false;
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(ACCESS_GATE_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredUnlockPayload>;
    return (
      parsed.hash === config.passcodeHash &&
      parsed.gateVersion === config.gateVersion
    );
  } catch {
    return false;
  }
}

export async function verifyAndUnlockPasscode(
  inputCode: string,
  config: AccessGateConfig
): Promise<boolean> {
  const trimmed = inputCode.trim();
  if (!trimmed) return false;

  if (!config.passcodeHash) return false;
  const enteredHash = await hashPasscode(trimmed);
  if (enteredHash !== config.passcodeHash) {
    return false;
  }

  if (typeof window !== 'undefined') {
    const payload: StoredUnlockPayload = {
      hash: config.passcodeHash,
      gateVersion: config.gateVersion,
      unlockedAt: Date.now(),
    };
    window.localStorage.setItem(ACCESS_GATE_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new Event(ACCESS_GATE_UPDATED_EVENT));
  }
  return true;
}

export function clearStoredAccessUnlock(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_GATE_STORAGE_KEY);
  window.dispatchEvent(new Event(ACCESS_GATE_UPDATED_EVENT));
}

export async function saveAccessGateSettings(params: {
  enabled: boolean;
  newPasscode?: string;
}): Promise<AccessGateConfig> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('يجب تسجيل الدخول بحساب مالك الموقع لتعديل إعدادات رمز الدخول.');
  }

  const docPath = 'siteSettings/accessGate';
  const ref = doc(db, 'siteSettings', 'accessGate');

  let existingExists = false;
  let currentHash = DEFAULT_PASSCODE_HASH;
  let currentVersion = 1;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      existingExists = true;
      const data = snap.data() as Record<string, unknown>;
      if (typeof data.passcodeHash === 'string' && /^[a-f0-9]{64}$/.test(data.passcodeHash)) {
        currentHash = data.passcodeHash;
      }
      if (typeof data.gateVersion === 'number' && data.gateVersion >= 1) {
        currentVersion = Math.floor(data.gateVersion);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const trimmedNewCode = (params.newPasscode || '').trim();
  let nextHash = currentHash;
  let nextVersion = currentVersion;

  if (trimmedNewCode.length > 0) {
    if (trimmedNewCode.length < 3 || trimmedNewCode.length > 64) {
      throw new Error('يجب أن يتكون رمز الدخول من 3 إلى 64 حرفاً أو رقماً.');
    }
    nextHash = await hashPasscode(trimmedNewCode);
    nextVersion = existingExists ? Math.min(currentVersion + 1, 1000000) : 1;
  }

  if (!existingExists) {
    try {
      await setDoc(ref, {
        settingId: 'accessGate',
        enabled: params.enabled,
        passcodeHash: nextHash,
        gateVersion: nextVersion,
        isPublic: true,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    try {
      await updateDoc(ref, {
        enabled: params.enabled,
        passcodeHash: nextHash,
        gateVersion: nextVersion,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  const updatedConfig: AccessGateConfig = {
    enabled: params.enabled,
    passcodeHash: nextHash,
    gateVersion: nextVersion,
    source: 'cloud',
  };
  cachedGateConfig = { config: updatedConfig, fetchedAt: Date.now() };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ACCESS_GATE_UPDATED_EVENT, { detail: updatedConfig }));
  }

  return updatedConfig;
}
