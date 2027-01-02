import { useEffect, useState } from 'react';

export type SiteStyleId =
  | 'cinema-aura'
  | 'apple-tv-glass'
  | 'spiderverse-stage'
  | 'netflix-3d'
  | 'oli-studio'
  | 'aurora-glass'
  | 'cyber-neon'
  | 'sakura-light';

export interface SiteStyleMeta {
  id: SiteStyleId;
  name: string;
  tag: string;
  description: string;
  isLight?: boolean;
  accentHex: string;
  secondaryHex: string;
  bgHex: string;
  previewType:
    | 'cinema'
    | 'apple-tv'
    | 'focal-stage'
    | 'wing-3d'
    | 'curved-fan'
    | 'split-glass'
    | 'neon-hud'
    | 'light-paper';
}

export const SITE_STYLES: SiteStyleMeta[] = [
  {
    id: 'apple-tv-glass',
    name: 'نمط Apple TV الزجاجي',
    tag: 'الافتراضي',
    description: 'زجاج متكيّف شفاف دون لون أزرق ثابت مع كاروسيل بطولي وقوائم Top 10 وإطارات ضوئية ناعمة.',
    accentHex: '#f5f5f7',
    secondaryHex: '#8e8e93',
    bgHex: '#0a0a0e',
    previewType: 'apple-tv',
  },
  {
    id: 'cinema-aura',
    name: 'السماء الزرقاء الزجاجية',
    tag: 'كلاسيكي',
    description: 'واجهة زجاجية شفافة زرقاء بأجواء أنمي سماوية ناعمة وتفاصيل واضحة.',
    accentHex: '#4c8fe2',
    secondaryHex: '#3d509e',
    bgHex: '#3b82d6',
    previewType: 'cinema',
  },
  {
    id: 'spiderverse-stage',
    name: 'العرض المسرحي الجريء',
    tag: 'ديناميكي',
    description: 'تصميم بطولي جريء بهالة قرمزية ليلية وشريط مشاهد سريعة بأسهم دائرية.',
    accentHex: '#e11d48',
    secondaryHex: '#4f46e5',
    bgHex: '#090716',
    previewType: 'focal-stage',
  },
  {
    id: 'netflix-3d',
    name: 'المنصة ثلاثية الأبعاد',
    tag: 'عرض 3D',
    description: 'بوستر مركزي بارز محاط بأجنحة بوسترات مائلة وبحث مباشر وصف متابعة المشاهدة.',
    accentHex: '#dc2626',
    secondaryHex: '#f59e0b',
    bgHex: '#0a0b0f',
    previewType: 'wing-3d',
  },
  {
    id: 'oli-studio',
    name: 'الاستوديو الفني المنحني',
    tag: 'معرض فني',
    description: 'معرض أفقي مقوّس يستعرض أعمالك في لوحات متجاورة مائلة بشعار القطة بالمنتصف.',
    accentHex: '#f43f5e',
    secondaryHex: '#fb923c',
    bgHex: '#0c0c10',
    previewType: 'curved-fan',
  },
  {
    id: 'aurora-glass',
    name: 'الزجاج القطبي',
    tag: 'هادئ',
    description: 'توازن أنيق بزجاج شفاف وإضاءة زمردية وبنفسجية ناعمة وتفاصيل واضحة.',
    accentHex: '#10b981',
    secondaryHex: '#6366f1',
    bgHex: '#070c14',
    previewType: 'split-glass',
  },
  {
    id: 'cyber-neon',
    name: 'النيون المستقبلي',
    tag: 'عالي التباين',
    description: 'إطارات نيون سيان وأرجوانية حادة بأسلوب مستقبلي عصري وتوهج تقني.',
    accentHex: '#06b6d4',
    secondaryHex: '#d946ef',
    bgHex: '#05050a',
    previewType: 'neon-hud',
  },
  {
    id: 'sakura-light',
    name: 'الورق الدافئ الفاتح',
    tag: 'وضع نهاري',
    description: 'نمط فاتح مريح للعين بخلفية ورقية دافئة وخط داكن واضح ولمسات قرمزية.',
    isLight: true,
    accentHex: '#e11d48',
    secondaryHex: '#7c3aed',
    bgHex: '#f6f2eb',
    previewType: 'light-paper',
  },
];

