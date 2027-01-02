import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  isFirestoreOfflineError,
  isVerifiedAdminUser,
  verifyServerAdminSession,
} from '../firebase.ts';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';

export type AuthWallpaperMode = 'preset' | 'url' | 'upload';
export type SplashBgType = 'image' | 'video' | 'poster-wall';

export type AuthWallpaperPresetId =
  | 'obsidian'
  | 'graphite-mist'
  | 'cinema-charcoal'
  | 'anime-sky'
  | 'deep-midnight';

export interface AuthWallpaperPreset {
  id: AuthWallpaperPresetId;
  name: string;
  description: string;
  gradient: string;
  imageUrl?: string;
}

export interface AuthWallpaperConfig {
  mode: AuthWallpaperMode;
  presetId: AuthWallpaperPresetId;
  wallpaperUrl: string;
  clarityBoost: boolean;
  splashBgType: SplashBgType;
  splashVideoUrl: string;
  updatedAtMs: number;
}

export const AUTH_WALLPAPER_PRESETS: AuthWallpaperPreset[] = [
  {
    id: 'obsidian',
    name: 'الأوبسيديان الزجاجي',
    description: 'خلفية داكنة متكيّفة بدون لون أزرق ثابت مع زجاج شفاف.',
    gradient:
      'radial-gradient(circle at 22% 12%, rgba(255, 255, 255, 0.08) 0%, transparent 46%), radial-gradient(circle at 80% 88%, rgba(255, 255, 255, 0.05) 0%, transparent 44%), linear-gradient(160deg, #101014 0%, #09090d 55%, #050507 100%)',
  },
  {
    id: 'graphite-mist',
    name: 'ضباب جرافيت هادئ',
    description: 'تدرج رمادي معدني ناعم يبرز شفافية بطاقة الدخول.',
    gradient:
      'radial-gradient(circle at 75% 18%, rgba(212, 212, 218, 0.16) 0%, transparent 48%), radial-gradient(circle at 20% 82%, rgba(161, 161, 170, 0.1) 0%, transparent 48%), linear-gradient(145deg, #18181d 0%, #101014 50%, #0a0a0d 100%)',
  },
  {
    id: 'cinema-charcoal',
    name: 'فحم سينمائي دافئ',
    description: 'لمسة سينمائية داكنة بتباين مريح للعين.',
    gradient:
      'radial-gradient(circle at 28% 20%, rgba(244, 244, 245, 0.09) 0%, transparent 45%), radial-gradient(circle at 82% 78%, rgba(190, 175, 160, 0.08) 0%, transparent 46%), linear-gradient(165deg, #151416 0%, #0c0c0e 52%, #070709 100%)',
  },
  {
    id: 'deep-midnight',
    name: 'ليل سينمائي عميق',
    description: 'تدرج ليلي محايد عالي العمق والوضوح.',
    gradient:
      'radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.1) 0%, transparent 45%), linear-gradient(180deg, #131318 0%, #0a0a0f 55%, #040406 100%)',
  },
  {
    id: 'anime-sky',
    name: 'مشهد سماء أنمي',
    description: 'صورة سماء أنمي جاهزة عالية الوضوح.',
    gradient: 'linear-gradient(160deg, #101218 0%, #090a0e 100%)',
    imageUrl: animeSkyBg,
  },
];

const DEFAULT_AUTH_WALLPAPER: AuthWallpaperConfig = {
  mode: 'preset',
  presetId: 'obsidian',
  wallpaperUrl: '',
  clarityBoost: false,
  splashBgType: 'image',
  splashVideoUrl: '',
  updatedAtMs: 0,
};

// Strictly isolated keys — never touch App Wallpaper keys (aniverse_site_bg_v2 / aniverse_global_wallpaper_v1)
export const AUTH_WALLPAPER_GLOBAL_CACHE_KEY = 'aniverse_auth_wallpaper_global_v1';
export const AUTH_WALLPAPER_LOCAL_KEY = 'aniverse_auth_wallpaper_local_v1';
export const AUTH_WALLPAPER_CHANGED_EVENT = 'aniverse:auth-wallpaper-changed';

const SYNC_TIMEOUT_MS = 4000;
const FIRESTORE_CACHE_TTL_MS = 20 * 1000;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const VALID_PRESET_IDS = new Set<AuthWallpaperPresetId>(AUTH_WALLPAPER_PRESETS.map((p) => p.id));

