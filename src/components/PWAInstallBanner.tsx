import { Download, Share, Smartphone, X } from 'lucide-react';
import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, bannerDismissed, dismissBanner, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || bannerDismissed || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <div className="no-print mb-5 flex flex-col gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-blue-900/60 dark:bg-blue-950/30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Want to use AI StudyMate like a mobile app?
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Install for full-screen standalone mode and offline access to cached lessons.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInstallable ? (
            <button
              onClick={() => void install()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Install Now
            </button>
          ) : (
            <button
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              <Share className="h-3.5 w-3.5" />
              Install Now
            </button>
          )}
          <button
            onClick={dismissBanner}
            className="rounded-lg p-2 text-slate-500 hover:bg-white/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Dismiss installation banner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Install on iPhone or iPad
            </h3>
            <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
              <li>2. Scroll down and select <strong>Add to Home Screen</strong>.</li>
              <li>3. Tap <strong>Add</strong> in the top-right corner to launch in standalone mode.</li>
            </ol>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
