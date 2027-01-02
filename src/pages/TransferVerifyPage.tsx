import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import { db } from '../lib/firebase';
import { DPSC_OFFICE_ADDRESS } from '../data/dpscPortalData';
import { fetchTransferConfigCached, formatDisplayDate, normalizeIosmsId } from '../lib/transferHelpers';
import type { TransferApplication } from '../lib/transferTypes';

export function TransferVerifyPage({ iosmsId }: { iosmsId: string }) {
  const { hasAdminConsoleAccess, authReady, roleLoading } = useFirebase();
  const cleanId = normalizeIosmsId(iosmsId);
  const [loading, setLoading] = useState(true);
  const [portalDisabled, setPortalDisabled] = useState(false);
  const [app, setApp] = useState<TransferApplication | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authReady || roleLoading) return;
    let mounted = true;
    (async () => {
      if (!cleanId || cleanId.length < 3) {
        setError('Invalid IOSMS ID in verification link.');
        setLoading(false);
        return;
      }
      try {
        const cfg = await fetchTransferConfigCached();
        if (!mounted) return;
        if (cfg.portalEnabled === false && !hasAdminConsoleAccess) {
          setPortalDisabled(true);
          setLoading(false);
          return;
        }
        setPortalDisabled(cfg.portalEnabled === false);
        // Strictly 1 single getDoc() read!
        const snap = await getDoc(doc(db, 'applications', cleanId));
        if (!mounted) return;
        if (snap.exists()) {
          setApp(snap.data() as TransferApplication);
        } else {
          setApp(null);
        }
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'permission-denied') {
          const fresh = await fetchTransferConfigCached(true).catch(() => null);
          if (mounted && fresh && fresh.portalEnabled === false && !hasAdminConsoleAccess) {
            setPortalDisabled(true);
            setError('');
            return;
          }
        }
        console.warn('Verification read failed:', err);
        if (mounted) setError('Could not verify record right now. Please try again.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [cleanId, authReady, roleLoading, hasAdminConsoleAccess]);

  const badgeStatus = (() => {
    if (!app) return 'NOT_FOUND';
    if (app.status === 'OWN_MOTION') return 'OWN_MOTION';
    if (app.acceptanceStatus === 'ACCEPTED') return 'ACCEPTED';
    if (app.acceptanceStatus === 'DECLINED') return 'DECLINED';
    return app.status;
  })();

  return (
    <div className="min-h-[75vh] bg-[#FFFBF5] py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-gradient-to-r from-[#B45309] to-[#D97706] text-white rounded-2xl p-6 text-center shadow-md">
          <ShieldCheck className="size-10 mx-auto text-amber-100 mb-2" />
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-100">
            District Primary School Council, North 24 Parganas
          </p>
          <h1 className="font-serif text-2xl font-bold mt-1">
            Transfer Application QR Verification
          </h1>
          <p className="text-xs text-amber-50/90 mt-1">{DPSC_OFFICE_ADDRESS}</p>
        </div>

        <div className="bg-white border border-amber-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          {loading ? (
            <p className="text-sm text-slate-600 text-center py-8">
              Verifying application record for <strong className="font-mono">{cleanId}</strong>…
            </p>
          ) : portalDisabled && !hasAdminConsoleAccess ? (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-6 text-center space-y-2">
              <Lock className="size-8 text-[#B45309] mx-auto" />
              <h2 className="font-serif text-lg font-bold text-slate-900">Portal Currently Disabled</h2>
              <p className="text-xs text-slate-600">
                Verification is temporarily unavailable while the transfer portal is disabled by DPSC Administration.
              </p>
            </div>
          ) : error ? (
            <div className="rounded-xl bg-red-50 border border-red-300 p-5 text-center space-y-2">
              <XCircle className="size-8 text-red-700 mx-auto" />
              <p className="text-sm font-bold text-red-900">{error}</p>
            </div>
          ) : !app ? (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-6 text-center space-y-2">
              <AlertTriangle className="size-8 text-[#B45309] mx-auto" />
              <h2 className="font-serif text-lg font-bold text-slate-900">No Application Found</h2>
              <p className="text-xs text-slate-600">
                No submitted transfer application exists for IOSMS ID{' '}
                <strong className="font-mono">{cleanId}</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Verification Badge */}
              <div
                className={`rounded-xl border p-4 flex items-center justify-between gap-3 flex-wrap ${
                  badgeStatus === 'ACCEPTED' || badgeStatus === 'ALLOTTED'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : badgeStatus === 'OWN_MOTION' || badgeStatus === 'DECLINED'
                      ? 'bg-red-50 border-red-300 text-red-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="size-6 shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                      Authentic DPSC Record
                    </p>
                    <p className="font-mono text-sm font-extrabold">{app.applicationNo}</p>
                  </div>
                </div>
                <span className="font-mono text-xs font-extrabold px-3 py-1.5 rounded-lg bg-white border border-current">
                  {badgeStatus}
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Teacher Name</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">{app.name}</dd>
                </div>
                <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">IOSMS ID</dt>
                  <dd className="font-mono font-bold text-slate-900 mt-0.5">{app.iosmsId}</dd>
                </div>
                <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Present Circle</dt>
                  <dd className="font-semibold text-[#B45309] mt-0.5">{app.circle}</dd>
                </div>
                <div className="bg-amber-50/50 border border-amber-100 rounded-lg p-3">
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Submitted On</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">
                    {formatDisplayDate(app.submittedAt)}
                  </dd>
                </div>
              </dl>

              {app.allotmentPublished && app.allottedSchool && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-4 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Allotted School (Option {app.allottedPrefNo || 1})
                  </p>
                  <p className="font-bold text-emerald-950 text-base">{app.allottedSchool}</p>
                  <p className="text-xs text-emerald-900 font-mono">
                    {app.allottedCircle} · DISE: {app.allottedDise || '—'}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                  Submitted School Preferences
                </p>
                <div className="divide-y divide-amber-100 border border-amber-200 rounded-lg text-xs sm:text-sm">
                  {[
                    { label: 'Option 1', data: app.pref1 },
                    { label: 'Option 2', data: app.pref2 },
                    { label: 'Option 3', data: app.pref3 },
                  ].map((item) => (
                    <div key={item.label} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-[#B45309] w-20 shrink-0">{item.label}</span>
                      <span className="flex-1 font-semibold text-slate-900">
                        {item.data?.schoolName || '—'}
                      </span>
                      <span className="text-xs text-slate-600 font-mono">
                        {item.data?.circle || '—'} · {item.data?.diseCode || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
