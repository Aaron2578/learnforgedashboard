import { useEffect, useRef } from "react";
import { CheckCircle2, X } from "lucide-react";

/**
 * Floating confirmation popup that auto-dismisses after a few seconds across all portals.
 */
export default function ToastPopup({ message, onDismiss, duration = 3500 }) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => {
      onDismissRef.current?.();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [message, duration]);

  if (!message) return null;

  return (
    <div key={message} className="toast toast-popup w-[calc(100%-24px)] sm:w-auto max-w-[440px]" role="status" aria-live="polite">
      <span className="toast-icon" aria-hidden="true">
        <CheckCircle2 size={16} />
      </span>
      <span className="toast-message">{message}</span>
      <button type="button" onClick={() => onDismissRef.current?.()} aria-label="Dismiss notification">
        <X size={14} />
      </button>
      <span
        className="toast-progress"
        style={{ animationDuration: `${duration}ms` }}
        aria-hidden="true"
      />
    </div>
  );
}
