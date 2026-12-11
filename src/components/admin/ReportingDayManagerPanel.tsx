import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { createReportingAuthAccount, db } from '../../lib/firebase';
import {
  DEFAULT_PANCHAYATS,
  isValidReportingLoginId,
  normalizeReportingLoginId,
  REPORTING_DAY_LABEL,
} from '../../data/defaults';
import {
  exportAttendantsCsv,
  exportStudentCheckinCsv,
  generateAttendantRegisterPdf,
  generateCompleteReportingDayReportPdf,
  generateVerificationRegisterPdf,
} from '../../lib/reportingPdf';
import { ReportingVerificationWorkspace } from '../reporting/ReportingVerificationWorkspace';
import type {
  AttendantRegistrationRecord,
  AttendantType,
  PanchayatId,
  PortalConfig,
  ReportingAccountRecord,
  ReportingOfficerRole,
  RoomAllocationRecord,
  StudentCheckinRecord,
  StudentEntry,
} from '../../types/sports';

type ManagerSubTab = 'reports_summary' | 'accounts' | 'live_desk';

interface ReportingDayManagerPanelProps {
  adminUid: string;
  adminName: string;
  portalConfig: PortalConfig;
  students: StudentEntry[];
  checkins: StudentCheckinRecord[];
  attendants: AttendantRegistrationRecord[];
  reportingAccounts: ReportingAccountRecord[];
  roomAllocations: RoomAllocationRecord[];
  onShowToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReportingDayManagerPanel({
  adminUid,
  adminName,
  portalConfig,
  students,
  checkins,
  attendants,
  reportingAccounts,
  roomAllocations,
  onShowToast,
}: ReportingDayManagerPanelProps) {
  const [subTab, setSubTab] = useState<ManagerSubTab>('reports_summary');
  const [reportSubDiv, setReportSubDiv] = useState<string>('ALL');
  const [reportAttType, setReportAttType] = useState<'ALL' | AttendantType>('ALL');
  const [downloadingPdf, setDownloadingPdf] = useState<string | null>(null);

  // Account provisioning form
  const [fullName, setFullName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<ReportingOfficerRole>('verifier');
  const [assignedSubDivision, setAssignedSubDivision] = useState<'ALL' | PanchayatId>('ALL');
  const [deskLabel, setDeskLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    fullName: string;
    loginId: string;
    password: string;
    role: ReportingOfficerRole;
    subDivName: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const subDivisions = useMemo(
    () => (portalConfig.panchayats.length > 0 ? portalConfig.panchayats : DEFAULT_PANCHAYATS),
    [portalConfig.panchayats]
  );

  const checkinMap = useMemo(() => {
    const map = new Map<string, StudentCheckinRecord>();
    checkins.forEach((c) => map.set(c.studentId, c));
    return map;
  }, [checkins]);

  const portalDirectUrl = useMemo(() => {
    if (typeof window === 'undefined') return '#reporting';
    return `${window.location.origin}${window.location.pathname}#reporting`;
  }, []);

  const summaryMatrix = useMemo(() => {
    return subDivisions.map((sd) => {
      const subStudents = students.filter((s) => s.panchayatId === sd.id);
      const registered = subStudents.filter((s) => checkinMap.get(s.id)?.registered).length;
      const kits = subStudents.filter((s) => checkinMap.get(s.id)?.sportsKitDistributed).length;
      const coupons = subStudents.filter((s) => checkinMap.get(s.id)?.foodCouponDistributed).length;
      const roomAllowed = subStudents.filter((s) => checkinMap.get(s.id)?.roomEntryAllowed).length;
      const verified = subStudents.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'verified').length;
      const discrepancy = subStudents.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'discrepancy').length;
      const subAtt = attendants.filter((a) => a.subDivisionId === sd.id).length;
      return {
        id: sd.id,
        name: sd.name,
        total: subStudents.length,
        registered,
        kits,
        coupons,
        roomAllowed,
        verified,
        discrepancy,
        attendants: subAtt,
      };
    });
  }, [subDivisions, students, checkinMap, attendants]);

  const totals = useMemo(() => {
    const registered = students.filter((s) => checkinMap.get(s.id)?.registered).length;
    const kits = students.filter((s) => checkinMap.get(s.id)?.sportsKitDistributed).length;
    const coupons = students.filter((s) => checkinMap.get(s.id)?.foodCouponDistributed).length;
    const roomAllowed = students.filter((s) => checkinMap.get(s.id)?.roomEntryAllowed).length;
    const verified = students.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'verified').length;
    const discrepancy = students.filter((s) => checkinMap.get(s.id)?.verificationStatus === 'discrepancy').length;
    return {
      students: students.length,
      registered,
      kits,
      coupons,
      roomAllowed,
      verified,
      discrepancy,
      attendants: attendants.length,
      guests: attendants.filter((a) => a.attendantType === 'Guest').length,
      guardians: attendants.filter((a) => a.attendantType === 'Guardian').length,
      teachers: attendants.filter((a) => a.attendantType === 'Teacher').length,
    };
  }, [students, checkinMap, attendants]);

