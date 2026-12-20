export interface DriveFolderInfo {
  folderId: string;
  folderUrl: string;
}

export interface DriveUploadedFile {
  fileId: string;
  webViewLink: string;
  displayUrl: string;
}

const DRIVE_FOLDER_NAME = 'PNRU Lost & Found — คลังรูปภาพและฐานข้อมูล';

export class WorkspaceAuthExpiredError extends Error {
  constructor(message = 'สิทธิ์เชื่อมต่อ Google Drive / Sheets หมดอายุ กรุณากดยืนยันสิทธิ์ Google อีกครั้ง') {
    super(message);
    this.name = 'WorkspaceAuthExpiredError';
  }
}

async function setAnyoneReaderPermission(accessToken: string, fileId: string): Promise<void> {
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    });
  } catch {
    // Non-fatal if organization policies restrict anyone permissions
  }
}

/**
 * Ensures the central Google Drive folder exists for storing high-resolution item images.
 */
export async function ensureCentralDriveFolder(
  accessToken: string,
  existingFolderId?: string
): Promise<DriveFolderInfo> {
  if (existingFolderId) {
    const checkRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFolderId)}?fields=id,name,webViewLink,trashed`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (checkRes.status === 401) {
      throw new WorkspaceAuthExpiredError();
    }
    if (checkRes.ok) {
      const existing = (await checkRes.json()) as {
        id?: string;
        webViewLink?: string;
        trashed?: boolean;
      };
      if (existing.id && !existing.trashed) {
        return {
          folderId: existing.id,
          folderUrl:
            existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
        };
      }
    }
  }

  const query = `name='${DRIVE_FOLDER_NAME.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,webViewLink)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401) {
    throw new WorkspaceAuthExpiredError();
  }

  if (listRes.ok) {
    const listData = (await listRes.json()) as {
      files?: Array<{ id: string; webViewLink?: string }>;
    };
    const found = listData.files?.[0];
    if (found?.id) {
      return {
        folderId: found.id,
        folderUrl: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      };
    }
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (createRes.status === 401 || createRes.status === 403) {
    throw new WorkspaceAuthExpiredError();
  }
  if (!createRes.ok) {
    throw new Error('ไม่สามารถสร้างโฟลเดอร์ Google Drive สำหรับเก็บรูปภาพได้');
  }

  const created = (await createRes.json()) as { id: string; webViewLink?: string };
  await setAnyoneReaderPermission(accessToken, created.id);

  return {
    folderId: created.id,
    folderUrl: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

/**
 * Uploads a high-quality image Blob to Google Drive using multipart/related upload
 * and returns both the original Drive webViewLink and a direct high-res thumbnail URL.
 */
export async function uploadHighQualityImageToDrive(
  accessToken: string,
  params: {
    fileBlob: Blob;
    fileName: string;
    folderId?: string;
  }
): Promise<DriveUploadedFile> {
  const attemptUpload = async (targetFolderId?: string): Promise<Response> => {
    const metadata: Record<string, unknown> = {
      name: params.fileName,
    };
    if (targetFolderId) {
      metadata.parents = [targetFolderId];
    }

    const boundary = `pnru_drive_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const mimeType = params.fileBlob.type || 'image/jpeg';

    const headerPart = new Blob(
      [
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
        JSON.stringify(metadata),
        `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      ],
      { type: 'text/plain' }
    );
    const footerPart = new Blob([`\r\n--${boundary}--`], { type: 'text/plain' });
    const multipartBody = new Blob([headerPart, params.fileBlob, footerPart]);

    return fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink,thumbnailLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
  };

  let uploadRes = await attemptUpload(params.folderId);
  if ((uploadRes.status === 403 || uploadRes.status === 404) && params.folderId) {
    // Reporter may not have write access to Admin's folder; create/use their own Drive folder
    const personalFolder = await ensureCentralDriveFolder(accessToken);
    uploadRes = await attemptUpload(personalFolder.folderId);
  }

  if (uploadRes.status === 401 || uploadRes.status === 403) {
    throw new WorkspaceAuthExpiredError();
  }
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(
      errText
        ? `อัปโหลดรูปเข้า Google Drive ไม่สำเร็จ (${uploadRes.status})`
        : 'อัปโหลดรูปเข้า Google Drive ไม่สำเร็จ'
    );
  }

  const data = (await uploadRes.json()) as {
    id: string;
    webViewLink?: string;
    webContentLink?: string;
  };

  await setAnyoneReaderPermission(accessToken, data.id);

  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    displayUrl: `https://drive.google.com/thumbnail?id=${data.id}&sz=w1600`,
  };
}
