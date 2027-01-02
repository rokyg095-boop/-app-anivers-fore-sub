import { useState, useEffect } from 'react';
import type { DubSeries } from '../data/mockData.ts';
import {
  fetchTmdbEnrichmentForWork,
  getCachedTmdbWorkEnrichment,
  TMDB_WORK_ENRICHED_EVENT,
} from './tmdbMetadata.ts';

export interface SeriesBadgeInfo {
  text: string;
  isMovie: boolean;
  isLoading: boolean;
  seasonsCount?: number;
  episodesCount?: number;
}

/**
 * Synchronous badge evaluation for a series.
 * Checks local data first, then TMDB enrichment cache.
 * If data is pending and unverified (e.g. 1 season / 1 episode placeholder),
 * returns a neutral loading state instead of the misleading "1 موسم · 1 حلقة".
 */
export function getSeriesSeasonBadgeInfo(series: DubSeries): SeriesBadgeInfo {
  // 1. Movies always display 'فيلم كامل'
  if (series.category === 'movie') {
    return {
      text: 'فيلم كامل',
      isMovie: true,
      isLoading: false,
      seasonsCount: 1,
      episodesCount: 1,
    };
  }

  // 2. If the series already has multiple seasons or multiple episodes explicitly defined
  const localSeasonsCount = Array.isArray(series.seasons) ? series.seasons.length : 0;
  const localEpisodesCount =
    series.episodesCount || (Array.isArray(series.episodes) ? series.episodes.length : 0);

  if (localEpisodesCount > 1 || localSeasonsCount > 1) {
    const sCount = localSeasonsCount > 0 ? localSeasonsCount : 1;
    const eCount = localEpisodesCount;
    const sLabel = sCount === 1 ? 'موسم' : 'مواسم';
    const epLabel = eCount >= 3 && eCount <= 10 ? 'حلقات' : 'حلقة';
    const text = eCount > 0 ? `${sCount} ${sLabel} · ${eCount} ${epLabel}` : `${sCount} ${sLabel}`;
    return {
      text,
      isMovie: false,
      isLoading: false,
      seasonsCount: sCount,
      episodesCount: eCount,
    };
  }

  // 3. For placeholder or un-enriched TV series (episodesCount <= 1), check TMDB client cache
  const cached = getCachedTmdbWorkEnrichment(series.id, series.tmdbId);
  if (cached && cached.found) {
    const sCount = Math.max(1, Number(cached.seasonsCount || 1));
    const eCount = Math.max(
      0,
      Number(
        cached.episodesCount ||
          (Array.isArray(cached.episodes) ? cached.episodes.length : 0)
      )
    );

    if (sCount > 1 || eCount > 1) {
      const sLabel = sCount === 1 ? 'موسم' : 'مواسم';
      const epLabel = eCount >= 3 && eCount <= 10 ? 'حلقات' : 'حلقة';
      const text = eCount > 0 ? `${sCount} ${sLabel} · ${eCount} ${epLabel}` : `${sCount} ${sLabel}`;
      return {
        text,
        isMovie: false,
        isLoading: false,
        seasonsCount: sCount,
        episodesCount: eCount,
      };
    }

    // If cached data confirms it is a 1-season entry:
    return {
      text: eCount > 1 ? `الموسم 1 · ${eCount} ${eCount <= 10 ? 'حلقات' : 'حلقة'}` : 'الموسم 1',
      isMovie: false,
      isLoading: false,
      seasonsCount: 1,
      episodesCount: eCount || 1,
    };
  }

  // 4. Pending TMDB fetch: return neutral loading state instead of "1 موسم · 1 حلقة"
  return {
    text: 'جاري التحميل...',
    isMovie: false,
    isLoading: true,
    seasonsCount: 0,
    episodesCount: 0,
  };
}

/**
 * Quick helper to get badge string synchronously without hook
 */
export function formatSeriesSeasonEpisode(series: DubSeries): string {
  const info = getSeriesSeasonBadgeInfo(series);
  if (info.isLoading) {
    return 'المواسم والحلقات';
  }
  return info.text;
}

const MAX_BG_ENRICH_CONCURRENT = 2;
const BG_ENRICH_COOLDOWN_MS = 60_000;
let bgEnrichActive = 0;
const bgEnrichQueue: Array<{
  isActive: () => boolean;
  run: () => Promise<void>;
}> = [];
const bgEnrichCooldownMap = new Map<string, number>();

