import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  HOST_ADMIN_EMAIL,
  logFirestoreError,
  OperationType,
} from '../firebase';
import { ApprovedAdminEmail } from '../types';

const APPROVED_ADMINS_COLLECTION = 'approved_admin_emails';
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

function mapApprovedAdminDoc(
  docId: string,
  d: Record<string, unknown>
): ApprovedAdminEmail {
  const status: 'pending' | 'accepted' =
    d.status === 'pending' ? 'pending' : 'accepted';
  return {
    email: typeof d.email === 'string' ? d.email : docId,
    displayName: typeof d.displayName === 'string' ? d.displayName : '',
    role: 'admin',
    approvedByUid: typeof d.approvedByUid === 'string' ? d.approvedByUid : '',
    approvedByEmail:
      typeof d.approvedByEmail === 'string' ? d.approvedByEmail : HOST_ADMIN_EMAIL,
    status,
    acceptedAt: d.acceptedAt instanceof Timestamp ? d.acceptedAt.toDate() : null,
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null,
  };
}

export function subscribeToApprovedAdmins(
  onData: (admins: ApprovedAdminEmail[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, APPROVED_ADMINS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap) =>
        mapApprovedAdminDoc(docSnap.id, docSnap.data({ serverTimestamps: 'estimate' }))
      );
      onData(rows);
    },
    (err) => {
      logFirestoreError(err, OperationType.LIST, APPROVED_ADMINS_COLLECTION);
      onError?.(err);
    }
  );
}

export function subscribeToMyAdminInvite(
  email: string,
  onData: (invite: ApprovedAdminEmail | null) => void
): () => void {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, APPROVED_ADMINS_COLLECTION, normalizedEmail),
    (docSnap) => {
      if (!docSnap.exists()) {
        onData(null);
        return;
      }
      onData(mapApprovedAdminDoc(docSnap.id, docSnap.data({ serverTimestamps: 'estimate' })));
    },
    () => {
      onData(null);
    }
  );
}

/**
 * Any active Admin can invite another user by Google email.
 * The invited user remains `status: 'pending'` until they explicitly click Accept.
 */
export async function inviteAdminByEmail(email: string, displayName = ''): Promise<void> {
  const currentAdmin = auth.currentUser;
  if (!currentAdmin || !currentAdmin.email || !currentAdmin.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชีแอดมินก่อนเชิญแอดมินใหม่');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 160) {
    throw new Error('รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
  }
  if (normalizedEmail === HOST_ADMIN_EMAIL) {
    throw new Error('อีเมลนี้เป็นแอดมินหลักอยู่แล้ว');
  }
  if (normalizedEmail === currentAdmin.email.toLowerCase()) {
    throw new Error('คุณมีสิทธิ์แอดมินอยู่แล้ว');
  }

  try {
    const docRef = doc(db, APPROVED_ADMINS_COLLECTION, normalizedEmail);
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (!('status' in existingData) || existingData.status === 'accepted') {
        throw new Error('อีเมลนี้ตอบรับสิทธิ์แอดมินแล้ว');
      }
      await deleteDoc(docRef);
    }

    const data: Record<string, unknown> = {
      email: normalizedEmail,
      role: 'admin',
      status: 'pending',
      approvedByUid: currentAdmin.uid,
      approvedByEmail: currentAdmin.email.toLowerCase(),
      createdAt: serverTimestamp(),
    };
    const cleanName = displayName.trim().slice(0, 120);
    if (cleanName) {
      data.displayName = cleanName;
    }

    await setDoc(docRef, data);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'อีเมลนี้ตอบรับสิทธิ์แอดมินแล้ว'
    ) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${APPROVED_ADMINS_COLLECTION}/${normalizedEmail}`
    );
  }
}

export async function acceptAdminInvite(email: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยอีเมล Google ที่ได้รับเชิญก่อนกดยอมรับ');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (currentUser.email.toLowerCase() !== normalizedEmail) {
    throw new Error('อีเมลที่เข้าสู่ระบบไม่ตรงกับคำเชิญแอดมิน');
  }

  try {
    await updateDoc(doc(db, APPROVED_ADMINS_COLLECTION, normalizedEmail), {
      status: 'accepted',
      acceptedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${APPROVED_ADMINS_COLLECTION}/${normalizedEmail}`
    );
  }
}

export async function declineAdminInvite(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, APPROVED_ADMINS_COLLECTION, normalized));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${APPROVED_ADMINS_COLLECTION}/${normalized}`
    );
  }
}

export async function revokeApprovedAdmin(emailId: string): Promise<void> {
  const normalized = emailId.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, APPROVED_ADMINS_COLLECTION, normalized));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${APPROVED_ADMINS_COLLECTION}/${normalized}`
    );
  }
}
