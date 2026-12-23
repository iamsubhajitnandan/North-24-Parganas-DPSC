import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { OFFICIAL_32_EVENT_SLOTS } from '../data/defaults';
import type { CertificatePlace, EventResultRecord, Gender, GroupCode, PortalConfig } from '../types/sports';

export interface CertificateEntry {
  studentName: string;
  schoolName: string;
  panchayatName?: string;
  groupLabel: string;
  groupCode: GroupCode;
  gender: Gender;
  place: CertificatePlace;
  eventName: string;
  eventId: string;
  chestNumber?: string;
  performance?: string;
  certificateNumber?: string;
}

export interface CertificateDesignOptions {
  editionNumber: string; // e.g. "42"
  editionSuffix: string; // e.g. "nd"
  meetTitle: string; // e.g. "ANNUAL SPORTS MEET"
  circleName: string; // e.g. "DPSC, NORTH 24 PARGANAS"
  sisSubtitle: string; // e.g. "(Chairman, DPSC North 24 Parganas)"
  eventDate: string; // e.g. "03rd December, 2026"
  blankMode?: boolean;
}

export const DEFAULT_CERTIFICATE_OPTIONS: CertificateDesignOptions = {
  editionNumber: '42',
  editionSuffix: 'nd',
  meetTitle: 'ANNUAL SPORTS MEET',
  circleName: 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS',
  sisSubtitle: '(DPSC, North 24 Parganas)',
  eventDate: '03rd December, 2026',
  blankMode: false,
};

export const CERT_WIDTH = 1684;
export const CERT_HEIGHT = 1191;

export function buildDefaultCertOptions(config?: PortalConfig): CertificateDesignOptions {
  const dateText = config?.eventDates?.trim() || '03rd December, 2026';
  return {
    ...DEFAULT_CERTIFICATE_OPTIONS,
    circleName: (config?.districtLabel || config?.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').toUpperCase(),
    sisSubtitle: '(DPSC, North 24 Parganas)',
    eventDate: dateText,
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
  // Deterministic 32-bit FNV-1a hash encoded in unambiguous Crockford-style base32 (4 chars)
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
  const posCode = entry.place.toUpperCase(); // 1ST | 2ND | 3RD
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

function buildCertificateQrPayload(
  entry: CertificateEntry | null,
  options: CertificateDesignOptions,
  certNo: string,
  blank: boolean
): string {
  const circle = (options.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').trim().toUpperCase();
  const meet = `${options.editionNumber}${options.editionSuffix} ${options.meetTitle}`.trim();
  if (blank || !entry) {
    return [
      `${circle} - ${meet}`,
      `CERTIFICATE NO: ${certNo}`,
      `TYPE: OFFICIAL CERTIFICATE OF HONOUR (BLANK)`,
      `DATE: ${options.eventDate || '2026'}`,
    ].join('\n');
  }

  return [
    `${circle} - ${meet}`,
    `CERTIFICATE NO: ${certNo}`,
    `CANDIDATE: ${entry.studentName}`,
    entry.chestNumber ? `CHEST NO: ${entry.chestNumber}` : null,
    `SCHOOL: ${entry.schoolName || 'N/A'}`,
    entry.panchayatName ? `SUB-DIVISION: ${entry.panchayatName}` : null,
    `GROUP: ${entry.groupLabel}`,
    `EVENT: ${entry.eventName}`,
    `POSITION: ${entry.place} Place`,
    entry.performance ? `SCORE/TIME: ${entry.performance}` : null,
    `DATE: ${options.eventDate || '2026'}`,
    `STATUS: VERIFIED OFFICIAL CERTIFICATE`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function ensureCertificateFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('900 72px "Cinzel Decorative"'),
        document.fonts.load('800 50px "Cinzel"'),
        document.fonts.load('400 88px "UnifrakturMaguntia"'),
        document.fonts.load('400 66px "Great Vibes"'),
        document.fonts.load('400 44px "Playball"'),
        document.fonts.load('italic 700 42px "Lobster Two"'),
        document.fonts.ready,
      ]),
      new Promise((resolve) => window.setTimeout(resolve, 1800)),
    ]);
  } catch {
    // Graceful fallback if offline
  }
}

