import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { ASSET_IMAGES, formatDobSlash } from '../data/defaults';
import type { DistrictOfficialRecord, PortalConfig, StudentEntry } from '../types/sports';

// Exact ISO/IEC 7810 ID-1 (CR80) Identity Card dimensions in mm: 8.56 × 5.4 cm
export const ID_CARD_WIDTH_MM = 85.6;
export const ID_CARD_HEIGHT_MM = 54.0;
export const A4_WIDTH_MM = 210.0;
export const A4_HEIGHT_MM = 297.0;

export type IdCardSheetLayout = '8_per_page' | '10_per_page';

export interface IdCardPdfOptions {
  layout: IdCardSheetLayout;
  showCropMarks: boolean;
}

interface SheetGridSpec {
  cols: number;
  rows: number;
  marginX: number;
  marginY: number;
  gapX: number;
  gapY: number;
}

export function getIdCardGridSpec(layout: IdCardSheetLayout): SheetGridSpec {
  // Exact horizontal geometry: 14.4 + 85.6 + 10.0 + 85.6 + 14.4 = 210.0 mm
  if (layout === '10_per_page') {
    // Vertical: 5.5 + (5 * 54.0) + (4 * 4.0) + 5.5 = 297.0 mm
    return { cols: 2, rows: 5, marginX: 14.4, marginY: 5.5, gapX: 10.0, gapY: 4.0 };
  }
  // 8_per_page (2x4): 19.5 + (4 * 54.0) + (3 * 14.0) + 19.5 = 297.0 mm
  return { cols: 2, rows: 4, marginX: 14.4, marginY: 19.5, gapX: 10.0, gapY: 14.0 };
}

function cleanText(val: string | undefined | null, fallback = '—'): string {
  const s = (val || '').replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  return s || fallback;
}

function truncateText(val: string, maxLen: number): string {
  if (val.length <= maxLen) return val;
  return `${val.slice(0, maxLen - 1).trim()}…`;
}

let cachedCrestDataUrl: string | null = null;

async function loadImageToDataUrl(src: string): Promise<string | null> {
  try {
    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const size = 180;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const scale = Math.max(size / img.width, size / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  } catch {
    return null;
  }
}

async function getCrestDataUrl(): Promise<string | null> {
  if (cachedCrestDataUrl) return cachedCrestDataUrl;
  cachedCrestDataUrl = await loadImageToDataUrl(ASSET_IMAGES.crest);
  return cachedCrestDataUrl;
}

async function makeQrDataUrl(payload: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(payload, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1F140E', light: '#FFFFFF' },
    });
  } catch {
    return null;
  }
}

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const len = 2.6;
  const off = 0.8;
  doc.setDrawColor(140, 140, 140);
  doc.setLineWidth(0.18);
  // Top-left
  doc.line(x - off - len, y, x - off, y);
  doc.line(x, y - off - len, x, y - off);
  // Top-right
  doc.line(x + w + off, y, x + w + off + len, y);
  doc.line(x + w, y - off - len, x + w, y - off);
  // Bottom-left
  doc.line(x - off - len, y + h, x - off, y + h);
  doc.line(x, y + h + off, x, y + h + off + len);
  // Bottom-right
  doc.line(x + w + off, y + h, x + w + off + len, y + h);
  doc.line(x + w, y + h + off, x + w, y + h + off + len);
}

export interface OfficialThemePalette {
  headerRgb: [number, number, number];
  accentRgb: [number, number, number];
  ribbonBgRgb: [number, number, number];
  ribbonTextRgb: [number, number, number];
  categoryLabel: string;
  cssHeaderClass: string;
  cssRibbonClass: string;
}

