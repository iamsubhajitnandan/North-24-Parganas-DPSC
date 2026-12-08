import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  Download,
  FileDown,
  MapPin,
  Plus,
  QrCode,
  Search,
  Square,
  Users,
} from 'lucide-react';
import { CIRCLE_TEACHER_DIRECTORY, CIRCLE_TEACHER_SCHOOLS } from '../../data/teacherDirectory';
import {
  CIRCLE_SPORTS_DEFAULTS,
  DPSC_MEMO_ORDER_TEXT,
  generateManualAttendanceSheetPdf,
  type AttendanceSheetKind,
  type AttendanceSportsType,
  type ManualAttendanceRow,
} from '../../lib/attendanceSheetPdf';
import {
  OFFICIAL_MEET_LOGO_PATH,
  PDF_FONT_STYLE_OPTIONS,
  type PdfFontStyle,
} from '../../lib/pdfExport';
import type {
  PanchayatId,
  PortalConfig,
  SchoolRegistration,
  StudentEntry,
  TeacherAttendanceRecord,
} from '../../types/sports';

const ANCHAL_SCHOOLS_STORAGE_KEY = 'gec2026_anchal_selected_schools_v1';

function loadSavedAnchalSchools(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ANCHAL_SCHOOLS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAnchalSchools(map: Record<string, string[]>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANCHAL_SCHOOLS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function formatDateInputToReadable(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  if (Number.isNaN(dateObj.getTime())) return isoDate;
  const day = dateObj.getDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? 'st'
      : day % 10 === 2 && day !== 12
      ? 'nd'
      : day % 10 === 3 && day !== 13
      ? 'rd'
      : 'th';
  const monthName = dateObj.toLocaleString('en-US', { month: 'long' });
  return `${String(day).padStart(2, '0')}${suffix} ${monthName} ${y}`;
}

export function ManualAttendanceSheetGenerator({
  portalConfig,
  registrations = [],
  students = [],
  teachers = [],
}: {
  portalConfig: PortalConfig;
  registrations?: SchoolRegistration[];
  students?: StudentEntry[];
  teachers?: TeacherAttendanceRecord[];
}) {
  const [sportsType, setSportsType] = useState<AttendanceSportsType>('circle');
  const [circleDate, setCircleDate] = useState<string>(CIRCLE_SPORTS_DEFAULTS.date);
  const [circleVenue, setCircleVenue] = useState<string>(CIRCLE_SPORTS_DEFAULTS.venue);

  const [anchalDate, setAnchalDate] = useState<string>('28th November 2026');
  const [anchalDatePicker, setAnchalDatePicker] = useState<string>('2026-11-28');
  const [anchalVenue, setAnchalVenue] = useState<string>('');

  const [selectedAnchalId, setSelectedAnchalId] = useState<PanchayatId | 'ALL'>(
    portalConfig.panchayats[0]?.id || 'gp-1'
  );
  const [convenorName, setConvenorName] = useState<string>('');

  const [savedSchoolsByAnchal, setSavedSchoolsByAnchal] = useState<Record<string, string[]>>(() =>
    loadSavedAnchalSchools()
  );
  const [schoolSearch, setSchoolSearch] = useState('');
  const [customSchoolInput, setCustomSchoolInput] = useState('');
  const [customSchools, setCustomSchools] = useState<string[]>([]);

  const [blankRowsCount, setBlankRowsCount] = useState<number>(4);
  const [pageBreakPerSchool, setPageBreakPerSchool] = useState<boolean>(false);
  const [fontStyle, setFontStyle] = useState<PdfFontStyle>('modern-athletic');
  const [busyKind, setBusyKind] = useState<AttendanceSheetKind | 'both' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeAnchal = useMemo(
    () => portalConfig.panchayats.find((p) => p.id === selectedAnchalId),
    [portalConfig.panchayats, selectedAnchalId]
  );

  const activeAnchalName =
    selectedAnchalId === 'ALL'
      ? 'All 7 Anchals (Gaighata East Circle)'
      : activeAnchal?.name || 'CHANDPARA';

  // Auto-fill convenor name when Anchal changes using official Anchal Convenor directory
  useEffect(() => {
    if (selectedAnchalId === 'ALL') {
      setConvenorName('');
      return;
    }
    const matchingReg = registrations.find(
      (r) => r.panchayatId === selectedAnchalId && (r.coordinatorName || r.headTeacherName)
    );
    setConvenorName(
      activeAnchal?.convenorName || matchingReg?.coordinatorName || matchingReg?.headTeacherName || ''
    );
  }, [selectedAnchalId, activeAnchal, registrations]);

  // Build master merged teacher roster (507 official directory + extra logged teachers)
  const mergedTeachers = useMemo(() => {
    const rows: ManualAttendanceRow[] = CIRCLE_TEACHER_DIRECTORY.map((t) => ({
      teacherName: t.teacherName,
      designation: t.designation,
      schoolName: t.schoolName,
    }));
    const seen = new Set(
      rows.map((r) => `${r.teacherName.trim().toLowerCase()}__${r.schoolName.trim().toLowerCase()}`)
    );
    teachers.forEach((rec) => {
      const name = rec.teacherName.trim();
      const sch = rec.schoolOrUnit.trim();
      if (!name || !sch) return;
      const key = `${name.toLowerCase()}__${sch.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        rows.push({
          teacherName: name,
          designation: rec.designation || 'AT',
          schoolName: sch,
        });
      }
    });
    return rows;
  }, [teachers]);

  // Identify schools already associated with the selected Anchal from registrations/students/teachers
  const anchalLinkedSchoolsSet = useMemo(() => {
    const set = new Set<string>();
    if (selectedAnchalId === 'ALL') return set;
    const anchalNameUpper = (activeAnchal?.name || '').trim().toUpperCase();

    students.forEach((s) => {
      if (s.panchayatId === selectedAnchalId && s.schoolName.trim()) {
        set.add(s.schoolName.trim().toUpperCase());
      }
    });
    registrations.forEach((r) => {
      if (r.panchayatId === selectedAnchalId && r.schoolName.trim()) {
        set.add(r.schoolName.trim().toUpperCase());
      }
    });
    teachers.forEach((t) => {
      if (
        anchalNameUpper &&
        (t.panchayatName || '').trim().toUpperCase().includes(anchalNameUpper) &&
        t.schoolOrUnit.trim()
      ) {
        set.add(t.schoolOrUnit.trim().toUpperCase());
      }
    });
    return set;
  }, [selectedAnchalId, activeAnchal, students, registrations, teachers]);

  // Full list of selectable schools with teacher counts
  const allSchoolOptions = useMemo(() => {
    const countMap = new Map<string, number>();
    const canonicalNames = new Map<string, string>();

    const registerSchool = (rawName: string) => {
      const trimmed = rawName.trim();
      if (!trimmed) return;
      const upper = trimmed.toUpperCase();
      if (!canonicalNames.has(upper)) {
        canonicalNames.set(upper, trimmed);
      }
      if (!countMap.has(upper)) {
        countMap.set(upper, 0);
      }
    };

    CIRCLE_TEACHER_SCHOOLS.forEach(registerSchool);
    mergedTeachers.forEach((t) => {
      const upper = t.schoolName.trim().toUpperCase();
      registerSchool(t.schoolName);
      countMap.set(upper, (countMap.get(upper) || 0) + 1);
    });
    customSchools.forEach(registerSchool);

    if (selectedAnchalId !== 'ALL') {
      students
        .filter((s) => s.panchayatId === selectedAnchalId)
        .forEach((s) => registerSchool(s.schoolName));
    }

    return Array.from(canonicalNames.entries())
      .map(([upper, name]) => ({
        name,
        upper,
        teacherCount: countMap.get(upper) || 0,
        linkedToAnchal: anchalLinkedSchoolsSet.has(upper),
      }))
      .sort((a, b) => {
        if (a.linkedToAnchal !== b.linkedToAnchal) return a.linkedToAnchal ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [mergedTeachers, customSchools, selectedAnchalId, students, anchalLinkedSchoolsSet]);

  const selectedSchools = useMemo(() => {
    const saved = savedSchoolsByAnchal[selectedAnchalId];
    if (Array.isArray(saved)) return saved;
    if (selectedAnchalId === 'ALL') return allSchoolOptions.map((s) => s.name);
    // Default to schools linked to this Anchal if any exist
    const linked = allSchoolOptions.filter((s) => s.linkedToAnchal).map((s) => s.name);
    return linked;
  }, [savedSchoolsByAnchal, selectedAnchalId, allSchoolOptions]);

  const selectedSchoolsUpperSet = useMemo(
    () => new Set(selectedSchools.map((s) => s.trim().toUpperCase())),
    [selectedSchools]
  );

  const updateSelectedSchools = (nextList: string[]) => {
    setSavedSchoolsByAnchal((prev) => {
      const updated = { ...prev, [selectedAnchalId]: nextList };
      saveAnchalSchools(updated);
      return updated;
    });
  };

  const toggleSchool = (schoolName: string) => {
    const upper = schoolName.trim().toUpperCase();
    if (selectedSchoolsUpperSet.has(upper)) {
      updateSelectedSchools(selectedSchools.filter((s) => s.trim().toUpperCase() !== upper));
    } else {
      updateSelectedSchools([...selectedSchools, schoolName]);
    }
  };

  const filteredSchoolOptions = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return allSchoolOptions;
    return allSchoolOptions.filter((s) => s.name.toLowerCase().includes(q));
  }, [allSchoolOptions, schoolSearch]);

  const handleAddCustomSchool = () => {
    const clean = customSchoolInput.trim().toUpperCase();
    if (clean.length < 2) return;
    if (!customSchools.includes(clean)) {
      setCustomSchools((prev) => [...prev, clean]);
    }
    if (!selectedSchoolsUpperSet.has(clean)) {
      updateSelectedSchools([...selectedSchools, clean]);
    }
    setCustomSchoolInput('');
  };

  // Matching teacher rows for currently selected schools
  const selectedTeacherRows = useMemo(() => {
    if (selectedSchools.length === 0) return [];
    return mergedTeachers
      .filter((t) => selectedSchoolsUpperSet.has(t.schoolName.trim().toUpperCase()))
      .sort(
        (a, b) =>
          a.schoolName.localeCompare(b.schoolName) ||
          (a.designation === 'HT' ? -1 : b.designation === 'HT' ? 1 : 0) ||
          a.teacherName.localeCompare(b.teacherName)
      );
  }, [mergedTeachers, selectedSchools.length, selectedSchoolsUpperSet]);

  const effectiveDate = sportsType === 'circle' ? circleDate.trim() : anchalDate.trim();
  const effectiveVenue = sportsType === 'circle' ? circleVenue.trim() : anchalVenue.trim();

  const validateBeforeGenerate = (): string | null => {
    if (sportsType === 'anchal' && !effectiveDate) {
      return 'Please enter the Date of Anchal Sports before generating the PDF.';
    }
    if (sportsType === 'anchal' && !effectiveVenue) {
      return 'Please enter the Place / Venue of Anchal Sports before generating the PDF.';
    }
    if (selectedSchools.length === 0 && blankRowsCount <= 0) {
      return 'Please select at least one school of this Anchal (or set Blank Manual Rows > 0).';
    }
    return null;
  };

  const handleDownload = async (mode: AttendanceSheetKind | 'both') => {
    setNotice(null);
    const err = validateBeforeGenerate();
    if (err) {
      setNotice(err);
      return;
    }

    setBusyKind(mode);
    try {
      const baseParams = {
        sportsType,
        eventDate: effectiveDate || CIRCLE_SPORTS_DEFAULTS.date,
        venue: effectiveVenue || CIRCLE_SPORTS_DEFAULTS.venue,
        anchalId: selectedAnchalId,
        anchalName: activeAnchalName,
        schoolNames: selectedSchools,
        convenorName: convenorName.trim(),
        rows: selectedTeacherRows,
        blankRowsCount,
        pageBreakPerSchool,
        fontStyle,
        config: portalConfig,
      };

      if (mode === 'both') {
        await generateManualAttendanceSheetPdf({ ...baseParams, sheetKind: 'arrival' });
        await new Promise((r) => window.setTimeout(r, 350));
        await generateManualAttendanceSheetPdf({ ...baseParams, sheetKind: 'departure' });
        setNotice(
          `Downloaded separate Arrival & Departure Attendance PDFs for ${activeAnchalName} (${selectedSchools.length} school${selectedSchools.length === 1 ? '' : 's'}, ${selectedTeacherRows.length} teachers).`
        );
      } else {
        const res = await generateManualAttendanceSheetPdf({ ...baseParams, sheetKind: mode });
        setNotice(`Generated ${res.filename} with Official Circle Logo, QR Code, Signatures & DPSC Memo on every page.`);
      }
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <div className="bg-white border-2 border-ochre-deep/25 rounded-xl p-6 space-y-5">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-line">
        <div className="flex items-start gap-3.5">
          <div className="hidden sm:flex items-center justify-center w-16 h-16 rounded-lg border border-line bg-white p-1 shrink-0">
            <img
              src={OFFICIAL_MEET_LOGO_PATH}
              alt="Gaighata East Circle Sports Official Logo"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain"
            />
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-saffron uppercase tracking-wide">
              <ClipboardCheck className="size-4" />
              Official DPSC Manual Attendance Register · Arrival &amp; Departure PDFs
            </div>
            <h3 className="font-display text-xl font-extrabold text-ochre-deep">
              Manual Attendance Sheet Generator (Circle Sports &amp; Anchal / GP Sports)
            </h3>
            <p className="text-xs text-ink-muted max-w-3xl leading-relaxed">
              Generates separate <strong>Arrival</strong> and <strong>Departure</strong> attendance PDFs with the Circle Logo &amp; Verification QR Code on top of every page, single signature block for <strong>Sri Subhankar Basu, Sub-Inspector of Schools, Gaighata East Circle</strong> on Circle Sports sheets (and SI + Anchal Convenor signatures on Anchal Sports sheets), and the official <strong>DPSC Memo No. 7402/Sports (26/11/2026)</strong> order on every page.
            </p>
          </div>
        </div>
      </div>

      {/* Step 1: Sports Type, Date & Venue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 space-y-2">
          <label className="block text-xs font-bold text-ochre-deep uppercase tracking-wide">
            1. Select Sports Type
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSportsType('circle')}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                sportsType === 'circle'
                  ? 'border-saffron bg-saffron-soft/75 ring-1 ring-saffron'
                  : 'border-line bg-white hover:bg-surface'
              }`}
            >
              <p className="text-sm font-bold text-ochre-deep">Circle Sports</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                03rd Dec 2026 · Dhukuria High School Play Ground
              </p>
            </button>
            <button
              type="button"
              onClick={() => setSportsType('anchal')}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                sportsType === 'anchal'
                  ? 'border-saffron bg-saffron-soft/75 ring-1 ring-saffron'
                  : 'border-line bg-white hover:bg-surface'
              }`}
            >
              <p className="text-sm font-bold text-ochre-deep">Anchal (GP) Sports</p>
              <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Custom Anchal date &amp; venue for each Gram Panchayat
              </p>
            </button>
          </div>
        </div>

        {/* Dynamic Date & Place Fields */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface border border-line rounded-lg p-3.5">
          {sportsType === 'circle' ? (
            <>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ochre-deep mb-1">
                  <Calendar className="size-3.5 text-saffron" />
                  Circle Sports Date
                </label>
                <input
                  type="text"
                  value={circleDate}
                  onChange={(e) => setCircleDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ochre-deep mb-1">
                  <MapPin className="size-3.5 text-saffron" />
                  Place / Ground
                </label>
                <input
                  type="text"
                  value={circleVenue}
                  onChange={(e) => setCircleVenue(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ochre-deep mb-1">
                  <Calendar className="size-3.5 text-saffron" />
                  Date of Anchal Sports <span className="text-red-600">*</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="date"
                    value={anchalDatePicker}
                    onChange={(e) => {
                      setAnchalDatePicker(e.target.value);
                      if (e.target.value) {
                        setAnchalDate(formatDateInputToReadable(e.target.value));
                      }
                    }}
                    className="w-36 px-2 py-2 rounded-lg border border-line bg-white text-xs text-ink shrink-0"
                    title="Pick date"
                  />
                  <input
                    type="text"
                    value={anchalDate}
                    onChange={(e) => setAnchalDate(e.target.value)}
                    placeholder="e.g. 28th November 2026"
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ink"
                  />
                </div>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ochre-deep mb-1">
                  <MapPin className="size-3.5 text-saffron" />
                  Place / Venue of Anchal Sports <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={anchalVenue}
                  onChange={(e) => setAnchalVenue(e.target.value)}
                  placeholder="Enter ground / school venue name..."
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Step 2: Select Anchal (7 GP) & Convenor + Format Options */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${sportsType === 'anchal' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
        <div>
          <label className="block text-xs font-bold text-ochre-deep mb-1">
            2. Select Anchal (7 Gram Panchayats)
          </label>
          <select
            value={selectedAnchalId}
            onChange={(e) => setSelectedAnchalId(e.target.value as PanchayatId | 'ALL')}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep"
          >
            {portalConfig.panchayats.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.nameBn})
              </option>
            ))}
            <option value="ALL">All 7 Anchals (Full Circle)</option>
          </select>
        </div>

        {sportsType === 'anchal' && (
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">
              Anchal Convenor Name (Optional)
            </label>
            <input
              type="text"
              value={convenorName}
              onChange={(e) => setConvenorName(e.target.value)}
              placeholder="Prints above Convenor sign"
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm text-ink"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-ink-muted mb-1">
            PDF Font Style
          </label>
          <select
            value={fontStyle}
            onChange={(e) => setFontStyle(e.target.value as PdfFontStyle)}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-medium text-ink"
          >
            {PDF_FONT_STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink-muted mb-1">
            Extra Blank Manual Rows
          </label>
          <select
            value={blankRowsCount}
            onChange={(e) => setBlankRowsCount(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-mono text-ink"
          >
            <option value={0}>0 Blank Rows (Listed Only)</option>
            <option value={3}>+3 Blank Rows</option>
            <option value={4}>+4 Blank Rows</option>
            <option value={6}>+6 Blank Rows</option>
            <option value={10}>+10 Blank Rows</option>
            <option value={15}>+15 Blank Rows</option>
          </select>
        </div>
      </div>

      {/* Step 3: Select Schools of the Anchal */}
      <div className="border border-line rounded-xl overflow-hidden">
        <div className="bg-surface px-4 py-3 border-b border-line flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-ochre-deep flex items-center gap-1.5">
              <Building2 className="size-3.5 text-saffron" />
              3. Select School Name(s) under {activeAnchalName}
            </p>
            <p className="text-[11px] text-ink-muted">
              Tick one or more schools belonging to this Anchal — your selection per Anchal is saved automatically on this device.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-bold text-ochre-deep bg-white border border-line px-2.5 py-1 rounded-md tabular-nums">
              {selectedSchools.length} Schools · {selectedTeacherRows.length} Teachers
            </span>
            <button
              type="button"
              onClick={() => updateSelectedSchools(filteredSchoolOptions.map((s) => s.name))}
              className="px-2.5 py-1 rounded-md border border-line bg-white font-semibold text-ochre-deep hover:bg-saffron-soft cursor-pointer"
            >
              Select Filtered ({filteredSchoolOptions.length})
            </button>
            <button
              type="button"
              onClick={() => updateSelectedSchools([])}
              className="px-2.5 py-1 rounded-md border border-line bg-white font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        {/* School Search + Add Custom School */}
        <div className="p-3 bg-white border-b border-line flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={schoolSearch}
              onChange={(e) => setSchoolSearch(e.target.value)}
              placeholder={`Search from ${allSchoolOptions.length} Circle schools (e.g. CHANDPARA, ANANDAPARA, DHUKURIA...)`}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-line text-xs text-ink focus:outline-none focus:border-saffron"
            />
          </div>
          <div className="flex gap-1.5 sm:w-80">
            <input
              type="text"
              value={customSchoolInput}
              onChange={(e) => setCustomSchoolInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomSchool();
                }
              }}
              placeholder="Add other school name..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-line text-xs text-ink"
            />
            <button
              type="button"
              onClick={handleAddCustomSchool}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="size-3.5" />
              Add
            </button>
          </div>
        </div>

        {/* Scrollable School Checkboxes */}
        <div className="max-h-56 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 bg-white">
          {filteredSchoolOptions.map((sch) => {
            const checked = selectedSchoolsUpperSet.has(sch.upper);
            return (
              <button
                key={sch.upper}
                type="button"
                onClick={() => toggleSchool(sch.name)}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                  checked
                    ? 'border-saffron bg-saffron-soft/70 text-ochre-deep font-semibold'
                    : 'border-line bg-white hover:bg-surface text-ink'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {checked ? (
                    <CheckSquare className="size-4 text-saffron shrink-0" />
                  ) : (
                    <Square className="size-4 text-ink-muted shrink-0" />
                  )}
                  <span className="truncate">{sch.name}</span>
                </span>
                <span className="font-mono text-[10px] text-ink-muted whitespace-nowrap shrink-0 tabular-nums">
                  {sch.teacherCount} T
                </span>
              </button>
            );
          })}
          {filteredSchoolOptions.length === 0 && (
            <p className="col-span-full text-center text-xs text-ink-muted py-4">
              No school matched &ldquo;{schoolSearch}&rdquo;. Use &ldquo;Add other school name&rdquo; above to include it.
            </p>
          )}
        </div>

        {/* Multi-school pagination option */}
        {selectedSchools.length > 1 && (
          <div className="px-4 py-2.5 bg-surface/70 border-t border-line flex items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={pageBreakPerSchool}
                onChange={(e) => setPageBreakPerSchool(e.target.checked)}
                className="accent-saffron"
              />
              Start each selected school on a separate page (ideal for school-wise distribution)
            </label>
          </div>
        )}
      </div>

      {/* Mandatory Memo & Page Structure Preview */}
      <div className="rounded-lg border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ochre-deep">
          <span className="inline-flex items-center gap-1.5">
            <QrCode className="size-3.5 text-saffron" />
            Printed on Every Page: Circle Logo · QR Code ·{' '}
            {sportsType === 'circle'
              ? 'SI of Schools (Sri Subhankar Basu) Sign Only'
              : 'SI of Schools Sign · Anchal Convenor Sign'}{' '}
            · DPSC Order
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
            <Users className="size-3.5 text-saffron" />
            {selectedTeacherRows.length} Auto-Filled + {blankRowsCount} Blank Rows
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-amber-950/90">
          <strong>Mandatory DPSC Memo Text:</strong> {DPSC_MEMO_ORDER_TEXT}
        </p>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-surface border border-saffron/40 text-xs font-medium text-ochre-deep">
          {notice}
        </div>
      )}

      {/* Step 4: Separate Arrival & Departure PDF Download Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-xs text-ink-muted">
          Arrival and Departure attendance sheets are generated as <strong>two separate PDF files</strong>.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyKind !== null}
            onClick={() => void handleDownload('arrival')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs sm:text-sm font-bold hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <Download className="size-4" />
            {busyKind === 'arrival' ? 'Generating Arrival PDF...' : 'Download ARRIVAL PDF'}
          </button>

          <button
            type="button"
            disabled={busyKind !== null}
            onClick={() => void handleDownload('departure')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-saffron text-white text-xs sm:text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer"
          >
            <Download className="size-4" />
            {busyKind === 'departure' ? 'Generating Departure PDF...' : 'Download DEPARTURE PDF'}
          </button>

          <button
            type="button"
            disabled={busyKind !== null}
            onClick={() => void handleDownload('both')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-xs sm:text-sm font-bold hover:bg-ochre-dark disabled:opacity-60 cursor-pointer"
          >
            <FileDown className="size-4 text-gold" />
            {busyKind === 'both' ? 'Downloading Both PDFs...' : 'Download Both (2 PDFs)'}
          </button>
        </div>
      </div>
    </div>
  );
}
