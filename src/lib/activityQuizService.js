import { useCallback, useEffect, useState } from "react";
import { DEFAULT_ACTIVITY_SETTINGS, normalizeActivitySettings } from "./activityQuizUtils.js";

const QUIZ_TABLE = "student_activity_quizzes";
const SETTINGS_TABLE = "campus_theme_settings";
const ATTEMPTS_TABLE = "student_activity_quiz_attempts";
const LOCAL_SETTINGS_CACHE_KEY = "learnforge_activity_settings_cache_v1";

function isMissingSchemaColumnError(err) {
  const msg = `${err?.message || ""} ${err?.details || ""}`.toLowerCase();
  return (
    err?.code === "PGRST204" ||
    err?.code === "42703" ||
    msg.includes("draft_payload") ||
    msg.includes("activity_settings") ||
    msg.includes("settings") ||
    msg.includes("schema cache")
  );
}

export function formatActivityQuizError(error) {
  const msg = error?.message || "";
  if (/student_activity_quizzes|relation .* does not exist/i.test(msg)) {
    return "Quiz authoring tables are not installed yet. Apply migrations 20261226010000 and 20261226030000 in Supabase.";
  }
  if (/student_activity_enabled|campus_theme_settings|schema cache/i.test(msg)) {
    return "Activity settings columns are missing in Supabase. Apply 20261226000000 and 20261226030000 first.";
  }
  if (/row-level security|permission denied|42501/i.test(msg)) {
    return "Permission denied by Supabase RLS. Only authorized admins/trainers can perform this write.";
  }
  return msg || "An unexpected persistence error occurred.";
}

/**
 * MongoDB-ready persistence adapter interface.
 * Set `VITE_QUIZ_API_BASE` or inject `mongoApiUrl` to route reads/writes through a Node/Express MongoDB API;
 * defaults to Supabase with strict RLS role checks.
 */
