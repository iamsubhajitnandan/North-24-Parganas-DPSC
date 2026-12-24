import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { formatDobSlash, OFFICIAL_32_EVENT_SLOTS, OFFICIAL_DPSC_LOGO_URL, statusLabel } from '../data/defaults';
import type {
  EventResultRecord,
  FieldEntryRecord,
  GroupCode,
  PanchayatId,
  PortalConfig,
  SchoolRegistration,
  StudentEntry,
  TrackingProjection,
} from '../types/sports';

// Authentic Saffron (গেরুয়া) & Ochre official PDF palette
const OCHRE_DEEP: [number, number, number] = [184, 66, 8]; // #B84208 Gerua Saffron
const SAFFRON: [number, number, number] = [234, 88, 12]; // #EA580C Vibrant Saffron
const INK_DARK: [number, number, number] = [41, 21, 7]; // #291507
const OCHRE_TINT: [number, number, number] = [255, 247, 237]; // #FFF7ED
const WARM_GRAY: [number, number, number] = [255, 237, 213]; // #FFEDD5

// Official North 24 Parganas District Primary School Council (DPSC) Logo (served publicly from /public)
export const OFFICIAL_MEET_LOGO_PATH = OFFICIAL_DPSC_LOGO_URL;

export type PdfFontStyle =
  | 'modern-athletic'
  | 'classic-editorial'
  | 'condensed-sport'
  | 'technical-mono'
  | 'elegant-calligraphic';

export type SheetMode = 'judge' | 'call';

export interface PdfFontTheme {
  id: PdfFontStyle;
  label: string;
  tagline: string;
  previewFontFamily: string;
  canvasTitleFamily: string;
  canvasBodyFamily: string;
  fontLoadSpecs: string[];
  pdfTableFont: 'helvetica' | 'times' | 'courier';
  primaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  tintRgb: [number, number, number];
  borderRgb: [number, number, number];
  primaryHex: string;
  accentHex: string;
  secondaryHex: string;
  tintHex: string;
}

export const PDF_FONT_STYLE_OPTIONS: PdfFontTheme[] = [
  {
    id: 'modern-athletic',
    label: 'Modern Athletic Sans',
    tagline: 'Clean Montserrat geometric display + crisp Helvetica table',
    previewFontFamily: '"Montserrat", "Plus Jakarta Sans", sans-serif',
    canvasTitleFamily: '"Montserrat", "Plus Jakarta Sans", Arial, sans-serif',
    canvasBodyFamily: '"Montserrat", "Plus Jakarta Sans", Arial, sans-serif',
    fontLoadSpecs: ['800 44px "Montserrat"', '600 22px "Montserrat"'],
    pdfTableFont: 'helvetica',
    primaryRgb: [11, 31, 106], // Deep Logo Navy #0B1F6A
    accentRgb: [234, 88, 12], // Vibrant Saffron #EA580C
    secondaryRgb: [13, 122, 59], // Sport Emerald #0D7A3B
    tintRgb: [244, 247, 255],
    borderRgb: [199, 210, 234],
    primaryHex: '#0B1F6A',
    accentHex: '#EA580C',
    secondaryHex: '#0D7A3B',
    tintHex: '#F4F7FF',
  },
  {
    id: 'classic-editorial',
    label: 'Classic Championship Serif',
    tagline: 'Regal Cinzel & Playfair Display + Times formal table',
    previewFontFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    canvasTitleFamily: '"Cinzel", "Playfair Display", Georgia, serif',
    canvasBodyFamily: '"Playfair Display", Georgia, serif',
    fontLoadSpecs: ['700 42px "Cinzel"', '600 22px "Playfair Display"'],
    pdfTableFont: 'times',
    primaryRgb: [15, 35, 95], // Royal Championship Navy
    accentRgb: [180, 83, 9], // Warm Championship Gold #B45309
    secondaryRgb: [212, 155, 26], // Logo Gold #D49B1A
    tintRgb: [254, 250, 240],
    borderRgb: [224, 206, 174],
    primaryHex: '#0F235F',
    accentHex: '#B45309',
    secondaryHex: '#D49B1A',
    tintHex: '#FEFAF0',
  },
  {
    id: 'condensed-sport',
    label: 'Bold Stadium Condensed',
    tagline: 'High-impact Oswald athletic headlines + bold Helvetica grid',
    previewFontFamily: '"Oswald", "Montserrat", sans-serif',
    canvasTitleFamily: '"Oswald", "Montserrat", Arial, sans-serif',
    canvasBodyFamily: '"Montserrat", Arial, sans-serif',
    fontLoadSpecs: ['700 48px "Oswald"', '600 22px "Montserrat"'],
    pdfTableFont: 'helvetica',
    primaryRgb: [194, 65, 12], // Energetic Track Saffron #C2410C
    accentRgb: [11, 31, 106], // Deep Logo Navy #0B1F6A
    secondaryRgb: [13, 122, 59], // Sport Green #0D7A3B
    tintRgb: [255, 247, 237],
    borderRgb: [242, 208, 178],
    primaryHex: '#C2410C',
    accentHex: '#0B1F6A',
    secondaryHex: '#0D7A3B',
    tintHex: '#FFF7ED',
  },
  {
    id: 'technical-mono',
    label: 'Precision Timing Mono',
    tagline: 'Stopwatch JetBrains Mono header + tabular Courier timing sheet',
    previewFontFamily: '"JetBrains Mono", monospace',
    canvasTitleFamily: '"JetBrains Mono", monospace',
    canvasBodyFamily: '"JetBrains Mono", "Montserrat", monospace',
    fontLoadSpecs: ['700 38px "JetBrains Mono"', '600 20px "JetBrains Mono"'],
    pdfTableFont: 'courier',
    primaryRgb: [15, 23, 42], // Track Slate Navy #0F172A
    accentRgb: [13, 122, 59], // Official Timing Green #0D7A3B
    secondaryRgb: [234, 88, 12], // Saffron #EA580C
    tintRgb: [240, 250, 245],
    borderRgb: [196, 218, 206],
    primaryHex: '#0F172A',
    accentHex: '#0D7A3B',
    secondaryHex: '#EA580C',
    tintHex: '#F0FAF5',
  },
  {
    id: 'elegant-calligraphic',
    label: 'Heritage Ceremonial Serif',
    tagline: 'Refined Cormorant Garamond header + classic Times serif table',
    previewFontFamily: '"Cormorant Garamond", "Cinzel", Georgia, serif',
    canvasTitleFamily: '"Cormorant Garamond", "Cinzel", Georgia, serif',
    canvasBodyFamily: '"Montserrat", Georgia, serif',
    fontLoadSpecs: ['700 48px "Cormorant Garamond"', '600 22px "Montserrat"'],
    pdfTableFont: 'times',
    primaryRgb: [140, 45, 4], // Heritage Gerua Ochre #8C2D04
    accentRgb: [180, 118, 16], // Ceremonial Gold #B47610
    secondaryRgb: [11, 31, 106], // Logo Navy #0B1F6A
    tintRgb: [255, 248, 238],
    borderRgb: [230, 205, 178],
    primaryHex: '#8C2D04',
    accentHex: '#B47610',
    secondaryHex: '#0B1F6A',
    tintHex: '#FFF8EE',
  },
];

export function getPdfFontTheme(style?: PdfFontStyle): PdfFontTheme {
  return PDF_FONT_STYLE_OPTIONS.find((t) => t.id === style) ?? PDF_FONT_STYLE_OPTIONS[0];
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null;

function loadOfficialLogoImage(): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedLogoPromise) {
    cachedLogoPromise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = OFFICIAL_MEET_LOGO_PATH;
    });
  }
  return cachedLogoPromise;
}

let cachedLogoDataUrlPromise: Promise<string | null> | null = null;

function loadOfficialLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedLogoDataUrlPromise) {
    cachedLogoDataUrlPromise = loadOfficialLogoImage().then((img) => {
      if (!img) return null;
      try {
        const size = 320;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.clearRect(0, 0, size, size);
        // Fit proportionally centered inside transparent square
        const ratio = Math.min(size / (img.naturalWidth || size), size / (img.naturalHeight || size));
        const dw = (img.naturalWidth || size) * ratio;
        const dh = (img.naturalHeight || size) * ratio;
        ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    });
  }
  return cachedLogoDataUrlPromise;
}

async function ensureSheetFontsLoaded(theme: PdfFontTheme): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all(
      theme.fontLoadSpecs.map((spec) => document.fonts.load(spec).catch(() => undefined))
    );
  } catch {
    // Graceful fallback if fonts API fails
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function renderStylishHeaderBannerDataUrl(params: {
  config: PortalConfig;
  theme: PdfFontTheme;
  badgeText: string;
  mainTitle: string;
  metaItems: Array<{ label: string; value: string }>;
  qrPayload: string;
  qrCodeLabel: string;
}): Promise<string> {
  const { config, theme, badgeText, mainTitle, metaItems, qrPayload, qrCodeLabel } = params;
  await ensureSheetFontsLoaded(theme);
  const logoImg = await loadOfficialLogoImage();

  // High-DPI canvas matching 281mm x 39mm (aspect ~7.205)
  const W = 2248;
  const H = 312;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Base crisp card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Outer card with subtle border
  ctx.save();
  drawRoundedRectPath(ctx, 2, 2, W - 4, H - 4, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.clip();

  // Top multi-segment athletic tricolor ribbon (echoes official logo palette)
  const ribbonH = 12;
  ctx.fillStyle = theme.primaryHex;
  ctx.fillRect(0, 0, W * 0.56, ribbonH);
  ctx.fillStyle = theme.accentHex;
  ctx.fillRect(W * 0.56, 0, W * 0.24, ribbonH);
  ctx.fillStyle = '#D49B1A';
  ctx.fillRect(W * 0.80, 0, W * 0.10, ribbonH);
  ctx.fillStyle = theme.secondaryHex;
  ctx.fillRect(W * 0.90, 0, W * 0.10, ribbonH);

  // Subtle geometric diagonal watermark accent behind center area
  ctx.save();
  ctx.fillStyle = theme.tintHex;
  ctx.beginPath();
  ctx.moveTo(390, ribbonH);
  ctx.lineTo(1920, ribbonH);
  ctx.lineTo(1885, H);
  ctx.lineTo(355, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Left Official Logo Container (clean white backdrop so logo pops naturally)
  const logoBoxX = 16;
  const logoBoxY = 22;
  const logoBoxW = 352;
  const logoBoxH = H - 34;

  ctx.save();
  drawRoundedRectPath(ctx, logoBoxX, logoBoxY, logoBoxW, logoBoxH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const padX = 14;
    const padY = 10;
    const maxW = logoBoxW - padX * 2;
    const maxH = logoBoxH - padY * 2;
    const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
    const drawW = logoImg.naturalWidth * ratio;
    const drawH = logoImg.naturalHeight * ratio;
    const dx = logoBoxX + (logoBoxW - drawW) / 2;
    const dy = logoBoxY + (logoBoxH - drawH) / 2;
    ctx.drawImage(logoImg, dx, dy, drawW, drawH);
  } else {
    // Clean geometric fallback emblem if image fails
    ctx.fillStyle = theme.primaryHex;
    ctx.font = `800 32px ${theme.canvasTitleFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DPSC NORTH 24 PGS', logoBoxX + logoBoxW / 2, logoBoxY + logoBoxH / 2 - 18);
    ctx.fillStyle = theme.accentHex;
    ctx.font = `700 22px ${theme.canvasBodyFamily}`;
    ctx.fillText('42ND ANNUAL SPORTS', logoBoxX + logoBoxW / 2, logoBoxY + logoBoxH / 2 + 22);
  }
  ctx.restore();

  // Sleek slanted dual-tone sport divider after logo
  ctx.save();
  ctx.fillStyle = theme.primaryHex;
  ctx.beginPath();
  ctx.moveTo(388, 28);
  ctx.lineTo(398, 28);
  ctx.lineTo(384, H - 18);
  ctx.lineTo(374, H - 18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = theme.accentHex;
  ctx.beginPath();
  ctx.moveTo(404, 28);
  ctx.lineTo(410, 28);
  ctx.lineTo(396, H - 18);
  ctx.lineTo(390, H - 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center Typography & Structured Metadata Zone
  const centerX = 432;
  const centerMaxW = 1456;

  // Row 1: Category Tag + Circle / District Eyebrow
  const cleanBadge = cleanAscii(badgeText).toUpperCase();
  ctx.font = `700 20px ${theme.canvasBodyFamily}`;
  const badgeTextW = ctx.measureText(cleanBadge).width;
  const badgePadX = 18;
  const badgeW = Math.min(badgeTextW + badgePadX * 2, 560);
  const badgeH = 38;
  const badgeY = 30;

  ctx.save();
  drawRoundedRectPath(ctx, centerX, badgeY, badgeW, badgeH, 8);
  ctx.fillStyle = theme.accentHex;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanBadge, centerX + badgePadX, badgeY + badgeH / 2 + 1, badgeW - badgePadX * 2);
  ctx.restore();

  // Circle & District Header next to tag
  ctx.save();
  ctx.fillStyle = '#475569';
  ctx.font = `700 22px ${theme.canvasBodyFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const orgLine = cleanAscii(
    `${config.circleName.toUpperCase()}  |  ${config.districtLabel}  |  42ND ANNUAL SPORTS 2026`
  );
  ctx.fillText(orgLine, centerX + badgeW + 20, badgeY + badgeH / 2 + 1, centerMaxW - badgeW - 24);
  ctx.restore();

  // Row 2: Hero Event Title (auto-scaled to fit cleanly in selected font style)
  const cleanMainTitle = cleanAscii(mainTitle);
  let titleSize = theme.id === 'condensed-sport' ? 54 : theme.id === 'elegant-calligraphic' ? 54 : theme.id === 'technical-mono' ? 40 : 48;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  while (titleSize > 26) {
    ctx.font = `800 ${titleSize}px ${theme.canvasTitleFamily}`;
    if (ctx.measureText(cleanMainTitle).width <= centerMaxW) break;
    titleSize -= 2;
  }
  ctx.fillStyle = theme.primaryHex;
  ctx.fillText(cleanMainTitle, centerX, 140, centerMaxW);

  // Crisp accent underline bar below title
  ctx.fillStyle = theme.accentHex;
  ctx.fillRect(centerX, 154, 150, 5);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(centerX + 158, 156, centerMaxW - 158, 2);

  // Row 3: Venue & Dates Subline
  ctx.fillStyle = '#334155';
  ctx.font = `600 22px ${theme.canvasBodyFamily}`;
  const venueLine = cleanAscii(`Venue: ${config.venue}   |   Meet Dates: ${config.eventDates}`);
  ctx.fillText(venueLine, centerX, 192, centerMaxW);

  // Row 4: Structured Metadata Grid Bar (Schedule, Ground Area, Entrants, Scoring/Mode)
  const metaBarY = 212;
  const metaBarH = 78;
  ctx.save();
  drawRoundedRectPath(ctx, centerX, metaBarY, centerMaxW, metaBarH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#DCE3EF';
  ctx.stroke();

  const cols = metaItems.slice(0, 4);
  if (cols.length > 0) {
    const colW = centerMaxW / cols.length;
    cols.forEach((item, idx) => {
      const cx = centerX + idx * colW;
      if (idx > 0) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, metaBarY + 12);
        ctx.lineTo(cx, metaBarY + metaBarH - 12);
        ctx.stroke();
      }
      ctx.fillStyle = '#64748B';
      ctx.font = `700 17px ${theme.canvasBodyFamily}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(cleanAscii(item.label).toUpperCase(), cx + 18, metaBarY + 12, colW - 30);

      ctx.fillStyle = idx === cols.length - 1 ? theme.accentHex : theme.primaryHex;
      ctx.font = `700 23px ${theme.canvasBodyFamily}`;
      ctx.fillText(cleanAscii(item.value), cx + 18, metaBarY + 38, colW - 30);
    });
  }
  ctx.restore();

  // Right Scannable QR Verification Card
  const qrCardW = 304;
  const qrCardH = H - 34;
  const qrCardX = W - qrCardW - 18;
  const qrCardY = 22;

  ctx.save();
  drawRoundedRectPath(ctx, qrCardX, qrCardY, qrCardW, qrCardH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = theme.primaryHex;
  ctx.stroke();

  // Mini top bar inside QR card
  ctx.save();
  drawRoundedRectPath(ctx, qrCardX, qrCardY, qrCardW, qrCardH, 12);
  ctx.clip();
  ctx.fillStyle = theme.primaryHex;
  ctx.fillRect(qrCardX, qrCardY, qrCardW, 34);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 17px ${theme.canvasBodyFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHEET VERIFICATION QR', qrCardX + qrCardW / 2, qrCardY + 18);

  // Render crisp QR code directly onto canvas
  try {
    const qrSize = 186;
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, cleanAscii(qrPayload), {
      width: qrSize,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1F6A', light: '#FFFFFF' },
    });
    const qrDrawX = qrCardX + (qrCardW - qrSize) / 2;
    const qrDrawY = qrCardY + 42;
    ctx.drawImage(qrCanvas, qrDrawX, qrDrawY, qrSize, qrSize);
  } catch {
    // Ignore QR fallback error
  }

  // Verification code label below QR
  ctx.fillStyle = theme.accentHex;
  ctx.font = `700 18px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanAscii(qrCodeLabel), qrCardX + qrCardW / 2, qrCardY + qrCardH - 22, qrCardW - 20);
  ctx.restore();

  ctx.restore();
  return canvas.toDataURL('image/png');
}

function drawModernSignatureStrip(
  doc: AutoTableDoc,
  startY: number,
  labels: string[],
  theme: PdfFontTheme,
  bannerDataUrl: string,
  compact = false
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const boxH = compact ? 13.5 : 19;
  let y = startY;

  if (y + boxH > pageHeight - 12) {
    doc.addPage();
    if (bannerDataUrl) {
      doc.addImage(bannerDataUrl, 'PNG', 8, 5, 281, 39);
    }
    y = 54;
  }

  const margin = 8;
  const gap = 5;
  const usableW = pageWidth - margin * 2;
  const boxW = (usableW - gap * (labels.length - 1)) / labels.length;

  labels.forEach((lbl, idx) => {
    const bx = margin + idx * (boxW + gap);
    doc.setFillColor(...theme.tintRgb);
    doc.setDrawColor(...theme.borderRgb);
    doc.setLineWidth(0.3);
    doc.roundedRect(bx, y, boxW, boxH, 1.8, 1.8, 'FD');

    // Signature line
    doc.setDrawColor(...theme.primaryRgb);
    doc.setLineWidth(0.28);
    doc.line(bx + 10, y + (compact ? 8.2 : 11.5), bx + boxW - 10, y + (compact ? 8.2 : 11.5));

    doc.setFont(theme.pdfTableFont, 'bold');
    doc.setFontSize(compact ? 7.1 : 7.6);
    doc.setTextColor(...theme.primaryRgb);
    doc.text(cleanAscii(lbl), bx + boxW / 2, y + (compact ? 11.8 : 15.8), { align: 'center' });

    doc.setFont(theme.pdfTableFont, 'normal');
    doc.setFontSize(compact ? 5.9 : 6.4);
    doc.setTextColor(100, 116, 139);
    doc.text('Signature & Date', bx + boxW / 2, y + (compact ? 3.3 : 4.2), { align: 'center' });
  });
}

function drawStylishFooters(doc: jsPDF, footerLeft: string, theme: PdfFontTheme) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...theme.borderRgb);
    doc.setLineWidth(0.35);
    doc.line(8, pageHeight - 10.5, pageWidth - 8, pageHeight - 10.5);

    // Accent notch on left of footer rule
    doc.setDrawColor(...theme.accentRgb);
    doc.setLineWidth(0.8);
    doc.line(8, pageHeight - 10.5, 36, pageHeight - 10.5);

    doc.setFont(theme.pdfTableFont, 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    doc.text(cleanAscii(`${footerLeft}  |  Font Style: ${theme.label}`), 8, pageHeight - 6);

    doc.setFont(theme.pdfTableFont, 'bold');
    doc.setTextColor(...theme.primaryRgb);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 8, pageHeight - 6, { align: 'right' });
  }
}

type AutoTableDoc = jsPDF & { lastAutoTable?: { finalY: number } };

function cleanAscii(val: unknown): string {
  return String(val ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function drawOfficialHeader(doc: jsPDF, config: PortalConfig, title: string, subtitle?: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...OCHRE_DEEP);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(...SAFFRON);
  doc.rect(0, 24, pageWidth, 1.8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(cleanAscii(`${config.circleName.toUpperCase()} SPORTS MEET 2026`), pageWidth / 2, 9.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(cleanAscii(`${config.districtLabel} | Venue: ${config.venue} | Dates: ${config.eventDates}`), pageWidth / 2, 15.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(cleanAscii(title), pageWidth / 2, 21.2, { align: 'center' });

  let y = 31;
  if (subtitle) {
    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(cleanAscii(subtitle), pageWidth / 2, y, { align: 'center' });
    y += 5;
  }
  return y;
}

function drawSignatureRow(doc: jsPDF, startY: number, labels: string[]) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = startY;
  if (y > pageHeight - 24) {
    doc.addPage();
    y = 30;
  }
  const margin = 16;
  const colW = (pageWidth - margin * 2) / labels.length;
  doc.setDrawColor(140, 120, 100);
  doc.setLineWidth(0.3);
  doc.setTextColor(...INK_DARK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);

  labels.forEach((lbl, idx) => {
    const cx = margin + colW * idx + colW / 2;
    doc.line(cx - colW * 0.36, y, cx + colW * 0.36, y);
    doc.text(cleanAscii(lbl), cx, y + 4.5, { align: 'center' });
  });
}

function drawFooters(doc: jsPDF, footerLeft: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(115, 95, 80);
    doc.text(cleanAscii(footerLeft), 10, pageHeight - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 10, pageHeight - 6, { align: 'right' });
  }
}

// ---------- Vedic Heritage Official Sheet Design Palette & Helpers ----------
const VEDIC_MAROON: [number, number, number] = [108, 19, 19]; // #6C1313 Deep Sindoor / Temple Maroon
const VEDIC_CRIMSON: [number, number, number] = [146, 35, 22]; // #922316 Kumkum Crimson
const VEDIC_SAFFRON: [number, number, number] = [196, 86, 10]; // #C4560A Sacred Gerua / Kesariya
const VEDIC_GOLD: [number, number, number] = [178, 128, 28]; // #B2801C Antique Temple Gold
const VEDIC_GOLD_SOFT: [number, number, number] = [235, 208, 145]; // #EBD091 Burnished Gold Trim
const VEDIC_PARCHMENT: [number, number, number] = [255, 251, 241]; // #FFFBF1 Warm Ivory Parchment
const VEDIC_TINT: [number, number, number] = [253, 241, 218]; // #FDF1DA Sandalwood Cream
const VEDIC_GRID: [number, number, number] = [192, 152, 86]; // #C09856 Antique Gold Rule
const VEDIC_INK: [number, number, number] = [56, 22, 12]; // #38160C Deep Walnut Ink
const VEDIC_MUTED: [number, number, number] = [120, 74, 38]; // #784A26 Sandalwood Brown

function drawVedicDiamond(doc: jsPDF, cx: number, cy: number, r: number, fill: [number, number, number]) {
  doc.setFillColor(...fill);
  doc.lines(
    [
      [r, -r],
      [r, r],
      [-r, r],
      [-r, -r],
    ],
    cx - r,
    cy,
    [1, 1],
    'F',
    true
  );
}

function drawVedicCornerOrnament(
  doc: jsPDF,
  x: number,
  y: number,
  dx: 1 | -1,
  dy: 1 | -1
) {
  // Stepped temple corner bracket
  doc.setDrawColor(...VEDIC_MAROON);
  doc.setLineWidth(0.55);
  doc.line(x, y, x + dx * 10, y);
  doc.line(x, y, x, y + dy * 10);

  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.35);
  doc.line(x + dx * 1.6, y + dy * 1.6, x + dx * 7.8, y + dy * 1.6);
  doc.line(x + dx * 1.6, y + dy * 1.6, x + dx * 1.6, y + dy * 7.8);

  // Corner lotus diamond + gold center bindi
  const lotusX = x + dx * 3.3;
  const lotusY = y + dy * 3.3;
  drawVedicDiamond(doc, lotusX, lotusY, 1.45, VEDIC_SAFFRON);
  drawVedicDiamond(doc, lotusX, lotusY, 0.72, VEDIC_GOLD_SOFT);

  // Flanking micro accent dots along arms
  doc.setFillColor(...VEDIC_MAROON);
  doc.circle(x + dx * 9.5, y + dy * 1.6, 0.42, 'F');
  doc.circle(x + dx * 1.6, y + dy * 9.5, 0.42, 'F');
}

function drawVedicLotusCrest(doc: jsPDF, cx: number, cy: number, scale = 1) {
  // Subtle golden rays behind central lotus
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.28 * scale);
  for (let i = -3; i <= 3; i++) {
    const angle = (-Math.PI / 2) + i * 0.34;
    const r1 = 2.6 * scale;
    const r2 = (i === 0 ? 5.2 : 4.2 - Math.abs(i) * 0.35) * scale;
    doc.line(
      cx + Math.cos(angle) * r1,
      cy + Math.sin(angle) * r1 * 0.75,
      cx + Math.cos(angle) * r2,
      cy + Math.sin(angle) * r2 * 0.75
    );
  }
  // Outer petals (saffron)
  doc.setFillColor(...VEDIC_SAFFRON);
  doc.ellipse(cx - 2.6 * scale, cy + 0.4 * scale, 1.6 * scale, 0.85 * scale, 'F');
  doc.ellipse(cx + 2.6 * scale, cy + 0.4 * scale, 1.6 * scale, 0.85 * scale, 'F');
  // Mid petals (crimson)
  doc.setFillColor(...VEDIC_CRIMSON);
  doc.ellipse(cx - 1.3 * scale, cy - 0.1 * scale, 1.35 * scale, 1.05 * scale, 'F');
  doc.ellipse(cx + 1.3 * scale, cy - 0.1 * scale, 1.35 * scale, 1.05 * scale, 'F');
  // Center crown petal (maroon + gold dot)
  doc.setFillColor(...VEDIC_MAROON);
  doc.ellipse(cx, cy - 0.5 * scale, 1.05 * scale, 1.55 * scale, 'F');
  doc.setFillColor(...VEDIC_GOLD_SOFT);
  doc.circle(cx, cy - 0.15 * scale, 0.48 * scale, 'F');
  // Base saucer line
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.45 * scale);
  doc.line(cx - 4.4 * scale, cy + 1.45 * scale, cx + 4.4 * scale, cy + 1.45 * scale);
}

function drawVedicDividerRule(doc: jsPDF, cx: number, y: number, halfWidth: number) {
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.42);
  doc.line(cx - halfWidth, y, cx - 5.5, y);
  doc.line(cx + 5.5, y, cx + halfWidth, y);

  doc.setDrawColor(...VEDIC_SAFFRON);
  doc.setLineWidth(0.2);
  doc.line(cx - halfWidth + 6, y + 0.85, cx - 8, y + 0.85);
  doc.line(cx + 8, y + 0.85, cx + halfWidth - 6, y + 0.85);

  drawVedicDiamond(doc, cx, y, 1.5, VEDIC_MAROON);
  drawVedicDiamond(doc, cx, y, 0.72, VEDIC_GOLD_SOFT);
  drawVedicDiamond(doc, cx - 3.6, y, 0.65, VEDIC_GOLD);
  drawVedicDiamond(doc, cx + 3.6, y, 0.65, VEDIC_GOLD);
  doc.setFillColor(...VEDIC_MAROON);
  doc.circle(cx - halfWidth, y, 0.55, 'F');
  doc.circle(cx + halfWidth, y, 0.55, 'F');
}

function drawVedicPageFrame(doc: jsPDF) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const mOuter = 4.2;
  const mInner = 6.2;

  // Outer deep maroon border
  doc.setDrawColor(...VEDIC_MAROON);
  doc.setLineWidth(0.85);
  doc.rect(mOuter, mOuter, pw - mOuter * 2, ph - mOuter * 2);

  // Subtle beaded dotted saffron line between outer & inner border
  doc.setDrawColor(...VEDIC_SAFFRON);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1.2, 1.4], 0);
  doc.rect(5.2, 5.2, pw - 10.4, ph - 10.4);
  doc.setLineDashPattern([], 0);

  // Inner antique gold frame
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.45);
  doc.rect(mInner, mInner, pw - mInner * 2, ph - mInner * 2);

  // Symmetrical 4 corner Vedic lotus flourishes
  drawVedicCornerOrnament(doc, mOuter, mOuter, 1, 1);
  drawVedicCornerOrnament(doc, pw - mOuter, mOuter, -1, 1);
  drawVedicCornerOrnament(doc, mOuter, ph - mOuter, 1, -1);
  drawVedicCornerOrnament(doc, pw - mOuter, ph - mOuter, -1, -1);
}

