import { useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Clock,
  Contrast,
  ExternalLink,
  Globe,
  Home,
  Mail,
  MapPin,
  Menu,
  MessageSquareWarning,
  Phone,
  Search,
  ShieldCheck,
  Smartphone,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  ASSET_IMAGES,
  OFFICIAL_ANDROID_APP_URL,
  OFFICIAL_FACEBOOK_PAGE_URL,
} from '../data/defaults';
import { PORTAL_TEXT, WB_GOVT_LINKS, type ServiceModalType } from '../data/dpscPortalData';
import { useFirebase } from '../context/FirebaseContext';
import { usePortalUi } from '../context/PortalUiContext';
import { PWAInstallButton } from './PWAInstallButton';
import type { ScheduleTabMode } from '../pages/ScheduleResultsPage';
import type { AppRoute, PanchayatId } from '../types/sports';

type NavHandler = (
  route: AppRoute,
  refCode?: string,
  panchayatId?: PanchayatId,
  loginMode?: 'admin' | 'si',
  nextScheduleTab?: ScheduleTabMode
) => void;

type CivicNavItem =
  | { id: string; label: string; type: 'route'; route: AppRoute }
  | { id: string; label: string; type: 'scroll'; sectionId: string }
  | { id: string; label: string; type: 'modal'; modal: Exclude<ServiceModalType, null> };

