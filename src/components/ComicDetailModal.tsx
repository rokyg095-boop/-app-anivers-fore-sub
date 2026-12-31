import React, { useEffect, useState } from 'react';
import { X, BookOpen, Heart, Layers, Star, Sparkles } from 'lucide-react';
import { Comic, ComicChapter } from '../data/mockData.ts';
import { useFavorites } from '../utils/favorites';
import { ComicEnrichmentResult, fetchComicEnrichment } from '../utils/tmdbMetadata';

interface ComicDetailModalProps {
  comic: Comic;
  onClose: () => void;
  onReadChapter: (chapter: ComicChapter) => void;
}

export const ComicDetailModal: React.FC<ComicDetailModalProps> = ({
  comic,
  onClose,
  onReadChapter,
}) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const [comicEnrichment, setComicEnrichment] = useState<ComicEnrichmentResult | null>(null);
  const favorited = isFavorite(comic.id);

  useEffect(() => {
    let cancelled = false;
    setComicEnrichment(null);
    void fetchComicEnrichment({
      id: comic.id,
      title: comic.title,
      originalTitle: comic.originalTitle,
    }).then((res) => {
      if (!cancelled && res?.found) {
        setComicEnrichment(res);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [comic.id, comic.title, comic.originalTitle]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#143072]/50 p-2 sm:p-5 backdrop-blur-xl overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      {/* Ambient Backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <img
          src={comic.coverImage || comic.bannerImage}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover scale-125 blur-3xl opacity-25"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1e4c9c]/60 via-[#2a62b8]/55 to-[#16367a]/75" />
      </div>

      {/* Frosted Glass Detail Showcase */}
      <div
        className="relative w-full max-w-5xl rounded-[28px] overflow-hidden glass-modal-panel my-auto flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="overflow-y-auto flex-1">
          {/* Top Frosted Hero Header */}
          <div className="relative overflow-hidden border-b border-white/25">
            <div className="absolute inset-0 pointer-events-none">
              <img
                src={comic.bannerImage || comic.coverImage}
                alt=""
                aria-hidden="true"
                className="w-full h-full object-cover opacity-40 scale-105"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-l from-[#1a3e8c]/90 via-[#2456ac]/72 to-[#3574cc]/42" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1d4696]/90 via-[#1d4696]/35 to-white/10" />
            </div>

            <div className="relative z-10 flex items-center justify-between gap-4 px-5 sm:px-8 py-4 border-b border-white/20 bg-white/10 backdrop-blur-md">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs text-white/95 font-medium truncate">
                  {comic.arabicPublisher}
                </span>
                {comicEnrichment?.found && comicEnrichment.sourcesUsed && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-white bg-white/18 border border-white/35 px-2.5 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                    <Sparkles className="w-3 h-3" />
                    <span>
                      متزامن:{' '}
                      {comicEnrichment.sourcesUsed
                        .map((s) => (s === 'mangadex' ? 'MangaDex' : 'ComicVine'))
                        .join(' + ')}
                    </span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="glass-pill glass-pill-hover min-h-[40px] px-4 py-1.5 rounded-full text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>إغلاق</span>
              </button>
            </div>

            <div className="relative z-10 px-5 sm:px-8 py-6 sm:py-8">
              <div className="flex flex-col md:flex-row items-center md:items-start gap-6 lg:gap-10">
                <div className="flex-1 text-right space-y-4 w-full">
                  <div className="space-y-2">
                    <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-tight [text-wrap:balance]">
                      {comic.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-white/90">
                      <span className="text-sky-100 font-bold flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0">
                        <Star className="w-3.5 h-3.5 fill-sky-100" />
                        {comic.rating}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap shrink-0">الحالة: {comic.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap shrink-0">{comic.chapters.length} فصول</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-white/85">{comic.genres.join('، ')}</span>
                    </div>
                    <p className="text-xs font-mono text-white/75" dir="ltr">
                      {comic.originalTitle}
                    </p>
                    {comicEnrichment?.found &&
                      (comicEnrichment.mangadexRating ||
                        comicEnrichment.year ||
                        comicEnrichment.issuesCount) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                          {comicEnrichment.mangadexRating && (
                            <span
                              className="px-2.5 py-1 rounded-full bg-white/15 border border-white/30 text-white tabular-nums whitespace-nowrap shrink-0"
                              dir="ltr"
                            >
                              MangaDex ★ {comicEnrichment.mangadexRating}
                            </span>
                          )}
                          {comicEnrichment.year && (
                            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/30 text-white tabular-nums whitespace-nowrap shrink-0">
                              سنة الإصدار: {comicEnrichment.year}
                            </span>
                          )}
                          {comicEnrichment.issuesCount && (
                            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/30 text-white tabular-nums whitespace-nowrap shrink-0">
                              عدد الإصدارات الأصلية: {comicEnrichment.issuesCount}
                            </span>
                          )}
                        </div>
                      )}
                  </div>

                  <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-2xl">
                    {comic.synopsis}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-white/85">
                    <span>المؤلف: <strong className="text-white">{comic.author}</strong></span>
                    <span>الرسام: <strong className="text-white">{comic.artist}</strong></span>
                    <span>المترجم: <strong className="text-sky-100">{comic.arabicTranslator}</strong></span>
                  </div>

                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    {comic.chapters[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          onReadChapter(comic.chapters[0]);
                          onClose();
                        }}
                        className="min-h-[44px] px-6 py-2.5 rounded-full bg-white hover:bg-blue-50 text-[#1b3268] font-black text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>ابدأ القراءة الآن</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFavorite(comic.id)}
                      className={`min-h-[44px] px-5 py-2.5 rounded-full border backdrop-blur-md font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        favorited
                          ? 'bg-white border-white text-[#2e58b8]'
                          : 'glass-pill glass-pill-hover text-white'
                      }`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          favorited ? 'fill-[#305cc2] text-[#305cc2]' : 'text-white'
                        }`}
                      />
                      <span>{favorited ? 'في المفضلة' : 'أضف إلى المفضلة'}</span>
                    </button>
                  </div>
                </div>

                {/* Framed Cover Poster */}
                <div className="w-40 sm:w-48 aspect-[2/3] rounded-2xl overflow-hidden shrink-0 border-2 border-white/50 shadow-[0_20px_50px_rgba(14,42,106,0.35)] bg-[#2856a8]/35">
                  <img
                    src={comic.coverImage}
                    alt={comic.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Chapters List inside Frost */}
          <div className="p-5 sm:p-8 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-100" />
              <span>فصول الكوميكس المتاحة ({comic.chapters.length})</span>
            </h3>

            <div className="space-y-2.5">
              {comic.chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-center justify-between gap-3 p-3.5 glass-card-surface hover:border-white/60 rounded-2xl transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/20 text-white font-mono font-bold flex items-center justify-center text-sm shrink-0 group-hover:bg-white group-hover:text-[#1b3268] transition-colors tabular-nums">
                      {ch.chapterNumber}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-white truncate">
                        {ch.title}
                      </h4>
                      <div className="flex items-center gap-2 text-[11px] text-white/80 font-mono mt-0.5 tabular-nums whitespace-nowrap">
                        <span>{ch.pagesCount} صفحة</span>
                        <span aria-hidden="true">·</span>
                        <span>{ch.releaseDate}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onReadChapter(ch);
                      onClose();
                    }}
                    className="min-h-[40px] px-4 py-2 bg-white hover:bg-blue-50 text-[#1b3268] rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>قراءة الفصل</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