function drawVedicLogoMedallion(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  logoDataUrl?: string | null
) {
  // Subtle white disc framed by double antique gold & maroon Vedic ring
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...VEDIC_MAROON);
  doc.setLineWidth(0.5);
  doc.circle(cx, cy, radius, 'FD');

  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.32);
  doc.circle(cx, cy, radius - 0.85, 'S');

  if (logoDataUrl) {
    const imgSize = (radius - 1.35) * 1.85;
    try {
      doc.addImage(logoDataUrl, 'PNG', cx - imgSize / 2, cy - imgSize / 2, imgSize, imgSize);
      return;
    } catch {
      // Fallback to lotus crest if image encoding fails
    }
  }
  drawVedicLotusCrest(doc, cx, cy, radius / 9.5);
}

function drawVedicSealBadge(doc: jsPDF, cx: number, cy: number, radius: number, compact: boolean) {
  doc.setFillColor(...VEDIC_PARCHMENT);
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.45);
  doc.circle(cx, cy, radius, 'FD');

  doc.setDrawColor(...VEDIC_SAFFRON);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([0.7, 0.7], 0);
  doc.circle(cx, cy, radius - 0.9, 'S');
  doc.setLineDashPattern([], 0);

  doc.setFont('times', 'bold');
  doc.setTextColor(...VEDIC_MAROON);
  doc.setFontSize(compact ? 6.2 : 8.2);
  doc.text('42nd', cx, cy - (compact ? 0.6 : 1.0), { align: 'center' });
  doc.setFont('times', 'bold');
  doc.setTextColor(...VEDIC_SAFFRON);
  doc.setFontSize(compact ? 5.2 : 6.8);
  doc.text('SPORTS', cx, cy + (compact ? 1.5 : 1.9), { align: 'center' });
  doc.setFont('times', 'bold');
  doc.setTextColor(...VEDIC_MAROON);
  doc.setFontSize(compact ? 5.4 : 7.0);
  doc.text('2026', cx, cy + (compact ? 3.5 : 4.6), { align: 'center' });
}

function drawVedicHeader(
  doc: jsPDF,
  config: PortalConfig,
  title: string,
  subtitle?: string,
  options?: { compact?: boolean; logoDataUrl?: string | null }
): number {
  const pw = doc.internal.pageSize.getWidth();
  const cx = pw / 2;
  const compact = Boolean(options?.compact);

  // Soft ivory parchment header band nestled cleanly inside the Vedic frame
  const bandX = 7.4;
  const bandY = 7.4;
  const bandW = pw - 14.8;
  const bandH = compact ? 17.2 : 27.6;
  doc.setFillColor(...VEDIC_PARCHMENT);
  doc.setDrawColor(...VEDIC_GOLD_SOFT);
  doc.setLineWidth(0.35);
  doc.rect(bandX, bandY, bandW, bandH, 'FD');

  // Official DPSC Logo Medallion (Left) & Symmetrical Sports Seal Badge (Right)
  const logoR = compact ? 7.2 : 11.2;
  const logoCx = bandX + (compact ? 10.6 : 15.6);
  const logoCy = bandY + bandH / 2;
  drawVedicLogoMedallion(doc, logoCx, logoCy, logoR, options?.logoDataUrl);
  drawVedicSealBadge(doc, bandX + bandW - (compact ? 10.6 : 15.6), logoCy, logoR - (compact ? 0.6 : 1.0), compact);

  // Top miniature lotus crest flanked by delicate tapering lines
  if (compact) {
    drawVedicLotusCrest(doc, cx, bandY + 3.0, 0.54);
    doc.setDrawColor(...VEDIC_GOLD);
    doc.setLineWidth(0.24);
    doc.line(bandX + 24, bandY + 2.9, cx - 7, bandY + 2.9);
    doc.line(cx + 7, bandY + 2.9, bandX + bandW - 24, bandY + 2.9);

    const councilLabel = cleanAscii(
      (config.districtLabel || config.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').toUpperCase()
    );
    doc.setFont('times', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...VEDIC_SAFFRON);
    doc.text(`||  ${councilLabel}  ||`, cx, bandY + 7.2, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(11.8);
    doc.setTextColor(...VEDIC_MAROON);
    doc.text(cleanAscii(title), cx, bandY + 11.8, { align: 'center' });

    if (subtitle) {
      doc.setFont('times', 'italic');
      doc.setFontSize(7.4);
      doc.setTextColor(...VEDIC_MUTED);
      doc.text(cleanAscii(subtitle), cx, bandY + 15.2, { align: 'center' });
    }

    drawVedicDividerRule(doc, cx, bandY + bandH, 76);
    return bandY + bandH + 2.0;
  }

  // Full ceremonial Vedic header
  drawVedicLotusCrest(doc, cx, bandY + 5.0, 0.85);
  doc.setDrawColor(...VEDIC_GOLD);
  doc.setLineWidth(0.3);
  doc.line(bandX + 32, bandY + 4.8, cx - 11, bandY + 4.8);
  doc.line(cx + 11, bandY + 4.8, bandX + bandW - 32, bandY + 4.8);

  const councilText = cleanAscii(
    (config.districtLabel || config.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').toUpperCase()
  );
  doc.setFont('times', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...VEDIC_SAFFRON);
  doc.text(`||  ${councilText}  ||`, cx, bandY + 11.0, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(15.2);
  doc.setTextColor(...VEDIC_MAROON);
  doc.text(cleanAscii(title), cx, bandY + 17.6, { align: 'center' });

  if (subtitle) {
    doc.setFont('times', 'italic');
    doc.setFontSize(8.7);
    doc.setTextColor(...VEDIC_MUTED);
    doc.text(cleanAscii(subtitle), cx, bandY + 22.3, { align: 'center' });
  }

  const venueLine = cleanAscii(`${config.circleName.toUpperCase()} SPORTS MEET 2026  |  Venue: ${config.venue}  |  Dates: ${config.eventDates}`);
  doc.setFont('times', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...VEDIC_INK);
  doc.text(venueLine, cx, bandY + 25.8, { align: 'center' });

  drawVedicDividerRule(doc, cx, bandY + bandH, 92);
  return bandY + bandH + 4.0;
}

/**
 * Dual Vedic Signature Block containing ONLY:
 * 1) Secretary, DPSC (North 24 Parganas)
 * 2) Chairman, DPSC (North 24 Parganas)
 */
function drawVedicDualDpscSignatures(doc: jsPDF, startY: number, options?: { compact?: boolean }) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const compact = Boolean(options?.compact);
  const blockH = compact ? 16 : 22;

  let y = startY;
  if (y + blockH > ph - 10.5) {
    doc.addPage();
    y = 32;
  }

  const leftCx = pw * 0.25;
  const rightCx = pw * 0.75;
  const lineHalf = compact ? 38 : 44;

  // Central ornamental knot between the two DPSC authorities
  drawVedicDiamond(doc, pw / 2, y + 1.5, compact ? 1.5 : 2.1, VEDIC_GOLD);
  drawVedicDiamond(doc, pw / 2, y + 1.5, compact ? 0.72 : 1.0, VEDIC_MAROON);
  doc.setDrawColor(...VEDIC_GOLD_SOFT);
  doc.setLineWidth(0.28);
  doc.line(pw / 2 - 14, y + 1.5, pw / 2 - 3.5, y + 1.5);
  doc.line(pw / 2 + 3.5, y + 1.5, pw / 2 + 14, y + 1.5);

  const authorities = [
    { cx: leftCx, title: 'Secretary, DPSC', sub: 'North 24 Parganas' },
    { cx: rightCx, title: 'Chairman, DPSC', sub: 'North 24 Parganas' },
  ];

  authorities.forEach(({ cx, title, sub }) => {
    // Signature rule with gold diamond finials
    doc.setDrawColor(...VEDIC_MAROON);
    doc.setLineWidth(0.5);
    doc.line(cx - lineHalf, y + 2, cx + lineHalf, y + 2);
    drawVedicDiamond(doc, cx - lineHalf, y + 2, 0.85, VEDIC_GOLD);
    drawVedicDiamond(doc, cx + lineHalf, y + 2, 0.85, VEDIC_GOLD);

    doc.setFont('times', 'bold');
    doc.setFontSize(compact ? 9.5 : 11);
    doc.setTextColor(...VEDIC_MAROON);
    doc.text(title, cx, y + (compact ? 6.2 : 7.0), { align: 'center' });

    doc.setFont('times', 'italic');
    doc.setFontSize(compact ? 7.5 : 8.5);
    doc.setTextColor(...VEDIC_MUTED);
    doc.text(`${sub}  (Signature & Official Seal)`, cx, y + (compact ? 9.6 : 11.2), { align: 'center' });
  });
}

function drawVedicFooters(doc: jsPDF, footerLeft: string) {
  const totalPages = doc.getNumberOfPages();
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawVedicPageFrame(doc);
    doc.setFont('times', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(...VEDIC_MUTED);
    doc.text(cleanAscii(`||  ${footerLeft}  ||`), 10.5, ph - 7.6);
    doc.setFont('times', 'bold');
    doc.text(`Page ${i} of ${totalPages}`, pw - 10.5, ph - 7.6, { align: 'right' });
  }
}

function saveAndReturnPdf(doc: jsPDF, filename: string, skipDownload = false): { filename: string; base64: string } {
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : '';
  if (!skipDownload) {
    doc.save(filename);
  }
  return { filename, base64 };
}

export type ParticipantSortOrder =
  | 'panchayat_alpha'
  | 'name_alpha'
  | 'chest_asc'
  | 'school_alpha';

export type EventCategoryFilter = 'ALL' | 'Track' | 'Field' | 'Gymnastics & Yoga';

export const PARTICIPANT_SORT_OPTIONS: Array<{
  id: ParticipantSortOrder;
  label: string;
  shortLabel: string;
}> = [
  {
    id: 'panchayat_alpha',
    label: 'Sub-Division (A–Z) · Default',
    shortLabel: 'Sub-Div A-Z',
  },
  {
    id: 'name_alpha',
    label: 'Participant Name (A–Z)',
    shortLabel: 'Name A-Z',
  },
  {
    id: 'chest_asc',
    label: 'Chest / Bib Number (Ascending)',
    shortLabel: 'Chest No.',
  },
  {
    id: 'school_alpha',
    label: 'School Name (A–Z)',
    shortLabel: 'School A-Z',
  },
];

export function getParticipantSortShortLabel(sortOrder: ParticipantSortOrder = 'panchayat_alpha'): string {
  return PARTICIPANT_SORT_OPTIONS.find((o) => o.id === sortOrder)?.shortLabel ?? 'Sub-Div A-Z';
}

export function sortStudentsByOrder(
  a: StudentEntry,
  b: StudentEntry,
  sortOrder: ParticipantSortOrder = 'panchayat_alpha'
): number {
  const cmpStr = (x?: string, y?: string) =>
    (x || '').trim().localeCompare((y || '').trim(), undefined, { numeric: true, sensitivity: 'base' });

  const cmpChest = () => {
    const aHas = Boolean(a.chestNumber?.trim());
    const bHas = Boolean(b.chestNumber?.trim());
    if (aHas && bHas) return cmpStr(a.chestNumber, b.chestNumber);
    if (aHas) return -1;
    if (bHas) return 1;
    return 0;
  };

  if (sortOrder === 'panchayat_alpha') {
    return (
      cmpStr(a.panchayatName, b.panchayatName) ||
      cmpStr(a.fullName, b.fullName) ||
      cmpStr(a.schoolName, b.schoolName) ||
      cmpChest()
    );
  }
  if (sortOrder === 'name_alpha') {
    return (
      cmpStr(a.fullName, b.fullName) ||
      cmpStr(a.panchayatName, b.panchayatName) ||
      cmpChest()
    );
  }
  if (sortOrder === 'school_alpha') {
    return (
      cmpStr(a.schoolName, b.schoolName) ||
      cmpStr(a.fullName, b.fullName) ||
      cmpStr(a.panchayatName, b.panchayatName) ||
      cmpChest()
    );
  }
  // chest_asc
  return (
    cmpChest() ||
    cmpStr(a.panchayatName, b.panchayatName) ||
    cmpStr(a.fullName, b.fullName)
  );
}

function sortStudents(a: StudentEntry, b: StudentEntry): number {
  if (a.groupCode !== b.groupCode) return a.groupCode.localeCompare(b.groupCode);
  return sortStudentsByOrder(a, b, 'panchayat_alpha');
}

function eventNamesForIds(ids: string[], config: PortalConfig): string {
  return ids
    .map((id) => config.events.find((e) => e.id === id)?.name || id)
    .join(', ');
}

// 1. Official 32-Slot Forwarding Format — 1st Position List (Vedic Heritage Design + DPSC Logo)
export async function generateOfficialCircleSheetPdf(
  results: EventResultRecord[],
  students: StudentEntry[],
  config: PortalConfig,
  options: { mode: 'winners' | 'blank'; totalTeachers: number; panchayatFilter?: PanchayatId | 'ALL' }
) {
  const logoDataUrl = await loadOfficialLogoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const gpLabel =
    options.panchayatFilter && options.panchayatFilter !== 'ALL'
      ? config.panchayats.find((p) => p.id === options.panchayatFilter)?.name || 'DPSC, North 24 Parganas'
      : 'ALL SUB-DIVISIONS — DPSC, NORTH 24 PARGANAS';

  const sheetTitle =
    options.mode === 'winners'
      ? 'OFFICIAL 1ST POSITION LIST — DISTRICT LEVEL SPORTS MEET 2026'
      : 'OFFICIAL 32-SLOT FORWARDING FORMAT — SPORTS MEET 2026';

  const startY = drawVedicHeader(
    doc,
    config,
    sheetTitle,
    `${gpLabel.toUpperCase()}  |  ${config.venue}  |  ${config.eventDates}`,
    { compact: true, logoDataUrl }
  );

  const filteredStudents =
    options.panchayatFilter && options.panchayatFilter !== 'ALL'
      ? students.filter((s) => s.panchayatId === options.panchayatFilter)
      : students;

  const findStudent = (name: string, school: string, chest: string) => {
    const cleanChest = chest.trim().toUpperCase();
    if (cleanChest) {
      const byChest = filteredStudents.find((s) => s.chestNumber.toUpperCase() === cleanChest);
      if (byChest) return byChest;
    }
    return filteredStudents.find(
      (s) =>
        s.fullName.trim().toLowerCase() === name.trim().toLowerCase() &&
        s.schoolName.trim().toLowerCase() === school.trim().toLowerCase()
    );
  };

  const findResult = (eventId: string, groupCode: GroupCode, gender: 'Boys' | 'Girls', eventName: string) => {
    const exact = results.find((r) => r.eventId === eventId && r.gender === gender);
    if (exact) return exact;
    return results.find(
      (r) =>
        r.groupCode === groupCode &&
        r.gender === gender &&
        r.eventName.trim().toLowerCase() === eventName.trim().toLowerCase()
    );
  };

  let filledCount = 0;
  const body: unknown[][] = [];

  OFFICIAL_32_EVENT_SLOTS.forEach((slot) => {
    const girlsTint: [number, number, number] | undefined = slot.gender === 'Girls' ? VEDIC_TINT : undefined;
    let chest = '';
    let pName = '';
    let cls = '';
    let father = '';
    let dob = '';
    let pen = '';
    let schoolName = '';
    let circleName = '';
    let subDivName = '';

    if (options.mode === 'winners') {
      const winner = findResult(slot.eventId, slot.groupCode, slot.gender, slot.eventName)?.firstPlace;
      if (winner && winner.studentName.trim()) {
        const stu = findStudent(winner.studentName, winner.schoolName, winner.chestNumber);
        if (!options.panchayatFilter || options.panchayatFilter === 'ALL' || stu) {
          filledCount += 1;
          chest = cleanAscii(winner.chestNumber || stu?.chestNumber || '');
          pName = cleanAscii(winner.studentName);
          cls = cleanAscii(stu?.className || '');
          father = cleanAscii(stu?.fatherName || '');
          dob = cleanAscii(stu ? formatDobSlash(stu.dob) : '');
          pen = cleanAscii(stu?.penId || '');
          schoolName = cleanAscii(winner.schoolName || stu?.schoolName || '');
          circleName = cleanAscii(stu?.circleName || '');
          subDivName = cleanAscii(winner.panchayatName || stu?.panchayatName || '');
        }
      }
    }

    const row: unknown[] = [];
    if (slot.sl === 1) {
      row.push({ content: 'Group "A"\n01/01/2019\nto Onwards', rowSpan: 8, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_PARCHMENT, textColor: VEDIC_MAROON } });
    } else if (slot.sl === 9) {
      row.push({ content: 'Group "B"\n01/01/2017\nto 31/12/2018', rowSpan: 12, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_PARCHMENT, textColor: VEDIC_MAROON } });
    } else if (slot.sl === 21) {
      row.push({ content: 'Group "C"\n01/01/2015\nto 31/12/2016', rowSpan: 12, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_PARCHMENT, textColor: VEDIC_MAROON } });
    }

    if (slot.sl === 1) row.push({ content: 'BOYS', rowSpan: 4, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: [255, 255, 255], textColor: VEDIC_INK } });
    else if (slot.sl === 5) row.push({ content: 'GIRLS', rowSpan: 4, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_CRIMSON } });
    else if (slot.sl === 9) row.push({ content: 'BOYS', rowSpan: 6, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: [255, 255, 255], textColor: VEDIC_INK } });
    else if (slot.sl === 15) row.push({ content: 'GIRLS', rowSpan: 6, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_CRIMSON } });
    else if (slot.sl === 21) row.push({ content: 'BOYS', rowSpan: 6, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: [255, 255, 255], textColor: VEDIC_INK } });
    else if (slot.sl === 27) row.push({ content: 'GIRLS', rowSpan: 6, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_CRIMSON } });

    const bg = girlsTint ? { fillColor: girlsTint } : {};
    row.push(
      { content: String(slot.sl), styles: { halign: 'center', ...bg } },
      { content: slot.eventName, styles: { fontStyle: 'bold', textColor: VEDIC_MAROON, ...bg } },
      { content: chest, styles: { halign: 'center', fontStyle: 'bold', ...bg } },
      { content: pName, styles: { fontStyle: 'bold', ...bg } },
      { content: cls, styles: { halign: 'center', ...bg } },
      { content: father, styles: { ...bg } },
      { content: dob, styles: { halign: 'center', ...bg } },
      { content: pen, styles: { halign: 'center', ...bg } },
      { content: schoolName, styles: { ...bg } },
      { content: circleName, styles: { halign: 'center', ...bg } },
      { content: subDivName, styles: { halign: 'center', ...bg } }
    );
    body.push(row);
  });

  const teacherStr = options.mode === 'winners' && options.totalTeachers > 0 ? String(options.totalTeachers) : '';
  const partStr = options.mode === 'winners' ? String(filledCount) : '';
  const grandTotal = options.mode === 'winners' ? String(filledCount + Math.max(0, options.totalTeachers)) : '';

  body.push([
    { content: 'TOTAL PARTICIPANTS', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_MAROON } },
    { content: partStr, colSpan: 8, styles: { halign: 'left', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_INK } },
  ]);
  body.push([
    { content: 'TOTAL TEACHERS', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_MAROON } },
    { content: teacherStr, colSpan: 8, styles: { halign: 'left', fontStyle: 'bold', fillColor: VEDIC_TINT, textColor: VEDIC_INK } },
  ]);
  body.push([
    { content: 'ALL TOTAL', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: VEDIC_GOLD_SOFT, textColor: VEDIC_MAROON } },
    { content: grandTotal, colSpan: 8, styles: { halign: 'left', fontStyle: 'bold', fillColor: VEDIC_GOLD_SOFT, textColor: VEDIC_MAROON } },
  ]);

  autoTable(doc, {
    startY,
    margin: { left: 9, right: 9, top: 10, bottom: 13 },
    head: [[
      { content: 'Details', colSpan: 2, styles: { halign: 'center' } },
      'S.L.',
      'Events',
      'Chest No.',
      "Participant's Name",
      'Class',
      "Father's Name",
      'Date of Birth',
      'Banglarshiksha ID',
      'School Name',
      'Circle',
      'Sub-Division',
    ]],
    body: body as never,
    theme: 'grid',
    headStyles: {
      font: 'times',
      fillColor: VEDIC_MAROON,
      textColor: [255, 250, 235],
      fontStyle: 'bold',
      fontSize: 6.4,
      halign: 'center',
      valign: 'middle',
      lineColor: VEDIC_GOLD,
      lineWidth: 0.3,
      cellPadding: 1.05,
    },
    bodyStyles: {
      font: 'times',
      fontSize: 6.1,
      textColor: VEDIC_INK,
      lineColor: VEDIC_GRID,
      lineWidth: 0.22,
      minCellHeight: 4.05,
      cellPadding: 0.62,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 18 },
      1: { cellWidth: 10.5 },
      2: { cellWidth: 6.5 },
      3: { cellWidth: 22 },
      4: { cellWidth: 14 },
      5: { cellWidth: 30 },
      6: { cellWidth: 8.5 },
      7: { cellWidth: 27 },
      8: { cellWidth: 17.5 },
      9: { cellWidth: 24 },
      10: { cellWidth: 45 },
      11: { cellWidth: 28 },
      12: { cellWidth: 28 },
    },
  });

  drawVedicDualDpscSignatures(doc, (doc.lastAutoTable?.finalY ?? 172) + 8.5, { compact: true });
  drawVedicFooters(
    doc,
    `DPSC, North 24 Parganas Sports Meet 2026 | ${gpLabel} (${options.mode === 'winners' ? 'Official 1st Position List' : 'Blank 32-Slot Form'})`
  );
  return saveAndReturnPdf(
    doc,
    `DPSC-North-24-Parganas-2026-Official-32Slot-${options.mode === 'winners' ? 'Filled' : 'Blank'}.pdf`
  );
}

