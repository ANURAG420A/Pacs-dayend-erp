import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/firebase';

export const USERNAME_KEY_PATTERN = /^[a-z0-9._@-]{2,64}$/;
export const USERNAME_DISPLAY_PATTERN = /^[a-zA-Z0-9._@-]{2,64}$/;
export const EXPIRY_DATE_PATTERN = /^(|\d{4}-\d{2}-\d{2})$/;

export interface SubscriptionEntry {
  usernameKey: string;
  username: string;
  active: boolean;
  expiresAt: string;
  pacsName: string;
  notes: string;
  createdByUid?: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export function normalizeSubscriptionUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidUsernameKey(key: string): boolean {
  return USERNAME_KEY_PATTERN.test(key);
}

export function getTodayIsoIst(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSubscriptionRecordActive(
  active: unknown,
  expiresAt: unknown,
  todayIso = getTodayIsoIst(),
): boolean {
  if (active !== true) return false;
  const exp = typeof expiresAt === 'string' ? expiresAt.trim() : '';
  if (exp) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return false;
    if (todayIso > exp) return false;
  }
  return true;
}

function toMillis(val: unknown): number | null {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return null;
}

export async function checkUsernameSubscription(username: string): Promise<boolean> {
  const key = normalizeSubscriptionUsername(username);
  if (!isValidUsernameKey(key)) return false;

  const docPath = `subscriptions/${key}`;
  try {
    const snap = await getDoc(doc(db, 'subscriptions', key));
    if (!snap.exists()) return false;
    const data = snap.data();
    return isSubscriptionRecordActive(data?.active, data?.expiresAt);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
    return false;
  }
}

export async function fetchAdminSubscriptions(): Promise<SubscriptionEntry[]> {
  let subSnap;
  try {
    const q = query(
      collection(db, 'subscriptions'),
      orderBy('updatedAt', 'desc'),
      limit(100),
    );
    subSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptions');
  }

  let detailMap = new Map<string, { pacsName: string; notes: string; createdByUid?: string }>();
  try {
    const dq = query(collection(db, 'subscriptionDetails'), limit(100));
    const detailSnap = await getDocs(dq);
    detailSnap.forEach((d) => {
      const data = d.data();
      detailMap.set(d.id, {
        pacsName: typeof data.pacsName === 'string' ? data.pacsName : '',
        notes: typeof data.notes === 'string' ? data.notes : '',
        createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : undefined,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptionDetails');
  }

  const rows: SubscriptionEntry[] = [];
  subSnap.forEach((d) => {
    const data = d.data();
    const detail = detailMap.get(d.id);
    rows.push({
      usernameKey: d.id,
      username: typeof data.username === 'string' ? data.username : d.id,
      active: data.active === true,
      expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : '',
      pacsName: detail?.pacsName ?? '',
      notes: detail?.notes ?? '',
      createdByUid: detail?.createdByUid,
      createdAtMs: toMillis(data.createdAt),
      updatedAtMs: toMillis(data.updatedAt),
    });
  });

  return rows;
}

export interface UpsertSubscriptionInput {
  username: string;
  active: boolean;
  expiresAt: string;
  pacsName: string;
  notes: string;
  adminUid: string;
  isExisting: boolean;
}

export async function upsertAdminSubscription(input: UpsertSubscriptionInput): Promise<void> {
  const cleanUsername = input.username.trim().slice(0, 64);
  const key = normalizeSubscriptionUsername(cleanUsername);
  if (!USERNAME_DISPLAY_PATTERN.test(cleanUsername) || !isValidUsernameKey(key)) {
    throw new Error('Username must be 2–64 characters using letters, numbers, ".", "_", "-", or "@".');
  }

  const cleanExpiry = input.expiresAt.trim();
  if (!EXPIRY_DATE_PATTERN.test(cleanExpiry)) {
    throw new Error('Expiry date must use YYYY-MM-DD format or be left empty.');
  }

  const cleanPacsName = input.pacsName.trim().slice(0, 120);
  const cleanNotes = input.notes.trim().slice(0, 300);

  const subRef = doc(db, 'subscriptions', key);
  const detailRef = doc(db, 'subscriptionDetails', key);

  try {
    const existingSub = await getDoc(subRef);
    const existingDetail = await getDoc(detailRef);
    const batch = writeBatch(db);

    if (existingSub.exists() || input.isExisting) {
      batch.update(subRef, {
        username: cleanUsername,
        active: Boolean(input.active),
        expiresAt: cleanExpiry,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(subRef, {
        username: cleanUsername,
        active: Boolean(input.active),
        expiresAt: cleanExpiry,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (existingDetail.exists()) {
      batch.update(detailRef, {
        pacsName: cleanPacsName,
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(detailRef, {
        pacsName: cleanPacsName,
        notes: cleanNotes,
        createdByUid: input.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptions/${key}`);
  }
}

export async function toggleAdminSubscriptionActive(
  usernameKey: string,
  nextActive: boolean,
): Promise<void> {
  const key = normalizeSubscriptionUsername(usernameKey);
  if (!isValidUsernameKey(key)) {
    throw new Error('Invalid username key');
  }
  const subRef = doc(db, 'subscriptions', key);
  try {
    await updateDoc(subRef, {
      active: Boolean(nextActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subscriptions/${key}`);
  }
}

export async function deleteAdminSubscription(usernameKey: string): Promise<void> {
  const key = normalizeSubscriptionUsername(usernameKey);
  if (!isValidUsernameKey(key)) {
    throw new Error('Invalid username key');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'subscriptions', key));
    batch.delete(doc(db, 'subscriptionDetails', key));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `subscriptions/${key}`);
  }
}
