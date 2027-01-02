import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SingleRowCarouselProps {
  title: React.ReactNode;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  isLightMode?: boolean;
  children: React.ReactNode;
  scrollStepPx?: number;
}

export const SingleRowCarousel: React.FC<SingleRowCarouselProps> = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  isLightMode = false,
  children,
  scrollStepPx = 560,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);

  const scrollRow = (dir: 'prev' | 'next') => {
    const el = rowRef.current;
    if (!el) return;
    // In RTL, negative scrollLeft moves toward "next" (left visually)
    const offset = dir === 'next' ? -scrollStepPx : scrollStepPx;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  return (
    <section className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="min-w-0">
          <h2
            className={`text-lg sm:text-2xl font-black flex items-center gap-2 ${
              isLightMode ? 'text-neutral-900' : 'text-white drop-shadow-sm'
            }`}
          >
            {title}
          </h2>
          {subtitle && (
            <p className={`text-xs mt-0.5 ${isLightMode ? 'text-neutral-500' : 'text-white/65'}`}>
              {subtitle}
            </p>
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

          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className={`glass-pill glass-pill-hover px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isLightMode ? 'text-neutral-800' : 'text-white'
              }`}
            >
              <span>{actionLabel}</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Strictly single horizontal scrolling row (never wraps into multi-row grid) */}
      <div
        ref={rowRef}
        className="flex flex-nowrap items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2 scroll-smooth apple-tv-edge-scroll"
      >
        {children}
      </div>
    </section>
  );
};
