import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";

const OVERRIDE_KEY = "learnforge_festival_override";
const DISMISS_KEY = "learnforge_festival_dismissed";
const CHANGE_EVENT = "learnforge-festival-change";
let themeChannelId = 0;

export const FESTIVAL_THEMES = {
  christmas: {
    id: "christmas",
    name: "Christmas",
    emoji: "🎄",
    greeting: "Merry Christmas!",
    badge: "Christmas Festival · Active Theme",
    accentPrimary: "#dc2626",
    accentSecondary: "#16a34a",
    accentGold: "#f59e0b",
    adminReminder:
      "Christmas celebration mode is active. Remember to review holiday schedules on the Calendar and mark Christmas holidays on Student Attendance.",
    trainerReminder:
      "Merry Christmas! Warm wishes to you and your students — check class timings and holiday attendance notes for the festive week.",
    studentReminder:
      "Merry Christmas! Check your upcoming assignment due dates, holiday attendance status, and festive study schedule.",
  },
  new_year: {
    id: "new_year",
    name: "New Year",
    emoji: "🎆",
    greeting: "Happy New Year!",
    badge: "New Year Celebration · Active Theme",
    accentPrimary: "#4f46e5",
    accentSecondary: "#eab308",
    accentGold: "#38bdf8",
    adminReminder:
      "Welcome the New Year! Review upcoming batch schedules, new enrollments, and Q1 academic goals.",
    trainerReminder:
      "Happy New Year! Check your student roster, upcoming assessments, and session schedule for the week ahead.",
    studentReminder:
      "Happy New Year! Wishing you great progress in your courses, labs, and upcoming assessments.",
  },
  pongal: {
    id: "pongal",
    name: "Pongal",
    emoji: "🌾",
    greeting: "Happy Pongal!",
    badge: "Harvest Festival · Active Theme",
    accentPrimary: "#d97706",
    accentSecondary: "#15803d",
    accentGold: "#facc15",
    adminReminder:
      "Pongal festival week! Ensure festive holidays are updated in Calendar & Student Attendance.",
    trainerReminder:
      "Happy Pongal! Check batch schedules and holiday attendance entries for your assigned students.",
    studentReminder:
      "Happy Pongal! Review your holiday attendance status and upcoming class schedule.",
  },
  republic_day: {
    id: "republic_day",
    name: "Republic Day",
    emoji: "🇮🇳",
    greeting: "Happy Republic Day!",
    badge: "National Celebration · Active Theme",
    accentPrimary: "#ea580c",
    accentSecondary: "#15803d",
    accentGold: "#2563eb",
    adminReminder:
      "Republic Day holiday reminder: check campus holiday calendar and attendance statuses.",
    trainerReminder:
      "Happy Republic Day! Check your batch holiday schedule and upcoming session plans.",
    studentReminder:
      "Happy Republic Day! Wishing you a proud celebration — check your holiday attendance note.",
  },
  holi: {
    id: "holi",
    name: "Holi",
    emoji: "🎨",
    greeting: "Happy Holi!",
    badge: "Festival of Colors · Active Theme",
    accentPrimary: "#db2777",
    accentSecondary: "#06b6d4",
    accentGold: "#f59e0b",
    adminReminder:
      "Happy Holi! Verify any festive holiday entries in Calendar and Student Attendance.",
    trainerReminder:
      "Happy Holi! Check today’s batch schedule and holiday notes for your students.",
    studentReminder:
      "Happy Holi! Wishing you a joyful festival — stay on track with your coursework and tasks.",
  },
  independence_day: {
    id: "independence_day",
    name: "Independence Day",
    emoji: "🇮🇳",
    greeting: "Happy Independence Day!",
    badge: "National Celebration · Active Theme",
    accentPrimary: "#ea580c",
    accentSecondary: "#15803d",
    accentGold: "#1d4ed8",
    adminReminder:
      "Independence Day holiday reminder: confirm campus holiday entries in Calendar & Attendance.",
    trainerReminder:
      "Happy Independence Day! Check your batch schedule and holiday attendance notes.",
    studentReminder:
      "Happy Independence Day! Review your holiday schedule and upcoming coursework.",
  },
  diwali: {
    id: "diwali",
    name: "Diwali",
    emoji: "🪔",
    greeting: "Happy Diwali!",
    badge: "Festival of Lights · Active Theme",
    accentPrimary: "#d97706",
    accentSecondary: "#7c3aed",
    accentGold: "#fbbf24",
    adminReminder:
      "Diwali festival reminder: update holiday dates on Calendar & Attendance and notify batches.",
    trainerReminder:
      "Happy Diwali! Check festive holiday schedules and upcoming assignment deadlines for your students.",
    studentReminder:
      "Happy Diwali! Wishing you brightness and success — check your holiday schedule and assignments.",
  },
};

