import { useEffect, useState } from 'react';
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
    description: 'تدرج أزرق سماوي متوازن مع سماء أنمي ناعمة خلف الزجاج.',
    gradient:
      'linear-gradient(145deg, #1b4692 0%, #2764be 28%, #3b84dc 58%, #4f9df0 82%, #265db2 100%)',
    imageUrl: animeSkyBg,
    overlayClass: 'bg-gradient-to-b from-[#1e4c9c]/32 via-[#3278d2]/20 to-[#1a438d]/42',
    blurClass: 'blur-[1.5px]',
    opacityClass: 'opacity-85',
  },
  {
    id: 'anime-sky',
    name: 'مشهد أنمي أزرق',
    description: 'إظهار خلفية سماء الأنمي بوضوح أكبر مع تعتيم خفيف للقراءة.',
    gradient:
      'linear-gradient(145deg, #173f88 0%, #2460b8 45%, #3f8ce2 100%)',
    imageUrl: animeSkyBg,
    overlayClass: 'bg-gradient-to-b from-[#133372]/28 via-[#1f53a4]/18 to-[#122e68]/40',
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
};

const STORAGE_KEY = 'aniverse_site_bg_v1';
export const SITE_BACKGROUND_CHANGED_EVENT = 'aniverse:site-background-changed';
const MAX_DATA_URL_CHARS = 1_800_000; // ~1.35 MB binary image safe budget for localStorage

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

/**
 * Compresses a user-selected image file into a compact JPEG Data URL safe for localStorage.
 */
export async function compressImageFileToDataUrl(
  file: File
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

    const attempts: Array<{ maxDim: number; quality: number }> = [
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
      if (compressed.length <= MAX_DATA_URL_CHARS) {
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
