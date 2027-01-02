import { useEffect, useState } from 'react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  isFirestoreOfflineError,
  isVerifiedAdminUser,
  verifyServerAdminSession,
} from '../firebase.ts';

export type GlobalUnifiedMode = 'preset' | 'url' | 'upload';
export type GlobalUnifiedPresetId =
  | 'default'
  | 'anime-sky'
  | 'deep-navy'
  | 'aurora-azure'
  | 'twilight-blue';

export type GlobalWatchDefaultMode = 'default' | 'preset' | 'url' | 'upload';
export type GlobalWatchPresetId =
  | 'apple-glass-default'
  | 'obsidian-cinema'
  | 'charcoal-velvet'
  | 'anime-sky';

export interface GlobalWallpapersState {
  unifiedMode: GlobalUnifiedMode;
  unifiedPresetId: GlobalUnifiedPresetId;
  unifiedUrl: string;
  unifiedClarityBoost: boolean;
  providerWallpapers: Record<string, string>;
  watchDefaultMode: GlobalWatchDefaultMode;
  watchDefaultPresetId: GlobalWatchPresetId;
  watchDefaultUrl: string;
  watchDefaultDimLevel: number;
  watchWorkWallpapers: Record<string, string>;
  updatedAtMs: number;
}

export const DEFAULT_GLOBAL_WALLPAPERS_STATE: GlobalWallpapersState = {
  unifiedMode: 'preset',
  unifiedPresetId: 'default',
  unifiedUrl: '',
  unifiedClarityBoost: false,
  providerWallpapers: {},
  watchDefaultMode: 'default',
  watchDefaultPresetId: 'apple-glass-default',
  watchDefaultUrl: '',
  watchDefaultDimLevel: 40,
  watchWorkWallpapers: {},
  updatedAtMs: 0,
};

export const GLOBAL_WALLPAPERS_CACHE_KEY = 'aniverse_global_wallpapers_state_v1';
export const GLOBAL_WALLPAPERS_CHANGED_EVENT = 'aniverse:global-wallpapers-changed';

const SYNC_TIMEOUT_MS = 4000;
const FIRESTORE_CACHE_TTL_MS = 15 * 1000;
const VALID_UNIFIED_PRESETS = new Set<GlobalUnifiedPresetId>([
  'default',
  'anime-sky',
  'deep-navy',
  'aurora-azure',
  'twilight-blue',
]);
const VALID_WATCH_PRESETS = new Set<GlobalWatchPresetId>([
  'apple-glass-default',
  'obsidian-cinema',
  'charcoal-velvet',
  'anime-sky',
]);
const SAFE_KEY_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

let lastCloudFetchAtMs = 0;
let inFlightSync: Promise<GlobalWallpapersState> | null = null;
let liveSubscribersCount = 0;
let unsubscribeFirestoreLive: (() => void) | null = null;

export function isValidSafeWallpaperUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeUrlMap(raw: unknown, maxEntries: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = k.trim();
    if (!SAFE_KEY_REGEX.test(cleanKey)) continue;
    if (!isValidSafeWallpaperUrl(v)) continue;
    out[cleanKey] = String(v).trim();
    if (Object.keys(out).length >= maxEntries) break;
  }
  return out;
}

function clampDim(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 40;
  return Math.min(85, Math.max(0, Math.round(n)));
}

