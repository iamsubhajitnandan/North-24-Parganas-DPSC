import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export interface CertBoxPlacement {
  x: number; // normalized 0..1 left
  y: number; // normalized 0..1 top
  w: number; // normalized 0..1 width
  h: number; // normalized 0..1 height
}

export interface CertTextPlacement {
  x1: number; // normalized 0..1 left
  x2: number; // normalized 0..1 right
  lineY: number; // normalized 0..1 baseline Y
  fontSize: number; // px on 1600x1200 canvas
}

export interface StudentCertificateLayout {
  qrBox: CertBoxPlacement;
  photoBox: CertBoxPlacement;
  studentName: CertTextPlacement;
  schoolName: CertTextPlacement;
  circleName: CertTextPlacement;
  eventName: CertTextPlacement;
  groupLabel: CertTextPlacement;
  positionLabel: CertTextPlacement;
  slNo: CertTextPlacement;
  date: CertTextPlacement;
}

export type StudentCertFieldKey = keyof StudentCertificateLayout;

export const STUDENT_CERT_TEXT_FIELDS: Array<{ key: StudentCertFieldKey; label: string }> = [
  { key: 'studentName', label: 'Student Name' },
  { key: 'schoolName', label: 'School Name' },
  { key: 'circleName', label: 'Circle Name' },
  { key: 'eventName', label: 'Event Name' },
  { key: 'groupLabel', label: 'Group' },
  { key: 'positionLabel', label: 'Position' },
  { key: 'slNo', label: 'Sl. No.' },
  { key: 'date', label: 'Date' },
];

export const STUDENT_CERT_BOX_FIELDS: Array<{ key: 'qrBox' | 'photoBox'; label: string }> = [
  { key: 'qrBox', label: 'QR Code (Left)' },
  { key: 'photoBox', label: 'Student Photo (Right)' },
];

export const DEFAULT_STUDENT_CERT_LAYOUT: StudentCertificateLayout = {
  qrBox: { x: 0.1089, y: 0.5625, w: 0.1104, h: 0.179 },
  photoBox: { x: 0.7837, y: 0.5632, w: 0.1084, h: 0.1797 },
  studentName: { x1: 0.476, x2: 0.74, lineY: 0.5693, fontSize: 30 },
  schoolName: { x1: 0.33, x2: 0.611, lineY: 0.5999, fontSize: 23 },
  circleName: { x1: 0.301, x2: 0.491, lineY: 0.6309, fontSize: 22 },
  eventName: { x1: 0.304, x2: 0.74, lineY: 0.6621, fontSize: 25 },
  groupLabel: { x1: 0.308, x2: 0.489, lineY: 0.6921, fontSize: 22 },
  positionLabel: { x1: 0.566, x2: 0.74, lineY: 0.6921, fontSize: 25 },
  slNo: { x1: 0.305, x2: 0.405, lineY: 0.7946, fontSize: 19 },
  date: { x1: 0.654, x2: 0.74, lineY: 0.7946, fontSize: 19 },
};

const STORAGE_KEY = 'n24p_student_cert_layout_v1';

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 10000) / 10000;
}

export function normalizeStudentCertLayout(raw?: Partial<StudentCertificateLayout> | null): StudentCertificateLayout {
  const d = DEFAULT_STUDENT_CERT_LAYOUT;
  const r = raw ?? {};

  const normBox = (src: Partial<CertBoxPlacement> | undefined, fb: CertBoxPlacement): CertBoxPlacement => {
    const w = num(src?.w, fb.w, 0.04, 0.35);
    const h = num(src?.h, fb.h, 0.05, 0.42);
    const x = num(src?.x, fb.x, 0, 1 - w);
    const y = num(src?.y, fb.y, 0, 1 - h);
    return { x, y, w, h };
  };

  const normText = (src: Partial<CertTextPlacement> | undefined, fb: CertTextPlacement): CertTextPlacement => {
    const x1 = num(src?.x1, fb.x1, 0, 0.94);
    const rawX2 = num(src?.x2, fb.x2, 0.05, 1);
    const x2 = rawX2 > x1 + 0.04 ? rawX2 : Math.min(1, Math.round((x1 + 0.08) * 10000) / 10000);
    const lineY = num(src?.lineY, fb.lineY, 0.04, 0.98);
    const fontSize = Math.round(Math.min(60, Math.max(10, typeof src?.fontSize === 'number' && Number.isFinite(src.fontSize) ? src.fontSize : fb.fontSize)));
    return { x1, x2, lineY, fontSize };
  };

  return {
    qrBox: normBox(r.qrBox, d.qrBox),
    photoBox: normBox(r.photoBox, d.photoBox),
    studentName: normText(r.studentName, d.studentName),
    schoolName: normText(r.schoolName, d.schoolName),
    circleName: normText(r.circleName, d.circleName),
    eventName: normText(r.eventName, d.eventName),
    groupLabel: normText(r.groupLabel, d.groupLabel),
    positionLabel: normText(r.positionLabel, d.positionLabel),
    slNo: normText(r.slNo, d.slNo),
    date: normText(r.date, d.date),
  };
}

export function isCustomStudentCertLayout(layout: StudentCertificateLayout): boolean {
  const norm = normalizeStudentCertLayout(layout);
  return JSON.stringify(norm) !== JSON.stringify(DEFAULT_STUDENT_CERT_LAYOUT);
}

export function loadStudentCertLayoutLocal(): StudentCertificateLayout | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as Partial<StudentCertificateLayout>;
    return normalizeStudentCertLayout(parsed);
  } catch {
    return null;
  }
}

export function saveStudentCertLayoutLocal(layout: StudentCertificateLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeStudentCertLayout(layout)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStudentCertLayoutLocal(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Loads the calibrated layout from Firestore (`settings/student_cert_layout`),
 * falling back to localStorage and then measured defaults.
 */
export async function fetchStudentCertLayout(): Promise<{
  layout: StudentCertificateLayout;
  source: 'cloud' | 'local' | 'default';
}> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'student_cert_layout'));
    if (snap.exists()) {
      const data = snap.data() as { layoutJson?: string };
      if (typeof data.layoutJson === 'string' && data.layoutJson.trim()) {
        const parsed = JSON.parse(data.layoutJson) as Partial<StudentCertificateLayout>;
        const normalized = normalizeStudentCertLayout(parsed);
        saveStudentCertLayoutLocal(normalized);
        return { layout: normalized, source: 'cloud' };
      }
    }
  } catch {
    // Fall back to localStorage / default quietly
  }
  const local = loadStudentCertLayoutLocal();
  if (local) return { layout: local, source: 'local' };
  return { layout: DEFAULT_STUDENT_CERT_LAYOUT, source: 'default' };
}

/**
 * Saves the calibrated layout once to Firestore (`settings/student_cert_layout`)
 * AND mirrors to localStorage so every admin device & public download uses it immediately.
 */
export async function persistStudentCertLayout(
  layout: StudentCertificateLayout,
  actorUid?: string
): Promise<{ layout: StudentCertificateLayout; savedToCloud: boolean }> {
  const normalized = normalizeStudentCertLayout(layout);
  saveStudentCertLayoutLocal(normalized);
  try {
    await setDoc(doc(db, 'settings', 'student_cert_layout'), {
      layoutJson: JSON.stringify(normalized),
      updatedBy: (actorUid || 'admin').slice(0, 128),
      updatedAt: serverTimestamp(),
    });
    return { layout: normalized, savedToCloud: true };
  } catch (err) {
    console.warn('Saved certificate layout locally; cloud sync skipped:', err);
    return { layout: normalized, savedToCloud: false };
  }
}
