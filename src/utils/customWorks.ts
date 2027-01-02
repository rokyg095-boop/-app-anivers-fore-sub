import bundledCustomWorks from '../data/savedCustomWorks.json';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isVerifiedAdminUser, OperationType } from '../firebase.ts';
import { DubEpisode, DubSeason, DubSeries } from '../data/mockData.ts';
import { SOURCES_UPDATED_EVENT, truncateUtf8 } from './videoSource.ts';

export type CustomWorkCategory = 'anime' | 'movie' | 'dubbed' | 'tv';

export interface CustomWorkRecord {
  workId: string;
  category: CustomWorkCategory;
  title: string;
  originalTitle: string;
  coverImage: string;
  bannerImage: string;
  genres: string[];
  dubStudio: string;
  rating: number;
  seasonsCount: number;
  episodesCount: number;
  synopsis: string;
  updatedAt?: string;
}

const CUSTOM_WORKS_COLLECTION = 'customWorks';
const CUSTOM_WORKS_STORAGE_KEY = 'aniverse_custom_works_v1';
const CUSTOM_WORKS_META_KEY = 'aniverse_custom_works_meta_v1';
export const CUSTOM_WORKS_UPDATED_EVENT = 'aniverse_custom_works_updated';
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const CUSTOM_WORKS_QUERY_LIMIT = 120;
const CUSTOM_WORKS_CACHE_TTL_MS = 10 * 60 * 1000;
const CUSTOM_WORKS_TIMEOUT_MS = 6500;

export type CustomWorksSyncState =
  | 'idle'
  | 'loading'
  | 'ok'
  | 'quota_exceeded'
  | 'permission_denied'
  | 'timeout'
  | 'offline'
  | 'empty_cloud'
  | 'stale_cache'
  | 'error';

export interface CustomWorksSyncStatus {
  state: CustomWorksSyncState;
  errorCode?: string;
  lastSyncedAt: number | null;
  lastAttemptAt: number | null;
  totalCount: number;
  tvCount: number;
  fromCache: boolean;
  messageAr: string;
}

function readLocalCustomWorks(): Record<string, CustomWorkRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_WORKS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readLocalMeta(): { lastSyncedAt: number | null } {
  if (typeof window === 'undefined') return { lastSyncedAt: null };
  try {
    const raw = localStorage.getItem(CUSTOM_WORKS_META_KEY);
    if (!raw) return { lastSyncedAt: null };
    const parsed = JSON.parse(raw) as { lastSyncedAt?: unknown };
    return {
      lastSyncedAt:
        typeof parsed?.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
          ? parsed.lastSyncedAt
          : null,
    };
  } catch {
    return { lastSyncedAt: null };
  }
}

function writeLocalMeta(lastSyncedAt: number | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_WORKS_META_KEY, JSON.stringify({ lastSyncedAt }));
  } catch {
    // ignore metadata storage errors
  }
}

const MAX_LOCAL_MIRROR_CHARS = 1_500_000;

function compactRecordForMirror(rec: CustomWorkRecord): CustomWorkRecord {
  // Dropping duplicated inline base64 banner saves up to ~400KB per work;
  // docDataToCustomWork & buildDubSeriesFromCustomWork fall back cleanly to coverImage.
  const isInlineBanner = rec.bannerImage?.startsWith('data:image/');
  const isSameBanner = rec.bannerImage === rec.coverImage;
  if (isInlineBanner || isSameBanner) {
    return { ...rec, bannerImage: '' };
  }
  return rec;
}

