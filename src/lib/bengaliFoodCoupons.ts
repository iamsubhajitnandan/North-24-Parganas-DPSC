import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { BengaliFoodCouponType } from '../types/sports';

export const BENGALI_FOOD_COUPON_TEMPLATE_PATH =
  '/assets/aistudio/Untitled_design_20261219_153058_0000_c2dadf42.png';

export const DEFAULT_BENGALI_COUPON_DATE = '২৪/১২/২০২৬';
export const DEFAULT_BENGALI_COUPON_VENUE = 'বারাসাত স্টেডিয়াম (বিদ্যাসাগর ক্রীড়াঙ্গন)';

export const MIN_BENGALI_COUPONS_PER_PAGE = 10;
export const MAX_BENGALI_COUPONS_PER_PAGE = 50;

export interface BengaliCouponThemeSpec {
  type: BengaliFoodCouponType;
  codePrefix: string;
  orderNumberBn: string;
  labelBn: string;
  plaqueTitleBn: string;
  plaqueSubBn: string;
  plaqueSubEn: string;
  stubShortBn: string;
  primaryHex: string;
  primaryDarkHex: string;
  primaryLightHex: string;
  tintRgb: [number, number, number];
  /** Target hue in degrees [0..360] for shifting maroon border pixels (null = keep original maroon) */
  borderShiftHueDeg: number | null;
  /** Subtle saturation multiplier for shifted borders */
  borderSatScale: number;
  /** Subtle cream background tint [r, g, b, alpha] applied outside logo/text */
  canvasTintRgba: [number, number, number, number];
  /** Short badge CSS classes for UI */
  uiCardBorder: string;
  uiCardBg: string;
  uiSwatchBg: string;
  uiText: string;
}

export const BENGALI_COUPON_THEMES: Record<BengaliFoodCouponType, BengaliCouponThemeSpec> = {
  lunch_dine_in: {
    type: 'lunch_dine_in',
    codePrefix: 'N24P-LDI',
    orderNumberBn: '১',
    labelBn: 'দুপুরের খাবার (বসে খাওয়া)',
    plaqueTitleBn: 'দুপুরের খাবার',
    plaqueSubBn: '(বসে খাওয়া)',
    plaqueSubEn: 'LUNCH · DINE IN',
    stubShortBn: 'বসে খাওয়া',
    primaryHex: '#7A1618',
    primaryDarkHex: '#4F0B0D',
    primaryLightHex: '#FBEAEA',
    tintRgb: [122, 22, 24],
    borderShiftHueDeg: null,
    borderSatScale: 1,
    canvasTintRgba: [122, 22, 24, 0],
    uiCardBorder: 'border-red-900/35',
    uiCardBg: 'bg-red-50/50',
    uiSwatchBg: 'bg-[#7A1618]',
    uiText: 'text-[#7A1618]',
  },
  lunch_parcel: {
    type: 'lunch_parcel',
    codePrefix: 'N24P-LPR',
    orderNumberBn: '২',
    labelBn: 'দুপুরের খাবার (পার্সেল)',
    plaqueTitleBn: 'দুপুরের খাবার',
    plaqueSubBn: '(পার্সেল)',
    plaqueSubEn: 'LUNCH · PARCEL',
    stubShortBn: 'পার্সেল',
    primaryHex: '#0B5D3B',
    primaryDarkHex: '#063B25',
    primaryLightHex: '#E8F6EE',
    tintRgb: [11, 93, 59],
    borderShiftHueDeg: 154,
    borderSatScale: 1.08,
    canvasTintRgba: [16, 128, 78, 0.05],
    uiCardBorder: 'border-emerald-800/35',
    uiCardBg: 'bg-emerald-50/50',
    uiSwatchBg: 'bg-[#0B5D3B]',
    uiText: 'text-[#0B5D3B]',
  },
  tiffin: {
    type: 'tiffin',
    codePrefix: 'N24P-TFN',
    orderNumberBn: '৩',
    labelBn: 'টিফিন',
    plaqueTitleBn: 'টিফিন',
    plaqueSubBn: '(জলখাবার)',
    plaqueSubEn: 'TIFFIN · SNACKS',
    stubShortBn: 'টিফিন',
    primaryHex: '#123C7A',
    primaryDarkHex: '#0A244D',
    primaryLightHex: '#EAF1FC',
    tintRgb: [18, 60, 122],
    borderShiftHueDeg: 214,
    borderSatScale: 1.12,
    canvasTintRgba: [24, 82, 168, 0.055],
    uiCardBorder: 'border-blue-900/35',
    uiCardBg: 'bg-blue-50/50',
    uiSwatchBg: 'bg-[#123C7A]',
    uiText: 'text-[#123C7A]',
  },
};

