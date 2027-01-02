import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogleAdmin,
} from '../firebase.ts';

export type WatchPartyServerEngine = 'nexstream' | 'native' | 'embed';
export type WatchPartyCategory = 'anime' | 'movie' | 'dubbed' | 'tv';

export interface WatchPartyRoom {
  roomCode: string;
  hostUid: string;
  hostName: string;
  seriesId: string;
  seriesTitle: string;
  seriesCategory: WatchPartyCategory;
  tmdbId: number;
  seasonNumber: number;
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  serverEngine: WatchPartyServerEngine;
  isPlaying: boolean;
  currentTime: number;
  manualTimestampText: string;
  playbackRevision: number;
  status: 'active' | 'ended';
  syncedTimestamp?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WatchPartyParticipant {
  roomCode: string;
  userId: string;
  displayName: string;
  isHost: boolean;
  reportedTime: number;
  joinedAt?: Timestamp | null;
  lastSeenAt?: Timestamp | null;
}

export interface WatchPartyMessage {
  messageId: string;
  roomCode: string;
  senderUid: string;
  senderName: string;
  text: string;
  kind: 'chat' | 'system';
  createdAt?: Timestamp | null;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code);
}

export function generateRoomCode(): string {
  let out = '';
  const values =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? crypto.getRandomValues(new Uint8Array(6))
      : null;
  for (let i = 0; i < 6; i++) {
    const idx = values
      ? values[i] % ROOM_CODE_ALPHABET.length
      : Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    out += ROOM_CODE_ALPHABET[idx];
  }
  return out;
}