function writeLocalCustomWorks(data: Record<string, CustomWorkRecord>): void {
  if (typeof window === 'undefined') return;
  const tryStore = (payload: Record<string, CustomWorkRecord>): boolean => {
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_LOCAL_MIRROR_CHARS) return false;
    localStorage.setItem(CUSTOM_WORKS_STORAGE_KEY, serialized);
    return true;
  };

  try {
    if (tryStore(data)) return;

    // Pass 1: compact duplicate/inline banner images instead of wiping the whole cache.
    const compacted: Record<string, CustomWorkRecord> = {};
    for (const [key, rec] of Object.entries(data)) {
      compacted[key] = compactRecordForMirror(rec);
    }
    if (tryStore(compacted)) return;

    // Pass 2: preserve the newest works that fit within storage budget (prioritize TV + recent).
    const sortedEntries = Object.entries(compacted).sort(([, a], [, b]) => {
      if (a.category === 'tv' && b.category !== 'tv') return -1;
      if (b.category === 'tv' && a.category !== 'tv') return 1;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

    const partial: Record<string, CustomWorkRecord> = {};
    let approxLen = 2;
    for (const [key, rec] of sortedEntries) {
      const entryLen = JSON.stringify({ [key]: rec }).length;
      if (approxLen + entryLen > MAX_LOCAL_MIRROR_CHARS) continue;
      partial[key] = rec;
      approxLen += entryLen;
    }

    if (Object.keys(partial).length > 0) {
      localStorage.setItem(CUSTOM_WORKS_STORAGE_KEY, JSON.stringify(partial));
    }
  } catch (e) {
    const isQuota =
      e instanceof DOMException &&
      (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    if (isQuota) {
      // Keep TV series + minimal metadata rather than removing the cache entirely.
      try {
        const tvOnly: Record<string, CustomWorkRecord> = {};
        for (const [key, rec] of Object.entries(data)) {
          if (rec.category === 'tv') {
            tvOnly[key] = compactRecordForMirror(rec);
          }
        }
        if (Object.keys(tvOnly).length > 0) {
          localStorage.setItem(CUSTOM_WORKS_STORAGE_KEY, JSON.stringify(tvOnly));
        }
      } catch {
        // leave existing localStorage intact if browser storage is completely full
      }
      return;
    }
    console.warn('Could not cache custom works locally (cloud sync remains active):', e);
  }
}

function sanitizeBundledWorks(raw: unknown): Record<string, CustomWorkRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, CustomWorkRecord> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    out[id] = docDataToCustomWork(id, value as Record<string, unknown>);
  }
  return out;
}

let inMemoryCustomWorks: Record<string, CustomWorkRecord> = {
  ...sanitizeBundledWorks(bundledCustomWorks),
  ...readLocalCustomWorks(),
};
let lastSyncedAtMs: number | null = readLocalMeta().lastSyncedAt;
let inFlightSyncPromise: Promise<Record<string, CustomWorkRecord>> | null = null;
let lastMirroredPayloadKey = '';

function countTvRecords(records: Record<string, CustomWorkRecord>): number {
  let count = 0;
  for (const rec of Object.values(records)) {
    if (rec.category === 'tv') count += 1;
  }
  return count;
}

let syncStatus: CustomWorksSyncStatus = {
  state: Object.keys(inMemoryCustomWorks).length > 0 ? 'stale_cache' : 'idle',
  lastSyncedAt: lastSyncedAtMs,
  lastAttemptAt: null,
  totalCount: Object.keys(inMemoryCustomWorks).length,
  tvCount: countTvRecords(inMemoryCustomWorks),
  fromCache: Object.keys(inMemoryCustomWorks).length > 0,
  messageAr:
    Object.keys(inMemoryCustomWorks).length > 0
      ? 'يتم عرض النسخة المحفوظة محلياً لحين اكتمال التحديث.'
      : '',
};

function updateSyncStatus(next: Partial<CustomWorksSyncStatus>): void {
  syncStatus = {
    ...syncStatus,
    ...next,
    totalCount: Object.keys(inMemoryCustomWorks).length,
    tvCount: countTvRecords(inMemoryCustomWorks),
  };
}

export function getCustomWorksSyncStatus(): CustomWorksSyncStatus {
  return { ...syncStatus };
}

function classifyCloudSyncError(error: unknown): {
  state: CustomWorksSyncState;
  errorCode: string;
  messageAr: string;
} {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = String(errObj?.code || '');
  const message = String(errObj?.message || '');
  const combined = `${code} ${message}`.toLowerCase();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      state: 'offline',
      errorCode: 'offline',
      messageAr: 'أنت غير متصل بالإنترنت حالياً — تعذّر جلب المسلسلات من قاعدة البيانات.',
    };
  }
  if (combined.includes('resource-exhausted') || combined.includes('quota')) {
    return {
      state: 'quota_exceeded',
      errorCode: code || 'resource-exhausted',
      messageAr:
        'تم بلوغ حد القراءة اليومي لقاعدة البيانات مؤقتاً (يُعاد الضبط تلقائياً عند منتصف الليل بتوقيت المحيط الهادئ).',
    };
  }
  if (combined.includes('permission-denied') || combined.includes('insufficient')) {
    return {
      state: 'permission_denied',
      errorCode: code || 'permission-denied',
      messageAr: 'تعذّر قراءة قائمة المسلسلات بسبب صلاحيات القواعد في النسخة المنشورة.',
    };
  }
  if (combined.includes('sync_timeout') || combined.includes('timeout')) {
    return {
      state: 'timeout',
      errorCode: 'timeout',
      messageAr: 'استغرق الاتصال بقاعدة البيانات وقتاً أطول من المعتاد — يمكنك إعادة المحاولة.',
    };
  }
  if (combined.includes('unavailable') || combined.includes('network') || combined.includes('offline')) {
    return {
      state: 'offline',
      errorCode: code || 'unavailable',
      messageAr: 'تعذّر الوصول إلى قاعدة البيانات حالياً بسبب مشكلة في الاتصال.',
    };
  }
  return {
    state: 'error',
    errorCode: code || 'unknown',
    messageAr: 'حدث خطأ مؤقت أثناء جلب المسلسلات من قاعدة البيانات.',
  };
}

function withSyncTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('SYNC_TIMEOUT'));
    }, timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function emitCustomWorksUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CUSTOM_WORKS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT));
}

export function generateWorkId(category: CustomWorkCategory, title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `cw-${category}-${slug || 'work'}-${stamp}-${rand}`.slice(0, 100);
}

export function formatCloudErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  if (raw === 'ADMIN_AUTH_REQUIRED') {
    return 'يرجى تسجيل الدخول بحساب المالك الموثق عبر Google للحفظ الدائم في السحابة.';
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    const inner = String(parsed?.error || '');
    if (/permission|insufficient/i.test(inner)) {
      return 'تم رفض الحفظ من السحابة — تأكد من تسجيل الدخول بحساب المالك الموثق عبر Google وأن الصورة والنصوص ضمن الحجم المسموح.';
    }
    if (/network|offline|unavailable/i.test(inner)) {
      return 'تعذر الاتصال بالسحابة حالياً. تحقق من اتصال الإنترنت وحاول مرة أخرى.';
    }
    if (inner) return inner;
  } catch {
    // Non-JSON error message
  }
  if (/permission|insufficient/i.test(raw)) {
    return 'تم رفض الحفظ من السحابة — تأكد من تسجيل الدخول بحساب المالك عبر Google.';
  }
  return raw;
}

