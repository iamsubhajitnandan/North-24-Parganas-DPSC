import { OFFICIAL_COUNSELING_SCHOOLS } from './officialCounselingSchools';

export const COUNSELING_STORAGE_KEY = 'dpsc_counseling_state_v3';
export const COUNSELING_CHANNEL_NAME = 'dpsc_counseling_sync';

export type CandidateStatus = 'waiting' | 'calling' | 'allotted' | 'absent' | 'hold';
export type VerificationStatus = 'pending' | 'in_progress' | 'verified';
export type GuardianRelation = 'S/o' | 'D/o' | 'W/o';

export interface QualificationEntry {
  marksObtained: string;
  fullMarks: string;
  percent: string;
}

export interface VerificationQualifications {
  madhyamik: QualificationEntry;
  hs: QualificationEntry;
  graduation: QualificationEntry;
  training: QualificationEntry;
}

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
  // Verification & Option Sheet particulars (Sl. No. 1–9)
  relationType: GuardianRelation;
  guardianName: string;
  address: string;
  contactNo: string;
  email: string;
  dob: string;
  qualifications: VerificationQualifications;
  // Stage 1: Verification Desk workflow
  verificationStatus: VerificationStatus;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedByDesignation?: string;
  verifiedAt?: string;
  verificationRemarks?: string;
  forwardedToCounseling: boolean;
  forwardedAt?: string;
  // Stage 2: Counseling Desk & Appointment Order workflow
  status: CandidateStatus;
  allottedSchoolUdise?: string;
  allottedSchoolName?: string;
  allottedSchoolCircle?: string;
  allottedSchoolBlock?: string;
  allottedAt?: string;
  counselingRefNo?: string;
  counselingOfficerName?: string;
  appointmentMemoNo?: string;
  appointmentDate?: string;
  appointmentIssuedAt?: string;
  joiningDeadline?: string;
  updatedAt?: string;
}

export interface CounselingPublicBoardCandidate {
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
  verificationStatus: VerificationStatus;
  forwardedToCounseling: boolean;
  verifiedByName?: string;
  verifiedAt?: string;
  status: CandidateStatus;
  allottedSchoolUdise?: string;
  allottedSchoolName?: string;
  allottedSchoolCircle?: string;
  allottedSchoolBlock?: string;
  allottedAt?: string;
  appointmentIssuedAt?: string;
  updatedAt: string;
}

export interface CounselingSchool {
  udise: string;
  name: string;
  block: string;
  circle: string;
  subDivision: string;
  medium: string;
  cwsnEnrolled: number;
  originalSrl?: number;
  district?: string;
  vacancy?: number;
  schoolType?: string;
  status: 'available' | 'blocked';
  allottedToSl?: number;
  allottedToName?: string;
  allottedAt?: string;
}

export interface CounselingActivityLog {
  id: string;
  timestamp: string;
  action: 'call' | 'allot' | 'absent' | 'hold' | 'undo' | 'reset' | 'import' | 'verify' | 'forward';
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
  officeAddress: 'N/7 K.K. MITRA ROAD, BARASAT, KOLKATA-700124',
  title: 'Live Appointment Counseling — Special Education Teacher',
  memoNo: 'Memo No. 8001/Apptt.',
  wbbpeMemoLine: 'Vide Memo No. 5077(22)/WBBPE/2026/60R-09/25, dated- 18.12.2026 of West Bengal Board of Primary Education',
  wbbpeMemoShort: '5077(22)/WBBPE/2026/60R-09/25 date 18.12.2026',
  counselingDateDot: '28.12.2026',
  counselingDateDash: '28-12-2026',
  dateTime: '28.12.2026, 9:30 AM',
  venue: 'DPSC Office, Barasat',
  portalDomain: 'n24pgsdpsc.in',
} as const;

