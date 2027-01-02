import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Check,
  Info,
  ChevronRight,
  ChevronLeft,
  MoreVertical,
  Users,
  Flame,
  Heart,
} from 'lucide-react';
import { Comic, DubEpisode, DubSeries } from '../data/mockData.ts';
import { isEpisodeAvailableForWatch } from '../config/nexstream';
import { useFavorites } from '../utils/favorites';
import {
  WatchHistoryItem,
  formatWatchTime,
} from '../utils/watchHistory.ts';
import { HOME_FILTERS, HomeFilterId } from './Navbar.tsx';
import {
  formatSeriesSeasonEpisode,
  useSeriesSeasonBadge,
} from '../utils/seriesSeasonBadge.ts';

interface HeroSectionProps {
  featuredWorks: DubSeries[];
  allWorks?: DubSeries[];
  comics: Comic[];
  watchHistory?: WatchHistoryItem[];
  activeHomeFilter?: HomeFilterId;
  onSelectHomeFilter?: (filter: HomeFilterId) => void;
  onSelectMedia: (series: DubSeries) => void;
  onPlayMedia: (episode: DubEpisode, series: DubSeries) => void;
  onSelectComic: (comic: Comic) => void;
  onReadComic: (comic: Comic) => void;
  onResumeHistory?: (item: WatchHistoryItem) => void;
  onSeeAllSuggestions?: () => void;
  onStartWatchParty?: (episode: DubEpisode, series: DubSeries, seasonNum: number) => void;
}

function getCategoryLabel(series: DubSeries): string {
  if (series.category === 'movie') return 'فيلم';
  if (series.category === 'anime') return 'أنمي';
  if (series.category === 'tv') return 'مسلسل';
  return 'كرتون';
}

const HeroSeasonEpisodeBadge: React.FC<{ series: DubSeries }> = ({ series }) => {
  const badge = useSeriesSeasonBadge(series);
  return (
    <span
      className={`tabular-nums whitespace-nowrap shrink-0 ${
        badge.isLoading ? 'opacity-70 animate-pulse' : ''
      }`}
    >
      {badge.text}
    </span>
  );
};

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