export function getOfficialPostPalette(post: string): OfficialThemePalette {
  const p = (post || '').toLowerCase();
  if (p.includes('chairman') || p.includes('secretary') || p.includes('d.i') || p.includes('district inspector')) {
    return {
      headerRgb: [17, 36, 68], // Deep Royal Navy
      accentRgb: [217, 155, 19], // Imperial Gold
      ribbonBgRgb: [254, 243, 199],
      ribbonTextRgb: [120, 53, 15],
      categoryLabel: 'DPSC DIGNITARY PASS',
      cssHeaderClass: 'bg-[#112444]',
      cssRibbonClass: 'bg-amber-100 text-amber-950 border-amber-300',
    };
  }
  if (p.includes('co-ordinator') || p.includes('coordinator') || p.includes('convenor')) {
    return {
      headerRgb: [10, 77, 56], // Deep Forest Emerald
      accentRgb: [234, 179, 8], // Warm Gold
      ribbonBgRgb: [209, 250, 229],
      ribbonTextRgb: [6, 78, 59],
      categoryLabel: 'CO-ORDINATOR PASS',
      cssHeaderClass: 'bg-[#0A4D38]',
      cssRibbonClass: 'bg-emerald-100 text-emerald-950 border-emerald-300',
    };
  }
  if (p.includes('s.i') || p.includes('a.i') || p.includes('inspector') || p.includes('dpsc staff')) {
    return {
      headerRgb: [110, 38, 14], // Ochre Deep
      accentRgb: [234, 88, 12], // Saffron
      ribbonBgRgb: [255, 237, 213],
      ribbonTextRgb: [124, 45, 18],
      categoryLabel: 'DPSC OFFICIAL PASS',
      cssHeaderClass: 'bg-[#6E260E]',
      cssRibbonClass: 'bg-orange-100 text-orange-950 border-orange-300',
    };
  }
  return {
    headerRgb: [30, 41, 59], // Deep Slate Navy
    accentRgb: [234, 88, 12], // Saffron
    ribbonBgRgb: [241, 245, 249],
    ribbonTextRgb: [30, 41, 59],
    categoryLabel: 'TECHNICAL OFFICIAL PASS',
    cssHeaderClass: 'bg-[#1E293B]',
    cssRibbonClass: 'bg-slate-100 text-slate-900 border-slate-300',
  };
}

