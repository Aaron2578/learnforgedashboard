import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Award, BadgeCheck, BookOpen, Briefcase, CalendarCheck, CalendarClock, Camera, Check, CheckCircle2, ClipboardList, Clock3, Code2,
  Copy, Download, ExternalLink, Eye, EyeOff, FileCheck2, FileSpreadsheet, FileText, GraduationCap, HardDrive, KeyRound, LayoutDashboard, Link2,
  Lock, LogOut, Mail, MapPin, Menu, MessageSquare, Monitor, Moon, Paperclip, Plus, RotateCcw, Send, Gamepad2,
  Settings, Shield, ShieldCheck, Sparkles, Star, Sun, Trash2, Unlock, Upload, User, Users, X,
} from "lucide-react";
import SecureDocumentViewer from "../components/SecureDocumentViewer";
import AttendanceCalendar from "../components/AttendanceCalendar";
import ProctoredExamRunner from "../components/ProctoredExamRunner";
import ScoreCardPreviewModal from "../components/ScoreCardPreviewModal.jsx";
import TrainerProfileReviewsModal, { StarRow } from "../components/TrainerProfileReviewsModal.jsx";
import ToastPopup from "../components/ToastPopup.jsx";
import LoadingSkeleton from "../components/LoadingSkeleton.jsx";
import KpiTimestampFooter from "../components/KpiTimestampFooter.jsx";
import BackToTopButton from "../components/BackToTopButton.jsx";
import StudentActivityView from "../components/StudentActivityView.jsx";
import ColorModeToggle from "../components/ColorModeToggle.jsx";
import { InstallAppButton } from "../components/InstallAppBanner.jsx";
import FestivalBanner from "../components/FestivalBanner.jsx";
import CourseDrilldownShell, { filterItemsByCourseSelection } from "../components/CourseDrilldownShell.jsx";
import { useColorMode } from "../lib/colorMode.js";
import { useFestivalTheme } from "../lib/festivalTheme.js";
import { extractDriveUrl, cleanNoteBody, getDriveDocTypeLabel, getDriveDownloadExportUrl, resolveStorageSignedUrl, triggerDocumentDownload, getSubmissionFileName, parseStorageLocation, generateSafeUuid } from "../lib/driveUtils.js";
import { isHolidayRecord, normalizeAttendanceStatus, cleanAttendanceNote, getBatchScheduleLabel, getStudentBatchType } from "../lib/attendanceUtils.js";
import { getCourseLabRecommendations, isInternshipCourse, isItCourse, isLabEligibleCourse, isSapCourse, getStudentCompletionSummary, fetchCourseEnrollmentsSafe } from "../lib/courseUtils.js";
import { formatStudentCode } from "../lib/exportUtils.js";
import { isTaskRecord, isNoteRecord } from "../lib/notesTasksUtils.js";
import { buildScoreCardSummary, formatSeconds } from "../lib/quizUtils.js";
import {
  hasResumeNotificationGrant,
  hasStudentResumeAccess,
  isVisibleStudentNotification,
} from "../lib/resumeBuilderUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";
import { formatReviewerMeta, getReviewTimestamp, mergeWithBaselineReviews, reviewMatchesTrainer, sortReviewsNewestFirst } from "../lib/reviewUtils.js";
import { downloadScoreCardPdf } from "../lib/scoreCardPdf.js";
import { getTrainerAvailabilitySummary, msUntilNextMidnight, toLocalDateIso } from "../lib/trainerSessionUtils.js";
import { lazyWithRetry } from "../lib/lazyWithRetry.js";
import { guardQueryResult, formatQueryDiagnostics } from "../lib/queryDiagnostics.js";

const OnlineCompiler = lazyWithRetry(() => import("../components/OnlineCompiler.jsx"));
const StudentResumeBuilder = lazyWithRetry(() => import("../components/StudentResumeBuilder.jsx"));

const STUDENT_NAV = [
  { label: "My learning", icon: LayoutDashboard },
  { label: "Notes", icon: FileText },
  { label: "Tasks", icon: CheckCircle2 },
  { label: "Assignments", icon: BookOpen },
  { label: "Tests", icon: ClipboardList },
  { label: "Activity", icon: Gamepad2 },
  { label: "Attendance", icon: Clock3 },
  { label: "Syllabus", icon: FileSpreadsheet },
  { label: "Code Lab", icon: Code2 },
  { label: "Resume Builder", icon: FileCheck2 },
  { label: "Drive & Files", icon: HardDrive },
  { label: "Courses", icon: GraduationCap },
  { label: "Internships", icon: Briefcase },
  { label: "My Trainer", icon: Users },
  { label: "Updates", icon: Mail },
  { label: "Messages", icon: MessageSquare },
  { label: "Profile", icon: User },
];
const ALLOWED_FILE_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/zip",
  "application/x-zip-compressed",
  "text/plain",
  "text/csv",
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function dateLabel(value, fallback = "No deadline") {
  if (!value) return fallback;
  try {
    const d = new Date(value);
    if (isNaN(d.getTime())) return fallback;
    return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return fallback;
  }
}

function isPast(value) {
  return value ? new Date(value).getTime() <= Date.now() : false;
}

function pickPreferredRequest(...candidates) {
  let best = null;
  for (const r of candidates) {
    if (!r) continue;
    if (!best) {
      best = r;
      continue;
    }
    if (best.status === "approved") continue;
    if (r.status === "approved") {
      best = r;
    } else if (best.status !== "pending" && r.status === "pending") {
      best = r;
    } else {
      const bestTime = new Date(best.reviewed_at || best.requested_at || 0).getTime();
      const rTime = new Date(r.reviewed_at || r.requested_at || 0).getTime();
      if (rTime > bestTime) {
        best = r;
      }
    }
  }
  return best;
}

function resolveEffectiveDownloadStatus(requestRecord, isUploadedFile = false, explicitOverride = null) {
  if (explicitOverride) return explicitOverride;
  if (isUploadedFile) {
    // Dashboard-uploaded files (file_path present) default to approved unless explicitly revoked by admin
    return requestRecord?.status === "revoked" ? "revoked" : "approved";
  }
  return requestRecord?.status || null;
}

function getInitialStudentView() {
  try {
    const hash = window.location.hash.replace("#", "").toLowerCase();
    if (hash) {
      const match = STUDENT_NAV.find((item) => item.label.toLowerCase().replace(/[^a-z0-9]/g, "-") === hash);
      if (match) return match.label;
    }
    const saved = localStorage.getItem("student_active_view");
    if (saved && STUDENT_NAV.some((item) => item.label === saved)) {
      return saved;
    }
    const defaultView = localStorage.getItem("student_default_view");
    if (defaultView && STUDENT_NAV.some((item) => item.label === defaultView)) {
      return defaultView;
    }
  } catch {}
  return "My learning";
}

function fetchStudentNotes(supabase, studentId) {
  return supabase
    .from("student_notes")
    .select("id, course_id, title, body, status, category, due_at, drive_url, material_id, created_at")
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .then(async (res) => {
      if (!res.error) return res;
      return supabase
        .from("student_notes")
        .select("id, course_id, title, body, drive_url, material_id, created_at")
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .then(async (fallbackRes) => {
          if (!fallbackRes.error) return fallbackRes;
          return supabase
            .from("student_notes")
            .select("id, course_id, title, body, created_at")
            .eq("student_id", studentId)
            .order("created_at", { ascending: false });
        });
    });
}

