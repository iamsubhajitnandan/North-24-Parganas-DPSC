import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Move,
  Printer,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import { db } from '../../lib/firebase';
import type { CertificatePrintMode } from '../../lib/certificateGenerator';
import {
  ASSIGNED_WORK_PRESETS,
  buildTeacherCertCode,
  buildTeacherCertVerifyUrl,
  DEFAULT_TEACHER_CERT_DATE,
  drawTeacherCertificateOnCanvas,
  generateBatchTeacherCertificatesPdf,
  generateSingleTeacherCertificatePdf,
  type TeacherCertificateEntry,
} from '../../lib/teacherCertificateGenerator';
import {
  DEFAULT_TEACHER_CERT_LAYOUT,
  fetchTeacherCertLayout,
  isCustomTeacherCertLayout,
  loadTeacherCertLayoutLocal,
  type TeacherCertificateLayout,
} from '../../lib/teacherCertificateLayout';
import { TeacherCertificateLayoutEditor } from './TeacherCertificateLayoutEditor';
import type { TeacherAppreciationCertificateRecord, TeacherAttendanceRecord } from '../../types/sports';

const SAMPLE_TEACHER_CERT: TeacherCertificateEntry = {
  certCode: 'N24P-VOL-2026-SAMPLE',
  teacherName: 'Subhajit Nandan',
  assignedWork: 'Track Judge & Technical Official',
  schoolOrUnit: 'Barasat Primary Unit',
  circleOrSubDivision: 'Barasat',
  issueDate: DEFAULT_TEACHER_CERT_DATE,
};

