/**
 * Centralized NexStream Player Configuration & Helpers (NO hardcoded secrets).
 *
 * 30-Day Key Renewal Reminder:
 * The NexStream API key expires every 30 days. To renew it WITHOUT touching any
 * source code, update the server-side environment variable `NEXSTREAM_API_KEY`
 * in Settings -> Secrets (or your server `.env` file) and restart the server.
 *
 * Official embed routes served through `/api/nexstream/embed`:
 * - Movie: https://api.codespecters.com/embed/movie/{tmdbId}?apikey={NEXSTREAM_API_KEY}
 * - TV:    https://api.codespecters.com/embed/tv/{tmdbId}/{season}/{episode}?apikey={NEXSTREAM_API_KEY}
 */

import bundledTmdbMappings from '../data/tmdbMappings.json';
import { getCustomEpisodeSource } from '../utils/videoSource';

export const NEXSTREAM_EMBED_ORIGIN = 'https://api.codespecters.com';
export const NEXSTREAM_EMBED_BASE_URL = `${NEXSTREAM_EMBED_ORIGIN}/embed`;
export const NEXSTREAM_KEY_ENV_VAR = 'NEXSTREAM_API_KEY';
export const NEXSTREAM_KEY_TTL_DAYS = 30;

export type NexstreamMediaType = 'movie' | 'tv';

interface KnownTmdbMapping {
  tmdbId: number;
  mediaType: NexstreamMediaType;
}

// Public catalog TMDB numeric IDs mirrored from server.ts (NO secrets or API keys).
const BUILTIN_TMDB_ID_MAP: Record<string, KnownTmdbMapping> = {
  'over-the-garden-wall': { tmdbId: 61617, mediaType: 'tv' },
  'adventure-time-dub': { tmdbId: 15260, mediaType: 'tv' },
  'avatar-the-last-airbender': { tmdbId: 246, mediaType: 'tv' },
  'fionna-and-cake': { tmdbId: 131378, mediaType: 'tv' },
  'amphibia-dub': { tmdbId: 85349, mediaType: 'tv' },
  'adventure-time-distant-lands': { tmdbId: 94810, mediaType: 'tv' },
  'the-fragrant-flower-blooms-with-dignity': { tmdbId: 271607, mediaType: 'tv' },
  naruto: { tmdbId: 46260, mediaType: 'tv' },
  'spider-man-across-the-spider-verse': { tmdbId: 569094, mediaType: 'movie' },
  'spider-man-brand-new-day': { tmdbId: 969681, mediaType: 'movie' },
  'harry-potter-and-the-philosophers-stone': { tmdbId: 671, mediaType: 'movie' },
  'harry-potter-and-the-chamber-of-secrets': { tmdbId: 672, mediaType: 'movie' },
};

const TMDB_CUSTOM_MAP_STORAGE_KEY = 'aniverse_tmdb_custom_map_v1';

