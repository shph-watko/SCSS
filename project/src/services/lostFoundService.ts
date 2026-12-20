import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEMO_ITEMS_DATA } from '../constants';
import { auth, db, getAccessToken, handleFirestoreError, logFirestoreError, OperationType } from '../firebase';
import { ItemCategory, ItemStatus, ItemType, LostFoundItem, UserItemPin } from '../types';
import { hashPin } from '../utils/imageAndCrypto';
import { appendItemRowToGoogleSheet } from './sheetsService';

const ITEMS_COLLECTION = 'lost_found_items';
const PINS_COLLECTION = 'item_pins';
const USER_PINS_COLLECTION = 'user_item_pins';
const VERIFICATIONS_COLLECTION = 'pin_verifications';

export interface CreateItemPayload {
  type: ItemType;
  title: string;
  category: ItemCategory;
  location: string;
  description: string;
  contact: string;
  notifyEmail?: string;
  imageUrl?: string;
  driveFileId?: string;
  driveFileUrl?: string;
  driveImageUrl?: string;
  pin: string;
}

export interface AdminUpdatePayload {
  type: ItemType;
  status: ItemStatus;
  title: string;
  category: ItemCategory;
  location: string;
  description: string;
  contact: string;
  notifyEmail?: string;
}

function generateSafeItemId(prefix = 'item'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function subscribeToLostFoundItems(
  onData: (items: LostFoundItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const itemsQuery = query(
    collection(db, ITEMS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    itemsQuery,
    (snapshot) => {
      const items: LostFoundItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
        const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
        return {
          id: docSnap.id,
          type: d.type,
          status: d.status,
          title: d.title,
          category: d.category,
          location: d.location,
          description: d.description ?? '',
          contact: d.contact,
          imageUrl: d.imageUrl,
          driveFileId: d.driveFileId,
          driveFileUrl: d.driveFileUrl,
          driveImageUrl: d.driveImageUrl,
          isDemo: Boolean(d.isDemo),
          authorUid: d.authorUid,
          authorEmail: d.authorEmail,
          notifyEmail: d.notifyEmail,
          returnNote: d.returnNote,
          createdAt: createdTs,
          updatedAt: updatedTs,
        };
      });
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, ITEMS_COLLECTION);
      onError?.(error);
    }
  );
}

export async function fetchMyLostFoundItems(authorUid: string): Promise<LostFoundItem[]> {
  if (!authorUid) return [];
  const myItemsQuery = query(
    collection(db, ITEMS_COLLECTION),
    where('authorUid', '==', authorUid),
    limit(100)
  );

  try {
    const snapshot = await getDocs(myItemsQuery);
    const items: LostFoundItem[] = snapshot.docs.map((docSnap) => {
      const d = docSnap.data({ serverTimestamps: 'estimate' });
      const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
      const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
      return {
        id: docSnap.id,
        type: d.type,
        status: d.status,
        title: d.title,
        category: d.category,
        location: d.location,
        description: d.description ?? '',
        contact: d.contact,
        imageUrl: d.imageUrl,
        driveFileId: d.driveFileId,
        driveFileUrl: d.driveFileUrl,
        driveImageUrl: d.driveImageUrl,
        isDemo: Boolean(d.isDemo),
        authorUid: d.authorUid,
        authorEmail: d.authorEmail,
        notifyEmail: d.notifyEmail,
        returnNote: d.returnNote,
        createdAt: createdTs,
        updatedAt: updatedTs,
      };
    });

    items.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS_COLLECTION);
  }
}

