import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Power,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  buildSafePortalConfigPayload,
  isValidSubdivisionLoginId,
  normalizeSubdivisionLoginId,
  OFFICIAL_32_EVENT_SLOTS,
  OFFICIAL_SUBDIVISION_PORTAL_URL,
  PORTAL_CONFIG_DOC_ID,
  SUBDIVISION_AUTH_DOMAIN,
  subdivisionLoginIdToAuthEmail,
} from '../../data/defaults';
import {
  buildMailtoHref,
  buildSubdivisionCredentialsEmailDraft,
  dispatchSubdivisionCredentialsEmail,
} from '../../lib/emailHelper';
import { auth, createSubdivisionAuthAccount, db, handleFirestoreError } from '../../lib/firebase';
import {
  OperationType,
  type ActivityLogActionType,
  type PanchayatId,
  type PanchayatLockRecord,
  type PortalConfig,
  type SchoolRegistration,
  type StudentEntry,
  type SubdivisionAccountRecord,
} from '../../types/sports';

interface SubdivisionLoginsPanelProps {
  portalConfig: PortalConfig;
  subdivisionAccounts: Partial<Record<PanchayatId, SubdivisionAccountRecord>>;
  panchayatLocks: Partial<Record<PanchayatId, PanchayatLockRecord>>;
  draftStudents: StudentEntry[];
  submittedStudents: StudentEntry[];
  registrations: SchoolRegistration[];
  adminUid: string;
  adminActorLabel: string;
  onShowToast: (message: string) => void;
  onLogAction: (
    actionType: ActivityLogActionType,
    title: string,
    details: string,
    extra?: { panchayatName?: string; refCode?: string; registrationId?: string }
  ) => void;
}

function generateSubdivisionPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const sym = '@#$%';
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  return (
    pick(upper) +
    pick(lower) +
    pick(lower) +
    pick(digits) +
    pick(digits) +
    pick(sym) +
    pick(upper) +
    pick(digits) +
    pick(lower)
  );
}

function countFilled64Slots(list: StudentEntry[]): number {
  let filled = 0;
  for (const slot of OFFICIAL_32_EVENT_SLOTS) {
    const count = list.filter(
      (stu) =>
        stu.groupCode === slot.groupCode &&
        stu.gender === slot.gender &&
        Array.isArray(stu.eventIds) &&
        stu.eventIds.includes(slot.eventId)
    ).length;
    filled += Math.min(2, count);
  }
  return filled;
}

const DEFAULT_USER_ID_SUGGESTION: Record<string, string> = {
  Barasat: 'barasat',
  Barrackpore: 'barrackpore',
  Basirhat: 'basirhat',
  Bongaon: 'bongaon',
};

