import React, { useState } from 'react';
import { BookOpen, Heart } from 'lucide-react';
import { Comic } from '../data/mockData.ts';
import { useFavorites } from '../utils/favorites';

interface ComicCardProps {
  comic: Comic;
  onSelect: (comic: Comic) => void;
  onQuickRead: (comic: Comic) => void;
}

export const ComicCard: React.FC<ComicCardProps> = ({ comic, onSelect, onQuickRead }) => {
  const { isFavorite, toggleFavorite } = useFavorites();
  const [imgFailed, setImgFailed] = useState(false);
  const favorited = isFavorite(comic.id);

  return (
    <div
      onClick={() => onSelect(comic)}
      className="group relative aspect-[3/4] w-full rounded-[20px] overflow-hidden bg-white/20 border border-white/45 hover:border-white shadow-[0_10px_24px_rgba(20,52,120,0.22)] cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
    >
      {comic.coverImage && !imgFailed ? (
        <img
          src={comic.coverImage}
          alt={comic.title}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="w-full h-full bg-[#4a8ce0]/45 flex items-center justify-center">
          <BookOpen className="w-7 h-7 text-white/70" />
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-[#162b63]/86 via-[#162b63]/16 to-transparent" />

      {/* Signature Reference White Circle + Cobalt Blue Heart */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite(comic.id);
        }}
        aria-label={favorited ? 'إزالة من المفضلة' : 'أضف إلى المفضلة'}
        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        <Heart
          className={`w-3.5 h-3.5 text-[#305cc2] ${
            favorited ? 'fill-[#305cc2]' : 'fill-[#305cc2]/30'
          }`}
        />
      </button>

      <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 flex items-end justify-between gap-1.5">
        <div className="min-w-0 flex-1 text-right space-y-0.5">
          <h3 className="text-[11px] sm:text-xs font-black text-white leading-tight line-clamp-1 drop-shadow-sm">
            {comic.title}
          </h3>
          <div className="text-[9px] sm:text-[10px] font-semibold text-white/90 whitespace-nowrap shrink-0 tabular-nums">
            {comic.chapters.length} {comic.chapters.length === 1 ? 'فصل' : 'فصول'}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickRead(comic);
          }}
          aria-label={`قراءة ${comic.title}`}
          className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white hover:bg-blue-50 text-[#2e58b8] shadow-sm flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
        >
          <BookOpen className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
