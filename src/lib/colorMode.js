import { useEffect, useState } from "react";

const STORAGE_KEY = "learnforge_color_mode";
const CHANGE_EVENT = "learnforge-color-mode-change";

export function getSavedColorMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {}
  return "light";
}

export function applyColorMode(mode) {
  const normalized = mode === "dark" ? "dark" : "light";
  try {
    document.documentElement.dataset.theme = normalized;
    document.documentElement.style.colorScheme = normalized;
    localStorage.setItem(STORAGE_KEY, normalized);
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: normalized }));
  } catch {}
  return normalized;
}

export function useColorMode() {
  const [colorMode, setColorModeState] = useState(() => {
    const initial = getSavedColorMode();
    if (typeof document !== "undefined" && document.documentElement.dataset.theme !== initial) {
      document.documentElement.dataset.theme = initial;
      document.documentElement.style.colorScheme = initial;
    }
    return initial;
  });

  useEffect(() => {
    const onChange = (event) => {
      const next = event?.detail === "dark" ? "dark" : "light";
      setColorModeState(next);
    };
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) {
        const next = event.newValue === "dark" ? "dark" : "light";
        document.documentElement.dataset.theme = next;
        document.documentElement.style.colorScheme = next;
        setColorModeState(next);
      }
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setColorMode = (next) => {
    const applied = applyColorMode(next);
    setColorModeState(applied);
  };

  const toggleColorMode = () => {
    setColorMode(colorMode === "dark" ? "light" : "dark");
  };

  return { colorMode, isDark: colorMode === "dark", setColorMode, toggleColorMode };
}