function drawCornerFlourish(ctx: CanvasRenderingContext2D, cx: number, cy: number, rotRad: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);

  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(106, 0);
  ctx.quadraticCurveTo(32, 32, 0, 106);
  ctx.closePath();
  ctx.fill();

  const petals = [
    { angle: 0.22, len: 92, wid: 14 },
    { angle: 0.48, len: 102, wid: 16 },
    { angle: 0.785, len: 112, wid: 18 },
    { angle: 1.09, len: 102, wid: 16 },
    { angle: 1.35, len: 92, wid: 14 },
  ];

  petals.forEach((p, idx) => {
    ctx.save();
    ctx.rotate(p.angle);
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.quadraticCurveTo(p.len * 0.55, -p.wid, p.len, 0);
    ctx.quadraticCurveTo(p.len * 0.55, p.wid, 10, 0);
    ctx.closePath();
    ctx.fillStyle = idx % 2 === 0 ? '#fffbeb' : '#fde68a';
    ctx.fill();
    ctx.strokeStyle = '#c2410c';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(p.len * 0.74, 0);
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  });

  ctx.beginPath();
  ctx.arc(16, 16, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

function drawTrophyWithLaurels(ctx: CanvasRenderingContext2D, cx: number, topY: number) {
  ctx.save();
  ctx.translate(cx, topY);

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(22, 114);
    ctx.bezierCurveTo(92, 104, 134, 62, 116, 8);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    const leaves = [
      { x: 46, y: 108, a: -0.35 },
      { x: 68, y: 98, a: -0.58 },
      { x: 88, y: 82, a: -0.85 },
      { x: 103, y: 62, a: -1.12 },
      { x: 113, y: 40, a: -1.38 },
      { x: 116, y: 18, a: -1.65 },
    ];
    leaves.forEach((lf) => {
      for (const offset of [-0.45, 0.45]) {
        ctx.save();
        ctx.translate(lf.x, lf.y);
        ctx.rotate(lf.a + offset);
        ctx.beginPath();
        ctx.ellipse(12, 0, 14, 5.5, 0, 0, Math.PI * 2);
        const lg = ctx.createLinearGradient(0, -6, 24, 6);
        lg.addColorStop(0, '#fde047');
        lg.addColorStop(0.6, '#f59e0b');
        lg.addColorStop(1, '#b45309');
        ctx.fillStyle = lg;
        ctx.fill();
        ctx.restore();
      }
    });
    ctx.restore();
  }

  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 6.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 42, 22);
    ctx.bezierCurveTo(side * 76, 16, side * 74, 66, side * 34, 66);
    ctx.stroke();
  }

  const cupGrad = ctx.createLinearGradient(-44, 0, 44, 0);
  cupGrad.addColorStop(0, '#b45309');
  cupGrad.addColorStop(0.28, '#fbbf24');
  cupGrad.addColorStop(0.5, '#fef08a');
  cupGrad.addColorStop(0.75, '#f59e0b');
  cupGrad.addColorStop(1, '#92400e');

  ctx.beginPath();
  ctx.moveTo(-45, 10);
  ctx.lineTo(45, 10);
  ctx.bezierCurveTo(44, 60, 26, 86, 0, 92);
  ctx.bezierCurveTo(-26, 86, -44, 60, -45, 10);
  ctx.closePath();
  ctx.fillStyle = cupGrad;
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 10, 46, 7.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fde68a';
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = cupGrad;
  ctx.fillRect(-9, 90, 18, 22);
  ctx.beginPath();
  ctx.ellipse(0, 114, 28, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-36, 116, 72, 15);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-30, 120, 60, 7);

  ctx.restore();
}

