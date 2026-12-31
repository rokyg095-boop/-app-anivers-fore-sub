import React, { useState, useEffect } from 'react';
import { Play, Heart, Film } from 'lucide-react';
import { DubSeries, DubEpisode } from '../data/mockData.ts';
import { SOURCES_UPDATED_EVENT } from '../utils/videoSource';
import { isEpisodeAvailableForWatch } from '../config/nexstream';
import { useFavorites } from '../utils/favorites';

interface DubSeriesCardProps {
  series: DubSeries;
  onSelectSeries: (series: DubSeries) => void;
  onQuickPlay: (episode: DubEpisode, series: DubSeries) => void;
  variant?: 'poster' | 'wide';
}

function formatSeasonEpisodeBadge(series: DubSeries): string {
  if (series.category === 'movie') return 'فيلم كامل';
  const sCount = series.seasons?.length || 1;
  const eCount = series.episodesCount || series.episodes?.length || 0;
  const sLabel = sCount === 1 ? 'موسم' : 'مواسم';
  return eCount > 0 ? `${sCount} ${sLabel} · ${eCount} حلقة` : `${sCount} ${sLabel}`;
}

export const DubSeriesCard: React.FC<DubSeriesCardProps> = ({
  series,
  onSelectSeries,
  onQuickPlay,
  variant = 'poster',
}) => {
  const [, setVersionTick] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const { isFavorite, toggleFavorite } = useFavorites();

  useEffect(() => {
    const onUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(SOURCES_UPDATED_EVENT, onUpdate);
  }, []);

  const seriesEpisodes =
    series.episodes && series.episodes.length > 0
      ? series.episodes
      : series.seasons[0]?.episodes || [];
  const firstPlayableEpisode =
    seriesEpisodes.find((e) =>
      isEpisodeAvailableForWatch(e, series, series.tmdbId, series.seasons?.[0]?.seasonNumber || 1)
    ) || seriesEpisodes[0];

  const hasQuickPlay = Boolean(
    firstPlayableEpisode &&
      isEpisodeAvailableForWatch(
        firstPlayableEpisode,
        series,
        series.tmdbId,
        series.seasons?.[0]?.seasonNumber || 1
      )
  );

  const favorited = isFavorite(series.id);
  const badgeText = formatSeasonEpisodeBadge(series);

  // COMPACT WIDE CARD (Matches Reference Recommendation Card)
  if (variant === 'wide') {
    const wideSrc = series.bannerImage || series.coverImage;
    return (
      <div
        onClick={() => onSelectSeries(series)}
        className="group relative aspect-[16/9] w-full rounded-[20px] overflow-hidden bg-white/20 border border-white/45 hover:border-white shadow-[0_10px_26px_rgba(20,52,120,0.20)] cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
      >
        {wideSrc && !imgFailed ? (
          <img
            src={wideSrc}
            alt={series.title}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full bg-[#4a8ce0]/45 flex items-center justify-center">
            <Film className="w-7 h-7 text-white/70" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#162d6b]/80 via-[#1d3b8a]/15 to-transparent" />

        {/* Signature Crisp White Circle + Cobalt Blue Heart */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(series.id);
          }}
          aria-label={favorited ? 'إزالة من المفضلة' : 'أضف إلى المفضلة'}
          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
        >
          <Heart
            className={`w-3.5 h-3.5 text-[#305cc2] ${
              favorited ? 'fill-[#305cc2]' : 'fill-[#305cc2]/30'
            }`}
          />
        </button>

        <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1 text-right space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-white/95 tabular-nums">
              <span className="text-amber-200 font-bold shrink-0">★ {series.rating}</span>
              <span aria-hidden="true" className="text-white/60 shrink-0">·</span>
              <span className="whitespace-nowrap shrink-0">{badgeText}</span>
            </div>
            <h3 className="text-xs font-extrabold text-white leading-tight line-clamp-1 drop-shadow-sm">
              {series.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (hasQuickPlay && firstPlayableEpisode) {
                onQuickPlay(firstPlayableEpisode, series);
              } else {
                onSelectSeries(series);
              }
            }}
            aria-label={`تشغيل ${series.title}`}
            className="w-7 h-7 rounded-full bg-white hover:bg-blue-50 text-[#2e58b8] shadow-sm flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-[#2e58b8] translate-x-[0.5px]" />
          </button>
        </div>
      </div>
    );
  }

  // COMPACT PORTRAIT CARD (Exact Match to Reference "Favorite Character" Card!)
  const posterSrc = series.coverImage || series.bannerImage;
  return (
    <div
      onClick={() => onSelectSeries(series)}
      className="group relative aspect-[3/4] w-full rounded-[20px] overflow-hidden bg-white/20 border border-white/45 hover:border-white shadow-[0_10px_24px_rgba(20,52,120,0.22)] cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
    >
      {posterSrc && !imgFailed ? (
        <img
          src={posterSrc}
          alt={series.title}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="w-full h-full bg-[#4a8ce0]/45 flex items-center justify-center">
          <Film className="w-7 h-7 text-white/70" />
        </div>
      )}

      {/* Clean light-bottom cobalt scrim so character/poster artwork stays radiant */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/86 via-[#162b63]/16 to-transparent" />

      {/* Signature Reference Badge: Crisp White Circle + Cobalt Blue Heart */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite(series.id);
        }}
        aria-label={favorited ? 'إزالة من المفضلة' : 'أضف إلى المفضلة'}
        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        <Heart
          className={`w-3.5 h-3.5 text-[#305cc2] ${
            favorited ? 'fill-[#305cc2]' : 'fill-[#305cc2]/30'
          }`}
        />
      </button>

      {/* Bottom Compact Title & Season/Episode Badge */}
      <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 flex items-end justify-between gap-1.5">
        <div className="min-w-0 flex-1 text-right space-y-0.5">
          <h3 className="text-[11px] sm:text-xs font-black text-white leading-tight line-clamp-1 drop-shadow-sm">
            {series.title}
          </h3>
          <div className="text-[9px] sm:text-[10px] font-semibold text-white/90 whitespace-nowrap shrink-0 tabular-nums overflow-hidden text-ellipsis">
            <span className="whitespace-nowrap shrink-0">{badgeText}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (hasQuickPlay && firstPlayableEpisode) {
              onQuickPlay(firstPlayableEpisode, series);
            } else {
              onSelectSeries(series);
            }
          }}
          aria-label={`تشغيل ${series.title}`}
          className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white hover:bg-blue-50 text-[#2e58b8] shadow-sm flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
        >
          <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-[#2e58b8] translate-x-[0.5px]" />
        </button>
      </div>
    </div>
  );
};
