import { useSyncExternalStore } from "react";

const DISMISS_STORAGE_KEY = "learnforge_pwa_prompt_dismissed_at";
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

let initialized = false;
let deferredPrompt = null;
let waitingRegistration = null;
const listeners = new Set();

export function detectStandaloneMode(win = typeof window !== "undefined" ? window : null) {
  if (!win) return false;
  try {
    return Boolean(
      win.matchMedia?.("(display-mode: standalone)")?.matches ||
        win.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
        win.navigator?.standalone === true
    );
  } catch {
    return false;
  }
}

export function detectIosDevice(nav = typeof navigator !== "undefined" ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || "");
  const isAppleTouch = /iPad|iPhone|iPod/i.test(ua) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  return Boolean(isAppleTouch);
}

export function shouldOfferPwaPrompt({ isInstalled, dismissedAt, now = Date.now(), canInstall, isIos }) {
  if (isInstalled) return false;
  if (!canInstall && !isIos) return false;
  if (dismissedAt && now - Number(dismissedAt) < DISMISS_COOLDOWN_MS) return false;
  return true;
}

function readDismissedAt() {
  try {
    const val = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

let snapshot = {
  canInstall: false,
  isInstalled: detectStandaloneMode(),
  isIos: detectIosDevice(),
  dismissedAt: typeof window !== "undefined" ? readDismissedAt() : 0,
  updateAvailable: false,
};

function emit() {
  for (const listener of listeners) listener();
}

function updateSnapshot(patch) {
  snapshot = { ...snapshot, ...patch };
  emit();
}

export function initPwaLifecycle() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    updateSnapshot({ canInstall: true, isInstalled: detectStandaloneMode() });
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    updateSnapshot({ canInstall: false, isInstalled: true });
  });

  try {
    const media = window.matchMedia?.("(display-mode: standalone)");
    media?.addEventListener?.("change", () => {
      updateSnapshot({ isInstalled: detectStandaloneMode() });
    });
  } catch {}

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        if (registration.waiting) {
          waitingRegistration = registration;
          updateSnapshot({ updateAvailable: true });
        }
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              waitingRegistration = registration;
              updateSnapshot({ updateAvailable: true });
            }
          });
        });
      })
      .catch((err) => {
        console.warn("[LearnForge PWA] Service Worker registration skipped:", err?.message || err);
      });
  }
}

export function subscribePwaState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaSnapshot() {
  return snapshot;
}

export function usePwaInstall() {
  const state = useSyncExternalStore(subscribePwaState, getPwaSnapshot, getPwaSnapshot);
  const showBanner = shouldOfferPwaPrompt(state);
  return { ...state, showBanner };
}

export async function triggerPwaInstall() {
  if (!deferredPrompt) return { outcome: "unavailable" };
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    updateSnapshot({
      canInstall: false,
      isInstalled: choice?.outcome === "accepted" || detectStandaloneMode(),
    });
    return choice || { outcome: "dismissed" };
  } catch (err) {
    console.warn("[LearnForge PWA] Install prompt failed:", err);
    return { outcome: "error" };
  }
}

export function dismissPwaBanner() {
  const now = Date.now();
  try {
    localStorage.setItem(DISMISS_STORAGE_KEY, String(now));
  } catch {}
  updateSnapshot({ dismissedAt: now });
}

export function applyPwaUpdate() {
  if (waitingRegistration?.waiting) {
    waitingRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
    window.location.reload();
  }
}