let lastFirestoreCheckAtMs = 0;
let inFlightSync: Promise<AuthWallpaperConfig> | null = null;
let authLiveSubscribers = 0;
let unsubscribeAuthLive: (() => void) | null = null;

function sanitizePresetId(raw: unknown): AuthWallpaperPresetId {
  if (typeof raw === 'string' && VALID_PRESET_IDS.has(raw as AuthWallpaperPresetId)) {
    return raw as AuthWallpaperPresetId;
  }
  return 'obsidian';
}

function sanitizeMode(raw: unknown): AuthWallpaperMode {
  if (raw === 'url' || raw === 'upload' || raw === 'preset') {
    return raw;
  }
  return 'preset';
}

export function isValidAuthWallpaperUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (trimmed.startsWith('/api/site-settings/auth-wallpaper-asset')) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeAuthWallpaperUrl(raw: unknown): string {
  return isValidAuthWallpaperUrl(raw) ? String(raw).trim() : '';
}

function sanitizeSplashBgType(raw: unknown): SplashBgType {
  if (raw === 'video' || raw === 'poster-wall') return raw;
  return 'image';
}

export function isValidSplashVideoUrl(raw: unknown): boolean {
  return isValidAuthWallpaperUrl(raw);
}

function sanitizeConfig(raw: unknown): AuthWallpaperConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_AUTH_WALLPAPER;
  const obj = raw as Record<string, unknown>;
  const presetId = sanitizePresetId(obj.presetId ?? obj.authWallpaperPresetId);
  const rawMode = sanitizeMode(obj.mode ?? obj.authWallpaperMode);
  const wallpaperUrl = sanitizeAuthWallpaperUrl(obj.wallpaperUrl ?? obj.authWallpaperUrl);
  const clarityBoost = (obj.clarityBoost ?? obj.authWallpaperClarityBoost) === true;
  const splashBgType = sanitizeSplashBgType(obj.splashBgType);
  const splashVideoUrl = sanitizeAuthWallpaperUrl(obj.splashVideoUrl);

  let updatedAtMs = 0;
  if (typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)) {
    updatedAtMs = obj.updatedAtMs;
  } else if (typeof obj.updatedAt === 'string') {
    updatedAtMs = Date.parse(obj.updatedAt) || 0;
  } else if (typeof obj.authWallpaperUpdatedAt === 'string') {
    updatedAtMs = Date.parse(obj.authWallpaperUpdatedAt) || 0;
  } else if (obj.updatedAt instanceof Timestamp) {
    updatedAtMs = obj.updatedAt.toMillis();
  }

  const effectiveMode: AuthWallpaperMode =
    (rawMode === 'url' || rawMode === 'upload') && wallpaperUrl ? rawMode : 'preset';

  return {
    mode: effectiveMode,
    presetId,
    wallpaperUrl: effectiveMode === 'preset' ? '' : wallpaperUrl,
    clarityBoost,
    splashBgType,
    splashVideoUrl,
    updatedAtMs,
  };
}

export function getAuthWallpaperPreset(presetId: AuthWallpaperPresetId): AuthWallpaperPreset {
  return (
    AUTH_WALLPAPER_PRESETS.find((p) => p.id === presetId) || AUTH_WALLPAPER_PRESETS[0]
  );
}

export function getSavedGlobalAuthWallpaper(): AuthWallpaperConfig {
  if (typeof window === 'undefined') return DEFAULT_AUTH_WALLPAPER;
  try {
    const raw = window.localStorage.getItem(AUTH_WALLPAPER_GLOBAL_CACHE_KEY);
    if (!raw) return DEFAULT_AUTH_WALLPAPER;
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_AUTH_WALLPAPER;
  }
}

