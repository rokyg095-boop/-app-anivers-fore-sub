import React, { useState, useRef, useEffect, useCallback } from 'react';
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
  Cast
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
  leaveWatchPartyRoom,
  sendWatchPartyMessage,
  subscribeWatchPartyRoom,
  updateWatchPartyEpisode,
  updateWatchPartyPlayback,
  WatchPartyMessage,
  WatchPartyParticipant,
  WatchPartyRoom,
} from '../utils/watchParty.ts';
import { saveWatchHistoryItem } from '../utils/watchHistory.ts';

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
  watchPartyCode = null,
  onWatchPartyCodeChange,
  onOpenJoinWatchParty,
  onSyncWatchPartyEpisode,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<any>(null);
  const lastHistorySaveRef = useRef<number>(0);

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
    type: 'info' | 'warning';
    text: string;
  } | null>(null);
  const castNoticeTimerRef = useRef<number | null>(null);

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
  const isRemoteWpUpdateRef = useRef<boolean>(false);
  const lastAppliedWpRevisionRef = useRef<number>(0);
  const lastSyncedWpEpisodeIdRef = useRef<string>('');
  const seekDebounceTimerRef = useRef<number | null>(null);
  const wpRemoteClearTimerRef = useRef<number | null>(null);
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
      lastAppliedWpRevisionRef.current = 0;
      lastSyncedWpEpisodeIdRef.current = '';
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

  // Host -> Room: sync episode switches to all participants
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || !isWpHost) return;
    if (wpRoom.episodeId === episode.id && wpRoom.seriesId === (seriesId || wpRoom.seriesId)) {
      lastSyncedWpEpisodeIdRef.current = episode.id;
      return;
    }
    if (lastSyncedWpEpisodeIdRef.current === episode.id) return;
    lastSyncedWpEpisodeIdRef.current = episode.id;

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
          `انتقل المضيف إلى الحلقة ${episode.episodeNumber}: ${episode.title}`,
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

  // Room -> Guest: auto-follow host episode/server + auto-sync <video> on Google Drive native engine
  useEffect(() => {
    if (!watchPartyCode || !wpRoom || isWpHost) return;

    // 1. Episode switch from host
    if (
      wpRoom.episodeId !== episode.id &&
      wpRoom.episodeId !== lastSyncedWpEpisodeIdRef.current
    ) {
      lastSyncedWpEpisodeIdRef.current = wpRoom.episodeId;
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

    // 3. Automatic play/pause/seek sync strictly for native <video> (Google Drive direct)
    if (
      playerEngine === 'native' &&
      videoRef.current &&
      wpRoom.playbackRevision !== lastAppliedWpRevisionRef.current
    ) {
      lastAppliedWpRevisionRef.current = wpRoom.playbackRevision;
      isRemoteWpUpdateRef.current = true;
      const vid = videoRef.current;

      if (Math.abs((vid.currentTime || 0) - wpRoom.currentTime) > 1.8) {
        try {
          vid.currentTime = wpRoom.currentTime;
          setCurrentTime(wpRoom.currentTime);
        } catch {
          // Ignore seek before metadata loaded
        }
      }

      if (wpRoom.isPlaying && vid.paused) {
        vid
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else if (!wpRoom.isPlaying && !vid.paused) {
        vid.pause();
        setIsPlaying(false);
      }

      scheduleRemoteFlagClear();
    }
  }, [
    watchPartyCode,
    wpRoom,
    isWpHost,
    episode.id,
    playerEngine,
    hasNexstreamOption,
    hasDriveBackup,
    youtubeEmbedUrl,
    driveEmbedUrl,
    onSyncWatchPartyEpisode,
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
      lastSyncedWpEpisodeIdRef.current = episode.id;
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
    lastSyncedWpEpisodeIdRef.current = wpRoom.episodeId;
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
      if (castNoticeTimerRef.current) {
        window.clearTimeout(castNoticeTimerRef.current);
      }
    };
  }, []);

  const showCastNotice = useCallback((type: 'info' | 'warning', text: string) => {
    setCastNotice({ type, text });
    if (castNoticeTimerRef.current) {
      window.clearTimeout(castNoticeTimerRef.current);
    }
    castNoticeTimerRef.current = window.setTimeout(() => {
      setCastNotice(null);
    }, 5500);
  }, []);

  const handleCastToTv = useCallback(async () => {
    const unsupportedMsg =
      'البث المباشر غير مدعوم لهذا المصدر، جرّب مشاركة الشاشة أو افتح الرابط في متصفح التلفاز';

    // 1. Primary path: Remote Playback API on native <video> element
    const vid = videoRef.current as
      | (HTMLVideoElement & {
          remote?: {
            prompt?: () => Promise<void>;
            state?: string;
          };
        })
      | null;

    if (playerEngine === 'native' && vid?.remote && typeof vid.remote.prompt === 'function') {
      try {
        await vid.remote.prompt();
        showCastNotice('info', 'تم فتح قائمة البث إلى التلفاز. استمتع بالمشاهدة!');
        return;
      } catch (err) {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name || '')
            : '';
        // If user simply dismissed the device picker, keep playback quiet
        if (errName === 'AbortError' || errName === 'InvalidStateError') {
          return;
        }
        // Otherwise fall through to Presentation API fallback
      }
    }

    // 2. Fallback path: Presentation API (Chrome / Edge Cast displays)
    const PresentationRequestCtor = (
      window as unknown as {
        PresentationRequest?: new (urls: string | string[]) => {
          start: () => Promise<unknown>;
        };
      }
    ).PresentationRequest;

    const rawCandidate =
      playerEngine === 'nexstream'
        ? nexstreamEmbedUrl || ''
        : playerEngine === 'embed'
        ? driveEmbedUrl || ''
        : streamUrl || driveEmbedUrl || '';

    let resolvedCastUrl = '';
    if (rawCandidate) {
      try {
        const parsed = new URL(rawCandidate, window.location.origin);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          resolvedCastUrl = parsed.toString();
        }
      } catch {
        resolvedCastUrl = '';
      }
    }

    if (typeof PresentationRequestCtor === 'function' && resolvedCastUrl) {
      try {
        const request = new PresentationRequestCtor([resolvedCastUrl]);
        await request.start();
        showCastNotice('info', 'تم إرسال العرض إلى الشاشة الخارجية بنجاح.');
        return;
      } catch (err) {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name || '')
            : '';
        if (errName === 'AbortError') {
          return;
        }
        showCastNotice('warning', unsupportedMsg);
        return;
      }
    }

    // 3. Clear Arabic fallback message while local playback continues normally
    showCastNotice('warning', unsupportedMsg);
  }, [playerEngine, nexstreamEmbedUrl, driveEmbedUrl, streamUrl, showCastNotice]);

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
    }
  };

  const togglePlay = () => {
    if (!videoRef.current || !hasPlayableSource) return;
    if (videoRef.current.paused) {
      videoRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
          setPlayFeedback('play');
          setTimeout(() => setPlayFeedback(null), 500);
          if (isWpHost && playerEngine === 'native') {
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
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#0d2458]/58 backdrop-blur-2xl overflow-hidden ${
        isPseudoFullscreen ? 'p-0' : 'p-0 sm:p-4'
      }`}
      dir="rtl"
    >
      {/* Subtle Sky-Blue Ambient Glass Light */}
      {!isPseudoFullscreen && (
        <div className="absolute inset-0 bg-gradient-to-br from-sky-300/20 via-transparent to-[#0d2458]/45 pointer-events-none" />
      )}

      {/* Main Cinema Container */}
      <div
        className={
          isPseudoFullscreen
            ? 'relative w-full h-[100dvh] bg-black flex flex-col overflow-hidden'
            : `relative w-full h-[100dvh] sm:h-auto glass-modal-panel rounded-none sm:rounded-[28px] overflow-hidden flex flex-col my-auto ${
                isTheaterMode
                  ? 'max-w-[98vw] max-h-[100dvh] sm:max-h-[98dvh]'
                  : 'max-w-6xl max-h-[100dvh] sm:max-h-[94dvh]'
              }`
        }
      >
        {/* Cinema Top Bar (Apple TV Frosted Glass) */}
        <div
          className={`${
            isPseudoFullscreen ? 'hidden' : 'flex'
          } items-center justify-between px-3 sm:px-6 py-2.5 sm:py-3 bg-white/10 backdrop-blur-xl border-b border-white/20 shrink-0 z-20 gap-2`}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
                {seriesTitle} <span className="text-sky-100/70 mx-1">·</span> {episode.title}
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
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                wpRoom
                  ? 'bg-white text-[#1b3268] border-white shadow-sm'
                  : wpLauncherOpen
                  ? 'bg-white/25 text-white border-white/60'
                  : 'glass-pill glass-pill-hover text-white'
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

            {/* Cast to TV Button (accessible on NexStream, Drive & Embed engines) */}
            <button
              type="button"
              onClick={() => {
                void handleCastToTv();
              }}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold border glass-pill glass-pill-hover text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="بث إلى التلفاز"
              aria-label="بث إلى التلفاز"
            >
              <Cast className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">بث إلى التلفاز</span>
            </button>

            {/* Always-Visible Enlarge / Fullscreen Button (works on iPhone, Android, Desktop, and Drive Embeds) */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold border bg-white hover:bg-sky-50 text-[#1b3268] border-white shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="تكبير الشاشة لملء الهاتف"
            >
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'تصغير' : 'تكبير الشاشة'}</span>
            </button>

            {/* Quick Cinema / Theater Mode toggle (Desktop) */}
            <button
              type="button"
              onClick={() => setIsTheaterMode(!isTheaterMode)}
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isTheaterMode
                  ? 'bg-white/25 text-white border-white/60'
                  : 'glass-pill glass-pill-hover text-white/90 hover:text-white'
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
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-full glass-pill glass-pill-hover text-white/85 hover:text-white transition-colors text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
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
              className="w-8 h-8 rounded-full glass-pill glass-pill-hover text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="إغلاق (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Cinema Body (keeps video screen at full size regardless of episode count) */}
        <div
          className={`flex-1 min-h-0 flex flex-col overflow-x-hidden ${
            isPseudoFullscreen ? 'overflow-hidden h-full' : 'overflow-y-auto overscroll-contain'
          }`}
        >
          {/* Watch Party Launcher Bar (when no room is active) */}
          {!isPseudoFullscreen && !wpRoom && (wpLauncherOpen || wpError) && (
            <div className="px-3 sm:px-6 py-2.5 glass-azure-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 text-white">
                <Users className="w-4 h-4 text-sky-100 shrink-0" />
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
                  className="px-3.5 py-1.5 rounded-full bg-white hover:bg-sky-50 disabled:bg-white/25 disabled:text-white/60 text-[#1b3268] font-bold cursor-pointer flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap shrink-0"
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
                    className="px-3.5 py-1.5 rounded-full glass-pill glass-pill-hover text-white font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0"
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
                  className="p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Server Switcher Bar: NexStream Primary Default + Saved Google Drive Backup Servers */}
          {!isPseudoFullscreen && (hasNexstreamOption || availableServers.length > 1) && (
            <div className="px-3 sm:px-6 py-2 bg-white/8 backdrop-blur-md border-b border-white/15 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs shrink-0">
              <span className="text-sky-100/85 font-bold whitespace-nowrap shrink-0">سيرفرات التشغيل:</span>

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
                  className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                    playerEngine === 'nexstream'
                      ? 'bg-white text-[#1b3268] border-white shadow-sm'
                      : 'glass-pill glass-pill-hover text-white'
                  }`}
                  title="السيرفر الأساسي والافتراضي (NexStream)"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>NexStream (أساسي)</span>
                  {nexstreamConfigured === false && (
                    <span className={`text-[10px] ${playerEngine === 'nexstream' ? 'text-[#1b3268]/75' : 'text-sky-100/80'}`}>
                      (تحتاج مفتاح)
                    </span>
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
                    className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                      isActiveDrive
                        ? 'bg-white text-[#1b3268] border-white shadow-sm'
                        : 'glass-pill glass-pill-hover text-white'
                    }`}
                    title="سيرفر احتياطي (Google Drive)"
                  >
                    <span>{srv.label}</span>
                    {hasNexstreamOption && (
                      <span className="text-[10px] opacity-80">(احتياطي)</span>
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
                : `relative w-full shrink-0 bg-[#071126] flex items-center justify-center overflow-hidden select-none group ${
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
            {/* Non-blocking Cast to TV Status Toast */}
            {castNotice && (
              <div
                role="status"
                dir="rtl"
                className={`absolute top-3 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-[230] max-w-lg px-4 py-2.5 rounded-2xl border backdrop-blur-xl shadow-xl flex items-center gap-2.5 text-xs font-bold ${
                  castNotice.type === 'info'
                    ? 'bg-sky-950/75 border-white/40 text-white'
                    : 'bg-sky-950/85 border-white/45 text-white'
                }`}
              >
                <Cast className="w-4 h-4 text-sky-200 shrink-0" />
                <span className="leading-relaxed">{castNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setCastNotice(null)}
                  className="p-1 rounded-full hover:bg-white/15 text-white/80 hover:text-white cursor-pointer shrink-0"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Floating Fullscreen Top Exit Bar (Centered cleanly away from top-left audio and top-right Drive controls) */}
            {isPseudoFullscreen && (
              <div className="absolute top-2.5 left-12 right-28 z-[220] flex items-center justify-center gap-2 pointer-events-none">
                <button
                  type="button"
                  onClick={exitAllFullscreen}
                  className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 rounded-full glass-modal-panel text-white text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Minimize className="w-4 h-4 text-sky-100" />
                  <span>تصغير الشاشة</span>
                </button>

                {playerEngine === 'native' && hasPlayableSource && (
                  <button
                    type="button"
                    onClick={() => setVideoFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                    className="pointer-events-auto flex items-center gap-1.5 px-3 py-2 rounded-full glass-modal-panel text-white text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Expand className="w-3.5 h-3.5 text-sky-100" />
                    <span>{videoFitMode === 'cover' ? 'مقاس أصلي' : 'ملء الشاشة'}</span>
                  </button>
                )}
              </div>
            )}

            {playerEngine === 'nexstream' ? (
              /* Optional NexStream Embed Player (https://api.codespecters.com/embed/{type}/{id}?apikey=...) */
              <div dir="ltr" className="relative w-full h-full bg-[#071126] flex items-center justify-center overflow-hidden">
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
                  <div className="absolute inset-0 bg-[#0d2458]/80 backdrop-blur-xl flex flex-col items-center justify-center gap-3 text-center p-4 z-10" dir="rtl">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-white animate-spin" />
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-white">
                      جاري تجهيز مشغّل NexStream...
                    </p>
                  </div>
                )}

                {nexstreamStatus === 'error' && (
                  <div className="absolute inset-0 bg-[#0d2458]/88 backdrop-blur-xl flex flex-col items-center justify-center gap-3 text-center p-6 z-20" dir="rtl">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center text-white">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-white">
                      تعذّر تشغيل مشغّل NexStream
                    </h3>
                    <p className="text-xs sm:text-sm text-sky-50/90 max-w-md leading-relaxed">
                      {nexstreamError ||
                        'انتهت صلاحية المفتاح (يُجدَّد كل 30 يوماً) أو تعذّر تحميل المشغّل حالياً.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setNexstreamReloadNonce((n) => n + 1)}
                        className="px-4 py-2 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-bold cursor-pointer shadow-sm transition-colors"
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
                          className="px-4 py-2 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer transition-colors"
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
              <div dir="ltr" className="w-full h-full flex items-center justify-center bg-[#071126] overflow-hidden relative">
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
              <div className="absolute inset-0 w-full h-full bg-[#0d2458]/80 backdrop-blur-xl flex flex-col items-center justify-center text-center p-6">
                <img
                  src={episode.thumbnail}
                  alt={episode.title}
                  className="absolute inset-0 w-full h-full object-cover opacity-25 blur-md"
                  referrerPolicy="no-referrer"
                />
                <div className="relative z-10 flex flex-col items-center max-w-md">
                  <div className="w-16 h-16 rounded-3xl bg-white/15 text-white flex items-center justify-center mb-4 border border-white/30 backdrop-blur-xl">
                    <Lock className="w-7 h-7" />
                  </div>
                  <h3 className="text-xl font-extrabold text-white mb-2">{episode.title}</h3>
                  <p className="text-xs sm:text-sm text-sky-50/90 leading-relaxed mb-4">
                    الحلقة قيد التجهيز بالدبلجة العربية الرسمية وستتوفر قريباً للمشاهدة فور اكتمال معالجة البث!
                  </p>
                  {hasNexstreamOption && (
                    <button
                      type="button"
                      onClick={() => setPlayerEngine('nexstream')}
                      className="px-4 py-2 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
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

                {/* Playback failure notice with quick Drive embed retry */}
                {nativeFailed && (
                  <div className="absolute inset-0 bg-[#0d2458]/88 backdrop-blur-xl flex flex-col items-center justify-center p-4 text-center z-20 gap-3">
                    <p className="text-xs sm:text-sm font-bold text-white max-w-md leading-relaxed">
                      تعذر تشغيل البث المباشر في هذا المتصفح. تأكد أن رابط الفيديو في لوحة المشرف مضبوط على «أي شخص لديه الرابط».
                    </p>
                    {driveEmbedUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setNativeFailed(false);
                          setPlayerEngine('embed');
                        }}
                        className="px-4 py-2 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-bold cursor-pointer shadow-sm transition-colors"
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
                    showControls || !isPlaying ? 'bottom-20 sm:bottom-28' : 'bottom-4 sm:bottom-8'
                  }`}
                >
                  <div
                    className="max-w-3xl px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-2xl bg-[#0b1936]/75 text-white text-center text-xs sm:text-lg font-bold border border-white/20 shadow-lg backdrop-blur-md whitespace-pre-line leading-relaxed tracking-wide"
                    dir="auto"
                  >
                    {currentSubtitleText}
                  </div>
                </div>
              )}

              {/* Center Play/Pause Ripple Feedback Icon (Apple TV Frosted White) */}
              {playFeedback && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/88 backdrop-blur-xl text-[#1b3268] flex items-center justify-center border border-white/70 shadow-xl">
                    {playFeedback === 'play' ? (
                      <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-[#1b3268] translate-x-0.5" />
                    ) : (
                      <Pause className="w-8 h-8 sm:w-9 sm:h-9 fill-[#1b3268]" />
                    )}
                  </div>
                </div>
              )}

              {/* Calm Apple TV Center Play Button if paused */}
              {!isPlaying && !playFeedback && !nativeFailed && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="تشغيل"
                  className="absolute inset-0 flex items-center justify-center bg-[#091838]/30 cursor-pointer z-10"
                >
                  <div className="w-14 h-14 sm:w-[72px] sm:h-[72px] rounded-full bg-white/92 hover:bg-white text-[#1b3268] border border-white/70 backdrop-blur-xl flex items-center justify-center shadow-2xl hover:scale-105 transition-transform">
                    <Play className="w-6 h-6 sm:w-8 sm:h-8 fill-[#1b3268] translate-x-0.5" />
                  </div>
                </button>
              )}

              {/* Floating Apple TV Frosted Glass Controls Capsule (Auto-hiding) */}
              <div
                className={`absolute bottom-0 left-0 right-0 p-2.5 sm:p-4 bg-gradient-to-t from-[#071430]/75 via-[#071430]/30 to-transparent transition-opacity duration-300 z-30 ${
                  showControls || !isPlaying
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`}
              >
                <div className="rounded-2xl bg-[#102759]/60 backdrop-blur-2xl border border-white/25 px-3 py-2 sm:px-4 sm:py-3 shadow-xl flex flex-col gap-1.5 sm:gap-2">
                  {/* Timeline Progress Bar */}
                  <div className="flex items-center gap-2 group/bar">
                    <input
                      type="range"
                      min="0"
                      max={duration || 100}
                      value={currentTime}
                      onChange={handleSeek}
                      className="w-full h-1.5 bg-white/30 rounded-full appearance-none cursor-pointer accent-white group-hover/bar:h-2 transition-all"
                    />
                  </div>

                  {/* Main Controls Row */}
                  <div className="flex items-center justify-between text-xs text-white gap-1">
                    {/* Left Controls: Play, 10s skips, Volume, Timers */}
                    <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={togglePlay}
                        className="p-1.5 sm:p-2 rounded-full hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                        title={isPlaying ? 'إيقاف مؤقت (Space)' : 'تشغيل (Space)'}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
                        ) : (
                          <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
                        )}
                      </button>

                      {/* 10s Rewind / Fast-forward */}
                      <button
                        type="button"
                        onClick={() => skipSeconds(-10)}
                        className="p-1 sm:p-1.5 rounded-full hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer shrink-0"
                        title="ترجيع 10 ثواني (سهم يسار)"
                      >
                        <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => skipSeconds(10)}
                        className="p-1 sm:p-1.5 rounded-full hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer shrink-0"
                        title="تقديم 10 ثواني (سهم يمين)"
                      >
                        <RotateCw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>

                      {/* Volume control */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={toggleMute}
                          className="p-1 sm:p-1.5 rounded-full hover:bg-white/15 transition-colors cursor-pointer"
                          title={isMuted ? 'إلغاء الكتم (M)' : 'كتم الصوت (M)'}
                        >
                          {isMuted ? (
                            <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white/65" />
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
                          className="w-14 sm:w-20 h-1 bg-white/30 rounded-full cursor-pointer accent-white hidden sm:inline-block"
                        />
                      </div>

                      {/* Timers */}
                      <div className="text-[10px] sm:text-[11px] font-mono text-white/90 tabular-nums truncate">
                        {formatTime(currentTime)} <span className="text-white/50">/</span> {formatTime(duration)}
                      </div>
                    </div>

                    {/* Right Controls: Subtitles, Speed, Zoom/Fill, Fullscreen */}
                    <div className="flex items-center gap-1 sm:gap-2 relative shrink-0">
                      {/* Subtitle Selector */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowSubtitleMenu(!showSubtitleMenu);
                            setShowSpeedMenu(false);
                          }}
                          className={`p-1.5 sm:px-2.5 rounded-full border transition-all cursor-pointer flex items-center gap-1.5 ${
                            selectedSubtitleLang !== 'off'
                              ? 'bg-white text-[#1b3268] border-white shadow-sm'
                              : 'bg-white/12 hover:bg-white/20 text-white border-white/20'
                          }`}
                          title="الترجمة (C)"
                        >
                          <Subtitles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          <span className="text-[11px] font-bold uppercase hidden md:inline">
                            {selectedSubtitleLang === 'off' ? 'ترجمة' : selectedSubtitleLang}
                          </span>
                        </button>

                        {showSubtitleMenu && (
                          <div className="absolute bottom-11 left-0 w-44 sm:w-48 glass-modal-panel rounded-2xl p-2 z-50 text-right">
                            <div className="text-[10px] font-bold text-sky-100/80 px-2 py-1 border-b border-white/15 mb-1">
                              خيارات الترجمة (VTT)
                            </div>
                            <button
                              type="button"
                              onClick={() => applySubtitleSelection('off')}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                                selectedSubtitleLang === 'off'
                                  ? 'bg-white text-[#1b3268] font-bold'
                                  : 'text-white hover:bg-white/15'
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
                                    ? 'bg-white text-[#1b3268] font-bold'
                                    : 'text-white hover:bg-white/15'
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
                          className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 text-[10px] sm:text-xs font-mono font-semibold transition-colors cursor-pointer"
                          title="سرعة التشغيل"
                        >
                          {playbackSpeed}x
                        </button>

                        {showSpeedMenu && (
                          <div className="absolute bottom-11 left-0 w-24 sm:w-28 glass-modal-panel rounded-2xl p-1.5 z-50">
                            {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                              <button
                                type="button"
                                key={spd}
                                onClick={() => changePlaybackSpeed(spd)}
                                className={`w-full text-center py-1 rounded-xl text-xs font-mono transition-colors cursor-pointer ${
                                  playbackSpeed === spd
                                    ? 'bg-white text-[#1b3268] font-bold'
                                    : 'text-white hover:bg-white/15'
                                }`}
                              >
                                {spd}x
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Cast to TV Button */}
                      <button
                        type="button"
                        onClick={() => {
                          void handleCastToTv();
                        }}
                        className="p-1.5 sm:px-2.5 rounded-full bg-white/12 hover:bg-white/22 text-white border border-white/20 transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                        title="بث إلى التلفاز"
                        aria-label="بث إلى التلفاز"
                      >
                        <Cast className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        <span className="hidden lg:inline text-[11px] font-bold">بث</span>
                      </button>

                      {/* Zoom / Fill Screen Fit Toggle */}
                      <button
                        type="button"
                        onClick={() => setVideoFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                        className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
                          videoFitMode === 'cover'
                            ? 'bg-white text-[#1b3268] border-white shadow-sm'
                            : 'bg-white/12 hover:bg-white/20 text-white border-white/20'
                        }`}
                        title={videoFitMode === 'cover' ? 'إرجاع المقاس الأصلي' : 'تكبير الصورة لملء الإطار'}
                      >
                        <Expand className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>

                      {/* Fullscreen Button */}
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        className="p-1.5 sm:p-2 rounded-full hover:bg-white/15 text-white transition-colors cursor-pointer"
                        title={isFullscreen ? 'تصغير الشاشة (F)' : 'شاشة كاملة (F)'}
                      >
                        {isFullscreen ? (
                          <Minimize className="w-4 h-4 sm:w-5 sm:h-5" />
                        ) : (
                          <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                        )}
                      </button>
                    </div>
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

          {/* Pure Viewer Details & Episode Selection Panel (Frosted Glass) */}
          <div
            className={`${
              isPseudoFullscreen ? 'hidden' : 'block'
            } p-4 sm:p-6 bg-white/8 backdrop-blur-md border-t border-white/20 space-y-6 shrink-0`}
          >
            {/* Episode Title & Description */}
            <div className="flex flex-col lg:flex-row items-start justify-between gap-4">
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sky-100/85">
                  <span className="font-bold text-white whitespace-nowrap shrink-0">
                    الحلقة {episode.episodeNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                    {episode.duration}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-sky-50">
                    {episode.dubStudio}
                  </span>
                </div>

                <h3 className="text-lg sm:text-xl font-extrabold text-white">{episode.title}</h3>
                <p className="text-xs sm:text-sm text-sky-50/88 leading-relaxed max-w-4xl">
                  {episode.description}
                </p>

                {/* Voice Actors */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2">
                  <span className="text-xs font-bold text-sky-100/85 ml-1">الأداء الصوتي:</span>
                  {episode.voiceActors.map((actor, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-medium bg-white/12 text-white border border-white/20 px-2.5 py-0.5 rounded-full whitespace-nowrap"
                    >
                      {actor}
                    </span>
                  ))}
                </div>
              </div>

              {/* Quick Next/Prev Navigation Buttons */}
              <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                {prevEpisode && (
                  <button
                    type="button"
                    onClick={() => onSelectEpisode(prevEpisode)}
                    className="px-3.5 py-2 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span>الحلقة السابقة</span>
                  </button>
                )}

                {nextEpisode && isEpisodeUnlocked(nextEpisode) && (
                  <button
                    type="button"
                    onClick={() => onSelectEpisode(nextEpisode)}
                    className="px-4 py-2 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>الحلقة التالية</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Episode Carousel / Grid for Seamless Switching */}
            <div className="pt-4 border-t border-white/15">
              <h4 className="text-xs font-bold text-sky-100/90 mb-3 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-white" />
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
                      className={`group relative rounded-2xl overflow-hidden border p-1.5 transition-all cursor-pointer flex flex-col ${
                        isActive
                          ? 'bg-white/22 border-white/80 shadow-md ring-1 ring-white/50'
                          : isComingSoon
                          ? 'bg-white/6 border-white/12 opacity-60 cursor-not-allowed'
                          : 'bg-white/10 hover:bg-white/18 border-white/20 hover:border-white/40'
                      }`}
                    >
                      <div className="relative aspect-video rounded-xl overflow-hidden bg-[#0c1e48]/60 mb-1.5">
                        <img
                          src={ep.thumbnail}
                          alt={ep.title}
                          className={`w-full h-full object-cover transition-transform duration-300 ${
                            isActive ? 'scale-105' : 'group-hover:scale-105'
                          }`}
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[9px] font-mono tabular-nums bg-[#0b1936]/75 backdrop-blur-sm text-white rounded-md whitespace-nowrap shrink-0">
                          {ep.duration}
                        </div>

                        {isActive && (
                          <div className="absolute inset-0 bg-[#0d2458]/35 flex items-center justify-center">
                            <div className="w-8 h-8 rounded-full bg-white/95 text-[#1b3268] flex items-center justify-center shadow-md">
                              <Play className="w-4 h-4 fill-[#1b3268] translate-x-0.5" />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 px-0.5">
                        <div className="text-[10px] font-mono font-bold text-sky-100/90 mb-0.5 whitespace-nowrap">
                          الحلقة {ep.episodeNumber}
                        </div>
                        <div className="text-[11px] font-bold text-white/95 line-clamp-2 leading-snug group-hover:text-white">
                          {ep.title}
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
