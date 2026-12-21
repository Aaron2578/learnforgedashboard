import { RefreshCw } from "lucide-react";

/**
 * Single interactive Login / Logout toggle switch button for trainer daily sessions.
 * Supports one-login-per-day lock once logged out until 12:00 AM the next day.
 */
export default function TrainerSessionToggleButton({
  isLoggedIn = false,
  isLoggedOutToday = false,
  isBusy = false,
  disabled = false,
  compact = false,
  onLogin,
  onLogout,
  trainerLabel = "trainer",
  loginTimeLabel = "",
}) {
  const isLockedDone = !isLoggedIn && isLoggedOutToday;
  const isDisabled = Boolean(disabled || isBusy || isLockedDone);

  const labelText = isBusy
    ? isLoggedIn
      ? "Logging out…"
      : "Logging in…"
    : isLoggedIn
    ? compact
      ? "Logged In · Logout"
      : "Logged In (Click to Logout)"
    : isLockedDone
    ? compact
      ? "Logged Out ✓"
      : "Logged Out Today ✓"
    : "Login";

  const tooltip = isLoggedIn
    ? `${loginTimeLabel ? `Logged in at ${loginTimeLabel} — ` : ""}Click to toggle Logout`
    : isLockedDone
    ? "One login per day completed — next Login opens tomorrow from 12:00 AM"
    : `Click to toggle Login for ${trainerLabel}`;

  function handleClick() {
    if (isDisabled) return;
    if (isLoggedIn) {
      if (onLogout) onLogout();
    } else if (onLogin) {
      onLogin();
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(isLoggedIn)}
      className={`trainer-session-toggle whitespace-nowrap shrink-0 ${isLoggedIn ? "is-on" : isLockedDone ? "is-done" : "is-off"} ${compact ? "compact" : ""}`}
      disabled={isDisabled}
      onClick={handleClick}
      title={tooltip}
    >
      <span className="trainer-session-toggle-track" aria-hidden="true">
        <span className="trainer-session-toggle-thumb">
          {isBusy ? <RefreshCw size={compact ? 9 : 10} className="spin-icon" /> : null}
        </span>
      </span>
      <span className="trainer-session-toggle-label">{labelText}</span>
    </button>
  );
}
