import { useMemo } from 'react';
import animeSkyBg from '../assets/images/anime_sky_backdrop_1798711303904.jpg';
import {
  getPresetById,
  readOriginalImageFileAsDataUrl,
  resolveSiteBackgroundImageUrl,
  SITE_BACKGROUND_PRESETS,
  useSiteBackground,
} from './siteBackground.ts';
import { getSavedProviderWallpapers } from './providerWallpapers.ts';
import {
  isValidSafeWallpaperUrl,
  saveGlobalWatchDefaultWallpaper,
  saveGlobalWatchWorkWallpaper,
  useGlobalWallpapersState,
} from './globalWallpapers.ts';

export type WatchBackgroundMode = 'default' | 'preset' | 'url' | 'upload';

export type WatchBackgroundPresetId =
  | 'apple-glass-default'
  | 'obsidian-cinema'
  | 'charcoal-velvet'
  | 'anime-sky';

export interface WatchBackgroundPreset {
  id: WatchBackgroundPresetId;
  name: string;
  gradient: string;
  imageUrl?: string;
}

export interface WatchBackgroundConfig {
  mode: WatchBackgroundMode;
  presetId: WatchBackgroundPresetId;
  imageUrl: string;
  workImageUrl: string;
  dimLevel: number; // 0..85 (%)
  updatedAtMs: number;
}

export interface AddedBackgroundLibraryItem {
  id: string;
  label: string;
  sourceTag: string;
  imageUrl: string;
}

export const WATCH_BACKGROUND_PRESETS: WatchBackgroundPreset[] = [
  {
    id: 'apple-glass-default',
    name: 'الافتراضي (يرجع للموحّدة)',
    gradient:
      'radial-gradient(circle at 50% 20%, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.45) 100%)',
  },
  {
    id: 'obsidian-cinema',
    name: 'سينما داكنة عميقة',
    gradient:
      'radial-gradient(circle at 25% 15%, rgba(255,255,255,0.09) 0%, transparent 48%), linear-gradient(160deg, #111116 0%, #07070a 58%, #030305 100%)',
  },
  {
    id: 'charcoal-velvet',
    name: 'فحمي دافئ هادئ',
    gradient:
      'radial-gradient(circle at 75% 20%, rgba(212,212,216,0.12) 0%, transparent 50%), linear-gradient(155deg, #18181d 0%, #0d0d11 55%, #060608 100%)',
  },
  {
    id: 'anime-sky',
    name: 'سماء الأنمي',
    gradient: 'linear-gradient(145deg, #173f88 0%, #102658 100%)',
    imageUrl: animeSkyBg,
  },
];

export function isValidWatchBackgroundUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('data:image/')) return true;
  return isValidSafeWallpaperUrl(trimmed);
}

export async function readWatchBackgroundFile(
  file: File
): Promise<{ ok: true; dataUrl: string; sizeKb: number } | { ok: false; error: string }> {
  return readOriginalImageFileAsDataUrl(file);
}

export function getSavedBackgroundLibraryOptions(
  providerLabels?: Record<string, string>
): AddedBackgroundLibraryItem[] {
  const items: AddedBackgroundLibraryItem[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: AddedBackgroundLibraryItem) => {
    const clean = item.imageUrl.trim();
    if (!clean || clean.startsWith('idb://') || seenUrls.has(clean)) {
      return;
    }
    seenUrls.add(clean);
    items.push({ ...item, imageUrl: clean });
  };

  const providerSlots = getSavedProviderWallpapers();
  for (const slot of Object.values(providerSlots)) {
    if (slot.mode !== 'empty' && slot.imageUrl) {
      const label = providerLabels?.[slot.providerId] || slot.providerId;
      pushUnique({
        id: `library-provider-${slot.providerId}`,
        label: `خلفية ${label}`,
        sourceTag: 'الشركات',
        imageUrl: slot.imageUrl,
      });
    }
  }

  for (const preset of SITE_BACKGROUND_PRESETS) {
    if (preset.imageUrl) {
      pushUnique({
        id: `library-preset-${preset.id}`,
        label: preset.name,
        sourceTag: 'مضافة',
        imageUrl: preset.imageUrl,
      });
    }
  }

  return items;
}

