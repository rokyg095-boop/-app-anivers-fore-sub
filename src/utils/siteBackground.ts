import { useEffect, useState } from 'react';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';
import {
  applyWallpaperBrightnessCss,
  getSavedGlobalWallpaperState,
  getSavedWallpaperBrightness,
  GLOBAL_WALLPAPER_STORAGE_KEY,
  GLOBAL_WALLPAPER_UPDATED_EVENT,
  StoredGlobalWallpaperState,
} from './wallpaperBrightness.ts';
import {
  getCachedGlobalWallpapersState,
  GLOBAL_WALLPAPERS_CACHE_KEY,
  GLOBAL_WALLPAPERS_CHANGED_EVENT,
  GlobalWallpapersState,
  saveGlobalUnifiedWallpaper,
  subscribeGlobalWallpapersLive,
} from './globalWallpapers.ts';

export type SiteBackgroundMode = 'preset' | 'upload' | 'url';

export type SiteBackgroundPresetId =
  | 'default'
  | 'anime-sky'
  | 'deep-navy'
  | 'aurora-azure'
  | 'twilight-blue';

export interface SiteBackgroundConfig {
  mode: SiteBackgroundMode;
  presetId: SiteBackgroundPresetId;
  customUrl: string; // direct http(s) URL, asset path, lossless data URL, or idb://personal
  clarityBoost?: boolean;
  updatedAtMs?: number;
}

export interface SiteBackgroundPreset {
  id: SiteBackgroundPresetId;
  name: string;
  description: string;
  gradient: string;
  imageUrl?: string;
  overlayClass: string;
  blurClass: string;
  opacityClass: string;
}

