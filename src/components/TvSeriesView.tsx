import React, { useState, useEffect } from 'react';
import {
  Clapperboard,
  Play,
  Clock,
  Layers,
  ChevronLeft,
  Search,
  Star,
  CheckCircle2,
  ShieldCheck,
  Plus,
  MonitorPlay,
  Globe,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { DubSeries, DubEpisode } from '../data/mockData';
import { getCustomEpisodeSource, SOURCES_UPDATED_EVENT } from '../utils/videoSource';
import {
  CUSTOM_WORKS_UPDATED_EVENT,
  getCustomWorksSyncStatus,
  syncCustomWorksFromCloud,
} from '../utils/customWorks';
import {
  CATALOG_OVERRIDES_UPDATED_EVENT,
  getEffectiveWorksByCategory,
  syncCatalogOverridesFromCloud,
} from '../utils/catalogOverrides';
import { NexstreamTvSection } from './NexstreamTvSection';
import { TmdbTrendingTvSection } from './TmdbTrendingTvSection';
import {
  isEpisodeAvailableForWatch,
  isEpisodePlayableViaNexstream,
} from '../config/nexstream';

interface TvSeriesViewProps {
  onSelectSeries: (series: DubSeries) => void;
  onPlayEpisode: (episode: DubEpisode, series: DubSeries) => void;
  onOpenAdmin: () => void;
  isOwnerAdmin?: boolean;
  onOpenCreateWork?: () => void;
}

export const TvSeriesView: React.FC<TvSeriesViewProps> = ({
  onSelectSeries,
  onPlayEpisode,
  onOpenAdmin,
  isOwnerAdmin = false,
  onOpenCreateWork,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [selectedSeasonIdx, setSelectedSeasonIdx] = useState<number>(0);
  const [inlineSeason, setInlineSeason] = useState<number>(1);
  const [inlineEpisode, setInlineEpisode] = useState<number>(1);
  const [showNexstreamInline, setShowNexstreamInline] = useState<boolean>(true);
  const [, setVersionTick] = useState<number>(0);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);

  useEffect(() => {
    const onUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, onUpdate);
    window.addEventListener(CUSTOM_WORKS_UPDATED_EVENT, onUpdate);
    window.addEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, onUpdate);

    // Ensure TV view always reconciles with the unified cloud/cache source when opened directly.
    const currentStatus = getCustomWorksSyncStatus();
    if (currentStatus.state === 'idle') {
      void syncCustomWorksFromCloud();
      void syncCatalogOverridesFromCloud();
    }

    return () => {
      window.removeEventListener(SOURCES_UPDATED_EVENT, onUpdate);
      window.removeEventListener(CUSTOM_WORKS_UPDATED_EVENT, onUpdate);
      window.removeEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, onUpdate);
    };
  }, []);

  const handleRetrySync = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    try {
      await Promise.all([
        syncCustomWorksFromCloud({ forceRefresh: true }),
        syncCatalogOverridesFromCloud({ forceRefresh: true }),
      ]);
    } finally {
      setIsRetrying(false);
    }
  };

  const allTvWorks = getEffectiveWorksByCategory('tv');
  const syncStatus = getCustomWorksSyncStatus();
  const hasSyncWarning =
    syncStatus.state === 'quota_exceeded' ||
    syncStatus.state === 'permission_denied' ||
    syncStatus.state === 'timeout' ||
    syncStatus.state === 'offline' ||
    syncStatus.state === 'stale_cache' ||
    syncStatus.state === 'error';

  const diagnosticTitle = (() => {
    switch (syncStatus.state) {
      case 'loading':
        return 'جاري تحميل المسلسلات التلفزيونية...';
      case 'quota_exceeded':
        return 'تم بلوغ حد القراءة اليومي لقاعدة البيانات مؤقتاً';
      case 'permission_denied':
        return 'تعذّر قراءة المسلسلات بسبب صلاحيات الوصول';
      case 'timeout':
        return 'تأخرت استجابة قاعدة البيانات';
      case 'offline':
        return 'تعذّر الاتصال بقاعدة البيانات حالياً';
      case 'stale_cache':
        return 'يتم عرض آخر نسخة محفوظة محلياً';
      case 'empty_cloud':
        return syncStatus.totalCount > 0
          ? 'لا توجد مسلسلات تحت تصنيف المسلسلات (tv)'
          : 'لم تُنشر مسلسلات في قاعدة البيانات بعد';
      case 'error':
        return 'تعذّر تحديث قائمة المسلسلات';
      default:
        return 'قسم المسلسلات التلفزيونية جاهز لإضافة الأعمال';
    }
  })();

  const diagnosticDetail = (() => {
    if (syncStatus.messageAr) return syncStatus.messageAr;
    return 'لم تُضف مسلسلات تلفزيونية بعد. إذا كانت تظهر في المعاينة ولا تظهر هنا، فتأكد من نشر آخر نسخة ومن حفظ المسلسلات ضمن السحابة وليس محلياً فقط.';
  })();

  const diagnosticBadgeLabel = (() => {
    switch (syncStatus.state) {
      case 'quota_exceeded':
        return 'حد القراءة اليومي';
      case 'permission_denied':
        return 'صلاحيات القراءة';
      case 'timeout':
        return 'مهلة الاتصال';
      case 'offline':
        return 'انقطاع اتصال';
      case 'stale_cache':
        return 'كاش محلي';
      case 'empty_cloud':
        return 'تباين نسخة/تصنيف';
      case 'loading':
        return 'جاري المزامنة';
      case 'error':
        return 'خطأ مؤقت';
      default:
        return '';
    }
  })();

  if (allTvWorks.length === 0) {
    return (
      <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8 py-6 sm:py-10 space-y-8 overflow-x-hidden" dir="rtl">
        <div className="rounded-[26px] glass-window p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-bold text-white mb-1">
            <MonitorPlay className="w-4 h-4 shrink-0" />
            <span>قسم المسلسلات التلفزيونية العالمية والمترجمة</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-white mt-1 drop-shadow-sm">
            المسلسلات التلفزيونية
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl leading-relaxed">
            قسم مخصص للمسلسلات التلفزيونية والدرامية والملحمية مرتباً حسب المواسم والحلقات.
          </p>
        </div>

        <div className="rounded-[28px] glass-azure-panel p-6 sm:p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-white/22 border border-white/40 flex items-center justify-center mx-auto text-white">
            {syncStatus.state === 'loading' || isRetrying ? (
              <RefreshCw className="w-8 h-8 animate-spin" />
            ) : hasSyncWarning ? (
              <AlertCircle className="w-8 h-8" />
            ) : (
              <Clapperboard className="w-8 h-8" />
            )}
          </div>

          {diagnosticBadgeLabel && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill text-[11px] font-bold text-white whitespace-nowrap shrink-0">
              <span>{diagnosticBadgeLabel}</span>
            </div>
          )}

          <h2 className="text-xl sm:text-2xl font-black text-white">
            {diagnosticTitle}
          </h2>
          <p className="text-xs sm:text-sm text-white/90 max-w-xl mx-auto leading-relaxed">
            {diagnosticDetail}
          </p>

          {(syncStatus.state === 'empty_cloud' || syncStatus.state === 'idle') && (
            <p className="text-[11px] sm:text-xs text-sky-100/90 max-w-lg mx-auto leading-relaxed">
              تلميح سريع: تأكد من إعادة نشر آخر نسخة للموقع، ومن أن الأعمال المضافة محفوظة داخل تصنيف «مسلسلات» وليست في كاش المتصفح المحلي فقط.
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isRetrying || syncStatus.state === 'loading'}
              onClick={() => void handleRetrySync()}
              className="px-5 py-2.5 bg-white hover:bg-blue-50 disabled:opacity-60 text-[#1b3268] rounded-full text-xs font-black inline-flex items-center gap-2 cursor-pointer shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isRetrying || syncStatus.state === 'loading' ? 'animate-spin' : ''}`} />
              <span>{isRetrying ? 'جاري إعادة المحاولة...' : 'إعادة المحاولة الآن'}</span>
            </button>

            {isOwnerAdmin && (
              <>
                {onOpenCreateWork && (
                  <button
                    onClick={onOpenCreateWork}
                    className="px-5 py-2.5 glass-pill glass-pill-hover text-white rounded-full text-xs font-black inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة مسلسل تلفزيوني جديد</span>
                  </button>
                )}
                <button
                  onClick={onOpenAdmin}
                  className="px-5 py-2.5 glass-pill glass-pill-hover text-white rounded-full text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>فتح لوحة المشرف</span>
                </button>
              </>
            )}
          </div>
        </div>

        <TmdbTrendingTvSection />
      </div>
    );
  }

  const activeSeries =
    allTvWorks.find((s) => s.id === selectedSeriesId) || allTvWorks[0];

  const currentSeason =
    activeSeries.seasons && activeSeries.seasons.length > 0
      ? activeSeries.seasons[Math.min(selectedSeasonIdx, activeSeries.seasons.length - 1)]
      : null;

  const displayedEpisodes = currentSeason?.episodes || activeSeries.episodes || [];
  const hasDefinedEpisodes = displayedEpisodes.length > 0;
  const activeInlineSeasonNumber = hasDefinedEpisodes
    ? currentSeason?.seasonNumber || inlineSeason
    : inlineSeason;
  const activeInlineEpisodeObj = hasDefinedEpisodes
    ? displayedEpisodes.find((e) => e.episodeNumber === inlineEpisode) || displayedEpisodes[0]
    : null;
  const activeInlineEpisodeNumber = activeInlineEpisodeObj
    ? activeInlineEpisodeObj.episodeNumber
    : inlineEpisode;
  const activeInlineHasDrive = Boolean(
    activeInlineEpisodeObj &&
      (getCustomEpisodeSource(activeInlineEpisodeObj.id)?.driveLink ||
        getCustomEpisodeSource(activeInlineEpisodeObj.id)?.videoUrl)
  );

  const firstPlayableEpisode =
    displayedEpisodes.find((e) =>
      isEpisodeAvailableForWatch(
        e,
        activeSeries,
        activeSeries.tmdbId,
        currentSeason?.seasonNumber || 1
      )
    ) || displayedEpisodes[0];

  const handleSelectSeries = (seriesId: string, scrollTop = false) => {
    setSelectedSeriesId(seriesId);
    setSelectedSeasonIdx(0);
    setInlineSeason(1);
    setInlineEpisode(1);
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleScrollToNexstream = () => {
    setShowNexstreamInline(true);
    window.setTimeout(() => {
      document
        .getElementById('nexstream-tv-player')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const availableGenres = Array.from(
    new Set(allTvWorks.flatMap((w) => w.genres || []).filter(Boolean))
  );

  const filteredSeries = allTvWorks.filter((series) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      series.title.toLowerCase().includes(q) ||
      series.originalTitle.toLowerCase().includes(q) ||
      series.genres.some((g) => g.toLowerCase().includes(q));
    const matchesGenre =
      selectedGenre === 'all' || series.genres.some((g) => g.includes(selectedGenre));
    return matchesSearch && matchesGenre;
  });

  return (
    <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8 py-6 sm:py-10 space-y-8 overflow-x-hidden" dir="rtl">
      {/* Header */}
      <div className="rounded-[26px] glass-window p-5 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white mb-1">
            <MonitorPlay className="w-4 h-4 shrink-0" />
            <span>المسلسلات التلفزيونية العالمية</span>
            <span className="px-2.5 py-0.5 rounded-full glass-pill text-[10px] whitespace-nowrap shrink-0 tabular-nums">
              {allTvWorks.length} {allTvWorks.length === 1 ? 'مسلسل' : 'مسلسلات'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-white mt-1 drop-shadow-sm">
            المسلسلات التلفزيونية
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl leading-relaxed">
            تصفح أقوى المسلسلات التلفزيونية والدرامية بكامل مواسمها وحلقاتها عبر NexStream وGoogle Drive.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-white/85 absolute top-1/2 right-3.5 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ابحث في المسلسلات..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full glass-pill text-white placeholder:text-white/75 text-xs rounded-full py-2.5 pr-10 pl-4 focus:outline-none focus:border-white/70 transition-colors"
            />
          </div>

          {isOwnerAdmin && (
            <button
              onClick={onOpenAdmin}
              className="px-4 py-2.5 glass-pill glass-pill-hover text-white rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>إدارة المسلسلات</span>
            </button>
          )}
        </div>
      </div>

      {/* Non-intrusive Cache / Sync Status Banner when series are already displayed */}
      {hasSyncWarning && (
        <div className="rounded-2xl glass-pill px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-white">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-sky-100" />
            <span className="font-bold leading-relaxed">{diagnosticDetail}</span>
          </div>
          <button
            type="button"
            disabled={isRetrying}
            onClick={() => void handleRetrySync()}
            className="px-3.5 py-1.5 rounded-full bg-white hover:bg-sky-50 disabled:opacity-60 text-[#1b3268] font-black text-[11px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'جاري التحديث...' : 'إعادة المحاولة'}</span>
          </button>
        </div>
      )}

      {/* Genre Filters */}
      {availableGenres.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            onClick={() => setSelectedGenre('all')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
              selectedGenre === 'all'
                ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                : 'glass-pill text-white hover:bg-white/25'
            }`}
          >
            جميع التصنيفات
          </button>
          {availableGenres.map((genre) => (
            <button
              key={genre}
              onClick={() => setSelectedGenre(genre)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                selectedGenre === genre
                  ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                  : 'glass-pill text-white hover:bg-white/25'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>
      )}

      {/* Quick Series Switcher */}
      {allTvWorks.length > 1 && (
        <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {allTvWorks.map((series) => {
            const isSelected = activeSeries.id === series.id;
            return (
              <button
                key={series.id}
                onClick={() => handleSelectSeries(series.id)}
                className={`px-4 py-2 rounded-full font-bold text-xs transition-all cursor-pointer flex items-center gap-2 shrink-0 whitespace-nowrap border ${
                  isSelected
                    ? 'bg-white text-[#2e58b8] border-white shadow-sm font-black'
                    : 'glass-pill glass-pill-hover text-white'
                }`}
              >
                <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                <span>{series.title}</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0 ${
                    isSelected ? 'bg-[#e6effc] text-[#2e58b8]' : 'bg-white/20 text-white'
                  }`}
                >
                  {series.episodesCount} حلقة
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Featured TV Showcase */}
      <div className="relative rounded-[28px] overflow-hidden glass-window p-5 sm:p-8">
        <div className="relative z-10 flex flex-col lg:flex-row items-center lg:items-start gap-6 sm:gap-8">
          <div
            onClick={() => onSelectSeries(activeSeries)}
            className="w-44 sm:w-56 aspect-[2/3] rounded-[22px] overflow-hidden shrink-0 shadow-lg border-2 border-white/55 cursor-pointer group bg-white/20 relative"
          >
            <img
              src={activeSeries.coverImage}
              alt={activeSeries.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/65 via-transparent to-transparent" />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#162b63]/20">
              <div className="w-14 h-14 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shadow-2xl">
                <Play className="w-6 h-6 fill-[#2e58b8] translate-x-0.5" />
              </div>
            </div>
          </div>

          <div className="flex-1 text-right flex flex-col justify-between space-y-4 min-w-0">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-white mb-2">
                <span className="font-bold px-3 py-0.5 rounded-full bg-white text-[#2e58b8] whitespace-nowrap shrink-0">
                  {activeSeries.genres[0]}
                </span>
                <span className="px-3 py-0.5 rounded-full glass-pill text-amber-200 font-bold flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-200" />
                  <span>{activeSeries.rating}</span>
                </span>
                <span className="px-3 py-0.5 rounded-full glass-pill text-white tabular-nums whitespace-nowrap shrink-0">
                  {activeSeries.seasons.length} {activeSeries.seasons.length === 1 ? 'موسم' : 'مواسم'} · {activeSeries.episodesCount} حلقة
                </span>
                <span className="text-white/85 whitespace-nowrap shrink-0">{activeSeries.dubStudio}</span>
              </div>

              <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight mb-1 drop-shadow-sm">
                {activeSeries.title}
              </h2>
              {activeSeries.originalTitle &&
                activeSeries.originalTitle.trim() !== activeSeries.title.trim() && (
                  <p className="text-xs sm:text-sm font-mono text-white/85 mb-3" dir="ltr">
                    {activeSeries.originalTitle}
                  </p>
                )}

              <p className="text-xs sm:text-sm text-white/95 leading-relaxed max-w-3xl mb-4">
                {activeSeries.synopsis}
              </p>

              <div className="text-xs text-white">
                <span className="font-bold ml-1.5">التصنيفات:</span>
                <span className="text-white/90">{activeSeries.genres.join(' · ')}</span>
              </div>
            </div>

            <div className="pt-4 border-t border-white/25 flex flex-wrap items-center gap-2.5">
              {firstPlayableEpisode && (
                <button
                  onClick={() => onPlayEpisode(firstPlayableEpisode, activeSeries)}
                  className="px-5 py-2.5 bg-white hover:bg-blue-50 text-[#1b3268] font-black text-xs sm:text-sm rounded-full shadow-sm flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-[#1b3268]" />
                  <span>مشاهدة الحلقة الأولى</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleScrollToNexstream}
                className="px-5 py-2.5 glass-indigo-panel hover:border-white text-white font-bold text-xs sm:text-sm rounded-full flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Globe className="w-4 h-4" />
                <span>تشغيل عبر NexStream</span>
              </button>

              <button
                onClick={() => onSelectSeries(activeSeries)}
                className="px-5 py-2.5 glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Layers className="w-4 h-4" />
                <span>المواسم والحلقات ({activeSeries.episodesCount})</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Episodes Grid + Inline NexStream */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-white/30 pb-3 gap-3">
          <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 drop-shadow-sm">
            <Layers className="w-5 h-5" />
            <span>
              حلقات {activeSeries.title} {currentSeason ? `- ${currentSeason.title}` : ''}
            </span>
          </h3>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowNexstreamInline((prev) => !prev)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showNexstreamInline
                  ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                  : 'glass-pill glass-pill-hover text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{showNexstreamInline ? 'إخفاء مشغّل NexStream' : 'تشغيل مباشر عبر NexStream'}</span>
            </button>
            <span className="text-xs font-bold text-white/90 tabular-nums whitespace-nowrap shrink-0">
              {displayedEpisodes.length} حلقة معروضة
            </span>
          </div>
        </div>

        {activeSeries.seasons && activeSeries.seasons.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {activeSeries.seasons.map((season, sIdx) => {
              const isSeasonActive = selectedSeasonIdx === sIdx;
              return (
                <button
                  key={season.id}
                  onClick={() => {
                    setSelectedSeasonIdx(sIdx);
                    setInlineSeason(season.seasonNumber || sIdx + 1);
                    setInlineEpisode(1);
                  }}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer flex items-center gap-1.5 border ${
                    isSeasonActive
                      ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                      : 'glass-pill glass-pill-hover text-white'
                  }`}
                >
                  <span>الموسم {season.seasonNumber}</span>
                  <span className="text-[11px] opacity-85 tabular-nums whitespace-nowrap shrink-0">
                    ({season.episodesCount})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {showNexstreamInline && (
          <NexstreamTvSection
            seriesId={activeSeries.id}
            seriesTitle={activeSeries.title}
            seriesOriginalTitle={activeSeries.originalTitle}
            category={activeSeries.category || 'tv'}
            seasonNumber={activeInlineSeasonNumber}
            episodeNumber={activeInlineEpisodeNumber}
            episodeTitle={activeInlineEpisodeObj?.title}
            hasDefinedEpisodes={hasDefinedEpisodes}
            definedSeasonsCount={activeSeries.seasons?.length || 0}
            onChangeSeason={(nextSeason) => {
              setInlineSeason(nextSeason);
              if (activeSeries.seasons && activeSeries.seasons.length > 0) {
                const matchIdx = activeSeries.seasons.findIndex(
                  (s) => s.seasonNumber === nextSeason
                );
                if (matchIdx >= 0) setSelectedSeasonIdx(matchIdx);
              }
            }}
            onChangeEpisode={(nextEp) => setInlineEpisode(nextEp)}
            hasDriveForCurrentEpisode={activeInlineHasDrive}
            onOpenDrivePlayer={
              activeInlineEpisodeObj
                ? () => onPlayEpisode(activeInlineEpisodeObj, activeSeries)
                : undefined
            }
          />
        )}

        {displayedEpisodes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {displayedEpisodes.map((ep) => {
              const custom = getCustomEpisodeSource(ep.id);
              const hasDrive = Boolean(custom?.driveLink);
              const isLoadedInNexstream =
                showNexstreamInline && ep.episodeNumber === activeInlineEpisodeNumber;

              return (
                <div
                  key={ep.id}
                  onClick={() => onPlayEpisode(ep, activeSeries)}
                  className={`group relative rounded-[20px] p-3 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${
                    isLoadedInNexstream
                      ? 'glass-indigo-panel border-white ring-2 ring-white/45'
                      : 'glass-azure-panel hover:border-white'
                  }`}
                >
                  <div>
                    <div className="relative aspect-video rounded-2xl overflow-hidden bg-[#3c73c4]/40 mb-2.5">
                      <img
                        src={ep.thumbnail || activeSeries.coverImage}
                        alt={ep.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/75 via-transparent to-transparent" />
                      <div className="absolute top-2 right-2 bg-white text-[#2e58b8] text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0">
                        الحلقة {ep.episodeNumber}
                      </div>
                      <div className="absolute bottom-2 left-2 text-[10px] font-mono text-white glass-pill px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0">
                        {ep.duration}
                      </div>
                    </div>

                    <h4 className="text-sm font-black text-white line-clamp-1 mb-1">
                      {ep.title}
                    </h4>
                    <p className="text-xs text-white/85 line-clamp-2 leading-relaxed mb-3">
                      {ep.description}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/25 flex items-center justify-between gap-2 text-[11px]">
                    {hasDrive ? (
                      <span className="text-emerald-200 font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Drive</span>
                      </span>
                    ) : isEpisodePlayableViaNexstream(
                        ep,
                        activeSeries,
                        activeSeries.tmdbId,
                        currentSeason?.seasonNumber || 1
                      ) ? (
                      <span className="text-white font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
                        <span>NexStream</span>
                      </span>
                    ) : (
                      <span className="text-amber-200 font-medium flex items-center gap-1 whitespace-nowrap shrink-0">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>جاهز للربط</span>
                      </span>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInlineSeason(currentSeason?.seasonNumber || 1);
                          setInlineEpisode(ep.episodeNumber);
                          handleScrollToNexstream();
                        }}
                        className="px-2 py-0.5 rounded-full glass-pill hover:bg-white/30 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        title="تشغيل مباشر في مشغّل NexStream"
                      >
                        <Globe className="w-2.5 h-2.5" />
                        <span>NexStream</span>
                      </button>

                      <span className="text-white font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0">
                        <span>تشغيل</span>
                        <ChevronLeft className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Catalog Grid */}
      <div className="space-y-5 pt-4 border-t border-white/30">
        <div className="flex items-center justify-between pb-2">
          <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 drop-shadow-sm">
            <MonitorPlay className="w-5 h-5" />
            <span>قائمة المسلسلات التلفزيونية</span>
          </h3>
          <span className="text-xs font-bold text-white/90 tabular-nums whitespace-nowrap shrink-0">
            {filteredSeries.length} أعمال
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredSeries.map((series) => {
            const isCurrentlySelected = activeSeries.id === series.id;
            return (
              <div
                key={series.id}
                onClick={() => handleSelectSeries(series.id, true)}
                className={`group relative rounded-[24px] overflow-hidden p-3.5 flex flex-col justify-between transition-all duration-200 cursor-pointer ${
                  isCurrentlySelected
                    ? 'glass-indigo-panel border-white ring-2 ring-white/50'
                    : 'glass-card-surface hover:border-white hover:-translate-y-0.5'
                }`}
              >
                <div>
                  <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-[#3c73c4]/40 mb-3">
                    <img
                      src={series.coverImage}
                      alt={series.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/75 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 right-2.5 text-[10px] font-bold text-white glass-pill px-2.5 py-0.5 rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums">
                      <span>{series.seasons.length} مواسم</span>
                      <span aria-hidden="true">·</span>
                      <span>{series.episodesCount} حلقة</span>
                    </div>
                  </div>

                  <h4 className="text-base font-black text-white line-clamp-1 mb-1">
                    {series.title}
                  </h4>
                  <p className="text-xs text-white/85 line-clamp-2 leading-relaxed mb-3">
                    {series.synopsis}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-white/25 flex items-center justify-between text-xs gap-2">
                  <span className="text-white/85 text-[11px] truncate">
                    {series.genres.slice(0, 2).join(' · ')}
                  </span>
                  <span className="text-white font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0">
                    <span>تصفح الحلقات</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <TmdbTrendingTvSection />
    </div>
  );
};