function isHighJumpEvent(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('high jump') || hay.includes('high-jump');
}

function isLongJumpEvent(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('long jump') || hay.includes('long-jump');
}

function isYogaEvent(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('yoga') || hay.includes('yogasan');
}

function isGymnasticsEvent(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('gymnastic');
}

export interface RuleBulletItem {
  boldPrefix?: string;
  text: string;
  italic?: boolean;
}

export interface RuleColumnSpec {
  title: string;
  items: RuleBulletItem[];
}

export const WBBPE_YOGA_RULES_COLUMNS: RuleColumnSpec[] = [
  {
    title: 'Asana Groups (5 Asanas Total)',
    items: [
      {
        boldPrefix: 'Grp 1 (2 Asanas): ',
        text: 'Padmasana, Ardhakurmasana, Paschimottanasana, Suptavajrasana, Bhumasana, Ardhamatsyendrasana',
      },
      {
        boldPrefix: 'Grp 2 (1 Asana): ',
        text: 'Bhujangasana, Ustrasana, Chakrasana, Dhanurasana, Garbhasana, Ekapadasirasana',
      },
      {
        boldPrefix: 'Grp 3 (1 Asana): ',
        text: 'Vrikshasana, Utkatasana, Virabhadrasana, Trikonasana, Sarvangasana, Utthanpadasana',
      },
      {
        boldPrefix: 'Choice (1 Asana): ',
        text: 'Any outside the groups.',
      },
    ],
  },
  {
    title: 'Division Rules & Retention Times',
    items: [
      {
        boldPrefix: "'Ka' (A) Div: ",
        text: 'Grp 1 (20s) | Grp 2 (15s) | Grp 3 (10s) | Choice (10s)',
      },
      {
        boldPrefix: "'Kha' (B) & 'Ga' (C) Div: ",
        text: 'Grp 1 by Lottery (30s) | Grp 2 by Lottery (20s) | Grp 3 (10s) | Choice (10s)',
      },
    ],
  },
  {
    title: 'Scoring Criteria (Max 10 per Asana)',
    items: [
      { boldPrefix: 'Ap (Approach) [2]: ', text: 'Grace entering posture.' },
      { boldPrefix: 'Po (Posture) [4]: ', text: 'Perfection & alignment.' },
      { boldPrefix: 'Re (Retention) [2]: ', text: 'Steady hold for required time.' },
      { boldPrefix: 'Rt (Return) [2]: ', text: 'Smooth return to normal.' },
    ],
  },
];

export const WBBPE_GYMNASTICS_RULES_COLUMNS: RuleColumnSpec[] = [
  {
    title: 'D-Score Rules (Max 10.00)',
    items: [
      {
        boldPrefix: 'Element Value: ',
        text: 'Max 7.80 (A=0.20, B=0.40, C=0.60, D=0.80, E=1.00)',
      },
      {
        boldPrefix: 'EGR I: ',
        text: 'Static Element (Boys) / Two different Leap Jumps (Girls) = 0.50',
      },
      {
        boldPrefix: 'EGR II: ',
        text: 'Forward Acrobatic element = 0.50',
      },
      {
        boldPrefix: 'EGR III: ',
        text: 'Backward Acrobatic element = 0.50',
      },
      {
        boldPrefix: 'EGR IV: ',
        text: 'Dismount (Forward or Backward Tuck Salto) = 0.50',
      },
      {
        boldPrefix: 'Bonus: ',
        text: 'Salto ht/landing (Boys) / Flex & Choreo (Girls) = 0.10, 0.20',
      },
    ],
  },
  {
    title: 'E-Score Base Elements (Max 10.00)',
    items: [
      { text: '7 Elements or More = 10.00 base' },
      { text: '6 Elements = 9.00 base' },
      { text: '5 Elements = 8.00 base' },
      { text: '4 Elements = 6.00 base' },
      { text: '3 Elements = 4.00 base' },
      { text: '1 or 2 Elements = 2.00 base' },
    ],
  },
  {
    title: 'E-Score Deductions',
    items: [
      { boldPrefix: 'Small Errors: ', text: '-0.10' },
      { boldPrefix: 'Medium Errors: ', text: '-0.30' },
      { boldPrefix: 'Large Errors: ', text: '-0.50' },
      { boldPrefix: 'Fall: ', text: '-1.00' },
      { boldPrefix: 'Others: ', text: 'As per FIG COP' },
      { text: 'Total E = Base minus sum of deductions', italic: true },
    ],
  },
];

function drawJudgeMetaStrip(
  doc: AutoTableDoc,
  y: number,
  categoryLabel: string,
  categoryValue: string,
  dateValue: string,
  theme: PdfFontTheme
) {
  doc.setFont(theme.pdfTableFont, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);

  const judgePrefix = 'Judge Name: ';
  doc.text(judgePrefix, 8, y);
  const judgePrefixW = doc.getTextWidth(judgePrefix);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.22);
  doc.line(8 + judgePrefixW, y + 0.9, 104, y + 0.9);

  const catPrefix = `${categoryLabel}: `;
  doc.text(catPrefix, 110, y);
  const catPrefixW = doc.getTextWidth(catPrefix);
  doc.setFont(theme.pdfTableFont, 'bold');
  doc.setTextColor(...theme.primaryRgb);
  doc.text(cleanAscii(categoryValue), 110 + catPrefixW + 1, y);
  doc.line(110 + catPrefixW, y + 0.9, 218, y + 0.9);

  doc.setFont(theme.pdfTableFont, 'normal');
  doc.setTextColor(51, 65, 85);
  const datePrefix = 'Date: ';
  doc.text(datePrefix, 224, y);
  const datePrefixW = doc.getTextWidth(datePrefix);
  doc.setFont(theme.pdfTableFont, 'bold');
  doc.text(cleanAscii(dateValue || ''), 224 + datePrefixW + 1, y);
  doc.line(224 + datePrefixW, y + 0.9, 289, y + 0.9);
}

