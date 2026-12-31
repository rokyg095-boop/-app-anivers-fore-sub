import { COMICS_DATA, Comic, DubEpisode, DubSeries } from '../data/mockData';
import { resolveKnownTmdbMapping } from '../config/nexstream';
import { getAllEffectiveMediaWorks } from './catalogOverrides';

export type UnifiedSectionType =
  | 'anime'
  | 'animation_movies'
  | 'movie'
  | 'tv'
  | 'dubbed'
  | 'comics';

export type UnifiedSourceType = 'manual' | 'tmdb';

export interface UnifiedSearchEntry {
  id: string;
  kind: 'media' | 'comic';
  sourceType: UnifiedSourceType;
  tmdbId?: number;
  section: UnifiedSectionType;
  sectionLabel: string;
  sourceBadge: string;
  title: string;
  originalTitle: string;
  coverImage: string;
  genres: string[];
  rating: number;
  metaText: string;
  synopsis: string;
  mediaSeries?: DubSeries;
  comic?: Comic;
}

export const TMDB_CACHE_UPDATED_EVENT = 'aniverse:tmdb-cache-updated';

export const ANIM_MOVIES_CACHE_V2_PREFIX = 'aniverse_tmdb_anim_movies_v2_';
const ANIM_MOVIES_CACHE_V1_PREFIX = 'aniverse_tmdb_anim_movies_v1_';
export const REGULAR_MOVIES_CACHE_V1_PREFIX = 'aniverse_tmdb_regular_movies_v1_';
export const TMDB_TV_CACHE_V3_PREFIX = 'aniverse_tmdb_tv_cache_v3_';
const TMDB_TV_CACHE_V2_PREFIX = 'aniverse_tmdb_tv_cache_v2_';
const TMDB_TV_CACHE_V1_PREFIX = 'aniverse_tmdb_tv_cache_v1_';
export const ANIME_SERIES_CACHE_V1_PREFIX = 'aniverse_tmdb_anime_v1_';
export const DUBBED_SERIES_CACHE_V1_PREFIX = 'aniverse_tmdb_dubbed_v1_';

const UNIFIED_SEARCH_CACHE_KEY = 'aniverse_tmdb_search_cache_v1';
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const SECTION_SEED_FRESH_MS = 10 * 60 * 1000;
const MAX_CACHED_SEARCH_QUERIES = 30;
const MAX_SECTION_CACHED_ITEMS = 220;

export function notifyTmdbCacheUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(TMDB_CACHE_UPDATED_EVENT));
}

interface CachedSearchBucket {
  savedAt: number;
  configured: boolean;
  items: UnifiedSearchEntry[];
}

export interface RawTmdbSearchLikeItem {
  tmdbId: number;
  mediaType?: 'tv' | 'movie';
  title: string;
  originalTitle?: string;
  overview?: string;
  posterUrl?: string;
  backdropUrl?: string;
  releaseDate?: string;
  voteAverage?: number;
  genres?: string[];
  genreIds?: number[];
  originalLanguage?: string;
}

export interface CompactTmdbSectionCachePayload<T extends RawTmdbSearchLikeItem> {
  savedAt: number;
  totalPages: number;
  nextPage: number;
  hasMore: boolean;
  items: T[];
}

export function compactAndSaveTmdbSectionCache<T extends RawTmdbSearchLikeItem>(
  storageKey: string,
  items: T[],
  meta: {
    totalPages: number;
    nextPage: number;
    hasMore: boolean;
  }
): void {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) return;

  try {
    const seen = new Set<number>();
    const compact: T[] = [];
    for (const raw of items) {
      const id = Number(raw?.tmdbId);
      if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      const overview = String(raw.overview || '').trim();
      compact.push({
        ...raw,
        overview: overview.length > 220 ? `${overview.slice(0, 217)}...` : overview,
      });
      if (compact.length >= MAX_SECTION_CACHED_ITEMS) break;
    }

    const payload: CompactTmdbSectionCachePayload<T> = {
      savedAt: Date.now(),
      totalPages: Math.max(1, meta.totalPages),
      nextPage: Math.max(2, meta.nextPage),
      hasMore: Boolean(meta.hasMore),
      items: compact,
    };

    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Fallback smaller slice if browser storage is tight
      payload.items = compact.slice(0, 90);
      localStorage.setItem(storageKey, JSON.stringify(payload));
    }
    notifyTmdbCacheUpdated();
  } catch {
    // ignore storage quota errors
  }
}

