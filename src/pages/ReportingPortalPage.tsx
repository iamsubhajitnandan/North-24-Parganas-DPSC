import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  ClipboardCheck,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { REPORTING_DAY_LABEL } from '../data/defaults';
import { ReportingVerificationWorkspace } from '../components/reporting/ReportingVerificationWorkspace';
import type {
  AttendantRegistrationRecord,
  RoomAllocationRecord,
  StudentCheckinRecord,
  StudentEntry,
} from '../types/sports';

export function ReportingPortalPage() {
  const {
    user,
    authReady,
    roleLoading,
    hasAdminConsoleAccess,
    isAdmin,
    reportingAccount,
    isActiveReportingOfficer,
    portalConfig,
    signInAsReportingOfficer,
    signOutUser,
  } = useFirebase();
  const { showToast } = useToast();

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentEntry[]>([]);
  const [checkins, setCheckins] = useState<StudentCheckinRecord[]>([]);
  const [attendants, setAttendants] = useState<AttendantRegistrationRecord[]>([]);
  const [roomAllocations, setRoomAllocations] = useState<RoomAllocationRecord[]>([]);

  const isAuthorized = hasAdminConsoleAccess || isActiveReportingOfficer;
  const assignedSubDivision = hasAdminConsoleAccess
    ? 'ALL'
    : reportingAccount?.assignedSubDivision || 'ALL';

  useEffect(() => {
    if (!isAuthorized) {
      setStudents([]);
      setCheckins([]);
      setAttendants([]);
      setRoomAllocations([]);
      return;
    }

    const studentsQuery =
      assignedSubDivision !== 'ALL'
        ? query(
            collection(db, 'students'),
            where('panchayatId', '==', assignedSubDivision),
            where('status', '==', 'submitted')
          )
        : query(collection(db, 'students'), where('status', '==', 'submitted'));

    const checkinsQuery =
      assignedSubDivision !== 'ALL'
        ? query(collection(db, 'studentCheckins'), where('panchayatId', '==', assignedSubDivision))
        : collection(db, 'studentCheckins');

    const roomsQuery =
      assignedSubDivision !== 'ALL'
        ? query(collection(db, 'roomAllocations'), where('subDivisionId', 'in', ['ALL', assignedSubDivision]))
        : collection(db, 'roomAllocations');

    const attendantsQuery =
      assignedSubDivision !== 'ALL'
        ? query(collection(db, 'attendantRegistrations'), where('subDivisionId', 'in', ['ALL', assignedSubDivision]))
        : collection(db, 'attendantRegistrations');

    const unsubStudents = onSnapshot(
      studentsQuery,
      (snap) => {
        setStudents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentEntry, 'id'>) })));
      },
      (err) => {
        console.warn('ReportingPortal students listener error:', err);
      }
    );

    const unsubCheckins = onSnapshot(
      checkinsQuery,
      (snap) => {
        setCheckins(snap.docs.map((d) => d.data() as StudentCheckinRecord));
      },
      (err) => {
        console.warn('ReportingPortal checkins listener error:', err);
      }
    );

    const unsubRooms = onSnapshot(
      roomsQuery,
      (snap) => {
        setRoomAllocations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomAllocationRecord, 'id'>) }))
        );
      },
      (err) => {
        console.warn('ReportingPortal roomAllocations listener error:', err);
      }
    );

    const unsubAttendants = onSnapshot(
      attendantsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendantRegistrationRecord, 'id'>) }))
          .sort((a, b) => {
            const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return bSec - aSec;
          });
        setAttendants(list);
      },
      (err) => {
        console.warn('ReportingPortal attendants listener error:', err);
      }
    );

    return () => {
      unsubStudents();
      unsubCheckins();
      unsubRooms();
      unsubAttendants();
    };
  }, [isAuthorized, assignedSubDivision]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await signInAsReportingOfficer(loginId, password);
      if (!res.ok) {
        setErrorMsg(res.message || 'Unable to sign in. Verify your Login ID and password.');
        return;
      }
      showToast({ title: `Welcome ${res.account?.fullName || loginId}!`, variant: 'success' });
      setLoginId('');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="inline-block size-8 rounded-full border-4 border-saffron border-t-transparent animate-spin" />
        <p className="mt-3 text-sm font-semibold text-ink-muted">Checking authorized desk session...</p>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 sm:py-16">
        <div className="rounded-3xl border border-line bg-white shadow-xl overflow-hidden">
          <div className="bg-gradient-to-br from-ochre-deep via-ochre-dark to-[#7C2D12] px-6 py-7 text-white">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-gold text-xs font-bold mb-3">
              <ClipboardCheck className="size-3.5" />
              Pre-Sports Day · {REPORTING_DAY_LABEL}
            </div>
            <h1 className="font-display text-2xl font-extrabold leading-tight">
              Reporting Desk &amp; Document Verification Login
            </h1>
            <p className="text-xs sm:text-sm text-white/80 mt-2 leading-relaxed">
              Sign in with the Login ID &amp; Password issued by the District Admin to register arriving students, allocate rooms/kits/coupons, register Guests/Guardians/Teachers, or verify student Name, Father’s Name &amp; Date of Birth.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1.5">
                Officer / Verifier Login ID
              </label>
              <div className="relative">
                <KeyRound className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. verifier1 or desk.barasat"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your assigned password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-line bg-canvas/40 text-sm focus:outline-none focus:border-saffron"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ochre-deep cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-saffron text-white font-bold text-sm hover:bg-saffron-hover disabled:opacity-60 transition-colors cursor-pointer shadow-sm"
            >
              {submitting ? 'Signing In...' : 'Open 23/12/2026 Reporting & Verification Desk'}
            </button>

            <div className="rounded-xl bg-surface border border-line p-3.5 text-xs text-ink-muted space-y-1">
              <p className="font-bold text-ochre-deep flex items-center gap-1.5">
                <BadgeCheck className="size-4 text-emerald-700" />
                Auto-Detected Verifier Accountability
              </p>
              <p>
                Your official name is automatically pulled from your Admin-issued login and stamped on every check-in and document verification. Officers can upload or update student photos for their assigned Sub-Division; only District Admin can modify student Name, Father’s Name, or Date of Birth.
              </p>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const actorUid = user?.uid || 'admin';
  const actorName = hasAdminConsoleAccess
    ? user?.displayName || (isAdmin ? 'District Admin' : 'DPSC Official')
    : reportingAccount?.fullName || 'Authorized Officer';
  const actorRole = hasAdminConsoleAccess ? 'admin' : reportingAccount?.role || 'verifier';

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-saffron">
            Pre-Sports Reporting Day · {REPORTING_DAY_LABEL}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep mt-0.5">
            Reporting, Room Entry &amp; Document Verification Desk
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            {hasAdminConsoleAccess
              ? 'Signed in with District Admin Full Privileges (can edit student identity details during verification).'
              : `Assigned Desk: ${reportingAccount?.deskLabel || 'General Reporting Desk'} · Login ID: ${reportingAccount?.loginId}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
            <ShieldCheck className="size-4 text-emerald-700" />
            {actorName}
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-line text-xs font-bold text-rose-700 hover:border-rose-300 hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="size-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      <ReportingVerificationWorkspace
        mode={hasAdminConsoleAccess ? 'admin' : 'officer'}
        actorUid={actorUid}
        actorName={actorName}
        actorRole={actorRole}
        assignedSubDivision={assignedSubDivision}
        students={students}
        checkins={checkins}
        attendants={attendants}
        roomAllocations={roomAllocations}
        portalConfig={portalConfig}
        onShowToast={(type, message) => showToast({ title: message, variant: type })}
      />
    </div>
  );
}
