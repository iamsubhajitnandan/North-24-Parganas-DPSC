import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastInput {
  title: string;
  message?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  variant: ToastVariant;
  durationMs: number;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconColor: string; titleColor: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    container: 'bg-white border-emerald-500/40 shadow-lg shadow-emerald-950/10',
    iconColor: 'text-emerald-600',
    titleColor: 'text-emerald-950',
    Icon: CheckCircle2,
  },
  info: {
    container: 'bg-white border-saffron/40 shadow-lg shadow-ochre-dark/10',
    iconColor: 'text-saffron',
    titleColor: 'text-ochre-deep',
    Icon: Info,
  },
  warning: {
    container: 'bg-white border-amber-500/45 shadow-lg shadow-amber-950/10',
    iconColor: 'text-amber-600',
    titleColor: 'text-amber-950',
    Icon: AlertTriangle,
  },
  error: {
    container: 'bg-white border-red-500/45 shadow-lg shadow-red-950/10',
    iconColor: 'text-red-600',
    titleColor: 'text-red-950',
    Icon: XCircle,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, message, variant = 'success', durationMs = 5000 }: ToastInput) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const nextItem: ToastItem = { id, title, message, variant, durationMs };

      setToasts((prev) => [...prev.slice(-3), nextItem]);

      if (typeof window !== 'undefined' && durationMs > 0) {
        const timerId = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timerId);
      }

      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="no-print fixed top-20 right-4 left-4 sm:left-auto sm:w-full sm:max-w-sm z-50 flex flex-col gap-2.5 pointer-events-none"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const IconComponent = style.Icon;
          return (
            <div
              key={toast.id}
              role={toast.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto rounded-xl border-l-4 border px-4 py-3.5 flex items-start gap-3 transition-all ${style.container}`}
            >
              <IconComponent className={`size-5 shrink-0 mt-0.5 ${style.iconColor}`} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className={`text-sm font-bold leading-snug ${style.titleColor}`}>{toast.title}</p>
                {toast.message && (
                  <p className="text-xs text-ink-muted leading-relaxed break-words">{toast.message}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 -mr-1 -mt-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer shrink-0"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
