import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type {
  FoodCouponAllocationRecord,
  FoodCouponRecipientGroup,
  PortalConfig,
  RoomAllocationCategory,
  RoomAllocationRecord,
} from '../types/sports';

// Royal Saffron & Institutional Ink palette (aligned with North 24 Parganas 42nd Annual Sports 2026)
const OCHRE_DEEP: [number, number, number] = [184, 66, 8]; // #B84208
const SAFFRON: [number, number, number] = [234, 88, 12]; // #EA580C
const INK_DARK: [number, number, number] = [41, 21, 7]; // #291507
const MUTED_INK: [number, number, number] = [107, 90, 78]; // #6B5A4E
const SOFT_SAND: [number, number, number] = [255, 247, 237]; // #FFF7ED
const LINE_WARM: [number, number, number] = [231, 213, 196];

export const ROOM_CATEGORY_LABELS: Record<RoomAllocationCategory, string> = {
  participants: 'Participants Rest Room',
  boys_rest: 'Boys Participants Room',
  girls_rest: 'Girls Participants Room',
  coordinators: 'Sub-Division Co-Ordinators Room',
  officials: 'District Officials & DPSC Room',
  judges: 'Technical Judges Room',
  vip_dignitaries: 'VIP / Dignitaries Lounge',
  medical_control: 'Medical / Control Desk',
};

export const FOOD_RECIPIENT_LABELS: Record<FoodCouponRecipientGroup, string> = {
  participants: 'Participants (Athletes)',
  coordinators: 'Sub-Division / Circle Co-Ordinators',
  escort_teachers: 'Escort Teachers',
  officials: 'District Officials & DPSC Staff',
  judges: 'Technical Judges',
  vip_dignitaries: 'VIPs & Hon’ble Dignitaries',
  volunteers_staff: 'Ground Volunteers & Staff',
};

function cleanAscii(val: string | undefined | null, fallback = '—'): string {
  const s = (val || '').replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  return s || fallback;
}

