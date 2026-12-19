import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  Palette,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { db } from '../lib/firebase';
import { BengaliCouponClearHistoryModal } from '../components/admin/BengaliCouponClearHistoryModal';
import {
  BENGALI_COUPON_THEMES,
  BENGALI_COUPON_TYPE_LIST,
  buildCouponVerifyUrl,
  COUPON_COLOR_PRESETS,
  DEFAULT_BENGALI_COUPON_DATE,
  DEFAULT_BENGALI_COUPON_VENUE,
  DEFAULT_COUPON_COLORS,
  formatCouponCode,
  generateBengaliFoodCoupons12x18Pdf,
  renderBengaliCouponDataUrl,
  resolveCouponColorTheme,
  type BengaliGeneratedCouponItem,
} from '../lib/bengaliFoodCoupons';
import type { AppRoute, BengaliFoodCouponType } from '../types/sports';

const PER_SHEET_12X18 = 25; // 5 cols × 5 rows = 25 coupons per 18×12 in landscape sheet

interface RenderedCouponCard extends BengaliGeneratedCouponItem {
  imgUrl: string;
  bgHex: string;
}

export function CouponSheet12x18Page({
  onNavigate,
}: {
  onNavigate?: (route: AppRoute) => void;
}) {
  const { user, isAdmin, isSiOfficial, hasAdminConsoleAccess } = useFirebase();
  const { showToast } = useToast();

  const [validDateBn, setValidDateBn] = useState(DEFAULT_BENGALI_COUPON_DATE);
  const [yearTag, setYearTag] = useState('26');
  const [registerInDb, setRegisterInDb] = useState(true);

  const [configs, setConfigs] = useState<
    Record<BengaliFoodCouponType, { qty: number; startSl: number; colorHex: string }>
  >({
    lunch_dine_in: { qty: 25, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.lunch_dine_in },
    lunch_parcel: { qty: 0, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.lunch_parcel },
    tiffin: { qty: 0, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.tiffin },
  });

  const [previewCards, setPreviewCards] = useState<RenderedCouponCard[]>([]);
  const [buildingSheets, setBuildingSheets] = useState(false);
  const [buildProgress, setBuildProgress] = useState({ done: 0, total: 0 });
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfProgressText, setPdfProgressText] = useState('');
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const buildItemsList = useCallback((): BengaliGeneratedCouponItem[] => {
    const cleanDate = (validDateBn.trim() || DEFAULT_BENGALI_COUPON_DATE).slice(0, 40);
    const cleanYear = yearTag.replace(/[^A-Za-z0-9]/g, '').slice(0, 4) || '26';
    const batchId = `S12X18-${Date.now().toString(36).toUpperCase()}`;
    const list: BengaliGeneratedCouponItem[] = [];

    for (const spec of BENGALI_COUPON_TYPE_LIST) {
      const cfg = configs[spec.type];
      const qty = Math.min(500, Math.max(0, Math.floor(cfg.qty || 0)));
      const start = Math.max(1, Math.floor(cfg.startSl || 1));
      for (let i = 0; i < qty; i++) {
        const slNo = start + i;
        const couponCode = formatCouponCode(spec.type, slNo, cleanYear);
        list.push({
          couponCode,
          couponType: spec.type,
          typeLabelBn: spec.labelBn,
          slNo,
          batchId,
          validDateBn: cleanDate,
          venueBn: DEFAULT_BENGALI_COUPON_VENUE,
          verifyUrl: buildCouponVerifyUrl(couponCode),
          colorHex: cfg.colorHex,
        });
      }
    }
    return list;
  }, [configs, validDateBn, yearTag]);

  const totalCoupons = useMemo(
    () =>
      BENGALI_COUPON_TYPE_LIST.reduce((sum, s) => sum + Math.max(0, Math.floor(configs[s.type].qty || 0)), 0),
    [configs]
  );

  const totalSheets = totalCoupons > 0 ? Math.ceil(totalCoupons / PER_SHEET_12X18) : 0;

  const sheets = useMemo(() => {
    const groups: RenderedCouponCard[][] = [];
    for (let i = 0; i < previewCards.length; i += PER_SHEET_12X18) {
      groups.push(previewCards.slice(i, i + PER_SHEET_12X18));
    }
    return groups;
  }, [previewCards]);

  const handleBuildSheets = useCallback(async () => {
    const items = buildItemsList();
    if (items.length === 0) {
      setStatusNotice({ kind: 'error', message: 'Set at least 1 coupon quantity to render 12×18 sheets.' });
      return;
    }

    setBuildingSheets(true);
    setStatusNotice(null);
    setBuildProgress({ done: 0, total: items.length });

    try {
      const rendered: RenderedCouponCard[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const theme = resolveCouponColorTheme(item.couponType, item.colorHex);
        const imgUrl = await renderBengaliCouponDataUrl(item, {
          scale: 0.78,
          quality: 0.85,
          colorHex: theme.primaryHex,
        });
        rendered.push({ ...item, imgUrl, bgHex: theme.primaryLightHex });
        setBuildProgress({ done: i + 1, total: items.length });
        if ((i + 1) % 5 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      setPreviewCards(rendered);
      setStatusNotice({
        kind: 'success',
        message: `Rendered ${rendered.length} coupons across ${Math.ceil(rendered.length / PER_SHEET_12X18)} sheet(s) (18×12 in landscape · 5×5 grid · 3.5×2.3 in each).`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to build 12×18 preview sheets.',
      });
    } finally {
      setBuildingSheets(false);
    }
  }, [buildItemsList]);

  // Auto-generate initial 1 sheet (25 coupons) on mount so user immediately sees exact 12×18 5×5 layout
  useEffect(() => {
    void handleBuildSheets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const registerItemsInFirestore = async (items: BengaliGeneratedCouponItem[]) => {
    if (!user || (!isAdmin && !isSiOfficial)) {
      throw new Error('Sign in as District Admin or DPSC Official to register verifiable QR codes in the database.');
    }
    const chunkSize = 300;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, 'foodCoupons', item.couponCode), {
          couponCode: item.couponCode,
          couponType: item.couponType,
          typeLabelBn: item.typeLabelBn.slice(0, 80),
          slNo: item.slNo,
          batchId: item.batchId.slice(0, 60),
          validDateBn: item.validDateBn.slice(0, 40),
          venueBn: item.venueBn.slice(0, 140),
          status: 'unused',
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  };

  const handlePrintSheets = async () => {
    if (previewCards.length === 0) {
      setStatusNotice({ kind: 'error', message: 'Render at least one 12×18 sheet first.' });
      return;
    }
    setStatusNotice(null);
    if (registerInDb && hasAdminConsoleAccess) {
      try {
        await registerItemsInFirestore(previewCards);
        showToast({
          variant: 'success',
          title: 'QR Codes Registered & Print Ready',
          message: `${previewCards.length} unique coupons saved to database. Opening 18×12" print dialog.`,
        });
      } catch (err) {
        const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
        const rawMsg = err instanceof Error ? err.message : 'Database save failed.';
        const msg =
          errCode === 'permission-denied' || /permission/i.test(rawMsg)
            ? 'Some serial numbers already exist in the database. Use "Clear History" or change Start Serial (SL) before printing with DB registration.'
            : rawMsg;
        setStatusNotice({ kind: 'error', message: msg });
        return;
      }
    }
    window.print();
  };

  const handleDownload12x18Pdf = async () => {
    const items = buildItemsList();
    if (items.length === 0) {
      setStatusNotice({ kind: 'error', message: 'Set at least 1 coupon quantity to export PDF.' });
      return;
    }

    setDownloadingPdf(true);
    setStatusNotice(null);
    try {
      if (registerInDb) {
        setPdfProgressText(`Saving ${items.length} verifiable QR codes to database...`);
        await registerItemsInFirestore(items);
      }

      const typeTag = BENGALI_COUPON_TYPE_LIST.filter((s) => configs[s.type].qty > 0)
        .map((s) => s.codePrefix.replace('N24P-', ''))
        .join('-');
      const res = await generateBengaliFoodCoupons12x18Pdf(items, {
        filename: `N24P-DPSC-2026-12x18-PressSheet-${typeTag}-25perSheet-${items.length}pcs.pdf`,
        onProgress: (done, total) => setPdfProgressText(`Exporting 12×18" PDF (${done}/${total})...`),
      });

      setStatusNotice({
        kind: 'success',
        message: `Downloaded ${res.filename} (${res.pages} sheet(s) · 18×12" landscape · 5×5 · 3.5×2.3" per coupon).`,
      });
      showToast({
        variant: 'success',
        title: '12×18" PDF Exported',
        message: `${items.length} coupons across ${res.pages} press-ready 12×18" sheet(s).`,
      });
    } catch (err) {
      const errCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
      const rawMsg = err instanceof Error ? err.message : 'Unable to export 12×18" PDF.';
      const msg =
        errCode === 'permission-denied' || /permission/i.test(rawMsg)
          ? 'One or more serial numbers already exist in database. Use "Clear History" or increase Start SL, or uncheck database registration to reprint.'
          : rawMsg;
      setStatusNotice({ kind: 'error', message: msg });
      showToast({ variant: 'error', title: 'PDF Export Failed', message: msg, durationMs: 7000 });
    } finally {
      setDownloadingPdf(false);
      setPdfProgressText('');
    }
  };

  const updateType = (
    type: BengaliFoodCouponType,
    patch: Partial<{ qty: number; startSl: number; colorHex: string }>
  ) => {
    setConfigs((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        ...(patch.qty !== undefined ? { qty: Math.min(500, Math.max(0, Math.floor(patch.qty || 0))) } : {}),
        ...(patch.startSl !== undefined ? { startSl: Math.max(1, Math.floor(patch.startSl || 1)) } : {}),
        ...(patch.colorHex !== undefined ? { colorHex: patch.colorHex } : {}),
      },
    }));
  };

  return (
    <div className="min-h-screen bg-canvas">
      {/* Page-scoped @page rule: 18in × 12in landscape with zero browser print margins */}
      <style>{`
        @media print {
          @page {
            size: 18in 12in;
            margin: 0;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .sheet-12x18-viewport {
            padding: 0 !important;
            margin: 0 !important;
            gap: 0 !important;
            display: block !important;
            overflow: visible !important;
          }
          .sheet-12x18-page-block {
            break-after: page;
            page-break-after: always;
            margin: 0 !important;
            padding: 0 !important;
          }
          .sheet-12x18-page-block:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          .sheet-12x18-scale-wrapper {
            transform: none !important;
            width: 18in !important;
            height: 12in !important;
            margin: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
          }
          .coupon-sheet-12x18 {
            width: 18in !important;
            height: 12in !important;
            padding: 0.25in !important;
            border: none !important;
            box-shadow: none !important;
          }
        }
      `}</style>

      {/* Controls Header (hidden when printing) */}
      <div className="no-print mx-auto max-w-[1400px] px-4 sm:px-6 pt-6 pb-4 space-y-4">
        <div className="bg-white border border-line rounded-xl p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <button
                  type="button"
                  onClick={() => (onNavigate ? onNavigate('admin') : (window.location.hash = 'admin'))}
                  className="inline-flex items-center gap-1 font-semibold text-ochre-deep hover:text-saffron cursor-pointer"
                >
                  <ArrowLeft className="size-3.5" />
                  Back to Admin Console
                </button>
                <span aria-hidden="true">·</span>
                <span>Press Spec: 18&quot; × 12&quot; Landscape</span>
                <span aria-hidden="true">·</span>
                <span>5 × 5 Grid = 25 / Sheet</span>
                <span aria-hidden="true">·</span>
                <span>3.5&quot; × 2.3&quot; Each · 0.25&quot; Margin</span>
              </div>
              <h1 className="font-display text-2xl font-extrabold text-ochre-deep">
                12×18&quot; Bengali Food Coupon Press Sheet Generator
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasAdminConsoleAccess && (
                <button
                  type="button"
                  onClick={() => setClearModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                  Clear History
                </button>
              )}
              <button
                type="button"
                disabled={downloadingPdf || totalCoupons === 0}
                onClick={() => void handleDownload12x18Pdf()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-ochre-deep/30 bg-surface text-xs font-bold text-ochre-deep hover:bg-amber-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {downloadingPdf ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                {downloadingPdf ? pdfProgressText || 'Exporting...' : 'Download 12×18" PDF'}
              </button>
              <button
                type="button"
                disabled={buildingSheets || previewCards.length === 0}
                onClick={() => void handlePrintSheets()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7A1618] text-white text-xs font-bold hover:bg-[#5E1113] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="size-3.5" />
                Print 12×18&quot; Sheets ({sheets.length})
              </button>
            </div>
          </div>

          {/* 3 Bengali Coupon Types: Quantity, Start SL, and Color Selector */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {BENGALI_COUPON_TYPE_LIST.map((spec) => {
              const cfg = configs[spec.type];
              return (
                <div key={spec.type} className="rounded-xl border border-line bg-surface p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-3 rounded-sm shrink-0 border border-black/15"
                        style={{ backgroundColor: cfg.colorHex }}
                      />
                      <span className="text-xs font-extrabold text-ochre-deep truncate">
                        {spec.orderNumberBn}) {spec.labelBn}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-ink-muted shrink-0">{spec.codePrefix}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">Qty (25 = 1 sheet)</label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        step={1}
                        value={cfg.qty}
                        onChange={(e) => updateType(spec.type, { qty: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">Start Serial (SL)</label>
                      <input
                        type="number"
                        min={1}
                        max={99999}
                        value={cfg.startSl}
                        onChange={(e) => updateType(spec.type, { startSl: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Color Swatches + Custom Color Picker */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Palette className="size-3.5 text-ink-muted shrink-0" />
                    {COUPON_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={`${preset.label} (${preset.labelBn})`}
                        onClick={() => updateType(spec.type, { colorHex: preset.primaryHex })}
                        className={`size-5 rounded-full cursor-pointer transition-transform ${
                          cfg.colorHex.toUpperCase() === preset.primaryHex.toUpperCase()
                            ? 'ring-2 ring-offset-1 ring-ochre-deep scale-110'
                            : 'hover:scale-105 opacity-85'
                        }`}
                        style={{ backgroundColor: preset.primaryHex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={cfg.colorHex}
                      onChange={(e) => updateType(spec.type, { colorHex: e.target.value.toUpperCase() })}
                      title="Choose custom coupon color"
                      className="size-5 rounded cursor-pointer border border-line bg-transparent p-0"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Date, Year Tag, DB Register & Refresh Preview Row */}
          <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-line">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-bold text-ochre-deep mb-1">তারিখ (Date)</label>
                <input
                  type="text"
                  value={validDateBn}
                  onChange={(e) => setValidDateBn(e.target.value)}
                  className="w-36 px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ochre-deep mb-1">Year Tag</label>
                <input
                  type="text"
                  maxLength={4}
                  value={yearTag}
                  onChange={(e) => setYearTag(e.target.value)}
                  className="w-16 px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-xs font-bold"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-ink pb-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={registerInDb}
                  onChange={(e) => setRegisterInDb(e.target.checked)}
                  className="size-4 accent-[#7A1618]"
                />
                <span>Save QR codes to database on Print/PDF</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {totalCoupons} pcs · {totalSheets} sheet{totalSheets === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                disabled={buildingSheets || totalCoupons === 0}
                onClick={() => void handleBuildSheets()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {buildingSheets ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                {buildingSheets
                  ? `Updating (${buildProgress.done}/${buildProgress.total})`
                  : 'Update Sheet Preview'}
              </button>
            </div>
          </div>

          {statusNotice && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                statusNotice.kind === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {statusNotice.kind === 'success' ? (
                <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <QrCode className="size-4 text-red-700 shrink-0 mt-0.5" />
              )}
              <span>{statusNotice.message}</span>
            </div>
          )}
        </div>
      </div>

      {/* Exact 18×12 in Landscape Press Sheets (5×5 Grid · 3.5×2.3 in Coupons · 0.25 in Margin) */}
      <div className="sheet-12x18-viewport w-full px-4 pb-12 overflow-x-auto">
        {sheets.length === 0 && !buildingSheets && (
          <div className="no-print py-16 text-center text-sm text-ink-muted">
            Set quantities above and click <strong>Update Sheet Preview</strong> to render 12×18&quot; press sheets.
          </div>
        )}

        <div className="w-fit mx-auto flex flex-col gap-6 print:block print:w-auto print:m-0">
        {sheets.map((sheetCards, sheetIdx) => (
          <div key={sheetIdx} className="sheet-12x18-page-block space-y-1.5 print:space-y-0">
            <p className="no-print text-xs font-mono font-semibold text-ink-muted">
              Sheet {sheetIdx + 1} of {sheets.length} · 18&quot; × 12&quot; Landscape · {sheetCards.length} / 25 Coupons · 0.25&quot; outer margin · 3.5&quot; × 2.3&quot; each
            </p>
            <div
              className="sheet-12x18-scale-wrapper bg-white shadow-lg border border-line print:border-0"
              style={{
                width: '18in',
                height: '12in',
              }}
            >
              <div
                className="coupon-sheet-12x18 bg-white box-border"
                style={{
                  width: '18in',
                  height: '12in',
                  padding: '0.25in',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 3.5in)',
                  gridTemplateRows: 'repeat(5, 2.3in)',
                }}
              >
                {Array.from({ length: PER_SHEET_12X18 }).map((_, slotIdx) => {
                  const card = sheetCards[slotIdx];
                  if (!card) {
                    return (
                      <div
                        key={`empty-${slotIdx}`}
                        className="box-border border border-dashed border-[#c9bfb2] flex items-center justify-center text-[9pt] text-neutral-300 no-print"
                        style={{ width: '3.5in', height: '2.3in' }}
                      >
                        Empty Slot
                      </div>
                    );
                  }
                  return (
                    <div
                      key={card.couponCode}
                      className="box-border flex items-center justify-center overflow-hidden"
                      style={{
                        width: '3.5in',
                        height: '2.3in',
                        padding: '0.03in',
                        border: '1px dashed #a89c90',
                        backgroundColor: card.bgHex,
                      }}
                    >
                      <img
                        src={card.imgUrl}
                        alt={`${card.typeLabelBn} ${card.couponCode}`}
                        referrerPolicy="no-referrer"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          display: 'block',
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
        </div>
      </div>

      <BengaliCouponClearHistoryModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        onCleared={(deletedCount, scope) => {
          const scopeLabel = scope === 'all' ? 'All coupon types' : BENGALI_COUPON_THEMES[scope].labelBn;
          setStatusNotice({
            kind: 'success',
            message: `Cleared ${deletedCount} coupon record(s) (${scopeLabel}). You can now generate fresh coupons starting from SL 0001.`,
          });
          showToast({
            variant: 'success',
            title: 'Coupon History Cleared',
            message: `Deleted ${deletedCount} record(s) from database.`,
          });
        }}
      />
    </div>
  );
}
