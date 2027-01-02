import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Images,
  Mail,
  MapPin,
  MessageSquareWarning,
  Phone,
  Printer,
  Scale,
  Search,
  Send,
  Utensils,
  X,
} from 'lucide-react';
import {
  CLRC_CIRCLES,
  GALLERY_ITEMS,
  MDM_WEEKLY_MENU,
  SUB_DIVISIONS,
  type AppointmentStatusPublic,
  type AppointmentSubmission,
  type GalleryItem,
  type GrievanceStatusPublic,
  type GrievanceSubmission,
} from '../data/dpscPortalData';
import { useFirebase } from '../context/FirebaseContext';
import { usePortalUi } from '../context/PortalUiContext';
import { getGoogleDriveImageFallbacks, isSafeHttpUrl } from '../lib/driveLink';
import type { OfficialNoticeRecord } from '../types/sports';

function ModalGalleryImage({
  item,
  className,
}: {
  item: GalleryItem;
  className: string;
}) {
  const candidates = useMemo(() => {
    const driveList = item.driveUrl ? getGoogleDriveImageFallbacks(item.driveUrl) : [];
    const merged = [item.src, ...driveList].filter(Boolean);
    return Array.from(new Set(merged));
  }, [item.src, item.driveUrl]);

  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [item.id, item.src, item.driveUrl]);

  if (failed || !candidates[idx]) {
    return (
      <div className={`${className} flex flex-col items-center justify-center bg-amber-50 text-amber-800/70 gap-1.5`}>
        <Images className="size-7" />
        <span className="text-[11px] font-medium px-3 text-center">Preview unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={candidates[idx]}
      alt={item.title}
      referrerPolicy="no-referrer"
      onError={() => {
        if (idx + 1 < candidates.length) {
          setIdx(idx + 1);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}

function formatNiceDate(isoDate?: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function NoticePreviewModal() {
  const { previewNotice, setPreviewNotice, lang } = usePortalUi();

  if (!previewNotice) return null;

  const hasPdf = Boolean(previewNotice.pdfUrl && previewNotice.pdfUrl.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notice-modal-title"
      onClick={() => setPreviewNotice(null)}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white hc:bg-zinc-950 border border-amber-200 hc:border-amber-400 rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#1E293B] text-white px-6 py-4 flex items-start justify-between gap-4 border-b-2 border-[#E65100]">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-mono text-amber-300 tracking-wide">
              {previewNotice.referenceNo || 'OFFICIAL MEMORANDUM'} · {formatNiceDate(previewNotice.date)}
            </p>
            <h2 id="notice-modal-title" className="font-serif text-lg sm:text-xl font-bold leading-snug">
              {lang === 'en' ? 'North 24 Parganas DPSC Portal — Notice' : 'উত্তর ২৪ পরগনা ডিপিএসসি — বিজ্ঞপ্তি'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setPreviewNotice(null)}
            aria-label="Close notice preview"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 hc:text-zinc-300">
            <span className="font-semibold text-[#BF360C] hc:text-amber-300">
              {previewNotice.category}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {lang === 'en' ? 'Issued' : 'প্রকাশের তারিখ'}: {formatNiceDate(previewNotice.date)}
            </span>
            {previewNotice.isPinned && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-[#E65100]">[PINNED]</span>
              </>
            )}
          </div>

          <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1E293B] hc:text-white leading-snug">
            {previewNotice.title}
          </h3>

          {previewNotice.description ? (
            <p className="text-sm sm:text-base text-slate-700 hc:text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {previewNotice.description}
            </p>
          ) : (
            <p className="text-sm text-slate-600 hc:text-zinc-300">
              {lang === 'en'
                ? 'Official notice issued by the Office of the District Primary School Council, North 24 Parganas, N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124.'
                : 'এন/৭, কে.কে. মিত্র রোড, চাঁপাডালি, বনমালীপুর, বারাসাত, কলকাতা, পশ্চিমবঙ্গ ৭০০১২৪ থেকে উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ কর্তৃক প্রকাশিত সরকারি বিজ্ঞপ্তি।'}
            </p>
          )}

          <div className="pt-4 border-t border-amber-100 hc:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {hasPdf && (
                <>
                  <a
                    href={previewNotice.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#E65100] hover:bg-[#BF360C] text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    <ExternalLink className="size-4" />
                    {lang === 'en' ? 'Open Attached PDF' : 'পিডিএফ খুলুন'}
                  </a>
                  <a
                    href={previewNotice.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#E65100] text-[#E65100] hover:bg-[#FFF3E0] text-xs sm:text-sm font-semibold transition-colors"
                  >
                    <Download className="size-4" />
                    {lang === 'en' ? 'Download' : 'ডাউনলোড'}
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Printer className="size-4" />
                {lang === 'en' ? 'Print' : 'প্রিন্ট'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPreviewNotice(null)}
              className="px-4 py-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {lang === 'en' ? 'Close' : 'বন্ধ করুন'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function downloadSlipText(title: string, lines: string[], filename: string) {
  const blob = new Blob([`${title}\n${'='.repeat(56)}\n\n${lines.join('\n')}\n`], {
    type: 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ServiceModalHub({ onNotify }: { onNotify: (msg: string) => void }) {
  const { portalDetails, galleryPhotos } = useFirebase();
  const isAppointmentEnabled = portalDetails.chairmanAppointmentEnabled !== false;
  const isGrievanceEnabled = portalDetails.grievanceEnabled !== false;
  const displayGallery: GalleryItem[] = useMemo(() => {
    if (galleryPhotos.length > 0) {
      return galleryPhotos.map((p) => ({
        id: p.id,
        src: p.imageUrl,
        driveUrl: p.driveUrl,
        title: p.title,
        titleBn: p.titleBn || p.title,
        date: p.date || '',
        location: p.location || 'North 24 Parganas',
        caption: p.caption || '',
      }));
    }
    return GALLERY_ITEMS;
  }, [galleryPhotos]);
  const {
    activeServiceModal,
    closeServiceModal,
    lang,
    grievances,
    addGrievance,
    lookupGrievanceStatus,
    appointments,
    addAppointment,
    lookupAppointmentStatus,
  } = usePortalUi();

  // Circles directory state
  const [circleSubDiv, setCircleSubDiv] = useState<string>('All');
  const [circleQuery, setCircleQuery] = useState('');

  // Teachers portal tab
  const [teacherTab, setTeacherTab] = useState<'salary' | 'gpf' | 'leave'>('salary');

  // Gallery lightbox
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Appointment form + tracker
  const [aptTab, setAptTab] = useState<'book' | 'track'>('book');
  const [aptTrackQuery, setAptTrackQuery] = useState('');
  const [aptSaving, setAptSaving] = useState(false);
  const [aptLookupBusy, setAptLookupBusy] = useState(false);
  const [aptLookupResult, setAptLookupResult] = useState<AppointmentStatusPublic | null | undefined>(undefined);
  const [lastApt, setLastApt] = useState<AppointmentSubmission | null>(null);
  const [aptForm, setAptForm] = useState({
    applicantName: '',
    designation: 'Assistant Teacher',
    schoolOrOrg: '',
    circle: 'BARASAT',
    phone: '',
    preferredDate: '',
    purpose: 'Service / Transfer Representation',
    details: '',
  });

  // Grievance form + tracker
  const [grvTab, setGrvTab] = useState<'lodge' | 'track'>('lodge');
  const [grvTrackQuery, setGrvTrackQuery] = useState('');
  const [grvSaving, setGrvSaving] = useState(false);
  const [grvLookupBusy, setGrvLookupBusy] = useState(false);
  const [grvLookupResult, setGrvLookupResult] = useState<GrievanceStatusPublic | null | undefined>(undefined);
  const [lastGrv, setLastGrv] = useState<GrievanceSubmission | null>(null);
  const [grvForm, setGrvForm] = useState({
    applicantName: '',
    designation: 'Primary Teacher',
    phone: '',
    email: '',
    subDivision: 'Barasat',
    circle: 'BARASAT',
    category: 'Salary / Arrear / i-OSMS',
    subject: '',
    description: '',
  });

  const subDivisionCounts = useMemo(() => {
    const counts: Record<string, number> = { All: CLRC_CIRCLES.length };
    for (const c of CLRC_CIRCLES) {
      counts[c.subDivision] = (counts[c.subDivision] || 0) + 1;
    }
    return counts;
  }, []);

  const filteredCircles = useMemo(() => {
    const q = circleQuery.trim().toLowerCase();
    return CLRC_CIRCLES.filter((c) => {
      if (circleSubDiv !== 'All' && c.subDivision !== circleSubDiv) return false;
      if (q) {
        const hay = `${c.name} ${c.circleCode} ${c.subDivision} ${c.address ?? ''} ${c.siDesignation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [circleSubDiv, circleQuery]);

  useEffect(() => {
    if (activeServiceModal === 'appointment' && !isAppointmentEnabled) {
      setAptTab('track');
    }
    if (activeServiceModal === 'grievance' && !isGrievanceEnabled) {
      setGrvTab('track');
    }
  }, [activeServiceModal, isAppointmentEnabled, isGrievanceEnabled]);

  useEffect(() => {
    if (lightboxIdx !== null && lightboxIdx >= displayGallery.length) {
      setLightboxIdx(null);
    }
  }, [lightboxIdx, displayGallery.length]);

  if (!activeServiceModal) return null;

  const modalTitle: Record<Exclude<typeof activeServiceModal, null>, { en: string; bn: string }> = {
    appointment: {
      en: "Appointment with Hon'ble Chairman",
      bn: 'মাননীয় সভাপতির সাথে সাক্ষাতের আবেদন',
    },
    circles: {
      en: 'Circle Offices Directory (CLRC)',
      bn: 'চক্র কার্যালয় ডিরেক্টরি (CLRC)',
    },
    teachers: {
      en: "Teachers' Portal & Salary / PF Info",
      bn: 'শিক্ষক পোর্টাল ও বেতন / জিপিএফ তথ্য',
    },
    mdm: {
      en: 'Mid-Day Meal (PM POSHAN) Monitoring',
      bn: 'মিড-ডে মিল (পিএম পোষণ) তদারকি',
    },
    grievance: {
      en: 'Online Grievance Redressal Desk',
      bn: 'অনলাইন অভিযোগ নিষ্পত্তি কেন্দ্র',
    },
    rti: {
      en: 'RTI Disclosure (Section 4(1)(b))',
      bn: 'তথ্য জানার অধিকার (RTI) প্রকাশনা',
    },
    gallery: {
      en: 'Photo Gallery & District Initiatives',
      bn: 'ফটো গ্যালারি ও জেলার উদ্যোগ',
    },
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAppointmentEnabled) {
      onNotify(
        lang === 'en'
          ? 'Online Chairman appointment booking is currently disabled by the administration.'
          : 'প্রশাসনের নির্দেশে অনলাইন সাক্ষাৎ বুকিং বর্তমানে বন্ধ রয়েছে।'
      );
      return;
    }
    if (!aptForm.applicantName.trim() || !aptForm.phone.trim() || aptSaving) return;
    setAptSaving(true);
    try {
      const saved = await addAppointment(aptForm);
      setLastApt(saved);
      setAptForm((prev) => ({
        ...prev,
        applicantName: '',
        schoolOrOrg: '',
        phone: '',
        preferredDate: '',
        details: '',
      }));
      onNotify(`Appointment request ${saved.refId} submitted to Chairman's Office.`);
    } catch {
      onNotify('Could not submit appointment request right now. Please try again.');
    } finally {
      setAptSaving(false);
    }
  };

  const handleLookupAppointment = async () => {
    const q = aptTrackQuery.trim();
    if (!q) return;
    setAptLookupBusy(true);
    try {
      const res = await lookupAppointmentStatus(q);
      setAptLookupResult(res);
    } finally {
      setAptLookupBusy(false);
    }
  };

  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGrievanceEnabled) {
      onNotify(
        lang === 'en'
          ? 'Online grievance submission is currently disabled by the administration.'
          : 'প্রশাসনের নির্দেশে অনলাইন অভিযোগ জমা বর্তমানে বন্ধ রয়েছে।'
      );
      return;
    }
    if (!grvForm.applicantName.trim() || !grvForm.subject.trim() || !grvForm.phone.trim() || grvSaving) return;
    setGrvSaving(true);
    try {
      const saved = await addGrievance(grvForm);
      setLastGrv(saved);
      setGrvForm((prev) => ({ ...prev, applicantName: '', phone: '', email: '', subject: '', description: '' }));
      onNotify(`Grievance registered with Tracking ID ${saved.trackingId}.`);
    } catch {
      onNotify('Could not submit grievance right now. Please try again.');
    } finally {
      setGrvSaving(false);
    }
  };

  const handleLookupGrievance = async () => {
    const q = grvTrackQuery.trim();
    if (!q) return;
    setGrvLookupBusy(true);
    try {
      const res = await lookupGrievanceStatus(q);
      setGrvLookupResult(res);
    } finally {
      setGrvLookupBusy(false);
    }
  };

  const matchedAppointments = appointments.filter((a) =>
    aptTrackQuery.trim()
      ? `${a.refId} ${a.phone} ${a.applicantName}`.toLowerCase().includes(aptTrackQuery.trim().toLowerCase())
      : true
  );

  const matchedGrievances = grievances.filter((g) =>
    grvTrackQuery.trim()
      ? `${g.trackingId} ${g.phone} ${g.applicantName}`.toLowerCase().includes(grvTrackQuery.trim().toLowerCase())
      : true
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-heading"
      onClick={closeServiceModal}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden bg-[#FFFBF5] hc:bg-zinc-950 border border-amber-200 hc:border-amber-400 rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-[#1E293B] text-white px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b-2 border-[#E65100] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-md bg-[#E65100] flex items-center justify-center shrink-0">
              {activeServiceModal === 'appointment' && <Calendar className="size-4" />}
              {activeServiceModal === 'circles' && <Building2 className="size-4" />}
              {activeServiceModal === 'teachers' && <GraduationCap className="size-4" />}
              {activeServiceModal === 'mdm' && <Utensils className="size-4" />}
              {activeServiceModal === 'grievance' && <MessageSquareWarning className="size-4" />}
              {activeServiceModal === 'rti' && <Scale className="size-4" />}
              {activeServiceModal === 'gallery' && <Images className="size-4" />}
            </div>
            <h2 id="service-modal-heading" className="font-serif text-lg sm:text-xl font-bold truncate">
              {modalTitle[activeServiceModal][lang]}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setLightboxIdx(null);
              closeServiceModal();
            }}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {/* 1. APPOINTMENT WITH CHAIRMAN */}
          {activeServiceModal === 'appointment' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 border-b border-amber-200 pb-3">
                <button
                  type="button"
                  onClick={() => setAptTab('book')}
                  className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
                    aptTab === 'book'
                      ? 'bg-[#E65100] text-white'
                      : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                  }`}
                >
                  {lang === 'en' ? 'Request Appointment' : 'সাক্ষাতের আবেদন'}
                </button>
                <button
                  type="button"
                  onClick={() => setAptTab('track')}
                  className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
                    aptTab === 'track'
                      ? 'bg-[#E65100] text-white'
                      : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                  }`}
                >
                  {lang === 'en' ? `Track Status (${appointments.length})` : `স্ট্যাটাস ট্র্যাক (${appointments.length})`}
                </button>
              </div>

              {aptTab === 'book' ? (
                !isAppointmentEnabled ? (
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-6 text-center space-y-3">
                    <div className="size-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                      <AlertCircle className="size-5" />
                    </div>
                    <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                      {lang === 'en'
                        ? 'Chairman Appointment Booking Temporarily Closed'
                        : 'সভাপতির সাক্ষাতের অনলাইন আবেদন সাময়িকভাবে বন্ধ'}
                    </h3>
                    <p className="text-sm text-slate-700 max-w-lg mx-auto leading-relaxed">
                      {lang === 'en'
                        ? 'New online appointment requests are currently disabled by the DPSC Administration. Applicants who have already submitted a request can still check their status using their Reference ID.'
                        : 'ডিপিএসসি প্রশাসনের নির্দেশে নতুন অনলাইন সাক্ষাৎ আবেদন বর্তমানে বন্ধ আছে। যাঁরা আগে আবেদন করেছেন তাঁরা রেফারেন্স আইডি দিয়ে স্ট্যাটাস দেখতে পারবেন।'}
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setAptTab('track')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1E293B] hover:bg-[#E65100] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        <Search className="size-4" />
                        {lang === 'en' ? 'Track Existing Appointment' : 'পূর্ববর্তী আবেদনের স্ট্যাটাস দেখুন'}
                      </button>
                    </div>
                  </div>
                ) : (
                <div className="space-y-4">
                  {lastApt && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="size-5 text-emerald-700 shrink-0 mt-0.5" />
                        <div className="text-sm text-emerald-950">
                          <p className="font-bold">Appointment Request Submitted — {lastApt.refId}</p>
                          <p className="text-xs text-emerald-800 mt-0.5">
                            Chamber: N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124 · Keep this Reference ID for status verification.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadSlipText(
                            'CHAIRMAN APPOINTMENT ACKNOWLEDGEMENT SLIP — N24P DPSC',
                            [
                              `Reference ID   : ${lastApt.refId}`,
                              `Applicant      : ${lastApt.applicantName} (${lastApt.designation})`,
                              `School / Org   : ${lastApt.schoolOrOrg}`,
                              `CLRC Circle    : ${lastApt.circle}`,
                              `Mobile         : ${lastApt.phone}`,
                              `Preferred Date : ${lastApt.preferredDate || 'To be allotted'}`,
                              `Purpose        : ${lastApt.purpose}`,
                              `Status         : ${lastApt.status}`,
                              `Venue          : Chamber of Hon'ble Chairman, N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124`,
                            ],
                            `${lastApt.refId}.txt`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="size-3.5" />
                        Download Slip
                      </button>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleBookAppointment(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white border border-amber-200/80 rounded-lg p-5">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={aptForm.applicantName}
                        onChange={(e) => setAptForm({ ...aptForm, applicantName: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                        placeholder="Enter applicant name"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Designation</label>
                      <select
                        value={aptForm.designation}
                        onChange={(e) => setAptForm({ ...aptForm, designation: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none bg-white"
                      >
                        <option>Assistant Teacher</option>
                        <option>Head Teacher / TIC</option>
                        <option>Guardian / Citizen</option>
                        <option>School Committee Member</option>
                        <option>Retired Teacher / Pensioner</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">School / Organization</label>
                      <input
                        type="text"
                        value={aptForm.schoolOrOrg}
                        onChange={(e) => setAptForm({ ...aptForm, schoolOrOrg: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                        placeholder="Primary School name"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">CLRC Circle</label>
                      <select
                        value={aptForm.circle}
                        onChange={(e) => setAptForm({ ...aptForm, circle: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none bg-white"
                      >
                        {CLRC_CIRCLES.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.subDivision})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Mobile Number *</label>
                      <input
                        type="tel"
                        required
                        value={aptForm.phone}
                        onChange={(e) => setAptForm({ ...aptForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                        placeholder="10-digit mobile number"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Preferred Date</label>
                      <input
                        type="date"
                        value={aptForm.preferredDate}
                        onChange={(e) => setAptForm({ ...aptForm, preferredDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Purpose of Visit</label>
                      <input
                        type="text"
                        value={aptForm.purpose}
                        onChange={(e) => setAptForm({ ...aptForm, purpose: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Brief Details</label>
                      <textarea
                        rows={3}
                        value={aptForm.details}
                        onChange={(e) => setAptForm({ ...aptForm, details: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                        placeholder="Briefly state the matter for the meeting..."
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                      <p className="text-xs text-slate-500">
                        Visiting Hours: {portalDetails.visitingHours}
                      </p>
                      <button
                        type="submit"
                        disabled={aptSaving}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-[#E65100] hover:bg-[#BF360C] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer shrink-0"
                      >
                        <Send className="size-4" />
                        {aptSaving ? 'Submitting…' : 'Submit Request'}
                      </button>
                    </div>
                  </form>
                </div>
                )
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={aptTrackQuery}
                        onChange={(e) => setAptTrackQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleLookupAppointment();
                        }}
                        placeholder="Enter Reference ID (e.g. N24P-APT-2026-12345)..."
                        className="w-full pl-9 pr-3 py-2.5 rounded-md border border-slate-300 bg-white text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={aptLookupBusy || !aptTrackQuery.trim()}
                      onClick={() => void handleLookupAppointment()}
                      className="px-4 py-2.5 rounded-md bg-[#1E293B] hover:bg-[#E65100] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {aptLookupBusy ? 'Checking…' : 'Check Live Status'}
                    </button>
                  </div>

                  {aptLookupResult !== undefined && (
                    aptLookupResult ? (
                      <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-4 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#BF360C]">{aptLookupResult.refId}</span>
                          <span className="text-xs font-bold text-emerald-800">{aptLookupResult.status}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#1E293B]">{aptLookupResult.purpose}</p>
                        <p className="text-xs text-slate-600">
                          Circle: {aptLookupResult.circle} · Submitted {formatNiceDate(aptLookupResult.submittedAt)}
                        </p>
                        {aptLookupResult.allottedDate && (
                          <p className="text-xs font-bold text-emerald-900 pt-1">
                            Allotted Slot: {aptLookupResult.allottedDate}
                          </p>
                        )}
                        {aptLookupResult.adminRemarks && (
                          <p className="text-xs text-slate-700 pt-0.5">{aptLookupResult.adminRemarks}</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                        No live appointment record found for that Reference ID. Verify the full ID (format: N24P-APT-YYYY-XXXXX).
                      </p>
                    )
                  )}

                  {matchedAppointments.length === 0 ? (
                    <p className="text-sm text-slate-600 text-center py-8 bg-white border border-amber-200 rounded-lg">
                      Enter your Reference ID above to check live status from any device.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {matchedAppointments.map((a) => (
                        <div key={a.id} className="bg-white border border-amber-200 rounded-lg p-4 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#BF360C]">{a.refId}</span>
                            <span className="text-xs font-semibold text-amber-700">{a.status}</span>
                          </div>
                          <p className="text-sm font-bold text-[#1E293B]">
                            {a.applicantName} · {a.designation}
                          </p>
                          <p className="text-xs text-slate-600">
                            {a.purpose} · {a.circle} · Submitted {formatNiceDate(a.submittedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. CLRC CIRCLE DIRECTORY */}
          {activeServiceModal === 'circles' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={circleQuery}
                    onChange={(e) => setCircleQuery(e.target.value)}
                    placeholder="Search Circle name, code, sub-division, or SI office..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-md border border-slate-300 bg-white text-sm focus:border-[#E65100] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {SUB_DIVISIONS.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setCircleSubDiv(sub)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      circleSubDiv === sub
                        ? 'bg-[#E65100] text-white'
                        : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                    }`}
                  >
                    {sub} ({subDivisionCounts[sub] ?? 0})
                  </button>
                ))}
              </div>

              {filteredCircles.length === 0 ? (
                <p className="text-sm text-slate-600 text-center py-8 bg-white border border-amber-200 rounded-lg">
                  {lang === 'en'
                    ? 'No matching circles found for the current search.'
                    : 'এই অনুসন্ধানের সাথে মিলে এমন কোনো চক্র পাওয়া যায়নি।'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredCircles.map((circle) => (
                    <article
                      key={circle.id}
                      className="bg-white border border-amber-200/80 rounded-lg p-4 space-y-1.5 hover:border-[#E65100] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-[11px] font-semibold text-[#BF360C]">
                            {circle.circleCode} · {circle.subDivision}
                          </p>
                          <h3 className="font-serif text-base font-bold text-[#1E293B] mt-0.5">
                            {circle.name}
                          </h3>
                        </div>
                        {typeof circle.schoolsCount === 'number' && (
                          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                            {circle.schoolsCount} schools
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-700">{circle.siDesignation}</p>
                      {circle.address && (
                        <p className="text-xs text-slate-600 flex items-start gap-1.5">
                          <MapPin className="size-3.5 text-[#E65100] shrink-0 mt-0.5" />
                          <span>{circle.address}</span>
                        </p>
                      )}
                      {(circle.phone || circle.email) && (
                        <div className="pt-2 border-t border-amber-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          {circle.phone && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Phone className="size-3 text-[#E65100]" />
                              {circle.phone}
                            </span>
                          )}
                          {circle.email && (
                            <span className="inline-flex items-center gap-1 break-all">
                              <Mail className="size-3 text-[#E65100]" />
                              {circle.email}
                            </span>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. TEACHERS' PORTAL */}
          {activeServiceModal === 'teachers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 border-b border-amber-200 pb-3">
                {[
                  { id: 'salary' as const, label: 'Salary & i-OSMS' },
                  { id: 'gpf' as const, label: 'GPF & e-Pension' },
                  { id: 'leave' as const, label: 'Leave & Transfer Rules' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTeacherTab(t.id)}
                    className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
                      teacherTab === t.id
                        ? 'bg-[#E65100] text-white'
                        : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {teacherTab === 'salary' && (
                <div className="bg-white border border-amber-200/80 rounded-lg p-5 space-y-3 text-sm text-slate-700 leading-relaxed">
                  <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                    Salary Requisition &amp; i-OSMS Guidelines
                  </h3>
                  <ul className="space-y-2 list-disc pl-5">
                    <li>Monthly salary bills are processed electronically via the <strong>i-OSMS &amp; WB IFMS</strong> treasury gateway based on CLRC approval.</li>
                    <li>ROPA-2019 Pay Fixation statements and annual July increment memos must be endorsed by the concerned SI of Schools.</li>
                    <li>For arrear claims or non-credit of salary, submit a copy of the bank passbook, Employee Code, and CLRC forwarding note to the Accounts Cell.</li>
                  </ul>
                </div>
              )}

              {teacherTab === 'gpf' && (
                <div className="bg-white border border-amber-200/80 rounded-lg p-5 space-y-3 text-sm text-slate-700 leading-relaxed">
                  <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                    GPF Statements &amp; e-Pension Helpdesk
                  </h3>
                  <ul className="space-y-2 list-disc pl-5">
                    <li>Retiring teachers are advised to initiate <strong>e-Pension</strong> bundles at least 12 months prior to superannuation.</li>
                    <li>Keep original Service Book, ROPA 1998/2009/2019 option sheets, nominee declarations, and LPC verified by the SI of Schools.</li>
                    <li><strong>Dedicated Helpdesk:</strong> Tuesdays &amp; Thursdays, 11:30 AM – 4:00 PM at Room No. 108, N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124.</li>
                  </ul>
                </div>
              )}

              {teacherTab === 'leave' && (
                <div className="bg-white border border-amber-200/80 rounded-lg p-5 space-y-3 text-sm text-slate-700 leading-relaxed">
                  <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                    Leave &amp; Transfer Governance
                  </h3>
                  <ul className="space-y-2 list-disc pl-5">
                    <li>Medical, Commuted, Maternity, and Child Care Leave applications must use proforma <strong>DPSC-FRM-01</strong> forwarded by Head Teacher &amp; SI.</li>
                    <li>General &amp; Mutual transfer applications are coordinated under WB Primary Education Transfer Rules alongside PTR verification (<strong>DPSC-FRM-03</strong>).</li>
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 4. MID-DAY MEAL (PM POSHAN) */}
          {activeServiceModal === 'mdm' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Standardized weekly nutrition menu and kitchen hygiene guidelines monitored daily across primary schools under North 24 Parganas DPSC.
              </p>
              <div className="bg-white border border-amber-200/80 rounded-lg overflow-hidden divide-y divide-amber-100">
                {MDM_WEEKLY_MENU.map((row) => (
                  <div key={row.day} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6">
                    <span className="font-mono text-xs font-bold text-[#BF360C] w-28 shrink-0">
                      {row.day}
                    </span>
                    <span className="text-sm text-slate-700">{row.menu}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-600">
                Ensure daily AMS meal reporting, clean drinking water, covered fortified rice storage, and tasting register verification before serving.
              </p>
            </div>
          )}

          {/* 5. ONLINE GRIEVANCE REDRESSAL */}
          {activeServiceModal === 'grievance' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 border-b border-amber-200 pb-3">
                <button
                  type="button"
                  onClick={() => setGrvTab('lodge')}
                  className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
                    grvTab === 'lodge'
                      ? 'bg-[#E65100] text-white'
                      : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                  }`}
                >
                  Lodge Grievance
                </button>
                <button
                  type="button"
                  onClick={() => setGrvTab('track')}
                  className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
                    grvTab === 'track'
                      ? 'bg-[#E65100] text-white'
                      : 'bg-white border border-amber-200 text-slate-700 hover:bg-[#FFF3E0]'
                  }`}
                >
                  Track Grievance ({grievances.length})
                </button>
              </div>

              {grvTab === 'lodge' ? (
                !isGrievanceEnabled ? (
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-6 text-center space-y-3">
                    <div className="size-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                      <AlertCircle className="size-5" />
                    </div>
                    <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                      {lang === 'en'
                        ? 'Online Grievance Submissions Temporarily Closed'
                        : 'অনলাইন অভিযোগ জমা সাময়িকভাবে বন্ধ রয়েছে'}
                    </h3>
                    <p className="text-sm text-slate-700 max-w-lg mx-auto leading-relaxed">
                      {lang === 'en'
                        ? 'New grievance submissions are currently disabled by the DPSC Administration. Applicants who have already submitted a grievance can still check their live status and read official replies using their Tracking ID.'
                        : 'ডিপিএসসি প্রশাসনের নির্দেশে নতুন অনলাইন অভিযোগ জমা বর্তমানে বন্ধ আছে। যাঁরা আগে অভিযোগ জানিয়েছেন তাঁরা ট্র্যাকিং আইডি দিয়ে স্ট্যাটাস ও সরকারি উত্তর দেখতে পারবেন।'}
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setGrvTab('track')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1E293B] hover:bg-[#E65100] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        <Search className="size-4" />
                        {lang === 'en' ? 'Track Existing Grievance' : 'পূর্ববর্তী অভিযোগের স্ট্যাটাস দেখুন'}
                      </button>
                    </div>
                  </div>
                ) : (
                <div className="space-y-4">
                  {lastGrv && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-4 flex items-start gap-2.5">
                      <CheckCircle2 className="size-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="text-sm text-emerald-950">
                        <p className="font-bold">Grievance Registered — {lastGrv.trackingId}</p>
                        <p className="text-xs text-emerald-800 mt-0.5">
                          Target Disposal SLA: 15 working days. Keep this tracking ID to check updates and official replies.
                        </p>
                      </div>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSubmitGrievance(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white border border-amber-200/80 rounded-lg p-5">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Applicant Name *</label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={grvForm.applicantName}
                        onChange={(e) => setGrvForm({ ...grvForm, applicantName: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Mobile Number *</label>
                      <input
                        type="tel"
                        required
                        maxLength={24}
                        value={grvForm.phone}
                        onChange={(e) => setGrvForm({ ...grvForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Email Address (optional, for reply)</label>
                      <input
                        type="email"
                        maxLength={160}
                        value={grvForm.email}
                        onChange={(e) => setGrvForm({ ...grvForm, email: e.target.value })}
                        placeholder="you@example.com"
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Sub-Division</label>
                      <select
                        value={grvForm.subDivision}
                        onChange={(e) => {
                          const nextSub = e.target.value;
                          const firstCircle =
                            CLRC_CIRCLES.find((c) => c.subDivision === nextSub)?.name || '';
                          setGrvForm({ ...grvForm, subDivision: nextSub, circle: firstCircle });
                        }}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm bg-white focus:border-[#E65100] focus:outline-none"
                      >
                        {SUB_DIVISIONS.filter((s) => s !== 'All').map((sub) => (
                          <option key={sub}>{sub}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Category</label>
                      <select
                        value={grvForm.category}
                        onChange={(e) => setGrvForm({ ...grvForm, category: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm bg-white focus:border-[#E65100] focus:outline-none"
                      >
                        <option>Salary / Arrear / i-OSMS</option>
                        <option>GPF / e-Pension</option>
                        <option>Transfer &amp; Posting</option>
                        <option>PM POSHAN / Mid-Day Meal</option>
                        <option>School Infrastructure</option>
                        <option>General Service Matter</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Subject *</label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={grvForm.subject}
                        onChange={(e) => setGrvForm({ ...grvForm, subject: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                        placeholder="Short subject line of your grievance"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Detailed Description</label>
                      <textarea
                        rows={3}
                        maxLength={1200}
                        value={grvForm.description}
                        onChange={(e) => setGrvForm({ ...grvForm, description: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end pt-1">
                      <button
                        type="submit"
                        disabled={grvSaving}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E65100] hover:bg-[#BF360C] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                      >
                        <Send className="size-4" />
                        {grvSaving ? 'Submitting…' : 'Submit Grievance'}
                      </button>
                    </div>
                  </form>
                </div>
                )
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={grvTrackQuery}
                        onChange={(e) => setGrvTrackQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleLookupGrievance();
                        }}
                        placeholder="Enter Tracking ID (e.g. N24P-GRV-2026-12345)..."
                        className="w-full pl-9 pr-3 py-2.5 rounded-md border border-slate-300 bg-white text-sm focus:border-[#E65100] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={grvLookupBusy || !grvTrackQuery.trim()}
                      onClick={() => void handleLookupGrievance()}
                      className="px-4 py-2.5 rounded-md bg-[#1E293B] hover:bg-[#E65100] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {grvLookupBusy ? 'Checking…' : 'Check Live Status'}
                    </button>
                  </div>

                  {grvLookupResult !== undefined && (
                    grvLookupResult ? (
                      <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#BF360C]">{grvLookupResult.trackingId}</span>
                          <span
                            className={`text-xs font-bold ${
                              grvLookupResult.status === 'Resolved'
                                ? 'text-emerald-800'
                                : grvLookupResult.status === 'Action Taken'
                                  ? 'text-blue-800'
                                  : grvLookupResult.status === 'Closed'
                                    ? 'text-slate-700'
                                    : 'text-amber-800'
                            }`}
                          >
                            {grvLookupResult.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {grvLookupResult.category} · {grvLookupResult.subDivision}
                          {grvLookupResult.circle ? ` · ${grvLookupResult.circle}` : ''} · Submitted {formatNiceDate(grvLookupResult.submittedAt)}
                        </p>
                        {grvLookupResult.adminRemarks ? (
                          <div className="rounded-md bg-white border border-emerald-200 p-3 space-y-1">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                              Official Reply / Action Taken
                            </p>
                            <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {grvLookupResult.adminRemarks}
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-600 italic">
                            No official reply recorded yet. Please check back later.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                        No live grievance record found for that Tracking ID. Verify the full ID (format: N24P-GRV-YYYY-XXXXX).
                      </p>
                    )
                  )}

                  {matchedGrievances.length === 0 ? (
                    <p className="text-sm text-slate-600 text-center py-8 bg-white border border-amber-200 rounded-lg">
                      Enter your Tracking ID above to check live grievance status and official replies from any device.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {matchedGrievances.map((g) => (
                        <div key={g.id} className="bg-white border border-amber-200 rounded-lg p-4 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#BF360C]">{g.trackingId}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setGrvTrackQuery(g.trackingId);
                                void (async () => {
                                  setGrvLookupBusy(true);
                                  try {
                                    const res = await lookupGrievanceStatus(g.trackingId);
                                    setGrvLookupResult(res);
                                  } finally {
                                    setGrvLookupBusy(false);
                                  }
                                })();
                              }}
                              className="text-xs font-semibold text-[#E65100] hover:underline cursor-pointer"
                            >
                              Check Live Reply
                            </button>
                          </div>
                          <p className="text-sm font-bold text-[#1E293B]">{g.subject}</p>
                          <p className="text-xs text-slate-600">
                            {g.applicantName} · {g.category} · {g.subDivision} · {formatNiceDate(g.submittedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 6. RTI DISCLOSURE */}
          {activeServiceModal === 'rti' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Statutory proactive disclosure under <strong>Section 4(1)(b) of the Right to Information Act, 2005</strong> for the North 24 Parganas District Primary School Council.
              </p>
              <div className="grid grid-cols-1 gap-4">
                {portalDetails.rtiOfficers.map((off) => (
                  <div key={off.role} className="bg-white border border-amber-200/80 rounded-lg p-4 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#E65100]">{off.role}</p>
                    <h3 className="font-serif text-base font-bold text-[#1E293B]">{off.designation}</h3>
                    <p className="text-xs text-slate-600">{off.room}</p>
                    <p className="text-xs font-mono text-slate-700 tabular-nums">Phone: {off.phone}</p>
                  </div>
                ))}
              </div>
              <div className="bg-[#FFF3E0] border border-amber-200 rounded-lg p-4 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-[#BF360C]">Application Fee Details</p>
                <p>Rs. 10/- via Court Fee Stamp, Indian Postal Order (IPO), or Cash Challan payable in favour of DPSC, North 24 Parganas. BPL applicants are exempted upon attaching a valid BPL certificate.</p>
              </div>
            </div>
          )}

          {/* 7. PHOTO GALLERY */}
          {activeServiceModal === 'gallery' && (
            <div className="space-y-4">
              {lightboxIdx !== null && displayGallery[lightboxIdx] ? (
                (() => {
                  const activeItem = displayGallery[lightboxIdx];
                  const safeDriveHref =
                    activeItem.driveUrl && isSafeHttpUrl(activeItem.driveUrl)
                      ? activeItem.driveUrl
                      : '';
                  return (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setLightboxIdx(null)}
                        className="text-xs font-semibold text-[#E65100] hover:underline cursor-pointer"
                      >
                        ← {lang === 'en' ? 'Back to Gallery Grid' : 'গ্যালারিতে ফিরে যান'}
                      </button>
                      <div className="bg-white border border-amber-200 rounded-lg overflow-hidden">
                        <ModalGalleryImage
                          item={activeItem}
                          className="w-full max-h-[55vh] object-cover"
                        />
                        <div className="p-5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-mono text-[#E65100]">
                              {[activeItem.date, activeItem.location].filter(Boolean).join(' · ')}
                            </p>
                            {safeDriveHref && (
                              <a
                                href={safeDriveHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E293B] hover:text-[#E65100]"
                              >
                                <ExternalLink className="size-3.5" />
                                {lang === 'en' ? 'Open Original on Drive' : 'গুগল ড্রাইভে খুলুন'}
                              </a>
                            )}
                          </div>
                          <h3 className="font-serif text-lg font-bold text-[#1E293B]">
                            {lang === 'bn' ? activeItem.titleBn : activeItem.title}
                          </h3>
                          {activeItem.caption && (
                            <p className="text-sm text-slate-600 leading-relaxed">
                              {activeItem.caption}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {displayGallery.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      className="text-left bg-white border border-amber-200/80 rounded-lg overflow-hidden hover:border-[#E65100] transition-colors cursor-pointer group flex flex-col"
                    >
                      <ModalGalleryImage
                        item={item}
                        className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="p-4 space-y-1 flex-1">
                        {item.date && (
                          <p className="font-mono text-[11px] text-[#BF360C]">{item.date}</p>
                        )}
                        <h3 className="font-serif text-sm font-bold text-[#1E293B] leading-snug">
                          {lang === 'bn' ? item.titleBn : item.title}
                        </h3>
                        {item.location && (
                          <p className="text-xs text-slate-500">{item.location}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Close Footer for Printable Views */}
        <div className="px-5 sm:px-6 py-3 bg-white border-t border-amber-200/80 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="size-3.5 text-[#E65100]" />
            North 24 Parganas District Primary School Council
          </span>
          <button
            type="button"
            onClick={closeServiceModal}
            className="px-3.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
          >
            {lang === 'en' ? 'Close' : 'বন্ধ করুন'}
          </button>
        </div>
      </div>
    </div>
  );
}