function drawThreeColumnRulesBlock(
  doc: AutoTableDoc,
  startY: number,
  columns: RuleColumnSpec[],
  theme: PdfFontTheme,
  bannerDataUrl: string,
  bulletStyle: 'disc' | 'square' = 'disc'
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 8;
  const colGap = 6;
  const usableW = pageWidth - marginX * 2;
  const colW = (usableW - colGap * (columns.length - 1)) / columns.length;
  const bulletIndent = 3.2;
  const lineH = 2.9;
  const itemGap = 0.65;
  const headingH = 4.8;

  // Pre-measure tallest column with safe right inset so bold prefixes never collide with adjacent columns
  doc.setFont(theme.pdfTableFont, 'normal');
  doc.setFontSize(6.5);
  let maxColH = 0;
  const measuredCols = columns.map((col) => {
    let h = headingH;
    const preparedItems = col.items.map((item) => {
      const fullStr = cleanAscii(`${item.boldPrefix || ''}${item.text}`);
      const lines = doc.splitTextToSize(fullStr, colW - bulletIndent - 2.6) as string[];
      h += lines.length * lineH + itemGap;
      return { item, lines };
    });
    if (h > maxColH) maxColH = h;
    return { title: col.title, preparedItems };
  });

  const blockHeight = maxColH + 3.2;
  let y = startY;
  if (y + blockHeight > pageHeight - 13) {
    doc.addPage();
    if (bannerDataUrl) {
      doc.addImage(bannerDataUrl, 'PNG', 8, 5, 281, 39);
    }
    y = 48;
  }

  // Subtle horizontal divider above rules
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  const contentTop = y + 3.8;

  measuredCols.forEach((col, colIdx) => {
    const cx = marginX + colIdx * (colW + colGap);
    let cy = contentTop;

    // Underlined column heading
    doc.setFont(theme.pdfTableFont, 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    const titleStr = cleanAscii(col.title);
    doc.text(titleStr, cx, cy);
    const titleW = doc.getTextWidth(titleStr);
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.24);
    doc.line(cx, cy + 0.85, cx + titleW, cy + 0.85);
    cy += headingH;

    col.preparedItems.forEach(({ item, lines }) => {
      // Bullet marker (disc for Yoga, square for Gymnastics)
      doc.setFillColor(51, 65, 85);
      if (bulletStyle === 'square') {
        doc.rect(cx + 0.75, cy - 1.4, 0.95, 0.95, 'F');
      } else {
        doc.circle(cx + 1.1, cy - 0.9, 0.48, 'F');
      }

      const boldPrefixTrim = item.boldPrefix ? cleanAscii(item.boldPrefix).trim() : '';
      lines.forEach((line, lIdx) => {
        const lx = cx + bulletIndent;
        if (lIdx === 0 && boldPrefixTrim && line.startsWith(boldPrefixTrim)) {
          doc.setFont(theme.pdfTableFont, 'bold');
          doc.setFontSize(6.5);
          doc.setTextColor(30, 41, 59);
          doc.text(boldPrefixTrim, lx, cy);
          const prefixW = doc.getTextWidth(`${boldPrefixTrim} `);
          const rest = line.slice(boldPrefixTrim.length).trimStart();
          if (rest) {
            doc.setFont(theme.pdfTableFont, item.italic ? 'italic' : 'normal');
            doc.setTextColor(51, 65, 85);
            doc.text(rest, lx + prefixW, cy);
          }
        } else {
          doc.setFont(theme.pdfTableFont, item.italic ? 'italic' : 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(51, 65, 85);
          doc.text(line, lx, cy);
        }
        cy += lineH;
      });
      cy += itemGap;
    });
  });

  return contentTop + maxColH;
}

function findMatchingFieldMark(
  student: Pick<StudentEntry, 'chestNumber' | 'fullName' | 'groupCode' | 'gender'>,
  eventId: string,
  fieldEntries?: FieldEntryRecord[]
): FieldEntryRecord | undefined {
  if (!fieldEntries || fieldEntries.length === 0) return undefined;
  const cleanChest = student.chestNumber.trim().toUpperCase();
  const cleanName = student.fullName.trim().toLowerCase();
  return fieldEntries.find((f) => {
    if (f.eventId !== eventId || f.groupCode !== student.groupCode || f.gender !== student.gender) {
      return false;
    }
    if (cleanChest && f.chestNumber.trim().toUpperCase() === cleanChest) return true;
    return f.studentName.trim().toLowerCase() === cleanName;
  });
}

async function renderEventCallSheetPage(
  doc: AutoTableDoc,
  config: PortalConfig,
  params: {
    headerTitle: string;
    eventId: string;
    eventName: string;
    groupCode: GroupCode;
    gender: 'Boys' | 'Girls';
    scheduleTime: string;
    groundArea: string;
    entrants: StudentEntry[];
    jumpAttempts?: 6 | 7 | 8;
    fieldEntries?: FieldEntryRecord[];
    fontStyle?: PdfFontStyle;
    sheetMode?: SheetMode;
    scopeLabel?: string;
    sheetIndex?: number;
    sortOrder?: ParticipantSortOrder;
    extraBlankRows?: number;
    blankOnly?: boolean;
  }
) {
  const theme = getPdfFontTheme(params.fontStyle);
  const sheetMode: SheetMode = params.sheetMode ?? 'judge';
  const highJump = isHighJumpEvent(params.eventName, params.eventId);
  const longJump = isLongJumpEvent(params.eventName, params.eventId);
  const yoga = isYogaEvent(params.eventName, params.eventId);
  const gymnastics = isGymnasticsEvent(params.eventName, params.eventId);
  const attemptCount: 6 | 7 | 8 = params.jumpAttempts ?? 8;
  const sortOrder: ParticipantSortOrder = params.sortOrder ?? 'panchayat_alpha';
  const sortTag = getParticipantSortShortLabel(sortOrder);
  const blankOnly = Boolean(params.blankOnly);
  const extraBlankRows = Math.max(0, Math.min(12, Math.floor(params.extraBlankRows ?? 0)));

  const modeTag =
    sheetMode === 'call'
      ? 'OFFICIAL CALL ROOM SHEET'
      : highJump
      ? `HIGH JUMP JUDGE SHEET (${attemptCount} JUMPS)`
      : longJump
      ? `LONG JUMP JUDGE SHEET (${attemptCount} JUMPS)`
      : yoga
      ? 'WBBPE YOGA MARKING SHEET (MAX 50)'
      : gymnastics
      ? 'WBBPE GYMNASTICS MARKING SHEET (MAX 20)'
      : 'OFFICIAL JUDGE MARKING SHEET';

  const sheetCodeBase = `${params.groupCode}-${params.gender[0]}-${params.eventId.slice(0, 8).toUpperCase()}`;
  const qrCodeLabel = `N24P-${sheetMode === 'call' ? 'CALL' : 'JDG'}-${sheetCodeBase}`.slice(0, 22);
  const qrPayload = [
    'GEC2026',
    `TYPE:${sheetMode === 'call' ? 'CALL_SHEET' : 'JUDGE_MARKING_SHEET'}`,
    `CODE:${qrCodeLabel}`,
    `EVENT:${params.eventName}`,
    `GRP:${params.groupCode}`,
    `CAT:${params.gender}`,
    `TIME:${params.scheduleTime}`,
    `AREA:${params.groundArea}`,
    `ENTRANTS:${params.entrants.length}`,
    `SORT:${sortTag}`,
    `CIRCLE:${config.circleName}`,
  ].join('|');

  const ruleSummary =
    sheetMode === 'call'
      ? '3-Call Marshalling Check'
      : highJump || longJump
      ? `${attemptCount} Jump Entries | Best Counts`
      : yoga
      ? '5 Asanas x 10 (Ap/Po/Re/Rt) = 50 Marks'
      : gymnastics
      ? 'D Score (10) + E Score (10) = 20 Marks'
      : 'Points: 1st=5 | 2nd=3 | 3rd=2';

  const entrantsMetaText = blankOnly
    ? 'Blank Template'
    : `${params.entrants.length} (${params.scopeLabel || 'All 4 Sub-Divisions'} | ${sortTag})`;

  const bannerDataUrl = await renderStylishHeaderBannerDataUrl({
    config,
    theme,
    badgeText: modeTag,
    mainTitle: params.headerTitle,
    metaItems: [
      { label: 'Schedule & Slot', value: params.scheduleTime || 'TBA' },
      { label: 'Ground / Arena', value: params.groundArea || 'Main Ground' },
      { label: 'Entrants & Order', value: entrantsMetaText },
      { label: sheetMode === 'call' ? 'Protocol' : 'Marking Rule', value: ruleSummary },
    ],
    qrPayload,
    qrCodeLabel,
  });

  const drawPageBanner = () => {
    if (bannerDataUrl) {
      doc.addImage(bannerDataUrl, 'PNG', 8, 5, 281, 39);
    }
  };

  // Top margin 47mm leaves clean breathing space under the 5..44mm banner on EVERY page
  const tableMargin = { top: 47, left: 8, right: 8, bottom: 16 };

  if (sheetMode === 'call') {
    // Dedicated Call Room & Marshalling Sheet
    const rows: string[][] = blankOnly
      ? Array.from({ length: Math.max(10, extraBlankRows || 10) }, (_, i) => [
          String(i + 1),
          '',
          '',
          '',
          '',
          '',
          '[  ]',
          '[  ]',
          '[  ]',
          '',
          '',
        ])
      : params.entrants.length > 0
      ? [
          ...params.entrants.map((s, i) => [
            String(i + 1),
            cleanAscii(s.chestNumber || '-'),
            cleanAscii(s.fullName),
            cleanAscii(s.fatherName || '-'),
            cleanAscii(`${s.panchayatName} - ${s.schoolName}`),
            cleanAscii(`${s.className || '-'}${s.dob ? ` / ${formatDobSlash(s.dob)}` : ''}`),
            '[  ]',
            '[  ]',
            '[  ]',
            '',
            '',
          ]),
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(params.entrants.length + k + 1),
            '',
            '',
            '',
            '',
            '',
            '[  ]',
            '[  ]',
            '[  ]',
            '',
            '',
          ]),
        ]
      : [
          ['-', '-', 'No registered participants in this category yet', '-', '-', '-', '', '', '', '', ''],
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(k + 1),
            '',
            '',
            '',
            '',
            '',
            '[  ]',
            '[  ]',
            '[  ]',
            '',
            '',
          ]),
        ];

    // Usable landscape width = 281mm
    // 9 + 17 + 44 + 34 + 62 + 28 + 14 + 14 + 14 + 21 + 24 = 281mm
    autoTable(doc, {
      startY: 47,
      margin: tableMargin,
      didDrawPage: drawPageBanner,
      head: [
        [
          'SL',
          'Chest No.',
          "Participant's Name",
          "Father's Name",
          'School & Sub-Division',
          'Class / DOB',
          'Call 1',
          'Call 2',
          'Call 3',
          'Reported\n(P / A)',
          'Marshal\nSign',
        ],
      ],
      body: rows,
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: theme.borderRgb,
        lineWidth: 0.22,
      },
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: [255, 255, 255],
        font: theme.pdfTableFont,
        fontSize: 7.6,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: 1.8,
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.7,
        textColor: INK_DARK,
        minCellHeight: 8.6,
        cellPadding: 1.6,
        valign: 'middle',
      },
      alternateRowStyles: { fillColor: theme.tintRgb },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 17, halign: 'center', fontStyle: 'bold', textColor: theme.primaryRgb },
        2: { cellWidth: 44, fontStyle: 'bold' },
        3: { cellWidth: 34 },
        4: { cellWidth: 62 },
        5: { cellWidth: 28, halign: 'center' },
        6: { cellWidth: 14, halign: 'center' },
        7: { cellWidth: 14, halign: 'center' },
        8: { cellWidth: 14, halign: 'center' },
        9: { cellWidth: 21, halign: 'center' },
        10: { cellWidth: 24, halign: 'center' },
      },
    });
  } else if (highJump || longJump) {
    // Long Jump & High Jump Judge Marking Sheet: 6-8 jump distance/height attempt entry columns per participant
    const isHigh = highJump;
    const spanHeader = isHigh
      ? `High Jump Marking Sheet - ${attemptCount} Jump Height / Distance Entries (m/cm or O/X)`
      : `Long Jump Marking Sheet - ${attemptCount} Jump Distance Entries (m/cm or X for Foul)`;
    const bestLabel = isHigh ? 'Best\nHeight' : 'Best\nDistance';
    const subHeaders = Array.from({ length: attemptCount }, (_, idx) =>
      isHigh ? `Jump ${idx + 1}\n(Ht/Dist)` : `Jump ${idx + 1}\n(Dist)`
    );

    const head = [
      [
        { content: 'SL', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
        { content: 'Chest', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
        { content: "Participant's Name", rowSpan: 2, styles: { valign: 'middle' } },
        { content: 'School & Sub-Division', rowSpan: 2, styles: { valign: 'middle' } },
        { content: spanHeader, colSpan: attemptCount, styles: { halign: 'center', fillColor: theme.accentRgb } },
        { content: bestLabel, rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
        { content: 'Pos.\n(1/2/3)', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
      ],
      subHeaders,
    ];

    const rows: string[][] = blankOnly
      ? Array.from({ length: Math.max(10, extraBlankRows || 10) }, (_, i) => [
          String(i + 1),
          '',
          '',
          '',
          ...Array.from({ length: attemptCount }, () => ''),
          '',
          '',
        ])
      : params.entrants.length > 0
      ? [
          ...params.entrants.map((s, i) => {
            const mark = findMatchingFieldMark(s, params.eventId, params.fieldEntries);
            const attemptCells = Array.from({ length: attemptCount }, (_, idx) =>
              cleanAscii(mark?.attempts?.[idx] || '')
            );
            const posLabel =
              mark?.outcome === '1st' || mark?.outcome === '2nd' || mark?.outcome === '3rd'
                ? mark.outcome
                : '';
            return [
              String(i + 1),
              cleanAscii(s.chestNumber || '-'),
              cleanAscii(s.fullName),
              cleanAscii(`${s.panchayatName} - ${s.schoolName}`),
              ...attemptCells,
              cleanAscii(mark?.performance || ''),
              posLabel,
            ];
          }),
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(params.entrants.length + k + 1),
            '',
            '',
            '',
            ...Array.from({ length: attemptCount }, () => ''),
            '',
            '',
          ]),
        ]
      : [
          [
            '-',
            '-',
            'No registered participants in this category yet',
            '-',
            ...Array.from({ length: attemptCount }, () => ''),
            '',
            '',
          ],
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(k + 1),
            '',
            '',
            '',
            ...Array.from({ length: attemptCount }, () => ''),
            '',
            '',
          ]),
        ];

    // Landscape A4 usable width = 297 - 16 = 281mm
    // Fixed cols = 9 + 16 + 38 + 48 + 19 + 15 = 145mm; remaining 136mm split evenly across attemptCount
    const attemptColWidth = Number((136 / attemptCount).toFixed(2));
    const columnStyles: Record<number, Record<string, unknown>> = {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 16, halign: 'center', fontStyle: 'bold', textColor: theme.primaryRgb },
      2: { cellWidth: 38, fontStyle: 'bold' },
      3: { cellWidth: 48 },
    };
    for (let idx = 0; idx < attemptCount; idx++) {
      columnStyles[4 + idx] = { cellWidth: attemptColWidth, halign: 'center' };
    }
    columnStyles[4 + attemptCount] = { cellWidth: 19, halign: 'center', fontStyle: 'bold', textColor: theme.primaryRgb };
    columnStyles[5 + attemptCount] = { cellWidth: 15, halign: 'center', fontStyle: 'bold', textColor: theme.accentRgb };

    autoTable(doc, {
      startY: 47,
      margin: tableMargin,
      didDrawPage: drawPageBanner,
      head: head as never,
      body: rows,
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: theme.borderRgb,
        lineWidth: 0.22,
      },
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: [255, 255, 255],
        font: theme.pdfTableFont,
        fontSize: 7.2,
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 1.6,
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.5,
        textColor: INK_DARK,
        minCellHeight: 8.6,
        cellPadding: 1.5,
        valign: 'middle',
      },
      alternateRowStyles: { fillColor: theme.tintRgb },
      columnStyles: columnStyles as never,
    });
  } else if (yoga) {
    // WBBPE Yoga Competition Marking Sheet: 5 Asanas (Grp 1 x2, Grp 2 x1, Grp 3 x1, Choice x1) x (Ap[2], Po[4], Re[2], Rt[2], T[10]) + TOTAL (Max 50) + Official Rules
    const divLabel =
      params.groupCode === 'A'
        ? "'Ka' (Group A)"
        : params.groupCode === 'B'
        ? "'Kha' (Group B)"
        : "'Ga' (Group C)";
    const yogaCategoryDisplay = `${divLabel} - ${params.gender}`;

    const drawYogaPageHeader = () => {
      drawPageBanner();
      drawJudgeMetaStrip(doc, 48.2, 'Category', yogaCategoryDisplay, config.eventDates || '', theme);
    };

    const asana1Fill: [number, number, number] = [219, 234, 254]; // Soft Blue
    const asana2Fill: [number, number, number] = [220, 252, 231]; // Soft Green
    const asana3Fill: [number, number, number] = [254, 243, 199]; // Soft Amber
    const asana4Fill: [number, number, number] = [252, 231, 243]; // Soft Pink
    const asana5Fill: [number, number, number] = [224, 231, 255]; // Soft Lavender
    const totalFill: [number, number, number] = [253, 242, 248]; // Soft Rose Total
    const headBaseFill: [number, number, number] = [241, 245, 249];

    const subCols = (fill: [number, number, number]) => [
      { content: 'Ap', styles: { fillColor: [255, 255, 255], textColor: [51, 65, 85], fontStyle: 'normal' } },
      { content: 'Po', styles: { fillColor: [255, 255, 255], textColor: [51, 65, 85], fontStyle: 'normal' } },
      { content: 'Re', styles: { fillColor: [255, 255, 255], textColor: [51, 65, 85], fontStyle: 'normal' } },
      { content: 'Rt', styles: { fillColor: [255, 255, 255], textColor: [51, 65, 85], fontStyle: 'normal' } },
      { content: 'T', styles: { fillColor: fill, textColor: [15, 23, 42], fontStyle: 'bold' } },
    ];

    const head = [
      [
        { content: 'Bib\nNo.', rowSpan: 2, styles: { valign: 'middle', halign: 'center', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'Competitor Name', rowSpan: 2, styles: { valign: 'middle', halign: 'left', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'Sub-\nDivision', rowSpan: 2, styles: { valign: 'middle', halign: 'left', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'ASANA 1 (Grp 1)', colSpan: 5, styles: { halign: 'center', fillColor: asana1Fill, textColor: [30, 58, 138] } },
        { content: 'ASANA 2 (Grp 1)', colSpan: 5, styles: { halign: 'center', fillColor: asana2Fill, textColor: [20, 83, 45] } },
        { content: 'ASANA 3 (Grp 2)', colSpan: 5, styles: { halign: 'center', fillColor: asana3Fill, textColor: [120, 53, 15] } },
        { content: 'ASANA 4 (Grp 3)', colSpan: 5, styles: { halign: 'center', fillColor: asana4Fill, textColor: [131, 24, 67] } },
        { content: 'ASANA 5 (Choice)', colSpan: 5, styles: { halign: 'center', fillColor: asana5Fill, textColor: [49, 46, 129] } },
        { content: 'TOTAL\n(Max\n50)', rowSpan: 2, styles: { valign: 'middle', halign: 'center', fillColor: totalFill, textColor: [15, 23, 42] } },
      ],
      [
        ...subCols(asana1Fill),
        ...subCols(asana2Fill),
        ...subCols(asana3Fill),
        ...subCols(asana4Fill),
        ...subCols(asana5Fill),
      ],
    ];

    const blankScoreCells = Array.from({ length: 26 }, () => '');
    const participantRows = params.entrants.map((s, i) => {
      const mark = findMatchingFieldMark(s, params.eventId, params.fieldEntries);
      const scores = [...blankScoreCells];
      if (mark?.attempts && mark.attempts.length > 0) {
        for (let a = 0; a < 5; a++) {
          const val = cleanAscii(mark.attempts[a] || '');
          if (val) scores[a * 5 + 4] = val;
        }
      }
      if (mark?.performance) {
        scores[25] = cleanAscii(mark.performance.replace(/\s*\/\s*50$/i, ''));
      }
      return [
        cleanAscii(s.chestNumber || String(i + 1).padStart(2, '0')),
        cleanAscii(s.fullName),
        cleanAscii(s.panchayatName),
        ...scores,
      ];
    });

    // Pad with blank judge rows up to minimum 8 rows (plus any requested extra blank rows)
    const minRows = 8;
    const rows = blankOnly ? [] : [...participantRows];
    const targetYogaRows = Math.max(minRows, rows.length + extraBlankRows);
    while (rows.length < targetYogaRows) {
      rows.push(['', '', '', ...blankScoreCells]);
    }

    // Landscape A4 usable width = 281mm:
    // 12 + 36 + 25 + 5*(7.5+7.5+7.5+7.5+8.5) + 15.5 = 73 + 192.5 + 15.5 = 281.0mm
    const yogaColStyles: Record<number, Record<string, unknown>> = {
      0: { cellWidth: 12, halign: 'center', fontStyle: 'bold', textColor: [30, 58, 138] },
      1: { cellWidth: 36, fontStyle: 'bold', textColor: [15, 23, 42] },
      2: { cellWidth: 25, textColor: [51, 65, 85] },
    };
    const tColFills: Array<[number, number, number]> = [
      [239, 246, 255],
      [240, 253, 244],
      [255, 251, 235],
      [253, 242, 248],
      [238, 242, 255],
    ];
    for (let g = 0; g < 5; g++) {
      const baseCol = 3 + g * 5;
      yogaColStyles[baseCol] = { cellWidth: 7.5, halign: 'center' };
      yogaColStyles[baseCol + 1] = { cellWidth: 7.5, halign: 'center' };
      yogaColStyles[baseCol + 2] = { cellWidth: 7.5, halign: 'center' };
      yogaColStyles[baseCol + 3] = { cellWidth: 7.5, halign: 'center' };
      yogaColStyles[baseCol + 4] = {
        cellWidth: 8.5,
        halign: 'center',
        fontStyle: 'bold',
        fillColor: tColFills[g],
        textColor: [30, 58, 138],
      };
    }
    yogaColStyles[28] = {
      cellWidth: 15.5,
      halign: 'center',
      fontStyle: 'bold',
      fillColor: [253, 242, 248],
      textColor: [30, 58, 138],
    };

    autoTable(doc, {
      startY: 50.8,
      margin: { top: 50.8, left: 8, right: 8, bottom: 14 },
      didDrawPage: drawYogaPageHeader,
      head: head as never,
      body: rows,
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: [30, 41, 59],
        lineWidth: 0.24,
      },
      headStyles: {
        font: theme.pdfTableFont,
        fontSize: 6.6,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: 1.0,
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.0,
        textColor: INK_DARK,
        minCellHeight: 7.1,
        cellPadding: 1.0,
        valign: 'middle',
      },
      columnStyles: yogaColStyles as never,
    });

    const rulesEndY = drawThreeColumnRulesBlock(
      doc,
      (doc.lastAutoTable?.finalY ?? 122) + 3.2,
      WBBPE_YOGA_RULES_COLUMNS,
      theme,
      bannerDataUrl,
      'disc'
    );

    drawModernSignatureStrip(
      doc,
      rulesEndY + 2.5,
      ['Yoga Judge 1', 'Yoga Judge 2', 'Chief Referee / Circle Secretary'],
      theme,
      bannerDataUrl,
      true
    );
    return;
  } else if (gymnastics) {
    // WBBPE Gymnastics Competition Marking Sheet: D SCORE (Max 10.00) + E SCORE (Max 10.00) = FINAL SCORE (Max 20) + Official Rules
    const gymCategoryDisplay = `Floor / Group ${params.groupCode} (${params.gender})`;

    const drawGymPageHeader = () => {
      drawPageBanner();
      drawJudgeMetaStrip(
        doc,
        48.2,
        'Apparatus/Category',
        gymCategoryDisplay,
        config.eventDates || '',
        theme
      );
    };

    const headBaseFill: [number, number, number] = [241, 245, 249];
    const dScoreFill: [number, number, number] = [219, 234, 254]; // Soft Sky Blue
    const dSubFill: [number, number, number] = [239, 246, 255];
    const eScoreFill: [number, number, number] = [220, 252, 231]; // Soft Mint Green
    const eSubFill: [number, number, number] = [240, 253, 244];
    const finalHeadFill: [number, number, number] = [254, 240, 138]; // Soft Gold Yellow
    const finalBodyFill: [number, number, number] = [254, 252, 232];

    const head = [
      [
        { content: 'Bib\nNo.', rowSpan: 2, styles: { valign: 'middle', halign: 'center', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'Competitor Name & Sub-Division', rowSpan: 2, styles: { valign: 'middle', halign: 'left', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'M/F', rowSpan: 2, styles: { valign: 'middle', halign: 'center', fillColor: headBaseFill, textColor: [15, 23, 42] } },
        { content: 'D SCORE (Difficulty) - Max 10.00', colSpan: 7, styles: { halign: 'center', fillColor: dScoreFill, textColor: [12, 74, 110] } },
        { content: 'E SCORE (Execution) - Max 10.00', colSpan: 7, styles: { halign: 'center', fillColor: eScoreFill, textColor: [20, 83, 45] } },
        { content: 'FINAL\nSCORE\n(Max 20)', rowSpan: 2, styles: { valign: 'middle', halign: 'center', fillColor: finalHeadFill, textColor: [15, 23, 42] } },
      ],
      [
        { content: 'E.V.\n(Max\n7.8)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'EGR I\n(0.5)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'EGR II\n(0.5)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'EGR III\n(0.5)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'EGR\nIV\n(0.5)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'Bonus\n(0.2)', styles: { fillColor: dSubFill, textColor: [15, 23, 42] } },
        { content: 'Total D', styles: { fillColor: dScoreFill, textColor: [12, 74, 110], fontStyle: 'bold' } },
        { content: 'Base\n(Max\n10)', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Sm.\n(-0.1)', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Med.\n(-0.3)', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Lg.\n(-0.5)', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Fall\n(-1.0)', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Other\nDed.', styles: { fillColor: eSubFill, textColor: [15, 23, 42] } },
        { content: 'Total E', styles: { fillColor: eScoreFill, textColor: [20, 83, 45], fontStyle: 'bold' } },
      ],
    ];

    const blankGymCells = Array.from({ length: 15 }, () => '');
    const participantRows = params.entrants.map((s, i) => {
      const mark = findMatchingFieldMark(s, params.eventId, params.fieldEntries);
      const cells = [...blankGymCells];
      // If saved from Staff Portal Gymnastics panel: attempts = [ev, egrSum, bonus, totalD, eBase, eDed, totalE]
      if (mark?.attempts && mark.attempts.length >= 4) {
        if (mark.attempts[0]) cells[0] = cleanAscii(mark.attempts[0]); // E.V.
        if (mark.attempts[2]) cells[5] = cleanAscii(mark.attempts[2]); // Bonus
        if (mark.attempts[3]) cells[6] = cleanAscii(mark.attempts[3]); // Total D
        if (mark.attempts[4]) cells[7] = cleanAscii(mark.attempts[4]); // Base
        if (mark.attempts[6]) cells[13] = cleanAscii(mark.attempts[6]); // Total E
      }
      if (mark?.performance) {
        cells[14] = cleanAscii(mark.performance.replace(/\s*\/\s*20$/i, ''));
      }
      return [
        cleanAscii(s.chestNumber || String(i + 1).padStart(2, '0')),
        cleanAscii(`${s.fullName} (${s.panchayatName})`),
        s.gender === 'Boys' ? 'M' : 'F',
        ...cells,
      ];
    });

    const minRows = 8;
    const rows = blankOnly ? [] : [...participantRows];
    const targetGymRows = Math.max(minRows, rows.length + extraBlankRows);
    while (rows.length < targetGymRows) {
      rows.push(['', '', '', ...blankGymCells]);
    }

    // Landscape A4 usable width = 281mm:
    // 13 + 48 + 10 + (14+13+13+13+13+13+15=94) + (14+13+13+13+13+13+15=94) + 22 = 281.0mm
    const gymColStyles: Record<number, Record<string, unknown>> = {
      0: { cellWidth: 13, halign: 'center', fontStyle: 'bold', textColor: [12, 74, 110] },
      1: { cellWidth: 48, fontStyle: 'bold', textColor: [15, 23, 42] },
      2: { cellWidth: 10, halign: 'center', fontStyle: 'bold', textColor: [51, 65, 85] },
      3: { cellWidth: 14, halign: 'center' },
      4: { cellWidth: 13, halign: 'center' },
      5: { cellWidth: 13, halign: 'center' },
      6: { cellWidth: 13, halign: 'center' },
      7: { cellWidth: 13, halign: 'center' },
      8: { cellWidth: 13, halign: 'center' },
      9: { cellWidth: 15, halign: 'center', fontStyle: 'bold', fillColor: dSubFill, textColor: [12, 74, 110] },
      10: { cellWidth: 14, halign: 'center' },
      11: { cellWidth: 13, halign: 'center' },
      12: { cellWidth: 13, halign: 'center' },
      13: { cellWidth: 13, halign: 'center' },
      14: { cellWidth: 13, halign: 'center' },
      15: { cellWidth: 13, halign: 'center' },
      16: { cellWidth: 15, halign: 'center', fontStyle: 'bold', fillColor: eSubFill, textColor: [20, 83, 45] },
      17: { cellWidth: 22, halign: 'center', fontStyle: 'bold', fillColor: finalBodyFill, textColor: [15, 23, 42] },
    };

    autoTable(doc, {
      startY: 50.8,
      margin: { top: 50.8, left: 8, right: 8, bottom: 14 },
      didDrawPage: drawGymPageHeader,
      head: head as never,
      body: rows,
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: [30, 41, 59],
        lineWidth: 0.24,
      },
      headStyles: {
        font: theme.pdfTableFont,
        fontSize: 6.6,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: 1.0,
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.0,
        textColor: INK_DARK,
        minCellHeight: 6.9,
        cellPadding: 1.0,
        valign: 'middle',
      },
      columnStyles: gymColStyles as never,
    });

    const rulesEndY = drawThreeColumnRulesBlock(
      doc,
      (doc.lastAutoTable?.finalY ?? 120) + 3.2,
      WBBPE_GYMNASTICS_RULES_COLUMNS,
      theme,
      bannerDataUrl,
      'square'
    );

    drawModernSignatureStrip(
      doc,
      rulesEndY + 2.5,
      ['Gymnastics Judge (D-Panel)', 'Gymnastics Judge (E-Panel)', 'Chief Referee / Circle Secretary'],
      theme,
      bannerDataUrl,
      true
    );
    return;
  } else {
    // Standard Track / Field Judge Marking Sheet
    const rows: string[][] = blankOnly
      ? Array.from({ length: Math.max(10, extraBlankRows || 10) }, (_, i) => [
          String(i + 1),
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ])
      : params.entrants.length > 0
      ? [
          ...params.entrants.map((s, i) => [
            String(i + 1),
            cleanAscii(s.chestNumber || '-'),
            cleanAscii(s.fullName),
            cleanAscii(s.schoolName),
            cleanAscii(s.panchayatName),
            cleanAscii(s.className),
            '',
            '',
            '',
            '',
          ]),
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(params.entrants.length + k + 1),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
          ]),
        ]
      : [
          ['-', '-', 'No registered participants for this category yet', '-', '-', '-', '', '', '', ''],
          ...Array.from({ length: extraBlankRows }, (_, k) => [
            String(k + 1),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
          ]),
        ];

    // Usable width = 281mm: 9 + 18 + 44 + 54 + 34 + 14 + 24 + 32 + 28 + 24 = 281mm
    autoTable(doc, {
      startY: 47,
      margin: tableMargin,
      didDrawPage: drawPageBanner,
      head: [
        [
          'SL',
          'Chest No.',
          "Participant's Name",
          'School Name',
          'Sub-Division',
          'Class',
          'Lane / Heat',
          'Timing / Score',
          'Position\n(1st/2nd/3rd)',
          'Judge\nInitial',
        ],
      ],
      body: rows,
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: theme.borderRgb,
        lineWidth: 0.22,
      },
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: [255, 255, 255],
        font: theme.pdfTableFont,
        fontSize: 7.8,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: 1.8,
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.8,
        textColor: INK_DARK,
        minCellHeight: 8.4,
        cellPadding: 1.6,
        valign: 'middle',
      },
      alternateRowStyles: { fillColor: theme.tintRgb },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 18, halign: 'center', fontStyle: 'bold', textColor: theme.primaryRgb },
        2: { cellWidth: 44, fontStyle: 'bold' },
        3: { cellWidth: 54 },
        4: { cellWidth: 34 },
        5: { cellWidth: 14, halign: 'center' },
        6: { cellWidth: 24, halign: 'center' },
        7: { cellWidth: 32, halign: 'center' },
        8: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
        9: { cellWidth: 24, halign: 'center' },
      },
    });
  }

  const sigLabels =
    sheetMode === 'call'
      ? ['Call Room Marshal 1', 'Call Room Marshal 2', 'Chief Marshal / Circle Secretary']
      : ['Track / Field Judge 1', 'Track / Field Judge 2', 'Chief Referee / Circle Secretary'];

  drawModernSignatureStrip(doc, (doc.lastAutoTable?.finalY ?? 150) + 6, sigLabels, theme, bannerDataUrl);
}

