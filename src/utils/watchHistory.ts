export interface WatchHistoryItem {
  seriesId: string;
  seriesTitle: string;
  seriesCategory?: string;
  seasonNumber: number;
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  thumbnail: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

const WATCH_HISTORY_KEY = 'aniverse_watch_history_v1';
const MAX_HISTORY_ITEMS = 20;
export const WATCH_HISTORY_UPDATED_EVENT = 'aniverse:watch-history-updated';

export function formatWatchTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function getWatchHistory(): WatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WatchHistoryItem =>
          Boolean(item && typeof item.seriesId === 'string' && typeof item.episodeId === 'string')
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveWatchHistoryItem(
  item: Omit<WatchHistoryItem, 'updatedAt'>
): void {
  if (typeof window === 'undefined' || !item.seriesId || !item.episodeId) return;
  try {
    const existing = getWatchHistory();
    const prev = existing.find((x) => x.seriesId === item.seriesId);
    const nextCurrent =
      item.currentTime > 0
        ? item.currentTime
        : prev && prev.episodeId === item.episodeId
        ? prev.currentTime
        : 0;
    const nextDuration =
      item.duration > 0
        ? item.duration
        : prev && prev.episodeId === item.episodeId
        ? prev.duration
        : 0;

    const record: WatchHistoryItem = {
      ...item,
      currentTime: nextCurrent,
      duration: nextDuration,
      updatedAt: Date.now(),
    };

    const next = [record, ...existing.filter((x) => x.seriesId !== item.seriesId)].slice(
      0,
      MAX_HISTORY_ITEMS
    );
    window.localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(WATCH_HISTORY_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeWatchHistoryItem(seriesId: string): void {
  if (typeof window === 'undefined' || !seriesId) return;
  try {
    const next = getWatchHistory().filter((x) => x.seriesId !== seriesId);
    window.localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(WATCH_HISTORY_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function clearWatchHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WATCH_HISTORY_KEY);
    window.dispatchEvent(new CustomEvent(WATCH_HISTORY_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}
