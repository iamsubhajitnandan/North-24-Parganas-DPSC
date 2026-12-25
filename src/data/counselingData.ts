import { NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION } from './defaults';

export const COUNSELING_STORAGE_KEY = 'dpsc_counseling_state_v1';
export const COUNSELING_CHANNEL_NAME = 'dpsc_counseling_sync';

export type CandidateStatus = 'waiting' | 'calling' | 'allotted' | 'absent' | 'hold';

export interface CounselingCandidate {
  sl: number;
  reg: string;
  roll: string;
  name: string;
  gender: 'MALE' | 'FEMALE';
  caste: string;
  pwbd: 'YES' | 'NO';
  ews: 'YES' | 'NO';
  score: number;
  rank: number;
  status: CandidateStatus;
  allottedSchoolUdise?: string;
  updatedAt?: string;
}

export interface CounselingSchool {
  udise: string;
  name: string;
  block: string;
  circle: string;
  subDivision: string;
  medium: string;
  cwsnEnrolled: number;
  status: 'available' | 'blocked';
  allottedToSl?: number;
  allottedToName?: string;
  allottedAt?: string;
}

export interface CounselingActivityLog {
  id: string;
  timestamp: string;
  action: 'call' | 'allot' | 'absent' | 'hold' | 'undo' | 'reset' | 'import';
  message: string;
}

export interface CounselingState {
  version: number;
  activeCandidateSl: number | null;
  candidates: CounselingCandidate[];
  schools: CounselingSchool[];
  lastEvent?: CounselingActivityLog | null;
  updatedAt: string;
}

export const EVENT_META = {
  councilEn: 'NORTH 24 PARGANAS DISTRICT PRIMARY SCHOOL COUNCIL',
  councilBn: 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ',
  title: 'Live Appointment Counseling — Special Education Teacher',
  memoNo: 'Memo No. 8001/Apptt.',
  dateTime: '28.12.2026, 9:30 AM',
  venue: 'DPSC Office, Barasat',
  portalDomain: 'n24pgsdpsc.in',
} as const;

