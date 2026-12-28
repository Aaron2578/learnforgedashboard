import { useEffect, useState } from "react";

function formatClock(dateObj) {
  try {
    return new Intl.DateTimeFormat("en", {
      hour: "numeric",
      minute: "2-digit",
    }).format(dateObj);
  } catch {
    return "";
  }
}

/**
 * Displays a muted status timestamp line on KPI / dashboard cards (e.g. "Updated just now · As of today, 3:45 PM").
 */
export default function KpiTimestampFooter({ updatedAt = null, className = "" }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const refDate = updatedAt ? new Date(updatedAt) : now;
  const safeDate = Number.isNaN(refDate.getTime()) ? now : refDate;
  const diffSec = Math.max(0, Math.round((now.getTime() - safeDate.getTime()) / 1000));
  const timeStr = formatClock(safeDate);
  const freshness =
    diffSec < 90
      ? "Updated just now"
      : diffSec < 3600
      ? `Updated ${Math.floor(diffSec / 60)}m ago`
      : `As of today, ${timeStr}`;

  return (
    <div
      className={`mt-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 ${className}`.trim()}
    >
      {freshness}
      {diffSec < 3600 && timeStr ? ` · As of today, ${timeStr}` : ""}
    </div>
  );
}
