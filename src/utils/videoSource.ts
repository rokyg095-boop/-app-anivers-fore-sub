import bundledSavedSources from '../data/savedEpisodeSources.json';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentSnapshot,
  getDoc,
  getDocs,
  getDocsFromServer,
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
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  isVerifiedAdminUser,
  OperationType,
} from '../firebase.ts';

// Utilities for Google Drive direct streaming, multi-language VTT subtitles, and permanent Cloud + Server storage
export interface SubtitleTrack {
  id: string;
  lang: 'ar' | 'en' | string;
  label: string;
  src: string;
  default?: boolean;
}

export interface BackupDriveLink {
  id: string;
  url: string;
  accountLabel?: string;
}

const EPISODE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const EPISODE_SOURCES_COLLECTION = 'episodeSources';
const EPISODE_SOURCES_QUERY_LIMIT = 200;
const EPISODE_SOURCES_CACHE_TTL_MS = 10 * 60 * 1000;
let episodeSourcesLastCloudSyncAt: number | null = null;
let inFlightSourcesCloudFetch: Promise<Record<string, CustomEpisodeConfig>> | null = null;

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) return {};
  try {
    const idToken = await user.getIdToken();
    return idToken ? { Authorization: `Bearer ${idToken}` } : {};
  } catch {
    return {};
  }
}

/**
 * Extracts a Google Drive File ID from various link formats:
 * - https://drive.google.com/file/d/FILE_ID/view?usp=sharing
 * - https://drive.google.com/file/d/FILE_ID/preview
 * - https://drive.google.com/open?id=FILE_ID
 * - https://drive.google.com/uc?id=FILE_ID&export=download
 * - Bare FILE_ID (alphanumeric string with _ or -)
 */
function normalizeUrlCandidate(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  return urlMatch ? urlMatch[0] : trimmed;
}

