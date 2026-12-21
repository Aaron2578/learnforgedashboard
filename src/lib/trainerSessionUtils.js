// Shared trainer daily session, attendance status, Week Off & Leave helpers

export const TRAINER_SESSION_STATUSES = [
  { id: "present", label: "Present", badge: "green", isLeave: false },
  { id: "leave", label: "Leave", badge: "rose", isLeave: true },
  { id: "half_day", label: "Half Day", badge: "amber", isLeave: false },
  { id: "permission", label: "Permission", badge: "amber", isLeave: false },
  { id: "week_off", label: "Week Off", badge: "blue", isLeave: true },
  { id: "sick_leave", label: "Sick Leave", badge: "rose", isLeave: true },
  { id: "casual_leave", label: "Casual Leave", badge: "amber", isLeave: true },
];

export const TRAINER_LEAVE_TYPES = TRAINER_SESSION_STATUSES.filter((s) => s.id !== "present");

const STATUS_MAP = Object.fromEntries(TRAINER_SESSION_STATUSES.map((s) => [s.id, s]));

export function toLocalDateIso(dateInput = new Date()) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return "";
  const offset = dt.getTimezoneOffset();
  return new Date(dt.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function msUntilNextMidnight() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
}

export function hasLoggedInOnDate(sessions = [], trainerId, dayIso = toLocalDateIso()) {
  if (!trainerId || !dayIso) return false;
  return sessions.some(
    (s) => s.trainer_id === trainerId && getSessionDayIso(s) === dayIso && Boolean(s.login_at)
  );
}

export function getSessionDayIso(session) {
  if (!session) return "";
  if (session.attendance_date) return String(session.attendance_date).slice(0, 10);
  if (session.login_at) return toLocalDateIso(session.login_at);
  return "";
}

export function isSessionRunning(session) {
  if (!session) return false;
  const st = String(session.session_status || "present").toLowerCase();
  const cfg = STATUS_MAP[st] || STATUS_MAP.present;
  return !cfg.isLeave && Boolean(session.login_at) && !session.logout_at;
}

export function getTrainerSessionStatusMeta(session) {
  const raw = String(session?.session_status || "present").toLowerCase();
  const base = STATUS_MAP[raw] || STATUS_MAP.present;
  if (isSessionRunning(session)) {
    return {
      id: raw,
      label: raw === "half_day" ? "Half Day (Active)" : raw === "permission" ? "Permission (Active)" : "Active Session",
      badge: "green",
      isLeave: false,
      isActive: true,
    };
  }
  return {
    ...base,
    isActive: false,
  };
}

export function computeTrainerSessionSeconds(session, nowMs = Date.now()) {
  if (!session) return null;
  if (session.duration_seconds !== null && session.duration_seconds !== undefined) {
    return Number(session.duration_seconds);
  }
  if (!session.login_at) return null;
  const start = new Date(session.login_at).getTime();
  const end = session.logout_at ? new Date(session.logout_at).getTime() : nowMs;
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 1000));
}

export function formatReadableDay(isoDate) {
  if (!isoDate) return "—";
  const [y, m, d] = String(isoDate).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatClockTime(isoTimestamp) {
  if (!isoTimestamp) return "";
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return String(isoTimestamp);
  return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function formatDurationHms(totalSeconds) {
  const secs = Math.max(0, Math.round(Number(totalSeconds || 0)));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  return `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(remSecs).padStart(2, "0")}s`;
}

export function getTrainerAvailabilitySummary(sessions = [], trainerId, dayIso = toLocalDateIso(), nowMs = Date.now()) {
  if (!trainerId) {
    return {
      isPresent: false,
      isOnline: false,
      isIn: false,
      isOut: false,
      badge: "gray",
      inOutLabel: "Not Logged In",
      statusLabel: "Logged Out",
      loginTime: "",
      logoutTime: "",
      durationSec: null,
      note: "",
      row: null,
    };
  }
  const trainerRows = sessions
    .filter((s) => s.trainer_id === trainerId)
    .slice()
    .sort((a, b) => {
      const dayCmp = getSessionDayIso(b).localeCompare(getSessionDayIso(a));
      if (dayCmp !== 0) return dayCmp;
      return String(b.login_at || "").localeCompare(String(a.login_at || ""));
    });

  const runningRow = trainerRows.find((s) => isSessionRunning(s)) || null;
  const todayRows = trainerRows.filter((s) => getSessionDayIso(s) === dayIso);
  const todayWorkRow = todayRows.find((s) => Boolean(s.login_at)) || null;
  const latestToday = runningRow || todayWorkRow || todayRows[0] || null;

  if (!latestToday) {
    return {
      isPresent: false,
      isOnline: false,
      isIn: false,
      isOut: false,
      badge: "gray",
      inOutLabel: "Not Logged In",
      statusLabel: "Logged Out",
      loginTime: "",
      logoutTime: "",
      durationSec: null,
      note: "",
      row: null,
    };
  }

  const meta = getTrainerSessionStatusMeta(latestToday);
  const durationSec = computeTrainerSessionSeconds(latestToday, nowMs);

  if (runningRow) {
    return {
      isPresent: true,
      isOnline: true,
      isIn: true,
      isOut: false,
      badge: "green",
      inOutLabel: "Present · Logged In",
      statusLabel: meta.label,
      loginTime: formatClockTime(runningRow.login_at),
      logoutTime: "Active now",
      durationSec,
      note: runningRow.note || "",
      row: runningRow,
    };
  }

  if (todayWorkRow) {
    return {
      isPresent: true,
      isOnline: false,
      isIn: false,
      isOut: true,
      badge: "gray",
      inOutLabel: "Logged Out",
      statusLabel: `Logged Out (${meta.label})`,
      loginTime: formatClockTime(todayWorkRow.login_at),
      logoutTime: todayWorkRow.logout_at ? formatClockTime(todayWorkRow.logout_at) : "—",
      durationSec,
      note: todayWorkRow.note || "",
      row: todayWorkRow,
    };
  }

  return {
    isPresent: false,
    isOnline: false,
    isIn: false,
    isOut: false,
    badge: meta.badge,
    inOutLabel: meta.label,
    statusLabel: meta.label,
    loginTime: "",
    logoutTime: "",
    durationSec: null,
    note: latestToday.note || "",
    row: latestToday,
  };
}
