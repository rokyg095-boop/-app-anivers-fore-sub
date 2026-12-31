import React, { useState } from 'react';
import {
  COMICS_DATA,
  DUBBED_WORKS,
  Comic,
  ComicChapter,
  DubEpisode,
  DubSeries,
} from './data/mockData.ts';
import {
  Navbar,
  NavTabType,
  HomeFilterId,
  HOME_FILTERS,
  CurrentUserBadge,
} from './components/Navbar.tsx';
import { AnimeView } from './components/AnimeView.tsx';
import { MoviesView } from './components/MoviesView.tsx';
import { TvSeriesView } from './components/TvSeriesView.tsx';
import { TmdbAnimeSection } from './components/TmdbAnimeSection.tsx';
import { GlobalSearchModal, GlobalSearchPanel } from './components/GlobalSearchPanel.tsx';
import { StyledHeroShowcase } from './components/StyledHeroShowcase.tsx';
import { StyleSelectorModal } from './components/StyleSelectorModal.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { ComicReader } from './components/ComicReader.tsx';
import { ComicCard } from './components/ComicCard.tsx';
import { DubCard } from './components/DubCard.tsx';
import { DubSeriesCard } from './components/DubSeriesCard.tsx';
import { DubSeriesDetailModal } from './components/DubSeriesDetailModal.tsx';
import { VideoPlayerModal } from './components/VideoPlayerModal.tsx';
import { ComicDetailModal } from './components/ComicDetailModal.tsx';
import { AdminMediaDashboard } from './components/AdminMediaDashboard.tsx';
import { AdminCreateWorkModal } from './components/AdminCreateWorkModal.tsx';
import { AccessGateScreen } from './components/AccessGateScreen.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { BrowseShowcaseSection } from './components/BrowseShowcaseSection.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { IdleScreensaverModal } from './components/IdleScreensaverModal.tsx';
import { useSiteStyle } from './utils/siteStyle.ts';
import {
  resolveSiteBackgroundImageUrl,
  useSiteBackground,
} from './utils/siteBackground.ts';
import {
  syncGlobalWallpaperBrightness,
  useGlobalWallpaperBrightness,
} from './utils/wallpaperBrightness.ts';
import {
  syncEpisodeSourcesFromServer,
  SOURCES_UPDATED_EVENT,
} from './utils/videoSource.ts';
import {
  CustomWorkCategory,
  syncCustomWorksFromCloud,
  CUSTOM_WORKS_UPDATED_EVENT,
} from './utils/customWorks.ts';
import {
  CATALOG_OVERRIDES_UPDATED_EVENT,
  getAllEffectiveMediaWorks,
  getEffectiveWorksByCategory,
  syncCatalogOverridesFromCloud,
} from './utils/catalogOverrides.ts';
import {
  AccessGateConfig,
  ACCESS_GATE_UPDATED_EVENT,
  fetchAccessGateConfig,
  getDefaultAccessGateConfig,
  isAccessUnlockedLocally,
} from './utils/accessGate.ts';
import {
  isVerifiedAdminUser,
  readLocalAuthSessionMarker,
  resolveGoogleRedirectResult,
  signOutUser,
  subscribeAuthState,
} from './firebase.ts';
import { WatchPartyJoinModal } from './components/WatchPartyJoinModal.tsx';
import {
  createWatchPartyRoom,
  sanitizeRoomCode,
  WatchPartyRoom,
} from './utils/watchParty.ts';
import { hasSavedEpisodeDriveOrVideo, resolveKnownTmdbMapping } from './config/nexstream.ts';
import {
  formatWatchTime,
  getWatchHistory,
  removeWatchHistoryItem,
  WatchHistoryItem,
  WATCH_HISTORY_UPDATED_EVENT,
} from './utils/watchHistory.ts';
import {
  Film,
  Search,
  Volume2,
  ChevronLeft,
  ShieldCheck,
  MonitorPlay,
  Play,
  Clock,
  Flame,
  X,
  Bookmark,
} from 'lucide-react';
import { useFavorites } from './utils/favorites.ts';