function pumpBgEnrichQueue(): void {
  while (bgEnrichActive < MAX_BG_ENRICH_CONCURRENT && bgEnrichQueue.length > 0) {
    const task = bgEnrichQueue.shift();
    if (!task || !task.isActive()) continue;
    bgEnrichActive += 1;
    void task.run().finally(() => {
      bgEnrichActive = Math.max(0, bgEnrichActive - 1);
      pumpBgEnrichQueue();
    });
  }
}

function enqueueBgEnrich(isActive: () => boolean, run: () => Promise<void>): void {
  bgEnrichQueue.push({ isActive, run });
  pumpBgEnrichQueue();
}

/**
 * Reactive hook for card components.
 * Immediately displays verified or cached data.
 * If data is pending, triggers throttled background TMDB enrichment and updates live.
 */
export function useSeriesSeasonBadge(series: DubSeries): SeriesBadgeInfo {
  const [badgeInfo, setBadgeInfo] = useState<SeriesBadgeInfo>(() =>
    getSeriesSeasonBadgeInfo(series)
  );

  useEffect(() => {
    let active = true;
    const current = getSeriesSeasonBadgeInfo(series);
    setBadgeInfo(current);

    if (!current.isLoading) return;

    const cooldownUntil = bgEnrichCooldownMap.get(series.id) || 0;
    if (cooldownUntil > Date.now()) {
      setBadgeInfo({
        text: 'المواسم والحلقات',
        isMovie: false,
        isLoading: false,
      });
    } else {
      enqueueBgEnrich(
        () => active,
        () =>
          fetchTmdbEnrichmentForWork(series, 1)
            .then((data) => {
              if (!active) return;
              if (data && data.found) {
                bgEnrichCooldownMap.delete(series.id);
                const sCount = Math.max(1, Number(data.seasonsCount || 1));
                const eCount = Math.max(
                  0,
                  Number(
                    data.episodesCount ||
                      (Array.isArray(data.episodes) ? data.episodes.length : 0)
                  )
                );
                if (sCount > 1 || eCount > 1) {
                  const sLabel = sCount === 1 ? 'موسم' : 'مواسم';
                  const epLabel = eCount >= 3 && eCount <= 10 ? 'حلقات' : 'حلقة';
                  const text =
                    eCount > 0 ? `${sCount} ${sLabel} · ${eCount} ${epLabel}` : `${sCount} ${sLabel}`;
                  setBadgeInfo({
                    text,
                    isMovie: false,
                    isLoading: false,
                    seasonsCount: sCount,
                    episodesCount: eCount,
                  });
                } else {
                  setBadgeInfo({
                    text: 'الموسم 1',
                    isMovie: false,
                    isLoading: false,
                    seasonsCount: 1,
                    episodesCount: eCount || 1,
                  });
                }
              } else {
                bgEnrichCooldownMap.set(series.id, Date.now() + BG_ENRICH_COOLDOWN_MS);
                setBadgeInfo({
                  text: 'المواسم والحلقات',
                  isMovie: false,
                  isLoading: false,
                });
              }
            })
            .catch(() => {
              bgEnrichCooldownMap.set(series.id, Date.now() + BG_ENRICH_COOLDOWN_MS);
              if (!active) return;
              setBadgeInfo({
                text: 'المواسم والحلقات',
                isMovie: false,
                isLoading: false,
              });
            })
      );
    }

    const handleEnriched = (e: Event) => {
      const customEvent = e as CustomEvent<{ seriesId?: string; tmdbId?: number }>;
      if (
        customEvent.detail?.seriesId === series.id ||
        (series.tmdbId && customEvent.detail?.tmdbId === series.tmdbId)
      ) {
        if (active) {
          setBadgeInfo(getSeriesSeasonBadgeInfo(series));
        }
      }
    };

    window.addEventListener(TMDB_WORK_ENRICHED_EVENT, handleEnriched);
    return () => {
      active = false;
      window.removeEventListener(TMDB_WORK_ENRICHED_EVENT, handleEnriched);
    };
  }, [
    series.id,
    series.tmdbId,
    series.category,
    series.episodesCount,
    series.seasons?.length,
    series.episodes?.length,
  ]);

  return badgeInfo;
}