export function sanitizeGlobalWallpapersState(raw: unknown): GlobalWallpapersState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_GLOBAL_WALLPAPERS_STATE;
  }
  const obj = raw as Record<string, unknown>;

  const unifiedUrl = isValidSafeWallpaperUrl(obj.unifiedUrl)
    ? String(obj.unifiedUrl).trim()
    : '';
  const rawUnifiedMode: GlobalUnifiedMode =
    obj.unifiedMode === 'url' || obj.unifiedMode === 'upload' || obj.unifiedMode === 'preset'
      ? obj.unifiedMode
      : 'preset';
  const unifiedMode: GlobalUnifiedMode =
    (rawUnifiedMode === 'url' || rawUnifiedMode === 'upload') && unifiedUrl
      ? rawUnifiedMode
      : 'preset';
  const unifiedPresetId: GlobalUnifiedPresetId =
    typeof obj.unifiedPresetId === 'string' &&
    VALID_UNIFIED_PRESETS.has(obj.unifiedPresetId as GlobalUnifiedPresetId)
      ? (obj.unifiedPresetId as GlobalUnifiedPresetId)
      : 'default';

  const watchDefaultUrl = isValidSafeWallpaperUrl(obj.watchDefaultUrl)
    ? String(obj.watchDefaultUrl).trim()
    : '';
  const rawWatchMode: GlobalWatchDefaultMode =
    obj.watchDefaultMode === 'default' ||
    obj.watchDefaultMode === 'preset' ||
    obj.watchDefaultMode === 'url' ||
    obj.watchDefaultMode === 'upload'
      ? obj.watchDefaultMode
      : 'default';
  const watchDefaultMode: GlobalWatchDefaultMode =
    (rawWatchMode === 'url' || rawWatchMode === 'upload') && !watchDefaultUrl
      ? 'default'
      : rawWatchMode;
  const watchDefaultPresetId: GlobalWatchPresetId =
    typeof obj.watchDefaultPresetId === 'string' &&
    VALID_WATCH_PRESETS.has(obj.watchDefaultPresetId as GlobalWatchPresetId)
      ? (obj.watchDefaultPresetId as GlobalWatchPresetId)
      : 'apple-glass-default';

  let updatedAtMs = 0;
  if (typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)) {
    updatedAtMs = obj.updatedAtMs;
  } else if (typeof obj.updatedAt === 'string') {
    updatedAtMs = Date.parse(obj.updatedAt) || 0;
  } else if (obj.updatedAt instanceof Timestamp) {
    updatedAtMs = obj.updatedAt.toMillis();
  }

  return {
    unifiedMode,
    unifiedPresetId,
    unifiedUrl: unifiedMode === 'preset' ? '' : unifiedUrl,
    unifiedClarityBoost: obj.unifiedClarityBoost === true,
    providerWallpapers: sanitizeUrlMap(obj.providerWallpapers, 30),
    watchDefaultMode,
    watchDefaultPresetId,
    watchDefaultUrl:
      watchDefaultMode === 'url' || watchDefaultMode === 'upload' ? watchDefaultUrl : '',
    watchDefaultDimLevel: clampDim(obj.watchDefaultDimLevel),
    watchWorkWallpapers: sanitizeUrlMap(obj.watchWorkWallpapers, 150),
    updatedAtMs,
  };
}

export function getCachedGlobalWallpapersState(): GlobalWallpapersState {
  if (typeof window === 'undefined') return DEFAULT_GLOBAL_WALLPAPERS_STATE;
  try {
    const raw = window.localStorage.getItem(GLOBAL_WALLPAPERS_CACHE_KEY);
    if (!raw) return DEFAULT_GLOBAL_WALLPAPERS_STATE;
    return sanitizeGlobalWallpapersState(JSON.parse(raw));
  } catch {
    return DEFAULT_GLOBAL_WALLPAPERS_STATE;
  }
}

function writeCache(state: GlobalWallpapersState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GLOBAL_WALLPAPERS_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function statesDiffer(a: GlobalWallpapersState, b: GlobalWallpapersState): boolean {
  return JSON.stringify({ ...a, updatedAtMs: 0 }) !== JSON.stringify({ ...b, updatedAtMs: 0 }) ||
    a.updatedAtMs !== b.updatedAtMs;
}

function emitGlobalWallpapersChanged(state: GlobalWallpapersState): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<GlobalWallpapersState>(GLOBAL_WALLPAPERS_CHANGED_EVENT, { detail: state })
  );
}

function applyIncomingGlobalState(next: GlobalWallpapersState): void {
  const cached = getCachedGlobalWallpapersState();
  if (statesDiffer(cached, next)) {
    writeCache(next);
    emitGlobalWallpapersChanged(next);
  }
}

async function fetchServerGlobalWallpapers(): Promise<GlobalWallpapersState | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
    const res = await fetch('/api/site-settings/global-wallpapers', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    if (!json?.ok) return null;
    return sanitizeGlobalWallpapersState(json);
  } catch {
    return null;
  }
}

async function fetchFirestoreGlobalWallpapers(): Promise<GlobalWallpapersState | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const now = Date.now();
  if (now - lastCloudFetchAtMs < FIRESTORE_CACHE_TTL_MS) {
    return null;
  }
  lastCloudFetchAtMs = now;
  const ref = doc(db, 'siteSettings', 'globalWallpapers');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const snap = await Promise.race([
      getDoc(ref),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SYNC_TIMEOUT_MS);
      }),
    ]);
    if (timer) clearTimeout(timer);
    if (!snap || !snap.exists()) return null;
    return sanitizeGlobalWallpapersState(snap.data());
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (!isFirestoreOfflineError(err)) {
      console.warn('Global wallpapers cloud read skipped (using cache/server):', err);
    }
    return null;
  }
}

