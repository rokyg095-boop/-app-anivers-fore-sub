import React, { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DubSeries } from '../data/mockData.ts';
import { dedupeWorks } from '../utils/dedupeWorks.ts';

interface TopTenRowProps {
  title: string;
  subtitle?: string;
  items: DubSeries[];
  onSelectSeries: (series: DubSeries) => void;
  onSeeAll?: () => void;
}

export const TopTenRow: React.FC<TopTenRowProps> = ({
  title,
  subtitle,
  items,
  onSelectSeries,
  onSeeAll,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const topItems = useMemo(() => dedupeWorks(items, { maxItems: 10 }), [items]);
  if (topItems.length === 0) return null;

  const scrollRow = (dir: 'prev' | 'next') => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === 'next' ? -580 : 580, behavior: 'smooth' });
  };

  return (
    <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8" dir="rtl">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2">
            <span>{title}</span>
          </h2>
          {subtitle && (
            <p className="text-xs text-white/65 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollRow('prev')}
              aria-label="التمرير لليمين"
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-colors cursor-pointer adaptive-edge-rim"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollRow('next')}
              aria-label="التمرير لليسار"
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-colors cursor-pointer adaptive-edge-rim"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold text-white flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>عرض الكل</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={rowRef}
        className="flex flex-nowrap items-end gap-6 sm:gap-9 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-4 pt-2 scroll-smooth apple-tv-edge-scroll"
      >
        {topItems.map((series, index) => {
          const rank = index + 1;
          const poster = series.coverImage || series.bannerImage;
          return (
            <button
              key={`top10-${series.id}`}
              type="button"
              onClick={() => onSelectSeries(series)}
              aria-label={`${rank}. ${series.title}`}
              className="group relative isolate flex items-end shrink-0 snap-start cursor-pointer text-right focus:outline-none"
            >
              {/* Stylized Rank Numeral tightly anchored to the right (start) edge of ITS poster */}
              <span
                aria-hidden="true"
                className="select-none font-black leading-[0.82] text-[74px] sm:text-[102px] tracking-tighter tabular-nums min-w-[40px] sm:min-w-[58px] text-left -ml-3 sm:-ml-4 pb-1 z-0 transition-transform duration-300 group-hover:scale-105"
                style={{
                  color: 'rgba(255,255,255,0.08)',
                  WebkitTextStroke: '2px rgba(255,255,255,0.52)',
                }}
              >
                {rank}
              </span>

              {/* Poster Card with Adaptive Edge Glass */}
              <div className="relative z-10 w-[116px] sm:w-[148px] aspect-[2/3] rounded-2xl overflow-hidden bg-white/5 border border-white/15 backdrop-blur-md shadow-2xl transition-all duration-300 group-hover:-translate-y-1.5 group-hover:border-white/40 adaptive-edge-rim">
                <img
                  src={poster}
                  alt={series.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-2.5">
                  <div className="text-[11px] sm:text-xs font-black text-white line-clamp-2 leading-snug drop-shadow">
                    {series.title}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
