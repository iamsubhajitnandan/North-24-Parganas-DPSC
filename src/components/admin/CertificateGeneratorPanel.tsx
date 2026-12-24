import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Move,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  buildDefaultCertOptions,
  buildUniqueCertificateNumber,
  drawCertificateOnCanvas,
  extractCertificateEntriesFromResults,
  generateSingleCertificatePdf,
  generateWinnerCertificatesPdf,
  OFFICIAL_VERIFY_BASE_URL,
  type CertificateDesignOptions,
  type CertificateEntry,
  type CertificatePrintMode,
} from '../../lib/certificateGenerator';
import {
  buildCertificateSerialNo,
  matchStudentForPodium,
  syncAllIssuedCertificates,
} from '../../lib/certificateIssuer';
import {
  DEFAULT_STUDENT_CERT_LAYOUT,
  fetchStudentCertLayout,
  isCustomStudentCertLayout,
  loadStudentCertLayoutLocal,
  type StudentCertificateLayout,
} from '../../lib/certificateLayout';
import { CertificateLayoutEditor } from './CertificateLayoutEditor';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import type {
  CertificatePlace,
  EventResultRecord,
  Gender,
  GroupCode,
  PortalConfig,
  StudentEntry,
} from '../../types/sports';

const SAMPLE_ENTRY: CertificateEntry = {
  studentName: 'Aarav Mondal',
  schoolName: 'Chandpara F.P. School',
  panchayatName: 'BONGAON',
  circleName: 'CHANDPARA',
  groupLabel: 'Group B (Boys)',
  groupCode: 'B',
  gender: 'Boys',
  place: '1st',
  eventName: '100m Run',
  eventId: 'b-100m-run',
  chestNumber: 'B-104',
  slNo: '2026/E01-1',
  issueDate: '24/12/2026',
};

