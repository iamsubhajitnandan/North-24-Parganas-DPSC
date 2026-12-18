import * as XLSX from 'xlsx';
import {
  autoDetectGroup,
  DEFAULT_PANCHAYATS,
  formatDobSlash,
  isValidPenIdValue,
  normalizePenId,
  validateStudentEntry,
} from '../data/defaults';
import type {
  Gender,
  GroupCode,
  PanchayatDefinition,
  PortalConfig,
  SchoolRegistration,
  SportsEventConfig,
  StudentEntry,
} from '../types/sports';

export const CHANDPARA_GP_ID = 'gp-1' as const;

export const CHANDPARA_EXCEL_HEADERS = [
  'SL No',
  'Participant Name',
  'Father / Guardian Name',
  'School Name',
  'Class',
  'Date of Birth (DD/MM/YYYY)',
  'Gender (Boys/Girls)',
  'Group (A/B/C)',
  'Event 1',
  'Event 2 (Optional)',
  'Banglarshiksha ID / PEN',
  'Previous State Participations',
  'Chest No (Optional)',
] as const;

export interface ParsedChandparaRow {
  rowNumber: number;
  fullName: string;
  fatherName: string;
  schoolName: string;
  className: string;
  dob: string; // YYYY-MM-DD
  rawDob: string;
  gender: Gender | '';
  groupCode: GroupCode | '';
  eventIds: string[];
  rawEvents: string[];
  unrecognizedEvents: string[];
  penId: string;
  previousStateParticipations: number;
  chestNumber: string;
  errors: string[];
  warnings: string[];
  valid: boolean;
}

export interface ParsedChandparaWorkbookResult {
  fileName: string;
  sheetName: string;
  rows: ParsedChandparaRow[];
  validCount: number;
  errorCount: number;
  warningCount: number;
  duplicatePenIds: string[];
  parseError?: string;
}

export function getChandparaPanchayat(config: PortalConfig): PanchayatDefinition {
  return (
    config.panchayats.find((p) => p.id === CHANDPARA_GP_ID) ??
    DEFAULT_PANCHAYATS[0]
  );
}

function buildInstructionRows(config: PortalConfig): (string | number)[][] {
  const gp = getChandparaPanchayat(config);
  return [
    ['DISTRICT PRIMARY SCHOOL COUNCIL, NORTH 24 PARGANAS — 42ND ANNUAL PRIMARY SCHOOL SPORTS MEET 2026'],
    ['OFFICIAL CHANDPARA GRAM PANCHAYAT PARTICIPANTS EXCEL UPLOAD GUIDE'],
    [],
    ['Gram Panchayat Name', `${gp.name} (${gp.nameBn})`],
    ['Panchayat Code / ID', `${gp.code} (${gp.id})`],
    ['Anchal Convenor', gp.convenorName],
    ['Convenor School', `${gp.convenorSchool} (UDISE: ${gp.convenorUdise})`],
    ['Convenor Phone & Email', `${gp.convenorPhone} | ${gp.convenorEmail}`],
    ['Circle & Venue', `${config.circleName} | ${config.venue} | ${config.eventDates}`],
    [],
    ['HOW TO FILL AND UPLOAD THIS EXCEL SHEET (FROM ADMIN LOGIN)'],
    ['1.', 'Open the first sheet named "Chandpara_GP_Participants". Do NOT rename the column header row (Row 1).'],
    ['2.', 'Fill one participant per row starting from Row 2. Mandatory columns: Participant Name, School Name, Date of Birth (DD/MM/YYYY), Gender (Boys or Girls), and Event 1.'],
    ['3.', 'Group (A, B, or C) is auto-detected from Date of Birth if left blank, or you can type A, B, or C directly.'],
    ['4.', 'Class accepted values: PP, Class I, Class II, Class III, Class IV, Class V (you may also type 1, 2, 3, 4, 5 or I, II, III, IV, V).'],
    ['5.', 'Event Rules — Group A (DOB 01/01/2019 to Onwards): Max 2 Track/Field events (Shuttle Race, 75 Meter Run, Long Jump) OR Yoga only.'],
    ['6.', 'Event Rules — Group B (DOB 01/01/2017 to 31/12/2018) & Group C (DOB 01/01/2015 to 31/12/2016): Max 2 Track/Field events (100 Meter Run, 200 Meter Run, Long Jump, High Jump) OR Yoga only OR Gymnastic only.'],
    ['7.', '14-Digit Banglar Shiksha Student Code (BSP ID): Compulsory — enter exact 14 numeric digits (0–9). NA or letters are not accepted.'],
    ['8.', 'Save the file (.xlsx) and upload it from Admin Login -> Chandpara GP Excel tab.'],
    [],
    ['EXAMPLE ENTRIES (FOR REFERENCE ONLY — DO NOT UPLOAD THIS SHEET)'],
    [...CHANDPARA_EXCEL_HEADERS],
    [1, 'ARITRA MONDAL', 'SUBIR MONDAL', 'CHANDPARA JR BASIC SCHOOL', 'Class I', '14/03/2019', 'Boys', 'A', '75 Meter Run', 'Long Jump', '20190332140001', 0, ''],
    [2, 'ANANYA SARKAR', 'BIMAL SARKAR', 'CHANDPARA F P SCHOOL', 'Class III', '22/07/2017', 'Girls', 'B', '100 Meter Run', 'High Jump', '20170332140002', 0, ''],
    [3, 'SOUMYA ROY', 'PRADIP ROY', 'CHANDPARA PASCHIMPARA FP', 'Class IV', '05/11/2015', 'Boys', 'C', 'Yoga', '', '20150332140003', 1, ''],
  ];
}

