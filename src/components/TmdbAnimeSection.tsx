import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Globe,
  Layers,
  Loader2,
  Play,
  Search,
  Sparkles,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData';
import {
  ANIME_SERIES_CACHE_V1_PREFIX,
  compactAndSaveTmdbSectionCache,
  DUBBED_SERIES_CACHE_V1_PREFIX,
  RawTmdbSearchLikeItem,
  readTmdbSectionCache,
} from '../utils/unifiedSearch';
import { NexstreamTvSection } from './NexstreamTvSection';

interface TmdbAnimeItem extends RawTmdbSearchLikeItem {
  tmdbId: number;
  mediaType?: 'tv';
  title: string;
  originalTitle: string;
  overview: string;
  posterUrl: string;
  backdropUrl: string;
  releaseDate: string;
  voteAverage: number;
  genres?: string[];
  genreIds?: number[];
  originalLanguage?: string;
}

interface TmdbEpisodeItem {
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string;
  durationText: string;
  stillUrl: string;
}

type AnimeMode = 'anime' | 'dubbed';
type AnimeFeedKey = 'popular' | 'japanese_only' | 'top_rated' | 'upcoming' | 'trending';

const ANIME_FEED_OPTIONS: Array<{ key: AnimeFeedKey; label: string }> = [
  { key: 'popular', label: 'الأنمي الياباني أولاً' },
  { key: 'japanese_only', label: 'أنمي ياباني فقط' },
  { key: 'top_rated', label: 'الأعلى تقييماً' },
  { key: 'upcoming', label: 'أحدث المواسم' },
];

const DUBBED_FEED_OPTIONS: Array<{ key: AnimeFeedKey; label: string }> = [
  { key: 'popular', label: 'الأكثر شعبية' },
  { key: 'trending', label: 'الرائجة الآن' },
  { key: 'top_rated', label: 'الأعلى تقييماً' },
  { key: 'upcoming', label: 'الأحدث' },
];

const CACHE_TTL_MS = 12 * 60 * 1000;
const INITIAL_PAGES_BATCH = 6;
const LOAD_MORE_PAGES_BATCH = 5;

function storageKeyFor(mode: AnimeMode, feedKey: AnimeFeedKey): string {
  const prefix = mode === 'anime' ? ANIME_SERIES_CACHE_V1_PREFIX : DUBBED_SERIES_CACHE_V1_PREFIX;
  return `${prefix}${feedKey}`;
}

function readCacheFor(mode: AnimeMode, feedKey: AnimeFeedKey) {
  return readTmdbSectionCache<TmdbAnimeItem>(storageKeyFor(mode, feedKey));
}

function mergeUniqueShows(existing: TmdbAnimeItem[], incoming: TmdbAnimeItem[]): TmdbAnimeItem[] {
  const seen = new Set<number>();
  const out: TmdbAnimeItem[] = [];
  for (const s of existing) {
    if (!s || !Number.isInteger(s.tmdbId) || seen.has(s.tmdbId)) continue;
    seen.add(s.tmdbId);
    out.push(s);
  }
  for (const s of incoming) {
    if (!s || !Number.isInteger(s.tmdbId) || seen.has(s.tmdbId)) continue;
    seen.add(s.tmdbId);
    out.push(s);
  }
  return out;
}

