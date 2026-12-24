import { ArrowRight, Award, CalendarCheck, Medal, ShieldCheck, Trophy } from 'lucide-react';
import dpscSportsArchiveImg from '../assets/images/dpsc_sports_archive_1798128632977.jpg';
import { useFirebase } from '../context/FirebaseContext';
import type { ScheduleTabMode } from './ScheduleResultsPage';
import type { AppRoute, PanchayatId } from '../types/sports';

export function Sports2026Page({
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
  const { portalConfig, publishedResults } = useFirebase();

  const go = (route: AppRoute, scheduleTab?: ScheduleTabMode) => {
    onNavigate(route, undefined, undefined, undefined, scheduleTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="bg-[#FFFBF5] hc:bg-[#09090B] w-full min-w-0 overflow-x-clip">
      {/* Concluded Meet Atmospheric Hero */}
      <section className="relative bg-slate-900 text-white overflow-hidden border-b-2 border-[#E65100]">
        <img
          src={dpscSportsArchiveImg}
          alt="Athletics running track glowing in warm saffron evening light"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/78 to-slate-950/40"
        />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#FFA000]">
              North 24 Parganas District Primary School Council · Concluded Archive
            </p>
            <h1 className="font-serif text-3xl sm:text-5xl font-bold leading-[1.12] tracking-tight text-white">
              42nd Annual Sports 2026
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
              The 42nd Annual District Sports Meet has successfully concluded. Explore official final results, championship medal standings, and verify or download student and volunteer appreciation certificates below.
            </p>
            <p className="text-xs font-mono tracking-wide text-amber-200/90">
              {portalConfig.eventDates} · {portalConfig.venue} · Successfully Concluded
            </p>
          </div>
        </div>
      </section>

      {/* Saffron Gradient Archive Summary Ribbon */}
      <section aria-label="Sports 2026 Summary" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
        <div className="rounded-lg bg-gradient-to-r from-[#BF360C] via-[#E65100] to-[#D84315] text-white hc:bg-none hc:bg-zinc-950 hc:border-2 hc:border-amber-400 px-6 py-6 shadow-md">
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-amber-200/30">
            <div className="lg:px-6 first:lg:pl-0">
              <dt className="text-xs font-semibold text-amber-200">Meet Status</dt>
              <dd className="font-mono text-xl sm:text-2xl font-bold text-white mt-1">Concluded</dd>
            </div>
            <div className="lg:px-6">
              <dt className="text-xs font-semibold text-amber-200">Official Results</dt>
              <dd className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums mt-1">
                {publishedResults.length}
              </dd>
            </div>
            <div className="lg:px-6">
              <dt className="text-xs font-semibold text-amber-200">Sub-Divisions</dt>
              <dd className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums mt-1">4</dd>
            </div>
            <div className="lg:px-6 last:lg:pr-0">
              <dt className="text-xs font-semibold text-amber-200">Digital Certificates</dt>
              <dd className="font-mono text-xl sm:text-2xl font-bold text-white mt-1">Open Online</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Public Archive Modules */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-8">
        <div className="space-y-1.5 pb-5 border-b border-amber-200/80 hc:border-amber-400">
          <p className="text-xs font-semibold tracking-wide text-[#E65100] hc:text-amber-300">
            Public Archive &amp; Records
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#1E293B] hc:text-white tracking-tight">
            Sports Information &amp; Downloads
          </h2>
          <p className="text-sm text-slate-600 hc:text-zinc-300 max-w-2xl">
            Access declared event results, championship standings, and official digital certificates without signing in.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: Final Results */}
          <button
            type="button"
            onClick={() => go('schedule', 'results')}
            className="saffron-card rounded-2xl p-6 sm:p-7 text-left flex flex-col justify-between gap-6 cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="size-11 rounded-xl bg-saffron-soft border border-saffron/25 flex items-center justify-center">
                <Medal className="size-5 text-saffron" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-ochre-deep group-hover:text-saffron transition-colors">
                  Final Event Results
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Browse the complete approved winners list across Groups A, B, and C for Boys and Girls, including school, circle, and sub-division details.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-line text-sm font-bold text-saffron">
              <span>View Declared Results</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Card 2: Championship Medal Tally */}
          <button
            type="button"
            onClick={() => go('schedule', 'tally')}
            className="saffron-card rounded-2xl p-6 sm:p-7 text-left flex flex-col justify-between gap-6 cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="size-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                <Trophy className="size-5 text-amber-700" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-ochre-deep group-hover:text-saffron transition-colors">
                  Championship Medal Tally
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Review final Gold, Silver, Bronze counts and overall Championship points across all 4 participating Sub-Divisions.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-line text-sm font-bold text-saffron">
              <span>Open Medal Tally</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Card 3: Digital Certificates */}
          <button
            type="button"
            onClick={() => go('verify-certificate')}
            className="saffron-card rounded-2xl p-6 sm:p-7 text-left flex flex-col justify-between gap-6 cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="size-11 rounded-xl bg-saffron-soft border border-saffron/25 flex items-center justify-center">
                <Award className="size-5 text-saffron" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-ochre-deep group-hover:text-saffron transition-colors">
                  Digital Certificates &amp; Verification
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Download official student merit certificates using chest numbers, or verify student and volunteer teacher appreciation certificates via QR code.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-line text-sm font-bold text-saffron">
              <span>Download or Verify Certificate</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Card 4: Event Schedule Archive */}
          <button
            type="button"
            onClick={() => go('schedule', 'schedule')}
            className="saffron-card rounded-2xl p-6 sm:p-7 text-left flex flex-col justify-between gap-6 cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="size-11 rounded-xl bg-surface border border-line flex items-center justify-center">
                <CalendarCheck className="size-5 text-ochre-deep" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-ochre-deep group-hover:text-saffron transition-colors">
                  2026 Event Lineup &amp; Schedule
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Inspect the official list of Track, Field, Gymnastics, and Yoga disciplines featured in the 42nd Annual District Sports Meet.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-line text-sm font-bold text-saffron">
              <span>View Event Schedule</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>

        {/* Concluded Notice & Discreet Official Access */}
        <div className="bg-surface border border-line rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-base font-extrabold text-ochre-deep">
              2026 Records Preserved for the 2027 Edition
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              New participant registrations for the 42nd Annual Sports 2026 are closed. All official records, results, and certificates remain archived for public verification and departmental preparation for 2027.
            </p>
          </div>
          <button
            type="button"
            onClick={() => go('authorized-login')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-ochre-deep hover:bg-ochre-dark text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ShieldCheck className="size-4 shrink-0" />
            Official Sports Login
          </button>
        </div>
      </section>
    </div>
  );
}
