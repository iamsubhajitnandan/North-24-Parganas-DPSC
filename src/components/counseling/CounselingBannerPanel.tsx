import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  LogIn,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  Save,
  SlidersHorizontal,
  Trash2,
  Tv,
  Upload,
} from 'lucide-react';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { ASSET_IMAGES } from '../../data/defaults';
import { EVENT_META } from '../../data/counselingData';
import { db } from '../../lib/firebase';

export interface CounselingBannerRecord {
  id: string;
  title: string;
  subtitle?: string;
  imageDataUrl: string;
  order: number;
  active: boolean;
  uploadedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

/** Resize & compress an uploaded banner to crisp full-HD-friendly JPEG well below Firestore's 1MB doc limit. */
function compressBannerToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Invalid image file. Please choose a JPG, PNG, or WebP banner image.'));
      img.onload = () => {
        const maxW = 1440;
        const maxH = 900;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        const ratio = Math.min(1, maxW / width, maxH / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas unavailable for image compression.'));
          return;
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.86;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 520000 && quality > 0.36) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length > 580000) {
          // One more gentle downscale if image has very high visual entropy
          const c2 = document.createElement('canvas');
          c2.width = Math.round(width * 0.78);
          c2.height = Math.round(height * 0.78);
          const ctx2 = c2.getContext('2d');
          if (!ctx2) {
            reject(new Error('Banner image is too large. Please try a simpler JPG or PNG.'));
            return;
          }
          ctx2.fillStyle = '#0f172a';
          ctx2.fillRect(0, 0, c2.width, c2.height);
          ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
          dataUrl = c2.toDataURL('image/jpeg', 0.78);
        }

