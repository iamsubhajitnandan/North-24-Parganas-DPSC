import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Images,
  Link2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type ActivityLogActionType } from '../../types/sports';
import type { GalleryPhotoRecord } from '../../data/dpscPortalData';
import {
  extractGoogleDriveFileId,
  getGoogleDriveImageFallbacks,
  isGoogleDriveFolderUrl,
  isSafeHttpUrl,
  resolveGoogleDriveImageUrl,
} from '../../lib/driveLink';

function GalleryThumb({
  imageUrl,
  driveUrl,
  alt,
  className = 'w-full h-full object-cover',
}: {
  imageUrl: string;
  driveUrl?: string;
  alt: string;
  className?: string;
}) {
  const candidates = useMemo(
    () => getGoogleDriveImageFallbacks(imageUrl, driveUrl),
    [imageUrl, driveUrl]
  );
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
  }, [imageUrl, driveUrl]);

  if (failed || candidates.length === 0) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-amber-50 text-amber-800 px-3 text-center">
        <Images className="size-6 opacity-70 mb-1" />
        <span className="text-[11px] font-semibold">Preview unavailable</span>
        <span className="text-[10px] text-amber-700 mt-0.5">
          Check Drive link sharing (&ldquo;Anyone with the link&rdquo;)
        </span>
      </div>
    );
  }

  return (
    <img
      src={candidates[attempt]}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (attempt + 1 < candidates.length) {
          setAttempt((prev) => prev + 1);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}

interface PhotoGalleryManagerProps {
  photos: GalleryPhotoRecord[];
  actorLabel: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function PhotoGalleryManager({
  photos,
  actorLabel,
  onShowToast,
  onLogAction,
}: PhotoGalleryManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [driveUrl, setDriveUrl] = useState('');
  const [title, setTitle] = useState('');
  const [titleBn, setTitleBn] = useState('');
  const [location, setLocation] = useState('N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [caption, setCaption] = useState('');
  const [displayOrder, setDisplayOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const previewUrl = useMemo(() => resolveGoogleDriveImageUrl(driveUrl), [driveUrl]);
  const driveId = useMemo(() => extractGoogleDriveFileId(driveUrl), [driveUrl]);
  const isFolderLink = useMemo(() => isGoogleDriveFolderUrl(driveUrl), [driveUrl]);

  const resetForm = () => {
    setEditingId(null);
    setDriveUrl('');
    setTitle('');
    setTitleBn('');
    setLocation('N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124');
    setDate(new Date().toISOString().slice(0, 10));
    setCaption('');
    setDisplayOrder(String(photos.length + 1));
    setIsActive(true);
  };

  const handleEdit = (p: GalleryPhotoRecord) => {
    setEditingId(p.id);
    setDriveUrl(p.driveUrl || p.imageUrl || '');
    setTitle(p.title || '');
    setTitleBn(p.titleBn || '');
    setLocation(p.location || '');
    setDate(p.date || '');
    setCaption(p.caption || '');
    setDisplayOrder(String(p.displayOrder ?? 1));
    setIsActive(p.isActive !== false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, 160);
    const cleanDrive = driveUrl.trim().slice(0, 600);
    if (cleanTitle.length < 2) {
      onShowToast('Please enter a photo title (at least 2 characters).');
      return;
    }
    if (!isSafeHttpUrl(cleanDrive)) {
      onShowToast('Please paste a valid Google Drive share link or direct https:// image URL.');
      return;
    }
    if (isFolderLink) {
      onShowToast('Please paste a link to an individual photo file, not a Google Drive folder.');
      return;
    }
    const cleanImageUrl = resolveGoogleDriveImageUrl(cleanDrive).slice(0, 600);
    if (!isSafeHttpUrl(cleanImageUrl)) {
      onShowToast('Could not convert the link to a valid image URL.');
      return;
    }

    const orderNum = Math.min(9999, Math.max(0, Number.parseInt(displayOrder, 10) || 0));
    setSaving(true);
    try {
      const basePayload = {
        title: cleanTitle,
        titleBn: titleBn.trim().slice(0, 200),
        caption: caption.trim().slice(0, 600),
        driveUrl: cleanDrive,
        imageUrl: cleanImageUrl,
        date: date.trim().slice(0, 40),
        location: location.trim().slice(0, 140),
        displayOrder: orderNum,
        isActive,
        updatedBy: actorLabel.slice(0, 128),
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        const existing = photos.find((p) => p.id === editingId);
        await updateDoc(doc(db, 'photoGallery', editingId), {
          ...basePayload,
          createdAt: existing?.createdAt || serverTimestamp(),
        });
        onLogAction?.('config_updated', 'Updated Gallery Photo', `Updated "${cleanTitle}".`);
        onShowToast('Photo updated in public Photo Gallery.');
      } else {
        const newRef = doc(collection(db, 'photoGallery'));
        await setDoc(newRef, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
        onLogAction?.('config_updated', 'Added Gallery Photo', `Added "${cleanTitle}" via link.`);
        onShowToast('Photo added and published to the website Photo Gallery!');
      }
      resetForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'photoGallery');
      onShowToast('Failed to save gallery photo. Please check your login permissions and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: GalleryPhotoRecord) => {
    try {
      await updateDoc(doc(db, 'photoGallery', p.id), {
        isActive: !p.isActive,
        updatedBy: actorLabel.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        !p.isActive
          ? `"${p.title}" is now visible in the public Photo Gallery.`
          : `"${p.title}" hidden from the public Photo Gallery.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `photoGallery/${p.id}`);
    }
  };

  const handleDelete = async (p: GalleryPhotoRecord) => {
    setDeletingId(p.id);
    try {
      await deleteDoc(doc(db, 'photoGallery', p.id));
      if (editingId === p.id) resetForm();
      onLogAction?.('delete', 'Deleted Gallery Photo', `Removed "${p.title}" from Photo Gallery.`);
      onShowToast(`Deleted "${p.title}" from Photo Gallery.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `photoGallery/${p.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add / Edit Photo Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white border border-line rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ochre-deep flex items-center gap-2">
              <Images className="size-5 text-saffron" />
              {editingId ? 'Edit Gallery Photo' : 'Add Photo via Google Drive Link'}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Paste any Google Drive file share link (set to &ldquo;Anyone with the link can view&rdquo;) or direct HTTPS image URL.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer self-start"
            >
              <X className="size-3.5" />
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Link2 className="size-3.5 text-saffron" />
                Google Drive Share Link / Direct Image URL *
              </label>
              <input
                type="url"
                required
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/1AbCdEf.../view?usp=sharing"
                className="w-full px-3.5 py-2.5 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none font-mono"
              />
              {isFolderLink ? (
                <p className="text-[11px] font-semibold text-red-700 flex items-center gap-1 mt-1">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  That looks like a Drive folder link. Open the photo inside Drive and copy the individual photo link.
                </p>
              ) : driveId ? (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1 mt-1">
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  Google Drive photo detected (ID: {driveId.slice(0, 12)}…) — auto-converted for instant web display.
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink">Photo Title (English) *</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Book Day Distribution 2026"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink">Photo Title (Bengali, optional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={titleBn}
                  onChange={(e) => setTitleBn(e.target.value)}
                  placeholder="বই দিবস বিতরণ অনুষ্ঠান ২০২৬"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink">Location / Circle</label>
                <input
                  type="text"
                  maxLength={140}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="BARASAT Circle, North 24 Parganas"
                  className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink">Event Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink">Sort Order</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-ink">Caption / Description</label>
              <textarea
                rows={2}
                maxLength={600}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Brief details shown inside the Photo Gallery viewer..."
                className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="size-4 accent-saffron rounded cursor-pointer"
                />
                Publish live on website Photo Gallery
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {editingId ? <Save className="size-4" /> : <Plus className="size-4" />}
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Photo to Gallery'}
              </button>
            </div>
          </div>

          {/* Live Image Preview */}
          <div className="lg:col-span-4 space-y-2">
            <p className="text-xs font-bold text-ink">Live Preview</p>
            <div className="aspect-[4/3] w-full rounded-xl border border-line bg-cream-soft overflow-hidden">
              {previewUrl && isSafeHttpUrl(previewUrl) && !isFolderLink ? (
                <GalleryThumb
                  imageUrl={previewUrl}
                  driveUrl={driveUrl}
                  alt={title || 'Gallery preview'}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-ink-muted p-4 text-center">
                  <Images className="size-8 opacity-40 mb-2" />
                  <p className="text-xs font-semibold">Paste a Google Drive link to preview</p>
                  <p className="text-[11px] mt-1">Make sure link access is set to &ldquo;Anyone with the link&rdquo;.</p>
                </div>
              )}
            </div>
            {driveUrl && isSafeHttpUrl(driveUrl) && (
              <a
                href={driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-saffron hover:underline"
              >
                Open original link
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      </form>

      {/* Gallery Items List */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-ochre-deep">
              Uploaded Gallery Photos ({photos.length})
            </h3>
            <p className="text-xs text-ink-muted">
              {photos.length === 0
                ? 'Currently showing the 3 built-in starter photos on the website until you add your own.'
                : 'Active photos appear live in the website Photo Gallery section and modal.'}
            </p>
          </div>
        </div>

        {photos.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            No custom photos uploaded yet. Paste a Google Drive share link above to add your first photo!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
            {photos.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border overflow-hidden flex flex-col ${
                  p.isActive ? 'border-line bg-white' : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="aspect-[4/3] w-full bg-amber-50 overflow-hidden relative">
                  <GalleryThumb imageUrl={p.imageUrl} driveUrl={p.driveUrl} alt={p.title} />
                  {!p.isActive && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold">
                      Hidden
                    </span>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] text-saffron">
                      #{p.displayOrder} · {p.date || '—'}
                    </p>
                    <h4 className="font-bold text-sm text-ochre-deep mt-0.5 leading-snug">
                      {p.title}
                    </h4>
                    {p.location && <p className="text-xs text-ink-muted mt-0.5">{p.location}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
                    <button
                      type="button"
                      onClick={() => handleEdit(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-ink cursor-pointer"
                    >
                      <Edit3 className="size-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-ink cursor-pointer"
                    >
                      {p.isActive ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                      {p.isActive ? 'Hide' : 'Show'}
                    </button>
                    <a
                      href={p.driveUrl || p.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-saffron"
                      title="Open original link"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === p.id}
                      onClick={() => void handleDelete(p)}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="size-3" />
                      {deletingId === p.id ? 'Deleting...' : 'Delete'}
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
