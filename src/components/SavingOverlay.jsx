import { CheckCircle2, CloudUpload } from "lucide-react";
import { useSavingOverlayState } from "../lib/savingOverlay.js";

/**
 * Full-screen blurred backdrop and animated loading card shown whenever data is being saved.
 */
export function SavingOverlay({
  open = false,
  message = "Saving changes…",
  submessage = "Syncing securely with LearnForge…",
}) {
  if (!open) return null;

  return (
    <div
      className="saving-overlay-backdrop fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="status"
      aria-live="assertive"
      aria-busy="true"
    >
      <div className="saving-overlay-card relative w-full max-w-[340px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 px-6 py-6 text-center shadow-2xl dark:border-slate-700/80 dark:bg-slate-900/95">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center relative">
          <span className="saving-ring-outer" aria-hidden="true" />
          <span className="saving-ring-inner" aria-hidden="true" />
          <span className="relative z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 shadow-xs dark:bg-indigo-950/80 dark:text-indigo-300">
            <CloudUpload size={20} className="saving-icon-pulse" />
          </span>
        </div>

        <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center justify-center gap-1">
          <span>{message}</span>
          <span className="saving-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </h3>

        <p className="mt-1.5 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <CheckCircle2 size={13} className="shrink-0 text-emerald-500" />
          <span>{submessage}</span>
        </p>

        <div className="saving-progress-track mt-4" aria-hidden="true">
          <div className="saving-progress-bar" />
        </div>
      </div>
    </div>
  );
}

export default function GlobalSavingOverlay() {
  const { open, message, submessage } = useSavingOverlayState();
  return <SavingOverlay open={open} message={message} submessage={submessage} />;
}
