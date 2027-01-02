import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  LogOut,
  Printer,
  RefreshCw,
  School,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { useFirebase } from '../context/FirebaseContext';
import { db, handleFirestoreError } from '../lib/firebase';
import { OperationType } from '../types/sports';
import { DPSC_OFFICE_ADDRESS } from '../data/dpscPortalData';
import {
  fetchSchoolsBlobCached,
  fetchTransferConfigCached,
  formatCountdown,
  formatDisplayDate,
  generateApplicationNo,
  isDeadlinePassed,
  normalizeIosmsId,
  normalizePan,
} from '../lib/transferHelpers';
import type {
  MasterSchoolEntry,
  MasterTeacher,
  TransferApplication,
  TransferConfig,
  TransferCustomField,
} from '../lib/transferTypes';
import { SearchableSchoolSelect } from '../components/transfer/SearchableSchoolSelect';

export function TransferPortalPage() {
  const { hasAdminConsoleAccess } = useFirebase();
  const [config, setConfig] = useState<TransferConfig | null>(null);
  const [schools, setSchools] = useState<MasterSchoolEntry[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [recheckingStatus, setRecheckingStatus] = useState(false);

  // Step A: Verification inputs
  const [iosmsInput, setIosmsInput] = useState('');
  const [dobInput, setDobInput] = useState('');
  const [panInput, setPanInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState('');

  // Verified state
  const [teacher, setTeacher] = useState<MasterTeacher | null>(null);
  const [existingApp, setExistingApp] = useState<TransferApplication | null>(null);

  // Step B: Preference selections
  const [pref1School, setPref1School] = useState<MasterSchoolEntry | null>(null);
  const [pref2Circle, setPref2Circle] = useState('');
  const [pref2School, setPref2School] = useState<MasterSchoolEntry | null>(null);
  const [pref3Circle, setPref3Circle] = useState('');
  const [pref3School, setPref3School] = useState<MasterSchoolEntry | null>(null);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string | number | boolean>>({});
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Step D: Acceptance & live countdown
  const [countdownTick, setCountdownTick] = useState(0);
  const [updatingAcceptance, setUpdatingAcceptance] = useState(false);
  const [acceptanceFeedback, setAcceptanceFeedback] = useState('');

  // Load cached transfer config (0 reads on repeat visits within 30 mins!)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const cfg = await fetchTransferConfigCached();
        if (mounted) setConfig(cfg);
      } catch (err) {
        console.warn('Could not load transfer config:', err);
      } finally {
        if (mounted) setLoadingConfig(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Countdown tick when allotment is published
  useEffect(() => {
    if (!existingApp?.allotmentPublished || !config?.acceptanceDeadline) return;
    const timer = window.setInterval(() => setCountdownTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [existingApp?.allotmentPublished, config?.acceptanceDeadline]);

  const countdown = useMemo(() => {
    void countdownTick;
    return formatCountdown(config?.acceptanceDeadline);
  }, [config?.acceptanceDeadline, countdownTick]);

  // Circles list from schools blob
  const allCircles = useMemo(() => {
    const set = new Set<string>();
    for (const s of schools) {
      if (s.circle && s.vacancies > 0) set.add(s.circle.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [schools]);

  const ownCircle = teacher?.circle?.trim() || '';
  const ownCircleUpper = ownCircle.toUpperCase();

  const pref1Schools = useMemo(
    () => schools.filter((s) => s.vacancies > 0 && s.circle.trim().toUpperCase() === ownCircleUpper),
    [schools, ownCircleUpper]
  );

  const pref2CircleOptions = useMemo(
    () => allCircles.filter((c) => c.toUpperCase() !== ownCircleUpper),
    [allCircles, ownCircleUpper]
  );

  const pref2Schools = useMemo(() => {
    if (!pref2Circle) return [];
    const target = pref2Circle.trim().toUpperCase();
    return schools.filter((s) => s.vacancies > 0 && s.circle.trim().toUpperCase() === target);
  }, [schools, pref2Circle]);

  const pref3CircleOptions = useMemo(
    () =>
      allCircles.filter(
        (c) =>
          c.toUpperCase() !== ownCircleUpper &&
          c.toUpperCase() !== pref2Circle.trim().toUpperCase()
      ),
    [allCircles, ownCircleUpper, pref2Circle]
  );

  const pref3Schools = useMemo(() => {
    if (!pref3Circle) return [];
    const target = pref3Circle.trim().toUpperCase();
    return schools.filter((s) => s.vacancies > 0 && s.circle.trim().toUpperCase() === target);
  }, [schools, pref3Circle]);

  // Step A handler: Strictly 2 single getDoc() reads (master_teachers/{id} + applications/{id})
  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const iosmsId = normalizeIosmsId(iosmsInput);
    const dobClean = dobInput.trim();
    const panClean = normalizePan(panInput);

    if (iosmsId.length < 3) {
      setAuthError('Please enter a valid IOSMS ID.');
      return;
    }
    if (!dobClean && !panClean) {
      setAuthError('Please enter either Date of Birth (YYYY-MM-DD) or PAN Number along with your IOSMS ID.');
      return;
    }

    setVerifying(true);
    try {
      // Ensure portal has not been disabled by admin
      const liveCfg = config || (await fetchTransferConfigCached());
      setConfig(liveCfg);
      if (liveCfg.portalEnabled === false && !hasAdminConsoleAccess) {
        setAuthError('This transfer portal is currently disabled by DPSC Administration.');
        return;
      }

      const [teacherSnap, appSnap] = await Promise.all([
        getDoc(doc(db, 'master_teachers', iosmsId)),
        getDoc(doc(db, 'applications', iosmsId)),
      ]);

      if (!teacherSnap.exists()) {
        setAuthError('IOSMS ID not found in the DPSC Surplus Teacher Master List.');
        return;
      }

      const tData = teacherSnap.data() as MasterTeacher;
      const dobMatches = Boolean(dobClean && tData.dob && tData.dob.trim() === dobClean);
      const panMatches = Boolean(panClean && tData.panNo && normalizePan(tData.panNo) === panClean);

      if (!dobMatches && !panMatches) {
        setAuthError('Verification failed. Date of Birth or PAN Number does not match our official record for this IOSMS ID.');
        return;
      }

      if (appSnap.exists()) {
        setTeacher(tData);
        setExistingApp(appSnap.data() as TransferApplication);
        return;
      }

      // No existing application — check if submission window is open
      if (!liveCfg.submissionOpen || isDeadlinePassed(liveCfg.submissionDeadline)) {
        setAuthError(
          liveCfg.submissionDeadline
            ? `Transfer preference submission is closed (Deadline: ${formatDisplayDate(liveCfg.submissionDeadline)}).`
            : 'Transfer preference submission window is currently closed by DPSC Administration.'
        );
        return;
      }

      // Load master schools blob from 30-min localStorage cache (or 1 Firestore read)
      const schoolList = await fetchSchoolsBlobCached();
      setSchools(schoolList);
      setTeacher(tData);
      setExistingApp(null);

      // Initialize custom field defaults
      const initAnswers: Record<string, string | number | boolean> = {};
      for (const f of liveCfg.customFields || []) {
        initAnswers[f.id] = f.type === 'checkbox' ? false : '';
      }
      setCustomAnswers(initAnswers);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        const refreshed = await fetchTransferConfigCached(true).catch(() => null);
        if (refreshed) {
          setConfig(refreshed);
          if (refreshed.portalEnabled === false && !hasAdminConsoleAccess) {
            setAuthError('This transfer portal has been disabled by DPSC Administration.');
            return;
          }
        }
      }
      handleFirestoreError(err, OperationType.GET, `master_teachers/${iosmsId}`);
      setAuthError('Unable to verify credentials right now. Please check your internet connection and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacher || !config) return;
    setSubmitError('');

    if (!pref1School || !pref2School || !pref3School) {
      setSubmitError('Please select all 3 school preferences before submitting.');
      return;
    }

    // Validate required custom fields
    for (const f of config.customFields || []) {
      const val = customAnswers[f.id];
      if (f.required) {
        if (f.type === 'checkbox' && val !== true) {
          setSubmitError(`Please check the required field: "${f.label}".`);
          return;
        }
        if (f.type !== 'checkbox' && (val === undefined || String(val).trim() === '')) {
          setSubmitError(`Please fill out the required field: "${f.label}".`);
          return;
        }
      }
    }

    if (!declarationAccepted) {
      setSubmitError('Please confirm the declaration statement before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const applicationNo = generateApplicationNo();
      const payload = {
        iosmsId: teacher.iosmsId,
        applicationNo,
        name: teacher.name,
        dob: teacher.dob,
        circle: teacher.circle,
        presentSchool: teacher.presentSchool,
        presentDise: teacher.presentDise,
        joiningDate: teacher.joiningDate,
        mobile: teacher.mobile,
        pref1: {
          circle: pref1School.circle,
          schoolName: pref1School.schoolName,
          diseCode: pref1School.diseCode,
          medium: pref1School.medium,
        },
        pref2: {
          circle: pref2School.circle,
          schoolName: pref2School.schoolName,
          diseCode: pref2School.diseCode,
          medium: pref2School.medium,
        },
        pref3: {
          circle: pref3School.circle,
          schoolName: pref3School.schoolName,
          diseCode: pref3School.diseCode,
          medium: pref3School.medium,
        },
        customAnswers,
        status: 'SUBMITTED' as const,
        allotmentPublished: false,
        allottedSchool: '',
        allottedCircle: '',
        allottedDise: '',
        allottedPrefNo: 0,
        acceptanceStatus: '' as const,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'applications', teacher.iosmsId), payload);
      setExistingApp({
        ...payload,
        submittedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `applications/${teacher.iosmsId}`);
      setSubmitError('Could not submit your application. Submission may be closed or an application already exists.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptanceChoice = async (choice: 'ACCEPTED' | 'DECLINED') => {
    if (!existingApp || !config?.acceptanceOpen || countdown.expired) return;
    setUpdatingAcceptance(true);
    setAcceptanceFeedback('');
    try {
      await updateDoc(doc(db, 'applications', existingApp.iosmsId), {
        acceptanceStatus: choice,
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setExistingApp({
        ...existingApp,
        acceptanceStatus: choice,
        acceptedAt: new Date().toISOString(),
      });
      setAcceptanceFeedback(
        choice === 'ACCEPTED'
          ? 'Your acceptance of the allotted school has been recorded successfully.'
          : 'You have declined the allotted school. Your case will be reviewed by DPSC for further orders.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `applications/${existingApp.iosmsId}`);
      setAcceptanceFeedback('Could not update acceptance status. Please verify that the acceptance window is still open.');
    } finally {
      setUpdatingAcceptance(false);
    }
  };

  const handleLogout = () => {
    setTeacher(null);
    setExistingApp(null);
    setPref1School(null);
    setPref2Circle('');
    setPref2School(null);
    setPref3Circle('');
    setPref3School(null);
    setCustomAnswers({});
    setDeclarationAccepted(false);
    setAuthError('');
    setSubmitError('');
    setAcceptanceFeedback('');
  };

  const renderCustomField = (field: TransferCustomField) => {
    const val = customAnswers[field.id];
    const baseInputCls =
      'w-full px-3.5 py-2.5 rounded-lg border border-amber-300/80 bg-white text-sm focus:outline-none focus:border-[#D97706]';

    if (field.type === 'checkbox') {
      return (
        <label
          key={field.id}
          className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/60 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={val === true}
            onChange={(e) => setCustomAnswers((prev) => ({ ...prev, [field.id]: e.target.checked }))}
            className="size-4 accent-[#D97706] mt-0.5 shrink-0"
          />
          <span className="text-sm text-slate-800">
            {field.label}
            {field.required && <span className="text-red-600 ml-1">*</span>}
          </span>
        </label>
      );
    }

    if (field.type === 'select') {
      return (
        <div key={field.id} className="space-y-1">
          <label className="block text-xs font-bold text-slate-700">
            {field.label}
            {field.required && <span className="text-red-600 ml-1">*</span>}
          </label>
          <select
            required={field.required}
            value={String(val ?? '')}
            onChange={(e) => setCustomAnswers((prev) => ({ ...prev, [field.id]: e.target.value }))}
            className={baseInputCls}
          >
            <option value="">Select an option…</option>
            {(field.options || []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      );
    }

    return (
      <div key={field.id} className="space-y-1">
        <label className="block text-xs font-bold text-slate-700">
          {field.label}
          {field.required && <span className="text-red-600 ml-1">*</span>}
        </label>
        <input
          type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
          required={field.required}
          value={String(val ?? '')}
          onChange={(e) =>
            setCustomAnswers((prev) => ({
              ...prev,
              [field.id]: field.type === 'number' ? e.target.value : e.target.value,
            }))
          }
          className={baseInputCls}
        />
      </div>
    );
  };

  const verifyUrl =
    typeof window !== 'undefined' && existingApp
      ? `${window.location.origin}/#/verify/${existingApp.iosmsId}`
      : '';

  const effectiveStatus = (() => {
    if (!existingApp) return 'SUBMITTED';
    if (existingApp.status === 'OWN_MOTION') return 'OWN_MOTION';
    if (
      existingApp.allotmentPublished &&
      existingApp.status === 'ALLOTTED' &&
      (!existingApp.acceptanceStatus || existingApp.acceptanceStatus === 'PENDING') &&
      countdown.expired
    ) {
      return 'OWN_MOTION';
    }
    if (existingApp.acceptanceStatus === 'ACCEPTED') return 'ACCEPTED';
    if (existingApp.acceptanceStatus === 'DECLINED') return 'DECLINED';
    return existingApp.status;
  })();

  const submissionClosedNoLogin =
    config && (!config.submissionOpen || isDeadlinePassed(config.submissionDeadline));

  const portalDisabled = config?.portalEnabled === false;

  const handleRecheckPortalStatus = async () => {
    setRecheckingStatus(true);
    try {
      const fresh = await fetchTransferConfigCached(true);
      setConfig(fresh);
    } finally {
      setRecheckingStatus(false);
    }
  };

  if (loadingConfig) {
    return (
      <div className="min-h-[60vh] bg-[#FFFBF5] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-[#B45309]">
          <RefreshCw className="size-6 animate-spin" />
          <p className="text-sm font-semibold">Loading Transfer Portal…</p>
        </div>
      </div>
    );
  }

  if (portalDisabled && !hasAdminConsoleAccess) {
    return (
      <div className="min-h-[75vh] bg-[#FFFBF5] py-14 px-4 sm:px-6 flex items-center justify-center">
        <div className="max-w-lg w-full bg-white border border-amber-300 rounded-2xl shadow-sm overflow-hidden text-center">
          <div className="bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] px-6 py-6 text-white">
            <Lock className="size-9 mx-auto text-amber-100 mb-2" />
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-100">
              District Primary School Council · North 24 Parganas
            </p>
            <h1 className="font-serif text-2xl font-bold mt-1">
              Transfer Portal Currently Disabled
            </h1>
          </div>
          <div className="p-6 sm:p-8 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              The Willing Surplus Teacher Transfer Portal is currently turned off by DPSC Administration. Access is restricted until the portal is re-enabled.
            </p>
            <button
              type="button"
              disabled={recheckingStatus}
              onClick={() => void handleRecheckPortalStatus()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className={`size-4 ${recheckingStatus ? 'animate-spin' : ''}`} />
              {recheckingStatus ? 'Checking…' : 'Check Status Again'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] bg-[#FFFBF5] py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {portalDisabled && hasAdminConsoleAccess && (
          <div className="no-print rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-900 font-semibold flex items-center gap-2">
            <Lock className="size-4 text-red-700 shrink-0" />
            Portal is currently DISABLED for teachers. You are viewing this page in Admin mode.
          </div>
        )}

        {/* Institutional Banner Header (hidden in print receipt view) */}
        <header className="no-print bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#B45309] text-white rounded-2xl p-5 sm:p-7 shadow-md border border-[#F59E0B]/50">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-100">
                District Primary School Council · North 24 Parganas
              </p>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold leading-tight">
                Willing Surplus Teacher Transfer Portal
              </h1>
              <p className="text-xs sm:text-sm text-amber-50/90">
                Online Preference Submission, QR Acknowledgement &amp; Seniority Allotment Status
              </p>
            </div>
            {teacher && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/30 text-xs font-bold text-white shrink-0 cursor-pointer"
              >
                <LogOut className="size-3.5" />
                Exit Session
              </button>
            )}
          </div>
        </header>

        {/* STEP A: Credential Verification */}
        {!teacher && (
          <div className="space-y-5">
            {submissionClosedNoLogin && (
              <div className="rounded-xl bg-amber-50 border border-amber-400 p-4 flex items-start gap-3">
                <AlertTriangle className="size-5 text-[#B45309] shrink-0 mt-0.5" />
                <div className="text-sm text-amber-950 space-y-0.5">
                  <p className="font-bold">New Preference Submission Window is Closed</p>
                  <p className="text-xs text-amber-900">
                    {config?.submissionDeadline
                      ? `Deadline: ${formatDisplayDate(config.submissionDeadline)}. `
                      : ''}
                    Teachers who have already submitted may still sign in below to download their Acknowledgement Receipt or view Allotment Results.
                  </p>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => void handleVerify(e)}
              className="bg-white border border-amber-200 rounded-2xl shadow-sm p-5 sm:p-8 space-y-5"
            >
              <div className="space-y-1 border-b border-amber-100 pb-4">
                <div className="flex items-center gap-2 text-[#B45309]">
                  <ShieldCheck className="size-5" />
                  <span className="text-xs font-extrabold uppercase tracking-wider">
                    Step 1 · Teacher Credential Verification
                  </span>
                </div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">
                  Verify Your Surplus Teacher Record
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Enter your <strong>IOSMS ID</strong> along with either your <strong>Date of Birth</strong> or <strong>PAN Number</strong> (any 2 of 3 credentials must match).
                </p>
              </div>

              {authError && (
                <div className="rounded-lg bg-red-50 border border-red-300 px-4 py-3 text-sm text-red-900 flex items-start gap-2">
                  <XCircle className="size-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1 sm:col-span-3">
                  <label className="block text-xs font-bold text-slate-800">IOSMS ID *</label>
                  <input
                    type="text"
                    required
                    value={iosmsInput}
                    onChange={(e) => setIosmsInput(e.target.value.toUpperCase())}
                    placeholder="e.g. WB1234567"
                    className="w-full px-4 py-3 rounded-lg border border-amber-300 bg-white text-sm font-mono font-semibold uppercase tracking-wide focus:outline-none focus:border-[#D97706]"
                  />
                </div>
                <div className="space-y-1 sm:col-span-1">
                  <label className="block text-xs font-bold text-slate-800">
                    Date of Birth (YYYY-MM-DD)
                  </label>
                  <input
                    type="date"
                    value={dobInput}
                    onChange={(e) => setDobInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-amber-300 bg-white text-sm focus:outline-none focus:border-[#D97706]"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-800">
                    PAN Number (or leave blank if DOB entered)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={panInput}
                    onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                    placeholder="e.g. ABCDE1234F"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-amber-300 bg-white text-sm font-mono uppercase focus:outline-none focus:border-[#D97706]"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="size-3.5 text-[#D97706]" />
                  Secured direct verification against official DPSC records
                </p>
                <button
                  type="submit"
                  disabled={verifying || loadingConfig}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-extrabold cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <UserCheck className="size-4" />
                  {verifying ? 'Verifying Record…' : 'Verify & Proceed'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP B: Auto-Populated Profile & 3 School Preferences */}
        {teacher && !existingApp && (
          <form onSubmit={(e) => void handleSubmitApplication(e)} className="space-y-6">
            {/* Locked Read-Only Profile */}
            <section className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3">
                <div className="flex items-center gap-2">
                  <Lock className="size-4 text-[#B45309]" />
                  <h2 className="font-serif text-lg font-bold text-slate-900">
                    Verified Teacher Profile (Read-Only)
                  </h2>
                </div>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-amber-100 text-[#B45309]">
                  {teacher.iosmsId}
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                <div className="bg-amber-50/60 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Teacher Name</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">{teacher.name}</dd>
                </div>
                <div className="bg-amber-50/60 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Present Circle</dt>
                  <dd className="font-bold text-[#B45309] mt-0.5">{teacher.circle}</dd>
                </div>
                <div className="bg-amber-50/60 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Joining Date</dt>
                  <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                    {formatDisplayDate(teacher.joiningDate)}
                  </dd>
                </div>
                <div className="bg-amber-50/60 border border-amber-100 rounded-lg p-3 sm:col-span-2">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">
                    Present School &amp; DISE Code
                  </dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {teacher.presentSchool}{' '}
                    <span className="font-mono text-xs text-slate-600">
                      ({teacher.presentDise || 'N/A'})
                    </span>
                  </dd>
                </div>
                <div className="bg-amber-50/60 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Mobile No.</dt>
                  <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                    {teacher.mobile || '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* 3 Strict Searchable Preferences */}
            <section className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
              <div className="border-b border-amber-100 pb-3 space-y-1">
                <h2 className="font-serif text-lg font-bold text-slate-900 flex items-center gap-2">
                  <School className="size-5 text-[#D97706]" />
                  Select 3 Preferred Schools (Strict Circle Policy)
                </h2>
                <p className="text-xs text-slate-600">
                  Only schools with active vacancies (&gt; 0) are listed. Option 1 must be in your own circle; Options 2 &amp; 3 must be in two distinct other circles.
                </p>
              </div>

              {schools.length === 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-4 text-sm text-amber-950">
                  Master Schools list has not been uploaded by DPSC Administration yet. Please contact the DPSC office.
                </div>
              )}

              {/* Option 1: Own Circle */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                    Option 1 — Own Circle (Locked)
                  </p>
                  <span className="text-[11px] font-mono text-slate-600">
                    {pref1Schools.length} vacant school(s)
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">Circle (Locked)</label>
                    <input
                      type="text"
                      readOnly
                      value={ownCircle}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-100 text-sm font-semibold text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <SearchableSchoolSelect
                    label="Preferred School (Option 1) *"
                    schools={pref1Schools}
                    value={pref1School}
                    onChange={setPref1School}
                    disabled={pref1Schools.length === 0}
                  />
                </div>
              </div>

              {/* Option 2: Other Circle A */}
              <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                  Option 2 — Other Circle A
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">Select Circle A *</label>
                    <select
                      required
                      value={pref2Circle}
                      onChange={(e) => {
                        const next = e.target.value;
                        setPref2Circle(next);
                        setPref2School(null);
                        if (next && next.toUpperCase() === pref3Circle.toUpperCase()) {
                          setPref3Circle('');
                          setPref3School(null);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-amber-300/80 bg-white text-sm focus:outline-none focus:border-[#D97706]"
                    >
                      <option value="">Choose Circle A (excluding own)…</option>
                      {pref2CircleOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <SearchableSchoolSelect
                    label="Preferred School (Option 2) *"
                    schools={pref2Schools}
                    value={pref2School}
                    onChange={setPref2School}
                    disabled={!pref2Circle}
                    placeholder={pref2Circle ? 'Search school in Circle A…' : 'Select Circle A first'}
                  />
                </div>
              </div>

              {/* Option 3: Other Circle B */}
              <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                  Option 3 — Other Circle B
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">Select Circle B *</label>
                    <select
                      required
                      value={pref3Circle}
                      onChange={(e) => {
                        setPref3Circle(e.target.value);
                        setPref3School(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-amber-300/80 bg-white text-sm focus:outline-none focus:border-[#D97706]"
                    >
                      <option value="">Choose Circle B (excluding own &amp; Circle A)…</option>
                      {pref3CircleOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <SearchableSchoolSelect
                    label="Preferred School (Option 3) *"
                    schools={pref3Schools}
                    value={pref3School}
                    onChange={setPref3School}
                    disabled={!pref3Circle}
                    placeholder={pref3Circle ? 'Search school in Circle B…' : 'Select Circle B first'}
                  />
                </div>
              </div>
            </section>

            {/* Dynamic Custom Fields from transfer_config */}
            {config && config.customFields.length > 0 && (
              <section className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <h2 className="font-serif text-lg font-bold text-slate-900 border-b border-amber-100 pb-2.5">
                  Additional Required Information
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {config.customFields.map(renderCustomField)}
                </div>
              </section>
            )}

            {/* Declaration & Submit */}
            <section className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              {submitError && (
                <div className="rounded-lg bg-red-50 border border-red-300 px-4 py-3 text-sm text-red-900 flex items-start gap-2">
                  <XCircle className="size-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={declarationAccepted}
                  onChange={(e) => setDeclarationAccepted(e.target.checked)}
                  className="size-4 accent-[#D97706] mt-1 shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <strong>Declaration:</strong> I hereby declare that the 3 school preferences submitted above are final and submitted voluntarily as a willing surplus teacher under North 24 Parganas DPSC transfer norms.
                </span>
              </label>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting || schools.length === 0}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-extrabold cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <FileCheck2 className="size-4" />
                  {submitting ? 'Submitting Application…' : 'Submit Final Transfer Preferences'}
                </button>
              </div>
            </section>
          </form>
        )}

        {/* STEP C & D: Receipt + QR + Allotment Result */}
        {teacher && existingApp && (
          <div className="space-y-6">
            {/* Step D: Allotment Result Card (when published) */}
            {existingApp.allotmentPublished && (
              <section className="no-print bg-white border-2 border-[#D97706] rounded-2xl p-5 sm:p-6 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200 pb-3">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#B45309]">
                      Official Allotment Result Published
                    </p>
                    <h2 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">
                      {existingApp.status === 'ALLOTTED'
                        ? 'School Allotted as per Seniority & Vacancy'
                        : 'Pending Own-Motion / Manual Adjustment'}
                    </h2>
                  </div>
                  {config?.acceptanceDeadline && existingApp.status === 'ALLOTTED' && (
                    <div
                      className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 shrink-0 ${
                        countdown.expired
                          ? 'bg-red-100 text-red-900 border border-red-300'
                          : 'bg-amber-100 text-[#B45309] border border-amber-300'
                      }`}
                    >
                      <Clock className="size-3.5" />
                      {countdown.text}
                    </div>
                  )}
                </div>

                {existingApp.status === 'ALLOTTED' ? (
                  <div className="space-y-4">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                      <div className="sm:col-span-2 bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
                        <dt className="text-[11px] font-bold uppercase text-emerald-800">Allotted School</dt>
                        <dd className="font-bold text-emerald-950 text-base mt-0.5">
                          {existingApp.allottedSchool}
                        </dd>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
                        <dt className="text-[11px] font-bold uppercase text-emerald-800">Circle</dt>
                        <dd className="font-bold text-emerald-950 mt-0.5">{existingApp.allottedCircle}</dd>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
                        <dt className="text-[11px] font-bold uppercase text-emerald-800">
                          DISE · Preference
                        </dt>
                        <dd className="font-mono font-bold text-emerald-950 mt-0.5">
                          {existingApp.allottedDise || '—'} · Option {existingApp.allottedPrefNo || 1}
                        </dd>
                      </div>
                    </dl>

                    {acceptanceFeedback && (
                      <p className="rounded-lg bg-amber-50 border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-950">
                        {acceptanceFeedback}
                      </p>
                    )}

                    {effectiveStatus === 'OWN_MOTION' ? (
                      <div className="rounded-lg bg-red-50 border border-red-300 p-4 text-sm text-red-900">
                        <p className="font-extrabold">Status: OWN_MOTION</p>
                        <p className="text-xs mt-0.5">
                          The acceptance deadline has passed without confirmation. Your transfer is now{' '}
                          <strong>Subject to DPSC Own-Motion Transfer Order</strong>.
                        </p>
                      </div>
                    ) : existingApp.acceptanceStatus === 'ACCEPTED' ? (
                      <div className="rounded-lg bg-emerald-50 border border-emerald-300 p-4 flex items-center gap-2.5 text-emerald-900 text-sm font-bold">
                        <CheckCircle2 className="size-5 text-emerald-700 shrink-0" />
                        Allotted school ACCEPTED on {formatDisplayDate(existingApp.acceptedAt)}.
                      </div>
                    ) : existingApp.acceptanceStatus === 'DECLINED' ? (
                      <div className="rounded-lg bg-slate-100 border border-slate-300 p-4 flex items-center gap-2.5 text-slate-800 text-sm font-bold">
                        <XCircle className="size-5 text-slate-600 shrink-0" />
                        Allotted school DECLINED on {formatDisplayDate(existingApp.acceptedAt)}.
                      </div>
                    ) : (
                      config?.acceptanceOpen &&
                      !countdown.expired && (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            disabled={updatingAcceptance}
                            onClick={() => void handleAcceptanceChoice('ACCEPTED')}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-extrabold cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="size-4" />
                            Accept Allotted School
                          </button>
                          <button
                            type="button"
                            disabled={updatingAcceptance}
                            onClick={() => void handleAcceptanceChoice('DECLINED')}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-red-300 bg-white hover:bg-red-50 text-red-700 text-sm font-bold cursor-pointer disabled:opacity-60"
                          >
                            <XCircle className="size-4" />
                            Decline
                          </button>
                        </div>
                      )
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-700">
                    None of your 3 selected schools had remaining vacancies when your seniority rank was reached. Your application is marked{' '}
                    <strong>UNALLOTTED — Pending Own-Motion / Manual Adjustment</strong> by DPSC North 24 Parganas.
                  </p>
                )}
              </section>
            )}

            {/* Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-300 rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm text-amber-950 font-semibold">
                <CheckCircle2 className="size-5 text-emerald-700 shrink-0" />
                Application Recorded: <span className="font-mono font-bold">{existingApp.applicationNo}</span>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B45309] hover:bg-[#D97706] text-white text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                <Printer className="size-4" />
                Download / Print PDF Acknowledgement
              </button>
            </div>

            {/* Step C: Printable Official A4 Acknowledgement Receipt */}
            <article className="print-card bg-white border-2 border-amber-300/80 rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
              {/* Official Letterhead */}
              <div className="border-b-2 border-[#B45309] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#B45309]">
                    Government of West Bengal · School Education Department
                  </p>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">
                    District Primary School Council, North 24 Parganas
                  </h2>
                  <p className="text-xs text-slate-600">{DPSC_OFFICE_ADDRESS}</p>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#D97706] pt-1">
                    Willing Surplus Teacher Transfer — Official Acknowledgement Receipt
                  </p>
                </div>
                <div className="shrink-0 flex flex-col items-center p-2 border border-amber-200 rounded-lg bg-white">
                  {verifyUrl && <QRCodeSVG value={verifyUrl} size={92} level="M" />}
                  <span className="text-[9px] font-mono text-slate-500 mt-1">Scan to Verify</span>
                </div>
              </div>

              {/* Meta Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-amber-50/70 border border-amber-200 rounded-lg p-3.5">
                <div>
                  <span className="block text-slate-500 font-semibold">Application No.</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {existingApp.applicationNo}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 font-semibold">Submitted Timestamp</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatDisplayDate(existingApp.submittedAt)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 font-semibold">Current Status</span>
                  <span className="font-mono font-bold text-[#B45309]">{effectiveStatus}</span>
                </div>
              </div>

              {/* Teacher Profile Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#B45309] border-b border-amber-100 pb-1">
                  Teacher Particulars
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
                  <p><span className="text-slate-500">Name:</span> <strong>{existingApp.name}</strong></p>
                  <p><span className="text-slate-500">IOSMS ID:</span> <strong className="font-mono">{existingApp.iosmsId}</strong></p>
                  <p><span className="text-slate-500">Present Circle:</span> <strong>{existingApp.circle}</strong></p>
                  <p><span className="text-slate-500">Joining Date:</span> <strong className="font-mono">{formatDisplayDate(existingApp.joiningDate)}</strong></p>
                  <p className="sm:col-span-2"><span className="text-slate-500">Present School:</span> <strong>{existingApp.presentSchool}</strong> ({existingApp.presentDise || 'N/A'})</p>
                  <p><span className="text-slate-500">Date of Birth:</span> <strong className="font-mono">{formatDisplayDate(existingApp.dob)}</strong></p>
                  <p><span className="text-slate-500">Mobile:</span> <strong className="font-mono">{existingApp.mobile || '—'}</strong></p>
                </div>
              </div>

              {/* 3 Preferences Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#B45309] border-b border-amber-100 pb-1">
                  Submitted School Preferences
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm border-collapse border border-amber-200">
                    <thead>
                      <tr className="bg-amber-50 text-left">
                        <th className="p-2.5 border border-amber-200 font-bold">Preference</th>
                        <th className="p-2.5 border border-amber-200 font-bold">Circle</th>
                        <th className="p-2.5 border border-amber-200 font-bold">School Name</th>
                        <th className="p-2.5 border border-amber-200 font-bold">DISE Code</th>
                        <th className="p-2.5 border border-amber-200 font-bold">Medium</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: 'Option 1 (Own Circle)', data: existingApp.pref1 },
                        { label: 'Option 2 (Other Circle A)', data: existingApp.pref2 },
                        { label: 'Option 3 (Other Circle B)', data: existingApp.pref3 },
                      ].map((row) => (
                        <tr key={row.label}>
                          <td className="p-2.5 border border-amber-200 font-semibold">{row.label}</td>
                          <td className="p-2.5 border border-amber-200">{row.data?.circle || '—'}</td>
                          <td className="p-2.5 border border-amber-200 font-semibold">{row.data?.schoolName || '—'}</td>
                          <td className="p-2.5 border border-amber-200 font-mono">{row.data?.diseCode || '—'}</td>
                          <td className="p-2.5 border border-amber-200">{row.data?.medium || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Custom Answers */}
              {existingApp.customAnswers && Object.keys(existingApp.customAnswers).length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#B45309] border-b border-amber-100 pb-1">
                    Additional Declarations / Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                    {Object.entries(existingApp.customAnswers).map(([k, v]) => {
                      const label = config?.customFields.find((f) => f.id === k)?.label || k;
                      return (
                        <p key={k}>
                          <span className="text-slate-500">{label}:</span>{' '}
                          <strong>{typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v || '—')}</strong>
                        </p>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Declaration Footer */}
              <div className="pt-4 border-t border-amber-200 text-xs text-slate-600 space-y-2">
                <p>
                  <strong>Declaration:</strong> I hereby confirm that the preferences above were submitted voluntarily for the Willing Surplus Teacher Transfer process of District Primary School Council, North 24 Parganas. This is a system-generated acknowledgement receipt verified via QR code.
                </p>
                <p className="font-mono text-[10px] text-slate-400 break-all">
                  Verification URL: {verifyUrl}
                </p>
              </div>
            </article>
          </div>
        )}
      </div>
    </div>
  );
}
