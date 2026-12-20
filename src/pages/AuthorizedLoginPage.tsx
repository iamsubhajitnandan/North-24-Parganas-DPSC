import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BadgeCheck,
  Building2,
  Check,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  Gavel,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  QrCode,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ADMIN_AUTH_DOMAIN,
  DPSC_AUTH_EMAIL,
  DPSC_LOGIN_ID,
  OFFICIAL_ANDROID_APP_URL,
  SI_AUTH_EMAIL,
  SI_LOGIN_ID,
} from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { CircleCrest } from '../components/Layout';
import type { AppRoute, PanchayatId } from '../types/sports';

export type AuthorizedRoleId =
  | 'chairman'
  | 'admin'
  | 'judges'
  | 'verification'
  | 'registration'
  | 'subdivision'
  | 'dpsc_si'
  | 'staff'
  | 'coupon_verify';

interface RoleOption {
  id: AuthorizedRoleId;
  group: 'primary' | 'other';
  label: string;
  shortLabel: string;
  description: string;
  idLabel: string;
  idPlaceholder: string;
  authMode: 'credentials' | 'credentials_or_google' | 'google_only';
  helperNote: string;
  targetRoute: AppRoute;
  targetLoginMode?: 'admin' | 'si';
  targetReportingTab?: 'student_reporting' | 'verification';
  icon: React.ComponentType<{ className?: string }>;
}

const AUTHORIZED_ROLES: RoleOption[] = [
  {
    id: 'chairman',
    group: 'primary',
    label: 'Respected Chairman Sir Login',
    shortLabel: 'Chairman Sir',
    description: 'Executive oversight, approvals, live scoreboard & district summary.',
    idLabel: 'Chairman User ID / Email',
    idPlaceholder: 'e.g. chairman or admindpsc',
    authMode: 'credentials_or_google',
    helperNote: 'Use your assigned Chairman User ID & Password, or continue with an authorized Google account.',
    targetRoute: 'admin',
    targetLoginMode: 'admin',
    icon: Landmark,
  },
  {
    id: 'admin',
    group: 'primary',
    label: 'Website Admin Login',
    shortLabel: 'Website Admin',
    description: 'Full district console, logins, chest numbers, coupons & live results.',
    idLabel: 'Admin User ID / Email',
    idPlaceholder: 'Enter Admin User ID or Email',
    authMode: 'credentials_or_google',
    helperNote: `Enter your Admin User ID (automatically uses @${ADMIN_AUTH_DOMAIN} if no @ is entered) or sign in with Google.`,
    targetRoute: 'admin',
    targetLoginMode: 'admin',
    icon: ShieldCheck,
  },
  {
    id: 'judges',
    group: 'primary',
    label: 'Judges Login',
    shortLabel: 'Judges',
    description: 'Event-wise approved participants & provisional 1st / 2nd / 3rd result entry.',
    idLabel: 'Judge Login ID',
    idPlaceholder: 'e.g. judge01 or track-judge-a',
    authMode: 'credentials',
    helperNote: 'Sign in with the Judge Login ID & Password issued by the District Admin (no email required).',
    targetRoute: 'judges',
    icon: Gavel,
  },
  {
    id: 'verification',
    group: 'primary',
    label: 'Verification Desk Login',
    shortLabel: 'Verification Desk',
    description: '3-point document check (Name, Father’s Name & DOB) with verifier stamp.',
    idLabel: 'Verifier Login ID',
    idPlaceholder: 'e.g. verifier1',
    authMode: 'credentials',
    helperNote: 'Opens directly to the 23/12/2026 Document Verification Desk with your name auto-stamped.',
    targetRoute: 'reporting',
    targetReportingTab: 'verification',
    icon: BadgeCheck,
  },
  {
    id: 'registration',
    group: 'primary',
    label: 'Registration Desk Login',
    shortLabel: 'Registration Desk',
    description: '23/12 student arrival time, kit/coupon issue, room allotment & attendants.',
    idLabel: 'Registration Officer Login ID',
    idPlaceholder: 'e.g. desk.barasat',
    authMode: 'credentials',
    helperNote: 'Opens directly to the 23/12/2026 Student Reporting & Room Entry Desk.',
    targetRoute: 'reporting',
    targetReportingTab: 'student_reporting',
    icon: ClipboardCheck,
  },
  {
    id: 'subdivision',
    group: 'other',
    label: 'Sub-Division / Host Circle Login',
    shortLabel: 'Sub-Division',
    description: 'Batch participant entry & confirmation for Barasat, Barrackpore, Basirhat & Bongaon.',
    idLabel: 'Sub-Division User ID',
    idPlaceholder: 'e.g. barasat2026',
    authMode: 'credentials',
    helperNote: 'Sign in with the Host Circle User ID & Password emailed by the District Admin.',
    targetRoute: 'register',
    icon: Building2,
  },
  {
    id: 'dpsc_si',
    group: 'other',
    label: 'DPSC / S.I. Official Login',
    shortLabel: 'DPSC / S.I.',
    description: 'District Primary School Council & Sub-Inspector official review portal.',
    idLabel: 'Official Login ID',
    idPlaceholder: 'e.g. admindpsc',
    authMode: 'credentials',
    helperNote: 'Sign in using the official DPSC / S.I. Login ID & Password issued for district monitoring.',
    targetRoute: 'admin',
    targetLoginMode: 'si',
    icon: Award,
  },
  {
    id: 'staff',
    group: 'other',
    label: 'Field Staff & Certificate Desk',
    shortLabel: 'Field Staff',
    description: 'School/participant attendance, field sheets & winner certificate writing desk.',
    idLabel: 'Google Account',
    idPlaceholder: '',
    authMode: 'google_only',
    helperNote: 'Sign in with the Google account enabled by District Admin under Admin Console → Staff & Roles.',
    targetRoute: 'staff',
    icon: Users,
  },
  {
    id: 'coupon_verify',
    group: 'other',
    label: 'Food Coupon QR Verification',
    shortLabel: 'Coupon Scanner',
    description: 'Scan & redeem Bengali food coupons using phone camera QR scanner.',
    idLabel: 'Desk / Official Login ID',
    idPlaceholder: 'Enter Officer or Admin ID',
    authMode: 'credentials_or_google',
    helperNote: 'Sign in with your Reporting Desk ID, Admin ID, or authorized Google account to redeem scanned coupons.',
    targetRoute: 'verify-coupon',
    icon: QrCode,
  },
];

