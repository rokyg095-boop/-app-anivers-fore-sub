import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { DubSeries } from '../data/mockData.ts';

interface FreeForeverBannerProps {
  sampleWorks: DubSeries[];
  onOpenStyles: () => void;
  onSelectMedia?: (series: DubSeries) => void;
}

export const FreeForeverBanner: React.FC<FreeForeverBannerProps> = ({
  sampleWorks,
  onOpenStyles,
  onSelectMedia,
}) => {
  // Collect distinct posters to build a lush, edge-to-edge tilted mosaic wall
  const mosaicRows = useMemo(() => {
    const seen = new Set<string>();
    const unique = sampleWorks.filter((w) => {
      const img = w.coverImage || w.bannerImage;
      if (!img || seen.has(img)) return false;
      seen.add(img);
      return true;
    });

    if (unique.length === 0) return [];

    // Fill 3 rows with 10 posters each, cycling smoothly if catalog has fewer items
    const targetPerRow = 10;
    const rows: DubSeries[][] = [[], [], []];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < targetPerRow; c++) {
        const idx = (r * 7 + c) % unique.length;
        rows[r].push(unique[idx]);
      }
    }
    return rows;
  }, [sampleWorks]);

  return (
    <section
      className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:pr-20 lg:pl-8"
      aria-label="مجاني طوال حياتك"
    >
      <div className="relative overflow-hidden rounded-[28px] bg-white/[0.04] backdrop-blur-md border border-white/15 adaptive-edge-rim shadow-[0_24px_70px_rgba(0,0,0,0.45)] min-h-[340px] sm:min-h-[420px] lg:min-h-[470px]">
        {/* Edge-to-edge tilted poster wall mosaic matching the reference layout */}
        {mosaicRows.length > 0 && (
          <div
            className="absolute -inset-x-24 -inset-y-20 flex flex-col justify-center gap-3 sm:gap-4 rotate-[-6deg] scale-[1.06] sm:scale-[1.08] pointer-events-none select-none"
            dir="ltr"
          >
            {mosaicRows.map((row, rowIdx) => {
              const rowShift =
                rowIdx === 0
                  ? '-translate-x-6'
                  : rowIdx === 1
                  ? 'translate-x-4'
                  : '-translate-x-10';
              return (
                <div
                  key={`mosaic-row-${rowIdx}`}
                  className={`flex items-center justify-center gap-2.5 sm:gap-3.5 ${rowShift}`}
                >
                  {row.map((work, colIdx) => {
                    const poster = work.coverImage || work.bannerImage;
                    return (
                      <button
                        key={`mosaic-${rowIdx}-${colIdx}-${work.id}`}
                        type="button"
                        onClick={() => onSelectMedia?.(work)}
                        title={work.title}
                        className="group pointer-events-auto relative w-[86px] sm:w-[116px] lg:w-[132px] aspect-[2/3] rounded-xl sm:rounded-2xl overflow-hidden bg-white/5 border border-white/15 shadow-[0_14px_30px_rgba(0,0,0,0.5)] shrink-0 transition-all duration-300 hover:scale-105 hover:border-white/45 hover:z-20 cursor-pointer"
                      >
                        <img
                          src={poster}
                          alt={work.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-white/[0.04]" />
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Subtle neutral scrim fading toward the bottom-left card so wallpaper adapts without any blue */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 14% 82%, rgba(8,8,12,0.72) 0%, rgba(8,8,12,0.34) 44%, rgba(8,8,12,0.12) 78%, rgba(8,8,12,0.32) 100%)',
          }}
        />
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/45 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/60 via-black/20 to-transparent pointer-events-none" />

        {/* Floating Adaptive Glass Card — Bottom-Left Corner (Exact Reference Position) */}
        <div className="relative z-10 flex items-end justify-end min-h-[340px] sm:min-h-[420px] lg:min-h-[470px] p-4 sm:p-7 lg:p-9 pointer-events-none">
          <div className="pointer-events-auto w-full sm:w-auto sm:min-w-[330px] max-w-[400px] rounded-[24px] bg-white/[0.07] backdrop-blur-2xl border border-white/20 p-5 sm:p-7 shadow-[0_20px_56px_rgba(0,0,0,0.48)] adaptive-edge-rim text-right">
            <h2 className="text-2xl sm:text-[34px] lg:text-[38px] font-black text-white tracking-tight leading-tight drop-shadow-sm">
              مجاني طوال حياتك
            </h2>
            <p className="text-xs sm:text-sm text-white/80 font-medium mt-1.5 leading-relaxed">
              الأنظمة والأنماط متاحة بدون اشتراك
            </p>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenStyles}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/25 backdrop-blur-md text-white font-bold text-xs sm:text-sm transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                تصفح الأنظمة
              </button>

              <button
                type="button"
                onClick={onOpenStyles}
                aria-label="تخصيص الأنظمة والأنماط"
                title="تخصيص الأنظمة والأنماط"
                className="min-h-[42px] w-[42px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/25 backdrop-blur-md text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
