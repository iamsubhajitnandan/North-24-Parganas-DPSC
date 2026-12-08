import { useMemo, useRef, useState } from 'react';
import {
  Award,
  Camera,
  Download,
  Edit3,
  IdCard,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  NORTH_24_PARGANAS_SUBDIVISIONS,
  OFFICIAL_POST_OPTIONS,
} from '../../data/defaults';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type DistrictOfficialRecord } from '../../types/sports';

const SUBDIVISION_CHOICES = ['District HQ (DPSC)', ...NORTH_24_PARGANAS_SUBDIVISIONS];

function resizePhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const targetW = 160;
        const targetH = 190;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);

        // Center-crop cover fit
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (targetW - drawW) / 2;
        const dy = (targetH - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 44000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 45000) {
          reject(new Error('Compressed photo still exceeds 45 KB limit. Choose a simpler portrait photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function getNextOfficialCode(officials: DistrictOfficialRecord[]): string {
  let maxNum = 0;
  officials.forEach((o) => {
    const match = /^N24P-OFF-(\d+)$/i.exec(o.officialCode || '');
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  });
  return `N24P-OFF-${String(maxNum + 1).padStart(3, '0')}`;
}

export function OfficialsManager({
  officials,
  onOpenIdCards,
}: {
  officials: DistrictOfficialRecord[];
  onOpenIdCards: () => void;
}) {
  const { user, isAdmin, isSiOfficial } = useFirebase();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [selectedPost, setSelectedPost] = useState<string>(OFFICIAL_POST_OPTIONS[0]);
  const [customPost, setCustomPost] = useState('');
  const [officialCode, setOfficialCode] = useState('');
  const [subDivision, setSubDivision] = useState<string>(SUBDIVISION_CHOICES[0]);
  const [officeOrSchool, setOfficeOrSchool] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [postFilter, setPostFilter] = useState('ALL');
  const [subDivFilter, setSubDivFilter] = useState('ALL');

  const isCustomPost = selectedPost === '__CUSTOM__';

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setSelectedPost(OFFICIAL_POST_OPTIONS[0]);
    setCustomPost('');
    setOfficialCode('');
    setSubDivision(SUBDIVISION_CHOICES[0]);
    setOfficeOrSchool('');
    setPhone('');
    setEmail('');
    setPhotoDataUrl('');
    setActive(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartEdit = (rec: DistrictOfficialRecord) => {
    setEditingId(rec.id);
    setFullName(rec.fullName);
    if ((OFFICIAL_POST_OPTIONS as readonly string[]).includes(rec.post)) {
      setSelectedPost(rec.post);
      setCustomPost('');
    } else {
      setSelectedPost('__CUSTOM__');
      setCustomPost(rec.post);
    }
    setOfficialCode(rec.officialCode || '');
    setSubDivision(rec.subDivision || SUBDIVISION_CHOICES[0]);
    setOfficeOrSchool(rec.departmentOrUnit || '');
    setPhone(rec.phone || '');
    setEmail(rec.email || '');
    setPhotoDataUrl(rec.photoDataUrl || '');
    setActive(rec.active !== false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizePhotoToDataUrl(file);
      setPhotoDataUrl(dataUrl);
      showToast({ title: 'Portrait photo optimized for 8.56 × 5.4 cm Official ID Card.', variant: 'success' });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : 'Unable to process image.', variant: 'error' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim().slice(0, 120);
    const resolvedPost = (isCustomPost ? customPost : selectedPost).trim().slice(0, 100);
    if (cleanName.length < 2) {
      showToast({ title: 'Enter Official Full Name (at least 2 characters).', variant: 'error' });
      return;
    }
    if (resolvedPost.length < 2) {
      showToast({ title: 'Select or enter a valid Post / Designation.', variant: 'error' });
      return;
    }

    const cleanCode = (officialCode.trim() || getNextOfficialCode(officials))
      .toUpperCase()
      .replace(/[^A-Z0-9\-]/g, '')
      .slice(0, 32);
    const cleanEmail = email.trim().toLowerCase().slice(0, 160);
    const docId = editingId || `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existingRecord = editingId ? officials.find((o) => o.id === editingId) : null;

    setSaving(true);
    try {
      await setDoc(doc(db, 'districtOfficials', docId), {
        fullName: cleanName,
        post: resolvedPost,
        officialCode: cleanCode,
        subDivision: subDivision.trim().slice(0, 80),
        departmentOrUnit: officeOrSchool.trim().slice(0, 160),
        phone: phone.trim().slice(0, 24),
        email: cleanEmail,
        photoDataUrl: photoDataUrl || '',
        active,
        createdAt: existingRecord?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: (user?.email || user?.uid || 'District Admin').slice(0, 128),
      });

      const actor = resolveActivityActor({ user, isSiOfficial, isAdmin });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'config_updated',
          title: editingId ? `Updated Official: ${cleanName}` : `Added Official: ${cleanName}`,
          details: `Post: ${resolvedPost} · Code: ${cleanCode} · Unit: ${subDivision}.`,
          panchayatName: subDivision,
        });
      }

      showToast({
        title: editingId
          ? `Updated ${cleanName} (${resolvedPost}).`
          : `Added ${cleanName} (${resolvedPost}) — ID Code: ${cleanCode}.`,
        variant: 'success',
      });
      resetForm();
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, `districtOfficials/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: DistrictOfficialRecord) => {
    setDeletingId(rec.id);
    try {
      await deleteDoc(doc(db, 'districtOfficials', rec.id));
      if (editingId === rec.id) resetForm();
      showToast({ title: `Removed ${rec.fullName} from Officials Directory.`, variant: 'info' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `districtOfficials/${rec.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  const distinctPosts = useMemo(() => {
    const set = new Set<string>();
    officials.forEach((o) => {
      if (o.post) set.add(o.post);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [officials]);

  const filteredOfficials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return officials
      .filter((o) => {
        if (postFilter !== 'ALL' && o.post !== postFilter) return false;
        if (subDivFilter !== 'ALL' && (o.subDivision || '') !== subDivFilter) return false;
        if (q) {
          const hay = `${o.fullName} ${o.post} ${o.officialCode} ${o.departmentOrUnit} ${o.subDivision} ${o.phone}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.officialCode || '').localeCompare(b.officialCode || ''));
  }, [officials, postFilter, subDivFilter, searchQuery]);

  const handleExportCsv = () => {
    const header = ['Official Code', 'Full Name', 'Post / Designation', 'Sub-Division / Jurisdiction', 'Office / School', 'Mobile', 'Email', 'Status'];
    const rows = filteredOfficials.map((o) => [
      o.officialCode || '',
      o.fullName,
      o.post,
      o.subDivision || '',
      o.departmentOrUnit || '',
      o.phone || '',
      o.email || '',
      o.active ? 'Active' : 'Inactive',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `North-24-Parganas-42nd-Sports-2026-Officials-${filteredOfficials.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-saffron-soft border border-saffron/30 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-ochre-deep font-display font-bold text-lg">
            <Award className="size-5 text-saffron" />
            District Officials &amp; Dignitaries Directory ({officials.length} Officials)
          </div>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-3xl">
            Register all DPSC Dignitaries &amp; Meet Officials — Chairman, Secretary, D.I, A.I, S.I, DPSC Staff, District / Sub-Division / Circle / Joint Co-Ordinators, Judges, Call Room Officers, and custom posts. Every active official is immediately ready for <strong>8.56 × 5.4 cm Official Identity Cards</strong> on A4 print sheets.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenIdCards}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-ochre-deep text-white text-xs font-bold hover:bg-ochre-dark transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <IdCard className="size-4 text-gold" />
          Generate Official ID Cards (8.56×5.4cm)
        </button>
      </div>

      {/* Add / Edit Official Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="bg-white border border-line rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <h3 className="font-display font-bold text-base text-ochre-deep flex items-center gap-2">
            <UserCheck className="size-4 text-saffron" />
            {editingId ? 'Edit Official Record' : 'Add Official / Dignitary'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="size-3.5" /> Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Official Full Name *</label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Sri Subhajit Nandan"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Post / Designation *</label>
            <select
              value={selectedPost}
              onChange={(e) => setSelectedPost(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
            >
              {OFFICIAL_POST_OPTIONS.map((post) => (
                <option key={post} value={post}>
                  {post}
                </option>
              ))}
              <option value="__CUSTOM__">Other / Custom Post...</option>
            </select>
          </div>

          {isCustomPost && (
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Custom Post Title *</label>
              <input
                type="text"
                required
                maxLength={100}
                placeholder="e.g. Chief Guest / Announcer / Treasurer"
                value={customPost}
                onChange={(e) => setCustomPost(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-saffron bg-saffron-soft/40 text-sm focus:outline-none focus:border-saffron"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division / Jurisdiction</label>
            <select
              value={subDivision}
              onChange={(e) => setSubDivision(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm focus:outline-none focus:border-saffron"
            >
              {SUBDIVISION_CHOICES.map((sd) => (
                <option key={sd} value={sd}>
                  {sd}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">
              Official ID Code <span className="font-normal">(Auto if blank)</span>
            </label>
            <input
              type="text"
              maxLength={32}
              placeholder={getNextOfficialCode(officials)}
              value={officialCode}
              onChange={(e) => setOfficialCode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono uppercase focus:outline-none focus:border-saffron"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-muted mb-1">Office / School / Circle / Department</label>
            <input
              type="text"
              maxLength={180}
              placeholder="e.g. North 24 Parganas DPSC / Barasat East Circle Office"
              value={officeOrSchool}
              onChange={(e) => setOfficeOrSchool(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Mobile Number</label>
            <input
              type="tel"
              maxLength={24}
              placeholder="10-digit mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Email ID (Optional)</label>
            <input
              type="email"
              maxLength={160}
              placeholder="official@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>

          {/* Portrait Photo Upload */}
          <div className="sm:col-span-2 flex items-center gap-3 p-2.5 rounded-lg bg-surface/60 border border-line">
            <div className="size-12 rounded-lg border border-line bg-white overflow-hidden flex items-center justify-center shrink-0">
              {photoDataUrl ? (
                <img src={photoDataUrl} alt="Official portrait preview" className="w-full h-full object-cover" />
              ) : (
                <Camera className="size-5 text-ink-muted" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink">Passport Photo for ID Card (Optional)</p>
              <p className="text-[11px] text-ink-muted">Auto-cropped &amp; compressed for crisp 8.56 × 5.4 cm printing</p>
              <div className="flex items-center gap-2 mt-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoChange(e)}
                  className="text-[11px] text-ink-muted file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-line file:bg-white file:text-xs file:font-semibold file:text-ochre-deep hover:file:bg-surface cursor-pointer"
                />
                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoDataUrl('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between sm:col-span-2 gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-saffron size-4"
              />
              Active Official (include in ID Card generation)
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-saffron text-white text-xs font-bold hover:bg-saffron-hover disabled:opacity-50 cursor-pointer"
            >
              <Plus className="size-4" />
              {saving ? 'Saving...' : editingId ? 'Update Official' : 'Add Official'}
            </button>
          </div>
        </div>
      </form>

      {/* Filters & Officials Table */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 border-b border-line flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, post, office, code..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line text-xs focus:outline-none focus:border-saffron"
              />
            </div>
            <select
              value={postFilter}
              onChange={(e) => setPostFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
            >
              <option value="ALL">All Posts ({officials.length})</option>
              {distinctPosts.map((post) => (
                <option key={post} value={post}>
                  {post}
                </option>
              ))}
            </select>
            <select
              value={subDivFilter}
              onChange={(e) => setSubDivFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-line bg-white text-xs"
            >
              <option value="ALL">All Jurisdictions</option>
              {SUBDIVISION_CHOICES.map((sd) => (
                <option key={sd} value={sd}>
                  {sd}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={filteredOfficials.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface/60 text-xs font-semibold text-ochre-deep hover:bg-surface disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Download className="size-3.5" />
            Export CSV ({filteredOfficials.length})
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface/70 border-b border-line text-ink-muted uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Official Name</th>
                <th className="py-2.5 px-4">Post / Designation</th>
                <th className="py-2.5 px-4">Jurisdiction &amp; Office</th>
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredOfficials.map((o) => (
                <tr key={o.id} className="hover:bg-surface/40">
                  <td className="py-3 px-4 font-mono font-bold text-ochre-deep whitespace-nowrap">
                    {o.officialCode || '—'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      {o.photoDataUrl ? (
                        <img
                          src={o.photoDataUrl}
                          alt={o.fullName}
                          className="size-8 rounded-md object-cover border border-line shrink-0"
                        />
                      ) : (
                        <div className="size-8 rounded-md bg-saffron-soft border border-saffron/30 text-ochre-deep font-display font-bold text-xs flex items-center justify-center shrink-0">
                          {o.fullName
                            .split(' ')
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join('')
                            .toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-ink">{o.fullName}</p>
                        {!o.active && (
                          <span className="text-[10px] font-semibold text-red-700">Inactive</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-block px-2 py-0.5 rounded bg-ochre-deep/10 text-ochre-deep font-semibold border border-ochre-deep/15">
                      {o.post}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-ink-muted">
                    <p className="font-medium text-ink">{o.subDivision || 'District HQ (DPSC)'}</p>
                    {o.departmentOrUnit && <p className="text-[11px]">{o.departmentOrUnit}</p>}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-ink-muted">
                    <p>{o.phone || '—'}</p>
                    {o.email && <p className="truncate max-w-[160px]">{o.email}</p>}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(o)}
                        className="p-1.5 rounded-lg border border-line bg-white text-ochre-deep hover:border-saffron cursor-pointer"
                        title="Edit official"
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === o.id}
                        onClick={() => void handleDelete(o)}
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                        title="Delete official"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredOfficials.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-sm text-ink-muted">
                    No officials added yet. Use the form above to add Chairman, Secretary, D.I, A.I, S.I, DPSC Staff, Co-Ordinators, or Judges.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
