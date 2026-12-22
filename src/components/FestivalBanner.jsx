import { Bell, CalendarClock, Gift, Sparkles, X } from "lucide-react";
import { FESTIVAL_ORDER, FESTIVAL_THEMES, useFestivalTheme } from "../lib/festivalTheme.js";

/**
 * Displays a seasonal festival reminder & theme selector across Admin, Trainer, and Student portals.
 */
export default function FestivalBanner({
  role = "admin",
  compact = false,
  onOpenCalendar = null,
  onOpenAttendance = null,
}) {
  const {
    override,
    activeFestival,
    autoFestival,
    dismissedToday,
    setFestivalOverride,
    dismissBannerToday,
    restoreBanner,
  } = useFestivalTheme();

  if (!activeFestival && override === "none") {
    if (compact) return null;
    return (
      <div className="festival-minimized-row">
        <button
          type="button"
          className="festival-restore-pill"
          onClick={() => setFestivalOverride("auto")}
          title="Enable automatic festival reminder & theme"
        >
          <Sparkles size={13} />
          <span>Festival Theme Off · Enable {autoFestival ? autoFestival.name : "Auto"}</span>
        </button>
      </div>
    );
  }

  if (!activeFestival) return null;

  if (dismissedToday) {
    if (compact) return null;
    return (
      <div className="festival-minimized-row">
        <button
          type="button"
          className={`festival-restore-pill festival-pill-${activeFestival.id}`}
          onClick={restoreBanner}
          title="Show festival reminder banner"
        >
          <span>{activeFestival.emoji}</span>
          <span>{activeFestival.greeting} Reminder</span>
        </button>
      </div>
    );
  }

  const reminderMessage =
    role === "trainer"
      ? activeFestival.trainerReminder
      : role === "student"
      ? activeFestival.studentReminder
      : activeFestival.adminReminder;

  if (compact) {
    return (
      <div
        className={`festival-banner compact festival-${activeFestival.id}`}
        role="region"
        aria-label={`${activeFestival.name} festival reminder`}
      >
        <div className="festival-compact-left">
          <span className="festival-compact-emoji" aria-hidden="true">{activeFestival.emoji}</span>
          <strong className="festival-compact-title">{activeFestival.greeting}</strong>
          <span className="festival-compact-text">{reminderMessage}</span>
        </div>
        <div className="festival-compact-actions">
          <select
            className="festival-theme-select compact"
            value={override}
            onChange={(e) => setFestivalOverride(e.target.value)}
            aria-label="Festival theme selector"
            title="Switch festival theme"
          >
            <option value="auto">
              Auto ({autoFestival ? autoFestival.name : "No Festival"})
            </option>
            {FESTIVAL_ORDER.map((key) => {
              const fest = FESTIVAL_THEMES[key];
              return (
                <option key={key} value={key}>
                  {fest.emoji} {fest.name}
                </option>
              );
            })}
            <option value="none">Theme Off</option>
          </select>
          <button
            type="button"
            className="festival-close-btn"
            onClick={dismissBannerToday}
            aria-label="Dismiss festival reminder for today"
            title="Minimize reminder for today"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <section
      className={`festival-banner festival-${activeFestival.id}`}
      role="region"
      aria-label={`${activeFestival.name} festival reminder`}
    >
      <div className="festival-decor-particles" aria-hidden="true">
        <span className="festival-flake f1">✦</span>
        <span className="festival-flake f2">❄</span>
        <span className="festival-flake f3">✦</span>
        <span className="festival-flake f4">❄</span>
        <span className="festival-flake f5">✦</span>
      </div>

      <div className="festival-banner-main">
        <div className="festival-emblem" aria-hidden="true">
          <span>{activeFestival.emoji}</span>
        </div>

        <div className="festival-copy">
          <div className="festival-eyebrow-row">
            <span className="festival-badge">
              <Bell size={11} />
              <span>{activeFestival.badge}</span>
            </span>
            {activeFestival.id === "christmas" && (
              <span className="festival-date-chip">
                <Gift size={11} />
                <span>Christmas Celebration</span>
              </span>
            )}
          </div>
          <h2 className="festival-title">{activeFestival.greeting}</h2>
          <p className="festival-desc">{reminderMessage}</p>
        </div>
      </div>

      <div className="festival-banner-actions">
        {(onOpenCalendar || onOpenAttendance) && (
          <div className="festival-quick-links">
            {onOpenCalendar && (
              <button
                type="button"
                className="button compact festival-action-btn"
                onClick={onOpenCalendar}
              >
                <CalendarClock size={13} />
                <span>View Calendar</span>
              </button>
            )}
            {onOpenAttendance && (
              <button
                type="button"
                className="button compact festival-action-btn"
                onClick={onOpenAttendance}
              >
                <Sparkles size={13} />
                <span>{role === "student" ? "My Attendance" : "Holiday Attendance"}</span>
              </button>
            )}
          </div>
        )}

        <div className="festival-controls">
          <label className="festival-theme-select-wrap" title="Switch or preview festival theme">
            <span className="sr-only">Festival theme</span>
            <select
              className="festival-theme-select"
              value={override}
              onChange={(e) => setFestivalOverride(e.target.value)}
              aria-label="Festival theme selector"
            >
              <option value="auto">
                Auto ({autoFestival ? autoFestival.name : "No Festival"})
              </option>
              {FESTIVAL_ORDER.map((key) => {
                const fest = FESTIVAL_THEMES[key];
                return (
                  <option key={key} value={key}>
                    {fest.emoji} {fest.name} Theme
                  </option>
                );
              })}
              <option value="none">Turn Off Festival Theme</option>
            </select>
          </label>

          <button
            type="button"
            className="festival-close-btn"
            onClick={dismissBannerToday}
            aria-label="Dismiss festival reminder for today"
            title="Minimize reminder for today"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
