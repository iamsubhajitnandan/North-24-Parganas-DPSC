import { autoDetectGroup, formatDobSlash, validateStudentEntry } from '../data/defaults';
import type {
  ExtraordinaryOverrideStatus,
  GroupCode,
  PanchayatId,
  PortalConfig,
  SchoolRegistration,
  StudentEntry,
} from '../types/sports';

export interface StudentViolationRecord {
  student: StudentEntry;
  registration?: SchoolRegistration;
  eventViolations: string[];
  dobViolations: string[];
  allViolations: string[];
  suggestedGroup: GroupCode | null;
  eventNames: string[];
  overrideStatus: ExtraordinaryOverrideStatus;
}

export interface SchoolAuditSummary {
  key: string;
  schoolName: string;
  panchayatId: PanchayatId;
  panchayatName: string;
  totalStudents: number;
  violatingStudentsCount: number;
  eventViolationStudentsCount: number;
  dobViolationStudentsCount: number;
  pendingGymnasticsCount: number;
  approvedExtraordinaryCount: number;
  hasViolations: boolean;
  refCodes: string[];
  violations: StudentViolationRecord[];
}

export interface TournamentRuleAuditReport {
  violatingStudents: StudentViolationRecord[];
  pendingGymnasticsApprovals: StudentViolationRecord[];
  approvedExtraordinaryStudents: Array<{
    student: StudentEntry;
    suggestedGroup: GroupCode | null;
    eventNames: string[];
    dobViolations: string[];
  }>;
  schoolSummaries: SchoolAuditSummary[];
  stats: {
    totalStudents: number;
    totalSchools: number;
    violatingSchoolsCount: number;
    cleanSchoolsCount: number;
    violatingStudentsCount: number;
    eventViolationStudentsCount: number;
    dobViolationStudentsCount: number;
    boysViolationsCount: number;
    girlsViolationsCount: number;
    pendingGymnasticsApprovalCount: number;
    approvedExtraordinaryCount: number;
  };
}