export function extractDriveFileId(input: string): string | null {
  if (!input) return null;
  const trimmed = normalizeUrlCandidate(input);

  // Pattern 1: /file/d/FILE_ID or /file/u/0/d/FILE_ID or /d/FILE_ID
  const fileDMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{18,})/);
  if (fileDMatch && fileDMatch[1]) {
    return fileDMatch[1];
  }

  // Pattern 2: id=FILE_ID (covers drive.google.com/open?id=, uc?id=, drive.usercontent.google.com/download?id=)
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{18,})/);
  if (idParamMatch && idParamMatch[1]) {
    return idParamMatch[1];
  }

  // Pattern 3: Bare ID (alphanumeric/underscore/hyphen Google Drive file ID)
  if (/^[a-zA-Z0-9_-]{18,64}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Returns true if the provided string or URL refers to Google Drive
 */
export function isGoogleDriveSource(urlOrId: string): boolean {
  if (!urlOrId) return false;
  return (
    urlOrId.includes('drive.google.com') ||
    urlOrId.includes('docs.google.com') ||
    Boolean(extractDriveFileId(urlOrId))
  );
}

/**
 * Normalizes any Google Drive link (including /view, /preview, ?usp=sharing, etc.)
 * directly into the uncompressed highest quality direct stream/download URL:
 * https://drive.google.com/uc?export=download&id=FILE_ID
 */
export function normalizeDriveDirectUrl(fileIdOrUrl: string): string {
  if (!fileIdOrUrl) return '';
  const cleaned = normalizeUrlCandidate(fileIdOrUrl);
  const fileId = extractDriveFileId(cleaned);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return cleaned;
}

/**
 * Detects YouTube URLs and converts them to clean embeddable URLs if provided.
 */
export function getYouTubeEmbedUrl(url: string): string | null {
  if (!url) return null;
  const cleaned = normalizeUrlCandidate(url);
  const match = cleaned.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (match && match[1]) {
    return `https://www.youtube.com/embed/${match[1]}?autoplay=1&rel=0&playsinline=1`;
  }
  return null;
}

/**
 * Generates a direct stream/download URL for Google Drive files
 * Plays original uncompressed video file directly without Google's 360p/720p /view compression
 */
export function getDriveDirectStreamUrl(fileIdOrUrl: string): string {
  const fileId = extractDriveFileId(fileIdOrUrl) || fileIdOrUrl.trim();
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
}

/**
 * Generates an alternative streaming URL (docs.google.com)
 */
export function getDriveSecondaryStreamUrl(fileIdOrUrl: string): string {
  const fileId = extractDriveFileId(fileIdOrUrl) || fileIdOrUrl.trim();
  return `https://docs.google.com/uc?export=open&id=${fileId}`;
}

/**
 * Generates Google Drive's built-in preview URL as optional fallback
 */
export function getDrivePreviewUrl(fileIdOrUrl: string): string {
  const fileId = extractDriveFileId(fileIdOrUrl) || fileIdOrUrl.trim();
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

/**
 * Converts standard SubRip (.srt) text to WebVTT (.vtt) format
 */
export function convertSrtToVtt(srtContent: string): string {
  const vtt = 'WEBVTT\n\n';
  const normalized = srtContent
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');

  return vtt + normalized;
}

/**
 * Creates a Data URL or Blob URL from subtitle text
 */
export function createVttBlobUrl(vttContent: string): string {
  const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}

// Persistent Cloud (Firestore) + Server + Local Storage Manager for Episode Sources
export const CUSTOM_SOURCES_STORAGE_KEY = 'aniverse_custom_episode_sources_v1';
export const SOURCES_UPDATED_EVENT = 'aniverse_sources_updated';

export interface CustomEpisodeConfig {
  videoUrl?: string;
  driveLink?: string;
  accountLabel?: string;
  backupDriveLinks?: BackupDriveLink[];
  subtitles?: SubtitleTrack[];
  infoHash?: string;
  fileIndex?: number | null;
  updatedAt?: string;
}

export interface SaveEpisodeResult {
  savedToServer: boolean;
  savedToCloud: boolean;
  cloudError?: string;
}

export interface BatchSaveEpisodeResult {
  savedToServer: boolean;
  cloudSavedCount: number;
  cloudFailedCount: number;
  cloudError?: string;
}

export interface ResolvedServerOption {
  id: string;
  label: string;
  url: string;
}

export function getAvailableDriveServers(
  config?: CustomEpisodeConfig | null,
  fallbackDriveLink?: string
): ResolvedServerOption[] {
  const servers: ResolvedServerOption[] = [];
  const primary = config?.driveLink || fallbackDriveLink || '';
  if (primary.trim()) {
    servers.push({
      id: 'primary',
      label: config?.accountLabel?.trim() ? `السيرفر 1 (${config.accountLabel.trim()})` : 'السيرفر الأساسي 1',
      url: normalizeDriveDirectUrl(primary),
    });
  }

  if (Array.isArray(config?.backupDriveLinks)) {
    config.backupDriveLinks.forEach((b, idx) => {
      if (b?.url && b.url.trim()) {
        servers.push({
          id: b.id || `backup-${idx + 2}`,
          label: b.accountLabel?.trim()
            ? `سيرفر ${idx + 2} (${b.accountLabel.trim()})`
            : `سيرفر احتياطي ${idx + 2}`,
          url: normalizeDriveDirectUrl(b.url),
        });
      }
    });
  }

  return servers;
}

function readLocalStorageSources(): Record<string, CustomEpisodeConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_SOURCES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const MAX_LOCAL_SOURCES_CHARS = 1_000_000;

function writeLocalStorageSources(data: Record<string, CustomEpisodeConfig>): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(data);
    if (serialized.length > MAX_LOCAL_SOURCES_CHARS) {
      localStorage.removeItem(CUSTOM_SOURCES_STORAGE_KEY);
      return;
    }
    localStorage.setItem(CUSTOM_SOURCES_STORAGE_KEY, serialized);
  } catch (e) {
    const isQuota =
      e instanceof DOMException &&
      (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    try {
      localStorage.removeItem(CUSTOM_SOURCES_STORAGE_KEY);
    } catch {
      // ignore storage cleanup errors
    }
    if (!isQuota) {
      console.warn('Could not cache episode sources locally (cloud sync remains active):', e);
    }
  }
}

let inMemorySources: Record<string, CustomEpisodeConfig> = {
  ...(bundledSavedSources as Record<string, CustomEpisodeConfig>),
  ...readLocalStorageSources(),
};

export function truncateUtf8(input: string, maxBytes: number): string {
  if (!input || maxBytes <= 0) return '';
  const encoder = new TextEncoder();
  if (encoder.encode(input).length <= maxBytes) return input;
  let result = '';
  let usedBytes = 0;
  for (const ch of input) {
    const chBytes = encoder.encode(ch).length;
    if (usedBytes + chBytes > maxBytes) break;
    result += ch;
    usedBytes += chBytes;
  }
  return result;
}

function sanitizeEpisodeConfigForBlueprint(config: CustomEpisodeConfig): CustomEpisodeConfig {
  const driveLink = truncateUtf8(
    config.driveLink ? normalizeDriveDirectUrl(config.driveLink) : '',
    1000
  );
  const videoUrl = truncateUtf8(
    config.videoUrl ? normalizeDriveDirectUrl(config.videoUrl) : driveLink,
    1000
  );
  const accountLabel = truncateUtf8((config.accountLabel || '').trim(), 120);

  const backupDriveLinks = Array.isArray(config.backupDriveLinks)
    ? config.backupDriveLinks
        .filter((b) => b && b.url && b.url.trim())
        .slice(0, 10)
        .map((b, i) => ({
          id: truncateUtf8(String(b.id || `backup-${Date.now()}-${i}`), 80),
          url: truncateUtf8(normalizeDriveDirectUrl(b.url), 1000),
          accountLabel: truncateUtf8(String(b.accountLabel || '').trim(), 120),
        }))
    : [];

  const subtitles = Array.isArray(config.subtitles)
    ? config.subtitles.slice(0, 10).map((s, i) => ({
        id: truncateUtf8(String(s.id || `sub-${i}`), 60),
        lang: truncateUtf8(String(s.lang || 'ar'), 24),
        label: truncateUtf8(String(s.label || 'Subtitle'), 80),
        src: truncateUtf8(String(s.src || ''), 500),
        default: Boolean(s.default),
      }))
    : [];

  const rawHash = typeof config.infoHash === 'string' ? config.infoHash.trim().toLowerCase() : '';
  const infoHash = /^[a-f0-9]{40}$/.test(rawHash) ? rawHash : '';
  const rawFileIndex = config.fileIndex;
  const fileIndex =
    rawFileIndex !== undefined &&
    rawFileIndex !== null &&
    Number.isInteger(Number(rawFileIndex)) &&
    Number(rawFileIndex) >= 0 &&
    Number(rawFileIndex) <= 5000
      ? Number(rawFileIndex)
      : null;

  return {
    driveLink,
    videoUrl: videoUrl || driveLink,
    accountLabel,
    backupDriveLinks,
    subtitles,
    infoHash,
    fileIndex,
    updatedAt: config.updatedAt || new Date().toISOString(),
  };
}

function docDataToCustomConfig(data: Record<string, unknown>): CustomEpisodeConfig {
  const rawUpdatedAt = data.updatedAt;
  let isoUpdatedAt: string | undefined;
  if (rawUpdatedAt instanceof Timestamp) {
    isoUpdatedAt = rawUpdatedAt.toDate().toISOString();
  } else if (typeof rawUpdatedAt === 'string') {
    isoUpdatedAt = rawUpdatedAt;
  }

  const rawHash = typeof data.infoHash === 'string' ? data.infoHash.trim().toLowerCase() : '';
  const infoHash = /^[a-f0-9]{40}$/.test(rawHash) ? rawHash : '';
  const fileIndex =
    typeof data.fileIndex === 'number' &&
    Number.isInteger(data.fileIndex) &&
    data.fileIndex >= 0 &&
    data.fileIndex <= 5000
      ? data.fileIndex
      : null;

  return {
    driveLink: typeof data.driveLink === 'string' ? data.driveLink : '',
    videoUrl: typeof data.videoUrl === 'string' ? data.videoUrl : '',
    accountLabel: typeof data.accountLabel === 'string' ? data.accountLabel : '',
    backupDriveLinks: Array.isArray(data.backupDriveLinks)
      ? (data.backupDriveLinks as BackupDriveLink[])
      : [],
    subtitles: Array.isArray(data.subtitles) ? (data.subtitles as SubtitleTrack[]) : [],
    infoHash,
    fileIndex,
    updatedAt: isoUpdatedAt,
  };
}

/**
 * Fetch a deterministic paginated slice of public episode links from Firestore.
 */
export async function fetchEpisodeSourcesPage(options?: {
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
}): Promise<{
  items: Record<string, CustomEpisodeConfig>;
  lastDoc: DocumentSnapshot | null;
  hasMore: boolean;
}> {
  const pageSize = Math.min(200, Math.max(10, options?.pageSize || 100));
  const constraints = [
    where('isPublic', '==', true),
    orderBy(documentId()),
    ...(options?.cursor ? [startAfter(options.cursor)] : []),
    limit(pageSize),
  ];
  const q = query(collection(db, EPISODE_SOURCES_COLLECTION), ...constraints);
  const snap = await getDocs(q);
  const items: Record<string, CustomEpisodeConfig> = {};
  snap.forEach((docSnap) => {
    items[docSnap.id] = docDataToCustomConfig(docSnap.data());
  });
  const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
  return {
    items,
    lastDoc,
    hasMore: snap.docs.length === pageSize,
  };
}

/**
 * Fetch bounded public episode links from Firestore with TTL caching and in-flight deduplication.
 */
export async function fetchEpisodeSourcesFromCloud(options?: {
  forceRefresh?: boolean;
}): Promise<Record<string, CustomEpisodeConfig>> {
  if (
    !options?.forceRefresh &&
    episodeSourcesLastCloudSyncAt !== null &&
    Date.now() - episodeSourcesLastCloudSyncAt < EPISODE_SOURCES_CACHE_TTL_MS &&
    Object.keys(inMemorySources).length > 0
  ) {
    return inMemorySources;
  }
  if (inFlightSourcesCloudFetch && !options?.forceRefresh) {
    return inFlightSourcesCloudFetch;
  }

  const q = query(
    collection(db, EPISODE_SOURCES_COLLECTION),
    where('isPublic', '==', true),
    limit(EPISODE_SOURCES_QUERY_LIMIT)
  );
  const run = (async () => {
    try {
      const snap = await getDocs(q);
      const cloudSources: Record<string, CustomEpisodeConfig> = {};
      snap.forEach((docSnap) => {
        cloudSources[docSnap.id] = docDataToCustomConfig(docSnap.data());
      });
      episodeSourcesLastCloudSyncAt = Date.now();
      return cloudSources;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, EPISODE_SOURCES_COLLECTION);
    } finally {
      inFlightSourcesCloudFetch = null;
    }
  })();

  inFlightSourcesCloudFetch = run;
  return run;
}

