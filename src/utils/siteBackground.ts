import { useEffect, useState } from 'react';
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
} from '../firebase.ts';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';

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
  customUrl: string; // direct http(s) URL or compressed data URL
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
    name: 'الأزرق الزجاجي الافتراضي',
    description: 'سماء أنمي زرقاء ساطعة وواضحة بتفاصيل حادة بدون تضبيب.',
    gradient:
      'linear-gradient(145deg, #1b5ec8 0%, #2a80e4 32%, #47a6f8 66%, #2468cc 100%)',
    imageUrl: animeSkyBg,
    overlayClass: 'bg-gradient-to-b from-sky-950/10 via-transparent to-sky-950/20',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'anime-sky',
    name: 'مشهد أنمي أزرق',
    description: 'عرض خلفية سماء الأنمي بأعلى وضوح وسطوع طبيعي.',
    gradient:
      'linear-gradient(145deg, #1752b8 0%, #2874d8 48%, #4da8ff 100%)',
    imageUrl: animeSkyBg,
    overlayClass: 'bg-transparent',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'deep-navy',
    name: 'تدرج بحري داكن',
    description: 'أزرق بحري واضح وهادئ مريح للعين أثناء المشاهدة الليلية.',
    gradient:
      'linear-gradient(145deg, #0b1f4c 0%, #163b82 40%, #215bb5 75%, #102a66 100%)',
    overlayClass: 'bg-transparent',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'aurora-azure',
    name: 'شفق سماوي ناعم',
    description: 'مزيج مشرق من الأزرق السماوي والياقوتي بإضاءة متدرجة.',
    gradient:
      'radial-gradient(circle at 20% 18%, #6ec5ff 0%, transparent 48%), radial-gradient(circle at 82% 76%, #2462cc 0%, transparent 52%), linear-gradient(145deg, #1b50a8 0%, #3488e8 52%, #1f55b2 100%)',
    overlayClass: 'bg-transparent',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
  {
    id: 'twilight-blue',
    name: 'غسق أزرق سينمائي',
    description: 'تدرج ليلي نيلي-سماوي مستوحى من أجواء العرض السينمائي.',
    gradient:
      'radial-gradient(circle at 75% 20%, #5b90f5 0%, transparent 45%), linear-gradient(160deg, #132e70 0%, #2354ae 48%, #3478dc 100%)',
    overlayClass: 'bg-transparent',
    blurClass: 'blur-0',
    opacityClass: 'opacity-100',
  },
];

export const DEFAULT_SITE_BACKGROUND: SiteBackgroundConfig = {
  mode: 'preset',
  presetId: 'default',
  customUrl: '',
};

const STORAGE_KEY = 'aniverse_site_bg_v1';
const GLOBAL_CACHE_KEY = 'aniverse_site_bg_global_cache_v1';
const GLOBAL_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes TTL -> max 1 Firestore getDoc per visitor per 10 min
export const SITE_BACKGROUND_CHANGED_EVENT = 'aniverse:site-background-changed';
const MAX_DATA_URL_CHARS = 1_800_000; // ~1.35 MB binary image safe budget for localStorage
export const MAX_GLOBAL_BG_DATA_URL_CHARS = 240_000; // Safe budget matching Firestore rule <= 250,000 chars

interface GlobalBgCachePayload {
  config: SiteBackgroundConfig;
  version: number;
  fetchedAt: number;
}

let inMemoryGlobalBgCache: GlobalBgCachePayload | null = null;
let inFlightGlobalBgPromise: Promise<SiteBackgroundConfig | null> | null = null;

function sanitizeConfig(raw: unknown): SiteBackgroundConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_SITE_BACKGROUND;
  const obj = raw as Partial<SiteBackgroundConfig>;
  const validPresetIds = new Set<SiteBackgroundPresetId>(
    SITE_BACKGROUND_PRESETS.map((p) => p.id)
  );
  const presetId: SiteBackgroundPresetId =
    obj.presetId && validPresetIds.has(obj.presetId) ? obj.presetId : 'default';

  const customUrl = typeof obj.customUrl === 'string' ? obj.customUrl.trim() : '';
  if (obj.mode === 'upload' && customUrl.startsWith('data:image/')) {
    return { mode: 'upload', presetId, customUrl };
  }
  if (obj.mode === 'url' && isValidBackgroundImageUrl(customUrl)) {
    return { mode: 'url', presetId, customUrl };
  }
  return { mode: 'preset', presetId, customUrl: '' };
}

export function isValidBackgroundImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) return true;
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