function drawLandscapeHeader(
  doc: jsPDF,
  config: PortalConfig,
  title: string,
  subtitle: string
): number {
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(...OCHRE_DEEP);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setFillColor(...SAFFRON);
  doc.rect(0, 24, pageW, 1.8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(cleanAscii(config.seasonLabel, 'North 24 Parganas 42nd Annual Sports 2026'), 12, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `${cleanAscii(config.districtLabel || config.circleName)}  |  Venue: ${cleanAscii(config.venue)}  |  Dates: ${cleanAscii(config.eventDates)}`,
    12,
    17
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(cleanAscii(title), pageW - 12, 10.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(cleanAscii(subtitle), pageW - 12, 17, { align: 'right' });

  doc.setTextColor(...INK_DARK);
  return 31;
}

function addFooterNumbers(doc: jsPDF, footerNote: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const timestamp = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE_WARM);
    doc.setLineWidth(0.3);
    doc.line(12, pageH - 11, pageW - 12, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_INK);
    doc.text(`${cleanAscii(footerNote)}  ·  Generated: ${timestamp}`, 12, pageH - 6.5);
    doc.text(`Page ${i} of ${totalPages}`, pageW - 12, pageH - 6.5, { align: 'right' });
  }
}

/**
 * 1. Master Room Allocation Chart PDF (A4 Landscape)
 */
export function generateRoomAllocationMasterPdf(
  rooms: RoomAllocationRecord[],
  config: PortalConfig,
  filterLabel = 'All Sub-Divisions & Categories'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawLandscapeHeader(
    doc,
    config,
    'PRE-SPORTS DAY ROOM ALLOCATION CHART',
    `Scope: ${filterLabel} · Total Rooms: ${rooms.length}`
  );

  const totalCapacity = rooms.reduce((sum, r) => sum + (Number(r.capacity) || 0), 0);
  const totalAllocated = rooms.reduce((sum, r) => sum + (Number(r.allocatedCount) || 0), 0);
  const readyCount = rooms.filter((r) => r.status === 'ready' || r.status === 'occupied').length;

  // Compact summary strip
  doc.setFillColor(...SOFT_SAND);
  doc.setDrawColor(...LINE_WARM);
  doc.roundedRect(12, startY, 273, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...OCHRE_DEEP);
  doc.text(
    `Total Rooms: ${rooms.length}   |   Total Capacity: ${totalCapacity}   |   Allocated Headcount: ${totalAllocated}   |   Ready / Occupied: ${readyCount} / ${rooms.length}`,
    16,
    startY + 6.3
  );

  const sorted = [...rooms].sort(
    (a, b) =>
      a.buildingOrBlock.localeCompare(b.buildingOrBlock) ||
      a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
  );

  const rows = sorted.map((room, idx) => [
    String(idx + 1),
    `${cleanAscii(room.roomNumber)}\n${cleanAscii(room.buildingOrBlock)}${room.floor ? ` (${cleanAscii(room.floor)})` : ''}`,
    `${cleanAscii(room.subDivisionName)}\n${
      room.circleNames && room.circleNames.length > 0
        ? `Circles: ${cleanAscii(room.circleNames.join(', '))}`
        : 'All / Sub-Div Wide'
    }`,
    `${ROOM_CATEGORY_LABELS[room.category] || room.category}\n[${room.genderRestriction}]`,
    `${room.allocatedCount} / ${room.capacity}`,
    `${cleanAscii(room.coordinatorOrInCharge, 'Not Assigned')}${
      room.contactPhone ? `\nPh: ${cleanAscii(room.contactPhone)}` : ''
    }`,
    cleanAscii(room.facilities || room.remarks, 'Standard Setup'),
    room.status.toUpperCase(),
  ]);

  autoTable(doc, {
    startY: startY + 13,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [
      [
        'Sl',
        'Room & Building / Floor',
        'Sub-Division & Allocated Circles',
        'Category & Gender',
        'Alloc / Cap',
        'Co-Ordinator / In-Charge',
        'Facilities & Notes',
        'Status',
      ],
    ],
    body: rows.length > 0 ? rows : [['—', 'No rooms allocated yet', '', '', '', '', '', '']],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.6,
      textColor: INK_DARK,
      lineColor: LINE_WARM,
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: OCHRE_DEEP,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [253, 250, 246],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 42 },
      2: { cellWidth: 62 },
      3: { cellWidth: 38 },
      4: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 42 },
      6: { cellWidth: 41 },
      7: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
    },
  });

  addFooterNumbers(doc, 'North 24 Parganas DPSC · Pre-Sports Room Allocation Master Chart');
  doc.save(`N24P-Sports-2026-Room-Allocation-Chart-${rooms.length}.pdf`);
}

/**
 * 2. Printable A4 Landscape Room Door Placards (1 Bold Poster per Room for Sticking on Doors)
 */
