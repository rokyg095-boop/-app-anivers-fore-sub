import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Users,
  LogIn,
  PlusCircle,
  Loader2,
  AlertCircle,
  Sparkles,
  Search,
  Tv,
} from 'lucide-react';
import { DubEpisode, DubSeries } from '../data/mockData.ts';
import {
  createWatchPartyRoom,
  joinWatchPartyRoom,
  sanitizeRoomCode,
  WatchPartyRoom,
} from '../utils/watchParty.ts';
import { auth } from '../firebase.ts';
import { hasSavedEpisodeDriveOrVideo, resolveKnownTmdbMapping } from '../config/nexstream.ts';

interface WatchPartyJoinModalProps {
  isOpen: boolean;
  initialCode?: string;
  initialMode?: 'create' | 'join';
  availableSeries?: DubSeries[];
  onClose: () => void;
  onJoined: (room: WatchPartyRoom) => void;
}

export const WatchPartyJoinModal: React.FC<WatchPartyJoinModalProps> = ({
  isOpen,
  initialCode = '',
  initialMode = 'create',
  availableSeries = [],
  onClose,
  onJoined,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>(() =>
    initialCode ? 'join' : initialMode
  );
  const [code, setCode] = useState<string>(() => sanitizeRoomCode(initialCode));
  const [displayName, setDisplayName] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Create-room state
  const [seriesQuery, setSeriesQuery] = useState<string>('');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number>(1);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const cleaned = sanitizeRoomCode(initialCode);
    setCode(cleaned);
    setMode(cleaned ? 'join' : initialMode);
    setError(null);
    if (auth.currentUser?.displayName) {
      setDisplayName((prev) => prev || auth.currentUser?.displayName || '');
    }
    if (availableSeries.length > 0 && !selectedSeriesId) {
      const first = availableSeries[0];
      setSelectedSeriesId(first.id);
      const firstSeason = first.seasons?.[0];
      setSelectedSeasonNumber(firstSeason?.seasonNumber || 1);
      const firstEp = firstSeason?.episodes?.[0] || first.episodes?.[0];
      setSelectedEpisodeId(firstEp?.id || '');
    }
  }, [isOpen, initialCode, initialMode, availableSeries, selectedSeriesId]);

  const filteredSeries = useMemo(() => {
    const q = seriesQuery.trim().toLowerCase();
    if (!q) return availableSeries.slice(0, 40);
    return availableSeries
      .filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.originalTitle || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [availableSeries, seriesQuery]);

  const selectedSeries = useMemo(
    () =>
      availableSeries.find((s) => s.id === selectedSeriesId) ||
      filteredSeries[0] ||
      availableSeries[0] ||
      null,
    [availableSeries, filteredSeries, selectedSeriesId]
  );

  const seasons = useMemo(() => {
    if (!selectedSeries) return [];
    if (selectedSeries.seasons && selectedSeries.seasons.length > 0) {
      return selectedSeries.seasons;
    }
    return [
      {
        id: `${selectedSeries.id}-s1`,
        seasonNumber: 1,
        title: 'الموسم 1',
        episodesCount: selectedSeries.episodes?.length || 1,
        episodes: selectedSeries.episodes || [],
      },
    ];
  }, [selectedSeries]);

  const activeSeason = useMemo(
    () =>
      seasons.find((s) => s.seasonNumber === selectedSeasonNumber) || seasons[0] || null,
    [seasons, selectedSeasonNumber]
  );

  const seasonEpisodes: DubEpisode[] = activeSeason?.episodes || [];

  const activeEpisode = useMemo(
    () =>
      seasonEpisodes.find((e) => e.id === selectedEpisodeId) || seasonEpisodes[0] || null,
    [seasonEpisodes, selectedEpisodeId]
  );

  if (!isOpen) return null;

  const formatAuthError = (err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      if (err.message.includes('popup-closed-by-user')) {
        return 'تم إلغاء تسجيل الدخول بحساب Google. سجّل الدخول أولاً للمتابعة.';
      }
      if (err.message.includes('PERMISSION_DENIED') || err.message.includes('permission')) {
        return 'تأكد من تسجيل الدخول بحساب Google موثّق وأن الغرفة ما زالت نشطة.';
      }
      if (!err.message.startsWith('{')) {
        return err.message;
      }
    }
    return fallback;
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeRoomCode(code);
    if (cleaned.length !== 6) {
      setError('أدخل كود الغرفة المكوّن من 6 أحرف أو أرقام إنجليزية.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const room = await joinWatchPartyRoom(cleaned, displayName.trim() || undefined);
      onJoined(room);
      onClose();
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'تعذّر الانضمام إلى الغرفة حالياً. تأكد من صحة الكود واتصالك بالإنترنت.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeries) {
      setError('اختر عملاً من القائمة أولاً لإنشاء غرفة المشاهدة.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const targetSeasonNumber = activeSeason?.seasonNumber || 1;
      const targetEpisode: DubEpisode = activeEpisode || {
        id: `${selectedSeries.id}-s${targetSeasonNumber}-e1`,
        episodeNumber: 1,
        title:
          selectedSeries.category === 'movie'
            ? selectedSeries.title
            : `الحلقة 1`,
        description: selectedSeries.synopsis || '',
        duration: '—',
        thumbnail: selectedSeries.bannerImage || selectedSeries.coverImage || '',
        videoUrl: '',
        driveLink: '',
        dubStudio: selectedSeries.dubStudio || 'AniVerse',
        voiceActors: [],
        releaseDate: '',
      };

      const knownMapping = resolveKnownTmdbMapping(
        {
          id: selectedSeries.id,
          tmdbId: selectedSeries.tmdbId,
          category: selectedSeries.category,
        },
        selectedSeries.tmdbId
      );
      const hasDrive = hasSavedEpisodeDriveOrVideo(targetEpisode);
      const serverEngine = knownMapping?.tmdbId || selectedSeries.id ? 'nexstream' : hasDrive ? 'native' : 'nexstream';

      const room = await createWatchPartyRoom({
        seriesId: selectedSeries.id,
        seriesTitle: selectedSeries.title,
        seriesCategory: selectedSeries.category,
        tmdbId: knownMapping?.tmdbId ?? selectedSeries.tmdbId ?? 0,
        seasonNumber: targetSeasonNumber,
        episodeId: targetEpisode.id,
        episodeNumber: targetEpisode.episodeNumber,
        episodeTitle: targetEpisode.title,
        serverEngine,
        currentTime: 0,
        isPlaying: false,
        displayName: displayName.trim() || undefined,
      });

      onJoined(room);
      onClose();
    } catch (err) {
      setError(
        formatAuthError(
          err,
          'تعذّر إنشاء الغرفة حالياً. تأكد من تسجيل الدخول بحساب Google واتصالك بالإنترنت.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#122d68]/65 backdrop-blur-2xl p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl glass-modal-panel overflow-hidden text-white max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/20 bg-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center text-white">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">Watch Party — المشاهدة الجماعية</h2>
              <p className="text-[11px] text-sky-100/80">
                أنشئ غرفة بكود فريد لمشاركته مع أصدقائك أو انضم بكود موجود
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl glass-pill glass-pill-hover flex items-center justify-center text-white cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs: Create Room vs Join with Code */}
        <div className="grid grid-cols-2 gap-1.5 p-3 pb-0 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
              mode === 'create'
                ? 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>إنشاء غرفة جديدة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
              mode === 'join'
                ? 'bg-white text-[#1b3268] border-white shadow-lg'
                : 'glass-pill glass-pill-hover text-white'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>انضمام بكود</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-5">
          {mode === 'create' ? (
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {/* Search & Select Work */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Tv className="w-3.5 h-3.5 text-sky-200" />
                  <span>اختر المسلسل أو الفيلم</span>
                </label>

                <div className="relative">
                  <Search className="w-4 h-4 text-sky-100/70 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={seriesQuery}
                    onChange={(e) => setSeriesQuery(e.target.value)}
                    placeholder="ابحث باسم المسلسل أو الفيلم..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl bg-white/12 border border-white/25 focus:border-white text-xs text-white placeholder:text-sky-100/60 focus:outline-none"
                  />
                </div>

                <div className="max-h-40 overflow-y-auto rounded-2xl border border-white/20 bg-white/10 p-1.5 space-y-1">
                  {filteredSeries.length === 0 ? (
                    <div className="text-xs text-sky-100/75 text-center py-4">
                      لا توجد نتائج مطابقة للبحث.
                    </div>
                  ) : (
                    filteredSeries.map((item) => {
                      const active = selectedSeries?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSelectedSeriesId(item.id);
                            const sFirst = item.seasons?.[0];
                            setSelectedSeasonNumber(sFirst?.seasonNumber || 1);
                            const eFirst = sFirst?.episodes?.[0] || item.episodes?.[0];
                            setSelectedEpisodeId(eFirst?.id || '');
                            setError(null);
                          }}
                          className={`w-full flex items-center gap-2.5 p-1.5 rounded-xl text-right cursor-pointer transition-colors border ${
                            active
                              ? 'bg-white/25 border-white/70 text-white'
                              : 'bg-transparent hover:bg-white/12 border-transparent text-white/90'
                          }`}
                        >
                          {item.coverImage ? (
                            <img
                              src={item.coverImage}
                              alt={item.title}
                              className="w-9 h-12 rounded-lg object-cover shrink-0 bg-[#1a3e88]/40"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-9 h-12 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                              <Tv className="w-4 h-4 text-sky-100/75" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate">{item.title}</div>
                            <div className="text-[10px] text-sky-100/75 truncate">
                              {item.category === 'movie'
                                ? 'فيلم'
                                : item.category === 'anime'
                                ? 'أنمي'
                                : item.category === 'tv'
                                ? 'مسلسل تلفزيوني'
                                : 'كرتون / أنميشن'}
                              {item.seasons?.length
                                ? ` · ${item.seasons.length} ${item.seasons.length === 1 ? 'موسم' : 'مواسم'}`
                                : ''}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Season & Episode Selectors */}
              {selectedSeries && selectedSeries.category !== 'movie' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-white block">الموسم</label>
                    <select
                      value={activeSeason?.seasonNumber || 1}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        setSelectedSeasonNumber(num);
                        const nextSeason = seasons.find((s) => s.seasonNumber === num);
                        setSelectedEpisodeId(nextSeason?.episodes?.[0]?.id || '');
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#224fa0] border border-white/30 focus:border-white text-xs text-white focus:outline-none"
                    >
                      {seasons.map((s) => (
                        <option key={s.id} value={s.seasonNumber}>
                          {s.title || `الموسم ${s.seasonNumber}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-white block">الحلقة</label>
                    <select
                      value={activeEpisode?.id || ''}
                      onChange={(e) => setSelectedEpisodeId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#224fa0] border border-white/30 focus:border-white text-xs text-white focus:outline-none"
                    >
                      {seasonEpisodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          حلقة {ep.episodeNumber}: {ep.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Optional Display Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-white block">
                  اسمك في الغرفة <span className="text-sky-100/70 font-normal">(اختياري)</span>
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value.slice(0, 60))}
                  placeholder="اتركه فارغاً لاستخدام اسم حساب Google"
                  maxLength={60}
                  className="w-full px-4 py-2.5 rounded-xl bg-white/12 border border-white/25 focus:border-white text-xs sm:text-sm text-white placeholder:text-sky-100/55 focus:outline-none transition-colors"
                />
              </div>

              {!auth.currentUser && (
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-white/12 border border-white/25 text-[11px] text-white/95 leading-relaxed">
                  <Sparkles className="w-4 h-4 text-sky-100 shrink-0 mt-0.5" />
                  <span>
                    سيُطلب منك تسجيل الدخول بحساب Google عند الإنشاء لتوليد كود الغرفة ومزامنة الدردشة بأمان.
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-2xl glass-azure-panel border-white/45 text-xs text-white">
                  <AlertCircle className="w-4 h-4 text-sky-100 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={loading || !selectedSeries}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl bg-white hover:bg-sky-50 disabled:bg-white/20 disabled:text-white/50 text-[#1b3268] font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري إنشاء الغرفة...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-4 h-4" />
                      <span>إنشاء الغرفة وبدء المشاهدة</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  إلغاء
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleJoinSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-white block">
                  كود الغرفة (6 أحرف / أرقام)
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(sanitizeRoomCode(e.target.value));
                    setError(null);
                  }}
                  placeholder="مثال: AB3K9P"
                  dir="ltr"
                  maxLength={6}
                  autoFocus
                  className="w-full px-4 py-3.5 rounded-2xl bg-white/15 border border-white/30 focus:border-white text-center text-2xl font-mono font-black tracking-[0.35em] text-white placeholder:text-sky-100/50 placeholder:tracking-normal placeholder:text-sm focus:outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-white block">
                  الاسم الظاهر في الغرفة <span className="text-sky-100/70 font-normal">(اختياري)</span>
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value.slice(0, 60))}
                  placeholder="اتركه فارغاً لاستخدام اسم حسابك"
                  maxLength={60}
                  className="w-full px-4 py-2.5 rounded-xl bg-white/12 border border-white/25 focus:border-white text-sm text-white placeholder:text-sky-100/55 focus:outline-none transition-colors"
                />
              </div>

              {!auth.currentUser && (
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-white/12 border border-white/25 text-[11px] text-white/95 leading-relaxed">
                  <Sparkles className="w-4 h-4 text-sky-100 shrink-0 mt-0.5" />
                  <span>
                    سيُطلب منك تسجيل الدخول بحساب Google عند الضغط على «انضمام» لحفظ حضورك ومزامنة الدردشة بأمان.
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-2xl glass-azure-panel border-white/45 text-xs text-white">
                  <AlertCircle className="w-4 h-4 text-sky-100 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={loading || code.length !== 6}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl bg-white hover:bg-sky-50 disabled:bg-white/20 disabled:text-white/50 text-[#1b3268] font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري الدخول...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>انضمام إلى الغرفة</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  إلغاء
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
