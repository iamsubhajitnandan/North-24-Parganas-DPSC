import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  compact = false,
  tone = 'light',
}: {
  compact?: boolean;
  tone?: 'light' | 'dark';
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const toneClass =
    tone === 'dark'
      ? 'border-gold/45 bg-white/10 text-gold hover:bg-white/20'
      : 'border-saffron/30 bg-saffron-soft text-saffron hover:bg-saffron hover:text-white';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${toneClass} ${
          compact ? 'px-3.5 py-2.5 text-xs font-semibold w-full' : 'px-3 py-2 text-xs font-semibold'
        }`}
        title="Install portal for offline access to Schedule & Results"
      >
        <Download className="size-3.5 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${toneClass} ${
            compact ? 'px-3.5 py-2.5 text-xs font-semibold w-full' : 'px-3 py-2 text-xs font-semibold'
          }`}
        >
          <Share className="size-3.5 shrink-0" />
          Install App
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-line p-6 text-ink shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-saffron">Offline Access</p>
                  <h3 className="font-display text-lg font-bold text-ochre-deep mt-0.5">
                    Install on iPhone / iPad
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-lg text-ink-muted hover:bg-surface cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-ink-muted list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong className="text-ink">Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-ink">Add to Home Screen</strong>.
                </li>
                <li>
                  Open <strong className="text-ink">N24P Sports</strong> anytime—even offline—to check the cached Schedule &amp; Results.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-saffron py-2.5 text-sm font-semibold text-white hover:bg-saffron-hover transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
