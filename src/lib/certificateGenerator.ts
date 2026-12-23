import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { OFFICIAL_32_EVENT_SLOTS } from '../data/defaults';
import type { CertificatePlace, EventResultRecord, Gender, GroupCode, PortalConfig } from '../types/sports';

export const OFFICIAL_CERT_TEMPLATE_URL = '/assets/aistudio/IMG_20261223_001905_5e94faad.png';
export const OFFICIAL_VERIFY_BASE_URL = 'https://www.n24pgsdpsc.in/verify-certificate';

export type CertificatePrintMode = 'full' | 'preprinted';

export interface CertificateEntry {
  studentName: string;
  schoolName: string;
  panchayatName?: string;
  circleName?: string;
  groupLabel: string;
  groupCode: GroupCode;
  gender: Gender;
  place: CertificatePlace;
  eventName: string;
  eventId: string;
  chestNumber?: string;
  performance?: string;
  certificateNumber?: string;
  slNo?: string;
  photoDataUrl?: string;
  issueDate?: string;
}

export interface CertificateDesignOptions {
  editionNumber: string; // kept for compatibility with existing callers
  editionSuffix: string;
  meetTitle: string;
  circleName: string;
  sisSubtitle: string;
  eventDate: string; // e.g. "24/12/2026"
  blankMode?: boolean;
  printMode?: CertificatePrintMode; // 'full' | 'preprinted'
  offsetXMm?: number; // printer calibration for preprinted stock
  offsetYMm?: number;
  verifyBaseUrl?: string; // defaults to https://www.n24pgsdpsc.in/verify-certificate
}

export const DEFAULT_CERTIFICATE_OPTIONS: CertificateDesignOptions = {
  editionNumber: '42',
  editionSuffix: 'nd',
  meetTitle: 'DISTRICT LEVEL ANNUAL SPORTS MEET - 2026',
  circleName: 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS',
  sisSubtitle: '(DPSC, North 24 Parganas)',
  eventDate: '24/12/2026',
  blankMode: false,
  printMode: 'full',
  offsetXMm: 0,
  offsetYMm: 0,
  verifyBaseUrl: OFFICIAL_VERIFY_BASE_URL,
};

// Exact 4:3 dimensions matching /public/assets/aistudio/IMG_20261223_001905_5e94faad.png (4096x3072)
export const CERT_WIDTH = 1600;
export const CERT_HEIGHT = 1200;

// Measured coordinates on the 4096x3072 official certificate PNG (normalized 0..1)
const CERT_LAYOUT = {
  qrBox: { x: 0.1089, y: 0.5625, w: 0.1104, h: 0.179 },
  photoBox: { x: 0.7837, y: 0.5632, w: 0.1084, h: 0.1797 },
  studentName: { x1: 0.476, x2: 0.74, lineY: 0.5693 },
  schoolName: { x1: 0.33, x2: 0.611, lineY: 0.5999 },
  circleName: { x1: 0.301, x2: 0.491, lineY: 0.6309 },
  eventName: { x1: 0.304, x2: 0.74, lineY: 0.6621 },
  groupLabel: { x1: 0.308, x2: 0.489, lineY: 0.6921 },
  positionLabel: { x1: 0.566, x2: 0.74, lineY: 0.6921 },
  slNo: { x1: 0.305, x2: 0.405, lineY: 0.7946 },
  date: { x1: 0.654, x2: 0.74, lineY: 0.7946 },
} as const;

let cachedTemplateImgPromise: Promise<HTMLImageElement> | null = null;

