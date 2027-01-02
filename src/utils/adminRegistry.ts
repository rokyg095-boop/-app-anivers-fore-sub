import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  isFirestoreOfflineError,
  isVerifiedAdminUser,
  updateDynamicAdminEmailsCache,
} from '../firebase.ts';

export const PRIMARY_ADMIN_EMAIL = ADMIN_EMAIL;
const MAX_ADMIN_EMAILS = 50;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeAdminEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidAdminEmailInput(raw: string): boolean {
  const clean = normalizeAdminEmail(raw);
  return clean.length >= 5 && clean.length <= 200 && EMAIL_REGEX.test(clean);
}

function buildNormalizedAdminList(rawList: unknown): string[] {
  const set = new Set<string>([PRIMARY_ADMIN_EMAIL]);
  if (Array.isArray(rawList)) {
    for (const entry of rawList) {
      if (typeof entry !== 'string') continue;
      const clean = normalizeAdminEmail(entry);
      if (clean && EMAIL_REGEX.test(clean)) {
        set.add(clean);
      }
      if (set.size >= MAX_ADMIN_EMAILS) break;
    }
  }
  return Array.from(set);
}

export async function fetchAdminEmailsList(): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    return [PRIMARY_ADMIN_EMAIL];
  }
  const ref = doc(db, 'config', 'admins');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const defaults = [PRIMARY_ADMIN_EMAIL];
      updateDynamicAdminEmailsCache(defaults);
      return defaults;
    }
    const data = snap.data() as { emails?: unknown } | undefined;
    const list = buildNormalizedAdminList(data?.emails);
    updateDynamicAdminEmailsCache(list);
    return list;
  } catch (err) {
    if (!isFirestoreOfflineError(err)) {
      console.warn('Could not fetch /config/admins:', err);
    }
    return [PRIMARY_ADMIN_EMAIL];
  }
}

export async function addAdminEmailToRegistry(rawEmail: string): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('إدارة المشرفين متاحة للمشرفين المعتمدين فقط.');
  }
  const cleanEmail = normalizeAdminEmail(rawEmail);
  if (!isValidAdminEmailInput(cleanEmail)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }

  const ref = doc(db, 'config', 'admins');
  const snap = await getDoc(ref);
  const currentList = snap.exists()
    ? buildNormalizedAdminList((snap.data() as { emails?: unknown })?.emails)
    : [PRIMARY_ADMIN_EMAIL];

  if (currentList.includes(cleanEmail)) {
    throw new Error('هذا البريد مضاف بالفعل في قائمة المشرفين.');
  }
  if (currentList.length >= MAX_ADMIN_EMAILS) {
    throw new Error('تم الوصول إلى الحد الأقصى لعدد المشرفين (50).');
  }

  const nextList = buildNormalizedAdminList([...currentList, cleanEmail]);

  if (!snap.exists()) {
    await setDoc(ref, {
      configId: 'admins',
      primaryEmail: PRIMARY_ADMIN_EMAIL,
      emails: nextList,
      updatedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      emails: nextList,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  }

  updateDynamicAdminEmailsCache(nextList);
  return nextList;
}

export async function removeAdminEmailFromRegistry(rawEmail: string): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error('إدارة المشرفين متاحة للمشرفين المعتمدين فقط.');
  }
  const cleanEmail = normalizeAdminEmail(rawEmail);
  if (!cleanEmail || cleanEmail === PRIMARY_ADMIN_EMAIL) {
    throw new Error('لا يمكن حذف حساب المشرف الأساسي الدائم.');
  }

  const ref = doc(db, 'config', 'admins');
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return [PRIMARY_ADMIN_EMAIL];
  }
  const currentList = buildNormalizedAdminList((snap.data() as { emails?: unknown })?.emails);
  const filtered = currentList.filter((e) => e !== cleanEmail);
  const nextList = buildNormalizedAdminList(filtered);

  await updateDoc(ref, {
    emails: nextList,
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  });

  updateDynamicAdminEmailsCache(nextList);
  return nextList;
}