export const FESTIVAL_ORDER = [
  "christmas",
  "new_year",
  "pongal",
  "republic_day",
  "holi",
  "independence_day",
  "diwali",
];

function isValidFestivalOverride(value) {
  return value === "auto" || value === "none" || Boolean(FESTIVAL_THEMES[value]);
}

function formatSettingsError(action, error) {
  const message = error?.message || "Unknown error";
  if (error?.code === "PGRST205" || /campus_theme_settings|schema cache/i.test(message)) {
    return "Shared festival settings are not installed. Apply 20261222020000_global_festival_theme.sql in Supabase.";
  }
  return `Could not ${action} the shared festival theme: ${message}`;
}

/**
 * Automatically determines the active festival for a given Date.
 * Covers major annual festivals + yearly windows so every portal updates automatically by date.
 */
export function detectFestivalForDate(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  const day = date.getDate(); // 1-31

  // Exact yearly lunar festival ranges where applicable
  const holiByYear = {
    2025: [[3, 13, 15]],
    2026: [[3, 3, 5]],
    2027: [[3, 21, 23]],
    2028: [[3, 10, 12]],
  };
  const diwaliByYear = {
    2025: [[10, 19, 23]],
    2026: [[11, 7, 10]],
    2027: [[10, 28, 31]],
    2028: [[10, 16, 19]],
  };

  if (month === 12 && day >= 20 && day <= 26) return FESTIVAL_THEMES.christmas;
  if ((month === 12 && day >= 30) || (month === 1 && day <= 2)) return FESTIVAL_THEMES.new_year;
  if (month === 1 && day >= 13 && day <= 16) return FESTIVAL_THEMES.pongal;
  if (month === 1 && day >= 25 && day <= 26) return FESTIVAL_THEMES.republic_day;
  if ((holiByYear[year] || [[3, 3, 5]]).some(([m, start, end]) => month === m && day >= start && day <= end)) {
    return FESTIVAL_THEMES.holi;
  }
  if (month === 8 && day >= 14 && day <= 15) return FESTIVAL_THEMES.independence_day;
  if ((diwaliByYear[year] || [[10, 20, 25]]).some(([m, start, end]) => month === m && day >= start && day <= end)) {
    return FESTIVAL_THEMES.diwali;
  }

  return null;
}

export function getSavedFestivalOverride() {
  try {
    // The local value is a fast-start cache; Supabase remains the shared source of truth.
    const val = localStorage.getItem(OVERRIDE_KEY);
    if (isValidFestivalOverride(val)) {
      return val;
    }
  } catch {}
  return "none";
}

export function getDismissedDateIso() {
  try {
    return localStorage.getItem(DISMISS_KEY) || "";
  } catch {
    return "";
  }
}

function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function resolveFestival(override = getSavedFestivalOverride(), date = new Date()) {
  if (override === "none") return null;
  if (override && override !== "auto" && FESTIVAL_THEMES[override]) {
    return FESTIVAL_THEMES[override];
  }
  return detectFestivalForDate(date);
}

export function applyFestivalTheme(override) {
  if (!isValidFestivalOverride(override)) {
    throw new Error("Invalid festival theme selection.");
  }
  const active = resolveFestival(override);
  const festivalId = active?.id || "none";
  try {
    localStorage.setItem(OVERRIDE_KEY, override);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.festival = festivalId;
    }
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { override, festivalId } }));
  } catch {}
  return { override, active };
}

