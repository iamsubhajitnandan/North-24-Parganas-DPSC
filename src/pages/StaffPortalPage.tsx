import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  LogIn,
  LogOut,
  Plus,
  Ruler,
  Save,
  Shield,
  Trophy,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { formatTimestamp, sanitizeDocId } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { downloadCsv } from '../lib/emailHelper';
import {
  generateEventCallResultSheetPdf,
  PARTICIPANT_SORT_OPTIONS,
  PDF_FONT_STYLE_OPTIONS,
  WBBPE_GYMNASTICS_RULES_COLUMNS,
  WBBPE_YOGA_RULES_COLUMNS,
  type ParticipantSortOrder,
  type PdfFontStyle,
  type SheetMode,
} from '../lib/pdfExport';
import {
  buildDefaultCertOptions,
  buildUniqueCertificateNumber,
  generateSingleCertificatePdf,
  generateWinnerCertificatesPdf,
} from '../lib/certificateGenerator';
import { recordActivityLog, resolveActivityActor } from '../lib/activityLogger';
import {
  OperationType,
  type CertificatePlace,
  type CertificateStatusRecord,
  type EventResultRecord,
  type FieldEntryRecord,
  type FieldOutcome,
  type FieldRosterSchool,
  type Gender,
  type GroupCode,
  type ParticipantAttendanceRecord,
  type PodiumEntry,
  type SchoolAttendanceRecord,
  type StudentEntry,
} from '../types/sports';

function isJumpEventName(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('long jump') || hay.includes('long-jump') || hay.includes('high jump') || hay.includes('high-jump');
}

function isHighJumpEventName(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('high jump') || hay.includes('high-jump');
}

function isYogaEventName(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('yoga') || hay.includes('yogasan');
}

function isGymnasticsEventName(eventName: string, eventId: string): boolean {
  const hay = `${eventName} ${eventId}`.toLowerCase();
  return hay.includes('gymnastic');
}

const YOGA_ASAN_FIELDS = [
  { label: 'ASANA 1 (Grp 1)', short: 'Asana 1 (G1)', sub: 'Ap2+Po4+Re2+Rt2=10', headerClass: 'bg-blue-50 text-blue-950' },
  { label: 'ASANA 2 (Grp 1)', short: 'Asana 2 (G1)', sub: 'Ap2+Po4+Re2+Rt2=10', headerClass: 'bg-emerald-50 text-emerald-950' },
  { label: 'ASANA 3 (Grp 2)', short: 'Asana 3 (G2)', sub: 'Ap2+Po4+Re2+Rt2=10', headerClass: 'bg-amber-50 text-amber-950' },
  { label: 'ASANA 4 (Grp 3)', short: 'Asana 4 (G3)', sub: 'Ap2+Po4+Re2+Rt2=10', headerClass: 'bg-pink-50 text-pink-950' },
  { label: 'ASANA 5 (Choice)', short: 'Asana 5 (Ch)', sub: 'Ap2+Po4+Re2+Rt2=10', headerClass: 'bg-indigo-50 text-indigo-950' },
] as const;

const GYMNASTICS_SCORE_FIELDS = [
  { label: 'E.V.', short: 'E.V.', sub: 'Max 7.80', max: 7.8, headerClass: 'bg-sky-50 text-sky-950' },
  { label: 'EGR I–IV', short: 'EGR', sub: '4×0.5=2.0', max: 2.0, headerClass: 'bg-sky-50 text-sky-950' },
  { label: 'Bonus', short: 'Bonus', sub: 'Max 0.20', max: 0.2, headerClass: 'bg-sky-50 text-sky-950' },
  { label: 'Total D', short: 'Total D', sub: 'Max 10.00', max: 10.0, headerClass: 'bg-sky-100 text-sky-950' },
  { label: 'E-Base', short: 'Base', sub: 'Max 10.00', max: 10.0, headerClass: 'bg-emerald-50 text-emerald-950' },
  { label: 'E-Ded.', short: 'Ded.', sub: 'Sum (-)', max: 10.0, headerClass: 'bg-emerald-50 text-emerald-950' },
  { label: 'Total E', short: 'Total E', sub: 'Max 10.00', max: 10.0, headerClass: 'bg-emerald-100 text-emerald-950' },
] as const;

function sanitizeDecimalScoreInput(raw: string, maxVal: number): string {
  const clean = raw.replace(/[^0-9.]/g, '').slice(0, 6);
  if (!clean) return '';
  const num = Number(clean);
  if (Number.isFinite(num) && num > maxVal) return String(maxVal);
  return clean;
}

function sanitizeYogaMarkInput(raw: string): string {
  return sanitizeDecimalScoreInput(raw, 10);
}

function parseDecimalScore(raw: string, maxVal: number): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0 || num > maxVal) return null;
  return num;
}

function computeYogaTotal(marks: string[]): { totalText: string; totalScore: number; enteredCount: number } {
  let sum = 0;
  let enteredCount = 0;
  for (let i = 0; i < 5; i++) {
    const val = parseDecimalScore(marks[i] || '', 10);
    if (val !== null) {
      sum += val;
      enteredCount += 1;
    }
  }
  const rounded = Math.round(sum * 100) / 100;
  return {
    totalText: enteredCount > 0 ? `${rounded.toFixed(1)} / 50` : '',
    totalScore: rounded,
    enteredCount,
  };
}

function computeGymnasticsTotals(cells: string[]): {
  totalD: number | null;
  totalE: number | null;
  finalScore: number;
  finalText: string;
  enteredCount: number;
} {
  const ev = parseDecimalScore(cells[0] || '', 7.8);
  const egr = parseDecimalScore(cells[1] || '', 2.0);
  const bonus = parseDecimalScore(cells[2] || '', 0.2);
  const manualD = parseDecimalScore(cells[3] || '', 10.0);
  const base = parseDecimalScore(cells[4] || '', 10.0);
  const ded = parseDecimalScore(cells[5] || '', 10.0);
  const manualE = parseDecimalScore(cells[6] || '', 10.0);

  const hasDParts = ev !== null || egr !== null || bonus !== null;
  const totalD =
    manualD !== null
      ? manualD
      : hasDParts
      ? Math.min(10, Math.round(((ev ?? 0) + (egr ?? 0) + (bonus ?? 0)) * 100) / 100)
      : null;

  const hasEParts = base !== null || ded !== null;
  const totalE =
    manualE !== null
      ? manualE
      : hasEParts
      ? Math.max(0, Math.min(10, Math.round(((base ?? 0) - (ded ?? 0)) * 100) / 100))
      : null;

  const enteredCount = (totalD !== null ? 1 : 0) + (totalE !== null ? 1 : 0);
  const finalScore = Math.round(((totalD ?? 0) + (totalE ?? 0)) * 100) / 100;
  return {
    totalD,
    totalE,
    finalScore,
    finalText: enteredCount > 0 ? `${finalScore.toFixed(2)} / 20` : '',
    enteredCount,
  };
}

function parseJumpDistanceMeters(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (/^(x|foul|dns|nm|-|o|pass)$/i.test(clean)) return null;
  const match = clean.match(/(\d+(?:\.\d+)?)\s*(cm|m|ft)?/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] || '').toLowerCase();
  if (unit === 'cm') return num / 100;
  if (unit === 'ft') return num * 0.3048;
  return num;
}

function computeBestJump(attempts: string[]): { bestText: string; bestMeters: number } {
  let bestMeters = -1;
  let bestText = '';
  for (const raw of attempts) {
    const m = parseJumpDistanceMeters(raw);
    if (m !== null && m > bestMeters) {
      bestMeters = m;
      bestText = raw.trim();
    }
  }
  return { bestText, bestMeters };
}

function padAttemptsArray(source: string[] | undefined, count: number): string[] {
  return Array.from({ length: count }, (_, idx) => (source?.[idx] || '').slice(0, 24));
}

type StaffTab = 'schools' | 'participants' | 'field' | 'certificates';

const OUTCOME_OPTIONS: Array<{ value: FieldOutcome; label: string }> = [
  { value: '1st', label: '1st Place' },
  { value: '2nd', label: '2nd Place' },
  { value: '3rd', label: '3rd Place' },
  { value: 'qualified', label: 'Qualified for Final' },
  { value: 'participated', label: 'Participated' },
  { value: 'dns_foul', label: 'DNS / Foul / Disqualified' },
];