export const BENGALI_COUPON_TYPE_LIST: BengaliCouponThemeSpec[] = [
  BENGALI_COUPON_THEMES.lunch_dine_in,
  BENGALI_COUPON_THEMES.lunch_parcel,
  BENGALI_COUPON_THEMES.tiffin,
];

export interface BengaliCouponGridLayout {
  perPage: number;
  cols: number;
  rows: number;
  orientation: 'portrait' | 'landscape';
  pageW: number;
  pageH: number;
  marginX: number;
  marginY: number;
  gapX: number;
  gapY: number;
  couponW: number;
  couponH: number;
}

export interface BengaliGeneratedCouponItem {
  couponCode: string;
  couponType: BengaliFoodCouponType;
  typeLabelBn: string;
  slNo: number;
  batchId: string;
  validDateBn: string;
  venueBn: string;
  verifyUrl: string;
}

const COUPON_ASPECT = 16 / 9; // Matches 4096x2304 template exactly

export function clampBengaliCouponsPerPage(value: number): number {
  if (!Number.isFinite(value)) return 20;
  return Math.min(
    MAX_BENGALI_COUPONS_PER_PAGE,
    Math.max(MIN_BENGALI_COUPONS_PER_PAGE, Math.round(value))
  );
}

/**
 * Evaluates both Portrait & Landscape A4 sheets and selects the exact cols × rows grid
 * that maximizes individual 16:9 coupon physical area with clean dashed cut gutters.
 */
export function computeBengaliCouponGrid(requestedPerPage: number): BengaliCouponGridLayout {
  const target = clampBengaliCouponsPerPage(requestedPerPage);
  const gap = target >= 36 ? 1.8 : target >= 24 ? 2.4 : 3.2;
  const margin = target >= 36 ? 4.5 : 6.0;

  let best: BengaliCouponGridLayout | null = null;
  let bestArea = -1;

  const candidates: Array<{ orientation: 'portrait' | 'landscape'; pageW: number; pageH: number }> = [
    { orientation: 'portrait', pageW: 210, pageH: 297 },
    { orientation: 'landscape', pageW: 297, pageH: 210 },
  ];

  for (const page of candidates) {
    const usableW = page.pageW - margin * 2;
    const usableH = page.pageH - margin * 2;

    for (let cols = 2; cols <= 8; cols++) {
      const rows = Math.ceil(target / cols);
      if (rows > 14) continue;
      // Avoid wildly sparse grids with huge wasted empty slots
      if (cols * rows - target > Math.max(cols, 4)) continue;

      const cellW = (usableW - gap * (cols - 1)) / cols;
      const cellH = (usableH - gap * (rows - 1)) / rows;
      if (cellW <= 20 || cellH <= 12) continue;

      // Fit exact 16:9 aspect ratio inside cell
      let couponW = cellW;
      let couponH = couponW / COUPON_ASPECT;
      if (couponH > cellH) {
        couponH = cellH;
        couponW = couponH * COUPON_ASPECT;
      }

      const area = couponW * couponH;
      if (area > bestArea + 0.01) {
        bestArea = area;
        best = {
          perPage: target,
          cols,
          rows,
          orientation: page.orientation,
          pageW: page.pageW,
          pageH: page.pageH,
          marginX: margin,
          marginY: margin,
          gapX: gap,
          gapY: gap,
          couponW,
          couponH,
        };
      }
    }
  }

  return (
    best ?? {
      perPage: target,
      cols: 4,
      rows: Math.ceil(target / 4),
      orientation: 'landscape',
      pageW: 297,
      pageH: 210,
      marginX: margin,
      marginY: margin,
      gapX: gap,
      gapY: gap,
      couponW: 68,
      couponH: 38.25,
    }
  );
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function formatCouponCode(type: BengaliFoodCouponType, slNo: number, yearSuffix = '26'): string {
  const theme = BENGALI_COUPON_THEMES[type];
  const padded = String(Math.max(1, Math.floor(slNo))).padStart(4, '0');
  return `${theme.codePrefix}-${yearSuffix}-${padded}`;
}

export function buildCouponVerifyUrl(couponCode: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/#verify-coupon?code=${encodeURIComponent(couponCode)}`;
  }
  return `https://www.n24pgsdpsc.in/#verify-coupon?code=${encodeURIComponent(couponCode)}`;
}

