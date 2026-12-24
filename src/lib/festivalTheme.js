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
    adminWish:
      "Wishing you and the LearnForge community a joyful Christmas filled with peace, happiness, and success.",
    trainerWish:
      "Wishing you and your students a joyful Christmas filled with happiness, peace, and success.",
    studentWish:
      "Wishing you a joyful Christmas filled with peace, happiness, and success in your studies.",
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
    adminWish:
      "Wishing you and the LearnForge community a New Year filled with growth, joy, and meaningful achievements.",
    trainerWish:
      "Wishing you and your students an inspiring New Year filled with curiosity, progress, and success.",
    studentWish:
      "Wishing you a bright New Year filled with confidence, learning, and exciting new achievements.",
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
    adminWish:
      "May this Pongal bring prosperity, gratitude, and happiness to you and the LearnForge community.",
    trainerWish:
      "Wishing you and your students a joyful Pongal filled with warmth, togetherness, and abundance.",
    studentWish:
      "Wishing you a joyful Pongal full of happiness, fresh beginnings, and success.",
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
    adminWish:
      "Wishing you and the LearnForge community a proud Republic Day filled with unity, hope, and inspiration.",
    trainerWish:
      "Wishing you and your students a meaningful Republic Day filled with pride, unity, and inspiration.",
    studentWish:
      "Wishing you a proud and joyful Republic Day filled with hope and inspiration.",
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
    adminWish:
      "Wishing you and the LearnForge community a joyful Holi filled with bright colors, laughter, and togetherness.",
    trainerWish:
      "Wishing you and your students a vibrant Holi full of color, happiness, and friendship.",
    studentWish:
      "Wishing you a colorful Holi filled with laughter, warmth, and joyful moments.",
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
    adminWish:
      "Wishing you and the LearnForge community a proud Independence Day filled with unity, hope, and inspiration.",
    trainerWish:
      "Wishing you and your students a joyful Independence Day filled with pride, courage, and hope.",
    studentWish:
      "May your Independence Day shine with freedom, unity, and hope.",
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
    adminWish:
      "Wishing you and the LearnForge community a bright Diwali filled with light, prosperity, and joyful moments.",
    trainerWish:
      "Wishing you and your students a bright Diwali filled with warmth, joy, and success.",
    studentWish:
      "May this Diwali fill your days with light, happiness, and new possibilities.",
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
  return value === "none" || Boolean(FESTIVAL_THEMES[value]);
}

function formatSettingsError(action, error) {
  const message = error?.message || "Unknown error";
  if (error?.code === "PGRST205" || /campus_theme_settings|schema cache/i.test(message)) {
    return "Shared festival settings are not installed. Apply 20261222020000_global_festival_theme.sql in Supabase.";
  }
  return `Could not ${action} the shared festival theme: ${message}`;
}

function syncFestivalFavicon(festivalId) {
  if (typeof document === "undefined") return;
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) {
    icon.href = festivalId === "christmas" ? "/favicon-christmas.svg" : "/favicon.svg";
  }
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

export function resolveFestival(override = getSavedFestivalOverride()) {
  if (override === "none") return null;
  return FESTIVAL_THEMES[override] || null;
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
    syncFestivalFavicon(festivalId);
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
    syncFestivalFavicon(active?.id || "none");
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
      const active = resolveFestival(nextOverride);
      if (typeof document !== "undefined") {
        document.documentElement.dataset.festival = active?.id || "none";
      }
      syncFestivalFavicon(active?.id || "none");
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

    // Reset the dismissed reminder state at local midnight.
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
    dismissedToday,
    settingsError,
    setFestivalOverride,
    dismissBannerToday,
    restoreBanner,
  };
}