export function getSavedLocalAuthWallpaper(): AuthWallpaperConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_WALLPAPER_LOCAL_KEY);
    if (!raw) return null;
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeGlobalCache(config: AuthWallpaperConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTH_WALLPAPER_GLOBAL_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function writeLocalOverride(config: AuthWallpaperConfig | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!config) {
      window.localStorage.removeItem(AUTH_WALLPAPER_LOCAL_KEY);
    } else {
      window.localStorage.setItem(AUTH_WALLPAPER_LOCAL_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveEffectiveAuthWallpaper(
  globalConfig: AuthWallpaperConfig = getSavedGlobalAuthWallpaper(),
  localOverride: AuthWallpaperConfig | null = getSavedLocalAuthWallpaper()
): AuthWallpaperConfig {
  // If an admin updated the global login screen wallpaper more recently than a visitor's local pick,
  // immediately reflect the global wallpaper for visitors opening the page.
  if (localOverride && localOverride.updatedAtMs >= globalConfig.updatedAtMs) {
    return localOverride;
  }
  return globalConfig;
}

export function resolveAuthWallpaperVisuals(config: AuthWallpaperConfig): {
  imageUrl: string | null;
  videoUrl: string | null;
  splashBgType: SplashBgType;
  gradient: string;
  filter: string;
} {
  const preset = getAuthWallpaperPreset(config.presetId);
  const imageUrl =
    (config.mode === 'url' || config.mode === 'upload') && config.wallpaperUrl
      ? config.wallpaperUrl
      : preset.imageUrl || null;
  const videoUrl =
    config.splashBgType === 'video' && config.splashVideoUrl
      ? config.splashVideoUrl
      : null;
  return {
    imageUrl,
    videoUrl,
    splashBgType: config.splashBgType,
    gradient: preset.gradient,
    filter: config.clarityBoost ? 'contrast(1.04) saturate(1.05)' : 'none',
  };
}

function emitAuthWallpaperChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(AUTH_WALLPAPER_CHANGED_EVENT));
}

async function fetchServerAuthWallpaper(): Promise<AuthWallpaperConfig | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
    const res = await fetch('/api/site-settings/auth-wallpaper', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    if (!json?.ok) return null;
    return sanitizeConfig(json);
  } catch {
    return null;
  }
}

async function fetchFirestoreAuthWallpaper(): Promise<AuthWallpaperConfig | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const now = Date.now();
  if (now - lastFirestoreCheckAtMs < FIRESTORE_CACHE_TTL_MS) {
    return null;
  }
  lastFirestoreCheckAtMs = now;
  const ref = doc(db, 'siteSettings', 'authWallpaper');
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
    return sanitizeConfig(snap.data());
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (!isFirestoreOfflineError(err)) {
      console.warn('Auth wallpaper cloud read skipped (using server/local fallback):', err);
    }
    return null;
  }
}