function loadOfficialTemplateImage(): Promise<HTMLImageElement> {
  if (cachedTemplateImgPromise) return cachedTemplateImgPromise;
  cachedTemplateImgPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      cachedTemplateImgPromise = null;
      reject(new Error('Could not load official certificate template image.'));
    };
    img.src = OFFICIAL_CERT_TEMPLATE_URL;
  });
  return cachedTemplateImgPromise;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function buildDefaultCertOptions(config?: PortalConfig): CertificateDesignOptions {
  const configured = config?.eventDates?.trim() || '';
  const dateText = configured && /\d{2}\/\d{2}\/\d{4}/.test(configured) ? configured : '24/12/2026';
  return {
    ...DEFAULT_CERTIFICATE_OPTIONS,
    circleName: (config?.districtLabel || config?.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').toUpperCase(),
    sisSubtitle: '(DPSC, North 24 Parganas)',
    eventDate: dateText,
    printMode: 'full',
    offsetXMm: 0,
    offsetYMm: 0,
    verifyBaseUrl: OFFICIAL_VERIFY_BASE_URL,
  };
}

export function extractCertificateEntriesFromResults(
  results: EventResultRecord[],
  filters?: {
    eventId?: string;
    groupCode?: 'ALL' | GroupCode;
    gender?: 'ALL' | Gender;
    place?: 'ALL' | CertificatePlace;
    publishedOnly?: boolean;
  }
): CertificateEntry[] {
  const sorted = [...results]
    .filter((r) => {
      if (filters?.publishedOnly && !r.published) return false;
      if (filters?.eventId && filters.eventId !== 'ALL' && r.eventId !== filters.eventId) return false;
      if (filters?.groupCode && filters.groupCode !== 'ALL' && r.groupCode !== filters.groupCode) return false;
      if (filters?.gender && filters.gender !== 'ALL' && r.gender !== filters.gender) return false;
      return true;
    })
    .sort(
      (a, b) =>
        a.groupCode.localeCompare(b.groupCode) ||
        a.gender.localeCompare(b.gender) ||
        a.eventName.localeCompare(b.eventName)
    );

  const slots: Array<{ place: CertificatePlace; key: 'firstPlace' | 'secondPlace' | 'thirdPlace' }> = [
    { place: '1st', key: 'firstPlace' },
    { place: '2nd', key: 'secondPlace' },
    { place: '3rd', key: 'thirdPlace' },
  ];

  const entries: CertificateEntry[] = [];
  sorted.forEach((res) => {
    slots.forEach(({ place, key }) => {
      if (filters?.place && filters.place !== 'ALL' && filters.place !== place) return;
      const podium = res[key];
      if (!podium || !podium.studentName?.trim()) return;
      entries.push({
        studentName: podium.studentName.trim(),
        schoolName: (podium.schoolName || '').trim(),
        panchayatName: (podium.panchayatName || '').trim(),
        groupLabel: `Group ${res.groupCode} (${res.gender})`,
        groupCode: res.groupCode,
        gender: res.gender,
        place,
        eventName: res.eventName.trim(),
        eventId: res.eventId,
        chestNumber: (podium.chestNumber || '').trim(),
        performance: (podium.performance || '').trim(),
      });
    });
  });

  return entries;
}

function computeShortVerificationHash(seed: string): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let val = h >>> 0;
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length);
  }
  return out;
}

export function buildUniqueCertificateNumber(
  entry: CertificateEntry | null,
  blank = false,
  sequenceIndex?: number
): string {
  if (blank || !entry) {
    if (typeof sequenceIndex === 'number' && sequenceIndex >= 0) {
      return `N24P-2026-BLK-${String(sequenceIndex + 1).padStart(3, '0')}`;
    }
    return 'N24P-2026-OFFICIAL';
  }
  if (entry.certificateNumber && entry.certificateNumber.trim()) {
    return entry.certificateNumber.trim().toUpperCase();
  }

  const slotObj = OFFICIAL_32_EVENT_SLOTS.find(
    (s) => s.eventId === entry.eventId && s.gender === entry.gender
  );
  const slotTag = slotObj
    ? `E${String(slotObj.sl).padStart(2, '0')}`
    : `${entry.groupCode}${entry.gender === 'Boys' ? 'B' : 'G'}`;
  const posCode = entry.place.toUpperCase();
  const hashSeed = [
    entry.eventId,
    entry.groupCode,
    entry.gender,
    entry.place,
    entry.studentName.trim().toUpperCase(),
    (entry.schoolName || '').trim().toUpperCase(),
    (entry.chestNumber || '').trim().toUpperCase(),
  ].join('|');
  const code4 = computeShortVerificationHash(hashSeed);
  return `N24P-2026-${slotTag}-${posCode}-${code4}`;
}

export function buildCertificateVerifyUrl(certNo: string, baseUrl?: string): string {
  const cleanBase = (baseUrl || OFFICIAL_VERIFY_BASE_URL).replace(/\/+$/, '');
  return `${cleanBase}?code=${encodeURIComponent(certNo)}`;
}

