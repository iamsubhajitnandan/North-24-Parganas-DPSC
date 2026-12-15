import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_PANCHAYATS,
  formatDobSlash,
  formatTime24To12,
  formatTimestamp,
  OFFICIAL_DPSC_LOGO_URL,
  REPORTING_DAY_LABEL,
} from '../data/defaults';
import type {
  AttendantRegistrationRecord,
  AttendantType,
  PortalConfig,
  StudentCheckinRecord,
  StudentEntry,
} from '../types/sports';

const OCHRE_DEEP: [number, number, number] = [184, 66, 8];
const SAFFRON: [number, number, number] = [234, 88, 12];
const INK_DARK: [number, number, number] = [41, 21, 7];
const OCHRE_TINT: [number, number, number] = [255, 247, 237];
const BORDER_WARM: [number, number, number] = [235, 208, 185];

function asciiSafe(text: string | undefined | null): string {
  return String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let cachedCrestDataUrl: string | null | undefined = undefined;

async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedCrestDataUrl !== undefined) return cachedCrestDataUrl;
  if (typeof window === 'undefined') {
    cachedCrestDataUrl = null;
    return null;
  }
  try {
    const dataUrl = await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const size = 240;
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
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, size, size);
          const scale = Math.min(size / img.width, size / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = OFFICIAL_DPSC_LOGO_URL;
    });
    cachedCrestDataUrl = dataUrl;
    return dataUrl;
  } catch {
    cachedCrestDataUrl = null;
    return null;
  }
}

function drawOfficialHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  portalConfig: PortalConfig,
  logoDataUrl: string | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...OCHRE_DEEP);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(...SAFFRON);
  doc.rect(0, 26, pageWidth, 1.6, 'F');

  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.circle(16, 13, 9.5, 'F');
      doc.addImage(logoDataUrl, 'PNG', 7, 4, 18, 18, undefined, 'FAST');
    } catch {
      // ignore crest render issue
    }
  }

  const textX = logoDataUrl ? 30 : 14;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(asciiSafe(title), textX, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(asciiSafe(subtitle), textX, 16.5);

  doc.setFontSize(7.5);
  doc.setTextColor(255, 237, 213);
  doc.text(
    asciiSafe(
      `${portalConfig.seasonLabel} | Reporting Date: ${REPORTING_DAY_LABEL} | Venue: ${portalConfig.venue}`
    ),
    textX,
    22
  );

  const generatedLabel = `Generated: ${new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })}`;
  doc.setFontSize(7.5);
  doc.setTextColor(255, 237, 213);
  doc.text(asciiSafe(generatedLabel), pageWidth - 10, 10.5, { align: 'right' });

  doc.setTextColor(...INK_DARK);
  return 32;
}

function stampPageFooters(doc: jsPDF, footerNote: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_WARM);
    doc.setLineWidth(0.3);
    doc.line(10, pageHeight - 10, pageWidth - 10, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 80, 50);
    doc.text(asciiSafe(footerNote), 10, pageHeight - 5.5);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 10, pageHeight - 5.5, { align: 'right' });
  }
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const bom = '\uFEFF';
  const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Complete 23/12/2026 Reporting Day & Document Verification Activity Report (Admin Only)
 */
