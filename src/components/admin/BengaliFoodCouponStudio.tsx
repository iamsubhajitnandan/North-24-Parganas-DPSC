import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Palette,
  Printer,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db } from '../../lib/firebase';
import { BengaliCouponClearHistoryModal } from './BengaliCouponClearHistoryModal';
import {
  BENGALI_COUPON_THEMES,
  BENGALI_COUPON_TYPE_LIST,
  buildCouponVerifyUrl,
  clampBengaliCouponsPerPage,
  computeBengaliCouponGrid,
  COUPON_COLOR_PRESETS,
  DEFAULT_BENGALI_COUPON_DATE,
  DEFAULT_BENGALI_COUPON_VENUE,
  DEFAULT_COUPON_COLORS,
  downloadBengaliCouponsCsv,
  formatCouponCode,
  generateBengaliFoodCoupons12x18Pdf,
  generateBengaliFoodCouponsPdf,
  MAX_BENGALI_COUPONS_PER_PAGE,
  MIN_BENGALI_COUPONS_PER_PAGE,
  renderBengaliCouponDataUrl,
  resolveCouponColorTheme,
  type BengaliGeneratedCouponItem,
} from '../../lib/bengaliFoodCoupons';
import type { BengaliFoodCouponType, FoodCouponRecord } from '../../types/sports';

const PER_PAGE_PRESETS = [10, 15, 20, 25, 30, 40, 50];

interface TypeConfigState {
  qty: number;
  startSl: number;
  colorHex: string;
}