/**
 * Compresses an uploaded image file to a fast, compact JPEG Data URL under ~350KB
 * so it stays well within Firestore's field & document size limits while looking crisp.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('تعذر قراءة هذه الصورة — جرب صورة بصيغة JPG أو PNG أو ضع رابط صورة مباشر'));
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة في المتصفح'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 320000 && quality > 0.3) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        let scale = 0.72;
        while (dataUrl.length > 370000 && scale >= 0.35) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(120, Math.round(canvas.width * scale));
          smallCanvas.height = Math.max(120, Math.round(canvas.height * scale));
          const sCtx = smallCanvas.getContext('2d');
          if (!sCtx) break;
          sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
          dataUrl = smallCanvas.toDataURL('image/jpeg', 0.68);
          scale -= 0.15;
        }

        if (dataUrl.length > 395000) {
          reject(new Error('حجم الصورة كبير جداً حتى بعد الضغط — اختر صورة أصغر أو الصق رابط صورة مباشر.'));
          return;
        }

        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function docDataToCustomWork(workId: string, data: Record<string, unknown>): CustomWorkRecord {
  const rawUpdatedAt = data.updatedAt;
  let isoUpdatedAt: string | undefined;
  if (rawUpdatedAt instanceof Timestamp) {
    isoUpdatedAt = rawUpdatedAt.toDate().toISOString();
  } else if (typeof rawUpdatedAt === 'string') {
    isoUpdatedAt = rawUpdatedAt;
  }

  const catRaw = String(data.category || 'anime');
  const category: CustomWorkCategory =
    catRaw === 'movie' || catRaw === 'dubbed' || catRaw === 'tv' ? catRaw : 'anime';

  return {
    workId,
    category,
    title: String(data.title || 'عمل جديد'),
    originalTitle: String(data.originalTitle || ''),
    coverImage: String(data.coverImage || ''),
    bannerImage: String(data.bannerImage || data.coverImage || ''),
    genres:
      Array.isArray(data.genres) && data.genres.length > 0
        ? data.genres.map((g) => String(g))
        : ['مغامرات'],
    dubStudio: String(data.dubStudio || 'فريق الموقع'),
    rating: typeof data.rating === 'number' ? data.rating : 9.0,
    seasonsCount: typeof data.seasonsCount === 'number' ? Math.max(1, data.seasonsCount) : 1,
    episodesCount: typeof data.episodesCount === 'number' ? Math.max(1, data.episodesCount) : 1,
    synopsis: String(data.synopsis || ''),
    updatedAt: isoUpdatedAt,
  };
}

export function buildDubSeriesFromCustomWork(work: CustomWorkRecord): DubSeries {
  const safeCategory: CustomWorkCategory = work.category;
  const totalSeasons = safeCategory === 'movie' ? 1 : Math.min(30, Math.max(1, work.seasonsCount || 1));
  const totalEpisodes = safeCategory === 'movie' ? 1 : Math.min(300, Math.max(1, work.episodesCount || 1));
  const studioLabel = work.dubStudio?.trim() || 'إضافة المالك';
  const cover = work.coverImage;
  const banner = work.bannerImage?.trim() || cover;

  if (safeCategory === 'movie') {
    const movieEp: DubEpisode = {
      id: `${work.workId}-movie-1`,
      episodeNumber: 1,
      title: `${work.title} (الفيلم الكامل)`,
      duration: '02:00:00',
      thumbnail: banner,
      videoUrl: '',
      dubStudio: studioLabel,
      voiceActors: [studioLabel],
      releaseDate: '2026',
      description: work.synopsis,
      isComingSoon: true,
    };

    const movieSeason: DubSeason = {
      id: `${work.workId}-season-1`,
      seasonNumber: 1,
      title: 'الفيلم السينمائي الكامل',
      episodesCount: 1,
      episodes: [movieEp],
    };

    return {
      id: work.workId,
      title: work.title,
      originalTitle: work.originalTitle || work.title,
      coverImage: cover,
      bannerImage: banner,
      genres: work.genres.length > 0 ? work.genres : ['سينما'],
      dubStudio: studioLabel,
      director: studioLabel,
      rating: work.rating || 9.0,
      episodesCount: 1,
      synopsis: work.synopsis,
      seasons: [movieSeason],
      episodes: [movieEp],
      category: 'movie',
    };
  }

  const allEpisodes: DubEpisode[] = [];
  for (let i = 1; i <= totalEpisodes; i += 1) {
    allEpisodes.push({
      id: `${work.workId}-ep-${i}`,
      episodeNumber: i,
      title: `الحلقة ${i}`,
      duration: '24:00',
      thumbnail: cover,
      videoUrl: '',
      dubStudio: studioLabel,
      voiceActors: [studioLabel],
      releaseDate: '2026',
      description: work.synopsis,
      isComingSoon: true,
    });
  }

  const seasons: DubSeason[] = [];
  const perSeason = Math.ceil(allEpisodes.length / totalSeasons);
  for (let s = 0; s < totalSeasons; s += 1) {
    const chunk = allEpisodes.slice(s * perSeason, (s + 1) * perSeason);
    if (chunk.length > 0 || s === 0) {
      seasons.push({
        id: `${work.workId}-season-${s + 1}`,
        seasonNumber: s + 1,
        title: `الموسم ${s + 1}`,
        episodesCount: chunk.length,
        episodes: chunk,
      });
    }
  }

  return {
    id: work.workId,
    title: work.title,
    originalTitle: work.originalTitle || work.title,
    coverImage: cover,
    bannerImage: banner,
    genres: work.genres.length > 0 ? work.genres : ['مغامرات'],
    dubStudio: studioLabel,
    director: studioLabel,
    rating: work.rating || 9.0,
    episodesCount: allEpisodes.length,
    synopsis: work.synopsis,
    seasons,
    episodes: allEpisodes,
    category: safeCategory,
  };
}

async function fetchServerCustomWorksMirror(): Promise<Record<string, CustomWorkRecord> | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    const res = await fetch('/api/custom-works', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; works?: unknown };
    if (!json?.ok || !json.works || typeof json.works !== 'object') return null;
    return sanitizeBundledWorks(json.works);
  } catch {
    return null;
  }
}

async function mirrorCustomWorksToServerIfAdmin(
  works: Record<string, CustomWorkRecord>,
  allowEmpty = false
): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) return;

  const workIds = Object.keys(works).sort();
  if (workIds.length === 0 && !allowEmpty) return;

  const signature = workIds.map((id) => `${id}:${works[id]?.updatedAt || ''}`).join('|');
  if (signature === lastMirroredPayloadKey) return;

  try {
    const idToken = await user.getIdToken();
    const compacted: Record<string, CustomWorkRecord> = {};
    for (const [id, rec] of Object.entries(works)) {
      compacted[id] = compactRecordForMirror(rec);
    }
    const res = await fetch('/api/custom-works/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ works: compacted, allowEmpty }),
    });
    if (res.ok) {
      lastMirroredPayloadKey = signature;
    }
  } catch {
    // Non-blocking best-effort server mirror
  }
}

export interface SyncCustomWorksOptions {
  forceRefresh?: boolean;
  includeFirestore?: boolean;
}

export async function syncCustomWorksFromCloud(
  options: SyncCustomWorksOptions = {}
): Promise<Record<string, CustomWorkRecord>> {
  if (typeof window === 'undefined') return inMemoryCustomWorks;
  const forceRefresh = Boolean(options.forceRefresh);
  const includeFirestore = Boolean(options.includeFirestore);
  const now = Date.now();
  const bundled = sanitizeBundledWorks(bundledCustomWorks);
  const localWorks = readLocalCustomWorks();

  // Always ensure bundled + localWorks are retained in memory first (never drop cached series).
  inMemoryCustomWorks = {
    ...bundled,
    ...inMemoryCustomWorks,
    ...localWorks,
  };

  if (
    !forceRefresh &&
    !includeFirestore &&
    lastSyncedAtMs !== null &&
    now - lastSyncedAtMs < CUSTOM_WORKS_CACHE_TTL_MS
  ) {
    updateSyncStatus({
      state: 'ok',
      errorCode: undefined,
      fromCache: Object.keys(inMemoryCustomWorks).length > 0,
      messageAr: '',
    });
    return inMemoryCustomWorks;
  }

  if (inFlightSyncPromise && !forceRefresh) {
    return inFlightSyncPromise;
  }

  // Default path (boot / page refresh / navigation): ONLY read local + bundled + server mirror (/api/custom-works).
  // Zero automatic Firestore reads on page open/refresh so daily quota exhaustion can never hide TV series.
  if (!includeFirestore) {
    const runServerOnly = (async () => {
      const serverWorks = await fetchServerCustomWorksMirror();
      const merged: Record<string, CustomWorkRecord> = {
        ...bundled,
        ...inMemoryCustomWorks,
        ...localWorks,
        ...(serverWorks || {}),
      };
      inMemoryCustomWorks = merged;
      lastSyncedAtMs = Date.now();
      writeLocalCustomWorks(merged);
      writeLocalMeta(lastSyncedAtMs);

      if (isVerifiedAdminUser(auth.currentUser) && Object.keys(merged).length > 0) {
        void mirrorCustomWorksToServerIfAdmin(merged);
      }

      updateSyncStatus({
        state: 'ok',
        errorCode: undefined,
        lastSyncedAt: lastSyncedAtMs,
        fromCache: !serverWorks,
        messageAr: '',
      });
      emitCustomWorksUpdated();
      return inMemoryCustomWorks;
    })();

    inFlightSyncPromise = runServerOnly.finally(() => {
      inFlightSyncPromise = null;
    });
    return inFlightSyncPromise;
  }

  // Manual Admin-triggered Firestore sync
  updateSyncStatus({
    state: 'loading',
    lastAttemptAt: now,
    errorCode: undefined,
    messageAr: 'جاري مزامنة قائمة المسلسلات والأعمال من السحابة يدوياً...',
  });
  emitCustomWorksUpdated();

  const q = query(
    collection(db, CUSTOM_WORKS_COLLECTION),
    where('isPublic', '==', true),
    limit(CUSTOM_WORKS_QUERY_LIMIT)
  );

  const run = (async () => {
    const [cloudOutcome, serverOutcome] = await Promise.allSettled([
      withSyncTimeout(getDocs(q), CUSTOM_WORKS_TIMEOUT_MS),
      fetchServerCustomWorksMirror(),
    ]);

    const serverWorks =
      serverOutcome.status === 'fulfilled' && serverOutcome.value ? serverOutcome.value : null;

    if (cloudOutcome.status === 'fulfilled') {
      const cloudWorks: Record<string, CustomWorkRecord> = {};
      cloudOutcome.value.forEach((docSnap) => {
        cloudWorks[docSnap.id] = docDataToCustomWork(docSnap.id, docSnap.data());
      });

      const mergedWorks: Record<string, CustomWorkRecord> = {
        ...bundled,
        ...inMemoryCustomWorks,
        ...(serverWorks || {}),
        ...cloudWorks,
      };

      inMemoryCustomWorks = mergedWorks;
      lastSyncedAtMs = Date.now();
      writeLocalCustomWorks(mergedWorks);
      writeLocalMeta(lastSyncedAtMs);

      if (isVerifiedAdminUser(auth.currentUser) && Object.keys(mergedWorks).length > 0) {
        void mirrorCustomWorksToServerIfAdmin(mergedWorks);
      }

      updateSyncStatus({
        state: 'ok',
        errorCode: undefined,
        lastSyncedAt: lastSyncedAtMs,
        fromCache: false,
        messageAr: '',
      });
      emitCustomWorksUpdated();
      return inMemoryCustomWorks;
    }

    // Firestore manual sync hit quota/timeout/error: keep ALL cached/local/server TV works untouched!
    const error = cloudOutcome.reason;
    const classified = classifyCloudSyncError(error);
    console.warn('Manual custom works cloud sync fell back safely to local/server cache:', error);

    const mergedFallback: Record<string, CustomWorkRecord> = {
      ...bundled,
      ...inMemoryCustomWorks,
      ...(serverWorks || {}),
    };
    inMemoryCustomWorks = mergedFallback;
    lastSyncedAtMs = Date.now();
    writeLocalCustomWorks(mergedFallback);
    writeLocalMeta(lastSyncedAtMs);

    updateSyncStatus({
      state: serverWorks && Object.keys(serverWorks).length > 0 ? 'ok' : classified.state,
      errorCode: classified.errorCode,
      fromCache: Object.keys(mergedFallback).length > 0,
      messageAr: '',
    });
    emitCustomWorksUpdated();
    return inMemoryCustomWorks;
  })();

  inFlightSyncPromise = run.finally(() => {
    inFlightSyncPromise = null;
  });
  return inFlightSyncPromise;
}

export async function syncAllLocalCustomWorksToCloudAndServer(): Promise<{
  totalLocal: number;
  cloudSyncedCount: number;
  serverMirrored: boolean;
  cloudError?: string;
}> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    return { totalLocal: 0, cloudSyncedCount: 0, serverMirrored: false };
  }

  const allWorks = {
    ...sanitizeBundledWorks(bundledCustomWorks),
    ...inMemoryCustomWorks,
    ...readLocalCustomWorks(),
  };
  inMemoryCustomWorks = allWorks;
  const entries = Object.values(allWorks);
  let serverMirrored = false;

  if (entries.length > 0) {
    try {
      const idToken = await user.getIdToken();
      const compacted: Record<string, CustomWorkRecord> = {};
      for (const [id, rec] of Object.entries(allWorks)) {
        compacted[id] = compactRecordForMirror(rec);
      }
      const res = await fetch('/api/custom-works/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ works: compacted, allowEmpty: false }),
      });
      serverMirrored = res.ok;
    } catch {
      serverMirrored = false;
    }
  }

  let cloudSyncedCount = 0;
  let cloudError: string | undefined;
  try {
    const q = query(
      collection(db, CUSTOM_WORKS_COLLECTION),
      where('isPublic', '==', true),
      limit(CUSTOM_WORKS_QUERY_LIMIT)
    );
    const snap = await withSyncTimeout(getDocs(q), CUSTOM_WORKS_TIMEOUT_MS);
    const existingIds = new Set<string>();
    snap.forEach((docSnap) => existingIds.add(docSnap.id));

    const missing = entries.filter(
      (work) => !existingIds.has(work.workId) && VALID_ID_REGEX.test(work.workId)
    );
    const BATCH_SIZE = 100;
    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const chunk = missing.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const work of chunk) {
        batch.set(doc(db, CUSTOM_WORKS_COLLECTION, work.workId), {
          workId: work.workId,
          category: work.category,
          title: truncateUtf8(work.title, 200),
          originalTitle: truncateUtf8(work.originalTitle || '', 200),
          coverImage: truncateUtf8(work.coverImage || '', 400000),
          bannerImage: truncateUtf8(work.bannerImage || work.coverImage || '', 400000),
          genres: Array.isArray(work.genres) && work.genres.length > 0 ? work.genres : ['دراما'],
          dubStudio: truncateUtf8(work.dubStudio || 'إضافة المالك', 120),
          rating: typeof work.rating === 'number' ? work.rating : 9.0,
          seasonsCount: Math.max(1, work.seasonsCount || 1),
          episodesCount: Math.max(1, work.episodesCount || 1),
          synopsis: truncateUtf8(work.synopsis || '', 4000),
          isPublic: true,
          updatedByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      cloudSyncedCount += chunk.length;
    }
  } catch (err) {
    cloudError = err instanceof Error ? err.message : String(err);
  }

  return {
    totalLocal: entries.length,
    cloudSyncedCount,
    serverMirrored,
    cloudError,
  };
}

/**
 * Deterministic paginated fetch for custom works to reduce Firestore reads.
 */