export async function generateCompleteReportingDayReportPdf(
  students: StudentEntry[],
  checkins: StudentCheckinRecord[],
  attendants: AttendantRegistrationRecord[],
  portalConfig: PortalConfig
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoDataUrl = await loadLogoDataUrl();
  const checkinMap = new Map<string, StudentCheckinRecord>();
  checkins.forEach((c) => checkinMap.set(c.studentId, c));

  let y = drawOfficialHeader(
    doc,
    '23/12/2026 PRE-SPORTS REPORTING & VERIFICATION MASTER REPORT',
    'Complete Activity Register: Sub-Division Student Reporting, Room/Kit/Coupon, Verification & Guest/Guardian/Teacher Attendants',
    portalConfig,
    logoDataUrl
  );

  const subDivisions =
    portalConfig.panchayats.length > 0 ? portalConfig.panchayats : DEFAULT_PANCHAYATS;

  const totalStudents = students.length;
  const registeredCount = students.filter((s) => checkinMap.get(s.id)?.registered).length;
  const kitCount = students.filter((s) => checkinMap.get(s.id)?.sportsKitDistributed).length;
  const couponCount = students.filter((s) => checkinMap.get(s.id)?.foodCouponDistributed).length;
  const roomAllowedCount = students.filter((s) => checkinMap.get(s.id)?.roomEntryAllowed).length;
  const verifiedCount = students.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'verified').length;
  const discrepancyCount = students.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'discrepancy').length;

  // Section 1: Executive Summary KPI strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...OCHRE_DEEP);
  doc.text('1. EXECUTIVE SUMMARY (REPORTING DATE: 23/12/2026)', 10, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 10, right: 10 },
    head: [[
      'Total Submitted Students',
      'Reported & Registered',
      'Sports Kits Issued',
      'Food Coupons Issued',
      'Room Entry Allowed',
      'Docs Verified',
      'Discrepancy Flagged',
      'Guests / Guardians / Teachers',
    ]],
    body: [[
      String(totalStudents),
      String(registeredCount),
      String(kitCount),
      String(couponCount),
      String(roomAllowedCount),
      String(verifiedCount),
      String(discrepancyCount),
      `${attendants.length} (G:${attendants.filter((a) => a.attendantType === 'Guest').length} / Grd:${attendants.filter((a) => a.attendantType === 'Guardian').length} / T:${attendants.filter((a) => a.attendantType === 'Teacher').length})`,
    ]],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: 255, fontSize: 7.5, halign: 'center' },
    bodyStyles: { fontSize: 8.5, fontStyle: 'bold', halign: 'center', fillColor: OCHRE_TINT, textColor: INK_DARK },
  });

  // Section 2: Sub-Division Matrix
  const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 18;
  let nextY = afterKpiY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...OCHRE_DEEP);
  doc.text('2. SUB-DIVISION WISE REPORTING & VERIFICATION STATUS MATRIX', 10, nextY);
  nextY += 3;

  const matrixBody = subDivisions.map((sd) => {
    const subStudents = students.filter((s) => s.panchayatId === sd.id);
    const subReg = subStudents.filter((s) => checkinMap.get(s.id)?.registered).length;
    const subKit = subStudents.filter((s) => checkinMap.get(s.id)?.sportsKitDistributed).length;
    const subCoupon = subStudents.filter((s) => checkinMap.get(s.id)?.foodCouponDistributed).length;
    const subEntry = subStudents.filter((s) => checkinMap.get(s.id)?.roomEntryAllowed).length;
    const subVer = subStudents.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'verified').length;
    const subDisc = subStudents.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'discrepancy').length;
    const subAtt = attendants.filter((a) => a.subDivisionId === sd.id).length;
    return [
      asciiSafe(sd.name),
      String(subStudents.length),
      String(subReg),
      String(subKit),
      String(subCoupon),
      String(subEntry),
      String(subVer),
      String(subDisc),
      String(subAtt),
    ];
  });

  autoTable(doc, {
    startY: nextY,
    margin: { left: 10, right: 10 },
    head: [[
      'Sub-Division',
      'Total Students',
      'Registered',
      'Kits Given',
      'Coupons Given',
      'Room Allowed',
      'Verified',
      'Discrepancy',
      'Attendants',
    ]],
    body: matrixBody,
    theme: 'striped',
    headStyles: { fillColor: SAFFRON, textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: INK_DARK },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' },
    },
  });

  // Section 3: Complete Student Reporting & Verification Register
  doc.addPage('a4', 'landscape');
  y = drawOfficialHeader(
    doc,
    '3. STUDENT REPORTING, ROOM/KIT/COUPON & VERIFICATION REGISTER',
    'Sub-Division Wise Arrival, Room Allocation, Kit/Coupon Issue, Room Entry & Verifier Audit Log (23/12/2026)',
    portalConfig,
    logoDataUrl
  );

  const sortedStudents = [...students].sort((a, b) => {
    const pCmp = a.panchayatName.localeCompare(b.panchayatName);
    if (pCmp !== 0) return pCmp;
    const cCmp = (a.circleName || '').localeCompare(b.circleName || '');
    if (cCmp !== 0) return cCmp;
    return a.fullName.localeCompare(b.fullName);
  });

  const studentRows = sortedStudents.map((s, idx) => {
    const c = checkinMap.get(s.id);
    return [
      String(idx + 1),
      asciiSafe(`${s.panchayatName}${s.circleName ? ` / ${s.circleName}` : ''}`),
      asciiSafe(s.chestNumber || '-'),
      asciiSafe(`${s.fullName}\nF: ${s.fatherName || '-'} | DOB: ${formatDobSlash(s.dob)}`),
      asciiSafe(`${s.groupCode} / ${s.gender}`),
      c?.registered ? asciiSafe(formatTime24To12(c.arrivalTime)) : 'Not Reported',
      asciiSafe(c?.roomAllocated || '-'),
      c ? `${c.sportsKitDistributed ? 'Yes' : 'No'} / ${c.foodCouponDistributed ? (c.couponSerial || 'Yes') : 'No'}` : '-',
      c?.roomEntryAllowed ? 'ALLOWED' : 'Pending',
      c?.verificationStatus === 'verified'
        ? 'VERIFIED'
        : c?.verificationStatus === 'discrepancy'
          ? 'DISCREPANCY'
          : 'Pending',
      asciiSafe(c?.verifiedByName || '-'),
      asciiSafe(
        [c?.registeredByName ? `Reg: ${c.registeredByName}` : '', c?.adminCorrectionNote ? `Admin Edit: ${c.adminCorrectionNote}` : '']
          .filter(Boolean)
          .join(' | ') || '-'
      ),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 8, right: 8 },
    head: [[
      '#',
      'Sub-Div / Circle',
      'Chest',
      'Student / Father / DOB',
      'Grp/Gen',
      'Arrival',
      'Room',
      'Kit / Coupon',
      'Room Entry',
      'Verification',
      'Verifier (Auto)',
      'Registrar / Admin Note',
    ]],
    body: studentRows.length > 0 ? studentRows : [['-', 'No students found', '', '', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: 255, fontSize: 7 },
    bodyStyles: { fontSize: 6.7, textColor: INK_DARK, cellPadding: 1.5, valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 28 },
      2: { cellWidth: 14, halign: 'center' },
      3: { cellWidth: 50 },
      4: { cellWidth: 15, halign: 'center' },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 24 },
      7: { cellWidth: 22 },
      8: { cellWidth: 17, halign: 'center' },
      9: { cellWidth: 19, halign: 'center' },
      10: { cellWidth: 26 },
      11: { cellWidth: 40 },
    },
  });

  // Section 4: Guest, Guardian & Teacher Attendants Register
  doc.addPage('a4', 'landscape');
  y = drawOfficialHeader(
    doc,
    '4. GUEST, GUARDIAN & TEACHER ATTENDANT REGISTER (23/12/2026)',
    'All Guests, Guardians, and Escort Teachers Registered on Pre-Sports Reporting Day',
    portalConfig,
    logoDataUrl
  );

  const attendantRows = attendants.map((a, idx) => [
    String(idx + 1),
    asciiSafe(a.passCode),
    asciiSafe(a.attendantType),
    asciiSafe(a.fullName),
    asciiSafe(a.phone || '-'),
    asciiSafe(`${a.subDivisionName}${a.circleName ? ` / ${a.circleName}` : ''}`),
    asciiSafe(a.schoolOrOrg || '-'),
    asciiSafe(a.linkedStudentName ? `${a.linkedStudentName}${a.linkedStudentChest ? ` (${a.linkedStudentChest})` : ''}` : '-'),
    asciiSafe(formatTime24To12(a.arrivalTime)),
    asciiSafe(a.roomAllocated || '-'),
    a.foodCouponDistributed ? asciiSafe(a.couponSerial || 'Issued') : 'No',
    a.roomEntryAllowed ? 'ALLOWED' : 'Pending',
    asciiSafe(a.registeredByName || '-'),
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: 8, right: 8 },
    head: [[
      '#',
      'Pass Code',
      'Category',
      'Full Name',
      'Phone',
      'Sub-Div / Circle',
      'School / Org',
      'Linked Student',
      'Arrival',
      'Room',
      'Food Coupon',
      'Room Entry',
      'Registered By',
    ]],
    body:
      attendantRows.length > 0
        ? attendantRows
        : [['-', 'No Guests, Guardians, or Teachers registered yet for 23/12/2026', '', '', '', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: 255, fontSize: 7 },
    bodyStyles: { fontSize: 7, textColor: INK_DARK, cellPadding: 1.6 },
  });

  stampPageFooters(
    doc,
    `Official Admin Report | 23/12/2026 Reporting & Verification System | ${portalConfig.seasonLabel}`
  );
  doc.save(`N24P_23Dec2026_Complete_Reporting_Verification_Report.pdf`);
}