function buildCompactSerial(entry: CertificateEntry | null, certNo: string): string {
  if (entry?.slNo?.trim()) return entry.slNo.trim();
  const slotObj = entry
    ? OFFICIAL_32_EVENT_SLOTS.find((s) => s.eventId === entry.eventId && s.gender === entry.gender)
    : undefined;
  if (entry && slotObj) {
    const posDigit = entry.place === '1st' ? '1' : entry.place === '2nd' ? '2' : '3';
    return `2026/E${String(slotObj.sl).padStart(2, '0')}-${posDigit}`;
  }
  return certNo.replace(/^N24P-/, '');
}

function cleanSchoolForBlank(raw?: string): string {
  return (raw || '')
    .trim()
    .replace(/\s+(primary|pry\.?)\s+school\s*$/i, '')
    .replace(/\s+school\s*$/i, '')
    .trim();
}

function cleanCircleForBlank(raw?: string): string {
  return (raw || '').trim().replace(/\s+circle\s*$/i, '').trim();
}

async function ensureCertificateFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('700 32px "Playfair Display"'),
        document.fonts.load('600 26px "Cormorant Garamond"'),
        document.fonts.load('700 24px "Plus Jakarta Sans"'),
        document.fonts.ready,
      ]),
      new Promise((resolve) => window.setTimeout(resolve, 1200)),
    ]);
  } catch {
    // Graceful fallback to system serif/sans fonts
  }
}

function drawFittedFieldText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x1Norm: number,
  x2Norm: number,
  lineYNorm: number,
  opts?: {
    color?: string;
    maxPx?: number;
    minPx?: number;
    bold?: boolean;
    italic?: boolean;
    fontFamily?: string;
    align?: 'center' | 'left';
  }
) {
  const clean = text.trim();
  if (!clean) return;

  const x1 = x1Norm * CERT_WIDTH + 6;
  const x2 = x2Norm * CERT_WIDTH - 6;
  const availW = Math.max(40, x2 - x1);
  const baselineY = lineYNorm * CERT_HEIGHT - 8;

  const maxPx = opts?.maxPx ?? 28;
  const minPx = opts?.minPx ?? 14;
  const weight = opts?.bold === false ? '600' : '700';
  const style = opts?.italic ? 'italic ' : '';
  const family = opts?.fontFamily ?? '"Plus Jakarta Sans", "DM Sans", Georgia, serif';

  let size = maxPx;
  ctx.save();
  ctx.font = `${style}${weight} ${size}px ${family}`;
  while (ctx.measureText(clean).width > availW && size > minPx) {
    size -= 1;
    ctx.font = `${style}${weight} ${size}px ${family}`;
  }

  ctx.fillStyle = opts?.color ?? '#142159';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = opts?.align ?? 'center';
  const drawX = (opts?.align ?? 'center') === 'left' ? x1 : (x1 + x2) / 2;
  ctx.fillText(clean, drawX, baselineY, availW);
  ctx.restore();
}

async function drawLeftQrInsideFrame(
  ctx: CanvasRenderingContext2D,
  certNo: string,
  verifyUrl: string
) {
  const boxX = CERT_LAYOUT.qrBox.x * CERT_WIDTH;
  const boxY = CERT_LAYOUT.qrBox.y * CERT_HEIGHT;
  const boxW = CERT_LAYOUT.qrBox.w * CERT_WIDTH;
  const boxH = CERT_LAYOUT.qrBox.h * CERT_HEIGHT;

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, verifyUrl, {
    width: 300,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#14182e',
      light: '#ffffff',
    },
  });

  const qrSide = Math.min(boxW - 18, boxH - 48);
  const qrX = boxX + (boxW - qrSide) / 2;
  const qrY = boxY + 10;

  ctx.save();
  // Clean white base inside frame so scanner contrast is always crisp
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(boxX + 3, boxY + 3, boxW - 6, boxH - 6);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSide, qrSide);

  // Verification caption & certificate code right below QR inside the ornate left box
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#7c2d12';
  ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SCAN TO VERIFY', boxX + boxW / 2, qrY + qrSide + 6);

  ctx.fillStyle = '#142159';
  let codeSize = 9.5;
  ctx.font = `700 ${codeSize}px "JetBrains Mono", ui-monospace, monospace`;
  while (ctx.measureText(certNo).width > boxW - 12 && codeSize > 6.5) {
    codeSize -= 0.5;
    ctx.font = `700 ${codeSize}px "JetBrains Mono", ui-monospace, monospace`;
  }
  ctx.fillText(certNo, boxX + boxW / 2, qrY + qrSide + 21, boxW - 10);
  ctx.restore();
}