function drawAthleticSilhouettes(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = 'rgba(234, 88, 12, 0.52)';
  ctx.strokeStyle = 'rgba(234, 88, 12, 0.52)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawRunner = (x: number, y: number, scale: number, pose: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(4, -56, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(2, -40);
    ctx.lineTo(-4, -4);
    ctx.stroke();

    ctx.lineWidth = 9.5;
    if (pose === 2) {
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(-34, -58);
      ctx.moveTo(4, -34);
      ctx.lineTo(38, -42);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4, -74, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(26, 36, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(-26, 44);
      ctx.moveTo(-4, -4);
      ctx.lineTo(14, 24);
      ctx.lineTo(4, 48);
      ctx.stroke();
    } else if (pose % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(28, -22);
      ctx.lineTo(42, -32);
      ctx.moveTo(0, -34);
      ctx.lineTo(-24, -18);
      ctx.lineTo(-36, -4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(20, 18);
      ctx.lineTo(36, 44);
      ctx.moveTo(-4, -4);
      ctx.lineTo(-26, 20);
      ctx.lineTo(-42, 40);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(32, -30);
      ctx.moveTo(0, -34);
      ctx.lineTo(-28, -16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(22, 12);
      ctx.lineTo(16, 46);
      ctx.moveTo(-4, -4);
      ctx.lineTo(-28, 18);
      ctx.lineTo(-44, 34);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawRunner(1105, 114, 0.9, 0);
  drawRunner(1228, 120, 0.92, 1);
  drawRunner(1356, 140, 1.05, 2);
  drawRunner(1485, 160, 0.94, 0);
  drawRunner(1590, 204, 0.76, 1);

  ctx.restore();
}

function drawColorfulRibbonRunner(ctx: CanvasRenderingContext2D, cx: number, cy: number, flipX: boolean, scale = 0.86) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flipX ? -scale : scale, scale);

  const headGrad = ctx.createLinearGradient(-20, -108, 36, -68);
  headGrad.addColorStop(0, '#06b6d4');
  headGrad.addColorStop(0.5, '#facc15');
  headGrad.addColorStop(1, '#ef4444');
  ctx.beginPath();
  ctx.moveTo(-26, -98);
  ctx.bezierCurveTo(-4, -124, 34, -108, 42, -88);
  ctx.bezierCurveTo(22, -74, -2, -76, -12, -88);
  ctx.closePath();
  ctx.fillStyle = headGrad;
  ctx.fill();

  const arm1Grad = ctx.createLinearGradient(-105, -72, 16, -24);
  arm1Grad.addColorStop(0, '#0284c7');
  arm1Grad.addColorStop(0.5, '#06b6d4');
  arm1Grad.addColorStop(1, '#1d4ed8');
  ctx.beginPath();
  ctx.moveTo(-104, -56);
  ctx.bezierCurveTo(-72, -32, -26, -34, 14, -54);
  ctx.bezierCurveTo(20, -34, -6, -14, -44, -14);
  ctx.bezierCurveTo(-74, -14, -92, -32, -104, -56);
  ctx.closePath();
  ctx.fillStyle = arm1Grad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(14, -56);
  ctx.bezierCurveTo(46, -54, 70, -76, 68, -104);
  ctx.bezierCurveTo(84, -84, 78, -42, 40, -28);
  ctx.closePath();
  ctx.fillStyle = '#1e40af';
  ctx.fill();

  const torsoGrad = ctx.createLinearGradient(-18, -56, 28, 30);
  torsoGrad.addColorStop(0, '#0284c7');
  torsoGrad.addColorStop(0.45, '#facc15');
  torsoGrad.addColorStop(0.75, '#f97316');
  torsoGrad.addColorStop(1, '#dc2626');
  ctx.beginPath();
  ctx.moveTo(-12, -52);
  ctx.bezierCurveTo(26, -54, 42, -16, 16, 28);
  ctx.bezierCurveTo(-8, 38, -28, 12, -12, -52);
  ctx.closePath();
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  const leg1Grad = ctx.createLinearGradient(-88, 8, -4, 74);
  leg1Grad.addColorStop(0, '#06b6d4');
  leg1Grad.addColorStop(0.55, '#2563eb');
  leg1Grad.addColorStop(1, '#0e7490');
  ctx.beginPath();
  ctx.moveTo(-8, 18);
  ctx.bezierCurveTo(-24, 52, -46, 76, -68, 72);
  ctx.bezierCurveTo(-82, 54, -94, 24, -102, 2);
  ctx.bezierCurveTo(-78, 18, -62, 44, -46, 42);
  ctx.bezierCurveTo(-30, 40, -18, 14, -8, 18);
  ctx.closePath();
  ctx.fillStyle = leg1Grad;
  ctx.fill();

  const leg2Grad = ctx.createLinearGradient(0, 12, 96, 118);
  leg2Grad.addColorStop(0, '#facc15');
  leg2Grad.addColorStop(0.45, '#f97316');
  leg2Grad.addColorStop(1, '#b91c1c');
  ctx.beginPath();
  ctx.moveTo(6, 14);
  ctx.bezierCurveTo(46, 14, 74, 24, 80, 56);
  ctx.bezierCurveTo(84, 80, 92, 102, 102, 124);
  ctx.bezierCurveTo(72, 108, 56, 82, 50, 54);
  ctx.bezierCurveTo(44, 34, 18, 34, -4, 30);
  ctx.closePath();
  ctx.fillStyle = leg2Grad;
  ctx.fill();

  ctx.restore();
}

function drawMeritSealBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  place: CertificatePlace | null
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Twin crimson-gold ribbon tails underneath
  const drawTail = (side: -1 | 1) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(side * 10, 34);
    ctx.lineTo(side * 42, 86);
    ctx.lineTo(side * 24, 74);
    ctx.lineTo(side * 8, 92);
    ctx.lineTo(side * 2, 34);
    ctx.closePath();
    ctx.fillStyle = place === '2nd' ? '#1e40af' : place === '3rd' ? '#9a3412' : '#b91c1c';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  };
  drawTail(-1);
  drawTail(1);

  // Scalloped golden sunburst seal
  const spikes = 24;
  const outerR = 54;
  const innerR = 46;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / spikes;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const sealGrad = ctx.createRadialGradient(-12, -12, 8, 0, 0, outerR);
  if (place === '2nd') {
    sealGrad.addColorStop(0, '#f8fafc');
    sealGrad.addColorStop(0.55, '#cbd5e1');
    sealGrad.addColorStop(1, '#64748b');
  } else if (place === '3rd') {
    sealGrad.addColorStop(0, '#fed7aa');
    sealGrad.addColorStop(0.55, '#ea580c');
    sealGrad.addColorStop(1, '#7c2d12');
  } else {
    sealGrad.addColorStop(0, '#fef08a');
    sealGrad.addColorStop(0.55, '#f59e0b');
    sealGrad.addColorStop(1, '#b45309');
  }
  ctx.fillStyle = sealGrad;
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner seal ring
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.fillStyle = place === '2nd' ? '#1e3a8a' : place === '3rd' ? '#7c2d12' : '#991b1b';
  ctx.fill();
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Seal center text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  if (place) {
    ctx.font = '900 28px "Cinzel Decorative", Georgia, serif';
    ctx.fillText(place.toUpperCase(), 0, -6);
    ctx.font = '700 11px "Cinzel", sans-serif';
    ctx.fillText('POSITION', 0, 17);
  } else {
    ctx.font = '800 15px "Cinzel", Georgia, serif';
    ctx.fillText('OFFICIAL', 0, -8);
    ctx.font = '800 15px "Cinzel", Georgia, serif';
    ctx.fillText('MERIT', 0, 11);
  }

  ctx.restore();
}