export const HeroSection: React.FC<HeroSectionProps> = ({
  featuredWorks,
  allWorks,
  watchHistory = [],
  activeHomeFilter = 'all',
  onSelectHomeFilter,
  onSelectMedia,
  onPlayMedia,
  onResumeHistory,
  onSeeAllSuggestions,
  onStartWatchParty,
}) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const [spotlightIndex, setSpotlightIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const optionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setSpotlightIndex(0);
    setOptionsOpen(false);
  }, [activeHomeFilter]);

  const sourcePool =
    featuredWorks.length > 0 ? featuredWorks : allWorks && allWorks.length > 0 ? allWorks : [];

  const spotlightWorks = useMemo(() => {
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
    return [...sourcePool].sort((a, b) => {
      const idxA = priorityIds.indexOf(a.id);
      const idxB = priorityIds.indexOf(b.id);
      if (idxA === -1 && idxB === -1) return (b.rating || 0) - (a.rating || 0);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
  }, [sourcePool]);

  const safeIndex =
    spotlightWorks.length > 0 ? spotlightIndex % spotlightWorks.length : 0;
  const activeWork = spotlightWorks[safeIndex] || sourcePool[0];

  useEffect(() => {
    if (spotlightWorks.length <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setSpotlightIndex((prev) => (prev + 1) % spotlightWorks.length);
    }, 9500);
    return () => window.clearInterval(timer);
  }, [spotlightWorks.length, isPaused]);

  if (!activeWork) return null;

  const activeFavorite = isFavorite(activeWork.id);
  const firstEpisode = getFirstPlayableEpisode(activeWork);
  const heroArtSrc = activeWork.bannerImage || activeWork.coverImage;
  const fallbackAll = allWorks && allWorks.length > 0 ? allWorks : spotlightWorks;

  // "التوصيات" (Royal-Indigo glass panel — 3 wide compact cards matching reference)
  const recommendationPool = [
    ...spotlightWorks.filter((w) => w.id !== activeWork.id),
    ...fallbackAll.filter(
      (w) => w.id !== activeWork.id && !spotlightWorks.some((s) => s.id === w.id)
    ),
  ];
  const sideRecommendations = recommendationPool.slice(0, 3);
  const mobileRecommendations = recommendationPool.slice(0, 6);

  // "متابعة المشاهدة" (Azure glass panel — 3 compact rows matching reference)
  const historyRows: {
    key: string;
    title: string;
    meta: string;
    thumb: string;
    progressPct: number;
    onClick: () => void;
  }[] = watchHistory.slice(0, 3).map((h) => ({
    key: `hist-${h.seriesId}`,
    title: h.seriesTitle,
    meta: `موسم ${h.seasonNumber} · حلقة ${h.episodeNumber}${
      h.currentTime > 0 ? ` · ${formatWatchTime(h.currentTime)}` : ''
    }`,
    thumb: h.thumbnail || '',
    progressPct:
      h.duration > 0 ? Math.min(100, Math.round((h.currentTime / h.duration) * 100)) : 0,
    onClick: () => onResumeHistory?.(h),
  }));

  if (historyRows.length < 3) {
    const usedIds = new Set<string>([
      activeWork.id,
      ...sideRecommendations.map((w) => w.id),
      ...watchHistory.map((h) => h.seriesId),
    ]);
    const fillers = fallbackAll
      .filter((w) => !usedIds.has(w.id))
      .slice(0, 3 - historyRows.length);
    fillers.forEach((w) => {
      const ep = getFirstPlayableEpisode(w);
      historyRows.push({
        key: `pick-${w.id}`,
        title: w.title,
        meta: formatSeriesSeasonEpisode(w),
        thumb: w.coverImage || w.bannerImage,
        progressPct: 0,
        onClick: () => (ep ? onPlayMedia(ep, w) : onSelectMedia(w)),
      });
    });
  }

  // "قد يعجبك" (Exact Reference Card Shelf: 4–5 crisp portrait cards with white circle cobalt heart!)
  const usedForTop = new Set<string>([
    activeWork.id,
    ...sideRecommendations.slice(0, 2).map((w) => w.id),
  ]);
  const suggestions = [
    ...spotlightWorks.filter((w) => !usedForTop.has(w.id)),
    ...fallbackAll.filter((w) => !usedForTop.has(w.id) && !spotlightWorks.some((s) => s.id === w.id)),
    ...fallbackAll.filter((w) => usedForTop.has(w.id) && w.id !== activeWork.id),
  ].slice(0, 5);

  return (
    <section
      className="relative w-full overflow-x-hidden pt-[calc(3.25rem+env(safe-area-inset-top))] lg:pt-[86px] pb-2"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="relative z-10 max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8 space-y-4 lg:space-y-0">
        {/* Mobile Frosted Sky-Blue Glass Filter Chips */}
        {onSelectHomeFilter && (
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pt-1">
            {HOME_FILTERS.map((filter) => {
              const active = activeHomeFilter === filter.id;
              return (
                <button
                  key={`mob-filter-${filter.id}`}
                  type="button"
                  onClick={() => onSelectHomeFilter(filter.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] border backdrop-blur-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'glass-pill border-white/45 text-white font-extrabold'
                      : 'bg-white/22 text-white border-white/35 hover:bg-white/32 font-semibold'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        )}

        {/* MAIN LUMINOUS SKY-BLUE FROSTED GLASS WINDOW (Exact Umamusume Spatial Container) */}
        <div className="lg:rounded-[30px] lg:glass-window lg:p-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch">
            {/* SIDE COLUMN (Right in RTL): Deep Indigo "التوصيات" + Azure "متابعة المشاهدة" */}
            <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4 min-w-0">
              {/* Top Panel: التوصيات (Royal Indigo Frosted Glass) */}
              <div className="rounded-[22px] glass-indigo-panel p-3.5 flex flex-col gap-2.5 min-w-0">
                <h2 className="text-[15px] font-black text-white px-0.5 drop-shadow-sm">
                  التوصيات
                </h2>

                <div className="flex flex-col gap-2.5">
                  {sideRecommendations.map((item) => {
                    const ep = getFirstPlayableEpisode(item);
                    return (
                      <div
                        key={item.id}
                        onClick={() => onSelectMedia(item)}
                        className="group relative w-full h-[88px] rounded-[16px] overflow-hidden border border-white/40 hover:border-white cursor-pointer transition-all shadow-sm"
                      >
                        <img
                          src={item.bannerImage || item.coverImage}
                          alt={item.title}
                          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#162a64]/80 via-[#162a64]/12 to-transparent" />

                        <div className="absolute inset-x-0 bottom-0 p-2 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 text-right">
                            <div className="text-[11px] font-extrabold text-white truncate drop-shadow-sm">
                              {item.title}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (ep) {
                                onPlayMedia(ep, item);
                              } else {
                                onSelectMedia(item);
                              }
                            }}
                            aria-label={`تشغيل ${item.title}`}
                            className="w-6 h-6 rounded-full bg-white hover:bg-blue-50 text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm transition-transform active:scale-95 cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-[#2e58b8] translate-x-[0.5px]" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Panel: متابعة المشاهدة (Azure Sky Frosted Glass) */}
              <div className="flex-1 rounded-[22px] glass-azure-panel p-3.5 flex flex-col gap-2.5 min-w-0">
                <h2 className="text-[15px] font-black text-white px-0.5 drop-shadow-sm">
                  متابعة المشاهدة
                </h2>

                <div className="flex flex-col gap-2 flex-1 justify-between">
                  {historyRows.map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={row.onClick}
                      className="group flex items-center gap-2.5 p-1.5 rounded-2xl bg-white/15 hover:bg-white/26 border border-white/28 text-right cursor-pointer transition-colors w-full min-w-0"
                    >
                      <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-white/25 border border-white/40 shrink-0">
                        {row.thumb ? (
                          <img
                            src={row.thumb}
                            alt={row.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full bg-[#3d7ad1]/45 flex items-center justify-center">
                            <Play className="w-3.5 h-3.5 text-white" />
                          </div>
                        )}
                        {row.progressPct > 0 && (
                          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/35">
                            <div
                              className="h-full bg-white"
                              style={{ width: `${row.progressPct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-extrabold text-white truncate drop-shadow-sm">
                          {row.title}
                        </div>
                        <div className="text-[10px] font-semibold text-white/90 tabular-nums whitespace-nowrap shrink-0 overflow-hidden text-ellipsis mt-0.5">
                          {row.meta}
                        </div>
                      </div>

                      <span className="w-6 h-6 rounded-full bg-white group-hover:bg-blue-50 text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm transition-transform group-active:scale-95">
                        <Play className="w-2.5 h-2.5 fill-[#2e58b8] translate-x-[0.5px]" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* MAIN COLUMN: Bright Hero Banner + Reference Portrait Card Shelf */}
            <div className="lg:col-span-9 flex flex-col gap-4 min-w-0">
              {/* Primary Anime Hero Banner */}
              <div className="relative rounded-[24px] overflow-hidden border border-white/50 bg-[#4888d8] min-h-[305px] sm:min-h-[345px] lg:min-h-[360px] flex flex-col justify-end shadow-[0_14px_40px_rgba(20,52,120,0.22)]">
                <img
                  key={`hero-banner-${activeWork.id}`}
                  src={heroArtSrc}
                  alt={activeWork.title}
                  className="absolute inset-0 w-full h-full object-cover object-center transition-all duration-700"
                  referrerPolicy="no-referrer"
                />

                {/* Soft luminous bottom-right scrim — keeps artwork radiant & colorful */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/82 via-[#1c3880]/22 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-l from-[#162b63]/62 via-[#1c3880]/15 to-transparent" />

                {/* Top Pill: رائج الآن */}
                <div className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 z-10">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill text-[11px] font-bold text-white whitespace-nowrap shrink-0">
                    <Flame className="w-3.5 h-3.5 text-sky-200 fill-sky-200/80" />
                    <span>رائج الآن</span>
                  </span>
                </div>

                {/* Bottom Content — Buttons DIRECTLY ABOVE Bold Title */}
                <div className="relative z-10 p-4 sm:p-6 lg:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="text-right space-y-2 max-w-xl min-w-0">
                    {/* Action Row Above Title */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (firstEpisode) {
                            onPlayMedia(firstEpisode, activeWork);
                          } else {
                            onSelectMedia(activeWork);
                          }
                        }}
                        className="h-9 px-5 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-[#1b3268]" />
                        <span>شاهد الآن</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectMedia(activeWork)}
                        className="h-9 px-4 rounded-full bg-white/18 hover:bg-white/30 border border-white/55 backdrop-blur-md text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Info className="w-3.5 h-3.5" />
                        <span>التفاصيل</span>
                      </button>

                      {/* Options Menu (⋮) */}
                      <div ref={optionsRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setOptionsOpen((prev) => !prev)}
                          aria-label="خيارات العمل"
                          className="h-9 w-9 rounded-full bg-white/18 hover:bg-white/30 border border-white/55 backdrop-blur-md text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {optionsOpen && (
                          <div
                            dir="rtl"
                            className="absolute bottom-11 right-0 w-48 rounded-2xl glass-modal-panel p-1.5 space-y-1 z-30"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                toggleFavorite(activeWork.id);
                                setOptionsOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors text-right"
                            >
                              {activeFavorite ? (
                                <Check className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{activeFavorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}</span>
                            </button>

                            {onStartWatchParty && firstEpisode && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOptionsOpen(false);
                                  onStartWatchParty(
                                    firstEpisode,
                                    activeWork,
                                    activeWork.seasons?.[0]?.seasonNumber || 1
                                  );
                                }}
                                className="w-full px-3 py-2 rounded-xl hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors text-right"
                              >
                                <Users className="w-3.5 h-3.5 shrink-0" />
                                <span>إنشاء Watch Party</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setOptionsOpen(false);
                                onSelectMedia(activeWork);
                              }}
                              className="w-full px-3 py-2 rounded-xl hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors text-right"
                            >
                              <Info className="w-3.5 h-3.5 shrink-0" />
                              <span>استعراض المواسم</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bold White Hero Title */}
                    <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-black text-white leading-[1.08] tracking-tight drop-shadow-sm [text-wrap:balance]">
                      {activeWork.title}
                    </h1>

                    {/* Single-line Badges */}
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white/95">
                      <span className="whitespace-nowrap shrink-0">{getCategoryLabel(activeWork)}</span>
                      <span aria-hidden="true" className="text-white/55">·</span>
                      <span className="text-sky-100 tabular-nums whitespace-nowrap shrink-0">
                        ★ {activeWork.rating}
                      </span>
                      <span aria-hidden="true" className="text-white/55">·</span>
                      <HeroSeasonEpisodeBadge series={activeWork} />
                    </div>

                    {/* Concise Synopsis */}
                    <div className="space-y-0.5 max-w-lg">
                      <div className="text-[10px] font-extrabold tracking-wide text-white/80">
                        نبذة
                      </div>
                      <p className="text-[11px] sm:text-xs text-white/95 leading-relaxed line-clamp-2 sm:line-clamp-3">
                        {activeWork.synopsis}
                      </p>
                    </div>
                  </div>

                  {/* Signature Big Crisp White Next Triangle Arrow */}
                  {spotlightWorks.length > 1 && (
                    <div className="flex items-center gap-2 shrink-0 self-end">
                      <button
                        type="button"
                        onClick={() =>
                          setSpotlightIndex(
                            (prev) => (prev - 1 + spotlightWorks.length) % spotlightWorks.length
                          )
                        }
                        className="w-8 h-8 rounded-full bg-white/25 hover:bg-white/40 border border-white/45 backdrop-blur-md text-white flex items-center justify-center cursor-pointer transition-colors"
                        aria-label="العمل السابق"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSpotlightIndex((prev) => (prev + 1) % spotlightWorks.length)
                        }
                        className="w-11 h-11 rounded-full bg-white/95 hover:bg-white text-[#2e58b8] flex items-center justify-center cursor-pointer shadow-md transition-transform active:scale-95"
                        aria-label="العمل التالي"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Desktop Bottom Shelf Inside Glass Window: قد يعجبك (Exact Reference 4–5 Compact Cards!) */}
              {suggestions.length > 0 && (
                <div className="hidden lg:flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <h2 className="text-base font-black text-white drop-shadow-sm">
                      قد يعجبك
                    </h2>
                    {onSeeAllSuggestions && (
                      <button
                        type="button"
                        onClick={onSeeAllSuggestions}
                        className="px-3.5 py-1 rounded-full glass-pill glass-pill-hover text-[11px] font-bold text-white cursor-pointer transition-all whitespace-nowrap shrink-0"
                      >
                        عرض الكل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 xl:grid-cols-5 gap-3.5">
                    {suggestions.map((work, i) => {
                      const fav = isFavorite(work.id);
                      const ep = getFirstPlayableEpisode(work);
                      return (
                        <div
                          key={work.id}
                          onClick={() => onSelectMedia(work)}
                          className={`group relative aspect-[3/4] rounded-[20px] overflow-hidden bg-white/20 border border-white/48 hover:border-white shadow-[0_10px_24px_rgba(20,52,120,0.22)] cursor-pointer transition-all hover:-translate-y-0.5 ${
                            i === 4 ? 'hidden xl:block' : ''
                          }`}
                        >
                          <img
                            src={work.coverImage || work.bannerImage}
                            alt={work.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/86 via-[#162b63]/16 to-transparent" />

                          {/* Signature Reference Crisp White Circle + Cobalt Blue Heart */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(work.id);
                            }}
                            aria-label={fav ? 'إزالة من المفضلة' : 'أضف للمفضلة'}
                            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                          >
                            <Heart
                              className={`w-3.5 h-3.5 text-[#305cc2] ${
                                fav ? 'fill-[#305cc2]' : 'fill-[#305cc2]/30'
                              }`}
                            />
                          </button>

                          <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-1.5">
                            <div className="min-w-0 flex-1 text-right space-y-0.5">
                              <h3 className="text-xs font-black text-white leading-tight line-clamp-1 drop-shadow-sm">
                                {work.title}
                              </h3>
                              <span className="block text-[10px] font-semibold text-white/90 whitespace-nowrap shrink-0 overflow-hidden text-ellipsis">
                                {getCategoryLabel(work)} · <HeroSeasonEpisodeBadge series={work} />
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (ep) {
                                  onPlayMedia(ep, work);
                                } else {
                                  onSelectMedia(work);
                                }
                              }}
                              aria-label={`تشغيل ${work.title}`}
                              className="w-6 h-6 rounded-full bg-white hover:bg-blue-50 text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5 fill-[#2e58b8] translate-x-[0.5px]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile ONLY: Royal-Indigo Frosted "التوصيات" Scroll */}
        {mobileRecommendations.length > 0 && (
          <div className="lg:hidden rounded-[22px] glass-indigo-panel p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-sm font-black text-white drop-shadow-sm">التوصيات</h2>
              <span className="text-[10px] font-semibold text-white/85 whitespace-nowrap shrink-0">
                اليوم
              </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5">
              {mobileRecommendations.map((item) => {
                const ep = getFirstPlayableEpisode(item);
                return (
                  <div
                    key={`mob-rec-${item.id}`}
                    onClick={() => onSelectMedia(item)}
                    className="group relative w-[64vw] max-w-[240px] aspect-[16/9] shrink-0 snap-start rounded-[16px] overflow-hidden border border-white/40 cursor-pointer"
                  >
                    <img
                      src={item.bannerImage || item.coverImage}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/84 via-[#162b63]/16 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-2 flex items-end justify-between gap-2">
                      <div className="min-w-0 flex-1 text-right">
                        <div className="text-[11px] font-extrabold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[9px] text-white/90 tabular-nums whitespace-nowrap shrink-0">
                          <HeroSeasonEpisodeBadge series={item} />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (ep) {
                            onPlayMedia(ep, item);
                          } else {
                            onSelectMedia(item);
                          }
                        }}
                        aria-label={`تشغيل ${item.title}`}
                        className="w-7 h-7 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-[#2e58b8] translate-x-[0.5px]" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Mobile ONLY: Azure Glass "متابعة المشاهدة" Card */}
        {historyRows.length > 0 && (
          <div className="lg:hidden rounded-[22px] glass-azure-panel p-3 space-y-2">
            <h2 className="text-sm font-black text-white px-0.5 drop-shadow-sm">
              متابعة المشاهدة
            </h2>
            <div className="flex flex-col gap-2">
              {historyRows.map((row) => (
                <button
                  key={`mob-${row.key}`}
                  type="button"
                  onClick={row.onClick}
                  className="flex items-center gap-2.5 p-1.5 rounded-xl bg-white/16 hover:bg-white/26 border border-white/28 text-right cursor-pointer w-full min-w-0 transition-colors"
                >
                  <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/22 border border-white/40 shrink-0">
                    {row.thumb ? (
                      <img
                        src={row.thumb}
                        alt={row.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#3d7ad1]/45 flex items-center justify-center">
                        <Play className="w-3 h-3 text-white" />
                      </div>
                    )}
                    {row.progressPct > 0 && (
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/35">
                        <div
                          className="h-full bg-white"
                          style={{ width: `${row.progressPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-white truncate">
                      {row.title}
                    </div>
                    <div className="text-[10px] font-semibold text-white/90 tabular-nums whitespace-nowrap shrink-0 overflow-hidden text-ellipsis">
                      {row.meta}
                    </div>
                  </div>

                  <span className="w-7 h-7 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shrink-0 shadow-sm">
                    <Play className="w-3 h-3 fill-[#2e58b8] translate-x-[0.5px]" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
