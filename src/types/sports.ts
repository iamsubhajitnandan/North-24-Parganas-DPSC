// Represents a participating Sub-Division ID under North 24 Parganas DPSC (kept as PanchayatId for Firestore schema compatibility)
export type PanchayatId = string;

export type GroupCode = 'A' | 'B' | 'C';
export type Gender = 'Boys' | 'Girls';
export type SubDivisionPosition = '1st' | '2nd' | '';
export type EventGender = 'Boys' | 'Girls' | 'Both';
export type EventCategory = 'Track' | 'Field' | 'Gymnastics & Yoga';
export type RegistrationStatus = 'submitted' | 'under_review' | 'approved' | 'action_required';
export type StudentEntryStatus = 'draft' | 'submitted';
export type StatusMovementStage = RegistrationStatus | 'chest_assigned' | 'updated';
export type ExtraordinaryOverrideStatus = 'none' | 'admin_approved' | 'gymnastics_pending';

export interface StatusMovementEntry {
  stage: StatusMovementStage;
  title: string;
  note?: string;
  actor: string;
  at: string;
}

export type AppRoute = 'home' | 'sports-2026' | 'counseling' | 'counseling-tv' | 'register' | 'track' | 'schedule' | 'guide' | 'staff' | 'judges' | 'reporting' | 'verify-coupon' | 'verify-certificate' | 'coupon-sheet-12x18' | 'authorized-login' | 'admin' | 'transfer' | 'verify-transfer' | 'admin-transfer';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface PanchayatDefinition {
  id: PanchayatId;
  code: string;
  name: string;
  nameBn: string;
  subDivision?: string;
  convenorName: string;
  convenorSchool: string;
  convenorUdise: string;
  convenorPhone: string;
  convenorEmail: string;
}

export interface AgeGroupConfig {
  code: GroupCode;
  name: string;
  nameBn: string;
  dobMin: string;
  dobMax: string;
  maxEvents: number;
  description: string;
}

export interface SportsEventConfig {
  id: string;
  name: string;
  nameBn: string;
  groupCode: GroupCode;
  gender: EventGender;
  category: EventCategory;
  countsTowardLimit: boolean;
  isRelay: boolean;
  active: boolean;
  scheduleTime: string;
  groundArea: string;
}

export interface OfficialEventSlot {
  sl: number;
  groupCode: GroupCode;
  dobRangeLabel: string;
  gender: Gender;
  eventId: string;
  eventName: string;
}

export interface CommitteeMember {
  id: string;
  name: string;
  role: string;
  schoolOrUnit: string;
  phone?: string;
}

export interface PortalConfig {
  seasonLabel: string;
  circleName: string;
  districtLabel: string;
  venue: string;
  eventDates: string;
  announcement: string;
  registrationOpen: boolean;
  strictValidation: boolean;
  maxStateParticipations: number;
  submissionDeadlineIso?: string;
  submissionDeadlineLabel?: string;
  websiteDesigner: string;
  appDownloadEnabled?: boolean;
  appDownloadUrl?: string;
  appDownloadTitle?: string;
  appDownloadVersion?: string;
  appDownloadNotes?: string;
  appDownloadUpdatedAt?: string;
  groups: AgeGroupConfig[];
  events: SportsEventConfig[];
  panchayats: PanchayatDefinition[];
  committeeMembers: CommitteeMember[];
}