/**
 * Dedicated Document Verification Audit Register PDF (Admin Only)
 */
export async function generateVerificationRegisterPdf(
  students: StudentEntry[],
  checkins: StudentCheckinRecord[],
  portalConfig: PortalConfig,
  subDivFilter = 'ALL'
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoDataUrl = await loadLogoDataUrl();
  const checkinMap = new Map<string, StudentCheckinRecord>();
  checkins.forEach((c) => checkinMap.set(c.studentId, c));

  const filtered = students
    .filter((s) => subDivFilter === 'ALL' || s.panchayatId === subDivFilter)
    .sort((a, b) => a.panchayatName.localeCompare(b.panchayatName) || a.fullName.localeCompare(b.fullName));

  const subTitle =
    subDivFilter === 'ALL'
      ? 'All 4 Sub-Divisions | Name, Father Name & Date of Birth Verification Register'
      : `Sub-Division Filter: ${filtered[0]?.panchayatName || subDivFilter} | Name, Father Name & DOB Verification Register`;

  const y = drawOfficialHeader(
    doc,
    '23/12/2026 DOCUMENT VERIFICATION AUDIT REGISTER',
    subTitle,
    portalConfig,
    logoDataUrl
  );

  const rows = filtered.map((s, idx) => {
    const c = checkinMap.get(s.id);
    const checks = c
      ? `Name:${c.nameVerified ? 'OK' : 'No'} | Father:${c.fatherNameVerified ? 'OK' : 'No'} | DOB:${c.dobVerified ? 'OK' : 'No'}`
      : 'Not Checked';
    return [
      String(idx + 1),
      asciiSafe(s.panchayatName),
      asciiSafe(s.circleName || '-'),
      asciiSafe(s.chestNumber || '-'),
      asciiSafe(s.fullName),
      asciiSafe(s.fatherName || '-'),
      asciiSafe(formatDobSlash(s.dob)),
      asciiSafe(s.schoolName),
      checks,
      c?.verificationStatus === 'verified'
        ? 'VERIFIED'
        : c?.verificationStatus === 'discrepancy'
          ? 'DISCREPANCY'
          : 'PENDING',
      asciiSafe(c?.verifiedByName || '-'),
      asciiSafe(c?.verifiedAt ? formatTimestamp(c.verifiedAt) : '-'),
      asciiSafe([c?.verificationRemarks, c?.adminCorrectionNote ? `Admin Edit: ${c.adminCorrectionNote}` : ''].filter(Boolean).join(' | ') || '-'),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 8, right: 8 },
    head: [[
      '#',
      'Sub-Division',
      'Circle',
      'Chest',
      'Student Name',
      "Father's Name",
      'DOB',
      'School',
      '3-Point Checks',
      'Status',
      'Verifier (Auto)',
      'Verified At',
      'Remarks / Admin Edit',
    ]],
    body: rows.length > 0 ? rows : [['-', 'No student records match filter', '', '', '', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: 255, fontSize: 6.8 },
    bodyStyles: { fontSize: 6.6, textColor: INK_DARK, cellPadding: 1.5 },
  });

  stampPageFooters(
    doc,
    `Document Verification Register (Verifier Identity Auto-Logged) | Reporting Date: ${REPORTING_DAY_LABEL}`
  );
  doc.save(`N24P_23Dec2026_Document_Verification_Register_${subDivFilter}.pdf`);
}

/**
 * Dedicated Guest, Guardian & Teacher Attendant Register PDF (Admin Only)
 */
export async function generateAttendantRegisterPdf(
  attendants: AttendantRegistrationRecord[],
  portalConfig: PortalConfig,
  typeFilter: 'ALL' | AttendantType = 'ALL'
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoDataUrl = await loadLogoDataUrl();
  const filtered = attendants.filter((a) => typeFilter === 'ALL' || a.attendantType === typeFilter);

  const y = drawOfficialHeader(
    doc,
    'MASTER REGISTERED PERSONNEL & ATTENDANT REGISTER',
    `Category Filter: ${typeFilter === 'ALL' ? 'All Roles (Guardian, Volunteer, Judge, Member, Teacher, Official, Guest, Other)' : typeFilter} | Total Count: ${filtered.length}`,
    portalConfig,
    logoDataUrl
  );

  const rows = filtered.map((a, idx) => [
    String(idx + 1),
    asciiSafe(a.passCode),
    asciiSafe(a.attendantType),
    asciiSafe(a.fullName),
    asciiSafe(a.phone || '-'),
    asciiSafe(a.subDivisionName),
    asciiSafe(a.circleName || '-'),
    asciiSafe([a.designationOrDuty, a.schoolOrOrg].filter(Boolean).join(' / ') || '-'),
    asciiSafe(a.linkedStudentName ? `${a.linkedStudentName}${a.linkedStudentChest ? ` (${a.linkedStudentChest})` : ''}` : '-'),
    asciiSafe(formatTime24To12(a.arrivalTime)),
    asciiSafe(a.roomAllocated || '-'),
    a.foodCouponDistributed ? asciiSafe(a.couponSerial || 'Issued') : 'No',
    a.kitOrBadgeIssued ? 'Issued' : 'No',
    a.roomEntryAllowed ? 'ALLOWED' : 'Pending',
    asciiSafe(a.registeredByName),
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: 8, right: 8 },
    head: [[
      '#',
      'Pass Code',
      'Category',
      'Name',
      'Phone',
      'Sub-Division',
      'Circle',
      'School / Org',
      'Linked Student',
      'Arrival',
      'Room',
      'Food Coupon',
      'Badge/Kit',
      'Room Entry',
      'Registered By',
    ]],
    body: rows.length > 0 ? rows : [['-', 'No attendant registrations found', '', '', '', '', '', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    headStyles: { fillColor: OCHRE_DEEP, textColor: 255, fontSize: 6.8 },
    bodyStyles: { fontSize: 6.8, textColor: INK_DARK, cellPadding: 1.5 },
  });

  stampPageFooters(
    doc,
    `Guest, Guardian & Teacher Attendant Register | Reporting Date: ${REPORTING_DAY_LABEL}`
  );
  doc.save(`N24P_23Dec2026_Attendants_Register_${typeFilter}.pdf`);
}

export function exportStudentCheckinCsv(
  students: StudentEntry[],
  checkins: StudentCheckinRecord[],
  subDivFilter = 'ALL'
) {
  const checkinMap = new Map<string, StudentCheckinRecord>();
  checkins.forEach((c) => checkinMap.set(c.studentId, c));

  const filtered = students
    .filter((s) => subDivFilter === 'ALL' || s.panchayatId === subDivFilter)
    .sort((a, b) => a.panchayatName.localeCompare(b.panchayatName) || a.fullName.localeCompare(b.fullName));

  const headers = [
    'Reporting Date',
    'Sub-Division',
    'Circle',
    'Chest No',
    'Student Name',
    "Father's Name",
    'DOB',
    'Class',
    'Gender',
    'Group',
    'School Name',
    'PEN ID',
    'Ref Code',
    'Reported / Registered',
    'Arrival Time',
    'Room Allocated',
    'Sports Kit Distributed',
    'Kit Details',
    'Food Coupon Distributed',
    'Coupon Serial',
    'Room Entry Allowed',
    'Registered By',
    'Verification Status',
    'Name Verified',
    "Father's Name Verified",
    'DOB Verified',
    'Verifier Name (Auto)',
    'Verification Remarks',
    'Admin Correction Note',
  ];

  const rows = filtered.map((s) => {
    const c = checkinMap.get(s.id);
    return [
      c?.reportingDate || REPORTING_DAY_LABEL,
      s.panchayatName,
      s.circleName || '',
      s.chestNumber || '',
      s.fullName,
      s.fatherName || '',
      formatDobSlash(s.dob),
      s.className,
      s.gender,
      s.groupCode,
      s.schoolName,
      s.penId,
      s.refCode,
      c?.registered ? 'Yes' : 'No',
      c?.arrivalTime ? formatTime24To12(c.arrivalTime) : '',
      c?.roomAllocated || '',
      c?.sportsKitDistributed ? 'Yes' : 'No',
      c?.kitDetails || '',
      c?.foodCouponDistributed ? 'Yes' : 'No',
      c?.couponSerial || '',
      c?.roomEntryAllowed ? 'Yes' : 'No',
      c?.registeredByName || '',
      c?.verificationStatus || 'pending',
      c?.nameVerified ? 'Yes' : 'No',
      c?.fatherNameVerified ? 'Yes' : 'No',
      c?.dobVerified ? 'Yes' : 'No',
      c?.verifiedByName || '',
      c?.verificationRemarks || '',
      c?.adminCorrectionNote || '',
    ];
  });

  downloadCsvFile(`N24P_23Dec2026_Student_Reporting_Verification_${subDivFilter}.csv`, headers, rows);
}

export function exportAttendantsCsv(
  attendants: AttendantRegistrationRecord[],
  typeFilter: 'ALL' | AttendantType = 'ALL'
) {
  const filtered = attendants.filter((a) => typeFilter === 'ALL' || a.attendantType === typeFilter);
  const headers = [
    'Reporting Date',
    'Pass Code',
    'Role / Category',
    'Full Name',
    'Phone',
    'Sub-Division',
    'Circle',
    'Designation / Duty',
    'School / Organisation',
    'Linked Student Name',
    'Linked Student Chest',
    'Arrival Time',
    'Room Allocated',
    'Food Coupon Distributed',
    'Coupon Serial',
    'Badge / Kit Issued',
    'Room Entry Allowed',
    'Remarks',
    'Registered By',
  ];

  const rows = filtered.map((a) => [
    a.reportingDate || REPORTING_DAY_LABEL,
    a.passCode,
    a.attendantType,
    a.fullName,
    a.phone,
    a.subDivisionName,
    a.circleName,
    a.designationOrDuty || '',
    a.schoolOrOrg,
    a.linkedStudentName,
    a.linkedStudentChest,
    formatTime24To12(a.arrivalTime),
    a.roomAllocated,
    a.foodCouponDistributed ? 'Yes' : 'No',
    a.couponSerial,
    a.kitOrBadgeIssued ? 'Yes' : 'No',
    a.roomEntryAllowed ? 'Yes' : 'No',
    a.remarks,
    a.registeredByName,
  ]);

  downloadCsvFile(`N24P_23Dec2026_Attendants_${typeFilter}.csv`, headers, rows);
}
