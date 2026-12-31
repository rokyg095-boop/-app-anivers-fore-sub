import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Globe,
  Layers,
  Loader2,
  Minus,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  fetchNexstreamEmbedUrl,
  isValidNexstreamEmbedUrl,
} from '../config/nexstream';

interface NexstreamTvSectionProps {
  tmdbId?: number;
  mediaType?: 'tv' | 'movie';
  seriesId?: string;
  seriesTitle: string;
  seriesOriginalTitle?: string;
  category?: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle?: string;
  hasDefinedEpisodes: boolean;
  definedSeasonsCount: number;
  onChangeSeason: (season: number) => void;
  onChangeEpisode: (episode: number) => void;
  onOpenDrivePlayer?: () => void;
  hasDriveForCurrentEpisode?: boolean;
}

const DEFAULT_FALLBACK_SEASON_COUNT = 5;
const DEFAULT_FALLBACK_EPISODES_PER_SEASON = 12;

export const NexstreamTvSection: React.FC<NexstreamTvSectionProps> = ({
  tmdbId,
  mediaType = 'tv',
  seriesId,
  seriesTitle,
  seriesOriginalTitle,
  category = 'tv',
  seasonNumber,
  episodeNumber,
  episodeTitle,
  hasDefinedEpisodes,
  definedSeasonsCount,
  onChangeSeason,
  onChangeEpisode,
  onOpenDrivePlayer,
  hasDriveForCurrentEpisode = false,
}) => {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [resolvedInfo, setResolvedInfo] = useState<{
    tmdbId?: number;
    type?: string;
    season?: number;
    episode?: number;
  } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Manual range controls for series without defined episodes
  const [customSeasonCount, setCustomSeasonCount] = useState<number>(
    Math.max(definedSeasonsCount || 0, DEFAULT_FALLBACK_SEASON_COUNT)
  );
  const [customEpisodeCount, setCustomEpisodeCount] = useState<number>(
    DEFAULT_FALLBACK_EPISODES_PER_SEASON
  );
  const [manualSeasonInput, setManualSeasonInput] = useState<string>(String(seasonNumber));
  const [manualEpisodeInput, setManualEpisodeInput] = useState<string>(String(episodeNumber));

  useEffect(() => {
    setManualSeasonInput(String(seasonNumber));
    setCustomSeasonCount((prev) => Math.max(prev, seasonNumber, definedSeasonsCount || 1));
  }, [seasonNumber, definedSeasonsCount]);

  useEffect(() => {
    setManualEpisodeInput(String(episodeNumber));
    setCustomEpisodeCount((prev) => Math.max(prev, episodeNumber));
  }, [episodeNumber]);

  const safeSeason = Math.max(1, Math.min(200, Math.round(seasonNumber) || 1));
  const safeEpisode = Math.max(1, Math.min(2000, Math.round(episodeNumber) || 1));

  useEffect(() => {
    if (!seriesId && !(tmdbId && tmdbId > 0)) return;
    const controller = new AbortController();
    let cancelled = false;

    setStatus('loading');
    setErrorMsg(null);
    setEmbedUrl(null);
    setIframeLoaded(false);

    fetchNexstreamEmbedUrl({
      tmdbId,
      mediaType,
      seriesId,
      category: category || 'tv',
      title: seriesTitle,
      originalTitle: seriesOriginalTitle,
      season: safeSeason,
      episode: safeEpisode,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.embedUrl && isValidNexstreamEmbedUrl(res.embedUrl)) {
          setEmbedUrl(res.embedUrl);
          setResolvedInfo({
            tmdbId: res.tmdbId,
            type: res.type,
            season: res.season,
            episode: res.episode,
          });
          setStatus('ready');
        } else {
          setStatus('error');
          setErrorMsg(
            res.error ||
              'تعذّر تحميل مشغّل NexStream. تأكد من صلاحية NEXSTREAM_API_KEY (يُجدَّد كل 30 يوماً) أو جرّب Google Drive.'
          );
        }
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        setStatus('error');
        setErrorMsg(
          'تعذّر الاتصال بالخادم لجلب رابط NexStream. يمكنك إعادة المحاولة أو التبديل إلى Google Drive.'
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    tmdbId,
    mediaType,
    seriesId,
    category,
    seriesTitle,
    seriesOriginalTitle,
    safeSeason,
    safeEpisode,
    reloadNonce,
  ]);

  // Timeout watchdog if the external iframe never completes loading
  useEffect(() => {
    if (status !== 'ready' || iframeLoaded) return;
    const timer = window.setTimeout(() => {
      setStatus('error');
      setErrorMsg(
        'استغرق تحميل مشغّل NexStream وقتاً طويلاً أو انتهت صلاحية المفتاح (يُجدَّد كل 30 يوماً). يمكنك إعادة المحاولة أو تشغيل الحلقة عبر Google Drive.'
      );
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [status, iframeLoaded]);

  const handleApplyManualPick = (e: React.FormEvent) => {
    e.preventDefault();
    const s = Math.max(1, Math.min(200, Number(manualSeasonInput) || 1));
    const ep = Math.max(1, Math.min(2000, Number(manualEpisodeInput) || 1));
    onChangeSeason(s);
    onChangeEpisode(ep);
  };

  const quickSeasons = Array.from({ length: Math.min(customSeasonCount, 20) }, (_, i) => i + 1);
  const quickEpisodes = Array.from({ length: Math.min(customEpisodeCount, 40) }, (_, i) => i + 1);

  return (
    <div
      id="nexstream-tv-player"
      className="rounded-3xl glass-indigo-panel overflow-hidden shadow-2xl"
    >
      {/* Top Bar */}
      <div className="px-4 sm:px-6 py-3 bg-white/10 border-b border-white/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center text-white shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-white flex flex-wrap items-center gap-1.5">
              <span>مشغّل NexStream المباشر</span>
              <span className="text-sky-200/70">·</span>
              <span className="text-sky-100 font-mono text-[11px] sm:text-xs tabular-nums whitespace-nowrap shrink-0">
                {mediaType === 'movie'
                  ? 'فيلم كامل'
                  : `الموسم ${safeSeason} · الحلقة ${safeEpisode}`}
              </span>
              {resolvedInfo?.tmdbId && (
                <span className="hidden sm:inline text-[10px] font-mono text-white/90 bg-white/15 px-1.5 py-0.5 rounded border border-white/25 whitespace-nowrap shrink-0" dir="ltr">
                  {mediaType === 'movie'
                    ? `embed/movie/${resolvedInfo.tmdbId}`
                    : `embed/tv/${resolvedInfo.tmdbId}/${safeSeason}/${safeEpisode}`}
                </span>
              )}
            </div>
            {episodeTitle && (
              <div className="text-[11px] text-sky-100/80 truncate mt-0.5">
                {episodeTitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick Prev / Next Episode Controls (TV only) */}
          {mediaType !== 'movie' && (
            <>
              <button
                type="button"
                disabled={safeEpisode <= 1}
                onClick={() => onChangeEpisode(Math.max(1, safeEpisode - 1))}
                className="px-2.5 py-1.5 rounded-lg glass-pill glass-pill-hover disabled:opacity-40 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                title="الحلقة السابقة"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">السابقة</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeEpisode(safeEpisode + 1)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-sky-50 text-[#1b3268] text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                title="الحلقة التالية"
              >
                <span className="hidden sm:inline">التالية</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {hasDriveForCurrentEpisode && onOpenDrivePlayer && (
            <button
              type="button"
              onClick={onOpenDrivePlayer}
              className="px-3 py-1.5 rounded-lg glass-pill glass-pill-hover text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="تشغيل نفس العمل عبر Google Drive"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>Google Drive</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Iframe Player Viewport */}
      <div className="relative w-full aspect-video bg-[#14306e] overflow-hidden">
        {status === 'ready' && embedUrl && isValidNexstreamEmbedUrl(embedUrl) && (
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={
              mediaType === 'movie'
                ? `NexStream - ${seriesTitle}`
                : `NexStream - ${seriesTitle} S${safeSeason}E${safeEpisode}`
            }
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="origin"
            loading="lazy"
            onLoad={() => setIframeLoaded(true)}
            onError={() => {
              setStatus('error');
              setErrorMsg(
                'تعذّر تحميل مشغّل NexStream. قد تكون صلاحية المفتاح (30 يوماً) قد انتهت أو تعذّر الاتصال بالخادم.'
              );
            }}
          />
        )}

        {(status === 'loading' || (status === 'ready' && !iframeLoaded)) && (
          <div className="absolute inset-0 bg-[#1a3f8c]/90 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-4 text-center z-10">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
            <p className="text-xs sm:text-sm font-bold text-white">
              {mediaType === 'movie'
                ? `جاري تحميل الفيلم (${seriesTitle}) عبر NexStream...`
                : `جاري تحميل الموسم ${safeSeason} · الحلقة ${safeEpisode} عبر NexStream...`}
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 bg-[#183b84]/95 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center z-20">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center text-white">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h4 className="text-sm sm:text-base font-black text-white">
              تعذّر تحميل مشغّل NexStream
            </h4>
            <p className="text-xs sm:text-sm text-sky-100/90 max-w-md leading-relaxed">
              {errorMsg ||
                'تأكد من ضبط وتجديد NEXSTREAM_API_KEY في إعدادات الأسرار (Secrets) كل 30 يوماً.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة المحاولة</span>
              </button>
              {hasDriveForCurrentEpisode && onOpenDrivePlayer && (
                <button
                  type="button"
                  onClick={onOpenDrivePlayer}
                  className="px-4 py-2 rounded-xl glass-pill glass-pill-hover text-white text-xs font-bold cursor-pointer"
                >
                  تشغيل عبر Google Drive
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Fallback Season & Episode Selector Buttons (shown prominently when TV series has no defined episodes) */}
      {!hasDefinedEpisodes && mediaType !== 'movie' && (
        <div className="p-4 sm:p-5 bg-white/10 border-t border-white/20 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Layers className="w-4 h-4 shrink-0 text-sky-200" />
              <span>
                لم تُعرَّف الحلقات في هذا المسلسل بعد — اختر الموسم والحلقة للتشغيل الفوري عبر NexStream:
              </span>
            </div>

            <form
              onSubmit={handleApplyManualPick}
              className="flex flex-wrap items-center gap-2 text-xs shrink-0"
            >
              <label className="flex items-center gap-1 text-white font-bold">
                <span>الموسم:</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={manualSeasonInput}
                  onChange={(e) => setManualSeasonInput(e.target.value)}
                  className="w-16 glass-pill rounded-lg px-2 py-1 text-xs font-mono text-white text-center focus:outline-none focus:border-white"
                />
              </label>
              <label className="flex items-center gap-1 text-white font-bold">
                <span>الحلقة:</span>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={manualEpisodeInput}
                  onChange={(e) => setManualEpisodeInput(e.target.value)}
                  className="w-16 glass-pill rounded-lg px-2 py-1 text-xs font-mono text-white text-center focus:outline-none focus:border-white"
                />
              </label>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-sky-50 text-[#1b3268] font-black text-[11px] flex items-center gap-1 cursor-pointer shadow-sm"
              >
                <Play className="w-3 h-3 fill-[#1b3268]" />
                <span>تشغيل</span>
              </button>
            </form>
          </div>

          {/* Season Buttons */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-sky-100/85 font-bold">
              <span>اختيار الموسم:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCustomSeasonCount((c) => Math.max(1, c - 1))}
                  className="p-1 rounded glass-pill glass-pill-hover text-white cursor-pointer"
                  title="تقليل أزرار المواسم"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSeasonCount((c) => Math.min(20, c + 1))}
                  className="p-1 rounded glass-pill glass-pill-hover text-white cursor-pointer"
                  title="إضافة موسم آخر"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {quickSeasons.map((s) => {
                const active = s === safeSeason;
                return (
                  <button
                    key={`ns-season-${s}`}
                    type="button"
                    onClick={() => {
                      onChangeSeason(s);
                      onChangeEpisode(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#1b3268] border-white shadow'
                        : 'glass-pill glass-pill-hover text-white'
                    }`}
                  >
                    الموسم {s}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Episode Buttons */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-sky-100/85 font-bold">
              <span>اختيار الحلقة (الموسم {safeSeason}):</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCustomEpisodeCount((c) => Math.max(1, c - 4))}
                  className="p-1 rounded glass-pill glass-pill-hover text-white cursor-pointer"
                  title="تقليل أزرار الحلقات"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setCustomEpisodeCount((c) => Math.min(40, c + 4))}
                  className="p-1 rounded glass-pill glass-pill-hover text-white cursor-pointer"
                  title="إظهار حلقات إضافية"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-12 gap-1.5">
              {quickEpisodes.map((epNum) => {
                const active = epNum === safeEpisode;
                return (
                  <button
                    key={`ns-ep-${epNum}`}
                    type="button"
                    onClick={() => onChangeEpisode(epNum)}
                    className={`py-2 rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer border tabular-nums ${
                      active
                        ? 'bg-white text-[#1b3268] border-white shadow'
                        : 'glass-pill glass-pill-hover text-white'
                    }`}
                  >
                    {epNum}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
