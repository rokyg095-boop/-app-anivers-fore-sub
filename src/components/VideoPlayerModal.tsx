import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  Subtitles,
  Tv,
  Check,
  Lock,
  ChevronRight,
  ChevronLeft,
  X,
  Layers,
  ShieldCheck,
  Expand,
  AlertCircle,
  Loader2,
  Globe,
  Users,
  Cast,
  Copy,
  Image as ImageIcon,
  Upload,
  Link2,
} from 'lucide-react';
import { DubEpisode } from '../data/mockData.ts';
import {
  extractDriveFileId,
  isGoogleDriveSource,
  normalizeDriveDirectUrl,
  getDrivePreviewUrl,
  getYouTubeEmbedUrl,
  getCustomEpisodeSource,
  getAvailableDriveServers,
  CustomEpisodeConfig,
  SubtitleTrack,
  DEFAULT_SUBTITLE_TRACKS,
  SOURCES_UPDATED_EVENT
} from '../utils/videoSource';
import {
  fetchNexstreamEmbedUrl,
  fetchNexstreamStatus,
  hasSavedEpisodeDriveOrVideo,
  isEpisodePlayableViaNexstream,
  isValidNexstreamEmbedUrl,
  resolveKnownTmdbMapping,
} from '../config/nexstream';
import { auth } from '../firebase.ts';
import { WatchPartyPanel } from './WatchPartyPanel.tsx';
import {
  createWatchPartyRoom,
  endWatchPartyRoom,
  getWatchPartySyncedTimestamp,
  leaveWatchPartyRoom,
  parseWatchPartySyncSignal,
  sendWatchPartyMessage,
  sendWatchPartySyncSignal,
  subscribeWatchPartyRoom,
  updateWatchPartyEpisode,
  updateWatchPartyParticipantHeartbeat,
  updateWatchPartyPlayback,
  WATCH_PARTY_STALE_MS,
  WatchPartyMessage,
  WatchPartyParticipant,
  WatchPartyRoom,
} from '../utils/watchParty.ts';
import { saveWatchHistoryItem } from '../utils/watchHistory.ts';
import { useSiteStyle } from '../utils/siteStyle.ts';
import { ENTERTAINMENT_PROVIDERS } from './ProvidersRow.tsx';
import {
  getSavedBackgroundLibraryOptions,
  isValidWatchBackgroundUrl,
  readWatchBackgroundFile,
  useWatchBackground,
  WATCH_BACKGROUND_PRESETS,
} from '../utils/watchBackground.ts';