const STORAGE_KEY = 'aniverse_site_style_v2';
export const SITE_STYLE_CHANGED_EVENT = 'aniverse:site-style-changed';

export function getSavedSiteStyle(): SiteStyleId {
  if (typeof window === 'undefined') return 'apple-tv-glass';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) as SiteStyleId | null;
    if (raw && SITE_STYLES.some((s) => s.id === raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'apple-tv-glass';
}

export function setSavedSiteStyle(styleId: SiteStyleId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, styleId);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<SiteStyleId>(SITE_STYLE_CHANGED_EVENT, { detail: styleId })
  );
}

export function getSiteStyleMeta(styleId: SiteStyleId): SiteStyleMeta {
  return SITE_STYLES.find((s) => s.id === styleId) || SITE_STYLES[0];
}

export function useSiteStyle(): [SiteStyleId, (next: SiteStyleId) => void, SiteStyleMeta] {
  const [styleId, setStyleId] = useState<SiteStyleId>(() => getSavedSiteStyle());

  useEffect(() => {
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<SiteStyleId>;
      if (custom.detail) {
        setStyleId(custom.detail);
      } else {
        setStyleId(getSavedSiteStyle());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setStyleId(getSavedSiteStyle());
      }
    };
    window.addEventListener(SITE_STYLE_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SITE_STYLE_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateStyle = (next: SiteStyleId) => {
    setStyleId(next);
    setSavedSiteStyle(next);
  };

  return [styleId, updateStyle, getSiteStyleMeta(styleId)];
}

const EDGE_GLASS_STORAGE_KEY = 'aniverse_edge_glass_v1';
export const EDGE_GLASS_CHANGED_EVENT = 'aniverse:edge-glass-changed';

export function getSavedEdgeGlassIntensity(): number {
  if (typeof window === 'undefined') return 75;
  try {
    const raw = window.localStorage.getItem(EDGE_GLASS_STORAGE_KEY);
    if (raw === null) return 75;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return Math.min(100, Math.max(0, Math.round(parsed)));
    }
  } catch {
    // ignore storage errors
  }
  return 75;
}

export function setSavedEdgeGlassIntensity(intensity: number): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.min(100, Math.max(0, Math.round(intensity)));
  try {
    window.localStorage.setItem(EDGE_GLASS_STORAGE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<number>(EDGE_GLASS_CHANGED_EVENT, { detail: clamped })
  );
}

export function useEdgeGlassIntensity(): [number, (next: number) => void] {
  const [intensity, setIntensity] = useState<number>(() => getSavedEdgeGlassIntensity());

  useEffect(() => {
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<number>;
      if (typeof custom.detail === 'number') {
        setIntensity(custom.detail);
      } else {
        setIntensity(getSavedEdgeGlassIntensity());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === EDGE_GLASS_STORAGE_KEY) {
        setIntensity(getSavedEdgeGlassIntensity());
      }
    };
    window.addEventListener(EDGE_GLASS_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EDGE_GLASS_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateIntensity = (next: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(next)));
    setIntensity(clamped);
    setSavedEdgeGlassIntensity(clamped);
  };

  return [intensity, updateIntensity];
}

const SERIES_TRAILER_ONLY_STORAGE_KEY = 'aniverse_series_trailer_only_v1';
export const SERIES_TRAILER_ONLY_CHANGED_EVENT = 'aniverse:series-trailer-only-changed';

export function getSavedSeriesWithTrailersOnly(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SERIES_TRAILER_ONLY_STORAGE_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setSavedSeriesWithTrailersOnly(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SERIES_TRAILER_ONLY_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<boolean>(SERIES_TRAILER_ONLY_CHANGED_EVENT, { detail: enabled })
  );
}

export function useSeriesWithTrailersOnly(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => getSavedSeriesWithTrailersOnly());

  useEffect(() => {
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === 'boolean') {
        setEnabled(custom.detail);
      } else {
        setEnabled(getSavedSeriesWithTrailersOnly());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === SERIES_TRAILER_ONLY_STORAGE_KEY) {
        setEnabled(getSavedSeriesWithTrailersOnly());
      }
    };
    window.addEventListener(SERIES_TRAILER_ONLY_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SERIES_TRAILER_ONLY_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateEnabled = (next: boolean) => {
    setEnabled(next);
    setSavedSeriesWithTrailersOnly(next);
  };

  return [enabled, updateEnabled];
}
