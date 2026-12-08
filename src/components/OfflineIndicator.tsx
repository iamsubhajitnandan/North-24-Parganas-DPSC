import { Calendar, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { AppRoute } from '../types/sports';

export function OfflineIndicator({
  activeRoute,
  onOpenSchedule,
}: {
  activeRoute: AppRoute;
  onOpenSchedule: () => void;
}) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 flex items-center justify-between gap-3 rounded-xl bg-ochre-deep text-white border border-gold/50 px-4 py-2.5 text-xs shadow-lg no-print"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <WifiOff className="size-4 text-gold shrink-0" />
        <span className="font-medium leading-snug">
          Offline Mode — Showing cached Schedule &amp; Results from this device.
        </span>
      </div>
      {activeRoute !== 'schedule' && (
        <button
          type="button"
          onClick={onOpenSchedule}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-saffron text-white font-semibold hover:bg-saffron-hover whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Calendar className="size-3.5" />
          Schedule
        </button>
      )}
    </div>
  );
}