export const SITE_BACKGROUND_PRESETS: SiteBackgroundPreset[] = [
  {
    id: 'default',
    name: 'الأوبسيديان الزجاجي الافتراضي',
    description: 'خلفية داكنة متكيّفة وموحّدة للجميع بدون لون أزرق ثابت، مصممة للزجاج الشفاف في كل الشاشات.',
    gradient:
      'radial-gradient(circle at 20% 0%, rgba(255, 255, 255, 0.06) 0%, transparent 48%), radial-gradient(circle at 85% 95%, rgba(255, 255, 255, 0.04) 0%, transparent 45%), linear-gradient(180deg, #0b0b0f 0%, #07070a 52%, #050508 100%)',
    overlayClass: '',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'anime-sky',
    name: 'مشهد أنمي أزرق',
    description: 'إظهار خلفية سماء الأنمي بألوانها الأصلية وحدّتها الكاملة.',
    gradient:
      'linear-gradient(145deg, #173f88 0%, #2460b8 45%, #3f8ce2 100%)',
    imageUrl: animeSkyBg,
    overlayClass: '',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'deep-navy',
    name: 'تدرج بحري داكن',
    description: 'أزرق بحري هادئ وعميق مريح للعين أثناء المشاهدة الليلية.',
    gradient:
      'linear-gradient(145deg, #0b1c40 0%, #142f68 38%, #1e4b96 72%, #102658 100%)',
    overlayClass: 'bg-gradient-to-b from-[#0b1b3d]/35 via-transparent to-[#091633]/45',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'aurora-azure',
    name: 'شفق سماوي ناعم',
    description: 'مزيج هادئ من الأزرق السماوي والياقوتي بإضاءة متدرجة.',
    gradient:
      'radial-gradient(circle at 20% 18%, #5eb8ff 0%, transparent 48%), radial-gradient(circle at 82% 76%, #2456b8 0%, transparent 52%), linear-gradient(145deg, #19438f 0%, #2f75ce 52%, #1e4898 100%)',
    overlayClass: 'bg-gradient-to-b from-[#173d84]/18 via-transparent to-[#153572]/30',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'twilight-blue',
    name: 'غسق أزرق سينمائي',
    description: 'تدرج ليلي نيلي-سماوي مستوحى من أجواء العرض السينمائي.',
    gradient:
      'radial-gradient(circle at 75% 20%, #4b7ce0 0%, transparent 45%), linear-gradient(160deg, #11265c 0%, #1f4490 48%, #2d66be 100%)',
    overlayClass: 'bg-gradient-to-b from-[#0f2252]/30 via-[#193a82]/15 to-[#0c1d48]/42',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
];

export const DEFAULT_SITE_BACKGROUND: SiteBackgroundConfig = {
  mode: 'preset',
  presetId: 'default',
  customUrl: '',
  clarityBoost: false,
  updatedAtMs: 0,
};

const STORAGE_KEY = 'aniverse_site_bg_v2';
export const SITE_BACKGROUND_CHANGED_EVENT = 'aniverse:site-background-changed';
const MAX_LOCALSTORAGE_DATA_URL_CHARS = 3_000_000; // Store lossless Data URLs up to ~2.2MB in localStorage
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // Up to 12MB original files without any canvas re-encoding
const IDB_REF_PERSONAL = 'idb://personal-wallpaper';
const IDB_DB_NAME = 'aniverse_bg_media_v1';
const IDB_STORE_NAME = 'wallpapers';

function openWallpaperDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveIdbWallpaperDataUrl(dataUrl: string): Promise<boolean> {
  const db = await openWallpaperDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(dataUrl, 'personal');
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function loadIdbWallpaperDataUrl(): Promise<string | null> {
  const db = await openWallpaperDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get('personal');
      req.onsuccess = () => {
        db.close();
        const val = req.result;
        resolve(typeof val === 'string' && val.startsWith('data:image/') ? val : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

function sanitizeConfig(raw: unknown): SiteBackgroundConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_SITE_BACKGROUND;
  const obj = raw as Partial<SiteBackgroundConfig>;
  const validPresetIds = new Set<SiteBackgroundPresetId>(
    SITE_BACKGROUND_PRESETS.map((p) => p.id)
  );
  const presetId: SiteBackgroundPresetId =
    obj.presetId && validPresetIds.has(obj.presetId) ? obj.presetId : 'default';
  const clarityBoost = typeof obj.clarityBoost === 'boolean' ? obj.clarityBoost : undefined;
  const updatedAtMs = typeof obj.updatedAtMs === 'number' ? obj.updatedAtMs : 0;

  const customUrl = typeof obj.customUrl === 'string' ? obj.customUrl.trim() : '';
  if (obj.mode === 'upload' && (customUrl.startsWith('data:image/') || customUrl === IDB_REF_PERSONAL)) {
    return { mode: 'upload', presetId, customUrl, clarityBoost, updatedAtMs };
  }
  if (obj.mode === 'url' && isValidBackgroundImageUrl(customUrl)) {
    return { mode: 'url', presetId, customUrl, clarityBoost, updatedAtMs };
  }
  return { mode: 'preset', presetId, customUrl: '', clarityBoost, updatedAtMs };
}

export function isValidBackgroundImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) return true;
  if (trimmed === IDB_REF_PERSONAL) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSavedSiteBackground(): SiteBackgroundConfig {
  if (typeof window === 'undefined') return DEFAULT_SITE_BACKGROUND;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_BACKGROUND;
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_SITE_BACKGROUND;
  }
}

export interface SaveBackgroundResult {
  ok: boolean;
  error?: string;
}

export function resolveEffectiveSiteBackground(
  localConfig: SiteBackgroundConfig,
  globalState: StoredGlobalWallpaperState = getSavedGlobalWallpaperState(),
  sharedWallpapers: GlobalWallpapersState = getCachedGlobalWallpapersState()
): SiteBackgroundConfig {
  // 1) Shared GlobalWallpapers doc (admin unified wallpaper synced for ALL users via Firestore + server)
  if (
    sharedWallpapers.updatedAtMs > 0 ||
    sharedWallpapers.unifiedMode !== 'preset' ||
    sharedWallpapers.unifiedPresetId !== 'default' ||
    sharedWallpapers.unifiedClarityBoost
  ) {
    return {
      mode: sharedWallpapers.unifiedMode,
      presetId: sharedWallpapers.unifiedPresetId,
      customUrl: sharedWallpapers.unifiedUrl,
      clarityBoost: sharedWallpapers.unifiedClarityBoost,
      updatedAtMs: sharedWallpapers.updatedAtMs,
    };
  }

  // 2) Legacy globalAppearance wallpaper URL fallback
  const hasGlobalUrl = Boolean(globalState.wallpaperUrl);
  const localTs = localConfig.updatedAtMs || 0;
  const globalTs = globalState.updatedAtMs || 0;

  if (hasGlobalUrl && globalTs > 0 && globalTs >= localTs) {
    return {
      mode: 'url',
      presetId: 'anime-sky',
      customUrl: globalState.wallpaperUrl,
      clarityBoost:
        typeof localConfig.clarityBoost === 'boolean'
          ? localConfig.clarityBoost
          : globalState.wallpaperClarityBoost,
      updatedAtMs: globalTs,
    };
  }

  return {
    ...localConfig,
    clarityBoost:
      typeof localConfig.clarityBoost === 'boolean'
        ? localConfig.clarityBoost
        : globalState.wallpaperClarityBoost,
  };
}

export async function saveUnifiedGlobalSiteBackground(payload: {
  mode: 'preset' | 'url' | 'upload' | 'reset' | 'clarity-only';
  presetId?: SiteBackgroundPresetId;
  url?: string;
  dataUrl?: string;
  clarityBoost?: boolean;
}): Promise<{ ok: boolean; config: SiteBackgroundConfig; error?: string }> {
  const res = await saveGlobalUnifiedWallpaper(payload);
  const effective = resolveEffectiveSiteBackground(
    getSavedSiteBackground(),
    getSavedGlobalWallpaperState(),
    res.state
  );
  if (res.ok) {
    applySiteBackgroundCssVar(effective);
    applyWallpaperBrightnessCss(getSavedWallpaperBrightness(), Boolean(effective.clarityBoost));
  }
  return {
    ok: res.ok,
    config: effective,
    error: res.error,
  };
}

export function saveSiteBackground(config: SiteBackgroundConfig): SaveBackgroundResult {
  if (typeof window === 'undefined') return { ok: false, error: 'بيئة المتصفح غير متاحة.' };
  const clean = sanitizeConfig({
    ...config,
    updatedAtMs: config.updatedAtMs ?? Date.now(),
  });

  // If huge original data URL exceeds direct localStorage budget, store losslessly in IndexedDB with localStorage pointer
  let configToStoreInLocalStorage = clean;
  if (clean.mode === 'upload' && clean.customUrl.length > MAX_LOCALSTORAGE_DATA_URL_CHARS) {
    void saveIdbWallpaperDataUrl(clean.customUrl);
    configToStoreInLocalStorage = {
      ...clean,
      customUrl: IDB_REF_PERSONAL,
    };
  }

  try {
    if (
      configToStoreInLocalStorage.mode === 'preset' &&
      configToStoreInLocalStorage.presetId === 'default' &&
      !configToStoreInLocalStorage.clarityBoost
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(configToStoreInLocalStorage));
    }
  } catch (err) {
    // Fallback cleanly to IndexedDB pointer if localStorage quota is tight
    if (clean.mode === 'upload' && clean.customUrl.startsWith('data:image/')) {
      try {
        void saveIdbWallpaperDataUrl(clean.customUrl);
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...clean, customUrl: IDB_REF_PERSONAL })
        );
      } catch {
        // Ignore secondary quota error and still apply in-session
      }
    } else {
      const isQuota =
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      return {
        ok: false,
        error: isQuota
          ? 'تم تجاوز حد التخزين المحلي في المتصفح (localStorage). استخدم رابط صورة مباشر (URL) لتوفير المساحة.'
          : 'تعذّر حفظ الخلفية في المتصفح. حاول مجدداً أو استخدم رابط صورة مباشر.',
      };
    }
  }

  const effective = resolveEffectiveSiteBackground(clean, getSavedGlobalWallpaperState());
  applySiteBackgroundCssVar(effective);
  applyWallpaperBrightnessCss(getSavedWallpaperBrightness(), Boolean(effective.clarityBoost));
  window.dispatchEvent(
    new CustomEvent<SiteBackgroundConfig>(SITE_BACKGROUND_CHANGED_EVENT, { detail: clean })
  );
  return { ok: true };
}

