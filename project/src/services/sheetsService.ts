import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CATEGORY_LABELS } from '../constants';
import { auth, db, handleFirestoreError, HOST_ADMIN_EMAIL, OperationType } from '../firebase';
import {
  ApprovedAdminEmail,
  GoogleSheetConfig,
  LostFoundItem,
  UserItemPin,
  UserUsageRecord,
} from '../types';
import { dataUrlToBlob } from '../utils/imageAndCrypto';
import {
  ensureCentralDriveFolder,
  uploadHighQualityImageToDrive,
  WorkspaceAuthExpiredError,
} from './driveService';
import { adminUpdateItemDriveLinks } from './lostFoundService';

const SETTINGS_COLLECTION = 'app_settings';
const SHEET_DOC_ID = 'google_sheet';
const SPREADSHEET_TITLE = 'PNRU Lost & Found — ฐานข้อมูลกลางและคลังภาพ (มรภ.พระนคร)';

const TAB_ITEMS = 'รายการแจ้งเรื่อง';
const TAB_USAGE = 'ประวัติการเข้าใช้';
const TAB_PINS = 'รหัส PIN ผู้ใช้งาน';
const TAB_ADMINS_DRIVE = 'ทีมแอดมินและคลังไดรฟ์';

function statusLabelThai(status: LostFoundItem['status']): string {
  if (status === 'lost') return 'ของหาย';
  if (status === 'found') return 'เก็บได้';
  return 'ส่งคืนแล้ว';
}

function typeLabelThai(type: LostFoundItem['type']): string {
  return type === 'lost' ? 'แจ้งของหาย' : 'แจ้งเก็บได้';
}

function formatThaiDate(date: Date | null): string {
  if (!date) return '-';
  return date.toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function buildItemRow(item: LostFoundItem, pinCode = ''): string[] {
  const driveLink = item.driveFileUrl || item.driveImageUrl || '';
  const photoStatus = driveLink
    ? 'อัปโหลดเข้า Google Drive แล้ว'
    : item.imageUrl
      ? 'มีรูปภาพแนบในระบบ'
      : 'ไม่มีรูปภาพ';

  return [
    item.id,
    typeLabelThai(item.type),
    statusLabelThai(item.status),
    item.title,
    CATEGORY_LABELS[item.category] || item.category,
    item.location,
    item.description || '-',
    item.contact,
    item.authorEmail || '-',
    formatThaiDate(item.createdAt),
    pinCode || '-',
    driveLink || '-',
    photoStatus,
  ];
}

function quoteSheetRange(tabTitle: string, a1: string): string {
  const escaped = tabTitle.replace(/'/g, "''");
  return `'${escaped}'!${a1}`;
}

export async function getSavedGoogleSheetConfig(): Promise<GoogleSheetConfig | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SHEET_DOC_ID));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      spreadsheetId: d.spreadsheetId,
      spreadsheetUrl: d.spreadsheetUrl,
      sheetTitle: d.sheetTitle,
      driveFolderId: typeof d.driveFolderId === 'string' ? d.driveFolderId : undefined,
      driveFolderUrl: typeof d.driveFolderUrl === 'string' ? d.driveFolderUrl : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Best-effort real-time append of a newly posted item row into the central Google Sheet.
 */
