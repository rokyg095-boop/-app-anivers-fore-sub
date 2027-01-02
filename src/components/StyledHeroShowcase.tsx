import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Check,
  Info,
  ChevronRight,
  ChevronLeft,
  Search,
  Sparkles,
  Heart,
} from 'lucide-react';
import { Comic, DubEpisode, DubSeries } from '../data/mockData.ts';
import { isEpisodeAvailableForWatch } from '../config/nexstream.ts';
import { useFavorites } from '../utils/favorites.ts';
import { SiteStyleId } from '../utils/siteStyle.ts';
import { HeroSection } from './HeroSection.tsx';
import { AppleTvHeroCarousel } from './AppleTvHeroCarousel.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { WatchHistoryItem } from '../utils/watchHistory.ts';

import { HomeFilterId } from './Navbar.tsx';
import { TmdbBatchTrailerEntry } from '../utils/tmdbMetadata.ts';
import { useSeriesSeasonBadge } from '../utils/seriesSeasonBadge.ts';

const StyledSeasonEpisodeText: React.FC<{ series: DubSeries; className?: string }> = ({
  series,
  className = '',
}) => {
  const badge = useSeriesSeasonBadge(series);
  return (
    <span
      className={`${className} ${badge.isLoading ? 'opacity-70 animate-pulse' : ''}`}
    >
      {badge.text}
    </span>
  );
};

interface StyledHeroShowcaseProps {
  styleId: SiteStyleId;
  featuredWorks: DubSeries[];
  allWorks?: DubSeries[];
  trailersMap?: Record<string, TmdbBatchTrailerEntry>;
  providerKey?: string | null;
  providerLabel?: string | null;
  isLoading?: boolean;
  comics: Comic[];
  watchHistory?: WatchHistoryItem[];
  activeHomeFilter?: HomeFilterId;
  onSelectHomeFilter?: (filter: HomeFilterId) => void;
  onSelectMedia: (series: DubSeries) => void;
  onPlayMedia: (episode: DubEpisode, series: DubSeries) => void;
  onSelectComic: (comic: Comic) => void;
  onReadComic: (comic: Comic) => void;
  onOpenSearch: () => void;
  onResumeHistory?: (item: WatchHistoryItem) => void;
  onSeeAllSuggestions?: () => void;
  onStartWatchParty?: (episode: DubEpisode, series: DubSeries, seasonNum: number) => void;
}

function getFirstPlayableEpisode(series: DubSeries): DubEpisode | undefined {
  const list =
    series.episodes && series.episodes.length > 0
      ? series.episodes
      : series.seasons?.[0]?.episodes || [];
  return (
    list.find((ep) =>
      isEpisodeAvailableForWatch(
        ep,
        series,
        series.tmdbId,
        series.seasons?.[0]?.seasonNumber || 1
      )
    ) || list[0]
  );
}

function getCategoryLabel(series: DubSeries): string {
  return series.category === 'movie'
    ? 'الأفلام السينمائية'
    : series.category === 'anime'
    ? 'عالم الأنمي'
    : series.category === 'tv'
    ? 'المسلسلات التلفزيونية'
    : 'قسم الأنميشن والكرتون';
}