async function drawQrVerificationBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
  qrPayload: string,
  serial: string
) {
  // Generate crisp QR code onto an offscreen canvas (synchronous/fast & zero CORS)
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrPayload, {
    width: 180,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  ctx.save();
  // Soft elevated golden card
  ctx.shadowColor = 'rgba(146, 64, 14, 0.22)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  const r = 10;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + boxW - r, y);
  ctx.quadraticCurveTo(x + boxW, y, x + boxW, y + r);
  ctx.lineTo(x + boxW, y + boxH - r);
  ctx.quadraticCurveTo(x + boxW, y + boxH, x + boxW - r, y + boxH);
  ctx.lineTo(x + r, y + boxH);
  ctx.quadraticCurveTo(x, y + boxH, x, y + boxH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Inner thin gold trim
  ctx.strokeStyle = '#fcd34d';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 4, y + 4, boxW - 8, boxH - 8);

  // Draw QR Code
  const qrSize = boxW - 22;
  ctx.drawImage(qrCanvas, x + 11, y + 8, qrSize, qrSize);

  // Verification footer caption with full Unique Certificate Number
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#9a3412';
  ctx.font = '800 10.5px "Cinzel", sans-serif';
  ctx.fillText('SCAN QR TO VERIFY', x + boxW / 2, y + qrSize + 11);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = '700 8.8px "JetBrains Mono", monospace';
  ctx.fillText(serial, x + boxW / 2, y + qrSize + 25, boxW - 12);
  ctx.restore();
}

function drawCertificateNumberPlaque(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  certNo: string,
  blank: boolean
) {
  const displayText = blank
    ? 'CERTIFICATE NO. :  N24P-2026-______-______'
    : `CERTIFICATE NO. :  ${certNo}`;

  ctx.save();
  ctx.font = '700 20px "JetBrains Mono", monospace';
  const textW = ctx.measureText(displayText).width;
  const padX = 28;
  const pillW = Math.min(720, textW + padX * 2);
  const pillH = 38;
  const x = cx - pillW / 2;
  const y = cy - pillH / 2;
  const r = 8;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + pillW - r, y);
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
  ctx.lineTo(x + pillW, y + pillH - r);
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
  ctx.lineTo(x + r, y + pillH);
  ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = 'rgba(255, 253, 245, 0.94)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d97706';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f1e7a';
  ctx.fillText(displayText, cx, cy + 1, pillW - 24);
  ctx.restore();
}

