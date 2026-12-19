import { useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import {
  BENGALI_COUPON_TYPE_LIST,
  clearFoodCouponHistoryFromDb,
} from '../../lib/bengaliFoodCoupons';
import type { BengaliFoodCouponType } from '../../types/sports';

export function BengaliCouponClearHistoryModal({
  open,
  onClose,
  onCleared,
}: {
  open: boolean;
  onClose: () => void;
  onCleared: (deletedCount: number, scope: 'all' | BengaliFoodCouponType) => void;
}) {
  const [scope, setScope] = useState<'all' | BengaliFoodCouponType>('all');
  const [clearing, setClearing] = useState(false);
  const [deletedSoFar, setDeletedSoFar] = useState(0);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleConfirm = async () => {
    setClearing(true);
    setError(null);
    setDeletedSoFar(0);
    try {
      const total = await clearFoodCouponHistoryFromDb(scope, (n) => setDeletedSoFar(n));
      onCleared(total, scope);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to clear coupon history. Make sure you are signed in as District Admin or DPSC Official.'
      );
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ochre-dark/70 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clear-coupon-history-title"
    >
      <div className="bg-white border border-red-200 rounded-xl max-w-md w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 bg-red-50/70">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="size-5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <h3 id="clear-coupon-history-title" className="font-display text-lg font-bold text-red-900">
                Clear Coupon Number History
              </h3>
              <p className="text-xs text-red-800/85">
                কুপন নম্বর হিস্ট্রি মুছে ফেলুন যাতে একই সিরিয়াল নম্বরে নতুন কুপন তৈরি করা যায়।
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={clearing}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-md text-red-900/70 hover:bg-red-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <div className="space-y-2">
            <p className="text-xs font-bold text-ochre-deep">
              Choose which history to delete from database:
            </p>
            <div className="space-y-1.5">
              <label
                className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${
                  scope === 'all' ? 'border-red-500 bg-red-50/60 font-bold text-red-900' : 'border-line bg-surface text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="clear-scope"
                  checked={scope === 'all'}
                  onChange={() => setScope('all')}
                  disabled={clearing}
                  className="accent-red-700"
                />
                <span>All Coupon Types (সকল কুপনের ইতিহাস মুছুন)</span>
              </label>

              {BENGALI_COUPON_TYPE_LIST.map((spec) => (
                <label
                  key={spec.type}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${
                    scope === spec.type
                      ? 'border-red-500 bg-red-50/60 font-bold text-red-900'
                      : 'border-line bg-surface text-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="clear-scope"
                    checked={scope === spec.type}
                    onChange={() => setScope(spec.type)}
                    disabled={clearing}
                    className="accent-red-700"
                  />
                  <span className={`size-2.5 rounded-xs shrink-0 ${spec.uiSwatchBg}`} />
                  <span>
                    {spec.orderNumberBn}) {spec.labelBn} ({spec.codePrefix})
                  </span>
                </label>
              ))}
            </div>
          </div>

          <p className="text-xs text-ink-muted leading-relaxed">
            Previously printed QR codes for the cleared range will show as <strong>Not Found</strong> when scanned. Once cleared, you can immediately regenerate fresh coupons starting from <strong>SL 0001</strong>.
          </p>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {error}
            </div>
          )}

          {clearing && (
            <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
              <Loader2 className="size-4 animate-spin" />
              <span>Deleting records from database... ({deletedSoFar} removed)</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              disabled={clearing}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 disabled:opacity-50 cursor-pointer"
            >
              {clearing ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
              Delete History
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