// 2. Stylish Event Call Room & Judge Marking Sheet PDF (Logo + QR on every page + Selectable Font Style)
export async function generateEventCallResultSheetPdf(
  eventId: string,
  genderMode: 'BOTH' | 'Boys' | 'Girls',
  students: StudentEntry[],
  config: PortalConfig,
  options?: {
    jumpAttempts?: 6 | 7 | 8;
    fieldEntries?: FieldEntryRecord[];
    fontStyle?: PdfFontStyle;
    sheetMode?: SheetMode;
    sortOrder?: ParticipantSortOrder;
    panchayatFilter?: PanchayatId | 'ALL';
    extraBlankRows?: number;
    blankOnly?: boolean;
  }
) {
  const ev = config.events.find((e) => e.id === eventId);
  if (!ev) return null;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const genders: Array<'Boys' | 'Girls'> = genderMode === 'BOTH' ? ['Boys', 'Girls'] : [genderMode];
  const jumpAttempts: 6 | 7 | 8 = options?.jumpAttempts ?? 8;
  const fontStyle: PdfFontStyle = options?.fontStyle ?? 'modern-athletic';
  const sheetMode: SheetMode = options?.sheetMode ?? 'judge';
  const sortOrder: ParticipantSortOrder = options?.sortOrder ?? 'panchayat_alpha';
  const gpFilter: PanchayatId | 'ALL' = options?.panchayatFilter ?? 'ALL';
  const blankOnly = Boolean(options?.blankOnly);
  const extraBlankRows = options?.extraBlankRows ?? 0;
  const theme = getPdfFontTheme(fontStyle);

  const scopedStudents = blankOnly
    ? []
    : gpFilter === 'ALL'
    ? students
    : students.filter((s) => s.panchayatId === gpFilter);
  const gpLabel = blankOnly
    ? 'Blank Template'
    : gpFilter === 'ALL'
    ? 'All 4 Sub-Divisions'
    : config.panchayats.find((p) => p.id === gpFilter)?.name || gpFilter;

  for (let idx = 0; idx < genders.length; idx++) {
    const gender = genders[idx];
    if (idx > 0) doc.addPage();
    const list = blankOnly
      ? []
      : scopedStudents
          .filter((s) => s.groupCode === ev.groupCode && s.gender === gender && s.eventIds.includes(ev.id))
          .sort((a, b) => sortStudentsByOrder(a, b, sortOrder));

    await renderEventCallSheetPage(doc, config, {
      headerTitle: `${ev.name.toUpperCase()}  -  GROUP ${ev.groupCode} (${gender.toUpperCase()})`,
      eventId: ev.id,
      eventName: ev.name,
      groupCode: ev.groupCode,
      gender,
      scheduleTime: ev.scheduleTime,
      groundArea: ev.groundArea,
      entrants: list,
      jumpAttempts,
      fieldEntries: blankOnly ? undefined : options?.fieldEntries,
      fontStyle,
      sheetMode,
      scopeLabel: gpLabel,
      sortOrder,
      extraBlankRows,
      blankOnly,
    });
  }

  const labelPrefix = sheetMode === 'call' ? 'Call Room Sheet' : 'Judge Marking Sheet';
  drawStylishFooters(
    doc,
    `DPSC, North 24 Parganas Sports 2026 | ${labelPrefix}: Group ${ev.groupCode} ${ev.name} (${getParticipantSortShortLabel(sortOrder)})`,
    theme
  );
  const filePrefix = sheetMode === 'call' ? 'Call-Sheet' : 'Judge-Marking-Sheet';
  const blankSuffix = blankOnly ? '-Blank' : '';
  return saveAndReturnPdf(doc, `${filePrefix}-Group-${ev.groupCode}-${ev.id}${blankSuffix}-${fontStyle}.pdf`);
}

// 2B. Dedicated WBBPE Yoga (All 6 Categories) or Gymnastics (All 4 Categories) Marking Sheets Pack PDF
export async function generateCategoryMarkingSheetsPackPdf(
  discipline: 'yoga' | 'gymnastics',
  students: StudentEntry[],
  config: PortalConfig,
  options?: {
    panchayatFilter?: PanchayatId | 'ALL';
    fontStyle?: PdfFontStyle;
    fieldEntries?: FieldEntryRecord[];
    blankOnly?: boolean;
    sortOrder?: ParticipantSortOrder;
    extraBlankRows?: number;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const gpFilter = options?.panchayatFilter ?? 'ALL';
  const fontStyle: PdfFontStyle = options?.fontStyle ?? 'modern-athletic';
  const blankOnly = Boolean(options?.blankOnly);
  const sortOrder: ParticipantSortOrder = options?.sortOrder ?? 'panchayat_alpha';
  const extraBlankRows = options?.extraBlankRows ?? 0;
  const theme = getPdfFontTheme(fontStyle);

  const filteredStudents = blankOnly
    ? []
    : gpFilter === 'ALL'
    ? students
    : students.filter((s) => s.panchayatId === gpFilter);
  const gpLabel = blankOnly
    ? 'Blank Judge Template'
    : gpFilter === 'ALL'
    ? 'All 4 Sub-Divisions'
    : config.panchayats.find((p) => p.id === gpFilter)?.name || gpFilter;

  const matchedEvents = [...config.events]
    .filter((e) =>
      e.active &&
      (discipline === 'yoga' ? isYogaEvent(e.name, e.id) : isGymnasticsEvent(e.name, e.id))
    )
    .sort((a, b) => a.groupCode.localeCompare(b.groupCode));

  if (matchedEvents.length === 0) return null;

  let pageRendered = 0;
  for (const ev of matchedEvents) {
    const genders: Array<'Boys' | 'Girls'> =
      ev.gender === 'Both' ? ['Boys', 'Girls'] : [ev.gender];
    for (const gender of genders) {
      if (pageRendered > 0) doc.addPage();
      const entrants = blankOnly
        ? []
        : filteredStudents
            .filter((s) => s.groupCode === ev.groupCode && s.gender === gender && s.eventIds.includes(ev.id))
            .sort((a, b) => sortStudentsByOrder(a, b, sortOrder));

      const titlePrefix =
        discipline === 'yoga'
          ? 'WBBPE YOGA COMPETITION'
          : 'WBBPE GYMNASTICS COMPETITION';

      await renderEventCallSheetPage(doc, config, {
        headerTitle: `${titlePrefix}  -  GROUP ${ev.groupCode} (${gender.toUpperCase()})`,
        eventId: ev.id,
        eventName: ev.name,
        groupCode: ev.groupCode,
        gender,
        scheduleTime: ev.scheduleTime,
        groundArea: ev.groundArea,
        entrants,
        fieldEntries: blankOnly ? undefined : options?.fieldEntries,
        fontStyle,
        sheetMode: 'judge',
        scopeLabel: gpLabel,
        sortOrder,
        extraBlankRows,
        blankOnly,
      });
      pageRendered += 1;
    }
  }

  const label =
    discipline === 'yoga'
      ? 'WBBPE Yoga Marking Sheets (Max 50 Marks · 5 Asanas + Rules)'
      : 'WBBPE Gymnastics Marking Sheets (Max 20 Marks · D+E Score + Rules)';
  drawStylishFooters(
    doc,
    `DPSC, North 24 Parganas Sports 2026 | ${label} (${getParticipantSortShortLabel(sortOrder)})`,
    theme
  );

  const blankTag = blankOnly ? '-Blank-Template' : '';
  const filename =
    discipline === 'yoga'
      ? `DPSC-North-24-Parganas-2026-WBBPE-Yoga-Marking-Sheets${blankTag}-${fontStyle}.pdf`
      : `DPSC-North-24-Parganas-2026-WBBPE-Gymnastics-Marking-Sheets${blankTag}-${fontStyle}.pdf`;
  return saveAndReturnPdf(doc, filename);
}

// 3. Tiffin & Refreshment Distribution Sheet PDF
export function generateTiffinDistributionPdf(
  registrations: SchoolRegistration[],
  config: PortalConfig,
  counts: { teachersPerSchool: number; officials: number; guests: number; extraBuffer: number }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const sorted = [...registrations].sort((a, b) =>
    a.panchayatName === b.panchayatName
      ? a.schoolName.localeCompare(b.schoolName)
      : a.panchayatName.localeCompare(b.panchayatName)
  );

  const startY = drawOfficialHeader(
    doc,
    config,
    'TIFFIN & REFRESHMENT DISTRIBUTION SHEET',
    `Allocation Basis: All Competitors + ${counts.teachersPerSchool} Escort Teacher(s)/School + ${counts.officials} Officials + ${counts.guests} Guests + ${counts.extraBuffer} Buffer`
  );

  let totalStudents = 0;
  let totalTeachers = 0;
  const rows = sorted.map((r, i) => {
    const tCount = Math.max(0, counts.teachersPerSchool);
    const schoolTotal = r.studentCount + tCount;
    totalStudents += r.studentCount;
    totalTeachers += tCount;
    return [
      String(i + 1),
      cleanAscii(r.panchayatName),
      cleanAscii(r.schoolName),
      cleanAscii(r.refCode),
      String(r.studentCount),
      String(tCount),
      String(schoolTotal),
      '',
    ];
  });

  const subTotalSchools = totalStudents + totalTeachers;
  const grandTotal = subTotalSchools + counts.officials + counts.guests + counts.extraBuffer;

  rows.push(['', 'SUB-TOTAL (SCHOOLS)', `${sorted.length} Schools`, '', String(totalStudents), String(totalTeachers), String(subTotalSchools), '']);
  rows.push(['', 'OFFICIALS & JUDGES', 'Ground & Stage Officials', '', '0', String(counts.officials), String(counts.officials), '']);
  rows.push(['', 'GUESTS & VIPs', 'District & Sub-Division Dignitaries', '', '0', String(counts.guests), String(counts.guests), '']);
  rows.push(['', 'EXTRA BUFFER', 'Reserve Packets', '', '0', String(counts.extraBuffer), String(counts.extraBuffer), '']);
  rows.push(['', 'GRAND TOTAL PACKETS', 'DPSC, North 24 Parganas Sports 2026', '', String(totalStudents), String(totalTeachers + counts.officials + counts.guests + counts.extraBuffer), String(grandTotal), '']);

  autoTable(doc, {
    startY,
    head: [['SL', 'Sub-Division', 'School Name', 'Ref Code', 'Students', 'Teachers/Staff', 'Total Packets', 'Receiver Signature']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: INK_DARK, minCellHeight: 7.5 },
    alternateRowStyles: { fillColor: OCHRE_TINT },
  });

  drawSignatureRow(doc, (doc.lastAutoTable?.finalY ?? 150) + 14, [
    'Refreshment Committee Convenor',
    'Treasurer - DPSC, North 24 Parganas',
    'Secretary / Circle SI of Schools',
  ]);
  drawFooters(doc, 'DPSC, North 24 Parganas Sports 2026 | Tiffin & Refreshment Distribution Sheet');
  return saveAndReturnPdf(doc, 'DPSC-North-24-Parganas-2026-Tiffin-Distribution.pdf');
}

// 4. Chest Number Master Sheet PDF
export function generateChestMasterPdf(
  students: StudentEntry[],
  config: PortalConfig,
  groupFilter: GroupCode | 'ALL' = 'ALL',
  panchayatFilter: PanchayatId | 'ALL' = 'ALL'
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const list = students
    .filter((s) => (groupFilter === 'ALL' || s.groupCode === groupFilter) && (panchayatFilter === 'ALL' || s.panchayatId === panchayatFilter))
    .sort(sortStudents);

  const gpText = panchayatFilter === 'ALL' ? 'All 4 Sub-Divisions' : config.panchayats.find((p) => p.id === panchayatFilter)?.name || panchayatFilter;
  const startY = drawOfficialHeader(
    doc,
    config,
    `CHEST NUMBER MASTER REGISTER (${groupFilter === 'ALL' ? 'ALL GROUPS A, B & C' : `GROUP ${groupFilter}`})`,
    `Scope: ${gpText} | Total Competitors: ${list.length}`
  );

  const hasAnyPhoto = list.some((s) => Boolean(s.photoDataUrl && s.photoDataUrl.startsWith('data:image/')));
  const rows = list.map((s, idx) => [
    String(idx + 1),
    '',
    cleanAscii(s.chestNumber || 'Pending'),
    `Group ${s.groupCode}`,
    s.gender,
    cleanAscii(s.fullName),
    cleanAscii(s.className),
    cleanAscii(formatDobSlash(s.dob)),
    cleanAscii(s.penId),
    cleanAscii(s.schoolName),
    cleanAscii(`${s.panchayatName}${s.circleName ? ` (${s.circleName})` : ''}`),
    cleanAscii(eventNamesForIds(s.eventIds, config)),
  ]);

  autoTable(doc, {
    startY,
    head: [['SL', 'Photo', 'Chest No.', 'Group', 'Category', 'Participant Name', 'Class', 'DOB', 'Banglarshiksha ID', 'School Name', 'Sub-Division & Circle', 'Registered Events']],
    body: rows.length > 0 ? rows : [['-', '-', '-', '-', '-', 'No matching participants found', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: [255, 255, 255], fontSize: 7.3 },
    bodyStyles: {
      fontSize: 7.1,
      textColor: INK_DARK,
      valign: 'middle',
      ...(hasAnyPhoto ? { minCellHeight: 13 } : {}),
    },
    columnStyles: {
      1: { cellWidth: 13, halign: 'center' },
    },
    alternateRowStyles: { fillColor: OCHRE_TINT },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        const stu = list[data.row.index];
        if (stu?.photoDataUrl && stu.photoDataUrl.startsWith('data:image/')) {
          try {
            const fmt = stu.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
            const size = Math.min(data.cell.width - 2.4, data.cell.height - 2.0, 10.5);
            const imgX = data.cell.x + (data.cell.width - size) / 2;
            const imgY = data.cell.y + (data.cell.height - size) / 2;
            doc.addImage(stu.photoDataUrl, fmt, imgX, imgY, size, size);
          } catch {
            // ignore image draw error
          }
        }
      }
    },
  });

  drawFooters(doc, `DPSC, North 24 Parganas Sports 2026 | Chest Number Master Sheet (${gpText})`);
  return saveAndReturnPdf(doc, `DPSC-North-24-Parganas-2026-Chest-Master-${groupFilter}.pdf`);
}

