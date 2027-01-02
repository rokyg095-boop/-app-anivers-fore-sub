import { DubSeries } from '../data/mockData.ts';

/**
 * Normalize Arabic/English titles for duplicate detection across built-in,
 * custom Firestore entries, and TMDB trending items.
 */
function normalizeTitleKey(raw?: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\([^)]*\)/g, '') // Drop parenthetical suffixes like (الموسم الأول) / (Dub)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function normalizeImageKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  return trimmed.split('?')[0].toLowerCase();
}

function workRichnessScore(work: DubSeries): number {
  let score = 0;
  if (!work.id.startsWith('tmdb-trending-')) score += 50;
  if (work.tmdbId && work.tmdbId > 0) score += 10;
  const epCount = work.episodesCount || work.episodes?.length || 0;
  score += Math.min(30, epCount);
  const hasRealLink = (work.seasons || []).some((s) =>
    (s.episodes || []).some((e) => Boolean(e.videoUrl || e.driveLink))
  );
  if (hasRealLink) score += 40;
  return score;
}

/**
 * Strongly deduplicate an array of DubSeries by:
 *  - id
 *  - tmdbId (+ media category)
 *  - normalized title
 *  - normalized originalTitle
 *  - coverImage URL (ignoring query params)
 *
 * When duplicates exist, keeps the richest entry while preserving list order.
 */
export function dedupeWorks(
  works: DubSeries[],
  options?: {
    excludeWorks?: DubSeries[];
    maxItems?: number;
  }
): DubSeries[] {
  if (!Array.isArray(works) || works.length === 0) return [];

  const excludeIds = new Set<string>();
  const excludeTmdbKeys = new Set<string>();
  const excludeTitles = new Set<string>();
  const excludeImages = new Set<string>();

  if (options?.excludeWorks) {
    for (const ex of options.excludeWorks) {
      if (!ex) continue;
      if (ex.id) excludeIds.add(ex.id.toLowerCase());
      if (ex.tmdbId && ex.tmdbId > 0) {
        const bucket = ex.category === 'movie' ? 'movie' : 'series';
        excludeTmdbKeys.add(`${bucket}:${ex.tmdbId}`);
      }
      const t = normalizeTitleKey(ex.title);
      if (t) excludeTitles.add(t);
      const ot = normalizeTitleKey(ex.originalTitle);
      if (ot) excludeTitles.add(ot);
      const img = normalizeImageKey(ex.coverImage);
      if (img) excludeImages.add(img);
    }
  }

  // First pass: merge duplicates inside `works` choosing the richest entry
  const uniqueList: DubSeries[] = [];
  const keyToIndex = new Map<string, number>();

  for (const work of works) {
    if (!work || !work.id) continue;
    const idKey = `id:${work.id.toLowerCase()}`;
    const bucket = work.category === 'movie' ? 'movie' : 'series';
    const tmdbKey =
      work.tmdbId && work.tmdbId > 0 ? `tmdb:${bucket}:${work.tmdbId}` : '';
    const titleNorm = normalizeTitleKey(work.title);
    const titleKey = titleNorm ? `title:${titleNorm}` : '';
    const origNorm = normalizeTitleKey(work.originalTitle);
    const origKey = origNorm ? `orig:${origNorm}` : '';
    const imgNorm = normalizeImageKey(work.coverImage);
    const imgKey = imgNorm ? `img:${imgNorm}` : '';

    // Check exclusion list from neighboring rows
    if (
      excludeIds.has(work.id.toLowerCase()) ||
      (work.tmdbId && work.tmdbId > 0 && excludeTmdbKeys.has(`${bucket}:${work.tmdbId}`)) ||
      (titleNorm && excludeTitles.has(titleNorm)) ||
      (origNorm && excludeTitles.has(origNorm)) ||
      (imgNorm && excludeImages.has(imgNorm))
    ) {
      continue;
    }

    const candidateKeys = [idKey, tmdbKey, titleKey, origKey, imgKey].filter(Boolean);
    let existingIdx: number | undefined;
    for (const k of candidateKeys) {
      const found = keyToIndex.get(k);
      if (found !== undefined) {
        existingIdx = found;
        break;
      }
    }

    if (existingIdx !== undefined) {
      const current = uniqueList[existingIdx];
      if (workRichnessScore(work) > workRichnessScore(current)) {
        uniqueList[existingIdx] = work;
      }
      for (const k of candidateKeys) {
        keyToIndex.set(k, existingIdx);
      }
    } else {
      const newIdx = uniqueList.length;
      uniqueList.push(work);
      for (const k of candidateKeys) {
        keyToIndex.set(k, newIdx);
      }
    }
  }

  return typeof options?.maxItems === 'number'
    ? uniqueList.slice(0, options.maxItems)
    : uniqueList;
}
