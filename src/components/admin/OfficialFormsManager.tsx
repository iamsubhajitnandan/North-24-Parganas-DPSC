import { useState } from 'react';
import {
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../../lib/firebase';
import { OperationType, type ActivityLogActionType } from '../../types/sports';
import {
  downloadPrescribedFormText,
  PRESCRIBED_FORMS,
  type OfficialFormRecord,
} from '../../data/dpscPortalData';
import { isSafeHttpUrl } from '../../lib/driveLink';

interface OfficialFormsManagerProps {
  forms: OfficialFormRecord[];
  actorLabel: string;
  onShowToast: (msg: string) => void;
  onLogAction?: (actionType: ActivityLogActionType, title: string, details: string) => void;
}

function todayDisplayDate(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function OfficialFormsManager({
  forms,
  actorLabel,
  onShowToast,
  onLogAction,
}: OfficialFormsManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState('');
  const [title, setTitle] = useState('');
  const [titleBn, setTitleBn] = useState('');
  const [department, setDepartment] = useState('Establishment Cell');
  const [fileSize, setFileSize] = useState('PDF');
  const [updatedOn, setUpdatedOn] = useState(() => todayDisplayDate());
  const [fileUrl, setFileUrl] = useState('');
  const [description, setDescription] = useState('');
  const [fieldsText, setFieldsText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importingDefaults, setImportingDefaults] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setFormCode('');
    setTitle('');
    setTitleBn('');
    setDepartment('Establishment Cell');
    setFileSize('PDF');
    setUpdatedOn(todayDisplayDate());
    setFileUrl('');
    setDescription('');
    setFieldsText('');
    setIsActive(true);
  };

  const handleEdit = (f: OfficialFormRecord) => {
    setEditingId(f.id);
    setFormCode(f.formCode || '');
    setTitle(f.title || '');
    setTitleBn(f.titleBn || '');
    setDepartment(f.department || 'Establishment Cell');
    setFileSize(f.fileSize || 'PDF');
    setUpdatedOn(f.updatedOn || todayDisplayDate());
    setFileUrl(f.fileUrl || '');
    setDescription(f.description || '');
    setFieldsText((f.fieldsSummary || []).join('\n'));
    setIsActive(f.isActive !== false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = formCode.trim().slice(0, 40);
    const cleanTitle = title.trim().slice(0, 220);
    const cleanDept = department.trim().slice(0, 120);
    const cleanUrl = fileUrl.trim().slice(0, 600);
    if (cleanCode.length < 2) {
      onShowToast('Please enter a valid Form Code (e.g. DPSC-FRM-07).');
      return;
    }
    if (cleanTitle.length < 3) {
      onShowToast('Please enter the Form Title.');
      return;
    }
    if (cleanDept.length < 2) {
      onShowToast('Please enter the Department / Cell.');
      return;
    }
    if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
      onShowToast('Download URL must start with https:// or http:// (or leave blank for checklist proforma).');
      return;
    }

    const fieldsSummary = fieldsText
      .split('\n')
      .map((line) => line.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 15);

    setSaving(true);
    try {
      const payload = {
        formCode: cleanCode,
        title: cleanTitle,
        titleBn: titleBn.trim().slice(0, 240),
        department: cleanDept,
        fileSize: fileSize.trim().slice(0, 40),
        updatedOn: updatedOn.trim().slice(0, 40) || todayDisplayDate(),
        description: description.trim().slice(0, 700),
        fileUrl: cleanUrl,
        fieldsSummary,
        isActive,
        updatedBy: actorLabel.slice(0, 128),
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        const existing = forms.find((x) => x.id === editingId);
        await updateDoc(doc(db, 'officialForms', editingId), {
          ...payload,
          createdAt: existing?.createdAt || serverTimestamp(),
        });
        onLogAction?.('config_updated', 'Updated Official Form', `Updated ${cleanCode} — ${cleanTitle}.`);
        onShowToast(`Updated ${cleanCode} successfully.`);
      } else {
        const newRef = doc(collection(db, 'officialForms'));
        await setDoc(newRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onLogAction?.('config_updated', 'Added Official Form', `Published ${cleanCode} — ${cleanTitle}.`);
        onShowToast(`Added ${cleanCode} to Official Forms & Proformas!`);
      }
      resetForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'officialForms');
      onShowToast('Could not save official form. Please verify your permissions and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportDefaults = async () => {
    setImportingDefaults(true);
    try {
      const batch = writeBatch(db);
      for (const f of PRESCRIBED_FORMS) {
        batch.set(doc(db, 'officialForms', f.id), {
          formCode: f.formCode,
          title: f.title,
          titleBn: f.titleBn,
          department: f.department,
          fileSize: f.fileSize,
          updatedOn: f.updatedOn,
          description: f.description,
          fileUrl: '',
          fieldsSummary: f.fieldsSummary.slice(0, 15),
          isActive: true,
          updatedBy: actorLabel.slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      onLogAction?.('config_updated', 'Imported Default Forms', `Imported ${PRESCRIBED_FORMS.length} starter official proformas.`);
      onShowToast(`Loaded all ${PRESCRIBED_FORMS.length} default forms into the database so you can edit or delete any of them.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'officialForms');
      onShowToast('Failed to load default forms.');
    } finally {
      setImportingDefaults(false);
    }
  };

  const handleToggleActive = async (f: OfficialFormRecord) => {
    try {
      await updateDoc(doc(db, 'officialForms', f.id), {
        isActive: !(f.isActive !== false),
        updatedBy: actorLabel.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        f.isActive === false
          ? `${f.formCode} is now visible on the website.`
          : `${f.formCode} hidden from the website.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `officialForms/${f.id}`);
    }
  };

  const handleDelete = async (f: OfficialFormRecord) => {
    setDeletingId(f.id);
    try {
      await deleteDoc(doc(db, 'officialForms', f.id));
      if (editingId === f.id) resetForm();
      onLogAction?.('delete', 'Deleted Official Form', `Deleted ${f.formCode} — ${f.title}.`);
      onShowToast(`Deleted ${f.formCode} from Official Forms & Proformas.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `officialForms/${f.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white border border-line rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ochre-deep flex items-center gap-2">
              <FileText className="size-5 text-saffron" />
              {editingId ? 'Edit Official Form / Proforma' : 'Add New Official Form / Proforma'}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Attach a Google Drive PDF link or direct URL, or leave blank to offer a downloadable checklist proforma.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {forms.length === 0 && (
              <button
                type="button"
                disabled={importingDefaults}
                onClick={() => void handleImportDefaults()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-900 cursor-pointer disabled:opacity-60"
              >
                <Upload className="size-3.5" />
                {importingDefaults ? 'Loading...' : 'Load 6 Default Forms'}
              </button>
            )}
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ochre-deep cursor-pointer"
              >
                <X className="size-3.5" />
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Form Code *</label>
            <input
              type="text"
              required
              maxLength={40}
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder="e.g. DPSC-FRM-07"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:border-saffron focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Department / Cell *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Establishment Cell"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Updated Date</label>
            <input
              type="text"
              maxLength={40}
              value={updatedOn}
              onChange={(e) => setUpdatedOn(e.target.value)}
              placeholder="29-12-2026"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm font-mono focus:border-saffron focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">File Size / Label</label>
            <input
              type="text"
              maxLength={40}
              value={fileSize}
              onChange={(e) => setFileSize(e.target.value)}
              placeholder="PDF · 250 KB"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Form Title (English) *</label>
            <input
              type="text"
              required
              maxLength={220}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Teacher Joining Report Proforma"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Form Title (Bengali, optional)</label>
            <input
              type="text"
              maxLength={240}
              value={titleBn}
              onChange={(e) => setTitleBn(e.target.value)}
              placeholder="শিক্ষক যোগদান প্রতিবেদন ফর্ম"
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-ink flex items-center gap-1.5">
            <Link2 className="size-3.5 text-saffron" />
            PDF / Google Drive Download Link (optional)
          </label>
          <input
            type="url"
            maxLength={600}
            value={fileUrl}
            onChange={(e) => setFileUrl(e.target.value)}
            placeholder="https://drive.google.com/file/d/.../view?usp=sharing (leave blank for text checklist download)"
            className="w-full px-3.5 py-2 rounded-lg border border-line text-sm font-mono focus:border-saffron focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Description</label>
            <textarea
              rows={3}
              maxLength={700}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief instructions on who should submit this form and through which channel..."
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none resize-y"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink">Required Enclosures Checklist (one per line, optional)</label>
            <textarea
              rows={3}
              value={fieldsText}
              onChange={(e) => setFieldsText(e.target.value)}
              placeholder={'Teacher Name & Employee ID\nSchool Name & UDISE Code\nSI of Schools Endorsement'}
              className="w-full px-3 py-2 rounded-lg border border-line text-sm focus:border-saffron focus:outline-none resize-y"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-ink cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="size-4 accent-saffron rounded cursor-pointer"
            />
            Show live in website Official Forms &amp; Proformas section
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-saffron hover:bg-saffron-hover text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            {editingId ? <Save className="size-4" /> : <Plus className="size-4" />}
            {saving ? 'Saving...' : editingId ? 'Save Form Changes' : 'Add Official Form'}
          </button>
        </div>
      </form>

      {/* Managed Forms List */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-ochre-deep">
              Official Forms &amp; Proformas ({forms.length})
            </h3>
            <p className="text-xs text-ink-muted">
              {forms.length === 0
                ? 'Showing the 6 built-in starter proformas on the website. Add a new form or click "Load 6 Default Forms" above to edit/delete any of them.'
                : 'Changes here immediately sync with the public Downloads repository on the homepage.'}
            </p>
          </div>
        </div>

        {forms.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted space-y-3">
            <p>No forms stored in database yet.</p>
            <button
              type="button"
              disabled={importingDefaults}
              onClick={() => void handleImportDefaults()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ochre-deep hover:bg-saffron text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Upload className="size-3.5" />
              {importingDefaults ? 'Loading Defaults...' : 'Load 6 Default Forms to Manage / Delete'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {forms.map((f) => (
              <div
                key={f.id}
                className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  f.isActive === false ? 'bg-slate-50 opacity-75' : 'bg-white'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="font-mono font-bold text-saffron">{f.formCode}</span>
                    <span>·</span>
                    <span>{f.department}</span>
                    <span>·</span>
                    <span className="font-mono">Updated {f.updatedOn}</span>
                    {f.fileSize && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{f.fileSize}</span>
                      </>
                    )}
                    {f.isActive === false && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold">
                        Hidden
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-ochre-deep leading-snug">{f.title}</h4>
                  {f.description && (
                    <p className="text-xs text-ink-muted max-w-3xl">{f.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {f.fileUrl ? (
                    <a
                      href={f.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11px] font-bold text-amber-900"
                    >
                      <ExternalLink className="size-3" />
                      Open PDF
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => downloadPrescribedFormText(f)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-ink cursor-pointer"
                    >
                      <Download className="size-3" />
                      Checklist
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEdit(f)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-ink cursor-pointer"
                  >
                    <Edit3 className="size-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(f)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-white hover:border-saffron text-[11px] font-bold text-ink cursor-pointer"
                  >
                    {f.isActive === false ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                    {f.isActive === false ? 'Show' : 'Hide'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === f.id}
                    onClick={() => void handleDelete(f)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="size-3" />
                    {deletingId === f.id ? 'Deleting...' : 'Delete'}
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
