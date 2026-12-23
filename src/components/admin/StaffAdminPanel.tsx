import { useEffect, useState } from 'react';
import { Award, Download, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { formatTimestamp, sanitizeDocId } from '../../data/defaults';
import { db, handleFirestoreError } from '../../lib/firebase';
import { downloadCsv } from '../../lib/emailHelper';
import {
  OperationType,
  type CertificateStatusRecord,
  type FieldEntryRecord,
  type ParticipantAttendanceRecord,
  type SchoolAttendanceRecord,
  type SchoolRegistration,
  type StaffAccessRecord,
  type StaffPermissions,
  type StaffRoleRecord,
  type StudentEntry,
} from '../../types/sports';

const ROLE_PRESETS: Array<{ name: string; description: string; permissions: StaffPermissions }> = [
  {
    name: 'Certificate Writing Desk',
    description: 'Strictly views Admin-declared results and marks which winner certificates have been written (no result editing).',
    permissions: {
      schoolAttendance: false,
      participantAttendance: false,
      teacherAttendance: false,
      fieldDataEntry: false,
      certificateWriting: true,
    },
  },
  {
    name: 'Reporting Desk Officer',
    description: 'Marks school reporting arrival, document check, and chest bib handover.',
    permissions: {
      schoolAttendance: true,
      participantAttendance: false,
      teacherAttendance: false,
      fieldDataEntry: false,
      certificateWriting: false,
    },
  },
  {
    name: 'Call Room Marshall',
    description: 'Verifies competitor reporting and call-room attendance before heats.',
    permissions: {
      schoolAttendance: false,
      participantAttendance: true,
      teacherAttendance: false,
      fieldDataEntry: false,
      certificateWriting: false,
    },
  },
  {
    name: 'Track & Field Judge',
    description: 'Logs heat qualifications, timings, distances, and 1st/2nd/3rd placements.',
    permissions: {
      schoolAttendance: false,
      participantAttendance: true,
      teacherAttendance: false,
      fieldDataEntry: true,
      certificateWriting: false,
    },
  },
];

const PERMISSION_LABELS: Array<[keyof StaffPermissions, string]> = [
  ['schoolAttendance', 'Sub-Division Reporting Attendance'],
  ['participantAttendance', 'Participant Call-Room Attendance'],
  ['fieldDataEntry', 'Field Event Judge Entry'],
  ['certificateWriting', 'Certificate Writing Desk (Mark Written Only)'],
];

export function StaffAdminPanel({
  registrations,
  students,
  canManageUsers = true,
  onShowToast,
}: {
  registrations: SchoolRegistration[];
  students: StudentEntry[];
  canManageUsers?: boolean;
  onShowToast: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<'users' | 'roles' | 'monitor'>(
    canManageUsers ? 'users' : 'monitor'
  );
  const [monitorView, setMonitorView] = useState<'schools' | 'participants' | 'field' | 'certificates'>('schools');

  const [roles, setRoles] = useState<StaffRoleRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffAccessRecord[]>([]);
  const [schoolAtt, setSchoolAtt] = useState<SchoolAttendanceRecord[]>([]);
  const [partAtt, setPartAtt] = useState<ParticipantAttendanceRecord[]>([]);
  const [fieldEntries, setFieldEntries] = useState<FieldEntryRecord[]>([]);
  const [certStatuses, setCertStatuses] = useState<CertificateStatusRecord[]>([]);
  const [syncingRoster, setSyncingRoster] = useState(false);

  const [roleForm, setRoleForm] = useState<{
    name: string;
    description: string;
    permissions: StaffPermissions;
  }>({
    name: '',
    description: '',
    permissions: {
      schoolAttendance: false,
      participantAttendance: false,
      teacherAttendance: false,
      fieldDataEntry: false,
      certificateWriting: true,
    },
  });

  const [staffForm, setStaffForm] = useState<{
    email: string;
    userId: string;
    fullName: string;
    roleId: string;
    assignedDesk: string;
    permissions: StaffPermissions;
  }>({
    email: '',
    userId: '',
    fullName: '',
    roleId: '',
    assignedDesk: '',
    permissions: {
      schoolAttendance: false,
      participantAttendance: false,
      teacherAttendance: false,
      fieldDataEntry: false,
      certificateWriting: false,
    },
  });

  useEffect(() => {
    if (!canManageUsers && (subTab === 'users' || subTab === 'roles')) {
      setSubTab('monitor');
    }
  }, [canManageUsers, subTab]);

  useEffect(() => {
    const unsubs = [
      onSnapshot(
        collection(db, 'schoolAttendance'),
        (snap) => setSchoolAtt(snap.docs.map((d) => d.data() as SchoolAttendanceRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'schoolAttendance')
      ),
      onSnapshot(
        collection(db, 'participantAttendance'),
        (snap) => setPartAtt(snap.docs.map((d) => d.data() as ParticipantAttendanceRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'participantAttendance')
      ),
      onSnapshot(
        collection(db, 'fieldEntries'),
        (snap) => setFieldEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FieldEntryRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'fieldEntries')
      ),
      onSnapshot(
        collection(db, 'certificateStatus'),
        (snap) => setCertStatuses(snap.docs.map((d) => d.data() as CertificateStatusRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'certificateStatus')
      ),
    ];

    if (canManageUsers) {
      unsubs.push(
        onSnapshot(
          collection(db, 'staffRoles'),
          (snap) => setRoles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffRoleRecord, 'id'>) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffRoles')
        ),
        onSnapshot(
          collection(db, 'staffAccess'),
          (snap) => setStaffUsers(snap.docs.map((d) => d.data() as StaffAccessRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffAccess')
        )
      );
    } else {
      setRoles([]);
      setStaffUsers([]);
    }

    return () => unsubs.forEach((u) => u());
  }, [canManageUsers]);

  const handleSyncFieldRoster = async () => {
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
      onShowToast(`Synced ${registrations.length} submissions to the Sports Day Field Roster.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'fieldRoster');
    } finally {
      setSyncingRoster(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;
    if (roleForm.name.trim().length < 2) return;
    const id = sanitizeDocId(`role_${roleForm.name.toLowerCase().replace(/\s+/g, '_')}_${Date.now().toString().slice(-4)}`);
    try {
      await setDoc(doc(db, 'staffRoles', id), {
        name: roleForm.name.trim().slice(0, 80),
        description: roleForm.description.trim().slice(0, 260),
        permissions: {
          schoolAttendance: Boolean(roleForm.permissions.schoolAttendance),
          participantAttendance: Boolean(roleForm.permissions.participantAttendance),
          teacherAttendance: Boolean(roleForm.permissions.teacherAttendance),
          fieldDataEntry: Boolean(roleForm.permissions.fieldDataEntry),
          certificateWriting: Boolean(roleForm.permissions.certificateWriting),
        },
        updatedAt: serverTimestamp(),
      });
      setRoleForm({
        name: '',
        description: '',
        permissions: {
          schoolAttendance: false,
          participantAttendance: false,
          teacherAttendance: false,
          fieldDataEntry: false,
          certificateWriting: true,
        },
      });
      onShowToast('Custom staff role created.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffRoles/${id}`);
    }
  };

  const handleSaveStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;
    const emailLower = staffForm.email.trim().toLowerCase();
    if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(emailLower)) {
      onShowToast('Enter a valid Google Email for the staff officer.');
      return;
    }
    if (staffForm.fullName.trim().length < 2) return;
    const selectedRole = roles.find((r) => r.id === staffForm.roleId);
    const uidTag = sanitizeDocId(staffForm.userId.trim().toLowerCase() || emailLower.split('@')[0] || 'staff');
    const isCertOnly =
      Boolean(staffForm.permissions.certificateWriting) &&
      !staffForm.permissions.schoolAttendance &&
      !staffForm.permissions.participantAttendance &&
      !staffForm.permissions.teacherAttendance &&
      !staffForm.permissions.fieldDataEntry;

    try {
      await setDoc(doc(db, 'staffAccess', emailLower), {
        email: emailLower,
        userId: uidTag.slice(0, 60),
        fullName: staffForm.fullName.trim().slice(0, 120),
        roleId: selectedRole?.id || (isCertOnly ? 'certificate_desk' : 'custom'),
        roleName: selectedRole?.name || (isCertOnly ? 'Certificate Writing Desk' : 'Ground Officer'),
        assignedDesk: staffForm.assignedDesk.trim().slice(0, 120) || (isCertOnly ? 'Certificate Writing Desk' : ''),
        active: true,
        permissions: {
          schoolAttendance: Boolean(staffForm.permissions.schoolAttendance),
          participantAttendance: Boolean(staffForm.permissions.participantAttendance),
          teacherAttendance: Boolean(staffForm.permissions.teacherAttendance),
          fieldDataEntry: Boolean(staffForm.permissions.fieldDataEntry),
          certificateWriting: Boolean(staffForm.permissions.certificateWriting),
        },
        updatedAt: serverTimestamp(),
      });
      setStaffForm({
        email: '',
        userId: '',
        fullName: '',
        roleId: '',
        assignedDesk: '',
        permissions: {
          schoolAttendance: false,
          participantAttendance: false,
          teacherAttendance: false,
          fieldDataEntry: false,
          certificateWriting: false,
        },
      });
      onShowToast(`Granted desk access to ${emailLower}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staffAccess/${emailLower}`);
    }
  };

  const applyQuickCertificateDeskPreset = () => {
    setStaffForm((f) => ({
      ...f,
      roleId: '',
      assignedDesk: f.assignedDesk || 'Certificate Writing Desk',
      permissions: {
        schoolAttendance: false,
        participantAttendance: false,
        teacherAttendance: false,
        fieldDataEntry: false,
        certificateWriting: true,
      },
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface border border-line rounded-lg">
          {canManageUsers && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('users')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  subTab === 'users' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Staff &amp; Certificate Desk ({staffUsers.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('roles')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  subTab === 'roles' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Custom Roles ({roles.length})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSubTab('monitor')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'monitor' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Live Monitor ({schoolAtt.length + partAtt.length + fieldEntries.length + certStatuses.filter((c) => c.written).length})
          </button>
        </div>

        <button
          type="button"
          disabled={syncingRoster}
          onClick={() => void handleSyncFieldRoster()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`size-3.5 ${syncingRoster ? 'animate-spin' : ''}`} />
          {syncingRoster ? 'Syncing Roster...' : 'Sync Field Roster'}
        </button>
      </div>

      {/* Sub-tab 1: Staff Users */}
      {canManageUsers && subTab === 'users' && (
        <div className="space-y-6">
          <form onSubmit={(e) => void handleSaveStaffUser(e)} className="bg-white border border-line rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-lg text-ochre-deep">
                  Assign Ground Staff / Certificate Writing Desk Officer
                </h3>
                <p className="text-xs text-ink-muted">
                  Officers sign in via <strong>Ground Staff Desk</strong> using their authorised Google Email. Certificate Writing Desk staff can <strong>only mark certificates as written</strong> after Admin declares results.
                </p>
              </div>
              <button
                type="button"
                onClick={applyQuickCertificateDeskPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-saffron-soft border border-saffron/40 text-xs font-bold text-ochre-deep hover:bg-ochre-light cursor-pointer"
              >
                <Award className="size-3.5 text-saffron" />
                Quick Select: Certificate Writing Desk Only
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="email"
                required
                placeholder="Staff Google Email *"
                value={staffForm.email}
                onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
              <input
                type="text"
                required
                placeholder="Staff Member Full Name *"
                value={staffForm.fullName}
                onChange={(e) => setStaffForm((f) => ({ ...f, fullName: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <select
                value={staffForm.roleId}
                onChange={(e) => {
                  const rid = e.target.value;
                  const found = roles.find((r) => r.id === rid);
                  setStaffForm((f) => ({
                    ...f,
                    roleId: rid,
                    permissions: found
                      ? {
                          schoolAttendance: Boolean(found.permissions.schoolAttendance),
                          participantAttendance: Boolean(found.permissions.participantAttendance),
                          teacherAttendance: Boolean(found.permissions.teacherAttendance),
                          fieldDataEntry: Boolean(found.permissions.fieldDataEntry),
                          certificateWriting: Boolean(found.permissions.certificateWriting),
                        }
                      : f.permissions,
                  }));
                }}
                className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="">Select Custom Role (optional)</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Assigned Ground / Desk (Optional)"
                value={staffForm.assignedDesk}
                onChange={(e) => setStaffForm((f) => ({ ...f, assignedDesk: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-ink">
              {PERMISSION_LABELS.map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(staffForm.permissions[key])}
                    onChange={(e) =>
                      setStaffForm((f) => ({
                        ...f,
                        permissions: { ...f.permissions, [key]: e.target.checked },
                      }))
                    }
                    className="accent-saffron"
                  />
                  {label}
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
            >
              <Plus className="size-3.5" />
              Grant Staff Access
            </button>
          </form>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                    <th className="py-3 px-4">Officer &amp; Email</th>
                    <th className="py-3 px-4">Role / Desk</th>
                    <th className="py-3 px-4">Granted Duties</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {staffUsers.map((st) => (
                    <tr key={st.email}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-ink">{st.fullName}</p>
                        <p className="font-mono text-xs text-ink-muted">{st.email}</p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-semibold text-ochre-deep">{st.roleName}</p>
                        <p className="text-ink-muted">{st.assignedDesk || 'General Ground'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        {[
                          st.permissions.schoolAttendance && 'Reporting Desk',
                          st.permissions.participantAttendance && 'Call Room',
                          st.permissions.fieldDataEntry && 'Field Entry',
                          st.permissions.certificateWriting && 'Certificate Writing Desk',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'None'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteDoc(doc(db, 'staffAccess', st.email));
                              onShowToast(`Revoked staff access for ${st.email}.`);
                            } catch (err) {
                              handleFirestoreError(err, OperationType.DELETE, `staffAccess/${st.email}`);
                            }
                          }}
                          className="p-1.5 text-red-700 hover:text-red-900 cursor-pointer"
                          aria-label={`Remove ${st.fullName}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Custom Roles */}
      {canManageUsers && subTab === 'roles' && (
        <div className="space-y-6">
          <form onSubmit={(e) => void handleCreateRole(e)} className="bg-white border border-line rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-lg text-ochre-deep">Create Custom Ground / Desk Role</h3>
              <div className="flex flex-wrap gap-1.5">
                {ROLE_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => setRoleForm({ name: preset.name, description: preset.description, permissions: { ...preset.permissions } })}
                    className="px-2.5 py-1 rounded border border-line bg-surface text-xs font-medium text-ochre-deep hover:bg-surface-strong cursor-pointer"
                  >
                    Preset: {preset.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Role Name *"
                value={roleForm.name}
                onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
              <input
                type="text"
                placeholder="Role Description"
                value={roleForm.description}
                onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-ink">
              {PERMISSION_LABELS.map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(roleForm.permissions[key])}
                    onChange={(e) =>
                      setRoleForm((f) => ({
                        ...f,
                        permissions: { ...f.permissions, [key]: e.target.checked },
                      }))
                    }
                    className="accent-saffron"
                  />
                  {label}
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
            >
              <Plus className="size-3.5" />
              Save Custom Role
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {roles.map((r) => (
              <div key={r.id} className="bg-white border border-line rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between">
                  <h4 className="font-display font-bold text-ochre-deep">{r.name}</h4>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteDoc(doc(db, 'staffRoles', r.id));
                        onShowToast('Deleted role.');
                      } catch (err) {
                        handleFirestoreError(err, OperationType.DELETE, `staffRoles/${r.id}`);
                      }
                    }}
                    className="text-red-700 hover:text-red-900 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <p className="text-xs text-ink-muted">{r.description || 'Custom ground duty role'}</p>
                <p className="text-[11px] font-semibold text-saffron">
                  {[
                    r.permissions.schoolAttendance && 'Reporting Desk',
                    r.permissions.participantAttendance && 'Call Room',
                    r.permissions.fieldDataEntry && 'Field Entry',
                    r.permissions.certificateWriting && 'Certificate Writing Desk',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No permissions selected'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Live Attendance, Field & Certificate Monitor */}
      {subTab === 'monitor' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setMonitorView('schools')}
              className={`p-4 rounded-xl border text-left cursor-pointer ${
                monitorView === 'schools' ? 'bg-saffron-soft border-saffron' : 'bg-white border-line'
              }`}
            >
              <p className="text-xs text-ink-muted">Schools Present</p>
              <p className="font-mono text-2xl font-bold text-ochre-deep tabular-nums">
                {schoolAtt.filter((s) => s.attendanceStatus === 'present').length} / {schoolAtt.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setMonitorView('participants')}
              className={`p-4 rounded-xl border text-left cursor-pointer ${
                monitorView === 'participants' ? 'bg-saffron-soft border-saffron' : 'bg-white border-line'
              }`}
            >
              <p className="text-xs text-ink-muted">Participants Present</p>
              <p className="font-mono text-2xl font-bold text-ochre-deep tabular-nums">
                {partAtt.filter((p) => p.status === 'present' || p.status === 'call_room').length} / {partAtt.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setMonitorView('field')}
              className={`p-4 rounded-xl border text-left cursor-pointer ${
                monitorView === 'field' ? 'bg-saffron-soft border-saffron' : 'bg-white border-line'
              }`}
            >
              <p className="text-xs text-ink-muted">Field Entries</p>
              <p className="font-mono text-2xl font-bold text-ochre-deep tabular-nums">{fieldEntries.length}</p>
            </button>
            <button
              type="button"
              onClick={() => setMonitorView('certificates')}
              className={`p-4 rounded-xl border text-left cursor-pointer ${
                monitorView === 'certificates' ? 'bg-saffron-soft border-saffron' : 'bg-white border-line'
              }`}
            >
              <p className="text-xs text-ink-muted">Certificates Written</p>
              <p className="font-mono text-2xl font-bold text-saffron tabular-nums">
                {certStatuses.filter((c) => c.written).length}
              </p>
            </button>
          </div>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="p-4 border-b border-line flex items-center justify-between">
              <h4 className="font-display font-bold text-sm text-ochre-deep capitalize">
                Live {monitorView === 'certificates' ? 'Certificate Writing Desk' : monitorView} Logs
              </h4>
              <button
                type="button"
                onClick={() => {
                  if (monitorView === 'schools') {
                    downloadCsv(
                      'School-Attendance-Live.csv',
                      ['Ref', 'Sub-Division', 'School', 'Status', 'Docs', 'Bibs', 'Recorded By'],
                      schoolAtt.map((s) => [s.refCode, s.panchayatName, s.schoolName, s.attendanceStatus, s.documentsVerified, s.chestCollected, s.recordedBy])
                    );
                  } else if (monitorView === 'participants') {
                    downloadCsv(
                      'Participant-Attendance-Live.csv',
                      ['Chest', 'Name', 'School', 'Sub-Division', 'Group', 'Gender', 'Status', 'Recorded By'],
                      partAtt.map((p) => [p.chestNumber, p.fullName, p.schoolName, p.panchayatName, p.groupCode, p.gender, p.status, p.recordedBy])
                    );
                  } else if (monitorView === 'field') {
                    downloadCsv(
                      'Field-Entries-Live.csv',
                      ['Event', 'Group', 'Gender', 'Round', 'Chest', 'Student', 'School', 'Jump 1 / Asan Grp-1', 'Jump 2 / Asan Grp-2', 'Jump 3 / Asan Grp-3', 'Jump 4 / Asan-4 (Choice)', 'Jump 5', 'Jump 6', 'Jump 7', 'Jump 8', 'Best / Total Marks', 'Outcome', 'Recorded By'],
                      fieldEntries.map((f) => [
                        f.eventName,
                        f.groupCode,
                        f.gender,
                        f.round,
                        f.chestNumber,
                        f.studentName,
                        f.schoolName,
                        f.attempts?.[0] || '',
                        f.attempts?.[1] || '',
                        f.attempts?.[2] || '',
                        f.attempts?.[3] || '',
                        f.attempts?.[4] || '',
                        f.attempts?.[5] || '',
                        f.attempts?.[6] || '',
                        f.attempts?.[7] || '',
                        f.performance,
                        f.outcome,
                        f.recordedBy,
                      ])
                    );
                  } else {
                    downloadCsv(
                      'Certificate-Writing-Status.csv',
                      ['Event', 'Group', 'Gender', 'Place', 'Written', 'Written By', 'Remarks'],
                      certStatuses.map((c) => [c.eventName, `Group ${c.groupCode}`, c.gender, c.place, c.written ? 'Written' : 'Pending', c.writtenBy, c.remarks || ''])
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep cursor-pointer"
              >
                <Download className="size-3.5" />
                Export CSV
              </button>
            </div>

            <div className="overflow-x-auto">
              {monitorView === 'schools' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface border-b border-line text-ochre-deep">
                      <th className="py-2.5 px-4">School &amp; Ref</th>
                      <th className="py-2.5 px-4">Sub-Division</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Checklist</th>
                      <th className="py-2.5 px-4">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {schoolAtt.map((s) => (
                      <tr key={s.refCode}>
                        <td className="py-2.5 px-4 font-semibold">{s.schoolName} ({s.refCode})</td>
                        <td className="py-2.5 px-4">{s.panchayatName}</td>
                        <td className="py-2.5 px-4 capitalize font-semibold text-saffron">{s.attendanceStatus}</td>
                        <td className="py-2.5 px-4">
                          Docs: {s.documentsVerified ? 'Yes' : 'No'} · Bibs: {s.chestCollected ? 'Yes' : 'No'}
                        </td>
                        <td className="py-2.5 px-4 text-ink-muted">{s.recordedBy} · {formatTimestamp(s.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {monitorView === 'participants' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface border-b border-line text-ochre-deep">
                      <th className="py-2.5 px-4">Chest / Participant</th>
                      <th className="py-2.5 px-4">School &amp; Sub-Division</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {partAtt.map((p) => (
                      <tr key={p.studentId}>
                        <td className="py-2.5 px-4 font-semibold">{p.chestNumber || '—'} · {p.fullName}</td>
                        <td className="py-2.5 px-4">{p.schoolName} ({p.panchayatName})</td>
                        <td className="py-2.5 px-4">Group {p.groupCode} · {p.gender}</td>
                        <td className="py-2.5 px-4 capitalize font-semibold text-saffron">{p.status.replace('_', ' ')}</td>
                        <td className="py-2.5 px-4 text-ink-muted">{p.recordedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {monitorView === 'field' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface border-b border-line text-ochre-deep">
                      <th className="py-2.5 px-4">Event</th>
                      <th className="py-2.5 px-4">Chest / Athlete</th>
                      <th className="py-2.5 px-4">School &amp; Sub-Division</th>
                      <th className="py-2.5 px-4">Marks / Attempts &amp; Best/Total</th>
                      <th className="py-2.5 px-4">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {fieldEntries.map((f) => {
                      const isYoga = `${f.eventName} ${f.eventId}`.toLowerCase().includes('yoga');
                      const yogaLabels = ['Asan Grp-1', 'Asan Grp-2', 'Asan Grp-3', 'Asan-4 (Choice)'];
                      return (
                        <tr key={f.id}>
                          <td className="py-2.5 px-4 font-semibold">{f.eventName} (Grp {f.groupCode} {f.gender})</td>
                          <td className="py-2.5 px-4">{f.chestNumber || '—'} · {f.studentName}</td>
                          <td className="py-2.5 px-4">{f.schoolName}</td>
                          <td className="py-2.5 px-4 font-mono">
                            <span className="font-bold text-ochre-deep">{f.performance || '—'}</span>
                            {f.attempts && f.attempts.some((a) => a.trim()) && (
                              <span className="block text-[11px] text-ink-muted mt-0.5">
                                {f.attempts
                                  .map((a, idx) =>
                                    a.trim()
                                      ? isYoga
                                        ? `${yogaLabels[idx] || `Asan ${idx + 1}`}: ${a.trim()}/5`
                                        : `J${idx + 1}: ${a.trim()}`
                                      : null
                                  )
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 uppercase font-bold text-saffron">{f.outcome}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {monitorView === 'certificates' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface border-b border-line text-ochre-deep">
                      <th className="py-2.5 px-4">Event &amp; Category</th>
                      <th className="py-2.5 px-4">Position</th>
                      <th className="py-2.5 px-4">Certificate Status</th>
                      <th className="py-2.5 px-4">Marked By</th>
                      <th className="py-2.5 px-4">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {certStatuses.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 px-4 text-center text-ink-muted">
                          No certificates marked yet by the Certificate Writing Desk.
                        </td>
                      </tr>
                    ) : (
                      certStatuses.map((c) => (
                        <tr key={c.certKey}>
                          <td className="py-2.5 px-4 font-semibold">
                            {c.eventName} (Group {c.groupCode} · {c.gender})
                          </td>
                          <td className="py-2.5 px-4 font-bold text-ochre-deep">{c.place} Place</td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`font-bold ${
                                c.written ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {c.written ? 'Written ✓' : 'Pending'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-ink-muted">
                            {c.writtenBy} · {formatTimestamp(c.updatedAt)}
                          </td>
                          <td className="py-2.5 px-4 text-ink-muted">{c.remarks || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
