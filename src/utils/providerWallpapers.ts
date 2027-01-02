import { useMemo } from 'react';
import { readOriginalImageFileAsDataUrl } from './siteBackground.ts';
import {
  getCachedGlobalWallpapersState,
  isValidSafeWallpaperUrl,
  saveGlobalProviderWallpaper,
  useGlobalWallpapersState,
} from './globalWallpapers.ts';

export type ProviderWallpaperMode = 'empty' | 'url' | 'upload';

export interface ProviderWallpaperSlot {
  providerId: string;
  mode: ProviderWallpaperMode;
  imageUrl: string;
  updatedAtMs: number;
}

export interface SaveProviderWallpaperResult {
  ok: boolean;
  slot: ProviderWallpaperSlot;
  error?: string;
}

export const PROVIDER_WALLPAPERS_STORAGE_KEY = 'aniverse_provider_wallpapers_v1';

export function isValidProviderWallpaperUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('data:image/')) return true;
  return isValidSafeWallpaperUrl(trimmed);
}

export function createEmptyProviderSlot(providerId: string): ProviderWallpaperSlot {
  return {
    providerId,
    mode: 'empty',
    imageUrl: '',
    updatedAtMs: 0,
  };
}

function buildProviderSlotsMap(
  providerMap: Record<string, string>,
  updatedAtMs: number
): Record<string, ProviderWallpaperSlot> {
  const out: Record<string, ProviderWallpaperSlot> = {};
  for (const [id, url] of Object.entries(providerMap || {})) {
    const cleanId = id.trim().toLowerCase();
    const cleanUrl = (url || '').trim();
    if (!cleanId || !cleanUrl) continue;
    const isUploadedAsset = cleanUrl.startsWith('/api/site-settings/custom-asset/');
    out[cleanId] = {
      providerId: cleanId,
      mode: isUploadedAsset ? 'upload' : 'url',
      imageUrl: cleanUrl,
      updatedAtMs,
    };
  }
  return out;
}

export function getSavedProviderWallpapers(): Record<string, ProviderWallpaperSlot> {
  const shared = getCachedGlobalWallpapersState();
  return buildProviderSlotsMap(shared.providerWallpapers, shared.updatedAtMs);
}

export function getProviderWallpaper(providerId: string | null): ProviderWallpaperSlot {
  const cleanId = (providerId || '').trim().toLowerCase();
  if (!cleanId) return createEmptyProviderSlot('');
  const all = getSavedProviderWallpapers();
  return all[cleanId] || createEmptyProviderSlot(cleanId);
}

export async function saveProviderWallpaper(
  providerId: string,
  payload: { mode: 'url' | 'upload'; imageUrl: string }
): Promise<SaveProviderWallpaperResult> {
  const cleanId = providerId.trim().toLowerCase();
  if (!cleanId) {
    return {
      ok: false,
      slot: createEmptyProviderSlot(''),
      error: 'معرّف الشركة غير صالح.',
    };
  }

  const trimmedUrl = (payload.imageUrl || '').trim();
  if (!isValidProviderWallpaperUrl(trimmedUrl)) {
    return {
      ok: false,
      slot: getProviderWallpaper(cleanId),
      error: 'يرجى إدخال رابط صورة صحيح (https:// أو http://) أو اختيار ملف صورة.',
    };
  }

  const res = await saveGlobalProviderWallpaper({
    providerId: cleanId,
    mode: payload.mode,
    url: payload.mode === 'url' ? trimmedUrl : undefined,
    dataUrl: payload.mode === 'upload' ? trimmedUrl : undefined,
  });

  const savedUrl = res.state.providerWallpapers[cleanId] || '';
  return {
    ok: res.ok,
    slot: savedUrl
      ? {
          providerId: cleanId,
          mode: payload.mode,
          imageUrl: savedUrl,
          updatedAtMs: res.state.updatedAtMs,
        }
      : createEmptyProviderSlot(cleanId),
    error: res.error,
  };
}

export async function clearProviderWallpaper(
  providerId: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = providerId.trim().toLowerCase();
  if (!cleanId) return { ok: false, error: 'معرّف الشركة غير صالح.' };
  const res = await saveGlobalProviderWallpaper({
    providerId: cleanId,
    mode: 'clear',
  });
  return { ok: res.ok, error: res.error };
}

export async function readProviderWallpaperFile(
  file: File
): Promise<{ ok: true; dataUrl: string; sizeKb: number } | { ok: false; error: string }> {
  return readOriginalImageFileAsDataUrl(file);
}

export function useProviderWallpapers(): {
  wallpapers: Record<string, ProviderWallpaperSlot>;
  saveSlot: (
    providerId: string,
    payload: { mode: 'url' | 'upload'; imageUrl: string }
  ) => Promise<SaveProviderWallpaperResult>;
  clearSlot: (providerId: string) => Promise<{ ok: boolean; error?: string }>;
  resolveSlotUrl: (providerId: string | null) => string | null;
} {
  const globalState = useGlobalWallpapersState();
  const wallpapers = useMemo(
    () => buildProviderSlotsMap(globalState.providerWallpapers, globalState.updatedAtMs),
    [globalState.providerWallpapers, globalState.updatedAtMs]
  );

  const resolveSlotUrl = (providerId: string | null): string | null => {
    const cleanId = (providerId || '').trim().toLowerCase();
    if (!cleanId) return null;
    const slot = wallpapers[cleanId];
    if (!slot || slot.mode === 'empty' || !slot.imageUrl) {
      return null;
    }
    return slot.imageUrl;
  };

  return {
    wallpapers,
    saveSlot: saveProviderWallpaper,
    clearSlot: clearProviderWallpaper,
    resolveSlotUrl,
  };
}