export function saveSiteBackground(config: SiteBackgroundConfig): SaveBackgroundResult {
  if (typeof window === 'undefined') return { ok: false, error: 'بيئة المتصفح غير متاحة.' };
  const clean = sanitizeConfig(config);

  if (clean.mode === 'upload' && clean.customUrl.length > MAX_DATA_URL_CHARS) {
    return {
      ok: false,
      error:
        'الصورة المختارة كبيرة جداً للحفظ المحلي. جرّب صورة أصغر حجماً أو استخدم رابط صورة مباشر (URL).',
    };
  }

  try {
    if (clean.mode === 'preset' && clean.presetId === 'default') {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      ok: false,
      error: isQuota
        ? 'تم تجاوز حد التخزين المحلي في المتصفح (localStorage). اختر صورة أصغر حجماً أو استخدم رابطاً مباشراً (URL) بدلاً من الرفع.'
        : 'تعذّر حفظ الخلفية في المتصفح. حاول مجدداً أو استخدم رابط صورة مباشر.',
    };
  }

  applySiteBackgroundCssVar(clean);
  window.dispatchEvent(
    new CustomEvent<SiteBackgroundConfig>(SITE_BACKGROUND_CHANGED_EVENT, { detail: clean })
  );
  return { ok: true };
}

export function resetSiteBackground(): SaveBackgroundResult {
  return saveSiteBackground(DEFAULT_SITE_BACKGROUND);
}

export function getPresetById(presetId: SiteBackgroundPresetId): SiteBackgroundPreset {
  return (
    SITE_BACKGROUND_PRESETS.find((p) => p.id === presetId) || SITE_BACKGROUND_PRESETS[0]
  );
}

export function resolveSiteBackgroundCssValue(config: SiteBackgroundConfig): string {
  if ((config.mode === 'upload' || config.mode === 'url') && config.customUrl) {
    const escaped = config.customUrl.replace(/"/g, '\\"').replace(/\n/g, '');
    return `url("${escaped}")`;
  }
  const preset = getPresetById(config.presetId);
  if (preset.imageUrl) {
    const escaped = preset.imageUrl.replace(/"/g, '\\"').replace(/\n/g, '');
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

function readGlobalBgCache(): GlobalBgCachePayload | null {
  if (inMemoryGlobalBgCache) return inMemoryGlobalBgCache;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GLOBAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GlobalBgCachePayload>;
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'number' ||
      typeof parsed.version !== 'number' ||
      !parsed.config
    ) {
      return null;
    }
    const cleanPayload: GlobalBgCachePayload = {
      config: sanitizeConfig(parsed.config),
      version: Math.max(1, Math.floor(parsed.version)),
      fetchedAt: parsed.fetchedAt,
    };
    inMemoryGlobalBgCache = cleanPayload;
    return cleanPayload;
  } catch {
    return null;
  }
}

function writeGlobalBgCache(payload: GlobalBgCachePayload): void {
  inMemoryGlobalBgCache = payload;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GLOBAL_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota failures cleanly while keeping in-memory cache
  }
}

function broadcastBackgroundChange(config: SiteBackgroundConfig): void {
  if (typeof window === 'undefined') return;
  applySiteBackgroundCssVar(config);
  window.dispatchEvent(
    new CustomEvent<SiteBackgroundConfig>(SITE_BACKGROUND_CHANGED_EVENT, { detail: config })
  );
}

/**
 * Fetches the admin-published global wallpaper from `siteSettings/siteBackground`.
 * Protected by a 10-minute localStorage + in-memory TTL cache so each visitor triggers
 * at most 1 Firestore read per TTL window (zero polling / zero onSnapshot).
 */
export async function fetchGlobalSiteBackground(
  forceRefresh = false
): Promise<SiteBackgroundConfig | null> {
  if (typeof window === 'undefined') return null;

  const cached = readGlobalBgCache();
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAt < GLOBAL_CACHE_TTL_MS
  ) {
    return cached.config;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cached?.config || null;
  }

  if (!forceRefresh && inFlightGlobalBgPromise) {
    return inFlightGlobalBgPromise;
  }

  const runFetch = async (): Promise<SiteBackgroundConfig | null> => {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      const ref = doc(db, 'siteSettings', 'siteBackground');
      const snap = await Promise.race([
        getDoc(ref),
        new Promise<null>((resolve) => {
          timerId = setTimeout(() => resolve(null), 4000);
        }),
      ]);
      if (timerId) clearTimeout(timerId);
      if (!snap) {
        return cached?.config || null;
      }
      if (!snap.exists()) {
        // Cache empty check briefly using default so anonymous visitors don't re-read immediately
        writeGlobalBgCache({
          config: DEFAULT_SITE_BACKGROUND,
          version: 1,
          fetchedAt: Date.now(),
        });
        return null;
      }

      const data = snap.data() as Record<string, unknown>;
      const clean = sanitizeConfig({
        mode: data.mode,
        presetId: data.presetId,
        customUrl: typeof data.customUrl === 'string' ? data.customUrl : '',
      });
      const version =
        typeof data.version === 'number' && data.version >= 1
          ? Math.floor(data.version)
          : 1;

      writeGlobalBgCache({
        config: clean,
        version,
        fetchedAt: Date.now(),
      });

      // Apply global wallpaper for all visitors & persist compactly as local baseline
      try {
        if (clean.mode === 'preset' && clean.presetId === 'default') {
          window.localStorage.removeItem(STORAGE_KEY);
        } else if (clean.customUrl.length <= MAX_GLOBAL_BG_DATA_URL_CHARS) {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
        }
      } catch {
        // Non-fatal if localStorage is full
      }

      broadcastBackgroundChange(clean);
      return clean;
    } catch (error) {
      if (timerId) clearTimeout(timerId);
      if (!isFirestoreOfflineError(error)) {
        console.warn('Global background fetch skipped:', error);
      }
      return cached?.config || null;
    } finally {
      inFlightGlobalBgPromise = null;
    }
  };

  inFlightGlobalBgPromise = runFetch();
  return inFlightGlobalBgPromise;
}