/**
 * Subscribe to real-time updates from Firestore (bounded by limit; attached only when user is authenticated).
 */
export function attachRealtimeCloudListener(): () => void {
  const q = query(
    collection(db, EPISODE_SOURCES_COLLECTION),
    where('isPublic', '==', true),
    limit(EPISODE_SOURCES_QUERY_LIMIT)
  );
  return onSnapshot(
    q,
    (snap) => {
      const cloudSources: Record<string, CustomEpisodeConfig> = {};
      snap.forEach((docSnap) => {
        cloudSources[docSnap.id] = docDataToCustomConfig(docSnap.data());
      });

      inMemorySources = {
        ...(bundledSavedSources as Record<string, CustomEpisodeConfig>),
        ...inMemorySources,
        ...cloudSources,
      };
      episodeSourcesLastCloudSyncAt = Date.now();
      writeLocalStorageSources(inMemorySources);
      window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { cloudSynced: true } }));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, EPISODE_SOURCES_COLLECTION);
    }
  );
}

/**
 * Syncs saved episode links from both backend disk API and Firestore cloud storage.
 */
export async function syncEpisodeSourcesFromServer(
  options: { includeFirestore?: boolean } = {}
): Promise<Record<string, CustomEpisodeConfig>> {
  if (typeof window === 'undefined') return inMemorySources;

  let serverSources: Record<string, CustomEpisodeConfig> = {};
  try {
    const res = await fetch('/api/episode-sources', { cache: 'no-store' });
    if (res.ok) {
      const payload = await res.json();
      if (payload?.sources && typeof payload.sources === 'object') {
        serverSources = payload.sources;
      }
    }
  } catch {
    // Ignore transient local backend errors when running static preview
  }

  let cloudSources: Record<string, CustomEpisodeConfig> = {};
  if (options.includeFirestore) {
    try {
      cloudSources = await fetchEpisodeSourcesFromCloud();
    } catch (err) {
      console.warn('Manual episode sources cloud sync warning:', err);
    }
  }

  const localSources = readLocalStorageSources();
  const localOnlyEntries: Record<string, CustomEpisodeConfig> = {};

  for (const [epId, cfg] of Object.entries(localSources)) {
    if (
      !serverSources[epId] &&
      (cfg?.driveLink || cfg?.videoUrl || (cfg?.backupDriveLinks && cfg.backupDriveLinks.length > 0))
    ) {
      localOnlyEntries[epId] = cfg;
    }
  }

  let merged: Record<string, CustomEpisodeConfig> = {
    ...(bundledSavedSources as Record<string, CustomEpisodeConfig>),
    ...localSources,
    ...serverSources,
    ...cloudSources,
  };

  if (Object.keys(localOnlyEntries).length > 0 && isVerifiedAdminUser(auth.currentUser)) {
    try {
      const authHeaders = await getAdminAuthHeaders();
      if (authHeaders.Authorization) {
        const pushRes = await fetch('/api/episode-sources/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ mode: 'merge', sources: localOnlyEntries }),
        });
        if (pushRes.ok) {
          const pushData = await pushRes.json();
          if (pushData?.sources) {
            merged = { ...pushData.sources, ...cloudSources };
          }
        }
      }
    } catch {
      // Ignore transient upload error
    }
  }

  inMemorySources = merged;
  writeLocalStorageSources(merged);
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { synced: true } }));
  return inMemorySources;
}