export function readTmdbSectionCache<T extends RawTmdbSearchLikeItem>(
  storageKey: string,
  legacyKeys: string[] = []
): CompactTmdbSectionCachePayload<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(storageKey) ||
      legacyKeys.map((k) => localStorage.getItem(k)).find(Boolean) ||
      null;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompactTmdbSectionCachePayload<T>> & {
      shows?: T[];
      movies?: T[];
    };
    const arr = Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed?.shows)
      ? parsed.shows
      : Array.isArray(parsed?.movies)
      ? parsed.movies
      : [];
    if (arr.length === 0) return null;
    return {
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
      totalPages: typeof parsed.totalPages === 'number' ? Math.max(1, parsed.totalPages) : 1,
      nextPage: typeof parsed.nextPage === 'number' ? Math.max(2, parsed.nextPage) : 2,
      hasMore: typeof parsed.hasMore === 'boolean' ? parsed.hasMore : arr.length >= 20,
      items: arr,
    };
  } catch {
    return null;
  }
}

function normalizeTextKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '');
}

function getSectionLabel(section: UnifiedSectionType): string {
  switch (section) {
    case 'animation_movies':
      return 'أفلام الأنميشن';
    case 'movie':
      return 'الأفلام';
    case 'tv':
      return 'المسلسلات التلفزيونية';
    case 'anime':
      return 'الأنمي';
    case 'dubbed':
      return 'الأنميشن والكرتون';
    case 'comics':
      return 'الكوميكس';
  }
}

export function resolveTmdbSection(
  item: RawTmdbSearchLikeItem,
  hintSection?: Exclude<UnifiedSectionType, 'comics'>
): Exclude<UnifiedSectionType, 'comics'> {
  if (hintSection) return hintSection;

  const isMovie = item.mediaType === 'movie';
  const genreIds = Array.isArray(item.genreIds) ? item.genreIds : [];
  const genres = Array.isArray(item.genres) ? item.genres : [];
  const isAnimation =
    genreIds.includes(16) ||
    genres.some((g) => g.includes('أنيميشن') || g.includes('أنميشن'));
  const lang = String(item.originalLanguage || '').trim().toLowerCase();

  if (isMovie) {
    return isAnimation ? 'animation_movies' : 'movie';
  }
  if (isAnimation && lang === 'ja') {
    return 'anime';
  }
  if (isAnimation) {
    return 'dubbed';
  }
  return 'tv';
}

