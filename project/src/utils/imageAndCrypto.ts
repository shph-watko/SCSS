export interface CompressedImageResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

/**
 * Compresses an uploaded image using HTML5 Canvas to max 800px width
 * and guarantees the resulting JPEG data URL fits safely under 300KB for Firestore.
 */
export async function compressImageFile(file: File): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  const objectUrl = URL.createObjectURL(file);
  let imageBitmap: HTMLImageElement;
  try {
    imageBitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองใช้ไฟล์ JPG หรือ PNG'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const maxSizes = [1280, 960, 720, 480];
  let finalDataUrl = '';
  let finalWidth = imageBitmap.naturalWidth || imageBitmap.width;
  let finalHeight = imageBitmap.naturalHeight || imageBitmap.height;

  for (const maxWidth of maxSizes) {
    let targetWidth = imageBitmap.naturalWidth || imageBitmap.width;
    let targetHeight = imageBitmap.naturalHeight || imageBitmap.height;

    if (targetWidth > maxWidth) {
      const ratio = maxWidth / targetWidth;
      targetWidth = maxWidth;
      targetHeight = Math.max(1, Math.round(targetHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('เบราว์เซอร์ไม่รองรับการย่อขนาดรูปภาพ');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

    let quality = 0.86;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);

    while (dataUrl.length > 395_000 && quality > 0.42) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    finalDataUrl = dataUrl;
    finalWidth = targetWidth;
    finalHeight = targetHeight;

    if (dataUrl.length <= 395_000) {
      break;
    }
  }

  if (finalDataUrl.length > 440_000) {
    throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินไปหลังการย่อ กรุณาเลือกรูปอื่น');
  }

  const compressedBytes = Math.round(
    (finalDataUrl.length - 'data:image/jpeg;base64,'.length) * 0.75
  );

  return {
    dataUrl: finalDataUrl,
    originalBytes,
    compressedBytes,
    width: finalWidth,
    height: finalHeight,
  };
}

export interface HighQualityImageResult {
  blob: Blob;
  previewDataUrl: string;
  originalBytes: number;
  uploadedBytes: number;
  width: number;
  height: number;
  fileName: string;
}

/**
 * Prepares a high-resolution image (up to 2048px width, high JPEG quality) for Google Drive upload
 * while also producing a compact preview thumbnail for instant UI display and fallback.
 */
export async function prepareHighQualityImageForDrive(
  file: File
): Promise<HighQualityImageResult> {
  const originalBytes = file.size;
  const compactPreview = await compressImageFile(file);

  const objectUrl = URL.createObjectURL(file);
  let imageBitmap: HTMLImageElement;
  try {
    imageBitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองใช้ไฟล์ JPG หรือ PNG'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const naturalWidth = imageBitmap.naturalWidth || imageBitmap.width || compactPreview.width;
  const naturalHeight = imageBitmap.naturalHeight || imageBitmap.height || compactPreview.height;

  // If the original file is already reasonably sized (<= 4.5MB) and standard web image, upload the exact original file!
  const isDirectFriendly =
    originalBytes <= 4_500_000 &&
    ['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase());

  if (isDirectFriendly) {
    return {
      blob: file,
      previewDataUrl: compactPreview.dataUrl,
      originalBytes,
      uploadedBytes: file.size,
      width: naturalWidth,
      height: naturalHeight,
      fileName: file.name || `pnru_item_${Date.now()}.jpg`,
    };
  }

  // Otherwise resize smoothly to max 2048px wide at 0.92 JPEG quality so details remain sharp
  const maxWidth = 2048;
  let targetWidth = naturalWidth;
  let targetHeight = naturalHeight;
  if (targetWidth > maxWidth) {
    const ratio = maxWidth / targetWidth;
    targetWidth = maxWidth;
    targetHeight = Math.max(1, Math.round(targetHeight * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพความละเอียดสูง');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

  const hqBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('ไม่สามารถสร้างไฟล์รูปภาพความละเอียดสูงได้'))),
      'image/jpeg',
      0.92
    );
  });

  const baseName = (file.name || `pnru_item_${Date.now()}`).replace(/\.[^.]+$/, '');
  return {
    blob: hqBlob,
    previewDataUrl: compactPreview.dataUrl,
    originalBytes,
    uploadedBytes: hqBlob.size,
    width: targetWidth,
    height: targetHeight,
    fileName: `${baseName}_hq.jpg`,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sha256Pure(bytes: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Computes a deterministic salted SHA-256 hex digest for a 4-digit PIN.
 */
export async function hashPin(pin: string, itemId: string): Promise<string> {
  const normalized = `${itemId}:pnru-lf-v1:${pin.trim()}`;
  const encoded = new TextEncoder().encode(normalized);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256Pure(encoded);
}

export function formatRelativeTimeThai(
  date: Date | null,
  lang: 'th' | 'en' = 'th'
): string {
  if (!date) return lang === 'en' ? 'Just now' : 'เมื่อสักครู่';
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  if (diffSec < 60) return lang === 'en' ? 'Just now' : 'เมื่อสักครู่';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'en' ? `${diffMin}m ago` : `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'en' ? `${diffHr}h ago` : `${diffHr} ชั่วโมงที่แล้ว`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return lang === 'en' ? `${diffDay}d ago` : `${diffDay} วันที่แล้ว`;
  return date.toLocaleDateString(lang === 'en' ? 'en-US' : 'th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

export function formatDateTimeThai(
  date: Date | null,
  includeSeconds = false,
  lang: 'th' | 'en' = 'th'
): string {
  if (!date) return lang === 'en' ? 'Syncing timestamp...' : 'กำลังบันทึกวันเวลา...';
  const locale = lang === 'en' ? 'en-US' : 'th-TH';
  const datePart = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  });
  return lang === 'en' ? `${datePart} · ${timePart}` : `${datePart} · ${timePart} น.`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