export function getAllCustomEpisodeSources(): Record<string, CustomEpisodeConfig> {
  if (typeof window === 'undefined') return inMemorySources;
  const local = readLocalStorageSources();
  inMemorySources = {
    ...(bundledSavedSources as Record<string, CustomEpisodeConfig>),
    ...inMemorySources,
    ...local,
  };
  return inMemorySources;
}

export function getCustomEpisodeSource(episodeId: string): CustomEpisodeConfig | null {
  const all = getAllCustomEpisodeSources();
  return all[episodeId] || null;
}

async function upsertEpisodeSourceInCloud(
  episodeId: string,
  entry: CustomEpisodeConfig,
  knownExists?: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('ADMIN_AUTH_REQUIRED');
  }
  if (!EPISODE_ID_PATTERN.test(episodeId) || episodeId.length > 128) {
    throw new Error(`Invalid episodeId for Firestore: ${episodeId}`);
  }

  const sanitized = sanitizeEpisodeConfigForBlueprint(entry);
  const docPath = `${EPISODE_SOURCES_COLLECTION}/${episodeId}`;
  const docRef = doc(db, EPISODE_SOURCES_COLLECTION, episodeId);

  let existsOnCloud = Boolean(knownExists);
  if (typeof knownExists !== 'boolean') {
    try {
      const existingSnap = await getDoc(docRef);
      existsOnCloud = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  }

  if (existsOnCloud) {
    try {
      await updateDoc(docRef, {
        driveLink: sanitized.driveLink || '',
        videoUrl: sanitized.videoUrl || sanitized.driveLink || '',
        accountLabel: sanitized.accountLabel || '',
        backupDriveLinks: sanitized.backupDriveLinks || [],
        subtitles: sanitized.subtitles || [],
        infoHash: sanitized.infoHash || '',
        fileIndex: sanitized.fileIndex ?? null,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        episodeId,
        driveLink: sanitized.driveLink || '',
        videoUrl: sanitized.videoUrl || sanitized.driveLink || '',
        accountLabel: sanitized.accountLabel || '',
        backupDriveLinks: sanitized.backupDriveLinks || [],
        subtitles: sanitized.subtitles || [],
        infoHash: sanitized.infoHash || '',
        fileIndex: sanitized.fileIndex ?? null,
        isPublic: true,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

/**
 * Syncs all existing local/server episode sources to Firebase Firestore once signed in as admin.
 */
export async function syncAllLocalSourcesToCloud(options?: {
  silentOffline?: boolean;
}): Promise<{ syncedCount: number }> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    return { syncedCount: 0 };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (options?.silentOffline) {
      return { syncedCount: 0 };
    }
    throw new Error('تعذر المزامنة لعدم توفر اتصال بالإنترنت حالياً.');
  }

  const allLocal = getAllCustomEpisodeSources();
  const q = query(
    collection(db, EPISODE_SOURCES_COLLECTION),
    where('isPublic', '==', true),
    limit(EPISODE_SOURCES_QUERY_LIMIT)
  );

  const cloudExisting: Record<string, CustomEpisodeConfig> = {};
  try {
    const snap = await getDocsFromServer(q);
    snap.forEach((docSnap) => {
      cloudExisting[docSnap.id] = docDataToCustomConfig(docSnap.data());
    });
  } catch (error) {
    if (options?.silentOffline && isFirestoreOfflineError(error)) {
      console.warn('Auto cloud migration skipped while Firestore backend is unreachable.');
      return { syncedCount: 0 };
    }
    handleFirestoreError(error, OperationType.LIST, EPISODE_SOURCES_COLLECTION);
  }

  let syncedCount = 0;
  for (const [epId, cfg] of Object.entries(allLocal)) {
    if (!cloudExisting[epId] && EPISODE_ID_PATTERN.test(epId)) {
      try {
        await upsertEpisodeSourceInCloud(epId, cfg, false);
        syncedCount += 1;
      } catch (err) {
        if (options?.silentOffline && isFirestoreOfflineError(err)) {
          console.warn('Auto cloud migration paused while offline.');
          return { syncedCount };
        }
        throw err;
      }
    }
  }
  return { syncedCount };
}

export async function saveCustomEpisodeSource(
  episodeId: string,
  config: CustomEpisodeConfig
): Promise<SaveEpisodeResult> {
  if (typeof window === 'undefined') {
    return { savedToServer: false, savedToCloud: false };
  }

  const sanitized = sanitizeEpisodeConfigForBlueprint({
    ...inMemorySources[episodeId],
    ...config,
    updatedAt: new Date().toISOString(),
  });

  inMemorySources = {
    ...getAllCustomEpisodeSources(),
    [episodeId]: sanitized,
  };

  writeLocalStorageSources(inMemorySources);
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { episodeId } }));

  let savedToServer = false;
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(`/api/episode-sources/${encodeURIComponent(episodeId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(sanitized),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.sources) {
        inMemorySources = { ...data.sources, [episodeId]: sanitized };
        writeLocalStorageSources(inMemorySources);
      }
      savedToServer = true;
    }
  } catch (e) {
    console.error('Failed to persist episode source to server:', e);
  }

  let savedToCloud = false;
  let cloudError: string | undefined;
  if (auth.currentUser && isVerifiedAdminUser(auth.currentUser)) {
    try {
      await upsertEpisodeSourceInCloud(episodeId, sanitized);
      savedToCloud = true;
    } catch (err) {
      cloudError = err instanceof Error ? err.message : String(err);
    }
  } else {
    cloudError = 'ADMIN_AUTH_REQUIRED';
  }

  return { savedToServer, savedToCloud, cloudError };
}

export async function saveCustomEpisodeSourcesBatch(
  entries: Array<{ episodeId: string; config: CustomEpisodeConfig }>,
  onProgress?: (done: number, total: number) => void
): Promise<BatchSaveEpisodeResult> {
  if (typeof window === 'undefined' || entries.length === 0) {
    return { savedToServer: false, cloudSavedCount: 0, cloudFailedCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const existingAll = getAllCustomEpisodeSources();
  const sanitizedMap: Record<string, CustomEpisodeConfig> = {};
  const validItems: Array<{ episodeId: string; config: CustomEpisodeConfig }> = [];

  for (const item of entries) {
    const cleanId = String(item.episodeId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 120);
    if (!cleanId || !EPISODE_ID_PATTERN.test(cleanId)) continue;
    const sanitized = sanitizeEpisodeConfigForBlueprint({
      ...existingAll[cleanId],
      ...item.config,
      updatedAt: nowIso,
    });
    sanitizedMap[cleanId] = sanitized;
    validItems.push({ episodeId: cleanId, config: sanitized });
  }

  if (validItems.length === 0) {
    return { savedToServer: false, cloudSavedCount: 0, cloudFailedCount: 0 };
  }

  inMemorySources = {
    ...existingAll,
    ...sanitizedMap,
  };
  writeLocalStorageSources(inMemorySources);
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { batch: true } }));

  let savedToServer = false;
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/episode-sources/bulk/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ mode: 'merge', sources: sanitizedMap }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.sources) {
        inMemorySources = { ...data.sources, ...sanitizedMap };
        writeLocalStorageSources(inMemorySources);
      }
      savedToServer = true;
    }
  } catch (e) {
    console.error('Failed to persist batch episode sources to server:', e);
  }

  if (!auth.currentUser || !isVerifiedAdminUser(auth.currentUser)) {
    return {
      savedToServer,
      cloudSavedCount: 0,
      cloudFailedCount: validItems.length,
      cloudError: 'ADMIN_AUTH_REQUIRED',
    };
  }

  const user = auth.currentUser;
  let cloudSavedCount = 0;
  let cloudFailedCount = 0;
  let firstCloudError: string | undefined;

  // Read existing IDs once (single bounded query) and commit in batches to cut Firestore reads & writes.
  const existingIds = new Set<string>();
  try {
    const snap = await getDocs(
      query(
        collection(db, EPISODE_SOURCES_COLLECTION),
        where('isPublic', '==', true),
        limit(EPISODE_SOURCES_QUERY_LIMIT)
      )
    );
    snap.forEach((docSnap) => existingIds.add(docSnap.id));
  } catch {
    // Proceed with per-item merge fallback below if listing fails
  }

  const BATCH_SIZE = 200;
  for (let i = 0; i < validItems.length; i += BATCH_SIZE) {
    const chunk = validItems.slice(i, i + BATCH_SIZE);
    try {
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const docRef = doc(db, EPISODE_SOURCES_COLLECTION, entry.episodeId);
        const s = entry.config;
        if (existingIds.has(entry.episodeId)) {
          batch.update(docRef, {
            driveLink: s.driveLink || '',
            videoUrl: s.videoUrl || s.driveLink || '',
            accountLabel: s.accountLabel || '',
            backupDriveLinks: s.backupDriveLinks || [],
            subtitles: s.subtitles || [],
            infoHash: s.infoHash || '',
            fileIndex: s.fileIndex ?? null,
            updatedByUid: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(docRef, {
            episodeId: entry.episodeId,
            driveLink: s.driveLink || '',
            videoUrl: s.videoUrl || s.driveLink || '',
            accountLabel: s.accountLabel || '',
            backupDriveLinks: s.backupDriveLinks || [],
            subtitles: s.subtitles || [],
            infoHash: s.infoHash || '',
            fileIndex: s.fileIndex ?? null,
            isPublic: true,
            updatedByUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      cloudSavedCount += chunk.length;
    } catch (batchErr) {
      if (!firstCloudError) {
        firstCloudError = batchErr instanceof Error ? batchErr.message : String(batchErr);
      }
      // Fallback per item with knownExists hint so partial failures report accurately
      const settled = await Promise.allSettled(
        chunk.map((entry) =>
          upsertEpisodeSourceInCloud(entry.episodeId, entry.config, existingIds.has(entry.episodeId))
        )
      );
      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') {
          cloudSavedCount += 1;
        } else {
          cloudFailedCount += 1;
          if (!firstCloudError) {
            firstCloudError =
              outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
          }
        }
      }
    }
    onProgress?.(Math.min(validItems.length, i + chunk.length), validItems.length);
  }

  if (cloudSavedCount > 0) {
    episodeSourcesLastCloudSyncAt = Date.now();
    window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { cloudSynced: true } }));
  }

  return {
    savedToServer,
    cloudSavedCount,
    cloudFailedCount,
    cloudError: firstCloudError,
  };
}

export async function removeCustomEpisodeSource(episodeId: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const all = { ...getAllCustomEpisodeSources() };
  delete all[episodeId];
  inMemorySources = all;
  writeLocalStorageSources(inMemorySources);
  window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { episodeId } }));

  let serverOk = false;
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(`/api/episode-sources/${encodeURIComponent(episodeId)}`, {
      method: 'DELETE',
      headers: authHeaders.Authorization ? authHeaders : undefined,
    });
    serverOk = res.ok;
  } catch (e) {
    console.error('Failed to delete episode source on server:', e);
  }

  if (auth.currentUser && isVerifiedAdminUser(auth.currentUser) && EPISODE_ID_PATTERN.test(episodeId)) {
    const docPath = `${EPISODE_SOURCES_COLLECTION}/${episodeId}`;
    try {
      await deleteDoc(doc(db, EPISODE_SOURCES_COLLECTION, episodeId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  }

  return serverOk;
}

export function exportCustomSourcesBackup(): string {
  const all = getAllCustomEpisodeSources();
  return JSON.stringify(all, null, 2);
}

export function downloadEpisodeSourcesBackupFile(): void {
  if (typeof window === 'undefined') return;
  const json = exportCustomSourcesBackup();
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `aniverse-links-backup-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function importCustomSourcesBackup(
  jsonString: string,
  mode: 'merge' | 'replace' = 'merge'
): Promise<boolean> {
  try {
    const parsed = JSON.parse(jsonString);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const next =
        mode === 'replace'
          ? parsed
          : {
              ...getAllCustomEpisodeSources(),
              ...parsed,
            };

      inMemorySources = next;
      writeLocalStorageSources(next);
      window.dispatchEvent(new CustomEvent(SOURCES_UPDATED_EVENT, { detail: { imported: true } }));

      try {
        const authHeaders = await getAdminAuthHeaders();
        const res = await fetch('/api/episode-sources/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ mode, sources: parsed }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.sources) {
            inMemorySources = data.sources;
            writeLocalStorageSources(inMemorySources);
          }
        }
      } catch {
        // Keep local copy even if offline
      }

      if (auth.currentUser && isVerifiedAdminUser(auth.currentUser)) {
        for (const [epId, cfg] of Object.entries(parsed as Record<string, CustomEpisodeConfig>)) {
          if (EPISODE_ID_PATTERN.test(epId) && cfg && typeof cfg === 'object') {
            await upsertEpisodeSourceInCloud(epId, cfg);
          }
        }
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Default multi-language VTT subtitle tracks ready to test
export const DEFAULT_SUBTITLE_TRACKS: SubtitleTrack[] = [
  {
    id: 'sub-ar',
    lang: 'ar',
    label: 'العربية (Arabic)',
    src: '/subtitles/arabic.vtt',
    default: true,
  },
  {
    id: 'sub-en',
    lang: 'en',
    label: 'English (الإنجليزية)',
    src: '/subtitles/english.vtt',
    default: false,
  },
];
