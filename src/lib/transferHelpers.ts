import { doc, getDoc } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { db } from './firebase';
import {
  DEFAULT_TRANSFER_CONFIG,
  type AllotmentPreviewRow,
  type AllotmentPreviewSummary,
  type MasterSchoolEntry,
  type MasterTeacher,
  type TransferApplication,
  type TransferConfig,
} from './transferTypes';

const TRANSFER_CONFIG_CACHE_KEY = 'n24p_transfer_config_cache_v1';
const SCHOOLS_BLOB_CACHE_KEY = 'n24p_schools_blob_cache_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface CacheEntry<T> {
  savedAt: number;
  data: T;
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const entry: CacheEntry<T> = { savedAt: Date.now(), data };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

export function clearTransferCaches(): void {
  try {
    localStorage.removeItem(TRANSFER_CONFIG_CACHE_KEY);
    localStorage.removeItem(SCHOOLS_BLOB_CACHE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchTransferConfigCached(forceRefresh = false): Promise<TransferConfig> {
  if (!forceRefresh) {
    const cached = readCache<TransferConfig>(TRANSFER_CONFIG_CACHE_KEY);
    if (cached) return cached;
  }
  const snap = await getDoc(doc(db, 'settings', 'transfer_config'));
  const data: TransferConfig = snap.exists()
    ? {
        portalEnabled: snap.data().portalEnabled !== false,
        submissionOpen: snap.data().submissionOpen !== false,
        submissionDeadline: String(snap.data().submissionDeadline || ''),
        acceptanceOpen: snap.data().acceptanceOpen === true,
        acceptanceDeadline: String(snap.data().acceptanceDeadline || ''),
        customFields: Array.isArray(snap.data().customFields) ? snap.data().customFields : [],
        updatedBy: snap.data().updatedBy,
        updatedAt: snap.data().updatedAt,
      }
    : DEFAULT_TRANSFER_CONFIG;

  writeCache(TRANSFER_CONFIG_CACHE_KEY, data);
  return data;
}

export async function fetchSchoolsBlobCached(forceRefresh = false): Promise<MasterSchoolEntry[]> {
  if (!forceRefresh) {
    const cached = readCache<MasterSchoolEntry[]>(SCHOOLS_BLOB_CACHE_KEY);
    if (cached) return cached;
  }
  const snap = await getDoc(doc(db, 'settings', 'schools_blob'));
  const schools: MasterSchoolEntry[] =
    snap.exists() && Array.isArray(snap.data().schools)
      ? (snap.data().schools as MasterSchoolEntry[]).map((s) => ({
          circle: String(s.circle || '').trim(),
          schoolName: String(s.schoolName || '').trim(),
          diseCode: String(s.diseCode || '').trim(),
          medium: String(s.medium || 'Bengali').trim(),
          vacancies: Number(s.vacancies) || 0,
        }))
      : [];

  writeCache(SCHOOLS_BLOB_CACHE_KEY, schools);
  return schools;
}

export function normalizeIosmsId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function normalizePan(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function normalizeExcelDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 1000 && val < 90000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(val).trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmy = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return str.slice(0, 20);
}

export function formatDisplayDate(isoOrTimestamp: unknown): string {
  if (!isoOrTimestamp) return '—';
  if (typeof isoOrTimestamp === 'string') {
    const m = isoOrTimestamp.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    const d = new Date(isoOrTimestamp);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return isoOrTimestamp;
  }
  if (typeof isoOrTimestamp === 'object' && isoOrTimestamp !== null) {
    const maybeTs = isoOrTimestamp as { toDate?: () => Date; seconds?: number };
    const dateObj =
      typeof maybeTs.toDate === 'function'
        ? maybeTs.toDate()
        : typeof maybeTs.seconds === 'number'
          ? new Date(maybeTs.seconds * 1000)
          : null;
    if (dateObj && !Number.isNaN(dateObj.getTime())) {
      return dateObj.toLocaleString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  return '—';
}

export function generateApplicationNo(): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `DPSC/N24P/TRF-2027/${rand}`;
}

export function buildSchoolKey(circle: string, diseCode: string, schoolName: string): string {
  return `${circle.trim().toUpperCase()}|${diseCode.trim().toUpperCase()}|${schoolName.trim().toUpperCase()}`;
}

export function isDeadlinePassed(deadlineIso?: string): boolean {
  if (!deadlineIso) return false;
  const ts = Date.parse(deadlineIso);
  if (Number.isNaN(ts)) return false;
  return Date.now() > ts;
}

export function formatCountdown(deadlineIso?: string): { expired: boolean; text: string } {
  if (!deadlineIso) return { expired: false, text: 'No deadline set' };
  const ts = Date.parse(deadlineIso);
  if (Number.isNaN(ts)) return { expired: false, text: deadlineIso };
  const diff = ts - Date.now();
  if (diff <= 0) return { expired: true, text: 'Deadline Passed' };
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    expired: false,
    text: `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`,
  };
}

/**
 * Seniority + Vacancy Auto-Allotment Algorithm (100% Client-Side)
 * - Priority 1: joiningDate ascending (oldest service first)
 * - Tie-breaker: dob ascending (older teacher first)
 * - Final deterministic tie-breaker: iosmsId ascending
 * - Tries pref1 -> pref2 -> pref3; assigns first school with remainingVacancies > 0
 */
export function runSeniorityAllotment(
  applications: TransferApplication[],
  schools: MasterSchoolEntry[]
): AllotmentPreviewSummary {
  const candidates = applications.filter(
    (app) => app.status === 'SUBMITTED' || app.status === 'ALLOTTED' || app.status === 'UNALLOTTED'
  );

  const sorted = [...candidates].sort((a, b) => {
    const jA = a.joiningDate || '9999-12-31';
    const jB = b.joiningDate || '9999-12-31';
    if (jA !== jB) return jA.localeCompare(jB);
    const dA = a.dob || '9999-12-31';
    const dB = b.dob || '9999-12-31';
    if (dA !== dB) return dA.localeCompare(dB);
    return a.iosmsId.localeCompare(b.iosmsId);
  });

  const vacancyMap = new Map<string, number>();
  for (const s of schools) {
    const key = buildSchoolKey(s.circle, s.diseCode, s.schoolName);
    vacancyMap.set(key, Math.max(0, Number(s.vacancies) || 0));
  }

  let pref1Count = 0;
  let pref2Count = 0;
  let pref3Count = 0;
  let unallottedCount = 0;
  const rows: AllotmentPreviewRow[] = [];

  sorted.forEach((app, idx) => {
    const prefs = [app.pref1, app.pref2, app.pref3];
    let allottedIdx = -1;

    for (let i = 0; i < prefs.length; i++) {
      const p = prefs[i];
      if (!p || !p.schoolName || !p.circle) continue;
      const key = buildSchoolKey(p.circle, p.diseCode, p.schoolName);
      const rem = vacancyMap.get(key) ?? 0;
      if (rem > 0) {
        vacancyMap.set(key, rem - 1);
        allottedIdx = i;
        break;
      }
    }

    if (allottedIdx >= 0) {
      const chosen = prefs[allottedIdx];
      if (allottedIdx === 0) pref1Count += 1;
      else if (allottedIdx === 1) pref2Count += 1;
      else pref3Count += 1;
      rows.push({
        iosmsId: app.iosmsId,
        applicationNo: app.applicationNo,
        name: app.name,
        presentCircle: app.circle,
        presentSchool: app.presentSchool,
        joiningDate: app.joiningDate,
        dob: app.dob,
        pref1: app.pref1,
        pref2: app.pref2,
        pref3: app.pref3,
        resultStatus: 'ALLOTTED',
        allottedSchool: chosen.schoolName,
        allottedCircle: chosen.circle,
        allottedDise: chosen.diseCode,
        allottedPrefNo: allottedIdx + 1,
        seniorityRank: idx + 1,
      });
    } else {
      unallottedCount += 1;
      rows.push({
        iosmsId: app.iosmsId,
        applicationNo: app.applicationNo,
        name: app.name,
        presentCircle: app.circle,
        presentSchool: app.presentSchool,
        joiningDate: app.joiningDate,
        dob: app.dob,
        pref1: app.pref1,
        pref2: app.pref2,
        pref3: app.pref3,
        resultStatus: 'UNALLOTTED',
        allottedSchool: '',
        allottedCircle: '',
        allottedDise: '',
        allottedPrefNo: 0,
        seniorityRank: idx + 1,
      });
    }
  });

  return {
    total: rows.length,
    pref1Count,
    pref2Count,
    pref3Count,
    unallottedCount,
    rows,
  };
}

function getRowField(row: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const target = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const found = keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target);
    if (found !== undefined) return row[found];
  }
  return undefined;
}

export async function parseTeachersExcel(file: File): Promise<MasterTeacher[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const teachers: MasterTeacher[] = [];
  const seen = new Set<string>();

  for (const r of rawRows) {
    const rawId = String(getRowField(r, ['iosmsId', 'iosms_id', 'IOSMS ID', 'empId', 'id']) || '');
    const iosmsId = normalizeIosmsId(rawId);
    if (!iosmsId || iosmsId.length < 3 || seen.has(iosmsId)) continue;
    seen.add(iosmsId);

    const name = String(getRowField(r, ['name', 'teacherName', 'teacher_name', 'fullName']) || '').trim().slice(0, 140);
    if (name.length < 2) continue;

    const dob = normalizeExcelDate(getRowField(r, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']));
    const panNo = normalizePan(String(getRowField(r, ['panNo', 'pan_no', 'pan', 'PAN No']) || '')).slice(0, 20);
    const circle = String(getRowField(r, ['circle', 'circleName', 'clrc']) || '').trim().slice(0, 120);
    const presentSchool = String(
      getRowField(r, ['presentSchool', 'present_school', 'schoolName', 'school']) || ''
    ).trim().slice(0, 200);
    const presentDise = String(
      getRowField(r, ['presentDise', 'present_dise', 'diseCode', 'dise', 'udise', 'udiseCode']) || ''
    ).trim().slice(0, 32);
    const joiningDate = normalizeExcelDate(
      getRowField(r, ['joiningDate', 'joining_date', 'doj', 'dateOfJoining'])
    );
    const mobile = String(getRowField(r, ['mobile', 'phone', 'contact', 'mobileNo']) || '').trim().slice(0, 24);
    const rawSurplus = getRowField(r, ['isSurplus', 'is_surplus', 'surplus']);
    const isSurplus =
      rawSurplus === '' || rawSurplus === undefined
        ? true
        : String(rawSurplus).trim().toLowerCase() !== 'false' &&
          String(rawSurplus).trim().toLowerCase() !== 'no' &&
          String(rawSurplus).trim() !== '0';

    if (!circle || !presentSchool) continue;

    teachers.push({
      iosmsId,
      name,
      dob,
      panNo,
      circle,
      presentSchool,
      presentDise,
      joiningDate,
      mobile,
      isSurplus,
    });
  }
  return teachers;
}

export async function parseSchoolsExcel(file: File): Promise<MasterSchoolEntry[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const schools: MasterSchoolEntry[] = [];
  for (const r of rawRows) {
    const circle = String(getRowField(r, ['circle', 'circleName', 'clrc']) || '').trim().slice(0, 120);
    const schoolName = String(getRowField(r, ['schoolName', 'school_name', 'school', 'name']) || '').trim().slice(0, 200);
    const diseCode = String(getRowField(r, ['diseCode', 'dise_code', 'dise', 'udise', 'udiseCode']) || '').trim().slice(0, 32);
    const medium = String(getRowField(r, ['medium', 'language']) || 'Bengali').trim().slice(0, 60);
    const rawVac = Number(getRowField(r, ['vacancies', 'vacancy', 'seats', 'count']));
    const vacancies = Number.isFinite(rawVac) ? Math.min(500, Math.max(0, Math.floor(rawVac))) : 0;

    if (!circle || !schoolName) continue;
    schools.push({ circle, schoolName, diseCode, medium, vacancies });
  }
  return schools;
}

export function exportApplicationsToExcel(apps: TransferApplication[], filename = 'DPSC_Transfer_Applications_2027.xlsx'): void {
  const rows = apps.map((a, i) => ({
    'Sl No': i + 1,
    'Application No': a.applicationNo,
    'IOSMS ID': a.iosmsId,
    Name: a.name,
    DOB: a.dob,
    'Joining Date': a.joiningDate,
    Mobile: a.mobile,
    'Present Circle': a.circle,
    'Present School': a.presentSchool,
    'Present DISE': a.presentDise,
    'Option 1 Circle': a.pref1?.circle || '',
    'Option 1 School': a.pref1?.schoolName || '',
    'Option 1 DISE': a.pref1?.diseCode || '',
    'Option 2 Circle': a.pref2?.circle || '',
    'Option 2 School': a.pref2?.schoolName || '',
    'Option 2 DISE': a.pref2?.diseCode || '',
    'Option 3 Circle': a.pref3?.circle || '',
    'Option 3 School': a.pref3?.schoolName || '',
    'Option 3 DISE': a.pref3?.diseCode || '',
    Status: a.status,
    'Allotment Published': a.allotmentPublished ? 'YES' : 'NO',
    'Allotted Circle': a.allottedCircle || '',
    'Allotted School': a.allottedSchool || '',
    'Allotted DISE': a.allottedDise || '',
    'Allotted Preference': a.allottedPrefNo ? `Option ${a.allottedPrefNo}` : '',
    'Acceptance Status': a.acceptanceStatus || '',
    'Submitted At': formatDisplayDate(a.submittedAt),
    'Custom Answers': Object.entries(a.customAnswers || {})
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(' | '),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Applications');
  XLSX.writeFile(wb, filename);
}

export function exportAllotmentPreviewToExcel(summary: AllotmentPreviewSummary, filename = 'DPSC_Seniority_Allotment_Preview_2027.xlsx'): void {
  const rows = summary.rows.map((r) => ({
    'Seniority Rank': r.seniorityRank,
    'Application No': r.applicationNo,
    'IOSMS ID': r.iosmsId,
    Name: r.name,
    'Joining Date': r.joiningDate,
    DOB: r.dob,
    'Present Circle': r.presentCircle,
    'Present School': r.presentSchool,
    'Result Status': r.resultStatus,
    'Allotted Circle': r.allottedCircle,
    'Allotted School': r.allottedSchool,
    'Allotted DISE': r.allottedDise,
    'Granted Preference': r.allottedPrefNo ? `Option ${r.allottedPrefNo}` : 'Unallotted',
    'Pref 1': `${r.pref1.schoolName} (${r.pref1.circle})`,
    'Pref 2': `${r.pref2.schoolName} (${r.pref2.circle})`,
    'Pref 3': `${r.pref3.schoolName} (${r.pref3.circle})`,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Allotment Preview');
  XLSX.writeFile(wb, filename);
}