function buildEventsReferenceRows(config: PortalConfig): (string | number)[][] {
  const rows: (string | number)[][] = [
    ['Group', 'DOB Eligibility Range', 'Event Name (Copy to Excel)', 'Bengali Name', 'Event ID', 'Category', 'Rule'],
  ];
  const dobByGroup: Record<GroupCode, string> = {
    A: '01/01/2019 to Onwards',
    B: '01/01/2017 to 31/12/2018',
    C: '01/01/2015 to 31/12/2016',
  };
  config.events
    .filter((ev) => ev.active)
    .sort((a, b) => a.groupCode.localeCompare(b.groupCode) || a.name.localeCompare(b.name))
    .forEach((ev) => {
      const rule =
        ev.category === 'Gymnastics & Yoga'
          ? 'Standalone only (cannot combine with Track/Field or each other)'
          : 'Can combine up to 2 Track/Field events';
      rows.push([
        `Group ${ev.groupCode}`,
        dobByGroup[ev.groupCode],
        ev.name,
        ev.nameBn,
        ev.id,
        ev.category,
        rule,
      ]);
    });
  return rows;
}

const PARTICIPANT_COL_WIDTHS = [
  { wch: 7 },  // SL No
  { wch: 24 }, // Participant Name
  { wch: 24 }, // Father / Guardian Name
  { wch: 30 }, // School Name
  { wch: 11 }, // Class
  { wch: 22 }, // DOB
  { wch: 18 }, // Gender
  { wch: 13 }, // Group
  { wch: 20 }, // Event 1
  { wch: 20 }, // Event 2
  { wch: 22 }, // PEN
  { wch: 16 }, // Prev State
  { wch: 16 }, // Chest No
];

/**
 * Downloads an official blank Excel template (.xlsx) specifically configured for Chandpara GP
 * with 40 numbered empty rows, instructions/examples sheet, and official events list sheet.
 */