function GoogleIcon() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}

function readInitialRoleFromUrl(): AuthorizedRoleId {
  if (typeof window === 'undefined') return 'judges';
  const searchParams = new URLSearchParams(window.location.search);
  let raw = searchParams.get('role') || '';
  if (!raw) {
    const hashQuery = window.location.hash.split('?')[1] || '';
    if (hashQuery) {
      raw = new URLSearchParams(hashQuery).get('role') || '';
    }
  }
  const clean = raw.trim().toLowerCase();
  const aliasMap: Record<string, AuthorizedRoleId> = {
    chairman: 'chairman',
    chairmansir: 'chairman',
    admin: 'admin',
    websiteadmin: 'admin',
    judge: 'judges',
    judges: 'judges',
    verification: 'verification',
    verifier: 'verification',
    registration: 'registration',
    reporting: 'registration',
    registrar: 'registration',
    subdivision: 'subdivision',
    circle: 'subdivision',
    dpsc: 'dpsc_si',
    si: 'dpsc_si',
    dpsc_si: 'dpsc_si',
    staff: 'staff',
    certificate: 'staff',
    coupon: 'coupon_verify',
    coupon_verify: 'coupon_verify',
  };
  return aliasMap[clean] ?? 'judges';
}

interface AuthorizedLoginPageProps {
  onNavigate: (
    route: AppRoute,
    refCode?: string,
    panchayatId?: PanchayatId,
    loginMode?: 'admin' | 'si'
  ) => void;
}