export function emptyQualifications(): VerificationQualifications {
  return {
    madhyamik: { marksObtained: '', fullMarks: '', percent: '' },
    hs: { marksObtained: '', fullMarks: '', percent: '' },
    graduation: { marksObtained: '', fullMarks: '', percent: '' },
    training: { marksObtained: '', fullMarks: '', percent: '' },
  };
}

export function calcPercent(marksObtained: string, fullMarks: string): string {
  const m = Number.parseFloat(marksObtained.trim());
  const f = Number.parseFloat(fullMarks.trim());
  if (!Number.isFinite(m) || !Number.isFinite(f) || f <= 0 || m < 0) return '';
  return ((m / f) * 100).toFixed(2);
}

export function candidateDocId(sl: number): string {
  return `cand-${String(sl).padStart(2, '0')}`;
}

export function buildPublicBoardDoc(c: CounselingCandidate): CounselingPublicBoardCandidate {
  return {
    sl: c.sl,
    reg: c.reg,
    roll: c.roll,
    name: c.name,
    gender: c.gender,
    caste: c.caste,
    pwbd: c.pwbd,
    ews: c.ews,
    score: c.score,
    rank: c.rank,
    verificationStatus: c.verificationStatus || 'pending',
    forwardedToCounseling: Boolean(c.forwardedToCounseling),
    ...(c.verifiedByName ? { verifiedByName: c.verifiedByName } : {}),
    ...(c.verifiedAt ? { verifiedAt: c.verifiedAt } : {}),
    status: c.status,
    ...(c.allottedSchoolUdise ? { allottedSchoolUdise: c.allottedSchoolUdise } : {}),
    ...(c.allottedSchoolName ? { allottedSchoolName: c.allottedSchoolName } : {}),
    ...(c.allottedSchoolCircle ? { allottedSchoolCircle: c.allottedSchoolCircle } : {}),
    ...(c.allottedSchoolBlock ? { allottedSchoolBlock: c.allottedSchoolBlock } : {}),
    ...(c.allottedAt ? { allottedAt: c.allottedAt } : {}),
    ...(c.appointmentIssuedAt ? { appointmentIssuedAt: c.appointmentIssuedAt } : {}),
    updatedAt: c.updatedAt || new Date().toISOString(),
  };
}

