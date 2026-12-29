import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Monitor,
  Paperclip,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  X,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
} from "lucide-react";
import SecureDocumentViewer from "../components/SecureDocumentViewer";
import SubmissionEvaluationModal from "../components/SubmissionEvaluationModal";
import EditMaterialModal from "../components/EditMaterialModal";
import ActivityQuizManager from "../components/ActivityQuizManager.jsx";
import CourseDrilldownShell, { filterItemsByCourseSelection } from "../components/CourseDrilldownShell.jsx";
import EditTestModal from "../components/EditTestModal";
import ProctoredQuizConfigPanel from "../components/ProctoredQuizConfigPanel";
import ProctoredExamRunner from "../components/ProctoredExamRunner";
import ToastPopup from "../components/ToastPopup";
import LoadingSkeleton from "../components/LoadingSkeleton.jsx";
import KpiTimestampFooter from "../components/KpiTimestampFooter.jsx";
import BackToTopButton from "../components/BackToTopButton.jsx";
import ColorModeToggle from "../components/ColorModeToggle.jsx";
import FestivalBanner from "../components/FestivalBanner.jsx";
import { useFestivalTheme } from "../lib/festivalTheme.js";
import { extractDriveUrl, cleanNoteBody, getDriveDocTypeLabel, getDriveDownloadExportUrl, resolveStorageSignedUrl, uploadDocumentAttachment, triggerDocumentDownload, getSubmissionFileName, deleteStorageAttachment, downloadStorageBlob } from "../lib/driveUtils.js";
import { isHolidayRecord, normalizeAttendanceStatus, cleanAttendanceNote, insertAttendanceWithFallback, computeCohortAttendanceRate, getStudentBatchType, getBatchScheduleLabel, isScheduledAttendanceDay, getDayOfWeekFromIso, isWeekendStudentOffDay, getDefaultOffDayHolidayNote } from "../lib/attendanceUtils.js";
import { getCourseLabRecommendations, isInternshipCourse, isLabEligibleCourse, getStudentCompletionSummary, fetchCourseEnrollmentsSafe, updateEnrollmentClassCompletion, partitionStudentsByCompletion } from "../lib/courseUtils.js";
import { TASK_CATEGORY_OPTIONS, NOTE_CATEGORY_OPTIONS, isTaskRecord, isNoteRecord, groupTaskRecords } from "../lib/notesTasksUtils.js";
import { formatSeconds, syncAssessmentQuestions, updateAssessmentRecord, validateAndNormalizeQuizJson } from "../lib/quizUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";
import EditTrainerModal from "../components/EditTrainerModal.jsx";
import TrainerProfileReviewsModal, { StarRow } from "../components/TrainerProfileReviewsModal.jsx";
import TrainerSessionToggleButton from "../components/TrainerSessionToggleButton.jsx";
import { formatReviewerMeta, getExtendedConsentFeedback, getReviewTimestamp, getTrainerStudentCount, mergeWithBaselineReviews, reviewMatchesTrainer, sortReviewsNewestFirst } from "../lib/reviewUtils.js";
import { downloadCsv, formatDurationSeconds, formatStudentCode, matchesStudentQuery } from "../lib/exportUtils.js";
import {
  TRAINER_LEAVE_TYPES,
  computeTrainerSessionSeconds,
  formatClockTime,
  formatDurationHms,
  formatReadableDay,
  getSessionDayIso,
  getTrainerSessionStatusMeta,
  hasLoggedInOnDate,
  isSessionRunning,
  msUntilNextMidnight,
} from "../lib/trainerSessionUtils.js";
import { lazyWithRetry } from "../lib/lazyWithRetry.js";

const OnlineCompiler = lazyWithRetry(() => import("../components/OnlineCompiler.jsx"));

const TRAINER_NAV = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Notes", icon: FileText },
  { label: "Tasks", icon: CheckCircle2 },
  { label: "Assignments", icon: BookOpen },
  { label: "Internships", icon: Briefcase },
  { label: "Attendance", icon: CalendarCheck },
  { label: "Tests", icon: ClipboardList },
  { label: "Activity Quizzes", icon: ClipboardList },
  { label: "Gradebook", icon: BarChart3 },
  { label: "Syllabus", icon: GraduationCap },
  { label: "Code Lab", icon: Code2 },
  { label: "Materials & Drive", icon: HardDrive },
  { label: "Messages", icon: MessageSquare },
  { label: "Students", icon: Users },
  { label: "My Profile", icon: User },
];

const MATERIAL_CATEGORIES = [
  "Class Notes",
  "Materials",
  "Practice Data Sets",
  "Projects",
  "Task",
  "Syllabus",
  "Study Guide",
  "Other",
];

function localDate(d = new Date()) {
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function formatDateTime(val, fallback = "Submitted") {
  if (!val) return fallback;
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return fallback;
    return new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(d);
  } catch {
    return fallback;
  }
}

function formatDateMedium(val, fallback = "Open deadline") {
  if (!val) return fallback;
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return fallback;
    return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return fallback;
  }
}

export default function TrainerPortal({ user, profile, supabase, onSignOut, onExitToAdmin, isAdminPreview }) {
  useFestivalTheme();
  const [activeTab, setActiveTab] = useState("Overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newTrainerPassword, setNewTrainerPassword] = useState("");
  const [confirmTrainerPassword, setConfirmTrainerPassword] = useState("");
  const [showTrainerPasswordInput, setShowTrainerPasswordInput] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [trainerSessions, setTrainerSessions] = useState([]);
  const [punchingSession, setPunchingSession] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [editingLeaveId, setEditingLeaveId] = useState("");
  const [leaveDate, setLeaveDate] = useState(() => localDate());
  const [leaveType, setLeaveType] = useState("week_off");
  const [leaveNote, setLeaveNote] = useState("");
  const [savingLeave, setSavingLeave] = useState(false);
  const [sessionHistoryFilter, setSessionHistoryFilter] = useState("all");
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [courseDrilldownId, setCourseDrilldownId] = useState(null);

  useEffect(() => {
    setCourseDrilldownId(null);
  }, [activeTab]);

  async function handleTrainerPasswordSubmit(event) {
    event.preventDefault();
    setPasswordError("");
    if (!newTrainerPassword || newTrainerPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters long.");
      return;
    }
    if (newTrainerPassword !== confirmTrainerPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      if (isAdminPreview) {
        if (!activeTrainerId) throw new Error("No trainer selected.");
        const { data, error: fnErr } = await supabase.functions.invoke("student-credentials", {
          body: {
            action: "set_user_password",
            targetRole: "trainer",
            userId: activeTrainerId,
            password: newTrainerPassword,
          },
        });
        if (fnErr || data?.error) {
          throw new Error(data?.error || fnErr?.message || "Could not update trainer password.");
        }
        setToast(`Password updated for ${activeTrainer?.full_name || activeTrainer?.email || "Trainer"}.`);
      } else {
        const { error: authErr } = await supabase.auth.updateUser({
          password: newTrainerPassword,
        });
        if (authErr) throw authErr;
        try {
          await supabase.functions.invoke("student-credentials", {
            body: {
              action: "store_user_password",
              email: activeTrainer?.email || user?.email || "",
              password: newTrainerPassword,
            },
          });
        } catch {}
        setToast("Your login password has been updated!");
      }
      setPasswordModalOpen(false);
      setNewTrainerPassword("");
      setConfirmTrainerPassword("");
    } catch (err) {
      setPasswordError(err?.message || "Failed to update password.");
    } finally {
      setSavingPassword(false);
    }
  }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Core Data
  const [courses, setCourses] = useState([]);
  const [students, setStudents] = useState([]);
  const [trainerStudents, setTrainerStudents] = useState([]);
  const [trainersList, setTrainersList] = useState([]);
  const [selectedTrainerId, setSelectedTrainerId] = useState("");
  const [studentScopeFilter, setStudentScopeFilter] = useState("assigned"); // Defaults to assigned students
  const [enrollments, setEnrollments] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [materialRecipients, setMaterialRecipients] = useState([]);
  const [downloadRequests, setDownloadRequests] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);

  // Assignments State
  const [assignments, setAssignments] = useState([]);
  const [assignmentSubmissions, setAssignmentSubmissions] = useState([]);
  const [assignmentRecipients, setAssignmentRecipients] = useState([]);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentDesc, setAssignmentDesc] = useState("");
  const [assignmentCourseId, setAssignmentCourseId] = useState("");
  const [assignmentDueDate, setAssignmentDueDate] = useState("");
  const [assignmentTotalMarks, setAssignmentTotalMarks] = useState(100);
  const [assignmentTargetStudentIds, setAssignmentTargetStudentIds] = useState([]);
  const [assignmentQuestionFile, setAssignmentQuestionFile] = useState(null);
  const [assignmentQuestionUrl, setAssignmentQuestionUrl] = useState("");
  const [assignmentExistingQuestionFile, setAssignmentExistingQuestionFile] = useState(null);
  const [assignmentStoreInStorage, setAssignmentStoreInStorage] = useState(true);
  const [assignmentSubmissionMode, setAssignmentSubmissionMode] = useState("both");
  const [assignmentCourseFilter, setAssignmentCourseFilter] = useState("all");
  const [trainerNotificationOpen, setTrainerNotificationOpen] = useState(false);
  const [readTrainerNotifIds, setReadTrainerNotifIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("trainer_read_notif_ids") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const trainerNotificationRef = useRef(null);
  const trainerNotifContextRef = useRef({
    myTrainerAssignmentIds: new Set(),
    myAssignedStudentIds: new Set(),
    studentsById: {},
    assignments: [],
  });
  const [showSubmissionsModal, setShowSubmissionsModal] = useState(false);
  const [selectedAssignmentForSubmissions, setSelectedAssignmentForSubmissions] = useState(null);
  const [gradingState, setGradingState] = useState({});
  const [savingGradeId, setSavingGradeId] = useState(null);
  const [showAssignAssignmentModal, setShowAssignAssignmentModal] = useState(false);
  const [selectedAssignmentToAssign, setSelectedAssignmentToAssign] = useState(null);
  const [assignmentAssignTargetStudentIds, setAssignmentAssignTargetStudentIds] = useState([]);

  // Notes Modal State
  const [editingNote, setEditingNote] = useState(null);
  const [noteDriveUrl, setNoteDriveUrl] = useState("");
  const [showShareNoteModal, setShowShareNoteModal] = useState(false);
  const [selectedNoteToShare, setSelectedNoteToShare] = useState(null);
  const [noteShareTargetStudentIds, setNoteShareTargetStudentIds] = useState([]);

  // Tests & Assessments State
  const [assessments, setAssessments] = useState([]);
  const [assessmentRecipients, setAssessmentRecipients] = useState([]);
  const [assessmentAttempts, setAssessmentAttempts] = useState([]);
  const [showAssignTestModal, setShowAssignTestModal] = useState(false);
  const [showCreateTestModal, setShowCreateTestModal] = useState(false);
  const [selectedTestToAssign, setSelectedTestToAssign] = useState(null);
  const [testTargetStudentIds, setTestTargetStudentIds] = useState([]);
  const [testTitle, setTestTitle] = useState("");
  const [testDescription, setTestDescription] = useState("");
  const [testCourseId, setTestCourseId] = useState("");
  const [testTotalMarks, setTestTotalMarks] = useState(100);
  const [testDuration, setTestDuration] = useState(60);
  const [testExternalUrl, setTestExternalUrl] = useState("");
  const [testDeliveryType, setTestDeliveryType] = useState("built_in");
  const [testRawJson, setTestRawJson] = useState("");
  const [testProctorSettings, setTestProctorSettings] = useState({
    durationMinutes: 30,
    requireCamera: false,
    allowCameraOff: false,
    trackTabSwitches: true,
    maxTabSwitches: 3,
    passingPercentage: 50,
    showMarks: true,
  });
  const [previewingTrainerQuiz, setPreviewingTrainerQuiz] = useState(null);
  const [editingTrainerTest, setEditingTrainerTest] = useState(null);

  // Gradebook State
  const [gradebookCourseFilter, setGradebookCourseFilter] = useState("all");
  const [gradebookSearch, setGradebookSearch] = useState("");

  // Attendance Tab State
  const [attendanceDate, setAttendanceDate] = useState(() => localDate());
  const [attendanceCourseId, setAttendanceCourseId] = useState("all");
  const [attendanceScopeFilter, setAttendanceScopeFilter] = useState("assigned"); // "assigned" | "all"
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState("all"); // all | present | absent | pending | late
  const [attendanceState, setAttendanceState] = useState({}); // { [studentId]: { status: 'Present'|'Late'|'Absent', note: '' } }
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Tasks Tab State
  const [taskScopeFilter, setTaskScopeFilter] = useState("assigned"); // "assigned" | "all"
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskCourseId, setTaskCourseId] = useState("");
  const [taskCategory, setTaskCategory] = useState("Task");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [taskInstructions, setTaskInstructions] = useState("");
  const [taskSelectedStudents, setTaskSelectedStudents] = useState([]);
  const [taskStudentSearch, setTaskStudentSearch] = useState("");
  const [taskStatusFilter, setTaskStatusFilter] = useState("all");
  const [taskStudentFilter, setTaskStudentFilter] = useState("all");
  const [taskCategoryFilter, setTaskCategoryFilter] = useState("all");

  // Syllabus Tab State
  const [showSyllabusModal, setShowSyllabusModal] = useState(false);
  const [syllabusCourseFilter, setSyllabusCourseFilter] = useState("all");
  const [syllabusCourseId, setSyllabusCourseId] = useState("");
  const [syllabusTitle, setSyllabusTitle] = useState("");
  const [syllabusDriveUrl, setSyllabusDriveUrl] = useState("");
  const [syllabusDescription, setSyllabusDescription] = useState("");
  const [syllabusFile, setSyllabusFile] = useState(null);
  const [syllabusTargetMode, setSyllabusTargetMode] = useState("course"); // "course" | "assigned" | "custom"
  const [syllabusSelectedStudents, setSyllabusSelectedStudents] = useState([]);

  // Materials & Drive Tab State
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [matSource, setMatSource] = useState("upload"); // 'upload' | 'drive'
  const [matTitle, setMatTitle] = useState("");
  const [matDescription, setMatDescription] = useState("");
  const [matCategory, setMatCategory] = useState("Class Notes");
  const [matCourseId, setMatCourseId] = useState("");
  const [matDriveUrl, setMatDriveUrl] = useState("");
  const [matFile, setMatFile] = useState(null);
  const [matSelectedStudentIds, setMatSelectedStudentIds] = useState([]);
  const [materialActiveSubTab, setMaterialActiveSubTab] = useState("files"); // 'files' | 'requests'
  const [selectedMaterialCategoryFilter, setSelectedMaterialCategoryFilter] = useState("all");

  // Student Detail Modal
  const [selectedStudentDetail, setSelectedStudentDetail] = useState(null);
  const [editingMyProfile, setEditingMyProfile] = useState(false);
  const [viewingMyProfileModal, setViewingMyProfileModal] = useState(false);
  const [trainerReviews, setTrainerReviews] = useState([]);
  const [reviewsTableMissing, setReviewsTableMissing] = useState(false);
  const [enrollingCourseId, setEnrollingCourseId] = useState("");
  const [enrollBusy, setEnrollBusy] = useState(false);

  // Students & Global Search State
  const [trainerStudentSearch, setTrainerStudentSearch] = useState("");
  const [trainerStudentTimingFilter, setTrainerStudentTimingFilter] = useState("all");
  const [trainerStudentViewMode, setTrainerStudentViewMode] = useState("cards");
  const [overviewStudentSearch, setOverviewStudentSearch] = useState("");
  const [attendanceSearch, setAttendanceSearch] = useState("");
  const [internshipSearch, setInternshipSearch] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef(null);
  const topSearchInputRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        topSearchInputRef.current?.focus();
        setSearchFocused(true);
      } else if (e.key === "Escape") {
        setSearchFocused(false);
      }
    }
    function handleClickOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Messages Tab State
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatMessageText, setChatMessageText] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [newMsgStudentId, setNewMsgStudentId] = useState("");
  const [newMsgSubject, setNewMsgSubject] = useState("");
  const [showNewMsgModal, setShowNewMsgModal] = useState(false);
  const chatScrollRef = useRef(null);

  // Secure Viewer
  const [viewingDoc, setViewingDoc] = useState(null);
  const [evaluatingSubmission, setEvaluatingSubmission] = useState(null);

  // 1. Initial Data Fetch
  const loadTrainerData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError("");

    try {
      const [
        coursesRes,
        studentsRes,
        trainerStudentsRes,
        trainersRes,
        enrollmentsRes,
        tasksRes,
        materialsRes,
        requestsRes,
        attendanceRes,
        convsRes,
        assessmentsRes,
        assessmentRecipientsRes,
        materialRecipientsRes,
        assessmentAttemptsRes,
        assignmentsRes,
        assignmentSubmissionsRes,
        assignmentRecipientsRes,
        reviewsRes,
        trainerSessionsRes,
      ] = await Promise.all([
        supabase.from("courses").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("profiles").select("*").eq("role", "student").eq("is_approved", true).order("full_name", { ascending: true }).then((r) => r.error ? { data: [] } : r),
        supabase.from("trainer_students").select("trainer_id, student_id").then((r) => r.error ? { data: [] } : r),
        supabase.from("profiles").select("id, email, full_name, timing, is_approved").eq("role", "trainer").order("full_name", { ascending: true }).then((r) => r.error ? { data: [] } : r),
        fetchCourseEnrollmentsSafe(supabase).then((r) => (r.error ? { data: [] } : r)),
        supabase.from("student_notes").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("course_materials").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("download_requests").select("*").order("requested_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("attendance_records").select("*").order("attendance_date", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("conversations").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("assessments").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("assessment_recipients").select("assessment_id, student_id").then((r) => r.error ? { data: [] } : r),
        supabase.from("material_recipients").select("material_id, student_id").then((r) => r.error ? { data: [] } : r),
        supabase.from("assessment_attempts").select("id, assessment_id, student_id, answers, score, max_score, submitted_at, student_name, roll_number, time_taken_seconds, tab_switch_count, camera_status, submission_reason, proctoring_log, percentage, passed").then((r) => r.error ? { data: [] } : r),
        supabase.from("assignments").select("*").order("created_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("assignment_submissions").select("*").order("submitted_at", { ascending: false }).then((r) => r.error ? { data: [] } : r),
        supabase.from("assignment_recipients").select("*").then((r) => r.error ? { data: [] } : r),
        supabase.from("trainer_reviews").select("*").order("created_at", { ascending: false }),
        supabase
          .from("trainer_sessions")
          .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by")
          .order("attendance_date", { ascending: false })
          .order("login_at", { ascending: false, nullsFirst: false })
          .limit(90)
          .then((r) => (r.error ? { data: [] } : r)),
      ]);

      if (coursesRes.error) console.warn("TrainerPortal courses query warning:", coursesRes.error);
      setCourses(coursesRes.data || []);
      setStudents(studentsRes.data || []);
      setTrainerStudents(trainerStudentsRes.data || []);
      const loadedTrainers = trainersRes.data || [];
      setTrainersList(loadedTrainers);
      if (loadedTrainers.length > 0) {
        setSelectedTrainerId((prev) => prev || loadedTrainers[0].id);
      }
      setEnrollments(enrollmentsRes.data || []);
      setTasks(tasksRes.data || []);
      setMaterials(materialsRes.data || []);
      setDownloadRequests(requestsRes.data || []);
      setAttendanceRecords(attendanceRes.data || []);
      setConversations(convsRes.data || []);
      setAssessments(assessmentsRes.data || []);
      setAssessmentRecipients(assessmentRecipientsRes.data || []);
      setMaterialRecipients(materialRecipientsRes.data || []);
      setAssessmentAttempts(assessmentAttemptsRes.data || []);
      setAssignments(assignmentsRes.data || []);
      setAssignmentSubmissions(assignmentSubmissionsRes.data || []);
      setAssignmentRecipients(assignmentRecipientsRes.data || []);
      setTrainerSessions(trainerSessionsRes?.data || []);
      if (reviewsRes?.error) {
        const msg = (reviewsRes.error.message || "").toLowerCase();
        if (msg.includes("trainer_reviews") || reviewsRes.error.code === "42P01") {
          setReviewsTableMissing(true);
        }
        setTrainerReviews(mergeWithBaselineReviews([]));
      } else {
        setReviewsTableMissing(false);
        setTrainerReviews(mergeWithBaselineReviews(reviewsRes?.data || []));
      }
    } catch (err) {
      console.error("TrainerPortal load error:", err);
      setError(err.message || "Failed to load trainer records.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const [linkingItemId, setLinkingItemId] = useState(null);

  useSavingOverlay(
    busy || savingAttendance || savingPassword || savingLeave || Boolean(savingGradeId) || Boolean(linkingItemId) || sendingMessage,
    savingAttendance
      ? "Saving attendance…"
      : savingPassword
      ? "Saving password…"
      : savingGradeId
      ? "Saving grade…"
      : linkingItemId
      ? "Linking to course…"
      : sendingMessage
      ? "Sending message…"
      : "Saving changes…"
  );

  const handleLinkSingleItemCourse = useCallback(async (tableName, item, targetCourseId) => {
    if (!item?.id) return;
    const nextCourseId = targetCourseId || null;
    setLinkingItemId(item.id);
    setError("");
    try {
      const { error: linkErr } = await supabase
        .from(tableName)
        .update({ course_id: nextCourseId })
        .eq("id", item.id);
      if (linkErr) throw linkErr;
      setToast(
        nextCourseId
          ? `Linked “${item.title || "Item"}” to course.`
          : `Unlinked “${item.title || "Item"}” from course.`
      );
      await loadTrainerData(false);
    } catch (err) {
      setError(err?.message || "Could not update course link.");
    } finally {
      setLinkingItemId(null);
    }
  }, [supabase, loadTrainerData]);

  const handleLinkUnlinkedToCourse = useCallback(async (tableName, targetCourseId, unlinkedItems, label = "item") => {
    const ids = Array.from(
      new Set(
        (unlinkedItems || [])
          .flatMap((item) => (item?.items?.length ? item.items.map((r) => r.id) : item?.primary?.id ? [item.primary.id] : [item?.id]))
          .filter(Boolean)
      )
    );
    if (!ids.length || !targetCourseId) return;
    setError("");
    const { error: linkErr } = await supabase
      .from(tableName)
      .update({ course_id: targetCourseId })
      .in("id", ids);
    if (linkErr) {
      setError(linkErr.message || "Could not link items to the selected course.");
      return;
    }
    if (courseDrilldownId === "__general__") setCourseDrilldownId(null);
    setToast(`Linked ${ids.length} ${label}${ids.length === 1 ? "" : "s"} to course.`);
    await loadTrainerData(false);
  }, [supabase, courseDrilldownId, loadTrainerData]);

  useEffect(() => {
    loadTrainerData(true);
  }, [loadTrainerData]);

  // Debounced quiet reload to eliminate UI stutter and prevent server load spikes
  const debounceTrainerTimerRef = useRef(null);
  const debouncedTrainerReload = useCallback(() => {
    if (debounceTrainerTimerRef.current) clearTimeout(debounceTrainerTimerRef.current);
    debounceTrainerTimerRef.current = setTimeout(() => {
      loadTrainerData(false);
    }, 120);
  }, [loadTrainerData]);

  // Real-time updates with instantaneous debounced syncing
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel("trainer-portal-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "student_notes" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "course_materials" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "material_recipients" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assessments" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assessment_recipients" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assessment_attempts" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignments" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_submissions" }, (payload) => {
        debouncedTrainerReload();
        const row = payload?.new;
        if (!row) return;
        const isSubmissionEvent =
          payload.eventType === "INSERT" ||
          (payload.eventType === "UPDATE" &&
            (payload.old?.file_path !== row.file_path ||
              payload.old?.submitted_at !== row.submitted_at ||
              payload.old?.submission_link !== row.submission_link));
        if (!isSubmissionEvent) return;
        const ctx = trainerNotifContextRef.current;
        if (ctx.myTrainerAssignmentIds.has(row.assignment_id) || ctx.myAssignedStudentIds.has(row.student_id)) {
          const stName = ctx.studentsById[row.student_id]?.full_name || ctx.studentsById[row.student_id]?.email || "A student";
          const asTitle = ctx.assignments.find((a) => a.id === row.assignment_id)?.title || "an assignment";
          const fileName = row.file_path
            ? getSubmissionFileName(row.file_path, "assignment file")
            : row.submission_link
            ? "submission link"
            : "submission";
          setToast(`Student upload: ${stName} submitted ${fileName} for “${asTitle}” (View under Student Upload).`);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_recipients" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_students" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "course_enrollments" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "download_requests" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_reviews" }, debouncedTrainerReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_sessions" }, debouncedTrainerReload)
      .subscribe();

    return () => {
      if (debounceTrainerTimerRef.current) clearTimeout(debounceTrainerTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [supabase, debouncedTrainerReload]);

  // Trainer 1-click enroll & unenroll handlers with instant optimistic UI update
  async function handleTrainerEnrollCourse(studentId, courseId) {
    if (!studentId || !courseId) return;
    setEnrollBusy(true);
    // Optimistic update
    setEnrollments((prev) => [...prev, { course_id: courseId, student_id: studentId }]);
    const { error: enrollErr } = await supabase.from("course_enrollments").insert({
      course_id: courseId,
      student_id: studentId,
    });
    if (enrollErr) {
      console.error("Trainer enroll error:", enrollErr);
      setToast("Could not enroll student: " + enrollErr.message);
      setEnrollments((prev) => prev.filter((e) => !(e.course_id === courseId && e.student_id === studentId)));
    } else {
      setToast("Student enrolled in course!");
      setEnrollingCourseId("");
    }
    setEnrollBusy(false);
  }

  async function handleTrainerUnenrollCourse(studentId, courseId) {
    if (!studentId || !courseId) return;
    setEnrollBusy(true);
    const removed = enrollments.find((e) => e.course_id === courseId && e.student_id === studentId);
    // Optimistic update
    setEnrollments((prev) => prev.filter((e) => !(e.course_id === courseId && e.student_id === studentId)));
    const { error: unenrollErr } = await supabase
      .from("course_enrollments")
      .delete()
      .eq("course_id", courseId)
      .eq("student_id", studentId);
    if (unenrollErr) {
      console.error("Trainer unenroll error:", unenrollErr);
      setToast("Could not remove enrollment: " + unenrollErr.message);
      if (removed) setEnrollments((prev) => [...prev, removed]);
    } else {
      setToast("Course removed from student.");
    }
    setEnrollBusy(false);
  }

  async function handleToggleClassCompletion(student, completed, course = null, explicitCourseIds = null) {
    if (!student?.id) return;
    const matchingStudentEnrollments = getTrainerStudentEnrollments(student.id);
    const targetCourseIds = course?.id
      ? [course.id]
      : (explicitCourseIds?.length
          ? explicitCourseIds
          : matchingStudentEnrollments.map((e) => e.course_id));

    setEnrollBusy(true);
    setError("");
    const nextCompleted = Boolean(completed);
    const completedAt = nextCompleted ? new Date().toISOString() : null;
    const targetSet = targetCourseIds.length ? new Set(targetCourseIds) : null;

    // Optimistic update
    setEnrollments((prev) =>
      prev.map((e) => {
        if (e.student_id !== student.id) return e;
        if (targetSet && !targetSet.has(e.course_id)) return e;
        return {
          ...e,
          is_completed: nextCompleted,
          completed_at: completedAt,
          review_allowed: nextCompleted ? true : e.review_allowed,
        };
      })
    );
    if (!course?.id && !explicitCourseIds?.length) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === student.id
            ? {
                ...s,
                classes_completed: nextCompleted,
                classes_completed_at: completedAt,
                can_review_trainer: nextCompleted ? true : s.can_review_trainer,
              }
            : s
        )
      );
    }

    try {
      const { error: compErr } = await updateEnrollmentClassCompletion({
        supabase,
        studentId: student.id,
        courseIds: targetCourseIds.length ? targetCourseIds : null,
        completed: nextCompleted,
      });
      if (compErr) {
        throw compErr;
      }

      if (nextCompleted) {
        try {
          await supabase.from("student_notifications").insert({
            student_id: student.id,
            title: "Classes Marked Completed",
            body: course?.name
              ? `Your trainer marked "${course.name}" as completed!`
              : "Your trainer marked your classes as completed!",
          });
        } catch {}
      }

      setToast(
        nextCompleted
          ? course?.name
            ? `"${course.name}" marked completed for ${student.full_name || student.email}!`
            : `Classes marked completed for ${student.full_name || student.email}!`
          : course?.name
          ? `"${course.name}" marked active again for ${student.full_name || student.email}.`
          : `Classes marked active again for ${student.full_name || student.email}.`
      );
      loadTrainerData(false);
    } catch (err) {
      setError("Could not update class completion: " + err.message);
      loadTrainerData(false);
    } finally {
      setEnrollBusy(false);
    }
  }

  async function handleUpdateMyProfile(trainerId, updates) {
    setBusy(true);
    setError("");
    try {
      const allowedKeys = isAdminPreview ? ["full_name", "timing", "is_approved"] : ["full_name", "timing"];
      const cleanUpdates = {};
      for (const k of allowedKeys) {
        if (k in updates) cleanUpdates[k] = updates[k];
      }
      const { error: updateErr } = await supabase.from("profiles").update(cleanUpdates).eq("id", trainerId);
      if (updateErr) {
        if (!isAdminPreview) {
          const { error: rpcErr } = await supabase.rpc("update_own_trainer_profile", {
            p_full_name: cleanUpdates.full_name || "",
            p_timing: cleanUpdates.timing || "",
          });
          if (rpcErr) throw rpcErr;
        } else {
          throw updateErr;
        }
      }
      setTrainersList((prev) =>
        prev.map((t) => (t.id === trainerId ? { ...t, ...cleanUpdates } : t))
      );
      setEditingMyProfile(false);
      setToast("Trainer profile updated successfully!");
      await loadTrainerData(false);
    } catch (err) {
      setError("Failed to update profile: " + (err.message || "Unknown error"));
      throw err;
    } finally {
      setBusy(false);
    }
  }

  // Quick Mappings
  const coursesById = useMemo(() => Object.fromEntries(courses.map((c) => [c.id, c])), [courses]);
  const studentsById = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s])), [students]);

  const activeTrainerId = isAdminPreview ? (selectedTrainerId || trainersList[0]?.id || user?.id) : (user?.id || profile?.id);

  const activeTrainer = useMemo(() => {
    const listMatch = trainersList.find((t) => t.id === activeTrainerId) || null;
    if (isAdminPreview) {
      return listMatch || (trainersList.length > 0 ? trainersList[0] : null);
    }
    const baseProfile = (profile && profile.id === activeTrainerId ? profile : null) || profile;
    if (baseProfile || listMatch) {
      return { ...(baseProfile || {}), ...(listMatch || {}) };
    }
    return user ? { id: user.id, email: user.email, full_name: user.user_metadata?.full_name } : null;
  }, [isAdminPreview, trainersList, activeTrainerId, profile, user]);

  // Daily Login / Logout Sessions & Leaves for this trainer (1 login per local day, unlocks 12:00 AM next day)
  const [todayLocalDayStr, setTodayLocalDayStr] = useState(() => localDate());
  useEffect(() => {
    const timer = setTimeout(() => {
      setTodayLocalDayStr(localDate());
    }, msUntilNextMidnight());
    return () => clearTimeout(timer);
  }, [todayLocalDayStr]);

  const mySessions = useMemo(
    () =>
      trainerSessions
        .filter((s) => s.trainer_id === activeTrainerId)
        .slice()
        .sort((a, b) => {
          const dayCmp = getSessionDayIso(b).localeCompare(getSessionDayIso(a));
          if (dayCmp !== 0) return dayCmp;
          return String(b.login_at || "").localeCompare(String(a.login_at || ""));
        }),
    [trainerSessions, activeTrainerId]
  );
  const todaySessions = useMemo(
    () => mySessions.filter((s) => getSessionDayIso(s) === todayLocalDayStr),
    [mySessions, todayLocalDayStr]
  );
  const activeTodaySession = useMemo(
    () => mySessions.find((s) => isSessionRunning(s)) || null,
    [mySessions]
  );
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  useEffect(() => {
    if (!activeTodaySession) return undefined;
    setNowTickMs(Date.now());
    const timer = setInterval(() => {
      setNowTickMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTodaySession]);
  const todayWorkSessions = useMemo(
    () => todaySessions.filter((s) => Boolean(s.login_at)),
    [todaySessions]
  );
  const loggedInToday = useMemo(
    () => hasLoggedInOnDate(trainerSessions, activeTrainerId, todayLocalDayStr),
    [trainerSessions, activeTrainerId, todayLocalDayStr]
  );
  const todayLeaveSession = useMemo(
    () => todaySessions.find((s) => getTrainerSessionStatusMeta(s).isLeave) || null,
    [todaySessions]
  );
  const latestTodaySession = todayWorkSessions[0] || todayLeaveSession || null;
  const todayTotalDurationSeconds = useMemo(() => {
    if (!todayWorkSessions.length) return 0;
    return todayWorkSessions.reduce((sum, s) => sum + (computeTrainerSessionSeconds(s, nowTickMs) || 0), 0);
  }, [todayWorkSessions, nowTickMs]);

  async function handleMarkTrainerLogin() {
    if (!activeTrainerId || punchingSession) return;
    if (activeTodaySession) {
      setToast("Already logged in. Click Logout when finished.");
      return;
    }
    if (loggedInToday) {
      setToast("One login per day only. You can log in again tomorrow from 12:00 AM.");
      return;
    }
    setPunchingSession(true);
    try {
      const { data: existingToday } = await supabase
        .from("trainer_sessions")
        .select("id, login_at, logout_at")
        .eq("trainer_id", activeTrainerId)
        .eq("attendance_date", todayLocalDayStr)
        .not("login_at", "is", null)
        .limit(1);

      if (Array.isArray(existingToday) && existingToday.length > 0) {
        await loadTrainerData(false);
        setToast("One login per day only. You can log in again tomorrow from 12:00 AM.");
        return;
      }

      const nowIso = new Date().toISOString();
      const { data, error: insErr } = await supabase
        .from("trainer_sessions")
        .insert({
          trainer_id: activeTrainerId,
          attendance_date: todayLocalDayStr,
          session_status: "present",
          note: "",
          login_at: nowIso,
          marked_by: user?.id || activeTrainerId,
          user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 220) : "",
        })
        .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by")
        .single();
      if (insErr) throw insErr;
      setTrainerSessions((prev) => [data, ...prev]);
      setToast(`Login recorded at ${formatClockTime(data.login_at)}`);
    } catch (err) {
      setToast(err?.message || "Could not record login.");
    } finally {
      setPunchingSession(false);
    }
  }

  async function handleMarkTrainerLogout() {
    if (!activeTrainerId || punchingSession) return;
    const openRows = mySessions.filter((s) => isSessionRunning(s));
    if (!openRows.length) {
      setToast("No active running session to logout.");
      return;
    }
    setPunchingSession(true);
    try {
      const logoutDate = new Date();
      const logoutIso = logoutDate.toISOString();
      const updatedIds = new Map();
      for (const row of openRows) {
        const startMs = row.login_at ? new Date(row.login_at).getTime() : logoutDate.getTime();
        const durationSeconds = Math.max(0, Math.round((logoutDate.getTime() - startMs) / 1000));
        const { error: upErr } = await supabase
          .from("trainer_sessions")
          .update({ logout_at: logoutIso, duration_seconds: durationSeconds })
          .eq("id", row.id)
          .eq("trainer_id", activeTrainerId);
        if (upErr) throw upErr;
        updatedIds.set(row.id, { logout_at: logoutIso, duration_seconds: durationSeconds });
      }
      setTrainerSessions((prev) =>
        prev.map((row) =>
          updatedIds.has(row.id) ? { ...row, ...updatedIds.get(row.id) } : row
        )
      );
      setToast(`Session logged out at ${formatClockTime(logoutIso)}`);
    } catch (err) {
      setToast(err?.message || "Could not logout session.");
    } finally {
      setPunchingSession(false);
    }
  }

  function openLeaveModal(existingRow = null) {
    if (existingRow) {
      setEditingLeaveId(existingRow.id);
      setLeaveDate(getSessionDayIso(existingRow) || todayLocalDayStr);
      setLeaveType(existingRow.session_status || "week_off");
      setLeaveNote(existingRow.note || "");
    } else {
      setEditingLeaveId("");
      setLeaveDate(todayLocalDayStr);
      setLeaveType("week_off");
      setLeaveNote("");
    }
    setLeaveModalOpen(true);
  }

  async function handleMarkTrainerLeave(e) {
    e.preventDefault();
    if (!activeTrainerId || !leaveDate || savingLeave) return;
    setSavingLeave(true);
    try {
      const selectedCfg = TRAINER_LEAVE_TYPES.find((t) => t.id === leaveType);
      const isLeaveOnly = Boolean(selectedCfg?.isLeave);
      const cols = "id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by";
      let savedRow = null;
      if (editingLeaveId) {
        const { data, error: updErr } = await supabase
          .from("trainer_sessions")
          .update({
            attendance_date: leaveDate,
            session_status: leaveType,
            note: leaveNote.trim(),
            ...(isLeaveOnly ? { login_at: null, logout_at: null, duration_seconds: null } : {}),
          })
          .eq("id", editingLeaveId)
          .eq("trainer_id", activeTrainerId)
          .select(cols)
          .single();
        if (updErr) throw updErr;
        savedRow = data;
        setTrainerSessions((prev) => prev.map((r) => (r.id === savedRow.id ? savedRow : r)));
      } else {
        const { data, error: insErr } = await supabase
          .from("trainer_sessions")
          .insert({
            trainer_id: activeTrainerId,
            attendance_date: leaveDate,
            session_status: leaveType,
            note: leaveNote.trim(),
            login_at: isLeaveOnly ? null : new Date().toISOString(),
            logout_at: null,
            duration_seconds: null,
            marked_by: user?.id || activeTrainerId,
          })
          .select(cols)
          .single();
        if (insErr) throw insErr;
        savedRow = data;
        setTrainerSessions((prev) => [savedRow, ...prev]);
      }
      setLeaveModalOpen(false);
      setEditingLeaveId("");
      setLeaveNote("");
      setToast(`${selectedCfg?.label || "Attendance"} ${editingLeaveId ? "updated" : "recorded"} for ${formatReadableDay(leaveDate)}.`);
    } catch (err) {
      setToast(err?.message || "Could not save leave / week off entry.");
    } finally {
      setSavingLeave(false);
    }
  }

  // Courses strictly taught by this trainer
  const myTrainerCourses = useMemo(() => {
    if (!activeTrainerId) return [];
    const trainerName = (activeTrainer?.full_name || "").toLowerCase().trim();
    const trainerEmail = (activeTrainer?.email || "").toLowerCase().trim();

    return courses.filter((c) => {
      // 1. Explicit trainer_id match
      if (c.trainer_id) {
        return c.trainer_id === activeTrainerId;
      }
      // 2. Instructor text match
      const inst = (c.instructor || "").toLowerCase().trim();
      if (!inst) return false;
      if (trainerName && (inst === trainerName || inst.includes(trainerName) || trainerName.includes(inst))) return true;
      if (trainerEmail && (inst === trainerEmail || inst.includes(trainerEmail))) return true;
      return false;
    });
  }, [courses, activeTrainerId, activeTrainer]);

  const myTrainerCourseIds = useMemo(() => new Set(myTrainerCourses.map((c) => c.id)), [myTrainerCourses]);
  const myTrainerReviews = useMemo(() => {
    const trainerIdentity = activeTrainer || (isAdminPreview ? null : profile) || { id: activeTrainerId, email: user?.email };
    return sortReviewsNewestFirst(trainerReviews.filter((r) => reviewMatchesTrainer(r, trainerIdentity)));
  }, [trainerReviews, activeTrainer, isAdminPreview, profile, activeTrainerId, user?.email]);
  const myAvgRating = useMemo(
    () =>
      myTrainerReviews.length
        ? (myTrainerReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / myTrainerReviews.length).toFixed(1)
        : "0.0",
    [myTrainerReviews]
  );
  const myTrainerStudentCount = useMemo(() => {
    const trainerIdentity = activeTrainer || (isAdminPreview ? null : profile) || { id: activeTrainerId, email: user?.email };
    return getTrainerStudentCount({
      trainer: trainerIdentity,
      students,
      enrollments,
      trainerStudents,
      courses,
    });
  }, [activeTrainer, isAdminPreview, profile, activeTrainerId, user?.email, students, enrollments, trainerStudents, courses]);
  const trainerItCourses = useMemo(() => myTrainerCourses.filter(isLabEligibleCourse), [myTrainerCourses]);
  const myTrainerInternships = useMemo(() => myTrainerCourses.filter(isInternshipCourse), [myTrainerCourses]);
  const myTrainerInternshipIds = useMemo(() => new Set(myTrainerInternships.map((c) => c.id)), [myTrainerInternships]);
  const myInternStudents = useMemo(() => {
    const internIds = new Set(
      enrollments.filter((e) => myTrainerInternshipIds.has(e.course_id)).map((e) => e.student_id)
    );
    return students.filter((s) => internIds.has(s.id));
  }, [enrollments, myTrainerInternshipIds, students]);
  const trainerHasItLab = trainerItCourses.length > 0 || myTrainerCourses.length === 0;
  const trainerRecommendedModes = useMemo(
    () => getCourseLabRecommendations(trainerItCourses),
    [trainerItCourses]
  );
  const visibleTrainerNav = useMemo(
    () => (trainerHasItLab ? TRAINER_NAV : TRAINER_NAV.filter((item) => item.label !== "Code Lab")),
    [trainerHasItLab]
  );

  // Synchronize course dropdown selections when active trainer changes
  useEffect(() => {
    if (attendanceCourseId !== "all" && !myTrainerCourseIds.has(attendanceCourseId)) {
      setAttendanceCourseId("all");
    }
  }, [attendanceCourseId, myTrainerCourseIds]);

  useEffect(() => {
    if (taskCourseId && !myTrainerCourseIds.has(taskCourseId)) {
      setTaskCourseId("");
    }
  }, [taskCourseId, myTrainerCourseIds]);

  useEffect(() => {
    setTaskCategoryFilter("all");
    setTaskStatusFilter("all");
    if (activeTab === "Notes") {
      setTaskCategory((prev) =>
        NOTE_CATEGORY_OPTIONS.includes(prev) || prev === "Other" ? prev : "Class Notes"
      );
    } else if (activeTab === "Tasks") {
      setTaskCategory((prev) => (TASK_CATEGORY_OPTIONS.includes(prev) ? prev : "Task"));
    }
  }, [activeTab]);

  useEffect(() => {
    if (syllabusCourseId && !myTrainerCourseIds.has(syllabusCourseId)) {
      setSyllabusCourseId(myTrainerCourses[0]?.id || "");
    }
    if (syllabusCourseFilter !== "all" && !myTrainerCourseIds.has(syllabusCourseFilter)) {
      setSyllabusCourseFilter("all");
    }
  }, [syllabusCourseId, syllabusCourseFilter, myTrainerCourseIds, myTrainerCourses]);

  useEffect(() => {
    if (matCourseId && !myTrainerCourseIds.has(matCourseId)) {
      setMatCourseId("");
    }
  }, [matCourseId, myTrainerCourseIds]);

  // Students strictly assigned to this trainer (or in their courses, without conflicting trainer)
  const myAssignedStudentIds = useMemo(() => {
    const ids = new Set();
    const targetId = activeTrainerId;
    if (!targetId) return ids;

    // 1. Explicit assignments in trainer_students
    for (const ts of trainerStudents) {
      if (ts.trainer_id === targetId) ids.add(ts.student_id);
    }
    // 2. Explicit assignments in profiles.trainer_id
    for (const s of students) {
      if (s.trainer_id === targetId) ids.add(s.id);
    }
    // 3. Students enrolled in courses taught by this trainer
    for (const e of enrollments) {
      if (myTrainerCourseIds.has(e.course_id)) {
        const s = studentsById[e.student_id];
        // Only include if student does not belong to another trainer
        if (!s?.trainer_id || s.trainer_id === targetId) {
          ids.add(e.student_id);
        }
      }
    }
    // Strictly exclude any student assigned to a different trainer
    for (const s of students) {
      if (s.trainer_id && s.trainer_id !== targetId) {
        ids.delete(s.id);
      }
    }
    return ids;
  }, [trainerStudents, students, enrollments, myTrainerCourseIds, activeTrainerId, studentsById]);

  const myAssignedStudents = useMemo(() => {
    return students.filter((s) => myAssignedStudentIds.has(s.id));
  }, [students, myAssignedStudentIds]);

  const getTrainerStudentEnrollments = useCallback(
    (studentId) => {
      const direct = enrollments.filter(
        (e) => e.student_id === studentId && myTrainerCourseIds.has(e.course_id)
      );
      if (direct.length > 0) return direct;
      if (myAssignedStudentIds.has(studentId)) {
        return enrollments.filter((e) => e.student_id === studentId);
      }
      return [];
    },
    [enrollments, myTrainerCourseIds, myAssignedStudentIds]
  );

  // Assessments for this trainer's courses, trainer_id, created_by, or targeted to trainer's students
  const myTrainerAssessments = useMemo(() => {
    return assessments.filter(
      (a) =>
        a.trainer_id === activeTrainerId ||
        a.created_by === activeTrainerId ||
        myTrainerCourseIds.has(a.course_id) ||
        assessmentRecipients.some(
          (r) => r.assessment_id === a.id && myAssignedStudentIds.has(r.student_id)
        )
    );
  }, [assessments, myTrainerCourseIds, activeTrainerId, assessmentRecipients, myAssignedStudentIds]);

  // Assignments strictly for this trainer's courses or created by this trainer
  const myTrainerAssignments = useMemo(() => {
    return assignments.filter((a) =>
      a.trainer_id === activeTrainerId ||
      a.created_by === activeTrainerId ||
      myTrainerCourseIds.has(a.course_id)
    );
  }, [assignments, activeTrainerId, myTrainerCourseIds]);

  const myTrainerAssignmentIds = useMemo(() => new Set(myTrainerAssignments.map((a) => a.id)), [myTrainerAssignments]);

  // Submissions for trainer's assignments or from assigned students
  const myTrainerSubmissions = useMemo(() => {
    return assignmentSubmissions.filter((s) =>
      myTrainerAssignmentIds.has(s.assignment_id) || myAssignedStudentIds.has(s.student_id)
    );
  }, [assignmentSubmissions, myTrainerAssignmentIds, myAssignedStudentIds]);

  trainerNotifContextRef.current = {
    myTrainerAssignmentIds,
    myAssignedStudentIds,
    studentsById,
    assignments,
  };

  useEffect(() => {
    function handleDocClick(event) {
      if (trainerNotificationRef.current && !trainerNotificationRef.current.contains(event.target)) {
        setTrainerNotificationOpen(false);
      }
    }
    document.addEventListener("mousedown", handleDocClick);
    return () => document.removeEventListener("mousedown", handleDocClick);
  }, []);

  const trainerPendingUploadsCount = useMemo(() => {
    return myTrainerSubmissions.filter(
      (s) => (s.file_path || s.submission_link) && (s.grade === null || s.grade === undefined)
    ).length;
  }, [myTrainerSubmissions]);

  const trainerUploadNotifications = useMemo(() => {
    const readSet = new Set(readTrainerNotifIds);
    return [...myTrainerSubmissions]
      .filter((s) => Boolean(s.file_path || s.submission_link || s.submitted_at))
      .sort((a, b) => new Date(b.submitted_at || 0).getTime() - new Date(a.submitted_at || 0).getTime())
      .slice(0, 25)
      .map((s) => {
        const notifId = `tr-sub-${s.id}-${s.submitted_at || ""}`;
        const student = studentsById[s.student_id];
        const assignment = assignments.find((a) => a.id === s.assignment_id);
        const studentLabel = student?.full_name || student?.email || "Student";
        const fileLabel = s.file_path
          ? getSubmissionFileName(s.file_path, "Uploaded file")
          : s.submission_link
          ? "External submission link"
          : "Written response";
        return {
          id: notifId,
          submission: s,
          title: `${studentLabel} submitted assignment`,
          body: `${assignment?.title || "Coursework"} · ${fileLabel}`,
          time: s.submitted_at
            ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(s.submitted_at))
            : "Recently",
          read: readSet.has(notifId),
        };
      });
  }, [myTrainerSubmissions, readTrainerNotifIds, studentsById, assignments]);

  const unreadTrainerNotifCount = useMemo(
    () => trainerUploadNotifications.filter((n) => !n.read).length,
    [trainerUploadNotifications]
  );

  function markTrainerNotifsRead(ids) {
    setReadTrainerNotifIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids])).slice(-150);
      try {
        localStorage.setItem("trainer_read_notif_ids", JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  function openStudentUploadView(notifId = null) {
    if (notifId) markTrainerNotifsRead([notifId]);
    setTrainerNotificationOpen(false);
    setActiveTab("Materials & Drive");
    setMaterialActiveSubTab("submissions");
  }

  // Load chat messages when a conversation is selected
  useEffect(() => {
    if (!selectedConversationId || !supabase) return;
    let active = true;

    async function fetchMessages() {
      const { data, error: msgError } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", selectedConversationId)
        .order("created_at", { ascending: true });

      if (active && !msgError) {
        setMessages(data || []);
        // Auto scroll
        setTimeout(() => {
          if (chatScrollRef.current) {
            chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
          }
        }, 80);
      }
    }

    fetchMessages();

    const msgChannel = supabase
      .channel(`chat-conversation-${selectedConversationId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${selectedConversationId}` },
        (payload) => {
          setMessages((prev) => [...prev, payload.new]);
          setTimeout(() => {
            if (chatScrollRef.current) {
              chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
            }
          }, 80);
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(msgChannel);
    };
  }, [selectedConversationId, supabase]);



  // Filtered Students for Attendance (strictly trainer's assigned students)
  const attendanceStudents = useMemo(() => {
    let pool = myAssignedStudents;
    if (attendanceCourseId !== "all") {
      const enrolledIds = new Set(enrollments.filter((e) => e.course_id === attendanceCourseId).map((e) => e.student_id));
      pool = pool.filter((s) => enrolledIds.has(s.id));
    }
    const q = (attendanceSearch || query || "").trim();
    if (q) {
      pool = pool.filter((s) => {
        const sCourses = enrollments
          .filter((e) => e.student_id === s.id)
          .map((e) => {
            const c = coursesById[e.course_id];
            return c ? `${c.code} ${c.name}` : "";
          })
          .join(" ");
        return matchesStudentQuery(s, q, "", [s.timing || "", sCourses]);
      });
    }
    return pool;
  }, [myAssignedStudents, attendanceCourseId, enrollments, attendanceSearch, query, coursesById]);

  const globalSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const items = [];

    for (const s of myAssignedStudents) {
      const sCourses = enrollments
        .filter((e) => e.student_id === s.id)
        .map((e) => coursesById[e.course_id]?.code || "")
        .filter(Boolean)
        .join(", ");
      const studentCode = formatStudentCode(s);
      if (matchesStudentQuery(s, q, "", [s.timing || "", sCourses])) {
        items.push({
          id: `stu-${s.id}`,
          category: "Student",
          badge: "green",
          title: s.full_name || s.email || "Student",
          subtitle: [studentCode, s.email, sCourses, s.timing].filter(Boolean).join(" · "),
          onSelect: () => {
            setSelectedStudentDetail(s);
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const c of myTrainerCourses) {
      const hay = `${c.code || ""} ${c.name || ""} ${c.department || ""} ${c.schedule || ""} ${c.description || ""}`.toLowerCase();
      if (hay.includes(q)) {
        const isIntern = isInternshipCourse(c);
        items.push({
          id: `crs-${c.id}`,
          category: isIntern ? "Internship" : "Course",
          badge: "blue",
          title: `${c.code} · ${c.name}`,
          subtitle: [c.department, c.schedule].filter(Boolean).join(" · ") || "Assigned course",
          onSelect: () => {
            if (isIntern) {
              setActiveTab("Internships");
            } else {
              setSyllabusCourseFilter(c.id);
              setSyllabusCourseId(c.id);
              setActiveTab("Syllabus");
            }
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const t of tasks) {
      if (!(myAssignedStudentIds.has(t.student_id) || t.created_by === activeTrainerId)) continue;
      const stu = studentsById[t.student_id];
      const hay = `${t.title || ""} ${t.body || ""} ${t.category || ""} ${stu?.full_name || ""} ${stu?.email || ""}`.toLowerCase();
      if (hay.includes(q)) {
        const noteItem = isNoteRecord(t);
        items.push({
          id: `tsk-${t.id}`,
          category: noteItem ? "Note" : "Task",
          badge: noteItem ? "blue" : "amber",
          title: t.title || (noteItem ? "Note" : "Task"),
          subtitle: `${t.category || (noteItem ? "Class Notes" : "Task")}${stu?.full_name ? ` · ${stu.full_name}` : ""}`,
          onSelect: () => {
            setActiveTab(noteItem ? "Notes" : "Tasks");
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const a of myTrainerAssignments) {
      const c = coursesById[a.course_id];
      const hay = `${a.title || ""} ${a.description || ""} ${c?.code || ""} ${c?.name || ""}`.toLowerCase();
      if (hay.includes(q)) {
        items.push({
          id: `asgn-${a.id}`,
          category: "Assignment",
          badge: "purple",
          title: a.title || "Assignment",
          subtitle: c ? `${c.code} · ${c.name}` : "Coursework assignment",
          onSelect: () => {
            setActiveTab("Assignments");
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const test of myTrainerAssessments) {
      const c = coursesById[test.course_id];
      const hay = `${test.title || ""} ${test.description || ""} ${c?.code || ""} ${c?.name || ""}`.toLowerCase();
      if (hay.includes(q)) {
        items.push({
          id: `tst-${test.id}`,
          category: "Test",
          badge: "purple",
          title: test.title || "Test",
          subtitle: c ? `${c.code} · ${c.name}` : "Assessment",
          onSelect: () => {
            setActiveTab("Tests");
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const m of materials) {
      if (!(myTrainerCourseIds.has(m.course_id) || m.uploaded_by === activeTrainerId)) continue;
      const c = coursesById[m.course_id];
      const hay = `${m.title || ""} ${m.description || ""} ${m.category || ""} ${m.file_name || ""} ${c?.code || ""} ${c?.name || ""}`.toLowerCase();
      if (hay.includes(q)) {
        const isSyl = (m.category || "").toLowerCase() === "syllabus";
        items.push({
          id: `mat-${m.id}`,
          category: isSyl ? "Syllabus" : "Material",
          badge: isSyl ? "blue" : "gray",
          title: m.title || m.file_name || "Material",
          subtitle: [m.category || "Resource", c?.code].filter(Boolean).join(" · "),
          onSelect: () => {
            if (isSyl) {
              setSyllabusCourseFilter(m.course_id || "all");
              setActiveTab("Syllabus");
            } else {
              setActiveTab("Materials & Drive");
            }
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    for (const conv of conversations) {
      if (!(myAssignedStudentIds.has(conv.student_id) || conv.trainer_id === activeTrainerId)) continue;
      const stu = studentsById[conv.student_id];
      const hay = `${conv.subject || ""} ${stu?.full_name || ""} ${stu?.email || ""}`.toLowerCase();
      if (hay.includes(q)) {
        items.push({
          id: `msg-${conv.id}`,
          category: "Message",
          badge: "gray",
          title: conv.subject || "Conversation",
          subtitle: stu?.full_name || stu?.email || "Student thread",
          onSelect: () => {
            setSelectedConversationId(conv.id);
            setActiveTab("Messages");
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 28) break;
    }

    const profileShortcuts = [
      { id: "prof-main", keywords: "profile account timing edit shift", title: "My Profile", subtitle: "Account details, daily attendance, password & ratings", badge: "blue" },
      { id: "prof-att", keywords: "daily attendance login logout leave week off", title: "Daily Attendance & Login/Logout", subtitle: "Clock in/out, Week Off, Leave history inside My Profile", badge: "green" },
      { id: "prof-pwd", keywords: "change set password security login", title: "Change Password", subtitle: "Update trainer login password inside My Profile", badge: "amber" },
      { id: "prof-rat", keywords: "rating ratings review reviews feedback star", title: "My Ratings & Reviews", subtitle: "View student ratings and feedback inside My Profile", badge: "amber" },
    ];
    for (const sc of profileShortcuts) {
      if (sc.keywords.includes(q) || sc.title.toLowerCase().includes(q)) {
        items.push({
          id: sc.id,
          category: "My Profile",
          badge: sc.badge,
          title: sc.title,
          subtitle: sc.subtitle,
          onSelect: () => {
            setActiveTab("My Profile");
            setSearchFocused(false);
          },
        });
      }
      if (items.length >= 30) break;
    }

    return items;
  }, [
    query,
    myAssignedStudents,
    myTrainerCourses,
    tasks,
    myTrainerAssignments,
    myTrainerAssessments,
    materials,
    conversations,
    enrollments,
    coursesById,
    studentsById,
    myAssignedStudentIds,
    myTrainerCourseIds,
    activeTrainerId,
  ]);

  const getAttendanceEnrollmentsForStudent = useCallback(
    (studentId) => {
      if (attendanceCourseId !== "all") {
        return enrollments.filter((e) => e.student_id === studentId && e.course_id === attendanceCourseId);
      }
      return getTrainerStudentEnrollments(studentId);
    },
    [attendanceCourseId, enrollments, getTrainerStudentEnrollments]
  );

  const isTrainerAttendanceLocked = useCallback(
    (studentId) =>
      getStudentCompletionSummary(
        getAttendanceEnrollmentsForStudent(studentId),
        studentsById[studentId] || null
      ).isAllCompleted,
    [getAttendanceEnrollmentsForStudent, studentsById]
  );

  // Sync attendance state when date or records change (defaulting Weekend students on Mon-Fri to Holiday)
  useEffect(() => {
    const existing = attendanceRecords.filter((r) => r.attendance_date === attendanceDate);
    const stateMap = {};
    existing.forEach((r) => {
      const norm = normalizeAttendanceStatus(r);
      const titleCase = norm === "present" ? "Present" : norm === "late" ? "Late" : norm === "absent" ? "Absent" : "Holiday";
      stateMap[r.student_id] = { status: titleCase, note: cleanAttendanceNote(r.note) };
    });
    students.forEach((s) => {
      if (!stateMap[s.id] && isWeekendStudentOffDay(s, attendanceDate)) {
        stateMap[s.id] = {
          status: "Holiday",
          note: getDefaultOffDayHolidayNote(s, attendanceDate),
        };
      }
    });
    setAttendanceState(stateMap);
  }, [attendanceDate, attendanceRecords, students]);

  // ----------------------------------------------------
  // Actions: Attendance
  // ----------------------------------------------------
  function setStudentAttendance(studentId, status) {
    if (isTrainerAttendanceLocked(studentId)) return;
    const student = studentsById[studentId];
    if (student && isWeekendStudentOffDay(student, attendanceDate) && status !== "Holiday") return;
    setAttendanceState((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        status,
        ...(student && isWeekendStudentOffDay(student, attendanceDate) && !prev[studentId]?.note
          ? { note: getDefaultOffDayHolidayNote(student, attendanceDate) }
          : {}),
      },
    }));
  }

  function markAllAttendance(status) {
    const nextState = { ...attendanceState };
    attendanceStudents.forEach((s) => {
      if (isTrainerAttendanceLocked(s.id)) return;
      if (isWeekendStudentOffDay(s, attendanceDate)) {
        nextState[s.id] = {
          ...(nextState[s.id] || {}),
          status: status === null ? null : "Holiday",
          note: status === null ? "" : nextState[s.id]?.note || getDefaultOffDayHolidayNote(s, attendanceDate),
        };
        return;
      }
      if (!isScheduledAttendanceDay(s, attendanceDate)) return;
      nextState[s.id] = {
        ...(nextState[s.id] || {}),
        status,
      };
    });
    setAttendanceState(nextState);
  }

  async function handleSaveAttendance() {
    setSavingAttendance(true);
    setError("");

    try {
      const recordsToUpsert = [];
      attendanceStudents.forEach((student) => {
        if (isTrainerAttendanceLocked(student.id)) return;
        const isWeekendOff = isWeekendStudentOffDay(student, attendanceDate);
        if (!isScheduledAttendanceDay(student, attendanceDate) && !isWeekendOff) return;
        const entry = attendanceState[student.id];
        if (isWeekendOff) {
          recordsToUpsert.push({
            student_id: student.id,
            course_id: attendanceCourseId === "all" ? null : attendanceCourseId,
            attendance_date: attendanceDate,
            status: "holiday",
            note: entry?.note || getDefaultOffDayHolidayNote(student, attendanceDate),
            created_by: user.id,
          });
        } else if (entry && entry.status) {
          recordsToUpsert.push({
            student_id: student.id,
            course_id: attendanceCourseId === "all" ? null : attendanceCourseId,
            attendance_date: attendanceDate,
            status: (entry.status || "present").toLowerCase(),
            note: entry.note || "",
            created_by: user.id,
          });
        }
      });

      if (recordsToUpsert.length === 0) {
        const allLocked = attendanceStudents.length > 0 && attendanceStudents.every((s) => isTrainerAttendanceLocked(s.id));
        const noneScheduled = attendanceStudents.length > 0 && attendanceStudents.every((s) => !isScheduledAttendanceDay(s, attendanceDate));
        setToast(
          allLocked
            ? "All selected students have completed classes. Attendance marking is locked."
            : noneScheduled
            ? "No students have classes scheduled on this day (Weekday: Mon–Sat · Weekend: Sat–Sun)."
            : "No attendance marks to save."
        );
        setSavingAttendance(false);
        return;
      }

      // Optimistic local update for instantaneous zero-latency feedback
      const studentIdSet = new Set(recordsToUpsert.map((r) => r.student_id));
      setAttendanceRecords((prev) => {
        const remaining = prev.filter(
          (r) => !(r.attendance_date === attendanceDate && studentIdSet.has(r.student_id))
        );
        return [
          ...recordsToUpsert.map((r, i) => ({ id: `temp-${Date.now()}-${i}`, ...r })),
          ...remaining,
        ];
      });

      // Lightning-fast batch delete + batch insert with automatic holiday fallback
      const studentIds = recordsToUpsert.map((r) => r.student_id);
      await supabase
        .from("attendance_records")
        .delete()
        .in("student_id", studentIds)
        .eq("attendance_date", attendanceDate);

      await insertAttendanceWithFallback(supabase, recordsToUpsert);

      setToast(`Attendance saved successfully for ${recordsToUpsert.length} student(s)!`);
      loadTrainerData(false);
    } catch (err) {
      console.error(err);
      setError("Failed to save attendance: " + err.message);
    } finally {
      setSavingAttendance(false);
    }
  }

  // ----------------------------------------------------
  // Actions: Notes & Tasks
  // ----------------------------------------------------
  async function handleCreateTask(e) {
    e.preventDefault();
    const isNotesMode = activeTab === "Notes";
    const resolvedCategory = isNotesMode
      ? (NOTE_CATEGORY_OPTIONS.includes(taskCategory) || taskCategory === "Other" ? taskCategory : "Class Notes")
      : (TASK_CATEGORY_OPTIONS.includes(taskCategory) ? taskCategory : "Task");

    if (!taskTitle.trim()) {
      setError(`${isNotesMode ? "Note" : "Task"} title is required.`);
      return;
    }
    if (taskSelectedStudents.length === 0) {
      setError(`Select at least one student to assign this ${isNotesMode ? "note" : "task"}.`);
      return;
    }

    setBusy(true);
    setError("");

    try {
      const dueIso = !isNotesMode && taskDueAt ? new Date(taskDueAt).toISOString() : null;
      const payloads = taskSelectedStudents.map((sid) => ({
        student_id: sid,
        course_id: taskCourseId || null,
        title: taskTitle.trim(),
        body: taskInstructions.trim() || (isNotesMode ? "Course notes and study materials." : "Task assigned by instructor."),
        drive_url: noteDriveUrl.trim() || null,
        status: "assigned",
        category: resolvedCategory,
        due_at: dueIso,
        created_by: user.id,
      }));

      // Optimistic update
      const tempTasks = payloads.map((p, idx) => ({
        id: `temp-task-${Date.now()}-${idx}`,
        ...p,
        created_at: new Date().toISOString(),
      }));
      setTasks((prev) => [...tempTasks, ...prev]);

      let { data: insertedData, error: insertErr } = await supabase
        .from("student_notes")
        .insert(payloads)
        .select();

      if (insertErr) {
        // Fallback for older database schemas
        const fallback = taskSelectedStudents.map((sid) => ({
          student_id: sid,
          course_id: taskCourseId || null,
          title: taskTitle.trim(),
          body: taskInstructions.trim() || (isNotesMode ? "Course notes and study materials." : "Task assigned by instructor."),
          created_by: user.id,
        }));
        const retry = await supabase.from("student_notes").insert(fallback).select();
        insertErr = retry.error;
        insertedData = retry.data;
      }

      if (insertErr) throw insertErr;

      if (insertedData) {
        setTasks((prev) => [
          ...insertedData,
          ...prev.filter((t) => !String(t.id).startsWith("temp-task-")),
        ]);
      }

      const targetName = taskSelectedStudents.length === 1 
        ? (studentsById[taskSelectedStudents[0]]?.full_name || "student") 
        : `${taskSelectedStudents.length} students`;
      setToast(`${isNotesMode ? "Note shared with" : "Task assigned to"} ${targetName}!`);
      setShowTaskForm(false);
      setTaskTitle("");
      setTaskInstructions("");
      setNoteDriveUrl("");
      setTaskDueAt("");
      setTaskSelectedStudents([]);
      loadTrainerData(false);
    } catch (err) {
      setError(err.message || `Failed to save ${isNotesMode ? "note" : "task"}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateNote(e) {
    e.preventDefault();
    if (!editingNote || !editingNote.title?.trim()) {
      setError("Title is required.");
      return;
    }
    setBusy(true);
    try {
      const dueIso = editingNote.due_at ? new Date(editingNote.due_at).toISOString() : null;
      const updatePayload = {
        title: editingNote.title.trim(),
        body: editingNote.body?.trim() || "",
        drive_url: editingNote.drive_url?.trim() || null,
        category: editingNote.category || (isTaskRecord(editingNote) ? "Task" : "Class Notes"),
        course_id: editingNote.course_id || null,
        due_at: dueIso,
        updated_at: new Date().toISOString(),
      };
      const targetIds = Array.isArray(editingNote._groupIds) && editingNote._groupIds.length > 0
        ? editingNote._groupIds
        : [editingNote.id];

      const { error: updateErr } = await supabase
        .from("student_notes")
        .update(updatePayload)
        .in("id", targetIds);

      if (updateErr) throw updateErr;

      const targetIdSet = new Set(targetIds);
      setTasks((prev) =>
        prev.map((t) => (targetIdSet.has(t.id) ? { ...t, ...updatePayload } : t))
      );
      setToast(
        isTaskRecord(editingNote)
          ? `Task updated for ${targetIds.length} student${targetIds.length === 1 ? "" : "s"}!`
          : "Note updated successfully!"
      );
      setEditingNote(null);
    } catch (err) {
      setError("Failed to update: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleTaskStatus(task) {
    const nextStatus = task.status === "completed" ? "assigned" : "completed";
    try {
      await supabase.from("student_notes").update({ status: nextStatus }).eq("id", task.id);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
      setToast(nextStatus === "completed" ? "Marked as completed!" : "Marked as assigned.");
    } catch (err) {
      setError("Could not update status: " + err.message);
    }
  }

  async function handleToggleTaskGroupStatus(group) {
    if (!group?.ids?.length) return;
    const nextStatus = group.allCompleted ? "assigned" : "completed";
    try {
      const { error: updErr } = await supabase
        .from("student_notes")
        .update({ status: nextStatus })
        .in("id", group.ids);
      if (updErr) throw updErr;
      const idSet = new Set(group.ids);
      setTasks((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, status: nextStatus } : t)));
      setToast(
        nextStatus === "completed"
          ? `Marked task completed for all ${group.ids.length} student(s)!`
          : `Reopened task for ${group.ids.length} student(s).`
      );
    } catch (err) {
      setError("Could not update task status: " + err.message);
    }
  }

  async function handleDeleteTaskGroup(group, isNotes = false) {
    if (!group?.ids?.length) return;
    const noun = isNotes ? "note" : "task";
    const count = group.ids.length;
    if (
      !window.confirm(
        `Delete ${noun} "${group.primary?.title || (isNotes ? "Note" : "Task")}" for ${count === 1 ? "this student" : `all ${count} assigned students`}?`
      )
    ) {
      return;
    }
    try {
      const { error: delErr } = await supabase.from("student_notes").delete().in("id", group.ids);
      if (delErr) throw delErr;
      const idSet = new Set(group.ids);
      setTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
      setToast(isNotes ? "Note deleted." : "Task deleted.");
    } catch (err) {
      setError(err.message || `Could not delete ${noun}.`);
    }
  }

  async function handleDeleteTask(taskId, customPrompt = null) {
    if (!window.confirm(customPrompt || "Delete this note / task?")) return;
    try {
      await supabase.from("student_notes").delete().eq("id", taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setToast(customPrompt ? "Student removed from task." : "Note removed.");
    } catch (err) {
      setError(err.message);
    }
  }
  const handleDeleteNote = handleDeleteTask;

  // ----------------------------------------------------
  // Actions: Assignments & Submissions
  // ----------------------------------------------------
  function resetAssignmentModalState() {
    setShowAssignmentModal(false);
    setEditingAssignment(null);
    setAssignmentTitle("");
    setAssignmentDesc("");
    setAssignmentCourseId("");
    setAssignmentDueDate("");
    setAssignmentTotalMarks(100);
    setAssignmentTargetStudentIds([]);
    setAssignmentQuestionFile(null);
    setAssignmentQuestionUrl("");
    setAssignmentExistingQuestionFile(null);
    setAssignmentStoreInStorage(true);
    setAssignmentSubmissionMode("both");
  }

  function openCreateAssignmentModal(switchTab = false) {
    setEditingAssignment(null);
    setAssignmentTitle("");
    setAssignmentDesc("");
    setAssignmentCourseId(myTrainerCourses[0]?.id || "");
    setAssignmentDueDate("");
    setAssignmentTotalMarks(100);
    setAssignmentTargetStudentIds(Array.from(myAssignedStudentIds));
    setAssignmentQuestionFile(null);
    setAssignmentQuestionUrl("");
    setAssignmentExistingQuestionFile(null);
    setAssignmentStoreInStorage(true);
    setAssignmentSubmissionMode("both");
    setShowAssignmentModal(true);
    if (switchTab) setActiveTab("Assignments");
  }

  function openCreateTestModal(switchTab = false) {
    setEditingTrainerTest(null);
    setTestTitle("");
    setTestDescription("");
    setTestCourseId(myTrainerCourses[0]?.id || "");
    setTestTotalMarks(100);
    setTestDuration(60);
    setTestExternalUrl("");
    setTestDeliveryType("built_in");
    setTestRawJson("");
    setTestProctorSettings({
      durationMinutes: 30,
      requireCamera: false,
      allowCameraOff: false,
      trackTabSwitches: true,
      maxTabSwitches: 3,
      passingPercentage: 50,
      showMarks: true,
    });
    setTestTargetStudentIds(Array.from(myAssignedStudentIds));
    setShowCreateTestModal(true);
    if (switchTab) setActiveTab("Tests");
  }

  function openTaskOrNoteForm(targetTab = "Notes") {
    const isNotes = targetTab === "Notes";
    setTaskTitle("");
    setTaskInstructions("");
    setTaskDueAt("");
    setTaskCourseId(myTrainerCourses[0]?.id || "");
    setTaskCategory(isNotes ? "Class Notes" : "Task");
    setTaskSelectedStudents(Array.from(myAssignedStudentIds));
    setShowTaskForm(true);
    setActiveTab(targetTab);
  }

  function openEditAssignmentModal(assignment, recips = []) {
    setEditingAssignment(assignment);
    setAssignmentTitle(assignment.title || "");
    setAssignmentDesc(assignment.description || "");
    setAssignmentCourseId(assignment.course_id || "");
    setAssignmentDueDate(assignment.due_at ? assignment.due_at.slice(0, 16) : "");
    setAssignmentTotalMarks(assignment.total_marks || 100);
    const currentRecips = recips.map((r) => r.student_id);
    setAssignmentTargetStudentIds(currentRecips.length > 0 ? currentRecips : Array.from(myAssignedStudentIds));
    setAssignmentQuestionFile(null);
    setAssignmentQuestionUrl(assignment.question_url || "");
    setAssignmentExistingQuestionFile(
      assignment.question_file_path
        ? {
            path: assignment.question_file_path,
            name: assignment.question_file_name || "Attached Question Document",
            type: assignment.question_file_type || "",
          }
        : null
    );
    const resolvedMode = assignment.submission_mode || (assignment.store_submission_in_storage === false ? "link" : "both");
    setAssignmentSubmissionMode(resolvedMode);
    setAssignmentStoreInStorage(resolvedMode !== "link" && assignment.store_submission_in_storage !== false);
    setShowAssignmentModal(true);
  }

  async function handleSaveAssignment(e) {
    e.preventDefault();
    if (!assignmentTitle.trim()) {
      setError("Assignment title is required.");
      return;
    }
    setBusy(true);
    setError("");

    try {
      const dueIso = assignmentDueDate ? new Date(assignmentDueDate).toISOString() : null;
      const targetStudents = assignmentTargetStudentIds.length > 0 
        ? assignmentTargetStudentIds 
        : Array.from(myAssignedStudentIds);

      let qFilePath = assignmentExistingQuestionFile?.path || null;
      let qFileName = assignmentExistingQuestionFile?.name || null;
      let qFileType = assignmentExistingQuestionFile?.type || null;

      if (assignmentQuestionFile) {
        const uploaded = await uploadDocumentAttachment(supabase, assignmentQuestionFile, "assignment_questions");
        if (uploaded) {
          qFilePath = uploaded.filePath;
          qFileName = uploaded.fileName;
          qFileType = uploaded.fileType;
        }
      }

      const qUrl = assignmentQuestionUrl.trim() || null;

      if (editingAssignment) {
        const updateAssignPayload = {
          title: assignmentTitle.trim(),
          description: assignmentDesc.trim(),
          course_id: assignmentCourseId || null,
          total_marks: Number(assignmentTotalMarks) || 100,
          due_at: dueIso,
          question_file_path: qFilePath,
          question_file_name: qFileName,
          question_file_type: qFileType,
          question_url: qUrl,
          store_submission_in_storage: assignmentStoreInStorage,
          submission_mode: assignmentSubmissionMode,
        };
        let { error: updateErr } = await supabase
          .from("assignments")
          .update(updateAssignPayload)
          .eq("id", editingAssignment.id);

        if (updateErr && /store_submission_in_storage|submission_mode|column|schema cache/i.test(updateErr.message || "")) {
          const { store_submission_in_storage: _s, submission_mode: _m, ...legacyPayload } = updateAssignPayload;
          const retry = await supabase.from("assignments").update(legacyPayload).eq("id", editingAssignment.id);
          updateErr = retry.error;
        }

        if (updateErr) throw updateErr;

        if (targetStudents.length > 0) {
          await supabase.from("assignment_recipients").delete().eq("assignment_id", editingAssignment.id);
          await supabase.from("assignment_recipients").insert(
            targetStudents.map((sid) => ({
              assignment_id: editingAssignment.id,
              student_id: sid,
            }))
          );
        }

        setToast("Assignment updated successfully!");
      } else {
        const insertAssignPayload = {
          title: assignmentTitle.trim(),
          description: assignmentDesc.trim(),
          course_id: assignmentCourseId || null,
          trainer_id: activeTrainerId,
          total_marks: Number(assignmentTotalMarks) || 100,
          due_at: dueIso,
          question_file_path: qFilePath,
          question_file_name: qFileName,
          question_file_type: qFileType,
          question_url: qUrl,
          published: true,
          created_by: user.id,
          store_submission_in_storage: assignmentStoreInStorage,
          submission_mode: assignmentSubmissionMode,
        };
        let { data: newAssign, error: insertErr } = await supabase
          .from("assignments")
          .insert(insertAssignPayload)
          .select()
          .single();

        if (insertErr && /store_submission_in_storage|submission_mode|column|schema cache/i.test(insertErr.message || "")) {
          const { store_submission_in_storage: _s, submission_mode: _m, ...legacyPayload } = insertAssignPayload;
          const retry = await supabase.from("assignments").insert(legacyPayload).select().single();
          newAssign = retry.data;
          insertErr = retry.error;
        }

        if (insertErr) throw insertErr;

        if (newAssign && targetStudents.length > 0) {
          await supabase.from("assignment_recipients").insert(
            targetStudents.map((sid) => ({
              assignment_id: newAssign.id,
              student_id: sid,
            }))
          );
        }

        setToast(`Assignment "${assignmentTitle}" posted and assigned to ${targetStudents.length} student(s)!`);
      }

      resetAssignmentModalState();
      loadTrainerData(false);
    } catch (err) {
      setError(err.message || "Failed to save assignment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignAssignmentToStudents(assignmentId, targetStudentIds) {
    if (!targetStudentIds || targetStudentIds.length === 0) {
      setError("Please select at least one student to assign this assignment.");
      return;
    }
    setBusy(true);
    setError("");

    try {
      const records = targetStudentIds.map((sid) => ({
        assignment_id: assignmentId,
        student_id: sid,
      }));

      // Optimistic update
      setAssignmentRecipients((prev) => {
        const remaining = prev.filter((r) => r.assignment_id !== assignmentId);
        return [...remaining, ...records];
      });

      // Clear existing recipients and insert updated list
      await supabase.from("assignment_recipients").delete().eq("assignment_id", assignmentId);
      const { error: insErr } = await supabase.from("assignment_recipients").insert(records);
      if (insErr) throw insErr;

      const assignTitle = selectedAssignmentToAssign?.title || "Assignment";
      setToast(`Assignment "${assignTitle}" successfully assigned to ${targetStudentIds.length} student(s)!`);
      setShowAssignAssignmentModal(false);
      setSelectedAssignmentToAssign(null);
      setAssignmentAssignTargetStudentIds([]);
      loadTrainerData(false);
    } catch (err) {
      setError("Failed to assign assignment: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleShareNoteWithStudents(noteRecord, targetStudentIds) {
    const isTask = isTaskRecord(noteRecord);
    const existingIds = new Set(noteRecord?._existingStudentIds || []);
    const cleanTargetIds = (targetStudentIds || []).filter((sid) => !existingIds.has(sid));
    if (cleanTargetIds.length === 0) {
      setError(`Select at least one new student to assign this ${isTask ? "task" : "note"}.`);
      return;
    }
    setBusy(true);
    setError("");

    try {
      const payloads = cleanTargetIds.map((sid) => ({
        student_id: sid,
        course_id: noteRecord.course_id || null,
        title: noteRecord.title,
        body: noteRecord.body,
        drive_url: noteRecord.drive_url || null,
        status: "assigned",
        category: noteRecord.category || (isTask ? "Task" : "Class Notes"),
        due_at: noteRecord.due_at || null,
        material_id: noteRecord.material_id || null,
        created_by: user.id,
      }));

      const { error: insErr } = await supabase.from("student_notes").insert(payloads);
      if (insErr) {
        // Fallback for older schemas
        const fallback = cleanTargetIds.map((sid) => ({
          student_id: sid,
          course_id: noteRecord.course_id || null,
          title: noteRecord.title,
          body: noteRecord.body,
          created_by: user.id,
        }));
        const retry = await supabase.from("student_notes").insert(fallback);
        if (retry.error) throw retry.error;
      }

      setToast(`${isTask ? "Task" : "Note"} "${noteRecord.title}" assigned to ${cleanTargetIds.length} additional student(s)!`);
      setShowShareNoteModal(false);
      setSelectedNoteToShare(null);
      setNoteShareTargetStudentIds([]);
      loadTrainerData(false);
    } catch (err) {
      setError(`Failed to assign ${isTask ? "task" : "note"}: ` + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAssignment(assignmentId) {
    if (!window.confirm("Delete this assignment? All student submissions for it will also be removed.")) return;
    try {
      await supabase.from("assignments").delete().eq("id", assignmentId);
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      if (selectedAssignmentForSubmissions?.id === assignmentId) {
        setShowSubmissionsModal(false);
        setSelectedAssignmentForSubmissions(null);
      }
      if (editingAssignment?.id === assignmentId) {
        setShowAssignmentModal(false);
        setEditingAssignment(null);
      }
      setToast("Assignment removed.");
    } catch (err) {
      setError("Could not delete assignment: " + err.message);
    }
  }

  async function handleSaveGrade(assignmentId, studentId, existingSubmissionId, maxScore = 100) {
    const curKey = existingSubmissionId || `${assignmentId}-${studentId}`;
    const cur = gradingState[curKey] || {};
    const existingSub = assignmentSubmissions.find(
      (s) =>
        (existingSubmissionId && s.id === existingSubmissionId) ||
        (s.assignment_id === assignmentId && s.student_id === studentId)
    );
    const gradeVal = cur.grade !== undefined && cur.grade !== "" ? Number(cur.grade) : null;
    const feedbackVal = (cur.feedback || "").trim();

    if (gradeVal === null || isNaN(gradeVal) || gradeVal < 0 || gradeVal > maxScore) {
      setError(`Grade must be between 0 and ${maxScore}.`);
      return;
    }

    setSavingGradeId(curKey);
    setError("");
    try {
      const payload = {
        assignment_id: assignmentId,
        student_id: studentId,
        grade: gradeVal,
        feedback: feedbackVal || null,
        graded_at: new Date().toISOString(),
        answer_text: existingSub?.answer_text || cur.answer_text || "Trainer Evaluation",
        submission_type: existingSub?.submission_type || (existingSub?.submission_link ? "Link" : "File"),
        submission_link: existingSub?.submission_link || null,
        file_path: existingSub?.file_path || null,
        status: "Completed",
        submitted_at: existingSub?.submitted_at || cur.submitted_at || new Date().toISOString(),
      };
      if (existingSubmissionId || existingSub?.id) {
        payload.id = existingSubmissionId || existingSub.id;
      }

      const { data: savedSub, error: gradeErr } = await supabase
        .from("assignment_submissions")
        .upsert(payload, { onConflict: "assignment_id,student_id" })
        .select()
        .single();

      if (gradeErr) throw gradeErr;

      setAssignmentSubmissions((prev) => {
        const idx = prev.findIndex((s) => s.assignment_id === assignmentId && s.student_id === studentId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...savedSub, grade: gradeVal, feedback: feedbackVal, graded_at: new Date().toISOString() };
          return next;
        }
        return [savedSub, ...prev];
      });
      setToast("Grade and feedback saved successfully!");
    } catch (err) {
      setError("Failed to save grade: " + err.message);
    } finally {
      setSavingGradeId(null);
    }
  }

  async function handleDeleteMaterial(mat) {
    if (!mat) return;
    if (!window.confirm(`Delete "${mat.title}"? This will remove student access and cannot be undone.`)) return;
    setBusy(true);
    setError("");
    try {
      if (mat.file_path && !mat.file_path.startsWith("data:")) {
        let bucket = "course-materials";
        let cleanPath = mat.file_path;
        if (mat.file_path.startsWith("course-materials:")) {
          cleanPath = mat.file_path.replace("course-materials:", "");
        } else if (mat.file_path.startsWith("assignment-files:")) {
          bucket = "assignment-files";
          cleanPath = mat.file_path.replace("assignment-files:", "");
        }
        try {
          await supabase.storage.from(bucket).remove([cleanPath]);
        } catch (stErr) {
          console.warn("Storage deletion warning:", stErr);
        }
      }

      const { error: delErr } = await supabase.from("course_materials").delete().eq("id", mat.id);
      if (delErr) throw delErr;

      setMaterials((prev) => prev.filter((m) => m.id !== mat.id));
      setToast(`"${mat.title}" deleted successfully.`);
    } catch (err) {
      setError("Could not delete material: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openDocumentViewer({ title, subtitle, url, filePath, fileName, fileType, bodyText = "" }) {
    const resolvedUrl = filePath
      ? await resolveStorageSignedUrl(supabase, filePath, url || "")
      : (url || "");
    const effectiveUrl = resolvedUrl || url || "";

    if (!effectiveUrl && !bodyText) {
      setError(
        filePath
          ? "The uploaded file could not be found in cloud storage (it may have been cleared). Please re-upload it or attach a Google Drive link."
          : "Could not generate a preview link for this document."
      );
      return;
    }

    setViewingDoc({
      title,
      subtitle,
      url: effectiveUrl,
      directDownloadUrl: filePath && resolvedUrl
        ? resolvedUrl
        : url
        ? (getDriveDownloadExportUrl(url) || url)
        : "",
      filePath: filePath || "",
      fileName: fileName || filePath || title || "",
      fileType: fileType || "",
      bodyText: bodyText || "",
    });
  }

  async function handleUpdateMaterial(materialId, form) {
    setBusy(true);
    setError("");
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description?.trim() || "",
        category: form.category || "Class Notes",
        course_id: form.courseId || null,
        drive_url: form.driveUrl?.trim() || null,
      };
      const { error: updErr } = await supabase.from("course_materials").update(payload).eq("id", materialId);
      if (updErr) throw updErr;

      setMaterials((prev) => prev.map((m) => (m.id === materialId ? { ...m, ...payload } : m)));
      setEditingMaterial(null);
      setToast("Material updated successfully.");
    } catch (err) {
      setError("Failed to update material: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenSubmissionFileDirect(sub) {
    const filePath = sub?.file_path;
    const linkUrl = sub?.submission_link || (sub?.submission_type === "Link" ? sub?.answer_text : "");
    if (!filePath && !linkUrl) return;
    setError("");
    try {
      let targetUrl = await resolveStorageSignedUrl(supabase, filePath, linkUrl, "assignment-files");
      if (!targetUrl && filePath && !filePath.startsWith("data:") && !/^https?:\/\//i.test(filePath)) {
        const { blob, errorMessage } = await downloadStorageBlob(supabase, filePath, "assignment-files");
        if (blob) {
          targetUrl = URL.createObjectURL(blob);
        } else if (errorMessage) {
          throw new Error(errorMessage);
        }
      }
      if (!targetUrl) throw new Error("Could not open this uploaded file.");
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError("Could not open file: " + (err?.message || "Unknown error"));
    }
  }

  async function handleDownloadSubmissionFile(filePath) {
    if (!filePath) return;
    setError("");
    try {
      await triggerDocumentDownload(
        supabase,
        filePath,
        getSubmissionFileName(filePath, "student-submission"),
        "",
        "assignment-files"
      );
    } catch (err) {
      setError("Could not open student submission file: " + err.message);
    }
  }

  async function handleDeleteStudentSubmissionFile(sub) {
    if (!sub?.file_path) return;
    if (!window.confirm("Delete this student's uploaded file? The file will be permanently removed from cloud storage.")) return;
    setBusy(true);
    setError("");
    try {
      try {
        await deleteStorageAttachment(supabase, sub.file_path, "assignment-files");
      } catch (stErr) {
        console.warn("Storage removal warning:", stErr);
      }
      const hasOtherContent = Boolean(sub.submission_link || (sub.answer_text && sub.answer_text.trim()));
      const updatePayload = {
        file_path: null,
        answer_text: hasOtherContent ? sub.answer_text : "(File removed by trainer)",
      };
      const { error: dbErr } = await supabase
        .from("assignment_submissions")
        .update(updatePayload)
        .eq("id", sub.id);

      if (dbErr) throw dbErr;

      setAssignmentSubmissions((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, ...updatePayload } : s))
      );
      setToast("Student uploaded file deleted manually.");
    } catch (err) {
      setError("Could not delete student file: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------
  // Actions: Tests & Quizzes
  // ----------------------------------------------------
  async function handleTrainerOpenQuizPreview(test, attemptOverride = null, studentOverride = null) {
    setError("");
    setBusy(true);
    try {
      const { data: qRows, error: qErr } = await supabase
        .from("assessment_questions")
        .select("id, assessment_id, external_id, prompt, options, correct_index, explanation, points, sort_order")
        .eq("assessment_id", test.id)
        .order("sort_order", { ascending: true });
      if (qErr) throw qErr;
      setPreviewingTrainerQuiz({
        test,
        questions: qRows ?? [],
        attempt: attemptOverride,
        student: studentOverride,
      });
    } catch (err) {
      setError(err.message || "Could not load quiz questions.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTest(e) {
    e.preventDefault();
    if (!testTitle.trim()) {
      setError("Test title is required.");
      return;
    }

    let validatedQuestions = [];
    if (testDeliveryType === "external") {
      if (!/^https?:\/\//i.test(testExternalUrl.trim())) {
        setError("External exam link must start with https:// or http://.");
        return;
      }
    } else {
      const check = validateAndNormalizeQuizJson(testRawJson);
      if (!check.valid) {
        setError(check.errors[0] || "Fix JSON validation errors before publishing.");
        return;
      }
      validatedQuestions = check.questions;
    }

    setBusy(true);
    setError("");

    try {
      const targetStudents = testTargetStudentIds.length > 0
        ? testTargetStudentIds
        : Array.from(myAssignedStudentIds);

      const isBuiltIn = testDeliveryType === "built_in";
      const totalPoints = isBuiltIn
        ? validatedQuestions.reduce((acc, q) => acc + (q.points || 1), 0)
        : Number(testTotalMarks) || 100;

      const { data: newTest, error: testErr } = await supabase
        .from("assessments")
        .insert({
          title: testTitle.trim(),
          description: testDescription.trim(),
          course_id: testCourseId || null,
          trainer_id: activeTrainerId,
          total_marks: totalPoints,
          duration_minutes: isBuiltIn
            ? Number(testProctorSettings.durationMinutes) || 30
            : Number(testDuration) || 60,
          external_url: isBuiltIn ? null : testExternalUrl.trim(),
          require_camera: isBuiltIn ? Boolean(testProctorSettings.requireCamera) : false,
          allow_camera_off: isBuiltIn
            ? Boolean(testProctorSettings.requireCamera && testProctorSettings.allowCameraOff)
            : false,
          track_tab_switches: isBuiltIn ? testProctorSettings.trackTabSwitches !== false : false,
          max_tab_switches: isBuiltIn ? Number(testProctorSettings.maxTabSwitches) || 3 : 3,
          passing_percentage: isBuiltIn ? Number(testProctorSettings.passingPercentage) || 50 : 50,
          show_marks: isBuiltIn ? Boolean(testProctorSettings.showMarks) : true,
          published: true,
          created_by: user.id,
        })
        .select()
        .single();

      if (testErr) throw testErr;

      if (isBuiltIn && newTest) {
        await syncAssessmentQuestions(supabase, newTest.id, validatedQuestions);
      }

      if (newTest && targetStudents.length > 0) {
        await supabase.from("assessment_recipients").insert(
          targetStudents.map((sid) => ({
            assessment_id: newTest.id,
            student_id: sid,
          }))
        );
      }

      setToast(`Test "${testTitle}" created and assigned to ${targetStudents.length} student(s)!`);
      setShowCreateTestModal(false);
      setTestTitle("");
      setTestDescription("");
      setTestCourseId("");
      setTestTotalMarks(100);
      setTestDuration(60);
      setTestExternalUrl("");
      setTestDeliveryType("built_in");
      setTestRawJson("");
      setTestTargetStudentIds([]);
      loadTrainerData(false);
    } catch (err) {
      setError(err.message || "Failed to create test.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateTrainerTest(testId, form) {
    setBusy(true);
    setError("");
    try {
      await updateAssessmentRecord(supabase, testId, form);

      if (Array.isArray(form.recipientIds)) {
        const myIds = Array.from(myAssignedStudentIds);
        if (myIds.length > 0) {
          await supabase
            .from("assessment_recipients")
            .delete()
            .eq("assessment_id", testId)
            .in("student_id", myIds);
        }
        if (form.recipientIds.length > 0) {
          const { error: recErr } = await supabase
            .from("assessment_recipients")
            .insert(
              form.recipientIds.map((sid) => ({
                assessment_id: testId,
                student_id: sid,
              }))
            );
          if (recErr) throw recErr;
        }
      }

      setToast(`Test "${form.title}" updated successfully!`);
      setEditingTrainerTest(null);
      await loadTrainerData(false);
    } catch (err) {
      setError(err.message || "Failed to update test.");
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTest(testId, skipConfirm = false) {
    if (!skipConfirm && !window.confirm("Delete this test? Any student attempts will also be removed.")) return;
    try {
      await supabase.from("assessments").delete().eq("id", testId);
      setAssessments((prev) => prev.filter((a) => a.id !== testId));
      setToast("Test deleted successfully.");
    } catch (err) {
      setError("Could not delete test: " + err.message);
    }
  }

  // ----------------------------------------------------
  // Actions: Syllabus Upload / Share
  // ----------------------------------------------------
  async function handleSaveSyllabus(e) {
    e.preventDefault();
    if (!syllabusTitle.trim()) {
      setError("Syllabus title is required.");
      return;
    }
    setBusy(true);
    setError("");

    try {
      let uploadedFilePath = null;
      let originalFileName = null;
      let fileSize = 0;
      let uploadedFileType = "application/pdf";

      if (syllabusFile) {
        const uploaded = await uploadDocumentAttachment(supabase, syllabusFile, "syllabus");
        uploadedFilePath = uploaded.filePath;
        originalFileName = uploaded.fileName;
        uploadedFileType = uploaded.fileType || syllabusFile.type || "application/pdf";
        fileSize = syllabusFile.size;
      }

      const { data: insertedMat, error: insertError } = await supabase.from("course_materials").insert({
        title: syllabusTitle.trim(),
        description: syllabusDescription.trim(),
        category: "Syllabus",
        course_id: syllabusCourseId || null,
        file_path: uploadedFilePath,
        file_name: originalFileName,
        file_size: fileSize,
        file_type: uploadedFileType,
        drive_url: syllabusDriveUrl.trim() || null,
        created_by: user.id,
      }).select().single();

      if (insertError) throw insertError;

      // Determine recipient students based on target mode
      let targetStudentIds = [];
      if (syllabusTargetMode === "course" && syllabusCourseId) {
        targetStudentIds = enrollments.filter((e) => e.course_id === syllabusCourseId).map((e) => e.student_id);
      } else if (syllabusTargetMode === "assigned") {
        targetStudentIds = Array.from(myAssignedStudentIds);
      } else if (syllabusTargetMode === "custom") {
        targetStudentIds = syllabusSelectedStudents;
      } else {
        if (syllabusCourseId) {
          targetStudentIds = enrollments.filter((e) => e.course_id === syllabusCourseId).map((e) => e.student_id);
        } else {
          targetStudentIds = Array.from(myAssignedStudentIds);
        }
      }

      if (targetStudentIds.length === 0 && myAssignedStudentIds.size > 0) {
        targetStudentIds = Array.from(myAssignedStudentIds);
      }

      if (insertedMat && targetStudentIds.length > 0) {
        const perms = targetStudentIds.map((sid) => ({ material_id: insertedMat.id, student_id: sid }));
        await supabase.from("material_recipients").insert(perms);
        setMaterialRecipients((prev) => [...prev, ...perms]);
      }

      // Optimistic local state update
      if (insertedMat) {
        setMaterials((prev) => [insertedMat, ...prev]);
      }

      setToast(`Syllabus added and shared with ${targetStudentIds.length} student(s)!`);
      setShowSyllabusModal(false);
      setSyllabusTitle("");
      setSyllabusDescription("");
      setSyllabusDriveUrl("");
      setSyllabusFile(null);
      setSyllabusSelectedStudents([]);
      loadTrainerData(false);
    } catch (err) {
      setError("Failed to save syllabus: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------
  // Actions: Tests & Assessments
  // ----------------------------------------------------
  async function handleAssignTest(assessmentId, targetStudentIds) {
    if (!targetStudentIds || targetStudentIds.length === 0) {
      setError("Please select at least one student to assign the test to.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const records = targetStudentIds.map((sid) => ({ assessment_id: assessmentId, student_id: sid }));

      // Optimistic update
      setAssessmentRecipients((prev) => {
        const existingSet = new Set(prev.map((r) => `${r.assessment_id}:${r.student_id}`));
        const toAdd = records.filter((r) => !existingSet.has(`${r.assessment_id}:${r.student_id}`));
        return [...prev, ...toAdd];
      });

      for (const rec of records) {
        await supabase.from("assessment_recipients").insert(rec).then(() => {});
      }

      setToast(`Test successfully assigned to ${targetStudentIds.length} student(s)!`);
      setShowAssignTestModal(false);
      setSelectedTestToAssign(null);
      setTestTargetStudentIds([]);
      loadTrainerData(false);
    } catch (err) {
      setError("Failed to assign test: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeTest(assessmentId, studentId) {
    try {
      setAssessmentRecipients((prev) =>
        prev.filter((r) => !(r.assessment_id === assessmentId && r.student_id === studentId))
      );
      await supabase
        .from("assessment_recipients")
        .delete()
        .eq("assessment_id", assessmentId)
        .eq("student_id", studentId);
      setToast("Test assignment revoked.");
      loadTrainerData(false);
    } catch (err) {
      setError("Could not revoke test: " + err.message);
    }
  }

  // ----------------------------------------------------
  // Actions: Materials & Drive
  // ----------------------------------------------------
  async function handleUploadMaterial(e) {
    e.preventDefault();
    if (!matTitle.trim()) {
      setError("Material title is required.");
      return;
    }
    setBusy(true);
    setError("");

    try {
      let uploadedFilePath = null;
      let originalFileName = null;
      let fileSize = 0;
      let uploadedFileType = "application/pdf";

      if (matSource === "upload") {
        if (!matFile) {
          setError("Please select a file to upload.");
          setBusy(false);
          return;
        }
        const uploaded = await uploadDocumentAttachment(supabase, matFile, "materials");
        uploadedFilePath = uploaded.filePath;
        originalFileName = uploaded.fileName;
        uploadedFileType = uploaded.fileType || matFile.type || "application/pdf";
        fileSize = matFile.size;
      } else {
        if (!matDriveUrl.trim()) {
          setError("Please enter a valid Google Drive link.");
          setBusy(false);
          return;
        }
      }

      const { data: insertedMat, error: insertError } = await supabase.from("course_materials").insert({
        title: matTitle.trim(),
        description: matDescription.trim(),
        category: matCategory,
        course_id: matCourseId || null,
        file_path: uploadedFilePath,
        file_name: originalFileName,
        file_size: fileSize,
        file_type: uploadedFileType,
        drive_url: matDriveUrl.trim() || null,
        created_by: user.id,
      }).select().single();

      if (insertError) throw insertError;

      // Assign to selected students if any
      if (insertedMat && matSelectedStudentIds.length > 0) {
        const perms = matSelectedStudentIds.map((sid) => ({ material_id: insertedMat.id, student_id: sid }));
        await supabase.from("material_recipients").insert(perms);
      }

      setToast(`Material "${matTitle}" added and assigned!`);
      setShowMaterialModal(false);
      setMatTitle("");
      setMatDescription("");
      setMatCategory("Class Notes");
      setMatDriveUrl("");
      setMatFile(null);
      setMatSelectedStudentIds([]);
      await loadTrainerData(false);
    } catch (err) {
      setError(err.message || "Failed to add material.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewDownloadRequest(requestId, status, studentName) {
    try {
      const targetReq = (downloadRequests || []).find((r) => r.id === requestId);
      const notes = `Status set to ${status} by trainer on ${new Date().toLocaleDateString()}`;
      let persistedRow = null;

      try {
        const { data: rpcRow, error: rpcErr } = await supabase.rpc("review_download_request", {
          p_request_id: requestId,
          p_status: status,
          p_notes: notes,
        });
        if (!rpcErr && rpcRow) {
          persistedRow = Array.isArray(rpcRow) ? rpcRow[0] : rpcRow;
        }
      } catch {}

      if (!persistedRow) {
        const { data: updatedRow, error: updateErr } = await supabase
          .from("download_requests")
          .update({
            status,
            reviewed_at: new Date().toISOString(),
            reviewed_by: user.id,
            admin_notes: notes,
          })
          .eq("id", requestId)
          .select()
          .maybeSingle();

        if (updateErr) throw updateErr;
        if (!updatedRow) {
          throw new Error("Could not update download request in database (permission denied or row not found).");
        }
      }

      if (targetReq?.student_id) {
        const mat = (materials || []).find((m) => m.id === targetReq.material_id);
        const linkedNote = targetReq.note_id ? (tasks || []).find((n) => n.id === targetReq.note_id) : null;
        const matTitle = mat?.title || linkedNote?.title || "Course Material";
        try {
          await supabase.from("student_notifications").insert({
            student_id: targetReq.student_id,
            title:
              status === "approved"
                ? "Download Access Approved"
                : status === "revoked"
                ? "Download Access Revoked"
                : "Download Request Declined",
            body:
              status === "approved"
                ? `Your download request for “${matTitle}” has been approved by your instructor! You can now download it directly from your Notes or Drive & Files.`
                : `Your download request for “${matTitle}” was ${status}.`,
          });
        } catch (notifErr) {
          console.warn("Notification insert warning:", notifErr);
        }
      }

      setToast(status === "approved" ? `Download approved for ${studentName}!` : `Request updated (${status}) for ${studentName}.`);
      await loadTrainerData(false);
    } catch (err) {
      setError("Failed to update request: " + err.message);
    }
  }

  // ----------------------------------------------------
  // Actions: Messages
  // ----------------------------------------------------
  async function handleSendMessage(e) {
    e.preventDefault();
    if (!chatMessageText.trim() || !selectedConversationId) return;

    setSendingMessage(true);
    try {
      const { data: sentMsg, error: sendError } = await supabase.from("messages").insert({
        conversation_id: selectedConversationId,
        sender_id: user.id,
        body: chatMessageText.trim(),
      }).select().single();

      if (sendError) throw sendError;
      if (sentMsg) {
        setMessages((prev) => (prev.some((m) => m.id === sentMsg.id) ? prev : [...prev, sentMsg]));
      }
      setChatMessageText("");
      setTimeout(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      }, 50);
    } catch (err) {
      setError("Failed to send message: " + err.message);
    } finally {
      setSendingMessage(false);
    }
  }

  async function handleStartNewConversation(e) {
    e.preventDefault();
    if (!newMsgStudentId || !newMsgSubject.trim()) {
      setError("Please select a student and enter a subject.");
      return;
    }

    setBusy(true);
    try {
      const { data: conv, error: convErr } = await supabase
        .from("conversations")
        .insert({
          student_id: newMsgStudentId,
          subject: newMsgSubject.trim(),
        })
        .select()
        .single();

      if (convErr) throw convErr;

      setConversations((prev) => [conv, ...prev]);
      setSelectedConversationId(conv.id);
      setShowNewMsgModal(false);
      setNewMsgSubject("");
      setNewMsgStudentId("");
      setActiveTab("Messages");
      setToast("Conversation thread started.");
    } catch (err) {
      setError("Failed to create conversation: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------
  // Render Tabs
  // ----------------------------------------------------

  function renderOverview() {
    const todayStr = localDate();
    const todayAttendanceCount = attendanceRecords.filter((r) => r.attendance_date === todayStr && myAssignedStudentIds.has(r.student_id)).length;
    const allMyAtt = attendanceRecords.filter((r) => myAssignedStudentIds.has(r.student_id));
    const attPresent = allMyAtt.filter((r) => normalizeAttendanceStatus(r) === "present").length;
    const attLate = allMyAtt.filter((r) => normalizeAttendanceStatus(r) === "late").length;
    const attWorkingDays = allMyAtt.filter((r) => {
      const s = normalizeAttendanceStatus(r);
      return s === "present" || s === "late" || s === "absent";
    }).length;
    const overallAttRate = computeCohortAttendanceRate(
      myAssignedStudents.map((s) => s.id),
      allMyAtt
    );

    const myNotes = tasks.filter((t) => (myAssignedStudentIds.has(t.student_id) || t.created_by === activeTrainerId) && isNoteRecord(t));
    const myTasks = tasks.filter((t) => (myAssignedStudentIds.has(t.student_id) || t.created_by === activeTrainerId) && isTaskRecord(t));
    const activeAssignments = myTrainerAssignments;
    const submissions = myTrainerSubmissions;
    const pendingGrading = submissions.filter((s) => s.grade === null || s.grade === undefined);
    const myAttempts = assessmentAttempts.filter((att) => myAssignedStudentIds.has(att.student_id));
    const pendingRequestsCount = downloadRequests.filter((r) => !r.request_hidden && r.status === "pending" && myAssignedStudentIds.has(r.student_id)).length;
    const overviewTimerSec = activeTodaySession
      ? computeTrainerSessionSeconds(activeTodaySession, nowTickMs)
      : todayTotalDurationSeconds;
    const overviewStatusMeta = activeTodaySession
      ? getTrainerSessionStatusMeta(activeTodaySession)
      : latestTodaySession
      ? getTrainerSessionStatusMeta(latestTodaySession)
      : null;

    return (
      <div className="trainer-overview-view">
        <FestivalBanner
          role="trainer"
          onOpenAttendance={() => setActiveTab("Attendance")}
        />
        {/* Welcome Banner */}
        <section
          className="card trainer-hero-banner"
          style={{
            background: "linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4338ca 100%)",
            color: "#ffffff",
            padding: "24px 28px",
            borderRadius: "14px",
            marginBottom: "24px",
            boxShadow: "0 10px 25px -5px rgba(49, 46, 129, 0.25)",
          }}
        >
          <div className="trainer-hero-inner" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "16px" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#a5b4fc", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
                <Sparkles size={16} /> LearnForge Trainer Workspace
              </div>
              <h1 style={{ fontSize: "24px", fontWeight: 800, margin: "0 0 6px", color: "#ffffff" }}>
                Welcome back, {activeTrainer?.full_name || "Trainer"}!
              </h1>
              <p style={{ margin: 0, color: "#c7d2fe", fontSize: "14px", maxWidth: "600px" }}>
                Manage attendance check-ins, create coursework assignments, post learning notes, and monitor student evaluations in real time.
              </p>
            </div>

            <div className="trainer-hero-actions" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                className="button primary trainer-hero-primary-btn"
                type="button"
                onClick={() => setActiveTab("Attendance")}
              >
                <CalendarCheck size={15} /> Take Attendance
              </button>
              <button
                className="button"
                style={{ background: "rgba(255, 255, 255, 0.15)", color: "#ffffff", border: "1px solid rgba(255, 255, 255, 0.25)" }}
                type="button"
                onClick={() => openCreateAssignmentModal(true)}
              >
                <BookOpen size={15} /> Create Assignment
              </button>
              <button
                className="button"
                style={{ background: "rgba(255, 255, 255, 0.15)", color: "#ffffff", border: "1px solid rgba(255, 255, 255, 0.25)" }}
                type="button"
                onClick={() => setActiveTab("Gradebook")}
              >
                <BarChart3 size={15} /> Gradebook
              </button>
              <button
                className="button"
                style={{ background: "rgba(255, 255, 255, 0.22)", color: "#ffffff", border: "1px solid rgba(255, 255, 255, 0.35)", fontWeight: 600 }}
                type="button"
                onClick={() => setActiveTab("My Profile")}
                title="Open My Profile, Daily Attendance, Password & Ratings"
              >
                <Star size={15} fill="#fbbf24" style={{ color: "#fbbf24" }} />
                My Profile &amp; Ratings ({myTrainerReviews.length > 0 ? `${myAvgRating}★` : "0"})
              </button>
              <button
                className="button"
                style={{ background: "rgba(255, 255, 255, 0.22)", color: "#ffffff", border: "1px solid rgba(255, 255, 255, 0.35)", fontWeight: 600 }}
                type="button"
                onClick={() => setEditingMyProfile(true)}
                title="Edit your trainer profile and shift timing"
              >
                <Pencil size={15} /> Edit Profile
              </button>
            </div>
          </div>

          {(activeTrainer?.id || !isAdminPreview) && (
            <div className="trainer-hero-session-bar">
              <div className="trainer-hero-session-info">
                <span className={`trainer-hero-session-dot ${activeTodaySession ? "is-on" : loggedInToday ? "is-done" : overviewStatusMeta?.isLeave ? "is-leave" : "is-off"}`} />
                <div className="trainer-hero-session-text">
                  <strong>
                    {activeTodaySession
                      ? `Logged in since ${formatClockTime(activeTodaySession.login_at)}`
                      : loggedInToday
                      ? "Today's session completed"
                      : overviewStatusMeta?.isLeave
                      ? `Marked as ${overviewStatusMeta.label} today`
                      : "Today's Attendance — Ready to Login"}
                  </strong>
                  <small>
                    {activeTodaySession
                      ? "Toggle the switch to log out when your shift ends."
                      : loggedInToday
                      ? "One login per day completed — next login opens tomorrow at 12:00 AM."
                      : new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" })}
                  </small>
                </div>
                <span className="trainer-hero-timer-pill" title="Today's logged duration">
                  <Clock3 size={13} />
                  <span>{formatDurationHms(overviewTimerSec)}</span>
                </span>
              </div>

              <div className="trainer-hero-session-controls">
                <TrainerSessionToggleButton
                  isLoggedIn={Boolean(activeTodaySession)}
                  isLoggedOutToday={loggedInToday}
                  isBusy={punchingSession}
                  onLogin={handleMarkTrainerLogin}
                  onLogout={handleMarkTrainerLogout}
                  trainerLabel={activeTrainer?.full_name || "trainer"}
                  loginTimeLabel={activeTodaySession?.login_at ? formatClockTime(activeTodaySession.login_at) : ""}
                />
                <button
                  type="button"
                  className="button compact trainer-hero-leave-btn"
                  disabled={savingLeave}
                  onClick={() => openLeaveModal(null)}
                  title="Mark Week Off or Leave"
                >
                  <CalendarClock size={13} />
                  <span>Week Off / Leave</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Metric Cards - Role Specific Summary */}
        <section className="metrics student-metrics grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4" style={{ marginBottom: "24px" }}>
          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => setActiveTab("Attendance")}>
            <div className="metric-top">
              <span>Class Attendance</span>
              <span className="metric-icon green"><CalendarCheck size={17} /></span>
            </div>
            <div className="metric-value">{overallAttRate}%</div>
            <div className="metric-foot">
              {todayAttendanceCount > 0
                ? `${todayAttendanceCount} check-in${todayAttendanceCount === 1 ? "" : "s"} today`
                : `${attPresent} present · ${attWorkingDays} working logs`}
            </div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => setActiveTab("Assignments")}>
            <div className="metric-top">
              <span>Active Assignments</span>
              <span className="metric-icon blue"><BookOpen size={17} /></span>
            </div>
            <div className="metric-value">{activeAssignments.length}</div>
            <div className="metric-foot">{pendingGrading.length} pending review</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => setActiveTab("Tests")}>
            <div className="metric-top">
              <span>Tests &amp; Evaluations</span>
              <span className="metric-icon purple"><ClipboardList size={17} /></span>
            </div>
            <div className="metric-value">{myTrainerAssessments.length}</div>
            <div className="metric-foot">{myAttempts.length} completed attempts</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => setActiveTab("Students")}>
            <div className="metric-top">
              <span>Assigned Students</span>
              <span className="metric-icon green"><Users size={17} /></span>
            </div>
            <div className="metric-value">{myAssignedStudents.length}</div>
            <div className="metric-foot">{myAssignedStudents.length === 1 ? "1 active mentee" : `${myAssignedStudents.length} active mentees`}</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => setActiveTab("Notes")}>
            <div className="metric-top">
              <span>Course Notes</span>
              <span className="metric-icon amber"><FileText size={17} /></span>
            </div>
            <div className="metric-value">{myNotes.length}</div>
            <div className="metric-foot">{myTasks.length} tasks · {myNotes.filter((t) => t.drive_url).length} Drive links</div>
            <KpiTimestampFooter />
          </article>
        </section>

        {/* Quick Trainer Actions Row + Active Courses & Subjects */}
        {(() => {
          const courseSearch = query.trim().toLowerCase();
          const filteredTrainerCourses = myTrainerCourses.filter((course) => {
            if (!courseSearch) return true;
            return `${course.code || ""} ${course.name || ""} ${course.department || ""} ${course.schedule || ""} ${course.room || ""}`
              .toLowerCase()
              .includes(courseSearch);
          });

          const quickActions = [
            {
              key: "attendance",
              tone: "indigo",
              title: "Take Attendance",
              subtitle: "Present, Late, Absent, or Holiday",
              icon: CalendarCheck,
              onClick: () => setActiveTab("Attendance"),
            },
            {
              key: "assignment",
              tone: "green",
              title: "New Assignment",
              subtitle: "Create coursework with marks",
              icon: BookOpen,
              onClick: () => openCreateAssignmentModal(true),
            },
            {
              key: "note",
              tone: "amber",
              title: "Add Course Note",
              subtitle: "Share notes & Drive links",
              icon: FileText,
              onClick: () => openTaskOrNoteForm("Notes"),
            },
            {
              key: "test",
              tone: "purple",
              title: "Create Test",
              subtitle: "Quizzes & evaluations",
              icon: ClipboardList,
              onClick: () => openCreateTestModal(true),
            },
          ];

          return (
            <div className="trainer-overview-stack">
              <article className="card panel trainer-quick-actions-panel">
                <div className="panel-heading" style={{ marginBottom: "14px" }}>
                  <div>
                    <h2>Quick Trainer Actions</h2>
                    <p>Common actions at a single tap</p>
                  </div>
                </div>

                <div className="trainer-quick-actions-grid">
                  {quickActions.map((action) => {
                    const ActionIcon = action.icon;
                    return (
                      <button
                        key={action.key}
                        className={`trainer-quick-action-tile tone-${action.tone}`}
                        type="button"
                        onClick={action.onClick}
                      >
                        <span className={`trainer-qa-icon tone-${action.tone}`}>
                          <ActionIcon size={18} />
                        </span>
                        <div className="trainer-qa-copy">
                          <strong>{action.title}</strong>
                          <span>{action.subtitle}</span>
                        </div>
                        <ArrowRight size={14} className="trainer-qa-arrow" />
                      </button>
                    );
                  })}
                </div>
              </article>

              <article className="card panel trainer-active-courses-panel">
                <div className="panel-heading" style={{ marginBottom: "14px" }}>
                  <div>
                    <h2>Active Courses &amp; Subjects</h2>
                    <p>Curriculums, syllabus readiness, and student counts</p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      className="button compact"
                      type="button"
                      onClick={() => setActiveTab("Courses")}
                    >
                      All Courses ({myTrainerCourses.length})
                    </button>
                    <button
                      className="button compact primary"
                      type="button"
                      onClick={() => {
                        setSyllabusCourseFilter("all");
                        setActiveTab("Syllabus");
                      }}
                    >
                      View Syllabi
                    </button>
                  </div>
                </div>

                <div className="trainer-course-list">
                  {filteredTrainerCourses.map((course) => {
                    const courseAssignedEnrolled = enrollments.filter(
                      (e) => e.course_id === course.id && myAssignedStudentIds.has(e.student_id)
                    ).length;
                    const courseTotalEnrolled = enrollments.filter((e) => e.course_id === course.id).length;
                    const enrolledCount = courseAssignedEnrolled || courseTotalEnrolled;
                    const courseSyllabiCount = materials.filter(
                      (m) => m.category === "Syllabus" && m.course_id === course.id
                    ).length;
                    const courseAssignmentsCount = myTrainerAssignments.filter(
                      (a) => a.course_id === course.id
                    ).length;

                    return (
                      <div
                        key={course.id}
                        className="trainer-course-row"
                        onClick={() => {
                          setSyllabusCourseFilter(course.id);
                          setSyllabusCourseId(course.id);
                          setActiveTab("Syllabus");
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSyllabusCourseFilter(course.id);
                            setSyllabusCourseId(course.id);
                            setActiveTab("Syllabus");
                          }
                        }}
                        title={`Open syllabus for ${course.name}`}
                      >
                        <div className="trainer-course-row-top">
                          <div className="trainer-course-badges">
                            {course.code && (
                              <span className="course-code-badge" style={{ fontSize: "11px" }}>{course.code}</span>
                            )}
                            {course.department && (
                              <span className="course-dept-badge" style={{ fontSize: "10.5px" }}>{course.department}</span>
                            )}
                          </div>
                          <div className="trainer-course-status-badges">
                            <span className={`trainer-syllabus-status-pill ${courseSyllabiCount > 0 ? "ready" : "missing"}`}>
                              <BookOpen size={11} />
                              <span>{courseSyllabiCount > 0 ? `${courseSyllabiCount} Syllabus` : "Needs Syllabus"}</span>
                            </span>
                            <span className="badge blue trainer-course-count-badge">
                              <Users size={11} /> {enrolledCount} Student{enrolledCount === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>

                        <div className="trainer-course-row-body">
                          <strong className="trainer-course-row-title">{course.name}</strong>
                          <span className="trainer-course-open-hint">
                            Open Syllabus <ArrowRight size={12} />
                          </span>
                        </div>

                        <div className="trainer-course-row-meta">
                          <span className="course-meta-chip">
                            <Clock3 size={12} /> {course.schedule || "Flexible schedule"}
                          </span>
                          <span className="course-meta-chip">
                            <MapPin size={12} /> {course.room ? `Room ${course.room}` : "Live / Hybrid"}
                          </span>
                          <span className="course-meta-chip">
                            <ClipboardList size={12} /> {courseAssignmentsCount} Assignment{courseAssignmentsCount === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {!myTrainerCourses.length && (
                    <div className="portal-empty compact">
                      <span>No courses assigned to you yet.</span>
                    </div>
                  )}
                  {myTrainerCourses.length > 0 && !filteredTrainerCourses.length && (
                    <div className="portal-empty compact">
                      <span>No active courses match &ldquo;{query.trim()}&rdquo;.</span>
                    </div>
                  )}
                </div>
              </article>
            </div>
          );
        })()}

        {/* Recent Submissions Section */}
        {submissions.length > 0 && (
          <section className="card panel" style={{ marginTop: "24px" }}>
            <div className="panel-heading">
              <div>
                <h2>Recent Student Submissions</h2>
                <p>Latest coursework submitted by your assigned students awaiting review or evaluation</p>
              </div>
              <button className="button compact" type="button" onClick={() => setActiveTab("Assignments")}>
                View All Assignments
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {submissions.slice(0, 5).map((sub) => {
                const student = studentsById[sub.student_id];
                const assignment = assignments.find((a) => a.id === sub.assignment_id);
                const isGraded = sub.grade !== null && sub.grade !== undefined;

                return (
                  <div
                    key={sub.id}
                    className="trainer-submission-item"
                    style={{
                      padding: "12px 16px",
                      background: "#f8fafc",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                      <div className="trainer-students-filter-row" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span className="badge green" style={{ fontSize: "11px", fontWeight: 700 }}>
                          {sub.submission_type || "File"}
                        </span>
                        <strong style={{ fontSize: "14px", color: "var(--ink)", overflowWrap: "anywhere" }}>
                          {assignment?.title || "Coursework Assignment"}
                        </strong>
                      </div>
                      <small style={{ color: "var(--muted)", display: "block", marginTop: "3px" }}>
                        By <strong>{student?.full_name || student?.email || "Student"}</strong> · Submitted {formatDateTime(sub.submitted_at, "Recently")}
                      </small>
                    </div>

                    <div className="trainer-submission-actions" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      {isGraded ? (
                        <span className="badge purple" style={{ fontWeight: 700 }}>
                          Score: {sub.grade} / {assignment?.total_marks || 100}
                        </span>
                      ) : (
                        <span className="badge amber" style={{ fontWeight: 700 }}>
                          Awaiting Grade
                        </span>
                      )}
                      <button
                        className="button primary compact"
                        type="button"
                        onClick={() => {
                          const targetAssignment = assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 };
                          const targetStudent = student || { id: sub.student_id, full_name: "Student", email: "" };
                          setEvaluatingSubmission({
                            assignment: targetAssignment,
                            student: targetStudent,
                            submission: sub,
                            course: assignment ? coursesById[assignment.course_id] : null,
                          });
                        }}
                      >
                        <Eye size={13} /> View &amp; Evaluate
                      </button>
                      {assignment && (
                        <button
                          className="button compact"
                          type="button"
                          onClick={() => {
                            setSelectedAssignmentForSubmissions(assignment);
                            const state = {};
                            submissions.filter((s) => s.assignment_id === assignment.id).forEach((s) => {
                              state[s.id] = { grade: s.grade ?? "", feedback: s.feedback ?? "" };
                            });
                            setGradingState(state);
                            setShowSubmissionsModal(true);
                          }}
                        >
                          All Submissions
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* My Assigned Students Section with Enrolled Courses */}
        {(() => {
          const filteredOverviewStudents = myAssignedStudents.filter((student) => {
            const q = (overviewStudentSearch || query || "").trim();
            if (!q) return true;
            const sCourses = getTrainerStudentEnrollments(student.id)
              .map((e) => coursesById[e.course_id]?.code + " " + (coursesById[e.course_id]?.name || ""))
              .join(" ");
            return matchesStudentQuery(student, q, "", [student.timing || "", sCourses]);
          });

          const partitionedOverview = partitionStudentsByCompletion(
            filteredOverviewStudents,
            (s) => getTrainerStudentEnrollments(s.id)
          );

          const renderOverviewStudentCard = (student) => {
            const studentEnrollments = getTrainerStudentEnrollments(student.id);
            const classComp = getStudentCompletionSummary(studentEnrollments, student);
            const studentCourses = studentEnrollments.map((e) => ({
              ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
              is_completed: Boolean(e.is_completed),
            }));

            const studentAtt = attendanceRecords.filter((r) => r.student_id === student.id);
            const totalPresent = studentAtt.filter((r) => normalizeAttendanceStatus(r) === "present").length;
            const totalAbsent = studentAtt.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
            const todayAtt = studentAtt.find((r) => r.attendance_date === todayStr);
            const todayWeekendOff = !todayAtt && isWeekendStudentOffDay(student, todayStr);
            const todayStatus = todayAtt
              ? normalizeAttendanceStatus(todayAtt)
              : todayWeekendOff
              ? "holiday"
              : "unmarked";

            const statusMeta =
              todayStatus === "present"
                ? { label: "Present", cardClass: "is-present", badgeClass: "trainer-status-pill present" }
                : todayStatus === "absent"
                ? { label: "Absent", cardClass: "is-absent", badgeClass: "trainer-status-pill absent" }
                : todayStatus === "late"
                ? { label: "Late", cardClass: "is-late", badgeClass: "trainer-status-pill late" }
                : todayStatus === "holiday"
                ? { label: todayWeekendOff ? "Holiday (Weekend)" : "Holiday", cardClass: "is-holiday", badgeClass: "trainer-status-pill holiday" }
                : { label: "Unmarked", cardClass: "is-unmarked", badgeClass: "trainer-status-pill unmarked" };

            return (
              <article
                key={student.id}
                className={`card trainer-ov-student-card ${statusMeta.cardClass}`}
              >
                {/* Card Top: Identity + Present/Absent Status Pill */}
                <div className="trainer-ov-student-head">
                  <div className="trainer-ov-student-id">
                    <span className={`student-avatar trainer-ov-avatar ${statusMeta.cardClass}`}>
                      {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                    </span>
                    <div className="trainer-ov-student-copy">
                      <strong className="trainer-ov-student-name">
                        {student.full_name || "Student"}
                      </strong>
                      <small className="trainer-ov-student-email" title={student.email}>
                        {student.email}
                      </small>
                    </div>
                  </div>

                  <span className={statusMeta.badgeClass} title={`Today's attendance: ${statusMeta.label}`}>
                    {todayStatus === "present" && <Check size={12} strokeWidth={3} />}
                    {todayStatus === "absent" && <X size={12} strokeWidth={3} />}
                    {todayStatus === "late" && <Clock3 size={12} />}
                    <span>{statusMeta.label}</span>
                  </span>
                </div>

                {/* Simple Timing, Attendance Totals & Course Codes */}
                <div className="trainer-ov-student-meta">
                  <span
                    className="trainer-ov-chip"
                    style={{
                      background: getStudentBatchType(student) === "weekend" ? "#fef3c7" : "#eef2ff",
                      color: getStudentBatchType(student) === "weekend" ? "#92400e" : "#3730a3",
                    }}
                  >
                    {getBatchScheduleLabel(student)}
                  </span>
                  <span className="trainer-ov-chip">
                    <Clock3 size={12} />
                    <span>{student.timing || "Standard"}</span>
                  </span>
                  <span className="trainer-att-pill present" title="Total Present sessions">
                    Present: {totalPresent}
                  </span>
                  <span className="trainer-att-pill absent" title="Total Absent sessions">
                    Absent: {totalAbsent}
                  </span>
                  {classComp.isAllCompleted && (
                    <span className="badge green" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                      <CheckCircle2 size={11} /> Classes Completed
                    </span>
                  )}
                  {classComp.isPartialCompleted && (
                    <span className="badge amber" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                      {classComp.completedCount}/{classComp.totalCount} Done
                    </span>
                  )}
                  {studentCourses.slice(0, 3).map((c) => (
                    <span
                      key={c.id}
                      className="course-code-badge"
                      style={{
                        fontSize: "10.5px",
                        padding: "2px 7px",
                        background: c.is_completed ? "#dcfce7" : undefined,
                        color: c.is_completed ? "#166534" : undefined,
                        borderColor: c.is_completed ? "#86efac" : undefined,
                      }}
                      title={`${c.code} · ${c.name}${c.is_completed ? " (Completed)" : ""}`}
                    >
                      {c.is_completed ? `✓ ${c.code}` : c.code}
                    </span>
                  ))}
                  {studentCourses.length > 3 && (
                    <span className="trainer-ov-chip">+{studentCourses.length - 3} more</span>
                  )}
                </div>

                {/* Clean Responsive Actions */}
                <div className="trainer-ov-student-actions">
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => setSelectedStudentDetail(student)}
                    title="View Student Profile"
                  >
                    <Eye size={13} /> Profile
                  </button>
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => {
                      setNewMsgStudentId(student.id);
                      setShowNewMsgModal(true);
                      setActiveTab("Messages");
                    }}
                    title="Message Student"
                  >
                    <Mail size={13} /> Message
                  </button>
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => {
                      setTaskSelectedStudents([student.id]);
                      setTaskCategory("Task");
                      setShowTaskForm(true);
                      setActiveTab("Tasks");
                    }}
                    title={`Assign task individually to ${student.full_name || "student"}`}
                  >
                    <CheckCircle2 size={13} /> Assign Task
                  </button>
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => {
                      setTestTargetStudentIds([student.id]);
                      setShowAssignTestModal(true);
                      setActiveTab("Tests");
                    }}
                  >
                    <ClipboardList size={13} /> Assign Test
                  </button>
                  <button
                    className="button compact"
                    type="button"
                    disabled={enrollBusy}
                    style={{
                      background: classComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                      color: "#166534",
                      borderColor: classComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                    }}
                    onClick={() => handleToggleClassCompletion(student, !classComp.isAllCompleted)}
                    title={
                      classComp.isAllCompleted
                        ? "Classes marked completed. Click to mark active again."
                        : "Mark classes as completed for this student"
                    }
                  >
                    <CheckCircle2 size={13} /> {classComp.isAllCompleted ? "Completed ✓" : "Complete Classes"}
                  </button>
                </div>
              </article>
            );
          };

          const overviewGroups = [
            { key: "current", title: "Current Students", tone: "blue", items: partitionedOverview.current },
            { key: "remaining", title: "Remaining Students", tone: "amber", items: partitionedOverview.remaining },
            { key: "completed", title: "Completed Students", tone: "green", items: partitionedOverview.completed },
          ].filter((g) => g.items.length > 0);

          return (
            <section className="card panel trainer-assigned-students-panel" style={{ marginTop: "24px" }}>
              <div className="panel-heading trainer-assigned-students-heading">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <h2>My Assigned Students</h2>
                    <span className="badge green" style={{ fontWeight: 700 }}>
                      {partitionedOverview.current.length} Current
                    </span>
                    {partitionedOverview.completed.length > 0 && (
                      <span className="badge blue" style={{ fontWeight: 700 }}>
                        {partitionedOverview.completed.length} Completed
                      </span>
                    )}
                  </div>
                  <p>Current active students shown first, followed by remaining and completed students.</p>
                </div>
                <div className="trainer-assigned-students-tools">
                  <label className="search-box trainer-overview-search">
                    <Search size={14} />
                    <input
                      type="search"
                      placeholder="Search students or courses…"
                      value={overviewStudentSearch}
                      onChange={(e) => setOverviewStudentSearch(e.target.value)}
                    />
                  </label>
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => {
                      setStudentScopeFilter("assigned");
                      setActiveTab("Students");
                    }}
                  >
                    <Users size={14} /> Full Student Directory
                  </button>
                </div>
              </div>

              {!myAssignedStudents.length ? (
                <div className="trainer-overview-students-grid">
                  <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
                    <Users size={24} />
                    <strong>No students currently assigned to you</strong>
                    <span>Contact your LearnForge administrator to assign students to your trainer profile.</span>
                  </div>
                </div>
              ) : !filteredOverviewStudents.length ? (
                <div className="trainer-overview-students-grid">
                  <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
                    <Users size={24} />
                    <strong>No students match your search</strong>
                    <span>Try clearing the search query above.</span>
                  </div>
                </div>
              ) : (
                <div className="student-section-stack">
                  {overviewGroups.map((group) => (
                    <div key={group.key} className="student-section-group">
                      <div className="student-section-header">
                        <span className={`student-section-pill tone-${group.tone}`}>
                          {group.title} ({group.items.length})
                        </span>
                      </div>
                      <div className="trainer-overview-students-grid">
                        {group.items.map(renderOverviewStudentCard)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })()}
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 2: Attendance Marking
  // ----------------------------------------------------
  function renderAttendance() {
    const allActiveAssignedCount = myAssignedStudents.filter(
      (s) => !isTrainerAttendanceLocked(s.id) && isScheduledAttendanceDay(s, attendanceDate)
    ).length;
    const nonCompletedStudents = attendanceStudents.filter((s) => !isTrainerAttendanceLocked(s.id));
    const scheduledAttendanceStudents = nonCompletedStudents.filter((s) => isScheduledAttendanceDay(s, attendanceDate));
    const weekendHolidayStudents = nonCompletedStudents.filter((s) => isWeekendStudentOffDay(s, attendanceDate));
    const activeAttendanceStudents = [...scheduledAttendanceStudents, ...weekendHolidayStudents];
    const offDayBatchCount = nonCompletedStudents.length - activeAttendanceStudents.length;
    const dow = getDayOfWeekFromIso(attendanceDate);
    const dayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dow] || "";
    const presentCount = activeAttendanceStudents.filter((s) => (attendanceState[s.id]?.status || "").toLowerCase() === "present").length;
    const lateCount = activeAttendanceStudents.filter((s) => (attendanceState[s.id]?.status || "").toLowerCase() === "late").length;
    const absentCount = activeAttendanceStudents.filter((s) => (attendanceState[s.id]?.status || "").toLowerCase() === "absent").length;
    const holidayCount = activeAttendanceStudents.filter((s) => (attendanceState[s.id]?.status || "").toLowerCase() === "holiday").length;
    const unmarkedCount = activeAttendanceStudents.length - (presentCount + lateCount + absentCount + holidayCount);
    const visibleAttendanceStudents = activeAttendanceStudents.filter((s) => {
      const st = (attendanceState[s.id]?.status || "").toLowerCase();
      if (attendanceStatusFilter === "all") return true;
      if (attendanceStatusFilter === "pending") return !st;
      return st === attendanceStatusFilter;
    });

    function handleExportAttendanceCsv() {
      if (!visibleAttendanceStudents.length) {
        setToast("No students in this attendance view to export.");
        return;
      }
      const header = ["Date", "Student ID", "Student Name", "Email", "Schedule", "Status", "Note"];
      const rows = visibleAttendanceStudents.map((s) => [
        attendanceDate,
        formatStudentCode(s),
        s.full_name || "Student",
        s.email || "",
        getBatchScheduleLabel(s),
        attendanceState[s.id]?.status || "Pending",
        attendanceState[s.id]?.note || "",
      ]);
      downloadCsv(`trainer-attendance-${attendanceDate}.csv`, [header, ...rows]);
      setToast(`Exported ${rows.length} attendance row(s) to CSV.`);
    }

    return (
      <div className="trainer-attendance-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Class Operations</div>
            <h1>Student Attendance</h1>
            <p>Mark daily attendance for active scheduled students (Weekday batch: Mon–Sat · Weekend batch: Sat &amp; Sun · completed students hidden).</p>
          </div>
          <div className="heading-actions flex flex-wrap gap-2">
            <button
              className="button"
              type="button"
              onClick={handleExportAttendanceCsv}
              title="Export filtered attendance list as CSV"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              className="button primary"
              type="button"
              disabled={savingAttendance || activeAttendanceStudents.length === 0}
              onClick={handleSaveAttendance}
            >
              <Check size={15} /> {savingAttendance ? "Saving..." : "Save Attendance"}
            </button>
          </div>
        </div>

        {/* Toolbar & Filter Bar */}
        <div className="card trainer-att-toolbar-card">
          <div className="trainer-att-toolbar">
            <div className="trainer-att-filters">
              {/* Scope Badge: Scheduled Active Assigned Students Only */}
              <div className="trainer-scope-pill trainer-att-scope-pill">
                <Users size={14} /> Scheduled{dayName ? ` (${dayName})` : ""}: {allActiveAssignedCount}
              </div>

              <label className="form-field trainer-att-field trainer-att-field-search">
                <span>Search Student</span>
                <div className="search-box trainer-att-search-box">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search student, email, or course…"
                    value={attendanceSearch}
                    onChange={(e) => setAttendanceSearch(e.target.value)}
                  />
                </div>
              </label>

              <label className="form-field trainer-att-field trainer-att-field-date">
                <span>Attendance Date</span>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="trainer-att-control"
                />
              </label>

              <label className="form-field trainer-att-field trainer-att-field-course">
                <span>Course / Subject</span>
                <select
                  value={attendanceCourseId}
                  onChange={(e) => setAttendanceCourseId(e.target.value)}
                  className="trainer-att-control"
                >
                  <option value="all">
                    All Scheduled Students ({allActiveAssignedCount})
                  </option>
                  {myTrainerCourses.map((c) => {
                    const activeInCourse = myAssignedStudents.filter(
                      (s) =>
                        enrollments.some((e) => e.student_id === s.id && e.course_id === c.id && !e.is_completed) &&
                        !studentsById[s.id]?.classes_completed &&
                        isScheduledAttendanceDay(s, attendanceDate)
                    ).length;
                    return (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name} ({activeInCourse} scheduled)
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            <div className="trainer-att-bulk-actions">
              <button
                className="button compact trainer-att-bulk-present"
                type="button"
                disabled={activeAttendanceStudents.length === 0}
                onClick={() => markAllAttendance("Present")}
                title="Mark all active students present"
              >
                <Check size={13} /> Mark All Present
              </button>
              <button
                className="button compact trainer-att-bulk-holiday"
                type="button"
                disabled={activeAttendanceStudents.length === 0}
                onClick={() => markAllAttendance("Holiday")}
                title="Mark all active students holiday"
              >
                <Sparkles size={13} /> Mark All Holiday
              </button>
              <button
                className="button compact"
                type="button"
                disabled={activeAttendanceStudents.length === 0}
                onClick={() => markAllAttendance(null)}
                title="Clear marks for active students"
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Clickable Filter Pills & Live Counts */}
          <div className="trainer-att-counts" role="group" aria-label="Filter students by attendance status">
            {[
              { key: "all", label: `All (${activeAttendanceStudents.length})`, dot: "bg-indigo-500" },
              { key: "present", label: `Present (${presentCount})`, dot: "bg-emerald-500" },
              { key: "absent", label: `Absent (${absentCount})`, dot: "bg-rose-500" },
              { key: "pending", label: `Pending (${unmarkedCount})`, dot: "bg-amber-500" },
              { key: "late", label: `Late (${lateCount})`, dot: "bg-amber-400" },
            ].map((pill) => {
              const active = attendanceStatusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setAttendanceStatusFilter(pill.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-xs hover:bg-indigo-700"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-950/60"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : pill.dot}`} aria-hidden="true" />
                  <span>{pill.label}</span>
                </button>
              );
            })}
            <span className="badge purple trainer-att-holiday-badge"><i aria-hidden="true" />Holiday: {holidayCount}</span>
            {offDayBatchCount > 0 && (
              <span className="badge gray">
                Off-Day Batch ({dayName || "Today"}): {offDayBatchCount}
              </span>
            )}
          </div>
        </div>

        {/* Student Attendance List */}
        <div className="card trainer-att-list-card">
          <div className="attendance-student-table-wrap table-scroll trainer-desktop-table">
            <table className="admin-table trainer-att-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Timing / Enrolled Courses</th>
                  <th className="is-center">Attendance Status</th>
                  <th>Note (Optional)</th>
                </tr>
              </thead>
              <tbody>
                {visibleAttendanceStudents.map((student) => {
                  const status = attendanceState[student.id]?.status || null;
                  const note = attendanceState[student.id]?.note || "";
                  const relevantEnrollments = getAttendanceEnrollmentsForStudent(student.id);
                  const isLockedCompleted = getStudentCompletionSummary(relevantEnrollments, student).isAllCompleted;
                  const isWeekendHolidayOff = !isLockedCompleted && isWeekendStudentOffDay(student, attendanceDate);
                  const isWeekendBatch = getStudentBatchType(student) === "weekend";
                  const studentCourses = relevantEnrollments.map((e) => ({
                    ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
                    is_completed: Boolean(e.is_completed),
                  }));

                  return (
                    <tr key={student.id} className={`trainer-att-row ${isLockedCompleted ? "is-locked" : ""}`}>
                      <td>
                        <div className="trainer-att-student-cell">
                          <span className="student-avatar trainer-att-avatar">
                            {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                          </span>
                          <div className="trainer-att-student-copy">
                            <div className="trainer-att-student-name-row">
                              <strong>{student.full_name || "Student"}</strong>
                              {isLockedCompleted ? (
                                <span className="badge green trainer-att-mini-badge">
                                  <CheckCircle2 size={10} /> Class Completed
                                </span>
                              ) : myAssignedStudentIds.has(student.id) ? (
                                <span className="badge green trainer-att-mini-badge">
                                  Assigned to You
                                </span>
                              ) : null}
                            </div>
                            <small>{student.email}</small>
                          </div>
                        </div>
                      </td>

                      <td className="trainer-att-timing-cell">
                        <div className="trainer-att-timing-row">
                          <span>{student.timing || "Standard timing"}</span>
                          <span className={`badge trainer-att-batch-pill ${isWeekendBatch ? "is-weekend" : "is-weekday"}`}>
                            {getBatchScheduleLabel(student)}
                          </span>
                        </div>
                        <div className="trainer-att-course-row">
                          {studentCourses.map((c) => (
                            <span
                              key={c.id}
                              className={`badge trainer-att-course-badge ${c.is_completed ? "green" : "blue"}`}
                              title={`${c.code} · ${c.name}${c.is_completed ? " (Completed)" : ""}`}
                            >
                              {c.is_completed ? `✓ ${c.code}` : c.code}
                            </span>
                          ))}
                          {!studentCourses.length && (
                            <span className="trainer-att-no-courses">No enrolled courses</span>
                          )}
                        </div>
                      </td>

                      <td className="is-center">
                        {isLockedCompleted ? (
                          renderLockedAttendancePill(status)
                        ) : (() => {
                          const isPresent = !isWeekendHolidayOff && (status || "").toLowerCase() === "present";
                          const isLate = !isWeekendHolidayOff && (status || "").toLowerCase() === "late";
                          const isAbsent = !isWeekendHolidayOff && (status || "").toLowerCase() === "absent";
                          const isHoliday = isWeekendHolidayOff || (status || "").toLowerCase() === "holiday";
                          return (
                            <div className="trainer-att-seg-wrap">
                              <div className="trainer-att-seg">
                                <button
                                  type="button"
                                  disabled={isWeekendHolidayOff}
                                  className={`button compact trainer-att-seg-btn ${isPresent ? "is-active is-present" : ""}`}
                                  onClick={() => setStudentAttendance(student.id, "Present")}
                                >
                                  Present
                                </button>

                                <button
                                  type="button"
                                  disabled={isWeekendHolidayOff}
                                  className={`button compact trainer-att-seg-btn ${isLate ? "is-active is-late" : ""}`}
                                  onClick={() => setStudentAttendance(student.id, "Late")}
                                >
                                  Late
                                </button>

                                <button
                                  type="button"
                                  disabled={isWeekendHolidayOff}
                                  className={`button compact trainer-att-seg-btn ${isAbsent ? "is-active is-absent" : ""}`}
                                  onClick={() => setStudentAttendance(student.id, "Absent")}
                                >
                                  Absent
                                </button>

                                <button
                                  type="button"
                                  className={`button compact trainer-att-seg-btn ${isHoliday ? "is-active is-holiday" : ""}`}
                                  onClick={() => setStudentAttendance(student.id, "Holiday")}
                                >
                                  Holiday
                                </button>
                              </div>
                              {isWeekendHolidayOff && (
                                <small className="trainer-att-weekend-note">
                                  Holiday due to Weekend (Sat–Sun Batch)
                                </small>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td>
                        <input
                          type="text"
                          disabled={isLockedCompleted}
                          placeholder={isLockedCompleted ? "Class completed — attendance disabled" : "e.g. Left 15m early, medical excuse"}
                          value={note}
                          onChange={(e) =>
                            setAttendanceState((prev) => ({
                              ...prev,
                              [student.id]: {
                                ...(prev[student.id] || {}),
                                note: e.target.value,
                              },
                            }))
                          }
                          className={`trainer-att-note-input ${isLockedCompleted ? "is-locked" : ""}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!visibleAttendanceStudents.length && (
              <div className="card portal-empty">
                <Users size={22} />
                <strong>No active students match this filter</strong>
                <span>Try switching the status pill above or clearing your search.</span>
              </div>
            )}
          </div>

          {/* Mobile Card Layout for Attendance Marking (<= 768px) */}
          <div className="trainer-mobile-list trainer-att-mobile-list">
            {visibleAttendanceStudents.map((student) => {
              const status = attendanceState[student.id]?.status || null;
              const note = attendanceState[student.id]?.note || "";
              const relevantEnrollments = getAttendanceEnrollmentsForStudent(student.id);
              const isLockedCompleted = getStudentCompletionSummary(relevantEnrollments, student).isAllCompleted;
              const isWeekendHolidayOff = !isLockedCompleted && isWeekendStudentOffDay(student, attendanceDate);
              const isWeekendBatch = getStudentBatchType(student) === "weekend";
              const studentCourses = relevantEnrollments.map((e) => ({
                ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
                is_completed: Boolean(e.is_completed),
              }));
              const lowerStatus = (status || "").toLowerCase();
              const isPresent = !isWeekendHolidayOff && lowerStatus === "present";
              const isLate = !isWeekendHolidayOff && lowerStatus === "late";
              const isAbsent = !isWeekendHolidayOff && lowerStatus === "absent";
              const isHoliday = isWeekendHolidayOff || lowerStatus === "holiday";

              return (
                <article
                  key={`mob-att-${student.id}`}
                  className={`trainer-mobile-card trainer-att-mobile-card ${isLockedCompleted ? "is-locked" : ""}`}
                >
                  <div className="trainer-mobile-card-head">
                    <div className="trainer-att-mobile-student">
                      <span className="student-avatar trainer-att-avatar-mobile">
                        {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                      </span>
                      <div className="trainer-att-student-copy">
                        <div className="trainer-att-student-name-row">
                          <strong>{student.full_name || "Student"}</strong>
                          {isLockedCompleted ? (
                            <span className="badge green trainer-att-mini-badge">
                              <CheckCircle2 size={10} /> Class Completed
                            </span>
                          ) : myAssignedStudentIds.has(student.id) ? (
                            <span className="badge green trainer-att-mini-badge">Assigned</span>
                          ) : null}
                        </div>
                        <small>{student.email}</small>
                      </div>
                    </div>
                  </div>

                  <div className="trainer-att-mobile-chips">
                    <span className="student-timing-chip">
                      <Clock3 size={12} /> {student.timing || "Standard timing"}
                    </span>
                    <span className={`badge trainer-att-batch-pill ${isWeekendBatch ? "is-weekend" : "is-weekday"}`}>
                      {getBatchScheduleLabel(student)}
                    </span>
                    {studentCourses.map((c) => (
                      <span
                        key={c.id}
                        className={`badge trainer-att-course-badge ${c.is_completed ? "green" : "blue"}`}
                      >
                        {c.is_completed ? `✓ ${c.code}` : c.code}
                      </span>
                    ))}
                  </div>

                  {isLockedCompleted ? (
                    renderLockedAttendancePill(status)
                  ) : (
                    <div className="trainer-att-status-grid">
                      <button
                        type="button"
                        disabled={isWeekendHolidayOff}
                        className={`button compact trainer-att-status-btn ${isPresent ? "is-active is-present" : ""}`}
                        onClick={() => setStudentAttendance(student.id, "Present")}
                      >
                        Present
                      </button>
                      <button
                        type="button"
                        disabled={isWeekendHolidayOff}
                        className={`button compact trainer-att-status-btn ${isLate ? "is-active is-late" : ""}`}
                        onClick={() => setStudentAttendance(student.id, "Late")}
                      >
                        Late
                      </button>
                      <button
                        type="button"
                        disabled={isWeekendHolidayOff}
                        className={`button compact trainer-att-status-btn ${isAbsent ? "is-active is-absent" : ""}`}
                        onClick={() => setStudentAttendance(student.id, "Absent")}
                      >
                        Absent
                      </button>
                      <button
                        type="button"
                        className={`button compact trainer-att-status-btn ${isHoliday ? "is-active is-holiday" : ""}`}
                        onClick={() => setStudentAttendance(student.id, "Holiday")}
                      >
                        Holiday
                      </button>
                    </div>
                  )}
                  {isWeekendHolidayOff && (
                    <small className="trainer-att-weekend-note">
                      Holiday due to Weekend (Sat–Sun Batch)
                    </small>
                  )}

                  <input
                    type="text"
                    disabled={isLockedCompleted}
                    placeholder={isLockedCompleted ? "Class completed — attendance disabled" : "Optional note (e.g. Left 15m early)"}
                    value={note}
                    onChange={(e) =>
                      setAttendanceState((prev) => ({
                        ...prev,
                        [student.id]: {
                          ...(prev[student.id] || {}),
                          note: e.target.value,
                        },
                      }))
                    }
                    className={`trainer-att-note-input is-mobile ${isLockedCompleted ? "is-locked" : ""}`}
                  />
                </article>
              );
            })}
            {!visibleAttendanceStudents.length && (
              <div className="card portal-empty">
                <Users size={22} />
                <strong>No active students in attendance</strong>
                <span>All matching students are either unassigned or have already completed their classes.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // ----------------------------------------------------
  // Tab: Notes Session & Tasks Session
  // ----------------------------------------------------
  function renderNotesOrTasksView(mode) {
    const isNotesMode = mode === "notes";
    const categoryOptions = isNotesMode ? NOTE_CATEGORY_OPTIONS : TASK_CATEGORY_OPTIONS;
    const sessionTasks = tasks.filter((t) => {
      const isAssigned = myAssignedStudentIds.has(t.student_id) || t.created_by === activeTrainerId;
      if (!isAssigned) return false;
      return isNotesMode ? isNoteRecord(t) : isTaskRecord(t);
    });

    const filteredSessionRows = sessionTasks.filter((t) => {
      if (taskStudentFilter !== "all" && t.student_id !== taskStudentFilter) return false;
      if (taskCategoryFilter !== "all" && t.category !== taskCategoryFilter) return false;
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const student = studentsById[t.student_id];
      const course = coursesById[t.course_id];
      return (
        t.title?.toLowerCase().includes(q) ||
        t.body?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q) ||
        student?.full_name?.toLowerCase().includes(q) ||
        student?.email?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q)
      );
    });

    // Group identical tasks/notes assigned across multiple students into ONE single card
    const recordGroups = groupTaskRecords(filteredSessionRows);

    const visibleGroups = !isNotesMode
      ? recordGroups.filter((g) => {
          if (taskStatusFilter === "assigned") return !g.allCompleted;
          if (taskStatusFilter === "completed") return g.allCompleted;
          return true;
        })
      : recordGroups;

    const displayedGroups = filterItemsByCourseSelection(
      visibleGroups,
      courseDrilldownId,
      (g) => g.primary?.course_id || null
    );

    const mySessionCount = displayedGroups.length;

    return (
      <div className="trainer-tasks-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">{isNotesMode ? "Learning Materials & Guides" : "Practice & Milestones"}</div>
            <h1>{isNotesMode ? "Notes" : "Tasks"}</h1>
            <p>
              {isNotesMode
                ? "Publish formatted study notes, lecture summaries, and Google Drive resources for your assigned students."
                : "Assign tasks, homework, lab exercises, and track completion across your assigned students."}
            </p>
          </div>
          <div className="heading-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => {
                if (!showTaskForm && courseDrilldownId && courseDrilldownId !== "__general__" && courseDrilldownId !== "__all__") {
                  setTaskCourseId(courseDrilldownId);
                }
                setShowTaskForm((prev) => !prev);
              }}
            >
              <Plus size={15} /> {showTaskForm ? "Close Form" : (isNotesMode ? "Add Note" : "Assign Task")}
            </button>
          </div>
        </div>

        <CourseDrilldownShell
          moduleKey={isNotesMode ? "notes" : "tasks"}
          courses={myTrainerCourses}
          fallbackCourses={courses}
          items={visibleGroups}
          getCourseId={(g) => g.primary?.course_id || null}
          getItemDone={isNotesMode ? null : (g) => Boolean(g.allCompleted)}
          selectedCourseId={courseDrilldownId}
          onSelectCourse={setCourseDrilldownId}
          searchQuery={query}
          onLinkUnlinkedToCourse={(targetCourseId, unlinkedGroups) =>
            handleLinkUnlinkedToCourse("student_notes", targetCourseId, unlinkedGroups, isNotesMode ? "note" : "task")
          }
        >

        {/* Toolbar & Student/Category Filters */}
        <div className="trainer-filter-bar" style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginBottom: "16px" }}>
          <div className="trainer-scope-pill" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "rgba(22, 163, 74, 0.1)", color: "#15803d", padding: "6px 14px", borderRadius: "8px", fontWeight: 700, fontSize: "12.5px" }}>
            <Users size={14} /> My Assigned Students ({mySessionCount} {isNotesMode ? "notes" : "tasks"})
          </div>

          <label className="trainer-filter-control" style={{ display: "inline-flex", alignItems: "center", gap: "6px", margin: 0 }}>
            <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>Student:</span>
            <select
              value={taskStudentFilter}
              onChange={(e) => setTaskStudentFilter(e.target.value)}
              style={{ height: "34px", fontSize: "12px", padding: "0 8px", borderRadius: "6px", border: "1px solid var(--line)", background: "#fff" }}
            >
              <option value="all">All Assigned Students ({myAssignedStudents.length})</option>
              {myAssignedStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name || s.email}
                </option>
              ))}
            </select>
          </label>

          <label className="trainer-filter-control" style={{ display: "inline-flex", alignItems: "center", gap: "6px", margin: 0 }}>
            <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>Category:</span>
            <select
              value={taskCategoryFilter}
              onChange={(e) => setTaskCategoryFilter(e.target.value)}
              style={{ height: "34px", fontSize: "12px", padding: "0 8px", borderRadius: "6px", border: "1px solid var(--line)", background: "#fff" }}
            >
              <option value="all">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
              {isNotesMode && <option value="Other">Other</option>}
            </select>
          </label>
        </div>

        {/* Create Note / Task Form */}
        {showTaskForm && (
          <form className="card admin-create-form" onSubmit={handleCreateTask} style={{ marginBottom: "24px" }}>
            <div className="panel-heading">
              <div>
                <h2>{isNotesMode ? "Create & Share Note" : "Assign Task to Students"}</h2>
                <p>
                  {isNotesMode
                    ? "Create study notes or attach Drive material and share it separately with selected students."
                    : "Create one task card and assign it to one or multiple selected students at once."}
                </p>
              </div>
            </div>

            {/* Individual Student Pre-selection Notice */}
            {taskSelectedStudents.length === 1 && (
              <div style={{ padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <CheckCircle2 size={16} style={{ color: "#16a34a" }} />
                  <span style={{ fontSize: "13px", color: "#166534" }}>
                    {isNotesMode ? "Sharing note" : "Assigning task"} individually to: <strong>{studentsById[taskSelectedStudents[0]]?.full_name || studentsById[taskSelectedStudents[0]]?.email || "Student"}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="button compact"
                  style={{ fontSize: "11.5px", padding: "2px 8px" }}
                  onClick={() => setTaskSelectedStudents([])}
                >
                  Change / Select Multiple
                </button>
              </div>
            )}

            <div className="form-grid-2">
              <label className="form-field">
                <span>{isNotesMode ? "Note Title *" : "Task Title *"}</span>
                <input
                  required
                  placeholder={isNotesMode ? "e.g. React Hooks Deep-Dive, SAP Configuration Notes" : "e.g. Week 4 Coding Challenge, Build REST API"}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span>Linked Course (Optional)</span>
                <select
                  value={taskCourseId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setTaskCourseId(cid);
                    if (cid) {
                      const enrolled = enrollments
                        .filter((en) => en.course_id === cid && myAssignedStudentIds.has(en.student_id))
                        .map((en) => en.student_id);
                      setTaskSelectedStudents(enrolled);
                    }
                  }}
                >
                  <option value="">General / All Subjects</option>
                  {myTrainerCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.code}] {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={isNotesMode ? "" : "form-grid-2"} style={{ marginTop: "12px" }}>
              <label className="form-field">
                <span>{isNotesMode ? "Note Category" : "Task Category"}</span>
                <select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}>
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  {isNotesMode && <option value="Other">Other</option>}
                </select>
              </label>

              {!isNotesMode && (
                <label className="form-field">
                  <span>Deadline / Due Date (Optional)</span>
                  <input
                    type="datetime-local"
                    value={taskDueAt}
                    onChange={(e) => setTaskDueAt(e.target.value)}
                  />
                </label>
              )}
            </div>

            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Google Drive Resource Link (Optional)</span>
              <input
                type="url"
                placeholder="https://drive.google.com/file/d/... or Google Drive folder"
                value={noteDriveUrl}
                onChange={(e) => setNoteDriveUrl(e.target.value)}
              />
              <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                Add direct Google Drive resource links. Students will have integrated preview and direct open access.
              </small>
            </label>

            {/* Student Selection Checkboxes (Only Assigned Students) */}
            <div style={{ marginTop: "14px", padding: "14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Users size={16} style={{ color: "#4f46e5" }} />
                  Select Students to {isNotesMode ? "Share Note With" : "Assign Task To"} ({taskSelectedStudents.length} of {myAssignedStudents.length} selected) *
                </strong>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="button compact"
                    style={{ background: "#e0e7ff", color: "#3730a3", fontWeight: 700 }}
                    onClick={() => setTaskSelectedStudents(Array.from(myAssignedStudentIds))}
                  >
                    Select All My Students ({myAssignedStudents.length})
                  </button>
                  {taskSelectedStudents.length > 0 && (
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setTaskSelectedStudents([])}
                    >
                      Clear Selection
                    </button>
                  )}
                </div>
              </div>

              <input
                type="search"
                placeholder="Search assigned students by name or email…"
                value={taskStudentSearch}
                onChange={(e) => setTaskStudentSearch(e.target.value)}
                style={{ height: "32px", width: "100%", fontSize: "12px", marginBottom: "8px", padding: "0 10px", borderRadius: "6px", border: "1px solid var(--line)", background: "#fff" }}
              />

              <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid var(--line)", borderRadius: "6px", background: "#fff", padding: "4px" }}>
                {myAssignedStudents
                  .filter((s) => matchesStudentQuery(s, taskStudentSearch))
                  .map((student) => {
                    const isChecked = taskSelectedStudents.includes(student.id);
                    return (
                      <label
                        key={student.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          padding: "6px 8px",
                          borderRadius: "4px",
                          background: isChecked ? "#eef2ff" : "#fff",
                          cursor: "pointer",
                          fontSize: "12.5px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setTaskSelectedStudents((prev) => [...prev, student.id]);
                              } else {
                                setTaskSelectedStudents((prev) => prev.filter((id) => id !== student.id));
                              }
                            }}
                          />
                          <div>
                            <span style={{ fontWeight: 600, color: "var(--ink)" }}>{student.full_name || student.email}</span>
                            <small style={{ color: "var(--muted)", display: "block" }}>{student.email}</small>
                          </div>
                        </div>
                        <span className="badge green" style={{ fontSize: "10px" }}>Assigned to You</span>
                      </label>
                    );
                  })}
                {!myAssignedStudents.length && (
                  <div style={{ padding: "12px", textAlign: "center", color: "var(--muted)", fontSize: "12px" }}>
                    No students assigned to your profile yet.
                  </div>
                )}
              </div>
            </div>

            <label className="form-field" style={{ marginTop: "14px" }}>
              <span>{isNotesMode ? "Formatted Note Content & References *" : "Task Instructions & Deliverables *"}</span>
              <textarea
                required
                rows={4}
                placeholder={isNotesMode
                  ? "Enter lecture summary, core concepts, formulas, or reading references..."
                  : "Enter task objectives, requirements, exercises, or project milestones..."}
                value={taskInstructions}
                onChange={(e) => setTaskInstructions(e.target.value)}
              />
            </label>

            <div className="form-actions" style={{ marginTop: "16px" }}>
              <button className="button" type="button" onClick={() => setShowTaskForm(false)}>
                Cancel
              </button>
              <button className="button primary" disabled={busy || taskSelectedStudents.length === 0}>
                <Plus size={14} /> {busy ? "Publishing..." : taskSelectedStudents.length === 1
                  ? `${isNotesMode ? "Share Note with" : "Assign Task to"} ${studentsById[taskSelectedStudents[0]]?.full_name || "Student"}`
                  : `${isNotesMode ? "Share Note with" : "Assign Task to"} ${taskSelectedStudents.length} Students`}
              </button>
            </div>
          </form>
        )}

        {/* Filter Pills */}
        {!isNotesMode && (
          <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
            <button
              className={`button compact ${taskStatusFilter === "all" ? "primary" : ""}`}
              type="button"
              onClick={() => setTaskStatusFilter("all")}
            >
              All Tasks ({recordGroups.length})
            </button>
            <button
              className={`button compact ${taskStatusFilter === "assigned" ? "primary" : ""}`}
              type="button"
              onClick={() => setTaskStatusFilter("assigned")}
            >
              <Clock3 size={12} /> In Progress ({recordGroups.filter((g) => !g.allCompleted).length})
            </button>
            <button
              className={`button compact ${taskStatusFilter === "completed" ? "primary" : ""}`}
              type="button"
              onClick={() => setTaskStatusFilter("completed")}
            >
              <Check size={12} /> Completed ({recordGroups.filter((g) => g.allCompleted).length})
            </button>
          </div>
        )}

        {/* Unified Single-Card Grouped Tasks & Notes */}
        <div className="admin-work-list" style={{ display: "grid", gap: "14px" }}>
          {displayedGroups.map((group) => {
            const record = group.primary;
            const course = coursesById[record.course_id];
            const isCompleted = !isNotesMode && group.allCompleted;
            const driveUrl = record.drive_url || extractDriveUrl(record.body);
            const cleanBody = cleanNoteBody(record.body, driveUrl);
            const docType = getDriveDocTypeLabel(driveUrl);
            const sortedItems = group.items.slice().sort((a, b) => {
              const nameA = (studentsById[a.student_id]?.full_name || "").toLowerCase();
              const nameB = (studentsById[b.student_id]?.full_name || "").toLowerCase();
              return nameA.localeCompare(nameB);
            });

            return (
              <article
                className={`card admin-assignment-card trainer-grouped-task-card ${isCompleted ? "task-completed-card" : ""}`}
                key={group.groupKey}
              >
                <div className="trainer-task-card-header">
                  <div className="trainer-note-main">
                    <span
                      className={`portal-item-icon task-card-hero-icon ${isCompleted ? "is-done" : ""}`}
                    >
                      {isNotesMode ? <FileText size={19} /> : <CheckCircle2 size={19} />}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="task-card-heading" style={{ textDecoration: isCompleted ? "line-through" : "none" }}>
                          {record.title}
                        </strong>
                        {course && <span className="course-code-badge" style={{ fontSize: "11px" }}>{course.code}</span>}
                        <span className="badge blue" style={{ fontSize: "11px" }}>
                          {record.category || (isNotesMode ? "Class Notes" : "Task")}
                        </span>
                        {!isNotesMode && (
                          <span className={`badge ${isCompleted ? "green" : group.completedCount > 0 ? "blue" : "amber"}`}>
                            {isCompleted ? <Check size={11} strokeWidth={3} /> : <Clock3 size={11} />}
                            {group.completedCount}/{group.items.length} Completed
                          </span>
                        )}
                      </div>

                      <div className="task-card-meta-row">
                        <span>
                          {isNotesMode ? "Shared with" : "Assigned to"}{" "}
                          <strong>{group.items.length} student{group.items.length === 1 ? "" : "s"}</strong>
                        </span>
                        {course && <span>· {course.name}</span>}
                        {!isNotesMode && record.due_at && (
                          <span className="task-card-due-chip">
                            <Clock3 size={11} /> Due: {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(record.due_at))}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="trainer-note-actions">
                    {!isNotesMode && (
                      <button
                        className="button compact"
                        type="button"
                        onClick={() => handleToggleTaskGroupStatus(group)}
                        title={isCompleted ? "Mark all students assigned" : "Mark all students completed"}
                      >
                        <CheckCircle2 size={12} /> {isCompleted ? "Reopen All" : "Complete All"}
                      </button>
                    )}
                    <button
                      className="button compact trainer-task-assign-btn"
                      type="button"
                      onClick={() => {
                        setSelectedNoteToShare({ ...record, _existingStudentIds: group.studentIds });
                        setNoteShareTargetStudentIds([]);
                        setShowShareNoteModal(true);
                      }}
                      title={isNotesMode ? "Share this note with additional students" : "Assign this task to additional students"}
                    >
                      <Plus size={12} /> Assign Students
                    </button>
                    <button
                      className="button compact"
                      type="button"
                      onClick={() => setEditingNote({ ...record, _groupIds: group.ids })}
                      title={isNotesMode ? "Edit note for all shared students" : "Edit task for all assigned students"}
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      className="button compact danger"
                      type="button"
                      onClick={() => handleDeleteTaskGroup(group, isNotesMode)}
                      aria-label={isNotesMode ? "Delete note" : "Delete task"}
                      title={isNotesMode ? "Delete note for all shared students" : "Delete task for all assigned students"}
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>

                {cleanBody && (
                  <p className="task-body-callout">
                    {cleanBody}
                  </p>
                )}

                {driveUrl && (
                  <div className="trainer-drive-bar">
                    <div className="flex items-center gap-2 min-w-0">
                      <HardDrive size={16} className="shrink-0 text-blue-600 dark:text-blue-400" />
                      <span className="text-[13px] font-semibold truncate">
                        Google Drive Resource ({docType})
                      </span>
                    </div>
                    <div className="trainer-drive-actions">
                      <button
                        className="button compact"
                        type="button"
                        onClick={() =>
                          setViewingDoc({
                            title: record.title,
                            subtitle: course ? course.name : "Learning Material",
                            url: driveUrl,
                          })
                        }
                      >
                        <Eye size={12} /> Preview
                      </button>
                      <a
                        className="button primary compact no-underline"
                        href={driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={12} /> Open Drive
                      </a>
                    </div>
                  </div>
                )}

                {/* Assigned Students List Inside Single Card */}
                <div className="trainer-task-students-box">
                  <div className="trainer-task-students-head">
                    <span>
                      <Users size={13} className="shrink-0" /> {isNotesMode ? "Shared With Students" : "Assigned Students"} ({sortedItems.length})
                    </span>
                    {!isNotesMode && (
                      <small>Tap status to toggle Completed / Assigned</small>
                    )}
                  </div>

                  <div className="trainer-task-students-grid">
                    {sortedItems.map((item) => {
                      const st = studentsById[item.student_id];
                      const stName = st?.full_name || st?.email || "Student";
                      const stDone = !isNotesMode && item.status === "completed";
                      return (
                        <div
                          key={item.id}
                          className={`trainer-task-student-chip ${stDone ? "is-done" : ""}`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className="student-avatar shrink-0"
                              style={{ width: "22px", height: "22px", fontSize: "10px" }}
                            >
                              {stName.slice(0, 1).toUpperCase()}
                            </span>
                            <strong className="truncate text-[12.5px]" style={{ color: "var(--ink)", textDecoration: stDone ? "line-through" : "none" }}>
                              {stName}
                            </strong>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!isNotesMode && (
                              <button
                                type="button"
                                className={`badge ${stDone ? "green" : "amber"}`}
                                style={{ border: "none", cursor: "pointer", padding: "3px 8px", fontSize: "11px" }}
                                onClick={() => handleToggleTaskStatus(item)}
                                title={stDone ? "Click to mark Assigned" : "Click to mark Completed"}
                              >
                                {stDone ? <><Check size={10} strokeWidth={3} /> Completed</> : <><Clock3 size={10} /> Assigned</>}
                              </button>
                            )}
                            <button
                              type="button"
                              className="quiet-icon"
                              style={{ padding: "2px", color: "var(--muted)" }}
                              onClick={() =>
                                handleDeleteTask(
                                  item.id,
                                  `Remove ${stName} from ${isNotesMode ? "note" : "task"} "${record.title}"?`
                                )
                              }
                              title={`Remove ${stName}`}
                              aria-label={`Remove ${stName}`}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}

          {!displayedGroups.length && (
            <div className="card portal-empty">
              {isNotesMode ? <FileText size={24} /> : <CheckCircle2 size={24} />}
              <strong>{isNotesMode ? "No notes in this course" : "No tasks in this course"}</strong>
              <span>
                {isNotesMode
                  ? "Use the Add Note button above to distribute study notes and guides."
                  : "Use the Assign Task button above to assign homework, labs, and milestones."}
              </span>
            </div>
          )}
        </div>
        </CourseDrilldownShell>
      </div>
    );
  }

  function renderNotes() {
    return renderNotesOrTasksView("notes");
  }

  function renderTasks() {
    return renderNotesOrTasksView("tasks");
  }

  // ----------------------------------------------------
  // Tab: Assignments & Submissions Management
  // ----------------------------------------------------
  function renderAssignments() {
    const filteredAssignments = myTrainerAssignments.filter((a) => {
      if (assignmentCourseFilter !== "all" && a.course_id !== assignmentCourseFilter) return false;
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const course = coursesById[a.course_id];
      return (
        a.title?.toLowerCase().includes(q) ||
        a.description?.toLowerCase().includes(q) ||
        course?.name?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q)
      );
    });

    const totalSubmissionsCount = myTrainerSubmissions.length;
    const pendingGradingCount = myTrainerSubmissions.filter((s) => s.grade === null || s.grade === undefined).length;
    const gradedCount = totalSubmissionsCount - pendingGradingCount;

    return (
      <div className="trainer-assignments-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Student Coursework &amp; Submissions</div>
            <h1>Assignments</h1>
            <p>
              Create and post new assignments, set due dates and total marks, and evaluate student submissions.
            </p>
          </div>
          <div className="heading-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => {
                openCreateAssignmentModal(false);
                if (courseDrilldownId && courseDrilldownId !== "__general__" && courseDrilldownId !== "__all__") {
                  setAssignmentCourseId(courseDrilldownId);
                }
              }}
            >
              <Plus size={15} /> Create Assignment
            </button>
          </div>
        </div>

        <CourseDrilldownShell
          moduleKey="assignments"
          courses={myTrainerCourses}
          fallbackCourses={courses}
          items={filteredAssignments}
          selectedCourseId={courseDrilldownId}
          onSelectCourse={setCourseDrilldownId}
          searchQuery={query}
          onLinkUnlinkedToCourse={(targetCourseId, unlinkedItems) =>
            handleLinkUnlinkedToCourse("assignments", targetCourseId, unlinkedItems, "assignment")
          }
        >

        {/* Metric Summary */}
        <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Active Assignments</span>
              <span className="metric-icon blue"><BookOpen size={17} /></span>
            </div>
            <div className="metric-value">{myTrainerAssignments.length}</div>
            <div className="metric-foot">Total coursework items</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Total Submissions</span>
              <span className="metric-icon green"><CheckCircle2 size={17} /></span>
            </div>
            <div className="metric-value">{totalSubmissionsCount}</div>
            <div className="metric-foot">Received from students</div>
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Awaiting Grading</span>
              <span className="metric-icon amber"><Clock3 size={17} /></span>
            </div>
            <div className="metric-value">{pendingGradingCount}</div>
            <div className="metric-foot">{pendingGradingCount > 0 ? "Pending review & scores" : "All graded"}</div>
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Graded &amp; Scored</span>
              <span className="metric-icon purple"><Award size={17} /></span>
            </div>
            <div className="metric-value">{gradedCount}</div>
            <div className="metric-foot">Evaluations recorded</div>
          </article>
        </section>

        {/* Toolbar & Filter */}
        <div className="trainer-filter-bar">
          <div className="trainer-scope-pill">
            <Users size={14} /> My Assigned Students ({myAssignedStudents.length})
          </div>

          <label className="trainer-filter-control">
            <span>Filter Course:</span>
            <select
              value={assignmentCourseFilter}
              onChange={(e) => setAssignmentCourseFilter(e.target.value)}
            >
              <option value="all">All Courses ({myTrainerCourses.length})</option>
              {myTrainerCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.code}] {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Assignments Grid */}
        <div className="trainer-responsive-grid-wide grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filterItemsByCourseSelection(filteredAssignments, courseDrilldownId).map((assignment) => {
            const course = coursesById[assignment.course_id];
            const subs = assignmentSubmissions.filter((s) => s.assignment_id === assignment.id);
            const recips = assignmentRecipients.filter((r) => r.assignment_id === assignment.id);
            const targetCount = recips.length > 0 ? recips.length : myAssignedStudents.length;
            const dueFormatted = formatDateMedium(assignment.due_at, "Open deadline");

            return (
              <article
                className="card panel"
                key={assignment.id}
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
                    <span className="badge blue" style={{ fontSize: "11px", fontWeight: 700 }}>
                      {course ? course.code : "Unlinked"}
                    </span>
                    <span className="badge green" style={{ fontSize: "11px", fontWeight: 600 }}>
                      {subs.length} of {targetCount} Submitted
                    </span>
                  </div>

                  {myTrainerCourses.length > 0 && (
                    <div className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 dark:border-slate-700/80 dark:bg-slate-800/50">
                      <Link2 size={12} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <select
                        aria-label={`Link ${assignment.title} to course`}
                        value={assignment.course_id || ""}
                        disabled={busy || linkingItemId === assignment.id}
                        onChange={(e) => handleLinkSingleItemCourse("assignments", assignment, e.target.value)}
                        className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-slate-700 outline-none dark:text-slate-200"
                      >
                        <option value="">Unlinked (No Course)</option>
                        {myTrainerCourses.map((c) => (
                          <option key={c.id} value={c.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                            {c.code ? `${c.code} · ` : ""}{c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <h3 style={{ fontSize: "16px", margin: "0 0 6px", color: "var(--ink)", fontWeight: 700 }}>
                    {assignment.title}
                  </h3>

                  {assignment.description && (
                    <p style={{ fontSize: "13px", color: "var(--muted)", margin: "0 0 12px", lineHeight: 1.4 }}>
                      {assignment.description}
                    </p>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", fontSize: "12px", color: "var(--muted)", marginBottom: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <CalendarClock size={13} />
                      <span>Due {dueFormatted}</span>
                    </div>
                    <span className="badge" style={{ fontSize: "11px", background: "#f0fdf4", color: "#166534" }}>
                      {assignment.total_marks || 100} Total Marks
                    </span>
                  </div>

                  {(assignment.question_file_path || assignment.question_url) && (
                    <div className="trainer-assignment-question-box">
                      <div className="trainer-assignment-question-title">
                        <Paperclip size={13} className="shrink-0" />
                        <span className="min-w-0 break-words">{assignment.question_file_name || "Attached Question Document"}</span>
                      </div>
                      <div className="trainer-assignment-question-actions">
                        <button
                          type="button"
                          className="button compact trainer-question-btn"
                          onClick={() =>
                            openDocumentViewer({
                              title: assignment.question_file_name || `${assignment.title} · Questions`,
                              subtitle: course ? `${course.code} · Question Sheet` : "Assignment Question Paper",
                              url: assignment.question_url,
                              filePath: assignment.question_file_path,
                              fileName: assignment.question_file_name,
                              fileType: assignment.question_file_type,
                            })
                          }
                        >
                          <Eye size={12} /> Preview Questions
                        </button>
                        {assignment.question_file_path && (
                          <button
                            type="button"
                            className="button compact trainer-question-btn"
                            onClick={() =>
                              triggerDocumentDownload(
                                supabase,
                                assignment.question_file_path,
                                assignment.question_file_name || "question_paper",
                                assignment.question_url
                              )
                            }
                          >
                            <Download size={12} /> Download
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {subs.length > 0 && (
                    <div className="assignment-uploaded-files-box">
                      <strong className="assignment-uploaded-files-title">
                        Submissions: {subs.length} received ({subs.filter((s) => s.grade !== null && s.grade !== undefined).length} graded)
                      </strong>
                      {subs.filter((s) => s.file_path || s.submission_link).length > 0 && (
                        <div className="assignment-uploaded-files-list">
                          {subs
                            .filter((s) => s.file_path || s.submission_link)
                            .map((sub) => {
                              const st = studentsById[sub.student_id];
                              const stName = st?.full_name || st?.email || "Student";
                              const subLink = sub.submission_link || (sub.submission_type === "Link" ? sub.answer_text : "");
                              const fileLabel = sub.file_path
                                ? getSubmissionFileName(sub.file_path, "Uploaded File")
                                : "Submitted Link";
                              return (
                                <div key={`card-sub-${sub.id}`} className="assignment-uploaded-file-row">
                                  <div className="assignment-uploaded-file-meta">
                                    <FileText size={13} className="shrink-0" style={{ color: "var(--blue)" }} />
                                    <div className="min-w-0">
                                      <strong className="block truncate">{stName}</strong>
                                      <small className="block truncate">{fileLabel}</small>
                                    </div>
                                  </div>
                                  <div className="assignment-uploaded-file-btns">
                                    {sub.file_path ? (
                                      <button
                                        type="button"
                                        className="button compact primary"
                                        onClick={() => handleOpenSubmissionFileDirect(sub)}
                                        title={`Open ${fileLabel}`}
                                      >
                                        <ExternalLink size={12} /> <span>Open</span>
                                      </button>
                                    ) : subLink ? (
                                      <a
                                        className="button compact primary"
                                        href={subLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        <ExternalLink size={12} /> <span>Open</span>
                                      </a>
                                    ) : null}
                                    {sub.file_path && (
                                      <button
                                        type="button"
                                        className="button compact"
                                        onClick={() => handleDownloadSubmissionFile(sub.file_path)}
                                        title={`Download ${fileLabel}`}
                                      >
                                        <Download size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="card-actions trainer-assignment-card-actions">
                  <button
                    className="button primary compact"
                    type="button"
                    onClick={() => {
                      setSelectedAssignmentForSubmissions(assignment);
                      const state = {};
                      subs.forEach((s) => {
                        state[s.id] = { grade: s.grade ?? "", feedback: s.feedback ?? "" };
                      });
                      setGradingState(state);
                      setShowSubmissionsModal(true);
                    }}
                  >
                    <CheckCircle2 size={14} /> <span>Submissions ({subs.length})</span>
                  </button>
                  <button
                    className="button compact trainer-assign-pill-btn"
                    type="button"
                    onClick={() => {
                      setSelectedAssignmentToAssign(assignment);
                      const currentRecips = recips.map((r) => r.student_id);
                      setAssignmentAssignTargetStudentIds(currentRecips.length > 0 ? currentRecips : Array.from(myAssignedStudentIds));
                      setShowAssignAssignmentModal(true);
                    }}
                    title="Assign or reassign this assignment individually to students"
                  >
                    <Users size={14} /> <span>Assign ({recips.length > 0 ? recips.length : myAssignedStudents.length})</span>
                  </button>
                  <button
                    className="button compact"
                    type="button"
                    title="Edit assignment"
                    onClick={() => openEditAssignmentModal(assignment, recips)}
                  >
                    <Pencil size={14} /> <span>Edit</span>
                  </button>
                  <button
                    className="button compact danger"
                    type="button"
                    title="Delete assignment"
                    onClick={() => handleDeleteAssignment(assignment.id)}
                  >
                    <Trash2 size={14} /> <span>Delete</span>
                  </button>
                </div>
              </article>
            );
          })}

          {!filterItemsByCourseSelection(filteredAssignments, courseDrilldownId).length && (
            <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
              <BookOpen size={26} />
              <strong>No assignments posted yet</strong>
              <span>Click "Add First Assignment" to post coursework for this course.</span>
              <button
                type="button"
                className="button primary compact"
                style={{ marginTop: "8px" }}
                onClick={() => {
                  openCreateAssignmentModal(false);
                  if (courseDrilldownId && courseDrilldownId !== "__general__" && courseDrilldownId !== "__all__") {
                    setAssignmentCourseId(courseDrilldownId);
                  }
                }}
              >
                <Plus size={14} /> Add First Assignment
              </button>
            </div>
          )}
        </div>
        </CourseDrilldownShell>
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab: Trainer Profile / Gradebook Page
  // ----------------------------------------------------
  function renderGradebook() {
    const filteredStudents = myAssignedStudents.filter((s) => {
      if (gradebookCourseFilter !== "all") {
        const inCourse = enrollments.some((e) => e.student_id === s.id && e.course_id === gradebookCourseFilter);
        if (!inCourse) return false;
      }
      const q = (gradebookSearch || query || "").trim();
      return matchesStudentQuery(s, q);
    });

    let totalAttSessions = 0;
    let totalAttPresent = 0;
    let totalAssignmentsAssigned = 0;
    let totalAssignmentsSubmitted = 0;
    let sumGrades = 0;
    let countGrades = 0;
    let sumTestPct = 0;
    let countTestAttempts = 0;

    myAssignedStudents.forEach((s) => {
      const att = attendanceRecords.filter((r) => r.student_id === s.id);
      const workingDays = att.filter((r) => {
        const st = normalizeAttendanceStatus(r);
        return st === "present" || st === "late" || st === "absent";
      }).length;
      totalAttSessions += workingDays;
      totalAttPresent += att.filter((r) => normalizeAttendanceStatus(r) === "present").length + att.filter((r) => normalizeAttendanceStatus(r) === "late").length * 0.5;

      const subs = assignmentSubmissions.filter((sub) => sub.student_id === s.id && myTrainerAssignmentIds.has(sub.assignment_id));
      totalAssignmentsSubmitted += subs.length;
      totalAssignmentsAssigned += myTrainerAssignments.length;
      subs.forEach((sub) => {
        if (sub.grade !== null && sub.grade !== undefined) {
          sumGrades += Number(sub.grade);
          countGrades++;
        }
      });

      const attempts = assessmentAttempts.filter((att) => att.student_id === s.id && myTrainerAssessments.some((a) => a.id === att.assessment_id));
      attempts.forEach((att) => {
        const pct = (att.score / (att.max_score || 100)) * 100;
        sumTestPct += pct;
        countTestAttempts++;
      });
    });

    const classAvgAtt = computeCohortAttendanceRate(
      myAssignedStudents.map((s) => s.id),
      attendanceRecords
    );
    const classAvgGrade = countGrades > 0 ? Math.round(sumGrades / countGrades) : 0;
    const classAvgTest = countTestAttempts > 0 ? Math.round(sumTestPct / countTestAttempts) : 0;
    const classSubmissionRate = totalAssignmentsAssigned > 0 ? Math.round((totalAssignmentsSubmitted / totalAssignmentsAssigned) * 100) : 100;

    return (
      <div className="trainer-gradebook-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Academic Analytics &amp; Reports</div>
            <h1>Trainer Gradebook</h1>
            <p>
              Centralized performance dashboard for tracking student attendance rates, assignment completion &amp; grades, and test scores.
            </p>
          </div>
          <div className="heading-actions">
            <button
              type="button"
              className="button"
              onClick={() => {
                if (!filteredStudents.length) {
                  setToast("No student gradebook rows to export.");
                  return;
                }
                const header = ["Student ID", "Student Name", "Email", "Attendance %", "Assignments Submitted", "Avg Assignment Grade", "Tests Taken", "Avg Test %"];
                const rows = filteredStudents.map((st) => {
                  const att = attendanceRecords.filter((r) => r.student_id === st.id);
                  const pres = att.filter((r) => normalizeAttendanceStatus(r) === "present").length;
                  const late = att.filter((r) => normalizeAttendanceStatus(r) === "late").length;
                  const abs = att.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
                  const wd = pres + late + abs;
                  const attRate = wd > 0 ? Math.round(((pres + late * 0.5) / wd) * 100) : 100;
                  const subs = assignmentSubmissions.filter((sub) => sub.student_id === st.id && myTrainerAssignmentIds.has(sub.assignment_id));
                  const gSubs = subs.filter((sub) => sub.grade !== null && sub.grade !== undefined);
                  const avgG = gSubs.length > 0 ? Math.round(gSubs.reduce((a, c) => a + Number(c.grade), 0) / gSubs.length) : "N/A";
                  const tAtts = assessmentAttempts.filter((a) => a.student_id === st.id && myTrainerAssessments.some((x) => x.id === a.assessment_id));
                  const avgT = tAtts.length > 0 ? `${Math.round(tAtts.reduce((a, c) => a + (c.score / (c.max_score || 100)) * 100, 0) / tAtts.length)}%` : "N/A";
                  return [formatStudentCode(st), st.full_name || "Student", st.email || "", `${attRate}%`, `${subs.length}/${myTrainerAssignments.length}`, avgG, `${tAtts.length}/${myTrainerAssessments.length}`, avgT];
                });
                downloadCsv(`learnforge-gradebook-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
                setToast(`Exported ${rows.length} gradebook row(s) to CSV.`);
              }}
              title="Download filtered gradebook as CSV"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Assigned Students</span>
              <span className="metric-icon blue"><Users size={17} /></span>
            </div>
            <div className="metric-value">{myAssignedStudents.length}</div>
            <div className="metric-foot">Active in your cohorts</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Class Attendance</span>
              <span className="metric-icon green"><CalendarCheck size={17} /></span>
            </div>
            <div className="metric-value">{classAvgAtt}%</div>
            <div className="metric-foot">Overall check-in rate</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Avg Assignment Score</span>
              <span className="metric-icon purple"><Award size={17} /></span>
            </div>
            <div className="metric-value">{countGrades > 0 ? `${classAvgGrade} pts` : "N/A"}</div>
            <div className="metric-foot">{classSubmissionRate}% submission rate</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Avg Test Score</span>
              <span className="metric-icon amber"><ClipboardList size={17} /></span>
            </div>
            <div className="metric-value">{countTestAttempts > 0 ? `${classAvgTest}%` : "N/A"}</div>
            <div className="metric-foot">{countTestAttempts} test evaluations</div>
            <KpiTimestampFooter />
          </article>
        </section>

        {/* Toolbar */}
        <div className="card trainer-filter-bar" style={{ padding: "14px", marginBottom: "18px", display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", justifyContent: "space-between" }}>
          <div className="trainer-filter-control-group" style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <label className="trainer-filter-control" style={{ display: "inline-flex", alignItems: "center", gap: "6px", margin: 0 }}>
              <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>Filter by Course:</span>
              <select
                value={gradebookCourseFilter}
                onChange={(e) => setGradebookCourseFilter(e.target.value)}
                style={{ height: "34px", fontSize: "12px", padding: "0 8px", borderRadius: "6px", border: "1px solid var(--line)", background: "#fff" }}
              >
                <option value="all">All Courses ({myTrainerCourses.length})</option>
                {myTrainerCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.code}] {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="search-box trainer-toolbar-search" style={{ margin: 0 }}>
            <Search size={14} />
            <input
              type="search"
              placeholder="Search student name or email…"
              value={gradebookSearch}
              onChange={(e) => setGradebookSearch(e.target.value)}
              style={{ height: "34px", fontSize: "12px" }}
            />
          </label>
        </div>

        {/* Gradebook Table & Mobile Cards */}
        <div className="card" style={{ padding: "6px" }}>
          <div className="table-scroll trainer-desktop-table" style={{ overflowX: "auto" }}>
            <table className="admin-table" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "12px 14px" }}>Student</th>
                  <th style={{ textAlign: "left", padding: "12px 14px" }}>Enrolled Courses</th>
                  <th style={{ textAlign: "center", padding: "12px 14px" }}>Attendance Rate</th>
                  <th style={{ textAlign: "center", padding: "12px 14px" }}>Assignments</th>
                  <th style={{ textAlign: "center", padding: "12px 14px" }}>Tests Completed</th>
                  <th style={{ textAlign: "center", padding: "12px 14px" }}>Overall Standing</th>
                  <th style={{ textAlign: "right", padding: "12px 14px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => {
                  const studentCourses = enrollments
                    .filter((e) => e.student_id === student.id && myTrainerCourseIds.has(e.course_id))
                    .map((e) => coursesById[e.course_id])
                    .filter(Boolean);

                  const att = attendanceRecords.filter((r) => r.student_id === student.id);
                  const pres = att.filter((r) => normalizeAttendanceStatus(r) === "present").length;
                  const late = att.filter((r) => normalizeAttendanceStatus(r) === "late").length;
                  const abs = att.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
                  const hol = att.filter((r) => normalizeAttendanceStatus(r) === "holiday").length;
                  const workingDays = pres + late + abs;
                  const attRate = workingDays > 0 ? Math.round(((pres + late * 0.5) / workingDays) * 100) : 100;

                  const subs = assignmentSubmissions.filter((sub) => sub.student_id === student.id && myTrainerAssignmentIds.has(sub.assignment_id));
                  const gradedSubs = subs.filter((sub) => sub.grade !== null && sub.grade !== undefined);
                  const avgGrade = gradedSubs.length > 0 ? Math.round(gradedSubs.reduce((acc, c) => acc + Number(c.grade), 0) / gradedSubs.length) : null;

                  const attempts = assessmentAttempts.filter((att) => att.student_id === student.id && myTrainerAssessments.some((a) => a.id === att.assessment_id));
                  const avgTestScore = attempts.length > 0 ? Math.round(attempts.reduce((acc, c) => acc + (c.score / (c.max_score || 100)) * 100, 0) / attempts.length) : null;

                  const standingScore = Math.round((attRate * 0.3) + ((avgGrade ?? 85) * 0.35) + ((avgTestScore ?? 85) * 0.35));
                  const standingLabel = standingScore >= 85 ? "Active · Excellent" : standingScore >= 70 ? "Active · Good" : "Below 70% · Flagged";
                  const standingBadgeClass = standingScore >= 85 ? "badge green" : standingScore >= 70 ? "badge blue" : "badge rose";

                  return (
                    <tr key={student.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <span className="student-avatar" style={{ width: "34px", height: "34px", fontSize: "13px" }}>
                            {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "block" }}>
                              {student.full_name || "Unnamed Student"}
                            </strong>
                            <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                              {student.email} · {student.timing || "Standard"}
                            </small>
                          </div>
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                          {studentCourses.map((c) => (
                            <span key={c.id} className="course-code-badge" style={{ fontSize: "10.5px" }}>
                              {c.code}
                            </span>
                          ))}
                          {!studentCourses.length && <span style={{ color: "var(--muted)", fontSize: "12px" }}>None</span>}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
                          <span className={`badge ${attRate >= 80 ? "green" : attRate >= 60 ? "amber" : "rose"}`} style={{ fontWeight: 700 }}>
                            {attRate}%
                          </span>
                          <small style={{ color: "var(--muted)", fontSize: "11px", marginTop: "2px" }}>
                            {pres}P / {late}L / {abs}A ({att.length} sessions)
                          </small>
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", textAlign: "center" }}>
                        <div>
                          <strong style={{ fontSize: "13px", color: "var(--ink)" }}>
                            {subs.length} / {myTrainerAssignments.length} submitted
                          </strong>
                          <div style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                            {avgGrade !== null ? `Avg: ${avgGrade} pts` : "No graded work"}
                          </div>
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", textAlign: "center" }}>
                        <div>
                          <strong style={{ fontSize: "13px", color: "var(--ink)" }}>
                            {attempts.length} / {myTrainerAssessments.length} taken
                          </strong>
                          <div style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                            {avgTestScore !== null ? `Avg: ${avgTestScore}%` : "No tests completed"}
                          </div>
                          {attempts.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: "3px", marginTop: "5px" }}>
                              {attempts.slice(0, 3).map((att) => {
                                const tObj = myTrainerAssessments.find((a) => a.id === att.assessment_id);
                                return (
                                  <span key={att.id} className="badge green" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                                    {tObj?.title ? `${tObj.title.slice(0, 18)}: ` : ""}{att.score}/{att.max_score} ({Math.round((att.score / (att.max_score || 100)) * 100)}%)
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", textAlign: "center" }}>
                        <span className={standingBadgeClass} style={{ fontWeight: 700, fontSize: "11.5px" }}>
                          <i aria-hidden="true" />
                          {standingLabel} ({standingScore}%)
                        </span>
                      </td>

                      <td style={{ padding: "12px 14px", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            className="button compact"
                            type="button"
                            title="View Student Profile"
                            onClick={() => setSelectedStudentDetail(student)}
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            className="button compact"
                            type="button"
                            title="Message Student"
                            onClick={() => {
                              setNewMsgStudentId(student.id);
                              setShowNewMsgModal(true);
                              setActiveTab("Messages");
                            }}
                          >
                            <MessageSquare size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {!filteredStudents.length && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "28px", color: "var(--muted)" }}>
                      No students found matching your criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View for Gradebook (<= 768px) */}
          <div className="trainer-mobile-list" style={{ padding: "8px" }}>
            {filteredStudents.map((student) => {
              const studentCourses = enrollments
                .filter((e) => e.student_id === student.id && myTrainerCourseIds.has(e.course_id))
                .map((e) => coursesById[e.course_id])
                .filter(Boolean);

              const att = attendanceRecords.filter((r) => r.student_id === student.id);
              const pres = att.filter((r) => normalizeAttendanceStatus(r) === "present").length;
              const late = att.filter((r) => normalizeAttendanceStatus(r) === "late").length;
              const abs = att.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
              const workingDays = pres + late + abs;
              const attRate = workingDays > 0 ? Math.round(((pres + late * 0.5) / workingDays) * 100) : 100;

              const subs = assignmentSubmissions.filter((sub) => sub.student_id === student.id && myTrainerAssignmentIds.has(sub.assignment_id));
              const gradedSubs = subs.filter((sub) => sub.grade !== null && sub.grade !== undefined);
              const avgGrade = gradedSubs.length > 0 ? Math.round(gradedSubs.reduce((acc, c) => acc + Number(c.grade), 0) / gradedSubs.length) : null;

              const attempts = assessmentAttempts.filter((attItem) => attItem.student_id === student.id && myTrainerAssessments.some((a) => a.id === attItem.assessment_id));
              const avgTestScore = attempts.length > 0 ? Math.round(attempts.reduce((acc, c) => acc + (c.score / (c.max_score || 100)) * 100, 0) / attempts.length) : null;

              const standingScore = Math.round((attRate * 0.3) + ((avgGrade ?? 85) * 0.35) + ((avgTestScore ?? 85) * 0.35));
              const standingLabel = standingScore >= 85 ? "Excellent" : standingScore >= 70 ? "Good" : "Needs Attention";
              const standingBadgeClass = standingScore >= 85 ? "badge green" : standingScore >= 70 ? "badge blue" : "badge rose";

              return (
                <article key={`mob-gb-${student.id}`} className="trainer-mobile-card">
                  <div className="trainer-mobile-card-head">
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                      <span className="student-avatar" style={{ width: "36px", height: "36px", fontSize: "13px", flexShrink: 0 }}>
                        {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ fontSize: "14px", color: "var(--ink)", display: "block", overflowWrap: "anywhere" }}>
                          {student.full_name || "Unnamed Student"}
                        </strong>
                        <small style={{ color: "var(--muted)", fontSize: "11.5px", display: "block", wordBreak: "break-all" }}>
                          {student.email}
                        </small>
                      </div>
                    </div>
                    <span className={standingBadgeClass} style={{ fontWeight: 700, fontSize: "11px" }}>
                      {standingLabel} ({standingScore}%)
                    </span>
                  </div>

                  {studentCourses.length > 0 && (
                    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                      {studentCourses.map((c) => (
                        <span key={c.id} className="course-code-badge" style={{ fontSize: "10.5px" }}>{c.code}</span>
                      ))}
                    </div>
                  )}

                  <div className="trainer-mobile-stat-row">
                    <div className="trainer-mobile-stat-box">
                      <span>Attendance</span>
                      <strong>{attRate}%</strong>
                      <small>{pres}P · {late}L · {abs}A</small>
                    </div>
                    <div className="trainer-mobile-stat-box">
                      <span>Assignments</span>
                      <strong>{subs.length}/{myTrainerAssignments.length}</strong>
                      <small>{avgGrade !== null ? `Avg ${avgGrade} pts` : "Ungraded"}</small>
                    </div>
                    <div className="trainer-mobile-stat-box">
                      <span>Tests</span>
                      <strong>{attempts.length}/{myTrainerAssessments.length}</strong>
                      <small>{avgTestScore !== null ? `Avg ${avgTestScore}%` : "Pending"}</small>
                    </div>
                  </div>

                  <div className="trainer-mobile-card-actions">
                    <button className="button compact" type="button" onClick={() => setSelectedStudentDetail(student)}>
                      <Eye size={13} /> View Profile
                    </button>
                    <button
                      className="button primary compact"
                      type="button"
                      onClick={() => {
                        setNewMsgStudentId(student.id);
                        setShowNewMsgModal(true);
                        setActiveTab("Messages");
                      }}
                    >
                      <MessageSquare size={13} /> Message
                    </button>
                  </div>
                </article>
              );
            })}

            {!filteredStudents.length && (
              <div className="card portal-empty">
                <Users size={22} />
                <span>No students found matching your criteria.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 4: Syllabus Management
  // ----------------------------------------------------
  function renderSyllabus() {
    const allSyllabi = materials.filter(
      (m) => m.category === "Syllabus" && (myTrainerCourseIds.has(m.course_id) || m.uploaded_by === activeTrainerId)
    );
    const filteredSyllabi = allSyllabi.filter((item) => {
      if (syllabusCourseFilter !== "all" && item.course_id !== syllabusCourseFilter) return false;
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const course = coursesById[item.course_id];
      return (
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.file_name?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q) ||
        course?.name?.toLowerCase().includes(q)
      );
    });
    const activeFilterCourse = syllabusCourseFilter !== "all" ? coursesById[syllabusCourseFilter] : null;

    return (
      <div className="trainer-syllabus-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Curriculum &amp; Coursework</div>
            <h1>Course Syllabi</h1>
            <p>Upload and distribute course syllabi, outlines, and curriculum learning goals to students.</p>
          </div>
          <div className="heading-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => {
                if (syllabusCourseFilter !== "all") {
                  setSyllabusCourseId(syllabusCourseFilter);
                } else if (!syllabusCourseId && myTrainerCourses[0]?.id) {
                  setSyllabusCourseId(myTrainerCourses[0].id);
                }
                setShowSyllabusModal(true);
              }}
            >
              <Plus size={15} /> Upload Course Syllabus
            </button>
          </div>
        </div>

        {/* Course Filter Pills */}
        {myTrainerCourses.length > 0 && (
          <div className="trainer-chip-strip" style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "18px", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)", marginRight: "4px" }}>
              <Filter size={13} style={{ display: "inline", verticalAlign: "middle" }} /> Subject:
            </span>
            <button
              type="button"
              className={`trainer-syllabus-filter-pill ${syllabusCourseFilter === "all" ? "active" : ""}`}
              onClick={() => setSyllabusCourseFilter("all")}
            >
              All Courses ({allSyllabi.length})
            </button>
            {myTrainerCourses.map((c) => {
              const count = allSyllabi.filter((m) => m.course_id === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`trainer-syllabus-filter-pill ${syllabusCourseFilter === c.id ? "active" : ""}`}
                  onClick={() => {
                    setSyllabusCourseFilter(c.id);
                    setSyllabusCourseId(c.id);
                  }}
                >
                  <span>{c.code}</span>
                  <span style={{ opacity: 0.8 }}>({count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Syllabus Modal */}
        {showSyllabusModal && (
          <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowSyllabusModal(false); }}>
            <div className="modal" style={{ maxWidth: "560px" }}>
              <div className="modal-heading">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", background: "#eef2ff", color: "#4f46e5" }}>
                    <BookOpen size={18} />
                  </span>
                  <div>
                    <h2>Distribute Course Syllabus</h2>
                    <p>Share syllabus outline or PDF document with course students.</p>
                  </div>
                </div>
                <button type="button" className="quiet-icon" onClick={() => setShowSyllabusModal(false)}><X size={18} /></button>
              </div>

              <form onSubmit={handleSaveSyllabus} style={{ marginTop: "16px" }}>
                <label className="form-field">
                  <span>Linked Course / Subject *</span>
                  <select
                    required
                    value={syllabusCourseId}
                    onChange={(e) => setSyllabusCourseId(e.target.value)}
                  >
                    <option value="">Select Course...</option>
                    {myTrainerCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Syllabus Title *</span>
                  <input
                    required
                    placeholder="e.g. Full-Stack Web Development - Master Syllabus 2026"
                    value={syllabusTitle}
                    onChange={(e) => setSyllabusTitle(e.target.value)}
                  />
                </label>

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Google Drive / Cloud Document Link</span>
                  <input
                    type="url"
                    placeholder="https://drive.google.com/... or https://docs.google.com/..."
                    value={syllabusDriveUrl}
                    onChange={(e) => setSyllabusDriveUrl(e.target.value)}
                  />
                </label>

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Or Upload Syllabus File (PDF/Doc)</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setSyllabusFile(e.target.files[0] || null)}
                  />
                </label>

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Curriculum Outline &amp; Learning Goals</span>
                  <textarea
                    rows={4}
                    placeholder="Summary of modules, weekly schedules, evaluation criteria, or prerequisite topics..."
                    value={syllabusDescription}
                    onChange={(e) => setSyllabusDescription(e.target.value)}
                  />
                </label>

                <div className="form-actions" style={{ marginTop: "18px" }}>
                  <button className="button" type="button" onClick={() => setShowSyllabusModal(false)}>Cancel</button>
                  <button className="button primary" disabled={busy}>
                    <Upload size={14} /> {busy ? "Uploading..." : "Save & Share Syllabus"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Syllabi List */}
        <div className="trainer-responsive-grid-wide trainer-syllabus-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSyllabi.map((item) => {
            const course = coursesById[item.course_id];
            const hasFile = Boolean(item.file_path || item.file_name);
            const hasDrive = Boolean(item.drive_url);
            const formatLabel = hasFile ? "PDF / File" : hasDrive ? "Google Drive" : "Outline";
            const formatClass = hasFile ? "file" : hasDrive ? "drive" : "outline";

            return (
              <article className="card panel trainer-syllabus-card" key={item.id}>
                <div className="trainer-syllabus-card-body">
                  <div className="trainer-syllabus-card-head">
                    <div className="trainer-course-badges" style={{ flex: 1 }}>
                      <span className="course-code-badge" style={{ fontSize: "11px" }}>
                        {course ? course.code : "GENERAL"}
                      </span>
                      {course?.name && (
                        <span className="trainer-syllabus-course-name" title={course.name}>
                          {course.name}
                        </span>
                      )}
                    </div>
                    <span className={`trainer-syllabus-format-pill ${formatClass}`}>
                      {hasDrive && !hasFile ? <HardDrive size={11} /> : <FileText size={11} />}
                      <span>{formatLabel}</span>
                    </span>
                  </div>

                  <h3 className="trainer-syllabus-card-title">{item.title}</h3>
                  <p className="trainer-syllabus-card-desc">
                    {item.description || "Curriculum modules, schedule, and course learning objectives."}
                  </p>

                  {(item.file_name || item.created_at) && (
                    <div className="trainer-syllabus-meta">
                      {item.file_name && (
                        <span className="trainer-syllabus-meta-chip" title={item.file_name}>
                          <Paperclip size={11} />
                          <span>{item.file_name}</span>
                        </span>
                      )}
                      {item.created_at && (
                        <span className="trainer-syllabus-meta-chip">
                          <CalendarClock size={11} />
                          <span>Updated {formatDateMedium(item.created_at, "Recently")}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                    <div className="trainer-syllabus-actions">
                      <button
                        className="button primary compact"
                        type="button"
                        onClick={() =>
                          openDocumentViewer({
                            title: item.title,
                            subtitle: course ? `${course.code} · Syllabus` : "Syllabus",
                            url: item.drive_url,
                            filePath: item.file_path,
                            fileName: item.file_name,
                            fileType: item.file_type,
                            bodyText: item.description || "",
                          })
                        }
                      >
                        <Eye size={13} /> View Syllabus
                      </button>
                      {(item.file_path || item.drive_url) && (
                        <button
                          className="button compact"
                          type="button"
                          onClick={() =>
                            triggerDocumentDownload(
                              supabase,
                              item.file_path,
                              item.file_name || item.title || "syllabus",
                              item.drive_url || ""
                            ).catch((err) => setError(`Download failed: ${err.message}`))
                          }
                          title="Download syllabus"
                        >
                          <Download size={13} /> Download
                        </button>
                      )}
                      {item.drive_url && (
                    <a
                      className="button compact"
                      href={item.drive_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in new Google tab (Trainer)"
                    >
                      <ExternalLink size={13} /> Open Tab
                    </a>
                  )}
                  <button
                    className="button compact"
                    type="button"
                    onClick={() => setEditingMaterial(item)}
                    title="Edit syllabus"
                  >
                    <Pencil size={12} /> Edit
                  </button>
                  <button
                    className="button compact danger-outline"
                    type="button"
                    onClick={() => handleDeleteMaterial(item)}
                    title="Delete syllabus"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </article>
            );
          })}

          {!filteredSyllabi.length && (
            <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
              <BookOpen size={24} />
              <strong>
                {activeFilterCourse
                  ? `No syllabus uploaded for ${activeFilterCourse.code} yet`
                  : "No course syllabi uploaded yet"}
              </strong>
              <span>
                {activeFilterCourse
                  ? `Upload a PDF outline or Google Drive link for ${activeFilterCourse.name}.`
                  : "Use the button above to upload and distribute a syllabus for your courses."}
              </span>
              {activeFilterCourse && (
                <button
                  className="button primary compact"
                  type="button"
                  style={{ marginTop: "8px" }}
                  onClick={() => {
                    setSyllabusCourseId(activeFilterCourse.id);
                    setShowSyllabusModal(true);
                  }}
                >
                  <Plus size={14} /> Upload Syllabus for {activeFilterCourse.code}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 5: Materials & Drive Files
  // ----------------------------------------------------
  function renderMaterialsAndDrive() {
    const myMaterials = materials.filter(
      (m) => myTrainerCourseIds.has(m.course_id) || m.uploaded_by === activeTrainerId
    );
    const myDownloadRequests = downloadRequests.filter((r) => !r.request_hidden && myAssignedStudentIds.has(r.student_id));
    const pendingRequests = myDownloadRequests.filter((r) => r.status === "pending");
    const studentUploadedDocs = myTrainerSubmissions.filter((s) => s.file_path || s.submission_link);
    const pendingEvalUploadsCount = studentUploadedDocs.filter((s) => s.grade === null || s.grade === undefined).length;
    const filteredStudentUploadedDocs = studentUploadedDocs.filter((sub) => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const student = studentsById[sub.student_id];
      const assignment = assignments.find((a) => a.id === sub.assignment_id);
      const course = coursesById[assignment?.course_id];
      const fName = sub.file_path ? getSubmissionFileName(sub.file_path, "") : "";
      return (
        student?.full_name?.toLowerCase().includes(q) ||
        student?.email?.toLowerCase().includes(q) ||
        assignment?.title?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q) ||
        fName.toLowerCase().includes(q)
      );
    });
    const filteredMaterials = myMaterials.filter((m) => {
      if (selectedMaterialCategoryFilter !== "all" && m.category !== selectedMaterialCategoryFilter) {
        return false;
      }
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const course = coursesById[m.course_id];
      return (
        m.title?.toLowerCase().includes(q) ||
        m.description?.toLowerCase().includes(q) ||
        m.category?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q)
      );
    });

    return (
      <div className="trainer-materials-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Cloud Storage &amp; Documents</div>
            <h1>Drive &amp; Course Materials</h1>
            <p>Upload class notes, practice data sets, projects, review student uploaded submissions, and approve download requests.</p>
          </div>
          <div className="heading-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => setShowMaterialModal(true)}
            >
              <Plus size={15} /> Upload Material / Link Drive
            </button>
          </div>
        </div>

        {/* Sub-Tabs: Materials vs Student Submissions vs Download Requests */}
        <div className="portal-tabs" role="tablist" style={{ marginBottom: "18px" }}>
          <button
            className={`portal-tab ${materialActiveSubTab === "files" ? "active" : ""}`}
            type="button"
            onClick={() => setMaterialActiveSubTab("files")}
          >
            <span className="festive-tab-icon"><HardDrive size={15} /></span>
            <span>Materials ({myMaterials.length})</span>
          </button>
          <button
            className={`portal-tab ${materialActiveSubTab === "submissions" ? "active" : ""}`}
            type="button"
            onClick={() => setMaterialActiveSubTab("submissions")}
          >
            <span className="festive-tab-icon"><Upload size={15} /></span>
            <span>Student Upload ({studentUploadedDocs.length})</span>
            {pendingEvalUploadsCount > 0 && (
              <span className="portal-tab-count pending">{pendingEvalUploadsCount}</span>
            )}
          </button>
          <button
            className={`portal-tab ${materialActiveSubTab === "requests" ? "active" : ""}`}
            type="button"
            onClick={() => setMaterialActiveSubTab("requests")}
          >
            <span className="festive-tab-icon"><Download size={15} /></span>
            <span>Download Requests</span>
            {pendingRequests.length > 0 && (
              <span className="portal-tab-count pending">{pendingRequests.length}</span>
            )}
          </button>
        </div>

        {materialActiveSubTab === "submissions" ? (
          <div className="card" style={{ padding: "16px" }}>
            <div style={{ marginBottom: "14px" }}>
              <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
                Student Uploaded Documents &amp; Links ({studentUploadedDocs.length})
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
                Preview files or links submitted by your students and evaluate them directly.
              </p>
            </div>

            {filteredStudentUploadedDocs.length > 0 ? (
              <>
                <div className="table-scroll trainer-desktop-table" style={{ overflowX: "auto" }}>
                  <table className="admin-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left", padding: "10px 14px" }}>Student</th>
                      <th style={{ textAlign: "left", padding: "10px 14px" }}>Assignment / Course</th>
                      <th style={{ textAlign: "left", padding: "10px 14px" }}>Submitted File / Link</th>
                      <th style={{ textAlign: "left", padding: "10px 14px" }}>Submitted</th>
                      <th style={{ textAlign: "left", padding: "10px 14px" }}>Evaluation</th>
                      <th style={{ textAlign: "right", padding: "10px 14px" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudentUploadedDocs.map((sub) => {
                      const student = studentsById[sub.student_id];
                      const assignment = assignments.find((a) => a.id === sub.assignment_id);
                      const course = coursesById[assignment?.course_id];
                      const cleanName = sub.file_path
                        ? getSubmissionFileName(sub.file_path, "Submitted File")
                        : "External Link";
                      const maxMarks = Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100;

                      return (
                        <tr key={sub.id} style={{ borderBottom: "1px solid var(--line)" }}>
                          <td style={{ padding: "10px 14px" }}>
                            <strong style={{ fontSize: "13px", display: "block" }}>
                              {student?.full_name || "Student"}
                            </strong>
                            <small style={{ color: "var(--muted)" }}>{student?.email || ""}</small>
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <strong style={{ fontSize: "13px", display: "block" }}>
                              {assignment?.title || "Coursework Assignment"}
                            </strong>
                            {course && (
                              <small style={{ color: "var(--muted)" }}>
                                {course.code} · {course.name}
                              </small>
                            )}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <FileText size={14} style={{ color: "var(--blue)", flexShrink: 0 }} />
                              <span style={{ fontSize: "12.5px", fontWeight: 600 }}>{cleanName}</span>
                            </div>
                            <small style={{ color: "var(--muted)", fontSize: "11px" }}>
                              {sub.submission_type || (sub.file_path ? "File Upload" : "Link")}
                            </small>
                          </td>
                          <td style={{ padding: "10px 14px", fontSize: "12px", color: "var(--muted)" }}>
                            {formatDateTime(sub.submitted_at, "Recently")}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            {sub.grade !== null && sub.grade !== undefined ? (
                              <span className="badge green" style={{ fontSize: "11px", fontWeight: 700 }}>
                                {sub.grade} / {maxMarks} pts
                              </span>
                            ) : (
                              <span className="badge amber" style={{ fontSize: "11px" }}>
                                Pending Evaluation
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                              <button
                                className="button primary compact"
                                type="button"
                                onClick={() =>
                                  setEvaluatingSubmission({
                                    assignment: assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 },
                                    student: student || { id: sub.student_id, full_name: "Student", email: "" },
                                    submission: sub,
                                    course,
                                  })
                                }
                              >
                                <Eye size={12} /> View &amp; Evaluate
                              </button>
                              {sub.file_path && (
                                <button
                                  className="button compact"
                                  type="button"
                                  onClick={() => handleDownloadSubmissionFile(sub.file_path)}
                                  title="Download submitted file"
                                >
                                  <Download size={12} />
                                </button>
                              )}
                              {sub.file_path && (
                                <button
                                  className="button compact danger"
                                  type="button"
                                  onClick={() => handleDeleteStudentSubmissionFile(sub)}
                                  title="Delete uploaded file"
                                  aria-label={`Delete ${cleanName}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>

                {/* Mobile Cards for Student Submissions */}
                <div className="trainer-mobile-list">
                  {filteredStudentUploadedDocs.map((sub) => {
                    const student = studentsById[sub.student_id];
                    const assignment = assignments.find((a) => a.id === sub.assignment_id);
                    const course = coursesById[assignment?.course_id];
                    const cleanName = sub.file_path
                      ? getSubmissionFileName(sub.file_path, "Submitted File")
                      : "External Link";
                    const maxMarks = Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100;

                    return (
                      <article key={`mob-doc-${sub.id}`} className="trainer-mobile-card">
                        <div className="trainer-mobile-card-head">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong style={{ fontSize: "14px", color: "var(--ink)", display: "block" }}>
                              {student?.full_name || "Student"}
                            </strong>
                            <small style={{ color: "var(--muted)", fontSize: "12px", wordBreak: "break-all" }}>
                              {assignment?.title || "Coursework Assignment"} {course ? `· ${course.code}` : ""}
                            </small>
                          </div>
                          {sub.grade !== null && sub.grade !== undefined ? (
                            <span className="badge green" style={{ fontSize: "11px", fontWeight: 700 }}>
                              {sub.grade} / {maxMarks} pts
                            </span>
                          ) : (
                            <span className="badge amber" style={{ fontSize: "11px" }}>Pending</span>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px", background: "#f8fafc", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--line)" }}>
                          <FileText size={14} style={{ color: "var(--blue)", flexShrink: 0 }} />
                          <span style={{ fontWeight: 600, overflowWrap: "anywhere", flex: 1 }}>{cleanName}</span>
                          <small style={{ color: "var(--muted)", flexShrink: 0 }}>{formatDateTime(sub.submitted_at, "Recently")}</small>
                        </div>

                        <div className="trainer-mobile-card-actions">
                          <button
                            className="button primary compact"
                            type="button"
                            onClick={() =>
                              setEvaluatingSubmission({
                                assignment: assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 },
                                student: student || { id: sub.student_id, full_name: "Student", email: "" },
                                submission: sub,
                                course,
                              })
                            }
                          >
                            <Eye size={12} /> View &amp; Evaluate
                          </button>
                          {sub.file_path && (
                            <button
                              className="button compact"
                              type="button"
                              onClick={() => handleDownloadSubmissionFile(sub.file_path)}
                              title="Download submitted file"
                            >
                              <Download size={12} /> Download
                            </button>
                          )}
                          {sub.file_path && (
                            <button
                              className="button compact danger"
                              type="button"
                              onClick={() => handleDeleteStudentSubmissionFile(sub)}
                              title="Delete uploaded file"
                            >
                              <Trash2 size={12} /> Delete
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="card portal-empty">
                <Upload size={22} />
                <span>
                  {studentUploadedDocs.length
                    ? "No submissions match your search."
                    : "No student files or links have been submitted yet."}
                </span>
              </div>
            )}
          </div>
        ) : materialActiveSubTab === "requests" ? (
          /* Download Requests Management */
          <div className="card" style={{ padding: "16px" }}>
            <h2 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 12px" }}>
              Student Download Requests ({myDownloadRequests.length})
            </h2>

            <div className="table-scroll trainer-desktop-table" style={{ overflowX: "auto" }}>
              <table className="admin-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "10px 14px" }}>Student</th>
                    <th style={{ textAlign: "left", padding: "10px 14px" }}>Material / Note</th>
                    <th style={{ textAlign: "left", padding: "10px 14px" }}>Reason</th>
                    <th style={{ textAlign: "left", padding: "10px 14px" }}>Status</th>
                    <th style={{ textAlign: "right", padding: "10px 14px" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {myDownloadRequests.map((req) => {
                    const student = studentsById[req.student_id];
                    const mat = materials.find((m) => m.id === req.material_id);
                    const isPending = req.status === "pending";

                    return (
                      <tr key={req.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "10px 14px" }}>
                          <strong style={{ fontSize: "13px" }}>{student?.full_name || student?.email || "Student"}</strong>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{ fontSize: "13px", fontWeight: 600 }}>{mat?.title || "Document"}</span>
                          <br />
                          <small style={{ color: "var(--muted)" }}>{mat?.category || "File"}</small>
                        </td>
                        <td style={{ padding: "10px 14px", fontSize: "12px", color: "var(--muted)" }}>
                          {req.reason || "No reason given"}
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span className={`portal-status ${req.status}`}>
                            {req.status === "approved" ? "Approved" : req.status === "rejected" ? "Declined" : "Pending"}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "right" }}>
                          {isPending ? (
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                className="button primary compact"
                                type="button"
                                onClick={() => handleReviewDownloadRequest(req.id, "approved", student?.full_name || student?.email)}
                              >
                                <Check size={12} /> Approve
                              </button>
                              <button
                                className="button compact"
                                type="button"
                                onClick={() => handleReviewDownloadRequest(req.id, "rejected", student?.full_name || student?.email)}
                              >
                                Decline
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: "12px", color: "var(--muted)" }}>Reviewed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!myDownloadRequests.length && (
                <div className="card portal-empty">
                  <Download size={22} />
                  <span>No download requests from students.</span>
                </div>
              )}
            </div>

            {/* Mobile Cards for Download Requests */}
            <div className="trainer-mobile-list">
              {myDownloadRequests.map((req) => {
                const student = studentsById[req.student_id];
                const mat = materials.find((m) => m.id === req.material_id);
                const isPending = req.status === "pending";
                return (
                  <article key={`mob-req-${req.id}`} className="trainer-mobile-card">
                    <div className="trainer-mobile-card-head">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ fontSize: "14px", color: "var(--ink)", display: "block" }}>
                          {student?.full_name || student?.email || "Student"}
                        </strong>
                        <small style={{ color: "var(--muted)", fontSize: "12px" }}>
                          {mat?.title || "Document"} · {mat?.category || "File"}
                        </small>
                      </div>
                      <span className={`portal-status ${req.status}`}>
                        {req.status === "approved" ? "Approved" : req.status === "rejected" ? "Declined" : "Pending"}
                      </span>
                    </div>
                    {req.reason && (
                      <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>{req.reason}</p>
                    )}
                    {isPending && (
                      <div className="trainer-mobile-card-actions">
                        <button
                          className="button primary compact"
                          type="button"
                          onClick={() => handleReviewDownloadRequest(req.id, "approved", student?.full_name || student?.email)}
                        >
                          <Check size={12} /> Approve
                        </button>
                        <button
                          className="button compact"
                          type="button"
                          onClick={() => handleReviewDownloadRequest(req.id, "rejected", student?.full_name || student?.email)}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
              {!myDownloadRequests.length && (
                <div className="card portal-empty">
                  <Download size={22} />
                  <span>No download requests from students.</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Materials List */
          <div>
            {/* Category Filter Pills */}
            <div className="trainer-chip-strip" style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "16px", alignItems: "center" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)", marginRight: "4px" }}>
                <Filter size={13} style={{ display: "inline", verticalAlign: "middle" }} /> Category:
              </span>
              {["all", ...MATERIAL_CATEGORIES].map((cat) => {
                const label = cat === "all" ? "All Categories" : cat;
                const count = cat === "all" ? myMaterials.length : myMaterials.filter((m) => m.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedMaterialCategoryFilter(cat)}
                    style={{
                      fontSize: "11.5px",
                      fontWeight: selectedMaterialCategoryFilter === cat ? 700 : 500,
                      padding: "3px 10px",
                      borderRadius: "20px",
                      border: selectedMaterialCategoryFilter === cat ? "1px solid #4f46e5" : "1px solid var(--line)",
                      background: selectedMaterialCategoryFilter === cat ? "#eef2ff" : "#fff",
                      color: selectedMaterialCategoryFilter === cat ? "#4f46e5" : "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    {label} ({count})
                  </button>
                );
              })}
            </div>

            {/* Grid */}
            <div className="trainer-responsive-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredMaterials.map((mat) => {
                const course = coursesById[mat.course_id];
                const isDrive = !!mat.drive_url;

                return (
                  <article className="card panel" key={mat.id} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
                        <span className="badge blue" style={{ fontSize: "11px" }}>{course?.code || "Campus-wide"}</span>
                        <span className="badge-view-only" style={{ background: isDrive ? "#eef2ff" : "#f1f5f9", color: isDrive ? "#4f46e5" : "#475569", fontSize: "11px" }}>
                          {mat.category || (isDrive ? "Google Drive" : "PDF Document")}
                        </span>
                      </div>

                      <h3 style={{ fontSize: "15.5px", fontWeight: 700, margin: "0 0 4px", color: "var(--ink)" }}>{mat.title}</h3>
                      <p style={{ fontSize: "12.5px", color: "var(--muted)", margin: "0 0 10px", lineHeight: 1.4 }}>
                        {mat.description || "No overview provided."}
                      </p>
                    </div>

                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: "10px", alignItems: "center" }}>
                      <button
                        className="button primary compact"
                        type="button"
                        onClick={() =>
                          openDocumentViewer({
                            title: mat.title,
                            subtitle: course ? `${course.code} · ${mat.category}` : mat.category,
                            url: mat.drive_url,
                            filePath: mat.file_path,
                            fileName: mat.file_name,
                            fileType: mat.file_type,
                            bodyText: mat.description || "",
                          })
                        }
                      >
                        <Eye size={12} /> View Document
                      </button>
                      {(mat.file_path || mat.drive_url) && (
                        <button
                          className="button compact"
                          type="button"
                          onClick={() =>
                            triggerDocumentDownload(
                              supabase,
                              mat.file_path,
                              mat.file_name || mat.title || "material",
                              mat.drive_url || ""
                            ).catch((err) => setError(`Download failed: ${err.message}`))
                          }
                          title="Download document"
                        >
                          <Download size={12} /> Download
                        </button>
                      )}
                      {mat.drive_url && (
                        <a
                          className="button compact"
                          href={mat.drive_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open Drive directly (Trainer)"
                        >
                          <ExternalLink size={12} /> Open Tab
                        </a>
                      )}
                      <button
                        className="button compact"
                        type="button"
                        onClick={() => setEditingMaterial(mat)}
                        title="Edit material details"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        className="quiet-icon danger-icon"
                        type="button"
                        onClick={() => handleDeleteMaterial(mat)}
                        title="Delete material"
                        aria-label={`Delete ${mat.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </article>
                );
              })}

              {!filteredMaterials.length && (
                <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
                  <HardDrive size={22} />
                  <span>No materials found in this category.</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Upload Material Modal */}
        {showMaterialModal && (
          <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowMaterialModal(false); }}>
            <div className="modal" style={{ maxWidth: "560px" }}>
              <div className="modal-heading">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", background: "#eef2ff", color: "#4f46e5" }}>
                    <HardDrive size={18} />
                  </span>
                  <div>
                    <h2>Upload / Link Material</h2>
                    <p>Add class notes, practice data sets, projects, or study guides.</p>
                  </div>
                </div>
                <button type="button" className="quiet-icon" onClick={() => setShowMaterialModal(false)}><X size={18} /></button>
              </div>

              <form onSubmit={handleUploadMaterial} style={{ marginTop: "16px" }}>
                <div className="trainer-source-toggle" style={{ display: "flex", gap: "10px", marginBottom: "14px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`button ${matSource === "upload" ? "primary" : ""}`}
                    onClick={() => setMatSource("upload")}
                    style={{ flex: 1 }}
                  >
                    <Upload size={14} /> Upload File (PDF)
                  </button>
                  <button
                    type="button"
                    className={`button ${matSource === "drive" ? "primary" : ""}`}
                    onClick={() => setMatSource("drive")}
                    style={{ flex: 1 }}
                  >
                    <Link2 size={14} /> Google Drive Link
                  </button>
                </div>

                <label className="form-field">
                  <span>Material Title *</span>
                  <input
                    required
                    placeholder="e.g. Week 2 Practice Data Sets, Project Brief"
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                  />
                </label>

                <div className="form-grid-2" style={{ marginTop: "12px" }}>
                  <label className="form-field">
                    <span>Category</span>
                    <select value={matCategory} onChange={(e) => setMatCategory(e.target.value)}>
                      {MATERIAL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Subject / Course</span>
                    <select value={matCourseId} onChange={(e) => setMatCourseId(e.target.value)}>
                      <option value="">General / Campus-wide</option>
                      {myTrainerCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          [{c.code}] {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {matSource === "upload" ? (
                  <label className="form-field" style={{ marginTop: "12px" }}>
                    <span>Select File (PDF / Document) *</span>
                    <input
                      type="file"
                      required
                      accept=".pdf,.doc,.docx,.csv,.xlsx,.zip"
                      onChange={(e) => setMatFile(e.target.files[0] || null)}
                    />
                  </label>
                ) : (
                  <label className="form-field" style={{ marginTop: "12px" }}>
                    <span>Google Drive / Docs Link *</span>
                    <input
                      type="url"
                      required
                      placeholder="https://drive.google.com/... or https://docs.google.com/..."
                      value={matDriveUrl}
                      onChange={(e) => setMatDriveUrl(e.target.value)}
                    />
                  </label>
                )}

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Description / Instructions</span>
                  <textarea
                    rows={3}
                    placeholder="Provide overview, reading goals, or practice objectives..."
                    value={matDescription}
                    onChange={(e) => setMatDescription(e.target.value)}
                  />
                </label>

                {/* Target Students Selection */}
                <div style={{ marginTop: "12px", padding: "10px", background: "#f8fafc", borderRadius: "8px", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink)" }}>
                      Grant Access to Students ({matSelectedStudentIds.length} selected)
                    </span>
                    <button
                      type="button"
                      className="button compact"
                      style={{ fontSize: "11px" }}
                      onClick={() => setMatSelectedStudentIds(Array.from(myAssignedStudentIds))}
                    >
                      Select My Assigned ({myAssignedStudents.length})
                    </button>
                  </div>
                  <div style={{ maxHeight: "130px", overflowY: "auto" }}>
                    {myAssignedStudents.map((s) => (
                      <label key={s.id} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", padding: "3px 0", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={matSelectedStudentIds.includes(s.id)}
                          onChange={(e) => {
                            if (e.target.checked) setMatSelectedStudentIds((prev) => [...prev, s.id]);
                            else setMatSelectedStudentIds((prev) => prev.filter((id) => id !== s.id));
                          }}
                        />
                        <span>{s.full_name || s.email}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="form-actions" style={{ marginTop: "18px" }}>
                  <button className="button" type="button" onClick={() => setShowMaterialModal(false)}>Cancel</button>
                  <button className="button primary" disabled={busy}>
                    <Plus size={14} /> {busy ? "Saving..." : "Save Material"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 5: Tests & Assessments
  // ----------------------------------------------------
  function renderTests() {
    if (previewingTrainerQuiz) {
      return (
        <ProctoredExamRunner
          assessment={previewingTrainerQuiz.test}
          questions={previewingTrainerQuiz.questions}
          studentProfile={
            previewingTrainerQuiz.student
              ? { full_name: previewingTrainerQuiz.student.full_name || previewingTrainerQuiz.student.email }
              : { full_name: activeTrainer?.full_name || "Trainer Preview" }
          }
          initialAttempt={previewingTrainerQuiz.attempt || null}
          initialStage={previewingTrainerQuiz.attempt ? "review" : "precheck"}
          previewMode={true}
          onClose={() => setPreviewingTrainerQuiz(null)}
          onToast={setToast}
        />
      );
    }

    const filteredTests = myTrainerAssessments.filter((a) => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      const course = coursesById[a.course_id];
      return (
        a.title?.toLowerCase().includes(q) ||
        a.description?.toLowerCase().includes(q) ||
        course?.name?.toLowerCase().includes(q) ||
        course?.code?.toLowerCase().includes(q)
      );
    });

    const myAttempts = assessmentAttempts.filter((att) => myAssignedStudentIds.has(att.student_id));

    return (
      <div className="trainer-tests-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Assessments &amp; Evaluations</div>
            <h1>Tests &amp; Quizzes</h1>
            <p>
              Assign tests, exam portals, and quizzes to your assigned students. Changes replicate to student profiles in real time.
            </p>
          </div>
          <div className="heading-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              className="button primary"
              type="button"
              onClick={() => {
                openCreateTestModal(false);
                if (courseDrilldownId && courseDrilldownId !== "__general__" && courseDrilldownId !== "__all__") {
                  setTestCourseId(courseDrilldownId);
                }
              }}
            >
              <Plus size={15} /> Create New Test
            </button>
            <button
              className="button"
              type="button"
              onClick={() => {
                setSelectedTestToAssign(myTrainerAssessments[0] || null);
                setTestTargetStudentIds(Array.from(myAssignedStudentIds));
                setShowAssignTestModal(true);
              }}
            >
              <Users size={15} /> Assign Test to Students
            </button>
          </div>
        </div>

        <CourseDrilldownShell
          moduleKey="tests"
          courses={myTrainerCourses}
          fallbackCourses={courses}
          items={filteredTests}
          selectedCourseId={courseDrilldownId}
          onSelectCourse={setCourseDrilldownId}
          searchQuery={query}
          onLinkUnlinkedToCourse={(targetCourseId, unlinkedItems) =>
            handleLinkUnlinkedToCourse("assessments", targetCourseId, unlinkedItems, "test")
          }
        >

        {/* Metric Summary */}
        <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Available Tests</span>
              <span className="metric-icon blue"><ClipboardList size={17} /></span>
            </div>
            <div className="metric-value">{myTrainerAssessments.length}</div>
            <div className="metric-foot">{myTrainerAssessments.length === 1 ? "1 active test in curriculum" : `${myTrainerAssessments.length} active tests in curriculum`}</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>My Assigned Students</span>
              <span className="metric-icon green"><Users size={17} /></span>
            </div>
            <div className="metric-value">{myAssignedStudents.length}</div>
            <div className="metric-foot">Eligible for test targeting</div>
            <KpiTimestampFooter />
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Completed Attempts</span>
              <span className="metric-icon purple"><CheckCircle2 size={17} /></span>
            </div>
            <div className="metric-value">{myAttempts.length}</div>
            <div className="metric-foot">Evaluations from your students</div>
            <KpiTimestampFooter />
          </article>
        </section>

        {/* Tests Grid */}
        <div className="trainer-responsive-grid-wide grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filterItemsByCourseSelection(filteredTests, courseDrilldownId).map((test) => {
            const course = coursesById[test.course_id];
            const testRecipients = assessmentRecipients.filter((r) => r.assessment_id === test.id);
            const myAssignedCount = myAssignedStudents.filter((s) =>
              testRecipients.some((r) => r.student_id === s.id)
            ).length;

            const canViewAllAttemptsForTest =
              test.trainer_id === activeTrainerId ||
              test.created_by === activeTrainerId ||
              myTrainerCourseIds.has(test.course_id);
            const testAttemptsForMyStudents = assessmentAttempts.filter(
              (att) =>
                att.assessment_id === test.id &&
                (myAssignedStudentIds.has(att.student_id) || canViewAllAttemptsForTest)
            );

            return (
              <article
                className="card panel"
                key={test.id}
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
                    <span className="badge blue" style={{ fontSize: "11px", fontWeight: 700 }}>
                      {course ? course.code : "Unlinked"}
                    </span>
                    <span className="badge green" style={{ fontSize: "11px", fontWeight: 600 }}>
                      {myAssignedCount} of {myAssignedStudents.length} Assigned
                    </span>
                  </div>

                  {myTrainerCourses.length > 0 && (
                    <div className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 dark:border-slate-700/80 dark:bg-slate-800/50">
                      <Link2 size={12} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <select
                        aria-label={`Link ${test.title} to course`}
                        value={test.course_id || ""}
                        disabled={busy || linkingItemId === test.id}
                        onChange={(e) => handleLinkSingleItemCourse("assessments", test, e.target.value)}
                        className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-slate-700 outline-none dark:text-slate-200"
                      >
                        <option value="">Unlinked (No Course)</option>
                        {myTrainerCourses.map((c) => (
                          <option key={c.id} value={c.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                            {c.code ? `${c.code} · ` : ""}{c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <h3 style={{ fontSize: "16px", margin: "0 0 6px", color: "var(--ink)", fontWeight: 700 }}>
                    {test.title}
                  </h3>

                  {test.description && (
                    <p style={{ fontSize: "13px", color: "var(--muted)", margin: "0 0 12px", lineHeight: 1.4 }}>
                      {test.description}
                    </p>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", fontSize: "12px", color: "var(--muted)", marginBottom: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <CalendarClock size={13} />
                      <span>Due {test.due_at ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(test.due_at)) : "Open deadline"}</span>
                    </div>
                    {test.external_url ? (
                      <span className="badge trainer-external-exam-badge">
                        External Exam Link
                      </span>
                    ) : (
                      <>
                        <span className="proctor-spec-chip">
                          <Clock3 size={11} /> {test.duration_minutes || 30}m
                        </span>
                        <span className="proctor-spec-chip">
                          <Camera size={11} />{" "}
                          {test.require_camera
                            ? test.allow_camera_off
                              ? "Cam (Off Allowed)"
                              : "Cam Locked ON"
                            : "No Cam"}
                        </span>
                        <span className="proctor-spec-chip">
                          <Monitor size={11} />{" "}
                          {test.track_tab_switches !== false
                            ? `Tab Limit: ${test.max_tab_switches || 3}`
                            : "Tab Tracking Off"}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Student Submissions List for this test */}
                  {testAttemptsForMyStudents.length > 0 && (
                    <div style={{ marginTop: "10px", padding: "10px", background: "var(--canvas)", borderRadius: "8px", border: "1px solid var(--line)" }}>
                      <strong style={{ fontSize: "11.5px", color: "var(--muted)", textTransform: "uppercase", display: "block", marginBottom: "6px" }}>
                        Recent Student Submissions ({testAttemptsForMyStudents.length})
                      </strong>
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                        {testAttemptsForMyStudents.map((att) => {
                          const s = studentsById[att.student_id];
                          const pct = Math.round((att.score / (att.max_score || 100)) * 100);
                          return (
                            <div key={att.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "12px", flexWrap: "wrap" }}>
                              <div>
                                <span style={{ fontWeight: 600, color: "var(--ink)" }}>{s?.full_name || att.student_name || s?.email || "Student"}</span>
                                {!test.external_url && (
                                  <small style={{ display: "block", color: "var(--muted)", fontSize: "11px" }}>
                                    {formatSeconds(att.time_taken_seconds)} · Switches: {att.tab_switch_count ?? 0} · {att.camera_status || "Off"}
                                  </small>
                                )}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <span className={`badge ${pct >= (test.passing_percentage || 50) ? "green" : "rose"}`} style={{ fontSize: "11px", padding: "1px 6px" }}>
                                  {att.score} / {att.max_score} pts ({pct}%)
                                </span>
                                {!test.external_url && (
                                  <button
                                    type="button"
                                    className="button compact"
                                    style={{ minHeight: "24px", padding: "2px 7px", fontSize: "11px" }}
                                    onClick={() => handleTrainerOpenQuizPreview(test, att, s)}
                                  >
                                    Review
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="card-actions trainer-test-card-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "14px", borderTop: "1px solid var(--line)", paddingTop: "12px" }}>
                  <button
                    className="button primary compact"
                    type="button"
                    onClick={() => {
                      setSelectedTestToAssign(test);
                      const currentAssigned = testRecipients
                        .filter((r) => myAssignedStudentIds.has(r.student_id))
                        .map((r) => r.student_id);
                      setTestTargetStudentIds(currentAssigned.length > 0 ? currentAssigned : Array.from(myAssignedStudentIds));
                      setShowAssignTestModal(true);
                    }}
                  >
                    <Users size={13} /> Manage / Assign Students
                  </button>

                  {test.external_url ? (
                    <button
                      className="button compact"
                      type="button"
                      onClick={() =>
                        setViewingDoc({
                          title: test.title,
                          subtitle: `Assessment · ${course?.name || "General"}`,
                          url: test.external_url,
                        })
                      }
                    >
                      <Eye size={13} /> Preview
                    </button>
                  ) : (
                    <button
                      className="button compact"
                      type="button"
                      disabled={busy}
                      onClick={() => handleTrainerOpenQuizPreview(test)}
                    >
                      <Play size={13} /> Preview Quiz
                    </button>
                  )}

                  <button
                    className="button compact"
                    type="button"
                    onClick={() => setEditingTrainerTest(test)}
                    title="Edit test details, questions & proctoring settings"
                  >
                    <Pencil size={13} /> Edit
                  </button>

                  <button
                    className="button compact danger-outline"
                    type="button"
                    title="Delete test"
                    onClick={() => handleDeleteTest(test.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </article>
            );
          })}

          {!filterItemsByCourseSelection(filteredTests, courseDrilldownId).length && (
            <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
              <ClipboardList size={26} />
              <strong>No tests posted yet</strong>
              <span>Create a test or quiz for students in this course.</span>
              <button
                type="button"
                className="button primary compact"
                style={{ marginTop: "8px" }}
                onClick={() => {
                  openCreateTestModal(false);
                  if (courseDrilldownId && courseDrilldownId !== "__general__" && courseDrilldownId !== "__all__") {
                    setTestCourseId(courseDrilldownId);
                  }
                }}
              >
                <Plus size={14} /> Create First Test
              </button>
            </div>
          )}
        </div>
        </CourseDrilldownShell>
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 6: Messages & Chat
  // ----------------------------------------------------
  function renderMessages() {
    const msgQ = (messageSearch || query || "").trim().toLowerCase();
    const myConversations = conversations.filter((c) => {
      if (!(myAssignedStudentIds.has(c.student_id) || c.trainer_id === activeTrainerId)) return false;
      if (!msgQ) return true;
      const stu = studentsById[c.student_id];
      return `${c.subject || ""} ${stu?.full_name || ""} ${stu?.email || ""}`.toLowerCase().includes(msgQ);
    });

    return (
      <div className="trainer-messages-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Direct Messaging</div>
            <h1>Student Conversations</h1>
            <p>Send and receive direct real-time messages with students.</p>
          </div>
          <div className="heading-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => setShowNewMsgModal(true)}
            >
              <Plus size={14} /> New Message
            </button>
          </div>
        </div>

        {/* Split Inbox Layout */}
        <div className="card admin-inbox trainer-inbox grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Threads Column */}
          <aside className="thread-list">
            <div className="thread-list-heading" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
              <strong>Student Threads</strong>
              <span className="day-label">{myConversations.length} total</span>
            </div>
            <div className="trainer-msg-search-wrap">
              <label className="search-box trainer-msg-search-box">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search threads or student…"
                  value={messageSearch}
                  onChange={(e) => setMessageSearch(e.target.value)}
                />
              </label>
            </div>

            <div className="trainer-thread-scroll" style={{ overflowY: "auto", maxHeight: "480px" }}>
              {myConversations.map((thread) => {
                const student = studentsById[thread.student_id];
                const isSelected = thread.id === selectedConversationId;

                return (
                  <button
                    key={thread.id}
                    type="button"
                    className={`message-row ${isSelected ? "active" : ""}`}
                    onClick={() => setSelectedConversationId(thread.id)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "12px 14px",
                      background: isSelected ? "#eef2ff" : "transparent",
                      borderBottom: "1px solid var(--line)",
                      borderLeft: isSelected ? "3px solid #4f46e5" : "3px solid transparent",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <span className="student-avatar" style={{ width: "32px", height: "32px", fontSize: "11px", flexShrink: 0 }}>
                      {(student?.full_name || student?.email || "S").slice(0, 1).toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ fontSize: "13px", color: "var(--ink)", display: "block", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                        {student?.full_name || student?.email || "Student"}
                      </strong>
                      <span style={{ fontSize: "12px", color: "var(--muted)", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", display: "block" }}>
                        {thread.subject}
                      </span>
                    </div>
                  </button>
                );
              })}

              {!myConversations.length && (
                <div style={{ padding: "24px 16px", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
                  No active student conversations. Start one using New Message.
                </div>
              )}
            </div>
          </aside>

          {/* Active Conversation Pane */}
          <main className="thread-chat-pane" style={{ display: "flex", flexDirection: "column", height: "100%" }}>
            {selectedConversationId ? (
              <>
                {/* Chat Header */}
                <div className="trainer-chat-header" style={{ padding: "12px 18px", borderBottom: "1px solid var(--line)", background: "#fafafa", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: "14px", color: "var(--ink)", display: "block", overflowWrap: "anywhere" }}>
                      {conversations.find((c) => c.id === selectedConversationId)?.subject || "Conversation"}
                    </strong>
                    <small style={{ color: "var(--muted)" }}>
                      Student: {studentsById[conversations.find((c) => c.id === selectedConversationId)?.student_id]?.full_name || "Student"}
                    </small>
                  </div>
                </div>

                {/* Messages Stream */}
                <div
                  ref={chatScrollRef}
                  className="trainer-chat-messages"
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    maxHeight: "380px",
                  }}
                >
                  {messages.map((msg) => {
                    const isMe = msg.sender_id === user.id;

                    return (
                      <div
                        key={msg.id}
                        className="trainer-chat-bubble-wrap"
                        style={{
                          alignSelf: isMe ? "flex-end" : "flex-start",
                          maxWidth: "75%",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: isMe ? "flex-end" : "flex-start",
                        }}
                      >
                        <div
                          style={{
                            padding: "10px 14px",
                            borderRadius: isMe ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                            background: isMe ? "#4f46e5" : "#f1f5f9",
                            color: isMe ? "#ffffff" : "var(--ink)",
                            fontSize: "13.5px",
                            lineHeight: 1.45,
                            wordBreak: "break-word",
                          }}
                        >
                          {msg.body}
                        </div>
                        <small style={{ fontSize: "10.5px", color: "var(--muted)", marginTop: "3px" }}>
                          {new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(msg.created_at))}
                        </small>
                      </div>
                    );
                  })}
                  {!messages.length && (
                    <div style={{ textAlign: "center", color: "var(--muted)", margin: "auto", fontSize: "13px" }}>
                      No messages yet in this thread. Say hello!
                    </div>
                  )}
                </div>

                {/* Message Input Box */}
                <form
                  onSubmit={handleSendMessage}
                  style={{
                    padding: "12px 16px",
                    borderTop: "1px solid var(--line)",
                    display: "flex",
                    gap: "8px",
                    background: "#ffffff",
                  }}
                >
                  <input
                    type="text"
                    placeholder="Type a message to the student…"
                    value={chatMessageText}
                    onChange={(e) => setChatMessageText(e.target.value)}
                    style={{ flex: 1, minWidth: 0, height: "40px", padding: "0 14px", borderRadius: "8px", border: "1px solid var(--line)", fontSize: "13.5px" }}
                  />
                  <button
                    className="button primary"
                    type="submit"
                    disabled={sendingMessage || !chatMessageText.trim()}
                    style={{ minHeight: "40px", padding: "0 18px" }}
                  >
                    <Send size={15} />
                    <span>Send</span>
                  </button>
                </form>
              </>
            ) : (
              <div style={{ display: "grid", placeItems: "center", height: "100%", padding: "40px", color: "var(--muted)", textAlign: "center" }}>
                <div>
                  <MessageSquare size={36} style={{ color: "#c7d2fe", marginBottom: "8px" }} />
                  <h3 style={{ fontSize: "16px", margin: "0 0 4px", color: "var(--ink)" }}>No conversation selected</h3>
                  <p style={{ margin: 0, fontSize: "13px" }}>Choose a conversation from the left or start a new message.</p>
                </div>
              </div>
            )}
          </main>
        </div>

        {/* New Message Dialog */}
        {showNewMsgModal && (
          <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowNewMsgModal(false); }}>
            <div className="modal" style={{ maxWidth: "480px" }}>
              <div className="modal-heading">
                <div>
                  <h2>Start New Student Conversation</h2>
                  <p>Send a message directly to any student.</p>
                </div>
                <button type="button" className="quiet-icon" onClick={() => setShowNewMsgModal(false)}><X size={18} /></button>
              </div>

              <form onSubmit={handleStartNewConversation} style={{ marginTop: "16px" }}>
                <label className="form-field">
                  <span>Select Student *</span>
                  <select
                    required
                    value={newMsgStudentId}
                    onChange={(e) => setNewMsgStudentId(e.target.value)}
                  >
                    <option value="">Choose student...</option>
                    {myAssignedStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name || s.email} ({s.email})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field" style={{ marginTop: "12px" }}>
                  <span>Subject / Topic *</span>
                  <input
                    required
                    placeholder="e.g. Question on Homework 2, Project Feedback"
                    value={newMsgSubject}
                    onChange={(e) => setNewMsgSubject(e.target.value)}
                  />
                </label>

                <div className="form-actions" style={{ marginTop: "18px" }}>
                  <button className="button" type="button" onClick={() => setShowNewMsgModal(false)}>Cancel</button>
                  <button className="button primary" disabled={busy}>
                    <Send size={14} /> Start Thread
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab 7: Students Directory
  // ----------------------------------------------------
  function renderStudents() {
    const listToFilter = myAssignedStudents;
    const todayStr = localDate();

    const filteredStudents = listToFilter.filter((s) => {
      const q = (trainerStudentSearch || query || "").trim();
      const studentCoursesText = enrollments
        .filter((e) => e.student_id === s.id && myTrainerCourseIds.has(e.course_id))
        .map((e) => {
          const c = coursesById[e.course_id];
          return c ? `${c.code} ${c.name}` : "";
        })
        .join(" ");
      const matchesSearch = matchesStudentQuery(s, q, "", [studentCoursesText]);

      const matchesTiming =
        trainerStudentTimingFilter === "all" ||
        (s.timing && s.timing.toLowerCase().includes(trainerStudentTimingFilter.toLowerCase()));

      return matchesSearch && matchesTiming;
    });

    const activeEnrollmentsCount = enrollments.filter(
      (e) => myAssignedStudentIds.has(e.student_id) && myTrainerCourseIds.has(e.course_id)
    ).length;

    const todayPresentCount = myAssignedStudents.filter((s) =>
      attendanceRecords.some((r) => r.student_id === s.id && r.attendance_date === todayStr && normalizeAttendanceStatus(r) === "present")
    ).length;

    return (
      <div className="trainer-students-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Student Roster</div>
            <h1>My Assigned Students</h1>
            <p>
              {myAssignedStudents.length} student{myAssignedStudents.length === 1 ? "" : "s"} specifically assigned to your mentorship and training programs.
            </p>
          </div>
          <div className="heading-actions">
            <button
              className={`button ${trainerStudentViewMode === "cards" ? "primary" : ""}`}
              type="button"
              onClick={() => setTrainerStudentViewMode("cards")}
              title="Card View"
            >
              <LayoutDashboard size={14} /> Cards
            </button>
            <button
              className={`button ${trainerStudentViewMode === "table" ? "primary" : ""}`}
              type="button"
              onClick={() => setTrainerStudentViewMode("table")}
              title="Table View"
            >
              <FileSpreadsheet size={14} /> Table
            </button>
          </div>
        </div>

        {/* High-level Summary KPI Cards */}
        <section className="student-admin-summary" style={{ marginBottom: "20px" }}>
          <article className="card summary-card summary-card-total">
            <span>Total Assigned</span>
            <strong>{myAssignedStudents.length}</strong>
          </article>
          <article className="card summary-card summary-card-approved">
            <span>Course Enrollments</span>
            <strong>{activeEnrollmentsCount}</strong>
          </article>
          <article className="card summary-card summary-card-pending">
            <span>Today's Check-ins</span>
            <strong>{todayPresentCount} Present</strong>
          </article>
        </section>

        {/* In-page Search & Filter Toolbar */}
        <div className="card student-admin-toolbar trainer-students-toolbar">
          <label className="search-box trainer-students-search">
            <Search size={15} />
            <input
              type="search"
              aria-label="Search assigned students"
              placeholder="Search by Student ID, name, email, or course..."
              value={trainerStudentSearch}
              onChange={(e) => setTrainerStudentSearch(e.target.value)}
            />
          </label>

          <div className="trainer-students-filter-row">
            <span className="trainer-students-filter-label">Timing:</span>
            <select
              value={trainerStudentTimingFilter}
              onChange={(e) => setTrainerStudentTimingFilter(e.target.value)}
              className="trainer-students-filter-select"
            >
              <option value="all">All Timings</option>
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
            </select>
            {trainerStudentSearch && (
              <button
                type="button"
                className="text-link"
                style={{ fontSize: "12px" }}
                onClick={() => setTrainerStudentSearch("")}
              >
                Clear search
              </button>
            )}
          </div>
        </div>

        {(() => {
          const partitionedDirectory = partitionStudentsByCompletion(
            filteredStudents,
            (s) => getTrainerStudentEnrollments(s.id)
          );

          const renderDirectoryStudentCard = (student) => {
            const studentEnrollments = getTrainerStudentEnrollments(student.id);
            const classComp = getStudentCompletionSummary(studentEnrollments, student);
            const studentCourses = studentEnrollments.map((e) => ({
              ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
              is_completed: Boolean(e.is_completed),
            }));
            const isAssigned = myAssignedStudentIds.has(student.id);
            const todayAtt = attendanceRecords.find(
              (r) => r.student_id === student.id && r.attendance_date === todayStr
            );

            return (
              <article key={student.id} className="card trainer-student-card">
                {/* Card Header */}
                <div className="trainer-student-card-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                    <span
                      className="student-avatar"
                      style={{
                        width: "42px",
                        height: "42px",
                        fontSize: "15px",
                        background: "#16a34a",
                        color: "#ffffff",
                        flexShrink: 0,
                        fontWeight: 700,
                      }}
                    >
                      {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="trainer-students-filter-row" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "15px", color: "var(--ink)" }}>
                          {student.full_name || "Student"}
                        </strong>
                        <span className="cred-id-pill" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                          {formatStudentCode(student)}
                        </span>
                        {isAssigned && (
                          <span className="badge green" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                            Assigned
                          </span>
                        )}
                        {classComp.isAllCompleted && (
                          <span className="badge green" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                            <CheckCircle2 size={10} /> Classes Completed
                          </span>
                        )}
                        {classComp.isPartialCompleted && (
                          <span className="badge amber" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                            {classComp.completedCount}/{classComp.totalCount} Done
                          </span>
                        )}
                      </div>
                      <span style={{ color: "var(--muted)", fontSize: "12.5px", wordBreak: "break-all", display: "block" }}>
                        {student.email}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Program Timing & Attendance Pills */}
                <div className="trainer-student-card-meta">
                  <span
                    className="student-timing-chip"
                    style={{
                      fontSize: "11.5px",
                      background: getStudentBatchType(student) === "weekend" ? "#fef3c7" : "#eef2ff",
                      color: getStudentBatchType(student) === "weekend" ? "#92400e" : "#3730a3",
                      borderColor: getStudentBatchType(student) === "weekend" ? "#fde68a" : "#c7d2fe",
                    }}
                  >
                    <CalendarClock size={12} />
                    <span>{getBatchScheduleLabel(student)}</span>
                  </span>
                  <span className="student-timing-chip" style={{ fontSize: "12px" }}>
                    <Clock3 size={13} style={{ color: "var(--brand)" }} />
                    <span>{student.timing || "Standard timing"}</span>
                  </span>
                  {todayAtt ? (() => {
                    const norm = normalizeAttendanceStatus(todayAtt);
                    const label = norm === "present" ? "Present" : norm === "late" ? "Late" : norm === "holiday" ? "Holiday" : "Absent";
                    return (
                      <span
                        className={`badge ${norm === "present" ? "green" : norm === "late" ? "amber" : norm === "holiday" ? "blue" : "rose"}`}
                        style={{ fontSize: "11px", fontWeight: 700 }}
                      >
                        Today: {label}
                      </span>
                    );
                  })() : isWeekendStudentOffDay(student, todayStr) ? (
                    <span
                      className="badge"
                      style={{ fontSize: "11px", fontWeight: 700, background: "#ede9fe", color: "#6d28d9" }}
                      title="Weekend batch student (Sat–Sun) — Holiday due to Weekend"
                    >
                      Today: Holiday (Weekend)
                    </span>
                  ) : (
                    <span className="badge" style={{ fontSize: "11px", color: "var(--muted)" }}>
                      Today: Unmarked
                    </span>
                  )}
                </div>

                {/* Enrolled Courses */}
                <div style={{ margin: "10px 0" }}>
                  <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--muted)", marginBottom: "5px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Enrolled Courses ({studentCourses.length})
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {studentCourses.map((c) => (
                      <span
                        key={c.id}
                        className={`badge ${c.is_completed ? "green" : "blue"}`}
                        style={{ fontSize: "11px", padding: "2px 7px" }}
                        title={`${c.code} · ${c.name}${c.is_completed ? " (Completed)" : ""}`}
                      >
                        {c.is_completed && "✓ "}<strong>{c.code}</strong> · {c.name}
                      </span>
                    ))}
                    {!studentCourses.length && (
                      <span style={{ color: "var(--muted)", fontSize: "12px", fontStyle: "italic" }}>
                        No active courses
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions Grid */}
                <div className="trainer-student-card-actions">
                  <div className="trainer-student-actions-primary">
                    <button
                      className="button primary compact"
                      type="button"
                      onClick={() => setSelectedStudentDetail(student)}
                      title="View student profile & stats"
                    >
                      <Eye size={13} /> View Profile
                    </button>
                    <button
                      className="button compact"
                      type="button"
                      style={{ background: "#7c3aed", color: "#fff", borderColor: "#7c3aed" }}
                      onClick={() => {
                        setSelectedTestToAssign(assessments[0] || null);
                        setTestTargetStudentIds([student.id]);
                        setShowAssignTestModal(true);
                        setActiveTab("Tests");
                      }}
                      title="Assign test to this student"
                    >
                      <ClipboardList size={13} /> Assign Test
                    </button>
                  </div>

                  <div className="trainer-student-actions-secondary">
                    <button
                      className="button compact"
                      type="button"
                      style={{ background: "#ecfdf5", color: "#065f46", borderColor: "#a7f3d0" }}
                      onClick={() => {
                        setSelectedAssignmentToAssign(myTrainerAssignments[0] || null);
                        setAssignmentAssignTargetStudentIds([student.id]);
                        setShowAssignAssignmentModal(true);
                      }}
                      title="Assign coursework assignment"
                    >
                      <BookOpen size={12} /> Assignment
                    </button>
                    <button
                      className="button compact"
                      type="button"
                      onClick={() => {
                        setTaskSelectedStudents([student.id]);
                        setShowTaskForm(true);
                        setActiveTab("Tasks");
                      }}
                      title="Add note or task"
                    >
                      <CheckCircle2 size={12} /> Note/Task
                    </button>
                    <button
                      className="button compact"
                      type="button"
                      onClick={() => {
                        setNewMsgStudentId(student.id);
                        setShowNewMsgModal(true);
                        setActiveTab("Messages");
                      }}
                      title="Message student"
                    >
                      <Mail size={12} /> Message
                    </button>
                    <button
                      className="button compact"
                      type="button"
                      disabled={enrollBusy}
                      style={{
                        background: classComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                        color: "#166534",
                        borderColor: classComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                      }}
                      onClick={() => handleToggleClassCompletion(student, !classComp.isAllCompleted)}
                      title={
                        classComp.isAllCompleted
                          ? "Classes marked completed. Click to reopen."
                          : "Mark classes as completed"
                      }
                    >
                      <CheckCircle2 size={12} /> {classComp.isAllCompleted ? "Classes Completed ✓" : "Complete Classes"}
                    </button>
                  </div>
                </div>
              </article>
            );
          };

          const directoryGroups = [
            { key: "current", title: "Current Students", tone: "blue", items: partitionedDirectory.current },
            { key: "remaining", title: "Remaining Students", tone: "amber", items: partitionedDirectory.remaining },
            { key: "completed", title: "Completed Students", tone: "green", items: partitionedDirectory.completed },
          ].filter((g) => g.items.length > 0);

          return trainerStudentViewMode === "cards" ? (
            !filteredStudents.length ? (
              <div className="trainer-students-card-grid">
                <div className="card empty-state" style={{ gridColumn: "1 / -1", padding: "36px 16px" }}>
                  <Users size={28} style={{ color: "var(--muted)", margin: "0 auto 10px" }} />
                  <strong>No students match your filter</strong>
                  <span>Try clearing your search query or timing filter.</span>
                </div>
              </div>
            ) : (
              <div className="student-section-stack">
                {directoryGroups.map((group) => (
                  <div key={group.key} className="student-section-group">
                    <div className="student-section-header">
                      <span className={`student-section-pill tone-${group.tone}`}>
                        {group.title} ({group.items.length})
                      </span>
                    </div>
                    <div className="trainer-students-card-grid grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                      {group.items.map(renderDirectoryStudentCard)}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            /* Table View (Current students at top, remaining & completed at bottom) */
            <div className="card" style={{ padding: "6px" }}>
              <div className="table-scroll">
                <table className="admin-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left", padding: "12px 16px" }}>Student</th>
                      <th style={{ textAlign: "left", padding: "12px 16px" }}>Program / Timing</th>
                      <th style={{ textAlign: "left", padding: "12px 16px" }}>Enrolled Courses</th>
                      <th style={{ textAlign: "left", padding: "12px 16px" }}>Today's Check-in</th>
                      <th style={{ textAlign: "right", padding: "12px 16px" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partitionedDirectory.ordered.map((student) => {
                    const studentEnrollments = getTrainerStudentEnrollments(student.id);
                    const classComp = getStudentCompletionSummary(studentEnrollments, student);
                    const studentCourses = studentEnrollments.map((e) => ({
                      ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
                      is_completed: Boolean(e.is_completed),
                    }));
                    const isAssigned = myAssignedStudentIds.has(student.id);
                    const todayAtt = attendanceRecords.find(
                      (r) => r.student_id === student.id && r.attendance_date === todayStr
                    );

                    return (
                      <tr key={student.id} style={{ borderBottom: "1px solid var(--line)", background: isAssigned ? "rgba(240, 253, 244, 0.4)" : undefined }}>
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span className="student-avatar" style={{ width: "34px", height: "34px", fontSize: "12px", background: isAssigned ? "#16a34a" : undefined, color: isAssigned ? "#ffffff" : undefined }}>
                              {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                            </span>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <strong style={{ fontSize: "13.5px", color: "var(--ink)" }}>
                                  {student.full_name || "Student"}
                                </strong>
                                {isAssigned && (
                                  <span className="badge green" style={{ fontSize: "10px", padding: "1px 5px" }}>
                                    Assigned
                                  </span>
                                )}
                              </div>
                              <small style={{ color: "var(--muted)", fontSize: "12px" }}>{student.email}</small>
                            </div>
                          </div>
                        </td>

                        <td style={{ padding: "12px 16px", fontSize: "13px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                            <Clock3 size={12} style={{ color: "var(--brand)" }} />
                            <span>{student.timing || "Standard Program"}</span>
                          </span>
                        </td>

                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {studentCourses.map((c) => (
                              <span
                                key={c.id}
                                className={`badge ${c.is_completed ? "green" : "blue"}`}
                                style={{ fontSize: "11px", padding: "2px 6px" }}
                                title={`${c.code} · ${c.name} (${c.schedule || "Regular"})${c.is_completed ? " · Completed" : ""}`}
                              >
                                {c.is_completed && "✓ "}<strong>{c.code}</strong> · {c.name}
                              </span>
                            ))}
                            {!studentCourses.length && <span style={{ color: "var(--muted)", fontSize: "12px" }}>Not enrolled</span>}
                          </div>
                        </td>

                        <td style={{ padding: "12px 16px" }}>
                          {todayAtt ? (() => {
                            const norm = normalizeAttendanceStatus(todayAtt);
                            const label = norm === "present" ? "Present" : norm === "late" ? "Late" : norm === "holiday" ? "Holiday" : "Absent";
                            return (
                              <span
                                className={`badge ${norm === "present" ? "green" : norm === "late" ? "amber" : norm === "holiday" ? "blue" : "rose"}`}
                                style={{ fontSize: "11px", fontWeight: 700 }}
                              >
                                {label}
                              </span>
                            );
                          })() : isWeekendStudentOffDay(student, todayStr) ? (
                            <span
                              className="badge"
                              style={{ fontSize: "11px", fontWeight: 700, background: "#ede9fe", color: "#6d28d9" }}
                              title="Weekend batch student (Sat–Sun) — Holiday due to Weekend"
                            >
                              Holiday (Weekend)
                            </span>
                          ) : (
                            <span className="badge" style={{ fontSize: "11px", color: "var(--muted)" }}>
                              Unmarked
                            </span>
                          )}
                        </td>

                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              className="button compact"
                              type="button"
                              onClick={() => setSelectedStudentDetail(student)}
                              title="View student profile & stats"
                            >
                              <Eye size={12} /> Details
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              style={{ background: "#7c3aed", color: "#fff" }}
                              onClick={() => {
                                setSelectedTestToAssign(assessments[0] || null);
                                setTestTargetStudentIds([student.id]);
                                setShowAssignTestModal(true);
                                setActiveTab("Tests");
                              }}
                              title="Assign test to this student"
                            >
                              <ClipboardList size={12} /> Assign Test
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              style={{ background: "#ecfdf5", color: "#065f46", borderColor: "#a7f3d0" }}
                              onClick={() => {
                                setSelectedAssignmentToAssign(myTrainerAssignments[0] || null);
                                setAssignmentAssignTargetStudentIds([student.id]);
                                setShowAssignAssignmentModal(true);
                              }}
                              title="Assign coursework assignment"
                            >
                              <BookOpen size={12} /> Assignment
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              onClick={() => {
                                setTaskSelectedStudents([student.id]);
                                setShowTaskForm(true);
                                setActiveTab("Tasks");
                              }}
                              title="Add note or task"
                            >
                              <CheckCircle2 size={12} /> Note/Task
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              onClick={() => {
                                setNewMsgStudentId(student.id);
                                setShowNewMsgModal(true);
                                setActiveTab("Messages");
                              }}
                              title="Message student"
                            >
                              <Mail size={12} /> Message
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              disabled={enrollBusy}
                              style={{
                                background: classComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                                color: "#166534",
                                borderColor: classComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                              }}
                              onClick={() => handleToggleClassCompletion(student, !classComp.isAllCompleted)}
                              title={classComp.isAllCompleted ? "Classes completed. Click to mark active." : "Mark classes completed"}
                            >
                              <CheckCircle2 size={12} /> {classComp.isAllCompleted ? "Completed ✓" : "Complete Classes"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          );
        })()}
      </div>
    );
  }

  // ----------------------------------------------------
  // Tab: Internships Session Workspace
  // ----------------------------------------------------
  function renderInternships() {
    const internQ = (internshipSearch || query || "").trim().toLowerCase();
    const filteredInternTracks = myTrainerInternships.filter((c) => {
      if (!internQ) return true;
      return `${c.code || ""} ${c.name || ""} ${c.department || ""} ${c.description || ""} ${c.schedule || ""}`
        .toLowerCase()
        .includes(internQ);
    });
    const filteredInternStudents = myInternStudents.filter((intern) => {
      if (!internQ) return true;
      const internCoursesStr = enrollments
        .filter((e) => e.student_id === intern.id && myTrainerInternshipIds.has(e.course_id))
        .map((e) => {
          const c = coursesById[e.course_id];
          return c ? `${c.code} ${c.name}` : "";
        })
        .join(" ");
      return matchesStudentQuery(intern, internQ, "", [internCoursesStr]);
    });
    const internAssigns = myTrainerAssignments.filter((a) => myTrainerInternshipIds.has(a.course_id));
    const internAssignIds = new Set(internAssigns.map((a) => a.id));
    const internSubs = assignmentSubmissions.filter((s) => internAssignIds.has(s.assignment_id));
    const internTasks = tasks.filter((t) => (myTrainerInternshipIds.has(t.course_id) || myInternStudents.some((s) => s.id === t.student_id)) && isTaskRecord(t));
    const internMaterials = materials.filter((m) => myTrainerInternshipIds.has(m.course_id));

    return (
      <div className="trainer-internships-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Internship Mentoring</div>
            <h1>Internship Session</h1>
            <p>Manage your internship tracks, assign tasks and projects, track intern attendance, evaluate submissions, and share resources.</p>
          </div>
          <div className="heading-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              className="button primary"
              type="button"
              onClick={() => {
                openCreateAssignmentModal(false);
                if (myTrainerInternships[0]?.id) setAssignmentCourseId(myTrainerInternships[0].id);
                setAssignmentTargetStudentIds(myInternStudents.map((s) => s.id));
              }}
            >
              <Plus size={14} /> New Internship Assignment
            </button>
            <button
              className="button"
              type="button"
              onClick={() => {
                if (myTrainerInternships[0]?.id) setTaskCourseId(myTrainerInternships[0].id);
                setTaskCategory("Task");
                setShowTaskForm(true);
                setActiveTab("Tasks");
              }}
            >
              <FileText size={14} /> Assign Internship Task
            </button>
          </div>
        </div>

        <section className="metrics student-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top"><span>My Internships</span><span className="metric-icon blue"><Briefcase size={17} /></span></div>
            <div className="metric-value">{myTrainerInternships.length}</div>
            <div className="metric-foot">Active internship tracks</div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Enrolled Interns</span><span className="metric-icon green"><Users size={17} /></span></div>
            <div className="metric-value">{myInternStudents.length}</div>
            <div className="metric-foot">Under your mentorship</div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Internship Tasks</span><span className="metric-icon purple"><CheckCircle2 size={17} /></span></div>
            <div className="metric-value">{internTasks.length}</div>
            <div className="metric-foot">{internTasks.filter((t) => t.status === "completed").length} completed</div>
          </article>
          <article className="card metric-card">
            <div className="metric-top"><span>Project Submissions</span><span className="metric-icon amber"><BookOpen size={17} /></span></div>
            <div className="metric-value">{internSubs.length}</div>
            <div className="metric-foot">{internSubs.filter((s) => s.grade === null || s.grade === undefined).length} awaiting evaluation</div>
          </article>
        </section>

        {/* Internship Tracks */}
        <section className="card panel trainer-intern-panel" style={{ marginBottom: "22px" }}>
          <div className="panel-heading trainer-intern-panel-head">
            <div>
              <h2>Internship Programs ({filteredInternTracks.length})</h2>
              <p>Tracks assigned to you with quick access to assignments, syllabus, attendance, and lab tools.</p>
            </div>
            <label className="search-box trainer-intern-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="Search internships or interns…"
                value={internshipSearch}
                onChange={(e) => setInternshipSearch(e.target.value)}
              />
            </label>
          </div>

          {filteredInternTracks.length > 0 ? (
            <div className="trainer-responsive-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredInternTracks.map((course) => {
                const enrolledCount = enrollments.filter((e) => e.course_id === course.id).length;
                const cAssigns = internAssigns.filter((a) => a.course_id === course.id);
                const cMats = internMaterials.filter((m) => m.course_id === course.id);
                return (
                  <article key={course.id} className="trainer-intern-track-card">
                    <div className="trainer-intern-track-body">
                      <div className="trainer-intern-track-head">
                        <span className="course-code-badge">{course.code}</span>
                        <span className="badge green">
                          <Users size={11} /> {enrolledCount} Intern{enrolledCount === 1 ? "" : "s"}
                        </span>
                      </div>
                      <h3 className="trainer-intern-track-title">{course.name}</h3>
                      {course.description && (
                        <p className="trainer-intern-track-desc">{course.description}</p>
                      )}
                      <div className="trainer-intern-track-meta">
                        {course.schedule && <span className="trainer-intern-meta-chip"><Clock3 size={11} /> {course.schedule}</span>}
                        {course.room && <span className="trainer-intern-meta-chip"><MapPin size={11} /> {course.room}</span>}
                        <span className="trainer-intern-meta-chip">Assignments: <strong>{cAssigns.length}</strong></span>
                        <span className="trainer-intern-meta-chip">Materials: <strong>{cMats.length}</strong></span>
                      </div>
                    </div>
                    <div className="trainer-intern-card-actions">
                      <button
                        type="button"
                        className="button primary compact trainer-intern-primary-btn"
                        onClick={() => {
                          openCreateAssignmentModal(false);
                          setAssignmentCourseId(course.id);
                          const cStudIds = enrollments.filter((e) => e.course_id === course.id).map((e) => e.student_id);
                          setAssignmentTargetStudentIds(cStudIds);
                        }}
                      >
                        <Plus size={12} /> Add Project/Assignment
                      </button>
                      <button
                        type="button"
                        className="button compact"
                        onClick={() => {
                          setSyllabusCourseFilter(course.id);
                          setSyllabusCourseId(course.id);
                          setActiveTab("Syllabus");
                        }}
                      >
                        <GraduationCap size={12} /> Syllabus
                      </button>
                      <button
                        type="button"
                        className="button compact"
                        onClick={() => {
                          setAttendanceCourseId(course.id);
                          setActiveTab("Attendance");
                        }}
                      >
                        <CalendarCheck size={12} /> Attendance
                      </button>
                      {isLabEligibleCourse(course) && (
                        <button
                          type="button"
                          className="button compact"
                          onClick={() => setActiveTab("Code Lab")}
                        >
                          <Code2 size={12} /> Code Lab
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty compact" style={{ padding: "24px" }}>
              <Briefcase size={24} />
              <strong>No internship programs assigned yet</strong>
              <span>Once an administrator creates an Internship track and assigns you as mentor, it will appear here.</span>
            </div>
          )}
        </section>

        {/* Interns Roster */}
        <section className="card panel trainer-intern-panel">
          <div className="panel-heading trainer-intern-panel-head">
            <div>
              <h2>My Interns ({filteredInternStudents.length})</h2>
              <p>Track attendance, tasks, project submissions, and communicate directly with interns.</p>
            </div>
          </div>

          {filteredInternStudents.length > 0 ? (
            <div className="trainer-responsive-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredInternStudents.map((intern) => {
                const internEnrollments = enrollments.filter(
                  (e) => e.student_id === intern.id && myTrainerInternshipIds.has(e.course_id)
                );
                const internComp = getStudentCompletionSummary(internEnrollments);
                const coursesEnrolled = internEnrollments
                  .map((e) => coursesById[e.course_id])
                  .filter(Boolean);
                const att = attendanceRecords.filter((r) => r.student_id === intern.id);
                const pres = att.filter((r) => normalizeAttendanceStatus(r) === "present").length;
                const late = att.filter((r) => normalizeAttendanceStatus(r) === "late").length;
                const abs = att.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
                const working = pres + late + abs;
                const attPct = working > 0 ? Math.round(((pres + late * 0.5) / working) * 100) : 100;
                const iTasks = tasks.filter((t) => t.student_id === intern.id);
                const iSubs = internSubs.filter((s) => s.student_id === intern.id);

                return (
                  <article key={intern.id} className="trainer-intern-student-card">
                    <div>
                      <div className="trainer-intern-student-head">
                        <span className="student-avatar trainer-intern-avatar">
                          {(intern.full_name || intern.email || "IN").slice(0, 1).toUpperCase()}
                        </span>
                        <div className="trainer-intern-student-copy">
                          <strong>{intern.full_name || "Intern"}</strong>
                          <small>{intern.email}</small>
                        </div>
                      </div>

                      <div className="trainer-intern-student-badges">
                        {internComp.isAllCompleted && (
                          <span className="badge green">
                            <CheckCircle2 size={10} /> Completed
                          </span>
                        )}
                        {coursesEnrolled.map((c) => (
                          <span key={c.id} className="course-code-badge">{c.code}</span>
                        ))}
                        <span className="badge green">Attendance {attPct}%</span>
                        <span className="badge blue">{iTasks.length} Tasks</span>
                        <span className="badge amber">{iSubs.length} Submissions</span>
                      </div>
                    </div>

                    <div className="trainer-intern-actions">
                      <button type="button" className="button compact" onClick={() => setSelectedStudentDetail(intern)}>
                        <Eye size={12} /> View Profile
                      </button>
                      <button
                        type="button"
                        className="button compact"
                        onClick={() => {
                          setNewMsgStudentId(intern.id);
                          setShowNewMsgModal(true);
                          setActiveTab("Messages");
                        }}
                      >
                        <MessageSquare size={12} /> Message
                      </button>
                      {internComp.hasEnrollments && (
                        <button
                          type="button"
                          className={`button compact trainer-intern-complete-btn ${internComp.isAllCompleted ? "is-done" : ""}`}
                          disabled={enrollBusy}
                          onClick={() => handleToggleClassCompletion(
                            intern,
                            !internComp.isAllCompleted,
                            null,
                            coursesEnrolled.map((c) => c.id)
                          )}
                        >
                          <CheckCircle2 size={12} /> {internComp.isAllCompleted ? "Completed ✓" : "Mark Completed"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty compact" style={{ padding: "24px" }}>
              <Users size={22} />
              <span>No interns enrolled in your internship programs yet.</span>
            </div>
          )}
        </section>
      </div>
    );
  }

  function renderMyProfile() {
    const filteredMySessions = mySessions.filter((s) => {
      if (sessionHistoryFilter === "all") return true;
      return getTrainerSessionStatusMeta(s).id === sessionHistoryFilter;
    });
    const visibleMySessions = showAllSessions ? filteredMySessions : filteredMySessions.slice(0, 14);
    const currentTimerSec = activeTodaySession
      ? computeTrainerSessionSeconds(activeTodaySession, nowTickMs)
      : todayTotalDurationSeconds;

    return (
      <div className="trainer-myprofile-view">
        <div className="page-heading">
          <div>
            <div className="eyebrow">Trainer Account</div>
            <h1>My Profile</h1>
            <p>Manage your trainer profile details, daily attendance login/logout &amp; leaves, password, and student ratings.</p>
          </div>
          <div className="heading-actions trainer-myprofile-head-actions">
            <button
              type="button"
              className="button"
              onClick={() => setViewingMyProfileModal(true)}
            >
              <Star size={14} className="trainer-star-accent" /> Reviews Modal
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => setEditingMyProfile(true)}
            >
              <Pencil size={14} /> Edit Profile
            </button>
          </div>
        </div>

        {/* 1. Profile Details Summary Card */}
        <section className="card panel trainer-myprofile-summary-card">
          <div className="trainer-myprofile-hero">
            <div className="trainer-myprofile-identity">
              <span className="student-avatar trainer-myprofile-avatar">
                {(activeTrainer?.full_name || "TR").slice(0, 2).toUpperCase()}
              </span>
              <div className="trainer-myprofile-copy">
                <div className="trainer-myprofile-name-row">
                  <h2>{activeTrainer?.full_name || "Trainer"}</h2>
                  <span className="badge blue">Trainer / Instructor</span>
                  <span className={`badge ${activeTrainer?.is_approved === false ? "amber" : "green"}`}>
                    {activeTrainer?.is_approved === false ? "Pending Approval" : "Active Account"}
                  </span>
                </div>
                <div className="trainer-myprofile-meta">
                  {activeTrainer?.email && (
                    <span>
                      <Mail size={13} /> {activeTrainer.email}
                    </span>
                  )}
                  <span>
                    <Clock3 size={13} /> {activeTrainer?.timing || "Full Time (09:30 AM - 06:30 PM)"}
                  </span>
                </div>
              </div>
            </div>

            <div className="trainer-myprofile-pills">
              <span className="badge blue trainer-myprofile-stat-pill">
                <Users size={13} /> {myTrainerStudentCount} Student{myTrainerStudentCount === 1 ? "" : "s"}
              </span>
              <span className="badge gray trainer-myprofile-stat-pill">
                <BookOpen size={13} /> {myTrainerCourses.length} Course{myTrainerCourses.length === 1 ? "" : "s"}
              </span>
              <span className="badge amber trainer-rating-pill">
                <StarRow rating={Math.round(Number(myAvgRating))} size={12} />
                <span>{myAvgRating} / 5 ({myTrainerReviews.length} review{myTrainerReviews.length === 1 ? "" : "s"})</span>
              </span>
            </div>
          </div>
        </section>

        {/* 2. Daily Attendance, Login / Logout & Leaves */}
        <section className="card data-panel full-panel trainer-myprofile-attendance-card">
          <div className="panel-heading report-panel-header">
            <div>
              <h2 className="trainer-myprofile-session-title">
                <Clock3 size={18} className="trainer-accent-blue" /> Daily Attendance, Login &amp; Logout
                <span className={`badge trainer-myprofile-timer-badge ${activeTodaySession ? "green" : todayWorkSessions.length ? "blue" : "amber"}`}>
                  {formatDurationHms(currentTimerSec)}
                </span>
              </h2>
              <p>
                Toggle <strong>Login / Logout</strong> for today ({new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" })}), or record Leave / Week Off.
                {loggedInToday && !activeTodaySession ? " One login per day completed — next login opens tomorrow from 12:00 AM." : ""}
              </p>
            </div>
            {(activeTrainer?.id || !isAdminPreview) && (
              <div className="heading-actions trainer-myprofile-session-actions">
                <TrainerSessionToggleButton
                  isLoggedIn={Boolean(activeTodaySession)}
                  isLoggedOutToday={loggedInToday}
                  isBusy={punchingSession}
                  onLogin={handleMarkTrainerLogin}
                  onLogout={handleMarkTrainerLogout}
                  trainerLabel={activeTrainer?.full_name || "trainer"}
                  loginTimeLabel={activeTodaySession?.login_at ? formatClockTime(activeTodaySession.login_at) : ""}
                />
                <button
                  type="button"
                  className="button"
                  disabled={savingLeave}
                  onClick={() => openLeaveModal(null)}
                >
                  <CalendarClock size={14} /> Week Off / Leave
                </button>
              </div>
            )}
          </div>

          <div className="admin-mini-stats-row trainer-myprofile-stats-row">
            <div className="card admin-mini-stat">
              <span>Today&apos;s Status</span>
              <strong>
                {(() => {
                  const statusMeta = activeTodaySession
                    ? getTrainerSessionStatusMeta(activeTodaySession)
                    : latestTodaySession
                    ? getTrainerSessionStatusMeta(latestTodaySession)
                    : null;
                  if (statusMeta) {
                    return <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>;
                  }
                  return <span className="badge amber">Not Marked Yet</span>;
                })()}
              </strong>
            </div>
            <div className="card admin-mini-stat">
              <span>Today Login Time</span>
              <strong>
                {todayWorkSessions[0]?.login_at ? formatClockTime(todayWorkSessions[0].login_at) : "—"}
              </strong>
            </div>
            <div className="card admin-mini-stat">
              <span>Today Logout Time</span>
              <strong>
                {todayWorkSessions[0]?.logout_at
                  ? formatClockTime(todayWorkSessions[0].logout_at)
                  : activeTodaySession
                  ? "Active now"
                  : "—"}
              </strong>
            </div>
            <div className="card admin-mini-stat">
              <span>Today Total Duration</span>
              <strong>
                {todayWorkSessions.length ? formatDurationSeconds(todayTotalDurationSeconds) : "—"}
              </strong>
            </div>
          </div>

          {mySessions.length > 0 ? (
            <div>
              <div className="trainer-myprofile-history-bar">
                <div className="trainer-myprofile-history-badges">
                  <span className="badge green">Present: {mySessions.filter((s) => getTrainerSessionStatusMeta(s).id === "present").length}</span>
                  <span className="badge rose">Leave: {mySessions.filter((s) => getTrainerSessionStatusMeta(s).id === "leave").length}</span>
                  <span className="badge blue">Week Off: {mySessions.filter((s) => getTrainerSessionStatusMeta(s).id === "week_off").length}</span>
                  <span className="badge rose">Sick Leave: {mySessions.filter((s) => getTrainerSessionStatusMeta(s).id === "sick_leave").length}</span>
                  <span className="badge amber">Other Leaves: {mySessions.filter((s) => ["casual_leave", "half_day", "permission"].includes(getTrainerSessionStatusMeta(s).id)).length}</span>
                </div>
                <div className="trainer-myprofile-history-controls">
                  <select
                    className="admin-filter-select"
                    value={sessionHistoryFilter}
                    onChange={(e) => setSessionHistoryFilter(e.target.value)}
                    aria-label="Filter my daily attendance history"
                  >
                    <option value="all">All Statuses</option>
                    <option value="present">Present</option>
                    {TRAINER_LEAVE_TYPES.map((st) => (
                      <option key={st.id} value={st.id}>{st.label}</option>
                    ))}
                  </select>
                  {filteredMySessions.length > 14 && (
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setShowAllSessions((prev) => !prev)}
                    >
                      {showAllSessions ? "Show Latest 14" : `Show All (${filteredMySessions.length})`}
                    </button>
                  )}
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Login Time</th>
                      <th>Logout Time</th>
                      <th>Duration</th>
                      <th>Note</th>
                      <th>Edit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleMySessions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="trainer-myprofile-empty-cell">
                          No attendance records match this filter.
                        </td>
                      </tr>
                    ) : (
                      visibleMySessions.map((s) => {
                        const meta = getTrainerSessionStatusMeta(s);
                        const secs = computeTrainerSessionSeconds(s, nowTickMs);
                        return (
                          <tr key={s.id}>
                            <td><strong>{formatReadableDay(getSessionDayIso(s))}</strong></td>
                            <td><span className={`badge ${meta.badge}`}>{meta.label}</span></td>
                            <td>{s.login_at ? formatClockTime(s.login_at) : "—"}</td>
                            <td>
                              {s.logout_at
                                ? formatClockTime(s.logout_at)
                                : meta.isActive
                                ? "Active session"
                                : "—"}
                            </td>
                            <td>
                              {secs !== null ? (
                                <span className="report-duration-chip"><Clock3 size={12} /> {formatDurationSeconds(secs)}</span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>{s.note || "—"}</td>
                            <td>
                              {meta.id !== "present" ? (
                                <button
                                  type="button"
                                  className="button compact"
                                  onClick={() => openLeaveModal(s)}
                                  title="Edit leave / week off note or date"
                                >
                                  <Pencil size={12} />
                                </button>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="portal-empty compact trainer-myprofile-empty">
              <Clock3 size={18} />
              <span>No attendance logs recorded yet. Use the Login toggle above to clock in for today.</span>
            </div>
          )}
        </section>

        {/* 3. Change / Set Password */}
        <section className="card panel trainer-myprofile-password-card">
          <div className="panel-heading trainer-myprofile-panel-head">
            <div>
              <h2 className="trainer-myprofile-section-title">
                <KeyRound size={18} className="trainer-myprofile-key-icon" /> Change Login Password
              </h2>
              <p>
                {isAdminPreview
                  ? `Set a new login password for ${activeTrainer?.full_name || activeTrainer?.email || "this trainer"}.`
                  : "Update your LearnForge Trainer Portal login password anytime."}
              </p>
            </div>
          </div>

          <form onSubmit={handleTrainerPasswordSubmit} className="trainer-myprofile-pw-form">
            <label className="form-field trainer-myprofile-pw-field">
              <span>New Password (min 6 characters) *</span>
              <div className="trainer-myprofile-pw-row">
                <input
                  type={showTrainerPasswordInput ? "text" : "password"}
                  minLength={6}
                  required
                  placeholder="Enter new password"
                  value={newTrainerPassword}
                  onChange={(e) => {
                    setNewTrainerPassword(e.target.value);
                    if (passwordError) setPasswordError("");
                  }}
                />
                <button
                  type="button"
                  className="button compact trainer-myprofile-pw-toggle"
                  onClick={() => setShowTrainerPasswordInput((v) => !v)}
                  title={showTrainerPasswordInput ? "Hide password" : "Show password"}
                  aria-label={showTrainerPasswordInput ? "Hide password" : "Show password"}
                >
                  {showTrainerPasswordInput ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </label>

            <label className="form-field trainer-myprofile-pw-field">
              <span>Confirm Password *</span>
              <input
                type={showTrainerPasswordInput ? "text" : "password"}
                minLength={6}
                required
                placeholder="Re-enter new password"
                value={confirmTrainerPassword}
                onChange={(e) => {
                  setConfirmTrainerPassword(e.target.value);
                  if (passwordError) setPasswordError("");
                }}
              />
            </label>

            <div className="trainer-myprofile-pw-submit">
              <button
                type="submit"
                className="button primary"
                disabled={savingPassword}
              >
                <KeyRound size={14} /> {savingPassword ? "Updating…" : "Update Password"}
              </button>
            </div>
          </form>
          {passwordError && (
            <div className="form-error trainer-myprofile-form-error">
              {passwordError}
            </div>
          )}
        </section>

        {/* 4. Ratings & Student Reviews */}
        <section className="card panel trainer-myprofile-reviews-card">
          <div className="panel-heading trainer-myprofile-panel-head">
            <div>
              <h2 className="trainer-myprofile-section-title">
                <Star size={18} fill="#f59e0b" className="trainer-star-accent" />
                <span>Ratings &amp; Student Reviews</span>
                {myTrainerReviews.length > 0 && (
                  <span className="badge amber trainer-rating-pill">
                    <StarRow rating={Math.round(Number(myAvgRating))} size={12} />
                    <span>{myAvgRating} / 5 ({myTrainerReviews.length})</span>
                  </span>
                )}
              </h2>
              <p>Verified star ratings and feedback submitted by students for your training.</p>
            </div>
            <button className="button compact" type="button" onClick={() => setViewingMyProfileModal(true)}>
              <Star size={13} className="trainer-star-accent" /> Full Profile &amp; Reviews Modal
            </button>
          </div>

          {myTrainerReviews.length > 0 ? (
            <div className="trainer-reviews-grid">
              {myTrainerReviews.map((rev) => {
                const reviewerMeta = formatReviewerMeta(rev);
                const extraPraise = getExtendedConsentFeedback(rev);
                const revDate = getReviewTimestamp(rev);
                return (
                  <article key={rev.id} className="trainer-review-card">
                    <div className="trainer-review-head">
                      <div className="trainer-review-identity">
                        <div className="lf-review-name-row">
                          <strong>{rev.student_name || "Student"}</strong>
                          <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                            <BadgeCheck size={14} />
                          </span>
                        </div>
                        {reviewerMeta && (
                          <div className="trainer-review-meta">{reviewerMeta}</div>
                        )}
                      </div>
                      <StarRow rating={rev.rating} size={13} />
                    </div>
                    {(rev.course_name || rev.can_use_on_dashboard === false) && (
                      <div className="trainer-review-tags">
                        {rev.course_name && (
                          <span className="course-code-badge trainer-review-course-badge">
                            {rev.course_name}
                          </span>
                        )}
                        {rev.can_use_on_dashboard === false && (
                          <span className="badge gray trainer-review-course-badge">
                            Hidden from Student Portal
                          </span>
                        )}
                      </div>
                    )}
                    {rev.review_text && (
                      <p className="trainer-review-text">{rev.review_text}</p>
                    )}
                    {extraPraise && (
                      <p className="trainer-review-extra">&ldquo;{extraPraise}&rdquo;</p>
                    )}
                    <small className="trainer-review-date">
                      {revDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(revDate)) : ""}
                    </small>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty compact trainer-myprofile-empty">
              <Star size={18} />
              <span>No student reviews yet. Reviews shared by students on your trainer profile will appear here.</span>
            </div>
          )}
        </section>
      </div>
    );
  }

  // ----------------------------------------------------
  // Main Layout
  // ----------------------------------------------------
  return (
    <div className="app-shell trainer-app">
      {mobileNavOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`sidebar ${mobileNavOpen ? "mobile-open" : ""}`} aria-label="Trainer navigation">
        {mobileNavOpen && (
          <button
            className="drawer-close icon-button"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={16} />
          </button>
        )}

        <div
          className="brand"
          style={{ cursor: "pointer" }}
          onClick={() => {
            setActiveTab("Overview");
            setMobileNavOpen(false);
          }}
        >
          <span className="brand-mark" style={{ background: "#4338ca", color: "#fff" }}>
            <GraduationCap size={21} />
          </span>
          <span className="brand-copy">
            <strong>LearnForge</strong>
            <small>Trainer Portal</small>
          </span>
        </div>

        <div className="nav-label">Trainer Workspace</div>

        <nav className="side-nav">
          {visibleTrainerNav.map((item) => (
            <button
              key={item.label}
              className={`nav-link ${activeTab === item.label ? "active" : ""}`}
              type="button"
              onClick={() => {
                setActiveTab(item.label);
                setMobileNavOpen(false);
              }}
              aria-current={activeTab === item.label ? "page" : undefined}
            >
              <item.icon className="nav-icon" size={18} />
              <span>{item.label}</span>
              {item.label === "Materials & Drive" && (downloadRequests.filter((r) => !r.request_hidden && r.status === "pending" && myAssignedStudentIds.has(r.student_id)).length + trainerPendingUploadsCount) > 0 && (
                <span className="nav-count" title="Pending student uploads & download requests">
                  {downloadRequests.filter((r) => !r.request_hidden && r.status === "pending" && myAssignedStudentIds.has(r.student_id)).length + trainerPendingUploadsCount}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="student-support">
          <ShieldCheck size={16} />
          <span>
            <strong>Trainer Authenticated</strong>
            <small>Full instruction privileges</small>
          </span>
        </div>

        <div
          className="profile"
          style={{ cursor: "pointer" }}
          onClick={() => {
            setActiveTab("My Profile");
            setMobileNavOpen(false);
          }}
          title="Open My Profile, Daily Attendance, Password & Ratings"
        >
          <span className="profile-avatar">
            {(activeTrainer?.full_name || "TR").slice(0, 2).toUpperCase()}
          </span>
          <span className="profile-copy">
            <strong style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              {activeTrainer?.full_name || user?.email || "Trainer"}
              <Star size={11} fill={myTrainerReviews.length ? "#f59e0b" : "none"} style={{ color: "#f59e0b" }} />
            </strong>
            <small>
              {isAdminPreview
                ? `Instructor (${activeTrainer?.email || "Preview"})`
                : myTrainerReviews.length > 0
                ? `${myAvgRating}★ · ${myTrainerReviews.length} review${myTrainerReviews.length === 1 ? "" : "s"}`
                : activeTrainer?.timing || "View Profile & Reviews"}
            </small>
          </span>
        </div>

        {isAdminPreview ? (
          <button
            className="signout-button"
            type="button"
            onClick={onExitToAdmin || onSignOut}
            title="Return to Admin Workspace"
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
                setNewTrainerPassword("");
                setConfirmTrainerPassword("");
                setPasswordModalOpen(true);
              }}
              title="Set or change your login password"
              style={{ color: "#4338ca", background: "#eef2ff", borderColor: "#c7d2fe" }}
            >
              <KeyRound size={15} />
              <span>Set Password</span>
            </button>
            <button className="signout-button" type="button" onClick={onSignOut} title="Sign out">
              <LogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        ) : null}
      </aside>

      {/* Main Content Area */}
      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu icon-button"
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              aria-label="Toggle navigation"
            >
              <Menu size={18} />
            </button>
            <div className="breadcrumb">
              Trainer Portal <span>/</span> <strong>{activeTab}</strong>
            </div>
            {isAdminPreview && (
              <div className="admin-trainer-preview-badge" style={{ display: "inline-flex", alignItems: "center", gap: "8px", marginLeft: "12px", flexWrap: "wrap" }}>
                <span className="badge blue" style={{ fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <Shield size={12} /> Admin Mode
                </span>
                {trainersList.length > 0 && (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "4px", margin: 0 }}>
                    <span style={{ fontSize: "11.5px", color: "var(--muted)", fontWeight: 700 }}>Trainer:</span>
                    <select
                      value={activeTrainerId}
                      onChange={(e) => setSelectedTrainerId(e.target.value)}
                      style={{
                        padding: "2px 8px",
                        borderRadius: "6px",
                        border: "1px solid #93c5fd",
                        background: "#eff6ff",
                        color: "#1e3a8a",
                        fontSize: "12px",
                        fontWeight: 700,
                        height: "28px",
                        cursor: "pointer",
                      }}
                      title="Select trainer to view"
                    >
                      {trainersList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name || t.email}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="top-actions">
            <div className="trainer-search-wrap" ref={searchWrapRef}>
              <label className="search-box">
                <Search size={15} />
                <input
                  ref={topSearchInputRef}
                  type="search"
                  aria-label="Search trainer workspace"
                  placeholder="Search students, courses, tasks, notes, tests, files…"
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                />
                {query ? (
                  <button
                    type="button"
                    className="trainer-search-clear-btn"
                    onClick={() => {
                      setQuery("");
                      topSearchInputRef.current?.focus();
                    }}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                ) : (
                  <kbd>⌘ K</kbd>
                )}
              </label>

              {searchFocused && query.trim().length > 0 && (
                <div className="trainer-global-search-dropdown" role="region" aria-label="Search results">
                  <div className="trainer-global-search-header">
                    <span>
                      <strong>{globalSearchResults.length}</strong> match{globalSearchResults.length === 1 ? "" : "es"} for &ldquo;{query.trim()}&rdquo;
                    </span>
                    <button
                      type="button"
                      className="text-link"
                      style={{ fontSize: "11.5px" }}
                      onClick={() => setSearchFocused(false)}
                    >
                      Close (Esc)
                    </button>
                  </div>
                  <div className="trainer-global-search-list">
                    {globalSearchResults.length > 0 ? (
                      globalSearchResults.map((res) => (
                        <button
                          key={res.id}
                          type="button"
                          className="trainer-global-search-item"
                          onClick={res.onSelect}
                        >
                          <div className="trainer-global-search-item-main">
                            <strong>{res.title}</strong>
                            {res.subtitle && <small>{res.subtitle}</small>}
                          </div>
                          <span className={`badge ${res.badge}`} style={{ fontSize: "10.5px", flexShrink: 0 }}>
                            {res.category}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div style={{ padding: "18px 12px", textAlign: "center", fontSize: "12.5px", color: "var(--muted)" }}>
                        No students, courses, tasks, notes, tests, or materials matched &ldquo;{query.trim()}&rdquo;.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <ColorModeToggle className="topbar-theme-btn" />
            <div className="notification-wrap" ref={trainerNotificationRef}>
              <button
                className="icon-button notification-button"
                type="button"
                aria-label={`Student upload notifications${unreadTrainerNotifCount ? `, ${unreadTrainerNotifCount} unread` : ""}`}
                aria-expanded={trainerNotificationOpen}
                onClick={() => setTrainerNotificationOpen((open) => !open)}
                title="Student assignment upload notifications"
              >
                <Bell size={16} />
                {unreadTrainerNotifCount > 0 && <span className="notification-dot" />}
              </button>
              {trainerNotificationOpen && (
                <div className="notification-popover">
                  <div className="popover-heading">
                    <strong>Student Upload Alerts</strong>
                    <button
                      type="button"
                      onClick={() => markTrainerNotifsRead(trainerUploadNotifications.map((n) => n.id))}
                      disabled={!unreadTrainerNotifCount}
                    >
                      Mark all read
                    </button>
                  </div>
                  {trainerUploadNotifications.map((item) => (
                    <div
                      key={item.id}
                      className={`notification-item ${item.read ? "read" : ""}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => openStudentUploadView(item.id)}
                    >
                      <span className="notification-symbol"><Upload size={14} /></span>
                      <span>
                        <strong>{item.title}</strong>
                        <span>{item.body}</span>
                        <small>{item.time} · Click to open Student Upload</small>
                      </span>
                      {!item.read && <i className="unread-dot" />}
                    </div>
                  ))}
                  {!trainerUploadNotifications.length && (
                    <div className="empty-state">No student assignment uploads yet.</div>
                  )}
                  <div style={{ paddingTop: "10px", marginTop: "8px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="text-link"
                      style={{ fontSize: "12px", fontWeight: 700 }}
                      onClick={() => openStudentUploadView(null)}
                    >
                      Open Student Upload Tab →
                    </button>
                  </div>
                </div>
              )}
            </div>
            <span
              className="top-avatar"
              style={{ cursor: "pointer" }}
              onClick={() => setActiveTab("My Profile")}
              title={`${activeTrainer?.email || user?.email || "Trainer"} — Click to open My Profile`}
            >
              {(activeTrainer?.full_name || "TR").slice(0, 2).toUpperCase()}
            </span>

            {isAdminPreview ? (
              <button
                className="button primary compact trainer-topbar-exit-btn"
                type="button"
                onClick={onExitToAdmin || onSignOut}
                title="Return to Admin Workspace"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontWeight: 600,
                  fontSize: "12.5px",
                  whiteSpace: "nowrap",
                }}
              >
                <ArrowLeft size={13} />
                <span>Back to Admin</span>
              </button>
            ) : onSignOut ? (
              <button
                className="button compact trainer-topbar-signout-btn"
                type="button"
                onClick={onSignOut}
                title="Sign out of Trainer Portal"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  borderColor: "rgba(239, 68, 68, 0.3)",
                  color: "#dc2626",
                  background: "#fef2f2",
                  fontWeight: 500,
                  fontSize: "12.5px",
                  whiteSpace: "nowrap",
                }}
              >
                <LogOut size={13} />
                <span>Sign out</span>
              </button>
            ) : null}
          </div>
        </header>

        {isAdminPreview && trainersList.length > 0 && (
          <div className="trainer-mobile-admin-bar">
            <span className="badge blue" style={{ fontSize: "10.5px", display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
              <Shield size={11} /> Admin Mode
            </span>
            <select
              aria-label="Select trainer to view"
              value={activeTrainerId}
              onChange={(e) => setSelectedTrainerId(e.target.value)}
            >
              {trainersList.map((t) => (
                <option key={`mob-tr-${t.id}`} value={t.id}>
                  {t.full_name || t.email}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="trainer-mobile-quicknav" aria-label="Quick section navigation">
          {visibleTrainerNav.map((item) => {
            const pendingMaterialReqs =
              item.label === "Materials & Drive"
                ? downloadRequests.filter((r) => !r.request_hidden && r.status === "pending" && myAssignedStudentIds.has(r.student_id)).length + trainerPendingUploadsCount
                : 0;
            const badgeCount =
              item.label === "Internships"
                ? myTrainerInternships.length
                : pendingMaterialReqs;
            return (
              <button
                key={`trainer-mobile-pill-${item.label}`}
                type="button"
                className={`trainer-quicknav-pill ${activeTab === item.label ? "active" : ""}`}
                onClick={() => {
                  setActiveTab(item.label);
                  setMobileNavOpen(false);
                }}
                aria-current={activeTab === item.label ? "page" : undefined}
              >
                <span className="festive-tab-icon"><item.icon size={14} /></span>
                <span>{item.label}</span>
                {badgeCount > 0 && <span className="trainer-quicknav-badge">{badgeCount}</span>}
              </button>
            );
          })}
        </nav>

        <div className={`content ${activeTab === "Code Lab" ? "code-lab-content" : ""}`}>
          {error && (
            <div className="portal-alert error" role="alert" style={{ marginBottom: "16px", display: "flex", flexDirection: "column", gap: "10px", alignItems: "stretch" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
                <span>{error}</span>
                <button type="button" onClick={() => setError("")} style={{ flexShrink: 0 }}>Dismiss</button>
              </div>
              {error.includes("attendance_records_status_check") && (
                <div style={{ background: "rgba(0,0,0,0.06)", padding: "10px 12px", borderRadius: "8px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                  <code style={{ fontSize: "12px", color: "var(--ink)", wordBreak: "break-all" }}>
                    ALTER TABLE public.attendance_records DROP CONSTRAINT IF EXISTS attendance_records_status_check; ALTER TABLE public.attendance_records ADD CONSTRAINT attendance_records_status_check CHECK (lower(status) in ('present', 'late', 'absent', 'holiday'));
                  </code>
                  <button
                    type="button"
                    className="button compact primary"
                    style={{ background: "#7c3aed" }}
                    onClick={() => {
                      navigator.clipboard.writeText("ALTER TABLE public.attendance_records DROP CONSTRAINT IF EXISTS attendance_records_status_check;\nALTER TABLE public.attendance_records ADD CONSTRAINT attendance_records_status_check CHECK (lower(status) in ('present', 'late', 'absent', 'holiday'));");
                      setToast("SQL command copied to clipboard! Paste and execute it in your Supabase SQL Editor.");
                    }}
                  >
                    <Copy size={13} /> Copy Migration SQL
                  </button>
                </div>
              )}
            </div>
          )}

          {!loading && activeTab !== "Overview" && activeTab !== "Code Lab" && !previewingTrainerQuiz && (
            <FestivalBanner role="trainer" compact={true} />
          )}

          {loading ? (
            <LoadingSkeleton variant="overview" label="Loading trainer dashboard records…" />
          ) : activeTab === "Attendance" ? (
            renderAttendance()
          ) : activeTab === "Notes" ? (
            renderNotes()
          ) : activeTab === "Tasks" ? (
            renderTasks()
          ) : activeTab === "Assignments" ? (
            renderAssignments()
          ) : activeTab === "Internships" ? (
            renderInternships()
          ) : activeTab === "Gradebook" ? (
            renderGradebook()
          ) : activeTab === "Syllabus" ? (
            renderSyllabus()
          ) : activeTab === "Code Lab" && trainerHasItLab ? (
            <Suspense fallback={<div className="card portal-loading">Loading Code Lab…</div>}>
              <OnlineCompiler
                enrolledItCourses={trainerItCourses}
                recommendedModes={trainerRecommendedModes}
                roleLabel="Trainer"
                supabase={supabase}
              />
            </Suspense>
          ) : activeTab === "Materials & Drive" ? (
            renderMaterialsAndDrive()
          ) : activeTab === "Tests" ? (
            renderTests()
          ) : activeTab === "Activity Quizzes" ? (
            <ActivityQuizManager
              supabase={supabase}
              user={user}
              canManageAll={profile?.role === "admin" || profile?.role === "superuser"}
              onToast={setToast}
            />
          ) : activeTab === "Messages" ? (
            renderMessages()
          ) : activeTab === "Students" ? (
            renderStudents()
          ) : activeTab === "My Profile" ? (
            renderMyProfile()
          ) : (
            renderOverview()
          )}
        </div>
      </main>

      {/* Assign Test Modal */}
      {showAssignTestModal && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowAssignTestModal(false); }}>
          <div className="modal" style={{ maxWidth: "540px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon test" style={{ width: "38px", height: "38px" }}>
                  <ClipboardList size={18} />
                </span>
                <div>
                  <h2>Assign Test to Students</h2>
                  <p>Select which students can access and take this test.</p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setShowAssignTestModal(false)}><X size={18} /></button>
            </div>

            <div style={{ marginTop: "16px" }}>
              <label className="form-field">
                <span>Select Test / Quiz *</span>
                <select
                  value={selectedTestToAssign?.id || ""}
                  onChange={(e) => {
                    const t = myTrainerAssessments.find((a) => a.id === e.target.value);
                    setSelectedTestToAssign(t);
                    if (t) {
                      const currentRecs = assessmentRecipients
                        .filter((r) => r.assessment_id === t.id && myAssignedStudentIds.has(r.student_id))
                        .map((r) => r.student_id);
                      setTestTargetStudentIds(currentRecs.length > 0 ? currentRecs : Array.from(myAssignedStudentIds));
                    }
                  }}
                >
                  {myTrainerAssessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} {coursesById[a.course_id] ? `(${coursesById[a.course_id].code})` : ""}
                    </option>
                  ))}
                  {!myTrainerAssessments.length && <option value="">No tests available for your courses</option>}
                </select>
              </label>

              {/* Student Selection Checkboxes */}
              <div className="trainer-test-target-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                  <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Users size={16} className="trainer-test-accent-icon" />
                    Target Students ({testTargetStudentIds.length} selected) *
                  </strong>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="button compact trainer-select-assigned-btn"
                      onClick={() => setTestTargetStudentIds(Array.from(myAssignedStudentIds))}
                    >
                      Select My Assigned ({myAssignedStudents.length})
                    </button>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setTestTargetStudentIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="trainer-test-target-list">
                  {myAssignedStudents.map((student) => {
                    const isChecked = testTargetStudentIds.includes(student.id);
                    const isAlreadyAssigned = assessmentRecipients.some(
                      (r) => r.assessment_id === selectedTestToAssign?.id && r.student_id === student.id
                    );

                    return (
                      <label
                        key={student.id}
                        className={`trainer-test-target-row ${isChecked ? "is-checked" : ""}`}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setTestTargetStudentIds((prev) => [...prev, student.id]);
                              } else {
                                setTestTargetStudentIds((prev) => prev.filter((id) => id !== student.id));
                              }
                            }}
                          />
                          <div>
                            <span style={{ fontWeight: 600, color: "var(--ink)" }}>{student.full_name || student.email}</span>
                            <small style={{ color: "var(--muted)", display: "block" }}>{student.email}</small>
                          </div>
                        </div>

                        {isAlreadyAssigned && (
                          <span className="badge green" style={{ fontSize: "10px" }}>Already Assigned</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="form-actions" style={{ marginTop: "18px" }}>
                <button className="button" type="button" onClick={() => setShowAssignTestModal(false)}>Cancel</button>
                <button
                  className="button primary"
                  disabled={busy || !selectedTestToAssign}
                  style={{ background: "#7c3aed" }}
                  onClick={() => handleAssignTest(selectedTestToAssign.id, testTargetStudentIds)}
                >
                  <Check size={14} /> {busy ? "Assigning..." : `Save & Grant Test Access (${testTargetStudentIds.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign Assignment Modal */}
      {showAssignAssignmentModal && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowAssignAssignmentModal(false); }}>
          <div className="modal" style={{ maxWidth: "540px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", background: "#f0fdf4", color: "#16a34a", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <BookOpen size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>Assign Assignment to Students</h2>
                  <p>Choose which individual students are assigned this coursework item.</p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setShowAssignAssignmentModal(false)}><X size={18} /></button>
            </div>

            <div style={{ marginTop: "16px" }}>
              <label className="form-field">
                <span>Select Assignment *</span>
                <select
                  value={selectedAssignmentToAssign?.id || ""}
                  onChange={(e) => {
                    const assign = myTrainerAssignments.find((a) => a.id === e.target.value);
                    setSelectedAssignmentToAssign(assign);
                    if (assign) {
                      const currentRecs = assignmentRecipients
                        .filter((r) => r.assignment_id === assign.id && myAssignedStudentIds.has(r.student_id))
                        .map((r) => r.student_id);
                      setAssignmentAssignTargetStudentIds(currentRecs.length > 0 ? currentRecs : Array.from(myAssignedStudentIds));
                    }
                  }}
                >
                  {myTrainerAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} {coursesById[a.course_id] ? `(${coursesById[a.course_id].code})` : ""}
                    </option>
                  ))}
                  {!myTrainerAssignments.length && <option value="">No assignments available</option>}
                </select>
              </label>

              {/* Student Selection Checkboxes */}
              <div style={{ marginTop: "14px", padding: "14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                  <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Users size={16} style={{ color: "#16a34a" }} />
                    Target Students ({assignmentAssignTargetStudentIds.length} selected) *
                  </strong>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="button compact"
                      style={{ background: "#dcfce7", color: "#166534", fontWeight: 700 }}
                      onClick={() => setAssignmentAssignTargetStudentIds(Array.from(myAssignedStudentIds))}
                    >
                      Select All ({myAssignedStudents.length})
                    </button>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setAssignmentAssignTargetStudentIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div style={{ maxHeight: "220px", overflowY: "auto", border: "1px solid var(--line)", borderRadius: "6px", background: "#fff", padding: "4px" }}>
                  {myAssignedStudents.map((student) => {
                    const isChecked = assignmentAssignTargetStudentIds.includes(student.id);
                    const isAlreadyAssigned = assignmentRecipients.some(
                      (r) => r.assignment_id === selectedAssignmentToAssign?.id && r.student_id === student.id
                    );

                    return (
                      <label
                        key={student.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "8px 10px",
                          borderBottom: "1px solid var(--line)",
                          cursor: "pointer",
                          background: isChecked ? "rgba(22, 163, 74, 0.05)" : "transparent",
                          borderRadius: "4px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAssignmentAssignTargetStudentIds((prev) => [...prev, student.id]);
                              } else {
                                setAssignmentAssignTargetStudentIds((prev) => prev.filter((id) => id !== student.id));
                              }
                            }}
                          />
                          <div>
                            <strong style={{ fontSize: "13px", display: "block" }}>{student.full_name || student.email}</strong>
                            <small style={{ color: "var(--muted)", fontSize: "11px" }}>{student.email}</small>
                          </div>
                        </div>

                        {isAlreadyAssigned && (
                          <span className="badge green" style={{ fontSize: "10px", padding: "2px 6px" }}>
                            Currently Assigned
                          </span>
                        )}
                      </label>
                    );
                  })}
                  {!myAssignedStudents.length && (
                    <div style={{ padding: "14px", textAlign: "center", color: "var(--muted)", fontSize: "12px" }}>
                      No students currently assigned to your roster.
                    </div>
                  )}
                </div>
              </div>

              <div className="form-actions" style={{ marginTop: "18px" }}>
                <button className="button" type="button" onClick={() => setShowAssignAssignmentModal(false)}>Cancel</button>
                <button
                  className="button primary"
                  disabled={busy || !selectedAssignmentToAssign}
                  onClick={() => handleAssignAssignmentToStudents(selectedAssignmentToAssign.id, assignmentAssignTargetStudentIds)}
                >
                  <Users size={14} /> {busy ? "Assigning..." : `Save & Assign (${assignmentAssignTargetStudentIds.length} Student${assignmentAssignTargetStudentIds.length === 1 ? "" : "s"})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share / Assign Note Modal */}
      {showShareNoteModal && selectedNoteToShare && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowShareNoteModal(false); }}>
          <div className="modal" style={{ maxWidth: "540px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon" style={{ width: "38px", height: "38px", background: "#e0e7ff", color: "#3730a3", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <FileText size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>
                    {isTaskRecord(selectedNoteToShare) ? "Assign Task to Students" : "Assign Note to Students"}
                  </h2>
                  <p>
                    {isTaskRecord(selectedNoteToShare)
                      ? `Add more students to the "${selectedNoteToShare.title}" task card.`
                      : `Distribute a copy of "${selectedNoteToShare.title}" individually to your assigned students.`}
                  </p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setShowShareNoteModal(false)}><X size={18} /></button>
            </div>

            <div style={{ marginTop: "16px" }}>
              <div style={{ padding: "10px 14px", background: "#f8fafc", borderRadius: "8px", border: "1px solid var(--line)", marginBottom: "14px", fontSize: "12.5px" }}>
                <strong style={{ color: "var(--ink)", display: "block" }}>{selectedNoteToShare.title}</strong>
                <span style={{ color: "var(--muted)" }}>Category: {selectedNoteToShare.category || "Class Notes"}</span>
              </div>

              {/* Student Selection Checkboxes */}
              <div style={{ padding: "14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                  <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Users size={16} style={{ color: "#4f46e5" }} />
                    Select Students to Assign ({noteShareTargetStudentIds.length} selected) *
                  </strong>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="button compact"
                      style={{ background: "#e0e7ff", color: "#3730a3", fontWeight: 700 }}
                      onClick={() => {
                        const already = new Set(selectedNoteToShare._existingStudentIds || []);
                        setNoteShareTargetStudentIds(Array.from(myAssignedStudentIds).filter((sid) => !already.has(sid)));
                      }}
                    >
                      Select Remaining
                    </button>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setNoteShareTargetStudentIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div style={{ maxHeight: "220px", overflowY: "auto", border: "1px solid var(--line)", borderRadius: "6px", background: "#fff", padding: "4px" }}>
                  {myAssignedStudents.map((student) => {
                    const alreadyAssigned = (selectedNoteToShare._existingStudentIds || []).includes(student.id);
                    const isChecked = alreadyAssigned || noteShareTargetStudentIds.includes(student.id);

                    return (
                      <label
                        key={student.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "8px 10px",
                          borderBottom: "1px solid var(--line)",
                          cursor: alreadyAssigned ? "default" : "pointer",
                          opacity: alreadyAssigned ? 0.65 : 1,
                          background: isChecked ? "rgba(79, 70, 229, 0.05)" : "transparent",
                          borderRadius: "4px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <input
                            type="checkbox"
                            disabled={alreadyAssigned}
                            checked={isChecked}
                            onChange={(e) => {
                              if (alreadyAssigned) return;
                              if (e.target.checked) {
                                setNoteShareTargetStudentIds((prev) => [...prev, student.id]);
                              } else {
                                setNoteShareTargetStudentIds((prev) => prev.filter((id) => id !== student.id));
                              }
                            }}
                          />
                          <div>
                            <strong style={{ fontSize: "13px", display: "block" }}>{student.full_name || student.email}</strong>
                            <small style={{ color: "var(--muted)", fontSize: "11px" }}>{student.email}</small>
                          </div>
                        </div>
                        {alreadyAssigned && <span className="badge green" style={{ fontSize: "10.5px" }}>Already assigned</span>}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="form-actions" style={{ marginTop: "18px" }}>
                <button className="button" type="button" onClick={() => setShowShareNoteModal(false)}>Cancel</button>
                <button
                  className="button primary"
                  disabled={busy || noteShareTargetStudentIds.length === 0}
                  onClick={() => handleShareNoteWithStudents(selectedNoteToShare, noteShareTargetStudentIds)}
                >
                  <Send size={14} /> {busy ? "Assigning..." : `Assign ${isTaskRecord(selectedNoteToShare) ? "Task" : "Note"} to ${noteShareTargetStudentIds.length} Student${noteShareTargetStudentIds.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Student Details Modal */}
      {selectedStudentDetail && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setSelectedStudentDetail(null); }}>
          <div className="modal" style={{ maxWidth: "620px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="student-avatar" style={{ width: "42px", height: "42px", background: "#16a34a", color: "#fff", fontSize: "16px", fontWeight: 700 }}>
                  {(selectedStudentDetail.full_name || selectedStudentDetail.email || "S").slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>{selectedStudentDetail.full_name || "Student Profile"}</h2>
                  <p style={{ margin: 0 }}>{selectedStudentDetail.email} · {selectedStudentDetail.timing || "Standard Program"}</p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setSelectedStudentDetail(null)}><X size={18} /></button>
            </div>

            <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {/* Student Metadata */}
              <div style={{ padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid var(--line)", display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <div>
                  <span style={{ fontSize: "11px", color: "var(--muted)", textTransform: "uppercase", display: "block" }}>Program Timing</span>
                  <strong style={{ fontSize: "13px", color: "var(--ink)", display: "block", marginTop: "2px" }}>
                    {selectedStudentDetail.timing || "Standard Program"}
                  </strong>
                </div>

                <div>
                  <span style={{ fontSize: "11px", color: "var(--muted)", textTransform: "uppercase", display: "block" }}>Trainer Status</span>
                  <span className="badge green" style={{ fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "3px", marginTop: "2px" }}>
                    <Check size={11} /> Assigned to You
                  </span>
                </div>
              </div>

              {/* Enrolled Courses */}
              {(() => {
                const liveDetailStudent = studentsById[selectedStudentDetail.id] || selectedStudentDetail;
                const detailEnrollments = getTrainerStudentEnrollments(liveDetailStudent.id);
                const detailComp = getStudentCompletionSummary(detailEnrollments, liveDetailStudent);
                return (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                  <strong style={{ fontSize: "13px", color: "var(--ink)" }}>
                    Enrolled Courses ({detailEnrollments.length})
                  </strong>
                  <button
                    type="button"
                    className="button compact"
                    disabled={enrollBusy}
                    style={{
                      fontSize: "11.5px",
                      background: detailComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                      color: "#166534",
                      borderColor: detailComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                    }}
                    onClick={() => handleToggleClassCompletion(liveDetailStudent, !detailComp.isAllCompleted)}
                  >
                    <CheckCircle2 size={12} />
                    <span>{detailComp.isAllCompleted ? "All Classes Completed ✓ (Reopen)" : "Mark All Classes Completed"}</span>
                  </button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {detailEnrollments
                    .map((e) => ({
                      ...(coursesById[e.course_id] || { id: e.course_id, code: "COURSE", name: "Enrolled Course" }),
                      is_completed: Boolean(e.is_completed),
                    }))
                    .map((c) => (
                      <div key={c.id} className="trainer-enroll-item" style={{ padding: "8px 12px", background: c.is_completed ? "#f0fdf4" : "#f1f5f9", border: c.is_completed ? "1px solid #bbf7d0" : undefined, borderRadius: "6px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span className="badge blue" style={{ fontSize: "11px" }}>{c.code}</span>
                          <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{c.name}</strong>
                          {c.is_completed && (
                            <span className="badge green" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                              <CheckCircle2 size={10} /> Completed
                            </span>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <small style={{ color: "var(--muted)" }}>{c.schedule || "Regular"}</small>
                          <button
                            type="button"
                            className="button compact"
                            style={{
                              fontSize: "11px",
                              padding: "2px 8px",
                              background: c.is_completed ? "#dcfce7" : "#eef2ff",
                              color: c.is_completed ? "#166534" : "#3730a3",
                              borderColor: c.is_completed ? "#86efac" : "#c7d2fe",
                            }}
                            disabled={enrollBusy}
                            onClick={() => handleToggleClassCompletion(selectedStudentDetail, !c.is_completed, c)}
                          >
                            <CheckCircle2 size={11} /> {c.is_completed ? "Reopen" : "Mark Completed"}
                          </button>
                          <button
                            type="button"
                            className="button compact ghost"
                            style={{ color: "#ef4444", padding: "2px 6px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "3px" }}
                            title="Remove student from this course"
                            disabled={enrollBusy}
                            onClick={() => handleTrainerUnenrollCourse(selectedStudentDetail.id, c.id)}
                          >
                            <X size={12} /> Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  {!detailEnrollments.length && (
                    <span style={{ fontSize: "13px", color: "var(--muted)" }}>Not enrolled in any of your courses yet.</span>
                  )}
                </div>
                </div>
                );
              })()}

                {/* Quick Course Enrollment Selector for Trainers */}
                {myTrainerCourses.filter((c) => !enrollments.some((e) => e.student_id === selectedStudentDetail.id && e.course_id === c.id)).length > 0 && (
                  <div className="trainer-course-enroll-row" style={{ display: "flex", gap: "8px", marginTop: "10px", alignItems: "center", flexWrap: "wrap" }}>
                    <select
                      className="form-input"
                      style={{ fontSize: "12px", padding: "6px 10px", flex: "1 1 200px", minWidth: 0 }}
                      value={enrollingCourseId}
                      onChange={(e) => setEnrollingCourseId(e.target.value)}
                    >
                      <option value="">Select a course to enroll...</option>
                      {myTrainerCourses
                        .filter((c) => !enrollments.some((e) => e.student_id === selectedStudentDetail.id && e.course_id === c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.code}] {c.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="button compact primary"
                      style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                      disabled={!enrollingCourseId || enrollBusy}
                      onClick={() => handleTrainerEnrollCourse(selectedStudentDetail.id, enrollingCourseId)}
                    >
                      <Plus size={13} /> {enrollBusy ? "Enrolling..." : "Enroll"}
                    </button>
                  </div>
                )}

              {/* Attendance Summary */}
              <div>
                <strong style={{ fontSize: "13px", color: "var(--ink)", display: "block", marginBottom: "8px" }}>
                  Attendance Record Summary
                </strong>
                {(() => {
                  const studentRecords = attendanceRecords.filter((r) => r.student_id === selectedStudentDetail.id);
                  const p = studentRecords.filter((r) => normalizeAttendanceStatus(r) === "present").length;
                  const l = studentRecords.filter((r) => normalizeAttendanceStatus(r) === "late").length;
                  const a = studentRecords.filter((r) => normalizeAttendanceStatus(r) === "absent").length;
                  const h = studentRecords.filter((r) => normalizeAttendanceStatus(r) === "holiday").length;
                  const workingDays = p + l + a;
                  const pct = workingDays ? Math.round(((p + l * 0.5) / workingDays) * 100) : 100;

                  return (
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                      <span className="badge green">Present: {p}</span>
                      <span className="badge amber">Late: {l}</span>
                      <span className="badge rose">Absent: {a}</span>
                      {h > 0 && <span className="badge cal-holiday-pill">Holiday: {h}</span>}
                      <span className="badge blue">Overall: {pct}% Rate ({studentRecords.length} check-ins)</span>
                    </div>
                  );
                })()}
              </div>

              {/* Quick Actions */}
              <div className="trainer-modal-quick-actions" style={{ display: "flex", flexWrap: "wrap", gap: "8px", borderTop: "1px solid var(--line)", paddingTop: "14px", marginTop: "4px" }}>
                <button
                  className="button primary"
                  type="button"
                  onClick={() => {
                    setTaskSelectedStudents([selectedStudentDetail.id]);
                    setShowTaskForm(true);
                    setSelectedStudentDetail(null);
                    setActiveTab("Tasks");
                  }}
                  title="Add note or task individually to this student"
                >
                  <CheckCircle2 size={13} /> Add Note / Task
                </button>

                <button
                  className="button primary"
                  type="button"
                  style={{ background: "#059669" }}
                  onClick={() => {
                    setSelectedAssignmentToAssign(myTrainerAssignments[0] || null);
                    setAssignmentAssignTargetStudentIds([selectedStudentDetail.id]);
                    setShowAssignAssignmentModal(true);
                    setSelectedStudentDetail(null);
                    setActiveTab("Assignments");
                  }}
                  title="Assign assignment individually to this student"
                >
                  <BookOpen size={13} /> Assign Assignment
                </button>

                <button
                  className="button primary"
                  type="button"
                  style={{ background: "#7c3aed" }}
                  onClick={() => {
                    setSelectedTestToAssign(assessments[0] || null);
                    setTestTargetStudentIds([selectedStudentDetail.id]);
                    setShowAssignTestModal(true);
                    setSelectedStudentDetail(null);
                    setActiveTab("Tests");
                  }}
                >
                  <ClipboardList size={13} /> Assign Test
                </button>

                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    setNewMsgStudentId(selectedStudentDetail.id);
                    setShowNewMsgModal(true);
                    setSelectedStudentDetail(null);
                    setActiveTab("Messages");
                  }}
                >
                  <Mail size={13} /> Message
                </button>

                <button
                  className="button"
                  type="button"
                  onClick={() => setSelectedStudentDetail(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Note Modal */}
      {editingNote && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setEditingNote(null); }}>
          <div className="modal" style={{ maxWidth: "560px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon note" style={{ width: "38px", height: "38px", background: "#eef2ff", color: "#4f46e5" }}>
                  <Pencil size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>{isTaskRecord(editingNote) ? "Edit Task" : "Edit Note"}</h2>
                  <p style={{ margin: 0 }}>
                    {isTaskRecord(editingNote)
                      ? "Update task title, instructions, category, or Google Drive resource."
                      : "Update note content, instructions, or Google Drive link."}
                  </p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setEditingNote(null)}><X size={18} /></button>
            </div>

            <form onSubmit={handleUpdateNote}>
              <label className="form-field">
                <span>Title *</span>
                <input
                  required
                  value={editingNote.title || ""}
                  onChange={(e) => setEditingNote((prev) => ({ ...prev, title: e.target.value }))}
                />
              </label>

              <div className="form-grid-2" style={{ marginTop: "12px" }}>
                <label className="form-field">
                  <span>Category</span>
                  <select
                    value={editingNote.category || "Class Notes"}
                    onChange={(e) => setEditingNote((prev) => ({ ...prev, category: e.target.value }))}
                  >
                    {NOTE_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    {TASK_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Course</span>
                  <select
                    value={editingNote.course_id || ""}
                    onChange={(e) => setEditingNote((prev) => ({ ...prev, course_id: e.target.value || null }))}
                  >
                    <option value="">General</option>
                    {myTrainerCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Google Drive Resource Link</span>
                <input
                  type="url"
                  placeholder="https://drive.google.com/..."
                  value={editingNote.drive_url || ""}
                  onChange={(e) => setEditingNote((prev) => ({ ...prev, drive_url: e.target.value }))}
                />
              </label>

              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Note Content / Instructions</span>
                <textarea
                  rows={4}
                  value={editingNote.body || ""}
                  onChange={(e) => setEditingNote((prev) => ({ ...prev, body: e.target.value }))}
                />
              </label>

              <div className="modal-actions" style={{ marginTop: "16px" }}>
                <button className="button" type="button" onClick={() => setEditingNote(null)}>
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  {busy ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Assignment Modal */}
      {showAssignmentModal && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) { setShowAssignmentModal(false); setEditingAssignment(null); } }}>
          <div className="modal" style={{ maxWidth: "600px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", background: "#f0fdf4", color: "#16a34a" }}>
                  <BookOpen size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>{editingAssignment ? "Edit Assignment" : "Create New Assignment"}</h2>
                  <p style={{ margin: 0 }}>Define tasks, due dates, and marks. Students can submit via File Upload or URL link.</p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => { setShowAssignmentModal(false); setEditingAssignment(null); }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveAssignment}>
              <label className="form-field">
                <span>Assignment Title *</span>
                <input
                  required
                  placeholder="e.g. Capstone Financial Statement Modeling, React Redux Dashboard"
                  value={assignmentTitle}
                  onChange={(e) => setAssignmentTitle(e.target.value)}
                />
              </label>

              <div className="form-grid-2" style={{ marginTop: "12px" }}>
                <label className="form-field">
                  <span>Linked Course</span>
                  <select
                    value={assignmentCourseId}
                    onChange={(e) => setAssignmentCourseId(e.target.value)}
                  >
                    <option value="">General / All Subjects</option>
                    {myTrainerCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Total Marks</span>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={assignmentTotalMarks}
                    onChange={(e) => setAssignmentTotalMarks(e.target.value)}
                  />
                </label>
              </div>

              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Due Date &amp; Time (Optional)</span>
                <input
                  type="datetime-local"
                  value={assignmentDueDate}
                  onChange={(e) => setAssignmentDueDate(e.target.value)}
                />
              </label>

              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Assignment Description &amp; Instructions</span>
                <textarea
                  rows={4}
                  placeholder="Provide instructions, required deliverable format (PDF, DOCX, ZIP, or Google Drive / GitHub link)..."
                  value={assignmentDesc}
                  onChange={(e) => setAssignmentDesc(e.target.value)}
                />
              </label>

              {/* Question Sheet Upload (PDF / DOCX / Reference Link) */}
              <div className="assignment-modal-panel" style={{ marginTop: "12px" }}>
                <strong className="assignment-modal-panel-title">
                  <Paperclip size={14} className="shrink-0" style={{ color: "var(--blue)" }} />
                  <span>Attach Question Paper / File (PDF, DOCX, ZIP — Optional)</span>
                </strong>

                {assignmentExistingQuestionFile && !assignmentQuestionFile && (
                  <div className="assignment-modal-attachment-pill">
                    <span className="assignment-modal-attachment-name">
                      <Paperclip size={14} className="shrink-0" />
                      <span>Current file: <strong>{assignmentExistingQuestionFile.name}</strong></span>
                    </span>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setAssignmentExistingQuestionFile(null)}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                )}

                <label className="form-field">
                  <span>Upload PDF or Word Question File (up to 20 MB)</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.zip,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(e) => setAssignmentQuestionFile(e.target.files?.[0] || null)}
                  />
                  {assignmentQuestionFile && (
                    <div className="assignment-modal-file-note">
                      <span>Selected: <strong>{assignmentQuestionFile.name}</strong> ({(assignmentQuestionFile.size / 1024).toFixed(0)} KB)</span>
                      <button
                        type="button"
                        className="button compact"
                        onClick={() => setAssignmentQuestionFile(null)}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </label>

                <label className="form-field" style={{ marginTop: "8px" }}>
                  <span>Or Question Document Link (Google Drive / External URL)</span>
                  <input
                    type="url"
                    placeholder="https://drive.google.com/file/d/... (optional)"
                    value={assignmentQuestionUrl}
                    onChange={(e) => setAssignmentQuestionUrl(e.target.value)}
                  />
                </label>
              </div>

              {/* Student Upload & Cloud Storage Option */}
              <div className="assignment-modal-storage-box" style={{ marginTop: "12px" }}>
                <div className="assignment-modal-storage-head">
                  <HardDrive size={15} className="shrink-0" />
                  <div>
                    <strong>Student Upload &amp; Cloud Storage Option</strong>
                    <small>Store student submitted assignment files in Cloud Storage and notify on upload.</small>
                  </div>
                </div>
                <label className="assignment-storage-check">
                  <input
                    type="checkbox"
                    checked={assignmentStoreInStorage}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAssignmentStoreInStorage(checked);
                      if (!checked) setAssignmentSubmissionMode("link");
                      else if (assignmentSubmissionMode === "link") setAssignmentSubmissionMode("both");
                    }}
                  />
                  <span>Store student uploaded assignment files in our Storage</span>
                </label>
                <label className="form-field" style={{ marginTop: "8px" }}>
                  <span>Allowed Student Submission Type</span>
                  <select
                    value={assignmentSubmissionMode}
                    onChange={(e) => {
                      const mode = e.target.value;
                      setAssignmentSubmissionMode(mode);
                      setAssignmentStoreInStorage(mode !== "link");
                    }}
                  >
                    <option value="both">File Upload (Store in Cloud Storage) or URL Link</option>
                    <option value="file">File Upload Only (Required in Cloud Storage)</option>
                    <option value="link">External Link / Text Only (Do Not Store Files)</option>
                  </select>
                </label>
              </div>

              {/* Target Students */}
              <div className="assignment-modal-panel" style={{ marginTop: "14px" }}>
                <div className="assignment-modal-roster-head">
                  <strong>
                    Target Students ({assignmentTargetStudentIds.length} of {myAssignedStudents.length} selected)
                  </strong>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setAssignmentTargetStudentIds(Array.from(myAssignedStudentIds))}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => setAssignmentTargetStudentIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="assignment-student-check-list">
                  {myAssignedStudents.map((s) => {
                    const isChecked = assignmentTargetStudentIds.includes(s.id);
                    return (
                      <label key={s.id} className={`assignment-student-check-row ${isChecked ? "is-checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) setAssignmentTargetStudentIds((prev) => [...prev, s.id]);
                            else setAssignmentTargetStudentIds((prev) => prev.filter((id) => id !== s.id));
                          }}
                        />
                        <span>{s.full_name || s.email}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: "16px" }}>
                <button className="button" type="button" onClick={() => { setShowAssignmentModal(false); setEditingAssignment(null); }}>
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  {busy ? "Saving..." : editingAssignment ? "Update Assignment" : "Publish Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Submissions & Grading Modal */}
      {showSubmissionsModal && selectedAssignmentForSubmissions && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowSubmissionsModal(false); }}>
          <div className="modal" style={{ maxWidth: "780px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", background: "#f0fdf4", color: "#16a34a" }}>
                  <Award size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>Submissions: {selectedAssignmentForSubmissions.title}</h2>
                  <p style={{ margin: 0 }}>
                    Max score: <strong>{selectedAssignmentForSubmissions.total_marks || 100} pts</strong> · Total submissions received: <strong>{assignmentSubmissions.filter((s) => s.assignment_id === selectedAssignmentForSubmissions.id).length}</strong>
                  </p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setShowSubmissionsModal(false)}><X size={18} /></button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "14px", maxHeight: "65vh", overflowY: "auto", paddingRight: "4px" }}>
              {(() => {
                const recipIds = new Set(
                  assignmentRecipients
                    .filter((r) => r.assignment_id === selectedAssignmentForSubmissions.id)
                    .map((r) => r.student_id)
                );
                const subStudentIds = new Set(
                  assignmentSubmissions
                    .filter((s) => s.assignment_id === selectedAssignmentForSubmissions.id)
                    .map((s) => s.student_id)
                );
                const rosterMap = new Map();
                myAssignedStudents.forEach((s) => rosterMap.set(s.id, s));
                students.forEach((s) => {
                  if (recipIds.has(s.id) || subStudentIds.has(s.id)) {
                    rosterMap.set(s.id, s);
                  }
                });
                const modalStudents = Array.from(rosterMap.values());
                if (!modalStudents.length) {
                  return (
                    <div className="card portal-empty">
                      <span>No students assigned to your profile yet.</span>
                    </div>
                  );
                }
                return modalStudents.map((student) => {
                  const sub = assignmentSubmissions.find((s) => s.assignment_id === selectedAssignmentForSubmissions.id && s.student_id === student.id);
                  const hasSubmission = Boolean(sub);
                  const draftKey = sub?.id || `${selectedAssignmentForSubmissions.id}-${student.id}`;
                  const currentGrading = gradingState[draftKey] ?? { grade: sub?.grade ?? "", feedback: sub?.feedback ?? "" };
                  const subLink = sub?.submission_link || (sub?.submission_type === "Link" ? sub?.answer_text : "");
                  const cleanSubFileName = sub?.file_path ? getSubmissionFileName(sub.file_path, "Submitted File") : "";
                  const assignCourse = coursesById[selectedAssignmentForSubmissions.course_id] || null;

                  return (
                    <div
                      key={student.id}
                      className="card"
                      style={{
                        padding: "16px",
                        background: hasSubmission ? "#ffffff" : "#f8fafc",
                        border: hasSubmission ? "1px solid var(--line)" : "1px dashed var(--line)",
                        borderRadius: "10px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <span className="student-avatar" style={{ width: "32px", height: "32px", fontSize: "12px" }}>
                            {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "block" }}>
                              {student.full_name || "Unnamed Student"}
                            </strong>
                            <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>{student.email}</small>
                          </div>
                        </div>

                        {hasSubmission ? (
                          <div className="trainer-students-filter-row" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <span className="badge green" style={{ fontWeight: 700, fontSize: "11px" }}>
                              <Check size={11} strokeWidth={3} /> Completed
                            </span>
                            <span className="badge blue" style={{ fontSize: "11px" }}>
                              {sub.submission_type || "File"}
                            </span>
                            <span style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                              {formatDateTime(sub.submitted_at, "Recently")}
                            </span>
                          </div>
                        ) : (
                          <span className="badge amber" style={{ fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <Clock3 size={11} /> Pending Online / In-Person Evaluation
                          </span>
                        )}
                      </div>

                      <div style={{ marginTop: "10px", paddingTop: "10px", borderTop: "1px solid var(--line)" }}>
                        {/* Submission Deliverables (if any) */}
                        {hasSubmission && sub.file_path && (
                          <div className="assignment-modal-attachment-pill" style={{ marginBottom: "8px" }}>
                            <span className="assignment-modal-attachment-name">
                              <Paperclip size={13} className="shrink-0" />
                              <span>Uploaded File: <strong>{cleanSubFileName}</strong></span>
                            </span>
                          </div>
                        )}
                        {hasSubmission && (
                          <div className="trainer-sub-modal-actions">
                            {(sub.file_path || subLink) && (
                              <button
                                className="button primary compact"
                                type="button"
                                onClick={() =>
                                  setEvaluatingSubmission({
                                    assignment: selectedAssignmentForSubmissions,
                                    student,
                                    submission: sub,
                                    course: assignCourse,
                                  })
                                }
                                title="Preview submitted document and evaluate"
                              >
                                <Eye size={13} /> View &amp; Evaluate
                              </button>
                            )}
                            {sub.file_path && (
                              <>
                                <button
                                  className="button compact"
                                  type="button"
                                  onClick={() => handleOpenSubmissionFileDirect(sub)}
                                  title={`Open ${cleanSubFileName}`}
                                >
                                  <ExternalLink size={13} /> Open
                                </button>
                                <button
                                  className="button compact"
                                  type="button"
                                  onClick={() => handleDownloadSubmissionFile(sub.file_path)}
                                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#f0fdf4", borderColor: "#bbf7d0", color: "#166534" }}
                                  title={`Download ${cleanSubFileName}`}
                                >
                                  <Download size={13} /> Download
                                </button>
                                <button
                                  className="button compact"
                                  type="button"
                                  onClick={() => handleDeleteStudentSubmissionFile(sub)}
                                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#fee2e2", borderColor: "#fca5a5", color: "#991b1b" }}
                                  title="Manually delete student uploaded file"
                                >
                                  <Trash2 size={12} /> Delete File Manually
                                </button>
                              </>
                            )}
                            {subLink && (
                              <a
                                className="button compact"
                                href={subLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#eff6ff", borderColor: "#bfdbfe", color: "#1e40af", textDecoration: "none" }}
                              >
                                <ExternalLink size={13} /> Open Submission URL
                              </a>
                            )}
                            {sub.answer_text && sub.submission_type !== "Link" && sub.answer_text !== "(File attachment)" && (
                              <div style={{ width: "100%", fontSize: "12.5px", background: "#f8fafc", padding: "8px 12px", borderRadius: "6px", border: "1px solid var(--line)", marginTop: "4px" }}>
                                <strong>Student Notes:</strong> {sub.answer_text}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Inline Grading Form for All Students */}
                        <div className="trainer-inline-grade-row">
                          <label className="trainer-grade-score">
                            <span>Score:</span>
                            <input
                              type="number"
                              min="0"
                              max={selectedAssignmentForSubmissions.total_marks || 100}
                              step="0.5"
                              placeholder="Marks"
                              value={currentGrading?.grade ?? ""}
                              onChange={(e) =>
                                setGradingState((prev) => ({
                                  ...prev,
                                  [draftKey]: { ...(prev[draftKey] || {}), grade: e.target.value },
                                }))
                              }
                            />
                            <small>/ {selectedAssignmentForSubmissions.total_marks || 100}</small>
                          </label>

                          <input
                            className="trainer-grade-feedback"
                            placeholder="Feedback comments for student..."
                            value={currentGrading?.feedback ?? ""}
                            onChange={(e) =>
                              setGradingState((prev) => ({
                                ...prev,
                                [draftKey]: { ...(prev[draftKey] || {}), feedback: e.target.value },
                              }))
                            }
                          />

                          <div className="trainer-grading-btns">
                            <button
                              className="button primary compact trainer-grade-save-btn"
                              type="button"
                              disabled={savingGradeId === draftKey}
                              onClick={() => handleSaveGrade(selectedAssignmentForSubmissions.id, student.id, sub?.id, selectedAssignmentForSubmissions.total_marks || 100)}
                            >
                              <Check size={14} /> <span>{savingGradeId === draftKey ? "Saving..." : sub?.graded_at ? "Update Grade" : "Save Grade"}</span>
                            </button>

                            {!sub?.file_path && !subLink && (
                              <button
                                className="button compact trainer-grade-eval-btn"
                                type="button"
                                onClick={() =>
                                  setEvaluatingSubmission({
                                    assignment: selectedAssignmentForSubmissions,
                                    student,
                                    submission: sub || null,
                                    course: assignCourse,
                                  })
                                }
                              >
                                <Eye size={14} /> <span>Evaluate</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {sub?.graded_at && (
                          <div style={{ marginTop: "6px", fontSize: "11px", color: "#15803d", display: "flex", alignItems: "center", gap: "4px" }}>
                            <CheckCircle2 size={12} /> Graded: {sub.grade} / {selectedAssignmentForSubmissions.total_marks || 100} pts {sub.feedback ? `· "${sub.feedback}"` : ""}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            <div className="modal-actions" style={{ marginTop: "16px" }}>
              <button className="button" type="button" onClick={() => setShowSubmissionsModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Test Modal */}
      {showCreateTestModal && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowCreateTestModal(false); }}>
          <div className="modal" style={{ maxWidth: testDeliveryType === "built_in" ? "820px" : "600px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon test" style={{ width: "38px", height: "38px" }}>
                  <ClipboardList size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>Create New Assessment / Proctored Test</h2>
                  <p style={{ margin: 0 }}>Build a proctored JSON quiz with camera/tab controls or link an external exam.</p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setShowCreateTestModal(false)}><X size={18} /></button>
            </div>

            <form onSubmit={handleCreateTest}>
              <label className="form-field">
                <span>Test / Assessment Title *</span>
                <input
                  required
                  placeholder="e.g. Midterm Evaluation, SAP FICO Proctored Quiz"
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                />
              </label>

              <div className="form-grid-2" style={{ marginTop: "12px" }}>
                <label className="form-field">
                  <span>Linked Course</span>
                  <select
                    value={testCourseId}
                    onChange={(e) => setTestCourseId(e.target.value)}
                  >
                    <option value="">General Assessment</option>
                    {myTrainerCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Delivery Method</span>
                  <select
                    value={testDeliveryType}
                    onChange={(e) => setTestDeliveryType(e.target.value)}
                  >
                    <option value="built_in">Proctored Built-in Quiz (JSON Question Bank)</option>
                    <option value="external">External Exam Link (Google Forms / LMS)</option>
                  </select>
                </label>
              </div>

              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Test Description &amp; Instructions</span>
                <textarea
                  rows={2}
                  placeholder="Enter assessment syllabus, rules, and evaluation guidelines..."
                  value={testDescription}
                  onChange={(e) => setTestDescription(e.target.value)}
                />
              </label>

              {testDeliveryType === "external" ? (
                <div className="form-grid-3 trainer-form-grid-3" style={{ marginTop: "12px" }}>
                  <label className="form-field">
                    <span>Total Marks</span>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={testTotalMarks}
                      onChange={(e) => setTestTotalMarks(e.target.value)}
                    />
                  </label>
                  <label className="form-field">
                    <span>Duration (Minutes)</span>
                    <input
                      type="number"
                      min="5"
                      max="360"
                      value={testDuration}
                      onChange={(e) => setTestDuration(e.target.value)}
                    />
                  </label>
                  <label className="form-field">
                    <span>External Exam Link *</span>
                    <input
                      type="url"
                      required
                      placeholder="https://forms.google.com/..."
                      value={testExternalUrl}
                      onChange={(e) => setTestExternalUrl(e.target.value)}
                    />
                  </label>
                </div>
              ) : (
                <div style={{ marginTop: "14px" }}>
                  <ProctoredQuizConfigPanel
                    rawJson={testRawJson}
                    onRawJsonChange={setTestRawJson}
                    settings={testProctorSettings}
                    onSettingsChange={setTestProctorSettings}
                    compact={true}
                  />
                </div>
              )}

              <div className="trainer-test-target-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <strong style={{ fontSize: "12.5px", color: "var(--ink)" }}>
                    Target Students ({testTargetStudentIds.length} of {myAssignedStudents.length} selected)
                  </strong>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="button compact"
                      style={{ fontSize: "11px" }}
                      onClick={() => setTestTargetStudentIds(Array.from(myAssignedStudentIds))}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      className="button compact"
                      style={{ fontSize: "11px" }}
                      onClick={() => setTestTargetStudentIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="trainer-test-target-list compact">
                  {myAssignedStudents.map((s) => {
                    const isChecked = testTargetStudentIds.includes(s.id);
                    return (
                      <label key={s.id} className={`trainer-test-target-row compact ${isChecked ? "is-checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) setTestTargetStudentIds((prev) => [...prev, s.id]);
                            else setTestTargetStudentIds((prev) => prev.filter((id) => id !== s.id));
                          }}
                        />
                        <span>{s.full_name || s.email}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: "16px" }}>
                <button className="button" type="button" onClick={() => setShowCreateTestModal(false)}>
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  {busy ? "Creating..." : "Create & Publish Test"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Material Modal */}
      {editingMaterial && (
        <EditMaterialModal
          material={editingMaterial}
          courses={myTrainerCourses}
          onClose={() => setEditingMaterial(null)}
          onSave={handleUpdateMaterial}
          onDelete={handleDeleteMaterial}
        />
      )}

      {/* Edit Test / Proctored Quiz Modal */}
      {editingTrainerTest && (
        <EditTestModal
          test={editingTrainerTest}
          students={myAssignedStudents}
          courses={myTrainerCourses}
          currentRecipients={assessmentRecipients
            .filter((r) => r.assessment_id === editingTrainerTest.id && myAssignedStudentIds.has(r.student_id))
            .map((r) => r.student_id)}
          supabase={supabase}
          onClose={() => setEditingTrainerTest(null)}
          onSave={handleUpdateTrainerTest}
          onDelete={(t) => handleDeleteTest(t.id, true)}
        />
      )}

      {/* Document Viewer Modal */}
      {viewingDoc && (
        <SecureDocumentViewer
          title={viewingDoc.title}
          subtitle={viewingDoc.subtitle}
          url={viewingDoc.url}
          directDownloadUrl={viewingDoc.directDownloadUrl}
          fileName={viewingDoc.fileName}
          fileType={viewingDoc.fileType}
          bodyText={viewingDoc.bodyText}
          userEmail={user?.email}
          isSuperuser={false}
          isTrainer={true}
          downloadStatus="approved"
          onClose={() => setViewingDoc(null)}
          onDownload={() => {
            triggerDocumentDownload(
              supabase,
              viewingDoc.filePath,
              viewingDoc.fileName || viewingDoc.title || "document",
              viewingDoc.url || ""
            ).catch((err) => setError(`Download failed: ${err.message}`));
          }}
        />
      )}

      {editingMyProfile && (
        <EditTrainerModal
          trainer={activeTrainer || profile || { id: activeTrainerId, email: user?.email }}
          isOwnProfile={!isAdminPreview}
          onClose={() => setEditingMyProfile(false)}
          onSave={handleUpdateMyProfile}
        />
      )}

      {evaluatingSubmission && (
        <SubmissionEvaluationModal
          supabase={supabase}
          assignment={evaluatingSubmission.assignment}
          student={evaluatingSubmission.student}
          submission={evaluatingSubmission.submission}
          course={evaluatingSubmission.course}
          evaluatorRole="Trainer"
          onClose={() => setEvaluatingSubmission(null)}
          onSaved={(savedSub) => {
            setAssignmentSubmissions((prev) => {
              const idx = prev.findIndex(
                (s) => s.assignment_id === savedSub.assignment_id && s.student_id === savedSub.student_id
              );
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], ...savedSub };
                return next;
              }
              return [savedSub, ...prev];
            });
            const draftKey = savedSub.id || `${savedSub.assignment_id}-${savedSub.student_id}`;
            setGradingState((prev) => ({
              ...prev,
              [draftKey]: { grade: savedSub.grade ?? "", feedback: savedSub.feedback ?? "" },
            }));
            setToast(
              `Evaluation (${savedSub.grade}/${evaluatingSubmission.assignment?.total_marks || 100}) saved for ${
                evaluatingSubmission.student?.full_name || evaluatingSubmission.student?.email || "Student"
              }.`
            );
            setEvaluatingSubmission(null);
          }}
        />
      )}

      {viewingMyProfileModal && (
        <TrainerProfileReviewsModal
          trainer={activeTrainer || profile || { id: activeTrainerId, email: user?.email }}
          courses={myTrainerCourses}
          reviews={trainerReviews}
          studentCount={myTrainerStudentCount}
          isOwnProfile={true}
          canReview={false}
          reviewsTableMissing={reviewsTableMissing}
          onEditProfile={() => setEditingMyProfile(true)}
          onClose={() => setViewingMyProfileModal(false)}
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
                  <h2>{isAdminPreview ? "Set Trainer Password" : "Set / Change Password"}</h2>
                  <p>{activeTrainer?.full_name || activeTrainer?.email || "Trainer account"}</p>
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

            <form className="modal-form" onSubmit={handleTrainerPasswordSubmit}>
              <label className="form-field">
                <span>New Password (at least 6 characters)</span>
                <div className="cred-modal-input-row">
                  <input
                    type={showTrainerPasswordInput ? "text" : "password"}
                    minLength={6}
                    required
                    value={newTrainerPassword}
                    onChange={(e) => setNewTrainerPassword(e.target.value)}
                    placeholder="Enter new password"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="button compact"
                    onClick={() => setShowTrainerPasswordInput((prev) => !prev)}
                  >
                    {showTrainerPasswordInput ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>

              <label className="form-field">
                <span>Confirm Password</span>
                <input
                  type={showTrainerPasswordInput ? "text" : "password"}
                  minLength={6}
                  required
                  value={confirmTrainerPassword}
                  onChange={(e) => setConfirmTrainerPassword(e.target.value)}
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
      {leaveModalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingLeave) setLeaveModalOpen(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "480px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  className="portal-item-icon assignment"
                  style={{
                    width: "38px",
                    height: "38px",
                    background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                    color: "#ffffff",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <CalendarClock size={18} />
                </span>
                <div>
                  <h2>{editingLeaveId ? "Edit Week Off / Leave" : "Mark Week Off / Leave"}</h2>
                  <p>Record your daily leave, week off, half day, or permission for Admin Reports.</p>
                </div>
              </div>
              <button
                type="button"
                className="quiet-icon"
                onClick={() => !savingLeave && setLeaveModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-form" onSubmit={handleMarkTrainerLeave}>
              <label className="form-field">
                <span>Date *</span>
                <input
                  type="date"
                  required
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span>Status / Leave Type *</span>
                <select
                  required
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                >
                  {TRAINER_LEAVE_TYPES.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Reason / Note (optional)</span>
                <textarea
                  rows={3}
                  value={leaveNote}
                  onChange={(e) => setLeaveNote(e.target.value)}
                  placeholder="e.g. Scheduled Sunday week off, fever / sick leave, morning permission…"
                />
              </label>

              <div className="form-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setLeaveModalOpen(false)}
                  disabled={savingLeave}
                >
                  Cancel
                </button>
                <button type="submit" className="button primary" disabled={savingLeave}>
                  {savingLeave ? "Saving…" : "Save Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ToastPopup message={toast} onDismiss={() => setToast("")} />
      {!isAdminPreview && <BackToTopButton />}
    </div>
  );
}