// ==================== TEMPLATE LOADER & COLOR-THEME ENGINE ====================

let templateImgPromise: Promise<HTMLImageElement> | null = null;
const themedBaseCache = new Map<BengaliFoodCouponType, HTMLCanvasElement>();

function loadTemplateImage(): Promise<HTMLImageElement> {
  if (templateImgPromise) return templateImgPromise;
  templateImgPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      templateImgPromise = null;
      reject(new Error('Unable to load the Bengali food coupon template image.'));
    };
    img.src = BENGALI_FOOD_COUPON_TEMPLATE_PATH;
  });
  return templateImgPromise;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      break;
    case gn:
      h = ((bn - rn) / d + 2) / 6;
      break;
    case bn:
      h = ((rn - gn) / d + 4) / 6;
      break;
  }
  return [h * 360, s, l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

const BASE_CANVAS_W = 1120;
const BASE_CANVAS_H = 630;

/**
 * Generates (and caches) a crisp 1120×630 base canvas for the specified coupon type.
 * - Keeps original maroon for `lunch_dine_in`
 * - Hue-shifts ONLY maroon/crimson border & lotus-frame pixels for `lunch_parcel` (emerald) and `tiffin` (sapphire)
 * - Strictly preserves the DPSC circular emblem, marigold garlands, gold plaques, thali plate, and black Bengali text
 */
async function getThemedBaseCanvas(type: BengaliFoodCouponType): Promise<HTMLCanvasElement> {
  const cached = themedBaseCache.get(type);
  if (cached) return cached;

  const img = await loadTemplateImage();
  const theme = BENGALI_COUPON_THEMES[type];

  const canvas = document.createElement('canvas');
  canvas.width = BASE_CANVAS_W;
  canvas.height = BASE_CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available.');
  }

  ctx.drawImage(img, 0, 0, BASE_CANVAS_W, BASE_CANVAS_H);

  if (theme.borderShiftHueDeg !== null) {
    const imgData = ctx.getImageData(0, 0, BASE_CANVAS_W, BASE_CANVAS_H);
    const data = imgData.data;
    const targetHue = theme.borderShiftHueDeg;
    const satScale = theme.borderSatScale;
    const [tr, tg, tb, ta] = theme.canvasTintRgba;

    for (let y = 0; y < BASE_CANVAS_H; y++) {
      const ny = y / BASE_CANVAS_H;
      for (let x = 0; x < BASE_CANVAS_W; x++) {
        const nx = x / BASE_CANVAS_W;

        // Protect DPSC circular logo (top-left) so official emblem keeps 100% authentic colors
        const ldx = (nx - 0.144) / 0.068;
        const ldy = (ny - 0.252) / 0.118;
        if (ldx * ldx + ldy * ldy <= 1.0) continue;

        // Protect thali meal illustration (bottom-right of main stub)
        const tdx = (nx - 0.674) / 0.056;
        const tdy = (ny - 0.90) / 0.095;
        if (tdx * tdx + tdy * tdy <= 1.0) continue;

        // Protect top marigold garland zone where bright orange flowers hang
        const inGarland = ny < 0.115 && nx > 0.12 && nx < 0.72;
        const inSideGarland = (nx > 0.032 && nx < 0.07 && ny > 0.07 && ny < 0.43) ||
          (nx > 0.68 && nx < 0.725 && ny > 0.07 && ny < 0.43);

        const idx = (y * BASE_CANVAS_W + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const [h, s, l] = rgbToHsl(r, g, b);

        // Preserve pure dark black/gray text cleanly
        if (l < 0.16 && s < 0.35) continue;

        // Target maroon/crimson/rusty-red pixels (hue near 0°/360°, not yellow/gold/orange flowers)
        const isDeepRedMaroon =
          (h <= 18 || h >= 332) &&
          s >= 0.22 &&
          l >= 0.10 &&
          l <= 0.62 &&
          !inGarland &&
          !inSideGarland;

        if (isDeepRedMaroon) {
          const [nr, ng, nb] = hslToRgb(targetHue, Math.min(0.95, s * satScale), l);
          data[idx] = nr;
          data[idx + 1] = ng;
          data[idx + 2] = nb;
          continue;
        }

        // Also gently tint the outer parchment border frame edge if reddish-brown
        const isNearOuterEdge = nx < 0.055 || nx > 0.945 || ny < 0.065 || ny > 0.935;
        if (isNearOuterEdge && (h <= 26 || h >= 328) && s >= 0.18 && l <= 0.56) {
          const [nr, ng, nb] = hslToRgb(targetHue, Math.min(0.9, s * satScale), l);
          data[idx] = nr;
          data[idx + 1] = ng;
          data[idx + 2] = nb;
          continue;
        }

        // Apply an ultra-subtle harmonious tint to bright ivory/cream paper so the 3 types read differently at a glance
        if (ta > 0 && l > 0.80 && !(nx > 0.755 && nx < 0.945 && ny > 0.10 && ny < 0.67)) {
          data[idx] = Math.round(r * (1 - ta) + tr * ta);
          data[idx + 1] = Math.round(g * (1 - ta) + tg * ta);
          data[idx + 2] = Math.round(b * (1 - ta) + tb * ta);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  // Crisp outer color-identification hairline frame so stacks sort instantly from a distance
  ctx.save();
  ctx.strokeStyle = theme.primaryHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, BASE_CANVAS_W - 10, BASE_CANVAS_H - 10);
  ctx.strokeStyle = '#E6B84C';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(12, 12, BASE_CANVAS_W - 24, BASE_CANVAS_H - 24);
  ctx.restore();

  themedBaseCache.set(type, canvas);
  return canvas;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

async function ensureBengaliFontsReady(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1800)),
      ]);
    } catch {
      // ignore font loading timeout
    }
  }
}

