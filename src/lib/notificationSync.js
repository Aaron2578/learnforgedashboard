/**
 * Cross-device notification read state sync backed by Supabase
 * `public.portal_notification_reads`, with automatic localStorage cache fallback
 * when offline or before the SQL migration is pushed.
 */

function readLocalSet(storageKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter(Boolean).map(String) : []);
  } catch {
    return new Set();
  }
}

function writeLocalSet(storageKey, keysSet) {
  try {
    const next = Array.from(keysSet).slice(-200);
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {}
}

function isMissingNotificationTableError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("portal_notification_reads") ||
    msg.includes("does not exist")
  );
}

/**
 * Loads read notification keys for `userId`, merging Supabase state with localStorage cache.
 */
export async function loadReadNotificationKeys(supabase, userId, storageKey) {
  const localKeys = readLocalSet(storageKey);
  if (!supabase || !userId) return localKeys;

  try {
    const { data, error } = await supabase
      .from("portal_notification_reads")
      .select("notification_key")
      .eq("user_id", userId)
      .order("read_at", { ascending: false })
      .limit(250);

    if (error) {
      if (!isMissingNotificationTableError(error)) {
        console.warn("[LearnForge notifications] Could not load cross-device read state:", error.message || error);
      }
      return localKeys;
    }

    const merged = new Set(localKeys);
    for (const row of data || []) {
      if (row?.notification_key) merged.add(String(row.notification_key));
    }
    writeLocalSet(storageKey, merged);
    return merged;
  } catch (err) {
    console.warn("[LearnForge notifications] Unexpected read-state error:", err);
    return localKeys;
  }
}

/**
 * Marks one or more notification keys as read in both localStorage and Supabase.
 */
export async function markNotificationKeysRead(supabase, userId, keys = [], storageKey) {
  const cleaned = Array.from(
    new Set((Array.isArray(keys) ? keys : [keys]).map((k) => String(k || "").trim()).filter(Boolean))
  );
  if (!cleaned.length) return readLocalSet(storageKey);

  const merged = readLocalSet(storageKey);
  cleaned.forEach((k) => merged.add(k));
  writeLocalSet(storageKey, merged);

  if (!supabase || !userId) return merged;

  try {
    const nowIso = new Date().toISOString();
    const rows = cleaned.map((notificationKey) => ({
      user_id: userId,
      notification_key: notificationKey,
      read_at: nowIso,
    }));

    const { error } = await supabase
      .from("portal_notification_reads")
      .upsert(rows, { onConflict: "user_id,notification_key" });

    if (error && !isMissingNotificationTableError(error)) {
      console.warn("[LearnForge notifications] Failed to persist read state:", error.message || error);
    }
  } catch (err) {
    console.warn("[LearnForge notifications] Unexpected upsert error:", err);
  }

  return merged;
}