// 5. Printable Jersey Bibs (4 per A4 Landscape Page)
export function generatePrintableBibsPdf(
  students: StudentEntry[],
  config: PortalConfig,
  groupFilter: GroupCode | 'ALL' = 'ALL',
  panchayatFilter: PanchayatId | 'ALL' = 'ALL'
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const list = students
    .filter((s) => (groupFilter === 'ALL' || s.groupCode === groupFilter) && (panchayatFilter === 'ALL' || s.panchayatId === panchayatFilter))
    .sort(sortStudents);

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cardW = (pageW - 24) / 2;
  const cardH = (pageH - 24) / 2;

  list.forEach((stu, index) => {
    if (index > 0 && index % 4 === 0) doc.addPage();
    const slot = index % 4;
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = 8 + col * (cardW + 8);
    const y = 8 + row * (cardH + 8);

    // Outer ceremonial ochre border
    doc.setDrawColor(...OCHRE_DEEP);
    doc.setLineWidth(0.9);
    doc.roundedRect(x, y, cardW, cardH, 3, 3);

    // Header band
    doc.setFillColor(...OCHRE_DEEP);
    doc.rect(x, y, cardW, 14, 'F');
    doc.setFillColor(...SAFFRON);
    doc.rect(x, y + 14, cardW, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('DPSC NORTH 24 PARGANAS SPORTS 2026', x + cardW / 2, y + 6.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(cleanAscii(`${stu.panchayatName.toUpperCase()} | GROUP ${stu.groupCode} - ${stu.gender.toUpperCase()}`), x + cardW / 2, y + 11.8, {
      align: 'center',
    });

    // Huge chest number
    doc.setTextColor(...OCHRE_DEEP);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(40);
    doc.text(cleanAscii(stu.chestNumber || 'PENDING'), x + cardW / 2, y + 44, { align: 'center' });

    // Athlete & school details
    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(cleanAscii(stu.fullName), x + cardW / 2, y + 57, { align: 'center', maxWidth: cardW - 12 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text(cleanAscii(`${stu.schoolName} (Class: ${stu.className})`), x + cardW / 2, y + 64, {
      align: 'center',
      maxWidth: cardW - 12,
    });

    doc.setFillColor(...OCHRE_TINT);
    doc.rect(x + 6, y + 70, cardW - 12, 13, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SAFFRON);
    doc.text(cleanAscii(`EVENTS: ${eventNamesForIds(stu.eventIds, config)}`), x + cardW / 2, y + 77.5, {
      align: 'center',
      maxWidth: cardW - 16,
    });

    // Pin corner guides
    doc.setDrawColor(180, 150, 120);
    doc.setLineWidth(0.3);
    [
      [x + 5, y + 20],
      [x + cardW - 5, y + 20],
      [x + 5, y + cardH - 5],
      [x + cardW - 5, y + cardH - 5],
    ].forEach(([cx, cy]) => doc.circle(cx, cy, 1.5));
  });

  if (list.length === 0) {
    drawOfficialHeader(doc, config, 'PRINTABLE CHEST BIBS', 'No participants matched the selected filter.');
  }

  return saveAndReturnPdf(doc, `DPSC-North-24-Parganas-2026-Chest-Bibs-${groupFilter}.pdf`);
}

// 6. Sub-Division / Host Circle Submitted Candidates PDF (Works for Admin, Host Circle & Public Track Admit Slip)
export function generateSchoolCandidatesPdf(
  reg: Pick<
    SchoolRegistration | TrackingProjection,
    'refCode' | 'panchayatName' | 'schoolName' | 'udiseCode' | 'headTeacherName' | 'coordinatorName' | 'status' | 'adminRemarks' | 'studentCount' | 'boysCount' | 'girlsCount'
  > & { headTeacherPhone?: string; headTeacherEmail?: string },
  students: Array<{
    fullName: string;
    schoolName?: string;
    circleName?: string;
    className: string;
    fatherName?: string;
    penId: string;
    dob: string;
    gender: string;
    groupCode: GroupCode;
    eventIds: string[];
    chestNumber: string;
    photoDataUrl?: string;
  }>,
  config: PortalConfig,
  skipDownload = false
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const startY = drawOfficialHeader(
    doc,
    config,
    'OFFICIAL SUB-DIVISION ENTRY & PARTICIPANTS ADMIT SLIP',
    `Reference: ${reg.refCode} | Sub-Division: ${reg.panchayatName} | Status: ${statusLabel(reg.status)}`
  );

  autoTable(doc, {
    startY,
    body: [
      ['Sub-Division', cleanAscii(reg.panchayatName), 'Host Circle / Batch', cleanAscii(reg.schoolName)],
      ['Host Circle Co-Ordinator', cleanAscii(reg.coordinatorName || reg.headTeacherName || '—'), 'Contact', cleanAscii([reg.headTeacherPhone, reg.headTeacherEmail].filter(Boolean).join(' | ') || 'On file')],
      ['Competitors Summary', `Total: ${reg.studentCount} (Boys: ${reg.boysCount}, Girls: ${reg.girlsCount})`, 'Organiser Remarks', cleanAscii(reg.adminRemarks || 'None')],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, textColor: INK_DARK, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: OCHRE_TINT, cellWidth: 40 },
      1: { cellWidth: 96 },
      2: { fontStyle: 'bold', fillColor: OCHRE_TINT, cellWidth: 40 },
      3: { cellWidth: 94 },
    },
  });

  const hasAnyPhoto = students.some((s) => Boolean(s.photoDataUrl && s.photoDataUrl.startsWith('data:image/')));
  const rows = students.map((s, idx) => [
    String(idx + 1),
    '',
    cleanAscii(s.chestNumber || 'Pending'),
    cleanAscii(s.fullName),
    cleanAscii(`${s.schoolName || reg.schoolName}${s.circleName ? ` (${s.circleName})` : ''}`),
    cleanAscii(s.fatherName || '—'),
    cleanAscii(s.className),
    cleanAscii(formatDobSlash(s.dob)),
    cleanAscii(s.penId),
    `Group ${s.groupCode} (${s.gender})`,
    cleanAscii(eventNamesForIds(s.eventIds, config)),
  ]);

  autoTable(doc, {
    startY: (doc.lastAutoTable?.finalY ?? 62) + 5,
    head: [['SL', 'Photo', 'Chest No.', 'Participant Name', 'School & Circle', "Father's Name", 'Class', 'DOB', 'Banglarshiksha ID', 'Group & Category', 'Registered Events']],
    body: rows.length > 0 ? rows : [['-', '-', '-', 'No students attached to this submission', '-', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: [255, 255, 255], fontSize: 7.3 },
    bodyStyles: {
      fontSize: 7.2,
      textColor: INK_DARK,
      valign: 'middle',
      ...(hasAnyPhoto ? { minCellHeight: 13 } : {}),
    },
    columnStyles: {
      1: { cellWidth: 13, halign: 'center' },
    },
    alternateRowStyles: { fillColor: OCHRE_TINT },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        const stu = students[data.row.index];
        if (stu?.photoDataUrl && stu.photoDataUrl.startsWith('data:image/')) {
          try {
            const fmt = stu.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
            const size = Math.min(data.cell.width - 2.4, data.cell.height - 2.0, 10.5);
            const imgX = data.cell.x + (data.cell.width - size) / 2;
            const imgY = data.cell.y + (data.cell.height - size) / 2;
            doc.addImage(stu.photoDataUrl, fmt, imgX, imgY, size, size);
          } catch {
            // ignore image draw error
          }
        }
      }
    },
  });

  drawSignatureRow(doc, (doc.lastAutoTable?.finalY ?? 150) + 14, [
    `Host Circle Co-Ordinator (${reg.panchayatName})`,
    'Head Teacher / Circle Seal (Where Applicable)',
    'Verified By — DPSC, North 24 Parganas Sports Committee',
  ]);
  drawFooters(doc, `DPSC, North 24 Parganas Sports 2026 | ${reg.panchayatName} (${reg.refCode})`);
  return saveAndReturnPdf(doc, `Participants-List-${reg.refCode}.pdf`, skipDownload);
}

// 6B. Individual Participant Registration Forms PDF (1 full page per participant with photo)
export function generateIndividualParticipantFormsPdf(
  reg: Pick<
    SchoolRegistration | TrackingProjection,
    'refCode' | 'panchayatName' | 'schoolName' | 'udiseCode' | 'headTeacherName' | 'coordinatorName' | 'status' | 'adminRemarks' | 'studentCount' | 'boysCount' | 'girlsCount'
  > & { headTeacherPhone?: string; headTeacherEmail?: string },
  students: Array<{
    fullName: string;
    schoolName?: string;
    circleName?: string;
    subDivisionPosition?: string;
    className: string;
    fatherName?: string;
    penId: string;
    dob: string;
    gender: string;
    groupCode: GroupCode;
    eventIds: string[];
    previousStateParticipations?: number;
    chestNumber?: string;
    photoDataUrl?: string;
  }>,
  config: PortalConfig,
  skipDownload = false
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const pageW = doc.internal.pageSize.getWidth();
  const total = students.length;

  if (total === 0) {
    drawOfficialHeader(
      doc,
      config,
      'INDIVIDUAL PARTICIPANT REGISTRATION FORMS',
      `Reference: ${reg.refCode} | Sub-Division: ${reg.panchayatName} — No participants recorded.`
    );
    drawFooters(doc, `DPSC, North 24 Parganas Sports 2026 | Individual Forms (${reg.refCode})`);
    return saveAndReturnPdf(doc, `Individual-Participant-Forms-${reg.refCode}.pdf`, skipDownload);
  }

  students.forEach((s, idx) => {
    if (idx > 0) doc.addPage();

    const startY = drawOfficialHeader(
      doc,
      config,
      'INDIVIDUAL PARTICIPANT REGISTRATION FORM',
      `Form ${idx + 1} of ${total}  |  Ref: ${reg.refCode}  |  Sub-Division: ${reg.panchayatName}`
    );

    // Top summary bar
    doc.setFillColor(...OCHRE_TINT);
    doc.setDrawColor(...SAFFRON);
    doc.setLineWidth(0.4);
    doc.roundedRect(14, startY, pageW - 28, 10, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...OCHRE_DEEP);
    doc.text(`FORM SL: ${idx + 1} / ${total}`, 18, startY + 6.4);
    doc.text(`REF NO: ${cleanAscii(reg.refCode)}`, 62, startY + 6.4);
    doc.text(`CHEST NO: ${cleanAscii(s.chestNumber || 'PENDING')}`, 128, startY + 6.4);
    doc.text(`GROUP ${s.groupCode} (${s.gender.toUpperCase()})`, pageW - 18, startY + 6.4, { align: 'right' });

    const blockTop = startY + 14;
    const photoW = 36;
    const photoH = 44;
    const photoX = pageW - 14 - photoW;
    const photoY = blockTop;

    // Right-side Passport Photo Box
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...OCHRE_DEEP);
    doc.setLineWidth(0.5);
    doc.roundedRect(photoX, photoY, photoW, photoH, 2, 2, 'FD');

    if (s.photoDataUrl && s.photoDataUrl.startsWith('data:image/')) {
      try {
        const fmt = s.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(s.photoDataUrl, fmt, photoX + 1.5, photoY + 1.5, photoW - 3, photoH - 3);
      } catch {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(120, 90, 70);
        doc.text('PHOTO ATTACHED', photoX + photoW / 2, photoY + photoH / 2, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(135, 105, 85);
      doc.text('AFFIX PASSPORT', photoX + photoW / 2, photoY + photoH / 2 - 2, { align: 'center' });
      doc.text('PHOTOGRAPH', photoX + photoW / 2, photoY + photoH / 2 + 2.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text('(Attested by HT)', photoX + photoW / 2, photoY + photoH / 2 + 7, { align: 'center' });
    }

    // Left-side Participant Core Identity Grid (fits cleanly beside Photo Box)
    const leftTableWidth = photoX - 14 - 4;
    autoTable(doc, {
      startY: blockTop,
      margin: { left: 14, right: pageW - (14 + leftTableWidth) },
      tableWidth: leftTableWidth,
      body: [
        ['Participant Name', cleanAscii(s.fullName).toUpperCase()],
        ["Father's Name", cleanAscii(s.fatherName || '—')],
        ['Date of Birth', `${cleanAscii(formatDobSlash(s.dob))}  (Group ${s.groupCode} · ${s.gender})`],
        ['Class & PEN ID', `${cleanAscii(s.className)}  |  PEN: ${cleanAscii(s.penId)}`],
        ['Sub-Div Rank', cleanAscii(s.subDivisionPosition ? `${s.subDivisionPosition} Position Qualifier` : 'Sub-Division Qualifier')],
      ],
      theme: 'grid',
      styles: { fontSize: 8.8, textColor: INK_DARK, cellPadding: 2.4, valign: 'middle' },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: OCHRE_TINT, cellWidth: 38, textColor: OCHRE_DEEP },
        1: { fontStyle: 'bold', cellWidth: leftTableWidth - 38 },
      },
    });

    const afterTopY = Math.max(doc.lastAutoTable?.finalY ?? blockTop + 44, photoY + photoH) + 5;

    // School, Circle & Sub-Division Affiliation Details
    autoTable(doc, {
      startY: afterTopY,
      head: [['SUB-DIVISION, CIRCLE & SCHOOL AFFILIATION DETAILS', '']],
      body: [
        ['Sub-Division', cleanAscii(reg.panchayatName)],
        ['Official Circle Name', cleanAscii(s.circleName || '—')],
        ['Primary School Name', cleanAscii(s.schoolName || reg.schoolName)],
        ['Host Circle / Batch', cleanAscii(reg.schoolName)],
        ['Host Circle Co-Ordinator', cleanAscii(reg.coordinatorName || reg.headTeacherName || '—')],
        [
          'Co-Ordinator Contact',
          cleanAscii([reg.headTeacherPhone, reg.headTeacherEmail].filter(Boolean).join('  |  ') || 'On file'),
        ],
        [
          'Previous State Sports',
          `${Number.isFinite(s.previousStateParticipations) ? s.previousStateParticipations : 0} time(s) participated`,
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: OCHRE_DEEP, textColor: [255, 255, 255], fontSize: 8.5, fontStyle: 'bold' },
      styles: { fontSize: 8.6, textColor: INK_DARK, cellPadding: 2.3 },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: OCHRE_TINT, cellWidth: 50, textColor: OCHRE_DEEP },
        1: { cellWidth: pageW - 28 - 50 },
      },
    });

    // Registered Sports Events Box
    const eventsStartY = (doc.lastAutoTable?.finalY ?? afterTopY + 56) + 5;
    const eventRows = s.eventIds.map((eid, eIdx) => {
      const ev = config.events.find((e) => e.id === eid);
      return [
        String(eIdx + 1),
        cleanAscii(ev ? ev.name : eid),
        cleanAscii(ev ? ev.category : 'Sports'),
        cleanAscii(ev ? `Group ${ev.groupCode} (${s.gender})` : `Group ${s.groupCode} (${s.gender})`),
        cleanAscii(ev?.scheduleTime || 'As notified'),
      ];
    });

    autoTable(doc, {
      startY: eventsStartY,
      head: [['SL', 'Registered Sports Event', 'Discipline', 'Category', 'Scheduled Slot']],
      body: eventRows.length > 0 ? eventRows : [['-', 'No events selected', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: SAFFRON, textColor: [255, 255, 255], fontSize: 8.2, fontStyle: 'bold' },
      styles: { fontSize: 8.4, textColor: INK_DARK, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        1: { fontStyle: 'bold' },
      },
      alternateRowStyles: { fillColor: OCHRE_TINT },
    });

    // Office Use — 23/12/2026 Reporting Desk & Document Verification Section
    const verifyStartY = (doc.lastAutoTable?.finalY ?? eventsStartY + 26) + 6;
    autoTable(doc, {
      startY: verifyStartY,
      head: [['FOR OFFICE USE ONLY — 23/12/2026 REPORTING & DOCUMENT VERIFICATION DESK', '']],
      body: [
        [
          'Document Verification Checklist',
          '[  ] Name Verified      [  ] Father\'s Name Verified      [  ] Date of Birth (DOB) Verified',
        ],
        [
          'Reporting & Logistics Issued',
          '[  ] Arrival Logged     [  ] Room Allotted: __________   [  ] Sports Kit & Food Coupon Issued',
        ],
        [
          'Verifier Name & Remarks',
          'Verifier: __________________________   Signature: ______________________   Date: 23/12/2026',
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [92, 42, 16], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
      styles: { fontSize: 8, textColor: INK_DARK, cellPadding: 2.4 },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: WARM_GRAY, cellWidth: 50 },
        1: { cellWidth: pageW - 28 - 50 },
      },
    });

    // Declaration & Signature Row
    const declY = (doc.lastAutoTable?.finalY ?? verifyStartY + 34) + 6;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.6);
    doc.setTextColor(90, 62, 42);
    doc.text(
      'Declaration: I certify that the particulars of the participant furnished above (including Date of Birth, School, and Circle) are true as per official School Admission Register & Banglarshiksha records.',
      14,
      declY,
      { maxWidth: pageW - 28 }
    );

    const sigY = Math.min(declY + 22, doc.internal.pageSize.getHeight() - 20);
    drawSignatureRow(doc, sigY, [
      'Signature of Participant / Guardian',
      'Head Teacher / Host Circle Co-Ordinator (Seal)',
      'DPSC Sports Committee Verifier',
    ]);
  });

  drawFooters(doc, `DPSC, North 24 Parganas Sports 2026 | Individual Participant Forms (${reg.refCode})`);
  return saveAndReturnPdf(doc, `Individual-Participant-Forms-${reg.refCode}.pdf`, skipDownload);
}

// 7. Reporting Desk & Verification Sheet PDF
export function generateReportingDeskPdf(registrations: SchoolRegistration[], config: PortalConfig) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const sorted = [...registrations].sort((a, b) =>
    a.panchayatName === b.panchayatName
      ? a.schoolName.localeCompare(b.schoolName)
      : a.panchayatName.localeCompare(b.panchayatName)
  );

  const startY = drawOfficialHeader(
    doc,
    config,
    'SPORTS DAY REPORTING DESK & DOCUMENT VERIFICATION SHEET',
    `Total Registered Teams: ${sorted.length} across 4 Sub-Divisions`
  );

  const rows = sorted.map((r, i) => [
    String(i + 1),
    cleanAscii(r.panchayatName),
    cleanAscii(r.refCode),
    cleanAscii(r.schoolName),
    cleanAscii(r.headTeacherName),
    cleanAscii(r.headTeacherPhone),
    `${r.studentCount} (B:${r.boysCount}/G:${r.girlsCount})`,
    statusLabel(r.status),
    '[  ] Docs  [  ] Bibs',
    '',
  ]);

  autoTable(doc, {
    startY,
    head: [['SL', 'Sub-Division', 'Ref Code', 'School / Team Name', 'Co-Ordinator / TIC', 'Phone', 'Roster', 'Approval', 'Checklist', 'Escort Sign']],
    body: rows.length > 0 ? rows : [['-', '-', '-', 'No schools registered yet', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: [255, 255, 255], fontSize: 7.8 },
    bodyStyles: { fontSize: 7.5, textColor: INK_DARK, minCellHeight: 8 },
    alternateRowStyles: { fillColor: OCHRE_TINT },
  });

  drawFooters(doc, 'DPSC, North 24 Parganas Sports 2026 | Reporting Desk Sheet');
  return saveAndReturnPdf(doc, 'DPSC-North-24-Parganas-2026-Reporting-Desk.pdf');
}

// 8. Final Published Results & Championship Medal Tally PDF (Vedic Heritage Design + DPSC Logo)
export async function generateFinalResultsTallyPdf(
  results: EventResultRecord[],
  config: PortalConfig,
  students: StudentEntry[] = []
) {
  const logoDataUrl = await loadOfficialLogoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const sorted = [...results].sort((a, b) =>
    a.groupCode !== b.groupCode
      ? a.groupCode.localeCompare(b.groupCode)
      : a.gender !== b.gender
      ? a.gender.localeCompare(b.gender)
      : a.eventName.localeCompare(b.eventName)
  );

  const findWinnerStudent = (podium: { studentName?: string; schoolName?: string; chestNumber?: string } | undefined) => {
    if (!podium || !students.length) return undefined;
    const cleanChest = (podium.chestNumber || '').trim().toUpperCase();
    if (cleanChest) {
      const byChest = students.find((s) => (s.chestNumber || '').trim().toUpperCase() === cleanChest);
      if (byChest) return byChest;
    }
    const cleanName = (podium.studentName || '').trim().toLowerCase();
    const cleanSchool = (podium.schoolName || '').trim().toLowerCase();
    if (!cleanName) return undefined;
    return students.find(
      (s) =>
        s.fullName.trim().toLowerCase() === cleanName &&
        (!cleanSchool || s.schoolName.trim().toLowerCase() === cleanSchool)
    );
  };

  const formatWinnerCell = (
    podium: { studentName?: string; schoolName?: string; panchayatName?: string; chestNumber?: string } | undefined
  ): string => {
    if (!podium?.studentName?.trim()) return '-';
    const stu = findWinnerStudent(podium);
    const nameLine = cleanAscii(`${podium.studentName}${podium.chestNumber ? ` (${podium.chestNumber})` : ''}`);
    const school = cleanAscii(podium.schoolName || stu?.schoolName || '-');
    const circle = cleanAscii(stu?.circleName || '');
    const subDiv = cleanAscii(podium.panchayatName || stu?.panchayatName || '');
    const lines = [nameLine, `School: ${school}`];
    if (circle || subDiv) {
      const metaParts: string[] = [];
      if (circle) metaParts.push(`Circle: ${circle}`);
      if (subDiv) metaParts.push(`Sub-Div: ${subDiv}`);
      lines.push(metaParts.join(' | '));
    }
    return lines.join('\n');
  };

  const startY = drawVedicHeader(
    doc,
    config,
    'OFFICIAL COMPETITION RESULTS & CHAMPIONSHIP MEDAL TALLY',
    'Scoring System: 1st Place (Gold) = 5 Points  |  2nd Place (Silver) = 3 Points  |  3rd Place (Bronze) = 2 Points',
    { logoDataUrl }
  );

  const resultRows = sorted.map((r, i) => [
    String(i + 1),
    `Group ${r.groupCode}`,
    r.gender,
    cleanAscii(r.eventName),
    formatWinnerCell(r.firstPlace),
    formatWinnerCell(r.secondPlace),
    formatWinnerCell(r.thirdPlace),
  ]);

  autoTable(doc, {
    startY,
    margin: { left: 10, right: 10, top: 12, bottom: 16 },
    head: [['SL', 'Group', 'Category', 'Event Name', '1st Place (Gold - 5 pts)', '2nd Place (Silver - 3 pts)', '3rd Place (Bronze - 2 pts)']],
    body: resultRows.length > 0 ? resultRows : [['-', '-', '-', 'No results recorded yet', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      font: 'times',
      fillColor: VEDIC_MAROON,
      textColor: [255, 250, 235],
      fontStyle: 'bold',
      fontSize: 8.2,
      lineColor: VEDIC_GOLD,
      lineWidth: 0.3,
    },
    bodyStyles: {
      font: 'times',
      fontSize: 7.4,
      textColor: VEDIC_INK,
      lineColor: VEDIC_GRID,
      lineWidth: 0.25,
      valign: 'middle',
      cellPadding: 1.6,
    },
    alternateRowStyles: { fillColor: VEDIC_PARCHMENT },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'center', cellWidth: 15 },
      3: { fontStyle: 'bold', textColor: VEDIC_MAROON, cellWidth: 31 },
      4: { cellWidth: 68.5 },
      5: { cellWidth: 68.5 },
      6: { cellWidth: 68.5 },
    },
  });

  // Compute Sub-Division & School Tally
  const gpTally = new Map<string, { name: string; gold: number; silver: number; bronze: number; points: number }>();
  const schoolTally = new Map<string, { name: string; gold: number; silver: number; bronze: number; points: number }>();

  const addPoints = (
    map: Map<string, { name: string; gold: number; silver: number; bronze: number; points: number }>,
    key: string | undefined,
    rank: 1 | 2 | 3
  ) => {
    const clean = (key || '').trim();
    if (!clean) return;
    const prev = map.get(clean) ?? { name: clean, gold: 0, silver: 0, bronze: 0, points: 0 };
    if (rank === 1) {
      prev.gold += 1;
      prev.points += 5;
    } else if (rank === 2) {
      prev.silver += 1;
      prev.points += 3;
    } else {
      prev.bronze += 1;
      prev.points += 2;
    }
    map.set(clean, prev);
  };

  sorted.forEach((r) => {
    if (r.firstPlace.studentName) {
      addPoints(gpTally, r.firstPlace.panchayatName, 1);
      addPoints(schoolTally, r.firstPlace.schoolName, 1);
    }
    if (r.secondPlace.studentName) {
      addPoints(gpTally, r.secondPlace.panchayatName, 2);
      addPoints(schoolTally, r.secondPlace.schoolName, 2);
    }
    if (r.thirdPlace.studentName) {
      addPoints(gpTally, r.thirdPlace.panchayatName, 3);
      addPoints(schoolTally, r.thirdPlace.schoolName, 3);
    }
  });

  const gpRows = [...gpTally.values()]
    .sort((a, b) => b.points - a.points || b.gold - a.gold)
    .map((x, i) => [String(i + 1), cleanAscii(x.name), String(x.gold), String(x.silver), String(x.bronze), String(x.points)]);

  if (gpRows.length > 0) {
    doc.addPage();
    const y2 = drawVedicHeader(
      doc,
      config,
      'SUB-DIVISION CHAMPIONSHIP STANDINGS & MEDAL TALLY',
      'Official Championship Rankings — 4 Sub-Divisions & Participating Primary Schools',
      { logoDataUrl }
    );
    autoTable(doc, {
      startY: y2,
      margin: { left: 10, right: 10, top: 12, bottom: 16 },
      head: [['Rank', 'Sub-Division', 'Gold (1st - 5 pts)', 'Silver (2nd - 3 pts)', 'Bronze (3rd - 2 pts)', 'Total Points']],
      body: gpRows,
      theme: 'grid',
      headStyles: {
        font: 'times',
        fillColor: VEDIC_SAFFRON,
        textColor: [255, 252, 240],
        fontStyle: 'bold',
        fontSize: 9.2,
        lineColor: VEDIC_GOLD,
        lineWidth: 0.3,
      },
      bodyStyles: {
        font: 'times',
        fontSize: 8.8,
        textColor: VEDIC_INK,
        lineColor: VEDIC_GRID,
        lineWidth: 0.25,
      },
      alternateRowStyles: { fillColor: VEDIC_PARCHMENT },
      columnStyles: {
        0: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
        1: { fontStyle: 'bold', textColor: VEDIC_MAROON },
        2: { halign: 'center' },
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'center', fontStyle: 'bold', textColor: VEDIC_MAROON },
      },
    });
  }

  const schoolRows = [...schoolTally.values()]
    .sort((a, b) => b.points - a.points || b.gold - a.gold)
    .map((x, i) => [String(i + 1), cleanAscii(x.name), String(x.gold), String(x.silver), String(x.bronze), String(x.points)]);

  if (schoolRows.length > 0) {
    const startSchoolY = (doc.lastAutoTable?.finalY ?? 100) + 10;
    autoTable(doc, {
      startY: startSchoolY,
      margin: { left: 10, right: 10, top: 12, bottom: 16 },
      head: [['Rank', 'School Name', 'Gold (1st - 5 pts)', 'Silver (2nd - 3 pts)', 'Bronze (3rd - 2 pts)', 'Total Points']],
      body: schoolRows,
      theme: 'grid',
      headStyles: {
        font: 'times',
        fillColor: VEDIC_MAROON,
        textColor: [255, 250, 235],
        fontStyle: 'bold',
        fontSize: 8.8,
        lineColor: VEDIC_GOLD,
        lineWidth: 0.3,
      },
      bodyStyles: {
        font: 'times',
        fontSize: 8.3,
        textColor: VEDIC_INK,
        lineColor: VEDIC_GRID,
        lineWidth: 0.25,
      },
      alternateRowStyles: { fillColor: VEDIC_TINT },
      columnStyles: {
        0: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
        1: { fontStyle: 'bold', textColor: VEDIC_INK },
        2: { halign: 'center' },
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'center', fontStyle: 'bold', textColor: VEDIC_MAROON },
      },
    });
  }

  drawVedicDualDpscSignatures(doc, (doc.lastAutoTable?.finalY ?? 150) + 14);
  drawVedicFooters(doc, 'DPSC, North 24 Parganas Sports 2026 | Official Results & Championship Medal Tally');
  return saveAndReturnPdf(doc, 'DPSC-North-24-Parganas-2026-Final-Results-Medal-Tally.pdf');
}

