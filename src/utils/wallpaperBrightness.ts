import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import bundledSiteSettings from '../data/savedSiteSettings.json';
import {
  auth,
  db,
  isFirestoreOfflineError,
  isVerifiedAdminUser,
  verifyServerAdminSession,
} from '../firebase.ts';
import { saveGlobalUnifiedWallpaper } from './globalWallpapers.ts';

export const MIN_WALLPAPER_BRIGHTNESS = 20;
export const MAX_WALLPAPER_BRIGHTNESS = 100;
export const DEFAULT_WALLPAPER_BRIGHTNESS = 100;

const BRIGHTNESS_STORAGE_KEY = 'aniverse_wallpaper_brightness_v1';
export const GLOBAL_WALLPAPER_STORAGE_KEY = 'aniverse_global_wallpaper_v1';
const PERSONAL_BG_STORAGE_KEY = 'aniverse_site_bg_v1';
const CLOUD_TTL_MS = 15 * 60 * 1000;
const SERVER_SETTINGS_TTL_MS = 60 * 1000;
const SYNC_TIMEOUT_MS = 4000;

export const WALLPAPER_BRIGHTNESS_UPDATED_EVENT = 'aniverse:wallpaper-brightness-updated';
export const GLOBAL_WALLPAPER_UPDATED_EVENT = 'aniverse:global-wallpaper-updated';

interface StoredBrightnessState {
  wallpaperBrightness: number;
  updatedAtMs: number;
  lastCheckedAtMs: number;
}

export interface StoredGlobalWallpaperState {
  wallpaperUrl: string;
  wallpaperClarityBoost: boolean;
  updatedAtMs: number;
  lastCheckedAtMs: number;
}

export function clampWallpaperBrightness(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_WALLPAPER_BRIGHTNESS;
  return Math.min(MAX_WALLPAPER_BRIGHTNESS, Math.max(MIN_WALLPAPER_BRIGHTNESS, Math.round(num)));
}

function sanitizePublicWallpaperUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : '';
  } catch {
    return '';
  }
}

function readBundledBrightness(): number {
  const raw = (bundledSiteSettings as { wallpaperBrightness?: unknown })?.wallpaperBrightness;
  return clampWallpaperBrightness(raw);
}

function readBundledWallpaperState(): StoredGlobalWallpaperState {
  const raw = bundledSiteSettings as {
    wallpaperUrl?: unknown;
    wallpaperClarityBoost?: unknown;
  };
  return {
    wallpaperUrl: sanitizePublicWallpaperUrl(raw?.wallpaperUrl),
    wallpaperClarityBoost: raw?.wallpaperClarityBoost === true,
    updatedAtMs: 0,
    lastCheckedAtMs: 0,
  };
}

function readLocalBrightnessState(): StoredBrightnessState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BRIGHTNESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBrightnessState>;
    if (typeof parsed?.wallpaperBrightness !== 'number') return null;
    return {
      wallpaperBrightness: clampWallpaperBrightness(parsed.wallpaperBrightness),
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
      lastCheckedAtMs: typeof parsed.lastCheckedAtMs === 'number' ? parsed.lastCheckedAtMs : 0,
    };
  } catch {
    return null;
  }
}

function writeLocalBrightnessState(state: StoredBrightnessState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRIGHTNESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage quota errors cleanly
  }
}

export function getSavedGlobalWallpaperState(): StoredGlobalWallpaperState {
  const fallback = readBundledWallpaperState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(GLOBAL_WALLPAPER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredGlobalWallpaperState>;
    return {
      wallpaperUrl: sanitizePublicWallpaperUrl(parsed?.wallpaperUrl),
      wallpaperClarityBoost: parsed?.wallpaperClarityBoost === true,
      updatedAtMs: typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
      lastCheckedAtMs: typeof parsed?.lastCheckedAtMs === 'number' ? parsed.lastCheckedAtMs : 0,
    };
  } catch {
    return fallback;
  }
}

function writeLocalGlobalWallpaperState(state: StoredGlobalWallpaperState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GLOBAL_WALLPAPER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Never wipe existing wallpaper cache on storage error
  }
}

export function getEffectiveClarityBoost(): boolean {
  if (typeof window !== 'undefined') {
    try {
      const rawPersonal = window.localStorage.getItem(PERSONAL_BG_STORAGE_KEY);
      if (rawPersonal) {
        const parsed = JSON.parse(rawPersonal) as { clarityBoost?: unknown };
        if (typeof parsed?.clarityBoost === 'boolean') {
          return parsed.clarityBoost;
        }
      }
    } catch {
      // Ignore parse issues
    }
  }
  return getSavedGlobalWallpaperState().wallpaperClarityBoost;
}

export function getSavedWallpaperBrightness(): number {
  const local = readLocalBrightnessState();
  if (local) return local.wallpaperBrightness;
  return readBundledBrightness();
}

