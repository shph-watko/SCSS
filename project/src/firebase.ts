import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { detectBrowserEnvironment } from './utils/browserCompat';

export const HOST_ADMIN_EMAIL = '6810121224017@pnru.ac.th';
export const BOOTSTRAPPED_ADMIN_EMAIL = HOST_ADMIN_EMAIL;
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
];

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as Record<string, string>).firestoreDatabaseId ||
  'ai-studio-e8253e90-6b44-4642-83c9-3a522fae6ff0';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

// Standard Google Sign-In provider without sensitive Workspace scopes so ANY Google email
// (@gmail.com, @pnru.ac.th, custom domains) can sign in smoothly without OAuth verification blocks.
const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Extended Google provider with Workspace scopes requested on-demand by Host Admin for Drive / Sheets sync
const workspaceGoogleProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceGoogleProvider.addScope(scope));
workspaceGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Cache Workspace-scoped OAuth access token strictly in memory (never localStorage/sessionStorage).
// Basic Google Sign-In tokens are NOT stored here because they lack Drive/Sheets scopes.
let cachedWorkspaceAccessToken: string | null = null;

// Ensure auth persistence gracefully degrades in Safari Private Mode / restricted storage
const authPersistenceReady = (async () => {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserSessionPersistence);
    } catch {
      try {
        await setPersistence(auth, inMemoryPersistence);
      } catch {
        // Ignore if environment manages persistence internally
      }
    }
  }
})();

const WORKSPACE_REDIRECT_FLAG = 'pnru_lf_pending_workspace_redirect';
export const WORKSPACE_TOKEN_RESTORED_EVENT = 'pnru-workspace-token-restored';

// Complete any pending OAuth redirect flow in the background without blocking auth listeners
void (async () => {
  try {
    await authPersistenceReady;
    const result = await getRedirectResult(auth);
    let wasWorkspaceRedirect = false;
    try {
      wasWorkspaceRedirect = window.sessionStorage.getItem(WORKSPACE_REDIRECT_FLAG) === '1';
      if (wasWorkspaceRedirect) {
        window.sessionStorage.removeItem(WORKSPACE_REDIRECT_FLAG);
      }
    } catch {
      // Ignore restricted storage
    }
    if (result && wasWorkspaceRedirect) {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedWorkspaceAccessToken = credential.accessToken;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(WORKSPACE_TOKEN_RESTORED_EVENT));
        }
      }
    }
  } catch (err) {
    try {
      window.sessionStorage.removeItem(WORKSPACE_REDIRECT_FLAG);
    } catch {
      // Ignore restricted storage
    }
    console.warn('Google redirect sign-in notice:', err);
  }
})();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is currently offline.');
    }
  }
}
void testConnection();

export function checkIsHostAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === HOST_ADMIN_EMAIL;
}

export async function checkIsAdminUser(user: User | null): Promise<{
  isAdmin: boolean;
  isHostAdmin: boolean;
}> {
  if (!user) return { isAdmin: false, isHostAdmin: false };
  const isHost = checkIsHostAdmin(user);
  if (isHost) {
    return { isAdmin: true, isHostAdmin: true };
  }

  if (user.emailVerified && user.email) {
    try {
      const emailDoc = await getDoc(doc(db, 'approved_admin_emails', user.email.toLowerCase()));
      if (emailDoc.exists()) {
        const data = emailDoc.data();
        if (!('status' in data) || data.status === 'accepted') {
          return { isAdmin: true, isHostAdmin: false };
        }
      }
    } catch {
      // ignore read errors and check UID fallback
    }
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return { isAdmin: adminSnap.exists(), isHostAdmin: false };
  } catch {
    return { isAdmin: false, isHostAdmin: false };
  }
}

export const subscribeToAuth = (
  onChange: (
    user: User | null,
    isAdmin: boolean,
    isHostAdmin: boolean,
    accessToken: string | null
  ) => void
) => {
  let authSeq = 0;
  return onAuthStateChanged(auth, async (user) => {
    const seq = ++authSeq;
    if (!user) {
      cachedWorkspaceAccessToken = null;
      onChange(null, false, false, null);
      return;
    }
    const roles = await checkIsAdminUser(user);
    if (seq !== authSeq) return;
    onChange(user, roles.isAdmin, roles.isHostAdmin, cachedWorkspaceAccessToken);
  });
};

export interface AuthCodedError extends Error {
  code?: string;
}

function getAuthErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

