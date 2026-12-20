import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, logFirestoreError, OperationType } from '../firebase';
import { UserUsageRecord } from '../types';
import { detectBrowserEnvironment } from '../utils/browserCompat';

const USERS_COLLECTION = 'users';
const USAGE_SESSION_PREFIX = 'pnru_lf_usage_';
const recordedSessionUids = new Set<string>();
const inFlightUids = new Set<string>();

function hasLoggedThisSession(uid: string): boolean {
  if (recordedSessionUids.has(uid)) return true;
  if (typeof window !== 'undefined') {
    try {
      if (window.sessionStorage.getItem(`${USAGE_SESSION_PREFIX}${uid}`) === '1') {
        recordedSessionUids.add(uid);
        return true;
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }
  return false;
}

function markLoggedThisSession(uid: string): void {
  recordedSessionUids.add(uid);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`${USAGE_SESSION_PREFIX}${uid}`, '1');
    } catch {
      // Ignore storage access errors in private browsing
    }
  }
}

export function clearUsageSessionCache(uid?: string): void {
  if (uid) {
    recordedSessionUids.delete(uid);
    inFlightUids.delete(uid);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(`${USAGE_SESSION_PREFIX}${uid}`);
      } catch {
        // Ignore
      }
    }
    return;
  }
  recordedSessionUids.clear();
  inFlightUids.clear();
}

function buildCompactDeviceSummary(): string {
  const env = detectBrowserEnvironment();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let browser = 'Browser';
  if (env.isInApp) {
    browser = env.inAppName ? `${env.inAppName} In-App` : 'In-App Browser';
  } else if (/Edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/CriOS|Chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (env.isSafari) {
    browser = 'Safari';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = 'Firefox';
  }

  const platform = env.isIOS
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : 'Web';

  return `${browser} · ${platform}`.slice(0, 120);
}

export async function recordUserLoginUsage(user: User): Promise<void> {
  if (!user.uid || !user.email) return;
  if (hasLoggedThisSession(user.uid) || inFlightUids.has(user.uid)) {
    return;
  }

  inFlightUids.add(user.uid);
  const emailLower = user.email.trim().toLowerCase().slice(0, 160);
  const displayName = (user.displayName || emailLower.split('@')[0] || 'User').slice(0, 120);
  const photoURL = (user.photoURL || '').slice(0, 500);
  const provider = (user.providerData?.[0]?.providerId || 'google.com').slice(0, 40);
  const lastUserAgent = buildCompactDeviceSummary();
  const userRef = doc(db, USERS_COLLECTION, user.uid);

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: emailLower,
        displayName,
        photoURL,
        provider,
        loginCount: 1,
        lastUserAgent,
        firstLoginAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        provider,
        loginCount: increment(1),
        lastUserAgent,
        lastLoginAt: serverTimestamp(),
      });
    }
    markLoggedThisSession(user.uid);
  } catch (error) {
    // Non-blocking audit telemetry: log structured diagnostic without crashing user session
    logFirestoreError(error, OperationType.WRITE, `${USERS_COLLECTION}/${user.uid}`);
  } finally {
    inFlightUids.delete(user.uid);
  }
}

export function subscribeToUserUsageLogs(
  onData: (records: UserUsageRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const usageQuery = query(
    collection(db, USERS_COLLECTION),
    orderBy('lastLoginAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    usageQuery,
    (snapshot) => {
      const records: UserUsageRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          uid: typeof d.uid === 'string' ? d.uid : docSnap.id,
          email: typeof d.email === 'string' ? d.email : '',
          displayName: typeof d.displayName === 'string' ? d.displayName : '',
          photoURL: typeof d.photoURL === 'string' && d.photoURL ? d.photoURL : undefined,
          provider: typeof d.provider === 'string' ? d.provider : 'google.com',
          loginCount: typeof d.loginCount === 'number' ? d.loginCount : 1,
          lastUserAgent: typeof d.lastUserAgent === 'string' ? d.lastUserAgent : undefined,
          firstLoginAt: d.firstLoginAt instanceof Timestamp ? d.firstLoginAt.toDate() : null,
          lastLoginAt: d.lastLoginAt instanceof Timestamp ? d.lastLoginAt.toDate() : null,
        };
      });
      onData(records);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
      onError?.(error);
    }
  );
}