export function computeWallpaperCssValues(
  brightnessPct: number,
  clarityBoost = false
): {
  brightnessPct: number;
  cssFilter: string;
  dimOpacity: string;
} {
  const safe = clampWallpaperBrightness(brightnessPct);
  // Separate overlay opacity above the wallpaper ONLY — original background image pixels remain untouched
  // At 100% -> 0.000 (100% vivid original wallpaper); at 20% -> 0.780 (comfortable night veil)
  const dimOpacity = Math.max(0, Math.min(0.82, ((100 - safe) / 80) * 0.78)).toFixed(3);
  return {
    brightnessPct: safe,
    cssFilter: clarityBoost ? 'contrast(1.04) saturate(1.05)' : 'none',
    dimOpacity,
  };
}

export function applyWallpaperBrightnessCss(
  brightnessPct: number,
  clarityBoostOverride?: boolean
): void {
  if (typeof document === 'undefined') return;
  const boost =
    typeof clarityBoostOverride === 'boolean'
      ? clarityBoostOverride
      : getEffectiveClarityBoost();
  const { cssFilter, dimOpacity } = computeWallpaperCssValues(brightnessPct, boost);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--aniverse-bg-filter', cssFilter);
  rootStyle.setProperty('--aniverse-bg-dim-opacity', dimOpacity);
}

function emitBrightnessChanged(brightnessPct: number): void {
  applyWallpaperBrightnessCss(brightnessPct);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<number>(WALLPAPER_BRIGHTNESS_UPDATED_EVENT, { detail: brightnessPct })
    );
  }
}

function emitGlobalWallpaperChanged(state: StoredGlobalWallpaperState): void {
  applyWallpaperBrightnessCss(getSavedWallpaperBrightness(), state.wallpaperClarityBoost);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<StoredGlobalWallpaperState>(GLOBAL_WALLPAPER_UPDATED_EVENT, {
        detail: state,
      })
    );
  }
}

let inFlightBrightnessSync: Promise<number> | null = null;

interface ServerSiteSettingsResponse {
  wallpaperBrightness: number;
  wallpaperUrl: string;
  wallpaperClarityBoost: boolean;
  updatedAtMs: number;
}

async function fetchServerSiteSettings(): Promise<ServerSiteSettingsResponse | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
    const res = await fetch('/api/site-settings', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ok?: boolean;
      wallpaperBrightness?: unknown;
      wallpaperUrl?: unknown;
      wallpaperClarityBoost?: unknown;
      updatedAt?: string | null;
    };
    if (!json?.ok || typeof json.wallpaperBrightness !== 'number') return null;
    const parsedTime = json.updatedAt ? Date.parse(json.updatedAt) : 0;
    return {
      wallpaperBrightness: clampWallpaperBrightness(json.wallpaperBrightness),
      wallpaperUrl: sanitizePublicWallpaperUrl(json.wallpaperUrl),
      wallpaperClarityBoost: json.wallpaperClarityBoost === true,
      updatedAtMs: Number.isFinite(parsedTime) ? parsedTime : 0,
    };
  } catch {
    return null;
  }
}

async function fetchCloudBrightnessSetting(): Promise<{
  wallpaperBrightness: number;
  updatedAtMs: number;
} | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const ref = doc(db, 'siteSettings', 'globalAppearance');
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
    const data = snap.data() as Record<string, unknown>;
    if (typeof data.wallpaperBrightness !== 'number') return null;
    const rawUpdated = data.updatedAt;
    const updatedAtMs =
      rawUpdated instanceof Timestamp
        ? rawUpdated.toMillis()
        : typeof rawUpdated === 'string'
        ? Date.parse(rawUpdated) || 0
        : 0;
    return {
      wallpaperBrightness: clampWallpaperBrightness(data.wallpaperBrightness),
      updatedAtMs,
    };
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (!isFirestoreOfflineError(err)) {
      console.warn('Global brightness cloud read skipped (keeping local/server fallback):', err);
    }
    return null;
  }
}

