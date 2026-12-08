import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogIn, LogOut, ShieldCheck, X } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';

interface AdminLoginModalProps {
  open: boolean;
  initialMode?: 'admin' | 'si';
  onClose: () => void;
}

export function AdminLoginModal({
  open,
  initialMode = 'admin',
  onClose,
}: AdminLoginModalProps) {
  const {
    user,
    authReady,
    roleLoading,
    hasAdminConsoleAccess,
    portalConfig,
    signInWithGoogle,
    signInAsSi,
    signOutUser,
    authError,
    clearAuthError,
  } = useFirebase();

  const [mode, setMode] = useState<'admin' | 'si'>(initialMode);
  const [siLoginId, setSiLoginId] = useState('');
  const [siPassword, setSiPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [siSubmitting, setSiSubmitting] = useState(false);
  const [siFeedback, setSiFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setSiFeedback(null);
      clearAuthError();
    }
  }, [open, initialMode, clearAuthError]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSiFeedback(null);
    clearAuthError();
    setSiSubmitting(true);
    try {
      const result = await signInAsSi(siLoginId, siPassword);
      if (!result.ok) {
        setSiFeedback({
          message: result.message || 'Invalid DPSC credentials.',
          needsFirebaseSetup: result.needsFirebaseSetup,
        });
      }
    } finally {
      setSiSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E0F06]/65 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md bg-white rounded-2xl border border-line shadow-[0_24px_70px_-16px_rgba(30,15,6,0.45)] overflow-hidden">
        {/* Top Royal Saffron Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#B84208] via-[#EA580C] to-[#F59E0B]" />

        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-line flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="size-10 rounded-xl bg-ochre-deep text-gold flex items-center justify-center shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                {portalConfig.circleName}
              </p>
              <h2
                id="admin-login-modal-title"
                className="font-display text-lg font-extrabold text-ochre-deep leading-snug"
              >
                District Admin Login
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Login modal"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ochre-deep hover:bg-surface transition-colors cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {!authReady || roleLoading ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              Verifying official session...
            </p>
          ) : (
            <>
              {/* Unauthorized Account Warning */}
              {user && !hasAdminConsoleAccess && (
                <div className="p-3.5 rounded-xl bg-saffron-soft border border-saffron/35 text-xs text-ochre-deep space-y-2.5">
                  <p className="leading-relaxed">
                    Signed in as <span className="font-mono font-semibold">{user.email}</span>. This account does not have District Admin or DPSC Official access.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-line text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <LogOut className="size-3.5" />
                    Sign Out &amp; Switch Account
                  </button>
                </div>
              )}

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-line">
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin');
                    setSiFeedback(null);
                    clearAuthError();
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'admin'
                      ? 'bg-ochre-deep text-white'
                      : 'text-ink-muted hover:text-ochre-deep'
                  }`}
                >
                  District Admin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('si');
                    setSiFeedback(null);
                    clearAuthError();
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'si'
                      ? 'bg-ochre-deep text-white'
                      : 'text-ink-muted hover:text-ochre-deep'
                  }`}
                >
                  DPSC Official ID
                </button>
              </div>

              {mode === 'admin' ? (
                <div className="space-y-4">
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Sign in with your authorised Google account to access the North 24 Parganas District Sports Management Console.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      setSiFeedback(null);
                      void signInWithGoogle();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover shadow-[0_6px_18px_rgba(234,88,12,0.28)] transition-colors cursor-pointer"
                  >
                    <LogIn className="size-4" />
                    Sign In with Google (District Admin)
                  </button>

                  {authError && !siFeedback && (
                    <p className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                      {authError}
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={(e) => void handleSiSubmit(e)} className="space-y-3.5">
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <KeyRound className="size-3.5 text-saffron shrink-0" />
                    <span>Sign in using your official North 24 Parganas DPSC Login ID &amp; password.</span>
                  </div>

                  <div>
                    <label htmlFor="modal-si-login-id" className="block text-xs font-semibold text-ink mb-1">
                      DPSC Login ID
                    </label>
                    <input
                      id="modal-si-login-id"
                      type="text"
                      required
                      autoComplete="off"
                      placeholder="Enter DPSC Login ID"
                      value={siLoginId}
                      onChange={(e) => setSiLoginId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-surface/50 text-sm font-mono text-ink focus:outline-none focus:border-saffron focus:bg-white"
                    />
                  </div>

                  <div>
                    <label htmlFor="modal-si-password" className="block text-xs font-semibold text-ink mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="modal-si-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        placeholder="Enter official password"
                        value={siPassword}
                        onChange={(e) => setSiPassword(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-line bg-surface/50 text-sm text-ink focus:outline-none focus:border-saffron focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={siSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-ochre-deep text-white text-sm font-bold hover:bg-ochre-dark disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Lock className="size-4 text-gold" />
                    {siSubmitting ? 'Verifying Credentials...' : 'Sign In as DPSC Official'}
                  </button>

                  {siFeedback && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1.5">
                      <p className="font-semibold">{siFeedback.message}</p>
                      {siFeedback.needsFirebaseSetup && (
                        <p className="text-[11px] text-red-900/90">
                          Ask the District Admin to enable Email/Password sign-in and create the DPSC Official user inside Firebase Console.
                        </p>
                      )}
                    </div>
                  )}
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
