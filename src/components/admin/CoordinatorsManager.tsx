import { useEffect, useState } from 'react';
import { Lock, Save, ShieldCheck, Unlock, Users } from 'lucide-react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import {
  buildSafePortalConfigPayload,
  getCirclesForSubDivision,
  PORTAL_CONFIG_DOC_ID,
} from '../../data/defaults';
import { useFirebase } from '../../context/FirebaseContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import { db, handleFirestoreError } from '../../lib/firebase';
import {
  OperationType,
  type PanchayatCoordinatorRecord,
  type PanchayatDefinition,
  type PanchayatId,
  type PortalConfig,
  type SchoolRegistration,
  type StudentEntry,
} from '../../types/sports';

interface SubDivisionCoordinatorDraft {
  id: PanchayatId;
  name: string;
  nameBn: string;
  code: string;
  coordinatorName: string;
  coordinatorSchool: string;
  coordinatorUdise: string;
  coordinatorEmail: string;
  coordinatorPhone: string;
  active: boolean;
}

export function CoordinatorsManager({
  adminUid,
  portalConfig,
  registrations,
  students,
  onShowToast,
}: {
  adminUid: string;
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  onShowToast: (msg: string) => void;
}) {
  const { user, isAdmin, isSiOfficial, panchayatLocks } = useFirebase();
  const [togglingLockId, setTogglingLockId] = useState<PanchayatId | null>(null);
  const [savingId, setSavingId] = useState<PanchayatId | null>(null);

  const [coordDocs, setCoordDocs] = useState<Record<string, PanchayatCoordinatorRecord>>({});
  const [drafts, setDrafts] = useState<Record<string, SubDivisionCoordinatorDraft>>({});

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'panchayatCoordinators'),
      (snap) => {
        const map: Record<string, PanchayatCoordinatorRecord> = {};
        snap.docs.forEach((d) => {
          map[d.id] = d.data() as PanchayatCoordinatorRecord;
        });
        setCoordDocs(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'panchayatCoordinators')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    setDrafts(() => {
      const next: Record<string, SubDivisionCoordinatorDraft> = {};
      portalConfig.panchayats.forEach((p) => {
        const existing = coordDocs[p.id];
        next[p.id] = {
          id: p.id,
          name: p.name,
          nameBn: p.nameBn || '',
          code: p.code || '',
          coordinatorName: p.convenorName || existing?.coordinatorName || '',
          coordinatorSchool: p.convenorSchool || '',
          coordinatorUdise: p.convenorUdise || '',
          coordinatorEmail: p.convenorEmail || existing?.coordinatorEmail || '',
          coordinatorPhone: p.convenorPhone || existing?.coordinatorPhone || '',
          active: existing ? existing.active : true,
        };
      });
      return next;
    });
  }, [portalConfig.panchayats, coordDocs]);

  const handleSaveSlot = async (pid: PanchayatId) => {
    const draft = drafts[pid];
    const currentSubDiv = portalConfig.panchayats.find((p) => p.id === pid);
    if (!draft || !currentSubDiv) return;

    const cleanEmail = draft.coordinatorEmail.trim().toLowerCase();
    if (cleanEmail && !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanEmail)) {
      onShowToast('Enter a valid Email ID (or leave blank).');
      return;
    }

    setSavingId(pid);
    try {
      const cleanConvenorName = draft.coordinatorName.trim().slice(0, 120);
      const cleanPhone = draft.coordinatorPhone.trim().slice(0, 24);
      const cleanSchool = draft.coordinatorSchool.trim().slice(0, 180);
      const cleanUdise = draft.coordinatorUdise.trim().slice(0, 24);
      const finalEmail = cleanEmail.slice(0, 160);

      const updatedPanchayats: PanchayatDefinition[] = portalConfig.panchayats.map((c) =>
        c.id === pid
          ? {
              ...c,
              convenorName: cleanConvenorName,
              convenorPhone: cleanPhone,
              convenorEmail: finalEmail,
              convenorSchool: cleanSchool,
              convenorUdise: cleanUdise,
            }
          : c
      );

      const batch = writeBatch(db);
      batch.set(doc(db, 'panchayatCoordinators', pid), {
        panchayatId: pid,
        panchayatName: currentSubDiv.name,
        coordinatorName: cleanConvenorName,
        coordinatorEmail: finalEmail,
        coordinatorPhone: cleanPhone,
        active: draft.active,
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });

      batch.set(
        doc(db, 'portalConfig', PORTAL_CONFIG_DOC_ID),
        buildSafePortalConfigPayload(
          { ...portalConfig, panchayats: updatedPanchayats },
          adminUid,
          serverTimestamp()
        )
      );

      await batch.commit();
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'convenor_updated',
          title: `Updated ${currentSubDiv.name} Sub-Division Co-Ordinator`,
          details: `Co-Ordinator: ${cleanConvenorName || 'Unassigned'} · Mobile: ${cleanPhone || '—'} · Email: ${finalEmail || '—'}.`,
          panchayatName: currentSubDiv.name,
          undoSnapshot: {
            kind: 'convenor_update',
            panchayatId: pid,
            previousCoordinator: {
              panchayatId: pid,
              panchayatName: currentSubDiv.name,
              coordinatorName: currentSubDiv.convenorName,
              coordinatorEmail: currentSubDiv.convenorEmail,
              coordinatorPhone: currentSubDiv.convenorPhone,
              active: true,
            },
            previousConfig: portalConfig,
          },
        });
      }
      onShowToast(`Saved ${currentSubDiv.name} Sub-Division Co-Ordinator details (locked read-only on public portal).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `panchayatCoordinators/${pid}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleSubmissionLock = async (pid: PanchayatId, panchayatName: string, shouldClose: boolean) => {
    setTogglingLockId(pid);
    try {
      const existingLock = panchayatLocks[pid];
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin });
      const actorLabel = (actor?.actorName || 'District Admin').slice(0, 120);

      await setDoc(doc(db, 'panchayatLocks', pid), {
        panchayatId: pid,
        panchayatName,
        closed: shouldClose,
        lastRefCode: existingLock?.lastRefCode || '',
        lastRegistrationId: existingLock?.lastRegistrationId || '',
        closedBy: actorLabel,
        updatedAt: serverTimestamp(),
      });

      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'config_updated',
          title: shouldClose
            ? `Closed ${panchayatName} Sub-Division Submission`
            : `Reopened ${panchayatName} Sub-Division Submission`,
          details: shouldClose
            ? `Manually closed public participant submission for ${panchayatName} Sub-Division.`
            : `Reopened participant submission for ${panchayatName} Sub-Division so the Sub-Division Co-Ordinator can submit.`,
          panchayatName,
          refCode: existingLock?.lastRefCode || undefined,
          undoSnapshot: {
            kind: 'panchayat_lock',
            panchayatId: pid,
            panchayatName,
            previous: existingLock
              ? {
                  panchayatId: existingLock.panchayatId,
                  panchayatName: existingLock.panchayatName,
                  closed: existingLock.closed,
                  lastRefCode: existingLock.lastRefCode || '',
                  lastRegistrationId: existingLock.lastRegistrationId || '',
                  closedBy: existingLock.closedBy || 'District Admin',
                }
              : null,
          },
        });
      }

      onShowToast(
        shouldClose
          ? `Submission closed for ${panchayatName} Sub-Division.`
          : `Submission reopened for ${panchayatName} Sub-Division.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `panchayatLocks/${pid}`);
    } finally {
      setTogglingLockId(null);
    }
  };

  const assignedCount = portalConfig.panchayats.filter((p) => Boolean(p.convenorName?.trim())).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-saffron-soft border border-saffron/30 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-ochre-deep font-display font-bold text-lg">
            <Users className="size-5 text-saffron" />
            4 Official Sub-Divisions — Host Circle Co-Ordinators (Admin-Locked Control)
          </div>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-3xl">
            Assign the official Host Circle Co-Ordinator Name, Mobile, Email, and Host Circle / Office for each of the 4 Sub-Divisions of North 24 Parganas (Barasat Sadar, Barrackpore, Basirhat, Bongaon). Details saved here appear as <strong>strictly read-only (uneditable)</strong> on the public Participant Entry portal — Sub-Division wise student details are entered by the Host Circle of the concerned Sub-Division once assigned here.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 bg-white border border-line rounded-lg px-4 py-2.5">
          <ShieldCheck className="size-5 text-emerald-700 shrink-0" />
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">Assigned Host Circles</p>
            <p className="font-mono text-base font-bold text-ochre-deep tabular-nums">
              {assignedCount} / {portalConfig.panchayats.length} Sub-Divisions
            </p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Division Cards */}
      <div className="grid grid-cols-1 gap-4">
        {portalConfig.panchayats.map((p, idx) => {
          const d = drafts[p.id];
          const subBatches = registrations.filter((r) => r.panchayatId === p.id);
          const subPendingCount = subBatches.filter((r) => r.status !== 'approved').length;
          const subStudentCount = students.filter((s) => s.panchayatId === p.id).length;
          const subLock = panchayatLocks[p.id];
          const isClosed = Boolean(subLock?.closed);
          const isAssigned = Boolean((d?.coordinatorName ?? p.convenorName ?? '').trim());
          const circlesCount = getCirclesForSubDivision(p.name).length;

          return (
            <div key={p.id} className="bg-white border border-line rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-saffron tabular-nums">
                    0{idx + 1}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-bold text-base text-ochre-deep">
                        {p.name} Sub-Division
                        {p.nameBn ? <span className="font-normal text-ink-muted"> ({p.nameBn})</span> : null}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-surface border border-line text-[10px] font-mono font-semibold text-ochre-deep">
                        {p.code} · {circlesCount} Circles
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                          isAssigned
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isAssigned ? 'Co-Ordinator Assigned (Locked Publicly)' : 'Unassigned — Entry Blocked'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                          isClosed
                            ? 'bg-red-50 text-red-800 border-red-200'
                            : 'bg-surface text-ink-muted border-line'
                        }`}
                      >
                        {isClosed ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                        {isClosed ? 'Submission Closed' : 'Submission Open'}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                      {subBatches.length} Batches ({subPendingCount} Pending) · {subStudentCount} Qualifiers Registered
                      {isClosed && subLock?.lastRefCode ? ` · Last Ref: ${subLock.lastRefCode}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={togglingLockId === p.id}
                    onClick={() => void handleToggleSubmissionLock(p.id, p.name, !isClosed)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 cursor-pointer ${
                      isClosed
                        ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    {isClosed ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />}
                    {togglingLockId === p.id
                      ? 'Updating...'
                      : isClosed
                        ? 'Reopen Submission'
                        : 'Close Submission'}
                  </button>
                  <button
                    type="button"
                    disabled={savingId === p.id}
                    onClick={() => void handleSaveSlot(p.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Save className="size-3.5" />
                    {savingId === p.id ? 'Saving...' : 'Save Co-Ordinator'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">
                    Sub-Division Co-Ordinator Name *
                  </label>
                  <input
                    type="text"
                    placeholder="Enter authorized Co-Ordinator full name"
                    value={d?.coordinatorName ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [p.id]: { ...prev[p.id], coordinatorName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    placeholder="10-digit mobile number"
                    value={d?.coordinatorPhone ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [p.id]: { ...prev[p.id], coordinatorPhone: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Email ID</label>
                  <input
                    type="email"
                    placeholder="coordinator@example.com"
                    value={d?.coordinatorEmail ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [p.id]: { ...prev[p.id], coordinatorEmail: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Office / School / Circle</label>
                  <input
                    type="text"
                    placeholder="e.g. Barasat Sadar Sub-Division Sports Office"
                    value={d?.coordinatorSchool ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [p.id]: { ...prev[p.id], coordinatorSchool: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