function buildSynthesizedAnimeWork(
  show: TmdbAnimeItem,
  mode: AnimeMode,
  seasonNumber: number,
  episodeNumber: number,
  seasonEpisodes: TmdbEpisodeItem[],
  seasonsCount: number,
  overviewOverride: string,
  genresOverride: string[]
): { series: DubSeries; episode: DubEpisode } {
  const safeId = `tmdb-${mode}-${show.tmdbId}`;
  const finalGenres =
    genresOverride.length > 0
      ? genresOverride
      : show.genres && show.genres.length > 0
      ? show.genres
      : mode === 'anime'
      ? ['أنيميشن', 'أنمي']
      : ['أنيميشن', 'كرتون'];
  const finalSynopsis =
    overviewOverride ||
    show.overview ||
    (mode === 'anime'
      ? 'مسلسل أنمي متاح عبر TMDB مع تشغيل مباشر على NexStream.'
      : 'مسلسل أنيميشن وكرتون متاح عبر TMDB مع تشغيل مباشر على NexStream.');

  const normalizedEps: DubEpisode[] =
    seasonEpisodes.length > 0
      ? seasonEpisodes.map((ep) => ({
          id: `${safeId}-s${seasonNumber}e${ep.episodeNumber}`,
          episodeNumber: ep.episodeNumber,
          title: ep.name || `الحلقة ${ep.episodeNumber}`,
          duration: ep.durationText || '24:00',
          thumbnail: ep.stillUrl || show.backdropUrl || show.posterUrl,
          videoUrl: '',
          dubStudio: 'TMDB · NexStream HD',
          voiceActors: [],
          releaseDate: ep.airDate || show.releaseDate || '',
          description: ep.overview || finalSynopsis,
        }))
      : [
          {
            id: `${safeId}-s${seasonNumber}e${episodeNumber}`,
            episodeNumber,
            title: `الموسم ${seasonNumber} · الحلقة ${episodeNumber}`,
            duration: '24:00',
            thumbnail: show.backdropUrl || show.posterUrl,
            videoUrl: '',
            dubStudio: 'TMDB · NexStream HD',
            voiceActors: [],
            releaseDate: show.releaseDate || '',
            description: finalSynopsis,
          },
        ];

  const selectedEp =
    normalizedEps.find((e) => e.episodeNumber === episodeNumber) || normalizedEps[0];

  const seasons = Array.from({ length: Math.max(1, seasonsCount) }, (_, idx) => {
    const sNum = idx + 1;
    const sEps = sNum === seasonNumber ? normalizedEps : [];
    return {
      id: `${safeId}-s${sNum}`,
      seasonNumber: sNum,
      title: `الموسم ${sNum}`,
      episodesCount: sEps.length,
      episodes: sEps,
    };
  });

  const series: DubSeries = {
    id: safeId,
    tmdbId: show.tmdbId,
    title: show.title,
    originalTitle: show.originalTitle || show.title,
    category: mode,
    synopsis: finalSynopsis,
    coverImage: show.posterUrl || show.backdropUrl,
    bannerImage: show.backdropUrl || show.posterUrl,
    director: 'TMDB',
    episodesCount: normalizedEps.length,
    rating: Number(show.voteAverage || 0),
    genres: finalGenres,
    dubStudio: 'TMDB · NexStream HD',
    seasons,
    episodes: normalizedEps,
  };

  return { series, episode: selectedEp };
}

interface TmdbAnimeSectionProps {
  mode?: AnimeMode;
  onPlayEpisode?: (episode: DubEpisode, series: DubSeries) => void;
}

