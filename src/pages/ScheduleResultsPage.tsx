import { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, Check, Download, HardDriveDownload, Medal, Trophy, WifiOff } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatSyncTimeLabel } from '../lib/offlineCache';
import { generateFinalResultsTallyPdf } from '../lib/pdfExport';
import type { EventCategory, GroupCode } from '../types/sports';

export type ScheduleTabMode = 'schedule' | 'results' | 'tally';
type TallyScope = 'circle' | 'subdivision' | 'school';

export function ScheduleResultsPage({ initialTab = 'schedule' }: { initialTab?: ScheduleTabMode }) {
  const { portalConfig, publishedResults, lastSyncedAt, saveOfflineSnapshotNow } = useFirebase();
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<ScheduleTabMode>(initialTab);
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'Boys' | 'Girls'>('ALL');
  const [tallyScope, setTallyScope] = useState<TallyScope>('circle');
  const [offlineSavedFeedback, setOfflineSavedFeedback] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSaveOfflineCopy = () => {
    saveOfflineSnapshotNow();
    setOfflineSavedFeedback(true);
    window.setTimeout(() => setOfflineSavedFeedback(false), 3000);
  };

  const filteredSchedule = useMemo(() => {
    return portalConfig.events.filter((e) => {
      if (!e.active) return false;
      if (groupFilter !== 'ALL' && e.groupCode !== groupFilter) return false;
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      return true;
    });
  }, [portalConfig.events, groupFilter, categoryFilter]);

  const filteredResults = useMemo(() => {
    return publishedResults
      .filter((r) => {
        if (groupFilter !== 'ALL' && r.groupCode !== groupFilter) return false;
        if (genderFilter !== 'ALL' && r.gender !== genderFilter) return false;
        return true;
      })
      .sort((a, b) =>
        a.groupCode !== b.groupCode
          ? a.groupCode.localeCompare(b.groupCode)
          : a.gender !== b.gender
          ? a.gender.localeCompare(b.gender)
          : a.eventName.localeCompare(b.eventName)
      );
  }, [publishedResults, groupFilter, genderFilter]);

  const { circleStandings, subDivisionStandings, schoolStandings } = useMemo(() => {
    const circleMap = new Map<
      string,
      { name: string; subDivision: string; gold: number; silver: number; bronze: number; points: number }
    >();
    const subDivMap = new Map<string, { name: string; gold: number; silver: number; bronze: number; points: number }>();
    const schoolMap = new Map<
      string,
      { name: string; circle: string; gold: number; silver: number; bronze: number; points: number }
    >();
    const circleToSubDiv = new Map<string, string>();

    portalConfig.panchayats.forEach((p) => {
      const sd = p.subDivision || 'Other';
      circleToSubDiv.set(p.name.toLowerCase(), sd);
      circleMap.set(p.name, { name: p.name, subDivision: sd, gold: 0, silver: 0, bronze: 0, points: 0 });
      if (!subDivMap.has(sd)) {
        subDivMap.set(sd, { name: sd, gold: 0, silver: 0, bronze: 0, points: 0 });
      }
    });

    const record = (
      entry: { studentName: string; schoolName: string; panchayatName?: string },
      rank: 1 | 2 | 3
    ) => {
      if (!entry.studentName.trim()) return;
      const pts = rank === 1 ? 5 : rank === 2 ? 3 : 2;

      const circleKey = (entry.panchayatName || '').trim();
      if (circleKey) {
        const sd = circleToSubDiv.get(circleKey.toLowerCase()) || 'North 24 Parganas';
        const c = circleMap.get(circleKey) ?? {
          name: circleKey,
          subDivision: sd,
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
        };
        if (rank === 1) c.gold += 1;
        else if (rank === 2) c.silver += 1;
        else c.bronze += 1;
        c.points += pts;
        circleMap.set(circleKey, c);

        const sdiv = subDivMap.get(sd) ?? { name: sd, gold: 0, silver: 0, bronze: 0, points: 0 };
        if (rank === 1) sdiv.gold += 1;
        else if (rank === 2) sdiv.silver += 1;
        else sdiv.bronze += 1;
        sdiv.points += pts;
        subDivMap.set(sd, sdiv);
      }

      const schKey = entry.schoolName.trim();
      if (schKey) {
        const sch = schoolMap.get(schKey) ?? {
          name: schKey,
          circle: circleKey || 'North 24 Parganas DPSC',
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
        };
        if (rank === 1) sch.gold += 1;
        else if (rank === 2) sch.silver += 1;
        else sch.bronze += 1;
        sch.points += pts;
        schoolMap.set(schKey, sch);
      }
    };

    publishedResults.forEach((r) => {
      record(r.firstPlace, 1);
      record(r.secondPlace, 2);
      record(r.thirdPlace, 3);
    });

    const byScore = <T extends { points: number; gold: number; silver: number; name: string }>(a: T, b: T) =>
      b.points - a.points || b.gold - a.gold || b.silver - a.silver || a.name.localeCompare(b.name);

    return {
      circleStandings: [...circleMap.values()].sort(byScore),
      subDivisionStandings: [...subDivMap.values()].sort(byScore),
      schoolStandings: [...schoolMap.values()].sort(byScore),
    };
  }, [publishedResults, portalConfig.panchayats]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
            {portalConfig.circleName} · {portalConfig.seasonLabel}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ochre-deep tracking-tight">
            District Schedule, Results &amp; Medal Tally
          </h1>
          <p className="text-sm text-ink-muted">
            প্রতিযোগিতার সময়সূচি, মাঠের অবস্থান, ফলাফল এবং মহকুমা, চক্র ও বিদ্যালয়ভিত্তিক পয়েন্ট তালিকা
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSaveOfflineCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-line bg-white text-ochre-deep text-sm font-semibold hover:border-saffron hover:text-saffron transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Save the latest event schedule and published results on this device for offline viewing"
          >
            {offlineSavedFeedback ? (
              <>
                <Check className="size-4 text-emerald-700" />
                Saved for Offline
              </>
            ) : (
              <>
                <HardDriveDownload className="size-4 text-saffron" />
                Save Offline Copy
              </>
            )}
          </button>

          {publishedResults.length > 0 && (
            <button
              type="button"
              onClick={() => generateFinalResultsTallyPdf(publishedResults, portalConfig)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover shadow-[0_4px_14px_rgba(234,88,12,0.25)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="size-4" />
              Download Official Results PDF
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <WifiOff className="size-4 text-saffron shrink-0" />
            <span>
              <strong>Offline Mode Active:</strong> Showing cached event schedule, published results, and medal tally stored on this device. Updates will resume automatically once network returns.
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-ochre-deep whitespace-nowrap shrink-0">
            Last synced: {formatSyncTimeLabel(lastSyncedAt)}
          </span>
        </div>
      )}

      {/* Main Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap sm:inline-flex items-center p-1 bg-surface border border-line rounded-lg w-full sm:w-auto gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'schedule' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Calendar className="size-4 shrink-0" />
            Schedule ({filteredSchedule.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('results')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'results' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Medal className="size-4 shrink-0" />
            Results ({publishedResults.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tally')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'tally' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Trophy className="size-4 shrink-0" />
            Medal Tally
          </button>
        </div>

        {activeTab !== 'tally' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as 'ALL' | GroupCode)}
              className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
            >
              <option value="ALL">All Age Groups</option>
              <option value="A">Group A</option>
              <option value="B">Group B</option>
              <option value="C">Group C</option>
            </select>

            {activeTab === 'schedule' ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | EventCategory)}
                className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
              >
                <option value="ALL">All Disciplines</option>
                <option value="Track">Track</option>
                <option value="Field">Field</option>
                <option value="Gymnastics & Yoga">Gymnastics &amp; Yoga</option>
              </select>
            ) : (
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'ALL' | 'Boys' | 'Girls')}
                className="px-3 py-2 text-sm bg-white border border-line rounded-lg text-ink focus:outline-none focus:border-saffron"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys Only</option>
                <option value="Girls">Girls Only</option>
              </select>
            )}
          </div>
        )}
      </div>

      {/* Tab 1: Schedule */}
      {activeTab === 'schedule' && (
        <div className="bg-white border border-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                  <th className="py-3.5 px-4">Time</th>
                  <th className="py-3.5 px-4">Event Name</th>
                  <th className="py-3.5 px-4">Group &amp; Category</th>
                  <th className="py-3.5 px-4">Discipline</th>
                  <th className="py-3.5 px-4">Ground Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredSchedule.map((ev) => (
                  <tr key={ev.id} className="hover:bg-saffron-soft/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-saffron tabular-nums whitespace-nowrap">
                      {ev.scheduleTime}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-ink">{ev.name}</span>
                      <span className="text-xs text-ink-muted ml-2">{ev.nameBn}</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-ink">
                      Group {ev.groupCode} · {ev.gender === 'Both' ? 'Boys & Girls' : ev.gender}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-ink-muted">{ev.category}</td>
                    <td className="py-3.5 px-4 text-xs text-ink-muted">{ev.groundArea}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Published Results */}
      {activeTab === 'results' && (
        <>
          {filteredResults.length === 0 ? (
            <div className="bg-white border border-line rounded-xl p-12 text-center space-y-2">
              <Award className="size-10 text-ochre/50 mx-auto" />
              <h2 className="font-display text-lg font-bold text-ochre-deep">No Published Results Yet</h2>
              <p className="text-sm text-ink-muted max-w-md mx-auto">
                Official 1st, 2nd, and 3rd place winners will appear here live as soon as the District Sports Committee publishes event outcomes.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredResults.map((res) => (
                <div key={res.id} className="bg-white border border-line rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <div>
                      <p className="text-xs font-semibold text-saffron">
                        Group {res.groupCode} · {res.gender}
                      </p>
                      <h3 className="font-display text-lg font-bold text-ochre-deep">{res.eventName}</h3>
                    </div>
                  </div>
                  <div className="space-y-2.5 text-sm">
                    {[
                      { rank: '1st (Gold · 5 pts)', data: res.firstPlace, accent: 'text-ochre-deep font-bold' },
                      { rank: '2nd (Silver · 3 pts)', data: res.secondPlace, accent: 'text-ink font-semibold' },
                      { rank: '3rd (Bronze · 2 pts)', data: res.thirdPlace, accent: 'text-ink-muted font-medium' },
                    ].map((slot) => (
                      <div key={slot.rank} className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-ink-muted">{slot.rank}</p>
                          <p className={slot.accent}>
                            {slot.data.studentName || '—'}
                            {slot.data.chestNumber ? ` · #${slot.data.chestNumber}` : ''}
                          </p>
                          {(slot.data.schoolName || slot.data.panchayatName) && (
                            <p className="text-xs text-ink-muted">
                              {[slot.data.schoolName, slot.data.panchayatName].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        {slot.data.performance && (
                          <span className="font-mono text-xs text-saffron font-semibold tabular-nums whitespace-nowrap">
                            {slot.data.performance}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Tab 3: Championship Medal Tally */}
      {activeTab === 'tally' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-ochre-deep">
                District Championship Trophy Standings
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Scoring: 1st Place = 5 pts · 2nd Place = 3 pts · 3rd Place = 2 pts
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center p-1 bg-surface border border-line rounded-lg">
              <button
                type="button"
                onClick={() => setTallyScope('circle')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'circle' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Circle-Wise Standings
              </button>
              <button
                type="button"
                onClick={() => setTallyScope('subdivision')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'subdivision' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Sub-Division Standings
              </button>
              <button
                type="button"
                onClick={() => setTallyScope('school')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tallyScope === 'school' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                School Standings
              </button>
            </div>
          </div>

          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              {tallyScope === 'circle' ? (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">Participating Circle</th>
                      <th className="py-3.5 px-4">Sub-Division</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {circleStandings.map((row, idx) => (
                      <tr key={row.name} className={idx === 0 && row.points > 0 ? 'bg-amber-50/50' : 'hover:bg-saffron-soft/40'}>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-xs text-ink-muted">{row.subDivision}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : tallyScope === 'subdivision' ? (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">Sub-Division</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {subDivisionStandings.map((row, idx) => (
                      <tr key={row.name} className={idx === 0 && row.points > 0 ? 'bg-amber-50/50' : 'hover:bg-saffron-soft/40'}>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : schoolStandings.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink-muted">
                  School points will compute automatically once the first event result is published.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                      <th className="py-3.5 px-4">Rank</th>
                      <th className="py-3.5 px-4">School Name</th>
                      <th className="py-3.5 px-4">Circle</th>
                      <th className="py-3.5 px-4 text-right">Gold (1st · 5)</th>
                      <th className="py-3.5 px-4 text-right">Silver (2nd · 3)</th>
                      <th className="py-3.5 px-4 text-right">Bronze (3rd · 2)</th>
                      <th className="py-3.5 px-4 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {schoolStandings.map((row, idx) => (
                      <tr key={row.name} className="hover:bg-saffron-soft/40">
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-ochre-deep tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink">{row.name}</td>
                        <td className="py-3.5 px-4 text-xs text-ink-muted">{row.circle}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.gold}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.silver}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.bronze}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-saffron tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
