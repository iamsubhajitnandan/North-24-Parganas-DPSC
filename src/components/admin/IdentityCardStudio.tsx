import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckSquare,
  Download,
  IdCard,
  Loader2,
  Printer,
  Scissors,
  Search,
  Square,
  Users,
} from 'lucide-react';
import { ASSET_IMAGES, formatDobSlash } from '../../data/defaults';
import { useToast } from '../../context/ToastContext';
import {
  generateOfficialIdCardsPdf,
  generateStudentIdCardsPdf,
  getOfficialPostPalette,
  type IdCardSheetLayout,
} from '../../lib/idCardPdf';
import type {
  DistrictOfficialRecord,
  Gender,
  GroupCode,
  PortalConfig,
  StudentEntry,
} from '../../types/sports';

export function IdentityCardStudio({
  initialMode = 'students',
  students,
  officials,
  portalConfig,
  onGoToOfficials,
}: {
  initialMode?: 'students' | 'officials';
  students: StudentEntry[];
  officials: DistrictOfficialRecord[];
  portalConfig: PortalConfig;
  onGoToOfficials: () => void;
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'students' | 'officials'>(initialMode);
  const [layout, setLayout] = useState<IdCardSheetLayout>('8_per_page');
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Student filters
  const [stuSubDiv, setStuSubDiv] = useState<string>('ALL');
  const [stuGroup, setStuGroup] = useState<'ALL' | GroupCode>('ALL');
  const [stuGender, setStuGender] = useState<'ALL' | Gender>('ALL');
  const [stuSearch, setStuSearch] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(() => new Set());

  // Official filters
  const [offPost, setOffPost] = useState<string>('ALL');
  const [offSubDiv, setOffSubDiv] = useState<string>('ALL');
  const [offSearch, setOffSearch] = useState('');
  const [selectedOfficialIds, setSelectedOfficialIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const filteredStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return students
      .filter((s) => {
        if (stuSubDiv !== 'ALL' && s.panchayatId !== stuSubDiv) return false;
        if (stuGroup !== 'ALL' && s.groupCode !== stuGroup) return false;
        if (stuGender !== 'ALL' && s.gender !== stuGender) return false;
        if (q) {
          const hay = `${s.fullName} ${s.chestNumber || ''} ${s.schoolName} ${s.panchayatName} ${s.circleName || ''} ${s.penId}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.chestNumber || 'ZZZ').localeCompare(b.chestNumber || 'ZZZ') || a.fullName.localeCompare(b.fullName));
  }, [students, stuSubDiv, stuGroup, stuGender, stuSearch]);

  const activeOfficials = useMemo(() => officials.filter((o) => o.active !== false), [officials]);

  const distinctOfficialPosts = useMemo(() => {
    const set = new Set<string>();
    activeOfficials.forEach((o) => {
      if (o.post) set.add(o.post);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeOfficials]);

  const distinctOfficialUnits = useMemo(() => {
    const set = new Set<string>();
    activeOfficials.forEach((o) => {
      if (o.subDivision) set.add(o.subDivision);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeOfficials]);

  const filteredOfficials = useMemo(() => {
    const q = offSearch.trim().toLowerCase();
    return activeOfficials
      .filter((o) => {
        if (offPost !== 'ALL' && o.post !== offPost) return false;
        if (offSubDiv !== 'ALL' && o.subDivision !== offSubDiv) return false;
        if (q) {
          const hay = `${o.fullName} ${o.post} ${o.officialCode} ${o.departmentOrUnit} ${o.subDivision}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.officialCode || '').localeCompare(b.officialCode || ''));
  }, [activeOfficials, offPost, offSubDiv, offSearch]);

  // Target records to print: explicitly selected ones if any, else all currently filtered
  const targetStudents = useMemo(() => {
    if (selectedStudentIds.size === 0) return filteredStudents;
    return filteredStudents.filter((s) => selectedStudentIds.has(s.id));
  }, [filteredStudents, selectedStudentIds]);

  const targetOfficials = useMemo(() => {
    if (selectedOfficialIds.size === 0) return filteredOfficials;
    return filteredOfficials.filter((o) => selectedOfficialIds.has(o.id));
  }, [filteredOfficials, selectedOfficialIds]);

  const activeCount = mode === 'students' ? targetStudents.length : targetOfficials.length;
  const perPage = layout === '10_per_page' ? 10 : 8;
  const totalPages = Math.max(1, Math.ceil(activeCount / perPage));

  const handleToggleStudent = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleOfficial = (id: string) => {
    setSelectedOfficialIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleGeneratePdf = async () => {
    if (activeCount === 0) {
      showToast({
        title: `No ${mode === 'students' ? 'students' : 'officials'} available to generate ID cards.`,
        variant: 'error',
      });
      return;
    }
    setGenerating(true);
    try {
      if (mode === 'students') {
        const filename = await generateStudentIdCardsPdf(targetStudents, portalConfig, {
          layout,
          showCropMarks,
        });
        showToast({
          title: `Downloaded ${targetStudents.length} Student ID Cards (8.56 × 5.4 cm)`,
          message: filename,
          variant: 'success',
        });
      } else {
        const filename = await generateOfficialIdCardsPdf(targetOfficials, portalConfig, {
          layout,
          showCropMarks,
        });
        showToast({
          title: `Downloaded ${targetOfficials.length} Official ID Cards (8.56 × 5.4 cm)`,
          message: filename,
          variant: 'success',
        });
      }
    } catch (err) {
      showToast({
        title: err instanceof Error ? err.message : 'Failed to generate ID Card PDF.',
        variant: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  const previewStudents = targetStudents.slice(0, 4);
  const previewOfficials = targetOfficials.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Studio Header Banner */}
      <div className="bg-ochre-deep text-white rounded-xl p-5 sm:p-6 border border-saffron/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-gold uppercase tracking-wider">
            <IdCard className="size-4" />
            ISO CR80 Exact Print Spec · 8.56 × 5.4 cm on A4 Portrait
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
            Auto-Generated Student &amp; Official Identity Card Studio
          </h2>
          <p className="text-xs sm:text-sm text-white/80 max-w-3xl leading-relaxed">
            Generates exact <strong>8.56 × 5.4 cm (85.6 × 54.0 mm)</strong> laminated PVC / card-stock ID passes arranged cleanly on <strong>A4 sheets</strong> with precision scissor crop marks, the North 24 Parganas DPSC crest, and scannable verification QR codes. Print at <strong>100% Actual Size</strong> (no scaling).
          </p>
        </div>

        <button
          type="button"
          disabled={generating || activeCount === 0}
          onClick={() => void handleGeneratePdf()}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
        >
          {generating ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {generating
            ? 'Generating A4 PDF...'
            : `Download ${activeCount} ID Card${activeCount === 1 ? '' : 's'} (${totalPages} A4 ${totalPages === 1 ? 'Page' : 'Pages'})`}
        </button>
      </div>

      {/* Mode Switcher + Sheet Layout Controls */}
      <div className="bg-white border border-line rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Card Type Tabs */}
        <div className="inline-flex p-1 rounded-lg bg-surface border border-line w-fit">
          <button
            type="button"
            onClick={() => setMode('students')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              mode === 'students' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Users className="size-4" />
            Student Athlete ID Cards ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('officials')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              mode === 'officials' ? 'bg-ochre-deep text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Award className="size-4" />
            District Official ID Cards ({activeOfficials.length})
          </button>
        </div>

        {/* Sheet Density & Crop Marks */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 bg-surface border border-line rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setLayout('8_per_page')}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                layout === '8_per_page' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              8 Cards / A4 (2×4 · Wide Cut Margins)
            </button>
            <button
              type="button"
              onClick={() => setLayout('10_per_page')}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                layout === '10_per_page' ? 'bg-saffron text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              10 Cards / A4 (2×5 · Max Density)
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ochre-deep cursor-pointer bg-surface px-3 py-2 rounded-lg border border-line">
            <input
              type="checkbox"
              checked={showCropMarks}
              onChange={(e) => setShowCropMarks(e.target.checked)}
              className="accent-saffron"
            />
            <Scissors className="size-3.5 text-saffron" />
            Corner Crop Marks
          </label>
        </div>
      </div>

      {/* Live Visual Preview Strip (Exact 8.56 : 5.4 Aspect Ratio) */}
      <div className="bg-surface/70 border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base text-ochre-deep flex items-center gap-2">
              <Printer className="size-4 text-saffron" />
              Live Card Preview — Exact 8.56 × 5.4 cm Proportions
            </h3>
            <p className="text-xs text-ink-muted">
              Showing up to 4 cards from your current selection ({activeCount} card{activeCount === 1 ? '' : 's'} queued · {totalPages} A4 {totalPages === 1 ? 'sheet' : 'sheets'}).
            </p>
          </div>
          {mode === 'officials' && activeOfficials.length === 0 && (
            <button
              type="button"
              onClick={onGoToOfficials}
              className="px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover cursor-pointer"
            >
              Add Officials First →
            </button>
          )}
        </div>

        {mode === 'students' ? (
          previewStudents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {previewStudents.map((s) => {
                const evLabel = s.eventIds
                  .map((id) => portalConfig.events.find((e) => e.id === id)?.name || id)
                  .join(', ');
                return (
                  <div
                    key={s.id}
                    className="aspect-[856/540] w-full max-w-[428px] mx-auto bg-[#FFFDF9] border-2 border-[#B84208] rounded-xl overflow-hidden flex flex-col justify-between shadow-sm"
                  >
                    {/* Header */}
                    <div>
                      <div className="bg-[#66220A] text-white px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={ASSET_IMAGES.crest}
                            alt="DPSC Crest"
                            className="size-8 rounded-full object-cover ring-1 ring-gold bg-white shrink-0"
                          />
                          <div className="min-w-0 leading-tight">
                            <p className="text-[10px] font-extrabold tracking-wide truncate">NORTH 24 PARGANAS DPSC</p>
                            <p className="text-[9px] font-bold text-gold truncate">42ND ANNUAL DISTRICT SPORTS 2026</p>
                            <p className="text-[7.5px] text-orange-100 uppercase tracking-wider">Official Athlete Identity Card</p>
                          </div>
                        </div>
                        <div className="bg-gold text-[#66220A] rounded-md px-2 py-1 text-center shrink-0 min-w-[58px]">
                          <p className="text-[7px] font-bold uppercase leading-none">Chest No.</p>
                          <p className="font-mono text-sm font-black leading-tight">{s.chestNumber || 'TBA'}</p>
                        </div>
                      </div>
                      <div className="h-1 bg-saffron" />
                      <div className="h-0.5 bg-gold" />
                    </div>

                    {/* Body */}
                    <div className="px-3 py-2 flex-1 flex gap-2 items-stretch min-h-0">
                      {s.photoDataUrl ? (
                        <div className="w-[54px] shrink-0 flex flex-col justify-center">
                          <img
                            src={s.photoDataUrl}
                            alt={s.fullName}
                            loading="lazy"
                            decoding="async"
                            className="w-full aspect-[4/5] rounded-md object-cover border border-saffron/40 bg-white shadow-xs"
                          />
                        </div>
                      ) : null}
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-orange-50 border border-saffron/40 text-[9px] font-bold text-[#9A3412] w-fit">
                          <span>GROUP {s.groupCode} · {s.gender.toUpperCase()}</span>
                          {s.subDivisionPosition && <span>· {s.subDivisionPosition.toUpperCase()} SUB-DIV</span>}
                        </div>
                        <p className="font-display font-extrabold text-sm text-ink truncate uppercase">
                          {s.fullName}
                        </p>
                        <div className="space-y-0.5 text-[9.5px] leading-snug">
                          <p className="truncate"><span className="font-bold text-ink-muted">SCHOOL:</span> {s.schoolName}</p>
                          <p className="truncate">
                            <span className="font-bold text-ink-muted">SUB-DIV:</span> {s.panchayatName}
                            {s.circleName ? ` (${s.circleName})` : ''}
                          </p>
                          <p className="truncate font-mono text-[9px]">
                            <span className="font-sans font-bold text-ink-muted">DOB:</span> {formatDobSlash(s.dob)} · {s.className} · PEN: {s.penId}
                          </p>
                        </div>
                        <div className="px-2 py-1 rounded bg-[#F8F5F0] border border-line text-[9px] truncate">
                          <span className="font-bold text-[#9A3412]">EVENTS: </span>
                          <span className="font-semibold text-ink">{evLabel || 'Assigned Event'}</span>
                        </div>
                      </div>

                      <div className="w-[62px] shrink-0 flex flex-col items-center justify-between">
                        <div className="w-full aspect-square rounded border border-line bg-white flex flex-col items-center justify-center p-1 text-center">
                          <div className="w-full h-full border border-dashed border-ochre-deep/40 rounded-xs flex items-center justify-center text-[8px] font-mono font-bold text-ochre-deep">
                            QR CODE
                          </div>
                        </div>
                        <div className="w-full text-center pt-2 border-t border-line/80">
                          <p className="text-[7px] text-ink-muted leading-none">Secretary / DPSC</p>
                        </div>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="bg-[#66220A] text-gold text-[8px] font-bold text-center py-1 px-2 truncate">
                      {portalConfig.venue} · {portalConfig.eventDates}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-line rounded-xl p-8 text-center text-sm text-ink-muted">
              No student participants match the selected filters.
            </div>
          )
        ) : previewOfficials.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {previewOfficials.map((o) => {
              const palette = getOfficialPostPalette(o.post);
              const initials = o.fullName
                .split(' ')
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase();
              return (
                <div
                  key={o.id}
                  className="aspect-[856/540] w-full max-w-[428px] mx-auto bg-white border-2 border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm"
                >
                  <div>
                    <div className={`${palette.cssHeaderClass} text-white px-3 py-2 flex items-center justify-between gap-2`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={ASSET_IMAGES.crest}
                          alt="DPSC Crest"
                          className="size-8 rounded-full object-cover ring-1 ring-gold bg-white shrink-0"
                        />
                        <div className="min-w-0 leading-tight">
                          <p className="text-[10px] font-extrabold tracking-wide truncate">NORTH 24 PARGANAS DPSC</p>
                          <p className="text-[9px] font-bold text-gold truncate">42ND ANNUAL DISTRICT SPORTS 2026</p>
                          <p className="text-[7.5px] text-white/85 uppercase tracking-wider">{palette.categoryLabel}</p>
                        </div>
                      </div>
                      <div className="bg-white text-slate-900 rounded px-2 py-1 text-center shrink-0">
                        <p className="text-[6.5px] font-bold uppercase leading-none text-slate-500">Official ID</p>
                        <p className="font-mono text-[10px] font-extrabold leading-tight">{o.officialCode || 'N24P-OFF'}</p>
                      </div>
                    </div>
                    <div className="h-1 bg-gold" />
                  </div>

                  <div className="px-3 py-2 flex-1 flex gap-2.5 items-center min-h-0">
                    <div className="w-[62px] h-[78px] rounded-md border border-saffron/60 bg-surface overflow-hidden flex flex-col items-center justify-center shrink-0">
                      {o.photoDataUrl ? (
                        <img src={o.photoDataUrl} alt={o.fullName} className="w-full h-full object-cover" />
                      ) : (
                        <>
                          <span className="font-display text-lg font-extrabold text-ochre-deep">{initials}</span>
                          <span className="text-[7px] uppercase text-ink-muted">Official</span>
                        </>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <span className={`inline-block px-2 py-0.5 rounded border text-[9px] font-extrabold uppercase truncate max-w-full ${palette.cssRibbonClass}`}>
                        {o.post}
                      </span>
                      <p className="font-display font-extrabold text-sm text-slate-900 truncate">{o.fullName}</p>
                      <div className="space-y-0.5 text-[9.5px] text-slate-700">
                        <p className="truncate"><span className="font-bold text-slate-500">UNIT:</span> {o.subDivision || 'District HQ (DPSC)'}</p>
                        <p className="truncate"><span className="font-bold text-slate-500">OFFICE:</span> {o.departmentOrUnit || 'North 24 Parganas DPSC'}</p>
                        <p className="truncate font-mono text-[9px]"><span className="font-sans font-bold text-slate-500">MOB:</span> {o.phone || '—'}</p>
                      </div>
                    </div>

                    <div className="w-[54px] shrink-0 flex flex-col items-center gap-1">
                      <div className="w-full aspect-square rounded border border-slate-300 bg-white flex items-center justify-center text-[7.5px] font-mono font-bold text-slate-700">
                        QR PASS
                      </div>
                      <span className="text-[6.5px] font-bold uppercase text-slate-500">Duty Verify</span>
                    </div>
                  </div>

                  <div className={`${palette.cssHeaderClass} text-gold text-[8px] font-bold text-center py-1 px-2 truncate`}>
                    NORTH 24 PARGANAS DPSC SPORTS COMMITTEE · {portalConfig.eventDates}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-line rounded-xl p-8 text-center text-sm text-ink-muted">
            No officials registered yet. Add Officials in the Officials Directory tab to auto-generate Official ID Cards.
          </div>
        )}
      </div>

      {/* Selection & Filter Panel */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 border-b border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {mode === 'students' ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={stuSearch}
                  onChange={(e) => setStuSearch(e.target.value)}
                  placeholder="Search chest, name, school..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line text-xs"
                />
              </div>
              <select
                value={stuSubDiv}
                onChange={(e) => setStuSubDiv(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
              >
                <option value="ALL">All 4 Sub-Divisions</option>
                {portalConfig.panchayats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={stuGroup}
                onChange={(e) => setStuGroup(e.target.value as 'ALL' | GroupCode)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
              >
                <option value="ALL">All Groups</option>
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>
              <select
                value={stuGender}
                onChange={(e) => setStuGender(e.target.value as 'ALL' | Gender)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
              >
                <option value="ALL">Boys &amp; Girls</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={offSearch}
                  onChange={(e) => setOffSearch(e.target.value)}
                  placeholder="Search official, post, ID..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line text-xs"
                />
              </div>
              <select
                value={offPost}
                onChange={(e) => setOffPost(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
              >
                <option value="ALL">All Posts</option>
                {distinctOfficialPosts.map((post) => (
                  <option key={post} value={post}>
                    {post}
                  </option>
                ))}
              </select>
              <select
                value={offSubDiv}
                onChange={(e) => setOffSubDiv(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs"
              >
                <option value="ALL">All Jurisdictions</option>
                {distinctOfficialUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2 text-xs shrink-0">
            <button
              type="button"
              onClick={() => {
                if (mode === 'students') {
                  setSelectedStudentIds(new Set(filteredStudents.map((s) => s.id)));
                } else {
                  setSelectedOfficialIds(new Set(filteredOfficials.map((o) => o.id)));
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-surface text-ochre-deep font-semibold hover:bg-surface-strong cursor-pointer"
            >
              Select All Filtered
            </button>
            <button
              type="button"
              onClick={() => {
                if (mode === 'students') setSelectedStudentIds(new Set());
                else setSelectedOfficialIds(new Set());
              }}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-white text-ink-muted font-semibold hover:text-ink cursor-pointer"
            >
              Clear Selection
            </button>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {mode === 'students' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-surface border-b border-line text-[10px] uppercase text-ink-muted">
                <tr>
                  <th className="py-2 px-3 w-10">Pick</th>
                  <th className="py-2 px-3">Chest</th>
                  <th className="py-2 px-3">Student Name</th>
                  <th className="py-2 px-3">Sub-Division &amp; School</th>
                  <th className="py-2 px-3">Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredStudents.map((s) => {
                  const checked = selectedStudentIds.has(s.id);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => handleToggleStudent(s.id)}
                      className={`cursor-pointer transition-colors ${checked ? 'bg-saffron-soft/60' : 'hover:bg-surface/40'}`}
                    >
                      <td className="py-2 px-3 text-saffron">
                        {checked ? <CheckSquare className="size-4" /> : <Square className="size-4 text-ink-muted" />}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-ochre-deep">{s.chestNumber || 'TBA'}</td>
                      <td className="py-2 px-3 font-semibold text-ink">
                        <div className="flex items-center gap-2">
                          {s.photoDataUrl ? (
                            <img
                              src={s.photoDataUrl}
                              alt={s.fullName}
                              loading="lazy"
                              decoding="async"
                              className="size-7 rounded object-cover border border-line shrink-0 bg-surface"
                            />
                          ) : null}
                          <span>{s.fullName}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-ink-muted">
                        <span className="font-semibold text-ink">{s.panchayatName}</span>
                        {s.circleName ? ` (${s.circleName})` : ''} · {s.schoolName}
                      </td>
                      <td className="py-2 px-3 font-mono">
                        Grp {s.groupCode} · {s.gender} {s.subDivisionPosition ? `(${s.subDivisionPosition})` : ''}
                      </td>
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-ink-muted">
                      No students found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-surface border-b border-line text-[10px] uppercase text-ink-muted">
                <tr>
                  <th className="py-2 px-3 w-10">Pick</th>
                  <th className="py-2 px-3">Official ID</th>
                  <th className="py-2 px-3">Official Name</th>
                  <th className="py-2 px-3">Post / Designation</th>
                  <th className="py-2 px-3">Unit / Office</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredOfficials.map((o) => {
                  const checked = selectedOfficialIds.has(o.id);
                  return (
                    <tr
                      key={o.id}
                      onClick={() => handleToggleOfficial(o.id)}
                      className={`cursor-pointer transition-colors ${checked ? 'bg-saffron-soft/60' : 'hover:bg-surface/40'}`}
                    >
                      <td className="py-2 px-3 text-saffron">
                        {checked ? <CheckSquare className="size-4" /> : <Square className="size-4 text-ink-muted" />}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-ochre-deep">{o.officialCode || '—'}</td>
                      <td className="py-2 px-3 font-semibold text-ink">{o.fullName}</td>
                      <td className="py-2 px-3 font-semibold text-ochre-deep">{o.post}</td>
                      <td className="py-2 px-3 text-ink-muted">
                        {o.subDivision} {o.departmentOrUnit ? `· ${o.departmentOrUnit}` : ''}
                      </td>
                    </tr>
                  );
                })}
                {filteredOfficials.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-ink-muted">
                      No active officials found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