function formatAuthErrorMessage(
  error: unknown,
  lang: 'th' | 'en' = 'th',
  context: 'google' | 'email' = 'google'
): string {
  const code = getAuthErrorCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const env = detectBrowserEnvironment();
  const isEn = lang === 'en';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return isEn
      ? 'Sign-in window was closed before completing login.'
      : 'หน้าต่างเข้าสู่ระบบถูกปิดก่อนดำเนินการเสร็จสิ้น';
  }

  if (code === 'auth/invalid-email') {
    return isEn ? 'Please enter a valid email address.' : 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return isEn
      ? 'Incorrect email or password. If you signed up with Google, please tap "Continue with Google".'
      : 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (หากเคยเข้าด้วย Google ให้กดปุ่มเข้าสู่ระบบด้วย Google)';
  }

  if (code === 'auth/email-already-in-use') {
    return isEn
      ? 'This email is already registered. Please sign in instead.'
      : 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาสลับไปหน้าเข้าสู่ระบบ';
  }

  if (code === 'auth/weak-password') {
    return isEn
      ? 'Password must be at least 6 characters long.'
      : 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return isEn
      ? 'An account already exists with this email via a different sign-in method.'
      : 'อีเมลนี้เคยลงทะเบียนด้วยวิธีเข้าสู่ระบบอื่นแล้ว กรุณาใช้วิธีเดิมในการเข้าสู่ระบบ';
  }

  if (code === 'auth/too-many-requests') {
    return isEn
      ? 'Too many attempts. Please wait a moment and try again.'
      : 'มีการลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่';
  }

  if (code === 'auth/web-storage-unsupported') {
    return isEn
      ? 'Browser cookies or storage are blocked (e.g. Private mode). Please enable cookies or switch out of Private mode.'
      : 'เบราว์เซอร์ปิดกั้นพื้นที่จัดเก็บข้อมูล (เช่น โหมดไม่ระบุตัวตน/ปิดคุกกี้) กรุณาเปิดใช้งานคุกกี้หรือใช้หน้าต่างปกติ';
  }

  if (code === 'auth/network-request-failed') {
    return isEn
      ? 'Network error while signing in. Please check your internet connection.'
      : 'เชื่อมต่อเครือข่ายขณะเข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต';
  }

  if (code === 'auth/unauthorized-domain') {
    return isEn
      ? 'This domain is not authorized for Google Sign-In yet.'
      : 'โดเมนนี้ยังไม่ได้รับอนุญาตสำหรับการเข้าสู่ระบบ Google ในระบบ Firebase';
  }

  if (
    rawMessage.toLowerCase().includes('disallowed_useragent') ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    (context === 'google' && env.isInApp)
  ) {
    return isEn
      ? 'This in-app browser restricts Google Sign-In popups. Please tap "Open in Browser" (Chrome/Safari) above and try again.'
      : 'เบราว์เซอร์ภายในแอปนี้จำกัดการเข้าสู่ระบบ Google กรุณากดปุ่ม "เปิดในเบราว์เซอร์" (Chrome หรือ Safari) แล้วเข้าสู่ระบบอีกครั้ง';
  }

  if (code === 'auth/popup-blocked') {
    if (env.isSafari) {
      return isEn
        ? 'Safari blocked the Google Sign-In popup. Please tap "Allow" for popups in Safari and try again.'
        : 'เบราว์เซอร์ Safari บล็อกป๊อปอัปเข้าสู่ระบบ กรุณากดอนุญาตป๊อปอัป (Allow) ใน Safari แล้วกดเข้าสู่ระบบอีกครั้ง';
    }
    return isEn
      ? 'The browser blocked the Google Sign-In popup. Please allow popups for this site and tap Sign In again.'
      : 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัป (Allow Pop-ups) สำหรับเว็บไซต์นี้แล้วกดเข้าสู่ระบบอีกครั้ง';
  }

  return isEn
    ? 'Sign-in failed. Please try again.'
    : 'เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่อีกครั้ง';
}

function buildAuthCodedError(
  error: unknown,
  lang: 'th' | 'en',
  context: 'google' | 'email'
): AuthCodedError {
  const err = new Error(formatAuthErrorMessage(error, lang, context)) as AuthCodedError;
  const code = getAuthErrorCode(error);
  if (code) {
    err.code = code;
  }
  return err;
}

