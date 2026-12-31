import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Heart,
  Lock,
  ChevronLeft,
  ChevronRight,
  X,
  Clock,
  CheckCircle2,
  Film,
  Layers,
  Users,
  Calendar,
  BookOpen,
  Sparkles,
} from 'lucide-react';
import { DubSeries, DubSeason, DubEpisode } from '../data/mockData.ts';
import { SOURCES_UPDATED_EVENT } from '../utils/videoSource';
import {
  hasSavedEpisodeDriveOrVideo,
  isEpisodeAvailableForWatch,
  isEpisodePlayableViaNexstream,
} from '../config/nexstream';
import { isEpisodeDetectedAsMerged } from '../utils/catalogOverrides';
import { useFavorites } from '../utils/favorites';
import {
  fetchTmdbEnrichmentForWork,
  resolveEnrichedEpisodeDetails,
  TmdbWorkEnrichment,
} from '../utils/tmdbMetadata';

interface DubSeriesDetailModalProps {
  series: DubSeries;
  onClose: () => void;
  onPlayEpisode: (episode: DubEpisode, series: DubSeries) => void;
  onStartWatchParty?: (episode: DubEpisode, series: DubSeries, seasonNumber: number) => void;
}

export const DubSeriesDetailModal: React.FC<DubSeriesDetailModalProps> = ({
  series,
  onClose,
  onPlayEpisode,
  onStartWatchParty,
}) => {
  const [selectedSeasonIndex, setSelectedSeasonIndex] = useState<number>(0);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [tmdbEnrichment, setTmdbEnrichment] = useState<TmdbWorkEnrichment | null>(null);
  const [tmdbLoading, setTmdbLoading] = useState<boolean>(false);
  const [, setVersionTick] = useState<number>(0);
  const { isFavorite, toggleFavorite } = useFavorites();

  const preWatchPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(SOURCES_UPDATED_EVENT, handleUpdate);
  }, []);

  useEffect(() => {
    setSelectedSeasonIndex(0);
    setSelectedEpisodeId(null);
    setTmdbEnrichment(null);
  }, [series.id]);

  const isTmdbSynthesizedWork = series.id.startsWith('tmdb-');
  const effectiveSeasons: DubSeason[] = React.useMemo(() => {
    const baseSeasons = Array.isArray(series.seasons) ? series.seasons : [];
    const targetSeasonCount =
      isTmdbSynthesizedWork &&
      series.category !== 'movie' &&
      tmdbEnrichment?.found &&
      tmdbEnrichment.seasonsCount &&
      tmdbEnrichment.seasonsCount > baseSeasons.length
        ? Math.min(40, tmdbEnrichment.seasonsCount)
        : Math.max(1, baseSeasons.length);

    return Array.from({ length: targetSeasonCount }, (_, idx) => {
      const sNum = idx + 1;
      const existing = baseSeasons.find((s) => s.seasonNumber === sNum) || baseSeasons[idx];
      const enrichedEpsForSeason =
        isTmdbSynthesizedWork &&
        tmdbEnrichment?.found &&
        Array.isArray(tmdbEnrichment.episodes) &&
        tmdbEnrichment.episodes.length > 0 &&
        tmdbEnrichment.episodes.some((ep) => ep.seasonNumber === sNum)
          ? tmdbEnrichment.episodes
              .filter((ep) => ep.seasonNumber === sNum)
              .map((ep): DubEpisode => ({
                id: `${series.id}-s${sNum}e${ep.episodeNumber}`,
                episodeNumber: ep.episodeNumber,
                title: ep.name || `الحلقة ${ep.episodeNumber}`,
                duration: ep.durationText || (series.category === 'movie' ? 'فيلم كامل' : '45:00'),
                thumbnail: ep.stillUrl || series.bannerImage || series.coverImage,
                videoUrl: '',
                dubStudio: series.dubStudio || 'TMDB · NexStream HD',
                voiceActors: (ep.guestStars || []).map((g) => g.name).filter(Boolean),
                releaseDate: ep.airDate || '',
                description: ep.overview || series.synopsis || '',
              }))
          : null;

      if (enrichedEpsForSeason && enrichedEpsForSeason.length > 0) {
        return {
          id: existing?.id || `${series.id}-s${sNum}`,
          seasonNumber: sNum,
          title: existing?.title || `الموسم ${sNum}`,
          episodesCount: enrichedEpsForSeason.length,
          episodes: enrichedEpsForSeason,
        };
      }

      if (existing) return existing;

      return {
        id: `${series.id}-s${sNum}`,
        seasonNumber: sNum,
        title: `الموسم ${sNum}`,
        episodesCount: 1,
        episodes: [
          {
            id: `${series.id}-s${sNum}e1`,
            episodeNumber: 1,
            title: 'الحلقة 1',
            duration: '45:00',
            thumbnail: series.bannerImage || series.coverImage,
            videoUrl: '',
            dubStudio: series.dubStudio || 'TMDB · NexStream HD',
            voiceActors: [],
            releaseDate: '',
            description: series.synopsis || '',
          },
        ],
      };
    });
  }, [series, isTmdbSynthesizedWork, tmdbEnrichment]);

  const activeSeason: DubSeason =
    effectiveSeasons[selectedSeasonIndex] || effectiveSeasons[0];
  const favorited = isFavorite(series.id);

  // Automatic TMDB enrichment for series cast & active season episodes
  useEffect(() => {
    let cancelled = false;
    const seasonNum = activeSeason?.seasonNumber || 1;
    setTmdbLoading(true);
    void fetchTmdbEnrichmentForWork(series, seasonNum)
      .then((data) => {
        if (!cancelled && data?.found) {
          setTmdbEnrichment(data);
        }
      })
      .finally(() => {
        if (!cancelled) setTmdbLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [series.id, series.tmdbId, series.title, series.originalTitle, series.category, activeSeason?.seasonNumber]);

  const resolvedTmdbId = tmdbEnrichment?.tmdbId || series.tmdbId || undefined;
  const seriesWithTmdb: DubSeries = React.useMemo(
    () => ({
      ...series,
      ...(resolvedTmdbId ? { tmdbId: resolvedTmdbId } : {}),
      seasons: effectiveSeasons,
      episodes:
        effectiveSeasons.flatMap((s) => s.episodes || []).length > 0
          ? effectiveSeasons.flatMap((s) => s.episodes || [])
          : series.episodes,
      episodesCount:
        activeSeason?.episodes?.length ||
        series.episodesCount ||
        1,
    }),
    [series, resolvedTmdbId, effectiveSeasons, activeSeason?.episodes?.length]
  );

  const isEpisodeAvailable = (ep: DubEpisode) =>
    isEpisodeAvailableForWatch(
      ep,
      seriesWithTmdb,
      resolvedTmdbId,
      activeSeason?.seasonNumber || 1
    );

  // Enrich an episode object before sending to player so player also shows TMDB cast & description
  const buildEnrichedPlayableEpisode = (ep: DubEpisode): DubEpisode => {
    const resolved = resolveEnrichedEpisodeDetails(ep, series, tmdbEnrichment, true);
    return {
      ...ep,
      title: resolved.title,
      description: resolved.description,
      thumbnail: resolved.thumbnail,
      duration: resolved.duration,
      releaseDate: resolved.releaseDate || ep.releaseDate,
      voiceActors:
        resolved.voiceActorNames.length > 0 ? resolved.voiceActorNames : ep.voiceActors,
    };
  };

  const seasonEpisodes = activeSeason?.episodes || [];
  const firstPlayableEpisode =
    seasonEpisodes.find(isEpisodeAvailable) || seasonEpisodes[0] || null;

  const inspectedEpisode =
    seasonEpisodes.find((e) => e.id === selectedEpisodeId) || firstPlayableEpisode;

  const inspectedIndex = inspectedEpisode
    ? seasonEpisodes.findIndex((e) => e.id === inspectedEpisode.id)
    : -1;
  const prevInspectedEp = inspectedIndex > 0 ? seasonEpisodes[inspectedIndex - 1] : null;
  const nextInspectedEp =
    inspectedIndex >= 0 && inspectedIndex < seasonEpisodes.length - 1
      ? seasonEpisodes[inspectedIndex + 1]
      : null;

  const inspectedResolved = inspectedEpisode
    ? resolveEnrichedEpisodeDetails(inspectedEpisode, series, tmdbEnrichment, true)
    : null;

  const previewEpisodes = seasonEpisodes.slice(0, 6);
  const seriesCast = tmdbEnrichment?.cast || [];
  const heroBackdrop = tmdbEnrichment?.backdropUrl || series.bannerImage || series.coverImage;
  const displaySynopsis =
    series.synopsis || tmdbEnrichment?.overview || '';

  const handleInspectEpisode = (ep: DubEpisode) => {
    setSelectedEpisodeId(ep.id);
    setTimeout(() => {
      preWatchPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#122d68]/65 p-2 sm:p-5 backdrop-blur-2xl overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      {/* Full-viewport soft ambient artwork aura behind frosted frame */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <img
          src={series.coverImage || heroBackdrop}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover scale-125 blur-3xl opacity-30"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1d4894]/70 via-[#2b68c0]/65 to-[#17397c]/85" />
      </div>

      {/* Sky-Blue Frosted-Glass Container */}
      <div
        className="relative w-full max-w-6xl rounded-3xl overflow-hidden glass-modal-panel my-auto flex flex-col max-h-[93dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrollable Content Shell */}
        <div className="overflow-y-auto flex-1">
          {/* Top Frost Stage (Full-bleed visual showcase with sky-blue glass depth) */}
          <div className="relative overflow-hidden border-b border-white/25">
            {/* Background visual layers inside Hero Frost matching series lighting */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <img
                src={series.coverImage || heroBackdrop}
                alt=""
                aria-hidden="true"
                className="w-full h-full object-cover scale-125 blur-3xl opacity-45 saturate-125"
                referrerPolicy="no-referrer"
              />
              <div
                className="absolute inset-y-0 left-0 w-full lg:w-[72%] overflow-hidden"
                style={{
                  maskImage:
                    'radial-gradient(ellipse 82% 90% at 32% 45%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.68) 55%, rgba(0,0,0,0) 94%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 82% 90% at 32% 45%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.68) 55%, rgba(0,0,0,0) 94%)',
                }}
              >
                <img
                  src={heroBackdrop}
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-cover object-[center_22%] opacity-65"
                  referrerPolicy="no-referrer"
                />
              </div>
              {/* Luminous blue glass contrast scrims */}
              <div className="absolute inset-0 bg-gradient-to-l from-[#1a3e88]/90 via-[#214ea0]/58 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1e4696] via-[#214fa3]/32 to-white/[0.08]" />
            </div>

            {/* Minimal Frosted Top Header inside Detail View */}
            <div className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-8 py-4 border-b border-white/20 bg-white/[0.08] backdrop-blur-md">
              <div className="flex items-center gap-3 text-xs text-white/90 font-medium truncate">
                <Film className="w-4 h-4 text-sky-200 shrink-0" />
                <span className="truncate">{series.dubStudio}</span>
                {tmdbEnrichment?.found && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold text-white bg-white/15 border border-white/30 px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
                    <Sparkles className="w-3 h-3 text-sky-200" />
                    <span>
                      متزامن:{' '}
                      {(tmdbEnrichment.sourcesUsed || ['tmdb'])
                        .map((s) =>
                          s === 'tmdb'
                            ? 'TMDB'
                            : s === 'omdb'
                            ? 'IMDb'
                            : s === 'jikan'
                            ? 'AniList / MAL'
                            : s === 'kitsu'
                            ? 'Kitsu'
                            : 'TVmaze'
                        )
                        .join(' + ')}
                    </span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-1.5 rounded-full glass-pill glass-pill-hover text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                aria-label="إغلاق النافذة"
              >
                <X className="w-4 h-4" />
                <span>إغلاق</span>
              </button>
            </div>

            {/* Frosted Hero Content */}
            <div className="relative z-10 px-5 sm:px-8 py-6 sm:py-8">
              <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-6 lg:gap-10">
                {/* Right Column (RTL): Giant Title, Unboxed Metadata, Synopsis & Frosted Buttons */}
                <div className="flex-1 text-right space-y-4 w-full">
                  <div className="space-y-2">
                    <h2 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-tight [text-wrap:balance] drop-shadow">
                      {series.title}
                    </h2>

                    {/* Clean Unboxed Metadata Line (Zero Pills) */}
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-white/80">
                      <span className="font-bold text-sky-100 tabular-nums">
                        ★ {series.rating || tmdbEnrichment?.rating || 9.0}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {effectiveSeasons.length}{' '}
                        {effectiveSeasons.length === 1 ? 'موسم' : 'مواسم'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{seriesWithTmdb.episodesCount} حلقة</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-white/75">
                        {series.genres.slice(0, 3).join('، ')}
                      </span>
                    </div>

                    {series.originalTitle &&
                      series.originalTitle.trim() !== series.title.trim() && (
                        <p className="text-xs font-mono text-white/55" dir="ltr">
                          {series.originalTitle}
                        </p>
                      )}
                    {/* Multi-Source External Ratings Strip (TMDB + IMDb / OMDb + Rotten Tomatoes + AniList/MAL + TVmaze) */}
                    {tmdbEnrichment?.externalRatings &&
                      (tmdbEnrichment.externalRatings.imdb ||
                        tmdbEnrichment.externalRatings.rottenTomatoes ||
                        tmdbEnrichment.externalRatings.metascore ||
                        tmdbEnrichment.externalRatings.malScore ||
                        tmdbEnrichment.externalRatings.kitsuScore ||
                        tmdbEnrichment.externalRatings.tvmazeRating ||
                        tmdbEnrichment.externalRatings.network ||
                        tmdbEnrichment.externalRatings.rated ||
                        (tmdbEnrichment.externalRatings.studios &&
                          tmdbEnrichment.externalRatings.studios.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                          {tmdbEnrichment.externalRatings.imdb && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-white tabular-nums"
                              dir="ltr"
                            >
                              IMDb {tmdbEnrichment.externalRatings.imdb}/10
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.rottenTomatoes && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-white tabular-nums"
                              dir="ltr"
                            >
                              🍅 {tmdbEnrichment.externalRatings.rottenTomatoes}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.metascore && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-white tabular-nums"
                              dir="ltr"
                            >
                              Metascore {tmdbEnrichment.externalRatings.metascore}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.malScore && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-sky-100 tabular-nums"
                              dir="ltr"
                            >
                              AniList/MAL ★ {tmdbEnrichment.externalRatings.malScore}
                              {tmdbEnrichment.externalRatings.malRank
                                ? ` (#${tmdbEnrichment.externalRatings.malRank})`
                                : ''}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.kitsuScore && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-sky-100 tabular-nums"
                              dir="ltr"
                            >
                              Kitsu ★ {tmdbEnrichment.externalRatings.kitsuScore}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.tvmazeRating && (
                            <span
                              className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-sky-100 tabular-nums"
                              dir="ltr"
                            >
                              TVmaze ★ {tmdbEnrichment.externalRatings.tvmazeRating}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.network && (
                            <span className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-sky-50">
                              القناة: {tmdbEnrichment.externalRatings.network}
                            </span>
                          )}
                          {tmdbEnrichment.externalRatings.studios &&
                            tmdbEnrichment.externalRatings.studios.length > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-sky-50">
                                استوديو: {tmdbEnrichment.externalRatings.studios.slice(0, 2).join('، ')}
                              </span>
                            )}
                          {tmdbEnrichment.externalRatings.rated && (
                            <span
                              className="px-2 py-1 rounded-lg bg-white/15 border border-white/30 text-white/90 font-mono"
                              dir="ltr"
                            >
                              {tmdbEnrichment.externalRatings.rated}
                            </span>
                          )}
                        </div>
                      )}
                  </div>

                  <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-2xl">
                    {displaySynopsis}
                  </p>

                  {tmdbEnrichment?.externalRatings?.awards && (
                    <p className="text-[11px] text-sky-100/90 font-medium">
                      الجوائز: {tmdbEnrichment.externalRatings.awards}
                    </p>
                  )}

                  {/* Signature Frosted Pill Buttons (Watch Now & Add to Favorites) */}
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    {firstPlayableEpisode && (
                      <button
                        type="button"
                        onClick={() =>
                          onPlayEpisode(
                            buildEnrichedPlayableEpisode(firstPlayableEpisode),
                            seriesWithTmdb
                          )
                        }
                        className="min-h-[44px] px-6 py-2.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-2.5 shadow-lg transition-all cursor-pointer active:scale-95"
                      >
                        <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                        <span>شاهد الآن</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFavorite(series.id)}
                      className={`min-h-[44px] px-5 py-2.5 rounded-full border backdrop-blur-md font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer active:scale-95 ${
                        favorited
                          ? 'bg-white/30 border-white/75 text-white shadow-md'
                          : 'glass-pill glass-pill-hover text-white'
                      }`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          favorited ? 'fill-white text-white' : 'text-white/90'
                        }`}
                      />
                      <span>{favorited ? 'في المفضلة' : 'أضف إلى المفضلة'}</span>
                    </button>

                    {onStartWatchParty && firstPlayableEpisode && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartWatchParty(
                            buildEnrichedPlayableEpisode(firstPlayableEpisode),
                            seriesWithTmdb,
                            activeSeason?.seasonNumber || 1
                          )
                        }
                        className="min-h-[44px] px-5 py-2.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                        title="إنشاء غرفة Watch Party جديدة لمشاهدة هذا العمل مع أصدقائك"
                      >
                        <Users className="w-4 h-4 text-sky-100" />
                        <span>إنشاء غرفة مشاهدة</span>
                      </button>
                    )}
                  </div>

                  {/* Quick Previews Row ("معاينة الحلقات") */}
                  {previewEpisodes.length > 0 && (
                    <div className="pt-4">
                      <div className="text-xs font-bold text-white/80 mb-2.5">
                        أبرز الحلقات (اضغط لمعاينة التفاصيل قبل التشغيل)
                      </div>
                      <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
                        {previewEpisodes.map((ep) => {
                          const available = isEpisodeAvailable(ep);
                          const resolvedThumb = resolveEnrichedEpisodeDetails(
                            ep,
                            series,
                            tmdbEnrichment,
                            true
                          );
                          const isSelected = inspectedEpisode?.id === ep.id;
                          return (
                            <button
                              key={`preview-${ep.id}`}
                              type="button"
                              onClick={() => handleInspectEpisode(ep)}
                              className={`group relative w-36 sm:w-44 aspect-video rounded-2xl overflow-hidden border backdrop-blur-md shrink-0 cursor-pointer transition-all duration-200 hover:-translate-y-0.5 text-right ${
                                isSelected
                                  ? 'border-white ring-2 ring-white/60 bg-white/20'
                                  : 'border-white/25 hover:border-white/60 bg-white/10'
                              }`}
                            >
                              <img
                                src={resolvedThumb.thumbnail || series.coverImage}
                                alt={resolvedThumb.title}
                                className={`w-full h-full object-cover ${
                                  available
                                    ? 'group-hover:scale-105 transition-transform duration-300'
                                    : 'opacity-75'
                                }`}
                                referrerPolicy="no-referrer"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/85 via-[#1c4490]/20 to-transparent" />

                              {/* Direct Play Trigger on center ring */}
                              <div className="absolute inset-0 flex items-center justify-center">
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onPlayEpisode(buildEnrichedPlayableEpisode(ep), seriesWithTmdb);
                                  }}
                                  title="تشغيل الحلقة مباشرة"
                                  className="w-9 h-9 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] flex items-center justify-center shadow-lg group-hover:scale-110 transition-all"
                                >
                                  {available ? (
                                    <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 text-[#1b3268]" />
                                  )}
                                </span>
                              </div>

                              <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 flex items-center justify-between text-[10px] text-white font-mono">
                                <span className="font-bold tabular-nums whitespace-nowrap shrink-0">
                                  حلقة {ep.episodeNumber}
                                </span>
                                <span className="tabular-nums opacity-90 whitespace-nowrap shrink-0">
                                  {resolvedThumb.duration}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Left Column (RTL): Crisp Framed Artwork Poster */}
                <div className="w-40 sm:w-48 lg:w-56 aspect-[2/3] rounded-2xl overflow-hidden shrink-0 border border-white/35 shadow-xl bg-[#1a3e88]/40">
                  <img
                    src={series.coverImage || series.bannerImage}
                    alt={series.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              {/* Main Series Cast Row (fetched automatically from TMDB) */}
              {seriesCast.length > 0 && (
                <div className="mt-6 pt-5 border-t border-white/15">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-sky-200" />
                      <span>طاقم الممثلين والأداء الصوتي ({seriesCast.length})</span>
                    </h3>
                  </div>
                  <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5">
                    {seriesCast.map((actor) => (
                      <div
                        key={`cast-${actor.id}-${actor.name}`}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-white/12 border border-white/20 backdrop-blur-md shrink-0 max-w-[220px]"
                      >
                        {actor.profileUrl ? (
                          <img
                            src={actor.profileUrl}
                            alt={actor.name}
                            className="w-10 h-10 rounded-full object-cover border border-white/30 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-white/20 border border-white/35 flex items-center justify-center text-xs font-black text-white shrink-0">
                            {actor.name.slice(0, 1)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {actor.name}
                          </div>
                          {actor.character && (
                            <div className="text-[10px] text-sky-100/80 truncate">
                              {actor.character}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Anime Characters & Voice Actors Row (fetched from MyAnimeList / Jikan when available) */}
              {tmdbEnrichment?.animeExtras?.characters &&
                tmdbEnrichment.animeExtras.characters.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-white/10">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs sm:text-sm font-bold text-sky-200 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-sky-300" />
                        <span>
                          الشخصيات ومؤدو الأصوات اليابانيون — MyAnimeList (
                          {tmdbEnrichment.animeExtras.characters.length})
                        </span>
                      </h3>
                    </div>
                    <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5">
                      {tmdbEnrichment.animeExtras.characters.map((ch) => (
                        <div
                          key={`mal-char-${ch.malId}-${ch.name}`}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-sky-500/[0.08] border border-sky-300/20 backdrop-blur-md shrink-0 max-w-[260px]"
                        >
                          {ch.imageUrl ? (
                            <img
                              src={ch.imageUrl}
                              alt={ch.name}
                              className="w-10 h-10 rounded-full object-cover border border-sky-300/40 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-sky-500/25 flex items-center justify-center text-xs font-black text-sky-100 shrink-0">
                              {ch.name.slice(0, 1)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{ch.name}</div>
                            {ch.voiceActorName && (
                              <div className="text-[10px] text-sky-200/80 truncate">
                                أداء: {ch.voiceActorName}
                              </div>
                            )}
                          </div>
                          {ch.voiceActorImage && (
                            <img
                              src={ch.voiceActorImage}
                              alt={ch.voiceActorName || ch.name}
                              className="w-8 h-8 rounded-full object-cover border border-white/25 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          </div>

          {/* Season Switcher, Pre-Watch Episode Inspector & Episodes Grid */}
          <div className="p-5 sm:p-8 space-y-6 bg-[#183d8a]/30">
            {/* Pre-Watch Episode Inspector Stage ("قبل الدخول للحلقة: اسم الحلقة + القصة الصغيرة + الممثلون") */}
            {inspectedEpisode && inspectedResolved && (
              <div
                ref={preWatchPanelRef}
                className="rounded-3xl glass-azure-panel overflow-hidden shadow-xl"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
                  {/* Episode Still Thumbnail */}
                  <div className="lg:col-span-5 relative aspect-video lg:aspect-auto lg:min-h-[260px] bg-[#1a3e88]/40 overflow-hidden">
                    <img
                      src={inspectedResolved.thumbnail || series.coverImage}
                      alt={inspectedResolved.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#163676]/90 via-[#1d4694]/20 to-transparent" />
                    <div className="absolute top-3 right-3 px-3 py-1 rounded-full glass-pill text-[11px] font-bold text-white tabular-nums whitespace-nowrap shrink-0">
                      الحلقة {inspectedEpisode.episodeNumber}
                    </div>
                    {inspectedResolved.duration && (
                      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg glass-pill text-[11px] font-mono text-white tabular-nums whitespace-nowrap shrink-0">
                        {inspectedResolved.duration}
                      </div>
                    )}
                  </div>

                  {/* Episode Full Details Before Watching */}
                  <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100/90">
                          <span className="font-bold text-white whitespace-nowrap shrink-0">
                            {activeSeason?.title}
                          </span>
                          {inspectedResolved.releaseDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-sky-100/85 tabular-nums">
                                <Calendar className="w-3.5 h-3.5 text-sky-200" />
                                <span>{inspectedResolved.releaseDate}</span>
                              </span>
                            </>
                          )}
                          {inspectedResolved.imdbRating && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className="inline-flex items-center gap-1 text-white font-bold tabular-nums"
                                dir="ltr"
                              >
                                IMDb ★ {inspectedResolved.imdbRating}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {isEpisodeAvailable(inspectedEpisode) ? (
                            <span className="text-white font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-sky-200" />
                              <span>متاحة للمشاهدة</span>
                            </span>
                          ) : (
                            <span className="text-sky-100 font-bold inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>جاهزة للربط عبر درايف</span>
                            </span>
                          )}
                        </div>

                        {tmdbLoading && (
                          <span className="text-[11px] text-sky-100 animate-pulse">
                            جاري جلب بيانات الحلقة...
                          </span>
                        )}
                      </div>

                      {/* Episode Title */}
                      <div>
                        <h3 className="text-xl sm:text-2xl font-black text-white leading-snug">
                          {inspectedResolved.title}
                        </h3>
                        {inspectedResolved.secondaryTitle && (
                          <p className="text-xs text-sky-100/75 font-mono mt-0.5" dir="ltr">
                            {inspectedResolved.secondaryTitle}
                          </p>
                        )}
                      </div>

                      {/* Episode Small Story ("القصة الصغيرة") */}
                      <div className="p-3.5 rounded-2xl bg-white/10 border border-white/20 space-y-1.5">
                        <div className="text-[11px] font-bold text-sky-100 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>القصة الصغيرة</span>
                        </div>
                        <p className="text-xs sm:text-sm text-white/95 leading-relaxed">
                          {inspectedResolved.description}
                        </p>
                        {inspectedResolved.secondaryDescription && (
                          <p className="text-[11px] text-sky-100/75 leading-relaxed pt-1 border-t border-white/15">
                            {inspectedResolved.secondaryDescription}
                          </p>
                        )}
                      </div>

                      {/* Episode Cast & Actors Before Entering Episode */}
                      {(inspectedResolved.castMembers.length > 0 ||
                        inspectedResolved.voiceActorNames.length > 0) && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold text-white/90 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-sky-200" />
                            <span>
                              الممثلون المشاركون ({
                                inspectedResolved.castMembers.length ||
                                inspectedResolved.voiceActorNames.length
                              })
                            </span>
                          </div>

                          {inspectedResolved.castMembers.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {inspectedResolved.castMembers.slice(0, 8).map((actor) => (
                                <div
                                  key={`ep-actor-${actor.id}-${actor.name}`}
                                  className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/12 border border-white/20"
                                >
                                  {actor.profileUrl ? (
                                    <img
                                      src={actor.profileUrl}
                                      alt={actor.name}
                                      className="w-6 h-6 rounded-full object-cover shrink-0"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                                      {actor.name.slice(0, 1)}
                                    </span>
                                  )}
                                  <div className="text-[11px] leading-tight">
                                    <span className="font-bold text-white">{actor.name}</span>
                                    {actor.character && (
                                      <span className="text-sky-100/75 mr-1">
                                        ({actor.character})
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {inspectedResolved.voiceActorNames.map((actorName, i) => (
                                <span
                                  key={i}
                                  className="px-2.5 py-1 rounded-xl bg-white/12 border border-white/20 text-[11px] text-white/95"
                                >
                                  {actorName}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Row: Watch Episode Now + Prev/Next Inspection */}
                    <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onPlayEpisode(buildEnrichedPlayableEpisode(inspectedEpisode), seriesWithTmdb)
                        }
                        className="min-h-[44px] px-6 py-2.5 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95"
                      >
                        <Play className="w-4 h-4 fill-[#1b3268]" />
                        <span>
                          {isEpisodeAvailable(inspectedEpisode)
                            ? 'دخول ومشاهدة الحلقة الآن'
                            : 'فتح صفحة الحلقة / ربط درايف'}
                        </span>
                      </button>

                      {onStartWatchParty && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartWatchParty(
                              buildEnrichedPlayableEpisode(inspectedEpisode),
                              seriesWithTmdb,
                              activeSeason?.seasonNumber || 1
                            )
                          }
                          className="min-h-[44px] px-4 py-2.5 rounded-full glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                        >
                          <Users className="w-4 h-4 text-sky-100" />
                          <span>إنشاء غرفة لهذه الحلقة</span>
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        {prevInspectedEp && (
                          <button
                            type="button"
                            onClick={() => setSelectedEpisodeId(prevInspectedEp.id)}
                            className="px-3 py-2 rounded-full glass-pill glass-pill-hover text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                            <span>السابقة</span>
                          </button>
                        )}
                        {nextInspectedEp && (
                          <button
                            type="button"
                            onClick={() => setSelectedEpisodeId(nextInspectedEp.id)}
                            className="px-3 py-2 rounded-full glass-pill glass-pill-hover text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                          >
                            <span>التالية</span>
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Seasons Segmented Control */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-200" />
                  <span>المواسم والحلقات (اضغط لعرض القصة والممثلين)</span>
                </h3>
                {activeSeason && (() => {
                  const availCount = activeSeason.episodes.filter(isEpisodeAvailable).length;
                  const soonCount = activeSeason.episodes.length - availCount;
                  return (
                    <span className="text-xs text-sky-100/85 tabular-nums whitespace-nowrap shrink-0">
                      {availCount} متاحة
                      {soonCount > 0 ? ` · ${soonCount} قريباً` : ''}
                    </span>
                  );
                })()}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {effectiveSeasons.map((season, idx) => {
                  const active = selectedSeasonIndex === idx;
                  return (
                    <button
                      key={season.id}
                      type="button"
                      onClick={() => {
                        setSelectedSeasonIndex(idx);
                        setSelectedEpisodeId(null);
                      }}
                      className={`min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 whitespace-nowrap border backdrop-blur-md ${
                        active
                          ? 'bg-white text-[#1b3268] border-white shadow-lg'
                          : 'glass-pill glass-pill-hover text-white'
                      }`}
                    >
                      <span>{season.title}</span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          active ? 'text-[#2e58b8]' : 'text-sky-100/80'
                        }`}
                      >
                        ({season.episodes.length})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Episodes Grid in Translucent Blue Glass Cards */}
            {activeSeason && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeSeason.episodes.map((ep) => {
                  const available = isEpisodeAvailable(ep);
                  const merged = isEpisodeDetectedAsMerged(ep);
                  const resolvedEp = resolveEnrichedEpisodeDetails(
                    ep,
                    series,
                    tmdbEnrichment,
                    true
                  );
                  const isSelected = inspectedEpisode?.id === ep.id;

                  return (
                    <div
                      key={ep.id}
                      onClick={() => handleInspectEpisode(ep)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleInspectEpisode(ep);
                        }
                      }}
                      className={`group text-right relative rounded-2xl p-3 border backdrop-blur-md transition-all cursor-pointer flex gap-3.5 ${
                        isSelected
                          ? 'bg-white/22 border-white ring-1 ring-white/60 shadow-xl'
                          : available
                          ? 'glass-card-surface hover:bg-white/18 hover:border-white/55'
                          : 'bg-white/10 hover:bg-white/16 border-white/20 opacity-85 hover:opacity-100'
                      }`}
                    >
                      {/* Thumbnail Area (Click center play icon to jump straight to video) */}
                      <div className="relative w-32 sm:w-36 aspect-video rounded-xl overflow-hidden shrink-0 bg-[#1a3e88]/40 border border-white/20">
                        <img
                          src={resolvedEp.thumbnail || series.coverImage}
                          alt={resolvedEp.title}
                          className={`w-full h-full object-cover transition-transform duration-300 ${
                            available ? 'group-hover:scale-105' : 'opacity-80'
                          }`}
                          referrerPolicy="no-referrer"
                        />

                        <div className="absolute bottom-1.5 left-1.5 glass-pill text-white font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0">
                          {resolvedEp.duration}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayEpisode(buildEnrichedPlayableEpisode(ep), seriesWithTmdb);
                          }}
                          title="تشغيل الحلقة مباشرة"
                          aria-label={`تشغيل ${resolvedEp.title}`}
                          className="absolute inset-0 flex items-center justify-center bg-[#14306e]/25 hover:bg-[#14306e]/40 transition-colors cursor-pointer"
                        >
                          {available ? (
                            <span className="w-9 h-9 rounded-full bg-white hover:bg-sky-50 text-[#1b3268] flex items-center justify-center shadow-lg group-hover:scale-110 transition-all">
                              <Play className="w-4 h-4 fill-[#1b3268] translate-x-[1px]" />
                            </span>
                          ) : (
                            <span className="w-8 h-8 rounded-full glass-pill text-white flex items-center justify-center">
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      </div>

                      {/* Episode Details */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-sky-100/90 mb-1">
                            <span className="font-bold text-white tabular-nums whitespace-nowrap shrink-0">
                              الحلقة {ep.episodeNumber}
                            </span>
                            {merged && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-sky-100 font-semibold whitespace-nowrap shrink-0">حلقة مدمجة</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            {available ? (
                              <span className="text-white font-semibold flex items-center gap-1 whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3 h-3 text-sky-200" />
                                <span>
                                  {!hasSavedEpisodeDriveOrVideo(ep) &&
                                  isEpisodePlayableViaNexstream(
                                    ep,
                                    seriesWithTmdb,
                                    resolvedTmdbId,
                                    activeSeason?.seasonNumber || 1
                                  )
                                    ? 'متاح · NexStream'
                                    : 'متاح HD'}
                                </span>
                              </span>
                            ) : (
                              <span className="text-sky-100/85 font-semibold flex items-center gap-1 whitespace-nowrap shrink-0">
                                <Clock className="w-3 h-3" />
                                <span>قريباً</span>
                              </span>
                            )}
                          </div>

                          <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-sky-100 transition-colors truncate mb-1">
                            {resolvedEp.title}
                          </h4>

                          <p className="text-[11px] text-sky-50/80 line-clamp-2 leading-relaxed">
                            {resolvedEp.description}
                          </p>
                        </div>

                        <div className="pt-2 mt-2 border-t border-white/15 flex items-center justify-between text-[11px]">
                          <span className="text-sky-100/75 truncate max-w-[160px]">
                            {resolvedEp.voiceActorNames.slice(0, 2).join('، ') || ep.dubStudio}
                          </span>
                          <span className="text-white font-bold flex items-center gap-1 group-hover:-translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                            <span>{isSelected ? 'قيد المعاينة' : 'القصة والممثلون'}</span>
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
        </div>
      </div>
    </div>
  );
};
