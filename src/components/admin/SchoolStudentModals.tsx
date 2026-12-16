import { useMemo, useState } from 'react';
import { AlertTriangle, Camera, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  ALL_OFFICIAL_DPSC_CIRCLES,
  autoDetectGroup,
  CLASS_OPTIONS,
  getCirclesForSubDivision,
  getEventSelectionLockReason,
  getGroupEventRuleSummary,
  isGymnasticsOlderInSmallerGroup,
  isGymnasticsOnlySelection,
  isGymnasticsYoungerAgeUpEligible,
  isOfficialDpscCircle,
  normalizePenId,
  validateStudentEntry,
} from '../../data/defaults';
import { compressStudentPhoto } from '../../lib/imageCompression';
import type {
  ExtraordinaryOverrideStatus,
  Gender,
  GroupCode,
  PanchayatId,
  PortalConfig,
  RegistrationStatus,
  SchoolRegistration,
  StudentEntry,
  SubDivisionPosition,
} from '../../types/sports';

export function SchoolModal({
  mode,
  initial,
  portalConfig,
  busy,
  onClose,
  onSave,
}: {
  mode: 'create' | 'edit';
  initial?: SchoolRegistration | null;
  portalConfig: PortalConfig;
  busy: boolean;
  onClose: () => void;
  onSave: (data: {
    panchayatId: PanchayatId;
    panchayatName: string;
    schoolName: string;
    udiseCode: string;
    headTeacherName: string;
    headTeacherPhone: string;
    headTeacherEmail: string;
    status: RegistrationStatus;
    adminRemarks: string;
  }) => Promise<void>;
}) {
  const [panchayatId, setPanchayatId] = useState<PanchayatId>(
    initial?.panchayatId || portalConfig.panchayats[0]?.id || 'sub-barasat-sadar'
  );
  const [schoolName, setSchoolName] = useState(initial?.schoolName || '');
  const [udiseCode, setUdiseCode] = useState(initial?.udiseCode || '');
  const [headTeacherName, setHeadTeacherName] = useState(initial?.headTeacherName || '');
  const [headTeacherPhone, setHeadTeacherPhone] = useState(initial?.headTeacherPhone || '');
  const [headTeacherEmail, setHeadTeacherEmail] = useState(initial?.headTeacherEmail || '');
  const [status, setStatus] = useState<RegistrationStatus>(initial?.status || 'approved');
  const [adminRemarks, setAdminRemarks] = useState(initial?.adminRemarks || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const gp = portalConfig.panchayats.find((p) => p.id === panchayatId);
    await onSave({
      panchayatId,
      panchayatName: gp?.name || 'North 24 Parganas Sub-Division',
      schoolName: schoolName.trim(),
      udiseCode: udiseCode.trim(),
      headTeacherName: headTeacherName.trim(),
      headTeacherPhone: headTeacherPhone.trim(),
      headTeacherEmail: headTeacherEmail.trim(),
      status,
      adminRemarks: adminRemarks.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white border border-line rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <h3 className="font-display text-xl font-bold text-ochre-deep">
            {mode === 'create' ? 'Add Sub-Division Batch Directly' : `Edit Batch — ${initial?.refCode}`}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 text-ink-muted hover:text-ink cursor-pointer">
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division *</label>
              <select
                value={panchayatId}
                onChange={(e) => setPanchayatId(e.target.value as PanchayatId)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                {portalConfig.panchayats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} Sub-Division
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">UDISE Code *</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={20}
                value={udiseCode}
                onChange={(e) => setUdiseCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">School Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Head Teacher / TIC *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={headTeacherName}
                onChange={(e) => setHeadTeacherName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Phone *</label>
              <input
                type="tel"
                required
                minLength={6}
                maxLength={24}
                value={headTeacherPhone}
                onChange={(e) => setHeadTeacherPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">School Email</label>
              <input
                type="email"
                maxLength={160}
                value={headTeacherEmail}
                onChange={(e) => setHeadTeacherEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Approval Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RegistrationStatus)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="submitted">Submitted</option>
                <option value="under_review">Under Review</option>
                <option value="approved">Approved</option>
                <option value="action_required">Action Required</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Admin Remarks</label>
              <textarea
                rows={2}
                maxLength={500}
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-line text-sm font-semibold text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Create School' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function StudentModal({
  mode,
  initialStudent,
  registrations,
  portalConfig,
  isAdmin = false,
  busy,
  onClose,
  onSave,
}: {
  mode: 'create' | 'edit';
  initialStudent?: StudentEntry | null;
  registrations: SchoolRegistration[];
  portalConfig: PortalConfig;
  isAdmin?: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (data: {
    registrationId: string;
    fullName: string;
    schoolName: string;
    circleName: string;
    subDivisionPosition: SubDivisionPosition;
    className: string;
    fatherName: string;
    penId: string;
    dob: string;
    gender: Gender;
    groupCode: GroupCode;
    eventIds: string[];
    previousStateParticipations: number;
    chestNumber: string;
    warnings: string[];
    extraordinaryOverride: ExtraordinaryOverrideStatus;
    extraordinaryReason: string;
    photoDataUrl: string;
  }) => Promise<void>;
}) {
  const [registrationId, setRegistrationId] = useState(
    initialStudent?.registrationId || registrations[0]?.id || ''
  );
  const [fullName, setFullName] = useState(initialStudent?.fullName || '');
  const [schoolName, setSchoolName] = useState(
    initialStudent?.schoolName ||
      registrations.find((r) => r.id === (initialStudent?.registrationId || registrations[0]?.id))?.schoolName ||
      ''
  );
  const [circleName, setCircleName] = useState(initialStudent?.circleName || '');
  const [subDivisionPosition, setSubDivisionPosition] = useState<SubDivisionPosition>(
    initialStudent?.subDivisionPosition || '1st'
  );
  const [className, setClassName] = useState(initialStudent?.className || CLASS_OPTIONS[1]);
  const [fatherName, setFatherName] = useState(initialStudent?.fatherName || '');
  const [penId, setPenId] = useState(initialStudent?.penId || '');
  const [dob, setDob] = useState(initialStudent?.dob || '');
  const [gender, setGender] = useState<Gender>(initialStudent?.gender || 'Boys');
  const [groupCode, setGroupCode] = useState<GroupCode>(initialStudent?.groupCode || 'A');
  const [eventIds, setEventIds] = useState<string[]>(initialStudent?.eventIds || []);
  const [prevState, setPrevState] = useState(initialStudent?.previousStateParticipations || 0);
  const [chestNumber, setChestNumber] = useState(initialStudent?.chestNumber || '');
  const [photoDataUrl, setPhotoDataUrl] = useState(initialStudent?.photoDataUrl || '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoKb, setPhotoKb] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [adminOverrideEnabled, setAdminOverrideEnabled] = useState<boolean>(
    initialStudent?.extraordinaryOverride === 'admin_approved'
  );
  const [extraordinaryReason, setExtraordinaryReason] = useState<string>(
    initialStudent?.extraordinaryReason || ''
  );
  const [formErrors, setFormErrors] = useState<string[]>([]);

  const selectedReg = registrations.find((r) => r.id === registrationId);
  const circleSuggestions = useMemo(
    () => (selectedReg ? getCirclesForSubDivision(selectedReg.panchayatName) : []),
    [selectedReg]
  );
  const otherOfficialCircles = useMemo(() => {
    const activeSet = new Set(circleSuggestions);
    return ALL_OFFICIAL_DPSC_CIRCLES.filter((c) => !activeSet.has(c));
  }, [circleSuggestions]);

  const handlePhotoUpload = async (file: File | null) => {
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await compressStudentPhoto(file, 300, 0.7);
      setPhotoDataUrl(res.dataUrl);
      setPhotoKb(res.approxKb);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to process photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const events = portalConfig.events.filter(
    (e) => e.active && e.groupCode === groupCode && (e.gender === 'Both' || e.gender === gender)
  );

  const liveCheck = useMemo(
    () =>
      validateStudentEntry(
        { fullName, schoolName, penId, dob, groupCode, gender, eventIds, previousStateParticipations: prevState },
        portalConfig
      ),
    [fullName, schoolName, penId, dob, groupCode, gender, eventIds, prevState, portalConfig]
  );

  const hasDobViolation = Boolean(dob) && liveCheck.dobViolations.length > 0;
  const isGymYoungerEligible = useMemo(
    () => isGymnasticsYoungerAgeUpEligible({ dob, groupCode, eventIds }, portalConfig),
    [dob, groupCode, eventIds, portalConfig]
  );
  const isGymOlderBlocked = useMemo(
    () => isGymnasticsOlderInSmallerGroup({ dob, groupCode, eventIds }, portalConfig),
    [dob, groupCode, eventIds, portalConfig]
  );
  const wasGymnasticsPending = initialStudent?.extraordinaryOverride === 'gymnastics_pending';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPen = normalizePenId(penId);
    const check = validateStudentEntry(
      {
        fullName,
        schoolName,
        penId: normalizedPen,
        dob,
        groupCode,
        gender,
        eventIds,
        previousStateParticipations: prevState,
      },
      portalConfig
    );
    if (!registrationId) {
      setFormErrors(['Select a Sub-Division submission batch first.']);
      return;
    }

    const dobViolationSet = new Set(check.dobViolations);
    const nonDobErrors = check.errors.filter((err) => !dobViolationSet.has(err));
    const errors = [...nonDobErrors];

    if (!circleName.trim() || !isOfficialDpscCircle(circleName)) {
      errors.unshift('Select the participant’s Circle from the official North 24 Parganas DPSC circle list.');
    }

    let finalOverride: ExtraordinaryOverrideStatus = 'none';
    let finalReason = '';

    if (check.dobViolations.length > 0) {
      if (isGymnasticsOlderInSmallerGroup({ dob, groupCode, eventIds }, portalConfig)) {
        errors.push(...check.dobViolations);
      } else if (isAdmin && adminOverrideEnabled) {
        const cleanReason = extraordinaryReason.trim();
        if (cleanReason.length < 3) {
          errors.push(
            'Enter a mandatory Reason / Remarks (at least 3 characters) to authorize this extraordinary DOB/Group override.'
          );
        } else {
          finalOverride = 'admin_approved';
          finalReason = cleanReason.slice(0, 400);
        }
      } else if (!isAdmin && initialStudent?.extraordinaryOverride === 'admin_approved') {
        // Preserve already Admin-approved override if DPSC official edits unrelated fields (e.g. name spelling)
        finalOverride = 'admin_approved';
        finalReason = (initialStudent.extraordinaryReason || '').trim().slice(0, 400);
      } else {
        errors.push(...check.dobViolations);
        if (!isAdmin) {
          errors.push('Only District Admin can approve Group / Date of Birth violations as an extraordinary case with remarks.');
        } else {
          errors.push('Enable the District Admin Extraordinary Case Override toggle below and enter Remarks to allow this DOB/Group exception.');
        }
      }
    }

    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors([]);
    await onSave({
      registrationId,
      fullName: fullName.trim(),
      schoolName: schoolName.trim(),
      circleName: circleName.trim(),
      subDivisionPosition,
      className: className.trim(),
      fatherName: fatherName.trim(),
      penId: normalizedPen,
      dob,
      gender,
      groupCode,
      eventIds,
      previousStateParticipations: prevState,
      chestNumber: chestNumber.trim(),
      warnings: check.warnings,
      extraordinaryOverride: finalOverride,
      extraordinaryReason: finalReason,
      photoDataUrl: photoDataUrl.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white border border-line rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <h3 className="font-display text-xl font-bold text-ochre-deep">
            {mode === 'create' ? 'Add Competitor Student' : `Edit Student — ${initialStudent?.fullName}`}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 text-ink-muted hover:text-ink cursor-pointer">
            <X className="size-5" />
          </button>
        </div>

        {formErrors.length > 0 && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
            {formErrors.map((err) => (
              <p key={err}>• {err}</p>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division Submission Batch *</label>
              <select
                value={registrationId}
                disabled={mode === 'edit'}
                onChange={(e) => setRegistrationId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm disabled:bg-surface"
              >
                {registrations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.panchayatName} Sub-Division — {r.schoolName} ({r.refCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Full Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Participant&apos;s School Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Primary School Name"
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division Qualifier Position *</label>
              <select
                value={subDivisionPosition}
                onChange={(e) => setSubDivisionPosition(e.target.value as SubDivisionPosition)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="1st">1st Position (Sub-Division Champion)</option>
                <option value="2nd">2nd Position (Sub-Division Runner-Up)</option>
                <option value="">Unspecified</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Circle Name (Official DPSC List) *
              </label>
              <select
                required
                value={circleName}
                onChange={(e) => setCircleName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="">-- Select Official Circle (Required) --</option>
                {circleSuggestions.length > 0 && (
                  <optgroup label={`${selectedReg?.panchayatName || 'Sub-Division'} Circles`}>
                    {circleSuggestions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherOfficialCircles.length > 0 && (
                  <optgroup label="Other North 24 Parganas DPSC Circles">
                    {otherOfficialCircles.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Father&apos;s Name</label>
              <input
                type="text"
                maxLength={120}
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Class *</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                {CLASS_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-ink-muted">Banglarshiksha ID / PEN *</label>
                <button
                  type="button"
                  onClick={() => setPenId('NA')}
                  className="text-[10px] font-bold text-saffron hover:underline cursor-pointer"
                >
                  Write NA
                </button>
              </div>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                placeholder="ID or write NA if unavailable"
                value={penId}
                onChange={(e) => setPenId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
              <p className="text-[10px] text-ink-muted mt-0.5">Mandatory — write NA if unavailable now</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Date of Birth *</label>
              <input
                type="date"
                required
                value={dob}
                onChange={(e) => {
                  const val = e.target.value;
                  setDob(val);
                  const currentGrp = portalConfig.groups.find((g) => g.code === groupCode);
                  const keepYoungerHigherGymGroup =
                    groupCode !== 'A' &&
                    isGymnasticsOnlySelection(eventIds, portalConfig.events) &&
                    Boolean(currentGrp?.dobMax && /^\d{4}-\d{2}-\d{2}$/.test(val) && val > currentGrp.dobMax);
                  if (keepYoungerHigherGymGroup) return;
                  const det = autoDetectGroup(val, portalConfig.groups);
                  if (det && det !== groupCode && !adminOverrideEnabled) {
                    setGroupCode(det);
                    setEventIds([]);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Chest Number</label>
              <input
                type="text"
                maxLength={24}
                placeholder="e.g. A101"
                value={chestNumber}
                onChange={(e) => setChestNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Group *</label>
              <select
                value={groupCode}
                onChange={(e) => {
                  setGroupCode(e.target.value as GroupCode);
                  setEventIds([]);
                }}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="A">Group A</option>
                <option value="B">Group B</option>
                <option value="C">Group C</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Gender *</label>
              <select
                value={gender}
                onChange={(e) => {
                  const nextGender = e.target.value as Gender;
                  setGender(nextGender);
                  setEventIds((prev) =>
                    prev.filter((eid) => {
                      const ev = portalConfig.events.find((item) => item.id === eid);
                      return ev && (ev.gender === 'Both' || ev.gender === nextGender);
                    })
                  );
                }}
                className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm"
              >
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-muted mb-1">Prev. State Participations</label>
              <input
                type="number"
                min={0}
                max={5}
                value={prevState}
                onChange={(e) => setPrevState(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono"
              />
            </div>

            {/* Student Photo Upload (Client-side Canvas compression max 300x300, JPEG 0.7) */}
            <div className="sm:col-span-2 rounded-xl border border-line bg-surface/60 p-3.5">
              <div className="flex flex-wrap items-center gap-3.5">
                <div className="size-14 rounded-lg border border-line bg-white overflow-hidden flex items-center justify-center shrink-0">
                  {photoDataUrl ? (
                    <img
                      src={photoDataUrl}
                      alt={fullName || 'Student photo'}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  ) : (
                    <Camera className="size-5 text-ink-muted/60" />
                  )}
                </div>
                <div className="flex-1 min-w-[160px] space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-ochre-deep">Student Photo</span>
                    {photoDataUrl && (
                      <span className="text-[10px] font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        Saved{photoKb ? ` · ~${photoKb} KB` : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Auto-resized to max 300×300px JPEG (quality 0.7) for Firestore, ID cards &amp; PDFs.
                  </p>
                  {photoError && <p className="text-[11px] font-semibold text-red-700">{photoError}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-saffron/40 text-xs font-semibold text-ochre-deep hover:bg-saffron-soft cursor-pointer">
                    {photoBusy ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin text-saffron" />
                        Compressing...
                      </>
                    ) : (
                      <>
                        <Camera className="size-3.5 text-saffron" />
                        {photoDataUrl ? 'Replace' : 'Upload Photo'}
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={photoBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        void handlePhotoUpload(file);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoDataUrl('');
                        setPhotoKb(null);
                        setPhotoError(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Gymnastics Younger-Playing-Up Eligible Notice */}
          {isGymYoungerEligible && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950">
              <p className="font-bold text-emerald-900">
                ✓ Gymnastics Age-Up Rule Applied (Eligible)
              </p>
              <p className="mt-0.5 text-emerald-800">
                This younger participant is permitted to compete above their age group in Group {groupCode} Gymnastics without any override.
              </p>
            </div>
          )}

          {/* DOB / Group Violation & Admin-Only Extraordinary Override Panel */}
          {(hasDobViolation || wasGymnasticsPending) && (
            <div
              className={`rounded-xl border p-4 space-y-3 text-xs ${
                isAdmin && !isGymOlderBlocked ? 'bg-amber-50/80 border-amber-300 text-amber-950' : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="size-4 text-red-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-red-900">
                    {wasGymnasticsPending
                      ? 'Gymnastics Extraordinary Case Submitted by Convenor (Pending District Admin Approval)'
                      : 'Date of Birth / Age Group Rule Violation Detected'}
                  </p>
                  {liveCheck.dobViolations.map((msg) => (
                    <p key={msg} className="text-red-800">
                      • {msg}
                    </p>
                  ))}
                </div>
              </div>

              {isGymOlderBlocked ? (
                <p className="font-semibold text-red-800 pt-1 border-t border-red-200">
                  Prohibited by Gymnastics Rule: Only a younger participant can compete above their age group. An older participant cannot participate in a smaller age group (no override permitted).
                </p>
              ) : isAdmin ? (
                <div className="pt-2 border-t border-amber-200 space-y-2.5">
                  <label className="flex items-start gap-2 font-bold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminOverrideEnabled}
                      onChange={(e) => setAdminOverrideEnabled(e.target.checked)}
                      className="mt-0.5 accent-emerald-700"
                    />
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="size-4 text-emerald-700 shrink-0" />
                      Approve as District Admin Extraordinary Case Override (with mandatory Reason / Remarks)
                    </span>
                  </label>
                  {adminOverrideEnabled && (
                    <div>
                      <label className="block text-xs font-semibold text-ochre-deep mb-1">
                        Extraordinary Case Reason / Remarks (Mandatory) *
                      </label>
                      <textarea
                        rows={2}
                        maxLength={400}
                        required
                        value={extraordinaryReason}
                        onChange={(e) => setExtraordinaryReason(e.target.value)}
                        placeholder="State the official reason / remarks authorizing this DOB/Group extraordinary exception..."
                        className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-white text-xs text-ink focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-semibold text-red-800 pt-1 border-t border-red-200">
                  Only District Admin can approve Group / Date of Birth violations as an extraordinary case with remarks.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-ink-muted">
                Events for Group {groupCode} ({gender}) *
              </label>
              <span className="text-[11px] font-semibold text-saffron">
                {groupCode === 'A' ? 'Max 2 Track/Field OR Yoga' : 'Max 2 Track/Field OR Yoga OR Gymnastics'}
              </span>
            </div>
            <p className="text-[11px] text-ink-muted bg-surface border border-line rounded-lg px-2.5 py-1.5">
              {getGroupEventRuleSummary(groupCode)}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {events.map((ev) => {
                const checked = eventIds.includes(ev.id);
                const lockReason = getEventSelectionLockReason(ev, eventIds, groupCode, portalConfig.events);
                const disabled = Boolean(lockReason) && !checked;
                return (
                  <label
                    key={ev.id}
                    title={lockReason || undefined}
                    className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs ${
                      checked
                        ? 'bg-saffron-soft border-saffron text-ochre-deep font-semibold cursor-pointer'
                        : disabled
                          ? 'bg-surface/60 border-line/70 text-ink-muted opacity-60 cursor-not-allowed'
                          : 'border-line hover:bg-surface cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() =>
                        setEventIds((prev) => {
                          if (prev.includes(ev.id)) return prev.filter((x) => x !== ev.id);
                          const reason = getEventSelectionLockReason(ev, prev, groupCode, portalConfig.events);
                          if (reason) return prev;
                          return [...prev, ev.id];
                        })
                      }
                      className="mt-0.5 accent-saffron disabled:cursor-not-allowed"
                    />
                    <span className="min-w-0">
                      <span className="block leading-tight">
                        {ev.id === 'a-shuttle-race' ? `${ev.name} (Crouch / Normal)` : ev.name}
                      </span>
                      {disabled && lockReason && (
                        <span className="block text-[10px] font-normal text-red-700 mt-0.5">{lockReason}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-line text-sm font-semibold text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Add Student' : 'Save Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
