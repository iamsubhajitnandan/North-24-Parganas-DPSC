import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { NoticePreviewModal, ServiceModalHub } from './PortalModals';

export function PortalModals() {
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const handleNotify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 5500);
  };

  return (
    <>
      <NoticePreviewModal />
      <ServiceModalHub onNotify={handleNotify} />
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#1E293B] text-white border border-amber-400/70 hc:bg-black hc:border-2 hc:border-amber-400 rounded-lg shadow-lg px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm"
        >
          <Bell className="size-4 text-[#FFA000] hc:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1 leading-snug">{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white p-0.5 cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
    </>
  );
}
