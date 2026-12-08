import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Download, Eye, FileText, Sparkles } from 'lucide-react';
import {
  buildDefaultCertOptions,
  buildUniqueCertificateNumber,
  drawCertificateOnCanvas,
  extractCertificateEntriesFromResults,
  generateSingleCertificatePdf,
  generateWinnerCertificatesPdf,
  type CertificateDesignOptions,
  type CertificateEntry,
} from '../../lib/certificateGenerator';
import { useFirebase } from '../../context/FirebaseContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import type { CertificatePlace, EventResultRecord, Gender, GroupCode, PortalConfig } from '../../types/sports';

const SAMPLE_ENTRY: CertificateEntry = {
  studentName: 'Aarav Mondal',
  schoolName: 'Chandpara F.P. School',
  panchayatName: 'CHANDPARA',
  groupLabel: 'Group B (Boys)',
  groupCode: 'B',
  gender: 'Boys',
  place: '1st',
  eventName: '100m Run',
  eventId: 'b-100m-run',
  chestNumber: 'B-104',
};

export function CertificateGeneratorPanel({
  portalConfig,
  allResults,
}: {
  portalConfig: PortalConfig;
  allResults: EventResultRecord[];
}) {
  const { user, isAdmin, isSiOfficial, staffAccess } = useFirebase();
  const [options, setOptions] = useState<CertificateDesignOptions>(() =>
    buildDefaultCertOptions(portalConfig)
  );
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [placeFilter, setPlaceFilter] = useState<'ALL' | CertificatePlace>('ALL');
  const [publishedOnly, setPublishedOnly] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [busyMode, setBusyMode] = useState<'all' | 'single' | 'blank' | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const matchingWinners = useMemo(
    () =>
      extractCertificateEntriesFromResults(allResults, {
        eventId: eventFilter,
        groupCode: groupFilter,
        gender: genderFilter,
        place: placeFilter,
        publishedOnly,
      }),
    [allResults, eventFilter, groupFilter, genderFilter, placeFilter, publishedOnly]
  );

  const safePreviewIdx = matchingWinners.length > 0 ? Math.min(previewIdx, matchingWinners.length - 1) : 0;
  const activePreviewEntry = matchingWinners[safePreviewIdx] ?? null;
  const isSamplePreview = !activePreviewEntry && !options.blankMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const targetEntry = options.blankMode ? null : activePreviewEntry ?? SAMPLE_ENTRY;
    void drawCertificateOnCanvas(canvas, targetEntry, options).catch(() => {
      if (!cancelled) {
        // Ignore transient canvas paint cancellation
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePreviewEntry, options]);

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
      await generateWinnerCertificatesPdf(
        matchingWinners,
        { ...options, blankMode: false },
        `DPSC-North-24-Parganas-Certificates-${tag}-${matchingWinners.length}Winners.pdf`
      );
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: `Generated ${matchingWinners.length} Winner Certificate${matchingWinners.length === 1 ? '' : 's'} PDF`,
          details: `Batch PDF exported (Scope: ${tag}, Group: ${groupFilter}, Gender: ${genderFilter}, Position: ${placeFilter}). Each certificate includes unique Certificate Number & Verification QR.`,
        });
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleGenerateSingle = async () => {
    const target = activePreviewEntry ?? SAMPLE_ENTRY;
    setBusyMode('single');
    try {
      await generateSingleCertificatePdf(target, { ...options, blankMode: false });
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        const certNo = buildUniqueCertificateNumber(target, false);
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: `Generated Winner Certificate (${target.place} Place)`,
          details: `${target.studentName} (${target.schoolName}) — ${target.groupLabel} · ${target.eventName}.`,
          panchayatName: target.panchayatName,
          refCode: certNo,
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
        { ...options, blankMode: true },
        'DPSC-North-24-Parganas-Blank-Certificate-of-Honour.pdf'
      );
      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin, staffAccess });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'certificate_generated',
          title: 'Generated Blank Certificate of Honour Template PDF',
          details: `Blank A4 landscape template downloaded for ${options.circleName} (${options.eventDate}).`,
        });
      }
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="bg-white border-2 border-saffron/45 rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
            <Award className="size-4" />
            Auto Certificate of Honour Generator · 1st, 2nd &amp; 3rd Position Holders
          </div>
          <h3 className="font-display text-xl font-extrabold text-ochre-deep">
            DPSC North 24 Parganas — Automatic Winner Certificates PDF
          </h3>
          <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
            Automatically generates print-ready A4 landscape <strong>Certificates of Honour</strong> with stylish calligraphic typography, position merit seal, a <strong>Unique Certificate Number</strong> (<span className="font-mono">N24P-2026-E01-1ST-XXXX</span>), and a matching scannable <strong>Verification QR Code</strong> for every <strong>1st, 2nd &amp; 3rd position holder</strong> across all events — branded for <strong>District Primary School Council, North 24 Parganas</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={matchingWinners.length === 0 || busyMode !== null}
            onClick={() => void handleGenerateAll()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="size-4" />
            {busyMode === 'all'
              ? `Generating ${matchingWinners.length} Certificates...`
              : `Generate All Certificates PDF (${matchingWinners.length})`}
          </button>
        </div>
      </div>

      {/* Certificate Text Customization + Filters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide">
              1. Certificate Header &amp; Date Settings
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Edition No.</label>
                <input
                  type="text"
                  value={options.editionNumber}
                  onChange={(e) => setOptions((o) => ({ ...o, editionNumber: e.target.value.slice(0, 6) }))}
                  placeholder="42"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Suffix</label>
                <input
                  type="text"
                  value={options.editionSuffix}
                  onChange={(e) => setOptions((o) => ({ ...o, editionSuffix: e.target.value.slice(0, 4) }))}
                  placeholder="nd"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Meet Title</label>
                <input
                  type="text"
                  value={options.meetTitle}
                  onChange={(e) => setOptions((o) => ({ ...o, meetTitle: e.target.value.slice(0, 36) }))}
                  placeholder="ANNUAL SPORTS MEET"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Circle Name</label>
                <input
                  type="text"
                  value={options.circleName}
                  onChange={(e) => {
                    const nextCircle = e.target.value.slice(0, 48);
                    setOptions((o) => ({
                      ...o,
                      circleName: nextCircle,
                      sisSubtitle: `(S.I.S. ${nextCircle
                        .toLowerCase()
                        .replace(/\b\w/g, (ch) => ch.toUpperCase())})`,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-bold text-emerald-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Sports Meet Date</label>
                <input
                  type="text"
                  value={options.eventDate}
                  onChange={(e) => setOptions((o) => ({ ...o, eventDate: e.target.value.slice(0, 48) }))}
                  placeholder="03rd December, 2026"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-medium"
                />
              </div>
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <p className="text-xs font-bold text-ochre-deep uppercase tracking-wide">
              2. Filter Position Holders ({matchingWinners.length} Ready)
            </p>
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
                  Published results only
                </label>
              </div>
            </div>

            {matchingWinners.length > 0 && (
              <div className="pt-1">
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Inspect Winner Certificate ({safePreviewIdx + 1} / {matchingWinners.length})
                </label>
                <select
                  value={safePreviewIdx}
                  onChange={(e) => setPreviewIdx(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                >
                  {matchingWinners.map((w, idx) => (
                    <option key={`${w.eventId}-${w.gender}-${w.place}-${idx}`} value={idx}>
                      [{buildUniqueCertificateNumber(w, false)}] {w.place} · {w.studentName} — Grp {w.groupCode} {w.gender} ({w.eventName})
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
                  : activePreviewEntry
                  ? 'Download This Winner PDF'
                  : 'Download Sample PDF'}
              </button>
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => void handleGenerateBlank()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white text-ochre-deep text-xs font-semibold hover:bg-surface disabled:opacity-50 cursor-pointer"
              >
                <FileText className="size-3.5" />
                {busyMode === 'blank' ? 'Preparing...' : 'Blank Template PDF'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Certificate Canvas Preview */}
        <div className="lg:col-span-7 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex flex-wrap items-center gap-2 font-bold text-ochre-deep">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="size-3.5 text-saffron" />
                Live Certificate Preview (A4 Landscape)
              </span>
              {!options.blankMode && (
                <span className="font-mono text-[11px] bg-saffron-soft border border-saffron/30 text-ochre-deep px-2 py-0.5 rounded">
                  Cert No: {buildUniqueCertificateNumber(activePreviewEntry ?? SAMPLE_ENTRY, false)}
                </span>
              )}
              {isSamplePreview && (
                <span className="font-normal text-ink-muted">
                  — Sample preview (enter event winners in Results tab to auto-fill all winners)
                </span>
              )}
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(options.blankMode)}
                onChange={(e) => setOptions((o) => ({ ...o, blankMode: e.target.checked }))}
                className="accent-saffron"
              />
              Preview Blank Lines
            </label>
          </div>
          <div className="rounded-xl overflow-hidden border border-line shadow-sm bg-amber-50">
            <canvas
              ref={canvasRef}
              className="w-full h-auto block"
              aria-label="Live District Primary School Council, North 24 Parganas Certificate of Honour preview"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