function createPersistenceAdapter({ supabase, mongoApiUrl = "" }) {
  const apiBase = (mongoApiUrl || (typeof import.meta !== "undefined" ? import.meta.env?.VITE_QUIZ_API_BASE : "") || "").trim();

  if (apiBase) {
    return {
      backend: "mongodb-api",
      async listQuizzes() {
        const res = await fetch(`${apiBase}/activity-quizzes`, { credentials: "include" });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to fetch activity quizzes`);
        return res.json();
      },
      async getSettings() {
        const res = await fetch(`${apiBase}/activity-settings`, { credentials: "include" });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to fetch activity settings`);
        return normalizeActivitySettings(await res.json());
      },
      async saveSettings(nextSettings) {
        const normalized = normalizeActivitySettings(nextSettings);
        const res = await fetch(`${apiBase}/activity-settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(normalized),
        });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to persist activity settings`);
        return normalizeActivitySettings(await res.json());
      },
      async saveQuiz({ id, quiz, mode, userId, settingsSnapshot }) {
        const endpoint = id ? `${apiBase}/activity-quizzes/${encodeURIComponent(id)}` : `${apiBase}/activity-quizzes`;
        const res = await fetch(endpoint, {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ ...quiz, mode, userId, settings: settingsSnapshot }),
        });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to save quiz`);
        return res.json();
      },
      async setPublished(id, published) {
        const res = await fetch(`${apiBase}/activity-quizzes/${encodeURIComponent(id)}/publish`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ published }),
        });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to update publish state`);
        return res.json();
      },
      async deleteQuiz(id) {
        const res = await fetch(`${apiBase}/activity-quizzes/${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to delete quiz`);
        return true;
      },
      async listAttempts(quizId) {
        const res = await fetch(`${apiBase}/activity-quizzes/${encodeURIComponent(quizId)}/attempts`, { credentials: "include" });
        if (!res.ok) throw new Error(`API ${res.status}: Failed to load quiz attempts`);
        return res.json();
      },
    };
  }

  return {
    backend: "supabase",
    async listQuizzes() {
      if (!supabase) throw new Error("Portal database connection is missing.");
      let res = await supabase
        .from(QUIZ_TABLE)
        .select("id, title, description, questions, draft_payload, settings, published, created_by, created_at, updated_at")
        .order("updated_at", { ascending: false });

      if (res.error && isMissingSchemaColumnError(res.error)) {
        res = await supabase
          .from(QUIZ_TABLE)
          .select("id, title, description, questions, published, created_by, created_at, updated_at")
          .order("updated_at", { ascending: false });
      }
      if (res.error) throw res.error;
      return (res.data || []).map((row) => ({
        ...row,
        quizId: row.id,
        status: row.published ? "published" : "draft",
        questionsCount: Array.isArray(row.questions) ? row.questions.length : 0,
        draftQuestionsCount: Array.isArray(row.draft_payload?.questions) ? row.draft_payload.questions.length : 0,
        hasUnpublishedDraft: Boolean(row.published && row.draft_payload),
      }));
    },
    async getSettings() {
      let cached = null;
      try {
        const raw = localStorage.getItem(LOCAL_SETTINGS_CACHE_KEY);
        cached = raw ? JSON.parse(raw) : null;
      } catch {}

      if (!supabase) return normalizeActivitySettings(cached || DEFAULT_ACTIVITY_SETTINGS);

      let res = await supabase
        .from(SETTINGS_TABLE)
        .select("student_activity_enabled, activity_settings")
        .eq("id", 1)
        .single();

      if (res.error && isMissingSchemaColumnError(res.error)) {
        const legacy = await supabase
          .from(SETTINGS_TABLE)
          .select("student_activity_enabled")
          .eq("id", 1)
          .single();
        if (legacy.error) throw legacy.error;
        return normalizeActivitySettings(cached || DEFAULT_ACTIVITY_SETTINGS, legacy.data?.student_activity_enabled === true);
      }

      if (res.error) throw res.error;
      const merged = normalizeActivitySettings(res.data?.activity_settings || cached || {}, res.data?.student_activity_enabled === true);
      try {
        localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    },
    async saveSettings(nextSettings) {
      if (!supabase) throw new Error("Portal database connection is missing.");
      const normalized = normalizeActivitySettings(nextSettings);
      const { enabled, ...activitySettingsObj } = normalized;

      const res = await supabase
        .from(SETTINGS_TABLE)
        .update({
          student_activity_enabled: enabled,
          activity_settings: activitySettingsObj,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1)
        .select("student_activity_enabled, activity_settings")
        .single();

      if (res.error && isMissingSchemaColumnError(res.error)) {
        const legacyRes = await supabase
          .from(SETTINGS_TABLE)
          .update({
            student_activity_enabled: enabled,
            updated_at: new Date().toISOString(),
          })
          .eq("id", 1)
          .select("student_activity_enabled")
          .single();
        if (legacyRes.error) throw legacyRes.error;
        const savedLocal = normalizeActivitySettings(normalized, legacyRes.data?.student_activity_enabled === true);
        try {
          localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(savedLocal));
        } catch {}
        return savedLocal;
      }

      if (res.error) throw res.error;
      const saved = normalizeActivitySettings(res.data?.activity_settings || activitySettingsObj, res.data?.student_activity_enabled === true);
      try {
        localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(saved));
      } catch {}
      return saved;
    },
    async saveQuiz({ id, existingPublished, quiz, mode, userId, settingsSnapshot }) {
      if (!supabase) throw new Error("Portal database connection is missing.");
      if (!userId) throw new Error("Sign in again to verify your role before saving.");
      const nowIso = new Date().toISOString();

      // Draft vs Publish separation: if editing an already LIVE (published) quiz in Draft mode,
      // store edits safely in `draft_payload` without overwriting the live published questions!
      if (id && existingPublished && mode === "draft") {
        const res = await supabase
          .from(QUIZ_TABLE)
          .update({
            draft_payload: {
              title: quiz.title,
              description: quiz.description,
              questions: quiz.questions,
              updatedAt: nowIso,
            },
            updated_at: nowIso,
          })
          .eq("id", id)
          .select()
          .single();
        if (res.error && isMissingSchemaColumnError(res.error)) {
          throw new Error("Apply migration 20261226030000 to store draft changes separately on live published quizzes, or publish directly.");
        }
        if (res.error) throw res.error;
        return { row: res.data, savedKind: "staged-draft" };
      }

      const publishTarget = mode === "publish";
      const fullPayload = {
        title: quiz.title,
        description: quiz.description,
        questions: quiz.questions,
        published: publishTarget,
        draft_payload: null,
        settings: settingsSnapshot || null,
        updated_at: nowIso,
      };

      let res = id
        ? await supabase.from(QUIZ_TABLE).update(fullPayload).eq("id", id).select().single()
        : await supabase.from(QUIZ_TABLE).insert({ ...fullPayload, created_by: userId }).select().single();

      if (res.error && isMissingSchemaColumnError(res.error)) {
        const { draft_payload: _d, settings: _s, ...legacyPayload } = fullPayload;
        res = id
          ? await supabase.from(QUIZ_TABLE).update(legacyPayload).eq("id", id).select().single()
          : await supabase.from(QUIZ_TABLE).insert({ ...legacyPayload, created_by: userId }).select().single();
      }

      if (res.error) throw res.error;
      if (!res.data) throw new Error("Quiz write could not be confirmed by Supabase.");
      return { row: res.data, savedKind: publishTarget ? "published" : "draft" };
    },
    async setPublished(quizRecord, nextPublished) {
      if (!supabase) throw new Error("Portal database connection is missing.");
      const nowIso = new Date().toISOString();
      const draft = quizRecord?.draft_payload;
      const updateBody = nextPublished && draft
        ? {
            title: draft.title || quizRecord.title,
            description: draft.description ?? quizRecord.description,
            questions: Array.isArray(draft.questions) ? draft.questions : quizRecord.questions,
            draft_payload: null,
            published: true,
            updated_at: nowIso,
          }
        : {
            published: nextPublished,
            updated_at: nowIso,
          };

      let res = await supabase
        .from(QUIZ_TABLE)
        .update(updateBody)
        .eq("id", quizRecord.id)
        .select()
        .single();

      if (res.error && isMissingSchemaColumnError(res.error)) {
        res = await supabase
          .from(QUIZ_TABLE)
          .update({ published: nextPublished, updated_at: nowIso })
          .eq("id", quizRecord.id)
          .select("id, published, updated_at")
          .single();
      }
      if (res.error) throw res.error;
      return res.data;
    },
    async deleteQuiz(id) {
      if (!supabase) throw new Error("Portal database connection is missing.");
      if (!id) throw new Error("Quiz id is required to delete.");
      const { data, error } = await supabase
        .from(QUIZ_TABLE)
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("Delete was blocked by RLS or the quiz was already removed.");
      }
      return true;
    },
    async listAttempts(quizId) {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from(ATTEMPTS_TABLE)
        .select("id, student_name, score, total_questions, percentage, passed, tab_switch_count, camera_status, completed_at")
        .eq("quiz_id", quizId)
        .order("completed_at", { ascending: false })
        .limit(100);

      if (error && isMissingSchemaColumnError(error)) {
        const legacy = await supabase
          .from(ATTEMPTS_TABLE)
          .select("id, student_name, score, total_questions, completed_at")
          .eq("quiz_id", quizId)
          .order("completed_at", { ascending: false })
          .limit(100);
        if (legacy.error) throw legacy.error;
        return legacy.data || [];
      }
      if (error) throw error;
      return data || [];
    },
  };
}