export async function appendItemRowToGoogleSheet(
  accessToken: string,
  item: LostFoundItem,
  pinCode = ''
): Promise<boolean> {
  try {
    const config = await getSavedGoogleSheetConfig();
    if (!config?.spreadsheetId) return false;

    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}?fields=sheets.properties.title`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!metaRes.ok) return false;

    const meta = (await metaRes.json()) as {
      sheets?: Array<{ properties?: { title?: string } }>;
    };
    const hasItemsTab = meta.sheets?.some((s) => s.properties?.title === TAB_ITEMS);
    const tabName = hasItemsTab
      ? TAB_ITEMS
      : meta.sheets?.[0]?.properties?.title || config.sheetTitle || TAB_ITEMS;
    const range = quoteSheetRange(tabName, 'A:M');

    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: [buildItemRow(item, pinCode)],
        }),
      }
    );
    return appendRes.ok;
  } catch {
    return false;
  }
}

export interface SyncAllDatabaseParams {
  accessToken: string;
  items: LostFoundItem[];
  usageLogs: UserUsageRecord[];
  adminItemPins: Record<string, UserItemPin>;
  approvedAdmins: ApprovedAdminEmail[];
  existingConfig?: GoogleSheetConfig | null;
}

/**
 * Admin-only:
 * 1) Ensures the central Google Drive folder exists and backs up any inline item photos into Drive.
 * 2) Creates/updates one central Google Sheet with all 4 database tabs:
 *    - รายการแจ้งเรื่อง (including Google Drive photo links & PINs)
 *    - ประวัติการเข้าใช้ (all signed-in users & login counts)
 *    - รหัส PIN ผู้ใช้งาน (protected PIN vault records)
 *    - ทีมแอดมินและคลังไดรฟ์ (Host admin, invited/accepted admins, and central Google Drive folder link)
 * 3) Persists Spreadsheet + Drive folder metadata into Firestore app_settings/google_sheet.
 */
export async function syncAllDatabaseToAdminGoogleSheet(
  params: SyncAllDatabaseParams
): Promise<GoogleSheetConfig> {
  const { accessToken, items, usageLogs, adminItemPins, approvedAdmins, existingConfig } = params;

  // 1. Ensure central Google Drive folder
  const driveFolder = await ensureCentralDriveFolder(accessToken, existingConfig?.driveFolderId);

  // 2. Backfill inline item images that are not in Google Drive yet (skip bundled static assets)
  const enrichedItems: LostFoundItem[] = [];
  for (const item of items) {
    if (!item.driveFileUrl && item.imageUrl && item.imageUrl.startsWith('data:image/')) {
      try {
        const blob = dataUrlToBlob(item.imageUrl);
        const safeName = `${item.id}_${item.title.replace(/[^\w\u0E00-\u0E7F-]+/g, '_').slice(0, 40)}.jpg`;
        const uploaded = await uploadHighQualityImageToDrive(accessToken, {
          fileBlob: blob,
          fileName: safeName,
          folderId: driveFolder.folderId,
        });
        await adminUpdateItemDriveLinks(item.id, {
          driveFileId: uploaded.fileId,
          driveFileUrl: uploaded.webViewLink,
          driveImageUrl: uploaded.displayUrl,
        });
        enrichedItems.push({
          ...item,
          driveFileId: uploaded.fileId,
          driveFileUrl: uploaded.webViewLink,
          driveImageUrl: uploaded.displayUrl,
        });
        continue;
      } catch (err) {
        if (err instanceof WorkspaceAuthExpiredError) {
          throw err;
        }
        // Keep item as-is if individual image upload failed
      }
    }
    enrichedItems.push(item);
  }

  // 3. Ensure central Google Spreadsheet & all 4 tabs exist
  let spreadsheetId = existingConfig?.spreadsheetId || '';
  let spreadsheetUrl = existingConfig?.spreadsheetUrl || '';
  let existingTabs = new Set<string>();

  if (spreadsheetId) {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetUrl,sheets.properties(sheetId,title)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (metaRes.status === 401 || metaRes.status === 403) {
      throw new WorkspaceAuthExpiredError();
    }
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        spreadsheetUrl?: string;
        sheets?: Array<{ properties?: { title?: string } }>;
      };
      spreadsheetUrl = meta.spreadsheetUrl || spreadsheetUrl;
      meta.sheets?.forEach((s) => {
        if (s.properties?.title) existingTabs.add(s.properties.title);
      });
    } else {
      spreadsheetId = '';
      existingTabs = new Set<string>();
    }
  }

  const requiredTabs = [TAB_ITEMS, TAB_USAGE, TAB_PINS, TAB_ADMINS_DRIVE];

  if (!spreadsheetId) {
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: SPREADSHEET_TITLE,
          locale: 'th_TH',
        },
        sheets: requiredTabs.map((title) => ({
          properties: {
            title,
            gridProperties: { frozenRowCount: 1 },
          },
        })),
      }),
    });

    if (createRes.status === 401 || createRes.status === 403) {
      throw new WorkspaceAuthExpiredError();
    }
    if (!createRes.ok) {
      throw new Error('ไม่สามารถสร้างไฟล์ Google Sheet กลางได้ กรุณาลองเชื่อมต่อ Google อีกครั้ง');
    }

    const created = (await createRes.json()) as {
      spreadsheetId: string;
      spreadsheetUrl: string;
      sheets?: Array<{ properties?: { title?: string } }>;
    };
    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl = created.spreadsheetUrl;
    existingTabs = new Set(requiredTabs);
  } else {
    // Add any missing tabs dynamically via batchUpdate
    const missingTabs = requiredTabs.filter((tab) => !existingTabs.has(tab));
    if (missingTabs.length > 0) {
      const addRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: missingTabs.map((title) => ({
              addSheet: {
                properties: {
                  title,
                  gridProperties: { frozenRowCount: 1 },
                },
              },
            })),
          }),
        }
      );
      if (addRes.status === 401 || addRes.status === 403) {
        throw new WorkspaceAuthExpiredError();
      }
      if (!addRes.ok) {
        throw new Error('ไม่สามารถสร้างแท็บฐานข้อมูลใน Google Sheet ได้');
      }
    }
  }

  // 4. Build rows for all 4 tabs
  const itemRows: string[][] = [
    [
      'รหัสอ้างอิง',
      'ประเภท',
      'สถานะปัจจุบัน',
      'ชื่อสิ่งของ',
      'หมวดหมู่',
      'สถานที่ (มรภ.พระนคร)',
      'รายละเอียดเพิ่มเติม',
      'ช่องทางติดต่อ',
      'อีเมลผู้แจ้ง',
      'เวลาที่แจ้ง',
      'รหัส PIN 4 หลัก',
      'ลิงก์รูปภาพ Google Drive',
      'สถานะรูปภาพ',
    ],
    ...enrichedItems.map((item) => buildItemRow(item, adminItemPins[item.id]?.pinCode || '')),
  ];

  const usageRows: string[][] = [
    [
      'UID',
      'อีเมล Google',
      'ชื่อผู้ใช้',
      'จำนวนครั้งที่เข้าใช้',
      'อุปกรณ์/เบราว์เซอร์',
      'เข้าใช้ครั้งแรก',
      'เข้าใช้ล่าสุด',
    ],
    ...usageLogs.map((u) => [
      u.uid,
      u.email,
      u.displayName || '-',
      String(u.loginCount || 1),
      u.lastUserAgent || 'Google Email',
      formatThaiDate(u.firstLoginAt),
      formatThaiDate(u.lastLoginAt),
    ]),
  ];

  const pinRecords = Object.values(adminItemPins).sort(
    (a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)
  );
  const pinRows: string[][] = [
    ['รหัสอ้างอิงรายการ', 'ชื่อสิ่งของ', 'อีเมลเจ้าของ', 'รหัส PIN 4 หลัก', 'อัปเดตล่าสุด'],
    ...pinRecords.map((p) => [
      p.itemId,
      p.itemTitle,
      p.ownerEmail || '-',
      p.pinCode,
      formatThaiDate(p.updatedAt),
    ]),
  ];

  const adminRows: string[][] = [
    [
      'บทบาท',
      'อีเมล / ลิงก์คลังข้อมูล',
      'ชื่อ / รายละเอียด',
      'สถานะ',
      'ผู้เชิญ / ผู้อนุมัติ',
      'วันที่ดำเนินการ',
    ],
    [
      'คลังรูปภาพ Google Drive',
      driveFolder.folderUrl,
      `โฟลเดอร์เก็บรูปภาพความละเอียดสูง (Folder ID: ${driveFolder.folderId})`,
      'พร้อมใช้งาน',
      auth.currentUser?.email || HOST_ADMIN_EMAIL,
      formatThaiDate(new Date()),
    ],
    [
      'ไฟล์ Google Sheet กลาง',
      spreadsheetUrl,
      'ฐานข้อมูลทั้งหมด 4 แท็บ (แจ้งเรื่อง, การเข้าใช้, PIN, แอดมินและไดรฟ์)',
      'อัปเดตล่าสุดแล้ว',
      auth.currentUser?.email || HOST_ADMIN_EMAIL,
      formatThaiDate(new Date()),
    ],
    [
      'แอดมินหลัก (Host Admin)',
      HOST_ADMIN_EMAIL,
      'ผู้ดูแลระบบสูงสุด มรภ.พระนคร',
      'เปิดใช้งาน',
      'ระบบหลัก',
      '-',
    ],
    ...approvedAdmins.map((a) => [
      'แอดมินที่ได้รับเชิญ',
      a.email,
      a.displayName || '-',
      a.status === 'pending' ? 'รอผู้ถูกเชิญกดยอมรับ' : 'ตอบรับแล้ว (ใช้งานได้)',
      a.approvedByEmail || HOST_ADMIN_EMAIL,
      formatThaiDate(a.acceptedAt || a.createdAt),
    ]),
  ];

  // Clear existing ranges in one batch call
  const clearRanges = requiredTabs.map((tab) => quoteSheetRange(tab, 'A1:Z5000'));
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );
  if (clearRes.status === 401 || clearRes.status === 403) {
    throw new WorkspaceAuthExpiredError();
  }

  // Write all 4 tabs in a single batchUpdate
  const batchWriteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: quoteSheetRange(TAB_ITEMS, `A1:M${itemRows.length}`),
            majorDimension: 'ROWS',
            values: itemRows,
          },
          {
            range: quoteSheetRange(TAB_USAGE, `A1:G${usageRows.length}`),
            majorDimension: 'ROWS',
            values: usageRows,
          },
          {
            range: quoteSheetRange(TAB_PINS, `A1:E${pinRows.length}`),
            majorDimension: 'ROWS',
            values: pinRows,
          },
          {
            range: quoteSheetRange(TAB_ADMINS_DRIVE, `A1:F${adminRows.length}`),
            majorDimension: 'ROWS',
            values: adminRows,
          },
        ],
      }),
    }
  );

  if (batchWriteRes.status === 401 || batchWriteRes.status === 403) {
    throw new WorkspaceAuthExpiredError();
  }
  if (!batchWriteRes.ok) {
    throw new Error('ไม่สามารถบันทึกฐานข้อมูลทั้งหมดลงใน Google Sheet ได้');
  }

  if (!auth.currentUser) {
    throw new Error('กรุณาเข้าสู่ระบบผู้ดูแลก่อนบันทึกค่า Google Sheet');
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, SHEET_DOC_ID), {
      spreadsheetId,
      spreadsheetUrl,
      sheetTitle: TAB_ITEMS,
      driveFolderId: driveFolder.folderId,
      driveFolderUrl: driveFolder.folderUrl,
      updatedByUid: auth.currentUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SHEET_DOC_ID}`);
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    sheetTitle: TAB_ITEMS,
    driveFolderId: driveFolder.folderId,
    driveFolderUrl: driveFolder.folderUrl,
  };
}