export function downloadChandparaTemplateExcel(config: PortalConfig, blankRowCount = 40): string {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Primary upload sheet (clean headers + pre-numbered blank rows)
  const dataRows: (string | number)[][] = [
    [...CHANDPARA_EXCEL_HEADERS],
    ...Array.from({ length: blankRowCount }, (_, idx) => [
      idx + 1,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      0,
      '',
    ]),
  ];
  const wsData = XLSX.utils.aoa_to_sheet(dataRows);
  wsData['!cols'] = PARTICIPANT_COL_WIDTHS;
  XLSX.utils.book_append_sheet(wb, wsData, 'Chandpara_GP_Participants');

  // Sheet 2: Instructions & Sample Entries
  const wsGuide = XLSX.utils.aoa_to_sheet(buildInstructionRows(config));
  wsGuide['!cols'] = [
    { wch: 26 },
    { wch: 32 },
    { wch: 24 },
    { wch: 28 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions_And_Examples');

  // Sheet 3: Official Events Reference
  const wsEvents = XLSX.utils.aoa_to_sheet(buildEventsReferenceRows(config));
  wsEvents['!cols'] = [
    { wch: 10 },
    { wch: 26 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, wsEvents, 'Official_Events_List');

  const filename = 'Chandpara-GP-Participants-Upload-Template-2026.xlsx';
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Downloads all registered Chandpara GP participants in an upload-compatible .xlsx Excel workbook
 * along with a Chandpara GP Summary sheet and Official Events Reference sheet.
 */
export function downloadChandparaParticipantsExcel(
  students: StudentEntry[],
  registrations: SchoolRegistration[],
  config: PortalConfig
): string {
  const gp = getChandparaPanchayat(config);
  const chandparaRegs = registrations.filter((r) => r.panchayatId === CHANDPARA_GP_ID);
  const chandparaStudents = students
    .filter((s) => s.panchayatId === CHANDPARA_GP_ID)
    .sort(
      (a, b) =>
        a.groupCode.localeCompare(b.groupCode) ||
        a.gender.localeCompare(b.gender) ||
        a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })
    );

  const eventNameById = new Map(config.events.map((e) => [e.id, e.name]));

  const wb = XLSX.utils.book_new();

  // Sheet 1: Chandpara_GP_Participants (same 13-column upload-ready format)
  const participantRows: (string | number)[][] = [
    [...CHANDPARA_EXCEL_HEADERS],
    ...chandparaStudents.map((s, idx) => [
      idx + 1,
      s.fullName,
      s.fatherName || '',
      s.schoolName,
      s.className,
      formatDobSlash(s.dob),
      s.gender,
      s.groupCode,
      s.eventIds[0] ? eventNameById.get(s.eventIds[0]) || s.eventIds[0] : '',
      s.eventIds[1] ? eventNameById.get(s.eventIds[1]) || s.eventIds[1] : '',
      s.penId || '',
      s.previousStateParticipations ?? 0,
      s.chestNumber || '',
    ]),
  ];

  const wsParticipants = XLSX.utils.aoa_to_sheet(participantRows);
  wsParticipants['!cols'] = PARTICIPANT_COL_WIDTHS;
  XLSX.utils.book_append_sheet(wb, wsParticipants, 'Chandpara_GP_Participants');

  // Sheet 2: Chandpara_GP_Summary
  const boysCount = chandparaStudents.filter((s) => s.gender === 'Boys').length;
  const girlsCount = chandparaStudents.filter((s) => s.gender === 'Girls').length;
  const groupACount = chandparaStudents.filter((s) => s.groupCode === 'A').length;
  const groupBCount = chandparaStudents.filter((s) => s.groupCode === 'B').length;
  const groupCCount = chandparaStudents.filter((s) => s.groupCode === 'C').length;

  const schoolCounts = new Map<string, { total: number; boys: number; girls: number }>();
  chandparaStudents.forEach((s) => {
    const key = s.schoolName.trim() || 'Unspecified School';
    const cur = schoolCounts.get(key) ?? { total: 0, boys: 0, girls: 0 };
    cur.total += 1;
    if (s.gender === 'Boys') cur.boys += 1;
    else cur.girls += 1;
    schoolCounts.set(key, cur);
  });

  const summaryRows: (string | number)[][] = [
    ['CHANDPARA GRAM PANCHAYAT — PARTICIPANTS SUMMARY REPORT'],
    [config.seasonLabel, config.circleName],
    [],
    ['Gram Panchayat', `${gp.name} (${gp.nameBn})`],
    ['Anchal Convenor', gp.convenorName],
    ['Convenor School', `${gp.convenorSchool} (UDISE: ${gp.convenorUdise})`],
    ['Convenor Contact', `${gp.convenorPhone} | ${gp.convenorEmail}`],
    ['Active Reference Code(s)', chandparaRegs.map((r) => r.refCode).join(', ') || 'None'],
    ['Exported On', new Date().toLocaleString('en-IN')],
    [],
    ['CATEGORY SUMMARY', 'COUNT'],
    ['Total Participants', chandparaStudents.length],
    ['Boys', boysCount],
    ['Girls', girlsCount],
    ['Group A (01/01/2019 Onwards)', groupACount],
    ['Group B (01/01/2017 – 31/12/2018)', groupBCount],
    ['Group C (01/01/2015 – 31/12/2016)', groupCCount],
    ['Total Participating Schools', schoolCounts.size],
    [],
    ['SL', 'School Name', 'Total Participants', 'Boys', 'Girls'],
    ...[...schoolCounts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([school, stats], idx) => [idx + 1, school, stats.total, stats.boys, stats.girls]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 28 }, { wch: 36 }, { wch: 18 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Chandpara_GP_Summary');

  // Sheet 3: Official Events Reference (for convenient re-upload editing)
  const wsEvents = XLSX.utils.aoa_to_sheet(buildEventsReferenceRows(config));
  wsEvents['!cols'] = [
    { wch: 10 },
    { wch: 26 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, wsEvents, 'Official_Events_List');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Chandpara-GP-Participants-2026-${dateStamp}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

// ==================== EXCEL PARSING & VALIDATION ====================

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseExcelDateToIso(raw: unknown): { iso: string; display: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { iso: '', display: '' };
  }

  // Native JS Date (if present)
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const yyyy = raw.getFullYear();
    const mm = String(raw.getMonth() + 1).padStart(2, '0');
    const dd = String(raw.getDate()).padStart(2, '0');
    return { iso: `${yyyy}-${mm}-${dd}`, display: `${dd}/${mm}/${yyyy}` };
  }

  // Excel serial date number (e.g. 43567)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 70000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y >= 2005 && parsed.y <= 2030) {
      const yyyy = String(parsed.y);
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return { iso: `${yyyy}-${mm}-${dd}`, display: `${dd}/${mm}/${yyyy}` };
    }
  }

  const text = String(raw).trim();
  if (!text) return { iso: '', display: '' };

  // Numeric string representing Excel serial
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const num = Number(text);
    const parsed = XLSX.SSF.parse_date_code(num);
    if (parsed && parsed.y >= 2005 && parsed.y <= 2030) {
      const yyyy = String(parsed.y);
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return { iso: `${yyyy}-${mm}-${dd}`, display: `${dd}/${mm}/${yyyy}` };
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return { iso: `${yyyy}-${mm}-${dd}`, display: text };
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (Indian date order)
  const dmyMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    let yyyy = dmyMatch[3];
    if (yyyy.length === 2) {
      yyyy = Number(yyyy) > 50 ? `19${yyyy}` : `20${yyyy}`;
    }
    const mNum = Number(mm);
    const dNum = Number(dd);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return { iso: `${yyyy}-${mm}-${dd}`, display: text };
    }
  }

  // Text month e.g. "14 Mar 2019" or "14-Mar-2019"
  const parsedDate = new Date(text);
  if (!Number.isNaN(parsedDate.getTime()) && parsedDate.getFullYear() >= 2005 && parsedDate.getFullYear() <= 2030) {
    const yyyy = parsedDate.getFullYear();
    const mm = String(parsedDate.getMonth() + 1).padStart(2, '0');
    const dd = String(parsedDate.getDate()).padStart(2, '0');
    return { iso: `${yyyy}-${mm}-${dd}`, display: text };
  }

  return { iso: '', display: text };
}

function normalizeGenderValue(raw: unknown): Gender | '' {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'boys' || s === 'boy' || s === 'b' || s === 'male' || s === 'm') return 'Boys';
  if (s === 'girls' || s === 'girl' || s === 'g' || s === 'female' || s === 'f') return 'Girls';
  return '';
}