function StudentPortal({ user, profile, supabase, onSignOut, isAdminPreview, onExitToAdmin }) {
  const [activeView, setActiveView] = useState(getInitialStudentView);
  const [activityEnabled, setActivityEnabled] = useState(false);
  const [activitySettingsLoaded, setActivitySettingsLoaded] = useState(false);
  const portalLoadVersionRef = useRef(0);
  const studentNotesRequestRef = useRef(0);
  const [studentsList, setStudentsList] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const activeStudentId = isAdminPreview
    ? (selectedStudentId || studentsList[0]?.id || user?.id)
    : (user?.id || profile?.id);

  const activeStudent = useMemo(() => {
    if (isAdminPreview && studentsList.length > 0) {
      const match = studentsList.find((s) => s.id === activeStudentId);
      if (match) return match;
    }
    return profile || { id: activeStudentId, email: user?.email, full_name: "Student" };
  }, [isAdminPreview, studentsList, activeStudentId, profile, user]);

  const effectiveUser = useMemo(() => {
    if (isAdminPreview && activeStudent) {
      return { id: activeStudent.id, email: activeStudent.email };
    }
    return user || {};
  }, [isAdminPreview, activeStudent, user]);

  useEffect(() => {
    let active = true;
    supabase
      .from("campus_theme_settings")
      .select("student_activity_enabled")
      .eq("id", 1)
      .single()
      .then(({ data, error: settingsError }) => {
        if (!active) return;
        if (settingsError) {
          console.error("Could not load student activity availability; keeping activities off.", settingsError);
          setActivityEnabled(false);
        } else {
          setActivityEnabled(data?.student_activity_enabled === true);
        }
        setActivitySettingsLoaded(true);
      })
      .catch((settingsError) => {
        if (!active) return;
        console.error("Could not load student activity availability; keeping activities off.", settingsError);
        setActivityEnabled(false);
        setActivitySettingsLoaded(true);
      });

    const channel = supabase
      .channel("campus-student-activity-availability")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "campus_theme_settings" }, (payload) => {
        if (typeof payload.new?.student_activity_enabled === "boolean") {
          setActivityEnabled(payload.new.student_activity_enabled);
          setActivitySettingsLoaded(true);
        }
      })
      .subscribe((status) => {
        if (active && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          console.error("Live student activity availability updates are unavailable.");
        }
      });

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  // Fetch all students when in admin preview mode
  useEffect(() => {
    if (!isAdminPreview || !supabase) return;
    let active = true;

    async function fetchStudents() {
      let { data, error: err } = await supabase
        .from("profiles")
        .select("id, email, full_name, timing, batch_type, is_approved, trainer_id, can_review_trainer, can_build_resume")
        .eq("role", "student")
        .order("full_name", { ascending: true });

      if (err && /can_build_resume|batch_type|can_review_trainer|column/i.test(err.message || "")) {
        ({ data, error: err } = await supabase
          .from("profiles")
          .select("id, email, full_name, timing, batch_type, is_approved, trainer_id, can_review_trainer")
          .eq("role", "student")
          .order("full_name", { ascending: true }));
      }

      if (err && /batch_type|can_review_trainer|column/i.test(err.message || "")) {
        ({ data, error: err } = await supabase
          .from("profiles")
          .select("id, email, full_name, timing, is_approved, trainer_id")
          .eq("role", "student")
          .order("full_name", { ascending: true }));
      }

      if (active && !err && data) {
        setStudentsList(data);
        if (data.length > 0) {
          setSelectedStudentId((prev) => (prev && data.some((s) => s.id === prev) ? prev : data[0].id));
        }
      }
    }

    fetchStudents();
    return () => {
      active = false;
    };
  }, [isAdminPreview, supabase]);

  const [assignments, setAssignments] = useState([]);
  const [assignmentRecipients, setAssignmentRecipients] = useState([]);
  const [assignmentDownloadPermissionIds, setAssignmentDownloadPermissionIds] = useState(() => new Set());
  const [submissions, setSubmissions] = useState([]);
  const [tests, setTests] = useState([]);
  const [courses, setCourses] = useState([]);
  const [notes, setNotes] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [downloadRequests, setDownloadRequests] = useState([]);
  const [permittedMaterialIds, setPermittedMaterialIds] = useState(() => new Set());
  const [permittedAssessmentIds, setPermittedAssessmentIds] = useState(() => new Set());
  const [enrolledCourseIds, setEnrolledCourseIds] = useState(() => new Set());
  const [enrolledCourseRows, setEnrolledCourseRows] = useState([]);
  const [portalStudentsRoster, setPortalStudentsRoster] = useState([]);
  const [portalEnrollmentsRoster, setPortalEnrollmentsRoster] = useState([]);
  const [studentCanReviewGlobal, setStudentCanReviewGlobal] = useState(false);
  const [studentCanBuildResumeGlobal, setStudentCanBuildResumeGlobal] = useState(false);
  const [studentClassesCompletedGlobal, setStudentClassesCompletedGlobal] = useState(false);
  const [studentBatchTypeGlobal, setStudentBatchTypeGlobal] = useState("weekday");
  const [selfProfileLoaded, setSelfProfileLoaded] = useState(false);
  const [inlineReviewDrafts, setInlineReviewDrafts] = useState({});
  const [inlineReviewSavingId, setInlineReviewSavingId] = useState("");
  const [viewingDocument, setViewingDocument] = useState(null);
  const [assignmentPreviewError, setAssignmentPreviewError] = useState("");
  const [questions, setQuestions] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState("");
  const [selectedTest, setSelectedTest] = useState("");
  const [activeTestMode, setActiveTestMode] = useState(""); // "" | "exam" | "review"
  const [activeReviewData, setActiveReviewData] = useState(null);
  const [downloadingScoreCardId, setDownloadingScoreCardId] = useState("");
  const [previewScoreCardSummary, setPreviewScoreCardSummary] = useState(null);
  const [loadingScoreCardId, setLoadingScoreCardId] = useState("");
  const [submissionDraft, setSubmissionDraft] = useState(null);
  const [submissionModeByAssignment, setSubmissionModeByAssignment] = useState({});
  const [courseDrilldownId, setCourseDrilldownId] = useState(null);

  useEffect(() => {
    setCourseDrilldownId(null);
  }, [activeView]);

  const studentHubCourses = useMemo(() => {
    const referencedNoteCourseIds = new Set();
    for (const n of notes) {
      if (isNoteRecord(n) && n?.course_id) referencedNoteCourseIds.add(n.course_id);
    }
    return courses.filter((c) => enrolledCourseIds.has(c.id) || referencedNoteCourseIds.has(c.id));
  }, [courses, enrolledCourseIds, notes]);
  const [selectedFileByAssignment, setSelectedFileByAssignment] = useState({});
  const [driveSubTab, setDriveSubTab] = useState("materials");
  const [newSubject, setNewSubject] = useState("");
  const [messageDraft, setMessageDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [courseSessionFilter, setCourseSessionFilter] = useState("all");
  const [syllabusCourseFilter, setSyllabusCourseFilter] = useState("all");
  const [syllabusScope, setSyllabusScope] = useState("all");
  const [expandedCourseSyllabus, setExpandedCourseSyllabus] = useState(() => new Set());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [trainersList, setTrainersList] = useState([]);
  const [trainerSessions, setTrainerSessions] = useState([]);
  const [studentTodayIso, setStudentTodayIso] = useState(() => toLocalDateIso());
  const [trainerStudents, setTrainerStudents] = useState([]);
  const [studentDirectTrainerId, setStudentDirectTrainerId] = useState("");
  const [trainerReviews, setTrainerReviews] = useState([]);
  const [reviewsTableMissing, setReviewsTableMissing] = useState(false);
  const [viewingTrainerProfile, setViewingTrainerProfile] = useState(null);
  const [showAllOverviewReviews, setShowAllOverviewReviews] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newStudentPassword, setNewStudentPassword] = useState("");
  const [confirmStudentPassword, setConfirmStudentPassword] = useState("");
  const [showStudentPasswordInput, setShowStudentPasswordInput] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  useSavingOverlay(
    busy || savingPassword,
    savingPassword ? "Saving password…" : "Saving your update…"
  );
  const { colorMode, setColorMode } = useColorMode();
  useFestivalTheme();
  const [copiedProfileKey, setCopiedProfileKey] = useState("");
  const [studentPrefs, setStudentPrefs] = useState(() => {
    try {
      const raw = localStorage.getItem("student_portal_prefs");
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        defaultView: parsed?.defaultView && STUDENT_NAV.some((item) => item.label === parsed.defaultView) ? parsed.defaultView : "My learning",
        compactMode: Boolean(parsed?.compactMode),
        emailDigestReminders: parsed?.emailDigestReminders !== false,
        deadlineAlerts: parsed?.deadlineAlerts !== false,
      };
    } catch {
      return {
        defaultView: "My learning",
        compactMode: false,
        emailDigestReminders: true,
        deadlineAlerts: true,
      };
    }
  });

  function updateStudentPref(key, value) {
    setStudentPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem("student_portal_prefs", JSON.stringify(next));
        if (key === "defaultView") {
          localStorage.setItem("student_default_view", String(value));
        }
      } catch {}
      return next;
    });
    setNotice("Preference saved.");
  }

  function resetStudentPrefs() {
    const defaults = {
      defaultView: "My learning",
      compactMode: false,
      emailDigestReminders: true,
      deadlineAlerts: true,
    };
    setStudentPrefs(defaults);
    try {
      localStorage.setItem("student_portal_prefs", JSON.stringify(defaults));
      localStorage.removeItem("student_default_view");
    } catch {}
    setNotice("Preferences reset to defaults.");
  }

  function copyProfileValue(key, text, label) {
    if (!text) return;
    try {
      navigator.clipboard.writeText(String(text));
      setCopiedProfileKey(key);
      setNotice(`${label} copied to clipboard.`);
      setTimeout(() => setCopiedProfileKey((prev) => (prev === key ? "" : prev)), 1800);
    } catch {
      setNotice(`Unable to copy ${label.toLowerCase()}.`);
    }
  }

  async function handleStudentPasswordSubmit(event) {
    event.preventDefault();
    setPasswordError("");
    if (!newStudentPassword || newStudentPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters long.");
      return;
    }
    if (newStudentPassword !== confirmStudentPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      if (isAdminPreview) {
        if (!activeStudent?.id) throw new Error("No student selected.");
        const { data, error: fnErr } = await supabase.functions.invoke("student-credentials", {
          body: {
            action: "set_student_password",
            studentId: activeStudent.id,
            password: newStudentPassword,
          },
        });
        if (fnErr || data?.error) {
          throw new Error(data?.error || fnErr?.message || "Could not set student password.");
        }
        setNotice(`Password updated for ${activeStudent.full_name || activeStudent.email}.`);
      } else {
        const { error: authErr } = await supabase.auth.updateUser({
          password: newStudentPassword,
        });
        if (authErr) throw authErr;
        try {
          await supabase.functions.invoke("student-credentials", {
            body: {
              action: "store_student_password",
              email: activeStudent?.email || user?.email || "",
              password: newStudentPassword,
            },
          });
        } catch {}
        setNotice("Your password has been updated!");
      }
      setPasswordModalOpen(false);
      setNewStudentPassword("");
      setConfirmStudentPassword("");
    } catch (err) {
      setPasswordError(err?.message || "Failed to update password.");
    } finally {
      setSavingPassword(false);
    }
  }

  const loadPortal = useCallback(async (forceLoading = false) => {
    const loadVersion = ++portalLoadVersionRef.current;
    const noteRequestVersion = ++studentNotesRequestRef.current;
    const studentId = effectiveUser?.id;
    if (!studentId) {
      setLoading(false);
      return;
    }
    if (forceLoading) setLoading(true);
    setError("");

    const noteQuery = fetchStudentNotes(supabase, studentId);

    const materialRecipientsQuery = supabase
      .from("material_recipients")
      .select("material_id")
      .eq("student_id", studentId)
      .then((res) => (res.error ? { data: [] } : res));

    const assessmentRecipientsQuery = supabase
      .from("assessment_recipients")
      .select("assessment_id")
      .eq("student_id", studentId)
      .then((res) => (res.error ? { data: [] } : res));
    const assignmentDownloadPermissionsQuery = supabase
      .from("assignment_download_permissions")
      .select("assignment_id, can_download")
      .eq("student_id", studentId);

    const queryWarnings = [];
    const [
      assignmentResult,
      submissionResult,
      testResult,
      attemptResult,
      conversationResult,
      courseResult,
      noteResult,
      attendanceResult,
      notificationResult,
      materialResult,
      requestResult,
      materialRecipientsResult,
      assessmentRecipientsResult,
      enrollmentResult,
      assignmentRecipientsResult,
      assignmentDownloadPermissionResult,
      trainerAssignmentsRpc,
      trainerProfilesResult,
      reviewsResult,
      selfProfileResult,
      trainerSessionsResult,
    ] = await Promise.all([
      supabase.from("assignments").select("id, title, description, due_at, course_id, total_marks, question_file_path, question_file_name, question_file_type, question_url, store_submission_in_storage, submission_mode, created_at").eq("published", true).order("due_at", { ascending: true, nullsFirst: false }).then(async (r) => {
        if (r.error) {
          return supabase.from("assignments").select("id, title, description, due_at, course_id, total_marks, question_file_path, question_file_name, question_file_type, question_url, created_at").eq("published", true).order("due_at", { ascending: true, nullsFirst: false });
        }
        return r;
      }).then((r) => guardQueryResult(r, "Assignments", queryWarnings)),
      supabase.from("assignment_submissions").select("id, assignment_id, answer_text, file_path, submission_type, submission_link, status, submitted_at, grade, feedback, graded_at").eq("student_id", studentId).then((r) => guardQueryResult(r, "Submissions", queryWarnings)),
      supabase.from("assessments").select("id, title, description, course_id, due_at, external_url, file_path, show_marks, duration_minutes, require_camera, allow_camera_off, track_tab_switches, max_tab_switches, passing_percentage, created_at").eq("published", true).order("due_at", { ascending: true, nullsFirst: false }).then((r) => guardQueryResult(r, "Assessments", queryWarnings)),
      supabase.from("assessment_attempts").select("id, assessment_id, answers, score, max_score, submitted_at, student_name, roll_number, time_taken_seconds, tab_switch_count, camera_status, submission_reason, proctoring_log, percentage, passed").eq("student_id", studentId).then((r) => guardQueryResult(r, "Test Attempts")),
      supabase.from("conversations").select("id, subject, created_at").eq("student_id", studentId).order("created_at", { ascending: false }).then((r) => guardQueryResult(r, "Messages")),
      supabase.from("courses").select("id, name, code, description, department, instructor, trainer_id, schedule, room").order("name").then((r) => guardQueryResult(r, "Courses", queryWarnings)),
      noteQuery.then((r) => guardQueryResult(r, "Notes & Tasks", queryWarnings)),
      supabase.from("attendance_records").select("id, course_id, attendance_date, status, note").eq("student_id", studentId).order("attendance_date", { ascending: false }).then((r) => guardQueryResult(r, "Attendance", queryWarnings)),
      supabase.from("student_notifications").select("id, title, body, read_at, created_at").eq("student_id", studentId).order("created_at", { ascending: false }).then((r) => guardQueryResult(r, "Notifications")),
      supabase.from("course_materials").select("*").order("created_at", { ascending: false }).then((r) => guardQueryResult(r, "Materials")),
      supabase.from("download_requests").select("*").eq("student_id", studentId).order("requested_at", { ascending: false }).then((r) => guardQueryResult(r, "Download Requests")),
      materialRecipientsQuery,
      assessmentRecipientsQuery,
      fetchCourseEnrollmentsSafe(supabase, studentId).then((r) => guardQueryResult(r, "Course Enrollments", queryWarnings)),
      supabase.from("assignment_recipients").select("assignment_id, student_id").then((r) => guardQueryResult(r, "Assignment Recipients")),
      assignmentDownloadPermissionsQuery,
      supabase.rpc("get_trainer_student_assignments").then((r) => (r.error ? { data: null } : r)),
      supabase.from("profiles").select("id, email, full_name, role, timing").eq("role", "trainer").then((r) => guardQueryResult(r, "Trainers")),
      supabase.from("trainer_reviews").select("*").order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("id, trainer_id, batch_type, can_review_trainer, can_build_resume, classes_completed, classes_completed_at")
        .eq("id", studentId)
        .maybeSingle()
        .then(async (r) => {
          if (r.error) {
            const fb1 = await supabase
              .from("profiles")
              .select("id, trainer_id, batch_type, can_review_trainer, classes_completed, classes_completed_at")
              .eq("id", studentId)
              .maybeSingle();
            if (!fb1.error) return fb1;
            return supabase
              .from("profiles")
              .select("id, trainer_id, can_review_trainer")
              .eq("id", studentId)
              .maybeSingle()
              .then((fb2) => (fb2.error ? { data: null } : fb2));
          }
          return r;
        }),
      supabase
        .from("trainer_sessions")
        .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds")
        .order("attendance_date", { ascending: false })
        .order("login_at", { ascending: false, nullsFirst: false })
        .limit(90)
        .then((r) => guardQueryResult(r, "Trainer Sessions")),
    ]);
    if (queryWarnings.length > 0) {
      setError(formatQueryDiagnostics(queryWarnings));
    }

    const loadedTests = testResult.data ?? [];
    const loadedConversations = conversationResult.data ?? [];
    const [questionResult, messageResult] = await Promise.all([
      loadedTests.length
        ? supabase.from("student_assessment_questions").select("id, assessment_id, external_id, prompt, options, points, sort_order").in("assessment_id", loadedTests.map((test) => test.id)).order("sort_order")
        : Promise.resolve({ data: [], error: null }),
      loadedConversations.length
        ? supabase.from("messages").select("id, conversation_id, sender_id, body, read_at, created_at").in("conversation_id", loadedConversations.map((conversation) => conversation.id)).order("created_at")
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (loadVersion !== portalLoadVersionRef.current) return;

    setAssignments(assignmentResult.data ?? []);
    setAssignmentRecipients(assignmentRecipientsResult.data ?? []);
    setAssignmentDownloadPermissionIds(new Set(
      (assignmentDownloadPermissionResult.data ?? [])
        .filter((permission) => permission.can_download)
        .map((permission) => permission.assignment_id)
    ));
    setSubmissions(submissionResult.data ?? []);
    setTests(loadedTests);
    setCourses(courseResult.data ?? []);
    if (noteRequestVersion === studentNotesRequestRef.current) {
      setNotes(noteResult.data ?? []);
    }
    setAttendance(attendanceResult.data ?? []);
    setNotifications(notificationResult.data ?? []);
    setMaterials(materialResult.data ?? []);
    setDownloadRequests(requestResult.data ?? []);
    const permittedMatIds = new Set((materialRecipientsResult?.data ?? []).map((r) => r.material_id));
    for (const n of (noteResult.data ?? [])) {
      if (n.material_id) permittedMatIds.add(n.material_id);
    }
    const studentEnrolledCourseIds = new Set((enrollmentResult?.data ?? []).map((r) => r.course_id));
    for (const m of (materialResult.data ?? [])) {
      const isSyllabus = (m.category || "").toLowerCase() === "syllabus" || (m.title || "").toLowerCase().includes("syllabus") || (m.description || "").toLowerCase().includes("syllabus");
      if (isSyllabus) {
        // Strictly only permit syllabus if the student is registered/enrolled in this course!
        if (m.course_id && studentEnrolledCourseIds.has(m.course_id)) {
          permittedMatIds.add(m.id);
        }
      }
    }
    setPermittedMaterialIds(permittedMatIds);
    setPermittedAssessmentIds(new Set((assessmentRecipientsResult?.data ?? []).map((r) => r.assessment_id)));
    setEnrolledCourseIds(studentEnrolledCourseIds);
    setEnrolledCourseRows(enrollmentResult?.data ?? []);
    setQuestions(questionResult.data ?? []);
    setAttempts(attemptResult.data ?? []);
    setConversations(loadedConversations);
    setMessages(messageResult.data ?? []);

    // Merge trainer roster from security-definer RPC & profiles query
    const rpcData = trainerAssignmentsRpc?.data || {};
    const rpcTrainers = Array.isArray(rpcData.trainers) ? rpcData.trainers : [];
    const directTrainers = Array.isArray(trainerProfilesResult?.data) ? trainerProfilesResult.data : [];
    const trainerMap = new Map();
    for (const t of [...rpcTrainers, ...directTrainers]) {
      if (t?.id) trainerMap.set(t.id, t);
    }
    setTrainersList(Array.from(trainerMap.values()));
    setTrainerSessions(trainerSessionsResult?.data ?? []);
    setTrainerStudents(Array.isArray(rpcData.assignments) ? rpcData.assignments : []);
    setPortalStudentsRoster(Array.isArray(rpcData.students) ? rpcData.students : []);
    setPortalEnrollmentsRoster(Array.isArray(rpcData.enrollments) ? rpcData.enrollments : []);
    const rpcStudentMatch = Array.isArray(rpcData.students)
      ? rpcData.students.find((s) => s.id === studentId)
      : null;
    const selfProf = selfProfileResult?.data || null;
    setStudentDirectTrainerId(selfProf?.trainer_id || rpcStudentMatch?.trainer_id || "");
    const resolvedCanReview = selfProf
      ? Boolean(selfProf.can_review_trainer)
      : Boolean(rpcStudentMatch?.can_review_trainer);
    setStudentCanReviewGlobal(resolvedCanReview);
    const resolvedCanBuildResume = selfProf
      ? Boolean(selfProf.can_build_resume)
      : Boolean(rpcStudentMatch?.can_build_resume);
    setStudentCanBuildResumeGlobal(resolvedCanBuildResume);
    setSelfProfileLoaded(Boolean(selfProf || rpcStudentMatch));
    setStudentClassesCompletedGlobal(Boolean(selfProf?.classes_completed || rpcStudentMatch?.classes_completed));
    setStudentBatchTypeGlobal(selfProf?.batch_type || rpcStudentMatch?.batch_type || "weekday");

    if (reviewsResult?.error) {
      const msg = (reviewsResult.error.message || "").toLowerCase();
      if (msg.includes("trainer_reviews") || reviewsResult.error.code === "42P01") {
        setReviewsTableMissing(true);
      }
      setTrainerReviews(mergeWithBaselineReviews([]));
    } else {
      setReviewsTableMissing(false);
      setTrainerReviews(mergeWithBaselineReviews(reviewsResult?.data ?? []));
    }

    setLoading(false);
  }, [supabase, effectiveUser?.id]);

  const refreshStudentNotes = useCallback(async () => {
    const studentId = effectiveUser?.id;
    if (!studentId) return;

    const requestVersion = ++studentNotesRequestRef.current;
    const { data, error: notesError } = await fetchStudentNotes(supabase, studentId);
    if (requestVersion !== studentNotesRequestRef.current) return;
    if (notesError) {
      console.warn("Could not refresh student notes:", notesError.message);
      return;
    }
    setNotes(data ?? []);
  }, [supabase, effectiveUser?.id]);

  useEffect(() => { loadPortal(true); }, [loadPortal]);

  // Debounced quiet reload to eliminate lag and prevent duplicate cascading fetches
  const debounceTimerRef = useRef(null);
  const debouncedReload = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      loadPortal(false);
    }, 120);
  }, [loadPortal]);

  useEffect(() => {
    if (activeView === "Notes") refreshStudentNotes();
  }, [activeView, refreshStudentNotes]);

  useEffect(() => {
    const refreshVisiblePortal = () => {
      if (document.visibilityState === "visible") refreshStudentNotes();
    };
    window.addEventListener("focus", refreshVisiblePortal);
    document.addEventListener("visibilitychange", refreshVisiblePortal);
    return () => {
      window.removeEventListener("focus", refreshVisiblePortal);
      document.removeEventListener("visibilitychange", refreshVisiblePortal);
    };
  }, [refreshStudentNotes]);

  // Real-time synchronization with instant memory patching for zero-latency UI updates
  useEffect(() => {
    const studentId = effectiveUser?.id;
    if (!supabase || !studentId) return;
    const channel = supabase
      .channel(`student-portal-realtime-${studentId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_download_permissions" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_submissions" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assessments" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assessment_attempts" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "course_enrollments" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records" }, (payload) => {
        // Instant optimistic patch for attendance
        if (payload.new && payload.new.student_id === studentId) {
          setAttendance((prev) => {
            const next = prev.filter((r) => !(r.student_id === studentId && r.attendance_date === payload.new.attendance_date));
            return [payload.new, ...next];
          });
        }
        debouncedReload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "student_notes" }, (payload) => {
        // Instant optimistic patch for notes / tasks
        if (payload.new && payload.new.student_id === studentId) {
          setNotes((prev) => {
            const exists = prev.some((n) => n.id === payload.new.id);
            if (exists) {
              return prev.map((n) => (n.id === payload.new.id ? payload.new : n));
            }
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === "DELETE" && payload.old) {
          setNotes((prev) => prev.filter((n) => n.id !== payload.old.id));
        }
        refreshStudentNotes();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "course_materials" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "material_recipients" }, (payload) => {
        // Instant patch for syllabus / material permission
        if (payload.new && payload.new.student_id === studentId) {
          setPermittedMaterialIds((prev) => new Set([...prev, payload.new.material_id]));
        } else if (payload.eventType === "DELETE" && payload.old?.student_id === studentId) {
          setPermittedMaterialIds((prev) => {
            const next = new Set(prev);
            next.delete(payload.old.material_id);
            return next;
          });
        }
        debouncedReload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "assessment_recipients" }, (payload) => {
        // Instant patch for test permission
        if (payload.new && payload.new.student_id === studentId) {
          setPermittedAssessmentIds((prev) => new Set([...prev, payload.new.assessment_id]));
        } else if (payload.eventType === "DELETE" && payload.old?.student_id === studentId) {
          setPermittedAssessmentIds((prev) => {
            const next = new Set(prev);
            next.delete(payload.old.assessment_id);
            return next;
          });
        }
        debouncedReload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "download_requests" }, (payload) => {
        // Instant optimistic patch for download requests
        if (payload.new && payload.new.student_id === studentId) {
          setDownloadRequests((prev) => {
            const filtered = prev.filter((r) => r.id !== payload.new.id);
            return [payload.new, ...filtered];
          });
        } else if (payload.eventType === "DELETE" && payload.old) {
          setDownloadRequests((prev) => prev.filter((r) => r.id !== payload.old.id));
        }
        debouncedReload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "student_notifications" }, (payload) => {
        // Instant optimistic patch for incoming/removed notifications
        if (payload.new && payload.new.student_id === studentId) {
          setNotifications((prev) => {
            const filtered = prev.filter((n) => n.id !== payload.new.id);
            return [payload.new, ...filtered];
          });
        } else if (payload.eventType === "DELETE" && payload.old?.id) {
          setNotifications((prev) => prev.filter((n) => n.id !== payload.old.id));
        }
        debouncedReload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_reviews" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_students" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_sessions" }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, debouncedReload)
      .subscribe();

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [supabase, effectiveUser?.id, debouncedReload, refreshStudentNotes]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setStudentTodayIso(toLocalDateIso());
    }, msUntilNextMidnight());
    return () => clearTimeout(timer);
  }, [studentTodayIso]);

  // Gentle background synchronization and focus/visibility refresh so downloads and approvals are always current
  useEffect(() => {
    const handleRefresh = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        loadPortal(false);
      }
    };
    window.addEventListener("focus", handleRefresh);
    document.addEventListener("visibilitychange", handleRefresh);
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        loadPortal(false);
      }
    }, 8000);

    return () => {
      window.removeEventListener("focus", handleRefresh);
      document.removeEventListener("visibilitychange", handleRefresh);
      clearInterval(interval);
    };
  }, [loadPortal]);

  useEffect(() => {
    const studentId = effectiveUser?.id;
    if (activeView !== "Messages" || !studentId) return;
    const unreadIncoming = messages.filter((message) => message.sender_id !== studentId && !message.read_at);
    if (!unreadIncoming.length) return;
    const messageIds = unreadIncoming.map((message) => message.id);
    supabase.from("messages").update({ read_at: new Date().toISOString() }).in("id", messageIds)
      .then(({ error: updateError }) => {
        if (updateError) setError(`Could not mark messages as read: ${updateError.message}`);
        else {
          const marked = new Set(messageIds);
          setMessages((current) => current.map((message) => marked.has(message.id) ? { ...message, read_at: new Date().toISOString() } : message));
        }
      });
  }, [activeView, messages, supabase, effectiveUser?.id]);

  const submissionByAssignment = useMemo(() => new Map(submissions.map((item) => [item.assignment_id, item])), [submissions]);
  const attemptByTest = useMemo(() => new Map(attempts.map((item) => [item.assessment_id, item])), [attempts]);
  const coursesById = useMemo(() => Object.fromEntries(courses.map((c) => [c.id, c])), [courses]);

  const myTrainers = useMemo(() => {
    const studentId = effectiveUser?.id;
    const assignedIds = new Set();
    if (studentDirectTrainerId) assignedIds.add(studentDirectTrainerId);
    if (activeStudent?.trainer_id) assignedIds.add(activeStudent.trainer_id);
    for (const ts of trainerStudents) {
      if (ts.student_id === studentId && ts.trainer_id) {
        assignedIds.add(ts.trainer_id);
      }
    }

    const activeCourses = courses.filter((c) => enrolledCourseIds.has(c.id));
    for (const c of activeCourses) {
      if (c.trainer_id) assignedIds.add(c.trainer_id);
      if (c.instructor) {
        const match = trainersList.find(
          (t) =>
            (t.full_name && t.full_name.toLowerCase().trim() === c.instructor.toLowerCase().trim()) ||
            (t.email && t.email.toLowerCase().trim() === c.instructor.toLowerCase().trim())
        );
        if (match?.id) assignedIds.add(match.id);
      }
    }

    const matched = trainersList.filter((t) => assignedIds.has(t.id));
    if (matched.length > 0) return matched;
    const activeInstructorText = activeCourses.find((c) => (c.instructor || "").trim());
    if (activeInstructorText?.instructor) {
      const inst = activeInstructorText.instructor.trim().toLowerCase();
      const byName = trainersList.find((t) => (t.full_name || "").toLowerCase().includes(inst) || inst.includes((t.full_name || "").toLowerCase()));
      if (byName) return [byName];
    }
    return [];
  }, [effectiveUser?.id, studentDirectTrainerId, activeStudent?.trainer_id, trainerStudents, courses, enrolledCourseIds, trainersList]);

  const visiblePortalTrainers = useMemo(() => {
    if (myTrainers.length > 0) return myTrainers;
    if (trainersList.length > 0) return trainersList;
    // Ensure seeded trainer (Aaron) ratings remain visible if trainer profile row is not created yet
    const hasAaronReviews = trainerReviews.some((r) => (r.trainer_name || "").toLowerCase().includes("aaron"));
    return hasAaronReviews
      ? [{ id: "trainer-aaron-directory", full_name: "Aaron", email: "", timing: "Full Time (09:30 AM - 06:30 PM)" }]
      : [];
  }, [myTrainers, trainersList, trainerReviews]);

  function canStudentReviewTrainer(trainer) {
    if (!trainer) return false;
    if (!trainer.id || String(trainer.id).startsWith("trainer-aaron-directory")) return false;
    const profileReviewEnabled = selfProfileLoaded
      ? studentCanReviewGlobal
      : Boolean(activeStudent?.can_review_trainer || studentCanReviewGlobal);
    if (profileReviewEnabled) return true;
    return enrolledCourseRows.some((e) => {
      if (!e.review_allowed) return false;
      const c = coursesById[e.course_id];
      if (!c) return false;
      const tName = (trainer.full_name || "").trim().toLowerCase();
      const inst = (c.instructor || "").trim().toLowerCase();
      return (
        c.trainer_id === trainer.id ||
        (tName && inst && (inst.includes(tName) || tName.includes(inst)))
      );
    });
  }

  const visibleStudentTrainerReviews = useMemo(
    () => trainerReviews.filter((r) => r.can_use_on_dashboard !== false),
    [trainerReviews]
  );

  function hasReviewedTrainer(trainer) {
    if (!trainer || !effectiveUser?.id) return false;
    return trainerReviews.some(
      (r) => r.student_id === effectiveUser.id && reviewMatchesTrainer(r, trainer)
    );
  }

  function getStudentCourseLabelForTrainer(trainer) {
    if (!trainer) return "";
    const tName = (trainer.full_name || "").trim().toLowerCase();
    const matched = courses.filter((c) => {
      if (!enrolledCourseIds.has(c.id)) return false;
      const inst = (c.instructor || "").trim().toLowerCase();
      return (
        c.trainer_id === trainer.id ||
        (tName && inst && (inst.includes(tName) || tName.includes(inst)))
      );
    });
    return matched.map((c) => c.name || c.code).filter(Boolean).join(", ");
  }

  async function handleSubmitTrainerReview({ trainerId, studentId, studentName, designation = "", degree = "", courseName = "", rating, reviewText }) {
    const matchedTrainer = trainersList.find((t) => t.id === trainerId);
    const alreadyReviewed = trainerReviews.some(
      (r) => r.student_id === studentId && reviewMatchesTrainer(r, matchedTrainer || { id: trainerId })
    );
    if (alreadyReviewed) {
      throw new Error("You have already submitted a review for this trainer. Only one review is allowed.");
    }

    const defaultCourseLabel = getStudentCourseLabelForTrainer(matchedTrainer);
    const courseLabel = String(courseName || "").trim() || defaultCourseLabel;
    const nowIso = new Date().toISOString();
    const cleanName = String(studentName || "").trim() || activeStudent?.full_name || "Student";
    const cleanDesignation = String(designation || "").trim();
    const cleanDegree = String(degree || "").trim();
    const cleanFeedback = String(reviewText || "").trim();
    if (!cleanName || !cleanDesignation || !cleanDegree || !courseLabel || !cleanFeedback) {
      throw new Error("All review fields (Name, Designation, Degree, Course, Rating, and Feedback) are required.");
    }
    const basePayload = {
      trainer_id: trainerId,
      student_id: studentId,
      student_name: cleanName,
      rating,
      review_text: cleanFeedback,
      updated_at: nowIso,
    };
    const extendedPayload = {
      ...basePayload,
      trainer_name: matchedTrainer?.full_name || "",
      reviewer_email: activeStudent?.email || effectiveUser?.email || "",
      designation: cleanDesignation,
      degree: cleanDegree,
      course_name: courseLabel,
      reviewed_at: nowIso,
      can_use_on_dashboard: true,
      dashboard_consent: "Yes",
      source: "portal",
    };

    let { error: insertErr } = await supabase
      .from("trainer_reviews")
      .insert(extendedPayload);

    // Graceful fallback if only the base 20261205000001 columns exist
    if (insertErr && /column/i.test(insertErr.message || "")) {
      ({ error: insertErr } = await supabase
        .from("trainer_reviews")
        .insert(basePayload));
    }
    if (insertErr) {
      if (insertErr.code === "23505" || /duplicate key/i.test(insertErr.message || "")) {
        throw new Error("You have already submitted a review for this trainer. Only one review is allowed.");
      }
      throw insertErr;
    }
    setNotice("Your rating and feedback have been saved and sent to your trainer's profile!");
    await loadPortal(false);
  }
  const enrolledInternCourses = useMemo(
    () => courses.filter((c) => enrolledCourseIds.has(c.id) && isInternshipCourse(c)),
    [courses, enrolledCourseIds]
  );
  const enrollmentByCourseId = useMemo(() => {
    const map = new Map();
    for (const row of enrolledCourseRows) {
      if (row?.course_id) map.set(row.course_id, row);
    }
    return map;
  }, [enrolledCourseRows]);
  const classCompletionSummary = useMemo(
    () =>
      getStudentCompletionSummary(enrolledCourseRows, {
        classes_completed: studentClassesCompletedGlobal || Boolean(activeStudent?.classes_completed),
      }),
    [enrolledCourseRows, studentClassesCompletedGlobal, activeStudent?.classes_completed]
  );
  const hasInternshipAccess = enrolledInternCourses.length > 0;
  const enrolledItCourses = useMemo(
    () => courses.filter((c) => enrolledCourseIds.has(c.id) && isLabEligibleCourse(c)),
    [courses, enrolledCourseIds]
  );
  const hasItLabAccess = enrolledItCourses.length > 0;
  const recommendedLabModes = useMemo(
    () => getCourseLabRecommendations(enrolledItCourses),
    [enrolledItCourses]
  );
  const visibleNotifications = useMemo(
    () => notifications.filter(isVisibleStudentNotification),
    [notifications]
  );

  const notifResumeGrant = useMemo(
    () => hasResumeNotificationGrant(notifications),
    [notifications]
  );

  const hasResumeAccess = useMemo(
    () => hasStudentResumeAccess(activeStudent, studentCanBuildResumeGlobal, selfProfileLoaded, notifResumeGrant),
    [activeStudent, studentCanBuildResumeGlobal, selfProfileLoaded, notifResumeGrant]
  );

  const visibleStudentNav = useMemo(
    () =>
      STUDENT_NAV.filter((item) => {
        if (item.label === "Code Lab" && !hasItLabAccess) return false;
        if (item.label === "Resume Builder" && !hasResumeAccess) return false;
        if (item.label === "Internships" && !hasInternshipAccess && activeView !== "Internships") return false;
        if (item.label === "Activity" && !activityEnabled) return false;
        return true;
      }),
    [hasItLabAccess, hasResumeAccess, hasInternshipAccess, activeView, activityEnabled]
  );

  useEffect(() => {
    if (!loading && activeView === "Code Lab" && !hasItLabAccess) {
      setActiveView("My learning");
    }
    if (!loading && activeView === "Resume Builder" && !hasResumeAccess) {
      setActiveView("My learning");
    }
    if (!loading && activitySettingsLoaded && activeView === "Activity" && !activityEnabled) {
      setActiveView("My learning");
    }
  }, [loading, activeView, hasItLabAccess, hasResumeAccess, activitySettingsLoaded, activityEnabled]);
  const requestByMaterial = useMemo(() => {
    const map = new Map();
    for (const r of (downloadRequests || [])) {
      if (!r.material_id) continue;
      const existing = map.get(r.material_id);
      if (!existing) {
        map.set(r.material_id, r);
        continue;
      }
      // If any request is approved, give approved priority
      if (existing.status === "approved") continue;
      if (r.status === "approved") {
        map.set(r.material_id, r);
      } else if (existing.status !== "pending" && r.status === "pending") {
        map.set(r.material_id, r);
      } else {
        const existingTime = new Date(existing.reviewed_at || existing.requested_at || 0).getTime();
        const rTime = new Date(r.reviewed_at || r.requested_at || 0).getTime();
        if (rTime > existingTime) {
          map.set(r.material_id, r);
        }
      }
    }
    return map;
  }, [downloadRequests]);

  const requestByTest = useMemo(() => {
    const map = new Map();
    for (const r of (downloadRequests || [])) {
      if (!r.assessment_id) continue;
      const existing = map.get(r.assessment_id);
      if (!existing) {
        map.set(r.assessment_id, r);
        continue;
      }
      // If any request is approved, give approved priority
      if (existing.status === "approved") continue;
      if (r.status === "approved") {
        map.set(r.assessment_id, r);
      } else if (existing.status !== "pending" && r.status === "pending") {
        map.set(r.assessment_id, r);
      } else {
        const existingTime = new Date(existing.reviewed_at || existing.requested_at || 0).getTime();
        const rTime = new Date(r.reviewed_at || r.requested_at || 0).getTime();
        if (rTime > existingTime) {
          map.set(r.assessment_id, r);
        }
      }
    }
    return map;
  }, [downloadRequests]);

  const requestByNote = useMemo(() => {
    const map = new Map();
    for (const r of (downloadRequests || [])) {
      if (!r.note_id) continue;
      const existing = map.get(r.note_id);
      if (!existing) {
        map.set(r.note_id, r);
        continue;
      }
      if (existing.status === "approved") continue;
      if (r.status === "approved") {
        map.set(r.note_id, r);
      } else if (existing.status !== "pending" && r.status === "pending") {
        map.set(r.note_id, r);
      } else {
        const existingTime = new Date(existing.reviewed_at || existing.requested_at || 0).getTime();
        const rTime = new Date(r.reviewed_at || r.requested_at || 0).getTime();
        if (rTime > existingTime) {
          map.set(r.note_id, r);
        }
      }
    }
    return map;
  }, [downloadRequests]);
  const unreadMessages = messages.filter((message) => message.sender_id !== effectiveUser?.id && !message.read_at).length;
  const permittedAssignmentIds = useMemo(() => {
    return new Set(assignmentRecipients.filter((r) => r.student_id === effectiveUser?.id).map((r) => r.assignment_id));
  }, [assignmentRecipients, effectiveUser?.id]);

  const assignmentsWithAnyRecipients = useMemo(() => {
    return new Set(assignmentRecipients.map((r) => r.assignment_id));
  }, [assignmentRecipients]);

  const allowedAssignments = useMemo(() => {
    return assignments.filter((item) => {
      // If student has a submission, show it
      if (submissionByAssignment.has(item.id)) return true;
      // If this assignment was explicitly assigned to specific student(s) individually
      if (assignmentsWithAnyRecipients.has(item.id)) {
        return permittedAssignmentIds.has(item.id);
      }
      // Strictly isolate course-linked assignments to enrolled courses
      if (item.course_id) {
        return enrolledCourseIds.has(item.course_id);
      }
      return enrolledCourseIds.size > 0;
    });
  }, [assignments, submissionByAssignment, assignmentsWithAnyRecipients, permittedAssignmentIds, enrolledCourseIds]);

  const filteredAssignments = allowedAssignments.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(query.trim().toLowerCase()));
  const allowedTests = useMemo(() => {
    return tests.filter((item) => {
      // If student has an attempt, show it (e.g. past submitted test)
      if (attemptByTest.has(item.id)) return true;
      // If explicitly permitted to this student
      if (permittedAssessmentIds.has(item.id)) return true;
      return false;
    });
  }, [tests, permittedAssessmentIds, attemptByTest]);
  const filteredTests = allowedTests.filter((item) => `${item.title} ${item.description || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const filteredConversations = conversations.filter((item) => item.subject.toLowerCase().includes(query.trim().toLowerCase()));
  const activeConversation = conversations.find((item) => item.id === selectedConversation);
  const currentThread = messages.filter((item) => item.conversation_id === selectedConversation);
  const currentTest = allowedTests.find((item) => item.id === selectedTest);
  const currentQuestions = questions.filter((item) => item.assessment_id === selectedTest);
  const currentAttempt = attemptByTest.get(selectedTest);

  async function openSecureViewer({ title, subtitle, url, filePath, fileName, fileType, bodyText = "", materialId, testId, noteId, assignmentId, downloadStatusOverride = null }) {
    let finalUrl = url || "";
    let directDownload = null;
    if (assignmentId) {
      setAssignmentPreviewError("");
      setError("");
    }

    if (filePath) {
      let resolved;
      try {
        resolved = await resolveStorageSignedUrl(supabase, filePath, url || "");
      } catch (previewErr) {
        const message = previewErr?.message || "Could not open the assignment question document.";
        if (assignmentId) setAssignmentPreviewError(message);
        else setError(message);
        return;
      }
      if (resolved) {
        finalUrl = resolved;
        directDownload = resolved;
      } else if (!url && !bodyText) {
        const message = "This uploaded file could not be found in cloud storage. Please ask your instructor or admin to re-upload it.";
        if (assignmentId) setAssignmentPreviewError(message);
        else setError(message);
        return;
      }
    } else if (url) {
      directDownload = getDriveDownloadExportUrl(url) || url;
    }

    const existingRequest = pickPreferredRequest(
      materialId ? requestByMaterial.get(materialId) : null,
      noteId ? requestByNote.get(noteId) : null,
      testId ? requestByTest.get(testId) : null
    );
    const isUploadedFile = Boolean(filePath);
    const downloadStatus = assignmentId
      ? assignmentDownloadPermissionIds.has(assignmentId) ? "approved" : "rejected"
      : resolveEffectiveDownloadStatus(existingRequest, isUploadedFile, downloadStatusOverride);

    setViewingDocument({
      title,
      subtitle,
      url: finalUrl,
      filePath,
      isUploadedFile,
      directDownloadUrl: directDownload,
      fileName: fileName || filePath || title || "",
      fileType: fileType || "",
      bodyText: bodyText || "",
      materialId,
      testId,
      noteId,
      assignmentId,
      downloadStatus,
    });
  }

  // Keep viewingDocument's downloadStatus immediately in sync with latest downloadRequests
  useEffect(() => {
    if (!viewingDocument) return;
    const currentReq = pickPreferredRequest(
      viewingDocument.materialId ? requestByMaterial.get(viewingDocument.materialId) : null,
      viewingDocument.noteId ? requestByNote.get(viewingDocument.noteId) : null,
      viewingDocument.testId ? requestByTest.get(viewingDocument.testId) : null
    );
    const isUploadedFile = Boolean(viewingDocument.isUploadedFile || viewingDocument.filePath);
    const currentStatus = viewingDocument.assignmentId
      ? assignmentDownloadPermissionIds.has(viewingDocument.assignmentId) ? "approved" : "rejected"
      : resolveEffectiveDownloadStatus(currentReq, isUploadedFile);
    if (currentStatus !== (viewingDocument.downloadStatus || null)) {
      setViewingDocument((curr) => (curr ? { ...curr, downloadStatus: currentStatus } : null));
    }
  }, [assignmentDownloadPermissionIds, downloadRequests, requestByMaterial, requestByNote, requestByTest, viewingDocument]);

  async function submitDownloadRequest(materialId, testId, reason = "", noteId = null) {
    setBusy(true);
    setError("");
    const targetStudentId = effectiveUser?.id;
    const singleNoteId = materialId || testId ? null : noteId;
    try {
      let savedReq = null;

      if (isAdminPreview && targetStudentId && targetStudentId !== user?.id) {
        // In Admin Preview Mode, insert/update for the selected student rather than auth.uid() (admin)
        const matchCol = materialId ? "material_id" : singleNoteId ? "note_id" : "assessment_id";
        const matchVal = materialId || singleNoteId || testId;
        const { data: existingRow } = await supabase
          .from("download_requests")
          .select("*")
          .eq("student_id", targetStudentId)
          .eq(matchCol, matchVal)
          .maybeSingle();

        if (existingRow) {
          const nextStatus = existingRow.status === "approved" ? "approved" : "pending";
          const { data: updated, error: updErr } = await supabase
            .from("download_requests")
            .update({
              status: nextStatus,
              reason: reason || existingRow.reason || "",
              requested_at: new Date().toISOString(),
            })
            .eq("id", existingRow.id)
            .select()
            .single();
          if (updErr) throw updErr;
          savedReq = updated;
        } else {
          const { data: inserted, error: insErr } = await supabase
            .from("download_requests")
            .insert({
              student_id: targetStudentId,
              material_id: materialId || null,
              assessment_id: testId || null,
              ...(singleNoteId ? { note_id: singleNoteId } : {}),
              reason: reason || "",
              status: "pending",
              requested_at: new Date().toISOString(),
            })
            .select()
            .single();
          if (insErr) throw insErr;
          savedReq = inserted;
        }
      } else {
        const rpcParams = {
          p_material_id: materialId || null,
          p_assessment_id: testId || null,
          p_reason: reason || "",
          ...(singleNoteId ? { p_note_id: singleNoteId } : {}),
        };

        const { data: rpcData, error: reqError } = await supabase.rpc("request_download", rpcParams);
        if (!reqError) {
          savedReq = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        } else {
          // Fallback direct insert/update when note_id RPC overload is not applied yet
          const matchCol = materialId ? "material_id" : singleNoteId ? "note_id" : testId ? "assessment_id" : null;
          const matchVal = materialId || singleNoteId || testId;
          if (matchCol && matchVal && targetStudentId) {
            const { data: existingRow } = await supabase
              .from("download_requests")
              .select("*")
              .eq("student_id", targetStudentId)
              .eq(matchCol, matchVal)
              .maybeSingle();

            if (existingRow) {
              if (existingRow.status === "approved") {
                savedReq = existingRow;
              } else {
                const { data: upd, error: updErr } = await supabase
                  .from("download_requests")
                  .update({
                    status: "pending",
                    reason: reason || existingRow.reason || "",
                    requested_at: new Date().toISOString(),
                  })
                  .eq("id", existingRow.id)
                  .select()
                  .single();
                if (updErr) throw reqError;
                savedReq = upd;
              }
            } else {
              const { data: ins, error: directErr } = await supabase
                .from("download_requests")
                .insert({
                  student_id: targetStudentId,
                  material_id: materialId || null,
                  assessment_id: testId || null,
                  ...(singleNoteId ? { note_id: singleNoteId } : {}),
                  reason: reason || "",
                  status: "pending",
                })
                .select()
                .single();
              if (directErr) throw reqError;
              savedReq = ins;
            }
          } else {
            throw reqError;
          }
        }
      }

      if (savedReq) {
        setDownloadRequests((prev) => [savedReq, ...prev.filter((r) => r.id !== savedReq.id)]);
      }

      const resolvedStatus = savedReq?.status || "pending";
      setNotice(
        resolvedStatus === "approved"
          ? "Download access is already approved for this document."
          : "Download request sent to administrator. Once approved, the download button will unlock."
      );
      await loadPortal(false);
      if (viewingDocument) {
        setViewingDocument((curr) => (curr ? { ...curr, downloadStatus: resolvedStatus } : null));
      }
    } catch (err) {
      setError(`Could not send request: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function markExternalTestCompleted(testId) {
    setBusy(true);
    setError("");
    try {
      const { error: submitError } = await supabase.rpc("student_complete_external_assessment", {
        p_assessment_id: testId,
      });
      if (submitError) throw submitError;
      setNotice("Exam marked as submitted! Your instructor has received your completion status.");
      if (viewingDocument && viewingDocument.testId === testId) {
        setViewingDocument(null);
      }
      await loadPortal();
    } catch (err) {
      setError(`Could not mark test as completed: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function downloadApprovedItem(material) {
    try {
      setBusy(true);
      setError("");
      setNotice(`Starting download for “${material.title || "document"}”…`);

      if (material.file_path) {
        await triggerDocumentDownload(
          supabase,
          material.file_path,
          material.file_name || `${material.title || "document"}.pdf`,
          material.drive_url ? (getDriveDownloadExportUrl(material.drive_url) || material.drive_url) : ""
        );
        setNotice(`Download started for “${material.title || "document"}”!`);
        return;
      }

      if (material.drive_url) {
        const downloadUrl = getDriveDownloadExportUrl(material.drive_url) || material.drive_url;
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
        setNotice(`Download link opened for “${material.title || "document"}”.`);
        return;
      }

      throw new Error("No file or Drive URL is attached to this material.");
    } catch (err) {
      console.error("Download error:", err);
      setError(`Download error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleTaskStatus(taskId, currentStatus) {
    const nextStatus = currentStatus === "completed" ? "assigned" : "completed";
    setBusy(true);
    try {
      const { error: updateErr } = await supabase
        .from("student_notes")
        .update({ status: nextStatus })
        .eq("id", taskId);
      if (updateErr) {
        console.warn("Could not update task status:", updateErr.message);
      }
      setNotes((prev) =>
        prev.map((n) => (n.id === taskId ? { ...n, status: nextStatus } : n))
      );
      setNotice(nextStatus === "completed" ? "Task marked as completed!" : "Task marked as assigned.");
    } catch (err) {
      console.warn(err);
    } finally {
      setBusy(false);
    }
  }

  function navigate(view) {
    setActiveView(view);
    try {
      localStorage.setItem("student_active_view", view);
      window.location.hash = view.toLowerCase().replace(/[^a-z0-9]/g, "-");
    } catch {}
    setQuery("");
    setNotice("");
    setError("");
    setMobileNavOpen(false);
  }

  async function submitAssignment(event, assignment) {
    event.preventDefault();
    const previous = submissionByAssignment.get(assignment.id);
    if (previous?.file_path) {
      setSubmissionDraft(null);
      setError("This assignment is already submitted and closed. Contact your instructor or admin if it needs to be reset.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const allowFileStorage = assignment.store_submission_in_storage !== false && assignment.submission_mode !== "link";
    let subMode = String(formData.get("submission_type") || submissionModeByAssignment[assignment.id] || "file");
    if (!allowFileStorage) subMode = "link";
    else if (assignment.submission_mode === "file") subMode = "file";
    const answerText = String(formData.get("answer_text") ?? "").trim();
    const linkUrl = String(formData.get("submission_link") ?? "").trim();
    const formFile = formData.get("attachment");
    const pickedFile = selectedFileByAssignment[assignment.id];
    const actualFile =
      pickedFile instanceof File && pickedFile.size > 0
        ? pickedFile
        : formFile instanceof File && formFile.size > 0
        ? formFile
        : null;

    if (subMode === "link" && !linkUrl && (!allowFileStorage && !answerText)) {
      setError("Please provide a valid URL link (e.g. Google Drive, GitHub repo, or external URL) or written notes.");
      return;
    }
    if (assignment.submission_mode === "file" && !actualFile && !submissionByAssignment.get(assignment.id)?.file_path) {
      setError("Please upload your assignment file so it can be saved in cloud storage.");
      return;
    }
    if (subMode === "file" && !actualFile && !submissionByAssignment.get(assignment.id)?.file_path && !answerText) {
      setError("Please attach a document (PDF, DOCX, ZIP, image) or write a response.");
      return;
    }
    if (actualFile && actualFile.size > MAX_FILE_SIZE) {
      setError("File exceeds 10 MB limit.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    const submissionStudentId = (isAdminPreview && activeStudent?.id) ? activeStudent.id : (user?.id || effectiveUser?.id);
    let uploadedPath = null;
    try {
      if (actualFile && subMode === "file") {
        const safeName = actualFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const folderId = submissionStudentId || user?.id || effectiveUser?.id;
        const objectPath = `${folderId}/${assignment.id}/${generateSafeUuid()}-${safeName}`;
        const contentType = actualFile.type || "application/octet-stream";

        const { error: uploadError } = await supabase.storage
          .from("assignment-files")
          .upload(objectPath, actualFile, { contentType, upsert: true });

        if (!uploadError) {
          // Store relative `<student_id>/<assignment_id>/...` path without bucket prefix so
          // Postgres check constraint `split_part(file_path, '/', 1) = student_id::text` passes.
          uploadedPath = objectPath;
        } else {
          console.warn("assignment-files upload warning, trying course-materials fallback:", uploadError.message);
          const fallbackPath = `${folderId}/${assignment.id}/submissions/${generateSafeUuid()}-${safeName}`;
          const { error: cmErr } = await supabase.storage
            .from("course-materials")
            .upload(fallbackPath, actualFile, { contentType, upsert: true });

          if (!cmErr) {
            uploadedPath = fallbackPath;
          } else if (actualFile.size <= 4 * 1024 * 1024) {
            uploadedPath = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(actualFile);
            });
          }
          if (!uploadedPath) throw uploadError;
        }
      }

      const existingCleanFilePath = previous?.file_path
        ? previous.file_path.replace(/^assignment-files:/, "")
        : null;

      const submissionPayload = {
        assignment_id: assignment.id,
        student_id: submissionStudentId,
        answer_text: answerText || (subMode === "link" ? linkUrl : "") || (uploadedPath ? "(File attachment)" : "Submitted coursework"),
        submission_type: subMode === "link" ? "Link" : "File",
        submission_link: subMode === "link" ? linkUrl : (previous?.submission_link || null),
        file_path: uploadedPath || (subMode === "file" ? existingCleanFilePath : null),
        status: "Completed",
        submitted_at: new Date().toISOString(),
      };

      let { error: saveError } = await supabase
        .from("assignment_submissions")
        .upsert(submissionPayload, { onConflict: "assignment_id,student_id" });

      if (saveError && (saveError.message?.includes("row-level security") || saveError.code === "42501")) {
        console.warn("Upsert RLS issue, trying update or insert directly:", saveError.message);
        if (previous?.id) {
          const updateRes = await supabase
            .from("assignment_submissions")
            .update(submissionPayload)
            .eq("id", previous.id);
          saveError = updateRes.error;
        } else {
          const insertRes = await supabase
            .from("assignment_submissions")
            .insert(submissionPayload);
          saveError = insertRes.error;
        }
      }

      if (saveError) {
        if (uploadedPath && !uploadedPath.startsWith("data:")) {
          const loc = parseStorageLocation(uploadedPath, "assignment-files");
          if (loc.cleanPath) await supabase.storage.from(loc.bucket).remove([loc.cleanPath]).catch(() => {});
        }
        throw saveError;
      }
      if (uploadedPath && previous?.file_path && !previous.file_path.startsWith("data:")) {
        const prevLoc = parseStorageLocation(previous.file_path, "assignment-files");
        if (prevLoc.cleanPath) await supabase.storage.from(prevLoc.bucket).remove([prevLoc.cleanPath]).catch(() => {});
      }
      setSubmissionDraft(null);
      setSelectedFileByAssignment((prev) => {
        const next = { ...prev };
        delete next[assignment.id];
        return next;
      });
      if (event?.currentTarget?.reset) event.currentTarget.reset();
      setNotice(
        uploadedPath
          ? "Assignment submitted! Your file is saved in Cloud Storage and this assignment is now closed."
          : "Assignment submitted successfully! Status automatically changed to Completed."
      );
      // Optimistic instant state update to prevent any render lag or blank screen
      setSubmissions((prev) => {
        const filtered = prev.filter((s) => !(s.assignment_id === assignment.id && s.student_id === submissionStudentId));
        return [{ id: previous?.id || generateSafeUuid(), ...submissionPayload }, ...filtered];
      });
      await loadPortal(false);
    } catch (requestError) {
      setError(requestError.message || "Your assignment could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCodeLabToAssignment({
    assignmentId,
    fileName,
    mimeType,
    codeContent,
    stdout,
    stderr,
    runOk,
    languageLabel,
    note,
  }) {
    const assignment = allowedAssignments.find((a) => a.id === assignmentId);
    if (!assignment) throw new Error("Selected assignment is not available.");
    const previous = submissionByAssignment.get(assignment.id);
    if (previous?.file_path) {
      throw new Error("This assignment is already submitted and closed.");
    }

    const submissionStudentId =
      isAdminPreview && activeStudent?.id ? activeStudent.id : user?.id || effectiveUser?.id;
    if (!submissionStudentId) throw new Error("Student account session is missing.");

    const allowFileStorage =
      assignment.store_submission_in_storage !== false && assignment.submission_mode !== "link";
    const subMode = allowFileStorage ? "file" : "link";

    const safeFileName = String(fileName || "solution.txt").replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `${submissionStudentId}/${assignment.id}/${generateSafeUuid()}-${safeFileName}`;
    const answerLines = [
      `[Submitted via LearnForge Code Lab (${languageLabel || "Code"})]`,
      note ? `Notes: ${note}` : "",
      stdout ? `\n--- Execution Output ---\n${stdout}` : "",
      stderr ? `\n--- Errors / Stderr ---\n${stderr}` : "",
      !allowFileStorage ? `\n--- Source Code (${safeFileName}) ---\n${codeContent}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    setBusy(true);
    setError("");
    setNotice("");
    let uploadedPath = null;

    try {
      if (allowFileStorage) {
        const headerComment =
          stdout || runOk !== null
            ? `\n\n/* Code Lab Run (${runOk === false ? "Error" : "Executed"}):\n${(stdout || stderr || "").slice(0, 2000)}\n*/`
            : "";
        const payloadText = `${codeContent}${headerComment}`;
        const codeFile = new File([payloadText], safeFileName, {
          type: mimeType || "text/plain;charset=utf-8",
        });

        const { error: uploadError } = await supabase.storage
          .from("assignment-files")
          .upload(objectPath, codeFile, {
            contentType: mimeType || "text/plain;charset=utf-8",
            upsert: true,
          });

        if (!uploadError) {
          uploadedPath = objectPath;
        } else {
          const fallbackPath = `${submissionStudentId}/${assignment.id}/submissions/${generateSafeUuid()}-${safeFileName}`;
          const { error: cmErr } = await supabase.storage
            .from("course-materials")
            .upload(fallbackPath, codeFile, {
              contentType: mimeType || "text/plain;charset=utf-8",
              upsert: true,
            });
          if (cmErr) throw uploadError;
          uploadedPath = fallbackPath;
        }
      }

      const submissionPayload = {
        assignment_id: assignment.id,
        student_id: submissionStudentId,
        answer_text: answerLines || `Submitted ${safeFileName} from Code Lab`,
        submission_type: subMode === "link" ? "Link" : "File",
        submission_link: subMode === "link" ? "https://codelab.learnforge.local/inline" : null,
        file_path: uploadedPath,
        status: "Completed",
        submitted_at: new Date().toISOString(),
      };

      let { error: saveError } = await supabase
        .from("assignment_submissions")
        .upsert(submissionPayload, { onConflict: "assignment_id,student_id" });

      if (saveError && (saveError.message?.includes("row-level security") || saveError.code === "42501")) {
        if (previous?.id) {
          const updateRes = await supabase
            .from("assignment_submissions")
            .update(submissionPayload)
            .eq("id", previous.id);
          saveError = updateRes.error;
        } else {
          const insertRes = await supabase
            .from("assignment_submissions")
            .insert(submissionPayload);
          saveError = insertRes.error;
        }
      }

      if (saveError) {
        if (uploadedPath) {
          const loc = parseStorageLocation(uploadedPath, "assignment-files");
          if (loc.cleanPath) await supabase.storage.from(loc.bucket).remove([loc.cleanPath]).catch(() => {});
        }
        throw saveError;
      }

      setNotice(
        uploadedPath
          ? `Code Lab file "${safeFileName}" submitted for "${assignment.title}" and stored in Cloud Storage!`
          : `Code Lab solution submitted for "${assignment.title}"!`
      );
      setSubmissions((prev) => {
        const filtered = prev.filter(
          (s) => !(s.assignment_id === assignment.id && s.student_id === submissionStudentId)
        );
        return [{ id: previous?.id || generateSafeUuid(), ...submissionPayload }, ...filtered];
      });
      await loadPortal(false);
    } finally {
      setBusy(false);
    }
  }

  async function openSubmissionFile(path) {
    if (!path) return;
    setError("");
    try {
      await triggerDocumentDownload(
        supabase,
        path,
        getSubmissionFileName(path, "submitted-document"),
        "",
        "assignment-files"
      );
    } catch (err) {
      setError(err?.message || "Could not open submitted file.");
    }
  }

  async function removeSubmissionFile(assignment, submission) {
    if (!submission?.file_path) return;
    setError("This assignment is closed after file submission. Only an administrator or trainer can remove uploaded files.");
    return;
  }

  async function handleOpenCompletedReview(test) {
    setBusy(true);
    setError("");
    try {
      const { data, error: revErr } = await supabase.rpc("get_assessment_review", {
        p_assessment_id: test.id,
      });
      if (revErr) throw revErr;
      setActiveReviewData(data);
      setSelectedTest(test.id);
      setActiveTestMode("review");
    } catch (err) {
      setError(err.message || "Could not load answer review.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenScoreCardPreview(test, attempt) {
    if (!test || !attempt) return;
    setLoadingScoreCardId(test.id);
    setError("");
    try {
      let reviewQuestions = [];
      if (!test.external_url) {
        try {
          const { data } = await supabase.rpc("get_assessment_review", {
            p_assessment_id: test.id,
          });
          if (Array.isArray(data?.questions)) {
            reviewQuestions = data.questions;
          }
        } catch {
          // fallback cleanly to summary without question table if unavailable
        }
      }
      const courseName = test.course_id ? coursesById[test.course_id]?.name || "" : "";
      const summary = buildScoreCardSummary({
        assessment: test,
        attempt,
        studentProfile: {
          full_name: activeStudent?.full_name || "",
          email: activeStudent?.email || "",
        },
        courseName,
        reviewQuestions,
      });
      setPreviewScoreCardSummary(summary);
    } catch (err) {
      setError(err.message || "Could not load Score Card.");
    } finally {
      setLoadingScoreCardId("");
    }
  }

  async function handleDownloadScoreCard(test, attempt) {
    if (!test || !attempt) return;
    setDownloadingScoreCardId(test.id);
    setError("");
    try {
      let reviewQuestions = [];
      if (!test.external_url) {
        try {
          const { data } = await supabase.rpc("get_assessment_review", {
            p_assessment_id: test.id,
          });
          if (Array.isArray(data?.questions)) {
            reviewQuestions = data.questions;
          }
        } catch {
          // fallback cleanly to summary without question table if unavailable
        }
      }
      const courseName = test.course_id ? coursesById[test.course_id]?.name || "" : "";
      const summary = buildScoreCardSummary({
        assessment: test,
        attempt,
        studentProfile: {
          full_name: activeStudent?.full_name || "",
          email: activeStudent?.email || "",
        },
        courseName,
        reviewQuestions,
      });
      await downloadScoreCardPdf(summary);
      setNotice(`LearnForge Score Card PDF downloaded for "${test.title}".`);
    } catch (err) {
      setError(err.message || "Could not generate Score Card PDF.");
    } finally {
      setDownloadingScoreCardId("");
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const body = messageDraft.trim();
    const subject = newSubject.trim();
    if (!body || (!selectedConversation && !subject)) return;
    setBusy(true);
    setError("");
    setNotice("");
    let conversationId = selectedConversation;
    const senderId = user?.id || effectiveUser?.id;
    const convStudentId = (isAdminPreview && activeStudent?.id) ? activeStudent.id : (user?.id || effectiveUser?.id);

    if (!conversationId) {
      const { data: conversation, error: conversationError } = await supabase.from("conversations")
        .insert({ student_id: convStudentId, subject }).select("id, subject, created_at").single();
      if (conversationError) {
        setError(conversationError.message);
        setBusy(false);
        return;
      }
      conversationId = conversation.id;
      setConversations((prev) => [conversation, ...prev]);
    }
    const { data: sentMsg, error: messageError } = await supabase.from("messages").insert({
      conversation_id: conversationId,
      sender_id: senderId,
      body,
    }).select("id, conversation_id, sender_id, body, read_at, created_at").single();
    if (messageError) {
      setError(messageError.message);
    } else {
      if (sentMsg) {
        setMessages((prev) => (prev.some((m) => m.id === sentMsg.id) ? prev : [...prev, sentMsg]));
      }
      setMessageDraft("");
      setNewSubject("");
      setSelectedConversation(conversationId);
      setNotice("Your message was sent.");
      await loadPortal();
    }
    setBusy(false);
  }

  function renderAssignments() {
    const displayedAssignments = filterItemsByCourseSelection(filteredAssignments, courseDrilldownId);
    return (
      <CourseDrilldownShell
        moduleKey="assignments"
        courses={studentHubCourses}
        fallbackCourses={courses}
        items={filteredAssignments}
        getItemDone={(item) => submissionByAssignment.has(item.id)}
        selectedCourseId={courseDrilldownId}
        onSelectCourse={setCourseDrilldownId}
        searchQuery={query}
      >
      <section className="portal-list">
        {displayedAssignments.map((assignment) => {
          const submission = submissionByAssignment.get(assignment.id);
          const canDownloadQuestion = assignmentDownloadPermissionIds.has(assignment.id);
          const closed = isPast(assignment.due_at);
          const isFileSubmittedClosed = Boolean(submission?.file_path);
          const editing = submissionDraft === assignment.id && !isFileSubmittedClosed;
          const isCompleted = !!submission || submission?.status === "Completed";
          const allowFileStorage = assignment.store_submission_in_storage !== false && assignment.submission_mode !== "link";
          const requiredMode = assignment.submission_mode === "file" ? "file" : !allowFileStorage ? "link" : null;
          const currentMode = requiredMode || submissionModeByAssignment[assignment.id] || (submission?.submission_type === "Link" || submission?.submission_link ? "link" : "file");

          return (
            <article className="card portal-item student-assignment-card" key={assignment.id}>
              <div className="portal-item-heading">
                <span className="portal-item-icon assignment"><BookOpen size={17} /></span>
                <span className="portal-item-title">
                  <strong>{assignment.title}</strong>
                  <small><CalendarClock size={12} />Due {dateLabel(assignment.due_at)}</small>
                </span>
                <span
                  className={`badge student-assignment-status-badge ${isCompleted ? "green" : closed ? "rose" : "amber"}`}
                >
                  {isFileSubmittedClosed ? <Lock size={12} /> : isCompleted ? <CheckCircle2 size={12} /> : <Clock3 size={12} />}
                  {isFileSubmittedClosed ? "Submitted · Closed" : isCompleted ? "Completed" : closed ? "Past Due" : "Pending"}
                </span>
              </div>

              {assignment.description && <p className="portal-description">{assignment.description}</p>}

              {/* Instructor Question Paper / Reference File */}
              {(assignment.question_file_path || assignment.question_url) && (
                <div className="student-question-box">
                  <div className="student-question-meta">
                    <Paperclip size={15} className="student-question-icon" />
                    <div className="min-w-0">
                      <strong className="student-question-title">
                        {assignment.question_file_name || "Assignment Question Document"}
                      </strong>
                      <small className="student-question-sub">
                        Provided by instructor for your assignment questions
                      </small>
                    </div>
                  </div>
                  <div className="student-question-actions">
                    <button
                      type="button"
                      className="button primary compact"
                      onClick={() =>
                        openSecureViewer({
                          title: assignment.question_file_name || `${assignment.title} · Questions`,
                          subtitle: coursesById[assignment.course_id]
                            ? `${coursesById[assignment.course_id].code} · Question Sheet`
                            : "Assignment Question Sheet",
                          url: assignment.question_url,
                          filePath: assignment.question_file_path,
                          fileName: assignment.question_file_name,
                          fileType: assignment.question_file_type,
                          assignmentId: assignment.id,
                        })
                      }
                    >
                      <Eye size={13} /> View Questions
                    </button>
                    {assignment.question_file_path && (
                      <button
                        type="button"
                        className="button compact"
                        disabled={!canDownloadQuestion}
                        title={canDownloadQuestion ? "Download assignment question paper" : "Ask your administrator to grant download access"}
                        onClick={() =>
                          triggerDocumentDownload(
                            supabase,
                            assignment.question_file_path,
                            assignment.question_file_name || "assignment_questions",
                            assignment.question_url
                          ).catch((err) => setError(err.message))
                        }
                      >
                        {canDownloadQuestion ? <Download size={13} /> : <Lock size={13} />}
                        {canDownloadQuestion ? "Download" : "Download Locked"}
                      </button>
                    )}
                    {assignment.question_url && (
                      canDownloadQuestion ? (
                        <a
                          className="button compact"
                          href={assignment.question_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={13} /> Open Link
                        </a>
                      ) : (
                        <button
                          className="button compact"
                          type="button"
                          disabled
                          title="Ask your administrator to grant download access"
                        >
                          <Lock size={13} /> Link Locked
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Submission Receipt */}
              {submission && (
                <div className="submission-receipt assignment-completion-card">
                  <div className="assignment-completion-head">
                    <div className="assignment-completion-status">
                      <CheckCircle2 size={16} className="assignment-completion-icon" />
                      <span className="assignment-completion-title">
                        Status: Completed · Submitted {submission?.submitted_at ? dateLabel(submission.submitted_at, "Recently") : "Recently"}
                      </span>
                      <span className="badge blue" style={{ fontSize: "10.5px" }}>
                        {submission.submission_type || (submission.submission_link ? "URL Link" : "File Upload")}
                      </span>
                    </div>
                    {submission.grade !== null && submission.grade !== undefined && (
                      <span className="badge green" style={{ fontSize: "12px", fontWeight: 800 }}>
                        Grade: {submission.grade} / {assignment.total_marks || 100} pts
                      </span>
                    )}
                  </div>

                  <div className="student-submission-files">
                    {submission.submission_link && (
                      <a
                        href={submission.submission_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="button compact student-submission-url-btn"
                      >
                        <ExternalLink size={13} /> Open Submitted URL ({String(submission.submission_link || "").slice(0, 32)}...)
                      </a>
                    )}
                    {submission.file_path && (
                      <div className="student-submission-file-actions">
                        <button
                          className="button compact assignment-download-btn"
                          type="button"
                          onClick={() => openSubmissionFile(submission.file_path)}
                        >
                          <Download size={13} /> Download
                        </button>
                      </div>
                    )}
                  </div>

                  {isFileSubmittedClosed && (
                    <div className="assignment-closed-banner">
                      <Lock size={13} className="shrink-0" />
                      <span>
                        Assignment closed — your submitted file has been stored securely in Cloud Storage.
                      </span>
                    </div>
                  )}

                  {submission.answer_text && submission.submission_type === "File" && (
                    <p className="assignment-completion-note">
                      <strong>Note:</strong> {submission.answer_text}
                    </p>
                  )}

                  {submission.feedback && (
                    <div className="assignment-completion-feedback">
                      <strong>Instructor Feedback:</strong> {submission.feedback}
                    </div>
                  )}
                </div>
              )}

              {!closed && !submission?.graded_at && !isFileSubmittedClosed && (
                <div className="student-submission-cta" style={{ marginTop: "12px" }}>
                  <button
                    className="button"
                    type="button"
                    onClick={() => setSubmissionDraft(editing ? null : assignment.id)}
                  >
                    {submission ? "Update submission" : "Submit assignment"}
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* Submission Form with File Upload (Cloud Storage) OR URL Link */}
              {editing && (
                <form
                  className="portal-form student-submission-form"
                  onSubmit={(event) => submitAssignment(event, assignment)}
                >
                  <div style={{ marginBottom: "12px" }}>
                    <span className="student-submission-method-label">
                      Submission Method {assignment.submission_mode === "file" ? "(Cloud Storage File Upload Required)" : !allowFileStorage ? "(URL Link / Text Response)" : "(Choose one)"}:
                    </span>
                    <div className="student-submission-methods">
                      {allowFileStorage && (
                        <button
                          type="button"
                          className={`button compact ${currentMode === "file" ? "primary" : ""}`}
                          onClick={() => setSubmissionModeByAssignment((prev) => ({ ...prev, [assignment.id]: "file" }))}
                        >
                          <Upload size={13} /> File Upload (Stored in Cloud Storage)
                        </button>
                      )}
                      {assignment.submission_mode !== "file" && (
                        <button
                          type="button"
                          className={`button compact ${currentMode === "link" ? "primary" : ""}`}
                          onClick={() => setSubmissionModeByAssignment((prev) => ({ ...prev, [assignment.id]: "link" }))}
                        >
                          <ExternalLink size={13} /> Direct URL Link (Google Drive / GitHub)
                        </button>
                      )}
                    </div>
                    <input type="hidden" name="submission_type" value={currentMode} />
                  </div>

                  {currentMode === "link" ? (
                    <label className="form-field">
                      <span>Direct URL Link (Google Drive, GitHub repo, external URL) *</span>
                      <input
                        type="url"
                        name="submission_link"
                        required
                        defaultValue={submission?.submission_link || ""}
                        placeholder="https://drive.google.com/... or https://github.com/..."
                        style={{ fontSize: "13px" }}
                      />
                    </label>
                  ) : (
                    <div>
                      <label className="file-drop">
                        <Upload size={16} />
                        <span>
                          {selectedFileByAssignment[assignment.id]
                            ? `Selected: ${selectedFileByAssignment[assignment.id].name}`
                            : "Attach completed document"}
                          <small>
                            {selectedFileByAssignment[assignment.id]
                              ? `${(selectedFileByAssignment[assignment.id].size / 1024).toFixed(0)} KB · Ready to submit`
                              : "PDF, DOC, DOCX, ZIP, TXT, Office, or Image · Up to 10 MB"}
                          </small>
                        </span>
                        <input
                          name="attachment"
                          type="file"
                          accept=".pdf,.doc,.docx,.zip,.txt,.csv,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/zip,text/plain,image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            setSelectedFileByAssignment((prev) => ({ ...prev, [assignment.id]: f }));
                          }}
                        />
                      </label>
                      {selectedFileByAssignment[assignment.id] && (
                        <small style={{ display: "inline-flex", alignItems: "center", gap: "8px", marginTop: "6px", color: "#15803d", fontWeight: 600 }}>
                          <CheckCircle2 size={12} /> File attached: {selectedFileByAssignment[assignment.id].name}
                          <button
                            type="button"
                            className="text-link"
                            style={{ fontSize: "11px", color: "#991b1b" }}
                            onClick={() =>
                              setSelectedFileByAssignment((prev) => {
                                const next = { ...prev };
                                delete next[assignment.id];
                                return next;
                              })
                            }
                          >
                            Clear
                          </button>
                        </small>
                      )}
                    </div>
                  )}

                  {submission?.file_path && currentMode === "file" && (
                    <small className="file-hint">
                      <Paperclip size={12} /> Your existing attachment stays unless you select a replacement file.
                    </small>
                  )}

                  <label className="form-field" style={{ marginTop: "10px" }}>
                    <span>Comments / Remarks (Optional)</span>
                    <textarea
                      name="answer_text"
                      rows="3"
                      maxLength="20000"
                      defaultValue={submission?.answer_text ?? ""}
                      placeholder="Add any notes for your instructor…"
                    />
                  </label>

                  <div className="form-actions student-submission-form-actions" style={{ marginTop: "14px" }}>
                    <button className="button" type="button" onClick={() => setSubmissionDraft(null)}>Cancel</button>
                    <button className="button primary" disabled={busy}>
                      <CheckCircle2 size={14} /> {busy ? "Submitting…" : "Submit & Mark Completed"}
                    </button>
                  </div>
                </form>
              )}
            </article>
          );
        })}
        {!displayedAssignments.length && (
          <div className="card portal-empty">
            <BookOpen size={22} />
            <strong>No assignments in this course</strong>
            <span>New assignments from your instructor will appear here.</span>
          </div>
        )}
      </section>
      </CourseDrilldownShell>
    );
  }

  function renderTests() {
    if (currentTest && (activeTestMode === "exam" || activeTestMode === "review")) {
      const effectiveMode = currentAttempt ? "review" : activeTestMode;
      return (
        <ProctoredExamRunner
          assessment={currentTest}
          questions={currentQuestions}
          studentProfile={{
            full_name: activeStudent?.full_name || "",
            email: activeStudent?.email || "",
          }}
          courseName={currentTest.course_id ? coursesById[currentTest.course_id]?.name || "" : ""}
          initialAttempt={effectiveMode === "review" ? currentAttempt || activeReviewData?.attempt : null}
          initialReviewData={activeReviewData}
          initialStage={effectiveMode === "review" ? "review" : "precheck"}
          previewMode={Boolean(isAdminPreview)}
          supabase={supabase}
          onSubmitted={async (summary) => {
            setNotice(
              summary.showMarks
                ? `Exam submitted! Score: ${summary.score}/${summary.maxScore} (${summary.percentage}%).`
                : "Exam submitted successfully."
            );
            await loadPortal();
          }}
          onClose={() => {
            setSelectedTest("");
            setActiveTestMode("");
            setActiveReviewData(null);
          }}
          onToast={setNotice}
        />
      );
    }

    const displayedTests = filterItemsByCourseSelection(filteredTests, courseDrilldownId);
    return (
      <CourseDrilldownShell
        moduleKey="tests"
        courses={studentHubCourses}
        fallbackCourses={courses}
        items={filteredTests}
        getItemDone={(t) => attemptByTest.has(t.id)}
        selectedCourseId={courseDrilldownId}
        onSelectCourse={setCourseDrilldownId}
        searchQuery={query}
      >
      <section className="portal-list">{displayedTests.map((test) => {
      const attempt = attemptByTest.get(test.id);
      const closed = isPast(test.due_at);
      const count = questions.filter((question) => question.assessment_id === test.id).length;
      const canShowMarks = Boolean(test.show_marks);
      return <article className="card portal-item" key={test.id}>
        <div className="portal-item-heading">
          <span className="portal-item-icon test"><ClipboardList size={17} /></span>
          <span className="portal-item-title">
            <strong>{test.title}</strong>
            <small>
              <CalendarClock size={12} />
              Due {dateLabel(test.due_at)} · {test.external_url ? "External test link" : `${count} questions · ${test.duration_minutes || 30} mins`}
            </small>
          </span>
          <span className={`portal-status ${attempt ? "submitted" : closed ? "overdue" : "pending"}`}>
            {attempt ? "Attended (1/1)" : closed ? "Closed" : "Ready · 1 Attempt"}
          </span>
        </div>

        {!test.external_url && (
          <div className="proctor-card-specs">
            <span className="proctor-spec-chip">
              <Clock3 size={12} /> {test.duration_minutes || 30}m Timer
            </span>
            <span className="proctor-spec-chip">
              <Camera size={12} />{" "}
              {test.require_camera
                ? test.allow_camera_off
                  ? "Webcam Required (Off Allowed)"
                  : "Webcam Required (Locked ON)"
                : "Webcam Not Required"}
            </span>
            <span className="proctor-spec-chip">
              <Monitor size={12} />{" "}
              {test.track_tab_switches !== false
                ? `Max Tab Switches: ${test.max_tab_switches || 3}`
                : "Tab Tracking Off"}
            </span>
            <span className="proctor-spec-chip">
              <ShieldCheck size={12} /> Pass: {test.passing_percentage || 50}%
            </span>
          </div>
        )}

        {test.description && <p className="portal-description">{test.description}</p>}
        {attempt ? (
          <div className="test-completion-card">
            <div className="test-score-header">
              <span className="cohort-status-pill completed">
                <CheckCircle2 size={13} /> Attended &amp; Submitted (1/1 Allowed)
              </span>
              <span className="submission-date">Submitted {dateLabel(attempt.submitted_at)}</span>
            </div>
            {canShowMarks ? (
              <div className="test-score" style={{ marginTop: "6px" }}>
                <CheckCircle2 size={15} />
                <strong>Score: {attempt.score} / {attempt.max_score} ({Math.round((attempt.score / (attempt.max_score || 100)) * 100)}%)</strong>
                <span className="marks-verified-tag">Visible to Student &amp; Teacher</span>
              </div>
            ) : (
              <div className="test-marks-pending">
                <Lock size={13} />
                <span>Marks pending evaluation · Will be released by administrator</span>
              </div>
            )}
            {!test.external_url ? (
              <div className="proctor-attempt-card-footer">
                <div className="proctor-attempt-meta">
                  <span><Clock3 size={12} /> {formatSeconds(attempt.time_taken_seconds)}</span>
                  <span><Monitor size={12} /> Switches: {attempt.tab_switch_count ?? 0}</span>
                  <span><Camera size={12} /> {attempt.camera_status || "Not Required"}</span>
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {canShowMarks && (
                    <button
                      type="button"
                      className="button primary compact"
                      disabled={loadingScoreCardId === test.id}
                      onClick={() => handleOpenScoreCardPreview(test, attempt)}
                      title="Preview and download your official LearnForge Score Card"
                    >
                      <Award size={13} />
                      <span>
                        {loadingScoreCardId === test.id
                          ? "Loading Preview…"
                          : "View / Download Score Card"}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="button compact"
                    disabled={busy}
                    onClick={() => handleOpenCompletedReview(test)}
                  >
                    <Eye size={13} />
                    <span>{canShowMarks ? "View Marks & Answer Review" : "View Proctoring Summary"}</span>
                  </button>
                </div>
              </div>
            ) : (
              canShowMarks && (
                <div className="proctor-attempt-card-footer">
                  <div className="proctor-attempt-meta">
                    <span>LearnForge Verified Score Record</span>
                  </div>
                  <button
                    type="button"
                    className="button primary compact"
                    disabled={loadingScoreCardId === test.id}
                    onClick={() => handleOpenScoreCardPreview(test, attempt)}
                    title="Preview and download your official LearnForge Score Card"
                  >
                    <Award size={13} />
                    <span>
                      {loadingScoreCardId === test.id
                        ? "Loading Preview…"
                        : "View / Download Score Card"}
                    </span>
                  </button>
                </div>
              )
            )}
          </div>
        ) : test.external_url ? (
          <div className="portal-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
            <button
              className={`button ${closed ? "disabled" : "primary"}`}
              type="button"
              disabled={closed}
              onClick={() => openSecureViewer({
                title: test.title,
                subtitle: `Assessment · Due ${dateLabel(test.due_at)}`,
                url: test.external_url,
                testId: test.id,
              })}
            >
              <Eye size={14} />
              <span>{closed ? "Test closed" : "Open Test in Dashboard"}</span>
            </button>
            <a
              className="button"
              href={test.external_url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open test link directly in new window"
            >
              <ExternalLink size={14} />
              <span>Open in New Tab</span>
            </a>
            {!closed && (
              <button
                className="button primary"
                type="button"
                disabled={busy}
                onClick={() => markExternalTestCompleted(test.id)}
                title="Mark this external exam as submitted"
              >
                <CheckCircle2 size={14} />
                <span>✓ I Have Submitted This Exam</span>
              </button>
            )}
          </div>
        ) : (
          <button
            className="button primary"
            type="button"
            disabled={closed}
            onClick={() => {
              setSelectedTest(test.id);
              setActiveTestMode("exam");
              setActiveReviewData(null);
            }}
          >
            {closed ? "Test closed" : "Start Proctored Exam"}
            <ArrowRight size={14} />
          </button>
        )}
      </article>;
    })}
    {!displayedTests.length && <div className="card portal-empty"><ClipboardList size={22} /><strong>No tests in this course</strong><span>Published tests from your instructors will appear here.</span></div>}
    </section>
    </CourseDrilldownShell>
    );
  }

  function renderMaterials() {
    // 1. Direct course materials permitted to this student & scoped to their assigned courses
    const directMaterials = materials.filter((item) => {
      const isPermitted = permittedMaterialIds.has(item.id);
      if (!isPermitted) return false;
      if (item.course_id && !enrolledCourseIds.has(item.course_id)) return false;
      const course = coursesById[item.course_id];
      return `${item.title} ${item.description || ""} ${item.category} ${course?.name ?? ""} ${course?.code ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    });

    // 2. Also include any Google Drive attachments from student's assigned course notes
    const noteDriveItems = notes
      .filter((n) => {
        if (isNoteRecord(n) && (!n.course_id || !enrolledCourseIds.has(n.course_id))) return false;
        return Boolean(n.drive_url || extractDriveUrl(n.body));
      })
      .map((n) => {
        const driveUrl = n.drive_url || extractDriveUrl(n.body);
        const matchingMat = n.material_id
          ? materials.find((m) => m.id === n.material_id)
          : materials.find((m) => driveUrl && m.drive_url && m.drive_url.trim().toLowerCase() === driveUrl.trim().toLowerCase());
        return {
          id: matchingMat?.id || `note-${n.id}`,
          realMaterialId: matchingMat?.id || n.material_id || null,
          noteId: n.id,
          title: n.title,
          description: cleanNoteBody(n.body, driveUrl),
          category: getDriveDocTypeLabel(driveUrl),
          course_id: n.course_id,
          drive_url: driveUrl,
          created_at: n.created_at,
          file_size: 0,
          isFromNotes: true,
        };
      });

    const seenUrls = new Set();
    const filtered = [];

    for (const m of directMaterials) {
      if (m.drive_url) seenUrls.add(m.drive_url.trim().toLowerCase());
      filtered.push(m);
    }

    for (const nd of noteDriveItems) {
      const u = nd.drive_url?.trim().toLowerCase();
      if (!u || !seenUrls.has(u)) {
        if (u) seenUrls.add(u);
        const course = coursesById[nd.course_id];
        const match = `${nd.title} ${nd.description || ""} ${nd.category} ${course?.name ?? ""} ${course?.code ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
        if (match) {
          filtered.push(nd);
        }
      }
    }

    const myUploads = submissions.filter((s) => s.file_path);

    return (
      <section className="portal-materials-section">
        {/* Drive Sub-Tabs: Admin Course Materials vs Student Uploads */}
        <div className="portal-tabs" role="tablist" style={{ marginBottom: "18px" }}>
          <button
            className={`portal-tab ${driveSubTab === "materials" ? "active" : ""}`}
            type="button"
            onClick={() => setDriveSubTab("materials")}
          >
            <span className="festive-tab-icon"><HardDrive size={15} /></span>
            <span>Course Materials &amp; Guides ({filtered.length})</span>
          </button>
          <button
            className={`portal-tab ${driveSubTab === "uploads" ? "active" : ""}`}
            type="button"
            onClick={() => setDriveSubTab("uploads")}
          >
            <span className="festive-tab-icon"><Upload size={15} /></span>
            <span>My Uploaded Files ({myUploads.length})</span>
          </button>
        </div>

        {driveSubTab === "uploads" ? (
          <div>
            <div style={{ marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                Documents and coursework files you have attached to assignments. Administrators can review or manually manage these files.
              </p>
              <button
                type="button"
                className="button primary compact"
                onClick={() => navigate("Assignments")}
              >
                <Plus size={13} /> Upload New Coursework File
              </button>
            </div>

            {myUploads.length > 0 ? (
              <div className="materials-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {myUploads.map((sub) => {
                  const assignment = assignments.find((a) => a.id === sub.assignment_id);
                  const course = coursesById[assignment?.course_id];
                  const cleanName = getSubmissionFileName(sub.file_path, "Uploaded File");

                  return (
                    <article className="card material-card material-card-pdf" key={sub.id}>
                      <div className="material-card-header">
                        <span className="material-icon pdf">
                          <FileText size={18} />
                        </span>
                        <div className="material-card-badges">
                          <span className="badge blue">{course ? course.code : "Coursework"}</span>
                          <span className="badge green">My Upload</span>
                        </div>
                      </div>

                      <h3 className="material-title">{cleanName}</h3>
                      <p className="material-desc">
                        {assignment ? `Attached to: ${assignment.title}` : "Coursework Document"}
                        <br />
                        <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                          Uploaded {dateLabel(sub.submitted_at)}
                        </small>
                      </p>

                      <div className="material-actions student-material-actions two-buttons mt-auto">
                        <button
                          className="button primary material-preview-btn"
                          type="button"
                          onClick={() => openSubmissionFile(sub.file_path)}
                        >
                          <Eye size={13} />
                          <span>View Document</span>
                        </button>
                        {!sub.graded_at && (
                          <button
                            className="button compact danger material-student-action-btn"
                            type="button"
                            onClick={() => removeSubmissionFile(assignment, sub)}
                            title="Remove file"
                          >
                            <Trash2 size={13} />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="card portal-empty">
                <Upload size={24} />
                <strong>No uploaded files yet</strong>
                <span>When you upload documents for your assignments or coursework, they will appear here.</span>
                <button
                  type="button"
                  className="button primary"
                  style={{ marginTop: "12px" }}
                  onClick={() => navigate("Assignments")}
                >
                  <Upload size={14} /> Go to Assignments to Upload
                </button>
              </div>
            )}
          </div>
        ) : (
          <div>
        <div className="materials-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const course = coursesById[item.course_id];
            const effectiveMaterialId = item.isFromNotes ? item.realMaterialId : item.id;
            const effectiveNoteId = item.isFromNotes ? item.noteId : null;
            const req = pickPreferredRequest(
              effectiveMaterialId ? requestByMaterial.get(effectiveMaterialId) : null,
              effectiveNoteId ? requestByNote.get(effectiveNoteId) : null
            );
            const submitNoteId = effectiveMaterialId ? null : effectiveNoteId;
            const isUploadedFile = Boolean(item.file_path);
            const resolvedStatus = resolveEffectiveDownloadStatus(req, isUploadedFile);
            const isApproved = resolvedStatus === "approved";
            const isPending = resolvedStatus === "pending";
            const isRevoked = resolvedStatus === "revoked";
            const isDrive = !!item.drive_url;

            return (
              <article className={`card material-card ${isDrive ? "material-card-drive" : "material-card-pdf"}`} key={item.id}>
                <div className="material-card-top-body min-w-0">
                  <div className="material-card-header">
                    <span className={`material-icon ${isDrive ? "drive" : "pdf"}`}>
                      {isDrive ? <Link2 size={18} /> : <FileText size={18} />}
                    </span>
                    <div className="material-card-badges">
                      <span className="badge gray">{item.category}</span>
                      {course ? (
                        <span className="badge blue">{course.code}</span>
                      ) : (
                        <span className="badge green">Campus-wide</span>
                      )}
                    </div>
                  </div>

                  <h3 className="material-title">{item.title}</h3>
                  {item.description && <p className="material-desc">{item.description}</p>}

                  <div className="material-meta">
                    <span
                      className="badge green"
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "3px",
                      }}
                    >
                      <Check size={11} strokeWidth={3} /> Status: Assigned
                    </span>
                    {!isUploadedFile && (
                      <span className="badge-view-only" title="Protected view">
                        <Eye size={12} /> View-only in dashboard
                      </span>
                    )}
                    {item.file_size > 0 && <span>{(item.file_size / (1024 * 1024)).toFixed(1)} MB</span>}
                    {isApproved && (
                      <span className="badge green"><Unlock size={11} /> Download Unlocked</span>
                    )}
                    {isPending && (
                      <span className="badge amber"><Clock3 size={11} /> Download Pending Approval</span>
                    )}
                    {isRevoked && (
                      <span className="badge rose"><Lock size={11} /> Download Revoked</span>
                    )}
                  </div>
                </div>

                <div className="material-actions student-material-actions two-buttons mt-auto">
                  <button
                    className="button primary material-preview-btn"
                    type="button"
                    onClick={() =>
                      openSecureViewer({
                        title: item.title,
                        subtitle: item.category + (course ? ` · ${course.code}` : " · Campus-wide"),
                        url: item.drive_url,
                        filePath: item.file_path,
                        fileName: item.file_name,
                        fileType: item.file_type,
                        materialId: effectiveMaterialId,
                        noteId: effectiveNoteId,
                      })
                    }
                  >
                    <Eye size={14} />
                    <span>Open in Dashboard</span>
                  </button>

                  {isApproved ? (
                    <button
                      className="button material-student-action-btn material-btn-unlocked"
                      type="button"
                      onClick={() => downloadApprovedItem(item)}
                      title="Download document (approved by administrator)"
                    >
                      <Download size={13} /> <span>Download</span>
                    </button>
                  ) : isPending ? (
                    <button className="button disabled material-student-action-btn" type="button" disabled title="Waiting for instructor / admin approval">
                      <Clock3 size={13} /> <span>Pending</span>
                    </button>
                  ) : (
                    <button
                      className="button material-student-action-btn material-btn-request"
                      type="button"
                      onClick={() => submitDownloadRequest(effectiveMaterialId, null, "", submitNoteId)}
                      title="Request permission to download this material"
                    >
                      <Lock size={13} /> <span>Request Download</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {!filtered.length && (
          <div className="card portal-empty">
            <HardDrive size={22} />
            <strong>No study materials found</strong>
            <span>Course materials and Drive links uploaded by your administrator will appear here.</span>
          </div>
        )}
          </div>
        )}
      </section>
    );
  }

  function renderCourses() {
    // Strictly isolate: students only see courses they are actively registered / enrolled in
    const activeCourses = courses.filter((c) => enrolledCourseIds.has(c.id));

    if (activeCourses.length === 0) {
      return (
        <div className="card portal-empty" style={{ padding: "48px 24px", textAlign: "center" }}>
          <GraduationCap size={36} style={{ color: "var(--muted)", margin: "0 auto 12px" }} />
          <strong style={{ fontSize: "16px", color: "var(--ink)", display: "block" }}>No Course Enrollments Found</strong>
          <p style={{ maxWidth: "460px", margin: "8px auto 0", color: "var(--muted)", fontSize: "13.5px", lineHeight: "1.5" }}>
            You are only permitted to view courses you are actively registered in. Once registered, your course details and syllabus will appear here.
          </p>
        </div>
      );
    }

    const filtered = activeCourses.filter((course) => {
      const search = `${course.name} ${course.code} ${course.department || ""} ${course.instructor || ""} ${course.room || ""} ${course.description || ""}`.toLowerCase();
      return search.includes(query.trim().toLowerCase());
    });

    const internCourses = filtered.filter((c) => isInternshipCourse(c));

    const itCourses = filtered.filter((c) => !isInternshipCourse(c) && isItCourse(c));

    const sapCourses = filtered.filter((c) => !isInternshipCourse(c) && isSapCourse(c));

    const otherCourses = filtered.filter(
      (c) => !internCourses.some((i) => i.id === c.id) && !itCourses.some((it) => it.id === c.id) && !sapCourses.some((sap) => sap.id === c.id)
    );

    function renderSingleCourseCard(course) {
      const enrollmentRow = enrollmentByCourseId.get(course.id);
      const isCompleted = Boolean(enrollmentRow?.is_completed);
      return (
        <article
          className={`card interactive-course-card student-course-card ${isCompleted ? "is-completed" : ""}`}
          key={course.id}
        >
          <div className="course-card-main">
            <div className="course-card-top">
              <div className="course-badges-group">
                <span className="course-code-badge">{course.code}</span>
                {course.department && <span className="course-dept-badge">{course.department}</span>}
              </div>
              <span
                className={`portal-status student-course-status-pill ${isCompleted ? "submitted is-completed" : "pending is-enrolled"}`}
              >
                {isCompleted ? <><CheckCircle2 size={11} /> Completed</> : "Enrolled"}
              </span>
            </div>

            <div className="course-card-body">
              <h3 className="course-card-title">{course.name}</h3>
              {course.description ? (
                <p className="course-card-description">{course.description}</p>
              ) : (
                <p className="course-card-description placeholder">No syllabus outline provided yet.</p>
              )}
            </div>

            <div className="course-meta-chips">
              {isCompleted && enrollmentRow?.completed_at && (
                <span className="course-meta-chip course-completed-meta-chip">
                  <CheckCircle2 size={13} /> <span>Completed {dateLabel(enrollmentRow.completed_at, "")}</span>
                </span>
              )}
              {course.instructor && (
                <span className="course-meta-chip" title="Instructor / Faculty">
                  <GraduationCap size={13} /> <span>{course.instructor}</span>
                </span>
              )}
              {course.schedule && (
                <span className="course-meta-chip" title="Class Schedule">
                  <Clock3 size={13} /> <span>{course.schedule}</span>
                </span>
              )}
              {course.room && (
                <span className="course-meta-chip" title="Classroom / Lab">
                  <MapPin size={13} /> <span>{course.room}</span>
                </span>
              )}
              {!course.instructor && !course.schedule && !course.room && (
                <span className="course-meta-chip muted">
                  <GraduationCap size={13} /> <span>Faculty &amp; schedule TBA</span>
                </span>
              )}
            </div>
          </div>

          <div className="student-card-footer-actions mt-auto pt-3 border-t border-[var(--line)] flex justify-end gap-2 flex-wrap">
            {(() => {
              const matchedTrainer =
                trainersList.find(
                  (t) =>
                    t.id === course.trainer_id ||
                    (course.instructor && t.full_name && t.full_name.toLowerCase().trim() === course.instructor.toLowerCase().trim())
                ) || visiblePortalTrainers[0];
              if (!matchedTrainer) return null;
              const cRevs = visibleStudentTrainerReviews.filter((r) => reviewMatchesTrainer(r, matchedTrainer));
              const cAvg = cRevs.length
                ? (cRevs.reduce((sum, r) => sum + Number(r.rating || 0), 0) / cRevs.length).toFixed(1)
                : null;
              return (
                <button
                  type="button"
                  className="button compact"
                  onClick={() => setViewingTrainerProfile(matchedTrainer)}
                  title={`View ${matchedTrainer.full_name || "Trainer"}'s profile, rating, and student reviews`}
                >
                  <Star size={13} fill={cAvg ? "#f59e0b" : "none"} style={{ color: "#f59e0b" }} />{" "}
                  {matchedTrainer.full_name || "Trainer"}
                  {cAvg ? ` · ${cAvg}★` : ""}
                </button>
              );
            })()}
            {isLabEligibleCourse(course) && (
              <button
                type="button"
                className="button primary compact"
                onClick={() => navigate("Code Lab")}
                title={`Open interactive IT Code Lab for ${course.name}`}
              >
                <Code2 size={13} /> Open Code Lab
              </button>
            )}
            <button
              type="button"
              className="button compact"
              onClick={() => {
                setSyllabusCourseFilter(course.id);
                navigate("Syllabus");
              }}
              title={`View syllabus and course roadmap for ${course.name}`}
            >
              <FileSpreadsheet size={13} /> View Syllabus
            </button>
          </div>
        </article>
      );
    }

    return (
      <div className="course-sessions-container">
        {/* Session Filter Tabs */}
        <div className="course-session-tabs">
          <button
            type="button"
            className={`course-session-tab ${courseSessionFilter === "all" ? "active" : ""}`}
            onClick={() => setCourseSessionFilter("all")}
          >
            All Courses ({filtered.length})
          </button>
          <button
            type="button"
            className={`course-session-tab ${courseSessionFilter === "it" ? "active" : ""}`}
            onClick={() => setCourseSessionFilter("it")}
          >
            🖥️ IT Courses ({itCourses.length})
          </button>
          <button
            type="button"
            className={`course-session-tab ${courseSessionFilter === "sap" ? "active" : ""}`}
            onClick={() => setCourseSessionFilter("sap")}
          >
            💼 SAP Modules ({sapCourses.length})
          </button>
          <button
            type="button"
            className={`course-session-tab ${courseSessionFilter === "intern" ? "active" : ""}`}
            onClick={() => setCourseSessionFilter("intern")}
          >
            🎓 Internship Session ({internCourses.length})
          </button>
        </div>

        {/* IT Courses Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "it") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>🖥️ IT &amp; Technical Programs</span>
                <span className="course-session-pill">{itCourses.length} Courses</span>
              </div>
            </div>
            {itCourses.length > 0 ? (
              <section className="courses-grid student-courses grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {itCourses.map(renderSingleCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No IT courses enrolled in this track.
              </p>
            )}
          </div>
        )}

        {/* SAP Courses Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "sap") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>💼 SAP Enterprise Modules</span>
                <span className="course-session-pill sap">{sapCourses.length} Courses</span>
              </div>
            </div>
            {sapCourses.length > 0 ? (
              <section className="courses-grid student-courses grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {sapCourses.map(renderSingleCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No SAP courses enrolled in this track.
              </p>
            )}
          </div>
        )}

        {/* Internship Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "intern") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>🎓 Internship &amp; Industrial Training Session</span>
                <span className="course-session-pill intern">{internCourses.length} Internships</span>
              </div>
              {internCourses.length > 0 && (
                <button type="button" className="text-link" onClick={() => navigate("Internships")}>
                  Open Internship Workspace <ArrowRight size={13} />
                </button>
              )}
            </div>
            {internCourses.length > 0 ? (
              <section className="courses-grid student-courses grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {internCourses.map(renderSingleCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No internship programs enrolled yet.
              </p>
            )}
          </div>
        )}

        {/* Other Courses if any */}
        {otherCourses.length > 0 && courseSessionFilter === "all" && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>Additional Courses</span>
                <span className="course-session-pill">{otherCourses.length} Courses</span>
              </div>
            </div>
            <section className="courses-grid student-courses grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {otherCourses.map(renderSingleCourseCard)}
            </section>
          </div>
        )}

        {!filtered.length && (
          <div className="card portal-empty">
            <GraduationCap size={22} />
            <strong>No courses found</strong>
            <span>Your enrolled courses will appear here.</span>
          </div>
        )}
      </div>
    );
  }

  function renderSyllabus() {
    // Strictly isolate: students can ONLY view the courses they are registered / enrolled in
    // E.g. If registered in Python, they only see Python's syllabus and never other courses!
    const activeCourses = courses.filter((c) => enrolledCourseIds.has(c.id));

    // Only syllabus materials strictly belonging to the student's enrolled courses
    const allSyllabusMaterials = materials.filter((m) => {
      const isSyllabus =
        (m.category || "").toLowerCase() === "syllabus" ||
        (m.title || "").toLowerCase().includes("syllabus") ||
        (m.description || "").toLowerCase().includes("syllabus");
      if (!isSyllabus) return false;
      return m.course_id && enrolledCourseIds.has(m.course_id);
    });

    if (activeCourses.length === 0) {
      return (
        <div className="card portal-empty" style={{ padding: "48px 24px", textAlign: "center" }}>
          <FileSpreadsheet size={36} style={{ color: "var(--muted)", margin: "0 auto 12px" }} />
          <strong style={{ fontSize: "16px", color: "var(--ink)", display: "block" }}>No Course Syllabus Available</strong>
          <p style={{ maxWidth: "460px", margin: "8px auto 0", color: "var(--muted)", fontSize: "13.5px", lineHeight: "1.5" }}>
            You can only view syllabi for courses you are actively registered in. Once your administrator or instructor enrolls you in your course (e.g. Python), your syllabus PDF will appear here.
          </p>
        </div>
      );
    }

    const filtered = activeCourses.filter((course) => {
      if (syllabusCourseFilter !== "all" && course.id !== syllabusCourseFilter) {
        return false;
      }
      const search = `${course.name} ${course.code} ${course.department || ""} ${course.instructor || ""} ${course.description || ""}`.toLowerCase();
      const queryMatch = search.includes(query.trim().toLowerCase());
      const hasMatchingDoc = allSyllabusMaterials.some(
        (m) => m.course_id === course.id && `${m.title} ${m.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())
      );
      return queryMatch || hasMatchingDoc;
    });

    function renderSyllabusCard(course) {
      const courseSyllabi = allSyllabusMaterials.filter((m) => m.course_id === course.id);
      const isExpanded = expandedCourseSyllabus.has(course.id);

      return (
        <article className="card interactive-course-card student-course-card student-syllabus-card" key={course.id} style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "20px" }}>
          <div className="course-card-top" style={{ marginBottom: 0 }}>
            <div className="course-badges-group">
              <span className="course-code-badge" style={{ fontWeight: 700 }}>{course.code}</span>
              {course.department && <span className="course-dept-badge">{course.department}</span>}
              {courseSyllabi.length > 0 ? (
                <span className="badge-view-only" style={{ background: "#dcfce7", color: "#166534", fontSize: "11px", fontWeight: 700 }}>
                  <FileSpreadsheet size={11} /> {courseSyllabi.length} Syllabus PDF{courseSyllabi.length > 1 ? "s" : ""}
                </span>
              ) : (
                <span className="badge-view-only" style={{ background: "#f0fdf4", color: "#166534", fontSize: "11px", fontWeight: 600 }}>
                  <FileSpreadsheet size={11} /> Syllabus
                </span>
              )}
            </div>
            <span className="portal-status submitted" style={{ fontSize: "11px", padding: "3px 8px" }}>
              Enrolled
            </span>
          </div>

          <div>
            <h3 className="course-card-title" style={{ fontSize: "18px", marginBottom: "6px" }}>{course.name}</h3>
            <div className="course-meta-chips" style={{ marginTop: "4px" }}>
              {course.instructor && (
                <span className="course-meta-chip" title="Faculty Instructor">
                  <GraduationCap size={13} /> {course.instructor}
                </span>
              )}
              {course.schedule && (
                <span className="course-meta-chip" title="Weekly Schedule">
                  <Clock3 size={13} /> {course.schedule}
                </span>
              )}
              {course.room && (
                <span className="course-meta-chip" title="Classroom / Lab">
                  <MapPin size={13} /> {course.room}
                </span>
              )}
            </div>
          </div>

          {/* Curriculum Outline Box */}
          <div style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "14px 16px",
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, fontSize: "13px", color: "var(--ink)" }}>
                <BookOpen size={14} style={{ color: "var(--blue)" }} />
                <span>Curriculum &amp; Course Roadmap</span>
              </div>
              {course.description && course.description.length > 250 && (
                <button
                  type="button"
                  className="text-link"
                  style={{ fontSize: "12px", cursor: "pointer", background: "none", border: "none", color: "var(--blue)" }}
                  onClick={() => {
                    setExpandedCourseSyllabus((prev) => {
                      const next = new Set(prev);
                      if (next.has(course.id)) next.delete(course.id);
                      else next.add(course.id);
                      return next;
                    });
                  }}
                >
                  {isExpanded ? "Show Less" : "Expand Full Outline"}
                </button>
              )}
            </div>

            {course.description ? (
              <div style={{
                fontSize: "13px",
                lineHeight: "1.6",
                color: "#334155",
                whiteSpace: "pre-line",
                maxHeight: isExpanded ? "none" : "180px",
                overflow: isExpanded ? "visible" : "hidden",
                position: "relative"
              }}>
                {course.description}
                {!isExpanded && course.description.length > 250 && (
                  <div style={{
                    position: "absolute",
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: "40px",
                    background: "linear-gradient(transparent, #f8fafc)",
                    pointerEvents: "none"
                  }} />
                )}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)", fontStyle: "italic" }}>
                Curriculum outline and topic schedule will be updated shortly by your instructor.
              </p>
            )}
          </div>

          {/* Attached Syllabus Documents */}
          {courseSyllabi.length > 0 ? (
            <div style={{ marginTop: "2px" }}>
              <div style={{
                fontSize: "11.5px",
                fontWeight: 700,
                color: "var(--muted)",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
                marginBottom: "8px",
                display: "flex",
                alignItems: "center",
                gap: "6px"
              }}>
                <FileSpreadsheet size={13} /> Official Course Syllabi &amp; Handouts ({courseSyllabi.length})
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {courseSyllabi.map((mat) => {
                  const sylReq = requestByMaterial.get(mat.id);
                  const sylStatus = resolveEffectiveDownloadStatus(sylReq, Boolean(mat.file_path));
                  const sylApproved = sylStatus === "approved";
                  const sylPending = sylStatus === "pending";
                  const sylRevoked = sylStatus === "revoked";
                  return (
                  <div
                    key={mat.id}
                    className="student-syllabus-doc-row"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "12px 14px",
                      background: "#f0fdf4",
                      border: "1px solid #bbf7d0",
                      borderRadius: "8px"
                    }}
                  >
                    <div className="student-syllabus-doc-info" style={{ flex: "1 1 200px", minWidth: 0 }}>
                      <strong style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", color: "#166534", overflowWrap: "anywhere" }}>
                        <FileSpreadsheet size={15} style={{ flexShrink: 0 }} />
                        <span>{mat.title}</span>
                      </strong>
                      {mat.description && (
                        <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#15803d", lineHeight: "1.4" }}>
                          {mat.description}
                        </p>
                      )}
                      <small style={{ color: "#166534", opacity: 0.85, fontSize: "11px", display: "block", marginTop: "4px" }}>
                        Uploaded {dateLabel(mat.created_at)} {mat.file_size ? `· ${(mat.file_size / 1024).toFixed(0)} KB` : ""}
                      </small>
                    </div>

                    <div className="student-syllabus-doc-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        type="button"
                        className="button primary compact"
                        style={{ background: "#16a34a", borderColor: "#15803d", minHeight: "32px", fontSize: "12px" }}
                        onClick={() =>
                          openSecureViewer({
                            title: mat.title,
                            subtitle: `${course.code} · Official Syllabus`,
                            url: mat.drive_url,
                            filePath: mat.file_path,
                            fileName: mat.file_name,
                            fileType: mat.file_type,
                            materialId: mat.id,
                          })
                        }
                      >
                        <Eye size={13} /> View Syllabus
                      </button>

                      {sylApproved ? (
                        <button
                          type="button"
                          className="button compact material-btn-unlocked"
                          style={{ minHeight: "32px", fontSize: "12px" }}
                          onClick={() => downloadApprovedItem(mat)}
                          title="Approved by admin — download syllabus"
                        >
                          <Download size={13} /> Download Syllabus
                        </button>
                      ) : sylPending ? (
                        <button type="button" className="button compact disabled" disabled style={{ minHeight: "32px", fontSize: "12px" }}>
                          <Clock3 size={13} /> Pending Approval
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="button compact"
                          disabled={busy}
                          style={{ minHeight: "32px", fontSize: "12px" }}
                          onClick={() => submitDownloadRequest(mat.id, null)}
                          title="Ask admin permission to download syllabus"
                        >
                          <Lock size={13} /> {sylRevoked ? "Request Again" : "Request Download"}
                        </button>
                      )}

                      {mat.drive_url && (
                        <a
                          className="button compact"
                          href={mat.drive_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open Google Drive document"
                          style={{ borderColor: "#86efac", color: "#166534", minHeight: "32px", fontSize: "12px" }}
                        >
                          <ExternalLink size={13} /> Google Doc
                        </a>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 12px",
              background: "#fafafa",
              border: "1px dashed #e2e8f0",
              borderRadius: "6px",
              fontSize: "12px",
              color: "var(--muted)"
            }}>
              <CheckCircle2 size={13} style={{ color: "#16a34a", flexShrink: 0 }} />
              <span>Syllabus curriculum verified. Attached document handouts will appear here when posted.</span>
            </div>
          )}
        </article>
      );
    }

    return (
      <div className="course-sessions-container">
        {/* Header Filter Bar */}
        <div className="student-syllabus-toolbar" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span className="badge blue" style={{ fontSize: "12.5px", padding: "6px 14px", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <BookOpen size={14} /> My Registered Courses ({activeCourses.length})
            </span>
          </div>

          {activeCourses.length > 1 && (
            <div className="student-syllabus-filter" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", maxWidth: "100%" }}>
              <label htmlFor="syllabus-course-select" style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>Filter Course:</label>
              <select
                id="syllabus-course-select"
                className="input-select"
                style={{ fontSize: "12px", padding: "6px 12px", borderRadius: "8px" }}
                value={syllabusCourseFilter}
                onChange={(e) => setSyllabusCourseFilter(e.target.value)}
              >
                <option value="all">All Enrolled Courses</option>
                {activeCourses.map((c) => {
                  const hasSyllabus = allSyllabusMaterials.some((m) => m.course_id === c.id);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name} {hasSyllabus ? "(✓ PDF Ready)" : ""}
                    </option>
                  );
                })}
              </select>
              {syllabusCourseFilter !== "all" && (
                <button
                  type="button"
                  className="button compact"
                  style={{ fontSize: "11px", padding: "4px 8px" }}
                  onClick={() => setSyllabusCourseFilter("all")}
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>

        {/* Syllabi Grid */}
        {filtered.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {filtered.map(renderSyllabusCard)}
          </div>
        ) : (
          <div className="card portal-empty">
            <FileSpreadsheet size={24} />
            <strong>No course syllabi found</strong>
            <span>{query ? `No syllabi matched "${query}". Try searching a different keyword.` : "Your enrolled course syllabi will appear here once registered."}</span>
          </div>
        )}
      </div>
    );
  }

  function renderNotesOrTasks(mode) {
    const isNotesMode = mode === "notes";
    const sessionItems = notes.filter((n) => (isNotesMode ? isNoteRecord(n) : isTaskRecord(n)));
    const filtered = sessionItems.filter((note) =>
      `${note.title} ${note.body} ${note.category || ""} ${coursesById[note.course_id]?.name ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    );

    const displayedNotes = filterItemsByCourseSelection(filtered, courseDrilldownId);
    const displayedMaterials = [];
    const shellItems = filtered;

    return (
      <div className="student-notes-section">
        <CourseDrilldownShell
          moduleKey={isNotesMode ? "notes" : "tasks"}
          courses={studentHubCourses}
          fallbackCourses={courses}
          items={shellItems}
          getItemDone={isNotesMode ? null : (item) => item.status === "completed"}
          selectedCourseId={courseDrilldownId}
          onSelectCourse={setCourseDrilldownId}
          searchQuery={query}
        >
        <section className="portal-list">
          {displayedNotes.map((note) => {
            const course = coursesById[note.course_id];
            const driveUrl = note.drive_url || extractDriveUrl(note.body);
            const cleanBody = cleanNoteBody(note.body, driveUrl);
            const docType = getDriveDocTypeLabel(driveUrl);
            const isCompleted = !isNotesMode && note.status === "completed";
            const dueFormatted = !isNotesMode && note.due_at
              ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(note.due_at))
              : null;

            return (
              <article className={`card portal-item note-portal-card ${isCompleted ? "task-completed-card" : ""}`} key={note.id}>
                <div className="portal-item-heading" style={{ alignItems: "flex-start" }}>
                  <span
                    className="portal-item-icon"
                    style={{
                      width: "40px",
                      height: "40px",
                      flexShrink: 0,
                      background: isCompleted ? "#ecfdf5" : "#eef2ff",
                      color: isCompleted ? "#059669" : "#4f46e5",
                    }}
                  >
                    {isNotesMode ? <FileText size={18} /> : <CheckCircle2 size={18} />}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "16px", color: "var(--ink)", textDecoration: isCompleted ? "line-through" : "none" }}>
                        {note.title}
                      </strong>
                      {course && (
                        <span className="course-code-badge" style={{ fontSize: "11px" }}>
                          {course.code}
                        </span>
                      )}
                      <span className="badge blue" style={{ fontSize: "11px", fontWeight: 650 }}>
                        {note.category || (isNotesMode ? "Class Notes" : "Task")}
                      </span>
                      {!isNotesMode && (isCompleted ? (
                        <span
                          className="badge green"
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <Check size={11} strokeWidth={3} /> Completed
                        </span>
                      ) : (
                        <span
                          className="badge amber"
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <Clock3 size={11} /> To Do
                        </span>
                      ))}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "4px", fontSize: "12px", color: "var(--muted)" }}>
                      <span>{course ? `${course.name} · ` : ""}{isNotesMode ? "Shared" : "Assigned"} {dateLabel(note.created_at)}</span>
                      {dueFormatted && (
                        <span style={{ color: "#d97706", fontWeight: 600, display: "flex", alignItems: "center", gap: "4px" }}>
                          <CalendarClock size={12} /> Due: {dueFormatted}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {cleanBody && (
                  <p className="portal-description" style={{ marginTop: "12px", whiteSpace: "pre-wrap", color: "var(--ink)", lineHeight: 1.5 }}>
                    {cleanBody}
                  </p>
                )}

                {(() => {
                  const linkedMat = note.material_id
                    ? materials.find((m) => m.id === note.material_id)
                    : driveUrl
                    ? materials.find((m) => m.drive_url && m.drive_url.trim().toLowerCase() === driveUrl.trim().toLowerCase())
                    : null;
                  const effectiveMatId = linkedMat?.id || note.material_id || null;
                  const effectiveNoteReqId = effectiveMatId ? null : note.id;
                  const dlReq = pickPreferredRequest(
                    effectiveMatId ? requestByMaterial.get(effectiveMatId) : null,
                    requestByNote.get(note.id)
                  );
                  const dlStatus = resolveEffectiveDownloadStatus(dlReq, Boolean(linkedMat?.file_path));
                  const dlApproved = dlStatus === "approved";
                  const dlPending = dlStatus === "pending";
                  const dlRevoked = dlStatus === "revoked";

                  return (
                    <div className="student-note-actions-bar" style={{ marginTop: "14px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px", borderTop: "1px solid var(--line)", paddingTop: "12px" }}>
                      <div className="student-note-actions-left" style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <button
                          type="button"
                          className="button primary compact"
                          onClick={() =>
                            openSecureViewer({
                              title: note.title,
                              subtitle: course ? `${course.code} · ${course.name}` : (note.category || (isNotesMode ? "Study Note" : "Task Resource")),
                              url: driveUrl || linkedMat?.drive_url || "",
                              filePath: linkedMat?.file_path || "",
                              fileName: linkedMat?.file_name || "",
                              fileType: linkedMat?.file_type || "",
                              bodyText: cleanBody || "",
                              materialId: effectiveMatId,
                              noteId: note.id,
                            })
                          }
                        >
                          <Eye size={13} /> {isNotesMode ? "Preview Note" : "Preview Task"}
                        </button>

                        {dlApproved ? (
                          <button
                            type="button"
                            className="button compact material-btn-unlocked"
                            onClick={() => {
                              if (linkedMat) {
                                downloadApprovedItem(linkedMat);
                              } else if (driveUrl) {
                                downloadApprovedItem({ title: note.title, drive_url: driveUrl });
                              } else {
                                const blob = new Blob([`${note.title}\n\n${cleanBody || ""}`], { type: "text/plain;charset=utf-8" });
                                const dlUrl = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = dlUrl;
                                a.download = `${(note.title || (isNotesMode ? "note" : "task")).replace(/[^a-zA-Z0-9._-]+/g, "_")}.txt`;
                                document.body.appendChild(a);
                                a.click();
                                a.remove();
                                setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
                                setNotice(`Downloaded "${note.title}"!`);
                              }
                            }}
                            title={`Approved by admin — download ${isNotesMode ? "note" : "file"}`}
                          >
                            <Download size={13} /> {isNotesMode ? "Download Note" : "Download File"}
                          </button>
                        ) : dlPending ? (
                          <button type="button" className="button compact disabled" disabled title="Waiting for admin approval">
                            <Clock3 size={13} /> Pending Admin Approval
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="button compact"
                            disabled={busy}
                            onClick={() => submitDownloadRequest(effectiveMatId, null, "", effectiveNoteReqId)}
                            title={`Ask admin permission to download this ${isNotesMode ? "note" : "task"}`}
                          >
                            <Lock size={13} /> {dlRevoked ? "Request Download Again" : "Request Download"}
                          </button>
                        )}

                        {dlApproved && (
                          <span className="badge green" style={{ fontSize: "11px" }}>
                            <Unlock size={11} /> Download Approved
                          </span>
                        )}
                      </div>

                      {!isNotesMode && (
                        <button
                          type="button"
                          className={`button compact ${isCompleted ? "" : "primary"}`}
                          onClick={() => toggleTaskStatus(note.id, note.status || "assigned")}
                          disabled={busy}
                          style={{ minHeight: "32px", fontSize: "12px" }}
                        >
                          <CheckCircle2 size={13} />
                          <span>{isCompleted ? "Mark as Incomplete" : "Mark as Completed"}</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </article>
            );
          })}

          {!displayedNotes.length && !displayedMaterials.length && (
            <div className="card portal-empty">
              {isNotesMode ? <FileText size={24} /> : <CheckCircle2 size={24} />}
              <strong>{isNotesMode ? "No notes in this course yet" : "No tasks in this course yet"}</strong>
              <span>
                {isNotesMode
                  ? "Course notes, study guides, and permitted learning documents for your account will appear here."
                  : "Course tasks and practice assignments assigned specifically to your account will appear here."}
              </span>
            </div>
          )}
        </section>

        {displayedMaterials.length > 0 && (
          <div style={{ marginTop: "32px" }}>
            <div className="course-session-heading" style={{ marginBottom: "14px" }}>
              <div className="course-session-title">
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <BookOpen size={16} /> Course Lecture Notes &amp; Study Guides
                </span>
                <span className="course-session-pill">{displayedMaterials.length} Permitted</span>
              </div>
            </div>

            <section className="portal-list">
              {displayedMaterials.map((mat) => {
                const course = coursesById[mat.course_id];
                const docType = mat.drive_url ? getDriveDocTypeLabel(mat.drive_url) : "PDF Document";

                return (
                  <article className="card portal-item" key={mat.id}>
                    <div className="portal-item-heading" style={{ alignItems: "flex-start" }}>
                      <span className="portal-item-icon" style={{ width: "40px", height: "40px", flexShrink: 0, background: "#eef2ff", color: "#4f46e5" }}>
                        <HardDrive size={18} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                          <strong style={{ fontSize: "16px", color: "var(--ink)" }}>{mat.title}</strong>
                          {course && <span className="course-code-badge" style={{ fontSize: "11px" }}>{course.code}</span>}
                          <span className="badge-view-only" style={{ background: "#eef2ff", color: "#4f46e5", fontSize: "11px" }}>
                            <HardDrive size={11} /> {mat.category || docType}
                          </span>
                        </div>
                        <small style={{ display: "block", marginTop: "3px", color: "var(--muted)" }}>
                          {course ? `${course.name} · ` : ""}Added {dateLabel(mat.created_at)}
                        </small>
                      </div>
                    </div>

                    {mat.description && <p className="portal-description" style={{ marginTop: "10px" }}>{mat.description}</p>}

                    <div className="note-lecture-actions" style={{ marginTop: "12px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                      {(() => {
                        const matReq = requestByMaterial.get(mat.id);
                        const matStatus = resolveEffectiveDownloadStatus(matReq, Boolean(mat.file_path));
                        const matApproved = matStatus === "approved";
                        const matPending = matStatus === "pending";
                        const matRevoked = matStatus === "revoked";

                        return (
                          <>
                            <button
                              type="button"
                              className="button primary compact"
                              onClick={() =>
                                openSecureViewer({
                                  title: mat.title,
                                  subtitle: course ? `${course.code} · ${course.name}` : "Lecture Notes",
                                  url: mat.drive_url,
                                  filePath: mat.file_path,
                                  fileName: mat.file_name,
                                  fileType: mat.file_type,
                                  materialId: mat.id,
                                })
                              }
                            >
                              <Eye size={13} /> Preview Note
                            </button>

                            {matApproved ? (
                              <button
                                type="button"
                                className="button compact material-btn-unlocked"
                                onClick={() => downloadApprovedItem(mat)}
                                title="Approved by admin — download note"
                              >
                                <Download size={13} /> Download Note
                              </button>
                            ) : matPending ? (
                              <button type="button" className="button compact disabled" disabled title="Waiting for admin approval">
                                <Clock3 size={13} /> Pending Admin Approval
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="button compact"
                                disabled={busy}
                                onClick={() => submitDownloadRequest(mat.id, null)}
                                title="Ask admin permission to download this note"
                              >
                                <Lock size={13} /> {matRevoked ? "Request Download Again" : "Request Download"}
                              </button>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </article>
                );
              })}
            </section>
          </div>
        )}
        </CourseDrilldownShell>
      </div>
    );
  }

  function renderNotes() {
    return renderNotesOrTasks("notes");
  }

  function renderTasks() {
    return renderNotesOrTasks("tasks");
  }

  function renderAttendance() {
    const totalDays = attendance.length;
    const presentCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "present").length;
    const lateCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "late").length;
    const absentCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
    const holidayCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "holiday").length;
    const workingDays = presentCount + lateCount + absentCount;
    const attendanceRate = workingDays > 0 ? Math.round(((presentCount + lateCount * 0.5) / workingDays) * 100) : 100;

    return (
      <div className="student-attendance-view">
        <section className="metrics student-metrics grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Overall Attendance</span>
              <span className="metric-icon green"><Clock3 size={17} /></span>
            </div>
            <div className="metric-value">{attendanceRate}%</div>
            <div className="metric-foot">{presentCount} of {workingDays} working sessions</div>
            <KpiTimestampFooter />
          </article>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Present</span>
              <span className="metric-icon green"><CheckCircle2 size={17} /></span>
            </div>
            <div className="metric-value">{presentCount}</div>
            <div className="metric-foot">On-time check-ins</div>
            <KpiTimestampFooter />
          </article>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Late</span>
              <span className="metric-icon amber"><Clock3 size={17} /></span>
            </div>
            <div className="metric-value">{lateCount}</div>
            <div className="metric-foot">Late arrivals</div>
            <KpiTimestampFooter />
          </article>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Absent</span>
              <span className="metric-icon rose"><X size={17} /></span>
            </div>
            <div className="metric-value">{absentCount}</div>
            <div className="metric-foot">Recorded absences</div>
            <KpiTimestampFooter />
          </article>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Holidays</span>
              <span className="metric-icon purple"><Sparkles size={17} /></span>
            </div>
            <div className="metric-value">{holidayCount}</div>
            <div className="metric-foot">Campus &amp; official holidays</div>
            <KpiTimestampFooter />
          </article>
          {classCompletionSummary.isAllCompleted || classCompletionSummary.completedCount > 0 ? (
            <article className="card metric-card student-att-completed-card">
              <div className="metric-top">
                <span>Class Status</span>
                <span className="metric-icon green"><CheckCircle2 size={17} /></span>
              </div>
              <div className="metric-value student-att-completed-value">
                {classCompletionSummary.isAllCompleted ? "Completed" : `${classCompletionSummary.completedCount}/${classCompletionSummary.totalCount}`}
              </div>
              <div className="metric-foot student-att-completed-foot">
                {classCompletionSummary.isAllCompleted ? "All classes completed · Attendance closed" : "Completed classes locked"}
              </div>
            </article>
          ) : null}
        </section>

        <AttendanceCalendar
          records={attendance}
          courses={courses}
          enrollments={enrolledCourseRows.map((r) => ({ ...r, student_id: activeStudentId }))}
          studentId={activeStudentId}
          students={[
            {
              id: activeStudentId,
              full_name: activeStudent?.full_name || "Student",
              email: activeStudent?.email || "",
              timing: activeStudent?.timing || "",
              batch_type: selfProfileLoaded
                ? studentBatchTypeGlobal
                : activeStudent?.batch_type || studentBatchTypeGlobal,
              classes_completed: studentClassesCompletedGlobal || Boolean(activeStudent?.classes_completed),
            },
          ]}
          isAdmin={false}
        />
      </div>
    );
  }

  function renderUpdates() {
    const filtered = visibleNotifications.filter((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.trim().toLowerCase()));
    return <section className="portal-list">{filtered.map((item) => <article className="card portal-item" key={item.id}><div className="portal-item-heading"><span className="portal-item-icon test"><Mail size={17} /></span><span className="portal-item-title"><strong>{item.title}</strong><small>{dateLabel(item.created_at)}</small></span><span className={`portal-status ${item.read_at ? "submitted" : "pending"}`}>{item.read_at ? "Read" : "New"}</span></div><p className="portal-description">{item.body}</p>{!item.read_at && <button className="text-link" type="button" onClick={async () => {
      const { error: updateError } = await supabase.from("student_notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id);
      if (updateError) setError(`Could not mark update as read: ${updateError.message}`);
      else setNotifications((current) => current.map((notification) => notification.id === item.id ? { ...notification, read_at: new Date().toISOString() } : notification));
    }}>Mark as read</button>}</article>)}{!filtered.length && <div className="card portal-empty"><Mail size={22} /><strong>No updates</strong><span>Assignment and test notifications will appear here.</span></div>}</section>;
  }

  function renderMessages() {
    const selectedMessages = messages.filter((message) => message.conversation_id === selectedConversation);
    return <div className="card student-inbox grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="thread-list"><div className="thread-list-heading"><strong>Your conversations</strong><button className="icon-button" aria-label="New message" type="button" onClick={() => { setSelectedConversation(""); setMessageDraft(""); }}><Plus size={15} /></button></div>
        {filteredConversations.map((conversation) => {
          const lastMessage = messages.filter((message) => message.conversation_id === conversation.id).at(-1);
          return <button className={`thread-preview ${selectedConversation === conversation.id ? "active" : ""}`} key={conversation.id} type="button" onClick={() => { setSelectedConversation(conversation.id); setNewSubject(""); }}>
            <span className="thread-avatar"><Mail size={15} /></span><span><strong>{conversation.subject}</strong><small>{lastMessage?.body ?? "No messages yet"}</small></span>
          </button>;
        })}
        {!filteredConversations.length && <p className="thread-empty">Start a conversation with your institution.</p>}
      </aside>
      <section className="thread-body">
        <div className="thread-heading"><div><strong>{activeConversation?.subject ?? "New message"}</strong><small>{activeConversation ? "Your message thread with the institution" : "Send a message to the institution team"}</small></div></div>
        {activeConversation ? <div className="thread-messages">{currentThread.map((message) => <div className={`chat-message ${message.sender_id === effectiveUser?.id ? "mine" : ""}`} key={message.id}><span>{message.sender_id === effectiveUser?.id ? "You" : "LearnForge team"}</span><p>{message.body}</p><small>{dateLabel(message.created_at)}</small></div>)}</div> : <div className="thread-empty-state"><MessageSquare size={22} /><strong>How can we help?</strong><span>Start a new conversation with your institution.</span></div>}
        <form className="message-compose" onSubmit={sendMessage}>
          {!activeConversation && <label className="form-field"><span>Subject</span><input required maxLength={150} value={newSubject} onChange={(event) => setNewSubject(event.target.value)} placeholder="What would you like to discuss?" /></label>}
          <label className="sr-only" htmlFor="student-message">Your message</label><textarea id="student-message" rows="3" maxLength="10000" required value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} placeholder="Write a message…" />
          <div className="compose-footer"><span>Messages are visible to the institution support team.</span><button className="button primary" disabled={busy || !messageDraft.trim()}><Send size={14} />Send message</button></div>
        </form>
      </section>
    </div>;
  }

  function renderOverview() {
    const submittedCount = submissions.length;
    const completedTests = attempts.length;
    const upcomingAssignments = allowedAssignments.filter((item) => !isPast(item.due_at) && !submissionByAssignment.has(item.id)).length;
    const studentOnlyNotes = notes.filter(isNoteRecord);
    const studentOnlyTasks = notes.filter(isTaskRecord);
    const pendingTasksCount = studentOnlyTasks.filter((n) => n.status !== "completed").length;

    // Overall Attendance Rate %
    const totalDays = attendance.length;
    const presentCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "present").length;
    const lateCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "late").length;
    const holidayCount = attendance.filter((r) => normalizeAttendanceStatus(r) === "holiday").length;
    const workingDays = attendance.filter((r) => {
      const s = normalizeAttendanceStatus(r);
      return s === "present" || s === "late" || s === "absent";
    }).length;
    const attendancePercentage = workingDays > 0 ? Math.round(((presentCount + lateCount * 0.5) / workingDays) * 100) : 100;

    // Recent Test Marks
    const recentAttempt = attempts[0];
    const recentTest = recentAttempt ? tests.find((t) => t.id === recentAttempt.assessment_id) : null;

    return <>
      <FestivalBanner role="student" />
      <div className="page-heading">
        <div>
          <div className="eyebrow">{new Intl.DateTimeFormat("en", { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date())}</div>
          <h1>Welcome, {activeStudent?.full_name || "Student"} <Sparkles className="greeting-icon" size={19} /></h1>
          <p>Your assignments, tests, and campus messages in one place.</p>
          <div className="student-overview-chips" style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "6px" }}>
            {(() => {
              const resolvedBatchSource = selfProfileLoaded
                ? { ...(activeStudent || {}), batch_type: studentBatchTypeGlobal }
                : activeStudent;
              const isWeekendBatch = getStudentBatchType(resolvedBatchSource) === "weekend";
              return (
                <div
                  className="student-timing-chip"
                  style={{
                    width: "fit-content",
                    background: isWeekendBatch ? "#fef3c7" : "#eef2ff",
                    color: isWeekendBatch ? "#92400e" : "#3730a3",
                    borderColor: isWeekendBatch ? "#fde68a" : "#c7d2fe",
                  }}
                >
                  <CalendarCheck size={13} /> Batch: <strong>{getBatchScheduleLabel(resolvedBatchSource)}</strong>
                </div>
              );
            })()}
            {activeStudent?.timing && (
              <div className="student-timing-chip" style={{ width: "fit-content" }}>
                <Clock3 size={13} /> Class Timing: <strong>{activeStudent.timing}</strong>
              </div>
            )}
            <button
              type="button"
              className="student-timing-chip student-profile-copy-chip"
              onClick={() => copyProfileValue("overview-id", formatStudentCode(activeStudent), "Student ID")}
              title="Click to copy your LearnForge Student ID"
              style={{ width: "fit-content" }}
            >
              {copiedProfileKey === "overview-id" ? <Check size={12} /> : <Copy size={12} />}
              <span>Student ID: <strong>{formatStudentCode(activeStudent)}</strong></span>
            </button>
            {classCompletionSummary.completedCount > 0 && (
              <button
                type="button"
                className="student-timing-chip"
                onClick={() => navigate("Courses")}
                style={{
                  cursor: "pointer",
                  background: "#dcfce7",
                  color: "#166534",
                  borderColor: "#86efac",
                  gap: "6px",
                }}
                title="View your completed classes"
              >
                <CheckCircle2 size={13} />
                <span>
                  {classCompletionSummary.isAllCompleted
                    ? "All Classes Completed ✓"
                    : `Classes Completed: ${classCompletionSummary.completedCount}/${classCompletionSummary.totalCount}`}
                </span>
              </button>
            )}
            {visiblePortalTrainers.length > 0 && (() => {
              const primaryTrainer = visiblePortalTrainers[0];
              const pRevs = visibleStudentTrainerReviews.filter((r) => reviewMatchesTrainer(r, primaryTrainer));
              const pAvg = pRevs.length
                ? (pRevs.reduce((sum, r) => sum + Number(r.rating || 0), 0) / pRevs.length).toFixed(1)
                : "0.0";
              const availability = getTrainerAvailabilitySummary(
                trainerSessions,
                primaryTrainer.id,
                studentTodayIso
              );
              return (
                <>
                  <button
                    type="button"
                    className="student-timing-chip student-trainer-pill"
                    onClick={() => setViewingTrainerProfile(primaryTrainer)}
                    style={{ cursor: "pointer", background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe", gap: "6px" }}
                    title="View your trainer's profile and ratings"
                  >
                    <GraduationCap size={13} />
                    <span>
                      Trainer: <strong>{primaryTrainer.full_name || "Instructor"}</strong>
                    </span>
                    <span>·</span>
                    <StarRow rating={Math.round(Number(pAvg))} size={12} />
                    <strong>{pAvg}★</strong>
                    <span>({pRevs.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`badge ${availability.isOnline ? "green" : "gray"}`}
                    onClick={() => navigate("My Trainer")}
                    style={{ border: "none", cursor: "pointer", padding: "6px 10px", fontSize: "12px", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "6px" }}
                    title="View trainer login/logout status"
                  >
                    <span className={availability.isOnline ? "online-pulse-dot" : "offline-dot"} />
                    <span>{availability.isOnline ? "Trainer Login" : "Trainer Logout"}</span>
                  </button>
                </>
              );
            })()}
          </div>
        </div>
        <button className="button student-refresh-btn" onClick={loadPortal}>Refresh data</button>
      </div>

      {!loading && enrolledCourseIds.size === 0 && (
        <div
          className="portal-alert"
          style={{
            marginBottom: "18px",
            background: "#fffbeb",
            borderColor: "#fde68a",
            color: "#92400e",
          }}
        >
          <span>
            <strong>No courses assigned yet.</strong> Once your administrator manually adds your course(s), your syllabus, assignments, and course content will appear here.
          </span>
        </div>
      )}

      <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Assignments")}>
          <div className="metric-top"><span>Assignments Due</span><span className="metric-icon blue"><BookOpen size={17} /></span></div>
          <div className="metric-value">{upcomingAssignments}</div>
          <div className="metric-foot">{submittedCount} completed tasks</div>
          <KpiTimestampFooter />
        </article>

        <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Attendance")}>
          <div className="metric-top"><span>Attendance Rate</span><span className="metric-icon green"><Clock3 size={17} /></span></div>
          <div className="metric-value">{attendancePercentage}%</div>
          <div className="metric-foot">{presentCount} present · {holidayCount > 0 ? `${holidayCount} hol · ` : ""}{totalDays} recorded</div>
          <KpiTimestampFooter />
        </article>

        <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Tests")}>
          <div className="metric-top"><span>Tests Completed</span><span className="metric-icon amber"><ClipboardList size={17} /></span></div>
          <div className="metric-value">{completedTests}</div>
          <div className="metric-foot">{recentAttempt ? `Latest: ${recentAttempt.score}/${recentAttempt.max_score} pts` : "Automatic evaluations"}</div>
          <KpiTimestampFooter />
        </article>

        <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Notes")}>
          <div className="metric-top"><span>Learning Notes</span><span className="metric-icon purple"><FileText size={17} /></span></div>
          <div className="metric-value">{studentOnlyNotes.length}</div>
          <div className="metric-foot">{studentOnlyTasks.length} tasks{pendingTasksCount > 0 ? ` (${pendingTasksCount} pending)` : ""}</div>
          <KpiTimestampFooter />
        </article>
      </section>
      <section className="student-overview-grid grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <article className="card panel"><div className="panel-heading"><div><h2>Next assignments</h2><p>Keep an eye on upcoming deadlines</p></div><button className="text-link" onClick={() => navigate("Assignments")}>All assignments <ArrowRight size={13} /></button></div>
          {allowedAssignments.slice(0, 3).map((assignment) => <div className="overview-work-item" key={assignment.id}><span className="portal-item-icon assignment"><BookOpen size={15} /></span><span><strong>{assignment.title}</strong><small>Due {dateLabel(assignment.due_at)}</small></span><span className={`portal-status ${submissionByAssignment.has(assignment.id) ? "submitted" : isPast(assignment.due_at) ? "overdue" : "pending"}`}>{submissionByAssignment.has(assignment.id) ? "Submitted" : isPast(assignment.due_at) ? "Past due" : "To do"}</span></div>)}
          {!allowedAssignments.length && <div className="portal-empty compact"><BookOpen size={18} /><span>No assignments are published yet.</span></div>}
        </article>
        <article className="card panel"><div className="panel-heading"><div><h2>Course Syllabus &amp; Roadmaps</h2><p>Access outlines and official syllabi</p></div><button className="text-link" onClick={() => navigate("Syllabus")}>All syllabi <ArrowRight size={13} /></button></div>
          {courses.filter((c) => enrolledCourseIds.has(c.id)).slice(0, 3).map((course) => (
            <div className="overview-work-item" key={course.id} style={{ cursor: "pointer" }} onClick={() => { setSyllabusCourseFilter(course.id); navigate("Syllabus"); }}>
              <span className="portal-item-icon" style={{ background: "#f0fdf4", color: "#166534" }}><FileSpreadsheet size={15} /></span>
              <span><strong>{course.code} · {course.name}</strong><small>{course.instructor ? `Faculty: ${course.instructor}` : "Syllabus available"}</small></span>
              <button className="quiet-icon" type="button" aria-label={`Open syllabus for ${course.name}`}><ArrowRight size={15} /></button>
            </div>
          ))}
          {courses.filter((c) => enrolledCourseIds.has(c.id)).length === 0 && (
            <div className="portal-empty compact">
              <FileSpreadsheet size={18} />
              <span>No courses enrolled yet. Course syllabi appear here once added by your administrator.</span>
            </div>
          )}
        </article>
      </section>

      {/* Trainer Rating & Student Feedback Overview Card */}
      {visiblePortalTrainers.length > 0 && (() => {
        const primaryTrainer = visiblePortalTrainers[0];
        const tRevs = sortReviewsNewestFirst(visibleStudentTrainerReviews.filter((r) => reviewMatchesTrainer(r, primaryTrainer)));
        const avg = tRevs.length
          ? (tRevs.reduce((sum, r) => sum + Number(r.rating || 0), 0) / tRevs.length).toFixed(1)
          : "0.0";
        const reviewAllowed = canStudentReviewTrainer(primaryTrainer);
        const alreadyReviewedOverview = hasReviewedTrainer(primaryTrainer);

        return (
          <section className="card panel student-trainer-overview-card" style={{ marginTop: "18px" }}>
            <div className="panel-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <span
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "10px",
                    background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                    color: "#ffffff",
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: "15px",
                  }}
                >
                  {(primaryTrainer.full_name || "TR").slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <h2 style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", margin: 0 }}>
                    <span>Trainer: {primaryTrainer.full_name || "Instructor"}</span>
                    <span className="badge amber" style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                      <StarRow rating={Math.round(Number(avg))} size={12} />
                      <span>{avg} / 5 ({tRevs.length} reviews)</span>
                    </span>
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
                    {alreadyReviewedOverview
                      ? "Your one-time review has been submitted. Thank you for your feedback!"
                      : reviewAllowed
                      ? "Rating & feedback is enabled — submit your one-time review for this trainer!"
                      : "Rating unlocks automatically once your class is completed (or when enabled by Admin)"}
                  </p>
                </div>
              </div>

              <div className="student-trainer-overview-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button primary compact"
                  onClick={() => setViewingTrainerProfile(primaryTrainer)}
                >
                  <Star size={13} />{" "}
                  {alreadyReviewedOverview
                    ? `View All ${tRevs.length} Reviews`
                    : reviewAllowed
                    ? "Rate & View Reviews"
                    : `View All ${tRevs.length} Reviews`}
                </button>
                <button type="button" className="text-link" onClick={() => navigate("My Trainer")}>
                  My Trainer <ArrowRight size={13} />
                </button>
              </div>
            </div>

            {tRevs.length > 0 && (
              <>
                <div className="student-reviews-grid grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginTop: "10px" }}>
                  {(showAllOverviewReviews ? tRevs : tRevs.slice(0, 6)).map((rev) => {
                    const meta = formatReviewerMeta(rev);
                    const revDate = getReviewTimestamp(rev);
                    return (
                      <div
                        key={rev.id}
                        className="lf-review-card"
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                          <div>
                            <div className="lf-review-name-row">
                              <strong style={{ fontSize: "12.5px", color: "var(--ink)" }}>{rev.student_name || "Student"}</strong>
                              <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                                <BadgeCheck size={13} />
                              </span>
                            </div>
                            {meta && <div style={{ fontSize: "11px", color: "var(--muted)" }}>{meta}</div>}
                          </div>
                          <StarRow rating={rev.rating} size={12} />
                        </div>
                        {rev.course_name && (
                          <div style={{ marginTop: "4px" }}>
                            <span className="course-code-badge" style={{ fontSize: "10px", padding: "1px 6px" }}>{rev.course_name}</span>
                          </div>
                        )}
                        {rev.review_text && (
                          <p className={`lf-review-text ${showAllOverviewReviews ? "" : "lf-review-text-clamp"}`}>
                            {rev.review_text}
                          </p>
                        )}
                        {revDate && (
                          <small style={{ fontSize: "10.5px", color: "var(--muted)" }}>
                            {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(revDate))}
                          </small>
                        )}
                      </div>
                    );
                  })}
                </div>
                {tRevs.length > 6 && (
                  <div style={{ display: "flex", justifyContent: "center", marginTop: "12px" }}>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setShowAllOverviewReviews((prev) => !prev)}
                    >
                      {showAllOverviewReviews ? "Show Fewer Reviews" : `Show All ${tRevs.length} Ratings & Reviews`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })()}
    </>;
  }

  function renderMyTrainer() {
    if (visiblePortalTrainers.length === 0) {
      return (
        <div className="card portal-empty" style={{ padding: "48px 24px", textAlign: "center" }}>
          <GraduationCap size={36} style={{ color: "var(--muted)", margin: "0 auto 12px" }} />
          <strong style={{ fontSize: "16px", color: "var(--ink)", display: "block" }}>No Trainer Assigned Yet</strong>
          <p style={{ maxWidth: "460px", margin: "8px auto 0", color: "var(--muted)", fontSize: "13.5px", lineHeight: 1.5 }}>
            Once your administrator assigns an instructor or enrolls you in a course with a trainer, their profile and review options will appear here.
          </p>
        </div>
      );
    }

    return (
      <section className="portal-list" style={{ gap: "18px" }}>
        {visiblePortalTrainers.map((trainer) => {
          const tReviews = sortReviewsNewestFirst(visibleStudentTrainerReviews.filter((r) => reviewMatchesTrainer(r, trainer)));
          const avg = tReviews.length
            ? (tReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / tReviews.length).toFixed(1)
            : "0.0";
          const reviewAllowed = canStudentReviewTrainer(trainer);
          const myAnyRev = trainerReviews.find(
            (r) => effectiveUser?.id && r.student_id === effectiveUser.id && reviewMatchesTrainer(r, trainer)
          );
          const myRev = myAnyRev && myAnyRev.can_use_on_dashboard !== false ? myAnyRev : null;
          const tCourses = courses.filter(
            (c) =>
              enrolledCourseIds.has(c.id) &&
              (c.trainer_id === trainer.id ||
                (trainer.full_name && c.instructor && c.instructor.toLowerCase().trim() === trainer.full_name.toLowerCase().trim()))
          );

          return (
            <article className="card student-trainer-card" key={trainer.id || trainer.full_name} style={{ padding: "22px" }}>
              <div className="student-trainer-card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "14px", minWidth: 0 }}>
                  <span
                    style={{
                      width: "52px",
                      height: "52px",
                      borderRadius: "12px",
                      background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                      color: "#ffffff",
                      display: "grid",
                      placeItems: "center",
                      fontSize: "18px",
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {(trainer.full_name || "TR").slice(0, 2).toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "18px", color: "var(--ink)" }}>
                        {trainer.full_name || "Instructor"}
                      </strong>
                      <span className="badge blue">Trainer / Instructor</span>
                      {(() => {
                        const av = getTrainerAvailabilitySummary(trainerSessions, trainer.id, studentTodayIso);
                        return (
                          <span className={`badge ${av.isOnline ? "green" : "gray"}`} style={{ fontSize: "11px", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <span className={av.isOnline ? "online-pulse-dot" : "offline-dot"} />
                            {av.isOnline ? "Login" : "Logout"}
                          </span>
                        );
                      })()}
                      {reviewAllowed ? (
                        <span className="badge green" style={{ fontSize: "11px" }}>
                          <CheckCircle2 size={11} /> Rating &amp; Feedback Enabled
                        </span>
                      ) : (
                        <span className="badge gray" style={{ fontSize: "11px" }}>
                          <Lock size={11} /> Rating Off · Unlocks on Completion or Admin Approval
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                      <StarRow rating={Math.round(Number(avg))} size={15} />
                      <strong style={{ fontSize: "14px", color: "var(--ink)" }}>{avg} / 5</strong>
                      <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                        ({tReviews.length} review{tReviews.length === 1 ? "" : "s"})
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="button primary student-trainer-cta"
                  onClick={() => setViewingTrainerProfile(trainer)}
                >
                  <Star size={14} />{" "}
                  {myAnyRev
                    ? `View Profile & Reviews (${tReviews.length})`
                    : reviewAllowed
                    ? "View Profile & Share Review"
                    : `View Profile & Reviews (${tReviews.length})`}
                </button>
              </div>

              {tCourses.length > 0 && (
                <div style={{ marginTop: "14px", display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                  <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>Your Courses with This Trainer:</span>
                  {tCourses.map((c) => (
                    <span key={c.id} className="course-code-badge" style={{ fontSize: "11px" }}>
                      {c.code} · {c.name}
                    </span>
                  ))}
                </div>
              )}

              {myRev ? (
                <div
                  style={{
                    marginTop: "14px",
                    padding: "12px 14px",
                    borderRadius: "8px",
                    background: "#f8fafc",
                    border: "1px solid #bfdbfe",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <div>
                      <div className="lf-review-name-row">
                        <strong style={{ fontSize: "12.5px", color: "#1d4ed8" }}>Your Submitted Rating &amp; Feedback</strong>
                        <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                          <BadgeCheck size={14} />
                        </span>
                      </div>
                      {(myRev.student_name || myRev.designation) && (
                        <small style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                          {myRev.student_name || activeStudent?.full_name}
                          {myRev.designation ? ` · ${myRev.designation}` : ""}
                        </small>
                      )}
                    </div>
                    <StarRow rating={myRev.rating} size={13} />
                  </div>
                  <p className="lf-review-text">{myRev.review_text}</p>
                </div>
              ) : null}

              {/* Inline Rating & Feedback Form when Admin Allows It (One-Time Only) */}
              {myAnyRev ? (
                <div
                  style={{
                    marginTop: "14px",
                    padding: "12px 14px",
                    borderRadius: "8px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    fontSize: "12.5px",
                    color: "#166534",
                  }}
                >
                  <CheckCircle2 size={15} style={{ color: "#16a34a", flexShrink: 0 }} />
                  <span>
                    <strong>Review Submitted:</strong> Only one review per trainer is allowed. Thank you for rating {trainer.full_name || "your trainer"}!
                  </span>
                </div>
              ) : reviewsTableMissing ? (
                <div
                  className="portal-alert"
                  style={{
                    marginTop: "14px",
                    background: "#fffbeb",
                    borderColor: "#fde68a",
                    color: "#92400e",
                  }}
                >
                  <span>
                    <strong>Database Setup Needed:</strong> The <code>trainer_reviews</code> table and review permission columns are not applied to your connected Supabase project yet.
                  </span>
                </div>
              ) : reviewAllowed ? (() => {
                const defaultCourseStr = getStudentCourseLabelForTrainer(trainer);
                const draft = inlineReviewDrafts[trainer.id] ?? {
                  studentName: myRev?.student_name || activeStudent?.full_name || "",
                  designation: myRev?.designation || "",
                  degree: myRev?.degree || "",
                  courseName: myRev?.course_name || defaultCourseStr,
                  rating: myRev?.rating || 5,
                  hoverRating: 0,
                  reviewText: myRev?.review_text || "",
                };
                const isSavingInline = inlineReviewSavingId === trainer.id;
                const cleanNameVal = String(draft.studentName ?? myRev?.student_name ?? activeStudent?.full_name ?? "").trim();
                const cleanDesigVal = String(draft.designation ?? myRev?.designation ?? "").trim();
                const cleanDegreeVal = String(draft.degree ?? myRev?.degree ?? "").trim();
                const cleanCourseVal = String(draft.courseName ?? myRev?.course_name ?? defaultCourseStr).trim();
                return (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const text = String(draft.reviewText || "").trim();
                      if (!cleanNameVal || !cleanDesigVal || !cleanDegreeVal || !cleanCourseVal || !text) {
                        setError("Please fill in Name, Designation, Degree / Qualification, Course, Rating, and Review Feedback.");
                        return;
                      }
                      setInlineReviewSavingId(trainer.id);
                      setError("");
                      try {
                        await handleSubmitTrainerReview({
                          trainerId: trainer.id,
                          studentId: effectiveUser?.id,
                          studentName: cleanNameVal,
                          designation: cleanDesigVal,
                          degree: cleanDegreeVal,
                          courseName: cleanCourseVal,
                          rating: Number(draft.rating) || 5,
                          reviewText: text,
                        });
                      } catch (err) {
                        setError(err.message || "Could not send your rating and feedback.");
                      } finally {
                        setInlineReviewSavingId("");
                      }
                    }}
                    style={{
                      marginTop: "16px",
                      padding: "16px",
                      borderRadius: "10px",
                      background: "#eef2ff",
                      border: "1px solid #c7d2fe",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                      <div>
                        <strong style={{ fontSize: "14px", color: "#312e81", display: "flex", alignItems: "center", gap: "6px" }}>
                          <Star size={15} fill="#f59e0b" style={{ color: "#f59e0b" }} />
                          Send Rating &amp; Feedback to Your Trainer
                        </strong>
                        <small style={{ fontSize: "12px", color: "#4338ca" }}>
                          Rating access is enabled (one-time review only). Share how {trainer.full_name || "your trainer"} helped you learn.
                        </small>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <StarRow
                          rating={draft.rating}
                          hoverRating={draft.hoverRating || 0}
                          onHover={(val) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, hoverRating: val },
                            }))
                          }
                          onSelect={(val) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, rating: val },
                            }))
                          }
                          size={20}
                          interactive={true}
                        />
                        <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#4338ca" }}>{draft.rating}/5</span>
                      </div>
                    </div>

                    <div className="form-grid-2" style={{ marginBottom: "10px" }}>
                      <label className="form-field" style={{ margin: 0 }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Student / Reviewer Name *</span>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          placeholder="Enter your full name"
                          value={draft.studentName ?? ""}
                          onChange={(e) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, studentName: e.target.value },
                            }))
                          }
                          style={{
                            padding: "8px 11px",
                            borderRadius: "8px",
                            border: "1px solid #c7d2fe",
                            background: "#ffffff",
                            fontSize: "13px",
                          }}
                        />
                      </label>
                      <label className="form-field" style={{ margin: 0 }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Designation *</span>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          placeholder="e.g. College Student, Software Developer, Intern"
                          value={draft.designation ?? ""}
                          onChange={(e) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, designation: e.target.value },
                            }))
                          }
                          style={{
                            padding: "8px 11px",
                            borderRadius: "8px",
                            border: "1px solid #c7d2fe",
                            background: "#ffffff",
                            fontSize: "13px",
                          }}
                        />
                      </label>
                      <label className="form-field" style={{ margin: 0 }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Degree / Qualification *</span>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          placeholder="e.g. B.E., MBA"
                          value={draft.degree ?? ""}
                          onChange={(e) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, degree: e.target.value },
                            }))
                          }
                          style={{
                            padding: "8px 11px",
                            borderRadius: "8px",
                            border: "1px solid #c7d2fe",
                            background: "#ffffff",
                            fontSize: "13px",
                          }}
                        />
                      </label>
                      <label className="form-field" style={{ margin: 0 }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Course *</span>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          placeholder="e.g. DATA ANALYST, SAP ABAP, Python"
                          value={draft.courseName ?? ""}
                          onChange={(e) =>
                            setInlineReviewDrafts((prev) => ({
                              ...prev,
                              [trainer.id]: { ...draft, courseName: e.target.value },
                            }))
                          }
                          style={{
                            padding: "8px 11px",
                            borderRadius: "8px",
                            border: "1px solid #c7d2fe",
                            background: "#ffffff",
                            fontSize: "13px",
                          }}
                        />
                      </label>
                    </div>

                    <label className="form-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81", marginBottom: "4px" }}>Review Feedback *</span>
                      <textarea
                        rows={3}
                        maxLength={600}
                        required
                        placeholder={`Write your feedback for ${trainer.full_name || "your trainer"}...`}
                        value={draft.reviewText}
                        onChange={(e) =>
                          setInlineReviewDrafts((prev) => ({
                            ...prev,
                            [trainer.id]: { ...draft, reviewText: e.target.value },
                          }))
                        }
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          borderRadius: "8px",
                          border: "1px solid #c7d2fe",
                          background: "#ffffff",
                          fontSize: "13px",
                          resize: "vertical",
                        }}
                      />
                    </label>

                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "10px" }}>
                      <button
                        type="submit"
                        className="button primary compact"
                        disabled={isSavingInline || !cleanNameVal || !cleanDesigVal || !cleanDegreeVal || !cleanCourseVal || !String(draft.reviewText || "").trim()}
                      >
                        <Send size={13} /> {isSavingInline ? "Sending…" : "Send Rating & Feedback"}
                      </button>
                    </div>
                  </form>
                );
              })() : (
                <div
                  style={{
                    marginTop: "14px",
                    padding: "12px 14px",
                    borderRadius: "8px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    fontSize: "12.5px",
                    color: "#475569",
                  }}
                >
                  <Lock size={15} style={{ color: "#4f46e5", flexShrink: 0 }} />
                  <span>
                    Rating &amp; feedback submission is currently locked for {isAdminPreview ? (activeStudent?.full_name || "this student") : "your account"}. Once an administrator clicks <strong>Allow Rating</strong>, you can send your star rating and feedback here.
                  </span>
                </div>
              )}

              {tReviews.length > 0 && (
                <div style={{ marginTop: "16px", borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                    <strong style={{ fontSize: "13.5px", color: "var(--ink)" }}>
                      All Student Ratings &amp; Reviews ({tReviews.length})
                    </strong>
                    <button type="button" className="text-link" onClick={() => setViewingTrainerProfile(trainer)}>
                      Open in Modal
                    </button>
                  </div>
                  <div className="student-reviews-grid grid grid-cols-1 md:grid-cols-2 gap-3">
                    {tReviews.map((rev) => {
                      const meta = formatReviewerMeta(rev);
                      const revDate = getReviewTimestamp(rev);
                      return (
                        <div key={rev.id} className="lf-review-card">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                            <div>
                              <div className="lf-review-name-row">
                                <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{rev.student_name || "Student"}</strong>
                                <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                                  <BadgeCheck size={14} />
                                </span>
                              </div>
                              {meta && <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "1px" }}>{meta}</div>}
                            </div>
                            <StarRow rating={rev.rating} size={13} />
                          </div>
                          {rev.course_name && (
                            <div style={{ marginTop: "6px" }}>
                              <span className="course-code-badge" style={{ fontSize: "10px", padding: "1px 6px" }}>{rev.course_name}</span>
                            </div>
                          )}
                          {rev.review_text && (
                            <p className="lf-review-text">
                              {rev.review_text}
                            </p>
                          )}
                          {revDate && (
                            <small style={{ fontSize: "11px", color: "var(--muted)" }}>
                              {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(revDate))}
                            </small>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>
    );
  }

  function renderInternships() {
    const internIds = new Set(enrolledInternCourses.map((c) => c.id));
    const internTasks = notes.filter((n) => internIds.has(n.course_id) && isTaskRecord(n));
    const internAssignments = allowedAssignments.filter((a) => internIds.has(a.course_id));
    const internMaterials = materials.filter((m) => internIds.has(m.course_id) || permittedMaterialIds.has(m.id));
    const internAtt = attendance.filter((r) => !r.course_id || internIds.has(r.course_id));
    const pres = internAtt.filter((r) => normalizeAttendanceStatus(r) === "present").length;
    const late = internAtt.filter((r) => normalizeAttendanceStatus(r) === "late").length;
    const abs = internAtt.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
    const working = pres + late + abs;
    const attRate = working > 0 ? Math.round(((pres + late * 0.5) / working) * 100) : 100;

    if (!enrolledInternCourses.length) {
      return (
        <div className="card portal-empty" style={{ padding: "48px 24px", textAlign: "center" }}>
          <Briefcase size={36} style={{ color: "var(--muted)", margin: "0 auto 12px" }} />
          <strong style={{ fontSize: "16px", color: "var(--ink)", display: "block" }}>No Internship Enrollments Yet</strong>
          <p style={{ maxWidth: "460px", margin: "8px auto 0", color: "var(--muted)", fontSize: "13.5px", lineHeight: 1.5 }}>
            Once your administrator enrolls you in an Internship track, your projects, daily tasks, mentor profile, syllabus, and attendance will appear here.
          </p>
        </div>
      );
    }

    return (
      <div className="student-internships-view">
        <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top"><span>Enrolled Internships</span><span className="metric-icon blue"><Briefcase size={17} /></span></div>
            <div className="metric-value">{enrolledInternCourses.length}</div>
            <div className="metric-foot">Active internship tracks</div>
          </article>
          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Tasks")}>
            <div className="metric-top"><span>Internship Tasks</span><span className="metric-icon purple"><FileText size={17} /></span></div>
            <div className="metric-value">{internTasks.length}</div>
            <div className="metric-foot">{internTasks.filter((t) => t.status === "completed").length} completed</div>
          </article>
          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Assignments")}>
            <div className="metric-top"><span>Projects &amp; Assignments</span><span className="metric-icon amber"><BookOpen size={17} /></span></div>
            <div className="metric-value">{internAssignments.length}</div>
            <div className="metric-foot">{internAssignments.filter((a) => submissionByAssignment.has(a.id)).length} submitted</div>
          </article>
          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => navigate("Attendance")}>
            <div className="metric-top"><span>Attendance Rate</span><span className="metric-icon green"><Clock3 size={17} /></span></div>
            <div className="metric-value">{attRate}%</div>
            <div className="metric-foot">{pres} present · {internAtt.length} sessions</div>
          </article>
        </section>

        {/* Internship Cards */}
        <section className="courses-grid student-courses grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" style={{ marginBottom: "22px" }}>
          {enrolledInternCourses.map((course) => {
            const matchedTrainer =
              trainersList.find(
                (t) =>
                  t.id === course.trainer_id ||
                  (course.instructor && t.full_name && t.full_name.toLowerCase().trim() === course.instructor.toLowerCase().trim())
              ) || visiblePortalTrainers[0];
            const canRate = matchedTrainer ? canStudentReviewTrainer(matchedTrainer) : false;
            const alreadyReviewedIntern = matchedTrainer ? hasReviewedTrainer(matchedTrainer) : false;
            const internEnrRow = enrollmentByCourseId.get(course.id);
            const internCompleted = Boolean(internEnrRow?.is_completed);

            return (
              <article
                className={`card interactive-course-card student-course-card ${internCompleted ? "is-completed" : ""}`}
                key={course.id}
              >
                <div className="course-card-main">
                  <div className="course-card-top">
                    <div className="course-badges-group">
                      <span className="course-code-badge">{course.code}</span>
                      {course.department && <span className="course-dept-badge">{course.department}</span>}
                    </div>
                    <span
                      className={`portal-status student-course-status-pill ${internCompleted ? "submitted is-completed" : "pending is-enrolled"}`}
                    >
                      {internCompleted ? <><CheckCircle2 size={11} /> Completed</> : "Active Intern"}
                    </span>
                  </div>
                  <div className="course-card-body">
                    <h3 className="course-card-title">{course.name}</h3>
                    <p className={`course-card-description ${course.description ? "" : "placeholder"}`}>
                      {course.description || "Internship roadmap and deliverables."}
                    </p>
                  </div>
                  <div className="course-meta-chips">
                    {course.instructor && (
                      <span className="course-meta-chip"><GraduationCap size={13} /> <span>Mentor: {course.instructor}</span></span>
                    )}
                    {course.schedule && (
                      <span className="course-meta-chip"><Clock3 size={13} /> <span>{course.schedule}</span></span>
                    )}
                    {course.room && (
                      <span className="course-meta-chip"><MapPin size={13} /> <span>{course.room}</span></span>
                    )}
                  </div>
                </div>
                <div className="student-card-footer-actions mt-auto pt-3 border-t border-[var(--line)] flex gap-2 flex-wrap justify-end">
                  {matchedTrainer && (
                    <button type="button" className="button compact" onClick={() => setViewingTrainerProfile(matchedTrainer)}>
                      <Star size={13} style={{ color: "#f59e0b" }} /> {canRate && !alreadyReviewedIntern ? "Rate Mentor" : `Mentor: ${matchedTrainer.full_name || "Trainer"}`}
                    </button>
                  )}
                  {isLabEligibleCourse(course) && (
                    <button type="button" className="button primary compact" onClick={() => navigate("Code Lab")}>
                      <Code2 size={13} /> Open Code Lab
                    </button>
                  )}
                  <button
                    type="button"
                    className="button compact"
                    onClick={() => {
                      setSyllabusCourseFilter(course.id);
                      navigate("Syllabus");
                    }}
                  >
                    <FileSpreadsheet size={13} /> Syllabus
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {/* Internship Projects / Assignments & Tasks */}
        <section className="student-overview-grid grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <article className="card panel">
            <div className="panel-heading">
              <div>
                <h2>Internship Projects &amp; Assignments ({internAssignments.length})</h2>
                <p>Submit files or repository links for your internship deliverables.</p>
              </div>
              <button type="button" className="text-link" onClick={() => navigate("Assignments")}>
                Open Assignments <ArrowRight size={13} />
              </button>
            </div>
            {internAssignments.length > 0 ? (
              internAssignments.map((a) => {
                const sub = submissionByAssignment.get(a.id);
                return (
                  <div className="overview-work-item" key={a.id} style={{ cursor: "pointer" }} onClick={() => { setSubmissionDraft(a.id); navigate("Assignments"); }}>
                    <span className="portal-item-icon assignment"><BookOpen size={15} /></span>
                    <span>
                      <strong>{a.title}</strong>
                      <small>Due {dateLabel(a.due_at)} {sub?.grade !== null && sub?.grade !== undefined ? `· Grade: ${sub.grade}/${a.total_marks || 100}` : ""}</small>
                    </span>
                    <span className={`portal-status ${sub ? "submitted" : isPast(a.due_at) ? "overdue" : "pending"}`}>
                      {sub ? "Submitted" : "Submit"}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="portal-empty compact"><BookOpen size={18} /><span>No internship assignments posted yet.</span></div>
            )}
          </article>

          <article className="card panel">
            <div className="panel-heading">
              <div>
                <h2>Internship Tasks &amp; Resources ({internTasks.length})</h2>
                <p>Assigned internship tasks, logs, and study materials.</p>
              </div>
              <button type="button" className="text-link" onClick={() => navigate("Tasks")}>
                All Tasks <ArrowRight size={13} />
              </button>
            </div>
            {internTasks.length > 0 ? (
              internTasks.slice(0, 5).map((t) => (
                <div className="overview-work-item" key={t.id} style={{ cursor: "pointer" }} onClick={() => navigate("Tasks")}>
                  <span className="portal-item-icon" style={{ background: "#eef2ff", color: "#4f46e5" }}><FileText size={15} /></span>
                  <span>
                    <strong>{t.title}</strong>
                    <small>{t.category || "Internship Task"} {t.due_at ? `· Due ${dateLabel(t.due_at)}` : ""}</small>
                  </span>
                  <span className={`portal-status ${t.status === "completed" ? "submitted" : "pending"}`}>
                    {t.status === "completed" ? "Done" : "Pending"}
                  </span>
                </div>
              ))
            ) : (
              <div className="portal-empty compact"><FileText size={18} /><span>No internship tasks assigned yet.</span></div>
            )}
            {internMaterials.filter((m) => internIds.has(m.course_id)).length > 0 && (
              <div className="student-intern-drive-bar" style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <span style={{ fontSize: "12.5px", color: "var(--muted)" }}>
                  {internMaterials.filter((m) => internIds.has(m.course_id)).length} internship document(s) in Drive
                </span>
                <button type="button" className="text-link" onClick={() => navigate("Drive & Files")}>
                  Open Drive &amp; Files <ArrowRight size={13} />
                </button>
              </div>
            )}
          </article>
        </section>
      </div>
    );
  }

  function renderProfile() {
    const activeCourses = courses.filter((c) => enrolledCourseIds.has(c.id));
    const fullName = activeStudent?.full_name || "Student";
    const email = activeStudent?.email || effectiveUser?.email || "—";
    const initials = fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST";
    const batchSource = !isAdminPreview && studentBatchTypeGlobal
      ? { ...(activeStudent || {}), batch_type: studentBatchTypeGlobal }
      : activeStudent;
    const batchLabel = getBatchScheduleLabel(batchSource);
    const isWeekendBatch = getStudentBatchType(batchSource) === "weekend";
    const portalUrl = typeof window !== "undefined" ? window.location.origin : "";
    const lastSignInRaw = !isAdminPreview ? effectiveUser?.last_sign_in_at : null;
    const authProvider = !isAdminPreview ? (effectiveUser?.app_metadata?.provider || "email") : "email";
    const unreadNotifsCount = visibleNotifications.filter((n) => !n.read_at).length;
    const studentIdCode = formatStudentCode(activeStudent);
    const joinedDate = activeStudent?.created_at || (!isAdminPreview ? effectiveUser?.created_at : null);

    const passwordTooShort = newStudentPassword.length > 0 && newStudentPassword.length < 6;
    const passwordsMismatch = confirmStudentPassword.length > 0 && newStudentPassword !== confirmStudentPassword;
    const passwordsMatch = newStudentPassword.length >= 6 && confirmStudentPassword === newStudentPassword;

    return (
      <div className="student-profile-view">
        {/* 1. Digital Student ID Card */}
        <section className="student-profile-hero student-id-card" aria-label="Student ID Card">
          <div className="student-id-card-top">
            <span className="student-id-brand">
              <GraduationCap size={16} />
              <span>LearnForge</span>
              <small>OFFICIAL STUDENT ID</small>
            </span>
            <button
              type="button"
              className="student-id-code-pill"
              onClick={() => copyProfileValue("id", studentIdCode, "Student ID")}
              title="Click to copy Student ID"
            >
              <span>{studentIdCode}</span>
              {copiedProfileKey === "id" ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>

          <div className="student-id-card-body">
            <div className="student-profile-hero-main">
              <span className="student-profile-hero-avatar" aria-hidden="true">{initials}</span>
              <div className="student-profile-hero-copy">
                <div className="student-profile-hero-title-row">
                  <h2>{fullName}</h2>
                  <span className={`student-id-status ${activeStudent?.is_approved === false ? "is-pending" : "is-active"}`}>
                    <i />
                    {activeStudent?.is_approved === false ? "Pending Approval" : "Active Student"}
                  </span>
                  {isAdminPreview && (
                    <span className="student-id-status is-preview">Admin Preview</span>
                  )}
                </div>
                <p className="student-profile-hero-email">{email}</p>
              </div>
            </div>

            <div className="student-profile-hero-actions">
              <button
                type="button"
                className="student-id-action-btn"
                onClick={() => copyProfileValue("email", email !== "—" ? email : "", "Email")}
              >
                {copiedProfileKey === "email" ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedProfileKey === "email" ? "Copied" : "Copy Email"}</span>
              </button>
              <button
                type="button"
                className="student-id-action-btn is-primary"
                onClick={() => navigate("Messages")}
              >
                <MessageSquare size={13} />
                <span>Support</span>
              </button>
            </div>
          </div>

          <div className="student-id-card-meta">
            <div className="student-id-meta-item">
              <span>Student ID</span>
              <strong>{studentIdCode}</strong>
            </div>
            <div className="student-id-meta-item">
              <span>Batch</span>
              <strong>{batchLabel}</strong>
            </div>
            <div className="student-id-meta-item">
              <span>Class Timing</span>
              <strong>{activeStudent?.timing || "Not assigned"}</strong>
            </div>
            <div className="student-id-meta-item">
              <span>Status</span>
              <strong>{classCompletionSummary.isAllCompleted ? "Completed" : (isWeekendBatch ? "Weekend Track" : "Weekday Track")}</strong>
            </div>
          </div>
        </section>

        {/* Quick Summary Strip */}
        <section className="metrics student-metrics student-profile-stats">
          <article className="card metric-card">
            <div className="metric-top"><span>Enrolled Courses</span><span className="metric-icon blue"><GraduationCap size={17} /></span></div>
            <div className="metric-value">{activeCourses.length}</div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Classes Completed</span><span className="metric-icon green"><CheckCircle2 size={17} /></span></div>
            <div className="metric-value">
              {classCompletionSummary.totalCount > 0
                ? `${classCompletionSummary.completedCount}/${classCompletionSummary.totalCount}`
                : (classCompletionSummary.isAllCompleted ? "Done" : "0")}
            </div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Assigned Trainers</span><span className="metric-icon amber"><Users size={17} /></span></div>
            <div className="metric-value">{myTrainers.length}</div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Unread Updates</span><span className="metric-icon rose"><Mail size={17} /></span></div>
            <div className="metric-value">{unreadNotifsCount}</div>
          </article>
        </section>

        {/* 2. Basic Details & Course Login Side-by-Side on Desktop */}
        <div className="student-profile-grid">
          {/* Basic Details Card */}
          <section className="card panel student-profile-panel">
            <div className="panel-heading">
              <div>
                <h2 className="student-profile-section-title">
                  <User size={17} /> Basic Details
                </h2>
                <p>Your student profile and enrollment information.</p>
              </div>
            </div>
            <dl className="student-profile-dl">
              <div>
                <dt>Student ID</dt>
                <dd>{studentIdCode}</dd>
              </div>
              <div>
                <dt>Full Name</dt>
                <dd>{fullName}</dd>
              </div>
              <div>
                <dt>Login Email</dt>
                <dd className="student-profile-break">{email}</dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>Student</dd>
              </div>
              <div>
                <dt>Batch Schedule</dt>
                <dd>{batchLabel}</dd>
              </div>
              <div>
                <dt>Class Timing</dt>
                <dd>{activeStudent?.timing || "Not assigned yet"}</dd>
              </div>
              <div>
                <dt>Account Status</dt>
                <dd>{activeStudent?.is_approved === false ? "Pending approval" : "Approved & Active"}</dd>
              </div>
              <div>
                <dt>Assigned Trainer{myTrainers.length === 1 ? "" : "s"}</dt>
                <dd>{myTrainers.length > 0 ? myTrainers.map((t) => t.full_name || "Trainer").join(", ") : "Not assigned yet"}</dd>
              </div>
              <div>
                <dt>Member Since</dt>
                <dd>{joinedDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(joinedDate)) : "—"}</dd>
              </div>
            </dl>
            <div className="student-profile-note">
              <ShieldCheck size={14} />
              <span>Need to update your name, batch, or timing? Reach out via <strong>Messages</strong> and your admin will update it.</span>
            </div>
          </section>

          {/* Course Login & Access Card */}
          <section className="card panel student-profile-panel">
            <div className="panel-heading">
              <div>
                <h2 className="student-profile-section-title">
                  <Monitor size={17} /> Course Login &amp; Access
                </h2>
                <p>Your portal sign-in credentials and session details.</p>
              </div>
            </div>

            <div className="student-profile-cred-list">
              <div className="student-profile-cred-row">
                <div>
                  <span className="student-profile-cred-label">Portal URL</span>
                  <strong className="student-profile-break">{portalUrl || "—"}</strong>
                </div>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => copyProfileValue("url", portalUrl, "Portal URL")}
                >
                  {copiedProfileKey === "url" ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedProfileKey === "url" ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <div className="student-profile-cred-row">
                <div>
                  <span className="student-profile-cred-label">Login Username / Email</span>
                  <strong className="student-profile-break">{email}</strong>
                </div>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => copyProfileValue("login", email !== "—" ? email : "", "Login email")}
                >
                  {copiedProfileKey === "login" ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedProfileKey === "login" ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <div className="student-profile-cred-row">
                <div>
                  <span className="student-profile-cred-label">Sign-in Method</span>
                  <strong style={{ textTransform: "capitalize" }}>{authProvider} &amp; Password</strong>
                </div>
                <span className="badge blue">Secured</span>
              </div>

              <div className="student-profile-cred-row">
                <div>
                  <span className="student-profile-cred-label">Last Sign In</span>
                  <strong>{lastSignInRaw ? dateLabel(lastSignInRaw, "Current session") : (isAdminPreview ? "Viewing as Admin" : "Current session")}</strong>
                </div>
                <span className={`badge ${hasItLabAccess ? "green" : "slate"}`}>
                  {hasItLabAccess ? "Code Lab ON" : "Standard"}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Enrolled Courses Login & Quick Access */}
        <section className="card panel student-profile-panel">
          <div className="panel-heading">
            <div>
              <h2 className="student-profile-section-title">
                <GraduationCap size={17} /> Enrolled Courses ({activeCourses.length})
              </h2>
              <p>Quick access to your active courses, schedules, syllabus, and practice labs.</p>
            </div>
            <button type="button" className="button compact" onClick={() => navigate("Courses")}>
              <span>View All Courses</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {activeCourses.length > 0 ? (
            <div className="student-profile-courses-grid">
              {activeCourses.map((course) => {
                const enr = enrollmentByCourseId.get(course.id);
                const isDone = Boolean(enr?.classes_completed || studentClassesCompletedGlobal || activeStudent?.classes_completed);
                const labEligible = isLabEligibleCourse(course);
                return (
                  <article className="student-profile-course-card" key={course.id}>
                    <div className="student-profile-course-head">
                      <span className="course-code-badge">{course.code || "COURSE"}</span>
                      <span className={`badge ${isDone ? "green" : "blue"}`}>
                        {isDone ? "Completed" : "Active"}
                      </span>
                    </div>
                    <strong>{course.name || "Untitled Course"}</strong>
                    <div className="student-profile-course-meta">
                      <span><Clock3 size={12} /> {course.schedule || activeStudent?.timing || "Schedule by trainer"}</span>
                      {course.instructor && <span><Users size={12} /> {course.instructor}</span>}
                    </div>
                    <div className="student-profile-course-actions">
                      <button type="button" className="button compact" onClick={() => navigate("Syllabus")}>
                        <FileSpreadsheet size={12} /> Syllabus
                      </button>
                      {labEligible ? (
                        <button type="button" className="button primary compact" onClick={() => navigate("Code Lab")}>
                          <Code2 size={12} /> Code Lab
                        </button>
                      ) : (
                        <button type="button" className="button compact" onClick={() => navigate("Drive & Files")}>
                          <HardDrive size={12} /> Materials
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty compact" style={{ padding: "20px" }}>
              <GraduationCap size={20} />
              <span>No courses enrolled yet. Contact your administrator to get enrolled.</span>
            </div>
          )}
        </section>

        {/* 3. Password & Security + 4. Settings & Preferences */}
        <div className="student-profile-grid">
          {/* Password & Security */}
          <section className="card panel student-profile-panel">
            <div className="panel-heading">
              <div>
                <h2 className="student-profile-section-title">
                  <KeyRound size={17} /> Password &amp; Security
                </h2>
                <p>
                  {isAdminPreview
                    ? `Set a new portal password for ${fullName}.`
                    : "Change your LearnForge login password anytime."}
                </p>
              </div>
            </div>

            <form className="student-profile-password-form" onSubmit={handleStudentPasswordSubmit}>
              <label className="form-field" style={{ margin: 0 }}>
                <span>New Password (min 6 characters)</span>
                <div className="cred-modal-input-row">
                  <input
                    type={showStudentPasswordInput ? "text" : "password"}
                    minLength={6}
                    required
                    value={newStudentPassword}
                    onChange={(e) => {
                      setNewStudentPassword(e.target.value);
                      if (passwordError) setPasswordError("");
                    }}
                    placeholder="Enter new password"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="button compact"
                    onClick={() => setShowStudentPasswordInput((prev) => !prev)}
                    aria-label={showStudentPasswordInput ? "Hide password" : "Show password"}
                    title={showStudentPasswordInput ? "Hide password" : "Show password"}
                  >
                    {showStudentPasswordInput ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>

              <label className="form-field" style={{ margin: 0 }}>
                <span>Confirm Password</span>
                <input
                  type={showStudentPasswordInput ? "text" : "password"}
                  minLength={6}
                  required
                  value={confirmStudentPassword}
                  onChange={(e) => {
                    setConfirmStudentPassword(e.target.value);
                    if (passwordError) setPasswordError("");
                  }}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
              </label>

              {(passwordTooShort || passwordsMismatch || passwordsMatch) && (
                <div className={`student-profile-pw-hint ${passwordsMatch ? "ok" : "warn"}`}>
                  {passwordTooShort
                    ? "Password must be at least 6 characters."
                    : passwordsMismatch
                    ? "Passwords do not match."
                    : "Passwords match — ready to update."}
                </div>
              )}

              {passwordError && (
                <div className="form-error" role="alert">
                  {passwordError}
                </div>
              )}

              <div className="student-profile-security-actions">
                <button type="submit" className="button primary" disabled={savingPassword}>
                  <KeyRound size={14} /> {savingPassword ? "Updating…" : "Update Password"}
                </button>
              </div>
            </form>
          </section>

          {/* Portal Settings & Preferences */}
          <section className="card panel student-profile-panel">
            <div className="panel-heading">
              <div>
                <h2 className="student-profile-section-title">
                  <Settings size={17} /> Settings &amp; Preferences
                </h2>
                <p>Customize how the Student Portal behaves on this device.</p>
              </div>
            </div>

            <div className="student-profile-settings-list">
              <div className="student-profile-setting-row student-profile-setting-theme">
                <div>
                  <strong>Appearance</strong>
                  <small>Switch between Light and Dark mode across the portal.</small>
                </div>
                <div className="theme-segmented-control" role="group" aria-label="Theme mode">
                  <button
                    type="button"
                    className={`theme-seg-btn ${colorMode === "light" ? "active" : ""}`}
                    onClick={() => setColorMode("light")}
                    aria-pressed={colorMode === "light"}
                  >
                    <Sun size={13} /> Light
                  </button>
                  <button
                    type="button"
                    className={`theme-seg-btn ${colorMode === "dark" ? "active" : ""}`}
                    onClick={() => setColorMode("dark")}
                    aria-pressed={colorMode === "dark"}
                  >
                    <Moon size={13} /> Dark
                  </button>
                </div>
              </div>

              <label className="student-profile-setting-row student-profile-setting-select">
                <div>
                  <strong>Default Landing Tab</strong>
                  <small>Tab opened first when you sign in.</small>
                </div>
                <select
                  value={studentPrefs.defaultView}
                  onChange={(e) => updateStudentPref("defaultView", e.target.value)}
                >
                  {visibleStudentNav.map((item) => (
                    <option key={`pref-nav-${item.label}`} value={item.label}>{item.label}</option>
                  ))}
                </select>
              </label>

              <label className="student-profile-setting-row">
                <div>
                  <strong>Compact Layout</strong>
                  <small>Slightly tighter card spacing for smaller screens.</small>
                </div>
                <input
                  type="checkbox"
                  className="student-profile-switch"
                  checked={studentPrefs.compactMode}
                  onChange={(e) => updateStudentPref("compactMode", e.target.checked)}
                />
              </label>

              <label className="student-profile-setting-row">
                <div>
                  <strong>Deadline Reminders</strong>
                  <small>Highlight upcoming assignment and test reminders.</small>
                </div>
                <input
                  type="checkbox"
                  className="student-profile-switch"
                  checked={studentPrefs.deadlineAlerts}
                  onChange={(e) => updateStudentPref("deadlineAlerts", e.target.checked)}
                />
              </label>

              <label className="student-profile-setting-row">
                <div>
                  <strong>Course Update Alerts</strong>
                  <small>Keep update badges visible in navigation.</small>
                </div>
                <input
                  type="checkbox"
                  className="student-profile-switch"
                  checked={studentPrefs.emailDigestReminders}
                  onChange={(e) => updateStudentPref("emailDigestReminders", e.target.checked)}
                />
              </label>
            </div>

            <div className="student-profile-settings-footer">
              <button type="button" className="button compact" onClick={resetStudentPrefs}>
                <RotateCcw size={13} /> Reset Defaults
              </button>
              {isAdminPreview ? (
                <button type="button" className="button primary compact" onClick={onExitToAdmin || onSignOut}>
                  <ArrowLeft size={13} /> Back to Admin
                </button>
              ) : onSignOut ? (
                <button type="button" className="button danger compact" onClick={onSignOut}>
                  <LogOut size={13} /> Sign Out
                </button>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    );
  }

  const pageTitles = {
    "My learning": ["Student portal", "My learning", "Your coursework and campus conversations."],
    "Drive & Files": ["My campus", "Drive & Files", "Protected study materials, lecture PDFs, and Drive documents."],
    Assignments: ["Coursework", "Assignments", "Read the instructions, then submit written work or an attachment."],
    Tests: ["Coursework", "Tests", "Complete your online tests and see your score immediately."],
    Courses: ["My campus", "Courses", "Courses your administrator has enrolled you in."],
    Internships: ["Internship Track", "My Internship Session", "Access your internship projects, mentor, tasks, attendance, syllabus, and trainer feedback."],
    "My Trainer": ["Faculty & Mentorship", "My Trainer & Reviews", "View your assigned trainer profile and share your review."],
    Syllabus: ["Academic syllabus", "Course Syllabus", "Access comprehensive course outlines, syllabus documents, and learning roadmaps."],
    "Code Lab": ["IT Practice Environment", "Code Lab & Compiler", "Run Python, Java, C/C++, SQL, Data Analytics, React JSX, HTML/CSS/JS, Unit Tests, and BI visuals."],
    "Resume Builder": ["Career Studio", "ATS Resume Builder", "Generate a human-crafted, 10/10 ATS-friendly PDF resume from your coursework, projects, and skills."],
    Activity: ["Offline practice", "SAP Activities", "Play short SAP learning games without connecting to a live SAP server."],
    Tasks: ["Academic coursework", "My Tasks", "Review tasks, practice exercises, and project milestones assigned to you."],
    Notes: ["Academic coursework", "My Notes", "Access class notes, study guides, and permitted learning documents."],
    Attendance: ["My campus", "Attendance", "Your recorded attendance."],
    Updates: ["My campus", "Updates", "Assignment and test notifications from your administrator."],
    Messages: ["Campus community", "Messages", "Send a private message to your institution’s support team."],
    Profile: ["Account & Settings", "My Profile", "Manage your basic details, course login info, password, and portal preferences."],
  };
  const heading = pageTitles[activeView] || pageTitles["My learning"];
  const unreadConversations = new Set(messages.filter((message) => message.sender_id !== effectiveUser?.id && !message.read_at).map((message) => message.conversation_id)).size;

  return <div className={`app-shell student-app ${studentPrefs.compactMode ? "compact-mode" : ""}`}>
    {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`sidebar student-sidebar ${mobileNavOpen ? "mobile-open" : ""}`} aria-label="Student navigation">
      {mobileNavOpen && <button className="drawer-close icon-button" type="button" aria-label="Close navigation menu" onClick={() => setMobileNavOpen(false)}><X size={16} /></button>}
      <div className="brand" style={{ cursor: "pointer" }} onClick={() => navigate("My learning")}><span className="brand-mark"><GraduationCap size={21} /></span><span className="brand-copy"><strong>LearnForge</strong><small>Student portal</small></span></div>
      <div className="nav-label">My campus</div>
      <nav className="side-nav">{visibleStudentNav.map((item) => <button key={item.label} className={`nav-link ${activeView === item.label ? "active" : ""}`} type="button" onClick={() => navigate(item.label)} aria-current={activeView === item.label ? "page" : undefined} title={item.label}><item.icon className="nav-icon" size={18} /><span>{item.label}</span>{item.label === "Messages" && unreadConversations > 0 && <span className="nav-count">{unreadConversations}</span>}{item.label === "Updates" && visibleNotifications.filter((notification) => !notification.read_at).length > 0 && <span className="nav-count">{visibleNotifications.filter((notification) => !notification.read_at).length}</span>}</button>)}</nav>
      <div className="sidebar-spacer" />
      <div className="student-support"><ShieldCheck size={16} /><span><strong>Your work is private</strong><small>Only you and your institution can view your submissions.</small></span></div>
      <div
        className="profile"
        role="button"
        tabIndex={0}
        onClick={() => navigate("Profile")}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate("Profile"); } }}
        style={{ cursor: "pointer" }}
        title="Open Profile & Settings"
      >
        <span className="profile-avatar">{(activeStudent?.full_name || "ST").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST"}</span>
        <span className="profile-copy">
          <strong>{activeStudent?.full_name || "Student"}</strong>
          <small>{activeStudent?.timing ? `Timing: ${activeStudent.timing}` : (isAdminPreview ? "Student (Preview)" : "Student")}</small>
        </span>
      </div>
      {isAdminPreview ? (
        <button
          className="signout-button"
          type="button"
          onClick={onExitToAdmin || onSignOut}
          title="Return to Admin Workspace"
          aria-label="Back to Admin"
          style={{ color: "#2563eb", background: "rgba(37, 99, 235, 0.08)", borderColor: "rgba(37, 99, 235, 0.2)" }}
        >
          <ArrowLeft size={15} />
          <span>Back to Admin</span>
        </button>
      ) : onSignOut ? (
        <div style={{ display: "grid", gap: "8px" }}>
          <button
            className="signout-button"
            type="button"
            onClick={() => {
              setPasswordError("");
              setNewStudentPassword("");
              setConfirmStudentPassword("");
              setPasswordModalOpen(true);
            }}
            title="Set or change your login password"
            aria-label="Set password"
            style={{ color: "#4338ca", background: "#eef2ff", borderColor: "#c7d2fe" }}
          >
            <KeyRound size={15} />
            <span>Set Password</span>
          </button>
          <button className="signout-button" type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out">
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      ) : null}
    </aside>
    <main className="main-content">
      <header className="topbar">
        <div className="topbar-left">
          <button className="mobile-menu icon-button" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Toggle navigation">
            <Menu size={18} />
          </button>
          <div className="breadcrumb">Student portal <span>/</span> <strong>{activeView}</strong></div>
          {isAdminPreview && (
            <div className="admin-student-preview-header-badge" style={{ display: "inline-flex", alignItems: "center", gap: "8px", marginLeft: "12px", flexWrap: "wrap" }}>
              <span className="badge blue" style={{ fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <Shield size={12} /> Admin Mode
              </span>
              {studentsList.length > 0 && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", margin: 0 }}>
                  <span style={{ fontSize: "11.5px", color: "var(--muted)", fontWeight: 700 }}>Student:</span>
                  <select
                    value={activeStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="admin-student-select-header"
                    style={{
                      padding: "3px 8px",
                      borderRadius: "6px",
                      border: "1px solid #93c5fd",
                      background: "#eff6ff",
                      color: "#1e3a8a",
                      fontSize: "12px",
                      fontWeight: 700,
                      maxWidth: "260px",
                      cursor: "pointer",
                    }}
                    title="Select student to view"
                    aria-label="Select student"
                  >
                    {studentsList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name || s.email} {s.timing ? `(${s.timing})` : `(${s.email})`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
        <div className="top-actions">
          <label className="search-box">
            <span className="sr-only">Search this page</span>
            <input
              type="search"
              aria-label={`Search ${activeView.toLowerCase()}`}
              placeholder={`Search ${activeView.toLowerCase()}…`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <InstallAppButton className="topbar-theme-btn" />
          <ColorModeToggle className="topbar-theme-btn" />
          <span
            className="top-avatar"
            role="button"
            tabIndex={0}
            onClick={() => navigate("Profile")}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate("Profile"); } }}
            style={{ cursor: "pointer" }}
            title={`${activeStudent?.full_name || "Student"} — Open Profile & Settings`}
          >
            {(activeStudent?.full_name || "ST").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST"}
          </span>
          {isAdminPreview && (
            <button
              className="button primary compact student-topbar-exit-btn"
              type="button"
              onClick={onExitToAdmin || onSignOut}
              title="Return to Admin Workspace"
              aria-label="Exit Preview"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "#2563eb",
                color: "#fff",
                fontWeight: 600,
                fontSize: "12px",
                padding: "5px 12px",
                borderRadius: "6px",
              }}
            >
              <ArrowLeft size={14} />
              <span>Exit Preview</span>
            </button>
          )}
        </div>
      </header>

      {isAdminPreview && studentsList.length > 0 && (
        <div className="student-mobile-admin-bar" aria-label="Switch student preview">
          <span className="badge blue" style={{ fontSize: "10.5px", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
            <Shield size={11} /> Admin Mode
          </span>
          <select
            aria-label="Select student to view"
            value={activeStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
          >
            {studentsList.map((s) => (
              <option key={`mob-st-${s.id}`} value={s.id}>
                {s.full_name || s.email} {s.timing ? `(${s.timing})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {isAdminPreview && (
        <aside className="admin-student-preview-banner" aria-label="Student Preview Controls">
          <div className="preview-banner-left">
            <Eye size={16} />
            <span className="preview-banner-title">
              Live Student Preview: <strong>{activeStudent?.full_name || activeStudent?.email || "Student"}</strong>
            </span>
            {activeStudent?.timing && (
              <span className="badge" style={{ background: "#e0e7ff", color: "#3730a3", fontSize: "11px", fontWeight: 600 }}>
                <Clock3 size={11} style={{ marginRight: "3px" }} /> {activeStudent.timing}
              </span>
            )}
          </div>
          <div className="preview-banner-controls">
            <label className="preview-select-label">
              <span>Switch Student:</span>
              <select
                value={activeStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="preview-student-dropdown"
                aria-label="Switch Student"
              >
                {studentsList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.email} {s.timing ? `• ${s.timing}` : `• ${s.email}`}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button compact preview-exit-btn"
              type="button"
              onClick={onExitToAdmin || onSignOut}
              title="Return to Admin Workspace"
            >
              <ArrowLeft size={13} />
              <span>Exit to Admin</span>
            </button>
          </div>
        </aside>
      )}

      {activeTestMode !== "exam" && (
        <nav className="student-mobile-quicknav" aria-label="Quick section navigation">
          {visibleStudentNav.map((item) => {
            const badgeCount =
              item.label === "Messages"
                ? unreadConversations
                : item.label === "Updates"
                ? visibleNotifications.filter((n) => !n.read_at).length
                : 0;
            return (
              <button
                key={`mobile-pill-${item.label}`}
                type="button"
                className={`student-quicknav-pill ${activeView === item.label ? "active" : ""}`}
                onClick={() => navigate(item.label)}
                aria-current={activeView === item.label ? "page" : undefined}
              >
                <span className="festive-tab-icon"><item.icon size={14} /></span>
                <span>{item.label}</span>
                {badgeCount > 0 && <span className="student-quicknav-badge">{badgeCount}</span>}
              </button>
            );
          })}
        </nav>
      )}

      <div className={`content ${activeView === "Code Lab" ? "code-lab-content" : ""}`}>
        {!loading &&
          activeView !== "My learning" &&
          activeView !== "Overview" &&
          activeView !== "Code Lab" &&
          !(activeView === "Tests" && selectedTest) && (
            <FestivalBanner role="student" compact={true} />
          )}
        <div className="page-heading"><div><div className="eyebrow">{heading[0]}</div><h1>{heading[1]}</h1><p>{heading[2]}</p></div>{activeView === "Messages" && <button className="button primary" onClick={() => { setSelectedConversation(""); setNewSubject(""); }}><Plus size={14} />New message</button>}</div>
        {error && <div className="portal-alert error" role="alert">{error}<button type="button" onClick={() => setError("")}>Dismiss</button></div>}
        {loading ? <LoadingSkeleton variant="overview" label={`Loading coursework for ${activeStudent?.full_name || "student"}…`} /> : activeView === "Activity" && activityEnabled ? <StudentActivityView supabase={supabase} user={user} canRecordAttempts={!isAdminPreview && profile?.role === "student" && profile?.is_approved === true} /> : activeView === "Profile" ? renderProfile() : activeView === "Drive & Files" ? renderMaterials() : activeView === "Assignments" ? renderAssignments() : activeView === "Tests" ? renderTests() : activeView === "Courses" ? renderCourses() : activeView === "Internships" ? renderInternships() : activeView === "My Trainer" ? renderMyTrainer() : activeView === "Syllabus" ? renderSyllabus() : activeView === "Code Lab" && hasItLabAccess ? <Suspense fallback={<LoadingSkeleton variant="cards" label="Loading IT Code Lab…" />}><OnlineCompiler key={activeStudentId} enrolledItCourses={enrolledItCourses} recommendedModes={recommendedLabModes} roleLabel="Student" supabase={supabase} assignments={allowedAssignments.filter((a) => !submissionByAssignment.get(a.id)?.file_path)} onSubmitToAssignment={handleSubmitCodeLabToAssignment} /></Suspense> : activeView === "Resume Builder" && hasResumeAccess ? <Suspense fallback={<LoadingSkeleton variant="overview" label="Loading ATS Resume Builder…" />}><StudentResumeBuilder student={activeStudent} courses={courses.filter((c) => enrolledCourseIds.has(c.id))} attempts={attempts} tests={tests} /></Suspense> : activeView === "Tasks" ? renderTasks() : activeView === "Notes" ? renderNotes() : activeView === "Attendance" ? renderAttendance() : activeView === "Updates" ? renderUpdates() : activeView === "Messages" ? renderMessages() : renderOverview()}
      </div>
    </main>

    {viewingDocument && (
      <SecureDocumentViewer
        title={viewingDocument.title}
        subtitle={viewingDocument.subtitle}
        url={viewingDocument.url}
        directDownloadUrl={viewingDocument.directDownloadUrl}
        fileName={viewingDocument.fileName}
        fileType={viewingDocument.fileType}
        bodyText={viewingDocument.bodyText}
        userEmail={effectiveUser?.email || user?.email}
        isSuperuser={false}
        allowOpenInNewTab={!viewingDocument.assignmentId || assignmentDownloadPermissionIds.has(viewingDocument.assignmentId)}
        downloadStatus={viewingDocument.downloadStatus}
        onRequestDownload={viewingDocument.assignmentId ? undefined : (reason) =>
          submitDownloadRequest(viewingDocument.materialId, viewingDocument.testId, reason, viewingDocument.noteId)
        }
        onDownload={async () => {
          if (viewingDocument.materialId) {
            const mat = materials.find((m) => m.id === viewingDocument.materialId);
            if (mat) {
              await downloadApprovedItem(mat);
              return;
            }
          }
          if (viewingDocument.filePath) {
            try {
              await triggerDocumentDownload(
                supabase,
                viewingDocument.filePath,
                viewingDocument.fileName || `${viewingDocument.title || "document"}.pdf`,
                viewingDocument.url
              );
              setNotice("Download started!");
              return;
            } catch (dlErr) {
              console.warn("Viewer download fallback:", dlErr);
            }
          }
          if (viewingDocument.directDownloadUrl) {
            window.open(viewingDocument.directDownloadUrl, "_blank", "noopener,noreferrer");
          } else if (viewingDocument.url) {
            const dlUrl = getDriveDownloadExportUrl(viewingDocument.url);
            window.open(dlUrl || viewingDocument.url, "_blank", "noopener,noreferrer");
          } else if (viewingDocument.bodyText) {
            const blob = new Blob([`${viewingDocument.title || "Note"}\n\n${viewingDocument.bodyText}`], { type: "text/plain;charset=utf-8" });
            const dlUrl = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = dlUrl;
            a.download = `${(viewingDocument.title || "note").replace(/[^a-zA-Z0-9._-]+/g, "_")}.txt`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
            setNotice("Note downloaded!");
          }
        }}
        onMarkCompleted={viewingDocument.testId ? () => markExternalTestCompleted(viewingDocument.testId) : null}
        onClose={() => setViewingDocument(null)}
      />
    )}
    <ToastPopup
      message={assignmentPreviewError}
      onDismiss={() => setAssignmentPreviewError("")}
      forceDialog
      dismissLabel="Cancel"
      dialogTitle="Question PDF preview failed"
    />

    {previewScoreCardSummary && (
      <ScoreCardPreviewModal
        summary={previewScoreCardSummary}
        onClose={() => setPreviewScoreCardSummary(null)}
        onToast={setNotice}
      />
    )}

    {viewingTrainerProfile && (
      <TrainerProfileReviewsModal
        trainer={viewingTrainerProfile}
        courses={courses}
        reviews={visibleStudentTrainerReviews}
        studentCount={null}
        currentStudentId={effectiveUser?.id}
        currentStudentName={activeStudent?.full_name || ""}
        defaultCourseName={getStudentCourseLabelForTrainer(viewingTrainerProfile)}
        canReview={!hasReviewedTrainer(viewingTrainerProfile) && canStudentReviewTrainer(viewingTrainerProfile)}
        oneTimeSubmitted={hasReviewedTrainer(viewingTrainerProfile)}
        reviewLockedReason={
          "Your administrator must allow trainer rating & feedback for this student (or course) before submitting."
        }
        onSubmitReview={handleSubmitTrainerReview}
        reviewsTableMissing={reviewsTableMissing}
        hideTrainerContact={true}
        onClose={() => setViewingTrainerProfile(null)}
      />
    )}

    {passwordModalOpen && (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && !savingPassword) setPasswordModalOpen(false);
        }}
      >
        <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "440px" }}>
          <div className="modal-heading">
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px" }}>
                <KeyRound size={18} />
              </span>
              <div>
                <h2>{isAdminPreview ? "Set Student Password" : "Set / Change Password"}</h2>
                <p>{activeStudent?.full_name || activeStudent?.email || "Student account"}</p>
              </div>
            </div>
            <button
              type="button"
              className="quiet-icon"
              onClick={() => !savingPassword && setPasswordModalOpen(false)}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>

          <form className="modal-form" onSubmit={handleStudentPasswordSubmit}>
            <label className="form-field">
              <span>New Password (at least 6 characters)</span>
              <div className="cred-modal-input-row">
                <input
                  type={showStudentPasswordInput ? "text" : "password"}
                  minLength={6}
                  required
                  value={newStudentPassword}
                  onChange={(e) => setNewStudentPassword(e.target.value)}
                  placeholder="Enter new password"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="button compact"
                  onClick={() => setShowStudentPasswordInput((prev) => !prev)}
                  aria-label={showStudentPasswordInput ? "Hide password" : "Show password"}
                >
                  {showStudentPasswordInput ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </label>

            <label className="form-field">
              <span>Confirm Password</span>
              <input
                type={showStudentPasswordInput ? "text" : "password"}
                minLength={6}
                required
                value={confirmStudentPassword}
                onChange={(e) => setConfirmStudentPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </label>

            {passwordError && (
              <div className="form-error" role="alert">
                {passwordError}
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="button"
                onClick={() => setPasswordModalOpen(false)}
                disabled={savingPassword}
              >
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={savingPassword}>
                <KeyRound size={14} /> {savingPassword ? "Saving…" : "Save Password"}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    <ToastPopup message={notice} onDismiss={() => setNotice("")} />
    {!isAdminPreview && <BackToTopButton />}
  </div>;
}

export default StudentPortal;