export async function syncAuthWallpaper(forceRefresh = false): Promise<AuthWallpaperConfig> {
  if (typeof window === 'undefined') return DEFAULT_AUTH_WALLPAPER;
  if (inFlightSync && !forceRefresh) return inFlightSync;

  const run = (async () => {
    const cached = getSavedGlobalAuthWallpaper();
    const [serverCfg, cloudCfg] = await Promise.all([
      fetchServerAuthWallpaper(),
      forceRefresh ? ((lastFirestoreCheckAtMs = 0), fetchFirestoreAuthWallpaper()) : fetchFirestoreAuthWallpaper(),
    ]);

    const candidates: AuthWallpaperConfig[] = [];
    if (serverCfg) candidates.push(serverCfg);
    if (cloudCfg) {
      const isServerLocalAsset =
        cloudCfg.mode === 'upload' &&
        cloudCfg.wallpaperUrl.startsWith('/api/site-settings/auth-wallpaper-asset');
      const serverHasAsset =
        serverCfg &&
        serverCfg.mode === 'upload' &&
        serverCfg.wallpaperUrl.startsWith('/api/site-settings/auth-wallpaper-asset');
      if (!isServerLocalAsset || !serverCfg || serverHasAsset) {
        candidates.push(cloudCfg);
      }
    }
    if (candidates.length === 0) {
      return resolveEffectiveAuthWallpaper(cached, getSavedLocalAuthWallpaper());
    }

    candidates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const freshest = candidates[0];
    if (
      freshest.updatedAtMs >= cached.updatedAtMs ||
      freshest.mode !== cached.mode ||
      freshest.presetId !== cached.presetId ||
      freshest.wallpaperUrl !== cached.wallpaperUrl ||
      freshest.clarityBoost !== cached.clarityBoost ||
      freshest.splashBgType !== cached.splashBgType ||
      freshest.splashVideoUrl !== cached.splashVideoUrl
    ) {
      writeGlobalCache(freshest);
      emitAuthWallpaperChanged();
    }
    return resolveEffectiveAuthWallpaper(freshest, getSavedLocalAuthWallpaper());
  })();

  inFlightSync = run.finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

/**
 * Sets a visitor-local preset for the login screen only.
 * Never affects the App Wallpaper or the shared server/Firestore config.
 */
export function selectLocalAuthWallpaperPreset(presetId: AuthWallpaperPresetId): AuthWallpaperConfig {
  const currentGlobal = getSavedGlobalAuthWallpaper();
  const next: AuthWallpaperConfig = {
    mode: 'preset',
    presetId: sanitizePresetId(presetId),
    wallpaperUrl: '',
    clarityBoost: false,
    splashBgType: 'image',
    splashVideoUrl: currentGlobal.splashVideoUrl,
    updatedAtMs: Date.now(),
  };
  writeLocalOverride(next);
  emitAuthWallpaperChanged();
  return next;
}

export function clearLocalAuthWallpaperOverride(): void {
  writeLocalOverride(null);
  emitAuthWallpaperChanged();
}

export async function readAuthWallpaperFileAsDataUrl(
  file: File
): Promise<{ ok: true; dataUrl: string; sizeKb: number } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'الملف المختار ليس صورة صالحة (PNG / JPG / WebP / AVIF).' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'حجم الصورة يتجاوز 12 ميجابايت. اختر صورة أصغر أو استخدم رابطاً مباشراً.',
    };
  }
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read_failed'));
      reader.readAsDataURL(file);
    });
    if (!dataUrl.startsWith('data:image/')) {
      return { ok: false, error: 'تعذّر قراءة بيانات الصورة.' };
    }
    return { ok: true, dataUrl, sizeKb: Math.max(1, Math.round(file.size / 1024)) };
  } catch {
    return { ok: false, error: 'تعذّر قراءة ملف الصورة. جرّب صيغة JPG أو PNG أو WebP.' };
  }
}

export interface SaveGlobalAuthWallpaperPayload {
  mode: 'preset' | 'url' | 'upload' | 'reset' | 'splash-media';
  presetId?: AuthWallpaperPresetId;
  wallpaperUrl?: string;
  dataUrl?: string;
  clarityBoost?: boolean;
  splashBgType?: SplashBgType;
  splashVideoUrl?: string;
}

export interface SaveGlobalAuthWallpaperResult {
  ok: boolean;
  config: AuthWallpaperConfig;
  serverSynced: boolean;
  cloudSynced: boolean;
  message: string;
}