        if (dataUrl.length > 590000) {
          reject(new Error('Banner is still too large after compression. Please upload a smaller image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function CrestBadge({ className = 'size-12' }: { className?: string }) {
  const [err, setErr] = useState(false);
  if (err) {
    return (
      <div
        className={`${className} rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs shrink-0 border-2 border-amber-300`}
      >
        DPSC
      </div>
    );
  }
  return (
    <img
      src={ASSET_IMAGES.crest}
      alt="North 24 Parganas DPSC Emblem"
      referrerPolicy="no-referrer"
      onError={() => setErr(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 ring-2 ring-amber-400/90 shrink-0`}
    />
  );
}

/**
 * Full-viewport Pre-Counseling Banner Screen displayed to public viewers & Hall TV screens
 * before Admin presses "Start Counseling".
 */
export function PreCounselingBannerScreen({
  banners,
  tvMode = false,
  isFullscreen = false,
  onToggleFullscreen,
  onOpenVerifierLogin,
  onOpenApptDeskLogin,
  onRequestAdminLogin,
}: {
  banners: CounselingBannerRecord[];
  tvMode?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onOpenVerifierLogin?: () => void;
  onOpenApptDeskLogin?: () => void;
  onRequestAdminLogin?: () => void;
}) {
  const activeSlides = useMemo(
    () =>
      [...banners]
        .filter((b) => b.active)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [banners]
  );

  const [slideIdx, setSlideIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (slideIdx >= activeSlides.length) {
      setSlideIdx(0);
    }
  }, [activeSlides.length, slideIdx]);

  useEffect(() => {
    if (!autoPlay || activeSlides.length <= 1) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % activeSlides.length);
    }, 7000);
    return () => window.clearInterval(id);
  }, [autoPlay, activeSlides.length]);

  const current = activeSlides[slideIdx] || null;

  return (
    <div className="min-h-screen w-full bg-slate-950 text-white flex flex-col justify-between relative overflow-hidden select-none">
      {/* Main Full-Stage Banner Area */}
      <div className="flex-1 relative flex items-center justify-center p-2 sm:p-4 min-h-0">
        {current ? (
          <>
            <img
              key={current.id}
              src={current.imageDataUrl}
              alt={current.title || 'Pre-counseling official banner'}
              className="w-full h-full max-h-[calc(100vh-110px)] object-contain rounded-lg shadow-2xl transition-opacity duration-500"
            />

            {(current.title?.trim() || current.subtitle?.trim()) && (
              <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 max-w-4xl w-[92%] bg-slate-950/80 backdrop-blur-sm border border-amber-400/40 rounded-xl px-5 py-2.5 text-center shadow-lg">
                {current.title?.trim() && (
                  <p className="text-base sm:text-xl font-extrabold text-amber-300 tracking-wide">
                    {current.title}
                  </p>
                )}
                {current.subtitle?.trim() && (
                  <p className="text-xs sm:text-sm text-slate-200 mt-0.5">{current.subtitle}</p>
                )}
              </div>
            )}

            {activeSlides.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous banner"
                  onClick={() =>
                    setSlideIdx((prev) => (prev - 1 + activeSlides.length) % activeSlides.length)
                  }
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-800 border border-slate-700 text-white cursor-pointer transition-colors"
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next banner"
                  onClick={() => setSlideIdx((prev) => (prev + 1) % activeSlides.length)}
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-800 border border-slate-700 text-white cursor-pointer transition-colors"
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="max-w-3xl w-full text-center px-6 py-12 space-y-5">
            <div className="flex justify-center">
              <CrestBadge className="size-24 sm:size-28" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white uppercase">
                {EVENT_META.councilEn}
              </h1>
              <p className="text-lg sm:text-2xl font-semibold text-amber-400">
                {EVENT_META.councilBn}
              </p>
            </div>
            <div className="h-1 w-40 mx-auto rounded-full bg-orange-500" />
            <div className="space-y-2">
              <p className="text-xl sm:text-3xl font-extrabold text-amber-300 tracking-wide">
                Counseling Will Begin Shortly
              </p>
              <p className="text-sm sm:text-lg text-slate-300">
                {EVENT_META.title}
              </p>
              <p className="text-xs sm:text-base text-slate-400 font-mono">
                {EVENT_META.memoNo} · {EVENT_META.dateTime} · Venue: {EVENT_META.venue}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Compact Official Bottom Strip */}
      <footer className="bg-slate-900/95 border-t-2 border-orange-600 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <CrestBadge className="size-9 sm:size-10" />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold text-white truncate">
              {EVENT_META.councilEn}
            </p>
            <p className="text-[11px] text-amber-300 truncate">
              {EVENT_META.dateTime} · Venue: {EVENT_META.venue} ·{' '}
              <span className="font-bold text-white">Counseling Starting Soon</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeSlides.length > 1 && (
            <div className="flex items-center gap-1.5 mr-2">
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 cursor-pointer"
                title={autoPlay ? 'Pause slideshow' : 'Auto-play slideshow'}
              >
                {autoPlay ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              </button>
              <div className="flex items-center gap-1">
                {activeSlides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Show banner ${idx + 1}`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === slideIdx ? 'w-6 bg-amber-400' : 'w-2 bg-slate-600 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
          )}

          {!tvMode && onOpenVerifierLogin && (
            <button
              type="button"
              onClick={onOpenVerifierLogin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/60 text-amber-200 text-xs font-bold cursor-pointer"
            >
              <ClipboardCheck className="size-3.5" />
              Verifier Login
            </button>
          )}

          {!tvMode && onOpenApptDeskLogin && (
            <button
              type="button"
              onClick={onOpenApptDeskLogin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-400/60 text-emerald-200 text-xs font-bold cursor-pointer"
            >
              <Award className="size-3.5" />
              Appt Desk Login
            </button>
          )}

          {onRequestAdminLogin ? (
            <button
              type="button"
              onClick={onRequestAdminLogin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold cursor-pointer"
            >
              <LogIn className="size-3.5" />
              Admin Login
            </button>
          ) : (
            <a
              href="/#admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold"
            >
              <LogIn className="size-3.5" />
              Admin Login
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}

/**
 * Admin panel tab to upload pre-counseling banners and switch TV/public screens
 * between Pre-Counseling Banner Mode and Live Counseling Mode.
 */
export function CounselingBannerAdminPanel({
  banners,
  counselingStarted,
  tvSchoolsPerSet,
  tvSetSeconds,
  totalSchools,
  adminEmail,
  onSetCounselingStarted,
  onSaveTvSettings,
  togglingLive,
  onNotify,
}: {
  banners: CounselingBannerRecord[];
  counselingStarted: boolean | null;
  tvSchoolsPerSet: number;
  tvSetSeconds: number;
  totalSchools: number;
  adminEmail: string;
  onSetCounselingStarted: (started: boolean) => Promise<void>;
  onSaveTvSettings: (schoolsPerSet: number, secondsPerSet: number) => Promise<boolean>;
  togglingLive: boolean;
  onNotify: (msg: string, tone: 'ok' | 'warn' | 'err') => void;
}) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draftPerSet, setDraftPerSet] = useState<number>(tvSchoolsPerSet);
  const [draftSeconds, setDraftSeconds] = useState<number>(tvSetSeconds);
  const [savingTv, setSavingTv] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftPerSet(tvSchoolsPerSet);
  }, [tvSchoolsPerSet]);

  useEffect(() => {
    setDraftSeconds(tvSetSeconds);
  }, [tvSetSeconds]);

  const handleSaveTv = async () => {
    const cleanPerSet = Math.min(40, Math.max(4, Math.round(Number(draftPerSet) || 12)));
    const cleanSeconds = Math.min(120, Math.max(3, Math.round(Number(draftSeconds) || 10)));
    setDraftPerSet(cleanPerSet);
    setDraftSeconds(cleanSeconds);
    setSavingTv(true);
    try {
      await onSaveTvSettings(cleanPerSet, cleanSeconds);
    } finally {
      setSavingTv(false);
    }
  };

  const previewTotalSets = Math.max(1, Math.ceil(totalSchools / Math.max(4, draftPerSet || 12)));
  const previewCycleSec = previewTotalSets * Math.max(3, draftSeconds || 10);
  const previewCycleText =
    previewCycleSec >= 60
      ? `${Math.floor(previewCycleSec / 60)}m ${previewCycleSec % 60}s`
      : `${previewCycleSec}s`;

  const sorted = useMemo(
    () =>
      [...banners].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [banners]
  );
  const activeCount = sorted.filter((b) => b.active).length;
  const isLiveNow =
    counselingStarted === true || (counselingStarted === null && activeCount === 0);

  const handleFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Please choose a JPG, PNG, or WebP banner image.', 'warn');
      return;
    }
    if (sorted.length >= 12) {
      onNotify('Maximum 12 banners allowed. Delete an unused banner first.', 'warn');
      return;
    }
    setUploading(true);
    try {
      const imageDataUrl = await compressBannerToDataUrl(file);
      const nowIso = new Date().toISOString();
      const id = `banner-${Date.now()}`;
      const maxOrder = sorted.reduce((acc, item) => Math.max(acc, item.order), -1);
      const cleanTitle = (title.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 120);
      const cleanSub = subtitle.trim().slice(0, 240);

      const payload: Record<string, unknown> = {
        id,
        title: cleanTitle,
        imageDataUrl,
        order: maxOrder + 1,
        active: true,
        uploadedByEmail: (adminEmail || 'admin').slice(0, 120),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (cleanSub) payload.subtitle = cleanSub;

      await setDoc(doc(db, 'counselingBanners', id), payload);
      setTitle('');
      setSubtitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify(
        isLiveNow
          ? 'Banner uploaded! Click "Show Banner on TV (Standby)" whenever you want TV screens to display it.'
          : 'Banner uploaded and now showing live on TV & public screens!',
        'ok'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? `Banner upload failed: ${err.message}` : 'Banner upload failed.',
        'err'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleToggleActive = async (item: CounselingBannerRecord) => {
    setBusyId(item.id);
    try {
      await updateDoc(doc(db, 'counselingBanners', item.id), {
        active: !item.active,
        updatedAt: new Date().toISOString(),
      });
      onNotify(
        !item.active ? `"${item.title}" is now visible on banner screen.` : `"${item.title}" is hidden.`,
        'ok'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? `Could not update banner: ${err.message}` : 'Could not update banner.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, dir: -1 | 1) => {
    const swapIdx = index + dir;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const current = sorted[index];
    const target = sorted[swapIdx];
    setBusyId(current.id);
    try {
      const nowIso = new Date().toISOString();
      await Promise.all([
        updateDoc(doc(db, 'counselingBanners', current.id), {
          order: target.order === current.order ? swapIdx : target.order,
          updatedAt: nowIso,
        }),
        updateDoc(doc(db, 'counselingBanners', target.id), {
          order: target.order === current.order ? index : current.order,
          updatedAt: nowIso,
        }),
      ]);
    } catch (err) {
      onNotify(
        err instanceof Error ? `Reorder failed: ${err.message}` : 'Could not reorder banners.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: CounselingBannerRecord) => {
    setBusyId(item.id);
    try {
      await deleteDoc(doc(db, 'counselingBanners', item.id));
      setConfirmDeleteId(null);
      onNotify(`Deleted banner "${item.title}".`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? `Delete failed: ${err.message}` : 'Could not delete banner.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Prominent Start / Standby Switch */}
      <section
        aria-label="Live Counseling Start Control"
        className={`rounded-2xl border-2 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          isLiveNow
            ? 'bg-emerald-50 border-emerald-500'
            : 'bg-amber-50 border-amber-500'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide ${
                isLiveNow ? 'bg-emerald-600 text-white' : 'bg-slate-950 text-amber-300'
              }`}
            >
              <Radio className={`size-3.5 ${isLiveNow ? 'animate-pulse' : ''}`} />
              {isLiveNow ? 'COUNSELING IS LIVE' : 'STANDBY — BANNER MODE'}
            </span>
            <span className="text-xs font-bold text-slate-700">
              {activeCount} active banner{activeCount === 1 ? '' : 's'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-950">
            {isLiveNow
              ? 'Public & Hall TV screens are showing the Live Counseling Board.'
              : 'Public & Hall TV screens are showing your Pre-Counseling Banner.'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-700 max-w-2xl">
            {isLiveNow
              ? 'You can pause anytime (for example before starting tomorrow or during a lunch break) to switch all TV screens back to your uploaded banner.'
              : 'Upload one or more banners below. When ready tomorrow, press "Start Counseling Now" to switch all TV screens & public viewers immediately to the live scoreboard.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isLiveNow ? (
            <button
              type="button"
              disabled={togglingLive}
              onClick={() => void onSetCounselingStarted(true)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 text-white text-sm sm:text-base font-extrabold shadow-md cursor-pointer disabled:cursor-wait transition-colors"
            >
              {togglingLive ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Play className="size-4 fill-current" />
              )}
              {togglingLive ? 'Starting...' : 'Start Counseling Now'}
            </button>
          ) : (
            <button
              type="button"
              disabled={togglingLive}
              onClick={() => void onSetCounselingStarted(false)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:bg-slate-700 text-amber-300 text-sm font-extrabold shadow-sm cursor-pointer disabled:cursor-wait transition-colors"
            >
              {togglingLive ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Pause className="size-4" />
              )}
              {togglingLive ? 'Updating...' : 'Show Banner on TV (Standby)'}
            </button>
          )}

          <a
            href="/#counseling-tv"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-sm font-bold"
          >
            <Tv className="size-4" />
            Open TV Screen
            <ExternalLink className="size-3.5" />
          </a>
        </div>
      </section>

      {/* 1B. Big Screen TV School Set & Timer Controls */}
      <section
        aria-label="Big Screen TV School Set and Rotation Timer Settings"
        className="rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-slate-900 text-white border-b-2 border-amber-500 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-amber-400" />
              Big Screen TV — School Set Size &amp; Rotation Timer
            </h3>
            <p className="text-[11px] text-slate-300">
              Changes sync live to every open Hall TV screen immediately (default: 12 schools per set, 10 seconds each).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-amber-300 font-mono text-xs font-bold">
            Active: {tvSchoolsPerSet}/set · {tvSetSeconds}s
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          {/* Schools per set */}
          <div className="lg:col-span-5 space-y-2">
            <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wide">
              Schools Shown Per Set (4–40)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[6, 9, 12, 15, 18, 24, 30].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setDraftPerSet(num)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold cursor-pointer transition-colors ${
                    draftPerSet === num
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {num}
                </button>
              ))}
              <input
                type="number"
                min={4}
                max={40}
                value={draftPerSet}
                onChange={(e) => setDraftPerSet(Number(e.target.value))}
                aria-label="Custom schools per set"
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold text-slate-900 focus:border-orange-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Seconds per set */}
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wide">
              Seconds Per Set (3–120s)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[5, 8, 10, 15, 20, 30].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDraftSeconds(sec)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold cursor-pointer transition-colors ${
                    draftSeconds === sec
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <input
                type="number"
                min={3}
                max={120}
                value={draftSeconds}
                onChange={(e) => setDraftSeconds(Number(e.target.value))}
                aria-label="Custom seconds per set"
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold text-slate-900 focus:border-orange-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Save button */}
          <div className="lg:col-span-3 space-y-1.5">
            <button
              type="button"
              disabled={savingTv}
              onClick={() => void handleSaveTv()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 disabled:bg-slate-600 text-amber-300 text-sm font-extrabold cursor-pointer disabled:cursor-wait transition-colors"
            >
              {savingTv ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {savingTv ? 'Saving...' : 'Save TV Settings'}
            </button>
            <p className="text-[11px] font-semibold text-slate-600 text-center">
              {totalSchools} schools → {previewTotalSets} sets · full loop {previewCycleText}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Upload New Banner Form */}
      <section className="rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-950 text-white border-b-2 border-orange-600 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <ImagePlus className="size-4 text-amber-400" />
              Upload Pre-Counseling Banner(s)
            </h3>
            <p className="text-[11px] text-slate-300">
              Recommended: Landscape 16:9 JPG/PNG (auto-compressed for crisp TV &amp; projector display). Multiple active banners rotate automatically every 7 seconds.
            </p>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Banner Caption / Title (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="e.g. Welcome to Special Education Counseling"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-orange-600 focus:outline-none text-sm"
            />
          </div>
          <div className="lg:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Subtitle / Venue Note (Optional)
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              maxLength={240}
              placeholder="e.g. Reporting starts at 10:00 AM at DPSC Hall"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-orange-600 focus:outline-none text-sm"
            />
          </div>
          <div className="lg:col-span-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileUpload(file);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-orange-800 text-white text-sm font-extrabold cursor-pointer disabled:cursor-wait transition-colors"
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {uploading ? 'Compressing & Uploading...' : 'Choose Banner Image'}
            </button>
          </div>
        </div>
      </section>

      {/* 3. Uploaded Banners Grid */}
      <section className="rounded-2xl bg-white border border-slate-300 shadow-xs p-5">
        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 mb-3">
          Uploaded Banners ({sorted.length})
        </h3>
        {sorted.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
            <ImagePlus className="size-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No banners uploaded yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Upload a JPG, PNG, or WebP banner above. Until you upload one, Standby Mode shows the official DPSC &quot;Counseling Will Begin Shortly&quot; screen.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sorted.map((item, idx) => (
              <div
                key={item.id}
                className={`rounded-xl border overflow-hidden flex flex-col ${
                  item.active ? 'border-emerald-400 bg-white' : 'border-slate-300 bg-slate-50 opacity-75'
                }`}
              >
                <div className="aspect-video bg-slate-950 relative overflow-hidden">
                  <img
                    src={item.imageDataUrl}
                    alt={item.title}
                    className="w-full h-full object-contain"
                  />
                  <span
                    className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                      item.active ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.active ? `Slide ${idx + 1} · Active` : 'Hidden'}
                  </span>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 truncate">{item.title}</p>
                    {item.subtitle && (
                      <p className="text-xs text-slate-600 truncate mt-0.5">{item.subtitle}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === item.id || idx === 0}
                        onClick={() => void handleMove(idx, -1)}
                        title="Move earlier"
                        className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id || idx === sorted.length - 1}
                        onClick={() => void handleMove(idx, 1)}
                        title="Move later"
                        className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleToggleActive(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold cursor-pointer"
                      >
                        {item.active ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        {item.active ? 'Hide' : 'Show'}
                      </button>
                    </div>

                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleDelete(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
