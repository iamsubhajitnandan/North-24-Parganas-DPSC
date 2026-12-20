import { useState } from 'react';
import { ArrowLeft, ClipboardCheck, Download, ExternalLink, Gavel, Home, Menu, ShieldCheck, Smartphone, X } from 'lucide-react';
import { ASSET_IMAGES, OFFICIAL_ANDROID_APP_URL } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppRoute, PanchayatId } from '../types/sports';

const PRIMARY_NAV: Array<{ id: AppRoute; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'register', label: 'Participant Entry' },
  { id: 'track', label: 'Track Status' },
  { id: 'schedule', label: 'Results & Schedule' },
  { id: 'guide', label: 'Rules & Guide' },
];

export function CircleCrest({ className = 'size-9' }: { className?: string }) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill="#EA580C" />
        <circle cx="20" cy="20" r="15.5" fill="#261207" />
        <path d="M9 26c5.5-8 16.5-8 22 0" stroke="#F97316" strokeWidth="2.8" fill="none" strokeLinecap="round" />
        <circle cx="20" cy="14" r="4" fill="#FBBF24" />
      </svg>
    );
  }

  return (
    <img
      src={ASSET_IMAGES.crest}
      alt="North 24 Parganas District Primary School Council (DPSC) official logo"
      loading="eager"
      decoding="async"
      onError={() => setImgError(true)}
      className={`${className} rounded-full object-contain p-[1px] ring-2 ring-saffron/45 bg-white shadow-xs shrink-0`}
    />
  );
}

