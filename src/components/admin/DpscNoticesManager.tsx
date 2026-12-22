import { useMemo, useState } from 'react';
import {
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Pin,
  Plus,
  Save,
  Search,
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
import {
  OperationType,
  type ActivityLogActionType,
  type OfficialNoticeCategory,
  type OfficialNoticeRecord,
} from '../../types/sports';

const NOTICE_CATEGORIES: OfficialNoticeCategory[] = ['Notice', 'Circular', 'Sports', 'General'];

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidHttpUrlOrEmpty(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > 600) return false;
  return /^https?:\/\/\S+$/i.test(trimmed);
}

interface DpscNoticesManagerProps {
  notices: OfficialNoticeRecord[];
  actorLabel: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

export function DpscNoticesManager({
  notices,
  actorLabel,
  onShowToast,
  onLogAction,
}: DpscNoticesManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [category, setCategory] = useState<OfficialNoticeCategory>('Notice');
  const [referenceNo, setReferenceNo] = useState('');
  const [description, setDescription] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [filterCategory, setFilterCategory] = useState<'ALL' | OfficialNoticeCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDate(todayIsoDate());
    setCategory('Notice');
    setReferenceNo('');
    setDescription('');
    setPdfUrl('');
    setIsPinned(false);
    setIsActive(true);
    setErrorMsg('');
  };