export function resetSiteBackground(): SaveBackgroundResult {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  const next: SiteBackgroundConfig = {
    ...DEFAULT_SITE_BACKGROUND,
    updatedAtMs: 0,
  };
  const effective = resolveEffectiveSiteBackground(next, getSavedGlobalWallpaperState());
  applySiteBackgroundCssVar(effective);
  applyWallpaperBrightnessCss(getSavedWallpaperBrightness(), Boolean(effective.clarityBoost));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<SiteBackgroundConfig>(SITE_BACKGROUND_CHANGED_EVENT, { detail: next })
    );
  }
  return { ok: true };
}

export function getPresetById(presetId: SiteBackgroundPresetId): SiteBackgroundPreset {
  return (
    SITE_BACKGROUND_PRESETS.find((p) => p.id === presetId) || SITE_BACKGROUND_PRESETS[0]
  );
}

export function resolveSiteBackgroundImageUrl(config: SiteBackgroundConfig): string | null {
  if ((config.mode === 'upload' || config.mode === 'url') && config.customUrl && config.customUrl !== IDB_REF_PERSONAL) {
    return config.customUrl;
  }
  const preset = getPresetById(config.presetId);
  return preset.imageUrl || null;
}

export function resolveSiteBackgroundCssValue(config: SiteBackgroundConfig): string {
  const imageUrl = resolveSiteBackgroundImageUrl(config);
  if (imageUrl) {
    const escaped = imageUrl.replace(/"/g, '\\"').replace(/\n/g, '');
    return `url("${escaped}")`;
  }
  return 'none';
}

export function applySiteBackgroundCssVar(config: SiteBackgroundConfig): void {
  if (typeof document === 'undefined') return;
  const preset = getPresetById(config.presetId);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--aniverse-bg-image', resolveSiteBackgroundCssValue(config));
  rootStyle.setProperty('--aniverse-bg-gradient', preset.gradient);
}

/**
 * Reads user-selected image file verbatim at full original resolution and encoding
 * with ZERO canvas resizing and ZERO JPEG lossy compression.
 */
export async function readOriginalImageFileAsDataUrl(
  file: File
): Promise<{ ok: true; dataUrl: string; sizeKb: number } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'الملف المختار ليس صورة صالحة. يرجى اختيار PNG أو JPG أو WebP أو AVIF.' };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'حجم الصورة يتجاوز 12 ميجابايت. يرجى اختيار صورة أصغر أو لصق رابط مباشر (URL).',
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
      return { ok: false, error: 'تعذّر قراءة بيانات الصورة الأصلية.' };
    }
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    return { ok: true, dataUrl, sizeKb };
  } catch {
    return { ok: false, error: 'تعذّر قراءة الصورة المختارة. جرّب صورة بصيغة JPG أو PNG أو WebP.' };
  }
}

