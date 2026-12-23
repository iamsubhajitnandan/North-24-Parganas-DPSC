import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import {
  getPdfFontTheme,
  OFFICIAL_MEET_LOGO_PATH,
  type PdfFontStyle,
  type PdfFontTheme,
} from './pdfExport';
import type { PortalConfig } from '../types/sports';

export type AttendanceSportsType = 'circle' | 'anchal';
export type AttendanceSheetKind = 'arrival' | 'departure';

export const CIRCLE_SPORTS_DEFAULTS = {
  date: '03rd December 2026',
  venue: 'Barasat District Stadium, North 24 Parganas',
} as const;

export const DPSC_MEMO_ORDER_TEXT =
  'As per the order issued by the Chairman, District Primary School Council, North 24 Parganas, vide Memo No. 7402/Sports dated 26/11/2026, this attendance sheet must be submitted to the District Primary School Council (DPSC), North 24 Parganas.';

export interface ManualAttendanceRow {
  teacherName: string;
  designation: string;
  schoolName: string;
}

export interface ManualAttendanceSheetParams {
  sportsType: AttendanceSportsType;
  sheetKind: AttendanceSheetKind;
  eventDate: string;
  venue: string;
  anchalId: string;
  anchalName: string;
  schoolNames: string[];
  convenorName?: string;
  rows: ManualAttendanceRow[];
  blankRowsCount: number;
  pageBreakPerSchool?: boolean;
  fontStyle?: PdfFontStyle;
  config: PortalConfig;
}

type AutoTableDoc = jsPDF & { lastAutoTable?: { finalY: number } };

const INK_DARK: [number, number, number] = [30, 27, 24];

function cleanAscii(val: unknown): string {
  return String(val ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyFilePart(raw: string): string {
  return (
    cleanAscii(raw)
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'Sheet'
  );
}

let cachedAttendanceLogoPromise: Promise<HTMLImageElement | null> | null = null;

function loadCircleLogo(): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedAttendanceLogoPromise) {
    cachedAttendanceLogoPromise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = OFFICIAL_MEET_LOGO_PATH;
    });
  }
  return cachedAttendanceLogoPromise;
}

async function ensureFonts(theme: PdfFontTheme): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all(
      theme.fontLoadSpecs.map((spec) => document.fonts.load(spec).catch(() => undefined))
    );
  } catch {
    // Graceful fallback
  }
}

