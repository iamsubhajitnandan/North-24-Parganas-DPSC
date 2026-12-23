import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gavel,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  formatTimestamp,
  isValidJudgeLoginId,
  normalizeJudgeLoginId,
  sanitizeDocId,
} from '../../data/defaults';
import { createJudgeAuthAccount, db, handleFirestoreError } from '../../lib/firebase';
import { syncIssuedCertificatesForResult } from '../../lib/certificateIssuer';
import {
  OperationType,
  type ActivityLogActionType,
  type Gender,
  type GroupCode,
  type JudgeAccountRecord,
  type JudgeResultSubmission,
  type PortalConfig,
  type SchoolRegistration,
  type StudentEntry,
} from '../../types/sports';

interface JudgesManagerPanelProps {
  judgeAccounts: JudgeAccountRecord[];
  judgeSubmissions: JudgeResultSubmission[];
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  adminUid: string;
  adminActorLabel: string;
  onShowToast: (message: string) => void;
  onLogAction: (
    actionType: ActivityLogActionType,
    title: string,
    details: string
  ) => void;
}

function generateReadablePassword(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%';
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  return (
    pick(letters).toUpperCase() +
    pick(letters).toLowerCase() +
    pick(letters).toLowerCase() +
    pick(digits) +
    pick(digits) +
    pick(symbols) +
    pick(letters).toUpperCase() +
    pick(digits) +
    pick(letters).toLowerCase()
  );
}

