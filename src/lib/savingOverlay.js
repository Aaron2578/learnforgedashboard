import { useEffect, useId, useSyncExternalStore } from "react";

const MIN_VISIBLE_MS = 520;
const activeSaves = new Map();
const listeners = new Set();

let openedAt = 0;
let hideTimer = null;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

let cachedSnapshot = {
  open: false,
  message: "Saving changes…",
  submessage: "Syncing securely with LearnForge…",
};

function updateSnapshot() {
  if (activeSaves.size > 0) {
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (!cachedSnapshot.open) {
      openedAt = Date.now();
    }
    let latest = null;
    for (const value of activeSaves.values()) {
      latest = value;
    }
    cachedSnapshot = {
      open: true,
      message: latest?.message || "Saving changes…",
      submessage: latest?.submessage || "Syncing securely with LearnForge…",
    };
    emit();
    return;
  }

  if (!cachedSnapshot.open) return;

  const elapsed = Date.now() - openedAt;
  const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);

  if (remaining === 0) {
    cachedSnapshot = {
      open: false,
      message: "Saving changes…",
      submessage: "Syncing securely with LearnForge…",
    };
    emit();
    return;
  }

  if (!hideTimer) {
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (activeSaves.size === 0 && cachedSnapshot.open) {
        cachedSnapshot = {
          open: false,
          message: "Saving changes…",
          submessage: "Syncing securely with LearnForge…",
        };
        emit();
      }
    }, remaining);
  }
}

export function subscribeSavingOverlay(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSavingOverlaySnapshot() {
  return cachedSnapshot;
}

export function useSavingOverlayState() {
  return useSyncExternalStore(subscribeSavingOverlay, getSavingOverlaySnapshot, getSavingOverlaySnapshot);
}

/**
 * Registers an active save operation while `isActive` is true, displaying the blurred SavingOverlay globally.
 */
export function useSavingOverlay(
  isActive,
  message = "Saving changes…",
  submessage = "Syncing securely with LearnForge…"
) {
  const token = useId();

  useEffect(() => {
    if (!isActive) {
      if (activeSaves.delete(token)) {
        updateSnapshot();
      }
      return undefined;
    }

    activeSaves.set(token, { message, submessage });
    updateSnapshot();

    return () => {
      if (activeSaves.delete(token)) {
        updateSnapshot();
      }
    };
  }, [isActive, message, submessage, token]);
}