function drawStudentCard(
  doc: jsPDF,
  x: number,
  y: number,
  student: StudentEntry,
  config: PortalConfig,
  crestDataUrl: string | null,
  qrDataUrl: string | null
) {
  const w = ID_CARD_WIDTH_MM;
  const h = ID_CARD_HEIGHT_MM;

  // Card Base Surface
  doc.setFillColor(255, 253, 249);
  doc.setDrawColor(184, 66, 8);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

  // Top Header Band (Ochre Deep)
  doc.setFillColor(102, 34, 10);
  doc.roundedRect(x, y, w, 13.4, 2.2, 2.2, 'F');
  doc.rect(x, y + 10.4, w, 3.0, 'F');

  // Saffron & Gold Accent Stripe
  doc.setFillColor(234, 88, 12);
  doc.rect(x, y + 13.4, w, 1.3, 'F');
  doc.setFillColor(250, 204, 21);
  doc.rect(x, y + 14.7, w, 0.55, 'F');

  // Crest Emblem
  if (crestDataUrl) {
    try {
      doc.setFillColor(254, 243, 199);
      doc.circle(x + 7.2, y + 6.8, 5.2, 'F');
      doc.addImage(crestDataUrl, 'PNG', x + 2.3, y + 1.9, 9.8, 9.8);
    } catch {
      // ignore crest render issue
    }
  }

  // Header Titles
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('NORTH 24 PARGANAS DPSC', x + 13.8, y + 5.2);

  doc.setTextColor(253, 224, 71);
  doc.setFontSize(6.6);
  doc.text('42ND ANNUAL DISTRICT SPORTS 2026', x + 13.8, y + 8.7);

  doc.setTextColor(255, 237, 213);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);
  doc.text('OFFICIAL ATHLETE IDENTITY CARD', x + 13.8, y + 11.7);

  // Top-right Chest Number Badge
  const chestDisplay = cleanText(student.chestNumber, 'TBA');
  doc.setFillColor(253, 224, 71);
  doc.roundedRect(x + w - 19.2, y + 2.1, 17.0, 9.4, 1.4, 1.4, 'F');
  doc.setTextColor(102, 34, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.7);
  doc.text('CHEST NO.', x + w - 10.7, y + 4.8, { align: 'center' });
  doc.setFontSize(9.5);
  doc.text(truncateText(chestDisplay, 8), x + w - 10.7, y + 9.8, { align: 'center' });

  const hasPhoto = Boolean(student.photoDataUrl && student.photoDataUrl.startsWith('data:image/'));

  // Category Ribbon Strip (Group + Gender + Sub-Div Position)
  const posTag = student.subDivisionPosition ? ` · ${student.subDivisionPosition.toUpperCase()} SUB-DIV` : '';
  const catText = `GROUP ${student.groupCode}  |  ${student.gender.toUpperCase()}${posTag}`;
  doc.setFillColor(255, 243, 224);
  doc.setDrawColor(234, 88, 12);
  doc.setLineWidth(0.2);
  doc.roundedRect(x + 2.4, y + 16.5, w - 21.8, 4.6, 1.0, 1.0, 'FD');
  doc.setTextColor(154, 52, 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.text(catText, x + 4.0, y + 19.6);

  if (hasPhoto && student.photoDataUrl) {
    const photoX = x + 2.4;
    const photoY = y + 22.0;
    const photoW = 14.2;
    const photoH = 18.4;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(214, 198, 182);
    doc.setLineWidth(0.25);
    doc.roundedRect(photoX, photoY, photoW, photoH, 1.0, 1.0, 'FD');
    try {
      const fmt = student.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(student.photoDataUrl, fmt, photoX + 0.5, photoY + 0.5, photoW - 1.0, photoH - 1.0);
    } catch {
      // ignore malformed photo data
    }
  }

  // Athlete Name
  const leftX = hasPhoto ? x + 18.0 : x + 2.6;
  const labelW = hasPhoto ? 12.2 : 14.8;
  const maxNameChars = hasPhoto ? 23 : 30;
  const maxValChars = hasPhoto ? 26 : 34;

  doc.setTextColor(31, 20, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(hasPhoto ? 8.4 : 9.2);
  doc.text(truncateText(cleanText(student.fullName).toUpperCase(), maxNameChars), leftX, y + 25.0);

  // Detail Rows (Left / Center Column)
  let rowY = y + 28.6;
  const lineStep = 3.65;

  const drawRow = (label: string, value: string, maxChars = maxValChars) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(hasPhoto ? 5.2 : 5.5);
    doc.setTextColor(120, 90, 72);
    doc.text(label, leftX, rowY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(hasPhoto ? 5.6 : 6.0);
    doc.setTextColor(31, 20, 14);
    doc.text(truncateText(cleanText(value), maxChars), leftX + labelW, rowY);
    rowY += lineStep;
  };

  drawRow('SCHOOL:', student.schoolName, maxValChars);
  drawRow(
    'SUB-DIV:',
    `${cleanText(student.panchayatName)}${student.circleName ? ` (${cleanText(student.circleName)})` : ''}`,
    maxValChars
  );
  drawRow('DOB / CLS:', `${formatDobSlash(student.dob)}  ·  ${cleanText(student.className)}`, maxValChars);
  drawRow('PEN ID:', `${cleanText(student.penId)}  ·  Ref: ${cleanText(student.refCode)}`, maxValChars);

  // Events Box
  const eventNames = student.eventIds
    .map((id) => config.events.find((e) => e.id === id)?.name || id)
    .join(', ');
  doc.setFillColor(248, 245, 240);
  doc.setDrawColor(226, 214, 200);
  doc.setLineWidth(0.18);
  doc.roundedRect(x + 2.4, y + 41.9, w - 21.8, 5.2, 0.9, 0.9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.2);
  doc.setTextColor(154, 52, 18);
  doc.text('EVENTS:', x + 3.6, y + 45.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.7);
  doc.setTextColor(31, 20, 14);
  doc.text(truncateText(cleanText(eventNames, 'Assigned Event'), 38), x + 14.5, y + 45.2);

  // Right Side: QR Code Box + Photo/Verify Frame
  const qrX = x + w - 18.0;
  const qrY = y + 16.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(214, 198, 182);
  doc.setLineWidth(0.25);
  doc.roundedRect(qrX, qrY, 15.8, 22.0, 1.2, 1.2, 'FD');

  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', qrX + 1.1, qrY + 1.1, 13.6, 13.6);
    } catch {
      // ignore QR draw error
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.setTextColor(102, 34, 10);
  doc.text('SCAN VERIFY', qrX + 7.9, qrY + 17.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.setTextColor(100, 100, 100);
  doc.text('N24P DPSC 2026', qrX + 7.9, qrY + 20.3, { align: 'center' });

  // Signature line under QR
  doc.setDrawColor(140, 110, 90);
  doc.setLineWidth(0.15);
  doc.line(qrX, y + 44.8, qrX + 15.8, y + 44.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.3);
  doc.setTextColor(95, 75, 65);
  doc.text('Secretary / DPSC', qrX + 7.9, y + 47.0, { align: 'center' });

  // Bottom Footer Bar
  doc.setFillColor(102, 34, 10);
  doc.roundedRect(x, y + h - 5.2, w, 5.2, 2.0, 2.0, 'F');
  doc.rect(x, y + h - 5.2, w, 2.2, 'F');

  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.0);
  doc.text(
    truncateText(`${cleanText(config.venue, 'North 24 Parganas')} · ${cleanText(config.eventDates, '2026')}`, 62),
    x + w / 2,
    y + h - 1.9,
    { align: 'center' }
  );
}

function drawOfficialCard(
  doc: jsPDF,
  x: number,
  y: number,
  official: DistrictOfficialRecord,
  config: PortalConfig,
  crestDataUrl: string | null,
  qrDataUrl: string | null
) {
  const w = ID_CARD_WIDTH_MM;
  const h = ID_CARD_HEIGHT_MM;
  const palette = getOfficialPostPalette(official.post);

  // Card Base Surface
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...palette.headerRgb);
  doc.setLineWidth(0.4);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

  // Top Header Band
  doc.setFillColor(...palette.headerRgb);
  doc.roundedRect(x, y, w, 13.6, 2.2, 2.2, 'F');
  doc.rect(x, y + 10.6, w, 3.0, 'F');

  // Metallic Gold / Saffron Accent Stripe
  doc.setFillColor(...palette.accentRgb);
  doc.rect(x, y + 13.6, w, 1.4, 'F');

  // Crest Emblem
  if (crestDataUrl) {
    try {
      doc.setFillColor(254, 243, 199);
      doc.circle(x + 7.2, y + 6.9, 5.1, 'F');
      doc.addImage(crestDataUrl, 'PNG', x + 2.4, y + 2.1, 9.6, 9.6);
    } catch {
      // ignore
    }
  }

  // Header Titles
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('NORTH 24 PARGANAS DPSC', x + 13.8, y + 5.2);

  doc.setTextColor(253, 224, 71);
  doc.setFontSize(6.5);
  doc.text('42ND ANNUAL DISTRICT SPORTS 2026', x + 13.8, y + 8.7);

  doc.setTextColor(235, 240, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.2);
  doc.text(palette.categoryLabel, x + 13.8, y + 11.9);

  // Official ID Code Tag in Top-Right
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x + w - 21.5, y + 3.0, 19.2, 7.2, 1.1, 1.1, 'F');
  doc.setTextColor(...palette.headerRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.3);
  doc.text('OFFICIAL ID', x + w - 11.9, y + 5.4, { align: 'center' });
  doc.setFontSize(6.2);
  doc.text(truncateText(cleanText(official.officialCode, 'N24P-OFF'), 12), x + w - 11.9, y + 8.8, { align: 'center' });

  // Left Portrait Photo Box (16.5 × 20.5 mm)
  const photoX = x + 2.6;
  const photoY = y + 17.0;
  const photoW = 16.5;
  const photoH = 20.8;

  doc.setFillColor(246, 244, 240);
  doc.setDrawColor(...palette.accentRgb);
  doc.setLineWidth(0.35);
  doc.roundedRect(photoX, photoY, photoW, photoH, 1.3, 1.3, 'FD');

  if (official.photoDataUrl) {
    try {
      const fmt = official.photoDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(official.photoDataUrl, fmt, photoX + 0.4, photoY + 0.4, photoW - 0.8, photoH - 0.8);
    } catch {
      // fallback monogram below
    }
  } else {
    const initials = cleanText(official.fullName, 'OF')
      .split(' ')
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...palette.headerRgb);
    doc.text(initials, photoX + photoW / 2, photoY + 11.6, { align: 'center' });
    doc.setFontSize(4.5);
    doc.setTextColor(120, 110, 100);
    doc.text('OFFICIAL', photoX + photoW / 2, photoY + 16.2, { align: 'center' });
  }

  // Center Column: Post Ribbon, Name, Unit, Sub-Division, Mobile
  const infoX = x + 21.0;
  const infoW = w - 21.0 - 17.8;

  // Post Designation Ribbon
  doc.setFillColor(...palette.ribbonBgRgb);
  doc.setDrawColor(...palette.accentRgb);
  doc.setLineWidth(0.2);
  doc.roundedRect(infoX, y + 17.0, infoW, 5.2, 1.0, 1.0, 'FD');
  doc.setTextColor(...palette.ribbonTextRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text(truncateText(cleanText(official.post).toUpperCase(), 28), infoX + 2.0, y + 20.5);

  // Official Name
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.text(truncateText(cleanText(official.fullName), 24), infoX, y + 26.8);

  // Details
  let rowY = y + 31.0;
  const drawDetail = (label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.2);
    doc.setTextColor(100, 116, 139);
    doc.text(label, infoX, rowY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(30, 41, 59);
    doc.text(truncateText(cleanText(val), 25), infoX + 11.2, rowY);
    rowY += 3.8;
  };

  drawDetail('UNIT:', official.subDivision || 'District HQ (DPSC)');
  drawDetail('OFFICE:', official.departmentOrUnit || 'North 24 Parganas DPSC');
  drawDetail('MOBILE:', official.phone || '—');

  // Right Side: QR Pass
  const qrX = x + w - 16.4;
  const qrY = y + 17.0;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(qrX, qrY, 14.2, 19.6, 1.2, 1.2, 'FD');
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', qrX + 0.9, qrY + 0.9, 12.4, 12.4);
    } catch {
      // ignore
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.4);
  doc.setTextColor(...palette.headerRgb);
  doc.text('DUTY VERIFY', qrX + 7.1, qrY + 16.0, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.2);
  doc.setTextColor(100, 116, 139);
  doc.text('ALL ACCESS', qrX + 7.1, qrY + 18.4, { align: 'center' });

  // Issuing Authority Signature Line
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.15);
  doc.line(x + 2.6, y + 44.5, x + 28.0, y + 44.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Holder Signature', x + 15.3, y + 46.8, { align: 'center' });

  doc.line(x + w - 28.0, y + 44.5, x + w - 2.6, y + 44.5);
  doc.text('Chairman / Secretary, DPSC', x + w - 15.3, y + 46.8, { align: 'center' });

  // Bottom Footer Bar
  doc.setFillColor(...palette.headerRgb);
  doc.roundedRect(x, y + h - 5.2, w, 5.2, 2.0, 2.0, 'F');
  doc.rect(x, y + h - 5.2, w, 2.2, 'F');

  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.0);
  doc.text(
    truncateText(`NORTH 24 PARGANAS DPSC SPORTS COMMITTEE · ${cleanText(config.eventDates, '2026')}`, 66),
    x + w / 2,
    y + h - 1.9,
    { align: 'center' }
  );
}

