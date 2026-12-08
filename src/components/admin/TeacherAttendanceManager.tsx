import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Plus,
  Search,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  CIRCLE_TEACHER_DIRECTORY,
  CIRCLE_TEACHER_SCHOOLS,
  type CircleTeacherRecord,
} from '../../data/teacherDirectory';
import { formatTimestamp, sanitizeDocId } from '../../data/defaults';
import { db, handleFirestoreError } from '../../lib/firebase';
import { downloadCsv } from '../../lib/emailHelper';
import { OperationType, type TeacherAttendanceRecord } from '../../types/sports';

type AttendanceStatus = 'present' | 'on_duty' | 'absent';
type StatusFilter = 'ALL' | 'unmarked' | AttendanceStatus;
type DesignationFilter = 'ALL' | 'HT' | 'AT';

interface MergedTeacherRow {
  key: string;
  sl: number | null;
  docId: string;
  schoolName: string;
  teacherName: string;
  designation: string;
  isDirectory: boolean;
  record?: TeacherAttendanceRecord;
}

const PAGE_SIZE = 50;

function normalizeKey(name: string, school: string): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, ' ')}__${school.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function TeacherAttendanceManager({
  teacherAtt,
  recordedByLabel,
  isAdmin,
  onShowToast,
}: {
  teacherAtt: TeacherAttendanceRecord[];
  recordedByLabel: string;
  isAdmin: boolean;
  onShowToast: (msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL');
  const [designationFilter, setDesignationFilter] = useState<DesignationFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [showAllRows, setShowAllRows] = useState(false);

  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [customForm, setCustomForm] = useState({
    teacherName: '',
    designation: 'AT',
    schoolOrUnit: '',
    status: 'present' as AttendanceStatus,
    remarks: '',
  });

  // Index live Firestore teacherAttendance docs by docId and by normalized (name + school)
  const { mergedRows, syncedDirectoryCount, extraCount, counts } = useMemo(() => {
    const byId = new Map<string, TeacherAttendanceRecord>();
    const byNameSchool = new Map<string, TeacherAttendanceRecord>();

    teacherAtt.forEach((rec) => {
      byId.set(rec.id, rec);
      byNameSchool.set(normalizeKey(rec.teacherName, rec.schoolOrUnit), rec);
    });

    const matchedRecordIds = new Set<string>();
    let syncedCount = 0;

    const directoryRows: MergedTeacherRow[] = CIRCLE_TEACHER_DIRECTORY.map((entry: CircleTeacherRecord) => {
      const rec =
        byId.get(entry.docId) || byNameSchool.get(normalizeKey(entry.teacherName, entry.schoolName));
      if (rec) {
        matchedRecordIds.add(rec.id);
        syncedCount += 1;
      }
      return {
        key: entry.docId,
        sl: entry.sl,
        docId: rec?.id || entry.docId,
        schoolName: entry.schoolName,
        teacherName: entry.teacherName,
        designation: entry.designation,
        isDirectory: true,
        record: rec,
      };
    });

    const extraRows: MergedTeacherRow[] = teacherAtt
      .filter((rec) => !matchedRecordIds.has(rec.id))
      .sort((a, b) => a.schoolOrUnit.localeCompare(b.schoolOrUnit) || a.teacherName.localeCompare(b.teacherName))
      .map((rec) => ({
        key: rec.id,
        sl: null,
        docId: rec.id,
        schoolName: rec.schoolOrUnit,
        teacherName: rec.teacherName,
        designation: rec.designation,
        isDirectory: false,
        record: rec,
      }));

    const all = [...directoryRows, ...extraRows];

    let present = 0;
    let onDuty = 0;
    let absent = 0;
    let unmarked = 0;
    all.forEach((row) => {
      if (!row.record) {
        unmarked += 1;
      } else if (row.record.status === 'present') {
        present += 1;
      } else if (row.record.status === 'on_duty') {
        onDuty += 1;
      } else {
        absent += 1;
      }
    });

    return {
      mergedRows: all,
      syncedDirectoryCount: syncedCount,
      extraCount: extraRows.length,
      counts: {
        total: all.length,
        directoryTotal: CIRCLE_TEACHER_DIRECTORY.length,
        present,
        onDuty,
        absent,
        unmarked,
      },
    };
  }, [teacherAtt]);

  const allSchoolOptions = useMemo(() => {
    const set = new Set<string>(CIRCLE_TEACHER_SCHOOLS);
    mergedRows.forEach((r) => {
      if (r.schoolName) set.add(r.schoolName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mergedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedRows.filter((row) => {
      if (schoolFilter !== 'ALL' && row.schoolName !== schoolFilter) return false;
      if (designationFilter !== 'ALL') {
        const desigUpper = row.designation.trim().toUpperCase();
        if (designationFilter === 'HT' && !(desigUpper === 'HT' || desigUpper.includes('HEAD'))) return false;
        if (designationFilter === 'AT' && !(desigUpper === 'AT' || desigUpper.includes('ASSISTANT'))) return false;
      }
      if (statusFilter !== 'ALL') {
        const st = row.record?.status ?? 'unmarked';
        if (st !== statusFilter) return false;
      }
      if (q) {
        const hay = `${row.sl ?? ''} ${row.teacherName} ${row.schoolName} ${row.designation} ${row.record?.recordedBy ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedRows, search, schoolFilter, designationFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = useMemo(() => {
    if (showAllRows) return filteredRows;
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage, showAllRows]);

  const markSingleTeacher = async (row: MergedTeacherRow, nextStatus: AttendanceStatus) => {
    setBusyDocId(row.docId);
    try {
      const ref = doc(db, 'teacherAttendance', row.docId);
      const baseFields = {
        teacherName: row.teacherName.trim().slice(0, 120),
        designation: row.designation.trim().slice(0, 80) || 'AT',
        schoolOrUnit: row.schoolName.trim().slice(0, 160),
        panchayatName: (row.record?.panchayatName || 'DPSC, North 24 Parganas').slice(0, 100),
        status: nextStatus,
        remarks: (row.record?.remarks || '').slice(0, 300),
        recordedBy: recordedByLabel.slice(0, 120),
        updatedAt: serverTimestamp(),
      };

      if (row.record) {
        await updateDoc(ref, baseFields);
      } else {
        await setDoc(ref, {
          ...baseFields,
          createdAt: serverTimestamp(),
        });
      }

      const label = nextStatus === 'on_duty' ? 'On Duty' : nextStatus === 'present' ? 'Present' : 'Absent';
      onShowToast(`${row.teacherName} (${row.designation}, ${row.schoolName}) marked ${label}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `teacherAttendance/${row.docId}`);
    } finally {
      setBusyDocId(null);
    }
  };

  const handleSyncAllDirectoryToDb = async () => {
    if (!isAdmin) return;
    const unsynced = mergedRows.filter((r) => r.isDirectory && !r.record);
    if (unsynced.length === 0) {
      onShowToast(`All ${CIRCLE_TEACHER_DIRECTORY.length} teachers are already synced in the Admin Database.`);
      return;
    }

    setBulkBusy(true);
    try {
      const CHUNK_SIZE = 250;
      let committed = 0;
      for (let i = 0; i < unsynced.length; i += CHUNK_SIZE) {
        const chunk = unsynced.slice(i, i + CHUNK_SIZE);
        setSyncProgress(`Syncing ${Math.min(i + chunk.length, unsynced.length)} / ${unsynced.length} teachers...`);
        const batch = writeBatch(db);
        chunk.forEach((row) => {
          const ref = doc(db, 'teacherAttendance', row.docId);
          batch.set(ref, {
            teacherName: row.teacherName.trim().slice(0, 120),
            designation: row.designation.trim().slice(0, 80) || 'AT',
            schoolOrUnit: row.schoolName.trim().slice(0, 160),
            panchayatName: 'DPSC, North 24 Parganas',
            status: 'absent',
            remarks: 'Synced from Circle Teacher Directory',
            recordedBy: recordedByLabel.slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
        committed += chunk.length;
      }
      onShowToast(
        `Synced ${committed} teachers into the Admin Database (${CIRCLE_TEACHER_DIRECTORY.length} total in Firestore). Already marked records were preserved.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'teacherAttendance');
    } finally {
      setBulkBusy(false);
      setSyncProgress(null);
    }
  };

  const handleBulkMarkFiltered = async (targetStatus: AttendanceStatus) => {
    if (filteredRows.length === 0) return;
    setBulkBusy(true);
    try {
      const CHUNK_SIZE = 250;
      for (let i = 0; i < filteredRows.length; i += CHUNK_SIZE) {
        const chunk = filteredRows.slice(i, i + CHUNK_SIZE);
        setSyncProgress(
          `Updating ${Math.min(i + chunk.length, filteredRows.length)} / ${filteredRows.length} teachers...`
        );
        const batch = writeBatch(db);
        chunk.forEach((row) => {
          const ref = doc(db, 'teacherAttendance', row.docId);
          const baseFields = {
            teacherName: row.teacherName.trim().slice(0, 120),
            designation: row.designation.trim().slice(0, 80) || 'AT',
            schoolOrUnit: row.schoolName.trim().slice(0, 160),
            panchayatName: (row.record?.panchayatName || 'DPSC, North 24 Parganas').slice(0, 100),
            status: targetStatus,
            remarks: (row.record?.remarks || '').slice(0, 300),
            recordedBy: recordedByLabel.slice(0, 120),
            updatedAt: serverTimestamp(),
          };
          if (row.record) {
            batch.update(ref, baseFields);
          } else {
            batch.set(ref, {
              ...baseFields,
              createdAt: serverTimestamp(),
            });
          }
        });
        await batch.commit();
      }
      const label = targetStatus === 'on_duty' ? 'On Duty' : targetStatus === 'present' ? 'Present' : 'Absent';
      onShowToast(`Marked ${filteredRows.length} filtered teachers as ${label}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'teacherAttendance');
    } finally {
      setBulkBusy(false);
      setSyncProgress(null);
    }
  };

  const handleAddCustomTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customForm.teacherName.trim().length < 2 || customForm.schoolOrUnit.trim().length < 2) return;
    const id = sanitizeDocId(`tch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    setBulkBusy(true);
    try {
      await setDoc(doc(db, 'teacherAttendance', id), {
        teacherName: customForm.teacherName.trim().toUpperCase().slice(0, 120),
        designation: customForm.designation.trim().slice(0, 80) || 'AT',
        schoolOrUnit: customForm.schoolOrUnit.trim().toUpperCase().slice(0, 160),
        panchayatName: 'DPSC, North 24 Parganas',
        status: customForm.status,
        remarks: customForm.remarks.trim().slice(0, 300),
        recordedBy: recordedByLabel.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCustomForm({ teacherName: '', designation: 'AT', schoolOrUnit: '', status: 'present', remarks: '' });
      setShowAddForm(false);
      onShowToast('Additional teacher added to the attendance database.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `teacherAttendance/${id}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'DPSC-North-24-Parganas-Teacher-Attendance-2026.csv',
      ['SL', 'School Name', 'Teacher Name', 'Designation', 'Attendance Status', 'Marked By', 'Remarks'],
      filteredRows.map((r, idx) => [
        r.sl ?? `EXT-${idx + 1}`,
        r.schoolName,
        r.teacherName,
        r.designation,
        r.record ? r.record.status.replace('_', ' ').toUpperCase() : 'NOT MARKED',
        r.record?.recordedBy || '',
        r.record?.remarks || '',
      ])
    );
  };

  const unsyncedCount = counts.directoryTotal - syncedDirectoryCount;
  const hasActiveFilter =
    schoolFilter !== 'ALL' || designationFilter !== 'ALL' || statusFilter !== 'ALL' || search.trim().length > 0;

  return (
    <div className="space-y-5">
      {/* Header & Admin DB Sync Controls */}
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
            <Users className="size-4" />
            DPSC, North 24 Parganas Primary Teacher Database ({counts.directoryTotal} Official Teachers · {CIRCLE_TEACHER_SCHOOLS.length} Schools)
          </div>
          <h2 className="font-display text-xl font-extrabold text-ochre-deep">
            Teacher Attendance Register &amp; Master Database
          </h2>
          <p className="text-xs text-ink-muted">
            Click <strong>Present</strong>, <strong>On Duty</strong>, or <strong>Absent</strong> on any teacher row to save attendance instantly to Firestore.{' '}
            <span className="font-mono font-semibold text-ochre-deep">
              Saved in DB: {syncedDirectoryCount}/{counts.directoryTotal}
              {extraCount > 0 ? ` (+${extraCount} extra)` : ''}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              disabled={bulkBusy || unsyncedCount === 0}
              onClick={() => void handleSyncAllDirectoryToDb()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
              title="Writes all remaining directory teachers into Firestore teacherAttendance without overwriting marked rows"
            >
              <Database className="size-3.5" />
              {bulkBusy && syncProgress
                ? syncProgress
                : unsyncedCount === 0
                  ? `All ${counts.directoryTotal} Synced in DB`
                  : `Sync All ${unsyncedCount} Remaining to DB`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-xs font-semibold hover:bg-surface-strong cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add Extra Teacher
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
          >
            <Download className="size-3.5" />
            Export CSV ({filteredRows.length})
          </button>
        </div>
      </div>

      {/* Collapsible Add Extra Teacher Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddCustomTeacher(e)}
          className="bg-saffron-soft border border-saffron/40 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-ochre-deep">
              Add Additional Teacher / Official (Not in 507 Directory)
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              required
              placeholder="Teacher Full Name *"
              value={customForm.teacherName}
              onChange={(e) => setCustomForm((f) => ({ ...f, teacherName: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            />
            <input
              type="text"
              required
              list="circle-teacher-schools-datalist"
              placeholder="School Name *"
              value={customForm.schoolOrUnit}
              onChange={(e) => setCustomForm((f) => ({ ...f, schoolOrUnit: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            />
            <datalist id="circle-teacher-schools-datalist">
              {allSchoolOptions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <select
              value={customForm.designation}
              onChange={(e) => setCustomForm((f) => ({ ...f, designation: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="AT">AT (Assistant Teacher)</option>
              <option value="HT">HT (Head Teacher)</option>
              <option value="TIC">TIC (Teacher-in-Charge)</option>
              <option value="Para Teacher">Para Teacher</option>
              <option value="Sports Official">Sports Official</option>
            </select>
            <select
              value={customForm.status}
              onChange={(e) => setCustomForm((f) => ({ ...f, status: e.target.value as AttendanceStatus }))}
              className="px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="present">Present</option>
              <option value="on_duty">On Duty</option>
              <option value="absent">Absent</option>
            </select>
            <button
              type="submit"
              disabled={bulkBusy}
              className="px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
            >
              Save Teacher
            </button>
          </div>
        </form>
      )}

      {/* Interactive Summary Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {(
          [
            {
              key: 'ALL' as StatusFilter,
              label: 'Total Teachers',
              value: counts.total,
              accent: 'text-ochre-deep',
            },
            {
              key: 'present' as StatusFilter,
              label: 'Present',
              value: counts.present,
              accent: 'text-emerald-700',
            },
            {
              key: 'on_duty' as StatusFilter,
              label: 'On Duty',
              value: counts.onDuty,
              accent: 'text-saffron',
            },
            {
              key: 'absent' as StatusFilter,
              label: 'Absent',
              value: counts.absent,
              accent: 'text-red-700',
            },
            {
              key: 'unmarked' as StatusFilter,
              label: 'Not Marked',
              value: counts.unmarked,
              accent: 'text-ink-muted',
            },
          ] as const
        ).map((stat) => {
          const active = statusFilter === stat.key;
          return (
            <button
              key={stat.key}
              type="button"
              onClick={() => {
                setStatusFilter(stat.key);
                setPage(1);
              }}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                active ? 'bg-saffron-soft border-saffron' : 'bg-white border-line hover:bg-surface'
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{stat.label}</p>
              <p className={`font-mono text-2xl font-extrabold tabular-nums mt-0.5 ${stat.accent}`}>
                {stat.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter & Quick School Bulk Marking Bar */}
      <div className="bg-white border border-line rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="relative lg:col-span-4">
            <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search teacher name, school, or SL..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
            />
          </div>

          <div className="lg:col-span-4">
            <select
              value={schoolFilter}
              onChange={(e) => {
                setSchoolFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">All Schools ({allSchoolOptions.length} Schools)</option>
              {allSchoolOptions.map((sch) => (
                <option key={sch} value={sch}>
                  {sch}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={designationFilter}
              onChange={(e) => {
                setDesignationFilter(e.target.value as DesignationFilter);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">All Designations</option>
              <option value="HT">HT (Head Teacher)</option>
              <option value="AT">AT (Assistant Teacher)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="unmarked">Not Marked</option>
              <option value="present">Present</option>
              <option value="on_duty">On Duty</option>
              <option value="absent">Absent</option>
            </select>
          </div>
        </div>

        {/* School / Filtered Bulk Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs">
          <div className="flex flex-wrap items-center gap-2 text-ink-muted">
            <span className="font-semibold text-ochre-deep">
              Showing {visibleRows.length} of {filteredRows.length} matching teachers
            </span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSchoolFilter('ALL');
                  setDesignationFilter('ALL');
                  setStatusFilter('ALL');
                  setPage(1);
                }}
                className="text-saffron font-semibold underline cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>

          {filteredRows.length > 0 && (schoolFilter !== 'ALL' || search.trim().length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-ink-muted font-medium">
                Bulk Mark ({filteredRows.length}):
              </span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkMarkFiltered('present')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" />
                Mark All Present
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkMarkFiltered('on_duty')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-saffron text-white font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
              >
                <ClipboardCheck className="size-3.5" />
                Mark All On Duty
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkMarkFiltered('absent')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 bg-red-50 text-red-800 font-semibold hover:bg-red-100 disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="size-3.5" />
                Mark All Absent
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Teacher Attendance Table */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                <th className="py-3 px-3 w-14">SL</th>
                <th className="py-3 px-4">Teacher Name</th>
                <th className="py-3 px-3 w-24">Desig.</th>
                <th className="py-3 px-4">School Name</th>
                <th className="py-3 px-4">Attendance Status</th>
                <th className="py-3 px-4 text-right">Mark Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-ink-muted">
                    No teachers match the selected filters.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const status = row.record?.status ?? 'unmarked';
                  const isRowBusy = busyDocId === row.docId;
                  const isHT = row.designation.trim().toUpperCase() === 'HT';
                  return (
                    <tr
                      key={row.key}
                      className={
                        status === 'present'
                          ? 'bg-emerald-50/40'
                          : status === 'on_duty'
                            ? 'bg-saffron-soft/40'
                            : status === 'absent'
                              ? 'bg-red-50/30'
                              : ''
                      }
                    >
                      <td className="py-2.5 px-3 font-mono text-xs text-ink-muted tabular-nums">
                        {row.sl ?? 'EXT'}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-ink">{row.teacherName}</p>
                        {row.record?.recordedBy && (
                          <p className="text-[11px] text-ink-muted">
                            By {row.record.recordedBy}
                            {row.record.updatedAt ? ` · ${formatTimestamp(row.record.updatedAt)}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-mono font-bold ${
                            isHT
                              ? 'bg-ochre-deep text-white'
                              : 'bg-surface border border-line text-ochre-deep'
                          }`}
                        >
                          {row.designation}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink">
                        <button
                          type="button"
                          onClick={() => {
                            setSchoolFilter(row.schoolName);
                            setPage(1);
                          }}
                          className="inline-flex items-center gap-1.5 text-left hover:text-saffron hover:underline cursor-pointer"
                          title="Filter by this school"
                        >
                          <Building2 className="size-3.5 text-ink-muted shrink-0" />
                          <span>{row.schoolName}</span>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        {status === 'present' && (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                            <UserCheck className="size-3.5" />
                            Present
                          </span>
                        )}
                        {status === 'on_duty' && (
                          <span className="inline-flex items-center gap-1 font-bold text-saffron">
                            <ClipboardCheck className="size-3.5" />
                            On Duty
                          </span>
                        )}
                        {status === 'absent' && (
                          <span className="inline-flex items-center gap-1 font-bold text-red-700">
                            <XCircle className="size-3.5" />
                            Absent
                          </span>
                        )}
                        {status === 'unmarked' && (
                          <span className="font-medium text-ink-muted">Not Marked</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isRowBusy || bulkBusy}
                            onClick={() => void markSingleTeacher(row, 'present')}
                            className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              status === 'present'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                            }`}
                          >
                            Present
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy || bulkBusy}
                            onClick={() => void markSingleTeacher(row, 'on_duty')}
                            className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              status === 'on_duty'
                                ? 'bg-saffron text-white border-saffron'
                                : 'bg-white text-ochre-deep border-saffron/40 hover:bg-saffron-soft'
                            }`}
                          >
                            On Duty
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy || bulkBusy}
                            onClick={() => void markSingleTeacher(row, 'absent')}
                            className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              status === 'absent'
                                ? 'bg-red-700 text-white border-red-700'
                                : 'bg-white text-red-800 border-red-200 hover:bg-red-50'
                            }`}
                          >
                            Absent
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {filteredRows.length > PAGE_SIZE && (
          <div className="px-4 py-3 bg-surface border-t border-line flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-ink-muted">
              {showAllRows ? (
                <span>Showing all {filteredRows.length} rows</span>
              ) : (
                <span>
                  Page <strong className="text-ink">{safePage}</strong> of{' '}
                  <strong className="text-ink">{totalPages}</strong> ({filteredRows.length} teachers)
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowAllRows((v) => !v)}
                className="text-saffron font-semibold underline cursor-pointer ml-2"
              >
                {showAllRows ? `Paginate (${PAGE_SIZE}/page)` : `Show All ${filteredRows.length}`}
              </button>
            </div>
            {!showAllRows && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border border-line bg-white font-semibold text-ink hover:bg-surface-strong disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded border border-line bg-white font-semibold text-ink hover:bg-surface-strong disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