export async function syncGlobalWallpapers(forceRefresh = false): Promise<GlobalWallpapersState> {
  if (typeof window === 'undefined') return DEFAULT_GLOBAL_WALLPAPERS_STATE;
  if (inFlightSync && !forceRefresh) return inFlightSync;

  const run = (async () => {
    const cached = getCachedGlobalWallpapersState();
    const [serverState, cloudState] = await Promise.all([
      fetchServerGlobalWallpapers(),
      forceRefresh
        ? ((lastCloudFetchAtMs = 0), fetchFirestoreGlobalWallpapers())
        : fetchFirestoreGlobalWallpapers(),
    ]);

    const candidates: GlobalWallpapersState[] = [];
    if (serverState) candidates.push(serverState);
    if (cloudState) candidates.push(cloudState);
    if (candidates.length === 0) return cached;

    candidates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const freshest = candidates[0];
    if (freshest.updatedAtMs >= cached.updatedAtMs || cached.updatedAtMs === 0) {
      applyIncomingGlobalState(freshest);
      return freshest;
    }
    return cached;
  })();

  inFlightSync = run.finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

/**
 * Shared singleton live subscription for /siteSettings/globalWallpapers.
 * Multiple UI hooks share one single Firestore listener to protect read/realtime quotas.
 */
export function subscribeGlobalWallpapersLive(): () => void {
  if (typeof window === 'undefined') return () => {};
  liveSubscribersCount += 1;

  if (liveSubscribersCount === 1) {
    void syncGlobalWallpapers(false);
    try {
      const ref = doc(db, 'siteSettings', 'globalWallpapers');
      unsubscribeFirestoreLive = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const incoming = sanitizeGlobalWallpapersState(snap.data());
          const cached = getCachedGlobalWallpapersState();
          if (incoming.updatedAtMs >= cached.updatedAtMs || cached.updatedAtMs === 0) {
            applyIncomingGlobalState(incoming);
          }
        },
        (err) => {
          if (!isFirestoreOfflineError(err)) {
            console.warn('Global wallpapers live sync skipped:', err);
          }
        }
      );
    } catch {
      unsubscribeFirestoreLive = null;
    }
  }

  return () => {
    liveSubscribersCount = Math.max(0, liveSubscribersCount - 1);
    if (liveSubscribersCount === 0 && unsubscribeFirestoreLive) {
      try {
        unsubscribeFirestoreLive();
      } catch {
        // ignore unsubscribe errors
      }
      unsubscribeFirestoreLive = null;
    }
  };
}

async function assertAuthorizedAdmin(): Promise<{ uid: string; idToken: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('يرجى تسجيل الدخول بحساب المشرف أولاً.');
  }
  let ok = isVerifiedAdminUser(user);
  if (!ok) {
    ok = await verifyServerAdminSession(user);
  }
  if (!ok) {
    throw new Error('تعديل الخلفيات العامة متاح للمشرفين المعتمدين فقط.');
  }
  const idToken = await user.getIdToken();
  return { uid: user.uid, idToken };
}

async function persistGlobalWallpapersDocToFirestore(
  state: GlobalWallpapersState,
  uid: string
): Promise<boolean> {
  const ref = doc(db, 'siteSettings', 'globalWallpapers');
  const payload = {
    settingId: 'globalWallpapers',
    unifiedMode: state.unifiedMode,
    unifiedPresetId: state.unifiedPresetId,
    unifiedUrl: state.unifiedMode === 'preset' ? '' : state.unifiedUrl.slice(0, 1000),
    unifiedClarityBoost: state.unifiedClarityBoost,
    providerWallpapers: sanitizeUrlMap(state.providerWallpapers, 30),
    watchDefaultMode: state.watchDefaultMode,
    watchDefaultPresetId: state.watchDefaultPresetId,
    watchDefaultUrl:
      state.watchDefaultMode === 'url' || state.watchDefaultMode === 'upload'
        ? state.watchDefaultUrl.slice(0, 1000)
        : '',
    watchDefaultDimLevel: clampDim(state.watchDefaultDimLevel),
    watchWorkWallpapers: sanitizeUrlMap(state.watchWorkWallpapers, 150),
    isPublic: true,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
    return true;
  } catch (err) {
    console.warn('Global wallpapers Firestore write failed:', err);
    return false;
  }
}

