import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { OperationType } from '../types/sports';
import type {
  AppointmentStatusPublic,
  AppointmentSubmission,
  FontScale,
  GrievanceStatusPublic,
  GrievanceSubmission,
  PortalLang,
  ServiceModalType,
} from '../data/dpscPortalData';
import type { OfficialNoticeRecord } from '../types/sports';

const VISITOR_KEY = 'n24p_dpsc_visitor_count_v2';
const GRIEVANCES_KEY = 'n24p_dpsc_grievances_v1';
const APPOINTMENTS_KEY = 'n24p_dpsc_appointments_v1';

interface PortalUiContextValue {
  lang: PortalLang;
  toggleLang: () => void;
  fontScale: FontScale;
  setFontScale: (next: FontScale) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  noticeCategory: string;
  setNoticeCategory: (cat: string) => void;
  activeServiceModal: ServiceModalType;
  openServiceModal: (modal: ServiceModalType) => void;
  closeServiceModal: () => void;
  previewNotice: OfficialNoticeRecord | null;
  setPreviewNotice: (notice: OfficialNoticeRecord | null) => void;
  visitorCount: number;
  grievances: GrievanceSubmission[];
  addGrievance: (
    input: Omit<GrievanceSubmission, 'id' | 'trackingId' | 'status' | 'submittedAt'>
  ) => Promise<GrievanceSubmission>;
  lookupGrievanceStatus: (trackingId: string) => Promise<GrievanceStatusPublic | null>;
  appointments: AppointmentSubmission[];
  addAppointment: (
    input: Omit<AppointmentSubmission, 'id' | 'refId' | 'status' | 'submittedAt'>
  ) => Promise<AppointmentSubmission>;
  lookupAppointmentStatus: (refId: string) => Promise<AppointmentStatusPublic | null>;
}

const PortalUiContext = createContext<PortalUiContextValue | null>(null);

function loadList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeCodeSuffix(): string {
  const num = 10000 + Math.floor(Math.random() * 89999);
  return String(num);
}

