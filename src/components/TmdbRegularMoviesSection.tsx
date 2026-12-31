import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Clapperboard,
  Clock,
  Film,
  Globe,
  Loader2,
  Play,
  Search,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData';
import {
  compactAndSaveTmdbSectionCache,
  RawTmdbSearchLikeItem,
  readTmdbSectionCache,
  REGULAR_MOVIES_CACHE_V1_PREFIX,
} from '../utils/unifiedSearch';
import { NexstreamTvSection } from './NexstreamTvSection';

interface TmdbRegularMovieItem extends RawTmdbSearchLikeItem {
  tmdbId: number;
  mediaType?: 'movie';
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
}

type MovieFeedKey = 'popular' | 'trending' | 'top_rated' | 'upcoming';

const FEED_OPTIONS: Array<{ key: MovieFeedKey; label: string }> = [
  { key: 'popular', label: 'الأكثر شعبية' },
  { key: 'trending', label: 'الرائجة الآن' },
  { key: 'top_rated', label: 'الأعلى تقييماً' },
  { key: 'upcoming', label: 'أحدث الإصدارات' },
];

const REGULAR_MOVIES_CACHE_TTL_MS = 12 * 60 * 1000;
const INITIAL_PAGES_BATCH = 6;
const LOAD_MORE_PAGES_BATCH = 5;

function cacheStorageKey(feedKey: MovieFeedKey): string {
  return `${REGULAR_MOVIES_CACHE_V1_PREFIX}${feedKey}`;
}

function readRegularMoviesCache(feedKey: MovieFeedKey) {
  return readTmdbSectionCache<TmdbRegularMovieItem>(cacheStorageKey(feedKey));
}

function mergeUniqueMovies(
  existing: TmdbRegularMovieItem[],
  incoming: TmdbRegularMovieItem[]
): TmdbRegularMovieItem[] {
  const seen = new Set<number>();
  const out: TmdbRegularMovieItem[] = [];
  for (const m of existing) {
    if (!m || !Number.isInteger(m.tmdbId) || seen.has(m.tmdbId)) continue;
    seen.add(m.tmdbId);
    out.push(m);
  }
  for (const m of incoming) {
    if (!m || !Number.isInteger(m.tmdbId) || seen.has(m.tmdbId)) continue;
    seen.add(m.tmdbId);
    out.push(m);
  }
  return out;
}

function buildSynthesizedRegularMovieWork(
  movie: TmdbRegularMovieItem,
  durationText?: string,
  overviewOverride?: string,
  genresOverride?: string[]
): { series: DubSeries; episode: DubEpisode } {
  const safeId = `tmdb-movie-${movie.tmdbId}`;
  const finalGenres =
    genresOverride && genresOverride.length > 0
      ? genresOverride
      : movie.genres.length > 0
      ? movie.genres
      : ['أفلام', 'دراما'];
  const finalSynopsis =
    overviewOverride || movie.overview || 'فيلم سينمائي متاح عبر TMDB ومشغّل NexStream.';

  const episode: DubEpisode = {
    id: `${safeId}-ep1`,
    episodeNumber: 1,
    title: `${movie.title} (الفيلم الكامل)`,
    duration: durationText || 'فيلم كامل',
    thumbnail: movie.backdropUrl || movie.posterUrl,
    videoUrl: '',
    dubStudio: 'TMDB · NexStream HD',
    voiceActors: [],
    releaseDate: movie.releaseDate || '',
    description: finalSynopsis,
  };

  const series: DubSeries = {
    id: safeId,
    tmdbId: movie.tmdbId,
    title: movie.title,
    originalTitle: movie.originalTitle || movie.title,
    category: 'movie',
    synopsis: finalSynopsis,
    coverImage: movie.posterUrl || movie.backdropUrl,
    bannerImage: movie.backdropUrl || movie.posterUrl,
    director: 'TMDB',
    episodesCount: 1,
    rating: Number(movie.voteAverage || 0),
    genres: finalGenres,
    dubStudio: 'TMDB · NexStream HD',
    seasons: [
      {
        id: `${safeId}-s1`,
        seasonNumber: 1,
        title: 'الفيلم الكامل',
        episodesCount: 1,
        episodes: [episode],
      },
    ],
    episodes: [episode],
  };

  return { series, episode };
}

