import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Grid,
  Minus,
  Move,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Undo2,
  User,
  X,
} from 'lucide-react';
import {
  buildCertificateVerifyUrl,
  buildCompactSerial,
  buildUniqueCertificateNumber,
  CERT_HEIGHT,
  CERT_WIDTH,
  cleanCircleForBlank,
  cleanSchoolForBlank,
  generateSingleCertificatePdf,
  OFFICIAL_CERT_TEMPLATE_URL,
  type CertificateDesignOptions,
  type CertificateEntry,
} from '../../lib/certificateGenerator';
import {
  DEFAULT_STUDENT_CERT_LAYOUT,
  isCustomStudentCertLayout,
  normalizeStudentCertLayout,
  persistStudentCertLayout,
  STUDENT_CERT_BOX_FIELDS,
  STUDENT_CERT_TEXT_FIELDS,
  type CertBoxPlacement,
  type CertTextPlacement,
  type StudentCertFieldKey,
  type StudentCertificateLayout,
} from '../../lib/certificateLayout';
import { useToast } from '../../context/ToastContext';

type TextFieldKey = Exclude<StudentCertFieldKey, 'qrBox' | 'photoBox'>;
type BoxFieldKey = 'qrBox' | 'photoBox';

type DragMode =
  | { kind: 'move-box'; key: BoxFieldKey; startX: number; startY: number; orig: CertBoxPlacement }
  | { kind: 'resize-box'; key: BoxFieldKey; startX: number; startY: number; orig: CertBoxPlacement }
  | { kind: 'move-text'; key: TextFieldKey; startX: number; startY: number; orig: CertTextPlacement }
  | { kind: 'resize-text'; key: TextFieldKey; startX: number; startY: number; orig: CertTextPlacement };

interface TextMeta {
  color: string;
  fontFamily: string;
}

const TEXT_FIELD_STYLE: Record<TextFieldKey, TextMeta> = {
  studentName: {
    color: '#101d5c',
    fontFamily: '"Playfair Display", "Cormorant Garamond", Georgia, serif',
  },
  schoolName: {
    color: '#1a275e',
    fontFamily: '"Plus Jakarta Sans", "DM Sans", Georgia, serif',
  },
  circleName: {
    color: '#1a275e',
    fontFamily: '"Plus Jakarta Sans", "DM Sans", Georgia, serif',
  },
  eventName: {
    color: '#101d5c',
    fontFamily: '"Plus Jakarta Sans", "DM Sans", Georgia, serif',
  },
  groupLabel: {
    color: '#1a275e',
    fontFamily: '"Plus Jakarta Sans", "DM Sans", Georgia, serif',
  },
  positionLabel: {
    color: '#991b1b',
    fontFamily: '"Plus Jakarta Sans", "DM Sans", Georgia, serif',
  },
  slNo: {
    color: '#142159',
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
  date: {
    color: '#142159',
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
};

function isBoxKey(key: StudentCertFieldKey): key is BoxFieldKey {
  return key === 'qrBox' || key === 'photoBox';
}

function clamp(v: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, v)) * 10000) / 10000;
}

