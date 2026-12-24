import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Hash,
  Loader2,
  QrCode,
  Search,
  ShieldCheck,
  User,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  DEFAULT_CERTIFICATE_OPTIONS,
  drawCertificateOnCanvas,
  generateSingleCertificatePdf,
  OFFICIAL_VERIFY_BASE_URL,
  type CertificateEntry,
} from '../lib/certificateGenerator';
import {
  DEFAULT_STUDENT_CERT_LAYOUT,
  fetchStudentCertLayout,
  loadStudentCertLayoutLocal,
  type StudentCertificateLayout,
} from '../lib/certificateLayout';
import { normalizeChestNumberForLookup } from '../lib/certificateIssuer';
import {
  buildTeacherCertVerifyUrl,
  drawTeacherCertificateOnCanvas,
  generateSingleTeacherCertificatePdf,
  type TeacherCertificateEntry,
} from '../lib/teacherCertificateGenerator';
import {
  DEFAULT_TEACHER_CERT_LAYOUT,
  fetchTeacherCertLayout,
  loadTeacherCertLayoutLocal,
  type TeacherCertificateLayout,
} from '../lib/teacherCertificateLayout';
import { useToast } from '../context/ToastContext';
import type {
  IssuedCertificateRecord,
  TeacherAppreciationCertificateRecord,
} from '../types/sports';

type LookupMode = 'chest' | 'code';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

function readInitialCertCode(): string {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const direct = searchParams.get('code') || searchParams.get('cert');
  if (direct) return direct.trim().toUpperCase();
  const hashParts = window.location.hash.split('?');
  if (hashParts.length > 1) {
    const hashParams = new URLSearchParams(hashParts[1]);
    const fromHash = hashParams.get('code') || hashParams.get('cert');
    if (fromHash) return fromHash.trim().toUpperCase();
  }
  return '';
}

function readInitialChest(): string {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const direct = searchParams.get('chest');
  if (direct) return direct.trim().toUpperCase();
  const hashParts = window.location.hash.split('?');
  if (hashParts.length > 1) {
    const hashParams = new URLSearchParams(hashParts[1]);
    const fromHash = hashParams.get('chest');
    if (fromHash) return fromHash.trim().toUpperCase();
  }
  return '';
}

function extractCertCodeFromQr(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/[?&](?:code|cert)=([A-Za-z0-9\-_]+)/i);
  if (match?.[1]) return match[1].toUpperCase();
  return trimmed.toUpperCase().replace(/[^A-Z0-9\-_]/g, '');
}

function toCertificateEntry(cert: IssuedCertificateRecord): CertificateEntry {
  return {
    studentName: cert.studentName,
    schoolName: cert.schoolName,
    panchayatName: cert.subDivisionName || cert.circleName,
    circleName: cert.circleName || cert.subDivisionName,
    groupLabel: `Group ${cert.groupCode} (${cert.gender})`,
    groupCode: cert.groupCode,
    gender: cert.gender,
    place: cert.place,
    eventName: cert.eventName,
    eventId: cert.eventId,
    chestNumber: cert.chestNumber,
    performance: cert.performance,
    certificateNumber: cert.certCode,
    slNo: cert.slNo,
    photoDataUrl: cert.photoDataUrl || '',
    issueDate: cert.issueDate || '24/12/2026',
  };
}

