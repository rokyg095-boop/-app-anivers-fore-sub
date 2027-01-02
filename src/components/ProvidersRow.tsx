import React, { useEffect, useState } from 'react';
import { Loader2, Tv, Film, RotateCcw, Image as ImageIcon } from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData.ts';
import { SingleRowCarousel } from './SingleRowCarousel.tsx';
import { DubSeriesCard } from './DubSeriesCard.tsx';
import { TopTenRow } from './TopTenRow.tsx';
import { dedupeWorks } from '../utils/dedupeWorks.ts';

export interface ProviderOption {
  id: string;
  label: string;
  sublabel?: string;
}

export const ENTERTAINMENT_PROVIDERS: ProviderOption[] = [
  { id: 'netflix', label: 'NETFLIX' },
  { id: 'apple-tv', label: 'Apple TV+' },
  { id: 'hbo', label: 'HBO' },
  { id: 'disney-plus', label: 'Disney+' },
  { id: 'prime-video', label: 'prime video' },
  { id: 'paramount-plus', label: 'Paramount+' },
  { id: 'hulu', label: 'hulu' },
  { id: 'crunchyroll', label: 'crunchyroll' },
];

interface ProviderPayload {
  tv: DubSeries[];
  movies: DubSeries[];
  configured: boolean;
  label: string;
}

const providerClientCache = new Map<string, ProviderPayload>();

function mapApiItemToDubSeries(item: Record<string, unknown>, mediaType: 'tv' | 'movie'): DubSeries {
  const tmdbId = Number(item.tmdbId || 0);
  const safeId = `tmdb-provider-${mediaType}-${tmdbId}`;
  const isMovie = mediaType === 'movie';
  const title = String(item.title || '').trim();
  const originalTitle = String(item.originalTitle || title).trim();
  const synopsis = String(item.overview || 'عمل متاح عبر TMDB وNexStream.');
  const poster = String(item.posterUrl || item.backdropUrl || '');
  const backdrop = String(item.backdropUrl || item.posterUrl || '');
  const genres = Array.isArray(item.genres) && item.genres.length > 0
    ? (item.genres as string[])
    : [isMovie ? 'فيلم' : 'مسلسل'];

  const episode: DubEpisode = {
    id: `${safeId}-ep1`,
    episodeNumber: 1,
    title: isMovie ? `${title} (الفيلم الكامل)` : 'الموسم 1 · الحلقة 1',
    duration: isMovie ? 'فيلم كامل' : '45:00',
    thumbnail: backdrop || poster,
    videoUrl: '',
    dubStudio: 'TMDB · NexStream HD',
    voiceActors: [],
    releaseDate: String(item.releaseDate || ''),
    description: synopsis,
  };

  return {
    id: safeId,
    tmdbId,
    title,
    originalTitle,
    category: isMovie ? 'movie' : 'tv',
    synopsis,
    coverImage: poster,
    bannerImage: backdrop,
    director: 'TMDB Network',
    episodesCount: 1,
    rating: Number(item.voteAverage || 0),
    genres,
    dubStudio: 'TMDB · NexStream HD',
    seasons: [
      {
        id: `${safeId}-s1`,
        seasonNumber: 1,
        title: isMovie ? 'الفيلم الكامل' : 'الموسم 1',
        episodesCount: 1,
        episodes: [episode],
      },
    ],
    episodes: [episode],
  };
}

export interface ProviderWorksSnapshot {
  providerId: string | null;
  loading: boolean;
  works: DubSeries[];
}

interface ProvidersRowProps {
  selectedProviderId: string | null;
  onSelectProvider: (providerId: string | null) => void;
  onSelectMedia: (series: DubSeries) => void;
  onPlayMedia: (episode: DubEpisode, series: DubSeries) => void;
  onOpenProviderWallpaper?: (providerId: string) => void;
  onProviderWorksChange?: (snapshot: ProviderWorksSnapshot) => void;
}

