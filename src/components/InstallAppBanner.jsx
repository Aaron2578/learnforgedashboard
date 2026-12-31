import { useState } from "react";
import { Download, RefreshCw, Share, Smartphone, X } from "lucide-react";
import {
  applyPwaUpdate,
  dismissPwaBanner,
  triggerPwaInstall,
  usePwaInstall,
} from "../lib/pwaInstall.js";

/**
 * Compact header button shown only when the browser offers one-click PWA install
 * (useful if the user previously dismissed the floating banner).
 */
export function InstallAppButton({ className = "topbar-theme-btn" }) {
  const { canInstall, isInstalled } = usePwaInstall();
  const [installing, setInstalling] = useState(false);

  if (isInstalled || !canInstall) return null;

  async function onClick() {
    setInstalling(true);
    try {
      await triggerPwaInstall();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={installing}
      className={`button compact ${className}`}
      title="Install LearnForge as an app"
      aria-label="Install LearnForge as an app"
    >
      <Download size={14} />
      <span className="hidden sm:inline">{installing ? "Installing…" : "Install App"}</span>
    </button>
  );
}

/**
 * Floating install & update prompt bar for Desktop (Windows/Mac) and Mobile (Android/iOS)
 * so users can install LearnForge as a standalone app from any portal screen.
 */
export default function InstallAppBanner() {
  const { canInstall, isIos, showBanner, updateAvailable } = usePwaInstall();
  const [installing, setInstalling] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  async function handleInstallClick() {
    if (canInstall) {
      setInstalling(true);
      try {
        await triggerPwaInstall();
      } finally {
        setInstalling(false);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide((prev) => !prev);
    }
  }

  return (
    <>
      {updateAvailable && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-[9990] flex items-center gap-3 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm shadow-xl dark:border-indigo-500/40 dark:bg-slate-900 dark:text-slate-100"
        >
          <RefreshCw size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="font-medium">New version of LearnForge is ready.</span>
          <button
            type="button"
            className="button primary compact"
            onClick={applyPwaUpdate}
          >
            Update App
          </button>
        </div>
      )}

      {showBanner && (
        <aside
          aria-label="Install LearnForge App"
          className="fixed bottom-4 right-4 z-[9980] max-w-[340px] rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
        >
          <div className="flex items-start gap-3">
            <img
              src="/icons/icon-192.png"
              alt="LearnForge"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl shadow-sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <strong className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                  Install LearnForge App
                </strong>
                <button
                  type="button"
                  onClick={dismissPwaBanner}
                  aria-label="Dismiss install prompt"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                {canInstall
                  ? "Add LearnForge to your home screen or desktop for faster launch and full-screen mode."
                  : "Install LearnForge on your iPhone or iPad for full-screen app access."}
              </p>

              {showIosGuide && isIos && !canInstall && (
                <div className="mt-2 rounded-lg border border-indigo-100 bg-indigo-50/70 p-2 text-[11.5px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Share size={13} />
                    <span>Tap Share in Safari</span>
                  </div>
                  <div className="mt-0.5 opacity-90">
                    Then choose <strong>Add to Home Screen</strong>.
                  </div>
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  className="button primary compact"
                  onClick={handleInstallClick}
                  disabled={installing}
                >
                  {canInstall ? <Download size={13} /> : <Smartphone size={13} />}
                  <span>
                    {installing
                      ? "Installing…"
                      : canInstall
                      ? "Install App"
                      : showIosGuide
                      ? "Hide Steps"
                      : "How to Install"}
                  </span>
                </button>
                <button
                  type="button"
                  className="button compact"
                  onClick={dismissPwaBanner}
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