export function normalizeCandidateRecord(
  raw: Partial<CounselingCandidate> & { sl: number },
  options?: { includePiiDefaults?: boolean }
): CounselingCandidate {
  const baseQual = emptyQualifications();
  const inQual = raw.qualifications;
  const csvDefault = options?.includePiiDefaults ? RAW_CANDIDATE_BY_SL.get(raw.sl) : undefined;
  return {
    sl: raw.sl,
    reg: raw.reg || csvDefault?.reg || '',
    roll: raw.roll || csvDefault?.roll || '',
    name: raw.name || csvDefault?.name || '',
    gender: raw.gender === 'MALE' ? 'MALE' : raw.gender === 'FEMALE' ? 'FEMALE' : csvDefault?.gender || 'FEMALE',
    caste: raw.caste || csvDefault?.caste || 'GENERAL',
    pwbd: raw.pwbd === 'YES' ? 'YES' : raw.pwbd === 'NO' ? 'NO' : csvDefault?.pwbd || 'NO',
    ews: raw.ews === 'YES' ? 'YES' : raw.ews === 'NO' ? 'NO' : csvDefault?.ews || 'NO',
    score: typeof raw.score === 'number' ? raw.score : csvDefault?.score || 0,
    rank: typeof raw.rank === 'number' ? raw.rank : csvDefault?.rank || 0,
    relationType:
      raw.relationType === 'D/o' || raw.relationType === 'W/o' || raw.relationType === 'S/o'
        ? raw.relationType
        : (raw.gender || csvDefault?.gender) === 'FEMALE'
          ? 'D/o'
          : 'S/o',
    guardianName: raw.guardianName || csvDefault?.guardianName || '',
    address: raw.address || csvDefault?.address || '',
    contactNo: raw.contactNo || csvDefault?.contactNo || '',
    email: raw.email || csvDefault?.email || '',
    dob: raw.dob || '',
    qualifications: {
      madhyamik: { ...baseQual.madhyamik, ...(inQual?.madhyamik || {}) },
      hs: { ...baseQual.hs, ...(inQual?.hs || {}) },
      graduation: { ...baseQual.graduation, ...(inQual?.graduation || {}) },
      training: { ...baseQual.training, ...(inQual?.training || {}) },
    },
    verificationStatus: raw.verificationStatus === 'verified' || raw.verificationStatus === 'in_progress' ? raw.verificationStatus : 'pending',
    verifiedByUid: raw.verifiedByUid,
    verifiedByName: raw.verifiedByName,
    verifiedByDesignation: raw.verifiedByDesignation,
    verifiedAt: raw.verifiedAt,
    verificationRemarks: raw.verificationRemarks || '',
    forwardedToCounseling: Boolean(raw.forwardedToCounseling),
    forwardedAt: raw.forwardedAt,
    status: raw.status || 'waiting',
    allottedSchoolUdise: raw.allottedSchoolUdise,
    allottedSchoolName: raw.allottedSchoolName,
    allottedSchoolCircle: raw.allottedSchoolCircle,
    allottedSchoolBlock: raw.allottedSchoolBlock,
    allottedAt: raw.allottedAt,
    counselingRefNo: raw.counselingRefNo,
    counselingOfficerName: raw.counselingOfficerName,
    appointmentMemoNo: raw.appointmentMemoNo,
    appointmentDate: raw.appointmentDate,
    appointmentIssuedAt: raw.appointmentIssuedAt,
    joiningDeadline: raw.joiningDeadline,
    updatedAt: raw.updatedAt,
  };
}