export async function saveGlobalAuthWallpaper(
  payload: SaveGlobalAuthWallpaperPayload
): Promise<SaveGlobalAuthWallpaperResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('تعديل خلفية شاشة الدخول العامة متاح للأدمن فقط.');
  }
  let isAdmin = isVerifiedAdminUser(user);
  if (!isAdmin) {
    isAdmin = await verifyServerAdminSession(user);
  }
  if (!isAdmin) {
    throw new Error('تعديل خلفية شاشة الدخول العامة متاح للأدمن فقط.');
  }

  const currentGlobal = getSavedGlobalAuthWallpaper();
  let serverSynced = false;
  let cloudSynced = false;

  const resolvedSplashType: SplashBgType =
    payload.mode === 'reset'
      ? 'image'
      : payload.splashBgType !== undefined
      ? sanitizeSplashBgType(payload.splashBgType)
      : currentGlobal.splashBgType;

  let resolvedSplashVideoUrl =
    payload.mode === 'reset' ? '' : currentGlobal.splashVideoUrl;
  if (payload.mode !== 'reset' && typeof payload.splashVideoUrl === 'string') {
    const trimmedVideo = payload.splashVideoUrl.trim();
    if (!trimmedVideo) {
      resolvedSplashVideoUrl = '';
    } else if (!isValidSplashVideoUrl(trimmedVideo)) {
      return {
        ok: false,
        config: currentGlobal,
        serverSynced: false,
        cloudSynced: false,
        message: 'يرجى إدخال رابط فيديو MP4 مباشر وصحيح (https:// أو http://).',
      };
    } else {
      resolvedSplashVideoUrl = trimmedVideo.slice(0, 1000);
    }
  }

  let nextMode: AuthWallpaperMode = currentGlobal.mode;
  let nextPresetId: AuthWallpaperPresetId =
    payload.presetId !== undefined ? sanitizePresetId(payload.presetId) : currentGlobal.presetId;
  let nextWallpaperUrl = currentGlobal.wallpaperUrl;

  if (payload.mode === 'reset') {
    nextMode = 'preset';
    nextPresetId = 'obsidian';
    nextWallpaperUrl = '';
  } else if (payload.mode === 'preset') {
    nextMode = 'preset';
    nextWallpaperUrl = '';
  } else if (payload.mode === 'url') {
    const cleanImg = sanitizeAuthWallpaperUrl(payload.wallpaperUrl);
    if (!cleanImg) {
      return {
        ok: false,
        config: currentGlobal,
        serverSynced: false,
        cloudSynced: false,
        message: 'يرجى إدخال رابط صورة مباشر وصحيح (https:// أو http://).',
      };
    }
    nextMode = 'url';
    nextWallpaperUrl = cleanImg;
  } else if (payload.mode === 'upload') {
    nextMode = 'upload';
    nextWallpaperUrl = currentGlobal.wallpaperUrl;
  } else if (payload.mode === 'splash-media') {
    if (typeof payload.wallpaperUrl === 'string') {
      const trimmedImg = payload.wallpaperUrl.trim();
      if (!trimmedImg) {
        if (currentGlobal.mode === 'url') {
          nextMode = 'preset';
          nextWallpaperUrl = '';
        }
      } else if (!isValidAuthWallpaperUrl(trimmedImg)) {
        return {
          ok: false,
          config: currentGlobal,
          serverSynced: false,
          cloudSynced: false,
          message: 'يرجى إدخال رابط صورة مباشر وصحيح (https:// أو http://).',
        };
      } else {
        nextMode = 'url';
        nextWallpaperUrl = trimmedImg.slice(0, 1000);
      }
    }
  }

  let nextConfig: AuthWallpaperConfig = {
    mode: nextMode,
    presetId: nextPresetId,
    wallpaperUrl: nextMode === 'preset' ? '' : nextWallpaperUrl,
    clarityBoost:
      payload.clarityBoost !== undefined ? payload.clarityBoost === true : currentGlobal.clarityBoost,
    splashBgType: resolvedSplashType,
    splashVideoUrl: resolvedSplashVideoUrl,
    updatedAtMs: Date.now(),
  };

  // 1) Save to server mirror (also persists uploaded file losslessly on disk and returns asset URL)
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/site-settings/auth-wallpaper', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && json?.ok) {
      serverSynced = true;
      nextConfig = sanitizeConfig(json);
    } else if (payload.mode === 'upload') {
      return {
        ok: false,
        config: currentGlobal,
        serverSynced: false,
        cloudSynced: false,
        message: typeof json?.error === 'string' ? json.error : 'تعذّر رفع صورة خلفية الدخول على السيرفر.',
      };
    }
  } catch {
    serverSynced = false;
    if (payload.mode === 'upload') {
      return {
        ok: false,
        config: currentGlobal,
        serverSynced: false,
        cloudSynced: false,
        message: 'تعذّر الاتصال بالسيرفر لرفع صورة خلفية الدخول.',
      };
    }
  }

  // 2) Mirror metadata to Firestore siteSettings/authWallpaper (never stores base64 blobs)
  try {
    const ref = doc(db, 'siteSettings', 'authWallpaper');
    const safeUrl = sanitizeAuthWallpaperUrl(nextConfig.wallpaperUrl).slice(0, 1000);
    const safeVideoUrl = sanitizeAuthWallpaperUrl(nextConfig.splashVideoUrl).slice(0, 1000);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        settingId: 'authWallpaper',
        mode: nextConfig.mode,
        presetId: nextConfig.presetId,
        wallpaperUrl: nextConfig.mode === 'preset' ? '' : safeUrl,
        clarityBoost: nextConfig.clarityBoost,
        splashBgType: nextConfig.splashBgType,
        splashVideoUrl: safeVideoUrl,
        isPublic: true,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        mode: nextConfig.mode,
        presetId: nextConfig.presetId,
        wallpaperUrl: nextConfig.mode === 'preset' ? '' : safeUrl,
        clarityBoost: nextConfig.clarityBoost,
        splashBgType: nextConfig.splashBgType,
        splashVideoUrl: safeVideoUrl,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    cloudSynced = true;
  } catch (err) {
    console.warn('Auth wallpaper Firestore write skipped:', err);
    cloudSynced = false;
  }

  if (!serverSynced && !cloudSynced) {
    return {
      ok: false,
      config: currentGlobal,
      serverSynced: false,
      cloudSynced: false,
      message: 'تعذّر حفظ خلفية شاشة الدخول على السيرفر أو السحابة حالياً.',
    };
  }

  // Clear local visitor override so admin sees the exact shared result immediately
  writeLocalOverride(null);
  writeGlobalCache(nextConfig);
  emitAuthWallpaperChanged();

  return {
    ok: true,
    config: nextConfig,
    serverSynced,
    cloudSynced,
    message:
      payload.mode === 'reset'
        ? 'تمت استعادة خلفية شاشة الدخول الافتراضية لجميع الزوار.'
        : 'تم حفظ خلفية شاشة الدخول وتعميمها فوراً للزوار دون التأثير على خلفية الداخل.',
  };
}

