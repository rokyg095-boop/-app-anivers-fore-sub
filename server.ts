import express from 'express';
import helmet from 'helmet';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import type { ReadableStream as WebReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_FILE_PATH = path.resolve(__dirname, 'src', 'data', 'savedEpisodeSources.json');
const BACKUP_FILE_PATH = path.resolve(__dirname, 'src', 'data', 'savedEpisodeSources.backup.json');
const CUSTOM_WORKS_FILE_PATH = path.resolve(__dirname, 'src', 'data', 'savedCustomWorks.json');
const CUSTOM_WORKS_BACKUP_PATH = path.resolve(__dirname, 'src', 'data', 'savedCustomWorks.backup.json');
const SITE_SETTINGS_FILE_PATH = path.resolve(__dirname, 'src', 'data', 'savedSiteSettings.json');
const SITE_SETTINGS_BACKUP_PATH = path.resolve(__dirname, 'src', 'data', 'savedSiteSettings.backup.json');
const ADMIN_WALLPAPER_ASSET_DIR = path.resolve(__dirname, 'src', 'data');
const ADMIN_WALLPAPER_META_FILE = path.resolve(__dirname, 'src', 'data', 'adminWallpaperAsset.json');
const ADMIN_AUTH_WALLPAPER_META_FILE = path.resolve(__dirname, 'src', 'data', 'adminAuthWallpaperAsset.json');
const GLOBAL_WALLPAPERS_FILE_PATH = path.resolve(__dirname, 'src', 'data', 'savedGlobalWallpapers.json');
const GLOBAL_WALLPAPERS_BACKUP_PATH = path.resolve(__dirname, 'src', 'data', 'savedGlobalWallpapers.backup.json');
const GLOBAL_WALLPAPERS_ASSETS_META_FILE = path.resolve(__dirname, 'src', 'data', 'globalWallpaperAssets.json');
const TMDB_MAPPINGS_PATH = path.resolve(__dirname, 'src', 'data', 'tmdbMappings.json');
const TMDB_DISCOVER_CACHE_PATH = path.resolve(__dirname, 'src', 'data', 'tmdbDiscoverCache.json');
const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || 'rock-science-qlvvl').trim();
const FIRESTORE_DATABASE_ID = (() => {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { firestoreDatabaseId?: string };
      if (cfg?.firestoreDatabaseId) return cfg.firestoreDatabaseId.trim();
    }
  } catch {
    // ignore read error
  }
  return 'ai-studio-aniverse-f39e1c23-fa8c-471d-baa5-dc5fe5fe91ee';
})();
const OWNER_ADMIN_EMAIL = (process.env.OWNER_ADMIN_EMAIL || 'rokyg095@gmail.com').trim().toLowerCase();
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;
const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';
const OMDB_API_BASE = 'https://www.omdbapi.com/';
const ANILIST_API_BASE = 'https://graphql.anilist.co';
const TVMAZE_API_BASE = 'https://api.tvmaze.com';
const KITSU_API_BASE = 'https://kitsu.io/api/edge';
const MANGADEX_API_BASE = 'https://api.mangadex.org';
const COMICVINE_API_BASE = 'https://comicvine.gamespot.com/api';

interface TmdbMappingEntry {
  tmdbId: number;
  mediaType: 'tv' | 'movie';
  title?: string;
  updatedAt?: string;
}

const BUILTIN_TMDB_MAP: Record<string, { tmdbId: number; mediaType: 'tv' | 'movie' }> = {
  'over-the-garden-wall': { tmdbId: 61617, mediaType: 'tv' },
  'adventure-time-dub': { tmdbId: 15260, mediaType: 'tv' },
  'avatar-the-last-airbender': { tmdbId: 246, mediaType: 'tv' },
  'fionna-and-cake': { tmdbId: 131378, mediaType: 'tv' },
  'amphibia-dub': { tmdbId: 85349, mediaType: 'tv' },
  'adventure-time-distant-lands': { tmdbId: 94810, mediaType: 'tv' },
  'the-fragrant-flower-blooms-with-dignity': { tmdbId: 271607, mediaType: 'tv' },
  'naruto': { tmdbId: 46260, mediaType: 'tv' },
  'spider-man-across-the-spider-verse': { tmdbId: 569094, mediaType: 'movie' },
  'spider-man-brand-new-day': { tmdbId: 969681, mediaType: 'movie' },
  'harry-potter-and-the-philosophers-stone': { tmdbId: 671, mediaType: 'movie' },
  'harry-potter-and-the-chamber-of-secrets': { tmdbId: 672, mediaType: 'movie' },
};

const JIKAN_BUILTIN_MAP: Record<string, number> = {
  'naruto': 20,
  'the-fragrant-flower-blooms-with-dignity': 59845,
};

const tmdbEnrichCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
const tmdbSearchCache = new Map<string, { expiresAt: number; results: unknown[] }>();
const omdbWorkCache = new Map<string, { expiresAt: number; data: Record<string, unknown> | null }>();
const jikanWorkCache = new Map<string, { expiresAt: number; data: Record<string, unknown> | null }>();
const tvmazeWorkCache = new Map<string, { expiresAt: number; data: Record<string, unknown> | null }>();
const kitsuWorkCache = new Map<string, { expiresAt: number; data: Record<string, unknown> | null }>();
const comicsEnrichCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

function readTmdbMappingsFromDisk(): Record<string, TmdbMappingEntry> {
  try {
    if (!fs.existsSync(TMDB_MAPPINGS_PATH)) return {};
    const raw = fs.readFileSync(TMDB_MAPPINGS_PATH, 'utf8').trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, TmdbMappingEntry>)
      : {};
  } catch {
    return {};
  }
}

function writeTmdbMappingsToDisk(mappings: Record<string, TmdbMappingEntry>): void {
  try {
    const dir = path.dirname(TMDB_MAPPINGS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${TMDB_MAPPINGS_PATH}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(mappings, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, TMDB_MAPPINGS_PATH);
  } catch (err) {
    console.warn('Could not persist tmdbMappings.json:', err);
  }
}

interface TmdbDiscoverCacheEntry {
  expiresAt: number;
  savedAt: number;
  payload: Record<string, unknown>;
}

const TMDB_DISCOVER_CACHE_TTL_MS = 15 * 60 * 1000;
const TMDB_DISCOVER_CACHE_MAX_ENTRIES = 160;
const tmdbDiscoverCache = new Map<string, TmdbDiscoverCacheEntry>();
let tmdbDiscoverCacheHydrated = false;

function hydrateTmdbDiscoverCacheFromDisk(): void {
  if (tmdbDiscoverCacheHydrated) return;
  tmdbDiscoverCacheHydrated = true;
  try {
    if (!fs.existsSync(TMDB_DISCOVER_CACHE_PATH)) return;
    const raw = fs.readFileSync(TMDB_DISCOVER_CACHE_PATH, 'utf8').trim();
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, TmdbDiscoverCacheEntry>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [k, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === 'object' &&
        entry.payload &&
        Array.isArray((entry.payload as { results?: unknown[] }).results)
      ) {
        tmdbDiscoverCache.set(k, entry);
      }
    }
  } catch {
    // non-fatal disk cache read failure
  }
}

function writeTmdbDiscoverCacheToDisk(): void {
  try {
    const dir = path.dirname(TMDB_DISCOVER_CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const entries = Array.from(tmdbDiscoverCache.entries())
      .sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0))
      .slice(0, TMDB_DISCOVER_CACHE_MAX_ENTRIES);
    const serialized = Object.fromEntries(entries);
    const tmp = `${TMDB_DISCOVER_CACHE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(serialized), 'utf8');
    fs.renameSync(tmp, TMDB_DISCOVER_CACHE_PATH);
  } catch {
    // non-fatal disk cache write failure
  }
}

function getTmdbApiKey(): string {
  return String(process.env.TMDB_API_KEY || '').trim();
}

function getOmdbApiKey(): string {
  return String(process.env.OMDB_API_KEY || '').trim();
}

function getComicVineApiKey(): string {
  return String(process.env.COMICVINE_API_KEY || '').trim();
}

// =========================================================================
// NexStream Embed Player Configuration (Renewable every 30 days)
// Change NEXSTREAM_API_KEY once a month in Settings -> Secrets (or .env).
// No other code changes are required when renewing the key.
// =========================================================================
const NEXSTREAM_EMBED_ORIGIN = 'https://api.codespecters.com';

function getNexstreamApiKey(): string {
  return String(process.env.NEXSTREAM_API_KEY || '').trim();
}

async function fetchOmdbWorkAndSeason(opts: {
  imdbId?: string;
  title?: string;
  mediaType: 'tv' | 'movie';
  seasonNumber?: number;
}): Promise<{
  imdbId?: string;
  imdbRating?: string;
  imdbVotes?: string;
  rottenTomatoes?: string;
  metascore?: string;
  rated?: string;
  awards?: string;
  director?: string;
  writer?: string;
  episodeImdbRatings: Record<number, { imdbRating?: string; imdbId?: string }>;
} | null> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) return null;

  const cleanImdb = (opts.imdbId || '').trim();
  const cleanTitle = cleanTitleForTmdbSearch(opts.title || '');
  if (!cleanImdb && !cleanTitle) return null;

  const cacheKey = `${cleanImdb || cleanTitle}:${opts.mediaType}:s${opts.seasonNumber || 1}`;
  const cached = omdbWorkCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as any;
  }

  try {
    const workUrl = new URL(OMDB_API_BASE);
    workUrl.searchParams.set('apikey', apiKey);
    if (cleanImdb) {
      workUrl.searchParams.set('i', cleanImdb);
    } else {
      workUrl.searchParams.set('t', cleanTitle);
      workUrl.searchParams.set('type', opts.mediaType === 'movie' ? 'movie' : 'series');
    }

    const workRes = await fetch(workUrl.toString(), { signal: AbortSignal.timeout(5000) });
    if (!workRes.ok) return null;
    const workJson = (await workRes.json()) as Record<string, unknown>;
    if (workJson.Response !== 'True') {
      omdbWorkCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: null });
      return null;
    }

    const ratingsArr = Array.isArray(workJson.Ratings)
      ? (workJson.Ratings as { Source?: string; Value?: string }[])
      : [];
    const rtEntry = ratingsArr.find((r) => String(r.Source || '').toLowerCase().includes('rotten'));
    const validField = (val: unknown): string | undefined => {
      const s = String(val || '').trim();
      return s && s !== 'N/A' ? s : undefined;
    };

    const episodeImdbRatings: Record<number, { imdbRating?: string; imdbId?: string }> = {};
    if (opts.mediaType === 'tv' && (cleanImdb || workJson.imdbID)) {
      const seasonUrl = new URL(OMDB_API_BASE);
      seasonUrl.searchParams.set('apikey', apiKey);
      seasonUrl.searchParams.set('i', String(cleanImdb || workJson.imdbID));
      seasonUrl.searchParams.set('Season', String(Math.max(1, opts.seasonNumber || 1)));
      try {
        const sRes = await fetch(seasonUrl.toString(), { signal: AbortSignal.timeout(4500) });
        if (sRes.ok) {
          const sJson = (await sRes.json()) as {
            Response?: string;
            Episodes?: { Episode?: string; imdbRating?: string; imdbID?: string }[];
          };
          if (sJson.Response === 'True' && Array.isArray(sJson.Episodes)) {
            for (const ep of sJson.Episodes) {
              const num = Number(ep.Episode || 0);
              if (num > 0) {
                episodeImdbRatings[num] = {
                  imdbRating: validField(ep.imdbRating),
                  imdbId: validField(ep.imdbID),
                };
              }
            }
          }
        }
      } catch {
        // non-fatal
      }
    }

    const result = {
      imdbId: validField(workJson.imdbID) || cleanImdb || undefined,
      imdbRating: validField(workJson.imdbRating),
      imdbVotes: validField(workJson.imdbVotes),
      rottenTomatoes: validField(rtEntry?.Value),
      metascore: validField(workJson.Metascore),
      rated: validField(workJson.Rated),
      awards: validField(workJson.Awards),
      director: validField(workJson.Director),
      writer: validField(workJson.Writer),
      episodeImdbRatings,
    };

    if (omdbWorkCache.size > 300) omdbWorkCache.clear();
    omdbWorkCache.set(cacheKey, {
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      data: result,
    });
    return result;
  } catch {
    return null;
  }
}

async function fetchJikanAnimeExtras(opts: {
  seriesId?: string;
  searchTitles: string[];
}): Promise<{
  malId: number;
  malUrl?: string;
  malScore?: number;
  malScoredBy?: number;
  malRank?: number;
  titleJapanese?: string;
  titleEnglish?: string;
  studios: string[];
  themes: string[];
  rating?: string;
  characters: Array<{
    malId: number;
    name: string;
    role: string;
    imageUrl: string;
    voiceActorName?: string;
    voiceActorImage?: string;
    voiceActorLanguage?: string;
  }>;
  episodesFallback: Record<number, { title?: string; aired?: string; score?: number }>;
} | null> {
  const mappedMalId = opts.seriesId ? JIKAN_BUILTIN_MAP[opts.seriesId] : undefined;
  const searchCandidate = opts.searchTitles.map((t) => cleanTitleForTmdbSearch(t)).find(Boolean) || '';
  const cacheKey = `${mappedMalId || searchCandidate.toLowerCase()}`;
  if (!cacheKey) return null;

  const cached = jikanWorkCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as any;
  }

  try {
    const queryById = `query ($idMal: Int) {
      Media(idMal: $idMal, type: ANIME) {
        id idMal siteUrl averageScore popularity
        title { romaji english native }
        rankings { rank type allTime }
        studios(isMain: true) { nodes { name } }
        tags { name }
        characters(perPage: 14, sort: ROLE) {
          edges {
            role
            node { id name { full } image { medium large } }
            voiceActors(language: JAPANESE, sort: RELEVANCE) {
              name { full }
              image { medium large }
            }
          }
        }
      }
    }`;

    const queryBySearch = `query ($search: String) {
      Media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
        id idMal siteUrl averageScore popularity
        title { romaji english native }
        rankings { rank type allTime }
        studios(isMain: true) { nodes { name } }
        tags { name }
        characters(perPage: 14, sort: ROLE) {
          edges {
            role
            node { id name { full } image { medium large } }
            voiceActors(language: JAPANESE, sort: RELEVANCE) {
              name { full }
              image { medium large }
            }
          }
        }
      }
    }`;

    const gqlRes = await fetch(ANILIST_API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(
        mappedMalId
          ? { query: queryById, variables: { idMal: mappedMalId } }
          : { query: queryBySearch, variables: { search: searchCandidate } }
      ),
      signal: AbortSignal.timeout(4500),
    });

    if (!gqlRes.ok) return null;
    const gqlJson = (await gqlRes.json()) as { data?: { Media?: Record<string, any> } };
    const media = gqlJson.data?.Media;
    if (!media) {
      jikanWorkCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: null });
      return null;
    }

    const malId = Number(media.idMal || media.id || 0);
    const ratedRank = Array.isArray(media.rankings)
      ? (media.rankings as any[]).find((r) => r.type === 'RATED' && r.allTime)
      : undefined;
    const rawEdges = Array.isArray(media.characters?.edges) ? (media.characters.edges as any[]) : [];

    const characters = rawEdges.slice(0, 14).map((edge) => {
      const node = edge.node || {};
      const va = Array.isArray(edge.voiceActors) ? edge.voiceActors[0] : null;
      return {
        malId: Number(node.id || 0),
        name: String(node.name?.full || ''),
        role: String(edge.role || ''),
        imageUrl: String(node.image?.medium || node.image?.large || ''),
        voiceActorName: va?.name?.full ? String(va.name.full) : undefined,
        voiceActorImage: va?.image?.medium || va?.image?.large
          ? String(va.image?.medium || va.image?.large)
          : undefined,
        voiceActorLanguage: va ? 'Japanese' : undefined,
      };
    });

    const result = {
      malId,
      malUrl: media.siteUrl ? String(media.siteUrl) : undefined,
      malScore: typeof media.averageScore === 'number' ? Number((media.averageScore / 10).toFixed(1)) : undefined,
      malScoredBy: typeof media.popularity === 'number' ? media.popularity : undefined,
      malRank: typeof ratedRank?.rank === 'number' ? ratedRank.rank : undefined,
      titleJapanese: media.title?.native ? String(media.title.native) : undefined,
      titleEnglish: media.title?.english || media.title?.romaji
        ? String(media.title.english || media.title.romaji)
        : undefined,
      studios: Array.isArray(media.studios?.nodes)
        ? (media.studios.nodes as { name?: string }[]).map((s) => String(s.name || '')).filter(Boolean)
        : [],
      themes: Array.isArray(media.tags)
        ? (media.tags as { name?: string }[]).slice(0, 4).map((t) => String(t.name || '')).filter(Boolean)
        : [],
      characters,
      episodesFallback: {},
    };

    if (jikanWorkCache.size > 200) jikanWorkCache.clear();
    jikanWorkCache.set(cacheKey, {
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      data: result,
    });
    return result;
  } catch {
    return null;
  }
}

async function fetchTvMazeShowAndSeason(opts: {
  imdbId?: string;
  title?: string;
  seasonNumber: number;
}): Promise<{
  networkName?: string;
  tvmazeRating?: number;
  episodes: Record<number, { name?: string; summary?: string; stillUrl?: string }>;
} | null> {
  const cleanImdb = (opts.imdbId || '').trim();
  const cleanTitle = cleanTitleForTmdbSearch(opts.title || '');
  const cacheKey = `${cleanImdb || cleanTitle.toLowerCase()}:s${opts.seasonNumber}`;
  if (!cleanImdb && !cleanTitle) return null;

  const cached = tvmazeWorkCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as any;
  }

  try {
    const showUrl = cleanImdb
      ? `${TVMAZE_API_BASE}/lookup/shows?imdb=${encodeURIComponent(cleanImdb)}`
      : `${TVMAZE_API_BASE}/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}`;

    const showRes = await fetch(showUrl, { signal: AbortSignal.timeout(3500) });
    if (!showRes.ok) {
      tvmazeWorkCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: null });
      return null;
    }

    const showJson = (await showRes.json()) as Record<string, any> | null;
    if (!showJson || !showJson.id) return null;

    const episodes: Record<number, { name?: string; summary?: string; stillUrl?: string }> = {};
    try {
      const epsRes = await fetch(`${TVMAZE_API_BASE}/shows/${showJson.id}/episodes`, {
        signal: AbortSignal.timeout(3500),
      });
      if (epsRes.ok) {
        const epsList = (await epsRes.json()) as Record<string, any>[];
        for (const ep of epsList) {
          if (Number(ep.season) === opts.seasonNumber && Number(ep.number) > 0) {
            const plainSummary = String(ep.summary || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            episodes[Number(ep.number)] = {
              name: ep.name ? String(ep.name) : undefined,
              summary: plainSummary || undefined,
              stillUrl: ep.image?.original || ep.image?.medium
                ? String(ep.image.original || ep.image.medium)
                : undefined,
            };
          }
        }
      }
    } catch {
      // non-fatal
    }

    const result = {
      networkName: showJson.network?.name || showJson.webChannel?.name
        ? String(showJson.network?.name || showJson.webChannel?.name)
        : undefined,
      tvmazeRating: typeof showJson.rating?.average === 'number'
        ? Number(showJson.rating.average.toFixed(1))
        : undefined,
      episodes,
    };

    if (tvmazeWorkCache.size > 250) tvmazeWorkCache.clear();
    tvmazeWorkCache.set(cacheKey, {
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      data: result,
    });
    return result;
  } catch {
    return null;
  }
}

async function fetchKitsuAnimeExtras(opts: {
  searchTitles: string[];
}): Promise<{
  kitsuId: string;
  kitsuScore?: string;
  kitsuRank?: number;
  kitsuPopularityRank?: number;
  episodesFallback: Record<number, { title?: string; synopsis?: string; stillUrl?: string }>;
} | null> {
  const searchCandidate = opts.searchTitles.map((t) => cleanTitleForTmdbSearch(t)).find(Boolean) || '';
  if (!searchCandidate) return null;

  const cacheKey = searchCandidate.toLowerCase();
  const cached = kitsuWorkCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as any;
  }

  try {
    const searchUrl = `${KITSU_API_BASE}/anime?filter%5Btext%5D=${encodeURIComponent(searchCandidate)}&page%5Blimit%5D=1`;
    const res = await fetch(searchUrl, {
      headers: { Accept: 'application/vnd.api+json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Record<string, any>[] };
    const first = json.data?.[0];
    if (!first || !first.id) {
      kitsuWorkCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: null });
      return null;
    }

    const attrs = first.attributes || {};
    const episodesFallback: Record<number, { title?: string; synopsis?: string; stillUrl?: string }> = {};
    try {
      const epsRes = await fetch(
        `${KITSU_API_BASE}/anime/${first.id}/episodes?page%5Blimit%5D=20&sort=number`,
        {
          headers: { Accept: 'application/vnd.api+json' },
          signal: AbortSignal.timeout(3500),
        }
      );
      if (epsRes.ok) {
        const epsJson = (await epsRes.json()) as { data?: Record<string, any>[] };
        for (const ep of epsJson.data || []) {
          const epAttrs = ep.attributes || {};
          const num = Number(epAttrs.number || 0);
          if (num > 0) {
            episodesFallback[num] = {
              title: epAttrs.canonicalTitle || epAttrs.titles?.en_us || epAttrs.titles?.en_jp || undefined,
              synopsis: epAttrs.synopsis ? String(epAttrs.synopsis).trim() : undefined,
              stillUrl: epAttrs.thumbnail?.original ? String(epAttrs.thumbnail.original) : undefined,
            };
          }
        }
      }
    } catch {
      // non-fatal
    }

    const avgRaw = attrs.averageRating ? Number(attrs.averageRating) : 0;
    const result = {
      kitsuId: String(first.id),
      kitsuScore: avgRaw > 0 ? `${avgRaw.toFixed(1)}%` : undefined,
      kitsuRank: typeof attrs.ratingRank === 'number' ? attrs.ratingRank : undefined,
      kitsuPopularityRank: typeof attrs.popularityRank === 'number' ? attrs.popularityRank : undefined,
      episodesFallback,
    };

    if (kitsuWorkCache.size > 200) kitsuWorkCache.clear();
    kitsuWorkCache.set(cacheKey, {
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      data: result,
    });
    return result;
  } catch {
    return null;
  }
}

function cleanTitleForTmdbSearch(raw: string): string {
  return String(raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(Arabic Dubbed Animation|Arabic Dubbed|The Complete.*|Seasons?\s*\d+.*|Full Movie|Official Movie|Motion Comic Series|Special Movies)\b/gi, ' ')
    .replace(/[-–—:]\s*(The Complete.*|Seasons?\s*\d+.*)$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TMDB_MAX_CONCURRENT_REQUESTS = 8;
let tmdbActiveRequests = 0;
const tmdbRequestQueue: Array<() => void> = [];

function acquireTmdbSlot(): Promise<void> {
  if (tmdbActiveRequests < TMDB_MAX_CONCURRENT_REQUESTS) {
    tmdbActiveRequests += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    tmdbRequestQueue.push(() => {
      tmdbActiveRequests += 1;
      resolve();
    });
  });
}

function releaseTmdbSlot(): void {
  tmdbActiveRequests = Math.max(0, tmdbActiveRequests - 1);
  const next = tmdbRequestQueue.shift();
  if (next) next();
}

function isTimeoutOrTransientFetchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: string }).name || '');
  const code = String((err as { code?: string; cause?: { code?: string } }).code || (err as { cause?: { code?: string } }).cause?.code || '');
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT'
  );
}

async function fetchTmdbJson<T = Record<string, unknown>>(
  endpoint: string,
  params: Record<string, string | number | undefined> = {}
): Promise<T | null> {
  const apiKey = getTmdbApiKey();
  if (!apiKey) return null;

  const url = new URL(`${TMDB_API_BASE}${endpoint}`);
  const isBearerToken = apiKey.length > 60 || apiKey.includes('.');
  if (!isBearerToken) {
    url.searchParams.set('api_key', apiKey);
  }
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (isBearerToken) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const timeouts = [6500, 9000];
  for (let attempt = 0; attempt < timeouts.length; attempt++) {
    await acquireTmdbSlot();
    try {
      const res = await fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(timeouts[attempt]),
      });
      if (!res.ok) {
        if (res.status >= 500 || res.status === 429) {
          if (attempt < timeouts.length - 1) {
            await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
            continue;
          }
        }
        return null;
      }
      return (await res.json()) as T;
    } catch (err) {
      if (attempt < timeouts.length - 1 && isTimeoutOrTransientFetchError(err)) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      return null;
    } finally {
      releaseTmdbSlot();
    }
  }
  return null;
}

function formatRuntimeDuration(minutes?: number | null): string {
  const mins = typeof minutes === 'number' && minutes > 0 ? Math.round(minutes) : 0;
  if (!mins) return '';
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:00`;
  }
  return `${mins.toString().padStart(2, '0')}:00`;
}