export function useSiteBackground(): [
  SiteBackgroundConfig,
  (next: SiteBackgroundConfig) => SaveBackgroundResult,
  () => SaveBackgroundResult,
  SiteBackgroundPreset
] {
  const [localConfig, setLocalConfig] = useState<SiteBackgroundConfig>(() => getSavedSiteBackground());
  const [globalState, setGlobalState] = useState<StoredGlobalWallpaperState>(() =>
    getSavedGlobalWallpaperState()
  );
  const [sharedWallpapers, setSharedWallpapers] = useState<GlobalWallpapersState>(() =>
    getCachedGlobalWallpapersState()
  );

  // Hydrate oversized lossless IndexedDB wallpaper when referenced from localStorage
  useEffect(() => {
    if (localConfig.mode === 'upload' && localConfig.customUrl === IDB_REF_PERSONAL) {
      let active = true;
      void loadIdbWallpaperDataUrl().then((dataUrl) => {
        if (!active || !dataUrl) return;
        setLocalConfig((prev) =>
          prev.customUrl === IDB_REF_PERSONAL ? { ...prev, customUrl: dataUrl } : prev
        );
      });
      return () => {
        active = false;
      };
    }
  }, [localConfig.mode, localConfig.customUrl]);

  const effectiveConfig = resolveEffectiveSiteBackground(
    localConfig,
    globalState,
    sharedWallpapers
  );

  useEffect(() => {
    applySiteBackgroundCssVar(effectiveConfig);
    applyWallpaperBrightnessCss(
      getSavedWallpaperBrightness(),
      Boolean(effectiveConfig.clarityBoost)
    );
  }, [effectiveConfig]);

  useEffect(() => {
    const unsubLive = subscribeGlobalWallpapersLive();
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<SiteBackgroundConfig>;
      if (custom.detail) {
        setLocalConfig(custom.detail);
      } else {
        setLocalConfig(getSavedSiteBackground());
      }
    };
    const onGlobalChanged = (e: Event) => {
      const custom = e as CustomEvent<StoredGlobalWallpaperState>;
      if (custom.detail) {
        setGlobalState(custom.detail);
      } else {
        setGlobalState(getSavedGlobalWallpaperState());
      }
    };
    const onSharedWallpapersChanged = (e: Event) => {
      const custom = e as CustomEvent<GlobalWallpapersState | undefined>;
      if (custom.detail) {
        setSharedWallpapers(custom.detail);
      } else {
        setSharedWallpapers(getCachedGlobalWallpapersState());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setLocalConfig(getSavedSiteBackground());
      }
      if (e.key === GLOBAL_WALLPAPER_STORAGE_KEY) {
        setGlobalState(getSavedGlobalWallpaperState());
      }
      if (e.key === GLOBAL_WALLPAPERS_CACHE_KEY) {
        setSharedWallpapers(getCachedGlobalWallpapersState());
      }
    };
    window.addEventListener(SITE_BACKGROUND_CHANGED_EVENT, onChanged);
    window.addEventListener(GLOBAL_WALLPAPER_UPDATED_EVENT, onGlobalChanged);
    window.addEventListener(GLOBAL_WALLPAPERS_CHANGED_EVENT, onSharedWallpapersChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      unsubLive();
      window.removeEventListener(SITE_BACKGROUND_CHANGED_EVENT, onChanged);
      window.removeEventListener(GLOBAL_WALLPAPER_UPDATED_EVENT, onGlobalChanged);
      window.removeEventListener(GLOBAL_WALLPAPERS_CHANGED_EVENT, onSharedWallpapersChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateBackground = (next: SiteBackgroundConfig): SaveBackgroundResult => {
    const nextWithTs = {
      ...next,
      updatedAtMs: next.updatedAtMs ?? Date.now(),
    };
    const result = saveSiteBackground(nextWithTs);
    if (result.ok) {
      setLocalConfig(sanitizeConfig(nextWithTs));
    }
    return result;
  };

  const resetBackground = (): SaveBackgroundResult => {
    const result = resetSiteBackground();
    if (result.ok) {
      setLocalConfig(DEFAULT_SITE_BACKGROUND);
    }
    return result;
  };

  return [
    effectiveConfig,
    updateBackground,
    resetBackground,
    getPresetById(effectiveConfig.presetId),
  ];
}