// 9. Single-Click All Events Combined PDF (Master Index + Every Event x Gender Call / Judge Sheet in ONE PDF)
export async function generateAllEventsCombinedPdf(
  students: StudentEntry[],
  config: PortalConfig,
  options?: {
    panchayatFilter?: PanchayatId | 'ALL';
    groupFilter?: GroupCode | 'ALL';
    genderFilter?: 'ALL' | 'Boys' | 'Girls';
    categoryFilter?: EventCategoryFilter;
    sortOrder?: ParticipantSortOrder;
    includeEmptyEvents?: boolean;
    includeMasterIndex?: boolean;
    extraBlankRows?: number;
    blankOnly?: boolean;
    jumpAttempts?: 6 | 7 | 8;
    fieldEntries?: FieldEntryRecord[];
    fontStyle?: PdfFontStyle;
    sheetMode?: SheetMode;
  }
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const gpFilter = options?.panchayatFilter ?? 'ALL';
  const groupFilter = options?.groupFilter ?? 'ALL';
  const genderFilter = options?.genderFilter ?? 'ALL';
  const categoryFilter: EventCategoryFilter = options?.categoryFilter ?? 'ALL';
  const sortOrder: ParticipantSortOrder = options?.sortOrder ?? 'panchayat_alpha';
  const includeEmpty = options?.includeEmptyEvents ?? true;
  const includeMasterIndex = options?.includeMasterIndex ?? true;
  const extraBlankRows = options?.extraBlankRows ?? 0;
  const blankOnly = Boolean(options?.blankOnly);
  const jumpAttempts: 6 | 7 | 8 = options?.jumpAttempts ?? 8;
  const fontStyle: PdfFontStyle = options?.fontStyle ?? 'modern-athletic';
  const sheetMode: SheetMode = options?.sheetMode ?? 'judge';
  const theme = getPdfFontTheme(fontStyle);

  const filteredStudents = blankOnly
    ? []
    : gpFilter === 'ALL'
    ? students
    : students.filter((s) => s.panchayatId === gpFilter);
  const gpLabel = blankOnly
    ? 'Blank Template'
    : gpFilter === 'ALL'
    ? 'All 4 Sub-Divisions'
    : config.panchayats.find((p) => p.id === gpFilter)?.name || gpFilter;
  const sortLabel = getParticipantSortShortLabel(sortOrder);

  const activeEvents = [...config.events]
    .filter((e) => {
      if (!e.active) return false;
      if (groupFilter !== 'ALL' && e.groupCode !== groupFilter) return false;
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      return true;
    })
    .sort((a, b) => a.groupCode.localeCompare(b.groupCode) || a.scheduleTime.localeCompare(b.scheduleTime));

  const eventSheets: Array<{
    sl: number;
    eventId: string;
    eventName: string;
    groupCode: GroupCode;
    gender: 'Boys' | 'Girls';
    scheduleTime: string;
    groundArea: string;
    entrants: StudentEntry[];
  }> = [];

  let slotCounter = 1;
  activeEvents.forEach((ev) => {
    const rawGenders: Array<'Boys' | 'Girls'> =
      ev.gender === 'Both' ? ['Boys', 'Girls'] : [ev.gender];
    const genders =
      genderFilter === 'ALL' ? rawGenders : rawGenders.filter((g) => g === genderFilter);

    genders.forEach((gender) => {
      const entrants = blankOnly
        ? []
        : filteredStudents
            .filter((s) => s.groupCode === ev.groupCode && s.gender === gender && s.eventIds.includes(ev.id))
            .sort((a, b) => sortStudentsByOrder(a, b, sortOrder));
      if (blankOnly || includeEmpty || entrants.length > 0) {
        eventSheets.push({
          sl: slotCounter++,
          eventId: ev.id,
          eventName: ev.name,
          groupCode: ev.groupCode,
          gender,
          scheduleTime: ev.scheduleTime,
          groundArea: ev.groundArea,
          entrants,
        });
      }
    });
  });

  if (eventSheets.length === 0) return null;

  let hasStartedPages = false;

  // Optional Page 1: Master Events Index & Entrants Summary with Stylish Logo + QR Banner
  if (includeMasterIndex) {
    const totalEntries = eventSheets.reduce((sum, s) => sum + s.entrants.length, 0);
    const indexQrCode = `N24P-PACK-${sheetMode === 'call' ? 'CALL' : 'JDG'}-${gpFilter === 'ALL' ? 'ALL' : gpFilter.toUpperCase()}`.slice(0, 22);
    const filterSummaryParts: string[] = [];
    if (groupFilter !== 'ALL') filterSummaryParts.push(`Grp ${groupFilter}`);
    if (genderFilter !== 'ALL') filterSummaryParts.push(genderFilter);
    if (categoryFilter !== 'ALL') filterSummaryParts.push(categoryFilter);
    const scopeSummary = filterSummaryParts.length > 0 ? `${gpLabel} (${filterSummaryParts.join(' · ')})` : gpLabel;

    const indexBannerDataUrl = await renderStylishHeaderBannerDataUrl({
      config,
      theme,
      badgeText: sheetMode === 'call' ? 'ALL EVENTS CALL SHEETS PACK' : 'ALL EVENTS JUDGE SHEETS PACK',
      mainTitle:
        sheetMode === 'call'
          ? 'MASTER INDEX  -  CALL ROOM & MARSHALLING SHEETS'
          : 'MASTER INDEX  -  JUDGE MARKING & RESULT SHEETS',
      metaItems: [
        { label: 'Scope & Filter', value: scopeSummary },
        { label: 'Event Categories', value: `${eventSheets.length} Sheets` },
        { label: 'Total Entries', value: blankOnly ? 'Blank Templates' : `${totalEntries} (${filteredStudents.length} Athletes)` },
        { label: 'Arrangement', value: `${sortLabel} | ${theme.label}` },
      ],
      qrPayload: `GEC2026|TYPE:MASTER_PACK_${sheetMode.toUpperCase()}|CODE:${indexQrCode}|SCOPE:${scopeSummary}|SORT:${sortLabel}|SHEETS:${eventSheets.length}|ATHLETES:${filteredStudents.length}|CIRCLE:${config.circleName}`,
      qrCodeLabel: indexQrCode,
    });

    const drawIndexBanner = () => {
      if (indexBannerDataUrl) {
        doc.addImage(indexBannerDataUrl, 'PNG', 8, 5, 281, 39);
      }
    };

    const indexRows = eventSheets.map((s) => [
      String(s.sl),
      `Group ${s.groupCode}`,
      s.gender,
      cleanAscii(s.eventName),
      cleanAscii(s.scheduleTime),
      cleanAscii(s.groundArea),
      blankOnly ? 'Blank' : String(s.entrants.length),
    ]);
    indexRows.push([
      '',
      'TOTAL',
      `${eventSheets.length} Sheets`,
      `Arranged by: ${sortLabel}`,
      '',
      '',
      blankOnly ? 'Blank' : String(totalEntries),
    ]);

    autoTable(doc, {
      startY: 47,
      margin: { top: 47, left: 8, right: 8, bottom: 16 },
      didDrawPage: drawIndexBanner,
      head: [['SL', 'Group', 'Category', 'Event Name', 'Schedule', 'Ground Area', 'Entrants']],
      body: indexRows.length > 1 ? indexRows : [['-', '-', '-', 'No matching event sheets found', '-', '-', '0']],
      theme: 'grid',
      styles: {
        font: theme.pdfTableFont,
        lineColor: theme.borderRgb,
        lineWidth: 0.22,
      },
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: [255, 255, 255],
        font: theme.pdfTableFont,
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: {
        font: theme.pdfTableFont,
        fontSize: 7.4,
        textColor: INK_DARK,
        cellPadding: 1.6,
      },
      alternateRowStyles: { fillColor: theme.tintRgb },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { halign: 'center', cellWidth: 24, fontStyle: 'bold', textColor: theme.primaryRgb },
        2: { halign: 'center', cellWidth: 22 },
        6: { halign: 'center', fontStyle: 'bold', cellWidth: 22, textColor: theme.accentRgb },
      },
    });
    hasStartedPages = true;
  }

  // Dedicated Stylish Logo + QR Sheet per Event x Gender
  for (const sheet of eventSheets) {
    if (hasStartedPages) doc.addPage();
    hasStartedPages = true;
    await renderEventCallSheetPage(doc, config, {
      headerTitle: `#${sheet.sl} ${sheet.eventName.toUpperCase()}  -  GROUP ${sheet.groupCode} (${sheet.gender.toUpperCase()})`,
      eventId: sheet.eventId,
      eventName: sheet.eventName,
      groupCode: sheet.groupCode,
      gender: sheet.gender,
      scheduleTime: sheet.scheduleTime,
      groundArea: sheet.groundArea,
      entrants: sheet.entrants,
      jumpAttempts,
      fieldEntries: blankOnly ? undefined : options?.fieldEntries,
      fontStyle,
      sheetMode,
      scopeLabel: gpFilter === 'ALL' ? 'All 4 Sub-Divisions' : gpLabel,
      sheetIndex: sheet.sl,
      sortOrder,
      extraBlankRows,
      blankOnly,
    });
  }

  const packTypeLabel = sheetMode === 'call' ? 'All Events Call Room Pack' : 'All Events Judge Marking Pack';
  drawStylishFooters(
    doc,
    `DPSC, North 24 Parganas Sports 2026 | ${packTypeLabel} (${gpLabel} · ${sortLabel})`,
    theme
  );
  const suffixParts = [
    gpFilter === 'ALL' ? 'ALL-SUBDIVS' : gpFilter.toUpperCase(),
    groupFilter !== 'ALL' ? `GRP-${groupFilter}` : null,
    genderFilter !== 'ALL' ? genderFilter.toUpperCase() : null,
    categoryFilter !== 'ALL' ? categoryFilter.replace(/[^A-Z0-9]+/gi, '-').toUpperCase() : null,
    blankOnly ? 'BLANK' : null,
  ].filter(Boolean);
  const modeSuffix = sheetMode === 'call' ? 'CALL-SHEETS' : 'JUDGE-SHEETS';
  return saveAndReturnPdf(
    doc,
    `DPSC-North-24-Parganas-2026-${modeSuffix}-${suffixParts.join('-')}-${fontStyle}.pdf`
  );
}

// 10. Circle Sports QR Coupons PDF (Tea & Snacks, Lunch, Guest & Judges — 8 per A4 Portrait Page)
export type CouponCategory = 'STUDENT' | 'TEACHER' | 'GUEST' | 'JUDGE';
export type CouponMealKind = 'TEA_SNACKS' | 'LUNCH' | 'VIP_BOTH' | 'CUSTOM';

export interface CouponItem {
  serialNo: string;
  category: CouponCategory;
  mealKind?: CouponMealKind;
  couponTitleOverride?: string;
  badgeLabel?: string;
  holderName?: string;
  subInfo?: string;
  panchayatName?: string;
  qrPayload: string;
}

function getCouponPalette(
  category: CouponCategory,
  mealKind?: CouponMealKind
): {
  header: [number, number, number];
  tint: [number, number, number];
  border: [number, number, number];
  badgeBg: [number, number, number];
  badgeText: [number, number, number];
} {
  if (category === 'GUEST') {
    return {
      header: [30, 58, 138], // Royal Navy
      tint: [239, 246, 255],
      border: [75, 110, 195],
      badgeBg: [253, 224, 71],
      badgeText: [23, 37, 84],
    };
  }
  if (category === 'JUDGE') {
    return {
      header: [153, 27, 27], // Deep Crimson
      tint: [254, 242, 242],
      border: [185, 68, 68],
      badgeBg: [253, 224, 71],
      badgeText: [69, 10, 10],
    };
  }
  if (mealKind === 'TEA_SNACKS') {
    return {
      header: [15, 118, 110], // Deep Teal (Tea & Snacks — Teachers Only)
      tint: [240, 253, 250],
      border: [38, 145, 135],
      badgeBg: [254, 240, 138],
      badgeText: [19, 78, 74],
    };
  }
  if (category === 'TEACHER' && mealKind === 'LUNCH') {
    return {
      header: [21, 94, 58], // Forest Green (Lunch — Teachers)
      tint: [240, 253, 244],
      border: [44, 132, 85],
      badgeBg: [253, 224, 71],
      badgeText: [20, 58, 38],
    };
  }
  if (category === 'STUDENT') {
    return {
      header: SAFFRON,
      tint: OCHRE_TINT,
      border: [190, 100, 48],
      badgeBg: [252, 211, 77],
      badgeText: INK_DARK,
    };
  }
  return {
    header: OCHRE_DEEP,
    tint: WARM_GRAY,
    border: [160, 115, 80],
    badgeBg: [252, 211, 77],
    badgeText: INK_DARK,
  };
}

export async function generateCouponsPdf(
  items: CouponItem[],
  config: PortalConfig,
  options: {
    couponTitle: string;
    validDate: string;
    filename?: string;
  }
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 8;
  const marginY = 8;
  const gapX = 6;
  const gapY = 5.5;
  const cols = 2;
  const rows = 4;
  const perPage = cols * rows;
  const cardW = (pageW - marginX * 2 - gapX) / cols; // ~94mm
  const cardH = (pageH - marginY * 2 - gapY * (rows - 1) - 6) / rows; // ~64.5mm

  if (items.length === 0) {
    drawOfficialHeader(doc, config, 'COUPON GENERATOR', 'No coupons configured to generate.');
    return saveAndReturnPdf(doc, options.filename || 'DPSC-North-24-Parganas-2026-Coupons.pdf');
  }

  // Pre-generate crisp QR PNG Data URLs in batches
  const qrImages: string[] = [];
  for (const item of items) {
    const dataUrl = await QRCode.toDataURL(item.qrPayload, {
      width: 200,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#291507', light: '#FFFFFF' },
    });
    qrImages.push(dataUrl);
  }

  items.forEach((item, index) => {
    if (index > 0 && index % perPage === 0) {
      doc.addPage();
    }
    const slot = index % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const palette = getCouponPalette(item.category, item.mealKind);
    const headerColor = palette.header;
    const tintColor = palette.tint;
    const cardTitle = (item.couponTitleOverride || options.couponTitle).toUpperCase();

    // Dashed outer cut border
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([2, 1.5], 0);
    doc.roundedRect(x, y, cardW, cardH, 2, 2);
    doc.setLineDashPattern([], 0);

    // Header band
    doc.setFillColor(...headerColor);
    doc.rect(x + 0.5, y + 0.5, cardW - 1, 11.8, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.text(cleanAscii(config.circleName.toUpperCase() + ' SPORTS 2026'), x + 3, y + 5.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.text(cleanAscii(cardTitle), x + 3, y + 9.7, { maxWidth: cardW - 28 });

    // Category badge on top-right of header
    const badgeLabel = item.badgeLabel || item.category;
    const badgeW = Math.max(19.5, Math.min(24, badgeLabel.length * 2.1 + 5));
    doc.setFillColor(...palette.badgeBg);
    doc.roundedRect(x + cardW - badgeW - 2.5, y + 2.5, badgeW, 7.2, 1.2, 1.2, 'F');
    doc.setTextColor(...palette.badgeText);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(cleanAscii(badgeLabel), x + cardW - badgeW / 2 - 2.5, y + 7.2, { align: 'center' });

    // Serial Number highlight bar
    doc.setFillColor(...tintColor);
    doc.rect(x + 2.5, y + 14.2, cardW - 34, 7.3, 'F');
    doc.setDrawColor(...headerColor);
    doc.setLineWidth(0.25);
    doc.rect(x + 2.5, y + 14.2, cardW - 34, 7.3);

    doc.setTextColor(...headerColor);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.text(cleanAscii(`SL: ${item.serialNo}`), x + 4.2, y + 19.1);

    // Holder Details (left side)
    const textMaxW = cardW - 36;
    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);

    const blankNameLabel =
      item.category === 'STUDENT'
        ? 'Student Name: ________________'
        : item.category === 'GUEST'
        ? 'Guest Name: __________________'
        : item.category === 'JUDGE'
        ? 'Judge Name: __________________'
        : 'Teacher Name: ________________';

    const blankSubLabel =
      item.category === 'STUDENT'
        ? 'School / Chest No.: __________'
        : item.category === 'GUEST'
        ? 'Designation / Org: ___________'
        : item.category === 'JUDGE'
        ? 'Event / Judge Desk: __________'
        : 'School / Designation: ________';

    const blankThirdLabel =
      item.category === 'STUDENT'
        ? 'Sub-Division: ________________'
        : item.category === 'GUEST'
        ? 'Status: Invited Guest / VIP'
        : item.category === 'JUDGE'
        ? 'School / Unit: _______________'
        : 'Sub-Div / Duty: ______________';

    const nameText = item.holderName ? cleanAscii(item.holderName) : blankNameLabel;
    doc.text(nameText, x + 3, y + 27.6, { maxWidth: textMaxW });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    const subText = item.subInfo ? cleanAscii(item.subInfo) : blankSubLabel;
    doc.text(subText, x + 3, y + 34.2, { maxWidth: textMaxW });

    let thirdText = blankThirdLabel;
    if (item.panchayatName) {
      const cleanedThird = cleanAscii(item.panchayatName);
      if (item.category === 'GUEST' || item.category === 'JUDGE' || cleanedThird.includes(':')) {
        thirdText = cleanedThird;
      } else {
        thirdText = `Sub-Div: ${cleanedThird}`;
      }
    }
    doc.text(thirdText, x + 3, y + 40.6, { maxWidth: textMaxW });

    doc.setFontSize(6.4);
    doc.setTextColor(110, 72, 43);
    doc.text(cleanAscii(`Date: ${options.validDate}`), x + 3, y + 47.4, { maxWidth: textMaxW });
    doc.text(cleanAscii(`Venue: ${config.venue}`), x + 3, y + 51.6, { maxWidth: textMaxW });

    // Bottom signature line on left
    doc.setDrawColor(160, 130, 100);
    doc.setLineWidth(0.25);
    doc.line(x + 3, y + cardH - 6.5, x + 44, y + cardH - 6.5);
    doc.setFontSize(5.9);
    doc.setTextColor(110, 72, 43);
    doc.text('Issued By / Committee Sign', x + 3, y + cardH - 2.8);

    // Right side QR Code box
    const qrSize = 26.5;
    const qrX = x + cardW - qrSize - 3;
    const qrY = y + 15;
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.3);
    doc.rect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6);
    doc.addImage(qrImages[index], 'PNG', qrX, qrY, qrSize, qrSize);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(...headerColor);
    doc.text('SCAN QR TO VERIFY', qrX + qrSize / 2, qrY + qrSize + 4.1, { align: 'center' });
    doc.setFont('courier', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(...INK_DARK);
    doc.text(cleanAscii(item.serialNo), qrX + qrSize / 2, qrY + qrSize + 7.5, { align: 'center' });
  });

  drawFooters(
    doc,
    `DPSC, North 24 Parganas Sports 2026 | ${options.couponTitle} | Total Coupons: ${items.length} (${items[0]?.serialNo} to ${items[items.length - 1]?.serialNo})`
  );
  return saveAndReturnPdf(
    doc,
    options.filename || `DPSC-North-24-Parganas-2026-Coupons-${items.length}.pdf`
  );
}