export function CircleCrest({ className = 'size-12' }: { className?: string }) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill="#E65100" />
        <circle cx="20" cy="14" r="4" fill="#FFA000" />
        <circle cx="20" cy="20" r="15.5" fill="none" stroke="#1E293B" strokeWidth="2.5" />
        <path d="M9 26c5.5-8 16.5-8 22 0" stroke="#FFF3E0" strokeWidth="2.8" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <img
      src={ASSET_IMAGES.crest}
      alt="District Primary School Council (DPSC), North 24 Parganas Official Logo"
      loading="eager"
      decoding="async"
      onError={() => setImgError(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 ring-1 ring-amber-300/80 shadow-xs shrink-0`}
    />
  );
}

function scrollToSectionOnHome(sectionId: string, activeRoute: AppRoute, onNavigate: NavHandler) {
  if (activeRoute !== 'home') {
    onNavigate('home');
    window.setTimeout(() => {
      const target = document.getElementById(sectionId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return;
  }
  const target = document.getElementById(sectionId);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

export function Header({
  activeRoute,
  onNavigate,
}: {
  activeRoute: AppRoute;
  onNavigate: NavHandler;
}) {
  const {
    isAdmin,
    isSiOfficial,
    isActiveStaff,
    isActiveJudge,
    isActiveReportingOfficer,
    isActiveSubdivisionUser,
    portalDetails,
  } = useFirebase();
  const {
    lang,
    toggleLang,
    fontScale,
    setFontScale,
    highContrast,
    toggleHighContrast,
    globalSearch,
    setGlobalSearch,
    openServiceModal,
  } = usePortalUi();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<string>('home');
  const t = PORTAL_TEXT[lang];

  const isAppointmentEnabled = portalDetails.chairmanAppointmentEnabled !== false;

  const navItems: CivicNavItem[] = [
    { id: 'home', label: t.nav.home, type: 'route', route: 'home' },
    { id: 'about', label: t.nav.about, type: 'scroll', sectionId: 'about' },
    { id: 'notices', label: t.nav.notices, type: 'scroll', sectionId: 'notices' },
    ...(isAppointmentEnabled
      ? [{ id: 'appointment', label: t.nav.appointment, type: 'modal' as const, modal: 'appointment' as const }]
      : []),
    { id: 'teachers', label: t.nav.teachers, type: 'modal', modal: 'teachers' },
    { id: 'circles', label: t.nav.circles, type: 'modal', modal: 'circles' },
    { id: 'downloads', label: t.nav.downloads, type: 'scroll', sectionId: 'downloads' },
    { id: 'gallery', label: t.nav.gallery, type: 'scroll', sectionId: 'gallery' },
    { id: 'rti', label: t.nav.rti, type: 'modal', modal: 'rti' },
    { id: 'transfer', label: lang === 'en' ? 'Transfer' : 'বদলি', type: 'route', route: 'transfer' },
    { id: 'sports-2026', label: t.nav.sports2026, type: 'route', route: 'sports-2026' },
    { id: 'contact', label: t.nav.contact, type: 'scroll', sectionId: 'contact' },
  ];

  const go = (route: AppRoute, loginMode?: 'admin' | 'si') => {
    onNavigate(route, undefined, undefined, loginMode);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavClick = (item: CivicNavItem) => {
    setActiveNav(item.id);
    setMobileOpen(false);
    if (item.type === 'route') {
      go(item.route);
    } else if (item.type === 'scroll') {
      scrollToSectionOnHome(item.sectionId, activeRoute, onNavigate);
    } else {
      openServiceModal(item.modal);
    }
  };

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveNav('notices');
    scrollToSectionOnHome('notices', activeRoute, onNavigate);
  };

  const officialButton = (() => {
    if (isAdmin) return { label: 'Admin Console', onClick: () => go('admin', 'admin') };
    if (isSiOfficial) return { label: 'DPSC Console', onClick: () => go('admin', 'si') };
    if (isActiveReportingOfficer) return { label: 'Reporting Desk', onClick: () => go('reporting') };
    if (isActiveJudge) return { label: 'Judges Desk', onClick: () => go('judges') };
    if (isActiveStaff) return { label: 'Field Staff Desk', onClick: () => go('staff') };
    if (isActiveSubdivisionUser) return { label: 'Sub-Division Entry', onClick: () => go('register') };
    return { label: t.officialLogin, onClick: () => go('authorized-login') };
  })();

  const isActive = (item: CivicNavItem) => {
    if (item.id === 'transfer') {
      return activeRoute === 'transfer' || activeRoute === 'verify-transfer';
    }
    if (item.id === 'sports-2026') {
      return (
        activeRoute === 'sports-2026' ||
        activeRoute === 'schedule' ||
        activeRoute === 'verify-certificate'
      );
    }
    if (item.id === 'home' && activeRoute === 'home' && activeNav === 'home') return true;
    return activeRoute === 'home' && activeNav === item.id;
  };

  return (
    <header id="home" className="w-full no-print">
      {/* Tier 1: Govt Utility & Accessibility Bar */}
      <div className="bg-[#1E293B] text-slate-100 border-b border-slate-700 hc:bg-black hc:border-amber-400 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-medium tracking-wide text-amber-200 hc:text-amber-300 truncate">
              {t.govtTop}
            </span>
            <span className="hidden md:inline text-slate-500" aria-hidden="true">
              |
            </span>
            <a
              href="#main-content"
              className="hidden md:inline text-slate-200 hover:text-amber-300 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
            >
              {t.skipToContent}
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Text Size A- / A / A+ */}
            <div
              className="flex items-center border border-slate-600 hc:border-amber-400 rounded overflow-hidden"
              role="group"
              aria-label="Text size controls"
            >
              {(['sm', 'md', 'lg'] as const).map((scale, idx) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => setFontScale(scale)}
                  aria-pressed={fontScale === scale}
                  className={`px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    idx === 1 ? 'border-x border-slate-600 hc:border-amber-400' : ''
                  } ${
                    fontScale === scale
                      ? 'bg-[#FF6F00] text-white hc:bg-amber-400 hc:text-black'
                      : 'text-slate-200 hover:bg-slate-700 hc:text-white hc:hover:bg-zinc-800'
                  }`}
                >
                  {scale === 'sm' ? 'A-' : scale === 'md' ? 'A' : 'A+'}
                </button>
              ))}
            </div>

            {/* High Contrast Toggle */}
            <button
              type="button"
              onClick={toggleHighContrast}
              aria-pressed={highContrast}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highContrast
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'border-slate-600 text-slate-100 hover:bg-slate-700'
              }`}
            >
              <Contrast className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {highContrast ? t.normalContrast : t.highContrast}
              </span>
            </button>

            {/* EN / বাংলা Language Toggle */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle language between English and Bengali"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hc:border-amber-400 hc:bg-black hc:text-amber-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>

            {/* Discreet Official Login */}
            <button
              type="button"
              onClick={officialButton.onClick}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-[#E65100] hover:border-[#E65100] text-white hc:border-amber-400 hc:text-amber-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{officialButton.label}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tier 2: Official Identity Band + Global Search */}
      <div className="bg-white border-b border-amber-200/80 hc:bg-[#09090B] hc:border-amber-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveNav('home');
              go('home');
            }}
            className="flex items-center gap-3.5 sm:gap-4 text-left group cursor-pointer focus:outline-none min-w-0"
          >
            <CircleCrest className="size-14 sm:size-16" />
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-[#E65100] hc:text-amber-300">
                {lang === 'en'
                  ? 'Estd. under WB Primary Education Act, 1973'
                  : 'পশ্চিমবঙ্গ প্রাথমিক শিক্ষা আইন, ১৯৭৩'}
              </p>
              <p className="font-serif text-lg sm:text-2xl font-bold text-[#1E293B] hc:text-white leading-tight mt-0.5 truncate">
                {t.councilTitle}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 hc:text-amber-200/90 mt-0.5 font-medium truncate">
                {t.councilSubtitle}
              </p>
            </div>
          </button>

          <form
            onSubmit={handleGlobalSearch}
            className="w-full lg:w-[360px] shrink-0"
            role="search"
            aria-label="Search portal notices and circulars"
          >
            <div className="flex items-center rounded-md border border-amber-300/90 bg-[#FFFBF5] hc:bg-zinc-900 hc:border-amber-400 focus-within:ring-2 focus-within:ring-[#E65100] overflow-hidden transition-shadow">
              <label htmlFor="header-portal-search" className="sr-only">
                {t.searchPlaceholder}
              </label>
              <div className="pl-3 text-slate-500 hc:text-amber-300">
                <Search className="size-4" aria-hidden="true" />
              </div>
              <input
                id="header-portal-search"
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full bg-transparent px-2.5 py-2.5 text-sm text-[#1E293B] placeholder:text-slate-500 hc:text-white hc:placeholder:text-zinc-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2.5 bg-[#E65100] hover:bg-[#BF360C] text-white hc:bg-amber-400 hc:text-black text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.searchButton}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Tier 3: Sticky Saffron Primary Navigation Bar */}
      <nav
        aria-label="Primary Navigation"
        className="sticky top-0 z-40 bg-[#E65100] text-white shadow-sm border-b border-[#BF360C] hc:bg-black hc:border-b-2 hc:border-amber-400"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-12">
            <div className="hidden lg:flex items-center gap-0.5 w-full overflow-x-auto">
              {navItems.map((item) => {
                const active = isActive(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item)}
                    className={`relative px-3 py-3 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'text-white bg-[#BF360C] hc:bg-amber-400 hc:text-black'
                        : 'text-amber-50 hover:text-white hover:bg-[#D84315] hc:text-amber-100 hc:hover:bg-zinc-900 hc:hover:text-amber-300'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#FFA000] hc:bg-white"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex lg:hidden items-center justify-between w-full">
              <span className="text-sm font-semibold tracking-wide text-white hc:text-amber-300">
                {lang === 'en' ? 'Portal Navigation' : 'পোর্টাল মেনু'}
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen((prev) => !prev)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-primary-nav"
                aria-label="Toggle navigation menu"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#BF360C] hover:bg-[#A62E09] text-white hc:bg-amber-400 hc:text-black text-sm font-medium cursor-pointer"
              >
                {mobileOpen ? <X className="size-4" /> : <Menu className="size-4" />}
                <span>{mobileOpen ? 'Close' : 'Menu'}</span>
              </button>
            </div>
          </div>
        </div>

        {mobileOpen && (
          <div
            id="mobile-primary-nav"
            className="lg:hidden bg-[#D84315] border-t border-[#BF360C] hc:bg-zinc-950 hc:border-amber-400"
          >
            <div className="px-4 py-2 space-y-1">
              {navItems.map((item) => {
                const active = isActive(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item)}
                    className={`w-full text-left block px-3 py-2.5 rounded text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#BF360C] text-white hc:bg-amber-400 hc:text-black'
                        : 'text-amber-50 hover:bg-[#BF360C]/70 hover:text-white hc:text-amber-100 hc:hover:bg-zinc-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <div className="pt-2 mt-2 border-t border-white/20">
                <PWAInstallButton compact tone="dark" />
              </div>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}

const ROUTE_LABELS: Record<AppRoute, string> = {
  home: 'Home',
  'sports-2026': '42nd Annual Sports 2026',
  counseling: 'Live Appointment Counseling 2026',
  'counseling-tv': 'Live Counseling Big TV Display',
  register: 'Sub-Division Sports Entry',
  track: 'Track Status',
  schedule: 'Results & Schedule — Annual Sports 2026',
  guide: 'Rules & Guide',
  staff: 'Staff & Certificate Desk',
  judges: 'Judges Result Entry',
  reporting: '23/12/2026 Reporting & Verification Desk',
  'verify-coupon': 'Food Coupon QR Verification',
  'verify-certificate': 'Digital Certificate Verification & Download',
  'coupon-sheet-12x18': '12×18" Food Coupon Sheet (25/Sheet)',
  'authorized-login': 'Official Department Login',
  admin: 'Admin Console',
  transfer: 'Willing Surplus Teacher Transfer',
  'verify-transfer': 'Transfer Application Verification',
  'admin-transfer': 'Surplus Transfer Admin Panel',
};

export function PageBackBar({
  activeRoute,
  previousRoute,
  onBack,
  onGoHome,
}: {
  activeRoute: AppRoute;
  previousRoute: AppRoute | null;
  onBack: () => void;
  onGoHome: () => void;
}) {
  const prevLabel = previousRoute ? ROUTE_LABELS[previousRoute] : 'Home';
  const currentLabel = ROUTE_LABELS[activeRoute];

  return (
    <div className="sticky top-[48px] z-30 bg-[#FFFBF5]/95 backdrop-blur-sm border-b border-amber-200/80 hc:bg-zinc-950 hc:border-amber-400 no-print">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-amber-200 text-[#1E293B] hover:border-[#E65100] hover:text-[#E65100] hc:bg-black hc:border-amber-400 hc:text-amber-300 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="size-4 shrink-0" />
            <span>Back</span>
            <span className="hidden sm:inline text-slate-500 font-normal">to {prevLabel}</span>
          </button>

          {previousRoute && previousRoute !== 'home' && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs sm:text-sm font-medium text-slate-600 hover:text-[#E65100] hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Go to Home page"
            >
              <Home className="size-3.5 shrink-0" />
              <span className="hidden sm:inline">Home</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
          <button
            type="button"
            onClick={onGoHome}
            className="hover:text-[#E65100] transition-colors cursor-pointer hidden sm:inline"
          >
            Home
          </button>
          <span className="hidden sm:inline text-slate-300">/</span>
          <span className="font-semibold text-[#1E293B] hc:text-white truncate">{currentLabel}</span>
        </div>
      </div>
    </div>
  );
}

export function Footer({
  onNavigate,
}: {
  activeRoute?: AppRoute;
  onNavigate: NavHandler;
}) {
  const { portalConfig, portalDetails } = useFirebase();
  const { lang, visitorCount, openServiceModal } = usePortalUi();
  const t = PORTAL_TEXT[lang];

  const go = (route: AppRoute) => {
    onNavigate(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      id="contact"
      className="mt-14 bg-[#1E293B] text-slate-200 border-t-2 border-[#E65100] hc:bg-black hc:border-t-2 hc:border-amber-400 scroll-mt-16 no-print"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Column 1: Address */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <CircleCrest className="size-12" />
              <div className="min-w-0">
                <h2 className="font-serif text-lg font-bold text-white leading-snug">
                  {t.councilTitle}
                </h2>
                <p className="text-xs text-amber-200 hc:text-amber-300 mt-0.5">
                  {t.councilSubtitle}
                </p>
              </div>
            </div>

            <div className="pt-2 space-y-2.5 text-sm text-slate-300 hc:text-zinc-200">
              <p className="text-xs font-semibold tracking-wide text-[#FFA000] hc:text-amber-300">
                {t.footerAddressTitle}
              </p>
              <p className="flex items-start gap-2.5 leading-relaxed">
                <MapPin className="size-4 text-[#FFA000] shrink-0 mt-1" aria-hidden="true" />
                <span>{portalDetails.officeAddress}</span>
              </p>
              <p className="flex items-start gap-2.5 text-xs text-slate-300">
                <Clock className="size-4 text-[#FFA000] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{portalDetails.officeHours}</span>
              </p>
            </div>
          </div>

          {/* Column 2: WB Govt Links */}
          <div className="lg:col-span-4 space-y-3.5">
            <h3 className="text-xs font-semibold tracking-wide text-[#FFA000] hc:text-amber-300">
              {t.footerLinksTitle}
            </h3>
            <ul className="space-y-2.5 text-sm">
              {WB_GOVT_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-slate-200 hover:text-amber-300 transition-colors"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="size-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-slate-700/80 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => openServiceModal('circles')}
                className="hover:text-amber-300 underline-offset-4 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'CLRC Directory' : 'চক্র ডিরেক্টরি'}
              </button>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => openServiceModal('rti')}
                className="hover:text-amber-300 underline-offset-4 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'RTI Section 4(1)(b)' : 'আরটিআই প্রকাশনা'}
              </button>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => openServiceModal('gallery')}
                className="hover:text-amber-300 underline-offset-4 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'Photo Gallery' : 'ফটো গ্যালারি'}
              </button>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => go('sports-2026')}
                className="text-amber-200 hover:text-amber-300 font-semibold underline-offset-4 hover:underline cursor-pointer"
              >
                {lang === 'en' ? '42nd Sports 2026' : '৪২তম ক্রীড়া ২০২৬'}
              </button>
            </div>
          </div>

          {/* Column 3: Helpline & Grievance */}
          <div className="lg:col-span-3 space-y-3.5">
            <h3 className="text-xs font-semibold tracking-wide text-[#FFA000] hc:text-amber-300">
              {t.footerHelplineTitle}
            </h3>
            <div className="space-y-2.5 text-sm text-slate-200">
              <p className="flex items-center gap-2.5 font-mono text-xs sm:text-sm tabular-nums">
                <Phone className="size-4 text-[#FFA000] shrink-0" aria-hidden="true" />
                <span>{portalDetails.helplinePhone}</span>
              </p>
              <p className="flex items-center gap-2.5 text-xs sm:text-sm">
                <Mail className="size-4 text-[#FFA000] shrink-0" aria-hidden="true" />
                <a
                  href={`mailto:${portalDetails.officialEmail}`}
                  className="hover:text-amber-300 transition-colors break-all"
                >
                  {portalDetails.officialEmail}
                </a>
              </p>
              <p className="text-xs text-slate-300 leading-relaxed pt-1">
                {portalDetails.helpdeskNote}
              </p>
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                onClick={() => openServiceModal('grievance')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#E65100] hover:bg-[#FF6F00] text-white hc:bg-amber-400 hc:text-black text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <MessageSquareWarning className="size-4 shrink-0" aria-hidden="true" />
                <span>{lang === 'en' ? 'Lodge Online Grievance' : 'অনলাইন অভিযোগ নথিভুক্ত করুন'}</span>
              </button>

              <div className="pt-0.5 flex flex-wrap items-center gap-2">
                <a
                  href={OFFICIAL_FACEBOOK_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-3.5 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M13.5 21v-8.1h2.72l.41-3.16H13.5V7.72c0-.91.25-1.54 1.56-1.54h1.67V3.35A22.3 22.3 0 0 0 14.3 3.2c-2.4 0-4.05 1.47-4.05 4.16v2.38H7.53v3.16h2.72V21h3.25Z" />
                  </svg>
                  <span>{lang === 'en' ? 'Official Facebook Page' : 'ফেসবুক পেজ'}</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href={OFFICIAL_FACEBOOK_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Like North 24 Parganas DPSC on Facebook"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-blue-400/70 bg-blue-500/15 hover:bg-[#1877F2] text-blue-200 hover:text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ThumbsUp className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Like' : 'লাইক'}</span>
                </a>
              </div>

              {portalConfig.appDownloadEnabled !== false &&
                (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL) && (
                  <div>
                    <a
                      href={(portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200 transition-colors"
                    >
                      <Smartphone className="size-3.5 shrink-0" />
                      <span>
                        DPSC Android App
                        {portalConfig.appDownloadVersion ? ` (${portalConfig.appDownloadVersion})` : ''}
                      </span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  </div>
                )}
            </div>
          </div>
        </div>

        {/* Bottom Copyright & Visitor Counter */}
        <div className="mt-10 pt-6 border-t border-slate-700/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-300">
          <div className="space-y-1">
            <p>{t.copyright}</p>
            <p className="text-slate-400">
              GIGW Compliant Public Information Portal
              {portalConfig.websiteDesigner ? ` · Designed by ${portalConfig.websiteDesigner}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">{t.visitorCounter}:</span>
              <span className="font-mono font-semibold text-amber-200 tabular-nums">
                {visitorCount.toLocaleString('en-IN')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Scroll back to top"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-600 hover:border-amber-400 text-slate-200 hover:text-amber-300 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowUp className="size-3.5" aria-hidden="true" />
              <span>{lang === 'en' ? 'Top' : 'উপরে'}</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