export function Header({
  activeRoute,
  onNavigate,
}: {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute, refCode?: string, panchayatId?: PanchayatId, loginMode?: 'admin' | 'si') => void;
}) {
  const { isAdmin, isSiOfficial, isActiveStaff, isActiveJudge, isActiveReportingOfficer, portalConfig } = useFirebase();
  const [mobileOpen, setMobileOpen] = useState(false);
  const appDownloadEnabled = portalConfig.appDownloadEnabled !== false;
  const appDownloadUrl = (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim();
  const appDownloadVersion = (portalConfig.appDownloadVersion || '').trim();

  const go = (route: AppRoute, loginMode?: 'admin' | 'si') => {
    onNavigate(route, undefined, undefined, loginMode);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Single smart primary portal CTA adhering strictly to the 3-Zone Top Bar Contract (no visible Admin button for public visitors)
  const primaryPortalAction = (() => {
    if (isAdmin) {
      return {
        label: activeRoute === 'admin' ? '23 Dec Reporting' : 'Admin Console',
        onClick: () => go(activeRoute === 'admin' ? 'reporting' : 'admin', activeRoute === 'admin' ? undefined : 'admin'),
        showShield: true,
      };
    }
    if (isSiOfficial) {
      return {
        label: activeRoute === 'admin' ? '23 Dec Reporting' : 'DPSC Console',
        onClick: () => go(activeRoute === 'admin' ? 'reporting' : 'admin', activeRoute === 'admin' ? undefined : 'si'),
        showShield: true,
      };
    }
    if (isActiveReportingOfficer) {
      return {
        label: '23 Dec Reporting Desk',
        onClick: () => go('reporting'),
        showShield: true,
      };
    }
    if (isActiveJudge) {
      return {
        label: 'Judges Desk',
        onClick: () => go('judges'),
        showShield: true,
      };
    }
    if (isActiveStaff) {
      return {
        label: 'Field Staff Desk',
        onClick: () => go('staff'),
        showShield: true,
      };
    }
    return {
      label: 'Participant Entry',
      onClick: () => go('register'),
      showShield: false,
    };
  })();

  return (
    <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-line shadow-[0_1px_12px_rgba(38,18,7,0.05)] no-print">
      {/* Radiant Saffron Signature Ribbon */}
      <div className="h-[3px] w-full bg-gradient-to-r from-[#C2410C] via-[#EA580C] via-50% to-[#F59E0B]" />

      <div className="mx-auto max-w-6xl w-full px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
        {/* Zone 1: Responsive Brand Wordmark (never overflows on 320px+ phones) */}
        <button
          type="button"
          onClick={() => go('home')}
          className="flex items-center gap-2 sm:gap-2.5 text-left min-w-0 shrink cursor-pointer group"
        >
          <CircleCrest className="size-9 sm:size-10 lg:size-11 transition-transform duration-200 group-hover:scale-105" />
          <span className="font-display text-sm sm:text-base lg:text-[17px] font-extrabold tracking-tight text-ochre-deep truncate">
            North 24 Parganas <span className="text-saffron">Sports</span>
          </span>
        </button>

        {/* Zone 2: 5 Clean Single-line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium shrink-0" aria-label="Main navigation">
          {PRIMARY_NAV.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`relative py-5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-ochre-deep font-bold' : 'text-ink-muted hover:text-saffron'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-saffron" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Saffron Action + Mobile Menu Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <a
            href="#register"
            onClick={(e) => {
              e.preventDefault();
              go('register');
            }}
            className={`lg:hidden inline-flex items-center justify-center px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeRoute === 'register'
                ? 'bg-ochre-deep text-white'
                : 'bg-saffron text-white hover:bg-saffron-hover'
            }`}
          >
            Entry
          </a>

          <button
            type="button"
            onClick={primaryPortalAction.onClick}
            className={`hidden sm:inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeRoute === 'admin' || activeRoute === 'staff' || activeRoute === 'judges' || activeRoute === 'reporting' || activeRoute === 'register'
                ? 'bg-ochre-deep text-white hover:bg-ochre-dark'
                : 'bg-saffron text-white hover:bg-saffron-hover shadow-[0_4px_14px_rgba(234,88,12,0.26)]'
            }`}
          >
            {primaryPortalAction.showShield && <ShieldCheck className="size-3.5 shrink-0" />}
            {primaryPortalAction.label}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="lg:hidden inline-flex items-center justify-center size-10 rounded-xl text-ochre-deep hover:bg-saffron-soft transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Clean Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-line px-4 py-4 space-y-1 shadow-xl">
          {PRIMARY_NAV.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-saffron text-white font-bold shadow-[0_2px_10px_rgba(234,88,12,0.22)]'
                    : 'text-ink hover:bg-saffron-soft hover:text-saffron'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-line space-y-2">
            <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              Field &amp; Desk Portals
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => go('authorized-login')}
                className={`col-span-2 px-3 py-2.5 rounded-xl text-xs font-bold text-center transition-colors cursor-pointer border inline-flex items-center justify-center gap-1.5 ${
                  activeRoute === 'authorized-login'
                    ? 'bg-ochre-deep text-white border-ochre-deep'
                    : 'bg-ochre-deep/95 text-gold border-ochre-deep hover:bg-ochre-deep'
                }`}
              >
                <ShieldCheck className="size-3.5 shrink-0" />
                Authorised Person Only Login
              </button>
              {isSiOfficial && (
                <button
                  type="button"
                  onClick={() => go('admin', 'si')}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold text-center transition-colors cursor-pointer bg-ochre-deep text-white"
                >
                  DPSC Console
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => go('admin', 'admin')}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold text-center transition-colors cursor-pointer bg-saffron text-white hover:bg-saffron-hover"
                >
                  Admin Console
                </button>
              )}
              <button
                type="button"
                onClick={() => go('reporting')}
                className={`col-span-2 px-3 py-2.5 rounded-xl text-xs font-bold text-center transition-colors cursor-pointer border inline-flex items-center justify-center gap-1.5 ${
                  activeRoute === 'reporting'
                    ? 'bg-ochre-deep text-white border-ochre-deep'
                    : 'bg-saffron-soft/70 text-ochre-deep border-saffron/30 hover:border-saffron hover:text-saffron'
                }`}
              >
                <ClipboardCheck className="size-3.5 shrink-0" />
                23/12/2026 Reporting &amp; Verification Desk
              </button>
              <button
                type="button"
                onClick={() => go('judges')}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold text-center transition-colors cursor-pointer border inline-flex items-center justify-center gap-1.5 ${
                  activeRoute === 'judges'
                    ? 'bg-ochre-deep text-white border-ochre-deep'
                    : 'bg-surface text-ochre-deep border-line hover:border-saffron hover:text-saffron'
                }`}
              >
                <Gavel className="size-3.5 shrink-0" />
                Judges Result Entry
              </button>
              <button
                type="button"
                onClick={() => go('staff')}
                className={`px-3 py-2.5 rounded-xl text-xs font-semibold text-center transition-colors cursor-pointer border ${
                  activeRoute === 'staff'
                    ? 'bg-ochre-deep text-white border-ochre-deep'
                    : 'bg-surface text-ochre-deep border-line hover:border-saffron hover:text-saffron'
                }`}
              >
                {isActiveStaff ? 'Field Staff Desk' : 'Staff & Cert Desk'}
              </button>
            </div>
            {appDownloadEnabled && appDownloadUrl && (
              <a
                href={appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold text-center transition-colors bg-emerald-700 hover:bg-emerald-800 text-white inline-flex items-center justify-center gap-2 shadow-xs"
              >
                <Smartphone className="size-4 shrink-0" />
                <span>
                  Download Official DPSC Android App{appDownloadVersion ? ` (${appDownloadVersion})` : ''}
                </span>
                <Download className="size-3.5 shrink-0" />
              </a>
            )}
            <PWAInstallButton compact tone="light" />
          </div>
        </div>
      )}
    </header>
  );
}

const ROUTE_LABELS: Record<AppRoute, string> = {
  home: 'Home',
  register: 'Sub-Division Participant Entry',
  track: 'Track Status',
  schedule: 'Results & Schedule',
  guide: 'Rules & Guide',
  staff: 'Staff & Certificate Desk',
  judges: 'Judges Result Entry (Restricted)',
  reporting: '23/12/2026 Reporting & Verification Desk',
  'verify-coupon': 'Food Coupon QR Verification',
  'coupon-sheet-12x18': '12×18" Food Coupon Sheet (25/Sheet)',
  'authorized-login': 'Authorised Person Only Login',
  admin: 'District Admin Console',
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
    <div className="sticky top-[67px] z-30 bg-canvas/95 backdrop-blur-sm border-b border-line no-print">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="size-4 shrink-0" />
            <span>Back</span>
            <span className="hidden sm:inline text-ink-muted font-normal">to {prevLabel}</span>
          </button>

          {previousRoute && previousRoute !== 'home' && (
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-ink-muted hover:text-saffron hover:bg-white border border-transparent hover:border-line transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Go to Home page"
            >
              <Home className="size-3.5 shrink-0" />
              <span className="hidden sm:inline">Home</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-ink-muted truncate">
          <button
            type="button"
            onClick={onGoHome}
            className="hover:text-saffron transition-colors cursor-pointer hidden sm:inline"
          >
            Home
          </button>
          <span className="hidden sm:inline text-line">/</span>
          <span className="font-semibold text-ochre-deep truncate">{currentLabel}</span>
        </div>
      </div>
    </div>
  );
}

export function Footer({
  onNavigate,
}: {
  onNavigate: (route: AppRoute, refCode?: string, panchayatId?: PanchayatId, loginMode?: 'admin' | 'si') => void;
}) {
  const { portalConfig } = useFirebase();
  const go = (route: AppRoute, loginMode?: 'admin' | 'si') => {
    onNavigate(route, undefined, undefined, loginMode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-ochre-deep text-white/80 border-t-[3px] border-saffron no-print">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <CircleCrest className="size-12 sm:size-14 ring-gold/70" />
            <div>
              <p className="font-display text-lg font-extrabold text-white leading-tight">{portalConfig.circleName}</p>
              <p className="text-xs font-semibold text-gold mt-0.5">{portalConfig.seasonLabel}</p>
            </div>
          </div>
          <p className="text-sm text-white/75 leading-relaxed max-w-sm">
            {portalConfig.districtLabel}. Official District Sports Management &amp; Participant Data Entry portal for all 4 Sub-Divisions (57 official Circles) of North 24 Parganas.
          </p>
          <p className="text-xs text-white/60">
            Venue: {portalConfig.venue} · Dates: {portalConfig.eventDates}
          </p>
        </div>

        <div className="md:col-span-4 space-y-3.5">
          <h3 className="font-display text-xs font-bold uppercase tracking-widest text-gold">Portal Modules</h3>
          <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
            <button type="button" onClick={() => go('home')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Overview &amp; Events
            </button>
            <button type="button" onClick={() => go('register')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Sub-Division Entry
            </button>
            <button type="button" onClick={() => go('track')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Track Admit Slip
            </button>
            <button type="button" onClick={() => go('schedule')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Results &amp; Tally
            </button>
            <button type="button" onClick={() => go('guide')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Rules &amp; Eligibility
            </button>
            <button type="button" onClick={() => go('staff')} className="text-left hover:text-gold transition-colors cursor-pointer">
              Staff &amp; Cert Desk
            </button>
            <button type="button" onClick={() => go('judges')} className="text-left text-gold hover:text-amber-200 font-semibold transition-colors cursor-pointer">
              Judges Result Entry
            </button>
            <button type="button" onClick={() => go('reporting')} className="text-left text-gold hover:text-amber-200 font-semibold transition-colors cursor-pointer">
              23 Dec Reporting &amp; Verifier
            </button>
            <button type="button" onClick={() => go('authorized-login')} className="col-span-2 text-left text-gold hover:text-amber-200 font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 pt-1 border-t border-white/10">
              <ShieldCheck className="size-3.5 shrink-0" />
              Authorised Person Only Login
            </button>
          </div>
        </div>

        <div className="md:col-span-3 space-y-3.5">
          <h3 className="font-display text-xs font-bold uppercase tracking-widest text-gold">
            4 Sub-Divisions
          </h3>
          <p className="text-sm text-white/80 leading-relaxed">
            Barasat · Barrackpore · Basirhat · Bongaon
          </p>
          <p className="text-xs text-white/60 leading-relaxed">
            Sub-Division wise student details are entered by the Host Circle of the concerned Sub-Division (max 2 qualifiers per Event: 1st &amp; 2nd Position).
          </p>
          {portalConfig.appDownloadEnabled !== false && (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL) && (
            <a
              href={(portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition-colors mt-1"
            >
              <Smartphone className="size-3.5 shrink-0" />
              <span>
                DPSC Android App{portalConfig.appDownloadVersion ? ` (${portalConfig.appDownloadVersion})` : ''}
              </span>
              <ExternalLink className="size-3 shrink-0 opacity-85" />
            </a>
          )}
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
          <span>© 2026 {portalConfig.circleName} Sports Committee · 42nd Annual District Primary School Sports</span>
          {portalConfig.websiteDesigner && (
            <span>Website Designed by {portalConfig.websiteDesigner}</span>
          )}
        </div>
      </div>
    </footer>
  );
}