  const handleCopyText = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(tag);
      onShowToast('success', 'Copied to clipboard.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onShowToast('error', 'Unable to copy to clipboard.');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanLogin = normalizeReportingLoginId(loginId);
    if (cleanName.length < 2) {
      onShowToast('error', 'Enter the Officer / Verifier full name (this will auto-appear on verification logs).');
      return;
    }
    if (!isValidReportingLoginId(cleanLogin)) {
      onShowToast('error', 'Login ID must be 3–32 characters (letters, numbers, dots, hyphens, underscores).');
      return;
    }
    if (password.length < 6) {
      onShowToast('error', 'Password must be at least 6 characters.');
      return;
    }

    setCreatingAccount(true);
    try {
      const { uid } = await createReportingAuthAccount(cleanLogin, password);
      const defaultDesk =
        deskLabel.trim() ||
        (role === 'verifier'
          ? 'Document Verification Desk'
          : role === 'registrar'
            ? '23 Dec Reporting Desk'
            : 'Reporting & Verification Desk');

      await setDoc(doc(db, 'reportingAccounts', uid), {
        uid,
        loginId: cleanLogin,
        fullName: cleanName.slice(0, 120),
        role,
        assignedSubDivision,
        deskLabel: defaultDesk.slice(0, 80),
        phone: phone.trim().slice(0, 24),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: adminUid,
      });

      const subDivName =
        assignedSubDivision === 'ALL'
          ? 'All 4 Sub-Divisions'
          : subDivisions.find((s) => s.id === assignedSubDivision)?.name || assignedSubDivision;

      setCreatedCredentials({
        fullName: cleanName,
        loginId: cleanLogin,
        password,
        role,
        subDivName,
      });

      setFullName('');
      setLoginId('');
      setPassword('');
      setDeskLabel('');
      setPhone('');
      onShowToast('success', `Issued login "${cleanLogin}" for ${cleanName}.`);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        onShowToast('error', `Login ID "${cleanLogin}" already exists. Choose a different Login ID.`);
      } else {
        onShowToast('error', err instanceof Error ? err.message : 'Unable to create login account.');
      }
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleToggleAccountActive = async (acc: ReportingAccountRecord) => {
    try {
      await updateDoc(doc(db, 'reportingAccounts', acc.uid), {
        active: !acc.active,
        updatedAt: serverTimestamp(),
      });
      onShowToast('success', `${acc.fullName} login ${!acc.active ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to update account status.');
    }
  };

  const handleDeleteAccount = async (acc: ReportingAccountRecord) => {
    try {
      await deleteDoc(doc(db, 'reportingAccounts', acc.uid));
      onShowToast('success', `Removed ${acc.fullName} (${acc.loginId}) from authorized desks.`);
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  const runPdfDownload = async (key: string, fn: () => Promise<void>) => {
    setDownloadingPdf(key);
    try {
      await fn();
      onShowToast('success', 'Official PDF report downloaded.');
    } catch (err) {
      onShowToast('error', err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setDownloadingPdf(null);
    }
  };

  const roleBadgeLabel = (r: ReportingOfficerRole) => {
    if (r === 'verifier') return 'Dedicated Verifier';
    if (r === 'registrar') return 'Reporting Desk Registrar';
    return 'Registrar + Verifier';
  };

  return (
    <div className="space-y-6">
      {/* Section Header & Sub-Tab Switcher */}
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-lg bg-saffron-soft text-ochre-deep text-xs font-extrabold">
              PRE-SPORTS DAY · {REPORTING_DAY_LABEL}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              Admin Full Control &amp; Report Downloads
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ochre-deep mt-1.5">
            23/12/2026 Student Reporting, Attendants &amp; Document Verification
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Issue Verifier &amp; Reporting Desk logins, manage arrivals/rooms/kits/coupons/verification, edit student Name/Father’s Name/DOB (Admin-only), and download complete PDF &amp; CSV reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('reports_summary')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'reports_summary'
                ? 'bg-ochre-deep text-white'
                : 'bg-surface border border-line text-ochre-deep hover:border-saffron'
            }`}
          >
            <Download className="size-3.5" />
            Summary &amp; Download Reports
          </button>
          <button
            type="button"
            onClick={() => setSubTab('accounts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'accounts'
                ? 'bg-ochre-deep text-white'
                : 'bg-surface border border-line text-ochre-deep hover:border-saffron'
            }`}
          >
            <KeyRound className="size-3.5" />
            Officer &amp; Verifier Logins ({reportingAccounts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('live_desk')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'live_desk'
                ? 'bg-saffron text-white shadow-sm'
                : 'bg-surface border border-line text-ochre-deep hover:border-saffron'
            }`}
          >
            <ClipboardCheck className="size-3.5" />
            Live Reporting &amp; Verification Desk
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: SUMMARY & DOWNLOAD ALL REPORTS (ADMIN ONLY) */}
      {subTab === 'reports_summary' && (
        <div className="space-y-6">
          {/* KPI Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Total Students</p>
              <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{totals.students}</p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Reported 23 Dec</p>
              <p className="font-display text-2xl font-extrabold text-saffron mt-1">{totals.registered}</p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Sports Kits</p>
              <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{totals.kits}</p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Food Coupons</p>
              <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{totals.coupons}</p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Room Entry OK</p>
              <p className="font-display text-2xl font-extrabold text-emerald-700 mt-1">{totals.roomAllowed}</p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Docs Verified</p>
              <p className="font-display text-2xl font-extrabold text-emerald-700 mt-1">
                {totals.verified}
                {totals.discrepancy > 0 && (
                  <span className="block text-[11px] text-rose-600">{totals.discrepancy} Discrepancy</span>
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[11px] font-bold uppercase text-ink-muted">Guest/Grd/Tch</p>
              <p className="font-display text-2xl font-extrabold text-ochre-deep mt-1">{totals.attendants}</p>
              <p className="text-[10px] text-ink-muted">
                G:{totals.guests} · Grd:{totals.guardians} · T:{totals.teachers}
              </p>
            </div>
          </div>

          {/* Admin-Only Download Center */}
          <div className="rounded-2xl border-2 border-saffron/30 bg-gradient-to-br from-white to-saffron-soft/30 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-ochre-deep flex items-center gap-2">
                  <Download className="size-5 text-saffron" />
                  Admin Download Center — All 23/12/2026 Activity Reports
                </h3>
                <p className="text-xs text-ink-muted">
                  Export official PDF registers and Excel-ready CSV files with arrival times, room allocations, kit/coupon records, auto-detected verifier names, and Guest/Guardian/Teacher logs.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={reportSubDiv}
                  onChange={(e) => setReportSubDiv(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-line bg-white text-xs font-bold text-ochre-deep"
                >
                  <option value="ALL">Filter: All 4 Sub-Divisions</option>
                  {subDivisions.map((sd) => (
                    <option key={sd.id} value={sd.id}>
                      {sd.name}
                    </option>
                  ))}
                </select>
                <select
                  value={reportAttType}
                  onChange={(e) => setReportAttType(e.target.value as 'ALL' | AttendantType)}
                  className="px-3 py-2 rounded-xl border border-line bg-white text-xs font-bold text-ochre-deep"
                >
                  <option value="ALL">Personnel: All Categories</option>
                  <option value="Teacher">Teachers Only</option>
                  <option value="Guardian">Guardians Only</option>
                  <option value="Guest">Guests Only</option>
                  <option value="Volunteer">Volunteers Only</option>
                  <option value="Judge">Judges Only</option>
                  <option value="Committee Member">Committee Members Only</option>
                  <option value="Official">Officials Only</option>
                  <option value="Other">Other / Staff Only</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Card 1: Complete Master Report */}
              <div className="rounded-2xl bg-white border border-line p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-saffron">Complete Bundle</p>
                  <h4 className="font-display text-base font-extrabold text-ochre-deep mt-0.5">
                    Master 23/12/2026 Activity Report
                  </h4>
                  <p className="text-xs text-ink-muted mt-1">
                    Includes Executive KPIs, Sub-Division Matrix, Student Reporting + Room/Kit/Coupon + Verification Register, and Guest/Guardian/Teacher Register.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdf !== null}
                    onClick={() =>
                      void runPdfDownload('master', () =>
                        generateCompleteReportingDayReportPdf(students, checkins, attendants, portalConfig)
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
                  >
                    <FileText className="size-3.5" />
                    {downloadingPdf === 'master' ? 'Generating...' : 'Download Master PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportStudentCheckinCsv(students, checkins, reportSubDiv);
                      onShowToast('success', 'Student Reporting & Verification CSV downloaded.');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep text-xs font-bold hover:border-saffron cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Card 2: Document Verification Audit Register */}
              <div className="rounded-2xl bg-white border border-line p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                    Verification Audit
                  </p>
                  <h4 className="font-display text-base font-extrabold text-ochre-deep mt-0.5">
                    Document Verification Register
                  </h4>
                  <p className="text-xs text-ink-muted mt-1">
                    Name, Father’s Name &amp; Date of Birth 3-point check status, auto-logged Verifier Name, timestamps, discrepancies, and Admin corrections.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdf !== null}
                    onClick={() =>
                      void runPdfDownload('verify', () =>
                        generateVerificationRegisterPdf(students, checkins, portalConfig, reportSubDiv)
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                  >
                    <BadgeCheck className="size-3.5" />
                    {downloadingPdf === 'verify' ? 'Generating...' : 'Download Verify PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportStudentCheckinCsv(students, checkins, reportSubDiv);
                      onShowToast('success', 'Verification CSV downloaded.');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep text-xs font-bold hover:border-saffron cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Card 3: Guest, Guardian & Teacher Attendants Register */}
              <div className="rounded-2xl bg-white border border-line p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-saffron">
                    Guest / Guardian / Teacher
                  </p>
                  <h4 className="font-display text-base font-extrabold text-ochre-deep mt-0.5">
                    Attendants &amp; Guests Register
                  </h4>
                  <p className="text-xs text-ink-muted mt-1">
                    Complete list of Guests, Guardians, and Escort Teachers with Pass Codes, arrival times, rooms, food coupons, and Registrar names.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdf !== null}
                    onClick={() =>
                      void runPdfDownload('attendants', () =>
                        generateAttendantRegisterPdf(attendants, portalConfig, reportAttType)
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-saffron text-white text-xs font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
                  >
                    <Users className="size-3.5" />
                    {downloadingPdf === 'attendants' ? 'Generating...' : 'Download Attendants PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportAttendantsCsv(attendants, reportAttType);
                      onShowToast('success', 'Attendants CSV downloaded.');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep text-xs font-bold hover:border-saffron cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5" />
                    CSV
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sub-Division Readiness Table */}
          <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-surface border-b border-line flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold text-ochre-deep uppercase tracking-wider">
                Sub-Division Wise 23/12/2026 Reporting &amp; Verification Matrix
              </h3>
              <span className="text-xs text-ink-muted">Live synced across all desks</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted bg-canvas/50">
                    <th className="py-3 px-4">Sub-Division</th>
                    <th className="py-3 px-3 text-center">Submitted</th>
                    <th className="py-3 px-3 text-center">Reported</th>
                    <th className="py-3 px-3 text-center">Kits</th>
                    <th className="py-3 px-3 text-center">Coupons</th>
                    <th className="py-3 px-3 text-center">Room Allowed</th>
                    <th className="py-3 px-3 text-center">Verified</th>
                    <th className="py-3 px-3 text-center">Discrepancy</th>
                    <th className="py-3 px-3 text-center">Attendants</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {summaryMatrix.map((row) => (
                    <tr key={row.id} className="hover:bg-canvas/50">
                      <td className="py-3 px-4 font-bold text-ochre-deep">{row.name}</td>
                      <td className="py-3 px-3 text-center font-semibold">{row.total}</td>
                      <td className="py-3 px-3 text-center font-bold text-saffron">{row.registered}</td>
                      <td className="py-3 px-3 text-center">{row.kits}</td>
                      <td className="py-3 px-3 text-center">{row.coupons}</td>
                      <td className="py-3 px-3 text-center font-bold text-emerald-700">{row.roomAllowed}</td>
                      <td className="py-3 px-3 text-center font-bold text-emerald-700">{row.verified}</td>
                      <td className="py-3 px-3 text-center font-bold text-rose-600">{row.discrepancy}</td>
                      <td className="py-3 px-3 text-center font-semibold">{row.attendants}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ISSUE OFFICER & VERIFIER LOGINS */}
      {subTab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Provision Form */}
          <form
            onSubmit={handleCreateAccount}
            className="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4 h-fit"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-line">
              <div className="size-9 rounded-xl bg-saffron-soft text-saffron flex items-center justify-center">
                <UserPlus className="size-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold text-ochre-deep">
                  Issue Reporting / Verifier Login
                </h3>
                <p className="text-xs text-ink-muted">
                  Full Name entered here is automatically stamped when they verify students.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">
                  Officer / Verifier Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Sri Anirban Chatterjee"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Login ID *</label>
                  <input
                    type="text"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="e.g. verifier1"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Password *</label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Assigned Role *</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as ReportingOfficerRole)}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                >
                  <option value="verifier">Dedicated Document Verifier (Name / Father / DOB only)</option>
                  <option value="registrar">Reporting Desk Officer (Student Check-In + Guests/Guardians/Teachers)</option>
                  <option value="both">Combined Reporting Desk + Document Verifier</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Sub-Division Scope</label>
                  <select
                    value={assignedSubDivision}
                    onChange={(e) => setAssignedSubDivision(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  >
                    <option value="ALL">All 4 Sub-Divisions</option>
                    {subDivisions.map((sd) => (
                      <option key={sd.id} value={sd.id}>
                        {sd.name} Only
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ochre-deep mb-1">Desk / Counter Label</label>
                  <input
                    type="text"
                    value={deskLabel}
                    onChange={(e) => setDeskLabel(e.target.value)}
                    placeholder="e.g. Verification Table 2"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ochre-deep mb-1">Phone (Optional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingAccount}
              className="w-full py-2.5 px-4 rounded-xl bg-saffron text-white font-bold text-sm hover:bg-saffron-hover disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="size-4" />
              {creatingAccount ? 'Issuing Login...' : 'Create Login Credentials'}
            </button>

            {createdCredentials && (
              <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 space-y-2 text-xs">
                <p className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-emerald-700" />
                  Credentials Ready — Share With {createdCredentials.fullName}
                </p>
                <div className="bg-white rounded-lg border border-emerald-200 p-2.5 font-mono text-[11px] space-y-1 text-ochre-deep">
                  <p>Portal Link: {portalDirectUrl}</p>
                  <p>Login ID: {createdCredentials.loginId}</p>
                  <p>Password: {createdCredentials.password}</p>
                  <p>Role: {roleBadgeLabel(createdCredentials.role)} ({createdCredentials.subDivName})</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      `23/12/2026 Reporting & Verification Desk Login\nName: ${createdCredentials.fullName}\nRole: ${roleBadgeLabel(createdCredentials.role)} (${createdCredentials.subDivName})\nPortal Link: ${portalDirectUrl}\nLogin ID: ${createdCredentials.loginId}\nPassword: ${createdCredentials.password}`,
                      'creds'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  {copiedId === 'creds' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  Copy Login Message
                </button>
              </div>
            )}
          </form>

          {/* Issued Accounts List */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-line bg-surface/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-bold text-ochre-deep">Direct Portal Link for Officers &amp; Verifiers</p>
                <p className="font-mono text-ink-muted break-all mt-0.5">{portalDirectUrl}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyText(portalDirectUrl, 'link')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-line text-xs font-bold text-ochre-deep hover:border-saffron cursor-pointer"
                >
                  {copiedId === 'link' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  Copy Link
                </button>
                <a
                  href="#reporting"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark"
                >
                  <ExternalLink className="size-3.5" />
                  Open Desk
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-white overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface border-b border-line text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="py-3 px-3">Officer / Verifier</th>
                      <th className="py-3 px-3">Role &amp; Sub-Div</th>
                      <th className="py-3 px-3">Desk</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {reportingAccounts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-ink-muted">
                          No Reporting Desk or Verifier accounts issued yet. Use the form on the left to issue credentials.
                        </td>
                      </tr>
                    ) : (
                      reportingAccounts.map((acc) => {
                        const subName =
                          acc.assignedSubDivision === 'ALL'
                            ? 'All 4 Sub-Divisions'
                            : subDivisions.find((s) => s.id === acc.assignedSubDivision)?.name ||
                              acc.assignedSubDivision;
                        return (
                          <tr key={acc.uid} className="hover:bg-canvas/60">
                            <td className="py-3 px-3">
                              <p className="font-bold text-ochre-deep">{acc.fullName}</p>
                              <p className="text-[11px] font-mono text-saffron font-semibold">
                                ID: {acc.loginId}
                              </p>
                              {acc.phone && <p className="text-[11px] text-ink-muted">{acc.phone}</p>}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  acc.role === 'verifier'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : acc.role === 'registrar'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-sky-50 text-sky-800 border border-sky-200'
                                }`}
                              >
                                <UserCheck className="size-3" />
                                {roleBadgeLabel(acc.role)}
                              </span>
                              <p className="text-[11px] text-ink-muted mt-1">{subName}</p>
                            </td>
                            <td className="py-3 px-3 text-xs text-ink-muted">{acc.deskLabel || '—'}</td>
                            <td className="py-3 px-3">
                              <button
                                type="button"
                                onClick={() => void handleToggleAccountActive(acc)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  acc.active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {acc.active ? 'Active' : 'Disabled'}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDeleteAccount(acc)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete account access"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: LIVE REPORTING & VERIFICATION DESK (ADMIN FULL CONTROL) */}
      {subTab === 'live_desk' && (
        <ReportingVerificationWorkspace
          mode="admin"
          actorUid={adminUid}
          actorName={adminName}
          actorRole="admin"
          assignedSubDivision="ALL"
          students={students}
          checkins={checkins}
          attendants={attendants}
          roomAllocations={roomAllocations}
          portalConfig={portalConfig}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
}