export function TeacherCertificatePanel({
  teachers = [],
}: {
  teachers?: TeacherAttendanceRecord[];
}) {
  const { user, isAdmin, isSiOfficial, staffAccess } = useFirebase();
  const { showToast } = useToast();

  const [records, setRecords] = useState<TeacherAppreciationCertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Form inputs (Name & Assigned Work required before generating)
  const [teacherName, setTeacherName] = useState('');
  const [assignedWork, setAssignedWork] = useState('');
  const [schoolOrUnit, setSchoolOrUnit] = useState('');
  const [circleOrSubDivision, setCircleOrSubDivision] = useState('');
  const [issueDate, setIssueDate] = useState(DEFAULT_TEACHER_CERT_DATE);

  // Dual Print Mode (same 2 options as Student Certificate)
  const [printMode, setPrintMode] = useState<CertificatePrintMode>('full');
  const [offsetXMm, setOffsetXMm] = useState(0);
  const [offsetYMm, setOffsetYMm] = useState(0);
  const [blankMode, setBlankMode] = useState(false);

  // UI state
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'approved' | 'pending'>('ALL');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [certLayout, setCertLayout] = useState<TeacherCertificateLayout>(
    () => loadTeacherCertLayoutLocal() ?? DEFAULT_TEACHER_CERT_LAYOUT
  );
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchTeacherCertLayout().then(({ layout }) => {
      if (active) setCertLayout(layout);
    });
    return () => {
      active = false;
    };
  }, []);

  const hasCustomLayout = useMemo(() => isCustomTeacherCertLayout(certLayout), [certLayout]);

  useEffect(() => {
    const q = query(collection(db, 'teacherCertificates'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TeacherAppreciationCertificateRecord, 'id'>),
          }))
          .sort((a, b) => {
            if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
            return a.teacherName.localeCompare(b.teacherName);
          });
        setRecords(list);
        setLoading(false);
      },
      (err) => {
        console.warn('Unable to read teacherCertificates:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const approvedRecords = useMemo(
    () => records.filter((r) => r.status === 'approved' && r.published),
    [records]
  );
  const pendingRecords = useMemo(
    () => records.filter((r) => r.status === 'pending'),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!term) return true;
      return (
        r.teacherName.toLowerCase().includes(term) ||
        r.assignedWork.toLowerCase().includes(term) ||
        r.certCode.toLowerCase().includes(term) ||
        (r.schoolOrUnit || '').toLowerCase().includes(term) ||
        (r.circleOrSubDivision || '').toLowerCase().includes(term)
      );
    });
  }, [records, statusFilter, searchText]);

  const previewRecord = useMemo(() => {
    if (previewId) {
      const hit = records.find((r) => r.id === previewId);
      if (hit) return hit;
    }
    return null;
  }, [previewId, records]);

  // Live preview reflects either the selected approved/pending record OR what admin is typing
  const activePreviewEntry: TeacherCertificateEntry | null = useMemo(() => {
    if (blankMode) return null;
    if (previewRecord) {
      return {
        certCode: previewRecord.certCode,
        teacherName: previewRecord.teacherName,
        assignedWork: previewRecord.assignedWork,
        schoolOrUnit: previewRecord.schoolOrUnit,
        circleOrSubDivision: previewRecord.circleOrSubDivision,
        issueDate: previewRecord.issueDate || issueDate || DEFAULT_TEACHER_CERT_DATE,
      };
    }
    const cleanName = teacherName.trim();
    const cleanWork = assignedWork.trim();
    if (cleanName && cleanWork) {
      return {
        certCode: buildTeacherCertCode(cleanName, cleanWork),
        teacherName: cleanName,
        assignedWork: cleanWork,
        schoolOrUnit: schoolOrUnit.trim(),
        circleOrSubDivision: circleOrSubDivision.trim(),
        issueDate: issueDate.trim() || DEFAULT_TEACHER_CERT_DATE,
      };
    }
    return {
      ...SAMPLE_TEACHER_CERT,
      teacherName: cleanName || SAMPLE_TEACHER_CERT.teacherName,
      assignedWork: cleanWork || SAMPLE_TEACHER_CERT.assignedWork,
      issueDate: issueDate.trim() || DEFAULT_TEACHER_CERT_DATE,
    };
  }, [blankMode, previewRecord, teacherName, assignedWork, schoolOrUnit, circleOrSubDivision, issueDate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    void drawTeacherCertificateOnCanvas(canvas, activePreviewEntry, {
      printMode,
      blankMode,
      offsetXMm,
      offsetYMm,
      layout: certLayout,
    }).catch(() => {
      if (!cancelled) {
        // Ignore transient paint cancellation
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePreviewEntry, printMode, blankMode, offsetXMm, offsetYMm, certLayout]);

  const handleQuickPickTeacher = (teacherId: string) => {
    if (!teacherId) return;
    const t = teachers.find((item) => item.id === teacherId);
    if (!t) return;
    setPreviewId(null);
    setTeacherName(t.teacherName);
    setAssignedWork(t.designation || '');
    setSchoolOrUnit(t.schoolOrUnit || '');
    setCircleOrSubDivision(t.panchayatName || '');
  };

  const handleCreateCertificate = async (approveImmediately: boolean) => {
    if (!user) return;
    const cleanName = teacherName.trim().slice(0, 140);
    const cleanWork = assignedWork.trim().slice(0, 180);
    const cleanSchool = schoolOrUnit.trim().slice(0, 160);
    const cleanCircle = circleOrSubDivision.trim().slice(0, 120);
    const cleanDate = (issueDate.trim() || DEFAULT_TEACHER_CERT_DATE).slice(0, 40);

    if (cleanName.length < 2) {
      showToast({
        title: 'Teacher / Volunteer Name Required',
        message: 'Enter the volunteer teacher name before submitting or generating the certificate.',
        variant: 'warning',
      });
      return;
    }
    if (cleanWork.length < 2) {
      showToast({
        title: 'Assigned Work Required',
        message: 'Enter the assigned work / duty role before generating the certificate.',
        variant: 'warning',
      });
      return;
    }

    const baseCode = buildTeacherCertCode(cleanName, cleanWork);
    // Avoid overwriting a different teacher if hash ever collides by appending suffix
    const existsConflict = records.find(
      (r) =>
        r.certCode === baseCode &&
        (r.teacherName.trim().toLowerCase() !== cleanName.toLowerCase() ||
          r.assignedWork.trim().toLowerCase() !== cleanWork.toLowerCase())
    );
    const certCode = existsConflict
      ? `${baseCode}-${Math.floor(10 + Math.random() * 89)}`.slice(0, 48)
      : baseCode;

    const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
    const approverLabel = approveImmediately ? (actor?.actorName || user.email || 'Admin').slice(0, 128) : '';

    setBusyAction(approveImmediately ? 'create_approve' : 'create_pending');
    try {
      await setDoc(doc(db, 'teacherCertificates', certCode), {
        certCode,
        teacherName: cleanName,
        assignedWork: cleanWork,
        schoolOrUnit: cleanSchool,
        circleOrSubDivision: cleanCircle,
        issueDate: cleanDate,
        status: approveImmediately ? 'approved' : 'pending',
        published: approveImmediately,
        approvedBy: approverLabel,
        createdBy: user.uid.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: approveImmediately
            ? `Approved Volunteer Certificate: ${cleanName}`
            : `Added Pending Volunteer Certificate: ${cleanName}`,
          details: `Assigned Work: ${cleanWork} · ID: ${certCode}`,
          refCode: certCode,
        });
      }

      setPreviewId(certCode);
      setTeacherName('');
      setAssignedWork('');
      setSchoolOrUnit('');
      setCircleOrSubDivision('');
      showToast({
        title: approveImmediately ? 'Certificate Approved & QR Issued' : 'Saved as Pending Approval',
        message: `${cleanName} (${cleanWork}) — ${certCode}`,
      });
    } catch (err) {
      showToast({
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save volunteer certificate.',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveRecord = async (rec: TeacherAppreciationCertificateRecord) => {
    if (!user) return;
    setBusyAction(`approve_${rec.id}`);
    const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
    const approverLabel = (actor?.actorName || user.email || 'Admin').slice(0, 128);
    try {
      await updateDoc(doc(db, 'teacherCertificates', rec.id), {
        status: 'approved',
        published: true,
        approvedBy: approverLabel,
        updatedAt: serverTimestamp(),
      });
      setPreviewId(rec.id);
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: `Approved Volunteer Certificate: ${rec.teacherName}`,
          details: `Assigned Work: ${rec.assignedWork} · ID: ${rec.certCode} (QR issued & live).`,
          refCode: rec.certCode,
        });
      }
      showToast({
        title: 'Approved & QR Activated',
        message: `${rec.teacherName} (${rec.certCode}) is now live & downloadable.`,
      });
    } catch (err) {
      showToast({
        title: 'Approval Failed',
        message: err instanceof Error ? err.message : 'Unable to approve certificate.',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteRecord = async (rec: TeacherAppreciationCertificateRecord) => {
    setBusyAction(`delete_${rec.id}`);
    try {
      await deleteDoc(doc(db, 'teacherCertificates', rec.id));
      if (previewId === rec.id) setPreviewId(null);
      setConfirmDeleteId(null);
      showToast({
        title: 'Certificate Removed',
        message: `${rec.teacherName} (${rec.certCode}) deleted.`,
      });
    } catch (err) {
      showToast({
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete certificate.',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSingle = async (rec: TeacherAppreciationCertificateRecord) => {
    setBusyAction(`pdf_${rec.id}`);
    try {
      await generateSingleTeacherCertificatePdf(
        {
          certCode: rec.certCode,
          teacherName: rec.teacherName,
          assignedWork: rec.assignedWork,
          schoolOrUnit: rec.schoolOrUnit,
          circleOrSubDivision: rec.circleOrSubDivision,
          issueDate: rec.issueDate || DEFAULT_TEACHER_CERT_DATE,
        },
        { printMode, offsetXMm, offsetYMm, blankMode: false, layout: certLayout }
      );
      showToast({
        title: `${printMode === 'preprinted' ? 'Preprinted' : 'Full'} Certificate Downloaded`,
        message: `${rec.teacherName} — ${rec.certCode}`,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadAllApproved = async () => {
    if (approvedRecords.length === 0) return;
    setBusyAction('batch_pdf');
    try {
      const modeTag = printMode === 'preprinted' ? 'Preprinted' : 'Full';
      await generateBatchTeacherCertificatesPdf(
        approvedRecords.map((r) => ({
          certCode: r.certCode,
          teacherName: r.teacherName,
          assignedWork: r.assignedWork,
          schoolOrUnit: r.schoolOrUnit,
          circleOrSubDivision: r.circleOrSubDivision,
          issueDate: r.issueDate || DEFAULT_TEACHER_CERT_DATE,
        })),
        { printMode, offsetXMm, offsetYMm, blankMode: false, layout: certLayout },
        `DPSC-North-24-Parganas-Volunteer-Teacher-${modeTag}-${approvedRecords.length}Certs.pdf`
      );
      showToast({
        title: `Exported ${approvedRecords.length} ${modeTag} Certificate(s)`,
        message: 'Ready for printing with system-generated QR codes.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBlank = async () => {
    setBusyAction('blank_pdf');
    try {
      await generateBatchTeacherCertificatesPdf(
        [],
        { printMode: 'full', blankMode: true },
        'DPSC-North-24-Parganas-Blank-Teacher-Certificate-of-Appreciation.pdf'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyVerifyUrl = async (certCode: string) => {
    const url = buildTeacherCertVerifyUrl(certCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(certCode);
      window.setTimeout(() => setCopiedId(null), 2000);
      showToast({ title: 'Verification URL Copied', message: certCode });
    } catch {
      showToast({ title: 'Copy Failed', message: url, variant: 'warning' });
    }
  };

  const previewCertCode = activePreviewEntry?.certCode || 'N24P-VOL-2026-SAMPLE';
  const previewIsApproved = Boolean(previewRecord && previewRecord.status === 'approved' && previewRecord.published);

  return (
    <div className="bg-white border-2 border-amber-500/45 rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 uppercase tracking-wide">
            <Award className="size-4 text-saffron" />
            Volunteer (Teacher) Only · Certificate of Appreciation from Chairman
          </div>
          <h3 className="font-display text-xl font-extrabold text-ochre-deep">
            Volunteer Teacher Certificate Studio (Approval + QR + Dual Print Mode)
          </h3>
          <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
            Enter each volunteer teacher&apos;s <strong>Name</strong> and <strong>Assigned Work</strong>. Once approved by Admin, a unique <strong>Certificate ID</strong> and scannable <strong>Verification QR Code</strong> are generated automatically. Supports both <strong>Full Certificate Print</strong> and <strong>Preprinted Stock</strong> modes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={approvedRecords.length === 0 || busyAction !== null}
            onClick={() => void handleDownloadAllApproved()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-ochre-deep text-white text-sm font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="size-4 text-gold" />
            {busyAction === 'batch_pdf'
              ? 'Generating PDF...'
              : `Export Approved ${printMode === 'preprinted' ? 'Preprinted' : 'Full'} PDF (${approvedRecords.length})`}
          </button>
        </div>
      </div>

      {/* Main Grid: Controls + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Form & Print Options */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. Entry Form */}
          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide flex items-center gap-1.5">
                <UserPlus className="size-3.5 text-saffron" />
                1. Volunteer Teacher Details (Required)
              </p>
              {previewId && (
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  className="text-[11px] font-bold text-saffron hover:underline cursor-pointer"
                >
                  Preview Form Entry
                </button>
              )}
            </div>

            {teachers.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Quick-Fill from Teacher Attendance ({teachers.length})
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    handleQuickPickTeacher(e.target.value);
                    e.currentTarget.value = '';
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs text-ochre-deep"
                >
                  <option value="">Select volunteer teacher...</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.teacherName} — {t.designation || t.schoolOrUnit}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                Teacher / Volunteer Full Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={teacherName}
                onChange={(e) => {
                  setPreviewId(null);
                  setTeacherName(e.target.value.slice(0, 140));
                }}
                placeholder="e.g. Subhajit Nandan"
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-bold text-ochre-deep"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                Assigned Work / Contribution Role <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                list="volunteer-work-presets"
                value={assignedWork}
                onChange={(e) => {
                  setPreviewId(null);
                  setAssignedWork(e.target.value.slice(0, 180));
                }}
                placeholder="e.g. Track Judge / Call Room Officer"
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
              />
              <datalist id="volunteer-work-presets">
                {ASSIGNED_WORK_PRESETS.map((role) => (
                  <option key={role} value={role} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  School / Unit (Optional)
                </label>
                <input
                  type="text"
                  value={schoolOrUnit}
                  onChange={(e) => setSchoolOrUnit(e.target.value.slice(0, 160))}
                  placeholder="School name"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Issue Date
                </label>
                <input
                  type="text"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value.slice(0, 40))}
                  placeholder="24/12/2026"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold text-ochre-deep"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
              <button
                type="button"
                disabled={busyAction !== null || !user}
                onClick={() => void handleCreateCertificate(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" />
                {busyAction === 'create_approve' ? 'Approving...' : 'Approve & Generate QR'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !user}
                onClick={() => void handleCreateCertificate(false)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Clock className="size-3.5" />
                {busyAction === 'create_pending' ? 'Saving...' : 'Save Pending'}
              </button>
            </div>
          </div>

          {/* 2. Print Mode Selector (Same 2 Options as Student Certificate) */}
          <div className="bg-saffron-soft/45 border border-saffron/35 rounded-xl p-4 space-y-3">
            <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide flex items-center gap-1.5">
              <Printer className="size-3.5 text-saffron" />
              2. Select Print Mode
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPrintMode('full');
                  setBlankMode(false);
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  printMode === 'full'
                    ? 'bg-white border-saffron shadow-xs'
                    : 'bg-white/60 border-line hover:bg-white'
                }`}
              >
                <p className="text-xs font-extrabold text-ochre-deep">Full Certificate</p>
                <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Prints template artwork + text + QR code
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintMode('preprinted');
                  setBlankMode(false);
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  printMode === 'preprinted'
                    ? 'bg-white border-saffron shadow-xs'
                    : 'bg-white/60 border-line hover:bg-white'
                }`}
              >
                <p className="text-xs font-extrabold text-ochre-deep">Preprinted Stock</p>
                <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Filled blanks + QR only on white bg
                </p>
              </button>
            </div>

            {printMode === 'preprinted' && (
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-saffron/20">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    X Offset (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="-15"
                    max="15"
                    value={offsetXMm}
                    onChange={(e) => setOffsetXMm(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Y Offset (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="-15"
                    max="15"
                    value={offsetYMm}
                    onChange={(e) => setOffsetYMm(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold"
                  />
                </div>
              </div>
            )}

            {/* Word-like Visual Drag & Drop Layout Calibration */}
            <div className="pt-2 border-t border-saffron/20 space-y-1.5">
              <button
                type="button"
                onClick={() => setLayoutEditorOpen(true)}
                className={`w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                  printMode === 'preprinted'
                    ? 'bg-ochre-deep hover:bg-ochre-dark text-white shadow-xs'
                    : 'bg-white hover:bg-saffron-soft border border-saffron/45 text-ochre-deep'
                }`}
              >
                <Move className="size-3.5" />
                Drag &amp; Drop Adjust Positions (Like Word)
              </button>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-ink-muted">
                  Adjust once &amp; save — applies to all Preprinted &amp; Full PDFs.
                </span>
                {hasCustomLayout && (
                  <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded whitespace-nowrap">
                    Custom Saved
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-saffron/20">
              {previewRecord && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleDownloadSingle(previewRecord)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
                >
                  <Download className="size-3.5" />
                  Download {printMode === 'preprinted' ? 'Preprinted' : 'Full'} PDF
                </button>
              )}
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleDownloadBlank()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-semibold hover:bg-surface disabled:opacity-50 cursor-pointer"
              >
                <FileText className="size-3.5" />
                Blank Template
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live Official Certificate of Appreciation Preview */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex flex-wrap items-center gap-2 font-bold text-ochre-deep">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="size-3.5 text-saffron" />
                Live Preview ({printMode === 'preprinted' ? 'Preprinted Overlay Only' : 'Full Certificate'})
              </span>
              {!blankMode && (
                <span className="font-mono text-[11px] bg-amber-50 border border-amber-300 text-amber-950 px-2 py-0.5 rounded">
                  {previewCertCode}
                </span>
              )}
              {previewRecord && (
                <span
                  className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                    previewIsApproved
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {previewIsApproved ? 'Approved & Live' : 'Pending Approval'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {previewIsApproved && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyVerifyUrl(previewCertCode)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-ochre-deep hover:text-saffron cursor-pointer"
                  >
                    {copiedId === previewCertCode ? <Check className="size-3" /> : <Copy className="size-3" />}
                    {copiedId === previewCertCode ? 'Copied' : 'Copy Verify URL'}
                  </button>
                  <a
                    href={`/#verify-certificate?code=${encodeURIComponent(previewCertCode)}&type=teacher`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-saffron hover:underline"
                  >
                    Verify Page
                    <ExternalLink className="size-3" />
                  </a>
                </>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={blankMode}
                  onChange={(e) => setBlankMode(e.target.checked)}
                  className="accent-saffron"
                />
                Blank
              </label>
            </div>
          </div>

          <div
            className={`rounded-xl overflow-hidden border shadow-sm ${
              printMode === 'preprinted'
                ? 'border-dashed border-saffron/70 bg-white'
                : 'border-line bg-amber-50'
            }`}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-auto block"
              aria-label="Live DPSC North 24 Parganas Volunteer Teacher Certificate of Appreciation preview"
            />
          </div>
        </div>
      </div>

      {/* Saved / Pending / Approved Volunteer Teacher Certificate Register */}
      <div className="pt-4 border-t border-line space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-extrabold uppercase tracking-wide text-ochre-deep">
              Volunteer Certificate Register ({records.length})
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold">
              {approvedRecords.length} Approved
            </span>
            {pendingRecords.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                {pendingRecords.length} Pending
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="size-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search teacher or role..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-line bg-surface text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'approved' | 'pending')}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep"
            >
              <option value="ALL">All Statuses</option>
              <option value="approved">Approved Only</option>
              <option value="pending">Pending Only</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-ink-muted py-4 text-center">Loading volunteer certificates...</p>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface/60 p-6 text-center text-xs text-ink-muted">
            No volunteer teacher certificates yet. Enter a Teacher Name and Assigned Work above to issue your first Chairman&apos;s Certificate of Appreciation.
          </div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-line text-[11px] uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-3 py-2.5 font-bold">Certificate ID</th>
                  <th className="px-3 py-2.5 font-bold">Teacher Name</th>
                  <th className="px-3 py-2.5 font-bold">Assigned Work</th>
                  <th className="px-3 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-3 py-2.5 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredRecords.map((rec) => {
                  const isApproved = rec.status === 'approved' && rec.published;
                  return (
                    <tr
                      key={rec.id}
                      className={previewId === rec.id ? 'bg-saffron-soft/35' : 'hover:bg-surface/60'}
                    >
                      <td className="px-3 py-2.5 font-mono font-bold text-ochre-deep whitespace-nowrap">
                        {rec.certCode}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-ink">
                        <div>{rec.teacherName}</div>
                        {rec.schoolOrUnit && (
                          <div className="text-[10px] font-normal text-ink-muted">{rec.schoolOrUnit}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-ink font-medium">{rec.assignedWork}</td>
                      <td className="px-3 py-2.5 font-mono text-ink-muted whitespace-nowrap">
                        {rec.issueDate}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px]">
                            <CheckCircle2 className="size-3" />
                            Approved &amp; QR Live
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                            <Clock className="size-3" />
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!isApproved && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleApproveRecord(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                            >
                              <Check className="size-3" />
                              Approve &amp; QR
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewId(rec.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-line bg-white hover:bg-saffron-soft text-ochre-deep text-[11px] font-semibold cursor-pointer"
                            title="Preview certificate"
                          >
                            <Eye className="size-3" />
                            View
                          </button>
                          {isApproved && (
                            <>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleDownloadSingle(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-ochre-deep hover:bg-ochre-dark text-white text-[11px] font-semibold cursor-pointer"
                                title={`Download ${printMode === 'preprinted' ? 'Preprinted' : 'Full'} PDF`}
                              >
                                <Download className="size-3" />
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyVerifyUrl(rec.certCode)}
                                className="p-1 rounded-md border border-line bg-white hover:bg-surface text-ink-muted hover:text-ochre-deep cursor-pointer"
                                title="Copy public verification QR link"
                              >
                                {copiedId === rec.certCode ? (
                                  <Check className="size-3.5 text-emerald-700" />
                                ) : (
                                  <Copy className="size-3.5" />
                                )}
                              </button>
                            </>
                          )}
                          {confirmDeleteId === rec.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleDeleteRecord(rec)}
                                className="px-2 py-1 rounded bg-red-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded border border-line bg-white text-[10px] cursor-pointer"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1 rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                              title="Delete certificate"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {layoutEditorOpen && (
        <TeacherCertificateLayoutEditor
          initialLayout={certLayout}
          previewEntry={activePreviewEntry ?? SAMPLE_TEACHER_CERT}
          options={{ printMode, offsetXMm, offsetYMm, layout: certLayout }}
          actorUid={user?.uid}
          onSaved={(savedLayout) => setCertLayout(savedLayout)}
          onClose={() => setLayoutEditorOpen(false)}
        />
      )}
    </div>
  );
}