/** Exact 29 Preloaded Candidates (Memo No. 8001/Apptt.) */
const RAW_CANDIDATES: Array<{
  sl: number;
  reg: string;
  roll: string;
  name: string;
  gender: 'MALE' | 'FEMALE';
  caste: string;
  pwbd: 'YES' | 'NO';
  ews: 'YES' | 'NO';
  score: number;
  rank: number;
}> = [
  { sl: 1, reg: 'SPTR250000435', roll: '095052665', name: 'RACHAYITA BISWAS', gender: 'FEMALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 71.67, rank: 20 },
  { sl: 2, reg: 'SPTR250001277', roll: '250610001666', name: 'SHRABANI PRADHAN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 71.633, rank: 21 },
  { sl: 3, reg: 'SPTR250000168', roll: '220409289471', name: 'SOMNATH SHAW', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 69.733, rank: 41 },
  { sl: 4, reg: 'SPTR250000343', roll: '220409319155', name: 'CHANDAN MANDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 69.67, rank: 43 },
  { sl: 5, reg: 'SPTR250001275', roll: '220409315646', name: 'DEBANWITA BHATTACHERYA', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 69.663, rank: 44 },
  { sl: 6, reg: 'SPTR250002308', roll: '220412384253', name: 'NARAYAN ROY', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 66.207, rank: 129 },
  { sl: 7, reg: 'SPTR250001131', roll: '220409320152', name: 'NISHA BOSE', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 66.197, rank: 133 },
  { sl: 8, reg: 'SPTR250000955', roll: '250610000724', name: 'BIPLAB SARKAR', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 64.733, rank: 178 },
  { sl: 9, reg: 'SPTR250000011', roll: '220409289485', name: 'SOUMI DAS', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 64.533, rank: 185 },
  { sl: 10, reg: 'SPTR250001755', roll: '250610002510', name: 'DEBANJAN BHATTACHARJEE', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'YES', score: 64.337, rank: 193 },
  { sl: 11, reg: 'SPTR250000657', roll: '220409301606', name: 'SUJATA MANDAL', gender: 'FEMALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 62.933, rank: 254 },
  { sl: 12, reg: 'SPTR250001659', roll: '220409303278', name: 'MIRAJUL MOLLA', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 62.407, rank: 275 },
  { sl: 13, reg: 'SPTR250000494', roll: '220410333786', name: 'TANUSREE GHOSH', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 62.133, rank: 283 },
  { sl: 14, reg: 'SPTR250000430', roll: '220409295457', name: 'SEULI GOSWAMI KANJILAL', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 61.87, rank: 294 },
  { sl: 15, reg: 'SPTR250001801', roll: '220409309463', name: 'MALAY KUMAR MONDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 61.227, rank: 317 },
  { sl: 16, reg: 'SPTR250001735', roll: '220409303395', name: 'MOUSUMI SARDAR', gender: 'FEMALE', caste: 'ST', pwbd: 'NO', ews: 'NO', score: 60.73, rank: 335 },
  { sl: 17, reg: 'SPTR250002253', roll: '250610000093', name: 'PRASENJIT DAS', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 60.333, rank: 350 },
  { sl: 18, reg: 'SPTR250001122', roll: '220409301988', name: 'ABDUS SHAID', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 60.267, rank: 354 },
  { sl: 19, reg: 'SPTR250000599', roll: '220409323452', name: 'PAYEL MONDAL', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 59.933, rank: 368 },
  { sl: 20, reg: 'SPTR250000476', roll: '220409327654', name: 'BILTU GHOSH', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 58.993, rank: 398 },
  { sl: 21, reg: 'SPTR250001201', roll: '220409303463', name: 'NANDITA SARKAR', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 57.733, rank: 446 },
  { sl: 22, reg: 'SPTR250002852', roll: '220409320094', name: 'NARATTAM BISWAS', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 56.073, rank: 494 },
  { sl: 23, reg: 'SPTR250001253', roll: '220409310584', name: 'SAHANARA KHATUN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 55.873, rank: 497 },
  { sl: 24, reg: 'SPTR250001893', roll: '220409289112', name: 'PRASUN MONDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 55.607, rank: 508 },
  { sl: 25, reg: 'SPTR250001414', roll: '220409299389', name: 'BISWAJIT MISTRY', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 55.537, rank: 510 },
  { sl: 26, reg: 'SPTR250001427', roll: '220409294652', name: 'MRIGANKA MANDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 53.137, rank: 539 },
  { sl: 27, reg: 'SPTR250002364', roll: '095023418', name: 'SANCHITA MONDAL', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 52.267, rank: 542 },
  { sl: 28, reg: 'SPTR250000591', roll: '220409293700', name: 'APARNA PAUL SEN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'YES', ews: 'NO', score: 52.07, rank: 544 },
  { sl: 29, reg: 'SPTR250001711', roll: '220409286971', name: 'SUPRITI NATH', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 47.993, rank: 546 },
];

const CIRCLE_BLOCK_MAP: Record<string, { block: string; blockCode: string }> = {
  AMDANGA: { block: 'Amdanga', blockCode: '01' },
  ASHOKENAGAR: { block: 'Habra - I', blockCode: '02' },
  BANIPUR: { block: 'Habra - I', blockCode: '02' },
  BARASAT: { block: 'Barasat - I', blockCode: '03' },
  'BARASAT WEST': { block: 'Barasat - II', blockCode: '04' },
  BERACHAMPA: { block: 'Deganga', blockCode: '05' },
  DEGANGA: { block: 'Deganga', blockCode: '05' },
  DUTTAPUKUR: { block: 'Barasat - I', blockCode: '03' },
  'HABRA - I': { block: 'Habra - I', blockCode: '02' },
  'HABRA - II': { block: 'Habra - II', blockCode: '06' },
  MADHYAMGRAM: { block: 'Barasat - II', blockCode: '04' },
  'MADHYAMGRAM EAST': { block: 'Barasat - II', blockCode: '04' },
  RAJARHAT: { block: 'Rajarhat', blockCode: '07' },
  'RAJARHAT WEST': { block: 'Rajarhat', blockCode: '07' },

  BARANAGAR: { block: 'Barrackpore - II', blockCode: '08' },
  BARRACKPORE: { block: 'Barrackpore - I', blockCode: '09' },
  BHATPARA: { block: 'Barrackpore - I', blockCode: '09' },
  BIZPUR: { block: 'Barrackpore - I', blockCode: '09' },
  'DUM DUM': { block: 'Barrackpore - II', blockCode: '08' },
  'DUM DUM NEW': { block: 'Barrackpore - II', blockCode: '08' },
  'DUM DUM NORTH': { block: 'Barrackpore - II', blockCode: '08' },
  'DUM DUM SOUTH': { block: 'Barrackpore - II', blockCode: '08' },
  HALISAHAR: { block: 'Barrackpore - I', blockCode: '09' },
  ICHHAPUR: { block: 'Barrackpore - I', blockCode: '09' },
  KAMARHATI: { block: 'Barrackpore - II', blockCode: '08' },
  'KAMARHATI NEW': { block: 'Barrackpore - II', blockCode: '08' },
  KHARDAH: { block: 'Barrackpore - II', blockCode: '08' },
  'KHARDAH SOUTH': { block: 'Barrackpore - II', blockCode: '08' },
  NAIHATI: { block: 'Barrackpore - I', blockCode: '09' },
  'NAIHATI EAST': { block: 'Barrackpore - I', blockCode: '09' },
  PANIHATI: { block: 'Barrackpore - II', blockCode: '08' },
  SHYAMNAGAR: { block: 'Barrackpore - I', blockCode: '09' },

  BADURIA: { block: 'Baduria', blockCode: '10' },
  'BADURIA EAST': { block: 'Baduria', blockCode: '10' },
  'BADURIA NORTH': { block: 'Baduria', blockCode: '10' },
  'BASIRHAT EAST': { block: 'Basirhat - I', blockCode: '11' },
  'BASIRHAT NEW': { block: 'Basirhat - I', blockCode: '11' },
  'BASIRHAT SOUTH': { block: 'Basirhat - II', blockCode: '12' },
  'BASIRHAT WEST': { block: 'Basirhat - II', blockCode: '12' },
  HAROA: { block: 'Haroa', blockCode: '13' },
  HASNABAD: { block: 'Hasnabad', blockCode: '14' },
  'HASNABAD SOUTH': { block: 'Hasnabad', blockCode: '14' },
  HINGALGANJ: { block: 'Hingalganj', blockCode: '15' },
  'HINGALGANJ SOUTH': { block: 'Hingalganj', blockCode: '15' },
  MINAKHAN: { block: 'Minakhan', blockCode: '16' },
  SANDESHKHALI: { block: 'Sandeshkhali - I', blockCode: '17' },
  'SANDESHKHALI NORTH': { block: 'Sandeshkhali - II', blockCode: '18' },
  SWARUPNAGAR: { block: 'Swarupnagar', blockCode: '19' },
  'SWARUPNAGAR NORTH': { block: 'Swarupnagar', blockCode: '19' },

  'BAGDAH EAST': { block: 'Bagdah', blockCode: '20' },
  'BAGDAH WEST': { block: 'Bagdah', blockCode: '20' },
  'BONGAON - I': { block: 'Bongaon', blockCode: '21' },
  'BONGAON - II': { block: 'Bongaon', blockCode: '21' },
  GAIGHATA: { block: 'Gaighata', blockCode: '22' },
  'GAIGHATA EAST': { block: 'Gaighata', blockCode: '22' },
  GOPALNAGAR: { block: 'Bongaon', blockCode: '21' },
  NAHATA: { block: 'Gaighata', blockCode: '22' },
};

const SCHOOL_SUFFIXES = [
  'F.P. SCHOOL',
  'PRIMARY SCHOOL',
  'BOARD F.P. SCHOOL',
  'MODEL PRIMARY SCHOOL',
  'GSFP SCHOOL',
  'HIGH ATTACHED PRIMARY',
];

const LOCALITY_QUALIFIERS = [
  'EAST',
  'WEST',
  'NORTH',
  'SOUTH',
  'TOWN',
  'BAZAR',
  'STATION',
  'VIDYAPITH',
  'COLONY',
  'NO. 1',
  'NO. 2',
  'NO. 3',
];

function toTitleLabel(raw: string): string {
  return raw
    .split(' ')
    .map((part) => (part === '-' || part === 'I' || part === 'II' ? part : part.charAt(0) + part.slice(1).toLowerCase()))
    .join(' ');
}

/**
 * Generates 158 structured North 24 Parganas vacancy schools distributed across all
 * 57 official CLRC circles and 22 district blocks. Replaceable anytime via Admin CSV Import.
 */
export function buildInitialSchools(): CounselingSchool[] {
  const flatCircles: Array<{ subDivision: string; circle: string }> = [];
  for (const [subDivision, circles] of Object.entries(NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION)) {
    for (const circle of circles) {
      flatCircles.push({ subDivision, circle });
    }
  }

  const schools: CounselingSchool[] = [];
  const totalCount = 158;
  const usedNames = new Map<string, number>();

  for (let i = 0; i < totalCount; i++) {
    const pick = flatCircles[i % flatCircles.length];
    const blockInfo = CIRCLE_BLOCK_MAP[pick.circle] ?? { block: pick.subDivision, blockCode: '03' };
    const circleIndex = Math.floor(i / flatCircles.length);
    const seq = String(i + 1).padStart(3, '0');
    const udise = `1911${blockInfo.blockCode}${String((i % 89) + 11).padStart(2, '0')}${seq}`;

    const baseCircle = pick.circle.replace(/\s*-\s*/g, ' ');
    const qual = LOCALITY_QUALIFIERS[(i * 3 + circleIndex) % LOCALITY_QUALIFIERS.length];
    const suffix = SCHOOL_SUFFIXES[(i + circleIndex) % SCHOOL_SUFFIXES.length];
    let schoolName = `${baseCircle} ${qual} ${suffix}`;
    const prevCount = usedNames.get(schoolName) || 0;
    if (prevCount > 0) {
      schoolName = `${baseCircle} ${qual} ${suffix} (UNIT ${prevCount + 1})`;
    }
    usedNames.set(schoolName, prevCount + 1);

    let medium = 'Bengali';
    if (i % 19 === 0) medium = 'Hindi';
    else if (i % 29 === 0) medium = 'Urdu';
    else if (i % 41 === 0) medium = 'English';

    const cwsnEnrolled = 2 + ((i * 7 + 3) % 13); // 2..14 CWSN enrolled

    schools.push({
      udise,
      name: schoolName,
      block: blockInfo.block,
      circle: toTitleLabel(pick.circle),
      subDivision: pick.subDivision,
      medium,
      cwsnEnrolled,
      status: 'available',
    });
  }

  return schools;
}

export function buildInitialCounselingState(): CounselingState {
  const candidates: CounselingCandidate[] = RAW_CANDIDATES.map((c) => ({
    ...c,
    status: c.sl === 1 ? 'calling' : 'waiting',
  }));
  return {
    version: 1,
    activeCandidateSl: 1,
    candidates,
    schools: buildInitialSchools(),
    lastEvent: {
      id: `init-${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: 'call',
      message: 'Counseling initialized. Sl No. 1 — RACHAYITA BISWAS is ready to be called.',
    },
    updatedAt: new Date().toISOString(),
  };
}

export function loadCounselingState(): CounselingState {
  if (typeof window === 'undefined') return buildInitialCounselingState();
  try {
    const raw = window.localStorage.getItem(COUNSELING_STORAGE_KEY);
    if (!raw) return buildInitialCounselingState();
    const parsed = JSON.parse(raw) as Partial<CounselingState>;
    if (
      !parsed ||
      !Array.isArray(parsed.candidates) ||
      parsed.candidates.length !== 29 ||
      !Array.isArray(parsed.schools) ||
      parsed.schools.length === 0
    ) {
      return buildInitialCounselingState();
    }
    return parsed as CounselingState;
  } catch {
    return buildInitialCounselingState();
  }
}

export function saveCounselingState(state: CounselingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COUNSELING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playCounselingChime(kind: 'call' | 'allot' | 'absent' | 'undo'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const scheduleTone = (freq: number, start: number, duration: number, volume: number, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    };

    if (kind === 'call') {
      // Pleasant two-note hall announcement chime (D5 -> A5)
      scheduleTone(587.33, now, 0.36, 0.22);
      scheduleTone(880.0, now + 0.19, 0.55, 0.24);
    } else if (kind === 'allot') {
      // Confirming triad (C5 -> E5 -> G5)
      scheduleTone(523.25, now, 0.22, 0.18);
      scheduleTone(659.25, now + 0.11, 0.26, 0.2);
      scheduleTone(783.99, now + 0.22, 0.5, 0.24);
    } else if (kind === 'absent') {
      scheduleTone(392.0, now, 0.22, 0.16, 'triangle');
      scheduleTone(311.13, now + 0.14, 0.34, 0.16, 'triangle');
    } else {
      scheduleTone(523.25, now, 0.2, 0.15, 'sine');
    }
  } catch {
    // Web Audio API unavailable or blocked
  }
}

function csvEscape(value: string | number | undefined): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportAllotmentCsv(
  candidates: CounselingCandidate[],
  schools: CounselingSchool[]
): void {
  const schoolByUdise = new Map<string, CounselingSchool>();
  for (const sc of schools) schoolByUdise.set(sc.udise, sc);

  const headers = [
    'Sl No',
    'Name',
    'Reg No',
    'TET Roll',
    'Caste',
    'Total Score',
    'State Rank',
    'Status',
    'Allotted School Name',
    'UDISE Code',
    'Block',
    'Circle',
  ];

  const rows = [...candidates]
    .sort((a, b) => a.sl - b.sl)
    .map((c) => {
      const sc = c.allottedSchoolUdise ? schoolByUdise.get(c.allottedSchoolUdise) : undefined;
      return [
        c.sl,
        c.name,
        c.reg,
        c.roll,
        c.caste,
        c.score.toFixed(3),
        c.rank,
        c.status.toUpperCase(),
        sc?.name || '',
        sc?.udise || '',
        sc?.block || '',
        sc?.circle || '',
      ]
        .map(csvEscape)
        .join(',');
    });

  const csvContent = `\uFEFF${headers.map(csvEscape).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DPSC_N24P_Special_Ed_Counseling_Allotment_2026.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Parses an uploaded CSV of schools into CounselingSchool records.
 * Expected columns (flexible header names): UDISE, School Name, Block, Circle, Medium, CWSN Enrolled
 */
export function parseSchoolsCsv(csvText: string): { schools: CounselingSchool[]; error?: string } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { schools: [], error: 'CSV must include a header row and at least one school row.' };
  }

  const headerCells = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findIdx = (patterns: RegExp[], fallback: number) => {
    const found = headerCells.findIndex((h) => patterns.some((p) => p.test(h)));
    return found >= 0 ? found : fallback;
  };

  const udiseIdx = findIdx([/udise/], 0);
  const nameIdx = findIdx([/school/, /name/], 1);
  const blockIdx = findIdx([/block/], 2);
  const circleIdx = findIdx([/circle/, /clrc/], 3);
  const mediumIdx = findIdx([/medium/], 4);
  const cwsnIdx = findIdx([/cwsn/, /enrolled/, /student/], 5);

  const seenUdise = new Set<string>();
  const schools: CounselingSchool[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const udise = (cols[udiseIdx] || '').replace(/[^0-9A-Za-z]/g, '').trim();
    const name = (cols[nameIdx] || '').trim();
    if (!udise || !name || seenUdise.has(udise)) continue;
    seenUdise.add(udise);
    const block = (cols[blockIdx] || 'Barasat - I').trim();
    const circle = (cols[circleIdx] || block).trim();
    const medium = (cols[mediumIdx] || 'Bengali').trim() || 'Bengali';
    const cwsnRaw = Number.parseInt(cols[cwsnIdx] || '0', 10);
    schools.push({
      udise,
      name,
      block,
      circle,
      subDivision: 'North 24 Parganas',
      medium,
      cwsnEnrolled: Number.isFinite(cwsnRaw) && cwsnRaw >= 0 ? cwsnRaw : 0,
      status: 'available',
    });
  }

  if (schools.length === 0) {
    return { schools: [], error: 'No valid school rows with UDISE code and School Name were found.' };
  }

  return { schools };
}