export const TmdbAnimeSection: React.FC<TmdbAnimeSectionProps> = ({
  mode = 'anime',
  onPlayEpisode,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const feedOptions = mode === 'anime' ? ANIME_FEED_OPTIONS : DUBBED_FEED_OPTIONS;
  const [feed, setFeed] = useState<AnimeFeedKey>('popular');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [nextPage, setNextPage] = useState<number>(
    () => readCacheFor(mode, 'popular')?.nextPage || INITIAL_PAGES_BATCH + 1
  );
  const [totalPages, setTotalPages] = useState<number>(
    () => readCacheFor(mode, 'popular')?.totalPages || 1
  );
  const [hasMore, setHasMore] = useState<boolean>(
    () => readCacheFor(mode, 'popular')?.hasMore ?? true
  );
  const [shows, setShows] = useState<TmdbAnimeItem[]>(
    () => readCacheFor(mode, 'popular')?.items || []
  );
  const [loading, setLoading] = useState<boolean>(
    () => !(readCacheFor(mode, 'popular')?.items.length)
  );
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [tmdbConfigured, setTmdbConfigured] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usingCacheNote, setUsingCacheNote] = useState<string | null>(null);

  const [selectedShow, setSelectedShow] = useState<TmdbAnimeItem | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(1);
  const [seasonsCount, setSeasonsCount] = useState<number>(1);
  const [seasonEpisodes, setSeasonEpisodes] = useState<TmdbEpisodeItem[]>([]);
  const [showGenres, setShowGenres] = useState<string[]>([]);
  const [showOverview, setShowOverview] = useState<string>('');
  const [enrichLoading, setEnrichLoading] = useState<boolean>(false);
  const [playerActive, setPlayerActive] = useState<boolean>(false);

  const normalizeItems = useCallback(
    (rawList: Array<Record<string, unknown>>, activeFeed: AnimeFeedKey): TmdbAnimeItem[] => {
      return rawList
        .filter((item) => {
          const id = Number(item.tmdbId);
          const isTv = !item.mediaType || item.mediaType === 'tv';
          if (!Number.isInteger(id) || id <= 0 || !isTv) return false;
          const lang = String(item.originalLanguage || '').trim().toLowerCase();
          if (mode === 'anime' && activeFeed === 'japanese_only') {
            return lang === 'ja';
          }
          if (mode === 'dubbed') {
            return !lang || lang !== 'ja';
          }
          return true;
        })
        .map((item) => ({
          tmdbId: Number(item.tmdbId),
          mediaType: 'tv' as const,
          title: String(item.title || item.originalTitle || '').trim(),
          originalTitle: String(item.originalTitle || item.title || '').trim(),
          overview: String(item.overview || '').trim(),
          posterUrl: String(item.posterUrl || item.backdropUrl || ''),
          backdropUrl: String(item.backdropUrl || item.posterUrl || ''),
          releaseDate: String(item.releaseDate || ''),
          voteAverage: Number(item.voteAverage || 0),
          genres: Array.isArray(item.genres)
            ? item.genres.map((g) => String(g)).filter(Boolean)
            : ['أنيميشن'],
          genreIds: Array.isArray(item.genreIds)
            ? item.genreIds.map((g) => Number(g)).filter(Number.isFinite)
            : [16],
          originalLanguage: String(item.originalLanguage || ''),
        }))
        .filter((item) => Boolean(item.title));
    },
    [mode]
  );

  const loadShows = useCallback(
    async (opts: {
      nextFeed: AnimeFeedKey;
      nextQuery: string;
      signal?: AbortSignal;
    }) => {
      const trimmedQ = opts.nextQuery.trim();
      const cached = !trimmedQ ? readCacheFor(mode, opts.nextFeed) : null;

      if (cached && cached.items.length > 0) {
        setShows(cached.items);
        setTotalPages(cached.totalPages);
        setNextPage(cached.nextPage);
        setHasMore(cached.hasMore);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      setUsingCacheNote(null);

      if (cached && cached.items.length >= 25 && Date.now() - cached.savedAt < CACHE_TTL_MS) {
        return;
      }

      try {
        const params = new URLSearchParams({
          category: mode,
          feed: opts.nextFeed,
          with_genres: '16',
          page: '1',
          pages: String(trimmedQ ? 2 : INITIAL_PAGES_BATCH),
        });
        if (trimmedQ) {
          params.set('query', trimmedQ);
        }

        const res = await fetch(`/api/tmdb/discover?${params.toString()}`, {
          signal: opts.signal,
        });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.ok) {
          if (cached) {
            setUsingCacheNote('تم عرض القائمة المحفوظة مؤقتاً بسبب تعذّر التحديث من TMDB حالياً.');
          } else {
            setUsingCacheNote('تعذّر تحديث القائمة حالياً؛ تم الاحتفاظ بآخر أعمال معروضة.');
          }
          return;
        }

        if (data.configured === false) {
          setTmdbConfigured(false);
          return;
        }

        setTmdbConfigured(true);
        const rawList: Array<Record<string, unknown>> = Array.isArray(data.results)
          ? data.results
          : [];

        const normalized = mergeUniqueShows([], normalizeItems(rawList, opts.nextFeed));

        if (normalized.length === 0) {
          if (cached) {
            setUsingCacheNote('تم الاحتفاظ بآخر قائمة محفوظة لأن TMDB أعاد نتيجة فارغة مؤقتاً.');
            return;
          }
          if (trimmedQ) {
            setShows([]);
            setTotalPages(1);
            setHasMore(false);
          } else {
            setUsingCacheNote('لم يُعثر على نتائج إضافية حالياً؛ تم الإبقاء على القائمة الحالية.');
          }
          return;
        }

        const nextTotalPages = Math.max(1, Math.min(500, Number(data.totalPages || 1)));
        const computedNextPage = Math.max(
          2,
          Number(data.nextPage || (trimmedQ ? 3 : INITIAL_PAGES_BATCH + 1))
        );
        const computedHasMore =
          typeof data.hasMore === 'boolean'
            ? data.hasMore
            : computedNextPage <= nextTotalPages;

        setShows((prev) =>
          trimmedQ || !cached ? normalized : mergeUniqueShows(normalized, prev)
        );
        setTotalPages(nextTotalPages);
        setNextPage(computedNextPage);
        setHasMore(computedHasMore);

        if (!trimmedQ) {
          compactAndSaveTmdbSectionCache(storageKeyFor(mode, opts.nextFeed), normalized, {
            totalPages: nextTotalPages,
            nextPage: computedNextPage,
            hasMore: computedHasMore,
          });
        }
        if (data.stale) {
          setUsingCacheNote('يتم عرض نسخة مخبأة مؤقتاً من الخادم لحين استقرار الاتصال بـ TMDB.');
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (cached) {
          setUsingCacheNote('تم عرض القائمة المحفوظة مؤقتاً بسبب بطء أو انقطاع الاتصال.');
        } else {
          setErrorMsg('تعذّر التحديث من TMDB حالياً مع الإبقاء على البيانات المحفوظة.');
        }
      } finally {
        setLoading(false);
      }
    },
    [mode, normalizeItems]
  );

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setUsingCacheNote(null);

    const trimmedQ = activeQuery.trim();
    const batchPages = trimmedQ ? 2 : LOAD_MORE_PAGES_BATCH;

    try {
      const params = new URLSearchParams({
        category: mode,
        feed,
        with_genres: '16',
        page: String(nextPage),
        pages: String(batchPages),
      });
      if (trimmedQ) {
        params.set('query', trimmedQ);
      }

      const res = await fetch(`/api/tmdb/discover?${params.toString()}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !Array.isArray(data.results)) {
        setUsingCacheNote('تعذّر تحميل دفعة إضافية الآن؛ يمكنك المحاولة مجدداً.');
        return;
      }

      const incoming = normalizeItems(data.results as Array<Record<string, unknown>>, feed);
      const nextTotalPages = Math.max(totalPages, Math.min(500, Number(data.totalPages || 1)));
      const computedNextPage = Math.max(nextPage + batchPages, Number(data.nextPage || nextPage + batchPages));
      const computedHasMore =
        typeof data.hasMore === 'boolean'
          ? data.hasMore
          : computedNextPage <= nextTotalPages && incoming.length > 0;

      setShows((prev) => {
        const merged = mergeUniqueShows(prev, incoming);
        if (!trimmedQ) {
          compactAndSaveTmdbSectionCache(storageKeyFor(mode, feed), merged, {
            totalPages: nextTotalPages,
            nextPage: computedNextPage,
            hasMore: computedHasMore,
          });
        }
        return merged;
      });
      setTotalPages(nextTotalPages);
      setNextPage(computedNextPage);
      setHasMore(computedHasMore);
    } catch {
      setUsingCacheNote('تعذّر تحميل دفعة إضافية حالياً مع الحفاظ على الأعمال المعروضة.');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadShows({
      nextFeed: feed,
      nextQuery: activeQuery,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [feed, activeQuery, loadShows]);

  useEffect(() => {
    if (!selectedShow) return;
    const controller = new AbortController();
    let cancelled = false;
    setEnrichLoading(true);

    fetch(
      `/api/tmdb/enrich?tmdbId=${selectedShow.tmdbId}&mediaType=tv&seasonNumber=${selectedSeason}`,
      { signal: controller.signal }
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !data?.ok || data.found === false) return;
        const sc = Number(data.seasonsCount || 1);
        setSeasonsCount(Math.max(1, Math.min(50, sc)));
        if (Array.isArray(data.genres) && data.genres.length > 0) {
          setShowGenres(data.genres.map((g: unknown) => String(g)).filter(Boolean));
        }
        if (typeof data.overview === 'string' && data.overview.trim()) {
          setShowOverview(data.overview.trim());
        }
        const eps = Array.isArray(data.episodes)
          ? (data.episodes as Array<Record<string, unknown>>).map((ep) => ({
              episodeNumber: Number(ep.episodeNumber || 1),
              seasonNumber: Number(ep.seasonNumber || selectedSeason),
              name: String(ep.name || `الحلقة ${ep.episodeNumber || 1}`),
              overview: String(ep.overview || ''),
              airDate: String(ep.airDate || ''),
              durationText: String(ep.durationText || ''),
              stillUrl: String(ep.stillUrl || ''),
            }))
          : [];
        setSeasonEpisodes(eps);
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        setSeasonEpisodes([]);
      })
      .finally(() => {
        if (!cancelled) setEnrichLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedShow, selectedSeason]);

  useEffect(() => {
    if (!selectedShow) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedShow(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedShow]);

  const handleOpenShow = (show: TmdbAnimeItem) => {
    setSelectedShow(show);
    setSelectedSeason(1);
    setSelectedEpisode(1);
    setSeasonsCount(1);
    setSeasonEpisodes([]);
    setShowGenres(show.genres || []);
    setShowOverview(show.overview || '');
    setPlayerActive(false);
  };

  const handleOpenInFullPlayer = (epNum: number) => {
    if (!selectedShow || !onPlayEpisode) return;
    const { series, episode } = buildSynthesizedAnimeWork(
      selectedShow,
      mode,
      selectedSeason,
      epNum,
      seasonEpisodes,
      seasonsCount,
      showOverview,
      showGenres
    );
    setSelectedShow(null);
    onPlayEpisode(episode, series);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const activeEpisodeObj = seasonEpisodes.find((ep) => ep.episodeNumber === selectedEpisode);
  const isAnimeMode = mode === 'anime';

  return (
    <section
      id={isAnimeMode ? 'tmdb-anime-section' : 'tmdb-dubbed-section'}
      ref={sectionRef}
      className="space-y-6 pt-8 border-t border-white/25"
      dir="rtl"
    >
      {/* Header & Search */}
      <div className="rounded-[26px] glass-window p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-sky-100 mb-1">
            <Sparkles className="w-4 h-4 text-sky-200 shrink-0" />
            <span>
              {isAnimeMode
                ? 'استكشاف تلقائي من TMDB (الأنمي والأنيميشن الياباني · with_genres=16)'
                : 'استكشاف تلقائي من TMDB (مسلسلات الأنيميشن والكرتون · with_genres=16)'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full glass-pill text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0">
              {shows.length} {isAnimeMode ? 'أنمي محمّل' : 'عمل محمّل'}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2">
            <Tv className="w-6 h-6 text-sky-100 shrink-0" />
            <span>
              {activeQuery
                ? `نتائج البحث في TMDB: «${activeQuery}»`
                : isAnimeMode
                ? 'مكتبة الأنمي الشاملة (TMDB)'
                : 'مكتبة مسلسلات الأنيميشن والكرتون (TMDB)'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl leading-relaxed">
            {isAnimeMode
              ? 'مجموعة موسّعة من مسلسلات الأنمي والأنيميشن المجلوبة تلقائياً عبر صفحات متعددة من TMDB (مع أولوية الأنمي الياباني)، جاهزة للمشاهدة على NexStream والبث إلى التلفاز.'
              : 'مكتبة متجددة من مسلسلات الأنيميشن والكرتون العالمية عبر صفحات متعددة من TMDB، مع جلب المواسم والحلقات والتشغيل عبر NexStream.'}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="relative flex-1 lg:w-72">
            <Search className="w-4 h-4 text-white/85 absolute top-1/2 right-3 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                isAnimeMode ? 'ابحث عن أنمي في TMDB...' : 'ابحث عن مسلسل كرتون أو أنيميشن...'
              }
              className="w-full glass-pill text-white placeholder:text-white/75 text-xs rounded-full py-2.5 pr-9 pl-8 focus:outline-none focus:border-white transition-colors"
            />
            {(searchInput || activeQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setActiveQuery('');
                }}
                className="text-white/80 hover:text-white absolute top-1/2 left-2.5 -translate-y-1/2 cursor-pointer"
                title="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-black cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-sm"
          >
            بحث
          </button>
        </form>
      </div>

      {/* Feed Switcher */}
      {!activeQuery && tmdbConfigured && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {feedOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                setFeed(opt.key);
              }}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                feed === opt.key
                  ? 'bg-white text-[#1b3268] border-white shadow'
                  : 'glass-pill glass-pill-hover text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {!tmdbConfigured && !loading && (
        <div className="p-5 rounded-2xl glass-azure-panel text-white text-xs sm:text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-sky-100 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-black text-white">مفتاح TMDB_API_KEY غير مضبوط بعد</div>
            <p className="leading-relaxed text-sky-50/90">
              أضف المتغير <code className="font-mono bg-white/15 px-1.5 py-0.5 rounded" dir="ltr">TMDB_API_KEY</code> في إعدادات الأسرار على الخادم لتظهر القائمة تلقائياً هنا.
            </p>
          </div>
        </div>
      )}

      {usingCacheNote && tmdbConfigured && !loading && (
        <div className="px-4 py-2.5 rounded-xl glass-pill text-white/95 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-sky-100 shrink-0" />
          <span>{usingCacheNote}</span>
        </div>
      )}

      {errorMsg && tmdbConfigured && !loading && (
        <div className="p-4 rounded-2xl glass-azure-panel text-white text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-sky-100 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-sky-100">
          <Loader2 className="w-7 h-7 text-white animate-spin" />
          <span className="text-xs font-bold">
            {isAnimeMode
              ? 'جاري تجميع دفعة كبيرة من مسلسلات الأنمي...'
              : 'جاري تجميع دفعة كبيرة من مسلسلات الأنيميشن...'}
          </span>
        </div>
      )}

      {!loading && tmdbConfigured && shows.length === 0 && (
        <div className="py-10 text-center text-xs sm:text-sm text-sky-50/90 rounded-2xl glass-card-surface">
          لم يُعثر على نتائج مطابقة في TMDB. جرّب البحث باسم آخر.
        </div>
      )}

      {!loading && tmdbConfigured && shows.length > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
            {shows.map((show) => {
              const isJapanese = String(show.originalLanguage || '').toLowerCase() === 'ja';
              return (
                <div
                  key={`tmdb-${mode}-${show.tmdbId}`}
                  onClick={() => handleOpenShow(show)}
                  className="group relative glass-card-surface hover:border-white/65 rounded-xl sm:rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 cursor-pointer"
                >
                  <div className="relative aspect-[2/3] bg-[#1a3e88]/40 overflow-hidden">
                    {show.posterUrl ? (
                      <img
                        src={show.posterUrl}
                        alt={show.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sky-100/50">
                        <Tv className="w-10 h-10" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/85 via-[#1c4490]/15 to-transparent" />

                    {show.voteAverage > 0 && (
                      <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md glass-pill text-[10px] font-mono font-bold text-white flex items-center gap-0.5 tabular-nums whitespace-nowrap shrink-0">
                        <Star className="w-2.5 h-2.5 fill-white text-white" />
                        <span>{show.voteAverage.toFixed(1)}</span>
                      </div>
                    )}

                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#163676]/30">
                      <div className="w-10 h-10 rounded-full bg-white text-[#1b3268] flex items-center justify-center shadow-xl">
                        <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                      </div>
                    </div>

                    <div className="absolute bottom-1.5 right-1.5 left-1.5 flex items-center justify-between text-[9px] sm:text-[10px] font-mono text-white">
                      <span className="whitespace-nowrap shrink-0">
                        {show.releaseDate ? show.releaseDate.slice(0, 4) : 'TMDB'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded glass-pill text-white font-bold whitespace-nowrap shrink-0">
                        {isJapanese ? 'أنمي' : 'أنيميشن'}
                      </span>
                    </div>
                  </div>

                  <div className="p-2 sm:p-2.5 space-y-0.5">
                    <h3 className="text-[11px] sm:text-xs font-black text-white group-hover:text-sky-100 transition-colors line-clamp-1">
                      {show.title}
                    </h3>
                    {show.originalTitle && show.originalTitle !== show.title && (
                      <p className="text-[9px] sm:text-[10px] font-mono text-sky-100/75 line-clamp-1" dir="ltr">
                        {show.originalTitle}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Load More Batch Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/20">
            <div className="text-xs font-bold text-white/90 tabular-nums whitespace-nowrap shrink-0">
              المعروض حالياً: {shows.length} {isAnimeMode ? 'مسلسل أنمي' : 'عمل أنيميشن'}
            </div>

            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="px-5 py-2.5 rounded-full bg-white hover:bg-sky-50 disabled:opacity-65 text-[#1b3268] text-xs font-black flex items-center gap-2 cursor-pointer disabled:cursor-wait shadow-md transition-all whitespace-nowrap shrink-0"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تحميل دفعة إضافية...</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4" />
                    <span>تحميل المزيد</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected TMDB Anime / Animation Series Modal */}
      {selectedShow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#122d68]/65 backdrop-blur-2xl p-0 sm:p-4 overflow-hidden"
          dir="rtl"
          onClick={() => setSelectedShow(null)}
        >
          <div
            className="relative w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[94dvh] glass-modal-panel rounded-none sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-6 py-3 bg-white/10 border-b border-white/20 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-lg font-black text-white truncate">
                    {selectedShow.title}
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/15 text-sky-100 border border-white/25 whitespace-nowrap shrink-0">
                    TMDB #{selectedShow.tmdbId}
                  </span>
                </div>
                {selectedShow.originalTitle &&
                  selectedShow.originalTitle !== selectedShow.title && (
                    <div className="text-[11px] font-mono text-sky-100/80 truncate" dir="ltr">
                      {selectedShow.originalTitle}
                    </div>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedShow(null)}
                className="w-8 h-8 rounded-xl glass-pill glass-pill-hover text-white flex items-center justify-center cursor-pointer shrink-0"
                title="إغلاق (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6">
              {playerActive && (
                <div className="space-y-3">
                  <NexstreamTvSection
                    tmdbId={selectedShow.tmdbId}
                    mediaType="tv"
                    seriesTitle={selectedShow.title}
                    seriesOriginalTitle={selectedShow.originalTitle}
                    category={mode}
                    seasonNumber={selectedSeason}
                    episodeNumber={selectedEpisode}
                    episodeTitle={activeEpisodeObj?.name}
                    hasDefinedEpisodes={seasonEpisodes.length > 0}
                    definedSeasonsCount={seasonsCount}
                    onChangeSeason={(nextSeason) => {
                      setSelectedSeason(nextSeason);
                      setSelectedEpisode(1);
                    }}
                    onChangeEpisode={(nextEp) => setSelectedEpisode(nextEp)}
                  />
                  {onPlayEpisode && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleOpenInFullPlayer(selectedEpisode)}
                        className="px-4 py-2 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        <span>فتح في المشغّل الكامل (بث للتلفاز · Watch Party)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!playerActive && (
                <div className="relative rounded-2xl overflow-hidden glass-azure-panel p-4 sm:p-6 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
                  {selectedShow.posterUrl && (
                    <img
                      src={selectedShow.posterUrl}
                      alt={selectedShow.title}
                      className="w-32 sm:w-44 aspect-[2/3] rounded-xl object-cover shrink-0 border border-white/30 shadow-xl"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="flex-1 space-y-3 text-right">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100/90">
                      {selectedShow.voteAverage > 0 && (
                        <span className="font-mono text-white font-bold flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0">
                          <Star className="w-3.5 h-3.5 fill-white text-white" />
                          <span>{selectedShow.voteAverage.toFixed(1)}</span>
                        </span>
                      )}
                      {selectedShow.releaseDate && (
                        <span className="font-mono whitespace-nowrap shrink-0">
                          {selectedShow.releaseDate.slice(0, 4)}
                        </span>
                      )}
                      <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                        {seasonsCount} {seasonsCount === 1 ? 'موسم' : 'مواسم'}
                      </span>
                    </div>

                    {showGenres.length > 0 && (
                      <div className="text-xs text-sky-100 font-bold">
                        {showGenres.join(' · ')}
                      </div>
                    )}

                    <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-3xl">
                      {showOverview || 'لا يتوفر وصف عربي لهذا العمل حالياً.'}
                    </p>

                    <div className="pt-2 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPlayerActive(true)}
                        className="px-5 py-2.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <Globe className="w-4 h-4" />
                        <span>
                          تشغيل الموسم {selectedSeason} · الحلقة {selectedEpisode} عبر NexStream
                        </span>
                      </button>

                      {onPlayEpisode && (
                        <button
                          type="button"
                          onClick={() => handleOpenInFullPlayer(selectedEpisode)}
                          className="px-4 py-2.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          <Tv className="w-4 h-4" />
                          <span>المشغّل الكامل + بث للتلفاز</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs sm:text-sm font-black text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-sky-200" />
                    <span>المواسم ({seasonsCount})</span>
                  </h4>
                  {enrichLoading && (
                    <span className="text-[11px] text-sky-100 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري جلب الحلقات...</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {Array.from({ length: Math.min(seasonsCount, 30) }, (_, i) => i + 1).map(
                    (sNum) => (
                      <button
                        key={`anime-modal-season-${sNum}`}
                        type="button"
                        onClick={() => {
                          setSelectedSeason(sNum);
                          setSelectedEpisode(1);
                        }}
                        className={`px-3.5 py-2 rounded-full text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer border transition-colors ${
                          selectedSeason === sNum
                            ? 'bg-white text-[#1b3268] border-white shadow'
                            : 'glass-pill glass-pill-hover text-white'
                        }`}
                      >
                        الموسم {sNum}
                      </button>
                    )
                  )}
                </div>
              </div>

              {seasonEpisodes.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {seasonEpisodes.map((ep) => {
                    const isPlayingThis =
                      playerActive && ep.episodeNumber === selectedEpisode;
                    return (
                      <div
                        key={`tmdb-anime-ep-${selectedSeason}-${ep.episodeNumber}`}
                        onClick={() => {
                          setSelectedEpisode(ep.episodeNumber);
                          setPlayerActive(true);
                        }}
                        className={`group rounded-2xl border p-2.5 flex flex-col justify-between transition-all cursor-pointer ${
                          isPlayingThis
                            ? 'bg-white/25 border-white ring-1 ring-white/70'
                            : 'glass-card-surface hover:border-white/60'
                        }`}
                      >
                        <div>
                          <div className="relative aspect-video rounded-xl overflow-hidden bg-[#1a3e88]/40 mb-2">
                            <img
                              src={ep.stillUrl || selectedShow.backdropUrl || selectedShow.posterUrl}
                              alt={ep.name}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/85 via-transparent to-transparent" />
                            <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded glass-pill text-white font-mono text-[10px] font-bold tabular-nums whitespace-nowrap shrink-0">
                              الحلقة {ep.episodeNumber}
                            </div>
                            {ep.durationText && (
                              <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded glass-pill text-white font-mono text-[10px] tabular-nums whitespace-nowrap shrink-0">
                                {ep.durationText}
                              </div>
                            )}
                            {isPlayingThis && (
                              <div className="absolute inset-0 bg-[#1c4490]/40 flex items-center justify-center">
                                <span className="w-9 h-9 rounded-full bg-white text-[#1b3268] flex items-center justify-center shadow-lg">
                                  <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                                </span>
                              </div>
                            )}
                          </div>
                          <h5 className="text-xs font-bold text-white line-clamp-1 mb-0.5 group-hover:text-sky-100">
                            {ep.name}
                          </h5>
                          {ep.overview && (
                            <p className="text-[11px] text-sky-50/80 line-clamp-2 leading-relaxed">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                        <div className="pt-2 mt-2 border-t border-white/15 flex items-center justify-between text-[10px]">
                          <span className="text-sky-100/75 font-mono">{ep.airDate || ''}</span>
                          <span className="text-white font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                            <Play className="w-2.5 h-2.5 fill-white" />
                            <span>{isPlayingThis ? 'يعمل الآن' : 'تشغيل'}</span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : !enrichLoading ? (
                <div className="p-4 rounded-xl glass-card-surface text-xs text-white flex flex-wrap items-center justify-between gap-3">
                  <span>
                    لم ترجع تفاصيل حلقات الموسم {selectedSeason} من TMDB بعد — يمكنك تشغيل أي حلقة مباشرة عبر NexStream.
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlayerActive(true)}
                    className="px-3.5 py-1.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-bold text-xs cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                  >
                    فتح المشغّل واختيار الحلقة
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