function normalizeGroupValue(raw: unknown): GroupCode | '' {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/^GROUP\s*/i, '')
    .replace(/^GRP\s*/i, '')
    .trim();
  if (s === 'A' || s === 'B' || s === 'C') return s;
  return '';
}

function normalizeClassValue(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return 'Class IV';
  const cleaned = s.toUpperCase().replace(/^CLASS[\s\-]*/i, '').trim();
  if (cleaned === 'PP' || cleaned === 'PRE PRIMARY' || cleaned === 'PRE-PRIMARY') return 'PP';
  if (cleaned === '1' || cleaned === 'I' || cleaned === 'FIRST') return 'Class I';
  if (cleaned === '2' || cleaned === 'II' || cleaned === 'SECOND') return 'Class II';
  if (cleaned === '3' || cleaned === 'III' || cleaned === 'THIRD') return 'Class III';
  if (cleaned === '4' || cleaned === 'IV' || cleaned === 'FOURTH') return 'Class IV';
  if (cleaned === '5' || cleaned === 'V' || cleaned === 'FIFTH') return 'Class V';
  return s.slice(0, 30);
}

function resolveEventToken(
  token: string,
  groupCode: GroupCode | '',
  events: SportsEventConfig[]
): SportsEventConfig | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;

  const groupPool = groupCode ? events.filter((e) => e.groupCode === groupCode) : events;

  // 1. Exact event ID match
  const byId = events.find((e) => e.id.toLowerCase() === clean);
  if (byId) return byId;

  // 2. Exact name or Bengali name match within group
  const byExactName = groupPool.find(
    (e) => e.name.toLowerCase() === clean || e.nameBn.toLowerCase() === clean
  );
  if (byExactName) return byExactName;

  // 3. Fuzzy athletic shorthand match within group
  const normalized = clean.replace(/[^a-z0-9]+/g, ' ').trim();
  const findInGroup = (predicate: (e: SportsEventConfig) => boolean) =>
    groupPool.find(predicate) ?? events.find(predicate) ?? null;

  if (normalized.includes('shuttle')) {
    return findInGroup((e) => e.id.includes('shuttle') || e.name.toLowerCase().includes('shuttle'));
  }
  if (normalized.includes('75')) {
    return findInGroup((e) => e.id.includes('75m') || e.name.toLowerCase().includes('75'));
  }
  if (normalized.includes('100')) {
    return findInGroup((e) => e.id.includes('100m') || e.name.toLowerCase().includes('100'));
  }
  if (normalized.includes('200')) {
    return findInGroup((e) => e.id.includes('200m') || e.name.toLowerCase().includes('200'));
  }
  if (normalized.includes('long') || normalized === 'lj') {
    return findInGroup((e) => e.id.includes('long-jump') || e.name.toLowerCase().includes('long jump'));
  }
  if (normalized.includes('high') || normalized === 'hj') {
    return findInGroup((e) => e.id.includes('high-jump') || e.name.toLowerCase().includes('high jump'));
  }
  if (normalized.includes('yoga') || normalized === 'yog') {
    return findInGroup((e) => e.id.includes('yoga') || e.name.toLowerCase().includes('yoga'));
  }
  if (normalized.includes('gym')) {
    return findInGroup((e) => e.id.includes('gymnastic') || e.name.toLowerCase().includes('gymnastic'));
  }

  return null;
}