function convertTmdbTrendingToDubSeries(item: any): DubSeries {
  const isMovie = item.mediaType === 'movie';
  const safeId = `tmdb-trending-${item.mediaType || 'tv'}-${item.tmdbId}`;
  const synopsis = item.overview || 'عمل رائج ومتاح عبر TMDB وNexStream.';
  const genres = Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : [isMovie ? 'أفلام' : 'مسلسل'];
  const poster = item.posterUrl || item.backdropUrl || '';
  const backdrop = item.backdropUrl || item.posterUrl || '';

  const episode: DubEpisode = {
    id: `${safeId}-ep1`,
    episodeNumber: 1,
    title: isMovie ? `${item.title} (الفيلم الكامل)` : 'الموسم 1 · الحلقة 1',
    duration: isMovie ? 'فيلم كامل' : '45:00',
    thumbnail: backdrop || poster,
    videoUrl: '',
    dubStudio: 'TMDB · NexStream HD',
    voiceActors: [],
    releaseDate: item.releaseDate || '',
    description: synopsis,
  };

  return {
    id: safeId,
    tmdbId: item.tmdbId,
    title: item.title,
    originalTitle: item.originalTitle || item.title,
    category: isMovie ? 'movie' : 'tv',
    synopsis,
    coverImage: poster,
    bannerImage: backdrop,
    director: 'TMDB Trending',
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

export default function App() {
  const [currentTab, setCurrentTab] = useState<NavTabType>('home');
  const [activeHomeFilter, setActiveHomeFilter] = useState<HomeFilterId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [isSearchModalOpen, setIsSearchModalOpen] = useState<boolean>(false);
  const [isStyleModalOpen, setIsStyleModalOpen] = useState<boolean>(false);
  const [siteStyleId, setSiteStyleId, siteStyleMeta] = useSiteStyle();
  const [siteBgConfig, , , activeBgPreset] = useSiteBackground();
  useGlobalWallpaperBrightness();
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(false);
  const [isOwnerAdmin, setIsOwnerAdmin] = useState<boolean>(false);
  const [hasLocalSession, setHasLocalSession] = useState<boolean>(() =>
    Boolean(readLocalAuthSessionMarker())
  );
  const [currentUserBadge, setCurrentUserBadge] = useState<CurrentUserBadge | null>(() => {
    const marker = readLocalAuthSessionMarker();
    if (!marker) return null;
    return {
      name: marker.displayName,
      email: marker.email || undefined,
      photoURL: marker.photoURL,
    };
  });
  const [authReadyUser, setAuthReadyUser] = useState<boolean>(false);
  const [gateConfig, setGateConfig] = useState<AccessGateConfig>(() =>
    getDefaultAccessGateConfig()
  );
  const [isUnlockedLocally, setIsUnlockedLocally] = useState<boolean>(() =>
    isAccessUnlockedLocally(getDefaultAccessGateConfig())
  );
  const [createWorkCategory, setCreateWorkCategory] = useState<CustomWorkCategory | null>(null);
  const [adminPreselect, setAdminPreselect] = useState<{
    seriesId?: string;
    episodeId?: string;
  }>({});

  // Reader Modal State - Dedicated to whichever comic & chapter is chosen
  const [activeReadingSession, setActiveReadingSession] = useState<{
    comic: Comic;
    chapter: ComicChapter;
  } | null>(null);

  // Video Modal State - Dedicated to whichever episode & series is chosen
  const [activeVideoSession, setActiveVideoSession] = useState<{
    episode: DubEpisode;
    series: DubSeries;
  } | null>(null);

  // Comic Detail Modal State - Opens full dedicated series page with chapters
  const [selectedComicForDetail, setSelectedComicForDetail] = useState<Comic | null>(null);

  // Dubbed Series Detail Modal State - Opens series seasons & episodes selection
  const [selectedDubForDetail, setSelectedDubForDetail] = useState<DubSeries | null>(null);

  // Watch Party State
  const [activeWatchPartyCode, setActiveWatchPartyCode] = useState<string | null>(null);
  const [isWatchPartyJoinOpen, setIsWatchPartyJoinOpen] = useState<boolean>(false);
  const [watchPartyModalMode, setWatchPartyModalMode] = useState<'create' | 'join'>('create');
  const [watchPartyPrefillCode, setWatchPartyPrefillCode] = useState<string>('');

  // Real local Watch History for "متابعة المشاهدة"
  const [watchHistory, setWatchHistory] = useState<WatchHistoryItem[]>(() => getWatchHistory());
  const { favoriteIds } = useFavorites();
  const [isFavoritesOpen, setIsFavoritesOpen] = useState<boolean>(false);

  const adventureTimeComic = COMICS_DATA[0];

  const handleOpenAdventureTimeReader = () => {
    setActiveReadingSession({
      comic: adventureTimeComic,
      chapter: adventureTimeComic.chapters[0],
    });
  };

  // Filtered Comics
  const filteredComics = COMICS_DATA.filter((comic) => {
    const matchesSearch =
      comic.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      comic.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
      comic.genres.some((g) => g.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesGenre =
      selectedGenre === 'all' || comic.genres.includes(selectedGenre);
    return matchesSearch && matchesGenre;
  });

  const [, setSourcesTick] = useState<number>(0);

  // Primary gate is Email/Password or Google sign-in persisted locally.
  // Invite passcode is disabled/backup-only and never blocks regular signed-in users.
  const canAccessSite = authReadyUser || hasLocalSession || isUnlockedLocally || isOwnerAdmin;

  // Initialize Auth & local default access gate configuration (zero extra Firestore reads)
  React.useEffect(() => {
    let active = true;

    const unsubscribeAuth = subscribeAuthState((user, ready) => {
      if (!active) return;
      const isSignedIn = Boolean(ready && user);
      const isAdmin = Boolean(ready && user && isVerifiedAdminUser(user));
      setAuthReadyUser(isSignedIn);
      setHasLocalSession(isSignedIn);
      setIsOwnerAdmin(isAdmin);
      if (!isAdmin) {
        setIsAdminOpen(false);
        setCreateWorkCategory(null);
      }
      if (isSignedIn && user) {
        setCurrentUserBadge({
          name: user.displayName || user.email?.split('@')[0] || 'مستخدم',
          email: user.email || undefined,
          photoURL: user.photoURL || undefined,
        });
      } else if (ready) {
        setCurrentUserBadge(null);
      }
    });

    void resolveGoogleRedirectResult().then((res) => {
      if (!active || !res.user) return;
      setAuthReadyUser(true);
      setHasLocalSession(true);
      setIsOwnerAdmin(isVerifiedAdminUser(res.user));
    });

    void syncGlobalWallpaperBrightness();

    void fetchAccessGateConfig()
      .then((cfg) => {
        if (!active) return;
        setGateConfig(cfg);
        setIsUnlockedLocally(isAccessUnlockedLocally(cfg));
      })
      .catch((err) => {
        console.error('Access gate load failed:', err);
        if (!active) return;
        const fallback = getDefaultAccessGateConfig();
        setGateConfig(fallback);
        setIsUnlockedLocally(isAccessUnlockedLocally(fallback));
      });

    const handleGateUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<AccessGateConfig | undefined>;
      if (customEvent.detail) {
        setGateConfig(customEvent.detail);
        setIsUnlockedLocally(isAccessUnlockedLocally(customEvent.detail));
      } else {
        setGateConfig((current) => {
          setIsUnlockedLocally(isAccessUnlockedLocally(current));
          return current;
        });
      }
    };

    window.addEventListener(ACCESS_GATE_UPDATED_EVENT, handleGateUpdated);
    return () => {
      active = false;
      unsubscribeAuth();
      window.removeEventListener(ACCESS_GATE_UPDATED_EVENT, handleGateUpdated);
    };
  }, []);

  // Detect shared ?party=XXXXXX invite link and open Join modal cleanly
  React.useEffect(() => {
    if (!canAccessSite || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const partyParam = params.get('party');
    if (partyParam) {
      const cleaned = sanitizeRoomCode(partyParam);
      if (cleaned.length === 6) {
        setWatchPartyPrefillCode(cleaned);
        setWatchPartyModalMode('join');
        setIsWatchPartyJoinOpen(true);
      }
    }
  }, [canAccessSite]);

  // 30-Second Idle Screensaver Timer (pauses during playback, watch party, or admin panel)
  const [isIdleActive, setIsIdleActive] = useState<boolean>(false);
  const idleTimerRef = React.useRef<number | null>(null);
  const screensaverOpenedAtRef = React.useRef<number>(0);

  const scheduleIdleTimer = React.useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }

    const isEligible =
      canAccessSite &&
      currentTab === 'home' &&
      !activeVideoSession &&
      !activeWatchPartyCode &&
      !isAdminOpen &&
      !isWatchPartyJoinOpen &&
      !isSearchModalOpen &&
      !selectedDubForDetail &&
      !selectedComicForDetail &&
      !activeReadingSession;

    if (isEligible && !isIdleActive) {
      idleTimerRef.current = window.setTimeout(() => {
        screensaverOpenedAtRef.current = Date.now();
        setIsIdleActive(true);
      }, 30000);
    } else if (!isEligible && isIdleActive) {
      setIsIdleActive(false);
    }
  }, [
    canAccessSite,
    currentTab,
    activeVideoSession,
    activeWatchPartyCode,
    isAdminOpen,
    isWatchPartyJoinOpen,
    isSearchModalOpen,
    selectedDubForDetail,
    selectedComicForDetail,
    activeReadingSession,
    isIdleActive,
  ]);

  React.useEffect(() => {
    if (!canAccessSite) return;

    const handleUserActivity = () => {
      if (isIdleActive) {
        if (Date.now() - screensaverOpenedAtRef.current < 500) return;
        setIsIdleActive(false);
        scheduleIdleTimer();
        return;
      }
      scheduleIdleTimer();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, handleUserActivity, { passive: true }));
    scheduleIdleTimer();

    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
      }
      events.forEach((ev) => window.removeEventListener(ev, handleUserActivity));
    };
  }, [canAccessSite, isIdleActive, scheduleIdleTimer]);

  // Hydrate episode links + custom works + catalog overrides from localStorage & server mirror ONLY (0 automatic Firestore reads)
  React.useEffect(() => {
    if (!canAccessSite) return;

    void syncEpisodeSourcesFromServer();
    void syncCustomWorksFromCloud();
    void syncCatalogOverridesFromCloud();

    const handleSourcesUpdate = () => setSourcesTick((t) => t + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, handleSourcesUpdate);
    window.addEventListener(CUSTOM_WORKS_UPDATED_EVENT, handleSourcesUpdate);
    window.addEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, handleSourcesUpdate);

    const handleKey = (e: KeyboardEvent) => {
      if (!isOwnerAdmin) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setIsAdminOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener(SOURCES_UPDATED_EVENT, handleSourcesUpdate);
      window.removeEventListener(CUSTOM_WORKS_UPDATED_EVENT, handleSourcesUpdate);
      window.removeEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, handleSourcesUpdate);
      window.removeEventListener('keydown', handleKey);
    };
  }, [canAccessSite, isOwnerAdmin]);

  // Keep "متابعة المشاهدة" synced with localStorage updates
  React.useEffect(() => {
    const refreshHistory = () => setWatchHistory(getWatchHistory());
    window.addEventListener(WATCH_HISTORY_UPDATED_EVENT, refreshHistory);
    window.addEventListener('storage', refreshHistory);
    return () => {
      window.removeEventListener(WATCH_HISTORY_UPDATED_EVENT, refreshHistory);
      window.removeEventListener('storage', refreshHistory);
    };
  }, []);

  const allDubbedWorks = getEffectiveWorksByCategory('dubbed');
  const allAnimeWorks = getEffectiveWorksByCategory('anime');
  const allMovieWorks = getEffectiveWorksByCategory('movie');
  const allTvWorks = getEffectiveWorksByCategory('tv');
  const baseEffectiveMedia = getAllEffectiveMediaWorks();

  const TRENDING_STORAGE_KEY = 'aniverse_tmdb_trending_cache_v1';
  const [trendingWorks, setTrendingWorks] = React.useState<DubSeries[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(TRENDING_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed?.items) ? parsed.items : [];
      return items.map((item: any) => convertTmdbTrendingToDubSeries(item));
    } catch {
      return [];
    }
  });

  React.useEffect(() => {
    let active = true;
    fetch('/api/tmdb/trending')
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data;
      })
      .then((data) => {
        if (!active || !data || !Array.isArray(data.items) || data.items.length === 0) return;
        try {
          localStorage.setItem(
            TRENDING_STORAGE_KEY,
            JSON.stringify({ savedAt: Date.now(), items: data.items })
          );
        } catch {}
        const converted = data.items.map((item: any) => convertTmdbTrendingToDubSeries(item));
        setTrendingWorks(converted);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const allEffectiveMedia = React.useMemo(() => {
    if (trendingWorks.length === 0) return baseEffectiveMedia;
    const seenIds = new Set(baseEffectiveMedia.map((w) => w.id));
    const seenTmdbIds = new Set(baseEffectiveMedia.map((w) => w.tmdbId).filter(Boolean));
    const extra = trendingWorks.filter((w) => !seenIds.has(w.id) && (!w.tmdbId || !seenTmdbIds.has(w.tmdbId)));
    return [...baseEffectiveMedia, ...extra];
  }, [baseEffectiveMedia, trendingWorks]);

  const filteredHomeMedia = React.useMemo(() => {
    if (activeHomeFilter === 'all') return allEffectiveMedia;
    if (activeHomeFilter === 'tv') return allTvWorks;
    if (activeHomeFilter === 'movies') return allMovieWorks;
    if (activeHomeFilter === 'anime') return allAnimeWorks;
    if (activeHomeFilter === 'dubbed') return allDubbedWorks;
    if (activeHomeFilter === 'duels') {
      const keywords = ['أكشن', 'قتال', 'مبارز', 'شونين', 'مغامر', 'action', 'battle', 'fight', 'shonen'];
      const matches = allEffectiveMedia.filter((w) => {
        const hay = `${w.title} ${w.originalTitle || ''} ${w.synopsis || ''} ${(w.genres || []).join(' ')}`.toLowerCase();
        return keywords.some((k) => hay.includes(k));
      });
      return matches.length > 0 ? matches : allEffectiveMedia;
    }
    if (activeHomeFilter === 'scifi') {
      const keywords = ['خيال علمي', 'فضاء', 'مستقبل', 'تقني', 'sci-fi', 'science', 'cyber', 'space'];
      const matches = allEffectiveMedia.filter((w) => {
        const hay = `${w.title} ${w.originalTitle || ''} ${w.synopsis || ''} ${(w.genres || []).join(' ')}`.toLowerCase();
        return keywords.some((k) => hay.includes(k));
      });
      return matches.length > 0 ? matches : allEffectiveMedia;
    }
    return allEffectiveMedia;
  }, [activeHomeFilter, allEffectiveMedia, allTvWorks, allMovieWorks, allAnimeWorks, allDubbedWorks]);

  const activeFilterLabel =
    HOME_FILTERS.find((f) => f.id === activeHomeFilter)?.label || 'الكل';

  const featuredDubSeries =
    allDubbedWorks.find((s) => s.id === DUBBED_WORKS[0]?.id) ||
    allDubbedWorks[0] ||
    allEffectiveMedia[0] ||
    null;

  const trendingWideWorks = React.useMemo(() => {
    if (trendingWorks.length > 0) {
      return trendingWorks.slice(0, 8);
    }
    return [...allEffectiveMedia]
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 8);
  }, [trendingWorks, allEffectiveMedia]);

  const handleResumeWatchHistory = (item: WatchHistoryItem) => {
    const matchedSeries = allEffectiveMedia.find((s) => s.id === item.seriesId);
    if (!matchedSeries) return;
    const allEps =
      matchedSeries.seasons && matchedSeries.seasons.length > 0
        ? matchedSeries.seasons.flatMap((s) => s.episodes || [])
        : matchedSeries.episodes || [];
    const matchedEp =
      allEps.find((e) => e.id === item.episodeId) ||
      allEps.find((e) => e.episodeNumber === item.episodeNumber) ||
      allEps[0];
    if (matchedEp) {
      setActiveVideoSession({ series: matchedSeries, episode: matchedEp });
    } else {
      setSelectedDubForDetail(matchedSeries);
    }
  };

  const liveSelectedDub = selectedDubForDetail
    ? allEffectiveMedia.find((s) => s.id === selectedDubForDetail.id) ||
      selectedDubForDetail
    : null;
  const liveActiveVideoSeries = activeVideoSession
    ? allEffectiveMedia.find((s) => s.id === activeVideoSession.series.id) ||
      activeVideoSession.series
    : null;
  const liveActiveVideoEpisode =
    liveActiveVideoSeries && activeVideoSession
      ? (liveActiveVideoSeries.seasons.flatMap((s) => s.episodes || []).find(
          (e) => e.id === activeVideoSession.episode.id
        ) || activeVideoSession.episode)
      : null;

  const openEpisodeFromWatchPartyRoom = (room: WatchPartyRoom) => {
    const matchedSeries =
      allEffectiveMedia.find((s) => s.id === room.seriesId) ||
      (room.tmdbId > 0 ? allEffectiveMedia.find((s) => s.tmdbId === room.tmdbId) : undefined);

    if (matchedSeries) {
      const allEps =
        matchedSeries.seasons && matchedSeries.seasons.length > 0
          ? matchedSeries.seasons.flatMap((s) => s.episodes || [])
          : matchedSeries.episodes || [];
      const matchedEp =
        allEps.find((e) => e.id === room.episodeId) ||
        allEps.find((e) => e.episodeNumber === room.episodeNumber);

      if (matchedEp) {
        setActiveVideoSession({ series: matchedSeries, episode: matchedEp });
        setActiveWatchPartyCode(room.roomCode);
        return;
      }

      const synthEp: DubEpisode = {
        id: room.episodeId,
        episodeNumber: room.episodeNumber,
        title: room.episodeTitle,
        description: matchedSeries.synopsis || `الحلقة ${room.episodeNumber} من ${room.seriesTitle}`,
        duration: '—',
        thumbnail: matchedSeries.bannerImage || matchedSeries.coverImage,
        videoUrl: '',
        driveLink: '',
        dubStudio: matchedSeries.dubStudio || 'Watch Party',
        voiceActors: [],
        releaseDate: '',
      };
      setActiveVideoSession({ series: matchedSeries, episode: synthEp });
      setActiveWatchPartyCode(room.roomCode);
      return;
    }

    const fallbackEpisode: DubEpisode = {
      id: room.episodeId,
      episodeNumber: room.episodeNumber,
      title: room.episodeTitle,
      description: `جلسة مشاهدة جماعية — الموسم ${room.seasonNumber} الحلقة ${room.episodeNumber}`,
      duration: '—',
      thumbnail: '',
      videoUrl: '',
      driveLink: '',
      dubStudio: 'NexStream',
      voiceActors: [],
      releaseDate: '',
    };
    const fallbackSeries: DubSeries = {
      id: room.seriesId,
      tmdbId: room.tmdbId > 0 ? room.tmdbId : undefined,
      category: room.seriesCategory,
      title: room.seriesTitle,
      originalTitle: room.seriesTitle,
      coverImage: '',
      bannerImage: '',
      genres: [],
      dubStudio: 'NexStream',
      director: '',
      rating: 0,
      episodesCount: Math.max(1, room.episodeNumber),
      synopsis: '',
      seasons: [
        {
          id: `${room.seriesId}-s${room.seasonNumber}`,
          seasonNumber: room.seasonNumber,
          title: `الموسم ${room.seasonNumber}`,
          episodesCount: Math.max(1, room.episodeNumber),
          episodes: [fallbackEpisode],
        },
      ],
      episodes: [fallbackEpisode],
    };
    setActiveVideoSession({ series: fallbackSeries, episode: fallbackEpisode });
    setActiveWatchPartyCode(room.roomCode);
  };

  const handleStartWatchPartyFromSeries = async (
    ep: DubEpisode,
    ser: DubSeries,
    seasonNum: number
  ) => {
    const knownMapping = resolveKnownTmdbMapping(
      { id: ser.id, tmdbId: ser.tmdbId, category: ser.category },
      ser.tmdbId
    );
    const hasDrive = hasSavedEpisodeDriveOrVideo(ep);
    const engine =
      knownMapping?.tmdbId || ser.id ? 'nexstream' : hasDrive ? 'native' : 'nexstream';

    try {
      const room = await createWatchPartyRoom({
        seriesId: ser.id,
        seriesTitle: ser.title,
        seriesCategory: ser.category,
        tmdbId: knownMapping?.tmdbId ?? ser.tmdbId ?? 0,
        seasonNumber: seasonNum,
        episodeId: ep.id,
        episodeNumber: ep.episodeNumber,
        episodeTitle: ep.title,
        serverEngine: engine,
        currentTime: 0,
        isPlaying: false,
      });
      setActiveVideoSession({ series: ser, episode: ep });
      setActiveWatchPartyCode(room.roomCode);
    } catch {
      // Fall back to opening the Create Room modal so user sees the clear Google sign-in prompt/error
      setWatchPartyPrefillCode('');
      setWatchPartyModalMode('create');
      setIsWatchPartyJoinOpen(true);
    }
  };

  if (!canAccessSite) {
    return (
      <AccessGateScreen
        gateConfig={gateConfig}
        onUnlocked={() => {
          setHasLocalSession(Boolean(readLocalAuthSessionMarker()));
          setIsUnlockedLocally(true);
        }}
      />
    );
  }

  const isSkyGlass = !siteStyleMeta.isLight;
  const hasCustomImageBg =
    (siteBgConfig.mode === 'upload' || siteBgConfig.mode === 'url') &&
    Boolean(siteBgConfig.customUrl);
  const activeBgImageUrl = resolveSiteBackgroundImageUrl(siteBgConfig);

  return (
    <div
      data-site-style={siteStyleId}
      style={
        siteStyleMeta.isLight && !hasCustomImageBg
          ? { backgroundColor: siteStyleMeta.bgHex }
          : {
              background: activeBgPreset.gradient,
            }
      }
      className={`relative min-h-screen w-full max-w-full overflow-x-hidden flex flex-col font-sans transition-colors duration-300 ${
        siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white'
      }`}
      dir="rtl"
    >
      {/* Fixed Global Site Background Layer: crisp original image + separate brightness dimmer */}
      {(isSkyGlass || hasCustomImageBg) && (
        <div
          className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
          aria-hidden="true"
        >
          {activeBgImageUrl ? (
            <img
              src={activeBgImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{
                imageRendering: 'auto',
                filter: 'var(--aniverse-bg-filter)',
              }}
              className="aniverse-global-bg-layer w-full h-full object-cover opacity-100"
            />
          ) : (
            <>
              <div
                className="aniverse-global-bg-layer absolute inset-0 opacity-100"
                style={{ background: activeBgPreset.gradient }}
              />
              {activeBgPreset.overlayClass && (
                <div className={`absolute inset-0 ${activeBgPreset.overlayClass}`} />
              )}
            </>
          )}
          <div className="aniverse-global-bg-dimmer absolute inset-0 transition-[background-color] duration-200" />
        </div>
      )}

      {/* Navigation Header */}
      <Navbar
        currentTab={currentTab}
        activeHomeFilter={activeHomeFilter}
        onSelectHomeFilter={(filter) => setActiveHomeFilter(filter)}
        onSelectTab={(tab) => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenFeaturedReader={handleOpenAdventureTimeReader}
        onOpenSearch={() => setIsSearchModalOpen(true)}
        onOpenStyles={() => setIsStyleModalOpen(true)}
        onOpenFavorites={() => setIsFavoritesOpen(true)}
        onOpenImport={isOwnerAdmin ? () => setIsAdminOpen(true) : undefined}
        totalWorksCount={allEffectiveMedia.length + COMICS_DATA.length}
        favoritesCount={favoriteIds.length}
        currentStyleName={siteStyleMeta.name}
        isLightMode={Boolean(siteStyleMeta.isLight)}
        onOpenWatchPartyJoin={() => {
          setWatchPartyPrefillCode('');
          setWatchPartyModalMode('create');
          setIsWatchPartyJoinOpen(true);
        }}
        activeWatchPartyCode={activeWatchPartyCode}
        currentUser={currentUserBadge}
        isOwnerAdmin={isOwnerAdmin}
        onSignOut={() => {
          setIsAdminOpen(false);
          setCreateWorkCategory(null);
          setIsOwnerAdmin(false);
          setAuthReadyUser(false);
          setHasLocalSession(false);
          setIsUnlockedLocally(false);
          setCurrentUserBadge(null);
          void signOutUser();
        }}
      />

      {/* Main Content Area (extra bottom padding on mobile for floating Bottom Nav) */}
      <main
        className={`relative z-10 flex-1 w-full max-w-full overflow-x-hidden pb-24 lg:pb-16 ${
          currentTab === 'home' ? '' : 'pt-14 lg:pt-16 lg:pr-14'
        }`}
      >
        {/* VIEW: HOME PAGE (Reference Charcoal Glass Bento Layout) */}
        {currentTab === 'home' && (
          <div className="space-y-8 sm:space-y-12 overflow-x-hidden">
            {/* Hero Banner + Desktop Side Rail + Desktop 'قد يعجبك' + Mobile New Eps & Continue Watching */}
            <StyledHeroShowcase
              styleId={siteStyleId}
              featuredWorks={filteredHomeMedia}
              allWorks={allEffectiveMedia}
              comics={COMICS_DATA}
              watchHistory={watchHistory}
              activeHomeFilter={activeHomeFilter}
              onSelectHomeFilter={(filter) => setActiveHomeFilter(filter)}
              onSelectMedia={(s) => setSelectedDubForDetail(s)}
              onPlayMedia={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
              onSelectComic={(c) => setSelectedComicForDetail(c)}
              onReadComic={(c) =>
                setActiveReadingSession({ comic: c, chapter: c.chapters[0] })
              }
              onOpenSearch={() => setIsSearchModalOpen(true)}
              onResumeHistory={handleResumeWatchHistory}
              onSeeAllSuggestions={() => setIsSearchModalOpen(true)}
              onStartWatchParty={(ep, ser, seasonNum) => {
                void handleStartWatchPartyFromSeries(ep, ser, seasonNum);
              }}
            />

            {/* Continue Watching Horizontal Row (Desktop only below Bento when user has >3 items) */}
            {watchHistory.length > 0 && (
              <section className="hidden lg:block max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2
                    className={`text-lg sm:text-xl font-black flex items-center gap-2 ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-white/90 shrink-0" />
                    <span>متابعة المشاهدة</span>
                  </h2>
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      siteStyleMeta.isLight ? 'text-neutral-500' : 'text-white/80'
                    }`}
                  >
                    {watchHistory.length} أعمال
                  </span>
                </div>

                <div className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1">
                  {watchHistory.map((item) => {
                    const pct =
                      item.duration > 0
                        ? Math.min(100, Math.round((item.currentTime / item.duration) * 100))
                        : 0;
                    return (
                      <div
                        key={item.seriesId}
                        onClick={() => handleResumeWatchHistory(item)}
                        className={`group relative w-[74vw] sm:w-[270px] shrink-0 snap-start rounded-[20px] overflow-hidden border cursor-pointer transition-all ${
                          isSkyGlass
                            ? 'glass-card-surface border-white/45 hover:border-white/80'
                            : 'glass-card-surface hover:border-white/60'
                        }`}
                      >
                        <div className="relative aspect-[16/9] w-full bg-[#2b5ea8]/40 overflow-hidden">
                          {item.thumbnail ? (
                            <img
                              src={item.thumbnail}
                              alt={item.seriesTitle}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-[#4f92e4]/60 to-[#244691]/80 flex items-center justify-center">
                              <Play className="w-7 h-7 text-white/60" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#101e47]/85 via-[#18306a]/25 to-transparent" />

                          {/* Remove from history */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeWatchHistoryItem(item.seriesId);
                            }}
                            aria-label="إزالة من متابعة المشاهدة"
                            className="absolute top-2 left-2 w-7 h-7 rounded-full bg-[#1a3470]/65 hover:bg-[#1a3470]/90 border border-white/30 text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>

                          {/* Bottom details + circular play button */}
                          <div className="absolute inset-x-0 bottom-0 p-3 flex items-end justify-between gap-2">
                            <div className="min-w-0 flex-1 text-right">
                              <div className="text-xs sm:text-sm font-black text-white truncate">
                                {item.seriesTitle}
                              </div>
                              <div className="text-[11px] text-white/90 tabular-nums whitespace-nowrap shrink-0 mt-0.5">
                                موسم {item.seasonNumber} · حلقة {item.episodeNumber}
                                {item.currentTime > 0
                                  ? ` · ${formatWatchTime(item.currentTime)}`
                                  : ''}
                              </div>
                            </div>
                            <span
                              className="w-9 h-9 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
                            >
                              <Play className="w-3.5 h-3.5 translate-x-[0.5px] fill-[#2e58b8] text-[#2e58b8]" />
                            </span>
                          </div>

                          {/* Progress bar */}
                          {pct > 0 && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
                              <div
                                className="h-full bg-white transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Trending Wide Cards Row (Apple TV Mobile Wide Showcase) */}
            {trendingWideWorks.length > 0 && (
              <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2
                    className={`text-lg sm:text-xl font-black flex items-center gap-2 ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-white/90 shrink-0" />
                    <span>الرائج الآن</span>
                  </h2>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      siteStyleMeta.isLight ? 'text-neutral-500' : 'text-white/80'
                    }`}
                  >
                    مختارات اليوم
                  </span>
                </div>

                {/* Mobile horizontal wide cards -> Desktop crisp 3-col grid */}
                <div className="flex lg:grid lg:grid-cols-3 gap-3 sm:gap-4 overflow-x-auto lg:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                  {trendingWideWorks.map((work) => (
                    <div
                      key={work.id}
                      className="w-[82vw] sm:w-[340px] lg:w-auto shrink-0 snap-start"
                    >
                      <DubSeriesCard
                        series={work}
                        variant="wide"
                        onSelectSeries={(s) => setSelectedDubForDetail(s)}
                        onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Mobile-only Compact 3-Column Active Section Grid ("قد يعجبك" / active filter) */}
            {filteredHomeMedia.length > 0 && (
              <section className="lg:hidden max-w-[1380px] mx-auto px-3.5 sm:px-6">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h2
                    className={`text-sm font-black ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    {activeHomeFilter === 'all' ? 'قد يعجبك' : activeFilterLabel}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsSearchModalOpen(true)}
                    className="glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-[11px] font-bold text-white cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    عرض الكل
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {filteredHomeMedia.slice(0, 9).map((work) => (
                    <DubSeriesCard
                      key={`mob-grid-${work.id}`}
                      series={work}
                      onSelectSeries={(s) => setSelectedDubForDetail(s)}
                      onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Section 1: Anime Compact Carousel / 5-6 Col Grid */}
            {allAnimeWorks.length > 0 && (
              <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2
                    className={`text-base sm:text-xl font-black ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    الأنمي
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentTab('anime');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`glass-pill glass-pill-hover px-3 py-1 rounded-full text-xs font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      siteStyleMeta.isLight ? 'text-neutral-800' : 'text-white'
                    }`}
                  >
                    <span>عرض الكل</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex sm:grid sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                  {allAnimeWorks.slice(0, 12).map((anime) => (
                    <div
                      key={anime.id}
                      className="w-[31vw] max-w-[130px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                    >
                      <DubSeriesCard
                        series={anime}
                        onSelectSeries={(s) => setSelectedDubForDetail(s)}
                        onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Section 2: TV Series Carousel / Grid */}
            <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2
                  className={`text-lg sm:text-2xl font-black ${
                    siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                  }`}
                >
                  المسلسلات
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentTab('tv');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    siteStyleMeta.isLight ? 'text-neutral-800' : 'text-white'
                  }`}
                >
                  <span>عرض الكل</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {allTvWorks.length > 0 ? (
                <div className="flex sm:grid sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                  {allTvWorks.slice(0, 12).map((series) => (
                    <div
                      key={series.id}
                      className="w-[31vw] max-w-[130px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                    >
                      <DubSeriesCard
                        series={series}
                        onSelectSeries={(s) => setSelectedDubForDetail(s)}
                        onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  onClick={() => {
                    setCurrentTab('tv');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="glass-azure-panel rounded-[26px] p-5 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer hover:border-white/70 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-white/25 border border-white/40 backdrop-blur-md flex items-center justify-center text-white shrink-0">
                      <MonitorPlay className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-white">
                        المسلسلات التلفزيونية
                      </h3>
                      <p className="text-xs text-white/90 mt-0.5">
                        تصفح المسلسلات العالمية بمواسمها وحلقاتها الكاملة
                      </p>
                    </div>
                  </div>
                  <span className="px-5 py-2 rounded-full bg-white text-[#2e58b8] font-bold text-xs whitespace-nowrap shrink-0">
                    فتح القسم
                  </span>
                </div>
              )}
            </section>

            {/* Section 3: Movies Carousel / Grid */}
            {allMovieWorks.length > 0 && (
              <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2
                    className={`text-lg sm:text-2xl font-black ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    الأفلام
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentTab('movies');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      siteStyleMeta.isLight ? 'text-neutral-800' : 'text-white'
                    }`}
                  >
                    <span>عرض الكل</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex sm:grid sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                  {allMovieWorks.slice(0, 12).map((movie) => (
                    <div
                      key={movie.id}
                      className="w-[31vw] max-w-[130px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                    >
                      <DubSeriesCard
                        series={movie}
                        onSelectSeries={(s) => setSelectedDubForDetail(s)}
                        onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Section 4: Animation & Cartoon Carousel / Grid */}
            {allDubbedWorks.length > 0 && (
              <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2
                    className={`text-lg sm:text-2xl font-black ${
                      siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                    }`}
                  >
                    الأنميشن والكرتون
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentTab('dubbed');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      siteStyleMeta.isLight ? 'text-neutral-800' : 'text-white'
                    }`}
                  >
                    <span>عرض الكل</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex sm:grid sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                  {allDubbedWorks.slice(0, 12).map((series) => (
                    <div
                      key={series.id}
                      className="w-[31vw] max-w-[130px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                    >
                      <DubSeriesCard
                        series={series}
                        onSelectSeries={(s) => setSelectedDubForDetail(s)}
                        onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Section 5: Comics Carousel / Grid */}
            <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2
                  className={`text-lg sm:text-2xl font-black ${
                    siteStyleMeta.isLight ? 'text-neutral-900' : 'text-white drop-shadow-sm'
                  }`}
                >
                  الكوميكس
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentTab('comics');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    siteStyleMeta.isLight ? 'text-neutral-800' : 'text-white'
                  }`}
                >
                  <span>عرض الكل</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex sm:grid sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory pb-1">
                {COMICS_DATA.map((comic) => (
                  <div
                    key={comic.id}
                    className="w-[31vw] max-w-[130px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                  >
                    <ComicCard
                      comic={comic}
                      onSelect={(c) => setSelectedComicForDetail(c)}
                      onQuickRead={(c) =>
                        setActiveReadingSession({ comic: c, chapter: c.chapters[0] })
                      }
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Interactive 3D Browse Entry */}
            <div className="lg:pr-14">
              <BrowseShowcaseSection
                mediaWorks={allEffectiveMedia}
                comics={COMICS_DATA}
                onSelectMedia={(s) => setSelectedDubForDetail(s)}
                onPlayMedia={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                onSelectComic={(c) => setSelectedComicForDetail(c)}
                onReadComic={(c) =>
                  setActiveReadingSession({ comic: c, chapter: c.chapters[0] })
                }
              />
            </div>

            {/* Global Search & Genre Explorer */}
            <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
              <div
                className={`rounded-[28px] p-4 sm:p-6 space-y-4 ${
                  siteStyleMeta.isLight
                    ? 'bg-white/90 border border-neutral-300 text-neutral-900 shadow-sm'
                    : 'glass-window'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                      <Search className="w-4 h-4 text-white/90 shrink-0" />
                      <span>البحث الشامل والتصنيفات</span>
                    </h2>
                    <p className="text-xs text-white/80 mt-0.5">
                      ابحث عن أي أنمي أو مسلسل أو فيلم أو كوميكس
                    </p>
                  </div>
                </div>
                <GlobalSearchPanel
                  onSelectMedia={(s) => setSelectedDubForDetail(s)}
                  onSelectComic={(c) => setSelectedComicForDetail(c)}
                  onNavigateTab={(tab) => {
                    setCurrentTab(tab);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </div>
            </section>
          </div>
        )}

        {/* VIEW: ANIME SECTION PAGE */}
        {currentTab === 'anime' && (
          <AnimeView
            onSelectSeries={(s) => setSelectedDubForDetail(s)}
            onPlayEpisode={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
            onOpenAdmin={() => setIsAdminOpen(true)}
            isOwnerAdmin={isOwnerAdmin}
            onOpenCreateWork={
              isOwnerAdmin ? () => setCreateWorkCategory('anime') : undefined
            }
          />
        )}

        {/* VIEW: MOVIES SECTION PAGE */}
        {currentTab === 'movies' && (
          <MoviesView
            onSelectSeries={(s) => setSelectedDubForDetail(s)}
            onPlayEpisode={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
            onOpenAdmin={() => setIsAdminOpen(true)}
            isOwnerAdmin={isOwnerAdmin}
            onOpenCreateWork={
              isOwnerAdmin ? () => setCreateWorkCategory('movie') : undefined
            }
          />
        )}

        {/* VIEW: TV SERIES SECTION PAGE */}
        {currentTab === 'tv' && (
          <TvSeriesView
            onSelectSeries={(s) => setSelectedDubForDetail(s)}
            onPlayEpisode={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
            onOpenAdmin={() => setIsAdminOpen(true)}
            isOwnerAdmin={isOwnerAdmin}
            onOpenCreateWork={
              isOwnerAdmin ? () => setCreateWorkCategory('tv') : undefined
            }
          />
        )}

        {/* VIEW: COMICS CATALOG & READER PAGE */}
        {currentTab === 'comics' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
            <div className="border-b border-white/35 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <span className="text-xs font-bold tracking-wider text-white/90">
                  مكتبة الكوميكس التفاعلية
                </span>
                <h1 className="text-3xl sm:text-4xl font-black text-white mt-1 drop-shadow-sm">
                  قسم الكوميكس والمانجا المترجمة
                </h1>
                <p className="text-sm mt-1 max-w-xl text-white/90">
                  تصفح فصول الكوميكس الكاملة، كل سلسلة تمتلك صفحاتها وفصولها وغلافها المستقل دون اختلاط.
                </p>
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 absolute top-1/2 right-3 -translate-y-1/2 text-white/85" />
                <input
                  type="text"
                  placeholder="ابحث عن اسم العمل أو المؤلف..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="glass-pill w-full text-white placeholder:text-white/75 text-xs rounded-full py-2.5 pr-9 pl-4 focus:outline-none focus:border-white/70 transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
              <button
                type="button"
                onClick={() => setSelectedGenre('all')}
                className={`px-4 py-1.5 text-xs font-bold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  selectedGenre === 'all'
                    ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                    : 'glass-pill glass-pill-hover text-white/95'
                }`}
              >
                جميع الأعمال
              </button>
              {['مغامرات', 'فانتازيا وخيال', 'رعب نفسي', 'كوميديا سوداء'].map((genre) => (
                <button
                  type="button"
                  key={genre}
                  onClick={() => setSelectedGenre(genre)}
                  className={`px-4 py-1.5 text-xs font-bold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    selectedGenre === genre
                      ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                      : 'glass-pill glass-pill-hover text-white/95'
                  }`}
                >
                  {genre}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {filteredComics.map((comic) => (
                <ComicCard
                  key={comic.id}
                  comic={comic}
                  onSelect={(c) => setSelectedComicForDetail(c)}
                  onQuickRead={(c) =>
                    setActiveReadingSession({ comic: c, chapter: c.chapters[0] })
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* VIEW: DUBBED WORKS & HIERARCHICAL SERIES NAVIGATION */}
        {currentTab === 'dubbed' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
            <div className="border-b border-white/35 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <span className="text-xs font-bold tracking-wider text-white/90">
                  قسم الأنميشن والكرتون
                </span>
                <h1 className="text-3xl sm:text-4xl font-black text-white mt-1 drop-shadow-sm">
                  قسم الأنميشن والكرتون
                </h1>
                <p className="text-sm mt-1 max-w-xl text-white/90">
                  اختر المسلسل لاستعراض العرض الزجاجي، المواسم، والحلقات الكاملة بأعلى جودة.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isOwnerAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsAdminOpen(true)}
                    className="glass-pill glass-pill-hover px-4 py-2 text-white rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4 text-white/90" />
                    <span>إدارة المسلسلات والروابط</span>
                  </button>
                )}

                <span className="text-xs flex items-center gap-1.5 text-white/90 whitespace-nowrap shrink-0">
                  <Volume2 className="w-4 h-4 text-white/90" />
                  <span>دبلجة رسمية باللغة العربية الفصحى</span>
                </span>
              </div>
            </div>

            <div>
              <div className="mb-4">
                <h2 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-sm">
                  <Film className="w-4 h-4 text-white/90" />
                  <span>المسلسلات المتاحة (اضغط على المسلسل لفتحه)</span>
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {allDubbedWorks.map((series) => (
                  <DubSeriesCard
                    key={series.id}
                    series={series}
                    onSelectSeries={(s) => setSelectedDubForDetail(s)}
                    onQuickPlay={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
                  />
                ))}
              </div>
            </div>

            {featuredDubSeries && (
              <div className="glass-window p-6 sm:p-8 rounded-[28px]">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                  <div>
                    <h3 className="text-xl font-bold text-white">
                      حلقات مسلسل «{featuredDubSeries.title}» - {featuredDubSeries.seasons[0]?.title || 'الموسم الأول'}
                    </h3>
                    <p className="text-xs text-white/60 mt-0.5">
                      اضغط على أي حلقة للمشاهدة الفورية أو استعرض جميع المواسم والحلقات.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDubForDetail(featuredDubSeries)}
                    className="text-xs font-bold text-white/70 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>استعراض تفاصيل المسلسل</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {featuredDubSeries.episodes.map((ep) => (
                    <DubCard
                      key={ep.id}
                      episode={ep}
                      series={featuredDubSeries}
                      onPlay={(e, s) => setActiveVideoSession({ episode: e, series: s })}
                      onSelectSeries={(s) => setSelectedDubForDetail(s)}
                    />
                  ))}
                </div>
              </div>
            )}

            <TmdbAnimeSection
              mode="dubbed"
              onPlayEpisode={(ep, s) => setActiveVideoSession({ episode: ep, series: s })}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer
        className={`relative z-10 border-t py-10 ${
          siteStyleMeta.isLight
            ? 'border-neutral-300/80 bg-[#ede7dd] text-neutral-700'
            : 'glass-azure-panel border-x-0 border-b-0 text-white/95'
        }`}
      >
        <div
          className={`max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8 flex flex-col md:flex-row items-center justify-between gap-6 text-xs ${
            siteStyleMeta.isLight ? 'text-neutral-600' : 'text-white/95'
          }`}
        >
          <div className="flex items-center gap-3">
            <BrandLogo size="xs" />
            <span>
              منصة{' '}
              <strong className={siteStyleMeta.isLight ? 'text-neutral-950' : 'text-white'}>
                AniVerse
              </strong>{' '}
              لعرض الكوميكس والأنميشن والكرتون. جميع حقوق الترجمة والرسم محفوظة لمبدعيها.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <button
              onClick={() => setCurrentTab('home')}
              className="hover:text-neutral-300 transition-colors cursor-pointer"
            >
              الرئيسية
            </button>
            <button
              onClick={() => setCurrentTab('anime')}
              className="hover:text-white transition-colors cursor-pointer font-medium"
            >
              الأنمي
            </button>
            <button
              onClick={() => setCurrentTab('movies')}
              className="hover:text-white transition-colors cursor-pointer font-medium"
            >
              الأفلام
            </button>
            <button
              onClick={() => setCurrentTab('tv')}
              className="hover:text-white transition-colors cursor-pointer font-medium"
            >
              المسلسلات التلفزيونية
            </button>
            <button
              onClick={() => setCurrentTab('dubbed')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              الأنميشن والكرتون
            </button>
            <button
              onClick={() => setCurrentTab('comics')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              الكوميكس
            </button>

            <PWAInstallButton variant="footer" />

            {/* Strictly Hidden Admin Gateway in Footer (Owner Only) */}
            {isOwnerAdmin && (
              <button
                onClick={() => setIsAdminOpen(true)}
                className={`flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-[11px] ${
                  isSkyGlass ? 'text-white/75' : 'text-white/45'
                }`}
                title="لوحة تحكم المشرف لإدارة روابط درايف والترجمات (Ctrl+Shift+A)"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-white/80" />
                <span>لوحة المشرف</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Comic Reader Modal - Opens only the selected comic's pages */}
      {activeReadingSession && (
        <ComicReader
          comicId={activeReadingSession.comic.id}
          chapterId={activeReadingSession.chapter.id}
          title={activeReadingSession.comic.title}
          chapterTitle={activeReadingSession.chapter.title}
          pages={activeReadingSession.chapter.pages}
          onClose={() => setActiveReadingSession(null)}
        />
      )}

      {/* Dubbed Series Detail Modal - Shows series info, seasons list, and episodes */}
      {liveSelectedDub && (
        <DubSeriesDetailModal
          series={liveSelectedDub}
          onClose={() => setSelectedDubForDetail(null)}
          onPlayEpisode={(ep, ser) => {
            setActiveVideoSession({ episode: ep, series: ser });
          }}
          onStartWatchParty={(ep, ser, seasonNum) => {
            void handleStartWatchPartyFromSeries(ep, ser, seasonNum);
          }}
        />
      )}

      {/* Embedded Cinema Video Player Modal (Pure Cinema for Viewer) */}
      {liveActiveVideoEpisode && liveActiveVideoSeries && (
        <VideoPlayerModal
          episode={liveActiveVideoEpisode}
          seriesTitle={liveActiveVideoSeries.title}
          seriesId={liveActiveVideoSeries.id}
          tmdbId={liveActiveVideoSeries.tmdbId}
          seriesOriginalTitle={liveActiveVideoSeries.originalTitle}
          seriesCategory={liveActiveVideoSeries.category}
          seasonNumber={
            liveActiveVideoSeries.seasons?.find((s) =>
              (s.episodes || []).some((e) => e.id === liveActiveVideoEpisode.id)
            )?.seasonNumber || 1
          }
          allEpisodes={
            liveActiveVideoSeries.seasons && liveActiveVideoSeries.seasons.length > 0
              ? liveActiveVideoSeries.seasons.flatMap((s) => s.episodes || [])
              : liveActiveVideoSeries.episodes
          }
          onSelectEpisode={(newEp) =>
            setActiveVideoSession({
              episode: newEp,
              series: liveActiveVideoSeries,
            })
          }
          onClose={() => setActiveVideoSession(null)}
          onOpenAdmin={isOwnerAdmin ? () => setIsAdminOpen(true) : undefined}
          watchPartyCode={activeWatchPartyCode}
          onWatchPartyCodeChange={setActiveWatchPartyCode}
          onOpenJoinWatchParty={() => {
            setWatchPartyPrefillCode('');
            setWatchPartyModalMode('join');
            setIsWatchPartyJoinOpen(true);
          }}
          onSyncWatchPartyEpisode={openEpisodeFromWatchPartyRoom}
        />
      )}

      {/* Comic Detail Modal - Lists only the chapters for that comic */}
      {selectedComicForDetail && (
        <ComicDetailModal
          comic={selectedComicForDetail}
          onClose={() => setSelectedComicForDetail(null)}
          onReadChapter={(chapter) =>
            setActiveReadingSession({
              comic: selectedComicForDetail,
              chapter: chapter,
            })
          }
        />
      )}

      {/* Admin Media Dashboard Modal (Strictly Locked to Verified Owner Email) */}
      {isOwnerAdmin && (
        <AdminMediaDashboard
          isOpen={isAdminOpen}
          onClose={() => {
            setIsAdminOpen(false);
            setAdminPreselect({});
          }}
          initialSeriesId={
            adminPreselect.seriesId || activeVideoSession?.series.id || selectedDubForDetail?.id
          }
          initialEpisodeId={adminPreselect.episodeId || activeVideoSession?.episode.id}
          onOpenCreateWork={() => {
            const defaultCat: CustomWorkCategory =
              currentTab === 'movies'
                ? 'movie'
                : currentTab === 'tv'
                ? 'tv'
                : currentTab === 'dubbed'
                ? 'dubbed'
                : 'anime';
            setCreateWorkCategory(defaultCat);
          }}
        />
      )}

      {/* Global Search & Genre Explorer Modal */}
      <GlobalSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        onSelectMedia={(series) => setSelectedDubForDetail(series)}
        onSelectComic={(comic) => setSelectedComicForDetail(comic)}
        onNavigateTab={(tab) => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Interactive Style Selector Modal ("الأنماط") */}
      <StyleSelectorModal
        isOpen={isStyleModalOpen}
        currentStyleId={siteStyleId}
        onSelectStyle={(next) => setSiteStyleId(next)}
        onClose={() => setIsStyleModalOpen(false)}
        sampleCovers={allEffectiveMedia
          .slice(0, 4)
          .map((w) => w.coverImage || w.bannerImage)
          .filter(Boolean)}
      />

      {/* Owner-Only Add/Edit Custom Work Modal (Opened strictly from Admin Panel by verified owner) */}
      {isOwnerAdmin && (
        <AdminCreateWorkModal
          isOpen={createWorkCategory !== null}
          defaultCategory={createWorkCategory || 'anime'}
          onClose={() => setCreateWorkCategory(null)}
          onOpenLinksDashboard={(seriesId, episodeId) => {
            setAdminPreselect({ seriesId, episodeId });
            setIsAdminOpen(true);
          }}
        />
      )}

      {/* Watch Party Create / Join Hub Modal (create room for any work or join with 6-char code) */}
      <WatchPartyJoinModal
        isOpen={isWatchPartyJoinOpen}
        initialCode={watchPartyPrefillCode}
        initialMode={watchPartyModalMode}
        availableSeries={allEffectiveMedia}
        onClose={() => setIsWatchPartyJoinOpen(false)}
        onJoined={(room) => {
          openEpisodeFromWatchPartyRoom(room);
        }}
      />

      {/* Favorites Modal (Opened from Floating Rail Bookmark Icon / Menu) */}
      {isFavoritesOpen && (
        <div
          className="fixed inset-0 z-[110] bg-[#1e4a9a]/40 backdrop-blur-xl flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setIsFavoritesOpen(false)}
        >
          <div
            className="glass-modal-panel w-full max-w-3xl max-h-[85dvh] rounded-[28px] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 p-5 border-b border-white/25">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-white/20 border border-white/35 flex items-center justify-center text-white">
                  <Bookmark className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-black text-white">المفضلة</h3>
                  <p className="text-xs text-white/80 tabular-nums">
                    {favoriteIds.length} أعمال محفوظة
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsFavoritesOpen(false)}
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 border border-white/35 text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {(() => {
                const favWorks = allEffectiveMedia.filter((w) => favoriteIds.includes(w.id));
                const favComics = COMICS_DATA.filter((c) => favoriteIds.includes(c.id));
                if (favWorks.length === 0 && favComics.length === 0) {
                  return (
                    <div className="py-12 text-center space-y-2">
                      <Bookmark className="w-8 h-8 text-white/25 mx-auto" />
                      <div className="text-sm font-bold text-white/80">
                        قائمة المفضلة فارغة حالياً
                      </div>
                      <p className="text-xs text-white/50">
                        اضغط على زر «+» في أي عمل لإضافته والوصول إليه بسرعة من هنا.
                      </p>
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                    {favWorks.map((work) => (
                      <DubSeriesCard
                        key={`fav-${work.id}`}
                        series={work}
                        onSelectSeries={(s) => {
                          setIsFavoritesOpen(false);
                          setSelectedDubForDetail(s);
                        }}
                        onQuickPlay={(ep, s) => {
                          setIsFavoritesOpen(false);
                          setActiveVideoSession({ episode: ep, series: s });
                        }}
                      />
                    ))}
                    {favComics.map((comic) => (
                      <ComicCard
                        key={`fav-comic-${comic.id}`}
                        comic={comic}
                        onSelect={(c) => {
                          setIsFavoritesOpen(false);
                          setSelectedComicForDetail(c);
                        }}
                        onQuickRead={(c) => {
                          setIsFavoritesOpen(false);
                          setActiveReadingSession({ comic: c, chapter: c.chapters[0] });
                        }}
                      />
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <IdleScreensaverModal
        works={allEffectiveMedia}
        isActive={isIdleActive}
        onDismiss={() => setIsIdleActive(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