async function getLatestBaseState(): Promise<GlobalWallpapersState> {
  const cached = getCachedGlobalWallpapersState();
  try {
    const ref = doc(db, 'siteSettings', 'globalWallpapers');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const cloud = sanitizeGlobalWallpapersState(snap.data());
      if (cloud.updatedAtMs >= cached.updatedAtMs) {
        return cloud;
      }
    }
  } catch {
    // ignore read error; proceed with cached
  }
  return cached;
}

export interface MutateGlobalWallpaperResult {
  ok: boolean;
  state: GlobalWallpapersState;
  error?: string;
}

async function postToServerGlobalWallpapers(
  idToken: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; state?: GlobalWallpapersState; error?: string }> {
  try {
    const res = await fetch('/api/site-settings/global-wallpapers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        error: typeof json?.error === 'string' ? json.error : 'تعذّر الحفظ على السيرفر.',
      };
    }
    return {
      ok: true,
      state: sanitizeGlobalWallpapersState(json),
    };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بالسيرفر.' };
  }
}

export async function saveGlobalUnifiedWallpaper(payload: {
  mode: 'preset' | 'url' | 'upload' | 'reset' | 'clarity-only';
  presetId?: GlobalUnifiedPresetId;
  url?: string;
  dataUrl?: string;
  clarityBoost?: boolean;
}): Promise<MutateGlobalWallpaperResult> {
  try {
    const { uid, idToken } = await assertAuthorizedAdmin();
    const base = await getLatestBaseState();

    if (payload.mode === 'url' && !isValidSafeWallpaperUrl(payload.url)) {
      return {
        ok: false,
        state: base,
        error: 'يرجى إدخال رابط صورة مباشر وصحيح (https:// أو http://).',
      };
    }

    const serverRes = await postToServerGlobalWallpapers(idToken, {
      action: 'set-unified',
      ...payload,
    });

    if (payload.mode === 'upload' && !serverRes.ok) {
      return {
        ok: false,
        state: base,
        error: serverRes.error || 'تعذّر رفع الصورة على السيرفر. استخدم رابط صورة مباشر (URL).',
      };
    }

    let next: GlobalWallpapersState;
    if (serverRes.ok && serverRes.state) {
      next = {
        ...base,
        unifiedMode: serverRes.state.unifiedMode,
        unifiedPresetId: serverRes.state.unifiedPresetId,
        unifiedUrl: serverRes.state.unifiedUrl,
        unifiedClarityBoost: serverRes.state.unifiedClarityBoost,
        updatedAtMs: Date.now(),
      };
    } else {
      const nextPreset =
        payload.presetId && VALID_UNIFIED_PRESETS.has(payload.presetId)
          ? payload.presetId
          : base.unifiedPresetId;
      next = {
        ...base,
        unifiedMode:
          payload.mode === 'reset'
            ? 'preset'
            : payload.mode === 'clarity-only'
            ? base.unifiedMode
            : payload.mode,
        unifiedPresetId: payload.mode === 'reset' ? 'default' : nextPreset,
        unifiedUrl:
          payload.mode === 'reset' || payload.mode === 'preset'
            ? ''
            : payload.mode === 'url'
            ? String(payload.url || '').trim()
            : base.unifiedUrl,
        unifiedClarityBoost:
          payload.mode === 'reset'
            ? false
            : typeof payload.clarityBoost === 'boolean'
            ? payload.clarityBoost
            : base.unifiedClarityBoost,
        updatedAtMs: Date.now(),
      };
    }

    const cloudOk = await persistGlobalWallpapersDocToFirestore(next, uid);
    if (!serverRes.ok && !cloudOk) {
      return {
        ok: false,
        state: base,
        error: 'تعذّر حفظ الخلفية الموحدة في السحابة أو السيرفر.',
      };
    }

    writeCache(next);
    emitGlobalWallpapersChanged(next);
    return { ok: true, state: next };
  } catch (err) {
    return {
      ok: false,
      state: getCachedGlobalWallpapersState(),
      error: err instanceof Error ? err.message : 'تعذّر حفظ الخلفية الموحدة.',
    };
  }
}