/**
 * Renders ONE complete Bengali Food Coupon (with theme color, Bengali type title,
 * custom date if overridden, unique serial number, and scannable verifiable QR code)
 * onto an offscreen canvas and returns a JPEG data URL.
 */
export async function renderBengaliCouponDataUrl(
  item: BengaliGeneratedCouponItem,
  options?: { quality?: number; scale?: number }
): Promise<string> {
  await ensureBengaliFontsReady();
  const base = await getThemedBaseCanvas(item.couponType);
  const theme = BENGALI_COUPON_THEMES[item.couponType];

  const scale = options?.scale ?? 1;
  const W = Math.round(BASE_CANVAS_W * scale);
  const H = Math.round(BASE_CANVAS_H * scale);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.drawImage(base, 0, 0, W, H);

  const sx = (f: number) => f * W;
  const sy = (f: number) => f * H;

  // 1. Central Ornate Gold Plaque — theme-colored Bengali Meal Type Ribbon
  const px = sx(0.118);
  const py = sy(0.45);
  const pw = sx(0.528);
  const ph = sy(0.15);

  ctx.save();
  const grad = ctx.createLinearGradient(px, py, px, py + ph);
  grad.addColorStop(0, theme.primaryHex);
  grad.addColorStop(1, theme.primaryDarkHex);
  drawRoundedRect(ctx, px, py, pw, ph, sy(0.022));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#F2CE6B';
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.stroke();

  // Bengali meal title centered inside plaque
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const centerX = px + pw / 2;

  if (item.couponType === 'tiffin') {
    ctx.font = `800 ${Math.round(sy(0.078))}px "Baloo Da 2", "Hind Siliguri", sans-serif`;
    ctx.fillText(`${theme.plaqueTitleBn} ${theme.plaqueSubBn}`, centerX, py + ph * 0.45);
    ctx.fillStyle = '#FCE6A4';
    ctx.font = `700 ${Math.round(sy(0.028))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(theme.plaqueSubEn, centerX, py + ph * 0.80);
  } else {
    ctx.font = `800 ${Math.round(sy(0.068))}px "Baloo Da 2", "Hind Siliguri", sans-serif`;
    ctx.fillText(`${theme.plaqueTitleBn} ${theme.plaqueSubBn}`, centerX, py + ph * 0.44);
    ctx.fillStyle = '#FCE6A4';
    ctx.font = `700 ${Math.round(sy(0.026))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(theme.plaqueSubEn, centerX, py + ph * 0.79);
  }
  ctx.restore();

  // 2. Custom Date Override (if changed from template's built-in ২৪/১২/২০২৬)
  const cleanDate = (item.validDateBn || '').trim();
  if (cleanDate && cleanDate !== DEFAULT_BENGALI_COUPON_DATE) {
    ctx.save();
    const dx = sx(0.258);
    const dy = sy(0.676);
    const dw = sx(0.254);
    const dh = sy(0.066);
    const dateGrad = ctx.createLinearGradient(dx, dy, dx, dy + dh);
    dateGrad.addColorStop(0, '#F6E09B');
    dateGrad.addColorStop(1, '#EAC973');
    drawRoundedRect(ctx, dx, dy, dw, dh, sy(0.008));
    ctx.fillStyle = dateGrad;
    ctx.fill();

    ctx.fillStyle = '#1E140B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(sy(0.041))}px "Hind Siliguri", "Baloo Da 2", sans-serif`;
    ctx.fillText(`তারিখ: ${cleanDate}`, dx + dw / 2, dy + dh / 2 + 1);
    ctx.restore();
  }

  // 3. Bottom-left subtle serial watermark strip for the main stub (stays linked even after tearing!)
  ctx.save();
  const msx = sx(0.165);
  const msy = sy(0.845);
  const msw = sx(0.43);
  const msh = sy(0.064);
  drawRoundedRect(ctx, msx, msy, msw, msh, sy(0.012));
  ctx.fillStyle = theme.primaryLightHex;
  ctx.fill();
  ctx.strokeStyle = theme.primaryHex;
  ctx.lineWidth = Math.max(1.2, 2 * scale);
  ctx.stroke();

  ctx.fillStyle = theme.primaryDarkHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(sy(0.028))}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `SL ${String(item.slNo).padStart(4, '0')}  ·  ${item.couponCode}`,
    msx + msw / 2,
    msy + msh / 2 + 0.5
  );
  ctx.restore();

  // 4. Right Tear-Off Stub Arch — Serial Banner + Verifiable QR Code + Unique Code + Bengali Short Label
  const stubCenterX = sx(0.852);

  // 4a. Serial header pill inside arch top
  const sbx = sx(0.768);
  const sby = sy(0.12);
  const sbw = sx(0.168);
  const sbh = sy(0.088);
  ctx.save();
  drawRoundedRect(ctx, sbx, sby, sbw, sbh, sy(0.014));
  ctx.fillStyle = theme.primaryHex;
  ctx.fill();
  ctx.fillStyle = '#FCE6A4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(sy(0.024))}px "Hind Siliguri", sans-serif`;
  ctx.fillText('ক্রমিক নং', stubCenterX, sby + sbh * 0.30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(sy(0.042))}px "JetBrains Mono", monospace`;
  ctx.fillText(String(item.slNo).padStart(4, '0'), stubCenterX, sby + sbh * 0.72);
  ctx.restore();

  // 4b. High-contrast scannable QR Code inside pure white quiet-zone card
  const qrBoxSize = sy(0.328);
  const qrBoxX = stubCenterX - qrBoxSize / 2;
  const qrBoxY = sy(0.232);
  const qrDataUrl = await QRCode.toDataURL(item.verifyUrl, {
    width: Math.max(180, Math.round(qrBoxSize * 1.6)),
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111111',
      light: '#FFFFFF',
    },
  });

  const qrImg = new Image();
  await new Promise<void>((resolve, reject) => {
    qrImg.onload = () => resolve();
    qrImg.onerror = () => reject(new Error('QR image failed to load'));
    qrImg.src = qrDataUrl;
  });

  ctx.save();
  drawRoundedRect(ctx, qrBoxX - 6 * scale, qrBoxY - 6 * scale, qrBoxSize + 12 * scale, qrBoxSize + 12 * scale, sy(0.016));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = theme.primaryHex;
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.stroke();
  ctx.drawImage(qrImg, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
  ctx.restore();

  // 4c. Compact verification code + Bengali type tag below QR
  ctx.save();
  ctx.fillStyle = theme.primaryDarkHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(sy(0.023))}px "JetBrains Mono", monospace`;
  ctx.fillText(item.couponCode, stubCenterX, sy(0.598));

  ctx.fillStyle = theme.primaryHex;
  ctx.font = `700 ${Math.round(sy(0.032))}px "Hind Siliguri", "Baloo Da 2", sans-serif`;
  ctx.fillText(theme.stubShortBn, stubCenterX, sy(0.648));
  ctx.restore();

  return canvas.toDataURL('image/jpeg', options?.quality ?? 0.88);
}

