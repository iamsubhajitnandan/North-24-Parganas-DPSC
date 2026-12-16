import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  Calendar,
  Camera,
  ClipboardCheck,
  Download,
  ExternalLink,
  Gavel,
  Lock,
  Mail,
  MapPin,
  Medal,
  Megaphone,
  Phone,
  Search,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { ASSET_IMAGES, formatDob, getCirclesForSubDivision, OFFICIAL_ANDROID_APP_URL } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { generateFinalResultsTallyPdf } from '../lib/pdfExport';
import type { ScheduleTabMode } from './ScheduleResultsPage';
import type { AppRoute, EventCategory, GroupCode, PanchayatId } from '../types/sports';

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
    liveNotices,
    homeDignitaries,
    panchayatLocks,
    isAdmin,
    isSiOfficial,
    isActiveJudge,
    isActiveStaff,
  } = useFirebase();
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
  const [quickRef, setQuickRef] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [trackImgFailed, setTrackImgFailed] = useState(false);
  const [fieldImgFailed, setFieldImgFailed] = useState(false);

  // Live Results section state directly on the Home Page
  const [liveResultView, setLiveResultView] = useState<'events' | 'tally'>('events');
  const [liveGroupFilter, setLiveGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [liveGenderFilter, setLiveGenderFilter] = useState<'ALL' | 'Boys' | 'Girls'>('ALL');
  const [liveSearch, setLiveSearch] = useState('');
  const [showAllLiveResults, setShowAllLiveResults] = useState(false);

  const filteredEvents = useMemo(() => {
    return portalConfig.events.filter((ev) => {
      if (!ev.active) return false;
      if (groupFilter !== 'ALL' && ev.groupCode !== groupFilter) return false;
      if (categoryFilter !== 'ALL' && ev.category !== categoryFilter) return false;
      return true;
    });
  }, [portalConfig.events, groupFilter, categoryFilter]);

  const filteredLiveResults = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    return publishedResults
      .filter((r) => {
        if (liveGroupFilter !== 'ALL' && r.groupCode !== liveGroupFilter) return false;
        if (liveGenderFilter !== 'ALL' && r.gender !== liveGenderFilter) return false;
        if (q) {
          const haystack = [
            r.eventName,
            `group ${r.groupCode}`,
            r.gender,
            r.firstPlace.studentName,
            r.firstPlace.schoolName,
            r.firstPlace.panchayatName || '',
            r.firstPlace.chestNumber || '',
            r.secondPlace.studentName,
            r.secondPlace.schoolName,
            r.secondPlace.panchayatName || '',
            r.secondPlace.chestNumber || '',
            r.thirdPlace.studentName,
            r.thirdPlace.schoolName,
            r.thirdPlace.panchayatName || '',
            r.thirdPlace.chestNumber || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.groupCode !== b.groupCode
          ? a.groupCode.localeCompare(b.groupCode)
          : a.gender !== b.gender
            ? a.gender.localeCompare(b.gender)
            : a.eventName.localeCompare(b.eventName)
      );
  }, [publishedResults, liveGroupFilter, liveGenderFilter, liveSearch]);

  const liveGpStandings = useMemo(() => {
    const gpMap = new Map<
      string,
      { name: string; nameBn: string; subDivision: string; gold: number; silver: number; bronze: number; points: number }
    >();
    portalConfig.panchayats.forEach((p) => {
      gpMap.set(p.name, {
        name: p.name,
        nameBn: p.nameBn,
        subDivision: p.subDivision || '',
        gold: 0,
        silver: 0,
        bronze: 0,
        points: 0,
      });
    });

    const record = (entry: { studentName: string; panchayatName?: string }, rank: 1 | 2 | 3) => {
      if (!entry.studentName.trim()) return;
      const gpKey = (entry.panchayatName || '').trim();
      if (!gpKey) return;
      const gp = gpMap.get(gpKey) ?? {
        name: gpKey,
        nameBn: '',
        subDivision: '',
        gold: 0,
        silver: 0,
        bronze: 0,
        points: 0,
      };
      if (rank === 1) {
        gp.gold += 1;
        gp.points += 5;
      } else if (rank === 2) {
        gp.silver += 1;
        gp.points += 3;
      } else {
        gp.bronze += 1;
        gp.points += 2;
      }
      gpMap.set(gpKey, gp);
    };

    publishedResults.forEach((r) => {
      record(r.firstPlace, 1);
      record(r.secondPlace, 2);
      record(r.thirdPlace, 3);
    });

    return [...gpMap.values()].sort(
      (a, b) => b.points - a.points || b.gold - a.gold || b.silver - a.silver || a.name.localeCompare(b.name)
    );
  }, [publishedResults, portalConfig.panchayats]);

  const scrollToLiveResults = () => {
    const el = document.getElementById('live-results');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onNavigate('schedule', undefined, undefined, undefined, 'results');
    }
  };

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('track', quickRef.trim().toUpperCase());
  };

  const displayedLiveResults = showAllLiveResults ? filteredLiveResults : filteredLiveResults.slice(0, 6);

  const appDownloadEnabled = portalConfig.appDownloadEnabled !== false;
  const appDownloadUrl = (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim();
  const appDownloadTitle =
    (portalConfig.appDownloadTitle || '').trim() || 'Download Official North 24 Parganas DPSC Android App';
  const appDownloadVersion = (portalConfig.appDownloadVersion || 'v1.0').trim();
  const appDownloadNotes =
    (portalConfig.appDownloadNotes || '').trim() ||
    'Install the official Android app on your mobile phone for quick access to 42nd Annual Sports 2026 notices, live results, Sub-Division participant tracking, and reporting updates.';
  const appDownloadUpdatedAt = (portalConfig.appDownloadUpdatedAt || '').trim();

  return (
    <div className="bg-canvas w-full min-w-0 overflow-x-clip">
      {/* Live Scrolling Notice Ticker (Admin-Managed) */}
      {liveNotices.length > 0 && (
        <div
          className="bg-ochre-dark text-white border-b border-white/10 overflow-hidden w-full"
          role="region"
          aria-label="Live Sports Meet Notices"
        >
          <div className="flex items-stretch min-w-0">
            <div className="bg-saffron px-3 sm:px-5 py-2.5 flex items-center gap-2 shrink-0 z-10">
              <Megaphone className="size-3.5 text-white shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider whitespace-nowrap text-white">
                Live Notice
              </span>
            </div>
            <div className="notice-marquee-container flex-1 min-w-0 overflow-hidden flex items-center py-2.5">
              <div className="notice-marquee-track items-center">
                {[0, 1].map((dupIndex) => (
                  <div key={dupIndex} className="inline-flex items-center shrink-0" aria-hidden={dupIndex === 1}>
                    {liveNotices.map((notice) => (
                      <span
                        key={`${dupIndex}-${notice.id}`}
                        className="inline-flex items-center gap-2.5 px-6 text-xs sm:text-sm whitespace-nowrap"
                      >
                        {notice.priority === 'urgent' ? (
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-gold">
                            Urgent ·
                          </span>
                        ) : null}
                        <span className={notice.priority === 'urgent' ? 'font-bold text-gold' : 'font-medium text-white/90'}>
                          {notice.text}
                        </span>
                        <span className="text-saffron/70 pl-4">◆</span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official Announcement Ribbon */}
      {portalConfig.announcement && (
        <div className="bg-saffron-soft border-b border-line">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-ochre-deep">
            <p className="leading-snug">
              <span className="font-bold text-saffron mr-2">Official Notice:</span>
              {portalConfig.announcement}
            </p>
            <span className="text-xs font-semibold text-saffron whitespace-nowrap shrink-0">
              {portalConfig.registrationOpen ? 'Sub-Division Entry Open' : 'Registration Closed'}
            </span>
          </div>
        </div>
      )}

      {/* Editorial Full-Bleed Saffron Sunrise Hero */}
      <section className="relative bg-ochre-deep text-white overflow-hidden">
        {!heroImgFailed ? (
          <img
            src={ASSET_IMAGES.heroGround}
            alt="North 24 Parganas District Primary School Sports Stadium bathed in golden saffron sunrise light"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
          />
        ) : null}
        {/* Calibrated Deep Saffron-Espresso Scrim for >12:1 text contrast while revealing golden stadium depth */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#180B04]/95 via-[#261207]/82 to-[#431407]/50" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#180B04]/90 via-transparent to-[#180B04]/30" />

        <div className="relative mx-auto max-w-6xl w-full px-4 sm:px-6 pt-10 pb-10 sm:pt-16 sm:pb-14 lg:pt-20 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Editorial Column */}
            <div className="lg:col-span-7 min-w-0 space-y-5 sm:space-y-6">
              <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                <img
                  src={ASSET_IMAGES.crest}
                  alt="North 24 Parganas District Primary School Council (DPSC) official logo"
                  loading="eager"
                  decoding="async"
                  className="size-14 sm:size-20 rounded-full object-contain p-0.5 bg-white ring-2 ring-gold/90 shadow-[0_8px_28px_rgba(0,0,0,0.45)] shrink-0"
                />
                <p className="text-[11px] sm:text-sm font-bold uppercase tracking-[0.1em] sm:tracking-[0.14em] text-gold leading-snug min-w-0">
                  {portalConfig.districtLabel} · 4 Sub-Divisions · 57 Official Circles
                </p>
              </div>

              <h1
                className="font-display font-extrabold tracking-tight leading-[1.1] text-white"
                style={{ fontSize: 'clamp(1.75rem, 5vw, 3.35rem)', textWrap: 'balance' }}
              >
                North 24 Parganas <span className="text-gold">42nd Annual Sports</span> 2026
              </h1>

              <p className="text-sm sm:text-[17px] text-white/85 max-w-xl leading-relaxed">
                উত্তর ২৪ পরগনা জেলা ৪২তম বার্ষিক প্রাথমিক বিদ্যালয় ক্রীড়া প্রতিযোগিতা ২০২৬ — Official District Sports participant entry across 4 Sub-Divisions (entered by the Host Circle of the concerned Sub-Division, 2 qualifiers — 1st &amp; 2nd Position per Event), allotted chest numbers, live tracking, and Sub-Division championship tally.
              </p>

              {/* Venue & Schedule Metadata Line */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-white/90 pt-1">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Calendar className="size-4 text-saffron-bright shrink-0" />
                  {portalConfig.eventDates}
                </span>
                <span className="inline-flex items-center gap-2 font-medium">
                  <MapPin className="size-4 text-saffron-bright shrink-0" />
                  {portalConfig.venue}
                </span>
              </div>

              {/* Clean CTA Hierarchy — stacks smoothly on mobile, wraps cleanly on desktop */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-2">
                <a
                  href="#register"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('register');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3.5 rounded-xl bg-saffron text-white font-bold text-sm hover:bg-saffron-hover transition-all shadow-[0_10px_28px_rgba(234,88,12,0.4)] text-center cursor-pointer"
                >
                  <ShieldCheck className="size-4 shrink-0" />
                  <span>Sub-Division Participant Entry</span>
                  <ArrowRight className="size-4 shrink-0" />
                </a>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={scrollToLiveResults}
                    className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3.5 rounded-xl bg-white text-ochre-deep font-bold text-xs sm:text-sm hover:bg-saffron-soft transition-colors cursor-pointer shadow-sm"
                  >
                    <Trophy className="size-4 text-saffron shrink-0" />
                    <span>Live Results</span>
                    {publishedResults.length > 0 && (
                      <span className="font-mono text-xs font-extrabold text-saffron tabular-nums">
                        ({publishedResults.length})
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('schedule', undefined, undefined, undefined, 'tally')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-3.5 rounded-xl bg-white/10 sm:bg-transparent border border-white/15 sm:border-transparent text-white/95 hover:text-gold font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    <Medal className="size-4 text-gold shrink-0" />
                    <span>Schedule &amp; Tally</span>
                  </button>
                </div>

                {appDownloadEnabled && appDownloadUrl && (
                  <a
                    href={appDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 text-white border border-emerald-400/40 font-bold text-xs sm:text-sm transition-colors text-center shadow-sm"
                  >
                    <Smartphone className="size-4 shrink-0" />
                    <span>
                      Download DPSC Android App{appDownloadVersion ? ` (${appDownloadVersion})` : ''}
                    </span>
                    <Download className="size-3.5 shrink-0" />
                  </a>
                )}
              </div>
            </div>

            {/* Right Column: Elevated Crisp White Command Card */}
            <div className="lg:col-span-5 min-w-0 bg-white text-ink rounded-2xl p-5 sm:p-7 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] border border-white/80 space-y-6">
              {/* Public Admit Slip & Chest Lookup */}
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                    Public Admit Slip &amp; Chest Lookup
                  </p>
                  <h2 className="font-display text-xl font-extrabold text-ochre-deep mt-1 tracking-tight">
                    Track Sub-Division Submission
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted mt-1 leading-relaxed">
                    Enter your Sub-Division reference code to view District verification status and allotted chest numbers.
                  </p>
                </div>

                <form onSubmit={handleQuickTrack} className="space-y-2.5">
                  <div className="relative">
                    <Search className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={quickRef}
                      onChange={(e) => setQuickRef(e.target.value)}
                      placeholder="e.g. N24P-BRST-2026-4821AB"
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-line bg-canvas text-sm font-mono uppercase placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-saffron focus:bg-white transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-3 px-4 rounded-xl bg-ochre-deep text-white text-sm font-bold hover:bg-ochre-dark transition-colors cursor-pointer"
                  >
                    Check Live Status &amp; Admit Slip
                  </button>
                </form>
              </div>

              {/* Field & Desk Quick Access Tiles (Admin buttons intentionally hidden on public homepage; access via #admin) */}
              <div className="pt-5 border-t border-line space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Field &amp; Ground Desks
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {isSiOfficial && (
                    <button
                      type="button"
                      onClick={() => onNavigate('admin', undefined, undefined, 'si')}
                      className="group flex items-center gap-2 px-3 py-2.5 rounded-xl bg-saffron-soft border border-saffron/25 text-ochre-deep hover:bg-saffron hover:text-white hover:border-saffron text-xs font-bold transition-colors cursor-pointer text-left"
                    >
                      <ShieldCheck className="size-4 text-saffron shrink-0 group-hover:text-white transition-colors" />
                      <span className="truncate">DPSC Console</span>
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onNavigate('admin', undefined, undefined, 'admin')}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-saffron-soft border border-saffron/25 text-ochre-deep hover:bg-saffron hover:text-white hover:border-saffron text-xs font-bold transition-colors cursor-pointer text-left"
                    >
                      <UserCheck className="size-4 text-saffron shrink-0" />
                      <span className="truncate">Admin Console</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigate('judges')}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs font-bold transition-colors cursor-pointer text-left"
                  >
                    <Gavel className="size-4 text-saffron shrink-0" />
                    <span className="truncate">{isActiveJudge ? 'Judges Desk' : 'Judges Entry'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('staff')}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs font-bold transition-colors cursor-pointer text-left"
                  >
                    <ClipboardCheck className="size-4 text-saffron shrink-0" />
                    <span className="truncate">{isActiveStaff ? 'Field Staff' : 'Staff & Certs'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Full-Width Architectural KPI Strip Below Hero Split */}
          <div className="mt-12 pt-8 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-gold tabular-nums">
                {portalConfig.panchayats.length}
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">Participating Sub-Divisions</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-gold tabular-nums">2 / Event</p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">1st &amp; 2nd Sub-Division Qualifiers</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-gold tabular-nums">32</p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">Official District Event Slots</p>
            </div>
            <button
              type="button"
              onClick={scrollToLiveResults}
              className="text-left group cursor-pointer rounded-xl"
            >
              <p className="font-mono text-2xl sm:text-3xl font-bold text-gold tabular-nums group-hover:text-amber-200 transition-colors">
                {publishedResults.length}
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1 inline-flex items-center gap-1.5 group-hover:text-white transition-colors">
                Live Published Event Results
                <ArrowRight className="size-3.5 text-saffron-bright transition-transform group-hover:translate-x-0.5" />
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* Official North 24 Parganas DPSC Android App Download Strip (Admin-Managed Live Updates) */}
      {appDownloadEnabled && appDownloadUrl && (
        <section aria-label="Download Official North 24 Parganas DPSC Android App" className="bg-surface border-b border-line py-6 sm:py-7">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-white via-emerald-50/50 to-saffron-soft/45 p-4 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-5">
              <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                <div className="relative shrink-0">
                  <img
                    src={ASSET_IMAGES.crest}
                    alt="North 24 Parganas DPSC Official App"
                    loading="eager"
                    decoding="async"
                    className="size-13 sm:size-16 rounded-2xl object-contain p-0.5 bg-white ring-2 ring-emerald-500/35 shadow-sm"
                  />
                  <span className="absolute -bottom-1.5 -right-1.5 size-6 sm:size-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow">
                    <Smartphone className="size-3.5 sm:size-4" />
                  </span>
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">
                    <span>Official Mobile App · Android APK</span>
                    {appDownloadVersion && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-mono tracking-normal">
                        {appDownloadVersion}
                      </span>
                    )}
                    {appDownloadUpdatedAt && (
                      <span className="text-ink-muted font-semibold normal-case tracking-normal">
                        Updated: {appDownloadUpdatedAt}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-base sm:text-xl font-extrabold text-ochre-deep tracking-tight leading-snug">
                    {appDownloadTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-muted max-w-2xl leading-relaxed">
                    {appDownloadNotes}
                  </p>
                </div>
              </div>

              <a
                href={appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="size-4 shrink-0" />
                <span>Download App{appDownloadVersion ? ` (${appDownloadVersion})` : ''}</span>
                <ExternalLink className="size-3.5 opacity-85 shrink-0" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Official Dignitaries & Patrons Portrait Showcase (Admin-Uploaded) */}
      {(homeDignitaries.length > 0 || isAdmin || isSiOfficial) && (
        <section
          aria-label="Hon'ble Official Dignitaries"
          className="bg-canvas border-b border-line py-14 sm:py-16"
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
                      Add Hon&apos;ble Chief Minister of West Bengal, Hon&apos;ble Education Minister, Chairman DPSC, and other dignitaries with portraits.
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
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white hover:bg-saffron-hover text-xs font-bold shadow-[0_4px_14px_rgba(234,88,12,0.25)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="size-4 shrink-0" />
                  Upload Dignitaries &amp; Photos
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Live Results & District Championship Standings */}
      <section id="live-results" className="bg-surface border-b border-line py-16 sm:py-20 scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-line">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron flex items-center gap-1.5">
                <Trophy className="size-3.5 shrink-0" />
                Live District Results · সরাসরি ফলাফল
              </p>
              <h2
                className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Live Results &amp; Championship Standings
              </h2>
              <p className="text-sm text-ink-muted max-w-2xl">
                Official verified winners and Sub-Division medal standings updated immediately as District Judges publish each event.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {publishedResults.length > 0 && (
                <button
                  type="button"
                  onClick={() => generateFinalResultsTallyPdf(publishedResults, portalConfig)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Download className="size-4 shrink-0" />
                  Download Results PDF
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('schedule', undefined, undefined, undefined, 'results')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ochre-deep text-white hover:bg-ochre-dark text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Medal className="size-4 text-gold shrink-0" />
                Open Full Results
                <ArrowRight className="size-4 shrink-0" />
              </button>
            </div>
          </div>

          {/* Mode Switch + Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap sm:inline-flex items-center p-1 bg-white border border-line rounded-xl w-full sm:w-auto gap-1">
              <button
                type="button"
                onClick={() => setLiveResultView('events')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  liveResultView === 'events' ? 'bg-saffron text-white shadow-xs' : 'text-ink-muted hover:text-ochre-deep'
                }`}
              >
                <Trophy className="size-3.5 shrink-0" />
                <span>Event Results ({publishedResults.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setLiveResultView('tally')}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  liveResultView === 'tally' ? 'bg-saffron text-white shadow-xs' : 'text-ink-muted hover:text-ochre-deep'
                }`}
              >
                <Award className="size-3.5 shrink-0" />
                <span>Sub-Division Tally</span>
              </button>
            </div>

            {liveResultView === 'events' && publishedResults.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <div className="inline-flex flex-wrap items-center p-1 bg-white border border-line rounded-xl max-w-full">
                  {(['ALL', 'A', 'B', 'C'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setLiveGroupFilter(g);
                        setShowAllLiveResults(false);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        liveGroupFilter === g ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {g === 'ALL' ? 'All Groups' : `Grp ${g}`}
                    </button>
                  ))}
                </div>

                <div className="inline-flex flex-wrap items-center p-1 bg-white border border-line rounded-xl max-w-full">
                  {(['ALL', 'Boys', 'Girls'] as const).map((gen) => (
                    <button
                      key={gen}
                      type="button"
                      onClick={() => {
                        setLiveGenderFilter(gen);
                        setShowAllLiveResults(false);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        liveGenderFilter === gen ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {gen === 'ALL' ? 'Boys & Girls' : gen}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-56 min-w-0">
                  <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={liveSearch}
                    onChange={(e) => {
                      setLiveSearch(e.target.value);
                      setShowAllLiveResults(false);
                    }}
                    placeholder="Search event, winner, school..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-line bg-white text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-saffron"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Content Area: Event Results OR Sub-Division Medal Tally */}
          {liveResultView === 'events' ? (
            publishedResults.length === 0 ? (
              <div className="saffron-card rounded-2xl p-10 sm:p-12 text-center space-y-5">
                <div className="mx-auto size-14 rounded-2xl bg-saffron-soft border border-saffron/20 flex items-center justify-center">
                  <Trophy className="size-7 text-saffron" />
                </div>
                <div className="space-y-2 max-w-lg mx-auto">
                  <h3 className="font-display text-xl font-extrabold text-ochre-deep">
                    Live Results Will Appear Here Automatically
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    No event results have been declared yet. As soon as District Judges submit and District Admin approves each event, 1st, 2nd, and 3rd place winners will update here automatically.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('schedule')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white text-xs sm:text-sm font-bold hover:bg-saffron-hover transition-colors cursor-pointer"
                  >
                    <Calendar className="size-4" />
                    View Event Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveResultView('tally')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Award className="size-4 text-saffron" />
                    Preview Sub-Division Tally
                  </button>
                </div>
              </div>
            ) : filteredLiveResults.length === 0 ? (
              <div className="saffron-card rounded-2xl p-8 text-center space-y-2">
                <p className="font-semibold text-ochre-deep">No published results match your current filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setLiveGroupFilter('ALL');
                    setLiveGenderFilter('ALL');
                    setLiveSearch('');
                  }}
                  className="text-xs font-bold text-saffron hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {displayedLiveResults.map((res) => (
                    <div
                      key={res.id}
                      className="saffron-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-ink-muted">
                            Group {res.groupCode} · {res.gender}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-saffron">Verified</span>
                        </div>
                        <h3 className="font-display text-lg font-extrabold text-ochre-deep leading-snug">
                          {res.eventName}
                        </h3>
                      </div>

                      <div className="space-y-2.5 pt-3.5 border-t border-line text-xs">
                        {[
                          { label: '01', rankColor: 'text-amber-700 bg-amber-50', entry: res.firstPlace },
                          { label: '02', rankColor: 'text-stone-700 bg-stone-100', entry: res.secondPlace },
                          { label: '03', rankColor: 'text-orange-800 bg-orange-50', entry: res.thirdPlace },
                        ].map(({ label, rankColor, entry }) => (
                          <div key={label} className="flex items-start gap-2.5">
                            <span
                              className={`shrink-0 w-7 text-center py-0.5 rounded-md text-[11px] font-extrabold font-mono tabular-nums ${rankColor}`}
                            >
                              {label}
                            </span>
                            <div className="min-w-0 flex-1 leading-snug">
                              <div className="flex flex-wrap items-baseline gap-x-1.5">
                                <span className="font-bold text-ink">{entry.studentName || '—'}</span>
                                {entry.chestNumber && (
                                  <span className="font-mono text-[10px] font-semibold text-ochre tabular-nums">
                                    #{entry.chestNumber}
                                  </span>
                                )}
                                {entry.performance && (
                                  <span className="font-mono text-[10px] font-semibold text-saffron tabular-nums">
                                    ({entry.performance})
                                  </span>
                                )}
                              </div>
                              {(entry.schoolName || entry.panchayatName) && (
                                <p className="text-[11px] text-ink-muted truncate mt-0.5">
                                  {[entry.schoolName, entry.panchayatName].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {filteredLiveResults.length > 6 && (
                  <div className="flex items-center justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAllLiveResults((prev) => !prev)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-line text-ochre-deep hover:border-saffron hover:text-saffron text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {showAllLiveResults
                        ? 'Show fewer results'
                        : `Show all ${filteredLiveResults.length} published results`}
                    </button>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="saffron-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-ochre-deep text-white text-xs font-semibold">
                      <th className="py-3.5 px-5 w-16">Rank</th>
                      <th className="py-3.5 px-5">Participating Sub-Division</th>
                      <th className="py-3.5 px-5 text-center">1st (5 pts)</th>
                      <th className="py-3.5 px-5 text-center">2nd (3 pts)</th>
                      <th className="py-3.5 px-5 text-center">3rd (2 pts)</th>
                      <th className="py-3.5 px-5 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {liveGpStandings.map((subDiv, idx) => (
                      <tr
                        key={subDiv.name}
                        className={
                          idx === 0 && subDiv.points > 0
                            ? 'bg-saffron-soft/70'
                            : 'hover:bg-saffron-soft/35 transition-colors'
                        }
                      >
                        <td className="py-3.5 px-5 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-ink">{subDiv.name}</span>
                          {subDiv.nameBn && <span className="text-xs text-ink-muted ml-2">{subDiv.nameBn}</span>}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono font-bold text-amber-700 tabular-nums">
                          {subDiv.gold}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono font-semibold text-stone-600 tabular-nums">
                          {subDiv.silver}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono font-semibold text-saffron tabular-nums">
                          {subDiv.bronze}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-extrabold text-ochre-deep tabular-nums">
                          {subDiv.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3.5 bg-surface/70 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Scoring: 1st Place = 5 pts · 2nd Place = 3 pts · 3rd Place = 2 pts</span>
                <button
                  type="button"
                  onClick={() => onNavigate('schedule', undefined, undefined, undefined, 'tally')}
                  className="font-bold text-saffron hover:text-saffron-hover transition-colors text-left sm:text-right cursor-pointer"
                >
                  View Full Sub-Division &amp; School Tally →
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* District Level Sports Committee Members (Shown when added by Admin) */}
      {portalConfig.committeeMembers.length > 0 && (() => {
        const rolePriority: Record<string, number> = {
          'Chairman (DPSC)': 1,
          'Secretary (DPSC)': 2,
          'District Inspector of Schools (PE)': 3,
          President: 4,
          'Vice President': 5,
          'District Sports Convenor': 6,
          'Joint Convenor': 7,
          'Sub-Divisional Convenor': 8,
          'Sub-Inspector of Schools (SI)': 9,
          'Circle Convenor': 10,
          Treasurer: 11,
          'Chief Technical Official': 12,
          'Chief Patron': 13,
          Patron: 14,
          Advisor: 15,
          'Committee Member': 16,
          'Website Designer': 17,
        };
        const sortedMembers = [...portalConfig.committeeMembers].sort((a, b) => {
          const pa = rolePriority[a.role] ?? 50;
          const pb = rolePriority[b.role] ?? 50;
          return pa - pb;
        });

        return (
          <section className="bg-canvas border-b border-line py-16">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-7">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line">
                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
                    {portalConfig.circleName} · Official Organising Dignitaries
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight flex items-center gap-2.5">
                    <Users className="size-6 text-saffron shrink-0" />
                    District Level Sports Committee
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-ink-muted max-w-md">
                  Chairman, Secretary, District Sports Convenor, and official dignitaries of the {portalConfig.circleName} 42nd Annual Sports Committee.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {sortedMembers.map((m) => (
                  <div
                    key={m.id}
                    className="saffron-card rounded-2xl p-5 space-y-2.5"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                      {m.role}
                    </p>
                    <p className="font-display text-lg font-extrabold text-ochre-deep leading-snug">
                      {m.name}
                    </p>
                    {m.schoolOrUnit && (
                      <p className="text-xs text-ink-muted flex items-start gap-1.5 leading-snug pt-2 border-t border-line/70">
                        <Building2 className="size-3.5 text-ochre shrink-0 mt-0.5" />
                        <span>{m.schoolOrUnit}</span>
                      </p>
                    )}
                    {m.phone && (
                      <p className="text-xs flex items-center gap-1.5 pt-0.5">
                        <Phone className="size-3.5 text-saffron shrink-0" />
                        <a
                          href={`tel:${m.phone}`}
                          className="font-mono font-bold text-ochre-deep hover:text-saffron transition-colors tabular-nums"
                        >
                          {m.phone}
                        </a>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Section 01: 5 Participating Sub-Divisions & Official Sub-Division Co-Ordinators */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
              District Administrative Structure · {portalConfig.panchayats.length} Sub-Divisions · 2 Qualifiers / Event
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight">
              01. Four Sub-Divisions &amp; Co-Ordinators
            </h2>
          </div>
          <p className="text-sm text-ink-muted max-w-md">
            Sub-Division Co-Ordinators are assigned exclusively by District Admin. Select your Sub-Division below to submit the <strong className="text-ink">1st &amp; 2nd Position</strong> winners from Sub-Division Sports.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {portalConfig.panchayats.map((subDiv) => {
            const gpLock = panchayatLocks[subDiv.id];
            const isClosed = Boolean(gpLock?.closed);
            const lockedForVisitor = isClosed && !isAdmin && !isSiOfficial;
            const circleCount = getCirclesForSubDivision(subDiv.name).length;
            const hasConvenorInfo = Boolean(
              subDiv.convenorName || subDiv.convenorPhone || subDiv.convenorEmail || subDiv.convenorSchool
            );
            return (
              <div
                key={subDiv.id}
                className={`saffron-card rounded-2xl p-6 flex flex-col justify-between gap-5 ${
                  lockedForVisitor ? 'border-red-200/80 bg-red-50/20' : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-ink-muted tabular-nums">
                      {subDiv.code} · {circleCount} Circles
                    </span>
                    {isClosed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-red-700 shrink-0">
                        <Lock className="size-3" />
                        Closed
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 shrink-0">
                        Entry Open
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="font-display text-xl font-extrabold text-ochre-deep leading-tight tracking-tight">
                      {subDiv.name} Sub-Division
                    </h3>
                    {subDiv.nameBn && <p className="text-xs text-ink-muted mt-1">{subDiv.nameBn} মহকুমা</p>}
                  </div>

                  {/* Sub-Division Co-Ordinator Details (Assigned by District Admin) */}
                  <div className="pt-4 border-t border-line space-y-2.5 text-xs">
                    {hasConvenorInfo ? (
                      <>
                        {subDiv.convenorName && (
                          <div className="flex items-start gap-2">
                            <UserCheck className="size-3.5 text-saffron shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                                Sub-Division Co-Ordinator
                              </p>
                              <p className="font-bold text-ink leading-snug mt-0.5">{subDiv.convenorName}</p>
                            </div>
                          </div>
                        )}
                        {subDiv.convenorSchool && (
                          <div className="flex items-start gap-2">
                            <Building2 className="size-3.5 text-ochre shrink-0 mt-0.5" />
                            <p className="text-ink-muted font-medium leading-snug">{subDiv.convenorSchool}</p>
                          </div>
                        )}
                        {subDiv.convenorPhone && (
                          <div className="flex items-center gap-2">
                            <Phone className="size-3.5 text-saffron shrink-0" />
                            <a
                              href={`tel:${subDiv.convenorPhone}`}
                              className="font-mono font-bold text-ochre-deep hover:text-saffron transition-colors tabular-nums"
                            >
                              {subDiv.convenorPhone}
                            </a>
                          </div>
                        )}
                        {subDiv.convenorEmail && (
                          <div className="flex items-start gap-2">
                            <Mail className="size-3.5 text-saffron shrink-0 mt-0.5" />
                            <a
                              href={`mailto:${subDiv.convenorEmail}`}
                              className="text-ink-muted hover:text-saffron transition-colors break-all leading-snug"
                            >
                              {subDiv.convenorEmail}
                            </a>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-ochre bg-saffron-soft/75 border border-saffron/20 rounded-xl px-3 py-2.5 leading-relaxed">
                        Sub-Division Co-Ordinator awaiting assignment by District Admin in the Admin Portal.
                      </p>
                    )}
                  </div>
                </div>

                {lockedForVisitor ? (
                  <button
                    type="button"
                    onClick={() =>
                      gpLock?.lastRefCode
                        ? onNavigate('track', gpLock.lastRefCode)
                        : onNavigate('register', undefined, subDiv.id)
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 hover:bg-red-100 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Lock className="size-3.5" />
                    {gpLock?.lastRefCode ? `Closed · Track ${gpLock.lastRefCode}` : 'Submission Closed (Admin Only)'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('register', undefined, subDiv.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-saffron-soft border border-saffron/25 text-ochre-deep hover:bg-saffron hover:text-white hover:border-saffron text-xs font-bold transition-colors cursor-pointer"
                  >
                    Enter {subDiv.name} Participants
                    <ArrowRight className="size-3.5" />
                  </button>
                )}
              </div>
            );
          })}

        </div>

        {/* Co-Ordinator Direct Submission Highlight Strip */}
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="mt-5 w-full rounded-2xl p-5 sm:p-6 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-ochre-deep to-[#431407] text-white border border-saffron/30 hover:shadow-[0_14px_32px_-8px_rgba(234,88,12,0.3)] transition-all cursor-pointer group"
        >
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-widest text-gold">
              Sub-Division Co-Ordinator Portal
            </span>
            <p className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight">
              Submit 1st &amp; 2nd Qualifiers for Your Sub-Division
            </p>
            <p className="text-xs text-white/80 leading-relaxed max-w-2xl">
              Enter maximum 2 participants (1st &amp; 2nd Position from Sub-Division Sports) per Event across Group A, B &amp; C.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-saffron text-white text-xs font-bold group-hover:bg-saffron-hover transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto">
            Open Entry Form
            <ArrowRight className="size-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </button>
      </section>

      {/* Section 02: Age Group Eligibility Divisions */}
      <section className="bg-surface border-y border-line py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
                WBBPE / North 24 Parganas DPSC Cutoffs
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight">
                02. Age Groups &amp; Eligibility (2026)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="text-sm font-bold text-saffron hover:text-saffron-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Read complete rules &amp; Bengali guide →
            </button>
          </div>

          <div className="mt-7 grid grid-cols-1 md:grid-cols-3 gap-6">
            {portalConfig.groups.map((grp) => (
              <div key={grp.code} className="saffron-card rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl font-extrabold text-ochre-deep tracking-tight">
                      {grp.name}
                    </h3>
                    <p className="text-sm font-medium text-ink-muted mt-0.5">{grp.nameBn}</p>
                  </div>
                  <span className="font-display text-3xl font-extrabold text-saffron/25 leading-none select-none">
                    {grp.code}
                  </span>
                </div>

                <div className="pt-4 border-t border-line text-xs text-ink-muted space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">DOB Cutoff</span>
                    <span className="font-mono font-semibold text-ochre-deep tabular-nums">
                      {formatDob(grp.dobMin)} – {formatDob(grp.dobMax)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">Event Limit</span>
                    <span className="font-mono font-bold text-saffron tabular-nums">
                      Max {grp.maxEvents} Events
                    </span>
                  </div>
                  <p className="leading-relaxed pt-2 border-t border-line/60">{grp.description}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-saffron/30 bg-white px-4 py-3 text-xs sm:text-sm text-ochre-deep flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="font-bold text-saffron shrink-0 uppercase tracking-wider text-[11px]">
              Gymnastics Eligibility Rule:
            </span>
            <span className="text-ink-muted leading-relaxed">
              For <strong className="text-ochre-deep">Gymnastics only (Group B &amp; C)</strong>, a participant <strong className="text-emerald-800">smaller (younger) in age</strong> may participate above their age group, whereas an <strong className="text-red-800">older-in-age participant cannot</strong> participate in a smaller age group.
            </span>
          </div>
        </div>
      </section>

      {/* Section 03: Event Directory + Editorial Saffron Photography */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 min-w-0 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
                  Official District Schedule
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-ochre-deep tracking-tight">
                  03. Track, Field &amp; Yoga Events
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <div className="inline-flex flex-wrap items-center p-1 bg-surface border border-line rounded-xl max-w-full">
                  {(['ALL', 'A', 'B', 'C'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGroupFilter(g)}
                      className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        groupFilter === g ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {g === 'ALL' ? 'All Groups' : `Group ${g}`}
                    </button>
                  ))}
                </div>

                <div className="inline-flex flex-wrap items-center p-1 bg-surface border border-line rounded-xl max-w-full">
                  {(['ALL', 'Track', 'Field', 'Gymnastics & Yoga'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        categoryFilter === cat ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {cat === 'ALL' ? 'All' : cat === 'Gymnastics & Yoga' ? 'Yoga & Gym' : cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="saffron-card rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto w-full">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface/90 border-b border-line text-xs font-bold text-ochre-deep">
                      <th className="py-3.5 px-3 sm:px-4">Time</th>
                      <th className="py-3.5 px-3 sm:px-4">Event</th>
                      <th className="py-3.5 px-3 sm:px-4">Group</th>
                      <th className="py-3.5 px-3 sm:px-4">Discipline</th>
                      <th className="py-3.5 px-3 sm:px-4">Ground Zone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {filteredEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-saffron-soft/45 transition-colors">
                        <td className="py-3 px-3 sm:px-4 font-mono text-xs text-saffron font-bold whitespace-nowrap tabular-nums">
                          {ev.scheduleTime}
                        </td>
                        <td className="py-3 px-3 sm:px-4">
                          <span className="font-bold text-ink">{ev.name}</span>
                          <span className="text-xs text-ink-muted ml-2">{ev.nameBn}</span>
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-xs font-medium text-ink whitespace-nowrap">
                          Group {ev.groupCode} · Boys &amp; Girls
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-xs text-ink-muted whitespace-nowrap">{ev.category}</td>
                        <td className="py-3 px-3 sm:px-4 text-xs text-ink-muted">{ev.groundArea}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Editorial Ground Photography Side Column */}
          <div className="lg:col-span-4 min-w-0 space-y-5">
            <figure className="saffron-card rounded-2xl overflow-hidden">
              {!trackImgFailed ? (
                <img
                  src={ASSET_IMAGES.trackSprint}
                  alt="Vibrant terracotta running track lanes lined with starting blocks in warm sunrise light"
                  referrerPolicy="no-referrer"
                  onError={() => setTrackImgFailed(true)}
                  className="w-full aspect-[4/3] object-cover"
                />
              ) : (
                <div className="w-full aspect-[4/3] bg-gradient-to-br from-saffron to-ochre-deep" />
              )}
              <figcaption className="p-5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">Track Disciplines</p>
                <p className="font-display text-base font-extrabold text-ochre-deep">
                  Shuttle Race, 75m, 100m &amp; 200m Sprints
                </p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Conducted across Lanes 1–6 on the main track under District timekeepers and finish judges.
                </p>
              </figcaption>
            </figure>

            <figure className="saffron-card rounded-2xl overflow-hidden">
              {!fieldImgFailed ? (
                <img
                  src={ASSET_IMAGES.fieldYoga}
                  alt="Sunlit long jump sand pit and outdoor yoga pavilion draped in saffron and ivory fabric"
                  referrerPolicy="no-referrer"
                  onError={() => setFieldImgFailed(true)}
                  className="w-full aspect-[4/3] object-cover"
                />
              ) : (
                <div className="w-full aspect-[4/3] bg-gradient-to-br from-ochre to-ochre-deep" />
              )}
              <figcaption className="p-5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                  Field, Yoga &amp; Gymnastics
                </p>
                <p className="font-display text-base font-extrabold text-ochre-deep">
                  Long Jump, High Jump, Yoga &amp; Gymnastic
                </p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Dedicated East Sand Pit, North Field Apron, and Stage Pavilion zones across the stadium.
                </p>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>
    </div>
  );
}