export async function parseChandparaExcelFile(
  file: File,
  config: PortalConfig
): Promise<ParsedChandparaWorkbookResult> {
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    if (!workbook.SheetNames.length) {
      return {
        fileName: file.name,
        sheetName: '',
        rows: [],
        validCount: 0,
        errorCount: 0,
        warningCount: 0,
        duplicatePenIds: [],
        parseError: 'The uploaded workbook has no worksheets.',
      };
    }

    // Prefer Chandpara_GP_Participants sheet if present, else first non-instructions sheet
    const preferredSheet =
      workbook.SheetNames.find((n) => n.toLowerCase().includes('participant')) ??
      workbook.SheetNames.find(
        (n) => !n.toLowerCase().includes('instruction') && !n.toLowerCase().includes('summary') && !n.toLowerCase().includes('event')
      ) ??
      workbook.SheetNames[0];

    const worksheet = workbook.Sheets[preferredSheet];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (matrix.length < 2) {
      return {
        fileName: file.name,
        sheetName: preferredSheet,
        rows: [],
        validCount: 0,
        errorCount: 0,
        warningCount: 0,
        duplicatePenIds: [],
        parseError: `Sheet "${preferredSheet}" does not contain any participant data rows below the header.`,
      };
    }

    // Locate header row (first row among top 8 that contains "name" and either "school" or "dob" or "event")
    let headerRowIdx = 0;
    for (let r = 0; r < Math.min(8, matrix.length); r++) {
      const cells = (matrix[r] || []).map(normalizeHeaderKey);
      const hasName = cells.some((c) => c.includes('participant') || c === 'name' || c.includes('student name'));
      const hasSchoolOrDob = cells.some((c) => c.includes('school') || c.includes('birth') || c.includes('dob'));
      if (hasName && hasSchoolOrDob) {
        headerRowIdx = r;
        break;
      }
    }

    const headerCells = (matrix[headerRowIdx] || []).map(normalizeHeaderKey);

    const findCol = (matchers: Array<(h: string) => boolean>): number => {
      for (const fn of matchers) {
        const idx = headerCells.findIndex(fn);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const colName = findCol([
      (h) => h.includes('participant name'),
      (h) => h.includes('student name'),
      (h) => h.includes('full name'),
      (h) => h === 'name',
    ]);
    const colFather = findCol([
      (h) => h.includes('father'),
      (h) => h.includes('guardian'),
    ]);
    const colSchool = findCol([
      (h) => h.includes('school'),
    ]);
    const colClass = findCol([
      (h) => h === 'class' || h.includes('class '),
    ]);
    const colDob = findCol([
      (h) => h.includes('date of birth'),
      (h) => h === 'dob' || h.startsWith('dob '),
      (h) => h.includes('birth'),
    ]);
    const colGender = findCol([
      (h) => h.includes('gender'),
      (h) => h === 'sex' || h.includes('boys girls'),
    ]);
    const colGroup = findCol([
      (h) => h.includes('group'),
      (h) => h === 'grp',
    ]);
    const colEvent1 = findCol([
      (h) => h === 'event 1' || h.startsWith('event 1'),
      (h) => h === 'event' || h === 'events' || h.includes('registered event'),
    ]);
    const colEvent2 = findCol([
      (h) => h === 'event 2' || h.startsWith('event 2'),
    ]);
    const colPen = findCol([
      (h) => h.includes('banglarshiksha'),
      (h) => h.includes('pen'),
    ]);
    const colPrevState = findCol([
      (h) => h.includes('state'),
      (h) => h.includes('previous'),
    ]);
    const colChest = findCol([
      (h) => h.includes('chest'),
      (h) => h.includes('bib'),
    ]);

    if (colName === -1) {
      return {
        fileName: file.name,
        sheetName: preferredSheet,
        rows: [],
        validCount: 0,
        errorCount: 0,
        warningCount: 0,
        duplicatePenIds: [],
        parseError:
          'Could not find a "Participant Name" column in the uploaded file. Please download and use the official Chandpara GP Excel template.',
      };
    }

    const parsedRows: ParsedChandparaRow[] = [];

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const getVal = (idx: number) => (idx >= 0 ? row[idx] : '');

      const fullName = String(getVal(colName) ?? '').trim();
      const fatherName = String(getVal(colFather) ?? '').trim();
      const schoolName = String(getVal(colSchool) ?? '').trim();
      const rawClass = getVal(colClass);
      const rawDobVal = getVal(colDob);
      const rawGenderVal = getVal(colGender);
      const rawGroupVal = getVal(colGroup);
      const rawEv1 = String(getVal(colEvent1) ?? '').trim();
      const rawEv2 = colEvent2 >= 0 ? String(getVal(colEvent2) ?? '').trim() : '';
      const rawPen = String(getVal(colPen) ?? '').trim();
      const rawPrevState = getVal(colPrevState);
      const rawChest = String(getVal(colChest) ?? '').trim();

      // Skip completely empty / template-numbered blank rows
      if (!fullName && !schoolName && !rawEv1 && !rawEv2 && !String(rawDobVal ?? '').trim()) {
        continue;
      }

      const { iso: dob, display: rawDob } = parseExcelDateToIso(rawDobVal);
      const gender = normalizeGenderValue(rawGenderVal);
      const explicitGroup = normalizeGroupValue(rawGroupVal);
      const autoGroup = dob ? autoDetectGroup(dob, config.groups) : null;
      const groupCode: GroupCode | '' = explicitGroup || autoGroup || '';

      const className = normalizeClassValue(rawClass);
      const penId = normalizePenId(rawPen).slice(0, 14);
      const prevNum = Number(rawPrevState);
      const previousStateParticipations = Number.isFinite(prevNum)
        ? Math.max(0, Math.min(5, Math.round(prevNum)))
        : 0;
      const chestNumber = rawChest.slice(0, 24);

      // Parse events from Event 1 + Event 2 (supporting comma/semicolon lists inside Event 1 as well)
      const rawEventTokens = [
        ...rawEv1.split(/[,;/|]+/),
        ...rawEv2.split(/[,;/|]+/),
      ]
        .map((t) => t.trim())
        .filter(Boolean);

      const eventIds: string[] = [];
      const unrecognizedEvents: string[] = [];
      for (const token of rawEventTokens) {
        const matched = resolveEventToken(token, groupCode, config.events);
        if (matched) {
          if (!eventIds.includes(matched.id)) {
            eventIds.push(matched.id);
          }
        } else {
          unrecognizedEvents.push(token);
        }
      }

      const rowErrors: string[] = [];
      const rowWarnings: string[] = [];

      if (!gender) {
        rowErrors.push('Gender must be Boys or Girls.');
      }
      if (!dob) {
        rowErrors.push(`Invalid or missing Date of Birth${rawDob ? ` ("${rawDob}")` : ''}. Use DD/MM/YYYY.`);
      }
      if (!groupCode) {
        rowErrors.push('Group (A, B, or C) could not be determined. Enter A, B, or C or a valid DOB.');
      }
      if (unrecognizedEvents.length > 0) {
        rowErrors.push(`Unrecognized event name(s): ${unrecognizedEvents.join(', ')}.`);
      }

      if (gender && groupCode) {
        const validation = validateStudentEntry(
          {
            fullName,
            schoolName,
            penId,
            dob,
            groupCode,
            gender,
            eventIds,
            previousStateParticipations,
          },
          config
        );
        validation.errors.forEach((e) => {
          if (!rowErrors.includes(e)) rowErrors.push(e);
        });
        validation.warnings.forEach((w) => {
          if (!rowWarnings.includes(w)) rowWarnings.push(w);
        });
      } else {
        if (fullName.length < 2 || fullName.length > 120) {
          rowErrors.push('Participant Name must be 2–120 characters.');
        }
        if (schoolName.length < 2 || schoolName.length > 160) {
          rowErrors.push('School Name must be 2–160 characters.');
        }
        if (!isValidPenIdValue(penId)) {
          rowErrors.push('14-digit Banglar Shiksha Student Code (BSP ID) is compulsory (numbers 0–9 only, exact 14 digits).');
        }
        if (eventIds.length === 0 && unrecognizedEvents.length === 0) {
          rowErrors.push('Select at least one sports event.');
        }
      }

      parsedRows.push({
        rowNumber: r + 1,
        fullName: fullName.slice(0, 120),
        fatherName: fatherName.slice(0, 120),
        schoolName: schoolName.slice(0, 160),
        className,
        dob,
        rawDob,
        gender,
        groupCode,
        eventIds,
        rawEvents: rawEventTokens,
        unrecognizedEvents,
        penId,
        previousStateParticipations,
        chestNumber,
        errors: rowErrors,
        warnings: rowWarnings,
        valid: rowErrors.length === 0,
      });
    }

    // Detect duplicate 14-digit BSP IDs inside the uploaded file
    const penCounts = new Map<string, number>();
    parsedRows.forEach((r) => {
      const key = normalizePenId(r.penId);
      if (/^\d{14}$/.test(key)) {
        penCounts.set(key, (penCounts.get(key) ?? 0) + 1);
      }
    });
    const duplicatePenIds = [...penCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([pen]) => pen);

    if (duplicatePenIds.length > 0) {
      const dupSet = new Set(duplicatePenIds);
      parsedRows.forEach((r) => {
        if (dupSet.has(normalizePenId(r.penId))) {
          r.warnings.push(`Duplicate 14-digit BSP ID (${r.penId}) appears more than once in this sheet.`);
        }
      });
    }

    const validCount = parsedRows.filter((r) => r.valid).length;
    const errorCount = parsedRows.filter((r) => !r.valid).length;
    const warningCount = parsedRows.filter((r) => r.valid && r.warnings.length > 0).length;

    return {
      fileName: file.name,
      sheetName: preferredSheet,
      rows: parsedRows,
      validCount,
      errorCount,
      warningCount,
      duplicatePenIds,
      parseError:
        parsedRows.length === 0
          ? 'No participant rows were found in the Excel sheet. Fill rows starting from Row 2 and try again.'
          : undefined,
    };
  } catch (err) {
    return {
      fileName: file.name,
      sheetName: '',
      rows: [],
      validCount: 0,
      errorCount: 0,
      warningCount: 0,
      duplicatePenIds: [],
      parseError:
        err instanceof Error
          ? `Could not read Excel file: ${err.message}`
          : 'Could not read the selected Excel file. Please ensure it is a valid .xlsx, .xls, or .csv file.',
    };
  }
}