export function buildDubSeriesFromTmdbItem(
  item: RawTmdbSearchLikeItem,
  hintSection?: Exclude<UnifiedSectionType, 'comics'>
): DubSeries {
  const section = resolveTmdbSection(item, hintSection);
  const category: DubSeries['category'] =
    section === 'animation_movies' || section === 'movie'
      ? 'movie'
      : section === 'anime'
      ? 'anime'
      : section === 'dubbed'
      ? 'dubbed'
      : 'tv';
  const isMovie = category === 'movie';
  const safeId = `tmdb-${section === 'animation_movies' ? 'anim-movie' : category}-${item.tmdbId}`;
  const cleanTitle = String(item.title || item.originalTitle || '').trim();
  const cleanOriginal = String(item.originalTitle || cleanTitle).trim();
  const cleanSynopsis =
    String(item.overview || '').trim() ||
    (isMovie
      ? 'فيلم متاح عبر قاعدة TMDB مع تشغيل مباشر على NexStream.'
      : 'مسلسل متاح عبر قاعدة TMDB مع جلب تلقائي للمواسم والحلقات وتشغيل على NexStream.');
  const poster = String(item.posterUrl || item.backdropUrl || '');
  const backdrop = String(item.backdropUrl || item.posterUrl || '');
  const finalGenres =
    Array.isArray(item.genres) && item.genres.length > 0
      ? item.genres
      : section === 'animation_movies'
      ? ['أنيميشن', 'أفلام']
      : section === 'anime'
      ? ['أنيميشن', 'أنمي']
      : section === 'dubbed'
      ? ['أنيميشن', 'كرتون']
      : isMovie
      ? ['أفلام']
      : ['دراما', 'مسلسلات'];

  const firstEpisode: DubEpisode = {
    id: `${safeId}-ep1`,
    episodeNumber: 1,
    title: isMovie ? `${cleanTitle} (الفيلم الكامل)` : 'الحلقة 1',
    duration: isMovie ? 'فيلم كامل' : '45:00',
    thumbnail: backdrop || poster,
    videoUrl: '',
    dubStudio: 'TMDB · NexStream HD',
    voiceActors: [],
    releaseDate: String(item.releaseDate || ''),
    description: cleanSynopsis,
  };

  return {
    id: safeId,
    tmdbId: item.tmdbId,
    title: cleanTitle,
    originalTitle: cleanOriginal,
    category,
    synopsis: cleanSynopsis,
    coverImage: poster,
    bannerImage: backdrop,
    director: 'TMDB',
    episodesCount: 1,
    rating: Number(item.voteAverage || 0),
    genres: finalGenres,
    dubStudio: 'TMDB · NexStream HD',
    seasons: [
      {
        id: `${safeId}-s1`,
        seasonNumber: 1,
        title: isMovie ? 'الفيلم الكامل' : 'الموسم 1',
        episodesCount: 1,
        episodes: [firstEpisode],
      },
    ],
    episodes: [firstEpisode],
  };
}

export function mapTmdbItemToUnifiedEntry(
  item: RawTmdbSearchLikeItem,
  hintSection?: Exclude<UnifiedSectionType, 'comics'>
): UnifiedSearchEntry | null {
  const tmdbId = Number(item.tmdbId);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  const title = String(item.title || item.originalTitle || '').trim();
  if (!title) return null;

  const section = resolveTmdbSection(item, hintSection);
  const series = buildDubSeriesFromTmdbItem(item, section);
  const year = String(item.releaseDate || '').slice(0, 4);
  const isMovie = section === 'animation_movies' || section === 'movie';
  const metaText = isMovie
    ? year
      ? `فيلم · ${year}`
      : 'فيلم كامل'
    : year
    ? `مسلسل · ${year}`
    : 'TMDB · NexStream';

  return {
    id: series.id,
    kind: 'media',
    sourceType: 'tmdb',
    tmdbId,
    section,
    sectionLabel: getSectionLabel(section),
    sourceBadge: 'TMDB',
    title: series.title,
    originalTitle: series.originalTitle || '',
    coverImage: series.coverImage,
    genres: series.genres,
    rating: series.rating || 0,
    metaText,
    synopsis: series.synopsis || '',
    mediaSeries: series,
  };
}