export interface GoogleAuthActionResult {
  user: User | null;
  accessToken: string | null;
  redirected?: boolean;
  popupBlocked?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export const signInWithGoogle = async (
  lang: 'th' | 'en' = 'th'
): Promise<GoogleAuthActionResult> => {
  try {
    // Call signInWithPopup synchronously in the user click gesture (before any await)
    // so Safari, iOS Chrome, and iframe contexts allow opening the popup cleanly.
    const result = await signInWithPopup(auth, basicGoogleProvider);
    // Reset any stale Workspace token on fresh login; Drive/Sheets tokens
    // are requested explicitly by Host Admin via requestGoogleWorkspaceToken().
    cachedWorkspaceAccessToken = null;
    return { user: result.user, accessToken: null };
  } catch (error) {
    const code = getAuthErrorCode(error);
    const env = detectBrowserEnvironment();
    if (code === 'auth/popup-blocked' && !env.isEmbeddedIframe && !env.isInApp) {
      try {
        await signInWithRedirect(auth, basicGoogleProvider);
        return { user: null, accessToken: null, redirected: true };
      } catch (redirectErr) {
        const coded = buildAuthCodedError(redirectErr, lang, 'google');
        return {
          user: null,
          accessToken: null,
          popupBlocked: coded.code === 'auth/popup-blocked',
          errorCode: coded.code,
          errorMessage: coded.message,
        };
      }
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return {
        user: null,
        accessToken: null,
        popupBlocked: code === 'auth/popup-blocked',
        errorCode: code,
        errorMessage: formatAuthErrorMessage(error, lang, 'google'),
      };
    }
    throw buildAuthCodedError(error, lang, 'google');
  }
};

export const requestGoogleWorkspaceToken = async (
  lang: 'th' | 'en' = 'th'
): Promise<GoogleAuthActionResult> => {
  const currentUser = auth.currentUser;
  const isGoogleUser = Boolean(
    currentUser?.providerData?.some((p) => p.providerId === 'google.com')
  );

  const scopedProvider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => scopedProvider.addScope(scope));
  if (currentUser?.email) {
    scopedProvider.setCustomParameters({
      prompt: 'consent',
      login_hint: currentUser.email,
    });
  } else {
    scopedProvider.setCustomParameters({ prompt: 'select_account consent' });
  }

  try {
    let result;
    if (currentUser && isGoogleUser) {
      try {
        result = await reauthenticateWithPopup(currentUser, scopedProvider);
      } catch (reauthErr) {
        const code = getAuthErrorCode(reauthErr);
        if (code === 'auth/user-mismatch' || code === 'auth/credential-already-in-use') {
          result = await signInWithPopup(auth, workspaceGoogleProvider);
        } else {
          throw reauthErr;
        }
      }
    } else {
      result = await signInWithPopup(auth, workspaceGoogleProvider);
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedWorkspaceAccessToken = credential?.accessToken || null;
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } catch (error) {
    const code = getAuthErrorCode(error);
    const env = detectBrowserEnvironment();

    // If opened in a top-level browser (not an iframe or restricted in-app webview),
    // automatically fall back to OAuth redirect when popups are blocked.
    if (code === 'auth/popup-blocked' && !env.isEmbeddedIframe && !env.isInApp) {
      try {
        try {
          window.sessionStorage.setItem(WORKSPACE_REDIRECT_FLAG, '1');
        } catch {
          // Ignore storage errors
        }
        if (currentUser && isGoogleUser) {
          await reauthenticateWithRedirect(currentUser, scopedProvider);
        } else {
          await signInWithRedirect(auth, workspaceGoogleProvider);
        }
        return { user: null, accessToken: null, redirected: true };
      } catch (redirectErr) {
        try {
          window.sessionStorage.removeItem(WORKSPACE_REDIRECT_FLAG);
        } catch {
          // Ignore storage errors
        }
        const coded = buildAuthCodedError(redirectErr, lang, 'google');
        return {
          user: null,
          accessToken: null,
          popupBlocked: true,
          errorCode: coded.code || 'auth/popup-blocked',
          errorMessage: coded.message,
        };
      }
    }

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return {
        user: null,
        accessToken: null,
        popupBlocked: code === 'auth/popup-blocked',
        errorCode: code,
        errorMessage: formatAuthErrorMessage(error, lang, 'google'),
      };
    }

    throw buildAuthCodedError(error, lang, 'google');
  }
};

export const getAccessToken = (): string | null => cachedWorkspaceAccessToken;

export const clearAccessToken = (): void => {
  cachedWorkspaceAccessToken = null;
};

export const signOutAccount = async (): Promise<void> => {
  const uid = auth.currentUser?.uid;
  cachedWorkspaceAccessToken = null;
  if (uid && typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(`pnru_lf_usage_${uid}`);
    } catch {
      // Ignore storage errors in private mode
    }
  }
  await auth.signOut();
};