export function JudgesManagerPanel({
  judgeAccounts,
  judgeSubmissions,
  portalConfig,
  registrations,
  students,
  adminUid,
  adminActorLabel,
  onShowToast,
  onLogAction,
}: JudgesManagerPanelProps) {
  const pendingCount = useMemo(
    () => judgeSubmissions.filter((s) => s.status === 'pending').length,
    [judgeSubmissions]
  );

  const [subTab, setSubTab] = useState<'approvals' | 'accounts'>(pendingCount > 0 ? 'approvals' : 'accounts');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [copiedLink, setCopiedLink] = useState(false);
  const [syncingRoster, setSyncingRoster] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Return-for-correction modal/inline state
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectRemarks, setRejectRemarks] = useState('');

  // Create / Edit Judge Account form
  const [editingAccount, setEditingAccount] = useState<JudgeAccountRecord | null>(null);
  const [reissuingFrom, setReissuingFrom] = useState<JudgeAccountRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [assignedGround, setAssignedGround] = useState('');
  const [assignedGroup, setAssignedGroup] = useState<'ALL' | GroupCode>('ALL');
  const [assignedGender, setAssignedGender] = useState<'ALL' | Gender>('ALL');
  const [assignedEventIds, setAssignedEventIds] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [savingJudge, setSavingJudge] = useState(false);
  const [formError, setFormError] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    fullName: string;
    loginId: string;
    password: string;
    ground: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const directJudgeSublink =
    typeof window !== 'undefined' ? `${window.location.origin}/#judges` : '/#judges';

  const normalizedLoginPreview = useMemo(() => normalizeJudgeLoginId(loginId), [loginId]);

  const filteredSubmissions = useMemo(() => {
    const sorted = [...judgeSubmissions].sort((a, b) => {
      const rank = (s: JudgeResultSubmission['status']) => (s === 'pending' ? 0 : s === 'rejected' ? 1 : 2);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      const aSec = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const bSec = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
      return bSec - aSec;
    });
    if (statusFilter === 'all') return sorted;
    return sorted.filter((s) => s.status === statusFilter);
  }, [judgeSubmissions, statusFilter]);

  const matchingEventsForForm = useMemo(() => {
    return portalConfig.events.filter((ev) => {
      if (!ev.active) return false;
      if (assignedGroup !== 'ALL' && ev.groupCode !== assignedGroup) return false;
      return true;
    });
  }, [portalConfig.events, assignedGroup]);

  const resetJudgeForm = () => {
    setEditingAccount(null);
    setReissuingFrom(null);
    setFullName('');
    setLoginId('');
    setPassword('');
    setAssignedGround('');
    setAssignedGroup('ALL');
    setAssignedGender('ALL');
    setAssignedEventIds([]);
    setPhone('');
    setFormError(null);
  };

  const handleCopyDirectLink = async () => {
    try {
      await navigator.clipboard.writeText(directJudgeSublink);
      setCopiedLink(true);
      onShowToast('Copied direct Judges Result Entry sublink to clipboard.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onShowToast(`Direct Judge Sublink: ${directJudgeSublink}`);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const msg = [
      `North 24 Parganas 42nd Annual Sports 2026 — Judges Result Entry Login`,
      `Judge Name: ${createdCredentials.fullName}`,
      createdCredentials.ground ? `Assigned Ground: ${createdCredentials.ground}` : '',
      `Direct Sublink: ${directJudgeSublink}`,
      `Login ID: ${createdCredentials.loginId}`,
      `Password: ${createdCredentials.password}`,
      `(No email required. Submitted results go to District Admin for approval.)`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedCreds(true);
      onShowToast('Copied Judge login credentials & direct sublink.');
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      onShowToast('Copy failed — please select and copy the Login ID & Password manually.');
    }
  };

  const handleSyncRosterForJudges = async () => {
    setSyncingRoster(true);
    try {
      const CHUNK_SIZE = 250;
      for (let i = 0; i < registrations.length; i += CHUNK_SIZE) {
        const slice = registrations.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        slice.forEach((reg) => {
          const schStudents = students
            .filter((s) => s.registrationId === reg.id)
            .slice(0, 120)
            .map((s) => ({
              id: s.id,
              fullName: s.fullName,
              schoolName: s.schoolName,
              className: s.className,
              gender: s.gender,
              groupCode: s.groupCode,
              chestNumber: s.chestNumber || '',
              eventIds: s.eventIds,
            }));
          batch.set(doc(db, 'fieldRoster', reg.refCode), {
            refCode: reg.refCode,
            panchayatId: reg.panchayatId,
            panchayatName: reg.panchayatName,
            schoolName: reg.schoolName,
            udiseCode: reg.udiseCode,
            active: true,
            students: schStudents,
            syncedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      onShowToast(`Synced ${registrations.length} team batches (${students.length} participants) for Judge Chest No. auto-fill.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'fieldRoster');
    } finally {
      setSyncingRoster(false);
    }
  };

  const handleSaveJudgeAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = fullName.trim().slice(0, 120);
    if (cleanName.length < 2) {
      setFormError({ message: 'Enter the Judge full name (at least 2 characters).' });
      return;
    }

    // Editing existing Judge assignment (metadata only; loginId is immutable)
    if (editingAccount) {
      setSavingJudge(true);
      try {
        await updateDoc(doc(db, 'judgeAccounts', editingAccount.uid), {
          fullName: cleanName,
          assignedGround: assignedGround.trim().slice(0, 120),
          assignedGroup,
          assignedGender,
          assignedEventIds: assignedEventIds.slice(0, 32),
          phone: phone.trim().slice(0, 24),
          updatedAt: serverTimestamp(),
        });
        onLogAction(
          'edit',
          `Updated Judge Assignment: ${cleanName}`,
          `Login ID: ${editingAccount.loginId} · Group: ${assignedGroup} · Gender: ${assignedGender}`
        );
        onShowToast(`Updated Judge account for ${cleanName} (${editingAccount.loginId}).`);
        resetJudgeForm();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `judgeAccounts/${editingAccount.uid}`);
      } finally {
        setSavingJudge(false);
      }
      return;
    }

    // Creating a new Judge account (Login ID + Password, NO email required)
    const cleanLoginId = normalizeJudgeLoginId(loginId);
    if (!isValidJudgeLoginId(cleanLoginId)) {
      setFormError({
        message:
          'Judge Login ID must be 3–32 characters using lowercase letters, numbers, dots, hyphens, or underscores (must start with a letter or number).',
      });
      return;
    }
    if (judgeAccounts.some((j) => j.loginId.toLowerCase() === cleanLoginId)) {
      setFormError({
        message: `Login ID "${cleanLoginId}" is already assigned to another Judge. Please pick a unique Login ID.`,
      });
      return;
    }
    if (password.length < 6) {
      setFormError({ message: 'Password must be at least 6 characters long.' });
      return;
    }

    setSavingJudge(true);
    try {
      const { uid } = await createJudgeAuthAccount(cleanLoginId, password);
      const batch = writeBatch(db);
      batch.set(doc(db, 'judgeAccounts', uid), {
        uid,
        loginId: cleanLoginId,
        fullName: cleanName,
        assignedGround: assignedGround.trim().slice(0, 120),
        assignedGroup,
        assignedGender,
        assignedEventIds: assignedEventIds.slice(0, 32),
        phone: phone.trim().slice(0, 24),
        active: true,
        createdBy: adminUid.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (reissuingFrom) {
        batch.update(doc(db, 'judgeAccounts', reissuingFrom.uid), {
          active: false,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      onLogAction(
        'edit',
        reissuingFrom ? `Re-issued Judge Login: ${cleanName}` : `Created Judge Login: ${cleanName}`,
        `Login ID: ${cleanLoginId} · Ground: ${assignedGround || 'General'} · Group: ${assignedGroup} · Gender: ${assignedGender}`
      );
      setCreatedCredentials({
        fullName: cleanName,
        loginId: cleanLoginId,
        password,
        ground: assignedGround.trim(),
      });
      onShowToast(`Judge account created for ${cleanName} (Login ID: ${cleanLoginId}). Copy and share the credentials now.`);
      resetJudgeForm();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        setFormError({
          needsFirebaseSetup: true,
          message:
            'Password sign-in is not yet enabled in Firebase Authentication. Enable "Email/Password" once in Firebase Console so Login ID + Password accounts can be created.',
        });
      } else if (code === 'auth/email-already-in-use') {
        setFormError({
          message: `Login ID "${cleanLoginId}" already exists in Authentication. Please choose a different Login ID (for example: ${cleanLoginId}2).`,
        });
      } else if (code === 'auth/weak-password') {
        setFormError({ message: 'Password is too weak. Use at least 6 characters with letters and numbers.' });
      } else {
        setFormError({
          message: err instanceof Error ? err.message : 'Unable to create Judge account.',
        });
      }
    } finally {
      setSavingJudge(false);
    }
  };

  const handleToggleJudgeActive = async (acc: JudgeAccountRecord) => {
    setBusyId(acc.uid);
    try {
      await updateDoc(doc(db, 'judgeAccounts', acc.uid), {
        active: !acc.active,
        updatedAt: serverTimestamp(),
      });
      onLogAction(
        'status_change',
        acc.active ? `Deactivated Judge Login: ${acc.loginId}` : `Reactivated Judge Login: ${acc.loginId}`,
        `${acc.fullName} (${acc.loginId}) is now ${acc.active ? 'deactivated' : 'active'}.`
      );
      onShowToast(`${acc.fullName} (${acc.loginId}) ${acc.active ? 'deactivated' : 'reactivated'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `judgeAccounts/${acc.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteJudgeAccount = async (acc: JudgeAccountRecord) => {
    setBusyId(acc.uid);
    try {
      await deleteDoc(doc(db, 'judgeAccounts', acc.uid));
      onLogAction(
        'delete',
        `Removed Judge Account: ${acc.loginId}`,
        `Revoked Judge access for ${acc.fullName} (${acc.loginId}).`
      );
      onShowToast(`Revoked and removed Judge account "${acc.loginId}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `judgeAccounts/${acc.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const startEditJudge = (acc: JudgeAccountRecord) => {
    setEditingAccount(acc);
    setReissuingFrom(null);
    setFullName(acc.fullName);
    setLoginId(acc.loginId);
    setPassword('');
    setAssignedGround(acc.assignedGround || '');
    setAssignedGroup(acc.assignedGroup || 'ALL');
    setAssignedGender(acc.assignedGender || 'ALL');
    setAssignedEventIds(Array.isArray(acc.assignedEventIds) ? acc.assignedEventIds : []);
    setPhone(acc.phone || '');
    setFormError(null);
    setSubTab('accounts');
  };

  const startReissueJudge = (acc: JudgeAccountRecord) => {
    setEditingAccount(null);
    setReissuingFrom(acc);
    setFullName(acc.fullName);
    const suffix = String(Math.floor(10 + Math.random() * 89));
    setLoginId(`${acc.loginId.slice(0, 26)}-${suffix}`);
    setPassword(generateReadablePassword());
    setShowPassword(true);
    setAssignedGround(acc.assignedGround || '');
    setAssignedGroup(acc.assignedGroup || 'ALL');
    setAssignedGender(acc.assignedGender || 'ALL');
    setAssignedEventIds(Array.isArray(acc.assignedEventIds) ? acc.assignedEventIds : []);
    setPhone(acc.phone || '');
    setFormError(null);
    setSubTab('accounts');
  };

  const handleApproveSubmission = async (sub: JudgeResultSubmission, publishLive: boolean) => {
    setBusyId(sub.id);
    const resultId = sanitizeDocId(`${sub.eventId}__${sub.gender}`);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'results', resultId), {
        eventId: sub.eventId,
        eventName: sub.eventName,
        groupCode: sub.groupCode,
        gender: sub.gender,
        firstPlace: sub.firstPlace,
        secondPlace: sub.secondPlace,
        thirdPlace: sub.thirdPlace,
        published: publishLive,
        updatedBy: `${adminActorLabel} (via Judge ${sub.judgeLoginId})`.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'judgeResultSubmissions', sub.id), {
        status: 'approved',
        publishedToLive: publishLive,
        reviewedBy: adminActorLabel.slice(0, 120),
        adminRemarks: '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void syncIssuedCertificatesForResult(
        {
          id: resultId,
          eventId: sub.eventId,
          eventName: sub.eventName,
          groupCode: sub.groupCode,
          gender: sub.gender,
          firstPlace: sub.firstPlace,
          secondPlace: sub.secondPlace,
          thirdPlace: sub.thirdPlace,
          published: publishLive,
        },
        students,
        adminUid
      ).catch((certErr) => {
        console.warn('Digital certificate auto-issue skipped:', certErr);
      });

      onLogAction(
        'result_saved',
        `Approved Judge Result: Group ${sub.groupCode} ${sub.gender} ${sub.eventName}`,
        `${publishLive ? 'Published LIVE' : 'Saved as Draft'} from Judge ${sub.judgeName} (${sub.judgeLoginId}). 1st: ${sub.firstPlace.studentName || '—'}`
      );
      onShowToast(
        publishLive
          ? `Approved & published LIVE: Group ${sub.groupCode} ${sub.gender} — ${sub.eventName}.`
          : `Approved as Draft: Group ${sub.groupCode} ${sub.gender} — ${sub.eventName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `judgeResultSubmissions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectSubmission = async (sub: JudgeResultSubmission) => {
    const cleanRemarks = rejectRemarks.trim().slice(0, 500);
    if (cleanRemarks.length < 3) {
      onShowToast('Please enter a brief correction note so the Judge knows what to fix.');
      return;
    }
    setBusyId(sub.id);
    try {
      await updateDoc(doc(db, 'judgeResultSubmissions', sub.id), {
        status: 'rejected',
        publishedToLive: false,
        reviewedBy: adminActorLabel.slice(0, 120),
        adminRemarks: cleanRemarks,
        updatedAt: serverTimestamp(),
      });
      onLogAction(
        'status_change',
        `Returned Judge Result: Group ${sub.groupCode} ${sub.gender} ${sub.eventName}`,
        `Returned to Judge ${sub.judgeName} (${sub.judgeLoginId}) with remarks: ${cleanRemarks}`
      );
      onShowToast(`Returned Group ${sub.groupCode} ${sub.gender} ${sub.eventName} to Judge for correction.`);
      setRejectingId(null);
      setRejectRemarks('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `judgeResultSubmissions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSubmission = async (sub: JudgeResultSubmission) => {
    setBusyId(sub.id);
    try {
      await deleteDoc(doc(db, 'judgeResultSubmissions', sub.id));
      onShowToast(`Deleted Judge submission for Group ${sub.groupCode} ${sub.gender} — ${sub.eventName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `judgeResultSubmissions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const toggleEventSelection = (eventId: string) => {
    setAssignedEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  return (
    <div className="space-y-6">
      {/* Direct Judge Sublink Share & Roster Sync Banner */}
      <div className="bg-ochre-deep text-white rounded-xl p-5 border-b-2 border-saffron flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold">
            <Link2 className="size-4 shrink-0" />
            <span>Direct Restricted Judges Result Entry Sublink</span>
          </div>
          <p className="font-mono text-xs sm:text-sm text-white bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 inline-block break-all">
            {directJudgeSublink}
          </p>
          <p className="text-xs text-white/75">
            Share this dedicated sublink only with appointed Judges. Access is strictly locked to active Judge Login ID &amp; Password accounts created below (no email required).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyDirectLink()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold text-ochre-deep text-xs font-bold hover:bg-amber-300 whitespace-nowrap cursor-pointer"
          >
            {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copiedLink ? 'Sublink Copied' : 'Copy Judge Sublink'}
          </button>
          <a
            href="#judges"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white whitespace-nowrap"
          >
            <ExternalLink className="size-3.5" />
            Open Judge Portal
          </a>
          <button
            type="button"
            disabled={syncingRoster}
            onClick={() => void handleSyncRosterForJudges()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron hover:bg-saffron-hover text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${syncingRoster ? 'animate-spin' : ''}`} />
            {syncingRoster ? 'Syncing Roster…' : 'Sync Roster for Judges'}
          </button>
        </div>
      </div>

      {/* Sub-Navigation Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={() => setSubTab('approvals')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'approvals'
              ? 'bg-ochre-deep text-white'
              : pendingCount > 0
                ? 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
                : 'bg-white border border-line text-ink hover:bg-surface'
          }`}
        >
          <ShieldCheck className="size-4" />
          Result Approval Queue
          <span
            className={`font-mono px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
              subTab === 'approvals'
                ? 'bg-gold text-ochre-deep'
                : pendingCount > 0
                  ? 'bg-amber-600 text-white'
                  : 'bg-surface text-ink-muted'
            }`}
          >
            {pendingCount} Pending
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('accounts')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'accounts'
              ? 'bg-ochre-deep text-white'
              : 'bg-white border border-line text-ink hover:bg-surface'
          }`}
        >
          <UserPlus className="size-4" />
          Judge Logins &amp; Passwords
          <span
            className={`font-mono px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
              subTab === 'accounts' ? 'bg-white/20 text-white' : 'bg-surface text-ink-muted'
            }`}
          >
            {judgeAccounts.filter((j) => j.active).length} Active
          </span>
        </button>
      </div>

      {/* ==================== SUB-TAB 1: RESULT APPROVAL QUEUE ==================== */}
      {subTab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-ochre-deep">
                Judge Submitted Results — Admin Approval Queue
              </h2>
              <p className="text-xs text-ink-muted">
                Verify 1st, 2nd &amp; 3rd Place entries submitted by Judges. Approving publishes the official result to the Live Results &amp; Medal Tally board.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-surface p-1 rounded-lg border border-line text-xs">
              {(
                [
                  { id: 'pending', label: `Pending (${judgeSubmissions.filter((s) => s.status === 'pending').length})` },
                  { id: 'approved', label: `Approved (${judgeSubmissions.filter((s) => s.status === 'approved').length})` },
                  { id: 'rejected', label: `Returned (${judgeSubmissions.filter((s) => s.status === 'rejected').length})` },
                  { id: 'all', label: `All (${judgeSubmissions.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    statusFilter === f.id ? 'bg-white text-ochre-deep shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredSubmissions.length === 0 ? (
            <div className="bg-white border border-line rounded-xl p-10 text-center space-y-2">
              <Gavel className="size-8 text-ink-muted mx-auto" />
              <p className="text-sm font-bold text-ochre-deep">No Judge Result Submissions in this view</p>
              <p className="text-xs text-ink-muted">
                When an authorized Judge submits a competition result via the Judges Result Entry sublink, it appears here immediately for your approval.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredSubmissions.map((sub) => {
                const isBusy = busyId === sub.id;
                return (
                  <div key={sub.id} className="bg-white border border-line rounded-xl overflow-hidden">
                    {/* Card Header */}
                    <div className="px-5 py-3.5 bg-surface/60 border-b border-line flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-saffron">
                            Group {sub.groupCode} · {sub.gender}
                          </span>
                          <span className="text-line">|</span>
                          <h3 className="font-display text-base font-extrabold text-ochre-deep">
                            {sub.eventName}
                          </h3>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Submitted by <strong className="text-ink">{sub.judgeName}</strong>{' '}
                          (<span className="font-mono">{sub.judgeLoginId}</span>) · {formatTimestamp(sub.updatedAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {sub.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
                            <Clock className="size-3.5" />
                            Pending Admin Approval
                          </span>
                        )}
                        {sub.status === 'approved' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900">
                            <CheckCircle2 className="size-3.5" />
                            {sub.publishedToLive ? 'Approved & Live' : 'Approved (Draft)'}
                          </span>
                        )}
                        {sub.status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-50 border border-red-300 text-xs font-bold text-red-900">
                            <XCircle className="size-3.5" />
                            Returned for Correction
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Podium Table */}
                    <div className="p-4 sm:p-5 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {(
                          [
                            { place: '1st Place (Gold)', entry: sub.firstPlace, bg: 'bg-amber-50/70 border-amber-200' },
                            { place: '2nd Place (Silver)', entry: sub.secondPlace, bg: 'bg-slate-50 border-slate-200' },
                            { place: '3rd Place (Bronze)', entry: sub.thirdPlace, bg: 'bg-orange-50/60 border-orange-200' },
                          ] as const
                        ).map(({ place, entry, bg }) => (
                          <div key={place} className={`p-3 rounded-lg border ${bg} space-y-1`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wide text-ochre-deep">
                                {place}
                              </span>
                              {entry.chestNumber && (
                                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-white border border-line text-ink">
                                  Chest #{entry.chestNumber}
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-ink">{entry.studentName || '—'}</p>
                            <p className="text-xs text-ink-muted truncate" title={entry.schoolName}>
                              {entry.schoolName || '—'}
                            </p>
                            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                              <span className="font-semibold text-ochre-deep">{entry.panchayatName || '—'}</span>
                              {entry.performance && (
                                <span className="font-mono font-bold text-saffron">{entry.performance}</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {sub.judgeNotes && (
                        <div className="p-3 rounded-lg bg-surface border border-line text-xs text-ink">
                          <span className="font-bold text-ochre-deep">Judge Note: </span>
                          {sub.judgeNotes}
                        </div>
                      )}

                      {sub.adminRemarks && (
                        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                          <span className="font-bold">Admin Return Remarks: </span>
                          {sub.adminRemarks}
                        </div>
                      )}

                      {/* Reject remarks input if open */}
                      {rejectingId === sub.id && (
                        <div className="p-3.5 rounded-lg bg-red-50/70 border border-red-200 space-y-2.5">
                          <label className="block text-xs font-bold text-red-900">
                            Enter correction remarks for Judge {sub.judgeName}:
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={rejectRemarks}
                              onChange={(e) => setRejectRemarks(e.target.value)}
                              placeholder="e.g. Verify 2nd Place Chest No. or Sub-Division name"
                              className="flex-1 px-3 py-1.5 rounded-lg border border-red-300 bg-white text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRejectSubmission(sub)}
                                className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer"
                              >
                                Send Back to Judge
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectRemarks('');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveSubmission(sub, true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="size-3.5" />
                            {sub.status === 'approved' && sub.publishedToLive
                              ? 'Re-sync to Live Results'
                              : 'Approve & Publish Live'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveSubmission(sub, false)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:bg-surface disabled:opacity-50 cursor-pointer"
                          >
                            Approve as Draft
                          </button>
                          {sub.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectingId(sub.id);
                                setRejectRemarks(sub.adminRemarks || '');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="size-3.5" />
                              Return for Correction
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteSubmission(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-TAB 2: CREATE & MANAGE JUDGE LOGINS ==================== */}
      {subTab === 'accounts' && (
        <div className="space-y-6">
          {/* One-time Created Credentials Share Box */}
          {createdCredentials && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="size-4" />
                    Judge Login Created — Save or Share Credentials Now
                  </p>
                  <p className="text-xs text-emerald-900">
                    For security, passwords are never stored in the database and will not be shown again once you dismiss this box.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCredentials()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                  >
                    {copiedCreds ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedCreds ? 'Copied!' : 'Copy Login + Sublink'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatedCredentials(null)}
                    className="px-3 py-2 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-emerald-200 rounded-lg p-3.5 text-xs">
                <div>
                  <p className="text-ink-muted font-semibold">Judge Name</p>
                  <p className="font-bold text-ink mt-0.5">{createdCredentials.fullName}</p>
                </div>
                <div>
                  <p className="text-ink-muted font-semibold">Judge Login ID</p>
                  <p className="font-mono font-extrabold text-ochre-deep text-sm mt-0.5">{createdCredentials.loginId}</p>
                </div>
                <div>
                  <p className="text-ink-muted font-semibold">Password</p>
                  <p className="font-mono font-extrabold text-saffron text-sm mt-0.5">{createdCredentials.password}</p>
                </div>
              </div>
            </div>
          )}

          {/* Create / Edit / Re-issue Judge Form */}
          <form onSubmit={handleSaveJudgeAccount} className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ochre-deep">
                  {editingAccount
                    ? `Edit Judge Assignment — ${editingAccount.loginId}`
                    : reissuingFrom
                      ? `Re-issue New Login & Password for ${reissuingFrom.fullName}`
                      : 'Create New Judge Login & Password (No Email Required)'}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {editingAccount
                    ? 'Update the assigned ground, age group, gender, or specific event scope for this Judge.'
                    : reissuingFrom
                      ? `Creating these new credentials will automatically deactivate old Login ID "${reissuingFrom.loginId}".`
                      : 'Issue a dedicated Login ID (username) and Password directly from Admin Console — no email address is needed.'}
                </p>
              </div>
              {(editingAccount || reissuingFrom) && (
                <button
                  type="button"
                  onClick={resetJudgeForm}
                  className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel &amp; Create New
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-ochre-deep">Judge Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Sri Subir Chakraborty"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ochre-deep">
                  Judge Login ID (Username) *
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingAccount)}
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. judge01 or track-a"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono disabled:bg-surface"
                />
                {!editingAccount && loginId && (
                  <p className="text-[11px] text-ink-muted">
                    Normalized Login ID: <span className="font-mono font-bold text-ochre-deep">{normalizedLoginPreview || '—'}</span>
                  </p>
                )}
              </div>

              {!editingAccount ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-ochre-deep">Password (min 6 chars) *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setPassword(generateReadablePassword());
                        setShowPassword(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-saffron hover:underline cursor-pointer"
                    >
                      <Sparkles className="size-3" />
                      Auto-Generate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Set login password"
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-line text-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ochre-deep">Password Management</label>
                  <button
                    type="button"
                    onClick={() => startReissueJudge(editingAccount)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <RotateCcw className="size-3.5" />
                    Re-issue New Login &amp; Password
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ochre-deep">Assigned Ground / Arena</label>
                <input
                  type="text"
                  value={assignedGround}
                  onChange={(e) => setAssignedGround(e.target.value)}
                  placeholder="e.g. Main Track / East Sand Pit / Yoga Stage"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ochre-deep">Age Group Scope</label>
                  <select
                    value={assignedGroup}
                    onChange={(e) => {
                      setAssignedGroup(e.target.value as 'ALL' | GroupCode);
                      setAssignedEventIds([]);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">All Groups (A/B/C)</option>
                    <option value="A">Group A Only</option>
                    <option value="B">Group B Only</option>
                    <option value="C">Group C Only</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ochre-deep">Gender Scope</label>
                  <select
                    value={assignedGender}
                    onChange={(e) => setAssignedGender(e.target.value as 'ALL' | Gender)}
                    className="w-full px-2.5 py-2 rounded-lg border border-line bg-white text-sm"
                  >
                    <option value="ALL">Boys &amp; Girls</option>
                    <option value="Boys">Boys Only</option>
                    <option value="Girls">Girls Only</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ochre-deep">Mobile Number (Optional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
                />
              </div>
            </div>

            {/* Optional Specific Events Restriction */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-ochre-deep">
                  Restrict to Specific Events (Optional — leave unchecked to allow all events in chosen Group/Gender)
                </label>
                {assignedEventIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAssignedEventIds([])}
                    className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                  >
                    Clear Selection ({assignedEventIds.length})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 p-3 rounded-lg bg-surface/60 border border-line">
                {matchingEventsForForm.map((ev) => {
                  const checked = assignedEventIds.includes(ev.id);
                  return (
                    <label
                      key={ev.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-saffron-soft border-saffron text-ochre-deep font-semibold'
                          : 'bg-white border-line text-ink hover:border-saffron/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEventSelection(ev.id)}
                        className="accent-saffron"
                      />
                      <span className="truncate">
                        Gr {ev.groupCode} · {ev.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {formError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="size-4 shrink-0" />
                  {formError.message}
                </p>
                {formError.needsFirebaseSetup && (
                  <div className="pt-1">
                    <a
                      href="https://console.firebase.google.com/project/key-idea-1vc14/authentication/providers"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-700 text-white font-semibold hover:bg-red-800"
                    >
                      <ExternalLink className="size-3.5" />
                      Open Firebase Auth Sign-in Providers
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-line">
              <button
                type="submit"
                disabled={savingJudge}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="size-4" />
                {savingJudge
                  ? 'Saving…'
                  : editingAccount
                    ? 'Save Judge Assignment'
                    : reissuingFrom
                      ? 'Create Replacement Login & Deactivate Old'
                      : 'Create Judge Login & Password'}
              </button>
            </div>
          </form>

          {/* Existing Judge Accounts Table */}
          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line bg-surface/60 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-ochre-deep">
                  Authorized Judges Directory ({judgeAccounts.length})
                </h3>
                <p className="text-xs text-ink-muted">
                  Only active Judges listed here can access the Judges Result Entry sublink and submit provisional results.
                </p>
              </div>
            </div>

            {judgeAccounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                No Judge accounts created yet. Use the form above to create your first Judge Login ID &amp; Password.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface/40 text-ink-muted uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-4 font-semibold">Login ID</th>
                      <th className="py-2.5 px-4 font-semibold">Judge Name &amp; Ground</th>
                      <th className="py-2.5 px-4 font-semibold">Assigned Scope</th>
                      <th className="py-2.5 px-4 font-semibold">Mobile</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {judgeAccounts.map((acc) => {
                      const isBusy = busyId === acc.uid;
                      return (
                        <tr key={acc.uid} className="hover:bg-surface/40">
                          <td className="py-3 px-4 font-mono font-bold text-ochre-deep">{acc.loginId}</td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-ink">{acc.fullName}</p>
                            {acc.assignedGround && (
                              <p className="text-[11px] text-ink-muted">{acc.assignedGround}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-ink">
                            <p className="font-medium">
                              {acc.assignedGroup === 'ALL' ? 'All Groups' : `Group ${acc.assignedGroup}`} ·{' '}
                              {acc.assignedGender === 'ALL' ? 'Boys & Girls' : acc.assignedGender}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {acc.assignedEventIds?.length
                                ? `${acc.assignedEventIds.length} specific event(s)`
                                : 'All events in scope'}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono text-ink-muted">{acc.phone || '—'}</td>
                          <td className="py-3 px-4">
                            {acc.active ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800">
                                <CheckCircle2 className="size-3" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-300 font-semibold text-slate-600">
                                Deactivated
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditJudge(acc)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-white hover:border-saffron hover:text-saffron font-semibold cursor-pointer"
                            >
                              <Edit3 className="size-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startReissueJudge(acc)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold cursor-pointer"
                              title="Deactivate this login and issue a new Login ID & Password"
                            >
                              <RotateCcw className="size-3" />
                              Re-issue
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleJudgeActive(acc)}
                              className={`px-2 py-1 rounded border font-semibold cursor-pointer ${
                                acc.active
                                  ? 'border-line bg-white text-ink-muted hover:text-red-700'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              {acc.active ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteJudgeAccount(acc)}
                              className="p-1 text-red-700 hover:text-red-900 align-middle cursor-pointer"
                              aria-label={`Delete Judge ${acc.loginId}`}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