function drawArchedTitle(
  ctx: CanvasRenderingContext2D,
  editionNumber: string,
  editionSuffix: string,
  meetTitle: string
) {
  const cleanNum = editionNumber.trim();
  const cleanSuf = editionSuffix.trim();
  const cleanTitle = meetTitle.trim().toUpperCase() || 'ANNUAL SPORTS MEET';

  interface ArcToken {
    ch: string;
    isSup?: boolean;
    width: number;
  }

  const tokens: ArcToken[] = [];
  const mainFont = '900 70px "Cinzel Decorative", "Playfair Display", Georgia, serif';
  const supFont = '900 38px "Cinzel Decorative", "Playfair Display", Georgia, serif';

  if (cleanNum) {
    ctx.font = mainFont;
    for (const ch of cleanNum) {
      tokens.push({ ch, width: ctx.measureText(ch).width + 3 });
    }
    if (cleanSuf) {
      ctx.font = supFont;
      for (const ch of cleanSuf) {
        tokens.push({ ch, isSup: true, width: ctx.measureText(ch).width + 1 });
      }
    }
    ctx.font = mainFont;
    tokens.push({ ch: ' ', width: 22 });
  }

  ctx.font = mainFont;
  for (const ch of cleanTitle) {
    tokens.push({ ch, width: ch === ' ' ? 22 : ctx.measureText(ch).width + 3 });
  }

  const totalWidth = tokens.reduce((sum, t) => sum + t.width, 0);
  const cx = CERT_WIDTH / 2;
  const radius = 1520;
  const cy = 1715;
  const totalAngle = totalWidth / radius;
  let curAngle = -totalAngle / 2;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const tk of tokens) {
    const halfAngle = tk.width / 2 / radius;
    curAngle += halfAngle;
    if (tk.ch !== ' ') {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(curAngle);
      const yOffset = tk.isSup ? -radius - 17 : -radius;
      ctx.font = tk.isSup ? supFont : mainFont;
      ctx.lineWidth = tk.isSup ? 6 : 9;
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.94)';
      ctx.lineJoin = 'round';
      ctx.strokeText(tk.ch, 0, yOffset);

      // Subtle royal-blue metallic depth gradient
      const txtGrad = ctx.createLinearGradient(0, yOffset - 36, 0, yOffset + 34);
      txtGrad.addColorStop(0, '#1d4ed8');
      txtGrad.addColorStop(0.5, '#1122a6');
      txtGrad.addColorStop(1, '#0c166b');
      ctx.fillStyle = txtGrad;
      ctx.fillText(tk.ch, 0, yOffset);
      ctx.restore();
    }
    curAngle += halfAngle;
  }

  ctx.restore();
}

