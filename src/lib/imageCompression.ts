/**
 * Client-side HTML5 Canvas image resizer & JPEG compressor for Student Photos.
 * Resizes proportionally to max 300x300 pixels and compresses to JPEG (quality 0.7,
 * typically 20–50 KB) as a Base64 data URL so photos can be stored directly inside
 * each student's Firestore document without requiring paid Firebase Storage.
 */

export interface CompressedPhotoResult {
  dataUrl: string;
  width: number;
  height: number;
  approxBytes: number;
  approxKb: number;
}

export const MAX_STUDENT_PHOTO_DIM = 300;
export const DEFAULT_STUDENT_PHOTO_QUALITY = 0.7;
export const MAX_STUDENT_PHOTO_DATAURL_CHARS = 75000;

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.round((base64.length * 3) / 4);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image. Please upload a valid JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

export async function compressStudentPhoto(
  file: File,
  maxDimension = MAX_STUDENT_PHOTO_DIM,
  quality = DEFAULT_STUDENT_PHOTO_QUALITY
): Promise<CompressedPhotoResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error('Selected image has invalid dimensions.');
  }

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available in this browser.');
  }

  // Fill white backdrop so transparent PNG/WebP images convert cleanly to JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Start at requested JPEG quality (0.7); step down only if extraordinarily dense
  let currentQuality = quality;
  let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);

  while (dataUrl.length > MAX_STUDENT_PHOTO_DATAURL_CHARS && currentQuality > 0.35) {
    currentQuality = Number((currentQuality - 0.08).toFixed(2));
    dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  }

  // Final dimension fallback if still above limit
  if (dataUrl.length > MAX_STUDENT_PHOTO_DATAURL_CHARS) {
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.max(1, Math.round(targetWidth * 0.78));
    smallerCanvas.height = Math.max(1, Math.round(targetHeight * 0.78));
    const sCtx = smallerCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, smallerCanvas.width, smallerCanvas.height);
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
      dataUrl = smallerCanvas.toDataURL('image/jpeg', 0.6);
    }
  }

  if (dataUrl.length > MAX_STUDENT_PHOTO_DATAURL_CHARS) {
    throw new Error('Image could not be compressed under Firestore size limit. Please pick a simpler portrait photo.');
  }

  const approxBytes = estimateBase64Bytes(dataUrl);
  return {
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    approxBytes,
    approxKb: Math.max(1, Math.round(approxBytes / 1024)),
  };
}

/**
 * Compresses an uploaded portrait or thumbnail on HTML5 Canvas to stay strictly
 * beneath a target KB ceiling so it stores cleanly inside Firestore documents.
 */
export async function compressImageToTargetKb(
  file: File,
  options?: {
    maxDimension?: number;
    maxKb?: number;
    initialQuality?: number;
  }
): Promise<CompressedPhotoResult> {
  const maxDimension = options?.maxDimension ?? 480;
  const maxKb = options?.maxKb ?? 145;
  const initialQuality = options?.initialQuality ?? 0.82;
  const maxBytes = maxKb * 1024;

  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error('Selected image has invalid dimensions.');
  }

  let dim = maxDimension;
  let finalDataUrl = '';
  let finalWidth = srcWidth;
  let finalHeight = srcHeight;

  for (let pass = 0; pass < 4; pass++) {
    const scale = Math.min(1, dim / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is not available in this browser.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let q = initialQuality;
    let candidate = canvas.toDataURL('image/jpeg', q);
    while (estimateBase64Bytes(candidate) > maxBytes && q > 0.36) {
      q = Number((q - 0.08).toFixed(2));
      candidate = canvas.toDataURL('image/jpeg', q);
    }

    finalDataUrl = candidate;
    finalWidth = targetWidth;
    finalHeight = targetHeight;

    if (estimateBase64Bytes(candidate) <= maxBytes) {
      break;
    }

    dim = Math.max(96, Math.round(dim * 0.72));
  }

  const approxBytes = estimateBase64Bytes(finalDataUrl);
  if (!finalDataUrl || approxBytes > maxBytes) {
    throw new Error(`Could not compress image under ${maxKb} KB. Please choose a smaller photo.`);
  }

  return {
    dataUrl: finalDataUrl,
    width: finalWidth,
    height: finalHeight,
    approxBytes,
    approxKb: Math.max(1, Math.round(approxBytes / 1024)),
  };
}

/**
 * Compresses an uploaded Official or Sports Logo for the big-screen launch stage.
 * Preserves transparent PNG backgrounds when the compressed PNG fits within maxKb;
 * otherwise gracefully falls back to a crisp white-backed JPEG so Firestore writes succeed.
 */
export async function compressStageLogo(
  file: File,
  options?: {
    maxDimension?: number;
    maxKb?: number;
  }
): Promise<CompressedPhotoResult> {
  const maxDimension = options?.maxDimension ?? 560;
  const maxKb = options?.maxKb ?? 160;
  const maxBytes = maxKb * 1024;

  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, or WebP).');
  }

  const supportsAlpha = file.type === 'image/png' || file.type === 'image/webp';
  if (supportsAlpha) {
    const img = await loadImageFromFile(file);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (srcWidth && srcHeight) {
      let dim = maxDimension;
      for (let pass = 0; pass < 3; pass++) {
        const scale = Math.min(1, dim / Math.max(srcWidth, srcHeight));
        const targetWidth = Math.max(1, Math.round(srcWidth * scale));
        const targetHeight = Math.max(1, Math.round(srcHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.clearRect(0, 0, targetWidth, targetHeight);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const pngUrl = canvas.toDataURL('image/png');
        const pngBytes = estimateBase64Bytes(pngUrl);
        if (pngBytes <= maxBytes) {
          return {
            dataUrl: pngUrl,
            width: targetWidth,
            height: targetHeight,
            approxBytes: pngBytes,
            approxKb: Math.max(1, Math.round(pngBytes / 1024)),
          };
        }
        dim = Math.max(220, Math.round(dim * 0.72));
      }
    }
  }

  return compressImageToTargetKb(file, {
    maxDimension,
    maxKb,
    initialQuality: 0.88,
  });
}