export function generateRoomDoorPlacardsPdf(
  rooms: RoomAllocationRecord[],
  config: PortalConfig
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const sorted = [...rooms].sort(
    (a, b) =>
      a.buildingOrBlock.localeCompare(b.buildingOrBlock) ||
      a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
  );

  if (sorted.length === 0) {
    drawLandscapeHeader(doc, config, 'ROOM DOOR PLACARDS', 'No rooms available');
    doc.save('N24P-Sports-2026-Room-Door-Placards.pdf');
    return;
  }

  sorted.forEach((room, idx) => {
    if (idx > 0) doc.addPage();

    // Outer Royal Saffron institutional frame
    doc.setFillColor(255, 253, 250);
    doc.rect(0, 0, pageW, pageH, 'F');

    doc.setDrawColor(...OCHRE_DEEP);
    doc.setLineWidth(2.4);
    doc.rect(10, 10, pageW - 20, pageH - 20);
    doc.setDrawColor(...SAFFRON);
    doc.setLineWidth(0.6);
    doc.rect(13, 13, pageW - 26, pageH - 26);

    // Top Official Banner
    doc.setFillColor(...OCHRE_DEEP);
    doc.rect(13, 13, pageW - 26, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(
      cleanAscii(config.seasonLabel, 'NORTH 24 PARGANAS 42ND ANNUAL SPORTS 2026').toUpperCase(),
      pageW / 2,
      24,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text(
      `${cleanAscii(config.districtLabel || config.circleName)}  ·  ${cleanAscii(config.venue)}`,
      pageW / 2,
      33,
      { align: 'center' }
    );

    // Giant Room Number & Building Strip
    doc.setFillColor(...SOFT_SAND);
    doc.setDrawColor(...SAFFRON);
    doc.setLineWidth(0.8);
    doc.roundedRect(22, 46, pageW - 44, 34, 3, 3, 'FD');

    doc.setTextColor(...OCHRE_DEEP);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(34);
    doc.text(cleanAscii(room.roomNumber).toUpperCase(), pageW / 2, 64, { align: 'center' });

    doc.setTextColor(...MUTED_INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(
      `${cleanAscii(room.buildingOrBlock)}${room.floor ? `  ·  ${cleanAscii(room.floor)}` : ''}`,
      pageW / 2,
      74.5,
      { align: 'center' }
    );

    // Category & Gender Banner
    doc.setTextColor(...SAFFRON);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(
      `${(ROOM_CATEGORY_LABELS[room.category] || room.category).toUpperCase()}  (${room.genderRestriction.toUpperCase()})`,
      pageW / 2,
      94,
      { align: 'center' }
    );

    // Sub-Division Huge Callout
    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.text(cleanAscii(room.subDivisionName).toUpperCase(), pageW / 2, 113, { align: 'center' });

    // Circle List Box
    const circleText =
      room.circleNames && room.circleNames.length > 0
        ? `CIRCLES: ${cleanAscii(room.circleNames.join('  •  '))}`
        : 'ALL CIRCLES / DESIGNATED DELEGATION';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...OCHRE_DEEP);
    const wrappedCircles = doc.splitTextToSize(circleText, pageW - 56);
    doc.text(wrappedCircles.slice(0, 3), pageW / 2, 127, { align: 'center' });

    // Footer Metadata Box (In-Charge, Capacity, Facilities)
    doc.setDrawColor(...LINE_WARM);
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.roundedRect(22, 152, pageW - 44, 34, 2.5, 2.5, 'FD');

    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(
      `In-Charge / Co-Ordinator: ${cleanAscii(room.coordinatorOrInCharge, 'Sub-Division Co-Ordinator')}${
        room.contactPhone ? `   |   Ph: ${cleanAscii(room.contactPhone)}` : ''
      }`,
      28,
      163
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(...MUTED_INK);
    doc.text(
      `Allocated Headcount: ${room.allocatedCount}   |   Room Capacity: ${room.capacity}   |   Facilities: ${cleanAscii(
        room.facilities,
        'Drinking Water, Seating & Rest Setup'
      )}`,
      28,
      174
    );

    if (room.remarks) {
      doc.setFontSize(9.5);
      doc.text(`Note: ${cleanAscii(room.remarks)}`, 28, 182.5);
    }
  });

  doc.save(`N24P-Sports-2026-Room-Door-Placards-${sorted.length}.pdf`);
}

/**
 * 3. Food Coupon Allocation Master Register PDF (A4 Landscape with Handover Signature Column)
 */
export function generateFoodCouponRegisterPdf(
  allocations: FoodCouponAllocationRecord[],
  config: PortalConfig,
  filterLabel = 'All Sub-Divisions & Recipient Groups'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawLandscapeHeader(
    doc,
    config,
    'FOOD COUPON ALLOCATION & HANDOVER REGISTER',
    `Scope: ${filterLabel} · Packets: ${allocations.length}`
  );

  const sumBreakfast = allocations.reduce((s, a) => s + (a.breakfastCount || 0), 0);
  const sumLunch = allocations.reduce((s, a) => s + (a.lunchCount || 0), 0);
  const sumTiffin = allocations.reduce((s, a) => s + (a.tiffinSnacksCount || 0), 0);
  const sumTea = allocations.reduce((s, a) => s + (a.teaWaterCount || 0), 0);
  const sumTotal = allocations.reduce((s, a) => s + (a.totalCoupons || 0), 0);

  doc.setFillColor(...SOFT_SAND);
  doc.setDrawColor(...LINE_WARM);
  doc.roundedRect(12, startY, 273, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...OCHRE_DEEP);
  doc.text(
    `Breakfast: ${sumBreakfast}   |   Lunch: ${sumLunch}   |   Tiffin / Snacks: ${sumTiffin}   |   Tea & Water: ${sumTea}   |   Grand Total Coupons: ${sumTotal}`,
    16,
    startY + 6.3
  );

  const sorted = [...allocations].sort(
    (a, b) =>
      a.subDivisionName.localeCompare(b.subDivisionName) ||
      (a.circleName || '').localeCompare(b.circleName || '') ||
      a.allocationCode.localeCompare(b.allocationCode)
  );

  const rows = sorted.map((item, idx) => [
    String(idx + 1),
    `${cleanAscii(item.allocationCode)}\n${cleanAscii(item.mealDay)}`,
    `${cleanAscii(item.subDivisionName)}${item.circleName ? `\nCircle: ${cleanAscii(item.circleName)}` : ''}`,
    `${cleanAscii(item.recipientLabel)}\n[${FOOD_RECIPIENT_LABELS[item.recipientGroup] || item.recipientGroup}]`,
    String(item.breakfastCount),
    String(item.lunchCount),
    String(item.tiffinSnacksCount),
    String(item.teaWaterCount),
    String(item.totalCoupons),
    `${cleanAscii(item.inChargeName, 'Co-Ordinator')}${item.inChargePhone ? `\nPh: ${cleanAscii(item.inChargePhone)}` : ''}${
      item.counterLocation ? `\nCtr: ${cleanAscii(item.counterLocation)}` : ''
    }`,
    item.distributionStatus === 'handed_over'
      ? `HANDED OVER\n${cleanAscii(item.handedOverTo, '')}`
      : item.distributionStatus.toUpperCase(),
    '',
  ]);

  autoTable(doc, {
    startY: startY + 13,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [
      [
        'Sl',
        'Code / Day',
        'Sub-Division & Circle',
        'Recipient Unit / Group',
        'B.Fast',
        'Lunch',
        'Tiffin',
        'Tea',
        'Total',
        'In-Charge & Counter',
        'Status',
        'Receiver Sign',
      ],
    ],
    body: rows.length > 0 ? rows : [['—', 'No food coupon allocations yet', '', '', '0', '0', '0', '0', '0', '', '', '']],
    foot: [
      [
        '',
        'TOTAL',
        `${allocations.length} Packets`,
        '',
        String(sumBreakfast),
        String(sumLunch),
        String(sumTiffin),
        String(sumTea),
        String(sumTotal),
        '',
        '',
        '',
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      cellPadding: 2.3,
      textColor: INK_DARK,
      lineColor: LINE_WARM,
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: OCHRE_DEEP,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
    },
    footStyles: {
      fillColor: SOFT_SAND,
      textColor: OCHRE_DEEP,
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [253, 250, 246],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 26 },
      2: { cellWidth: 42 },
      3: { cellWidth: 44 },
      4: { cellWidth: 13, halign: 'right' },
      5: { cellWidth: 13, halign: 'right' },
      6: { cellWidth: 13, halign: 'right' },
      7: { cellWidth: 13, halign: 'right' },
      8: { cellWidth: 15, halign: 'right', fontStyle: 'bold' },
      9: { cellWidth: 38 },
      10: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      11: { cellWidth: 25 },
    },
  });

  addFooterNumbers(doc, 'North 24 Parganas DPSC · Food Coupon Allocation & Handover Register');
  doc.save(`N24P-Sports-2026-Food-Coupon-Register-${allocations.length}.pdf`);
}

type MealTicketKind = 'BREAKFAST' | 'LUNCH' | 'TIFFIN' | 'TEA';

interface PrintableTicket {
  serialNo: string;
  mealKind: MealTicketKind;
  mealLabel: string;
  subDivisionName: string;
  circleName: string;
  recipientGroupLabel: string;
  recipientLabel: string;
  mealDay: string;
  counterLocation: string;
  allocationCode: string;
}

const MEAL_COLORS: Record<
  MealTicketKind,
  { header: [number, number, number]; accent: [number, number, number]; bg: [number, number, number]; shortCode: string }
> = {
  BREAKFAST: {
    header: [180, 83, 9], // Warm Amber-Saffron
    accent: [217, 119, 6],
    bg: [255, 251, 235],
    shortCode: 'BF',
  },
  LUNCH: {
    header: [184, 66, 8], // Royal Saffron / Deep Ochre
    accent: [234, 88, 12],
    bg: [255, 247, 237],
    shortCode: 'LN',
  },
  TIFFIN: {
    header: [21, 128, 61], // Emerald Green
    accent: [22, 163, 74],
    bg: [240, 253, 244],
    shortCode: 'TF',
  },
  TEA: {
    header: [30, 58, 138], // Institutional Navy
    accent: [37, 99, 235],
    bg: [239, 246, 255],
    shortCode: 'TW',
  },
};

/**
 * 4. Printable Cut-Ready QR Food Coupon Tickets PDF (A4 Portrait — 8 Tickets per Page, 2x4 Grid)
 */
export async function generateFoodCouponTicketsPdf(
  allocations: FoodCouponAllocationRecord[],
  config: PortalConfig,
  options?: {
    mealFilter?: 'ALL' | MealTicketKind;
    maxTicketsCap?: number;
  }
): Promise<{ generatedCount: number; truncated: boolean }> {
  const mealFilter = options?.mealFilter ?? 'ALL';
  const maxCap = options?.maxTicketsCap ?? 400;

  const tickets: PrintableTicket[] = [];
  let truncated = false;

  const pushMeals = (
    item: FoodCouponAllocationRecord,
    mealKind: MealTicketKind,
    mealLabel: string,
    count: number
  ) => {
    if (count <= 0) return;
    if (mealFilter !== 'ALL' && mealFilter !== mealKind) return;
    const prefix = cleanAscii(item.serialPrefix || item.allocationCode, 'N24P')
      .toUpperCase()
      .replace(/[^A-Z0-9\-]/g, '')
      .slice(0, 18);
    const shortCode = MEAL_COLORS[mealKind].shortCode;
    for (let n = 1; n <= count; n++) {
      if (tickets.length >= maxCap) {
        truncated = true;
        return;
      }
      tickets.push({
        serialNo: `${prefix}-${shortCode}-${String(n).padStart(3, '0')}`,
        mealKind,
        mealLabel,
        subDivisionName: cleanAscii(item.subDivisionName),
        circleName: cleanAscii(item.circleName, 'All Circles'),
        recipientGroupLabel: FOOD_RECIPIENT_LABELS[item.recipientGroup] || item.recipientGroup,
        recipientLabel: cleanAscii(item.recipientLabel),
        mealDay: cleanAscii(item.mealDay, 'Sports Day'),
        counterLocation: cleanAscii(item.counterLocation, 'Main Food Pavilion'),
        allocationCode: cleanAscii(item.allocationCode),
      });
    }
  };

  for (const item of allocations) {
    pushMeals(item, 'BREAKFAST', 'BREAKFAST COUPON', item.breakfastCount || 0);
    pushMeals(item, 'LUNCH', 'LUNCH COUPON', item.lunchCount || 0);
    pushMeals(item, 'TIFFIN', 'TIFFIN & SNACKS', item.tiffinSnacksCount || 0);
    pushMeals(item, 'TEA', 'TEA & WATER', item.teaWaterCount || 0);
    if (truncated) break;
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  if (tickets.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('No Food Coupons Selected for Printing', pageW / 2, 40, { align: 'center' });
    doc.save('N24P-Sports-2026-Food-Coupons.pdf');
    return { generatedCount: 0, truncated: false };
  }

  // Generate QR codes efficiently (cache by allocationCode + mealKind to keep large PDFs instant while keeping unique serial text printed!)
  const qrCache = new Map<string, string>();
  const getQr = async (t: PrintableTicket): Promise<string | null> => {
    const cacheKey = `${t.allocationCode}__${t.mealKind}`;
    if (qrCache.has(cacheKey)) return qrCache.get(cacheKey)!;
    try {
      const payload = `N24P26|${t.allocationCode}|${t.mealKind}|${t.subDivisionName}|${t.circleName}`;
      const dataUrl = await QRCode.toDataURL(payload, {
        width: 120,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#291507', light: '#FFFFFF' },
      });
      qrCache.set(cacheKey, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  };

  // A4 Portrait (210 x 297 mm) -> 2 columns x 4 rows = 8 tickets per page
  const marginX = 10;
  const marginY = 12;
  const gapX = 6;
  const gapY = 6;
  const cardW = (pageW - marginX * 2 - gapX) / 2; // 92 mm
  const cardH = (pageH - marginY * 2 - gapY * 3) / 4; // 63.75 mm

  for (let i = 0; i < tickets.length; i++) {
    const slot = i % 8;
    if (i > 0 && slot === 0) {
      doc.addPage();
    }
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const t = tickets[i];
    const palette = MEAL_COLORS[t.mealKind];

    // Card background & dashed cut border
    doc.setFillColor(...palette.bg);
    doc.setDrawColor(...palette.accent);
    doc.setLineWidth(0.45);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    // Header band
    doc.setFillColor(...palette.header);
    doc.roundedRect(x, y, cardW, 13.5, 2.5, 2.5, 'F');
    doc.rect(x, y + 8, cardW, 5.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(t.mealLabel, x + 3.5, y + 5.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(
      cleanAscii(config.seasonLabel, 'North 24 Parganas 42nd Annual Sports 2026').slice(0, 44),
      x + 3.5,
      y + 10.6
    );

    // Meal Day badge top-right inside header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text(t.mealDay.slice(0, 14).toUpperCase(), x + cardW - 3.5, y + 6, { align: 'right' });

    // QR Code right side
    const qrSize = 22;
    const qrX = x + cardW - qrSize - 3.5;
    const qrY = y + 17;
    const qrDataUrl = await getQr(t);
    if (qrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...LINE_WARM);
      doc.rect(qrX - 1, qrY - 1, qrSize + 2, qrSize + 2, 'FD');
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
    }

    // Left details block
    const textMaxW = cardW - qrSize - 11;
    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(t.subDivisionName.slice(0, 26).toUpperCase(), x + 3.5, y + 20.5);

    doc.setTextColor(...palette.header);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text(`Circle: ${t.circleName.slice(0, 28)}`, x + 3.5, y + 25.5);

    doc.setTextColor(...INK_DARK);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const labelLines = doc.splitTextToSize(t.recipientLabel, textMaxW);
    doc.text(labelLines.slice(0, 2), x + 3.5, y + 30.8);

    doc.setTextColor(...MUTED_INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.text(`Category: ${t.recipientGroupLabel.slice(0, 30)}`, x + 3.5, y + 39.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.text(`Counter: ${t.counterLocation.slice(0, 32)}`, x + 3.5, y + 44.2);

    // Bottom Serial Number & Validity Strip
    doc.setDrawColor(...LINE_WARM);
    doc.setLineWidth(0.25);
    doc.line(x + 3, y + cardH - 11.5, x + cardW - 3, y + cardH - 11.5);

    doc.setTextColor(...INK_DARK);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.text(`NO: ${t.serialNo}`, x + 3.5, y + cardH - 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...MUTED_INK);
    doc.text('Valid for 1 serving only · Non-transferable', x + cardW - 3.5, y + cardH - 6.2, {
      align: 'right',
    });

    doc.setFontSize(6);
    doc.text(
      `Batch: ${t.allocationCode}  ·  ${cleanAscii(config.eventDates)}`,
      x + 3.5,
      y + cardH - 2.3
    );
  }

  doc.save(`N24P-Sports-2026-Food-Coupons-${mealFilter}-${tickets.length}.pdf`);
  return { generatedCount: tickets.length, truncated };
}
