import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  QrCode,
  RotateCcw,
  Search,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { BENGALI_COUPON_THEMES } from '../lib/bengaliFoodCoupons';
import { db } from '../lib/firebase';
import { formatTimestamp } from '../data/defaults';
import type { FoodCouponRecord } from '../types/sports';

function readInitialCouponCode(): string {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const direct = searchParams.get('code');
  if (direct) return direct.trim().toUpperCase();
  const hashParts = window.location.hash.split('?');
  if (hashParts.length > 1) {
    const hashParams = new URLSearchParams(hashParts[1]);
    const fromHash = hashParams.get('code');
    if (fromHash) return fromHash.trim().toUpperCase();
  }
  return '';
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function CouponVerifyPage() {
  const { user, isAdmin, isSiOfficial, isActiveStaff, isActiveReportingOfficer, hasAdminConsoleAccess } = useFirebase();
  const { showToast } = useToast();

  const canRedeem = Boolean(
    user && (isAdmin || isSiOfficial || isActiveStaff || isActiveReportingOfficer || hasAdminConsoleAccess)
  );

  const [codeInput, setCodeInput] = useState<string>(() => readInitialCouponCode());
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    status: 'idle' | 'valid' | 'redeemed' | 'not_found' | 'error';
    code: string;
    record?: FoodCouponRecord;
    error?: string;
  }>({ status: 'idle', code: '' });

  // Native BarcodeDetector Camera Scanner
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  const extractCodeFromQr = (raw: string): string => {
    const trimmed = raw.trim();
    const match = trimmed.match(/[?&]code=([A-Za-z0-9\-]+)/i);
    if (match?.[1]) return match[1].toUpperCase();
    return trimmed.toUpperCase().replace(/[^A-Z0-9\-]/g, '');
  };

  const verifyCode = useCallback(async (rawCode: string) => {
    const cleaned = extractCodeFromQr(rawCode);
    if (cleaned.length < 6) {
      setLookupResult({
        status: 'error',
        code: cleaned,
        error: 'সঠিক কুপন কোড লিখুন (যেমন: N24P-LDI-26-0001)।',
      });
      return;
    }
    setCodeInput(cleaned);
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, 'foodCoupons', cleaned));
      if (!snap.exists()) {
        setLookupResult({ status: 'not_found', code: cleaned });
        return;
      }
      const record = { id: snap.id, ...(snap.data() as Omit<FoodCouponRecord, 'id'>) };
      setLookupResult({
        status: record.status === 'redeemed' ? 'redeemed' : 'valid',
        code: cleaned,
        record,
      });
    } catch (err) {
      setLookupResult({
        status: 'error',
        code: cleaned,
        error: err instanceof Error ? err.message : 'Unable to verify coupon right now.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-verify if scanned via phone camera link (?code=...)
  useEffect(() => {
    const initial = readInitialCouponCode();
    if (initial) {
      void verifyCode(initial);
    }
    return () => stopCamera();
  }, [verifyCode, stopCamera]);

  const startCamera = async () => {
    setScannerError(null);
    const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera QR scanning is not supported on this browser. Enter the coupon code below or scan with your phone camera app.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      const detector = new DetectorCtor({ formats: ['qr_code'] });

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }

        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const found = await detector.detect(videoRef.current);
              const rawVal = found[0]?.rawValue;
              if (rawVal) {
                stopCamera();
                void verifyCode(rawVal);
                return;
              }
            } catch {
              // ignore single-frame decode error
            }
          }
          rafRef.current = window.requestAnimationFrame(() => void scanFrame());
        };
        rafRef.current = window.requestAnimationFrame(() => void scanFrame());
      }, 100);
    } catch (err) {
      setScannerError(err instanceof Error ? err.message : 'Unable to access camera. Allow camera permission or enter code manually.');
      stopCamera();
    }
  };

  const handleMarkRedeemed = async () => {
    if (!lookupResult.record || !canRedeem) return;
    setActionBusy(true);
    try {
      const actor = user?.displayName || user?.email || 'Food Desk Officer';
      await updateDoc(doc(db, 'foodCoupons', lookupResult.record.couponCode), {
        status: 'redeemed',
        redeemedAt: serverTimestamp(),
        redeemedBy: actor.slice(0, 120),
      });
      setLookupResult({
        status: 'redeemed',
        code: lookupResult.record.couponCode,
        record: {
          ...lookupResult.record,
          status: 'redeemed',
          redeemedBy: actor,
          redeemedAt: new Date().toISOString(),
        },
      });
      showToast({
        variant: 'success',
        title: 'কুপন গৃহীত হয়েছে (Redeemed)',
        message: `${lookupResult.record.couponCode} marked as used successfully.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to mark coupon as redeemed.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleResetToUnused = async () => {
    if (!lookupResult.record || (!isAdmin && !isSiOfficial)) return;
    setActionBusy(true);
    try {
      await updateDoc(doc(db, 'foodCoupons', lookupResult.record.couponCode), {
        status: 'unused',
        redeemedBy: '',
      });
      setLookupResult({
        status: 'valid',
        code: lookupResult.record.couponCode,
        record: { ...lookupResult.record, status: 'unused', redeemedBy: '' },
      });
      showToast({
        variant: 'info',
        title: 'Coupon Reset to Unused',
        message: `${lookupResult.record.couponCode} can now be redeemed again.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Unable to reset coupon status.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const theme = lookupResult.record ? BENGALI_COUPON_THEMES[lookupResult.record.couponType] : undefined;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <div className="bg-white border border-line rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#7A1618] text-white shrink-0">
            <QrCode className="size-6" />
          </div>
          <div className="space-y-0.5">
            <h1 className="font-display text-2xl font-extrabold text-ochre-deep">
              ফুড কুপন QR যাচাইকরণ (Food Coupon Verification)
            </h1>
            <p className="text-xs text-ink-muted">
              উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ · ৪২তম জেলা বার্ষিক ক্রীড়া প্রতিযোগিতা - ২০২৬ · শুধুমাত্র একবার ব্যবহারযোগ্য
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyCode(codeInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="কুপন কোড লিখুন (e.g. N24P-LDI-26-0001)"
            className="flex-1 px-4 py-3 rounded-lg border border-line bg-surface font-mono text-sm font-bold text-ink focus:outline-none focus:border-saffron"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-ochre-deep text-white text-sm font-bold hover:bg-ochre-dark disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            যাচাই করুন
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {!scannerOpen ? (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-line bg-surface text-xs font-bold text-ochre-deep hover:bg-amber-50 cursor-pointer"
            >
              <Camera className="size-4" />
              Scan QR with Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer"
            >
              <CameraOff className="size-4" />
              Stop Camera
            </button>
          )}
        </div>

        {scannerError && (
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {scannerError}
          </p>
        )}

        {scannerOpen && (
          <div className="rounded-xl overflow-hidden border-2 border-[#7A1618] bg-black aspect-video relative">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-48 h-48 border-2 border-amber-300 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          </div>
        )}
      </div>

      {/* Verification Outcome Card */}
      {lookupResult.status !== 'idle' && (
        <div
          className={`rounded-xl border-2 p-6 space-y-4 ${
            lookupResult.status === 'valid'
              ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
              : lookupResult.status === 'redeemed'
                ? 'bg-red-50 border-red-500 text-red-950'
                : 'bg-amber-50 border-amber-400 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            {lookupResult.status === 'valid' ? (
              <CheckCircle2 className="size-9 text-emerald-700 shrink-0" />
            ) : lookupResult.status === 'redeemed' ? (
              <ShieldAlert className="size-9 text-red-700 shrink-0" />
            ) : (
              <AlertTriangle className="size-9 text-amber-700 shrink-0" />
            )}
            <div className="space-y-1 min-w-0">
              <h2 className="font-display text-2xl font-extrabold">
                {lookupResult.status === 'valid'
                  ? 'বৈধ কুপন — এখনো ব্যবহৃত হয়নি'
                  : lookupResult.status === 'redeemed'
                    ? 'সতর্কতা! ইতিমধ্যে ব্যবহৃত হয়েছে'
                    : lookupResult.status === 'not_found'
                      ? 'অবৈধ কুপন কোড (Not Found)'
                      : 'যাচাইকরণে সমস্যা'}
              </h2>
              <p className="text-sm font-semibold opacity-85">
                {lookupResult.status === 'valid'
                  ? 'VALID & UNUSED — Safe to serve meal once'
                  : lookupResult.status === 'redeemed'
                    ? 'ALREADY REDEEMED — Do NOT serve again'
                    : lookupResult.error || 'This QR code is not registered in the DPSC food coupon database.'}
              </p>
            </div>
          </div>

          {lookupResult.record && theme && (
            <div className="bg-white/90 border border-black/10 rounded-xl p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
                <span className="inline-flex items-center gap-2 font-bold">
                  <span className={`size-3 rounded-sm ${theme.uiSwatchBg}`} />
                  <span className={theme.uiText}>{lookupResult.record.typeLabelBn}</span>
                </span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  SL: {String(lookupResult.record.slNo).padStart(4, '0')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-ink-muted">Coupon Code</p>
                  <p className="font-mono font-bold text-ink">{lookupResult.record.couponCode}</p>
                </div>
                <div>
                  <p className="text-ink-muted">তারিখ (Valid Date)</p>
                  <p className="font-bold text-ink">{lookupResult.record.validDateBn}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-ink-muted">স্থান (Venue)</p>
                  <p className="font-semibold text-ink">{lookupResult.record.venueBn || 'বারাসাত স্টেডিয়াম (বিদ্যাসাগর ক্রীড়াঙ্গন)'}</p>
                </div>
                {lookupResult.status === 'redeemed' && (
                  <div className="col-span-2 pt-2 border-t border-red-200 text-red-800">
                    <p>
                      <strong>ব্যবহৃত হয়েছে:</strong> {formatTimestamp(lookupResult.record.redeemedAt)}
                      {lookupResult.record.redeemedBy ? ` · ${lookupResult.record.redeemedBy}` : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          {lookupResult.record && lookupResult.status === 'valid' && (
            <div className="space-y-2">
              {canRedeem ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleMarkRedeemed()}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-emerald-700 text-white text-base font-extrabold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {actionBusy ? <Loader2 className="size-5 animate-spin" /> : <Utensils className="size-5" />}
                  মার্ক ব্যবহৃত করুন (Confirm &amp; Mark Used)
                </button>
              ) : (
                <p className="text-xs font-medium text-emerald-900 bg-white/75 rounded-lg px-3.5 py-2.5 border border-emerald-200">
                  Signed-in Admin, DPSC Official, or Ground Staff can tap &ldquo;Mark Used&rdquo; here to lock this coupon against reuse.
                </p>
              )}
            </div>
          )}

          {lookupResult.record && lookupResult.status === 'redeemed' && (isAdmin || isSiOfficial) && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleResetToUnused()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-300 bg-white text-xs font-bold text-red-800 hover:bg-red-100 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              Admin: Reset to Unused
            </button>
          )}
        </div>
      )}
    </div>
  );
}
