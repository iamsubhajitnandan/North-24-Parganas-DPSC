/**
 * Helpers for safely resolving any Google Drive share link or direct HTTPS URL
 * into embeddable image preview URLs (with fallbacks) and downloadable links.
 */

const SAFE_HTTP_RE = /^https?:\/\/\S+$/i;

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 600 && SAFE_HTTP_RE.test(trimmed);
}

/**
 * Extracts a Google Drive file ID from any common share/view/open/uc/thumbnail/lh3 URL.
 */
export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Format: https://drive.google.com/file/d/<ID>/view?...
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (fileMatch?.[1]) return fileMatch[1];

  // Format: https://drive.google.com/thumbnail?id=<ID>
  //         https://drive.google.com/open?id=<ID>
  //         https://drive.google.com/uc?id=<ID>&export=view
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('drive.google.com')) {
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
        return idParam;
      }
      const pathMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
      if (pathMatch?.[1]) return pathMatch[1];
    }
    if (host.includes('googleusercontent.com')) {
      const pathMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
      if (pathMatch?.[1]) return pathMatch[1];
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Converts any Google Drive share link to a reliable direct image URL for <img> tags.
 * Non-Drive HTTPS image URLs are returned as-is.
 */
export function resolveGoogleDriveImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const fileId = extractGoogleDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
  }
  return trimmed;
}

/**
 * Ordered list of fallback image URLs for a Google Drive photo in case one endpoint is throttled.
 */
export function getGoogleDriveImageFallbacks(imageUrl: string, driveUrl?: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string) => {
    if (!u) return;
    const t = u.trim();
    if (t && !candidates.includes(t)) candidates.push(t);
  };

  const fileId = extractGoogleDriveFileId(driveUrl || '') || extractGoogleDriveFileId(imageUrl);
  if (fileId) {
    pushUnique(`https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`);
    pushUnique(`https://lh3.googleusercontent.com/d/${fileId}`);
    pushUnique(`https://drive.google.com/uc?export=view&id=${fileId}`);
  }
  pushUnique(imageUrl);
  return candidates;
}

/**
 * Converts a Google Drive share link into a direct download link for PDFs/forms when applicable.
 */
export function resolveDriveDownloadUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const fileId = extractGoogleDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return trimmed;
}

export function isGoogleDriveFolderUrl(rawUrl: string): boolean {
  return /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//i.test(rawUrl.trim());
}