export function AuthorizedLoginPage({ onNavigate }: AuthorizedLoginPageProps) {
  const {
    user,
    authReady,
    roleLoading,
    isAdmin,
    isSiOfficial,
    hasAdminConsoleAccess,
    isActiveStaff,
    isActiveJudge,
    isActiveReportingOfficer,
    isActiveSubdivisionUser,
    judgeAccount,
    reportingAccount,
    subdivisionAccount,
    portalConfig,
    signInWithGoogle,
    signInAsAdminWithGoogle,
    signInAsAdmin,
    signInAsSi,
    signInAsJudge,
    signInAsReportingOfficer,
    signInAsSubdivision,
    signOutUser,
    authError,
    clearAuthError,
  } = useFirebase();
  const { showToast } = useToast();

  const [selectedRoleId, setSelectedRoleId] = useState<AuthorizedRoleId>(() => readInitialRoleFromUrl());
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const selectedRole = useMemo(
    () => AUTHORIZED_ROLES.find((r) => r.id === selectedRoleId) ?? AUTHORIZED_ROLES[0],
    [selectedRoleId]
  );

  const primaryRoles = useMemo(() => AUTHORIZED_ROLES.filter((r) => r.group === 'primary'), []);
  const otherRoles = useMemo(() => AUTHORIZED_ROLES.filter((r) => r.group === 'other'), []);

  useEffect(() => {
    setFeedback(null);
    setPassword('');
    clearAuthError();
  }, [selectedRoleId, clearAuthError]);

  const directAppLoginUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://www.n24pgsdpsc.in/#authorized-login';
    return `${window.location.origin}/#authorized-login`;
  }, []);

  const currentSessionInfo = useMemo(() => {
    if (!user) return null;
    if (isAdmin) {
      return {
        label: user.displayName || user.email || 'Website Admin',
        roleText: 'District Admin Access',
        route: 'admin' as AppRoute,
        loginMode: 'admin' as const,
        cta: 'Open Admin Console',
      };
    }
    if (isSiOfficial) {
      return {
        label: user.email || 'DPSC Official',
        roleText: 'DPSC / S.I. Official Access',
        route: 'admin' as AppRoute,
        loginMode: 'si' as const,
        cta: 'Open DPSC Console',
      };
    }
    if (isActiveJudge && judgeAccount) {
      return {
        label: judgeAccount.fullName,
        roleText: `Judge · ID: ${judgeAccount.loginId}`,
        route: 'judges' as AppRoute,
        cta: 'Open Judges Result Entry',
      };
    }
    if (isActiveReportingOfficer && reportingAccount) {
      return {
        label: reportingAccount.fullName,
        roleText: `${reportingAccount.role === 'verifier' ? 'Verification Desk' : reportingAccount.role === 'registrar' ? 'Registration Desk' : 'Reporting & Verification'} · ID: ${reportingAccount.loginId}`,
        route: 'reporting' as AppRoute,
        cta: 'Open 23 Dec Desk',
      };
    }
    if (isActiveSubdivisionUser && subdivisionAccount) {
      return {
        label: `${subdivisionAccount.subdivisionName} Sub-Division`,
        roleText: `Host Circle · ID: ${subdivisionAccount.userId || subdivisionAccount.subdivisionId}`,
        route: 'register' as AppRoute,
        cta: 'Open Participant Entry',
      };
    }
    if (isActiveStaff) {
      return {
        label: user.displayName || user.email || 'Field Staff',
        roleText: 'Field Staff & Certificate Desk',
        route: 'staff' as AppRoute,
        cta: 'Open Field Staff Desk',
      };
    }
    return {
      label: user.email || 'Signed-in User',
      roleText: 'No active desk role assigned',
      route: null,
      cta: '',
    };
  }, [
    user,
    isAdmin,
    isSiOfficial,
    isActiveJudge,
    judgeAccount,
    isActiveReportingOfficer,
    reportingAccount,
    isActiveSubdivisionUser,
    subdivisionAccount,
    isActiveStaff,
  ]);

  const setPreferredReportingTab = (tab?: 'student_reporting' | 'verification') => {
    if (!tab || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem('n24p_reporting_initial_tab', tab);
    } catch {
      // Ignore storage restrictions
    }
  };

  const navigateAfterLogin = (role: RoleOption) => {
    if (role.targetReportingTab) {
      setPreferredReportingTab(role.targetReportingTab);
    }
    showToast({
      title: 'Signed In Successfully',
      message: `Redirecting to ${role.label.replace(/\s*Login$/i, '')}.`,
      variant: 'success',
    });
    onNavigate(role.targetRoute, undefined, undefined, role.targetLoginMode);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(directAppLoginUrl);
      setCopiedLink(true);
      showToast({
        title: 'Link Copied',
        message: 'Paste this URL inside the DPSC App menu for Authorised Person Only Login.',
        variant: 'success',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast({
        title: 'Copy Manually',
        message: directAppLoginUrl,
        variant: 'info',
      });
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    clearAuthError();

    const cleanId = loginId.trim();
    if (!cleanId) {
      setFeedback({ message: `Please enter your ${selectedRole.idLabel}.` });
      return;
    }
    if (!password) {
      setFeedback({ message: 'Please enter your assigned password.' });
      return;
    }

    setSubmitting(true);
    try {
      const idLower = cleanId.toLowerCase();
      const isOfficialDpscId =
        idLower === DPSC_LOGIN_ID ||
        idLower === DPSC_AUTH_EMAIL ||
        idLower === SI_LOGIN_ID ||
        idLower === SI_AUTH_EMAIL;

      if (selectedRole.id === 'judges') {
        const res = await signInAsJudge(cleanId, password);
        if (!res.ok) {
          setFeedback({ message: res.message || 'Invalid Judge Login ID or password.', needsFirebaseSetup: res.needsFirebaseSetup });
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }

      if (selectedRole.id === 'verification' || selectedRole.id === 'registration') {
        const res = await signInAsReportingOfficer(cleanId, password);
        if (!res.ok) {
          setFeedback({ message: res.message || 'Invalid Officer Login ID or password.', needsFirebaseSetup: res.needsFirebaseSetup });
          return;
        }
        const assignedRole = res.account?.role;
        if (selectedRole.id === 'verification' && assignedRole === 'registrar') {
          setPreferredReportingTab('student_reporting');
          showToast({
            title: 'Opened Registration Desk',
            message: 'Your login is assigned to Registration Desk duty.',
            variant: 'info',
          });
          onNavigate('reporting');
          return;
        }
        if (selectedRole.id === 'registration' && assignedRole === 'verifier') {
          setPreferredReportingTab('verification');
          showToast({
            title: 'Opened Verification Desk',
            message: 'Your login is assigned to Document Verification duty.',
            variant: 'info',
          });
          onNavigate('reporting');
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }

      if (selectedRole.id === 'subdivision') {
        const res = await signInAsSubdivision(cleanId, password);
        if (!res.ok) {
          setFeedback({ message: res.message || 'Invalid Sub-Division User ID or password.', needsFirebaseSetup: res.needsFirebaseSetup });
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }

      if (selectedRole.id === 'dpsc_si') {
        const res = isOfficialDpscId
          ? await signInAsSi(cleanId, password)
          : await signInAsAdmin(cleanId, password);
        if (!res.ok) {
          setFeedback({ message: res.message || 'Invalid DPSC / S.I. Official credentials.', needsFirebaseSetup: res.needsFirebaseSetup });
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }

      if (selectedRole.id === 'chairman' || selectedRole.id === 'admin') {
        const res = isOfficialDpscId
          ? await signInAsSi(cleanId, password)
          : await signInAsAdmin(cleanId, password);
        if (!res.ok) {
          setFeedback({ message: res.message || 'Invalid User ID or password.', needsFirebaseSetup: res.needsFirebaseSetup });
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }

      if (selectedRole.id === 'coupon_verify') {
        const repAttempt = await signInAsReportingOfficer(cleanId, password);
        if (repAttempt.ok) {
          navigateAfterLogin(selectedRole);
          return;
        }
        const adminAttempt = isOfficialDpscId
          ? await signInAsSi(cleanId, password)
          : await signInAsAdmin(cleanId, password);
        if (adminAttempt.ok) {
          navigateAfterLogin(selectedRole);
          return;
        }
        setFeedback({
          message: repAttempt.message || adminAttempt.message || 'Invalid credentials for Food Coupon Verification.',
          needsFirebaseSetup: adminAttempt.needsFirebaseSetup || repAttempt.needsFirebaseSetup,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setFeedback(null);
    clearAuthError();
    setGoogleBusy(true);
    try {
      if (selectedRole.id === 'chairman' || selectedRole.id === 'admin') {
        const res = await signInAsAdminWithGoogle();
        if (!res.ok) {
          if (res.message) setFeedback({ message: res.message });
          return;
        }
        navigateAfterLogin(selectedRole);
        return;
      }
      const signedInUser = await signInWithGoogle();
      if (!signedInUser) {
        return;
      }
      navigateAfterLogin(selectedRole);
    } finally {
      setGoogleBusy(false);
    }
  };

  const SelectedIcon = selectedRole.icon;
  const displayError = feedback?.message || authError;

  const isRoleMatchingSession = Boolean(
    user &&
      ((selectedRole.id === 'chairman' || selectedRole.id === 'admin') && hasAdminConsoleAccess
        ? true
        : selectedRole.id === 'dpsc_si' && (isSiOfficial || isAdmin)
          ? true
          : selectedRole.id === 'judges' && isActiveJudge
            ? true
            : (selectedRole.id === 'verification' || selectedRole.id === 'registration') &&
                (isActiveReportingOfficer || hasAdminConsoleAccess)
              ? true
              : selectedRole.id === 'subdivision' && (isActiveSubdivisionUser || hasAdminConsoleAccess)
                ? true
                : selectedRole.id === 'staff' && (isActiveStaff || hasAdminConsoleAccess)
                  ? true
                  : selectedRole.id === 'coupon_verify' &&
                      (isActiveStaff || isActiveReportingOfficer || hasAdminConsoleAccess)
                    ? true
                    : false)
  );

  const previewEmailHint =
    (selectedRole.id === 'admin' || selectedRole.id === 'chairman') && loginId.trim()
      ? loginId.trim().includes('@')
        ? loginId.trim().toLowerCase()
        : `${loginId.trim().toLowerCase()}@${ADMIN_AUTH_DOMAIN}`
      : '';

  const renderRoleButton = (role: RoleOption) => {
    const Icon = role.icon;
    const isSelected = role.id === selectedRoleId;
    return (
      <button
        key={role.id}
        type="button"
        onClick={() => setSelectedRoleId(role.id)}
        aria-pressed={isSelected}
        className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all duration-150 flex items-start gap-3.5 cursor-pointer ${
          isSelected
            ? 'bg-saffron-soft/75 border-saffron text-ochre-deep shadow-xs'
            : 'bg-white border-line text-ink hover:border-saffron/55 hover:bg-surface/60'
        }`}
      >
        <div
          className={`size-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
            isSelected ? 'bg-saffron text-white' : 'bg-surface text-ochre-deep'
          }`}
        >
          <Icon className="size-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-ochre-deep leading-snug truncate">
              {role.label}
            </span>
            <ArrowRight
              className={`size-4 shrink-0 transition-transform ${
                isSelected ? 'text-saffron translate-x-0.5' : 'text-ink-muted/40'
              }`}
            />
          </div>
          <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
            {role.description}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Institutional Header Band */}
      <section className="bg-gradient-to-r from-[#1B0D05] via-[#2C1509] to-[#4A1C0A] text-white rounded-2xl p-6 sm:p-8 border-b-[3px] border-saffron">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4">
            <CircleCrest className="size-14 sm:size-16 ring-gold/70 bg-white" />
            <div className="space-y-1.5">
              <p className="text-xs font-medium tracking-wider text-gold">
                {portalConfig.circleName} · {portalConfig.seasonLabel}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                Authorised Person Only Login
              </h1>
              <p className="text-xs sm:text-sm text-white/80 max-w-2xl leading-relaxed">
                Select your official role from the menu below, then enter your assigned ID &amp; password to open your dedicated desk.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5 text-gold" />}
              {copiedLink ? 'Link Copied' : 'Copy App Link'}
            </button>
            {portalConfig.appDownloadEnabled !== false && (
              <a
                href={(portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-saffron hover:bg-saffron-hover text-xs font-bold text-white whitespace-nowrap shrink-0 transition-colors"
              >
                <Smartphone className="size-3.5" />
                DPSC App
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Main 2-Column Split: Role Selection Menu + Sign-In Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Left Column: Complete Role Selection Menu */}
        <section
          aria-label="Select authorised role"
          className="lg:col-span-7 flex flex-col gap-6"
        >
          <div className="space-y-3">
            <div className="flex items-baseline justify-between border-b border-line pb-2">
              <h2 className="font-display text-base font-bold text-ochre-deep">
                01. Executive, Judges &amp; Ground Desks
              </h2>
              <span className="text-xs text-ink-muted tabular-nums">5 roles</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {primaryRoles.map((role, idx) => (
                <div key={role.id} className={idx === 0 ? 'sm:col-span-2' : ''}>
                  {renderRoleButton(role)}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-baseline justify-between border-b border-line pb-2">
              <h2 className="font-display text-base font-bold text-ochre-deep">
                02. All Other Portal Logins
              </h2>
              <span className="text-xs text-ink-muted tabular-nums">4 roles</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {otherRoles.map(renderRoleButton)}
            </div>
          </div>
        </section>

        {/* Right Column: Assigned ID & Password Login Panel */}
        <section
          aria-label={`${selectedRole.label} sign in form`}
          className="lg:col-span-5 flex flex-col"
        >
          <div className="bg-white border border-line rounded-2xl overflow-hidden flex-1 flex flex-col shadow-[0_12px_36px_-18px_rgba(38,18,7,0.18)]">
            <div className="h-1 w-full bg-gradient-to-r from-[#B84208] via-[#EA580C] to-[#F59E0B]" />

            <div className="p-6 border-b border-line space-y-2">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-saffron text-white flex items-center justify-center shrink-0">
                  <SelectedIcon className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-saffron">Selected Role</p>
                  <h2 className="font-display text-lg font-extrabold text-ochre-deep leading-snug">
                    {selectedRole.label}
                  </h2>
                </div>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                {selectedRole.helperNote}
              </p>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between gap-6">
              {!authReady || roleLoading ? (
                <p className="py-10 text-center text-sm text-ink-muted">
                  Checking active authorised session…
                </p>
              ) : (
                <div className="space-y-5">
                  {/* Active Session Notice */}
                  {currentSessionInfo && (
                    <div className="p-4 rounded-xl bg-surface border border-line space-y-3">
                      <div className="space-y-0.5 text-xs">
                        <p className="font-bold text-ochre-deep flex items-center gap-1.5">
                          <UserCheck className="size-4 text-emerald-700 shrink-0" />
                          Currently signed in: {currentSessionInfo.label}
                        </p>
                        <p className="text-ink-muted">{currentSessionInfo.roleText}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {isRoleMatchingSession && (
                          <button
                            type="button"
                            onClick={() => navigateAfterLogin(selectedRole)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark cursor-pointer"
                          >
                            Continue to {selectedRole.shortLabel}
                            <ArrowRight className="size-3.5" />
                          </button>
                        )}
                        {!isRoleMatchingSession && currentSessionInfo.route && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(
                                currentSessionInfo.route!,
                                undefined,
                                undefined,
                                currentSessionInfo.loginMode
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-line text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer"
                          >
                            {currentSessionInfo.cta}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void signOutUser()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-line text-xs font-semibold text-ink-muted hover:text-rose-700 hover:border-rose-300 cursor-pointer"
                        >
                          <LogOut className="size-3.5" />
                          Sign Out
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Credentials Form (for all ID & password roles) */}
                  {selectedRole.authMode !== 'google_only' && (
                    <form onSubmit={(e) => void handleCredentialSubmit(e)} className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-role-login-id"
                          className="block text-xs font-bold text-ochre-deep"
                        >
                          {selectedRole.idLabel}
                        </label>
                        <div className="relative">
                          <KeyRound className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="auth-role-login-id"
                            type="text"
                            required
                            autoComplete="username"
                            value={loginId}
                            onChange={(e) => setLoginId(e.target.value)}
                            placeholder={selectedRole.idPlaceholder}
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-line bg-canvas/50 text-sm font-mono text-ink focus:outline-none focus:border-saffron focus:bg-white transition-colors"
                          />
                        </div>
                        {previewEmailHint && (
                          <p className="text-[11px] text-ink-muted font-mono truncate">
                            Auth ID: {previewEmailHint}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-role-password"
                          className="block text-xs font-bold text-ochre-deep"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <Lock className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="auth-role-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter assigned password"
                            className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-line bg-canvas/50 text-sm text-ink focus:outline-none focus:border-saffron focus:bg-white transition-colors"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-ink-muted hover:text-ochre-deep cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || googleBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <Lock className="size-4" />
                        {submitting ? 'Verifying Credentials…' : `Sign In · ${selectedRole.shortLabel}`}
                      </button>
                    </form>
                  )}

                  {/* Divider when both Credentials & Google are supported */}
                  {selectedRole.authMode === 'credentials_or_google' && (
                    <div className="relative flex items-center" role="separator" aria-label="or">
                      <div className="flex-1 border-t border-line" />
                      <span className="px-3 text-xs font-semibold text-ink-muted bg-white">or</span>
                      <div className="flex-1 border-t border-line" />
                    </div>
                  )}

                  {/* Google Sign-In option */}
                  {(selectedRole.authMode === 'credentials_or_google' ||
                    selectedRole.authMode === 'google_only') && (
                    <button
                      type="button"
                      disabled={googleBusy || submitting}
                      onClick={() => void handleGoogleLogin()}
                      className={`w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer ${
                        selectedRole.authMode === 'google_only'
                          ? 'bg-saffron hover:bg-saffron-hover text-white'
                          : 'bg-white border border-line hover:border-saffron text-ochre-deep hover:bg-surface/60'
                      }`}
                    >
                      <GoogleIcon />
                      {googleBusy ? 'Signing in with Google…' : 'Continue with Google'}
                    </button>
                  )}

                  {/* Error Alert */}
                  {displayError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2"
                    >
                      <AlertCircle className="size-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold break-words">{displayError}</p>
                        {feedback?.needsFirebaseSetup && (
                          <p className="text-[11px] text-rose-800">
                            Ask the Primary District Admin to confirm Email/Password sign-in is enabled in Firebase Authentication.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Direct DPSC App Link Box */}
              <div className="pt-4 border-t border-line space-y-2 text-xs text-ink-muted">
                <p className="font-semibold text-ochre-deep flex items-center gap-1.5">
                  <Smartphone className="size-3.5 text-saffron shrink-0" />
                  Direct link for DPSC Android App
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-lg bg-surface border border-line font-mono text-[11px] text-ink">
                    {directAppLoginUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="px-3 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-ochre-deep font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedLink ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Restricted strictly to authorised officials, judges, desk officers, and sub-division convenors. You can also deep-link a specific role with <span className="font-mono">?role=judges</span>, <span className="font-mono">?role=verification</span>, <span className="font-mono">?role=registration</span>, <span className="font-mono">?role=chairman</span>, or <span className="font-mono">?role=admin</span>.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