function readCachedTmdbEntriesFromStorage(): UnifiedSearchEntry[] {
  if (typeof window === 'undefined') return [];
  const entries: UnifiedSearchEntry[] = [];

  const pushItemsFromPayload = (
    raw: string | null,
    defaultMediaType: 'movie' | 'tv',
    hintSection: Exclude<UnifiedSectionType, 'comics'>
  ) => {
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      items?: RawTmdbSearchLikeItem[];
      shows?: RawTmdbSearchLikeItem[];
      movies?: RawTmdbSearchLikeItem[];
    };
    const arr = Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed?.shows)
      ? parsed.shows
      : Array.isArray(parsed?.movies)
      ? parsed.movies
      : [];
    for (const item of arr) {
      const mapped = mapTmdbItemToUnifiedEntry(
        { ...item, mediaType: item.mediaType || defaultMediaType },
        hintSection
      );
      if (mapped) entries.push(mapped);
    }
  };

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;

      if (
        key.startsWith(ANIM_MOVIES_CACHE_V2_PREFIX) ||
        key.startsWith(ANIM_MOVIES_CACHE_V1_PREFIX)
      ) {
        pushItemsFromPayload(localStorage.getItem(key), 'movie', 'animation_movies');
      } else if (key.startsWith(REGULAR_MOVIES_CACHE_V1_PREFIX)) {
        pushItemsFromPayload(localStorage.getItem(key), 'movie', 'movie');
      } else if (
        key.startsWith(TMDB_TV_CACHE_V3_PREFIX) ||
        key.startsWith(TMDB_TV_CACHE_V2_PREFIX) ||
        key.startsWith(TMDB_TV_CACHE_V1_PREFIX)
      ) {
        pushItemsFromPayload(localStorage.getItem(key), 'tv', 'tv');
      } else if (key.startsWith(ANIME_SERIES_CACHE_V1_PREFIX)) {
        pushItemsFromPayload(localStorage.getItem(key), 'tv', 'anime');
      } else if (key.startsWith(DUBBED_SERIES_CACHE_V1_PREFIX)) {
        pushItemsFromPayload(localStorage.getItem(key), 'tv', 'dubbed');
      } else if (key === UNIFIED_SEARCH_CACHE_KEY) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Record<string, CachedSearchBucket>;
        for (const bucket of Object.values(parsed || {})) {
          for (const item of bucket?.items || []) {
            if (item?.id && item?.mediaSeries) {
              entries.push(item);
            }
          }
        }
      }
    }
  } catch {
    // ignore storage parse errors
  }

  return entries;
}

export function buildLocalAndCachedUnifiedCatalog(options?: {
  includeComics?: boolean;
}): UnifiedSearchEntry[] {
  const includeComics = options?.includeComics !== false;
  const mediaWorks = getAllEffectiveMediaWorks();

  const manualEntries: UnifiedSearchEntry[] = mediaWorks.map((series) => {
    const resolvedTmdb = resolveKnownTmdbMapping(series, series.tmdbId);
    const isAnimMovie =
      series.category === 'movie' &&
      (series.genres || []).some(
        (g) => g.includes('أنيميشن') || g.includes('أنميشن')
      );
    const sec: Exclude<UnifiedSectionType, 'comics'> =
      series.category === 'anime'
        ? 'anime'
        : series.category === 'tv'
        ? 'tv'
        : isAnimMovie
        ? 'animation_movies'
        : series.category === 'movie'
        ? 'movie'
        : 'dubbed';
    const metaText =
      series.category === 'movie'
        ? 'فيلم كامل'
        : `${series.seasons.length} ${series.seasons.length === 1 ? 'موسم' : 'مواسم'} · ${series.episodesCount} حلقة`;

    return {
      id: series.id,
      kind: 'media',
      sourceType: 'manual',
      tmdbId: resolvedTmdb?.tmdbId,
      section: sec,
      sectionLabel: getSectionLabel(sec),
      sourceBadge: series.id.startsWith('cw-') ? 'مضاف' : 'مختار',
      title: series.title,
      originalTitle: series.originalTitle || '',
      coverImage: series.coverImage,
      genres: series.genres || [],
      rating: series.rating || 0,
      metaText,
      synopsis: series.synopsis || '',
      mediaSeries: resolvedTmdb?.tmdbId && !series.tmdbId
        ? { ...series, tmdbId: resolvedTmdb.tmdbId }
        : series,
    };
  });

  const comicEntries: UnifiedSearchEntry[] = includeComics
    ? COMICS_DATA.map((comic) => ({
        id: `comic-${comic.id}`,
        kind: 'comic',
        sourceType: 'manual',
        section: 'comics',
        sectionLabel: 'الكوميكس',
        sourceBadge: 'كوميكس',
        title: comic.title,
        originalTitle: comic.originalTitle || '',
        coverImage: comic.coverImage,
        genres: comic.genres || [],
        rating: comic.rating || 0,
        metaText: `${comic.chapters.length} فصول · ${comic.status}`,
        synopsis: comic.synopsis || '',
        comic,
      }))
    : [];

  const cachedTmdbEntries = readCachedTmdbEntriesFromStorage();
  return mergeAndDeduplicateEntries([...manualEntries, ...comicEntries], cachedTmdbEntries);
}

