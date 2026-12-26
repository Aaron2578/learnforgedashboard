import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Monitor,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { normalizeActivitySettings } from "../lib/activityQuizUtils.js";

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function ActivityQuizPreviewRunner({
  quiz,
  settings,
  onClose,
}) {
  const activeSettings = useMemo(() => normalizeActivitySettings(settings), [settings]);
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  const totalSeconds = activeSettings.timerMinutes * 60;

  const [previewShowResultsOverride, setPreviewShowResultsOverride] = useState(
    activeSettings.showResultsToStudents
  );
  const [stage, setStage] = useState("running"); // "running" | "finished"
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [remainingSeconds, setRemainingSeconds] = useState(totalSeconds);
  const [violations, setViolations] = useState(0);
  const [submissionReason, setSubmissionReason] = useState("manual");
  const [warningMessage, setWarningMessage] = useState("");
  const [cameraStatus, setCameraStatus] = useState(
    activeSettings.cameraRequired ? "checking" : "not_required"
  );
  const [camStream, setCamStream] = useState(null);
  const videoRef = useRef(null);
  const violationsRef = useRef(0);
  const lastViolationAtRef = useRef(0);

  useEffect(() => {
    setPreviewShowResultsOverride(activeSettings.showResultsToStudents);
  }, [activeSettings.showResultsToStudents]);

  const finishPreview = useCallback((reason = "manual") => {
    setSubmissionReason(reason);
    setStage("finished");
  }, []);

  // Live countdown timer
  useEffect(() => {
    if (stage !== "running") return undefined;
    const interval = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          finishPreview("timer_expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stage, finishPreview]);

  // Camera status indicator (tries webcam when cameraRequired; falls back gracefully in preview)
  useEffect(() => {
    let mounted = true;
    let streamObj = null;

    if (!activeSettings.cameraRequired || stage !== "running") {
      setCameraStatus(activeSettings.cameraRequired ? "stopped" : "not_required");
      return undefined;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("simulated_active");
      return undefined;
    }

    setCameraStatus("checking");
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamObj = stream;
        setCamStream(stream);
        setCameraStatus("active");
      })
      .catch(() => {
        if (!mounted) return;
        setCameraStatus("permission_denied");
      });

    return () => {
      mounted = false;
      if (streamObj) {
        streamObj.getTracks().forEach((t) => t.stop());
      }
      setCamStream(null);
    };
  }, [activeSettings.cameraRequired, stage]);

  useEffect(() => {
    if (videoRef.current && camStream) {
      videoRef.current.srcObject = camStream;
      videoRef.current.play?.().catch(() => {});
    }
  }, [camStream]);

  // Live tab-switch warning counter
  const triggerTabViolation = useCallback(() => {
    if (stage !== "running" || !activeSettings.tabSwitchDetection) return;
    const now = Date.now();
    if (now - lastViolationAtRef.current < 800) return;
    lastViolationAtRef.current = now;

    const next = violationsRef.current + 1;
    violationsRef.current = next;
    setViolations(next);

    if (next >= activeSettings.maxViolations) {
      setWarningMessage(
        `Tab-switch violation ${next}/${activeSettings.maxViolations} recorded — auto-submitting preview.`
      );
      finishPreview("violation_limit_exceeded");
    } else {
      setWarningMessage(
        `Tab switch / window blur detected! Warning ${next} of ${activeSettings.maxViolations}.`
      );
    }
  }, [stage, activeSettings.tabSwitchDetection, activeSettings.maxViolations, finishPreview]);

  useEffect(() => {
    if (stage !== "running" || !activeSettings.tabSwitchDetection) return undefined;
    const onVisibility = () => {
      if (document.hidden) triggerTabViolation();
    };
    const onBlur = () => {
      triggerTabViolation();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
    };
  }, [stage, activeSettings.tabSwitchDetection, triggerTabViolation]);

  function resetRunner() {
    violationsRef.current = 0;
    setViolations(0);
    setAnswers({});
    setCurrentIndex(0);
    setRemainingSeconds(totalSeconds);
    setSubmissionReason("manual");
    setWarningMessage("");
    setStage("running");
  }

  const scoreSummary = useMemo(() => {
    let correct = 0;
    const breakdown = questions.map((q, idx) => {
      const qKey = q.id || String(idx);
      const selectedIdx = answers[qKey];
      const correctIdx = Number.isInteger(q.correctIndex)
        ? q.correctIndex
        : Number.isInteger(q.answer)
        ? q.answer
        : 0;
      const isCorrect = selectedIdx === correctIdx;
      if (isCorrect) correct += 1;
      return {
        id: qKey,
        question: q.question || q.prompt,
        options: q.options || [],
        selectedIdx,
        correctIdx,
        isCorrect,
      };
    });
    const total = Math.max(1, questions.length);
    const pct = Math.round((correct / total) * 100);
    return {
      correct,
      total: questions.length,
      pct,
      passed: pct >= activeSettings.passThreshold,
      breakdown,
    };
  }, [questions, answers, activeSettings.passThreshold]);

  const currentQuestion = questions[currentIndex] || null;
  const currentKey = currentQuestion?.id || String(currentIndex);
  const answeredCount = Object.keys(answers).length;
  const isUrgentTime = remainingSeconds <= 60;

  return (
    <div
      className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview Quiz: ${quiz?.title || "Activity Quiz"}`}
    >
      <div className="modal w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-700">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/50">
              <Play size={11} /> Live Preview Runner
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {quiz?.title || "Untitled Quiz"}
            </h2>
            {quiz?.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{quiz.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="button compact"
              onClick={() => setPreviewShowResultsOverride((v) => !v)}
              title="Toggle result visibility preview"
            >
              {previewShowResultsOverride ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>
                Results:{" "}
                {previewShowResultsOverride ? "Visible to Students" : "Hidden from Students"}
              </span>
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Close preview runner"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Live Telemetry & Runtime Indicators */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Countdown Timer */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
              isUrgentTime
                ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} /> Countdown Timer
            </span>
            <strong className="font-mono text-sm">
              {formatClock(remainingSeconds)}
            </strong>
          </div>

          {/* Tab-Switch Warning Counter */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
              !activeSettings.tabSwitchDetection
                ? "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                : violations > 0
                ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Monitor size={14} /> Tab Warnings
            </span>
            <div className="flex items-center gap-2">
              <strong>
                {activeSettings.tabSwitchDetection
                  ? `${violations} / ${activeSettings.maxViolations}`
                  : "Tracking Off"}
              </strong>
              {stage === "running" && activeSettings.tabSwitchDetection && (
                <button
                  type="button"
                  onClick={triggerTabViolation}
                  className="rounded border border-current/25 px-1.5 py-0.5 text-[10px] font-bold hover:opacity-80"
                  title="Simulate a student switching browser tabs"
                >
                  +Test
                </button>
              )}
            </div>
          </div>

          {/* Camera Status Indicator */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
              !activeSettings.cameraRequired
                ? "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                : cameraStatus === "active"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200"
                : cameraStatus === "permission_denied"
                ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-200"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {activeSettings.cameraRequired && cameraStatus !== "permission_denied" ? (
                <Camera size={14} />
              ) : (
                <CameraOff size={14} />
              )}
              Camera
            </span>
            <strong>
              {!activeSettings.cameraRequired
                ? "Optional / Off"
                : cameraStatus === "active"
                ? "Live Active"
                : cameraStatus === "permission_denied"
                ? "Blocked / Preview OK"
                : cameraStatus === "checking"
                ? "Initializing…"
                : "Required"}
            </strong>
          </div>
        </div>

        {warningMessage && stage === "running" && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <ShieldAlert size={15} className="shrink-0" />
            <span>{warningMessage}</span>
          </div>
        )}

        {activeSettings.cameraRequired && camStream && stage === "running" && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-2.5">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-14 w-20 rounded-lg bg-slate-900 object-cover -scale-x-100"
            />
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <strong className="block text-slate-900 dark:text-slate-100">
                Webcam Proctor Indicator Active
              </strong>
              Students see a live webcam monitor indicator while taking this quiz.
            </div>
          </div>
        )}

        {stage === "running" && currentQuestion ? (
          <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                Question {currentIndex + 1} of {questions.length} · ID: {currentQuestion.id}
              </span>
              <span>
                Answered: {answeredCount}/{questions.length} · Pass Target: {activeSettings.passThreshold}%
              </span>
            </div>

            <h3 className="mt-3 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {currentQuestion.question || currentQuestion.prompt}
            </h3>

            <div className="mt-4 grid gap-2.5">
              {(currentQuestion.options || []).map((opt, optIdx) => {
                const selected = answers[currentKey] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({
                        ...prev,
                        [currentKey]: optIdx,
                      }))
                    }
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-50 text-indigo-950 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-100"
                        : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500/60"
                    }`}
                  >
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${
                        selected
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span className="flex-1">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-700">
              <div className="flex gap-2">
                <button
                  type="button"
                  className="button compact"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="button compact"
                  disabled={currentIndex >= questions.length - 1}
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next Question
                </button>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={() => finishPreview("manual")}
              >
                <CheckCircle2 size={14} /> Finish &amp; Submit Preview
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {previewShowResultsOverride ? (
                    scoreSummary.passed ? (
                      <ShieldCheck size={22} className="text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle size={22} className="text-amber-600 dark:text-amber-400" />
                    )
                  ) : (
                    <EyeOff size={22} className="text-indigo-600 dark:text-indigo-400" />
                  )}
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {previewShowResultsOverride
                        ? `Preview Score: ${scoreSummary.correct} / ${scoreSummary.total} (${scoreSummary.pct}%) — ${
                            scoreSummary.passed ? "PASSED" : "BELOW PASS THRESHOLD"
                          }`
                        : "Results Hidden from Students (Preview Simulation)"}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Submitted via:{" "}
                      {submissionReason === "timer_expired"
                        ? "Countdown Timer Expired"
                        : submissionReason === "violation_limit_exceeded"
                        ? "Max Tab Violations Reached"
                        : "Manual Submit"}{" "}
                      · Warnings: {violations}/{activeSettings.maxViolations} · Pass Threshold:{" "}
                      {activeSettings.passThreshold}%
                    </p>
                  </div>
                </div>
                <button type="button" className="button compact" onClick={resetRunner}>
                  <RotateCcw size={13} /> Restart Preview
                </button>
              </div>
            </div>

            {previewShowResultsOverride ? (
              <div className="space-y-2.5">
                {scoreSummary.breakdown.map((item, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`rounded-xl border p-3.5 text-xs ${
                      item.isCorrect
                        ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-950/30"
                        : "border-rose-200 bg-rose-50/70 dark:border-rose-500/35 dark:bg-rose-950/30"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-sm text-slate-900 dark:text-slate-100">
                        Q{idx + 1} ({item.id}): {item.question}
                      </strong>
                      <span className="inline-flex shrink-0 items-center gap-1 font-bold">
                        {item.isCorrect ? (
                          <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle size={14} className="text-rose-600 dark:text-rose-400" />
                        )}
                        {item.isCorrect ? "Correct" : "Incorrect"}
                      </span>
                    </div>
                    <div className="mt-1.5 text-slate-600 dark:text-slate-300">
                      Selected:{" "}
                      <strong>
                        {item.selectedIdx !== undefined
                          ? item.options[item.selectedIdx]
                          : "Unanswered"}
                      </strong>{" "}
                      · Correct Answer: <strong>{item.options[item.correctIdx]}</strong>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-600 dark:text-slate-300">
                When <strong>showResultsToStudents</strong> is OFF, students only see confirmation that their attempt was recorded server-side without revealing marks or answer keys. Toggle{" "}
                <strong>Results</strong> above to inspect answer breakdown in Admin Preview.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
