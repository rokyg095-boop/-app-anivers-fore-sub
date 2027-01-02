import React, { useEffect, useMemo, useState } from 'react';
import { COMICS_DATA } from '../data/mockData.ts';
import { getAllEffectiveMediaWorks } from '../utils/catalogOverrides.ts';

interface PosterItem {
  id: string;
  src: string;
  title: string;
}

function buildInitialPosters(): PosterItem[] {
  const seen = new Set<string>();
  const list: PosterItem[] = [];

  const pushPoster = (id: string, src: string | undefined, title: string) => {
    const clean = typeof src === 'string' ? src.trim() : '';
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push({ id, src: clean, title });
  };

  const works = getAllEffectiveMediaWorks();
  for (const work of works) {
    pushPoster(work.id, work.coverImage, work.title);
  }
  for (const comic of COMICS_DATA) {
    pushPoster(`comic-${comic.id}`, comic.coverImage, comic.title);
  }
  for (const work of works) {
    if (list.length >= 40) break;
    pushPoster(`${work.id}-banner`, work.bannerImage, work.title);
  }
  return list;
}

export const TiltedPosterWall: React.FC = () => {
  const basePosters = useMemo(() => buildInitialPosters(), []);
  const [tmdbPosters, setTmdbPosters] = useState<PosterItem[]>([]);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);

    fetch('/api/tmdb/trending?mediaType=all', {
      method: 'GET',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { results?: Array<{ tmdbId?: number; title?: string; posterUrl?: string }> } | null) => {
        if (!active || !Array.isArray(data?.results)) return;
        const extras: PosterItem[] = [];
        for (const item of data.results) {
          const url = typeof item?.posterUrl === 'string' ? item.posterUrl.trim() : '';
          if (url && item?.tmdbId) {
            extras.push({
              id: `tmdb-wall-${item.tmdbId}`,
              src: url,
              title: item.title || '',
            });
          }
          if (extras.length >= 30) break;
        }
        if (extras.length > 0) {
          setTmdbPosters(extras);
        }
      })
      .catch(() => {
        // Silently keep built-in catalog posters when offline or TMDB is unconfigured
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const allPosters = useMemo(() => {
    const seen = new Set<string>();
    const combined: PosterItem[] = [];
    for (const p of [...basePosters, ...tmdbPosters]) {
      if (!p.src || brokenUrls[p.src] || seen.has(p.src)) continue;
      seen.add(p.src);
      combined.push(p);
    }
    if (combined.length === 0) return basePosters;
    return combined;
  }, [basePosters, tmdbPosters, brokenUrls]);

  const rows = useMemo(() => {
    const total = allPosters.length;
    if (total === 0) return [] as PosterItem[][];
    // 12 distinct rows with staggered offsets for dense cinematic coverage
    const rowConfigs = Array.from({ length: 12 }, (_, i) => ({
      offset: Math.floor((total / 12) * i),
      reverse: i % 2 === 1,
    }));

    return rowConfigs.map(({ offset }) => {
      const targetLen = Math.max(14, total);
      const rowItems: PosterItem[] = [];
      for (let i = 0; i < targetLen; i += 1) {
        rowItems.push(allPosters[(offset + i) % total]);
      }
      return rowItems;
    });
  }, [allPosters]);

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#000000]"
      aria-hidden="true"
    >
      {/* Perspective container for 12-row tilted poster wall with pure black background */}
      <div
        className="absolute inset-0 overflow-hidden bg-[#000000]"
        style={{ perspective: '1500px' }}
        dir="ltr"
      >
        <div
          className="absolute -inset-56 sm:-inset-80 flex flex-col justify-center gap-1.5 sm:gap-2"
          style={{
            transform: 'rotate(-8deg) skewX(4deg) rotateX(7deg) scale(1.28)',
            transformStyle: 'preserve-3d',
          }}
        >
          {rows.map((rowItems, rowIndex) => {
            const isReverse = rowIndex % 2 === 1;
            // Extremely slow, calm, majestic cinematic marquee duration (180s to 334s)
            const durationSec = 180 + rowIndex * 14;
            return (
              <div
                key={`poster-wall-row-${rowIndex}`}
                className="overflow-hidden w-full py-0"
              >
                <div
                  className={`flex w-max ${
                    isReverse ? 'aniverse-marquee-right' : 'aniverse-marquee-left'
                  }`}
                  style={
                    {
                      '--marquee-duration': `${durationSec}s`,
                    } as React.CSSProperties
                  }
                >
                  {[0, 1].map((dupIndex) => (
                    <div
                      key={`dup-${rowIndex}-${dupIndex}`}
                      aria-hidden={dupIndex === 1}
                      className="flex shrink-0 items-center gap-2 sm:gap-2.5 pr-2 sm:pr-2.5"
                    >
                      {rowItems.map((poster, idx) => (
                        <div
                          key={`${rowIndex}-${dupIndex}-${poster.id}-${idx}`}
                          className="w-14 h-20 sm:w-16 sm:h-24 md:w-20 md:h-28 rounded-lg overflow-hidden border border-white/10 bg-[#000000] shadow-[0_8px_24px_rgba(0,0,0,0.85)] shrink-0"
                        >
                          <img
                            src={poster.src}
                            alt=""
                            loading="eager"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenUrls((prev) =>
                                prev[poster.src] ? prev : { ...prev, [poster.src]: true }
                              )
                            }
                            className="w-full h-full object-cover opacity-80 select-none"
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pure black backdrop & subtle center vignette scrim */}
      <div
        className="absolute inset-0 bg-[#000000]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 46%, rgba(0, 0, 0, 0.45) 0%, rgba(0, 0, 0, 0.25) 50%, rgba(0, 0, 0, 0.88) 100%)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#000000]/70 via-black/50 to-[#000000]/95" />
    </div>
  );
};
