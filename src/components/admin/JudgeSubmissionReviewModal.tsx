import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Gavel,
  Loader2,
  MonitorPlay,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../../data/defaults';
import {
  approveJudgeSubmission,
  deleteJudgeSubmission,
  returnJudgeSubmissionForRevision,
  saveJudgeSubmissionEdits,
  type EditablePodiumSet,
} from '../../lib/judgeResultWorkflow';
import { handleFirestoreError } from '../../lib/firebase';
import {
  OperationType,
  type ActivityLogActionType,
  type JudgeResultSubmission,
  type PodiumEntry,
  type StudentEntry,
} from '../../types/sports';

interface JudgeSubmissionReviewModalProps {
  open: boolean;
  submission: JudgeResultSubmission | null;
  pendingQueue: JudgeResultSubmission[];
  students: StudentEntry[];
  adminUid: string;
  adminActorLabel: string;
  onSelectSubmission: (id: string) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onLogAction: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

const clonePodium = (p: PodiumEntry): PodiumEntry => ({
  studentName: p?.studentName || '',
  schoolName: p?.schoolName || '',
  panchayatName: p?.panchayatName || '',
  chestNumber: p?.chestNumber || '',
  performance: p?.performance || '',
});

const PODIUM_SLOTS: Array<{
  key: keyof EditablePodiumSet;
  label: string;
  badgeClass: string;
  borderClass: string;
}> = [
  {
    key: 'firstPlace',
    label: '1st Place · Gold',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    borderClass: 'border-amber-200 bg-amber-50/45',
  },
  {
    key: 'secondPlace',
    label: '2nd Place · Silver',
    badgeClass: 'bg-slate-200 text-slate-900 border-slate-300',
    borderClass: 'border-slate-200 bg-slate-50/70',
  },
  {
    key: 'thirdPlace',
    label: '3rd Place · Bronze',
    badgeClass: 'bg-orange-100 text-orange-950 border-orange-300',
    borderClass: 'border-orange-200 bg-orange-50/45',
  },
];

export function JudgeSubmissionReviewModal({
  open,
  submission,
  pendingQueue,
  students,
  adminUid,
  adminActorLabel,
  onSelectSubmission,
  onClose,
  onShowToast,
  onLogAction,
}: JudgeSubmissionReviewModalProps) {
  const [editMode, setEditMode] = useState(false);
  const [draftPodium, setDraftPodium] = useState<EditablePodiumSet>({
    firstPlace: clonePodium({ studentName: '', schoolName: '', panchayatName: '', chestNumber: '', performance: '' }),
    secondPlace: clonePodium({ studentName: '', schoolName: '', panchayatName: '', chestNumber: '', performance: '' }),
    thirdPlace: clonePodium({ studentName: '', schoolName: '', panchayatName: '', chestNumber: '', performance: '' }),
  });
  const [showOnBigScreen, setShowOnBigScreen] = useState(true);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionRemarks, setRevisionRemarks] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<'approve' | 'draft' | 'save' | 'revise' | 'delete' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Sync draft whenever the inspected submission changes
  useEffect(() => {
    if (!submission) return;
    setDraftPodium({
      firstPlace: clonePodium(submission.firstPlace),
      secondPlace: clonePodium(submission.secondPlace),
      thirdPlace: clonePodium(submission.thirdPlace),
    });
    setEditMode(false);
    setRevisionOpen(false);
    setRevisionRemarks(submission.adminRemarks || '');
    setConfirmDelete(false);
    setLocalError(null);
  }, [submission?.id]);

  // Registered candidates matching this event's group & gender for quick admin swaps
  const eligibleStudents = useMemo(() => {
    if (!submission) return [];
    return students
      .filter((s) => {
        if (s.groupCode !== submission.groupCode || s.gender !== submission.gender) return false;
        const events = s.eventIds || [];
        return events.length === 0 || events.includes(submission.eventId);
      })
      .sort((a, b) => (a.chestNumber || '').localeCompare(b.chestNumber || '') || a.fullName.localeCompare(b.fullName));
  }, [students, submission]);

  if (!open || !submission) return null;

  const queueIndex = pendingQueue.findIndex((s) => s.id === submission.id);
  const hasMultiplePending = pendingQueue.length > 1;