export function useFestivalTheme() {
  const [override, setOverrideState] = useState(() => {
    const saved = getSavedFestivalOverride();
    const active = resolveFestival(saved);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.festival = active?.id || "none";
    }
    return saved;
  });

  const [dismissedToday, setDismissedToday] = useState(() => {
    return getDismissedDateIso() === getTodayIso();
  });
  const [todayKey, setTodayKey] = useState(() => getTodayIso());
  const [settingsError, setSettingsError] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    supabase
      .from("campus_theme_settings")
      .select("festival_override")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSettingsError(formatSettingsError("load", error));
          return;
        }
        if (!data || !isValidFestivalOverride(data.festival_override)) {
          setSettingsError("The shared festival theme is unavailable. Apply the latest database migration.");
          return;
        }

        applyFestivalTheme(data.festival_override);
        setOverrideState(data.festival_override);
        setSettingsError("");
      })
      .catch((error) => {
        if (active) {
          setSettingsError(formatSettingsError("load", error));
        }
      });

    const channel = supabase
      .channel(`campus-festival-theme-${++themeChannelId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "campus_theme_settings" },
        (payload) => {
          const nextOverride = payload.new?.festival_override;
          if (!isValidFestivalOverride(nextOverride)) {
            setSettingsError("The shared festival theme has an invalid value.");
            return;
          }
          applyFestivalTheme(nextOverride);
          setOverrideState(nextOverride);
          setSettingsError("");
        },
      )
      .subscribe((status) => {
        if (active && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          setSettingsError("Live festival theme updates are unavailable. Reload to check for changes.");
        }
      });

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const syncDom = (nextOverride) => {
      const active = resolveFestival(nextOverride, new Date());
      if (typeof document !== "undefined") {
        document.documentElement.dataset.festival = active?.id || "none";
      }
    };
    syncDom(override);

    const onChange = (event) => {
      const nextOverride = event?.detail?.override;
      if (isValidFestivalOverride(nextOverride)) {
        setOverrideState(nextOverride);
        syncDom(nextOverride);
        setSettingsError("");
      }
      setDismissedToday(getDismissedDateIso() === getTodayIso());
    };
    const onStorage = (event) => {
      if (event.key === OVERRIDE_KEY || event.key === DISMISS_KEY) {
        const nextOverride = getSavedFestivalOverride();
        syncDom(nextOverride);
        setOverrideState(nextOverride);
        setDismissedToday(getDismissedDateIso() === getTodayIso());
        setSettingsError("");
      }
    };

    // Automatically refresh festival theme & reminder at local midnight
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    const msUntilMidnight = Math.max(5000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = window.setTimeout(() => {
      const nextIso = getTodayIso();
      setTodayKey(nextIso);
      setDismissedToday(getDismissedDateIso() === nextIso);
      syncDom(getSavedFestivalOverride());
    }, msUntilMidnight);

    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [override, todayKey]);

  const activeFestival = resolveFestival(override);
  const autoFestival = detectFestivalForDate();

  const setFestivalOverride = async (nextOverride) => {
    if (!isValidFestivalOverride(nextOverride)) {
      throw new Error("Invalid festival theme selection.");
    }
    if (!supabase) {
      throw new Error("Cannot save the shared festival theme because Supabase is not configured.");
    }

    const { data, error } = await supabase
      .from("campus_theme_settings")
      .update({ festival_override: nextOverride, updated_at: new Date().toISOString() })
      .eq("id", 1)
      .select("festival_override")
      .single();
    if (error) {
      throw new Error(formatSettingsError("save", error));
    }
    if (!data || !isValidFestivalOverride(data.festival_override)) {
      throw new Error("The shared festival theme could not be confirmed after saving.");
    }

    try {
      localStorage.removeItem(DISMISS_KEY);
    } catch {}
    applyFestivalTheme(data.festival_override);
    setOverrideState(data.festival_override);
    setDismissedToday(false);
    setSettingsError("");
  };

  const dismissBannerToday = () => {
    const today = getTodayIso();
    try {
      localStorage.setItem(DISMISS_KEY, today);
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { override } }));
    } catch {}
    setDismissedToday(true);
  };

  const restoreBanner = () => {
    try {
      localStorage.removeItem(DISMISS_KEY);
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { override } }));
    } catch {}
    setDismissedToday(false);
  };

  return {
    override,
    activeFestival,
    autoFestival,
    dismissedToday,
    settingsError,
    setFestivalOverride,
    dismissBannerToday,
    restoreBanner,
  };
}
