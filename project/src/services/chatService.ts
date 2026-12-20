import {
  collection,
  doc,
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
import { auth, db, handleFirestoreError, logFirestoreError, OperationType } from '../firebase';
import { ChatMessage, ChatThread, LostFoundItem } from '../types';

const THREADS_COLLECTION = 'chat_threads';
const MESSAGES_SUBCOLLECTION = 'messages';

function generateMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `msg_${Date.now()}_${rand}`;
}

export function buildParticipantThreadId(itemId: string, participantUid: string): string {
  return `${itemId}_${participantUid}`;
}

function mapThreadDoc(docSnap: {
  id: string;
  metadata?: { hasPendingWrites?: boolean };
  data: (opt?: { serverTimestamps: 'estimate' }) => Record<string, unknown>;
}): ChatThread {
  const raw = docSnap.data();
  const d = docSnap.data({ serverTimestamps: 'estimate' });
  const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
  const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
  const isPendingSync = !raw.createdAt && Boolean(docSnap.metadata?.hasPendingWrites);
  return {
    id: docSnap.id,
    itemId: String(d.itemId ?? ''),
    itemTitle: String(d.itemTitle ?? ''),
    itemType: d.itemType === 'found' ? 'found' : 'lost',
    itemStatus:
      d.itemStatus === 'returned'
        ? 'returned'
        : d.itemStatus === 'found'
          ? 'found'
          : 'lost',
    ownerUid: String(d.ownerUid ?? ''),
    ownerEmail: typeof d.ownerEmail === 'string' ? d.ownerEmail : undefined,
    participantUid: String(d.participantUid ?? ''),
    participantEmail: typeof d.participantEmail === 'string' ? d.participantEmail : undefined,
    participantName: typeof d.participantName === 'string' ? d.participantName : undefined,
    lastMessage: String(d.lastMessage ?? ''),
    lastSenderUid: String(d.lastSenderUid ?? ''),
    meetupSpot: typeof d.meetupSpot === 'string' ? d.meetupSpot : undefined,
    ownerLastReadAt: d.ownerLastReadAt instanceof Timestamp ? d.ownerLastReadAt.toDate() : null,
    participantLastReadAt:
      d.participantLastReadAt instanceof Timestamp ? d.participantLastReadAt.toDate() : null,
    createdAt: createdTs,
    updatedAt: updatedTs,
    isPendingSync,
  };
}

export function subscribeToUserChatThreads(
  userUid: string,
  onThreads: (threads: ChatThread[]) => void
): () => void {
  if (!userUid) {
    onThreads([]);
    return () => {};
  }

  let ownerMap = new Map<string, ChatThread>();
  let participantMap = new Map<string, ChatThread>();
  let hasOwnerLoaded = false;
  let hasParticipantLoaded = false;

  const emitMerged = () => {
    if (!hasOwnerLoaded || !hasParticipantLoaded) return;
    const merged = new Map<string, ChatThread>();
    ownerMap.forEach((val, key) => merged.set(key, val));
    participantMap.forEach((val, key) => merged.set(key, val));
    const list = Array.from(merged.values()).sort(
      (a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)
    );
    onThreads(list);
  };

  const ownerQ = query(
    collection(db, THREADS_COLLECTION),
    where('ownerUid', '==', userUid),
    limit(50)
  );
  const participantQ = query(
    collection(db, THREADS_COLLECTION),
    where('participantUid', '==', userUid),
    limit(50)
  );

  const unsubOwner = onSnapshot(
    ownerQ,
    (snap) => {
      const next = new Map<string, ChatThread>();
      snap.docs.forEach((docSnap) => {
        next.set(docSnap.id, mapThreadDoc(docSnap));
      });
      ownerMap = next;
      hasOwnerLoaded = true;
      emitMerged();
    },
    (err) => {
      hasOwnerLoaded = true;
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        console.warn('Owner chat threads listener skipped:', err);
      } else {
        logFirestoreError(err, OperationType.LIST, THREADS_COLLECTION);
      }
      emitMerged();
    }
  );

  const unsubParticipant = onSnapshot(
    participantQ,
    (snap) => {
      const next = new Map<string, ChatThread>();
      snap.docs.forEach((docSnap) => {
        next.set(docSnap.id, mapThreadDoc(docSnap));
      });
      participantMap = next;
      hasParticipantLoaded = true;
      emitMerged();
    },
    (err) => {
      hasParticipantLoaded = true;
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        console.warn('Participant chat threads listener skipped:', err);
      } else {
        logFirestoreError(err, OperationType.LIST, THREADS_COLLECTION);
      }
      emitMerged();
    }
  );

  return () => {
    unsubOwner();
    unsubParticipant();
  };
}

