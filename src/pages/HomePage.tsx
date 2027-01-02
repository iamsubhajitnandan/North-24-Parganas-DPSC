import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  GraduationCap,
  Images,
  MapPin,
  Megaphone,
  MessageSquareWarning,
  Pause,
  Play,
  RotateCcw,
  Scale,
  School,
  Search,
  ShieldCheck,
  Smartphone,
  ThumbsUp,
  Trophy,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import dpscPortalHeroImg from '../assets/images/dpsc_portal_hero_1798128585863.jpg';
import { OFFICIAL_ANDROID_APP_URL, OFFICIAL_FACEBOOK_PAGE_URL } from '../data/defaults';
import {
  downloadPrescribedFormText,
  GALLERY_ITEMS,
  PORTAL_TEXT,
  type GalleryItem,
  type ServiceModalType,
} from '../data/dpscPortalData';
import { getGoogleDriveImageFallbacks } from '../lib/driveLink';
import { useFirebase } from '../context/FirebaseContext';
import { usePortalUi } from '../context/PortalUiContext';
import type { ScheduleTabMode } from './ScheduleResultsPage';
import type { AppRoute, OfficialNoticeCategory, PanchayatId } from '../types/sports';

function HomeGalleryImage({
  src,
  driveUrl,
  alt,
}: {
  src: string;
  driveUrl?: string;
  alt: string;
}) {
  const candidates = useMemo(
    () => getGoogleDriveImageFallbacks(src, driveUrl),
    [src, driveUrl]
  );
  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [src, driveUrl]);

  if (failed || candidates.length === 0) {
    return (
      <div className="w-full aspect-[4/3] bg-amber-50 flex flex-col items-center justify-center text-amber-800 p-4 text-center">
        <Images className="size-7 opacity-60 mb-1" />
        <span className="text-xs font-semibold">Photo Preview Unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={candidates[idx]}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (idx + 1 < candidates.length) {
          setIdx((p) => p + 1);
        } else {
          setFailed(true);
        }
      }}
      className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-300"
    />
  );
}

const NOTICE_CATEGORIES: Array<'All' | OfficialNoticeCategory> = [
  'All',
  'Notice',
  'Circular',
  'Sports',
  'General',
];

const BN_CATEGORIES: Record<'All' | OfficialNoticeCategory, string> = {
  All: 'সকল',
  Notice: 'বিজ্ঞপ্তি',
  Circular: 'সার্কুলার',
  Sports: 'ক্রীড়া',
  General: 'সাধারণ',
};

