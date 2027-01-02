import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Link2,
  Lock,
  LogIn,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { useFirebase } from '../context/FirebaseContext';
import { auth, db, handleFirestoreError } from '../lib/firebase';
import {
  clearTransferCaches,
  exportAllotmentPreviewToExcel,
  exportApplicationsToExcel,
  fetchSchoolsBlobCached,
  fetchTransferConfigCached,
  formatDisplayDate,
  isDeadlinePassed,
  parseSchoolsExcel,
  parseTeachersExcel,
  runSeniorityAllotment,
} from '../lib/transferHelpers';
import {
  DEFAULT_TRANSFER_CONFIG,
  type AllotmentPreviewSummary,
  type CustomFieldType,
  type MasterSchoolEntry,
  type MasterTeacher,
  type TransferApplication,
  type TransferConfig,
  type TransferCustomField,
} from '../lib/transferTypes';
import { OperationType } from '../types/sports';

type AdminTransferTab = 'settings' | 'uploads' | 'applications' | 'allotment';

const BATCH_SIZE = 400;

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(localVal: string): string {
  if (!localVal) return '';
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}

function downloadSampleTeachersTemplate(): void {
  const rows = [
    {
      iosmsId: 'WB24P00101',
      name: 'Sample Teacher One',
      dob: '1986-04-15',
      panNo: 'ABCDE1234F',
      circle: 'Barasat',
      presentSchool: 'Sample Primary School A',
      presentDise: '19110100101',
      joiningDate: '2011-02-10',
      mobile: '9830000001',
      isSurplus: 'TRUE',
    },
    {
      iosmsId: 'WB24P00102',
      name: 'Sample Teacher Two',
      dob: '1989-11-22',
      panNo: 'FGHIJ5678K',
      circle: 'Bongaon',
      presentSchool: 'Sample Primary School B',
      presentDise: '19110200202',
      joiningDate: '2014-07-01',
      mobile: '9830000002',
      isSurplus: 'TRUE',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'master_teachers');
  XLSX.writeFile(wb, 'master_teachers_template.xlsx');
}

function downloadSampleSchoolsTemplate(): void {
  const rows = [
    {
      circle: 'Barasat',
      schoolName: 'Barasat Model FP School',
      diseCode: '19110101001',
      medium: 'Bengali',
      vacancies: 2,
    },
    {
      circle: 'Basirhat',
      schoolName: 'Basirhat Town Primary School',
      diseCode: '19110302002',
      medium: 'Bengali',
      vacancies: 1,
    },
    {
      circle: 'Bongaon',
      schoolName: 'Bongaon Vidyalaya Primary',
      diseCode: '19110203003',
      medium: 'Bengali',
      vacancies: 3,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'master_schools');
  XLSX.writeFile(wb, 'master_schools_template.xlsx');
}

function sanitizeFieldId(raw: string, fallbackIdx: number): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  return cleaned || `field_${fallbackIdx + 1}`;
}

export function TransferAdminPage({
  onBackToMainAdmin,
  onOpenPublicPortal,
}: {
  onBackToMainAdmin?: () => void;
  onOpenPublicPortal?: () => void;
}) {
  const { user, authReady, roleLoading, hasAdminConsoleAccess, signOutUser } = useFirebase();

  // Admin Login Form (Firebase Email/Password)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Tabs & Feedback
  const [activeTab, setActiveTab] = useState<AdminTransferTab>('settings');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Tab 1: Config & Custom Fields
  const [configLoading, setConfigLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [togglingPortal, setTogglingPortal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [portalEnabled, setPortalEnabled] = useState(DEFAULT_TRANSFER_CONFIG.portalEnabled);
  const [submissionOpen, setSubmissionOpen] = useState(DEFAULT_TRANSFER_CONFIG.submissionOpen);
  const [submissionDeadlineLocal, setSubmissionDeadlineLocal] = useState('');
  const [acceptanceOpen, setAcceptanceOpen] = useState(DEFAULT_TRANSFER_CONFIG.acceptanceOpen);
  const [acceptanceDeadlineLocal, setAcceptanceDeadlineLocal] = useState('');
  const [customFields, setCustomFields] = useState<TransferCustomField[]>([]);
  const [savedConfig, setSavedConfig] = useState<TransferConfig>(DEFAULT_TRANSFER_CONFIG);

  // New Custom Field Draft
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldId, setNewFieldId] = useState('');
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>('text');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptionsText, setNewFieldOptionsText] = useState('');

  // Tab 2: Excel Data Uploads
  const teacherInputRef = useRef<HTMLInputElement | null>(null);
  const schoolInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedTeachers, setParsedTeachers] = useState<MasterTeacher[]>([]);
  const [teacherFileName, setTeacherFileName] = useState('');
  const [uploadingTeachers, setUploadingTeachers] = useState(false);
  const [teacherProgress, setTeacherProgress] = useState<{ done: number; total: number } | null>(null);

  const [parsedSchools, setParsedSchools] = useState<MasterSchoolEntry[]>([]);
  const [schoolFileName, setSchoolFileName] = useState('');
  const [uploadingSchools, setUploadingSchools] = useState(false);
  const [liveSchoolsCount, setLiveSchoolsCount] = useState<number | null>(null);
  const [liveSchoolsVacancies, setLiveSchoolsVacancies] = useState<number | null>(null);

  // Tab 3: Applications Dashboard (Manual Fetch — zero onSnapshot)
  const [applications, setApplications] = useState<TransferApplication[]>([]);
  const [fetchingApps, setFetchingApps] = useState(false);
  const [appsFetchedOnce, setAppsFetchedOnce] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [appCircleFilter, setAppCircleFilter] = useState('ALL');
  const [appStatusFilter, setAppStatusFilter] = useState('ALL');
  const [appAcceptFilter, setAppAcceptFilter] = useState('ALL');

  // Tab 4: Auto-Allotment Engine
  const [allotmentPreview, setAllotmentPreview] = useState<AllotmentPreviewSummary | null>(null);
  const [runningPreview, setRunningPreview] = useState(false);
  const [pushingAllotment, setPushingAllotment] = useState(false);
  const [pushProgress, setPushProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmPushLive, setConfirmPushLive] = useState(false);
  const [markingOwnMotion, setMarkingOwnMotion] = useState(false);
  const [confirmOwnMotion, setConfirmOwnMotion] = useState(false);

  const showMsg = (type: 'success' | 'error' | 'info', text: string) => {
    setStatusMessage({ type, text });
  };

  const loadConfigAndSchoolsMeta = useCallback(async (forceRefresh = false) => {
    setConfigLoading(true);
    try {
      const [cfg, schools] = await Promise.all([
        fetchTransferConfigCached(forceRefresh),
        fetchSchoolsBlobCached(forceRefresh),
      ]);
      setSavedConfig(cfg);
      setPortalEnabled(cfg.portalEnabled !== false);
      setSubmissionOpen(cfg.submissionOpen);
      setSubmissionDeadlineLocal(toDatetimeLocalValue(cfg.submissionDeadline));
      setAcceptanceOpen(cfg.acceptanceOpen);
      setAcceptanceDeadlineLocal(toDatetimeLocalValue(cfg.acceptanceDeadline));
      setCustomFields(cfg.customFields || []);
      setLiveSchoolsCount(schools.length);
      setLiveSchoolsVacancies(schools.reduce((sum, s) => sum + (Number(s.vacancies) || 0), 0));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'settings/transfer_config');
      showMsg('error', 'Failed to load current transfer configuration.');
    } finally {
      setConfigLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && hasAdminConsoleAccess) {
      void loadConfigAndSchoolsMeta(false);
    }
  }, [authReady, hasAdminConsoleAccess, loadConfigAndSchoolsMeta]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const email = loginEmail.trim();
    if (!email || !loginPassword) {
      setLoginError('Please enter both admin email and password.');
      return;
    }
    setLoginBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, loginPassword);
      setLoginPassword('');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setLoginError('Invalid admin email or password.');
      } else if (code === 'auth/too-many-requests') {
        setLoginError('Too many failed attempts. Please wait a few minutes and try again.');
      } else {
        setLoginError('Unable to sign in. Verify your credentials and ensure Email/Password sign-in is enabled.');
      }
    } finally {
      setLoginBusy(false);
    }
  };

  // Tab 1 Handlers
  const handleAddCustomField = () => {
    const label = newFieldLabel.trim().slice(0, 160);
    if (!label) {
      showMsg('error', 'Please enter a label for the custom field.');
      return;
    }
    if (customFields.length >= 25) {
      showMsg('error', 'Maximum 25 custom fields are allowed.');
      return;
    }
    const baseId = sanitizeFieldId(newFieldId || label, customFields.length);
    const uniqueId = customFields.some((f) => f.id === baseId)
      ? `${baseId}_${customFields.length + 1}`
      : baseId;

    const options =
      newFieldType === 'select'
        ? newFieldOptionsText
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
            .slice(0, 50)
        : undefined;

    if (newFieldType === 'select' && (!options || options.length === 0)) {
      showMsg('error', 'Please provide at least one comma-separated option for a dropdown field.');
      return;
    }

    const field: TransferCustomField = {
      id: uniqueId,
      label,
      type: newFieldType,
      required: newFieldRequired,
      ...(options ? { options } : {}),
    };
    setCustomFields((prev) => [...prev, field]);
    setNewFieldLabel('');
    setNewFieldId('');
    setNewFieldType('text');
    setNewFieldRequired(false);
    setNewFieldOptionsText('');
    showMsg('info', `Added "${label}" to draft. Click "Save Control Settings" to publish.`);
  };

  const handleMoveField = (index: number, direction: -1 | 1) => {
    setCustomFields((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleUpdateField = (index: number, patch: Partial<TransferCustomField>) => {
    setCustomFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };

  const handleDeleteField = (index: number) => {
    setCustomFields((prev) => prev.filter((_, i) => i !== index));
  };

  const handleTogglePortalEnabled = async () => {
    if (!user) return;
    const nextEnabled = !savedConfig.portalEnabled;
    setTogglingPortal(true);
    try {
      const payload = {
        portalEnabled: nextEnabled,
        submissionOpen: Boolean(savedConfig.submissionOpen),
        submissionDeadline: String(savedConfig.submissionDeadline || '').slice(0, 40),
        acceptanceOpen: Boolean(savedConfig.acceptanceOpen),
        acceptanceDeadline: String(savedConfig.acceptanceDeadline || '').slice(0, 40),
        customFields: savedConfig.customFields || [],
        updatedBy: (user.email || user.uid || 'admin').slice(0, 128),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'settings', 'transfer_config'), payload);
      clearTransferCaches();
      setPortalEnabled(nextEnabled);
      setSavedConfig({ ...savedConfig, portalEnabled: nextEnabled, updatedBy: payload.updatedBy });
      showMsg(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? 'Transfer Portal is now ENABLED (accessible only via direct link and Admin).'
          : 'Transfer Portal is now DISABLED. Teachers cannot access or verify records until re-enabled.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/transfer_config');
      showMsg('error', 'Failed to update portal enabled status.');
    } finally {
      setTogglingPortal(false);
    }
  };

  const handleCopyPortalLink = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/#/transfer` : '/#/transfer';
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showMsg('info', `Copy this direct portal link: ${url}`);
    }
  };

  const handleSaveConfig = async () => {
    if (!user) return;
    setSavingConfig(true);
    try {
      const cleanedFields: TransferCustomField[] = customFields.slice(0, 25).map((f, idx) => {
        const base: TransferCustomField = {
          id: sanitizeFieldId(f.id || f.label, idx),
          label: f.label.trim().slice(0, 160) || `Field ${idx + 1}`,
          type: f.type,
          required: Boolean(f.required),
        };
        if (f.type === 'select') {
          base.options = (f.options || [])
            .map((o) => String(o).trim())
            .filter(Boolean)
            .slice(0, 50);
        }
        return base;
      });

      const payload = {
        portalEnabled: Boolean(portalEnabled),
        submissionOpen: Boolean(submissionOpen),
        submissionDeadline: fromDatetimeLocalValue(submissionDeadlineLocal).slice(0, 40),
        acceptanceOpen: Boolean(acceptanceOpen),
        acceptanceDeadline: fromDatetimeLocalValue(acceptanceDeadlineLocal).slice(0, 40),
        customFields: cleanedFields,
        updatedBy: (user.email || user.uid || 'admin').slice(0, 128),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'settings', 'transfer_config'), payload);
      clearTransferCaches();
      setSavedConfig({
        portalEnabled: payload.portalEnabled,
        submissionOpen: payload.submissionOpen,
        submissionDeadline: payload.submissionDeadline,
        acceptanceOpen: payload.acceptanceOpen,
        acceptanceDeadline: payload.acceptanceDeadline,
        customFields: cleanedFields,
        updatedBy: payload.updatedBy,
      });
      setCustomFields(cleanedFields);
      showMsg('success', 'Transfer control settings and custom form fields saved and cache cleared.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/transfer_config');
      showMsg('error', 'Could not save transfer settings. Check Firestore permissions and try again.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRefreshCaches = async () => {
    setRefreshingCache(true);
    try {
      clearTransferCaches();
      await loadConfigAndSchoolsMeta(true);
      showMsg('success', 'Local cache cleared and fresh config & master schools loaded from Firestore.');
    } finally {
      setRefreshingCache(false);
    }
  };

  // Tab 2 Handlers
  const handleSelectTeachersFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const list = await parseTeachersExcel(file);
      setParsedTeachers(list);
      setTeacherFileName(file.name);
      if (list.length === 0) {
        showMsg('error', 'No valid teacher rows found. Required columns: iosmsId, name, circle, presentSchool.');
      } else {
        showMsg('info', `Parsed ${list.length} valid surplus teacher record(s) from ${file.name}.`);
      }
    } catch {
      showMsg('error', 'Unable to read the teachers Excel file. Please upload a valid .xlsx or .csv file.');
    } finally {
      if (teacherInputRef.current) teacherInputRef.current.value = '';
    }
  };

  const handleUploadTeachersBatch = async () => {
    if (parsedTeachers.length === 0) return;
    setUploadingTeachers(true);
    setTeacherProgress({ done: 0, total: parsedTeachers.length });
    try {
      for (let i = 0; i < parsedTeachers.length; i += BATCH_SIZE) {
        const chunk = parsedTeachers.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        for (const t of chunk) {
          batch.set(doc(db, 'master_teachers', t.iosmsId), {
            iosmsId: t.iosmsId,
            name: t.name.slice(0, 140),
            dob: t.dob.slice(0, 20),
            panNo: t.panNo.slice(0, 20),
            circle: t.circle.slice(0, 120),
            presentSchool: t.presentSchool.slice(0, 200),
            presentDise: t.presentDise.slice(0, 32),
            joiningDate: t.joiningDate.slice(0, 20),
            mobile: t.mobile.slice(0, 24),
            isSurplus: Boolean(t.isSurplus),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setTeacherProgress({ done: Math.min(i + chunk.length, parsedTeachers.length), total: parsedTeachers.length });
      }
      showMsg(
        'success',
        `Successfully uploaded ${parsedTeachers.length} master teacher record(s) in batches of ${BATCH_SIZE}.`
      );
      setParsedTeachers([]);
      setTeacherFileName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'master_teachers');
      showMsg('error', 'Failed while uploading teachers batch. Check permissions and retry.');
    } finally {
      setUploadingTeachers(false);
    }
  };

  const handleSelectSchoolsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const list = await parseSchoolsExcel(file);
      if (list.length > 5000) {
        showMsg('error', `Schools file has ${list.length} rows; max supported per blob is 5,000.`);
        return;
      }
      setParsedSchools(list);
      setSchoolFileName(file.name);
      if (list.length === 0) {
        showMsg('error', 'No valid school rows found. Required columns: circle, schoolName, diseCode, medium, vacancies.');
      } else {
        const vacTotal = list.reduce((acc, s) => acc + s.vacancies, 0);
        showMsg('info', `Parsed ${list.length} schools (${vacTotal} total vacancies) from ${file.name}.`);
      }
    } catch {
      showMsg('error', 'Unable to read the schools Excel file. Please upload a valid .xlsx or .csv file.');
    } finally {
      if (schoolInputRef.current) schoolInputRef.current.value = '';
    }
  };

  const schoolsBlobApproxBytes = useMemo(() => {
    if (parsedSchools.length === 0) return 0;
    try {
      return new Blob([JSON.stringify({ schools: parsedSchools })]).size;
    } catch {
      return 0;
    }
  }, [parsedSchools]);

  const handleUploadSchoolsBlob = async () => {
    if (parsedSchools.length === 0) return;
    if (schoolsBlobApproxBytes > 980 * 1024) {
      showMsg(
        'error',
        'Master schools JSON exceeds Firestore’s safe 980 KB single-document limit. Reduce extra text or remove 0-vacancy rows.'
      );
      return;
    }
    setUploadingSchools(true);
    try {
      await setDoc(doc(db, 'settings', 'schools_blob'), {
        updatedAt: serverTimestamp(),
        schools: parsedSchools.map((s) => ({
          circle: s.circle.slice(0, 120),
          schoolName: s.schoolName.slice(0, 200),
          diseCode: s.diseCode.slice(0, 32),
          medium: s.medium.slice(0, 60),
          vacancies: Math.min(500, Math.max(0, Math.floor(Number(s.vacancies) || 0))),
        })),
      });
      clearTransferCaches();
      setLiveSchoolsCount(parsedSchools.length);
      setLiveSchoolsVacancies(parsedSchools.reduce((sum, s) => sum + s.vacancies, 0));
      showMsg(
        'success',
        `Saved ${parsedSchools.length} schools into single document settings/schools_blob and refreshed cache.`
      );
      setParsedSchools([]);
      setSchoolFileName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/schools_blob');
      showMsg('error', 'Could not save master schools blob. Please check document size and permissions.');
    } finally {
      setUploadingSchools(false);
    }
  };

  // Tab 3 Handlers (Manual Fetch Only — Zero onSnapshot)
  const handleFetchApplications = async () => {
    setFetchingApps(true);
    try {
      const snap = await getDocs(collection(db, 'applications'));
      const list: TransferApplication[] = snap.docs.map((d) => ({
        ...(d.data() as TransferApplication),
        iosmsId: d.id,
      }));
      list.sort((a, b) => {
        const jA = a.joiningDate || '9999-12-31';
        const jB = b.joiningDate || '9999-12-31';
        if (jA !== jB) return jA.localeCompare(jB);
        return a.iosmsId.localeCompare(b.iosmsId);
      });
      setApplications(list);
      setAppsFetchedOnce(true);
      showMsg('success', `Fetched ${list.length} application(s) from Firestore.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'applications');
      showMsg('error', 'Unable to fetch applications. Verify your Admin role permissions.');
    } finally {
      setFetchingApps(false);
    }
  };

  const appCircles = useMemo(() => {
    const set = new Set<string>();
    applications.forEach((a) => {
      if (a.circle) set.add(a.circle);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return applications.filter((a) => {
      if (appCircleFilter !== 'ALL' && a.circle !== appCircleFilter) return false;
      if (appStatusFilter !== 'ALL' && a.status !== appStatusFilter) return false;
      if (appAcceptFilter !== 'ALL') {
        const acc = a.acceptanceStatus || 'NONE';
        if (acc !== appAcceptFilter) return false;
      }
      if (q) {
        const hay = `${a.iosmsId} ${a.applicationNo} ${a.name} ${a.circle} ${a.presentSchool} ${a.allottedSchool || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, appSearch, appCircleFilter, appStatusFilter, appAcceptFilter]);

  // Tab 4 Handlers (Client-side Seniority Auto-Allotment)
  const handleRunAllotmentPreview = async () => {
    setRunningPreview(true);
    setConfirmPushLive(false);
    try {
      let currentApps = applications;
      if (!appsFetchedOnce) {
        const snap = await getDocs(collection(db, 'applications'));
        currentApps = snap.docs.map((d) => ({
          ...(d.data() as TransferApplication),
          iosmsId: d.id,
        }));
        setApplications(currentApps);
        setAppsFetchedOnce(true);
      }
      const schools = await fetchSchoolsBlobCached(false);
      if (schools.length === 0) {
        showMsg('error', 'Master schools list is empty. Upload master_schools.xlsx in Tab 2 first.');
        return;
      }
      if (currentApps.length === 0) {
        showMsg('info', 'No submitted applications found to run allotment on.');
        return;
      }
      const summary = runSeniorityAllotment(currentApps, schools);
      setAllotmentPreview(summary);
      showMsg(
        'success',
        `Seniority allotment preview ready: ${summary.pref1Count} Pref 1, ${summary.pref2Count} Pref 2, ${summary.pref3Count} Pref 3, ${summary.unallottedCount} Unallotted.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'applications');
      showMsg('error', 'Could not run allotment preview. Please try again.');
    } finally {
      setRunningPreview(false);
    }
  };

  const handlePushAllotmentLive = async () => {
    if (!allotmentPreview || allotmentPreview.rows.length === 0) return;
    setPushingAllotment(true);
    setConfirmPushLive(false);
    setPushProgress({ done: 0, total: allotmentPreview.rows.length });
    try {
      const rows = allotmentPreview.rows;
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const chunk = rows.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        for (const r of chunk) {
          batch.update(doc(db, 'applications', r.iosmsId), {
            status: r.resultStatus,
            allotmentPublished: true,
            allottedSchool: r.allottedSchool.slice(0, 200),
            allottedCircle: r.allottedCircle.slice(0, 120),
            allottedDise: r.allottedDise.slice(0, 32),
            allottedPrefNo: r.allottedPrefNo,
            acceptanceStatus: r.resultStatus === 'ALLOTTED' ? 'PENDING' : '',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        setPushProgress({ done: Math.min(i + chunk.length, rows.length), total: rows.length });
      }
      const byId = new Map(rows.map((r) => [r.iosmsId, r]));
      setApplications((prev) =>
        prev.map((a) => {
          const updated = byId.get(a.iosmsId);
          if (!updated) return a;
          return {
            ...a,
            status: updated.resultStatus,
            allotmentPublished: true,
            allottedSchool: updated.allottedSchool,
            allottedCircle: updated.allottedCircle,
            allottedDise: updated.allottedDise,
            allottedPrefNo: updated.allottedPrefNo,
            acceptanceStatus: updated.resultStatus === 'ALLOTTED' ? 'PENDING' : '',
          };
        })
      );
      showMsg('success', `Published live allotment results for ${rows.length} application(s).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'applications');
      showMsg('error', 'Failed while publishing allotment results. Please retry.');
    } finally {
      setPushingAllotment(false);
    }
  };

  const expiredPendingOwnMotionApps = useMemo(() => {
    return applications.filter(
      (a) =>
        a.allotmentPublished === true &&
        a.status === 'ALLOTTED' &&
        a.acceptanceStatus !== 'ACCEPTED' &&
        a.acceptanceStatus !== 'DECLINED' &&
        a.acceptanceStatus !== 'OWN_MOTION'
    );
  }, [applications]);

  const handleMarkExpiredOwnMotion = async () => {
    setConfirmOwnMotion(false);
    if (!isDeadlinePassed(savedConfig.acceptanceDeadline)) {
      showMsg('error', 'Acceptance deadline has not passed yet. Set a past deadline in Tab 1 to mark expired cases.');
      return;
    }
    if (expiredPendingOwnMotionApps.length === 0) {
      showMsg('info', 'No pending non-accepted allotments found.');
      return;
    }
    setMarkingOwnMotion(true);
    try {
      for (let i = 0; i < expiredPendingOwnMotionApps.length; i += BATCH_SIZE) {
        const chunk = expiredPendingOwnMotionApps.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        for (const a of chunk) {
          batch.update(doc(db, 'applications', a.iosmsId), {
            status: 'OWN_MOTION',
            acceptanceStatus: 'OWN_MOTION',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      const ids = new Set(expiredPendingOwnMotionApps.map((a) => a.iosmsId));
      setApplications((prev) =>
        prev.map((a) => (ids.has(a.iosmsId) ? { ...a, status: 'OWN_MOTION', acceptanceStatus: 'OWN_MOTION' } : a))
      );
      showMsg(
        'success',
        `Marked ${expiredPendingOwnMotionApps.length} expired non-accepted application(s) as OWN_MOTION.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'applications');
      showMsg('error', 'Failed to mark expired applications as OWN_MOTION.');
    } finally {
      setMarkingOwnMotion(false);
    }
  };

  if (!authReady || roleLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-amber-800">
          <RefreshCw className="size-7 animate-spin" />
          <p className="text-sm font-semibold">Checking DPSC Admin credentials...</p>
        </div>
      </div>
    );
  }

  if (!hasAdminConsoleAccess) {
    return (
      <section className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <div className="bg-white border border-amber-300 rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#F59E0B] px-6 py-5 text-white">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-100">
              <ShieldCheck className="size-4" />
              North 24 Parganas DPSC
            </div>
            <h1 className="font-serif text-xl sm:text-2xl font-bold mt-1">
              Transfer Admin Sign In
            </h1>
            <p className="text-xs text-amber-50 mt-1">
              Authorized District Primary School Council officials only.
            </p>
          </div>

          <form onSubmit={handleEmailLogin} className="p-6 space-y-4">
            {user && !hasAdminConsoleAccess && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-2">
                <p className="font-semibold">
                  Signed in as <span className="font-mono">{user.email || user.uid}</span>, which does not have DPSC Admin permissions.
                </p>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="font-bold underline text-red-900 cursor-pointer"
                >
                  Sign out and switch account
                </button>
              </div>
            )}

            {loginError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label htmlFor="transfer-admin-email" className="block text-xs font-bold text-slate-700 mb-1.5">
                Admin Email Address
              </label>
              <input
                id="transfer-admin-email"
                type="email"
                required
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@dpsc-n24p.gov.in"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF5] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#D97706] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="transfer-admin-password" className="block text-xs font-bold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="transfer-admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF5] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#D97706] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white font-bold text-sm py-3 transition-colors cursor-pointer"
            >
              <LogIn className="size-4" />
              {loginBusy ? 'Signing In...' : 'Sign In to Transfer Admin'}
            </button>

            <div className="pt-2 border-t border-amber-100 flex items-center justify-between text-xs text-slate-600">
              {onOpenPublicPortal && (
                <button
                  type="button"
                  onClick={onOpenPublicPortal}
                  className="font-semibold text-[#B45309] hover:underline cursor-pointer"
                >
                  ← Teacher Portal
                </button>
              )}
              {onBackToMainAdmin && (
                <button
                  type="button"
                  onClick={onBackToMainAdmin}
                  className="font-semibold text-slate-700 hover:underline cursor-pointer"
                >
                  Main Admin Console
                </button>
              )}
            </div>
          </form>
        </div>
      </section>
    );
  }

  const tabs: Array<{ id: AdminTransferTab; label: string; icon: typeof Settings2 }> = [
    { id: 'settings', label: 'Control Center & Settings', icon: Settings2 },
    { id: 'uploads', label: 'Excel Data Uploads', icon: FileSpreadsheet },
    { id: 'applications', label: 'Applications Dashboard', icon: Users },
    { id: 'allotment', label: 'Auto-Allotment Engine', icon: Sparkles },
  ];

  const schoolsSizeKb = (schoolsBlobApproxBytes / 1024).toFixed(1);
  const deadlineExpired = isDeadlinePassed(savedConfig.acceptanceDeadline);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#F59E0B] text-white p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-100">
            North 24 Parganas District Primary School Council
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold mt-1 leading-tight">
            Willing Surplus Teacher Transfer — Admin Panel
          </h1>
          <p className="text-xs sm:text-sm text-amber-50 mt-1">
            Zero-listener Spark-plan console: single-doc schools storage, batch Excel uploads, and browser-side seniority auto-allotment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenPublicPortal && (
            <button
              type="button"
              onClick={onOpenPublicPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Teacher Portal
              <ArrowRight className="size-3.5" />
            </button>
          )}
          {onBackToMainAdmin && (
            <button
              type="button"
              onClick={onBackToMainAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#92400E] hover:bg-amber-50 text-xs font-bold transition-colors cursor-pointer"
            >
              Main Admin
            </button>
          )}
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-start justify-between gap-3 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusMessage.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : statusMessage.type === 'error' ? (
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-600" />
            ) : (
              <Clock className="size-4 shrink-0 mt-0.5 text-amber-700" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quick KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className={`border rounded-xl p-4 ${savedConfig.portalEnabled ? 'bg-white border-amber-200' : 'bg-red-50 border-red-300'}`}>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Portal Access</p>
          <p className={`text-lg font-extrabold mt-1 ${savedConfig.portalEnabled ? 'text-emerald-700' : 'text-red-700'}`}>
            {savedConfig.portalEnabled ? 'ENABLED' : 'DISABLED'}
          </p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {savedConfig.portalEnabled ? 'Unlisted · Direct link only' : 'Blocked for teachers · Admin only'}
          </p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Acceptance Window</p>
          <p className={`text-lg font-extrabold mt-1 ${savedConfig.acceptanceOpen ? 'text-emerald-700' : 'text-slate-600'}`}>
            {savedConfig.acceptanceOpen ? 'OPEN' : 'CLOSED'}
          </p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {savedConfig.acceptanceDeadline ? `Due: ${formatDisplayDate(savedConfig.acceptanceDeadline)}` : 'No deadline set'}
          </p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Master Schools Blob</p>
          <p className="text-lg font-extrabold text-[#B45309] mt-1 tabular-nums">
            {liveSchoolsCount === null ? '—' : liveSchoolsCount.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {liveSchoolsVacancies === null ? 'Loading...' : `${liveSchoolsVacancies.toLocaleString('en-IN')} total vacancies`}
          </p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Loaded Applications</p>
          <p className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
            {appsFetchedOnce ? applications.length.toLocaleString('en-IN') : 'Not Fetched'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {appsFetchedOnce ? 'From manual fetch' : 'Click Fetch in Tab 3'}
          </p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-amber-200">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                isActive
                  ? 'bg-amber-50 text-[#B45309] border-[#D97706]'
                  : 'text-slate-600 border-transparent hover:bg-amber-50/50 hover:text-slate-900'
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Control Center & Settings */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {/* Master Portal Enable / Disable & Private Link Panel */}
          <div
            className={`rounded-2xl border-2 p-5 sm:p-6 shadow-xs space-y-4 ${
              savedConfig.portalEnabled
                ? 'bg-emerald-50/60 border-emerald-300'
                : 'bg-red-50/70 border-red-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  Unlisted Module · Master Switch
                </p>
                <h2 className="font-serif text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Lock className={`size-5 ${savedConfig.portalEnabled ? 'text-emerald-700' : 'text-red-700'}`} />
                  Transfer Portal is {savedConfig.portalEnabled ? 'ENABLED' : 'DISABLED'}
                </h2>
                <p className="text-xs text-slate-700">
                  This portal is completely hidden from public website navigation. Only users with the direct link can open it while enabled; Admins can always access it.
                </p>
              </div>
              <button
                type="button"
                disabled={togglingPortal}
                onClick={() => void handleTogglePortalEnabled()}
                className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white transition-colors cursor-pointer disabled:opacity-60 shrink-0 ${
                  savedConfig.portalEnabled
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {togglingPortal
                  ? 'Updating…'
                  : savedConfig.portalEnabled
                    ? 'Disable Portal'
                    : 'Enable Portal'}
              </button>
            </div>

            <div className="rounded-xl border border-amber-300 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="size-4 text-[#B45309] shrink-0" />
                <code className="text-xs font-mono font-semibold text-slate-800 truncate">
                  {typeof window !== 'undefined' ? `${window.location.origin}/#/transfer` : '/#/transfer'}
                </code>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyPortalLink()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-[#92400E] text-xs font-bold shrink-0 cursor-pointer"
              >
                {copiedLink ? <Check className="size-3.5 text-emerald-700" /> : <Copy className="size-3.5" />}
                {copiedLink ? 'Copied!' : 'Copy Direct Link'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-slate-900 flex items-center gap-2">
                  <CalendarClock className="size-5 text-[#D97706]" />
                  Portal Phase Controls &amp; Deadlines
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Controls enforced both in the teacher portal UI and in Firestore security rules.
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingCache || configLoading}
                onClick={() => void handleRefreshCaches()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#92400E] text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className={`size-3.5 ${refreshingCache ? 'animate-spin' : ''}`} />
                Refresh Caches
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Submission Window */}
              <div className="rounded-xl border border-amber-200 bg-[#FFFBF5] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">1. Application Submission</p>
                    <p className="text-xs text-slate-600">Allow eligible teachers to submit preferences.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={submissionOpen}
                    onClick={() => setSubmissionOpen((p) => !p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      submissionOpen
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {submissionOpen ? 'OPEN' : 'CLOSED'}
                  </button>
                </div>
                <div>
                  <label htmlFor="sub-deadline" className="block text-xs font-semibold text-slate-700 mb-1">
                    Submission Deadline
                  </label>
                  <input
                    id="sub-deadline"
                    type="datetime-local"
                    value={submissionDeadlineLocal}
                    onChange={(e) => setSubmissionDeadlineLocal(e.target.value)}
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D97706] focus:outline-none"
                  />
                </div>
              </div>

              {/* Acceptance Window */}
              <div className="rounded-xl border border-amber-200 bg-[#FFFBF5] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">2. Allotment Acceptance</p>
                    <p className="text-xs text-slate-600">Allow allotted teachers to Accept or Decline.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={acceptanceOpen}
                    onClick={() => setAcceptanceOpen((p) => !p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      acceptanceOpen
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {acceptanceOpen ? 'OPEN' : 'CLOSED'}
                  </button>
                </div>
                <div>
                  <label htmlFor="acc-deadline" className="block text-xs font-semibold text-slate-700 mb-1">
                    Acceptance Deadline
                  </label>
                  <input
                    id="acc-deadline"
                    type="datetime-local"
                    value={acceptanceDeadlineLocal}
                    onChange={(e) => setAcceptanceDeadlineLocal(e.target.value)}
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#D97706] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Custom Fields Builder */}
          <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div>
              <h2 className="font-serif text-xl font-bold text-slate-900">
                Dynamic Form Field Builder
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Add optional or mandatory extra fields (up to 25) rendered automatically inside the teacher application form.
              </p>
            </div>

            {customFields.length > 0 ? (
              <div className="space-y-2.5">
                {customFields.map((field, idx) => (
                  <div
                    key={field.id}
                    className="rounded-xl border border-amber-200 bg-[#FFFBF5] p-3.5 flex flex-col lg:flex-row lg:items-center gap-3"
                  >
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-xs font-bold text-[#B45309] w-6">#{idx + 1}</span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveField(idx, -1)}
                        aria-label="Move field up"
                        className="p-1.5 rounded border border-amber-200 bg-white disabled:opacity-35 hover:bg-amber-100 cursor-pointer"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === customFields.length - 1}
                        onClick={() => handleMoveField(idx, 1)}
                        aria-label="Move field down"
                        className="p-1.5 rounded border border-amber-200 bg-white disabled:opacity-35 hover:bg-amber-100 cursor-pointer"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1 min-w-0">
                      <input
                        type="text"
                        value={field.label}
                        onChange={(e) => handleUpdateField(idx, { label: e.target.value })}
                        placeholder="Field Label"
                        className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                      />
                      <input
                        type="text"
                        value={field.id}
                        onChange={(e) => handleUpdateField(idx, { id: e.target.value })}
                        placeholder="field_key"
                        className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                      />
                      <select
                        value={field.type}
                        onChange={(e) => {
                          const nextType = e.target.value as CustomFieldType;
                          handleUpdateField(idx, {
                            type: nextType,
                            ...(nextType === 'select' && !field.options ? { options: ['Option 1', 'Option 2'] } : {}),
                          });
                        }}
                        className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="date">Date</option>
                        <option value="select">Select Dropdown</option>
                        <option value="checkbox">Checkbox</option>
                      </select>
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => handleUpdateField(idx, { required: e.target.checked })}
                            className="accent-[#D97706]"
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          onClick={() => handleDeleteField(idx)}
                          aria-label={`Delete ${field.label}`}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>

                    {field.type === 'select' && (
                      <div className="w-full lg:w-56 shrink-0">
                        <input
                          type="text"
                          value={(field.options || []).join(', ')}
                          onChange={(e) =>
                            handleUpdateField(idx, {
                              options: e.target.value.split(',').map((o) => o.trim()),
                            })
                          }
                          placeholder="Option A, Option B"
                          className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center">
                No custom fields added yet. Teachers will see the default profile &amp; 3 school preference selectors.
              </p>
            )}

            {/* Add New Field Row */}
            <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50/50 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">Add New Custom Field</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="Label (e.g., Medical Ground)"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={newFieldId}
                  onChange={(e) => setNewFieldId(e.target.value)}
                  placeholder="Key (auto if blank)"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                />
                <select
                  value={newFieldType}
                  onChange={(e) => setNewFieldType(e.target.value as CustomFieldType)}
                  className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                  <option value="select">Select Dropdown</option>
                  <option value="checkbox">Checkbox</option>
                </select>
                <input
                  type="text"
                  disabled={newFieldType !== 'select'}
                  value={newFieldOptionsText}
                  onChange={(e) => setNewFieldOptionsText(e.target.value)}
                  placeholder={newFieldType === 'select' ? 'Yes, No, Pending' : 'Options (select only)'}
                  className="rounded-lg border border-amber-200 bg-white disabled:bg-slate-100 px-3 py-2 text-xs text-slate-900"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newFieldRequired}
                      onChange={(e) => setNewFieldRequired(e.target.checked)}
                      className="accent-[#D97706]"
                    />
                    Required
                  </label>
                  <button
                    type="button"
                    onClick={handleAddCustomField}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-amber-100">
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleSaveConfig()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <Save className="size-4" />
                {savingConfig ? 'Saving Settings...' : 'Save Control Settings'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Excel Data Uploads */}
      {activeTab === 'uploads' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Master Teachers Upload */}
          <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-slate-900">
                  Upload Master Teachers (`master_teachers.xlsx`)
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Columns: <span className="font-mono">iosmsId, name, dob, panNo, circle, presentSchool, presentDise, joiningDate, mobile, isSurplus</span>. Uploaded via `writeBatch` in chunks of 400.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleTeachersTemplate}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#92400E] text-xs font-bold shrink-0 cursor-pointer"
              >
                <Download className="size-3.5" />
                Template
              </button>
            </div>

            <label className="block border-2 border-dashed border-amber-300 hover:border-[#D97706] bg-[#FFFBF5] rounded-xl p-6 text-center cursor-pointer transition-colors">
              <Upload className="size-7 text-[#D97706] mx-auto mb-2" />
              <span className="text-sm font-bold text-slate-800 block">
                {teacherFileName ? `Selected: ${teacherFileName}` : 'Choose master_teachers.xlsx / .csv'}
              </span>
              <span className="text-xs text-slate-500 mt-1 block">
                Document ID will be normalized uppercase IOSMS ID
              </span>
              <input
                ref={teacherInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleSelectTeachersFile(e)}
                className="hidden"
              />
            </label>

            {parsedTeachers.length > 0 && (
              <div className="space-y-3">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                  <strong>{parsedTeachers.length}</strong> valid teacher record(s) ready to upload.
                </div>
                <div className="max-h-48 overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="p-2">IOSMS ID</th>
                        <th className="p-2">Name</th>
                        <th className="p-2">Circle</th>
                        <th className="p-2">Joining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedTeachers.slice(0, 10).map((t) => (
                        <tr key={t.iosmsId}>
                          <td className="p-2 font-mono">{t.iosmsId}</td>
                          <td className="p-2 font-medium">{t.name}</td>
                          <td className="p-2">{t.circle}</td>
                          <td className="p-2 font-mono">{t.joiningDate || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parsedTeachers.length > 10 && (
                  <p className="text-[11px] text-slate-500">Showing first 10 of {parsedTeachers.length} rows.</p>
                )}

                {teacherProgress && uploadingTeachers && (
                  <div className="text-xs font-bold text-[#B45309]">
                    Uploading batch: {teacherProgress.done} / {teacherProgress.total}...
                  </div>
                )}

                <button
                  type="button"
                  disabled={uploadingTeachers}
                  onClick={() => void handleUploadTeachersBatch()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-bold py-2.5 cursor-pointer"
                >
                  <Upload className="size-4" />
                  {uploadingTeachers ? 'Uploading Teachers...' : `Upload ${parsedTeachers.length} Teachers to Firestore`}
                </button>
              </div>
            )}
          </div>

          {/* Master Schools Blob Upload */}
          <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-slate-900">
                  Upload Master Schools (`master_schools.xlsx`)
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Columns: <span className="font-mono">circle, schoolName, diseCode, medium, vacancies</span>. Packed into ONE document <span className="font-mono">settings/schools_blob</span> to minimize Firestore reads.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleSchoolsTemplate}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#92400E] text-xs font-bold shrink-0 cursor-pointer"
              >
                <Download className="size-3.5" />
                Template
              </button>
            </div>

            <label className="block border-2 border-dashed border-amber-300 hover:border-[#D97706] bg-[#FFFBF5] rounded-xl p-6 text-center cursor-pointer transition-colors">
              <FileSpreadsheet className="size-7 text-[#D97706] mx-auto mb-2" />
              <span className="text-sm font-bold text-slate-800 block">
                {schoolFileName ? `Selected: ${schoolFileName}` : 'Choose master_schools.xlsx / .csv'}
              </span>
              <span className="text-xs text-slate-500 mt-1 block">
                Currently live: {liveSchoolsCount ?? '—'} schools ({liveSchoolsVacancies ?? '—'} vacancies)
              </span>
              <input
                ref={schoolInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleSelectSchoolsFile(e)}
                className="hidden"
              />
            </label>

            {parsedSchools.length > 0 && (
              <div className="space-y-3">
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    schoolsBlobApproxBytes > 900 * 1024
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <strong>{parsedSchools.length}</strong> schools parsed ·{' '}
                  <strong>{parsedSchools.reduce((s, x) => s + x.vacancies, 0)}</strong> total vacancies · Approx payload:{' '}
                  <strong>{schoolsSizeKb} KB</strong> / 1024 KB max.
                  {schoolsBlobApproxBytes > 900 * 1024 && (
                    <span className="block font-bold mt-1">
                      Warning: Payload is close to or over Firestore’s 1 MiB document limit.
                    </span>
                  )}
                </div>

                <div className="max-h-48 overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="p-2">Circle</th>
                        <th className="p-2">School</th>
                        <th className="p-2">DISE</th>
                        <th className="p-2 text-right">Vac.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedSchools.slice(0, 10).map((s, idx) => (
                        <tr key={`${s.diseCode}-${idx}`}>
                          <td className="p-2">{s.circle}</td>
                          <td className="p-2 font-medium">{s.schoolName}</td>
                          <td className="p-2 font-mono">{s.diseCode}</td>
                          <td className="p-2 text-right font-mono">{s.vacancies}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <button
                  type="button"
                  disabled={uploadingSchools || schoolsBlobApproxBytes > 980 * 1024}
                  onClick={() => void handleUploadSchoolsBlob()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-bold py-2.5 cursor-pointer"
                >
                  <Save className="size-4" />
                  {uploadingSchools ? 'Saving Schools Blob...' : 'Save All Schools into Single Document'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Applications Dashboard & Export */}
      {activeTab === 'applications' && (
        <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-slate-900">
                Submitted Applications Dashboard
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Reads are triggered strictly on demand via the Fetch button below (zero real-time listeners).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={fetchingApps}
                onClick={() => void handleFetchApplications()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className={`size-3.5 ${fetchingApps ? 'animate-spin' : ''}`} />
                {fetchingApps ? 'Fetching...' : 'Fetch All Applications'}
              </button>
              <button
                type="button"
                disabled={filteredApplications.length === 0}
                onClick={() => exportApplicationsToExcel(filteredApplications)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-[#92400E] text-xs font-bold cursor-pointer"
              >
                <Download className="size-3.5" />
                Export Excel ({filteredApplications.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search IOSMS, App No, Name..."
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF5] pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-[#D97706] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={appCircleFilter}
              onChange={(e) => setAppCircleFilter(e.target.value)}
              className="rounded-xl border border-amber-200 bg-[#FFFBF5] px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="ALL">All Present Circles</option>
              {appCircles.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={appStatusFilter}
              onChange={(e) => setAppStatusFilter(e.target.value)}
              className="rounded-xl border border-amber-200 bg-[#FFFBF5] px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="ALLOTTED">ALLOTTED</option>
              <option value="UNALLOTTED">UNALLOTTED</option>
              <option value="OWN_MOTION">OWN_MOTION</option>
            </select>
            <select
              value={appAcceptFilter}
              onChange={(e) => setAppAcceptFilter(e.target.value)}
              className="rounded-xl border border-amber-200 bg-[#FFFBF5] px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="ALL">All Acceptance States</option>
              <option value="PENDING">PENDING</option>
              <option value="ACCEPTED">ACCEPTED</option>
              <option value="DECLINED">DECLINED</option>
              <option value="OWN_MOTION">OWN_MOTION</option>
              <option value="NONE">Not Published / N/A</option>
            </select>
          </div>

          {!appsFetchedOnce ? (
            <div className="rounded-xl border border-dashed border-amber-300 bg-[#FFFBF5] p-10 text-center space-y-2">
              <Users className="size-8 text-amber-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">Click “Fetch All Applications” to load submissions</p>
              <p className="text-xs text-slate-500">
                Conserves Firestore free-tier read quota by avoiding automatic collection listeners on page open.
              </p>
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
              No applications match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto border border-amber-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-amber-50 border-b border-amber-200 text-slate-700 font-bold">
                  <tr>
                    <th className="p-3 whitespace-nowrap">App No / IOSMS</th>
                    <th className="p-3">Teacher &amp; Present School</th>
                    <th className="p-3 whitespace-nowrap">Joining</th>
                    <th className="p-3">Pref 1 / 2 / 3</th>
                    <th className="p-3 whitespace-nowrap">Status</th>
                    <th className="p-3">Allotted School</th>
                    <th className="p-3 whitespace-nowrap">Acceptance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {filteredApplications.map((a) => (
                    <tr key={a.iosmsId} className="hover:bg-[#FFFBF5]">
                      <td className="p-3 align-top whitespace-nowrap">
                        <div className="font-mono font-bold text-[#B45309]">{a.iosmsId}</div>
                        <div className="font-mono text-[11px] text-slate-500">{a.applicationNo}</div>
                      </td>
                      <td className="p-3 align-top">
                        <div className="font-bold text-slate-900">{a.name}</div>
                        <div className="text-slate-600">{a.presentSchool}</div>
                        <div className="text-[11px] text-slate-500">{a.circle}</div>
                      </td>
                      <td className="p-3 align-top font-mono whitespace-nowrap">
                        {a.joiningDate || '—'}
                      </td>
                      <td className="p-3 align-top space-y-0.5 text-[11px] max-w-xs">
                        <div><strong>1:</strong> {a.pref1?.schoolName} ({a.pref1?.circle})</div>
                        <div><strong>2:</strong> {a.pref2?.schoolName} ({a.pref2?.circle})</div>
                        <div><strong>3:</strong> {a.pref3?.schoolName} ({a.pref3?.circle})</div>
                      </td>
                      <td className="p-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] ${
                            a.status === 'ALLOTTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : a.status === 'OWN_MOTION'
                                ? 'bg-red-100 text-red-800'
                                : a.status === 'UNALLOTTED'
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="p-3 align-top text-[11px]">
                        {a.allottedSchool ? (
                          <>
                            <div className="font-bold text-slate-900">{a.allottedSchool}</div>
                            <div className="text-slate-500">
                              {a.allottedCircle} · Opt {a.allottedPrefNo || '—'}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3 align-top whitespace-nowrap">
                        <span className="font-semibold text-slate-700">{a.acceptanceStatus || '—'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Auto-Allotment Engine */}
      {activeTab === 'allotment' && (
        <div className="space-y-6">
          <div className="bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="size-5 text-[#D97706]" />
                  Seniority Auto-Allotment Engine (Client-Side)
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Ranks candidates by Joining Date (oldest service first), tie-breaks by DOB (older first) then IOSMS ID, and assigns the highest available preference (1 → 2 → 3) against master vacancies.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={runningPreview}
                  onClick={() => void handleRunAllotmentPreview()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="size-3.5" />
                  {runningPreview ? 'Running Algorithm...' : 'Run Seniority Allotment Preview'}
                </button>
              </div>
            </div>

            {allotmentPreview && (
              <div className="space-y-5">
                {/* Summary KPI Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="rounded-xl border border-amber-200 bg-[#FFFBF5] p-3.5">
                    <p className="text-[11px] font-bold uppercase text-slate-500">Total Ranked</p>
                    <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {allotmentPreview.total}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                    <p className="text-[11px] font-bold uppercase text-emerald-700">Pref 1 Granted</p>
                    <p className="text-2xl font-extrabold text-emerald-800 tabular-nums mt-0.5">
                      {allotmentPreview.pref1Count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5">
                    <p className="text-[11px] font-bold uppercase text-sky-700">Pref 2 Granted</p>
                    <p className="text-2xl font-extrabold text-sky-800 tabular-nums mt-0.5">
                      {allotmentPreview.pref2Count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                    <p className="text-[11px] font-bold uppercase text-amber-800">Pref 3 Granted</p>
                    <p className="text-2xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                      {allotmentPreview.pref3Count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3.5">
                    <p className="text-[11px] font-bold uppercase text-red-700">Unallotted</p>
                    <p className="text-2xl font-extrabold text-red-800 tabular-nums mt-0.5">
                      {allotmentPreview.unallottedCount}
                    </p>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => exportAllotmentPreviewToExcel(allotmentPreview)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#92400E] text-xs font-bold cursor-pointer"
                  >
                    <Download className="size-3.5" />
                    Export Allotment Excel
                  </button>

                  {!confirmPushLive ? (
                    <button
                      type="button"
                      disabled={pushingAllotment}
                      onClick={() => setConfirmPushLive(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      Push Allotment List Live
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs">
                      <span className="font-bold text-emerald-900">
                        Publish {allotmentPreview.total} allotment results live?
                      </span>
                      <button
                        type="button"
                        onClick={() => void handlePushAllotmentLive()}
                        className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                      >
                        Confirm Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPushLive(false)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {pushProgress && pushingAllotment && (
                  <p className="text-xs font-bold text-[#B45309]">
                    Publishing batch: {pushProgress.done} / {pushProgress.total}...
                  </p>
                )}

                {/* Preview Table */}
                <div className="overflow-x-auto border border-amber-200 rounded-xl max-h-[460px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-amber-50 border-b border-amber-200 text-slate-700 font-bold sticky top-0">
                      <tr>
                        <th className="p-3">Rank</th>
                        <th className="p-3">IOSMS / Name</th>
                        <th className="p-3">Joining</th>
                        <th className="p-3">DOB</th>
                        <th className="p-3">Present Circle</th>
                        <th className="p-3">Result</th>
                        <th className="p-3">Allotted School</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-100">
                      {allotmentPreview.rows.map((r) => (
                        <tr key={r.iosmsId} className="hover:bg-[#FFFBF5]">
                          <td className="p-3 font-mono font-bold text-[#B45309]">#{r.seniorityRank}</td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{r.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">{r.iosmsId}</div>
                          </td>
                          <td className="p-3 font-mono whitespace-nowrap">{r.joiningDate || '—'}</td>
                          <td className="p-3 font-mono whitespace-nowrap">{r.dob || '—'}</td>
                          <td className="p-3">{r.presentCircle}</td>
                          <td className="p-3 whitespace-nowrap">
                            {r.resultStatus === 'ALLOTTED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                                <CheckCircle2 className="size-3" />
                                Opt {r.allottedPrefNo}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[11px]">
                                <XCircle className="size-3" />
                                UNALLOTTED
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            {r.allottedSchool ? (
                              <>
                                <div className="font-semibold text-slate-900">{r.allottedSchool}</div>
                                <div className="text-[11px] text-slate-500">
                                  {r.allottedCircle} · DISE {r.allottedDise}
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-400">Pending Own-Motion / Manual</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Own-Motion Fallback Tool */}
          <div className="bg-white border border-red-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-serif text-lg font-bold text-slate-900 flex items-center gap-2">
                <Lock className="size-4 text-red-600" />
                Mark Expired Non-Acceptances as OWN_MOTION
              </h3>
              <p className="text-xs text-slate-600">
                After the acceptance deadline passes, flag all published <span className="font-mono">ALLOTTED</span> applications that have not been accepted or declined as <span className="font-mono font-bold text-red-700">OWN_MOTION</span>.
              </p>
              <p className="text-xs font-semibold text-slate-700">
                Deadline status:{' '}
                <span className={deadlineExpired ? 'text-red-700' : 'text-amber-700'}>
                  {savedConfig.acceptanceDeadline
                    ? deadlineExpired
                      ? `Passed (${formatDisplayDate(savedConfig.acceptanceDeadline)})`
                      : `Active until ${formatDisplayDate(savedConfig.acceptanceDeadline)}`
                    : 'No acceptance deadline set'}
                </span>{' '}
                · Pending cases loaded: <strong>{expiredPendingOwnMotionApps.length}</strong>
              </p>
            </div>

            {!confirmOwnMotion ? (
              <button
                type="button"
                disabled={markingOwnMotion || !deadlineExpired || expiredPendingOwnMotionApps.length === 0}
                onClick={() => setConfirmOwnMotion(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                <AlertTriangle className="size-3.5" />
                Mark Expired as OWN_MOTION
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleMarkExpiredOwnMotion()}
                  className="px-3.5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm ({expiredPendingOwnMotionApps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOwnMotion(false)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
