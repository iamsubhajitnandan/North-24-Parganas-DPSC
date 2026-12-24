import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { OFFICIAL_VERIFY_BASE_URL, type CertificatePrintMode } from './certificateGenerator';
import {
  DEFAULT_TEACHER_CERT_LAYOUT,
  loadTeacherCertLayoutLocal,
  normalizeTeacherCertLayout,
  type TeacherCertificateLayout,
} from './teacherCertificateLayout';

export const OFFICIAL_TEACHER_CERT_TEMPLATE_URL =
  '/assets/aistudio/CERTIFICATE_OF_APPRECIATION_20261223_001450_0000_fc90e770.png';

// Exact 4:3 dimensions matching 6400x4800 official Certificate of Appreciation PNG
export const TEACHER_CERT_WIDTH = 1600;
export const TEACHER_CERT_HEIGHT = 1200;

export const DEFAULT_TEACHER_CERT_DATE = '24/12/2026';

export const ASSIGNED_WORK_PRESETS = [
  'Track Judge',
  'Field Judge',
  'Call Room Officer',
  'Registration Desk',
  'Document Verification Desk',
  'Stage Management',
  'Announcer & Commentary',
  'Refreshment & Hospitality',
  'Medical & First Aid',
  'Discipline & Ground Volunteer',
  'Prize & Certificate Desk',
  'Volunteer Coordinator',
];

export interface TeacherCertificateEntry {
  certCode: string;
  teacherName: string;
  assignedWork: string;
  schoolOrUnit?: string;
  circleOrSubDivision?: string;
  issueDate?: string;
}

export interface TeacherCertificateOptions {
  printMode?: CertificatePrintMode; // 'full' | 'preprinted'
  offsetXMm?: number;
  offsetYMm?: number;
  blankMode?: boolean;
  verifyBaseUrl?: string;
  layout?: TeacherCertificateLayout; // optional saved drag-and-drop preprinted field layout
}

let cachedTeacherTemplatePromise: Promise<HTMLImageElement> | null = null;

function loadTeacherTemplateImage(): Promise<HTMLImageElement> {
  if (cachedTeacherTemplatePromise) return cachedTeacherTemplatePromise;
  cachedTeacherTemplatePromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      cachedTeacherTemplatePromise = null;
      reject(new Error('Could not load official Teacher Certificate of Appreciation template image.'));
    };
    img.src = OFFICIAL_TEACHER_CERT_TEMPLATE_URL;
  });
  return cachedTeacherTemplatePromise;
}

async function ensureTeacherCertFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('700 44px "Playfair Display"'),
      document.fonts.load('700 24px "Inter"'),
      document.fonts.load('700 18px "JetBrains Mono"'),
    ]);
  } catch {
    // Fallback fonts work smoothly if font loading is skipped
  }
}

function hashShortCode(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

/**
 * Generates a unique, system-assigned Certificate ID for a Volunteer Teacher
 * strictly matching ^[A-Z0-9\-]+$ (6..48 chars).
 */
export function buildTeacherCertCode(
  teacherName: string,
  assignedWork: string,
  existingSerialHint?: string
): string {
  if (existingSerialHint) {
    const cleaned = existingSerialHint.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 48);
    if (cleaned.length >= 6) return cleaned;
  }
  const seed = `${teacherName.trim().toUpperCase()}|${assignedWork.trim().toUpperCase()}|2026`;
  const digest = hashShortCode(seed);
  return `N24P-VOL-2026-${digest}`;
}

export function buildTeacherCertVerifyUrl(
  certCode: string,
  baseUrl = OFFICIAL_VERIFY_BASE_URL
): string {
  const cleanBase = (baseUrl || OFFICIAL_VERIFY_BASE_URL).replace(/\/+$/, '');
  return `${cleanBase}?code=${encodeURIComponent(certCode)}&type=teacher`;
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x1Norm: number,
  x2Norm: number,
  lineYNorm: number,
  opts: {
    color: string;
    maxPx: number;
    minPx: number;
    fontFamily: string;
    bold?: boolean;
    italic?: boolean;
    baselineOffsetPx?: number;
    align?: 'center' | 'left';
  }
): void {
  const clean = text.trim();
  if (!clean) return;
  const x1 = x1Norm * TEACHER_CERT_WIDTH;
  const x2 = x2Norm * TEACHER_CERT_WIDTH;
  const maxW = Math.max(24, x2 - x1 - 6);
  const y = lineYNorm * TEACHER_CERT_HEIGHT - (opts.baselineOffsetPx ?? 6);
  const weight = opts.bold ? '700' : '600';
  const style = opts.italic ? 'italic ' : '';

  let size = opts.maxPx;
  ctx.font = `${style}${weight} ${size}px ${opts.fontFamily}`;
  while (size > opts.minPx && ctx.measureText(clean).width > maxW) {
    size -= 1;
    ctx.font = `${style}${weight} ${size}px ${opts.fontFamily}`;
  }

  ctx.save();
  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'alphabetic';
  if (opts.align === 'left') {
    ctx.textAlign = 'left';
    ctx.fillText(clean, x1 + 4, y, maxW);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(clean, (x1 + x2) / 2, y, maxW);
  }
  ctx.restore();
}

