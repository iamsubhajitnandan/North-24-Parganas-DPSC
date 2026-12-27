import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Printer,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  calcPercent,
  type CounselingCandidate,
  type GuardianRelation,
  type VerificationQualifications,
} from '../../data/counselingData';

export interface VerificationSavePayload {
  sl: number;
  patch: {
    name: string;
    relationType: GuardianRelation;
    guardianName: string;
    address: string;
    contactNo: string;
    email: string;
    roll: string;
    rank: number;
    dob: string;
    caste: string;
    qualifications: VerificationQualifications;
    verificationRemarks: string;
    verifiedByName: string;
    verifiedByDesignation: string;
  };
  forwardToCounseling: boolean;
  openPrintAfter: boolean;
}

const QUAL_ROWS: Array<{ label: string; key: keyof VerificationQualifications }> = [
  { label: 'A) Madhyamik', key: 'madhyamik' },
  { label: 'B) Higher secondary', key: 'hs' },
  { label: 'C) Graduation', key: 'graduation' },
  { label: 'D) Training', key: 'training' },
];

const CASTE_OPTIONS = ['GENERAL', 'SC', 'ST', 'OBC', 'OBC-A', 'OBC-B', 'EWS'];

export function VerificationDeskPanel({
  candidates,
  selectedSl,
  onSelectSl,
  verifierAuthorityName,
  verifierDesignation,
  isAdmin,
  saving,
  onSaveVerification,
  onPrintSelfVerification,
  onPrintAllSelfVerifications,
}: {
  candidates: CounselingCandidate[];
  selectedSl: number;
  onSelectSl: (sl: number) => void;
  verifierAuthorityName: string;
  verifierDesignation: string;
  isAdmin: boolean;
  saving: boolean;
  onSaveVerification: (payload: VerificationSavePayload) => Promise<boolean>;
  onPrintSelfVerification?: (candidate: CounselingCandidate) => void;
  onPrintAllSelfVerifications?: () => void;
}) {
  const [queueFilter, setQueueFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [search, setSearch] = useState('');

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.sl === selectedSl) || candidates[0] || null,
    [candidates, selectedSl]
  );

  // Editable Form State (Sl. No. 1–9)
  const [name, setName] = useState('');
  const [relationType, setRelationType] = useState<GuardianRelation>('S/o');
  const [guardianName, setGuardianName] = useState('');
  const [address, setAddress] = useState('');
  const [contactNo, setContactNo] = useState('');
  const [email, setEmail] = useState('');
  const [roll, setRoll] = useState('');
  const [rankStr, setRankStr] = useState('');
  const [dob, setDob] = useState('');
  const [caste, setCaste] = useState('GENERAL');
  const [qualifications, setQualifications] = useState<VerificationQualifications>({
    madhyamik: { marksObtained: '', fullMarks: '', percent: '' },
    hs: { marksObtained: '', fullMarks: '', percent: '' },
    graduation: { marksObtained: '', fullMarks: '', percent: '' },
    training: { marksObtained: '', fullMarks: '', percent: '' },
  });
  const [remarks, setRemarks] = useState('');
  const [authorityName, setAuthorityName] = useState(verifierAuthorityName);
  const [authorityDesignation, setAuthorityDesignation] = useState(verifierDesignation);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  useEffect(() => {
    if (!selectedCandidate) return;
    setName(selectedCandidate.name || '');
    setRelationType(selectedCandidate.relationType || (selectedCandidate.gender === 'FEMALE' ? 'D/o' : 'S/o'));
    setGuardianName(selectedCandidate.guardianName || '');
    setAddress(selectedCandidate.address || '');
    setContactNo(selectedCandidate.contactNo || '');
    setEmail(selectedCandidate.email || '');
    setRoll(selectedCandidate.roll || '');
    setRankStr(String(selectedCandidate.rank || ''));
    setDob(selectedCandidate.dob || '');
    setCaste(selectedCandidate.caste || 'GENERAL');
    setQualifications({
      madhyamik: { ...selectedCandidate.qualifications.madhyamik },
      hs: { ...selectedCandidate.qualifications.hs },
      graduation: { ...selectedCandidate.qualifications.graduation },
      training: { ...selectedCandidate.qualifications.training },
    });
    setRemarks(selectedCandidate.verificationRemarks || '');
    setAuthorityName(
      selectedCandidate.verifiedByName || verifierAuthorityName || ''
    );
    setAuthorityDesignation(
      selectedCandidate.verifiedByDesignation || verifierDesignation || 'Verification Officer'
    );
    setFormError('');
    setFormSuccess('');
  }, [selectedCandidate?.sl, selectedCandidate?.updatedAt, verifierAuthorityName, verifierDesignation]);

  const counts = useMemo(() => {
    let verified = 0;
    let pending = 0;
    for (const c of candidates) {
      if (c.forwardedToCounseling || c.verificationStatus === 'verified') verified++;
      else pending++;
    }
    return { total: candidates.length, verified, pending };
  }, [candidates]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...candidates]
      .sort((a, b) => a.sl - b.sl)
      .filter((c) => {
        const isVer = c.forwardedToCounseling || c.verificationStatus === 'verified';
        if (queueFilter === 'pending' && isVer) return false;
        if (queueFilter === 'verified' && !isVer) return false;
        if (q) {
          return `${c.sl} ${c.name} ${c.reg} ${c.roll} ${c.caste}`.toLowerCase().includes(q);
        }
        return true;
      });
  }, [candidates, queueFilter, search]);

  const updateQual = (
    key: keyof VerificationQualifications,
    field: 'marksObtained' | 'fullMarks' | 'percent',
    val: string
  ) => {
    setQualifications((prev) => {
      const nextRow = { ...prev[key], [field]: val };
      if (field === 'marksObtained' || field === 'fullMarks') {
        const auto = calcPercent(nextRow.marksObtained, nextRow.fullMarks);
        if (auto) nextRow.percent = auto;
      }
      return { ...prev, [key]: nextRow };
    });
  };

  const handleAction = async (forwardToAppointmentDesk: boolean, openPrintAfter: boolean) => {
    if (!selectedCandidate) return;
    if (!name.trim()) {
      setFormError('Candidate Name (Sl. No. 1) cannot be empty.');
      setFormSuccess('');
      return;
    }
    if ((forwardToAppointmentDesk || openPrintAfter) && !guardianName.trim()) {
      setFormError('Please enter S/o, D/o, W/o Name (Sl. No. 2) before printing or forwarding.');
      setFormSuccess('');
      return;
    }
    if ((forwardToAppointmentDesk || openPrintAfter) && !authorityName.trim()) {
      setFormError('Verification Authority Name is required before printing or forwarding.');
      setFormSuccess('');
      return;
    }
    const parsedRank = Number.parseInt(rankStr.trim(), 10);
    setFormError('');
    setFormSuccess('');

    const finalAuthority = isAdmin
      ? authorityName.trim() || verifierAuthorityName
      : verifierAuthorityName || authorityName.trim();
    const finalDesig = isAdmin
      ? authorityDesignation.trim() || verifierDesignation
      : verifierDesignation || authorityDesignation.trim();

    const ok = await onSaveVerification({
      sl: selectedCandidate.sl,
      patch: {
        name: name.trim().toUpperCase(),
        relationType,
        guardianName: guardianName.trim().toUpperCase(),
        address: address.trim(),
        contactNo: contactNo.trim(),
        email: email.trim(),
        roll: roll.trim(),
        rank: Number.isFinite(parsedRank) && parsedRank >= 0 ? parsedRank : selectedCandidate.rank,
        dob: dob.trim(),
        caste: caste.trim().toUpperCase(),
        qualifications,
        verificationRemarks: remarks.trim(),
        verifiedByName: finalAuthority,
        verifiedByDesignation: finalDesig,
      },
      forwardToCounseling: forwardToAppointmentDesk,
      openPrintAfter,
    });

    if (ok) {
      setFormSuccess(
        forwardToAppointmentDesk
          ? `Forwarded Sl No. ${selectedCandidate.sl} (${name.trim().toUpperCase()}) to Appointment Desk (Admin).`
          : openPrintAfter
            ? `Saved particulars & opened Verification Sheet (Option section blank for manual writing).`
            : `Saved corrections for Sl No. ${selectedCandidate.sl}.`
      );
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: Candidate Verification Queue */}
      <aside className="lg:col-span-4 rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-950 text-white border-b-2 border-orange-600 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="size-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="text-sm font-extrabold">Verification Queue</h3>
                <p className="text-[11px] text-slate-300">
                  {counts.verified} Forwarded · {counts.pending} Pending
                </p>
              </div>
            </div>
          </div>

          {onPrintAllSelfVerifications && (
            <button
              type="button"
              onClick={onPrintAllSelfVerifications}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Printer className="size-4 shrink-0" />
              Print All {counts.total} Self Verification Sheets (PDF)
            </button>
          )}

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold">
            {(
              [
                { id: 'all', label: `All (${counts.total})` },
                { id: 'pending', label: `Pending (${counts.pending})` },
                { id: 'verified', label: `Forwarded (${counts.verified})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQueueFilter(t.id)}
                className={`flex-1 py-1.5 rounded-md cursor-pointer transition-colors ${
                  queueFilter === t.id
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Sl No., Name, Reg, TET Roll..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="max-h-[680px] overflow-y-auto divide-y divide-slate-200">
          {filteredQueue.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              No candidates match this filter.
            </p>
          ) : (
            filteredQueue.map((c) => {
              const active = selectedCandidate?.sl === c.sl;
              const verified = c.forwardedToCounseling || c.verificationStatus === 'verified';
              return (
                <button
                  key={c.sl}
                  type="button"
                  onClick={() => onSelectSl(c.sl)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-orange-50 border-l-4 border-orange-600'
                      : 'hover:bg-slate-50 border-l-4 border-transparent'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-950 truncate">
                        <span className="font-mono text-orange-700 mr-1.5">
                          #{String(c.sl).padStart(2, '0')}
                        </span>
                        {c.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-600 mt-0.5 truncate">
                        TET: {c.roll} · Rank #{c.rank} · {c.caste}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-extrabold ${
                        c.status === 'allotted'
                          ? 'bg-emerald-600 text-white'
                          : verified
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-400'
                            : 'bg-amber-100 text-amber-950 border border-amber-400'
                      }`}
                    >
                      {c.status === 'allotted'
                        ? 'ALLOTTED'
                        : verified
                          ? 'FORWARDED'
                          : 'PENDING'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Sl. No. 1–9 Verification & Correction Form */}
      <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-300 shadow-xs overflow-hidden">
        {selectedCandidate ? (
          <>
            <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700">
                  Stage 1 · Verification Desk (Auto-Populated — Edit If Incorrect)
                </p>
                <h3 className="text-lg font-extrabold text-slate-950">
                  Sl No. {String(selectedCandidate.sl).padStart(2, '0')} — {selectedCandidate.name}
                </h3>
                <p className="text-xs font-mono text-slate-600">
                  Reg: {selectedCandidate.reg} · Score: {selectedCandidate.score.toFixed(3)} · PwBD: {selectedCandidate.pwbd} · EWS: {selectedCandidate.ews}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onPrintSelfVerification && (
                  <button
                    type="button"
                    onClick={() => {
                      const parsedRank = Number.parseInt(rankStr.trim(), 10);
                      onPrintSelfVerification({
                        ...selectedCandidate,
                        name: name.trim().toUpperCase() || selectedCandidate.name,
                        relationType,
                        guardianName: guardianName.trim().toUpperCase(),
                        address: address.trim(),
                        contactNo: contactNo.trim(),
                        email: email.trim(),
                        roll: roll.trim() || selectedCandidate.roll,
                        rank: Number.isFinite(parsedRank) && parsedRank >= 0 ? parsedRank : selectedCandidate.rank,
                        dob: dob.trim(),
                        caste: caste.trim().toUpperCase() || selectedCandidate.caste,
                        qualifications,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold cursor-pointer transition-colors"
                  >
                    <Printer className="size-3.5" />
                    Print Before Verification
                  </button>
                )}
                {selectedCandidate.forwardedToCounseling ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold">
                    <CheckCircle2 className="size-4" />
                    Forwarded to Appointment Desk
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 text-xs font-extrabold">
                    Pending Verification
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              {/* Sl. No. 1–8 Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    1. Name of Candidate *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-bold uppercase text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    8. Category *
                  </label>
                  <select
                    value={caste}
                    onChange={(e) => setCaste(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-bold bg-white text-slate-950 focus:outline-none focus:border-orange-600"
                  >
                    {CASTE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                    {!CASTE_OPTIONS.includes(caste) && (
                      <option value={caste}>{caste}</option>
                    )}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    2. Relation
                  </label>
                  <select
                    value={relationType}
                    onChange={(e) => setRelationType(e.target.value as GuardianRelation)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-bold bg-white text-slate-950 focus:outline-none focus:border-orange-600"
                  >
                    <option value="S/o">S/o</option>
                    <option value="D/o">D/o</option>
                    <option value="W/o">W/o</option>
                  </select>
                </div>
                <div className="sm:col-span-9">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    2. Father’s / Husband’s Name (S/o, D/o, W/o) *
                  </label>
                  <input
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Enter Father's or Husband's full name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold uppercase text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    3. Address (With PIN Code)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Vill/Street, P.O., P.S., District, West Bengal - PIN"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    4. Contact No.
                  </label>
                  <input
                    type="text"
                    value={contactNo}
                    onChange={(e) => setContactNo(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    5. e-mail address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="candidate@example.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    7. Date of Birth
                  </label>
                  <input
                    type="text"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    placeholder="DD.MM.YYYY"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    6. TET Roll No.
                  </label>
                  <input
                    type="text"
                    value={roll}
                    onChange={(e) => setRoll(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm font-bold text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1">
                    6. State Wide Merit Position
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={rankStr}
                    onChange={(e) => setRankStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm font-bold text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
              </div>

              {/* Sl. No. 9: Educational Qualification Marks Table */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase text-slate-700">
                  9. Educational Qualification (Marks Obtained / Full Marks — % auto-calculates)
                </p>
                <div className="overflow-x-auto rounded-lg border border-slate-300">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-900 text-white">
                      <tr>
                        <th className="py-2 px-3 text-left font-bold">Examination</th>
                        <th className="py-2 px-3 text-center font-bold">Marks Obtained</th>
                        <th className="py-2 px-3 text-center font-bold">Full Marks</th>
                        <th className="py-2 px-3 text-center font-bold">% Scored</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {QUAL_ROWS.map((row) => (
                        <tr key={row.key} className="bg-white">
                          <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                            {row.label}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={qualifications[row.key].marksObtained}
                              onChange={(e) => updateQual(row.key, 'marksObtained', e.target.value)}
                              placeholder="e.g. 520"
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-center focus:outline-none focus:border-orange-600"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={qualifications[row.key].fullMarks}
                              onChange={(e) => updateQual(row.key, 'fullMarks', e.target.value)}
                              placeholder="e.g. 700"
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-center focus:outline-none focus:border-orange-600"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={qualifications[row.key].percent}
                              onChange={(e) => updateQual(row.key, 'percent', e.target.value)}
                              placeholder="Auto %"
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-slate-50 font-mono font-bold text-center text-orange-800 focus:outline-none focus:border-orange-600"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Verification Authority Block */}
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="flex items-center gap-1 text-[11px] font-bold uppercase text-amber-950 mb-1">
                    <ShieldCheck className="size-3.5" />
                    Verification Authority Name *
                  </label>
                  <input
                    type="text"
                    value={authorityName}
                    onChange={(e) => setAuthorityName(e.target.value)}
                    disabled={!isAdmin && Boolean(verifierAuthorityName)}
                    placeholder="Printed on Verification Sheet"
                    className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white disabled:bg-amber-100/70 text-sm font-bold text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold uppercase text-amber-950 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={authorityDesignation}
                    onChange={(e) => setAuthorityDesignation(e.target.value)}
                    disabled={!isAdmin && Boolean(verifierDesignation)}
                    placeholder="e.g. SI of Schools / Verifier"
                    className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white disabled:bg-amber-100/70 text-sm font-semibold text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold uppercase text-amber-950 mb-1">
                    Remarks
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional note"
                    className="w-full px-3 py-2 rounded-lg border border-amber-400 bg-white text-sm text-slate-950 focus:outline-none focus:border-orange-600"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              {formSuccess && (
                <p className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
                  {formSuccess}
                </p>
              )}

              {/* Step-by-Step Workflow Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleAction(selectedCandidate.forwardedToCounseling, false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <Save className="size-4" />
                    {saving ? 'Saving...' : '1. Save Corrections'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleAction(selectedCandidate.forwardedToCounseling, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white hover:bg-orange-50 border border-orange-400 text-orange-900 text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <Printer className="size-4" />
                    2. Print Form (Blank Option)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAction(true, false)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold cursor-pointer shadow-xs"
                >
                  <UserCheck className="size-4" />
                  {selectedCandidate.forwardedToCounseling
                    ? '3. Re-Forward to Appointment Desk'
                    : '3. Forward to Appointment Desk'}
                  <ArrowRight className="size-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-600">
                Use <strong>Print Before Verification</strong> anytime to print the Candidate Self Verification Sheet (only candidate details &amp; candidate signature) before checking documents. Print Step 2 keeps the <strong>TO BE FILLED BY THE CANDIDATE</strong> section blank for handwriting.
              </p>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
