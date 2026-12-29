import type {
  AgeGroupConfig,
  AttendantType,
  DraftStudent,
  GroupCode,
  OfficialEventSlot,
  PanchayatDefinition,
  PanchayatId,
  PortalConfig,
  RegistrationStatus,
  SportsEventConfig,
  StatusMovementEntry,
  StatusMovementStage,
  TrackingProjection,
} from '../types/sports';

import heroGroundImg from '../assets/images/hero_saffron_stadium_1796480872640.jpg';
import trackSprintImg from '../assets/images/card_saffron_track_1796480866988.jpg';
import fieldYogaImg from '../assets/images/card_saffron_field_1796480868889.jpg';

export const ALLOWED_GOOGLE_ADMINS: readonly string[] = [
  'subhajitnandan2@gmail.com',
  'subhajit@n24pgsdpsc.in',
];
export const ADMIN_AUTH_DOMAIN = 'n24pgsdpsc.in';
export const DPSC_LOGIN_ID = 'admindpsc';
export const DPSC_AUTH_EMAIL = 'admindpsc@n24pdpsc.org';
export const SI_LOGIN_ID = 'adminsi';
export const SI_AUTH_EMAIL = 'adminsi@gaighataeastcircle.org';
export const JUDGE_AUTH_DOMAIN = 'judges.n24pdpsc.internal';
export const REPORTING_AUTH_DOMAIN = 'reporting.n24pdpsc.internal';
export const REPORTING_DAY_DATE_ISO = '2026-12-23';
export const REPORTING_DAY_LABEL = '23/12/2026';
export const PORTAL_CONFIG_DOC_ID = 'main';
export const DEFAULT_SUBMISSION_DEADLINE_ISO = '2026-12-15T23:59:00+05:30';
export const DEFAULT_SUBMISSION_DEADLINE_LABEL = '15 December 2026 at 11:59 PM';

export const OFFICIAL_DPSC_LOGO_URL = '/assets/aistudio/1797143755217_79312f79.png';
export const OFFICIAL_ANDROID_APP_URL = 'https://drive.google.com/file/d/1qdhUNqKHswspaCnlSaOt8Lvmr8pqBWkC/view?usp=drivesdk';
export const OFFICIAL_FACEBOOK_PAGE_URL = 'https://www.facebook.com/share/1EnBpXtNQ8/';

export function normalizeJudgeLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._\-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

export function isValidJudgeLoginId(loginId: string): boolean {
  return /^[a-z0-9][a-z0-9._\-]{2,31}$/.test(loginId);
}

export function judgeLoginIdToAuthEmail(loginId: string): string {
  const clean = normalizeJudgeLoginId(loginId);
  return `${clean}@${JUDGE_AUTH_DOMAIN}`;
}

export function normalizeReportingLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._\-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

export function isValidReportingLoginId(loginId: string): boolean {
  return /^[a-z0-9][a-z0-9._\-]{2,31}$/.test(loginId);
}

export function reportingLoginIdToAuthEmail(loginId: string): string {
  const clean = normalizeReportingLoginId(loginId);
  return `${clean}@${REPORTING_AUTH_DOMAIN}`;
}

export const COUNSELING_VERIFIER_AUTH_DOMAIN = 'verifiers.n24pdpsc.internal';

export function normalizeVerifierLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._\-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

export function isValidVerifierLoginId(loginId: string): boolean {
  return /^[a-z0-9][a-z0-9._\-]{2,31}$/.test(loginId);
}

export function verifierLoginIdToAuthEmail(loginId: string): string {
  const clean = normalizeVerifierLoginId(loginId);
  return `${clean}@${COUNSELING_VERIFIER_AUTH_DOMAIN}`;
}

export const COUNSELING_APPT_DESK_AUTH_DOMAIN = 'apptdesk.n24pdpsc.internal';

export function normalizeApptDeskLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._\-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

export function isValidApptDeskLoginId(loginId: string): boolean {
  return /^[a-z0-9][a-z0-9._\-]{2,31}$/.test(loginId);
}

export function apptDeskLoginIdToAuthEmail(loginId: string): string {
  const clean = normalizeApptDeskLoginId(loginId);
  return `${clean}@${COUNSELING_APPT_DESK_AUTH_DOMAIN}`;
}

export const SUBDIVISION_AUTH_DOMAIN = 'n24pgsdpsc.local';
export const OFFICIAL_SUBDIVISION_PORTAL_URL = 'https://www.n24pgsdpsc.in/#register';

export function normalizeSubdivisionLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._\-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

export function isValidSubdivisionLoginId(loginId: string): boolean {
  return /^[a-z0-9][a-z0-9._\-]{2,31}$/.test(loginId);
}

export function subdivisionLoginIdToAuthEmail(loginId: string): string {
  const clean = normalizeSubdivisionLoginId(loginId);
  return `${clean}@${SUBDIVISION_AUTH_DOMAIN}`;
}

export const ALL_ATTENDANT_TYPES: readonly AttendantType[] = [
  'Guardian',
  'Volunteer',
  'Judge',
  'Committee Member',
  'Teacher',
  'Official',
  'Guest',
  'Other',
] as const;

