import { useCallback, useEffect, useState } from 'react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer, Header, PageBackBar } from './components/Layout';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PortalModals } from './components/PortalModalsWrapper';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { PortalUiProvider } from './context/PortalUiContext';
import { ToastProvider } from './context/ToastContext';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { AuthorizedLoginPage } from './pages/AuthorizedLoginPage';
import { CertificateVerifyPage } from './pages/CertificateVerifyPage';
import { CounselingPage } from './pages/CounselingPage';
import { CouponSheet12x18Page } from './pages/CouponSheet12x18Page';
import { CouponVerifyPage } from './pages/CouponVerifyPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { JudgePortalPage } from './pages/JudgePortalPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportingPortalPage } from './pages/ReportingPortalPage';
import { ScheduleResultsPage, type ScheduleTabMode } from './pages/ScheduleResultsPage';
import { Sports2026Page } from './pages/Sports2026Page';
import { StaffPortalPage } from './pages/StaffPortalPage';
import { TrackPage } from './pages/TrackPage';
import { TransferAdminPage } from './pages/TransferAdminPage';
import { TransferPortalPage } from './pages/TransferPortalPage';
import { TransferVerifyPage } from './pages/TransferVerifyPage';
import type { AppRoute, PanchayatId } from './types/sports';

const VALID_ROUTES: AppRoute[] = ['home', 'sports-2026', 'counseling', 'counseling-tv', 'register', 'track', 'schedule', 'guide', 'staff', 'judges', 'reporting', 'verify-coupon', 'verify-certificate', 'coupon-sheet-12x18', 'authorized-login', 'admin', 'transfer', 'verify-transfer', 'admin-transfer'];

function isAdminHashLocation(): { isAdminTrigger: boolean; loginMode: 'admin' | 'si' } {
  if (typeof window === 'undefined') return { isAdminTrigger: false, loginMode: 'admin' };
  const hashClean = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  const pathClean = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (hashClean === 'si-login' || hashClean === 'si' || pathClean === 'si-login' || pathClean === 'si') {
    return { isAdminTrigger: true, loginMode: 'si' };
  }
  if (hashClean === 'admin' || pathClean === 'admin') {
    return { isAdminTrigger: true, loginMode: 'admin' };
  }
  return { isAdminTrigger: false, loginMode: 'admin' };
}

function isTvModeFromLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('tv') === 'true') return true;
  const hashQuery = window.location.hash.split('?')[1] || '';
  if (hashQuery) {
    const hashParams = new URLSearchParams(hashQuery);
    if (hashParams.get('tv') === 'true') return true;
  }
  return false;
}

