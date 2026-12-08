import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, LogOut, User, X } from 'lucide-react';
import { ADMIN_AUTH_DOMAIN } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import { CircleCrest } from './Layout';

interface AdminLoginModalProps {
  open: boolean;
  initialMode?: 'admin' | 'si';
  onClose: () => void;
  onLoginSuccess?: () => void;
}

export function AdminLoginModal({
  open,
  onClose,
  onLoginSuccess,
}: AdminLoginModalProps) {
  const {
    user,
    authReady,
    roleLoading,
    hasAdminConsoleAccess,
    portalConfig,
    signInAsAdmin,
    signOutUser,
    clearAuthError,
  } = useFirebase();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; needsFirebaseSetup?: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      clearAuthError();
    }
  }, [open, clearAuthError]);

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

  const trimmedId = userId.trim();
  const resolvedPreviewEmail = trimmedId
    ? trimmedId.includes('@')
      ? trimmedId.toLowerCase()
      : `${trimmedId.toLowerCase()}@${ADMIN_AUTH_DOMAIN}`
    : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const result = await signInAsAdmin(userId, password);
      if (result.ok) {
        setPassword('');
        onLoginSuccess?.();
      } else {
        setFeedback({
          message: result.message || 'Invalid User ID or password.',
          needsFirebaseSetup: result.needsFirebaseSetup,
        });
      }
    } finally {
      setSubmitting(false);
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
            <CircleCrest className="size-11 ring-saffron/45 bg-white" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-saffron">
                {portalConfig.circleName}
              </p>
              <h2
                id="admin-login-modal-title"
                className="font-display text-lg font-extrabold text-ochre-deep leading-snug"
              >
                Admin Login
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
                    Signed in as <span className="font-mono font-semibold">{user.email}</span>. This account does not have Admin access.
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

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div>
                  <label htmlFor="admin-modal-user-id" className="block text-xs font-semibold text-ink mb-1.5">
                    User ID
                  </label>
                  <div className="relative">
                    <User className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-modal-user-id"
                      type="text"
                      required
                      autoFocus
                      autoComplete="username"
                      placeholder="Enter User ID"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-line bg-surface/50 text-sm font-mono text-ink focus:outline-none focus:border-saffron focus:bg-white transition-colors"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-muted font-mono truncate">
                    {resolvedPreviewEmail
                      ? `Signing in as ${resolvedPreviewEmail}`
                      : `@${ADMIN_AUTH_DOMAIN} is appended automatically`}
                  </p>
                </div>

                <div>
                  <label htmlFor="admin-modal-password" className="block text-xs font-semibold text-ink mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-modal-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-line bg-surface/50 text-sm text-ink focus:outline-none focus:border-saffron focus:bg-white transition-colors"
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
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-saffron text-white text-sm font-bold hover:bg-saffron-hover shadow-[0_6px_18px_rgba(234,88,12,0.28)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Lock className="size-4" />
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>

                {feedback && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1.5"
                  >
                    <p className="font-mono font-semibold break-words">{feedback.message}</p>
                    {feedback.needsFirebaseSetup && (
                      <p className="text-[11px] text-red-900/90">
                        Ensure Email/Password authentication is enabled and the user account exists under Firebase Console → Authentication.
                      </p>
                    )}
                  </div>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
