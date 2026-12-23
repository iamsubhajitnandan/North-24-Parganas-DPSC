import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  Camera,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Info,
  MapPin,
  Medal,
  Pin,
  Search,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { OFFICIAL_ANDROID_APP_URL } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import type { ScheduleTabMode } from './ScheduleResultsPage';
import type { AppRoute, OfficialNoticeCategory, PanchayatId } from '../types/sports';

const NOTICE_FILTERS: Array<'ALL' | OfficialNoticeCategory> = ['ALL', 'Notice', 'Circular', 'Sports', 'General'];

function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx) || !Number.isFinite(day)) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${String(day).padStart(2, '0')} ${months[monthIdx]} ${year}`;
}

export function HomePage({
  onNavigate,
}: {
  onNavigate: (
    route: AppRoute,
    refCode?: string,
    panchayatId?: PanchayatId,
    loginMode?: 'admin' | 'si',
    scheduleTab?: ScheduleTabMode
  ) => void;
}) {
  const {
    portalConfig,
    publishedResults,
    dpscNotices,
    homeDignitaries,
    isAdmin,
    isSiOfficial,
  } = useFirebase();

  const [noticeCategory, setNoticeCategory] = useState<'ALL' | OfficialNoticeCategory>('ALL');
  const [noticeSearch, setNoticeSearch] = useState('');

  const filteredNotices = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    return dpscNotices.filter((n) => {
      if (noticeCategory !== 'ALL' && n.category !== noticeCategory) return false;
      if (q) {
        const hay = [n.title, n.referenceNo || '', n.description || '', n.category, n.date]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dpscNotices, noticeCategory, noticeSearch]);

  const downloadableDocs = useMemo(
    () => dpscNotices.filter((n) => Boolean(n.pdfUrl && n.pdfUrl.trim())),
    [dpscNotices]
  );

  const pinnedNotice = useMemo(
    () => dpscNotices.find((n) => n.isPinned) || dpscNotices[0] || null,
    [dpscNotices]
  );

  const appDownloadEnabled = portalConfig.appDownloadEnabled !== false;
  const appDownloadUrl = (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim();
  const appDownloadTitle =
    (portalConfig.appDownloadTitle || '').trim() || 'Official DPSC Android App';
  const appDownloadVersion = (portalConfig.appDownloadVersion || 'v1.0').trim();
  const appDownloadNotes =
    (portalConfig.appDownloadNotes || '').trim() ||
    'Install the official Android app for quick access to DPSC notices, circulars, and Annual Sports 2026 live results.';

  const openManageNotices = () => {
    try {
      sessionStorage.setItem('n24p_admin_target_tab', 'dpsc_notices');
    } catch {
      // ignore storage errors
    }
    onNavigate('admin', undefined, undefined, isAdmin ? 'admin' : 'si');
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bg-canvas w-full min-w-0 overflow-x-clip">
      {/* Subtle Pinned Official Notice Bar */}
      {pinnedNotice && (
        <div className="bg-saffron-soft border-b border-line">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-ochre-deep">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <Pin className="size-3.5 text-saffron shrink-0 mt-0.5 sm:mt-0" />
              <p className="leading-snug truncate">
                <span className="font-bold text-saffron mr-1.5">
                  {pinnedNotice.category}:
                </span>
                <span className="font-semibold">{pinnedNotice.title}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection('notices-board')}
              className="text-xs font-bold text-saffron hover:text-saffron-hover whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              View Board →
            </button>
          </div>
        </div>
      )}

      {/* Official DPSC Institutional Hero + Dedicated Annual Sports 2026 Card */}
      <section className="relative bg-ochre-deep text-white overflow-hidden border-b border-white/10">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(234,88,12,0.28),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(245,158,11,0.14),transparent_55%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left: Official Council Identity */}
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-gold">
                Official Portal · n24pgsdpsc.in
              </p>

              <h1
                className="font-display text-3xl sm:text-4xl lg:text-[46px] font-extrabold leading-[1.12] tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                District Primary School Council,{' '}
                <span className="text-gold">North 24 Parganas</span>
              </h1>

              <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-2xl">
                Official information portal serving primary schools, teachers, and students across 4 Sub-Divisions and 57 Circles in North 24 Parganas, West Bengal. Access official notices, circulars, and downloadable PDF documents directly without signing in.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => scrollToSection('notices-board')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-sm font-bold shadow-[0_6px_18px_rgba(234,88,12,0.3)] transition-colors cursor-pointer"
                >
                  <FileText className="size-4 shrink-0" />
                  Notices &amp; Circulars
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('downloads-section')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Download className="size-4 shrink-0" />
                  Info &amp; Downloads
                </button>
              </div>
            </div>

            {/* Right: Dedicated Annual Sports 2026 Card (Restricted to 2 Public Options Only) */}
            <div className="lg:col-span-5">
              <div className="bg-white text-ink rounded-2xl border border-line shadow-xl p-6 sm:p-7 space-y-5">
                <div className="space-y-1.5 pb-4 border-b border-line">
                  <div className="flex items-center gap-2 text-saffron text-xs font-bold uppercase tracking-[0.12em]">
                    <Trophy className="size-4 shrink-0" />
                    <span>42nd Annual District Sports</span>
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-ochre-deep tracking-tight">
                    Annual Sports 2026
                  </h2>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {portalConfig.eventDates} · {portalConfig.venue}
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('authorized-login')}
                    className="w-full inline-flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-sm font-bold shadow-[0_4px_14px_rgba(234,88,12,0.22)] transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ShieldCheck className="size-4 shrink-0" />
                      <span>Sports Department Login</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('schedule', undefined, undefined, undefined, 'results')}
                    className="w-full inline-flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-surface hover:bg-saffron-soft border border-line hover:border-saffron/50 text-ochre-deep text-sm font-bold transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Medal className="size-4 text-saffron shrink-0" />
                      <span>Live Results</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-saffron" />
                  </button>
                </div>

                <div className="pt-3 border-t border-line space-y-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('verify-certificate')}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-ochre-deep hover:text-saffron transition-colors cursor-pointer"
                  >
                    <Award className="size-3.5 text-saffron shrink-0" />
                    <span>Verify / Download Digital Certificate</span>
                  </button>
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>Authorised officials &amp; sub-divisions</span>
                    <span className="font-mono font-semibold text-ochre-deep tabular-nums">
                      {publishedResults.length} Results Live
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Public Notices & Circulars Board */}
      <section id="notices-board" className="bg-canvas py-14 sm:py-20 border-b border-line scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-line">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
                Official Announcements · বিজ্ঞপ্তি ও সার্কুলার
              </p>
              <h2
                className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Notices &amp; Circulars Board
              </h2>
              <p className="text-sm text-ink-muted max-w-2xl">
                View and download official notices, circulars, sports notifications, and general communications published by North 24 Parganas DPSC. No login required.
              </p>
            </div>

            {(isAdmin || isSiOfficial) && (
              <button
                type="button"
                onClick={openManageNotices}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-saffron-soft border border-saffron/30 text-ochre-deep hover:bg-saffron hover:text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
              >
                <FileText className="size-3.5 shrink-0" />
                Manage Notices &amp; Info
              </button>
            )}
          </div>

          {/* Filter Tabs & Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center p-1 bg-white border border-line rounded-xl gap-1">
              {NOTICE_FILTERS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setNoticeCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    noticeCategory === cat
                      ? 'bg-ochre-deep text-white'
                      : 'text-ink-muted hover:text-ochre-deep hover:bg-surface'
                  }`}
                >
                  {cat === 'ALL' ? `All (${dpscNotices.length})` : cat}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={noticeSearch}
                onChange={(e) => setNoticeSearch(e.target.value)}
                placeholder="Search title, memo no., or keyword..."
                className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-line bg-white text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-saffron"
              />
            </div>
          </div>

          {/* Notices List */}
          {filteredNotices.length === 0 ? (
            <div className="bg-white border border-line rounded-2xl p-10 sm:p-12 text-center space-y-3">
              <FileText className="size-9 text-saffron/60 mx-auto" />
              <h3 className="font-display text-lg font-bold text-ochre-deep">
                {dpscNotices.length === 0
                  ? 'No official notices published yet'
                  : 'No notices match your current filter'}
              </h3>
              <p className="text-sm text-ink-muted max-w-md mx-auto">
                {dpscNotices.length === 0
                  ? 'Official notices, circulars, and PDF documents published from the Admin Console will appear here immediately for public viewing.'
                  : 'Try switching to All categories or clearing the search field.'}
              </p>
              {dpscNotices.length === 0 && (isAdmin || isSiOfficial) && (
                <button
                  type="button"
                  onClick={openManageNotices}
                  className="inline-flex items-center gap-2 mt-2 px-5 py-2.5 rounded-xl bg-saffron text-white hover:bg-saffron-hover text-xs font-bold transition-colors cursor-pointer"
                >
                  Publish First Notice
                </button>
              )}
              {dpscNotices.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNoticeCategory('ALL');
                    setNoticeSearch('');
                  }}
                  className="text-xs font-bold text-saffron hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-line rounded-2xl overflow-hidden divide-y divide-line">
              {filteredNotices.map((notice) => {
                const hasPdf = Boolean(notice.pdfUrl && notice.pdfUrl.trim());
                return (
                  <article
                    key={notice.id}
                    className={`p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors hover:bg-surface/60 ${
                      notice.isPinned ? 'bg-saffron-soft/35' : ''
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
                        {notice.isPinned && (
                          <span className="inline-flex items-center gap-1 font-bold text-saffron uppercase tracking-wider text-[11px]">
                            <Pin className="size-3 shrink-0" />
                            Pinned
                          </span>
                        )}
                        <span className="font-mono font-semibold text-ochre-deep tabular-nums">
                          {formatDisplayDate(notice.date)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-saffron">{notice.category}</span>
                        {notice.referenceNo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px]">{notice.referenceNo}</span>
                          </>
                        )}
                      </div>

                      <h3 className="font-display text-base sm:text-lg font-bold text-ochre-deep leading-snug">
                        {notice.title}
                      </h3>

                      {notice.description && (
                        <p className="text-sm text-ink-muted leading-relaxed max-w-3xl">
                          {notice.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                      {hasPdf ? (
                        <>
                          <a
                            href={notice.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface hover:bg-saffron-soft border border-line hover:border-saffron/40 text-ochre-deep text-xs font-bold transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="size-3.5 shrink-0" />
                            View PDF
                          </a>
                          <a
                            href={notice.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre-deep hover:bg-ochre-dark text-white text-xs font-bold transition-colors whitespace-nowrap"
                          >
                            <Download className="size-3.5 shrink-0" />
                            Download
                          </a>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-ink-muted whitespace-nowrap px-2">
                          General Notice
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* General Information & Downloads Section */}
      <section id="downloads-section" className="bg-surface py-14 sm:py-20 border-b border-line scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
          <div className="space-y-1.5 pb-5 border-b border-line">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
              Public Resources · সাধারণ তথ্য ও ডাউনলোড
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              General Information &amp; Downloads
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Downloadable PDF Documents Ledger */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-extrabold text-ochre-deep">
                  Downloadable PDF Notices &amp; Circulars
                </h3>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {downloadableDocs.length} file{downloadableDocs.length === 1 ? '' : 's'}
                </span>
              </div>

              {downloadableDocs.length === 0 ? (
                <div className="bg-white border border-line rounded-2xl p-8 text-center space-y-2">
                  <Download className="size-7 text-saffron/60 mx-auto" />
                  <p className="text-sm font-semibold text-ochre-deep">
                    No downloadable PDF files attached yet.
                  </p>
                  <p className="text-xs text-ink-muted">
                    Whenever an official notice includes a PDF/document link, it appears here automatically for one-click download.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-line rounded-2xl overflow-hidden divide-y divide-line">
                  {downloadableDocs.slice(0, 10).map((docItem) => (
                    <div
                      key={docItem.id}
                      className="p-4 sm:px-5 flex items-center justify-between gap-4 hover:bg-surface/60 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <FileText className="size-5 text-saffron shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ochre-deep leading-snug">
                            {docItem.title}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                            {formatDisplayDate(docItem.date)} · {docItem.category}
                            {docItem.referenceNo ? ` · ${docItem.referenceNo}` : ''}
                          </p>
                        </div>
                      </div>
                      <a
                        href={docItem.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-saffron-soft hover:bg-saffron text-ochre-deep hover:text-white border border-saffron/30 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="size-3.5 shrink-0" />
                        PDF
                      </a>
                    </div>
                  ))}
                  {downloadableDocs.length > 10 && (
                    <div className="px-5 py-3 bg-surface/60 text-center">
                      <button
                        type="button"
                        onClick={() => scrollToSection('notices-board')}
                        className="text-xs font-bold text-saffron hover:underline cursor-pointer"
                      >
                        Browse all {downloadableDocs.length} documents in the Notices Board ↑
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Council General Information & Official Android App */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white border border-line rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-ochre-deep">
                  <Info className="size-4 text-saffron shrink-0" />
                  <h3 className="font-display text-lg font-extrabold">About the Council</h3>
                </div>

                <dl className="divide-y divide-line text-sm">
                  <div className="py-3 flex items-start gap-3">
                    <Building2 className="size-4 text-saffron shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Organization</dt>
                      <dd className="font-semibold text-ochre-deep mt-0.5">
                        District Primary School Council (DPSC), North 24 Parganas
                      </dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <MapPin className="size-4 text-saffron shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Jurisdiction</dt>
                      <dd className="text-ink mt-0.5 leading-snug">
                        4 Sub-Divisions (Barasat, Barrackpore, Basirhat, Bongaon) · 57 Official Circles
                      </dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <Globe className="size-4 text-saffron shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Official Website</dt>
                      <dd className="font-mono font-semibold text-ochre-deep mt-0.5">n24pgsdpsc.in</dd>
                    </div>
                  </div>
                </dl>
              </div>

              {appDownloadEnabled && appDownloadUrl && (
                <div className="bg-white border border-line rounded-2xl p-6 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="size-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                      <Smartphone className="size-5 text-emerald-700" />
                    </div>
                    <div className="space-y-1">
                      <p className="font-display text-base font-extrabold text-ochre-deep">
                        {appDownloadTitle}
                      </p>
                      <p className="text-xs text-ink-muted leading-relaxed">{appDownloadNotes}</p>
                    </div>
                  </div>
                  <a
                    href={appDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
                  >
                    <Download className="size-3.5 shrink-0" />
                    <span>Download Android App{appDownloadVersion ? ` (${appDownloadVersion})` : ''}</span>
                    <ExternalLink className="size-3 shrink-0 opacity-85" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Hon'ble Dignitaries & Patrons Portrait Showcase (Admin-Uploaded) */}
      {(homeDignitaries.length > 0 || isAdmin || isSiOfficial) && (
        <section
          aria-label="Hon'ble Official Dignitaries"
          className="bg-canvas py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
            {homeDignitaries.length > 0 ? (
              <>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-line">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-saffron flex items-center gap-1.5">
                      <Award className="size-3.5 shrink-0" />
                      Official Patrons &amp; Dignitaries · বিশিষ্ট অতিথিবৃন্দ
                    </p>
                    <h2
                      className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      Hon&apos;ble Dignitaries
                    </h2>
                  </div>

                  {(isAdmin || isSiOfficial) && (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          sessionStorage.setItem('n24p_admin_target_tab', 'dignitaries');
                        } catch {
                          // ignore storage restrictions
                        }
                        onNavigate('admin', undefined, undefined, isAdmin ? 'admin' : 'si');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-saffron-soft border border-saffron/30 text-ochre-deep hover:bg-saffron hover:text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
                    >
                      <Camera className="size-3.5 shrink-0" />
                      Upload / Manage Dignitaries
                    </button>
                  )}
                </div>

                <div
                  className={`grid gap-6 justify-items-center ${
                    homeDignitaries.length === 1
                      ? 'grid-cols-1 max-w-xs mx-auto'
                      : homeDignitaries.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto'
                        : homeDignitaries.length === 3
                          ? 'grid-cols-1 sm:grid-cols-3 max-w-4xl mx-auto'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  {homeDignitaries.map((dig) => (
                    <article
                      key={dig.id}
                      className="saffron-card w-full rounded-2xl p-5 flex flex-col items-center text-center gap-4"
                    >
                      <div className="w-36 sm:w-40 aspect-[4/5] rounded-2xl overflow-hidden bg-surface ring-2 ring-saffron/25 shadow-xs shrink-0 flex items-center justify-center">
                        {dig.photoDataUrl ? (
                          <img
                            src={dig.photoDataUrl}
                            alt={`${dig.fullName} — ${dig.designation}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1.5 text-saffron/55 p-4">
                            <UserCheck className="size-10" />
                            <span className="font-display text-lg font-extrabold text-ochre-deep/50">
                              {dig.fullName
                                .split(/\s+/)
                                .filter(Boolean)
                                .slice(0, 2)
                                .map((w) => w[0]?.toUpperCase() || '')
                                .join('')}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5 w-full">
                        <h3 className="font-display text-lg font-extrabold text-ochre-deep leading-snug tracking-tight">
                          {dig.fullName}
                        </h3>
                        <p className="text-xs font-bold text-saffron leading-snug">
                          {dig.designation}
                        </p>
                        {dig.departmentOrSubtitle && (
                          <p className="text-xs text-ink-muted leading-snug">
                            {dig.departmentOrSubtitle}
                          </p>
                        )}
                        {dig.message && (
                          <p className="text-xs italic text-ink-muted pt-2.5 mt-2 border-t border-line leading-relaxed">
                            “{dig.message}”
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="saffron-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-saffron-soft/45 border-saffron/30">
                <div className="flex items-start gap-3.5">
                  <div className="size-11 rounded-xl bg-saffron/15 border border-saffron/30 flex items-center justify-center shrink-0">
                    <Camera className="size-5 text-saffron" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-saffron">
                      Admin Quick Action · Home Page Dignitaries
                    </p>
                    <p className="font-display text-base font-extrabold text-ochre-deep">
                      Upload Official Dignitary Names &amp; Photos to Display Here
                    </p>
                    <p className="text-xs text-ink-muted">
                      Manage dignitaries displayed on the official DPSC portal homepage.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.setItem('n24p_admin_target_tab', 'dignitaries');
                    } catch {
                      // ignore storage restrictions
                    }
                    onNavigate('admin', undefined, undefined, isAdmin ? 'admin' : 'si');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white hover:bg-saffron-hover text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="size-4 shrink-0" />
                  Upload Dignitaries &amp; Photos
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