function subscribeAuthWallpaperLive(): () => void {
  if (typeof window === 'undefined') return () => {};
  authLiveSubscribers += 1;
  if (authLiveSubscribers === 1) {
    void syncAuthWallpaper(false);
    try {
      const ref = doc(db, 'siteSettings', 'authWallpaper');
      unsubscribeAuthLive = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const incoming = sanitizeConfig(snap.data());
          const cached = getSavedGlobalAuthWallpaper();
          if (
            incoming.updatedAtMs >= cached.updatedAtMs ||
            cached.updatedAtMs === 0
          ) {
            writeGlobalCache(incoming);
            emitAuthWallpaperChanged();
          }
        },
        (err) => {
          if (!isFirestoreOfflineError(err)) {
            console.warn('Auth wallpaper live listener skipped:', err);
          }
        }
      );
    } catch {
      unsubscribeAuthLive = null;
    }
  }
  return () => {
    authLiveSubscribers = Math.max(0, authLiveSubscribers - 1);
    if (authLiveSubscribers === 0 && unsubscribeAuthLive) {
      try {
        unsubscribeAuthLive();
      } catch {
        // ignore unsubscribe error
      }
      unsubscribeAuthLive = null;
    }
  };
}

export function useAuthWallpaper(): {
  config: AuthWallpaperConfig;
  visuals: {
    imageUrl: string | null;
    videoUrl: string | null;
    splashBgType: SplashBgType;
    gradient: string;
    filter: string;
  };
  selectPresetLocal: (presetId: AuthWallpaperPresetId) => void;
  clearLocalOverride: () => void;
  hasLocalOverride: boolean;
} {
  const [globalConfig, setGlobalConfig] = useState<AuthWallpaperConfig>(() =>
    getSavedGlobalAuthWallpaper()
  );
  const [localOverride, setLocalOverride] = useState<AuthWallpaperConfig | null>(() =>
    getSavedLocalAuthWallpaper()
  );

  useEffect(() => {
    const unsubLive = subscribeAuthWallpaperLive();
    const refresh = () => {
      setGlobalConfig(getSavedGlobalAuthWallpaper());
      setLocalOverride(getSavedLocalAuthWallpaper());
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === AUTH_WALLPAPER_GLOBAL_CACHE_KEY ||
        e.key === AUTH_WALLPAPER_LOCAL_KEY
      ) {
        refresh();
      }
    };
    window.addEventListener(AUTH_WALLPAPER_CHANGED_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      unsubLive();
      window.removeEventListener(AUTH_WALLPAPER_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const effective = resolveEffectiveAuthWallpaper(globalConfig, localOverride);
  const hasLocalOverride = Boolean(
    localOverride && localOverride.updatedAtMs >= globalConfig.updatedAtMs
  );

  return {
    config: effective,
    visuals: resolveAuthWallpaperVisuals(effective),
    selectPresetLocal: (presetId) => {
      const next = selectLocalAuthWallpaperPreset(presetId);
      setLocalOverride(next);
    },
    clearLocalOverride: () => {
      clearLocalAuthWallpaperOverride();
      setLocalOverride(null);
    },
    hasLocalOverride,
  };
}