export async function fetchCustomWorksPage(options?: {
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
}): Promise<{
  items: Record<string, CustomWorkRecord>;
  lastDoc: DocumentSnapshot | null;
  hasMore: boolean;
}> {
  const pageSize = Math.min(120, Math.max(10, options?.pageSize || 40));
  const constraints = [
    where('isPublic', '==', true),
    orderBy(documentId()),
    ...(options?.cursor ? [startAfter(options.cursor)] : []),
    limit(pageSize),
  ];
  const snap = await withSyncTimeout(
    getDocs(query(collection(db, CUSTOM_WORKS_COLLECTION), ...constraints)),
    CUSTOM_WORKS_TIMEOUT_MS
  );
  const items: Record<string, CustomWorkRecord> = {};
  snap.forEach((docSnap) => {
    items[docSnap.id] = docDataToCustomWork(docSnap.id, docSnap.data());
  });
  const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
  return {
    items,
    lastDoc,
    hasMore: snap.docs.length === pageSize,
  };
}

export function attachCustomWorksRealtimeListener(): () => void {
  const q = query(
    collection(db, CUSTOM_WORKS_COLLECTION),
    where('isPublic', '==', true),
    limit(CUSTOM_WORKS_QUERY_LIMIT)
  );
  return onSnapshot(
    q,
    (snap) => {
      const cloudWorks: Record<string, CustomWorkRecord> = {};
      snap.forEach((docSnap) => {
        cloudWorks[docSnap.id] = docDataToCustomWork(docSnap.id, docSnap.data());
      });

      const cloudCount = Object.keys(cloudWorks).length;
      const hadCache = Object.keys(inMemoryCustomWorks).length > 0;
      const isAdmin = isVerifiedAdminUser(auth.currentUser);

      // Protect visitors from transient empty snapshots wiping cached works.
      if (cloudCount === 0 && hadCache && !isAdmin) {
        updateSyncStatus({
          state: 'stale_cache',
          errorCode: 'empty_cloud_snapshot',
          fromCache: true,
          messageAr:
            'تم الاحتفاظ بالنسخة المحفوظة محلياً لأن التحديث الفوري أعاد قائمة فارغة.',
        });
        emitCustomWorksUpdated();
        return;
      }

      inMemoryCustomWorks = cloudWorks;
      lastSyncedAtMs = Date.now();
      writeLocalCustomWorks(cloudWorks);
      writeLocalMeta(lastSyncedAtMs);

      if (isAdmin && cloudCount > 0) {
        void mirrorCustomWorksToServerIfAdmin(cloudWorks);
      }

      const tvCount = countTvRecords(cloudWorks);
      updateSyncStatus({
        state: cloudCount === 0 || tvCount === 0 ? 'empty_cloud' : 'ok',
        errorCode: undefined,
        lastSyncedAt: lastSyncedAtMs,
        fromCache: false,
        messageAr:
          cloudCount === 0
            ? 'لا توجد أعمال منشورة في قاعدة البيانات حالياً.'
            : tvCount === 0
            ? 'لا توجد مسلسلات منشورة ضمن تصنيف المسلسلات (tv) حالياً.'
            : '',
      });

      emitCustomWorksUpdated();
    },
    (error) => {
      const classified = classifyCloudSyncError(error);
      console.warn('Custom works realtime listener warning:', error);
      updateSyncStatus({
        state: classified.state,
        errorCode: classified.errorCode,
        fromCache: Object.keys(inMemoryCustomWorks).length > 0,
        messageAr:
          Object.keys(inMemoryCustomWorks).length > 0
            ? `${classified.messageAr} تم الاحتفاظ بالنسخة المحفوظة محلياً.`
            : classified.messageAr,
      });
      emitCustomWorksUpdated();
    }
  );
}

