import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  EyeOff,
  Gamepad2,
  Monitor,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_ACTIVITY_SETTINGS,
  normalizeActivitySettings,
  stripAnswerKeysFromQuestions,
} from "../lib/activityQuizUtils.js";
import "./StudentActivity.css";

const ACTIVITIES = [
  {
    id: "transaction-codes",
    title: "T-code Match",
    description: "Match common SAP tasks with their transaction codes.",
    questions: [
      { prompt: "Which transaction creates a purchase order?", options: ["ME21N", "MM03", "FB03"], answer: 0 },
      { prompt: "Which transaction displays a material?", options: ["VA01", "MM03", "FB60"], answer: 1 },
      { prompt: "Which transaction creates a sales order?", options: ["ME23N", "FB03", "VA01"], answer: 2 },
      { prompt: "Which transaction posts an incoming vendor invoice?", options: ["MM03", "FB60", "VA01"], answer: 1 },
      { prompt: "Which transaction is commonly used to post a goods movement?", options: ["MIGO", "VF01", "FB03"], answer: 0 },
      { prompt: "Which transaction displays a purchase order?", options: ["ME21N", "MM03", "ME23N"], answer: 2 },
      { prompt: "Which transaction displays an accounting document?", options: ["VA01", "FB03", "ME21N"], answer: 1 },
      { prompt: "Which transaction is used for logistics invoice verification?", options: ["MM03", "MIRO", "VA01"], answer: 1 },
    ],
  },
  {
    id: "process-flow",
    title: "Process Flow Quest",
    description: "Choose the next step in a familiar SAP business process.",
    questions: [
      { prompt: "In Procure-to-Pay, what normally follows a purchase requisition?", options: ["Create a purchase order", "Post the customer payment", "Create a sales delivery"], answer: 0 },
      { prompt: "After goods receipt in Procure-to-Pay, what is commonly checked next?", options: ["Sales order", "Supplier invoice", "Material forecast"], answer: 1 },
      { prompt: "In Order-to-Cash, what normally follows delivery of goods?", options: ["Customer billing", "Purchase requisition", "Vendor payment"], answer: 0 },
      { prompt: "What is usually the final financial step in Order-to-Cash?", options: ["Create a material", "Record customer payment", "Create a purchase order"], answer: 1 },
      { prompt: "In Procure-to-Pay, what document typically authorizes the supplier to provide goods?", options: ["Customer invoice", "Purchase order", "Production order"], answer: 1 },
      { prompt: "What usually happens after a supplier invoice is verified and posted?", options: ["A sales delivery is created", "A new material is automatically created", "It can be paid according to payment terms"], answer: 2 },
      { prompt: "In Order-to-Cash, which step usually starts the process?", options: ["Pay a supplier", "Post a goods receipt", "Create a sales order"], answer: 2 },
      { prompt: "Before a customer invoice can be collected, what normally needs to happen?", options: ["A purchase requisition is approved", "A supplier payment is posted", "The invoice is issued to the customer"], answer: 2 },
    ],
  },
  {
    id: "data-detective",
    title: "Data Detective",
    description: "Spot the data-quality problem before it causes trouble.",
    questions: [
      { prompt: "Two vendor records have the same tax ID but different names. What should you do first?", options: ["Delete both records", "Check for a duplicate and verify the source", "Use either record without checking"], answer: 1 },
      { prompt: "A purchase order has a blank delivery date. What is the clearest issue?", options: ["The vendor has been paid", "Missing required business data", "The material description is too long"], answer: 1 },
      { prompt: "A spreadsheet lists the same invoice number twice for one vendor. What should you investigate?", options: ["Incorrect sales order", "Possible duplicate invoice", "Missing material group"], answer: 1 },
      { prompt: "A material row has no unit of measure. Which check is most useful?", options: ["Guess based on the material name", "Remove the material", "Confirm the correct unit with the source record"], answer: 2 },
      { prompt: "A customer record is missing its country. What should you do before using it for an order?", options: ["Assume it matches the last customer", "Confirm and complete the country from a trusted source", "Enter any country to continue"], answer: 1 },
      { prompt: "A delivery quantity is greater than the quantity on the order. What should you check?", options: ["Whether the vendor tax ID is unique", "Whether the material has a long description", "Whether the difference is valid and approved"], answer: 2 },
      { prompt: "A date appears as 03/04/2026 in a file with no date-format note. What is the risk?", options: ["The day and month may be ambiguous", "The date is always invalid", "The value must be a transaction code"], answer: 0 },
      { prompt: "A bank account number has spaces and dashes in one record but not another. What is a good first step?", options: ["Merge the records immediately", "Normalize the format and verify both records", "Delete the punctuation without checking"], answer: 1 },
    ],
  },
  {
    id: "abap-logic",
    title: "ABAP Logic Sprint",
    description: "Practice reading simple ABAP logic without a live SAP system.",
    questions: [
      { prompt: "What does `LOOP AT lt_items INTO DATA(ls_item)` do?", options: ["Visits each row in the internal table", "Deletes the whole table", "Creates a database table"], answer: 0 },
      { prompt: "Which statement skips to the next loop iteration?", options: ["COMMIT WORK", "CONTINUE", "SELECT SINGLE"], answer: 1 },
      { prompt: "What does `sy-subrc = 0` commonly indicate after a successful operation?", options: ["The program ended", "The operation succeeded", "The internal table is empty"], answer: 1 },
      { prompt: "Which statement reads data from a database table?", options: ["WRITE", "CLEAR", "SELECT"], answer: 2 },
      { prompt: "What does `CLEAR lv_count` do?", options: ["Deletes the database table", "Sets the variable to its initial value", "Starts a new loop"], answer: 1 },
      { prompt: "Which statement adds a row to the end of a standard internal table?", options: ["DELETE DATABASE", "APPEND", "COMMIT WORK"], answer: 1 },
      { prompt: "What is `IF ... ENDIF` used for?", options: ["Reading every database row", "Declaring a database connection", "Running code only when a condition is met"], answer: 2 },
      { prompt: "In classic ABAP list processing, what does `WRITE` do?", options: ["Changes a purchase order", "Clears an internal table", "Outputs a value to a list"], answer: 2 },
    ],
  },
  {
    id: "module-match",
    title: "SAP Module Match",
    description: "Match a business task to the SAP module that supports it.",
    questions: [
      { prompt: "Which module focuses on financial accounting and external reporting?", options: ["FI", "MM", "PP"], answer: 0 },
      { prompt: "Which module supports purchasing and inventory management?", options: ["SD", "MM", "HCM"], answer: 1 },
      { prompt: "Which module handles sales orders and customer deliveries?", options: ["QM", "PP", "SD"], answer: 2 },
      { prompt: "Which module supports production planning?", options: ["PP", "FI", "HCM"], answer: 0 },
      { prompt: "Which module is focused on management accounting and cost control?", options: ["MM", "CO", "SD"], answer: 1 },
      { prompt: "Which module is used for human resources and personnel processes?", options: ["FI", "QM", "HCM"], answer: 2 },
      { prompt: "Which module supports quality inspections and quality processes?", options: ["CO", "SD", "QM"], answer: 2 },
      { prompt: "Which module supports maintenance of equipment and technical assets?", options: ["PP", "PM", "FI"], answer: 1 },
    ],
  },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function normalizeCustomPublicQuiz(quiz) {
  if (!quiz || typeof quiz.id !== "string" || !quiz.title?.trim() || !Array.isArray(quiz.questions) || !quiz.questions.length) {
    return null;
  }
  const strippedQuestions = stripAnswerKeysFromQuestions(quiz.questions);
  const validQuestions = strippedQuestions.every(
    (q) => q.question.trim() && Array.isArray(q.options) && q.options.length >= 2 && q.options.every((o) => o.trim())
  );
  if (!validQuestions) return null;

  return {
    id: `custom-${quiz.id}`,
    quizId: quiz.id,
    title: quiz.title,
    description: quiz.description || "A quiz created by your admin or trainer.",
    settings: quiz.settings || null,
    questions: strippedQuestions,
  };
}

export default function StudentActivityView({ supabase, user, canRecordAttempts = false }) {
  const [customActivities, setCustomActivities] = useState([]);
  const [globalSettings, setGlobalSettings] = useState(DEFAULT_ACTIVITY_SETTINGS);
  const [customQuizError, setCustomQuizError] = useState("");
  const [activity, setActivity] = useState(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [answersMap, setAnswersMap] = useState({});
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  // Server-graded submission state for custom quizzes
  const [attemptStatus, setAttemptStatus] = useState("idle");
  const [attemptError, setAttemptError] = useState("");
  const [serverResult, setServerResult] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [tabViolations, setTabViolations] = useState(0);
  const [cameraStatus, setCameraStatus] = useState("Not Required");

  const attemptInFlightRef = useRef(false);
  const attemptSavedRef = useRef(false);
  const startedAtRef = useRef(Date.now());
  const answersMapRef = useRef({});
  const tabViolationsRef = useRef(0);
  const lastViolationAtRef = useRef(0);

  const activeSettings = useMemo(
    () => normalizeActivitySettings(activity?.settings || globalSettings, globalSettings.enabled),
    [activity, globalSettings]
  );

  useEffect(() => {
    let active = true;
    setCustomQuizError("");
    if (!supabase) {
      setCustomQuizError("Custom quizzes are unavailable because the portal database connection is missing.");
      return () => {
        active = false;
      };
    }

    async function loadPublicQuizzesAndSettings() {
      try {
        const [settingsRes, publicViewRes] = await Promise.all([
          supabase
            .from("campus_theme_settings")
            .select("student_activity_enabled, activity_settings")
            .eq("id", 1)
            .single()
            .then((r) => (r.error ? { data: null } : r)),
          supabase
            .from("student_activity_quizzes_public")
            .select("id, title, description, questions, settings")
            .order("created_at", { ascending: false }),
        ]);

        if (!active) return;

        if (settingsRes?.data) {
          setGlobalSettings(
            normalizeActivitySettings(
              settingsRes.data.activity_settings || {},
              settingsRes.data.student_activity_enabled === true
            )
          );
        }

        let rows = publicViewRes.data;
        let loadErr = publicViewRes.error;

        if (loadErr && /student_activity_quizzes_public|schema cache|does not exist/i.test(loadErr.message || "")) {
          const fallback = await supabase
            .from("student_activity_quizzes")
            .select("id, title, description, questions")
            .eq("published", true)
            .order("created_at", { ascending: false });
          rows = fallback.data;
          loadErr = fallback.error;
        }

        if (!active) return;
        if (loadErr) {
          setCustomQuizError(`Custom quizzes could not be loaded: ${loadErr.message}`);
          return;
        }

        const normalized = (rows || []).map(normalizeCustomPublicQuiz).filter(Boolean);
        setCustomActivities(normalized);
      } catch (err) {
        if (active) setCustomQuizError(`Custom quizzes could not be loaded: ${err.message || "Unknown error"}`);
      }
    }

    loadPublicQuizzesAndSettings();
    return () => {
      active = false;
    };
  }, [supabase]);

  const submitCustomQuizServerSide = useCallback(
    async (submissionReason = "manual") => {
      if (!activity?.quizId || attemptInFlightRef.current || attemptSavedRef.current) return;
      attemptInFlightRef.current = true;
      setAttemptStatus("saving");
      setAttemptError("");

      const elapsedSeconds = Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000));

      try {
        if (!canRecordAttempts || !user?.id || !supabase) {
          setAttemptStatus("idle");
          setFinished(true);
          return;
        }

        const { data, error } = await supabase.rpc("submit_activity_quiz_attempt", {
          p_quiz_id: activity.quizId,
          p_answers: answersMapRef.current,
          p_proctoring: {
            tabSwitchCount: tabViolationsRef.current,
            cameraStatus,
            submissionReason,
            timeTakenSeconds: elapsedSeconds,
          },
        });

        if (error) throw error;
        attemptSavedRef.current = true;
        setServerResult(data || null);
        setAttemptStatus("saved");
        setFinished(true);
      } catch (err) {
        setAttemptStatus("error");
        setAttemptError(err?.message || "Could not submit your quiz attempt.");
        setFinished(true);
      } finally {
        attemptInFlightRef.current = false;
      }
    },
    [activity, canRecordAttempts, user?.id, supabase, cameraStatus]
  );

  // Live countdown & tab detection for custom Activity Quizzes
  useEffect(() => {
    if (!activity?.quizId || finished) return undefined;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void submitCustomQuizServerSide("timer_expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activity, finished, submitCustomQuizServerSide]);

  useEffect(() => {
    if (!activity?.quizId || finished || !activeSettings.tabSwitchDetection) return undefined;
    const onViolation = () => {
      const now = Date.now();
      if (now - lastViolationAtRef.current < 800) return;
      lastViolationAtRef.current = now;
      const next = tabViolationsRef.current + 1;
      tabViolationsRef.current = next;
      setTabViolations(next);
      if (next >= activeSettings.maxViolations) {
        void submitCustomQuizServerSide("violation_limit_exceeded");
      }
    };
    const onVis = () => {
      if (document.hidden) onViolation();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onViolation);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onViolation);
    };
  }, [activity, finished, activeSettings.tabSwitchDetection, activeSettings.maxViolations, submitCustomQuizServerSide]);

  useEffect(() => {
    let active = true;
    let streamObj = null;
    if (!activity?.quizId || finished || !activeSettings.cameraRequired) {
      setCameraStatus(activeSettings.cameraRequired ? "Stopped" : "Not Required");
      return undefined;
    }
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraStatus("Unavailable");
      return undefined;
    }
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamObj = stream;
        setCameraStatus("Active");
      })
      .catch(() => {
        if (active) setCameraStatus("Denied");
      });
    return () => {
      active = false;
      if (streamObj) streamObj.getTracks().forEach((t) => t.stop());
    };
  }, [activity, finished, activeSettings.cameraRequired]);

  function startActivity(nextActivity) {
    const resolvedSettings = normalizeActivitySettings(nextActivity?.settings || globalSettings, globalSettings.enabled);
    setActivity(nextActivity);
    setQuestionIndex(0);
    setSelectedAnswer(null);
    setAnswersMap({});
    answersMapRef.current = {};
    setScore(0);
    setFinished(false);
    setServerResult(null);
    setAttemptStatus("idle");
    setAttemptError("");
    setRemainingSeconds(resolvedSettings.timerMinutes * 60);
    setTabViolations(0);
    tabViolationsRef.current = 0;
    startedAtRef.current = Date.now();
    attemptInFlightRef.current = false;
    attemptSavedRef.current = false;
  }

  function chooseAnswer(answerIndex) {
    if (activity?.quizId) {
      const q = activity.questions[questionIndex];
      const qKey = q?.id || String(questionIndex);
      const updated = { ...answersMapRef.current, [qKey]: answerIndex };
      answersMapRef.current = updated;
      setAnswersMap(updated);
      setSelectedAnswer(answerIndex);
      return;
    }
    if (selectedAnswer !== null) return;
    setSelectedAnswer(answerIndex);
    if (answerIndex === activity.questions[questionIndex].answer) {
      setScore((current) => current + 1);
    }
  }

  function advance() {
    if (questionIndex === activity.questions.length - 1) {
      if (activity?.quizId) {
        void submitCustomQuizServerSide("manual");
      } else {
        setFinished(true);
      }
      return;
    }
    const nextIdx = questionIndex + 1;
    setQuestionIndex(nextIdx);
    if (activity?.quizId) {
      const nextQ = activity.questions[nextIdx];
      const nextKey = nextQ?.id || String(nextIdx);
      setSelectedAnswer(answersMapRef.current[nextKey] ?? null);
    } else {
      setSelectedAnswer(null);
    }
  }

  if (!activity) {
    return (
      <section className="activity-hub">
        <div className="card activity-intro">
          <span className="activity-icon"><Gamepad2 size={22} /></span>
          <div>
            <div className="eyebrow">Offline &amp; Quiz Practice</div>
            <h2>SAP &amp; Activity Quizzes</h2>
            <p>Built-in SAP games run offline. Custom quizzes use server-side grading so answer keys stay protected.</p>
          </div>
        </div>
        {customQuizError && <div className="portal-alert error" role="alert">{customQuizError}</div>}
        <div className="activity-grid">
          {[...ACTIVITIES, ...customActivities].map((item) => (
            <article className="card activity-card" key={item.id}>
              <span className="activity-card-icon"><Sparkles size={17} /></span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <span className="activity-question-count">{item.questions.length} questions</span>
              <button className="button primary" type="button" onClick={() => startActivity(item)}>
                Start activity <ArrowRight size={14} />
              </button>
            </article>
          ))}
        </div>
      </section>
    );
  }

  if (finished) {
    const isCustom = Boolean(activity.quizId);
    const showResults = !isCustom || Boolean(serverResult?.showResultsToStudents);

    return (
      <section className="card activity-result">
        <span className="activity-icon"><CheckCircle2 size={22} /></span>
        <div className="eyebrow">Activity complete</div>
        <h2>{activity.title}</h2>
        {showResults ? (
          <p>
            You scored{" "}
            <strong>
              {isCustom ? serverResult?.score ?? 0 : score} out of{" "}
              {isCustom ? serverResult?.totalQuestions ?? activity.questions.length : activity.questions.length}
            </strong>
            {isCustom && serverResult?.percentage !== null && serverResult?.percentage !== undefined && (
              <> ({Math.round(serverResult.percentage)}% · {serverResult.passed ? "PASSED" : "Below pass threshold"})</>
            )}
            .
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5">
            <EyeOff size={14} /> Your answers were submitted and graded securely. Scores are currently hidden by your administrator.
          </p>
        )}

        {isCustom && canRecordAttempts && (
          <div className={`activity-attempt-status ${attemptStatus}`} role="status">
            {attemptStatus === "saving" && "Grading & saving your quiz attempt on server…"}
            {attemptStatus === "saved" && "Quiz submitted and recorded securely."}
            {attemptStatus === "error" && (
              <>
                <span>Could not save your score: {attemptError}</span>
                <button className="button compact" type="button" onClick={() => submitCustomQuizServerSide("manual")}>
                  Retry
                </button>
              </>
            )}
          </div>
        )}

        <div className="activity-result-actions">
          <button className="button primary" type="button" onClick={() => startActivity(activity)} disabled={attemptStatus === "saving"}>
            <RotateCcw size={14} /> Play again
          </button>
          <button className="button" type="button" onClick={() => setActivity(null)} disabled={attemptStatus === "saving"}>
            <ArrowLeft size={14} /> All activities
          </button>
        </div>
      </section>
    );
  }

  const question = activity.questions[questionIndex];
  const isCustom = Boolean(activity.quizId);

  return (
    <section className="card activity-quiz">
      <div className="activity-quiz-top">
        <button className="button compact" type="button" onClick={() => setActivity(null)}>
          <ArrowLeft size={13} /> Exit activity
        </button>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isCustom && (
            <>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono">
                <Clock size={12} /> {formatClock(remainingSeconds)}
              </span>
              {activeSettings.tabSwitchDetection && (
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5">
                  <Monitor size={12} /> {tabViolations}/{activeSettings.maxViolations}
                </span>
              )}
              {activeSettings.cameraRequired && (
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5">
                  <Camera size={12} /> {cameraStatus}
                </span>
              )}
            </>
          )}
          <span>{questionIndex + 1} / {activity.questions.length}</span>
        </div>
      </div>

      {isCustom && tabViolations > 0 && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
          <ShieldAlert size={14} /> Tab switch warning {tabViolations} of {activeSettings.maxViolations}
        </div>
      )}

      <div className="eyebrow">{activity.title}</div>
      <h2>{isCustom ? question.question : question.prompt}</h2>
      <div className="activity-options">
        {question.options.map((option, index) => {
          let optionClass = "activity-option";
          if (!isCustom && selectedAnswer !== null) {
            const isCorrect = index === question.answer;
            const wasSelected = index === selectedAnswer;
            optionClass = isCorrect
              ? "activity-option correct"
              : wasSelected
              ? "activity-option incorrect"
              : "activity-option";
          } else if (isCustom && selectedAnswer === index) {
            optionClass = "activity-option selected";
          }
          return (
            <button
              className={optionClass}
              key={`${question.id || questionIndex}-${index}`}
              type="button"
              onClick={() => chooseAnswer(index)}
              disabled={!isCustom && selectedAnswer !== null}
            >
              <span>{String.fromCharCode(65 + index)}</span>{option}
            </button>
          );
        })}
      </div>

      {isCustom ? (
        <div className="activity-feedback" style={{ justifyContent: "space-between" }}>
          <span>
            {selectedAnswer !== null
              ? `Selected Option ${String.fromCharCode(65 + selectedAnswer)}`
              : "Select one answer to continue"}
          </span>
          <button
            className="button primary compact"
            type="button"
            disabled={selectedAnswer === null || attemptStatus === "saving"}
            onClick={advance}
          >
            {questionIndex === activity.questions.length - 1 ? "Submit Quiz" : "Next"}{" "}
            <ArrowRight size={13} />
          </button>
        </div>
      ) : (
        selectedAnswer !== null && (
          <div className={`activity-feedback ${selectedAnswer === question.answer ? "correct" : "incorrect"}`} role="status">
            {selectedAnswer === question.answer ? "Correct!" : `Not quite. The answer is ${question.options[question.answer]}.`}
            <button className="button primary compact" type="button" onClick={advance}>
              {questionIndex === activity.questions.length - 1 ? "See score" : "Next"} <ArrowRight size={13} />
            </button>
          </div>
        )
      )}
    </section>
  );
}