export function StaffPortalPage() {
  const {
    user,
    authReady,
    roleLoading,
    isAdmin,
    isSiOfficial,
    hasAdminConsoleAccess,
    isActiveStaff,
    staffAccess,
    portalConfig,
    signInWithGoogle,
    signOutUser,
    refreshRoleAccess,
    authError,
  } = useFirebase();

  const effectivePermissions = useMemo(() => {
    if (hasAdminConsoleAccess) {
      return {
        schoolAttendance: true,
        participantAttendance: true,
        fieldDataEntry: true,
        certificateWriting: true,
      };
    }
    return {
      schoolAttendance: Boolean(staffAccess?.permissions?.schoolAttendance),
      participantAttendance: Boolean(staffAccess?.permissions?.participantAttendance),
      fieldDataEntry: Boolean(staffAccess?.permissions?.fieldDataEntry),
      certificateWriting: Boolean(staffAccess?.permissions?.certificateWriting),
    };
  }, [hasAdminConsoleAccess, staffAccess]);

  const hasAccess = hasAdminConsoleAccess || isActiveStaff;
  const availableTabs = useMemo(() => {
    const tabs: StaffTab[] = [];
    if (effectivePermissions.certificateWriting) tabs.push('certificates');
    if (effectivePermissions.schoolAttendance) tabs.push('schools');
    if (effectivePermissions.participantAttendance) tabs.push('participants');
    if (effectivePermissions.fieldDataEntry) tabs.push('field');
    return tabs;
  }, [effectivePermissions]);

  const [activeTab, setActiveTab] = useState<StaffTab>('certificates');
  const [toast, setToast] = useState<string | null>(null);

  const [roster, setRoster] = useState<FieldRosterSchool[]>([]);
  const [schoolAtt, setSchoolAtt] = useState<Record<string, SchoolAttendanceRecord>>({});
  const [partAtt, setPartAtt] = useState<Record<string, ParticipantAttendanceRecord>>({});
  const [fieldEntries, setFieldEntries] = useState<FieldEntryRecord[]>([]);
  const [declaredResults, setDeclaredResults] = useState<EventResultRecord[]>([]);
  const [certStatusMap, setCertStatusMap] = useState<Record<string, CertificateStatusRecord>>({});
  const [certBusyKey, setCertBusyKey] = useState<string | null>(null);

  // Filters
  const [schoolSearch, setSchoolSearch] = useState('');
  const [partSearch, setPartSearch] = useState('');
  const [partGroup, setPartGroup] = useState<'ALL' | GroupCode>('ALL');
  const [partGender, setPartGender] = useState<'ALL' | Gender>('ALL');
  const [certSearch, setCertSearch] = useState('');
  const [certGroupFilter, setCertGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [certGenderFilter, setCertGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [certWrittenFilter, setCertWrittenFilter] = useState<'ALL' | 'PENDING' | 'WRITTEN'>('ALL');

  // Field entry form
  const [fieldForm, setFieldForm] = useState({
    groupCode: 'A' as GroupCode,
    gender: 'Boys' as Gender,
    eventId: portalConfig.events[0]?.id || 'a-shuttle-race',
    round: 'Final',
    chestNumber: '',
    studentName: '',
    schoolName: '',
    panchayatName: '',
    performance: '',
    attempts: ['', '', '', '', '', '', '', ''] as string[],
    outcome: 'participated' as FieldOutcome,
    remarks: '',
  });
  const [jumpAttemptCount, setJumpAttemptCount] = useState<6 | 7 | 8>(8);
  const [jumpDrafts, setJumpDrafts] = useState<
    Record<string, { attempts: string[]; outcome: FieldOutcome; remarks: string; dirty?: boolean }>
  >({});
  const [savingJumpSheet, setSavingJumpSheet] = useState(false);
  const [pdfFontStyle, setPdfFontStyle] = useState<PdfFontStyle>('modern-athletic');
  const [sheetSortOrder, setSheetSortOrder] = useState<ParticipantSortOrder>('panchayat_alpha');
  const [downloadingJumpPdf, setDownloadingJumpPdf] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  };

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    if (!hasAccess) {
      setRoster([]);
      setSchoolAtt({});
      setPartAtt({});
      setFieldEntries([]);
      setDeclaredResults([]);
      setCertStatusMap({});
      return;
    }

    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        query(collection(db, 'fieldRoster'), where('active', '==', true)),
        (snap) => {
          setRoster(
            snap.docs
              .map((d) => ({ ...(d.data() as FieldRosterSchool), refCode: d.id }))
              .sort((a, b) => a.schoolName.localeCompare(b.schoolName))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'fieldRoster')
      )
    );

    if (effectivePermissions.schoolAttendance) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'schoolAttendance'), where('attendanceStatus', 'in', ['present', 'absent', 'pending'])),
          (snap) => {
            const map: Record<string, SchoolAttendanceRecord> = {};
            snap.docs.forEach((d) => {
              map[d.id] = d.data() as SchoolAttendanceRecord;
            });
            setSchoolAtt(map);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'schoolAttendance')
        )
      );
    }

    if (effectivePermissions.participantAttendance) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'participantAttendance'), where('status', 'in', ['present', 'call_room', 'absent', 'pending'])),
          (snap) => {
            const map: Record<string, ParticipantAttendanceRecord> = {};
            snap.docs.forEach((d) => {
              map[d.id] = d.data() as ParticipantAttendanceRecord;
            });
            setPartAtt(map);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'participantAttendance')
        )
      );
    }

    if (effectivePermissions.fieldDataEntry) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'fieldEntries'),
            where('outcome', 'in', ['1st', '2nd', '3rd', 'qualified', 'participated', 'dns_foul'])
          ),
          (snap) => {
            setFieldEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FieldEntryRecord, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'fieldEntries')
        )
      );
    }

    if (effectivePermissions.certificateWriting) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'results'), where('published', '==', true)),
          (snap) => {
            setDeclaredResults(
              snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<EventResultRecord, 'id'>) }))
                .sort(
                  (a, b) =>
                    a.groupCode.localeCompare(b.groupCode) ||
                    a.gender.localeCompare(b.gender) ||
                    a.eventName.localeCompare(b.eventName)
                )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'results')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'certificateStatus'), where('written', 'in', [true, false])),
          (snap) => {
            const map: Record<string, CertificateStatusRecord> = {};
            snap.docs.forEach((d) => {
              map[d.id] = d.data() as CertificateStatusRecord;
            });
            setCertStatusMap(map);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'certificateStatus')
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [hasAccess, effectivePermissions]);

  const recordedByLabel = staffAccess?.fullName || user?.displayName || user?.email || 'Ground Officer';

  const allRosterParticipants = useMemo(() => {
    return roster.flatMap((school) =>
      school.students.map((stu) => ({
        ...stu,
        refCode: school.refCode,
        schoolName: school.schoolName,
        panchayatName: school.panchayatName,
      }))
    );
  }, [roster]);

  const certificateQueue = useMemo(() => {
    const items: Array<{
      certKey: string;
      resultId: string;
      eventId: string;
      eventName: string;
      groupCode: GroupCode;
      gender: Gender;
      place: CertificatePlace;
      winner: PodiumEntry;
      written: boolean;
      writtenBy: string;
      remarks: string;
      updatedAt?: unknown;
    }> = [];

    const places: Array<{ place: CertificatePlace; key: 'firstPlace' | 'secondPlace' | 'thirdPlace' }> = [
      { place: '1st', key: 'firstPlace' },
      { place: '2nd', key: 'secondPlace' },
      { place: '3rd', key: 'thirdPlace' },
    ];

    declaredResults.forEach((res) => {
      places.forEach(({ place, key }) => {
        const winner = res[key];
        if (!winner || !winner.studentName?.trim()) return;
        const certKey = sanitizeDocId(`${res.id}_${place}`);
        const statusRec = certStatusMap[certKey];
        items.push({
          certKey,
          resultId: res.id,
          eventId: res.eventId,
          eventName: res.eventName,
          groupCode: res.groupCode,
          gender: res.gender,
          place,
          winner,
          written: Boolean(statusRec?.written),
          writtenBy: statusRec?.writtenBy || '',
          remarks: statusRec?.remarks || '',
          updatedAt: statusRec?.updatedAt,
        });
      });
    });

    return items;
  }, [declaredResults, certStatusMap]);

  const filteredCertificates = useMemo(() => {
    const q = certSearch.trim().toLowerCase();
    return certificateQueue.filter((item) => {
      if (certGroupFilter !== 'ALL' && item.groupCode !== certGroupFilter) return false;
      if (certGenderFilter !== 'ALL' && item.gender !== certGenderFilter) return false;
      if (certWrittenFilter === 'WRITTEN' && !item.written) return false;
      if (certWrittenFilter === 'PENDING' && item.written) return false;
      if (q) {
        const hay = `${item.eventName} ${item.winner.studentName} ${item.winner.schoolName} ${item.winner.panchayatName || ''} ${item.winner.chestNumber} ${item.place}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [certificateQueue, certSearch, certGroupFilter, certGenderFilter, certWrittenFilter]);

  const writtenCertCount = useMemo(
    () => certificateQueue.filter((c) => c.written).length,
    [certificateQueue]
  );

  const toggleCertificateWritten = async (
    item: (typeof certificateQueue)[number],
    nextWritten: boolean
  ) => {
    setCertBusyKey(item.certKey);
    try {
      const ref = doc(db, 'certificateStatus', item.certKey);
      if (certStatusMap[item.certKey]) {
        await updateDoc(ref, {
          written: nextWritten,
          writtenBy: recordedByLabel.slice(0, 120),
          remarks: (item.remarks || '').slice(0, 240),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          certKey: item.certKey,
          resultId: item.resultId,
          eventId: item.eventId,
          eventName: item.eventName.slice(0, 100),
          groupCode: item.groupCode,
          gender: item.gender,
          place: item.place,
          written: nextWritten,
          writtenBy: recordedByLabel.slice(0, 120),
          remarks: (item.remarks || '').slice(0, 240),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(
        nextWritten
          ? `Marked certificate WRITTEN for ${item.winner.studentName} (${item.eventName} — ${item.place})`
          : `Reverted certificate to Pending for ${item.winner.studentName}`
      );
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'edit',
          title: nextWritten ? 'Certificate Marked as Written' : 'Certificate Reverted to Pending',
          details: `${item.winner.studentName} (${item.winner.schoolName || 'School'}) — Group ${item.groupCode} ${item.gender} ${item.eventName} (${item.place} Place).`,
          panchayatName: item.winner.panchayatName,
          refCode: item.winner.chestNumber || undefined,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `certificateStatus/${item.certKey}`);
    } finally {
      setCertBusyKey(null);
    }
  };

  const filteredParticipants = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    return allRosterParticipants
      .filter((p) => {
        if (partGroup !== 'ALL' && p.groupCode !== partGroup) return false;
        if (partGender !== 'ALL' && p.gender !== partGender) return false;
        if (q) {
          const hay = `${p.fullName} ${p.chestNumber} ${p.schoolName} ${p.panchayatName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          (a.panchayatName || '').localeCompare(b.panchayatName || '', undefined, { numeric: true, sensitivity: 'base' }) ||
          (a.fullName || '').localeCompare(b.fullName || '', undefined, { sensitivity: 'base' }) ||
          (a.chestNumber || '').localeCompare(b.chestNumber || '', undefined, { numeric: true })
      );
  }, [allRosterParticipants, partGroup, partGender, partSearch]);

  const updateSchoolAttendance = async (
    school: FieldRosterSchool,
    patch: Partial<Pick<SchoolAttendanceRecord, 'attendanceStatus' | 'escortTeacherName' | 'documentsVerified' | 'chestCollected' | 'remarks'>>
  ) => {
    const cur = schoolAtt[school.refCode];
    try {
      await setDoc(doc(db, 'schoolAttendance', school.refCode), {
        refCode: school.refCode,
        panchayatName: school.panchayatName,
        schoolName: school.schoolName,
        attendanceStatus: patch.attendanceStatus ?? cur?.attendanceStatus ?? 'pending',
        escortTeacherName: (patch.escortTeacherName ?? cur?.escortTeacherName ?? '').slice(0, 120),
        documentsVerified: patch.documentsVerified ?? cur?.documentsVerified ?? false,
        chestCollected: patch.chestCollected ?? cur?.chestCollected ?? false,
        remarks: (patch.remarks ?? cur?.remarks ?? '').slice(0, 300),
        recordedBy: recordedByLabel.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      showToast(`Saved reporting desk record for ${school.schoolName}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `schoolAttendance/${school.refCode}`);
    }
  };

  const updateParticipantStatus = async (
    p: (typeof allRosterParticipants)[number],
    status: ParticipantAttendanceRecord['status']
  ) => {
    try {
      await setDoc(doc(db, 'participantAttendance', p.id), {
        studentId: p.id,
        refCode: p.refCode,
        panchayatName: p.panchayatName,
        schoolName: p.schoolName,
        fullName: p.fullName,
        chestNumber: p.chestNumber || '',
        groupCode: p.groupCode,
        gender: p.gender,
        status,
        recordedBy: recordedByLabel.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      showToast(`${p.fullName} marked ${status.replace('_', ' ')}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `participantAttendance/${p.id}`);
    }
  };

  const selectedFieldEvent = useMemo(
    () => portalConfig.events.find((e) => e.id === fieldForm.eventId) ?? null,
    [portalConfig.events, fieldForm.eventId]
  );

  const isSelectedEventJump = useMemo(
    () => Boolean(selectedFieldEvent && isJumpEventName(selectedFieldEvent.name, selectedFieldEvent.id)),
    [selectedFieldEvent]
  );

  const isSelectedEventYoga = useMemo(
    () => Boolean(selectedFieldEvent && isYogaEventName(selectedFieldEvent.name, selectedFieldEvent.id)),
    [selectedFieldEvent]
  );

  const isSelectedEventGymnastics = useMemo(
    () => Boolean(selectedFieldEvent && isGymnasticsEventName(selectedFieldEvent.name, selectedFieldEvent.id)),
    [selectedFieldEvent]
  );

  const jumpEventsQuickList = useMemo(
    () => portalConfig.events.filter((e) => e.active && isJumpEventName(e.name, e.id)),
    [portalConfig.events]
  );

  const yogaEventsQuickList = useMemo(
    () => portalConfig.events.filter((e) => e.active && isYogaEventName(e.name, e.id)),
    [portalConfig.events]
  );

  const gymnasticsEventsQuickList = useMemo(
    () => portalConfig.events.filter((e) => e.active && isGymnasticsEventName(e.name, e.id)),
    [portalConfig.events]
  );

  // Merge registered roster entrants + any manually logged fieldEntries for the active Long/High Jump, Yoga, or Gymnastics category
  const jumpSheetRows = useMemo(() => {
    if (!selectedFieldEvent || (!isSelectedEventJump && !isSelectedEventYoga && !isSelectedEventGymnastics)) return [];
    const matchingEntries = fieldEntries.filter(
      (f) =>
        f.eventId === selectedFieldEvent.id &&
        f.groupCode === fieldForm.groupCode &&
        f.gender === fieldForm.gender
    );
    const seenKeys = new Set<string>();
    const rows: Array<{
      rowKey: string;
      studentId: string;
      chestNumber: string;
      fullName: string;
      schoolName: string;
      panchayatName: string;
      existingEntry?: FieldEntryRecord;
    }> = [];

    const rosterEntrants = allRosterParticipants.filter(
      (p) =>
        p.groupCode === fieldForm.groupCode &&
        p.gender === fieldForm.gender &&
        p.eventIds.includes(selectedFieldEvent.id)
    );

    rosterEntrants.forEach((p) => {
      const cleanChest = p.chestNumber.trim().toUpperCase();
      const cleanName = p.fullName.trim().toLowerCase();
      const matched = matchingEntries.find(
        (e) =>
          (cleanChest && e.chestNumber.trim().toUpperCase() === cleanChest) ||
          e.studentName.trim().toLowerCase() === cleanName
      );
      const rowKey = `${selectedFieldEvent.id}_${fieldForm.gender}_${p.id}`;
      seenKeys.add(matched ? matched.id : cleanChest || cleanName);
      rows.push({
        rowKey,
        studentId: p.id,
        chestNumber: p.chestNumber,
        fullName: p.fullName,
        schoolName: p.schoolName,
        panchayatName: p.panchayatName,
        existingEntry: matched,
      });
    });

    matchingEntries.forEach((e) => {
      const altKey = e.chestNumber.trim().toUpperCase() || e.studentName.trim().toLowerCase();
      if (seenKeys.has(e.id) || seenKeys.has(altKey)) return;
      rows.push({
        rowKey: `${selectedFieldEvent.id}_${fieldForm.gender}_${e.id}`,
        studentId: e.id,
        chestNumber: e.chestNumber,
        fullName: e.studentName,
        schoolName: e.schoolName,
        panchayatName: e.panchayatName,
        existingEntry: e,
      });
    });

    const cmpStr = (x?: string, y?: string) =>
      (x || '').trim().localeCompare((y || '').trim(), undefined, { numeric: true, sensitivity: 'base' });
    const cmpChest = (x?: string, y?: string) => {
      const xHas = Boolean(x?.trim());
      const yHas = Boolean(y?.trim());
      if (xHas && yHas) return cmpStr(x, y);
      if (xHas) return -1;
      if (yHas) return 1;
      return 0;
    };

    rows.sort((a, b) => {
      if (sheetSortOrder === 'name_alpha') {
        return cmpStr(a.fullName, b.fullName) || cmpStr(a.panchayatName, b.panchayatName) || cmpChest(a.chestNumber, b.chestNumber);
      }
      if (sheetSortOrder === 'school_alpha') {
        return cmpStr(a.schoolName, b.schoolName) || cmpStr(a.fullName, b.fullName) || cmpStr(a.panchayatName, b.panchayatName);
      }
      if (sheetSortOrder === 'chest_asc') {
        return cmpChest(a.chestNumber, b.chestNumber) || cmpStr(a.panchayatName, b.panchayatName) || cmpStr(a.fullName, b.fullName);
      }
      // Default: Gram Panchayat alphabetical order (A–Z)
      return (
        cmpStr(a.panchayatName, b.panchayatName) ||
        cmpStr(a.fullName, b.fullName) ||
        cmpStr(a.schoolName, b.schoolName) ||
        cmpChest(a.chestNumber, b.chestNumber)
      );
    });

    return rows;
  }, [selectedFieldEvent, isSelectedEventJump, isSelectedEventYoga, isSelectedEventGymnastics, fieldEntries, allRosterParticipants, fieldForm.groupCode, fieldForm.gender, sheetSortOrder]);

  const activeSlotCount = isSelectedEventYoga ? 5 : isSelectedEventGymnastics ? 7 : jumpAttemptCount;

  const getJumpRowDraft = (rowKey: string, existing?: FieldEntryRecord) => {
    const draft = jumpDrafts[rowKey];
    if (draft) {
      return {
        ...draft,
        attempts: padAttemptsArray(draft.attempts, activeSlotCount),
      };
    }
    return {
      attempts: padAttemptsArray(existing?.attempts, activeSlotCount),
      outcome: existing?.outcome ?? ('participated' as FieldOutcome),
      remarks: existing?.remarks ?? '',
      dirty: false,
    };
  };

  const updateJumpAttemptCell = (
    rowKey: string,
    existing: FieldEntryRecord | undefined,
    attemptIdx: number,
    value: string
  ) => {
    const nextVal = isSelectedEventYoga
      ? sanitizeYogaMarkInput(value)
      : isSelectedEventGymnastics
      ? sanitizeDecimalScoreInput(value, GYMNASTICS_SCORE_FIELDS[attemptIdx]?.max ?? 10)
      : value.slice(0, 24);
    setJumpDrafts((prev) => {
      const base = prev[rowKey] ?? {
        attempts: padAttemptsArray(existing?.attempts, 8),
        outcome: existing?.outcome ?? ('participated' as FieldOutcome),
        remarks: existing?.remarks ?? '',
      };
      const nextAttempts = padAttemptsArray(base.attempts, 8);
      nextAttempts[attemptIdx] = nextVal;
      // Auto-sync Total D (index 3) and Total E (index 6) when component fields change in Gymnastics
      if (isSelectedEventGymnastics) {
        if (attemptIdx === 0 || attemptIdx === 1 || attemptIdx === 2) {
          const ev = parseDecimalScore(nextAttempts[0] || '', 7.8);
          const egr = parseDecimalScore(nextAttempts[1] || '', 2.0);
          const bonus = parseDecimalScore(nextAttempts[2] || '', 0.2);
          if (ev !== null || egr !== null || bonus !== null) {
            const dSum = Math.min(10, Math.round(((ev ?? 0) + (egr ?? 0) + (bonus ?? 0)) * 100) / 100);
            nextAttempts[3] = dSum.toFixed(2);
          }
        }
        if (attemptIdx === 4 || attemptIdx === 5) {
          const bVal = parseDecimalScore(nextAttempts[4] || '', 10.0);
          const dVal = parseDecimalScore(nextAttempts[5] || '', 10.0);
          if (bVal !== null || dVal !== null) {
            const eSum = Math.max(0, Math.min(10, Math.round(((bVal ?? 0) - (dVal ?? 0)) * 100) / 100));
            nextAttempts[6] = eSum.toFixed(2);
          }
        }
      }
      return {
        ...prev,
        [rowKey]: { ...base, attempts: nextAttempts, dirty: true },
      };
    });
  };

  const updateJumpOutcome = (rowKey: string, existing: FieldEntryRecord | undefined, outcome: FieldOutcome) => {
    setJumpDrafts((prev) => {
      const base = prev[rowKey] ?? {
        attempts: padAttemptsArray(existing?.attempts, 8),
        outcome: existing?.outcome ?? ('participated' as FieldOutcome),
        remarks: existing?.remarks ?? '',
      };
      return {
        ...prev,
        [rowKey]: { ...base, outcome, dirty: true },
      };
    });
  };

  const handleAutoRankJumpers = () => {
    if (jumpSheetRows.length === 0) return;
    const ranked = jumpSheetRows
      .map((row) => {
        const d = getJumpRowDraft(row.rowKey, row.existingEntry);
        if (isSelectedEventYoga) {
          const { totalScore, enteredCount } = computeYogaTotal(d.attempts);
          return { row, metric: enteredCount > 0 ? totalScore : -1 };
        }
        if (isSelectedEventGymnastics) {
          const { finalScore, enteredCount } = computeGymnasticsTotals(d.attempts);
          return { row, metric: enteredCount > 0 ? finalScore : -1 };
        }
        const { bestMeters } = computeBestJump(d.attempts);
        return { row, metric: bestMeters };
      })
      .filter((x) => x.metric > 0)
      .sort((a, b) => b.metric - a.metric);

    if (ranked.length === 0) {
      showToast(
        isSelectedEventYoga
          ? 'Enter Asana marks (0–10 per Asana, max 50 total) first to auto-rank top 3.'
          : isSelectedEventGymnastics
          ? 'Enter Gymnastics D-Score & E-Score marks (max 20 total) first to auto-rank top 3.'
          : 'Enter numeric jump distances first (e.g. 3.45 or 3.45m) to auto-rank top 3.'
      );
      return;
    }

    const places: FieldOutcome[] = ['1st', '2nd', '3rd'];
    setJumpDrafts((prev) => {
      const next = { ...prev };
      ranked.forEach((item, idx) => {
        const base = next[item.row.rowKey] ?? {
          attempts: padAttemptsArray(item.row.existingEntry?.attempts, 8),
          outcome: item.row.existingEntry?.outcome ?? ('participated' as FieldOutcome),
          remarks: item.row.existingEntry?.remarks ?? '',
        };
        next[item.row.rowKey] = {
          ...base,
          outcome: idx < 3 ? places[idx] : 'participated',
          dirty: true,
        };
      });
      return next;
    });
    showToast(
      isSelectedEventYoga
        ? 'Top 3 Yoga participants ranked automatically from Total Marks (/ 50). Click Save All Marks to store.'
        : isSelectedEventGymnastics
        ? 'Top 3 Gymnastics participants ranked automatically from Final Score (/ 20). Click Save All Marks to store.'
        : 'Top 3 jumpers ranked automatically from best jump distance. Click Save All Marks to store.'
    );
  };

  const handleSaveSingleJumpRow = async (row: (typeof jumpSheetRows)[number]) => {
    if (!selectedFieldEvent) return;
    const draft = getJumpRowDraft(row.rowKey, row.existingEntry);
    const cleanedAttempts = draft.attempts.slice(0, activeSlotCount).map((a) => a.trim().slice(0, 24));
    const computedSummary = isSelectedEventYoga
      ? computeYogaTotal(cleanedAttempts).totalText
      : isSelectedEventGymnastics
      ? computeGymnasticsTotals(cleanedAttempts).finalText
      : computeBestJump(cleanedAttempts).bestText;
    const basePayload = {
      eventId: selectedFieldEvent.id,
      eventName: selectedFieldEvent.name.slice(0, 100),
      groupCode: fieldForm.groupCode,
      gender: fieldForm.gender,
      round: fieldForm.round.trim().slice(0, 40) || 'Final',
      chestNumber: row.chestNumber.trim().slice(0, 24),
      studentName: row.fullName.trim().slice(0, 120),
      schoolName: row.schoolName.trim().slice(0, 160),
      panchayatName: row.panchayatName.trim().slice(0, 100),
      performance: (computedSummary || row.existingEntry?.performance || '').slice(0, 60),
      attempts: cleanedAttempts,
      outcome: draft.outcome,
      remarks: draft.remarks.trim().slice(0, 300),
      recordedBy: recordedByLabel.slice(0, 120),
      updatedAt: serverTimestamp(),
    };

    try {
      if (row.existingEntry) {
        await updateDoc(doc(db, 'fieldEntries', row.existingEntry.id), basePayload);
      } else {
        const prefix = isSelectedEventYoga ? 'yga' : isSelectedEventGymnastics ? 'gym' : 'jmp';
        const docId = sanitizeDocId(`${prefix}_${selectedFieldEvent.id}_${fieldForm.gender}_${row.studentId}`);
        await setDoc(doc(db, 'fieldEntries', docId), {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }
      setJumpDrafts((prev) => {
        const next = { ...prev };
        delete next[row.rowKey];
        return next;
      });
      showToast(
        isSelectedEventYoga
          ? `Saved Yoga marks for ${row.fullName}${computedSummary ? ` (Total: ${computedSummary})` : ''}.`
          : isSelectedEventGymnastics
          ? `Saved Gymnastics marks for ${row.fullName}${computedSummary ? ` (Final: ${computedSummary})` : ''}.`
          : `Saved ${jumpAttemptCount}-jump marks for ${row.fullName}${computedSummary ? ` (Best: ${computedSummary})` : ''}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'fieldEntries');
    }
  };

  const handleSaveAllJumpRows = async () => {
    if (!selectedFieldEvent || jumpSheetRows.length === 0) return;
    const dirtyRows = jumpSheetRows.filter((row) => jumpDrafts[row.rowKey]?.dirty);
    if (dirtyRows.length === 0) {
      showToast('No unsaved marks to save.');
      return;
    }
    setSavingJumpSheet(true);
    try {
      const batch = writeBatch(db);
      dirtyRows.forEach((row) => {
        const draft = getJumpRowDraft(row.rowKey, row.existingEntry);
        const cleanedAttempts = draft.attempts.slice(0, activeSlotCount).map((a) => a.trim().slice(0, 24));
        const computedSummary = isSelectedEventYoga
          ? computeYogaTotal(cleanedAttempts).totalText
          : isSelectedEventGymnastics
          ? computeGymnasticsTotals(cleanedAttempts).finalText
          : computeBestJump(cleanedAttempts).bestText;
        const basePayload = {
          eventId: selectedFieldEvent.id,
          eventName: selectedFieldEvent.name.slice(0, 100),
          groupCode: fieldForm.groupCode,
          gender: fieldForm.gender,
          round: fieldForm.round.trim().slice(0, 40) || 'Final',
          chestNumber: row.chestNumber.trim().slice(0, 24),
          studentName: row.fullName.trim().slice(0, 120),
          schoolName: row.schoolName.trim().slice(0, 160),
          panchayatName: row.panchayatName.trim().slice(0, 100),
          performance: (computedSummary || row.existingEntry?.performance || '').slice(0, 60),
          attempts: cleanedAttempts,
          outcome: draft.outcome,
          remarks: draft.remarks.trim().slice(0, 300),
          recordedBy: recordedByLabel.slice(0, 120),
          updatedAt: serverTimestamp(),
        };
        if (row.existingEntry) {
          batch.update(doc(db, 'fieldEntries', row.existingEntry.id), basePayload);
        } else {
          const prefix = isSelectedEventYoga ? 'yga' : isSelectedEventGymnastics ? 'gym' : 'jmp';
          const docId = sanitizeDocId(`${prefix}_${selectedFieldEvent.id}_${fieldForm.gender}_${row.studentId}`);
          batch.set(doc(db, 'fieldEntries', docId), {
            ...basePayload,
            createdAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
      setJumpDrafts({});
      showToast(
        isSelectedEventYoga
          ? `Saved Yoga marks for ${dirtyRows.length} participants.`
          : isSelectedEventGymnastics
          ? `Saved Gymnastics marks for ${dirtyRows.length} participants.`
          : `Saved jump distance marks for ${dirtyRows.length} participants.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'fieldEntries');
    } finally {
      setSavingJumpSheet(false);
    }
  };

  const handleDownloadJumpMarkingPdf = async (mode: SheetMode = 'judge', blankOnly = false) => {
    if (!selectedFieldEvent) return;
    setDownloadingJumpPdf(true);
    try {
      const pdfStudents: StudentEntry[] = jumpSheetRows.map((r) => ({
        id: r.studentId,
        registrationId: '',
        refCode: '',
        panchayatId: 'gp-1',
        panchayatName: r.panchayatName,
        schoolName: r.schoolName,
        coordinatorUid: '',
        fullName: r.fullName,
        className: '',
        fatherName: '',
        penId: '',
        dob: '',
        gender: fieldForm.gender,
        groupCode: fieldForm.groupCode,
        eventIds: [selectedFieldEvent.id],
        previousStateParticipations: 0,
        chestNumber: r.chestNumber,
        warnings: [],
      }));
      await generateEventCallResultSheetPdf(selectedFieldEvent.id, fieldForm.gender, pdfStudents, portalConfig, {
        jumpAttempts: jumpAttemptCount,
        fieldEntries,
        fontStyle: pdfFontStyle,
        sheetMode: mode,
        sortOrder: sheetSortOrder,
        blankOnly,
        extraBlankRows: blankOnly ? 10 : 0,
      });
    } finally {
      setDownloadingJumpPdf(false);
    }
  };

  const handleLogFieldEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fieldForm.studentName.trim().length < 2) return;
    const ev = portalConfig.events.find((x) => x.id === fieldForm.eventId);
    const id = sanitizeDocId(`fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const cleanedAttempts = isSelectedEventJump
      ? fieldForm.attempts.slice(0, jumpAttemptCount).map((a) => a.trim().slice(0, 24))
      : isSelectedEventYoga
      ? fieldForm.attempts.slice(0, 5).map((a) => sanitizeYogaMarkInput(a))
      : isSelectedEventGymnastics
      ? fieldForm.attempts.slice(0, 7).map((a, idx) => sanitizeDecimalScoreInput(a, GYMNASTICS_SCORE_FIELDS[idx]?.max ?? 10))
      : [];
    const autoPerformance = isSelectedEventYoga
      ? computeYogaTotal(cleanedAttempts).totalText
      : isSelectedEventGymnastics
      ? computeGymnasticsTotals(cleanedAttempts).finalText
      : computeBestJump(cleanedAttempts).bestText;
    const finalPerformance = (fieldForm.performance.trim() || autoPerformance).slice(0, 60);

    try {
      const payload: Record<string, unknown> = {
        eventId: fieldForm.eventId,
        eventName: (ev?.name || fieldForm.eventId).slice(0, 100),
        groupCode: fieldForm.groupCode,
        gender: fieldForm.gender,
        round: fieldForm.round.trim().slice(0, 40) || 'Final',
        chestNumber: fieldForm.chestNumber.trim().slice(0, 24),
        studentName: fieldForm.studentName.trim().slice(0, 120),
        schoolName: fieldForm.schoolName.trim().slice(0, 160),
        panchayatName: fieldForm.panchayatName.trim().slice(0, 100),
        performance: finalPerformance,
        outcome: fieldForm.outcome,
        remarks: fieldForm.remarks.trim().slice(0, 300),
        recordedBy: recordedByLabel.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if ((isSelectedEventJump || isSelectedEventYoga || isSelectedEventGymnastics) && cleanedAttempts.some((a) => a.length > 0)) {
        payload.attempts = cleanedAttempts;
      }
      await setDoc(doc(db, 'fieldEntries', id), payload);
      setFieldForm((f) => ({
        ...f,
        chestNumber: '',
        studentName: '',
        schoolName: '',
        panchayatName: '',
        performance: '',
        attempts: ['', '', '', '', '', '', '', ''],
        remarks: '',
      }));
      showToast(isSelectedEventYoga ? 'Yoga judge marks saved.' : 'Field judge entry saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `fieldEntries/${id}`);
    }
  };

  const handleChestLookup = (chest: string) => {
    setFieldForm((f) => ({ ...f, chestNumber: chest }));
    const clean = chest.trim().toUpperCase();
    if (!clean) return;
    const matched = allRosterParticipants.find((p) => p.chestNumber.toUpperCase() === clean);
    if (matched) {
      setFieldForm((f) => ({
        ...f,
        chestNumber: chest,
        studentName: matched.fullName,
        schoolName: matched.schoolName,
        panchayatName: matched.panchayatName,
        groupCode: matched.groupCode,
        gender: matched.gender,
      }));
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-16 text-center text-sm text-ink-muted">
        Verifying Ground Staff credentials...
      </div>
    );
  }

  if (!user || !hasAccess) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <div className="bg-white border border-line rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="size-12 rounded-xl bg-saffron-soft border border-saffron/30 flex items-center justify-center shrink-0">
              <ClipboardCheck className="size-6 text-saffron" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-saffron">Sports Day Ground Operations &amp; Certificate Writing Desk</p>
              <h1 className="font-display text-2xl font-extrabold text-ochre-deep">
                Field Operations &amp; Certificate Desk
              </h1>
              <p className="text-sm text-ink-muted">
                Sign in with your assigned Google account (configured by the Circle Admin in Admin Console → Staff &amp; Roles) to access your assigned desk — including the <strong>Certificate Writing Desk</strong> (mark declared winner certificates as written), reporting desk, call room, or field judge entry.
              </p>
            </div>
          </div>

          {!user ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover cursor-pointer"
              >
                <LogIn className="size-4" />
                Sign In with Google (Staff / Admin)
              </button>
              {authError && <p className="text-xs text-red-700">{authError}</p>}
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-saffron-soft border border-saffron/30 space-y-3 text-sm">
              <p className="text-ochre-deep">
                Signed in as <span className="font-mono font-semibold">{user.email}</span>. No ground staff duties are currently enabled for this account. Ask the Circle Admin to grant your role in <strong>Admin Console → Staff &amp; Roles</strong>.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void refreshRoleAccess()}
                  className="px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold cursor-pointer"
                >
                  Re-check Access
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-line">
        <div>
          <p className="text-xs font-semibold text-saffron">
            {isSiOfficial
              ? 'Sub-Inspector of Schools Field Desk'
              : isAdmin
                ? 'Circle Admin Field Desk'
                : `${staffAccess?.roleName} · ${staffAccess?.assignedDesk || 'Ground Operations'}`}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep">Field Operations Desk</h1>
          <p className="text-xs text-ink-muted mt-0.5">Signed in as {recordedByLabel} ({user.email})</p>
        </div>
        <button
          type="button"
          onClick={() => void signOutUser()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
        >
          <LogOut className="size-3.5" />
          Sign Out
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {toast}
        </div>
      )}

      {roster.length === 0 && activeTab !== 'certificates' && (
        <div className="p-4 rounded-xl bg-saffron-soft border border-saffron/30 text-sm text-ochre-deep">
          Field Roster is currently empty. Ask the District Admin to click <strong>Sync Field Roster</strong> inside <strong>Admin Console → Staff &amp; Cert Desk</strong> once submissions are approved.
        </div>
      )}

      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface border border-line rounded-lg">
        {availableTabs.includes('certificates') && (
          <button
            type="button"
            onClick={() => setActiveTab('certificates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'certificates' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Award className="size-3.5" />
            Certificate Writing Desk ({writtenCertCount}/{certificateQueue.length})
          </button>
        )}
        {availableTabs.includes('schools') && (
          <button
            type="button"
            onClick={() => setActiveTab('schools')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'schools' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            School Reporting ({roster.length})
          </button>
        )}
        {availableTabs.includes('participants') && (
          <button
            type="button"
            onClick={() => setActiveTab('participants')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'participants' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Call-Room Attendance ({allRosterParticipants.length})
          </button>
        )}
        {availableTabs.includes('field') && (
          <button
            type="button"
            onClick={() => setActiveTab('field')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'field' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Field Judge Entries ({fieldEntries.length})
          </button>
        )}
      </div>

      {/* Tab 0: Certificate Writing Desk (Strict Mark-Written-Only for Declared Results) */}
      {activeTab === 'certificates' && (
        <div className="space-y-5">
          <div className="bg-saffron-soft border border-saffron/30 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
                <Award className="size-4" />
                Certificate Writing Desk · Read-Only Results, Mark Written Only
              </div>
              <h2 className="font-display text-xl font-extrabold text-ochre-deep">
                Declared Winners Certificate Writing Checklist
              </h2>
              <p className="text-xs text-ink-muted max-w-2xl">
                Only results declared and published by the Circle Admin appear below. Use the button next to each winner to mark whether their physical certificate has been written. Winner names and results cannot be modified from this desk.
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0 bg-white border border-line rounded-lg px-4 py-3">
              <div>
                <p className="text-[11px] font-semibold text-ink-muted uppercase">Written</p>
                <p className="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
                  {writtenCertCount}
                </p>
              </div>
              <div className="h-8 w-px bg-line" />
              <div>
                <p className="text-[11px] font-semibold text-ink-muted uppercase">Pending</p>
                <p className="font-mono text-2xl font-extrabold text-saffron tabular-nums">
                  {certificateQueue.length - writtenCertCount}
                </p>
              </div>
              <div className="h-8 w-px bg-line" />
              <div>
                <p className="text-[11px] font-semibold text-ink-muted uppercase">Total</p>
                <p className="font-mono text-2xl font-extrabold text-ochre-deep tabular-nums">
                  {certificateQueue.length}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={certSearch}
                onChange={(e) => setCertSearch(e.target.value)}
                placeholder="Search winner, event, school, chest no..."
                className="w-full sm:w-64 px-3.5 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
              />
              <select
                value={certGroupFilter}
                onChange={(e) => setCertGroupFilter(e.target.value as 'ALL' | GroupCode)}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="ALL">All Groups</option>
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>
              <select
                value={certGenderFilter}
                onChange={(e) => setCertGenderFilter(e.target.value as 'ALL' | Gender)}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
              <select
                value={certWrittenFilter}
                onChange={(e) => setCertWrittenFilter(e.target.value as 'ALL' | 'PENDING' | 'WRITTEN')}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending to Write</option>
                <option value="WRITTEN">Already Written</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={filteredCertificates.length === 0 || certBusyKey === '__BULK_PDF__'}
                onClick={async () => {
                  if (filteredCertificates.length === 0) return;
                  setCertBusyKey('__BULK_PDF__');
                  try {
                    await generateWinnerCertificatesPdf(
                      filteredCertificates.map((c) => ({
                        studentName: c.winner.studentName,
                        schoolName: c.winner.schoolName,
                        panchayatName: c.winner.panchayatName,
                        groupLabel: `Group ${c.groupCode} (${c.gender})`,
                        groupCode: c.groupCode,
                        gender: c.gender,
                        place: c.place,
                        eventName: c.eventName,
                        eventId: c.eventId,
                        chestNumber: c.winner.chestNumber,
                        performance: c.winner.performance,
                      })),
                      buildDefaultCertOptions(portalConfig),
                      `DPSC-North-24-Parganas-Certificates-${filteredCertificates.length}Winners.pdf`
                    );
                    showToast(`Generated ${filteredCertificates.length} Certificates of Honour PDF.`);
                    const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
                    if (actor) {
                      void recordActivityLog({
                        actor,
                        actionType: 'certificate_generated',
                        title: `Generated ${filteredCertificates.length} Winner Certificate${filteredCertificates.length === 1 ? '' : 's'} PDF (Certificate Desk)`,
                        details: `Bulk certificate PDF exported from Certificate Writing Desk (${filteredCertificates.length} winners).`,
                      });
                    }
                  } finally {
                    setCertBusyKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
              >
                <Award className="size-3.5" />
                {certBusyKey === '__BULK_PDF__'
                  ? 'Generating PDF...'
                  : `Auto-Generate Certificates PDF (${filteredCertificates.length})`}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'DPSC-North-24-Parganas-2026-Certificate-Writing-Register.csv',
                    ['Group', 'Gender', 'Event', 'Position', 'Chest No.', 'Winner Name', 'School Name', 'Sub-Division', 'Performance', 'Certificate Written', 'Marked By'],
                    filteredCertificates.map((c) => [
                      `Group ${c.groupCode}`,
                      c.gender,
                      c.eventName,
                      c.place,
                      c.winner.chestNumber || '',
                      c.winner.studentName,
                      c.winner.schoolName,
                      c.winner.panchayatName || '',
                      c.winner.performance || '',
                      c.written ? 'WRITTEN' : 'PENDING',
                      c.writtenBy || '',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
              >
                <Download className="size-3.5" />
                Export Register CSV
              </button>
            </div>
          </div>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            {certificateQueue.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Award className="size-8 text-saffron mx-auto opacity-75" />
                <p className="font-display font-bold text-base text-ochre-deep">
                  No Declared Results Available Yet
                </p>
                <p className="text-xs text-ink-muted max-w-md mx-auto">
                  As soon as the Circle Admin enters and publishes the 1st, 2nd, and 3rd place winners for any event, their certificate records will appear here automatically in real time.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3 px-4">Event &amp; Category</th>
                      <th className="py-3 px-4">Position</th>
                      <th className="py-3 px-4">Winner Name (For Certificate)</th>
                      <th className="py-3 px-4">School &amp; Sub-Division</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Mark Written</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredCertificates.map((item) => (
                      <tr
                        key={item.certKey}
                        className={item.written ? 'bg-emerald-50/40' : 'hover:bg-saffron-soft/30'}
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-ink">{item.eventName}</p>
                          <p className="text-xs text-ink-muted">
                            Group {item.groupCode} · {item.gender}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono text-xs font-extrabold text-ochre-deep">
                            {item.place} Place
                          </span>
                          {item.winner.performance && (
                            <span className="block font-mono text-[11px] text-ink-muted">
                              {item.winner.performance}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-ink">{item.winner.studentName}</p>
                          <p className="font-mono text-xs text-saffron font-semibold">
                            Chest: {item.winner.chestNumber || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium text-ink">{item.winner.schoolName || '—'}</p>
                          {item.winner.panchayatName && (
                            <p className="text-ink-muted">{item.winner.panchayatName}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {item.written ? (
                            <div>
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                <CheckCircle2 className="size-3.5" />
                                Written
                              </span>
                              <p className="text-[11px] text-ink-muted mt-0.5">
                                By {item.writtenBy} {item.updatedAt ? `· ${formatTimestamp(item.updatedAt)}` : ''}
                              </p>
                            </div>
                          ) : (
                            <span className="font-semibold text-amber-700">Pending</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={certBusyKey === `pdf_${item.certKey}`}
                              onClick={async () => {
                                setCertBusyKey(`pdf_${item.certKey}`);
                                try {
                                  await generateSingleCertificatePdf(
                                    {
                                      studentName: item.winner.studentName,
                                      schoolName: item.winner.schoolName,
                                      panchayatName: item.winner.panchayatName,
                                      groupLabel: `Group ${item.groupCode} (${item.gender})`,
                                      groupCode: item.groupCode,
                                      gender: item.gender,
                                      place: item.place,
                                      eventName: item.eventName,
                                      eventId: item.eventId,
                                      chestNumber: item.winner.chestNumber,
                                      performance: item.winner.performance,
                                    },
                                    buildDefaultCertOptions(portalConfig)
                                  );
                                  const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
                                  if (actor) {
                                    const certNo = buildUniqueCertificateNumber(
                                      {
                                        studentName: item.winner.studentName,
                                        schoolName: item.winner.schoolName,
                                        panchayatName: item.winner.panchayatName,
                                        groupLabel: `Group ${item.groupCode} (${item.gender})`,
                                        groupCode: item.groupCode,
                                        gender: item.gender,
                                        place: item.place,
                                        eventName: item.eventName,
                                        eventId: item.eventId,
                                        chestNumber: item.winner.chestNumber,
                                        performance: item.winner.performance,
                                      },
                                      false
                                    );
                                    void recordActivityLog({
                                      actor,
                                      actionType: 'certificate_generated',
                                      title: `Generated Winner Certificate (${item.place} Place)`,
                                      details: `${item.winner.studentName} (${item.winner.schoolName || 'School'}) — Group ${item.groupCode} ${item.gender} ${item.eventName}.`,
                                      panchayatName: item.winner.panchayatName,
                                      refCode: certNo,
                                    });
                                  }
                                } finally {
                                  setCertBusyKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-semibold hover:bg-surface disabled:opacity-50 cursor-pointer"
                              title="Download Certificate of Honour PDF"
                            >
                              <Download className="size-3.5" />
                              Cert PDF
                            </button>
                            <button
                              type="button"
                              disabled={certBusyKey === item.certKey}
                              onClick={() => void toggleCertificateWritten(item, !item.written)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                                item.written
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-saffron text-white hover:bg-saffron-hover'
                              }`}
                            >
                              <CheckCircle2 className="size-3.5" />
                              {item.written ? 'Written ✓ (Undo)' : 'Mark Written'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Schools Reporting */}
      {activeTab === 'schools' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={schoolSearch}
              onChange={(e) => setSchoolSearch(e.target.value)}
              placeholder="Search school, ref code, or sub-division..."
              className="w-full sm:w-80 px-3.5 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
            />
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'DPSC-North-24-Parganas-School-Attendance.csv',
                  ['Ref Code', 'Sub-Division', 'School Name', 'Status', 'Docs Verified', 'Chest Collected', 'Recorded By'],
                  roster.map((s) => {
                    const a = schoolAtt[s.refCode];
                    return [s.refCode, s.panchayatName, s.schoolName, a?.attendanceStatus ?? 'pending', a?.documentsVerified ? 'Yes' : 'No', a?.chestCollected ? 'Yes' : 'No', a?.recordedBy ?? ''];
                  })
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              <Download className="size-3.5" />
              Export CSV
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {roster
              .filter((s) =>
                `${s.schoolName} ${s.panchayatName} ${s.refCode}`.toLowerCase().includes(schoolSearch.trim().toLowerCase())
              )
              .map((school) => {
                const a = schoolAtt[school.refCode];
                const st = a?.attendanceStatus ?? 'pending';
                return (
                  <div key={school.refCode} className="bg-white border border-line rounded-xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs font-bold text-saffron">
                          {school.refCode} · {school.panchayatName}
                        </p>
                        <h3 className="font-display font-bold text-base text-ink">{school.schoolName}</h3>
                        <p className="text-xs text-ink-muted">{school.students.length} Competitors in Roster</p>
                      </div>
                      <span className="text-xs font-semibold text-ochre-deep capitalize">{st}</span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(['present', 'pending', 'absent'] as const).map((nextStatus) => (
                        <button
                          key={nextStatus}
                          type="button"
                          onClick={() => void updateSchoolAttendance(school, { attendanceStatus: nextStatus })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize cursor-pointer ${
                            st === nextStatus
                              ? 'bg-saffron text-white border-saffron'
                              : 'bg-white text-ink border-line hover:bg-surface'
                          }`}
                        >
                          {nextStatus}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1 text-xs text-ink">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(a?.documentsVerified)}
                          onChange={(e) => void updateSchoolAttendance(school, { documentsVerified: e.target.checked })}
                          className="accent-saffron"
                        />
                        Documents Verified
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(a?.chestCollected)}
                          onChange={(e) => void updateSchoolAttendance(school, { chestCollected: e.target.checked })}
                          className="accent-saffron"
                        />
                        Chest Bibs Collected
                      </label>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Tab 2: Participants Call-Room Attendance */}
      {activeTab === 'participants' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={partSearch}
              onChange={(e) => setPartSearch(e.target.value)}
              placeholder="Search chest no., name, school, or sub-division..."
              className="w-full sm:w-72 px-3.5 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
            />
            <select
              value={partGroup}
              onChange={(e) => setPartGroup(e.target.value as 'ALL' | GroupCode)}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">All Groups</option>
              <option value="A">Group A</option>
              <option value="B">Group B</option>
              <option value="C">Group C</option>
            </select>
            <select
              value={partGender}
              onChange={(e) => setPartGender(e.target.value as 'ALL' | Gender)}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">Boys &amp; Girls</option>
              <option value="Boys">Boys</option>
              <option value="Girls">Girls</option>
            </select>
          </div>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                    <th className="py-3 px-4">Chest / Participant</th>
                    <th className="py-3 px-4">School &amp; Sub-Division</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Mark Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredParticipants.map((p) => {
                    const cur = partAtt[p.id]?.status ?? 'pending';
                    return (
                      <tr key={p.id}>
                        <td className="py-3 px-4">
                          <span className="font-mono text-xs font-bold text-saffron mr-2">
                            {p.chestNumber || '—'}
                          </span>
                          <span className="font-semibold text-ink">{p.fullName}</span>
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">
                          {p.schoolName} · {p.panchayatName}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          Group {p.groupCode} · {p.gender}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {(['present', 'call_room', 'absent', 'pending'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void updateParticipantStatus(p, st)}
                                className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                                  cur === st
                                    ? 'bg-saffron text-white border-saffron'
                                    : 'bg-white text-ink-muted border-line hover:text-ink'
                                }`}
                              >
                                {st === 'call_room' ? 'Call Room' : st.charAt(0).toUpperCase() + st.slice(1)}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Field Event Data Entry, Long/High Jump, WBBPE Yoga (50 Marks) & Gymnastics (20 Marks) Judge Sheets */}
      {activeTab === 'field' && (
        <div className="space-y-6">
          {/* Quick Shortcut Bar to Open Long/High Jump, WBBPE Yoga & Gymnastics Judge Marking Sheets */}
          {(jumpEventsQuickList.length > 0 || yogaEventsQuickList.length > 0 || gymnasticsEventsQuickList.length > 0) && (
            <div className="bg-saffron-soft border border-saffron/30 rounded-xl p-4 space-y-3">
              {jumpEventsQuickList.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep uppercase tracking-wide">
                      <Ruler className="size-4 text-saffron" />
                      Long Jump &amp; High Jump — 6 to 8 Jump Distance Judge Marking Sheets
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-ink-muted">Jump Entries per Participant:</span>
                      {([6, 7, 8] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setJumpAttemptCount(cnt)}
                          className={`px-2.5 py-1 rounded-md font-mono font-bold border cursor-pointer ${
                            jumpAttemptCount === cnt
                              ? 'bg-ochre-deep text-white border-ochre-deep'
                              : 'bg-white text-ochre-deep border-line hover:border-saffron'
                          }`}
                        >
                          {cnt} Jumps
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {jumpEventsQuickList.map((ev) => {
                      const active = fieldForm.eventId === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            setFieldForm((f) => ({
                              ...f,
                              groupCode: ev.groupCode,
                              eventId: ev.id,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-saffron text-white border-saffron'
                              : 'bg-white text-ochre-deep border-line hover:border-saffron'
                          }`}
                        >
                          Group {ev.groupCode} · {ev.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {yogaEventsQuickList.length > 0 && (
                <div className="space-y-2 pt-2.5 border-t border-saffron/20">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-blue-950 uppercase tracking-wide">
                    <Award className="size-4 text-blue-700" />
                    WBBPE Yoga Judge Marking Sheets — 5 Asanas × 10 Marks (Ap/Po/Re/Rt · Total Max 50)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {yogaEventsQuickList.map((ev) => {
                      const active = fieldForm.eventId === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            setFieldForm((f) => ({
                              ...f,
                              groupCode: ev.groupCode,
                              eventId: ev.id,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-900 text-white border-blue-900'
                              : 'bg-white text-blue-950 border-line hover:border-blue-700'
                          }`}
                        >
                          Group {ev.groupCode} · {ev.name} ({ev.nameBn})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {gymnasticsEventsQuickList.length > 0 && (
                <div className="space-y-2 pt-2.5 border-t border-saffron/20">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-950 uppercase tracking-wide">
                    <Award className="size-4 text-emerald-700" />
                    WBBPE Gymnastics Judge Marking Sheets — D-Score (10.00) + E-Score (10.00) = Final Score (Max 20)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {gymnasticsEventsQuickList.map((ev) => {
                      const active = fieldForm.eventId === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            setFieldForm((f) => ({
                              ...f,
                              groupCode: ev.groupCode,
                              eventId: ev.id,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-800 text-white border-emerald-800'
                              : 'bg-white text-emerald-950 border-line hover:border-emerald-700'
                          }`}
                        >
                          Group {ev.groupCode} · {ev.name} ({ev.nameBn})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dedicated Long/High Jump, WBBPE Yoga OR WBBPE Gymnastics Judge Marking Sheet */}
          {(isSelectedEventJump || isSelectedEventYoga || isSelectedEventGymnastics) && selectedFieldEvent && (
            <div className="bg-white border-2 border-saffron/40 rounded-xl overflow-hidden space-y-0">
              <div className="p-5 bg-surface border-b border-line flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-saffron uppercase tracking-wide">
                    {isSelectedEventYoga
                      ? 'WBBPE Yoga Judge Marking Sheet · 5 Asanas × 10 Marks (Ap[2] + Po[4] + Re[2] + Rt[2]) = Max 50 Marks'
                      : isSelectedEventGymnastics
                      ? 'WBBPE Gymnastics Judge Marking Sheet · D-Score (Max 10.00) + E-Score (Max 10.00) = Max 20.00'
                      : `${
                          isHighJumpEventName(selectedFieldEvent.name, selectedFieldEvent.id)
                            ? 'High Jump Judge Marking Sheet'
                            : 'Long Jump Judge Marking Sheet'
                        } · ${jumpAttemptCount} Jump Distance Entries per Participant`}
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-ochre-deep">
                    Group {fieldForm.groupCode} ({fieldForm.gender}) — {selectedFieldEvent.name}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {isSelectedEventYoga ? (
                      <>
                        Enter total score out of <strong>10</strong> for each Asana (<strong>ASANA 1 &amp; 2 Grp 1</strong>, <strong>ASANA 3 Grp 2</strong>, <strong>ASANA 4 Grp 3</strong>, and <strong>ASANA 5 Choice</strong>). Printed PDF includes full Ap / Po / Re / Rt / T grid and official WBBPE rules.
                      </>
                    ) : isSelectedEventGymnastics ? (
                      <>
                        Enter <strong>D-Score</strong> (E.V. max 7.80, EGR I–IV max 2.00, Bonus max 0.20) &amp; <strong>E-Score</strong> (Base max 10.00 minus Deductions). Total D, Total E, and Final Score (/ 20) calculate automatically. Printed PDF includes the full 18-column WBBPE Gymnastics sheet &amp; rules.
                      </>
                    ) : (
                      <>
                        Enter each participant&apos;s jump distance / height (e.g. <span className="font-mono">3.45m</span>, <span className="font-mono">125cm</span>, or <span className="font-mono">X</span> for foul) across Jump 1 to Jump {jumpAttemptCount}. Best distance updates automatically.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={fieldForm.gender}
                    onChange={(e) => setFieldForm((f) => ({ ...f, gender: e.target.value as Gender }))}
                    className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                  >
                    <option value="Boys">Boys</option>
                    <option value="Girls">Girls</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAutoRankJumpers}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:bg-saffron-soft cursor-pointer"
                  >
                    <Trophy className="size-3.5 text-saffron" />
                    Auto-Rank Top 3
                  </button>
                  <button
                    type="button"
                    disabled={savingJumpSheet}
                    onClick={() => void handleSaveAllJumpRows()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="size-3.5" />
                    {savingJumpSheet ? 'Saving...' : 'Save All Marks'}
                  </button>
                  <select
                    value={sheetSortOrder}
                    onChange={(e) => setSheetSortOrder(e.target.value as ParticipantSortOrder)}
                    aria-label="Participant Arrangement"
                    title="Arrange participants on sheet and PDF"
                    className="px-2.5 py-2 rounded-lg border border-saffron/50 bg-saffron-soft/30 text-xs font-semibold text-ochre-deep"
                  >
                    {PARTICIPANT_SORT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        Arrange: {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                  <select
                    value={pdfFontStyle}
                    onChange={(e) => setPdfFontStyle(e.target.value as PdfFontStyle)}
                    aria-label="PDF Font Style"
                    title="Choose PDF Font Style"
                    className="px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                  >
                    {PDF_FONT_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        Font: {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={downloadingJumpPdf}
                    onClick={() => void handleDownloadJumpMarkingPdf('judge')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="size-3.5" />
                    {downloadingJumpPdf
                      ? 'Generating PDF...'
                      : isSelectedEventYoga
                      ? 'Download Yoga Marking PDF'
                      : isSelectedEventGymnastics
                      ? 'Download Gymnastics Marking PDF'
                      : 'Download Marking PDF'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingJumpPdf}
                    onClick={() => void handleDownloadJumpMarkingPdf('call')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-bold hover:bg-saffron-soft disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="size-3.5 text-saffron" />
                    Call Sheet PDF
                  </button>
                  <button
                    type="button"
                    disabled={downloadingJumpPdf}
                    onClick={() => void handleDownloadJumpMarkingPdf('judge', true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="size-3.5 text-ink-muted" />
                    Blank PDF
                  </button>
                </div>
              </div>

              {jumpSheetRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted space-y-1">
                  <p className="font-semibold text-ochre-deep text-sm">
                    No synced roster participants found for Group {fieldForm.groupCode} {fieldForm.gender} — {selectedFieldEvent.name}.
                  </p>
                  <p>
                    Sync the Field Roster from Admin Console → Staff &amp; Roles, or add any walk-in participant directly using the form below.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface/80 border-b border-line text-ochre-deep font-bold">
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3 min-w-[175px]">Bib &amp; Competitor</th>
                        {isSelectedEventYoga
                          ? YOGA_ASAN_FIELDS.map((col, idx) => (
                              <th key={idx} className={`py-2.5 px-2 text-center min-w-[105px] ${col.headerClass}`}>
                                {col.label}
                                <span className="block text-[10px] font-normal opacity-80">
                                  {col.sub}
                                </span>
                              </th>
                            ))
                          : isSelectedEventGymnastics
                          ? GYMNASTICS_SCORE_FIELDS.map((col, idx) => (
                              <th key={idx} className={`py-2.5 px-2 text-center min-w-[82px] ${col.headerClass}`}>
                                {col.label}
                                <span className="block text-[10px] font-normal opacity-80">
                                  {col.sub}
                                </span>
                              </th>
                            ))
                          : Array.from({ length: jumpAttemptCount }, (_, idx) => (
                              <th key={idx} className="py-2.5 px-2 text-center min-w-[78px]">
                                Jump {idx + 1}
                                <span className="block text-[10px] font-normal text-ink-muted">
                                  {isHighJumpEventName(selectedFieldEvent.name, selectedFieldEvent.id) ? 'Ht / Dist' : 'Dist (m/cm)'}
                                </span>
                              </th>
                            ))}
                        <th className="py-2.5 px-3 text-center min-w-[96px]">
                          {isSelectedEventYoga
                            ? 'TOTAL (/50)'
                            : isSelectedEventGymnastics
                            ? 'FINAL (/20)'
                            : 'Best'}
                        </th>
                        <th className="py-2.5 px-2 min-w-[115px]">Position</th>
                        <th className="py-2.5 px-3 text-right">Save</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {jumpSheetRows.map((row, rIdx) => {
                        const draft = getJumpRowDraft(row.rowKey, row.existingEntry);
                        const summaryText = isSelectedEventYoga
                          ? computeYogaTotal(draft.attempts).totalText
                          : isSelectedEventGymnastics
                          ? computeGymnasticsTotals(draft.attempts).finalText
                          : computeBestJump(draft.attempts).bestText;
                        const isDirty = Boolean(jumpDrafts[row.rowKey]?.dirty);
                        return (
                          <tr key={row.rowKey} className={isDirty ? 'bg-saffron-soft/40' : 'hover:bg-surface/40'}>
                            <td className="py-2.5 px-3 font-mono text-ink-muted">{rIdx + 1}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-saffron mr-1.5">{row.chestNumber || '—'}</span>
                              <span className="font-semibold text-ink">{row.fullName}</span>
                              <span className="block text-[11px] text-ink-muted truncate max-w-[200px]">
                                {row.schoolName} {row.panchayatName ? `(${row.panchayatName})` : ''}
                              </span>
                            </td>
                            {Array.from({ length: activeSlotCount }, (_, idx) => (
                              <td key={idx} className="py-2 px-1.5">
                                <input
                                  type="text"
                                  inputMode={isSelectedEventYoga || isSelectedEventGymnastics ? 'decimal' : 'text'}
                                  value={draft.attempts[idx] || ''}
                                  onChange={(e) => updateJumpAttemptCell(row.rowKey, row.existingEntry, idx, e.target.value)}
                                  placeholder={
                                    isSelectedEventYoga
                                      ? '0 - 10'
                                      : isSelectedEventGymnastics
                                      ? `0-${GYMNASTICS_SCORE_FIELDS[idx]?.max ?? 10}`
                                      : isHighJumpEventName(selectedFieldEvent.name, selectedFieldEvent.id)
                                      ? '1.15m'
                                      : '3.40m'
                                  }
                                  className={`w-full px-2 py-1.5 rounded border border-line text-center font-mono text-xs focus:outline-none focus:border-saffron ${
                                    isSelectedEventGymnastics && (idx === 3 || idx === 6)
                                      ? 'bg-slate-50 font-bold text-slate-900'
                                      : 'bg-white'
                                  }`}
                                />
                              </td>
                            ))}
                            <td className="py-2.5 px-3 text-center font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                              {summaryText || row.existingEntry?.performance || '—'}
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={draft.outcome}
                                onChange={(e) => updateJumpOutcome(row.rowKey, row.existingEntry, e.target.value as FieldOutcome)}
                                className="w-full px-2 py-1.5 rounded border border-line bg-white text-xs font-semibold text-ochre-deep"
                              >
                                {OUTCOME_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleSaveSingleJumpRow(row)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                                  isDirty
                                    ? 'bg-saffron text-white hover:bg-saffron-hover'
                                    : 'border border-line bg-white text-ochre-deep hover:bg-surface'
                                }`}
                              >
                                <Save className="size-3" />
                                Save
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Official WBBPE Rules Reference printed right below Yoga & Gymnastics Marking Sheets */}
              {(isSelectedEventYoga || isSelectedEventGymnastics) && (
                <div className="border-t border-line bg-slate-50/85 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px] text-slate-700">
                  {(isSelectedEventYoga ? WBBPE_YOGA_RULES_COLUMNS : WBBPE_GYMNASTICS_RULES_COLUMNS).map((col) => (
                    <div key={col.title} className="space-y-1.5">
                      <h4 className="font-bold text-slate-900 underline underline-offset-2">{col.title}</h4>
                      <ul className={`space-y-1 pl-4 ${isSelectedEventYoga ? 'list-disc' : 'list-[square]'}`}>
                        {col.items.map((item, i) => (
                          <li key={i} className={item.italic ? 'italic' : undefined}>
                            {item.boldPrefix && <strong className="text-slate-900">{item.boldPrefix}</strong>}
                            {item.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Single Athlete / Walk-in / Track & Other Field Events Entry Form */}
          <form onSubmit={(e) => void handleLogFieldEntry(e)} className="bg-white border border-line rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-ochre-deep">
              <Shield className="size-4 text-saffron" />
              <h2 className="font-display font-bold text-lg">
                {isSelectedEventYoga
                  ? 'Add Walk-In / Individual WBBPE Yoga Entry (5 Asanas × 10 Marks = 50)'
                  : isSelectedEventGymnastics
                  ? 'Add Walk-In / Individual WBBPE Gymnastics Entry (D-Score 10 + E-Score 10 = 20)'
                  : isSelectedEventJump
                  ? 'Add Walk-In / Individual Jump Entry (6–8 Jump Distances)'
                  : 'Record Field Event Score / Outcome'}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <select
                value={fieldForm.groupCode}
                onChange={(e) => {
                  const gc = e.target.value as GroupCode;
                  const firstEv = portalConfig.events.find((x) => x.groupCode === gc)?.id || '';
                  setFieldForm((f) => ({ ...f, groupCode: gc, eventId: firstEv }));
                }}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>
              <select
                value={fieldForm.gender}
                onChange={(e) => setFieldForm((f) => ({ ...f, gender: e.target.value as Gender }))}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
              <select
                value={fieldForm.eventId}
                onChange={(e) => setFieldForm((f) => ({ ...f, eventId: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm lg:col-span-2"
              >
                {portalConfig.events
                  .filter((e) => e.groupCode === fieldForm.groupCode)
                  .map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.nameBn})
                    </option>
                  ))}
              </select>
              <input
                type="text"
                placeholder="Chest No. (auto-fills athlete)"
                value={fieldForm.chestNumber}
                onChange={(e) => handleChestLookup(e.target.value)}
                className="px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
              <input
                type="text"
                required
                placeholder="Participant Name *"
                value={fieldForm.studentName}
                onChange={(e) => setFieldForm((f) => ({ ...f, studentName: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <input
                type="text"
                placeholder="School Name"
                value={fieldForm.schoolName}
                onChange={(e) => setFieldForm((f) => ({ ...f, schoolName: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <input
                type="text"
                placeholder="Sub-Division"
                value={fieldForm.panchayatName}
                onChange={(e) => setFieldForm((f) => ({ ...f, panchayatName: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <input
                type="text"
                placeholder="Round (e.g. Heat 1 / Final)"
                value={fieldForm.round}
                onChange={(e) => setFieldForm((f) => ({ ...f, round: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <input
                type="text"
                placeholder={
                  isSelectedEventYoga
                    ? 'Total Marks / 50 (auto-calculated)'
                    : isSelectedEventGymnastics
                    ? 'Final Score / 20 (auto-calculated)'
                    : isSelectedEventJump
                    ? 'Best Jump Distance (auto-calculated)'
                    : 'Timing / Distance / Score'
                }
                value={fieldForm.performance}
                onChange={(e) => setFieldForm((f) => ({ ...f, performance: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
              <select
                value={fieldForm.outcome}
                onChange={(e) => setFieldForm((f) => ({ ...f, outcome: e.target.value as FieldOutcome }))}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                {OUTCOME_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Judge Remarks"
                value={fieldForm.remarks}
                onChange={(e) => setFieldForm((f) => ({ ...f, remarks: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>

            {isSelectedEventJump && (
              <div className="rounded-lg bg-surface border border-line p-4 space-y-2.5">
                <p className="text-xs font-bold text-ochre-deep">
                  Jump Distance / Height Attempts ({jumpAttemptCount} Entries — Enter Distance in m/cm or X for Foul)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                  {Array.from({ length: jumpAttemptCount }, (_, idx) => (
                    <div key={idx}>
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1 text-center">
                        Jump {idx + 1}
                      </label>
                      <input
                        type="text"
                        value={fieldForm.attempts[idx] || ''}
                        onChange={(e) => {
                          const nextVal = e.target.value.slice(0, 24);
                          setFieldForm((f) => {
                            const nextAttempts = padAttemptsArray(f.attempts, 8);
                            nextAttempts[idx] = nextVal;
                            const { bestText } = computeBestJump(nextAttempts.slice(0, jumpAttemptCount));
                            return {
                              ...f,
                              attempts: nextAttempts,
                              performance: bestText || f.performance,
                            };
                          });
                        }}
                        placeholder="e.g. 3.45m"
                        className="w-full px-2 py-1.5 rounded-lg border border-line bg-white text-center font-mono text-xs focus:outline-none focus:border-saffron"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isSelectedEventYoga && (
              <div className="rounded-lg bg-surface border border-line p-4 space-y-2.5">
                <p className="text-xs font-bold text-blue-950">
                  WBBPE Yoga Marks (5 Asanas × Max 10 Marks: Ap[2] + Po[4] + Re[2] + Rt[2] · Total = Max 50 Marks)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {YOGA_ASAN_FIELDS.map((col, idx) => (
                    <div key={col.label}>
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1 text-center">
                        {col.label} (/10)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={fieldForm.attempts[idx] || ''}
                        onChange={(e) => {
                          const nextVal = sanitizeYogaMarkInput(e.target.value);
                          setFieldForm((f) => {
                            const nextAttempts = padAttemptsArray(f.attempts, 8);
                            nextAttempts[idx] = nextVal;
                            const { totalText } = computeYogaTotal(nextAttempts);
                            return {
                              ...f,
                              attempts: nextAttempts,
                              performance: totalText,
                            };
                          });
                        }}
                        placeholder="0 - 10"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-center font-mono text-xs focus:outline-none focus:border-saffron"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isSelectedEventGymnastics && (
              <div className="rounded-lg bg-surface border border-line p-4 space-y-2.5">
                <p className="text-xs font-bold text-emerald-950">
                  WBBPE Gymnastics Marks — D-Score (Max 10.00) + E-Score (Max 10.00) = Final Score (Max 20.00)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {GYMNASTICS_SCORE_FIELDS.map((col, idx) => (
                    <div key={col.label}>
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1 text-center">
                        {col.label} ({col.sub})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={fieldForm.attempts[idx] || ''}
                        onChange={(e) => {
                          const nextVal = sanitizeDecimalScoreInput(e.target.value, col.max);
                          setFieldForm((f) => {
                            const nextAttempts = padAttemptsArray(f.attempts, 8);
                            nextAttempts[idx] = nextVal;
                            if (idx === 0 || idx === 1 || idx === 2) {
                              const ev = parseDecimalScore(nextAttempts[0] || '', 7.8);
                              const egr = parseDecimalScore(nextAttempts[1] || '', 2.0);
                              const bonus = parseDecimalScore(nextAttempts[2] || '', 0.2);
                              if (ev !== null || egr !== null || bonus !== null) {
                                nextAttempts[3] = Math.min(10, Math.round(((ev ?? 0) + (egr ?? 0) + (bonus ?? 0)) * 100) / 100).toFixed(2);
                              }
                            }
                            if (idx === 4 || idx === 5) {
                              const bVal = parseDecimalScore(nextAttempts[4] || '', 10.0);
                              const dVal = parseDecimalScore(nextAttempts[5] || '', 10.0);
                              if (bVal !== null || dVal !== null) {
                                nextAttempts[6] = Math.max(0, Math.min(10, Math.round(((bVal ?? 0) - (dVal ?? 0)) * 100) / 100)).toFixed(2);
                              }
                            }
                            const { finalText } = computeGymnasticsTotals(nextAttempts);
                            return {
                              ...f,
                              attempts: nextAttempts,
                              performance: finalText,
                            };
                          });
                        }}
                        placeholder={`0-${col.max}`}
                        className="w-full px-2 py-1.5 rounded-lg border border-line bg-white text-center font-mono text-xs focus:outline-none focus:border-saffron"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover cursor-pointer"
            >
              <Plus className="size-4" />
              {isSelectedEventYoga
                ? 'Log Yoga Marks'
                : isSelectedEventGymnastics
                ? 'Log Gymnastics Marks'
                : 'Log Field Outcome'}
            </button>
          </form>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                    <th className="py-3 px-4">Event &amp; Round</th>
                    <th className="py-3 px-4">Chest / Athlete</th>
                    <th className="py-3 px-4">School &amp; Sub-Division</th>
                    <th className="py-3 px-4">Marks / Jump Distances &amp; Total/Best</th>
                    <th className="py-3 px-4">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fieldEntries.map((f) => {
                    const isYoga = isYogaEventName(f.eventName, f.eventId);
                    const isGym = isGymnasticsEventName(f.eventName, f.eventId);
                    return (
                      <tr key={f.id}>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-ink">{f.eventName}</span>
                          <span className="block text-xs text-ink-muted">
                            Group {f.groupCode} · {f.gender} · {f.round}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono text-xs font-bold text-saffron mr-2">{f.chestNumber || '—'}</span>
                          <span className="font-semibold">{f.studentName}</span>
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">
                          {f.schoolName} {f.panchayatName ? `· ${f.panchayatName}` : ''}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">
                          <span className="font-bold text-ochre-deep">{f.performance || '—'}</span>
                          {f.attempts && f.attempts.some((a) => a.trim()) && (
                            <span className="block text-[11px] text-ink-muted mt-0.5">
                              {f.attempts
                                .map((a, idx) =>
                                  a.trim()
                                    ? isYoga
                                      ? `${YOGA_ASAN_FIELDS[idx]?.short || `Asana ${idx + 1}`}: ${a.trim()}/10`
                                      : isGym
                                      ? `${GYMNASTICS_SCORE_FIELDS[idx]?.short || `S${idx + 1}`}: ${a.trim()}`
                                      : `J${idx + 1}: ${a.trim()}`
                                    : null
                                )
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-bold text-ochre-deep uppercase">{f.outcome}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