export function useWatchBackground(seriesId?: string): {
  config: WatchBackgroundConfig;
  visuals: {
    imageUrl: string | null;
    gradient: string | null;
    dimAlpha: number;
    isDefault: boolean;
    activeScope: 'work' | 'watch-global' | 'unified-fallback';
  };
  saveDefaultWatch: (payload: {
    mode?: 'default' | 'preset' | 'url' | 'upload' | 'reset' | 'dim-only';
    presetId?: WatchBackgroundPresetId;
    url?: string;
    dataUrl?: string;
    dimLevel?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveWorkWatch: (
    targetSeriesId: string,
    payload: { mode: 'url' | 'upload' | 'clear'; url?: string; dataUrl?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
} {
  const globalWallpapers = useGlobalWallpapersState();
  const [unifiedSiteBg] = useSiteBackground();
  const cleanSeriesId = (seriesId || '').trim();
  const workUrl = cleanSeriesId ? globalWallpapers.watchWorkWallpapers[cleanSeriesId] || '' : '';

  const config: WatchBackgroundConfig = useMemo(
    () => ({
      mode: globalWallpapers.watchDefaultMode,
      presetId: globalWallpapers.watchDefaultPresetId,
      imageUrl: globalWallpapers.watchDefaultUrl,
      workImageUrl: workUrl,
      dimLevel: globalWallpapers.watchDefaultDimLevel,
      updatedAtMs: globalWallpapers.updatedAtMs,
    }),
    [globalWallpapers, workUrl]
  );

  const visuals = useMemo(() => {
    const dimAlpha = Math.min(0.85, Math.max(0, config.dimLevel / 100));

    // 1. Per-work explicit Watch Wallpaper (highest priority if set by Admin)
    if (workUrl) {
      return {
        imageUrl: workUrl,
        gradient: null,
        dimAlpha,
        isDefault: false,
        activeScope: 'work' as const,
      };
    }

    // 2. Global Watch Default custom URL / Upload
    if (
      (config.mode === 'url' || config.mode === 'upload') &&
      config.imageUrl
    ) {
      return {
        imageUrl: config.imageUrl,
        gradient: null,
        dimAlpha,
        isDefault: false,
        activeScope: 'watch-global' as const,
      };
    }

    // 3. Explicit Watch Preset (other than 'default')
    if (config.mode === 'preset' && config.presetId !== 'apple-glass-default') {
      const preset =
        WATCH_BACKGROUND_PRESETS.find((p) => p.id === config.presetId) ||
        WATCH_BACKGROUND_PRESETS[0];
      return {
        imageUrl: preset.imageUrl || null,
        gradient: preset.imageUrl ? null : preset.gradient,
        dimAlpha,
        isDefault: false,
        activeScope: 'watch-global' as const,
      };
    }

    // 4. Automatic fallback to Unified Main Site Wallpaper
    const unifiedImage = resolveSiteBackgroundImageUrl(unifiedSiteBg);
    const unifiedPreset = getPresetById(unifiedSiteBg.presetId);
    return {
      imageUrl: unifiedImage,
      gradient: unifiedImage ? null : unifiedPreset.gradient,
      dimAlpha,
      isDefault: true,
      activeScope: 'unified-fallback' as const,
    };
  }, [workUrl, config.mode, config.imageUrl, config.presetId, config.dimLevel, unifiedSiteBg]);

  return {
    config,
    visuals,
    saveDefaultWatch: async (payload) => {
      const res = await saveGlobalWatchDefaultWallpaper(payload);
      return { ok: res.ok, error: res.error };
    },
    saveWorkWatch: async (targetSeriesId, payload) => {
      const res = await saveGlobalWatchWorkWallpaper({
        seriesId: targetSeriesId,
        ...payload,
      });
      return { ok: res.ok, error: res.error };
    },
  };
}
