import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatDobSlash, getGroupEventRuleSummary, isGymnasticsOlderInSmallerGroup } from '../../data/defaults';
import { downloadCsv } from '../../lib/emailHelper';
import {
  buildViolationAuditCsvRows,
  VIOLATION_AUDIT_CSV_HEADERS,
  type TournamentRuleAuditReport,
} from '../../lib/ruleAudit';
import type { Gender, GroupCode, PanchayatId, PortalConfig, StudentEntry } from '../../types/sports';

type ViolationFilter = 'ALL' | 'EVENT' | 'DOB' | 'BOTH' | 'GYM_PENDING';

export function RuleViolationAuditPanel({
  report,
  portalConfig,
  isAdmin = false,
  actionBusy = false,
  onEditStudent,
  onApproveExtraordinary,
}: {
  report: TournamentRuleAuditReport;
  portalConfig: PortalConfig;
  isAdmin?: boolean;
  actionBusy?: boolean;
  onEditStudent: (student: StudentEntry) => void;
  onApproveExtraordinary?: (student: StudentEntry, remarks: string) => Promise<void>;
}) {
  const [viewMode, setViewMode] = useState<'schools' | 'participants'>('schools');
  const [violationFilter, setViolationFilter] = useState<ViolationFilter>('ALL');
  const [gpFilter, setGpFilter] = useState<'ALL' | PanchayatId>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<'VIOLATING' | 'ALL' | 'CLEAN'>('VIOLATING');
  const [searchQuery, setSearchQuery] = useState('');
  const [approvingStudentId, setApprovingStudentId] = useState<string | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState('');

  const filteredViolations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.violatingStudents.filter((v) => {
      if (violationFilter === 'EVENT' && v.eventViolations.length === 0) return false;
      if (violationFilter === 'DOB' && v.dobViolations.length === 0) return false;
      if (violationFilter === 'BOTH' && (v.eventViolations.length === 0 || v.dobViolations.length === 0)) {
        return false;
      }
      if (violationFilter === 'GYM_PENDING' && v.overrideStatus !== 'gymnastics_pending') {
        return false;
      }
      if (gpFilter !== 'ALL' && v.student.panchayatId !== gpFilter) return false;
      if (groupFilter !== 'ALL' && v.student.groupCode !== groupFilter) return false;
      if (genderFilter !== 'ALL' && v.student.gender !== genderFilter) return false;
      if (q) {
        const hay = `${v.student.fullName} ${v.student.schoolName} ${v.student.panchayatName} ${v.student.penId} ${v.student.refCode} ${v.student.extraordinaryReason || ''} ${v.allViolations.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.violatingStudents, violationFilter, gpFilter, groupFilter, genderFilter, searchQuery]);

  const filteredSchools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.schoolSummaries.filter((s) => {
      if (schoolStatusFilter === 'VIOLATING' && !s.hasViolations) return false;
      if (schoolStatusFilter === 'CLEAN' && s.hasViolations) return false;
      if (gpFilter !== 'ALL' && s.panchayatId !== gpFilter) return false;
      if (violationFilter === 'EVENT' && s.eventViolationStudentsCount === 0) return false;
      if (violationFilter === 'DOB' && s.dobViolationStudentsCount === 0) return false;
      if (violationFilter === 'BOTH' && (s.eventViolationStudentsCount === 0 || s.dobViolationStudentsCount === 0)) {
        return false;
      }
      if (violationFilter === 'GYM_PENDING' && s.pendingGymnasticsCount === 0) return false;
      if (q) {
        const hay = `${s.schoolName} ${s.panchayatName} ${s.refCodes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.schoolSummaries, schoolStatusFilter, gpFilter, violationFilter, searchQuery]);

  const { stats } = report;

  const openInlineApprove = (stu: StudentEntry) => {
    setApprovingStudentId(stu.id);
    setApprovalRemarks(stu.extraordinaryReason?.trim() || '');
  };

  const confirmInlineApprove = async (stu: StudentEntry) => {
    if (!onApproveExtraordinary) return;
    const clean = approvalRemarks.trim();
    if (clean.length < 3) return;
    await onApproveExtraordinary(stu, clean);
    setApprovingStudentId(null);
    setApprovalRemarks('');
  };

  return (
    <div className="space-y-6">
      {/* Pending Gymnastics Extraordinary Cases Requiring Admin Approval Before Finalising */}
      {report.pendingGymnasticsApprovals.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-amber-950">
              <AlertTriangle className="size-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-amber-950">
                  Gymnastics Extraordinary Cases — Pending District Admin Approval ({report.pendingGymnasticsApprovals.length})
                </h3>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Submitted by Circle Convenors under the Gymnastics-only DOB/Group exception. Their submission batch <strong>cannot be finalised (Approved)</strong> until District Admin approves each extraordinary case with remarks or edits the participant&apos;s DOB/Group.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {report.pendingGymnasticsApprovals.map((v) => {
              const isApprovingHere = approvingStudentId === v.student.id;
              return (
                <div
                  key={v.student.id}
                  className="bg-white border border-amber-200 rounded-lg p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-ochre-deep">{v.student.fullName}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-bold uppercase">
                          Gymnastics · Pending Admin Approval
                        </span>
                        <span className="font-mono text-ink-muted">{v.student.refCode}</span>
                      </div>
                      <p className="text-ink-muted">
                        <strong>{v.student.schoolName}</strong> ({v.student.panchayatName}) · Group {v.student.groupCode} ({v.student.gender}) · DOB:{' '}
                        <span className="font-mono font-semibold text-ink">{formatDobSlash(v.student.dob)}</span> · Events:{' '}
                        <strong className="text-ochre-deep">{v.eventNames.join(', ')}</strong>
                      </p>
                      {v.dobViolations.map((msg) => (
                        <p key={msg} className="text-red-800 font-medium">
                          • {msg}
                        </p>
                      ))}
                      {v.student.extraordinaryReason && (
                        <p className="text-amber-950 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                          <strong>Convenor Remarks:</strong> {v.student.extraordinaryReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isAdmin &&
                        onApproveExtraordinary &&
                        !isApprovingHere &&
                        !isGymnasticsOlderInSmallerGroup(v.student, portalConfig) && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => openInlineApprove(v.student)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldCheck className="size-3.5" />
                          Approve Extraordinary Case
                        </button>
                      )}
                      {isGymnasticsOlderInSmallerGroup(v.student, portalConfig) && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-red-100 border border-red-300 text-red-900 text-[11px] font-bold">
                          Older in Smaller Group (Cannot Approve — Edit Group)
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditStudent(v.student)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
                      >
                        <Edit3 className="size-3.5" />
                        Edit Student
                      </button>
                    </div>
                  </div>

                  {isAdmin && isApprovingHere && (
                    <div className="pt-2.5 border-t border-amber-200 space-y-2">
                      <label className="block text-xs font-semibold text-ochre-deep">
                        District Admin Approval Remarks (Mandatory) *
                      </label>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={approvalRemarks}
                        onChange={(e) => setApprovalRemarks(e.target.value)}
                        placeholder="Enter District Admin reason / remarks approving this extraordinary Gymnastics DOB/Group case..."
                        className="w-full px-3 py-2 rounded-lg border border-line text-xs focus:outline-none focus:border-emerald-600"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setApprovingStudentId(null);
                            setApprovalRemarks('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy || approvalRemarks.trim().length < 3}
                          onClick={() => void confirmInlineApprove(v.student)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Confirm Admin Approval
                        </button>
                      </div>
                    </div>
                  )}

                  {!isAdmin && (
                    <p className="text-[11px] font-semibold text-amber-900">
                      Only District Admin can approve extraordinary DOB/Group overrides.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Official Rules Reference Card */}
      <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-ochre-deep">
            <ShieldAlert className="size-5 text-saffron shrink-0" />
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Official Event Combination &amp; Date of Birth Rule Audit (Boys &amp; Girls)
              </h2>
              <p className="text-xs text-ink-muted">
                Live automated audit across every school and participant submitted under North 24 Parganas 42nd Annual Sports 2026. For Gymnastics only, a younger participant may compete above their age group directly, while an older participant is strictly barred from smaller age groups.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={report.violatingStudents.length === 0}
            onClick={() =>
              downloadCsv(
                'n24p-dpsc-rule-dob-violations-2026.csv',
                VIOLATION_AUDIT_CSV_HEADERS,
                buildViolationAuditCsvRows(report)
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="size-3.5" />
            Export Violations CSV ({report.violatingStudents.length})
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          {(['A', 'B', 'C'] as GroupCode[]).map((code) => {
            const grp = portalConfig.groups.find((g) => g.code === code);
            const dobText = grp
              ? grp.dobMax
                ? `${formatDobSlash(grp.dobMin)} to ${formatDobSlash(grp.dobMax)}`
                : `${formatDobSlash(grp.dobMin)} to Onwards`
              : '';
            return (
              <div key={code} className="bg-white border border-line rounded-lg p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-ochre-deep">Group {code}</span>
                  <span className="font-mono text-[11px] font-semibold text-saffron">{dobText}</span>
                </div>
                <p className="text-[11px] text-ink-muted leading-snug">{getGroupEventRuleSummary(code)}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Audit Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Schools Audited</p>
          <p className="font-mono text-2xl font-bold text-ochre-deep mt-1 tabular-nums">{stats.totalSchools}</p>
          <p className="text-[11px] text-ink-muted mt-0.5">{stats.totalStudents} total participants</p>
        </div>
        <div
          className={`border rounded-xl p-4 ${
            stats.violatingSchoolsCount > 0 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'
          }`}
        >
          <p className={`text-xs font-semibold ${stats.violatingSchoolsCount > 0 ? 'text-red-800' : 'text-emerald-800'}`}>
            Schools with Violations
          </p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              stats.violatingSchoolsCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {stats.violatingSchoolsCount}
          </p>
          <p className={`text-[11px] mt-0.5 ${stats.violatingSchoolsCount > 0 ? 'text-red-800/80' : 'text-emerald-800/80'}`}>
            {stats.cleanSchoolsCount} school{stats.cleanSchoolsCount === 1 ? '' : 's'} compliant
          </p>
        </div>
        <div
          className={`border rounded-xl p-4 ${
            stats.eventViolationStudentsCount > 0 ? 'bg-amber-50 border-amber-300' : 'bg-white border-line'
          }`}
        >
          <p className="text-xs text-ink-muted">Event Rule Violations</p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              stats.eventViolationStudentsCount > 0 ? 'text-amber-800' : 'text-emerald-700'
            }`}
          >
            {stats.eventViolationStudentsCount}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">Max-2 / Yoga / Gym conflicts</p>
        </div>
        <div
          className={`border rounded-xl p-4 ${
            stats.dobViolationStudentsCount > 0 ? 'bg-red-50 border-red-200' : 'bg-white border-line'
          }`}
        >
          <p className="text-xs text-ink-muted">Unapproved DOB Violations</p>
          <p
            className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
              stats.dobViolationStudentsCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {stats.dobViolationStudentsCount}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {stats.pendingGymnasticsApprovalCount} pending Gym approval
          </p>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold text-emerald-900">Admin Extraordinary Cases</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.approvedExtraordinaryCount}
          </p>
          <p className="text-[11px] text-emerald-800/80 mt-0.5">Approved with remarks</p>
        </div>
      </div>

      {/* Zero-Violation Banner */}
      {stats.violatingStudentsCount === 0 && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 flex items-start gap-3 text-emerald-950">
          <ShieldCheck className="size-6 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-emerald-950">
              No Unresolved Rule or Date of Birth Violations Found
            </h3>
            <p className="text-xs sm:text-sm text-emerald-900">
              {stats.totalStudents === 0
                ? 'No participants have been submitted yet. All future submissions are strictly validated against Group A, B, and C event and Date of Birth rules for both Boys and Girls.'
                : `All ${stats.totalStudents} participants across ${stats.totalSchools} schools strictly comply with Group A/B/C rules${
                    stats.approvedExtraordinaryCount > 0
                      ? ` (including ${stats.approvedExtraordinaryCount} District Admin–approved extraordinary case${stats.approvedExtraordinaryCount === 1 ? '' : 's'} with recorded remarks)`
                      : ''
                  }.`}
            </p>
          </div>
        </div>
      )}

      {/* District Admin Approved Extraordinary Cases Log */}
      {report.approvedExtraordinaryStudents.length > 0 && (
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900">
              <ShieldCheck className="size-4 text-emerald-700 shrink-0" />
              <h3 className="font-display text-sm font-bold">
                District Admin Approved Extraordinary DOB / Group Cases ({report.approvedExtraordinaryStudents.length})
              </h3>
            </div>
            <span className="text-[11px] font-medium text-emerald-800">
              Cleared for finalisation with recorded remarks
            </span>
          </div>
          <div className="divide-y divide-line">
            {report.approvedExtraordinaryStudents.map((item) => (
              <div key={item.student.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-ochre-deep">
                    {item.student.fullName}{' '}
                    <span className="font-normal text-ink-muted">
                      ({item.student.schoolName} · {item.student.panchayatName})
                    </span>
                  </p>
                  <p className="text-ink-muted">
                    Group {item.student.groupCode} ({item.student.gender}) · DOB:{' '}
                    <span className="font-mono font-semibold text-ink">{formatDobSlash(item.student.dob)}</span> · Events:{' '}
                    {item.eventNames.join(', ')}
                  </p>
                  <p className="text-emerald-900">
                    <strong>Admin Remarks:</strong> {item.student.extraordinaryReason}
                    {item.student.extraordinaryApprovedBy ? (
                      <span className="text-ink-muted"> — Approved by {item.student.extraordinaryApprovedBy}</span>
                    ) : null}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEditStudent(item.student)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer shrink-0"
                >
                  <Edit3 className="size-3" />
                  Edit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Controls & Filters */}
      <div className="bg-white border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-line bg-surface p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('schools')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                viewMode === 'schools' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Building2 className="size-3.5" />
              School-wise Audit ({stats.violatingSchoolsCount} Violating / {stats.totalSchools} Total)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('participants')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                viewMode === 'participants' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <AlertTriangle className="size-3.5" />
              Violating Participants ({stats.violatingStudentsCount})
            </button>
          </div>

          {viewMode === 'schools' && (
            <div className="inline-flex items-center gap-1.5 text-xs">
              {(['VIOLATING', 'ALL', 'CLEAN'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSchoolStatusFilter(mode)}
                  className={`px-2.5 py-1.5 rounded-md border font-semibold cursor-pointer ${
                    schoolStatusFilter === mode
                      ? 'bg-saffron text-white border-saffron'
                      : 'bg-white text-ink-muted border-line hover:text-ink'
                  }`}
                >
                  {mode === 'VIOLATING'
                    ? `Violating Only (${stats.violatingSchoolsCount})`
                    : mode === 'CLEAN'
                      ? `Clean (${stats.cleanSchoolsCount})`
                      : `All Schools (${stats.totalSchools})`}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-52">
            <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search school, participant, PEN, or ref code..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
            />
          </div>

          <select
            value={violationFilter}
            onChange={(e) => setViolationFilter(e.target.value as ViolationFilter)}
            className="px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
          >
            <option value="ALL">All Violation Types</option>
            <option value="GYM_PENDING">Gymnastics Pending Admin Approval</option>
            <option value="EVENT">Event Rule Violations Only</option>
            <option value="DOB">DOB Rule Violations Only</option>
            <option value="BOTH">Both Event &amp; DOB Violations</option>
          </select>

          <select
            value={gpFilter}
            onChange={(e) => setGpFilter(e.target.value as 'ALL' | PanchayatId)}
            className="px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
          >
            <option value="ALL">All Circles ({portalConfig.panchayats.length})</option>
            {portalConfig.panchayats.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {viewMode === 'participants' && (
            <>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as 'ALL' | GroupCode)}
                className="px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
              >
                <option value="ALL">All Groups</option>
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>

              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'ALL' | Gender)}
                className="px-3 py-2 rounded-lg border border-line bg-white text-xs sm:text-sm"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* VIEW 1: SCHOOL-WISE AUDIT SUMMARY */}
      {viewMode === 'schools' && (
        <div className="space-y-3">
          {filteredSchools.length === 0 ? (
            <div className="bg-white border border-line rounded-xl p-8 text-center text-sm text-ink-muted">
              No schools match the current filter.
            </div>
          ) : (
            filteredSchools.map((sch) => (
              <div
                key={sch.key}
                className={`bg-white border rounded-xl overflow-hidden ${
                  sch.hasViolations ? 'border-red-300' : 'border-line'
                }`}
              >
                <div
                  className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b ${
                    sch.hasViolations ? 'bg-red-50/70 border-red-200' : 'bg-emerald-50/40 border-line'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-bold text-sm sm:text-base text-ochre-deep">{sch.schoolName}</h3>
                      <span className="text-xs font-mono text-ink-muted">({sch.panchayatName})</span>
                      {sch.hasViolations ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 text-[11px] font-bold">
                          <AlertTriangle className="size-3" />
                          {sch.violatingStudentsCount} Violating Participant{sch.violatingStudentsCount === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold">
                          <CheckCircle2 className="size-3" />
                          All Rules Complied
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Total Submitted: <strong>{sch.totalStudents}</strong>
                      {sch.hasViolations && (
                        <>
                          {' '}
                          · Event Rule Violations: <strong className="text-amber-800">{sch.eventViolationStudentsCount}</strong> · DOB Violations:{' '}
                          <strong className="text-red-700">{sch.dobViolationStudentsCount}</strong>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {sch.violations.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                          <th className="py-2 px-3.5">Participant &amp; PEN</th>
                          <th className="py-2 px-3.5">Group / Gender / DOB</th>
                          <th className="py-2 px-3.5">Selected Events</th>
                          <th className="py-2 px-3.5">Violation Details</th>
                          <th className="py-2 px-3.5 text-right">Fix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {sch.violations.map((v) => (
                          <tr key={v.student.id} className="hover:bg-red-50/30">
                            <td className="py-2.5 px-3.5">
                              <p className="font-semibold text-ink">{v.student.fullName}</p>
                              <p className="text-[11px] font-mono text-ink-muted">
                                {v.student.className} · PEN: {v.student.penId}
                                {v.student.chestNumber ? ` · Chest #${v.student.chestNumber}` : ''}
                              </p>
                              {v.overrideStatus === 'gymnastics_pending' && (
                                <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-bold">
                                  Gymnastics · Pending Admin Approval
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 whitespace-nowrap text-xs">
                              <span className="font-semibold text-ochre-deep">
                                Group {v.student.groupCode} · {v.student.gender}
                              </span>
                              <span className="flex items-center gap-1 font-mono text-[11px] text-ink-muted mt-0.5">
                                <Calendar className="size-3 text-saffron" />
                                {formatDobSlash(v.student.dob)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-xs text-ink">
                              {v.eventNames.join(', ') || 'None'}
                            </td>
                            <td className="py-2.5 px-3.5 text-xs space-y-1">
                              {v.dobViolations.map((msg) => (
                                <p key={msg} className="text-red-800 font-medium">
                                  • <strong>DOB:</strong> {msg}
                                </p>
                              ))}
                              {v.eventViolations.map((msg) => (
                                <p key={msg} className="text-amber-900 font-medium">
                                  • <strong>Events:</strong> {msg}
                                </p>
                              ))}
                              {v.student.extraordinaryReason && (
                                <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                                  <strong>Remarks:</strong> {v.student.extraordinaryReason}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onEditStudent(v.student)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
                              >
                                <Edit3 className="size-3.5" />
                                {isAdmin ? 'Edit / Override' : 'Edit & Fix'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 2: FLAT PARTICIPANT VIOLATIONS QUEUE */}
      {viewMode === 'participants' && (
        <div className="bg-white border border-line rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                  <th className="py-2.5 px-3.5">School &amp; Circle</th>
                  <th className="py-2.5 px-3.5">Participant</th>
                  <th className="py-2.5 px-3.5">Group / DOB</th>
                  <th className="py-2.5 px-3.5">Events</th>
                  <th className="py-2.5 px-3.5">Violations</th>
                  <th className="py-2.5 px-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredViolations.map((v) => (
                  <tr key={v.student.id} className="hover:bg-red-50/30">
                    <td className="py-2.5 px-3.5">
                      <p className="font-semibold text-ochre-deep">{v.student.schoolName}</p>
                      <p className="text-[11px] text-ink-muted">
                        {v.student.panchayatName} · <span className="font-mono">{v.student.refCode}</span>
                      </p>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <p className="font-semibold text-ink">{v.student.fullName}</p>
                      <p className="text-[11px] font-mono text-ink-muted">
                        {v.student.className} · {v.student.penId}
                      </p>
                      {v.overrideStatus === 'gymnastics_pending' && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-bold">
                          Gymnastics · Pending Admin Approval
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-xs">
                      <span className="font-semibold">
                        Group {v.student.groupCode} · {v.student.gender}
                      </span>
                      <span className="block font-mono text-[11px] text-ink-muted">
                        {formatDobSlash(v.student.dob)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-xs text-ink">{v.eventNames.join(', ')}</td>
                    <td className="py-2.5 px-3.5 text-xs space-y-1">
                      {v.dobViolations.map((msg) => (
                        <p key={msg} className="text-red-800 font-medium">
                          • <strong>DOB:</strong> {msg}
                        </p>
                      ))}
                      {v.eventViolations.map((msg) => (
                        <p key={msg} className="text-amber-900 font-medium">
                          • <strong>Events:</strong> {msg}
                        </p>
                      ))}
                      {v.student.extraordinaryReason && (
                        <p className="text-[11px] text-amber-950">
                          <strong>Remarks:</strong> {v.student.extraordinaryReason}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onEditStudent(v.student)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-ochre-dark cursor-pointer"
                      >
                        <Edit3 className="size-3.5" />
                        {isAdmin ? 'Edit / Override' : 'Fix'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredViolations.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-ink-muted">
                      No violating participants match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
