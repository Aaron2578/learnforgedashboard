import { useEffect, useState } from "react";
import { Bell, CalendarClock, Gift, Sparkles, X } from "lucide-react";
import { FESTIVAL_ORDER, FESTIVAL_THEMES, useFestivalTheme } from "../lib/festivalTheme.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

function FestivalThemeSelect({ override, onChange, compact = false }) {
  return (
    <select
      className={`festival-theme-select${compact ? " compact" : ""}`}
      value={override}
      onChange={onChange}
      aria-label="Global festival theme selector"
      title="Set the festival theme for everyone"
    >
      {FESTIVAL_ORDER.map((key) => {
        const fest = FESTIVAL_THEMES[key];
        return <option key={key} value={key}>{fest.emoji} {fest.name}</option>;
      })}
      <option value="none">Theme Off</option>
    </select>
  );
}

/**
 * Gives admins a shared festival theme control and displays festival wishes across portals.
 */
export default function FestivalBanner({
  role = "admin",
  compact = false,
  showReminder = true,
  showThemeControl = true,
  onOpenCalendar = null,
  onOpenAttendance = null,
}) {
  const {
    override,
    activeFestival,
    dismissedToday,
    settingsError,
    setFestivalOverride,
    dismissBannerToday,
    restoreBanner,
  } = useFestivalTheme();
  const [themeSaveError, setThemeSaveError] = useState("");
  const [savingTheme, setSavingTheme] = useState(false);

  useSavingOverlay(savingTheme, "Saving festival theme…");

  useEffect(() => {
    setThemeSaveError("");
  }, [override]);

  const saveTheme = async (value) => {
    setThemeSaveError("");
    setSavingTheme(true);
    try {
      await setFestivalOverride(value);
    } catch (error) {
      setThemeSaveError(error.message || "Could not save the shared festival theme.");
    } finally {
      setSavingTheme(false);
    }
  };
  const handleThemeChange = (event) => {
    void saveTheme(event.target.value);
  };
  const themeError = themeSaveError || settingsError;

  const themeControl = role === "admin" && showThemeControl
    ? <FestivalThemeSelect override={override} onChange={handleThemeChange} compact={compact} />
    : null;

  if (!showReminder) {
    if (role !== "admin" || !showThemeControl) return null;
    return (
      <div className={`festival-minimized-row festival-theme-settings-row${compact ? " compact" : ""}`}>
        <div className="festival-global-theme-control">
          <Sparkles size={14} />
          <span>Global festival theme</span>
          {themeControl}
        </div>
        {themeError && <div className="festival-theme-error" role="alert">{themeError}</div>}
      </div>
    );
  }

  if (!activeFestival) {
    if (role !== "admin" || !showThemeControl) return null;
    return (
      <div className={`festival-minimized-row festival-theme-settings-row${compact ? " compact" : ""}`}>
        <div className="festival-global-theme-control">
          <Sparkles size={14} />
          <span>Global festival theme</span>
          {themeControl}
        </div>
        {compact && themeError && <div className="festival-theme-error" role="alert">{themeError}</div>}
      </div>
    );
  }

  if (dismissedToday) {
    if (compact) {
      if (role !== "admin") return null;
      return (
        <div className="festival-minimized-row festival-theme-settings-row compact">
          <div className="festival-global-theme-control">
            <Sparkles size={14} />
            <span>Global festival theme</span>
            {themeControl}
          </div>
          {themeError && <div className="festival-theme-error" role="alert">{themeError}</div>}
        </div>
      );
    }
    return (
      <div className="festival-minimized-row">
        <button
          type="button"
          className={`festival-restore-pill festival-pill-${activeFestival.id}`}
          onClick={restoreBanner}
          title="Show festival wishes"
        >
          <span>{activeFestival.emoji}</span>
          <span>{activeFestival.greeting} Wishes</span>
        </button>
      </div>
    );
  }

  const wishMessage =
    role === "trainer"
      ? activeFestival.trainerWish
      : role === "student"
      ? activeFestival.studentWish
      : activeFestival.adminWish;

  if (compact) {
    return (
      <div
        className={`festival-banner compact festival-${activeFestival.id}`}
        role="region"
        aria-label={`${activeFestival.name} festival wishes`}
      >
        <div className="festival-compact-left">
          <span className="festival-compact-emoji" aria-hidden="true">{activeFestival.emoji}</span>
          <strong className="festival-compact-title">{activeFestival.greeting}</strong>
          <span className="festival-compact-text">{wishMessage}</span>
        </div>
        {role === "admin" && (
          <div className="festival-compact-actions">
            {themeControl}
            <button
              type="button"
              className="festival-close-btn"
              onClick={dismissBannerToday}
              aria-label="Hide festival wishes for today"
              title="Hide festival wishes for today"
            >
              <X size={14} />
            </button>
          </div>
        )}
        {role === "admin" && themeError && <div className="festival-theme-error" role="alert">{themeError}</div>}
      </div>
    );
  }

  return (
    <section
      className={`festival-banner festival-${activeFestival.id}`}
      role="region"
      aria-label={`${activeFestival.name} festival wishes`}
    >
      {activeFestival.id === "christmas" && (
        <div className="festival-decor-particles" aria-hidden="true">
          <span className="festival-flake f1">✦</span>
          <span className="festival-flake f2">❄</span>
          <span className="festival-flake f3">✦</span>
          <span className="festival-flake f4">❄</span>
          <span className="festival-flake f5">✦</span>
        </div>
      )}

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
          <p className="festival-desc">{wishMessage}</p>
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

        {role === "admin" && (
          <div className="festival-controls">
            {showThemeControl && (
              <label className="festival-theme-select-wrap" title="Set the global festival theme">
                <span className="sr-only">Global festival theme</span>
                {themeControl}
              </label>
            )}

            <button
              type="button"
              className="festival-close-btn"
              onClick={dismissBannerToday}
              aria-label="Hide festival wishes for today"
              title="Hide festival wishes for today"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
