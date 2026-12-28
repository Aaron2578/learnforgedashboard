import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileJson,
  Gamepad2,
  Monitor,
  Pencil,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import ActivityQuizPreviewRunner from "./ActivityQuizPreviewRunner.jsx";
import {
  DEFAULT_ACTIVITY_SETTINGS,
  getStrictSampleQuizJsonText,
  normalizeActivitySettings,
  serializeQuizToBuilderJson,
  validateActivityQuizJson,
} from "../lib/activityQuizUtils.js";
import { useActivityQuizManagement } from "../lib/activityQuizService.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";
import "./StudentActivity.css";

function formatShortDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function shortQuizId(id) {
  if (!id) return "—";
  return String(id).slice(0, 8).toUpperCase();
}

export default function ActivityQuizManager({
  supabase,
  user,
  canManageAll = false,
  showGlobalSettingsTab = false,
  initialSubTab = "quizzes",
  onToast,
}) {
  const {
    backend,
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
  } = useActivityQuizManagement({ supabase, user });

  useSavingOverlay(saving, "Saving quiz & activity settings…");

  // Unified sub-tab ("quizzes" | "settings") when combined into a single Admin tab
  const [activeSubTab, setActiveSubTab] = useState(
    showGlobalSettingsTab && initialSubTab === "settings" ? "settings" : "quizzes"
  );

  // Activity Settings draft state (synced with savedSettings, detects unsaved edits)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState(savedSettings);
  const [settingsDirty, setSettingsDirty] = useState(false);

  useEffect(() => {
    if (!settingsDirty) {
      setSettingsDraft(savedSettings);
    }
  }, [savedSettings, settingsDirty]);

  // JSON Builder Modal / Drawer state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedQuiz, setSelectedQuiz] = useState(null); // null = new quiz
  const [jsonDraft, setJsonDraft] = useState("");
  const [fileError, setFileError] = useState("");
  const fileInputRef = useRef(null);

  // Preview Runner state
  const [previewQuiz, setPreviewQuiz] = useState(null);

  // Attempts / Results Drawer state
  const [resultsQuiz, setResultsQuiz] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState("");
  const [quizToDelete, setQuizToDelete] = useState(null);

  const validation = useMemo(() => validateActivityQuizJson(jsonDraft), [jsonDraft]);

  function openNewQuizBuilder() {
    setSelectedQuiz(null);
    setJsonDraft("");
    setFileError("");
    setError("");
    setBuilderOpen(true);
  }

  function openEditQuizBuilder(quiz) {
    setSelectedQuiz(quiz);
    setJsonDraft(serializeQuizToBuilderJson(quiz, true));
    setFileError("");
    setError("");
    setBuilderOpen(true);
  }

  function handleJsonFileUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileError("");

    if (!file.name.toLowerCase().endsWith(".json") && file.type && !file.type.includes("json")) {
      setFileError("Select a valid .json file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setJsonDraft(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => {
      setFileError("Could not read the uploaded .json file.");
    };
    reader.readAsText(file);
  }

  async function handleSaveSettingsClick() {
    try {
      const saved = await saveSettings(settingsDraft);
      setSettingsDraft(saved);
      setSettingsDirty(false);
      onToast?.("Activity Settings saved.");
    } catch (err) {
      setError(err.message);
    }
  }

  function updateSettingsField(patch) {
    setSettingsDirty(true);
    setSettingsDraft((prev) => normalizeActivitySettings({ ...prev, ...patch }));
  }

  async function handlePersistQuiz(mode) {
    // Strictly block Save Draft & Publish unless JSON passes validation
    if (!validation.valid || !validation.quiz) {
      setFileError("Resolve all JSON validation errors before saving or publishing.");
      return;
    }
    try {
      const res = await saveQuiz({
        id: selectedQuiz?.id || null,
        existingPublished: Boolean(selectedQuiz?.published),
        quiz: validation.quiz,
        mode,
        settingsSnapshot: normalizeActivitySettings(settingsDraft),
      });
      if (res.savedKind === "staged-draft") {
        onToast?.("Draft saved separately — live published exam remains untouched.");
      } else if (res.savedKind === "published") {
        onToast?.("Activity quiz published to students.");
      } else {
        onToast?.("Activity quiz saved as draft.");
      }
      setBuilderOpen(false);
      setSelectedQuiz(null);
      setJsonDraft("");
      setFileError("");
    } catch {
      // Error surfaced via `error` banner
    }
  }

  async function handleToggleRowPublish(quiz) {
    try {
      const updated = await togglePublish(quiz);
      onToast?.(updated?.published ? `Published "${quiz.title}".` : `Moved "${quiz.title}" to Draft.`);
    } catch {
      // Error surfaced via `error` banner
    }
  }

  async function handleConfirmDeleteQuiz() {
    if (!quizToDelete) return;
    const target = quizToDelete;
    try {
      await deleteQuiz(target.id);
      if (resultsQuiz?.id === target.id) {
        setResultsQuiz(null);
        setAttempts([]);
      }
      if (selectedQuiz?.id === target.id) {
        setBuilderOpen(false);
        setSelectedQuiz(null);
        setJsonDraft("");
      }
      setQuizToDelete(null);
      onToast?.(`Deleted quiz "${target.title}".`);
    } catch {
      setQuizToDelete(null);
      // Error surfaced via `error` banner
    }
  }

  function handlePreviewFromBuilder() {
    if (!validation.valid || !validation.quiz) {
      setFileError("Fix all JSON validation errors before launching Preview Quiz.");
      return;
    }
    setPreviewQuiz({
      title: validation.quiz.title,
      description: validation.quiz.description,
      questions: validation.quiz.questions,
    });
  }

  function handlePreviewFromRow(quiz) {
    const rawFromRow = serializeQuizToBuilderJson(quiz, true);
    const check = validateActivityQuizJson(rawFromRow);
    if (!check.valid || !check.quiz) {
      // Open builder highlighting errors instead of running invalid questions
      openEditQuizBuilder(quiz);
      setFileError("This quiz has schema issues. Fix highlighted fields before previewing.");
      return;
    }
    setPreviewQuiz(check.quiz);
  }

  async function loadQuizResults(quiz) {
    setResultsQuiz(quiz);
    setResultsLoading(true);
    setResultsError("");
    try {
      const rows = await fetchAttempts(quiz.id);
      setAttempts(rows);
    } catch (err) {
      setResultsError(err.message || "Quiz results could not be loaded.");
      setAttempts([]);
    } finally {
      setResultsLoading(false);
    }
  }

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="page-heading flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Admin &amp; trainer tools · {backend === "mongodb-api" ? "MongoDB API" : "Supabase RLS"}</div>
          <h1>{showGlobalSettingsTab ? "Quiz Activity & Settings" : "Activity Quizzes"}</h1>
          <p>
            Author, validate, preview, and publish 3-option activity quizzes, and control student activity access &amp; proctoring policy.
          </p>
        </div>
        <div className="heading-actions flex flex-wrap gap-2">
          <button
            type="button"
            className={`button ${(showGlobalSettingsTab ? activeSubTab === "settings" : settingsOpen) ? "primary" : ""}`}
            onClick={() => {
              if (showGlobalSettingsTab) {
                setActiveSubTab((t) => (t === "settings" ? "quizzes" : "settings"));
              } else {
                setSettingsOpen((v) => !v);
              }
            }}
          >
            <Settings size={14} />
            <span>Activity Settings</span>
            {settingsDirty && <span className="ml-1 h-2 w-2 rounded-full bg-amber-400" />}
          </button>
          <button
            type="button"
            className="button primary"
            onClick={openNewQuizBuilder}
          >
            <Plus size={15} />
            <span>Create / Import JSON Quiz</span>
          </button>
        </div>
      </div>

      {showGlobalSettingsTab && (
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveSubTab("quizzes")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeSubTab === "quizzes"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <BookOpenCheck size={14} />
            <span>Activity Quizzes</span>
            <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
              activeSubTab === "quizzes"
                ? "bg-white/20 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            }`}>
              {quizzes.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("settings")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeSubTab === "settings"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Gamepad2 size={14} />
            <span>Activity Settings</span>
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
              settingsDirty
                ? "bg-amber-400 text-slate-950"
                : activeSubTab === "settings"
                ? "bg-white/20 text-white"
                : settingsDraft.enabled
                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}>
              {settingsDirty ? "Unsaved" : settingsDraft.enabled ? "Enabled" : "Off"}
            </span>
          </button>
        </div>
      )}

      {error && (
        <div className="portal-alert error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      {showGlobalSettingsTab && activeSubTab === "settings" ? (
        <div className="space-y-4">
          {/* Master Enable/Disable Banner */}
          <section className="card activity-admin-card">
            <div className="activity-admin-icon">
              <Gamepad2 size={20} />
            </div>
            <div className="activity-admin-copy">
              <h2>Student SAP &amp; Activity Quizzes Tab</h2>
              <p>
                {settingsDraft.enabled
                  ? "Activities are visible to students and enforce the quiz timer/proctoring rules below."
                  : "Activities are hidden from the student portal. Turn this on when you want to release activities."}
              </p>
            </div>
            <button
              className={`button ${settingsDraft.enabled ? "" : "primary"} activity-admin-toggle`}
              type="button"
              onClick={() => updateSettingsField({ enabled: !settingsDraft.enabled })}
              disabled={loading || saving}
              aria-pressed={Boolean(settingsDraft.enabled)}
            >
              {loading ? <RefreshCw className="spin-icon" size={14} /> : <Power size={14} />}
              {loading
                ? "Loading…"
                : settingsDraft.enabled
                ? "Enabled (Click to Disable)"
                : "Disabled (Click to Enable)"}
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
              {settingsDirty ? (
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
                  value={settingsDraft.timerMinutes}
                  onChange={(e) =>
                    updateSettingsField({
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
                  value={settingsDraft.passThreshold}
                  onChange={(e) =>
                    updateSettingsField({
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
                  disabled={loading || saving || !settingsDraft.tabSwitchDetection}
                  value={settingsDraft.maxViolations}
                  onChange={(e) =>
                    updateSettingsField({
                      maxViolations: Math.max(1, Math.min(50, Number(e.target.value) || 3)),
                    })
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="activity-policy-option flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  disabled={loading || saving}
                  checked={Boolean(settingsDraft.cameraRequired)}
                  onChange={(e) => updateSettingsField({ cameraRequired: e.target.checked })}
                />
                <div className="text-xs">
                  <strong className="flex items-center gap-1.5 text-sm">
                    <Camera size={14} /> cameraRequired
                  </strong>
                  <span className="mt-0.5 block">
                    Requires camera readiness indicator during quiz attempts.
                  </span>
                </div>
              </label>

              <label className="activity-policy-option flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  disabled={loading || saving}
                  checked={Boolean(settingsDraft.tabSwitchDetection)}
                  onChange={(e) => updateSettingsField({ tabSwitchDetection: e.target.checked })}
                />
                <div className="text-xs">
                  <strong className="flex items-center gap-1.5 text-sm">
                    <Monitor size={14} /> tabSwitchDetection
                  </strong>
                  <span className="mt-0.5 block">
                    Tracks tab switches and auto-submits after maxViolations.
                  </span>
                </div>
              </label>

              <label className="activity-policy-option flex items-start gap-3 rounded-xl p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  disabled={loading || saving}
                  checked={Boolean(settingsDraft.showResultsToStudents)}
                  onChange={(e) => updateSettingsField({ showResultsToStudents: e.target.checked })}
                />
                <div className="text-xs">
                  <strong className="flex items-center gap-1.5 text-sm">
                    <Eye size={14} /> showResultsToStudents
                  </strong>
                  <span className="mt-0.5 block">
                    Shows server-graded score &amp; answer keys immediately after submission.
                  </span>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                className="button compact"
                disabled={loading || saving}
                onClick={() => updateSettingsField({ ...DEFAULT_ACTIVITY_SETTINGS })}
              >
                Reset Defaults
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {settingsDirty && (
                  <button
                    type="button"
                    className="button"
                    disabled={saving}
                    onClick={() => {
                      setError("");
                      setSettingsDraft(savedSettings);
                      setSettingsDirty(false);
                    }}
                  >
                    <RotateCcw size={14} /> Revert Changes
                  </button>
                )}
                <button
                  type="button"
                  className="button primary"
                  disabled={loading || saving || !settingsDirty}
                  onClick={handleSaveSettingsClick}
                >
                  <Save size={14} /> {saving ? "Saving Settings…" : "Save Activity Settings"}
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <>
          {/* Synchronized Activity Settings Summary / Drawer */}
          <section className="card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                  <ShieldCheck size={15} className="text-indigo-600 dark:text-indigo-400" />
                  Active Runtime Policy:
                </span>
                {showGlobalSettingsTab && (
                  <span className="proctor-spec-chip">
                    <Power size={12} /> {settingsDraft.enabled ? "Student Tab Enabled" : "Student Tab Hidden"}
                  </span>
                )}
                <span className="proctor-spec-chip">
                  <Clock size={12} /> {settingsDraft.timerMinutes}m Timer
                </span>
                <span className="proctor-spec-chip">
                  Pass: {settingsDraft.passThreshold}%
                </span>
                <span className="proctor-spec-chip">
                  <Camera size={12} /> {settingsDraft.cameraRequired ? "Camera Required" : "Camera Off"}
                </span>
                <span className="proctor-spec-chip">
                  <Monitor size={12} />{" "}
                  {settingsDraft.tabSwitchDetection
                    ? `Tab Limit: ${settingsDraft.maxViolations}`
                    : "Tab Tracking Off"}
                </span>
                <span className="proctor-spec-chip">
                  <Eye size={12} />{" "}
                  {settingsDraft.showResultsToStudents ? "Results Visible" : "Results Hidden"}
                </span>
              </div>

              <button
                type="button"
                className="button compact"
                onClick={() => {
                  if (showGlobalSettingsTab) setActiveSubTab("settings");
                  else setSettingsOpen((v) => !v);
                }}
              >
                {showGlobalSettingsTab ? "Configure Settings" : settingsOpen ? "Hide Settings" : "Configure Settings"}
              </button>
            </div>

            {!showGlobalSettingsTab && settingsOpen && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="form-field">
                <span>Timer (Minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={360}
                  value={settingsDraft.timerMinutes}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({
                      ...prev,
                      timerMinutes: Math.max(1, Math.min(360, Number(e.target.value) || 1)),
                    }));
                  }}
                />
              </label>

              <label className="form-field">
                <span>Pass Threshold (%)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={settingsDraft.passThreshold}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({
                      ...prev,
                      passThreshold: Math.max(1, Math.min(100, Number(e.target.value) || 50)),
                    }));
                  }}
                />
              </label>

              <label className="form-field">
                <span>Max Violations</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={!settingsDraft.tabSwitchDetection}
                  value={settingsDraft.maxViolations}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({
                      ...prev,
                      maxViolations: Math.max(1, Math.min(50, Number(e.target.value) || 3)),
                    }));
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsDraft.cameraRequired)}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({ ...prev, cameraRequired: e.target.checked }));
                  }}
                />
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  cameraRequired
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsDraft.tabSwitchDetection)}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({ ...prev, tabSwitchDetection: e.target.checked }));
                  }}
                />
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  tabSwitchDetection
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsDraft.showResultsToStudents)}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setSettingsDraft((prev) => ({
                      ...prev,
                      showResultsToStudents: e.target.checked,
                    }));
                  }}
                />
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  showResultsToStudents
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {settingsDirty && (
                <button
                  type="button"
                  className="button compact"
                  onClick={() => {
                    setSettingsDraft(savedSettings);
                    setSettingsDirty(false);
                  }}
                >
                  Discard
                </button>
              )}
              <button
                type="button"
                className="button primary compact"
                disabled={saving || !settingsDirty}
                onClick={handleSaveSettingsClick}
              >
                <Save size={13} /> {saving ? "Saving…" : "Save Activity Settings"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Activity Quizzes Structured Table (Desktop) + Cards (Mobile) */}
      <section className="card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpenCheck size={19} className="text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Activity Quizzes ({quizzes.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drafts stay hidden from students. Publishing pushes the validated quiz live without risking broken JSON.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="button compact"
            disabled={loading}
            onClick={refresh}
          >
            <RefreshCw size={13} className={loading ? "spin-icon" : ""} /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="portal-loading">Loading activity quizzes…</div>
        ) : quizzes.length === 0 ? (
          <div className="portal-empty compact">
            <BookOpenCheck size={20} />
            <strong>No activity quizzes yet</strong>
            <span>Click Create / Import JSON Quiz to author and validate your first quiz.</span>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="requests-table w-full">
                <thead>
                  <tr>
                    <th>QUIZ ID</th>
                    <th>TITLE</th>
                    <th>STATUS</th>
                    <th>QUESTIONS</th>
                    <th>UPDATED AT</th>
                    <th style={{ textAlign: "right" }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {quizzes.map((quiz) => {
                    const canManage = canManageAll || quiz.created_by === user?.id;
                    return (
                      <tr key={quiz.id}>
                        <td>
                          <span className="cred-id-pill font-mono text-xs" title={quiz.id}>
                            {shortQuizId(quiz.id)}
                          </span>
                        </td>
                        <td>
                          <strong className="block text-sm text-slate-900 dark:text-slate-100">
                            {quiz.title}
                          </strong>
                          <small className="block text-xs text-slate-500 dark:text-slate-400 max-w-md truncate">
                            {quiz.description || "No description"}
                          </small>
                          {quiz.hasUnpublishedDraft && (
                            <span className="mt-1 inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 dark:text-amber-300">
                              Staged draft edits ({quiz.draftQuestionsCount} q) · Live untouched
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`activity-status ${quiz.status}`}>
                            {quiz.published ? "Published" : "Draft"}
                          </span>
                        </td>
                        <td className="font-semibold text-sm">
                          {quiz.questionsCount}
                        </td>
                        <td className="text-xs text-slate-500 dark:text-slate-400">
                          {formatShortDate(quiz.updated_at || quiz.created_at)}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              className="button compact"
                              onClick={() => handlePreviewFromRow(quiz)}
                              title="Run Preview Quiz with active Activity Settings"
                            >
                              <Play size={12} /> Preview Quiz
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  className="button compact"
                                  onClick={() => openEditQuizBuilder(quiz)}
                                  disabled={saving}
                                >
                                  <Pencil size={12} /> Edit JSON
                                </button>
                                <button
                                  type="button"
                                  className="button compact"
                                  onClick={() => loadQuizResults(quiz)}
                                  disabled={resultsLoading}
                                >
                                  <Eye size={12} /> Scores
                                </button>
                                <button
                                  type="button"
                                  className={`button compact ${quiz.published && !quiz.hasUnpublishedDraft ? "" : "primary"}`}
                                  onClick={() => handleToggleRowPublish(quiz)}
                                  disabled={saving}
                                >
                                  {quiz.published && !quiz.hasUnpublishedDraft ? (
                                    <>
                                      <EyeOff size={12} /> Unpublish
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 size={12} />{" "}
                                      {quiz.hasUnpublishedDraft ? "Publish Draft" : "Publish"}
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="button compact activity-delete-btn"
                                  onClick={() => setQuizToDelete(quiz)}
                                  disabled={saving}
                                  title="Delete quiz permanently"
                                >
                                  <Trash2 size={12} /> Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="grid gap-3 md:hidden">
              {quizzes.map((quiz) => {
                const canManage = canManageAll || quiz.created_by === user?.id;
                return (
                  <article
                    key={`mob-${quiz.id}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="cred-id-pill font-mono text-[10px]">
                          ID: {shortQuizId(quiz.id)}
                        </span>
                        <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                          {quiz.title}
                        </h3>
                      </div>
                      <span className={`activity-status ${quiz.status}`}>
                        {quiz.published ? "Published" : "Draft"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {quiz.questionsCount} questions · Updated{" "}
                      {formatShortDate(quiz.updated_at || quiz.created_at)}
                    </div>
                    {quiz.hasUnpublishedDraft && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-600/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                        Staged draft edits pending publish ({quiz.draftQuestionsCount} q)
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        className="button compact justify-center"
                        onClick={() => handlePreviewFromRow(quiz)}
                      >
                        <Play size={12} /> Preview Quiz
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            className="button compact justify-center"
                            onClick={() => openEditQuizBuilder(quiz)}
                          >
                            <Pencil size={12} /> Edit JSON
                          </button>
                          <button
                            type="button"
                            className="button compact justify-center"
                            onClick={() => loadQuizResults(quiz)}
                          >
                            <Eye size={12} /> Scores
                          </button>
                          <button
                            type="button"
                            className={`button compact justify-center ${quiz.published && !quiz.hasUnpublishedDraft ? "" : "primary"}`}
                            onClick={() => handleToggleRowPublish(quiz)}
                            disabled={saving}
                          >
                            {quiz.published && !quiz.hasUnpublishedDraft ? "Unpublish" : "Publish"}
                          </button>
                          <button
                            type="button"
                            className="button compact justify-center col-span-2 activity-delete-btn"
                            onClick={() => setQuizToDelete(quiz)}
                            disabled={saving}
                          >
                            <Trash2 size={12} /> Delete Quiz
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Scores Drawer / Card */}
      {resultsQuiz && (
        <section className="card activity-results-card">
          <div className="activity-results-heading">
            <div>
              <h2>Student scores: {resultsQuiz.title}</h2>
              <p>Most recent 100 server-graded attempts.</p>
            </div>
            <div className="activity-results-controls">
              <button
                className="button compact"
                type="button"
                onClick={() => loadQuizResults(resultsQuiz)}
                disabled={resultsLoading}
              >
                <RefreshCw className={resultsLoading ? "spin-icon" : ""} size={14} /> Refresh
              </button>
              <button
                className="icon-button"
                type="button"
                onClick={() => setResultsQuiz(null)}
                aria-label="Close quiz scores"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          {resultsError && (
            <div className="form-error" role="alert">
              {resultsError}
            </div>
          )}
          {resultsLoading ? (
            <div className="portal-loading">Loading quiz scores…</div>
          ) : attempts.length ? (
            <div className="activity-results-list">
              {attempts.map((attempt) => {
                const percentage =
                  attempt.percentage !== undefined && attempt.percentage !== null
                    ? Math.round(Number(attempt.percentage))
                    : Math.round((attempt.score / Math.max(1, attempt.total_questions)) * 100);
                return (
                  <article className="activity-result-row" key={attempt.id}>
                    <div>
                      <strong>{attempt.student_name || "Student"}</strong>
                      {attempt.tab_switch_count > 0 && (
                        <small className="ml-2 text-amber-600 dark:text-amber-300">
                          · {attempt.tab_switch_count} tab switches
                        </small>
                      )}
                    </div>
                    <span>
                      {attempt.score} / {attempt.total_questions} ({percentage}%)
                    </span>
                    <time dateTime={attempt.completed_at}>
                      {formatShortDate(attempt.completed_at)}
                    </time>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty compact">
              <BookOpenCheck size={18} />
              <span>No student attempts recorded for this quiz yet.</span>
            </div>
          )}
        </section>
      )}
        </>
      )}

      {/* Paste / Upload JSON Quiz Builder Modal */}
      {builderOpen && (
        <div
          className="fixed inset-0 z-[1040] flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="JSON Quiz Builder & Strict Validator"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setBuilderOpen(false);
          }}
        >
          <div className="modal w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-4">
              <div className="flex items-start gap-2.5">
                <FileJson size={20} className="mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                    {selectedQuiz
                      ? `Edit Activity Quiz · ${selectedQuiz.title}`
                      : "Create Activity Quiz (JSON Builder)"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Required schema: root <code>title</code> + <code>questions</code> (1–50 items), each with unique <code>id</code>, <code>question</code>, exact 3 trimmed <code>options</code>, and <code>correctIndex</code> (0–2) or <code>correctAnswer</code>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={saving}
                onClick={() => setBuilderOpen(false)}
                aria-label="Close JSON builder"
              >
                <X size={16} />
              </button>
            </div>

            {selectedQuiz?.published && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-950/35 px-3.5 py-2.5 text-xs text-indigo-900 dark:text-indigo-200">
                <strong>Safe Draft Separation:</strong> This quiz is currently <strong>Published</strong>. Saving as <strong>Draft</strong> stores edits safely without overwriting the live exam until you click <strong>Publish</strong>.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="button compact"
                  onClick={() => {
                    setFileError("");
                    setJsonDraft(getStrictSampleQuizJsonText());
                  }}
                >
                  <Sparkles size={13} /> Load Valid Example JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleJsonFileUpload}
                />
                <button
                  type="button"
                  className="button compact"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} /> Upload .json File
                </button>
              </div>

              {validation.valid && (
                <button
                  type="button"
                  className="button compact"
                  onClick={handlePreviewFromBuilder}
                >
                  <Play size={13} /> Preview Quiz
                </button>
              )}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Quiz JSON Payload *
              </span>
              <textarea
                rows={13}
                spellCheck={false}
                value={jsonDraft}
                onChange={(e) => {
                  setFileError("");
                  setJsonDraft(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                placeholder={getStrictSampleQuizJsonText()}
              />
            </label>

            {fileError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
                <AlertTriangle size={15} className="shrink-0" />
                <span>{fileError}</span>
              </div>
            )}

            {/* Strict Field-Level & Line-Level Validation Feedback */}
            {validation.valid ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-950/35 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <CheckCircle2 size={15} />
                    Valid Quiz JSON: &ldquo;{validation.quiz.title}&rdquo; ·{" "}
                    {validation.quiz.questions.length} question(s)
                  </span>
                  <span className="font-semibold">Ready to Save Draft, Preview, or Publish</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-rose-300 bg-rose-50/80 dark:border-rose-500/40 dark:bg-rose-950/35 p-3.5 text-xs text-rose-900 dark:text-rose-200 space-y-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle size={15} />
                  <span>
                    Validation Failed ({validation.errors.length} issue
                    {validation.errors.length === 1 ? "" : "s"}) — Save &amp; Publish blocked
                  </span>
                </div>
                <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {validation.errors.map((err, idx) => (
                    <li
                      key={`${err.field}-${idx}`}
                      className="flex flex-wrap items-center gap-2 rounded-lg bg-white/80 dark:bg-slate-900/80 px-2.5 py-1.5 border border-rose-200 dark:border-rose-500/30"
                    >
                      {err.line && (
                        <span className="rounded bg-rose-100 dark:bg-rose-900/70 px-1.5 py-0.5 font-mono text-[10.5px] font-bold">
                          Line {err.line}
                        </span>
                      )}
                      {err.questionIndex !== null && (
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
                          Q#{err.questionIndex + 1}
                          {err.questionId ? ` (${err.questionId})` : ""}
                        </span>
                      )}
                      <span className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 font-mono text-[10.5px]">
                        {err.field}
                      </span>
                      <span className="flex-1">{err.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={() => setBuilderOpen(false)}
              >
                Cancel
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="button"
                  disabled={!validation.valid || saving}
                  onClick={handlePreviewFromBuilder}
                >
                  <Play size={14} /> Preview Quiz
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={!validation.valid || saving}
                  onClick={() => handlePersistQuiz("draft")}
                >
                  <Save size={14} /> {saving ? "Saving…" : "Save Draft"}
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={!validation.valid || saving}
                  onClick={() => handlePersistQuiz("publish")}
                >
                  <CheckCircle2 size={14} /> {saving ? "Publishing…" : "Publish"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Preview Quiz Runner Modal */}
      {previewQuiz && (
        <ActivityQuizPreviewRunner
          quiz={previewQuiz}
          settings={settingsDraft}
          onClose={() => setPreviewQuiz(null)}
        />
      )}

      {/* Delete Quiz Confirmation Modal */}
      {quizToDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Delete quiz confirmation">
          <div className="modal w-full max-w-md space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 p-2 text-rose-600 dark:text-rose-400">
                  <Trash2 size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Delete Activity Quiz?
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Are you sure you want to permanently delete{" "}
                    <strong className="text-slate-900 dark:text-white">&ldquo;{quizToDelete.title}&rdquo;</strong>?
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={saving}
                onClick={() => setQuizToDelete(null)}
                aria-label="Cancel delete"
              >
                <X size={15} />
              </button>
            </div>

            <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50/80 dark:bg-rose-950/35 px-3 py-2.5 text-xs text-rose-900 dark:text-rose-200">
              This action removes the quiz ({quizToDelete.questionsCount} questions) and all associated student attempt scores. It cannot be undone.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                className="button compact"
                disabled={saving}
                onClick={() => setQuizToDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button compact danger"
                disabled={saving}
                onClick={handleConfirmDeleteQuiz}
              >
                <Trash2 size={13} /> {saving ? "Deleting…" : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