export function mergeAndDeduplicateEntries(
  primaryEntries: UnifiedSearchEntry[],
  secondaryTmdbEntries: UnifiedSearchEntry[]
): UnifiedSearchEntry[] {
  const seenIds = new Set<string>();
  const seenTmdbKeys = new Set<string>();
  const seenTitleKeys = new Set<string>();
  const merged: UnifiedSearchEntry[] = [];

  const registerEntry = (entry: UnifiedSearchEntry): boolean => {
    if (seenIds.has(entry.id)) return false;

    const mediaKind =
      entry.kind === 'comic'
        ? 'comic'
        : entry.section === 'movie' || entry.section === 'animation_movies'
        ? 'movie'
        : 'tv';

    const tmdbKey =
      entry.tmdbId && Number.isInteger(entry.tmdbId) && entry.tmdbId > 0
        ? `${mediaKind}:${entry.tmdbId}`
        : '';
    if (tmdbKey && seenTmdbKeys.has(tmdbKey)) {
      return false;
    }

    const normPrimary = normalizeTextKey(entry.title);
    const normOrig = normalizeTextKey(entry.originalTitle);
    const titleKey = normPrimary ? `${mediaKind}:t:${normPrimary}` : '';
    const origKey = normOrig ? `${mediaKind}:t:${normOrig}` : '';
    if (
      (titleKey && seenTitleKeys.has(titleKey)) ||
      (origKey && seenTitleKeys.has(origKey))
    ) {
      return false;
    }

    seenIds.add(entry.id);
    if (tmdbKey) seenTmdbKeys.add(tmdbKey);
    if (titleKey) seenTitleKeys.add(titleKey);
    if (origKey) seenTitleKeys.add(origKey);
    merged.push(entry);
    return true;
  };

  for (const item of primaryEntries) registerEntry(item);
  for (const item of secondaryTmdbEntries) registerEntry(item);
  return merged;
}

