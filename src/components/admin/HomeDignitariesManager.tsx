import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  Camera,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { DIGNITARY_DESIGNATION_PRESETS, sanitizeDocId } from '../../data/defaults';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type HomeDignitaryRecord } from '../../types/sports';

function resizeDignitaryPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format. Please upload a JPG, PNG, or WebP photo.'));
      img.onload = () => {
        // Crisp 4:5 portrait crop (240x300) optimized to stay well under the 70KB Firestore rule bound
        const targetW = 240;
        const targetH = 300;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FCFAF7';
        ctx.fillRect(0, 0, targetW, targetH);

        // Portrait-friendly cover crop (biased slightly toward the top so faces/heads are never clipped)
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (targetW - drawW) / 2;
        const dy = Math.min(0, (targetH - drawH) * 0.25);
        ctx.drawImage(img, dx, dy, drawW, drawH);

        let quality = 0.84;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 62000 && quality > 0.35) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 68000) {
          reject(new Error('Compressed photo is still too large. Please pick a cleaner portrait photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function HomeDignitariesManager({
  dignitaries,
}: {
  dignitaries: HomeDignitaryRecord[];
}) {
  const { user, isAdmin, isSiOfficial } = useFirebase();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string>(DIGNITARY_DESIGNATION_PRESETS[0].designation);
  const [customDesignation, setCustomDesignation] = useState('');
  const [departmentOrSubtitle, setDepartmentOrSubtitle] = useState(
    DIGNITARY_DESIGNATION_PRESETS[0].defaultSubtitle
  );
  const [message, setMessage] = useState('');
  const [displayOrder, setDisplayOrder] = useState<number>(1);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const sortedDignitaries = useMemo(() => {
    return [...dignitaries].sort((a, b) => {
      if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [dignitaries]);

  const isCustomDesignation = selectedPreset === '__CUSTOM__';

  const handlePresetChange = (value: string) => {
    setSelectedPreset(value);
    const matched = DIGNITARY_DESIGNATION_PRESETS.find((p) => p.designation === value);
    if (matched) {
      setCustomDesignation('');
      setDepartmentOrSubtitle(matched.defaultSubtitle);
      if (!editingId) {
        setDisplayOrder(matched.defaultOrder);
      }
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setSelectedPreset(DIGNITARY_DESIGNATION_PRESETS[0].designation);
    setCustomDesignation('');
    setDepartmentOrSubtitle(DIGNITARY_DESIGNATION_PRESETS[0].defaultSubtitle);
    setMessage('');
    const nextOrder = sortedDignitaries.length > 0
      ? Math.min(999, Math.max(...sortedDignitaries.map((d) => d.displayOrder)) + 1)
      : 1;
    setDisplayOrder(nextOrder);
    setPhotoDataUrl('');
    setActive(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartEdit = (rec: HomeDignitaryRecord) => {
    setEditingId(rec.id);
    setFullName(rec.fullName);
    const presetMatch = DIGNITARY_DESIGNATION_PRESETS.find((p) => p.designation === rec.designation);
    if (presetMatch) {
      setSelectedPreset(presetMatch.designation);
      setCustomDesignation('');
    } else {
      setSelectedPreset('__CUSTOM__');
      setCustomDesignation(rec.designation);
    }
    setDepartmentOrSubtitle(rec.departmentOrSubtitle || '');
    setMessage(rec.message || '');
    setDisplayOrder(typeof rec.displayOrder === 'number' ? rec.displayOrder : 1);
    setPhotoDataUrl(rec.photoDataUrl || '');
    setActive(rec.active !== false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeDignitaryPhotoToDataUrl(file);
      setPhotoDataUrl(dataUrl);
      showToast({
        title: 'Dignitary Photo Ready',
        message: 'Portrait optimized and cropped cleanly for the Home Page showcase.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Photo Upload Error',
        message: err instanceof Error ? err.message : 'Unable to process image.',
        variant: 'error',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanName = fullName.trim().slice(0, 120);
    const cleanDesignation = (isCustomDesignation ? customDesignation : selectedPreset).trim().slice(0, 160);
    const cleanSubtitle = departmentOrSubtitle.trim().slice(0, 180);
    const cleanMessage = message.trim().slice(0, 240);
    const cleanOrder = Math.max(0, Math.min(999, Math.round(Number(displayOrder) || 1)));

    if (cleanName.length < 2) {
      showToast({
        title: 'Name Required',
        message: 'Enter the official dignitary name (at least 2 characters).',
        variant: 'warning',
      });
      return;
    }
    if (cleanDesignation.length < 2) {
      showToast({
        title: 'Designation Required',
        message: 'Select or type the official dignitary designation.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    const existing = editingId ? dignitaries.find((d) => d.id === editingId) : undefined;
    const docId = editingId || sanitizeDocId(`dig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

    try {
      const payload: Record<string, unknown> = {
        fullName: cleanName,
        designation: cleanDesignation,
        displayOrder: cleanOrder,
        active,
        createdAt: existing?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };
      if (cleanSubtitle) payload.departmentOrSubtitle = cleanSubtitle;
      if (cleanMessage) payload.message = cleanMessage;
      if (photoDataUrl) payload.photoDataUrl = photoDataUrl;

      await setDoc(doc(db, 'homeDignitaries', docId), payload);

      const actor = resolveActivityActor({ isAdmin, isSiOfficial, user });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'config_updated',
          title: editingId ? `Updated Home Dignitary: ${cleanName}` : `Added Home Dignitary: ${cleanName}`,
          details: `${cleanDesignation}${cleanSubtitle ? ` · ${cleanSubtitle}` : ''}${photoDataUrl ? ' (with photo)' : ''}`,
        });
      }

      showToast({
        title: editingId ? 'Dignitary Updated' : 'Dignitary Added to Home Page',
        message: `${cleanName} (${cleanDesignation}) is now ${active ? 'visible on the Home Page' : 'saved as hidden'}.`,
        variant: 'success',
      });
      resetForm();
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, `homeDignitaries/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rec: HomeDignitaryRecord) => {
    if (!user) return;
    setBusyId(rec.id);
    try {
      await updateDoc(doc(db, 'homeDignitaries', rec.id), {
        active: !rec.active,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast({
        title: rec.active ? 'Hidden from Home Page' : 'Published to Home Page',
        message: `${rec.fullName} is now ${rec.active ? 'hidden' : 'visible'} on the public Home Page.`,
        variant: 'info',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `homeDignitaries/${rec.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    if (!user) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedDignitaries.length) return;
    const current = sortedDignitaries[index];
    const neighbor = sortedDignitaries[targetIdx];
    setBusyId(current.id);
    try {
      const orderA = current.displayOrder === neighbor.displayOrder ? index + 1 : current.displayOrder;
      const orderB = current.displayOrder === neighbor.displayOrder ? targetIdx + 1 : neighbor.displayOrder;
      await Promise.all([
        updateDoc(doc(db, 'homeDignitaries', current.id), {
          displayOrder: orderB,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        }),
        updateDoc(doc(db, 'homeDignitaries', neighbor.id), {
          displayOrder: orderA,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        }),
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `homeDignitaries/${current.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rec: HomeDignitaryRecord) => {
    if (!user) return;
    setBusyId(rec.id);
    try {
      await deleteDoc(doc(db, 'homeDignitaries', rec.id));
      const actor = resolveActivityActor({ isAdmin, isSiOfficial, user });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'delete',
          title: `Removed Home Dignitary: ${rec.fullName}`,
          details: rec.designation,
        });
      }
      if (editingId === rec.id) resetForm();
      showToast({
        title: 'Dignitary Removed',
        message: `${rec.fullName} has been removed from the Home Page showcase.`,
        variant: 'info',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `homeDignitaries/${rec.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = dignitaries.filter((d) => d.active).length;

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="saffron-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron flex items-center gap-1.5">
            <Award className="size-3.5 shrink-0" />
            Home Page Official Dignitaries &amp; Patrons Gallery
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ochre-deep tracking-tight">
            Upload Official Dignitary Names &amp; Portraits
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted max-w-2xl leading-relaxed">
            Upload names, designations, and portraits for Hon&apos;ble Chief Minister of West Bengal, Hon&apos;ble Minister-in-Charge (School Education), Chairman (DPSC), Secretary (DPSC), District Inspector of Schools (D.I.), District Magistrate, and other dignitaries. Active entries appear prominently right below the Hero banner on the public Home Page.
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0 px-4 py-3 rounded-xl bg-saffron-soft border border-saffron/25">
          <div>
            <p className="font-mono text-2xl font-extrabold text-saffron tabular-nums leading-none">
              {activeCount}
            </p>
            <p className="text-[11px] font-semibold text-ochre-deep mt-1">Live on Home</p>
          </div>
          <div className="h-8 w-px bg-saffron/25" />
          <div>
            <p className="font-mono text-2xl font-extrabold text-ochre-deep tabular-nums leading-none">
              {dignitaries.length}
            </p>
            <p className="text-[11px] font-semibold text-ink-muted mt-1">Total Saved</p>
          </div>
        </div>
      </div>

      {/* Add / Edit Form */}
      <form onSubmit={handleSave} className="saffron-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-line">
          <div>
            <h3 className="font-display text-lg font-extrabold text-ochre-deep">
              {editingId ? 'Edit Official Dignitary' : 'Add Official Dignitary to Home Page'}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Photos are automatically cropped (4:5 portrait) and compressed for crisp, fast loading on all devices.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-line bg-surface text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer"
            >
              <X className="size-3.5" />
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Portrait Upload & Preview */}
          <div className="lg:col-span-3 flex flex-col items-center gap-3 p-4 rounded-2xl bg-surface border border-line">
            <div className="w-36 aspect-[4/5] rounded-2xl overflow-hidden border-2 border-saffron/30 bg-white flex items-center justify-center shadow-xs">
              {photoDataUrl ? (
                <img
                  src={photoDataUrl}
                  alt={fullName || 'Dignitary portrait preview'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center p-3 space-y-1.5 text-ink-muted">
                  <Camera className="size-7 mx-auto text-saffron/70" />
                  <p className="text-[11px] font-semibold leading-tight">Portrait Photo</p>
                  <p className="text-[10px]">JPG / PNG / WebP</p>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
            />

            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-saffron text-white hover:bg-saffron-hover text-xs font-bold transition-colors cursor-pointer"
              >
                <Camera className="size-3.5 shrink-0" />
                {photoDataUrl ? 'Change Photo' : 'Upload Photo'}
              </button>
              {photoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Remove portrait photo"
                  className="p-2 rounded-xl border border-line bg-white text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Form Fields */}
          <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-ochre-deep">
                Official Designation / Post *
              </label>
              <select
                value={selectedPreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
              >
                {DIGNITARY_DESIGNATION_PRESETS.map((p) => (
                  <option key={p.designation} value={p.designation}>
                    {p.designation}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom Designation / Other Post</option>
              </select>
            </div>

            {isCustomDesignation ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-ochre-deep">
                  Custom Official Designation *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={customDesignation}
                  onChange={(e) => setCustomDesignation(e.target.value)}
                  placeholder="e.g. Hon'ble MLA / Sub-Divisional Officer / President"
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-ochre-deep">
                  Dignitary Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Smt. / Sri Full Name"
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
                />
              </div>
            )}

            {isCustomDesignation && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-ochre-deep">
                  Dignitary Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Smt. / Sri Full Name"
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-ochre-deep">
                Department / Office Subtitle (Optional)
              </label>
              <input
                type="text"
                maxLength={180}
                value={departmentOrSubtitle}
                onChange={(e) => setDepartmentOrSubtitle(e.target.value)}
                placeholder="e.g. Government of West Bengal / North 24 Parganas DPSC"
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-ochre-deep">
                Display Order (Protocol Priority: 1 = First)
              </label>
              <input
                type="number"
                min={0}
                max={999}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm font-mono tabular-nums text-ink focus:outline-none focus:border-saffron"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold text-ochre-deep">
                Short Greeting / Tagline (Optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g. Best wishes to all primary school athletes of North 24 Parganas."
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-white text-sm text-ink focus:outline-none focus:border-saffron"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ochre-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="size-4 accent-saffron rounded"
                />
                Show immediately on public Home Page
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-50 shadow-[0_4px_14px_rgba(234,88,12,0.25)] transition-colors cursor-pointer"
              >
                <Plus className="size-4 shrink-0" />
                {saving
                  ? 'Saving…'
                  : editingId
                    ? 'Save Dignitary Changes'
                    : 'Upload Dignitary to Home Page'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Saved Dignitaries Gallery & Reorder Controls */}
      <div className="saffron-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-line">
          <div>
            <h3 className="font-display text-lg font-extrabold text-ochre-deep">
              Uploaded Home Page Dignitaries ({sortedDignitaries.length})
            </h3>
            <p className="text-xs text-ink-muted">
              Ordered by Protocol Priority (lowest number appears first on the Home Page). Use arrows to reorder anytime.
            </p>
          </div>
        </div>

        {sortedDignitaries.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <UserCheck className="size-8 text-saffron/60 mx-auto" />
            <p className="font-semibold text-sm text-ochre-deep">No Home Page dignitaries uploaded yet.</p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              Use the form above to add Hon&apos;ble Chief Minister of West Bengal, Hon&apos;ble Education Minister, Chairman DPSC, D.I., and other official dignitaries with their portraits.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedDignitaries.map((dig, idx) => (
              <div
                key={dig.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                  dig.active ? 'bg-white border-line' : 'bg-surface/70 border-line/80 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-20 rounded-xl overflow-hidden border border-saffron/30 bg-saffron-soft shrink-0 flex items-center justify-center">
                    {dig.photoDataUrl ? (
                      <img
                        src={dig.photoDataUrl}
                        alt={dig.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserCheck className="size-6 text-saffron/60" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-saffron tabular-nums">
                        Order #{dig.displayOrder}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          dig.active ? 'text-emerald-700' : 'text-ink-muted'
                        }`}
                      >
                        {dig.active ? 'Live on Home' : 'Hidden'}
                      </span>
                    </div>
                    <h4 className="font-display text-base font-extrabold text-ochre-deep leading-snug">
                      {dig.fullName}
                    </h4>
                    <p className="text-xs font-semibold text-saffron leading-snug">{dig.designation}</p>
                    {dig.departmentOrSubtitle && (
                      <p className="text-[11px] text-ink-muted leading-snug">{dig.departmentOrSubtitle}</p>
                    )}
                    {dig.message && (
                      <p className="text-[11px] italic text-ink-muted pt-1 border-t border-line/60 leading-snug">
                        “{dig.message}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-3 border-t border-line">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyId === dig.id || idx === 0}
                      onClick={() => void handleReorder(idx, -1)}
                      aria-label={`Move ${dig.fullName} earlier`}
                      title="Move earlier"
                      className="p-1.5 rounded-lg border border-line bg-surface hover:border-saffron hover:text-saffron disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === dig.id || idx === sortedDignitaries.length - 1}
                      onClick={() => void handleReorder(idx, 1)}
                      aria-label={`Move ${dig.fullName} later`}
                      title="Move later"
                      className="p-1.5 rounded-lg border border-line bg-surface hover:border-saffron hover:text-saffron disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === dig.id}
                      onClick={() => void handleToggleActive(dig)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-semibold text-ochre-deep cursor-pointer"
                    >
                      {dig.active ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      {dig.active ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(dig)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-semibold text-ochre-deep cursor-pointer"
                    >
                      <Edit3 className="size-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === dig.id}
                      onClick={() => void handleDelete(dig)}
                      aria-label={`Delete ${dig.fullName}`}
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
