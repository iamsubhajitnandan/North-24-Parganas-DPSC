import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Trash2,
  User,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  COUNSELING_APPT_DESK_AUTH_DOMAIN,
  apptDeskLoginIdToAuthEmail,
  isValidApptDeskLoginId,
  normalizeApptDeskLoginId,
} from '../../data/defaults';
import { useFirebase } from '../../context/FirebaseContext';
import { createCounselingApptDeskAuthAccount, db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type CounselingAppointmentDeskAccountRecord } from '../../types/sports';

export function AppointmentDeskAccountsPanel({
  adminEmail,
}: {
  adminEmail: string;
}) {
  const [accounts, setAccounts] = useState<CounselingAppointmentDeskAccountRecord[]>([]);
  const [officerName, setOfficerName] = useState('');
  const [designation, setDesignation] = useState('Appointment Desk Officer');
  const [deskLabel, setDeskLabel] = useState('Appointment Desk 1');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'counselingAppointmentDesks'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CounselingAppointmentDeskAccountRecord)
          .sort((a, b) => a.deskLabel.localeCompare(b.deskLabel) || a.officerName.localeCompare(b.officerName));
        setAccounts(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'counselingAppointmentDesks');
      }
    );
    return () => unsub();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanLogin = normalizeApptDeskLoginId(loginId);
    if (!officerName.trim()) {
      setFeedback({ text: 'Enter the Appointment Desk Officer Name.', tone: 'err' });
      return;
    }
    if (!isValidApptDeskLoginId(cleanLogin)) {
      setFeedback({ text: 'Login ID must be 3–32 characters (letters, numbers, dots, hyphens, underscores).', tone: 'err' });
      return;
    }
    if (password.length < 6) {
      setFeedback({ text: 'Password must be at least 6 characters.', tone: 'err' });
      return;
    }

    setCreating(true);
    try {
      const { uid } = await createCounselingApptDeskAuthAccount(cleanLogin, password);
      const now = new Date().toISOString();
      const record: CounselingAppointmentDeskAccountRecord = {
        uid,
        loginId: cleanLogin,
        authEmail: apptDeskLoginIdToAuthEmail(cleanLogin),
        officerName: officerName.trim(),
        designation: designation.trim() || 'Appointment Desk Officer',
        deskLabel: deskLabel.trim() || 'Appointment Desk',
        active: true,
        createdByEmail: adminEmail || 'admin',
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(doc(db, 'counselingAppointmentDesks', uid), record);
      setOfficerName('');
      setLoginId('');
      setPassword('');
      setFeedback({
        text: `Appointment Desk login "${cleanLogin}" created for ${record.officerName}. Share the Login ID and Password with the Appointment Desk.`,
        tone: 'ok',
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setFeedback({ text: `Login ID "${cleanLogin}" is already in use. Choose another Login ID.`, tone: 'err' });
      } else {
        setFeedback({
          text: err instanceof Error ? err.message : 'Unable to create Appointment Desk login.',
          tone: 'err',
        });
      }
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (acc: CounselingAppointmentDeskAccountRecord) => {
    try {
      await updateDoc(doc(db, 'counselingAppointmentDesks', acc.uid), {
        active: !acc.active,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `counselingAppointmentDesks/${acc.uid}`);
    }
  };

  const handleDelete = async (uid: string) => {
    try {
      await deleteDoc(doc(db, 'counselingAppointmentDesks', uid));
      setConfirmDeleteUid(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `counselingAppointmentDesks/${uid}`);
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Create Form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="lg:col-span-5 rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden"
      >
        <div className="p-4 bg-slate-950 text-white border-b-2 border-emerald-500">
          <h3 className="text-sm font-extrabold flex items-center gap-2">
            <KeyRound className="size-4 text-emerald-400" />
            Create Appointment Desk Login
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            Appointment Desk officers receive live pop-up alerts for forwarded candidates, allot schools, issue & print Appointment Letters, and trigger TV celebrations.
          </p>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
              Appointment Desk Officer Name *
            </label>
            <input
              type="text"
              required
              value={officerName}
              onChange={(e) => setOfficerName(e.target.value)}
              placeholder="e.g. Smt. Ananya Roy"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                Desk Label
              </label>
              <input
                type="text"
                value={deskLabel}
                onChange={(e) => setDeskLabel(e.target.value)}
                placeholder="Appointment Desk 1"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                Login ID *
              </label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="e.g. apptdesk1"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm focus:outline-none focus:border-emerald-600"
              />
              <p className="text-[10px] font-mono text-slate-500 mt-1 truncate">
                @{COUNSELING_APPT_DESK_AUTH_DOMAIN}
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                Password * (min 6)
              </label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 chars"
                  className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((p) => !p)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                >
                  {showPwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
          </div>

          {feedback && (
            <p
              className={`text-xs font-bold rounded-lg px-3 py-2 border ${
                feedback.tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
          >
            <Plus className="size-4" />
            {creating ? 'Creating Appointment Desk Login...' : 'Create Appointment Desk Account'}
          </button>
        </div>
      </form>

      {/* Active Accounts List */}
      <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-2">
              <Award className="size-4 text-emerald-700" />
              Active Appointment Desk Logins ({accounts.length})
            </h3>
            <p className="text-xs text-slate-600">
              Officers sign in at <strong>/#counseling</strong> using the “Appointment Desk Login” button.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {accounts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No Appointment Desk logins created yet. Create one using the form on the left.
            </div>
          ) : (
            accounts.map((acc) => (
              <div
                key={acc.uid}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-slate-950">{acc.officerName}</p>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                        acc.active
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-400'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {acc.active ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {acc.designation} · {acc.deskLabel}
                  </p>
                  <p className="text-xs font-mono text-emerald-800 font-bold mt-0.5">
                    Login ID: {acc.loginId}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(acc)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      acc.active
                        ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                        : 'border-emerald-400 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                    }`}
                  >
                    {acc.active ? <UserX className="size-3.5" /> : <UserCheck className="size-3.5" />}
                    {acc.active ? 'Disable' : 'Enable'}
                  </button>

                  {confirmDeleteUid === acc.uid ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDelete(acc.uid)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUid(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteUid(acc.uid)}
                      className="p-1.5 rounded-lg border border-slate-300 text-red-700 hover:bg-red-50 cursor-pointer"
                      aria-label={`Remove ${acc.loginId}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export function AppointmentDeskLoginModal({
  open,
  onClose,
  onLoginSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onLoginSuccess?: () => void;
}) {
  const { signInAsCounselingApptDesk } = useFirebase();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await signInAsCounselingApptDesk(loginId, password);
      if (res.ok) {
        setPassword('');
        onLoginSuccess?.();
        onClose();
      } else {
        setError(res.message || 'Unable to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Appointment Desk Login"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-300 shadow-2xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-400" />
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              DPSC North 24 Parganas Counseling
            </p>
            <h2 className="text-lg font-extrabold text-slate-950">Appointment Desk Login</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close appointment desk login"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          <p className="text-xs text-slate-600">
            Enter the Login ID and Password issued by the DPSC Admin for the Appointment Desk.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Appointment Desk Login ID
            </label>
            <div className="relative">
              <User className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="e.g. apptdesk1"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 font-mono text-sm focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-9 pr-9 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => !p)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
              >
                {showPwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs font-bold text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
          >
            <CheckCircle2 className="size-4" />
            {submitting ? 'Signing In...' : 'Sign In to Appointment Desk'}
          </button>
        </form>
      </div>
    </div>
  );
}