export function CertificateLayoutEditor({
  initialLayout,
  previewEntry,
  options,
  actorUid,
  onSaved,
  onClose,
}: {
  initialLayout: StudentCertificateLayout;
  previewEntry: CertificateEntry;
  options: CertificateDesignOptions;
  actorUid?: string;
  onSaved: (layout: StudentCertificateLayout, savedToCloud: boolean) => void;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<StudentCertificateLayout>(() =>
    normalizeStudentCertLayout(initialLayout)
  );
  const [selected, setSelected] = useState<StudentCertFieldKey>('studentName');
  const [bgOpacity, setBgOpacity] = useState<number>(60);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [testingPdf, setTestingPdf] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [stageWidth, setStageWidth] = useState<number>(960);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragMode | null>(null);

  const certNo = useMemo(() => buildUniqueCertificateNumber(previewEntry, false), [previewEntry]);
  const verifyUrl = useMemo(
    () => buildCertificateVerifyUrl(certNo, options.verifyBaseUrl),
    [certNo, options.verifyBaseUrl]
  );

  const fieldTexts = useMemo<Record<TextFieldKey, string>>(
    () => ({
      studentName: previewEntry.studentName || 'Aarav Mondal',
      schoolName: cleanSchoolForBlank(previewEntry.schoolName) || 'Chandpara F.P.',
      circleName: cleanCircleForBlank(previewEntry.circleName || previewEntry.panchayatName) || 'CHANDPARA',
      eventName: previewEntry.eventName || '100m Run',
      groupLabel: previewEntry.groupLabel || `Group ${previewEntry.groupCode} (${previewEntry.gender})`,
      positionLabel: `${previewEntry.place} Place`,
      slNo: buildCompactSerial(previewEntry, certNo),
      date: (previewEntry.issueDate || options.eventDate || '24/12/2026').trim(),
    }),
    [previewEntry, certNo, options.eventDate]
  );

  const isDirty = useMemo(
    () =>
      JSON.stringify(normalizeStudentCertLayout(draft)) !==
      JSON.stringify(normalizeStudentCertLayout(initialLayout)),
    [draft, initialLayout]
  );

  const isCustom = useMemo(() => isCustomStudentCertLayout(draft), [draft]);

  // Measure rendered stage width so font sizes scale 1:1 with the 1600x1200 export canvas
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 120) setStageWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Generate QR preview matching the exact exported QR box
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(verifyUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#14182e', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Ignore preview QR error
      });
    return () => {
      active = false;
    };
  }, [verifyUrl]);

  const nudgeSelected = useCallback(
    (dxNorm: number, dyNorm: number) => {
      setDraft((prev) => {
        if (isBoxKey(selected)) {
          const box = prev[selected];
          return {
            ...prev,
            [selected]: {
              ...box,
              x: clamp(box.x + dxNorm, 0, 1 - box.w),
              y: clamp(box.y + dyNorm, 0, 1 - box.h),
            },
          };
        }
        const tf = prev[selected];
        const width = tf.x2 - tf.x1;
        const nextX1 = clamp(tf.x1 + dxNorm, 0, 1 - width);
        const nextX2 = clamp(nextX1 + width, nextX1 + 0.04, 1);
        const nextY = clamp(tf.lineY + dyNorm, 0.04, 0.98);
        return {
          ...prev,
          [selected]: {
            ...tf,
            x1: nextX1,
            x2: nextX2,
            lineY: nextY,
          },
        };
      });
    },
    [selected]
  );

  // Keyboard arrow key nudging (hold Shift for larger steps)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;

      if (e.key === 'Escape') {
        onClose();
        return;
      }

      const stepPx = e.shiftKey ? 8 : 2;
      const dx = stepPx / CERT_WIDTH;
      const dy = stepPx / CERT_HEIGHT;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeSelected(-dx, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeSelected(dx, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nudgeSelected(0, -dy);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        nudgeSelected(0, dy);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nudgeSelected, onClose]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;

    setDraft((prev) => {
      if (drag.kind === 'move-box') {
        return {
          ...prev,
          [drag.key]: {
            ...drag.orig,
            x: clamp(drag.orig.x + dx, 0, 1 - drag.orig.w),
            y: clamp(drag.orig.y + dy, 0, 1 - drag.orig.h),
          },
        };
      }
      if (drag.kind === 'resize-box') {
        const w = clamp(drag.orig.w + dx, 0.04, Math.min(0.35, 1 - drag.orig.x));
        const h = clamp(drag.orig.h + dy, 0.05, Math.min(0.42, 1 - drag.orig.y));
        return {
          ...prev,
          [drag.key]: { ...drag.orig, w, h },
        };
      }
      if (drag.kind === 'move-text') {
        const width = drag.orig.x2 - drag.orig.x1;
        const x1 = clamp(drag.orig.x1 + dx, 0, 1 - width);
        const x2 = clamp(x1 + width, x1 + 0.04, 1);
        const lineY = clamp(drag.orig.lineY + dy, 0.04, 0.98);
        return {
          ...prev,
          [drag.key]: { ...drag.orig, x1, x2, lineY },
        };
      }
      // resize-text (drag right edge handle to change width)
      const x2 = clamp(drag.orig.x2 + dx, Math.min(1, drag.orig.x1 + 0.05), 1);
      return {
        ...prev,
        [drag.key]: { ...drag.orig, x2 },
      };
    });
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    dragRef.current = null;
  };

  const startDrag = (e: React.PointerEvent<HTMLElement>, mode: DragMode, fieldKey: StudentCertFieldKey) => {
    e.stopPropagation();
    e.preventDefault();
    setSelected(fieldKey);
    dragRef.current = mode;
    try {
      stageRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const adjustFontSize = (delta: number) => {
    if (isBoxKey(selected)) return;
    setDraft((prev) => ({
      ...prev,
      [selected]: {
        ...prev[selected],
        fontSize: Math.min(60, Math.max(10, prev[selected].fontSize + delta)),
      },
    }));
  };

  const handleResetField = () => {
    setDraft((prev) => ({
      ...prev,
      [selected]: isBoxKey(selected)
        ? { ...DEFAULT_STUDENT_CERT_LAYOUT[selected] }
        : { ...DEFAULT_STUDENT_CERT_LAYOUT[selected] },
    }));
  };

  const handleResetAll = () => {
    setDraft(normalizeStudentCertLayout(DEFAULT_STUDENT_CERT_LAYOUT));
    showToast({ title: 'Reset to Defaults', message: 'Click "Save Layout Once" to keep defaults.' });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const result = await persistStudentCertLayout(draft, actorUid);
      onSaved(result.layout, result.savedToCloud);
      showToast({
        title: result.savedToCloud ? 'Layout Saved Once (Cloud + Browser)' : 'Layout Saved in This Browser',
        message: result.savedToCloud
          ? 'All future Preprinted & Full certificate downloads will use these exact positions.'
          : 'Positions saved locally on this device (sign in as Admin to sync across all devices).',
        variant: result.savedToCloud ? 'success' : 'warning',
      });
      onClose();
    } catch (err) {
      showToast({
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save layout.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = async () => {
    setTestingPdf(true);
    try {
      await generateSingleCertificatePdf(previewEntry, {
        ...options,
        printMode: 'preprinted',
        blankMode: false,
        layout: normalizeStudentCertLayout(draft),
      });
      showToast({
        title: 'Test Preprinted PDF Ready',
        message: 'Print on plain paper first or hold up against preprinted stock to verify fit.',
      });
    } finally {
      setTestingPdf(false);
    }
  };

  const scale = stageWidth / CERT_WIDTH;
  const selectedLabel =
    [...STUDENT_CERT_TEXT_FIELDS, ...STUDENT_CERT_BOX_FIELDS].find((f) => f.key === selected)?.label ??
    selected;

  const selectedText = !isBoxKey(selected) ? draft[selected] : null;
  const selectedBox = isBoxKey(selected) ? draft[selected] : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust Student Certificate Preprinted Layout"
    >
      <div className="w-full max-w-[1320px] max-h-[96vh] bg-white rounded-2xl border border-line shadow-2xl flex flex-col overflow-hidden">
        {/* Header Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-line bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-lg bg-saffron text-white flex items-center justify-center shrink-0">
              <Move className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-ochre-deep truncate">
                  Manual Certificate Adjustment (Drag &amp; Drop Like Word)
                </h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                    isDirty
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : isCustom
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-slate-100 text-slate-700 border border-slate-300'
                  }`}
                >
                  {isDirty ? 'Unsaved changes' : isCustom ? 'Custom layout active' : 'Default layout'}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted truncate">
                Adjust once for your preprinted sheet. All single, batch &amp; digital PDFs will follow these exact positions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={testingPdf || saving}
              onClick={() => void handleTestPrint()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line bg-white hover:bg-saffron-soft text-ochre-deep text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="size-3.5 text-saffron" />
              {testingPdf ? 'Generating...' : 'Test Print Preprinted'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-saffron hover:bg-saffron-hover text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Save className="size-3.5" />
              {saving ? 'Saving...' : 'Save Layout Once'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-line bg-white hover:bg-red-50 hover:text-red-700 text-ink-muted cursor-pointer"
              aria-label="Close layout editor"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Word-Style Ribbon Toolbar */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-line bg-white flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0 text-xs">
          {/* Selected Field Picker */}
          <div className="flex items-center gap-2">
            <label htmlFor="cert-field-picker" className="text-[11px] font-bold text-ink-muted uppercase">
              Field:
            </label>
            <select
              id="cert-field-picker"
              value={selected}
              onChange={(e) => setSelected(e.target.value as StudentCertFieldKey)}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-surface font-bold text-ochre-deep text-xs"
            >
              <optgroup label="Text Fields">
                {STUDENT_CERT_TEXT_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Image Boxes">
                {STUDENT_CERT_BOX_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Font Size (Text fields only) */}
          {selectedText ? (
            <div className="flex items-center gap-1 border-l border-line pl-3">
              <span className="text-[11px] font-semibold text-ink-muted mr-1">Size:</span>
              <button
                type="button"
                onClick={() => adjustFontSize(-1)}
                className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
                title="Decrease font size"
              >
                <Minus className="size-3" />
              </button>
              <span className="w-11 text-center font-mono font-bold text-ochre-deep">
                {selectedText.fontSize}px
              </span>
              <button
                type="button"
                onClick={() => adjustFontSize(1)}
                className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
                title="Increase font size"
              >
                <Plus className="size-3" />
              </button>
            </div>
          ) : selectedBox ? (
            <div className="flex items-center gap-2 border-l border-line pl-3 font-mono text-[11px] text-ink-muted">
              <span>W: {Math.round(selectedBox.w * 280)}mm</span>
              <span>H: {Math.round(selectedBox.h * 210)}mm</span>
            </div>
          ) : null}

          {/* Fine Nudge Buttons */}
          <div className="flex items-center gap-1 border-l border-line pl-3">
            <span className="text-[11px] font-semibold text-ink-muted mr-1">Nudge:</span>
            <button
              type="button"
              onClick={() => nudgeSelected(-2 / CERT_WIDTH, 0)}
              className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
              title="Move left (ArrowLeft)"
            >
              <ArrowLeft className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => nudgeSelected(0, -2 / CERT_HEIGHT)}
              className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
              title="Move up (ArrowUp)"
            >
              <ArrowUp className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => nudgeSelected(0, 2 / CERT_HEIGHT)}
              className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
              title="Move down (ArrowDown)"
            >
              <ArrowDown className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => nudgeSelected(2 / CERT_WIDTH, 0)}
              className="p-1.5 rounded border border-line bg-surface hover:bg-saffron-soft cursor-pointer"
              title="Move right (ArrowRight)"
            >
              <ArrowRight className="size-3" />
            </button>
          </div>

          {/* Background Guide Opacity */}
          <div className="flex items-center gap-2 border-l border-line pl-3">
            <label htmlFor="cert-bg-opacity" className="text-[11px] font-semibold text-ink-muted whitespace-nowrap">
              Template Guide: <strong className="text-ochre-deep font-mono">{bgOpacity}%</strong>
            </label>
            <input
              id="cert-bg-opacity"
              type="range"
              min={0}
              max={100}
              step={5}
              value={bgOpacity}
              onChange={(e) => setBgOpacity(Number(e.target.value))}
              className="w-24 accent-saffron cursor-pointer"
            />
          </div>

          {/* Grid & Reset */}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                showGrid
                  ? 'bg-sky-50 border-sky-400 text-sky-900'
                  : 'bg-surface border-line text-ink-muted hover:text-ochre-deep'
              }`}
            >
              <Grid className="size-3" />
              Grid
            </button>
            <button
              type="button"
              onClick={handleResetField}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-amber-50 text-ink text-[11px] font-semibold cursor-pointer"
              title={`Reset ${selectedLabel} to default`}
            >
              <Undo2 className="size-3" />
              Reset Field
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-red-50 hover:text-red-700 text-ink text-[11px] font-semibold cursor-pointer"
              title="Reset every box and text field to original defaults"
            >
              <RotateCcw className="size-3" />
              Reset All
            </button>
          </div>
        </div>

        {/* Interactive 4:3 Certificate Desk Stage */}
        <div className="flex-1 overflow-auto bg-slate-200/80 p-3 sm:p-6 flex items-start justify-center">
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative w-full max-w-[1000px] aspect-[4/3] bg-white shadow-xl border border-slate-400 select-none touch-none overflow-hidden shrink-0"
          >
            {/* Background Official Certificate Template (Adjustable Opacity) */}
            <img
              src={OFFICIAL_CERT_TEMPLATE_URL}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill pointer-events-none"
              style={{ opacity: bgOpacity / 100 }}
            />

            {/* Optional subtle alignment grid */}
            {showGrid && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(37,99,235,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.12) 1px, transparent 1px)',
                  backgroundSize: '5% 5%',
                }}
              />
            )}

            {/* Draggable & Resizable QR Box (Left) */}
            {(() => {
              const box = draft.qrBox;
              const isSel = selected === 'qrBox';
              return (
                <div
                  onPointerDown={(e) =>
                    startDrag(e, { kind: 'move-box', key: 'qrBox', startX: e.clientX, startY: e.clientY, orig: { ...box } }, 'qrBox')
                  }
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.w * 100}%`,
                    height: `${box.h * 100}%`,
                  }}
                  className={`absolute cursor-move bg-white/95 flex flex-col items-center justify-between p-[4px] ${
                    isSel
                      ? 'ring-2 ring-blue-600 shadow-lg z-30'
                      : 'ring-1 ring-dashed ring-blue-500/60 hover:ring-blue-600 z-10'
                  }`}
                >
                  {isSel && (
                    <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold whitespace-nowrap pointer-events-none">
                      QR Code (Left)
                    </span>
                  )}
                  <div className="flex-1 w-full flex items-center justify-center overflow-hidden min-h-0">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt="QR preview" draggable={false} className="max-w-full max-h-full object-contain pointer-events-none" />
                    ) : (
                      <div className="size-10 border border-slate-400 bg-slate-100 text-[8px] flex items-center justify-center font-mono">
                        QR
                      </div>
                    )}
                  </div>
                  <div className="w-full text-center leading-none pt-0.5 pointer-events-none overflow-hidden">
                    <div
                      className="font-bold text-[#7c2d12] whitespace-nowrap"
                      style={{ fontSize: `${Math.max(5.5, 10.5 * scale)}px` }}
                    >
                      SCAN TO VERIFY
                    </div>
                    <div
                      className="font-mono font-bold text-[#142159] truncate"
                      style={{ fontSize: `${Math.max(5, 8.5 * scale)}px` }}
                    >
                      {certNo}
                    </div>
                  </div>

                  {/* Corner resize handle */}
                  <div
                    onPointerDown={(e) =>
                      startDrag(
                        e,
                        { kind: 'resize-box', key: 'qrBox', startX: e.clientX, startY: e.clientY, orig: { ...box } },
                        'qrBox'
                      )
                    }
                    className="absolute -bottom-1.5 -right-1.5 size-4 rounded-sm bg-blue-600 border-2 border-white shadow cursor-nwse-resize z-40"
                    title="Drag corner to resize QR box"
                  />
                </div>
              );
            })()}

            {/* Draggable & Resizable Student Photo Box (Right) */}
            {(() => {
              const box = draft.photoBox;
              const isSel = selected === 'photoBox';
              return (
                <div
                  onPointerDown={(e) =>
                    startDrag(
                      e,
                      { kind: 'move-box', key: 'photoBox', startX: e.clientX, startY: e.clientY, orig: { ...box } },
                      'photoBox'
                    )
                  }
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.w * 100}%`,
                    height: `${box.h * 100}%`,
                  }}
                  className={`absolute cursor-move bg-amber-50/80 flex items-center justify-center overflow-visible ${
                    isSel
                      ? 'ring-2 ring-blue-600 shadow-lg z-30'
                      : 'ring-1 ring-dashed ring-blue-500/60 hover:ring-blue-600 z-10'
                  }`}
                >
                  {isSel && (
                    <span className="absolute -top-5 right-0 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold whitespace-nowrap pointer-events-none">
                      Student Photo (Right)
                    </span>
                  )}
                  <div className="w-full h-full overflow-hidden flex flex-col items-center justify-center pointer-events-none p-[3px]">
                    {previewEntry.photoDataUrl ? (
                      <img
                        src={previewEntry.photoDataUrl}
                        alt={previewEntry.studentName}
                        draggable={false}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#faf6ee] border border-dashed border-[#c8b08a] flex flex-col items-center justify-center text-[#7c654b]">
                        <User className="size-7 opacity-60" />
                        <span className="text-[9px] font-bold mt-1">PHOTO</span>
                      </div>
                    )}
                  </div>

                  {/* Corner resize handle */}
                  <div
                    onPointerDown={(e) =>
                      startDrag(
                        e,
                        { kind: 'resize-box', key: 'photoBox', startX: e.clientX, startY: e.clientY, orig: { ...box } },
                        'photoBox'
                      )
                    }
                    className="absolute -bottom-1.5 -right-1.5 size-4 rounded-sm bg-blue-600 border-2 border-white shadow cursor-nwse-resize z-40"
                    title="Drag corner to resize Photo box"
                  />
                </div>
              );
            })()}

            {/* Draggable & Width-Resizable Text Fields */}
            {STUDENT_CERT_TEXT_FIELDS.map(({ key, label }) => {
              const tKey = key as TextFieldKey;
              const field = draft[tKey];
              const isSel = selected === tKey;
              const meta = TEXT_FIELD_STYLE[tKey];
              const scaledFont = Math.max(8, field.fontSize * scale);
              const baselinePadPx = Math.max(2, 8 * scale);

              return (
                <div
                  key={tKey}
                  onPointerDown={(e) =>
                    startDrag(
                      e,
                      { kind: 'move-text', key: tKey, startX: e.clientX, startY: e.clientY, orig: { ...field } },
                      tKey
                    )
                  }
                  style={{
                    left: `${field.x1 * 100}%`,
                    width: `${(field.x2 - field.x1) * 100}%`,
                    top: `${field.lineY * 100}%`,
                    transform: 'translateY(-100%)',
                    paddingBottom: `${baselinePadPx}px`,
                  }}
                  className={`absolute cursor-move flex items-end justify-center leading-none ${
                    isSel
                      ? 'bg-blue-500/12 outline-2 outline-blue-600 border-b-2 border-b-rose-600 z-30'
                      : 'bg-white/25 hover:bg-blue-500/10 outline-1 outline-dashed outline-blue-500/60 hover:outline-blue-600 z-20'
                  }`}
                >
                  {isSel && (
                    <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold whitespace-nowrap pointer-events-none shadow-xs">
                      {label} · {field.fontSize}px
                    </span>
                  )}

                  <span
                    className="w-full text-center font-bold whitespace-nowrap overflow-hidden text-ellipsis pointer-events-none px-1"
                    style={{
                      color: meta.color,
                      fontFamily: meta.fontFamily,
                      fontSize: `${scaledFont}px`,
                      lineHeight: 1.05,
                    }}
                  >
                    {fieldTexts[tKey]}
                  </span>

                  {/* Right edge width resize handle (like a Word text box) */}
                  <div
                    onPointerDown={(e) =>
                      startDrag(
                        e,
                        { kind: 'resize-text', key: tKey, startX: e.clientX, startY: e.clientY, orig: { ...field } },
                        tKey
                      )
                    }
                    className={`absolute right-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-5 rounded-xs border border-white shadow cursor-ew-resize z-40 ${
                      isSel ? 'bg-blue-600' : 'bg-blue-500/70 opacity-70 hover:opacity-100'
                    }`}
                    title={`Drag to resize ${label} width`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Helper Bar */}
        <div className="px-4 sm:px-5 py-2 border-t border-line bg-surface flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted shrink-0">
          <span>
            <strong className="text-ochre-deep">Selected:</strong> {selectedLabel} · Drag any box to move · Drag blue handle to resize · Use <strong className="text-ochre-deep">Arrow keys</strong> to nudge (hold <strong className="text-ochre-deep">Shift</strong> for bigger step).
          </span>
          <span className="font-mono text-[10px]">
            {isBoxKey(selected)
              ? `X: ${(draft[selected].x * 100).toFixed(1)}% · Y: ${(draft[selected].y * 100).toFixed(1)}%`
              : `X: ${(draft[selected].x1 * 100).toFixed(1)}%–${(draft[selected].x2 * 100).toFixed(1)}% · Line Y: ${(draft[selected].lineY * 100).toFixed(1)}%`}
          </span>
        </div>
      </div>
    </div>
  );
}