export async function saveGlobalProviderWallpaper(payload: {
  providerId: string;
  mode: 'url' | 'upload' | 'clear';
  url?: string;
  dataUrl?: string;
}): Promise<MutateGlobalWallpaperResult> {
  try {
    const cleanId = payload.providerId.trim().toLowerCase();
    if (!SAFE_KEY_REGEX.test(cleanId)) {
      return { ok: false, state: getCachedGlobalWallpapersState(), error: 'معرّف المنصة غير صالح.' };
    }
    const { uid, idToken } = await assertAuthorizedAdmin();
    const base = await getLatestBaseState();

    if (payload.mode === 'url' && !isValidSafeWallpaperUrl(payload.url)) {
      return {
        ok: false,
        state: base,
        error: 'يرجى إدخال رابط صورة صحيح للمنصة.',
      };
    }

    const serverRes = await postToServerGlobalWallpapers(idToken, {
      action: 'set-provider',
      providerId: cleanId,
      mode: payload.mode,
      url: payload.url,
      dataUrl: payload.dataUrl,
    });

    if (payload.mode === 'upload' && !serverRes.ok) {
      return {
        ok: false,
        state: base,
        error: serverRes.error || 'تعذّر رفع خلفية المنصة على السيرفر.',
      };
    }

    const nextProviders = { ...base.providerWallpapers };
    if (serverRes.ok && serverRes.state) {
      if (serverRes.state.providerWallpapers[cleanId]) {
        nextProviders[cleanId] = serverRes.state.providerWallpapers[cleanId];
      } else {
        delete nextProviders[cleanId];
      }
    } else if (payload.mode === 'clear') {
      delete nextProviders[cleanId];
    } else if (payload.mode === 'url' && payload.url) {
      nextProviders[cleanId] = payload.url.trim();
    }

    const next: GlobalWallpapersState = {
      ...base,
      providerWallpapers: nextProviders,
      updatedAtMs: Date.now(),
    };

    const cloudOk = await persistGlobalWallpapersDocToFirestore(next, uid);
    if (!serverRes.ok && !cloudOk) {
      return {
        ok: false,
        state: base,
        error: 'تعذّر حفظ خلفية المنصة في السحابة أو السيرفر.',
      };
    }

    writeCache(next);
    emitGlobalWallpapersChanged(next);
    return { ok: true, state: next };
  } catch (err) {
    return {
      ok: false,
      state: getCachedGlobalWallpapersState(),
      error: err instanceof Error ? err.message : 'تعذّر حفظ خلفية المنصة.',
    };
  }
}

export async function saveGlobalWatchDefaultWallpaper(payload: {
  mode?: 'default' | 'preset' | 'url' | 'upload' | 'reset' | 'dim-only';
  presetId?: GlobalWatchPresetId;
  url?: string;
  dataUrl?: string;
  dimLevel?: number;
}): Promise<MutateGlobalWallpaperResult> {
  try {
    const { uid, idToken } = await assertAuthorizedAdmin();
    const base = await getLatestBaseState();

    if (payload.mode === 'url' && !isValidSafeWallpaperUrl(payload.url)) {
      return {
        ok: false,
        state: base,
        error: 'يرجى إدخال رابط صورة صحيح لخلفية المشاهدة.',
      };
    }

    const serverRes = await postToServerGlobalWallpapers(idToken, {
      action: 'set-watch-default',
      ...payload,
    });

    if (payload.mode === 'upload' && !serverRes.ok) {
      return {
        ok: false,
        state: base,
        error: serverRes.error || 'تعذّر رفع خلفية المشاهدة على السيرفر.',
      };
    }

    let next: GlobalWallpapersState;
    if (serverRes.ok && serverRes.state) {
      next = {
        ...base,
        watchDefaultMode: serverRes.state.watchDefaultMode,
        watchDefaultPresetId: serverRes.state.watchDefaultPresetId,
        watchDefaultUrl: serverRes.state.watchDefaultUrl,
        watchDefaultDimLevel: serverRes.state.watchDefaultDimLevel,
        updatedAtMs: Date.now(),
      };
    } else {
      const nextMode =
        payload.mode === 'reset' || payload.mode === 'default'
          ? 'default'
          : payload.mode === 'dim-only' || !payload.mode
          ? base.watchDefaultMode
          : payload.mode;
      const nextPreset =
        payload.presetId && VALID_WATCH_PRESETS.has(payload.presetId)
          ? payload.presetId
          : base.watchDefaultPresetId;
      next = {
        ...base,
        watchDefaultMode: nextMode,
        watchDefaultPresetId: payload.mode === 'reset' ? 'apple-glass-default' : nextPreset,
        watchDefaultUrl:
          nextMode === 'url'
            ? String(payload.url || '').trim()
            : nextMode === 'upload'
            ? base.watchDefaultUrl
            : '',
        watchDefaultDimLevel:
          payload.mode === 'reset'
            ? 40
            : typeof payload.dimLevel === 'number'
            ? clampDim(payload.dimLevel)
            : base.watchDefaultDimLevel,
        updatedAtMs: Date.now(),
      };
    }

    const cloudOk = await persistGlobalWallpapersDocToFirestore(next, uid);
    if (!serverRes.ok && !cloudOk) {
      return {
        ok: false,
        state: base,
        error: 'تعذّر حفظ خلفية المشاهدة العامة في السحابة أو السيرفر.',
      };
    }

    writeCache(next);
    emitGlobalWallpapersChanged(next);
    return { ok: true, state: next };
  } catch (err) {
    return {
      ok: false,
      state: getCachedGlobalWallpapersState(),
      error: err instanceof Error ? err.message : 'تعذّر حفظ خلفية المشاهدة.',
    };
  }
}