export function PortalUiProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<PortalLang>('en');
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [highContrast, setHighContrast] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [noticeCategory, setNoticeCategory] = useState('All');
  const [activeServiceModal, setActiveServiceModal] = useState<ServiceModalType>(null);
  const [previewNotice, setPreviewNotice] = useState<OfficialNoticeRecord | null>(null);
  const [grievances, setGrievances] = useState<GrievanceSubmission[]>(() => loadList(GRIEVANCES_KEY));
  const [appointments, setAppointments] = useState<AppointmentSubmission[]>(() => loadList(APPOINTMENTS_KEY));
  const [visitorCount, setVisitorCount] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(VISITOR_KEY));
      const next = Number.isFinite(saved) && saved >= 12480 ? saved + 1 : 12481;
      localStorage.setItem(VISITOR_KEY, String(next));
      return next;
    } catch {
      return 12481;
    }
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-font-scale', fontScale);
  }, [fontScale]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('hc', highContrast);
  }, [highContrast]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setVisitorCount((prev) => prev);
  }, []);

  const toggleLang = useCallback(() => {
    setLang((prev) => (prev === 'en' ? 'bn' : 'en'));
  }, []);

  const toggleHighContrast = useCallback(() => {
    setHighContrast((prev) => !prev);
  }, []);

  const openServiceModal = useCallback((modal: ServiceModalType) => {
    setActiveServiceModal(modal);
  }, []);

  const closeServiceModal = useCallback(() => {
    setActiveServiceModal(null);
  }, []);

  const addGrievance = useCallback(
    async (
      input: Omit<GrievanceSubmission, 'id' | 'trackingId' | 'status' | 'submittedAt'>
    ): Promise<GrievanceSubmission> => {
      const year = new Date().getFullYear();
      const trackingId = `N24P-GRV-${year}-${makeCodeSuffix()}`;
      const submittedAt = new Date().toISOString().slice(0, 10);

      const cleanPayload = {
        trackingId,
        applicantName: input.applicantName.trim().slice(0, 120),
        designation: (input.designation || 'Primary Teacher').trim().slice(0, 80),
        phone: input.phone.trim().slice(0, 24),
        email: (input.email || '').trim().slice(0, 160),
        subDivision: (input.subDivision || 'Barasat').trim().slice(0, 60),
        circle: (input.circle || '').trim().slice(0, 100),
        category: (input.category || 'General Service Matter').trim().slice(0, 100),
        subject: input.subject.trim().slice(0, 200),
        description: (input.description || '').trim().slice(0, 1200),
        status: 'Registered & Forwarded' as const,
        adminRemarks: '',
        submittedAt,
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'dpscGrievances', trackingId), {
          ...cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'dpscGrievanceStatus', trackingId), {
          trackingId,
          status: cleanPayload.status,
          category: cleanPayload.category,
          subDivision: cleanPayload.subDivision,
          circle: cleanPayload.circle,
          adminRemarks: '',
          submittedAt,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `dpscGrievances/${trackingId}`);
      }

      const record: GrievanceSubmission = {
        ...cleanPayload,
        id: trackingId,
      };
      setGrievances((prev) => {
        const next = [record, ...prev.slice(0, 19)];
        try {
          localStorage.setItem(GRIEVANCES_KEY, JSON.stringify(next));
        } catch {
          // ignore quota issues
        }
        return next;
      });
      return record;
    },
    []
  );

  const lookupGrievanceStatus = useCallback(
    async (rawTrackingId: string): Promise<GrievanceStatusPublic | null> => {
      const trackingId = rawTrackingId.trim().toUpperCase();
      if (!/^N24P-GRV-[0-9]{4}-[0-9]{3,6}$/.test(trackingId)) return null;
      try {
        const snap = await getDoc(doc(db, 'dpscGrievanceStatus', trackingId));
        if (!snap.exists()) return null;
        return snap.data() as GrievanceStatusPublic;
      } catch {
        return null;
      }
    },
    []
  );

  const addAppointment = useCallback(
    async (
      input: Omit<AppointmentSubmission, 'id' | 'refId' | 'status' | 'submittedAt'>
    ): Promise<AppointmentSubmission> => {
      const year = new Date().getFullYear();
      const refId = `N24P-APT-${year}-${makeCodeSuffix()}`;
      const submittedAt = new Date().toISOString().slice(0, 10);

      const cleanPayload = {
        refId,
        applicantName: input.applicantName.trim().slice(0, 120),
        designation: (input.designation || 'Assistant Teacher').trim().slice(0, 80),
        schoolOrOrg: (input.schoolOrOrg || '').trim().slice(0, 160),
        circle: (input.circle || 'BARASAT').trim().slice(0, 100),
        phone: input.phone.trim().slice(0, 24),
        preferredDate: (input.preferredDate || '').trim().slice(0, 20),
        allottedDate: '',
        purpose: (input.purpose || 'General Representation').trim().slice(0, 180),
        details: (input.details || '').trim().slice(0, 800),
        status: 'Pending Review' as const,
        adminRemarks: '',
        submittedAt,
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'dpscAppointments', refId), {
          ...cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'dpscAppointmentStatus', refId), {
          refId,
          status: cleanPayload.status,
          purpose: cleanPayload.purpose,
          circle: cleanPayload.circle,
          preferredDate: cleanPayload.preferredDate,
          allottedDate: '',
          adminRemarks: '',
          submittedAt,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `dpscAppointments/${refId}`);
      }

      const record: AppointmentSubmission = {
        ...cleanPayload,
        id: refId,
      };
      setAppointments((prev) => {
        const next = [record, ...prev.slice(0, 19)];
        try {
          localStorage.setItem(APPOINTMENTS_KEY, JSON.stringify(next));
        } catch {
          // ignore quota issues
        }
        return next;
      });
      return record;
    },
    []
  );

  const lookupAppointmentStatus = useCallback(
    async (rawRefId: string): Promise<AppointmentStatusPublic | null> => {
      const refId = rawRefId.trim().toUpperCase();
      if (!/^N24P-APT-[0-9]{4}-[0-9]{3,6}$/.test(refId)) return null;
      try {
        const snap = await getDoc(doc(db, 'dpscAppointmentStatus', refId));
        if (!snap.exists()) return null;
        return snap.data() as AppointmentStatusPublic;
      } catch {
        return null;
      }
    },
    []
  );

  return (
    <PortalUiContext.Provider
      value={{
        lang,
        toggleLang,
        fontScale,
        setFontScale,
        highContrast,
        toggleHighContrast,
        globalSearch,
        setGlobalSearch,
        noticeCategory,
        setNoticeCategory,
        activeServiceModal,
        openServiceModal,
        closeServiceModal,
        previewNotice,
        setPreviewNotice,
        visitorCount,
        grievances,
        addGrievance,
        lookupGrievanceStatus,
        appointments,
        addAppointment,
        lookupAppointmentStatus,
      }}
    >
      {children}
    </PortalUiContext.Provider>
  );
}

export function usePortalUi() {
  const ctx = useContext(PortalUiContext);
  if (!ctx) throw new Error('usePortalUi must be used inside PortalUiProvider');
  return ctx;
}