export function auditAllStudentsForViolations(
  students: StudentEntry[],
  registrations: SchoolRegistration[],
  portalConfig: PortalConfig
): TournamentRuleAuditReport {
  const regById = new Map<string, SchoolRegistration>();
  registrations.forEach((r) => regById.set(r.id, r));

  const eventNameById = new Map<string, string>();
  portalConfig.events.forEach((e) => eventNameById.set(e.id, e.name));

  const violatingStudents: StudentViolationRecord[] = [];
  const pendingGymnasticsApprovals: StudentViolationRecord[] = [];
  const approvedExtraordinaryStudents: TournamentRuleAuditReport['approvedExtraordinaryStudents'] = [];
  const schoolMap = new Map<string, SchoolAuditSummary>();

  let eventViolationStudentsCount = 0;
  let dobViolationStudentsCount = 0;
  let boysViolationsCount = 0;
  let girlsViolationsCount = 0;

  for (const stu of students) {
    const check = validateStudentEntry(stu, portalConfig);
    const overrideStatus: ExtraordinaryOverrideStatus = stu.extraordinaryOverride || 'none';
    const isAdminApprovedDob = overrideStatus === 'admin_approved' && Boolean((stu.extraordinaryReason || '').trim());
    const isGymnasticsPending = overrideStatus === 'gymnastics_pending';

    const effectiveDobViolations = isAdminApprovedDob ? [] : check.dobViolations;
    const hasEventViolation = check.eventViolations.length > 0;
    const hasDobViolation = effectiveDobViolations.length > 0;
    const hasViolation = hasEventViolation || hasDobViolation;

    const cleanSchoolName = (stu.schoolName || regById.get(stu.registrationId)?.schoolName || 'Unknown School').trim();
    const schoolKey = `${stu.panchayatId}__${cleanSchoolName.toUpperCase()}`;
    const eventNames = stu.eventIds.map((id) => eventNameById.get(id) || id);
    const suggestedGroup = autoDetectGroup(stu.dob, portalConfig.groups);

    let schoolEntry = schoolMap.get(schoolKey);
    if (!schoolEntry) {
      schoolEntry = {
        key: schoolKey,
        schoolName: cleanSchoolName,
        panchayatId: stu.panchayatId,
        panchayatName: stu.panchayatName,
        totalStudents: 0,
        violatingStudentsCount: 0,
        eventViolationStudentsCount: 0,
        dobViolationStudentsCount: 0,
        pendingGymnasticsCount: 0,
        approvedExtraordinaryCount: 0,
        hasViolations: false,
        refCodes: [],
        violations: [],
      };
      schoolMap.set(schoolKey, schoolEntry);
    }

    schoolEntry.totalStudents += 1;
    if (stu.refCode && !schoolEntry.refCodes.includes(stu.refCode)) {
      schoolEntry.refCodes.push(stu.refCode);
    }

    if (isAdminApprovedDob) {
      schoolEntry.approvedExtraordinaryCount += 1;
      approvedExtraordinaryStudents.push({
        student: stu,
        suggestedGroup,
        eventNames,
        dobViolations: check.dobViolations,
      });
    }

    if (hasViolation) {
      if (hasEventViolation) {
        eventViolationStudentsCount += 1;
        schoolEntry.eventViolationStudentsCount += 1;
      }
      if (hasDobViolation) {
        dobViolationStudentsCount += 1;
        schoolEntry.dobViolationStudentsCount += 1;
      }
      if (stu.gender === 'Boys') boysViolationsCount += 1;
      else girlsViolationsCount += 1;

      const record: StudentViolationRecord = {
        student: stu,
        registration: regById.get(stu.registrationId),
        eventViolations: check.eventViolations,
        dobViolations: effectiveDobViolations,
        allViolations: [...effectiveDobViolations, ...check.eventViolations],
        suggestedGroup,
        eventNames,
        overrideStatus,
      };

      violatingStudents.push(record);
      schoolEntry.violatingStudentsCount += 1;
      schoolEntry.hasViolations = true;
      schoolEntry.violations.push(record);

      if (isGymnasticsPending) {
        schoolEntry.pendingGymnasticsCount += 1;
        pendingGymnasticsApprovals.push(record);
      }
    } else if (isGymnasticsPending) {
      // Edge case: gymnastics_pending flag present even if DOB later matched — still surface for admin review
      const record: StudentViolationRecord = {
        student: stu,
        registration: regById.get(stu.registrationId),
        eventViolations: [],
        dobViolations: check.dobViolations,
        allViolations: check.dobViolations.length > 0 ? check.dobViolations : ['Gymnastics extraordinary case awaiting Circle Admin confirmation.'],
        suggestedGroup,
        eventNames,
        overrideStatus,
      };
      schoolEntry.pendingGymnasticsCount += 1;
      pendingGymnasticsApprovals.push(record);
    }
  }

  const schoolSummaries = Array.from(schoolMap.values()).sort((a, b) => {
    if (a.hasViolations !== b.hasViolations) return a.hasViolations ? -1 : 1;
    if (b.violatingStudentsCount !== a.violatingStudentsCount) {
      return b.violatingStudentsCount - a.violatingStudentsCount;
    }
    return a.schoolName.localeCompare(b.schoolName);
  });

  violatingStudents.sort((a, b) => {
    const gpCmp = a.student.panchayatName.localeCompare(b.student.panchayatName);
    if (gpCmp !== 0) return gpCmp;
    const schCmp = a.student.schoolName.localeCompare(b.student.schoolName);
    if (schCmp !== 0) return schCmp;
    return a.student.fullName.localeCompare(b.student.fullName);
  });

  const violatingSchoolsCount = schoolSummaries.filter((s) => s.hasViolations).length;

  return {
    violatingStudents,
    pendingGymnasticsApprovals,
    approvedExtraordinaryStudents,
    schoolSummaries,
    stats: {
      totalStudents: students.length,
      totalSchools: schoolSummaries.length,
      violatingSchoolsCount,
      cleanSchoolsCount: schoolSummaries.length - violatingSchoolsCount,
      violatingStudentsCount: violatingStudents.length,
      eventViolationStudentsCount,
      dobViolationStudentsCount,
      boysViolationsCount,
      girlsViolationsCount,
      pendingGymnasticsApprovalCount: pendingGymnasticsApprovals.length,
      approvedExtraordinaryCount: approvedExtraordinaryStudents.length,
    },
  };
}

export const VIOLATION_AUDIT_CSV_HEADERS: string[] = [
  'SL',
  'Sub-Division',
  'School Name',
  'Ref Code',
  'Chest No',
  'Participant Name',
  'Gender',
  'Class',
  'PEN',
  'DOB',
  'Registered Group',
  'Expected Group By DOB',
  'Registered Events',
  'Extraordinary Status',
  'Remarks',
  'Violation Category',
  'Violation Details',
];

export function buildViolationAuditCsvRows(report: TournamentRuleAuditReport): Array<Array<string | number>> {
  return report.violatingStudents.map((v, idx) => [
    idx + 1,
    v.student.panchayatName,
    v.student.schoolName,
    v.student.refCode,
    v.student.chestNumber || 'Pending',
    v.student.fullName,
    v.student.gender,
    v.student.className,
    v.student.penId,
    formatDobSlash(v.student.dob),
    `Group ${v.student.groupCode}`,
    v.suggestedGroup ? `Group ${v.suggestedGroup}` : 'Out of Age Range',
    v.eventNames.join(' | '),
    v.overrideStatus === 'gymnastics_pending'
      ? 'Gymnastics Pending Admin Approval'
      : v.overrideStatus === 'admin_approved'
        ? 'Admin Approved Extraordinary'
        : 'Standard',
    v.student.extraordinaryReason || '',
    v.eventViolations.length > 0 && v.dobViolations.length > 0
      ? 'Event + DOB Violation'
      : v.dobViolations.length > 0
        ? 'DOB Rule Violation'
        : 'Event Rule Violation',
    v.allViolations.join(' ; '),
  ]);
}