export async function syncGlobalWallpaperBrightness(
  options: { forceRefresh?: boolean; includeFirestore?: boolean } = {}
): Promise<number> {
  if (typeof window === 'undefined') return getSavedWallpaperBrightness();

  const local = readLocalBrightnessState();
  const cachedWallpaper = getSavedGlobalWallpaperState();
  const current = local?.wallpaperBrightness ?? readBundledBrightness();
  applyWallpaperBrightnessCss(current);

  const now = Date.now();
  const ttlMs = options.includeFirestore ? CLOUD_TTL_MS : SERVER_SETTINGS_TTL_MS;
  const isLocalFresh = Boolean(local && now - local.lastCheckedAtMs < ttlMs);
  if (!options.forceRefresh && isLocalFresh) {
    return current;
  }

  if (inFlightBrightnessSync && !options.forceRefresh) {
    return inFlightBrightnessSync;
  }

  const run = (async () => {
    const [serverRes, cloudRes] = await Promise.all([
      fetchServerSiteSettings(),
      options.includeFirestore ? fetchCloudBrightnessSetting() : Promise.resolve(null),
    ]);

    // Sync global admin wallpaper URL + clarity preference from Express mirror cleanly without Firestore quota
    if (serverRes) {
      const serverUpdated = serverRes.updatedAtMs;
      if (
        serverUpdated >= cachedWallpaper.updatedAtMs ||
        serverRes.wallpaperUrl !== cachedWallpaper.wallpaperUrl ||
        serverRes.wallpaperClarityBoost !== cachedWallpaper.wallpaperClarityBoost
      ) {
        const nextWallpaperState: StoredGlobalWallpaperState = {
          wallpaperUrl: serverRes.wallpaperUrl,
          wallpaperClarityBoost: serverRes.wallpaperClarityBoost,
          updatedAtMs: serverUpdated || Date.now(),
          lastCheckedAtMs: Date.now(),
        };
        writeLocalGlobalWallpaperState(nextWallpaperState);
        emitGlobalWallpaperChanged(nextWallpaperState);
      }
    }

    const candidates: Array<{ wallpaperBrightness: number; updatedAtMs: number }> = [];
    if (serverRes) candidates.push(serverRes);
    if (cloudRes) candidates.push(cloudRes);
    if (local && local.updatedAtMs > 0) {
      candidates.push({
        wallpaperBrightness: local.wallpaperBrightness,
        updatedAtMs: local.updatedAtMs,
      });
    }

    if (candidates.length === 0) {
      // Preserve existing fallback without dropping background or clearing storage
      writeLocalBrightnessState({
        wallpaperBrightness: current,
        updatedAtMs: local?.updatedAtMs ?? 0,
        lastCheckedAtMs: Date.now(),
      });
      return current;
    }

    // Prefer newest timestamped setting across server mirror & Firestore
    candidates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const chosen = candidates[0];
    writeLocalBrightnessState({
      wallpaperBrightness: chosen.wallpaperBrightness,
      updatedAtMs: chosen.updatedAtMs,
      lastCheckedAtMs: Date.now(),
    });
    emitBrightnessChanged(chosen.wallpaperBrightness);
    return chosen.wallpaperBrightness;
  })();

  inFlightBrightnessSync = run.finally(() => {
    inFlightBrightnessSync = null;
  });
  return inFlightBrightnessSync;
}

export interface SaveBrightnessResult {
  ok: boolean;
  brightness: number;
  cloudSynced: boolean;
  serverSynced: boolean;
  message: string;
}

export async function saveGlobalWallpaperBrightness(
  rawBrightness: number
): Promise<SaveBrightnessResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('يجب تسجيل الدخول بحساب مشرف لتعديل سطوع الخلفية وتعميمه.');
  }
  let okAdmin = isVerifiedAdminUser(user);
  if (!okAdmin) okAdmin = await verifyServerAdminSession(user);
  if (!okAdmin) {
    throw new Error('يجب تسجيل الدخول بحساب مشرف لتعديل سطوع الخلفية وتعميمه.');
  }

  const safeBrightness = clampWallpaperBrightness(rawBrightness);
  const nowMs = Date.now();

  // Apply and cache locally right away
  writeLocalBrightnessState({
    wallpaperBrightness: safeBrightness,
    updatedAtMs: nowMs,
    lastCheckedAtMs: nowMs,
  });
  emitBrightnessChanged(safeBrightness);

  let serverSynced = false;
  let cloudSynced = false;

  // 1. Save to server mirror (survives Firestore quota exhaustion on mobile/published devices)
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/site-settings/brightness', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ wallpaperBrightness: safeBrightness }),
    });
    serverSynced = res.ok;
  } catch {
    serverSynced = false;
  }

  // 2. Save to Firestore siteSettings/globalAppearance
  try {
    const ref = doc(db, 'siteSettings', 'globalAppearance');
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        settingId: 'globalAppearance',
        wallpaperBrightness: safeBrightness,
        isPublic: true,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        wallpaperBrightness: safeBrightness,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    cloudSynced = true;
  } catch (error) {
    console.warn('Global wallpaper brightness Firestore write failed:', error);
    cloudSynced = false;
  }

  if (!serverSynced && !cloudSynced) {
    return {
      ok: false,
      brightness: safeBrightness,
      cloudSynced: false,
      serverSynced: false,
      message: 'تم التطبيق محلياً فقط — تعذّر التعميم للسحابة أو السيرفر حالياً.',
    };
  }

  if (cloudSynced && serverSynced) {
    return {
      ok: true,
      brightness: safeBrightness,
      cloudSynced: true,
      serverSynced: true,
      message: `تم حفظ سطوع الخلفية (${safeBrightness}%) وتعميمه على جميع المستخدمين.`,
    };
  }

  return {
    ok: true,
    brightness: safeBrightness,
    cloudSynced,
    serverSynced,
    message: serverSynced
      ? `تم حفظ سطوع الخلفية (${safeBrightness}%) على السيرفر وتعميمه (السحابة متأخرة مؤقتاً).`
      : `تم حفظ سطوع الخلفية (${safeBrightness}%) في سحابة Firebase بنجاح.`,
  };
}

