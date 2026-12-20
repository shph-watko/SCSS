export type ItemType = 'lost' | 'found';
export type ItemStatus = 'lost' | 'found' | 'returned';
export type ItemCategory = 'it' | 'wallet' | 'keys' | 'personal' | 'other';

export interface LostFoundItem {
  id: string;
  type: ItemType;
  status: ItemStatus;
  title: string;
  category: ItemCategory;
  location: string;
  description: string;
  contact: string;
  imageUrl?: string;
  driveFileId?: string;
  driveFileUrl?: string;
  driveImageUrl?: string;
  isDemo?: boolean;
  authorUid?: string;
  authorEmail?: string;
  notifyEmail?: string;
  returnNote?: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface GoogleSheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  driveFolderId?: string;
  driveFolderUrl?: string;
}

export interface ApprovedAdminEmail {
  email: string;
  displayName?: string;
  role: 'admin';
  approvedByUid: string;
  approvedByEmail: string;
  status?: 'pending' | 'accepted';
  acceptedAt?: Date | null;
  createdAt: Date | null;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface FloatingNotification {
  id: string;
  kind: 'chat' | 'admin';
  title: string;
  fromLabel: string;
  durationMs: number;
}

export interface ChatThread {
  id: string;
  itemId: string;
  itemTitle: string;
  itemType: ItemType;
  itemStatus: ItemStatus;
  ownerUid: string;
  ownerEmail?: string;
  participantUid: string;
  participantEmail?: string;
  participantName?: string;
  lastMessage: string;
  lastSenderUid: string;
  meetupSpot?: string;
  ownerLastReadAt?: Date | null;
  participantLastReadAt?: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  isPendingSync?: boolean;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderEmail?: string;
  senderName?: string;
  text: string;
  meetupSpot?: string;
  createdAt: Date | null;
}

export interface UserUsageRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  provider: string;
  loginCount: number;
  lastUserAgent?: string;
  firstLoginAt: Date | null;
  lastLoginAt: Date | null;
}

export interface UserItemPin {
  itemId: string;
  itemTitle: string;
  ownerUid: string;
  ownerEmail?: string;
  pinCode: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