function tmdbImageUrl(filePath?: string | null, size: 'w185' | 'w500' | 'w780' | 'w1280' = 'w500'): string {
  if (!filePath || typeof filePath !== 'string') return '';
  return `${TMDB_IMAGE_BASE}/${size}${filePath.startsWith('/') ? filePath : `/${filePath}`}`;
}

interface SubtitleTrackRecord {
  id: string;
  lang: string;
  label: string;
  src: string;
  default?: boolean;
}

interface BackupDriveLinkRecord {
  id: string;
  url: string;
  accountLabel?: string;
}

interface EpisodeSourceRecord {
  videoUrl?: string;
  driveLink?: string;
  accountLabel?: string;
  backupDriveLinks?: BackupDriveLinkRecord[];
  subtitles?: SubtitleTrackRecord[];
  infoHash?: string;
  fileIndex?: number | null;
  updatedAt?: string;
}

function parseSourcesJson(raw: string): Record<string, EpisodeSourceRecord> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const parsed = JSON.parse(trimmed);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return parsed as Record<string, EpisodeSourceRecord>;
  }
  return {};
}

function ensureDataFilesExist(): void {
  const dir = path.dirname(DATA_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE_PATH)) {
    fs.writeFileSync(DATA_FILE_PATH, '{}\n', 'utf8');
  }
  if (!fs.existsSync(BACKUP_FILE_PATH)) {
    fs.writeFileSync(BACKUP_FILE_PATH, '{}\n', 'utf8');
  }
}

function readSourcesFromDisk(): Record<string, EpisodeSourceRecord> {
  try {
    ensureDataFilesExist();
    const mainData = parseSourcesJson(fs.readFileSync(DATA_FILE_PATH, 'utf8'));
    if (Object.keys(mainData).length > 0) {
      return mainData;
    }

    // Auto-recover from rolling backup if main file is unexpectedly empty
    const backupData = parseSourcesJson(fs.readFileSync(BACKUP_FILE_PATH, 'utf8'));
    if (Object.keys(backupData).length > 0) {
      fs.writeFileSync(DATA_FILE_PATH, `${JSON.stringify(backupData, null, 2)}\n`, 'utf8');
      return backupData;
    }
    return mainData;
  } catch (err) {
    console.error('Failed to read savedEpisodeSources.json:', err);
    try {
      return parseSourcesJson(fs.readFileSync(BACKUP_FILE_PATH, 'utf8'));
    } catch {
      return {};
    }
  }
}

function writeSourcesToDisk(sources: Record<string, EpisodeSourceRecord>): void {
  ensureDataFilesExist();

  // Save previous non-empty snapshot to rolling backup before overwriting
  try {
    const currentMain = parseSourcesJson(fs.readFileSync(DATA_FILE_PATH, 'utf8'));
    if (Object.keys(currentMain).length > 0) {
      const backupTemp = `${BACKUP_FILE_PATH}.tmp`;
      fs.writeFileSync(backupTemp, `${JSON.stringify(currentMain, null, 2)}\n`, 'utf8');
      fs.renameSync(backupTemp, BACKUP_FILE_PATH);
    }
  } catch {
    // Proceed cleanly even if reading previous main fails
  }

  const formatted = `${JSON.stringify(sources, null, 2)}\n`;
  const tempPath = `${DATA_FILE_PATH}.tmp`;
  fs.writeFileSync(tempPath, formatted, 'utf8');
  fs.renameSync(tempPath, DATA_FILE_PATH);

  // Also keep backup updated whenever we have saved links
  if (Object.keys(sources).length > 0) {
    const backupTemp = `${BACKUP_FILE_PATH}.tmp`;
    fs.writeFileSync(backupTemp, formatted, 'utf8');
    fs.renameSync(backupTemp, BACKUP_FILE_PATH);
  }
}

interface ServerCustomWorkRecord {
  workId: string;
  category: 'anime' | 'movie' | 'dubbed' | 'tv';
  title: string;
  originalTitle: string;
  coverImage: string;
  bannerImage: string;
  genres: string[];
  dubStudio: string;
  rating: number;
  seasonsCount: number;
  episodesCount: number;
  synopsis: string;
  updatedAt?: string;
}

const VALID_CUSTOM_WORK_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;

function sanitizeServerCustomWork(rawWorkId: string, raw: unknown): ServerCustomWorkRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const workId = String(obj.workId || rawWorkId || '').trim().slice(0, 100);
  if (!VALID_CUSTOM_WORK_ID_REGEX.test(workId)) return null;

  const rawCat = String(obj.category || 'anime');
  const category: ServerCustomWorkRecord['category'] =
    rawCat === 'movie' || rawCat === 'dubbed' || rawCat === 'tv' ? rawCat : 'anime';

  const title = String(obj.title || '').trim().slice(0, 200);
  const coverImage = String(obj.coverImage || '').trim().slice(0, 420000);
  const synopsis = String(obj.synopsis || '').trim().slice(0, 4000);
  if (!title) return null;

  return {
    workId,
    category,
    title,
    originalTitle: String(obj.originalTitle || '').trim().slice(0, 200),
    coverImage,
    bannerImage: String(obj.bannerImage || coverImage).trim().slice(0, 420000),
    genres: Array.isArray(obj.genres)
      ? obj.genres.map((g) => String(g).trim().slice(0, 40)).filter(Boolean).slice(0, 8)
      : [],
    dubStudio: String(obj.dubStudio || 'فريق الموقع').trim().slice(0, 120),
    rating:
      typeof obj.rating === 'number' && Number.isFinite(obj.rating)
        ? Math.min(10, Math.max(0, obj.rating))
        : 9.0,
    seasonsCount:
      category === 'movie'
        ? 1
        : Math.min(30, Math.max(1, Math.round(Number(obj.seasonsCount) || 1))),
    episodesCount:
      category === 'movie'
        ? 1
        : Math.min(300, Math.max(1, Math.round(Number(obj.episodesCount) || 1))),
    synopsis,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt.slice(0, 64) : undefined,
  };
}

function parseCustomWorksJson(raw: string): Record<string, ServerCustomWorkRecord> {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, ServerCustomWorkRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const sanitized = sanitizeServerCustomWork(key, value);
      if (sanitized) out[sanitized.workId] = sanitized;
      if (Object.keys(out).length >= 120) break;
    }
    return out;
  } catch {
    return {};
  }
}

function ensureCustomWorksFilesExist(): void {
  const dir = path.dirname(CUSTOM_WORKS_FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(CUSTOM_WORKS_FILE_PATH)) {
    fs.writeFileSync(CUSTOM_WORKS_FILE_PATH, '{}\n', 'utf8');
  }
  if (!fs.existsSync(CUSTOM_WORKS_BACKUP_PATH)) {
    fs.writeFileSync(CUSTOM_WORKS_BACKUP_PATH, '{}\n', 'utf8');
  }
}

function readCustomWorksFromDisk(): Record<string, ServerCustomWorkRecord> {
  try {
    ensureCustomWorksFilesExist();
    const mainData = parseCustomWorksJson(fs.readFileSync(CUSTOM_WORKS_FILE_PATH, 'utf8'));
    if (Object.keys(mainData).length > 0) return mainData;

    const backupData = parseCustomWorksJson(fs.readFileSync(CUSTOM_WORKS_BACKUP_PATH, 'utf8'));
    if (Object.keys(backupData).length > 0) {
      fs.writeFileSync(CUSTOM_WORKS_FILE_PATH, `${JSON.stringify(backupData, null, 2)}\n`, 'utf8');
      return backupData;
    }
    return mainData;
  } catch {
    try {
      return parseCustomWorksJson(fs.readFileSync(CUSTOM_WORKS_BACKUP_PATH, 'utf8'));
    } catch {
      return {};
    }
  }
}

function writeCustomWorksToDisk(works: Record<string, ServerCustomWorkRecord>): void {
  ensureCustomWorksFilesExist();
  try {
    const currentMain = parseCustomWorksJson(fs.readFileSync(CUSTOM_WORKS_FILE_PATH, 'utf8'));
    if (Object.keys(currentMain).length > 0) {
      const backupTemp = `${CUSTOM_WORKS_BACKUP_PATH}.tmp`;
      fs.writeFileSync(backupTemp, `${JSON.stringify(currentMain, null, 2)}\n`, 'utf8');
      fs.renameSync(backupTemp, CUSTOM_WORKS_BACKUP_PATH);
    }
  } catch {
    // ignore backup pre-save error
  }

  const formatted = `${JSON.stringify(works, null, 2)}\n`;
  const tempPath = `${CUSTOM_WORKS_FILE_PATH}.tmp`;
  fs.writeFileSync(tempPath, formatted, 'utf8');
  fs.renameSync(tempPath, CUSTOM_WORKS_FILE_PATH);

  if (Object.keys(works).length > 0) {
    const backupTemp = `${CUSTOM_WORKS_BACKUP_PATH}.tmp`;
    fs.writeFileSync(backupTemp, formatted, 'utf8');
    fs.renameSync(backupTemp, CUSTOM_WORKS_BACKUP_PATH);
  }
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(5000) }
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google SecureToken public certificates');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

const dynamicAdminVerifyCache = new Map<string, { isAdmin: boolean; expiresAt: number }>();

