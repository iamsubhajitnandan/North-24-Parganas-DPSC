import { Fragment, useState } from 'react';
import {
  Award,
  ClipboardList,
  Coffee,
  Download,
  FileStack,
  FileText,
  LayoutGrid,
  Mail,
  Plus,
  Printer,
  QrCode,
  Tag,
  Trash2,
  Trophy,
  Type,
  Utensils,
} from 'lucide-react';
import {
  clampCompactCouponsPerPage,
  computeCompactCouponGrid,
  generateAllEventsCombinedPdf,
  generateCategoryMarkingSheetsPackPdf,
  generateChestMasterPdf,
  generateCompactCouponsPdf,
  generateCouponsPdf,
  generateEventCallResultSheetPdf,
  generateFinalResultsTallyPdf,
  generateOfficialCircleSheetPdf,
  generatePrintableBibsPdf,
  generateReportingDeskPdf,
  generateSchoolCandidatesPdf,
  generateTiffinDistributionPdf,
  getParticipantSortShortLabel,
  getPdfFontTheme,
  MAX_COMPACT_COUPONS_PER_PAGE,
  MIN_COMPACT_COUPONS_PER_PAGE,
  OFFICIAL_MEET_LOGO_PATH,
  PARTICIPANT_SORT_OPTIONS,
  PDF_FONT_STYLE_OPTIONS,
  WBBPE_GYMNASTICS_RULES_COLUMNS,
  WBBPE_YOGA_RULES_COLUMNS,
  type CompactCouponItem,
  type CouponItem,
  type EventCategoryFilter,
  type ParticipantSortOrder,
  type PdfFontStyle,
  type SheetMode,
} from '../../lib/pdfExport';
import { BengaliFoodCouponStudio } from './BengaliFoodCouponStudio';
import { CertificateGeneratorPanel } from './CertificateGeneratorPanel';
import { TeacherCertificatePanel } from './TeacherCertificatePanel';
import { CIRCLE_TEACHER_DIRECTORY } from '../../data/teacherDirectory';
import type {
  EventResultRecord,
  GroupCode,
  PanchayatId,
  PortalConfig,
  SchoolRegistration,
  StudentEntry,
  TeacherAttendanceRecord,
} from '../../types/sports';

function padSerial(n: number): string {
  return String(Math.max(1, n)).padStart(4, '0');
}