function sanitizeDocId(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 128);
  if (cleaned && SAFE_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

function sanitizeCategory(raw: string | undefined): WatchPartyCategory {
  if (raw === 'anime' || raw === 'movie' || raw === 'dubbed' || raw === 'tv') {
    return raw;
  }
  return 'tv';
}

function sanitizeInt(raw: number | undefined, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeSeconds(raw: number | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(86400, Math.round(n * 10) / 10);
}

/**
 * Returns a privacy-safe display name (never exposes full email address).
 */
export function getSafeUserDisplayName(user: User | null, customName?: string): string {
  const preferred = (customName || '').trim();
  if (preferred) return preferred.slice(0, 60);
  const fromProfile = (user?.displayName || '').trim();
  if (fromProfile) return fromProfile.slice(0, 60);
  const email = (user?.email || '').trim();
  if (email && email.includes('@')) {
    const prefix = email.split('@')[0].replace(/[^\p{L}\p{N}_\-.\s]/gu, '').trim();
    if (prefix) return prefix.slice(0, 60);
  }
  return 'مشاهد';
}

export async function ensureWatchPartyUser(): Promise<User> {
  if (auth.currentUser && auth.currentUser.emailVerified) {
    return auth.currentUser;
  }
  const user = await signInWithGoogleAdmin();
  if (!user.emailVerified) {
    throw new Error('يجب أن يكون حساب Google مفعّلاً وموثّقاً للانضمام إلى Watch Party.');
  }
  return user;
}

export function formatTimestampMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function parseTimestampMMSS(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const parts = cleaned.split(':').map((p) => Number(p.trim()));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 1) return Math.min(86400, parts[0]);
  if (parts.length === 2) return Math.min(86400, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.min(86400, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return null;
}

export function buildWatchPartyShareUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.searchParams.set('party', sanitizeRoomCode(roomCode));
  return url.toString();
}

export const WATCH_PARTY_STALE_MS = 12_000;
const WP_SYNC_PREFIX = '[WP_SYNC:';

export type WatchPartySyncState = 'waiting' | 'ready';
export type WatchPartySyncReason = 'buffering' | 'offline' | 'disconnected' | 'syncing';

export interface WatchPartySyncSignal {
  state: WatchPartySyncState;
  reason: WatchPartySyncReason;
  userId: string;
  timeSec: number;
  createdAtMs: number;
}

export function getWatchPartySyncedTimestamp(room: WatchPartyRoom | null | undefined): number {
  if (!room) return Date.now();
  if (room.updatedAt && typeof room.updatedAt.toMillis === 'function') {
    return room.updatedAt.toMillis();
  }
  if (typeof room.syncedTimestamp === 'number' && Number.isFinite(room.syncedTimestamp) && room.syncedTimestamp > 0) {
    return room.syncedTimestamp;
  }
  return Date.now();
}

export function normalizeWatchPartyRoom(raw: WatchPartyRoom): WatchPartyRoom {
  return {
    ...raw,
    seasonNumber: sanitizeInt(raw.seasonNumber, 1, 100, 1),
    episodeNumber: sanitizeInt(raw.episodeNumber, 1, 2000, 1),
    currentTime: sanitizeSeconds(raw.currentTime),
    syncedTimestamp: getWatchPartySyncedTimestamp(raw),
  };
}

export function formatWatchPartySyncSignal(
  userId: string,
  state: WatchPartySyncState,
  reason: WatchPartySyncReason,
  timeSec: number
): string {
  const safeUid = sanitizeDocId(userId, 'user').slice(0, 64);
  const safeTime = sanitizeSeconds(timeSec);
  return `${WP_SYNC_PREFIX}${state}:${reason}:${safeUid}:${safeTime}]`;
}

export function isWatchPartySyncSignal(text: string | undefined): boolean {
  return typeof text === 'string' && text.startsWith(WP_SYNC_PREFIX);
}

export function parseWatchPartySyncSignal(
  message: WatchPartyMessage
): WatchPartySyncSignal | null {
  if (!message || !isWatchPartySyncSignal(message.text)) return null;
  const match = message.text.match(
    /^\[WP_SYNC:(waiting|ready):(buffering|offline|disconnected|syncing):([a-zA-Z0-9_-]{1,64}):(\d+(?:\.\d+)?)\]$/
  );
  if (!match) return null;
  const createdAtMs =
    message.createdAt && typeof message.createdAt.toMillis === 'function'
      ? message.createdAt.toMillis()
      : 0;
  return {
    state: match[1] as WatchPartySyncState,
    reason: match[2] as WatchPartySyncReason,
    userId: message.senderUid || match[3],
    timeSec: sanitizeSeconds(Number(match[4])),
    createdAtMs,
  };
}

export interface CreateWatchPartyParams {
  seriesId: string;
  seriesTitle: string;
  seriesCategory?: string;
  tmdbId?: number;
  seasonNumber?: number;
  episodeId: string;
  episodeNumber?: number;
  episodeTitle: string;
  serverEngine: WatchPartyServerEngine;
  currentTime?: number;
  isPlaying?: boolean;
  displayName?: string;
}

export async function createWatchPartyRoom(
  params: CreateWatchPartyParams
): Promise<WatchPartyRoom> {
  const user = await ensureWatchPartyUser();
  const displayName = getSafeUserDisplayName(user, params.displayName);

  // Pick a unique 6-character code (up to 4 collision checks)
  let roomCode = generateRoomCode();
  for (let attempt = 0; attempt < 4; attempt++) {
    const candidateRef = doc(db, 'watchParties', roomCode);
    const snap = await getDoc(candidateRef);
    if (!snap.exists()) break;
    roomCode = generateRoomCode();
  }

  const roomRef = doc(db, 'watchParties', roomCode);
  const participantRef = doc(db, 'watchParties', roomCode, 'participants', user.uid);
  const nowTime = sanitizeSeconds(params.currentTime);

  const roomData = {
    roomCode,
    hostUid: user.uid,
    hostName: displayName,
    seriesId: sanitizeDocId(params.seriesId, 'series-item'),
    seriesTitle: (params.seriesTitle || 'عمل').trim().slice(0, 200),
    seriesCategory: sanitizeCategory(params.seriesCategory),
    tmdbId: sanitizeInt(params.tmdbId, 0, 100000000, 0),
    seasonNumber: sanitizeInt(params.seasonNumber, 1, 100, 1),
    episodeId: sanitizeDocId(params.episodeId, 'ep-1'),
    episodeNumber: sanitizeInt(params.episodeNumber, 1, 2000, 1),
    episodeTitle: (params.episodeTitle || 'الحلقة').trim().slice(0, 200),
    serverEngine: params.serverEngine,
    isPlaying: Boolean(params.isPlaying),
    currentTime: nowTime,
    manualTimestampText: formatTimestampMMSS(nowTime).slice(0, 16),
    playbackRevision: 1,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(roomRef, roomData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `watchParties/${roomCode}`);
  }

  try {
    await setDoc(participantRef, {
      roomCode,
      userId: user.uid,
      displayName,
      isHost: true,
      reportedTime: nowTime,
      joinedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `watchParties/${roomCode}/participants/${user.uid}`
    );
  }

  try {
    await sendWatchPartyMessage(
      roomCode,
      `أنشأ ${displayName} غرفة Watch Party بالكود ${roomCode}`,
      'system',
      displayName
    );
  } catch {
    // Non-blocking welcome message
  }

  return normalizeWatchPartyRoom({
    ...roomData,
    syncedTimestamp: Date.now(),
    createdAt: null,
    updatedAt: null,
  });
}

export async function joinWatchPartyRoom(
  rawCode: string,
  customDisplayName?: string
): Promise<WatchPartyRoom> {
  const roomCode = sanitizeRoomCode(rawCode);
  if (!isValidRoomCode(roomCode)) {
    throw new Error('كود الغرفة يجب أن يتكوّن من 6 أحرف أو أرقام إنجليزية.');
  }

  const user = await ensureWatchPartyUser();
  const displayName = getSafeUserDisplayName(user, customDisplayName);

  const roomRef = doc(db, 'watchParties', roomCode);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `watchParties/${roomCode}`);
  }

  if (!roomSnap.exists()) {
    throw new Error('لم يتم العثور على غرفة بهذا الكود. تأكد من صحة الكود أو اطلب من المضيف إنشاء غرفة جديدة.');
  }

  const room = roomSnap.data() as WatchPartyRoom;
  if (room.status === 'ended') {
    throw new Error('انتهت هذه الغرفة من قِبل المضيف.');
  }

  const participantRef = doc(db, 'watchParties', roomCode, 'participants', user.uid);
  const existingParticipant = await getDoc(participantRef).catch(() => null);
  const isHost = room.hostUid === user.uid;

  try {
    if (existingParticipant && existingParticipant.exists()) {
      await updateDoc(participantRef, {
        displayName,
        lastSeenAt: serverTimestamp(),
      });
    } else {
      await setDoc(participantRef, {
        roomCode,
        userId: user.uid,
        displayName,
        isHost,
        reportedTime: 0,
        joinedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `watchParties/${roomCode}/participants/${user.uid}`
    );
  }

  if (!existingParticipant || !existingParticipant.exists()) {
    try {
      await sendWatchPartyMessage(
        roomCode,
        `انضم ${displayName} إلى الغرفة`,
        'system',
        displayName
      );
    } catch {
      // Non-blocking join notice
    }
  }

  return normalizeWatchPartyRoom(room);
}

export async function leaveWatchPartyRoom(roomCodeRaw: string): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  const user = auth.currentUser;
  if (!user || !isValidRoomCode(roomCode)) return;
  try {
    await deleteDoc(doc(db, 'watchParties', roomCode, 'participants', user.uid));
  } catch {
    // Non-blocking cleanup
  }
}

export async function endWatchPartyRoom(roomCodeRaw: string): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  if (!isValidRoomCode(roomCode)) return;
  try {
    await updateDoc(doc(db, 'watchParties', roomCode), {
      status: 'ended',
      isPlaying: false,
      playbackRevision: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `watchParties/${roomCode}`);
  }
}

export interface UpdateEpisodeParams {
  seriesId: string;
  seriesTitle: string;
  seriesCategory?: string;
  tmdbId?: number;
  seasonNumber?: number;
  episodeId: string;
  episodeNumber?: number;
  episodeTitle: string;
  serverEngine: WatchPartyServerEngine;
}

export async function updateWatchPartyEpisode(
  roomCodeRaw: string,
  params: UpdateEpisodeParams
): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  if (!isValidRoomCode(roomCode)) return;
  const user = auth.currentUser;
  if (!user) return;

  try {
    await updateDoc(doc(db, 'watchParties', roomCode), {
      seriesId: sanitizeDocId(params.seriesId, 'series-item'),
      seriesTitle: (params.seriesTitle || 'عمل').trim().slice(0, 200),
      seriesCategory: sanitizeCategory(params.seriesCategory),
      tmdbId: sanitizeInt(params.tmdbId, 0, 100000000, 0),
      seasonNumber: sanitizeInt(params.seasonNumber, 1, 100, 1),
      episodeId: sanitizeDocId(params.episodeId, 'ep-1'),
      episodeNumber: sanitizeInt(params.episodeNumber, 1, 2000, 1),
      episodeTitle: (params.episodeTitle || 'الحلقة').trim().slice(0, 200),
      serverEngine: params.serverEngine,
      isPlaying: false,
      currentTime: 0,
      manualTimestampText: '00:00',
      playbackRevision: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `watchParties/${roomCode}`);
  }
}

export interface UpdatePlaybackParams {
  isPlaying?: boolean;
  currentTime?: number;
  serverEngine?: WatchPartyServerEngine;
  manualTimestampText?: string;
}

export async function updateWatchPartyPlayback(
  roomCodeRaw: string,
  params: UpdatePlaybackParams
): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  if (!isValidRoomCode(roomCode)) return;
  if (!auth.currentUser) return;

  const patch: Record<string, unknown> = {
    playbackRevision: increment(1),
    updatedAt: serverTimestamp(),
  };

  if (typeof params.isPlaying === 'boolean') {
    patch.isPlaying = params.isPlaying;
  }
  if (typeof params.currentTime === 'number') {
    const cleanTime = sanitizeSeconds(params.currentTime);
    patch.currentTime = cleanTime;
    if (typeof params.manualTimestampText !== 'string') {
      patch.manualTimestampText = formatTimestampMMSS(cleanTime).slice(0, 16);
    }
  }
  if (params.serverEngine) {
    patch.serverEngine = params.serverEngine;
  }
  if (typeof params.manualTimestampText === 'string') {
    patch.manualTimestampText = params.manualTimestampText.trim().slice(0, 16);
  }

  try {
    await updateDoc(doc(db, 'watchParties', roomCode), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `watchParties/${roomCode}`);
  }
}

export async function updateWatchPartyParticipantHeartbeat(
  roomCodeRaw: string,
  reportedTime: number
): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  const user = auth.currentUser;
  if (!user || !isValidRoomCode(roomCode)) return;
  try {
    await updateDoc(doc(db, 'watchParties', roomCode, 'participants', user.uid), {
      reportedTime: sanitizeSeconds(reportedTime),
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking heartbeat (will retry on next tick or reconnect)
  }
}

export async function sendWatchPartySyncSignal(
  roomCodeRaw: string,
  state: WatchPartySyncState,
  reason: WatchPartySyncReason,
  currentTime: number
): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  const user = auth.currentUser;
  if (!user || !isValidRoomCode(roomCode)) return;
  const text = formatWatchPartySyncSignal(user.uid, state, reason, currentTime);
  await sendWatchPartyMessage(roomCode, text, 'system').catch(() => {});
}

export async function sendWatchPartyMessage(
  roomCodeRaw: string,
  textRaw: string,
  kind: 'chat' | 'system' = 'chat',
  customDisplayName?: string
): Promise<void> {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  const text = textRaw.trim().slice(0, 400);
  const user = auth.currentUser;
  if (!user || !isValidRoomCode(roomCode) || !text) return;

  const messageId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const senderName = getSafeUserDisplayName(user, customDisplayName);

  try {
    await setDoc(doc(db, 'watchParties', roomCode, 'messages', messageId), {
      messageId,
      roomCode,
      senderUid: user.uid,
      senderName,
      text,
      kind,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `watchParties/${roomCode}/messages/${messageId}`
    );
  }
}

export interface WatchPartySubscriptionCallbacks {
  onRoom: (room: WatchPartyRoom | null) => void;
  onParticipants: (participants: WatchPartyParticipant[]) => void;
  onMessages: (messages: WatchPartyMessage[]) => void;
  onError?: (err: Error) => void;
}

export function subscribeWatchPartyRoom(
  roomCodeRaw: string,
  callbacks: WatchPartySubscriptionCallbacks
): () => void {
  const roomCode = sanitizeRoomCode(roomCodeRaw);
  if (!isValidRoomCode(roomCode) || !auth.currentUser) {
    return () => {};
  }

  const roomRef = doc(db, 'watchParties', roomCode);
  const participantsQuery = query(
    collection(db, 'watchParties', roomCode, 'participants'),
    where('roomCode', '==', roomCode),
    limit(30)
  );
  const messagesQuery = query(
    collection(db, 'watchParties', roomCode, 'messages'),
    where('roomCode', '==', roomCode),
    limit(80)
  );

  const reportError = (err: unknown, path: string) => {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`WatchParty listener error (${path}):`, message);
    callbacks.onError?.(err instanceof Error ? err : new Error(message));
  };

  const unsubRoom = onSnapshot(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        callbacks.onRoom(null);
        return;
      }
      callbacks.onRoom(normalizeWatchPartyRoom(snap.data() as WatchPartyRoom));
    },
    (err) => reportError(err, `watchParties/${roomCode}`)
  );

  const unsubParticipants = onSnapshot(
    participantsQuery,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as WatchPartyParticipant)
        .sort((a, b) => (a.isHost === b.isHost ? a.displayName.localeCompare(b.displayName) : a.isHost ? -1 : 1));
      callbacks.onParticipants(list);
    },
    (err) => reportError(err, `watchParties/${roomCode}/participants`)
  );

  const unsubMessages = onSnapshot(
    messagesQuery,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as WatchPartyMessage)
        .sort((a, b) => {
          const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          if (ta && tb && ta !== tb) return ta - tb;
          return a.messageId.localeCompare(b.messageId);
        });
      callbacks.onMessages(list);
    },
    (err) => reportError(err, `watchParties/${roomCode}/messages`)
  );

  return () => {
    unsubRoom();
    unsubParticipants();
    unsubMessages();
  };
}