/**
 * Generates an A4 multi-page PDF pack of Bengali color-coded food coupons
 * with exact 10–50 coupons per page, dashed cut guidelines, and unique verifiable QR codes.
 */
export async function generateBengaliFoodCouponsPdf(
  items: BengaliGeneratedCouponItem[],
  options: {
    couponsPerPage: number;
    filename?: string;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<{ filename: string; pages: number; layout: BengaliCouponGridLayout }> {
  if (items.length === 0) {
    throw new Error('No coupons selected to generate.');
  }

  const layout = computeBengaliCouponGrid(options.couponsPerPage);
  const doc = new jsPDF({
    orientation: layout.orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Render crisp scale suited to physical print density (higher density needs smaller per-coupon px)
  const renderScale = layout.perPage >= 36 ? 0.62 : layout.perPage >= 24 ? 0.78 : 0.96;
  const quality = layout.perPage >= 36 ? 0.82 : 0.88;

  const totalPages = Math.ceil(items.length / layout.perPage);
  const gridTotalW = layout.cols * layout.couponW + (layout.cols - 1) * layout.gapX;
  const gridTotalH = layout.rows * layout.couponH + (layout.rows - 1) * layout.gapY;
  const startX = (layout.pageW - gridTotalW) / 2;
  const startY = (layout.pageH - gridTotalH) / 2;

  for (let i = 0; i < items.length; i++) {
    const slotIndex = i % layout.perPage;
    if (i > 0 && slotIndex === 0) {
      doc.addPage('a4', layout.orientation);
    }

    const row = Math.floor(slotIndex / layout.cols);
    const col = slotIndex % layout.cols;
    const x = startX + col * (layout.couponW + layout.gapX);
    const y = startY + row * (layout.couponH + layout.gapY);

    const dataUrl = await renderBengaliCouponDataUrl(items[i], { scale: renderScale, quality });
    doc.addImage(dataUrl, 'JPEG', x, y, layout.couponW, layout.couponH, undefined, 'FAST');

    // Light dashed scissors cut box around each coupon
    doc.setDrawColor(165, 155, 145);
    doc.setLineWidth(0.18);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(x - layout.gapX / 2, y - layout.gapY / 2, layout.couponW + layout.gapX, layout.couponH + layout.gapY);

    options.onProgress?.(i + 1, items.length);

    // Yield briefly every 6 coupons so the UI progress bar stays responsive
    if ((i + 1) % 6 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  // Reset dash pattern and add tiny footer page info on every page
  doc.setLineDashPattern([], 0);
  doc.setFontSize(6.5);
  doc.setTextColor(110, 100, 90);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.text(
      `North 24 Parganas DPSC 42nd Annual Sports 2026  |  QR Verified Food Coupons (${layout.perPage}/A4)  |  Page ${p} of ${totalPages}`,
      layout.pageW / 2,
      layout.pageH - 2.0,
      { align: 'center' }
    );
  }

  const filename =
    options.filename ||
    `N24P-DPSC-2026-Bengali-Food-Coupons-${layout.perPage}perA4-${items.length}pcs.pdf`;
  doc.save(filename);
  return { filename, pages: totalPages, layout };
}

/**
 * Exports a compact CSV register of all generated coupons for counter reconciliation.
 */
export function downloadBengaliCouponsCsv(items: BengaliGeneratedCouponItem[], filename?: string): void {
  const header = ['SL No', 'Coupon Code', 'Type Key', 'Bengali Type', 'Valid Date', 'Batch ID', 'Verification URL'];
  const rows = items.map((item) => [
    String(item.slNo),
    item.couponCode,
    item.couponType,
    item.typeLabelBn,
    item.validDateBn,
    item.batchId,
    item.verifyUrl,
  ]);
  const csv = [header, ...rows]
    .map((cols) => cols.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `N24P-DPSC-Food-Coupons-Register-${items.length}pcs.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
