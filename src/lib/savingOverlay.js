import { useEffect, useId, useSyncExternalStore } from "react";

const activeSaves = new Map();
const listeners = new Set();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

let cachedSnapshot = { open: false, message: "Saving changes…", submessage: "Please wait while we sync your update." };

function updateSnapshot() {
  if (activeSaves.size === 0) {
    if (cachedSnapshot.open) {
      cachedSnapshot = { open: false, message: "Saving changes…", submessage: "Please wait while we sync your update." };
    }
    return;
  }
  let latest = null;
  for (const value of activeSaves.values()) {
    latest = value;
  }
  cachedSnapshot = {
    open: true,
    message: latest?.message || "Saving changes…",
    submessage: latest?.submessage || "Please wait while we sync your update.",
  };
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
        emit();
      }
      return undefined;
    }

    activeSaves.set(token, { message, submessage });
    updateSnapshot();
    emit();

    return () => {
      if (activeSaves.delete(token)) {
        updateSnapshot();
        emit();
      }
    };
  }, [isActive, message, submessage, token]);
}