/**
 * Publishes the wallpaper globally to Firestore `siteSettings/siteBackground`
 * so all visitors receive the updated background. Strictly restricted to verified admins.
 */
export async function saveGlobalSiteBackground(
  config: SiteBackgroundConfig
): Promise<SaveBackgroundResult> {
  const user = auth.currentUser;
  if (!isVerifiedAdminUser(user) || !user) {
    return {
      ok: false,
      error: 'هذه الصلاحية متاحة لمالك الموقع (المشرف) الموثّق فقط.',
    };
  }

  const clean = sanitizeConfig(config);
  const safeCustomUrl = clean.mode === 'preset' ? '' : clean.customUrl.trim();

  if (clean.mode === 'upload') {
    if (
      !safeCustomUrl.startsWith('data:image/jpeg;base64,') &&
      !safeCustomUrl.startsWith('data:image/jpg;base64,') &&
      !safeCustomUrl.startsWith('data:image/png;base64,') &&
      !safeCustomUrl.startsWith('data:image/webp;base64,')
    ) {
      return {
        ok: false,
        error: 'صيغة الصورة غير مدعومة للنشر العام. استخدم JPG أو PNG أو WebP.',
      };
    }
    if (safeCustomUrl.length > MAX_GLOBAL_BG_DATA_URL_CHARS) {
      return {
        ok: false,
        error:
          'حجم الصورة أكبر من الحد المسموح للنشر العام على السحابة. اختر صورة أبسط أو استخدم رابط صورة مباشر (URL).',
      };
    }
  }

  if (clean.mode === 'url') {
    if (safeCustomUrl.length === 0 || safeCustomUrl.length > 2000 || !isValidBackgroundImageUrl(safeCustomUrl)) {
      return {
        ok: false,
        error: 'رابط الصورة غير صالح للنشر العام. أدخل رابطاً مباشراً يبدأ بـ https:// أو http://',
      };
    }
  }

  const ref = doc(db, 'siteSettings', 'siteBackground');
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const prevData = existingSnap.data() as Record<string, unknown>;
      const prevVersion =
        typeof prevData.version === 'number' && prevData.version >= 1
          ? Math.floor(prevData.version)
          : 1;
      const nextVersion = Math.min(1_000_000, prevVersion + 1);
      await updateDoc(ref, {
        mode: clean.mode,
        presetId: clean.presetId,
        customUrl: safeCustomUrl,
        version: nextVersion,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
      writeGlobalBgCache({
        config: { ...clean, customUrl: safeCustomUrl },
        version: nextVersion,
        fetchedAt: Date.now(),
      });
    } else {
      await setDoc(ref, {
        settingId: 'siteBackground',
        mode: clean.mode,
        presetId: clean.presetId,
        customUrl: safeCustomUrl,
        version: 1,
        isPublic: true,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeGlobalBgCache({
        config: { ...clean, customUrl: safeCustomUrl },
        version: 1,
        fetchedAt: Date.now(),
      });
    }

    // Mirror locally immediately
    saveSiteBackground({ ...clean, customUrl: safeCustomUrl });
    return { ok: true };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    if (code === 'resource-exhausted') {
      return {
        ok: false,
        error: 'تم بلوغ حد حصة Firestore مؤقتاً. حاول لاحقاً أو استخدم رابط صورة خفيف.',
      };
    }
    if (code === 'permission-denied') {
      return {
        ok: false,
        error: 'تم رفض الحفظ السحابي. تأكد من تسجيل الدخول بحساب المشرف الموثّق.',
      };
    }
    return {
      ok: false,
      error: isFirestoreOfflineError(error)
        ? 'أنت غير متصل بالإنترنت حالياً. لم يُنشر التحديث للجميع.'
        : 'تعذّر نشر الخلفية العامة في السحابة. حاول مجدداً.',
    };
  }
}

/**
 * Compresses a user-selected image file into a compact JPEG Data URL safe for localStorage or Firestore.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxChars: number = MAX_DATA_URL_CHARS
): Promise<{ ok: true; dataUrl: string; sizeKb: number } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'الملف المختار ليس صورة صالحة. يرجى اختيار PNG أو JPG أو WebP.' };
  }

  if (file.size > 15 * 1024 * 1024) {
    return {
      ok: false,
      error: 'حجم الصورة يتجاوز 15 ميجابايت. يرجى اختيار صورة أصغر أو لصق رابط مباشر (URL).',
    };
  }

  const readAsDataUrl = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read_failed'));
      reader.readAsDataURL(f);
    });

  const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode_failed'));
      img.src = src;
    });

  try {
    const rawDataUrl = await readAsDataUrl(file);
    const img = await loadImage(rawDataUrl);

    const attempts: Array<{ maxDim: number; quality: number }> =
      maxChars <= MAX_GLOBAL_BG_DATA_URL_CHARS
        ? [
            { maxDim: 1280, quality: 0.72 },
            { maxDim: 1080, quality: 0.62 },
            { maxDim: 960, quality: 0.54 },
            { maxDim: 820, quality: 0.46 },
            { maxDim: 720, quality: 0.4 },
          ]
        : [
            { maxDim: 1600, quality: 0.8 },
            { maxDim: 1366, quality: 0.72 },
            { maxDim: 1152, quality: 0.62 },
            { maxDim: 960, quality: 0.54 },
          ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height, 1));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'تعذّر ضغط الصورة داخل المتصفح.' };
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const compressed = canvas.toDataURL('image/jpeg', attempt.quality);
      if (compressed.length <= maxChars) {
        const approxBytes = Math.round((compressed.length * 3) / 4);
        return { ok: true, dataUrl: compressed, sizeKb: Math.max(1, Math.round(approxBytes / 1024)) };
      }
    }

    return {
      ok: false,
      error:
        'الصورة لا تزال كبيرة جداً بعد الضغط ولا تناسب مساحة التخزين المحلي. جرّب صورة أبسط أو استخدم رابطاً مباشراً (URL).',
    };
  } catch {
    return { ok: false, error: 'تعذّر قراءة الصورة المختارة. جرّب صورة بصيغة JPG أو PNG.' };
  }
}

export function useSiteBackground(): [
  SiteBackgroundConfig,
  (next: SiteBackgroundConfig) => SaveBackgroundResult,
  () => SaveBackgroundResult,
  SiteBackgroundPreset
] {
  const [config, setConfig] = useState<SiteBackgroundConfig>(() => getSavedSiteBackground());

  useEffect(() => {
    applySiteBackgroundCssVar(config);
  }, [config]);

  useEffect(() => {
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<SiteBackgroundConfig>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(getSavedSiteBackground());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = getSavedSiteBackground();
        setConfig(next);
        applySiteBackgroundCssVar(next);
      }
    };
    window.addEventListener(SITE_BACKGROUND_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SITE_BACKGROUND_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateBackground = (next: SiteBackgroundConfig): SaveBackgroundResult => {
    const result = saveSiteBackground(next);
    if (result.ok) {
      setConfig(sanitizeConfig(next));
    }
    return result;
  };

  const resetBackground = (): SaveBackgroundResult => {
    const result = resetSiteBackground();
    if (result.ok) {
      setConfig(DEFAULT_SITE_BACKGROUND);
    }
    return result;
  };

  return [config, updateBackground, resetBackground, getPresetById(config.presetId)];
}