export function SubdivisionLoginsPanel({
  portalConfig,
  subdivisionAccounts,
  panchayatLocks,
  draftStudents,
  submittedStudents,
  registrations,
  adminUid,
  adminActorLabel,
  onShowToast,
  onLogAction,
}: SubdivisionLoginsPanelProps) {
  const [editingSubId, setEditingSubId] = useState<PanchayatId | null>(null);
  const [userIdInput, setUserIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [hostEmailInput, setHostEmailInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [formError, setFormError] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);

  const [sessionPasswords, setSessionPasswords] = useState<Partial<Record<PanchayatId, string>>>({});
  const [resendingSubId, setResendingSubId] = useState<PanchayatId | null>(null);
  const [resendEmailInput, setResendEmailInput] = useState('');
  const [resendPasswordInput, setResendPasswordInput] = useState('');
  const [showResendPassword, setShowResendPassword] = useState(false);
  const [resendingSubmitting, setResendingSubmitting] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  const [busySubId, setBusySubId] = useState<PanchayatId | null>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<{
    subdivisionName: string;
    coordinatorName: string;
    hostEmail: string;
    userId: string;
    password: string;
    isReset: boolean;
    emailStatus: 'sending' | 'sent' | 'error';
    emailMessage: string;
    mailtoHref?: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const normalizedUserIdPreview = useMemo(() => normalizeSubdivisionLoginId(userIdInput), [userIdInput]);

  const subdivisionRows = useMemo(() => {
    return portalConfig.panchayats.map((subDiv) => {
      const acc = subdivisionAccounts[subDiv.id];
      const lock = panchayatLocks[subDiv.id];
      const drafts = draftStudents.filter((s) => s.panchayatId === subDiv.id);
      const submitted = submittedStudents.filter((s) => s.panchayatId === subDiv.id);
      const subRegs = registrations.filter((r) => r.panchayatId === subDiv.id);
      const draftSlots = countFilled64Slots(drafts);
      const submittedSlots = countFilled64Slots(submitted);
      const isLocked = Boolean(acc?.isLocked || lock?.closed);
      const hasLogin = Boolean(acc?.uid && acc?.userId);
      const isActiveLogin = hasLogin && acc?.active !== false;

      return {
        subDiv,
        acc,
        lock,
        drafts,
        submitted,
        subRegs,
        draftSlots,
        submittedSlots,
        isLocked,
        hasLogin,
        isActiveLogin,
      };
    });
  }, [
    portalConfig.panchayats,
    subdivisionAccounts,
    panchayatLocks,
    draftStudents,
    submittedStudents,
    registrations,
  ]);

  const totals = useMemo(() => {
    return subdivisionRows.reduce(
      (acc, row) => ({
        loginsConfigured: acc.loginsConfigured + (row.hasLogin ? 1 : 0),
        lockedCount: acc.lockedCount + (row.isLocked ? 1 : 0),
        draftEntries: acc.draftEntries + row.drafts.length,
        submittedEntries: acc.submittedEntries + row.submitted.length,
        submittedSlots: acc.submittedSlots + row.submittedSlots,
      }),
      {
        loginsConfigured: 0,
        lockedCount: 0,
        draftEntries: 0,
        submittedEntries: 0,
        submittedSlots: 0,
      }
    );
  }, [subdivisionRows]);

  const openProvisionForm = (
    subId: PanchayatId,
    subName: string,
    currentUserId?: string,
    currentHostEmail?: string
  ) => {
    setResendingSubId(null);
    setResendError(null);
    setEditingSubId(subId);
    const suggested = currentUserId
      ? `${currentUserId}2`
      : DEFAULT_USER_ID_SUGGESTION[subName] || normalizeSubdivisionLoginId(subName);
    setUserIdInput(suggested);
    setPasswordInput(generateSubdivisionPassword());
    setHostEmailInput((currentHostEmail || '').trim().toLowerCase());
    setShowPassword(true);
    setFormError(null);
  };

  const openResendForm = (
    subId: PanchayatId,
    currentHostEmail?: string
  ) => {
    setEditingSubId(null);
    setFormError(null);
    setResendingSubId(subId);
    setResendEmailInput((currentHostEmail || '').trim().toLowerCase());
    const remembered = sessionPasswords[subId] || '';
    setResendPasswordInput(remembered);
    setShowResendPassword(Boolean(remembered));
    setResendError(null);
  };

  const triggerCredentialEmail = async (params: {
    toEmail: string;
    subdivisionName: string;
    coordinatorName: string;
    userId: string;
    password: string;
    isReset: boolean;
  }) => {
    const portalUrl = OFFICIAL_SUBDIVISION_PORTAL_URL;
    setIssuedCredentials((prev) =>
      prev && prev.userId === params.userId
        ? {
            ...prev,
            emailStatus: 'sending',
            emailMessage: `Sending User ID & Password instantly to ${params.toEmail}...`,
          }
        : prev
    );

    try {
      const idToken = (await auth.currentUser?.getIdToken()) || '';
      if (!idToken) {
        setIssuedCredentials((prev) =>
          prev && prev.userId === params.userId
            ? {
                ...prev,
                emailStatus: 'error',
                emailMessage: 'Admin sign-in token unavailable. Please copy or open Email Draft below.',
              }
            : prev
        );
        return;
      }

      const emailRes = await dispatchSubdivisionCredentialsEmail(
        {
          toEmail: params.toEmail,
          subdivisionName: params.subdivisionName,
          coordinatorName: params.coordinatorName,
          userId: params.userId,
          password: params.password,
          portalUrl,
          isReset: params.isReset,
        },
        idToken
      );

      setIssuedCredentials((prev) =>
        prev && prev.userId === params.userId
          ? {
              ...prev,
              emailStatus: emailRes.sent ? 'sent' : 'error',
              emailMessage: emailRes.message,
              mailtoHref: emailRes.mailtoHref,
            }
          : prev
      );

      if (emailRes.sent) {
        onShowToast(`Credentials emailed instantly to ${params.toEmail}.`);
      }
    } catch (err) {
      setIssuedCredentials((prev) =>
        prev && prev.userId === params.userId
          ? {
              ...prev,
              emailStatus: 'error',
              emailMessage:
                err instanceof Error ? err.message : 'Failed to dispatch credential email automatically.',
            }
          : prev
      );
    }
  };

  const handleCreateOrResetAccess = async (e: React.FormEvent, subId: PanchayatId, subName: string) => {
    e.preventDefault();
    setFormError(null);

    const cleanUserId = normalizeSubdivisionLoginId(userIdInput);
    const cleanHostEmail = hostEmailInput.trim().toLowerCase().slice(0, 160);
    if (!isValidSubdivisionLoginId(cleanUserId)) {
      setFormError({
        message:
          'User ID must be 3–32 lowercase characters starting with a letter/number (letters, digits, dot, underscore or hyphen).',
      });
      return;
    }
    if (passwordInput.length < 6) {
      setFormError({ message: 'Password must be at least 6 characters long.' });
      return;
    }
    if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanHostEmail)) {
      setFormError({
        message: `Enter a valid Host Circle Email ID for ${subName} Sub-Division so the User ID & Password can be emailed instantly.`,
      });
      return;
    }

    const existingConflict = Object.values(subdivisionAccounts).find(
      (a) =>
        a &&
        a.subdivisionId !== subId &&
        (a.userId || '').trim().toLowerCase() === cleanUserId
    );
    if (existingConflict) {
      setFormError({
        message: `User ID "${cleanUserId}" is already assigned to ${existingConflict.subdivisionName} Sub-Division. Pick a different User ID.`,
      });
      return;
    }

    setSavingCredentials(true);
    try {
      // Secondary Firebase Auth instance ('Secondary') provisions user without logging out DPSC Admin
      const { uid } = await createSubdivisionAuthAccount(cleanUserId, passwordInput);
      const existingAcc = subdivisionAccounts[subId];
      const isResetAction = Boolean(existingAcc?.uid && existingAcc?.userId);
      const currentSubDiv = portalConfig.panchayats.find((p) => p.id === subId);
      const coordName = (currentSubDiv?.convenorName || '').trim();
      const draftsCount = draftStudents.filter((s) => s.panchayatId === subId).length;
      const submittedForSub = submittedStudents.filter((s) => s.panchayatId === subId);

      const batch = writeBatch(db);
      batch.set(doc(db, 'subdivision_accounts', subId), {
        subdivisionId: subId,
        subdivisionName: subName,
        userId: cleanUserId,
        uid,
        active: true,
        isLocked: Boolean(existingAcc?.isLocked),
        filledSlots:
          existingAcc?.filledSlots ??
          (submittedForSub.length > 0 ? countFilled64Slots(submittedForSub) : draftsCount),
        totalSlots: existingAcc?.totalSlots ?? 64,
        submittedCount: existingAcc?.submittedCount ?? submittedForSub.length,
        lastRefCode: existingAcc?.lastRefCode || '',
        lastRegistrationId: existingAcc?.lastRegistrationId || '',
        lockedBy: existingAcc?.lockedBy || adminActorLabel.slice(0, 120),
        createdBy: adminUid,
        createdAt: existingAcc?.createdAt || serverTimestamp(),
        ...(existingAcc?.submittedAt ? { submittedAt: existingAcc.submittedAt } : {}),
        updatedAt: serverTimestamp(),
      });

      // Keep Host Circle email synced in portalConfig and panchayatCoordinators if newly added/changed
      if (currentSubDiv && cleanHostEmail !== (currentSubDiv.convenorEmail || '').trim().toLowerCase()) {
        const updatedPanchayats = portalConfig.panchayats.map((p) =>
          p.id === subId ? { ...p, convenorEmail: cleanHostEmail } : p
        );
        batch.set(
          doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
          buildSafePortalConfigPayload({ ...portalConfig, panchayats: updatedPanchayats }, adminUid, serverTimestamp())
        );
        batch.set(doc(db, 'panchayatCoordinators', subId), {
          panchayatId: subId,
          panchayatName: currentSubDiv.name,
          coordinatorName: coordName,
          coordinatorEmail: cleanHostEmail,
          coordinatorPhone: (currentSubDiv.convenorPhone || '').trim().slice(0, 24),
          active: true,
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        });
      }

      await batch.commit();

      setSessionPasswords((prev) => ({ ...prev, [subId]: passwordInput }));
      setIssuedCredentials({
        subdivisionName: subName,
        coordinatorName: coordName,
        hostEmail: cleanHostEmail,
        userId: cleanUserId,
        password: passwordInput,
        isReset: isResetAction,
        emailStatus: 'sending',
        emailMessage: `Sending User ID & Password instantly to ${cleanHostEmail}...`,
      });
      setCopiedCreds(false);
      setEditingSubId(null);

      onLogAction(
        'config_updated',
        `Issued Sub-Division Login: ${subName} (${cleanUserId})`,
        `Created Firebase Auth account via Secondary instance (${subdivisionLoginIdToAuthEmail(cleanUserId)}) and dispatched instant email to ${cleanHostEmail}.`,
        { panchayatName: subName }
      );
      onShowToast(
        `${subName} Sub-Division login "${cleanUserId}" created — sending credentials to ${cleanHostEmail}...`
      );

      // Instant automated credential email to the concerned Host Circle
      void triggerCredentialEmail({
        toEmail: cleanHostEmail,
        subdivisionName: subName,
        coordinatorName: coordName,
        userId: cleanUserId,
        password: passwordInput,
        isReset: isResetAction,
      });
    } catch (err) {
      const firebaseErr = err as { code?: string; message?: string };
      const code = firebaseErr?.code || '';
      if (code === 'auth/email-already-in-use') {
        setFormError({
          message: `The User ID "${cleanUserId}" already has an existing Auth login (${subdivisionLoginIdToAuthEmail(cleanUserId)}). To issue fresh credentials immediately, change the User ID (e.g. ${cleanUserId}2 or ${cleanUserId}_26) and save again.`,
        });
      } else if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        setFormError({
          needsFirebaseSetup: true,
          message:
            'Email/Password sign-in provider must be enabled in Firebase Console -> Authentication -> Sign-in method before issuing Sub-Division logins.',
        });
      } else if (code === 'auth/weak-password') {
        setFormError({ message: 'Password is too weak. Use at least 6 characters with letters and numbers.' });
      } else {
        setFormError({
          message: firebaseErr?.message || 'Unable to provision Sub-Division account.',
        });
      }
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleResendCredentialsToEmail = async (
    e: React.FormEvent,
    subId: PanchayatId,
    subName: string,
    existingUserId: string
  ) => {
    e.preventDefault();
    setResendError(null);

    const cleanEmail = resendEmailInput.trim().toLowerCase().slice(0, 160);
    if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanEmail)) {
      setResendError(`Enter a valid Host Circle Email ID for ${subName} Sub-Division.`);
      return;
    }
    if (resendPasswordInput.length < 6) {
      setResendError(
        'Enter the issued Password (min 6 characters) to resend, or click "Forgot? Issue Fresh Login" to create a new one.'
      );
      return;
    }

    setResendingSubmitting(true);
    try {
      const currentSubDiv = portalConfig.panchayats.find((p) => p.id === subId);
      const coordName = (currentSubDiv?.convenorName || '').trim();

      // Keep Host Circle email synced if updated in the resend box
      if (currentSubDiv && cleanEmail !== (currentSubDiv.convenorEmail || '').trim().toLowerCase()) {
        const updatedPanchayats = portalConfig.panchayats.map((p) =>
          p.id === subId ? { ...p, convenorEmail: cleanEmail } : p
        );
        const batch = writeBatch(db);
        batch.set(
          doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
          buildSafePortalConfigPayload({ ...portalConfig, panchayats: updatedPanchayats }, adminUid, serverTimestamp())
        );
        batch.set(doc(db, 'panchayatCoordinators', subId), {
          panchayatId: subId,
          panchayatName: currentSubDiv.name,
          coordinatorName: coordName,
          coordinatorEmail: cleanEmail,
          coordinatorPhone: (currentSubDiv.convenorPhone || '').trim().slice(0, 24),
          active: true,
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        });
        await batch.commit();
      }

      setSessionPasswords((prev) => ({ ...prev, [subId]: resendPasswordInput }));
      setIssuedCredentials({
        subdivisionName: subName,
        coordinatorName: coordName,
        hostEmail: cleanEmail,
        userId: existingUserId,
        password: resendPasswordInput,
        isReset: false,
        emailStatus: 'sending',
        emailMessage: `Resending User ID & Password to ${cleanEmail}...`,
      });
      setCopiedCreds(false);
      setResendingSubId(null);

      onLogAction(
        'config_updated',
        `Resent Sub-Division Login Email: ${subName} (${existingUserId})`,
        `Dispatched User ID & Password email to ${cleanEmail} with portal link ${OFFICIAL_SUBDIVISION_PORTAL_URL}.`,
        { panchayatName: subName }
      );

      await triggerCredentialEmail({
        toEmail: cleanEmail,
        subdivisionName: subName,
        coordinatorName: coordName,
        userId: existingUserId,
        password: resendPasswordInput,
        isReset: false,
      });
    } catch (err) {
      setResendError(err instanceof Error ? err.message : 'Unable to resend User ID & Password.');
    } finally {
      setResendingSubmitting(false);
    }
  };

  const handleToggleAccessActive = async (subId: PanchayatId, subName: string, nextActive: boolean) => {
    const acc = subdivisionAccounts[subId];
    if (!acc) return;
    setBusySubId(subId);
    try {
      await updateDoc(doc(db, 'subdivision_accounts', subId), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      onLogAction(
        'config_updated',
        nextActive
          ? `Activated Sub-Division Login: ${subName}`
          : `Paused Sub-Division Login: ${subName}`,
        `Set active=${nextActive} for User ID "${acc.userId || subId}".`,
        { panchayatName: subName }
      );
      onShowToast(
        nextActive
          ? `${subName} Sub-Division login activated.`
          : `${subName} Sub-Division login paused.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `subdivision_accounts/${subId}`);
    } finally {
      setBusySubId(null);
    }
  };

  const handleLockRoster = async (subId: PanchayatId, subName: string) => {
    const acc = subdivisionAccounts[subId];
    const lock = panchayatLocks[subId];
    const subSubmitted = submittedStudents.filter((s) => s.panchayatId === subId);
    const subDrafts = draftStudents.filter((s) => s.panchayatId === subId);

    setBusySubId(subId);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'subdivision_accounts', subId), {
        subdivisionId: subId,
        subdivisionName: subName,
        ...(acc?.userId ? { userId: acc.userId } : {}),
        ...(acc?.uid ? { uid: acc.uid } : {}),
        ...(typeof acc?.active === 'boolean' ? { active: acc.active } : { active: true }),
        isLocked: true,
        filledSlots:
          acc?.filledSlots ??
          countFilled64Slots(subSubmitted.length > 0 ? subSubmitted : subDrafts),
        totalSlots: acc?.totalSlots ?? 64,
        submittedCount: acc?.submittedCount ?? subSubmitted.length,
        lastRefCode: acc?.lastRefCode || lock?.lastRefCode || '',
        lastRegistrationId: acc?.lastRegistrationId || lock?.lastRegistrationId || '',
        lockedBy: adminActorLabel.slice(0, 120),
        ...(acc?.createdBy ? { createdBy: acc.createdBy } : {}),
        createdAt: acc?.createdAt || serverTimestamp(),
        ...(acc?.submittedAt ? { submittedAt: acc.submittedAt } : {}),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'panchayatLocks', subId), {
        panchayatId: subId,
        panchayatName: subName,
        closed: true,
        lastRefCode: lock?.lastRefCode || acc?.lastRefCode || '',
        lastRegistrationId: lock?.lastRegistrationId || acc?.lastRegistrationId || '',
        closedBy: adminActorLabel.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      onLogAction(
        'config_updated',
        `Locked ${subName} Sub-Division Roster`,
        `Manually locked ${subName} roster (isLocked: true) from Subdivision Logins console.`,
        { panchayatName: subName }
      );
      onShowToast(`Locked ${subName} Sub-Division roster.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `subdivision_accounts/${subId}`);
    } finally {
      setBusySubId(null);
    }
  };

  /**
   * Unlocks a subdivision's roster after Final Submit and reverts its submitted students
   * back to `status: 'draft'` so the subdivision user can fix mistakes immediately, while
   * removing unfinalized rows from official DPSC Results / Tabulation / Chest Number lists.
   */
  const handleUnlockAndReopenRoster = async (
    subId: PanchayatId,
    subName: string,
    subCode: string
  ) => {
    const acc = subdivisionAccounts[subId];
    const lock = panchayatLocks[subId];
    const lastRegId = acc?.lastRegistrationId || lock?.lastRegistrationId || '';
    const lastRefCode = acc?.lastRefCode || lock?.lastRefCode || '';
    const toRevert = submittedStudents.filter((s) =>
      lastRegId ? s.registrationId === lastRegId : s.panchayatId === subId
    );
    const allDraftLike = [
      ...draftStudents.filter((s) => s.panchayatId === subId),
      ...toRevert,
    ];
    const nextDraftSlots = countFilled64Slots(allDraftLike);
    const draftRegId = `reg_draft_${subId}`;
    const draftRefCode = `DRAFT-${subCode}`.slice(0, 40);

    setBusySubId(subId);
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      for (const stu of toRevert) {
        ops.push((batch) =>
          batch.update(doc(db, 'students', stu.id), {
            status: 'draft',
            registrationId: draftRegId,
            refCode: draftRefCode,
            chestNumber: '',
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (lastRegId) {
        const regExists = registrations.some((r) => r.id === lastRegId);
        if (regExists) {
          ops.push((batch) => batch.delete(doc(db, 'registrations', lastRegId)));
        }
      }
      if (lastRefCode) {
        ops.push((batch) => batch.delete(doc(db, 'tracking', lastRefCode)));
      }

      ops.push((batch) =>
        batch.set(doc(db, 'subdivision_accounts', subId), {
          subdivisionId: subId,
          subdivisionName: subName,
          ...(acc?.userId ? { userId: acc.userId } : {}),
          ...(acc?.uid ? { uid: acc.uid } : {}),
          ...(typeof acc?.active === 'boolean' ? { active: acc.active } : { active: true }),
          isLocked: false,
          filledSlots: nextDraftSlots,
          totalSlots: acc?.totalSlots ?? 64,
          submittedCount: 0,
          lastRefCode: '',
          lastRegistrationId: '',
          lockedBy: `Unlocked by ${adminActorLabel}`.slice(0, 120),
          ...(acc?.createdBy ? { createdBy: acc.createdBy } : {}),
          createdAt: acc?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      ops.push((batch) =>
        batch.set(doc(db, 'panchayatLocks', subId), {
          panchayatId: subId,
          panchayatName: subName,
          closed: false,
          lastRefCode: '',
          lastRegistrationId: '',
          closedBy: adminActorLabel.slice(0, 120),
          updatedAt: serverTimestamp(),
        })
      );

      const CHUNK_SIZE = 220;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK_SIZE).forEach((apply) => apply(batch));
        await batch.commit();
      }

      onLogAction(
        'config_updated',
        `Unlocked ${subName} Roster for Corrections (${toRevert.length} Reopened as Draft)`,
        `Set isLocked=false on subdivision_accounts/${subId}${
          toRevert.length > 0
            ? ` and reverted ${toRevert.length} submitted entry(s) back to status: 'draft' for editing.`
            : '.'
        }`,
        { panchayatName: subName, refCode: lastRefCode || undefined }
      );
      onShowToast(
        toRevert.length > 0
          ? `Unlocked ${subName} Sub-Division and reopened ${toRevert.length} entries as editable Drafts.`
          : `Unlocked ${subName} Sub-Division roster for editing.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `subdivision_accounts/${subId}`);
    } finally {
      setBusySubId(null);
    }
  };

  const copyCredentials = async () => {
    if (!issuedCredentials) return;
    const text = `North 24 Parganas DPSC — 42nd Annual Sports 2026
Sub-Division: ${issuedCredentials.subdivisionName}
Participant Submission Login Portal: ${OFFICIAL_SUBDIVISION_PORTAL_URL}
User ID: ${issuedCredentials.userId}
Password: ${issuedCredentials.password}
Note: Sign in using User ID & Password only (no @ needed). Enter up to 64 slots (32 events × 2) and click Final Submit All to DPSC.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      window.setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      onShowToast('Copy the User ID and Password manually from the confirmation box.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-ochre-deep font-display font-bold text-lg sm:text-xl">
              <KeyRound className="size-5 text-saffron shrink-0" />
              Sub-Division Login Accounts &amp; 64-Slot Batch Controls
            </div>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-3xl">
              Issue dedicated <strong>User ID + Password</strong> credentials for each of the 4 official North 24 Parganas Sub-Divisions via a secondary Firebase Auth instance so your Admin session stays signed in, and send or resend credentials to the concerned Host Circle&apos;s email ID anytime. Monitor live <strong>Draft vs. Submitted</strong> counts (<span className="font-mono">X / 64</span>) and unlock any locked roster if a Sub-Division needs to fix mistakes.
            </p>
            <p className="text-xs text-ochre-deep font-semibold flex flex-wrap items-center gap-1.5 pt-0.5">
              <span>Participant Submission Login Portal:</span>
              <a
                href={OFFICIAL_SUBDIVISION_PORTAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-saffron underline hover:text-ochre-deep break-all"
              >
                {OFFICIAL_SUBDIVISION_PORTAL_URL}
              </a>
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-lg border border-line bg-surface px-3.5 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Logins Ready</p>
              <p className="font-mono text-lg font-bold text-ochre-deep tabular-nums">
                {totals.loginsConfigured}/{portalConfig.panchayats.length}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface px-3.5 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Live Drafts</p>
              <p className="font-mono text-lg font-bold text-saffron tabular-nums">{totals.draftEntries}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">Submitted</p>
              <p className="font-mono text-lg font-bold text-emerald-900 tabular-nums">
                {totals.submittedEntries}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Newly Issued Credentials Receipt Banner (One-time display + Instant Email Status) */}
      {issuedCredentials && (
        <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900 font-display font-bold text-base">
              <ShieldCheck className="size-5 text-emerald-700" />
              Credentials Ready for {issuedCredentials.subdivisionName} Sub-Division
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {issuedCredentials.emailStatus !== 'sending' && (
                <button
                  type="button"
                  onClick={() =>
                    void triggerCredentialEmail({
                      toEmail: issuedCredentials.hostEmail,
                      subdivisionName: issuedCredentials.subdivisionName,
                      coordinatorName: issuedCredentials.coordinatorName,
                      userId: issuedCredentials.userId,
                      password: issuedCredentials.password,
                      isReset: issuedCredentials.isReset,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
                >
                  <Send className="size-3.5" />
                  {issuedCredentials.emailStatus === 'sent' ? 'Resend Email' : 'Retry Instant Email'}
                </button>
              )}
              {issuedCredentials.mailtoHref && (
                <a
                  href={issuedCredentials.mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400 bg-white text-emerald-900 text-xs font-semibold hover:bg-emerald-100"
                >
                  <Mail className="size-3.5" />
                  Open Email Draft
                </a>
              )}
              <button
                type="button"
                onClick={() => void copyCredentials()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                {copiedCreds ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copiedCreds ? 'Copied Details' : 'Copy Login Details'}
              </button>
              <button
                type="button"
                onClick={() => setIssuedCredentials(null)}
                className="text-xs font-semibold text-emerald-900 hover:underline px-2 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>

          <div
            className={`rounded-lg border px-3.5 py-2.5 flex items-start gap-2 text-xs ${
              issuedCredentials.emailStatus === 'sent'
                ? 'bg-emerald-100/80 border-emerald-300 text-emerald-950'
                : issuedCredentials.emailStatus === 'sending'
                  ? 'bg-saffron-soft border-saffron/40 text-ochre-deep'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            {issuedCredentials.emailStatus === 'sending' ? (
              <Loader2 className="size-4 shrink-0 animate-spin mt-0.5" />
            ) : issuedCredentials.emailStatus === 'sent' ? (
              <Mail className="size-4 shrink-0 text-emerald-700 mt-0.5" />
            ) : (
              <AlertTriangle className="size-4 shrink-0 text-amber-700 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">
                {issuedCredentials.emailStatus === 'sent'
                  ? `Instant Email Delivered to ${issuedCredentials.hostEmail}`
                  : issuedCredentials.emailStatus === 'sending'
                    ? `Sending Instant Email to ${issuedCredentials.hostEmail}...`
                    : `Automatic Email Pending Server SMTP Setup (${issuedCredentials.hostEmail})`}
              </p>
              <p className="opacity-90 mt-0.5">{issuedCredentials.emailMessage}</p>
            </div>
          </div>

          <p className="text-xs text-emerald-950">
            Login Portal included in email:{' '}
            <span className="font-mono font-bold underline">{OFFICIAL_SUBDIVISION_PORTAL_URL}</span>. Passwords are
            encrypted in Firebase Authentication and are not stored in Firestore.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white border border-emerald-200 rounded-lg p-3.5 text-xs">
            <div>
              <p className="text-[11px] font-semibold text-ink-muted">Host Circle Email</p>
              <p className="font-mono text-xs font-bold text-ink mt-1 break-all">{issuedCredentials.hostEmail}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-ink-muted">User ID (No @ needed)</p>
              <p className="font-mono text-sm font-bold text-ochre-deep mt-0.5">{issuedCredentials.userId}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-ink-muted">Password</p>
              <p className="font-mono text-sm font-bold text-ochre-deep mt-0.5">{issuedCredentials.password}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-ink-muted">Internal Auth Account</p>
              <p className="font-mono text-xs text-ink-muted mt-1 break-all">
                {subdivisionLoginIdToAuthEmail(issuedCredentials.userId)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4 Sub-Division Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {subdivisionRows.map(({ subDiv, acc, lock, drafts, submitted, draftSlots, submittedSlots, isLocked, hasLogin, isActiveLogin }) => {
          const isEditingThis = editingSubId === subDiv.id;
          const isResendingThis = resendingSubId === subDiv.id;
          const isBusy = busySubId === subDiv.id;
          const activeSlotValue = isLocked ? Math.max(submittedSlots, acc?.filledSlots ?? 0) : draftSlots;
          const progressPct = Math.min(100, Math.round((activeSlotValue / 64) * 100));
          const displayRefCode = acc?.lastRefCode || lock?.lastRefCode || '';

          return (
            <div
              key={subDiv.id}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                isLocked ? 'border-emerald-300' : hasLogin ? 'border-line' : 'border-amber-300'
              }`}
            >
              <div className="space-y-4">
                {/* Top Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-line">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-saffron">{subDiv.code}</span>
                      <h3 className="font-display font-bold text-lg text-ochre-deep">
                        {subDiv.name} Sub-Division
                      </h3>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {subDiv.convenorName ? (
                        <>Co-Ordinator: <strong className="text-ink">{subDiv.convenorName}</strong></>
                      ) : (
                        'Co-Ordinator name not assigned yet in 4 Sub-Div Host Circles'
                      )}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-0.5 flex items-center gap-1">
                      <Mail className="size-3 text-saffron shrink-0" />
                      <span>
                        Host Circle Email:{' '}
                        <strong className={`font-mono ${subDiv.convenorEmail ? 'text-ink' : 'text-amber-700'}`}>
                          {subDiv.convenorEmail || 'Not set (enter below when issuing login)'}
                        </strong>
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                        isLocked
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-saffron-soft text-ochre-deep border-saffron/30'
                      }`}
                    >
                      {isLocked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                      {isLocked ? 'Final Submitted · Locked' : 'Draft Mode · Open'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                        isActiveLogin
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : hasLogin
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-red-50 text-red-800 border-red-200'
                      }`}
                    >
                      {isActiveLogin ? 'Login Active' : hasLogin ? 'Login Paused' : 'No Login Created'}
                    </span>
                  </div>
                </div>

                {/* Live Draft vs Submitted Stats */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-surface border border-line px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-ink-muted">Live Drafts</p>
                      <p className="font-mono text-base font-bold text-ochre-deep tabular-nums mt-0.5">
                        {drafts.length} <span className="text-[11px] font-normal text-ink-muted">({draftSlots}/64 slots)</span>
                      </p>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-emerald-800">Submitted</p>
                      <p className="font-mono text-base font-bold text-emerald-900 tabular-nums mt-0.5">
                        {submitted.length} <span className="text-[11px] font-normal text-emerald-800">({submittedSlots}/64 slots)</span>
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface border border-line px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-ink-muted">Assigned User ID</p>
                      <p className="font-mono text-xs font-bold text-ink truncate mt-1">
                        {acc?.userId || 'Not Set'}
                      </p>
                    </div>
                  </div>

                  {/* 64-Slot Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                      <span>32 Events × 2 Qualifiers Progress</span>
                      <span className="font-mono font-bold text-ochre-deep tabular-nums">
                        {activeSlotValue} / 64 ({progressPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface border border-line overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          activeSlotValue >= 64 ? 'bg-emerald-600' : 'bg-saffron'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    {displayRefCode && (
                      <p className="text-[11px] text-ink-muted">
                        Last Submission Ref:{' '}
                        <span className="font-mono font-bold text-ochre-deep">{displayRefCode}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Inline Credential Creation / Reset Form */}
                {isEditingThis && (
                  <form
                    onSubmit={(e) => void handleCreateOrResetAccess(e, subDiv.id, subDiv.name)}
                    className="rounded-xl border border-saffron/40 bg-saffron-soft/35 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ochre-deep">
                        {hasLogin
                          ? `Reset / Issue Fresh Login for ${subDiv.name}`
                          : `Create Login for ${subDiv.name} Sub-Division`}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubId(null);
                          setFormError(null);
                        }}
                        className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    {formError && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                        <div className="flex items-start gap-1.5 font-semibold">
                          <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-700" />
                          <span>{formError.message}</span>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                          User ID (Plain Username, No @ Needed) *
                        </label>
                        <input
                          type="text"
                          required
                          value={userIdInput}
                          onChange={(e) => setUserIdInput(e.target.value)}
                          placeholder={`e.g. ${DEFAULT_USER_ID_SUGGESTION[subDiv.name] || 'barasat'}`}
                          maxLength={32}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-saffron"
                        />
                        <p className="text-[10px] text-ink-muted mt-1 font-mono truncate">
                          Auth Email: {normalizedUserIdPreview || 'userid'}@{SUBDIVISION_AUTH_DOMAIN}
                        </p>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-ochre-deep">Password *</label>
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordInput(generateSubdivisionPassword());
                              setShowPassword(true);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-saffron hover:underline cursor-pointer"
                          >
                            <Sparkles className="size-3" />
                            Generate
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={passwordInput}
                            onChange={(e) => setPasswordInput(e.target.value)}
                            placeholder="Min 6 characters"
                            className="w-full pl-3 pr-9 py-2 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-saffron"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-ochre-deep mb-1">
                        Host Circle Email ID (User ID &amp; Password Sent Instantly) *
                      </label>
                      <input
                        type="email"
                        required
                        maxLength={160}
                        value={hostEmailInput}
                        onChange={(e) => setHostEmailInput(e.target.value)}
                        placeholder={`hostcircle.${DEFAULT_USER_ID_SUGGESTION[subDiv.name] || 'subdivision'}@example.com`}
                        className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-saffron"
                      />
                      <p className="text-[10px] text-ink-muted mt-1">
                        Automatically synced with the {subDiv.name} Host Circle directory. Credentials will be dispatched to this email immediately upon saving.
                      </p>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingCredentials}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="size-3.5" />
                        {savingCredentials ? 'Creating & Sending Email...' : 'Save Login & Email Host Circle'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Inline Resend User ID & Password to Host Circle Email Form */}
                {isResendingThis && acc?.userId && (
                  <form
                    onSubmit={(e) =>
                      void handleResendCredentialsToEmail(e, subDiv.id, subDiv.name, acc.userId || '')
                    }
                    className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <Send className="size-3.5 text-emerald-700" />
                        Resend User ID &amp; Password to {subDiv.name} Host Circle Email
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setResendingSubId(null);
                          setResendError(null);
                        }}
                        className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    {resendError && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-1.5 font-semibold">
                        <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-700" />
                        <span>{resendError}</span>
                      </div>
                    )}

                    <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Assigned User ID:{' '}
                        <strong className="font-mono text-ochre-deep text-xs">{acc.userId}</strong>
                      </span>
                      <span className="text-ink-muted truncate">
                        Portal:{' '}
                        <span className="font-mono font-semibold text-ochre-deep">
                          {OFFICIAL_SUBDIVISION_PORTAL_URL}
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-950 mb-1">
                          Respective Circle Email ID *
                        </label>
                        <input
                          type="email"
                          required
                          maxLength={160}
                          value={resendEmailInput}
                          onChange={(e) => setResendEmailInput(e.target.value)}
                          placeholder={`hostcircle.${DEFAULT_USER_ID_SUGGESTION[subDiv.name] || 'subdivision'}@example.com`}
                          className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-emerald-600"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-emerald-950">
                            Issued Password *
                          </label>
                          <button
                            type="button"
                            onClick={() => openProvisionForm(subDiv.id, subDiv.name, acc.userId, resendEmailInput || subDiv.convenorEmail)}
                            className="text-[10px] font-bold text-saffron hover:underline cursor-pointer"
                          >
                            Forgot? Issue Fresh Login
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showResendPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={resendPasswordInput}
                            onChange={(e) => setResendPasswordInput(e.target.value)}
                            placeholder="Enter issued password"
                            className="w-full pl-3 pr-9 py-2 rounded-lg border border-line bg-white text-xs font-mono focus:outline-none focus:border-emerald-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowResendPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            {showResendPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                        <p className="text-[10px] text-emerald-900 mt-1">
                          {sessionPasswords[subDiv.id]
                            ? 'Auto-filled from current session — click Send to email immediately.'
                            : 'Firebase encrypts passwords after creation; enter the issued password or issue a fresh login.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {resendEmailInput.trim() && resendPasswordInput.length >= 6 && (
                        <a
                          href={(() => {
                            const draft = buildSubdivisionCredentialsEmailDraft({
                              toEmail: resendEmailInput.trim(),
                              subdivisionName: subDiv.name,
                              coordinatorName: subDiv.convenorName,
                              userId: acc.userId || '',
                              password: resendPasswordInput,
                              portalUrl: OFFICIAL_SUBDIVISION_PORTAL_URL,
                            });
                            return buildMailtoHref(resendEmailInput.trim(), draft.subject, draft.textBody);
                          })()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold hover:bg-emerald-100"
                        >
                          <Mail className="size-3.5" />
                          Open Email Draft
                        </a>
                      )}
                      <button
                        type="submit"
                        disabled={resendingSubmitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="size-3.5" />
                        {resendingSubmitting ? 'Resending Email...' : 'Send User ID & Password'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Action Controls Footer */}
              <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openProvisionForm(subDiv.id, subDiv.name, acc?.userId, subDiv.convenorEmail)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="size-3.5" />
                    {hasLogin ? 'Reset / New Login' : 'Set User ID & Password'}
                  </button>

                  {hasLogin && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openResendForm(subDiv.id, subDiv.convenorEmail)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      Resend User ID &amp; Password
                    </button>
                  )}

                  {hasLogin && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleAccessActive(subDiv.id, subDiv.name, !isActiveLogin)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                        isActiveLogin
                          ? 'bg-white border-amber-300 text-amber-900 hover:bg-amber-50'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="size-3.5" />
                      {isActiveLogin ? 'Pause Access' : 'Activate Access'}
                    </button>
                  )}
                </div>

                {isLocked ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleUnlockAndReopenRoster(subDiv.id, subDiv.name, subDiv.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Unlock className="size-3.5" />
                    {isBusy
                      ? 'Unlocking...'
                      : submitted.length > 0
                        ? `Unlock & Reopen (${submitted.length} as Draft)`
                        : 'Unlock Roster'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleLockRoster(subDiv.id, subDiv.name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Lock className="size-3.5" />
                    {isBusy ? 'Locking...' : 'Lock Roster'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
