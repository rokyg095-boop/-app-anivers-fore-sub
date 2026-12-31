import React, { useState, useEffect } from 'react';
import {
  Clapperboard,
  Play,
  Star,
  ShieldCheck,
  Film,
  Layers,
  ChevronLeft,
  Plus,
  Search,
} from 'lucide-react';
import { MOVIES_WORKS, DubSeries, DubEpisode } from '../data/mockData';
import { getCustomEpisodeSource, SOURCES_UPDATED_EVENT } from '../utils/videoSource';
import { CUSTOM_WORKS_UPDATED_EVENT } from '../utils/customWorks';
import {
  CATALOG_OVERRIDES_UPDATED_EVENT,
  getEffectiveWorksByCategory,
} from '../utils/catalogOverrides';

interface MoviesViewProps {
  onSelectSeries: (series: DubSeries) => void;
  onPlayEpisode: (episode: DubEpisode, series: DubSeries) => void;
  onOpenAdmin?: () => void;
  isOwnerAdmin?: boolean;
  onOpenCreateWork?: () => void;
}

export const MoviesView: React.FC<MoviesViewProps> = ({
  onSelectSeries,
  onPlayEpisode,
  onOpenAdmin,
  isOwnerAdmin = false,
  onOpenCreateWork,
}) => {
  const [selectedMovieId, setSelectedMovieId] = useState<string>(MOVIES_WORKS[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [, setVersionTick] = useState<number>(0);

  useEffect(() => {
    const onUpdate = () => setVersionTick((v) => v + 1);
    window.addEventListener(SOURCES_UPDATED_EVENT, onUpdate);
    window.addEventListener(CUSTOM_WORKS_UPDATED_EVENT, onUpdate);
    window.addEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, onUpdate);
    return () => {
      window.removeEventListener(SOURCES_UPDATED_EVENT, onUpdate);
      window.removeEventListener(CUSTOM_WORKS_UPDATED_EVENT, onUpdate);
      window.removeEventListener(CATALOG_OVERRIDES_UPDATED_EVENT, onUpdate);
    };
  }, []);

  const allMovieWorks = getEffectiveWorksByCategory('movie');

  if (allMovieWorks.length === 0) {
    return (
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:pr-20 lg:pl-8 py-16 text-center space-y-4" dir="rtl">
        <div className="rounded-[28px] glass-window p-10 space-y-4">
          <Film className="w-12 h-12 text-white mx-auto opacity-90" />
          <h2 className="text-2xl font-black text-white">لا توجد أفلام معروضة حالياً</h2>
          <p className="text-sm text-white/85">
            يمكن للمشرف إضافة فيلم جديد أو استعادة الأفلام المحذوفة من لوحة تحكم المشرف.
          </p>
          {isOwnerAdmin && (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {onOpenCreateWork && (
                <button
                  onClick={onOpenCreateWork}
                  className="px-5 py-2.5 bg-white hover:bg-blue-50 text-[#2e58b8] rounded-full text-xs font-black inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة فيلم بفيديو مباشر</span>
                </button>
              )}
              {onOpenAdmin && (
                <button
                  onClick={onOpenAdmin}
                  className="px-5 py-2.5 glass-pill glass-pill-hover text-white rounded-full text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>فتح لوحة المشرف</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const flagshipMovie =
    allMovieWorks.find((m) => m.id === selectedMovieId) || allMovieWorks[0];
  const movieEpisode = flagshipMovie.episodes[0] || flagshipMovie.seasons[0]?.episodes[0];
  const customConfig = movieEpisode ? getCustomEpisodeSource(movieEpisode.id) : null;
  const hasDriveLink = Boolean(customConfig?.driveLink || customConfig?.videoUrl);

  const movieGenres = Array.from(
    new Set(allMovieWorks.flatMap((m) => m.genres || []).filter(Boolean))
  );

  const filteredMovies = allMovieWorks.filter((movie) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      movie.title.toLowerCase().includes(q) ||
      movie.originalTitle.toLowerCase().includes(q) ||
      movie.genres.some((g) => g.toLowerCase().includes(q));
    const matchesGenre =
      selectedGenre === 'all' || movie.genres.some((g) => g.includes(selectedGenre));
    return matchesSearch && matchesGenre;
  });

  return (
    <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8 py-6 sm:py-10 space-y-8 overflow-x-hidden" dir="rtl">
      {/* Header */}
      <div className="rounded-[26px] glass-window p-5 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white mb-1">
            <Clapperboard className="w-4 h-4 shrink-0" />
            <span>صالة العرض السينمائي</span>
            <span className="px-2.5 py-0.5 rounded-full glass-pill text-[10px] whitespace-nowrap shrink-0 tabular-nums">
              {allMovieWorks.length} أفلام
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-white mt-1 drop-shadow-sm">
            الأفلام السينمائية الكبرى
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1.5 max-w-2xl leading-relaxed">
            قسم مخصص للأفلام العالمية والأنيميشن الكامل بأعلى جودة تصويرية وصوت نقي.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-white/85 absolute top-1/2 right-3.5 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ابحث عن فيلم أو تصنيف..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full glass-pill text-white placeholder:text-white/75 text-xs rounded-full py-2.5 pr-10 pl-4 focus:outline-none focus:border-white/70 transition-colors"
            />
          </div>

          {isOwnerAdmin && onOpenCreateWork && (
            <button
              onClick={onOpenCreateWork}
              className="px-4 py-2.5 bg-white hover:bg-blue-50 text-[#2e58b8] rounded-full text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة فيلم</span>
            </button>
          )}

          {isOwnerAdmin && onOpenAdmin && (
            <button
              onClick={onOpenAdmin}
              className="px-4 py-2.5 glass-pill glass-pill-hover text-white rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>إدارة الروابط</span>
            </button>
          )}
        </div>
      </div>

      {/* Genre Filters */}
      {movieGenres.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedGenre('all')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
              selectedGenre === 'all'
                ? 'bg-white text-[#2e58b8] border-white shadow-sm'
                : 'glass-pill text-white hover:bg-white/25'
            }`}
          >
            جميع التصنيفات
          </button>
          {movieGenres.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setSelectedGenre(selectedGenre === genre ? 'all' : genre)}
              className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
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

      {/* Movie Switcher */}
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
        {allMovieWorks.map((m) => {
          const active = flagshipMovie.id === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setSelectedMovieId(m.id)}
              className={`px-4 py-2 rounded-full font-bold text-xs transition-all cursor-pointer flex items-center gap-2 shrink-0 whitespace-nowrap border ${
                active
                  ? 'bg-white text-[#2e58b8] border-white shadow-sm font-black'
                  : 'glass-pill glass-pill-hover text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>{m.title}</span>
            </button>
          );
        })}
      </div>

      {/* Flagship Movie Showcase */}
      <div className="relative rounded-[28px] overflow-hidden glass-window p-5 sm:p-8">
        <div className="relative z-10 flex flex-col lg:flex-row items-center lg:items-start gap-6 sm:gap-8">
          <div
            onClick={() => onPlayEpisode(movieEpisode, flagshipMovie)}
            className="w-48 sm:w-64 aspect-[2/3] rounded-[22px] overflow-hidden shrink-0 shadow-lg border-2 border-white/55 cursor-pointer group bg-white/20 relative"
          >
            <img
              src={flagshipMovie.coverImage}
              alt={flagshipMovie.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/65 via-transparent to-transparent" />

            <div className="absolute top-3 right-3 bg-white text-[#2e58b8] text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-sm whitespace-nowrap shrink-0">
              {flagshipMovie.id === MOVIES_WORKS[0].id ? 'الفيلم الأبرز' : 'فيلم حصري'}
            </div>

            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#162b63]/20">
              <div className="w-16 h-16 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shadow-2xl">
                <Play className="w-7 h-7 fill-[#2e58b8] translate-x-0.5" />
              </div>
            </div>

            <div className="absolute bottom-3 left-3 text-xs font-mono font-bold text-white glass-pill px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
              {movieEpisode?.duration || 'فيلم كامل'}
            </div>
          </div>

          <div className="flex-1 text-right flex flex-col justify-between space-y-4 min-w-0">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-white text-[#2e58b8] whitespace-nowrap shrink-0">
                  {flagshipMovie.genres[0]}
                </span>
                <span className="text-xs px-3 py-0.5 rounded-full glass-pill text-amber-200 font-bold flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-200" />
                  <span>{flagshipMovie.rating}</span>
                </span>
                <span className="text-xs px-3 py-0.5 rounded-full glass-pill text-white whitespace-nowrap shrink-0">
                  {hasDriveLink ? 'متاح HD' : movieEpisode?.duration || 'فيلم كامل'}
                </span>
                <span className="text-xs text-white/85 whitespace-nowrap shrink-0">
                  {flagshipMovie.dubStudio}
                </span>
              </div>

              <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight mb-1 drop-shadow-sm">
                {flagshipMovie.title}
              </h2>
              {flagshipMovie.originalTitle && flagshipMovie.originalTitle.trim() !== flagshipMovie.title.trim() && (
                <p className="text-xs sm:text-sm font-mono text-white/85 mb-3" dir="ltr">
                  {flagshipMovie.originalTitle}
                </p>
              )}

              <p className="text-xs sm:text-sm text-white/95 leading-relaxed max-w-3xl mb-4">
                {flagshipMovie.synopsis}
              </p>

              {movieEpisode?.voiceActors && movieEpisode.voiceActors.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-bold text-white/90">الشخصيات والأداء الصوتي:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {movieEpisode.voiceActors.map((actor, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-full bg-white/18 border border-white/30 text-white text-xs font-medium"
                      >
                        {actor}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-white/25 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => onPlayEpisode(movieEpisode, flagshipMovie)}
                className="px-6 py-2.5 bg-white hover:bg-blue-50 text-[#1b3268] font-black text-xs sm:text-sm rounded-full shadow-sm flex items-center gap-2 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-[#1b3268]" />
                <span>مشاهدة الفيلم الكامل</span>
              </button>

              <button
                onClick={() => onSelectSeries(flagshipMovie)}
                className="px-5 py-2.5 glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm rounded-full flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Layers className="w-4 h-4" />
                <span>تفاصيل العرض</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Movies Catalog Grid */}
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b border-white/30 pb-3">
          <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 drop-shadow-sm">
            <Film className="w-5 h-5" />
            <span>قائمة الأفلام السينمائية</span>
          </h3>
          <span className="text-xs font-bold text-white/90 whitespace-nowrap shrink-0 tabular-nums">
            {filteredMovies.length} فيلم متاح
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredMovies.map((movie) => {
            const ep = movie.episodes[0] || movie.seasons[0]?.episodes[0];
            return (
              <div
                key={movie.id}
                onClick={() => onPlayEpisode(ep, movie)}
                className="group relative glass-card-surface hover:border-white rounded-[24px] overflow-hidden p-3.5 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div>
                  <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-[#3c73c4]/40 mb-3">
                    <img
                      src={movie.bannerImage || movie.coverImage}
                      alt={movie.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/75 via-transparent to-transparent" />

                    <div className="absolute top-2.5 right-2.5 bg-white text-[#2e58b8] text-[10px] font-black px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
                      فيلم كامل
                    </div>

                    <div className="absolute bottom-2.5 left-2.5 text-[10px] font-mono text-white glass-pill px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
                      {ep?.duration || '02:20:00'}
                    </div>

                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-[#162b63]/20">
                      <div className="w-12 h-12 rounded-full bg-white text-[#2e58b8] flex items-center justify-center shadow-xl">
                        <Play className="w-6 h-6 fill-[#2e58b8] translate-x-0.5" />
                      </div>
                    </div>
                  </div>

                  <h4 className="text-base font-black text-white line-clamp-1 mb-1">
                    {movie.title}
                  </h4>
                  <p className="text-xs text-white/85 line-clamp-2 leading-relaxed mb-3">
                    {movie.synopsis}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-white/25 flex items-center justify-between text-xs gap-2">
                  <span className="text-white/85 text-[11px] truncate">
                    {movie.dubStudio}
                  </span>
                  <span className="text-white font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0">
                    <span>تشغيل الفيلم</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
