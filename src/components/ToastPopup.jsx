import { useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

/**
 * Shows auto-dismissing confirmations and persistent dialogs for missing/unavailable notices.
 */
export default function ToastPopup({
  message,
  onDismiss,
  duration = 3500,
  forceDialog = false,
  dismissLabel = "Close",
  dialogTitle = "Something is missing or unavailable",
}) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const isUnavailable = Boolean(message && (forceDialog || /\b(missing|unavailable|not available|not found|does not exist|doesn't exist|not configured|no such (?:table|column|file|record|user))\b/i.test(message)));

  useEffect(() => {
    if (!message || isUnavailable) return undefined;
    const timer = window.setTimeout(() => {
      onDismissRef.current?.();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [message, duration, isUnavailable]);

  useEffect(() => {
    if (!isUnavailable) return undefined;
    function handleEscape(event) {
      if (event.key === "Escape") onDismissRef.current?.();
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isUnavailable]);

  if (!message) return null;

  if (isUnavailable) {
    return (
      <div
        className="modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onDismissRef.current?.();
        }}
      >
        <section className="modal" role="alertdialog" aria-modal="true" aria-labelledby="unavailable-popup-title" aria-describedby="unavailable-popup-message">
          <div className="modal-heading">
            <div className="toast-icon" aria-hidden="true" style={{ background: "var(--rose-soft)", color: "var(--rose)" }}>
              <AlertCircle size={16} />
            </div>
            <button className="icon-button" type="button" onClick={() => onDismissRef.current?.()} aria-label="Close notification">
              <X size={16} />
            </button>
          </div>
          <h2 id="unavailable-popup-title" style={{ margin: "0 0 8px", fontSize: "19px" }}>{dialogTitle}</h2>
          <p id="unavailable-popup-message" style={{ margin: "0", color: "var(--muted)", fontSize: "13.5px", lineHeight: 1.55 }}>{message}</p>
          <div className="modal-actions">
            <button className="button primary" type="button" onClick={() => onDismissRef.current?.()}>{dismissLabel}</button>
          </div>
        </section>
      </div>
    );
  }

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