export function useActivityQuizManagement({ supabase, user, mongoApiUrl = "" }) {
  const [quizzes, setQuizzes] = useState([]);
  const [savedSettings, setSavedSettings] = useState(DEFAULT_ACTIVITY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [adapter] = useState(() => createPersistenceAdapter({ supabase, mongoApiUrl }));

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [quizRows, loadedSettings] = await Promise.all([
        adapter.listQuizzes(),
        adapter.getSettings().catch(() => DEFAULT_ACTIVITY_SETTINGS),
      ]);
      setQuizzes(quizRows);
      setSavedSettings(loadedSettings);
    } catch (err) {
      setError(formatActivityQuizError(err));
    } finally {
      setLoading(false);
    }
  }, [adapter]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const saveSettings = useCallback(
    async (nextSettings) => {
      setSaving(true);
      setError("");
      try {
        const confirmed = await adapter.saveSettings(nextSettings);
        setSavedSettings(confirmed);
        return confirmed;
      } catch (err) {
        const formatted = formatActivityQuizError(err);
        setError(formatted);
        throw new Error(formatted);
      } finally {
        setSaving(false);
      }
    },
    [adapter]
  );

  const saveQuiz = useCallback(
    async ({ id, existingPublished, quiz, mode, settingsSnapshot }) => {
      setSaving(true);
      setError("");
      try {
        const res = await adapter.saveQuiz({
          id,
          existingPublished,
          quiz,
          mode,
          userId: user?.id,
          settingsSnapshot,
        });
        await refresh();
        return res;
      } catch (err) {
        const formatted = formatActivityQuizError(err);
        setError(formatted);
        throw new Error(formatted);
      } finally {
        setSaving(false);
      }
    },
    [adapter, user?.id, refresh]
  );

  const togglePublish = useCallback(
    async (quizRecord) => {
      setSaving(true);
      setError("");
      try {
        const updated = await adapter.setPublished(quizRecord, !quizRecord.published);
        await refresh();
        return updated;
      } catch (err) {
        const formatted = formatActivityQuizError(err);
        setError(formatted);
        throw new Error(formatted);
      } finally {
        setSaving(false);
      }
    },
    [adapter, refresh]
  );

  const fetchAttempts = useCallback(
    async (quizId) => {
      return adapter.listAttempts(quizId);
    },
    [adapter]
  );

  const deleteQuiz = useCallback(
    async (quizId) => {
      setSaving(true);
      setError("");
      try {
        await adapter.deleteQuiz(quizId);
        await refresh();
        return true;
      } catch (err) {
        const formatted = formatActivityQuizError(err);
        setError(formatted);
        throw new Error(formatted);
      } finally {
        setSaving(false);
      }
    },
    [adapter, refresh]
  );

  return {
    backend: adapter.backend,
    quizzes,
    savedSettings,
    loading,
    saving,
    error,
    setError,
    refresh,
    saveSettings,
    saveQuiz,
    togglePublish,
    deleteQuiz,
    fetchAttempts,
  };
}
