import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type {
  AppointmentSubmission,
  FontScale,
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
  addGrievance: (input: Omit<GrievanceSubmission, 'id' | 'trackingId' | 'status' | 'submittedAt'>) => GrievanceSubmission;
  appointments: AppointmentSubmission[];
  addAppointment: (input: Omit<AppointmentSubmission, 'id' | 'refId' | 'status' | 'submittedAt'>) => AppointmentSubmission;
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
    (input: Omit<GrievanceSubmission, 'id' | 'trackingId' | 'status' | 'submittedAt'>): GrievanceSubmission => {
      const num = String(1000 + Math.floor(Math.random() * 8999));
      const record: GrievanceSubmission = {
        ...input,
        id: `grv-${Date.now()}`,
        trackingId: `N24P-GRV-2026-${num}`,
        status: 'Registered & Forwarded',
        submittedAt: new Date().toISOString().slice(0, 10),
      };
      setGrievances((prev) => {
        const next = [record, ...prev];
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

  const addAppointment = useCallback(
    (input: Omit<AppointmentSubmission, 'id' | 'refId' | 'status' | 'submittedAt'>): AppointmentSubmission => {
      const num = String(100 + Math.floor(Math.random() * 899));
      const record: AppointmentSubmission = {
        ...input,
        id: `apt-${Date.now()}`,
        refId: `N24P-APT-2026-${num}`,
        status: 'Pending Review',
        submittedAt: new Date().toISOString().slice(0, 10),
      };
      setAppointments((prev) => {
        const next = [record, ...prev];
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
        appointments,
        addAppointment,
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