function roundedRect(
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

async function renderAttendanceHeaderBanner(params: {
  config: PortalConfig;
  theme: PdfFontTheme;
  sportsType: AttendanceSportsType;
  sheetKind: AttendanceSheetKind;
  anchalName: string;
  eventDate: string;
  venue: string;
  schoolSummary: string;
  teacherCount: number;
  qrPayload: string;
  qrCodeLabel: string;
}): Promise<string> {
  const {
    config,
    theme,
    sportsType,
    sheetKind,
    anchalName,
    eventDate,
    venue,
    schoolSummary,
    teacherCount,
    qrPayload,
    qrCodeLabel,
  } = params;

  await ensureFonts(theme);
  const logoImg = await loadCircleLogo();

  // Portrait A4 banner: 194mm x 35mm -> 1552 x 280 px (~203 DPI)
  const W = 1552;
  const H = 280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isArrival = sheetKind === 'arrival';
  const kindColorHex = isArrival ? '#0D7A3B' : '#EA580C';

  // Crisp outer white card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  roundedRect(ctx, 2, 2, W - 4, H - 4, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.clip();

  // Top tricolor / sport ribbon
  const ribbonH = 11;
  ctx.fillStyle = theme.primaryHex;
  ctx.fillRect(0, 0, W * 0.52, ribbonH);
  ctx.fillStyle = kindColorHex;
  ctx.fillRect(W * 0.52, 0, W * 0.28, ribbonH);
  ctx.fillStyle = '#D49B1A';
  ctx.fillRect(W * 0.80, 0, W * 0.10, ribbonH);
  ctx.fillStyle = theme.secondaryHex;
  ctx.fillRect(W * 0.90, 0, W * 0.10, ribbonH);

  // Subtle center tint wash
  ctx.save();
  ctx.fillStyle = theme.tintHex;
  ctx.beginPath();
  ctx.moveTo(276, ribbonH);
  ctx.lineTo(1310, ribbonH);
  ctx.lineTo(1284, H);
  ctx.lineTo(250, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Left: Official Circle Logo box
  const logoX = 14;
  const logoY = 20;
  const logoW = 242;
  const logoH = H - 30;

  ctx.save();
  roundedRect(ctx, logoX, logoY, logoW, logoH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const padX = 10;
    const padY = 8;
    const maxW = logoW - padX * 2;
    const maxH = logoH - padY * 2;
    const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
    const dw = logoImg.naturalWidth * ratio;
    const dh = logoImg.naturalHeight * ratio;
    ctx.drawImage(logoImg, logoX + (logoW - dw) / 2, logoY + (logoH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = theme.primaryHex;
    ctx.font = `800 24px ${theme.canvasTitleFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DPSC NORTH 24 PGS', logoX + logoW / 2, logoY + logoH / 2 - 14);
    ctx.fillStyle = kindColorHex;
    ctx.font = `700 18px ${theme.canvasBodyFamily}`;
    ctx.fillText('42ND ANNUAL SPORTS', logoX + logoW / 2, logoY + logoH / 2 + 16);
  }
  ctx.restore();

  // Slanted dual-tone divider
  ctx.save();
  ctx.fillStyle = theme.primaryHex;
  ctx.beginPath();
  ctx.moveTo(272, 24);
  ctx.lineTo(280, 24);
  ctx.lineTo(268, H - 14);
  ctx.lineTo(260, H - 14);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = kindColorHex;
  ctx.beginPath();
  ctx.moveTo(285, 24);
  ctx.lineTo(290, 24);
  ctx.lineTo(278, H - 14);
  ctx.lineTo(273, H - 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center Content Zone
  const cx = 304;
  const maxCenterW = 994;

  // Row 1: Attendance Kind Tag + Circle/DPSC label
  const badgeLabel = isArrival ? 'ARRIVAL ATTENDANCE SHEET' : 'DEPARTURE ATTENDANCE SHEET';
  ctx.font = `800 17px ${theme.canvasBodyFamily}`;
  const badgeTextW = ctx.measureText(badgeLabel).width;
  const badgeW = badgeTextW + 28;
  const badgeH = 32;
  const badgeY = 24;

  ctx.save();
  roundedRect(ctx, cx, badgeY, badgeW, badgeH, 6);
  ctx.fillStyle = kindColorHex;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, cx + 14, badgeY + badgeH / 2 + 1);
  ctx.restore();

  ctx.fillStyle = '#475569';
  ctx.font = `700 17px ${theme.canvasBodyFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const orgHeader = cleanAscii(`${config.circleName.toUpperCase()}  |  NORTH 24 PARGANAS DPSC`);
  ctx.fillText(orgHeader, cx + badgeW + 14, badgeY + badgeH / 2 + 1, maxCenterW - badgeW - 16);

  // Row 2: Main Title (Sports Type)
  const mainTitle =
    sportsType === 'circle'
      ? 'CIRCLE SPORTS MEET 2026 - MANUAL TEACHER ATTENDANCE'
      : `SUB-DIVISION SPORTS MEET 2026 - ${cleanAscii(anchalName).toUpperCase()}`;

  let titleSize = theme.id === 'condensed-sport' ? 37 : theme.id === 'technical-mono' ? 28 : 33;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  while (titleSize > 20) {
    ctx.font = `800 ${titleSize}px ${theme.canvasTitleFamily}`;
    if (ctx.measureText(mainTitle).width <= maxCenterW) break;
    titleSize -= 1.5;
  }
  ctx.fillStyle = theme.primaryHex;
  ctx.fillText(mainTitle, cx, 102, maxCenterW);

  // Underline bar
  ctx.fillStyle = kindColorHex;
  ctx.fillRect(cx, 112, 118, 4);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(cx + 124, 114, maxCenterW - 124, 2);

  // Row 3: School & Staff Summary Line
  ctx.fillStyle = '#1E293B';
  ctx.font = `700 18px ${theme.canvasBodyFamily}`;
  ctx.fillText(
    cleanAscii(`${schoolSummary}   |   Listed Teachers: ${teacherCount}`),
    cx,
    144,
    maxCenterW
  );

  // Row 4: Structured 3-cell Metadata Bar (Anchal, Date, Place/Venue)
  const metaY = 160;
  const metaH = 104;
  ctx.save();
  roundedRect(ctx, cx, metaY, maxCenterW, metaH, 8);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#DCE3EF';
  ctx.stroke();

  const metaCols = [
    { label: 'SUB-DIVISION', value: cleanAscii(anchalName), widthRatio: 0.27 },
    { label: 'DATE OF SPORTS', value: cleanAscii(eventDate), widthRatio: 0.25 },
    { label: 'PLACE / VENUE OF SPORTS', value: cleanAscii(venue), widthRatio: 0.48 },
  ];

  let curX = cx;
  metaCols.forEach((col, idx) => {
    const colW = maxCenterW * col.widthRatio;
    if (idx > 0) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(curX, metaY + 12);
      ctx.lineTo(curX, metaY + metaH - 12);
      ctx.stroke();
    }

    ctx.fillStyle = '#64748B';
    ctx.font = `700 14px ${theme.canvasBodyFamily}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(col.label, curX + 14, metaY + 12, colW - 24);

    // Wrap venue or long text cleanly up to 2 lines
    ctx.fillStyle = idx === 0 ? kindColorHex : theme.primaryHex;
    ctx.font = `700 19px ${theme.canvasBodyFamily}`;
    const words = col.value.split(' ');
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const test = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(test).width <= colW - 24) {
        currentLine = test;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);

    lines.slice(0, 2).forEach((line, lIdx) => {
      ctx.fillText(line, curX + 14, metaY + 38 + lIdx * 24, colW - 24);
    });

    curX += colW;
  });
  ctx.restore();

  // Right: Verification QR Code Card
  const qrW = 224;
  const qrH = H - 30;
  const qrX = W - qrW - 14;
  const qrY = 20;

  ctx.save();
  roundedRect(ctx, qrX, qrY, qrW, qrH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = theme.primaryHex;
  ctx.stroke();

  ctx.save();
  roundedRect(ctx, qrX, qrY, qrW, qrH, 10);
  ctx.clip();
  ctx.fillStyle = theme.primaryHex;
  ctx.fillRect(qrX, qrY, qrW, 30);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 14px ${theme.canvasBodyFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ATTENDANCE QR', qrX + qrW / 2, qrY + 16);

  try {
    const qrSize = 172;
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, cleanAscii(qrPayload), {
      width: qrSize,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1F6A', light: '#FFFFFF' },
    });
    ctx.drawImage(qrCanvas, qrX + (qrW - qrSize) / 2, qrY + 36, qrSize, qrSize);
  } catch {
    // Non-fatal QR fallback
  }

  ctx.fillStyle = kindColorHex;
  ctx.font = `700 14px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanAscii(qrCodeLabel), qrX + qrW / 2, qrY + qrH - 18, qrW - 16);
  ctx.restore();

  ctx.restore();
  return canvas.toDataURL('image/png');
}

function drawEveryPageBottomBlocks(params: {
  doc: jsPDF;
  theme: PdfFontTheme;
  sportsType: AttendanceSportsType;
  sheetKind: AttendanceSheetKind;
  anchalName: string;
  convenorName?: string;
}) {
  const { doc, theme, sportsType, sheetKind, anchalName, convenorName } = params;
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 8;
  const usableW = pageW - marginX * 2; // 194
  const accentRgb: [number, number, number] =
    sheetKind === 'arrival' ? [13, 122, 59] : [234, 88, 12];

  // 1. Officer Signature Strip on EVERY page (y = 249 .. 270)
  // Circle Sports: strictly ONE centered signature box for Sub-Inspector of Schools (Sri Subhankar Basu)
  // Anchal Sports: two-officer strip (Anchal Convenor + Sub-Inspector of Schools)
  const sigY = pageH - 48;
  const sigH = 20.5;
  const gap = 5;

  const cleanAnchal = cleanAscii(anchalName);
  const cleanConvenor = cleanAscii(convenorName || '');
  const convenorTitle = cleanAnchal.toUpperCase().includes('ALL 4') || cleanAnchal.toUpperCase().includes('ALL 7')
    ? 'Co-Ordinator of Respective Sub-Division Sports'
    : `Co-Ordinator, ${cleanAnchal} Sub-Division Sports`;

  const isCircleSports = sportsType === 'circle';
  const sigBoxes = isCircleSports
    ? [
        {
          topHint: 'Signature with Date & Official Seal',
          officerName: 'District Sports Committee',
          roleLine: 'District Primary School Council, North 24 Parganas',
        },
      ]
    : [
        {
          topHint: cleanConvenor
            ? `Convenor: ${cleanConvenor} (Sign & Seal)`
            : 'Signature with Date & Seal',
          officerName: '',
          roleLine: convenorTitle,
        },
        {
          topHint: 'Signature with Date & Official Seal',
          officerName: '',
          roleLine: 'District Primary School Council, North 24 Parganas',
        },
      ];

  const boxW = isCircleSports ? 108 : (usableW - gap) / 2;

  sigBoxes.forEach((box, idx) => {
    const bx = isCircleSports
      ? marginX + (usableW - boxW) / 2
      : marginX + idx * (boxW + gap);
    doc.setFillColor(...theme.tintRgb);
    doc.setDrawColor(...theme.borderRgb);
    doc.setLineWidth(0.3);
    doc.roundedRect(bx, sigY, boxW, sigH, 1.6, 1.6, 'FD');

    doc.setFont(theme.pdfTableFont, 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(100, 116, 139);
    doc.text(box.topHint, bx + boxW / 2, sigY + 3.6, { align: 'center' });

    const lineY = box.officerName ? sigY + 11.2 : sigY + 12.6;
    doc.setDrawColor(...theme.primaryRgb);
    doc.setLineWidth(0.28);
    doc.line(bx + 10, lineY, bx + boxW - 10, lineY);

    if (box.officerName) {
      doc.setFont(theme.pdfTableFont, 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...INK_DARK);
      doc.text(box.officerName, bx + boxW / 2, sigY + 14.9, { align: 'center' });

      doc.setFont(theme.pdfTableFont, 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...theme.primaryRgb);
      doc.text(box.roleLine, bx + boxW / 2, sigY + 18.6, { align: 'center' });
    } else {
      doc.setFont(theme.pdfTableFont, 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...theme.primaryRgb);
      doc.text(box.roleLine, bx + boxW / 2, sigY + 17.0, { align: 'center' });
    }
  });

  // 2. Mandatory DPSC Memo Order Box on EVERY page (y = 271.5 .. 286)
  const memoY = pageH - 25.5;
  const memoH = 14.5;
  doc.setFillColor(255, 250, 240);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.32);
  doc.roundedRect(marginX, memoY, usableW, memoH, 1.4, 1.4, 'FD');

  // Left solid accent bar inside memo box
  doc.setFillColor(...accentRgb);
  doc.rect(marginX, memoY, 2.2, memoH, 'F');

  doc.setFont(theme.pdfTableFont, 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(...theme.primaryRgb);
  const memoFull = `OFFICIAL ORDER (DPSC): ${DPSC_MEMO_ORDER_TEXT}`;
  const wrappedMemo = doc.splitTextToSize(cleanAscii(memoFull), usableW - 7.5);
  doc.text(wrappedMemo.slice(0, 3), marginX + 4.4, memoY + 4.4, {
    lineHeightFactor: 1.28,
  });

  // 3. Footer divider rule
  doc.setDrawColor(...theme.borderRgb);
  doc.setLineWidth(0.3);
  doc.line(marginX, pageH - 8.5, pageW - marginX, pageH - 8.5);
}

export async function generateManualAttendanceSheetPdf(
  params: ManualAttendanceSheetParams
): Promise<{ filename: string }> {
  const theme = getPdfFontTheme(params.fontStyle);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as AutoTableDoc;
  const isArrival = params.sheetKind === 'arrival';
  const kindWord = isArrival ? 'ARRIVAL' : 'DEPARTURE';
  const accentRgb: [number, number, number] = isArrival ? [13, 122, 59] : [234, 88, 12];

  const cleanDate =
    cleanAscii(params.eventDate) ||
    (params.sportsType === 'circle' ? CIRCLE_SPORTS_DEFAULTS.date : 'TBA');
  const cleanVenue =
    cleanAscii(params.venue) ||
    (params.sportsType === 'circle' ? CIRCLE_SPORTS_DEFAULTS.venue : 'Sub-Division Sports Ground');
  const cleanAnchal = cleanAscii(params.anchalName) || 'DPSC, North 24 Parganas';
  const extraBlank = Math.max(0, Math.min(30, Math.floor(params.blankRowsCount || 0)));

  // Build sections: either 1 section per selected school (if pageBreakPerSchool) or 1 combined section
  interface SheetSection {
    schoolSummary: string;
    sectionSchools: string[];
    rows: ManualAttendanceRow[];
  }

  const sections: SheetSection[] = [];
  if (params.pageBreakPerSchool && params.schoolNames.length > 1) {
    params.schoolNames.forEach((sch) => {
      const schRows = params.rows.filter(
        (r) => r.schoolName.trim().toUpperCase() === sch.trim().toUpperCase()
      );
      sections.push({
        schoolSummary: `School: ${sch}`,
        sectionSchools: [sch],
        rows: schRows,
      });
    });
  } else {
    const summary =
      params.schoolNames.length === 1
        ? `School: ${params.schoolNames[0]}`
        : params.schoolNames.length > 1
        ? `Schools (${params.schoolNames.length}): ${params.schoolNames.slice(0, 2).join(', ')}${params.schoolNames.length > 2 ? ` +${params.schoolNames.length - 2} more` : ''}`
        : `Sub-Division Schools (${cleanAnchal})`;
    sections.push({
      schoolSummary: summary,
      sectionSchools: params.schoolNames,
      rows: params.rows,
    });
  }

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    if (sIdx > 0) doc.addPage();
    const sec = sections[sIdx];

    const qrCodeLabel = `N24P-${isArrival ? 'ARR' : 'DEP'}-${slugifyFilePart(cleanAnchal).toUpperCase().slice(0, 10)}`;
    const qrPayload = [
      'DPSC-N24P-2026',
      `SHEET:${kindWord}_ATTENDANCE`,
      `SPORTS:${params.sportsType === 'circle' ? 'CIRCLE_SPORTS' : 'ANCHAL_SPORTS'}`,
      `SUBDIV:${cleanAnchal}`,
      `DATE:${cleanDate}`,
      `VENUE:${cleanVenue}`,
      `SCHOOLS:${sec.sectionSchools.length}`,
      `TEACHERS:${sec.rows.length}`,
      'MEMO:7402/Sports-26/11/2026',
      `CODE:${qrCodeLabel}`,
    ].join('|');

    const bannerDataUrl = await renderAttendanceHeaderBanner({
      config: params.config,
      theme,
      sportsType: params.sportsType,
      sheetKind: params.sheetKind,
      anchalName: cleanAnchal,
      eventDate: cleanDate,
      venue: cleanVenue,
      schoolSummary: sec.schoolSummary,
      teacherCount: sec.rows.length,
      qrPayload,
      qrCodeLabel,
    });

    const tableRows: string[][] = sec.rows.map((r, idx) => [
      String(idx + 1),
      cleanAscii(r.teacherName),
      cleanAscii(r.designation || 'AT'),
      cleanAscii(r.schoolName),
      '',
      '',
      '',
    ]);

    const defaultBlankSchool = sec.sectionSchools.length === 1 ? cleanAscii(sec.sectionSchools[0]) : '';
    const blankToAppend = tableRows.length === 0 && extraBlank === 0 ? 15 : extraBlank;
    for (let b = 0; b < blankToAppend; b++) {
      tableRows.push([
        String(tableRows.length + 1),
        '',
        '',
        defaultBlankSchool,
        '',
        '',
        '',
      ]);
    }

    // Usable Portrait A4 width = 210 - 16 = 194mm
    // 10 + 48 + 13 + 43 + 22 + 38 + 20 = 194mm
    autoTable(doc, {
      startY: 44,
      margin: { top: 44, left: 8, right: 8, bottom: 50 },
      didDrawPage: () => {
        if (bannerDataUrl) {
          doc.addImage(bannerDataUrl, 'PNG', 8, 6, 194, 35);
        }
        drawEveryPageBottomBlocks({
          doc,
          theme,
          sportsType: params.sportsType,
          sheetKind: params.sheetKind,
          anchalName: cleanAnchal,
          convenorName: params.convenorName,
        });
      },
      head: [
        [
          'SL',
          "Teacher's Name",
          'Desig.',
          'School Name',
          isArrival ? 'Arrival\nTime' : 'Departure\nTime',
          isArrival ? "Teacher's Arrival\nSignature" : "Teacher's Departure\nSignature",
          'Remarks',
        ],
      ],
      body: tableRows,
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
        minCellHeight: 9.4,
        cellPadding: 1.6,
        valign: 'middle',
      },
      alternateRowStyles: { fillColor: theme.tintRgb },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold', textColor: theme.primaryRgb },
        1: { cellWidth: 48, fontStyle: 'bold' },
        2: { cellWidth: 13, halign: 'center', fontStyle: 'bold', textColor: accentRgb },
        3: { cellWidth: 43 },
        4: { cellWidth: 22, halign: 'center' },
        5: { cellWidth: 38, halign: 'center' },
        6: { cellWidth: 20, halign: 'center' },
      },
    });
  }

  // Stamp Page X of Y cleanly on every page
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const sportsLabel = params.sportsType === 'circle' ? 'Circle Sports 2026' : 'Sub-Division Sports 2026';

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont(theme.pdfTableFont, 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(
      cleanAscii(`DPSC North 24 Parganas | ${kindWord} Attendance Sheet | ${sportsLabel} | Unit: ${cleanAnchal}`),
      8,
      pageH - 4.5
    );
    doc.setFont(theme.pdfTableFont, 'bold');
    doc.setTextColor(...theme.primaryRgb);
    doc.text(`Page ${i} of ${totalPages}`, pageW - 8, pageH - 4.5, { align: 'right' });
  }

  const sportsTag = params.sportsType === 'circle' ? 'Circle-Sports' : 'Sub-Division-Sports';
  const anchalTag = slugifyFilePart(cleanAnchal);
  const schoolTag =
    params.schoolNames.length === 1 ? `-${slugifyFilePart(params.schoolNames[0])}` : '';
  const filename = `${kindWord}-Attendance-${sportsTag}-${anchalTag}${schoolTag}.pdf`;
  doc.save(filename);
  return { filename };
}