export type CompactCouponKind =
  | 'COFFEE_TEACHER'
  | 'COFFEE_GUEST'
  | 'LUNCH_STUDENT'
  | 'LUNCH_TEACHER';

export interface CompactCouponItem {
  serialNo: string;
  kind: CompactCouponKind;
  qrPayload: string;
}

export interface CompactCouponGridLayout {
  perPage: number;
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  gapX: number;
  gapY: number;
  marginX: number;
  marginTop: number;
  pageW: number;
  pageH: number;
}

export const MIN_COMPACT_COUPONS_PER_PAGE = 9;
export const MAX_COMPACT_COUPONS_PER_PAGE = 40;

export function clampCompactCouponsPerPage(value: number): number {
  if (!Number.isFinite(value)) return 16;
  return Math.min(
    MAX_COMPACT_COUPONS_PER_PAGE,
    Math.max(MIN_COMPACT_COUPONS_PER_PAGE, Math.round(value))
  );
}

/**
 * Computes an optimal A4 Landscape (297mm x 210mm) coupon grid for any density from 9 to 40 per page.
 * Keeps every card wide enough for Logo + Meal Heading + Serial + Date + Venue alongside a crisp scannable QR code.
 */
export function computeCompactCouponGrid(requestedPerPage: number): CompactCouponGridLayout {
  const perPage = clampCompactCouponsPerPage(requestedPerPage);
  const pageW = 297;
  const pageH = 210;
  const marginX = 5.5;
  const marginTop = 5.5;
  const marginBottom = 8.5;
  const usableW = pageW - marginX * 2; // 286mm
  const usableH = pageH - marginTop - marginBottom; // 196mm

  let best: (CompactCouponGridLayout & { score: number }) | null = null;

  for (const cols of [3, 4, 5, 6]) {
    const rows = Math.ceil(perPage / cols);
    const gapX = cols >= 6 ? 1.8 : cols === 5 ? 2.0 : cols === 4 ? 2.6 : 3.4;
    const gapY = rows >= 8 ? 1.7 : rows >= 6 ? 2.1 : rows >= 4 ? 2.6 : 3.4;

    const cardW = (usableW - gapX * (cols - 1)) / cols;
    const cardH = (usableH - gapY * (rows - 1)) / rows;

    if (cardW < 44 || cardH < 22) continue;

    const aspect = cardW / cardH;
    const wasteRatio = (cols * rows - perPage) / (cols * rows);
    const isExact = cols * rows === perPage;

    // Prefer horizontal ticket aspect (~1.5 - 2.45), minimal empty slots, and comfortable width
    const aspectPenalty = Math.abs(aspect - 1.88) * 2.8;
    const wastePenalty = wasteRatio * 12.0;
    const narrowPenalty = cardW < 50 ? (50 - cardW) * 0.45 : 0;
    const exactBonus = isExact ? -1.4 : 0;
    const score = aspectPenalty + wastePenalty + narrowPenalty + exactBonus;

    if (!best || score < best.score) {
      best = {
        perPage,
        cols,
        rows,
        cardW,
        cardH,
        gapX,
        gapY,
        marginX,
        marginTop,
        pageW,
        pageH,
        score,
      };
    }
  }

  if (best) {
    const { score: _ignored, ...layout } = best;
    return layout;
  }

  // Safe fallback (5x8 = 40)
  const cols = 5;
  const rows = 8;
  const gapX = 2.0;
  const gapY = 1.7;
  return {
    perPage,
    cols,
    rows,
    cardW: (usableW - gapX * (cols - 1)) / cols,
    cardH: (usableH - gapY * (rows - 1)) / rows,
    gapX,
    gapY,
    marginX,
    marginTop,
    pageW,
    pageH,
  };
}

let cachedCircularLogoDataUrl: string | null | undefined;

async function getCircularLogoBadgeDataUrl(): Promise<string | null> {
  if (cachedCircularLogoDataUrl !== undefined) return cachedCircularLogoDataUrl;
  const img = await loadOfficialLogoImage();
  if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) {
    cachedCircularLogoDataUrl = null;
    return null;
  }

  const size = 180;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedCircularLogoDataUrl = null;
    return null;
  }

  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2 - 4;

  // Clean white circular medallion with subtle gold trim
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  // Clip inner circle and draw official Circle Sports logo centered
  const innerR = outerR - 8;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.clip();

  const pad = 12;
  const maxDim = innerR * 2 - pad;
  const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight);
  const drawW = img.naturalWidth * ratio;
  const drawH = img.naturalHeight * ratio;
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();

  cachedCircularLogoDataUrl = canvas.toDataURL('image/png');
  return cachedCircularLogoDataUrl;
}

interface CompactCouponStyle {
  mealHeading: string;
  audienceTag: string;
  headerBg: [number, number, number];
  accentGold: [number, number, number];
  badgeText: [number, number, number];
  cardTint: [number, number, number];
  borderRgb: [number, number, number];
  serialBg: [number, number, number];
  serialText: [number, number, number];
  qrDarkHex: string;
}

function getCompactCouponStyle(kind: CompactCouponKind): CompactCouponStyle {
  switch (kind) {
    case 'COFFEE_TEACHER':
      return {
        mealHeading: 'COFFEE COUPON',
        audienceTag: 'TEACHER',
        headerBg: [92, 44, 22], // Rich Roasted Espresso #5C2C16
        accentGold: [253, 224, 71], // Warm Gold #FDE047
        badgeText: [74, 30, 12],
        cardTint: [253, 247, 240], // Warm Latte Cream
        borderRgb: [168, 108, 72],
        serialBg: [243, 227, 211],
        serialText: [74, 30, 12],
        qrDarkHex: '#3B1A0A',
      };
    case 'COFFEE_GUEST':
      return {
        mealHeading: 'COFFEE COUPON',
        audienceTag: 'GUEST',
        headerBg: [30, 58, 138], // Royal Velvet Navy #1E3A8A
        accentGold: [253, 224, 71], // Ceremonial Gold
        badgeText: [23, 37, 84],
        cardTint: [240, 245, 255], // Crisp Ice Tint
        borderRgb: [86, 118, 196],
        serialBg: [219, 234, 254],
        serialText: [23, 37, 84],
        qrDarkHex: '#172554',
      };
    case 'LUNCH_TEACHER':
      return {
        mealHeading: 'LUNCH COUPON',
        audienceTag: 'TEACHER',
        headerBg: [20, 83, 45], // Deep Forest Emerald #14532D
        accentGold: [254, 240, 138], // Champagne Gold
        badgeText: [14, 62, 34],
        cardTint: [240, 253, 244], // Mint Cream
        borderRgb: [58, 148, 96],
        serialBg: [220, 252, 231],
        serialText: [14, 62, 34],
        qrDarkHex: '#14532D',
      };
    case 'LUNCH_STUDENT':
    default:
      return {
        mealHeading: 'LUNCH COUPON',
        audienceTag: 'STUDENT',
        headerBg: [194, 65, 12], // Vibrant Gerua Saffron #C2410C
        accentGold: [254, 240, 138], // Warm Marigold
        badgeText: [124, 34, 8],
        cardTint: [255, 247, 237], // Saffron Cream
        borderRgb: [224, 128, 58],
        serialBg: [255, 237, 213],
        serialText: [124, 34, 8],
        qrDarkHex: '#7C2D12',
      };
  }
}

/**
 * Generates clean, nameless, attractive Coffee (Teachers & Guests) and Lunch (Students & Teachers) QR Coupons.
 * Strictly displays Circle Sports Logo, Meal Type, Audience Badge, Unique Serial Number, Unique QR Code, Date, and Venue —
 * with ZERO name, school, or write-in lines. Supports 9 to 40 coupons per single A4 page.
 */
export async function generateCompactCouponsPdf(
  items: CompactCouponItem[],
  config: PortalConfig,
  options: {
    validDate: string;
    venue?: string;
    couponsPerPage: number;
    filename?: string;
  }
): Promise<{ filename: string; base64: string }> {
  const layout = computeCompactCouponGrid(options.couponsPerPage);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoBadgeUrl = await getCircularLogoBadgeDataUrl();

  const dateText = cleanAscii(options.validDate || config.eventDates || '03rd December 2026');
  const venueText = cleanAscii(options.venue || config.venue || 'Barasat District Stadium, North 24 Parganas');

  // Pre-render unique high-contrast QR codes
  const qrImages = await Promise.all(
    items.map((item) => {
      const style = getCompactCouponStyle(item.kind);
      return QRCode.toDataURL(item.qrPayload, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: style.qrDarkHex, light: '#FFFFFF' },
      });
    })
  );

  const { perPage, cols, cardW, cardH, gapX, gapY, marginX, marginTop } = layout;

  // Dynamic proportional scale factor relative to card height & width
  const isVeryCompact = cardH < 25.5;
  const isCompact = cardH < 33;
  const isSpacious = cardH >= 44;

  const headerH = Math.max(5.8, Math.min(13.8, cardH * 0.245));
  const padX = Math.max(1.5, Math.min(3.0, cardW * 0.032));
  const bodyTop = headerH + 0.7; // includes gold accent hairline
  const bodyH = cardH - bodyTop;

  // QR square size: scannable at every density (min ~13.8mm at 40/page, up to ~33mm at 9/page)
  const qrCaptionReserve = isCompact ? 0 : 3.2;
  const maxQrByHeight = bodyH - (isVeryCompact ? 2.4 : 4.2) - qrCaptionReserve;
  const maxQrByWidth = cardW * (cardW < 50 ? 0.36 : 0.34);
  const qrSize = Math.max(12.8, Math.min(34, Math.min(maxQrByHeight, maxQrByWidth)));

  items.forEach((item, index) => {
    const slot = index % perPage;
    if (index > 0 && slot === 0) {
      doc.addPage();
    }

    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginTop + row * (cardH + gapY);

    const style = getCompactCouponStyle(item.kind);

    // 1. Subtle dashed outer scissor cut guide
    doc.setDrawColor(180, 168, 156);
    doc.setLineWidth(0.18);
    doc.setLineDashPattern([1.2, 1.0], 0);
    doc.rect(x - 0.35, y - 0.35, cardW + 0.7, cardH + 0.7);
    doc.setLineDashPattern([], 0);

    // 2. Main card body with soft pastel tint & rounded border
    const cornerR = isCompact ? 1.4 : 2.2;
    doc.setFillColor(...style.cardTint);
    doc.setDrawColor(...style.borderRgb);
    doc.setLineWidth(isCompact ? 0.32 : 0.45);
    doc.roundedRect(x, y, cardW, cardH, cornerR, cornerR, 'FD');

    // Subtle left vertical accent bar inside body
    doc.setFillColor(...style.headerBg);
    doc.rect(x + 0.3, y + headerH, isCompact ? 0.75 : 1.1, cardH - headerH - 0.4, 'F');

    // 3. Rich color-coded header band
    doc.setFillColor(...style.headerBg);
    doc.roundedRect(x, y, cardW, headerH, cornerR, cornerR, 'F');
    // Square off bottom edge of header band cleanly
    doc.rect(x, y + headerH - cornerR, cardW, cornerR, 'F');

    // Thin gold accent ribbon below header
    doc.setFillColor(...style.accentGold);
    doc.rect(x + 0.15, y + headerH, cardW - 0.3, isCompact ? 0.55 : 0.75, 'F');

    // 4. Small Circle Sports Logo medallion on left of header
    const logoSize = Math.max(4.4, Math.min(10.8, headerH - 1.1));
    const logoX = x + padX;
    const logoY = y + (headerH - logoSize) / 2;
    if (logoBadgeUrl) {
      doc.addImage(logoBadgeUrl, 'PNG', logoX, logoY, logoSize, logoSize);
    } else {
      doc.setFillColor(255, 255, 255);
      doc.circle(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(Math.max(3.5, logoSize * 0.55));
      doc.setTextColor(...style.headerBg);
      doc.text('DPSC', logoX + logoSize / 2, logoY + logoSize / 2 + 0.7, { align: 'center' });
    }

    // 5. Right audience pill inside header (TEACHER / GUEST / STUDENT)
    const badgeFontSize = isVeryCompact ? 4.3 : isCompact ? 5.0 : isSpacious ? 7.2 : 5.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(badgeFontSize);
    const badgeW = Math.max(
      doc.getTextWidth(style.audienceTag) + (isCompact ? 2.4 : 3.8),
      isCompact ? 11.5 : 16.5
    );
    const badgeH = Math.max(3.4, Math.min(6.2, headerH * 0.54));
    const badgeX = x + cardW - padX - badgeW;
    const badgeY = y + (headerH - badgeH) / 2;

    doc.setFillColor(...style.accentGold);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.0, 1.0, 'F');
    doc.setTextColor(...style.badgeText);
    doc.text(style.audienceTag, badgeX + badgeW / 2, badgeY + badgeH * 0.7, { align: 'center' });

    // 6. Header Title & Circle Sports Eyebrow
    const headerTextX = logoX + logoSize + (isCompact ? 1.3 : 2.1);
    const headerTextMaxW = Math.max(12, badgeX - headerTextX - 1.2);
    const eyebrowSize = isVeryCompact ? 3.4 : isCompact ? 4.0 : isSpacious ? 5.8 : 4.7;
    const titleSize = isVeryCompact ? 5.8 : isCompact ? 7.0 : isSpacious ? 11.0 : 8.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(eyebrowSize);
    doc.setTextColor(254, 243, 199);
    const eyebrowText =
      headerTextMaxW < 26 ? 'DPSC NORTH 24 PGS 2026' : 'DPSC NORTH 24 PARGANAS SPORTS 2026';
    doc.text(eyebrowText, headerTextX, y + headerH * 0.38, { maxWidth: headerTextMaxW });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleSize);
    doc.setTextColor(255, 255, 255);
    doc.text(style.mealHeading, headerTextX, y + headerH * 0.83, { maxWidth: headerTextMaxW });

    // 7. Right Body: Crisp Framed Unique QR Code
    const qrX = x + cardW - padX - qrSize;
    const qrBlockH = qrSize + (qrCaptionReserve > 0 ? qrCaptionReserve : 0);
    const qrY = y + bodyTop + Math.max(1.0, (bodyH - qrBlockH) / 2);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...style.borderRgb);
    doc.setLineWidth(0.25);
    const qrFramePad = isCompact ? 0.5 : 0.8;
    doc.roundedRect(
      qrX - qrFramePad,
      qrY - qrFramePad,
      qrSize + qrFramePad * 2,
      qrSize + qrFramePad * 2,
      0.9,
      0.9,
      'FD'
    );
    doc.addImage(qrImages[index], 'PNG', qrX, qrY, qrSize, qrSize);

    if (qrCaptionReserve > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isSpacious ? 5.4 : 4.5);
      doc.setTextColor(...style.headerBg);
      doc.text('SCAN QR TO VERIFY', qrX + qrSize / 2, qrY + qrSize + qrFramePad + 2.2, {
        align: 'center',
      });
    }

    // 8. Left Body: Strictly Unique Serial Number + Date + Venue (NO Name / School / Blank Lines)
    const infoX = x + padX + (isCompact ? 0.8 : 1.2);
    const infoMaxW = Math.max(16, qrX - qrFramePad - infoX - (isCompact ? 1.5 : 2.4));

    const serialFontSize = isVeryCompact ? 4.8 : isCompact ? 5.8 : isSpacious ? 8.8 : 6.9;
    const serialBoxH = isVeryCompact ? 3.9 : isCompact ? 4.8 : isSpacious ? 7.6 : 5.8;
    const serialBoxY = y + bodyTop + (isVeryCompact ? 1.3 : isCompact ? 2.0 : isSpacious ? 4.2 : 2.8);

    // Highlighted Serial Number Pill
    doc.setFillColor(...style.serialBg);
    doc.setDrawColor(...style.borderRgb);
    doc.setLineWidth(0.22);
    doc.roundedRect(infoX, serialBoxY, infoMaxW, serialBoxH, 0.9, 0.9, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(serialFontSize);
    doc.setTextColor(...style.serialText);
    const serialLabel = `SL: ${cleanAscii(item.serialNo)}`;
    doc.text(serialLabel, infoX + 1.2, serialBoxY + serialBoxH * 0.69, {
      maxWidth: infoMaxW - 2.2,
    });

    // Date & Venue metadata
    const metaFontSize = isVeryCompact ? 4.5 : isCompact ? 5.4 : isSpacious ? 7.8 : 6.3;
    const lineStep = isVeryCompact ? 2.0 : isCompact ? 2.5 : isSpacious ? 3.8 : 3.0;

    let cursorY = serialBoxY + serialBoxH + (isVeryCompact ? 2.4 : isCompact ? 3.3 : isSpacious ? 6.2 : 4.2);

    // Date Row
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(metaFontSize);
    doc.setTextColor(...style.headerBg);
    const datePrefix = 'DATE: ';
    const datePrefixW = doc.getTextWidth(datePrefix);
    doc.text(datePrefix, infoX, cursorY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK_DARK);
    const dateLines = doc.splitTextToSize(dateText, Math.max(10, infoMaxW - datePrefixW)) as string[];
    doc.text(dateLines[0] || dateText, infoX + datePrefixW, cursorY);

    cursorY += lineStep + (isVeryCompact ? 0.5 : isCompact ? 0.8 : isSpacious ? 2.0 : 1.2);

    // Venue Row (cleanly wrapped up to 2 lines so it never overflows the card bottom)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(metaFontSize);
    doc.setTextColor(...style.headerBg);
    const venuePrefix = 'VENUE: ';
    const venuePrefixW = doc.getTextWidth(venuePrefix);
    doc.text(venuePrefix, infoX, cursorY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(68, 42, 24);
    const firstLineMaxW = Math.max(10, infoMaxW - venuePrefixW);
    const venueWords = venueText.split(/\s+/).filter(Boolean);
    let venueLine1 = '';
    let venueRestIdx = venueWords.length;
    for (let wIdx = 0; wIdx < venueWords.length; wIdx++) {
      const candidate = venueLine1 ? `${venueLine1} ${venueWords[wIdx]}` : venueWords[wIdx];
      if (doc.getTextWidth(candidate) <= firstLineMaxW || wIdx === 0) {
        venueLine1 = candidate;
      } else {
        venueRestIdx = wIdx;
        break;
      }
    }
    doc.text(venueLine1, infoX + venuePrefixW, cursorY, { maxWidth: firstLineMaxW });

    if (venueRestIdx < venueWords.length) {
      const restText = venueWords.slice(venueRestIdx).join(' ');
      const restLines = doc.splitTextToSize(restText, infoMaxW) as string[];
      const maxBottomY = y + cardH - (isSpacious ? 7.2 : 1.6);
      const nextY = cursorY + lineStep;
      if (nextY <= maxBottomY && restLines[0]) {
        doc.text(restLines[0], infoX, nextY, { maxWidth: infoMaxW });
        if (restLines[1] && nextY + lineStep <= maxBottomY) {
          doc.text(restLines[1], infoX, nextY + lineStep, { maxWidth: infoMaxW });
        }
      }
    }

    // Subtle decorative footer strip on medium/spacious cards (still zero name/write-in fields)
    if (cardH >= 34) {
      const footerY = y + cardH - (isSpacious ? 4.4 : 2.8);
      doc.setDrawColor(...style.borderRgb);
      doc.setLineWidth(0.18);
      doc.line(infoX, footerY - (isSpacious ? 2.6 : 1.9), infoX + infoMaxW, footerY - (isSpacious ? 2.6 : 1.9));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isSpacious ? 5.6 : 4.5);
      doc.setTextColor(...style.headerBg);
      doc.text('OFFICIAL CIRCLE SPORTS PASS  |  SINGLE SERVING', infoX, footerY, {
        maxWidth: infoMaxW,
      });
    }
  });

  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  drawFooters(
    doc,
    `DPSC, North 24 Parganas Sports 2026 | Nameless QR Coupon Sheet (${perPage}/A4 Page · ${layout.cols}x${layout.rows}) | Total: ${items.length} Coupons · ${totalPages} Page(s)`
  );

  return saveAndReturnPdf(
    doc,
    options.filename || `DPSC-North-24-Parganas-2026-QR-Coupons-${perPage}perPage-${items.length}.pdf`
  );
}