export const ProvidersRow: React.FC<ProvidersRowProps> = ({
  selectedProviderId,
  onSelectProvider,
  onSelectMedia,
  onPlayMedia,
  onOpenProviderWallpaper,
  onProviderWorksChange,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ProviderPayload | null>(null);

  useEffect(() => {
    if (!selectedProviderId) {
      setData(null);
      setError(null);
      setLoading(false);
      onProviderWorksChange?.({ providerId: null, loading: false, works: [] });
      return;
    }

    const cached = providerClientCache.get(selectedProviderId);
    if (cached) {
      setData(cached);
      setError(null);
      setLoading(false);
      onProviderWorksChange?.({
        providerId: selectedProviderId,
        loading: false,
        works: dedupeWorks([...cached.tv, ...cached.movies]),
      });
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    onProviderWorksChange?.({
      providerId: selectedProviderId,
      loading: true,
      works: [],
    });

    fetch(`/api/tmdb/provider?id=${encodeURIComponent(selectedProviderId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('failed');
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        const tvRaw = Array.isArray(json?.tv) ? (json.tv as Record<string, unknown>[]) : [];
        const moviesRaw = Array.isArray(json?.movies) ? (json.movies as Record<string, unknown>[]) : [];
        const payload: ProviderPayload = {
          configured: Boolean(json?.configured),
          label: String(json?.label || selectedProviderId),
          tv: dedupeWorks(tvRaw.map((it) => mapApiItemToDubSeries(it, 'tv'))),
          movies: dedupeWorks(moviesRaw.map((it) => mapApiItemToDubSeries(it, 'movie'))),
        };
        providerClientCache.set(selectedProviderId, payload);
        setData(payload);
        onProviderWorksChange?.({
          providerId: selectedProviderId,
          loading: false,
          works: dedupeWorks([...payload.tv, ...payload.movies]),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setError('تعذّر تحميل أعمال هذه المنصة الآن.');
          onProviderWorksChange?.({
            providerId: selectedProviderId,
            loading: false,
            works: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProviderId]);

  const activeProviderMeta = ENTERTAINMENT_PROVIDERS.find((p) => p.id === selectedProviderId) || null;

  return (
    <div className="space-y-6">
      {/* Neutral Adaptive Glass Entertainment Companies / Platforms Strip */}
      <section
        className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8"
        aria-label="الشركات والمنصات الترفيهية"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 mb-3.5">
          <h2 className="text-base sm:text-xl font-black text-white leading-snug">
            الشركات والمنصات
          </h2>
          {selectedProviderId && (
            <div className="flex flex-wrap items-center gap-2">
              {onOpenProviderWallpaper && (
                <button
                  type="button"
                  onClick={() => onOpenProviderWallpaper(selectedProviderId)}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer adaptive-edge-rim whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>خلفية {activeProviderMeta?.label || selectedProviderId}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectProvider(null)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer adaptive-edge-rim whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>العودة إلى الكل</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-nowrap items-center gap-2.5 sm:gap-3.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 apple-tv-edge-scroll">
          {/* All Button */}
          <button
            type="button"
            onClick={() => onSelectProvider(null)}
            className={`min-h-[54px] sm:min-h-[60px] px-5 sm:px-6 rounded-2xl border backdrop-blur-md text-xs sm:text-sm font-black transition-all cursor-pointer shrink-0 snap-start whitespace-nowrap adaptive-edge-rim ${
              !selectedProviderId
                ? 'bg-white text-neutral-950 border-white shadow-lg'
                : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-white/90'
            }`}
          >
            الكل
          </button>

          {ENTERTAINMENT_PROVIDERS.map((provider) => {
            const active = selectedProviderId === provider.id;
            return (
              <button
                key={provider.id}
                type="button"
                onClick={() => onSelectProvider(active ? null : provider.id)}
                dir="ltr"
                className={`min-h-[54px] sm:min-h-[60px] min-w-[116px] sm:min-w-[140px] px-5 rounded-2xl border backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shrink-0 snap-start whitespace-nowrap adaptive-edge-rim ${
                  active
                    ? 'bg-white text-neutral-950 border-white shadow-lg scale-[1.02]'
                    : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-white/90 hover:text-white'
                }`}
              >
                <span className="font-black text-sm sm:text-base tracking-wide">
                  {provider.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filtered Provider Results (Series & Movies separated cleanly) */}
      {selectedProviderId && (
        <div className="space-y-7">
          {loading ? (
            <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div className="rounded-[24px] bg-white/[0.05] backdrop-blur-md border border-white/15 p-8 flex items-center justify-center gap-3 text-white/80 adaptive-edge-rim">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm font-semibold">
                  جاري تحميل أعمال {activeProviderMeta?.label || ''}...
                </span>
              </div>
            </div>
          ) : error ? (
            <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div className="rounded-[24px] bg-white/[0.05] backdrop-blur-md border border-white/15 p-6 text-center space-y-3 adaptive-edge-rim">
                <p className="text-sm text-white/80">{error}</p>
                <button
                  type="button"
                  onClick={() => onSelectProvider(null)}
                  className="px-4 py-2 rounded-full bg-white text-neutral-950 text-xs font-black cursor-pointer"
                >
                  العودة إلى الكل
                </button>
              </div>
            </div>
          ) : data && data.tv.length === 0 && data.movies.length === 0 ? (
            <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div className="rounded-[24px] bg-white/[0.05] backdrop-blur-md border border-white/15 p-6 text-center space-y-2 adaptive-edge-rim">
                <p className="text-sm text-white/80">
                  {!data.configured
                    ? 'مفتاح TMDB غير مهيأ على الخادم حالياً.'
                    : `لا توجد أعمال متاحة حالياً لمنصة ${data.label}.`}
                </p>
              </div>
            </div>
          ) : (
            data && (() => {
              const displayLabel = activeProviderMeta?.label || data.label;
              const topTenProviderItems = data.tv.length > 0 ? data.tv : data.movies;
              return (
              <>
                {topTenProviderItems.length > 0 && (
                  <TopTenRow
                    title={
                      data.tv.length > 0
                        ? `أفضل 10 مسلسلات في ${displayLabel} حالياً`
                        : `أفضل 10 أعمال في ${displayLabel} حالياً`
                    }
                    items={topTenProviderItems}
                    onSelectSeries={onSelectMedia}
                  />
                )}

                {data.tv.length > 0 && (
                  <SingleRowCarousel
                    title={
                      <>
                        <Tv className="w-4 h-4 sm:w-5 sm:h-5 text-white/90 shrink-0" />
                        <span>مسلسلات {displayLabel}</span>
                      </>
                    }
                    actionLabel="العودة إلى الكل"
                    onAction={() => onSelectProvider(null)}
                  >
                    {data.tv.map((series) => (
                      <div
                        key={series.id}
                        className="w-[36vw] max-w-[155px] sm:w-[165px] lg:w-[180px] shrink-0 snap-start"
                      >
                        <DubSeriesCard
                          series={series}
                          onSelectSeries={onSelectMedia}
                          onQuickPlay={onPlayMedia}
                        />
                      </div>
                    ))}
                  </SingleRowCarousel>
                )}

                {data.movies.length > 0 && (
                  <SingleRowCarousel
                    title={
                      <>
                        <Film className="w-4 h-4 sm:w-5 sm:h-5 text-white/90 shrink-0" />
                        <span>أفلام {displayLabel}</span>
                      </>
                    }
                    actionLabel="العودة إلى الكل"
                    onAction={() => onSelectProvider(null)}
                  >
                    {data.movies.map((movie) => (
                      <div
                        key={movie.id}
                        className="w-[36vw] max-w-[155px] sm:w-[165px] lg:w-[180px] shrink-0 snap-start"
                      >
                        <DubSeriesCard
                          series={movie}
                          onSelectSeries={onSelectMedia}
                          onQuickPlay={onPlayMedia}
                        />
                      </div>
                    ))}
                  </SingleRowCarousel>
                )}
              </>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
};