export async function saveGlobalWatchWorkWallpaper(payload: {
  seriesId: string;
  mode: 'url' | 'upload' | 'clear';
  url?: string;
  dataUrl?: string;
}): Promise<MutateGlobalWallpaperResult> {
  try {
    const cleanId = payload.seriesId.trim();
    if (!SAFE_KEY_REGEX.test(cleanId)) {
      return {
        ok: false,
        state: getCachedGlobalWallpapersState(),
        error: 'معرّف العمل غير صالح.',
      };
    }
    const { uid, idToken } = await assertAuthorizedAdmin();
    const base = await getLatestBaseState();

    if (payload.mode === 'url' && !isValidSafeWallpaperUrl(payload.url)) {
      return {
        ok: false,
        state: base,
        error: 'يرجى إدخال رابط صورة صحيح لهذا العمل.',
      };
    }

    const serverRes = await postToServerGlobalWallpapers(idToken, {
      action: 'set-watch-work',
      seriesId: cleanId,
      mode: payload.mode,
      url: payload.url,
      dataUrl: payload.dataUrl,
    });

    if (payload.mode === 'upload' && !serverRes.ok) {
      return {
        ok: false,
        state: base,
        error: serverRes.error || 'تعذّر رفع خلفية العمل على السيرفر.',
      };
    }

    const nextWorks = { ...base.watchWorkWallpapers };
    if (serverRes.ok && serverRes.state) {
      if (serverRes.state.watchWorkWallpapers[cleanId]) {
        nextWorks[cleanId] = serverRes.state.watchWorkWallpapers[cleanId];
      } else {
        delete nextWorks[cleanId];
      }
    } else if (payload.mode === 'clear') {
      delete nextWorks[cleanId];
    } else if (payload.mode === 'url' && payload.url) {
      nextWorks[cleanId] = payload.url.trim();
    }

    const next: GlobalWallpapersState = {
      ...base,
      watchWorkWallpapers: nextWorks,
      updatedAtMs: Date.now(),
    };

    const cloudOk = await persistGlobalWallpapersDocToFirestore(next, uid);
    if (!serverRes.ok && !cloudOk) {
      return {
        ok: false,
        state: base,
        error: 'تعذّر حفظ خلفية مشاهدة العمل في السحابة أو السيرفر.',
      };
    }

    writeCache(next);
    emitGlobalWallpapersChanged(next);
    return { ok: true, state: next };
  } catch (err) {
    return {
      ok: false,
      state: getCachedGlobalWallpapersState(),
      error: err instanceof Error ? err.message : 'تعذّر حفظ خلفية العمل.',
    };
  }
}

export function useGlobalWallpapersState(): GlobalWallpapersState {
  const [state, setState] = useState<GlobalWallpapersState>(() =>
    getCachedGlobalWallpapersState()
  );

  useEffect(() => {
    const unsubLive = subscribeGlobalWallpapersLive();
    const refresh = (e: Event) => {
      const custom = e as CustomEvent<GlobalWallpapersState | undefined>;
      if (custom.detail) {
        setState(custom.detail);
      } else {
        setState(getCachedGlobalWallpapersState());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === GLOBAL_WALLPAPERS_CACHE_KEY) {
        setState(getCachedGlobalWallpapersState());
      }
    };
    window.addEventListener(GLOBAL_WALLPAPERS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      unsubLive();
      window.removeEventListener(GLOBAL_WALLPAPERS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return state;
}