async function verifyDynamicAdminViaFirestore(idToken: string, email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === OWNER_ADMIN_EMAIL) return true;

  const cached = dynamicAdminVerifyCache.get(normalized);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.isAdmin;
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/config/admins`;
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) {
      dynamicAdminVerifyCache.set(normalized, {
        isAdmin: false,
        expiresAt: Date.now() + 10_000,
      });
      return false;
    }
    const body = (await resp.json()) as {
      fields?: {
        emails?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
      };
    };
    const vals = body?.fields?.emails?.arrayValue?.values || [];
    const allowed = vals.some(
      (v) => typeof v?.stringValue === 'string' && v.stringValue.trim().toLowerCase() === normalized
    );
    dynamicAdminVerifyCache.set(normalized, {
      isAdmin: allowed,
      expiresAt: Date.now() + (allowed ? 45_000 : 10_000),
    });
    return allowed;
  } catch {
    return false;
  }
}

async function verifyFirebaseAdminBearerToken(
  req: express.Request
): Promise<{ uid: string; email: string } | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    const header = JSON.parse(decodeBase64Url(encodedHeader).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(decodeBase64Url(encodedPayload).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const certs = await getGoogleSecureTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const isSigValid = verifier.verify(certPem, decodeBase64Url(encodedSig));
    if (!isSigValid) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) return null;

    const email = String(payload.email || '').trim().toLowerCase();
    if (payload.email_verified !== true || !email) return null;

    if (email === OWNER_ADMIN_EMAIL) {
      return { uid: payload.sub, email };
    }

    const isDynamicAdmin = await verifyDynamicAdminViaFirestore(token, email);
    if (!isDynamicAdmin) return null;

    return { uid: payload.sub, email };
  } catch {
    return null;
  }
}

function isSafeEpisodeSourceUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 1000);
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return '';
  }
  return '';
}

function sanitizeServerEpisodeSource(raw: unknown): EpisodeSourceRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const driveLink = isSafeEpisodeSourceUrl(obj.driveLink);
  const videoUrl = isSafeEpisodeSourceUrl(obj.videoUrl) || driveLink;
  const backupDriveLinks = Array.isArray(obj.backupDriveLinks)
    ? obj.backupDriveLinks
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 10)
        .map((item, idx) => ({
          id: String(item.id || `bkp-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `bkp-${idx + 1}`,
          url: isSafeEpisodeSourceUrl(item.url),
          accountLabel: String(item.accountLabel || '').trim().slice(0, 120),
        }))
        .filter((item) => Boolean(item.url))
    : [];
  const subtitles = Array.isArray(obj.subtitles)
    ? obj.subtitles
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 10)
        .map((item, idx) => ({
          id: String(item.id || `sub-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `sub-${idx + 1}`,
          lang: String(item.lang || 'ar').trim().slice(0, 16),
          label: String(item.label || '').trim().slice(0, 80),
          src: isSafeEpisodeSourceUrl(item.src),
          default: item.default === true,
        }))
        .filter((item) => Boolean(item.src))
    : [];
  const infoHashRaw = typeof obj.infoHash === 'string' ? obj.infoHash.trim().toLowerCase() : '';
  const infoHash = /^[a-f0-9]{40}$/.test(infoHashRaw) ? infoHashRaw : '';
  const fileIndexRaw = obj.fileIndex;
  const fileIndex =
    typeof fileIndexRaw === 'number' && Number.isInteger(fileIndexRaw) && fileIndexRaw >= 0 && fileIndexRaw <= 5000
      ? fileIndexRaw
      : null;

  return {
    driveLink,
    videoUrl,
    accountLabel: typeof obj.accountLabel === 'string' ? obj.accountLabel.trim().slice(0, 120) : '',
    backupDriveLinks,
    subtitles,
    infoHash,
    fileIndex,
    updatedAt: new Date().toISOString(),
  };
}

function createRateLimiter(maxRequests: number, windowMs: number): express.RequestHandler {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const key = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (buckets.size > 2000) buckets.clear();
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ ok: false, error: 'Too many requests, please retry shortly.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

const ADMIN_ROUTE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function isPrivateOrMetadataHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '169.254.169.254' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return true;
    }
  }
  return false;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const enforceStrictXfo =
    process.env.VERCEL === '1' || process.env.ENFORCE_X_FRAME_OPTIONS === 'true';

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: enforceStrictXfo
            ? ["'self'"]
            : ["'self'", 'https://aistudio.google.com', 'https://*.google.com', 'https://*.googleusercontent.com'],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'https://apis.google.com',
            'https://www.gstatic.com',
            'https://www.youtube.com',
            'https://s.ytimg.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://*.firebaseio.com',
            'https://*.firebaseapp.com',
            'https://accounts.google.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://firestore.googleapis.com',
            'https://api.themoviedb.org',
            'https://www.omdbapi.com',
            'https://graphql.anilist.co',
            'https://api.tvmaze.com',
            'https://kitsu.io',
            'https://api.mangadex.org',
            'https://api.codespecters.com',
          ],
          frameSrc: [
            "'self'",
            'https://www.youtube.com',
            'https://www.youtube-nocookie.com',
            'https://drive.google.com',
            'https://api.codespecters.com',
            'https://*.firebaseapp.com',
            'https://accounts.google.com',
          ],
        },
      },
      strictTransportSecurity: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xFrameOptions: enforceStrictXfo ? { action: 'sameorigin' } : false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    next();
  });

  app.use(express.json({ limit: '16mb' }));

  const adminMutationLimiter = createRateLimiter(60, 60 * 1000);
  const authCheckLimiter = createRateLimiter(40, 60 * 1000);

  // Server-side admin verification endpoint (supports owner + dynamic config/admins emails)
  app.get('/api/auth/admin-status', authCheckLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const admin = await verifyFirebaseAdminBearerToken(req);
    if (!admin) {
      res.status(200).json({ ok: true, isAdmin: false });
      return;
    }
    res.status(200).json({
      ok: true,
      isAdmin: true,
      uid: admin.uid,
      email: admin.email,
      isPrimaryOwner: admin.email === OWNER_ADMIN_EMAIL,
    });
  });

  // Get all saved episode sources
  app.get('/api/episode-sources', (_req, res) => {
    const sources = readSourcesFromDisk();
    res.json({ ok: true, sources });
  });

  // Get server-cached custom works & TV series catalog mirror (instant fallback for mobile & quota limits)
  app.get('/api/custom-works', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    const works = readCustomWorksFromDisk();
    res.json({ ok: true, works });
  });

  // Admin-only endpoint to mirror custom works to server disk for instant cross-device delivery
  app.post('/api/custom-works/sync', async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const incomingRaw = req.body?.works;
      const allowEmpty = req.body?.allowEmpty === true;
      if (!incomingRaw || typeof incomingRaw !== 'object' || Array.isArray(incomingRaw)) {
        res.status(400).json({ ok: false, error: 'Invalid works payload' });
        return;
      }

      const sanitized: Record<string, ServerCustomWorkRecord> = {};
      for (const [key, val] of Object.entries(incomingRaw as Record<string, unknown>)) {
        const rec = sanitizeServerCustomWork(key, val);
        if (rec) sanitized[rec.workId] = rec;
        if (Object.keys(sanitized).length >= 120) break;
      }

      const existing = readCustomWorksFromDisk();
      if (Object.keys(sanitized).length === 0 && Object.keys(existing).length > 0 && !allowEmpty) {
        res.json({ ok: true, works: existing, preserved: true });
        return;
      }

      writeCustomWorksToDisk(sanitized);
      res.json({ ok: true, works: sanitized });
    } catch (err) {
      console.error('Failed to mirror custom works to disk:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist custom works mirror' });
    }
  });

  interface ServerSiteSettings {
    wallpaperBrightness: number;
    wallpaperUrl: string;
    wallpaperClarityBoost: boolean;
    updatedAt: string | null;
    authWallpaperMode: 'preset' | 'url' | 'upload';
    authWallpaperPresetId: 'obsidian' | 'graphite-mist' | 'cinema-charcoal' | 'anime-sky' | 'deep-midnight';
    authWallpaperUrl: string;
    authWallpaperClarityBoost: boolean;
    splashBgType: 'image' | 'video' | 'poster-wall';
    splashVideoUrl: string;
    authWallpaperUpdatedAt: string | null;
  }

  interface ServerWallpaperAssetMeta {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    updatedAt: string;
  }

  const AUTH_PRESET_IDS = new Set([
    'obsidian',
    'graphite-mist',
    'cinema-charcoal',
    'anime-sky',
    'deep-midnight',
  ]);

  const sanitizeServerAuthPresetId = (val: unknown): ServerSiteSettings['authWallpaperPresetId'] => {
    if (typeof val === 'string' && AUTH_PRESET_IDS.has(val)) {
      return val as ServerSiteSettings['authWallpaperPresetId'];
    }
    return 'obsidian';
  };

  const sanitizeServerAuthMode = (val: unknown): ServerSiteSettings['authWallpaperMode'] => {
    if (val === 'url' || val === 'upload' || val === 'preset') return val;
    return 'preset';
  };

  const sanitizeServerSplashBgType = (val: unknown): ServerSiteSettings['splashBgType'] => {
    if (val === 'video' || val === 'poster-wall') return val;
    return 'image';
  };

  const clampServerBrightness = (val: unknown): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 100;
    return Math.min(100, Math.max(20, Math.round(n)));
  };

  const sanitizeServerWallpaperUrl = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 4096) return '';
    if (trimmed.startsWith('/api/site-settings/wallpaper-asset')) return trimmed;
    if (trimmed.startsWith('/api/site-settings/auth-wallpaper-asset')) return trimmed;
    if (trimmed.startsWith('/')) return trimmed;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
    } catch {
      return '';
    }
    return '';
  };

  const DEFAULT_SERVER_SITE_SETTINGS: ServerSiteSettings = {
    wallpaperBrightness: 100,
    wallpaperUrl: '',
    wallpaperClarityBoost: false,
    updatedAt: null,
    authWallpaperMode: 'preset',
    authWallpaperPresetId: 'obsidian',
    authWallpaperUrl: '',
    authWallpaperClarityBoost: false,
    splashBgType: 'image',
    splashVideoUrl: '',
    authWallpaperUpdatedAt: null,
  };

  const readSiteSettingsFromDisk = (): ServerSiteSettings => {
    const parseFile = (filePath: string): ServerSiteSettings | null => {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed?.wallpaperBrightness !== 'number') return null;
      const authUrl = sanitizeServerWallpaperUrl(parsed.authWallpaperUrl).slice(0, 1000);
      const rawAuthMode = sanitizeServerAuthMode(parsed.authWallpaperMode);
      const authMode: ServerSiteSettings['authWallpaperMode'] =
        (rawAuthMode === 'url' || rawAuthMode === 'upload') && authUrl ? rawAuthMode : 'preset';
      const splashVideoUrl = sanitizeServerWallpaperUrl(parsed.splashVideoUrl).slice(0, 1000);
      return {
        wallpaperBrightness: clampServerBrightness(parsed.wallpaperBrightness),
        wallpaperUrl: sanitizeServerWallpaperUrl(parsed.wallpaperUrl),
        wallpaperClarityBoost: parsed.wallpaperClarityBoost === true,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
        authWallpaperMode: authMode,
        authWallpaperPresetId: sanitizeServerAuthPresetId(parsed.authWallpaperPresetId),
        authWallpaperUrl: authMode === 'preset' ? '' : authUrl,
        authWallpaperClarityBoost: parsed.authWallpaperClarityBoost === true,
        splashBgType: sanitizeServerSplashBgType(parsed.splashBgType),
        splashVideoUrl,
        authWallpaperUpdatedAt:
          typeof parsed.authWallpaperUpdatedAt === 'string' ? parsed.authWallpaperUpdatedAt : null,
      };
    };
    try {
      return (
        parseFile(SITE_SETTINGS_FILE_PATH) ||
        parseFile(SITE_SETTINGS_BACKUP_PATH) ||
        { ...DEFAULT_SERVER_SITE_SETTINGS }
      );
    } catch {
      try {
        return parseFile(SITE_SETTINGS_BACKUP_PATH) || { ...DEFAULT_SERVER_SITE_SETTINGS };
      } catch {
        return { ...DEFAULT_SERVER_SITE_SETTINGS };
      }
    }
  };

  const writeSiteSettingsToDisk = (settings: ServerSiteSettings): void => {
    const dir = path.dirname(SITE_SETTINGS_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const formatted = `${JSON.stringify(settings, null, 2)}\n`;
    const tmpMain = `${SITE_SETTINGS_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpMain, formatted, 'utf8');
    fs.renameSync(tmpMain, SITE_SETTINGS_FILE_PATH);
    const tmpBak = `${SITE_SETTINGS_BACKUP_PATH}.tmp`;
    fs.writeFileSync(tmpBak, formatted, 'utf8');
    fs.renameSync(tmpBak, SITE_SETTINGS_BACKUP_PATH);
  };

  const MIME_TO_EXT: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'image/gif': 'gif',
  };

  const removeStoredWallpaperAsset = (): void => {
    try {
      if (fs.existsSync(ADMIN_WALLPAPER_META_FILE)) {
        const meta = JSON.parse(fs.readFileSync(ADMIN_WALLPAPER_META_FILE, 'utf8')) as Partial<ServerWallpaperAssetMeta>;
        if (meta?.fileName && !meta.fileName.includes('/') && !meta.fileName.includes('\\')) {
          const oldPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, meta.fileName);
          if (
            oldPath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) &&
            fs.existsSync(oldPath)
          ) {
            fs.unlinkSync(oldPath);
          }
        }
        fs.unlinkSync(ADMIN_WALLPAPER_META_FILE);
      }
    } catch {
      // Ignore asset cleanup errors
    }
  };

  // Serve Admin uploaded wallpaper file verbatim at full original quality & MIME type
  app.get('/api/site-settings/wallpaper-asset', (_req, res) => {
    try {
      if (!fs.existsSync(ADMIN_WALLPAPER_META_FILE)) {
        res.status(404).end();
        return;
      }
      const meta = JSON.parse(fs.readFileSync(ADMIN_WALLPAPER_META_FILE, 'utf8')) as ServerWallpaperAssetMeta;
      if (!meta?.fileName || meta.fileName.includes('/') || meta.fileName.includes('\\')) {
        res.status(404).end();
        return;
      }
      const filePath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, meta.fileName);
      if (
        !filePath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) ||
        !fs.existsSync(filePath)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', meta.mimeType || 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(filePath);
    } catch {
      res.status(404).end();
    }
  });

  // Global appearance settings read endpoint (reduces Firestore reads across desktop/mobile)
  app.get('/api/site-settings', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    const settings = readSiteSettingsFromDisk();
    res.json({ ok: true, ...settings });
  });

  // Admin-only endpoint to persist global wallpaper brightness for all visitors
  app.post('/api/site-settings/brightness', async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }
      const existing = readSiteSettingsFromDisk();
      const nextBrightness = clampServerBrightness(req.body?.wallpaperBrightness);
      const nextSettings: ServerSiteSettings = {
        ...existing,
        wallpaperBrightness: nextBrightness,
        updatedAt: new Date().toISOString(),
      };
      writeSiteSettingsToDisk(nextSettings);
      res.json({ ok: true, ...nextSettings });
    } catch (err) {
      console.error('Failed to persist site brightness setting:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist wallpaper brightness' });
    }
  });

  // Admin-only endpoint to persist global high-res wallpaper (lossless file or direct URL) & clarity boost
  app.post('/api/site-settings/wallpaper', async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }
      const existing = readSiteSettingsFromDisk();
      const mode = String(req.body?.mode || '').trim();
      const clarityBoost =
        typeof req.body?.clarityBoost === 'boolean'
          ? req.body.clarityBoost
          : existing.wallpaperClarityBoost;

      let nextWallpaperUrl = existing.wallpaperUrl;
      const nowIso = new Date().toISOString();

      if (mode === 'reset') {
        removeStoredWallpaperAsset();
        nextWallpaperUrl = '';
      } else if (mode === 'url') {
        const cleanUrl = sanitizeServerWallpaperUrl(req.body?.wallpaperUrl);
        if (!cleanUrl) {
          res.status(400).json({ ok: false, error: 'Invalid wallpaper image URL' });
          return;
        }
        if (!cleanUrl.startsWith('/api/site-settings/wallpaper-asset')) {
          removeStoredWallpaperAsset();
        }
        nextWallpaperUrl = cleanUrl;
      } else if (mode === 'upload') {
        const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
        const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|avif|gif));base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          res.status(400).json({ ok: false, error: 'Invalid lossless image data payload' });
          return;
        }
        const mimeType = match[1].toLowerCase();
        const ext = MIME_TO_EXT[mimeType] || 'png';
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
          res.status(400).json({ ok: false, error: 'Wallpaper file exceeds 12MB server upload limit' });
          return;
        }
        removeStoredWallpaperAsset();
        const fileName = `admin-wallpaper.${ext}`;
        const assetPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, fileName);
        const tmpAsset = `${assetPath}.tmp`;
        fs.writeFileSync(tmpAsset, buffer);
        fs.renameSync(tmpAsset, assetPath);

        const meta: ServerWallpaperAssetMeta = {
          fileName,
          mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
          sizeBytes: buffer.length,
          updatedAt: nowIso,
        };
        const tmpMeta = `${ADMIN_WALLPAPER_META_FILE}.tmp`;
        fs.writeFileSync(tmpMeta, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
        fs.renameSync(tmpMeta, ADMIN_WALLPAPER_META_FILE);

        nextWallpaperUrl = `/api/site-settings/wallpaper-asset?v=${Date.now()}`;
      } else if (mode !== 'clarity-only') {
        res.status(400).json({ ok: false, error: 'Unsupported wallpaper update mode' });
        return;
      }

      const nextSettings: ServerSiteSettings = {
        ...existing,
        wallpaperBrightness: existing.wallpaperBrightness,
        wallpaperUrl: nextWallpaperUrl,
        wallpaperClarityBoost: clarityBoost,
        updatedAt: nowIso,
      };
      writeSiteSettingsToDisk(nextSettings);
      res.json({ ok: true, ...nextSettings });
    } catch (err) {
      console.error('Failed to persist global wallpaper:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist global wallpaper' });
    }
  });

  const removeStoredAuthWallpaperAsset = (): void => {
    try {
      if (fs.existsSync(ADMIN_AUTH_WALLPAPER_META_FILE)) {
        const meta = JSON.parse(fs.readFileSync(ADMIN_AUTH_WALLPAPER_META_FILE, 'utf8')) as Partial<ServerWallpaperAssetMeta>;
        if (meta?.fileName && !meta.fileName.includes('/') && !meta.fileName.includes('\\')) {
          const oldPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, meta.fileName);
          if (
            oldPath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) &&
            fs.existsSync(oldPath)
          ) {
            fs.unlinkSync(oldPath);
          }
        }
        fs.unlinkSync(ADMIN_AUTH_WALLPAPER_META_FILE);
      }
    } catch {
      // Ignore asset cleanup errors
    }
  };

  // Serve Admin uploaded Auth/Login wallpaper asset verbatim
  app.get('/api/site-settings/auth-wallpaper-asset', (_req, res) => {
    try {
      if (!fs.existsSync(ADMIN_AUTH_WALLPAPER_META_FILE)) {
        res.status(404).end();
        return;
      }
      const meta = JSON.parse(fs.readFileSync(ADMIN_AUTH_WALLPAPER_META_FILE, 'utf8')) as ServerWallpaperAssetMeta;
      if (!meta?.fileName || meta.fileName.includes('/') || meta.fileName.includes('\\')) {
        res.status(404).end();
        return;
      }
      const filePath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, meta.fileName);
      if (
        !filePath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) ||
        !fs.existsSync(filePath)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', meta.mimeType || 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(filePath);
    } catch {
      res.status(404).end();
    }
  });

  // Public read endpoint for Auth/Login screen wallpaper (completely separate from inside App Wallpaper)
  app.get('/api/site-settings/auth-wallpaper', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const settings = readSiteSettingsFromDisk();
    res.json({
      ok: true,
      mode: settings.authWallpaperMode,
      presetId: settings.authWallpaperPresetId,
      wallpaperUrl: settings.authWallpaperUrl,
      clarityBoost: settings.authWallpaperClarityBoost,
      splashBgType: settings.splashBgType,
      splashVideoUrl: settings.splashVideoUrl,
      updatedAt: settings.authWallpaperUpdatedAt,
    });
  });

  // Admin-only endpoint to persist Auth/Login screen wallpaper independently
  app.post('/api/site-settings/auth-wallpaper', async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }
      const existing = readSiteSettingsFromDisk();
      const mode = String(req.body?.mode || '').trim();
      const clarityBoost =
        typeof req.body?.clarityBoost === 'boolean'
          ? req.body.clarityBoost
          : existing.authWallpaperClarityBoost;
      const presetId = sanitizeServerAuthPresetId(req.body?.presetId ?? existing.authWallpaperPresetId);
      const nowIso = new Date().toISOString();

      let nextAuthMode: ServerSiteSettings['authWallpaperMode'] = existing.authWallpaperMode;
      let nextAuthPresetId: ServerSiteSettings['authWallpaperPresetId'] = presetId;
      let nextAuthUrl = existing.authWallpaperUrl;
      let nextSplashBgType: ServerSiteSettings['splashBgType'] =
        req.body?.splashBgType !== undefined
          ? sanitizeServerSplashBgType(req.body.splashBgType)
          : existing.splashBgType;
      let nextSplashVideoUrl: string = existing.splashVideoUrl;

      if (typeof req.body?.splashVideoUrl === 'string') {
        const rawVideoUrl = req.body.splashVideoUrl.trim();
        if (!rawVideoUrl) {
          nextSplashVideoUrl = '';
        } else {
          const cleanVideoUrl = sanitizeServerWallpaperUrl(rawVideoUrl).slice(0, 1000);
          if (!cleanVideoUrl) {
            res.status(400).json({ ok: false, error: 'Invalid splash video URL' });
            return;
          }
          nextSplashVideoUrl = cleanVideoUrl;
        }
      }

      if (mode === 'reset') {
        removeStoredAuthWallpaperAsset();
        nextAuthMode = 'preset';
        nextAuthPresetId = 'obsidian';
        nextAuthUrl = '';
        nextSplashBgType = 'image';
        nextSplashVideoUrl = '';
      } else if (mode === 'preset') {
        removeStoredAuthWallpaperAsset();
        nextAuthMode = 'preset';
        nextAuthUrl = '';
      } else if (mode === 'url') {
        const cleanUrl = sanitizeServerWallpaperUrl(req.body?.wallpaperUrl).slice(0, 1000);
        if (!cleanUrl) {
          res.status(400).json({ ok: false, error: 'Invalid auth wallpaper image URL' });
          return;
        }
        if (!cleanUrl.startsWith('/api/site-settings/auth-wallpaper-asset')) {
          removeStoredAuthWallpaperAsset();
        }
        nextAuthMode = 'url';
        nextAuthUrl = cleanUrl;
      } else if (mode === 'upload') {
        const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
        const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|avif|gif));base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          res.status(400).json({ ok: false, error: 'Invalid image data payload' });
          return;
        }
        const mimeType = match[1].toLowerCase();
        const ext = MIME_TO_EXT[mimeType] || 'png';
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
          res.status(400).json({ ok: false, error: 'Auth wallpaper exceeds 12MB server limit' });
          return;
        }
        removeStoredAuthWallpaperAsset();
        const fileName = `admin-auth-wallpaper.${ext}`;
        const assetPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, fileName);
        const tmpAsset = `${assetPath}.tmp`;
        fs.writeFileSync(tmpAsset, buffer);
        fs.renameSync(tmpAsset, assetPath);

        const meta: ServerWallpaperAssetMeta = {
          fileName,
          mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
          sizeBytes: buffer.length,
          updatedAt: nowIso,
        };
        const tmpMeta = `${ADMIN_AUTH_WALLPAPER_META_FILE}.tmp`;
        fs.writeFileSync(tmpMeta, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
        fs.renameSync(tmpMeta, ADMIN_AUTH_WALLPAPER_META_FILE);

        nextAuthMode = 'upload';
        nextAuthUrl = `/api/site-settings/auth-wallpaper-asset?v=${Date.now()}`;
      } else if (mode === 'splash-media') {
        if (typeof req.body?.wallpaperUrl === 'string') {
          const rawImageUrl = req.body.wallpaperUrl.trim();
          if (!rawImageUrl) {
            if (existing.authWallpaperMode === 'url') {
              nextAuthMode = 'preset';
              nextAuthUrl = '';
            }
          } else {
            const cleanImgUrl = sanitizeServerWallpaperUrl(rawImageUrl).slice(0, 1000);
            if (!cleanImgUrl) {
              res.status(400).json({ ok: false, error: 'Invalid auth wallpaper image URL' });
              return;
            }
            if (!cleanImgUrl.startsWith('/api/site-settings/auth-wallpaper-asset')) {
              removeStoredAuthWallpaperAsset();
            }
            nextAuthMode = 'url';
            nextAuthUrl = cleanImgUrl;
          }
        }
      } else {
        res.status(400).json({ ok: false, error: 'Unsupported auth wallpaper update mode' });
        return;
      }

      const nextSettings: ServerSiteSettings = {
        ...existing,
        authWallpaperMode: nextAuthMode,
        authWallpaperPresetId: nextAuthPresetId,
        authWallpaperUrl: nextAuthUrl,
        authWallpaperClarityBoost: clarityBoost,
        splashBgType: nextSplashBgType,
        splashVideoUrl: nextSplashVideoUrl,
        authWallpaperUpdatedAt: nowIso,
      };
      writeSiteSettingsToDisk(nextSettings);
      res.json({
        ok: true,
        mode: nextAuthMode,
        presetId: nextAuthPresetId,
        wallpaperUrl: nextAuthUrl,
        clarityBoost,
        splashBgType: nextSplashBgType,
        splashVideoUrl: nextSplashVideoUrl,
        updatedAt: nowIso,
      });
    } catch (err) {
      console.error('Failed to persist auth wallpaper:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist auth wallpaper' });
    }
  });

  // Shared Global Wallpapers state (unified main site, per-provider slots, watch default & per-work watch wallpapers)
  interface ServerGlobalWallpapersState {
    unifiedMode: 'preset' | 'url' | 'upload';
    unifiedPresetId: 'default' | 'anime-sky' | 'deep-navy' | 'aurora-azure' | 'twilight-blue';
    unifiedUrl: string;
    unifiedClarityBoost: boolean;
    providerWallpapers: Record<string, string>;
    watchDefaultMode: 'default' | 'preset' | 'url' | 'upload';
    watchDefaultPresetId: 'apple-glass-default' | 'obsidian-cinema' | 'charcoal-velvet' | 'anime-sky';
    watchDefaultUrl: string;
    watchDefaultDimLevel: number;
    watchWorkWallpapers: Record<string, string>;
    updatedAt: string | null;
  }

  const UNIFIED_PRESET_IDS = new Set([
    'default',
    'anime-sky',
    'deep-navy',
    'aurora-azure',
    'twilight-blue',
  ]);
  const WATCH_PRESET_IDS = new Set([
    'apple-glass-default',
    'obsidian-cinema',
    'charcoal-velvet',
    'anime-sky',
  ]);

  const DEFAULT_GLOBAL_WALLPAPERS: ServerGlobalWallpapersState = {
    unifiedMode: 'preset',
    unifiedPresetId: 'default',
    unifiedUrl: '',
    unifiedClarityBoost: false,
    providerWallpapers: {},
    watchDefaultMode: 'default',
    watchDefaultPresetId: 'apple-glass-default',
    watchDefaultUrl: '',
    watchDefaultDimLevel: 40,
    watchWorkWallpapers: {},
    updatedAt: null,
  };

  const sanitizeGlobalUrlMap = (raw: unknown, maxEntries: number): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      const cleanKey = key.trim();
      if (!ADMIN_ROUTE_ID_REGEX.test(cleanKey)) continue;
      const cleanUrl = sanitizeServerWallpaperUrl(val).slice(0, 1000);
      if (!cleanUrl) continue;
      out[cleanKey] = cleanUrl;
      if (Object.keys(out).length >= maxEntries) break;
    }
    return out;
  };

  const sanitizeGlobalWallpapersState = (raw: unknown): ServerGlobalWallpapersState => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ...DEFAULT_GLOBAL_WALLPAPERS };
    }
    const obj = raw as Record<string, unknown>;
    const unifiedUrl = sanitizeServerWallpaperUrl(obj.unifiedUrl).slice(0, 1000);
    const rawUnifiedMode =
      obj.unifiedMode === 'url' || obj.unifiedMode === 'upload' || obj.unifiedMode === 'preset'
        ? obj.unifiedMode
        : 'preset';
    const unifiedMode: ServerGlobalWallpapersState['unifiedMode'] =
      (rawUnifiedMode === 'url' || rawUnifiedMode === 'upload') && unifiedUrl
        ? rawUnifiedMode
        : 'preset';
    const unifiedPresetId = (
      typeof obj.unifiedPresetId === 'string' && UNIFIED_PRESET_IDS.has(obj.unifiedPresetId)
        ? obj.unifiedPresetId
        : 'default'
    ) as ServerGlobalWallpapersState['unifiedPresetId'];

    const watchDefaultUrl = sanitizeServerWallpaperUrl(obj.watchDefaultUrl).slice(0, 1000);
    const rawWatchMode =
      obj.watchDefaultMode === 'preset' ||
      obj.watchDefaultMode === 'url' ||
      obj.watchDefaultMode === 'upload' ||
      obj.watchDefaultMode === 'default'
        ? obj.watchDefaultMode
        : 'default';
    const watchDefaultMode: ServerGlobalWallpapersState['watchDefaultMode'] =
      (rawWatchMode === 'url' || rawWatchMode === 'upload') && !watchDefaultUrl
        ? 'default'
        : rawWatchMode;
    const watchDefaultPresetId = (
      typeof obj.watchDefaultPresetId === 'string' && WATCH_PRESET_IDS.has(obj.watchDefaultPresetId)
        ? obj.watchDefaultPresetId
        : 'apple-glass-default'
    ) as ServerGlobalWallpapersState['watchDefaultPresetId'];
    const dimNum = Number(obj.watchDefaultDimLevel);
    const watchDefaultDimLevel = Number.isFinite(dimNum)
      ? Math.min(85, Math.max(0, Math.round(dimNum)))
      : 40;

    return {
      unifiedMode,
      unifiedPresetId,
      unifiedUrl: unifiedMode === 'preset' ? '' : unifiedUrl,
      unifiedClarityBoost: obj.unifiedClarityBoost === true,
      providerWallpapers: sanitizeGlobalUrlMap(obj.providerWallpapers, 30),
      watchDefaultMode,
      watchDefaultPresetId,
      watchDefaultUrl:
        watchDefaultMode === 'url' || watchDefaultMode === 'upload' ? watchDefaultUrl : '',
      watchDefaultDimLevel,
      watchWorkWallpapers: sanitizeGlobalUrlMap(obj.watchWorkWallpapers, 150),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
    };
  };

  const readGlobalWallpapersFromDisk = (): ServerGlobalWallpapersState => {
    const readFile = (p: string): ServerGlobalWallpapersState | null => {
      if (!fs.existsSync(p)) return null;
      const raw = fs.readFileSync(p, 'utf8').trim();
      if (!raw) return null;
      return sanitizeGlobalWallpapersState(JSON.parse(raw));
    };
    try {
      return (
        readFile(GLOBAL_WALLPAPERS_FILE_PATH) ||
        readFile(GLOBAL_WALLPAPERS_BACKUP_PATH) ||
        { ...DEFAULT_GLOBAL_WALLPAPERS }
      );
    } catch {
      try {
        return readFile(GLOBAL_WALLPAPERS_BACKUP_PATH) || { ...DEFAULT_GLOBAL_WALLPAPERS };
      } catch {
        return { ...DEFAULT_GLOBAL_WALLPAPERS };
      }
    }
  };

  const writeGlobalWallpapersToDisk = (state: ServerGlobalWallpapersState): void => {
    const dir = path.dirname(GLOBAL_WALLPAPERS_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const formatted = `${JSON.stringify(state, null, 2)}\n`;
    const tmpMain = `${GLOBAL_WALLPAPERS_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpMain, formatted, 'utf8');
    fs.renameSync(tmpMain, GLOBAL_WALLPAPERS_FILE_PATH);
    const tmpBak = `${GLOBAL_WALLPAPERS_BACKUP_PATH}.tmp`;
    fs.writeFileSync(tmpBak, formatted, 'utf8');
    fs.renameSync(tmpBak, GLOBAL_WALLPAPERS_BACKUP_PATH);
  };

  const CUSTOM_SLOT_KEY_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;

  const readCustomAssetIndex = (): Record<string, ServerWallpaperAssetMeta> => {
    try {
      if (!fs.existsSync(GLOBAL_WALLPAPERS_ASSETS_META_FILE)) return {};
      const parsed = JSON.parse(fs.readFileSync(GLOBAL_WALLPAPERS_ASSETS_META_FILE, 'utf8'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, ServerWallpaperAssetMeta>)
        : {};
    } catch {
      return {};
    }
  };

  const writeCustomAssetIndex = (index: Record<string, ServerWallpaperAssetMeta>): void => {
    const dir = path.dirname(GLOBAL_WALLPAPERS_ASSETS_META_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${GLOBAL_WALLPAPERS_ASSETS_META_FILE}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, GLOBAL_WALLPAPERS_ASSETS_META_FILE);
  };

  const saveCustomSlotImageAsset = (slotKey: string, dataUrl: string): string => {
    if (!CUSTOM_SLOT_KEY_REGEX.test(slotKey)) {
      throw new Error('Invalid slot key');
    }
    const match = dataUrl.trim().match(/^data:(image\/(?:png|jpeg|jpg|webp|avif|gif));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      throw new Error('Invalid lossless image data payload');
    }
    const mimeType = match[1].toLowerCase();
    const ext = MIME_TO_EXT[mimeType] || 'png';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
      throw new Error('Image exceeds 12MB server limit');
    }

    const index = readCustomAssetIndex();
    const prev = index[slotKey];
    if (prev?.fileName && !prev.fileName.includes('/') && !prev.fileName.includes('\\')) {
      const oldPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, prev.fileName);
      if (oldPath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }

    const fileName = `gw-${slotKey}.${ext}`;
    const assetPath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, fileName);
    if (!assetPath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep)) {
      throw new Error('Unsafe asset path');
    }
    const tmpAsset = `${assetPath}.tmp`;
    fs.writeFileSync(tmpAsset, buffer);
    fs.renameSync(tmpAsset, assetPath);

    index[slotKey] = {
      fileName,
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      sizeBytes: buffer.length,
      updatedAt: new Date().toISOString(),
    };
    writeCustomAssetIndex(index);
    return `/api/site-settings/custom-asset/${slotKey}?v=${Date.now()}`;
  };

  app.get('/api/site-settings/custom-asset/:slotKey', (req, res) => {
    try {
      const slotKey = String(req.params.slotKey || '').trim();
      if (!CUSTOM_SLOT_KEY_REGEX.test(slotKey)) {
        res.status(404).end();
        return;
      }
      const index = readCustomAssetIndex();
      const meta = index[slotKey];
      if (!meta?.fileName || meta.fileName.includes('/') || meta.fileName.includes('\\')) {
        res.status(404).end();
        return;
      }
      const filePath = path.resolve(ADMIN_WALLPAPER_ASSET_DIR, meta.fileName);
      if (
        !filePath.startsWith(ADMIN_WALLPAPER_ASSET_DIR + path.sep) ||
        !fs.existsSync(filePath)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', meta.mimeType || 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(filePath);
    } catch {
      res.status(404).end();
    }
  });

  app.get('/api/site-settings/global-wallpapers', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const state = readGlobalWallpapersFromDisk();
    res.json({ ok: true, ...state });
  });

  app.post('/api/site-settings/global-wallpapers', adminMutationLimiter, async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const existing = readGlobalWallpapersFromDisk();
      const action = String(req.body?.action || '').trim();
      const nowIso = new Date().toISOString();
      let nextState: ServerGlobalWallpapersState = { ...existing, updatedAt: nowIso };

      if (action === 'set-unified') {
        const mode = String(req.body?.mode || '').trim();
        const clarityBoost =
          typeof req.body?.clarityBoost === 'boolean'
            ? req.body.clarityBoost
            : existing.unifiedClarityBoost;
        const presetId = (
          typeof req.body?.presetId === 'string' && UNIFIED_PRESET_IDS.has(req.body.presetId)
            ? req.body.presetId
            : existing.unifiedPresetId
        ) as ServerGlobalWallpapersState['unifiedPresetId'];

        if (mode === 'reset') {
          nextState = {
            ...nextState,
            unifiedMode: 'preset',
            unifiedPresetId: 'default',
            unifiedUrl: '',
            unifiedClarityBoost: false,
          };
        } else if (mode === 'preset') {
          nextState = {
            ...nextState,
            unifiedMode: 'preset',
            unifiedPresetId: presetId,
            unifiedUrl: '',
            unifiedClarityBoost: clarityBoost,
          };
        } else if (mode === 'url') {
          const cleanUrl = sanitizeServerWallpaperUrl(req.body?.url).slice(0, 1000);
          if (!cleanUrl) {
            res.status(400).json({ ok: false, error: 'Invalid unified wallpaper URL' });
            return;
          }
          nextState = {
            ...nextState,
            unifiedMode: 'url',
            unifiedPresetId: presetId,
            unifiedUrl: cleanUrl,
            unifiedClarityBoost: clarityBoost,
          };
        } else if (mode === 'upload') {
          const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
          const uploadedUrl = saveCustomSlotImageAsset('unified-site', dataUrl);
          nextState = {
            ...nextState,
            unifiedMode: 'upload',
            unifiedPresetId: presetId,
            unifiedUrl: uploadedUrl,
            unifiedClarityBoost: clarityBoost,
          };
        } else if (mode === 'clarity-only') {
          nextState = {
            ...nextState,
            unifiedClarityBoost: clarityBoost,
          };
        } else {
          res.status(400).json({ ok: false, error: 'Unsupported unified wallpaper mode' });
          return;
        }
      } else if (action === 'set-provider') {
        const providerId = String(req.body?.providerId || '').trim().toLowerCase();
        if (!ADMIN_ROUTE_ID_REGEX.test(providerId)) {
          res.status(400).json({ ok: false, error: 'Invalid provider ID' });
          return;
        }
        const mode = String(req.body?.mode || '').trim();
        const nextProviders = { ...existing.providerWallpapers };
        if (mode === 'clear') {
          delete nextProviders[providerId];
        } else if (mode === 'url') {
          const cleanUrl = sanitizeServerWallpaperUrl(req.body?.url).slice(0, 1000);
          if (!cleanUrl) {
            res.status(400).json({ ok: false, error: 'Invalid provider wallpaper URL' });
            return;
          }
          nextProviders[providerId] = cleanUrl;
        } else if (mode === 'upload') {
          const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
          nextProviders[providerId] = saveCustomSlotImageAsset(`provider-${providerId}`, dataUrl);
        } else {
          res.status(400).json({ ok: false, error: 'Unsupported provider wallpaper mode' });
          return;
        }
        nextState = {
          ...nextState,
          providerWallpapers: sanitizeGlobalUrlMap(nextProviders, 30),
        };
      } else if (action === 'set-watch-default') {
        const mode = String(req.body?.mode || existing.watchDefaultMode).trim();
        const presetId = (
          typeof req.body?.presetId === 'string' && WATCH_PRESET_IDS.has(req.body.presetId)
            ? req.body.presetId
            : existing.watchDefaultPresetId
        ) as ServerGlobalWallpapersState['watchDefaultPresetId'];
        const dimNum = Number(req.body?.dimLevel);
        const dimLevel = Number.isFinite(dimNum)
          ? Math.min(85, Math.max(0, Math.round(dimNum)))
          : existing.watchDefaultDimLevel;

        if (mode === 'reset' || mode === 'default') {
          nextState = {
            ...nextState,
            watchDefaultMode: 'default',
            watchDefaultPresetId: 'apple-glass-default',
            watchDefaultUrl: '',
            watchDefaultDimLevel: mode === 'reset' ? 40 : dimLevel,
          };
        } else if (mode === 'preset') {
          nextState = {
            ...nextState,
            watchDefaultMode: 'preset',
            watchDefaultPresetId: presetId,
            watchDefaultUrl: '',
            watchDefaultDimLevel: dimLevel,
          };
        } else if (mode === 'url') {
          const cleanUrl = sanitizeServerWallpaperUrl(req.body?.url).slice(0, 1000);
          if (!cleanUrl) {
            res.status(400).json({ ok: false, error: 'Invalid watch wallpaper URL' });
            return;
          }
          nextState = {
            ...nextState,
            watchDefaultMode: 'url',
            watchDefaultPresetId: presetId,
            watchDefaultUrl: cleanUrl,
            watchDefaultDimLevel: dimLevel,
          };
        } else if (mode === 'upload') {
          const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
          const uploadedUrl = saveCustomSlotImageAsset('watch-default', dataUrl);
          nextState = {
            ...nextState,
            watchDefaultMode: 'upload',
            watchDefaultPresetId: presetId,
            watchDefaultUrl: uploadedUrl,
            watchDefaultDimLevel: dimLevel,
          };
        } else if (mode === 'dim-only') {
          nextState = {
            ...nextState,
            watchDefaultDimLevel: dimLevel,
          };
        } else {
          res.status(400).json({ ok: false, error: 'Unsupported watch default mode' });
          return;
        }
      } else if (action === 'set-watch-work') {
        const seriesId = String(req.body?.seriesId || '').trim();
        if (!ADMIN_ROUTE_ID_REGEX.test(seriesId)) {
          res.status(400).json({ ok: false, error: 'Invalid work/series ID' });
          return;
        }
        const mode = String(req.body?.mode || '').trim();
        const nextWorks = { ...existing.watchWorkWallpapers };
        if (mode === 'clear') {
          delete nextWorks[seriesId];
        } else if (mode === 'url') {
          const cleanUrl = sanitizeServerWallpaperUrl(req.body?.url).slice(0, 1000);
          if (!cleanUrl) {
            res.status(400).json({ ok: false, error: 'Invalid work watch wallpaper URL' });
            return;
          }
          nextWorks[seriesId] = cleanUrl;
        } else if (mode === 'upload') {
          const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
          nextWorks[seriesId] = saveCustomSlotImageAsset(`watch-work-${seriesId}`, dataUrl);
        } else {
          res.status(400).json({ ok: false, error: 'Unsupported work watch wallpaper mode' });
          return;
        }
        nextState = {
          ...nextState,
          watchWorkWallpapers: sanitizeGlobalUrlMap(nextWorks, 150),
        };
      } else if (action === 'sync-state') {
        nextState = sanitizeGlobalWallpapersState({
          ...req.body,
          updatedAt: nowIso,
        });
      } else {
        res.status(400).json({ ok: false, error: 'Unsupported global wallpapers action' });
        return;
      }

      writeGlobalWallpapersToDisk(nextState);
      res.json({ ok: true, ...nextState });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update global wallpapers';
      console.error('Failed to persist global wallpapers:', err);
      res.status(400).json({ ok: false, error: msg });
    }
  });

  // Same-origin HTTP Range streaming proxy for Google Drive videos (bypasses CORP: same-site & attachment headers)
  const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{18,80}$/;
  const handleDriveStream = async (req: express.Request, res: express.Response) => {
    const fileId = String(req.params.fileId || '').trim();
    if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
      res.status(400).json({ ok: false, error: 'Invalid Google Drive file ID' });
      return;
    }

    const abortController = new AbortController();
    const onClientClose = () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    };
    res.on('close', onClientClose);

    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      };
      const MAX_STREAM_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks keep responses well under Cloud Run's 32 MB ceiling
      if (typeof req.headers.range === 'string' && req.headers.range.trim()) {
        const rangeMatch = req.headers.range.trim().match(/^bytes=(\d+)-(\d*)$/i);
        if (rangeMatch) {
          const start = Number(rangeMatch[1]);
          const requestedEnd = rangeMatch[2] ? Number(rangeMatch[2]) : null;
          const cappedEnd =
            requestedEnd !== null && requestedEnd >= start
              ? Math.min(requestedEnd, start + MAX_STREAM_CHUNK_BYTES - 1)
              : start + MAX_STREAM_CHUNK_BYTES - 1;
          upstreamHeaders.Range = `bytes=${start}-${cappedEnd}`;
        } else {
          upstreamHeaders.Range = req.headers.range;
        }
      } else if (req.method !== 'HEAD') {
        upstreamHeaders.Range = `bytes=0-${MAX_STREAM_CHUNK_BYTES - 1}`;
      }

      const fetchDriveCandidate = async (url: string) =>
        fetch(url, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers: upstreamHeaders,
          redirect: 'follow',
          signal: abortController.signal,
        });

      const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        fileId
      )}&export=download&confirm=t`;
      let upstream = await fetchDriveCandidate(primaryUrl);

      let contentType = (upstream.headers.get('content-type') || '').toLowerCase();

      // If Google returned a virus-scan HTML confirmation interstitial, parse uuid/confirm and retry once
      if (contentType.includes('text/html') && req.method !== 'HEAD') {
        const html = await upstream.text();
        const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
        const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
        if (uuidMatch?.[1]) {
          const retryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
            fileId
          )}&export=download&confirm=${encodeURIComponent(
            confirmMatch?.[1] || 't'
          )}&uuid=${encodeURIComponent(uuidMatch[1])}`;
          upstream = await fetchDriveCandidate(retryUrl);
          contentType = (upstream.headers.get('content-type') || '').toLowerCase();
        }
      }

      if (
        (!upstream.ok && upstream.status !== 206 && upstream.status !== 416) ||
        contentType.includes('text/html')
      ) {
        if (!res.headersSent) {
          res.status(502).json({ ok: false, error: 'Google Drive direct stream unavailable' });
        }
        return;
      }

      const status = upstream.status === 206 || upstream.status === 416 ? upstream.status : 200;
      const resolvedMime =
        contentType && !contentType.includes('application/binary') && !contentType.includes('octet-stream')
          ? contentType.split(';')[0]
          : 'video/mp4';

      res.status(status);
      res.setHeader('Content-Type', resolvedMime);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'private, max-age=1800');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as WebReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) {
          res.end();
        }
      });
      res.on('error', () => {
        nodeStream.destroy();
        abortController.abort();
      });

      nodeStream.pipe(res);
    } catch (err) {
      if (!abortController.signal.aborted && !res.headersSent) {
        console.error('Drive stream proxy error:', err);
        res.status(502).json({ ok: false, error: 'Failed to proxy video stream' });
      }
    } finally {
      res.off('close', onClientClose);
    }
  };

  app.get('/api/drive-stream/:fileId', handleDriveStream);
  app.head('/api/drive-stream/:fileId', handleDriveStream);

  // Bulk import / sync episode sources (admin-only; must come before :episodeId route)
  app.post('/api/episode-sources/bulk/import', adminMutationLimiter, async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const incoming = req.body?.sources;
      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        res.status(400).json({ ok: false, error: 'Invalid sources payload' });
        return;
      }

      const sanitizedIncoming: Record<string, EpisodeSourceRecord> = {};
      for (const [rawKey, rawVal] of Object.entries(incoming as Record<string, unknown>)) {
        const cleanKey = rawKey.trim();
        if (!ADMIN_ROUTE_ID_REGEX.test(cleanKey)) continue;
        const cleanRec = sanitizeServerEpisodeSource(rawVal);
        if (cleanRec) sanitizedIncoming[cleanKey] = cleanRec;
        if (Object.keys(sanitizedIncoming).length >= 500) break;
      }

      const existing = mode === 'replace' ? {} : readSourcesFromDisk();
      const next: Record<string, EpisodeSourceRecord> = {
        ...existing,
        ...sanitizedIncoming,
      };

      writeSourcesToDisk(next);
      res.json({ ok: true, sources: next });
    } catch (err) {
      console.error('Error bulk importing episode sources:', err);
      res.status(500).json({ ok: false, error: 'Failed to import episode sources' });
    }
  });

  // Save or update a single episode source (admin-only)
  app.post('/api/episode-sources/:episodeId', adminMutationLimiter, async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const episodeId = decodeURIComponent(req.params.episodeId || '').trim();
      if (!ADMIN_ROUTE_ID_REGEX.test(episodeId)) {
        res.status(400).json({ ok: false, error: 'Invalid episodeId' });
        return;
      }

      const sanitized = sanitizeServerEpisodeSource(req.body);
      if (!sanitized) {
        res.status(400).json({ ok: false, error: 'Invalid episode source payload' });
        return;
      }

      const existing = readSourcesFromDisk();
      existing[episodeId] = {
        ...existing[episodeId],
        ...sanitized,
      };

      writeSourcesToDisk(existing);
      res.json({ ok: true, episodeId, sources: existing });
    } catch (err) {
      console.error('Error saving episode source:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist episode source' });
    }
  });

  // Delete an episode source override (admin-only)
  app.delete('/api/episode-sources/:episodeId', adminMutationLimiter, async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const episodeId = decodeURIComponent(req.params.episodeId || '').trim();
      if (!ADMIN_ROUTE_ID_REGEX.test(episodeId)) {
        res.status(400).json({ ok: false, error: 'Invalid episodeId' });
        return;
      }

      const existing = readSourcesFromDisk();
      delete existing[episodeId];
      writeSourcesToDisk(existing);
      res.json({ ok: true, episodeId, sources: existing });
    } catch (err) {
      console.error('Error deleting episode source:', err);
      res.status(500).json({ ok: false, error: 'Failed to delete episode source' });
    }
  });

  // Unified Metadata Sources Status (TMDB + OMDb + AniList + Kitsu + TVmaze + MangaDex + ComicVine)
  app.get('/api/tmdb/status', (_req, res) => {
    const tmdbConfigured = Boolean(getTmdbApiKey());
    const omdbConfigured = Boolean(getOmdbApiKey());
    const comicvineConfigured = Boolean(getComicVineApiKey());
    res.json({
      ok: true,
      configured: tmdbConfigured,
      tmdbConfigured,
      omdbConfigured,
      comicvineConfigured,
      jikanConfigured: true,
      anilistConfigured: true,
      kitsuConfigured: true,
      tvmazeConfigured: true,
      mangadexConfigured: true,
    });
  });

  // Comics & Manga Enrichment (MangaDex + optional ComicVine)
  app.get('/api/comics/enrich', async (req, res) => {
    try {
      const comicId = String(req.query.comicId || '').trim();
      const rawTitle = String(req.query.title || '').trim();
      const rawOriginalTitle = String(req.query.originalTitle || '').trim();
      const searchQ = cleanTitleForTmdbSearch(rawOriginalTitle || rawTitle);

      if (!searchQ) {
        res.json({ ok: true, found: false });
        return;
      }

      const cacheKey = `${comicId || searchQ.toLowerCase()}`;
      const cached = comicsEnrichCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }

      const comicVineKey = getComicVineApiKey();
      const [mdRes, cvRes] = await Promise.allSettled([
        fetch(
          `${MANGADEX_API_BASE}/manga?title=${encodeURIComponent(
            searchQ
          )}&limit=5&order%5BfollowedCount%5D=desc&includes%5B%5D=author&includes%5B%5D=artist`,
          { signal: AbortSignal.timeout(4500) }
        ).then(async (r) => (r.ok ? ((await r.json()) as { data?: Record<string, any>[] }) : null)),
        comicVineKey
          ? fetch(
              `${COMICVINE_API_BASE}/search/?api_key=${encodeURIComponent(
                comicVineKey
              )}&format=json&resources=volume&limit=1&query=${encodeURIComponent(searchQ)}`,
              {
                headers: { 'User-Agent': 'AniVerseApp/1.0' },
                signal: AbortSignal.timeout(4500),
              }
            ).then(async (r) => (r.ok ? ((await r.json()) as { results?: Record<string, any>[] }) : null))
          : Promise.resolve(null),
      ]);

      const mdList =
        mdRes.status === 'fulfilled' && mdRes.value?.data?.length ? mdRes.value.data : [];
      const normalizedTarget = searchQ.toLowerCase().trim();
      const mdManga =
        mdList.find((item) => {
          const titles = [
            item?.attributes?.title?.en,
            item?.attributes?.title?.ja,
            ...(Array.isArray(item?.attributes?.altTitles)
              ? item.attributes.altTitles.flatMap((t: Record<string, string>) => Object.values(t))
              : []),
          ]
            .filter(Boolean)
            .map((t) => String(t).toLowerCase().trim());
          return titles.includes(normalizedTarget);
        }) ||
        mdList[0] ||
        null;
      const cvVol =
        cvRes.status === 'fulfilled' && cvRes.value?.results?.length
          ? cvRes.value.results[0]
          : null;

      if (!mdManga && !cvVol) {
        res.json({ ok: true, found: false, sourcesUsed: [] });
        return;
      }

      const sourcesUsed: Array<'mangadex' | 'comicvine'> = [];
      if (mdManga) sourcesUsed.push('mangadex');
      if (cvVol) sourcesUsed.push('comicvine');

      let mangadexRating: number | undefined;
      let mangadexFollows: number | undefined;
      if (mdManga?.id) {
        try {
          const statRes = await fetch(`${MANGADEX_API_BASE}/statistics/manga/${mdManga.id}`, {
            signal: AbortSignal.timeout(3000),
          });
          if (statRes.ok) {
            const statJson = (await statRes.json()) as { statistics?: Record<string, any> };
            const s = statJson.statistics?.[mdManga.id];
            if (typeof s?.rating?.bayesian === 'number') {
              mangadexRating = Number(s.rating.bayesian.toFixed(2));
            }
            if (typeof s?.follows === 'number') {
              mangadexFollows = s.follows;
            }
          }
        } catch {
          // non-fatal
        }
      }

      const mdAttrs = mdManga?.attributes || {};
      const mdDesc = String(mdAttrs.description?.ar || mdAttrs.description?.en || '').trim();
      const cvDesc = String(cvVol?.deck || cvVol?.description || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const tags = Array.isArray(mdAttrs.tags)
        ? (mdAttrs.tags as Record<string, any>[])
            .slice(0, 6)
            .map((t) => String(t.attributes?.name?.en || ''))
            .filter(Boolean)
        : [];

      const payload = {
        ok: true,
        found: true,
        sourcesUsed,
        mangadexId: mdManga?.id ? String(mdManga.id) : undefined,
        mangadexRating,
        mangadexFollows,
        status: mdAttrs.status ? String(mdAttrs.status) : undefined,
        year: mdAttrs.year || cvVol?.start_year || undefined,
        publisher: cvVol?.publisher?.name ? String(cvVol.publisher.name) : undefined,
        issuesCount: typeof cvVol?.count_of_issues === 'number' ? cvVol.count_of_issues : undefined,
        synopsis: mdDesc || cvDesc || undefined,
        tags,
      };

      if (comicsEnrichCache.size > 150) comicsEnrichCache.clear();
      comicsEnrichCache.set(cacheKey, {
        expiresAt: Date.now() + 12 * 60 * 60 * 1000,
        payload,
      });
      res.json(payload);
    } catch {
      res.json({ ok: true, found: false, sourcesUsed: [] });
    }
  });

  const TMDB_GENRE_AR_MAP: Record<number, string> = {
    28: 'أكشن',
    12: 'مغامرات',
    16: 'أنيميشن',
    35: 'كوميديا',
    80: 'جريمة',
    99: 'وثائقي',
    18: 'دراما',
    10751: 'عائلي',
    14: 'فانتازيا',
    36: 'تاريخي',
    27: 'رعب',
    10402: 'موسيقى',
    9648: 'غموض',
    10749: 'رومانسي',
    878: 'خيال علمي',
    10770: 'تلفزيوني',
    53: 'إثارة',
    10752: 'حرب',
    37: 'غربي',
    10759: 'أكشن ومغامرة',
    10762: 'أطفال',
    10765: 'خيال علمي وفانتازيا',
    10768: 'حرب وسياسة',
  };

  // Search TMDB for TV Series / Anime / Movies (Arabic with English fallback)
  app.get('/api/tmdb/search', async (req, res) => {
    const rawQuery = String(req.query.query || '').trim();
    const searchType =
      req.query.type === 'movie' || req.query.type === 'tv' ? req.query.type : 'multi';
    const cleaned = cleanTitleForTmdbSearch(rawQuery) || rawQuery;
    const cacheKey = `${searchType}:${cleaned.toLowerCase()}`;
    const cached = cleaned ? tmdbSearchCache.get(cacheKey) : undefined;

    try {
      if (!getTmdbApiKey()) {
        res.json({ ok: true, configured: false, results: [] });
        return;
      }

      if (!cleaned) {
        res.json({ ok: true, configured: true, results: [] });
        return;
      }

      if (cached && cached.expiresAt > Date.now()) {
        res.json({ ok: true, configured: true, cached: true, results: cached.results });
        return;
      }

      const endpoint =
        searchType === 'movie'
          ? '/search/movie'
          : searchType === 'tv'
          ? '/search/tv'
          : '/search/multi';

      const [arRes, enRes] = await Promise.all([
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>(endpoint, {
          query: cleaned,
          language: 'ar',
          include_adult: 'false',
        }),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>(endpoint, {
          query: cleaned,
          language: 'en-US',
          include_adult: 'false',
        }),
      ]);

      const enMap = new Map<string, Record<string, unknown>>();
      for (const item of enRes?.results || []) {
        const mType =
          searchType === 'multi'
            ? String(item.media_type || '')
            : searchType;
        if (mType !== 'tv' && mType !== 'movie') continue;
        enMap.set(`${mType}:${item.id}`, item);
      }

      const rawCombined = arRes?.results?.length ? arRes.results : enRes?.results || [];
      const seenResultIds = new Set<string>();
      const mergedList = rawCombined
        .map((item) => {
          const mType =
            searchType === 'multi'
              ? String(item.media_type || '')
              : searchType;
          if (mType !== 'tv' && mType !== 'movie') return null;
          const id = Number(item.id);
          if (!id) return null;
          const dedupeKey = `${mType}:${id}`;
          if (seenResultIds.has(dedupeKey)) return null;
          seenResultIds.add(dedupeKey);

          const enItem = enMap.get(dedupeKey);
          const title = String(
            item.name || item.title || enItem?.name || enItem?.title || ''
          ).trim();
          if (!title) return null;
          const originalTitle = String(
            item.original_name ||
              item.original_title ||
              enItem?.name ||
              enItem?.title ||
              title
          ).trim();
          const overview = String(item.overview || enItem?.overview || '').trim();
          const posterPath = (item.poster_path || enItem?.poster_path) as string | undefined;
          const backdropPath = (item.backdrop_path || enItem?.backdrop_path) as string | undefined;
          const posterUrl = tmdbImageUrl(posterPath, 'w500');
          const backdropUrl = tmdbImageUrl(backdropPath, 'w1280');
          if (!posterUrl && !backdropUrl) return null;

          const rawGenreIds = Array.isArray(item.genre_ids)
            ? (item.genre_ids as number[])
            : Array.isArray(enItem?.genre_ids)
            ? (enItem?.genre_ids as number[])
            : [];
          const genreIds = rawGenreIds
            .map((gid) => Number(gid))
            .filter((n) => Number.isFinite(n));
          const genres = genreIds
            .map((gid) => TMDB_GENRE_AR_MAP[gid])
            .filter((g): g is string => Boolean(g))
            .slice(0, 4);
          const originalLanguage = String(
            item.original_language || enItem?.original_language || ''
          )
            .trim()
            .toLowerCase();

          return {
            tmdbId: id,
            mediaType: mType as 'tv' | 'movie',
            title,
            originalTitle,
            overview,
            posterUrl: posterUrl || backdropUrl,
            backdropUrl: backdropUrl || posterUrl,
            releaseDate: String(
              item.first_air_date ||
                item.release_date ||
                enItem?.first_air_date ||
                enItem?.release_date ||
                ''
            ),
            voteAverage: Number(Number(item.vote_average || enItem?.vote_average || 0).toFixed(1)),
            genreIds,
            genres,
            originalLanguage,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 18);

      if (mergedList.length === 0 && cached) {
        res.json({ ok: true, configured: true, cached: true, stale: true, results: cached.results });
        return;
      }

      if (tmdbSearchCache.size > 200) tmdbSearchCache.clear();
      if (mergedList.length > 0) {
        tmdbSearchCache.set(cacheKey, {
          expiresAt: Date.now() + 60 * 60 * 1000,
          results: mergedList,
        });
      }

      res.json({ ok: true, configured: true, results: mergedList });
    } catch (err) {
      console.error('TMDB search error:', err);
      if (cached) {
        res.json({ ok: true, configured: true, cached: true, stale: true, results: cached.results });
        return;
      }
      res.status(502).json({ ok: false, error: 'TMDB search failed' });
    }
  });

  // Trending across TV & Movies from TMDB with deduplication and caching
  let trendingCacheEntry: { expiresAt: number; items: any[] } | null = null;

  app.get('/api/tmdb/trending', async (_req, res) => {
    if (trendingCacheEntry && trendingCacheEntry.expiresAt > Date.now()) {
      res.json({ ok: true, configured: Boolean(getTmdbApiKey()), cached: true, items: trendingCacheEntry.items });
      return;
    }

    try {
      if (!getTmdbApiKey()) {
        res.json({ ok: true, configured: false, items: [] });
        return;
      }

      const [arTv, enTv, arMovie, enMovie] = await Promise.all([
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/trending/tv/day', { language: 'ar' }),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/trending/tv/day', { language: 'en-US' }),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/trending/movie/day', { language: 'ar' }),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/trending/movie/day', { language: 'en-US' }),
      ]);

      const enMap = new Map<string, Record<string, unknown>>();
      for (const it of [...(enTv?.results || []), ...(enMovie?.results || [])]) {
        const mType = String(it.media_type || (it.first_air_date ? 'tv' : 'movie'));
        enMap.set(`${mType}:${it.id}`, it);
      }

      const rawCombined: Record<string, unknown>[] = [
        ...(arTv?.results || []).map(x => ({ ...x, media_type: 'tv' })),
        ...(enTv?.results || []).map(x => ({ ...x, media_type: 'tv' })),
        ...(arMovie?.results || []).map(x => ({ ...x, media_type: 'movie' })),
        ...(enMovie?.results || []).map(x => ({ ...x, media_type: 'movie' })),
      ];

      const seen = new Set<string>();
      const mappedItems = [];
      for (const item of rawCombined) {
        const mType = String(item.media_type || 'tv');
        const id = Number(item.id);
        if (!id) continue;
        const key = `${mType}:${id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const enItem = enMap.get(key);
        const posterPath = (item.poster_path || enItem?.poster_path) as string | undefined;
        const backdropPath = (item.backdrop_path || enItem?.backdrop_path) as string | undefined;
        const posterUrl = tmdbImageUrl(posterPath, 'w500');
        const backdropUrl = tmdbImageUrl(backdropPath, 'w1280');
        if (!posterUrl && !backdropUrl) continue;

        const title = String(item.title || item.name || enItem?.title || enItem?.name || '').trim();
        if (!title) continue;
        const originalTitle = String(item.original_title || item.original_name || enItem?.title || enItem?.name || title).trim();
        const overview = String(item.overview || enItem?.overview || '').trim();
        const genreIds = (Array.isArray(item.genre_ids) ? item.genre_ids : Array.isArray(enItem?.genre_ids) ? enItem.genre_ids : []).map((gid: unknown) => Number(gid)).filter((n: number) => Number.isFinite(n));
        const genres = genreIds.map((gid: number) => TMDB_GENRE_AR_MAP[gid]).filter(Boolean).slice(0, 4);

        mappedItems.push({
          externalId: `tmdb-${mType}-${id}`,
          tmdbId: id,
          mediaType: mType as 'tv' | 'movie',
          source: 'tmdb' as const,
          title,
          originalTitle,
          overview,
          posterUrl: posterUrl || backdropUrl,
          backdropUrl: backdropUrl || posterUrl,
          releaseDate: String(item.release_date || item.first_air_date || enItem?.release_date || enItem?.first_air_date || ''),
          voteAverage: Number(Number(item.vote_average || enItem?.vote_average || 0).toFixed(1)),
          genres,
          genreIds,
          originalLanguage: String(item.original_language || enItem?.original_language || '').trim().toLowerCase(),
        });
      }

      const items = mappedItems.slice(0, 24);
      trendingCacheEntry = {
        expiresAt: Date.now() + 30 * 60 * 1000,
        items,
      };

      res.json({ ok: true, configured: true, items });
    } catch (err) {
      console.error('TMDB trending error:', err);
      if (trendingCacheEntry) {
        res.json({ ok: true, configured: true, cached: true, stale: true, items: trendingCacheEntry.items });
        return;
      }
      res.status(502).json({ ok: false, error: 'Failed to fetch trending items' });
    }
  });

  // Entertainment Networks & Streaming Providers (strict server allowlist, TMDB_API_KEY stays isolated in server.ts)
  const TMDB_PROVIDERS_MAP: Record<
    string,
    { label: string; tvNetworkId: number; watchProviderId: number }
  > = {
    netflix: { label: 'Netflix', tvNetworkId: 213, watchProviderId: 8 },
    'apple-tv': { label: 'Apple TV+', tvNetworkId: 2552, watchProviderId: 350 },
    hbo: { label: 'HBO / Max', tvNetworkId: 49, watchProviderId: 1899 },
    'disney-plus': { label: 'Disney+', tvNetworkId: 2739, watchProviderId: 337 },
    'prime-video': { label: 'Prime Video', tvNetworkId: 1024, watchProviderId: 9 },
    'paramount-plus': { label: 'Paramount+', tvNetworkId: 4330, watchProviderId: 531 },
    hulu: { label: 'Hulu', tvNetworkId: 453, watchProviderId: 15 },
    crunchyroll: { label: 'Crunchyroll', tvNetworkId: 1112, watchProviderId: 283 },
  };
  const tmdbProviderCache = new Map<
    string,
    { expiresAt: number; payload: { ok: true; configured: true; provider: string; label: string; tv: Record<string, unknown>[]; movies: Record<string, unknown>[] } }
  >();

  app.get('/api/tmdb/provider', async (req, res) => {
    const slug = String(req.query.id || '').trim().toLowerCase();
    const spec = TMDB_PROVIDERS_MAP[slug];
    if (!spec) {
      res.status(400).json({ ok: false, error: 'Unsupported provider id' });
      return;
    }

    const cached = tmdbProviderCache.get(slug);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.payload, cached: true });
      return;
    }

    if (!getTmdbApiKey()) {
      res.json({
        ok: true,
        configured: false,
        provider: slug,
        label: spec.label,
        tv: [],
        movies: [],
      });
      return;
    }

    const mapProviderList = (
      arItems: Record<string, unknown>[],
      enItems: Record<string, unknown>[],
      mediaType: 'tv' | 'movie'
    ): Record<string, unknown>[] => {
      const enMap = new Map<number, Record<string, unknown>>();
      for (const it of enItems) {
        const id = Number(it.id);
        if (id) enMap.set(id, it);
      }
      const seen = new Set<number>();
      const out: Record<string, unknown>[] = [];
      for (const item of [...arItems, ...enItems]) {
        const id = Number(item.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const enItem = enMap.get(id);
        const posterPath = (item.poster_path || enItem?.poster_path) as string | undefined;
        const backdropPath = (item.backdrop_path || enItem?.backdrop_path) as string | undefined;
        const posterUrl = tmdbImageUrl(posterPath, 'w500');
        const backdropUrl = tmdbImageUrl(backdropPath, 'w1280');
        if (!posterUrl && !backdropUrl) continue;
        const title = String(item.title || item.name || enItem?.title || enItem?.name || '').trim();
        if (!title) continue;
        const originalTitle = String(
          item.original_title || item.original_name || enItem?.title || enItem?.name || title
        ).trim();
        const overview = String(item.overview || enItem?.overview || '').trim();
        const genreIds = (
          Array.isArray(item.genre_ids)
            ? item.genre_ids
            : Array.isArray(enItem?.genre_ids)
            ? enItem.genre_ids
            : []
        )
          .map((gid: unknown) => Number(gid))
          .filter((n: number) => Number.isFinite(n));
        const genres = genreIds
          .map((gid: number) => TMDB_GENRE_AR_MAP[gid])
          .filter(Boolean)
          .slice(0, 4);

        out.push({
          externalId: `tmdb-${mediaType}-${id}`,
          tmdbId: id,
          mediaType,
          source: 'tmdb',
          title,
          originalTitle,
          overview,
          posterUrl: posterUrl || backdropUrl,
          backdropUrl: backdropUrl || posterUrl,
          releaseDate: String(
            item.release_date || item.first_air_date || enItem?.release_date || enItem?.first_air_date || ''
          ),
          voteAverage: Number(Number(item.vote_average || enItem?.vote_average || 0).toFixed(1)),
          genres,
          genreIds,
        });
      }
      return out.slice(0, 18);
    };

    try {
      const [arTv, enTv, arMovie, enMovie] = await Promise.all([
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/discover/tv', {
          language: 'ar',
          sort_by: 'popularity.desc',
          with_networks: String(spec.tvNetworkId),
          page: '1',
        }).catch(() => null),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/discover/tv', {
          language: 'en-US',
          sort_by: 'popularity.desc',
          with_networks: String(spec.tvNetworkId),
          page: '1',
        }).catch(() => null),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/discover/movie', {
          language: 'ar',
          sort_by: 'popularity.desc',
          with_watch_providers: String(spec.watchProviderId),
          watch_region: 'US',
          page: '1',
        }).catch(() => null),
        fetchTmdbJson<{ results?: Record<string, unknown>[] }>('/discover/movie', {
          language: 'en-US',
          sort_by: 'popularity.desc',
          with_watch_providers: String(spec.watchProviderId),
          watch_region: 'US',
          page: '1',
        }).catch(() => null),
      ]);

      const payload = {
        ok: true as const,
        configured: true as const,
        provider: slug,
        label: spec.label,
        tv: mapProviderList(arTv?.results || [], enTv?.results || [], 'tv'),
        movies: mapProviderList(arMovie?.results || [], enMovie?.results || [], 'movie'),
      };

      tmdbProviderCache.set(slug, {
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
        payload,
      });

      res.json(payload);
    } catch (err) {
      console.error('TMDB provider error:', err);
      if (cached) {
        res.json({ ...cached.payload, cached: true, stale: true });
        return;
      }
      res.status(502).json({ ok: false, error: 'Failed to fetch provider catalog' });
    }
  });

  // Secure server-side TMDB trailer & visual backdrops preview proxy
  const tmdbVideosCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        ok: boolean;
        configured: boolean;
        tmdbId?: number;
        mediaType?: 'tv' | 'movie';
        trailer: {
          key: string;
          name: string;
          type: string;
          official: boolean;
          embedUrl: string;
        } | null;
        backdrops: string[];
      };
    }
  >();

  type TmdbVideoPreviewPayload = {
    ok: boolean;
    configured: boolean;
    tmdbId?: number;
    mediaType?: 'tv' | 'movie';
    trailer: {
      key: string;
      name: string;
      type: string;
      official: boolean;
      embedUrl: string;
    } | null;
    backdrops: string[];
  };

  async function resolveTmdbVideoPreview(params: {
    id?: number;
    mediaType?: 'tv' | 'movie';
    title?: string;
    originalTitle?: string;
  }): Promise<TmdbVideoPreviewPayload & { cached?: boolean }> {
    const mediaType: 'tv' | 'movie' = params.mediaType === 'movie' ? 'movie' : 'tv';
    const rawTitle = String(params.title || '').trim();
    const rawOriginalTitle = String(params.originalTitle || '').trim();

    if (!getTmdbApiKey()) {
      return { ok: true, configured: false, trailer: null, backdrops: [] };
    }

    let resolvedId =
      typeof params.id === 'number' && Number.isInteger(params.id) && params.id > 0
        ? params.id
        : 0;
    const cacheKey = `${mediaType}:${resolvedId || `${rawOriginalTitle || rawTitle}`.toLowerCase()}`;
    const cached = tmdbVideosCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.payload, cached: true };
    }

    if (!resolvedId && (rawOriginalTitle || rawTitle)) {
      const searchQ = rawOriginalTitle || rawTitle;
      const searchRes = await fetchTmdbJson<{ results?: Record<string, unknown>[] }>(
        `/search/${mediaType}`,
        { query: searchQ, language: 'en-US' }
      ).catch(() => null);
      const firstMatch = searchRes?.results?.[0];
      const candidateId = Number(firstMatch?.id);
      if (Number.isInteger(candidateId) && candidateId > 0) {
        resolvedId = candidateId;
      }
    }

    if (!resolvedId) {
      return { ok: true, configured: true, trailer: null, backdrops: [] };
    }

    const [videosEn, videosAr, imagesRes] = await Promise.all([
      fetchTmdbJson<{ results?: Record<string, unknown>[] }>(
        `/${mediaType}/${resolvedId}/videos`,
        { language: 'en-US' }
      ).catch(() => null),
      fetchTmdbJson<{ results?: Record<string, unknown>[] }>(
        `/${mediaType}/${resolvedId}/videos`,
        { language: 'ar' }
      ).catch(() => null),
      fetchTmdbJson<{ backdrops?: Record<string, unknown>[] }>(
        `/${mediaType}/${resolvedId}/images`,
        { include_image_language: 'en,null,ar' }
      ).catch(() => null),
    ]);

    const allVideos: Record<string, unknown>[] = [
      ...(Array.isArray(videosEn?.results) ? videosEn.results : []),
      ...(Array.isArray(videosAr?.results) ? videosAr.results : []),
    ];

    const youtubeKeyRegex = /^[A-Za-z0-9_-]{6,20}$/;
    const youtubeVideos = allVideos.filter((v) => {
      const site = String(v.site || '').toLowerCase();
      const type = String(v.type || '').toLowerCase();
      const key = String(v.key || '').trim();
      return (
        site === 'youtube' &&
        (type === 'trailer' || type === 'teaser') &&
        youtubeKeyRegex.test(key)
      );
    });

    const scoreVideo = (v: Record<string, unknown>): number => {
      const type = String(v.type || '').toLowerCase();
      const official = Boolean(v.official);
      let score = 0;
      if (type === 'trailer') score += 100;
      else if (type === 'teaser') score += 60;
      if (official) score += 15;
      return score;
    };

    const bestVideo =
      youtubeVideos.length > 0
        ? [...youtubeVideos].sort((a, b) => scoreVideo(b) - scoreVideo(a))[0]
        : null;

    const trailer = bestVideo
      ? (() => {
          const key = String(bestVideo.key).trim();
          return {
            key,
            name: String(bestVideo.name || 'إعلان تشويقي').trim(),
            type: String(bestVideo.type || 'Trailer').trim(),
            official: Boolean(bestVideo.official),
            embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?autoplay=1&mute=1&rel=0&modestbranding=1&enablejsapi=1&playsinline=1`,
          };
        })()
      : null;

    const backdropPaths = Array.isArray(imagesRes?.backdrops) ? imagesRes.backdrops : [];
    const backdrops = backdropPaths
      .map((b) => tmdbImageUrl(typeof b.file_path === 'string' ? b.file_path : undefined, 'w1280'))
      .filter((u): u is string => Boolean(u))
      .slice(0, 6);

    const payload: TmdbVideoPreviewPayload = {
      ok: true,
      configured: true,
      tmdbId: resolvedId,
      mediaType,
      trailer,
      backdrops,
    };

    if (tmdbVideosCache.size > 500) {
      const firstKey = tmdbVideosCache.keys().next().value;
      if (firstKey) tmdbVideosCache.delete(firstKey);
    }
    tmdbVideosCache.set(cacheKey, {
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
      payload,
    });

    return payload;
  }

  app.get('/api/tmdb/videos', async (req, res) => {
    try {
      const rawId = Number(req.query.id);
      const rawMediaType = String(req.query.mediaType || 'tv').toLowerCase();
      const payload = await resolveTmdbVideoPreview({
        id: Number.isInteger(rawId) && rawId > 0 ? rawId : undefined,
        mediaType: rawMediaType === 'movie' ? 'movie' : 'tv',
        title: String(req.query.title || '').trim(),
        originalTitle: String(req.query.originalTitle || '').trim(),
      });
      res.json(payload);
    } catch (err) {
      console.error('TMDB videos proxy error:', err);
      res.json({ ok: true, configured: true, trailer: null, backdrops: [] });
    }
  });

  app.post('/api/tmdb/videos/batch', async (req, res) => {
    if (!getTmdbApiKey()) {
      res.json({ ok: true, configured: false, results: {} });
      return;
    }

    const rawItems: unknown[] = Array.isArray(req.body?.items) ? req.body.items : [];
    const items: Record<string, unknown>[] = rawItems
      .slice(0, 36)
      .filter((it: unknown): it is Record<string, unknown> => Boolean(it && typeof it === 'object'));

    const results: Record<
      string,
      {
        tmdbId?: number;
        trailer: TmdbVideoPreviewPayload['trailer'];
        backdrops: string[];
      }
    > = {};

    const concurrency = 6;
    for (let i = 0; i < items.length; i += concurrency) {
      const slice = items.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (item: Record<string, unknown>) => {
          const itemKey = String(item.key || '').trim();
          if (!itemKey) return;
          const rawId = Number(item.tmdbId);
          const rawMediaType = String(item.mediaType || 'tv').toLowerCase();
          try {
            const payload = await resolveTmdbVideoPreview({
              id: Number.isInteger(rawId) && rawId > 0 ? rawId : undefined,
              mediaType: rawMediaType === 'movie' ? 'movie' : 'tv',
              title: String(item.title || '').trim(),
              originalTitle: String(item.originalTitle || '').trim(),
            });
            results[itemKey] = {
              tmdbId: payload.tmdbId,
              trailer: payload.trailer,
              backdrops: payload.backdrops,
            };
          } catch {
            results[itemKey] = { trailer: null, backdrops: [] };
          }
        })
      );
    }

    res.json({ ok: true, configured: true, results });
  });

  // Discover / Browse / Multi-Source Search across TMDB + AniList + Kitsu + OMDb for Bulk Grabbing

  app.get('/api/tmdb/discover', async (req, res) => {
    hydrateTmdbDiscoverCacheFromDisk();
    const category = String(req.query.category || 'movie').trim();
    const feed = String(req.query.feed || 'popular').trim();
    const rawQuery = String(req.query.query || '').trim();
    const withGenresParam = String(req.query.with_genres || '').trim();
    const startPage = Math.min(500, Math.max(1, Number(req.query.page) || 1));
    const defaultPagesCount = rawQuery ? 2 : 6;
    const requestedPages = Number(req.query.pages);
    const pagesCount = Math.min(
      10,
      Math.max(1, Number.isFinite(requestedPages) && requestedPages > 0 ? Math.floor(requestedPages) : defaultPagesCount)
    );
    const cacheKey = `${category}|${feed}|${withGenresParam}|${rawQuery.toLowerCase()}|p${startPage}x${pagesCount}`;
    const cachedEntry = tmdbDiscoverCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
      res.json({ ...cachedEntry.payload, cached: true });
      return;
    }

    const getStaleFallback = (): TmdbDiscoverCacheEntry | undefined => {
      if (cachedEntry) return cachedEntry;
      if (!rawQuery && startPage === 1) {
        return (
          tmdbDiscoverCache.get(`${category}|${feed}|${withGenresParam}||p1x${pagesCount}`) ||
          tmdbDiscoverCache.get(`${category}|popular|||p1x6`) ||
          tmdbDiscoverCache.get(`${category}|trending|||p1x6`) ||
          tmdbDiscoverCache.get(`${category}|popular|||1`) ||
          tmdbDiscoverCache.get(`${category}|trending|||1`)
        );
      }
      return undefined;
    };

    try {
      const tmdbConfigured = Boolean(getTmdbApiKey());
      const omdbKey = getOmdbApiKey();
      const isMovieCat =
        category === 'movie' ||
        category === 'animation_movies' ||
        req.query.mediaType === 'movie';
      const isAnimationMoviesCat =
        category === 'animation_movies' ||
        (category === 'movie' &&
          (feed === 'animation' || withGenresParam.split(',').includes('16')));
      const targetMediaType: 'movie' | 'tv' = isMovieCat ? 'movie' : 'tv';

      interface DiscoverWorkItem {
        externalId: string;
        tmdbId?: number;
        imdbId?: string;
        mediaType: 'movie' | 'tv';
        source: 'tmdb' | 'anilist' | 'kitsu' | 'omdb';
        title: string;
        originalTitle: string;
        overview: string;
        posterUrl: string;
        backdropUrl: string;
        releaseDate: string;
        voteAverage: number;
        genres: string[];
        genreIds?: number[];
        originalLanguage?: string;
        episodesCount?: number;
      }

      const matchesStrictCategory = (
        targetCat: string,
        originalLanguage: string,
        genreIds: number[]
      ): boolean => {
        const lang = originalLanguage.toLowerCase();
        const isAnimation = genreIds.includes(16);
        const isJapaneseAnime = isAnimation && lang === 'ja';
        if (isAnimationMoviesCat) {
          return isAnimation;
        }
        if (targetCat === 'movie') {
          // Strict separation: Regular movies exclude genre 16 (animation)
          return !isAnimation;
        }
        if (targetCat === 'tv') {
          return !isJapaneseAnime;
        }
        if (targetCat === 'anime') {
          // Accepts animation series (16); Japanese anime is prioritized when ordering
          return feed === 'japanese_only' ? isJapaneseAnime : isAnimation;
        }
        if (targetCat === 'dubbed') {
          return isAnimation && lang !== 'ja';
        }
        return true;
      };

      const mapTmdbItems = (
        arItems: Record<string, unknown>[],
        enItems: Record<string, unknown>[],
        forcedType: 'movie' | 'tv'
      ): DiscoverWorkItem[] => {
        const enMap = new Map<number, Record<string, unknown>>();
        for (const it of enItems) {
          const id = Number(it.id);
          if (id) enMap.set(id, it);
        }
        return arItems
          .map((item) => {
            const id = Number(item.id);
            if (!id) return null;
            const enItem = enMap.get(id);
            const posterPath = (item.poster_path || enItem?.poster_path) as string | undefined;
            const backdropPath = (item.backdrop_path || enItem?.backdrop_path) as string | undefined;
            const posterUrl = tmdbImageUrl(posterPath, 'w500');
            if (!posterUrl) return null;
            const title = String(item.title || item.name || enItem?.title || enItem?.name || '').trim();
            if (!title) return null;
            const originalTitle = String(
              item.original_title ||
                item.original_name ||
                enItem?.title ||
                enItem?.name ||
                title
            ).trim();
            const overview = String(item.overview || enItem?.overview || '').trim();
            const genreIds = Array.isArray(item.genre_ids)
              ? (item.genre_ids as number[])
              : Array.isArray(enItem?.genre_ids)
              ? (enItem?.genre_ids as number[])
              : [];
            const numericGenreIds = genreIds.map((gid) => Number(gid)).filter((n) => Number.isFinite(n));
            const genres = numericGenreIds
              .map((gid) => TMDB_GENRE_AR_MAP[gid])
              .filter((g): g is string => Boolean(g))
              .slice(0, 4);
            const originalLanguage = String(
              item.original_language || enItem?.original_language || ''
            )
              .trim()
              .toLowerCase();

            return {
              externalId: String(id),
              tmdbId: id,
              mediaType: forcedType,
              source: 'tmdb' as const,
              title,
              originalTitle,
              overview,
              posterUrl,
              backdropUrl: tmdbImageUrl(backdropPath, 'w1280') || posterUrl,
              releaseDate: String(
                item.release_date ||
                  item.first_air_date ||
                  enItem?.release_date ||
                  enItem?.first_air_date ||
                  ''
              ),
              voteAverage: Number(Number(item.vote_average || enItem?.vote_average || 0).toFixed(1)),
              genres,
              genreIds: numericGenreIds,
              originalLanguage,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
      };

      const fetchSingleTmdbPage = async (
        endpoint: string,
        params: Record<string, string>
      ): Promise<{ items: DiscoverWorkItem[]; totalPages: number }> => {
        const [arRes, enRes] = await Promise.all([
          fetchTmdbJson<{ results?: Record<string, unknown>[]; total_pages?: number }>(endpoint, {
            ...params,
            language: 'ar',
          }),
          fetchTmdbJson<{ results?: Record<string, unknown>[]; total_pages?: number }>(endpoint, {
            ...params,
            language: 'en-US',
          }),
        ]);
        const arList = arRes?.results?.length ? arRes.results : enRes?.results || [];
        const enList = enRes?.results || [];
        const mapped = mapTmdbItems(arList, enList, targetMediaType);
        const filtered = mapped.filter((it) =>
          matchesStrictCategory(category, it.originalLanguage || '', it.genreIds || [])
        );
        const totalPages = Math.max(
          1,
          Math.min(500, Number(arRes?.total_pages || enRes?.total_pages || 1))
        );
        return { items: filtered, totalPages };
      };

      const runWithConcurrency = async <T>(
        tasks: Array<() => Promise<T>>,
        concurrency: number
      ): Promise<T[]> => {
        const results: T[] = new Array(tasks.length);
        let cursor = 0;
        const worker = async () => {
          while (cursor < tasks.length) {
            const idx = cursor++;
            results[idx] = await tasks[idx]();
          }
        };
        const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
        await Promise.all(workers);
        return results;
      };

      const fetchTmdbDiscover = async (): Promise<{ items: DiscoverWorkItem[]; totalPages: number }> => {
        if (!tmdbConfigured) return { items: [], totalPages: 1 };

        // Direct IMDb ID lookup (single focused request)
        if (rawQuery && /^tt\d{5,}$/i.test(rawQuery)) {
          const findRes = await fetchTmdbJson<{
            movie_results?: Record<string, unknown>[];
            tv_results?: Record<string, unknown>[];
          }>(`/find/${encodeURIComponent(rawQuery)}`, {
            external_source: 'imdb_id',
            language: 'ar',
          });
          const rawMatches = isMovieCat
            ? mapTmdbItems(findRes?.movie_results || [], [], 'movie')
            : mapTmdbItems(findRes?.tv_results || [], [], 'tv');
          const filteredMatches = rawMatches.filter((it) =>
            matchesStrictCategory(category, it.originalLanguage || '', it.genreIds || [])
          );
          return { items: filteredMatches, totalPages: 1 };
        }

        const pageRequests: Array<{ endpoint: string; params: Record<string, string>; priority: number }> = [];

        for (let offset = 0; offset < pagesCount; offset++) {
          const p = startPage + offset;
          const baseParams: Record<string, string> = {
            page: String(p),
            include_adult: 'false',
          };

          if (rawQuery) {
            pageRequests.push({
              endpoint: isMovieCat ? '/search/movie' : '/search/tv',
              params: {
                ...baseParams,
                query: cleanTitleForTmdbSearch(rawQuery) || rawQuery,
              },
              priority: offset,
            });
          } else if (category === 'anime') {
            // Primary stream: Japanese anime with_genres=16 + ja
            const jaParams: Record<string, string> = {
              ...baseParams,
              with_genres: '16',
              with_original_language: 'ja',
              sort_by:
                feed === 'top_rated'
                  ? 'vote_average.desc'
                  : feed === 'upcoming'
                  ? 'first_air_date.desc'
                  : 'popularity.desc',
            };
            if (feed === 'top_rated') jaParams['vote_count.gte'] = '120';
            else if (feed === 'upcoming') jaParams['vote_count.gte'] = '10';

            pageRequests.push({
              endpoint: '/discover/tv',
              params: jaParams,
              priority: offset,
            });

            // Complement on first 2 batch pages when not locked to japanese_only (all_animation / broad filter)
            if (feed !== 'japanese_only' && offset < 2) {
              const broadAnimParams: Record<string, string> = {
                ...baseParams,
                with_genres: '16',
                sort_by: feed === 'top_rated' ? 'vote_average.desc' : 'popularity.desc',
              };
              if (feed === 'top_rated') broadAnimParams['vote_count.gte'] = '120';
              pageRequests.push({
                endpoint: '/discover/tv',
                params: broadAnimParams,
                priority: 100 + offset,
              });
            }
          } else if (category === 'dubbed') {
            const dubbedParams: Record<string, string> = {
              ...baseParams,
              with_genres: '16',
              sort_by:
                feed === 'top_rated'
                  ? 'vote_average.desc'
                  : feed === 'upcoming'
                  ? 'first_air_date.desc'
                  : 'popularity.desc',
            };
            if (feed === 'top_rated') dubbedParams['vote_count.gte'] = '120';
            else if (feed === 'upcoming') dubbedParams['vote_count.gte'] = '10';
            pageRequests.push({
              endpoint: '/discover/tv',
              params: dubbedParams,
              priority: offset,
            });
          } else if (isAnimationMoviesCat) {
            // Animation Movies: strictly /discover/movie with_genres=16
            const animMovieParams: Record<string, string> = {
              ...baseParams,
              with_genres: '16',
              sort_by:
                feed === 'top_rated'
                  ? 'vote_average.desc'
                  : feed === 'upcoming' || feed === 'latest'
                  ? 'primary_release_date.desc'
                  : 'popularity.desc',
            };
            if (feed === 'top_rated') animMovieParams['vote_count.gte'] = '120';
            else if (feed === 'upcoming' || feed === 'latest') animMovieParams['vote_count.gte'] = '15';
            else if (feed === 'trending') animMovieParams['vote_count.gte'] = '40';
            pageRequests.push({
              endpoint: '/discover/movie',
              params: animMovieParams,
              priority: offset,
            });
          } else if (isMovieCat) {
            // Regular Movies: strictly separated from genre 16 via without_genres=16 + /movie/* routes
            if (feed === 'trending') {
              pageRequests.push({ endpoint: '/trending/movie/week', params: baseParams, priority: offset });
            } else if (feed === 'top_rated') {
              pageRequests.push({ endpoint: '/movie/top_rated', params: baseParams, priority: offset });
            } else if (feed === 'upcoming') {
              pageRequests.push({ endpoint: '/movie/upcoming', params: baseParams, priority: offset });
            } else {
              pageRequests.push({
                endpoint: '/discover/movie',
                params: {
                  ...baseParams,
                  without_genres: '16',
                  sort_by: 'popularity.desc',
                  'vote_count.gte': '40',
                },
                priority: offset,
              });
              if (offset < 2) {
                pageRequests.push({ endpoint: '/movie/popular', params: baseParams, priority: 100 + offset });
              }
            }
          } else {
            // TV Series: aggregates /tv/popular + /tv/top_rated + /discover/tv (without_genres=16)
            if (feed === 'trending') {
              pageRequests.push({ endpoint: '/trending/tv/week', params: baseParams, priority: offset });
              if (offset < 2) {
                pageRequests.push({
                  endpoint: '/discover/tv',
                  params: {
                    ...baseParams,
                    without_genres: '16',
                    sort_by: 'popularity.desc',
                    'vote_count.gte': '25',
                  },
                  priority: 100 + offset,
                });
              }
            } else if (feed === 'top_rated') {
              pageRequests.push({ endpoint: '/tv/top_rated', params: baseParams, priority: offset });
              if (offset < 2) {
                pageRequests.push({
                  endpoint: '/discover/tv',
                  params: {
                    ...baseParams,
                    without_genres: '16',
                    sort_by: 'vote_average.desc',
                    'vote_count.gte': '200',
                  },
                  priority: 100 + offset,
                });
              }
            } else if (feed === 'upcoming') {
              pageRequests.push({ endpoint: '/tv/on_the_air', params: baseParams, priority: offset });
            } else {
              // 'popular' or 'all': rich mix across /tv/popular, /discover/tv, and /tv/top_rated
              pageRequests.push({ endpoint: '/tv/popular', params: baseParams, priority: offset });
              if (offset < 3) {
                pageRequests.push({
                  endpoint: '/discover/tv',
                  params: {
                    ...baseParams,
                    without_genres: '16',
                    sort_by: 'popularity.desc',
                    'vote_count.gte': '35',
                  },
                  priority: 100 + offset,
                });
              }
              if (offset < 2) {
                pageRequests.push({ endpoint: '/tv/top_rated', params: baseParams, priority: 200 + offset });
              }
            }
          }
        }

        const settled = await runWithConcurrency(
          pageRequests.map((reqSpec) => async () => ({
            priority: reqSpec.priority,
            ...(await fetchSingleTmdbPage(reqSpec.endpoint, reqSpec.params)),
          })),
          8
        );

        settled.sort((a, b) => a.priority - b.priority);
        const aggregatedItems: DiscoverWorkItem[] = [];
        let maxTotalPages = 1;
        for (const chunk of settled) {
          aggregatedItems.push(...chunk.items);
          if (chunk.totalPages > maxTotalPages) maxTotalPages = chunk.totalPages;
        }
        return { items: aggregatedItems, totalPages: maxTotalPages };
      };

      const fetchAnilistDiscover = async (): Promise<DiscoverWorkItem[]> => {
        // Strictly restrict AniList (Japanese anime) to the anime section only
        if (category !== 'anime') return [];
        try {
          const gqlQuery = rawQuery
            ? `query ($search: String, $page: Int, $formatIn: [MediaFormat]) {
                Page(page: $page, perPage: 20) {
                  media(search: $search, type: ANIME, format_in: $formatIn, isAdult: false, sort: [POPULARITY_DESC]) {
                    id title { romaji english native } description(asHtml: false)
                    coverImage { extraLarge large } bannerImage averageScore
                    seasonYear episodes genres format
                  }
                }
              }`
            : `query ($page: Int, $sort: [MediaSort], $formatIn: [MediaFormat]) {
                Page(page: $page, perPage: 20) {
                  media(type: ANIME, format_in: $formatIn, isAdult: false, sort: $sort) {
                    id title { romaji english native } description(asHtml: false)
                    coverImage { extraLarge large } bannerImage averageScore
                    seasonYear episodes genres format
                  }
                }
              }`;
          const sortKey =
            feed === 'top_rated'
              ? ['SCORE_DESC']
              : feed === 'trending'
              ? ['TRENDING_DESC']
              : ['POPULARITY_DESC'];
          const variables = rawQuery
            ? {
                search: rawQuery,
                page: startPage,
                formatIn: isMovieCat ? ['MOVIE'] : ['TV', 'ONA', 'OVA'],
              }
            : {
                page: startPage,
                sort: sortKey,
                formatIn: isMovieCat ? ['MOVIE'] : ['TV', 'ONA'],
              };
          const alRes = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ query: gqlQuery, variables }),
            signal: AbortSignal.timeout(4500),
          });
          if (!alRes.ok) return [];
          const alJson = (await alRes.json()) as {
            data?: { Page?: { media?: Record<string, any>[] } };
          };
          const list = alJson.data?.Page?.media || [];
          return list
            .map((m): DiscoverWorkItem | null => {
              const titleObj = m.title || {};
              const title = String(titleObj.english || titleObj.romaji || titleObj.native || '').trim();
              const posterUrl = String(m.coverImage?.extraLarge || m.coverImage?.large || '');
              if (!title || !posterUrl) return null;
              const desc = String(m.description || '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              return {
                externalId: `al-${m.id}`,
                mediaType: m.format === 'MOVIE' ? 'movie' : 'tv',
                source: 'anilist',
                title,
                originalTitle: String(titleObj.romaji || titleObj.native || title),
                overview: desc.slice(0, 600),
                posterUrl,
                backdropUrl: String(m.bannerImage || posterUrl),
                releaseDate: m.seasonYear ? String(m.seasonYear) : '',
                voteAverage:
                  typeof m.averageScore === 'number'
                    ? Number((m.averageScore / 10).toFixed(1))
                    : 0,
                genres: Array.isArray(m.genres) ? (m.genres as string[]).slice(0, 4) : ['أنمي'],
                originalLanguage: 'ja',
                episodesCount: typeof m.episodes === 'number' ? m.episodes : undefined,
              };
            })
            .filter((x): x is DiscoverWorkItem => Boolean(x));
        } catch {
          return [];
        }
      };

      const fetchKitsuDiscover = async (): Promise<DiscoverWorkItem[]> => {
        if (category !== 'anime') return [];
        try {
          const offset = (startPage - 1) * 12;
          const kitsuUrl = rawQuery
            ? `${KITSU_API_BASE}/anime?filter[text]=${encodeURIComponent(rawQuery)}&page[limit]=10`
            : `${KITSU_API_BASE}/anime?sort=${
                feed === 'top_rated' ? '-averageRating' : '-userCount'
              }&page[limit]=10&page[offset]=${offset}`;
          const kRes = await fetch(kitsuUrl, {
            headers: { Accept: 'application/vnd.api+json' },
            signal: AbortSignal.timeout(4000),
          });
          if (!kRes.ok) return [];
          const kJson = (await kRes.json()) as { data?: Record<string, any>[] };
          return (kJson.data || [])
            .map((item): DiscoverWorkItem | null => {
              const attrs = item.attributes || {};
              const title = String(attrs.canonicalTitle || attrs.titles?.en || '').trim();
              const posterUrl = String(
                attrs.posterImage?.large || attrs.posterImage?.medium || ''
              );
              if (!title || !posterUrl) return null;
              const rawRating = Number(attrs.averageRating || 0);
              return {
                externalId: `kt-${item.id}`,
                mediaType: attrs.subtype === 'movie' ? 'movie' : 'tv',
                source: 'kitsu',
                title,
                originalTitle: String(attrs.titles?.en_jp || attrs.canonicalTitle || title),
                overview: String(attrs.synopsis || '').slice(0, 600),
                posterUrl,
                backdropUrl: String(attrs.coverImage?.large || posterUrl),
                releaseDate: String(attrs.startDate || '').slice(0, 4),
                voteAverage: rawRating > 0 ? Number((rawRating / 10).toFixed(1)) : 0,
                genres: ['أنمي'],
                originalLanguage: 'ja',
                episodesCount: typeof attrs.episodeCount === 'number' ? attrs.episodeCount : undefined,
              };
            })
            .filter((x): x is DiscoverWorkItem => Boolean(x));
        } catch {
          return [];
        }
      };

      const fetchOmdbDiscover = async (): Promise<DiscoverWorkItem[]> => {
        if (!omdbKey || !rawQuery) return [];
        try {
          const isImdb = /^tt\d{5,}$/i.test(rawQuery);
          const url = isImdb
            ? `https://www.omdbapi.com/?i=${encodeURIComponent(rawQuery)}&apikey=${encodeURIComponent(omdbKey)}`
            : `https://www.omdbapi.com/?s=${encodeURIComponent(rawQuery)}&type=${
                isMovieCat ? 'movie' : 'series'
              }&apikey=${encodeURIComponent(omdbKey)}`;
          const oRes = await fetch(url, { signal: AbortSignal.timeout(3500) });
          if (!oRes.ok) return [];
          const oJson = (await oRes.json()) as Record<string, any>;
          if (oJson.Response === 'False') return [];
          const list: Record<string, any>[] = Array.isArray(oJson.Search)
            ? oJson.Search.slice(0, 6)
            : oJson.Title
            ? [oJson]
            : [];
          return list
            .map((m): DiscoverWorkItem | null => {
              const title = String(m.Title || '').trim();
              const poster = String(m.Poster || '');
              if (!title || !poster || poster === 'N/A') return null;
              return {
                externalId: `omdb-${m.imdbID || title}`,
                imdbId: m.imdbID ? String(m.imdbID) : undefined,
                mediaType: m.Type === 'series' ? 'tv' : 'movie',
                source: 'omdb',
                title,
                originalTitle: title,
                overview: String(m.Plot && m.Plot !== 'N/A' ? m.Plot : ''),
                posterUrl: poster,
                backdropUrl: poster,
                releaseDate: String(m.Year || ''),
                voteAverage:
                  m.imdbRating && !Number.isNaN(Number(m.imdbRating))
                    ? Number(m.imdbRating)
                    : 0,
                genres: m.Genre && m.Genre !== 'N/A' ? String(m.Genre).split(',').map((s: string) => s.trim()) : [],
              };
            })
            .filter((x): x is DiscoverWorkItem => Boolean(x));
        } catch {
          return [];
        }
      };

      const [tmdbOut, alItems, ktItems, omdbItems] = await Promise.all([
        fetchTmdbDiscover(),
        fetchAnilistDiscover(),
        fetchKitsuDiscover(),
        fetchOmdbDiscover(),
      ]);

      // Merge & deduplicate strictly by TMDB ID first, then normalized title
      const seenTmdbIds = new Set<string>();
      const seenKeys = new Set<string>();
      const merged: DiscoverWorkItem[] = [];
      for (const item of [...tmdbOut.items, ...alItems, ...ktItems, ...omdbItems]) {
        if (item.tmdbId) {
          const idKey = `tmdb:${item.mediaType}:${item.tmdbId}`;
          if (seenTmdbIds.has(idKey)) continue;
          seenTmdbIds.add(idKey);
        }
        const key = `${item.mediaType}:${item.originalTitle.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '')}`;
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        merged.push(item);
      }

      // Prioritize Japanese anime items first when category === 'anime'
      if (category === 'anime') {
        merged.sort((a, b) => {
          const aJa = a.originalLanguage === 'ja' ? 1 : 0;
          const bJa = b.originalLanguage === 'ja' ? 1 : 0;
          return bJa - aJa;
        });
      }

      // If upstream returned nothing temporarily, fall back to stale cache entry (never wipe lists)
      const staleFallback = getStaleFallback();
      if (merged.length === 0 && staleFallback) {
        res.json({ ...staleFallback.payload, cached: true, stale: true });
        return;
      }

      const nextPage = startPage + pagesCount;
      const payload = {
        ok: true,
        configured: tmdbConfigured,
        sourcesAvailable: {
          tmdb: tmdbConfigured,
          omdb: Boolean(omdbKey),
          anilist: true,
          kitsu: true,
        },
        page: startPage,
        pagesFetched: pagesCount,
        nextPage,
        totalPages: tmdbOut.totalPages,
        hasMore: nextPage <= tmdbOut.totalPages,
        totalResults: merged.length,
        results: merged,
      };

      if (merged.length > 0) {
        const now = Date.now();
        tmdbDiscoverCache.set(cacheKey, {
          expiresAt: now + TMDB_DISCOVER_CACHE_TTL_MS,
          savedAt: now,
          payload,
        });
        writeTmdbDiscoverCacheToDisk();
      }

      res.json(payload);
    } catch (err) {
      if (!isTimeoutOrTransientFetchError(err)) {
        console.error('API discover error:', err);
      } else {
        console.warn('API discover timed out; returning fallback response.');
      }
      const staleFallback = getStaleFallback();
      if (staleFallback) {
        res.json({ ...staleFallback.payload, cached: true, stale: true });
        return;
      }
      res.json({
        ok: true,
        configured: Boolean(getTmdbApiKey()),
        results: [],
        totalResults: 0,
        totalPages: 1,
        hasMore: false,
        degraded: true,
      });
    }
  });

  // Internet Archive (archive.org) Full Playable Video Discover & Episode MP4 Resolver (Free, Zero Key)
  const archiveSearchCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const archiveItemCache = new Map<string, { expiresAt: number; payload: any }>();

  const ARCHIVE_AR_ALIAS_MAP: Array<[RegExp, string]> = [
    [/ناروتو/i, 'Naruto'],
    [/ون\s*بيس/i, 'One Piece'],
    [/دراغون\s*بول|غوغو/i, 'Dragon Ball'],
    [/مذكرة\s*الموت|ديث\s*نوت/i, 'Death Note'],
    [/سبايدر\s*مان|الرجل\s*العنكبوت/i, 'Spider-Man'],
    [/بات\s*مان|الرجل\s*الوطواط/i, 'Batman'],
    [/أفاتار|افاتار/i, 'Avatar Last Airbender'],
    [/وقت\s*المغامرة/i, 'Adventure Time'],
    [/كونان|المحقق\s*كونان/i, 'Detective Conan'],
    [/بوكيمون/i, 'Pokemon'],
    [/توم\s*(?:و|&)\s*جيري/i, 'Tom and Jerry'],
    [/هجوم\s*العمالقة/i, 'Attack on Titan'],
    [/بليتش/i, 'Bleach'],
    [/بن\s*10|بين\s*10/i, 'Ben 10'],
    [/غامبول/i, 'Gumball'],
    [/سبونج\s*بوب/i, 'SpongeBob'],
    [/لوفي/i, 'One Piece'],
    [/صراع\s*العروش/i, 'Game of Thrones'],
    [/آل\s*التنين/i, 'House of the Dragon'],
  ];

  const resolveArchiveItemPayload = async (identifier: string, timeoutMs = 8000) => {
    const cached = archiveItemCache.get(identifier);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }

    const metaRes = await fetch(
      `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
      { signal: AbortSignal.timeout(timeoutMs) }
    );
    if (!metaRes.ok) return null;

    const metaJson = (await metaRes.json()) as {
      metadata?: Record<string, any>;
      files?: Record<string, any>[];
    };
    const meta = metaJson.metadata || {};
    const files = Array.isArray(metaJson.files) ? metaJson.files : [];

    const formatLen = (rawLen: unknown): string => {
      const secs = Number(rawLen);
      if (!Number.isFinite(secs) || secs <= 0) return '22:00';
      const total = Math.round(secs);
      const hrs = Math.floor(total / 3600);
      const mins = Math.floor((total % 3600) / 60);
      const s = total % 60;
      if (hrs > 0) {
        return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
      return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const rawMp4s = files.filter((f) => {
      const name = String(f.name || '');
      if (!/\.(mp4|m4v|webm)$/i.test(name)) return false;
      if (name.startsWith('__')) return false;
      return true;
    });

    // Prefer primary MP4 over *_512kb.mp4 / *.ia.mp4 derivative, while preserving _512kb backup URL
    const byStem = new Map<
      string,
      { primary: Record<string, any>; backup?: Record<string, any> }
    >();
    for (const f of rawMp4s) {
      const name = String(f.name || '');
      const stem = name
        .replace(/_512kb\.(mp4|m4v|webm)$/i, '')
        .replace(/\.ia\.(mp4|m4v|webm)$/i, '')
        .replace(/\.(mp4|m4v|webm)$/i, '')
        .toLowerCase();
      const existing = byStem.get(stem);
      const isDerivative = /(_512kb|\.ia)\.(mp4|m4v|webm)$/i.test(name);
      if (!existing) {
        byStem.set(stem, { primary: f });
      } else {
        const existingDerivative = /(_512kb|\.ia)\.(mp4|m4v|webm)$/i.test(
          String(existing.primary.name)
        );
        if (existingDerivative && !isDerivative) {
          byStem.set(stem, { primary: f, backup: existing.primary });
        } else if (!existingDerivative && isDerivative && !existing.backup) {
          byStem.set(stem, { primary: existing.primary, backup: f });
        }
      }
    }

    const sortedVideos = Array.from(byStem.values())
      .sort((a, b) =>
        String(a.primary.name || '').localeCompare(String(b.primary.name || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      )
      .slice(0, 150);

    const buildArchiveUrl = (fileName: string) => {
      const encodedPath = fileName
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;
    };

    const episodes = sortedVideos.map(({ primary: f, backup }, idx) => {
      const fileName = String(f.name || '');
      const cleanEpName = fileName
        .split('/')
        .pop()!
        .replace(/\.(mp4|m4v|webm)$/i, '')
        .replace(/[_]+/g, ' ')
        .trim();
      return {
        episodeNumber: idx + 1,
        title: String(f.title || cleanEpName || `الحلقة ${idx + 1}`).trim(),
        duration: formatLen(f.length),
        videoUrl: buildArchiveUrl(fileName),
        ...(backup?.name ? { backupVideoUrl: buildArchiveUrl(String(backup.name)) } : {}),
        fileName,
        sizeBytes: Number(f.size || 0),
      };
    });

    const rawDesc = Array.isArray(meta.description)
      ? String(meta.description[0] || '')
      : String(meta.description || '');
    const payload = {
      ok: true,
      identifier,
      title: String(meta.title || identifier).trim(),
      description: rawDesc
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1000),
      year: meta.year ? String(meta.year) : '',
      posterUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      episodesCount: episodes.length,
      episodes,
    };

    if (archiveItemCache.size > 200) archiveItemCache.clear();
    archiveItemCache.set(identifier, {
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      payload,
    });
    return payload;
  };

  app.get('/api/archive/discover', async (req, res) => {
    try {
      const category = String(req.query.category || 'movie').trim();
      const rawInputQuery = String(req.query.query || '').trim();
      const page = Math.min(10, Math.max(1, Number(req.query.page) || 1));

      let effectiveQuery = rawInputQuery;
      for (const [rx, enName] of ARCHIVE_AR_ALIAS_MAP) {
        if (rx.test(effectiveQuery)) {
          effectiveQuery = enName;
          break;
        }
      }

      const cacheKey = `${category}:${effectiveQuery.toLowerCase()}:p${page}`;
      const cached = archiveSearchCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }

      const noiseExclusions =
        '-title:capcut -title:template -title:yarichin -title:ecchi -title:hentai -title:trailer -title:speedrun -collection:tvarchive -collection:911 -collection:videogame_longplays';

      let qExpr = `mediatype:movies ${noiseExclusions}`;
      if (effectiveQuery) {
        const safeQ = effectiveQuery.replace(/["()]/g, ' ').trim();
        qExpr += safeQ.includes(' ')
          ? ` AND title:"${safeQ}"`
          : ` AND (title:${safeQ}* OR title:"${safeQ}")`;
      } else if (category === 'anime') {
        qExpr +=
          ' AND (title:"Death Note" OR title:"Naruto" OR title:"Dragon Ball" OR title:"Pokemon" OR title:"Digimon" OR subject:"anime")';
      } else if (category === 'dubbed') {
        qExpr +=
          ' AND (subject:"animationandcartoons" OR subject:"cartoons" OR title:"Spider-Man: The Animated" OR title:"Popeye" OR title:"Tom and Jerry")';
      } else if (category === 'tv') {
        qExpr +=
          ' AND (subject:"classic_tv" OR subject:"television" OR title:"Complete Series" OR title:"Animated Series")';
      } else {
        qExpr += ' AND (subject:"feature_films" OR subject:"sci-fi")';
      }

      const url = new URL('https://archive.org/advancedsearch.php');
      url.searchParams.set('q', qExpr);
      url.searchParams.append('fl[]', 'identifier');
      url.searchParams.append('fl[]', 'title');
      url.searchParams.append('fl[]', 'description');
      url.searchParams.append('fl[]', 'year');
      url.searchParams.append('fl[]', 'downloads');
      url.searchParams.append('fl[]', 'runtime');
      url.searchParams.append('sort[]', 'downloads desc');
      url.searchParams.set('rows', '24');
      url.searchParams.set('page', String(page));
      url.searchParams.set('output', 'json');

      const arRes = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
      if (!arRes.ok) {
        res.json({ ok: false, results: [], page, totalPages: 1 });
        return;
      }
      const arJson = (await arRes.json()) as {
        response?: { numFound?: number; docs?: Record<string, any>[] };
      };
      const numFound = Number(arJson.response?.numFound || 0);
      const totalPages = Math.min(10, Math.max(1, Math.ceil(numFound / 24)));

      const badTitleRx =
        /\b(capcut|template|speedrun|walkthrough|longplay|yarichin|hentai|ecchi|harem|commercials|100%\s*w\/)\b/i;

      const candidates = (arJson.response?.docs || [])
        .map((d) => {
          const identifier = String(d.identifier || '').trim();
          const title = String(d.title || identifier).trim();
          if (!identifier || !title || badTitleRx.test(title)) return null;
          const desc = Array.isArray(d.description)
            ? String(d.description[0] || '')
            : String(d.description || '');
          const cleanDesc = desc
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 500);
          return {
            identifier,
            title,
            description: cleanDesc,
            year: d.year ? String(d.year) : '',
            downloads: Number(d.downloads || 0),
            runtime: d.runtime ? String(d.runtime) : '',
            posterUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 18);

      // Verify & count playable MP4 episodes for each candidate in parallel
      const enrichedResults = await Promise.all(
        candidates.map(async (item) => {
          try {
            const meta = await resolveArchiveItemPayload(item.identifier, 3500);
            if (!meta || !meta.episodesCount || meta.episodesCount <= 0) return null;
            return {
              ...item,
              episodesCount: Number(meta.episodesCount),
            };
          } catch {
            return null;
          }
        })
      );

      const docs = enrichedResults
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 14);

      const payload = { ok: true, results: docs, page, totalPages };
      if (archiveSearchCache.size > 120) archiveSearchCache.clear();
      archiveSearchCache.set(cacheKey, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        payload,
      });
      res.json(payload);
    } catch (err) {
      console.error('Archive.org discover error:', err);
      res.json({ ok: false, results: [], page: 1, totalPages: 1 });
    }
  });

  app.get('/api/archive/item/:identifier', async (req, res) => {
    try {
      const identifier = String(req.params.identifier || '').trim();
      if (!identifier) {
        res.status(400).json({ ok: false, error: 'Missing identifier' });
        return;
      }
      const payload = await resolveArchiveItemPayload(identifier, 8000);
      if (!payload) {
        res.status(404).json({ ok: false, error: 'Archive item not found' });
        return;
      }
      res.json(payload);
    } catch (err) {
      console.error('Archive.org item error:', err);
      res.status(502).json({ ok: false, error: 'Failed to inspect Archive item' });
    }
  });

  // Save manual TMDB binding for a series/movie ID (admin-only)
  app.post('/api/tmdb/mapping', adminMutationLimiter, async (req, res) => {
    try {
      const admin = await verifyFirebaseAdminBearerToken(req);
      if (!admin) {
        res.status(403).json({ ok: false, error: 'Admin verification required' });
        return;
      }

      const seriesId = String(req.body?.seriesId || '').trim();
      const tmdbId = Number(req.body?.tmdbId || 0);
      const mediaType = req.body?.mediaType === 'movie' ? 'movie' : 'tv';
      const title = String(req.body?.title || '').trim().slice(0, 200);

      if (!ADMIN_ROUTE_ID_REGEX.test(seriesId) || !Number.isInteger(tmdbId) || tmdbId <= 0 || tmdbId > 100000000) {
        res.status(400).json({ ok: false, error: 'Invalid TMDB mapping payload' });
        return;
      }

      const mappings = readTmdbMappingsFromDisk();
      mappings[seriesId] = {
        tmdbId,
        mediaType,
        ...(title ? { title } : {}),
        updatedAt: new Date().toISOString(),
      };
      writeTmdbMappingsToDisk(mappings);

      for (const k of tmdbEnrichCache.keys()) {
        if (k.startsWith(`${mediaType}:${tmdbId}:`)) {
          tmdbEnrichCache.delete(k);
        }
      }

      res.json({ ok: true, mapping: mappings[seriesId] });
    } catch (err) {
      console.error('TMDB mapping save error:', err);
      res.status(500).json({ ok: false, error: 'Failed to save TMDB mapping' });
    }
  });

  // Enrich series/movie + season episodes + cast from TMDB (Arabic with English fallback)
  app.get('/api/tmdb/enrich', async (req, res) => {
    try {
      if (!getTmdbApiKey()) {
        res.json({ ok: true, configured: false });
        return;
      }

      const seriesId = String(req.query.seriesId || '').trim();
      const category = String(req.query.category || '').trim();
      const rawTitle = String(req.query.title || '').trim();
      const rawOriginalTitle = String(req.query.originalTitle || '').trim();
      const seasonNumber = Math.max(1, Number(req.query.seasonNumber) || 1);
      const explicitTmdbId = Number(req.query.tmdbId || 0);
      const explicitType =
        req.query.mediaType === 'movie' || req.query.mediaType === 'tv'
          ? (req.query.mediaType as 'tv' | 'movie')
          : null;

      let resolvedTmdbId = explicitTmdbId > 0 ? explicitTmdbId : 0;
      let resolvedMediaType: 'tv' | 'movie' =
        explicitType || (category === 'movie' ? 'movie' : 'tv');

      if (!resolvedTmdbId && seriesId) {
        const importedMatch = seriesId.match(/^cw-(?:movie|tv|anime|dubbed)-tmdb-(\d+)$/i);
        const savedMappings = readTmdbMappingsFromDisk();
        const saved = savedMappings[seriesId];
        if (saved?.tmdbId) {
          resolvedTmdbId = saved.tmdbId;
          resolvedMediaType = saved.mediaType;
        } else if (importedMatch) {
          resolvedTmdbId = Number(importedMatch[1]);
          resolvedMediaType = seriesId.startsWith('cw-movie-') ? 'movie' : 'tv';
        } else if (BUILTIN_TMDB_MAP[seriesId]) {
          resolvedTmdbId = BUILTIN_TMDB_MAP[seriesId].tmdbId;
          resolvedMediaType = BUILTIN_TMDB_MAP[seriesId].mediaType;
        }
      }

      const discoverTmdbIdByTitle = async (targetType: 'tv' | 'movie'): Promise<number> => {
        const candidates = [
          cleanTitleForTmdbSearch(rawOriginalTitle),
          cleanTitleForTmdbSearch(rawTitle),
        ].filter(Boolean);

        const searchEndpoint = targetType === 'movie' ? '/search/movie' : '/search/tv';
        for (const q of candidates) {
          const searchJson = await fetchTmdbJson<{ results?: Record<string, unknown>[] }>(
            searchEndpoint,
            { query: q, language: 'en-US', include_adult: 'false' }
          );
          const first = searchJson?.results?.[0];
          if (first && Number(first.id) > 0) {
            const foundId = Number(first.id);
            if (seriesId) {
              const mappings = readTmdbMappingsFromDisk();
              mappings[seriesId] = {
                tmdbId: foundId,
                mediaType: targetType,
                title: String(first.name || first.title || q),
                updatedAt: new Date().toISOString(),
              };
              writeTmdbMappingsToDisk(mappings);
            }
            return foundId;
          }
        }
        return 0;
      };

      // Automatic discovery by originalTitle or title if no ID mapping yet
      if (!resolvedTmdbId) {
        resolvedTmdbId = await discoverTmdbIdByTitle(resolvedMediaType);
      }

      if (!resolvedTmdbId) {
        res.json({ ok: true, configured: true, found: false });
        return;
      }

      const cachedFirst = tmdbEnrichCache.get(`${resolvedMediaType}:${resolvedTmdbId}:s${seasonNumber}`);
      if (cachedFirst && cachedFirst.expiresAt > Date.now()) {
        res.json(cachedFirst.payload);
        return;
      }

      if (resolvedMediaType === 'movie') {
        let [arMovie, enMovie] = await Promise.all([
          fetchTmdbJson<Record<string, unknown>>(`/movie/${resolvedTmdbId}`, {
            language: 'ar',
            append_to_response: 'credits,external_ids',
          }),
          fetchTmdbJson<Record<string, unknown>>(`/movie/${resolvedTmdbId}`, {
            language: 'en-US',
            append_to_response: 'credits,external_ids',
          }),
        ]);

        if (!arMovie && !enMovie && !explicitTmdbId) {
          const fallbackId = await discoverTmdbIdByTitle('movie');
          if (fallbackId && fallbackId !== resolvedTmdbId) {
            resolvedTmdbId = fallbackId;
            [arMovie, enMovie] = await Promise.all([
              fetchTmdbJson<Record<string, unknown>>(`/movie/${resolvedTmdbId}`, {
                language: 'ar',
                append_to_response: 'credits,external_ids',
              }),
              fetchTmdbJson<Record<string, unknown>>(`/movie/${resolvedTmdbId}`, {
                language: 'en-US',
                append_to_response: 'credits,external_ids',
              }),
            ]);
          }
        }

        const base = arMovie || enMovie;
        if (!base) {
          res.json({ ok: true, configured: true, found: false });
          return;
        }

        const creditsObj =
          (base.credits as { cast?: Record<string, unknown>[] } | undefined) ||
          (enMovie?.credits as { cast?: Record<string, unknown>[] } | undefined);

        const cast = (creditsObj?.cast || []).slice(0, 16).map((c) => ({
          id: Number(c.id || 0),
          name: String(c.name || ''),
          character: String(c.character || ''),
          profileUrl: tmdbImageUrl(c.profile_path as string | undefined, 'w185'),
          order: Number(c.order ?? 99),
        }));

        const runtime = Number(base.runtime || enMovie?.runtime || 0);
        const title = String(base.title || enMovie?.title || '').trim();
        const originalTitle = String(base.original_title || enMovie?.original_title || title);
        const overview = String(base.overview || enMovie?.overview || '').trim();
        const releaseDate = String(base.release_date || enMovie?.release_date || '');
        const imdbId = String(
          (base.external_ids as { imdb_id?: string } | undefined)?.imdb_id ||
            (enMovie?.external_ids as { imdb_id?: string } | undefined)?.imdb_id ||
            base.imdb_id ||
            enMovie?.imdb_id ||
            ''
        ).trim();

        const isAnimeMovie =
          category === 'anime' ||
          String(base.original_language || enMovie?.original_language || '') === 'ja';

        const [omdbRes, jikanRes, kitsuRes] = await Promise.allSettled([
          fetchOmdbWorkAndSeason({
            imdbId: imdbId || undefined,
            title: String(enMovie?.title || originalTitle || rawOriginalTitle),
            mediaType: 'movie',
          }),
          isAnimeMovie
            ? fetchJikanAnimeExtras({
                seriesId,
                searchTitles: [String(enMovie?.title || ''), originalTitle, rawOriginalTitle],
              })
            : Promise.resolve(null),
          isAnimeMovie
            ? fetchKitsuAnimeExtras({
                searchTitles: [String(enMovie?.title || ''), originalTitle, rawOriginalTitle],
              })
            : Promise.resolve(null),
        ]);

        const omdbData = omdbRes.status === 'fulfilled' ? omdbRes.value : null;
        const jikanData = jikanRes.status === 'fulfilled' ? jikanRes.value : null;
        const kitsuData = kitsuRes.status === 'fulfilled' ? kitsuRes.value : null;
        const sourcesUsed: ('tmdb' | 'omdb' | 'jikan' | 'tvmaze' | 'kitsu')[] = ['tmdb'];
        if (omdbData) sourcesUsed.push('omdb');
        if (jikanData) sourcesUsed.push('jikan');
        if (kitsuData) sourcesUsed.push('kitsu');

        const tmdbRating = Number(Number(base.vote_average || enMovie?.vote_average || 0).toFixed(1));

        const payload = {
          ok: true,
          configured: true,
          found: true,
          tmdbId: resolvedTmdbId,
          imdbId: omdbData?.imdbId || imdbId || undefined,
          mediaType: 'movie' as const,
          title,
          originalTitle,
          overview,
          posterUrl: tmdbImageUrl((base.poster_path || enMovie?.poster_path) as string | undefined, 'w500'),
          backdropUrl: tmdbImageUrl(
            (base.backdrop_path || enMovie?.backdrop_path) as string | undefined,
            'w1280'
          ),
          rating: tmdbRating,
          releaseDate,
          genres: Array.isArray(base.genres)
            ? (base.genres as { name?: string }[]).map((g) => String(g.name || '')).filter(Boolean)
            : [],
          genreIds: Array.isArray(base.genres)
            ? (base.genres as { id?: number }[]).map((g) => Number(g.id)).filter((n) => Number.isFinite(n))
            : [],
          originalLanguage: String(base.original_language || enMovie?.original_language || '').trim().toLowerCase(),
          seasonsCount: 1,
          cast,
          sourcesUsed,
          externalRatings: {
            tmdb: tmdbRating || undefined,
            imdb: omdbData?.imdbRating,
            imdbVotes: omdbData?.imdbVotes,
            rottenTomatoes: omdbData?.rottenTomatoes,
            metascore: omdbData?.metascore,
            rated: omdbData?.rated || jikanData?.rating,
            awards: omdbData?.awards,
            malScore: jikanData?.malScore,
            malRank: jikanData?.malRank,
            malScoredBy: jikanData?.malScoredBy,
            malId: jikanData?.malId,
            studios: jikanData?.studios,
            kitsuScore: kitsuData?.kitsuScore,
            kitsuRank: kitsuData?.kitsuRank,
          },
          ...(jikanData ? { animeExtras: jikanData } : {}),
          episodes: [
            {
              episodeNumber: 1,
              seasonNumber: 1,
              name: title,
              nameEn: String(enMovie?.title || title),
              overview,
              overviewEn: String(enMovie?.overview || overview),
              airDate: releaseDate,
              runtimeMinutes: runtime,
              durationText: formatRuntimeDuration(runtime),
              stillUrl: tmdbImageUrl(
                (base.backdrop_path || enMovie?.backdrop_path) as string | undefined,
                'w780'
              ),
              imdbRating: omdbData?.imdbRating,
              guestStars: cast.slice(0, 8),
            },
          ],
        };

        const cacheKey = `${resolvedMediaType}:${resolvedTmdbId}:s${seasonNumber}`;
        if (tmdbEnrichCache.size > 400) tmdbEnrichCache.clear();
        tmdbEnrichCache.set(cacheKey, {
          expiresAt: Date.now() + 6 * 60 * 60 * 1000,
          payload,
        });
        res.json(payload);
        return;
      }

      // TV Series Enrichment (Show info + Cast + Requested Season Episodes)
      let [arTv, enTv, arSeason, enSeason] = await Promise.all([
        fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}`, {
          language: 'ar',
          append_to_response: 'aggregate_credits,credits,external_ids',
        }),
        fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}`, {
          language: 'en-US',
          append_to_response: 'aggregate_credits,credits,external_ids',
        }),
        fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}/season/${seasonNumber}`, {
          language: 'ar',
        }),
        fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}/season/${seasonNumber}`, {
          language: 'en-US',
        }),
      ]);

      if (!arTv && !enTv && !explicitTmdbId) {
        const fallbackId = await discoverTmdbIdByTitle('tv');
        if (fallbackId && fallbackId !== resolvedTmdbId) {
          resolvedTmdbId = fallbackId;
          [arTv, enTv, arSeason, enSeason] = await Promise.all([
            fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}`, {
              language: 'ar',
              append_to_response: 'aggregate_credits,credits,external_ids',
            }),
            fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}`, {
              language: 'en-US',
              append_to_response: 'aggregate_credits,credits,external_ids',
            }),
            fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}/season/${seasonNumber}`, {
              language: 'ar',
            }),
            fetchTmdbJson<Record<string, unknown>>(`/tv/${resolvedTmdbId}/season/${seasonNumber}`, {
              language: 'en-US',
            }),
          ]);
        }
      }

      const tvBase = arTv || enTv;
      if (!tvBase) {
        res.json({ ok: true, configured: true, found: false });
        return;
      }

      const aggCast =
        ((tvBase.aggregate_credits as { cast?: Record<string, unknown>[] } | undefined)?.cast ||
          (enTv?.aggregate_credits as { cast?: Record<string, unknown>[] } | undefined)?.cast ||
          []);
      const regCast =
        ((tvBase.credits as { cast?: Record<string, unknown>[] } | undefined)?.cast ||
          (enTv?.credits as { cast?: Record<string, unknown>[] } | undefined)?.cast ||
          []);

      const rawCastSource = aggCast.length > 0 ? aggCast : regCast;
      const cast = rawCastSource.slice(0, 16).map((c, idx) => {
        const roles = Array.isArray(c.roles)
          ? (c.roles as { character?: string }[]).map((r) => r.character).filter(Boolean).join(' / ')
          : '';
        return {
          id: Number(c.id || idx),
          name: String(c.name || ''),
          character: String(roles || c.character || ''),
          profileUrl: tmdbImageUrl(c.profile_path as string | undefined, 'w185'),
          order: Number(c.order ?? idx),
        };
      });

      const arEps = Array.isArray(arSeason?.episodes)
        ? (arSeason.episodes as Record<string, unknown>[])
        : [];
      const enEps = Array.isArray(enSeason?.episodes)
        ? (enSeason.episodes as Record<string, unknown>[])
        : [];

      const enEpMap = new Map<number, Record<string, unknown>>();
      for (const ep of enEps) {
        const num = Number(ep.episode_number || 0);
        if (num > 0) enEpMap.set(num, ep);
      }

      const imdbId = String(
        (tvBase.external_ids as { imdb_id?: string } | undefined)?.imdb_id ||
          (enTv?.external_ids as { imdb_id?: string } | undefined)?.imdb_id ||
          ''
      ).trim();

      const tvOrigLang = String(tvBase.original_language || enTv?.original_language || '').toLowerCase();
      const tvCountries = Array.isArray(tvBase.origin_country)
        ? (tvBase.origin_country as string[]).map((c) => String(c).toUpperCase())
        : [];
      const isAnimeSeries =
        category === 'anime' ||
        Boolean(seriesId && JIKAN_BUILTIN_MAP[seriesId]) ||
        (tvOrigLang === 'ja' && tvCountries.includes('JP'));

      const [omdbRes, jikanRes, tvmazeRes, kitsuRes] = await Promise.allSettled([
        fetchOmdbWorkAndSeason({
          imdbId: imdbId || undefined,
          title: String(enTv?.name || tvBase.original_name || rawOriginalTitle),
          mediaType: 'tv',
          seasonNumber,
        }),
        isAnimeSeries
          ? fetchJikanAnimeExtras({
              seriesId,
              searchTitles: [
                String(enTv?.name || ''),
                String(tvBase.original_name || ''),
                rawOriginalTitle,
              ],
            })
          : Promise.resolve(null),
        fetchTvMazeShowAndSeason({
          imdbId: imdbId || undefined,
          title: String(enTv?.name || tvBase.original_name || rawOriginalTitle),
          seasonNumber,
        }),
        isAnimeSeries
          ? fetchKitsuAnimeExtras({
              searchTitles: [
                String(enTv?.name || ''),
                String(tvBase.original_name || ''),
                rawOriginalTitle,
              ],
            })
          : Promise.resolve(null),
      ]);

      const omdbData = omdbRes.status === 'fulfilled' ? omdbRes.value : null;
      const jikanData = jikanRes.status === 'fulfilled' ? jikanRes.value : null;
      const tvmazeData = tvmazeRes.status === 'fulfilled' ? tvmazeRes.value : null;
      const kitsuData = kitsuRes.status === 'fulfilled' ? kitsuRes.value : null;
      const sourcesUsed: ('tmdb' | 'omdb' | 'jikan' | 'tvmaze' | 'kitsu')[] = ['tmdb'];
      if (omdbData) sourcesUsed.push('omdb');
      if (jikanData) sourcesUsed.push('jikan');
      if (kitsuData) sourcesUsed.push('kitsu');
      if (tvmazeData) sourcesUsed.push('tvmaze');

      const sourceEps = arEps.length > 0 ? arEps : enEps;
      const episodes = sourceEps.map((ep) => {
        const epNum = Number(ep.episode_number || 0);
        const enEp = enEpMap.get(epNum);
        const jikanEp = jikanData?.episodesFallback?.[epNum];
        const tvmazeEp = tvmazeData?.episodes?.[epNum];
        const kitsuEp = kitsuData?.episodesFallback?.[epNum];
        const omdbEp = omdbData?.episodeImdbRatings?.[epNum];
        const runtime = Number(ep.runtime || enEp?.runtime || 0);
        const rawGuestStars = Array.isArray(ep.guest_stars) && ep.guest_stars.length > 0
          ? (ep.guest_stars as Record<string, unknown>[])
          : Array.isArray(enEp?.guest_stars)
          ? (enEp.guest_stars as Record<string, unknown>[])
          : [];

        const guestStars = rawGuestStars.slice(0, 8).map((g) => ({
          id: Number(g.id || 0),
          name: String(g.name || ''),
          character: String(g.character || ''),
          profileUrl: tmdbImageUrl(g.profile_path as string | undefined, 'w185'),
        }));

        const rawNameAr = String(ep.name || '').trim();
        const rawNameEn = String(enEp?.name || tvmazeEp?.name || kitsuEp?.title || jikanEp?.title || '').trim();
        const isGenericPlaceholderName = (s: string) =>
          /^(?:الحلقة|Episode|Capítulo|Épisode|Episodio|Folge)\s*\d+$/i.test(s);
        const nameEn =
          rawNameEn && !isGenericPlaceholderName(rawNameEn)
            ? rawNameEn
            : rawNameAr;
        const nameArOrBest =
          rawNameAr && !isGenericPlaceholderName(rawNameAr)
            ? rawNameAr
            : nameEn || rawNameAr;
        const overviewArOrBest = String(
          ep.overview || enEp?.overview || tvmazeEp?.summary || kitsuEp?.synopsis || ''
        ).trim();
        const overviewEn = String(
          enEp?.overview || tvmazeEp?.summary || kitsuEp?.synopsis || ep.overview || ''
        ).trim();

        return {
          episodeNumber: epNum,
          seasonNumber,
          name: nameArOrBest,
          nameEn,
          overview: overviewArOrBest,
          overviewEn,
          airDate: String(ep.air_date || enEp?.air_date || jikanEp?.aired || ''),
          runtimeMinutes: runtime,
          durationText: formatRuntimeDuration(runtime),
          stillUrl:
            tmdbImageUrl((ep.still_path || enEp?.still_path) as string | undefined, 'w780') ||
            tvmazeEp?.stillUrl ||
            kitsuEp?.stillUrl ||
            '',
          imdbRating: omdbEp?.imdbRating,
          guestStars,
        };
      });

      const tmdbRating = Number(Number(tvBase.vote_average || enTv?.vote_average || 0).toFixed(1));

      const payload = {
        ok: true,
        configured: true,
        found: true,
        tmdbId: resolvedTmdbId,
        imdbId: omdbData?.imdbId || imdbId || undefined,
        mediaType: 'tv' as const,
        title: String(tvBase.name || enTv?.name || '').trim(),
        originalTitle: String(tvBase.original_name || enTv?.original_name || '').trim(),
        overview: String(tvBase.overview || enTv?.overview || '').trim(),
        posterUrl: tmdbImageUrl(
          (tvBase.poster_path || enTv?.poster_path) as string | undefined,
          'w500'
        ),
        backdropUrl: tmdbImageUrl(
          (tvBase.backdrop_path || enTv?.backdrop_path) as string | undefined,
          'w1280'
        ),
        rating: tmdbRating,
        releaseDate: String(tvBase.first_air_date || enTv?.first_air_date || ''),
        genres: Array.isArray(tvBase.genres)
          ? (tvBase.genres as { name?: string }[]).map((g) => String(g.name || '')).filter(Boolean)
          : [],
        genreIds: Array.isArray(tvBase.genres)
          ? (tvBase.genres as { id?: number }[]).map((g) => Number(g.id)).filter((n) => Number.isFinite(n))
          : [],
        originalLanguage: tvOrigLang,
        seasonsCount: Number(tvBase.number_of_seasons || enTv?.number_of_seasons || 1),
        episodesCount: Number(tvBase.number_of_episodes || enTv?.number_of_episodes || (episodes ? episodes.length : 0)),
        cast,
        sourcesUsed,
        externalRatings: {
          tmdb: tmdbRating || undefined,
          imdb: omdbData?.imdbRating,
          imdbVotes: omdbData?.imdbVotes,
          rottenTomatoes: omdbData?.rottenTomatoes,
          metascore: omdbData?.metascore,
          rated: omdbData?.rated || jikanData?.rating,
          awards: omdbData?.awards,
          malScore: jikanData?.malScore,
          malRank: jikanData?.malRank,
          malScoredBy: jikanData?.malScoredBy,
          malId: jikanData?.malId,
          studios: jikanData?.studios,
          tvmazeRating: tvmazeData?.tvmazeRating,
          network: tvmazeData?.networkName,
          kitsuScore: kitsuData?.kitsuScore,
          kitsuRank: kitsuData?.kitsuRank,
        },
        ...(jikanData ? { animeExtras: jikanData } : {}),
        episodes,
      };

      const tvCacheKey = `${resolvedMediaType}:${resolvedTmdbId}:s${seasonNumber}`;
      if (tmdbEnrichCache.size > 400) tmdbEnrichCache.clear();
      tmdbEnrichCache.set(tvCacheKey, {
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
        payload,
      });

      res.json(payload);
    } catch (err) {
      if (!isTimeoutOrTransientFetchError(err)) {
        console.error('TMDB enrich error:', err);
      } else {
        console.warn('TMDB enrich timed out; returning graceful empty payload.');
      }
      res.json({ ok: true, configured: Boolean(getTmdbApiKey()), found: false, degraded: true });
    }
  });

  // =========================================================================
  // Server-side proxy to standalone Node.js Torrent-to-HTTP Backend
  // Keeps ADMIN_API_KEY strictly on the server (never exposed to browser).
  // =========================================================================
  const INFO_HASH_REGEX = /^[a-fA-F0-9]{40}$/;
  const EPISODE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

  function getTorrentBackendConfig(): { baseUrl: string; apiKey: string } | null {
    const rawUrl = (process.env.TORRENT_SERVER_URL || '').trim().replace(/\/+$/, '');
    if (!rawUrl) return null;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (isPrivateOrMetadataHostname(parsed.hostname)) return null;
      return {
        baseUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ''),
        apiKey: (process.env.ADMIN_API_KEY || '').trim(),
      };
    } catch {
      return null;
    }
  }

  function extractHexInfoHashFromMagnet(magnet: string): string | null {
    const trimmed = magnet.trim();
    if (!trimmed.toLowerCase().startsWith('magnet:?')) return null;
    const match = trimmed.match(/xt=urn:btih:([a-fA-F0-9]{40})(?:[&#\s]|$)/i);
    return match ? match[1].toLowerCase() : null;
  }

  function isValidHttpOrHttpsUrl(raw: string): boolean {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  app.get('/api/torrent-proxy/status', (_req, res) => {
    const cfg = getTorrentBackendConfig();
    res.json({
      ok: true,
      configured: Boolean(cfg),
      hasApiKey: Boolean(cfg?.apiKey),
    });
  });

  app.get('/api/torrent-proxy/files', adminMutationLimiter, async (req, res) => {
    const admin = await verifyFirebaseAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ ok: false, error: 'Admin verification required' });
      return;
    }
    const cfg = getTorrentBackendConfig();
    if (!cfg) {
      res.status(503).json({
        ok: false,
        code: 'TORRENT_BACKEND_NOT_CONFIGURED',
        error: 'TORRENT_SERVER_URL غير مضبوط في متغيرات بيئة الخادم.',
      });
      return;
    }

    const rawHash = String(req.query.infoHash || '').trim().toLowerCase();
    const rawMagnet = String(req.query.magnet || '').trim();
    const infoHash = INFO_HASH_REGEX.test(rawHash)
      ? rawHash
      : extractHexInfoHashFromMagnet(rawMagnet);

    if (!infoHash) {
      res.status(400).json({
        ok: false,
        error: 'معرّف التورنت (infoHash) أو رابط magnet غير صالح (يجب أن يحتوي على btih من 40 حرفاً ست عشرياً).',
      });
      return;
    }

    try {
      const targetUrl = new URL(`${cfg.baseUrl}/api/torrents/${encodeURIComponent(infoHash)}/files`);
      if (rawMagnet && rawMagnet.toLowerCase().startsWith('magnet:?') && extractHexInfoHashFromMagnet(rawMagnet) === infoHash) {
        targetUrl.searchParams.set('magnet', rawMagnet);
      }

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const upstream = await fetch(targetUrl.toString(), {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        const data = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          res.status(upstream.status).json(
            data && typeof data === 'object'
              ? data
              : { ok: false, error: `Torrent backend returned HTTP ${upstream.status}` }
          );
          return;
        }
        res.json({
          ok: true,
          infoHash,
          ...(data && typeof data === 'object' ? data : {}),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      res.status(aborted ? 504 : 502).json({
        ok: false,
        error: aborted
          ? 'انتهت مهلة انتظار بيانات التورنت من السيرفر الخلفي.'
          : 'تعذر الاتصال بسيرفر التورنت الخلفي.',
      });
    }
  });

  app.post('/api/torrent-proxy/inspect', adminMutationLimiter, async (req, res) => {
    const admin = await verifyFirebaseAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ ok: false, error: 'Admin verification required' });
      return;
    }
    const cfg = getTorrentBackendConfig();
    if (!cfg) {
      res.status(503).json({
        ok: false,
        code: 'TORRENT_BACKEND_NOT_CONFIGURED',
        error: 'TORRENT_SERVER_URL غير مضبوط في متغيرات بيئة الخادم.',
      });
      return;
    }

    const magnet = String(req.body?.magnet || '').trim();
    const infoHash = extractHexInfoHashFromMagnet(magnet);
    if (!infoHash) {
      res.status(400).json({
        ok: false,
        error: 'رابط Magnet غير صالح. تأكد من أنه يبدأ بـ magnet:? ويحتوي على xt=urn:btih:... (40 حرفاً).',
      });
      return;
    }

    try {
      const targetUrl = new URL(`${cfg.baseUrl}/api/torrents/${encodeURIComponent(infoHash)}/files`);
      targetUrl.searchParams.set('magnet', magnet);

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const upstream = await fetch(targetUrl.toString(), {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        const data = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          res.status(upstream.status).json(
            data && typeof data === 'object'
              ? data
              : { ok: false, error: `Torrent backend returned HTTP ${upstream.status}` }
          );
          return;
        }
        res.json({
          ok: true,
          infoHash,
          ...(data && typeof data === 'object' ? data : {}),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      res.status(aborted ? 504 : 502).json({
        ok: false,
        error: aborted
          ? 'انتهت مهلة انتظار بيانات التورنت من السيرفر الخلفي.'
          : 'تعذر الاتصال بسيرفر التورنت الخلفي.',
      });
    }
  });

  app.post('/api/torrent-proxy/sources/add', adminMutationLimiter, async (req, res) => {
    const admin = await verifyFirebaseAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ ok: false, error: 'Admin verification required' });
      return;
    }
    const cfg = getTorrentBackendConfig();
    if (!cfg) {
      res.status(503).json({
        ok: false,
        code: 'TORRENT_BACKEND_NOT_CONFIGURED',
        error: 'TORRENT_SERVER_URL غير مضبوط في متغيرات بيئة الخادم.',
      });
      return;
    }

    const episodeId = String(req.body?.episodeId || '').trim();
    const driveUrl = req.body?.driveUrl !== undefined ? String(req.body.driveUrl || '').trim() : '';
    const magnet = req.body?.magnet !== undefined ? String(req.body.magnet || '').trim() : '';
    const rawFileIndex = req.body?.fileIndex;

    if (!EPISODE_ID_REGEX.test(episodeId)) {
      res.status(400).json({ ok: false, error: 'معرّف الحلقة (episodeId) غير صالح.' });
      return;
    }
    if (driveUrl && !isValidHttpOrHttpsUrl(driveUrl)) {
      res.status(400).json({ ok: false, error: 'رابط driveUrl يجب أن يبدأ بـ http:// أو https://.' });
      return;
    }
    if (magnet && !extractHexInfoHashFromMagnet(magnet)) {
      res.status(400).json({ ok: false, error: 'رابط magnet غير صالح.' });
      return;
    }
    if (!driveUrl && !magnet) {
      res.status(400).json({ ok: false, error: 'يجب تمرير driveUrl أو magnet على الأقل.' });
      return;
    }

    let fileIndex: number | null | undefined;
    if (rawFileIndex !== undefined && rawFileIndex !== null && rawFileIndex !== '') {
      const parsedIdx = Number(rawFileIndex);
      if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 5000) {
        res.status(400).json({ ok: false, error: 'قيمة fileIndex غير صالحة.' });
        return;
      }
      fileIndex = parsedIdx;
    }

    const payload: Record<string, unknown> = { episodeId };
    if (driveUrl) payload.driveUrl = driveUrl;
    if (magnet) payload.magnet = magnet;
    if (fileIndex !== undefined) payload.fileIndex = fileIndex;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const upstream = await fetch(`${cfg.baseUrl}/api/sources/add`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const data = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          res.status(upstream.status).json(
            data && typeof data === 'object'
              ? data
              : { ok: false, error: `Torrent backend returned HTTP ${upstream.status}` }
          );
          return;
        }
        res.json({
          ok: true,
          ...(data && typeof data === 'object' ? data : {}),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر إرسال البيانات إلى سيرفر التورنت الخلفي.',
      });
    }
  });

  app.delete('/api/torrent-proxy/remove/:infoHash', adminMutationLimiter, async (req, res) => {
    const admin = await verifyFirebaseAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ ok: false, error: 'Admin verification required' });
      return;
    }
    const cfg = getTorrentBackendConfig();
    if (!cfg) {
      res.status(503).json({
        ok: false,
        code: 'TORRENT_BACKEND_NOT_CONFIGURED',
        error: 'TORRENT_SERVER_URL غير مضبوط في متغيرات بيئة الخادم.',
      });
      return;
    }

    const infoHash = String(req.params.infoHash || '').trim().toLowerCase();
    if (!INFO_HASH_REGEX.test(infoHash)) {
      res.status(400).json({ ok: false, error: 'معرّف التورنت (infoHash) غير صالح.' });
      return;
    }

    try {
      const targetUrl = new URL(`${cfg.baseUrl}/api/remove/${encodeURIComponent(infoHash)}`);
      if (String(req.query.removeFromDb || '') === 'true') {
        targetUrl.searchParams.set('removeFromDb', 'true');
      }

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const upstream = await fetch(targetUrl.toString(), {
          method: 'DELETE',
          headers,
          signal: controller.signal,
        });
        const data = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          res.status(upstream.status).json(
            data && typeof data === 'object'
              ? data
              : { ok: false, error: `Torrent backend returned HTTP ${upstream.status}` }
          );
          return;
        }
        res.json({
          ok: true,
          ...(data && typeof data === 'object' ? data : {}),
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر حذف الكاش المؤقت من سيرفر التورنت الخلفي.',
      });
    }
  });

  // =========================================================================
  // NexStream Embed Player Routes (Optional extra playback source)
  // Keeps NEXSTREAM_API_KEY centralized in process.env for easy 30-day renewal.
  // =========================================================================
  app.get('/api/nexstream/status', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(getNexstreamApiKey()),
    });
  });

  app.get('/api/nexstream/embed', async (req, res) => {
    try {
      const apiKey = getNexstreamApiKey();
      if (!apiKey) {
        res.status(503).json({
          ok: false,
          code: 'KEY_MISSING',
          error:
            'مفتاح NexStream غير مضبوط أو انتهت صلاحيته. يرجى تحديث المتغير NEXSTREAM_API_KEY في إعدادات الأسرار (Secrets) كل 30 يوماً.',
        });
        return;
      }

      const seriesId = String(req.query.seriesId || '').trim().slice(0, 128);
      const category = String(req.query.category || '').trim().slice(0, 32);
      const rawTitle = String(req.query.title || '').trim().slice(0, 200);
      const rawOriginalTitle = String(req.query.originalTitle || '').trim().slice(0, 200);

      const rawSeason = Number(req.query.season);
      const season =
        Number.isInteger(rawSeason) && rawSeason >= 1 && rawSeason <= 200 ? rawSeason : 1;
      const rawEpisode = Number(req.query.episode);
      const episode =
        Number.isInteger(rawEpisode) && rawEpisode >= 1 && rawEpisode <= 2000 ? rawEpisode : 1;

      const explicitTmdbId = Number(req.query.tmdbId || 0);
      const explicitType =
        req.query.mediaType === 'movie' || req.query.mediaType === 'tv'
          ? (req.query.mediaType as 'tv' | 'movie')
          : null;

      let resolvedTmdbId =
        Number.isInteger(explicitTmdbId) && explicitTmdbId > 0 ? explicitTmdbId : 0;
      let resolvedMediaType: 'tv' | 'movie' =
        explicitType || (category === 'movie' ? 'movie' : 'tv');

      if (!resolvedTmdbId && seriesId) {
        const importedMatch = seriesId.match(/^cw-(?:movie|tv|anime|dubbed)-tmdb-(\d+)$/i);
        const savedMappings = readTmdbMappingsFromDisk();
        const saved = savedMappings[seriesId];
        if (saved?.tmdbId) {
          resolvedTmdbId = saved.tmdbId;
          resolvedMediaType = saved.mediaType;
        } else if (importedMatch) {
          resolvedTmdbId = Number(importedMatch[1]);
          resolvedMediaType = seriesId.startsWith('cw-movie-') ? 'movie' : 'tv';
        } else if (BUILTIN_TMDB_MAP[seriesId]) {
          resolvedTmdbId = BUILTIN_TMDB_MAP[seriesId].tmdbId;
          resolvedMediaType = BUILTIN_TMDB_MAP[seriesId].mediaType;
        }
      }

      // Automatic TMDB lookup by title when no ID mapping exists yet
      if (!resolvedTmdbId && getTmdbApiKey()) {
        const candidates = [
          cleanTitleForTmdbSearch(rawOriginalTitle),
          cleanTitleForTmdbSearch(rawTitle),
        ].filter(Boolean);

        const searchTypes: Array<'tv' | 'movie'> =
          resolvedMediaType === 'movie' ? ['movie', 'tv'] : ['tv', 'movie'];

        outerSearch: for (const targetType of searchTypes) {
          const searchEndpoint = targetType === 'movie' ? '/search/movie' : '/search/tv';
          for (const q of candidates) {
            const searchJson = await fetchTmdbJson<{ results?: Record<string, unknown>[] }>(
              searchEndpoint,
              { query: q, language: 'en-US', include_adult: 'false' }
            );
            const first = searchJson?.results?.[0];
            if (first && Number.isInteger(Number(first.id)) && Number(first.id) > 0) {
              resolvedTmdbId = Number(first.id);
              resolvedMediaType = targetType;
              if (seriesId && /^[a-zA-Z0-9_-]{1,128}$/.test(seriesId)) {
                const mappings = readTmdbMappingsFromDisk();
                mappings[seriesId] = {
                  tmdbId: resolvedTmdbId,
                  mediaType: resolvedMediaType,
                  title: String(first.name || first.title || q),
                  updatedAt: new Date().toISOString(),
                };
                writeTmdbMappingsToDisk(mappings);
              }
              break outerSearch;
            }
          }
        }
      }

      if (!resolvedTmdbId || !Number.isInteger(resolvedTmdbId) || resolvedTmdbId <= 0) {
        res.status(404).json({
          ok: false,
          code: 'TMDB_ID_NOT_FOUND',
          error:
            'تعذّر العثور على معرّف TMDB لهذا العمل تلقائياً. اربطه بـ TMDB من لوحة الأدمن أو استخدم Google Drive.',
        });
        return;
      }

      const embedPath =
        resolvedMediaType === 'movie'
          ? `/embed/movie/${resolvedTmdbId}`
          : `/embed/tv/${resolvedTmdbId}/${season}/${episode}`;

      const embedUrl = new URL(embedPath, NEXSTREAM_EMBED_ORIGIN);
      embedUrl.searchParams.set('apikey', apiKey);

      if (embedUrl.origin !== NEXSTREAM_EMBED_ORIGIN) {
        res.status(500).json({ ok: false, error: 'Invalid NexStream embed origin.' });
        return;
      }

      res.json({
        ok: true,
        type: resolvedMediaType,
        tmdbId: resolvedTmdbId,
        season,
        episode,
        embedUrl: embedUrl.toString(),
      });
    } catch (err) {
      console.error('NexStream embed error:', err instanceof Error ? err.message : 'unknown');
      res.status(502).json({
        ok: false,
        error: 'تعذّر تجهيز رابط مشغّل NexStream حالياً. يرجى المحاولة لاحقاً أو التبديل إلى Google Drive.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; prevent @vite/client from opening a failing WS on port 24678
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled */'
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            )
            .replace(
              'else throw new SendBeforeConnectError("invoke was called before connect");',
              'else return;'
            );
          res.type('application/javascript').send(patched);
          return;
        }
        next();
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(DIST_DIR, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.use(express.static(path.resolve(__dirname, 'public')));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AniVerse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AniVerse server:', err);
  process.exit(1);
});