async function drawRightPhotoInsideFrame(
  ctx: CanvasRenderingContext2D,
  photoDataUrl: string | undefined,
  studentName: string,
  preprintedMode: boolean
) {
  const boxX = CERT_LAYOUT.photoBox.x * CERT_WIDTH;
  const boxY = CERT_LAYOUT.photoBox.y * CERT_HEIGHT;
  const boxW = CERT_LAYOUT.photoBox.w * CERT_WIDTH;
  const boxH = CERT_LAYOUT.photoBox.h * CERT_HEIGHT;
  const inset = 5;
  const ix = boxX + inset;
  const iy = boxY + inset;
  const iw = boxW - inset * 2;
  const ih = boxH - inset * 2;

  const img = await loadImageElement((photoDataUrl || '').trim());

  ctx.save();
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    // Cover-crop cleanly inside the ornate right frame
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = iw / ih;
    let drawW = iw;
    let drawH = ih;
    let drawX = ix;
    let drawY = iy;

    if (imgRatio > boxRatio) {
      drawH = ih;
      drawW = ih * imgRatio;
      drawX = ix - (drawW - iw) / 2;
    } else {
      drawW = iw;
      drawH = iw / imgRatio;
      // Favor upper portion slightly so student heads are never cropped
      drawY = iy - (drawH - ih) * 0.25;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else if (!preprintedMode) {
    // Subtle neutral portrait placeholder ONLY in full-certificate digital preview/print
    ctx.fillStyle = '#faf6ee';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.strokeStyle = '#d6c3a5';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(ix + 6, iy + 6, iw - 12, ih - 12);
    ctx.setLineDash([]);

    const cx = ix + iw / 2;
    ctx.fillStyle = '#9a846a';
    ctx.beginPath();
    ctx.arc(cx, iy + ih * 0.36, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, iy + ih * 0.78, 38, Math.PI, 0);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = '#7c654b';
    ctx.fillText(studentName ? 'PHOTO' : 'STUDENT PHOTO', cx, iy + ih - 10);
  }
  ctx.restore();
}

export async function drawCertificateOnCanvas(
  canvas: HTMLCanvasElement,
  entry: CertificateEntry | null,
  options: CertificateDesignOptions
): Promise<void> {
  await ensureCertificateFontsLoaded();

  canvas.width = CERT_WIDTH;
  canvas.height = CERT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPreprinted = options.printMode === 'preprinted';
  const blank = Boolean(options.blankMode || !entry);

  // Clear to crisp white
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CERT_WIDTH, CERT_HEIGHT);

  // Draw official ornate template background ONLY in Full Certificate mode
  if (!isPreprinted) {
    try {
      const bgImg = await loadOfficialTemplateImage();
      ctx.drawImage(bgImg, 0, 0, CERT_WIDTH, CERT_HEIGHT);
    } catch {
      ctx.fillStyle = '#fff9ec';
      ctx.fillRect(0, 0, CERT_WIDTH, CERT_HEIGHT);
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 8;
      ctx.strokeRect(24, 24, CERT_WIDTH - 48, CERT_HEIGHT - 48);
    }
  }

  // If pure blank template is requested in full mode, stop after drawing the background
  if (blank && !entry) {
    return;
  }

  const certNo = buildUniqueCertificateNumber(entry, false);
  const verifyUrl = buildCertificateVerifyUrl(certNo, options.verifyBaseUrl);
  const slNoDisplay = buildCompactSerial(entry, certNo);
  const issueDateDisplay = (entry?.issueDate || options.eventDate || '24/12/2026').trim();

  // 1. Left ornate frame: Verifiable QR Code + Certificate Code
  await drawLeftQrInsideFrame(ctx, certNo, verifyUrl);

  // 2. Right ornate frame: Student Portrait Photo
  await drawRightPhotoInsideFrame(ctx, entry?.photoDataUrl, entry?.studentName || '', isPreprinted);

  // 3. Fill exact blank lines inside the official certificate artwork
  drawFittedFieldText(
    ctx,
    entry?.studentName || '',
    CERT_LAYOUT.studentName.x1,
    CERT_LAYOUT.studentName.x2,
    CERT_LAYOUT.studentName.lineY,
    {
      color: '#101d5c',
      maxPx: 30,
      minPx: 16,
      bold: true,
      fontFamily: '"Playfair Display", "Cormorant Garamond", Georgia, serif',
    }
  );

  drawFittedFieldText(
    ctx,
    cleanSchoolForBlank(entry?.schoolName),
    CERT_LAYOUT.schoolName.x1,
    CERT_LAYOUT.schoolName.x2,
    CERT_LAYOUT.schoolName.lineY,
    { color: '#1a275e', maxPx: 23, minPx: 13, bold: true }
  );

  drawFittedFieldText(
    ctx,
    cleanCircleForBlank(entry?.circleName || entry?.panchayatName),
    CERT_LAYOUT.circleName.x1,
    CERT_LAYOUT.circleName.x2,
    CERT_LAYOUT.circleName.lineY,
    { color: '#1a275e', maxPx: 22, minPx: 13, bold: true }
  );

  drawFittedFieldText(
    ctx,
    entry?.eventName || '',
    CERT_LAYOUT.eventName.x1,
    CERT_LAYOUT.eventName.x2,
    CERT_LAYOUT.eventName.lineY,
    { color: '#101d5c', maxPx: 25, minPx: 14, bold: true }
  );

  drawFittedFieldText(
    ctx,
    entry?.groupLabel || (entry ? `Group ${entry.groupCode} (${entry.gender})` : ''),
    CERT_LAYOUT.groupLabel.x1,
    CERT_LAYOUT.groupLabel.x2,
    CERT_LAYOUT.groupLabel.lineY,
    { color: '#1a275e', maxPx: 22, minPx: 13, bold: true }
  );

  drawFittedFieldText(
    ctx,
    entry ? `${entry.place} Place` : '',
    CERT_LAYOUT.positionLabel.x1,
    CERT_LAYOUT.positionLabel.x2,
    CERT_LAYOUT.positionLabel.lineY,
    { color: '#991b1b', maxPx: 25, minPx: 15, bold: true }
  );

  drawFittedFieldText(
    ctx,
    slNoDisplay,
    CERT_LAYOUT.slNo.x1,
    CERT_LAYOUT.slNo.x2,
    CERT_LAYOUT.slNo.lineY,
    {
      color: '#142159',
      maxPx: 19,
      minPx: 11,
      bold: true,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    }
  );

  drawFittedFieldText(
    ctx,
    issueDateDisplay,
    CERT_LAYOUT.date.x1,
    CERT_LAYOUT.date.x2,
    CERT_LAYOUT.date.lineY,
    {
      color: '#142159',
      maxPx: 19,
      minPx: 12,
      bold: true,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    }
  );
}