export const StyledHeroShowcase: React.FC<StyledHeroShowcaseProps> = ({
  styleId,
  featuredWorks,
  allWorks,
  trailersMap,
  providerKey = null,
  providerLabel = null,
  isLoading = false,
  comics,
  watchHistory,
  activeHomeFilter,
  onSelectHomeFilter,
  onSelectMedia,
  onPlayMedia,
  onSelectComic,
  onReadComic,
  onOpenSearch,
  onResumeHistory,
  onSeeAllSuggestions,
  onStartWatchParty,
}) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const [activeIdx, setActiveIdx] = useState<number>(0);

  useEffect(() => {
    setActiveIdx(0);
  }, [providerKey, featuredWorks]);

  const orderedWorks = useMemo(() => {
    const priorityIds = [
      'over-the-garden-wall',
      'avatar-the-last-airbender',
      'adventure-time-dub',
      'amphibia-dub',
      'spider-man-across-the-spider-verse',
      'harry-potter-and-the-philosophers-stone',
      'naruto',
      'the-fragrant-flower-blooms-with-dignity',
      'fionna-and-cake',
    ];
    return [...featuredWorks].sort((a, b) => {
      const idxA = priorityIds.indexOf(a.id);
      const idxB = priorityIds.indexOf(b.id);
      if (idxA === -1 && idxB === -1) return 0;
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
  }, [featuredWorks]);

  if (styleId === 'cinema-aura') {
    return (
      <HeroSection
        featuredWorks={featuredWorks}
        allWorks={allWorks}
        comics={comics}
        watchHistory={watchHistory}
        activeHomeFilter={activeHomeFilter}
        onSelectHomeFilter={onSelectHomeFilter}
        onSelectMedia={onSelectMedia}
        onPlayMedia={onPlayMedia}
        onSelectComic={onSelectComic}
        onReadComic={onReadComic}
        onResumeHistory={onResumeHistory}
        onSeeAllSuggestions={onSeeAllSuggestions}
        onStartWatchParty={onStartWatchParty}
      />
    );
  }

  if (styleId === 'apple-tv-glass') {
    return (
      <AppleTvHeroCarousel
        key={`hero-provider-${providerKey || 'all'}`}
        works={orderedWorks}
        trailersMap={trailersMap}
        isLoading={isLoading}
        providerLabel={providerLabel}
        onSelectMedia={onSelectMedia}
        onPlayMedia={onPlayMedia}
      />
    );
  }

  const total = orderedWorks.length;
  if (total === 0) return null;

  const safeIdx = ((activeIdx % total) + total) % total;
  const activeWork = orderedWorks[safeIdx];
  const activeFav = isFavorite(activeWork.id);
  const firstEp = getFirstPlayableEpisode(activeWork);
  const artSrc = activeWork.coverImage || activeWork.bannerImage;

  const wrapIdx = (offset: number) => ((safeIdx + offset) % total + total) % total;

  const handlePlayActive = () => {
    if (firstEp) {
      onPlayMedia(firstEp, activeWork);
    } else {
      onSelectMedia(activeWork);
    }
  };

  // =========================================================================
  // STYLE 2: Spider-Verse Dramatic Focal Stage (Template 1 inspiration)
  // =========================================================================
  if (styleId === 'spiderverse-stage') {
    const previewStrip = orderedWorks.slice(0, 6);
    return (
      <section className="relative w-full overflow-hidden border-b border-white/25 pt-[calc(3.25rem+env(safe-area-inset-top))] lg:pt-20">
        {/* Soft Blue Glass Atmosphere */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <img
            key={`sv-bg-${activeWork.id}`}
            src={artSrc}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover scale-125 blur-3xl opacity-30 saturate-125 transition-all duration-700"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1a438d]/75 via-[#2c6cc4]/42 to-[#1f4fa2]/52" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-8 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Right: Dramatic Display Typography & Actions */}
            <div className="lg:col-span-7 text-right space-y-4 order-2 lg:order-1">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-sky-100 font-bold">
                <span className="whitespace-nowrap shrink-0">{getCategoryLabel(activeWork)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-white tabular-nums whitespace-nowrap shrink-0">★ {activeWork.rating}</span>
                <span aria-hidden="true">·</span>
                <StyledSeasonEpisodeText
                  series={activeWork}
                  className="text-white/90 tabular-nums whitespace-nowrap shrink-0"
                />
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight leading-[1.12] [text-wrap:balance] drop-shadow-sm">
                {activeWork.title}
              </h1>

              <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-xl line-clamp-3">
                {activeWork.synopsis}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handlePlayActive}
                  className="min-h-[46px] px-7 py-2.5 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-sm shadow-sm flex items-center gap-2 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-[#1b3268]" />
                  <span>مشاهدة الآن</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectMedia(activeWork)}
                  className="min-h-[46px] px-5 py-2.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <Info className="w-4 h-4 text-sky-100" />
                  <span>التفاصيل والمواسم</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleFavorite(activeWork.id)}
                  className={`min-h-[46px] min-w-[46px] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                    activeFav
                      ? 'bg-white border-white text-[#2e58b8]'
                      : 'glass-pill glass-pill-hover text-white'
                  }`}
                  aria-label="المفضلة"
                >
                  {activeFav ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Left: Floating Dynamic Focal Poster with Frosted Blue Ring Halo */}
            <div className="lg:col-span-5 flex items-center justify-center order-1 lg:order-2">
              <div
                onClick={() => onSelectMedia(activeWork)}
                className="relative w-56 sm:w-64 md:w-72 aspect-[2/3] cursor-pointer group"
              >
                <div
                  aria-hidden="true"
                  className="absolute -inset-4 rounded-[2rem] border-2 border-white/45 rotate-6 group-hover:rotate-3 transition-transform duration-500"
                />
                <div
                  aria-hidden="true"
                  className="absolute -inset-6 rounded-full bg-sky-300/20 blur-2xl"
                />
                <div className="relative w-full h-full rounded-3xl overflow-hidden border-2 border-white/55 shadow-[0_24px_60px_rgba(14,42,106,0.35)] -rotate-2 group-hover:rotate-0 transition-transform duration-300">
                  <img
                    key={`sv-poster-${activeWork.id}`}
                    src={artSrc}
                    alt={activeWork.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/65 via-transparent to-transparent" />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Trailer/Scene Switcher Strip with White Glass Arrows */}
          <div className="pt-4 border-t border-white/25 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveIdx((p) => p - 1)}
              className="w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#2e58b8] flex items-center justify-center shadow-sm cursor-pointer shrink-0 transition-transform active:scale-95"
              aria-label="العمل السابق"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <div className="flex-1 flex items-center gap-3 overflow-x-auto py-1">
              {previewStrip.map((work, i) => {
                const selected = work.id === activeWork.id;
                return (
                  <button
                    key={work.id}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    className={`group relative w-40 sm:w-48 aspect-video rounded-xl overflow-hidden border shrink-0 cursor-pointer transition-all ${
                      selected
                        ? 'border-white ring-2 ring-white/55 scale-[1.02]'
                        : 'border-white/30 hover:border-white/70 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={work.bannerImage || work.coverImage}
                      alt={work.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/80 via-[#162b63]/18 to-transparent" />
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-8 h-8 rounded-full bg-white/90 text-[#2e58b8] flex items-center justify-center shadow-sm">
                        <Play className="w-3.5 h-3.5 fill-[#2e58b8] translate-x-[1px]" />
                      </span>
                    </span>
                    <div className="absolute inset-x-0 bottom-0 p-2 text-right">
                      <div className="text-[11px] font-black text-white line-clamp-1">
                        {work.title}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setActiveIdx((p) => p + 1)}
              className="w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#2e58b8] flex items-center justify-center shadow-sm cursor-pointer shrink-0 transition-transform active:scale-95"
              aria-label="العمل التالي"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STYLE 3: Netflix 3D Perspective Wing Stage (Template 2 inspiration)
  // =========================================================================
  if (styleId === 'netflix-3d') {
    const offsets = [-2, -1, 0, 1, 2];
    const continueWatchingWorks = orderedWorks.slice(0, 6);

    return (
      <section className="relative w-full overflow-hidden border-b border-white/25 pt-[calc(3.5rem+env(safe-area-inset-top))] lg:pt-24 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* 3D Perspective Showcase Row: Wing Cards Flanking Prominent Center Card */}
          <div
            className="relative flex items-center justify-center min-h-[340px] sm:min-h-[410px]"
            style={{ perspective: '1400px' }}
          >
            {/* Left / Right White Circular Navigation Arrows */}
            <button
              type="button"
              onClick={() => setActiveIdx((p) => p - 1)}
              className="absolute right-1 sm:right-4 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-neutral-950 flex items-center justify-center shadow-xl cursor-pointer transition-transform active:scale-95"
              aria-label="السابق"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveIdx((p) => p + 1)}
              className="absolute left-1 sm:left-4 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-neutral-950 flex items-center justify-center shadow-xl cursor-pointer transition-transform active:scale-95"
              aria-label="التالي"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-center gap-2 sm:gap-4 w-full overflow-hidden py-4" dir="ltr">
              {offsets.map((offset) => {
                const idx = wrapIdx(offset);
                const work = orderedWorks[idx];
                const isCenter = offset === 0;
                const workFav = isFavorite(work.id);

                if (Math.abs(offset) === 2) {
                  return (
                    <button
                      key={`wing2-${offset}-${work.id}`}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        transform: `rotateY(${offset < 0 ? 28 : -28}deg) scale(0.84)`,
                      }}
                      className="hidden md:block relative w-32 lg:w-40 aspect-[2/3] rounded-xl overflow-hidden border border-white/15 opacity-55 hover:opacity-85 transition-all duration-300 cursor-pointer shrink-0 shadow-2xl"
                    >
                      <img
                        src={work.coverImage || work.bannerImage}
                        alt={work.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  );
                }

                if (Math.abs(offset) === 1) {
                  return (
                    <button
                      key={`wing1-${offset}-${work.id}`}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        transform: `rotateY(${offset < 0 ? 18 : -18}deg) scale(0.92)`,
                      }}
                      className="hidden sm:block relative w-40 md:w-48 lg:w-56 aspect-[2/3] rounded-2xl overflow-hidden border border-white/20 opacity-80 hover:opacity-100 transition-all duration-300 cursor-pointer shrink-0 shadow-2xl"
                    >
                      <img
                        src={work.coverImage || work.bannerImage}
                        alt={work.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-3 text-right" dir="rtl">
                        <div className="text-xs font-black text-white line-clamp-1">
                          {work.title}
                        </div>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={`center-${work.id}`}
                    className="relative z-30 w-64 sm:w-72 md:w-80 aspect-[3/4] rounded-[24px] overflow-hidden border-2 border-white/60 shadow-[0_24px_60px_rgba(14,42,106,0.38)] shrink-0 glass-card-surface"
                    dir="rtl"
                  >
                    <img
                      src={work.coverImage || work.bannerImage}
                      alt={work.title}
                      onClick={() => onSelectMedia(work)}
                      className="w-full h-full object-cover cursor-pointer"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#142d6e]/88 via-[#1f4496]/30 to-transparent pointer-events-none" />

                    {/* Top Rating & Duration Row */}
                    <div className="absolute top-3 inset-x-3 flex items-center justify-between text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-white/95 text-[#2e58b8] font-black tabular-nums whitespace-nowrap shrink-0">
                        ★ {work.rating}
                      </span>
                      <StyledSeasonEpisodeText
                        series={work}
                        className="text-white/95 drop-shadow whitespace-nowrap shrink-0"
                      />
                    </div>

                    {/* Centered Bottom Title + Harmonized Blue Glass & White Buttons */}
                    <div className="absolute inset-x-0 bottom-0 p-4 text-center space-y-2.5">
                      <div className="text-[11px] text-sky-100 font-bold">
                        {getCategoryLabel(work)}
                      </div>
                      <h1 className="text-xl sm:text-2xl font-black text-white leading-tight line-clamp-2 drop-shadow">
                        {work.title}
                      </h1>

                      <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handlePlayActive}
                          className="min-h-[40px] px-4 py-1.5 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-[#1b3268]" />
                          <span>مشاهدة</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleFavorite(work.id)}
                          className="min-h-[40px] px-4 py-1.5 rounded-full glass-pill glass-pill-hover text-white font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          {workFav ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{workFav ? 'في قائمتي' : 'أضف لقائمتي'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Inline Centered Search Bar */}
          <div className="max-w-md mx-auto text-center space-y-2">
            <button
              type="button"
              onClick={onOpenSearch}
              className="glass-pill glass-pill-hover w-full h-11 px-4 rounded-full flex items-center justify-between text-xs text-white/90 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2">
                <Search className="w-4 h-4 text-sky-100" />
                <span>ابحث بالاسم أو التصنيف...</span>
              </span>
              <span className="text-white font-black">بحث</span>
            </button>
            <div className="text-[11px] text-white/80">
              أنميشن · أفلام · أنمي · مسلسلات تلفزيونية · كوميكس
            </div>
          </div>

          {/* Bottom Continue Watching / Quick Episodes Widescreen Strip */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-black text-white">
                متابعة المشاهدة وأبرز أعمالك
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveIdx((p) => p - 1)}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  aria-label="السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIdx((p) => p + 1)}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  aria-label="التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {continueWatchingWorks.map((work) => {
                const ep = getFirstPlayableEpisode(work);
                return (
                  <button
                    key={work.id}
                    type="button"
                    onClick={() => (ep ? onPlayMedia(ep, work) : onSelectMedia(work))}
                    className="group text-right space-y-1.5 cursor-pointer"
                  >
                    <div className="relative aspect-video rounded-xl overflow-hidden glass-card-surface border border-white/35 group-hover:border-white transition-colors">
                      <img
                        src={work.bannerImage || work.coverImage}
                        alt={work.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-[#162b63]/20 group-hover:bg-[#162b63]/10 transition-colors flex items-center justify-center">
                        <span className="w-8 h-8 rounded-full bg-white text-[#2e58b8] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                          <Play className="w-3.5 h-3.5 fill-[#2e58b8]" />
                        </span>
                      </div>
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-1">
                      {work.title}
                    </div>
                    <div className="text-[11px] text-white/85 line-clamp-1 whitespace-nowrap">
                      {ep ? `الحلقة ${ep.episodeNumber}` : <StyledSeasonEpisodeText series={work} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STYLE 4: Oli Studio Panoramic Curved Fan Stage (Template 3 inspiration)
  // =========================================================================
  if (styleId === 'oli-studio') {
    const fanOffsets = [-2, -1, 0, 1, 2];
    return (
      <section className="relative w-full overflow-hidden border-b border-white/25 pt-[calc(3.5rem+env(safe-area-inset-top))] lg:pt-24 pb-12">
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#1f4ea0]/35 via-[#3074ce]/20 to-transparent"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
          {/* Centered Cat Logo Emblem + Studio Heading */}
          <div className="flex flex-col items-center gap-2.5">
            <BrandLogo size="md" />
            <div className="text-base sm:text-lg font-black tracking-tight text-white">
              AniVerse Studio
            </div>
          </div>

          {/* Panoramic Curved Horizontal Gallery Fan of User's Works */}
          <div
            className="relative flex items-center justify-center gap-2.5 sm:gap-4 py-4 overflow-hidden"
            style={{ perspective: '1300px' }}
            dir="ltr"
          >
            {fanOffsets.map((offset) => {
              const idx = wrapIdx(offset);
              const work = orderedWorks[idx];
              const isCenter = offset === 0;
              const abs = Math.abs(offset);

              return (
                <button
                  key={`fan-${offset}-${work.id}`}
                  type="button"
                  onClick={() => (isCenter ? onSelectMedia(work) : setActiveIdx(idx))}
                  style={{
                    transform: `translateY(${abs * 10}px) rotateY(${
                      offset * -14
                    }deg) scale(${isCenter ? 1.06 : abs === 1 ? 0.96 : 0.88})`,
                  }}
                  className={`relative rounded-[20px] overflow-hidden border transition-all duration-300 cursor-pointer shrink-0 glass-card-surface ${
                    abs === 2 ? 'hidden md:block w-36 lg:w-44' : 'w-28 sm:w-44 md:w-48'
                  } aspect-[2/3] ${
                    isCenter
                      ? 'border-white ring-2 ring-white/55 shadow-[0_24px_60px_rgba(14,42,106,0.38)] z-20'
                      : 'border-white/35 opacity-85 hover:opacity-100 z-10'
                  }`}
                >
                  <img
                    src={work.coverImage || work.bannerImage}
                    alt={work.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/82 via-transparent to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-2.5 text-right" dir="rtl">
                    <div className="text-[10px] text-sky-100 font-bold tabular-nums whitespace-nowrap">
                      ★ {work.rating}
                    </div>
                    <div className="text-xs font-black text-white line-clamp-1">
                      {work.title}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Poetic Active Work Summary + Dual Pill CTAs */}
          <div className="max-w-xl mx-auto space-y-3">
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
              {activeWork.title}
            </h1>
            <p className="text-xs sm:text-sm text-white/70 leading-relaxed line-clamp-2">
              {activeWork.synopsis}
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveIdx((p) => p - 1)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                aria-label="العمل السابق"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handlePlayActive}
                className="min-h-[44px] px-6 py-2 rounded-full bg-white text-[#1b3268] hover:bg-sky-50 font-black text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-colors shadow-lg"
              >
                <Play className="w-4 h-4 fill-[#1b3268]" />
                <span>مشاهدة الآن</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectMedia(activeWork)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-white font-bold text-xs sm:text-sm cursor-pointer transition-colors"
              >
                التفاصيل والمواسم
              </button>

              <button
                type="button"
                onClick={() => setActiveIdx((p) => p + 1)}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                aria-label="العمل التالي"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STYLE 5: Aurora Glass Split Stage
  // =========================================================================
  if (styleId === 'aurora-glass') {
    return (
      <section className="relative w-full overflow-hidden border-b border-white/25 pt-[calc(3.5rem+env(safe-area-inset-top))] lg:pt-24 pb-10">
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-[28px] glass-window p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 text-right space-y-4">
              <div className="text-xs font-bold text-sky-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span className="whitespace-nowrap shrink-0">{getCategoryLabel(activeWork)} · ★ {activeWork.rating}</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight drop-shadow-sm">
                {activeWork.title}
              </h1>
              <p className="text-sm text-white/90 leading-relaxed line-clamp-3">
                {activeWork.synopsis}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handlePlayActive}
                  className="min-h-[44px] px-6 py-2 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-[#1b3268]" />
                  <span>تشغيل</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMedia(activeWork)}
                  className="min-h-[44px] px-5 py-2 rounded-full glass-pill glass-pill-hover text-white font-bold text-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  التفاصيل
                </button>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3">
                {orderedWorks.slice(0, 7).map((w, i) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    className={`w-14 h-20 rounded-xl overflow-hidden border shrink-0 cursor-pointer transition-all ${
                      w.id === activeWork.id
                        ? 'border-white ring-2 ring-white/55 scale-105'
                        : 'border-white/30 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={w.coverImage || w.bannerImage}
                      alt={w.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center">
              <div
                onClick={() => onSelectMedia(activeWork)}
                className="w-60 sm:w-72 aspect-[2/3] rounded-3xl overflow-hidden border-2 border-white/55 shadow-[0_24px_60px_rgba(14,42,106,0.34)] cursor-pointer hover:scale-[1.02] transition-transform"
              >
                <img
                  src={artSrc}
                  alt={activeWork.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STYLE 6: Blue Glass Crisp Stage
  // =========================================================================
  if (styleId === 'cyber-neon') {
    return (
      <section className="relative w-full overflow-hidden border-b border-white/25 pt-[calc(3.5rem+env(safe-area-inset-top))] lg:pt-24 pb-10">
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-[28px] glass-indigo-panel p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 text-right space-y-4">
              <div className="text-xs font-mono font-bold text-sky-100 tracking-wide whitespace-nowrap">
                {getCategoryLabel(activeWork)} · ★ {activeWork.rating} ·{' '}
                <StyledSeasonEpisodeText series={activeWork} />
              </div>
              <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight drop-shadow-sm">
                {activeWork.title}
              </h1>
              <p className="text-sm text-white/90 leading-relaxed line-clamp-3">
                {activeWork.synopsis}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handlePlayActive}
                  className="min-h-[44px] px-6 py-2 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-[#1b3268]" />
                  <span>تشغيل الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMedia(activeWork)}
                  className="min-h-[44px] px-5 py-2 rounded-full glass-pill glass-pill-hover text-white font-bold text-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  المواسم والتفاصيل
                </button>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveIdx((p) => p - 1)}
                  className="px-3 py-1.5 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer"
                >
                  السابق
                </button>
                <span className="text-xs font-mono text-white/85 tabular-nums whitespace-nowrap shrink-0">
                  {safeIdx + 1} / {total}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveIdx((p) => p + 1)}
                  className="px-3 py-1.5 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer"
                >
                  التالي
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center">
              <div
                onClick={() => onSelectMedia(activeWork)}
                className="relative w-60 sm:w-72 aspect-[2/3] p-1.5 rounded-3xl border border-white/50 glass-azure-panel shadow-[0_24px_60px_rgba(14,42,106,0.34)] cursor-pointer"
              >
                <img
                  src={artSrc}
                  alt={activeWork.title}
                  className="w-full h-full object-cover rounded-2xl"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STYLE 7: Sakura Warm Ivory Light Editorial Stage
  // =========================================================================
  return (
    <section className="relative w-full overflow-hidden bg-[#f6f2eb] text-neutral-900 border-b border-neutral-300/80 py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="rounded-3xl bg-white border border-neutral-200/90 shadow-xl p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 text-right space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-rose-600">
              <span>{getCategoryLabel(activeWork)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 tabular-nums">★ {activeWork.rating}</span>
              <span aria-hidden="true">·</span>
              <StyledSeasonEpisodeText series={activeWork} className="text-neutral-600" />
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-neutral-950 leading-tight">
              {activeWork.title}
            </h1>

            <p className="text-sm sm:text-base text-neutral-600 leading-relaxed line-clamp-3">
              {activeWork.synopsis}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handlePlayActive}
                className="min-h-[46px] px-7 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-black text-sm shadow-lg shadow-rose-200 flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>مشاهدة الآن</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectMedia(activeWork)}
                className="min-h-[46px] px-5 py-2.5 rounded-full bg-neutral-100 hover:bg-neutral-200 border border-neutral-300 text-neutral-900 font-bold text-sm cursor-pointer"
              >
                التفاصيل والمواسم
              </button>

              <button
                type="button"
                onClick={() => toggleFavorite(activeWork.id)}
                className={`min-h-[46px] min-w-[46px] rounded-full border flex items-center justify-center cursor-pointer ${
                  activeFav
                    ? 'bg-rose-50 border-rose-400 text-rose-600'
                    : 'bg-neutral-100 border-neutral-300 text-neutral-700'
                }`}
                aria-label="المفضلة"
              >
                <Heart className={`w-5 h-5 ${activeFav ? 'fill-rose-600' : ''}`} />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div
              onClick={() => onSelectMedia(activeWork)}
              className="w-56 sm:w-68 aspect-[2/3] rounded-3xl overflow-hidden border border-neutral-200 shadow-2xl cursor-pointer hover:-translate-y-1 transition-transform"
            >
              <img
                src={artSrc}
                alt={activeWork.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>

        {/* Light Paper Poster Rail */}
        <div className="flex items-center gap-3 overflow-x-auto pb-2">
          {orderedWorks.map((work, i) => (
            <button
              key={work.id}
              type="button"
              onClick={() => setActiveIdx(i)}
              className={`w-28 sm:w-32 shrink-0 rounded-2xl overflow-hidden border transition-all cursor-pointer bg-white shadow ${
                work.id === activeWork.id
                  ? 'border-rose-500 ring-2 ring-rose-400/50 -translate-y-1'
                  : 'border-neutral-200 hover:border-neutral-400'
              }`}
            >
              <div className="aspect-[2/3] w-full overflow-hidden">
                <img
                  src={work.coverImage || work.bannerImage}
                  alt={work.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="p-2 text-right">
                <div className="text-[11px] font-black text-neutral-900 line-clamp-1">
                  {work.title}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