function readLocalCustomTmdbMapping(seriesId: string): KnownTmdbMapping | null {
  if (typeof window === 'undefined' || !seriesId) return null;
  try {
    const raw = window.localStorage.getItem(TMDB_CUSTOM_MAP_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { tmdbId?: number; mediaType?: string }>;
    const entry = map?.[seriesId];
    if (entry?.tmdbId && Number.isInteger(entry.tmdbId) && entry.tmdbId > 0) {
      return {
        tmdbId: entry.tmdbId,
        mediaType: entry.mediaType === 'movie' ? 'movie' : 'tv',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a known public TMDB ID for a series without calling any API or reading secrets.
 */
export function resolveKnownTmdbMapping(
  series?: { id?: string; tmdbId?: number; category?: string } | null,
  explicitTmdbId?: number
): KnownTmdbMapping | null {
  const defaultType: NexstreamMediaType = series?.category === 'movie' ? 'movie' : 'tv';

  if (explicitTmdbId && Number.isInteger(explicitTmdbId) && explicitTmdbId > 0) {
    return { tmdbId: explicitTmdbId, mediaType: defaultType };
  }

  if (series?.tmdbId && Number.isInteger(series.tmdbId) && series.tmdbId > 0) {
    return { tmdbId: series.tmdbId, mediaType: defaultType };
  }

  const seriesId = series?.id?.trim() || '';
  if (!seriesId) return null;

  const customSaved = readLocalCustomTmdbMapping(seriesId);
  if (customSaved) return customSaved;

  const bundledMap = bundledTmdbMappings as Record<
    string,
    { tmdbId?: number; mediaType?: string }
  >;
  const bundled = bundledMap[seriesId];
  if (bundled?.tmdbId && Number.isInteger(bundled.tmdbId) && bundled.tmdbId > 0) {
    return {
      tmdbId: bundled.tmdbId,
      mediaType: bundled.mediaType === 'movie' ? 'movie' : 'tv',
    };
  }

  const importedMatch = seriesId.match(/^cw-(movie|tv|anime|dubbed)-tmdb-(\d+)$/i);
  if (importedMatch) {
    const parsedId = Number(importedMatch[2]);
    if (Number.isInteger(parsedId) && parsedId > 0) {
      return {
        tmdbId: parsedId,
        mediaType: importedMatch[1].toLowerCase() === 'movie' ? 'movie' : 'tv',
      };
    }
  }

  if (BUILTIN_TMDB_ID_MAP[seriesId]) {
    return BUILTIN_TMDB_ID_MAP[seriesId];
  }

  return null;
}

/**
 * Returns true if the episode/series has a valid tmdbId (plus season & episode number for TV)
 * so it can be played immediately via NexStream even without a Google Drive link.
 */
export function isEpisodePlayableViaNexstream(
  episode?: { episodeNumber?: number } | null,
  series?: { id?: string; tmdbId?: number; category?: string } | null,
  explicitTmdbId?: number,
  seasonNumber: number = 1
): boolean {
  const mapping = resolveKnownTmdbMapping(series, explicitTmdbId);
  if (!mapping || mapping.tmdbId <= 0) return false;
  if (mapping.mediaType === 'movie') return true;
  const epNum = Number(episode?.episodeNumber || 0);
  const sNum = Number(seasonNumber || 1);
  return Number.isFinite(sNum) && sNum >= 1 && Number.isFinite(epNum) && epNum >= 1;
}

/**
 * Checks whether an episode has any saved Drive/direct video source link.
 */
export function hasSavedEpisodeDriveOrVideo(
  episode?: { id?: string; driveLink?: string; videoUrl?: string } | null
): boolean {
  if (!episode) return false;
  const epSrc = episode.id ? getCustomEpisodeSource(episode.id) : null;
  return Boolean(
    epSrc?.driveLink || epSrc?.videoUrl || episode.driveLink || episode.videoUrl
  );
}

/**
 * Unified episode availability check: open if not coming soon, OR has a saved Drive/video link,
 * OR is playable immediately via NexStream (known tmdbId + season & episode number).
 */
export function isEpisodeAvailableForWatch(
  episode?: { id?: string; episodeNumber?: number; isComingSoon?: boolean; driveLink?: string; videoUrl?: string } | null,
  series?: { id?: string; tmdbId?: number; category?: string } | null,
  explicitTmdbId?: number,
  seasonNumber: number = 1
): boolean {
  if (!episode) return false;
  if (!episode.isComingSoon) return true;
  if (hasSavedEpisodeDriveOrVideo(episode)) return true;
  return isEpisodePlayableViaNexstream(episode, series, explicitTmdbId, seasonNumber);
}

export interface NexstreamEmbedResponse {
  ok: boolean;
  type?: NexstreamMediaType;
  tmdbId?: number;
  season?: number;
  episode?: number;
  embedUrl?: string;
  code?: 'KEY_MISSING' | 'TMDB_ID_NOT_FOUND' | 'INVALID_REQUEST' | string;
  error?: string;
}

/**
 * Ensures any dynamic iframe URL points strictly to https://api.codespecters.com/embed/.
 */
export function isValidNexstreamEmbedUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.origin === NEXSTREAM_EMBED_ORIGIN &&
      parsed.pathname.startsWith('/embed/')
    );
  } catch {
    return false;
  }
}

export async function fetchNexstreamStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/nexstream/status', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean; configured?: boolean };
    return Boolean(data?.ok && data?.configured);
  } catch {
    return false;
  }
}

export async function fetchNexstreamEmbedUrl(params: {
  tmdbId?: number;
  mediaType?: NexstreamMediaType;
  seriesId?: string;
  category?: string;
  title?: string;
  originalTitle?: string;
  season?: number;
  episode?: number;
  signal?: AbortSignal;
}): Promise<NexstreamEmbedResponse> {
  const qs = new URLSearchParams();
  if (params.tmdbId && Number.isInteger(params.tmdbId) && params.tmdbId > 0) {
    qs.set('tmdbId', String(params.tmdbId));
  }
  if (params.mediaType === 'tv' || params.mediaType === 'movie') {
    qs.set('mediaType', params.mediaType);
  }
  if (params.seriesId) qs.set('seriesId', params.seriesId);
  if (params.category) qs.set('category', params.category);
  if (params.title) qs.set('title', params.title);
  if (params.originalTitle) qs.set('originalTitle', params.originalTitle);
  if (params.season && params.season > 0) qs.set('season', String(Math.round(params.season)));
  if (params.episode && params.episode > 0) qs.set('episode', String(Math.round(params.episode)));

  try {
    const res = await fetch(`/api/nexstream/embed?${qs.toString()}`, {
      cache: 'no-store',
      signal: params.signal,
    });
    const data = (await res.json().catch(() => null)) as NexstreamEmbedResponse | null;
    if (!res.ok || !data?.ok || !isValidNexstreamEmbedUrl(data.embedUrl)) {
      return {
        ok: false,
        code: data?.code,
        error:
          data?.error ||
          'تعذّر تحميل مشغّل NexStream حالياً. تأكد من صلاحية المفتاح (يُجدَّد كل 30 يوماً) أو جرّب Google Drive.',
      };
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      error: 'تعذّر الاتصال بالخادم لجلب رابط NexStream. يمكنك العودة إلى Google Drive.',
    };
  }
}