function resolveRouteFromLocation(): {
  route: AppRoute;
  loginMode: 'admin' | 'si';
  scheduleTab: ScheduleTabMode;
  verifyIosmsId?: string;
} {
  if (typeof window === 'undefined') return { route: 'home', loginMode: 'admin', scheduleTab: 'schedule' };
  const rawHash = window.location.hash.split('?')[0].replace(/^#\/?/, '').trim();
  const hashClean = rawHash.toLowerCase();
  if (hashClean === 'admin/transfer' || hashClean === 'admin-transfer' || hashClean === 'transfer-admin') {
    return { route: 'admin-transfer', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean.startsWith('verify/')) {
    const idPart = decodeURIComponent(rawHash.slice('verify/'.length)).split('/')[0].trim();
    return { route: 'verify-transfer', loginMode: 'admin', scheduleTab: 'schedule', verifyIosmsId: idPart };
  }
  if (hashClean === 'transfer' || hashClean === 'surplus-transfer') {
    return { route: 'transfer', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean === 'si-login' || hashClean === 'si') {
    return { route: 'admin', loginMode: 'si', scheduleTab: 'schedule' };
  }
  if (hashClean === 'judge' || hashClean === 'judges' || hashClean === 'judge-result' || hashClean === 'judges-result') {
    return { route: 'judges', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    hashClean === 'authorized-login' ||
    hashClean === 'authorised-login' ||
    hashClean === 'official-login' ||
    hashClean === 'app-login' ||
    hashClean === 'portal-login' ||
    hashClean === 'login'
  ) {
    return { route: 'authorized-login', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean === 'reporting' || hashClean === 'verification' || hashClean === 'reporting-day' || hashClean === '23dec') {
    return { route: 'reporting', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean === 'verify-coupon' || hashClean === 'coupon-verify' || hashClean === 'food-coupon') {
    return { route: 'verify-coupon', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    hashClean === 'verify-certificate' ||
    hashClean === 'certificate' ||
    hashClean === 'certificates' ||
    hashClean === 'digital-certificate' ||
    hashClean === 'download-certificate'
  ) {
    return { route: 'verify-certificate', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean === 'coupon-sheet-12x18' || hashClean === '12x18-coupons' || hashClean === 'coupon-12x18') {
    return { route: 'coupon-sheet-12x18', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (hashClean === 'result' || hashClean === 'results' || hashClean === 'live-results') {
    return { route: 'schedule', loginMode: 'admin', scheduleTab: 'results' };
  }
  if (hashClean === 'tally') {
    return { route: 'schedule', loginMode: 'admin', scheduleTab: 'tally' };
  }
  if (
    hashClean === 'counseling-tv' ||
    hashClean === 'counseling/tv' ||
    hashClean === 'tv-counseling'
  ) {
    return { route: 'counseling-tv', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    hashClean === 'counseling' ||
    hashClean === 'counselling' ||
    hashClean === 'special-ed-counseling'
  ) {
    const hashQuery = window.location.hash.split('?')[1] || '';
    const isTv = new URLSearchParams(hashQuery).get('tv') === 'true';
    return { route: isTv ? 'counseling-tv' : 'counseling', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    hashClean === 'sports-2026' ||
    hashClean === 'sports2026' ||
    hashClean === 'sports' ||
    hashClean === 'annual-sports-2026'
  ) {
    return { route: 'sports-2026', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (VALID_ROUTES.includes(hashClean as AppRoute)) {
    return { route: hashClean as AppRoute, loginMode: 'admin', scheduleTab: 'schedule' };
  }
  const rawPath = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
  const pathClean = rawPath.toLowerCase();
  if (pathClean === 'admin/transfer' || pathClean === 'admin-transfer' || pathClean === 'transfer-admin') {
    return { route: 'admin-transfer', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean.startsWith('verify/')) {
    const idPart = decodeURIComponent(rawPath.slice('verify/'.length)).split('/')[0].trim();
    return { route: 'verify-transfer', loginMode: 'admin', scheduleTab: 'schedule', verifyIosmsId: idPart };
  }
  if (pathClean === 'transfer' || pathClean === 'surplus-transfer') {
    return { route: 'transfer', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean === 'si-login' || pathClean === 'si') {
    return { route: 'admin', loginMode: 'si', scheduleTab: 'schedule' };
  }
  if (pathClean === 'judge' || pathClean === 'judges' || pathClean === 'judge-result' || pathClean === 'judges-result') {
    return { route: 'judges', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    pathClean === 'authorized-login' ||
    pathClean === 'authorised-login' ||
    pathClean === 'official-login' ||
    pathClean === 'app-login' ||
    pathClean === 'portal-login' ||
    pathClean === 'login'
  ) {
    return { route: 'authorized-login', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean === 'reporting' || pathClean === 'verification' || pathClean === 'reporting-day' || pathClean === '23dec') {
    return { route: 'reporting', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean === 'verify-coupon' || pathClean === 'coupon-verify' || pathClean === 'food-coupon') {
    return { route: 'verify-coupon', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    pathClean === 'verify-certificate' ||
    pathClean === 'certificate' ||
    pathClean === 'certificates' ||
    pathClean === 'digital-certificate' ||
    pathClean === 'download-certificate'
  ) {
    return { route: 'verify-certificate', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean === 'coupon-sheet-12x18' || pathClean === '12x18-coupons' || pathClean === 'coupon-12x18') {
    return { route: 'coupon-sheet-12x18', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (pathClean === 'result' || pathClean === 'results' || pathClean === 'live-results') {
    return { route: 'schedule', loginMode: 'admin', scheduleTab: 'results' };
  }
  if (
    pathClean === 'counseling-tv' ||
    pathClean === 'counseling/tv' ||
    pathClean === 'tv-counseling'
  ) {
    return { route: 'counseling-tv', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    pathClean === 'counseling' ||
    pathClean === 'counselling' ||
    pathClean === 'special-ed-counseling'
  ) {
    const isTv = new URLSearchParams(window.location.search).get('tv') === 'true';
    return { route: isTv ? 'counseling-tv' : 'counseling', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (
    pathClean === 'sports-2026' ||
    pathClean === 'sports2026' ||
    pathClean === 'sports' ||
    pathClean === 'annual-sports-2026'
  ) {
    return { route: 'sports-2026', loginMode: 'admin', scheduleTab: 'schedule' };
  }
  if (VALID_ROUTES.includes(pathClean as AppRoute)) {
    return { route: pathClean as AppRoute, loginMode: 'admin', scheduleTab: 'schedule' };
  }
  return { route: 'home', loginMode: 'admin', scheduleTab: 'schedule' };
}

function RestrictedSportsNotice({
  title,
  onNavigate,
}: {
  title: string;
  onNavigate: (
    route: AppRoute,
    refCode?: string,
    panchayatId?: PanchayatId,
    loginMode?: 'admin' | 'si',
    nextScheduleTab?: ScheduleTabMode
  ) => void;
}) {
  return (
    <section className="mx-auto max-w-2xl px-4 sm:px-6 py-16 sm:py-24">
      <div className="bg-white border border-line rounded-2xl p-8 sm:p-10 text-center space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
            North 24 Parganas DPSC · Restricted Page
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            This sports module is restricted to authorised department officials. Public visitors can view Live Results or browse official DPSC notices and downloads on the homepage.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('schedule', undefined, undefined, undefined, 'results')}
            className="px-5 py-2.5 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-sm font-bold transition-colors cursor-pointer"
          >
            Live Results
          </button>
          <button
            type="button"
            onClick={() => onNavigate('authorized-login')}
            className="px-5 py-2.5 rounded-xl bg-ochre-deep hover:bg-ochre-dark text-white text-sm font-bold transition-colors cursor-pointer"
          >
            Sports Department Login
          </button>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-5 py-2.5 rounded-xl bg-surface hover:bg-saffron-soft border border-line text-ochre-deep text-sm font-semibold transition-colors cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    </section>
  );
}

function AppShell() {
  const {
    authReady,
    roleLoading,
    hasAdminConsoleAccess,
    isActiveSubdivisionUser,
    isActiveJudge,
    isActiveReportingOfficer,
    isActiveStaff,
  } = useFirebase();
  const isSignedInOfficial =
    hasAdminConsoleAccess ||
    isActiveSubdivisionUser ||
    isActiveJudge ||
    isActiveReportingOfficer ||
    isActiveStaff;
  const initialLoc = resolveRouteFromLocation();
  const initialAdminTrigger = isAdminHashLocation();

  const [activeRoute, setActiveRoute] = useState<AppRoute>(() =>
    initialAdminTrigger.isAdminTrigger ? 'home' : initialLoc.route
  );
  const [adminLoginMode, setAdminLoginMode] = useState<'admin' | 'si'>(() => initialLoc.loginMode);
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(() => initialAdminTrigger.isAdminTrigger);
  const [scheduleTab, setScheduleTab] = useState<ScheduleTabMode>(() => initialLoc.scheduleTab);
  const [tvMode, setTvMode] = useState<boolean>(() => isTvModeFromLocation() && initialLoc.route === 'schedule');
  const [routeHistory, setRouteHistory] = useState<AppRoute[]>(() => [
    initialAdminTrigger.isAdminTrigger ? 'home' : initialLoc.route,
  ]);
  const [trackRefCode, setTrackRefCode] = useState<string>('');
  const [verifyIosmsId, setVerifyIosmsId] = useState<string>(() => initialLoc.verifyIosmsId || '');
  const [preselectedPanchayatId, setPreselectedPanchayatId] = useState<PanchayatId | ''>('');

  const handleToggleTvMode = useCallback((next?: boolean) => {
    setTvMode((prev) => {
      const target = typeof next === 'boolean' ? next : !prev;
      if (typeof window !== 'undefined') {
        const targetUrl = target ? '/result?tv=true' : '/result';
        window.history.replaceState({ route: 'schedule', scheduleTab: 'results', tv: target }, '', targetUrl);
      }
      return target;
    });
    setScheduleTab('results');
  }, []);

  const handleAdminLoginSuccess = useCallback(() => {
    setAdminModalOpen(false);
    setTvMode(false);
    // Keep admin on Counseling console if they signed in directly from #counseling / #counseling-tv
    if (activeRoute === 'counseling' || activeRoute === 'counseling-tv') {
      return;
    }
    setActiveRoute('admin');
    setRouteHistory((prev) => (prev[prev.length - 1] === 'admin' ? prev : [...prev.slice(-19), 'admin']));
    if (typeof window !== 'undefined' && window.location.hash !== '#admin') {
      window.history.replaceState({ route: 'admin', loginMode: 'admin' }, '', '/#admin');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeRoute]);

  // Automatically enter Admin Console once authenticated while the #admin login modal or #admin hash is active
  useEffect(() => {
    if (!authReady || roleLoading) return;
    if (hasAdminConsoleAccess && (adminModalOpen || isAdminHashLocation().isAdminTrigger)) {
      handleAdminLoginSuccess();
    }
  }, [authReady, roleLoading, adminModalOpen, hasAdminConsoleAccess, handleAdminLoginSuccess]);

  useEffect(() => {
    const syncRouteFromBrowser = () => {
      const adminTrigger = isAdminHashLocation();
      if (adminTrigger.isAdminTrigger) {
        setTvMode(false);
        setAdminLoginMode(adminTrigger.loginMode);
        if (hasAdminConsoleAccess) {
          setAdminModalOpen(false);
          setActiveRoute('admin');
          setRouteHistory((prev) => (prev[prev.length - 1] === 'admin' ? prev : [...prev.slice(-19), 'admin']));
        } else {
          // Keep homepage visible and automatically open the Admin Login modal
          setAdminModalOpen(true);
        }
        return;
      }

      setAdminModalOpen(false);
      const next = resolveRouteFromLocation();
      setActiveRoute(next.route);
      if (next.route === 'verify-transfer') {
        setVerifyIosmsId(next.verifyIosmsId || '');
      }
      if (next.route === 'schedule') {
        setScheduleTab(next.scheduleTab);
        setTvMode(isTvModeFromLocation());
      } else {
        setTvMode(false);
      }
      setRouteHistory((prev) => {
        if (prev[prev.length - 1] === next.route) return prev;
        if (prev.length > 1 && prev[prev.length - 2] === next.route) {
          return prev.slice(0, -1);
        }
        return [...prev, next.route];
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', syncRouteFromBrowser);
    window.addEventListener('popstate', syncRouteFromBrowser);
    return () => {
      window.removeEventListener('hashchange', syncRouteFromBrowser);
      window.removeEventListener('popstate', syncRouteFromBrowser);
    };
  }, [hasAdminConsoleAccess]);

  const handleCloseAdminModal = useCallback(() => {
    setAdminModalOpen(false);
    if (typeof window !== 'undefined') {
      const hashClean = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
      if (hashClean === 'admin' || hashClean === 'si' || hashClean === 'si-login') {
        const fallbackHash = activeRoute === 'home' || activeRoute === 'admin' ? '' : `#${activeRoute}`;
        window.history.replaceState({ route: activeRoute === 'admin' ? 'home' : activeRoute }, '', fallbackHash || '/');
      }
    }
  }, [activeRoute]);

  const handleNavigate = useCallback(
    (
      route: AppRoute,
      refCode?: string,
      panchayatId?: PanchayatId,
      loginMode?: 'admin' | 'si',
      nextScheduleTab?: ScheduleTabMode
    ) => {
      if (refCode !== undefined) {
        setTrackRefCode(refCode);
      }
      if (route === 'register') {
        setPreselectedPanchayatId(panchayatId ?? '');
      }
      if (route === 'admin') {
        const nextMode = loginMode ?? 'admin';
        setAdminLoginMode(nextMode);
        if (!hasAdminConsoleAccess) {
          setAdminModalOpen(true);
          if (typeof window !== 'undefined') {
            const targetHash = nextMode === 'si' ? '#si-login' : '#admin';
            if (window.location.hash !== targetHash) {
              window.history.pushState({ route: 'admin', loginMode: nextMode }, '', `/${targetHash}`);
            }
          }
          return;
        }
      }
      if (route === 'schedule') {
        setScheduleTab(nextScheduleTab ?? 'schedule');
      }
      if (route !== 'schedule' || nextScheduleTab !== 'results') {
        setTvMode(false);
      }

      const targetUrl =
        route === 'home'
          ? '/'
          : route === 'admin' && loginMode === 'si'
            ? '/#si-login'
            : route === 'admin-transfer'
              ? '/#/admin/transfer'
              : route === 'transfer'
                ? '/#/transfer'
                : route === 'verify-transfer'
                  ? `/#/verify/${encodeURIComponent(refCode || verifyIosmsId || '')}`
                  : route === 'schedule' && nextScheduleTab === 'results'
                    ? '/result'
                    : route === 'schedule' && nextScheduleTab === 'tally'
                      ? '/#tally'
                      : `/#${route}`;

      if (
        route !== activeRoute ||
        (typeof window !== 'undefined' && `${window.location.pathname}${window.location.hash}` !== targetUrl)
      ) {
        if (route !== activeRoute) {
          setActiveRoute(route);
          setRouteHistory((prev) => [...prev.slice(-19), route]);
        }
        if (typeof window !== 'undefined') {
          window.history.pushState({ route, loginMode: loginMode ?? 'admin', scheduleTab: nextScheduleTab }, '', targetUrl);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeRoute, hasAdminConsoleAccess]
  );

  const previousRoute: AppRoute | null =
    routeHistory.length > 1 ? routeHistory[routeHistory.length - 2] : activeRoute !== 'home' ? 'home' : null;

  const handleBack = useCallback(() => {
    setTvMode(false);
    const nextHistory = routeHistory.length > 1 ? routeHistory.slice(0, -1) : (['home'] as AppRoute[]);
    const target = nextHistory[nextHistory.length - 1];
    setRouteHistory(nextHistory);
    setActiveRoute(target);
    if (typeof window !== 'undefined') {
      const targetUrl = target === 'home' ? '/' : `/#${target}`;
      window.history.replaceState({ route: target }, '', targetUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [routeHistory]);

  const hideChromeForFullScreen =
    (tvMode && activeRoute === 'schedule') ||
    activeRoute === 'counseling' ||
    activeRoute === 'counseling-tv';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-canvas text-ink">
      {!hideChromeForFullScreen && <Header activeRoute={activeRoute} onNavigate={handleNavigate} />}
      {!hideChromeForFullScreen && activeRoute !== 'home' && (
        <PageBackBar
          activeRoute={activeRoute}
          previousRoute={previousRoute}
          onBack={handleBack}
          onGoHome={() => handleNavigate('home')}
        />
      )}
      <main id="main-content" className="flex-1 w-full min-w-0">
        {activeRoute === 'home' && <HomePage onNavigate={handleNavigate} />}
        {activeRoute === 'sports-2026' && <Sports2026Page onNavigate={handleNavigate} />}
        {activeRoute === 'counseling' && (
          <CounselingPage
            tvMode={false}
            onNavigate={handleNavigate}
            onRequestAdminLogin={() => {
              setAdminLoginMode('admin');
              setAdminModalOpen(true);
            }}
          />
        )}
        {activeRoute === 'counseling-tv' && (
          <CounselingPage
            tvMode={true}
            onNavigate={handleNavigate}
            onRequestAdminLogin={() => {
              setAdminLoginMode('admin');
              setAdminModalOpen(true);
            }}
          />
        )}
        {activeRoute === 'register' && (
          <RegisterPage initialPanchayatId={preselectedPanchayatId} onNavigate={handleNavigate} />
        )}
        {activeRoute === 'track' &&
          (isSignedInOfficial ? (
            <TrackPage initialRefCode={trackRefCode} onNavigate={handleNavigate} />
          ) : (
            <RestrictedSportsNotice title="Participant Tracking Restricted" onNavigate={handleNavigate} />
          ))}
        {activeRoute === 'schedule' && (
          <ScheduleResultsPage
            initialTab={scheduleTab}
            tvMode={tvMode}
            onToggleTvMode={handleToggleTvMode}
          />
        )}
        {activeRoute === 'guide' &&
          (isSignedInOfficial ? (
            <GuidePage onNavigate={handleNavigate} />
          ) : (
            <RestrictedSportsNotice title="Internal Sports Guide Restricted" onNavigate={handleNavigate} />
          ))}
        {activeRoute === 'staff' && <StaffPortalPage />}
        {activeRoute === 'judges' && <JudgePortalPage />}
        {activeRoute === 'reporting' && <ReportingPortalPage />}
        {activeRoute === 'verify-coupon' && <CouponVerifyPage />}
        {activeRoute === 'verify-certificate' && <CertificateVerifyPage />}
        {activeRoute === 'coupon-sheet-12x18' && <CouponSheet12x18Page onNavigate={handleNavigate} />}
        {activeRoute === 'authorized-login' && <AuthorizedLoginPage onNavigate={handleNavigate} />}
        {activeRoute === 'admin' && <AdminConsolePage initialLoginMode={adminLoginMode} />}
        {activeRoute === 'transfer' && <TransferPortalPage />}
        {activeRoute === 'verify-transfer' && <TransferVerifyPage iosmsId={verifyIosmsId} />}
        {activeRoute === 'admin-transfer' && (
          <TransferAdminPage
            onBackToMainAdmin={() => handleNavigate('admin')}
            onOpenPublicPortal={() => handleNavigate('transfer')}
          />
        )}
      </main>
      {!hideChromeForFullScreen && <Footer activeRoute={activeRoute} onNavigate={handleNavigate} />}
      {!hideChromeForFullScreen && (
        <OfflineIndicator
          activeRoute={activeRoute}
          onOpenSchedule={() => handleNavigate('schedule', undefined, undefined, undefined, 'results')}
        />
      )}
      <PortalModals />
      <AdminLoginModal
        open={adminModalOpen && !hasAdminConsoleAccess}
        initialMode={adminLoginMode}
        onClose={handleCloseAdminModal}
        onLoginSuccess={handleAdminLoginSuccess}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <PortalUiProvider>
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        </PortalUiProvider>
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