export function BengaliFoodCouponStudio({
  onOpenVerifier,
}: {
  onOpenVerifier?: (code?: string) => void;
}) {
  const { user, isAdmin, isSiOfficial, hasAdminConsoleAccess } = useFirebase();
  const { showToast } = useToast();

  const [validDateBn, setValidDateBn] = useState(DEFAULT_BENGALI_COUPON_DATE);
  const [perPage, setPerPage] = useState<number>(20);
  const [registerInDb, setRegisterInDb] = useState<boolean>(true);
  const [yearTag, setYearTag] = useState<string>('26');

  const [configs, setConfigs] = useState<Record<BengaliFoodCouponType, TypeConfigState>>({
    lunch_dine_in: { qty: 20, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.lunch_dine_in },
    lunch_parcel: { qty: 20, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.lunch_parcel },
    tiffin: { qty: 20, startSl: 1, colorHex: DEFAULT_COUPON_COLORS.tiffin },
  });

  const [previewUrls, setPreviewUrls] = useState<Partial<Record<BengaliFoodCouponType, string>>>({});
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<'a4' | '12x18' | null>(null);
  const [progressText, setProgressText] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [lastBatchItems, setLastBatchItems] = useState<BengaliGeneratedCouponItem[]>([]);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  // Live audit summary (bounded getDocs, zero polling)
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditStats, setAuditStats] = useState<{
    loaded: number;
    unused: number;
    redeemed: number;
    byType: Record<BengaliFoodCouponType, { unused: number; redeemed: number }>;
  } | null>(null);

  // Quick inline verify lookup
  const [quickCode, setQuickCode] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickResult, setQuickResult] = useState<{
    found: boolean;
    code: string;
    record?: FoodCouponRecord;
  } | null>(null);

  const layout = useMemo(() => computeBengaliCouponGrid(perPage), [perPage]);

  const totalCoupons = useMemo(
    () =>
      BENGALI_COUPON_TYPE_LIST.reduce((sum, spec) => sum + Math.max(0, Math.floor(configs[spec.type].qty || 0)), 0),
    [configs]
  );

  const totalPages = totalCoupons > 0 ? Math.ceil(totalCoupons / layout.perPage) : 0;

  const colorKey = `${configs.lunch_dine_in.colorHex}|${configs.lunch_parcel.colorHex}|${configs.tiffin.colorHex}`;

  // Render live previews of all 3 color-coded Bengali coupons using the attached artwork
  useEffect(() => {
    let cancelled = false;
    const buildPreviews = async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const cleanDate = validDateBn.trim() || DEFAULT_BENGALI_COUPON_DATE;
        const cleanYear = yearTag.replace(/[^A-Za-z0-9]/g, '').slice(0, 4) || '26';
        const next: Partial<Record<BengaliFoodCouponType, string>> = {};
        for (const spec of BENGALI_COUPON_TYPE_LIST) {
          const sl = Math.max(1, Math.floor(configs[spec.type].startSl || 1));
          const colorHex = configs[spec.type].colorHex;
          const code = formatCouponCode(spec.type, sl, cleanYear);
          const url = await renderBengaliCouponDataUrl(
            {
              couponCode: code,
              couponType: spec.type,
              typeLabelBn: spec.labelBn,
              slNo: sl,
              batchId: 'PREVIEW',
              validDateBn: cleanDate,
              venueBn: DEFAULT_BENGALI_COUPON_VENUE,
              verifyUrl: buildCouponVerifyUrl(code),
              colorHex,
            },
            { scale: 0.62, quality: 0.85, colorHex }
          );
          if (cancelled) return;
          next[spec.type] = url;
        }
        if (!cancelled) {
          setPreviewUrls(next);
        }
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : 'Unable to preview Bengali coupon template.');
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };
    const timer = window.setTimeout(() => void buildPreviews(), 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Re-render preview when date, year tag, or coupon color changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validDateBn, yearTag, colorKey]);

  const loadAuditStats = useCallback(async () => {
    if (!hasAdminConsoleAccess) return;
    setAuditLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'foodCoupons'), limit(500)));
      let unused = 0;
      let redeemed = 0;
      const byType: Record<BengaliFoodCouponType, { unused: number; redeemed: number }> = {
        lunch_dine_in: { unused: 0, redeemed: 0 },
        lunch_parcel: { unused: 0, redeemed: 0 },
        tiffin: { unused: 0, redeemed: 0 },
      };
      snap.forEach((d) => {
        const data = d.data() as Partial<FoodCouponRecord>;
        const t = data.couponType;
        if (data.status === 'redeemed') {
          redeemed += 1;
          if (t && byType[t]) byType[t].redeemed += 1;
        } else {
          unused += 1;
          if (t && byType[t]) byType[t].unused += 1;
        }
      });
      setAuditStats({ loaded: snap.size, unused, redeemed, byType });
    } catch (err) {
      console.warn('Food coupon audit stats load skipped:', err);
    } finally {
      setAuditLoading(false);
    }
  }, [hasAdminConsoleAccess]);

  useEffect(() => {
    void loadAuditStats();
  }, [loadAuditStats]);

  const updateTypeField = (type: BengaliFoodCouponType, field: 'qty' | 'startSl', rawVal: number) => {
    setConfigs((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [field]: field === 'qty' ? Math.min(1000, Math.max(0, Math.floor(rawVal || 0))) : Math.max(1, Math.floor(rawVal || 1)),
      },
    }));
  };

  const updateTypeColor = (type: BengaliFoodCouponType, colorHex: string) => {
    setConfigs((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        colorHex: colorHex.toUpperCase(),
      },
    }));
  };

  const buildItemsList = () => {
    const cleanDate = (validDateBn.trim() || DEFAULT_BENGALI_COUPON_DATE).slice(0, 40);
    const cleanYear = yearTag.replace(/[^A-Za-z0-9]/g, '').slice(0, 4) || '26';
    const batchId = `FC-${Date.now().toString(36).toUpperCase()}`;
    const items: BengaliGeneratedCouponItem[] = [];

    for (const spec of BENGALI_COUPON_TYPE_LIST) {
      const cfg = configs[spec.type];
      const qty = Math.min(1000, Math.max(0, Math.floor(cfg.qty || 0)));
      const start = Math.max(1, Math.floor(cfg.startSl || 1));
      for (let i = 0; i < qty; i++) {
        const slNo = start + i;
        const couponCode = formatCouponCode(spec.type, slNo, cleanYear);
        items.push({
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
    return items;
  };

  const registerItemsInFirestore = async (items: BengaliGeneratedCouponItem[]) => {
    if (!user || (!isAdmin && !isSiOfficial)) {
      throw new Error('Sign in as District Admin or DPSC Official to register verifiable QR coupons in the database.');
    }
    const chunkSize = 300;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      setProgressText(`Registering verifiable QR codes in database (${Math.min(i + chunk.length, items.length)} / ${items.length})...`);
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
      setProgressPct(Math.round(10 + ((i + chunk.length) / items.length) * 35));
    }
  };

  const handleGenerate = async (mode: 'a4' | '12x18' = 'a4') => {
    setStatusNotice(null);
    if (totalCoupons === 0) {
      setStatusNotice({
        kind: 'error',
        message: 'কমপক্ষে একটি কুপনের সংখ্যা (Quantity) ১ বা তার বেশি দিন। (Set at least 1 coupon quantity to generate.)',
      });
      return;
    }

    const items = buildItemsList();
    const colorOverrides: Record<BengaliFoodCouponType, string> = {
      lunch_dine_in: configs.lunch_dine_in.colorHex,
      lunch_parcel: configs.lunch_parcel.colorHex,
      tiffin: configs.tiffin.colorHex,
    };

    setGenerating(true);
    setGeneratingMode(mode);
    setProgressPct(5);
    try {
      // Step 1: Register unique verifiable QR codes into Firestore (in safe batches of 300)
      if (registerInDb) {
        await registerItemsInFirestore(items);
      }

      const typeTag = BENGALI_COUPON_TYPE_LIST.filter((s) => configs[s.type].qty > 0)
        .map((s) => s.codePrefix.replace('N24P-', ''))
        .join('-');

      if (mode === '12x18') {
        setProgressText(`Rendering 12×18" press sheet PDF (${items.length} pcs · 5×5 = 25/sheet)...`);
        const result = await generateBengaliFoodCoupons12x18Pdf(items, {
          colorOverrides,
          filename: `N24P-DPSC-2026-12x18-PressSheet-${typeTag}-25perSheet-${items.length}pcs.pdf`,
          onProgress: (done, total) => {
            setProgressText(`Rendering 12×18" coupons (${done} / ${total})...`);
            const basePct = registerInDb ? 45 : 10;
            setProgressPct(Math.round(basePct + (done / total) * (100 - basePct)));
          },
        });

        setLastBatchItems(items);
        setStatusNotice({
          kind: 'success',
          message: `Generated ${items.length} Bengali QR Food Coupons across ${result.pages} press-ready 12×18" sheet(s) (18×12" landscape, 5×5 grid, 3.5×2.3" each)${registerInDb ? ' and saved all codes for live one-time QR verification.' : '.'}`,
        });
        showToast({
          variant: 'success',
          title: '12×18" Press Sheet PDF Downloaded',
          message: `${items.length} coupons across ${result.pages} sheet(s) (25/sheet, 3.5×2.3").`,
          durationMs: 6000,
        });
      } else {
        setProgressText(`Rendering Bengali coupon PDF (${items.length} pcs · ${layout.perPage}/A4)...`);
        const result = await generateBengaliFoodCouponsPdf(items, {
          couponsPerPage: layout.perPage,
          colorOverrides,
          filename: `N24P-DPSC-2026-Bengali-Food-Coupons-${typeTag}-${layout.perPage}perA4-${items.length}pcs.pdf`,
          onProgress: (done, total) => {
            setProgressText(`Rendering Bengali coupons (${done} / ${total})...`);
            const basePct = registerInDb ? 45 : 10;
            setProgressPct(Math.round(basePct + (done / total) * (100 - basePct)));
          },
        });

        setLastBatchItems(items);
        setStatusNotice({
          kind: 'success',
          message: `Generated ${items.length} Bengali QR Food Coupons across ${result.pages} A4 page(s) (${result.layout.perPage}/page, ${result.layout.orientation})${registerInDb ? ' and registered all codes for live one-time QR verification.' : '.'}`,
        });
        showToast({
          variant: 'success',
          title: 'Bengali Food Coupons Downloaded',
          message: `${items.length} unique QR coupons (${result.layout.perPage}/A4) saved as PDF.`,
          durationMs: 6000,
        });
      }

      if (registerInDb) {
        void loadAuditStats();
      }
    } catch (err) {
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : 'Unable to generate Bengali food coupons PDF.';
      const msg =
        errCode === 'permission-denied' || /permission/i.test(rawMsg)
          ? 'Could not save to database — one or more serial numbers in this range may already be registered. Use "Clear History" to reuse serial numbers, increase Start Serial (SL), or uncheck database registration to reprint.'
          : rawMsg;
      setStatusNotice({ kind: 'error', message: msg });
      showToast({ variant: 'error', title: 'Coupon Generation Failed', message: msg, durationMs: 7000 });
    } finally {
      setGenerating(false);
      setGeneratingMode(null);
      setProgressText('');
      setProgressPct(0);
    }
  };

  const handleQuickLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickCode.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '');
    if (cleaned.length < 6) return;
    setQuickLoading(true);
    try {
      const snap = await getDoc(doc(db, 'foodCoupons', cleaned));
      if (!snap.exists()) {
        setQuickResult({ found: false, code: cleaned });
      } else {
        setQuickResult({
          found: true,
          code: cleaned,
          record: { id: snap.id, ...(snap.data() as Omit<FoodCouponRecord, 'id'>) },
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Lookup Error',
        message: err instanceof Error ? err.message : 'Unable to check coupon code.',
      });
    } finally {
      setQuickLoading(false);
    }
  };

  const handleQuickRedeem = async (rec: FoodCouponRecord) => {
    try {
      const actor = user?.displayName || user?.email || 'Admin Desk';
      await updateDoc(doc(db, 'foodCoupons', rec.couponCode), {
        status: 'redeemed',
        redeemedAt: serverTimestamp(),
        redeemedBy: actor.slice(0, 120),
      });
      setQuickResult({
        found: true,
        code: rec.couponCode,
        record: { ...rec, status: 'redeemed', redeemedBy: actor },
      });
      showToast({
        variant: 'success',
        title: 'কুপন ব্যবহৃত হিসেবে চিহ্নিত',
        message: `${rec.couponCode} (${rec.typeLabelBn}) marked as redeemed.`,
      });
      void loadAuditStats();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Redeem Failed',
        message: err instanceof Error ? err.message : 'Unable to update coupon status.',
      });
    }
  };

  const openStandaloneVerifier = () => {
    if (onOpenVerifier) {
      onOpenVerifier(quickCode.trim().toUpperCase() || undefined);
      return;
    }
    const target = quickCode.trim()
      ? `/#verify-coupon?code=${encodeURIComponent(quickCode.trim().toUpperCase())}`
      : '/#verify-coupon';
    window.location.hash = target.slice(1);
  };

  return (
    <div className="bg-white border-2 border-[#7A1618]/25 rounded-xl p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-line">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A1618]">
            Official Bengali Food Coupon Template · 3 Color-Coded Types · Unique Verifiable QR &amp; Serial No.
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-ochre-deep">
            বাংলা ফুড কুপন জেনারেটর (Bengali Food Coupon PDF)
          </h3>
          <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
            Uses your official Barasat Stadium heritage template with customizable colors, unique scannable QR codes, serial numbers, <strong>10–50 coupons per A4 page</strong>, or press-ready <strong>12×18&quot; landscape sheets (5×5 = 25/sheet)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.location.hash = 'coupon-sheet-12x18';
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#7A1618]/35 bg-[#FBEAEA] text-xs font-bold text-[#7A1618] hover:bg-[#7A1618] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="size-4" />
            12×18&quot; Sheet (25/Page)
          </button>
          {hasAdminConsoleAccess && (
            <button
              type="button"
              onClick={() => setClearModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-800 hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="size-4" />
              Clear History
            </button>
          )}
          <button
            type="button"
            onClick={openStandaloneVerifier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-ochre-deep/25 bg-surface text-xs font-semibold text-ochre-deep hover:bg-ochre-deep hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanLine className="size-4" />
            Open QR Scanner Page
            <ExternalLink className="size-3" />
          </button>
        </div>
      </div>

      {/* Live 3-Type Color Preview Cards */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-ochre-deep">
            Live Preview — 3 Distinct Color-Coded Bengali Coupon Types
          </p>
          {previewLoading && (
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <Loader2 className="size-3.5 animate-spin" />
              Rendering Bengali template...
            </span>
          )}
        </div>

        {previewError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {previewError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {BENGALI_COUPON_TYPE_LIST.map((spec) => {
            const cfg = configs[spec.type];
            const theme = resolveCouponColorTheme(spec.type, cfg.colorHex);
            const previewSrc = previewUrls[spec.type];
            return (
              <div
                key={spec.type}
                className="rounded-xl border p-3 space-y-3"
                style={{
                  borderColor: `${theme.primaryHex}55`,
                  backgroundColor: `${theme.primaryLightHex}80`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="size-3 rounded-sm shrink-0 border border-black/15"
                      style={{ backgroundColor: cfg.colorHex }}
                    />
                    <span className="text-sm font-bold truncate" style={{ color: theme.primaryDarkHex }}>
                      {spec.orderNumberBn}) {spec.labelBn}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-ink-muted shrink-0">
                    {spec.codePrefix}
                  </span>
                </div>

                {/* Actual rendered canvas coupon thumbnail */}
                <div className="aspect-[4096/2692] w-full rounded-lg overflow-hidden border border-black/10 bg-[#FAF3DE] flex items-center justify-center">
                  {previewSrc ? (
                    <img
                      src={previewSrc}
                      alt={`${spec.labelBn} preview coupon`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <Utensils className="size-4" />
                      <span>Loading preview...</span>
                    </div>
                  )}
                </div>

                {/* Color Selector: 6 Heritage Presets + Custom Color Picker */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 border border-black/10">
                  <div className="flex items-center gap-1.5">
                    <Palette className="size-3.5 text-ink-muted shrink-0" />
                    <span className="text-[11px] font-semibold text-ink-muted">Color</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {COUPON_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={`${preset.label} (${preset.labelBn})`}
                        aria-label={`${spec.labelBn} ${preset.label}`}
                        onClick={() => updateTypeColor(spec.type, preset.primaryHex)}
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
                      onChange={(e) => updateTypeColor(spec.type, e.target.value)}
                      title="Pick custom coupon color"
                      aria-label={`Custom color for ${spec.labelBn}`}
                      className="size-5 rounded cursor-pointer border border-line bg-transparent p-0"
                    />
                  </div>
                </div>

                {/* Quantity & Starting SL Controls */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Quantity (pcs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={cfg.qty}
                      onChange={(e) => updateTypeField(spec.type, 'qty', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Start Serial (SL)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99999}
                      value={cfg.startSl}
                      onChange={(e) => updateTypeField(spec.type, 'startSl', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-saffron"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-ink-muted font-mono tabular-nums">
                  {cfg.qty > 0
                    ? `SL ${String(cfg.startSl).padStart(4, '0')} → ${String(cfg.startSl + cfg.qty - 1).padStart(4, '0')} (${cfg.qty} pcs) · ${cfg.colorHex}`
                    : `Skipped (Qty 0) · ${cfg.colorHex}`}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Layout & Print Settings */}
      <div className="rounded-xl border border-line bg-surface p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="bengali-coupons-per-page"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-ochre-deep"
              >
                <LayoutGrid className="size-3.5 text-saffron" />
                Coupons per Single A4 Page (10 to 50)
              </label>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {layout.orientation === 'landscape' ? 'A4 Landscape' : 'A4 Portrait'} · {layout.cols}×{layout.rows} ·{' '}
                {layout.couponW.toFixed(1)}×{layout.couponH.toFixed(1)} mm each
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                id="bengali-coupons-per-page"
                type="range"
                min={MIN_BENGALI_COUPONS_PER_PAGE}
                max={MAX_BENGALI_COUPONS_PER_PAGE}
                step={1}
                value={perPage}
                onChange={(e) => setPerPage(clampBengaliCouponsPerPage(Number(e.target.value)))}
                className="flex-1 min-w-[160px] accent-[#7A1618] cursor-pointer"
              />
              <input
                type="number"
                min={MIN_BENGALI_COUPONS_PER_PAGE}
                max={MAX_BENGALI_COUPONS_PER_PAGE}
                value={perPage}
                onChange={(e) => setPerPage(clampBengaliCouponsPerPage(Number(e.target.value)))}
                aria-label="Exact coupons per A4 page"
                className="w-20 px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-sm font-bold text-center text-ochre-deep tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PER_PAGE_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPerPage(n)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    perPage === n
                      ? 'bg-[#7A1618] text-white'
                      : 'bg-white border border-line text-ink hover:bg-amber-50'
                  }`}
                >
                  {n}/A4
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">
                তারিখ (Coupon Date in Bengali)
              </label>
              <input
                type="text"
                value={validDateBn}
                onChange={(e) => setValidDateBn(e.target.value)}
                placeholder="২৪/১২/২০২৬"
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ochre-deep mb-1">
                Code Year Tag
              </label>
              <input
                type="text"
                maxLength={4}
                value={yearTag}
                onChange={(e) => setYearTag(e.target.value)}
                placeholder="26"
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-white font-mono text-xs font-bold text-ink"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
          <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={registerInDb}
              onChange={(e) => setRegisterInDb(e.target.checked)}
              className="size-4 accent-[#7A1618]"
            />
            <span>
              <strong>Save all QR codes to database</strong> for live one-time verification (prevents duplicate meal use)
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {lastBatchItems.length > 0 && (
              <button
                type="button"
                onClick={() => downloadBengaliCouponsCsv(lastBatchItems)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-amber-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="size-4" />
                Export CSV ({lastBatchItems.length})
              </button>
            )}

            <button
              type="button"
              disabled={generating || totalCoupons === 0}
              onClick={() => void handleGenerate('12x18')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border-2 border-[#7A1618] bg-white text-[#7A1618] text-xs sm:text-sm font-bold hover:bg-[#FBEAEA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating && generatingMode === '12x18' ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  12×18&quot; ({progressPct}%)
                </>
              ) : (
                <>
                  <Printer className="size-4" />
                  Download 12×18&quot; PDF (25/Sheet)
                </>
              )}
            </button>

            <button
              type="button"
              disabled={generating || totalCoupons === 0}
              onClick={() => void handleGenerate('a4')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7A1618] text-white text-sm font-bold hover:bg-[#5E1113] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating && generatingMode === 'a4' ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generating ({progressPct}%)
                </>
              ) : (
                <>
                  <Download className="size-4" />
                  Download Bengali PDF ({totalCoupons} pcs · {totalPages} A4)
                </>
              )}
            </button>
          </div>
        </div>

        {generating && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ochre-deep font-medium">
              <span>{progressText || 'Preparing coupons...'}</span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white border border-line overflow-hidden">
              <div
                className="h-full bg-[#7A1618] transition-all duration-150"
                style={{ width: `${Math.min(100, progressPct)}%` }}
              />
            </div>
          </div>
        )}

        {statusNotice && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
              statusNotice.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusNotice.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            {statusNotice.kind === 'success' ? (
              <CheckCircle2 className="size-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <QrCode className="size-4 shrink-0 mt-0.5" />
            )}
            <span>{statusNotice.message}</span>
          </div>
        )}
      </div>

      {/* Live Database Summary & Quick Inline QR Verifier */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        {/* Quick Verify Lookup */}
        <div className="rounded-xl border border-line p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-ochre-deep inline-flex items-center gap-1.5">
              <QrCode className="size-4 text-saffron" />
              Quick Verify / Redeem Coupon Code
            </p>
            <button
              type="button"
              onClick={() => void loadAuditStats()}
              disabled={auditLoading}
              className="text-[11px] font-semibold text-ink-muted hover:text-ochre-deep inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`size-3 ${auditLoading ? 'animate-spin' : ''}`} />
              Refresh Counts
            </button>
          </div>
          <form onSubmit={(e) => void handleQuickLookup(e)} className="flex items-center gap-2">
            <input
              type="text"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
              placeholder="e.g. N24P-LDI-26-0001"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-line bg-surface font-mono text-xs font-semibold text-ink focus:outline-none focus:border-saffron"
            />
            <button
              type="submit"
              disabled={quickLoading || quickCode.trim().length < 6}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {quickLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
              Verify
            </button>
          </form>

          {quickResult && (
            <div
              className={`rounded-lg border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                !quickResult.found
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : quickResult.record?.status === 'redeemed'
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-900'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-mono font-bold">{quickResult.code}</p>
                {!quickResult.found ? (
                  <p>Not found in database — check code or ensure coupon batch was saved.</p>
                ) : quickResult.record?.status === 'redeemed' ? (
                  <p>
                    <strong>ইতিমধ্যে ব্যবহৃত (ALREADY REDEEMED)</strong> · {quickResult.record.typeLabelBn}
                    {quickResult.record.redeemedBy ? ` · by ${quickResult.record.redeemedBy}` : ''}
                  </p>
                ) : (
                  <p>
                    <strong>বৈধ — অব্যবহৃত (VALID / UNUSED)</strong> · {quickResult.record?.typeLabelBn} · SL{' '}
                    {String(quickResult.record?.slNo || 0).padStart(4, '0')}
                  </p>
                )}
              </div>
              {quickResult.found && quickResult.record?.status === 'unused' && (
                <button
                  type="button"
                  onClick={() => void handleQuickRedeem(quickResult.record!)}
                  className="px-3 py-1.5 rounded-md bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Mark Redeemed
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Batch Counts */}
        <div className="rounded-xl border border-line p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-ochre-deep">
              Registered Verifiable Coupon Summary (Latest 500)
            </p>
            {auditStats && (
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {auditStats.unused} unused · {auditStats.redeemed} redeemed
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BENGALI_COUPON_TYPE_LIST.map((spec) => {
              const s = auditStats?.byType[spec.type] ?? { unused: 0, redeemed: 0 };
              return (
                <div key={spec.type} className="rounded-lg border border-line bg-surface p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className={`size-2.5 rounded-xs shrink-0 ${spec.uiSwatchBg}`} />
                    <span className="text-[11px] font-bold text-ink truncate">{spec.stubShortBn}</span>
                  </div>
                  <p className="font-mono text-xs font-bold text-ochre-deep tabular-nums">
                    {s.unused} / {s.unused + s.redeemed}
                  </p>
                  <p className="text-[10px] text-ink-muted tabular-nums">
                    {s.redeemed} used
                  </p>
                </div>
              );
            })}
          </div>
          {!auditStats && !auditLoading && (
            <p className="text-[11px] text-ink-muted">
              No registered coupon batches loaded yet. Generate a PDF with database registration enabled above.
            </p>
          )}
        </div>
      </div>

      <BengaliCouponClearHistoryModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        onCleared={(deletedCount, scope) => {
          const scopeLabel = scope === 'all' ? 'All coupon types' : BENGALI_COUPON_THEMES[scope].labelBn;
          setStatusNotice({
            kind: 'success',
            message: `Cleared ${deletedCount} coupon record(s) (${scopeLabel}). Serial numbers can now be freshly regenerated from SL 0001.`,
          });
          showToast({
            variant: 'success',
            title: 'Coupon History Cleared',
            message: `Deleted ${deletedCount} record(s) (${scopeLabel}).`,
          });
          void loadAuditStats();
        }}
      />
    </div>
  );
}

export { BENGALI_COUPON_THEMES };