export async function generateWinnerCertificatesPdf(
  entries: CertificateEntry[],
  options: CertificateDesignOptions,
  filename = 'DPSC-North-24-Parganas-2026-Winner-Certificates.pdf'
): Promise<void> {
  await ensureCertificateFontsLoaded();
  const canvas = document.createElement('canvas');
  // A4 Landscape (297 x 210 mm); place exact 4:3 certificate (280 x 210 mm) centered so zero distortion occurs
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const certW = 280;
  const certH = 210;
  const offsetX = (pageW - certW) / 2 + (Number(options.offsetXMm) || 0);
  const offsetY = (pageH - certH) / 2 + (Number(options.offsetYMm) || 0);

  const targets: Array<CertificateEntry | null> =
    options.blankMode || entries.length === 0 ? [null] : entries;

  for (let i = 0; i < targets.length; i++) {
    if (i > 0) doc.addPage('a4', 'landscape');
    await drawCertificateOnCanvas(canvas, targets[i], options);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(dataUrl, 'JPEG', offsetX, offsetY, certW, certH);
  }

  doc.save(filename);
}

export async function generateSingleCertificatePdf(
  entry: CertificateEntry,
  options: CertificateDesignOptions
): Promise<void> {
  const safeName = entry.studentName.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 32) || 'Winner';
  const safeEvent = entry.eventName.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 24) || 'Event';
  const modeTag = options.printMode === 'preprinted' ? 'Preprinted' : 'Full';
  return generateWinnerCertificatesPdf(
    [entry],
    { ...options, blankMode: false },
    `Certificate-${modeTag}-${entry.place}-Group-${entry.groupCode}-${safeEvent}-${safeName}.pdf`
  );
}
