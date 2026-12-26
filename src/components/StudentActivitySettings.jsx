import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Gamepad2,
  Monitor,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  DEFAULT_ACTIVITY_SETTINGS,
  normalizeActivitySettings,
} from "../lib/activityQuizUtils.js";
import { formatActivityQuizError } from "../lib/activityQuizService.js";
import "./StudentActivity.css";

const SETTINGS_TABLE = "campus_theme_settings";
const SETTINGS_MIGRATION = "20261226030000_activity_quiz_settings_rls_server_grading.sql";
const LOCAL_SETTINGS_CACHE_KEY = "learnforge_activity_settings_cache_v1";

function areSettingsEqual(a, b) {
  const normA = normalizeActivitySettings(a);
  const normB = normalizeActivitySettings(b);
  return (
    normA.enabled === normB.enabled &&
    normA.timerMinutes === normB.timerMinutes &&
    normA.passThreshold === normB.passThreshold &&
    normA.cameraRequired === normB.cameraRequired &&
    normA.tabSwitchDetection === normB.tabSwitchDetection &&
    normA.maxViolations === normB.maxViolations &&
    normA.showResultsToStudents === normB.showResultsToStudents
  );
}

export default function StudentActivitySettings({ supabase, onToast }) {
  const [savedSettings, setSavedSettings] = useState(DEFAULT_ACTIVITY_SETTINGS);
  const [draftSettings, setDraftSettings] = useState(DEFAULT_ACTIVITY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [schemaNotice, setSchemaNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSchemaNotice("");

    let cached = null;
    try {
      const raw = localStorage.getItem(LOCAL_SETTINGS_CACHE_KEY);
      cached = raw ? JSON.parse(raw) : null;
    } catch {}

    if (!supabase) {
      const fallback = normalizeActivitySettings(cached || DEFAULT_ACTIVITY_SETTINGS);
      setSavedSettings(fallback);
      setDraftSettings(fallback);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    supabase
      .from(SETTINGS_TABLE)
      .select("student_activity_enabled, activity_settings")
      .eq("id", 1)
      .single()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) {
          const msg = loadError?.message || "";
          if (/activity_settings|schema cache|column/i.test(msg)) {
            return supabase
              .from(SETTINGS_TABLE)
              .select("student_activity_enabled")
              .eq("id", 1)
              .single()
              .then(({ data: legacyData, error: legacyErr }) => {
                if (!active) return;
                if (legacyErr) {
                  setError(formatActivityQuizError(legacyErr));
                } else {
                  const normalized = normalizeActivitySettings(
                    cached || DEFAULT_ACTIVITY_SETTINGS,
                    legacyData?.student_activity_enabled === true
                  );
                  setSavedSettings(normalized);
                  setDraftSettings(normalized);
                  setSchemaNotice(
                    `Run migration ${SETTINGS_MIGRATION} to store timer, proctoring, and result-visibility defaults in Supabase.`
                  );
                }
                setLoading(false);
              });
          }
          setError(formatActivityQuizError(loadError));
          setLoading(false);
          return null;
        }

        const loaded = normalizeActivitySettings(
          data?.activity_settings || cached || {},
          data?.student_activity_enabled === true
        );
        try {
          localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(loaded));
        } catch {}
        setSavedSettings(loaded);
        setDraftSettings(loaded);
        setLoading(false);
        return null;
      })
      .catch((loadError) => {
        if (!active) return;
        setError(formatActivityQuizError(loadError));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [supabase]);

  const hasUnsavedChanges = useMemo(
    () => !areSettingsEqual(savedSettings, draftSettings),
    [savedSettings, draftSettings]
  );

  function updateDraft(patch) {
    setError("");
    setDraftSettings((prev) => ({
      ...prev,
      ...patch,
    }));
  }

  async function persistSettings(nextDraft) {
    const normalized = normalizeActivitySettings(nextDraft);
    const { enabled, ...activitySettingsObj } = normalized;
    setSaving(true);
    setError("");
    try {
      if (!supabase) throw new Error("Database connection unavailable.");
      const { data, error: saveError } = await supabase
        .from(SETTINGS_TABLE)
        .update({
          student_activity_enabled: enabled,
          activity_settings: activitySettingsObj,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1)
        .select("student_activity_enabled, activity_settings")
        .single();

      if (saveError) {
        if (/activity_settings|schema cache|column/i.test(saveError.message || "")) {
          const { data: legacySaved, error: legacyErr } = await supabase
            .from(SETTINGS_TABLE)
            .update({
              student_activity_enabled: enabled,
              updated_at: new Date().toISOString(),
            })
            .eq("id", 1)
            .select("student_activity_enabled")
            .single();
          if (legacyErr) throw legacyErr;
          const synced = normalizeActivitySettings(
            normalized,
            legacySaved?.student_activity_enabled === true
          );
          try {
            localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(synced));
          } catch {}
          setSavedSettings(synced);
          setDraftSettings(synced);
          onToast?.("Activity settings saved.");
          return;
        }
        throw saveError;
      }

      const confirmed = normalizeActivitySettings(
        data?.activity_settings || activitySettingsObj,
        data?.student_activity_enabled === true
      );
      try {
        localStorage.setItem(LOCAL_SETTINGS_CACHE_KEY, JSON.stringify(confirmed));
      } catch {}
      setSavedSettings(confirmed);
      setDraftSettings(confirmed);
      onToast?.("Activity settings saved and synced.");
    } catch (saveErr) {
      setError(formatActivityQuizError(saveErr));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="page-heading">
        <div>
          <div className="eyebrow">Student portal controls</div>
          <h1>Activity Settings</h1>
          <p>
            Configure student offline activity access, quiz countdown timers, proctoring toggles, and score visibility.
          </p>
        </div>
      </div>

      {schemaNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/35 px-4 py-3 text-xs font-medium text-amber-900 dark:text-amber-200">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{schemaNotice}</span>
        </div>
      )}

      {/* Master Enable/Disable Banner */}
      <section className="card activity-admin-card">
        <div className="activity-admin-icon">
          <Gamepad2 size={20} />
        </div>
        <div className="activity-admin-copy">
          <h2>Student SAP &amp; Activity Quizzes Tab</h2>
          <p>
            {draftSettings.enabled
              ? "Activities are visible to students and enforce the quiz timer/proctoring rules below."
              : "Activities are hidden from the student portal. Turn this on when you want to release activities."}
          </p>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <button
          className={`button ${draftSettings.enabled ? "" : "primary"} activity-admin-toggle`}
          type="button"
          onClick={() => updateDraft({ enabled: !draftSettings.enabled })}
          disabled={loading || saving}
          aria-pressed={draftSettings.enabled}
        >
          {loading ? (
            <RefreshCw className="spin-icon" size={14} />
          ) : (
            <Power size={14} />
          )}
          {loading ? "Loading…" : draftSettings.enabled ? "Enabled (Click to Disable)" : "Disabled (Click to Enable)"}
        </button>
      </section>

      {/* Detailed Activity Quiz Proctoring & Result Settings */}
      <section className="card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={19} className="mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Quiz Runtime &amp; Proctoring Policy
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Applied automatically to Activity Quiz previews and live student quiz attempts.
              </p>
            </div>
          </div>
          {hasUnsavedChanges ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/60 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-600/40">
              Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-600/40">
              <CheckCircle2 size={12} /> Synced
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="form-field">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} /> Timer (Minutes)
            </span>
            <input
              type="number"
              min={1}
              max={360}
              disabled={loading || saving}
              value={draftSettings.timerMinutes}
              onChange={(e) =>
                updateDraft({
                  timerMinutes: Math.max(1, Math.min(360, Number(e.target.value) || 1)),
                })
              }
            />
          </label>

          <label className="form-field">
            <span>Pass Threshold (%)</span>
            <input
              type="number"
              min={1}
              max={100}
              disabled={loading || saving}
              value={draftSettings.passThreshold}
              onChange={(e) =>
                updateDraft({
                  passThreshold: Math.max(1, Math.min(100, Number(e.target.value) || 50)),
                })
              }
            />
          </label>

          <label className="form-field">
            <span>Max Violations (Tab Limit)</span>
            <input
              type="number"
              min={1}
              max={50}
              disabled={loading || saving || !draftSettings.tabSwitchDetection}
              value={draftSettings.maxViolations}
              onChange={(e) =>
                updateDraft({
                  maxViolations: Math.max(1, Math.min(50, Number(e.target.value) || 3)),
                })
              }
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              disabled={loading || saving}
              checked={Boolean(draftSettings.cameraRequired)}
              onChange={(e) => updateDraft({ cameraRequired: e.target.checked })}
            />
            <div className="text-xs">
              <strong className="flex items-center gap-1.5 text-sm text-slate-900 dark:text-slate-100">
                <Camera size={14} /> cameraRequired
              </strong>
              <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                Requires camera readiness indicator during quiz attempts.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              disabled={loading || saving}
              checked={Boolean(draftSettings.tabSwitchDetection)}
              onChange={(e) => updateDraft({ tabSwitchDetection: e.target.checked })}
            />
            <div className="text-xs">
              <strong className="flex items-center gap-1.5 text-sm text-slate-900 dark:text-slate-100">
                <Monitor size={14} /> tabSwitchDetection
              </strong>
              <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                Tracks tab switches and auto-submits after maxViolations.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              disabled={loading || saving}
              checked={Boolean(draftSettings.showResultsToStudents)}
              onChange={(e) => updateDraft({ showResultsToStudents: e.target.checked })}
            />
            <div className="text-xs">
              <strong className="flex items-center gap-1.5 text-sm text-slate-900 dark:text-slate-100">
                <Eye size={14} /> showResultsToStudents
              </strong>
              <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                Shows server-graded score &amp; answer keys immediately after submission.
              </span>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
          {hasUnsavedChanges && (
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={() => {
                setError("");
                setDraftSettings(savedSettings);
              }}
            >
              <RotateCcw size={14} /> Revert Changes
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={loading || saving || !hasUnsavedChanges}
            onClick={() => persistSettings(draftSettings)}
          >
            <Save size={14} /> {saving ? "Saving Settings…" : "Save Activity Settings"}
          </button>
        </div>
      </section>
    </div>
  );
}