export function generateAttendantPassCode(type: AttendantType): string {
  const prefixMap: Record<AttendantType, string> = {
    Guest: 'GST',
    Guardian: 'GRD',
    Teacher: 'TCH',
    Volunteer: 'VOL',
    Judge: 'JDG',
    'Committee Member': 'MEM',
    Official: 'OFF',
    Other: 'OTH',
  };
  const prefix = prefixMap[type] || 'REG';
  const num = Math.floor(1000 + Math.random() * 9000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const suffix = chars[Math.floor(Math.random() * chars.length)] + chars[Math.floor(Math.random() * chars.length)];
  return `N24P-23DEC-${prefix}-${num}${suffix}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTime24To12(hhmm: string): string {
  const clean = (hhmm || '').trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean || '—';
  const h = Number(match[1]);
  const m = match[2];
  if (!Number.isFinite(h) || h < 0 || h > 23) return clean;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${m} ${period}`;
}

export const ASSET_IMAGES = {
  crest: OFFICIAL_DPSC_LOGO_URL,
  heroGround: heroGroundImg,
  trackSprint: trackSprintImg,
  fieldYoga: fieldYogaImg,
} as const;

export const CLASS_OPTIONS = ['PP', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V'];

export const NORTH_24_PARGANAS_SUBDIVISIONS = [
  'Barasat',
  'Barrackpore',
  'Basirhat',
  'Bongaon',
] as const;

export type North24ParganasSubDivision = (typeof NORTH_24_PARGANAS_SUBDIVISIONS)[number];

/**
 * Official 57 Circles of North 24 Parganas District Primary School Council
 * (N/7, K.K. Mitra Road, Barasat, Kolkata-700124), mapped across the 4 official Sub-Divisions.
 */
export const NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION: Record<North24ParganasSubDivision, string[]> = {
  Barasat: [
    'AMDANGA',
    'ASHOKENAGAR',
    'BANIPUR',
    'BARASAT',
    'BARASAT WEST',
    'BERACHAMPA',
    'DEGANGA',
    'DUTTAPUKUR',
    'HABRA - I',
    'HABRA - II',
    'MADHYAMGRAM',
    'MADHYAMGRAM EAST',
    'RAJARHAT',
    'RAJARHAT WEST',
  ],
  Barrackpore: [
    'BARANAGAR',
    'BARRACKPORE',
    'BHATPARA',
    'BIZPUR',
    'DUM DUM',
    'DUM DUM NEW',
    'DUM DUM NORTH',
    'DUM DUM SOUTH',
    'HALISAHAR',
    'ICHHAPUR',
    'KAMARHATI',
    'KAMARHATI NEW',
    'KHARDAH',
    'KHARDAH SOUTH',
    'NAIHATI',
    'NAIHATI EAST',
    'PANIHATI',
    'SHYAMNAGAR',
  ],
  Basirhat: [
    'BADURIA',
    'BADURIA EAST',
    'BADURIA NORTH',
    'BASIRHAT EAST',
    'BASIRHAT NEW',
    'BASIRHAT SOUTH',
    'BASIRHAT WEST',
    'HAROA',
    'HASNABAD',
    'HASNABAD SOUTH',
    'HINGALGANJ',
    'HINGALGANJ SOUTH',
    'MINAKHAN',
    'SANDESHKHALI',
    'SANDESHKHALI NORTH',
    'SWARUPNAGAR',
    'SWARUPNAGAR NORTH',
  ],
  Bongaon: [
    'BAGDAH EAST',
    'BAGDAH WEST',
    'BONGAON - I',
    'BONGAON - II',
    'GAIGHATA',
    'GAIGHATA EAST',
    'GOPALNAGAR',
    'NAHATA',
  ],
};

/** Complete alphabetical list of all 57 official North 24 Parganas DPSC Circles */
export const ALL_OFFICIAL_DPSC_CIRCLES: readonly string[] = Object.values(
  NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION
)
  .flat()
  .sort((a, b) => a.localeCompare(b));

export function isOfficialDpscCircle(circleName: string): boolean {
  const clean = (circleName || '').trim().toUpperCase();
  if (!clean) return false;
  return ALL_OFFICIAL_DPSC_CIRCLES.includes(clean);
}

export function getCirclesForSubDivision(subDivIdOrName: string): string[] {
  const clean = (subDivIdOrName || '').trim().toLowerCase();
  if (!clean) return [];
  for (const [subName, circles] of Object.entries(NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION)) {
    const slug = `sub-${subName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (clean === subName.toLowerCase() || clean === slug || clean.includes(subName.toLowerCase())) {
      return circles;
    }
  }
  return [];
}

const makeSubDivision = (
  id: string,
  code: string,
  name: North24ParganasSubDivision,
  nameBn: string
): PanchayatDefinition => ({
  id,
  code,
  name,
  nameBn,
  subDivision: name,
  convenorName: '',
  convenorSchool: '',
  convenorUdise: '',
  convenorPhone: '',
  convenorEmail: '',
});

export const DEFAULT_PANCHAYATS: PanchayatDefinition[] = [
  makeSubDivision('sub-barasat-sadar', 'BRST', 'Barasat', 'বারাসাত'),
  makeSubDivision('sub-barrackpore', 'BKP', 'Barrackpore', 'ব্যারাকপুর'),
  makeSubDivision('sub-basirhat', 'BSRH', 'Basirhat', 'বসিরহাট'),
  makeSubDivision('sub-bongaon', 'BNGN', 'Bongaon', 'বনগাঁ'),
];

export const DEFAULT_SUBDIVISIONS = DEFAULT_PANCHAYATS;
export const DEFAULT_CIRCLES = DEFAULT_PANCHAYATS;
export const PANCHAYAT_IDS: PanchayatId[] = DEFAULT_PANCHAYATS.map((p) => p.id);

export const OFFICIAL_POST_OPTIONS = [
  'Chairman (DPSC)',
  'Secretary (DPSC)',
  'District Inspector of Schools (D.I)',
  'Additional Inspector of Schools (A.I)',
  'Sub-Inspector of Schools (S.I)',
  'DPSC Staff',
  'District Co-Ordinator',
  'Sub-Division Co-Ordinator',
  'Circle Co-Ordinator',
  'Joint Co-Ordinator',
  'Co-Ordinator',
  'Chief Technical Official',
  'Track & Field Judge',
  'Starter / Timekeeper',
  'Call Room Officer',
  'Certificate Desk Officer',
  'Medical / First-Aid Officer',
  'Ground Official / Volunteer',
] as const;

export function createCircleIdFromName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return slug ? `sub-${slug}` : `sub-${Date.now().toString(36)}`;
}

export function isLegacyGaighataPanchayats(
  incoming?: Array<Partial<PanchayatDefinition>> | null
): boolean {
  if (!Array.isArray(incoming) || incoming.length === 0) return false;
  const isLegacy7Gp =
    incoming.length === 7 && incoming.every((p) => typeof p?.id === 'string' && /^gp-[1-7]$/.test(p.id));
  const isLegacy41Circles =
    incoming.some((p) => typeof p?.id === 'string' && p.id.startsWith('cir-')) &&
    !incoming.some((p) => typeof p?.id === 'string' && p.id.startsWith('sub-'));
  return isLegacy7Gp || isLegacy41Circles;
}

export function isLegacyGaighataPortalConfig(raw?: Partial<PortalConfig> | null): boolean {
  if (!raw) return false;
  const circleLower = (raw.circleName || '').trim().toLowerCase();
  const seasonLower = (raw.seasonLabel || '').trim().toLowerCase();
  return (
    circleLower === 'gaighata east circle' ||
    seasonLower.includes('circle level primary school sports') ||
    isLegacyGaighataPanchayats(raw.panchayats)
  );
}

export function getOfficialPanchayat(
  panchayatId: string,
  subDivisions?: PanchayatDefinition[]
): PanchayatDefinition | undefined {
  const source = Array.isArray(subDivisions) && subDivisions.length > 0 ? subDivisions : DEFAULT_PANCHAYATS;
  return source.find((p) => p.id === panchayatId) ?? DEFAULT_PANCHAYATS.find((p) => p.id === panchayatId);
}

export function getOfficialPanchayatName(
  panchayatId: string,
  fallback = '',
  subDivisions?: PanchayatDefinition[]
): string {
  return getOfficialPanchayat(panchayatId, subDivisions)?.name ?? (fallback || panchayatId);
}

export const DEFAULT_GROUPS: AgeGroupConfig[] = [
  {
    code: 'A',
    name: 'Group A',
    nameBn: 'ক বিভাগ (01/01/2019 to Onwards)',
    dobMin: '2019-01-01',
    dobMax: '',
    maxEvents: 2,
    description:
      'Born on or after 01/01/2019 (Boys & Girls): 75m Race, Long Jump, Shuttle Race (Crouch / Normal Start) — Max 2 events OR Yoga only.',
  },
  {
    code: 'B',
    name: 'Group B',
    nameBn: 'খ বিভাগ (01/01/2017 to 31/12/2018)',
    dobMin: '2017-01-01',
    dobMax: '2018-12-31',
    maxEvents: 2,
    description:
      'Born between 01/01/2017 and 31/12/2018 (Boys & Girls): 100m Race, 200m Race, High Jump, Long Jump — Max 2 events OR Yoga OR Gymnastics.',
  },
  {
    code: 'C',
    name: 'Group C',
    nameBn: 'গ বিভাগ (01/01/2015 to 31/12/2016)',
    dobMin: '2015-01-01',
    dobMax: '2016-12-31',
    maxEvents: 2,
    description:
      'Born between 01/01/2015 and 31/12/2016 (Boys & Girls): 100m Race, 200m Race, High Jump, Long Jump — Max 2 events OR Yoga OR Gymnastics.',
  },
];

export const DEFAULT_EVENTS: SportsEventConfig[] = [
  { id: 'a-shuttle-race', name: 'Shuttle Race', nameBn: 'শাটল দৌড়', groupCode: 'A', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '09:30 AM', groundArea: 'Main Track — Lanes 1–6' },
  { id: 'a-75m-run', name: '75 Meter Run', nameBn: '৭৫ মিটার দৌড়', groupCode: 'A', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '10:00 AM', groundArea: 'Main Track — Lanes 1–6' },
  { id: 'a-long-jump', name: 'Long Jump', nameBn: 'লং জাম্প', groupCode: 'A', gender: 'Both', category: 'Field', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '10:30 AM', groundArea: 'East Sand Pit' },
  { id: 'a-yoga', name: 'Yoga', nameBn: 'যোগা', groupCode: 'A', gender: 'Both', category: 'Gymnastics & Yoga', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '11:30 AM', groundArea: 'Stage Pavilion' },
  { id: 'b-100m-run', name: '100 Meter Run', nameBn: '১০০ মিটার দৌড়', groupCode: 'B', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '10:15 AM', groundArea: 'Main Track — Lanes 1–6' },
  { id: 'b-200m-run', name: '200 Meter Run', nameBn: '২০০ মিটার দৌড়', groupCode: 'B', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '11:00 AM', groundArea: 'Full 200m Oval Track' },
  { id: 'b-long-jump', name: 'Long Jump', nameBn: 'লং জাম্প', groupCode: 'B', gender: 'Both', category: 'Field', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '11:15 AM', groundArea: 'East Sand Pit' },
  { id: 'b-high-jump', name: 'High Jump', nameBn: 'হাই জাম্প', groupCode: 'B', gender: 'Both', category: 'Field', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '12:00 PM', groundArea: 'North Field Apron' },
  { id: 'b-yoga', name: 'Yoga', nameBn: 'যোগা', groupCode: 'B', gender: 'Both', category: 'Gymnastics & Yoga', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '12:45 PM', groundArea: 'Stage Pavilion' },
  { id: 'b-gymnastic', name: 'Gymnastic', nameBn: 'জিমন্যাস্টিক', groupCode: 'B', gender: 'Both', category: 'Gymnastics & Yoga', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '01:30 PM', groundArea: 'Central Mat Arena' },
  { id: 'c-100m-run', name: '100 Meter Run', nameBn: '১০০ মিটার দৌড়', groupCode: 'C', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '10:35 AM', groundArea: 'Main Track — Lanes 1–6' },
  { id: 'c-200m-run', name: '200 Meter Run', nameBn: '২০০ মিটার দৌড়', groupCode: 'C', gender: 'Both', category: 'Track', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '11:30 AM', groundArea: 'Full 200m Oval Track' },
  { id: 'c-long-jump', name: 'Long Jump', nameBn: 'লং জাম্প', groupCode: 'C', gender: 'Both', category: 'Field', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '12:00 PM', groundArea: 'East Sand Pit' },
  { id: 'c-high-jump', name: 'High Jump', nameBn: 'হাই জাম্প', groupCode: 'C', gender: 'Both', category: 'Field', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '12:45 PM', groundArea: 'North Field Apron' },
  { id: 'c-yoga', name: 'Yoga', nameBn: 'যোগা', groupCode: 'C', gender: 'Both', category: 'Gymnastics & Yoga', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '01:30 PM', groundArea: 'Stage Pavilion' },
  { id: 'c-gymnastic', name: 'Gymnastic', nameBn: 'জিমন্যাস্টিক', groupCode: 'C', gender: 'Both', category: 'Gymnastics & Yoga', countsTowardLimit: true, isRelay: false, active: true, scheduleTime: '02:15 PM', groundArea: 'Central Mat Arena' },
];

export const OFFICIAL_32_EVENT_SLOTS: OfficialEventSlot[] = [
  { sl: 1, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Boys', eventId: 'a-shuttle-race', eventName: 'Shuttle Race' },
  { sl: 2, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Boys', eventId: 'a-75m-run', eventName: '75 Meter Run' },
  { sl: 3, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Boys', eventId: 'a-long-jump', eventName: 'Long Jump' },
  { sl: 4, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Boys', eventId: 'a-yoga', eventName: 'Yoga' },
  { sl: 5, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Girls', eventId: 'a-shuttle-race', eventName: 'Shuttle Race' },
  { sl: 6, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Girls', eventId: 'a-75m-run', eventName: '75 Meter Run' },
  { sl: 7, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Girls', eventId: 'a-long-jump', eventName: 'Long Jump' },
  { sl: 8, groupCode: 'A', dobRangeLabel: '01/01/2019 to Onwards', gender: 'Girls', eventId: 'a-yoga', eventName: 'Yoga' },
  { sl: 9, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-100m-run', eventName: '100 Meter Run' },
  { sl: 10, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-200m-run', eventName: '200 Meter Run' },
  { sl: 11, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-long-jump', eventName: 'Long Jump' },
  { sl: 12, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-high-jump', eventName: 'High Jump' },
  { sl: 13, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-yoga', eventName: 'Yoga' },
  { sl: 14, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Boys', eventId: 'b-gymnastic', eventName: 'Gymnastic' },
  { sl: 15, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-100m-run', eventName: '100 Meter Run' },
  { sl: 16, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-200m-run', eventName: '200 Meter Run' },
  { sl: 17, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-long-jump', eventName: 'Long Jump' },
  { sl: 18, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-high-jump', eventName: 'High Jump' },
  { sl: 19, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-yoga', eventName: 'Yoga' },
  { sl: 20, groupCode: 'B', dobRangeLabel: '01/01/2017 to 31/12/2018', gender: 'Girls', eventId: 'b-gymnastic', eventName: 'Gymnastic' },
  { sl: 21, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-100m-run', eventName: '100 Meter Run' },
  { sl: 22, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-200m-run', eventName: '200 Meter Run' },
  { sl: 23, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-long-jump', eventName: 'Long Jump' },
  { sl: 24, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-high-jump', eventName: 'High Jump' },
  { sl: 25, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-yoga', eventName: 'Yoga' },
  { sl: 26, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Boys', eventId: 'c-gymnastic', eventName: 'Gymnastic' },
  { sl: 27, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-100m-run', eventName: '100 Meter Run' },
  { sl: 28, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-200m-run', eventName: '200 Meter Run' },
  { sl: 29, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-long-jump', eventName: 'Long Jump' },
  { sl: 30, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-high-jump', eventName: 'High Jump' },
  { sl: 31, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-yoga', eventName: 'Yoga' },
  { sl: 32, groupCode: 'C', dobRangeLabel: '01/01/2015 to 31/12/2016', gender: 'Girls', eventId: 'c-gymnastic', eventName: 'Gymnastic' },
];

export const COMMITTEE_ROLES = [
  'Chairman (DPSC)',
  'Secretary (DPSC)',
  'District Inspector of Schools (PE)',
  'President',
  'Vice President',
  'District Sports Convenor',
  'Joint Convenor',
  'Sub-Divisional Convenor',
  'Sub-Inspector of Schools (SI)',
  'Circle Convenor',
  'Treasurer',
  'Chief Technical Official',
  'Chief Patron',
  'Patron',
  'Advisor',
  'Committee Member',
  'Website Designer',
];

export const TEACHER_DESIGNATIONS = [
  'Sub-Inspector of Schools (SI)',
  'Circle Convenor',
  'Circle Sports Secretary',
  'Head Teacher',
  'Teacher-in-Charge (TIC)',
  'Escort Teacher',
  'Assistant Teacher',
  'Track / Field Judge',
  'Timekeeper',
  'District Committee Member',
  'Ground Volunteer',
  'Medical / First-Aid Desk',
];

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  seasonLabel: '42nd Annual District Primary School Sports Meet 2026',
  circleName: 'North 24 Parganas DPSC',
  districtLabel: 'North 24 Parganas District Primary School Council · West Bengal',
  venue: 'North 24 Parganas District Central Sports Ground',
  eventDates: 'December 2026 (Schedule notified by DPSC)',
  announcement:
    'Official North 24 Parganas 42nd Annual Sports 2026 portal is active. Sub-Division wise student details are entered by the Host Circle of the concerned Sub-Division (4 Sub-Divisions · 57 Official Circles) — strictly 2 qualifiers (1st & 2nd Position) per Event.',
  registrationOpen: true,
  strictValidation: false,
  maxStateParticipations: 2,
  submissionDeadlineIso: DEFAULT_SUBMISSION_DEADLINE_ISO,
  submissionDeadlineLabel: DEFAULT_SUBMISSION_DEADLINE_LABEL,
  websiteDesigner: '',
  appDownloadEnabled: true,
  appDownloadUrl: OFFICIAL_ANDROID_APP_URL,
  appDownloadTitle: 'Download Official North 24 Parganas DPSC Android App',
  appDownloadVersion: 'v1.0',
  appDownloadNotes:
    'Install the official Android app on your mobile phone for quick access to 42nd Annual Sports 2026 notices, live results, Sub-Division participant tracking, and reporting updates.',
  appDownloadUpdatedAt: '',
  groups: DEFAULT_GROUPS,
  events: DEFAULT_EVENTS,
  panchayats: DEFAULT_PANCHAYATS,
  committeeMembers: [],
};

export function mergeOfficialPanchayats(
  incoming?: Array<Partial<PanchayatDefinition>> | null
): PanchayatDefinition[] {
  if (!Array.isArray(incoming) || incoming.length === 0 || isLegacyGaighataPanchayats(incoming)) {
    return DEFAULT_PANCHAYATS;
  }

  const incomingById = new Map<string, Partial<PanchayatDefinition>>();
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string') continue;
    const cleanId = item.id.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '').slice(0, 48);
    if (cleanId) incomingById.set(cleanId, item);
  }

  // Always return the 4 official North 24 Parganas Sub-Divisions in canonical order,
  // preserving District Admin–assigned Host Circle / Sub-Division Co-Ordinator details on matching sub-* IDs.
  return DEFAULT_PANCHAYATS.map((def) => {
    const saved = incomingById.get(def.id);
    if (!saved) return def;
    return {
      ...def,
      convenorName: (saved.convenorName || '').trim().slice(0, 120),
      convenorSchool: (saved.convenorSchool || '').trim().slice(0, 180),
      convenorUdise: (saved.convenorUdise || '').trim().slice(0, 24),
      convenorPhone: (saved.convenorPhone || '').trim().slice(0, 24),
      convenorEmail: (saved.convenorEmail || '').trim().toLowerCase().slice(0, 160),
    };
  });
}

export function buildSafePortalConfigPayload(
  config: Partial<PortalConfig>,
  updatedByUid: string,
  updatedAtValue: unknown
) {
  const maxStateRaw = Number(config.maxStateParticipations);
  const maxStateParticipations = Number.isFinite(maxStateRaw)
    ? Math.min(5, Math.max(1, Math.round(maxStateRaw)))
    : DEFAULT_PORTAL_CONFIG.maxStateParticipations;

  return {
    seasonLabel: (config.seasonLabel || DEFAULT_PORTAL_CONFIG.seasonLabel).trim().slice(0, 140) || DEFAULT_PORTAL_CONFIG.seasonLabel,
    circleName: (config.circleName || DEFAULT_PORTAL_CONFIG.circleName).trim().slice(0, 140) || DEFAULT_PORTAL_CONFIG.circleName,
    districtLabel: (config.districtLabel || DEFAULT_PORTAL_CONFIG.districtLabel).trim().slice(0, 140),
    venue: (config.venue || DEFAULT_PORTAL_CONFIG.venue).trim().slice(0, 180),
    eventDates: (config.eventDates || DEFAULT_PORTAL_CONFIG.eventDates).trim().slice(0, 100),
    announcement: (config.announcement ?? DEFAULT_PORTAL_CONFIG.announcement).trim().slice(0, 600),
    registrationOpen: typeof config.registrationOpen === 'boolean' ? config.registrationOpen : DEFAULT_PORTAL_CONFIG.registrationOpen,
    strictValidation: typeof config.strictValidation === 'boolean' ? config.strictValidation : DEFAULT_PORTAL_CONFIG.strictValidation,
    maxStateParticipations,
    submissionDeadlineIso:
      (config.submissionDeadlineIso || DEFAULT_SUBMISSION_DEADLINE_ISO).trim().slice(0, 40) ||
      DEFAULT_SUBMISSION_DEADLINE_ISO,
    submissionDeadlineLabel:
      (config.submissionDeadlineLabel || DEFAULT_SUBMISSION_DEADLINE_LABEL).trim().slice(0, 140) ||
      DEFAULT_SUBMISSION_DEADLINE_LABEL,
    websiteDesigner: (config.websiteDesigner || '').trim().slice(0, 120),
    appDownloadEnabled:
      typeof config.appDownloadEnabled === 'boolean'
        ? config.appDownloadEnabled
        : (DEFAULT_PORTAL_CONFIG.appDownloadEnabled ?? true),
    appDownloadUrl: (() => {
      const raw = (config.appDownloadUrl ?? DEFAULT_PORTAL_CONFIG.appDownloadUrl ?? '').trim().slice(0, 500);
      if (!raw) return '';
      return /^https?:\/\/\S+$/i.test(raw) ? raw : OFFICIAL_ANDROID_APP_URL;
    })(),
    appDownloadTitle:
      (config.appDownloadTitle || DEFAULT_PORTAL_CONFIG.appDownloadTitle || '').trim().slice(0, 140) ||
      'Download Official North 24 Parganas DPSC Android App',
    appDownloadVersion: (config.appDownloadVersion || DEFAULT_PORTAL_CONFIG.appDownloadVersion || 'v1.0')
      .trim()
      .slice(0, 40),
    appDownloadNotes: (config.appDownloadNotes ?? DEFAULT_PORTAL_CONFIG.appDownloadNotes ?? '').trim().slice(0, 400),
    appDownloadUpdatedAt: (config.appDownloadUpdatedAt || '').trim().slice(0, 40),
    groups: (Array.isArray(config.groups) && config.groups.length > 0 ? config.groups : DEFAULT_GROUPS).slice(0, 6),
    events: (Array.isArray(config.events) && config.events.length > 0 ? config.events : DEFAULT_EVENTS).slice(0, 60),
    panchayats: mergeOfficialPanchayats(config.panchayats),
    committeeMembers: (Array.isArray(config.committeeMembers) ? config.committeeMembers : []).slice(0, 40),
    updatedBy: updatedByUid.slice(0, 128),
    updatedAt: updatedAtValue,
  };
}

export function isoToIstDatetimeLocal(iso?: string): string {
  const raw = (iso || DEFAULT_SUBMISSION_DEADLINE_ISO).trim();
  const direct = raw.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  if (direct && raw.endsWith('+05:30')) {
    return direct[1];
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return '2026-12-01T23:59';
  }
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function istDatetimeLocalToIso(localVal: string): string {
  const clean = localVal.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) {
    return `${clean}:00+05:30`;
  }
  return DEFAULT_SUBMISSION_DEADLINE_ISO;
}

export function formatDeadlineLabelFromIstLocal(localVal: string): string {
  const m = localVal.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return DEFAULT_SUBMISSION_DEADLINE_LABEL;
  const [, yyyy, mm, dd, hhStr, minStr] = m;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthName = months[Number(mm) - 1] || mm;
  const hh24 = Number(hhStr);
  const period = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const hhLabel = String(hh12).padStart(2, '0');
  return `${dd} ${monthName} ${yyyy} at ${hhLabel}:${minStr} ${period}`;
}

export function normalizePenId(raw: string): string {
  return (raw || '').trim().replace(/\s+/g, '');
}

export function isValidPenIdValue(raw: string): boolean {
  return /^\d{14}$/.test(normalizePenId(raw));
}

export function formatDob(isoDate: string): string {
  if (!isoDate) return 'Onwards';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[Number(m) - 1] ?? m} ${y}`;
}

export function formatDobSlash(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function autoDetectGroup(dob: string, groups: AgeGroupConfig[]): GroupCode | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  for (const g of groups) {
    const minOk = !g.dobMin || dob >= g.dobMin;
    const maxOk = !g.dobMax || dob <= g.dobMax;
    if (minOk && maxOk) return g.code;
  }
  return null;
}

export type SportsEventDiscipline = 'athletics' | 'yoga' | 'gymnastic';

export function classifySportsEvent(ev: Pick<SportsEventConfig, 'id' | 'name' | 'category'>): SportsEventDiscipline {
  const idLower = (ev.id || '').toLowerCase();
  const nameLower = (ev.name || '').toLowerCase();
  if (idLower.includes('yoga') || nameLower.includes('yoga')) {
    return 'yoga';
  }
  if (idLower.includes('gymnastic') || nameLower.includes('gymnastic')) {
    return 'gymnastic';
  }
  return 'athletics';
}

export function isGymnasticsOnlySelection(
  eventIds: string[],
  allEvents: SportsEventConfig[]
): boolean {
  if (!Array.isArray(eventIds) || eventIds.length !== 1) return false;
  const ev = allEvents.find((e) => e.id === eventIds[0]);
  if (ev) return classifySportsEvent(ev) === 'gymnastic';
  return eventIds[0].toLowerCase().includes('gymnastic');
}

export function isGymnasticsYoungerAgeUpEligible(
  student: Pick<DraftStudent, 'dob' | 'groupCode' | 'eventIds'>,
  config: Pick<PortalConfig, 'groups' | 'events'>
): boolean {
  if (!student.dob || !/^\d{4}-\d{2}-\d{2}$/.test(student.dob)) return false;
  const grp = config.groups.find((g) => g.code === student.groupCode);
  if (!grp || grp.code === 'A' || !grp.dobMax) return false;
  if (student.dob <= grp.dobMax) return false;
  return isGymnasticsOnlySelection(student.eventIds, config.events);
}

export function isGymnasticsOlderInSmallerGroup(
  student: Pick<DraftStudent, 'dob' | 'groupCode' | 'eventIds'>,
  config: Pick<PortalConfig, 'groups' | 'events'>
): boolean {
  if (!student.dob || !/^\d{4}-\d{2}-\d{2}$/.test(student.dob)) return false;
  const grp = config.groups.find((g) => g.code === student.groupCode);
  if (!grp || !grp.dobMin) return false;
  if (student.dob >= grp.dobMin) return false;
  return student.eventIds.some((eid) => {
    const ev = config.events.find((e) => e.id === eid);
    return ev ? classifySportsEvent(ev) === 'gymnastic' : eid.toLowerCase().includes('gymnastic');
  });
}

export function getGroupEventRuleSummary(groupCode: GroupCode): string {
  if (groupCode === 'A') {
    return 'Group A (Boys & Girls): 75m Race, Long Jump, Shuttle Race (Crouch / Normal Start) — Maximum 2 events OR Yoga only. (Gymnastics is in Group B & C; younger athletes may compete above their age group for Gymnastics only.)';
  }
  return `Group ${groupCode} (Boys & Girls): 100m Race, 200m Race, High Jump, Long Jump — Maximum 2 events OR Yoga only OR Gymnastics only. (Gymnastics rule: only a younger participant may compete above their age group; an older participant cannot enter a smaller age group.)`;
}

export function getEventSelectionLockReason(
  targetEvent: SportsEventConfig,
  selectedEventIds: string[],
  groupCode: GroupCode,
  allEvents: SportsEventConfig[]
): string | null {
  if (selectedEventIds.includes(targetEvent.id)) {
    return null;
  }

  const targetKind = classifySportsEvent(targetEvent);
  if (groupCode === 'A' && targetKind === 'gymnastic') {
    return 'Gymnastics is not permitted in Group A';
  }

  const selectedEvents = selectedEventIds
    .map((id) => allEvents.find((e) => e.id === id))
    .filter((e): e is SportsEventConfig => Boolean(e));

  const hasYoga = selectedEvents.some((e) => classifySportsEvent(e) === 'yoga');
  const hasGymnastic = selectedEvents.some((e) => classifySportsEvent(e) === 'gymnastic');
  const athleticsCount = selectedEvents.filter((e) => classifySportsEvent(e) === 'athletics').length;

  if (hasYoga) {
    return 'Cannot combine with Yoga (uncheck Yoga first)';
  }
  if (hasGymnastic) {
    return 'Cannot combine with Gymnastics (uncheck Gymnastics first)';
  }
  if (targetKind === 'yoga' && athleticsCount > 0) {
    return 'Yoga cannot be combined with Track/Field events';
  }
  if (targetKind === 'gymnastic' && athleticsCount > 0) {
    return 'Gymnastics cannot be combined with Track/Field events';
  }
  if (targetKind === 'athletics' && athleticsCount >= 2) {
    return 'Maximum 2 Track/Field events already selected';
  }
  return null;
}

export function validateStudentEntry(
  student: Pick<
    DraftStudent,
    'fullName' | 'schoolName' | 'penId' | 'dob' | 'groupCode' | 'gender' | 'eventIds' | 'previousStateParticipations'
  >,
  config: PortalConfig
): {
  errors: string[];
  warnings: string[];
  eventViolations: string[];
  dobViolations: string[];
  blocked: boolean;
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const eventViolations: string[] = [];
  const dobViolations: string[] = [];

  const fullName = student.fullName.trim();
  const schoolName = (student.schoolName || '').trim();
  const penId = normalizePenId(student.penId);

  if (fullName.length < 2 || fullName.length > 120) {
    errors.push('Student full name must be between 2 and 120 characters.');
  }
  if (schoolName.length < 2 || schoolName.length > 160) {
    errors.push('Enter the participant’s School Name (2–160 characters).');
  }
  if (!isValidPenIdValue(penId)) {
    errors.push('14-digit Banglar Shiksha Student Code (BSP ID) is compulsory (numbers 0–9 only, exact 14 digits).');
  }

  const hasValidDob = /^\d{4}-\d{2}-\d{2}$/.test(student.dob);
  if (!hasValidDob) {
    const msg = 'Enter a valid Date of Birth.';
    dobViolations.push(msg);
    errors.push(msg);
  }

  const uniqueEvents = Array.from(new Set(student.eventIds));
  const grp = config.groups.find((g) => g.code === student.groupCode);
  const isGymOnlyForHigherGroup = Boolean(
    grp && grp.code !== 'A' && isGymnasticsOnlySelection(uniqueEvents, config.events)
  );
  const hasAnyGymnasticsSelected = uniqueEvents.some((eid) => {
    const ev = config.events.find((e) => e.id === eid);
    return ev ? classifySportsEvent(ev) === 'gymnastic' : eid.toLowerCase().includes('gymnastic');
  });

  if (!grp) {
    const msg = 'Select a valid age group (A, B, or C).';
    dobViolations.push(msg);
    errors.push(msg);
  } else if (hasValidDob) {
    const detectedGroup = autoDetectGroup(student.dob, config.groups);
    const rangeLabel = grp.dobMax
      ? `${formatDobSlash(grp.dobMin)} to ${formatDobSlash(grp.dobMax)}`
      : `${formatDobSlash(grp.dobMin)} to Onwards`;

    // Older in age (earlier DOB) competing in a smaller age group — strictly NOT allowed, even for Gymnastics
    if (grp.dobMin && student.dob < grp.dobMin) {
      const msg = hasAnyGymnasticsSelected
        ? detectedGroup
          ? `Date of Birth (${formatDobSlash(student.dob)}) is older than ${grp.name} (${rangeLabel}) — belongs to Group ${detectedGroup}. For Gymnastics, only a younger participant can compete above their age group; an older participant cannot participate in a smaller age group.`
          : `Date of Birth (${formatDobSlash(student.dob)}) is older than the ${grp.name} cutoff (${formatDobSlash(grp.dobMin)}). For Gymnastics, an older participant cannot participate in a smaller age group.`
        : detectedGroup
          ? `Date of Birth (${formatDobSlash(student.dob)}) violates ${grp.name} rule (${rangeLabel}) — this DOB belongs to Group ${detectedGroup}.`
          : `Date of Birth (${formatDobSlash(student.dob)}) is earlier than the ${grp.name} cutoff (${formatDobSlash(grp.dobMin)}) and is over-age.`;
      dobViolations.push(msg);
      errors.push(msg);
    }

    // Younger / smaller in age (later DOB) competing above their age group — ALLOWED ONLY for Gymnastics in Group B or C
    if (grp.dobMax && student.dob > grp.dobMax && !isGymOnlyForHigherGroup) {
      const gymHint =
        grp.code !== 'A' && uniqueEvents.length === 0
          ? ' (For Gymnastics only, a younger participant may compete above their age group — select Gymnastic below to apply.)'
          : '';
      const msg = detectedGroup
        ? `Date of Birth (${formatDobSlash(student.dob)}) violates ${grp.name} rule (${rangeLabel}) — this DOB belongs to Group ${detectedGroup}.${gymHint}`
        : `Date of Birth (${formatDobSlash(student.dob)}) is later than the ${grp.name} upper limit (${formatDobSlash(grp.dobMax)}).${gymHint}`;
      dobViolations.push(msg);
      errors.push(msg);
    }
  }

  if (uniqueEvents.length !== student.eventIds.length) {
    const msg = 'The same event is selected twice.';
    eventViolations.push(msg);
    errors.push(msg);
  }
  if (uniqueEvents.length === 0) {
    const msg = 'Select at least one sports event.';
    eventViolations.push(msg);
    errors.push(msg);
  }
  if (uniqueEvents.length > 6) {
    const msg = 'Cannot select more than 6 events in total.';
    eventViolations.push(msg);
    errors.push(msg);
  }

  const matchedEvents: SportsEventConfig[] = [];
  for (const eid of uniqueEvents) {
    const ev = config.events.find((e) => e.id === eid);
    if (!ev) {
      const msg = `Unknown event selected (${eid}).`;
      eventViolations.push(msg);
      errors.push(msg);
    } else {
      if (grp && ev.groupCode !== grp.code) {
        const msg = `${ev.name} does not belong to ${grp.name}.`;
        eventViolations.push(msg);
        errors.push(msg);
      } else if (!ev.active) {
        const msg = `${ev.name} is currently closed by organisers.`;
        eventViolations.push(msg);
        errors.push(msg);
      } else if (ev.gender !== 'Both' && ev.gender !== student.gender) {
        const msg = `${ev.name} is only open for ${ev.gender}.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      matchedEvents.push(ev);
    }
  }

  // Strict Group A / B / C Event Combination Rules (Both Boys & Girls)
  if (grp && matchedEvents.length > 0) {
    const yogaEvents = matchedEvents.filter((e) => classifySportsEvent(e) === 'yoga');
    const gymEvents = matchedEvents.filter((e) => classifySportsEvent(e) === 'gymnastic');
    const athleticsEvents = matchedEvents.filter((e) => classifySportsEvent(e) === 'athletics');

    if (grp.code === 'A') {
      if (gymEvents.length > 0) {
        const msg = 'Group A rule violation: Gymnastics is not permitted in Group A.';
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (yogaEvents.length > 0 && athleticsEvents.length > 0) {
        const msg =
          'Group A rule violation: Yoga cannot be combined with 75m Race, Long Jump, or Shuttle Race (select Maximum 2 Track/Field events OR Yoga only).';
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (athleticsEvents.length > 2) {
        const msg = `Group A rule violation: Selected ${athleticsEvents.length} Track/Field events (${athleticsEvents.map((e) => e.name).join(', ')}); maximum 2 events allowed from 75m Race, Long Jump, and Shuttle Race.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (yogaEvents.length > 1) {
        const msg = 'Group A rule violation: Only 1 Yoga event may be selected.';
        eventViolations.push(msg);
        errors.push(msg);
      }
    } else {
      // Group B and Group C
      if (yogaEvents.length > 0 && gymEvents.length > 0) {
        const msg = `Group ${grp.code} rule violation: Yoga and Gymnastics cannot be combined (select Maximum 2 Track/Field events OR Yoga only OR Gymnastics only).`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (yogaEvents.length > 0 && athleticsEvents.length > 0) {
        const msg = `Group ${grp.code} rule violation: Yoga cannot be combined with Track/Field events (${athleticsEvents.map((e) => e.name).join(', ')}) — select Maximum 2 Track/Field events OR Yoga only OR Gymnastics only.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (gymEvents.length > 0 && athleticsEvents.length > 0) {
        const msg = `Group ${grp.code} rule violation: Gymnastics cannot be combined with Track/Field events (${athleticsEvents.map((e) => e.name).join(', ')}) — select Maximum 2 Track/Field events OR Yoga only OR Gymnastics only.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (athleticsEvents.length > 2) {
        const msg = `Group ${grp.code} rule violation: Selected ${athleticsEvents.length} Track/Field events (${athleticsEvents.map((e) => e.name).join(', ')}); maximum 2 events allowed from 100m Race, 200m Race, High Jump, and Long Jump.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (yogaEvents.length > 1) {
        const msg = `Group ${grp.code} rule violation: Only 1 Yoga event may be selected.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
      if (gymEvents.length > 1) {
        const msg = `Group ${grp.code} rule violation: Only 1 Gymnastics event may be selected.`;
        eventViolations.push(msg);
        errors.push(msg);
      }
    }
  }

  const prev = Number.isFinite(student.previousStateParticipations) ? student.previousStateParticipations : 0;
  if (prev < 0 || prev > 5) {
    errors.push('Previous State Sports participations must be between 0 and 5.');
  } else if (prev >= config.maxStateParticipations) {
    warnings.push(
      `Already participated ${prev} time(s) in State Primary Sports (maximum allowed is ${config.maxStateParticipations}).`
    );
  }

  return {
    errors,
    warnings,
    eventViolations,
    dobViolations,
    blocked: errors.length > 0 || (config.strictValidation && warnings.length > 0),
  };
}

export function detectDuplicatePenIds(
  students: Array<{ penId: string; eventIds?: string[] }>
): string[] {
  const byPen = new Map<string, { recordCount: number; seenEvents: Set<string>; hasDupEvent: boolean }>();
  for (const s of students) {
    const key = normalizePenId(s.penId);
    if (!/^\d{14}$/.test(key)) continue;
    const entry = byPen.get(key) ?? { recordCount: 0, seenEvents: new Set<string>(), hasDupEvent: false };
    entry.recordCount += 1;
    const evs = Array.isArray(s.eventIds) ? s.eventIds : [];
    for (const eid of evs) {
      if (entry.seenEvents.has(eid)) {
        entry.hasDupEvent = true;
      }
      entry.seenEvents.add(eid);
    }
    byPen.set(key, entry);
  }
  return [...byPen.entries()]
    .filter(
      ([, info]) =>
        info.hasDupEvent ||
        info.seenEvents.size > 2 ||
        (info.seenEvents.size === 0 && info.recordCount > 2)
    )
    .map(([pen]) => pen);
}

export function makeStudentEventDocId(bspId: string, eventId: string): string {
  return sanitizeDocId(`${normalizePenId(bspId)}_${eventId}`);
}

export function generateRefCode(circleCode?: string): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const suffix = chars[Math.floor(Math.random() * chars.length)] + chars[Math.floor(Math.random() * chars.length)];
  const circleTag = (circleCode || 'DIST').replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'DIST';
  return `N24P-${circleTag}-2026-${num}${suffix}`;
}

export function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 120);
}

export function statusLabel(status: RegistrationStatus): string {
  switch (status) {
    case 'approved':
      return 'Approved & Verified';
    case 'under_review':
      return 'Under Organiser Review';
    case 'action_required':
      return 'Action Required — Check Remarks';
    default:
      return 'Submitted — Pending Verification';
  }
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  try {
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    }
    if (typeof ts === 'string') {
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
      }
    }
  } catch {
    return '—';
  }
  return '—';
}

export function createStatusMovement(
  stage: StatusMovementStage,
  title: string,
  actor: string,
  note?: string,
  at?: string
): StatusMovementEntry {
  const entry: StatusMovementEntry = {
    stage,
    title: title.trim().slice(0, 160),
    actor: actor.trim().slice(0, 80) || 'N24P DPSC Sports Portal',
    at: (at || new Date().toISOString()).slice(0, 40),
  };
  const cleanNote = note?.trim();
  if (cleanNote) {
    entry.note = cleanNote.slice(0, 400);
  }
  return entry;
}

export function appendStatusHistory(
  existing: StatusMovementEntry[] | undefined,
  nextEntry: StatusMovementEntry,
  legacySeed?: { panchayatName: string; studentCount: number; createdAt?: unknown }
): StatusMovementEntry[] {
  const base = Array.isArray(existing)
    ? existing.filter((e) => e && typeof e.title === 'string' && typeof e.at === 'string')
    : [];
  if (base.length === 0 && legacySeed && nextEntry.stage !== 'submitted') {
    let createdIso = nextEntry.at;
    if (
      legacySeed.createdAt &&
      typeof legacySeed.createdAt === 'object' &&
      'toDate' in legacySeed.createdAt &&
      typeof (legacySeed.createdAt as { toDate: () => Date }).toDate === 'function'
    ) {
      createdIso = (legacySeed.createdAt as { toDate: () => Date }).toDate().toISOString();
    } else if (typeof legacySeed.createdAt === 'string' && !Number.isNaN(new Date(legacySeed.createdAt).getTime())) {
      createdIso = new Date(legacySeed.createdAt).toISOString();
    }
    base.push(
      createStatusMovement(
        'submitted',
        'Sub-Division Participant List Submitted',
        `${legacySeed.panchayatName} Sub-Division Co-Ordinator`,
        `${legacySeed.studentCount} participants submitted for District Sports Committee approval.`,
        createdIso
      )
    );
  }
  return [...base, nextEntry].slice(-30);
}

export function statusMovementTitle(status: RegistrationStatus): string {
  switch (status) {
    case 'approved':
      return 'Approved by District Sports Committee (DPSC)';
    case 'under_review':
      return 'Application Moved to Under Review';
    case 'action_required':
      return 'Action Required — Returned with Remarks';
    default:
      return 'Sub-Division Participant List Submitted';
  }
}

export function resolveTrackingTimeline(record: TrackingProjection): StatusMovementEntry[] {
  if (Array.isArray(record.statusHistory) && record.statusHistory.length > 0) {
    return [...record.statusHistory].sort((a, b) => a.at.localeCompare(b.at));
  }

  let fallbackIso = new Date().toISOString();
  if (
    record.updatedAt &&
    typeof record.updatedAt === 'object' &&
    'toDate' in record.updatedAt &&
    typeof (record.updatedAt as { toDate: () => Date }).toDate === 'function'
  ) {
    fallbackIso = (record.updatedAt as { toDate: () => Date }).toDate().toISOString();
  } else if (typeof record.updatedAt === 'string' && !Number.isNaN(new Date(record.updatedAt).getTime())) {
    fallbackIso = new Date(record.updatedAt).toISOString();
  }

  const timeline: StatusMovementEntry[] = [
    createStatusMovement(
      'submitted',
      'Sub-Division Participant List Submitted',
      `${record.panchayatName} Sub-Division Co-Ordinator`,
      `${record.studentCount} participants submitted for District Sports Committee verification.`,
      fallbackIso
    ),
  ];

  if (record.status !== 'submitted') {
    timeline.push(
      createStatusMovement(
        record.status,
        statusMovementTitle(record.status),
        'District Admin',
        record.adminRemarks || undefined,
        fallbackIso
      )
    );
  }

  if (record.chestNumbersAssigned) {
    timeline.push(
      createStatusMovement(
        'chest_assigned',
        'Official Chest Numbers Allotted',
        'District Admin',
        `Chest numbers generated and synced for ${record.studentCount} participants.`,
        fallbackIso
      )
    );
  }

  return timeline;
}

export const DIGNITARY_DESIGNATION_PRESETS: ReadonlyArray<{
  designation: string;
  defaultSubtitle: string;
  defaultOrder: number;
}> = [
  {
    designation: "Hon'ble Chief Minister, West Bengal",
    defaultSubtitle: 'Government of West Bengal',
    defaultOrder: 1,
  },
  {
    designation: "Hon'ble Minister-in-Charge, School Education Dept.",
    defaultSubtitle: 'Government of West Bengal',
    defaultOrder: 2,
  },
  {
    designation: "Hon'ble Minister of State, School Education Dept.",
    defaultSubtitle: 'Government of West Bengal',
    defaultOrder: 3,
  },
  {
    designation: 'Chairman, West Bengal Board of Primary Education',
    defaultSubtitle: 'WBBPE · Government of West Bengal',
    defaultOrder: 4,
  },
  {
    designation: 'Chairman, District Primary School Council',
    defaultSubtitle: 'North 24 Parganas DPSC',
    defaultOrder: 5,
  },
  {
    designation: 'Secretary, District Primary School Council',
    defaultSubtitle: 'North 24 Parganas DPSC',
    defaultOrder: 6,
  },
  {
    designation: 'District Inspector of Schools (D.I. - PE)',
    defaultSubtitle: 'North 24 Parganas',
    defaultOrder: 7,
  },
  {
    designation: 'District Magistrate, North 24 Parganas',
    defaultSubtitle: 'District Administration, North 24 Parganas',
    defaultOrder: 8,
  },
  {
    designation: 'Sabhadhipati, North 24 Parganas Zilla Parishad',
    defaultSubtitle: 'North 24 Parganas Zilla Parishad',
    defaultOrder: 9,
  },
  {
    designation: 'District Sports Convenor',
    defaultSubtitle: 'North 24 Parganas 42nd Annual Sports 2026',
    defaultOrder: 10,
  },
];