export async function createLostFoundItem(payload: CreateItemPayload): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนแจ้งเรื่อง');
  }

  const itemId = generateSafeItemId('pnru');
  const title = payload.title.trim().slice(0, 120);
  const location = payload.location.trim().slice(0, 120);
  const description = payload.description.trim().slice(0, 800);
  const contact = payload.contact.trim().slice(0, 120);

  if (!title || !location || !contact || !/^\d{4}$/.test(payload.pin.trim())) {
    throw new Error('กรุณากรอกข้อมูลสำคัญและรหัส PIN 4 หลักให้ครบถ้วน');
  }

  const pinHash = await hashPin(payload.pin, itemId);
  const itemRef = doc(db, ITEMS_COLLECTION, itemId);
  const pinRef = doc(db, PINS_COLLECTION, itemId);
  const userPinRef = doc(db, USER_PINS_COLLECTION, itemId);

  const itemDoc: Record<string, unknown> = {
    type: payload.type,
    status: payload.type,
    title,
    category: payload.category,
    location,
    description,
    contact,
    isDemo: false,
    authorUid: currentUser.uid,
    authorEmail: (currentUser.email || '').slice(0, 160),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof payload.notifyEmail === 'string') {
    itemDoc.notifyEmail = payload.notifyEmail.trim().slice(0, 160);
  }

  if (payload.imageUrl) {
    if (payload.imageUrl.length > 450_000) {
      throw new Error('ขนาดรูปภาพเกินขีดจำกัด กรุณาเลือกรูปภาพใหม่');
    }
    itemDoc.imageUrl = payload.imageUrl;
  }
  if (payload.driveFileId) {
    itemDoc.driveFileId = payload.driveFileId.slice(0, 160);
  }
  if (payload.driveFileUrl) {
    itemDoc.driveFileUrl = payload.driveFileUrl.slice(0, 500);
  }
  if (payload.driveImageUrl) {
    itemDoc.driveImageUrl = payload.driveImageUrl.slice(0, 500);
  }

  try {
    const batch = writeBatch(db);
    batch.set(itemRef, itemDoc);
    batch.set(pinRef, {
      pinHash,
      createdAt: serverTimestamp(),
    });
    batch.set(userPinRef, {
      itemId,
      itemTitle: title,
      ownerUid: currentUser.uid,
      ownerEmail: (currentUser.email || '').slice(0, 160),
      pinCode: payload.pin.trim(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Best-effort real-time append to central Google Sheet if configured & shared
    const token = getAccessToken();
    if (token) {
      await appendItemRowToGoogleSheet(token, {
        id: itemId,
        type: payload.type,
        status: payload.type,
        title,
        category: payload.category,
        location,
        description,
        contact,
        imageUrl: payload.imageUrl,
        driveFileId: payload.driveFileId,
        driveFileUrl: payload.driveFileUrl,
        driveImageUrl: payload.driveImageUrl,
        authorUid: currentUser.uid,
        authorEmail: currentUser.email || '',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function seedDemoItems(): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนโหลดข้อมูลตัวอย่าง');
  }

  try {
    const batch = writeBatch(db);
    for (let idx = 0; idx < DEMO_ITEMS_DATA.length; idx++) {
      const demo = DEMO_ITEMS_DATA[idx];
      const targetId = generateSafeItemId(`demo_${idx}`);
      const itemRef = doc(db, ITEMS_COLLECTION, targetId);
      const pinRef = doc(db, PINS_COLLECTION, targetId);
      const userPinRef = doc(db, USER_PINS_COLLECTION, targetId);
      const pinHash = await hashPin('1234', targetId);

      batch.set(itemRef, {
        type: demo.type,
        status: demo.status,
        title: demo.title,
        category: demo.category,
        location: demo.location,
        description: demo.description,
        contact: demo.contact,
        imageUrl: demo.imageUrl,
        isDemo: true,
        authorUid: currentUser.uid,
        authorEmail: (currentUser.email || '').slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(pinRef, {
        pinHash,
        createdAt: serverTimestamp(),
      });
      batch.set(userPinRef, {
        itemId: targetId,
        itemTitle: demo.title.slice(0, 120),
        ownerUid: currentUser.uid,
        ownerEmail: (currentUser.email || '').slice(0, 160),
        pinCode: '1234',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return DEMO_ITEMS_DATA.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ITEMS_COLLECTION);
  }
}

export class InvalidPinError extends Error {
  constructor() {
    super('รหัส PIN 4 หลักไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
    this.name = 'InvalidPinError';
  }
}

export async function closeCaseWithPin(
  itemId: string,
  pin: string,
  returnNote?: string
): Promise<void> {
  if (!/^\d{4}$/.test(pin.trim())) {
    throw new InvalidPinError();
  }

  const pinHash = await hashPin(pin, itemId);
  const itemRef = doc(db, ITEMS_COLLECTION, itemId);
  const verifyRef = doc(db, VERIFICATIONS_COLLECTION, itemId);
  const trimmedNote = (returnNote || '').trim().slice(0, 300);

  const itemUpdates: Record<string, unknown> = {
    status: 'returned',
    updatedAt: serverTimestamp(),
  };
  if (trimmedNote) {
    itemUpdates.returnNote = trimmedNote;
  }

  try {
    const batch = writeBatch(db);
    batch.set(verifyRef, {
      action: 'return',
      pinHash,
      createdAt: serverTimestamp(),
    });
    batch.update(itemRef, itemUpdates);
    await batch.commit();
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code;
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (code === 'permission-denied' || msg.includes('permission') || msg.includes('insufficient')) {
      throw new InvalidPinError();
    }
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function deleteItemWithPin(itemId: string, pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin.trim())) {
    throw new InvalidPinError();
  }

  const pinHash = await hashPin(pin, itemId);
  const itemRef = doc(db, ITEMS_COLLECTION, itemId);
  const pinRef = doc(db, PINS_COLLECTION, itemId);
  const userPinRef = doc(db, USER_PINS_COLLECTION, itemId);
  const verifyRef = doc(db, VERIFICATIONS_COLLECTION, itemId);

  try {
    const batch = writeBatch(db);
    batch.set(verifyRef, {
      action: 'delete',
      pinHash,
      createdAt: serverTimestamp(),
    });
    batch.delete(itemRef);
    batch.delete(pinRef);
    batch.delete(userPinRef);
    await batch.commit();
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code;
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (code === 'permission-denied' || msg.includes('permission') || msg.includes('insufficient')) {
      throw new InvalidPinError();
    }
    handleFirestoreError(error, OperationType.DELETE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

/* ==================== Admin Operations ==================== */

export async function adminCloseCase(itemId: string, returnNote?: string): Promise<void> {
  const trimmedNote = (returnNote || '').trim().slice(0, 300);
  const updates: Record<string, unknown> = {
    status: 'returned',
    updatedAt: serverTimestamp(),
  };
  if (trimmedNote) {
    updates.returnNote = trimmedNote;
  }

  try {
    await updateDoc(doc(db, ITEMS_COLLECTION, itemId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function adminUpdateItem(itemId: string, updates: AdminUpdatePayload): Promise<void> {
  const title = updates.title.trim().slice(0, 120);
  const location = updates.location.trim().slice(0, 120);
  const description = updates.description.trim().slice(0, 800);
  const contact = updates.contact.trim().slice(0, 120);

  if (!title || !location || !contact) {
    throw new Error('กรุณากรอกชื่อสิ่งของ สถานที่ และช่องทางติดต่อให้ครบถ้วน');
  }

  const docUpdates: Record<string, unknown> = {
    type: updates.type,
    status: updates.status,
    title,
    category: updates.category,
    location,
    description,
    contact,
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.notifyEmail === 'string') {
    docUpdates.notifyEmail = updates.notifyEmail.trim().slice(0, 160);
  }

  try {
    await updateDoc(doc(db, ITEMS_COLLECTION, itemId), docUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function adminUpdateItemDriveLinks(
  itemId: string,
  links: { driveFileId: string; driveFileUrl: string; driveImageUrl: string }
): Promise<void> {
  try {
    await updateDoc(doc(db, ITEMS_COLLECTION, itemId), {
      driveFileId: links.driveFileId.slice(0, 160),
      driveFileUrl: links.driveFileUrl.slice(0, 500),
      driveImageUrl: links.driveImageUrl.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreError(error, OperationType.UPDATE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function adminDeleteItem(itemId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, ITEMS_COLLECTION, itemId));
    batch.delete(doc(db, PINS_COLLECTION, itemId));
    batch.delete(doc(db, USER_PINS_COLLECTION, itemId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ITEMS_COLLECTION}/${itemId}`);
  }
}

export async function adminResetItemPin(
  itemId: string,
  newPin: string,
  itemMeta?: { title?: string; authorUid?: string; authorEmail?: string }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('กรุณาเข้าสู่ระบบผู้ดูแลก่อนเปลี่ยนรหัส PIN');
  }

  const trimmed = newPin.trim();
  if (!/^\d{4}$/.test(trimmed)) {
    throw new Error('กรุณากำหนดรหัส PIN เป็นตัวเลข 4 หลัก');
  }

  try {
    const pinHash = await hashPin(trimmed, itemId);
    const userPinRef = doc(db, USER_PINS_COLLECTION, itemId);
    const userPinSnap = await getDoc(userPinRef);

    const batch = writeBatch(db);
    batch.set(doc(db, PINS_COLLECTION, itemId), {
      pinHash,
      createdAt: serverTimestamp(),
    });

    if (userPinSnap.exists()) {
      const existingData = userPinSnap.data();
      batch.update(userPinRef, {
        pinCode: trimmed,
        itemTitle: (
          itemMeta?.title ||
          (typeof existingData?.itemTitle === 'string' ? existingData.itemTitle : '') ||
          'รายการสิ่งของ'
        ).slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    } else {
      let ownerUid = itemMeta?.authorUid || '';
      let ownerEmail = itemMeta?.authorEmail || '';
      let itemTitle = itemMeta?.title || '';

      if (!ownerUid || !itemTitle) {
        const itemSnap = await getDoc(doc(db, ITEMS_COLLECTION, itemId));
        if (itemSnap.exists()) {
          const itemData = itemSnap.data();
          if (!ownerUid && typeof itemData.authorUid === 'string') ownerUid = itemData.authorUid;
          if (!ownerEmail && typeof itemData.authorEmail === 'string') {
            ownerEmail = itemData.authorEmail;
          }
          if (!itemTitle && typeof itemData.title === 'string') itemTitle = itemData.title;
        }
      }

      if (ownerUid) {
        batch.set(userPinRef, {
          itemId,
          itemTitle: (itemTitle || 'รายการสิ่งของ').slice(0, 120),
          ownerUid,
          ownerEmail: ownerEmail.slice(0, 160),
          pinCode: trimmed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${PINS_COLLECTION}/${itemId}`);
  }
}

export async function adminClearDemoItems(items: LostFoundItem[]): Promise<number> {
  const demoItems = items.filter((item) => item.isDemo);
  if (demoItems.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const item of demoItems) {
      batch.delete(doc(db, ITEMS_COLLECTION, item.id));
      batch.delete(doc(db, PINS_COLLECTION, item.id));
      batch.delete(doc(db, USER_PINS_COLLECTION, item.id));
    }
    await batch.commit();
    return demoItems.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, ITEMS_COLLECTION);
  }
}

function mapUserItemPinDoc(docSnap: { id: string; data: () => Record<string, unknown> }): UserItemPin {
  const d = docSnap.data();
  return {
    itemId: typeof d.itemId === 'string' ? d.itemId : docSnap.id,
    itemTitle: typeof d.itemTitle === 'string' ? d.itemTitle : '',
    ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : '',
    ownerEmail: typeof d.ownerEmail === 'string' ? d.ownerEmail : undefined,
    pinCode: typeof d.pinCode === 'string' ? d.pinCode : '',
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null,
    updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null,
  };
}

export async function fetchMyItemPins(ownerUid: string): Promise<Record<string, UserItemPin>> {
  if (!ownerUid) return {};
  const myPinsQuery = query(
    collection(db, USER_PINS_COLLECTION),
    where('ownerUid', '==', ownerUid),
    limit(100)
  );
  try {
    const snapshot = await getDocs(myPinsQuery);
    const map: Record<string, UserItemPin> = {};
    for (const docSnap of snapshot.docs) {
      const parsed = mapUserItemPinDoc({
        id: docSnap.id,
        data: () => docSnap.data({ serverTimestamps: 'estimate' }),
      });
      map[parsed.itemId] = parsed;
    }
    return map;
  } catch (error) {
    logFirestoreError(error, OperationType.LIST, USER_PINS_COLLECTION);
    return {};
  }
}

export function subscribeToMyItemPins(
  ownerUid: string,
  onData: (pins: Record<string, UserItemPin>) => void
): () => void {
  if (!ownerUid) {
    onData({});
    return () => {};
  }
  const myPinsQuery = query(
    collection(db, USER_PINS_COLLECTION),
    where('ownerUid', '==', ownerUid),
    limit(100)
  );
  return onSnapshot(
    myPinsQuery,
    (snapshot) => {
      const map: Record<string, UserItemPin> = {};
      for (const docSnap of snapshot.docs) {
        const parsed = mapUserItemPinDoc({
          id: docSnap.id,
          data: () => docSnap.data({ serverTimestamps: 'estimate' }),
        });
        map[parsed.itemId] = parsed;
      }
      onData(map);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, USER_PINS_COLLECTION);
    }
  );
}

export function subscribeToAdminItemPins(
  onData: (pins: Record<string, UserItemPin>) => void,
  onError?: (err: unknown) => void
): () => void {
  const pinsQuery = query(collection(db, USER_PINS_COLLECTION), limit(100));
  return onSnapshot(
    pinsQuery,
    (snapshot) => {
      const map: Record<string, UserItemPin> = {};
      for (const docSnap of snapshot.docs) {
        const parsed = mapUserItemPinDoc({
          id: docSnap.id,
          data: () => docSnap.data({ serverTimestamps: 'estimate' }),
        });
        map[parsed.itemId] = parsed;
      }
      onData(map);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, USER_PINS_COLLECTION);
      onError?.(error);
    }
  );
}