export function CertificateGeneratorPanel({
  portalConfig,
  allResults,
  students = [],
}: {
  portalConfig: PortalConfig;
  allResults: EventResultRecord[];
  students?: StudentEntry[];
}) {
  const { user, isAdmin, isSiOfficial, staffAccess } = useFirebase();
  const { showToast } = useToast();
  const [options, setOptions] = useState<CertificateDesignOptions>(() =>
    buildDefaultCertOptions(portalConfig)
  );
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [placeFilter, setPlaceFilter] = useState<'ALL' | CertificatePlace>('ALL');
  const [publishedOnly, setPublishedOnly] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [busyMode, setBusyMode] = useState<'all' | 'single' | 'blank' | 'sync' | null>(null);
  const [copiedVerify, setCopiedVerify] = useState(false);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [certLayout, setCertLayout] = useState<StudentCertificateLayout>(
    () => loadStudentCertLayoutLocal() ?? DEFAULT_STUDENT_CERT_LAYOUT
  );
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchStudentCertLayout().then(({ layout }) => {
      if (active) setCertLayout(layout);
    });
    return () => {
      active = false;
    };
  }, []);

  const hasCustomLayout = useMemo(() => isCustomStudentCertLayout(certLayout), [certLayout]);
  const effectiveOptions = useMemo<CertificateDesignOptions>(
    () => ({ ...options, layout: certLayout }),
    [options, certLayout]
  );

  const printMode: CertificatePrintMode = options.printMode === 'preprinted' ? 'preprinted' : 'full';

  const matchingWinners = useMemo(() => {
    const raw = extractCertificateEntriesFromResults(allResults, {
      eventId: eventFilter,
      groupCode: groupFilter,
      gender: genderFilter,
      place: placeFilter,
      publishedOnly,
    });
    return raw.map((entry) => {
      const matched = matchStudentForPodium(
        {
          studentName: entry.studentName,
          schoolName: entry.schoolName,
          panchayatName: entry.panchayatName || '',
          chestNumber: entry.chestNumber || '',
          performance: entry.performance || '',
        },
        students
      );
      return {
        ...entry,
        photoDataUrl: entry.photoDataUrl || matched?.photoDataUrl || '',
        circleName: entry.circleName || matched?.circleName || entry.panchayatName || '',
        chestNumber: entry.chestNumber || matched?.chestNumber || '',
        slNo: entry.slNo || buildCertificateSerialNo(entry.eventId, entry.gender, entry.place),
        issueDate: options.eventDate || entry.issueDate || '24/12/2026',
      };
    });
  }, [allResults, eventFilter, groupFilter, genderFilter, placeFilter, publishedOnly, students, options.eventDate]);

  const photoStats = useMemo(() => {
    const withPhoto = matchingWinners.filter((w) => Boolean(w.photoDataUrl)).length;
    return { withPhoto, missing: Math.max(0, matchingWinners.length - withPhoto) };
  }, [matchingWinners]);

  const safePreviewIdx = matchingWinners.length > 0 ? Math.min(previewIdx, matchingWinners.length - 1) : 0;
  const activePreviewEntry = matchingWinners[safePreviewIdx] ?? null;
  const isSamplePreview = !activePreviewEntry && !options.blankMode;
  const previewTarget = activePreviewEntry ?? { ...SAMPLE_ENTRY, issueDate: options.eventDate || '24/12/2026' };
  const previewCertCode = buildUniqueCertificateNumber(previewTarget, false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const targetEntry = options.blankMode ? null : previewTarget;
    void drawCertificateOnCanvas(canvas, targetEntry, effectiveOptions).catch(() => {
      if (!cancelled) {
        // Ignore transient canvas paint cancellation
      }
    });
    return () => {
      cancelled = true;
    };
  }, [previewTarget, effectiveOptions]);

  const handleGenerateAll = async () => {
    if (matchingWinners.length === 0) return;
    setBusyMode('all');
    try {
      const tag =
        eventFilter !== 'ALL'
          ? eventFilter
          : groupFilter !== 'ALL'
          ? `Group-${groupFilter}`
          : 'ALL-EVENTS';
      const modeTag = printMode === 'preprinted' ? 'Preprinted' : 'Full';
      await generateWinnerCertificatesPdf(
        matchingWinners,
        { ...effectiveOptions, blankMode: false, printMode },
        `DPSC-North-24-Parganas-${modeTag}-Certificates-${tag}-${matchingWinners.length}Winners.pdf`
      );
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: `Generated ${matchingWinners.length} ${modeTag} Winner Certificate${matchingWinners.length === 1 ? '' : 's'} PDF`,
          details: `Batch ${modeTag} PDF exported (Scope: ${tag}, Group: ${groupFilter}, Gender: ${genderFilter}, Position: ${placeFilter}, Photos matched: ${photoStats.withPhoto}/${matchingWinners.length}).`,
        });
      }
      showToast({
        title: `${modeTag} Certificates PDF Ready`,
        message: `Exported ${matchingWinners.length} certificate(s) with QR & photos.`,
      });
    } finally {
      setBusyMode(null);
    }
  };

  const handleGenerateSingle = async () => {
    setBusyMode('single');
    try {
      await generateSingleCertificatePdf(previewTarget, { ...effectiveOptions, blankMode: false, printMode });
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: `Generated ${printMode === 'preprinted' ? 'Preprinted' : 'Full'} Certificate (${previewTarget.place} Place)`,
          details: `${previewTarget.studentName} (${previewTarget.schoolName}) — ${previewTarget.groupLabel} · ${previewTarget.eventName}.`,
          panchayatName: previewTarget.panchayatName,
          refCode: previewCertCode,
        });
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleGenerateBlank = async () => {
    setBusyMode('blank');
    try {
      await generateWinnerCertificatesPdf(
        [],
        { ...effectiveOptions, blankMode: true, printMode: 'full' },
        'DPSC-North-24-Parganas-Blank-Certificate-of-Honour.pdf'
      );
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: 'Generated Blank Official Certificate Template PDF',
          details: `Blank A4 landscape template downloaded (${options.eventDate}).`,
        });
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleSyncAllDigital = async () => {
    if (!user || allResults.length === 0) return;
    setBusyMode('sync');
    setSyncSummary(null);
    try {
      const totalIssued = await syncAllIssuedCertificates(
        allResults,
        students,
        user.uid,
        options.eventDate || '24/12/2026'
      );
      setSyncSummary(`Synced ${totalIssued} digital certificate${totalIssued === 1 ? '' : 's'} for instant Chest No. & QR download.`);
      showToast({
        title: 'Digital Certificates Issued',
        message: `${totalIssued} certificate(s) synced for public verification & download.`,
      });
    } catch (err) {
      showToast({
        title: 'Sync Failed',
        message: err instanceof Error ? err.message : 'Unable to sync digital certificates.',
        variant: 'error',
      });
    } finally {
      setBusyMode(null);
    }
  };

  const handleCopyVerifyLink = async () => {
    const url = `${OFFICIAL_VERIFY_BASE_URL}?code=${encodeURIComponent(previewCertCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedVerify(true);
      window.setTimeout(() => setCopiedVerify(false), 2000);
      showToast({ title: 'Verify Link Copied', message: previewCertCode });
    } catch {
      showToast({ title: 'Copy Failed', message: url, variant: 'warning' });
    }
  };

  return (
    <div className="bg-white border-2 border-saffron/45 rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
            <Award className="size-4" />
            Official Certificate Studio · Left QR Code · Right Student Photo
          </div>
          <h3 className="font-display text-xl font-extrabold text-ochre-deep">
            DPSC North 24 Parganas — Auto Certificate Generator (Dual Print Mode)
          </h3>
          <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
            Uses the official 42nd Annual District Sports certificate template with a verifiable <strong>QR Code on the left</strong> and the participant&apos;s <strong>Photo on the right</strong>. Print on blank paper (<strong>Full Certificate</strong>) or directly onto pre-printed stock (<strong>Preprinted Mode — blanks, QR &amp; photo only</strong>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={allResults.length === 0 || !user || busyMode !== null}
            onClick={() => void handleSyncAllDigital()}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            title="Issue or refresh digital certificates in Firestore so students can download immediately using Chest Number or QR Code"
          >
            <CloudUpload className="size-4 text-emerald-700" />
            {busyMode === 'sync' ? 'Syncing...' : 'Issue / Sync All Digital'}
          </button>
          <button
            type="button"
            disabled={matchingWinners.length === 0 || busyMode !== null}
            onClick={() => void handleGenerateAll()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="size-4" />
            {busyMode === 'all'
              ? `Generating ${matchingWinners.length}...`
              : `Export ${printMode === 'preprinted' ? 'Preprinted' : 'Full'} PDF (${matchingWinners.length})`}
          </button>
        </div>
      </div>

      {syncSummary && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
          <span>{syncSummary}</span>
        </div>
      )}

      {/* Certificate Controls + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-4">
          {/* Print Mode Selector */}
          <div className="bg-saffron-soft/45 border border-saffron/35 rounded-xl p-4 space-y-3">
            <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide flex items-center gap-1.5">
              <Printer className="size-3.5 text-saffron" />
              1. Select Print Mode
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOptions((o) => ({ ...o, printMode: 'full', blankMode: false }))}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  printMode === 'full'
                    ? 'bg-white border-saffron shadow-xs'
                    : 'bg-white/60 border-line hover:bg-white'
                }`}
              >
                <p className="text-xs font-extrabold text-ochre-deep">Full Certificate</p>
                <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Prints template design + blanks + QR + photo
                </p>
              </button>
              <button
                type="button"
                onClick={() => setOptions((o) => ({ ...o, printMode: 'preprinted', blankMode: false }))}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  printMode === 'preprinted'
                    ? 'bg-white border-saffron shadow-xs'
                    : 'bg-white/60 border-line hover:bg-white'
                }`}
              >
                <p className="text-xs font-extrabold text-ochre-deep">Preprinted Stock</p>
                <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Blank space text + QR + photo only (white bg)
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
                    value={options.offsetXMm ?? 0}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, offsetXMm: Number(e.target.value) || 0 }))
                    }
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
                    value={options.offsetYMm ?? 0}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, offsetYMm: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold"
                  />
                </div>
                <p className="col-span-2 text-[10px] text-ink-muted">
                  Fine-tune horizontal (+right / −left) &amp; vertical (+down / −up) alignment in mm if your printer margin shifts on preprinted paper.
                </p>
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
          </div>

          {/* Issue Date */}
          <div className="bg-surface border border-line rounded-xl p-4 space-y-2.5">
            <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide">
              2. Certificate Issue Date
            </p>
            <input
              type="text"
              value={options.eventDate}
              onChange={(e) => setOptions((o) => ({ ...o, eventDate: e.target.value.slice(0, 40) }))}
              placeholder="24/12/2026"
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono font-bold text-ochre-deep"
            />
          </div>

          {/* Filters & Winner Picker */}
          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide">
                3. Filter Winners ({matchingWinners.length})
              </p>
              {matchingWinners.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    photoStats.missing === 0
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  <ImageIcon className="size-3" />
                  {photoStats.withPhoto}/{matchingWinners.length} Photos
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Event Scope</label>
                <select
                  value={eventFilter}
                  onChange={(e) => {
                    setEventFilter(e.target.value);
                    setPreviewIdx(0);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="ALL">All Events ({allResults.length} Result Sheets Recorded)</option>
                  {portalConfig.events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      Group {ev.groupCode} — {ev.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Age Group</label>
                <select
                  value={groupFilter}
                  onChange={(e) => {
                    setGroupFilter(e.target.value as 'ALL' | GroupCode);
                    setPreviewIdx(0);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="ALL">All Groups (A, B, C)</option>
                  <option value="A">Group A</option>
                  <option value="B">Group B</option>
                  <option value="C">Group C</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Category</label>
                <select
                  value={genderFilter}
                  onChange={(e) => {
                    setGenderFilter(e.target.value as 'ALL' | Gender);
                    setPreviewIdx(0);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
                >
                  <option value="ALL">Boys &amp; Girls</option>
                  <option value="Boys">Boys Only</option>
                  <option value="Girls">Girls Only</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Position</label>
                <select
                  value={placeFilter}
                  onChange={(e) => {
                    setPlaceFilter(e.target.value as 'ALL' | CertificatePlace);
                    setPreviewIdx(0);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                >
                  <option value="ALL">All (1st, 2nd &amp; 3rd)</option>
                  <option value="1st">1st Place Only</option>
                  <option value="2nd">2nd Place Only</option>
                  <option value="3rd">3rd Place Only</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={publishedOnly}
                    onChange={(e) => setPublishedOnly(e.target.checked)}
                    className="accent-saffron"
                  />
                  Published only
                </label>
              </div>
            </div>

            {matchingWinners.length > 0 && (
              <div className="pt-1">
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Inspect Winner ({safePreviewIdx + 1} / {matchingWinners.length})
                </label>
                <select
                  value={safePreviewIdx}
                  onChange={(e) => setPreviewIdx(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                >
                  {matchingWinners.map((w, idx) => (
                    <option key={`${w.eventId}-${w.gender}-${w.place}-${idx}`} value={idx}>
                      {w.photoDataUrl ? '📷' : '—'} [{buildUniqueCertificateNumber(w, false)}] {w.place} · {w.studentName} ({w.eventName})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => void handleGenerateSingle()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-50 cursor-pointer"
              >
                <Download className="size-3.5" />
                {busyMode === 'single'
                  ? 'Downloading...'
                  : `Download ${printMode === 'preprinted' ? 'Preprinted' : 'Full'} Single PDF`}
              </button>
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => void handleGenerateBlank()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-semibold hover:bg-surface disabled:opacity-50 cursor-pointer"
              >
                <FileText className="size-3.5" />
                {busyMode === 'blank' ? 'Preparing...' : 'Blank Template'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Certificate Canvas Preview */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex flex-wrap items-center gap-2 font-bold text-ochre-deep">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="size-3.5 text-saffron" />
                Live Preview ({printMode === 'preprinted' ? 'Preprinted Overlay Only' : 'Full Certificate'})
              </span>
              {!options.blankMode && (
                <span className="font-mono text-[11px] bg-saffron-soft border border-saffron/30 text-ochre-deep px-2 py-0.5 rounded">
                  {previewCertCode}
                </span>
              )}
              {isSamplePreview && (
                <span className="font-normal text-ink-muted">— Sample preview</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!options.blankMode && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyVerifyLink()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-ochre-deep hover:text-saffron cursor-pointer"
                  >
                    {copiedVerify ? <Check className="size-3" /> : <Copy className="size-3" />}
                    {copiedVerify ? 'Copied' : 'Copy Verify URL'}
                  </button>
                  <a
                    href={`/#verify-certificate?code=${encodeURIComponent(previewCertCode)}`}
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
                  checked={Boolean(options.blankMode)}
                  onChange={(e) => setOptions((o) => ({ ...o, blankMode: e.target.checked }))}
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
              aria-label="Live District Primary School Council, North 24 Parganas Official Certificate preview"
            />
          </div>

          {printMode === 'preprinted' && (
            <p className="text-[11px] text-ink-muted">
              Preprinted mode prints a pure white background so only the filled blank fields, left QR code, and right student photo touch your pre-printed certificate sheet.
            </p>
          )}
        </div>
      </div>

      {layoutEditorOpen && (
        <CertificateLayoutEditor
          initialLayout={certLayout}
          previewEntry={previewTarget}
          options={effectiveOptions}
          actorUid={user?.uid}
          onSaved={(savedLayout) => setCertLayout(savedLayout)}
          onClose={() => setLayoutEditorOpen(false)}
        />
      )}
    </div>
  );
}