export async function generateStudentIdCardsPdf(
  students: StudentEntry[],
  config: PortalConfig,
  options: IdCardPdfOptions
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const grid = getIdCardGridSpec(options.layout);
  const perPage = grid.cols * grid.rows;
  const crestDataUrl = await getCrestDataUrl();

  for (let i = 0; i < students.length; i++) {
    if (i > 0 && i % perPage === 0) {
      doc.addPage('a4', 'portrait');
    }
    const slotIdx = i % perPage;
    const col = slotIdx % grid.cols;
    const row = Math.floor(slotIdx / grid.cols);
    const x = grid.marginX + col * (ID_CARD_WIDTH_MM + grid.gapX);
    const y = grid.marginY + row * (ID_CARD_HEIGHT_MM + grid.gapY);

    const s = students[i];
    const qrPayload = `N24P-2026|ATHLETE|CHEST:${s.chestNumber || 'TBA'}|NAME:${s.fullName}|SUB:${s.panchayatName}|GRP:${s.groupCode}-${s.gender}|REF:${s.refCode}`;
    const qrDataUrl = await makeQrDataUrl(qrPayload);

    if (options.showCropMarks) {
      drawCropMarks(doc, x, y, ID_CARD_WIDTH_MM, ID_CARD_HEIGHT_MM);
    }
    drawStudentCard(doc, x, y, s, config, crestDataUrl, qrDataUrl);
  }

  const filename = `North-24-Parganas-42nd-Sports-2026-Student-ID-Cards-${students.length}pcs-8.56x5.4cm.pdf`;
  doc.save(filename);
  return filename;
}

