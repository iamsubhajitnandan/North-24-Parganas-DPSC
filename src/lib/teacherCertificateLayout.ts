import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export interface TeacherCertBoxPlacement {
  x: number; // normalized 0..1 left
  y: number; // normalized 0..1 top
  w: number; // normalized 0..1 width
  h: number; // normalized 0..1 height
}

export interface TeacherCertTextPlacement {
  x1: number; // normalized 0..1 left
  x2: number; // normalized 0..1 right
  lineY: number; // normalized 0..1 baseline Y
  fontSize: number; // px on 1600x1200 canvas
}

export interface TeacherCertificateLayout {
  teacherName: TeacherCertTextPlacement;
  assignedWork: TeacherCertTextPlacement;
  issueDate: TeacherCertTextPlacement;
  certCode: TeacherCertTextPlacement;
  qrBox: TeacherCertBoxPlacement;
}

export type TeacherCertFieldKey = keyof TeacherCertificateLayout;
export type TeacherCertTextFieldKey = Exclude<TeacherCertFieldKey, 'qrBox'>;

export const TEACHER_CERT_TEXT_FIELDS: Array<{
  key: TeacherCertTextFieldKey;
  label: string;
  baselineOffsetPx: number;
}> = [
  { key: 'teacherName', label: 'Teacher / Volunteer Name', baselineOffsetPx: 10 },
  { key: 'assignedWork', label: 'Assigned Work', baselineOffsetPx: 6 },
  { key: 'issueDate', label: 'Date', baselineOffsetPx: 5 },
  { key: 'certCode', label: 'Certificate ID', baselineOffsetPx: 5 },
];

export const TEACHER_CERT_BOX_FIELDS: Array<{ key: 'qrBox'; label: string }> = [
  { key: 'qrBox', label: 'Verification QR Code' },
];

// Measured baseline defaults on the 6400x4800 official Certificate of Appreciation PNG (normalized 0..1)
export const DEFAULT_TEACHER_CERT_LAYOUT: TeacherCertificateLayout = {
  teacherName: { x1: 0.292, x2: 0.708, lineY: 0.6442, fontSize: 46 },
  assignedWork: { x1: 0.438, x2: 0.785, lineY: 0.6942, fontSize: 26 },
  issueDate: { x1: 0.274, x2: 0.418, lineY: 0.8771, fontSize: 20 },
  certCode: { x1: 0.324, x2: 0.419, lineY: 0.9108, fontSize: 15 },
  qrBox: { x: 0.445, y: 0.818, w: 0.0705, h: 0.094 },
};

const STORAGE_KEY = 'n24p_teacher_cert_layout_v1';

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 10000) / 10000;
}

export function normalizeTeacherCertLayout(
  raw?: Partial<TeacherCertificateLayout> | null
): TeacherCertificateLayout {
  const d = DEFAULT_TEACHER_CERT_LAYOUT;
  const r = raw ?? {};

  const normBox = (
    src: Partial<TeacherCertBoxPlacement> | undefined,
    fb: TeacherCertBoxPlacement
  ): TeacherCertBoxPlacement => {
    const w = num(src?.w, fb.w, 0.035, 0.3);
    const h = num(src?.h, fb.h, 0.045, 0.35);
    const x = num(src?.x, fb.x, 0, 1 - w);
    const y = num(src?.y, fb.y, 0, 1 - h);
    return { x, y, w, h };
  };

  const normText = (
    src: Partial<TeacherCertTextPlacement> | undefined,
    fb: TeacherCertTextPlacement
  ): TeacherCertTextPlacement => {
    const x1 = num(src?.x1, fb.x1, 0, 0.94);
    const rawX2 = num(src?.x2, fb.x2, 0.05, 1);
    const x2 = rawX2 > x1 + 0.04 ? rawX2 : Math.min(1, Math.round((x1 + 0.08) * 10000) / 10000);
    const lineY = num(src?.lineY, fb.lineY, 0.04, 0.98);
    const fontSize = Math.round(
      Math.min(
        72,
        Math.max(
          8,
          typeof src?.fontSize === 'number' && Number.isFinite(src.fontSize)
            ? src.fontSize
            : fb.fontSize
        )
      )
    );
    return { x1, x2, lineY, fontSize };
  };

  return {
    teacherName: normText(r.teacherName, d.teacherName),
    assignedWork: normText(r.assignedWork, d.assignedWork),
    issueDate: normText(r.issueDate, d.issueDate),
    certCode: normText(r.certCode, d.certCode),
    qrBox: normBox(r.qrBox, d.qrBox),
  };
}

export function isCustomTeacherCertLayout(layout: TeacherCertificateLayout): boolean {
  const norm = normalizeTeacherCertLayout(layout);
  return JSON.stringify(norm) !== JSON.stringify(DEFAULT_TEACHER_CERT_LAYOUT);
}

export function loadTeacherCertLayoutLocal(): TeacherCertificateLayout | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as Partial<TeacherCertificateLayout>;
    return normalizeTeacherCertLayout(parsed);
  } catch {
    return null;
  }
}

export function saveTeacherCertLayoutLocal(layout: TeacherCertificateLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeTeacherCertLayout(layout)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Loads the calibrated Volunteer Teacher certificate layout from Firestore
 * (`settings/teacher_cert_layout`), falling back to localStorage and then measured defaults.
 */
export async function fetchTeacherCertLayout(): Promise<{
  layout: TeacherCertificateLayout;
  source: 'cloud' | 'local' | 'default';
}> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'teacher_cert_layout'));
    if (snap.exists()) {
      const data = snap.data() as { layoutJson?: string };
      if (typeof data.layoutJson === 'string' && data.layoutJson.trim()) {
        const parsed = JSON.parse(data.layoutJson) as Partial<TeacherCertificateLayout>;
        const normalized = normalizeTeacherCertLayout(parsed);
        saveTeacherCertLayoutLocal(normalized);
        return { layout: normalized, source: 'cloud' };
      }
    }
  } catch {
    // Fall back to localStorage / default quietly
  }
  const local = loadTeacherCertLayoutLocal();
  if (local) return { layout: local, source: 'local' };
  return { layout: DEFAULT_TEACHER_CERT_LAYOUT, source: 'default' };
}

/**
 * Saves the calibrated layout once to Firestore (`settings/teacher_cert_layout`)
 * AND mirrors to localStorage so every admin device & public download uses it immediately.
 */
export async function persistTeacherCertLayout(
  layout: TeacherCertificateLayout,
  actorUid?: string
): Promise<{ layout: TeacherCertificateLayout; savedToCloud: boolean }> {
  const normalized = normalizeTeacherCertLayout(layout);
  saveTeacherCertLayoutLocal(normalized);
  try {
    await setDoc(doc(db, 'settings', 'teacher_cert_layout'), {
      layoutJson: JSON.stringify(normalized),
      updatedBy: (actorUid || 'admin').slice(0, 128),
      updatedAt: serverTimestamp(),
    });
    return { layout: normalized, savedToCloud: true };
  } catch (err) {
    console.warn('Saved teacher certificate layout locally; cloud sync skipped:', err);
    return { layout: normalized, savedToCloud: false };
  }
}