export function subscribeToAllChatThreads(
  onThreads: (threads: ChatThread[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const allThreadsQ = query(
    collection(db, THREADS_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    allThreadsQ,
    (snap) => {
      const list = snap.docs.map((docSnap) => mapThreadDoc(docSnap));
      onThreads(list);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        console.warn('Admin chat audit listener denied:', err);
      } else {
        logFirestoreError(err, OperationType.LIST, THREADS_COLLECTION);
      }
      onError?.(err);
    }
  );
}

export function subscribeToThreadMessages(
  threadId: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!threadId) {
    onMessages([]);
    return () => {};
  }

  const messagesQ = query(
    collection(db, THREADS_COLLECTION, threadId, MESSAGES_SUBCOLLECTION),
    orderBy('createdAt', 'asc'),
    limit(100)
  );

  return onSnapshot(
    messagesQ,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
        return {
          id: docSnap.id,
          senderUid: String(d.senderUid ?? ''),
          senderEmail: typeof d.senderEmail === 'string' ? d.senderEmail : undefined,
          senderName: typeof d.senderName === 'string' ? d.senderName : undefined,
          text: String(d.text ?? ''),
          meetupSpot: typeof d.meetupSpot === 'string' ? d.meetupSpot : undefined,
          createdAt: createdTs,
        };
      });
      onMessages(list);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        console.warn(
          'Chat messages listener unavailable (pending or removed thread):',
          threadId
        );
      } else {
        logFirestoreError(
          err,
          OperationType.LIST,
          `${THREADS_COLLECTION}/${threadId}/${MESSAGES_SUBCOLLECTION}`
        );
      }
      onError?.(err);
    }
  );
}

export interface SendChatMessageParams {
  item: {
    id: string;
    title: string;
    type: LostFoundItem['type'];
    status: LostFoundItem['status'];
    authorUid?: string;
    authorEmail?: string;
  };
  threadId: string;
  existingThread: ChatThread | null;
  text: string;
  meetupSpot?: string;
}

export async function sendChatMessage(params: SendChatMessageParams): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Please sign in with your email or Google account before sending messages.');
  }

  const cleanText = params.text.trim().slice(0, 500);
  if (!cleanText) return;

  const cleanSpot = (params.meetupSpot || '').trim().slice(0, 160);
  const senderName = (
    currentUser.displayName ||
    currentUser.email?.split('@')[0] ||
    'PNRU User'
  ).slice(0, 120);
  const senderEmail = (currentUser.email || '').slice(0, 160);

  const threadRef = doc(db, THREADS_COLLECTION, params.threadId);
  const msgId = generateMessageId();
  const msgRef = doc(db, THREADS_COLLECTION, params.threadId, MESSAGES_SUBCOLLECTION, msgId);

  const messagePayload: Record<string, unknown> = {
    senderUid: currentUser.uid,
    senderEmail,
    senderName,
    text: cleanText,
    createdAt: serverTimestamp(),
  };
  if (cleanSpot) {
    messagePayload.meetupSpot = cleanSpot;
  }

  const commitAsUpdate = async () => {
    const batch = writeBatch(db);
    const isOwner = params.existingThread?.ownerUid === currentUser.uid;
    const threadUpdates: Record<string, unknown> = {
      itemTitle: params.item.title.trim().slice(0, 120) || 'Lost & Found Item',
      itemStatus: params.item.status,
      lastMessage: cleanText,
      lastSenderUid: currentUser.uid,
      updatedAt: serverTimestamp(),
      ...(isOwner
        ? { ownerLastReadAt: serverTimestamp() }
        : { participantLastReadAt: serverTimestamp() }),
    };
    if (cleanSpot) {
      threadUpdates.meetupSpot = cleanSpot;
    }
    batch.update(threadRef, threadUpdates);
    batch.set(msgRef, messagePayload);
    await batch.commit();
  };

  const commitAsCreate = async () => {
    if (!params.item.authorUid) {
      throw new Error('Cannot start chat because the post owner ID is unavailable.');
    }
    const batch = writeBatch(db);
    const threadCreate: Record<string, unknown> = {
      itemId: params.item.id,
      itemTitle: params.item.title.trim().slice(0, 120) || 'Lost & Found Item',
      itemType: params.item.type,
      itemStatus: params.item.status,
      ownerUid: params.item.authorUid,
      ownerEmail: (params.item.authorEmail || '').slice(0, 160),
      participantUid: currentUser.uid,
      participantEmail: senderEmail,
      participantName: senderName,
      lastMessage: cleanText,
      lastSenderUid: currentUser.uid,
      participantLastReadAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanSpot) {
      threadCreate.meetupSpot = cleanSpot;
    }
    batch.set(threadRef, threadCreate);
    batch.set(msgRef, messagePayload);
    await batch.commit();
  };

  try {
    if (params.existingThread) {
      await commitAsUpdate();
    } else {
      try {
        await commitAsCreate();
      } catch (createErr) {
        // If thread already existed prior to local listener hydration, fall back to update
        const msg = createErr instanceof Error ? createErr.message.toLowerCase() : '';
        if (msg.includes('permission') || msg.includes('already')) {
          await commitAsUpdate();
        } else {
          throw createErr;
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${THREADS_COLLECTION}/${params.threadId}`);
  }
}

export async function markChatThreadAsRead(
  threadId: string,
  role: 'owner' | 'participant'
): Promise<void> {
  if (!auth.currentUser || !threadId) return;
  try {
    const fieldName = role === 'owner' ? 'ownerLastReadAt' : 'participantLastReadAt';
    await updateDoc(doc(db, THREADS_COLLECTION, threadId), {
      [fieldName]: serverTimestamp(),
    });
  } catch {
    // Non-fatal if user navigates away or rules/permissions race transiently
  }
}