/** Exact 29 Preloaded Candidates (Memo No. 8001/Apptt.) enriched with NORTH_24_PARGANAS_e1413558.csv */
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
  guardianName: string;
  contactNo: string;
  email: string;
  address: string;
}> = [
  { sl: 1, reg: 'SPTR250000435', roll: '095052665', name: 'RACHAYITA BISWAS', gender: 'FEMALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 71.67, rank: 20, guardianName: 'PRITISH BISWAS', contactNo: '8768494864', email: 'rachayitabiswasbhakta86@gmail.com', address: 'THAKURPALLY, BONGAON, P.O. - BONGAON, P.S. - BONGAON, NORTH 24 PARGANAS, WEST BENGAL - 743235' },
  { sl: 2, reg: 'SPTR250001277', roll: '250610001666', name: 'SHRABANI PRADHAN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 71.633, rank: 21, guardianName: 'KAMALESH PRADHAN', contactNo: '9903747774', email: 'shrabanipradhan1995@gmail.com', address: '1, BIHARI LAL GHOSH ROAD, P.O. - ARIADAHA, P.S. - BELGHORIA, NORTH 24 PARGANAS, WEST BENGAL - 700057' },
  { sl: 3, reg: 'SPTR250000168', roll: '220409289471', name: 'SOMNATH SHAW', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 69.733, rank: 41, guardianName: 'MADHUSUDAN SHAW', contactNo: '9231690300', email: 'shawsomnath87@gmail.com', address: '32, K.K. RAM DAS ROAD, P.O. - NIMTA, P.S. - NIMTA, NORTH 24 PARGANAS, WEST BENGAL - 700049' },
  { sl: 4, reg: 'SPTR250000343', roll: '220409319155', name: 'CHANDAN MANDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 69.67, rank: 43, guardianName: 'MUKTENDU MANDAL', contactNo: '6291322178', email: 'chandanmandal8478@gmail.com', address: 'N0033, MALEKANGHUMTI, HINGALGANJ, P.O. - MALEKANGHUMTI, P.S. - HINGALGANJ, NORTH 24 PARGANAS, WEST BENGAL - 743439' },
  { sl: 5, reg: 'SPTR250001275', roll: '220409315646', name: 'DEBANWITA BHATTACHERYA', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 69.663, rank: 44, guardianName: 'SANAT BHATTACHERYA', contactNo: '7059235191', email: 'debanwitasen@gmail.com', address: 'UTTARAYAN, NAIHATI, P.O. - NAIHATI, P.S. - NAIHATI, NORTH 24 PARGANAS, WEST BENGAL - 743165' },
  { sl: 6, reg: 'SPTR250002308', roll: '220412384253', name: 'NARAYAN ROY', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 66.207, rank: 129, guardianName: 'LATE SUDHIR ROY', contactNo: '9007338460', email: 'narayanroybkp@gmail.com', address: '5 SHAKTINAGAR COLONY, P.O. - UNSANI, P.S. - JAGACHA, HOWRAH, WEST BENGAL - 711302' },
  { sl: 7, reg: 'SPTR250001131', roll: '220409320152', name: 'NISHA BOSE', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 66.197, rank: 133, guardianName: 'SUBRATA BOSE', contactNo: '8420652259', email: 'bosenisha01@gmail.com', address: '182, AGARPARA, ELIAS ROAD, P.O. - KAMARHATI, P.S. - KHARDAH, NORTH 24 PARGANAS, WEST BENGAL - 700058' },
  { sl: 8, reg: 'SPTR250000955', roll: '250610000724', name: 'BIPLAB SARKAR', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 64.733, rank: 178, guardianName: 'NITYANANDA SARKAR', contactNo: '9875564456', email: 'bsnimh16@gmail.com', address: 'DHALTITHA, P.O. - DHALTITHA, P.S. - BASIRHAT, NORTH 24 PARGANAS, WEST BENGAL - 743412' },
  { sl: 9, reg: 'SPTR250000011', roll: '220409289485', name: 'SOUMI DAS', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 64.533, rank: 185, guardianName: 'PRAN KRISHNA DAS', contactNo: '9433976598', email: 'soumidas798@gmail.com', address: 'DC-8/2, BAGUIATI, DESHBANDHUNAGAR, P.O. - DESHBANDHUNAGAR, P.S. - BAGUIATI, NORTH 24 PARGANAS, WEST BENGAL - 700059' },
  { sl: 10, reg: 'SPTR250001755', roll: '250610002510', name: 'DEBANJAN BHATTACHARJEE', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'YES', score: 64.337, rank: 193, guardianName: 'LATE RANJIT BHATTACHARJEE', contactNo: '8981823309', email: 'debanjan280@gmail.com', address: '28/D, NEOGI PARA ROAD KOLKATA, P.O. - ALAMBAZAR, P.S. - BARANAGAR, NORTH 24 PARGANAS, WEST BENGAL - 700035' },
  { sl: 11, reg: 'SPTR250000657', roll: '220409301606', name: 'SUJATA MANDAL', gender: 'FEMALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 62.933, rank: 254, guardianName: 'ASIT KUMAR MANDAL', contactNo: '7384585701', email: 'sujataashok1992@gmail.com', address: 'KANAIKATI, HINGALGANJ, P.O. - KANAIKATI, P.S. - HINGALGANJ, NORTH 24 PARGANAS, WEST BENGAL - 743439' },
  { sl: 12, reg: 'SPTR250001659', roll: '220409303278', name: 'MIRAJUL MOLLA', gender: 'MALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 62.407, rank: 275, guardianName: 'HARAN MOLLA', contactNo: '7501227840', email: 'mollamirajul@gmail.com', address: 'KHASBALANDA, HAROA, P.O. - KHASBALANDA, P.S. - HAROA, NORTH 24 PARGANAS, WEST BENGAL - 743425' },
  { sl: 13, reg: 'SPTR250000494', roll: '220410333786', name: 'TANUSREE GHOSH', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 62.133, rank: 283, guardianName: 'KALI KRISHNA GHOSH', contactNo: '8013977040', email: 'ghosh.tanusree702@gmail.com', address: '2E/29 A, DUM DUM ROAD, P.O. - COSSIPORE, P.S. - SINTHEE, KOLKATA, WEST BENGAL - 700002' },
  { sl: 14, reg: 'SPTR250000430', roll: '220409295457', name: 'SEULI GOSWAMI KANJILAL', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 61.87, rank: 294, guardianName: 'TAPAN GOSWAMI', contactNo: '8637845017', email: 'goswami.seuli@gmail.com', address: 'PATULIA, BARRACKPORE II, P.O. - PATULIA, P.S. - RAHARA, NORTH 24 PARGANAS, WEST BENGAL - 700119' },
  { sl: 15, reg: 'SPTR250001801', roll: '220409309463', name: 'MALAY KUMAR MONDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 61.227, rank: 317, guardianName: 'NEMAI CHANDRA MONDAL', contactNo: '9635916479', email: 'mondalmalay2607@gmail.com', address: 'BAILANI, HINGALGANJ, P.O. - DHARAMBERIA, P.S. - HASNABAD, NORTH 24 PARGANAS, WEST BENGAL - 743435' },
  { sl: 16, reg: 'SPTR250001735', roll: '220409303395', name: 'MOUSUMI SARDAR', gender: 'FEMALE', caste: 'ST', pwbd: 'NO', ews: 'NO', score: 60.73, rank: 335, guardianName: 'SANTOSH KUMAR SARDAR', contactNo: '9635303058', email: 'mousumisardar119@gmail.com', address: 'TEURIA, MINAKHAN, P.O. - NIMICHI, P.S. - MINAKHAN, NORTH 24 PARGANAS, WEST BENGAL - 743456' },
  { sl: 17, reg: 'SPTR250002253', roll: '250610000093', name: 'PRASENJIT DAS', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 60.333, rank: 350, guardianName: 'PRADIP DAS', contactNo: '8697570361', email: 'dasprasen14@gmail.com', address: 'MM SARANI, EAST ALIPUR, 3RD LANE, NIMTA, KOLKATA, P.O. - NIMTA, P.S. - NIMTA, NORTH 24 PARGANAS, WEST BENGAL - 700049' },
  { sl: 18, reg: 'SPTR250001122', roll: '220409301988', name: 'ABDUS SHAID', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 60.267, rank: 354, guardianName: 'ABDUS SAMAD', contactNo: '9382663292', email: 'abdusshaid39@gmail.com', address: 'BARA JIRAKPUR, BASIRHAT 1, P.O. - BASIRHAT RS, P.S. - BASIRHAT, NORTH 24 PARGANAS, WEST BENGAL - 743412' },
  { sl: 19, reg: 'SPTR250000599', roll: '220409323452', name: 'PAYEL MONDAL', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 59.933, rank: 368, guardianName: 'SUKDEV MONDAL', contactNo: '7044662312', email: 'payelmondal320@gmail.com', address: 'BARA KANTHALIA, BARRACKPORE - II, P.O. - SEWLI, TELENI PARA, P.S. - MOHANPUR, NORTH 24 PARGANAS, WEST BENGAL - 700121' },
  { sl: 20, reg: 'SPTR250000476', roll: '220409327654', name: 'BILTU GHOSH', gender: 'MALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 58.993, rank: 398, guardianName: 'BRINDABAN GHOSH', contactNo: '8159027437', email: 'biltughosh146@gmail.com', address: 'BAMIHATI, HABRA, P.O. - JASSURE, P.S. - HABRA, NORTH 24 PARGANAS, WEST BENGAL - 743233' },
  { sl: 21, reg: 'SPTR250001201', roll: '220409303463', name: 'NANDITA SARKAR', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 57.733, rank: 446, guardianName: 'ANANDA SARKAR', contactNo: '7063205030', email: 'nanditamallik03081993@gmail.com', address: 'BHUMITALA, SWARUPNAGAR, P.O. - CHARGHAT, P.S. - SWARUPNAGAR, NORTH 24 PARGANAS, WEST BENGAL - 743247' },
  { sl: 22, reg: 'SPTR250002852', roll: '220409320094', name: 'NARATTAM BISWAS', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 56.073, rank: 494, guardianName: 'JIBANANDA BISWAS', contactNo: '8343842929', email: 'narattam1001@gmail.com', address: 'PALLA, BONGAON, P.O. - PALLA, P.S. - GOPALNAGAR, NORTH 24 PARGANAS, WEST BENGAL - 743701' },
  { sl: 23, reg: 'SPTR250001253', roll: '220409310584', name: 'SAHANARA KHATUN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'NO', ews: 'NO', score: 55.873, rank: 497, guardianName: 'SAFIQUL ISLAM', contactNo: '8641089481', email: 'ksahanara630@gmail.com', address: 'PINGALESWAR, BADURIA, P.O. - JADURHATI, P.S. - BADURIA, NORTH 24 PARGANAS, WEST BENGAL - 743293' },
  { sl: 24, reg: 'SPTR250001893', roll: '220409289112', name: 'PRASUN MONDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 55.607, rank: 508, guardianName: 'HARIPADA MONDAL', contactNo: '8013948962', email: 'prasunmondal45@gmail.com', address: 'KALIKAPUR, RAJARHAT, P.O. - KASHINATHPUR, P.S. - RAJARHAT, NORTH 24 PARGANAS, WEST BENGAL - 700135' },
  { sl: 25, reg: 'SPTR250001414', roll: '220409299389', name: 'BISWAJIT MISTRY', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 55.537, rank: 510, guardianName: 'NEMAI MISTRY', contactNo: '8609413946', email: 'biswajit68mistry@gmail.com', address: '14 NO SANDELERBILL, HINGALGANJ, P.O. - SANDELERBILL, P.S. - HINGALGANJ, NORTH 24 PARGANAS, WEST BENGAL - 743435' },
  { sl: 26, reg: 'SPTR250001427', roll: '220409294652', name: 'MRIGANKA MANDAL', gender: 'MALE', caste: 'SC', pwbd: 'NO', ews: 'NO', score: 53.137, rank: 539, guardianName: 'PANKAJ KUMAR MANDAL', contactNo: '7602872939', email: 'mgnkmo@gmail.com', address: 'SAHEB KHALI, P.O. - SAHEB KHALI, P.S. - HINGALGANJ, NORTH 24 PARGANAS, WEST BENGAL - 743439' },
  { sl: 27, reg: 'SPTR250002364', roll: '095023418', name: 'SANCHITA MONDAL', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 52.267, rank: 542, guardianName: 'AMIYA MONDAL', contactNo: '9775518555', email: 'sanchita06121995@gmail.com', address: 'ATURIA, BADURIA, P.O. - ATURIA, P.S. - BADURIA, NORTH 24 PARGANAS, WEST BENGAL - 743427' },
  { sl: 28, reg: 'SPTR250000591', roll: '220409293700', name: 'APARNA PAUL SEN', gender: 'FEMALE', caste: 'GENERAL', pwbd: 'YES', ews: 'NO', score: 52.07, rank: 544, guardianName: 'KABERI DAS', contactNo: '9163917972', email: 'aparnasen357@gmail.com', address: 'SRINAGAR 3 NO SHIBTALA, BARASAT-II, P.O. - MADHYAMGRAM, P.S. - MADHYAMGRAM, NORTH 24 PARGANAS, WEST BENGAL - 700129' },
  { sl: 29, reg: 'SPTR250001711', roll: '220409286971', name: 'SUPRITI NATH', gender: 'FEMALE', caste: 'OBC', pwbd: 'NO', ews: 'NO', score: 47.993, rank: 546, guardianName: 'SUKUMAR NATH', contactNo: '9932682292', email: 'brishti.earth@gmail.com', address: 'DUTTAPARA MANDIRGHAT, P.O. - BONGAON, P.S. - BONGAON, NORTH 24 PARGANAS, WEST BENGAL - 743235' },
];

const RAW_CANDIDATE_BY_SL = new Map(RAW_CANDIDATES.map((c) => [c.sl, c]));

export function sortSchoolsByCircle(schools: CounselingSchool[]): CounselingSchool[] {
  return [...schools].sort((a, b) => {
    const cmpCircle = a.circle.localeCompare(b.circle, 'en', { sensitivity: 'base' });
    if (cmpCircle !== 0) return cmpCircle;
    const cmpName = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    if (cmpName !== 0) return cmpName;
    return a.udise.localeCompare(b.udise);
  });
}

/**
 * Loads the exact 125 Official Primary Schools from Schools_Arranged_By_Circle_Alphabetical-v2_e7aa4b7f.csv,
 * arranged alphabetically by the first letter of Circle Name (A–Z) and then School Name.
 */
export function buildInitialSchools(): CounselingSchool[] {
  return sortSchoolsByCircle(
    OFFICIAL_COUNSELING_SCHOOLS.map((row) => ({
      originalSrl: row.originalSrl,
      district: row.district,
      block: row.block,
      circle: row.circle,
      subDivision: 'North 24 Parganas',
      udise: row.udise,
      name: row.name,
      cwsnEnrolled: row.cwsnEnrolled,
      vacancy: row.vacancy,
      schoolType: row.schoolType,
      medium: row.medium,
      status: 'available',
    }))
  );
}

export function buildInitialCounselingState(): CounselingState {
  const candidates: CounselingCandidate[] = RAW_CANDIDATES.map((c) =>
    normalizeCandidateRecord({
      ...c,
      status: c.sl === 1 ? 'calling' : 'waiting',
      verificationStatus: 'pending',
      forwardedToCounseling: false,
      updatedAt: new Date().toISOString(),
    })
  );
  return {
    version: 3,
    activeCandidateSl: 1,
    candidates,
    schools: buildInitialSchools(),
    lastEvent: {
      id: `init-${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: 'call',
      message: 'Counseling initialized. Verify candidate particulars at Verification Desk before forwarding to Counseling Desk.',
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
    return {
      ...parsed,
      candidates: parsed.candidates.map((c) => normalizeCandidateRecord(c)),
    } as CounselingState;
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
    'Guardian Relation',
    'Guardian Name',
    'Address',
    'Contact No',
    'Email',
    'DOB',
    'Reg No',
    'TET Roll',
    'Caste',
    'Total Score',
    'State Rank',
    'Verification Status',
    'Verified By',
    'Forwarded To Counseling',
    'Counseling Status',
    'Allotted School Name',
    'UDISE Code',
    'Block',
    'Circle',
    'Counseling Ref No',
    'Appointment Memo No',
    'Appointment Date',
  ];

  const rows = [...candidates]
    .sort((a, b) => a.sl - b.sl)
    .map((c) => {
      const sc = c.allottedSchoolUdise ? schoolByUdise.get(c.allottedSchoolUdise) : undefined;
      return [
        c.sl,
        c.name,
        c.relationType,
        c.guardianName,
        c.address,
        c.contactNo,
        c.email,
        c.dob,
        c.reg,
        c.roll,
        c.caste,
        c.score.toFixed(3),
        c.rank,
        (c.verificationStatus || 'pending').toUpperCase(),
        c.verifiedByName || '',
        c.forwardedToCounseling ? 'YES' : 'NO',
        c.status.toUpperCase(),
        sc?.name || c.allottedSchoolName || '',
        sc?.udise || c.allottedSchoolUdise || '',
        sc?.block || c.allottedSchoolBlock || '',
        sc?.circle || c.allottedSchoolCircle || '',
        c.counselingRefNo || '',
        c.appointmentMemoNo || '',
        c.appointmentDate || '',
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

  // Detect the real header row (handles CSVs with a top title banner row like the official sheet)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const low = lines[i].toLowerCase();
    if (low.includes('udise') || (low.includes('school') && low.includes('circle'))) {
      headerRowIdx = i;
      break;
    }
  }

  const headerCells = splitCsvLine(lines[headerRowIdx]).map((h) => h.toLowerCase());
  const findIdx = (patterns: RegExp[], fallback: number) => {
    const found = headerCells.findIndex((h) => patterns.some((p) => p.test(h)));
    return found >= 0 ? found : fallback;
  };

  const srlIdx = findIdx([/srl/, /^sl\b/], -1);
  const districtIdx = findIdx([/district/], -1);
  const udiseIdx = findIdx([/udise/], 0);
  const nameIdx = findIdx([/school\s*name/, /^school$/, /name/], 1);
  const blockIdx = findIdx([/block/], 2);
  const circleIdx = findIdx([/circle/, /clrc/], 3);
  const mediumIdx = findIdx([/medium\s*1/, /medium/], 4);
  const medium2Idx = findIdx([/medium\s*2/], -1);
  const medium3Idx = findIdx([/medium\s*3/], -1);
  const cwsnIdx = findIdx([/cwsn/, /enrolled/, /student/], 5);
  const vacancyIdx = findIdx([/vacancy/], -1);
  const typeIdx = findIdx([/school\s*type/, /^type$/], -1);

  const seenUdise = new Set<string>();
  const schools: CounselingSchool[] = [];

  for (let i = headerRowIdx + 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const udise = (cols[udiseIdx] || '').replace(/[^0-9A-Za-z]/g, '').trim();
    const name = (cols[nameIdx] || '').replace(/\s+/g, ' ').trim();
    if (!udise || !name || seenUdise.has(udise)) continue;
    seenUdise.add(udise);
    const block = (cols[blockIdx] || 'Barasat - I').replace(/\s+/g, ' ').trim();
    const circle = (cols[circleIdx] || block).replace(/\s+/g, ' ').trim();
    const m1 = (cols[mediumIdx] || '').trim();
    const m2 = medium2Idx >= 0 ? (cols[medium2Idx] || '').trim() : '';
    const m3 = medium3Idx >= 0 ? (cols[medium3Idx] || '').trim() : '';
    const medium = [m1, m2, m3].filter((m) => m && m !== '0').join(', ') || 'BENGALI';
    const cwsnRaw = Number.parseInt(cols[cwsnIdx] || '0', 10);
    const vacRaw = vacancyIdx >= 0 ? Number.parseInt(cols[vacancyIdx] || '1', 10) : 1;
    const srlRaw = srlIdx >= 0 ? Number.parseInt(cols[srlIdx] || '0', 10) : i;
    schools.push({
      originalSrl: Number.isFinite(srlRaw) ? srlRaw : i,
      district: districtIdx >= 0 ? (cols[districtIdx] || 'NORTH TWENTY FOUR PARGANA').trim() : 'NORTH TWENTY FOUR PARGANA',
      udise,
      name,
      block,
      circle,
      subDivision: 'North 24 Parganas',
      medium,
      cwsnEnrolled: Number.isFinite(cwsnRaw) && cwsnRaw >= 0 ? cwsnRaw : 0,
      vacancy: Number.isFinite(vacRaw) && vacRaw > 0 ? vacRaw : 1,
      schoolType: typeIdx >= 0 ? (cols[typeIdx] || 'CO-EDUCATIONAL').trim() : 'CO-EDUCATIONAL',
      status: 'available',
    });
  }

  if (schools.length === 0) {
    return { schools: [], error: 'No valid school rows with UDISE code and School Name were found.' };
  }

  return { schools: sortSchoolsByCircle(schools) };
}