interface TmdbRegularMoviesSectionProps {
  onPlayEpisode?: (episode: DubEpisode, series: DubSeries) => void;
}

export const TmdbRegularMoviesSection: React.FC<TmdbRegularMoviesSectionProps> = ({
  onPlayEpisode,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [feed, setFeed] = useState<MovieFeedKey>('popular');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [nextPage, setNextPage] = useState<number>(
    () => readRegularMoviesCache('popular')?.nextPage || INITIAL_PAGES_BATCH + 1
  );
  const [totalPages, setTotalPages] = useState<number>(
    () => readRegularMoviesCache('popular')?.totalPages || 1
  );
  const [hasMore, setHasMore] = useState<boolean>(
    () => readRegularMoviesCache('popular')?.hasMore ?? true
  );
  const [movies, setMovies] = useState<TmdbRegularMovieItem[]>(
    () => readRegularMoviesCache('popular')?.items || []
  );
  const [loading, setLoading] = useState<boolean>(
    () => !(readRegularMoviesCache('popular')?.items.length)
  );
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [tmdbConfigured, setTmdbConfigured] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usingCacheNote, setUsingCacheNote] = useState<string | null>(null);

  const [selectedMovie, setSelectedMovie] = useState<TmdbRegularMovieItem | null>(null);
  const [enrichedDuration, setEnrichedDuration] = useState<string>('');
  const [enrichedOverview, setEnrichedOverview] = useState<string>('');
  const [enrichedGenres, setEnrichedGenres] = useState<string[]>([]);
  const [enrichLoading, setEnrichLoading] = useState<boolean>(false);
  const [inlinePlayerActive, setInlinePlayerActive] = useState<boolean>(false);

  const normalizeItems = (rawList: Array<Record<string, unknown>>): TmdbRegularMovieItem[] => {
    return rawList
      .filter((item) => {
        const id = Number(item.tmdbId);
        const isMovie = !item.mediaType || item.mediaType === 'movie';
        const genreIds = Array.isArray(item.genreIds)
          ? item.genreIds.map((g) => Number(g))
          : [];
        const genres = Array.isArray(item.genres) ? item.genres.map((g) => String(g)) : [];
        const isAnim =
          genreIds.includes(16) ||
          genres.some((g) => g.includes('أنيميشن') || g.includes('أنميشن'));
        return Number.isInteger(id) && id > 0 && isMovie && !isAnim;
      })
      .map((item) => ({
        tmdbId: Number(item.tmdbId),
        mediaType: 'movie' as const,
        title: String(item.title || item.originalTitle || '').trim(),
        originalTitle: String(item.originalTitle || item.title || '').trim(),
        overview: String(item.overview || '').trim(),
        posterUrl: String(item.posterUrl || item.backdropUrl || ''),
        backdropUrl: String(item.backdropUrl || item.posterUrl || ''),
        releaseDate: String(item.releaseDate || ''),
        voteAverage: Number(item.voteAverage || 0),
        genres: Array.isArray(item.genres)
          ? item.genres.map((g) => String(g)).filter(Boolean)
          : ['أفلام'],
        genreIds: Array.isArray(item.genreIds)
          ? item.genreIds.map((g) => Number(g)).filter(Number.isFinite)
          : [],
        originalLanguage: String(item.originalLanguage || ''),
      }))
      .filter((item) => Boolean(item.title));
  };

  const loadMovies = useCallback(
    async (opts: {
      nextFeed: MovieFeedKey;
      nextQuery: string;
      signal?: AbortSignal;
    }) => {
      const trimmedQ = opts.nextQuery.trim();
      const cached = !trimmedQ ? readRegularMoviesCache(opts.nextFeed) : null;

      if (cached && cached.items.length > 0) {
        setMovies(cached.items);
        setTotalPages(cached.totalPages);
        setNextPage(cached.nextPage);
        setHasMore(cached.hasMore);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      setUsingCacheNote(null);

      if (
        cached &&
        cached.items.length >= 25 &&
        Date.now() - cached.savedAt < REGULAR_MOVIES_CACHE_TTL_MS
      ) {
        return;
      }

      try {
        const params = new URLSearchParams({
          category: 'movie',
          feed: opts.nextFeed,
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
            setUsingCacheNote('تم عرض الأفلام المحفوظة مؤقتاً بسبب تعذّر التحديث من TMDB حالياً.');
          } else {
            setUsingCacheNote('تعذّر تحديث القائمة حالياً؛ تم الاحتفاظ بآخر أفلام معروضة.');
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

        const normalized = mergeUniqueMovies([], normalizeItems(rawList));

        if (normalized.length === 0) {
          if (cached) {
            setUsingCacheNote('تم الاحتفاظ بآخر قائمة محفوظة لأن TMDB أعاد نتيجة فارغة مؤقتاً.');
            return;
          }
          if (trimmedQ) {
            setMovies([]);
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

        setMovies((prev) =>
          trimmedQ || !cached ? normalized : mergeUniqueMovies(normalized, prev)
        );
        setTotalPages(nextTotalPages);
        setNextPage(computedNextPage);
        setHasMore(computedHasMore);

        if (!trimmedQ) {
          compactAndSaveTmdbSectionCache(cacheStorageKey(opts.nextFeed), normalized, {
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
          setUsingCacheNote('تم عرض الأفلام المحفوظة مؤقتاً بسبب بطء أو انقطاع الاتصال.');
        } else {
          setErrorMsg('تعذّر تحديث الأفلام من TMDB حالياً مع الإبقاء على البيانات المحفوظة.');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setUsingCacheNote(null);

    const trimmedQ = activeQuery.trim();
    const batchPages = trimmedQ ? 2 : LOAD_MORE_PAGES_BATCH;

    try {
      const params = new URLSearchParams({
        category: 'movie',
        feed,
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

      const incoming = normalizeItems(data.results as Array<Record<string, unknown>>);
      const nextTotalPages = Math.max(totalPages, Math.min(500, Number(data.totalPages || 1)));
      const computedNextPage = Math.max(nextPage + batchPages, Number(data.nextPage || nextPage + batchPages));
      const computedHasMore =
        typeof data.hasMore === 'boolean'
          ? data.hasMore
          : computedNextPage <= nextTotalPages && incoming.length > 0;

      setMovies((prev) => {
        const merged = mergeUniqueMovies(prev, incoming);
        if (!trimmedQ) {
          compactAndSaveTmdbSectionCache(cacheStorageKey(feed), merged, {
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
      setUsingCacheNote('تعذّر تحميل دفعة إضافية حالياً مع الحفاظ على الأفلام المعروضة.');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadMovies({
      nextFeed: feed,
      nextQuery: activeQuery,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [feed, activeQuery, loadMovies]);

  useEffect(() => {
    if (!selectedMovie) return;
    const controller = new AbortController();
    let cancelled = false;
    setEnrichLoading(true);
    setEnrichedDuration('');
    setEnrichedOverview(selectedMovie.overview || '');
    setEnrichedGenres(selectedMovie.genres || ['أفلام']);

    fetch(`/api/tmdb/enrich?tmdbId=${selectedMovie.tmdbId}&mediaType=movie`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !data?.ok || data.found === false) return;
        if (typeof data.runtimeText === 'string' && data.runtimeText.trim()) {
          setEnrichedDuration(data.runtimeText.trim());
        }
        if (typeof data.overview === 'string' && data.overview.trim()) {
          setEnrichedOverview(data.overview.trim());
        }
        if (Array.isArray(data.genres) && data.genres.length > 0) {
          setEnrichedGenres(data.genres.map((g: unknown) => String(g)).filter(Boolean));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setEnrichLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedMovie]);

  useEffect(() => {
    if (!selectedMovie) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedMovie(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedMovie]);

  const handleOpenMovie = (movie: TmdbRegularMovieItem) => {
    setSelectedMovie(movie);
    setInlinePlayerActive(false);
  };

  const handlePlayMovieInFullPlayer = (movie: TmdbRegularMovieItem) => {
    if (!onPlayEpisode) {
      setSelectedMovie(movie);
      setInlinePlayerActive(true);
      return;
    }
    const { series, episode } = buildSynthesizedRegularMovieWork(
      movie,
      enrichedDuration || undefined,
      enrichedOverview || movie.overview,
      enrichedGenres.length > 0 ? enrichedGenres : movie.genres
    );
    setSelectedMovie(null);
    onPlayEpisode(episode, series);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  return (
    <section
      id="tmdb-regular-movies-section"
      ref={sectionRef}
      className="space-y-6 pt-8 border-t border-white/25"
      dir="rtl"
    >
      {/* Header & Search */}
      <div className="rounded-[26px] glass-window p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-sky-100 mb-1">
            <Clapperboard className="w-4 h-4 text-sky-200 shrink-0" />
            <span>استكشاف تلقائي من TMDB (الأفلام السينمائية العادية · without_genres=16)</span>
            <span className="px-2.5 py-0.5 rounded-full glass-pill text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0">
              {movies.length} فيلم محمّل
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2">
            <Film className="w-6 h-6 text-sky-100 shrink-0" />
            <span>
              {activeQuery
                ? `الأفلام المطابقة لـ: «${activeQuery}»`
                : 'مكتبة الأفلام السينمائية العالمية (TMDB)'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl leading-relaxed">
            أفلام سينمائية عالمية مجلوبة عبر صفحات متعددة من TMDB (مع فصل كامل عن أفلام الأنميشن)، جاهزة للتشغيل الفوري على مشغّل NexStream الأساسي مع البث للتلفاز وWatch Party.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="relative flex-1 lg:w-72">
            <Search className="w-4 h-4 text-white/85 absolute top-1/2 right-3 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث عن فيلم سينمائي في TMDB..."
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
          {FEED_OPTIONS.map((opt) => (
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
              أضف المتغير <code className="font-mono bg-white/15 px-1.5 py-0.5 rounded" dir="ltr">TMDB_API_KEY</code> في إعدادات الخادم لتظهر الأفلام تلقائياً هنا.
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
          <span className="text-xs font-bold">جاري تجميع دفعة كبيرة من الأفلام السينمائية...</span>
        </div>
      )}

      {!loading && tmdbConfigured && movies.length === 0 && (
        <div className="py-10 text-center text-xs sm:text-sm text-sky-50/90 rounded-2xl glass-card-surface">
          لم يُعثر على أفلام مطابقة في TMDB. جرّب البحث باسم آخر.
        </div>
      )}

      {!loading && tmdbConfigured && movies.length > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
            {movies.map((movie) => (
              <div
                key={`tmdb-reg-movie-${movie.tmdbId}`}
                onClick={() => handleOpenMovie(movie)}
                className="group relative glass-card-surface hover:border-white/65 rounded-xl sm:rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="relative aspect-[2/3] bg-[#1a3e88]/40 overflow-hidden">
                  {movie.posterUrl ? (
                    <img
                      src={movie.posterUrl}
                      alt={movie.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sky-100/50">
                      <Film className="w-10 h-10" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/85 via-[#1c4490]/15 to-transparent" />

                  {movie.voteAverage > 0 && (
                    <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md glass-pill text-[10px] font-mono font-bold text-white flex items-center gap-0.5 tabular-nums whitespace-nowrap shrink-0">
                      <Star className="w-2.5 h-2.5 fill-white text-white" />
                      <span>{movie.voteAverage.toFixed(1)}</span>
                    </div>
                  )}

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#163676]/30">
                    <div className="w-10 h-10 rounded-full bg-white text-[#1b3268] flex items-center justify-center shadow-xl">
                      <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                    </div>
                  </div>

                  <div className="absolute bottom-1.5 right-1.5 left-1.5 flex items-center justify-between text-[9px] sm:text-[10px] font-mono text-white">
                    <span className="whitespace-nowrap shrink-0">
                      {movie.releaseDate ? movie.releaseDate.slice(0, 4) : 'TMDB'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded glass-pill text-white font-bold whitespace-nowrap shrink-0">
                      فيلم
                    </span>
                  </div>
                </div>

                <div className="p-2 sm:p-2.5 space-y-0.5">
                  <h3 className="text-[11px] sm:text-xs font-black text-white group-hover:text-sky-100 transition-colors line-clamp-1">
                    {movie.title}
                  </h3>
                  {movie.originalTitle && movie.originalTitle !== movie.title && (
                    <p className="text-[9px] sm:text-[10px] font-mono text-sky-100/75 line-clamp-1" dir="ltr">
                      {movie.originalTitle}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Load More Batch Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/20">
            <div className="text-xs font-bold text-white/90 tabular-nums whitespace-nowrap shrink-0">
              المعروض حالياً: {movies.length} فيلم سينمائي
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
                    <span>تحميل المزيد من الأفلام</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected Regular Movie Modal */}
      {selectedMovie && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#122d68]/65 backdrop-blur-2xl p-0 sm:p-4 overflow-hidden"
          dir="rtl"
          onClick={() => setSelectedMovie(null)}
        >
          <div
            className="relative w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] glass-modal-panel rounded-none sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-6 py-3 bg-white/10 border-b border-white/20 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-lg font-black text-white truncate">
                    {selectedMovie.title}
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/15 text-sky-100 border border-white/25 whitespace-nowrap shrink-0">
                    TMDB #{selectedMovie.tmdbId}
                  </span>
                </div>
                {selectedMovie.originalTitle &&
                  selectedMovie.originalTitle !== selectedMovie.title && (
                    <div className="text-[11px] font-mono text-sky-100/80 truncate" dir="ltr">
                      {selectedMovie.originalTitle}
                    </div>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedMovie(null)}
                className="w-8 h-8 rounded-xl glass-pill glass-pill-hover text-white flex items-center justify-center cursor-pointer shrink-0"
                title="إغلاق (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
              {inlinePlayerActive && (
                <NexstreamTvSection
                  tmdbId={selectedMovie.tmdbId}
                  mediaType="movie"
                  seriesTitle={selectedMovie.title}
                  seriesOriginalTitle={selectedMovie.originalTitle}
                  category="movie"
                  seasonNumber={1}
                  episodeNumber={1}
                  episodeTitle={selectedMovie.title}
                  hasDefinedEpisodes={true}
                  definedSeasonsCount={1}
                  onChangeSeason={() => {}}
                  onChangeEpisode={() => {}}
                />
              )}

              <div className="relative rounded-2xl overflow-hidden glass-azure-panel p-4 sm:p-6 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
                {selectedMovie.posterUrl && (
                  <img
                    src={selectedMovie.posterUrl}
                    alt={selectedMovie.title}
                    className="w-32 sm:w-44 aspect-[2/3] rounded-xl object-cover shrink-0 border border-white/30 shadow-xl"
                    referrerPolicy="no-referrer"
                  />
                )}
                <div className="flex-1 space-y-3 text-right min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100/90">
                    {selectedMovie.voteAverage > 0 && (
                      <span className="font-mono text-white font-bold flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0">
                        <Star className="w-3.5 h-3.5 fill-white text-white" />
                        <span>{selectedMovie.voteAverage.toFixed(1)}</span>
                      </span>
                    )}
                    {selectedMovie.releaseDate && (
                      <span className="font-mono whitespace-nowrap shrink-0">
                        {selectedMovie.releaseDate.slice(0, 4)}
                      </span>
                    )}
                    {enrichedDuration && (
                      <span className="font-mono flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{enrichedDuration}</span>
                      </span>
                    )}
                    {enrichLoading && (
                      <span className="flex items-center gap-1 text-[11px] text-sky-100 whitespace-nowrap shrink-0">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>جاري جلب التفاصيل...</span>
                      </span>
                    )}
                  </div>

                  {enrichedGenres.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {enrichedGenres.map((genre) => (
                        <span
                          key={genre}
                          className="px-2.5 py-0.5 rounded-full glass-pill text-white text-[11px] font-bold whitespace-nowrap shrink-0"
                        >
                          {genre}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-xs sm:text-sm text-white/95 leading-relaxed max-w-3xl">
                    {enrichedOverview || 'لا يتوفر وصف عربي لهذا الفيلم حالياً.'}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center gap-2.5">
                    {onPlayEpisode && (
                      <button
                        type="button"
                        onClick={() => handlePlayMovieInFullPlayer(selectedMovie)}
                        className="px-5 py-2.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <Tv className="w-4 h-4" />
                        <span>تشغيل في المشغّل الكامل (NexStream + بث للتلفاز)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setInlinePlayerActive((v) => !v)}
                      className="px-4 py-2.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <Globe className="w-4 h-4" />
                      <span>
                        {inlinePlayerActive
                          ? 'إخفاء المشغّل السريع'
                          : 'معاينة سريعة عبر NexStream'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