function drawDottedField(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  baselineY: number,
  value: string,
  blankMode: boolean,
  style: 'heroName' | 'calligraphic' | 'position' = 'calligraphic'
) {
  ctx.save();
  ctx.beginPath();
  ctx.setLineDash([3.5, 6]);
  ctx.moveTo(x1 + 4, baselineY + 4);
  ctx.lineTo(x2 - 4, baselineY + 4);
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.setLineDash([]);

  const cleanVal = blankMode ? '' : value.trim();
  if (cleanVal) {
    const availW = Math.max(40, x2 - x1 - 22);
    let fontSize = style === 'heroName' ? 68 : style === 'position' ? 48 : 42;
    const minSize = style === 'heroName' ? 36 : 24;
    const buildFont = (sz: number) =>
      style === 'heroName'
        ? `400 ${sz}px "Great Vibes", "Playball", cursive`
        : `italic 700 ${sz}px "Lobster Two", "Playball", Georgia, serif`;

    ctx.font = buildFont(fontSize);
    while (ctx.measureText(cleanVal).width > availW && fontSize > minSize) {
      fontSize -= 2;
      ctx.font = buildFont(fontSize);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    if (style === 'heroName') {
      ctx.shadowColor = 'rgba(180, 83, 9, 0.14)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#091566';
      ctx.fillText(cleanVal, (x1 + x2) / 2, baselineY - 4);
    } else if (style === 'position') {
      ctx.fillStyle = '#b91c1c';
      ctx.fillText(cleanVal, (x1 + x2) / 2, baselineY - 4);
    } else {
      ctx.fillStyle = '#0f1e7a';
      ctx.fillText(cleanVal, (x1 + x2) / 2, baselineY - 4);
    }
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

  const W = CERT_WIDTH;
  const H = CERT_HEIGHT;
  const blank = Boolean(options.blankMode || !entry);

  // 1. Warm Cream-to-Golden Background Radial Gradient
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, 80, W * 0.5, H * 0.5, W * 0.65);
  bgGrad.addColorStop(0, '#fffef8');
  bgGrad.addColorStop(0.55, '#fef6d4');
  bgGrad.addColorStop(0.85, '#fde69a');
  bgGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Top-Left Sweeping Saffron & Orange Wave Ribbons
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W * 0.56, 0);
  ctx.bezierCurveTo(W * 0.34, 85, W * 0.14, 240, 0, H * 0.44);
  ctx.closePath();
  const topWave1 = ctx.createLinearGradient(0, 0, W * 0.45, H * 0.35);
  topWave1.addColorStop(0, '#c2410c');
  topWave1.addColorStop(0.55, '#ea580c');
  topWave1.addColorStop(1, '#fb923c');
  ctx.fillStyle = topWave1;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, H * 0.15);
  ctx.bezierCurveTo(W * 0.18, 60, W * 0.42, 48, W * 0.66, 0);
  ctx.lineTo(W * 0.88, 0);
  ctx.bezierCurveTo(W * 0.52, 130, W * 0.18, 220, 0, H * 0.52);
  ctx.closePath();
  const topWave2 = ctx.createLinearGradient(0, 0, W * 0.75, H * 0.25);
  topWave2.addColorStop(0, 'rgba(249, 115, 22, 0.85)');
  topWave2.addColorStop(0.5, 'rgba(251, 191, 36, 0.55)');
  topWave2.addColorStop(1, 'rgba(254, 243, 199, 0.15)');
  ctx.fillStyle = topWave2;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, H * 0.28);
  ctx.bezierCurveTo(W * 0.14, 155, W * 0.32, 92, W * 0.56, 70);
  ctx.bezierCurveTo(W * 0.36, 135, W * 0.16, 235, 0, H * 0.48);
  ctx.closePath();
  ctx.fillStyle = 'rgba(254, 240, 138, 0.58)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(W, H * 0.44);
  ctx.bezierCurveTo(W * 0.91, H * 0.29, W * 0.82, H * 0.18, W * 0.65, 0);
  ctx.closePath();
  const trGrad = ctx.createLinearGradient(W * 0.72, 0, W, H * 0.4);
  trGrad.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
  trGrad.addColorStop(0.6, 'rgba(249, 115, 22, 0.52)');
  trGrad.addColorStop(1, 'rgba(194, 65, 12, 0.78)');
  ctx.fillStyle = trGrad;
  ctx.fill();

  // 3. Bottom Sweeping Saffron & Burnt-Orange Ribbons
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.74);
  ctx.bezierCurveTo(W * 0.12, H * 0.97, W * 0.52, H * 0.93, W, H * 0.74);
  ctx.lineTo(W, H);
  ctx.closePath();
  const botWave1 = ctx.createLinearGradient(0, H * 0.78, W, H);
  botWave1.addColorStop(0, '#f59e0b');
  botWave1.addColorStop(0.42, '#ea580c');
  botWave1.addColorStop(0.82, '#c2410c');
  botWave1.addColorStop(1, '#ea580c');
  ctx.fillStyle = botWave1;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, H * 0.87);
  ctx.bezierCurveTo(W * 0.26, H * 1.03, W * 0.68, H * 0.96, W, H * 0.83);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  const botWave2 = ctx.createLinearGradient(0, H * 0.85, W, H);
  botWave2.addColorStop(0, 'rgba(251, 191, 36, 0.78)');
  botWave2.addColorStop(0.5, 'rgba(234, 88, 12, 0.75)');
  botWave2.addColorStop(1, 'rgba(180, 83, 9, 0.88)');
  ctx.fillStyle = botWave2;
  ctx.fill();

  // Soft cream-gold center glow for crisp calligraphic legibility
  const centerVeil = ctx.createRadialGradient(W * 0.5, H * 0.56, 140, W * 0.5, H * 0.56, W * 0.55);
  centerVeil.addColorStop(0, 'rgba(255, 254, 245, 0.9)');
  centerVeil.addColorStop(0.75, 'rgba(254, 247, 212, 0.48)');
  centerVeil.addColorStop(1, 'rgba(254, 243, 199, 0)');
  ctx.fillStyle = centerVeil;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 4. Athletic Silhouettes (Top-Right) & Golden Trophy + Laurels (Top-Center)
  drawAthleticSilhouettes(ctx);
  drawTrophyWithLaurels(ctx, W / 2, 32);

  // 5. Outer & Inner Golden-Orange Frames + 4 Corner Floral Flourishes
  ctx.save();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 7;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(32, 32, W - 64, H - 64);
  ctx.restore();

  drawCornerFlourish(ctx, 32, 32, 0);
  drawCornerFlourish(ctx, W - 32, 32, Math.PI / 2);
  drawCornerFlourish(ctx, W - 32, H - 32, Math.PI);
  drawCornerFlourish(ctx, 32, H - 32, -Math.PI / 2);

  // 6. Curved Royal-Blue Main Header ("42nd ANNUAL SPORTS MEET") in Cinzel Decorative
  drawArchedTitle(ctx, options.editionNumber, options.editionSuffix, options.meetTitle);

  // 7. Deep Forest-Green Council Heading in Imperial Cinzel
  const circleHeading = (options.circleName || 'DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS').trim().toUpperCase();
  ctx.save();
  ctx.font = '800 50px "Cinzel", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255, 252, 238, 0.94)';
  ctx.strokeText(circleHeading, W / 2, 326);
  ctx.fillStyle = '#0c4a1e';
  ctx.fillText(circleHeading, W / 2, 326);

  // Delicate decorative gold divider underline beneath Circle Name
  const lineW = Math.min(540, ctx.measureText(circleHeading).width * 0.72);
  const divGrad = ctx.createLinearGradient(W / 2 - lineW / 2, 0, W / 2 + lineW / 2, 0);
  divGrad.addColorStop(0, 'rgba(217, 119, 6, 0)');
  divGrad.addColorStop(0.5, '#d97706');
  divGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - lineW / 2, 358);
  ctx.lineTo(W / 2 + lineW / 2, 358);
  ctx.stroke();
  ctx.restore();

  // 8. Left Position Merit Seal + Flanking Colorful Ribbon Runners + Crimson Gothic "Certificate of Honour" + Right QR Verification Seal
  drawMeritSealBadge(ctx, 146, 444, blank ? null : entry?.place ?? null);
  drawColorfulRibbonRunner(ctx, 366, 446, false, 0.84);
  drawColorfulRibbonRunner(ctx, W - 366, 446, true, 0.84);

  ctx.save();
  ctx.font = '400 88px "UnifrakturMaguntia", "Old English Text MT", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.88)';
  ctx.strokeText('Certificate of Honour', W / 2, 456);

  const honourGrad = ctx.createLinearGradient(0, 412, 0, 496);
  honourGrad.addColorStop(0, '#dc2626');
  honourGrad.addColorStop(0.55, '#b91c1c');
  honourGrad.addColorStop(1, '#7f1d1d');
  ctx.shadowColor = 'rgba(120, 53, 15, 0.22)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = honourGrad;
  ctx.fillText('Certificate of Honour', W / 2, 456);
  ctx.restore();

  // Official Unique Certificate Number Plaque + Verification QR Code Card on Right
  const certSerial = buildUniqueCertificateNumber(entry, blank);
  const qrPayload = buildCertificateQrPayload(entry, options, certSerial, blank);
  drawCertificateNumberPlaque(ctx, W / 2, 526, certSerial, blank);
  await drawQrVerificationBox(ctx, W - 222, 366, 152, 174, qrPayload, certSerial);

  // 9. Stylish Calligraphic Royal-Blue Body Copy (Playball prose + Great Vibes winner name + Lobster Two details)
  const marginX = 96;
  const rightX = W - 96;
  const bodyFont = '400 44px "Playball", "Cormorant Garamond", Georgia, cursive';

  ctx.save();
  ctx.font = bodyFont;
  ctx.fillStyle = '#1326a8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Line 1: "This is to certify that ................................. of"
  const y1 = 606;
  const l1Prefix = 'This is to certify that';
  const l1Suffix = 'of';
  const l1PrefixW = ctx.measureText(l1Prefix).width;
  const l1SuffixW = ctx.measureText(l1Suffix).width;
  ctx.fillText(l1Prefix, marginX, y1);
  ctx.fillText(l1Suffix, rightX - l1SuffixW, y1);
  drawDottedField(
    ctx,
    marginX + l1PrefixW + 16,
    rightX - l1SuffixW - 16,
    y1,
    entry?.studentName || '',
    blank,
    'heroName'
  );

  // Line 2: "........................................... School has"
  const y2 = 692;
  const rawSchool = (entry?.schoolName || '').trim();
  const hasSchoolWord = /\bschool\b/i.test(rawSchool);
  const schoolDisplay = hasSchoolWord ? rawSchool.replace(/\s+school\s*$/i, '').trim() : rawSchool;
  const l2Suffix = hasSchoolWord && schoolDisplay === rawSchool ? 'has' : 'School has';
  const l2SuffixW = ctx.measureText(l2Suffix).width;
  ctx.fillText(l2Suffix, rightX - l2SuffixW, y2);
  drawDottedField(
    ctx,
    marginX,
    rightX - l2SuffixW - 16,
    y2,
    schoolDisplay,
    blank,
    'calligraphic'
  );

  // Line 3: "participated in Annual Sports Meet held on [Date] in"
  const y3 = 778;
  const meetDateClean = (options.eventDate || '03rd December, 2026').trim();
  const line3Full = `participated in Annual Sports Meet held on ${meetDateClean} in`;
  let l3FontSize = 44;
  ctx.font = `400 ${l3FontSize}px "Playball", "Cormorant Garamond", Georgia, cursive`;
  while (ctx.measureText(line3Full).width > rightX - marginX && l3FontSize > 30) {
    l3FontSize -= 1;
    ctx.font = `400 ${l3FontSize}px "Playball", "Cormorant Garamond", Georgia, cursive`;
  }
  ctx.fillText(line3Full, marginX, y3);

  // Line 4: "........... group and secured ....... place in ................. event."
  const y4 = 864;
  ctx.font = bodyFont;
  const segA = 'group and secured';
  const segB = 'place in';
  const segC = 'event.';
  const wSegA = ctx.measureText(segA).width;
  const wSegB = ctx.measureText(segB).width;
  const wSegC = ctx.measureText(segC).width;

  const groupFieldW = 340;
  const placeFieldW = 148;

  const xGroup1 = marginX;
  const xGroup2 = xGroup1 + groupFieldW;
  const xSegA = xGroup2 + 12;
  const xPlace1 = xSegA + wSegA + 12;
  const xPlace2 = xPlace1 + placeFieldW;
  const xSegB = xPlace2 + 12;
  const xEvent1 = xSegB + wSegB + 12;
  const xEvent2 = rightX - wSegC - 12;

  ctx.fillText(segA, xSegA, y4);
  ctx.fillText(segB, xSegB, y4);
  ctx.fillText(segC, rightX - wSegC, y4);

  drawDottedField(ctx, xGroup1, xGroup2, y4, entry?.groupLabel || '', blank, 'calligraphic');
  drawDottedField(ctx, xPlace1, xPlace2, y4, entry?.place || '', blank, 'position');
  drawDottedField(ctx, xEvent1, xEvent2, y4, entry?.eventName || '', blank, 'calligraphic');
  ctx.restore();

  // 10. Four Stylish Signature Blocks at Bottom
  const sigY = 974;
  const sigSlots = [
    { x: 300, title: 'President', subtitle: options.sisSubtitle || '(DPSC, North 24 Parganas)' },
    { x: 705, title: 'Secretary', subtitle: '' },
    { x: 1055, title: 'Coordinator', subtitle: '' },
    { x: 1405, title: 'Joint Coordinator', subtitle: '' },
  ];

  ctx.save();
  sigSlots.forEach((slot) => {
    ctx.beginPath();
    ctx.setLineDash([3.5, 5]);
    ctx.moveTo(slot.x - 140, sigY);
    ctx.lineTo(slot.x + 140, sigY);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1122a6';
    ctx.font = '400 36px "Playball", Georgia, cursive';
    ctx.fillText(slot.title, slot.x, sigY + 10);

    if (slot.subtitle) {
      ctx.font = 'italic 700 25px "Lobster Two", Georgia, serif';
      ctx.fillStyle = '#0c1b6e';
      ctx.fillText(slot.subtitle, slot.x, sigY + 52);
    }
  });
  ctx.restore();
}

export async function generateWinnerCertificatesPdf(
  entries: CertificateEntry[],
  options: CertificateDesignOptions,
  filename = 'DPSC-North-24-Parganas-2026-Winner-Certificates.pdf'
): Promise<void> {
  await ensureCertificateFontsLoaded();
  const canvas = document.createElement('canvas');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const targets: Array<CertificateEntry | null> =
    options.blankMode || entries.length === 0 ? [null] : entries;

  for (let i = 0; i < targets.length; i++) {
    if (i > 0) doc.addPage('a4', 'landscape');
    await drawCertificateOnCanvas(canvas, targets[i], options);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(dataUrl, 'JPEG', 0, 0, 297, 210);
  }

  doc.save(filename);
}

export async function generateSingleCertificatePdf(
  entry: CertificateEntry,
  options: CertificateDesignOptions
): Promise<void> {
  const safeName = entry.studentName.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 32) || 'Winner';
  const safeEvent = entry.eventName.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 24) || 'Event';
  return generateWinnerCertificatesPdf(
    [entry],
    { ...options, blankMode: false },
    `Certificate-${entry.place}-Group-${entry.groupCode}-${safeEvent}-${safeName}.pdf`
  );
}