export function getCustomWorkRecords(category?: CustomWorkCategory): CustomWorkRecord[] {
  const all = Object.values(inMemoryCustomWorks);
  const filtered = category ? all.filter((w) => w.category === category) : all;
  return filtered.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getCustomSeriesByCategory(category: CustomWorkCategory): DubSeries[] {
  return getCustomWorkRecords(category).map(buildDubSeriesFromCustomWork);
}

export async function saveCustomWorkToCloud(
  input: Omit<CustomWorkRecord, 'workId' | 'updatedAt'> & { workId?: string }
): Promise<CustomWorkRecord> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('يجب تسجيل الدخول بحساب المشرف لحفظ العمل في سحابة Firebase.');
  }

  const workId = (input.workId?.trim() || generateWorkId(input.category, input.title)).slice(0, 100);
  if (!VALID_ID_REGEX.test(workId)) {
    throw new Error('معرّف العمل غير صالح.');
  }

  const sanitizedTitle = truncateUtf8(input.title.trim(), 200);
  const sanitizedSynopsis = truncateUtf8(input.synopsis.trim(), 4000);
  const sanitizedCover = truncateUtf8(input.coverImage.trim(), 400000);
  const sanitizedBanner = truncateUtf8(input.bannerImage?.trim() || sanitizedCover, 400000);
  const sanitizedOriginal = truncateUtf8((input.originalTitle || '').trim(), 200);
  const sanitizedStudio = truncateUtf8((input.dubStudio || 'إضافة المالك').trim(), 120);
  const sanitizedGenres =
    input.genres
      .map((g) => truncateUtf8(g.trim(), 40))
      .filter(Boolean)
      .slice(0, 8);
  if (sanitizedGenres.length === 0) {
    sanitizedGenres.push(
      input.category === 'movie' ? 'سينما' : input.category === 'tv' ? 'دراما' : 'مغامرات'
    );
  }
  const sanitizedRating = Math.min(10, Math.max(0, Number(input.rating) || 9.0));
  const sanitizedSeasons =
    input.category === 'movie' ? 1 : Math.min(30, Math.max(1, Math.round(input.seasonsCount || 1)));
  const sanitizedEpisodes =
    input.category === 'movie' ? 1 : Math.min(300, Math.max(1, Math.round(input.episodesCount || 12)));

  if (!sanitizedTitle || !sanitizedCover || !sanitizedSynopsis) {
    throw new Error('يرجى إدخال الاسم وصورة الغلاف والوصف.');
  }

  const docPath = `${CUSTOM_WORKS_COLLECTION}/${workId}`;
  const docRef = doc(db, CUSTOM_WORKS_COLLECTION, workId);

  let existsOnCloud = false;
  try {
    const snap = await getDoc(docRef);
    existsOnCloud = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const payloadFields = {
    category: input.category,
    title: sanitizedTitle,
    originalTitle: sanitizedOriginal,
    coverImage: sanitizedCover,
    bannerImage: sanitizedBanner,
    genres: sanitizedGenres,
    dubStudio: sanitizedStudio,
    rating: sanitizedRating,
    seasonsCount: sanitizedSeasons,
    episodesCount: sanitizedEpisodes,
    synopsis: sanitizedSynopsis,
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  if (existsOnCloud) {
    try {
      await updateDoc(docRef, payloadFields);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        workId,
        ...payloadFields,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  const savedRecord: CustomWorkRecord = {
    workId,
    category: input.category,
    title: sanitizedTitle,
    originalTitle: sanitizedOriginal,
    coverImage: sanitizedCover,
    bannerImage: sanitizedBanner,
    genres: sanitizedGenres,
    dubStudio: sanitizedStudio,
    rating: sanitizedRating,
    seasonsCount: sanitizedSeasons,
    episodesCount: sanitizedEpisodes,
    synopsis: sanitizedSynopsis,
    updatedAt: new Date().toISOString(),
  };

  inMemoryCustomWorks = {
    ...inMemoryCustomWorks,
    [workId]: savedRecord,
  };
  writeLocalCustomWorks(inMemoryCustomWorks);
  void mirrorCustomWorksToServerIfAdmin(inMemoryCustomWorks, true);
  window.dispatchEvent(new CustomEvent(CUSTOM_WORKS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT));

  return savedRecord;
}

export async function deleteCustomWorkFromCloud(workId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('يجب تسجيل الدخول بحساب المشرف لحذف العمل.');
  }

  const docPath = `${CUSTOM_WORKS_COLLECTION}/${workId}`;
  try {
    await deleteDoc(doc(db, CUSTOM_WORKS_COLLECTION, workId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }

  const next = { ...inMemoryCustomWorks };
  delete next[workId];
  inMemoryCustomWorks = next;
  writeLocalCustomWorks(next);
  void mirrorCustomWorksToServerIfAdmin(next, true);
  window.dispatchEvent(new CustomEvent(CUSTOM_WORKS_UPDATED_EVENT));
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT));
}
