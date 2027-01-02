export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox';

export interface TransferCustomField {
  id: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  options?: string[];
}

export interface TransferConfig {
  portalEnabled: boolean;
  submissionOpen: boolean;
  submissionDeadline: string;
  acceptanceOpen: boolean;
  acceptanceDeadline: string;
  customFields: TransferCustomField[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface MasterSchoolEntry {
  circle: string;
  schoolName: string;
  diseCode: string;
  medium: string;
  vacancies: number;
}

export interface SchoolsBlob {
  updatedAt?: unknown;
  schools: MasterSchoolEntry[];
}

export interface MasterTeacher {
  iosmsId: string;
  name: string;
  dob: string;
  panNo: string;
  circle: string;
  presentSchool: string;
  presentDise: string;
  joiningDate: string;
  mobile: string;
  isSurplus: boolean;
  updatedAt?: unknown;
}

export interface TransferSchoolChoice {
  circle: string;
  schoolName: string;
  diseCode: string;
  medium: string;
}

export type TransferAppStatus = 'SUBMITTED' | 'ALLOTTED' | 'UNALLOTTED' | 'OWN_MOTION';
export type TransferAcceptanceStatus = '' | 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'OWN_MOTION';

export interface TransferApplication {
  iosmsId: string;
  applicationNo: string;
  name: string;
  dob: string;
  circle: string;
  presentSchool: string;
  presentDise: string;
  joiningDate: string;
  mobile: string;
  pref1: TransferSchoolChoice;
  pref2: TransferSchoolChoice;
  pref3: TransferSchoolChoice;
  customAnswers: Record<string, string | number | boolean>;
  status: TransferAppStatus;
  allotmentPublished: boolean;
  allottedSchool?: string;
  allottedCircle?: string;
  allottedDise?: string;
  allottedPrefNo?: number;
  acceptanceStatus?: TransferAcceptanceStatus;
  acceptedAt?: unknown;
  submittedAt?: unknown;
  updatedAt?: unknown;
}

export interface AllotmentPreviewRow {
  iosmsId: string;
  applicationNo: string;
  name: string;
  presentCircle: string;
  presentSchool: string;
  joiningDate: string;
  dob: string;
  pref1: TransferSchoolChoice;
  pref2: TransferSchoolChoice;
  pref3: TransferSchoolChoice;
  resultStatus: 'ALLOTTED' | 'UNALLOTTED';
  allottedSchool: string;
  allottedCircle: string;
  allottedDise: string;
  allottedPrefNo: number;
  seniorityRank: number;
}

export interface AllotmentPreviewSummary {
  total: number;
  pref1Count: number;
  pref2Count: number;
  pref3Count: number;
  unallottedCount: number;
  rows: AllotmentPreviewRow[];
}

export const DEFAULT_TRANSFER_CONFIG: TransferConfig = {
  portalEnabled: true,
  submissionOpen: true,
  submissionDeadline: '',
  acceptanceOpen: false,
  acceptanceDeadline: '',
  customFields: [],
};