export interface SaveGlobalWallpaperPayload {
  mode: 'url' | 'upload' | 'reset' | 'clarity-only';
  wallpaperUrl?: string;
  dataUrl?: string;
  clarityBoost?: boolean;
}

export interface SaveGlobalWallpaperResult {
  ok: boolean;
  state: StoredGlobalWallpaperState;
  message: string;
}

export async function saveGlobalWallpaperSetting(
  payload: SaveGlobalWallpaperPayload
): Promise<SaveGlobalWallpaperResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('يجب تسجيل الدخول بحساب مشرف لتغيير خلفية الموقع العامة.');
  }
  let okAdmin = isVerifiedAdminUser(user);
  if (!okAdmin) okAdmin = await verifyServerAdminSession(user);
  if (!okAdmin) {
    throw new Error('يجب تسجيل الدخول بحساب مشرف لتغيير خلفية الموقع العامة.');
  }

  const prev = getSavedGlobalWallpaperState();
  const idToken = await user.getIdToken();
  const res = await fetch('/api/site-settings/wallpaper', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    wallpaperUrl?: unknown;
    wallpaperClarityBoost?: unknown;
    updatedAt?: string | null;
    error?: string;
  };

  if (!res.ok || !json?.ok) {
    return {
      ok: false,
      state: prev,
      message: json?.error || 'تعذّر حفظ الخلفية العامة على السيرفر.',
    };
  }

  const updatedAtMs = json.updatedAt ? Date.parse(json.updatedAt) || Date.now() : Date.now();
  const nextState: StoredGlobalWallpaperState = {
    wallpaperUrl: sanitizePublicWallpaperUrl(json.wallpaperUrl),
    wallpaperClarityBoost: json.wallpaperClarityBoost === true,
    updatedAtMs,
    lastCheckedAtMs: Date.now(),
  };

  writeLocalGlobalWallpaperState(nextState);
  emitGlobalWallpaperChanged(nextState);

  // Mirror to Firestore /siteSettings/globalWallpapers so all clients receive the unified wallpaper live
  try {
    if (payload.mode === 'reset') {
      await saveGlobalUnifiedWallpaper({ mode: 'reset' });
    } else if (payload.mode === 'clarity-only') {
      await saveGlobalUnifiedWallpaper({
        mode: 'clarity-only',
        clarityBoost: nextState.wallpaperClarityBoost,
      });
    } else if (nextState.wallpaperUrl) {
      await saveGlobalUnifiedWallpaper({
        mode: 'url',
        url: nextState.wallpaperUrl,
        clarityBoost: nextState.wallpaperClarityBoost,
      });
    }
  } catch {
    // Non-fatal: server mirror already updated
  }

  const message =
    payload.mode === 'reset'
      ? 'تمت استعادة الخلفية الافتراضية لجميع الزوار.'
      : payload.mode === 'clarity-only'
      ? nextState.wallpaperClarityBoost
        ? 'تم تفعيل تحسين الوضوح الخفيف (contrast 1.04 · saturate 1.05).'
        : 'تم إرجاع الخلفية لألوانها الأصلية بالكامل دون فلاتر.'
      : 'تم حفظ الخلفية بدقتها الأصلية الكاملة وتعميمها على جميع الأجهزة.';

  return { ok: true, state: nextState, message };
}

export function useGlobalWallpaperBrightness(): number {
  const [brightness, setBrightness] = useState<number>(() => getSavedWallpaperBrightness());

  useEffect(() => {
    applyWallpaperBrightnessCss(brightness);
  }, [brightness]);

  useEffect(() => {
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === 'number') {
        setBrightness(clampWallpaperBrightness(detail));
      } else {
        setBrightness(getSavedWallpaperBrightness());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === BRIGHTNESS_STORAGE_KEY || e.key === GLOBAL_WALLPAPER_STORAGE_KEY) {
        const next = getSavedWallpaperBrightness();
        setBrightness(next);
        applyWallpaperBrightnessCss(next);
      }
    };
    window.addEventListener(WALLPAPER_BRIGHTNESS_UPDATED_EVENT, onUpdated);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WALLPAPER_BRIGHTNESS_UPDATED_EVENT, onUpdated);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return brightness;
}