  const handleStartEdit = (n: OfficialNoticeRecord) => {
    setEditingId(n.id);
    setTitle(n.title);
    setDate(n.date || todayIsoDate());
    setCategory(n.category || 'Notice');
    setReferenceNo(n.referenceNo || '');
    setDescription(n.description || '');
    setPdfUrl(n.pdfUrl || '');
    setIsPinned(Boolean(n.isPinned));
    setIsActive(n.isActive !== false);
    setErrorMsg('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanTitle = title.trim().slice(0, 200);
    const cleanDate = date.trim();
    const cleanRef = referenceNo.trim().slice(0, 80);
    const cleanDesc = description.trim().slice(0, 600);
    const cleanPdf = pdfUrl.trim().slice(0, 600);

    if (cleanTitle.length < 3) {
      setErrorMsg('Please enter a notice title (at least 3 characters).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setErrorMsg('Please choose a valid publication date.');
      return;
    }
    if (!isValidHttpUrlOrEmpty(cleanPdf)) {
      setErrorMsg('PDF / Document link must start with https:// or http:// (or leave blank).');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'dpscNotices', editingId), {
          title: cleanTitle,
          date: cleanDate,
          category,
          referenceNo: cleanRef,
          description: cleanDesc,
          pdfUrl: cleanPdf,
          isPinned,
          isActive,
          updatedBy: actorLabel.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
        onLogAction?.('notice_updated', 'Updated Official DPSC Notice', `[${category}] ${cleanTitle}`);
        onShowToast('Official notice updated and synced to homepage.');
      } else {
        const newRef = doc(collection(db, 'dpscNotices'));
        await setDoc(newRef, {
          title: cleanTitle,
          date: cleanDate,
          category,
          referenceNo: cleanRef,
          description: cleanDesc,
          pdfUrl: cleanPdf,
          isPinned,
          isActive,
          updatedBy: actorLabel.slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onLogAction?.('notice_updated', 'Published Official DPSC Notice', `[${category}] ${cleanTitle}`);
        onShowToast('Official notice published to the public homepage.');
      }
      resetForm();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save notice.';
      setErrorMsg(msg);
      if (editingId) {
        handleFirestoreError(err, OperationType.UPDATE, `dpscNotices/${editingId}`);
      } else {
        handleFirestoreError(err, OperationType.CREATE, 'dpscNotices');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleField = async (n: OfficialNoticeRecord, field: 'isActive' | 'isPinned') => {
    try {
      const nextVal = !Boolean(n[field]);
      await updateDoc(doc(db, 'dpscNotices', n.id), {
        [field]: nextVal,
        updatedBy: actorLabel.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        field === 'isActive'
          ? nextVal
            ? 'Notice is now visible on the homepage.'
            : 'Notice hidden from the homepage.'
          : nextVal
            ? 'Notice pinned to top.'
            : 'Notice unpinned.'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to update notice.');
    }
  };

  const handleDelete = async (n: OfficialNoticeRecord) => {
    setDeletingId(n.id);
    try {
      await deleteDoc(doc(db, 'dpscNotices', n.id));
      if (editingId === n.id) resetForm();
      onLogAction?.('delete', 'Deleted Official DPSC Notice', n.title);
      onShowToast(`Deleted "${n.title}".`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to delete notice.');
    } finally {
      setDeletingId(null);
    }
  };

  const sortedAndFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...notices]
      .filter((n) => {
        if (filterCategory !== 'ALL' && n.category !== filterCategory) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          (n.referenceNo || '').toLowerCase().includes(q) ||
          (n.description || '').toLowerCase().includes(q) ||
          n.date.includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
        return (b.date || '').localeCompare(a.date || '');
      });
  }, [notices, filterCategory, searchQuery]);

  const activeCount = notices.filter((n) => n.isActive).length;
  const pdfCount = notices.filter((n) => n.isActive && Boolean(n.pdfUrl?.trim())).length;

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ochre-deep">
            Manage Notices, Circulars &amp; Official Downloads
          </h2>
          <p className="text-xs text-ink-muted">
            Updates published here appear immediately on the public DPSC North 24 Parganas homepage (n24pgsdpsc.in) without requiring visitors to log in.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-ink-muted shrink-0">
          <span>
            Active: <strong className="font-mono text-ochre-deep tabular-nums">{activeCount}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            PDF Downloads: <strong className="font-mono text-saffron tabular-nums">{pdfCount}</strong>
          </span>
        </div>
      </div>

      {/* Create / Edit Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="bg-white border border-line rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2 text-ochre-deep">
            <FileText className="size-4 text-saffron shrink-0" />
            <h3 className="font-display text-base font-bold">
              {editingId ? 'Edit Official Notice' : 'Publish New Notice / Circular'}
            </h3>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer"
            >
              <X className="size-3.5" />
              Cancel Edit
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label htmlFor="dpsc-notice-title" className="block text-xs font-bold text-ochre-deep mb-1">
              Notice Title *
            </label>
            <input
              id="dpsc-notice-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Revised Schedule for District Primary School Annual Inspection"
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="dpsc-notice-date" className="block text-xs font-bold text-ochre-deep mb-1">
              Publication Date *
            </label>
            <input
              id="dpsc-notice-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:outline-none focus:border-saffron"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="dpsc-notice-category" className="block text-xs font-bold text-ochre-deep mb-1">
              Category *
            </label>
            <select
              id="dpsc-notice-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as OfficialNoticeCategory)}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white text-sm font-semibold text-ochre-deep focus:outline-none focus:border-saffron"
            >
              {NOTICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="dpsc-notice-ref" className="block text-xs font-bold text-ochre-deep mb-1">
              Memo / Reference No. (Optional)
            </label>
            <input
              id="dpsc-notice-ref"
              type="text"
              maxLength={80}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. Memo No. 412/DPSC/N24P"
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>

          <div className="md:col-span-8">
            <label htmlFor="dpsc-notice-pdf" className="block text-xs font-bold text-ochre-deep mb-1">
              PDF / Document Link URL (Optional)
            </label>
            <input
              id="dpsc-notice-pdf"
              type="url"
              maxLength={600}
              value={pdfUrl}
              onChange={(e) => setPdfUrl(e.target.value)}
              placeholder="https://drive.google.com/... or direct https://...pdf link"
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
            <p className="text-[11px] text-ink-muted mt-1">
              Paste a public Google Drive or hosted PDF link so visitors can view and download directly (Firebase Storage is not enabled in this workspace).
            </p>
          </div>

          <div className="md:col-span-12">
            <label htmlFor="dpsc-notice-desc" className="block text-xs font-bold text-ochre-deep mb-1">
              Short Summary / Description (Optional)
            </label>
            <textarea
              id="dpsc-notice-desc"
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief note shown beneath the title on the public Notices & Circulars Board…"
              className="w-full px-3.5 py-2 rounded-lg border border-line text-sm focus:outline-none focus:border-saffron"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-line">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-ochre-deep cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="size-4 accent-saffron"
              />
              Pin to top of Notices Board
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="size-4 accent-emerald-600"
              />
              Publish publicly on homepage
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {editingId ? <Save className="size-4" /> : <Plus className="size-4" />}
            {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Publish Notice'}
          </button>
        </div>
      </form>

      {/* Existing Notices List */}
      <div className="bg-white border border-line rounded-xl overflow-hidden">
        <div className="p-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface/50">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...NOTICE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filterCategory === cat
                    ? 'bg-ochre-deep text-white'
                    : 'bg-white border border-line text-ink-muted hover:text-ochre-deep'
                }`}
              >
                {cat === 'ALL' ? `All (${notices.length})` : cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="size-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, memo no, date…"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line bg-white text-xs focus:outline-none focus:border-saffron"
            />
          </div>
        </div>

        {sortedAndFiltered.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            No official notices match the current filter. Publish your first notice above to populate the homepage board.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {sortedAndFiltered.map((n) => (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  !n.isActive ? 'bg-surface/60 opacity-80' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums font-semibold text-ochre-deep">{n.date}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-saffron">{n.category}</span>
                    {n.referenceNo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{n.referenceNo}</span>
                      </>
                    )}
                    {n.isPinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-ochre-deep">Pinned</span>
                      </>
                    )}
                    {!n.isActive && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-red-700">Hidden</span>
                      </>
                    )}
                  </div>
                  <h4 className="font-display text-base font-bold text-ochre-deep leading-snug">
                    {n.title}
                  </h4>
                  {n.description && (
                    <p className="text-xs text-ink-muted leading-relaxed max-w-3xl">{n.description}</p>
                  )}
                  {n.pdfUrl && (
                    <a
                      href={n.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-saffron hover:underline pt-0.5"
                    >
                      <ExternalLink className="size-3.5" />
                      Open Linked PDF / Document
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleField(n, 'isPinned')}
                    title={n.isPinned ? 'Unpin notice' : 'Pin notice to top'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      n.isPinned
                        ? 'bg-saffron-soft border-saffron/40 text-ochre-deep'
                        : 'bg-white border-line text-ink-muted hover:text-ochre-deep'
                    }`}
                  >
                    <Pin className="size-3.5" />
                    {n.isPinned ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleField(n, 'isActive')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      n.isActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-surface border-line text-ink-muted hover:text-ochre-deep'
                    }`}
                  >
                    {n.isActive ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                    {n.isActive ? 'Visible' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartEdit(n)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ochre-deep hover:border-saffron cursor-pointer"
                  >
                    <Edit3 className="size-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === n.id}
                    onClick={() => void handleDelete(n)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