function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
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
    portalDetails,
    publishedResults,
    dpscNotices,
    galleryPhotos,
    officialForms,
    homeDignitaries,
  } = useFirebase();
  const isAppointmentEnabled = portalDetails.chairmanAppointmentEnabled !== false;
  const isGrievanceEnabled = portalDetails.grievanceEnabled !== false;
  const {
    lang,
    globalSearch,
    setGlobalSearch,
    noticeCategory,
    setNoticeCategory,
    openServiceModal,
    setPreviewNotice,
    grievances,
    appointments,
  } = usePortalUi();

  const [tickerPaused, setTickerPaused] = useState(false);
  const [heroErr, setHeroErr] = useState(false);
  const [localNoticeSearch, setLocalNoticeSearch] = useState('');
  const [downloadToast, setDownloadToast] = useState('');
  const t = PORTAL_TEXT[lang];

  const effectiveSearch = (localNoticeSearch || globalSearch).trim().toLowerCase();

  const filteredNotices = useMemo(() => {
    return dpscNotices.filter((n) => {
      if (noticeCategory !== 'All' && n.category !== noticeCategory) return false;
      if (effectiveSearch) {
        const hay = [n.title, n.referenceNo || '', n.description || '', n.category, n.date]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [dpscNotices, noticeCategory, effectiveSearch]);

  const tickerItems = useMemo(() => {
    const pinned = dpscNotices.filter((n) => n.isPinned);
    return (pinned.length > 0 ? pinned : dpscNotices).slice(0, 6);
  }, [dpscNotices]);

  const downloadableNoticePdfs = useMemo(
    () => dpscNotices.filter((n) => Boolean(n.pdfUrl && n.pdfUrl.trim())),
    [dpscNotices]
  );

  const countByCat = (cat: 'All' | OfficialNoticeCategory) =>
    cat === 'All' ? dpscNotices.length : dpscNotices.filter((n) => n.category === cat).length;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Resolve Chairman & Secretary from uploaded dignitaries when available
  const chairmanRec = homeDignitaries.find((d) => /chairman|সভাপতি/i.test(d.designation)) || homeDignitaries[0];
  const secretaryRec =
    homeDignitaries.find((d) => d.id !== chairmanRec?.id && /secretary|সচিব/i.test(d.designation)) ||
    homeDignitaries.find((d) => d.id !== chairmanRec?.id);

  const leadershipCards = [
    {
      id: 'chairman',
      role: lang === 'en' ? 'Chairman' : 'সভাপতি (চেয়ারম্যান)',
      name:
        chairmanRec?.fullName ||
        (lang === 'en' ? 'Office of the Chairman' : 'সভাপতির কার্যালয়'),
      office:
        chairmanRec?.designation ||
        (lang === 'en'
          ? 'Chairman, North 24 Parganas District Primary School Council'
          : 'সভাপতি, উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ'),
      photo: chairmanRec?.photoDataUrl || '',
      message:
        chairmanRec?.message ||
        (lang === 'en'
          ? 'Committed to strengthening foundational primary education, transparent administration, and teacher welfare across all 57 Circle Level Resource Centres of North 24 Parganas.'
          : 'উত্তর ২৪ পরগনা জেলার ৫৭টি চক্রের অধীনে প্রাথমিক শিক্ষার মানোন্নয়ন, স্বচ্ছ প্রশাসন এবং শিক্ষক কল্যাণে আমরা প্রতিশ্রুতিবদ্ধ।'),
    },
    {
      id: 'secretary',
      role: lang === 'en' ? 'Secretary' : 'সচিব (সেক্রেটারি)',
      name:
        secretaryRec?.fullName ||
        (lang === 'en' ? 'Office of the Secretary' : 'সচিবের কার্যালয়'),
      office:
        secretaryRec?.designation ||
        (lang === 'en'
          ? 'Secretary, North 24 Parganas District Primary School Council'
          : 'সচিব, উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ'),
      photo: secretaryRec?.photoDataUrl || '',
      message:
        secretaryRec?.message ||
        (lang === 'en'
          ? 'Ensuring timely service delivery, salary & pension transparency, and smooth academic governance across 3,642 primary schools under the Council.'
          : 'সংসদের অধীনস্থ ৩,৬৪২টি প্রাথমিক বিদ্যালয়ে সময়মতো পরিষেবা প্রদান, বেতন ও পেনশন স্বচ্ছতা এবং সুষ্ঠু শিক্ষা প্রশাসনে আমরা সর্বদা সচেষ্ট।'),
    },
  ];

  const statsList = [
    { value: portalDetails.totalSchools, label: t.stats.schools, sub: t.stats.schoolsSub, icon: Building2 },
    { value: portalDetails.totalTeachers, label: t.stats.teachers, sub: t.stats.teachersSub, icon: Users },
    { value: '57', label: t.stats.circles, sub: t.stats.circlesSub, icon: MapPin },
    { value: portalDetails.totalStudents, label: t.stats.students, sub: t.stats.studentsSub, icon: School },
  ];

  const serviceModules: Array<{
    id: Exclude<ServiceModalType, null>;
    title: string;
    titleBn: string;
    desc: string;
    meta: string;
    icon: typeof Calendar;
  }> = [
    {
      id: 'appointment',
      title: "Appointment with Hon'ble Chairman",
      titleBn: 'সভাপতির সাথে সাক্ষাতের আবেদন',
      desc: isAppointmentEnabled
        ? 'Book a formal meeting slot with the Hon’ble Chairman at N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124 and track confirmation status using your Reference ID.'
        : 'Online booking is currently closed. Existing applicants may still track their meeting confirmation status using their Reference ID.',
      meta: !isAppointmentEnabled
        ? 'Currently Closed · Track Status Only'
        : appointments.length > 0
          ? `${appointments.length} Request(s) · Live Tracking`
          : 'Mon–Fri Visiting Hours · Slip Download',
      icon: Calendar,
    },
    {
      id: 'circles',
      title: 'Circle Offices Directory (CLRC)',
      titleBn: 'চক্র কার্যালয় ডিরেক্টরি (CLRC)',
      desc: 'Browse all 57 official circles across Barasat, Barrackpore, Basirhat, and Bongaon sub-divisions.',
      meta: '57 Circles · 4 Sub-Divisions',
      icon: Building2,
    },
    {
      id: 'teachers',
      title: "Teachers' Portal & Salary / PF Info",
      titleBn: 'শিক্ষক পোর্টাল ও বেতন / জিপিএফ তথ্য',
      desc: 'Access i-OSMS salary & GPF statement guidelines, ROPA-2019 pay fixation checklists, leave rules, and e-Pension workflows.',
      meta: 'i-OSMS · ROPA 2019 · GPF Cell',
      icon: GraduationCap,
    },
    {
      id: 'mdm',
      title: 'Mid-Day Meal (PM POSHAN) Monitoring',
      titleBn: 'মিড-ডে মিল (পিএম পোষণ) তদারকি',
      desc: 'View the weekly district nutrition menu, fortified foodgrain norms, kitchen hygiene audits, and daily AMS reporting guidelines.',
      meta: '3,642 Schools · Daily Nutrition',
      icon: Utensils,
    },
    {
      id: 'grievance',
      title: 'Online Grievance Redressal Form',
      titleBn: 'অনলাইন অভিযোগ নিষ্পত্তি ফর্ম',
      desc: isGrievanceEnabled
        ? 'Register service, salary, transfer, or school infrastructure grievances directly with DPSC Barasat (N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124) and receive an instant tracking ID.'
        : 'New online grievance submissions are currently closed. Existing applicants may still track status and view official replies using their Tracking ID.',
      meta: !isGrievanceEnabled
        ? 'Currently Closed · Track Status Only'
        : grievances.length > 0
          ? `${grievances.length} Submitted · Live Tracking`
          : 'Instant Tracking ID · 15-Day SLA',
      icon: MessageSquareWarning,
    },
    {
      id: 'rti',
      title: 'RTI Disclosure (Section 4(1)(b))',
      titleBn: 'তথ্য জানার অধিকার (RTI) প্রকাশনা',
      desc: 'Directory of designated Appellate Authority, SPIO, and APIO at Barasat headquarters along with RTI fee structure and Form-A.',
      meta: 'RTI Act 2005 · SPIO Desk',
      icon: Scale,
    },
    {
      id: 'gallery',
      title: 'Photo Gallery & District Initiatives',
      titleBn: 'ফটো গ্যালারি ও জেলার উদ্যোগ',
      desc: 'Visual documentation of Book Day distributions, Foundational Literacy circles, and joyful primary classroom initiatives across the district.',
      meta: 'District Archives · Lightbox View',
      icon: Images,
    },
  ];

  const displayGallery: GalleryItem[] = useMemo(() => {
    if (galleryPhotos.length > 0) {
      return galleryPhotos.map((p) => ({
        id: p.id,
        src: p.imageUrl,
        driveUrl: p.driveUrl,
        title: p.title,
        titleBn: p.titleBn || p.title,
        caption: p.caption || '',
        date: p.date || '',
        location: p.location || '',
      }));
    }
    return GALLERY_ITEMS;
  }, [galleryPhotos]);

  const displayForms = officialForms;

  const appDownloadEnabled = portalConfig.appDownloadEnabled !== false;
  const appDownloadUrl = (portalConfig.appDownloadUrl || OFFICIAL_ANDROID_APP_URL).trim();

  return (
    <div className="bg-[#FFFBF5] hc:bg-[#09090B] w-full min-w-0 overflow-x-clip">
      {/* 1. Urgent Notices Marquee Ticker Bar */}
      <section
        aria-label="Urgent Notices Ticker"
        className="bg-[#FFF3E0] border-b border-amber-200 hc:bg-zinc-950 hc:border-amber-400"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center h-11 gap-3">
          <div className="flex items-center gap-2 pr-3 border-r border-amber-300 hc:border-amber-400 shrink-0">
            <Megaphone className="size-4 text-[#E65100] hc:text-amber-400 shrink-0" aria-hidden="true" />
            <span className="text-xs font-bold tracking-wide text-[#BF360C] hc:text-amber-300 whitespace-nowrap">
              {t.tickerLabel}
            </span>
          </div>

          {tickerItems.length > 0 ? (
            <>
              <div className="marquee-container flex-1 overflow-hidden relative">
                <div className={`marquee-track ${tickerPaused ? 'marquee-paused' : ''}`}>
                  {[0, 1].map((dup) => (
                    <div
                      key={dup}
                      className="flex items-center gap-8 pr-8"
                      aria-hidden={dup === 1}
                    >
                      {tickerItems.map((n) => (
                        <button
                          key={`${dup}-${n.id}`}
                          type="button"
                          tabIndex={dup === 1 ? -1 : 0}
                          onClick={() => setPreviewNotice(n)}
                          className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#1E293B] hover:text-[#E65100] hc:text-white hc:hover:text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {n.isPinned && (
                            <span className="font-mono text-[11px] font-bold tracking-wider text-[#E65100] hc:text-amber-300">
                              [NEW]
                            </span>
                          )}
                          {n.referenceNo && (
                            <>
                              <span className="font-mono text-xs text-slate-600 hc:text-amber-200 tabular-nums">
                                {n.referenceNo}
                              </span>
                              <span className="text-slate-400" aria-hidden="true">/</span>
                            </>
                          )}
                          <span className="font-medium">{n.title}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTickerPaused((p) => !p)}
                aria-label={tickerPaused ? 'Resume notice ticker' : 'Pause notice ticker'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-white text-[#1E293B] hover:border-[#E65100] hover:text-[#E65100] hc:bg-black hc:border-amber-400 hc:text-amber-300 text-xs font-medium shrink-0 cursor-pointer transition-colors"
              >
                {tickerPaused ? <Play className="size-3" /> : <Pause className="size-3" />}
                <span className="hidden sm:inline">{tickerPaused ? 'Play' : 'Pause'}</span>
              </button>
            </>
          ) : (
            <p className="text-xs sm:text-sm text-slate-700 hc:text-zinc-200 truncate">
              {lang === 'en'
                ? 'Office of the North 24 Parganas District Primary School Council · N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124'
                : 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ · এন/৭, কে.কে. মিত্র রোড, চাঁপাডালি, বনমালীপুর, বারাসাত, কলকাতা, পশ্চিমবঙ্গ ৭০০১২৪'}
            </p>
          )}
        </div>
      </section>

      {/* 2. Civic Hero Banner */}
      <section className="relative overflow-hidden bg-slate-900 border-b border-amber-200 hc:border-amber-400">
        <div className="relative min-h-[420px] sm:min-h-[460px] flex items-center">
          {heroErr ? (
            <div className="absolute inset-0 bg-gradient-to-br from-[#BF360C] via-[#E65100] to-slate-900" />
          ) : (
            <img
              src={dpscPortalHeroImg}
              alt="District Primary School Council (DPSC), North 24 Parganas office at N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124"
              onError={() => setHeroErr(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/76 to-slate-950/35 hc:from-black/95 hc:via-black/90 hc:to-black/75"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 w-full">
            <div className="max-w-2xl">
              <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#FFA000] hc:text-amber-300">
                {t.heroKicker}
              </p>
              <h1 className="mt-3 font-serif text-3xl sm:text-4xl lg:text-[44px] font-bold text-white leading-[1.16] tracking-tight">
                {t.heroTitle}
              </h1>
              <p className="mt-4 text-sm sm:text-base text-slate-200 hc:text-zinc-100 leading-relaxed max-w-xl">
                {t.heroDesc}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setNoticeCategory('All');
                    scrollToSection('notices');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-[#E65100] hover:bg-[#FF6F00] text-white hc:bg-amber-400 hc:text-black text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.heroPrimaryCta}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
                {isAppointmentEnabled && (
                  <button
                    type="button"
                    onClick={() => openServiceModal('appointment')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-md border border-amber-300/80 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 hc:border-amber-400 hc:bg-black hc:text-amber-300 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t.heroAppointmentCta}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('sports-2026')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-md border border-slate-400/60 bg-slate-950/55 hover:bg-slate-900/85 text-white hc:border-amber-400 hc:bg-black hc:text-amber-300 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trophy className="size-4 text-[#FFA000]" aria-hidden="true" />
                  <span>{t.heroSportsCta}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Four Overlapping Quick Access Cards */}
      <section
        aria-label="Quick Access Services"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-20"
      >
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isGrievanceEnabled ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          } gap-4`}
        >
          {[
            {
              id: 'qa-notices',
              title: t.quickActions.notices.title,
              desc: t.quickActions.notices.desc,
              icon: Bell,
              onClick: () => {
                setNoticeCategory('All');
                scrollToSection('notices');
              },
            },
            {
              id: 'qa-sports',
              title: t.quickActions.sports.title,
              desc: t.quickActions.sports.desc,
              icon: Trophy,
              onClick: () => onNavigate('sports-2026'),
            },
            ...(isGrievanceEnabled
              ? [
                  {
                    id: 'qa-grievance',
                    title: t.quickActions.grievance.title,
                    desc: t.quickActions.grievance.desc,
                    icon: MessageSquareWarning,
                    onClick: () => openServiceModal('grievance'),
                  },
                ]
              : []),
            {
              id: 'qa-downloads',
              title: t.quickActions.downloads.title,
              desc: t.quickActions.downloads.desc,
              icon: FileDown,
              onClick: () => scrollToSection('downloads'),
            },
          ].map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                onClick={qa.onClick}
                className="group text-left bg-white hc:bg-zinc-950 border border-amber-200/90 hc:border-amber-400 rounded-lg p-5 shadow-sm hover:border-[#E65100] hover:shadow-md transition-all duration-150 cursor-pointer flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="size-10 rounded-md bg-[#FFF3E0] text-[#E65100] hc:bg-amber-400/15 hc:text-amber-300 flex items-center justify-center shrink-0">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <ArrowRight
                    className="size-4 text-slate-400 group-hover:text-[#E65100] group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-4">
                  <h3 className="text-base font-bold text-[#1E293B] group-hover:text-[#E65100] hc:text-white transition-colors">
                    {qa.title}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 hc:text-zinc-300 leading-snug">
                    {qa.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Saffron Gradient District Education Statistics Ribbon */}
      <section
        aria-label="District Primary Education Statistics"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10"
      >
        <div className="rounded-lg bg-gradient-to-r from-[#BF360C] via-[#E65100] to-[#D84315] text-white hc:bg-none hc:bg-zinc-950 hc:border-2 hc:border-amber-400 px-6 py-7">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-amber-200/30 hc:lg:divide-amber-400/40">
            {statsList.map((st) => {
              const Icon = st.icon;
              return (
                <div key={st.label} className="lg:px-6 first:lg:pl-0 last:lg:pr-0">
                  <div className="flex items-center gap-2 text-amber-200 hc:text-amber-300">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold tracking-wide">{st.label}</span>
                  </div>
                  <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums">
                    {st.value}
                  </p>
                  <p className="mt-1 text-xs text-amber-100/90 hc:text-zinc-300">{st.sub}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Official Notice & Circular Board */}
      <section
        id="notices"
        aria-labelledby="notices-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-16"
      >
        <div className="bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg overflow-hidden shadow-xs">
          <div className="p-5 sm:p-6 border-b border-amber-200/80 hc:border-amber-400 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
                  {lang === 'en' ? 'Digital Order Repository' : 'ডিজিটাল নির্দেশ ভান্ডার'}
                </p>
                <h2
                  id="notices-heading"
                  className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight"
                >
                  {t.noticeBoardTitle}
                </h2>
                <p className="mt-1 text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
                  {t.noticeBoardSub}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 hc:text-amber-200 tabular-nums shrink-0">
                {filteredNotices.length} {lang === 'en' ? 'record(s)' : 'টি বিজ্ঞপ্তি'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search
                  className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="notice-board-search"
                  type="text"
                  value={localNoticeSearch || globalSearch}
                  onChange={(e) => {
                    setLocalNoticeSearch(e.target.value);
                    if (globalSearch) setGlobalSearch('');
                  }}
                  placeholder={t.noticeSearchPlaceholder}
                  className="w-full pl-10 pr-4 py-2.5 text-sm rounded-md border border-slate-200 bg-[#FFFBF5] text-[#1E293B] placeholder:text-slate-500 focus:border-[#E65100] focus:bg-white hc:bg-black hc:border-amber-400 hc:text-white focus:outline-none transition-colors"
                />
              </div>
              {(noticeCategory !== 'All' || localNoticeSearch || globalSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setNoticeCategory('All');
                    setLocalNoticeSearch('');
                    setGlobalSearch('');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-md border border-slate-200 text-slate-700 hover:border-[#E65100] hover:text-[#E65100] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Reset Filters' : 'ফিল্টার রিসেট'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist">
              {NOTICE_CATEGORIES.map((cat) => {
                const active = noticeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setNoticeCategory(cat)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#E65100] text-white hc:bg-amber-400 hc:text-black'
                        : 'bg-[#FFF8EE] text-slate-700 hover:bg-amber-100 hover:text-[#BF360C] hc:bg-zinc-900 hc:text-zinc-200'
                    }`}
                  >
                    <span>{lang === 'bn' ? BN_CATEGORIES[cat] : cat}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-amber-100 hc:text-black/80' : 'text-slate-500'
                      }`}
                    >
                      ({countByCat(cat)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredNotices.length > 0 ? (
            <>
              {/* Desktop Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FFF8EE] border-b border-amber-200/80 hc:bg-zinc-900 hc:border-amber-400 text-xs font-semibold text-slate-700 hc:text-amber-300">
                      <th scope="col" className="py-3.5 px-5 whitespace-nowrap">
                        {lang === 'en' ? 'Memo / Ref No.' : 'মেমো নম্বর'}
                      </th>
                      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">
                        {lang === 'en' ? 'Date' : 'তারিখ'}
                      </th>
                      <th scope="col" className="py-3.5 px-4 whitespace-nowrap">
                        {lang === 'en' ? 'Category' : 'বিভাগ'}
                      </th>
                      <th scope="col" className="py-3.5 px-4">
                        {lang === 'en' ? 'Notice Subject' : 'বিষয়'}
                      </th>
                      <th scope="col" className="py-3.5 px-5 text-right whitespace-nowrap">
                        {lang === 'en' ? 'Action' : 'পদক্ষেপ'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100 hc:divide-zinc-800 text-sm">
                    {filteredNotices.map((n) => (
                      <tr
                        key={n.id}
                        className="hover:bg-[#FFFBF5] hc:hover:bg-zinc-900/60 transition-colors"
                      >
                        <td className="py-4 px-5 font-mono text-xs text-slate-700 hc:text-amber-200 whitespace-nowrap tabular-nums">
                          {n.referenceNo || 'DPSC/2026'}
                        </td>
                        <td className="py-4 px-4 font-mono text-xs text-slate-600 hc:text-zinc-300 whitespace-nowrap tabular-nums">
                          {formatDisplayDate(n.date)}
                        </td>
                        <td className="py-4 px-4 text-xs font-semibold text-[#BF360C] hc:text-amber-300 whitespace-nowrap">
                          {lang === 'bn' ? BN_CATEGORIES[n.category] || n.category : n.category}
                        </td>
                        <td className="py-4 px-4 text-[#1E293B] hc:text-white">
                          <button
                            type="button"
                            onClick={() => setPreviewNotice(n)}
                            className="text-left font-medium hover:text-[#E65100] transition-colors cursor-pointer"
                          >
                            {n.isPinned && (
                              <span className="font-mono text-[11px] font-bold text-[#E65100] mr-2">
                                [NEW]
                              </span>
                            )}
                            {n.title}
                          </button>
                        </td>
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewNotice(n)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-amber-300 bg-[#FFF8EE] hover:bg-[#E65100] hover:text-white hover:border-[#E65100] text-[#BF360C] text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <FileText className="size-3.5" />
                              {lang === 'en' ? 'Preview' : 'দেখুন'}
                            </button>
                            {n.pdfUrl && (
                              <a
                                href={n.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#1E293B] hover:bg-[#E65100] text-white text-xs font-semibold transition-colors"
                              >
                                <Download className="size-3.5" />
                                PDF
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-amber-100 hc:divide-zinc-800">
                {filteredNotices.map((n) => (
                  <div key={n.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-[#BF360C]">
                        {n.referenceNo || 'DPSC/2026'}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatDisplayDate(n.date)}</span>
                      <span>·</span>
                      <span className="font-semibold text-[#E65100]">{n.category}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1E293B] hc:text-white leading-snug">
                      {n.title}
                    </h3>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewNotice(n)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#FFF3E0] border border-amber-300 text-[#BF360C] text-xs font-semibold cursor-pointer"
                      >
                        <FileText className="size-3.5" />
                        {lang === 'en' ? 'View Notice' : 'দেখুন'}
                      </button>
                      {n.pdfUrl && (
                        <a
                          href={n.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#E65100] text-white text-xs font-semibold"
                        >
                          <Download className="size-3.5" />
                          PDF
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="p-10 sm:p-12 text-center space-y-2.5">
              <FileText className="size-9 text-amber-500/70 mx-auto" />
              <h3 className="font-serif text-lg font-bold text-[#1E293B] hc:text-white">
                {dpscNotices.length === 0
                  ? lang === 'en'
                    ? 'No official notices published yet'
                    : 'এখনও কোনো সরকারি বিজ্ঞপ্তি প্রকাশিত হয়নি'
                  : lang === 'en'
                    ? 'No notices match your filter'
                    : 'কোনো বিজ্ঞপ্তি মেলেনি'}
              </h3>
              <p className="text-sm text-slate-600 hc:text-zinc-300 max-w-md mx-auto">
                {dpscNotices.length === 0
                  ? 'Official notices, circulars, and PDF documents issued from N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124 will appear here immediately.'
                  : 'Try resetting your search query or switching to All categories.'}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 6. Council Leadership & Institutional Overview */}
      <section
        id="about"
        aria-labelledby="leadership-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-16"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-amber-200/80 hc:border-amber-400">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
              {lang === 'en' ? 'Governance & Statutory Mandate' : 'প্রশাসন ও সংবিধিবদ্ধ দায়িত্ব'}
            </p>
            <h2
              id="leadership-heading"
              className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight"
            >
              {t.leadershipTitle}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
              {t.leadershipSub}
            </p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {leadershipCards.map((person) => (
            <article
              key={person.id}
              className="bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg p-6 flex flex-col sm:flex-row gap-6 items-start shadow-xs"
            >
              <div className="w-32 sm:w-36 aspect-[3/4] rounded-md overflow-hidden border border-amber-200/70 hc:border-amber-400 bg-[#FFF8EE] shrink-0">
                {person.photo ? (
                  <img
                    src={person.photo}
                    alt={`${person.name}, ${person.office}`}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-b from-[#FFF3E0] to-amber-100/70">
                    <UserCheck className="size-8 text-[#E65100]" />
                    <span className="mt-2 text-xs font-semibold text-[#1E293B]">
                      {person.role}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between h-full">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
                    {person.role}
                  </p>
                  <h3 className="mt-1 font-serif text-xl font-bold text-[#1E293B] hc:text-white leading-snug">
                    {person.name}
                  </h3>
                  <p className="text-xs text-slate-500 hc:text-zinc-400 mt-0.5">{person.office}</p>
                  <hr className="my-3.5 border-amber-100 hc:border-zinc-800" />
                  <blockquote className="text-sm text-slate-700 hc:text-zinc-200 leading-relaxed font-serif italic">
                    “{person.message}”
                  </blockquote>
                </div>

                {person.id === 'chairman' && isAppointmentEnabled && (
                  <div className="mt-4 pt-3 border-t border-amber-100 hc:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => openServiceModal('appointment')}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#E65100] hover:bg-[#BF360C] text-white hc:bg-amber-400 hc:text-black text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Calendar className="size-3.5" aria-hidden="true" />
                      <span>
                        {lang === 'en'
                          ? 'Request Appointment with Chairman Sir'
                          : 'সভাপতির সাথে সাক্ষাতের আবেদন'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>

        {/* Statutory Mandate Card */}
        <div className="mt-8 bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg p-6 sm:p-8 shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-3.5">
              <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1E293B] hc:text-white">
                {t.aboutTitle}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-700 hc:text-zinc-200 leading-relaxed max-w-prose">
                {t.aboutBody1}
              </p>
              <p className="text-sm sm:text-[15px] text-slate-700 hc:text-zinc-200 leading-relaxed max-w-prose">
                {t.aboutBody2}
              </p>
            </div>

            <div className="lg:col-span-5 lg:border-l lg:border-amber-100 hc:lg:border-zinc-800 lg:pl-8 space-y-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E65100] hc:text-amber-300">
                  <MapPin className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {lang === 'en'
                      ? 'Administrative Jurisdiction (4 Sub-Divisions)'
                      : 'প্রশাসনিক আওতাভুক্ত ৪টি মহকুমা'}
                  </span>
                </div>
                <p className="mt-2 text-sm text-[#1E293B] hc:text-zinc-100 leading-relaxed">
                  Barasat · Barrackpore · Basirhat · Bongaon
                </p>
              </div>

              <div className="pt-4 border-t border-amber-100 hc:border-zinc-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E65100] hc:text-amber-300">
                  <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {lang === 'en'
                      ? 'Core Statutory Responsibilities'
                      : 'মূল সংবিধিবদ্ধ কার্যাবলী'}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-700 hc:text-zinc-200">
                  <li>• Appointment, confirmation &amp; transfer of Primary Teachers</li>
                  <li>• Timely salary, ROPA fixation, GPF &amp; e-Pension disbursement</li>
                  <li>• Free textbooks, uniform grants &amp; PM POSHAN oversight</li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => openServiceModal('circles')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-[#E65100] text-[#E65100] hover:bg-[#E65100] hover:text-white hc:border-amber-400 hc:text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>
                  {lang === 'en'
                    ? 'Explore All 57 Official Circles (CLRC)'
                    : 'চক্র কার্যালয়ের (CLRC) ডিরেক্টরি দেখুন'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Official Services & Public Works (7 Interactive Modules) */}
      <section
        id="services"
        aria-labelledby="services-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-16"
      >
        <div className="pb-6 border-b border-amber-200/80 hc:border-amber-400">
          <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
            {lang === 'en' ? 'Citizen & Educator e-Services' : 'নাগরিক ও শিক্ষক ই-পরিষেবা'}
          </p>
          <h2
            id="services-heading"
            className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight"
          >
            {t.servicesTitle}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
            {t.servicesSub}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {serviceModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => openServiceModal(mod.id)}
                className="group text-left bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg p-6 hover:border-[#E65100] hover:shadow-md transition-all duration-150 flex flex-col justify-between cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="size-11 rounded-md bg-[#FFF3E0] text-[#E65100] group-hover:bg-[#E65100] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <ArrowRight
                      className="size-4 text-slate-400 group-hover:text-[#E65100] transition-colors shrink-0 mt-1"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[#1E293B] group-hover:text-[#E65100] hc:text-white transition-colors leading-snug">
                    {lang === 'bn' ? mod.titleBn : mod.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 hc:text-zinc-300 leading-relaxed">
                    {mod.desc}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-amber-100 hc:border-zinc-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 hc:text-amber-200/90 font-medium">{mod.meta}</span>
                  <span className="font-semibold text-[#E65100] hc:text-amber-300 whitespace-nowrap">
                    {lang === 'en' ? 'Open Module' : 'বিস্তারিত'}
                  </span>
                </div>
              </button>
            );
          })}

          {/* Featured Archive Card: 42nd Annual Sports 2026 */}
          <button
            type="button"
            onClick={() => onNavigate('sports-2026')}
            className="group text-left bg-[#1E293B] text-white border border-[#E65100]/60 rounded-lg p-6 hover:border-[#FFA000] hover:shadow-md transition-all duration-150 flex flex-col justify-between cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-4">
                <div className="size-11 rounded-md bg-[#E65100] text-white flex items-center justify-center shrink-0">
                  <Trophy className="size-5" aria-hidden="true" />
                </div>
                <ArrowRight
                  className="size-4 text-amber-300 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1"
                  aria-hidden="true"
                />
              </div>
              <h3 className="mt-4 font-serif text-lg font-bold text-white leading-snug">
                {lang === 'bn' ? '৪২তম বার্ষিক ক্রীড়া ২০২৬' : '42nd Annual Sports 2026'}
              </h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Meet concluded. View official final results, championship medal tally, and download or verify digital certificates.
              </p>
            </div>
            <div className="mt-5 pt-3.5 border-t border-white/15 flex items-center justify-between text-xs">
              <span className="text-amber-200 font-mono tabular-nums">
                {publishedResults.length} Results · Concluded
              </span>
              <span className="font-semibold text-[#FFA000] whitespace-nowrap">
                {lang === 'en' ? 'Open Sports Hub' : 'দেখুন'}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* 7B. Official Photo Gallery Section */}
      <section
        id="gallery"
        aria-labelledby="gallery-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-16"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-amber-200/80 hc:border-amber-400">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
              {lang === 'en' ? 'District Archives & Events' : 'জেলার স্মৃতি ও অনুষ্ঠান'}
            </p>
            <h2
              id="gallery-heading"
              className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight"
            >
              {lang === 'en' ? 'Official Photo Gallery' : 'অফিসিয়াল ফটো গ্যালারি'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
              {lang === 'en'
                ? 'Highlights of academic programs, textbook distribution, primary school initiatives, and district events across North 24 Parganas.'
                : 'উত্তর ২৪ পরগনা জুড়ে শিক্ষা কর্মসূচি, বই বিতরণ, বিদ্যালয় উদ্যোগ ও জেলা অনুষ্ঠানের চিত্র।'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openServiceModal('gallery')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#E65100] text-[#E65100] hover:bg-[#E65100] hover:text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Images className="size-3.5" aria-hidden="true" />
            <span>{lang === 'en' ? `View All (${displayGallery.length})` : `সব দেখুন (${displayGallery.length})`}</span>
          </button>
        </div>

        <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayGallery.slice(0, 6).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openServiceModal('gallery')}
              className="group text-left bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg overflow-hidden shadow-xs hover:border-[#E65100] hover:shadow-md transition-all cursor-pointer flex flex-col"
            >
              <div className="w-full overflow-hidden bg-amber-50">
                <HomeGalleryImage src={item.src} driveUrl={item.driveUrl} alt={item.title} />
              </div>
              <div className="p-4 space-y-1 flex-1">
                <p className="font-mono text-[11px] text-[#BF360C] hc:text-amber-300">
                  {item.date}
                </p>
                <h3 className="font-serif text-sm sm:text-base font-bold text-[#1E293B] hc:text-white leading-snug group-hover:text-[#E65100] transition-colors">
                  {lang === 'bn' ? item.titleBn : item.title}
                </h3>
                {item.location && (
                  <p className="text-xs text-slate-500 hc:text-zinc-400">{item.location}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 8. Official Forms & Proformas Repository */}
      <section
        id="downloads"
        aria-labelledby="downloads-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-16"
      >
        <div className="pb-6 border-b border-amber-200/80 hc:border-amber-400">
          <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
            {lang === 'en' ? 'Prescribed Application Repository' : 'অনুমোদিত আবেদনপত্র ভান্ডার'}
          </p>
          <h2
            id="downloads-heading"
            className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight"
          >
            {t.downloadsTitle}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
            {t.downloadsSub}
          </p>
        </div>

        {downloadToast && (
          <div className="mt-4 px-4 py-2.5 rounded-md bg-emerald-50 border border-emerald-300 text-xs font-semibold text-emerald-900">
            {downloadToast}
          </div>
        )}

        <div className="mt-7 bg-white hc:bg-zinc-950 border border-amber-200/80 hc:border-amber-400 rounded-lg divide-y divide-amber-100 hc:divide-zinc-800 shadow-xs">
          {displayForms.length === 0 && downloadableNoticePdfs.length === 0 && (
            <div className="px-6 py-10 text-center space-y-1.5">
              <FileText className="size-6 text-amber-700/60 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#1E293B] hc:text-white">
                {lang === 'en'
                  ? 'No official forms published yet'
                  : 'এখনও কোনো সরকারি ফর্ম প্রকাশিত হয়নি'}
              </p>
              <p className="text-xs text-slate-600 hc:text-zinc-300">
                {lang === 'en'
                  ? 'Forms uploaded by the DPSC administration will appear here automatically.'
                  : 'ডিপিএসসি প্রশাসন কর্তৃক আপলোড করা ফর্মগুলো এখানে স্বয়ংক্রিয়ভাবে দেখা যাবে।'}
              </p>
            </div>
          )}
          {displayForms.map((form) => (
            <div
              key={form.id}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FFFBF5] hc:hover:bg-zinc-900/60 transition-colors"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="size-9 rounded-md bg-[#FFF3E0] text-[#E65100] flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-[#BF360C] tabular-nums">
                      {form.formCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{form.department}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Updated {form.updatedOn}</span>
                    {form.fileSize && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{form.fileSize}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 text-sm sm:text-base font-semibold text-[#1E293B] hc:text-white leading-snug">
                    {lang === 'bn' ? form.titleBn || form.title : form.title}
                  </h3>
                  {form.description && (
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 hc:text-zinc-300 max-w-3xl">
                      {form.description}
                    </p>
                  )}
                </div>
              </div>

              {form.fileUrl ? (
                <a
                  href={form.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[#E65100] hover:bg-[#BF360C] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Download Form / PDF' : 'ডাউনলোড করুন'}</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    downloadPrescribedFormText(form);
                    setDownloadToast(`Downloaded ${form.formCode} checklist proforma.`);
                    window.setTimeout(() => setDownloadToast(''), 3500);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-[#E65100] text-[#E65100] hover:bg-[#E65100] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>{lang === 'en' ? 'Download Proforma' : 'ডাউনলোড করুন'}</span>
                </button>
              )}
            </div>
          ))}

          {/* Live PDF attachments from published Firestore notices */}
          {downloadableNoticePdfs.slice(0, 5).map((docItem) => (
            <div
              key={docItem.id}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#FFF8EE]/50 hover:bg-[#FFFBF5] transition-colors"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="size-9 rounded-md bg-[#1E293B] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <FileDown className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono text-xs text-[#BF360C] tabular-nums">
                    {docItem.referenceNo || 'OFFICIAL PDF'} · {formatDisplayDate(docItem.date)} · {docItem.category}
                  </p>
                  <h3 className="mt-1 text-sm sm:text-base font-semibold text-[#1E293B] hc:text-white">
                    {docItem.title}
                  </h3>
                </div>
              </div>
              <a
                href={docItem.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#1E293B] hover:bg-[#E65100] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="size-3.5" />
                <span>PDF</span>
                <ExternalLink className="size-3" />
              </a>
            </div>
          ))}
        </div>

        {/* Official Android App Compact Bar */}
        {appDownloadEnabled && appDownloadUrl && (
          <div className="mt-6 bg-white hc:bg-zinc-950 border border-amber-200/80 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-md bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <Smartphone className="size-5 text-emerald-700" />
              </div>
              <div>
                <h3 className="font-serif text-base font-bold text-[#1E293B] hc:text-white">
                  {portalConfig.appDownloadTitle || 'Official North 24 Parganas DPSC Android App'}
                </h3>
                <p className="text-xs text-slate-600 hc:text-zinc-300 mt-0.5">
                  {portalConfig.appDownloadNotes ||
                    'Install the official Android app for notices, circulars, and archived Sports 2026 results.'}
                </p>
              </div>
            </div>
            <a
              href={appDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Download className="size-3.5" />
              <span>
                Download App{portalConfig.appDownloadVersion ? ` (${portalConfig.appDownloadVersion})` : ''}
              </span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        )}
        {/* Official Facebook Page Compact Bar */}
        <div className="mt-4 bg-white hc:bg-zinc-950 border border-blue-200 hc:border-amber-400 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="size-10 rounded-md bg-[#1877F2] text-white flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="size-5 fill-current"
                aria-hidden="true"
              >
                <path d="M13.5 21v-8.1h2.72l.41-3.16H13.5V7.72c0-.91.25-1.54 1.56-1.54h1.67V3.35A22.3 22.3 0 0 0 14.3 3.2c-2.4 0-4.05 1.47-4.05 4.16v2.38H7.53v3.16h2.72V21h3.25Z" />
              </svg>
            </div>
            <div>
              <h3 className="font-serif text-base font-bold text-[#1E293B] hc:text-white">
                {lang === 'en'
                  ? 'Official Facebook Page — North 24 Parganas DPSC'
                  : 'অফিসিয়াল ফেসবুক পেজ — উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ'}
              </h3>
              <p className="text-xs text-slate-600 hc:text-zinc-300 mt-0.5">
                {lang === 'en'
                  ? 'Like and follow our official Facebook page for latest notices, circulars, and council updates.'
                  : 'সাম্প্রতিক বিজ্ঞপ্তি, সার্কুলার এবং সংসদের সমস্ত আপডেট পেতে আমাদের অফিসিয়াল ফেসবুক পেজে লাইক ও ফলো করুন।'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={OFFICIAL_FACEBOOK_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <ThumbsUp className="size-3.5" aria-hidden="true" />
              <span>{lang === 'en' ? 'Like Page' : 'পেজ লাইক করুন'}</span>
            </a>
            <a
              href={OFFICIAL_FACEBOOK_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md border border-[#1877F2] text-[#1877F2] hover:bg-blue-50 hc:border-amber-400 hc:text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <span>{lang === 'en' ? 'Visit Page' : 'পেজ দেখুন'}</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