export interface PanchayatCoordinatorRecord {
  panchayatId: PanchayatId;
  panchayatName: string;
  coordinatorName: string;
  loginId?: string;
  coordinatorUid?: string;
  authEmail?: string;
  coordinatorEmail: string;
  coordinatorPhone: string;
  active: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface CoordinatorAccessRecord {
  email?: string;
  uid?: string;
  loginId?: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  coordinatorName: string;
  active: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface CoordinatorAccountRecord {
  uid: string;
  loginId: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  coordinatorName: string;
  active: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface CoordinatorLoginLookupRecord {
  loginId: string;
  authEmail: string;
  panchayatId: PanchayatId;
  active: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface SchoolRegistration {
  id: string;
  refCode: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  coordinatorUid: string;
  coordinatorEmail: string;
  coordinatorName: string;
  schoolName: string;
  udiseCode: string;
  circleName: string;
  headTeacherName: string;
  headTeacherPhone: string;
  headTeacherEmail: string;
  status: RegistrationStatus;
  adminRemarks: string;
  studentCount: number;
  boysCount: number;
  girlsCount: number;
  groupACount: number;
  groupBCount: number;
  groupCCount: number;
  flaggedCount: number;
  chestNumbersAssigned: boolean;
  statusHistory?: StatusMovementEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentEntry {
  id: string;
  registrationId: string;
  refCode: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  schoolName: string;
  circleName?: string;
  subDivisionPosition?: SubDivisionPosition;
  coordinatorUid: string;
  fullName: string;
  className: string;
  fatherName: string;
  penId: string;
  dob: string;
  gender: Gender;
  groupCode: GroupCode;
  eventIds: string[];
  previousStateParticipations: number;
  chestNumber: string;
  warnings: string[];
  extraordinaryOverride?: ExtraordinaryOverrideStatus;
  extraordinaryReason?: string;
  extraordinaryApprovedBy?: string;
  photoDataUrl?: string;
  status?: StudentEntryStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DraftStudent {
  localId: string;
  firestoreId?: string;
  status?: StudentEntryStatus;
  fullName: string;
  schoolName: string;
  circleName?: string;
  subDivisionPosition?: SubDivisionPosition;
  className: string;
  fatherName: string;
  penId: string;
  dob: string;
  gender: Gender;
  groupCode: GroupCode;
  eventIds: string[];
  previousStateParticipations: number;
  extraordinaryOverride?: ExtraordinaryOverrideStatus;
  extraordinaryReason?: string;
  photoDataUrl?: string;
}

export interface TrackingStudentSummary {
  id: string;
  fullName: string;
  schoolName?: string;
  circleName?: string;
  subDivisionPosition?: SubDivisionPosition;
  className: string;
  fatherName: string;
  penId: string;
  dob: string;
  gender: Gender;
  groupCode: GroupCode;
  eventIds: string[];
  chestNumber: string;
  warningsCount: number;
  extraordinaryOverride?: ExtraordinaryOverrideStatus;
  extraordinaryReason?: string;
}

export interface TrackingProjection {
  refCode: string;
  registrationId: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  schoolName: string;
  udiseCode: string;
  headTeacherName: string;
  coordinatorName: string;
  status: RegistrationStatus;
  adminRemarks: string;
  studentCount: number;
  boysCount: number;
  girlsCount: number;
  groupACount: number;
  groupBCount: number;
  groupCCount: number;
  chestNumbersAssigned: boolean;
  students: TrackingStudentSummary[];
  statusHistory?: StatusMovementEntry[];
  updatedAt?: unknown;
}

export interface PodiumEntry {
  studentName: string;
  schoolName: string;
  panchayatName?: string;
  chestNumber: string;
  performance: string;
}

export interface EventResultRecord {
  id: string;
  eventId: string;
  eventName: string;
  groupCode: GroupCode;
  gender: Gender;
  firstPlace: PodiumEntry;
  secondPlace: PodiumEntry;
  thirdPlace: PodiumEntry;
  published: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  name: string;
  addedBy: string;
  createdAt?: unknown;
}

export interface StaffPermissions {
  schoolAttendance: boolean;
  participantAttendance: boolean;
  teacherAttendance: boolean;
  fieldDataEntry: boolean;
  certificateWriting?: boolean;
}

export interface StaffRoleRecord {
  id: string;
  name: string;
  description: string;
  permissions: StaffPermissions;
  updatedAt?: unknown;
}

export interface StaffAccessRecord {
  email: string;
  userId: string;
  fullName: string;
  roleId: string;
  roleName: string;
  assignedDesk: string;
  active: boolean;
  permissions: StaffPermissions;
  updatedAt?: unknown;
}

export interface FieldRosterStudent {
  id: string;
  fullName: string;
  schoolName?: string;
  className: string;
  dob?: string;
  gender: Gender;
  groupCode: GroupCode;
  chestNumber: string;
  eventIds: string[];
}

export interface FieldRosterSchool {
  refCode: string;
  registrationId?: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  schoolName: string;
  udiseCode: string;
  headTeacherName?: string;
  headTeacherPhone?: string;
  active: boolean;
  students: FieldRosterStudent[];
  syncedAt?: unknown;
}

export interface SchoolAttendanceRecord {
  refCode: string;
  panchayatName: string;
  schoolName: string;
  attendanceStatus: 'present' | 'absent' | 'pending';
  escortTeacherName: string;
  documentsVerified: boolean;
  chestCollected: boolean;
  remarks: string;
  recordedBy: string;
  updatedAt?: unknown;
}

export interface ParticipantAttendanceRecord {
  studentId: string;
  refCode: string;
  panchayatName: string;
  schoolName: string;
  fullName: string;
  studentName?: string;
  chestNumber: string;
  groupCode: GroupCode;
  gender: Gender;
  status: 'present' | 'call_room' | 'absent' | 'pending';
  recordedBy: string;
  updatedAt?: unknown;
}

export interface TeacherAttendanceRecord {
  id: string;
  teacherName: string;
  designation: string;
  schoolOrUnit: string;
  panchayatName: string;
  status: 'present' | 'absent' | 'on_duty';
  remarks: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FieldOutcome = '1st' | '2nd' | '3rd' | 'qualified' | 'participated' | 'dns_foul';

export interface FieldEntryRecord {
  id: string;
  eventId: string;
  eventName: string;
  groupCode: GroupCode;
  gender: Gender;
  round: string;
  chestNumber: string;
  studentName: string;
  schoolName: string;
  panchayatName: string;
  performance: string;
  attempts?: string[];
  outcome: FieldOutcome;
  remarks: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveNotice {
  id: string;
  text: string;
  priority: 'normal' | 'urgent';
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type CertificatePlace = '1st' | '2nd' | '3rd';

export interface CertificateStatusRecord {
  certKey: string;
  resultId: string;
  eventId: string;
  eventName: string;
  groupCode: GroupCode;
  gender: Gender;
  place: CertificatePlace;
  written: boolean;
  writtenBy: string;
  remarks?: string;
  updatedAt?: unknown;
}

export type ActivityLogActorRole = 'coordinator' | 'si' | 'admin' | 'staff';

export type ActivityLogActionType =
  | 'submission'
  | 'edit'
  | 'status_change'
  | 'delete'
  | 'certificate_generated'
  | 'result_saved'
  | 'config_updated'
  | 'chest_assigned'
  | 'notice_updated'
  | 'convenor_updated';

export interface ActivityLogRecord {
  id: string;
  actorRole: ActivityLogActorRole;
  actorName: string;
  actorId: string;
  actionType: ActivityLogActionType;
  title: string;
  details: string;
  panchayatName?: string;
  refCode?: string;
  registrationId?: string;
  undoSnapshot?: string;
  reverted?: boolean;
  revertedBy?: string;
  revertedAt?: unknown;
  createdAt?: unknown;
}

export interface PanchayatLockRecord {
  panchayatId: PanchayatId;
  panchayatName: string;
  closed: boolean;
  lastRefCode?: string;
  lastRegistrationId?: string;
  closedBy: string;
  updatedAt?: unknown;
}

export interface SubdivisionAccountRecord {
  subdivisionId: PanchayatId;
  subdivisionName: string;
  userId?: string;
  uid?: string;
  active?: boolean;
  isLocked: boolean;
  filledSlots: number;
  totalSlots: number;
  submittedCount: number;
  lastRefCode?: string;
  lastRegistrationId?: string;
  lockedBy: string;
  createdBy?: string;
  createdAt?: unknown;
  submittedAt?: unknown;
  updatedAt?: unknown;
}

export interface DistrictOfficialRecord {
  id: string;
  officialCode: string;
  fullName: string;
  post: string;
  departmentOrUnit: string;
  subDivision: string;
  phone: string;
  email: string;
  photoDataUrl?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface JudgeAccountRecord {
  uid: string;
  loginId: string;
  fullName: string;
  assignedGround: string;
  assignedGroup: 'ALL' | GroupCode;
  assignedGender: 'ALL' | Gender;
  assignedEventIds: string[];
  phone: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
}

export type JudgeSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface JudgeResultSubmission {
  id: string;
  slotKey: string;
  eventId: string;
  eventName: string;
  groupCode: GroupCode;
  gender: Gender;
  firstPlace: PodiumEntry;
  secondPlace: PodiumEntry;
  thirdPlace: PodiumEntry;
  judgeUid: string;
  judgeLoginId: string;
  judgeName: string;
  judgeNotes?: string;
  status: JudgeSubmissionStatus;
  adminRemarks?: string;
  reviewedBy?: string;
  publishedToLive?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HomeDignitaryRecord {
  id: string;
  fullName: string;
  designation: string;
  departmentOrSubtitle?: string;
  message?: string;
  photoDataUrl?: string;
  displayOrder: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy: string;
}

export type RoomAllocationCategory =
  | 'participants'
  | 'coordinators'
  | 'officials'
  | 'judges'
  | 'vip_dignitaries'
  | 'medical_control'
  | 'girls_rest'
  | 'boys_rest';

export type RoomGenderRestriction = 'Boys' | 'Girls' | 'Mixed' | 'Officials';

export type RoomAllocationStatus = 'planned' | 'ready' | 'occupied';

export interface RoomAllocationRecord {
  id: string;
  buildingOrBlock: string;
  roomNumber: string;
  floor?: string;
  category: RoomAllocationCategory;
  subDivisionId: string;
  subDivisionName: string;
  circleNames: string[];
  genderRestriction: RoomGenderRestriction;
  capacity: number;
  allocatedCount: number;
  coordinatorOrInCharge?: string;
  contactPhone?: string;
  facilities?: string;
  remarks?: string;
  status: RoomAllocationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy: string;
}

export type FoodCouponRecipientGroup =
  | 'participants'
  | 'coordinators'
  | 'escort_teachers'
  | 'officials'
  | 'judges'
  | 'vip_dignitaries'
  | 'volunteers_staff';

export type FoodCouponDistributionStatus = 'planned' | 'printed' | 'handed_over';

export interface FoodCouponAllocationRecord {
  id: string;
  allocationCode: string;
  subDivisionId: string;
  subDivisionName: string;
  circleName?: string;
  recipientGroup: FoodCouponRecipientGroup;
  recipientLabel: string;
  inChargeName?: string;
  inChargePhone?: string;
  mealDay: string;
  breakfastCount: number;
  lunchCount: number;
  tiffinSnacksCount: number;
  teaWaterCount: number;
  totalCoupons: number;
  serialPrefix?: string;
  counterLocation?: string;
  distributionStatus: FoodCouponDistributionStatus;
  handedOverTo?: string;
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy: string;
}

export type ReportingOfficerRole = 'registrar' | 'verifier' | 'both';

export interface ReportingAccountRecord {
  uid: string;
  loginId: string;
  fullName: string;
  role: ReportingOfficerRole;
  assignedSubDivision: 'ALL' | PanchayatId;
  deskLabel: string;
  phone: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
}

export type VerificationStatus = 'pending' | 'verified' | 'discrepancy';

export interface StudentCheckinRecord {
  studentId: string;
  registrationId: string;
  refCode: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  circleName: string;
  schoolName: string;
  fullName: string;
  fatherName: string;
  dob: string;
  className: string;
  gender: Gender;
  groupCode: GroupCode;
  chestNumber: string;
  penId: string;
  reportingDate: string;
  registered: boolean;
  arrivalTime: string;
  roomAllocated: string;
  sportsKitDistributed: boolean;
  kitDetails: string;
  foodCouponDistributed: boolean;
  couponSerial: string;
  roomEntryAllowed: boolean;
  registrationRemarks: string;
  registeredByUid: string;
  registeredByName: string;
  registeredAt?: unknown;
  verificationStatus: VerificationStatus;
  nameVerified: boolean;
  fatherNameVerified: boolean;
  dobVerified: boolean;
  verificationRemarks: string;
  verifiedByUid: string;
  verifiedByName: string;
  verifiedAt?: unknown;
  adminCorrectionNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendantType =
  | 'Guest'
  | 'Guardian'
  | 'Teacher'
  | 'Volunteer'
  | 'Judge'
  | 'Committee Member'
  | 'Official'
  | 'Other';

export interface AttendantRegistrationRecord {
  id: string;
  passCode: string;
  attendantType: AttendantType;
  fullName: string;
  phone: string;
  subDivisionId: string;
  subDivisionName: string;
  circleName: string;
  schoolOrOrg: string;
  designationOrDuty?: string;
  linkedStudentName: string;
  linkedStudentChest: string;
  reportingDate: string;
  arrivalTime: string;
  roomAllocated: string;
  foodCouponDistributed: boolean;
  couponSerial: string;
  kitOrBadgeIssued: boolean;
  roomEntryAllowed: boolean;
  remarks: string;
  photoDataUrl?: string;
  registeredByUid: string;
  registeredByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CallStage = '1st Call' | 'Final Call';

export interface CallingDeskAlertRecord {
  id: string;
  eventId: string;
  eventName: string;
  categoryLabel: string;
  groupCode: GroupCode;
  gender: EventGender;
  callStage: CallStage;
  reportingArea: string;
  notes?: string;
  active: boolean;
  movedToNowPlayingMatchId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedBy: string;
}

export interface NowPlayingMatchRecord {
  id: string;
  eventId: string;
  eventName: string;
  categoryLabel: string;
  groupCode: GroupCode;
  gender: Gender;
  roundOrHeat: string;
  courtOrTrack: string;
  callingAlertId?: string;
  active: boolean;
  startedAt?: unknown;
  updatedAt?: unknown;
  updatedBy: string;
}

export type LiveTickerNoticeType = 'info' | 'urgent' | 'guest';

export interface LiveTickerNotice {
  id: string;
  message: string;
  type: LiveTickerNoticeType;
  photoUrl?: string;
  isActive: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type GuestWelcomeDisplayMode = 'auto_minimize' | 'pinned';

export interface GuestWelcomeConfig {
  guestName: string;
  designation: string;
  welcomeMessage: string;
  photoUrl: string;
  isActive: boolean;
  displayMode?: GuestWelcomeDisplayMode;
  triggeredAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type TvStageDisplayMode =
  | 'banner'
  | 'official_logo_launch'
  | 'sports_logo_launch'
  | 'website_launch'
  | 'match_live';

export interface TvStageConfig {
  activeMode: TvStageDisplayMode;
  gameStarted: boolean;
  bannerImageUrl: string;
  bannerTitle?: string;
  bannerSubtitle?: string;
  officialLogoUrl: string;
  officialLogoTitle?: string;
  officialLogoSubtitle?: string;
  sportsLogoUrl: string;
  sportsLogoTitle?: string;
  sportsLogoSubtitle?: string;
  websiteUrl: string;
  websiteTitle?: string;
  websiteSubtitle?: string;
  triggeredAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type BengaliFoodCouponType = 'lunch_dine_in' | 'lunch_parcel' | 'tiffin';

export interface FoodCouponRecord {
  id: string;
  couponCode: string;
  couponType: BengaliFoodCouponType;
  typeLabelBn: string;
  slNo: number;
  batchId: string;
  validDateBn: string;
  venueBn: string;
  status: 'unused' | 'redeemed';
  createdBy: string;
  createdAt?: unknown;
  redeemedAt?: unknown;
  redeemedBy?: string;
  redeemedNote?: string;
}

export type OfficialNoticeCategory = 'Notice' | 'Circular' | 'Sports' | 'General';

export interface OfficialNoticeRecord {
  id: string;
  title: string;
  date: string;
  category: OfficialNoticeCategory;
  description?: string;
  referenceNo?: string;
  pdfUrl?: string;
  isPinned?: boolean;
  isActive: boolean;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IssuedCertificateRecord {
  id: string;
  certCode: string;
  resultId: string;
  eventId: string;
  eventName: string;
  groupCode: GroupCode;
  gender: Gender;
  place: CertificatePlace;
  slNo: string;
  studentName: string;
  schoolName: string;
  circleName: string;
  subDivisionName: string;
  chestNumber: string;
  chestNumberNorm: string;
  performance: string;
  photoDataUrl: string;
  issueDate: string;
  published: boolean;
  issuedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherAppreciationCertificateRecord {
  id: string;
  certCode: string;
  teacherName: string;
  assignedWork: string;
  schoolOrUnit: string;
  circleOrSubDivision: string;
  issueDate: string;
  status: 'pending' | 'approved';
  published: boolean;
  approvedBy: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CounselingVerifierAccountRecord {
  uid: string;
  loginId: string;
  authEmail: string;
  authorityName: string;
  designation: string;
  deskLabel: string;
  active: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface CounselingAppointmentDeskAccountRecord {
  uid: string;
  loginId: string;
  authEmail: string;
  officerName: string;
  designation: string;
  deskLabel: string;
  active: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