function readSearchCacheMap(): Record<string, CachedSearchBucket> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(UNIFIED_SEARCH_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedSearchBucket>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSearchCacheBucket(
  cacheKey: string,
  bucket: CachedSearchBucket
): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readSearchCacheMap();
    map[cacheKey] = bucket;
    const keys = Object.keys(map);
    if (keys.length > MAX_CACHED_SEARCH_QUERIES) {
      keys
        .sort((a, b) => (map[a]?.savedAt || 0) - (map[b]?.savedAt || 0))
        .slice(0, keys.length - MAX_CACHED_SEARCH_QUERIES)
        .forEach((oldKey) => delete map[oldKey]);
    }
    localStorage.setItem(UNIFIED_SEARCH_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export async function searchTmdbUnifiedWithCache(
  query: string,
  type: 'multi' | 'movie' | 'tv' = 'multi',
  signal?: AbortSignal
): Promise<{ configured: boolean; fromCache: boolean; items: UnifiedSearchEntry[] }> {
  const cleaned = query.trim();
  if (cleaned.length < 2) {
    return { configured: true, fromCache: true, items: [] };
  }

  const cacheKey = `${type}:${cleaned.toLowerCase()}`;
  const cachedMap = readSearchCacheMap();
  const cachedBucket = cachedMap[cacheKey];
  if (cachedBucket && Date.now() - cachedBucket.savedAt < SEARCH_CACHE_TTL_MS) {
    return {
      configured: cachedBucket.configured,
      fromCache: true,
      items: Array.isArray(cachedBucket.items) ? cachedBucket.items : [],
    };
  }

  try {
    const params = new URLSearchParams({ query: cleaned, type });
    const res = await fetch(`/api/tmdb/search?${params.toString()}`, { signal });
    const data = await res.json().catch(() => null);

    if (!res.ok || !data?.ok) {
      if (cachedBucket) {
        return {
          configured: cachedBucket.configured,
          fromCache: true,
          items: cachedBucket.items || [],
        };
      }
      return { configured: true, fromCache: false, items: [] };
    }

    if (data.configured === false) {
      return { configured: false, fromCache: false, items: [] };
    }

    const rawResults = Array.isArray(data.results)
      ? (data.results as RawTmdbSearchLikeItem[])
      : [];
    const mapped = rawResults
      .map((item) => mapTmdbItemToUnifiedEntry(item))
      .filter((x): x is UnifiedSearchEntry => Boolean(x));

    writeSearchCacheBucket(cacheKey, {
      savedAt: Date.now(),
      configured: true,
      items: mapped,
    });

    return { configured: true, fromCache: false, items: mapped };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    if (cachedBucket) {
      return {
        configured: cachedBucket.configured,
        fromCache: true,
        items: cachedBucket.items || [],
      };
    }
    return { configured: true, fromCache: false, items: [] };
  }
}

let inFlightSeedPrefetch: Promise<UnifiedSearchEntry[]> | null = null;

export async function prefetchTmdbSeedFeedsOnce(): Promise<UnifiedSearchEntry[]> {
  if (typeof window === 'undefined') return [];
  if (inFlightSeedPrefetch) return inFlightSeedPrefetch;

  const seeds: Array<{
    url: string;
    storageKey: string;
    hint: Exclude<UnifiedSectionType, 'comics'>;
  }> = [
    {
      url: '/api/tmdb/discover?category=tv&feed=trending&page=1&pages=5',
      storageKey: `${TMDB_TV_CACHE_V3_PREFIX}trending`,
      hint: 'tv',
    },
    {
      url: '/api/tmdb/discover?category=anime&feed=popular&with_genres=16&page=1&pages=5',
      storageKey: `${ANIME_SERIES_CACHE_V1_PREFIX}popular`,
      hint: 'anime',
    },
    {
      url: '/api/tmdb/discover?category=movie&feed=popular&page=1&pages=5',
      storageKey: `${REGULAR_MOVIES_CACHE_V1_PREFIX}popular`,
      hint: 'movie',
    },
    {
      url: '/api/tmdb/discover?category=animation_movies&feed=popular&with_genres=16&page=1&pages=5',
      storageKey: `${ANIM_MOVIES_CACHE_V2_PREFIX}popular`,
      hint: 'animation_movies',
    },
    {
      url: '/api/tmdb/discover?category=dubbed&feed=popular&with_genres=16&page=1&pages=5',
      storageKey: `${DUBBED_SERIES_CACHE_V1_PREFIX}popular`,
      hint: 'dubbed',
    },
  ];

  inFlightSeedPrefetch = (async () => {
    const settled = await Promise.allSettled(
      seeds.map(async (s) => {
        const cached = readTmdbSectionCache<RawTmdbSearchLikeItem>(s.storageKey);
        if (cached && cached.items.length >= 25 && Date.now() - cached.savedAt < SECTION_SEED_FRESH_MS) {
          return cached.items
            .map((r) => mapTmdbItemToUnifiedEntry(r, s.hint))
            .filter((x): x is UnifiedSearchEntry => Boolean(x));
        }

        const res = await fetch(s.url);
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok || !Array.isArray(json.results)) {
          return cached
            ? cached.items
                .map((r) => mapTmdbItemToUnifiedEntry(r, s.hint))
                .filter((x): x is UnifiedSearchEntry => Boolean(x))
            : [];
        }

        const rawItems = json.results as RawTmdbSearchLikeItem[];
        if (rawItems.length > 0) {
          compactAndSaveTmdbSectionCache(s.storageKey, rawItems, {
            totalPages: Number(json.totalPages || 1),
            nextPage: Number(json.nextPage || 6),
            hasMore: Boolean(json.hasMore ?? Number(json.totalPages || 1) >= 6),
          });
        }

        return rawItems
          .map((r) => mapTmdbItemToUnifiedEntry(r, s.hint))
          .filter((x): x is UnifiedSearchEntry => Boolean(x));
      })
    );

    const collected: UnifiedSearchEntry[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') collected.push(...r.value);
    }
    return collected;
  })();

  try {
    return await inFlightSeedPrefetch;
  } finally {
    inFlightSeedPrefetch = null;
  }
}