interface VideoPlayerModalProps {
  episode: DubEpisode;
  seriesTitle: string;
  seriesId?: string;
  tmdbId?: number;
  seriesOriginalTitle?: string;
  seriesCategory?: string;
  seasonNumber?: number;
  allEpisodes: DubEpisode[];
  onSelectEpisode: (ep: DubEpisode) => void;
  onClose: () => void;
  onOpenAdmin?: () => void;
  isOwnerAdmin?: boolean;
  watchPartyCode?: string | null;
  onWatchPartyCodeChange?: (code: string | null) => void;
  onOpenJoinWatchParty?: () => void;
  onSyncWatchPartyEpisode?: (room: WatchPartyRoom) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  episode,
  seriesTitle,
  seriesId,
  tmdbId,
  seriesOriginalTitle,
  seriesCategory,
  seasonNumber = 1,
  allEpisodes,
  onSelectEpisode,
  onClose,
  onOpenAdmin,
  isOwnerAdmin = false,
  watchPartyCode = null,
  onWatchPartyCodeChange,
  onOpenJoinWatchParty,
  onSyncWatchPartyEpisode,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<any>(null);
  const lastHistorySaveRef = useRef<number>(0);
  const [siteStyleId] = useSiteStyle();
  const isAppleTvMode = siteStyleId === 'apple-tv-glass';

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.9);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState<boolean>(false);
  const [isTheaterMode, setIsTheaterMode] = useState<boolean>(false);
  const [videoFitMode, setVideoFitMode] = useState<'contain' | 'cover'>('contain');
  const [showControls, setShowControls] = useState<boolean>(true);
  const [playFeedback, setPlayFeedback] = useState<'play' | 'pause' | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(0);
  const [castNotice, setCastNotice] = useState<{
    message: string;
    copyUrl: string;
    copied?: boolean;
  } | null>(null);
  const castNoticeTimerRef = useRef<number | null>(null);
  const watchBg = useWatchBackground(seriesId);
  const [showWatchBgPanel, setShowWatchBgPanel] = useState<boolean>(false);
  const [watchTargetScope, setWatchTargetScope] = useState<'work' | 'default'>(() =>
    seriesId ? 'work' : 'default'
  );
  const [watchBgSaving, setWatchBgSaving] = useState<boolean>(false);
  const [watchDimDraft, setWatchDimDraft] = useState<number>(watchBg.config.dimLevel);
  const [watchBgUrlInput, setWatchBgUrlInput] = useState<string>(() =>
    seriesId && watchBg.config.workImageUrl.startsWith('http')
      ? watchBg.config.workImageUrl
      : watchBg.config.mode === 'url'
      ? watchBg.config.imageUrl
      : ''
  );
  const [watchBgBrokenUrl, setWatchBgBrokenUrl] = useState<string | null>(null);
  const [watchBgNotice, setWatchBgNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const watchFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setWatchDimDraft(watchBg.config.dimLevel);
  }, [watchBg.config.dimLevel]);

  useEffect(() => {
    if (!seriesId && watchTargetScope === 'work') {
      setWatchTargetScope('default');
    }
  }, [seriesId, watchTargetScope]);

  useEffect(() => {
    if (watchTargetScope === 'work' && seriesId) {
      setWatchBgUrlInput(
        watchBg.config.workImageUrl.startsWith('http') ? watchBg.config.workImageUrl : ''
      );
    } else {
      setWatchBgUrlInput(watchBg.config.mode === 'url' ? watchBg.config.imageUrl : '');
    }
  }, [watchTargetScope, seriesId, watchBg.config.workImageUrl, watchBg.config.mode, watchBg.config.imageUrl]);

  useEffect(() => {
    if (!isOwnerAdmin || !showWatchBgPanel) return;
    if (watchDimDraft === watchBg.config.dimLevel) return;
    const timer = window.setTimeout(() => {
      void watchBg.saveDefaultWatch({ mode: 'dim-only', dimLevel: watchDimDraft });
    }, 550);
    return () => window.clearTimeout(timer);
  }, [isOwnerAdmin, showWatchBgPanel, watchDimDraft, watchBg.config.dimLevel, watchBg.saveDefaultWatch]);

  const effectiveWatchDimAlpha =
    isOwnerAdmin && showWatchBgPanel
      ? Math.min(0.85, Math.max(0, watchDimDraft / 100))
      : watchBg.visuals.dimAlpha;

  const activeWatchBgImageUrl =
    watchBg.visuals.imageUrl && watchBg.visuals.imageUrl !== watchBgBrokenUrl
      ? watchBg.visuals.imageUrl
      : null;
  const providerLabelsMap = React.useMemo(
    () => Object.fromEntries(ENTERTAINMENT_PROVIDERS.map((p) => [p.id, p.label])),
    []
  );
  const watchBgLibraryOptions =
    isOwnerAdmin && showWatchBgPanel ? getSavedBackgroundLibraryOptions(providerLabelsMap) : [];

  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;

  // Subtitles state
  const [availableSubtitles, setAvailableSubtitles] = useState<SubtitleTrack[]>([]);
  const [selectedSubtitleLang, setSelectedSubtitleLang] = useState<string>('ar'); // 'off' or lang code
  const [currentSubtitleText, setCurrentSubtitleText] = useState<string>('');
  const [showSubtitleMenu, setShowSubtitleMenu] = useState<boolean>(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);

  const knownTmdbMapping = resolveKnownTmdbMapping(
    { id: seriesId, tmdbId, category: seriesCategory },
    tmdbId
  );
  const hasNexstreamOption = Boolean(knownTmdbMapping?.tmdbId || seriesId);

  // Engine: 'nexstream' (primary default) vs 'native' (<video> Drive backup) vs 'embed' (Drive preview / YouTube backup)
  const [playerEngine, setPlayerEngine] = useState<'native' | 'embed' | 'nexstream'>(() =>
    hasNexstreamOption ? 'nexstream' : 'native'
  );
  const [nativeFailed, setNativeFailed] = useState<boolean>(false);
  const prevEpisodeIdRef = useRef<string>(episode.id);

  // Active custom link in background + selected multi-account server index
  const [activeSourceConfig, setActiveSourceConfig] = useState<CustomEpisodeConfig>({});
  const [activeServerIdx, setActiveServerIdx] = useState<number>(0);

  // NexStream player state (primary default server when available)
  const [nexstreamConfigured, setNexstreamConfigured] = useState<boolean | null>(null);
  const [nexstreamEmbedUrl, setNexstreamEmbedUrl] = useState<string | null>(null);
  const [nexstreamStatus, setNexstreamStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [nexstreamError, setNexstreamError] = useState<string | null>(null);
  const [nexstreamIframeLoaded, setNexstreamIframeLoaded] = useState<boolean>(false);
  const [nexstreamReloadNonce, setNexstreamReloadNonce] = useState<number>(0);

  // Watch Party state & loop-prevention refs
  const [wpRoom, setWpRoom] = useState<WatchPartyRoom | null>(null);
  const [wpParticipants, setWpParticipants] = useState<WatchPartyParticipant[]>([]);
  const [wpMessages, setWpMessages] = useState<WatchPartyMessage[]>([]);
  const [wpPanelOpen, setWpPanelOpen] = useState<boolean>(true);
  const [wpLauncherOpen, setWpLauncherOpen] = useState<boolean>(false);
  const [wpCreating, setWpCreating] = useState<boolean>(false);
  const [wpError, setWpError] = useState<string | null>(null);
  const [wpLocalOffline, setWpLocalOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [wpLocalBuffering, setWpLocalBuffering] = useState<boolean>(false);
  const [wpHeartbeatTick, setWpHeartbeatTick] = useState<number>(0);
  const isRemoteWpUpdateRef = useRef<boolean>(false);
  const lastAppliedWpRevisionRef = useRef<number>(0);
  const lastSyncedWpEpisodeIdRef = useRef<string>('');
  const pendingWpSeekTimeRef = useRef<number | null>(null);
  const seekDebounceTimerRef = useRef<number | null>(null);
  const wpRemoteClearTimerRef = useRef<number | null>(null);
  const wpBufferingTimerRef = useRef<number | null>(null);
  const wpResumeAfterSyncRef = useRef<boolean>(false);
  const wpPausedDueToWaitRef = useRef<boolean>(false);
  const wpLocalWaitingSentRef = useRef<boolean>(false);
  const currentUserId = auth.currentUser?.uid || null;
  const isWpHost = Boolean(wpRoom && currentUserId && wpRoom.hostUid === currentUserId);

  // Sync custom background source for current episode.
  // When switching to a new episode, default back to NexStream as the primary server.
  const syncSource = useCallback(
    (isEpisodeSwitch = false) => {
      const saved = getCustomEpisodeSource(episode.id);
      if (saved) {
        setActiveSourceConfig(saved);
        const subs = saved.subtitles || episode.subtitles || DEFAULT_SUBTITLE_TRACKS;
        setAvailableSubtitles(subs);
      } else {
        setActiveSourceConfig({});
        const subs = episode.subtitles || DEFAULT_SUBTITLE_TRACKS;
        setAvailableSubtitles(subs);
      }
      setActiveServerIdx(0);
      setNativeFailed(false);
      if (isEpisodeSwitch) {
        setPlayerEngine(hasNexstreamOption ? 'nexstream' : 'native');
      }
    },
    [episode.id, episode.subtitles, hasNexstreamOption]
  );

  useEffect(() => {
    const isEpisodeSwitch = prevEpisodeIdRef.current !== episode.id;
    prevEpisodeIdRef.current = episode.id;
    syncSource(isEpisodeSwitch);

    // Listen for real-time admin updates without kicking the user off their active server
    const handleStorageUpdate = (e: any) => {
      if (!e.detail || e.detail.episodeId === episode.id || e.detail.imported || e.detail.synced) {
        syncSource(false);
      }
    };
    window.addEventListener(SOURCES_UPDATED_EVENT, handleStorageUpdate);
    return () => window.removeEventListener(SOURCES_UPDATED_EVENT, handleStorageUpdate);
  }, [syncSource, episode.id]);

  // Record watched episode in local watch history for "متابعة المشاهدة"
  useEffect(() => {
    if (!seriesId || !episode.id) return;
    lastHistorySaveRef.current = Date.now();
    saveWatchHistoryItem({
      seriesId,
      seriesTitle,
      seriesCategory,
      seasonNumber,
      episodeId: episode.id,
      episodeNumber: episode.episodeNumber,
      episodeTitle: episode.title,
      thumbnail: episode.thumbnail || '',
      currentTime: 0,
      duration: 0,
    });
  }, [seriesId, seriesTitle, seriesCategory, seasonNumber, episode.id, episode.episodeNumber, episode.title, episode.thumbnail]);

  // Quietly check whether NEXSTREAM_API_KEY is configured on server (never blocks Drive playback)
  useEffect(() => {
    if (!hasNexstreamOption) return;
    let cancelled = false;
    void fetchNexstreamStatus().then((configured) => {
      if (!cancelled) setNexstreamConfigured(configured);
    });
    return () => {
      cancelled = true;
    };
  }, [hasNexstreamOption]);

  // Lazily fetch NexStream embed URL ONLY when user activates the NexStream server
  useEffect(() => {
    if (playerEngine !== 'nexstream' || !hasNexstreamOption) return;
    const controller = new AbortController();
    let cancelled = false;

    setNexstreamStatus('loading');
    setNexstreamError(null);
    setNexstreamEmbedUrl(null);
    setNexstreamIframeLoaded(false);

    fetchNexstreamEmbedUrl({
      tmdbId: knownTmdbMapping?.tmdbId,
      mediaType: knownTmdbMapping?.mediaType,
      seriesId,
      category: seriesCategory,
      title: seriesTitle,
      originalTitle: seriesOriginalTitle,
      season: seasonNumber,
      episode: episode.episodeNumber,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.embedUrl && isValidNexstreamEmbedUrl(res.embedUrl)) {
          setNexstreamEmbedUrl(res.embedUrl);
          setNexstreamStatus('ready');
          setNexstreamConfigured(true);
        } else {
          if (res.code === 'KEY_MISSING') setNexstreamConfigured(false);
          setNexstreamStatus('error');
          setNexstreamError(
            res.error ||
              'تعذّر تحميل مشغّل NexStream حالياً. تأكد من صلاحية المفتاح أو استخدم Google Drive.'
          );
        }
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        setNexstreamStatus('error');
        setNexstreamError(
          'تعذّر تحميل مشغّل NexStream حالياً. يمكنك إعادة المحاولة أو التبديل إلى Google Drive.'
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    playerEngine,
    hasNexstreamOption,
    knownTmdbMapping?.tmdbId,
    knownTmdbMapping?.mediaType,
    seriesId,
    seriesCategory,
    seriesTitle,
    seriesOriginalTitle,
    seasonNumber,
    episode.id,
    episode.episodeNumber,
    nexstreamReloadNonce,
  ]);

  // Gentle timeout fallback if the NexStream iframe fails to finish loading (e.g. expired key / blocked network)
  useEffect(() => {
    if (playerEngine !== 'nexstream' || nexstreamStatus !== 'ready' || nexstreamIframeLoaded) {
      return;
    }
    const timer = window.setTimeout(() => {
      setNexstreamStatus('error');
      setNexstreamError(
        'استغرق تحميل مشغّل NexStream وقتاً طويلاً أو انتهت صلاحية المفتاح (يُجدَّد كل 30 يوماً). يمكنك إعادة المحاولة أو العودة إلى Google Drive.'
      );
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [playerEngine, nexstreamStatus, nexstreamIframeLoaded]);

  const availableServers = getAvailableDriveServers(activeSourceConfig, episode.driveLink);
  const currentServer = availableServers[activeServerIdx] || availableServers[0];

  // Determine effective stream source silently
  const configuredDrive = currentServer?.url || activeSourceConfig.driveLink || episode.driveLink || '';
  const isDrive = isGoogleDriveSource(configuredDrive);
  const driveFileId = isDrive ? extractDriveFileId(configuredDrive) : null;

  let streamUrl = episode.videoUrl?.startsWith('/public/')
    ? episode.videoUrl.replace('/public/', '/')
    : episode.videoUrl || '';

  // Same-origin Range proxy stream avoids Google Drive CORP: same-site blocking on browsers & iOS Safari
  if (isDrive && driveFileId) {
    streamUrl = `/api/drive-stream/${encodeURIComponent(driveFileId)}`;
  } else if (configuredDrive) {
    streamUrl = normalizeDriveDirectUrl(configuredDrive);
  }

  const youtubeEmbedUrl = getYouTubeEmbedUrl(configuredDrive);
  const driveEmbedUrl = driveFileId ? getDrivePreviewUrl(driveFileId) : youtubeEmbedUrl;
  const hasDriveBackup = Boolean(availableServers.length > 0 || driveEmbedUrl || streamUrl);
  const isEpisodeUnlocked = (ep: DubEpisode) =>
    !ep.isComingSoon ||
    hasSavedEpisodeDriveOrVideo(ep) ||
    hasNexstreamOption ||
    isEpisodePlayableViaNexstream(
      ep,
      { id: seriesId, tmdbId, category: seriesCategory },
      knownTmdbMapping?.tmdbId,
      seasonNumber
    );
  const hasPlayableSource = Boolean(
    streamUrl || driveEmbedUrl || hasNexstreamOption || isEpisodeUnlocked(episode)
  );

  // If link is YouTube, always play using embed engine (unless user explicitly switched to NexStream)
  useEffect(() => {
    if (youtubeEmbedUrl) {
      setPlayerEngine((prev) => (prev === 'nexstream' ? 'nexstream' : 'embed'));
    }
  }, [youtubeEmbedUrl, episode.id]);

  // Subscribe to active Watch Party room in Firestore
  useEffect(() => {
    if (!watchPartyCode) {
      setWpRoom(null);
      setWpParticipants([]);
      setWpMessages([]);
      setWpError(null);
      setWpLocalBuffering(false);
      lastAppliedWpRevisionRef.current = 0;
      lastSyncedWpEpisodeIdRef.current = '';
      pendingWpSeekTimeRef.current = null;
      wpResumeAfterSyncRef.current = false;
      wpPausedDueToWaitRef.current = false;
      wpLocalWaitingSentRef.current = false;
      return;
    }

    setWpPanelOpen(true);
    setWpLauncherOpen(false);
    setWpError(null);

    const unsubscribe = subscribeWatchPartyRoom(watchPartyCode, {
      onRoom: (room) => {
        if (!room || room.status === 'ended') {
          setWpRoom(null);
          setWpError('انتهت غرفة Watch Party من قِبل المضيف.');
          return;
        }
        setWpRoom(room);
      },
      onParticipants: (list) => setWpParticipants(list),
      onMessages: (list) => setWpMessages(list),
      onError: () => {
        setWpError('تعذّر مزامنة بيانات الغرفة حالياً. تأكد من تسجيل الدخول بحساب Google.');
      },
    });

    return () => {
      unsubscribe();
      if (seekDebounceTimerRef.current) {
        window.clearTimeout(seekDebounceTimerRef.current);
      }
      if (wpRemoteClearTimerRef.current) {
        window.clearTimeout(wpRemoteClearTimerRef.current);
      }
      if (wpBufferingTimerRef.current) {
        window.clearTimeout(wpBufferingTimerRef.current);
      }
    };
  }, [watchPartyCode]);

  const scheduleRemoteFlagClear = useCallback(() => {
    if (wpRemoteClearTimerRef.current) {
      window.clearTimeout(wpRemoteClearTimerRef.current);
    }
    wpRemoteClearTimerRef.current = window.setTimeout(() => {
      isRemoteWpUpdateRef.current = false;
    }, 350);
  }, []);

  const applyWpSeekSafe = useCallback(
    (targetTime: number) => {
      const clamped = Math.max(0, Number.isFinite(targetTime) ? targetTime : 0);
      const vid = videoRef.current;
      if (!vid || vid.readyState < 1) {
        pendingWpSeekTimeRef.current = clamped;
        return;
      }
      pendingWpSeekTimeRef.current = null;
      if (Math.abs((vid.currentTime || 0) - clamped) > 1.2) {
        try {
          isRemoteWpUpdateRef.current = true;
          vid.currentTime = clamped;
          setCurrentTime(clamped);
          scheduleRemoteFlagClear();
        } catch {
          pendingWpSeekTimeRef.current = clamped;
        }
      }
    },
    [scheduleRemoteFlagClear]
  );

  // Track local online/offline connectivity for Watch Party
  useEffect(() => {
    if (!watchPartyCode) return;
    const handleOffline = () => {
      setWpLocalOffline(true);
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        wpResumeAfterSyncRef.current = true;
        isRemoteWpUpdateRef.current = true;
        vid.pause();
        setIsPlaying(false);
        scheduleRemoteFlagClear();
      }
      wpLocalWaitingSentRef.current = true;
    };
    const handleOnline = () => {
      setWpLocalOffline(false);
      const t = videoRef.current?.currentTime || currentTime || 0;
      void updateWatchPartyParticipantHeartbeat(watchPartyCode, t);
      if (wpLocalWaitingSentRef.current) {
        wpLocalWaitingSentRef.current = false;
        void sendWatchPartySyncSignal(watchPartyCode, 'ready', 'syncing', t);
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [watchPartyCode, currentTime, scheduleRemoteFlagClear]);

  // Periodic participant heartbeat for disconnect / Wi-Fi drop detection
  useEffect(() => {
    if (!watchPartyCode || !wpRoom) return;
    const sendBeat = () => {
      setWpHeartbeatTick((t) => t + 1);
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const t = videoRef.current?.currentTime || 0;
      void updateWatchPartyParticipantHeartbeat(watchPartyCode, t);
    };
    sendBeat();
    const timer = window.setInterval(sendBeat, 4500);
    return () => window.clearInterval(timer);
  }, [watchPartyCode, wpRoom?.roomCode]);

  // Derive waiting / disconnected / buffering participants from signals + heartbeat freshness
  const wpWaitingParticipantNames = useMemo(() => {
    if (!wpRoom) return [] as string[];
    const waiting = new Set<string>();
    const latestSignals = new Map<string, ReturnType<typeof parseWatchPartySyncSignal>>();
    for (const msg of wpMessages) {
      const parsed = parseWatchPartySyncSignal(msg);
      if (parsed) {
        latestSignals.set(parsed.userId, parsed);
      }
    }

    const nowMs = Date.now();
    for (const p of wpParticipants) {
      const isSelf = Boolean(currentUserId && p.userId === currentUserId);
      if (isSelf) {
        if (wpLocalOffline || wpLocalBuffering) {
          waiting.add(p.displayName || 'أنت');
        }
        continue;
      }
      const lastSeenMs =
        p.lastSeenAt && typeof p.lastSeenAt.toMillis === 'function'
          ? p.lastSeenAt.toMillis()
          : 0;
      const isStale = lastSeenMs > 0 && nowMs - lastSeenMs > WATCH_PARTY_STALE_MS;
      const sig = latestSignals.get(p.userId);
      if (isStale || sig?.state === 'waiting') {
        waiting.add(p.displayName || 'مشاهد');
      }
    }

    if (wpLocalOffline && waiting.size === 0) {
      waiting.add('أنت');
    }
    return Array.from(waiting);
  }, [
    wpRoom,
    wpMessages,
    wpParticipants,
    currentUserId,
    wpLocalOffline,
    wpLocalBuffering,
    wpHeartbeatTick,
  ]);

  const wpIsWaitingForSync = Boolean(
    wpRoom && (wpLocalOffline || wpWaitingParticipantNames.length > 0)
  );

  const pushHostPlaybackUpdate = useCallback(
    (payload: {
      isPlaying?: boolean;
      currentTime?: number;
      serverEngine?: 'native' | 'embed' | 'nexstream';
    }) => {
      if (!watchPartyCode || !wpRoom || !isWpHost || isRemoteWpUpdateRef.current) return;
      void updateWatchPartyPlayback(watchPartyCode, payload).catch(() => {});
    },
    [watchPartyCode, wpRoom, isWpHost]
  );

  // Shared auto-pause when any participant buffers/disconnects, and synchronized resume once ready
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || playerEngine !== 'native') return;
    const vid = videoRef.current;

    if (wpIsWaitingForSync) {
      const wasPlaying = Boolean(wpRoom.isPlaying || (vid && !vid.paused));
      if (wasPlaying) {
        wpResumeAfterSyncRef.current = true;
      }
      if (vid && !vid.paused) {
        isRemoteWpUpdateRef.current = true;
        vid.pause();
        setIsPlaying(false);
        scheduleRemoteFlagClear();
      }
      if (isWpHost && wpRoom.isPlaying && !wpPausedDueToWaitRef.current) {
        wpPausedDueToWaitRef.current = true;
        const authoritativeTime = vid?.currentTime || wpRoom.currentTime || 0;
        void updateWatchPartyPlayback(watchPartyCode, {
          isPlaying: false,
          currentTime: authoritativeTime,
        }).catch(() => {});
      }
      return;
    }

    // Everyone is connected and ready again: host resumes both together at the exact synced time
    if (isWpHost && wpPausedDueToWaitRef.current) {
      wpPausedDueToWaitRef.current = false;
      if (wpResumeAfterSyncRef.current) {
        wpResumeAfterSyncRef.current = false;
        const syncTarget = wpRoom.currentTime || vid?.currentTime || 0;
        applyWpSeekSafe(syncTarget);
        if (vid && vid.paused) {
          isRemoteWpUpdateRef.current = true;
          vid
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false))
            .finally(() => scheduleRemoteFlagClear());
        }
        void updateWatchPartyPlayback(watchPartyCode, {
          isPlaying: true,
          currentTime: syncTarget,
        }).catch(() => {});
      }
    }
  }, [
    watchPartyCode,
    wpRoom,
    isWpHost,
    playerEngine,
    wpIsWaitingForSync,
    applyWpSeekSafe,
    scheduleRemoteFlagClear,
  ]);

  const handleVideoWaitingOrStalled = useCallback(() => {
    if (!watchPartyCode || playerEngine !== 'native') return;
    if (wpBufferingTimerRef.current) {
      window.clearTimeout(wpBufferingTimerRef.current);
    }
    wpBufferingTimerRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!vid || vid.readyState >= 3 || vid.ended) return;
      setWpLocalBuffering(true);
      if (!vid.paused) {
        wpResumeAfterSyncRef.current = true;
        isRemoteWpUpdateRef.current = true;
        vid.pause();
        setIsPlaying(false);
        scheduleRemoteFlagClear();
      }
      if (!wpLocalWaitingSentRef.current && (!navigator || navigator.onLine)) {
        wpLocalWaitingSentRef.current = true;
        void sendWatchPartySyncSignal(
          watchPartyCode,
          'waiting',
          'buffering',
          vid.currentTime || 0
        );
      }
    }, 650);
  }, [watchPartyCode, playerEngine, scheduleRemoteFlagClear]);

  const handleVideoReadyForSync = useCallback(() => {
    if (wpBufferingTimerRef.current) {
      window.clearTimeout(wpBufferingTimerRef.current);
      wpBufferingTimerRef.current = null;
    }
    if (pendingWpSeekTimeRef.current !== null) {
      applyWpSeekSafe(pendingWpSeekTimeRef.current);
    }
    if (wpLocalBuffering) {
      setWpLocalBuffering(false);
    }
    if (watchPartyCode && wpLocalWaitingSentRef.current && navigator.onLine) {
      wpLocalWaitingSentRef.current = false;
      const t = videoRef.current?.currentTime || 0;
      void updateWatchPartyParticipantHeartbeat(watchPartyCode, t);
      void sendWatchPartySyncSignal(watchPartyCode, 'ready', 'syncing', t);
    }
  }, [watchPartyCode, wpLocalBuffering, applyWpSeekSafe]);

  // Host -> Room: sync season & episode switches to all participants
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || !isWpHost) return;
    const currentKey = `${seasonNumber}::${episode.id}`;
    const roomKey = `${wpRoom.seasonNumber}::${wpRoom.episodeId}`;
    if (roomKey === currentKey && wpRoom.seriesId === (seriesId || wpRoom.seriesId)) {
      lastSyncedWpEpisodeIdRef.current = currentKey;
      return;
    }
    if (lastSyncedWpEpisodeIdRef.current === currentKey) return;
    lastSyncedWpEpisodeIdRef.current = currentKey;

    void updateWatchPartyEpisode(watchPartyCode, {
      seriesId: seriesId || wpRoom.seriesId,
      seriesTitle,
      seriesCategory,
      tmdbId: knownTmdbMapping?.tmdbId ?? tmdbId ?? 0,
      seasonNumber,
      episodeId: episode.id,
      episodeNumber: episode.episodeNumber,
      episodeTitle: episode.title,
      serverEngine: playerEngine,
    })
      .then(() =>
        sendWatchPartyMessage(
          watchPartyCode,
          `انتقل المضيف إلى الموسم ${seasonNumber} · الحلقة ${episode.episodeNumber}: ${episode.title}`,
          'system'
        )
      )
      .catch(() => {});
  }, [
    watchPartyCode,
    wpRoom,
    isWpHost,
    seriesId,
    seriesTitle,
    seriesCategory,
    knownTmdbMapping?.tmdbId,
    tmdbId,
    seasonNumber,
    episode.id,
    episode.episodeNumber,
    episode.title,
    playerEngine,
  ]);

  // Host -> Room: sync server engine switches (NexStream <-> Drive)
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || !isWpHost) return;
    if (wpRoom.serverEngine === playerEngine) return;
    pushHostPlaybackUpdate({ serverEngine: playerEngine });
  }, [watchPartyCode, wpRoom, isWpHost, playerEngine, pushHostPlaybackUpdate]);

  // Room -> Guest: enforce single authoritative room state (season, episode, timestamp, play/pause)
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || isWpHost) return;

    // 1. Season or episode switch from host
    const roomKey = `${wpRoom.seasonNumber}::${wpRoom.episodeId}`;
    const localKey = `${seasonNumber}::${episode.id}`;
    if (roomKey !== localKey && roomKey !== lastSyncedWpEpisodeIdRef.current) {
      lastSyncedWpEpisodeIdRef.current = roomKey;
      onSyncWatchPartyEpisode?.(wpRoom);
      return;
    }

    // 2. Server switch from host
    if (wpRoom.serverEngine !== playerEngine) {
      if (wpRoom.serverEngine === 'nexstream' && hasNexstreamOption) {
        setPlayerEngine('nexstream');
      } else if (wpRoom.serverEngine === 'native' && hasDriveBackup && !youtubeEmbedUrl) {
        setNativeFailed(false);
        setPlayerEngine('native');
      } else if (wpRoom.serverEngine === 'embed' && driveEmbedUrl) {
        setPlayerEngine('embed');
      }
    }

    // 3. Authoritative play/pause/seek sync on native <video> (Google Drive direct)
    if (playerEngine === 'native' && wpRoom.playbackRevision !== lastAppliedWpRevisionRef.current) {
      lastAppliedWpRevisionRef.current = wpRoom.playbackRevision;
      const vid = videoRef.current;
      const syncedTs = getWatchPartySyncedTimestamp(wpRoom);
      const elapsedSec =
        wpRoom.isPlaying && !wpIsWaitingForSync
          ? Math.min(30, Math.max(0, (Date.now() - syncedTs) / 1000))
          : 0;
      const targetTime = Math.max(0, (wpRoom.currentTime || 0) + elapsedSec);

      applyWpSeekSafe(targetTime);

      if (vid) {
        isRemoteWpUpdateRef.current = true;
        if (wpRoom.isPlaying && !wpIsWaitingForSync) {
          if (vid.paused) {
            vid
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          }
        } else if (!vid.paused) {
          vid.pause();
          setIsPlaying(false);
        }
        scheduleRemoteFlagClear();
      }
    }
  }, [
    watchPartyCode,
    wpRoom,
    isWpHost,
    seasonNumber,
    episode.id,
    playerEngine,
    wpIsWaitingForSync,
    hasNexstreamOption,
    hasDriveBackup,
    youtubeEmbedUrl,
    driveEmbedUrl,
    onSyncWatchPartyEpisode,
    applyWpSeekSafe,
    scheduleRemoteFlagClear,
  ]);

  const handleCreateWatchParty = async () => {
    if (wpCreating) return;
    setWpCreating(true);
    setWpError(null);
    try {
      const created = await createWatchPartyRoom({
        seriesId: seriesId || `series-${episode.id}`,
        seriesTitle,
        seriesCategory,
        tmdbId: knownTmdbMapping?.tmdbId ?? tmdbId ?? 0,
        seasonNumber,
        episodeId: episode.id,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
        serverEngine: playerEngine,
        currentTime: videoRef.current?.currentTime || currentTime || 0,
        isPlaying: playerEngine === 'native' ? isPlaying : false,
      });
      lastSyncedWpEpisodeIdRef.current = `${seasonNumber}::${episode.id}`;
      lastAppliedWpRevisionRef.current = created.playbackRevision;
      setWpRoom(created);
      setWpPanelOpen(true);
      setWpLauncherOpen(false);
      onWatchPartyCodeChange?.(created.roomCode);
    } catch (err) {
      let msg = 'تعذّر إنشاء غرفة Watch Party. تأكد من تسجيل الدخول بحساب Google.';
      if (err instanceof Error && err.message.includes('popup-closed-by-user')) {
        msg = 'تم إلغاء تسجيل الدخول بحساب Google.';
      }
      setWpError(msg);
    } finally {
      setWpCreating(false);
    }
  };

  const handleLeaveWatchParty = async () => {
    const code = watchPartyCode;
    if (code) {
      await leaveWatchPartyRoom(code);
    }
    setWpRoom(null);
    setWpParticipants([]);
    setWpMessages([]);
    setWpError(null);
    onWatchPartyCodeChange?.(null);
  };

  const handleEndWatchParty = async () => {
    const code = watchPartyCode;
    if (!code) return;
    await endWatchPartyRoom(code).catch(() => {});
    setWpRoom(null);
    setWpParticipants([]);
    setWpMessages([]);
    onWatchPartyCodeChange?.(null);
  };

  const handleBroadcastManualTime = async (seconds: number, label: string) => {
    if (!watchPartyCode || !wpRoom) return;
    await updateWatchPartyPlayback(watchPartyCode, {
      currentTime: seconds,
      manualTimestampText: label,
    });
    await sendWatchPartyMessage(
      watchPartyCode,
      `مزامنة الوقت يدوياً عند ${label}`,
      'system'
    ).catch(() => {});
  };

  const handleOpenSameEpisode = () => {
    if (!wpRoom) return;
    lastSyncedWpEpisodeIdRef.current = `${wpRoom.seasonNumber}::${wpRoom.episodeId}`;
    if (wpRoom.episodeId === episode.id) {
      if (playerEngine === 'nexstream') {
        setNexstreamReloadNonce((n) => n + 1);
      } else if (playerEngine === 'native' && videoRef.current) {
        isRemoteWpUpdateRef.current = true;
        videoRef.current.currentTime = wpRoom.currentTime || 0;
        setCurrentTime(wpRoom.currentTime || 0);
        scheduleRemoteFlagClear();
      }
    } else {
      onSyncWatchPartyEpisode?.(wpRoom);
    }
  };

  // Lock background page scroll while player modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Episode indices for Prev/Next
  const currentIndex = allEpisodes.findIndex((e) => e.id === episode.id);
  const prevEpisode = currentIndex > 0 ? allEpisodes[currentIndex - 1] : null;
  const nextEpisode = currentIndex < allEpisodes.length - 1 ? allEpisodes[currentIndex + 1] : null;

  // Subtitle cue synchronizer
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleCueChange = () => {
      const tracks = video.textTracks;
      let activeText = '';

      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        if (track.mode === 'showing' && track.activeCues && track.activeCues.length > 0) {
          for (let j = 0; j < track.activeCues.length; j++) {
            const cue = track.activeCues[j] as VTTCue;
            if (cue && cue.text) {
              activeText += (activeText ? '\n' : '') + cue.text;
            }
          }
        }
      }
      setCurrentSubtitleText(activeText);
    };

    const textTracks = video.textTracks;
    for (let i = 0; i < textTracks.length; i++) {
      textTracks[i].oncuechange = handleCueChange;
    }

    return () => {
      for (let i = 0; i < textTracks.length; i++) {
        textTracks[i].oncuechange = null;
      }
    };
  }, [availableSubtitles, selectedSubtitleLang]);

  // Handle subtitle selection in video tracks
  const applySubtitleSelection = useCallback((lang: string) => {
    setSelectedSubtitleLang(lang);
    setShowSubtitleMenu(false);
    setCurrentSubtitleText('');

    const video = videoRef.current;
    if (!video) return;

    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (lang === 'off') {
        track.mode = 'disabled';
      } else if (track.language === lang) {
        track.mode = 'showing';
      } else {
        track.mode = 'disabled';
      }
    }
  }, []);

  // Initialize playback on episode or source switch
  useEffect(() => {
    setCurrentTime(0);
    setCurrentSubtitleText('');

    if (hasPlayableSource && videoRef.current && playerEngine === 'native') {
      videoRef.current.currentTime = 0;
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    } else {
      setIsPlaying(false);
    }
  }, [episode.id, streamUrl, hasPlayableSource, playerEngine]);

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration || 0);
      applySubtitleSelection(selectedSubtitleLang);
      if (pendingWpSeekTimeRef.current !== null) {
        applyWpSeekSafe(pendingWpSeekTimeRef.current);
      }
    }
  };

  const togglePlay = () => {
    if (!videoRef.current || !hasPlayableSource) return;
    if (videoRef.current.paused) {
      if (wpIsWaitingForSync) {
        wpResumeAfterSyncRef.current = true;
        return;
      }
      videoRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
          setPlayFeedback('play');
          setTimeout(() => setPlayFeedback(null), 500);
          if (isWpHost && playerEngine === 'native') {
            wpPausedDueToWaitRef.current = false;
            wpResumeAfterSyncRef.current = false;
            pushHostPlaybackUpdate({
              isPlaying: true,
              currentTime: videoRef.current?.currentTime || 0,
            });
          }
        })
        .catch(() => setIsPlaying(false));
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
      setPlayFeedback('pause');
      setTimeout(() => setPlayFeedback(null), 500);
      if (isWpHost && playerEngine === 'native') {
        wpPausedDueToWaitRef.current = false;
        wpResumeAfterSyncRef.current = false;
        pushHostPlaybackUpdate({
          isPlaying: false,
          currentTime: videoRef.current?.currentTime || 0,
        });
      }
    }
  };

  const skipSeconds = (seconds: number) => {
    if (!videoRef.current) return;
    const target = Math.max(0, Math.min(duration, videoRef.current.currentTime + seconds));
    videoRef.current.currentTime = target;
    setCurrentTime(target);
    if (isWpHost && playerEngine === 'native') {
      pushHostPlaybackUpdate({
        isPlaying: !videoRef.current.paused,
        currentTime: target,
      });
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const nowTime = videoRef.current.currentTime;
      const nowDur = videoRef.current.duration || 0;
      setCurrentTime(nowTime);
      setDuration(nowDur);
      const ts = Date.now();
      if (seriesId && episode.id && ts - lastHistorySaveRef.current >= 5000) {
        lastHistorySaveRef.current = ts;
        saveWatchHistoryItem({
          seriesId,
          seriesTitle,
          seriesCategory,
          seasonNumber,
          episodeId: episode.id,
          episodeNumber: episode.episodeNumber,
          episodeTitle: episode.title,
          thumbnail: episode.thumbnail || '',
          currentTime: nowTime,
          duration: nowDur,
        });
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
    if (isWpHost && playerEngine === 'native') {
      if (seekDebounceTimerRef.current) {
        window.clearTimeout(seekDebounceTimerRef.current);
      }
      seekDebounceTimerRef.current = window.setTimeout(() => {
        pushHostPlaybackUpdate({
          isPlaying: videoRef.current ? !videoRef.current.paused : isPlaying,
          currentTime: time,
        });
      }, 600);
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const changePlaybackSpeed = (speed: number) => {
    setPlaybackSpeed(speed);
    setShowSpeedMenu(false);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const exitAllFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      void doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
      try {
        void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      } catch {
        // Ignore
      }
    }
    setIsNativeFullscreen(false);
    setIsPseudoFullscreen(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitAllFullscreen();
      return;
    }

    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;

    if (!el) {
      setIsPseudoFullscreen(true);
      return;
    }

    if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen()
        .then(() => {
          setIsNativeFullscreen(true);
        })
        .catch(() => {
          setIsPseudoFullscreen(true);
        });
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      try {
        Promise.resolve(el.webkitRequestFullscreen())
          .then(() => {
            setIsNativeFullscreen(true);
          })
          .catch(() => {
            setIsPseudoFullscreen(true);
          });
      } catch {
        setIsPseudoFullscreen(true);
      }
    } else {
      // iOS iPhone Safari & WebViews without element fullscreen API: full-viewport CSS cinema mode
      setIsPseudoFullscreen(true);
    }
  }, [isFullscreen, exitAllFullscreen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      setIsNativeFullscreen(active);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportWidth(el.clientWidth || 0);
      setViewportHeight(el.clientHeight || 0);
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isPseudoFullscreen, isTheaterMode, playerEngine]);

  const formatTime = (secs: number) => {
    if (isNaN(secs)) return '00:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    return () => {
      if (castNoticeTimerRef.current) {
        window.clearTimeout(castNoticeTimerRef.current);
      }
    };
  }, []);

  const showCastMessage = useCallback((message: string, copyUrl: string) => {
    if (castNoticeTimerRef.current) {
      window.clearTimeout(castNoticeTimerRef.current);
    }
    setCastNotice({ message, copyUrl, copied: false });
    castNoticeTimerRef.current = window.setTimeout(() => {
      setCastNotice(null);
    }, 9000);
  }, []);

  const handleCastToTv = useCallback(async () => {
    const fallbackPageUrl = typeof window !== 'undefined' ? window.location.href : '';
    const activeTargetUrl = (() => {
      if (playerEngine === 'nexstream' && nexstreamEmbedUrl) return nexstreamEmbedUrl;
      if (playerEngine === 'embed' && driveEmbedUrl) return driveEmbedUrl;
      if (streamUrl && typeof window !== 'undefined') {
        try {
          return new URL(streamUrl, window.location.origin).toString();
        } catch {
          return fallbackPageUrl;
        }
      }
      return fallbackPageUrl;
    })();

    // 1. Try Remote Playback API first when native <video> stream is active
    const videoEl = videoRef.current as
      | (HTMLVideoElement & { remote?: { prompt?: () => Promise<void> } })
      | null;

    if (playerEngine === 'native' && videoEl?.remote && typeof videoEl.remote.prompt === 'function') {
      try {
        await videoEl.remote.prompt();
        showCastMessage('تم فتح قائمة البث على أجهزة التلفاز القريبة.', activeTargetUrl);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to Presentation API / guidance
      }
    }

    // 2. Fallback to Presentation API if available
    const PresentationReq =
      typeof window !== 'undefined'
        ? (window as unknown as {
            PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
          }).PresentationRequest
        : undefined;

    if (typeof PresentationReq === 'function' && activeTargetUrl) {
      try {
        const req = new PresentationReq([activeTargetUrl]);
        await req.start();
        showCastMessage('تم بدء البث إلى التلفاز بنجاح.', activeTargetUrl);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }

    // 3. Clear Arabic fallback guidance + one-tap copy URL for TV browser
    showCastMessage(
      'البث المباشر غير مدعوم لهذا المصدر، جرّب مشاركة الشاشة أو افتح الرابط في متصفح التلفاز',
      activeTargetUrl || fallbackPageUrl
    );
  }, [playerEngine, nexstreamEmbedUrl, driveEmbedUrl, streamUrl, showCastMessage]);

  // Keyboard controls (Space, Arrow keys, F, M, C, Esc)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        skipSeconds(10);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        skipSeconds(-10);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        applySubtitleSelection(selectedSubtitleLang === 'off' ? 'ar' : 'off');
      } else if (e.key === 'Escape') {
        if (isFullscreen) {
          exitAllFullscreen();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, toggleFullscreen, exitAllFullscreen, isFullscreen, selectedSubtitleLang, onClose]);

  // Touch and mouse movement auto-hide controls
  const handleActivity = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) {
        setShowControls(false);
        setShowSubtitleMenu(false);
        setShowSpeedMenu(false);
      }
    }, 3500);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center backdrop-blur-2xl overflow-hidden ${
        isAppleTvMode ? 'bg-black/40' : 'bg-[#102456]/75'
      } ${isPseudoFullscreen ? 'p-0' : 'p-0 sm:p-4'}`}
      dir="rtl"
    >
      {/* Independent Watch / Player Background Layer (falls back automatically to Unified Main Site Wallpaper) */}
      {!isPseudoFullscreen && (
        activeWatchBgImageUrl ? (
          <>
            <img
              src={activeWatchBgImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setWatchBgBrokenUrl(activeWatchBgImageUrl)}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
            />
            <div
              className="absolute inset-0 pointer-events-none transition-colors duration-200"
              style={{ backgroundColor: `rgba(5, 5, 8, ${effectiveWatchDimAlpha})` }}
            />
          </>
        ) : watchBg.visuals.gradient ? (
          <>
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: watchBg.visuals.gradient }}
            />
            <div
              className="absolute inset-0 pointer-events-none transition-colors duration-200"
              style={{ backgroundColor: `rgba(5, 5, 8, ${effectiveWatchDimAlpha * 0.45})` }}
            />
          </>
        ) : (
          <div
            className={`absolute inset-0 pointer-events-none ${
              isAppleTvMode
                ? 'bg-radial from-white/[0.08] via-transparent to-black/45'
                : 'bg-radial from-sky-600/20 via-transparent to-[#0a1838]'
            }`}
          />
        )
      )}

      {/* Main Cinema Container */}
      <div
        className={
          isPseudoFullscreen
            ? 'relative w-full h-[100dvh] bg-black flex flex-col overflow-hidden'
            : `relative w-full h-[100dvh] sm:h-auto glass-modal-panel rounded-none sm:rounded-[32px] overflow-hidden shadow-2xl flex flex-col my-auto ${
                isAppleTvMode ? 'adaptive-edge-rim' : ''
              } ${
                isTheaterMode
                  ? 'max-w-[98vw] max-h-[100dvh] sm:max-h-[98dvh]'
                  : 'max-w-6xl max-h-[100dvh] sm:max-h-[94dvh]'
              }`
        }
      >
        {/* Cinema Top Bar */}
        <div
          className={`${
            isPseudoFullscreen ? 'hidden' : 'flex'
          } items-center justify-between px-3 sm:px-6 py-3 glass-window border-b border-white/20 shrink-0 z-20 gap-2`}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-black text-white truncate">
                {seriesTitle}{' '}
                <span className={isAppleTvMode ? 'text-white/50 mx-1' : 'text-sky-200 mx-1'}>·</span>{' '}
                {episode.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Watch Party Button */}
            <button
              type="button"
              onClick={() => {
                if (wpRoom) {
                  setWpPanelOpen((prev) => !prev);
                } else {
                  setWpLauncherOpen((prev) => !prev);
                  setWpError(null);
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer ${
                wpRoom
                  ? 'bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-200 border-emerald-400/50'
                  : wpLauncherOpen
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-violet-600/20 hover:bg-violet-600/35 text-violet-200 border-violet-400/40'
              }`}
              title="Watch Party — المشاهدة الجماعية بكود"
            >
              <Users className="w-3.5 h-3.5" />
              {wpRoom ? (
                <span className="font-mono">{wpRoom.roomCode} ({wpParticipants.length})</span>
              ) : (
                <span className="hidden sm:inline">Watch Party</span>
              )}
            </button>

            {/* Always-Visible Enlarge / Fullscreen Button (works on iPhone, Android, Desktop, and Drive Embeds) */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 border-rose-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="تكبير الشاشة لملء الهاتف"
            >
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'تصغير' : 'تكبير الشاشة'}</span>
            </button>

            {/* Cast to TV Button */}
            <button
              type="button"
              onClick={() => void handleCastToTv()}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isAppleTvMode
                  ? 'bg-white/8 hover:bg-white/16 text-white border-white/20 backdrop-blur-md'
                  : 'bg-sky-600/25 hover:bg-sky-600/40 text-sky-100 border-sky-400/45'
              }`}
              title="بث إلى التلفاز"
            >
              <Cast className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">بث إلى التلفاز</span>
            </button>

            {/* Independent Watch Background Switcher Button (Admin-Only) */}
            {isOwnerAdmin && (
              <button
                type="button"
                onClick={() => {
                  setWatchBgNotice(null);
                  setShowWatchBgPanel((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showWatchBgPanel
                    ? 'bg-white text-neutral-950 border-white shadow'
                    : isAppleTvMode
                    ? 'bg-white/8 hover:bg-white/16 text-white border-white/20 backdrop-blur-md'
                    : 'bg-sky-600/25 hover:bg-sky-600/40 text-sky-100 border-sky-400/45'
                }`}
                title="تغيير خلفية مكان المشاهدة (للمشرفين)"
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">خلفية المشاهدة</span>
              </button>
            )}

            {/* Quick Cinema / Theater Mode toggle (Desktop) */}
            <button
              type="button"
              onClick={() => setIsTheaterMode(!isTheaterMode)}
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isTheaterMode
                  ? 'bg-rose-600/20 text-rose-300 border-rose-500/40'
                  : isAppleTvMode
                  ? 'bg-white/[0.06] hover:bg-white/[0.14] text-white/85 hover:text-white border-white/15 backdrop-blur-md'
                  : 'bg-neutral-900 text-neutral-400 hover:text-white border-neutral-800'
              }`}
              title="الوضع السينمائي الموسع"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>{isTheaterMode ? 'شاشة قياسية' : 'المسرح السينمائي'}</span>
            </button>

            {/* Discreet Admin Gateway (Only visible for verified owner) */}
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-neutral-900/60 hover:bg-neutral-800 text-neutral-500 hover:text-amber-400 transition-colors border border-neutral-800 text-xs font-mono flex items-center gap-1 cursor-pointer"
                title="لوحة تحكم المشرف (خاصة)"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">المشرف</span>
              </button>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center border border-neutral-800 transition-colors cursor-pointer"
              title="إغلاق (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Cinema Body (keeps video screen at full size regardless of episode count) */}
        <div
          className={`flex-1 min-h-0 flex flex-col ${
            isPseudoFullscreen ? 'overflow-hidden h-full' : 'overflow-y-auto overscroll-contain'
          }`}
        >
          {/* Independent Watch/Player Background Picker Panel (Admin-Only + Global Sync) */}
          {!isPseudoFullscreen && isOwnerAdmin && showWatchBgPanel && (
            <div className="px-3 sm:px-6 py-3.5 glass-azure-panel border-b border-white/20 space-y-3 shrink-0">
              <input
                ref={watchFileInputRef}
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setWatchBgSaving(true);
                  setWatchBgNotice(null);
                  try {
                    const original = await readWatchBackgroundFile(file);
                    if (original.ok === false) {
                      setWatchBgNotice({ type: 'error', text: original.error });
                    } else if (watchTargetScope === 'work' && seriesId) {
                      const res = await watchBg.saveWorkWatch(seriesId, {
                        mode: 'upload',
                        dataUrl: original.dataUrl,
                      });
                      if (res.ok) {
                        setWatchBgBrokenUrl(null);
                        setWatchBgUrlInput('');
                        setWatchBgNotice({
                          type: 'success',
                          text: `تم رفع خلفية مشاهدة «${seriesTitle}» وتعميمها للجميع فوراً.`,
                        });
                      } else {
                        setWatchBgNotice({
                          type: 'error',
                          text: res.error || 'تعذّر حفظ الخلفية.',
                        });
                      }
                    } else {
                      const res = await watchBg.saveDefaultWatch({
                        mode: 'upload',
                        dataUrl: original.dataUrl,
                      });
                      if (res.ok) {
                        setWatchBgBrokenUrl(null);
                        setWatchBgUrlInput('');
                        setWatchBgNotice({
                          type: 'success',
                          text: 'تم تطبيق خلفية المشاهدة الافتراضية وتعميمها للجميع فوراً.',
                        });
                      } else {
                        setWatchBgNotice({
                          type: 'error',
                          text: res.error || 'تعذّر حفظ الخلفية.',
                        });
                      }
                    }
                  } finally {
                    setWatchBgSaving(false);
                    if (watchFileInputRef.current) watchFileInputRef.current.value = '';
                  }
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-black text-white">
                  <ImageIcon className="w-4 h-4 text-white/85" />
                  <span>خلفية مكان المشاهدة (تظهر لجميع المستخدمين)</span>
                  {watchBg.visuals.activeScope === 'work' && (
                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                      مخصصة لهذا العمل
                    </span>
                  )}
                  {watchBg.visuals.activeScope === 'unified-fallback' && (
                    <span className="px-2 py-0.5 rounded-full bg-white/12 text-[10px] font-bold text-white/80">
                      تعتمد على الموحّدة
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={watchBgSaving}
                    onClick={() => watchFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-white text-neutral-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {watchBgSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>رفع صورة</span>
                  </button>
                  <button
                    type="button"
                    disabled={watchBgSaving}
                    onClick={async () => {
                      setWatchBgSaving(true);
                      setWatchBgNotice(null);
                      try {
                        if (watchTargetScope === 'work' && seriesId) {
                          const res = await watchBg.saveWorkWatch(seriesId, { mode: 'clear' });
                          if (res.ok) {
                            setWatchBgBrokenUrl(null);
                            setWatchBgUrlInput('');
                            setWatchBgNotice({
                              type: 'success',
                              text: `تم مسح خلفية «${seriesTitle}»؛ يرجع الآن للخلفية الافتراضية / الموحّدة.`,
                            });
                          } else {
                            setWatchBgNotice({
                              type: 'error',
                              text: res.error || 'تعذّر مسح خلفية العمل.',
                            });
                          }
                        } else {
                          const res = await watchBg.saveDefaultWatch({ mode: 'reset' });
                          if (res.ok) {
                            setWatchBgBrokenUrl(null);
                            setWatchBgUrlInput('');
                            setWatchBgNotice({
                              type: 'success',
                              text: 'تمت استعادة الافتراضي (يرجع تلقائياً للخلفية الموحّدة للموقع).',
                            });
                          } else {
                            setWatchBgNotice({
                              type: 'error',
                              text: res.error || 'تعذّرت استعادة الافتراضي.',
                            });
                          }
                        }
                      } finally {
                        setWatchBgSaving(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl glass-pill glass-pill-hover text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {watchTargetScope === 'work' && seriesId ? 'مسح خلفية العمل' : 'الافتراضي'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWatchBgPanel(false)}
                    className="p-1.5 rounded-lg text-white/70 hover:text-white cursor-pointer"
                    aria-label="إغلاق إعدادات خلفية المشاهدة"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {seriesId && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWatchBgNotice(null);
                      setWatchTargetScope('work');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      watchTargetScope === 'work'
                        ? 'bg-white text-neutral-950 border-white shadow'
                        : 'bg-white/10 text-white/85 border-white/20 hover:bg-white/20'
                    }`}
                  >
                    خلفية هذا العمل فقط ({seriesTitle})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWatchBgNotice(null);
                      setWatchTargetScope('default');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      watchTargetScope === 'default'
                        ? 'bg-white text-neutral-950 border-white shadow'
                        : 'bg-white/10 text-white/85 border-white/20 hover:bg-white/20'
                    }`}
                  >
                    خلفية المشاهدة الافتراضية للجميع
                  </button>
                </div>
              )}

              {watchBgNotice && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs font-bold ${
                    watchBgNotice.type === 'success'
                      ? 'bg-white/15 border-white/40 text-white'
                      : 'bg-rose-950/60 border-rose-300/40 text-rose-100'
                  }`}
                >
                  {watchBgNotice.text}
                </div>
              )}

              {/* Direct URL Form + Dimming Control */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmed = watchBgUrlInput.trim();
                    if (!isValidWatchBackgroundUrl(trimmed)) {
                      setWatchBgNotice({
                        type: 'error',
                        text: 'يرجى إدخال رابط صورة صحيح (https:// أو http://).',
                      });
                      return;
                    }
                    setWatchBgSaving(true);
                    setWatchBgNotice(null);
                    try {
                      if (watchTargetScope === 'work' && seriesId) {
                        const res = await watchBg.saveWorkWatch(seriesId, {
                          mode: 'url',
                          url: trimmed,
                        });
                        if (res.ok) {
                          setWatchBgBrokenUrl(null);
                          setWatchBgNotice({
                            type: 'success',
                            text: `تم حفظ خلفية «${seriesTitle}» وتعميمها على الجميع فوراً.`,
                          });
                        } else {
                          setWatchBgNotice({
                            type: 'error',
                            text: res.error || 'تعذّر حفظ الرابط.',
                          });
                        }
                      } else {
                        const res = await watchBg.saveDefaultWatch({
                          mode: 'url',
                          url: trimmed,
                        });
                        if (res.ok) {
                          setWatchBgBrokenUrl(null);
                          setWatchBgNotice({
                            type: 'success',
                            text: 'تم تطبيق رابط الخلفية الافتراضية في مكان المشاهدة للجميع.',
                          });
                        } else {
                          setWatchBgNotice({
                            type: 'error',
                            text: res.error || 'تعذّر حفظ الرابط.',
                          });
                        }
                      }
                    } finally {
                      setWatchBgSaving(false);
                    }
                  }}
                  className="lg:col-span-7 flex items-center gap-2"
                >
                  <div className="relative flex-1 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-white/60 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="url"
                      dir="ltr"
                      value={watchBgUrlInput}
                      onChange={(e) => setWatchBgUrlInput(e.target.value)}
                      placeholder={
                        watchTargetScope === 'work' && seriesId
                          ? 'https://example.com/work-watch-wallpaper.jpg'
                          : 'https://example.com/cinema-wallpaper.jpg'
                      }
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white/12 border border-white/25 focus:border-white text-xs text-white placeholder:text-white/50 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={watchBgSaving}
                    className="px-4 py-2 rounded-xl bg-white hover:bg-white/90 text-neutral-950 font-black text-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {watchBgSaving ? 'جاري...' : 'تطبيق للجميع'}
                  </button>
                </form>

                <div className="lg:col-span-5 flex items-center gap-2.5 bg-white/5 border border-white/15 rounded-xl px-3 py-1.5">
                  <span className="text-[11px] font-bold text-white/80 whitespace-nowrap shrink-0">
                    تعتيم الخلفية ({watchDimDraft}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    step={5}
                    value={watchDimDraft}
                    onChange={(e) => setWatchDimDraft(Number(e.target.value))}
                    className="flex-1 accent-white cursor-pointer h-1.5"
                    aria-label="مستوى تعتيم خلفية المشاهدة"
                  />
                </div>
              </div>

              {/* Presets + Saved/Added Library Wallpapers */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {WATCH_BACKGROUND_PRESETS.map((preset) => {
                  const isActive =
                    watchTargetScope === 'default' &&
                    ((watchBg.config.mode === 'default' && preset.id === 'apple-glass-default') ||
                      (watchBg.config.mode === 'preset' && watchBg.config.presetId === preset.id));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={watchBgSaving}
                      onClick={async () => {
                        setWatchBgBrokenUrl(null);
                        setWatchBgSaving(true);
                        setWatchBgNotice(null);
                        try {
                          if (watchTargetScope === 'work' && seriesId) {
                            if (preset.id === 'apple-glass-default') {
                              const res = await watchBg.saveWorkWatch(seriesId, { mode: 'clear' });
                              setWatchBgNotice({
                                type: res.ok ? 'success' : 'error',
                                text: res.ok
                                  ? 'تم مسح خلفية العمل والرجوع للخلفية الموحّدة.'
                                  : res.error || 'تعذّر التحديث.',
                              });
                            } else if (preset.imageUrl) {
                              const res = await watchBg.saveWorkWatch(seriesId, {
                                mode: 'url',
                                url: preset.imageUrl,
                              });
                              setWatchBgNotice({
                                type: res.ok ? 'success' : 'error',
                                text: res.ok
                                  ? `تم تطبيق الخلفية لعمل «${seriesTitle}» للجميع.`
                                  : res.error || 'تعذّر التحديث.',
                              });
                            } else {
                              setWatchTargetScope('default');
                              const res = await watchBg.saveDefaultWatch({
                                mode: 'preset',
                                presetId: preset.id,
                              });
                              setWatchBgNotice({
                                type: res.ok ? 'success' : 'error',
                                text: res.ok
                                  ? `تم تطبيق «${preset.name}» كخلفية مشاهدة افتراضية للجميع.`
                                  : res.error || 'تعذّر التحديث.',
                              });
                            }
                          } else {
                            const res = await watchBg.saveDefaultWatch(
                              preset.id === 'apple-glass-default'
                                ? { mode: 'reset' }
                                : { mode: 'preset', presetId: preset.id }
                            );
                            setWatchBgNotice({
                              type: res.ok ? 'success' : 'error',
                              text: res.ok
                                ? `تم تطبيق «${preset.name}» في المشاهدة للجميع.`
                                : res.error || 'تعذّر التحديث.',
                            });
                          }
                        } finally {
                          setWatchBgSaving(false);
                        }
                      }}
                      className={`shrink-0 rounded-xl border p-1.5 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-60 ${
                        isActive
                          ? 'bg-white text-neutral-950 border-white font-black'
                          : 'bg-white/8 hover:bg-white/16 border-white/20 text-white font-bold'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg overflow-hidden border border-white/25 shrink-0 block"
                        style={{ background: preset.gradient }}
                      >
                        {preset.imageUrl && (
                          <img src={preset.imageUrl} alt="" className="w-full h-full object-cover" />
                        )}
                      </span>
                      <span className="text-[11px] whitespace-nowrap px-1">{preset.name}</span>
                    </button>
                  );
                })}

                {watchBgLibraryOptions.map((item) => {
                  const isActive =
                    watchTargetScope === 'work' && seriesId
                      ? watchBg.config.workImageUrl === item.imageUrl
                      : (watchBg.config.mode === 'url' || watchBg.config.mode === 'upload') &&
                        watchBg.config.imageUrl === item.imageUrl;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={watchBgSaving}
                      onClick={async () => {
                        setWatchBgBrokenUrl(null);
                        setWatchBgUrlInput(item.imageUrl);
                        setWatchBgSaving(true);
                        setWatchBgNotice(null);
                        try {
                          if (watchTargetScope === 'work' && seriesId) {
                            const res = await watchBg.saveWorkWatch(seriesId, {
                              mode: 'url',
                              url: item.imageUrl,
                            });
                            setWatchBgNotice({
                              type: res.ok ? 'success' : 'error',
                              text: res.ok
                                ? `تم تطبيق «${item.label}» لعمل «${seriesTitle}» للجميع.`
                                : res.error || 'تعذّر التطبيق.',
                            });
                          } else {
                            const res = await watchBg.saveDefaultWatch({
                              mode: 'url',
                              url: item.imageUrl,
                            });
                            setWatchBgNotice({
                              type: res.ok ? 'success' : 'error',
                              text: res.ok
                                ? `تم تطبيق «${item.label}» كخلفية مشاهدة للجميع.`
                                : res.error || 'تعذّر التطبيق.',
                            });
                          }
                        } finally {
                          setWatchBgSaving(false);
                        }
                      }}
                      className={`shrink-0 rounded-xl border p-1.5 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-60 ${
                        isActive
                          ? 'bg-white text-neutral-950 border-white font-black'
                          : 'bg-white/8 hover:bg-white/16 border-white/20 text-white font-bold'
                      }`}
                    >
                      <img
                        src={item.imageUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-lg object-cover border border-white/25 shrink-0"
                      />
                      <span className="text-[11px] whitespace-nowrap px-1">
                        {item.label} ({item.sourceTag})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cast-to-TV Notice / Guidance Bar */}
          {!isPseudoFullscreen && castNotice && (
            <div
              className={`px-3 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 ${
                isAppleTvMode
                  ? 'bg-white/8 backdrop-blur-md border-white/15'
                  : 'bg-sky-950/75 border-sky-400/35'
              }`}
            >
              <div className={`flex items-center gap-2 min-w-0 ${isAppleTvMode ? 'text-white/90' : 'text-sky-100'}`}>
                <Cast className={`w-4 h-4 shrink-0 ${isAppleTvMode ? 'text-white/80' : 'text-sky-300'}`} />
                <span className="leading-relaxed">{castNotice.message}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {castNotice.copyUrl && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(castNotice.copyUrl);
                        setCastNotice((prev) => (prev ? { ...prev, copied: true } : prev));
                      } catch {
                        // Clipboard unavailable
                      }
                    }}
                    className="px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    {castNotice.copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        <span>تم النسخ!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الرابط للتلفاز</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCastNotice(null)}
                  className="p-1 rounded-lg text-white/60 hover:text-white cursor-pointer shrink-0"
                  aria-label="إغلاق إشعار البث"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Watch Party Launcher Bar (when no room is active) */}
          {!isPseudoFullscreen && !wpRoom && (wpLauncherOpen || wpError) && (
            <div className="px-3 sm:px-6 py-2.5 bg-violet-950/50 border-b border-violet-500/30 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 text-violet-100">
                <Users className="w-4 h-4 text-violet-300 shrink-0" />
                <span>
                  {wpError ||
                    'شاهد نفس الحلقة مع أصدقائك عبر كود فريد ومزامنة مباشرة ودردشة.'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateWatchParty}
                  disabled={wpCreating}
                  className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-white/10 text-white font-bold cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  {wpCreating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري الإنشاء...</span>
                    </>
                  ) : (
                    <span>إنشاء غرفة بكود</span>
                  )}
                </button>
                {onOpenJoinWatchParty && (
                  <button
                    type="button"
                    onClick={() => {
                      setWpLauncherOpen(false);
                      onOpenJoinWatchParty();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold cursor-pointer transition-colors"
                  >
                    انضمام بكود
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setWpLauncherOpen(false);
                    setWpError(null);
                  }}
                  className="p-1.5 rounded-lg text-white/60 hover:text-white cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Server Switcher Bar: NexStream Primary Default + Saved Google Drive Backup Servers */}
          {!isPseudoFullscreen && (hasNexstreamOption || availableServers.length > 1) && (
            <div className="px-3 sm:px-6 py-2 glass-azure-panel border-b border-white/20 flex items-center gap-2 overflow-x-auto text-xs shrink-0 no-scrollbar">
              <span className="text-white font-bold shrink-0 whitespace-nowrap">سيرفرات التشغيل:</span>

              {hasNexstreamOption && (
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current && !videoRef.current.paused) {
                      videoRef.current.pause();
                    }
                    setIsPlaying(false);
                    setNativeFailed(false);
                    if (playerEngine === 'nexstream' && nexstreamStatus === 'error') {
                      setNexstreamReloadNonce((n) => n + 1);
                    } else {
                      setPlayerEngine('nexstream');
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-full font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 border ${
                    playerEngine === 'nexstream'
                      ? isAppleTvMode
                        ? 'bg-white text-neutral-950 border-white shadow-sm font-black'
                        : 'bg-white text-[#1b3268] border-white shadow-sm font-black'
                      : 'glass-pill glass-pill-hover text-white'
                  }`}
                  title="السيرفر الأساسي والافتراضي (NexStream)"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>NexStream (أساسي)</span>
                  {nexstreamConfigured === false && (
                    <span className="text-[10px] text-amber-200">(تحتاج مفتاح)</span>
                  )}
                </button>
              )}

              {availableServers.map((srv, idx) => {
                const isActiveDrive = playerEngine !== 'nexstream' && activeServerIdx === idx;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => {
                      setActiveServerIdx(idx);
                      setNativeFailed(false);
                      const srvYoutube = getYouTubeEmbedUrl(srv.url);
                      setPlayerEngine(srvYoutube ? 'embed' : 'native');
                    }}
                    className={`px-3.5 py-1.5 rounded-full font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 border ${
                      isActiveDrive
                        ? isAppleTvMode
                          ? 'bg-white text-neutral-950 border-white shadow-sm font-black'
                          : 'bg-white text-[#1b3268] border-white shadow-sm font-black'
                        : 'glass-pill glass-pill-hover text-white'
                    }`}
                    title="سيرفر احتياطي (Google Drive)"
                  >
                    <span>{srv.label}</span>
                    {hasNexstreamOption && (
                      <span className="text-[10px] opacity-85">(احتياطي)</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Video Screen Viewport */}
          <div
            ref={containerRef}
            onMouseMove={handleActivity}
            onTouchStart={handleActivity}
            className={
              isPseudoFullscreen
                ? 'relative w-full flex-1 h-full bg-black flex items-center justify-center overflow-hidden select-none group'
                : `relative w-full shrink-0 bg-black flex items-center justify-center overflow-hidden select-none group ${
                    isNativeFullscreen
                      ? 'h-screen w-screen max-h-none'
                      : playerEngine === 'embed' && driveEmbedUrl && !youtubeEmbedUrl && viewportWidth > 0 && viewportWidth < 560
                      ? 'aspect-[16/10] min-h-[240px] max-h-[70dvh]'
                      : (playerEngine === 'embed' && driveEmbedUrl) || playerEngine === 'nexstream'
                      ? 'aspect-video sm:h-[460px] md:h-[520px] max-h-[75dvh]'
                      : isTheaterMode
                      ? 'aspect-video min-h-[220px] sm:min-h-[360px] max-h-[75dvh] sm:max-h-[82dvh]'
                      : 'aspect-video min-h-[220px] sm:min-h-[340px] max-h-[65dvh] sm:max-h-[75dvh]'
                  }`
            }
          >
            {/* Floating Fullscreen Top Exit Bar (Centered cleanly away from top-left audio and top-right Drive controls) */}
            {isPseudoFullscreen && (
              <div className="absolute top-2.5 left-12 right-28 z-[220] flex items-center justify-center gap-2 pointer-events-none">
                <button
                  type="button"
                  onClick={exitAllFullscreen}
                  className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/85 hover:bg-black text-white border border-white/25 text-xs font-bold shadow-xl backdrop-blur-md cursor-pointer shrink-0"
                >
                  <Minimize className="w-4 h-4 text-rose-400" />
                  <span>تصغير الشاشة</span>
                </button>

                {playerEngine === 'native' && hasPlayableSource && (
                  <button
                    type="button"
                    onClick={() => setVideoFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                    className="pointer-events-auto flex items-center gap-1.5 px-3 py-2 rounded-full bg-black/85 hover:bg-black text-white border border-white/25 text-xs font-bold shadow-xl backdrop-blur-md cursor-pointer shrink-0"
                  >
                    <Expand className="w-3.5 h-3.5 text-amber-400" />
                    <span>{videoFitMode === 'cover' ? 'مقاس أصلي' : 'ملء الشاشة'}</span>
                  </button>
                )}
              </div>
            )}

            {playerEngine === 'nexstream' ? (
              /* Optional NexStream Embed Player (https://api.codespecters.com/embed/{type}/{id}?apikey=...) */
              <div dir="ltr" className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
                {nexstreamStatus === 'ready' && nexstreamEmbedUrl && isValidNexstreamEmbedUrl(nexstreamEmbedUrl) && (
                  <iframe
                    key={nexstreamEmbedUrl}
                    src={nexstreamEmbedUrl}
                    title={`NexStream - ${seriesTitle} - ${episode.title}`}
                    className="w-full h-full border-0"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="origin"
                    loading="lazy"
                    onLoad={() => setNexstreamIframeLoaded(true)}
                    onError={() => {
                      setNexstreamStatus('error');
                      setNexstreamError(
                        'تعذّر تحميل مشغّل NexStream. قد تكون صلاحية المفتاح (30 يوماً) قد انتهت أو تم حظر الاتصال.'
                      );
                    }}
                  />
                )}

                {(nexstreamStatus === 'loading' || (nexstreamStatus === 'ready' && !nexstreamIframeLoaded)) && (
                  <div className="absolute inset-0 bg-neutral-950/90 flex flex-col items-center justify-center gap-3 text-center p-4 z-10" dir="rtl">
                    <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                    <p className="text-xs sm:text-sm font-bold text-neutral-200">
                      جاري تجهيز مشغّل NexStream...
                    </p>
                  </div>
                )}

                {nexstreamStatus === 'error' && (
                  <div className="absolute inset-0 bg-neutral-950/95 flex flex-col items-center justify-center gap-3 text-center p-6 z-20" dir="rtl">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-white">
                      تعذّر تشغيل مشغّل NexStream
                    </h3>
                    <p className="text-xs sm:text-sm text-neutral-300 max-w-md leading-relaxed">
                      {nexstreamError ||
                        'انتهت صلاحية المفتاح (يُجدَّد كل 30 يوماً) أو تعذّر تحميل المشغّل حالياً.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setNexstreamReloadNonce((n) => n + 1)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                      >
                        إعادة المحاولة
                      </button>
                      {hasDriveBackup && (
                        <button
                          type="button"
                          onClick={() => {
                            setNativeFailed(false);
                            setPlayerEngine(youtubeEmbedUrl ? 'embed' : 'native');
                          }}
                          className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-100 border border-neutral-700 text-xs font-bold cursor-pointer"
                        >
                          التبديل إلى Google Drive (احتياطي)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : playerEngine === 'embed' && driveEmbedUrl ? (
              /* Fallback Cloud Stream Engine (Scales Google Drive toolbar cleanly on narrow phones in normal & fullscreen modes) */
              <div dir="ltr" className="w-full h-full flex items-center justify-center bg-black overflow-hidden relative">
                {!youtubeEmbedUrl && viewportWidth > 0 && viewportWidth < 560 ? (
                  <div
                    style={{
                      width: 560,
                      height: Math.round((viewportHeight || 260) * (560 / viewportWidth)),
                      transform: `scale(${viewportWidth / 560})`,
                      transformOrigin: 'top left',
                    }}
                    className="absolute top-0 left-0"
                  >
                    <iframe
                      src={driveEmbedUrl}
                      title={episode.title}
                      className="w-full h-full border-0"
                      allow="autoplay; fullscreen; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <iframe
                    src={driveEmbedUrl}
                    title={episode.title}
                    className="w-full h-full border-0"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
            ) : !hasPlayableSource ? (
              /* Coming Soon cinematic banner */
              <div className="absolute inset-0 w-full h-full bg-neutral-950 flex flex-col items-center justify-center text-center p-6">
                <img
                  src={episode.thumbnail}
                  alt={episode.title}
                  className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm"
                  referrerPolicy="no-referrer"
                />
                <div className="relative z-10 flex flex-col items-center max-w-md">
                  <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4 border border-amber-500/30">
                    <Lock className="w-8 h-8" />
                  </div>
                  <h3 className="text-xl font-black text-white mb-2">{episode.title}</h3>
                  <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed mb-4">
                    الحلقة قيد التجهيز بالدبلجة العربية الرسمية وستتوفر قريباً للمشاهدة فور اكتمال معالجة البث!
                  </p>
                  {hasNexstreamOption && (
                    <button
                      type="button"
                      onClick={() => setPlayerEngine('nexstream')}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg cursor-pointer transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>تشغيل عبر NexStream</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Native Cinema <video> Player */}
                <video
                  key={streamUrl}
                  ref={videoRef}
                  src={streamUrl || undefined}
                  poster={episode.thumbnail}
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onWaiting={handleVideoWaitingOrStalled}
                  onStalled={handleVideoWaitingOrStalled}
                  onCanPlay={handleVideoReadyForSync}
                  onPlaying={handleVideoReadyForSync}
                  onEnded={() => {
                    setIsPlaying(false);
                    if (nextEpisode && isEpisodeUnlocked(nextEpisode)) {
                      onSelectEpisode(nextEpisode);
                    }
                  }}
                  onError={() => {
                    // Try Drive embed fallback for current server first, then failover to next Drive account mirror
                    if (driveEmbedUrl && playerEngine !== 'embed') {
                      setPlayerEngine('embed');
                    } else if (activeServerIdx + 1 < availableServers.length) {
                      setActiveServerIdx((prev) => prev + 1);
                      setPlayerEngine('native');
                    } else {
                      setNativeFailed(true);
                    }
                  }}
                  onClick={togglePlay}
                  className={`w-full h-full cursor-pointer transition-all ${
                    videoFitMode === 'cover' ? 'object-cover' : 'object-contain'
                  }`}
                  playsInline
                  preload="metadata"
                >
                  {/* Subtitle tracks */}
                  {availableSubtitles.map((track) => (
                    <track
                      key={track.id}
                      kind="subtitles"
                      src={track.src}
                      srcLang={track.lang}
                      label={track.label}
                      default={selectedSubtitleLang === track.lang}
                    />
                  ))}
                </video>

                {/* Watch Party Waiting / Reconnecting Overlay */}
                {wpRoom && wpIsWaitingForSync && !nativeFailed && (
                  <div className="absolute inset-0 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 z-30 pointer-events-none">
                    <div className="rounded-2xl bg-[#111c3d]/90 border border-white/25 px-5 py-3.5 text-center space-y-1.5 shadow-2xl max-w-sm">
                      <div className="text-xs sm:text-sm font-black text-white flex items-center justify-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-300 animate-ping" />
                        <span>
                          {wpLocalOffline
                            ? 'جاري إعادة الاتصال...'
                            : 'بانتظار مزامنة المشاهدين...'}
                        </span>
                      </div>
                      <p className="text-[11px] text-sky-100/90 leading-relaxed">
                        {wpLocalOffline
                          ? 'تم إيقاف العرض تلقائياً حتى يعود اتصالك بالإنترنت.'
                          : `تم إيقاف العرض للجميع مؤقتاً حتى يكتمل اتصال: ${wpWaitingParticipantNames.join('، ')}`}
                      </p>
                    </div>
                  </div>
                )}

                {/* Playback failure notice with quick Drive embed retry */}
                {nativeFailed && (
                  <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center p-4 text-center z-20 gap-3">
                    <p className="text-xs sm:text-sm font-bold text-neutral-200 max-w-md">
                      تعذر تشغيل البث المباشر في هذا المتصفح. تأكد أن رابط الفيديو في لوحة المشرف مضبوط على «أي شخص لديه الرابط».
                    </p>
                    {driveEmbedUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setNativeFailed(false);
                          setPlayerEngine('embed');
                        }}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                      >
                        تشغيل عبر مشغل السحابة البديل
                      </button>
                    )}
                  </div>
                )}

              {/* Subtitle Cinema Overlay Box */}
              {selectedSubtitleLang !== 'off' && currentSubtitleText && (
                <div
                  className={`absolute left-4 right-4 sm:left-6 sm:right-6 flex justify-center pointer-events-none z-20 transition-all ${
                    showControls || !isPlaying ? 'bottom-16 sm:bottom-24' : 'bottom-4 sm:bottom-8'
                  }`}
                >
                  <div
                    className="max-w-3xl px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl bg-black/85 text-white text-center text-xs sm:text-lg font-bold border border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.8)] backdrop-blur-md whitespace-pre-line leading-relaxed tracking-wide text-shadow"
                    dir="auto"
                  >
                    {currentSubtitleText}
                  </div>
                </div>
              )}

              {/* Center Play/Pause Ripple Feedback Icon */}
              {playFeedback && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 animate-out fade-out zoom-out duration-500">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/70 text-white flex items-center justify-center border border-white/20 shadow-2xl">
                    {playFeedback === 'play' ? (
                      <Play className="w-8 h-8 sm:w-10 sm:h-10 fill-white translate-x-1" />
                    ) : (
                      <Pause className="w-8 h-8 sm:w-10 sm:h-10 fill-white" />
                    )}
                  </div>
                </div>
              )}

              {/* Big Center Play Button if paused */}
              {!isPlaying && !playFeedback && !nativeFailed && (
                <button
                  onClick={togglePlay}
                  className="absolute inset-0 flex items-center justify-center bg-black/35 cursor-pointer z-10"
                >
                  <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-rose-600/90 text-white flex items-center justify-center shadow-2xl hover:scale-110 transition-transform">
                    <Play className="w-7 h-7 sm:w-10 sm:h-10 fill-white translate-x-0.5" />
                  </div>
                </button>
              )}

              {/* Custom Cinema Controls Bar (Auto-hiding) */}
              <div
                className={`absolute bottom-0 left-0 right-0 p-2.5 sm:p-5 bg-gradient-to-t from-black/95 via-black/80 to-transparent flex flex-col gap-1.5 sm:gap-2.5 transition-opacity duration-300 z-30 ${
                  showControls || !isPlaying
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Timeline Progress Bar */}
                <div className="flex items-center gap-2 group/bar">
                  <input
                    type="range"
                    min="0"
                    max={duration || 100}
                    value={currentTime}
                    onChange={handleSeek}
                    className="w-full h-1.5 sm:h-2 bg-neutral-700/80 rounded-lg appearance-none cursor-pointer accent-rose-500 group-hover/bar:h-2.5 transition-all"
                  />
                </div>

                {/* Main Controls Row */}
                <div className="flex items-center justify-between text-xs text-white gap-1">
                  {/* Left Controls: Play, 10s skips, Volume, Timers */}
                  <div className="flex items-center gap-1 sm:gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="p-1.5 sm:p-2 rounded-xl hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                      title={isPlaying ? 'إيقاف مؤقت (Space)' : 'تشغيل (Space)'}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
                      ) : (
                        <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
                      )}
                    </button>

                    {/* 10s Rewind / Fast-forward */}
                    <button
                      type="button"
                      onClick={() => skipSeconds(-10)}
                      className="p-1 sm:p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer shrink-0"
                      title="ترجيع 10 ثواني (سهم يسار)"
                    >
                      <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => skipSeconds(10)}
                      className="p-1 sm:p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer shrink-0"
                      title="تقديم 10 ثواني (سهم يمين)"
                    >
                      <RotateCw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    {/* Volume control */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={toggleMute}
                        className="p-1 sm:p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                        title={isMuted ? 'إلغاء الكتم (M)' : 'كتم الصوت (M)'}
                      >
                        {isMuted ? (
                          <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        className="w-14 sm:w-20 h-1 bg-neutral-600 rounded cursor-pointer accent-rose-500 hidden sm:inline-block"
                      />
                    </div>

                    {/* Timers */}
                    <div className="text-[10px] sm:text-[11px] font-mono text-neutral-300 tabular-nums truncate">
                      {formatTime(currentTime)} <span className="text-neutral-500">/</span> {formatTime(duration)}
                    </div>
                  </div>

                  {/* Right Controls: Subtitles, Speed, Zoom/Fill, Fullscreen */}
                  <div className="flex items-center gap-1 sm:gap-2.5 relative shrink-0">
                    {/* Subtitle Selector */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSubtitleMenu(!showSubtitleMenu);
                          setShowSpeedMenu(false);
                        }}
                        className={`p-1.5 sm:px-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                          selectedSubtitleLang !== 'off'
                            ? 'bg-rose-600 text-white border-rose-500 shadow-md shadow-rose-950'
                            : 'bg-black/50 hover:bg-neutral-800 text-neutral-300 border-white/10'
                        }`}
                        title="الترجمة (C)"
                      >
                        <Subtitles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="text-[11px] font-bold uppercase hidden md:inline">
                          {selectedSubtitleLang === 'off' ? 'ترجمة' : selectedSubtitleLang}
                        </span>
                      </button>

                      {showSubtitleMenu && (
                        <div className="absolute bottom-11 left-0 w-44 sm:w-48 bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl p-2 z-50 text-right animate-in fade-in">
                          <div className="text-[10px] font-bold text-neutral-400 px-2 py-1 border-b border-neutral-800 mb-1">
                            خيارات الترجمة (VTT)
                          </div>
                          <button
                            type="button"
                            onClick={() => applySubtitleSelection('off')}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                              selectedSubtitleLang === 'off'
                                ? 'bg-rose-600 text-white font-bold'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <span>إيقاف الترجمة</span>
                            {selectedSubtitleLang === 'off' && <Check className="w-3.5 h-3.5" />}
                          </button>

                          {availableSubtitles.map((track) => (
                            <button
                              type="button"
                              key={track.id}
                              onClick={() => applySubtitleSelection(track.lang)}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                                selectedSubtitleLang === track.lang
                                  ? 'bg-rose-600 text-white font-bold'
                                  : 'text-neutral-300 hover:bg-neutral-800'
                              }`}
                            >
                              <span>{track.label}</span>
                              {selectedSubtitleLang === track.lang && <Check className="w-3.5 h-3.5" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Speed Selector */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSpeedMenu(!showSpeedMenu);
                          setShowSubtitleMenu(false);
                        }}
                        className="px-1.5 py-1 sm:px-2 sm:py-1.5 rounded-xl bg-black/50 hover:bg-neutral-800 text-neutral-300 border border-white/10 text-[10px] sm:text-xs font-mono transition-colors cursor-pointer"
                        title="سرعة التشغيل"
                      >
                        {playbackSpeed}x
                      </button>

                      {showSpeedMenu && (
                        <div className="absolute bottom-11 left-0 w-24 sm:w-28 bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl p-1.5 z-50 animate-in fade-in">
                          {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                            <button
                              type="button"
                              key={spd}
                              onClick={() => changePlaybackSpeed(spd)}
                              className={`w-full text-center py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                                playbackSpeed === spd
                                  ? 'bg-rose-600 text-white font-bold'
                                  : 'text-neutral-300 hover:bg-neutral-800'
                              }`}
                            >
                              {spd}x
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Zoom / Fill Screen Fit Toggle */}
                    <button
                      type="button"
                      onClick={() => setVideoFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                      className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                        videoFitMode === 'cover'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-black/50 hover:bg-neutral-800 text-neutral-300 border-white/10'
                      }`}
                      title={videoFitMode === 'cover' ? 'إرجاع المقاس الأصلي' : 'تكبير الصورة لملء الإطار'}
                    >
                      <Expand className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    {/* Fullscreen Button */}
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="p-1.5 sm:p-2 rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
                      title={isFullscreen ? 'تصغير الشاشة (F)' : 'شاشة كاملة (F)'}
                    >
                      {isFullscreen ? (
                        <Minimize className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400" />
                      ) : (
                        <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

          {/* Active Watch Party Panel (below video viewport so video stays crisp & large) */}
          {!isPseudoFullscreen && wpRoom && wpPanelOpen && (
            <WatchPartyPanel
              room={wpRoom}
              participants={wpParticipants}
              messages={wpMessages}
              currentUserId={currentUserId}
              activeEngine={playerEngine}
              localCurrentTime={currentTime}
              currentEpisodeId={episode.id}
              waitingParticipantNames={wpWaitingParticipantNames}
              isLocalOffline={wpLocalOffline}
              onBroadcastManualTime={handleBroadcastManualTime}
              onOpenSameEpisode={handleOpenSameEpisode}
              onLeaveRoom={() => {
                void handleLeaveWatchParty();
              }}
              onEndRoom={() => {
                void handleEndWatchParty();
              }}
            />
          )}

          {/* Pure Viewer Details & Episode Selection Panel */}
          <div
            className={`${
              isPseudoFullscreen ? 'hidden' : 'block'
            } p-4 sm:p-6 glass-azure-panel border-t border-white/20 space-y-6 shrink-0`}
          >
          {/* Episode Title & Description */}
          <div className="flex flex-col lg:flex-row items-start justify-between gap-4">
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-white whitespace-nowrap shrink-0 ${
                    isAppleTvMode ? 'text-neutral-950' : 'text-[#1b3268]'
                  }`}
                >
                  الحلقة {episode.episodeNumber}
                </span>
                <span className={`text-xs font-mono whitespace-nowrap shrink-0 ${isAppleTvMode ? 'text-white/75' : 'text-sky-100'}`}>
                  {episode.duration}
                </span>
                <span className="text-xs text-white/70 whitespace-nowrap shrink-0">·</span>
                <span className={`text-xs font-bold whitespace-nowrap shrink-0 ${isAppleTvMode ? 'text-white/80' : 'text-sky-200'}`}>
                  {episode.dubStudio}
                </span>
              </div>

              <h3 className="text-lg sm:text-xl font-black text-white truncate">{episode.title}</h3>
              <p className={`text-xs sm:text-sm leading-relaxed max-w-4xl ${isAppleTvMode ? 'text-white/80' : 'text-sky-50/90'}`}>
                {episode.description}
              </p>

              {/* Voice Actors */}
              {episode.voiceActors && episode.voiceActors.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className={`text-xs font-bold ml-1 whitespace-nowrap shrink-0 ${isAppleTvMode ? 'text-white/80' : 'text-sky-100/90'}`}>الأداء الصوتي:</span>
                  {episode.voiceActors.map((actor, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-medium glass-pill text-white border border-white/25 px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0"
                    >
                      {actor}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Next/Prev Navigation Buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-end lg:self-center">
              {prevEpisode && (
                <button
                  type="button"
                  onClick={() => onSelectEpisode(prevEpisode)}
                  className="px-4 py-2 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>الحلقة السابقة</span>
                </button>
              )}

              {nextEpisode && isEpisodeUnlocked(nextEpisode) && (
                <button
                  type="button"
                  onClick={() => onSelectEpisode(nextEpisode)}
                  className={`px-5 py-2 rounded-full bg-white text-xs font-black flex items-center gap-1.5 shadow-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isAppleTvMode ? 'hover:bg-white/90 text-neutral-950' : 'hover:bg-sky-50 text-[#1b3268]'
                  }`}
                >
                  <span>الحلقة التالية</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Episode Carousel / Grid for Seamless Switching */}
          <div className="pt-4 border-t border-white/20">
            <h4 className={`text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5 whitespace-nowrap ${isAppleTvMode ? 'text-white/80' : 'text-sky-100'}`}>
              <Layers className="w-3.5 h-3.5 text-white shrink-0" />
              <span>حلقات المسلسل ({allEpisodes.length})</span>
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {allEpisodes.map((ep) => {
                const isActive = ep.id === episode.id;
                const isComingSoon = !isEpisodeUnlocked(ep);

                return (
                  <div
                    key={ep.id}
                    onClick={() => {
                      if (!isComingSoon) {
                        onSelectEpisode(ep);
                      }
                    }}
                    className={`group relative rounded-2xl overflow-hidden border p-2 transition-all cursor-pointer flex flex-col justify-between ${
                      isActive
                        ? 'bg-white/25 border-white ring-2 ring-white/60 shadow-lg'
                        : isComingSoon
                        ? 'glass-card-surface opacity-50 cursor-not-allowed'
                        : 'glass-card-surface hover:border-white/65 hover:-translate-y-0.5'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-video rounded-xl overflow-hidden bg-black/40 mb-2">
                        <img
                          src={ep.thumbnail}
                          alt={ep.title}
                          className={`w-full h-full object-cover transition-transform duration-300 ${
                            isActive ? 'scale-105' : 'group-hover:scale-105'
                          }`}
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 text-[9px] font-mono glass-pill text-white rounded whitespace-nowrap tabular-nums">
                          {ep.duration}
                        </div>

                        {isActive && (
                          <div
                            className={`absolute inset-0 flex items-center justify-center ${
                              isAppleTvMode ? 'bg-black/45' : 'bg-[#163676]/45'
                            }`}
                          >
                            <Play className="w-5 h-5 fill-white text-white animate-pulse" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className={`text-[10px] font-mono font-bold whitespace-nowrap truncate ${isAppleTvMode ? 'text-white/70' : 'text-sky-100'}`}>
                          الحلقة {ep.episodeNumber}
                        </div>
                        <div className="text-xs font-black text-white line-clamp-2 leading-snug">
                          {ep.title}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