  const moveToNextAfterAction = () => {
    const remaining = pendingQueue.filter((s) => s.id !== submission.id);
    if (remaining.length > 0) {
      onSelectSubmission(remaining[0].id);
    } else {
      onClose();
    }
  };

  const handleFieldChange = (
    slotKey: keyof EditablePodiumSet,
    field: keyof PodiumEntry,
    value: string
  ) => {
    setDraftPodium((prev) => ({
      ...prev,
      [slotKey]: {
        ...prev[slotKey],
        [field]: value,
      },
    }));
  };

  const handlePickStudent = (slotKey: keyof EditablePodiumSet, studentId: string) => {
    if (!studentId) return;
    const stu = eligibleStudents.find((s) => s.id === studentId);
    if (!stu) return;
    setDraftPodium((prev) => ({
      ...prev,
      [slotKey]: {
        ...prev[slotKey],
        studentName: stu.fullName,
        schoolName: stu.schoolName,
        panchayatName: stu.panchayatName || stu.circleName || '',
        chestNumber: stu.chestNumber || '',
      },
    }));
  };

  const handleApprove = async (publishLive: boolean) => {
    if (!draftPodium.firstPlace.studentName.trim()) {
      setLocalError('1st Place winner name is required before approving.');
      return;
    }
    setLocalError(null);
    setBusyAction(publishLive ? 'approve' : 'draft');
    try {
      const { certCount, bigScreenSwitched } = await approveJudgeSubmission({
        sub: submission,
        editedPodium: draftPodium,
        publishLive,
        showOnBigScreen: publishLive && showOnBigScreen,
        students,
        adminUid,
        adminActorLabel,
      });
      onLogAction(
        'result_saved',
        `Approved Judge Result: Group ${submission.groupCode} ${submission.gender} ${submission.eventName}`,
        `${publishLive ? 'Published LIVE to Big Screen' : 'Saved as Draft'} · Issued ${certCount} certificate(s) · 1st: ${draftPodium.firstPlace.studentName || '—'}${editMode ? ' (edited by admin)' : ''}.`
      );
      if (publishLive) {
        const extras = [
          bigScreenSwitched ? 'live on Big Screen' : 'published live',
          certCount > 0 ? `${certCount} digital certificate(s) issued` : null,
        ]
          .filter(Boolean)
          .join(' & ');
        onShowToast(
          `Approved Group ${submission.groupCode} ${submission.gender} — ${submission.eventName} (${extras}).`
        );
      } else {
        onShowToast(`Saved Group ${submission.groupCode} ${submission.gender} — ${submission.eventName} as Draft.`);
      }
      moveToNextAfterAction();
    } catch (err) {
      console.error('Approve judge submission failed:', err);
      setLocalError(err instanceof Error ? err.message : 'Unable to approve result.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveChangesOnly = async () => {
    if (!draftPodium.firstPlace.studentName.trim()) {
      setLocalError('1st Place winner name cannot be blank.');
      return;
    }
    setLocalError(null);
    setBusyAction('save');
    try {
      await saveJudgeSubmissionEdits({
        sub: submission,
        editedPodium: draftPodium,
      });
      onLogAction(
        'result_saved',
        `Updated Pending Judge Result: Group ${submission.groupCode} ${submission.gender} ${submission.eventName}`,
        `Admin updated winner details (kept pending for final approval).`
      );
      onShowToast('Saved your changes to the judge submission (still pending approval).');
      setEditMode(false);
    } catch (err) {
      console.error('Save judge submission edits failed:', err);
      setLocalError(err instanceof Error ? err.message : 'Unable to save edits.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendRevision = async () => {
    const clean = revisionRemarks.trim();
    if (clean.length < 3) {
      setLocalError('Please enter a short correction note so the Judge knows what to revise.');
      return;
    }
    setLocalError(null);
    setBusyAction('revise');
    try {
      await returnJudgeSubmissionForRevision({
        sub: submission,
        remarks: clean,
        adminActorLabel,
      });
      onLogAction(
        'status_change',
        `Sent Judge Result for Revision: Group ${submission.groupCode} ${submission.gender} ${submission.eventName}`,
        `Returned to Judge ${submission.judgeName} (${submission.judgeLoginId}): ${clean}`
      );
      onShowToast(`Sent Group ${submission.groupCode} ${submission.gender} — ${submission.eventName} back for revision.`);
      moveToNextAfterAction();
    } catch (err) {
      console.error('Return judge submission for revision failed:', err);
      setLocalError(err instanceof Error ? err.message : 'Unable to send back for revision.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    setLocalError(null);
    setBusyAction('delete');
    try {
      await deleteJudgeSubmission(submission.id);
      onLogAction(
        'result_saved',
        `Deleted Judge Submission: Group ${submission.groupCode} ${submission.gender} ${submission.eventName}`,
        `Removed submission from Judge ${submission.judgeName} (${submission.judgeLoginId}).`
      );
      onShowToast(`Deleted submission for Group ${submission.groupCode} ${submission.gender} — ${submission.eventName}.`);
      moveToNextAfterAction();
    } catch (err) {
      console.error('Delete judge submission failed:', err);
      setLocalError(err instanceof Error ? err.message : 'Unable to delete submission.');
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-ochre-deep/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="judge-review-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-white border-2 border-saffron/55 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-ochre-deep text-white px-5 py-4 flex items-start justify-between gap-4 border-b-2 border-saffron shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-gold">
              <BellRing className="size-3.5 shrink-0" />
              <span>Judge Result Action Required</span>
              {submission.status === 'pending' && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-amber-950">
                  Pending Approval
                </span>
              )}
              {submission.status === 'approved' && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-400 text-emerald-950">
                  Approved
                </span>
              )}
              {submission.status === 'rejected' && (
                <span className="px-2 py-0.5 rounded-full bg-red-300 text-red-950">
                  Sent for Revision
                </span>
              )}
            </div>
            <h2
              id="judge-review-modal-title"
              className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight"
            >
              Group {submission.groupCode} ({submission.gender}) — {submission.eventName}
            </h2>
            <p className="text-xs text-white/80 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <Gavel className="size-3.5 text-gold" />
                {submission.judgeName} ({submission.judgeLoginId})
              </span>
              <span>Updated: {formatTimestamp(submission.updatedAt || submission.createdAt)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 cursor-pointer"
            aria-label="Close popup"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Queue Pager (when multiple pending judge submissions exist) */}
        {hasMultiplePending && queueIndex >= 0 && (
          <div className="bg-amber-50 border-b border-amber-200 px-5 py-2 flex items-center justify-between gap-2 shrink-0 text-xs">
            <span className="font-bold text-amber-950">
              Pending Queue: {queueIndex + 1} of {pendingQueue.length} waiting for review
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  const prevIdx = (queueIndex - 1 + pendingQueue.length) % pendingQueue.length;
                  onSelectSubmission(pendingQueue[prevIdx].id);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 bg-white text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
              >
                <ChevronLeft className="size-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  const nextIdx = (queueIndex + 1) % pendingQueue.length;
                  onSelectSubmission(pendingQueue[nextIdx].id);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 bg-white text-amber-950 font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Next
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {submission.judgeNotes && (
            <div className="rounded-xl border border-saffron/30 bg-saffron-soft/45 px-4 py-2.5 text-xs text-ochre-deep">
              <span className="font-bold">Judge Note: </span>
              {submission.judgeNotes}
            </div>
          )}

          {localError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-900">
              {localError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-ochre-deep">
              Submitted Winners (1st, 2nd &amp; 3rd)
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                editMode
                  ? 'bg-ochre-deep text-white border-ochre-deep'
                  : 'bg-surface border-line text-ochre-deep hover:border-saffron'
              }`}
            >
              <Edit3 className="size-3.5" />
              {editMode ? 'Done Editing' : 'Change / Edit Winners'}
            </button>
          </div>

          <div className="space-y-3">
            {PODIUM_SLOTS.map(({ key, label, badgeClass, borderClass }) => {
              const entry = draftPodium[key];
              return (
                <div key={key} className={`rounded-xl border p-3.5 space-y-2.5 ${borderClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${badgeClass}`}>
                      {label}
                    </span>
                    {!editMode && entry.performance && (
                      <span className="font-mono text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        {entry.performance}
                      </span>
                    )}
                  </div>

                  {!editMode ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                      <div className="sm:col-span-5">
                        <p className="text-[10px] uppercase font-semibold text-ink-muted">Student Name</p>
                        <p className="text-sm font-extrabold text-ochre-deep">
                          {entry.studentName || '— Not entered —'}
                        </p>
                      </div>
                      <div className="sm:col-span-4">
                        <p className="text-[10px] uppercase font-semibold text-ink-muted">School</p>
                        <p className="font-semibold text-ink">{entry.schoolName || '—'}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <p className="text-[10px] uppercase font-semibold text-ink-muted">Sub-Division</p>
                        <p className="font-semibold text-ink">{entry.panchayatName || '—'}</p>
                      </div>
                      <div className="sm:col-span-1">
                        <p className="text-[10px] uppercase font-semibold text-ink-muted">Chest</p>
                        <p className="font-mono font-bold text-saffron">{entry.chestNumber || '—'}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {eligibleStudents.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            handlePickStudent(key, e.target.value);
                            e.currentTarget.value = '';
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ochre-deep"
                        >
                          <option value="">Quick-pick registered student ({eligibleStudents.length} eligible)...</option>
                          {eligibleStudents.map((stu) => (
                            <option key={stu.id} value={stu.id}>
                              [{stu.chestNumber || 'No Chest'}] {stu.fullName} — {stu.schoolName} ({stu.panchayatName})
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={entry.studentName}
                          onChange={(e) => handleFieldChange(key, 'studentName', e.target.value)}
                          placeholder="Student Name"
                          className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
                        />
                        <input
                          type="text"
                          value={entry.schoolName}
                          onChange={(e) => handleFieldChange(key, 'schoolName', e.target.value)}
                          placeholder="School Name"
                          className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={entry.panchayatName}
                          onChange={(e) => handleFieldChange(key, 'panchayatName', e.target.value)}
                          placeholder="Sub-Division"
                          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={entry.chestNumber}
                          onChange={(e) => handleFieldChange(key, 'chestNumber', e.target.value.toUpperCase())}
                          placeholder="Chest"
                          className="sm:col-span-1 px-2 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold"
                        />
                        <input
                          type="text"
                          value={entry.performance}
                          onChange={(e) => handleFieldChange(key, 'performance', e.target.value)}
                          placeholder="Time/Dist"
                          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {editMode && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSaveChangesOnly()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
              >
                {busyAction === 'save' ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                Save Changes Only (Keep Pending)
              </button>
            </div>
          )}

          {/* Approval Effect Checkbox */}
          <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showOnBigScreen}
              onChange={(e) => setShowOnBigScreen(e.target.checked)}
              className="mt-0.5 accent-emerald-700"
            />
            <div className="text-xs leading-relaxed text-emerald-950">
              <p className="font-bold flex flex-wrap items-center gap-1.5">
                <MonitorPlay className="size-3.5 text-emerald-700" />
                Show on Big Screen (/result?tv=true) &amp; Auto-Issue Digital Certificates
                <Award className="size-3.5 text-saffron" />
              </p>
              <p className="text-emerald-900/80">
                Approving publishes the winners live on the stadium Big Screen scoreboard and immediately issues verifiable QR + photo certificates for download.
              </p>
            </div>
          </label>

          {/* Send for Revision Panel */}
          {revisionOpen && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
              <label className="block text-xs font-bold text-amber-950">
                Revision instructions for Judge {submission.judgeName}:
              </label>
              <textarea
                rows={2}
                value={revisionRemarks}
                onChange={(e) => setRevisionRemarks(e.target.value)}
                placeholder="e.g. Recheck 2nd Place chest number or timing from the score sheet."
                className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs focus:outline-none focus:border-saffron"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSendRevision()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'revise' ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                  Confirm Send for Revision
                </button>
                <button
                  type="button"
                  onClick={() => setRevisionOpen(false)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Delete Confirm Inline */}
          {confirmDelete && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs font-bold text-red-900">
                Permanently delete this judge submission? This cannot be undone.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'delete' ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                  Yes, Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="bg-surface border-t border-line px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setConfirmDelete(false);
                setRevisionOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              Send for Revision
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setRevisionOpen(false);
                setConfirmDelete(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Delete
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleApprove(false)}
              className="px-3.5 py-2.5 rounded-xl border border-line bg-white hover:bg-saffron-soft text-ochre-deep text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'draft' ? 'Saving...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleApprove(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-extrabold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'approve' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              {busyAction === 'approve'
                ? 'Approving...'
                : 'Approve, Show on Big Screen & Issue Certificates'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