export function CertificateVerifyPage() {
  const { showToast } = useToast();

  const initialCode = readInitialCertCode();
  const initialChest = readInitialChest();

  const [lookupMode, setLookupMode] = useState<LookupMode>(() => (initialCode ? 'code' : 'chest'));
  const [chestInput, setChestInput] = useState<string>(() => initialChest);
  const [codeInput, setCodeInput] = useState<string>(() => initialCode);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notFoundText, setNotFoundText] = useState<string | null>(null);
  const [foundCerts, setFoundCerts] = useState<IssuedCertificateRecord[]>([]);
  const [selectedCertId, setSelectedCertId] = useState<string | null>(null);
  const [foundTeacherCert, setFoundTeacherCert] = useState<TeacherAppreciationCertificateRecord | null>(null);
  const [studentCertLayout, setStudentCertLayout] = useState<StudentCertificateLayout>(
    () => loadStudentCertLayoutLocal() ?? DEFAULT_STUDENT_CERT_LAYOUT
  );
  const [teacherCertLayout, setTeacherCertLayout] = useState<TeacherCertificateLayout>(
    () => loadTeacherCertLayoutLocal() ?? DEFAULT_TEACHER_CERT_LAYOUT
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const teacherCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchStudentCertLayout().then(({ layout }) => {
      if (active) setStudentCertLayout(layout);
    });
    void fetchTeacherCertLayout().then(({ layout }) => {
      if (active) setTeacherCertLayout(layout);
    });
    return () => {
      active = false;
    };
  }, []);

  // Camera QR Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeCert =
    foundCerts.find((c) => c.id === selectedCertId) ?? foundCerts[0] ?? null;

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

  const verifyByCode = useCallback(async (rawCode: string) => {
    const cleaned = extractCertCodeFromQr(rawCode);
    if (cleaned.length < 6) {
      setErrorMsg('Please enter a valid Certificate ID (for example: N24P-2026-E01-1ST-XXXX or N24P-VOL-2026-XXXXXX).');
      setNotFoundText(null);
      setFoundCerts([]);
      setFoundTeacherCert(null);
      return;
    }
    setLookupMode('code');
    setCodeInput(cleaned);
    setLoading(true);
    setErrorMsg(null);
    setNotFoundText(null);
    try {
      const prefersTeacher = cleaned.startsWith('N24P-VOL-');
      if (prefersTeacher) {
        const tSnap = await getDoc(doc(db, 'teacherCertificates', cleaned));
        if (tSnap.exists()) {
          const rec: TeacherAppreciationCertificateRecord = {
            id: tSnap.id,
            ...(tSnap.data() as Omit<TeacherAppreciationCertificateRecord, 'id'>),
          };
          setFoundCerts([]);
          setSelectedCertId(null);
          setFoundTeacherCert(rec);
          return;
        }
      }

      const snap = await getDoc(doc(db, 'issuedCertificates', cleaned));
      if (snap.exists()) {
        const record: IssuedCertificateRecord = {
          id: snap.id,
          ...(snap.data() as Omit<IssuedCertificateRecord, 'id'>),
        };
        setFoundTeacherCert(null);
        setFoundCerts([record]);
        setSelectedCertId(record.id);
        return;
      }

      // Fallback check in teacherCertificates for non-VOL custom teacher codes
      if (!prefersTeacher) {
        const tSnap = await getDoc(doc(db, 'teacherCertificates', cleaned));
        if (tSnap.exists()) {
          const rec: TeacherAppreciationCertificateRecord = {
            id: tSnap.id,
            ...(tSnap.data() as Omit<TeacherAppreciationCertificateRecord, 'id'>),
          };
          setFoundCerts([]);
          setSelectedCertId(null);
          setFoundTeacherCert(rec);
          return;
        }
      }

      setFoundCerts([]);
      setSelectedCertId(null);
      setFoundTeacherCert(null);
      setNotFoundText(`No issued certificate was found for code "${cleaned}".`);
    } catch (err) {
      setFoundCerts([]);
      setSelectedCertId(null);
      setFoundTeacherCert(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to verify certificate right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const verifyByChest = useCallback(async (rawChest: string) => {
    const trimmed = rawChest.trim().toUpperCase();
    const norm = normalizeChestNumberForLookup(trimmed);
    if (norm.length < 2) {
      setErrorMsg('Please enter a valid participant Chest Number (for example: B-104).');
      setNotFoundText(null);
      setFoundCerts([]);
      return;
    }
    setLookupMode('chest');
    setChestInput(trimmed);
    setLoading(true);
    setErrorMsg(null);
    setNotFoundText(null);
    setFoundTeacherCert(null);
    try {
      const q = query(
        collection(db, 'issuedCertificates'),
        where('published', '==', true),
        where('chestNumberNorm', '==', norm),
        limit(20)
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        setFoundCerts([]);
        setSelectedCertId(null);
        setNotFoundText(
          `No published winner certificate found for Chest Number "${trimmed}". Certificates appear automatically once the event result is published.`
        );
        return;
      }
      const records = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<IssuedCertificateRecord, 'id'>) }))
        .sort((a, b) => a.place.localeCompare(b.place) || a.eventName.localeCompare(b.eventName));
      setFoundCerts(records);
      setSelectedCertId(records[0].id);
    } catch (err) {
      setFoundCerts([]);
      setSelectedCertId(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to search certificates by Chest Number right now.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-lookup from URL params (?code=... or ?chest=...)
  useEffect(() => {
    const urlCode = readInitialCertCode();
    const urlChest = readInitialChest();
    if (urlCode) {
      void verifyByCode(urlCode);
    } else if (urlChest) {
      void verifyByChest(urlChest);
    }
    return () => stopCamera();
  }, [verifyByCode, verifyByChest, stopCamera]);

  // Paint live official certificate preview whenever activeCert changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeCert) return;
    let cancelled = false;
    const entry = toCertificateEntry(activeCert);
    void drawCertificateOnCanvas(canvas, entry, {
      ...DEFAULT_CERTIFICATE_OPTIONS,
      printMode: 'full',
      eventDate: activeCert.issueDate || '24/12/2026',
      layout: studentCertLayout,
    }).catch(() => {
      if (!cancelled) {
        // Ignore transient paint failure
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeCert, studentCertLayout]);

  // Paint live official Teacher Certificate of Appreciation preview when found
  useEffect(() => {
    const canvas = teacherCanvasRef.current;
    if (!canvas || !foundTeacherCert) return;
    let cancelled = false;
    const entry: TeacherCertificateEntry = {
      certCode: foundTeacherCert.certCode,
      teacherName: foundTeacherCert.teacherName,
      assignedWork: foundTeacherCert.assignedWork,
      schoolOrUnit: foundTeacherCert.schoolOrUnit,
      circleOrSubDivision: foundTeacherCert.circleOrSubDivision,
      issueDate: foundTeacherCert.issueDate || '24/12/2026',
    };
    void drawTeacherCertificateOnCanvas(canvas, entry, {
      printMode: 'full',
      blankMode: false,
      layout: teacherCertLayout,
    }).catch(() => {
      if (!cancelled) {
        // Ignore transient paint failure
      }
    });
    return () => {
      cancelled = true;
    };
  }, [foundTeacherCert, teacherCertLayout]);

  const startCamera = async () => {
    setScannerError(null);
    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setScannerError(
        'Camera QR scanning is not supported on this browser. Please type the Certificate ID or scan the QR code directly with your phone camera app.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      const attachAndScan = () => {
        const video = videoRef.current;
        if (!video) {
          rafRef.current = window.requestAnimationFrame(attachAndScan);
          return;
        }
        video.srcObject = stream;
        void video.play().catch(() => {});

        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const scanTick = async () => {
          if (!streamRef.current) return;
          if (video.readyState >= 2) {
            try {
              const codes = await detector.detect(video);
              const hit = codes.find((c) => c.rawValue)?.rawValue;
              if (hit) {
                stopCamera();
                void verifyByCode(hit);
                return;
              }
            } catch {
              // Ignore single-frame detection errors
            }
          }
          rafRef.current = window.requestAnimationFrame(() => {
            void scanTick();
          });
        };
        rafRef.current = window.requestAnimationFrame(() => {
          void scanTick();
        });
      };
      attachAndScan();
    } catch {
      setScannerError('Camera access was denied or unavailable. Enter the Certificate ID or Chest Number manually.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeCert) return;
    setDownloading(true);
    try {
      await generateSingleCertificatePdf(toCertificateEntry(activeCert), {
        ...DEFAULT_CERTIFICATE_OPTIONS,
        printMode: 'full',
        eventDate: activeCert.issueDate || '24/12/2026',
        layout: studentCertLayout,
      });
      showToast({
        title: 'Digital Certificate Downloaded',
        message: `${activeCert.studentName} — ${activeCert.place} Place (${activeCert.eventName})`,
      });
    } catch (err) {
      showToast({
        title: 'Download Failed',
        message: err instanceof Error ? err.message : 'Unable to generate PDF certificate.',
        variant: 'error',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyVerifyLink = async () => {
    if (!activeCert) return;
    const url = `${OFFICIAL_VERIFY_BASE_URL}?code=${encodeURIComponent(activeCert.certCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
      showToast({ title: 'Verification Link Copied', message: activeCert.certCode });
    } catch {
      showToast({ title: 'Copy Failed', message: url, variant: 'warning' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lookupMode === 'chest') {
      void verifyByChest(chestInput);
    } else {
      void verifyByCode(codeInput);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-saffron">
          <Award className="size-4" />
          <span>DPSC North 24 Parganas · 42nd Annual Sports 2026</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ochre-deep tracking-tight">
          Digital Certificate Verification &amp; Download
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          Verify authenticity and instantly download official merit certificates using the participant&apos;s <strong>Chest Number</strong> or by scanning the certificate&apos;s <strong>QR Code</strong>.
        </p>
      </div>

      {/* Lookup Card */}
      <div className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-7 space-y-5 max-w-3xl mx-auto">
        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface border border-line">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setLookupMode('chest');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
              lookupMode === 'chest'
                ? 'bg-white text-ochre-deep shadow-xs border border-line'
                : 'text-ink-muted hover:text-ochre-deep'
            }`}
          >
            <Hash className="size-4 text-saffron" />
            By Chest Number
          </button>
          <button
            type="button"
            onClick={() => {
              setLookupMode('code');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
              lookupMode === 'code'
                ? 'bg-white text-ochre-deep shadow-xs border border-line'
                : 'text-ink-muted hover:text-ochre-deep'
            }`}
          >
            <QrCode className="size-4 text-saffron" />
            By QR / Certificate ID
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          {lookupMode === 'chest' ? (
            <input
              type="text"
              value={chestInput}
              onChange={(e) => setChestInput(e.target.value.toUpperCase())}
              placeholder="Enter Chest Number (e.g. B-104)"
              className="flex-1 px-4 py-3 rounded-xl border border-line bg-surface font-mono font-bold text-ochre-deep placeholder:text-ink-muted/60 focus:outline-none focus:border-saffron"
              autoComplete="off"
            />
          ) : (
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter Certificate Code (e.g. N24P-2026-E01-1ST-XXXX)"
              className="flex-1 px-4 py-3 rounded-xl border border-line bg-surface font-mono font-bold text-ochre-deep placeholder:text-ink-muted/60 focus:outline-none focus:border-saffron"
              autoComplete="off"
            />
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-sm font-bold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              {loading ? 'Searching...' : 'Verify & Find'}
            </button>

            {lookupMode === 'code' && (
              <button
                type="button"
                onClick={() => (scannerOpen ? stopCamera() : void startCamera())}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-line bg-surface hover:bg-saffron-soft text-ochre-deep text-sm font-bold whitespace-nowrap cursor-pointer"
                title="Scan Certificate QR Code using camera"
              >
                {scannerOpen ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
                <span className="hidden sm:inline">{scannerOpen ? 'Stop' : 'Scan QR'}</span>
              </button>
            )}
          </div>
        </form>

        {scannerError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{scannerError}</span>
          </div>
        )}

        {scannerOpen && (
          <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-line max-w-md mx-auto">
            <video ref={videoRef} playsInline muted className="w-full h-auto block aspect-video object-cover" />
            <div className="absolute inset-0 pointer-events-none border-2 border-amber-400/70 m-8 rounded-lg" />
            <p className="text-center text-[11px] font-semibold text-white bg-slate-900/90 py-2">
              Point camera at the QR code on the left side of the certificate
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {notFoundText && (
          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-950">
            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{notFoundText}</span>
          </div>
        )}
      </div>

      {/* Multiple certificates switcher (if student won multiple events) */}
      {foundCerts.length > 1 && (
        <div className="max-w-5xl mx-auto space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-ochre-deep">
            {foundCerts.length} Certificates Found for Chest No. {foundCerts[0].chestNumber}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {foundCerts.map((cert) => {
              const selected = activeCert?.id === cert.id;
              return (
                <button
                  key={cert.id}
                  type="button"
                  onClick={() => setSelectedCertId(cert.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-saffron-soft border-saffron shadow-xs'
                      : 'bg-white border-line hover:border-saffron/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-extrabold text-saffron uppercase">
                      {cert.place} Place
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-ink-muted">
                      {cert.slNo}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-ochre-deep">{cert.eventName}</p>
                  <p className="text-xs text-ink-muted">
                    Group {cert.groupCode} ({cert.gender})
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Verified Result + Live Official Certificate Canvas + Download */}
      {activeCert && (
        <div className="space-y-6">
          {/* Verified Summary Banner */}
          <div className="bg-emerald-50/90 border-2 border-emerald-500/45 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col md:flex-row gap-5 items-start md:items-center justify-between">
              <div className="flex items-start gap-4">
                {activeCert.photoDataUrl ? (
                  <img
                    src={activeCert.photoDataUrl}
                    alt={activeCert.studentName}
                    className="size-20 sm:size-24 rounded-xl object-cover border-2 border-white shadow-sm shrink-0"
                  />
                ) : (
                  <div className="size-20 sm:size-24 rounded-xl bg-emerald-100 border-2 border-white shadow-sm flex items-center justify-center shrink-0">
                    <User className="size-8 text-emerald-700/70" />
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                    {activeCert.published ? (
                      <>
                        <CheckCircle2 className="size-4 text-emerald-600" />
                        <span>Authentic Official Certificate · Verified</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-4 text-amber-700" />
                        <span className="text-amber-800">Draft Record (Admin Preview)</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-ochre-deep">
                    {activeCert.studentName}
                  </h2>
                  <p className="text-sm font-medium text-ink">
                    {activeCert.schoolName}
                    {activeCert.circleName ? ` · ${activeCert.circleName} Circle` : ''}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
                    <span>
                      <strong className="text-ochre-deep">{activeCert.place} Place</strong> · {activeCert.eventName}
                    </span>
                    <span>
                      Group {activeCert.groupCode} ({activeCert.gender})
                    </span>
                    {activeCert.chestNumber && (
                      <span className="font-mono font-bold text-ochre-deep">
                        Chest: {activeCert.chestNumber}
                      </span>
                    )}
                    <span className="font-mono">Sl. No: {activeCert.slNo}</span>
                    <span className="font-mono">Date: {activeCert.issueDate}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap md:flex-col gap-2 shrink-0 w-full md:w-auto">
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadPdf()}
                  className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-ochre-deep hover:bg-ochre-dark text-white text-sm font-bold shadow-sm disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {downloading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Download className="size-4" />
                  )}
                  {downloading ? 'Preparing PDF...' : 'Download Certificate PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyVerifyLink()}
                  className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-bold hover:bg-emerald-100/60 whitespace-nowrap cursor-pointer"
                >
                  {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Verify Link'}
                </button>
              </div>
            </div>
          </div>

          {/* Live Official Certificate Preview */}
          <div className="bg-white border border-line rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-ochre-deep">
                Official Digital Certificate Preview (A4 Landscape)
              </span>
              <span className="font-mono text-[11px] font-semibold text-ink-muted bg-surface border border-line px-2.5 py-1 rounded-md">
                ID: {activeCert.certCode}
              </span>
            </div>
            <div className="rounded-xl overflow-hidden border border-line bg-amber-50/40">
              <canvas
                ref={canvasRef}
                className="w-full h-auto block"
                aria-label={`Official Certificate for ${activeCert.studentName}`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Verified Volunteer Teacher Certificate of Appreciation + Preview + Download */}
      {foundTeacherCert && (
        <div className="space-y-6">
          <div className="bg-emerald-50/90 border-2 border-emerald-500/45 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col md:flex-row gap-5 items-start md:items-center justify-between">
              <div className="flex items-start gap-4">
                <div className="size-16 sm:size-20 rounded-xl bg-amber-100 border-2 border-white shadow-sm flex items-center justify-center shrink-0">
                  <Award className="size-8 text-amber-800" />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                    {foundTeacherCert.published ? (
                      <>
                        <CheckCircle2 className="size-4 text-emerald-600" />
                        <span>Verified Certificate of Appreciation · Volunteer (Teacher)</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-4 text-amber-700" />
                        <span className="text-amber-800">Pending Admin Approval (Draft)</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-ochre-deep">
                    {foundTeacherCert.teacherName}
                  </h2>
                  <p className="text-sm font-semibold text-ink">
                    Assigned Work: <span className="text-ochre-deep">{foundTeacherCert.assignedWork}</span>
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
                    {foundTeacherCert.schoolOrUnit && <span>{foundTeacherCert.schoolOrUnit}</span>}
                    <span className="font-mono font-bold text-ochre-deep">
                      ID: {foundTeacherCert.certCode}
                    </span>
                    <span className="font-mono">Date: {foundTeacherCert.issueDate}</span>
                    <span>Issued by: Chairman, DPSC North 24 Parganas</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap md:flex-col gap-2 shrink-0 w-full md:w-auto">
                <button
                  type="button"
                  disabled={downloading}
                  onClick={async () => {
                    setDownloading(true);
                    try {
                      await generateSingleTeacherCertificatePdf(
                        {
                          certCode: foundTeacherCert.certCode,
                          teacherName: foundTeacherCert.teacherName,
                          assignedWork: foundTeacherCert.assignedWork,
                          schoolOrUnit: foundTeacherCert.schoolOrUnit,
                          circleOrSubDivision: foundTeacherCert.circleOrSubDivision,
                          issueDate: foundTeacherCert.issueDate || '24/12/2026',
                        },
                        { printMode: 'full', blankMode: false, layout: teacherCertLayout }
                      );
                      showToast({
                        title: 'Certificate Downloaded',
                        message: `${foundTeacherCert.teacherName} — ${foundTeacherCert.certCode}`,
                      });
                    } finally {
                      setDownloading(false);
                    }
                  }}
                  className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-ochre-deep hover:bg-ochre-dark text-white text-sm font-bold shadow-sm disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  {downloading ? 'Preparing PDF...' : 'Download Certificate PDF'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = buildTeacherCertVerifyUrl(foundTeacherCert.certCode);
                    try {
                      await navigator.clipboard.writeText(url);
                      setCopiedLink(true);
                      window.setTimeout(() => setCopiedLink(false), 2500);
                      showToast({ title: 'Verification Link Copied', message: foundTeacherCert.certCode });
                    } catch {
                      showToast({ title: 'Copy Failed', message: url, variant: 'warning' });
                    }
                  }}
                  className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-bold hover:bg-emerald-100/60 whitespace-nowrap cursor-pointer"
                >
                  {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedLink ? 'Link Copied' : 'Copy Verify Link'}
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-line rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-ochre-deep">
                Official Certificate of Appreciation Preview (A4 Landscape)
              </span>
              <span className="font-mono text-[11px] font-semibold text-ink-muted bg-surface border border-line px-2.5 py-1 rounded-md">
                ID: {foundTeacherCert.certCode}
              </span>
            </div>
            <div className="rounded-xl overflow-hidden border border-line bg-amber-50/40">
              <canvas
                ref={teacherCanvasRef}
                className="w-full h-auto block"
                aria-label={`Certificate of Appreciation for ${foundTeacherCert.teacherName}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