export async function drawTeacherCertificateOnCanvas(
  canvas: HTMLCanvasElement,
  entry: TeacherCertificateEntry | null,
  options: TeacherCertificateOptions = {}
): Promise<void> {
  await ensureTeacherCertFontsLoaded();
  canvas.width = TEACHER_CERT_WIDTH;
  canvas.height = TEACHER_CERT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPreprinted = options.printMode === 'preprinted';

  if (isPreprinted) {
    // Pure white canvas for printing directly on pre-printed Certificate of Appreciation stock
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, TEACHER_CERT_WIDTH, TEACHER_CERT_HEIGHT);
  } else {
    const templateImg = await loadTeacherTemplateImage();
    ctx.drawImage(templateImg, 0, 0, TEACHER_CERT_WIDTH, TEACHER_CERT_HEIGHT);
  }

  if (options.blankMode || !entry) return;

  const layout = options.layout
    ? normalizeTeacherCertLayout(options.layout)
    : loadTeacherCertLayoutLocal() ?? DEFAULT_TEACHER_CERT_LAYOUT;

  const certCode = entry.certCode || buildTeacherCertCode(entry.teacherName, entry.assignedWork);
  const issueDate = (entry.issueDate || DEFAULT_TEACHER_CERT_DATE).trim();

  // 1) Teacher / Volunteer Name on ornate line
  drawFittedText(
    ctx,
    entry.teacherName,
    layout.teacherName.x1,
    layout.teacherName.x2,
    layout.teacherName.lineY,
    {
      color: '#5C1B0C',
      maxPx: layout.teacherName.fontSize,
      minPx: 14,
      bold: true,
      italic: true,
      fontFamily: '"Playfair Display", Georgia, serif',
      baselineOffsetPx: 10,
      align: 'center',
    }
  );

  // 2) Assigned Work / Duty line
  drawFittedText(
    ctx,
    entry.assignedWork,
    layout.assignedWork.x1,
    layout.assignedWork.x2,
    layout.assignedWork.lineY,
    {
      color: '#1A2B5E',
      maxPx: layout.assignedWork.fontSize,
      minPx: 11,
      bold: true,
      fontFamily: '"Inter", system-ui, sans-serif',
      baselineOffsetPx: 6,
      align: 'center',
    }
  );

  // 3) Date line (bottom-left)
  drawFittedText(
    ctx,
    issueDate,
    layout.issueDate.x1,
    layout.issueDate.x2,
    layout.issueDate.lineY,
    {
      color: '#142159',
      maxPx: layout.issueDate.fontSize,
      minPx: 9,
      bold: true,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      baselineOffsetPx: 5,
      align: 'center',
    }
  );

  // 4) Certificate ID line (bottom-left)
  drawFittedText(
    ctx,
    certCode,
    layout.certCode.x1,
    layout.certCode.x2,
    layout.certCode.lineY,
    {
      color: '#142159',
      maxPx: layout.certCode.fontSize,
      minPx: 8,
      bold: true,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      baselineOffsetPx: 5,
      align: 'center',
    }
  );

  // 5) System-generated scannable QR Code
  const qrX = layout.qrBox.x * TEACHER_CERT_WIDTH;
  const qrY = layout.qrBox.y * TEACHER_CERT_HEIGHT;
  const qrW = layout.qrBox.w * TEACHER_CERT_WIDTH;
  const qrH = layout.qrBox.h * TEACHER_CERT_HEIGHT;
  const qrSide = Math.max(36, Math.min(qrW, qrH));
  const drawX = qrX + (qrW - qrSide) / 2;
  const drawY = qrY + (qrH - qrSide) / 2;

  const verifyUrl = buildTeacherCertVerifyUrl(certCode, options.verifyBaseUrl);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, verifyUrl, {
    width: Math.round(qrSide * 2),
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#142159',
      light: '#FFFFFF',
    },
  });

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(drawX - 4, drawY - 4, qrSide + 8, qrSide + 8);
  if (!isPreprinted) {
    ctx.strokeStyle = 'rgba(138, 92, 24, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(drawX - 4, drawY - 4, qrSide + 8, qrSide + 8);
  }
  ctx.drawImage(qrCanvas, drawX, drawY, qrSide, qrSide);

  ctx.fillStyle = '#5C1B0C';
  ctx.font = '700 10px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('SCAN TO VERIFY', drawX + qrSide / 2, drawY + qrSide + 6);
  ctx.restore();
}

export async function generateBatchTeacherCertificatesPdf(
  entries: TeacherCertificateEntry[],
  options: TeacherCertificateOptions = {},
  filename = 'DPSC-North-24-Parganas-Volunteer-Teacher-Certificates.pdf'
): Promise<void> {
  await ensureTeacherCertFontsLoaded();
  const canvas = document.createElement('canvas');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const certW = 280;
  const certH = 210;
  const offsetX = (pageW - certW) / 2 + (Number(options.offsetXMm) || 0);
  const offsetY = (pageH - certH) / 2 + (Number(options.offsetYMm) || 0);

  const targets: Array<TeacherCertificateEntry | null> =
    options.blankMode || entries.length === 0 ? [null] : entries;

  for (let i = 0; i < targets.length; i++) {
    if (i > 0) doc.addPage('a4', 'landscape');
    await drawTeacherCertificateOnCanvas(canvas, targets[i], options);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(dataUrl, 'JPEG', offsetX, offsetY, certW, certH);
  }

  doc.save(filename);
}

export async function generateSingleTeacherCertificatePdf(
  entry: TeacherCertificateEntry,
  options: TeacherCertificateOptions = {}
): Promise<void> {
  const safeName = entry.teacherName.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 32) || 'Teacher';
  const modeTag = options.printMode === 'preprinted' ? 'Preprinted' : 'Full';
  return generateBatchTeacherCertificatesPdf(
    [entry],
    { ...options, blankMode: false },
    `Teacher-Appreciation-${modeTag}-${safeName}-${entry.certCode}.pdf`
  );
}