export function PrintCenter({
  portalConfig,
  registrations,
  students,
  allResults,
  teachers = [],
  emailConfigured,
  onEmailSchoolPdf,
  actionBusy,
}: {
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  allResults: EventResultRecord[];
  teachers?: TeacherAttendanceRecord[];
  emailConfigured: boolean;
  onEmailSchoolPdf: (reg: SchoolRegistration) => Promise<void>;
  actionBusy: boolean;
}) {
  const [sheetTeachers, setSheetTeachers] = useState(14);
  const [sheetGpFilter, setSheetGpFilter] = useState<PanchayatId | 'ALL'>('ALL');

  // Single-Click All Events Combined PDF & Stylish Marking/Call Sheet state
  const [allEventsGpFilter, setAllEventsGpFilter] = useState<PanchayatId | 'ALL'>('ALL');
  const [allEventsGroupFilter, setAllEventsGroupFilter] = useState<GroupCode | 'ALL'>('ALL');
  const [allEventsGenderFilter, setAllEventsGenderFilter] = useState<'ALL' | 'Boys' | 'Girls'>('ALL');
  const [allEventsCategoryFilter, setAllEventsCategoryFilter] = useState<EventCategoryFilter>('ALL');
  const [participantSortOrder, setParticipantSortOrder] = useState<ParticipantSortOrder>('panchayat_alpha');
  const [includeEmptyEvents, setIncludeEmptyEvents] = useState(true);
  const [includeMasterIndex, setIncludeMasterIndex] = useState(true);
  const [extraBlankRows, setExtraBlankRows] = useState<number>(0);
  const [jumpAttemptCount, setJumpAttemptCount] = useState<6 | 7 | 8>(8);
  const [pdfFontStyle, setPdfFontStyle] = useState<PdfFontStyle>('modern-athletic');
  const [allEventsSheetMode, setAllEventsSheetMode] = useState<SheetMode>('judge');
  const [generatingAllEvents, setGeneratingAllEvents] = useState(false);
  const [generatingAllEventsBlank, setGeneratingAllEventsBlank] = useState(false);

  const [judgeEventId, setJudgeEventId] = useState(portalConfig.events[0]?.id || 'a-shuttle-race');
  const [judgeGenderMode, setJudgeGenderMode] = useState<'BOTH' | 'Boys' | 'Girls'>('BOTH');
  const [singleSheetMode, setSingleSheetMode] = useState<SheetMode>('judge');
  const [singleEventGpFilter, setSingleEventGpFilter] = useState<PanchayatId | 'ALL'>('ALL');
  const [generatingSingleSheet, setGeneratingSingleSheet] = useState(false);
  const [generatingSingleBlank, setGeneratingSingleBlank] = useState(false);

  // Dedicated WBBPE Yoga & Gymnastics Marking Sheets Studio state
  const [wbbpePreviewTab, setWbbpePreviewTab] = useState<'yoga' | 'gymnastics'>('yoga');
  const [generatingDisciplinePdf, setGeneratingDisciplinePdf] = useState<string | null>(null);

  const activePdfTheme = getPdfFontTheme(pdfFontStyle);
  const activeSortShortLabel = getParticipantSortShortLabel(participantSortOrder);
  const selectedJudgeEvent = portalConfig.events.find((e) => e.id === judgeEventId) ?? portalConfig.events[0];

  const matchedAllEventSheetCount = portalConfig.events.reduce((count, ev) => {
    if (!ev.active) return count;
    if (allEventsGroupFilter !== 'ALL' && ev.groupCode !== allEventsGroupFilter) return count;
    if (allEventsCategoryFilter !== 'ALL' && ev.category !== allEventsCategoryFilter) return count;
    const rawGenders: Array<'Boys' | 'Girls'> = ev.gender === 'Both' ? ['Boys', 'Girls'] : [ev.gender];
    const genders = allEventsGenderFilter === 'ALL' ? rawGenders : rawGenders.filter((g) => g === allEventsGenderFilter);
    const scoped = allEventsGpFilter === 'ALL' ? students : students.filter((s) => s.panchayatId === allEventsGpFilter);
    genders.forEach((gender) => {
      const hasEntrants = scoped.some(
        (s) => s.groupCode === ev.groupCode && s.gender === gender && s.eventIds.includes(ev.id)
      );
      if (includeEmptyEvents || hasEntrants) {
        count += 1;
      }
    });
    return count;
  }, 0);

  const [tiffinCounts, setTiffinCounts] = useState({
    teachersPerSchool: 2,
    officials: 25,
    guests: 15,
    extraBuffer: 20,
  });

  // Circle Sports QR Coupon Studio State
  // 4 Dedicated Tabs:
  // 1) compact_nameless -> Nameless Coffee (Teachers & Guests) & Lunch (Students & Teachers) with Logo, Date, Venue, 9-40/A4
  // 2) tea_teachers     -> Separate Tea & Snacks Coupon for Teachers Only (With Name & Without Name · 8/A4)
  // 3) lunch_all        -> Separate Lunch Coupon for Teachers & Students (With Name & Without Name · 8/A4)
  // 4) guest_judge      -> Manual Guest & Judges Coupon Generator (Named Entries & Blank Batch · 8/A4)
  type CouponTab = 'compact_nameless' | 'tea_teachers' | 'lunch_all' | 'guest_judge';
  type CompactCouponPreset = 'coffee_tg' | 'lunch_st' | 'all_combined';
  type ManualMealType = 'VIP_BOTH' | 'LUNCH' | 'TEA_SNACKS';
  interface ManualGuestJudgeEntry {
    id: string;
    role: 'GUEST' | 'JUDGE';
    name: string;
    designation: string;
    mealType: ManualMealType;
  }

  const [activeCouponTab, setActiveCouponTab] = useState<CouponTab>('compact_nameless');
  const [couponDate, setCouponDate] = useState(
    portalConfig.eventDates || '03rd December 2026'
  );
  const [generatingCoupons, setGeneratingCoupons] = useState(false);
  const [couponNotice, setCouponNotice] = useState<string | null>(null);

  // Tab 1: Nameless Coffee (Teachers & Guests) & Lunch (Students & Teachers) — 9 to 40 per A4 Page
  const [compactPreset, setCompactPreset] = useState<CompactCouponPreset>('coffee_tg');
  const [compactVenue, setCompactVenue] = useState(
    portalConfig.venue || 'Barasat District Stadium, North 24 Parganas'
  );
  const [compactPerPage, setCompactPerPage] = useState<number>(16);
  const [compactCoffeeTeacherCount, setCompactCoffeeTeacherCount] = useState<number>(20);
  const [compactCoffeeTeacherStartSl, setCompactCoffeeTeacherStartSl] = useState<number>(1);
  const [compactCoffeeGuestCount, setCompactCoffeeGuestCount] = useState<number>(12);
  const [compactCoffeeGuestStartSl, setCompactCoffeeGuestStartSl] = useState<number>(1);
  const [compactLunchStudentCount, setCompactLunchStudentCount] = useState<number>(40);
  const [compactLunchStudentStartSl, setCompactLunchStudentStartSl] = useState<number>(1);
  const [compactLunchTeacherCount, setCompactLunchTeacherCount] = useState<number>(20);
  const [compactLunchTeacherStartSl, setCompactLunchTeacherStartSl] = useState<number>(1);

  const compactGridPreview = computeCompactCouponGrid(compactPerPage);
  const compactTotalCount =
    (compactPreset === 'coffee_tg' || compactPreset === 'all_combined'
      ? Math.max(0, compactCoffeeTeacherCount) + Math.max(0, compactCoffeeGuestCount)
      : 0) +
    (compactPreset === 'lunch_st' || compactPreset === 'all_combined'
      ? Math.max(0, compactLunchStudentCount) + Math.max(0, compactLunchTeacherCount)
      : 0);
  const compactTotalPages =
    compactTotalCount > 0 ? Math.ceil(compactTotalCount / compactGridPreview.perPage) : 0;

  // Tab 1: Tea & Snacks (Teachers Only)
  const [teaTitle, setTeaTitle] = useState('TEA & SNACKS COUPON (TEACHERS ONLY)');
  const [teaNameMode, setTeaNameMode] = useState<'named' | 'blank'>('named');
  const [teaTeacherSource, setTeaTeacherSource] = useState<'all_directory' | 'present_only' | 'logged_only'>('all_directory');
  const [teaBlankCount, setTeaBlankCount] = useState(Math.max(40, teachers.length || 40));
  const [teaStartSl, setTeaStartSl] = useState(1);

  // Tab 2: Lunch (Teachers & Students)
  const [lunchTitle, setLunchTitle] = useState('CIRCLE SPORTS LUNCH COUPON');
  const [lunchAudience, setLunchAudience] = useState<'BOTH' | 'TEACHER' | 'STUDENT'>('BOTH');
  const [lunchNameMode, setLunchNameMode] = useState<'named' | 'blank'>('named');
  const [lunchGpFilter, setLunchGpFilter] = useState<PanchayatId | 'ALL'>('ALL');
  const [lunchTeacherSource, setLunchTeacherSource] = useState<'all_directory' | 'present_only' | 'logged_only'>('all_directory');
  const [lunchStudentBlankCount, setLunchStudentBlankCount] = useState(Math.max(60, students.length || 60));
  const [lunchStudentStartSl, setLunchStudentStartSl] = useState(1);
  const [lunchTeacherBlankCount, setLunchTeacherBlankCount] = useState(Math.max(40, teachers.length || 40));
  const [lunchTeacherStartSl, setLunchTeacherStartSl] = useState(1);

  // Tab 3: Guest & Judges (Manual)
  const [gjMode, setGjMode] = useState<'manual_named' | 'blank_batch'>('manual_named');
  const [gjDraftRole, setGjDraftRole] = useState<'GUEST' | 'JUDGE'>('GUEST');
  const [gjDraftName, setGjDraftName] = useState('');
  const [gjDraftDesignation, setGjDraftDesignation] = useState('');
  const [gjDraftMeal, setGjDraftMeal] = useState<ManualMealType>('VIP_BOTH');
  const [gjEntries, setGjEntries] = useState<ManualGuestJudgeEntry[]>([]);
  const [gjGuestStartSl, setGjGuestStartSl] = useState(1);
  const [gjJudgeStartSl, setGjJudgeStartSl] = useState(1);
  const [gjBlankGuestCount, setGjBlankGuestCount] = useState(15);
  const [gjBlankJudgeCount, setGjBlankJudgeCount] = useState(25);
  const [gjBlankMeal, setGjBlankMeal] = useState<ManualMealType>('VIP_BOTH');

  const [chestGroup, setChestGroup] = useState<GroupCode | 'ALL'>('ALL');
  const [chestGp, setChestGp] = useState<PanchayatId | 'ALL'>('ALL');

  const [selectedSchoolId, setSelectedSchoolId] = useState(registrations[0]?.id || '');

  const activeSchool = registrations.find((r) => r.id === selectedSchoolId) ?? registrations[0];

  const collectNamedTeachers = (source: 'all_directory' | 'present_only' | 'logged_only') => {
    const teacherPool: Array<{ name: string; subInfo: string; gp: string }> = [];
    const seen = new Set<string>();

    const pushUnique = (name: string, subInfo: string, gp: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const key = `${cleanName.toLowerCase()}__${subInfo.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      teacherPool.push({ name: cleanName, subInfo, gp });
    };

    if (source === 'present_only') {
      teachers
        .filter((t) => t.status === 'present' || t.status === 'on_duty')
        .forEach((t) => {
          pushUnique(t.teacherName, `${t.designation} - ${t.schoolOrUnit}`, t.panchayatName || 'DPSC, North 24 Parganas');
        });
    } else {
      teachers.forEach((t) => {
        pushUnique(t.teacherName, `${t.designation} - ${t.schoolOrUnit}`, t.panchayatName || 'DPSC, North 24 Parganas');
      });
      if (source === 'all_directory') {
        CIRCLE_TEACHER_DIRECTORY.forEach((t) => {
          pushUnique(t.teacherName, `${t.designation} - ${t.schoolName}`, 'DPSC, North 24 Parganas');
        });
      }
      portalConfig.committeeMembers.forEach((m) => {
        pushUnique(m.name, `${m.role}${m.schoolOrUnit ? ` - ${m.schoolOrUnit}` : ''}`, 'Organising Committee');
      });
      registrations.forEach((r) => {
        const conv = r.coordinatorName || r.headTeacherName;
        pushUnique(conv, `Convenor / Escort - ${r.schoolName}`, r.panchayatName);
      });
    }
    return teacherPool;
  };

  const mealLabelForManual = (meal: ManualMealType): string => {
    if (meal === 'TEA_SNACKS') return 'TEA & SNACKS COUPON';
    if (meal === 'LUNCH') return 'LUNCH COUPON';
    return 'TEA, SNACKS & LUNCH (VIP)';
  };

  const handleAddManualGuestJudge = () => {
    const cleanName = gjDraftName.trim();
    if (!cleanName) {
      setCouponNotice('Please enter the Guest or Judge name before adding to the coupon list.');
      return;
    }
    setCouponNotice(null);
    setGjEntries((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: gjDraftRole,
        name: cleanName,
        designation: gjDraftDesignation.trim(),
        mealType: gjDraftMeal,
      },
    ]);
    setGjDraftName('');
    setGjDraftDesignation('');
  };

  const handleGenerateTeaTeachersCoupons = async () => {
    setCouponNotice(null);
    setGeneratingCoupons(true);
    try {
      const items: CouponItem[] = [];
      const titleClean = teaTitle.trim() || 'TEA & SNACKS COUPON (TEACHERS ONLY)';
      const dateClean = couponDate.trim() || portalConfig.eventDates || '03rd December 2026';

      if (teaNameMode === 'named') {
        const teacherPool = collectNamedTeachers(teaTeacherSource);
        teacherPool.forEach((tch, idx) => {
          const serialNo = `N24P-TEA-TCH-${padSerial(teaStartSl + idx)}`;
          items.push({
            serialNo,
            category: 'TEACHER',
            mealKind: 'TEA_SNACKS',
            badgeLabel: 'TEACHER',
            couponTitleOverride: titleClean,
            holderName: tch.name,
            subInfo: tch.subInfo,
            panchayatName: tch.gp,
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:TEA_SNACKS|TYPE:TEACHER|NAME:${tch.name}|UNIT:${tch.subInfo}|SUBDIV:${tch.gp}`,
          });
        });
      } else {
        const count = Math.min(600, Math.max(1, teaBlankCount));
        for (let i = 0; i < count; i++) {
          const serialNo = `N24P-TEA-TCH-${padSerial(teaStartSl + i)}`;
          items.push({
            serialNo,
            category: 'TEACHER',
            mealKind: 'TEA_SNACKS',
            badgeLabel: 'TEACHER',
            couponTitleOverride: titleClean,
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:TEA_SNACKS|TYPE:TEACHER|MODE:BLANK|DATE:${dateClean}`,
          });
        }
      }

      if (items.length === 0) {
        setCouponNotice('No teachers found for the selected source. Switch to Blank mode or choose All Circle Teachers.');
        return;
      }

      const modeTag = teaNameMode === 'named' ? 'With-Name' : 'Without-Name-Blank';
      await generateCouponsPdf(items, portalConfig, {
        couponTitle: titleClean,
        validDate: dateClean,
        filename: `DPSC-North-24-Parganas-2026-Tea-Snacks-Teachers-${modeTag}.pdf`,
      });
    } finally {
      setGeneratingCoupons(false);
    }
  };

  const handleGenerateLunchCoupons = async () => {
    setCouponNotice(null);
    setGeneratingCoupons(true);
    try {
      const items: CouponItem[] = [];
      const titleClean = lunchTitle.trim() || 'CIRCLE SPORTS LUNCH COUPON';
      const dateClean = couponDate.trim() || portalConfig.eventDates || '03rd December 2026';

      // 1. Lunch Coupons for Teachers
      if (lunchAudience === 'TEACHER' || lunchAudience === 'BOTH') {
        if (lunchNameMode === 'named') {
          const teacherPool = collectNamedTeachers(lunchTeacherSource);
          teacherPool.forEach((tch, idx) => {
            const serialNo = `N24P-LNH-TCH-${padSerial(lunchTeacherStartSl + idx)}`;
            items.push({
              serialNo,
              category: 'TEACHER',
              mealKind: 'LUNCH',
              badgeLabel: 'TEACHER',
              couponTitleOverride: `${titleClean} (TEACHER)`,
              holderName: tch.name,
              subInfo: tch.subInfo,
              panchayatName: tch.gp,
              qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|TYPE:TEACHER|NAME:${tch.name}|UNIT:${tch.subInfo}|SUBDIV:${tch.gp}`,
            });
          });
        } else {
          const count = Math.min(600, Math.max(1, lunchTeacherBlankCount));
          for (let i = 0; i < count; i++) {
            const serialNo = `N24P-LNH-TCH-${padSerial(lunchTeacherStartSl + i)}`;
            items.push({
              serialNo,
              category: 'TEACHER',
              mealKind: 'LUNCH',
              badgeLabel: 'TEACHER',
              couponTitleOverride: `${titleClean} (TEACHER)`,
              qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|TYPE:TEACHER|MODE:BLANK|DATE:${dateClean}`,
            });
          }
        }
      }

      // 2. Lunch Coupons for Students
      if (lunchAudience === 'STUDENT' || lunchAudience === 'BOTH') {
        if (lunchNameMode === 'named') {
          const filteredStu = [
            ...(lunchGpFilter === 'ALL'
              ? students
              : students.filter((s) => s.panchayatId === lunchGpFilter)),
          ].sort(
            (a, b) =>
              a.groupCode.localeCompare(b.groupCode) ||
              (a.chestNumber || '').localeCompare(b.chestNumber || '', undefined, { numeric: true }) ||
              a.fullName.localeCompare(b.fullName)
          );
          filteredStu.forEach((stu, idx) => {
            const serialNo = `N24P-LNH-STU-${padSerial(lunchStudentStartSl + idx)}`;
            items.push({
              serialNo,
              category: 'STUDENT',
              mealKind: 'LUNCH',
              badgeLabel: 'STUDENT',
              couponTitleOverride: `${titleClean} (STUDENT)`,
              holderName: stu.fullName,
              subInfo: `${stu.chestNumber ? `Chest: ${stu.chestNumber} | ` : ''}${stu.schoolName}`,
              panchayatName: `${stu.panchayatName} (Grp ${stu.groupCode} ${stu.gender})`,
              qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|TYPE:STUDENT|NAME:${stu.fullName}|CHEST:${stu.chestNumber || 'NA'}|SCHOOL:${stu.schoolName}|SUBDIV:${stu.panchayatName}`,
            });
          });
        } else {
          const count = Math.min(600, Math.max(1, lunchStudentBlankCount));
          for (let i = 0; i < count; i++) {
            const serialNo = `N24P-LNH-STU-${padSerial(lunchStudentStartSl + i)}`;
            items.push({
              serialNo,
              category: 'STUDENT',
              mealKind: 'LUNCH',
              badgeLabel: 'STUDENT',
              couponTitleOverride: `${titleClean} (STUDENT)`,
              qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|TYPE:STUDENT|MODE:BLANK|DATE:${dateClean}`,
            });
          }
        }
      }

      if (items.length === 0) {
        setCouponNotice(
          'No matching teachers or students found for the selected filter. Switch to Without Name (Blank) mode or choose a broader filter.'
        );
        return;
      }

      const modeTag = lunchNameMode === 'named' ? 'With-Name' : 'Without-Name-Blank';
      const audTag = lunchAudience === 'BOTH' ? 'Teachers-Students' : lunchAudience;
      await generateCouponsPdf(items, portalConfig, {
        couponTitle: titleClean,
        validDate: dateClean,
        filename: `DPSC-North-24-Parganas-2026-Lunch-${audTag}-${modeTag}.pdf`,
      });
    } finally {
      setGeneratingCoupons(false);
    }
  };

  const handleGenerateGuestJudgeCoupons = async () => {
    setCouponNotice(null);
    setGeneratingCoupons(true);
    try {
      const items: CouponItem[] = [];
      const dateClean = couponDate.trim() || portalConfig.eventDates || '03rd December 2026';

      if (gjMode === 'manual_named') {
        if (gjEntries.length === 0) {
          setCouponNotice('Add at least one Guest or Judge entry above, or switch to Blank Numbered Batch mode.');
          return;
        }
        let guestOffset = 0;
        let judgeOffset = 0;

        gjEntries.forEach((entry) => {
          const isGuest = entry.role === 'GUEST';
          const serialNo = isGuest
            ? `N24P-GST-${padSerial(gjGuestStartSl + guestOffset++)}`
            : `N24P-JDG-${padSerial(gjJudgeStartSl + judgeOffset++)}`;
          const mealTitle = mealLabelForManual(entry.mealType);

          items.push({
            serialNo,
            category: entry.role,
            mealKind: entry.mealType,
            badgeLabel: isGuest ? 'GUEST' : 'JUDGE',
            couponTitleOverride: `${isGuest ? 'HONOURABLE GUEST' : 'EVENT JUDGE'} · ${mealTitle}`,
            holderName: entry.name,
            subInfo: entry.designation || (isGuest ? 'Invited Dignitary / Guest' : 'Official Event Judge'),
            panchayatName: `Pass: ${mealTitle}`,
            qrPayload: `GEC2026|SL:${serialNo}|TYPE:${entry.role}|MEAL:${entry.mealType}|NAME:${entry.name}|ROLE:${entry.designation || entry.role}|DATE:${dateClean}`,
          });
        });
      } else {
        const guestCount = Math.min(300, Math.max(0, gjBlankGuestCount));
        const judgeCount = Math.min(300, Math.max(0, gjBlankJudgeCount));
        const mealTitle = mealLabelForManual(gjBlankMeal);

        for (let i = 0; i < guestCount; i++) {
          const serialNo = `N24P-GST-${padSerial(gjGuestStartSl + i)}`;
          items.push({
            serialNo,
            category: 'GUEST',
            mealKind: gjBlankMeal,
            badgeLabel: 'GUEST',
            couponTitleOverride: `HONOURABLE GUEST · ${mealTitle}`,
            qrPayload: `GEC2026|SL:${serialNo}|TYPE:GUEST|MEAL:${gjBlankMeal}|MODE:BLANK|DATE:${dateClean}`,
          });
        }
        for (let i = 0; i < judgeCount; i++) {
          const serialNo = `N24P-JDG-${padSerial(gjJudgeStartSl + i)}`;
          items.push({
            serialNo,
            category: 'JUDGE',
            mealKind: gjBlankMeal,
            badgeLabel: 'JUDGE',
            couponTitleOverride: `EVENT JUDGE · ${mealTitle}`,
            qrPayload: `GEC2026|SL:${serialNo}|TYPE:JUDGE|MEAL:${gjBlankMeal}|MODE:BLANK|DATE:${dateClean}`,
          });
        }

        if (items.length === 0) {
          setCouponNotice('Set at least 1 Blank Guest or Blank Judge coupon to generate.');
          return;
        }
      }

      const modeTag = gjMode === 'manual_named' ? 'Named-Manual' : 'Blank-Batch';
      await generateCouponsPdf(items, portalConfig, {
        couponTitle: 'GUEST & JUDGES HOSPITALITY COUPON',
        validDate: dateClean,
        filename: `DPSC-North-24-Parganas-2026-Guest-Judges-Coupons-${modeTag}.pdf`,
      });
    } finally {
      setGeneratingCoupons(false);
    }
  };

  const handleGenerateCompactCoupons = async () => {
    setCouponNotice(null);
    setGeneratingCoupons(true);
    try {
      const perPage = clampCompactCouponsPerPage(compactPerPage);
      const dateClean = couponDate.trim() || portalConfig.eventDates || '03rd December 2026';
      const venueClean = compactVenue.trim() || portalConfig.venue || 'Barasat District Stadium, North 24 Parganas';
      const items: CompactCouponItem[] = [];

      if (compactPreset === 'coffee_tg' || compactPreset === 'all_combined') {
        const coffeeTchCount = Math.min(1000, Math.max(0, Math.floor(compactCoffeeTeacherCount)));
        const coffeeGstCount = Math.min(1000, Math.max(0, Math.floor(compactCoffeeGuestCount)));
        for (let i = 0; i < coffeeTchCount; i++) {
          const serialNo = `N24P-COF-TCH-${padSerial(compactCoffeeTeacherStartSl + i)}`;
          items.push({
            serialNo,
            kind: 'COFFEE_TEACHER',
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:COFFEE|FOR:TEACHER|DATE:${dateClean}|VENUE:${venueClean}`,
          });
        }
        for (let i = 0; i < coffeeGstCount; i++) {
          const serialNo = `N24P-COF-GST-${padSerial(compactCoffeeGuestStartSl + i)}`;
          items.push({
            serialNo,
            kind: 'COFFEE_GUEST',
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:COFFEE|FOR:GUEST|DATE:${dateClean}|VENUE:${venueClean}`,
          });
        }
      }

      if (compactPreset === 'lunch_st' || compactPreset === 'all_combined') {
        const lunchStuCount = Math.min(1500, Math.max(0, Math.floor(compactLunchStudentCount)));
        const lunchTchCount = Math.min(1000, Math.max(0, Math.floor(compactLunchTeacherCount)));
        for (let i = 0; i < lunchStuCount; i++) {
          const serialNo = `N24P-LNH-STU-${padSerial(compactLunchStudentStartSl + i)}`;
          items.push({
            serialNo,
            kind: 'LUNCH_STUDENT',
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|FOR:STUDENT|DATE:${dateClean}|VENUE:${venueClean}`,
          });
        }
        for (let i = 0; i < lunchTchCount; i++) {
          const serialNo = `N24P-LNH-TCH-${padSerial(compactLunchTeacherStartSl + i)}`;
          items.push({
            serialNo,
            kind: 'LUNCH_TEACHER',
            qrPayload: `GEC2026|SL:${serialNo}|MEAL:LUNCH|FOR:TEACHER|DATE:${dateClean}|VENUE:${venueClean}`,
          });
        }
      }

      if (items.length === 0) {
        setCouponNotice('Set at least 1 coupon quantity above to generate the A4 QR Coupon Sheet.');
        return;
      }

      const presetSlug =
        compactPreset === 'coffee_tg'
          ? 'Coffee-Teachers-Guests'
          : compactPreset === 'lunch_st'
          ? 'Lunch-Students-Teachers'
          : 'Coffee-And-Lunch-Combined';

      await generateCompactCouponsPdf(items, portalConfig, {
        validDate: dateClean,
        venue: venueClean,
        couponsPerPage: perPage,
        filename: `DPSC-North-24-Parganas-2026-${presetSlug}-${perPage}perA4-${items.length}pcs.pdf`,
      });
    } finally {
      setGeneratingCoupons(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-saffron">Official Circle Printables, Certificates, Event Packs &amp; QR Coupons</p>
        <h2 className="font-display text-2xl font-bold text-ochre-deep">
          Official Sports Meet PDF, Certificate &amp; Coupon Generator
        </h2>
      </div>

      {/* FEATURED: Auto Certificate of Honour Generator for 1st, 2nd & 3rd Position Holders */}
      <CertificateGeneratorPanel portalConfig={portalConfig} allResults={allResults} students={students} />

      {/* FEATURED: Volunteer (Teacher) Only — Chairman's Certificate of Appreciation */}
      <TeacherCertificatePanel teachers={teachers} />

      {/* FEATURED: Stylish Judge Marking Sheet & Call Sheet Studio (Logo + QR on Every Page + Selectable Font Style) */}
      <div className="bg-white border-2 border-saffron/35 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
              <FileStack className="size-4" />
              Official Logo Header · Scannable QR on Every Sheet · 5 PDF Font Styles
            </div>
            <h3 className="font-display text-xl font-extrabold text-ochre-deep">
              Stylish Judge Marking Sheets &amp; Call Room Sheets (All Events Pack)
            </h3>
            <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
              Participants on every Judge Marking Sheet and Event Call Sheet are arranged by <strong>Sub-Division alphabetical order (A–Z)</strong> by default (with options for Name, Chest No., or School). Every page displays the official <strong>North 24 Parganas 42nd Annual Sports 2026</strong> banner and scannable <strong>Verification QR Code</strong>, covering <strong>{jumpAttemptCount}-Jump Long/High Jump</strong>, <strong>WBBPE Yoga (50 Marks + Rules)</strong>, <strong>WBBPE Gymnastics (20 Marks + Rules)</strong>, and <strong>Call Room 3-Call Marshalling</strong> sheets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={generatingAllEvents || generatingAllEventsBlank || matchedAllEventSheetCount === 0}
              onClick={async () => {
                setGeneratingAllEvents(true);
                try {
                  await generateAllEventsCombinedPdf(students, portalConfig, {
                    panchayatFilter: allEventsGpFilter,
                    groupFilter: allEventsGroupFilter,
                    genderFilter: allEventsGenderFilter,
                    categoryFilter: allEventsCategoryFilter,
                    sortOrder: participantSortOrder,
                    includeEmptyEvents,
                    includeMasterIndex,
                    extraBlankRows,
                    jumpAttempts: jumpAttemptCount,
                    fontStyle: pdfFontStyle,
                    sheetMode: allEventsSheetMode,
                  });
                } finally {
                  setGeneratingAllEvents(false);
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Download className="size-4" />
              {generatingAllEvents
                ? 'Rendering Logo, QR & PDF...'
                : `Download ${matchedAllEventSheetCount} ${allEventsSheetMode === 'call' ? 'Call' : 'Judge'} Sheets PDF`}
            </button>
            <button
              type="button"
              disabled={generatingAllEvents || generatingAllEventsBlank}
              onClick={async () => {
                setGeneratingAllEventsBlank(true);
                try {
                  await generateAllEventsCombinedPdf(students, portalConfig, {
                    groupFilter: allEventsGroupFilter,
                    genderFilter: allEventsGenderFilter,
                    categoryFilter: allEventsCategoryFilter,
                    sortOrder: participantSortOrder,
                    includeEmptyEvents: true,
                    includeMasterIndex,
                    extraBlankRows: Math.max(10, extraBlankRows),
                    blankOnly: true,
                    jumpAttempts: jumpAttemptCount,
                    fontStyle: pdfFontStyle,
                    sheetMode: allEventsSheetMode,
                  });
                } finally {
                  setGeneratingAllEventsBlank(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-lg border border-ochre-deep/30 bg-white text-ochre-deep text-xs font-bold hover:bg-surface whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              <FileText className="size-4 text-saffron" />
              {generatingAllEventsBlank ? 'Generating Blank...' : 'Blank Pack PDF'}
            </button>
          </div>
        </div>

        {/* Live Miniature Top Header Preview (Shows Exact Logo, Selected Font Style & QR Box) */}
        <div className="rounded-lg border border-line bg-surface p-3 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-muted">
            <span>Live Top-of-Page PDF Header Preview ({activePdfTheme.label})</span>
            <span className="font-mono text-ochre-deep">A4 Landscape · Logo + QR on Every Page</span>
          </div>
          <div className="bg-white rounded-lg border border-slate-300 overflow-hidden shadow-xs">
            {/* Tricolor Top Ribbon matching PDF */}
            <div className="h-1.5 flex w-full">
              <div style={{ width: '56%', backgroundColor: activePdfTheme.primaryHex }} />
              <div style={{ width: '24%', backgroundColor: activePdfTheme.accentHex }} />
              <div style={{ width: '10%', backgroundColor: '#D49B1A' }} />
              <div style={{ width: '10%', backgroundColor: activePdfTheme.secondaryHex }} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[128px_1fr_104px] items-center gap-3 p-3">
              <div className="flex items-center justify-center bg-white border border-slate-200 rounded-md p-1.5 h-20">
                <img
                  src={OFFICIAL_MEET_LOGO_PATH}
                  alt="District Primary School Council, North 24 Parganas Official Logo"
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div
                className="rounded-md px-3 py-2 border border-slate-200/80 space-y-1 min-w-0"
                style={{ backgroundColor: activePdfTheme.tintHex }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-bold text-white uppercase tracking-wide"
                    style={{ backgroundColor: activePdfTheme.accentHex }}
                  >
                    {allEventsSheetMode === 'call' ? 'OFFICIAL CALL ROOM SHEET' : 'OFFICIAL JUDGE MARKING SHEET'}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-600 truncate">
                    {portalConfig.circleName.toUpperCase()} · 42ND ANNUAL SPORTS 2026
                  </span>
                </div>
                <p
                  className="text-base sm:text-lg font-extrabold truncate leading-tight"
                  style={{
                    color: activePdfTheme.primaryHex,
                    fontFamily: activePdfTheme.previewFontFamily,
                  }}
                >
                  {selectedJudgeEvent
                    ? `${selectedJudgeEvent.name.toUpperCase()} — GROUP ${selectedJudgeEvent.groupCode} (BOYS)`
                    : '50M FLAT RACE — GROUP A (BOYS)'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-200/90 text-[10px]">
                  <div className="truncate">
                    <span className="text-slate-500 block uppercase font-bold">Schedule</span>
                    <span className="font-bold text-slate-800">{selectedJudgeEvent?.scheduleTime || '10:00 AM'}</span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-500 block uppercase font-bold">Ground</span>
                    <span className="font-bold text-slate-800">{selectedJudgeEvent?.groundArea || 'Main Track'}</span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-500 block uppercase font-bold">Entrants</span>
                    <span className="font-bold text-slate-800 tabular-nums">{students.length} Total</span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-500 block uppercase font-bold">Arrangement</span>
                    <span className="font-bold uppercase" style={{ color: activePdfTheme.accentHex }}>
                      {activeSortShortLabel} · {activePdfTheme.pdfTableFont}
                    </span>
                  </div>
                </div>
              </div>
              <div
                className="hidden md:flex flex-col items-center justify-between border-2 rounded-md overflow-hidden h-20 bg-white"
                style={{ borderColor: activePdfTheme.primaryHex }}
              >
                <div
                  className="w-full text-center text-[8px] font-bold text-white py-0.5 tracking-wide"
                  style={{ backgroundColor: activePdfTheme.primaryHex }}
                >
                  VERIFY QR
                </div>
                <QrCode className="size-10 my-0.5" style={{ color: activePdfTheme.primaryHex }} />
                <div
                  className="text-[8px] font-mono font-bold pb-0.5"
                  style={{ color: activePdfTheme.accentHex }}
                >
                  N24P-{allEventsSheetMode === 'call' ? 'CALL' : 'JDG'}-A
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Selectable PDF Font Style Picker */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ochre-deep">
            <Type className="size-3.5 text-saffron" />
            Choose PDF Font Style &amp; Sheet Theme (Applies to Downloads Below)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {PDF_FONT_STYLE_OPTIONS.map((opt) => {
              const active = pdfFontStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPdfFontStyle(opt.id)}
                  className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-saffron bg-saffron-soft/70 ring-1 ring-saffron'
                      : 'border-line bg-white hover:bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className="text-lg font-extrabold leading-none"
                      style={{ color: opt.primaryHex, fontFamily: opt.previewFontFamily }}
                    >
                      Aa 42
                    </span>
                    <span className="flex items-center gap-1">
                      <span
                        className="size-2.5 rounded-sm border border-black/10"
                        style={{ backgroundColor: opt.primaryHex }}
                      />
                      <span
                        className="size-2.5 rounded-sm border border-black/10"
                        style={{ backgroundColor: opt.accentHex }}
                      />
                    </span>
                  </div>
                  <p className="text-xs font-bold text-ink leading-snug truncate">{opt.label}</p>
                  <p className="text-[10px] text-ink-muted line-clamp-1 mt-0.5">{opt.tagline}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* All Events Pack Options */}
        <div className="pt-3 border-t border-line space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-semibold text-ochre-deep">Sheet Type:</label>
              <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setAllEventsSheetMode('judge')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    allEventsSheetMode === 'judge'
                      ? 'bg-ochre-deep text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Judge Marking Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setAllEventsSheetMode('call')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    allEventsSheetMode === 'call'
                      ? 'bg-ochre-deep text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Call Room Sheet
                </button>
              </div>
            </div>
            <div className="text-[11px] font-semibold text-ochre-deep bg-saffron-soft/70 border border-saffron/30 rounded-md px-2.5 py-1">
              Ready to generate: <strong>{matchedAllEventSheetCount}</strong> event sheet{matchedAllEventSheetCount === 1 ? '' : 's'} · Sorted by <strong>{activeSortShortLabel}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Participant Arrangement
              </label>
              <select
                value={participantSortOrder}
                onChange={(e) => setParticipantSortOrder(e.target.value as ParticipantSortOrder)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-saffron/50 bg-saffron-soft/30 text-xs font-semibold text-ochre-deep"
              >
                {PARTICIPANT_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Sub-Division Scope
              </label>
              <select
                value={allEventsGpFilter}
                onChange={(e) => setAllEventsGpFilter(e.target.value as PanchayatId | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink"
              >
                <option value="ALL">All 4 Sub-Divisions ({students.length})</option>
                {portalConfig.panchayats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.nameBn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Age Group Filter
              </label>
              <select
                value={allEventsGroupFilter}
                onChange={(e) => setAllEventsGroupFilter(e.target.value as GroupCode | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink"
              >
                <option value="ALL">All Groups (A, B &amp; C)</option>
                <option value="A">Group A Only</option>
                <option value="B">Group B Only</option>
                <option value="C">Group C Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Gender Category
              </label>
              <select
                value={allEventsGenderFilter}
                onChange={(e) => setAllEventsGenderFilter(e.target.value as 'ALL' | 'Boys' | 'Girls')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys Only</option>
                <option value="Girls">Girls Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Event Discipline
              </label>
              <select
                value={allEventsCategoryFilter}
                onChange={(e) => setAllEventsCategoryFilter(e.target.value as EventCategoryFilter)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink"
              >
                <option value="ALL">All Disciplines</option>
                <option value="Track">Track Events Only</option>
                <option value="Field">Field Events Only</option>
                <option value="Gymnastics & Yoga">Gymnastics &amp; Yoga Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                Extra Blank Rows
              </label>
              <select
                value={extraBlankRows}
                onChange={(e) => setExtraBlankRows(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink"
              >
                <option value={0}>0 (Registered Only)</option>
                <option value={2}>+2 Walk-in Rows</option>
                <option value={4}>+4 Walk-in Rows</option>
                <option value={6}>+6 Walk-in Rows</option>
                <option value={8}>+8 Walk-in Rows</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            {allEventsSheetMode === 'judge' && (
              <div className="flex items-center gap-2">
                <label className="font-semibold text-ochre-deep">Jump Columns:</label>
                <select
                  value={jumpAttemptCount}
                  onChange={(e) => setJumpAttemptCount(Number(e.target.value) as 6 | 7 | 8)}
                  className="px-2.5 py-1 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                >
                  <option value={8}>8 Jump Entries (Jump 1–8)</option>
                  <option value={7}>7 Jump Entries (Jump 1–7)</option>
                  <option value={6}>6 Jump Entries (Jump 1–6)</option>
                </select>
              </div>
            )}
            <label className="inline-flex items-center gap-1.5 font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeEmptyEvents}
                onChange={(e) => setIncludeEmptyEvents(e.target.checked)}
                className="accent-saffron"
              />
              Include empty event categories (0 entrants)
            </label>
            <label className="inline-flex items-center gap-1.5 font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeMasterIndex}
                onChange={(e) => setIncludeMasterIndex(e.target.checked)}
                className="accent-saffron"
              />
              Include Page 1 Master Index
            </label>
          </div>
        </div>
      </div>

      {/* FEATURED: Official WBBPE Yoga (Max 50) & Gymnastics (Max 20) Marking Sheets Studio */}
      <div className="bg-white border-2 border-blue-900/20 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-blue-900 uppercase tracking-wide">
              <Award className="size-4 text-saffron" />
              Official WBBPE Marking Guidelines · Complete Rules Printed on Every Sheet
            </div>
            <h3 className="font-display text-xl font-extrabold text-ochre-deep">
              WBBPE Yoga &amp; Gymnastics Judge Marking Sheets (With Official Rules)
            </h3>
            <p className="text-xs text-ink-muted max-w-3xl leading-relaxed">
              Designed to match the official WBBPE Competition Marking Sheets in A4 Landscape: <strong>Yoga</strong> includes 5 color-coded Asana blocks (Grp 1 ×2, Grp 2 ×1, Grp 3 ×1, Choice ×1) with <strong>Ap [2] / Po [4] / Re [2] / Rt [2] / T [10]</strong> = <strong>Max 50 Marks</strong> plus Asana Groups, Retention Times &amp; Scoring Criteria. <strong>Gymnastics</strong> includes <strong>D-Score (Max 10.00)</strong> + <strong>E-Score (Max 10.00)</strong> = <strong>Final Score (Max 20)</strong> plus D-Score, E-Base &amp; FIG Deduction Rules.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line bg-surface p-1 shrink-0 self-start">
            <button
              type="button"
              onClick={() => setWbbpePreviewTab('yoga')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                wbbpePreviewTab === 'yoga'
                  ? 'bg-blue-900 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Yoga Sheet (Max 50)
            </button>
            <button
              type="button"
              onClick={() => setWbbpePreviewTab('gymnastics')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                wbbpePreviewTab === 'gymnastics'
                  ? 'bg-emerald-800 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Gymnastics Sheet (Max 20)
            </button>
          </div>
        </div>

        {/* One-Click Download Action Cards for Both Disciplines */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/45 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-900">
                  WBBPE Yoga · 6 Categories (Group A, B, C × Boys &amp; Girls)
                </p>
                <h4 className="font-display text-base font-extrabold text-slate-900 mt-0.5">
                  Yoga Marking Sheets Pack (5 Asanas · Max 50)
                </h4>
              </div>
              <span className="px-2 py-0.5 rounded bg-blue-900 text-white text-[10px] font-bold">
                Max 50
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Pre-fills Bib No., Competitor Name &amp; Sub-Division arranged by <strong>{activeSortShortLabel}</strong> across{' '}
              <strong>
                {allEventsGpFilter === 'ALL'
                  ? 'All 4 Sub-Divisions'
                  : portalConfig.panchayats.find((p) => p.id === allEventsGpFilter)?.name || allEventsGpFilter}
              </strong>{' '}
              and prints the 3-column Asana Groups, Retention Times &amp; Ap/Po/Re/Rt Scoring Criteria on each page.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={generatingDisciplinePdf !== null}
                onClick={async () => {
                  setGeneratingDisciplinePdf('yoga-filled');
                  try {
                    await generateCategoryMarkingSheetsPackPdf('yoga', students, portalConfig, {
                      panchayatFilter: allEventsGpFilter,
                      fontStyle: pdfFontStyle,
                      sortOrder: participantSortOrder,
                      extraBlankRows,
                    });
                  } finally {
                    setGeneratingDisciplinePdf(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-900 text-white text-xs font-bold hover:bg-blue-950 disabled:opacity-60 cursor-pointer"
              >
                <Download className="size-3.5" />
                {generatingDisciplinePdf === 'yoga-filled'
                  ? 'Generating Yoga PDF...'
                  : 'Download Yoga Sheets (Entrants)'}
              </button>
              <button
                type="button"
                disabled={generatingDisciplinePdf !== null}
                onClick={async () => {
                  setGeneratingDisciplinePdf('yoga-blank');
                  try {
                    await generateCategoryMarkingSheetsPackPdf('yoga', students, portalConfig, {
                      fontStyle: pdfFontStyle,
                      sortOrder: participantSortOrder,
                      blankOnly: true,
                    });
                  } finally {
                    setGeneratingDisciplinePdf(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-white text-blue-900 text-xs font-bold hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
              >
                <FileText className="size-3.5" />
                {generatingDisciplinePdf === 'yoga-blank' ? 'Generating...' : 'Blank Yoga Template PDF'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/45 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-900">
                  WBBPE Gymnastics · 4 Categories (Group B &amp; C × Boys &amp; Girls)
                </p>
                <h4 className="font-display text-base font-extrabold text-slate-900 mt-0.5">
                  Gymnastics Marking Sheets Pack (D+E · Max 20)
                </h4>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-800 text-white text-[10px] font-bold">
                Max 20
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Pre-fills Bib No., Competitor Name &amp; M/F arranged by <strong>{activeSortShortLabel}</strong> across{' '}
              <strong>
                {allEventsGpFilter === 'ALL'
                  ? 'All 4 Sub-Divisions'
                  : portalConfig.panchayats.find((p) => p.id === allEventsGpFilter)?.name || allEventsGpFilter}
              </strong>{' '}
              with full D-Score (E.V., EGR I–IV, Bonus), E-Score (Base &amp; Deductions) &amp; official 3-column rules.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={generatingDisciplinePdf !== null}
                onClick={async () => {
                  setGeneratingDisciplinePdf('gym-filled');
                  try {
                    await generateCategoryMarkingSheetsPackPdf('gymnastics', students, portalConfig, {
                      panchayatFilter: allEventsGpFilter,
                      fontStyle: pdfFontStyle,
                      sortOrder: participantSortOrder,
                      extraBlankRows,
                    });
                  } finally {
                    setGeneratingDisciplinePdf(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                <Download className="size-3.5" />
                {generatingDisciplinePdf === 'gym-filled'
                  ? 'Generating Gymnastics PDF...'
                  : 'Download Gymnastics Sheets (Entrants)'}
              </button>
              <button
                type="button"
                disabled={generatingDisciplinePdf !== null}
                onClick={async () => {
                  setGeneratingDisciplinePdf('gym-blank');
                  try {
                    await generateCategoryMarkingSheetsPackPdf('gymnastics', students, portalConfig, {
                      fontStyle: pdfFontStyle,
                      sortOrder: participantSortOrder,
                      blankOnly: true,
                    });
                  } finally {
                    setGeneratingDisciplinePdf(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-bold hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
              >
                <FileText className="size-3.5" />
                {generatingDisciplinePdf === 'gym-blank' ? 'Generating...' : 'Blank Gymnastics Template PDF'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Structure & Rules Reference Preview matching the Official WBBPE Marking Sheet */}
        <div className="rounded-xl border border-slate-300 bg-white overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-extrabold text-slate-800 uppercase tracking-wide">
              {wbbpePreviewTab === 'yoga'
                ? 'WBBPE YOGA COMPETITION — MARKING STRUCTURE & OFFICIAL RULES PREVIEW'
                : 'WBBPE GYMNASTICS COMPETITION — MARKING STRUCTURE & OFFICIAL RULES PREVIEW'}
            </span>
            <span className="font-mono text-slate-600">
              {wbbpePreviewTab === 'yoga'
                ? '5 Asanas × 10 = Max 50 Marks · A4 Landscape'
                : 'D-Score (10.00) + E-Score (10.00) = Max 20.00 · A4 Landscape'}
            </span>
          </div>

          {/* Table Header Preview */}
          <div className="p-3 overflow-x-auto">
            {wbbpePreviewTab === 'yoga' ? (
              <table className="w-full min-w-[780px] border-collapse text-[10px] text-center">
                <thead>
                  <tr>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-1.5 py-1 font-bold">Bib No.</th>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-2 py-1 font-bold text-left">Competitor Name</th>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-2 py-1 font-bold text-left">Sub-Division</th>
                    <th colSpan={5} className="border border-slate-700 bg-blue-100 text-blue-950 py-1 font-bold">ASANA 1 (Grp 1)</th>
                    <th colSpan={5} className="border border-slate-700 bg-emerald-100 text-emerald-950 py-1 font-bold">ASANA 2 (Grp 1)</th>
                    <th colSpan={5} className="border border-slate-700 bg-amber-100 text-amber-950 py-1 font-bold">ASANA 3 (Grp 2)</th>
                    <th colSpan={5} className="border border-slate-700 bg-pink-100 text-pink-950 py-1 font-bold">ASANA 4 (Grp 3)</th>
                    <th colSpan={5} className="border border-slate-700 bg-indigo-100 text-indigo-950 py-1 font-bold">ASANA 5 (Choice)</th>
                    <th rowSpan={2} className="border border-slate-700 bg-pink-50 text-slate-900 px-1.5 py-1 font-extrabold">TOTAL<br />(Max 50)</th>
                  </tr>
                  <tr>
                    {[
                      'bg-blue-100',
                      'bg-emerald-100',
                      'bg-amber-100',
                      'bg-pink-100',
                      'bg-indigo-100',
                    ].map((tBg, gIdx) => (
                      <Fragment key={gIdx}>
                        <th className="border border-slate-700 bg-white px-1 py-0.5 font-normal">Ap</th>
                        <th className="border border-slate-700 bg-white px-1 py-0.5 font-normal">Po</th>
                        <th className="border border-slate-700 bg-white px-1 py-0.5 font-normal">Re</th>
                        <th className="border border-slate-700 bg-white px-1 py-0.5 font-normal">Rt</th>
                        <th className={`border border-slate-700 ${tBg} px-1 py-0.5 font-bold`}>T</th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
              </table>
            ) : (
              <table className="w-full min-w-[780px] border-collapse text-[10px] text-center">
                <thead>
                  <tr>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-1.5 py-1 font-bold">Bib No.</th>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-2 py-1 font-bold text-left">Competitor Name &amp; Sub-Division</th>
                    <th rowSpan={2} className="border border-slate-700 bg-slate-100 px-1.5 py-1 font-bold">M/F</th>
                    <th colSpan={7} className="border border-slate-700 bg-sky-100 text-sky-950 py-1 font-bold">
                      D SCORE (Difficulty) - Max 10.00
                    </th>
                    <th colSpan={7} className="border border-slate-700 bg-emerald-100 text-emerald-950 py-1 font-bold">
                      E SCORE (Execution) - Max 10.00
                    </th>
                    <th rowSpan={2} className="border border-slate-700 bg-yellow-200 text-slate-900 px-2 py-1 font-extrabold">
                      FINAL SCORE<br />(Max 20)
                    </th>
                  </tr>
                  <tr>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">E.V.<br />(7.8)</th>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">EGR I<br />(0.5)</th>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">EGR II<br />(0.5)</th>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">EGR III<br />(0.5)</th>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">EGR IV<br />(0.5)</th>
                    <th className="border border-slate-700 bg-sky-50 px-1 py-0.5">Bonus<br />(0.2)</th>
                    <th className="border border-slate-700 bg-sky-100 text-sky-950 px-1.5 py-0.5 font-bold">Total D</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Base<br />(10)</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Sm.<br />(-0.1)</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Med.<br />(-0.3)</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Lg.<br />(-0.5)</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Fall<br />(-1.0)</th>
                    <th className="border border-slate-700 bg-emerald-50 px-1 py-0.5">Other<br />Ded.</th>
                    <th className="border border-slate-700 bg-emerald-100 text-emerald-950 px-1.5 py-0.5 font-bold">Total E</th>
                  </tr>
                </thead>
              </table>
            )}
          </div>

          {/* Exact 3-Column Official Rules Printed on the Marking Sheet */}
          <div className="border-t border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px] text-slate-700">
            {(wbbpePreviewTab === 'yoga' ? WBBPE_YOGA_RULES_COLUMNS : WBBPE_GYMNASTICS_RULES_COLUMNS).map((col) => (
              <div key={col.title} className="space-y-1.5">
                <h5 className="font-bold text-slate-900 underline underline-offset-2">{col.title}</h5>
                <ul className={`space-y-1 pl-4 ${wbbpePreviewTab === 'yoga' ? 'list-disc' : 'list-[square]'}`}>
                  {col.items.map((item, idx) => (
                    <li key={idx} className={item.italic ? 'italic' : undefined}>
                      {item.boldPrefix && <strong className="text-slate-900">{item.boldPrefix}</strong>}
                      {item.text}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* FEATURED: Official Bengali Food Coupon Generator (3 Color-Coded Types · 10-50 / A4 · Verifiable QR) */}
      <BengaliFoodCouponStudio />

      {/* FEATURED: Circle Sports QR Coupon Studio */}
      <div className="bg-white border-2 border-ochre-deep/20 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
              <QrCode className="size-4" />
              Circle Sports QR Coupon Studio · Color-Coded · Custom 9–40 / A4 Sheet &amp; Named Passes
            </div>
            <h3 className="font-display text-xl font-extrabold text-ochre-deep">
              Circle Sports QR Coupon Generator (Coffee · Lunch · Tea &amp; Snacks · Guest &amp; Judges)
            </h3>
            <p className="text-xs text-ink-muted">
              Generate clean, attractive <strong>nameless Coffee (Teachers &amp; Guests) &amp; Lunch (Students &amp; Teachers)</strong> QR coupons with small Circle Sports logo, Date, Venue, unique Serial No. &amp; QR Code (<strong>9 to 40 per A4 page</strong>), or detailed 8-per-page named/blank passes.
            </p>
          </div>
          <div className="w-full lg:w-56 shrink-0">
            <label className="block text-[11px] font-bold text-ink-muted mb-1 uppercase tracking-wide">
              Coupon Valid Date
            </label>
            <input
              type="text"
              value={couponDate}
              onChange={(e) => setCouponDate(e.target.value)}
              placeholder="03rd December 2026"
              className="w-full px-3 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep"
            />
          </div>
        </div>

        {/* 4 Dedicated Coupon Category Tabs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveCouponTab('compact_nameless');
              setCouponNotice(null);
            }}
            className={`flex items-start gap-3 p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              activeCouponTab === 'compact_nameless'
                ? 'border-amber-800 bg-amber-50/80 shadow-xs'
                : 'border-line bg-surface hover:bg-white'
            }`}
          >
            <div className={`p-2 rounded-lg shrink-0 ${activeCouponTab === 'compact_nameless' ? 'bg-amber-900 text-white' : 'bg-white text-amber-900 border border-line'}`}>
              <LayoutGrid className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-amber-950">1. Coffee &amp; Lunch (9–40 / A4)</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Nameless QR + Serial + Logo + Date &amp; Venue · Coffee (Teachers &amp; Guests) &amp; Lunch (Students &amp; Teachers).
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCouponTab('tea_teachers');
              setCouponNotice(null);
            }}
            className={`flex items-start gap-3 p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              activeCouponTab === 'tea_teachers'
                ? 'border-teal-700 bg-teal-50/70 shadow-xs'
                : 'border-line bg-surface hover:bg-white'
            }`}
          >
            <div className={`p-2 rounded-lg shrink-0 ${activeCouponTab === 'tea_teachers' ? 'bg-teal-700 text-white' : 'bg-white text-teal-700 border border-line'}`}>
              <Coffee className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-teal-900">2. Tea &amp; Snacks (Teachers)</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Separate teal QR coupons strictly for Teachers — With Name or Blank (8/A4).
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCouponTab('lunch_all');
              setCouponNotice(null);
            }}
            className={`flex items-start gap-3 p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              activeCouponTab === 'lunch_all'
                ? 'border-saffron bg-saffron-soft/60 shadow-xs'
                : 'border-line bg-surface hover:bg-white'
            }`}
          >
            <div className={`p-2 rounded-lg shrink-0 ${activeCouponTab === 'lunch_all' ? 'bg-saffron text-white' : 'bg-white text-saffron border border-line'}`}>
              <Utensils className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-ochre-deep">3. Lunch (Named / Blank)</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Green (Teacher) &amp; Saffron (Student) Lunch QR coupons — With Name or Blank (8/A4).
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCouponTab('guest_judge');
              setCouponNotice(null);
            }}
            className={`flex items-start gap-3 p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
              activeCouponTab === 'guest_judge'
                ? 'border-blue-900 bg-blue-50/70 shadow-xs'
                : 'border-line bg-surface hover:bg-white'
            }`}
          >
            <div className={`p-2 rounded-lg shrink-0 ${activeCouponTab === 'guest_judge' ? 'bg-blue-900 text-white' : 'bg-white text-blue-900 border border-line'}`}>
              <Award className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-blue-950">4. Guest &amp; Judges (Manual)</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Navy (Guest) &amp; Crimson (Judge) QR coupons — Manual Name List or Blank Batch (8/A4).
              </p>
            </div>
          </button>
        </div>

        {/* TAB 1: NAMELESS COFFEE (TEACHERS & GUESTS) & LUNCH (STUDENTS & TEACHERS) — 9 TO 40 PER A4 */}
        {activeCouponTab === 'compact_nameless' && (
          <div className="space-y-4 rounded-xl border border-amber-300/80 bg-amber-50/35 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-full bg-amber-900" />
                <h4 className="text-sm font-bold text-amber-950">
                  Compact Nameless QR Coupon Sheet — Coffee (Teachers &amp; Guests) &amp; Lunch (Students &amp; Teachers)
                </h4>
              </div>
              <span className="text-[11px] font-mono font-bold text-amber-900 bg-white border border-amber-300 px-2.5 py-0.5 rounded">
                {compactGridPreview.cols} cols × {compactGridPreview.rows} rows · {compactGridPreview.perPage} / A4 Page
              </span>
            </div>

            {/* Category Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setCompactPreset('coffee_tg')}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                  compactPreset === 'coffee_tg'
                    ? 'border-amber-900 bg-white shadow-xs'
                    : 'border-line bg-white/70 hover:bg-white'
                }`}
              >
                <Coffee className={`size-4 shrink-0 ${compactPreset === 'coffee_tg' ? 'text-amber-900' : 'text-ink-muted'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-amber-950">Coffee — Teachers &amp; Guests</p>
                  <p className="text-[11px] text-ink-muted">Espresso (Teacher) &amp; Royal Navy (Guest)</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCompactPreset('lunch_st')}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                  compactPreset === 'lunch_st'
                    ? 'border-saffron bg-white shadow-xs'
                    : 'border-line bg-white/70 hover:bg-white'
                }`}
              >
                <Utensils className={`size-4 shrink-0 ${compactPreset === 'lunch_st' ? 'text-saffron' : 'text-ink-muted'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-ochre-deep">Lunch — Students &amp; Teachers</p>
                  <p className="text-[11px] text-ink-muted">Saffron (Student) &amp; Emerald (Teacher)</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCompactPreset('all_combined')}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                  compactPreset === 'all_combined'
                    ? 'border-emerald-800 bg-white shadow-xs'
                    : 'border-line bg-white/70 hover:bg-white'
                }`}
              >
                <LayoutGrid className={`size-4 shrink-0 ${compactPreset === 'all_combined' ? 'text-emerald-800' : 'text-ink-muted'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-emerald-950">Both Coffee &amp; Lunch Pack</p>
                  <p className="text-[11px] text-ink-muted">Generate all 4 series in one PDF</p>
                </div>
              </button>
            </div>

            {/* A4 Density Control (Min 9 - Max 40) + Venue */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white border border-amber-200/90 rounded-xl p-4">
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-amber-950">
                    Coupons per Single A4 Page (Min {MIN_COMPACT_COUPONS_PER_PAGE} – Max {MAX_COMPACT_COUPONS_PER_PAGE})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={MIN_COMPACT_COUPONS_PER_PAGE}
                      max={MAX_COMPACT_COUPONS_PER_PAGE}
                      value={compactPerPage}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isNaN(raw)) {
                          setCompactPerPage(Math.min(MAX_COMPACT_COUPONS_PER_PAGE, Math.max(1, raw)));
                        }
                      }}
                      onBlur={() => setCompactPerPage((prev) => clampCompactCouponsPerPage(prev))}
                      className="w-16 px-2 py-1 rounded-md border border-amber-400 bg-amber-50/50 text-center font-mono text-sm font-extrabold text-amber-950"
                    />
                    <span className="text-[11px] font-semibold text-ink-muted">/ A4 page</span>
                  </div>
                </div>

                <input
                  type="range"
                  min={MIN_COMPACT_COUPONS_PER_PAGE}
                  max={MAX_COMPACT_COUPONS_PER_PAGE}
                  step={1}
                  value={clampCompactCouponsPerPage(compactPerPage)}
                  onChange={(e) => setCompactPerPage(clampCompactCouponsPerPage(Number(e.target.value)))}
                  className="w-full accent-amber-800 cursor-pointer"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-ink-muted mr-1">Quick presets:</span>
                  {[9, 12, 16, 20, 24, 25, 30, 36, 40].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCompactPerPage(preset)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer ${
                        clampCompactCouponsPerPage(compactPerPage) === preset
                          ? 'bg-amber-900 text-white'
                          : 'bg-surface border border-line text-ink hover:bg-amber-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-ink-muted">
                  A4 Landscape Grid: <strong>{compactGridPreview.cols} columns × {compactGridPreview.rows} rows</strong> · Card size <strong>{compactGridPreview.cardW.toFixed(0)} × {compactGridPreview.cardH.toFixed(0)} mm</strong> · Crisp scannable QR at every density from 9 to 40.
                </p>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-between gap-3">
                <div>
                  <label className="block text-xs font-bold text-amber-950 mb-1">
                    Venue Printed on Coupon
                  </label>
                  <input
                    type="text"
                    value={compactVenue}
                    onChange={(e) => setCompactVenue(e.target.value)}
                    placeholder="Barasat District Stadium, North 24 Parganas"
                    className="w-full px-3 py-2 rounded-lg border border-line bg-surface text-xs font-semibold text-ink"
                  />
                  <p className="text-[11px] text-ink-muted mt-1">
                    Date is taken from the <strong>Coupon Valid Date</strong> field above ({couponDate || '03rd December 2026'}).
                  </p>
                </div>

                {/* Live Mini Nameless Coupon Visual Preview */}
                <div className="rounded-lg border border-dashed border-amber-400/90 p-2 bg-amber-50/40">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-900 mb-1.5">
                    Card Design Preview (Strictly No Name / No Blank Lines)
                  </p>
                  <div className="rounded-md overflow-hidden border border-amber-700/40 bg-[#FDF7F0] shadow-2xs">
                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-white ${
                        compactPreset === 'lunch_st' ? 'bg-[#C2410C]' : 'bg-[#5C2C16]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={OFFICIAL_MEET_LOGO_PATH}
                          alt="Circle Sports Logo"
                          className="size-6 rounded-full bg-white p-0.5 object-contain border border-amber-300 shrink-0"
                        />
                        <div className="min-w-0 leading-tight">
                          <p className="text-[8px] font-bold text-amber-200 tracking-wide truncate">
                            DPSC NORTH 24 PARGANAS SPORTS 2026
                          </p>
                          <p className="text-[11px] font-extrabold tracking-tight truncate">
                            {compactPreset === 'lunch_st' ? 'LUNCH COUPON' : 'COFFEE COUPON'}
                          </p>
                        </div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-amber-300 text-amber-950 text-[9px] font-extrabold shrink-0">
                        {compactPreset === 'lunch_st' ? 'STUDENT' : 'TEACHER'}
                      </span>
                    </div>
                    <div className="h-0.5 bg-amber-400" />
                    <div className="flex items-center justify-between gap-2.5 p-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="inline-block px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 font-mono text-[10px] font-extrabold text-amber-950">
                          SL: {compactPreset === 'lunch_st' ? `N24P-LNH-STU-${padSerial(compactLunchStudentStartSl)}` : `N24P-COF-TCH-${padSerial(compactCoffeeTeacherStartSl)}`}
                        </div>
                        <p className="text-[10px] text-ink font-semibold truncate">
                          <span className="text-amber-900 font-bold">DATE:</span> {couponDate || '03rd December 2026'}
                        </p>
                        <p className="text-[10px] text-ink-muted truncate">
                          <span className="text-amber-900 font-bold">VENUE:</span> {compactVenue || portalConfig.venue}
                        </p>
                      </div>
                      <div className="p-1.5 rounded bg-white border border-amber-300 shrink-0 flex flex-col items-center">
                        <QrCode className="size-9 text-amber-950" />
                        <span className="text-[7px] font-bold text-amber-900 mt-0.5">UNIQUE QR</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Coupon Quantities & Serial Numbers */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(compactPreset === 'coffee_tg' || compactPreset === 'all_combined') && (
                <>
                  <div className="bg-white border border-amber-300/80 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#5C2C16]">
                        <span className="size-2.5 rounded-full bg-[#5C2C16]" />
                        Coffee — Teachers
                      </span>
                      <span className="text-[11px] font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        N24P-COF-TCH-{padSerial(compactCoffeeTeacherStartSl)}+
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Quantity</label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={compactCoffeeTeacherCount}
                          onChange={(e) => setCompactCoffeeTeacherCount(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={compactCoffeeTeacherStartSl}
                          onChange={(e) => setCompactCoffeeTeacherStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-blue-200 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-950">
                        <span className="size-2.5 rounded-full bg-blue-900" />
                        Coffee — Guests
                      </span>
                      <span className="text-[11px] font-mono font-bold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        N24P-COF-GST-{padSerial(compactCoffeeGuestStartSl)}+
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Quantity</label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={compactCoffeeGuestCount}
                          onChange={(e) => setCompactCoffeeGuestCount(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={compactCoffeeGuestStartSl}
                          onChange={(e) => setCompactCoffeeGuestStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {(compactPreset === 'lunch_st' || compactPreset === 'all_combined') && (
                <>
                  <div className="bg-white border border-orange-200 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ochre-deep">
                        <span className="size-2.5 rounded-full bg-[#C2410C]" />
                        Lunch — Students
                      </span>
                      <span className="text-[11px] font-mono font-bold text-ochre-deep bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">
                        N24P-LNH-STU-{padSerial(compactLunchStudentStartSl)}+
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Quantity</label>
                        <input
                          type="number"
                          min={0}
                          max={1500}
                          value={compactLunchStudentCount}
                          onChange={(e) => setCompactLunchStudentCount(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={compactLunchStudentStartSl}
                          onChange={(e) => setCompactLunchStudentStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-emerald-200 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                        <span className="size-2.5 rounded-full bg-[#14532D]" />
                        Lunch — Teachers
                      </span>
                      <span className="text-[11px] font-mono font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        N24P-LNH-TCH-{padSerial(compactLunchTeacherStartSl)}+
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Quantity</label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={compactLunchTeacherCount}
                          onChange={(e) => setCompactLunchTeacherCount(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={compactLunchTeacherStartSl}
                          onChange={(e) => setCompactLunchTeacherStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-1.5 rounded-lg border border-line text-sm font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-ink-muted">
                <strong className="text-amber-950">{compactTotalCount}</strong> unique QR coupons ·{' '}
                <strong className="text-amber-950">{compactGridPreview.perPage}</strong> per A4 page →{' '}
                <strong className="text-amber-950">{compactTotalPages}</strong> A4 page{compactTotalPages === 1 ? '' : 's'} (Landscape) · Zero name fields
              </div>
              <button
                type="button"
                disabled={generatingCoupons || compactTotalCount === 0}
                onClick={() => void handleGenerateCompactCoupons()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-900 text-white text-xs sm:text-sm font-bold hover:bg-amber-950 disabled:opacity-50 cursor-pointer"
              >
                <QrCode className="size-4 text-gold" />
                {generatingCoupons
                  ? 'Generating Nameless QR Coupons PDF...'
                  : `Generate Nameless QR PDF (${compactTotalCount} · ${compactGridPreview.perPage}/A4)`}
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: TEA & SNACKS (TEACHERS ONLY) */}
        {activeCouponTab === 'tea_teachers' && (
          <div className="space-y-4 rounded-xl border border-teal-200 bg-teal-50/30 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-full bg-teal-700" />
                <h4 className="text-sm font-bold text-teal-950">
                  Separate Tea &amp; Snacks QR Coupon — Teachers Only
                </h4>
              </div>
              <span className="text-[11px] font-mono font-bold text-teal-800 bg-white border border-teal-200 px-2.5 py-0.5 rounded">
                SL Series: N24P-TEA-TCH-{padSerial(teaStartSl)}+
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Coupon Heading</label>
                <input
                  type="text"
                  value={teaTitle}
                  onChange={(e) => setTeaTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Coupon Format (Name Option)</label>
                <select
                  value={teaNameMode}
                  onChange={(e) => setTeaNameMode(e.target.value as 'named' | 'blank')}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-teal-900"
                >
                  <option value="named">With Name (Auto-Filled Teachers)</option>
                  <option value="blank">Without Name (Blank — SL No. &amp; QR Only)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Starting SL No.</label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={teaStartSl}
                  onChange={(e) => setTeaStartSl(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white border border-teal-200/80 rounded-lg p-3.5">
              {teaNameMode === 'named' ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Select Teachers List Source</label>
                  <select
                    value={teaTeacherSource}
                    onChange={(e) => setTeaTeacherSource(e.target.value as 'all_directory' | 'present_only' | 'logged_only')}
                    className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-medium text-ink"
                  >
                    <option value="all_directory">
                      All Circle Teachers ({CIRCLE_TEACHER_DIRECTORY.length}) + Committee &amp; Convenors
                    </option>
                    <option value="present_only">
                      Present / On-Duty Teachers Only ({teachers.filter((t) => t.status === 'present' || t.status === 'on_duty').length})
                    </option>
                    <option value="logged_only">
                      Logged Attendance ({teachers.length}) + Committee ({portalConfig.committeeMembers.length}) + Convenors ({registrations.length})
                    </option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">
                    No. of Blank Tea &amp; Snacks Coupons (Teachers Only)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={teaBlankCount}
                    onChange={(e) => setTeaBlankCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-ink-muted">
                {teaNameMode === 'named'
                  ? 'Prints teacher name, school/designation, unique N24P-TEA-TCH serial number, and scannable QR code (Teachers Only).'
                  : 'Prints blank Tea & Snacks coupons with dashed cut lines, unique N24P-TEA-TCH serial numbers, and scannable QR codes.'}
              </p>
              <button
                type="button"
                disabled={generatingCoupons}
                onClick={() => void handleGenerateTeaTeachersCoupons()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-bold hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                <Coffee className="size-4" />
                {generatingCoupons
                  ? 'Generating Tea & Snacks QR PDF...'
                  : `Generate Tea & Snacks (${teaNameMode === 'named' ? 'With Name' : 'Without Name'}) PDF`}
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: LUNCH (TEACHERS & STUDENTS) */}
        {activeCouponTab === 'lunch_all' && (
          <div className="space-y-4 rounded-xl border border-saffron/30 bg-saffron-soft/25 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-full bg-saffron" />
                <h4 className="text-sm font-bold text-ochre-deep">
                  Lunch QR Coupon — Teachers &amp; Students
                </h4>
              </div>
              <span className="text-[11px] font-mono font-bold text-ochre-deep bg-white border border-saffron/30 px-2.5 py-0.5 rounded">
                SL Series: N24P-LNH-TCH / N24P-LNH-STU
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Coupon Heading</label>
                <input
                  type="text"
                  value={lunchTitle}
                  onChange={(e) => setLunchTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Lunch Coupon Audience</label>
                <select
                  value={lunchAudience}
                  onChange={(e) => setLunchAudience(e.target.value as 'BOTH' | 'TEACHER' | 'STUDENT')}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
                >
                  <option value="BOTH">Both Teachers &amp; Students</option>
                  <option value="TEACHER">Teachers Only (Forest Green Cards)</option>
                  <option value="STUDENT">Students Only (Saffron Cards)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Coupon Format (Name Option)</label>
                <select
                  value={lunchNameMode}
                  onChange={(e) => setLunchNameMode(e.target.value as 'named' | 'blank')}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
                >
                  <option value="named">With Name (Auto-Filled Roster)</option>
                  <option value="blank">Without Name (Blank — SL No. &amp; QR Only)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-line rounded-lg p-3.5">
              {lunchNameMode === 'blank' ? (
                <>
                  {(lunchAudience === 'TEACHER' || lunchAudience === 'BOTH') && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Blank Teacher Lunch Count</label>
                        <input
                          type="number"
                          min={1}
                          max={600}
                          value={lunchTeacherBlankCount}
                          onChange={(e) => setLunchTeacherBlankCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Teacher Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={lunchTeacherStartSl}
                          onChange={(e) => setLunchTeacherStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                    </>
                  )}
                  {(lunchAudience === 'STUDENT' || lunchAudience === 'BOTH') && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Blank Student Lunch Count</label>
                        <input
                          type="number"
                          min={1}
                          max={600}
                          value={lunchStudentBlankCount}
                          onChange={(e) => setLunchStudentBlankCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Student Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={lunchStudentStartSl}
                          onChange={(e) => setLunchStudentStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  {(lunchAudience === 'TEACHER' || lunchAudience === 'BOTH') && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Named Teachers Source</label>
                        <select
                          value={lunchTeacherSource}
                          onChange={(e) => setLunchTeacherSource(e.target.value as 'all_directory' | 'present_only' | 'logged_only')}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-medium text-ink"
                        >
                          <option value="all_directory">
                            All Circle Teachers ({CIRCLE_TEACHER_DIRECTORY.length}) + Committee &amp; Convenors
                          </option>
                          <option value="present_only">
                            Present / On-Duty Teachers ({teachers.filter((t) => t.status === 'present' || t.status === 'on_duty').length})
                          </option>
                          <option value="logged_only">
                            Logged ({teachers.length}) + Committee ({portalConfig.committeeMembers.length}) + Convenors ({registrations.length})
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Teacher Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={lunchTeacherStartSl}
                          onChange={(e) => setLunchTeacherStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                    </>
                  )}
                  {(lunchAudience === 'STUDENT' || lunchAudience === 'BOTH') && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Student Sub-Division Filter</label>
                        <select
                          value={lunchGpFilter}
                          onChange={(e) => setLunchGpFilter(e.target.value as PanchayatId | 'ALL')}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-medium text-ink"
                        >
                          <option value="ALL">All Registered Students ({students.length})</option>
                          {portalConfig.panchayats.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({students.filter((s) => s.panchayatId === p.id).length})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Student Starting SL No.</label>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={lunchStudentStartSl}
                          onChange={(e) => setLunchStudentStartSl(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono"
                        />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-ink-muted">
                {lunchNameMode === 'named'
                  ? 'Auto-fills Teacher & Student names, schools, chest numbers, and Sub-Divisions with distinct color-coded Lunch QR cards.'
                  : 'Generates numbered blank Lunch QR coupons (Forest Green for Teachers, Saffron for Students) ready for ground counter distribution.'}
              </p>
              <button
                type="button"
                disabled={generatingCoupons}
                onClick={() => void handleGenerateLunchCoupons()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-ochre-deep text-white text-xs sm:text-sm font-bold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
              >
                <Utensils className="size-4 text-gold" />
                {generatingCoupons
                  ? 'Generating Lunch QR PDF...'
                  : `Generate Lunch (${lunchNameMode === 'named' ? 'With Name' : 'Without Name'}) PDF`}
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: GUEST & JUDGES (MANUAL COUPON GENERATOR) */}
        {activeCouponTab === 'guest_judge' && (
          <div className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/35 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-full bg-blue-900" />
                <h4 className="text-sm font-bold text-blue-950">
                  Guest &amp; Judges Manual QR Coupon Generator
                </h4>
              </div>
              <div className="inline-flex rounded-lg border border-blue-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setGjMode('manual_named');
                    setCouponNotice(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    gjMode === 'manual_named' ? 'bg-blue-900 text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Manual Named Entries
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGjMode('blank_batch');
                    setCouponNotice(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    gjMode === 'blank_batch' ? 'bg-blue-900 text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Blank Numbered Batch
                </button>
              </div>
            </div>

            {gjMode === 'manual_named' ? (
              <div className="space-y-3">
                {/* Manual Entry Form */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 bg-white border border-blue-200/80 rounded-lg p-3.5 items-end">
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Category</label>
                    <select
                      value={gjDraftRole}
                      onChange={(e) => setGjDraftRole(e.target.value as 'GUEST' | 'JUDGE')}
                      className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-bold text-blue-950"
                    >
                      <option value="GUEST">Guest (VIP)</option>
                      <option value="JUDGE">Judge / Official</option>
                    </select>
                  </div>
                  <div className="lg:col-span-3">
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Full Name *</label>
                    <input
                      type="text"
                      value={gjDraftName}
                      onChange={(e) => setGjDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddManualGuestJudge();
                        }
                      }}
                      placeholder={gjDraftRole === 'GUEST' ? 'e.g. Sri Subhankar Basu' : 'e.g. Sri Tapas Das'}
                      className="w-full px-3 py-2 rounded-lg border border-line text-xs"
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <label className="block text-xs font-semibold text-ink-muted mb-1">
                      {gjDraftRole === 'GUEST' ? 'Designation / Office' : 'Assigned Event / Desk'}
                    </label>
                    <input
                      type="text"
                      value={gjDraftDesignation}
                      onChange={(e) => setGjDraftDesignation(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddManualGuestJudge();
                        }
                      }}
                      placeholder={gjDraftRole === 'GUEST' ? 'SI of Schools / Sabhadhipati' : 'Chief Track Judge / Yoga'}
                      className="w-full px-3 py-2 rounded-lg border border-line text-xs"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Meal Pass</label>
                    <select
                      value={gjDraftMeal}
                      onChange={(e) => setGjDraftMeal(e.target.value as ManualMealType)}
                      className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                    >
                      <option value="VIP_BOTH">Tea, Snacks &amp; Lunch</option>
                      <option value="LUNCH">Lunch Only</option>
                      <option value="TEA_SNACKS">Tea &amp; Snacks Only</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddManualGuestJudge}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-bold hover:bg-blue-950 cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                      Add to List
                    </button>
                  </div>
                </div>

                {/* Starting SL controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between gap-3 bg-white border border-line rounded-lg px-3 py-2">
                    <span className="text-xs font-semibold text-blue-950">Guest Starting SL (<span className="font-mono">N24P-GST-</span>)</span>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={gjGuestStartSl}
                      onChange={(e) => setGjGuestStartSl(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 px-2.5 py-1 rounded border border-line text-xs font-mono text-right"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 bg-white border border-line rounded-lg px-3 py-2">
                    <span className="text-xs font-semibold text-red-900">Judge Starting SL (<span className="font-mono">N24P-JDG-</span>)</span>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={gjJudgeStartSl}
                      onChange={(e) => setGjJudgeStartSl(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 px-2.5 py-1 rounded border border-line text-xs font-mono text-right"
                    />
                  </div>
                </div>

                {/* Queued Manual Entries Table */}
                {gjEntries.length > 0 ? (
                  <div className="bg-white border border-line rounded-lg overflow-hidden">
                    <div className="flex items-center justify-between px-3.5 py-2 bg-surface border-b border-line">
                      <span className="text-xs font-bold text-ochre-deep">
                        Manual Coupon Queue ({gjEntries.length} {gjEntries.length === 1 ? 'entry' : 'entries'})
                      </span>
                      <button
                        type="button"
                        onClick={() => setGjEntries([])}
                        className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-line">
                      {gjEntries.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                entry.role === 'GUEST'
                                  ? 'bg-blue-900 text-white'
                                  : 'bg-red-800 text-white'
                              }`}
                            >
                              {entry.role}
                            </span>
                            <span className="font-bold text-ink">{entry.name}</span>
                            {entry.designation && (
                              <span className="text-ink-muted">— {entry.designation}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[11px] font-semibold text-ochre-deep bg-surface px-2 py-0.5 rounded border border-line">
                              {mealLabelForManual(entry.mealType)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setGjEntries((prev) => prev.filter((item) => item.id !== entry.id))}
                              className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              title="Remove entry"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-dashed border-blue-300 rounded-lg p-4 text-center text-xs text-ink-muted">
                    No Guests or Judges added yet. Enter a name above and click <strong>Add to List</strong> to build custom named QR coupons, or switch to <strong>Blank Numbered Batch</strong>.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white border border-blue-200/80 rounded-lg p-3.5">
                <div>
                  <label className="block text-xs font-semibold text-blue-950 mb-1">Blank Guest Coupons</label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={gjBlankGuestCount}
                    onChange={(e) => setGjBlankGuestCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-blue-950 mb-1">Guest Starting SL</label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={gjGuestStartSl}
                    onChange={(e) => setGjGuestStartSl(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-red-900 mb-1">Blank Judge Coupons</label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={gjBlankJudgeCount}
                    onChange={(e) => setGjBlankJudgeCount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-red-900 mb-1">Judge Starting SL</label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={gjJudgeStartSl}
                    onChange={(e) => setGjJudgeStartSl(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Meal Pass Type</label>
                  <select
                    value={gjBlankMeal}
                    onChange={(e) => setGjBlankMeal(e.target.value as ManualMealType)}
                    className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink"
                  >
                    <option value="VIP_BOTH">Tea, Snacks &amp; Lunch</option>
                    <option value="LUNCH">Lunch Only</option>
                    <option value="TEA_SNACKS">Tea &amp; Snacks Only</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-ink-muted">
                {gjMode === 'manual_named'
                  ? 'Generates named Royal Navy (Guest) & Crimson (Judge) QR coupons with unique N24P-GST / N24P-JDG serial numbers.'
                  : `Generates ${gjBlankGuestCount} Blank Guest + ${gjBlankJudgeCount} Blank Judge QR coupons ready for manual issue on Circle Sports Day.`}
              </p>
              <button
                type="button"
                disabled={generatingCoupons}
                onClick={() => void handleGenerateGuestJudgeCoupons()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-900 text-white text-xs sm:text-sm font-bold hover:bg-blue-950 disabled:opacity-50 cursor-pointer"
              >
                <QrCode className="size-4 text-gold" />
                {generatingCoupons
                  ? 'Generating Guest & Judges PDF...'
                  : gjMode === 'manual_named'
                  ? `Generate Guest & Judges QR PDF (${gjEntries.length})`
                  : `Generate Blank Guest & Judges PDF (${gjBlankGuestCount + gjBlankJudgeCount})`}
              </button>
            </div>
          </div>
        )}

        {couponNotice && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs font-medium text-amber-950">
            {couponNotice}
          </div>
        )}
      </div>

      {/* 1. Official 32-Slot Forwarding Format */}
      <div className="bg-white border border-line rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <img
            src={OFFICIAL_MEET_LOGO_PATH}
            alt="DPSC North 24 Parganas Official Logo"
            className="size-12 rounded-full object-contain border border-amber-300 bg-white p-0.5 shrink-0"
          />
          <div>
            <p className="text-xs font-semibold text-saffron">Official Forwarding Format · 32 Slots (S.L. 1 – 32) · Vedic Style</p>
            <h3 className="font-display text-lg font-bold text-ochre-deep">
              District Level Sports Meet-2026 — DPSC, North 24 Parganas Event Sheet PDF
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Generates the official landscape 32-row 1st Position sheet with the DPSC logo, each participant&apos;s School, Circle &amp; Sub-Division, and Secretary &amp; Chairman DPSC signatures.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division Scope</label>
            <select
              value={sheetGpFilter}
              onChange={(e) => setSheetGpFilter(e.target.value as PanchayatId | 'ALL')}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">All 4 Sub-Divisions</option>
              {portalConfig.panchayats.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Total Teachers</label>
            <input
              type="number"
              min={0}
              max={500}
              value={sheetTeachers}
              onChange={(e) => setSheetTeachers(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void generateOfficialCircleSheetPdf(allResults, students, portalConfig, {
                  mode: 'winners',
                  totalTeachers: sheetTeachers,
                  panchayatFilter: sheetGpFilter,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover cursor-pointer"
            >
              <Download className="size-3.5" />
              Auto-Filled (1st Place) PDF
            </button>
            <button
              type="button"
              onClick={() =>
                void generateOfficialCircleSheetPdf(allResults, students, portalConfig, {
                  mode: 'blank',
                  totalTeachers: 0,
                  panchayatFilter: sheetGpFilter,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong cursor-pointer"
            >
              <FileText className="size-3.5" />
              Blank 32-Row Sheet PDF
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Remaining Official PDF Generators */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Single Event Judge Marking Sheet & Call Room Sheet */}
        <div className="bg-white border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-ochre-deep">
              <ClipboardList className="size-4 text-saffron" />
              <h3 className="font-display font-bold text-base">
                Single Event Judge Marking &amp; Call Sheet (Logo + QR)
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Select Event</label>
              <select
                value={judgeEventId}
                onChange={(e) => setJudgeEventId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                {portalConfig.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    Group {ev.groupCode} — {ev.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sheet Format</label>
              <select
                value={singleSheetMode}
                onChange={(e) => setSingleSheetMode(e.target.value as SheetMode)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
              >
                <option value="judge">Judge Marking Sheet</option>
                <option value="call">Call Room / Marshalling Sheet</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Category</label>
              <select
                value={judgeGenderMode}
                onChange={(e) => setJudgeGenderMode(e.target.value as 'BOTH' | 'Boys' | 'Girls')}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="BOTH">Boys &amp; Girls (separate pages)</option>
                <option value="Boys">Boys Only</option>
                <option value="Girls">Girls Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Participant Arrangement</label>
              <select
                value={participantSortOrder}
                onChange={(e) => setParticipantSortOrder(e.target.value as ParticipantSortOrder)}
                className="w-full px-3 py-2 rounded-lg border border-saffron/50 bg-saffron-soft/30 text-sm font-semibold text-ochre-deep"
              >
                {PARTICIPANT_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division Scope</label>
              <select
                value={singleEventGpFilter}
                onChange={(e) => setSingleEventGpFilter(e.target.value as PanchayatId | 'ALL')}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="ALL">All 4 Sub-Divisions</option>
                {portalConfig.panchayats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.nameBn})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">PDF Font Style</label>
              <select
                value={pdfFontStyle}
                onChange={(e) => setPdfFontStyle(e.target.value as PdfFontStyle)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink"
              >
                {PDF_FONT_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Long/High Jump &amp; Walk-in Rows</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={jumpAttemptCount}
                  onChange={(e) => setJumpAttemptCount(Number(e.target.value) as 6 | 7 | 8)}
                  aria-label="Long/High Jump Columns"
                  className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                >
                  <option value={8}>8 Jumps</option>
                  <option value={7}>7 Jumps</option>
                  <option value={6}>6 Jumps</option>
                </select>
                <select
                  value={extraBlankRows}
                  onChange={(e) => setExtraBlankRows(Number(e.target.value))}
                  aria-label="Extra Blank Rows"
                  className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-xs font-medium text-ink"
                >
                  <option value={0}>+0 Blank</option>
                  <option value={2}>+2 Blank</option>
                  <option value={4}>+4 Blank</option>
                  <option value={6}>+6 Blank</option>
                  <option value={8}>+8 Blank</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={generatingSingleSheet || generatingSingleBlank}
              onClick={async () => {
                setGeneratingSingleSheet(true);
                try {
                  await generateEventCallResultSheetPdf(judgeEventId, judgeGenderMode, students, portalConfig, {
                    jumpAttempts: jumpAttemptCount,
                    fontStyle: pdfFontStyle,
                    sheetMode: singleSheetMode,
                    sortOrder: participantSortOrder,
                    panchayatFilter: singleEventGpFilter,
                    extraBlankRows,
                  });
                } finally {
                  setGeneratingSingleSheet(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
            >
              <Download className="size-3.5" />
              {generatingSingleSheet
                ? 'Generating PDF...'
                : singleSheetMode === 'call'
                ? 'Download Call Room Sheet PDF'
                : 'Download Judge Marking Sheet PDF'}
            </button>
            <button
              type="button"
              disabled={generatingSingleSheet || generatingSingleBlank}
              onClick={async () => {
                setGeneratingSingleBlank(true);
                try {
                  await generateEventCallResultSheetPdf(judgeEventId, judgeGenderMode, students, portalConfig, {
                    jumpAttempts: jumpAttemptCount,
                    fontStyle: pdfFontStyle,
                    sheetMode: singleSheetMode,
                    sortOrder: participantSortOrder,
                    extraBlankRows: Math.max(10, extraBlankRows),
                    blankOnly: true,
                  });
                } finally {
                  setGeneratingSingleBlank(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong disabled:opacity-60 cursor-pointer"
            >
              <FileText className="size-3.5 text-saffron" />
              {generatingSingleBlank ? 'Generating...' : 'Blank Sheet PDF'}
            </button>
          </div>
        </div>

        {/* 3. Tiffin & Refreshment Distribution Sheet */}
        <div className="bg-white border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-ochre-deep">
            <Utensils className="size-4 text-saffron" />
            <h3 className="font-display font-bold text-base">Tiffin &amp; Refreshment Distribution Sheet</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { key: 'teachersPerSchool', label: 'Teachers / School' },
              { key: 'officials', label: 'Officials / Judges' },
              { key: 'guests', label: 'Guests / VIPs' },
              { key: 'extraBuffer', label: 'Extra Buffer' },
            ].map((item) => (
              <div key={item.key}>
                <label className="block text-xs font-semibold text-ink-muted mb-1">{item.label}</label>
                <input
                  type="number"
                  min={0}
                  value={tiffinCounts[item.key as keyof typeof tiffinCounts]}
                  onChange={(e) =>
                    setTiffinCounts((prev) => ({ ...prev, [item.key]: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-line text-sm font-mono"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => generateTiffinDistributionPdf(registrations, portalConfig, tiffinCounts)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
          >
            <Download className="size-3.5" />
            Download Tiffin Distribution PDF
          </button>
        </div>

        {/* 4. Chest Number Master Sheet & Printable Jersey Bibs */}
        <div className="bg-white border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-ochre-deep">
            <Tag className="size-4 text-saffron" />
            <h3 className="font-display font-bold text-base">Chest Number Master Sheet &amp; Jersey Bibs</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Age Group Filter</label>
              <select
                value={chestGroup}
                onChange={(e) => setChestGroup(e.target.value as GroupCode | 'ALL')}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="ALL">All Groups (A, B &amp; C)</option>
                <option value="A">Group A Only</option>
                <option value="B">Group B Only</option>
                <option value="C">Group C Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division</label>
              <select
                value={chestGp}
                onChange={(e) => setChestGp(e.target.value as PanchayatId | 'ALL')}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="ALL">All 4 Sub-Divisions</option>
                {portalConfig.panchayats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => generateChestMasterPdf(students, portalConfig, chestGroup, chestGp)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
            >
              <Download className="size-3.5" />
              Chest No. Master PDF
            </button>
            <button
              type="button"
              onClick={() => generatePrintableBibsPdf(students, portalConfig, chestGroup, chestGp)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover cursor-pointer"
            >
              <Printer className="size-3.5" />
              Printable Bibs (4/Page)
            </button>
          </div>
        </div>

        {/* 5. School Submitted Candidates PDF & Email Dispatch */}
        <div className="bg-white border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-ochre-deep">
            <Mail className="size-4 text-saffron" />
            <h3 className="font-display font-bold text-base">
              Sub-Division / School Submitted Candidates PDF &amp; Email Dispatch
            </h3>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Select Submission</label>
            <select
              value={activeSchool?.id || ''}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              {registrations.length === 0 ? (
                <option value="">No submissions recorded yet</option>
              ) : (
                registrations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.schoolName} ({r.panchayatName} · {r.refCode})
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!activeSchool}
              onClick={() => {
                if (!activeSchool) return;
                const schStudents = students.filter((s) => s.registrationId === activeSchool.id);
                generateSchoolCandidatesPdf(activeSchool, schStudents, portalConfig);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
            >
              <Download className="size-3.5" />
              Download Submission PDF
            </button>
            <button
              type="button"
              disabled={!activeSchool || !activeSchool.headTeacherEmail || actionBusy}
              onClick={() => activeSchool && void onEmailSchoolPdf(activeSchool)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong disabled:opacity-50 cursor-pointer"
            >
              <Mail className="size-3.5" />
              {emailConfigured ? 'Email PDF to Convenor' : 'Prepare Email Draft'}
            </button>
          </div>
        </div>

        {/* 6. Reporting Desk & Final Results PDFs */}
        <div className="bg-white border border-line rounded-xl p-6 space-y-3 lg:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <img
              src={OFFICIAL_MEET_LOGO_PATH}
              alt="DPSC North 24 Parganas Official Logo"
              className="size-12 rounded-full object-contain border border-amber-300 bg-white p-0.5 shrink-0"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-ochre-deep">
                <Trophy className="size-4 text-saffron" />
                <h3 className="font-display font-bold text-base">
                  Reporting Desk Verification &amp; Final Medal Tally PDFs
                </h3>
              </div>
              <p className="text-xs text-ink-muted">
                Generate the full sports-day reporting sheet and the Vedic-style official competition results &amp; championship medal tally with the DPSC logo, each winner&apos;s School, Circle &amp; Sub-Division, and Secretary &amp; Chairman DPSC signatures.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => generateReportingDeskPdf(registrations, portalConfig)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong cursor-pointer"
            >
              <Download className="size-3.5" />
              Download Reporting Sheet PDF
            </button>
            <button
              type="button"
              onClick={() => void generateFinalResultsTallyPdf(allResults, portalConfig, students)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover cursor-pointer"
            >
              <Download className="size-3.5" />
              Final Results &amp; Medal Tally PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
