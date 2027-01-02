import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Plus,
  Check,
  Info,
  ChevronLeft,
  ChevronRight,
  Star,
  Volume2,
  VolumeX,
  SkipForward,
} from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData.ts';
import { isEpisodeAvailableForWatch } from '../config/nexstream.ts';
import { useFavorites } from '../utils/favorites.ts';
import {
  fetchTmdbVideosForWork,
  TmdbBatchTrailerEntry,
  TmdbTrailerInfo,
} from '../utils/tmdbMetadata.ts';

interface AppleTvHeroCarouselProps {
  works: DubSeries[];
  trailersMap?: Record<string, TmdbBatchTrailerEntry>;
  isLoading?: boolean;
  providerLabel?: string | null;
  onSelectMedia: (series: DubSeries) => void;
  onPlayMedia: (episode: DubEpisode, series: DubSeries) => void;
}

const POSTER_INTRO_MS = 2200;
const OVERLAY_AUTOHIDE_MS = 3200;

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

function buildAutoplayEmbedUrl(trailer: TmdbTrailerInfo): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    trailer.key
  )}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&enablejsapi=1&playsinline=1&iv_load_policy=3${origin}`;
}

export const AppleTvHeroCarousel: React.FC<AppleTvHeroCarouselProps> = ({
  works,
  trailersMap = {},
  isLoading = false,
  providerLabel = null,
  onSelectMedia,
  onPlayMedia,
}) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const slides = useMemo(() => {
    const valid = works.filter((w) => Boolean(w.bannerImage || w.coverImage));
    return valid.slice(0, 10);
  }, [works]);

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [fallbackTrailer, setFallbackTrailer] = useState<{
    workId: string;
    trailer: TmdbTrailerInfo | null;
  } | null>(null);
  const [iframeLoadedForId, setIframeLoadedForId] = useState<string | null>(null);
  // Poster-first intro phase: true on each slide change, fades out to reveal trailer
  const [posterIntroActive, setPosterIntroActive] = useState<boolean>(true);
  // Auto-hide chrome (title/logo/synopsis/buttons) during active trailer playback
  const [isOverlayHidden, setIsOverlayHidden] = useState<boolean>(false);

  const touchStartXRef = useRef<number | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hideOverlayTimerRef = useRef<number | null>(null);

  const total = slides.length;
  const firstSlideId = slides[0]?.id || '';
  useEffect(() => {
    setActiveIndex(0);
  }, [firstSlideId, total]);
  const safeIndex = total > 0 ? ((activeIndex % total) + total) % total : 0;
  const current = slides[safeIndex];

  const mappedTrailer = current ? trailersMap[current.id]?.trailer || null : null;
  const activeTrailer: TmdbTrailerInfo | null =
    mappedTrailer ||
    (fallbackTrailer && current && fallbackTrailer.workId === current.id
      ? fallbackTrailer.trailer
      : null);

  const isTrailerVisible = Boolean(
    activeTrailer && iframeLoadedForId === current?.id && !posterIntroActive
  );

  // If the current slide isn't yet in trailersMap, fetch it directly
  useEffect(() => {
    if (!current || mappedTrailer) return;
    let cancelled = false;
    const mediaType: 'movie' | 'tv' = current.category === 'movie' ? 'movie' : 'tv';
    fetchTmdbVideosForWork({
      tmdbId: current.tmdbId,
      mediaType,
      title: current.title,
      originalTitle: current.originalTitle,
    })
      .then((res) => {
        if (!cancelled) {
          setFallbackTrailer({ workId: current.id, trailer: res?.trailer || null });
        }
      })
      .catch(() => {
        if (!cancelled) setFallbackTrailer({ workId: current.id, trailer: null });
      });
    return () => {
      cancelled = true;
    };
  }, [current?.id, mappedTrailer]);

  const goNext = useCallback(() => {
    if (total <= 1) return;
    setActiveIndex((prev) => (prev + 1) % total);
  }, [total]);

  const goPrev = useCallback(() => {
    if (total <= 1) return;
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  // Reset intro & overlay when switching slide: Poster ALWAYS appears cleanly first
  useEffect(() => {
    setIframeLoadedForId(null);
    setIsMuted(true);
    setPosterIntroActive(true);
    setIsOverlayHidden(false);
    if (hideOverlayTimerRef.current) {
      window.clearTimeout(hideOverlayTimerRef.current);
      hideOverlayTimerRef.current = null;
    }

    const introTimer = window.setTimeout(() => {
      setPosterIntroActive(false);
    }, POSTER_INTRO_MS);

    return () => {
      window.clearTimeout(introTimer);
    };
  }, [current?.id]);

  // Schedule auto-hide of title/description/buttons while trailer is cleanly playing
  const scheduleOverlayAutoHide = useCallback(() => {
    if (hideOverlayTimerRef.current) {
      window.clearTimeout(hideOverlayTimerRef.current);
      hideOverlayTimerRef.current = null;
    }
    if (!isTrailerVisible || isPaused) {
      setIsOverlayHidden(false);
      return;
    }
    hideOverlayTimerRef.current = window.setTimeout(() => {
      setIsOverlayHidden(true);
    }, OVERLAY_AUTOHIDE_MS);
  }, [isTrailerVisible, isPaused]);

  useEffect(() => {
    if (isTrailerVisible && !isPaused) {
      scheduleOverlayAutoHide();
    } else {
      if (hideOverlayTimerRef.current) {
        window.clearTimeout(hideOverlayTimerRef.current);
        hideOverlayTimerRef.current = null;
      }
      setIsOverlayHidden(false);
    }
    return () => {
      if (hideOverlayTimerRef.current) {
        window.clearTimeout(hideOverlayTimerRef.current);
        hideOverlayTimerRef.current = null;
      }
    };
  }, [isTrailerVisible, isPaused, scheduleOverlayAutoHide]);

  const revealOverlayTemporarily = useCallback(() => {
    setIsOverlayHidden(false);
    if (isTrailerVisible && !isPaused) {
      scheduleOverlayAutoHide();
    }
  }, [isTrailerVisible, isPaused, scheduleOverlayAutoHide]);

  // Listen for YouTube IFrame API ended event (info === 0) so we jump to the next trailer automatically
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        typeof event.origin === 'string' &&
        !event.origin.includes('youtube-nocookie.com') &&
        !event.origin.includes('youtube.com')
      ) {
        return;
      }
      if (isPaused || total <= 1) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.event === 'onStateChange' && data?.info === 0) {
          goNext();
        } else if (data?.event === 'infoDelivery' && data?.info?.playerState === 0) {
          goNext();
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isPaused, total, goNext]);

  // Fallback idle auto-advance timer (45s during active trailer, 10s when no trailer)
  useEffect(() => {
    if (total <= 1 || isPaused) return;
    const durationMs = activeTrailer ? 45000 : 10000;
    const timer = window.setTimeout(() => {
      goNext();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [total, isPaused, safeIndex, activeTrailer?.key, goNext]);

  // Send play/pause command to YouTube iframe when user toggles pause or during poster intro
  useEffect(() => {
    if (!activeTrailer || !iframeRef.current?.contentWindow) return;
    try {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: isPaused || posterIntroActive ? 'pauseVideo' : 'playVideo',
          args: [],
        }),
        'https://www.youtube-nocookie.com'
      );
    } catch {
      // ignore postMessage errors
    }
  }, [isPaused, posterIntroActive, activeTrailer]);

  if (total === 0) {
    if (!isLoading) return null;
    return (
      <section
        className="relative w-full overflow-hidden pt-[calc(3rem+env(safe-area-inset-top))] md:pt-0 min-h-[420px] sm:min-h-[480px] md:h-[100svh] md:min-h-[560px] md:max-h-[1080px] flex flex-col justify-start md:justify-end"
        aria-label="جاري تحميل عروض المنصة"
      >
        <div className="relative w-full aspect-video min-h-[210px] sm:min-h-[270px] md:aspect-auto md:h-full md:absolute md:inset-0 bg-[#07070a]/75 animate-pulse" />
        <div className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:pr-20 lg:pl-8 pt-4 pb-6 md:pb-14 space-y-3 text-right">
          <div className="h-5 w-28 rounded-full bg-white/15 animate-pulse" />
          <div className="h-8 sm:h-12 w-2/3 max-w-md rounded-2xl bg-white/15 animate-pulse" />
          <p className="text-xs sm:text-sm text-white/70 font-semibold">
            {providerLabel
              ? `جاري تحضير إعلانات وأعمال ${providerLabel}...`
              : 'جاري تحميل العروض...'}
          </p>
        </div>
      </section>
    );
  }

  if (!current) return null;

  const heroArt = current.bannerImage || current.coverImage;
  const favorited = isFavorite(current.id);
  const firstEp = getFirstPlayableEpisode(current);
  const primaryGenre =
    current.genres?.[0] ||
    (current.category === 'movie'
      ? 'فيلم'
      : current.category === 'anime'
      ? 'أنمي'
      : current.category === 'tv'
      ? 'مسلسل'
      : 'أنميشن');

  const sendIframeListeningHandshake = () => {
    setIframeLoadedForId(current.id);
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: current.id }),
        'https://www.youtube-nocookie.com'
      );
      if (posterIntroActive || isPaused) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
          'https://www.youtube-nocookie.com'
        );
      } else {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          'https://www.youtube-nocookie.com'
        );
      }
      if (!isMuted) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
          'https://www.youtube-nocookie.com'
        );
      }
    } catch {
      // ignore postMessage errors
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    revealOverlayTemporarily();
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextMuted ? 'mute' : 'unMute',
          args: [],
        }),
        'https://www.youtube-nocookie.com'
      );
    } catch {
      // ignore postMessage errors
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    revealOverlayTemporarily();
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX === null || endX === null) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 45) return;
    if (delta > 0) goNext();
    else goPrev();
  };

  return (
    <section
      className="relative w-full overflow-hidden flex flex-col justify-start md:justify-end touch-pan-y pt-[calc(3rem+env(safe-area-inset-top))] md:pt-0 min-h-[420px] sm:min-h-[480px] md:h-[100svh] md:min-h-[560px] md:max-h-[1080px]"
      onPointerMove={revealOverlayTemporarily}
      onPointerDown={revealOverlayTemporarily}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="العرض الرئيسي وإعلانات المسلسلات التلقائية"
    >
      {/* Mobile: clean 16:9 (aspect-video) stage directly below header | Desktop: full-bleed Apple TV trailer */}
      <div
        key={`atv-stage-${current.id}`}
        className="relative w-full aspect-video min-h-[210px] sm:min-h-[270px] md:aspect-auto md:h-full md:absolute md:inset-0 pointer-events-none overflow-hidden bg-[#07070a] shrink-0"
      >
        {activeTrailer && (
          <div
            className={`absolute inset-0 z-0 overflow-hidden bg-[#07070a] transition-opacity duration-700 ease-out ${
              isTrailerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <iframe
              key={`atv-trailer-${current.id}-${activeTrailer.key}`}
              ref={iframeRef}
              src={buildAutoplayEmbedUrl(activeTrailer)}
              title={activeTrailer.name || `إعلان ${current.title}`}
              onLoad={sendIframeListeningHandshake}
              allow="autoplay; encrypted-media; picture-in-picture"
              className="absolute inset-0 w-full h-full md:inset-auto md:top-1/2 md:left-1/2 md:w-[178vh] md:min-w-[130%] md:h-[56.25vw] md:min-h-[130%] md:-translate-x-1/2 md:-translate-y-1/2 border-0"
            />
          </div>
        )}

        {/* Poster/Backdrop shown FIRST at 100% over solid dark ground so trailer thumbnails never bleed through */}
        <div
          aria-hidden={isTrailerVisible}
          className={`absolute inset-0 z-[1] overflow-hidden bg-[#07070a] transition-opacity duration-700 ease-out ${
            isTrailerVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <img
            key={`atv-bg-${current.id}`}
            src={heroArt}
            alt={current.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top md:object-[center_22%]"
          />
        </div>

        {/* Neutral obsidian contrast scrims — fade down automatically when overlay hides so trailer stays pure */}
        <div
          className={`absolute inset-0 z-[2] bg-gradient-to-t from-[#07070a] via-[#07070a]/30 to-black/25 transition-opacity duration-700 ${
            isOverlayHidden ? 'opacity-25' : 'opacity-100'
          }`}
        />
        <div
          className={`hidden md:block absolute inset-0 z-[2] bg-gradient-to-l from-[#07070a]/80 via-[#07070a]/25 to-transparent transition-opacity duration-700 ${
            isOverlayHidden ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Mobile subtle reveal pill inside the 16:9 trailer frame while overlay is hidden */}
        {isOverlayHidden && isTrailerVisible && (
          <div className="md:hidden pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'تشغيل صوت الإعلان' : 'كتم صوت الإعلان'}
              className="w-9 h-9 rounded-full bg-black/50 border border-white/25 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={revealOverlayTemporarily}
              aria-label="إظهار تفاصيل العمل وأزرار التحكم"
              className="px-3 h-9 rounded-full bg-black/50 border border-white/25 backdrop-blur-md text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              إظهار التفاصيل
            </button>
          </div>
        )}
      </div>

      {/* Desktop prev/next glass controls (auto-hide during pure trailer playback) */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="المسلسل السابق"
            className={`hidden md:flex absolute right-5 lg:right-20 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/6 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white items-center justify-center transition-all duration-500 cursor-pointer adaptive-edge-rim ${
              isOverlayHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="المسلسل التالي"
            className={`hidden md:flex absolute left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/6 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white items-center justify-center transition-all duration-500 cursor-pointer adaptive-edge-rim ${
              isOverlayHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Desktop subtle tap-to-reveal hint button while trailer plays cleanly */}
      {isOverlayHidden && isTrailerVisible && (
        <div className="hidden md:flex absolute bottom-6 left-5 z-20 items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'تشغيل صوت الإعلان' : 'كتم صوت الإعلان'}
            className="w-10 h-10 rounded-full bg-white/8 hover:bg-white/18 border border-white/20 backdrop-blur-md text-white flex items-center justify-center cursor-pointer transition-all adaptive-edge-rim"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={revealOverlayTemporarily}
            aria-label="إظهار تفاصيل العمل وأزرار التحكم"
            className="px-3.5 h-10 rounded-full bg-white/8 hover:bg-white/18 border border-white/20 backdrop-blur-md text-white text-xs font-bold cursor-pointer transition-all adaptive-edge-rim whitespace-nowrap shrink-0"
          >
            إظهار التفاصيل
          </button>
        </div>
      )}

      {/* Hero Foreground Content — Sits cleanly below 16:9 media on mobile with safe bottom breathing room, full-bleed overlay on desktop */}
      <div
        className={`relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:pr-20 lg:pl-8 pt-3.5 pb-7 sm:pb-9 md:mt-0 md:pb-12 md:pt-28 transition-all duration-700 ease-out ${
          isOverlayHidden
            ? 'md:opacity-0 md:translate-y-4 md:pointer-events-none'
            : 'opacity-100 translate-y-0'
        }`}
      >
        <div
          key={`atv-info-${current.id}`}
          className="max-w-2xl space-y-3 md:space-y-4 text-right min-w-0"
        >
          {/* Genre Badge + Rating + Trailer Autoplay Label */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-sm font-semibold text-white/85">
            <span className="px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-white whitespace-nowrap shrink-0">
              {primaryGenre}
            </span>
            {activeTrailer && (
              <span className="px-2.5 py-0.5 sm:py-1 rounded-full bg-white/8 backdrop-blur-md border border-white/15 text-[11px] font-bold text-white/90 whitespace-nowrap shrink-0">
                {activeTrailer.type.toLowerCase() === 'teaser' ? 'عرض تشويقي' : 'إعلان رسمي'}
              </span>
            )}
            {typeof current.rating === 'number' && current.rating > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums text-white/90 whitespace-nowrap shrink-0">
                <Star className="w-3.5 h-3.5 fill-white text-white" />
                {current.rating.toFixed(1)}
              </span>
            )}
            {current.category !== 'movie' && current.episodesCount > 0 && (
              <span className="text-white/70 tabular-nums whitespace-nowrap shrink-0">
                {current.episodesCount} حلقة
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-white tracking-tight leading-[1.15] [text-wrap:balance] drop-shadow-md">
            {current.title}
          </h1>

          {current.synopsis && (
            <p className="text-xs sm:text-sm lg:text-base text-white/80 leading-relaxed line-clamp-2 sm:line-clamp-3 max-w-xl">
              {current.synopsis}
            </p>
          )}

          {/* Action Buttons — clean wrapping rows with comfortable touch targets & spacing */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                if (firstEp) onPlayMedia(firstEp, current);
                else onSelectMedia(current);
              }}
              className="min-h-[42px] sm:min-h-[46px] px-5 sm:px-7 py-2 rounded-full bg-white hover:bg-white/90 text-neutral-950 font-black text-xs sm:text-sm flex items-center gap-2 shadow-xl transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-neutral-950 text-neutral-950 translate-x-[1px]" />
              <span>دخول للمشاهدة</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectMedia(current)}
              className="min-h-[42px] sm:min-h-[46px] px-4 sm:px-5 py-2 rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer active:scale-95 adaptive-edge-rim whitespace-nowrap shrink-0"
            >
              <Info className="w-4 h-4 shrink-0" />
              <span>التفاصيل</span>
            </button>

            {total > 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="تخطي الإعلان إلى المسلسل التالي"
                className="min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-5 py-2 rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 adaptive-edge-rim whitespace-nowrap shrink-0"
              >
                <SkipForward className="w-4 h-4 shrink-0" />
                <span>تخطي</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => toggleFavorite(current.id)}
              aria-label={favorited ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
              title={favorited ? 'في المفضلة' : 'إضافة للمفضلة'}
              className={`w-[42px] h-[42px] sm:w-[46px] sm:h-[46px] rounded-full border backdrop-blur-md flex items-center justify-center transition-all cursor-pointer active:scale-95 adaptive-edge-rim shrink-0 ${
                favorited
                  ? 'bg-white/25 border-white/60 text-white'
                  : 'bg-white/8 hover:bg-white/15 border-white/20 text-white'
              }`}
            >
              {favorited ? <Check className="w-4 h-4 sm:w-5 sm:h-5" /> : <Plus className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            {/* Quick Mute / Unmute */}
            {activeTrailer && (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'تشغيل صوت الإعلان' : 'كتم صوت الإعلان'}
                title={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="w-[42px] h-[42px] sm:w-[46px] sm:h-[46px] rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 adaptive-edge-rim shrink-0"
              >
                {isMuted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
            )}

            {/* Pause / Resume Screensaver Auto-Rotation */}
            {total > 1 && (
              <button
                type="button"
                onClick={() => setIsPaused((prev) => !prev)}
                aria-label={isPaused ? 'استئناف العرض التلقائي' : 'إيقاف مؤقت'}
                title={isPaused ? 'استئناف التبديل التلقائي' : 'إيقاف مؤقت'}
                className="min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-4 rounded-full bg-white/8 hover:bg-white/16 border border-white/20 backdrop-blur-md text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 adaptive-edge-rim whitespace-nowrap shrink-0"
              >
                {isPaused ? (
                  <>
                    <Play className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">استئناف</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">إيقاف مؤقت</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Pagination Dots + Manual Next/Prev on mobile */}
        {total > 1 && (
          <div className="mt-4 sm:mt-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
              {slides.map((s, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={`dot-${s.id}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`الانتقال إلى ${s.title}`}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer shrink-0 ${
                      active
                        ? 'w-7 sm:w-8 bg-white shadow-sm'
                        : 'w-1.5 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex md:hidden items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={goPrev}
                aria-label="السابق"
                className="w-9 h-9 rounded-full bg-white/8 border border-white/15 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="التالي"
                className="w-9 h-9 rounded-full bg-white/8 border border-white/15 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