export async function generateOfficialIdCardsPdf(
  officials: DistrictOfficialRecord[],
  config: PortalConfig,
  options: IdCardPdfOptions
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const grid = getIdCardGridSpec(options.layout);
  const perPage = grid.cols * grid.rows;
  const crestDataUrl = await getCrestDataUrl();

  for (let i = 0; i < officials.length; i++) {
    if (i > 0 && i % perPage === 0) {
      doc.addPage('a4', 'portrait');
    }
    const slotIdx = i % perPage;
    const col = slotIdx % grid.cols;
    const row = Math.floor(slotIdx / grid.cols);
    const x = grid.marginX + col * (ID_CARD_WIDTH_MM + grid.gapX);
    const y = grid.marginY + row * (ID_CARD_HEIGHT_MM + grid.gapY);

    const o = officials[i];
    const qrPayload = `N24P-2026|OFFICIAL|ID:${o.officialCode}|NAME:${o.fullName}|POST:${o.post}|UNIT:${o.subDivision}`;
    const qrDataUrl = await makeQrDataUrl(qrPayload);

    if (options.showCropMarks) {
      drawCropMarks(doc, x, y, ID_CARD_WIDTH_MM, ID_CARD_HEIGHT_MM);
    }
    drawOfficialCard(doc, x, y, o, config, crestDataUrl, qrDataUrl);
  }

  const filename = `North-24-Parganas-42nd-Sports-2026-Official-ID-Cards-${officials.length}pcs-8.56x5.4cm.pdf`;
  doc.save(filename);
  return filename;
}
