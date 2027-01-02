import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BadgeCheck, BarChart3, BookOpen, Briefcase, CalendarClock, CalendarPlus, Check, CheckCircle2, Clock3, Copy, Database, ExternalLink, Eye,
  FileSpreadsheet, FileText, GraduationCap, HardDrive, KeyRound, Link2, Lock, LogOut, Mail, MapPin,
  Pencil, Play, Plus, RefreshCw, Search, ShieldCheck, Star, Trash2, Upload, Users, X
} from "lucide-react";
import { getFunctionErrorMessage } from "../lib/functionErrors.js";
import EditCourseModal from "../components/EditCourseModal";
import EditRecordModal from "../components/EditRecordModal";
import EditStudentModal from "../components/EditStudentModal";
import EditTrainerModal from "../components/EditTrainerModal";
import EditMaterialModal from "../components/EditMaterialModal";
import AttendanceCalendar from "../components/AttendanceCalendar";
import LoadingSkeleton from "../components/LoadingSkeleton";
import KpiTimestampFooter from "../components/KpiTimestampFooter";
import { useSavingOverlay } from "../lib/savingOverlay.js";
import SecureDocumentViewer from "../components/SecureDocumentViewer";
import StudentAccessModal from "../components/StudentAccessModal";
import ApproveStudentModal from "../components/ApproveStudentModal";
import CreateTrainerModal from "../components/CreateTrainerModal";
import AssignTrainerStudentsModal from "../components/AssignTrainerStudentsModal";
import TrainerProfileReviewsModal, { StarRow } from "../components/TrainerProfileReviewsModal";
import TrainerSessionToggleButton from "../components/TrainerSessionToggleButton";
import FestivalBanner from "../components/FestivalBanner";
import CourseDrilldownShell, { filterItemsByCourseSelection } from "../components/CourseDrilldownShell";
import { cleanStudentUploadedFiles, previewStudentUploadedFiles } from "../lib/storageCleanup.js";
import { extractDriveUrl, cleanNoteBody, getDriveDocTypeLabel, getDriveDownloadExportUrl, resolveStorageSignedUrl, triggerDocumentDownload, uploadDocumentAttachment } from "../lib/driveUtils.js";
import { isHolidayRecord, normalizeAttendanceStatus, cleanAttendanceNote, insertAttendanceWithFallback, updateAttendanceWithFallback, getStudentBatchType, getBatchScheduleLabel, isScheduledAttendanceDay, isWeekendStudentOffDay, getDefaultOffDayHolidayNote } from "../lib/attendanceUtils.js";
import { isInternshipCourse, isItCourse, isSapCourse, getStudentCompletionSummary, fetchStudentProfilesSafe, fetchCourseEnrollmentsSafe, updateEnrollmentClassCompletion, isAttendanceLockedForStudent, partitionStudentsByCompletion } from "../lib/courseUtils.js";
import { TASK_CATEGORY_OPTIONS, NOTE_CATEGORY_OPTIONS, isTaskRecord, isNoteRecord, groupTaskRecords } from "../lib/notesTasksUtils.js";
import { formatReviewerMeta, getExtendedConsentFeedback, getReviewTimestamp, getTrainerStudentCount, mergeWithBaselineReviews, reviewMatchesTrainer, sortReviewsNewestFirst } from "../lib/reviewUtils.js";
import { formatDurationSeconds, formatStudentCode, matchesStudentQuery } from "../lib/exportUtils.js";
import { hasResumeNotificationGrant, RESUME_ACCESS_MARKER_TITLE } from "../lib/resumeBuilderUtils.js";
import {
  TRAINER_SESSION_STATUSES,
  computeTrainerSessionSeconds,
  formatClockTime,
  formatDurationHms,
  formatReadableDay,
  getSessionDayIso,
  getTrainerAvailabilitySummary,
  getTrainerSessionStatusMeta,
  hasLoggedInOnDate,
  isSessionRunning,
  msUntilNextMidnight,
  toLocalDateIso,
} from "../lib/trainerSessionUtils.js";

const headings = {
  Overview: ["Workspace", "Admin overview", "Manage students, course access, and learning records in one place."],
  Students: ["People", "Students", "Approve access, invite students, and manage student accounts."],
  Trainers: ["Faculty & Staff", "Trainers & Instructors", "Create trainer accounts, manage credentials, and assign timing."],
  Reviews: ["Feedback & Ratings", "Student Reviews & Ratings", "View, edit, approve for dashboard showcase, or delete student reviews."],
  Courses: ["Academic programs", "Courses", "Create courses, manage schedules and instructors, and enroll students."],
  Internships: ["Internship Programs", "Internship Session", "Create internship tracks, enroll interns, assign mentors, and manage tasks, attendance, syllabus, and feedback."],
  Syllabus: ["Academic curriculum", "Course Syllabus", "Upload, review, and distribute course syllabi, curriculum roadmaps, and learning goals across all courses."],
  Attendance: ["Academic operations", "Attendance", "Record and review daily student attendance."],
  Tasks: ["Academic & Student support", "Tasks", "Assign tasks, homework, and practice milestones to students separately or in batches."],
  Notes: ["Academic & Student support", "Notes", "Create and distribute class notes, study guides, and Google Drive resources to students."],
};

function formatCourseDate(value) {
  if (!value) return "Recently added";
  try {
    const d = new Date(value);
    if (isNaN(d.getTime())) return "Recently added";
    return `Added ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(d)}`;
  } catch {
    return "Recently added";
  }
}

function AdminManagementView({ view, supabase, user, query, onToast = () => {}, onNavigate }) {
  const [students, setStudents] = useState([]);
  const [studentCodesById, setStudentCodesById] = useState({});
  const [trainers, setTrainers] = useState([]);
  const [trainerSessions, setTrainerSessions] = useState([]);
  const [trainerSessionTrainerFilter, setTrainerSessionTrainerFilter] = useState("all");
  const [trainerSessionStatusFilter, setTrainerSessionStatusFilter] = useState("all");
  const [trainerSessionModalOpen, setTrainerSessionModalOpen] = useState(false);
  const [trainerSessionEditId, setTrainerSessionEditId] = useState("");
  const [trainerSessionFormTrainerId, setTrainerSessionFormTrainerId] = useState("");
  const [trainerSessionFormDate, setTrainerSessionFormDate] = useState(() => toLocalDateIso());
  const [trainerSessionFormStatus, setTrainerSessionFormStatus] = useState("week_off");
  const [trainerSessionFormLoginTime, setTrainerSessionFormLoginTime] = useState("");
  const [trainerSessionFormLogoutTime, setTrainerSessionFormLogoutTime] = useState("");
  const [trainerSessionFormNote, setTrainerSessionFormNote] = useState("");
  const [savingTrainerSession, setSavingTrainerSession] = useState(false);
  const [deletingTrainerSessionId, setDeletingTrainerSessionId] = useState("");
  const [punchingTrainerSessionId, setPunchingTrainerSessionId] = useState("");
  const [todayDayIso, setTodayDayIso] = useState(() => toLocalDateIso());
  const [adminNowTickMs, setAdminNowTickMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => {
      setTodayDayIso(toLocalDateIso());
    }, msUntilNextMidnight());
    return () => clearTimeout(timer);
  }, [todayDayIso]);

  const anyTrainerSessionRunning = useMemo(
    () => trainerSessions.some((s) => isSessionRunning(s)),
    [trainerSessions]
  );

  useEffect(() => {
    if (!anyTrainerSessionRunning) return undefined;
    setAdminNowTickMs(Date.now());
    const timer = setInterval(() => {
      setAdminNowTickMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [anyTrainerSessionRunning]);
  const [trainerStudents, setTrainerStudents] = useState([]);
  const [assigningTrainer, setAssigningTrainer] = useState(null);
  const [showTrainerModal, setShowTrainerModal] = useState(false);
  const [trainerSearch, setTrainerSearch] = useState("");
  const [courses, setCourses] = useState([]);
  const [newCourseTrainerId, setNewCourseTrainerId] = useState("");
  const [newCourseInstructor, setNewCourseInstructor] = useState("");
  const [enrollments, setEnrollments] = useState([]);
  const [records, setRecords] = useState([]);
  const [internAttendance, setInternAttendance] = useState([]);
  const [internSubmissions, setInternSubmissions] = useState([]);
  const [internAssignments, setInternAssignments] = useState([]);
  const [newCourseDepartment, setNewCourseDepartment] = useState("");
  const [storageStats, setStorageStats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);
  const [approvingStudent, setApprovingStudent] = useState(null);
  const [editingTrainer, setEditingTrainer] = useState(null);
  const [viewingTrainerReviews, setViewingTrainerReviews] = useState(null);
  const [trainerReviews, setTrainerReviews] = useState([]);
  const [reviewsTableMissing, setReviewsTableMissing] = useState(false);
  const [togglingReviewId, setTogglingReviewId] = useState("");
  const [togglingResumeId, setTogglingResumeId] = useState("");
  const [editingReview, setEditingReview] = useState(null);
  const [reviewEditDraft, setReviewEditDraft] = useState(null);
  const [savingReviewEdit, setSavingReviewEdit] = useState(false);

  useSavingOverlay(
    busy || savingTrainerSession || savingReviewEdit,
    savingTrainerSession ? "Saving trainer session…" : savingReviewEdit ? "Saving review…" : "Saving changes…"
  );
  const [deletingReviewId, setDeletingReviewId] = useState("");
  const [reviewTrainerFilter, setReviewTrainerFilter] = useState("all");
  const [reviewStatusFilter, setReviewStatusFilter] = useState("all");
  const [ratingAccessSearch, setRatingAccessSearch] = useState("");
  const [ratingAccessFilter, setRatingAccessFilter] = useState("all");
  const [inviteMode, setInviteMode] = useState("single");
  const [inviteBatchType, setInviteBatchType] = useState("weekday");
  const [studentStatus, setStudentStatus] = useState("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [courseSessionFilter, setCourseSessionFilter] = useState("all");
  const [attendancePrefillDate, setAttendancePrefillDate] = useState("");
  const [attendancePrefillStatus, setAttendancePrefillStatus] = useState("present");
  const [attendanceFormStudentId, setAttendanceFormStudentId] = useState("");
  const [attendanceFormCourseId, setAttendanceFormCourseId] = useState("");
  const [attendanceFormDate, setAttendanceFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [recentInvites, setRecentInvites] = useState([]);

  // Notes & Access state
  const [viewingNoteDoc, setViewingNoteDoc] = useState(null);
  const [noteRecipientType, setNoteRecipientType] = useState("single"); // individual student
  const [noteDriveUrl, setNoteDriveUrl] = useState("");
  const [noteFilter, setNoteFilter] = useState("all"); // "all" | "drive"
  const [notePrefillStudentId, setNotePrefillStudentId] = useState("");
  const [selectedStudentFilter, setSelectedStudentFilter] = useState("all");
  const [notesSummary, setNotesSummary] = useState([]);
  const [managingStudentAccess, setManagingStudentAccess] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [assessmentRecipients, setAssessmentRecipients] = useState([]);
  const [materialRecipients, setMaterialRecipients] = useState([]);
  const [allStudentNotes, setAllStudentNotes] = useState([]);
  const [noteDownloadRequests, setNoteDownloadRequests] = useState([]);
  const [noteDownloadRequestsLoaded, setNoteDownloadRequestsLoaded] = useState(false);
  const [sharingNoteRecord, setSharingNoteRecord] = useState(null);
  const [shareTargetStudentId, setShareTargetStudentId] = useState("");
  const [sharingBusy, setSharingBusy] = useState(false);
  const [noteSelectedStudentIds, setNoteSelectedStudentIds] = useState([]);
  const [noteStudentSearch, setNoteStudentSearch] = useState("");
  const [noteFormCourseId, setNoteFormCourseId] = useState("");
  const [shareSelectedStudentIds, setShareSelectedStudentIds] = useState([]);
  const [shareStudentSearch, setShareStudentSearch] = useState("");
  const [notesTasksCourseId, setNotesTasksCourseId] = useState(null);

  useEffect(() => {
    setNotesTasksCourseId(null);
  }, [view]);

  useEffect(() => {
    if ((view === "Notes" || view === "Tasks") && notesTasksCourseId && notesTasksCourseId !== "__general__" && notesTasksCourseId !== "__all__") {
      setNoteFormCourseId(notesTasksCourseId);
    }
  }, [view, notesTasksCourseId]);

  // Syllabus state
  const [showUploadSyllabusModal, setShowUploadSyllabusModal] = useState(false);
  const [syllabusCourseId, setSyllabusCourseId] = useState("");
  const [syllabusTitle, setSyllabusTitle] = useState("");
  const [syllabusDescription, setSyllabusDescription] = useState("");
  const [syllabusDriveUrl, setSyllabusDriveUrl] = useState("");
  const [syllabusFile, setSyllabusFile] = useState(null);
  const [editingSyllabus, setEditingSyllabus] = useState(null);
  const [syllabusCourseFilter, setSyllabusCourseFilter] = useState("all");
  const [syllabusSearch, setSyllabusSearch] = useState("");
  const [deletePreviewOpen, setDeletePreviewOpen] = useState(false);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deletePreviewData, setDeletePreviewData] = useState(null);
  const [deleteSelectedKeys, setDeleteSelectedKeys] = useState(() => new Set());
  const [deletePreviewError, setDeletePreviewError] = useState("");

  useEffect(() => {
    if (notePrefillStudentId) {
      setNoteSelectedStudentIds((prev) => Array.from(new Set([...prev, notePrefillStudentId])));
    }
  }, [notePrefillStudentId]);

  const notesCountByStudent = useMemo(() => {
    const source = allStudentNotes.length > 0 ? allStudentNotes.filter(isNoteRecord) : notesSummary;
    const map = {};
    for (const item of source) {
      if (item.student_id) {
        map[item.student_id] = (map[item.student_id] || 0) + 1;
      }
    }
    return map;
  }, [allStudentNotes, notesSummary]);

  const loadData = useCallback(async (forceLoading = false) => {
    if (forceLoading) setLoading(true);
    setError("");
    try {
      const [
        studentResult,
        trainerResult,
        trainerStudentsResult,
        courseResult,
        enrollmentResult,
        storageResult,
        notesSummaryResult,
        materialsResult,
        assessmentsResult,
        assessmentRecipientsResult,
        materialRecipientsResult,
        allNotesResult,
        noteDownloadRequestsResult,
        submissionsResult,
        reviewsResult,
        trainerSessionsResult,
        studentCredCodesResult,
        resumeAccessNotifResult,
      ] = await Promise.all([
        fetchStudentProfilesSafe(supabase),
        supabase.from("profiles").select("id, email, full_name, is_approved, timing, created_at").eq("role", "trainer").order("created_at", { ascending: false }),
        supabase.from("trainer_students").select("trainer_id, student_id").then((r) => r.error ? { data: [] } : r),
        supabase.from("courses").select("id, name, code, description, department, instructor, trainer_id, schedule, room, created_at").order("created_at", { ascending: false }),
        fetchCourseEnrollmentsSafe(supabase).then((r) => (r.error ? { data: [] } : r)),
        supabase.rpc("get_database_storage_stats"),
        supabase.from("student_notes").select("id, student_id"),
        supabase.from("course_materials").select("*").order("created_at", { ascending: false }),
        supabase.from("assessments").select("id, title, description, course_id, due_at, published, created_at").order("created_at", { ascending: false }),
        supabase.from("assessment_recipients").select("assessment_id, student_id"),
        supabase.from("material_recipients").select("material_id, student_id").then((r) => r.error ? { data: [] } : r),
        supabase.from("student_notes").select("id, student_id, course_id, title, body, status, category, due_at, drive_url, material_id, created_at").order("created_at", { ascending: false }).then(async (r) => {
          if (r.error) {
            return supabase.from("student_notes").select("id, student_id, course_id, title, body, drive_url, material_id, created_at").order("created_at", { ascending: false }).then(async (fallbackR) => {
              if (fallbackR.error) {
                return supabase.from("student_notes").select("id, student_id, course_id, title, body, created_at").order("created_at", { ascending: false });
              }
              return fallbackR;
            });
          }
          return r;
        }),
        view === "Notes" || view === "Tasks"
          ? supabase.from("download_requests").select("id, student_id, material_id, note_id, status, reviewed_at")
          : Promise.resolve({ data: [] }),
        supabase.from("assignment_submissions").select("id, file_path").not("file_path", "is", null).then((r) => r.error ? { data: [] } : r),
        supabase.from("trainer_reviews").select("*").order("created_at", { ascending: false }),
        supabase
          .from("trainer_sessions")
          .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by")
          .order("attendance_date", { ascending: false })
          .order("login_at", { ascending: false, nullsFirst: false })
          .limit(300)
          .then((r) => (r.error ? { data: [] } : r)),
        supabase.from("student_credentials").select("student_id, student_code").then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from("student_notifications")
          .select("student_id, title, body, created_at")
          .eq("title", RESUME_ACCESS_MARKER_TITLE)
          .order("created_at", { ascending: false })
          .then((r) => (r.error ? { data: [] } : r)),
      ]);
      const failure = [studentResult, trainerResult, courseResult, enrollmentResult].find((result) => result?.error);
      let resolvedStudents = studentResult?.data ?? [];
      let resolvedTrainers = trainerResult?.data ?? [];
      let resolvedEnrollments = enrollmentResult?.data ?? [];

      if (failure) {
        setError(failure.error.message);
        // Security-definer fallback so Admin Panel still loads students/trainers/enrollments even if profiles RLS has a recursion error
        try {
          const { data: rpcFallback } = await supabase.rpc("get_trainer_student_assignments");
          if (rpcFallback) {
            if (!resolvedStudents.length && Array.isArray(rpcFallback.students)) {
              resolvedStudents = rpcFallback.students.map((s) => ({ ...s, is_approved: s.is_approved ?? true }));
            }
            if (!resolvedTrainers.length && Array.isArray(rpcFallback.trainers)) {
              resolvedTrainers = rpcFallback.trainers.map((t) => ({ ...t, is_approved: t.is_approved ?? true }));
            }
            if (!resolvedEnrollments.length && Array.isArray(rpcFallback.enrollments)) {
              resolvedEnrollments = rpcFallback.enrollments;
            }
          }
        } catch {}
      }

      const resumeNotifsByStudent = new Map();
      for (const row of resumeAccessNotifResult?.data ?? []) {
        if (!row?.student_id) continue;
        if (!resumeNotifsByStudent.has(row.student_id)) {
          resumeNotifsByStudent.set(row.student_id, []);
        }
        resumeNotifsByStudent.get(row.student_id).push(row);
      }
      resolvedStudents = resolvedStudents.map((s) => ({
        ...s,
        can_build_resume: Boolean(
          s.can_build_resume || hasResumeNotificationGrant(resumeNotifsByStudent.get(s.id) || [])
        ),
      }));

      setStudents(resolvedStudents);
      const nextCodes = {};
      for (const row of studentCredCodesResult?.data ?? []) {
        if (row?.student_id && row?.student_code) {
          nextCodes[row.student_id] = row.student_code;
        }
      }
      setStudentCodesById(nextCodes);
      setTrainers(resolvedTrainers);
      setTrainerSessions(trainerSessionsResult?.data ?? []);
      setTrainerStudents(trainerStudentsResult?.data ?? []);
      setCourses(courseResult?.data ?? []);
      setEnrollments(resolvedEnrollments);
      setMaterials(materialsResult?.data ?? []);
      setAssessments(assessmentsResult?.data ?? []);
      setAssessmentRecipients(assessmentRecipientsResult?.data ?? []);
      setMaterialRecipients(materialRecipientsResult?.data ?? []);
      if (view === "Notes" || view === "Tasks") {
        if (noteDownloadRequestsResult?.error) {
          setNoteDownloadRequests([]);
          setNoteDownloadRequestsLoaded(false);
          setError(`Could not load note download permissions: ${noteDownloadRequestsResult.error.message}`);
        } else {
          setNoteDownloadRequests(noteDownloadRequestsResult?.data ?? []);
          setNoteDownloadRequestsLoaded(true);
        }
      } else {
        setNoteDownloadRequests([]);
        setNoteDownloadRequestsLoaded(false);
      }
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
      const loadedAllNotes = allNotesResult.data ?? [];
      setAllStudentNotes(loadedAllNotes);

      if (notesSummaryResult?.data) {
        setNotesSummary(notesSummaryResult.data);
      }

      const activeMaterialsWithFile = (materialsResult.data ?? []).filter((m) => !!m.file_path);
      const activeSubmissionsWithFile = (submissionsResult?.data ?? []).filter((s) => !!s.file_path);
      const totalAttachedCount = activeMaterialsWithFile.length + activeSubmissionsWithFile.length;

      if (storageResult && !storageResult.error && storageResult.data) {
        setStorageStats({
          ...storageResult.data,
          file_used_bytes: totalAttachedCount === 0 ? 0 : (storageResult.data.file_used_bytes || 0),
          file_used_pretty: totalAttachedCount === 0 ? "0 bytes" : (storageResult.data.file_used_pretty || "0 bytes"),
          attached_files_count: totalAttachedCount,
        });
      } else {
        setStorageStats((prev) => ({
          ...(prev || {}),
          file_used_bytes: 0,
          file_used_pretty: "0 bytes",
          attached_files_count: totalAttachedCount,
        }));
      }

      if (view === "Attendance") {
        const { data, error: resultError } = await supabase.from("attendance_records")
          .select("id, student_id, course_id, attendance_date, status, note, created_at")
          .order("attendance_date", { ascending: false });
        if (resultError) setError(resultError.message);
        else setRecords(data ?? []);
      } else if (view === "Notes" || view === "Tasks") {
        setRecords(loadedAllNotes);
      } else if (view === "Internships") {
        const [attRes, assignRes, subRes] = await Promise.all([
          supabase.from("attendance_records").select("id, student_id, course_id, attendance_date, status, note").order("attendance_date", { ascending: false }).then((r) => (r.error ? { data: [] } : r)),
          supabase.from("assignments").select("id, title, course_id, due_at").then((r) => (r.error ? { data: [] } : r)),
          supabase.from("assignment_submissions").select("id, assignment_id, student_id, grade, submitted_at, file_path").then((r) => (r.error ? { data: [] } : r)),
        ]);
        setInternAttendance(attRes.data ?? []);
        setInternAssignments(assignRes.data ?? []);
        setInternSubmissions(subRes.data ?? []);
      }
    } catch (err) {
      setError(err.message || "Failed to load management records.");
    } finally {
      setLoading(false);
    }
  }, [supabase, view]);

  useEffect(() => { loadData(true); }, [loadData]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`admin-management-realtime-${view}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "course_enrollments" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "student_notes" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "download_requests" }, () => loadData())
      .on("postgres_changes", { event: "*", schema: "public", table: "trainer_sessions" }, () => loadData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, view, loadData]);

  function openTrainerSessionModal(existingRow = null, defaultTrainerId = "") {
    const toTimeInput = (isoVal) => {
      if (!isoVal) return "";
      const dt = new Date(isoVal);
      if (Number.isNaN(dt.getTime())) return "";
      return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    };
    if (existingRow) {
      setTrainerSessionEditId(existingRow.id);
      setTrainerSessionFormTrainerId(existingRow.trainer_id || "");
      setTrainerSessionFormDate(getSessionDayIso(existingRow) || toLocalDateIso());
      setTrainerSessionFormStatus(existingRow.session_status || "present");
      setTrainerSessionFormLoginTime(toTimeInput(existingRow.login_at));
      setTrainerSessionFormLogoutTime(toTimeInput(existingRow.logout_at));
      setTrainerSessionFormNote(existingRow.note || "");
    } else {
      setTrainerSessionEditId("");
      setTrainerSessionFormTrainerId(defaultTrainerId || trainers[0]?.id || "");
      setTrainerSessionFormDate(toLocalDateIso());
      setTrainerSessionFormStatus("week_off");
      setTrainerSessionFormLoginTime("");
      setTrainerSessionFormLogoutTime("");
      setTrainerSessionFormNote("");
    }
    setTrainerSessionModalOpen(true);
  }

  async function handleSaveTrainerSession(e) {
    e.preventDefault();
    if (!trainerSessionFormTrainerId || !trainerSessionFormDate || savingTrainerSession) return;
    setSavingTrainerSession(true);
    try {
      const cfg = TRAINER_SESSION_STATUSES.find((s) => s.id === trainerSessionFormStatus);
      const isLeaveOnly = Boolean(cfg?.isLeave);
      const loginIso =
        !isLeaveOnly && trainerSessionFormLoginTime
          ? new Date(`${trainerSessionFormDate}T${trainerSessionFormLoginTime}`).toISOString()
          : null;
      const logoutIso =
        !isLeaveOnly && trainerSessionFormLogoutTime
          ? new Date(`${trainerSessionFormDate}T${trainerSessionFormLogoutTime}`).toISOString()
          : null;
      const durationSeconds =
        loginIso && logoutIso
          ? Math.max(0, Math.round((new Date(logoutIso).getTime() - new Date(loginIso).getTime()) / 1000))
          : null;

      const payload = {
        trainer_id: trainerSessionFormTrainerId,
        attendance_date: trainerSessionFormDate,
        session_status: trainerSessionFormStatus,
        note: trainerSessionFormNote.trim(),
        login_at: loginIso,
        logout_at: logoutIso,
        duration_seconds: durationSeconds,
        marked_by: user?.id || null,
      };
      if (trainerSessionEditId) {
        const { error: updErr } = await supabase
          .from("trainer_sessions")
          .update(payload)
          .eq("id", trainerSessionEditId);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from("trainer_sessions").insert(payload);
        if (insErr) throw insErr;
      }
      setTrainerSessionModalOpen(false);
      setTrainerSessionEditId("");
      setTrainerSessionFormNote("");
      onToast(
        `${cfg?.label || "Attendance"} ${trainerSessionEditId ? "updated" : "recorded"} for ${formatReadableDay(trainerSessionFormDate)}.`
      );
      await loadData(false);
    } catch (err) {
      setError(err?.message || "Could not save trainer session / leave entry.");
    } finally {
      setSavingTrainerSession(false);
    }
  }

  async function handleDeleteTrainerSession(rowId) {
    if (!rowId || deletingTrainerSessionId) return;
    setDeletingTrainerSessionId(rowId);
    try {
      const { error: delErr } = await supabase.from("trainer_sessions").delete().eq("id", rowId);
      if (delErr) throw delErr;
      setTrainerSessions((prev) => prev.filter((item) => item.id !== rowId));
      onToast("Trainer attendance / session log removed.");
    } catch (err) {
      setError(err?.message || "Could not delete trainer log.");
    } finally {
      setDeletingTrainerSessionId("");
    }
  }

  async function handleQuickTrainerLogin(trainer) {
    if (!trainer?.id || punchingTrainerSessionId) return;
    const todayIso = toLocalDateIso();
    if (hasLoggedInOnDate(trainerSessions, trainer.id, todayIso)) {
      onToast(`One login per day only for ${trainer.full_name || trainer.email}. Next login opens tomorrow from 12:00 AM.`);
      return;
    }
    setPunchingTrainerSessionId(trainer.id);
    try {
      const { data: existingToday } = await supabase
        .from("trainer_sessions")
        .select("id")
        .eq("trainer_id", trainer.id)
        .eq("attendance_date", todayIso)
        .not("login_at", "is", null)
        .limit(1);

      if (Array.isArray(existingToday) && existingToday.length > 0) {
        await loadData(false);
        onToast(`One login per day only for ${trainer.full_name || trainer.email}. Next login opens tomorrow from 12:00 AM.`);
        return;
      }

      const nowIso = new Date().toISOString();
      const { data, error: insErr } = await supabase
        .from("trainer_sessions")
        .insert({
          trainer_id: trainer.id,
          attendance_date: todayIso,
          session_status: "present",
          note: "",
          login_at: nowIso,
          marked_by: user?.id || null,
        })
        .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by")
        .single();
      if (insErr) throw insErr;
      setTrainerSessions((prev) => [data, ...prev]);
      onToast(`Login marked for ${trainer.full_name || trainer.email} at ${formatClockTime(nowIso)}.`);
    } catch (err) {
      setError(err?.message || "Could not mark trainer login.");
    } finally {
      setPunchingTrainerSessionId("");
    }
  }

  async function handleQuickTrainerLogout(trainer) {
    if (!trainer?.id || punchingTrainerSessionId) return;
    const openRows = trainerSessions.filter((s) => s.trainer_id === trainer.id && isSessionRunning(s));
    if (!openRows.length) {
      onToast("No active Login found for this trainer.");
      return;
    }
    setPunchingTrainerSessionId(trainer.id);
    try {
      const logoutDate = new Date();
      const logoutIso = logoutDate.toISOString();
      const updated = new Map();
      for (const row of openRows) {
        const startMs = row.login_at ? new Date(row.login_at).getTime() : logoutDate.getTime();
        const durationSeconds = Math.max(0, Math.round((logoutDate.getTime() - startMs) / 1000));
        const { error: upErr } = await supabase
          .from("trainer_sessions")
          .update({ logout_at: logoutIso, duration_seconds: durationSeconds })
          .eq("id", row.id);
        if (upErr) throw upErr;
        updated.set(row.id, { logout_at: logoutIso, duration_seconds: durationSeconds });
      }
      setTrainerSessions((prev) =>
        prev.map((row) => (updated.has(row.id) ? { ...row, ...updated.get(row.id) } : row))
      );
      onToast(`Logout marked for ${trainer.full_name || trainer.email} at ${formatClockTime(logoutIso)}.`);
    } catch (err) {
      setError(err?.message || "Could not mark trainer logout.");
    } finally {
      setPunchingTrainerSessionId("");
    }
  }

  async function createCourseInline({ name, code, department = "", instructor = "", trainer_id = null }) {
    const { data: created, error: createError } = await supabase
      .from("courses")
      .insert({
        name: name.trim(),
        code: code.trim().toUpperCase(),
        department: department.trim(),
        instructor: instructor.trim(),
        trainer_id: trainer_id || null,
        schedule: null,
        room: "",
        description: "",
        created_by: user.id,
      })
      .select("*")
      .single();

    if (createError) throw createError;
    if (created) {
      setCourses((prev) => [created, ...prev]);
    }
    return created;
  }

  async function syncAssignmentsForCourseIds(studentId, courseIds) {
    // Only grant published assignments for the explicitly enrolled courses
    if (!courseIds || courseIds.length === 0) return;
    const { data: courseAssignments } = await supabase
      .from("assignments")
      .select("id")
      .eq("published", true)
      .in("course_id", courseIds);

    if (courseAssignments?.length) {
      await supabase
        .from("assignment_recipients")
        .upsert(
          courseAssignments.map((a) => ({ assignment_id: a.id, student_id: studentId })),
          { onConflict: "assignment_id,student_id" }
        );
    }
  }

  async function approveStudent(student, isApproved) {
    if (isApproved) {
      // Open manual course assignment & credentials approval flow instead of auto-enrolling
      setApprovingStudent(student);
      return;
    }

    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.from("profiles").update({ is_approved: false }).eq("id", student.id);
    if (updateError) setError(updateError.message);
    else {
      onToast("Student access suspended.");
      await loadData();
    }
    setBusy(false);
  }

  async function handleConfirmApproveStudent(student, { timing, batch_type, trainer_id, courseIds = [] }) {
    setBusy(true);
    setError("");
    try {
      const priorEnrollments = enrollments
        .filter((e) => e.student_id === student.id)
        .map((e) => e.course_id);

      const profileUpdates = { is_approved: true };
      if (timing !== undefined) profileUpdates.timing = timing;
      if (batch_type === "weekday" || batch_type === "weekend") profileUpdates.batch_type = batch_type;
      if (trainer_id !== undefined) profileUpdates.trainer_id = trainer_id || null;

      const { error: updateError } = await supabase
        .from("profiles")
        .update(profileUpdates)
        .eq("id", student.id);

      if (updateError) throw updateError;

      // Sync optional trainer mapping
      if (trainer_id) {
        await supabase
          .from("trainer_students")
          .upsert({ trainer_id, student_id: student.id }, { onConflict: "trainer_id,student_id" });
      } else if (trainer_id === null) {
        await supabase.from("trainer_students").delete().eq("student_id", student.id);
      }

      // Ensure course_enrollments reflects ONLY manually selected courses (clean up any legacy DB trigger auto-enrollments)
      const selectedSet = new Set(courseIds);
      const { data: currentRows } = await supabase
        .from("course_enrollments")
        .select("course_id")
        .eq("student_id", student.id);

      const existingIds = new Set((currentRows || []).map((r) => r.course_id));
      const toRemove = Array.from(existingIds).filter((cid) => !selectedSet.has(cid));
      const toAdd = courseIds.filter((cid) => !existingIds.has(cid));

      if (toRemove.length > 0) {
        await supabase
          .from("course_enrollments")
          .delete()
          .eq("student_id", student.id)
          .in("course_id", toRemove);
      }

      if (toAdd.length > 0) {
        const { error: enrollErr } = await supabase
          .from("course_enrollments")
          .insert(toAdd.map((cid) => ({ course_id: cid, student_id: student.id })));
        if (enrollErr) throw enrollErr;
      }

      // If student was newly approved and had no prior courses, remove any legacy DB trigger auto-assigned coursework outside selected courses
      if (!student.is_approved && priorEnrollments.length === 0) {
        if (courseIds.length === 0) {
          await supabase.from("assignment_recipients").delete().eq("student_id", student.id);
          await supabase.from("assessment_recipients").delete().eq("student_id", student.id);
        } else {
          const { data: allPublishedAssignments } = await supabase.from("assignments").select("id, course_id");
          const disallowedAssignmentIds = (allPublishedAssignments || [])
            .filter((a) => !a.course_id || !selectedSet.has(a.course_id))
            .map((a) => a.id);
          if (disallowedAssignmentIds.length > 0) {
            await supabase
              .from("assignment_recipients")
              .delete()
              .eq("student_id", student.id)
              .in("assignment_id", disallowedAssignmentIds);
          }

          const { data: allAssessments } = await supabase.from("assessments").select("id, course_id");
          const disallowedTestIds = (allAssessments || [])
            .filter((t) => !t.course_id || !selectedSet.has(t.course_id))
            .map((t) => t.id);
          if (disallowedTestIds.length > 0) {
            await supabase
              .from("assessment_recipients")
              .delete()
              .eq("student_id", student.id)
              .in("assessment_id", disallowedTestIds);
          }
        }
      }

      // Grant published assignments strictly for the manually selected courses
      await syncAssignmentsForCourseIds(student.id, courseIds);

      onToast(
        courseIds.length > 0
          ? `${student.full_name || student.email} accepted & enrolled in ${courseIds.length} course(s)!`
          : `${student.full_name || student.email} approved (no courses added automatically).`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Failed to approve student.");
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function deleteStudent(student) {
    if (!window.confirm(`Permanently delete ${student.full_name || student.email} and their portal data? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    const { data, error: deleteError } = await supabase.functions.invoke("admin-actions", {
      body: { action: "delete_student", studentId: student.id },
    });
    if (deleteError || data?.error) setError(deleteError ? await getFunctionErrorMessage(deleteError) : data.error);
    else {
      onToast("Student account and associated records deleted.");
      await loadData();
    }
    setBusy(false);
  }

  async function promoteToTrainer(student) {
    if (!window.confirm(`Promote ${student.full_name || student.email} to Trainer? They will have full access to the Trainer Dashboard.`)) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: updateErr } = await supabase.functions.invoke("admin-actions", {
        body: { action: "update_user_role", userId: student.id, role: "trainer" },
      });
      if (updateErr || data?.error) {
        throw new Error(updateErr ? await getFunctionErrorMessage(updateErr) : data.error);
      }
      onToast(`${student.full_name || student.email} has been promoted to Trainer!`);
      await loadData();
    } catch (err) {
      setError(`Could not promote user: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function demoteToStudent(trainer) {
    if (!window.confirm(`Change ${trainer.full_name || trainer.email}'s role back to Student?`)) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: updateErr } = await supabase.functions.invoke("admin-actions", {
        body: { action: "update_user_role", userId: trainer.id, role: "student" },
      });
      if (updateErr || data?.error) {
        throw new Error(updateErr ? await getFunctionErrorMessage(updateErr) : data.error);
      }
      onToast(`${trainer.full_name || trainer.email} role changed to Student.`);
      await loadData();
    } catch (err) {
      setError(`Could not demote user: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleTrainerStatus(trainer) {
    setBusy(true);
    setError("");
    const nextStatus = !trainer.is_approved;
    const { error: updateError } = await supabase.from("profiles").update({ is_approved: nextStatus }).eq("id", trainer.id);
    if (updateError) setError(updateError.message);
    else {
      onToast(nextStatus ? `${trainer.full_name || trainer.email} activated.` : `${trainer.full_name || trainer.email} suspended.`);
      await loadData();
    }
    setBusy(false);
  }

  async function deleteTrainer(trainer) {
    if (!window.confirm(`Permanently delete trainer ${trainer.full_name || trainer.email}? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    const { data, error: deleteError } = await supabase.functions.invoke("admin-actions", {
      body: { action: "delete_student", studentId: trainer.id },
    });
    if (deleteError || data?.error) setError(deleteError ? await getFunctionErrorMessage(deleteError) : data.error);
    else {
      onToast("Trainer account deleted.");
      await loadData();
    }
    setBusy(false);
  }

  function isStudentReviewUnlocked(student) {
    if (!student?.id) return false;
    return Boolean(
      student.can_review_trainer ||
      enrollments.some((e) => e.student_id === student.id && e.review_allowed)
    );
  }

  function isStudentResumeUnlocked(student) {
    if (!student?.id) return false;
    return Boolean(student.can_build_resume);
  }

  function openAddReviewModal() {
    const defaultTrainer = trainers[0] || null;
    setEditingReview({ isNew: true });
    setReviewEditDraft({
      studentName: "",
      designation: "",
      degree: "",
      courseName: "",
      trainerId: defaultTrainer?.id || "",
      trainerName: defaultTrainer?.full_name || "",
      rating: 5,
      hoverRating: 0,
      reviewText: "",
      canUseOnDashboard: true,
    });
    setError("");
  }

  function openEditReviewModal(rev) {
    if (!rev) return;
    const matchedTrainer = trainers.find((t) => reviewMatchesTrainer(rev, t));
    setEditingReview(rev);
    setReviewEditDraft({
      studentName: rev.student_name || "",
      designation: rev.designation || "",
      degree: rev.degree || "",
      courseName: rev.course_name || "",
      trainerId: rev.trainer_id || matchedTrainer?.id || "",
      trainerName: rev.trainer_name || matchedTrainer?.full_name || "",
      rating: Number(rev.rating) || 5,
      hoverRating: 0,
      reviewText: rev.review_text || "",
      canUseOnDashboard: rev.can_use_on_dashboard !== false,
    });
    setError("");
  }

  async function handleUpdateTrainerReview(originalReview, draft, options = {}) {
    if (!originalReview || !draft) return;
    const { skipRequiredMeta = false } = options;
    const cleanName = String(draft.studentName || "").trim();
    const cleanDesig = String(draft.designation || "").trim();
    const cleanDegree = String(draft.degree || "").trim();
    const cleanCourse = String(draft.courseName || "").trim();
    const cleanText = String(draft.reviewText || "").trim();
    if (!cleanName) throw new Error("Student / reviewer name is required.");
    if (!cleanText) throw new Error("Review feedback cannot be empty.");
    if (!skipRequiredMeta) {
      if (!cleanDesig) throw new Error("Designation is required.");
      if (!cleanDegree) throw new Error("Degree / Qualification is required.");
      if (!cleanCourse) throw new Error("Course is required.");
      if (trainers.length > 0 && !draft.trainerId && !String(draft.trainerName || "").trim()) {
        throw new Error("Please select a trainer.");
      }
    }

    const nowIso = new Date().toISOString();
    const selectedTrainer = draft.trainerId
      ? trainers.find((t) => t.id === draft.trainerId)
      : trainers.find((t) => reviewMatchesTrainer(originalReview, t));

    const payload = {
      student_name: cleanName,
      designation: cleanDesig,
      degree: cleanDegree,
      course_name: cleanCourse,
      rating: Number(draft.rating) || 5,
      review_text: cleanText,
      can_use_on_dashboard: Boolean(draft.canUseOnDashboard),
      dashboard_consent: draft.canUseOnDashboard ? "Yes" : "No",
      trainer_id: selectedTrainer?.id || originalReview.trainer_id || null,
      trainer_name: selectedTrainer?.full_name || String(draft.trainerName || originalReview.trainer_name || "").trim(),
      updated_at: nowIso,
    };

    const isCreatingNew = Boolean(originalReview.isNew);
    const isSeeded = !isCreatingNew && String(originalReview.id || "").startsWith("seed-");
    if (isCreatingNew || isSeeded) {
      const insertPayload = {
        ...payload,
        reviewer_email: originalReview.reviewer_email || "",
        reviewed_at: originalReview.reviewed_at || nowIso,
        source: originalReview.source || (isCreatingNew ? "admin_manual" : "imported_feedback"),
      };
      const { error: insErr } = await supabase.from("trainer_reviews").insert(insertPayload);
      if (insErr) throw insErr;
    } else {
      const { error: updErr } = await supabase
        .from("trainer_reviews")
        .update(payload)
        .eq("id", originalReview.id);
      if (updErr) throw updErr;
    }

    onToast(isCreatingNew ? "Review added." : "Review updated.");
    await loadData();
  }

  async function handleDeleteTrainerReview(reviewOrId, skipConfirm = false) {
    const revObj =
      typeof reviewOrId === "string"
        ? trainerReviews.find((r) => r.id === reviewOrId) || { id: reviewOrId }
        : reviewOrId;
    if (!revObj?.id) return;

    if (
      !skipConfirm &&
      !window.confirm(`Delete review by "${revObj.student_name || "Student"}"? This cannot be undone.`)
    ) {
      return;
    }

    setDeletingReviewId(revObj.id);
    setError("");
    try {
      if (String(revObj.id).startsWith("seed-")) {
        setTrainerReviews((prev) => prev.filter((r) => r.id !== revObj.id));
        onToast("Review removed.");
        return;
      }
      const { error: delErr } = await supabase.from("trainer_reviews").delete().eq("id", revObj.id);
      if (delErr) throw delErr;
      setTrainerReviews((prev) => prev.filter((r) => r.id !== revObj.id));
      onToast("Review deleted.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not delete review.");
      throw err;
    } finally {
      setDeletingReviewId("");
    }
  }

  function getTrainerAssignedAndEnrolledStudents(trainer) {
    if (!trainer) return [];
    const tId = trainer.id;
    const tName = (trainer.full_name || "").trim().toLowerCase();
    const tEmail = (trainer.email || "").trim().toLowerCase();
    const matchedIds = new Set();
    for (const ts of trainerStudents) {
      if (ts.trainer_id === tId) matchedIds.add(ts.student_id);
    }
    for (const s of students) {
      if (s.trainer_id === tId) matchedIds.add(s.id);
    }
    const tCourseIds = new Set(
      courses
        .filter((c) => {
          const inst = (c.instructor || "").trim().toLowerCase();
          return (
            c.trainer_id === tId ||
            (tName && inst && (inst === tName || inst.includes(tName) || tName.includes(inst))) ||
            (tEmail && inst && (inst === tEmail || inst.includes(tEmail)))
          );
        })
        .map((c) => c.id)
    );
    for (const e of enrollments) {
      if (tCourseIds.has(e.course_id)) matchedIds.add(e.student_id);
    }
    return students
      .filter((s) => matchedIds.has(s.id))
      .map((s) => ({ ...s, _reviewUnlocked: isStudentReviewUnlocked(s) }));
  }

  async function toggleStudentReviewPermission(student, allowed, course = null) {
    if (!student?.id) return;
    setBusy(true);
    setTogglingReviewId(student.id);
    setError("");
    try {
      const { error: rpcErr } = await supabase.rpc("set_student_review_permission", {
        p_student_id: student.id,
        p_allowed: Boolean(allowed),
        p_course_id: course?.id || null,
      });

      if (rpcErr) {
        if (course?.id) {
          const { error: ceErr } = await supabase
            .from("course_enrollments")
            .update({
              review_allowed: Boolean(allowed),
            })
            .eq("student_id", student.id)
            .eq("course_id", course.id);
          if (ceErr) throw new Error("Run migration 20261217010000_admin_rating_on_off_anytime.sql in Supabase SQL Editor to enable trainer review permissions.");
        } else {
          const { error: profErr } = await supabase
            .from("profiles")
            .update({ can_review_trainer: Boolean(allowed) })
            .eq("id", student.id);
          if (profErr) throw new Error("Run migration 20261217010000_admin_rating_on_off_anytime.sql in Supabase SQL Editor to enable review permissions.");
          try {
            await supabase
              .from("course_enrollments")
              .update({ review_allowed: Boolean(allowed) })
              .eq("student_id", student.id);
          } catch {}
        }
      }

      if (course?.id) {
        setEnrollments((prev) =>
          prev.map((e) =>
            e.student_id === student.id && e.course_id === course.id
              ? { ...e, review_allowed: Boolean(allowed) }
              : e
          )
        );
      } else {
        setStudents((prev) =>
          prev.map((s) => (s.id === student.id ? { ...s, can_review_trainer: Boolean(allowed) } : s))
        );
        setEnrollments((prev) =>
          prev.map((e) =>
            e.student_id === student.id ? { ...e, review_allowed: Boolean(allowed) } : e
          )
        );
      }

      if (allowed) {
        try {
          await supabase.from("student_notifications").insert({
            student_id: student.id,
            title: "Trainer Rating & Feedback Enabled",
            body: course?.name
              ? `Your administrator enabled trainer rating & feedback for ${course.name}. Open My Trainer to share your stars and feedback!`
              : "Your administrator has enabled trainer rating & feedback for you. Open My Trainer in your portal to rate and send feedback to your trainer!",
          });
        } catch {}
      }

      onToast(
        allowed
          ? `Trainer rating turned ON for ${student.full_name || student.email}!`
          : `Trainer rating turned OFF for ${student.full_name || student.email}.`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update trainer review permission.");
    } finally {
      setBusy(false);
      setTogglingReviewId("");
    }
  }

  async function toggleStudentClassCompletion(student, completed, course = null, explicitCourseIds = null) {
    if (!student?.id) return;

    setBusy(true);
    setError("");
    try {
      const targetCourseIds = course?.id
        ? [course.id]
        : (explicitCourseIds?.length ? explicitCourseIds : null);
      const { completed: nextCompleted, completedAt, error: compErr } = await updateEnrollmentClassCompletion({
        supabase,
        studentId: student.id,
        courseIds: targetCourseIds,
        completed,
      });

      if (compErr) {
        throw compErr;
      }

      const targetIdSet = targetCourseIds ? new Set(targetCourseIds) : null;
      setEnrollments((prev) =>
        prev.map((e) => {
          if (e.student_id !== student.id) return e;
          if (targetIdSet && !targetIdSet.has(e.course_id)) return e;
          return {
            ...e,
            is_completed: nextCompleted,
            completed_at: completedAt,
            review_allowed: nextCompleted ? true : e.review_allowed,
          };
        })
      );
      if (!targetCourseIds) {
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

      if (nextCompleted) {
        try {
          await supabase.from("student_notifications").insert({
            student_id: student.id,
            title: "Classes Marked Completed",
            body: course?.name
              ? `Your class "${course.name}" has been marked as completed by your administrator.`
              : "Your classes have been marked as completed by your administrator.",
          });
        } catch {}
      }

      onToast(
        nextCompleted
          ? course?.name
            ? `"${course.name}" marked completed for ${student.full_name || student.email}!`
            : `Classes marked completed for ${student.full_name || student.email}!`
          : course?.name
          ? `"${course.name}" marked active for ${student.full_name || student.email}.`
          : `Classes reopened as active for ${student.full_name || student.email}.`
      );
      await loadData();
    } catch (err) {
      setError(`Could not update class completion: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggleAllStudentsReviewPermission(targetStudents = null, allowed = true) {
    const scopeList = Array.isArray(targetStudents) ? targetStudents : students;
    const toChange = scopeList.filter((s) => Boolean(isStudentReviewUnlocked(s)) !== Boolean(allowed));
    if (!toChange.length) return;
    const targetIds = toChange.map((s) => s.id);
    const idSet = new Set(targetIds);

    setBusy(true);
    setTogglingReviewId("all");
    setError("");
    try {
      const { error: bulkRpcErr } = await supabase.rpc("set_all_students_review_permission", {
        p_allowed: Boolean(allowed),
        p_student_ids: targetIds,
      });
      if (bulkRpcErr) {
        for (const s of toChange) {
          const { error: rpcErr } = await supabase.rpc("set_student_review_permission", {
            p_student_id: s.id,
            p_allowed: Boolean(allowed),
            p_course_id: null,
          });
          if (rpcErr) {
            await supabase.from("profiles").update({ can_review_trainer: Boolean(allowed) }).eq("id", s.id);
            await supabase.from("course_enrollments").update({ review_allowed: Boolean(allowed) }).eq("student_id", s.id);
          }
        }
      }

      setStudents((prev) =>
        prev.map((s) => (idSet.has(s.id) ? { ...s, can_review_trainer: Boolean(allowed) } : s))
      );
      setEnrollments((prev) =>
        prev.map((e) => (idSet.has(e.student_id) ? { ...e, review_allowed: Boolean(allowed) } : e))
      );

      if (allowed) {
        for (const s of toChange) {
          try {
            await supabase.from("student_notifications").insert({
              student_id: s.id,
              title: "Trainer Rating & Feedback Enabled",
              body: "Your administrator has enabled trainer rating & feedback for you. Open My Trainer in your portal to share your stars and feedback!",
            });
          } catch {}
        }
      }

      onToast(
        allowed
          ? `Trainer rating turned ON for ${toChange.length} student${toChange.length === 1 ? "" : "s"}.`
          : `Trainer rating turned OFF for ${toChange.length} student${toChange.length === 1 ? "" : "s"}.`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update rating permissions.");
    } finally {
      setBusy(false);
      setTogglingReviewId("");
    }
  }

  async function allowAllStudentsReviewForTrainer(targetStudents = []) {
    return toggleAllStudentsReviewPermission(targetStudents, true);
  }

  async function syncResumePermissionMarker(studentId, allowed) {
    const { error: delErr } = await supabase
      .from("student_notifications")
      .delete()
      .eq("student_id", studentId)
      .eq("title", RESUME_ACCESS_MARKER_TITLE);

    if (allowed) {
      const { error: insErr } = await supabase.from("student_notifications").insert({
        student_id: studentId,
        title: RESUME_ACCESS_MARKER_TITLE,
        body: "ALLOW",
        read_at: new Date().toISOString(),
      });
      if (insErr) throw insErr;
    } else if (delErr) {
      const { error: denyErr } = await supabase.from("student_notifications").insert({
        student_id: studentId,
        title: RESUME_ACCESS_MARKER_TITLE,
        body: "DENY",
        read_at: new Date().toISOString(),
      });
      if (denyErr) throw denyErr;
    }
  }

  async function toggleStudentResumePermission(student, allowed) {
    if (!student?.id) return;
    setBusy(true);
    setTogglingResumeId(student.id);
    setError("");
    try {
      let persistedInProfile = false;
      const { error: rpcErr } = await supabase.rpc("set_student_resume_permission", {
        p_student_id: student.id,
        p_allowed: Boolean(allowed),
      });

      if (!rpcErr) {
        persistedInProfile = true;
      } else {
        const { error: profErr } = await supabase
          .from("profiles")
          .update({ can_build_resume: Boolean(allowed) })
          .eq("id", student.id);
        if (!profErr) {
          persistedInProfile = true;
        }
      }

      try {
        await syncResumePermissionMarker(student.id, Boolean(allowed));
      } catch (markerErr) {
        if (!persistedInProfile) throw markerErr;
      }

      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? { ...s, can_build_resume: Boolean(allowed) } : s))
      );

      if (allowed) {
        try {
          await supabase.from("student_notifications").insert({
            student_id: student.id,
            title: "ATS Resume Builder Enabled",
            body: "Your administrator has permitted access to the ATS Resume Builder. Open Resume Builder in your portal to generate and download your 10/10 ATS resume!",
          });
        } catch {}
      }

      onToast(
        allowed
          ? `Resume Builder enabled for ${student.full_name || student.email}!`
          : `Resume Builder locked for ${student.full_name || student.email}.`
      );
      await loadData();
    } catch (err) {
      const msg = err.message || "Could not update Resume Builder permission.";
      setError(msg);
      onToast(msg);
    } finally {
      setBusy(false);
      setTogglingResumeId("");
    }
  }

  async function toggleAllStudentsResumePermission(targetStudents = null, allowed = true) {
    const scopeList = Array.isArray(targetStudents) ? targetStudents : students;
    const toChange = scopeList.filter((s) => Boolean(isStudentResumeUnlocked(s)) !== Boolean(allowed));
    if (!toChange.length) return;
    const targetIds = toChange.map((s) => s.id);
    const idSet = new Set(targetIds);

    setBusy(true);
    setTogglingResumeId("all");
    setError("");
    try {
      let persistedInProfiles = false;
      const { error: bulkRpcErr } = await supabase.rpc("set_all_students_resume_permission", {
        p_allowed: Boolean(allowed),
        p_student_ids: targetIds,
      });

      if (!bulkRpcErr) {
        persistedInProfiles = true;
      }

      for (const s of toChange) {
        let rowPersistedInProfile = persistedInProfiles;
        if (!rowPersistedInProfile) {
          const { error: rpcErr } = await supabase.rpc("set_student_resume_permission", {
            p_student_id: s.id,
            p_allowed: Boolean(allowed),
          });
          if (!rpcErr) {
            rowPersistedInProfile = true;
          } else {
            const { error: profErr } = await supabase
              .from("profiles")
              .update({ can_build_resume: Boolean(allowed) })
              .eq("id", s.id);
            if (!profErr) rowPersistedInProfile = true;
          }
        }
        try {
          await syncResumePermissionMarker(s.id, Boolean(allowed));
        } catch (markerErr) {
          if (!rowPersistedInProfile) throw markerErr;
        }
      }

      setStudents((prev) =>
        prev.map((s) => (idSet.has(s.id) ? { ...s, can_build_resume: Boolean(allowed) } : s))
      );

      if (allowed) {
        for (const s of toChange) {
          try {
            await supabase.from("student_notifications").insert({
              student_id: s.id,
              title: "ATS Resume Builder Enabled",
              body: "Your administrator has permitted access to the ATS Resume Builder. Open Resume Builder in your portal to generate and download your 10/10 ATS resume!",
            });
          } catch {}
        }
      }

      onToast(
        allowed
          ? `Resume Builder enabled for ${toChange.length} student${toChange.length === 1 ? "" : "s"}.`
          : `Resume Builder locked for ${toChange.length} student${toChange.length === 1 ? "" : "s"}.`
      );
      await loadData();
    } catch (err) {
      const msg = err.message || "Could not update bulk Resume Builder permissions.";
      setError(msg);
      onToast(msg);
    } finally {
      setBusy(false);
      setTogglingResumeId("");
    }
  }

  async function copyInviteLink(student) {
    setBusy(true);
    setError("");
    try {
      const { data, error: linkError } = await supabase.functions.invoke("admin-actions", {
        body: { action: "get_invite_link", email: student.email, appUrl: window.location.origin },
      });
      if (linkError || data?.error) {
        setError(linkError ? await getFunctionErrorMessage(linkError) : data.error);
      } else if (data?.actionLink) {
        await navigator.clipboard.writeText(data.actionLink);
        onToast(`Sign-in link for ${student.email} copied to clipboard!`);
      }
    } catch (err) {
      setError(`Could not generate invite link: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function inviteStudent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(event.currentTarget);
    const chosenBatchType = String(values.get("batch_type") || inviteBatchType || "weekday") === "weekend" ? "weekend" : "weekday";
    const initialPassword =
      inviteMode === "single"
        ? String(values.get("initial_password") || "").trim() || "LearnForge@123"
        : "LearnForge@123";
    if (initialPassword.length < 6) {
      setError("Initial password must be at least 6 characters.");
      return;
    }
    const invitees = inviteMode === "single"
      ? [{ fullName: String(values.get("full_name")).trim(), email: String(values.get("email")).trim().toLowerCase() }]
      : String(values.get("invite_list"))
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const separator = line.indexOf(",");
          return separator === -1
            ? { fullName: "", email: line.trim().toLowerCase() }
            : { fullName: line.slice(0, separator).trim(), email: line.slice(separator + 1).trim().toLowerCase() };
        });
    if (!invitees.length || invitees.length > 25) {
      setError("Enter between 1 and 25 student email addresses.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data, error: inviteError } = await supabase.functions.invoke("admin-actions", {
        body: { action: "invite_students", students: invitees, batchType: chosenBatchType, appUrl: window.location.origin },
      });
      if (inviteError || data?.error) {
        setError(inviteError ? await getFunctionErrorMessage(inviteError) : data.error);
      } else {
        form.reset();
        setShowForm(false);
        setInviteMode("single");
        setInviteBatchType("weekday");
        if (data.sent > 0) {
          if (data.emailSent) {
            onToast(`${data.sent} student ${data.sent === 1 ? "invitation" : "invitations"} emailed.`);
          } else {
            onToast(`${data.sent} student account${data.sent === 1 ? "" : "s"} added successfully.`);
          }
        }
        if (data.failed?.length) setError(`${data.sent} invitation(s) sent. ${data.failed.map((item) => `${item.email}: ${item.error}`).join(" ")}`);
        if (data.inviteLinks?.length) {
          setRecentInvites(data.inviteLinks);
        }
        if (invitees.length > 0) {
          try {
            const targetEmails = invitees.map((i) => i.email);
            await supabase
              .from("profiles")
              .update({ batch_type: chosenBatchType })
              .in("email", targetEmails);
            const { data: createdProfs } = await supabase
              .from("profiles")
              .select("id, email")
              .in("email", targetEmails);
            if (initialPassword && Array.isArray(createdProfs) && createdProfs.length > 0) {
              await supabase.functions.invoke("student-credentials", {
                body: {
                  action: "bulk_set_passwords",
                  entries: createdProfs.map((p) => ({
                    studentId: p.id,
                    password: initialPassword,
                  })),
                },
              });
            }
          } catch {}
        }
        await loadData();
      }
    } catch (inviteError) {
      setError(`Could not send student invitation: ${inviteError.message || "Unexpected error."}`);
    } finally {
      setBusy(false);
    }
  }

  async function createCourse(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const studentIds = values.getAll("student_ids");
    setBusy(true);
    setError("");
    const deptVal = String(values.get("department") || newCourseDepartment || (view === "Internships" ? "Internship" : "")).trim();
    const { data: course, error: createError } = await supabase.from("courses").insert({
      name: String(values.get("name")).trim(),
      code: String(values.get("code")).trim().toUpperCase(),
      department: deptVal,
      instructor: String(values.get("instructor") || newCourseInstructor || "").trim(),
      trainer_id: newCourseTrainerId || String(values.get("trainer_id") || "").trim() || null,
      schedule: String(values.get("schedule") || "").trim() || null,
      room: String(values.get("room") || "").trim(),
      description: String(values.get("description") || "").trim(),
      created_by: user.id,
    }).select("id").single();
    if (createError) {
      setError(createError.message);
      setBusy(false);
      return;
    }
    if (studentIds.length > 0) {
      const { error: enrollError } = await supabase.from("course_enrollments").insert(studentIds.map((studentId) => ({ course_id: course.id, student_id: studentId })));
      if (enrollError) {
        setError(`Course created, but some students could not be enrolled: ${enrollError.message}`);
      }
    }
    setShowForm(false);
    setNewCourseTrainerId("");
    setNewCourseInstructor("");
    setNewCourseDepartment("");
    onToast(
      view === "Internships"
        ? (studentIds.length > 0 ? "Internship created and interns enrolled." : "Internship program created successfully.")
        : (studentIds.length > 0 ? "Course created and students enrolled." : "Course created successfully.")
    );
    await loadData();
    setBusy(false);
  }

  async function updateCourse(courseId, formData) {
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("courses")
        .update({
          name: formData.name.trim(),
          code: formData.code.trim().toUpperCase(),
          department: (formData.department || "").trim(),
          instructor: (formData.instructor || "").trim(),
          trainer_id: formData.trainer_id || null,
          schedule: (formData.schedule || "").trim(),
          room: (formData.room || "").trim(),
          description: (formData.description || "").trim(),
        })
        .eq("id", courseId);

      if (updateError) throw updateError;

      onToast(`Course “${formData.name}” updated successfully.`);
      setEditingCourse(null);
      await loadData();
    } catch (err) {
      setError(`Could not update course: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function enrollStudentInCourse(courseId, studentId) {
    if (!studentId || !courseId) return;
    setBusy(true);
    setError("");
    // Optimistic local update for instant UI feedback
    setEnrollments((prev) => [...prev, { course_id: courseId, student_id: studentId }]);
    const { error: enrollError } = await supabase.from("course_enrollments").insert({
      course_id: courseId,
      student_id: studentId,
    });
    if (enrollError) {
      setError(`Could not enroll student: ${enrollError.message}`);
      setEnrollments((prev) => prev.filter((e) => !(e.course_id === courseId && e.student_id === studentId)));
      await loadData();
    } else {
      await syncAssignmentsForCourseIds(studentId, [courseId]);
      onToast("Student enrolled in course! Access credentials are ready.");
    }
    setBusy(false);
  }

  async function unenrollStudentFromCourse(courseId, studentId) {
    if (!studentId || !courseId) return;
    setBusy(true);
    setError("");
    const removed = enrollments.find((e) => e.course_id === courseId && e.student_id === studentId);
    // Optimistic local update for instant UI feedback
    setEnrollments((prev) => prev.filter((e) => !(e.course_id === courseId && e.student_id === studentId)));
    const { error: unenrollError } = await supabase.from("course_enrollments")
      .delete()
      .eq("course_id", courseId)
      .eq("student_id", studentId);
    if (unenrollError) {
      setError(`Could not remove student: ${unenrollError.message}`);
      if (removed) setEnrollments((prev) => [...prev, removed]);
      await loadData();
    } else {
      const { data: courseAssignments } = await supabase
        .from("assignments")
        .select("id")
        .eq("course_id", courseId);
      if (courseAssignments?.length) {
        await supabase
          .from("assignment_recipients")
          .delete()
          .eq("student_id", studentId)
          .in("assignment_id", courseAssignments.map((a) => a.id));
      }
      onToast("Student removed from course.");
    }
    setBusy(false);
  }

  async function deleteCourse(course) {
    if (!window.confirm(`Delete course “${course.name}”? Course attendance will be deleted and linked student notes will remain without a course.`)) return;
    const { error: deleteError } = await supabase.from("courses").delete().eq("id", course.id);
    if (deleteError) setError(deleteError.message);
    else {
      onToast("Course deleted.");
      await loadData();
    }
  }

  async function createRecord(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");

    if (view === "Attendance") {
      const selectedStudentId = values.get("student_id");
      const courseId = values.get("course_id") || null;
      const attendanceDate = values.get("attendance_date");
      const status = values.get("status") || "present";
      const note = String(values.get("note") || "").trim();

      if (selectedStudentId === "ALL") {
        const approvedStudents = students.filter((s) => s.is_approved);
        const activeStudents = approvedStudents.filter(
          (s) => !isAttendanceLockedForStudent({ enrollments, studentId: s.id, courseId, student: s, students })
        );
        const scheduledStudents = activeStudents.filter((s) => isScheduledAttendanceDay(s, attendanceDate));
        const weekendOffStudents = activeStudents.filter((s) => isWeekendStudentOffDay(s, attendanceDate));
        const skippedCompletedCount = approvedStudents.length - activeStudents.length;
        const skippedWeekdayOffCount = activeStudents.length - scheduledStudents.length - weekendOffStudents.length;

        if (!scheduledStudents.length && !weekendOffStudents.length) {
          setError(
            activeStudents.length
              ? `No active students have scheduled classes on ${attendanceDate} (Weekday batch runs Mon–Sat; Weekend batch runs Sat–Sun).`
              : approvedStudents.length
              ? "All approved students in this selection have completed their classes. Attendance cannot be marked."
              : "No approved students available to mark attendance."
          );
          setBusy(false);
          return;
        }
        const targetStudents = [...scheduledStudents, ...weekendOffStudents];
        const studentIds = targetStudents.map((s) => s.id);
        let delQuery = supabase.from("attendance_records").delete().in("student_id", studentIds).eq("attendance_date", attendanceDate);
        if (courseId) {
          delQuery = delQuery.eq("course_id", courseId);
        }
        await delQuery;

        const recordsToInsert = [
          ...scheduledStudents.map((s) => ({
            student_id: s.id,
            course_id: courseId,
            attendance_date: attendanceDate,
            status: (status || "present").toLowerCase(),
            note: note || (String(status).toLowerCase() === "holiday" ? "Campus Holiday" : ""),
            created_by: user.id,
          })),
          ...weekendOffStudents.map((s) => ({
            student_id: s.id,
            course_id: courseId,
            attendance_date: attendanceDate,
            status: "holiday",
            note: getDefaultOffDayHolidayNote(s, attendanceDate),
            created_by: user.id,
          })),
        ];

        try {
          await insertAttendanceWithFallback(supabase, recordsToInsert);
          setShowForm(false);
          form.reset();
          setAttendanceFormStudentId("");
          setAttendanceFormCourseId("");
          onToast(
            `Attendance marked for ${scheduledStudents.length} student(s) (${status.toUpperCase()}).${weekendOffStudents.length ? ` ${weekendOffStudents.length} weekend student(s) marked Holiday.` : ""}${skippedCompletedCount ? ` Skipped ${skippedCompletedCount} completed.` : ""}${skippedWeekdayOffCount ? ` Skipped ${skippedWeekdayOffCount} off-day.` : ""}`
          );
          await loadData();
        } catch (batchErr) {
          setError(batchErr.message);
        }
        setBusy(false);
        return;
      }

      if (isAttendanceLockedForStudent({ enrollments, studentId: selectedStudentId, courseId, students })) {
        setError("This student's class is already marked as Completed. Attendance cannot be marked.");
        setBusy(false);
        return;
      }

      const targetStudent = students.find((s) => s.id === selectedStudentId);
      const targetWeekendOff = Boolean(targetStudent && isWeekendStudentOffDay(targetStudent, attendanceDate));
      const normalizedSubmittedStatus = String(status || "present").toLowerCase().trim();
      if (targetStudent && !isScheduledAttendanceDay(targetStudent, attendanceDate)) {
        if (!targetWeekendOff || normalizedSubmittedStatus !== "holiday") {
          const bLabel = getBatchScheduleLabel(targetStudent);
          setError(
            targetWeekendOff
              ? `${targetStudent.full_name || targetStudent.email} is in the ${bLabel}. On Mon–Fri, mark status as Holiday (Holiday due to Weekend).`
              : `${targetStudent.full_name || targetStudent.email} is in the ${bLabel}. Attendance is only allowed on their scheduled class days.`
          );
          setBusy(false);
          return;
        }
      }

      const payload = {
        student_id: selectedStudentId,
        course_id: courseId,
        attendance_date: attendanceDate,
        status: targetWeekendOff ? "holiday" : normalizedSubmittedStatus,
        note: targetWeekendOff
          ? note || getDefaultOffDayHolidayNote(targetStudent, attendanceDate)
          : note || (normalizedSubmittedStatus === "holiday" ? "Campus Holiday" : ""),
        created_by: user.id,
      };

      try {
        await insertAttendanceWithFallback(supabase, payload);
        setShowForm(false);
        form.reset();
        setAttendanceFormStudentId("");
        setAttendanceFormCourseId("");
        onToast("Attendance recorded.");
        await loadData();
      } catch (insertError) {
        setError(insertError.message);
      }
      setBusy(false);
      return;
    }

    // view === "Tasks" || view === "Notes" - multi-student checkbox creation
    const isNotesView = view === "Notes";
    const targetStudentIds = noteSelectedStudentIds.length > 0
      ? noteSelectedStudentIds
      : (values.get("student_id") || notePrefillStudentId ? [values.get("student_id") || notePrefillStudentId] : []);
    const courseId = noteFormCourseId || values.get("course_id") || null;
    const title = String(values.get("title") || "").trim();
    const rawCategory = String(values.get("category") || (isNotesView ? "Class Notes" : "Task")).trim();
    const dueAt = !isNotesView && values.get("due_at") ? new Date(values.get("due_at")).toISOString() : null;
    const itemCategory = !isNotesView && rawCategory.toLowerCase() === "other" && !dueAt ? "Task" : rawCategory;
    let body = String(values.get("body") || "").trim();

    if (!title) {
      setError(`${isNotesView ? "Note" : "Task"} title is required.`);
      setBusy(false);
      return;
    }

    if (targetStudentIds.length === 0) {
      setError("Please select at least one student using the checkboxes.");
      setBusy(false);
      return;
    }

    if (!body) {
      body = isNotesView ? "Course notes and study material shared by instructor." : "Task assigned by instructor.";
    }

    const payloads = targetStudentIds.map((sid) => ({
      student_id: sid,
      course_id: courseId,
      title,
      body,
      status: "assigned",
      category: itemCategory,
      due_at: dueAt,
      drive_url: noteDriveUrl ? noteDriveUrl.trim() : null,
      created_by: user.id,
    }));

    let { error: insertError } = await supabase.from("student_notes").insert(payloads);

    // Fallback if status, category, or due_at column not in DB yet
    if (insertError) {
      const payloadsFallback = targetStudentIds.map((sid) => ({
        student_id: sid,
        course_id: courseId,
        title,
        body,
        category: itemCategory,
        drive_url: noteDriveUrl ? noteDriveUrl.trim() : null,
        created_by: user.id,
      }));
      const retryResult = await supabase.from("student_notes").insert(payloadsFallback);
      insertError = retryResult.error;
    }

    if (insertError) {
      setError(insertError.message);
    } else {
      setShowForm(false);
      form.reset();
      setNoteDriveUrl("");
      setNotePrefillStudentId("");
      const count = targetStudentIds.length;
      setNoteSelectedStudentIds([]);
      setNoteFormCourseId("");
      onToast(`${isNotesView ? "Note shared with" : "Task assigned to"} ${count} student${count === 1 ? "" : "s"}!`);
      await loadData();
    }
    setBusy(false);
  }

  async function deleteRecord(record) {
    const table = view === "Attendance" ? "attendance_records" : "student_notes";
    const deleteQuery = supabase.from(table).delete();
    const { error: deleteError } = view === "Notes" && record.groupIds?.length > 1
      ? await deleteQuery.in("id", record.groupIds)
      : await deleteQuery.eq("id", record.id);
    if (deleteError) setError(deleteError.message);
    else {
      onToast(
        view === "Attendance"
          ? "Attendance record deleted."
          : view === "Notes"
          ? "Note deleted."
          : "Task deleted."
      );
      await loadData();
    }
  }

  async function toggleAdminTaskStatus(record) {
    const nextStatus = record.status === "completed" ? "assigned" : "completed";
    setBusy(true);
    try {
      const { error: updateErr } = await supabase
        .from("student_notes")
        .update({ status: nextStatus })
        .eq("id", record.id);
      if (updateErr) {
        console.warn("Could not update task status:", updateErr.message);
      }
      setRecords((prev) =>
        prev.map((r) => (r.id === record.id ? { ...r, status: nextStatus } : r))
      );
      onToast(nextStatus === "completed" ? "Task marked as completed!" : "Task marked as assigned.");
    } catch (err) {
      setError(err.message || "Failed to update task status.");
    } finally {
      setBusy(false);
    }
  }

  async function updateRecord(recordId, payload) {
    setBusy(true);
    setError("");
    const isAttendance = view === "Attendance";

    if (isAttendance) {
      try {
        await updateAttendanceWithFallback(supabase, recordId, payload);
        setEditingRecord(null);
        onToast("Attendance updated.");
        await loadData();
      } catch (err) {
        setError(err.message);
      }
      setBusy(false);
      return;
    }

    const table = "student_notes";
    const groupIds = view === "Notes" && editingRecord?.groupIds?.length > 1
      ? editingRecord.groupIds
      : [recordId];
    const updatePayload = groupIds.length > 1
      ? Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "student_id"))
      : payload;
    const updateQuery = supabase.from(table).update(updatePayload);
    let { error: updateError } = groupIds.length > 1
      ? await updateQuery.in("id", groupIds)
      : await updateQuery.eq("id", recordId);
    if (updateError && (updateError.message?.includes("drive_url") || updateError.code === "PGRST204" || updateError.code === "42703")) {
      const { drive_url, ...fallbackPayload } = updatePayload;
      if (drive_url && !fallbackPayload.body?.includes(drive_url)) {
        fallbackPayload.body = `${fallbackPayload.body || ""}\n\nDrive Link: ${drive_url}`.trim();
      }
      const fallbackQuery = supabase.from(table).update(fallbackPayload);
      const retryResult = groupIds.length > 1
        ? await fallbackQuery.in("id", groupIds)
        : await fallbackQuery.eq("id", recordId);
      updateError = retryResult.error;
    }
    if (updateError) {
      setError(updateError.message);
    } else {
      setEditingRecord(null);
      onToast("Note updated successfully.");
      await loadData();
    }
    setBusy(false);
  }

  async function updateStudentProfile(studentId, updates) {
    setBusy(true);
    setError("");
    const existingStudent = students.find((s) => s.id === studentId);
    const priorEnrollments = enrollments
      .filter((e) => e.student_id === studentId)
      .map((e) => e.course_id);

    const { error: updateError } = await supabase.from("profiles").update(updates).eq("id", studentId);
    if (updateError) {
      setError(updateError.message);
    } else {
      if (updates.trainer_id) {
        await supabase.from("trainer_students").upsert({
          trainer_id: updates.trainer_id,
          student_id: studentId,
        }, { onConflict: "trainer_id,student_id" });
      } else if (updates.trainer_id === null) {
        await supabase.from("trainer_students").delete().eq("student_id", studentId);
      }

      // If newly approved via profile edit with 0 prior courses, prevent any legacy DB trigger from auto-enrolling default courses
      if (!existingStudent?.is_approved && updates.is_approved && priorEnrollments.length === 0) {
        await supabase.from("course_enrollments").delete().eq("student_id", studentId);
        await supabase.from("assignment_recipients").delete().eq("student_id", studentId);
        await supabase.from("assessment_recipients").delete().eq("student_id", studentId);
      }

      setEditingStudent(null);
      onToast("Student profile updated.");
      await loadData();
    }
    setBusy(false);
  }

  async function updateTrainerProfile(trainerId, updates) {
    setBusy(true);
    setError("");
    try {
      const allowedKeys = ["full_name", "timing", "is_approved"];
      const cleanUpdates = {};
      for (const k of allowedKeys) {
        if (k in updates) cleanUpdates[k] = updates[k];
      }
      const { error: updateError } = await supabase.from("profiles").update(cleanUpdates).eq("id", trainerId);
      if (updateError) throw updateError;
      setEditingTrainer(null);
      onToast("Trainer profile updated successfully.");
      await loadData();
    } catch (err) {
      setError(err.message || "Failed to update trainer profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTrainerStudents(trainerId, selectedStudentIds) {
    setBusy(true);
    setError("");
    try {
      await supabase.from("trainer_students").delete().eq("trainer_id", trainerId);

      if (selectedStudentIds.length > 0) {
        const rows = selectedStudentIds.map((studentId) => ({
          trainer_id: trainerId,
          student_id: studentId,
        }));
        const { error: insertErr } = await supabase.from("trainer_students").insert(rows);
        if (insertErr) throw insertErr;

        await supabase.from("profiles").update({ trainer_id: trainerId }).in("id", selectedStudentIds);
      }

      const removedStudentIds = trainerStudents
        .filter((ts) => ts.trainer_id === trainerId && !selectedStudentIds.includes(ts.student_id))
        .map((ts) => ts.student_id);
      if (removedStudentIds.length > 0) {
        await supabase.from("profiles").update({ trainer_id: null }).in("id", removedStudentIds);
      }

      onToast("Student assignments saved for trainer.");
      setAssigningTrainer(null);
      await loadData();
    } catch (err) {
      setError(`Failed to save trainer student assignments: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handlePermitNoteForStudent(material, studentId) {
    try {
      if (material.isFromStudentNotes && material.sourceNote) {
        const existing = allStudentNotes.find((n) => n.student_id === studentId && n.title.trim().toLowerCase() === material.title.trim().toLowerCase());
        if (!existing) {
          let { error: insertErr } = await supabase.from("student_notes").insert({
            student_id: studentId,
            course_id: material.course_id || null,
            title: material.title,
            body: material.sourceNote.body || material.description || `Course study material: ${material.title}`,
            drive_url: material.drive_url || null,
            material_id: material.sourceNote.material_id || null,
            created_by: user.id,
          });
          if (insertErr && (insertErr.message?.includes("drive_url") || insertErr.code === "PGRST204" || insertErr.code === "42703")) {
            await supabase.from("student_notes").insert({
              student_id: studentId,
              course_id: material.course_id || null,
              title: material.title,
              body: material.sourceNote.body || material.description || `Course study material: ${material.title}`,
              created_by: user.id,
            });
          }
        }
      } else {
        try {
          await supabase.from("material_recipients").upsert({ material_id: material.id, student_id: studentId }, { onConflict: "material_id,student_id" });
        } catch (mrErr) {
          console.warn("material_recipients upsert note:", mrErr);
        }
        const existing = allStudentNotes.find((n) => n.student_id === studentId && (n.material_id === material.id || n.title.trim().toLowerCase() === material.title.trim().toLowerCase()));
        if (!existing) {
          let { error: insertErr } = await supabase.from("student_notes").insert({
            student_id: studentId,
            course_id: material.course_id || null,
            title: material.title,
            body: material.description || `Course study material: ${material.title}`,
            drive_url: material.drive_url || null,
            material_id: material.id,
            created_by: user.id,
          });
          if (insertErr && (insertErr.message?.includes("drive_url") || insertErr.message?.includes("material_id") || insertErr.code === "PGRST204" || insertErr.code === "42703")) {
            const bodyWithDrive = material.drive_url ? `${material.description || ""}\n\nDrive Link: ${material.drive_url}`.trim() : (material.description || "Course note");
            await supabase.from("student_notes").insert({
              student_id: studentId,
              course_id: material.course_id || null,
              title: material.title,
              body: bodyWithDrive,
              created_by: user.id,
            });
          }
        }
      }
      onToast(`Note "${material.title}" permitted for student.`);
      await loadData();
    } catch (err) {
      setError(`Could not permit note: ${err.message}`);
    }
  }

  async function handleToggleNoteDownloadAccess(note, studentName, revokeAccess) {
    setBusy(true);
    setError("");

    try {
      const targetColumn = note.material_id ? "material_id" : "note_id";
      const targetId = note.material_id || note.id;
      const { data: existingRequest, error: existingRequestError } = await supabase
        .from("download_requests")
        .select("id")
        .eq("student_id", note.student_id)
        .eq(targetColumn, targetId)
        .maybeSingle();
      if (existingRequestError) throw existingRequestError;
      if (revokeAccess && !existingRequest) {
        throw new Error(`Could not find the active download permission for "${note.title}". Refresh the page and try again.`);
      }

      const now = new Date().toISOString();
      const status = revokeAccess ? "revoked" : "approved";
      const notes = `Download access ${revokeAccess ? "revoked" : "granted"} by administrator from the Notes tab.`;
      const approval = {
        status,
        reason: notes,
        admin_notes: notes,
        reviewed_by: user.id,
        reviewed_at: now,
      };
      const { error: saveError } = existingRequest
        ? await supabase
            .from("download_requests")
            .update(approval)
            .eq("id", existingRequest.id)
        : await supabase
            .from("download_requests")
            .insert({
              ...approval,
              student_id: note.student_id,
              [targetColumn]: targetId,
            });
      if (saveError) throw saveError;

      onToast(
        `Download access ${revokeAccess ? "revoked" : "granted"} for "${note.title}" ${revokeAccess ? "from" : "to"} ${studentName}.`
      );
      await loadData();
    } catch (err) {
      setError(`Could not ${revokeAccess ? "revoke" : "grant"} note download access: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeNoteForStudent(material, studentId) {
    try {
      if (material.id && !material.isFromStudentNotes) {
        await supabase.from("material_recipients").delete().eq("material_id", material.id).eq("student_id", studentId);
      }
      try {
        if (material.id) {
          await supabase.from("student_notes").delete().eq("student_id", studentId).eq("material_id", material.id);
        }
      } catch (e) {
        console.warn(e);
      }
      await supabase.from("student_notes").delete().eq("student_id", studentId).eq("title", material.title);
      onToast(`Access to "${material.title}" revoked.`);
      await loadData();
    } catch (err) {
      setError(`Could not revoke note: ${err.message}`);
    }
  }

  async function openMaterialDoc(material) {
    const fallbackUrl = material.drive_url || "";
    const resolvedUrl = material.file_path
      ? await resolveStorageSignedUrl(supabase, material.file_path, fallbackUrl)
      : fallbackUrl;
    const previewUrl = resolvedUrl || fallbackUrl;

    if (previewUrl || material.description) {
      const course = courses.find((c) => c.id === material.course_id);
      setViewingNoteDoc({
        title: material.title,
        subtitle: course ? `${course.code} · Official Course Syllabus` : "Syllabus Document",
        url: previewUrl,
        directDownloadUrl: material.file_path && resolvedUrl
          ? resolvedUrl
          : material.drive_url
          ? (getDriveDownloadExportUrl(material.drive_url) || material.drive_url)
          : "",
        filePath: material.file_path || "",
        fileName: material.file_name || material.file_path || material.title || "",
        fileType: material.file_type || "",
        bodyText: material.description || "",
      });
      if (!previewUrl && material.file_path) {
        setError("The uploaded file could not be found in cloud storage (showing outline instead). Please re-upload the syllabus PDF if needed.");
      }
    } else {
      setError("Could not generate a preview link for this syllabus. Please re-upload or add a Google Drive link.");
    }
  }

  async function handlePermitTestForStudent(test, studentId) {
    try {
      const { error: insErr } = await supabase.from("assessment_recipients").upsert({ assessment_id: test.id, student_id: studentId }, { onConflict: "assessment_id,student_id" });
      if (insErr) throw insErr;
      onToast(`Test "${test.title}" permitted for student.`);
      await loadData();
    } catch (err) {
      setError(`Could not permit test: ${err.message}`);
    }
  }

  async function handleRevokeTestForStudent(test, studentId) {
    try {
      const { error: delErr } = await supabase.from("assessment_recipients").delete().eq("assessment_id", test.id).eq("student_id", studentId);
      if (delErr) throw delErr;
      onToast(`Test access for "${test.title}" revoked.`);
      await loadData();
    } catch (err) {
      setError(`Could not revoke test: ${err.message}`);
    }
  }

  async function handleAddManualNoteForStudent(payload) {
    let { error: insertErr } = await supabase.from("student_notes").insert({
      student_id: payload.student_id,
      course_id: payload.course_id || null,
      title: payload.title,
      body: payload.body,
      drive_url: payload.drive_url || null,
      created_by: user.id,
    });
    if (insertErr && (insertErr.message?.includes("drive_url") || insertErr.code === "PGRST204" || insertErr.code === "42703")) {
      const bodyWithDrive = payload.drive_url && !payload.body?.includes(payload.drive_url)
        ? `${payload.body}\n\nDrive Link: ${payload.drive_url}`
        : payload.body;
      const retry = await supabase.from("student_notes").insert({
        student_id: payload.student_id,
        course_id: payload.course_id || null,
        title: payload.title,
        body: bodyWithDrive,
        created_by: user.id,
      });
      insertErr = retry.error;
    }
    if (insertErr) throw insertErr;
    onToast("Note added and permitted for student.");
    await loadData();
  }

  async function handleDeleteManualNoteForStudent(noteId) {
    const { error: delErr } = await supabase.from("student_notes").delete().eq("id", noteId);
    if (delErr) {
      setError(delErr.message);
    } else {
      onToast("Note deleted.");
      await loadData();
    }
  }

  async function handleCleanFileStorage() {
    setDeletePreviewOpen(true);
    setDeletePreviewLoading(true);
    setDeletePreviewError("");
    setDeletePreviewData(null);
    setDeleteSelectedKeys(new Set());
    try {
      const preview = await previewStudentUploadedFiles(supabase);
      setDeletePreviewData(preview);
      setDeleteSelectedKeys(new Set((preview.files || []).map((f) => f.key)));
    } catch (err) {
      setDeletePreviewError(err?.message || "Failed to scan cloud storage files.");
    } finally {
      setDeletePreviewLoading(false);
    }
  }

  async function handleConfirmDeleteStudentUploads() {
    const selectedArr = Array.from(deleteSelectedKeys);
    if (!selectedArr.length) return;
    setBusy(true);
    setDeletePreviewError("");
    try {
      const res = await cleanStudentUploadedFiles(supabase, { keys: selectedArr });
      setDeletePreviewOpen(false);
      setDeletePreviewData(null);
      setDeleteSelectedKeys(new Set());
      onToast(
        `Freed ${res.freedPretty} in cloud storage: deleted ${res.removedFilesCount} student file(s) and cleared ${res.clearedSubmissionsCount} submission attachment(s).`
      );
      await loadData(true);
    } catch (err) {
      setDeletePreviewError(err?.message || "Failed to delete selected cloud files.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadSyllabus(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!syllabusTitle.trim()) {
      setError("Please provide a title for the syllabus.");
      return;
    }
    if (!syllabusCourseId) {
      setError("Please select a course for this syllabus.");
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

      const { data: insertedMat, error: insertError } = await supabase
        .from("course_materials")
        .insert({
          title: syllabusTitle.trim(),
          description: syllabusDescription.trim(),
          category: "Syllabus",
          course_id: syllabusCourseId,
          file_path: uploadedFilePath,
          file_name: originalFileName,
          file_size: fileSize,
          file_type: uploadedFileType,
          drive_url: syllabusDriveUrl.trim() || null,
          created_by: user.id,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      // Distribute syllabus to all currently enrolled students of this course
      const courseEnrolledStudents = enrollments
        .filter((en) => en.course_id === syllabusCourseId)
        .map((en) => en.student_id);

      if (insertedMat && courseEnrolledStudents.length > 0) {
        const recipInserts = courseEnrolledStudents.map((sid) => ({
          material_id: insertedMat.id,
          student_id: sid,
        }));
        await supabase.from("material_recipients").insert(recipInserts).then(() => {});
      }

      onToast(`Syllabus "${syllabusTitle}" published for course!`);
      setShowUploadSyllabusModal(false);
      setSyllabusTitle("");
      setSyllabusDescription("");
      setSyllabusDriveUrl("");
      setSyllabusFile(null);
      await loadData();
    } catch (err) {
      setError(`Failed to upload syllabus: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSyllabus(material) {
    if (!window.confirm(`Delete syllabus "${material.title}"? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    try {
      if (material.file_path && !material.file_path.startsWith("data:") && !material.file_path.startsWith("http")) {
        let bucket = "course-materials";
        let cleanPath = material.file_path.replace(/^course-materials:|^assignment-files:/, "");
        if (material.file_path.startsWith("assignment-files:")) bucket = "assignment-files";
        try {
          await supabase.storage.from(bucket).remove([cleanPath]);
        } catch (stErr) {
          console.warn("Storage deletion note:", stErr);
        }
      }

      await supabase.from("material_recipients").delete().eq("material_id", material.id).then(() => {});
      const { error: delErr } = await supabase.from("course_materials").delete().eq("id", material.id);
      if (delErr) throw delErr;

      onToast("Syllabus deleted successfully.");
      await loadData();
    } catch (err) {
      setError(`Failed to delete syllabus: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateSyllabus(materialId, updates) {
    setBusy(true);
    setError("");
    try {
      let filePath = updates.filePath;
      let fileSize = updates.fileSize;
      let fileName = updates.fileName;

      if (updates.replacementFile) {
        const file = updates.replacementFile;
        const uploaded = await uploadDocumentAttachment(supabase, file, "syllabus");
        filePath = uploaded.filePath;
        fileSize = file.size;
        fileName = uploaded.fileName;
      }

      const patch = {
        title: updates.title,
        description: updates.description,
        category: "Syllabus",
        course_id: updates.courseId || null,
        drive_url: updates.driveUrl || null,
      };
      if (filePath) patch.file_path = filePath;
      if (fileSize !== undefined) patch.file_size = fileSize;
      if (fileName) patch.file_name = fileName;

      const { error: upDbErr } = await supabase.from("course_materials").update(patch).eq("id", materialId);
      if (upDbErr) throw upDbErr;

      onToast("Syllabus updated successfully.");
      setEditingSyllabus(null);
      await loadData();
    } catch (err) {
      setError(`Failed to update syllabus: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleShareNoteWithStudents(noteRecord, targetStudentIds) {
    const ids = Array.isArray(targetStudentIds) ? targetStudentIds : (targetStudentIds ? [targetStudentIds] : []);
    if (!ids.length) return;
    setSharingBusy(true);
    try {
      const inserts = ids.map((sid) => ({
        student_id: sid,
        course_id: noteRecord.course_id || null,
        title: noteRecord.title,
        body: noteRecord.body,
        category: noteRecord.category || "Class Notes",
        drive_url: noteRecord.drive_url || null,
        material_id: noteRecord.material_id || null,
        created_by: user.id,
      }));
      let { error: insErr } = await supabase.from("student_notes").insert(inserts);
      if (insErr && (insErr.message?.includes("drive_url") || insErr.message?.includes("material_id") || insErr.code === "PGRST204" || insErr.code === "42703")) {
        const fallbackInserts = ids.map((sid) => ({
          student_id: sid,
          course_id: noteRecord.course_id || null,
          title: noteRecord.title,
          body: noteRecord.body,
          category: noteRecord.category || "Class Notes",
          created_by: user.id,
        }));
        await supabase.from("student_notes").insert(fallbackInserts);
      }
      if (noteRecord.material_id) {
        const recipientInserts = ids.map((sid) => ({
          material_id: noteRecord.material_id,
          student_id: sid,
        }));
        await supabase.from("material_recipients").upsert(recipientInserts, { onConflict: "material_id,student_id" });
      }
      onToast(`Note and Drive link granted to ${ids.length} student${ids.length === 1 ? "" : "s"}.`);
      setSharingNoteRecord(null);
      setShareTargetStudentId("");
      setShareSelectedStudentIds([]);
      await loadData();
    } catch (err) {
      setError(`Could not grant note: ${err.message}`);
    } finally {
      setSharingBusy(false);
    }
  }

  async function handleShareNoteWithAnotherStudent(noteRecord, targetStudentId) {
    return handleShareNoteWithStudents(noteRecord, [targetStudentId]);
  }

  async function removeNoteForStudent(group, studentId) {
    const recipient = students.find((s) => s.id === studentId);
    const recipientName = recipient?.full_name || recipient?.email || "this student";
    if (!window.confirm(`Remove "${group.primary.title}" from ${recipientName}'s dashboard?`)) return;

    setBusy(true);
    try {
      const studentNoteIds = group.items
        .filter((item) => item.student_id === studentId)
        .map((item) => item.id);
      const materialIds = Array.from(new Set(
        group.items
          .filter((item) => item.student_id === studentId && item.material_id)
          .map((item) => item.material_id)
      ));

      const { error: noteDeleteError } = await supabase
        .from("student_notes")
        .delete()
        .in("id", studentNoteIds);
      if (noteDeleteError) throw noteDeleteError;

      if (materialIds.length > 0) {
        const { error: recipientDeleteError } = await supabase
          .from("material_recipients")
          .delete()
          .eq("student_id", studentId)
          .in("material_id", materialIds);
        if (recipientDeleteError) throw recipientDeleteError;
      }

      onToast(`Removed "${group.primary.title}" from ${recipientName}'s dashboard.`);
      await loadData();
    } catch (err) {
      setError(`Could not remove note for ${recipientName}: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const filteredStudents = students.filter((student) => {
    const savedCode = studentCodesById[student.id] || "";
    const matchesQuery =
      matchesStudentQuery(student, query, savedCode) &&
      matchesStudentQuery(student, studentSearch, savedCode);
    const studentComp = getStudentCompletionSummary(enrollments.filter((e) => e.student_id === student.id), student);
    const matchesStatus =
      studentStatus === "all" ||
      (studentStatus === "pending"
        ? !student.is_approved
        : studentStatus === "completed"
        ? studentComp.isAllCompleted
        : student.is_approved);
    return matchesQuery && matchesStatus;
  });
  const filteredCourses = courses.filter((course) => {
    const hay = `${course.name} ${course.code} ${course.department || ""} ${course.instructor || ""} ${course.room || ""} ${course.description || ""}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const internCourses = useMemo(() => {
    return filteredCourses.filter((c) => isInternshipCourse(c));
  }, [filteredCourses]);

  const itCourses = useMemo(() => {
    return filteredCourses.filter((c) => !isInternshipCourse(c) && isItCourse(c));
  }, [filteredCourses]);

  const sapCourses = useMemo(() => {
    return filteredCourses.filter((c) => !isInternshipCourse(c) && isSapCourse(c));
  }, [filteredCourses]);

  const otherCourses = useMemo(() => {
    const internIds = new Set(internCourses.map((c) => c.id));
    const itIds = new Set(itCourses.map((c) => c.id));
    const sapIds = new Set(sapCourses.map((c) => c.id));
    return filteredCourses.filter((c) => !internIds.has(c.id) && !itIds.has(c.id) && !sapIds.has(c.id));
  }, [filteredCourses, internCourses, itCourses, sapCourses]);

  const studentsById = Object.fromEntries(students.map((student) => [student.id, student]));
  const coursesById = Object.fromEntries(courses.map((course) => [course.id, course]));

  function renderCourseCard(course) {
    const enrolled = enrollments.filter((row) => row.course_id === course.id);
    const enrolledIds = new Set(enrolled.map((r) => r.student_id));
    const eligibleStudents = students.filter((s) => s.is_approved && !enrolledIds.has(s.id));
    return (
      <article
        className="card interactive-course-card"
        key={course.id}
        onClick={() => setEditingCourse(course)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setEditingCourse(course);
          }
        }}
        title="Click anywhere to edit this course"
      >
        <div className="course-card-main">
          <div className="course-card-top">
            <div className="course-badges-group">
              <span className="course-code-badge">{course.code}</span>
              {course.department && <span className="course-dept-badge">{course.department}</span>}
            </div>
            <div className="course-card-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="button compact course-edit-btn"
                onClick={() => setEditingCourse(course)}
                title="Edit course details"
              >
                <Pencil size={12} /> Edit
              </button>
              <button
                type="button"
                className="quiet-icon danger-icon"
                onClick={() => deleteCourse(course)}
                title={`Delete course ${course.name}`}
                aria-label={`Delete course ${course.name}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          <div className="course-card-body">
            <h3 className="course-card-title">{course.name}</h3>
            {course.description ? (
              <p className="course-card-description">{course.description}</p>
            ) : (
              <p className="course-card-description placeholder">No description or syllabus added yet.</p>
            )}

            {(() => {
              const courseSyllabi = (materials || []).filter(
                (m) =>
                  m.course_id === course.id &&
                  ((m.category || "").toLowerCase() === "syllabus" ||
                    (m.title || "").toLowerCase().includes("syllabus") ||
                    (m.description || "").toLowerCase().includes("syllabus"))
              );
              if (!courseSyllabi.length) return null;
              return (
                <div className="flex flex-wrap gap-1.5 mt-2.5" onClick={(e) => e.stopPropagation()}>
                  {courseSyllabi.map((syl) => (
                    <button
                      key={syl.id}
                      type="button"
                      className="button compact course-syllabus-pill-btn"
                      title="Click to view attached syllabus PDF"
                      onClick={() => openMaterialDoc(syl)}
                    >
                      <Eye size={13} className="shrink-0" />
                      <span>View Syllabus: {syl.title}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>

          <div className="course-meta-chips">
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

        <div className="course-card-bottom">
          <div className="course-card-roster" onClick={(e) => e.stopPropagation()}>
            <div className="roster-header">
              <strong><Users size={13} /> Enrolled students ({enrolled.length})</strong>
            </div>

            <div className="enrolled-chips-list mini">
              {enrolled.map((row) => {
                const student = studentsById[row.student_id];
                const name = student?.full_name || student?.email || "Student";
                return (
                  <span key={row.student_id} className="enrolled-student-chip">
                    <span className="chip-avatar">{name.slice(0, 1).toUpperCase()}</span>
                    <span className="chip-label" title={student?.email}>{name}</span>
                    <button
                      type="button"
                      className="chip-remove-btn"
                      title={`Remove ${name} from course`}
                      onClick={() => unenrollStudentFromCourse(course.id, row.student_id)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })}
              {!enrolled.length && (
                <span className="text-xs italic opacity-75">
                  No students enrolled yet
                </span>
              )}
            </div>

            {eligibleStudents.length > 0 && (
              <div className="course-quick-enroll">
                <span className="course-quick-enroll-label">Enroll an approved student:</span>
                <div className="course-quick-enroll-inputs">
                  <select
                    id={`enroll-${course.id}`}
                    defaultValue=""
                    className="status-select course-enroll-select"
                    aria-label="Select student to enroll"
                  >
                    <option value="" disabled>Select approved student…</option>
                    {eligibleStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name || s.email} {s.full_name && s.email ? `(${s.email})` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    className="button primary course-enroll-btn"
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(`enroll-${course.id}`);
                      if (el?.value) {
                        enrollStudentInCourse(course.id, el.value);
                        el.value = "";
                      } else {
                        onToast?.("Please select a student to enroll.");
                      }
                    }}
                  >
                    <Plus size={14} /> Enroll
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="course-card-foot">
            <span className="click-to-edit-hint">
              <Pencil size={11} /> Click card to edit
            </span>
            <span className="course-card-date">
              {formatCourseDate(course.created_at)}
            </span>
          </div>
        </div>
      </article>
    );
  }

  function renderSyllabusView() {
    const allSyllabi = materials.filter(
      (m) =>
        (m.category || "").toLowerCase() === "syllabus" ||
        (m.title || "").toLowerCase().includes("syllabus") ||
        (m.description || "").toLowerCase().includes("syllabus")
    );

    const distinctCoursesWithSyllabus = new Set(allSyllabi.map((s) => s.course_id).filter(Boolean));
    const coursesWithSyllabusCount = courses.filter((c) => distinctCoursesWithSyllabus.has(c.id)).length;
    const coursesMissingSyllabusCount = Math.max(0, courses.length - coursesWithSyllabusCount);

    const filteredCoursesForSyllabus = courses.filter((c) => {
      if (syllabusCourseFilter !== "all" && c.id !== syllabusCourseFilter) return false;
      if (!syllabusSearch.trim()) return true;
      const q = syllabusSearch.trim().toLowerCase();
      const courseSyllabi = allSyllabi.filter((s) => s.course_id === c.id);
      const syllabiText = courseSyllabi.map((s) => `${s.title} ${s.description || ""}`).join(" ").toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.instructor || "").toLowerCase().includes(q) ||
        (c.department || "").toLowerCase().includes(q) ||
        syllabiText.includes(q)
      );
    });

    const generalSyllabi = allSyllabi.filter((s) => !s.course_id || !courses.some((c) => c.id === s.course_id));

    return (
      <div className="admin-syllabus-view">
        {/* Metric Summary Cards */}
        <section className="metrics student-metrics" style={{ marginBottom: "20px" }}>
          <article className="card metric-card">
            <div className="metric-top">
              <span>Total Courses</span>
              <span className="metric-icon blue"><BookOpen size={17} /></span>
            </div>
            <strong>{courses.length}</strong>
            <small>Active academic programs</small>
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Courses With Syllabus</span>
              <span className="metric-icon green"><CheckCircle2 size={17} /></span>
            </div>
            <strong style={{ color: "var(--green)" }}>{coursesWithSyllabusCount}</strong>
            <small>Curriculum published</small>
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Total Syllabi</span>
              <span className="metric-icon purple"><FileText size={17} /></span>
            </div>
            <strong>{allSyllabi.length}</strong>
            <small>Documents &amp; outlines</small>
          </article>

          <article className="card metric-card">
            <div className="metric-top">
              <span>Missing Syllabus</span>
              <span className="metric-icon amber"><Clock3 size={17} /></span>
            </div>
            <strong style={{ color: coursesMissingSyllabusCount > 0 ? "#d97706" : "var(--green)" }}>
              {coursesMissingSyllabusCount}
            </strong>
            <small>{coursesMissingSyllabusCount > 0 ? "Awaiting outline upload" : "All courses ready"}</small>
          </article>
        </section>

        {/* Toolbar */}
        <div className="student-admin-toolbar admin-syllabus-toolbar" style={{ marginBottom: "18px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div className="admin-syllabus-filter-group" style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", flex: "1 1 280px", minWidth: 0 }}>
            <label className="search-box admin-toolbar-search" style={{ maxWidth: "340px", flex: "1 1 200px", minWidth: 0 }}>
              <Search size={15} />
              <input
                type="search"
                aria-label="Search syllabi by course or title"
                placeholder="Search syllabi by course name, code, or topic..."
                value={syllabusSearch}
                onChange={(e) => setSyllabusSearch(e.target.value)}
              />
            </label>

            <select
              value={syllabusCourseFilter}
              onChange={(e) => setSyllabusCourseFilter(e.target.value)}
              style={{ height: "38px", padding: "0 10px", borderRadius: "8px", border: "1px solid var(--line)", background: "#fff", fontSize: "13px", maxWidth: "100%", minWidth: 0 }}
            >
              <option value="all">All Courses ({courses.length})</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>[{c.code}] {c.name}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="button primary"
            onClick={() => {
              setSyllabusCourseId(courses[0]?.id || "");
              setSyllabusTitle("");
              setSyllabusDescription("");
              setSyllabusDriveUrl("");
              setSyllabusFile(null);
              setShowUploadSyllabusModal(true);
            }}
          >
            <Plus size={15} /> Upload Course Syllabus
          </button>
        </div>

        {/* Course Syllabi Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))", gap: "18px" }}>
          {filteredCoursesForSyllabus.map((course) => {
            const courseSyllabi = allSyllabi.filter((s) => s.course_id === course.id);
            const courseStudents = enrollments.filter((e) => e.course_id === course.id);
            const hasSyllabus = courseSyllabi.length > 0;

            return (
              <article
                className="card panel"
                key={course.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  border: hasSyllabus ? "1px solid var(--line)" : "1px dashed #cbd5e1",
                  background: hasSyllabus ? "var(--surface)" : "#fafafa",
                }}
              >
                <div>
                  {/* Course Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span className="badge blue" style={{ fontSize: "11px", fontWeight: 700 }}>
                        {course.code}
                      </span>
                      {hasSyllabus ? (
                        <span className="badge green" style={{ fontSize: "11px", fontWeight: 600 }}>
                          <Check size={11} strokeWidth={3} /> Syllabus Uploaded ({courseSyllabi.length})
                        </span>
                      ) : (
                        <span className="badge amber" style={{ fontSize: "11px", fontWeight: 600 }}>
                          <Clock3 size={11} /> Missing Syllabus
                        </span>
                      )}
                    </div>

                    <span style={{ fontSize: "11.5px", color: "var(--muted)", display: "flex", alignItems: "center", gap: "4px" }}>
                      <Users size={12} /> {courseStudents.length} student{courseStudents.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  <h3 style={{ fontSize: "16px", margin: "0 0 6px", color: "var(--ink)", fontWeight: 700 }}>
                    {course.name}
                  </h3>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "12px", color: "var(--muted)", marginBottom: "14px" }}>
                    {course.instructor && (
                      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <GraduationCap size={13} /> {course.instructor}
                      </span>
                    )}
                    {course.department && (
                      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <BookOpen size={13} /> {course.department}
                      </span>
                    )}
                  </div>

                  {/* Attached Syllabi List */}
                  {hasSyllabus ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
                      {courseSyllabi.map((syl) => {
                        const driveUrl = syl.drive_url || extractDriveUrl(syl.description || "");
                        const docType = getDriveDocTypeLabel(driveUrl || syl.file_name);
                        const isPdf = (syl.file_type && syl.file_type.includes("pdf")) || (syl.file_name && syl.file_name.toLowerCase().endsWith(".pdf"));

                        return (
                          <div
                            key={syl.id}
                            style={{
                              padding: "12px",
                              background: "#f8fafc",
                              borderRadius: "8px",
                              border: "1px solid var(--line)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", flex: 1 }}>
                                <span style={{ width: "28px", height: "28px", borderRadius: "6px", background: "#f0fdf4", color: "#166534", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: "2px" }}>
                                  <FileText size={15} />
                                </span>
                                <div>
                                  <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "block" }}>
                                    {syl.title}
                                  </strong>
                                  {syl.description && (
                                    <p style={{ margin: "3px 0 0", fontSize: "12px", color: "var(--muted)", lineHeight: 1.4 }}>
                                      {syl.description}
                                    </p>
                                  )}
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
                                    <span className="badge" style={{ fontSize: "10.5px", background: "#e0f2fe", color: "#0369a1" }}>
                                      {isPdf ? "PDF Document" : docType || "Syllabus"}
                                    </span>
                                    {syl.file_size > 0 && (
                                      <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                                        {(syl.file_size / (1024 * 1024)).toFixed(2)} MB
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: "flex", gap: "4px" }}>
                                <button
                                  className="button compact"
                                  type="button"
                                  style={{ padding: "4px 8px", fontSize: "11.5px" }}
                                  onClick={() => setEditingSyllabus(syl)}
                                  title="Edit syllabus details"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  className="button compact danger-outline"
                                  type="button"
                                  style={{ padding: "4px 8px", fontSize: "11.5px" }}
                                  onClick={() => handleDeleteSyllabus(syl)}
                                  title="Delete syllabus"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            <div style={{ display: "flex", gap: "6px", marginTop: "10px" }}>
                              <button
                                className="button compact primary"
                                type="button"
                                style={{ flex: 1, fontSize: "12px", padding: "4px 10px" }}
                                onClick={() => openMaterialDoc(syl)}
                              >
                                <Eye size={12} /> View Syllabus
                              </button>
                              {driveUrl && (
                                <a
                                  className="button compact"
                                  href={driveUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ fontSize: "12px", textDecoration: "none", padding: "4px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                                >
                                  <ExternalLink size={12} /> Drive
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ padding: "18px 12px", textAlign: "center", background: "#fff", borderRadius: "8px", border: "1px dashed var(--line)", marginBottom: "12px" }}>
                      <FileText size={22} style={{ color: "var(--muted)", margin: "0 auto 6px", display: "block" }} />
                      <strong style={{ fontSize: "13px", color: "var(--muted)", display: "block" }}>No syllabus uploaded yet</strong>
                      <span style={{ fontSize: "11.5px", color: "var(--muted)", display: "block", marginTop: "2px" }}>
                        Enrolled students currently see course overview info.
                      </span>
                    </div>
                  )}
                </div>

                <div className="card-actions" style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end" }}>
                  <button
                    className={`button ${hasSyllabus ? "compact" : "primary compact"}`}
                    type="button"
                    style={{ width: "100%" }}
                    onClick={() => {
                      setSyllabusCourseId(course.id);
                      setSyllabusTitle(`${course.name} - Official Syllabus`);
                      setSyllabusDescription("");
                      setSyllabusDriveUrl("");
                      setSyllabusFile(null);
                      setShowUploadSyllabusModal(true);
                    }}
                  >
                    <Plus size={13} /> {hasSyllabus ? "Add Another Syllabus File" : "Upload Syllabus for this Course"}
                  </button>
                </div>
              </article>
            );
          })}

          {/* General Syllabi (if any) */}
          {generalSyllabi.length > 0 && (
            <article className="card panel" style={{ gridColumn: "1 / -1", border: "1px solid var(--line)" }}>
              <div className="panel-heading">
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px" }}>Campus-Wide / Multi-Course Syllabi ({generalSyllabi.length})</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px" }}>General academic curriculum outlines and learning guidelines.</p>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: "12px", marginTop: "12px" }}>
                {generalSyllabi.map((syl) => (
                  <div key={syl.id} style={{ padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid var(--line)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <strong style={{ fontSize: "14px" }}>{syl.title}</strong>
                      <div style={{ display: "flex", gap: "4px" }}>
                        <button className="button compact" type="button" onClick={() => setEditingSyllabus(syl)}><Pencil size={12} /></button>
                        <button className="button compact danger-outline" type="button" onClick={() => handleDeleteSyllabus(syl)}><Trash2 size={12} /></button>
                      </div>
                    </div>
                    {syl.description && <p style={{ fontSize: "12px", color: "var(--muted)", margin: "4px 0" }}>{syl.description}</p>}
                    <button className="button compact primary" type="button" style={{ marginTop: "8px", width: "100%" }} onClick={() => openMaterialDoc(syl)}>
                      <Eye size={12} /> View Syllabus Document
                    </button>
                  </div>
                ))}
              </div>
            </article>
          )}

          {!filteredCoursesForSyllabus.length && (
            <div className="card portal-empty" style={{ gridColumn: "1 / -1" }}>
              <FileText size={26} />
              <strong>No courses match your filter</strong>
              <span>Try clearing your search term or select "All Courses" from the dropdown.</span>
            </div>
          )}
        </div>
      </div>
    );
  }
  const [eyebrow, title, description] = headings[view] || ["Workspace", view || "Management", "Manage campus records."];

  return <div className="admin-workspace">
    <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div><div className="heading-actions">
      {["Students", "Trainers", "Courses", "Internships", "Syllabus", "Attendance", "Notes", "Tasks"].includes(view) && (
        <button
          className="button primary"
          onClick={() => {
            if (view === "Trainers") {
              setShowTrainerModal(true);
            } else if (view === "Syllabus") {
              setSyllabusCourseId(courses[0]?.id || "");
              setSyllabusTitle("");
              setSyllabusDescription("");
              setSyllabusDriveUrl("");
              setSyllabusFile(null);
              setShowUploadSyllabusModal(true);
            } else {
              if (view === "Internships") {
                setNewCourseDepartment("Internship");
              } else if (view === "Courses") {
                setNewCourseDepartment("");
              }
              setShowForm((current) => !current);
            }
            setError("");
          }}
        >
          <Plus size={15} />
          {view === "Students"
            ? "Add student"
            : view === "Trainers"
            ? "Create trainer account"
            : view === "Courses"
            ? "Add course"
            : view === "Internships"
            ? "Add internship"
            : view === "Syllabus"
            ? "Upload syllabus"
            : view === "Attendance"
            ? "Record attendance"
            : view === "Notes"
            ? "Add note"
            : "Assign task"}
        </button>
      )}
      <button className="button" onClick={loadData}>Refresh</button>
    </div></div>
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
                onToast("SQL command copied to clipboard! Paste and execute it in your Supabase SQL Editor.");
              }}
            >
              <Copy size={13} /> Copy Migration SQL
            </button>
          </div>
        )}
        {/infinite recursion/i.test(error) && (
          <div style={{ background: "rgba(0,0,0,0.06)", padding: "10px 12px", borderRadius: "8px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "12px", color: "var(--ink)" }}>
              Run <code>20261205000005_course_completion_review_permission.sql</code> (or copy this quick fix) in your Supabase SQL Editor to clear the <code>profiles</code> RLS recursion.
            </span>
            <button
              type="button"
              className="button compact primary"
              style={{ background: "#7c3aed" }}
              onClick={() => {
                navigator.clipboard.writeText(`create or replace function public.is_faculty_profile(p_profile_id uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$ select exists (select 1 from public.courses c where c.trainer_id = p_profile_id) or exists (select 1 from public.trainer_students ts where ts.trainer_id = p_profile_id); $$; drop policy if exists "Profiles are visible to their owner, trainers and superusers" on public.profiles; create policy "Profiles are visible to their owner, trainers and superusers" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select public.is_superuser()) or (select public.is_trainer()) or ((select public.is_student_approved()) and (role = 'trainer' or lower(coalesce(full_name, '')) like '%aaron%' or (select public.is_faculty_profile(id)))));`);
                onToast("Profiles RLS fix SQL copied! Paste and run it in Supabase SQL Editor, then click Refresh.");
              }}
            >
              <Copy size={13} /> Copy Profiles RLS Fix SQL
            </button>
          </div>
        )}
      </div>
    )}

    {recentInvites.length > 0 && <div className="card invite-links-box">
      <div className="invite-links-header">
        <strong>Student account{recentInvites.length === 1 ? "" : "s"} ready! Direct sign-in link{recentInvites.length === 1 ? "" : "s"}:</strong>
        <button type="button" className="button" onClick={() => setRecentInvites([])}>Dismiss</button>
      </div>
      <div className="invite-links-list">
        {recentInvites.map((item) => <div key={item.email} className="invite-link-row">
          <span><strong>{item.email}</strong></span>
          <button className="button primary" type="button" onClick={() => { navigator.clipboard.writeText(item.actionLink); onToast(`Invite link copied for ${item.email}`); }}>
            <Copy size={13} /> Copy sign-in link
          </button>
        </div>)}
      </div>
    </div>}

    {showForm && view === "Students" && <form className="card admin-create-form" onSubmit={inviteStudent}>
      <div className="panel-heading"><div><h2>Add students by email</h2><p>Create pending student accounts without automatic course assignment. Approve the student and manually add courses to share their access credentials.</p></div></div>
      <div className="form-actions invite-mode-switch" role="group" aria-label="Invitation size">
        <button className={`button ${inviteMode === "single" ? "primary" : ""}`} type="button" onClick={() => setInviteMode("single")}>One student</button>
        <button className={`button ${inviteMode === "bulk" ? "primary" : ""}`} type="button" onClick={() => setInviteMode("bulk")}>Multiple students</button>
      </div>
      {inviteMode === "single" ? <>
        <label className="form-field"><span>Full name</span><input name="full_name" required maxLength="100" autoComplete="name" placeholder="Student name" /></label>
        <label className="form-field"><span>Email address</span><input name="email" type="email" required maxLength="254" autoComplete="email" placeholder="student@example.com" /></label>
        <label className="form-field"><span>Default / initial password</span><input name="initial_password" type="text" defaultValue="LearnForge@123" minLength={6} maxLength={72} autoComplete="new-password" placeholder="Default: LearnForge@123" /></label>
      </> : <label className="form-field"><span>Student list</span><textarea name="invite_list" required rows="7" placeholder={"One student per line:\nstudent@example.com\nFull Name, another@example.com"} /><small>Enter up to 25 students, one per line. Use “Full Name, email” or just an email address.</small></label>}
      <div className="form-field" style={{ marginTop: "10px" }}>
        <span>Batch Schedule (Class &amp; Attendance Days) *</span>
        <input type="hidden" name="batch_type" value={inviteBatchType} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
          {[
            { id: "weekday", title: "Weekday Batch", sub: "Classes & Attendance: Monday – Saturday" },
            { id: "weekend", title: "Weekend Batch", sub: "Classes & Attendance: Saturday & Sunday" },
          ].map((opt) => {
            const active = inviteBatchType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`button ${active ? "primary" : ""}`}
                onClick={() => setInviteBatchType(opt.id)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  padding: "10px 12px",
                  height: "auto",
                  textAlign: "left",
                  background: active ? undefined : "#f8fafc",
                  borderColor: active ? undefined : "#cbd5e1",
                  color: active ? undefined : "var(--ink)",
                }}
              >
                <strong style={{ fontSize: "13px" }}>{opt.title}</strong>
                <small style={{ fontSize: "11.5px", opacity: active ? 0.92 : 0.72, fontWeight: 500 }}>{opt.sub}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="form-actions"><button className="button" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="button primary" disabled={busy}><Mail size={14} />{busy ? "Adding students…" : inviteMode === "single" ? "Add student & generate invite" : "Add students & generate invites"}</button></div>
    </form>}
    {showForm && (view === "Courses" || view === "Internships") && <form className="card admin-create-form" onSubmit={createCourse}>
      <div className="panel-heading"><div><h2>{view === "Internships" ? "Create an internship program" : "Create a course"}</h2><p>{view === "Internships" ? "Configure internship track, mentor, duration/schedule, and enroll approved interns." : "Configure course curriculum, faculty schedule, classroom, and enroll approved students."}</p></div></div>
      <div className="form-grid-2">
        <label className="form-field"><span>{view === "Internships" ? "Internship title *" : "Course name *"}</span><input name="name" required maxLength="150" placeholder={view === "Internships" ? "e.g. Full Stack Python Internship" : "e.g. Data Structures & Algorithms"} /></label>
        <label className="form-field"><span>{view === "Internships" ? "Internship code *" : "Course code *"}</span><input name="code" required maxLength="40" placeholder={view === "Internships" ? "e.g. TMINT-101" : "e.g. CS-201"} /></label>
      </div>
      <div className="form-grid-2" style={{ marginTop: "10px" }}>
        <label className="form-field">
          <span>{view === "Internships" ? "Internship Track / Session *" : "Department / Session (e.g. IT, SAP, Internship)"}</span>
          <input
            name="department"
            maxLength="100"
            value={newCourseDepartment}
            onChange={(e) => setNewCourseDepartment(e.target.value)}
            placeholder={view === "Internships" ? "Internship" : "e.g. IT, SAP, or Internship"}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
            {(view === "Internships" ? ["Internship", "Internship · IT", "Internship · SAP", "Internship · Data & AI"] : ["IT", "SAP", "Internship"]).map((preset) => (
              <button
                key={preset}
                type="button"
                className="button compact"
                onClick={() => setNewCourseDepartment(preset)}
                style={{
                  fontSize: "11px",
                  padding: "2px 8px",
                  minHeight: "24px",
                  background: newCourseDepartment === preset ? "#eff6ff" : "#f8fafc",
                  borderColor: newCourseDepartment === preset ? "#93c5fd" : "#e2e8f0",
                  color: newCourseDepartment === preset ? "#1d4ed8" : "#475569",
                  fontWeight: newCourseDepartment === preset ? 700 : 500,
                }}
              >
                {preset}
              </button>
            ))}
          </div>
        </label>
        <div className="form-field">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
            <span>Instructor / Assigned Trainer</span>
            {newCourseTrainerId && (
              <span className="badge green" style={{ fontSize: "11px" }}>
                <Check size={11} style={{ marginRight: "2px" }} /> Trainer Linked
              </span>
            )}
          </div>
          <input type="hidden" name="trainer_id" value={newCourseTrainerId} />
          <div style={{ display: "flex", gap: "8px" }}>
            <input
              name="instructor"
              maxLength="100"
              placeholder="Click a trainer profile below or type name"
              value={newCourseInstructor}
              onChange={(e) => {
                const val = e.target.value;
                setNewCourseInstructor(val);
                const match = trainers.find((t) => (t.full_name || t.email).toLowerCase() === val.toLowerCase());
                setNewCourseTrainerId(match ? match.id : "");
              }}
              style={{ flex: 1 }}
            />
            {newCourseTrainerId && (
              <button
                type="button"
                className="button compact"
                onClick={() => {
                  setNewCourseTrainerId("");
                  setNewCourseInstructor("");
                }}
                title="Clear selected trainer"
                style={{ fontSize: "11px" }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Available Trainer Profiles for Clickable Assignment */}
      {trainers.length > 0 && (
        <div style={{ marginTop: "10px", padding: "10px 14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid var(--line)" }}>
          <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#1e3a8a", marginBottom: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
            <GraduationCap size={15} /> Available Trainer Profiles (Click to assign as Instructor):
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {trainers.map((t) => {
              const isSelected = newCourseTrainerId === t.id || (newCourseInstructor && newCourseInstructor.toLowerCase() === (t.full_name || t.email).toLowerCase());
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setNewCourseTrainerId(t.id);
                    setNewCourseInstructor(t.full_name || t.email);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: isSelected ? "1.5px solid #2563eb" : "1px solid var(--line)",
                    background: isSelected ? "#eff6ff" : "#ffffff",
                    cursor: "pointer",
                    fontSize: "12.5px",
                    boxShadow: isSelected ? "0 2px 4px rgba(37, 99, 235, 0.15)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span
                    className="student-avatar"
                    style={{
                      width: "26px",
                      height: "26px",
                      fontSize: "11px",
                      background: isSelected ? "#2563eb" : undefined,
                      color: isSelected ? "#ffffff" : undefined,
                    }}
                  >
                    {(t.full_name || t.email).slice(0, 1).toUpperCase()}
                  </span>
                  <div style={{ textAlign: "left" }}>
                    <strong style={{ color: isSelected ? "#1e40af" : "var(--ink)", display: "block", fontSize: "12px" }}>
                      {t.full_name || t.email}
                    </strong>
                    {t.timing && (
                      <small style={{ color: "var(--muted)", fontSize: "11px" }}>{t.timing}</small>
                    )}
                  </div>
                  {isSelected && (
                    <span className="badge green" style={{ fontSize: "10.5px", padding: "1px 5px", marginLeft: "4px" }}>
                      <Check size={10} /> Assigned
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="form-grid-2" style={{ marginTop: "10px" }}>
        <label className="form-field"><span>{view === "Internships" ? "Venue / Mode (Remote / Office)" : "Classroom / Lab Venue"}</span><input name="room" maxLength="80" placeholder={view === "Internships" ? "e.g. Hybrid / Lab 2 / Remote" : "e.g. Lab 4 / Virtual Hall"} /></label>
        <label className="form-field"><span>{view === "Internships" ? "Duration & Schedule" : "Schedule / Timing"}</span><input name="schedule" maxLength="120" placeholder={view === "Internships" ? "e.g. 3 Months · Full Time (09:30 AM - 06:30 PM)" : "e.g. Mon-Fri · 09:30 AM - 06:30 PM"} /></label>
      </div>
      <label className="form-field" style={{ marginTop: "10px" }}><span>{view === "Internships" ? "Internship Scope & Objectives" : "Description & Syllabus"}</span><textarea name="description" rows="3" maxLength="3000" placeholder={view === "Internships" ? "Outline project deliverables, tools, milestones, and evaluation criteria..." : "Outline course syllabus, prerequisites, and learning objectives..."} /></label>
      <fieldset className="admin-options" style={{ marginTop: "12px" }}><legend>{view === "Internships" ? "Enroll approved interns" : "Enroll approved students"}</legend>{students.filter((student) => student.is_approved).map((student) => <label className="admin-option" key={student.id}><input type="checkbox" name="student_ids" value={student.id} /><span>{student.full_name || student.email}</span><small>{student.email}</small></label>)}{!students.some((student) => student.is_approved) && <p>Approve a student before creating an enrollment.</p>}</fieldset>
      <div className="form-actions"><button className="button" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Creating…" : view === "Internships" ? "Create internship" : "Create course"}</button></div>
    </form>}
    {showForm && view === "Attendance" && (() => {
      const effectiveAttDate = attendanceFormDate || attendancePrefillDate || new Date().toISOString().slice(0, 10);
      const approvedList = students.filter((s) => s.is_approved);
      const selectedStudentObj = students.find((s) => s.id === attendanceFormStudentId);
      const selectedStudentLocked =
        Boolean(attendanceFormStudentId) &&
        attendanceFormStudentId !== "ALL" &&
        isAttendanceLockedForStudent({
          enrollments,
          studentId: attendanceFormStudentId,
          courseId: attendanceFormCourseId || null,
          students,
        });
      const selectedStudentWeekendOff =
        Boolean(selectedStudentObj) &&
        attendanceFormStudentId !== "ALL" &&
        isWeekendStudentOffDay(selectedStudentObj, effectiveAttDate);
      const selectedStudentOffDay =
        Boolean(selectedStudentObj) &&
        attendanceFormStudentId !== "ALL" &&
        !isScheduledAttendanceDay(selectedStudentObj, effectiveAttDate) &&
        !selectedStudentWeekendOff;
      const activeForBatch = approvedList.filter(
        (s) =>
          !isAttendanceLockedForStudent({ enrollments, studentId: s.id, courseId: attendanceFormCourseId || null, student: s, students }) &&
          isScheduledAttendanceDay(s, effectiveAttDate)
      );
      const weekendOffForBatchCount = approvedList.filter(
        (s) =>
          !isAttendanceLockedForStudent({ enrollments, studentId: s.id, courseId: attendanceFormCourseId || null, student: s, students }) &&
          isWeekendStudentOffDay(s, effectiveAttDate)
      ).length;
      const activeForBatchCount = activeForBatch.length;
      const batchAllLocked = attendanceFormStudentId === "ALL" && activeForBatchCount === 0 && weekendOffForBatchCount === 0;

      return (
      <form className="card admin-create-form" onSubmit={createRecord}>
        <div className="panel-heading">
          <div>
            <h2>Record attendance</h2>
            <p>Attendance is private to the student and administrators. Weekend students on Mon–Fri are marked Holiday due to Weekend.</p>
          </div>
        </div>
        <label className="form-field">
          <span>Student</span>
          <select
            name="student_id"
            required
            value={attendanceFormStudentId}
            onChange={(e) => {
              const nextId = e.target.value;
              setAttendanceFormStudentId(nextId);
              const nextStudent = students.find((s) => s.id === nextId);
              if (nextStudent && isWeekendStudentOffDay(nextStudent, effectiveAttDate)) {
                setAttendancePrefillStatus("holiday");
              }
            }}
          >
            <option value="" disabled>Select a student</option>
            <option value="ALL">
              All Active Students ({activeForBatchCount} scheduled{weekendOffForBatchCount ? ` + ${weekendOffForBatchCount} weekend holiday` : ""} for {effectiveAttDate})
            </option>
            {approvedList
              .filter(
                (student) =>
                  !isAttendanceLockedForStudent({
                    enrollments,
                    studentId: student.id,
                    courseId: attendanceFormCourseId || null,
                    student,
                    students,
                  })
              )
              .map((student) => {
                const scheduledToday = isScheduledAttendanceDay(student, effectiveAttDate);
                const weekendOffToday = isWeekendStudentOffDay(student, effectiveAttDate);
                const bLabel = getBatchScheduleLabel(student);
                return (
                  <option key={student.id} value={student.id} disabled={!scheduledToday && !weekendOffToday}>
                    {student.full_name || student.email} · {bLabel}
                    {weekendOffToday ? " (Holiday due to Weekend)" : !scheduledToday ? " (Off Day)" : ""}
                  </option>
                );
              })}
          </select>
        </label>
        <label className="form-field">
          <span>Course (optional)</span>
          <select
            name="course_id"
            value={attendanceFormCourseId}
            onChange={(e) => setAttendanceFormCourseId(e.target.value)}
          >
            <option value="">Campus-wide (All Courses)</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.code} · {course.name}</option>
            ))}
          </select>
        </label>
        {(selectedStudentLocked || selectedStudentOffDay || selectedStudentWeekendOff || batchAllLocked) && (
          <div
            className={`att-form-notice-banner ${
              selectedStudentWeekendOff
                ? "is-holiday"
                : selectedStudentOffDay
                ? "is-offday"
                : "is-locked"
            }`}
          >
            <CheckCircle2 size={15} className="shrink-0" />
            <span>
              {selectedStudentWeekendOff
                ? `${selectedStudentObj?.full_name || "This student"} is a Weekend Batch student (Sat–Sun). Mark as Holiday due to Weekend on ${effectiveAttDate}.`
                : selectedStudentOffDay
                ? `${selectedStudentObj?.full_name || "This student"} is on ${getBatchScheduleLabel(selectedStudentObj)} — no class scheduled on ${effectiveAttDate}.`
                : batchAllLocked
                ? `No active students have classes scheduled on ${effectiveAttDate} (Weekday: Mon–Sat · Weekend: Sat–Sun).`
                : "This student's class is marked as Completed. Attendance cannot be marked."}
            </span>
          </div>
        )}
        <label className="form-field">
          <span>Date</span>
          <input
            name="attendance_date"
            type="date"
            required
            value={effectiveAttDate}
            onChange={(e) => setAttendanceFormDate(e.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Status</span>
          <select
            name="status"
            defaultValue={selectedStudentWeekendOff ? "holiday" : attendancePrefillStatus || "present"}
            key={`${attendancePrefillStatus}-${selectedStudentWeekendOff ? "wknd" : "sch"}`}
          >
            {!selectedStudentWeekendOff && <option value="present">Present</option>}
            {!selectedStudentWeekendOff && <option value="late">Late</option>}
            {!selectedStudentWeekendOff && <option value="absent">Absent</option>}
            <option value="holiday">Holiday</option>
          </select>
        </label>
        <label className="form-field">
          <span>Note (optional)</span>
          <input
            name="note"
            maxLength="1000"
            key={`note-${selectedStudentWeekendOff ? "wknd" : attendancePrefillStatus}`}
            placeholder={
              selectedStudentWeekendOff
                ? "Holiday due to Weekend"
                : attendancePrefillStatus === "holiday"
                ? "e.g. Campus Holiday / Festival"
                : "e.g. Excused leave"
            }
            defaultValue={
              selectedStudentWeekendOff
                ? "Holiday due to Weekend"
                : attendancePrefillStatus === "holiday"
                ? "Campus Holiday"
                : ""
            }
          />
        </label>
        <div className="form-actions">
          <button
            className="button"
            type="button"
            onClick={() => {
              setShowForm(false);
              setAttendanceFormStudentId("");
              setAttendanceFormCourseId("");
            }}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || selectedStudentLocked || selectedStudentOffDay || batchAllLocked}>
            {busy ? "Saving…" : "Save attendance"}
          </button>
        </div>
      </form>
      );
    })()}

    {showForm && (view === "Tasks" || view === "Notes") && (() => {
      const isNotesView = view === "Notes";
      const categoryOptions = isNotesView ? NOTE_CATEGORY_OPTIONS : TASK_CATEGORY_OPTIONS;
      return (
        <form key={`create-${view}`} className="card admin-create-form" onSubmit={createRecord}>
          <div className="panel-heading">
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span className="portal-item-icon assignment" style={{ width: "34px", height: "34px", background: "#eef2ff", color: "#4f46e5" }}>
                  {isNotesView ? <FileText size={18} /> : <CheckCircle2 size={18} />}
                </span>
                <div>
                  <h2>{isNotesView ? "Create & Assign Note to Students" : "Assign Task to Students"}</h2>
                  <p>
                    {isNotesView
                      ? "Publish study notes, lecture summaries, and Google Drive links to selected students."
                      : "Assign practical tasks, coding challenges, project milestones, and homework to students separately."}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Individual Student Assignment Notice */}
          <div style={{ marginTop: "12px", padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", display: "flex", alignItems: "center", gap: "10px" }}>
            <ShieldCheck size={18} style={{ color: "#166534", flexShrink: 0 }} />
            <div style={{ fontSize: "12.5px", color: "#166534", lineHeight: 1.4 }}>
              {isNotesView ? (
                <>
                  <strong>Shared Note Card:</strong> One note and link are shared with every selected student and grouped together in the admin Notes tab.
                </>
              ) : (
                <>
                  <strong>Individual Student Assignment:</strong> Each task is assigned to each selected student separately. Students can view task instructions and mark their task as completed in their Tasks session.
                </>
              )}
            </div>
          </div>

          <div style={{ marginTop: "12px" }}>
            <label className="form-field">
              <span>Linked Course (Optional)</span>
              <select
                name="course_id"
                value={noteFormCourseId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setNoteFormCourseId(cid);
                  if (cid) {
                    const enrolled = enrollments.filter((en) => en.course_id === cid).map((en) => en.student_id);
                    const approvedEnrolled = students.filter((s) => s.is_approved && enrolled.includes(s.id)).map((s) => s.id);
                    if (approvedEnrolled.length > 0) {
                      setNoteSelectedStudentIds(approvedEnrolled);
                    }
                  }
                }}
              >
                <option value="">General / Campus-wide (All Courses)</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.code} · {course.name}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Multi-Student Checkbox Selection */}
          <div style={{ marginTop: "14px", padding: "14px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
              <span style={{ fontWeight: 750, color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px", fontSize: "13.5px" }}>
                <Users size={16} style={{ color: "#4f46e5" }} />
                <span>{isNotesView ? "Select Students to Share Note With *" : "Select Students to Assign Task To *"}</span>
              </span>
              <span className="badge blue" style={{ fontSize: "11.5px", padding: "3px 8px" }}>
                {noteSelectedStudentIds.length} student{noteSelectedStudentIds.length === 1 ? "" : "s"} selected
              </span>
            </div>

            {/* Quick Actions & Search Filter */}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px", alignItems: "center" }}>
              <input
                type="search"
                placeholder="Search student by name or email…"
                value={noteStudentSearch}
                onChange={(e) => setNoteStudentSearch(e.target.value)}
                style={{ flex: "1 1 180px", minWidth: 0, height: "32px", fontSize: "12px", padding: "0 10px", borderRadius: "6px", border: "1px solid var(--line)", background: "#fff" }}
              />
              <button
                type="button"
                className="button compact"
                style={{ fontSize: "11.5px", height: "32px" }}
                onClick={() => {
                  const allApproved = students.filter((s) => s.is_approved).map((s) => s.id);
                  setNoteSelectedStudentIds(allApproved);
                }}
              >
                <Check size={12} /> Select All ({students.filter((s) => s.is_approved).length})
              </button>
              {noteFormCourseId && (
                <button
                  type="button"
                  className="button compact"
                  style={{ fontSize: "11.5px", height: "32px" }}
                  onClick={() => {
                    const enrolled = enrollments.filter((en) => en.course_id === noteFormCourseId).map((en) => en.student_id);
                    const approvedEnrolled = students.filter((s) => s.is_approved && enrolled.includes(s.id)).map((s) => s.id);
                    setNoteSelectedStudentIds(approvedEnrolled);
                  }}
                >
                  <BookOpen size={12} /> Select Enrolled ({coursesById[noteFormCourseId]?.code})
                </button>
              )}
              {noteSelectedStudentIds.length > 0 && (
                <button
                  type="button"
                  className="button compact"
                  style={{ fontSize: "11.5px", height: "32px", color: "var(--danger)" }}
                  onClick={() => setNoteSelectedStudentIds([])}
                >
                  Clear Selection
                </button>
              )}
            </div>

            {/* Checkbox List Box */}
            <div
              style={{
                maxHeight: "220px",
                overflowY: "auto",
                border: "1px solid var(--line)",
                borderRadius: "8px",
                background: "#ffffff",
                padding: "6px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              {students
                .filter((s) => s.is_approved)
                .filter((s) => matchesStudentQuery(s, noteStudentSearch, studentCodesById[s.id]))
                .map((student) => {
                  const isChecked = noteSelectedStudentIds.includes(student.id);
                  const isEnrolled = noteFormCourseId
                    ? enrollments.some((en) => en.course_id === noteFormCourseId && en.student_id === student.id)
                    : false;

                  return (
                    <label
                      key={student.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "7px 10px",
                        borderRadius: "6px",
                        background: isChecked ? "#eef2ff" : "#ffffff",
                        border: isChecked ? "1px solid #c7d2fe" : "1px solid transparent",
                        cursor: "pointer",
                        userSelect: "none",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setNoteSelectedStudentIds((prev) => [...prev, student.id]);
                          } else {
                            setNoteSelectedStudentIds((prev) => prev.filter((id) => id !== student.id));
                          }
                        }}
                        style={{ width: "16px", height: "16px", accentColor: "#4f46e5", cursor: "pointer" }}
                      />
                      <span className="student-avatar" style={{ width: "26px", height: "26px", fontSize: "11px" }}>
                        {(student.full_name || student.email || "S").slice(0, 1).toUpperCase()}
                      </span>
                      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: "13px", color: "var(--ink)", display: "block" }}>
                            {student.full_name || student.email}
                          </strong>
                          <small style={{ fontSize: "11px", color: "var(--muted)" }}>{student.email}</small>
                        </div>
                        {isEnrolled && (
                          <span className="badge blue" style={{ fontSize: "10px", padding: "1px 6px" }}>
                            Enrolled
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              {students.filter((s) => s.is_approved).length === 0 && (
                <div style={{ padding: "16px", textAlign: "center", color: "var(--muted)", fontSize: "12px" }}>
                  No approved students found.
                </div>
              )}
            </div>
            <small className="muted" style={{ display: "block", marginTop: "6px", fontSize: "11.5px" }}>
              {isNotesView
                ? "Check each student who should receive this study note."
                : "Check each student who should receive this task assignment."}
            </small>
          </div>

          <div className="form-grid-2 grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginTop: "14px" }}>
            <label className="form-field">
              <span>{isNotesView ? "Note Title *" : "Task Title *"}</span>
              <input
                name="title"
                required
                maxLength={150}
                placeholder={isNotesView ? "e.g. Week 4 Lecture Summary, SAP ABAP Cheat Sheet" : "e.g. Implement Binary Search Tree, Week 4 Homework"}
              />
            </label>

            <label className="form-field">
              <span>{isNotesView ? "Note Category" : "Task Category"}</span>
              <select name="category" defaultValue={isNotesView ? "Class Notes" : "Task"}>
                {categoryOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
                {isNotesView && <option value="Other">Other</option>}
              </select>
            </label>
          </div>

          {!isNotesView && (
            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Due Date / Deadline (Optional)</span>
              <input name="due_at" type="datetime-local" />
            </label>
          )}

          <label className="form-field" style={{ marginTop: "12px" }}>
            <span>Google Drive Resource Link (Optional)</span>
            <input
              type="url"
              placeholder="https://drive.google.com/file/d/... or Google Drive folder"
              value={noteDriveUrl}
              onChange={(e) => setNoteDriveUrl(e.target.value)}
            />
          </label>

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>{isNotesView ? "Note Content & Study Details *" : "Task Instructions & Requirements *"}</span>
            <textarea
              name="body"
              rows={4}
              maxLength={10000}
              required
              placeholder={isNotesView
                ? "Write key concepts, study notes, reference summary, or reading points..."
                : "Explain the task objectives, requirements, submission format, or practice problem details..."}
            />
          </label>

          <div className="form-actions" style={{ marginTop: "18px" }}>
            <button className="button" type="button" onClick={() => { setShowForm(false); setNotePrefillStudentId(""); setNoteSelectedStudentIds([]); }}>Cancel</button>
            <button className="button primary" disabled={busy}>
              <Plus size={14} />
              {busy
                ? (isNotesView ? "Sharing note…" : "Assigning task…")
                : (isNotesView ? "Share Note with Selected Students" : "Assign Task to Selected Students")}
            </button>
          </div>
        </form>
      );
    })()}
    {loading ? <LoadingSkeleton variant={view === "Overview" ? "overview" : "cards"} label="Loading secure student records…" /> : view === "Overview" ? <>
      <FestivalBanner
        role="admin"
        showThemeControl={false}
        onOpenCalendar={() => onNavigate("Calendar")}
        onOpenAttendance={() => onNavigate("Attendance")}
      />
      <section className="metrics student-metrics">
        <article className="card metric-card">
          <div className="metric-top"><span>Total students</span><span className="metric-icon blue"><Users size={17} /></span></div>
          <div className="metric-value">{students.length}</div>
          <div className="metric-foot">Registered student accounts</div>
          <KpiTimestampFooter />
        </article>
        <article className="card metric-card" style={{ cursor: "pointer" }} onClick={() => onNavigate("Trainers")}>
          <div className="metric-top"><span>Trainers &amp; Faculty</span><span className="metric-icon blue"><GraduationCap size={17} /></span></div>
          <div className="metric-value">{trainers.length}</div>
          <div className="metric-foot">{trainers.filter((t) => t.is_approved).length} active instructors</div>
          <KpiTimestampFooter />
        </article>
        <article className="card metric-card">
          <div className="metric-top"><span>Active courses</span><span className="metric-icon amber"><BookOpen size={17} /></span></div>
          <div className="metric-value">{courses.length}</div>
          <div className="metric-foot">{enrollments.length} total enrollments</div>
          <KpiTimestampFooter />
        </article>
        <article className="card metric-card">
          <div className="metric-top"><span>Available DB space</span><span className="metric-icon blue"><Database size={17} /></span></div>
          <div className="metric-value" style={{ color: "var(--green)" }}>{storageStats?.db_available_pretty || "488 MB"}</div>
          <div className="metric-foot">{storageStats ? `${storageStats.db_used_pretty} used of ${storageStats.db_quota_pretty}` : "12 MB used of 500 MB"}</div>
          <KpiTimestampFooter />
        </article>
      </section>
      <section className="overview-grid">
        <article className="card panel">
          <div className="panel-heading">
            <div><h2>Recent students</h2><p>Latest registered student accounts</p></div>
            <button className="text-link" type="button" onClick={() => onNavigate("Students")}>Manage all students <ArrowRight size={13} /></button>
          </div>
          {students.slice(0, 5).map((student) => <div className="attempt-row" key={student.id}>
            <span className="admin-student">
              <span className="student-avatar">{(student.full_name || student.email).slice(0, 1).toUpperCase()}</span>
              <span><strong>{student.full_name || "Student"}</strong><small>{student.email}</small></span>
            </span>
            <div className="admin-attempt-actions" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {!student.is_approved && (
                <button
                  type="button"
                  className="button compact button-approve-accent"
                  onClick={() => approveStudent(student, true)}
                  title="Accept student and manually assign courses"
                >
                  <Check size={12} /> Accept
                </button>
              )}
              <span className={`portal-status ${student.is_approved ? "submitted" : "pending"}`}>{student.is_approved ? "Approved" : "Pending"}</span>
            </div>
          </div>)}
          {!students.length && <div className="portal-empty compact">No student accounts yet.</div>}
        </article>
        <article className="card panel">
          <div className="panel-heading">
            <div><h2>Quick actions</h2><p>Common campus administrative tasks</p></div>
          </div>
          <div style={{ display: "grid", gap: "10px", marginTop: "14px" }}>
            <button className="button" style={{ justifyContent: "flex-start" }} type="button" onClick={() => { onNavigate("Trainers"); setShowTrainerModal(true); }}>
              <GraduationCap size={14} /> Create trainer account
            </button>
            <button className="button" style={{ justifyContent: "flex-start" }} type="button" onClick={() => { onNavigate("Students"); setShowForm(true); }}>
              <Plus size={14} /> Add new student
            </button>
            <button className="button" style={{ justifyContent: "flex-start" }} type="button" onClick={() => { onNavigate("Courses"); setShowForm(true); }}>
              <BookOpen size={14} /> Create a new course
            </button>
            <button className="button" style={{ justifyContent: "flex-start" }} type="button" onClick={() => { onNavigate("Attendance"); setShowForm(true); }}>
              <Clock3 size={14} /> Record daily attendance
            </button>
            <button className="button" style={{ justifyContent: "flex-start" }} type="button" onClick={() => { onNavigate("Notes"); setShowForm(true); }}>
              <GraduationCap size={14} /> Add private student note
            </button>
          </div>
        </article>
      </section>
      {/* Live Trainer Login, Logout & Presence Summary on Admin Overview */}
      <section className="card data-panel full-panel" style={{ marginBottom: "20px" }}>
        <div className="panel-heading report-panel-header">
          <div>
            <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Clock3 size={18} style={{ color: "var(--blue)" }} /> Today&apos;s Trainer Login &amp; Attendance Status
            </h2>
            <p>Live overview of all trainers — who is currently logged in (In), logged out (Out), or on leave/week off.</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <button type="button" className="button compact" onClick={() => onNavigate("Trainers")}>
              <GraduationCap size={13} /> Manage Trainers
            </button>
            <button type="button" className="button compact primary" onClick={() => onNavigate("Reports")}>
              <BarChart3 size={13} /> Full History &amp; Export
            </button>
          </div>
        </div>

        {(() => {
          const trainerSummaries = trainers.map((tr) => ({
            trainer: tr,
            av: getTrainerAvailabilitySummary(trainerSessions, tr.id, todayDayIso, adminNowTickMs),
            loggedToday: hasLoggedInOnDate(trainerSessions, tr.id, todayDayIso),
          }));
          const inCount = trainerSummaries.filter((x) => x.av.isIn).length;
          const outCount = trainerSummaries.filter((x) => x.av.isOut).length;
          const otherCount = trainerSummaries.length - inCount - outCount;

          return (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                <span className="badge green">In (Logged In): {inCount}</span>
                <span className="badge blue">Out (Logged Out): {outCount}</span>
                <span className="badge amber">Leave / Not Logged In: {otherCount}</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Trainer</th>
                      <th>Presence / Status</th>
                      <th>Login Time (In)</th>
                      <th>Logout Time (Out)</th>
                      <th>Duration</th>
                      <th>Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trainerSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "20px" }}>
                          No trainers found.
                        </td>
                      </tr>
                    ) : (
                      trainerSummaries.map(({ trainer: tr, av, loggedToday }) => {
                        const isPunching = punchingTrainerSessionId === tr.id;
                        return (
                          <tr key={`ov-tr-${tr.id}`}>
                            <td>
                              <div className="cred-student-cell">
                                <strong>{tr.full_name || "Trainer"}</strong>
                                <small>{tr.email}</small>
                              </div>
                            </td>
                            <td>
                              <span className={`badge ${av.badge}`} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                <span className={av.isOnline ? "online-pulse-dot" : "offline-dot"} />
                                {av.inOutLabel}
                              </span>
                              {av.note ? <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>{av.note}</div> : null}
                            </td>
                            <td style={{ fontVariantNumeric: "tabular-nums" }}>{av.loginTime || "—"}</td>
                            <td style={{ fontVariantNumeric: "tabular-nums" }}>{av.logoutTime || "—"}</td>
                            <td>
                              {av.durationSec !== null ? (
                                <span className="report-duration-chip" style={{ fontVariantNumeric: "tabular-nums" }}>
                                  <Clock3 size={12} /> {formatDurationHms(av.durationSec)}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>
                              <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                                <TrainerSessionToggleButton
                                  compact
                                  isLoggedIn={Boolean(av.isIn)}
                                  isLoggedOutToday={loggedToday}
                                  isBusy={isPunching}
                                  disabled={busy}
                                  onLogin={() => handleQuickTrainerLogin(tr)}
                                  onLogout={() => handleQuickTrainerLogout(tr)}
                                  trainerLabel={tr.full_name || tr.email || "trainer"}
                                  loginTimeLabel={av.loginTime || ""}
                                />
                                <button
                                  type="button"
                                  className="button compact"
                                  disabled={busy || isPunching}
                                  onClick={() => openTrainerSessionModal(av.row, tr.id)}
                                  title="Mark Week Off / Leave or Edit"
                                >
                                  <CalendarClock size={11} /> Leave
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          );
        })()}
      </section>

      <section className="card storage-overview-card">
        <div className="panel-heading">
          <div>
            <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Database size={13} /> Cloud Database Telemetry
            </div>
            <h2>Database &amp; Storage Space</h2>
            <p>Real-time capacity, current usage, and remaining available quota.</p>
          </div>
          <div className="heading-actions admin-storage-actions">
            <span className="badge green"><i />{storageStats ? `${(100 - (storageStats.db_used_percent || 0)).toFixed(1)}% Available` : "Healthy"}</span>
            <button className="button" type="button" onClick={loadData} title="Refresh live storage metrics">
              <RefreshCw size={13} /> Refresh
            </button>
            <button
              className="button compact"
              type="button"
              style={{ background: "#fee2e2", borderColor: "#fca5a5", color: "#991b1b" }}
              onClick={handleCleanFileStorage}
              disabled={busy}
              title="Delete all student uploaded files from cloud storage to free space (keeps course materials)"
            >
              <Trash2 size={13} /> Clear Student Uploads
            </button>
          </div>
        </div>

        <div className="storage-meter-large">
          <div className="storage-meter-fill" style={{ width: `${Math.max(2, storageStats?.db_used_percent || 2.4)}%` }} />
        </div>

        <div className="storage-stats-grid">
          <div className="storage-stat-pill">
            <span>Available DB Space</span>
            <strong style={{ color: "var(--green)" }}>{storageStats?.db_available_pretty || "488 MB"}</strong>
            <small>Free space ready for data</small>
          </div>
          <div className="storage-stat-pill">
            <span>Database Used</span>
            <strong>{storageStats?.db_used_pretty || "12 MB"}</strong>
            <small>{storageStats?.db_used_percent || "2.4"}% of total quota</small>
          </div>
          <div className="storage-stat-pill">
            <span>Total DB Quota</span>
            <strong>{storageStats?.db_quota_pretty || "500 MB"}</strong>
            <small>Supabase database capacity</small>
          </div>
          <div className="storage-stat-pill">
            <span>File Attachment Storage</span>
            <strong style={{ color: (storageStats?.attached_files_count > 0 && storageStats?.file_used_bytes > 0) ? "var(--text)" : "var(--green)" }}>
              {(storageStats?.attached_files_count > 0 && storageStats?.file_used_bytes > 0)
                ? (storageStats?.file_used_pretty || "0 bytes")
                : "0 bytes"}
            </strong>
            <small>
              {storageStats?.attached_files_count > 0
                ? `${storageStats.attached_files_count} student uploads & attachments`
                : "Student uploads & attachments (0 bytes)"}
            </small>
          </div>
        </div>
      </section>

      {/* Dashboard Approved Trainer Reviews Highlight */}
      {(() => {
        const dashboardReviews = sortReviewsNewestFirst(
          trainerReviews.filter((r) => r.can_use_on_dashboard !== false)
        );
        if (dashboardReviews.length === 0) return null;
        const avgAll = (
          dashboardReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / dashboardReviews.length
        ).toFixed(1);
        const aaronTrainer =
          trainers.find((t) =>
            (t.full_name || "").toLowerCase().includes("aaron") ||
            (t.email || "").toLowerCase().includes("aaron")
          ) || { id: dashboardReviews[0]?.trainer_id || "", full_name: "Aaron", email: "" };
        const aaronStudentCount = getTrainerStudentCount({
          trainer: aaronTrainer,
          students,
          enrollments,
          trainerStudents,
          courses,
        });
        return (
          <section className="card panel" style={{ marginTop: "20px" }}>
            <div className="panel-heading">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span>Student Feedback &amp; Trainer Reviews</span>
                  <span className="badge blue" style={{ fontSize: "11px" }}>
                    <Users size={11} /> {aaronStudentCount} Student{aaronStudentCount === 1 ? "" : "s"}
                  </span>
                  <span className="badge amber" style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <StarRow rating={Math.round(Number(avgAll))} size={12} />
                    <span>{avgAll} / 5 ({dashboardReviews.length} reviews)</span>
                  </span>
                </h2>
                <p>Verified student reviews approved for display across your campus dashboard.</p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => setViewingTrainerReviews(aaronTrainer)}
                >
                  <Star size={13} style={{ color: "#f59e0b" }} /> View All ({dashboardReviews.length})
                </button>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => onNavigate("Trainers")}
                >
                  Trainers tab <ArrowRight size={13} />
                </button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: "12px" }}>
              {dashboardReviews.slice(0, 6).map((rev) => {
                const meta = formatReviewerMeta(rev);
                const revDate = getReviewTimestamp(rev);
                return (
                  <div
                    key={rev.id}
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      background: "#f8fafc",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                      <div>
                        <div className="lf-review-name-row">
                          <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{rev.student_name || "Student"}</strong>
                          <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                            <BadgeCheck size={14} />
                          </span>
                        </div>
                        {meta && <div style={{ fontSize: "11px", color: "var(--muted)" }}>{meta}</div>}
                      </div>
                      <span className="badge amber" style={{ fontSize: "11px", padding: "2px 7px", background: "#fef3c7", color: "#92400e" }}>
                        <Star size={11} fill="#f59e0b" style={{ color: "#f59e0b" }} /> {rev.rating}/5
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
                      {rev.trainer_name && (
                        <span className="badge blue" style={{ fontSize: "10px", padding: "1px 6px" }}>
                          Trainer: {rev.trainer_name}
                        </span>
                      )}
                      {rev.course_name && (
                        <span className="course-code-badge" style={{ fontSize: "10px", padding: "1px 6px" }}>
                          {rev.course_name}
                        </span>
                      )}
                    </div>
                    {rev.review_text && (
                      <p className="lf-review-text lf-review-text-clamp">
                        {rev.review_text}
                      </p>
                    )}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "6px" }}>
                      <small style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {revDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(revDate)) : ""}
                      </small>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <button
                          type="button"
                          className="quiet-icon"
                          onClick={() => openEditReviewModal(rev)}
                          title="Edit review"
                          aria-label="Edit review"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="quiet-icon danger-icon"
                          disabled={deletingReviewId === rev.id}
                          onClick={() => handleDeleteTrainerReview(rev)}
                          title="Delete review"
                          aria-label="Delete review"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}
    </> : view === "Students" ? <>
      <section className="student-admin-summary">
        <article className="card summary-card summary-card-total"><span>Total students</span><strong>{students.length}</strong></article>
        <article className="card summary-card summary-card-pending"><span>Awaiting approval</span><strong>{students.filter((student) => !student.is_approved).length}</strong></article>
        <article className="card summary-card summary-card-approved"><span>Approved access</span><strong>{students.filter((student) => student.is_approved).length}</strong></article>
      </section>
      <section className="card student-admin-directory">
        <div className="student-admin-toolbar">
          <label className="search-box"><Search size={15} /><input type="search" aria-label="Search student accounts" placeholder="Search students by ID, name, or email" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} /></label>
          <div className="form-actions" role="group" aria-label="Filter students by approval or completion status">
            {[["all", "All"], ["pending", "Pending"], ["approved", "Approved"], ["completed", "Completed"]].map(([value, label]) => {
              const count =
                value === "pending"
                  ? students.filter((student) => !student.is_approved).length
                  : value === "completed"
                  ? students.filter((student) => getStudentCompletionSummary(enrollments.filter((e) => e.student_id === student.id), student).isAllCompleted).length
                  : null;
              return (
                <button key={value} type="button" className={`button ${studentStatus === value ? "primary" : ""}`} onClick={() => setStudentStatus(value)}>
                  {label}{count !== null ? ` (${count})` : ""}
                </button>
              );
            })}
            {students.some((s) => !isStudentReviewUnlocked(s)) && (
              <button
                type="button"
                className="button compact"
                disabled={busy}
                onClick={() => toggleAllStudentsReviewPermission(filteredStudents, true)}
                style={{ background: "#dcfce7", color: "#166534", borderColor: "#86efac" }}
                title="Turn trainer rating ON for all currently listed students"
              >
                <Star size={13} fill="#f59e0b" style={{ color: "#f59e0b" }} /> All Rating ON
              </button>
            )}
            {students.some((s) => isStudentReviewUnlocked(s)) && (
              <button
                type="button"
                className="button compact"
                disabled={busy}
                onClick={() => toggleAllStudentsReviewPermission(filteredStudents, false)}
                style={{ background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" }}
                title="Turn trainer rating OFF for all currently listed students"
              >
                <Lock size={13} /> All Rating OFF
              </button>
            )}
            {students.some((s) => !isStudentResumeUnlocked(s)) && (
              <button
                type="button"
                className="button compact"
                disabled={busy}
                onClick={() => toggleAllStudentsResumePermission(filteredStudents, true)}
                style={{ background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
                title="Allow ATS Resume Builder for all currently listed students"
              >
                <FileText size={13} /> Allow Resume (All)
              </button>
            )}
            {students.some((s) => isStudentResumeUnlocked(s)) && (
              <button
                type="button"
                className="button compact"
                disabled={busy}
                onClick={() => toggleAllStudentsResumePermission(filteredStudents, false)}
                style={{ background: "#f8fafc", color: "#475569", borderColor: "#cbd5e1" }}
                title="Hide ATS Resume Builder for all currently listed students"
              >
                <Lock size={13} /> Lock Resume (All)
              </button>
            )}
          </div>
        </div>
        {(() => {
          const partitionedStudents = partitionStudentsByCompletion(
            filteredStudents,
            (s) => enrollments.filter((e) => e.student_id === s.id)
          );

          const renderAdminStudentCard = (student) => {
            const studentEnrollments = enrollments.filter((e) => e.student_id === student.id);
            const classComp = getStudentCompletionSummary(studentEnrollments, student);
            const notesCount = notesCountByStudent[student.id] || 0;

            return (
              <article className="card student-card-item" key={student.id}>
                {/* Top Profile Header */}
                <div className="student-item-top">
                  <div className="student-item-profile">
                    <span className="student-avatar" style={{ width: "42px", height: "42px", fontSize: "16px", flexShrink: 0 }}>
                      {(student.full_name || student.email).slice(0, 1).toUpperCase()}
                    </span>
                    <div className="student-item-details">
                      <div className="student-item-name-row">
                        <strong className="student-item-name">{student.full_name || "Student"}</strong>
                        <span className="cred-id-pill" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                          {formatStudentCode(student, studentCodesById[student.id])}
                        </span>
                        <span className={`portal-status ${student.is_approved ? "submitted" : "pending"}`}>
                          {student.is_approved ? "Approved" : "Pending Approval"}
                        </span>
                        {classComp.isAllCompleted && (
                          <span className="badge green" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                            <CheckCircle2 size={11} /> Classes Completed
                          </span>
                        )}
                        {classComp.isPartialCompleted && (
                          <span className="badge amber" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                            {classComp.completedCount}/{classComp.totalCount} Completed
                          </span>
                        )}
                      </div>
                      <span className="student-item-email">{student.email}</span>
                      <small className="student-item-date" style={{ marginTop: "3px" }}>
                        Joined {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(student.created_at))}
                      </small>
                    </div>
                  </div>
                </div>

                {/* Meta Information Container (Timing, Notes & Courses) */}
                <div className="student-item-meta">
                  <span
                    className="student-timing-chip"
                    style={{
                      background: getStudentBatchType(student) === "weekend" ? "#fef3c7" : "#eef2ff",
                      color: getStudentBatchType(student) === "weekend" ? "#92400e" : "#3730a3",
                      borderColor: getStudentBatchType(student) === "weekend" ? "#fde68a" : "#c7d2fe",
                    }}
                  >
                    <CalendarClock size={12} /> <strong>{getBatchScheduleLabel(student)}</strong>
                  </span>
                  <span className="student-timing-chip">
                    <Clock3 size={12} /> Class Timing: <strong>{student.timing || "Full Time (09:30 AM - 06:30 PM)"}</strong>
                  </span>

                  {(() => {
                    const assignedTrainerId = student.trainer_id || trainerStudents.find((ts) => ts.student_id === student.id)?.trainer_id;
                    const assignedTrainer = trainers.find((t) => t.id === assignedTrainerId);
                    return assignedTrainer ? (
                      <span
                        className="student-timing-chip"
                        style={{ background: "#f0fdf4", color: "#166534", borderColor: "#bbf7d0", cursor: "pointer" }}
                        onClick={() => setAssigningTrainer(assignedTrainer)}
                        title={`Assigned to trainer ${assignedTrainer.full_name || assignedTrainer.email}. Click to manage.`}
                      >
                        <GraduationCap size={12} /> Trainer: <strong>{assignedTrainer.full_name || assignedTrainer.email}</strong>
                      </span>
                    ) : (
                      <span
                        className="student-timing-chip"
                        style={{ color: "#94a3b8", borderStyle: "dashed", cursor: "pointer" }}
                        onClick={() => setEditingStudent(student)}
                        title="Click Edit Profile to assign a trainer"
                      >
                        <GraduationCap size={12} /> Trainer: <em>Unassigned</em>
                      </span>
                    );
                  })()}

                  <span
                    className="student-timing-chip"
                    style={{
                      background: notesCount > 0 ? "#eef2ff" : undefined,
                      color: notesCount > 0 ? "#4f46e5" : undefined,
                      borderColor: notesCount > 0 ? "#c7d2fe" : undefined,
                      cursor: "pointer",
                    }}
                    onClick={() => {
                      setSelectedStudentFilter(student.id);
                      onNavigate("Notes");
                    }}
                    title={`Click to view ${notesCount} note(s) specifically for ${student.full_name || student.email}`}
                  >
                    <FileText size={12} /> Notes: <strong>{notesCount}</strong>
                  </span>

                  {/* Enrolled Courses Badges */}
                  <div className="student-item-courses">
                    <span style={{ fontSize: "11px", color: "var(--muted)", fontWeight: 600 }}>Courses:</span>
                    {studentEnrollments.length > 0 ? (
                      studentEnrollments.map((e) => {
                        const c = coursesById[e.course_id];
                        return c ? (
                          <span
                            key={c.id}
                            className="course-code-badge"
                            style={{
                              fontSize: "11px",
                              background: e.is_completed ? "#dcfce7" : undefined,
                              color: e.is_completed ? "#166534" : undefined,
                              borderColor: e.is_completed ? "#86efac" : undefined,
                            }}
                            title={`${c.name}${e.is_completed ? " · Completed" : ""}`}
                          >
                            {e.is_completed ? `✓ ${c.code}` : c.code}
                          </span>
                        ) : null;
                      })
                    ) : (
                      <button
                        type="button"
                        className="button compact"
                        onClick={() => (student.is_approved ? setManagingStudentAccess(student) : setApprovingStudent(student))}
                        style={{ fontSize: "11px", padding: "2px 8px", borderStyle: "dashed", color: "#4f46e5" }}
                        title="Manually assign courses so student can access content & credentials"
                      >
                        <Plus size={11} /> Add Course
                      </button>
                    )}
                  </div>
                </div>

                {/* Structured Responsive Action Bar */}
                <div className="student-item-actions">
                  <div className="student-actions-row-primary">
                    <button
                      className="button primary compact"
                      type="button"
                      disabled={busy}
                      onClick={() => setManagingStudentAccess(student)}
                      title={`Manage course notes, tests, and permissions specifically for ${student.full_name || student.email}`}
                    >
                      <ShieldCheck size={13} />
                      <span>Permissions &amp; Notes</span>
                    </button>

                    <button
                      className="button compact"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setNotePrefillStudentId(student.id);
                        setNoteRecipientType("single");
                        onNavigate("Notes");
                        setShowForm(true);
                      }}
                      title={`Add a note or Google Drive link specifically for ${student.full_name || student.email}`}
                    >
                      <FileText size={13} />
                      <span>Add Note</span>
                    </button>

                    <button
                      className="button compact"
                      type="button"
                      disabled={busy}
                      onClick={() => setEditingStudent(student)}
                      title="Edit student profile and timing"
                    >
                      <Pencil size={13} />
                      <span>Edit Profile</span>
                    </button>
                  </div>

                  <div className="student-actions-row-secondary">
                    <button
                      className={`button compact ${student.is_approved ? "" : "button-approve-accent"}`}
                      type="button"
                      disabled={busy}
                      onClick={() => approveStudent(student, !student.is_approved)}
                      title={student.is_approved ? "Suspend student portal access" : "Accept student, assign courses manually, and get credentials"}
                    >
                      {student.is_approved ? "Suspend Access" : <><Check size={13} /> Accept &amp; Assign</>}
                    </button>

                    <button
                      className="button compact"
                      type="button"
                      disabled={busy}
                      onClick={() => copyInviteLink(student)}
                      title="Copy sign-in invite link"
                    >
                      <Link2 size={13} />
                      <span>Copy Invite</span>
                    </button>

                    <button
                      className="button compact"
                      type="button"
                      disabled={busy}
                      onClick={() => promoteToTrainer(student)}
                      title={`Promote ${student.full_name || student.email} to Trainer`}
                    >
                      <GraduationCap size={13} />
                      <span>Make Trainer</span>
                    </button>

                    {student.is_approved && (
                      <button
                        className="button compact"
                        type="button"
                        disabled={busy}
                        style={{
                          background: classComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                          color: "#166534",
                          borderColor: classComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                        }}
                        onClick={() => toggleStudentClassCompletion(student, !classComp.isAllCompleted)}
                        title={
                          classComp.isAllCompleted
                            ? "Classes marked completed. Click to mark active again."
                            : "Mark classes as completed for this student"
                        }
                      >
                        <CheckCircle2 size={13} />
                        <span>{classComp.isAllCompleted ? "Classes Completed ✓" : "Mark Classes Completed"}</span>
                      </button>
                    )}

                    {(() => {
                      const reviewUnlocked = isStudentReviewUnlocked(student);
                      return (
                        <button
                          className="button compact"
                          type="button"
                          disabled={busy}
                          style={{
                            background: reviewUnlocked ? "#dcfce7" : "#fefce8",
                            color: reviewUnlocked ? "#166534" : "#92400e",
                            borderColor: reviewUnlocked ? "#86efac" : "#fde68a",
                          }}
                          onClick={() => toggleStudentReviewPermission(student, !reviewUnlocked)}
                          title={
                            reviewUnlocked
                              ? "Trainer rating is ON for this student. Click to turn OFF anytime."
                              : "Trainer rating is OFF for this student. Click to turn ON anytime."
                          }
                        >
                          <Star size={13} fill={reviewUnlocked ? "#f59e0b" : "none"} style={{ color: "#f59e0b" }} />
                          <span>{reviewUnlocked ? "Rating: ON ✓" : "Rating: OFF"}</span>
                        </button>
                      );
                    })()}

                    {(() => {
                      const resumeUnlocked = isStudentResumeUnlocked(student);
                      return (
                        <button
                          className="button compact"
                          type="button"
                          disabled={busy || togglingResumeId === student.id}
                          style={{
                            background: resumeUnlocked ? "#dbeafe" : "#f8fafc",
                            color: resumeUnlocked ? "#1d4ed8" : "#475569",
                            borderColor: resumeUnlocked ? "#93c5fd" : "#cbd5e1",
                          }}
                          onClick={() => toggleStudentResumePermission(student, !resumeUnlocked)}
                          title={
                            resumeUnlocked
                              ? "ATS Resume Builder is visible to this student. Click to hide."
                              : "ATS Resume Builder is hidden from this student. Click to permit."
                          }
                        >
                          {resumeUnlocked ? <FileText size={13} /> : <Lock size={13} />}
                          <span>{resumeUnlocked ? "Resume: ON ✓" : "Resume: OFF"}</span>
                        </button>
                      );
                    })()}

                    <button
                      className="button compact danger-icon"
                      type="button"
                      disabled={busy}
                      onClick={() => deleteStudent(student)}
                      title="Delete student account"
                      aria-label="Delete student account"
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          };

          const groups = [
            { key: "current", title: "Current Students", tone: "blue", items: partitionedStudents.current },
            { key: "remaining", title: "Remaining Students", tone: "amber", items: partitionedStudents.remaining },
            { key: "completed", title: "Completed Students", tone: "green", items: partitionedStudents.completed },
          ].filter((g) => g.items.length > 0);

          if (!filteredStudents.length) {
            return (
              <section className="admin-work-list student-cards-grid grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                <div className="card portal-empty">
                  <Users size={22} />
                  <strong>{students.length ? "No students match this filter" : "No student accounts yet"}</strong>
                  <span>{students.length ? "Change the search or approval filter." : "Add a student to send a secure sign-in invitation."}</span>
                </div>
              </section>
            );
          }

          return (
            <div className="student-section-stack">
              {groups.map((group) => (
                <div key={group.key} className="student-section-group">
                  <div className="student-section-header">
                    <span className={`student-section-pill tone-${group.tone}`}>
                      {group.title} ({group.items.length})
                    </span>
                  </div>
                  <section className="admin-work-list student-cards-grid grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                    {group.items.map(renderAdminStudentCard)}
                  </section>
                </div>
              ))}
            </div>
          );
        })()}
      </section>
    </> : view === "Trainers" ? <>
      <section className="student-admin-summary grid grid-cols-1 sm:grid-cols-3 gap-3">
        <article className="card summary-card summary-card-total">
          <span>Total trainers</span>
          <strong>{trainers.length}</strong>
        </article>
        <article className="card summary-card summary-card-approved">
          <span>Active &amp; Approved</span>
          <strong>{trainers.filter((t) => t.is_approved).length}</strong>
        </article>
        <article className="card summary-card summary-card-pending">
          <span>Assigned Shifts</span>
          <strong>{new Set(trainers.map((t) => t.timing).filter(Boolean)).size || (trainers.length > 0 ? 1 : 0)}</strong>
        </article>
      </section>

      {/* Pre-configured Trainer Account Callout */}
      <div
        className="card trainer-seed-banner flex flex-col md:flex-row md:items-center md:justify-between gap-3 p-3.5 sm:px-5 sm:py-4 mb-4 h-fit"
        style={{
          background: "linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)",
          border: "1px solid #bfdbfe",
          borderRadius: "12px",
        }}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1 h-auto">
          <div
            className="w-10 h-10 sm:w-[42px] sm:h-[42px] rounded-[10px] bg-blue-600 text-white flex items-center justify-center shrink-0"
          >
            <GraduationCap size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="admin-reviews-filters flex items-center gap-2 flex-wrap">
              <strong className="text-[14.5px] sm:text-[15px] text-blue-950 leading-snug">Lead Trainer Account Ready</strong>
              <span className="badge green"><i />Pre-configured</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-[13px] text-blue-600 mt-1 break-words">
              <span>Email: <strong>trainer@learnforge.edu.in</strong></span>
              <span className="hidden sm:inline text-blue-300">|</span>
              <span>Password: <strong>Trainer@LearnForge2026!</strong></span>
            </div>
          </div>
        </div>
        <div className="trainer-seed-banner-actions grid grid-cols-1 sm:grid-cols-2 md:flex md:flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            className="button compact w-full md:w-auto justify-center"
            onClick={() => {
              navigator.clipboard.writeText("Email: trainer@learnforge.edu.in\nPassword: Trainer@LearnForge2026!\nURL: " + window.location.origin);
              onToast("Lead trainer credentials copied to clipboard!");
            }}
          >
            <Copy size={13} /> Copy Credentials
          </button>
          <button
            type="button"
            className="button primary compact w-full md:w-auto justify-center"
            onClick={() => setShowTrainerModal(true)}
          >
            <Plus size={13} /> Create New Trainer
          </button>
        </div>
      </div>

      <section className="card student-admin-directory">
        <div className="student-admin-toolbar admin-trainers-toolbar">
          <div className="search-box admin-toolbar-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search trainers by name, email, or timing..."
              value={trainerSearch}
              onChange={(e) => setTrainerSearch(e.target.value)}
            />
            {trainerSearch && (
              <button
                type="button"
                className="trainer-search-clear-btn"
                onClick={() => setTrainerSearch("")}
                title="Clear trainer search"
                aria-label="Clear trainer search"
              >
                <X size={12} />
              </button>
            )}
          </div>
          <div className="admin-trainers-toolbar-actions">
            <button
              type="button"
              className="button"
              onClick={() => openTrainerSessionModal(null)}
            >
              <CalendarPlus size={14} /> Mark Week Off / Leave
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => setShowTrainerModal(true)}
            >
              <Plus size={14} /> Add Trainer Account
            </button>
          </div>
        </div>

        <section className="admin-work-list student-cards-grid trainer-cards-grid">
          {trainers
            .filter((t) => {
              const q = (trainerSearch || query || "").trim().toLowerCase();
              if (!q) return true;
              return [t.full_name, t.email, t.timing].some((v) => v && v.toLowerCase().includes(q));
            })
            .map((trainer) => {
              const assignedStudentIds = new Set(
                trainerStudents.filter((ts) => ts.trainer_id === trainer.id).map((ts) => ts.student_id)
                  .concat(students.filter((s) => s.trainer_id === trainer.id).map((s) => s.id))
              );
              const assignedList = students.filter((s) => assignedStudentIds.has(s.id));

              return (
                <article className="card student-card-item trainer-card-item" key={trainer.id}>
                  {/* Top Profile Header */}
                  <div className="student-item-top trainer-card-header">
                    <div className="student-item-profile">
                      <span
                        className="student-avatar trainer-card-avatar"
                        onClick={() => setEditingTrainer(trainer)}
                        title="Click to edit trainer profile"
                      >
                        {(trainer.full_name || trainer.email).slice(0, 1).toUpperCase()}
                      </span>
                      <div className="student-item-details">
                        <div className="student-item-name-row">
                          <strong
                            className="student-item-name"
                            style={{ cursor: "pointer" }}
                            onClick={() => setEditingTrainer(trainer)}
                            title="Click to edit trainer profile"
                          >
                            {trainer.full_name || "Trainer"}
                          </strong>
                          <span className={`portal-status ${trainer.is_approved ? "submitted" : "pending"}`}>
                            {trainer.is_approved ? "Active" : "Suspended"}
                          </span>
                        </div>
                        <span className="student-item-email">{trainer.email}</span>
                        {trainer.created_at && (
                          <small className="student-item-date">
                            Joined {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(trainer.created_at))}
                          </small>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button compact admin-trainer-edit-btn"
                      onClick={() => setEditingTrainer(trainer)}
                      title="Edit trainer profile and shift timing"
                    >
                      <Pencil size={13} />
                      <span>Edit Profile</span>
                    </button>
                  </div>

                  {/* Meta Information Container */}
                  <div className="student-item-meta trainer-card-meta">
                    <span className="student-timing-chip">
                      <GraduationCap size={12} /> Role: <strong>Trainer</strong>
                    </span>
                    {trainer.timing ? (
                      <span
                        className="student-timing-chip"
                        style={{ cursor: "pointer" }}
                        onClick={() => setEditingTrainer(trainer)}
                        title="Click to edit shift timing"
                      >
                        <Clock3 size={12} /> Shift: <strong>{trainer.timing}</strong> <Pencil size={10} style={{ marginLeft: "2px", opacity: 0.6 }} />
                      </span>
                    ) : (
                      <span
                        className="student-timing-chip"
                        style={{ color: "#94a3b8", borderStyle: "dashed", cursor: "pointer" }}
                        onClick={() => setEditingTrainer(trainer)}
                        title="Click to set shift timing"
                      >
                        <Clock3 size={12} /> Shift: <em>Unassigned</em> <Pencil size={10} style={{ marginLeft: "2px", opacity: 0.6 }} />
                      </span>
                    )}
                    {(() => {
                      const totalTrainerStudents = Math.max(
                        assignedList.length,
                        getTrainerStudentCount({ trainer, students, enrollments, trainerStudents, courses })
                      );
                      const tRevs = trainerReviews.filter((r) => reviewMatchesTrainer(r, trainer));
                      const avg = tRevs.length
                        ? (tRevs.reduce((acc, r) => acc + Number(r.rating || 0), 0) / tRevs.length).toFixed(1)
                        : "0.0";
                      const trainerTodayRows = trainerSessions
                        .filter((s) => s.trainer_id === trainer.id && getSessionDayIso(s) === todayDayIso)
                        .sort((a, b) => String(b.login_at || "").localeCompare(String(a.login_at || "")));
                      const todayLatest = trainerTodayRows[0] || null;
                      const todayMeta = todayLatest ? getTrainerSessionStatusMeta(todayLatest) : null;
                      return (
                        <>
                          <span
                            className="student-timing-chip"
                            style={{ background: "#eff6ff", color: "#2563eb", borderColor: "#bfdbfe", cursor: "pointer" }}
                            onClick={() => setAssigningTrainer(trainer)}
                            title="Total students assigned / enrolled with this trainer"
                          >
                            <Users size={12} /> Students: <strong>{totalTrainerStudents}</strong>
                          </span>
                          <span
                            className="student-timing-chip"
                            style={{ background: "#fefce8", color: "#92400e", borderColor: "#fde68a", cursor: "pointer", gap: "6px" }}
                            onClick={() => setViewingTrainerReviews(trainer)}
                            title="Click to view trainer profile, rating stars, and student reviews"
                          >
                            <StarRow rating={Math.round(Number(avg))} size={12} />
                            <strong>{tRevs.length ? `${avg}★` : "0.0★"}</strong>
                            <span>({tRevs.length} review{tRevs.length === 1 ? "" : "s"})</span>
                          </span>
                          <span
                            className={`badge trainer-today-badge ${todayMeta ? todayMeta.badge : "amber"}`}
                            onClick={() => openTrainerSessionModal(todayLatest, trainer.id)}
                            title="Click to mark or update today's attendance, Week Off, or Leave"
                          >
                            <Clock3 size={11} />
                            <span>
                              Today: {todayMeta ? todayMeta.label : "Not Marked"}
                              {todayLatest?.login_at ? ` · ${formatClockTime(todayLatest.login_at)}` : ""}
                            </span>
                          </span>
                        </>
                      );
                    })()}
                  </div>

                  {/* Assigned Students Details Panel */}
                  <div className="trainer-assigned-box">
                    <div className="trainer-assigned-head">
                      <strong>
                        <Users size={13} style={{ color: "#2563eb" }} /> Assigned Students ({assignedList.length})
                      </strong>
                      <button
                        type="button"
                        className="button compact trainer-assigned-add-btn"
                        onClick={() => setAssigningTrainer(trainer)}
                      >
                        <Plus size={12} /> Assign / Edit
                      </button>
                    </div>

                    {assignedList.length > 0 ? (
                      <div className="trainer-assigned-grid">
                        {assignedList.map((s) => {
                          const reviewUnlocked = isStudentReviewUnlocked(s);
                          return (
                            <div className="trainer-assigned-student-row" key={s.id}>
                              <div className="trainer-assigned-student-info">
                                <span
                                  className="student-avatar trainer-assigned-student-avatar"
                                >
                                  {(s.full_name || s.email).slice(0, 1).toUpperCase()}
                                </span>
                                <div className="trainer-assigned-student-text">
                                  <strong>{s.full_name || "Student"}</strong>
                                  <small>{s.email}</small>
                                </div>
                              </div>
                              <button
                                type="button"
                                className={`button compact trainer-rating-pill-btn ${reviewUnlocked ? "is-on" : "is-off"}`}
                                disabled={busy}
                                onClick={() => toggleStudentReviewPermission(s, !reviewUnlocked)}
                                title={
                                  reviewUnlocked
                                    ? "Rating is ON for this student. Click to turn OFF."
                                    : "Rating is OFF for this student. Click to turn ON."
                                }
                              >
                                <Star size={11} fill={reviewUnlocked ? "#f59e0b" : "none"} style={{ color: "#f59e0b", flexShrink: 0 }} />
                                <span>{reviewUnlocked ? "Rating: ON" : "Rating: OFF"}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="trainer-assigned-empty">
                        No students assigned yet. Click "Assign / Edit" to assign students.
                      </div>
                    )}
                  </div>

                  {/* Actions Footer */}
                  <div className="trainer-card-actions">
                    <div className="trainer-card-actions-top">
                      {(() => {
                        const runningRow = trainerSessions.find(
                          (s) => s.trainer_id === trainer.id && isSessionRunning(s)
                        );
                        const loggedToday = hasLoggedInOnDate(trainerSessions, trainer.id, todayDayIso);
                        const isPunching = punchingTrainerSessionId === trainer.id;
                        return (
                          <div className="trainer-card-session-group">
                            <TrainerSessionToggleButton
                              compact
                              isLoggedIn={Boolean(runningRow)}
                              isLoggedOutToday={loggedToday}
                              isBusy={isPunching}
                              disabled={busy}
                              onLogin={() => handleQuickTrainerLogin(trainer)}
                              onLogout={() => handleQuickTrainerLogout(trainer)}
                              trainerLabel={trainer.full_name || trainer.email || "trainer"}
                              loginTimeLabel={runningRow?.login_at ? formatClockTime(runningRow.login_at) : ""}
                            />
                            <button
                              className="button compact"
                              type="button"
                              disabled={busy || isPunching}
                              onClick={() => openTrainerSessionModal(null, trainer.id)}
                              title={`Mark Week Off / Leave for ${trainer.full_name || trainer.email}`}
                            >
                              <CalendarClock size={13} />
                              <span>Week Off / Leave</span>
                            </button>
                          </div>
                        );
                      })()}

                      <div className="trainer-card-primary-group">
                        <button
                          className="button primary compact trainer-card-assign-btn"
                          type="button"
                          disabled={busy}
                          onClick={() => setAssigningTrainer(trainer)}
                          title={`Assign students to ${trainer.full_name || trainer.email}`}
                        >
                          <Users size={13} />
                          <span>Assign Students ({trainerStudents.filter((ts) => ts.trainer_id === trainer.id).length})</span>
                        </button>
                        <button
                          className="button compact"
                          type="button"
                          disabled={busy}
                          onClick={() => setViewingTrainerReviews(trainer)}
                          title="View student ratings, feedback, and manage rating permissions"
                        >
                          <Star size={13} style={{ color: "#f59e0b" }} />
                          <span>Ratings &amp; Permissions</span>
                        </button>
                        <button
                          className="button compact"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            navigator.clipboard.writeText(`Trainer Account: ${trainer.email}\nPortal URL: ${window.location.origin}`);
                            onToast(`Login details copied for ${trainer.email}`);
                          }}
                          title="Copy login info"
                        >
                          <Copy size={13} />
                          <span>Copy Info</span>
                        </button>
                      </div>
                    </div>

                    <div className="trainer-card-actions-secondary">
                      <button
                        className={`button compact ${trainer.is_approved ? "" : "button-approve-accent"}`}
                        type="button"
                        disabled={busy}
                        onClick={() => toggleTrainerStatus(trainer)}
                        title={trainer.is_approved ? "Suspend trainer account" : "Activate trainer account"}
                      >
                        {trainer.is_approved ? "Suspend" : <><Check size={13} /> Activate</>}
                      </button>

                      <button
                        className="button compact"
                        type="button"
                        disabled={busy}
                        onClick={() => demoteToStudent(trainer)}
                        title="Switch role from Trainer to Student"
                      >
                        <Users size={13} />
                        <span>Make Student</span>
                      </button>

                      <button
                        className="button compact danger-icon trainer-card-delete-btn"
                        type="button"
                        disabled={busy}
                        onClick={() => deleteTrainer(trainer)}
                        title="Delete trainer account"
                        aria-label="Delete trainer account"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

          {trainers.length === 0 && (
            <div className="card portal-empty">
              <GraduationCap size={24} />
              <strong>No trainer accounts yet</strong>
              <span>Click "Add Trainer Account" to provision a login account for an instructor.</span>
            </div>
          )}
        </section>

        {/* Daily Trainer Attendance, Login/Logout & Leaves Directory */}
        {(() => {
          const trainerMap = Object.fromEntries(trainers.map((t) => [t.id, t]));
          const orderedSessions = trainerSessions
            .map((s) => {
              const t = trainerMap[s.trainer_id];
              const meta = getTrainerSessionStatusMeta(s);
              const dayIso = getSessionDayIso(s);
              const secs = computeTrainerSessionSeconds(s);
              return {
                ...s,
                trainerName: t?.full_name || "Trainer",
                trainerEmail: t?.email || "—",
                meta,
                dayIso,
                secs,
              };
            })
            .sort((a, b) => {
              const dCmp = String(b.dayIso || "").localeCompare(String(a.dayIso || ""));
              if (dCmp !== 0) return dCmp;
              return String(b.login_at || "").localeCompare(String(a.login_at || ""));
            })
            .filter((row) => {
              if (trainerSessionTrainerFilter !== "all" && row.trainer_id !== trainerSessionTrainerFilter) return false;
              if (trainerSessionStatusFilter === "active") {
                if (!row.meta.isActive) return false;
              } else if (trainerSessionStatusFilter !== "all" && row.meta.id !== trainerSessionStatusFilter) {
                return false;
              }
              return true;
            });

          return (
            <section className="card panel" style={{ marginTop: "20px" }}>
              <div className="panel-heading report-panel-header">
                <div>
                  <h2 style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <CalendarClock size={18} style={{ color: "var(--blue)" }} />
                    <span>Trainer Daily Login, Logout &amp; Leave Logs ({orderedSessions.length})</span>
                  </h2>
                  <p>Ordered daily trainer login/logout times, active sessions, Week Off, Sick Leave, Casual Leave, and Half Day logs.</p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="button"
                    className="button compact primary"
                    onClick={() => openTrainerSessionModal(null)}
                  >
                    <CalendarPlus size={13} /> Mark Week Off / Leave
                  </button>
                  {typeof onNavigate === "function" && (
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => onNavigate("Reports")}
                    >
                      <BarChart3 size={13} /> Export in Reports
                    </button>
                  )}
                </div>
              </div>

              <div className="admin-filter-bar" style={{ marginBottom: "14px" }}>
                <select
                  className="admin-filter-select"
                  value={trainerSessionTrainerFilter}
                  onChange={(e) => setTrainerSessionTrainerFilter(e.target.value)}
                  aria-label="Filter logs by trainer"
                >
                  <option value="all">All Trainers</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name || t.email}
                    </option>
                  ))}
                </select>
                <select
                  className="admin-filter-select"
                  value={trainerSessionStatusFilter}
                  onChange={(e) => setTrainerSessionStatusFilter(e.target.value)}
                  aria-label="Filter logs by attendance status"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Now</option>
                  {TRAINER_SESSION_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Trainer</th>
                      <th>Status</th>
                      <th>Login Time</th>
                      <th>Logout Time</th>
                      <th>Duration</th>
                      <th>Note</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedSessions.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: "center", padding: "24px" }}>
                          No trainer login/logout or leave logs recorded yet for this filter.
                        </td>
                      </tr>
                    ) : (
                      orderedSessions.slice(0, 60).map((row) => (
                        <tr key={row.id}>
                          <td><strong>{formatReadableDay(row.dayIso)}</strong></td>
                          <td>
                            <div className="cred-student-cell">
                              <strong>{row.trainerName}</strong>
                              <small>{row.trainerEmail}</small>
                            </div>
                          </td>
                          <td><span className={`badge ${row.meta.badge}`}>{row.meta.label}</span></td>
                          <td>{row.login_at ? formatClockTime(row.login_at) : "—"}</td>
                          <td>
                            {row.logout_at
                              ? formatClockTime(row.logout_at)
                              : row.meta.isActive
                              ? "Still signed in"
                              : "—"}
                          </td>
                          <td>
                            {row.secs !== null ? (
                              <span className="report-duration-chip">
                                <Clock3 size={12} /> {formatDurationSeconds(row.secs)}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>{row.note || "—"}</td>
                          <td>
                            <div className="trainer-session-row-actions">
                              <button
                                type="button"
                                className="button compact trainer-row-action-btn"
                                onClick={() => openTrainerSessionModal(row)}
                                title="Edit entry"
                                aria-label="Edit entry"
                              >
                                <Pencil size={14} /> <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="button compact danger trainer-row-action-btn"
                                disabled={deletingTrainerSessionId === row.id}
                                onClick={() => handleDeleteTrainerSession(row.id)}
                                title="Delete entry"
                                aria-label="Delete entry"
                              >
                                <Trash2 size={14} /> <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })()}

        {/* All Trainer Reviews Directory */}
        {trainerReviews.length > 0 && (
          <section className="card panel" style={{ marginTop: "20px" }}>
            <div className="panel-heading">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span>Student Reviews &amp; Feedback ({trainerReviews.length})</span>
                  <span className="badge green" style={{ fontSize: "11px" }}>
                    <CheckCircle2 size={11} /> {trainerReviews.filter((r) => r.can_use_on_dashboard !== false).length} Dashboard Approved
                  </span>
                </h2>
                <p>Complete feedback records collected for trainers including degree, designation, course, and dashboard consent.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-stretch">
              {sortReviewsNewestFirst(trainerReviews).map((rev) => {
                const meta = formatReviewerMeta(rev);
                const extraPraise = getExtendedConsentFeedback(rev);
                const revDate = getReviewTimestamp(rev);
                const linkedTrainer =
                  trainers.find((t) => reviewMatchesTrainer(rev, t)) ||
                  (trainers.length === 1 ? trainers[0] : null);
                return (
                  <article
                    key={rev.id}
                    className="lf-review-card flex flex-col justify-between h-full"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="lf-review-name-row">
                            <strong style={{ fontSize: "13.5px", color: "var(--ink)" }}>{rev.student_name || "Student"}</strong>
                            <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                              <BadgeCheck size={14} />
                            </span>
                          </div>
                          {meta && <div style={{ fontSize: "11.5px", color: "var(--muted)", marginTop: "1px" }}>{meta}</div>}
                          {rev.reviewer_email && (
                            <div style={{ fontSize: "11px", color: "var(--muted)" }}>{rev.reviewer_email}</div>
                          )}
                        </div>
                        <span className="badge amber shrink-0" style={{ fontSize: "11px", padding: "2px 7px", background: "#fef3c7", color: "#92400e" }}>
                          <Star size={11} fill="#f59e0b" style={{ color: "#f59e0b" }} /> {rev.rating}/5
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        <span className="badge blue" style={{ fontSize: "10px", padding: "1px 6px" }}>
                          Trainer: {linkedTrainer?.full_name || rev.trainer_name || "Instructor"}
                        </span>
                        {rev.course_name && (
                          <span className="course-code-badge" style={{ fontSize: "10px", padding: "1px 6px" }}>
                            {rev.course_name}
                          </span>
                        )}
                        {rev.can_use_on_dashboard !== false && (
                          <span className="badge green" style={{ fontSize: "10px", padding: "1px 6px" }}>
                            Dashboard: {rev.dashboard_consent && rev.dashboard_consent.length <= 24 ? rev.dashboard_consent : "Yes"}
                          </span>
                        )}
                      </div>

                      {rev.review_text && (
                        <p className="lf-review-text">
                          {rev.review_text}
                        </p>
                      )}
                      {extraPraise && (
                        <p className="lf-review-extra">
                          &ldquo;{extraPraise}&rdquo;
                        </p>
                      )}
                    </div>

                    <div
                      className="mt-auto pt-2.5 flex flex-wrap items-center justify-between gap-2"
                      style={{ borderTop: "1px solid var(--line)" }}
                    >
                      <small style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {revDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(revDate)) : ""}
                      </small>
                      <div className="admin-review-card-actions flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-end">
                        {linkedTrainer && (
                          <button
                            type="button"
                            className="button compact"
                            style={{ padding: "3px 9px", minHeight: "28px", fontSize: "11px", background: "#eef2ff", color: "#4338ca", borderColor: "#c7d2fe" }}
                            onClick={() => setViewingTrainerReviews(linkedTrainer)}
                          >
                            <Eye size={11} /> Open Profile
                          </button>
                        )}
                        <button
                          type="button"
                          className="button compact"
                          style={{ padding: "3px 9px", minHeight: "28px", fontSize: "11px" }}
                          onClick={() => openEditReviewModal(rev)}
                        >
                          <Pencil size={11} /> Edit
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          disabled={deletingReviewId === rev.id}
                          style={{ padding: "3px 9px", minHeight: "28px", fontSize: "11px", background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" }}
                          onClick={() => handleDeleteTrainerReview(rev)}
                        >
                          <Trash2 size={11} /> {deletingReviewId === rev.id ? "..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </section>
    </> : view === "Reviews" ? (() => {
      const searchLower = query.trim().toLowerCase();
      const filteredReviews = sortReviewsNewestFirst(trainerReviews).filter((rev) => {
        if (reviewStatusFilter === "approved" && rev.can_use_on_dashboard === false) return false;
        if (reviewStatusFilter === "hidden" && rev.can_use_on_dashboard !== false) return false;
        if (reviewTrainerFilter !== "all") {
          const selectedT = trainers.find((t) => t.id === reviewTrainerFilter);
          if (selectedT) {
            if (!reviewMatchesTrainer(rev, selectedT)) return false;
          } else if ((rev.trainer_name || "").trim().toLowerCase() !== reviewTrainerFilter.toLowerCase()) {
            return false;
          }
        }
        if (!searchLower) return true;
        return `${rev.student_name || ""} ${rev.designation || ""} ${rev.degree || ""} ${rev.course_name || ""} ${rev.trainer_name || ""} ${rev.review_text || ""} ${rev.reviewer_email || ""}`
          .toLowerCase()
          .includes(searchLower);
      });
      const avgRating = trainerReviews.length
        ? (trainerReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / trainerReviews.length).toFixed(1)
        : "0.0";
      const approvedCount = trainerReviews.filter((r) => r.can_use_on_dashboard !== false).length;
      const trainerNamesInReviews = Array.from(
        new Set([
          ...trainers.map((t) => t.full_name).filter(Boolean),
          ...trainerReviews.map((r) => r.trainer_name).filter(Boolean),
        ])
      );

      const accessQueryLower = ratingAccessSearch.trim().toLowerCase();
      const accessStudents = students.filter((s) => {
        const isUnlocked = isStudentReviewUnlocked(s);
        if (ratingAccessFilter === "on" && !isUnlocked) return false;
        if (ratingAccessFilter === "off" && isUnlocked) return false;
        return matchesStudentQuery(s, accessQueryLower, studentCodesById[s.id]);
      });
      const totalUnlockedCount = students.filter((s) => isStudentReviewUnlocked(s)).length;

      return <>
        <section className="student-admin-summary course-admin-summary grid grid-cols-2 lg:grid-cols-4 gap-3">
          <article className="card summary-card summary-card-total">
            <span>Total reviews</span>
            <strong>{trainerReviews.length}</strong>
          </article>
          <article className="card summary-card summary-card-approved">
            <span>Average rating</span>
            <strong>{avgRating} / 5</strong>
          </article>
          <article className="card summary-card summary-card-courses">
            <span>Dashboard showcase</span>
            <strong>{approvedCount}</strong>
          </article>
          <article className="card summary-card summary-card-pending">
            <span>Rating ON (Students)</span>
            <strong>{totalUnlockedCount} / {students.length}</strong>
          </article>
        </section>

        <section className="card panel" style={{ marginBottom: "18px" }}>
          <div className="panel-heading" style={{ flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
            <div>
              <h2>Student Rating Control (Turn ON / OFF Anytime)</h2>
              <p>Enable or disable trainer rating access for individual students or all students at any time (even before or after class completion).</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="button primary compact"
                disabled={busy || totalUnlockedCount === students.length}
                onClick={() => toggleAllStudentsReviewPermission(accessQueryLower ? accessStudents : students, true)}
              >
                <Star size={13} fill="#fde68a" style={{ color: "#fde68a" }} /> Turn All ON
              </button>
              <button
                type="button"
                className="button compact"
                disabled={busy || totalUnlockedCount === 0}
                onClick={() => toggleAllStudentsReviewPermission(accessQueryLower ? accessStudents : students, false)}
                style={{ background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" }}
              >
                <Lock size={13} /> Turn All OFF
              </button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
            <label className="search-box" style={{ flex: "1 1 240px", maxWidth: "360px" }}>
              <Search size={14} />
              <input
                type="search"
                aria-label="Search students to toggle rating permission"
                placeholder="Search student name or email..."
                value={ratingAccessSearch}
                onChange={(e) => setRatingAccessSearch(e.target.value)}
              />
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              {[["all", `All (${students.length})`], ["on", `Rating ON (${totalUnlockedCount})`], ["off", `Rating OFF (${students.length - totalUnlockedCount})`]].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`button compact ${ratingAccessFilter === val ? "primary" : ""}`}
                  onClick={() => setRatingAccessFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {accessStudents.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[320px] overflow-y-auto pr-0.5">
              {accessStudents.map((s) => {
                const isOn = isStudentReviewUnlocked(s);
                const sEnrs = enrollments.filter((e) => e.student_id === s.id);
                const comp = getStudentCompletionSummary(sEnrs, s);
                const hasRated = trainerReviews.some((r) => r.student_id === s.id);
                const isSavingStudent = busy && (togglingReviewId === s.id || togglingReviewId === "all");

                return (
                  <div
                    key={s.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      background: isOn ? "#f0fdf4" : "#f8fafc",
                      border: `1px solid ${isOn ? "#bbf7d0" : "var(--line)"}`,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: "13px", color: "var(--ink)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.full_name || "Student"}
                      </strong>
                      <small style={{ fontSize: "11px", color: "var(--muted)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.email}
                      </small>
                      <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "4px" }}>
                        {comp.isAllCompleted && (
                          <span className="badge green" style={{ fontSize: "10px", padding: "1px 6px" }}>Completed</span>
                        )}
                        {hasRated && (
                          <span className="badge blue" style={{ fontSize: "10px", padding: "1px 6px" }}>Rated ✓</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button compact"
                      disabled={isSavingStudent}
                      onClick={() => toggleStudentReviewPermission(s, !isOn)}
                      style={{
                        flexShrink: 0,
                        minWidth: "92px",
                        background: isOn ? "#dcfce7" : "#fefce8",
                        color: isOn ? "#166534" : "#92400e",
                        borderColor: isOn ? "#86efac" : "#fde68a",
                      }}
                      title={isOn ? "Rating is currently ON. Click to turn OFF." : "Rating is currently OFF. Click to turn ON."}
                    >
                      {isOn ? <Star size={12} fill="#f59e0b" style={{ color: "#f59e0b" }} /> : <Lock size={12} />}
                      <span>{isOn ? "Rating: ON" : "Rating: OFF"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty" style={{ padding: "20px" }}>
              <span>No students match the selected filter.</span>
            </div>
          )}
        </section>

        <section className="card panel">
          <div className="panel-heading" style={{ flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
            <div>
              <h2>All Student Reviews &amp; Ratings ({filteredReviews.length})</h2>
              <p>Edit student name, designation, rating, or feedback anytime, toggle dashboard visibility, or remove reviews.</p>
            </div>
            <div className="admin-reviews-filters" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <select
                className="input-select"
                value={reviewTrainerFilter}
                onChange={(e) => setReviewTrainerFilter(e.target.value)}
                aria-label="Filter reviews by trainer"
                style={{ fontSize: "12.5px", padding: "6px 10px", borderRadius: "8px" }}
              >
                <option value="all">All Trainers</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
              {[["all", "All"], ["approved", "Dashboard On"], ["hidden", "Hidden"]].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`button compact ${reviewStatusFilter === val ? "primary" : ""}`}
                  onClick={() => setReviewStatusFilter(val)}
                >
                  {label}
                </button>
              ))}
              <button type="button" className="button primary compact" onClick={openAddReviewModal}>
                <Plus size={13} /> Add Review
              </button>
              <button type="button" className="button compact" onClick={() => onNavigate("Trainers")}>
                <GraduationCap size={13} /> Trainer Permissions
              </button>
            </div>
          </div>

          {filteredReviews.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
              {filteredReviews.map((rev) => {
                const meta = formatReviewerMeta(rev);
                const extraPraise = getExtendedConsentFeedback(rev);
                const revDate = getReviewTimestamp(rev);
                const linkedTrainer = trainers.find((t) => reviewMatchesTrainer(rev, t));
                const isDashboardApproved = rev.can_use_on_dashboard !== false;

                return (
                  <article
                    key={rev.id}
                    className="lf-review-card lf-review-card-spacious"
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="lf-review-name-row">
                            <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                              {rev.student_name || "Student"}
                            </strong>
                            <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                              <BadgeCheck size={15} />
                            </span>
                          </div>
                          {meta && <div style={{ fontSize: "11.5px", color: "var(--muted)", marginTop: "2px" }}>{meta}</div>}
                          {rev.reviewer_email && (
                            <div style={{ fontSize: "11px", color: "var(--muted)" }}>{rev.reviewer_email}</div>
                          )}
                        </div>
                        <span className="badge amber" style={{ fontSize: "11.5px", padding: "3px 8px", background: "#fef3c7", color: "#92400e", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <Star size={11} fill="#f59e0b" style={{ color: "#f59e0b" }} /> {rev.rating}/5
                        </span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "8px" }}>
                        <span className="badge blue" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                          Trainer: {linkedTrainer?.full_name || rev.trainer_name || "Instructor"}
                        </span>
                        {rev.course_name && (
                          <span className="course-code-badge" style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                            {rev.course_name}
                          </span>
                        )}
                        <span className={`badge ${isDashboardApproved ? "green" : "gray"}`} style={{ fontSize: "10.5px", padding: "2px 7px" }}>
                          {isDashboardApproved ? "Dashboard Approved" : "Hidden"}
                        </span>
                      </div>

                      {rev.review_text && (
                        <p className="lf-review-text">
                          {rev.review_text}
                        </p>
                      )}
                      {extraPraise && (
                        <p className="lf-review-extra">
                          &ldquo;{extraPraise}&rdquo;
                        </p>
                      )}
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", paddingTop: "10px", borderTop: "1px solid var(--line)" }}>
                      <small style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {revDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(revDate)) : ""}
                      </small>
                      <div className="admin-review-card-actions" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="button compact"
                          onClick={() => openEditReviewModal(rev)}
                          title="Edit this review"
                        >
                          <Pencil size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          onClick={() =>
                            handleUpdateTrainerReview(
                              rev,
                              {
                                studentName: rev.student_name || "Student",
                                designation: rev.designation || "",
                                degree: rev.degree || "",
                                courseName: rev.course_name || "",
                                trainerId: rev.trainer_id || "",
                                trainerName: rev.trainer_name || "",
                                rating: Number(rev.rating) || 5,
                                reviewText: rev.review_text || "",
                                canUseOnDashboard: !isDashboardApproved,
                              },
                              { skipRequiredMeta: true }
                            ).catch((err) => setError(err.message))
                          }
                          title={isDashboardApproved ? "Hide from dashboard highlight" : "Approve for dashboard highlight"}
                        >
                          <Eye size={12} /> {isDashboardApproved ? "Hide" : "Approve"}
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          disabled={deletingReviewId === rev.id}
                          style={{ background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" }}
                          onClick={() => handleDeleteTrainerReview(rev)}
                          title="Delete this review"
                        >
                          <Trash2 size={12} /> {deletingReviewId === rev.id ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="portal-empty">
              <Star size={24} />
              <strong>No matching reviews</strong>
              <span>Student reviews and feedback appear here once submitted or when filters are cleared.</span>
            </div>
          )}
        </section>
      </>;
    })() : view === "Courses" ? <>
      <section className="student-admin-summary course-admin-summary grid grid-cols-2 lg:grid-cols-4 gap-3">
        <article className="card summary-card summary-card-courses p-3.5 sm:p-4">
          <span>Total courses</span>
          <strong>{courses.length}</strong>
        </article>
        <article className="card summary-card summary-card-enrollments p-3.5 sm:p-4">
          <span>Active enrollments</span>
          <strong>{enrollments.length}</strong>
        </article>
        <article className="card summary-card summary-card-size p-3.5 sm:p-4">
          <span>Avg class size</span>
          <strong>{courses.length ? (enrollments.length / courses.length).toFixed(1) : 0}</strong>
        </article>
        <article className="card summary-card summary-card-depts p-3.5 sm:p-4">
          <span>Departments</span>
          <strong>{new Set(courses.map((c) => c.department).filter(Boolean)).size || (courses.length > 0 ? 1 : 0)}</strong>
        </article>
      </section>

      {/* Course Session Tabs */}
      <div className="course-session-tabs">
        <button
          type="button"
          className={`course-session-tab ${courseSessionFilter === "all" ? "active" : ""}`}
          onClick={() => setCourseSessionFilter("all")}
        >
          All Programs ({filteredCourses.length})
        </button>
        <button
          type="button"
          className={`course-session-tab ${courseSessionFilter === "it" ? "active" : ""}`}
          onClick={() => setCourseSessionFilter("it")}
        >
          🖥️ IT Courses Session ({itCourses.length})
        </button>
        <button
          type="button"
          className={`course-session-tab ${courseSessionFilter === "sap" ? "active" : ""}`}
          onClick={() => setCourseSessionFilter("sap")}
        >
          💼 SAP Courses Session ({sapCourses.length})
        </button>
        <button
          type="button"
          className={`course-session-tab ${courseSessionFilter === "intern" ? "active" : ""}`}
          onClick={() => setCourseSessionFilter("intern")}
        >
          🎓 Internship Session ({internCourses.length})
        </button>
      </div>

      <div className="course-sessions-container">
        {/* IT Courses Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "it") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>🖥️ IT &amp; Software Engineering Programs</span>
                <span className="course-session-pill">{itCourses.length} Courses</span>
              </div>
            </div>
            {itCourses.length > 0 ? (
              <section className="courses-grid">
                {itCourses.map(renderCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No IT courses currently in this list.
              </p>
            )}
          </div>
        )}

        {/* SAP Courses Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "sap") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>💼 SAP Enterprise Modules &amp; ERP Programs</span>
                <span className="course-session-pill sap">{sapCourses.length} Courses</span>
              </div>
            </div>
            {sapCourses.length > 0 ? (
              <section className="courses-grid">
                {sapCourses.map(renderCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No SAP courses currently in this list.
              </p>
            )}
          </div>
        )}

        {/* Internship Session */}
        {(courseSessionFilter === "all" || courseSessionFilter === "intern") && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>🎓 Internship &amp; Industrial Training Programs</span>
                <span className="course-session-pill intern">{internCourses.length} Internships</span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => onNavigate("Internships")}
                  style={{ fontSize: "12.5px" }}
                >
                  Open Full Internship Hub <ArrowRight size={13} />
                </button>
              )}
            </div>
            {internCourses.length > 0 ? (
              <section className="courses-grid">
                {internCourses.map(renderCourseCard)}
              </section>
            ) : (
              <p style={{ color: "var(--muted)", fontStyle: "italic", padding: "8px 0" }}>
                No internship programs yet. Use the Internships tab or set Department to "Internship" to add one.
              </p>
            )}
          </div>
        )}

        {/* Other Courses if any */}
        {otherCourses.length > 0 && courseSessionFilter === "all" && (
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>General &amp; Additional Courses</span>
                <span className="course-session-pill">{otherCourses.length} Courses</span>
              </div>
            </div>
            <section className="courses-grid">
              {otherCourses.map(renderCourseCard)}
            </section>
          </div>
        )}

        {!filteredCourses.length && (
          <div className="card portal-empty">
            <BookOpen size={22} />
            <strong>No courses found</strong>
            <span>Create a course using the button above or clear search filters.</span>
          </div>
        )}
      </div>
    </> : view === "Internships" ? (() => {
      const internCourseIdSet = new Set(internCourses.map((c) => c.id));
      const allInternCourseIdSet = new Set(courses.filter((c) => isInternshipCourse(c)).map((c) => c.id));
      const internEnrollments = enrollments.filter((e) => allInternCourseIdSet.has(e.course_id));
      const enrolledInternIds = new Set(internEnrollments.map((e) => e.student_id));
      const enrolledInterns = students.filter((s) => {
        if (!enrolledInternIds.has(s.id)) return false;
        return matchesStudentQuery(s, query, studentCodesById[s.id], [s.timing || ""]);
      });
      const mentorNames = new Set(
        courses
          .filter((c) => allInternCourseIdSet.has(c.id) && (c.instructor || c.trainer_id))
          .map((c) => c.trainer_id || c.instructor)
      );
      const internTasks = allStudentNotes.filter((n) => (allInternCourseIdSet.has(n.course_id) || enrolledInternIds.has(n.student_id)) && isTaskRecord(n));
      const internAssignIds = new Set(internAssignments.filter((a) => allInternCourseIdSet.has(a.course_id)).map((a) => a.id));
      const internSubsCount = internSubmissions.filter((s) => internAssignIds.has(s.assignment_id) || enrolledInternIds.has(s.student_id)).length;

      return (
        <div className="admin-internships-view">
          <section className="student-admin-summary course-admin-summary" style={{ marginBottom: "20px" }}>
            <article className="card summary-card summary-card-courses">
              <span>Internship Programs</span>
              <strong>{courses.filter((c) => isInternshipCourse(c)).length}</strong>
            </article>
            <article className="card summary-card summary-card-enrollments">
              <span>Active Interns</span>
              <strong>{enrolledInternIds.size}</strong>
            </article>
            <article className="card summary-card summary-card-size">
              <span>Assigned Mentors</span>
              <strong>{mentorNames.size}</strong>
            </article>
            <article className="card summary-card summary-card-depts">
              <span>Tasks &amp; Submissions</span>
              <strong>{internTasks.length + internSubsCount}</strong>
            </article>
          </section>

          {/* Quick Operations Bar */}
          <div className="card admin-intern-ops-bar" style={{ padding: "14px 16px", marginBottom: "20px", display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: "13px", color: "var(--muted)", flex: "1 1 280px", minWidth: 0 }}>
              <strong style={{ color: "var(--ink)" }}>All Internship Features Enabled:</strong> Create tracks, enroll interns, upload syllabi, assign daily tasks, track attendance, review submissions, and manage trainer ratings.
            </div>
            <div className="admin-intern-ops-actions" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {onNavigate && (
                <>
                  <button type="button" className="button compact" onClick={() => onNavigate("Tasks")}>
                    <CheckCircle2 size={13} /> Tasks ({internTasks.length})
                  </button>
                  <button type="button" className="button compact" onClick={() => onNavigate("Assignments")}>
                    <FileSpreadsheet size={13} /> Assignments &amp; Submissions
                  </button>
                  <button type="button" className="button compact" onClick={() => onNavigate("Attendance")}>
                    <Clock3 size={13} /> Attendance Calendar
                  </button>
                  <button type="button" className="button compact" onClick={() => onNavigate("Syllabus")}>
                    <FileText size={13} /> Syllabus
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Internship Programs Grid */}
          <div className="course-session-block" style={{ marginBottom: "26px" }}>
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>🎓 Internship Programs &amp; Tracks</span>
                <span className="course-session-pill intern">{internCourses.length} Programs</span>
              </div>
              <button
                type="button"
                className="button primary compact"
                onClick={() => {
                  setNewCourseDepartment("Internship");
                  setShowForm(true);
                }}
              >
                <Plus size={13} /> Add Internship
              </button>
            </div>

            {internCourses.length > 0 ? (
              <section className="courses-grid">
                {internCourses.map((course) => (
                  <div key={course.id} style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {renderCourseCard(course)}
                    <div className="card intern-card-quick-bar flex flex-wrap items-center justify-between gap-1.5 px-3 py-2">
                      <button
                        type="button"
                        className="button compact"
                        style={{ fontSize: "11.5px" }}
                        onClick={() => setEditingCourse(course)}
                      >
                        <Users size={12} /> Manage Interns ({enrollments.filter((e) => e.course_id === course.id).length})
                      </button>
                      <button
                        type="button"
                        className="button compact"
                        style={{ fontSize: "11.5px" }}
                        onClick={() => {
                          setSyllabusCourseId(course.id);
                          setSyllabusTitle(`${course.name} - Internship Roadmap & Syllabus`);
                          setSyllabusDescription("");
                          setSyllabusDriveUrl("");
                          setSyllabusFile(null);
                          setShowUploadSyllabusModal(true);
                        }}
                      >
                        <Upload size={12} /> Upload Syllabus
                      </button>
                      {onNavigate && (
                        <button
                          type="button"
                          className="button compact"
                          style={{ fontSize: "11.5px" }}
                          onClick={() => onNavigate("Tasks")}
                        >
                          <Plus size={12} /> Assign Task
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            ) : (
              <div className="card portal-empty">
                <Briefcase size={24} />
                <strong>No internship programs yet</strong>
                <span>Click &ldquo;Add Internship&rdquo; above to create an internship batch, assign a mentor, and enroll interns.</span>
              </div>
            )}
          </div>

          {/* Enrolled Interns Directory & Actions */}
          <div className="course-session-block">
            <div className="course-session-heading">
              <div className="course-session-title">
                <span>👥 Enrolled Interns &amp; Progress ({enrolledInterns.length})</span>
                <span className="course-session-pill">{enrolledInterns.length} Interns</span>
              </div>
            </div>

            {enrolledInterns.length > 0 ? (
              <section className="admin-work-list student-cards-grid grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                {enrolledInterns.map((intern) => {
                  const myInternEnrollments = internEnrollments.filter((e) => e.student_id === intern.id);
                  const internComp = getStudentCompletionSummary(myInternEnrollments);
                  const myInternCourses = myInternEnrollments
                    .map((e) => coursesById[e.course_id])
                    .filter(Boolean);
                  const myAtt = internAttendance.filter(
                    (a) => a.student_id === intern.id && (!a.course_id || internCourseIdSet.has(a.course_id))
                  );
                  const pres = myAtt.filter((a) => normalizeAttendanceStatus(a) === "present").length;
                  const late = myAtt.filter((a) => normalizeAttendanceStatus(a) === "late").length;
                  const abs = myAtt.filter((a) => normalizeAttendanceStatus(a) === "absent").length;
                  const working = pres + late + abs;
                  const attRate = working > 0 ? Math.round(((pres + late * 0.5) / working) * 100) : 100;
                  const myTasks = allStudentNotes.filter((n) => n.student_id === intern.id);
                  const myDoneTasks = myTasks.filter((n) => n.status === "completed").length;
                  const mySubs = internSubmissions.filter((s) => s.student_id === intern.id);
                  const reviewUnlocked = isStudentReviewUnlocked(intern);
                  const assignedMentor =
                    trainers.find((t) => t.id === intern.trainer_id) ||
                    trainers.find((t) => myInternCourses.some((c) => c.trainer_id === t.id));

                  return (
                    <article className="card student-card-item" key={intern.id}>
                      <div className="student-item-top">
                        <div className="student-item-profile">
                          <span className="student-avatar" style={{ width: "42px", height: "42px", fontSize: "15px", flexShrink: 0 }}>
                            {(intern.full_name || intern.email || "IN").slice(0, 1).toUpperCase()}
                          </span>
                          <div className="student-item-details">
                            <div className="student-item-name-row">
                              <strong className="student-item-name">{intern.full_name || "Intern"}</strong>
                              <span className="badge green" style={{ fontSize: "10.5px" }}>Intern</span>
                              {internComp.isAllCompleted && (
                                <span className="badge green" style={{ fontSize: "10.5px" }}>
                                  <CheckCircle2 size={10} /> Completed
                                </span>
                              )}
                            </div>
                            <span className="student-item-email">{intern.email}</span>
                          </div>
                        </div>
                      </div>

                      <div className="student-item-meta">
                        <span className="student-timing-chip">
                          <Clock3 size={12} /> {intern.timing || "Standard"}
                        </span>
                        {assignedMentor && (
                          <span className="student-timing-chip" style={{ background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}>
                            <GraduationCap size={12} /> Mentor: <strong>{assignedMentor.full_name || assignedMentor.email}</strong>
                          </span>
                        )}
                        <span className="student-timing-chip">
                          Attendance: <strong>{attRate}%</strong> ({myAtt.length})
                        </span>
                        <span className="student-timing-chip">
                          Tasks: <strong>{myDoneTasks}/{myTasks.length}</strong>
                        </span>
                        <span className="student-timing-chip">
                          Submissions: <strong>{mySubs.length}</strong>
                        </span>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" }}>
                        {myInternCourses.map((c) => (
                          <span key={c.id} className="course-code-badge" style={{ fontSize: "11px" }}>
                            <Briefcase size={10} /> {c.code} · {c.name}
                          </span>
                        ))}
                      </div>

                      <div className="student-item-actions">
                        <div className="student-actions-row-primary">
                          <button
                            type="button"
                            className="button primary compact"
                            onClick={() => setManagingStudentAccess(intern)}
                          >
                            <ShieldCheck size={13} /> Manage Access &amp; Completion
                          </button>
                          <button
                            type="button"
                            className="button compact"
                            style={{
                              background: internComp.isAllCompleted ? "#dcfce7" : "#ecfdf5",
                              color: "#166534",
                              borderColor: internComp.isAllCompleted ? "#86efac" : "#a7f3d0",
                            }}
                            disabled={busy}
                            onClick={() => toggleStudentClassCompletion(
                              intern,
                              !internComp.isAllCompleted,
                              null,
                              myInternCourses.map((c) => c.id)
                            )}
                          >
                            <CheckCircle2 size={13} />
                            <span>{internComp.isAllCompleted ? "Completed ✓" : "Mark Completed"}</span>
                          </button>
                          <button
                            type="button"
                            className="button compact"
                            style={{
                              background: reviewUnlocked ? "#dcfce7" : "#fefce8",
                              color: reviewUnlocked ? "#166534" : "#92400e",
                              borderColor: reviewUnlocked ? "#86efac" : "#fde68a",
                            }}
                            disabled={busy}
                            onClick={() => toggleStudentReviewPermission(intern, !reviewUnlocked)}
                          >
                            <Star size={13} fill={reviewUnlocked ? "#f59e0b" : "none"} style={{ color: "#f59e0b" }} />
                            <span>{reviewUnlocked ? "Rating: ON ✓" : "Rating: OFF"}</span>
                          </button>
                          <button
                            type="button"
                            className="button compact"
                            onClick={() => setEditingStudent(intern)}
                          >
                            <Pencil size={13} /> Edit
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            ) : (
              <div className="card portal-empty">
                <Users size={22} />
                <strong>No interns enrolled yet</strong>
                <span>Click &ldquo;Manage Interns&rdquo; on an internship card above to enroll approved students.</span>
              </div>
            )}
          </div>
        </div>
      );
    })() : view === "Syllabus" ? (
      renderSyllabusView()
    ) : view === "Attendance" ? (
      <AttendanceCalendar
        records={records}
        students={students}
        courses={courses}
        enrollments={enrollments}
        isAdmin={true}
        onToast={onToast}
        onEditRecord={(record) => setEditingRecord(record)}
        onDeleteRecord={(record) => deleteRecord(record)}
        onAddRecord={(selectedDate, defaultStatus = "present", prefillStudent = "", prefillCourse = "") => {
          setAttendancePrefillDate(selectedDate);
          setAttendanceFormDate(selectedDate || new Date().toISOString().slice(0, 10));
          setAttendancePrefillStatus(defaultStatus);
          setAttendanceFormStudentId(defaultStatus === "holiday" ? "ALL" : (prefillStudent || ""));
          setAttendanceFormCourseId(prefillCourse || "");
          setShowForm(true);
        }}
      />
    ) : (() => {
      const isNotesView = view === "Notes";
      const sessionRecords = records.filter((r) => (isNotesView ? isNoteRecord(r) : isTaskRecord(r)));
      const visibleSessionRecords = sessionRecords.filter((record) => {
        if (selectedStudentFilter !== "all" && record.student_id !== selectedStudentFilter) {
          return false;
        }
        if (!isNotesView) {
          if (noteFilter === "assigned" && record.status === "completed") return false;
          if (noteFilter === "completed" && record.status !== "completed") return false;
        }
        const student = studentsById[record.student_id];
        const course = coursesById[record.course_id];
        if (!query.trim()) return true;
        const extra = [record.title, record.body, record.category || "", course?.name || "", course?.code || ""];
        return student
          ? matchesStudentQuery(student, query, studentCodesById[student.id], extra)
          : extra.join(" ").toLowerCase().includes(query.trim().toLowerCase());
      });
      const visibleSessionGroups = isNotesView
        ? groupTaskRecords(visibleSessionRecords)
        : visibleSessionRecords.map((record) => ({
            primary: record,
            items: [record],
            ids: [record.id],
            studentIds: [record.student_id],
          }));
      const displayedSessionGroups = filterItemsByCourseSelection(
        visibleSessionGroups,
        notesTasksCourseId,
        (g) => g.primary?.course_id || null
      );
      const sessionCardCount = isNotesView ? groupTaskRecords(sessionRecords).length : sessionRecords.length;

      return (
      <div className="admin-notes-section">
        <CourseDrilldownShell
          moduleKey={isNotesView ? "notes" : "tasks"}
          courses={courses}
          items={visibleSessionGroups}
          getCourseId={(g) => g.primary?.course_id || null}
          getItemDone={isNotesView ? null : (g) => g.allCompleted || g.primary?.status === "completed"}
          selectedCourseId={notesTasksCourseId}
          onSelectCourse={setNotesTasksCourseId}
          searchQuery={query}
          onLinkUnlinkedToCourse={async (targetCourseId, unlinkedGroups) => {
            const ids = Array.from(
              new Set(
                (unlinkedGroups || [])
                  .flatMap((g) => (g.items?.length ? g.items.map((item) => item.id) : g.primary?.id ? [g.primary.id] : []))
                  .filter(Boolean)
              )
            );
            if (!ids.length) return;
            const { error: linkErr } = await supabase
              .from("student_notes")
              .update({ course_id: targetCourseId })
              .in("id", ids);
            if (linkErr) {
              setError?.(linkErr.message || "Could not link items to the selected course.");
              return;
            }
            if (notesTasksCourseId === "__general__") setNotesTasksCourseId(null);
            onToast?.(`Linked ${ids.length} ${isNotesView ? "note" : "task"} record${ids.length === 1 ? "" : "s"} to course.`);
            await loadData();
          }}
        >
        <div className="student-admin-toolbar" style={{ marginBottom: "16px", display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", justifyContent: "space-between" }}>
          {!isNotesView ? (
            <div className="form-actions" role="group" aria-label="Filter tasks">
              <button
                type="button"
                className={`button ${noteFilter === "all" ? "primary" : ""}`}
                onClick={() => setNoteFilter("all")}
              >
                All Tasks ({sessionRecords.length})
              </button>
              <button
                type="button"
                className={`button ${noteFilter === "assigned" ? "primary" : ""}`}
                onClick={() => setNoteFilter("assigned")}
              >
                <Clock3 size={13} /> Assigned ({sessionRecords.filter((r) => r.status !== "completed").length})
              </button>
              <button
                type="button"
                className={`button ${noteFilter === "completed" ? "primary" : ""}`}
                onClick={() => setNoteFilter("completed")}
              >
                <Check size={13} /> Completed ({sessionRecords.filter((r) => r.status === "completed").length})
              </button>
            </div>
          ) : (
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <span className="badge blue" style={{ fontSize: "12px", padding: "5px 10px" }}>
                <FileText size={13} /> {sessionCardCount} {sessionCardCount === 1 ? "Note" : "Notes"} Shared
              </span>
            </div>
          )}

          <div className="admin-notes-student-filter" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>Filter by Student:</span>
            <select
              className="status-select"
              value={selectedStudentFilter}
              onChange={(e) => setSelectedStudentFilter(e.target.value)}
              style={{ height: "34px", padding: "0 10px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: "12.5px" }}
            >
              <option value="all">
                👥 All Students ({sessionRecords.length} {isNotesView ? "notes" : "tasks"})
              </option>
              {students
                .filter((s) => s.is_approved)
                .map((s) => {
                  const count = sessionRecords.filter((r) => r.student_id === s.id).length;
                  const noun = isNotesView ? "note" : "task";
                  return (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.email} ({count} {noun}{count === 1 ? "" : "s"})
                    </option>
                  );
                })}
            </select>
          </div>
        </div>

        {selectedStudentFilter !== "all" && (
          <div className="admin-selected-student-banner" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", marginBottom: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="student-avatar" style={{ width: "28px", height: "28px", fontSize: "12px" }}>
                {(studentsById[selectedStudentFilter]?.full_name || "S").slice(0, 1).toUpperCase()}
              </span>
              <span style={{ fontSize: "13px", color: "#166534" }}>
                Viewing {isNotesView ? "notes" : "tasks"} specifically for <strong>{studentsById[selectedStudentFilter]?.full_name || studentsById[selectedStudentFilter]?.email}</strong>
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="button primary compact"
                onClick={() => {
                  setNotePrefillStudentId(selectedStudentFilter);
                  setNoteRecipientType("single");
                  setShowForm(true);
                }}
              >
                <Plus size={12} /> {isNotesView ? "Add Note for this Student" : "Assign Task for this Student"}
              </button>
              <button
                type="button"
                className="button compact"
                onClick={() => setSelectedStudentFilter("all")}
              >
                Show All Students
              </button>
            </div>
          </div>
        )}

        <section className="admin-work-list">
          {displayedSessionGroups.map((group) => {
              const record = group.primary;
              const groupStudents = group.studentIds.map((id) => studentsById[id]).filter(Boolean);
              const student = studentsById[record.student_id];
              const course = coursesById[record.course_id];
              const driveUrl = record.drive_url || extractDriveUrl(record.body);
              const cleanBody = cleanNoteBody(record.body, driveUrl);
              const docType = getDriveDocTypeLabel(driveUrl);
              const isCompleted = !isNotesView && record.status === "completed";
              const isGroupedNote = isNotesView && group.items.length > 1;

              return (
                <article className={`card admin-assignment-card note-card ${isCompleted ? "task-completed-card" : ""}`} key={group.groupKey || record.id}>
                  <div className="panel-heading admin-task-card-head" style={{ alignItems: "flex-start" }}>
                    <div className="admin-assignment-title" style={{ flex: 1, minWidth: 0 }}>
                      <span className={`portal-item-icon assignment task-card-hero-icon ${isCompleted ? "is-done" : ""}`}>
                        {isNotesView ? <FileText size={18} /> : <CheckCircle2 size={18} />}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="task-card-heading" style={{ textDecoration: isCompleted ? "line-through" : "none" }}>{record.title}</h2>
                          {course && (
                            <span className="course-code-badge" style={{ fontSize: "11px" }}>
                              {course.code}
                            </span>
                          )}
                          <span className="badge blue" style={{ fontSize: "11px", fontWeight: 650 }}>
                            {record.category || (isNotesView ? "Class Notes" : "Task")}
                          </span>
                          {!isNotesView && (isCompleted ? (
                            <span
                              className="badge green inline-flex items-center gap-1 text-[11px] font-bold"
                            >
                              <Check size={11} strokeWidth={3} /> Status: Completed
                            </span>
                          ) : (
                            <span
                              className="badge amber inline-flex items-center gap-1 text-[11px] font-bold"
                            >
                              <Clock3 size={11} /> Status: Assigned
                            </span>
                          ))}
                        </div>

                        <div className="task-card-meta-row">
                          {isNotesView ? (
                            <span>
                              {groupStudents.length > 1 ? "Students" : "Student"}:
                              {" "}
                              {group.studentIds.map((recipientId) => {
                                const recipient = studentsById[recipientId];
                                const recipientName = recipient?.full_name || recipient?.email || "Student";
                                return (
                                  <span
                                    key={recipientId}
                                    className="badge blue"
                                    style={{ display: "inline-flex", alignItems: "center", gap: "4px", marginRight: "6px", padding: "3px 7px", borderRadius: "999px" }}
                                  >
                                    <strong>{recipientName}</strong>
                                    <button
                                      type="button"
                                      onClick={() => removeNoteForStudent(group, recipientId)}
                                      aria-label={`Remove note from ${recipientName}`}
                                      title={`Remove note from ${recipientName}`}
                                      style={{ border: 0, background: "transparent", color: "var(--danger)", cursor: "pointer", display: "inline-flex", padding: "2px" }}
                                    >
                                      <X size={12} />
                                    </button>
                                  </span>
                                );
                              })}
                            </span>
                          ) : (
                            <span>Student: <strong>{student?.full_name || student?.email || "Student"}</strong></span>
                          )}
                          {course && <span>· {course.name}</span>}
                          <span className="opacity-80">{formatCourseDate(record.created_at)}</span>
                          {!isNotesView && record.due_at && (
                            <span className="task-card-due-chip">
                              <Clock3 size={11} /> Due: {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(record.due_at))}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="heading-actions admin-task-actions" style={{ flexShrink: 0 }}>
                      {!isNotesView && (
                        <button
                          className="button compact"
                          type="button"
                          onClick={() => toggleAdminTaskStatus(record)}
                          title="Toggle task completion status for this student"
                        >
                          <CheckCircle2 size={12} /> {isCompleted ? "Mark Assigned" : "Mark Completed"}
                        </button>
                      )}
                      <button
                        className={isNotesView ? "button compact admin-note-action" : "button compact"}
                        type="button"
                        onClick={() => {
                          setSharingNoteRecord(sharingNoteRecord?.id === record.id ? null : { ...record, studentIds: group.studentIds });
                          setShareTargetStudentId("");
                        }}
                        title={isNotesView ? "Give the same note and link to additional students" : "Assign this task to another student separately"}
                      >
                        <Users size={12} /> {isNotesView ? "Share with More Students" : "Assign Another"}
                      </button>
                      <button
                        className={isNotesView ? "button compact admin-note-action" : "button compact"}
                        type="button"
                        onClick={() => {
                          if (isNotesView) {
                            setNotePrefillStudentId(group.studentIds.length === 1 ? group.studentIds[0] : "");
                            setNoteSelectedStudentIds(group.studentIds);
                            setNoteFormCourseId(record.course_id || "");
                          } else {
                            setNotePrefillStudentId(record.student_id);
                            setNoteRecipientType("single");
                          }
                          setShowForm(true);
                        }}
                        title={isNotesView
                          ? groupStudents.length > 1 ? "Create a new note preselected for these students" : `Create another note for ${student?.full_name || "this student"}`
                          : `Assign another task specifically for ${student?.full_name || "this student"}`}
                      >
                        <Plus size={12} /> {isNotesView ? "Create Another Note" : "Add for Student"}
                      </button>
                      <button
                        className="button compact"
                        type="button"
                        onClick={() => setEditingRecord(isGroupedNote
                          ? { ...record, groupIds: group.ids, groupStudentIds: group.studentIds }
                          : record)}
                        title={isNotesView ? "Edit note details" : "Edit task details"}
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        className="button compact danger"
                        type="button"
                        onClick={() => deleteRecord(isGroupedNote ? { ...record, groupIds: group.ids } : record)}
                        aria-label={isNotesView ? "Delete note" : "Delete task"}
                        title={isNotesView && groupStudents.length > 1 ? "Delete this note for all listed students" : isNotesView ? "Delete note" : "Delete task"}
                      >
                        <Trash2 size={13} /> {isNotesView && groupStudents.length > 1 ? "Delete All" : "Delete"}
                      </button>
                    </div>
                  </div>

                  {sharingNoteRecord?.id === record.id && (
                    <div className="task-share-drawer">
                      <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                          <Users size={14} className="shrink-0" />
                          <strong className="text-[13px]">
                            Give this {isNotesView ? "note" : "task"} to additional students:
                          </strong>
                        </div>
                        <span className="badge green" style={{ fontSize: "11px" }}>
                          {shareSelectedStudentIds.length} selected
                        </span>
                      </div>

                      {/* Quick Select Buttons */}
                      <div className="flex gap-2 flex-wrap mb-2 items-center">
                        <input
                          type="search"
                          placeholder="Filter students…"
                          value={shareStudentSearch}
                          onChange={(e) => setShareStudentSearch(e.target.value)}
                          className="task-share-search"
                        />
                        <button
                          type="button"
                          className="button compact"
                          style={{ height: "32px", fontSize: "11.5px" }}
                          onClick={() => {
                            const eligibleIds = students
                              .filter((s) => s.is_approved && !group.studentIds.includes(s.id))
                              .map((s) => s.id);
                            setShareSelectedStudentIds(eligibleIds);
                          }}
                        >
                          Select All
                        </button>
                        {record.course_id && (
                          <button
                            type="button"
                            className="button compact"
                            style={{ height: "32px", fontSize: "11.5px" }}
                            onClick={() => {
                              const enrolled = enrollments
                                .filter((e) => e.course_id === record.course_id && !group.studentIds.includes(e.student_id))
                                .map((e) => e.student_id);
                              setShareSelectedStudentIds(enrolled);
                            }}
                          >
                            Select Enrolled
                          </button>
                        )}
                        {shareSelectedStudentIds.length > 0 && (
                          <button
                            type="button"
                            className="button compact"
                            style={{ height: "32px", fontSize: "11.5px" }}
                            onClick={() => setShareSelectedStudentIds([])}
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {/* Scrollable Checkbox List */}
                      <div className="task-share-list">
                        {students
                          .filter((s) => s.is_approved && !group.studentIds.includes(s.id))
                          .filter((s) => matchesStudentQuery(s, shareStudentSearch, studentCodesById[s.id]))
                          .map((s) => {
                            const isChecked = shareSelectedStudentIds.includes(s.id);
                            const isEnrolled = record.course_id
                              ? enrollments.some((e) => e.course_id === record.course_id && e.student_id === s.id)
                              : false;
                            return (
                              <label
                                key={s.id}
                                className={`task-share-option ${isChecked ? "is-checked" : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setShareSelectedStudentIds((prev) => [...prev, s.id]);
                                    } else {
                                      setShareSelectedStudentIds((prev) => prev.filter((id) => id !== s.id));
                                    }
                                  }}
                                  style={{ accentColor: "#16a34a" }}
                                />
                                <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                  <span className="font-semibold truncate">{s.full_name || s.email}</span>
                                  {isEnrolled && <span className="badge blue shrink-0" style={{ fontSize: "9.5px", padding: "1px 5px" }}>Enrolled</span>}
                                </span>
                              </label>
                            );
                          })}
                      </div>

                      <div className="flex flex-wrap gap-2 items-center">
                        <button
                          type="button"
                          className="button primary compact"
                          disabled={shareSelectedStudentIds.length === 0 || sharingBusy}
                          onClick={() => handleShareNoteWithStudents(record, shareSelectedStudentIds)}
                        >
                          <Check size={12} /> {sharingBusy ? "Granting…" : `Grant Access (${shareSelectedStudentIds.length})`}
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          onClick={() => {
                            setSharingNoteRecord(null);
                            setShareSelectedStudentIds([]);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                      <small className="block mt-1.5 text-[11.5px] opacity-85">
                        Checked students will immediately receive access to this {isNotesView ? "note" : "task"} in their student portal.
                      </small>
                    </div>
                  )}

                  {cleanBody && (
                    <p className="task-body-callout">
                      {cleanBody}
                    </p>
                  )}

                  {driveUrl && (
                    <div className="note-drive-box mt-3">
                      <div className="note-drive-info">
                        <div className="note-drive-icon shrink-0">
                          <HardDrive size={16} />
                        </div>
                        <div className="note-drive-text">
                          <strong className="block text-[13px] text-[var(--ink)]">{docType} Attached</strong>
                          <span className="note-drive-url" title={driveUrl}>
                            {driveUrl}
                          </span>
                        </div>
                      </div>

                      <div className="note-drive-actions">
                        <button
                          type="button"
                          className="button primary compact"
                          onClick={() => setViewingNoteDoc({ title: record.title, subtitle: course ? `${course.code} · ${course.name}` : student?.full_name || "Note Document", url: driveUrl })}
                          title="Open document in secure viewer"
                        >
                          <Eye size={13} /> View Document
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          onClick={() => window.open(driveUrl, "_blank")}
                          title="Open directly in Google Drive"
                        >
                          <ExternalLink size={13} /> Open Drive
                        </button>
                        <button
                          type="button"
                          className="button compact note-drive-copy-btn"
                          onClick={() => {
                            navigator.clipboard.writeText(driveUrl);
                            onToast("Drive link copied to clipboard.");
                          }}
                          title="Copy Drive link"
                        >
                          <Copy size={13} /> Copy Link
                        </button>
                      </div>
                    </div>
                  )}

                  {groupStudents.length > 0 && (
                    <div className="student-download-access">
                      <details>
                        <summary className="button compact student-download-access-summary">
                          <Lock size={12} /> Manage Student Downloads ({groupStudents.length})
                        </summary>
                        <div className="student-download-access-list">
                          {groupStudents.map((assignedStudent) => {
                            const studentNote = group.items.find((item) => item.student_id === assignedStudent.id);
                            if (!studentNote) return null;
                            const targetColumn = studentNote.material_id ? "material_id" : "note_id";
                            const targetId = studentNote.material_id || studentNote.id;
                            const hasDownloadAccess = noteDownloadRequests.some((request) =>
                              request.student_id === assignedStudent.id
                              && request[targetColumn] === targetId
                              && request.status === "approved"
                            );
                            const studentName = assignedStudent.full_name || assignedStudent.email || "Student";

                            return (
                              <div className="student-download-access-row" key={assignedStudent.id}>
                                <span className="student-download-access-name">{studentName}</span>
                                <button
                                  className={`button compact student-download-access-toggle ${hasDownloadAccess ? "danger-outline" : "button-approve-accent"}`}
                                  type="button"
                                  disabled={busy || !noteDownloadRequestsLoaded}
                                  onClick={() => handleToggleNoteDownloadAccess(studentNote, studentName, hasDownloadAccess)}
                                  title={`${hasDownloadAccess ? "Revoke" : "Grant"} download permission for ${studentName}`}
                                >
                                  {hasDownloadAccess ? "Revoke" : "Grant"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    </div>
                  )}
                </article>
              );
            })}

          {!displayedSessionGroups.length && (
            <div className="card portal-empty">
              {isNotesView ? <FileText size={24} /> : <CheckCircle2 size={24} />}
              <strong>{isNotesView ? "No notes in this course yet" : "No tasks in this course yet"}</strong>
              <span>
                {isNotesView
                  ? 'Use the "Add note" button above to share class notes, study guides, or Drive resources.'
                  : 'Use the "Assign task" button above to assign tasks, homework, or milestones to students.'}
              </span>
            </div>
          )}
        </section>
        </CourseDrilldownShell>

        {viewingNoteDoc && (
          <SecureDocumentViewer
            title={viewingNoteDoc.title}
            subtitle={viewingNoteDoc.subtitle}
            url={viewingNoteDoc.url}
            directDownloadUrl={viewingNoteDoc.directDownloadUrl}
            fileName={viewingNoteDoc.fileName}
            fileType={viewingNoteDoc.fileType}
            userEmail={user.email}
            isSuperuser={true}
            onClose={() => setViewingNoteDoc(null)}
          />
        )}
      </div>
      );
    })()}

    {editingCourse && (
      <EditCourseModal
        course={editingCourse}
        students={students}
        trainers={trainers}
        enrollments={enrollments}
        onClose={() => setEditingCourse(null)}
        onSave={updateCourse}
        onEnroll={enrollStudentInCourse}
        onUnenroll={unenrollStudentFromCourse}
        onToggleCompletion={(courseId, studentId, completed) => {
          const st = studentsById[studentId] || { id: studentId };
          const crs = coursesById[courseId] || { id: courseId };
          return toggleStudentClassCompletion(st, completed, crs);
        }}
        onDelete={deleteCourse}
      />
    )}

    {editingRecord && (
      <EditRecordModal
        view={view}
        record={editingRecord}
        students={students}
        courses={courses}
        onClose={() => setEditingRecord(null)}
        onSave={updateRecord}
        onDelete={deleteRecord}
      />
    )}

    {editingStudent && (
      <EditStudentModal
        student={editingStudent}
        trainers={trainers}
        onClose={() => setEditingStudent(null)}
        onSave={updateStudentProfile}
        onDelete={deleteStudent}
      />
    )}

    {editingTrainer && (
      <EditTrainerModal
        trainer={editingTrainer}
        onClose={() => setEditingTrainer(null)}
        onSave={updateTrainerProfile}
        onDelete={deleteTrainer}
      />
    )}

    {viewingTrainerReviews && (
      <TrainerProfileReviewsModal
        trainer={viewingTrainerReviews}
        courses={courses}
        reviews={trainerReviews}
        studentCount={getTrainerStudentCount({
          trainer: viewingTrainerReviews,
          students,
          enrollments,
          trainerStudents,
          courses,
        })}
        isOwnProfile={true}
        isAdmin={true}
        assignedStudents={getTrainerAssignedAndEnrolledStudents(viewingTrainerReviews)}
        onToggleStudentReview={(student, allow) => toggleStudentReviewPermission(student, allow)}
        onAllowAllStudentsReview={(list) => allowAllStudentsReviewForTrainer(list)}
        onLockAllStudentsReview={(list) => toggleAllStudentsReviewPermission(list, false)}
        togglingPermissionId={togglingReviewId}
        canReview={false}
        reviewsTableMissing={reviewsTableMissing}
        onEditProfile={() => setEditingTrainer(viewingTrainerReviews)}
        onUpdateReview={handleUpdateTrainerReview}
        onDeleteReview={(reviewId) => handleDeleteTrainerReview(reviewId, true)}
        onClose={() => setViewingTrainerReviews(null)}
      />
    )}

    {editingReview && reviewEditDraft && (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && !savingReviewEdit) {
            setEditingReview(null);
            setReviewEditDraft(null);
          }
        }}
      >
        <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "560px" }}>
          <div className="modal-heading">
            <div>
              <h2>{editingReview.isNew ? "Add Student Review" : "Edit Student Review"}</h2>
              <p>{editingReview.isNew ? "Create a student review with reviewer details, course, trainer, rating, and feedback." : "Update reviewer details, rating, feedback, or dashboard approval status."}</p>
            </div>
            <button
              type="button"
              className="quiet-icon"
              disabled={savingReviewEdit}
              onClick={() => {
                setEditingReview(null);
                setReviewEditDraft(null);
              }}
              aria-label="Close edit review dialog"
            >
              <X size={18} />
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingReviewEdit(true);
              setError("");
              try {
                await handleUpdateTrainerReview(editingReview, reviewEditDraft);
                setEditingReview(null);
                setReviewEditDraft(null);
              } catch (err) {
                setError(err.message || "Could not update review.");
              } finally {
                setSavingReviewEdit(false);
              }
            }}
            style={{ display: "grid", gap: "12px" }}
          >
            <div className="form-grid-2">
              <label className="form-field">
                <span>Student / Reviewer Name *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={reviewEditDraft.studentName}
                  onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, studentName: e.target.value }))}
                />
              </label>
              <label className="form-field">
                <span>Designation *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. College Student, Software Developer, Intern"
                  value={reviewEditDraft.designation}
                  onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, designation: e.target.value }))}
                />
              </label>
              <label className="form-field">
                <span>Degree / Qualification *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="e.g. B.E., MBA"
                  value={reviewEditDraft.degree}
                  onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, degree: e.target.value }))}
                />
              </label>
              <label className="form-field">
                <span>Course *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. DATA ANALYST, SAP ABAP, Python"
                  value={reviewEditDraft.courseName}
                  onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, courseName: e.target.value }))}
                />
              </label>
            </div>

            {trainers.length > 0 && (
              <label className="form-field">
                <span>Trainer *</span>
                <select
                  required
                  value={reviewEditDraft.trainerId}
                  onChange={(e) => {
                    const matched = trainers.find((t) => t.id === e.target.value);
                    setReviewEditDraft((prev) => ({
                      ...prev,
                      trainerId: e.target.value,
                      trainerName: matched?.full_name || prev.trainerName,
                    }));
                  }}
                >
                  <option value="">{reviewEditDraft.trainerName ? `${reviewEditDraft.trainerName} (Select Trainer)` : "Select a trainer..."}</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name || t.email}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="form-field">
              <span>Rating *</span>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", paddingTop: "4px" }}>
                <StarRow
                  rating={reviewEditDraft.rating}
                  hoverRating={reviewEditDraft.hoverRating || 0}
                  onHover={(val) => setReviewEditDraft((prev) => ({ ...prev, hoverRating: val }))}
                  onSelect={(val) => setReviewEditDraft((prev) => ({ ...prev, rating: val }))}
                  size={22}
                  interactive={true}
                />
                <strong style={{ fontSize: "13px", color: "#92400e" }}>{reviewEditDraft.rating} / 5</strong>
              </div>
            </div>

            <label className="form-field">
              <span>Review Feedback *</span>
              <textarea
                rows={4}
                required
                maxLength={1000}
                value={reviewEditDraft.reviewText}
                onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, reviewText: e.target.value }))}
              />
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(reviewEditDraft.canUseOnDashboard)}
                onChange={(e) => setReviewEditDraft((prev) => ({ ...prev, canUseOnDashboard: e.target.checked }))}
              />
              <span>Approve this review for Dashboard Showcase</span>
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="button"
                disabled={savingReviewEdit}
                onClick={() => {
                  setEditingReview(null);
                  setReviewEditDraft(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={savingReviewEdit}>
                <CheckCircle2 size={14} /> {savingReviewEdit ? "Saving…" : editingReview.isNew ? "Save New Review" : "Save Review Changes"}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

    {assigningTrainer && (
      <AssignTrainerStudentsModal
        trainer={assigningTrainer}
        students={students}
        assignedStudentIds={trainerStudents.filter((ts) => ts.trainer_id === assigningTrainer.id).map((ts) => ts.student_id)}
        onSave={handleSaveTrainerStudents}
        onClose={() => setAssigningTrainer(null)}
      />
    )}

    {managingStudentAccess && (
      <StudentAccessModal
        student={managingStudentAccess}
        courses={courses}
        trainers={trainers}
        enrollments={enrollments}
        materials={materials}
        assessments={assessments}
        studentNotes={allStudentNotes}
        assessmentRecipients={assessmentRecipients}
        materialRecipients={materialRecipients}
        supabase={supabase}
        onClose={() => setManagingStudentAccess(null)}
        onPermitNote={handlePermitNoteForStudent}
        onRevokeNote={handleRevokeNoteForStudent}
        onPermitTest={handlePermitTestForStudent}
        onRevokeTest={handleRevokeTestForStudent}
        onAddManualNote={handleAddManualNoteForStudent}
        onEditManualNote={(note) => setEditingRecord(note)}
        onDeleteManualNote={handleDeleteManualNoteForStudent}
        onEnrollStudent={enrollStudentInCourse}
        onUnenrollStudent={unenrollStudentFromCourse}
        onToggleCourseReview={(stu, crs, allowed) => toggleStudentReviewPermission(stu, allowed, crs)}
        onToggleCourseCompletion={(stu, crs, completed) => toggleStudentClassCompletion(stu, completed, crs)}
        onCreateAndEnrollCourse={async (coursePayload, studentId) => {
          const created = await createCourseInline(coursePayload);
          if (created?.id && studentId) {
            await enrollStudentInCourse(created.id, studentId);
          }
          return created;
        }}
        onPreviewDoc={(title, subtitle, url) => setViewingNoteDoc({ title, subtitle, url })}
        onToast={onToast}
      />
    )}
    {approvingStudent && (
      <ApproveStudentModal
        student={approvingStudent}
        courses={courses}
        trainers={trainers}
        existingCourseIds={enrollments
          .filter((e) => e.student_id === approvingStudent.id)
          .map((e) => e.course_id)}
        supabase={supabase}
        onCreateCourse={createCourseInline}
        onConfirmApprove={handleConfirmApproveStudent}
        onOpenAccessModal={(stu) => setManagingStudentAccess(stu)}
        onClose={() => setApprovingStudent(null)}
        onToast={onToast}
      />
    )}
    {showTrainerModal && (
      <CreateTrainerModal
        supabase={supabase}
        onClose={() => setShowTrainerModal(false)}
        onCreated={() => loadData()}
        onToast={onToast}
      />
    )}

    {showUploadSyllabusModal && (
      <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShowUploadSyllabusModal(false); }}>
        <div className="modal" style={{ maxWidth: "560px" }}>
          <div className="modal-heading">
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span className="portal-item-icon" style={{ width: "38px", height: "38px", background: "#f0fdf4", color: "#166534", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <FileText size={18} />
              </span>
              <div>
                <h2 style={{ margin: 0 }}>Upload Course Syllabus</h2>
                <p style={{ margin: 0 }}>Publish comprehensive course syllabus and curriculum outlines for students.</p>
              </div>
            </div>
            <button type="button" className="quiet-icon" onClick={() => setShowUploadSyllabusModal(false)}><X size={18} /></button>
          </div>

          <form onSubmit={handleUploadSyllabus}>
            <label className="form-field">
              <span>Course *</span>
              <select
                required
                value={syllabusCourseId}
                onChange={(e) => {
                  setSyllabusCourseId(e.target.value);
                  const selCourse = courses.find((c) => c.id === e.target.value);
                  if (selCourse && !syllabusTitle) {
                    setSyllabusTitle(`${selCourse.name} - Syllabus`);
                  }
                }}
              >
                <option value="">Select a course...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>[{c.code}] {c.name}</option>
                ))}
              </select>
            </label>

            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Syllabus Title *</span>
              <input
                required
                placeholder="e.g. Python Full Stack Comprehensive Curriculum & Roadmaps"
                value={syllabusTitle}
                onChange={(e) => setSyllabusTitle(e.target.value)}
              />
            </label>

            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Curriculum Description / Weekly Modules</span>
              <textarea
                rows={4}
                placeholder="Overview of modules, prerequisites, evaluation criteria, tools, and learning roadmap..."
                value={syllabusDescription}
                onChange={(e) => setSyllabusDescription(e.target.value)}
              />
            </label>

            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Upload Syllabus Document (.PDF, .DOC, .DOCX)</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(e) => setSyllabusFile(e.target.files[0] || null)}
              />
              {syllabusFile && (
                <small style={{ color: "var(--green)", fontWeight: 600, marginTop: "4px", display: "block" }}>
                  Selected: {syllabusFile.name} ({(syllabusFile.size / (1024 * 1024)).toFixed(2)} MB)
                </small>
              )}
            </label>

            <label className="form-field" style={{ marginTop: "12px" }}>
              <span>Google Drive Link (Optional)</span>
              <input
                type="url"
                placeholder="https://drive.google.com/file/d/..."
                value={syllabusDriveUrl}
                onChange={(e) => setSyllabusDriveUrl(e.target.value)}
              />
              <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                Add direct Google Drive file link. LearnForge automatically generates protected in-dashboard previews.
              </small>
            </label>

            <div style={{ marginTop: "14px", padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", fontSize: "12px", color: "#166534", display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span>
                Publishing this syllabus will automatically grant view-only access to all students enrolled in this course.
              </span>
            </div>

            <div className="form-actions" style={{ marginTop: "18px" }}>
              <button className="button" type="button" onClick={() => setShowUploadSyllabusModal(false)}>Cancel</button>
              <button className="button primary" disabled={busy}>
                <Plus size={14} /> {busy ? "Uploading..." : "Save & Publish Syllabus"}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

    {editingSyllabus && (
      <EditMaterialModal
        material={editingSyllabus}
        courses={courses}
        onClose={() => setEditingSyllabus(null)}
        onSave={handleUpdateSyllabus}
        onDelete={() => handleDeleteSyllabus(editingSyllabus)}
      />
    )}

    {viewingNoteDoc && (
      <SecureDocumentViewer
        title={viewingNoteDoc.title}
        subtitle={viewingNoteDoc.subtitle}
        url={viewingNoteDoc.url}
        directDownloadUrl={viewingNoteDoc.directDownloadUrl}
        fileName={viewingNoteDoc.fileName}
        fileType={viewingNoteDoc.fileType}
        bodyText={viewingNoteDoc.bodyText}
        userEmail={user.email}
        isSuperuser={true}
        onDownload={() => {
          triggerDocumentDownload(
            supabase,
            viewingNoteDoc.filePath,
            viewingNoteDoc.fileName || viewingNoteDoc.title || "syllabus",
            viewingNoteDoc.url || ""
          ).catch((err) => setError(`Download failed: ${err.message}`));
        }}
        onClose={() => setViewingNoteDoc(null)}
      />
    )}

    {trainerSessionModalOpen && (
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && !savingTrainerSession) setTrainerSessionModalOpen(false);
        }}
      >
        <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "500px" }}>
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
                <CalendarPlus size={18} />
              </span>
              <div>
                <h2>{trainerSessionEditId ? "Edit Trainer Attendance / Leave" : "Mark Trainer Week Off / Leave"}</h2>
                <p>Record or update Week Off, Sick Leave, Casual Leave, Half Day, Permission, or Present entry.</p>
              </div>
            </div>
            <button
              type="button"
              className="quiet-icon"
              onClick={() => !savingTrainerSession && setTrainerSessionModalOpen(false)}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>

          <form className="modal-form" onSubmit={handleSaveTrainerSession}>
            <label className="form-field">
              <span>Trainer *</span>
              <select
                required
                value={trainerSessionFormTrainerId}
                onChange={(e) => setTrainerSessionFormTrainerId(e.target.value)}
              >
                <option value="">Select Trainer…</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Date *</span>
              <input
                type="date"
                required
                value={trainerSessionFormDate}
                onChange={(e) => setTrainerSessionFormDate(e.target.value)}
              />
            </label>

            <label className="form-field">
              <span>Status / Type *</span>
              <select
                required
                value={trainerSessionFormStatus}
                onChange={(e) => setTrainerSessionFormStatus(e.target.value)}
              >
                {TRAINER_SESSION_STATUSES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </label>

            {!TRAINER_SESSION_STATUSES.find((s) => s.id === trainerSessionFormStatus)?.isLeave && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "12px" }}>
                <label className="form-field">
                  <span>Login Time (optional)</span>
                  <input
                    type="time"
                    value={trainerSessionFormLoginTime}
                    onChange={(e) => setTrainerSessionFormLoginTime(e.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Logout Time (optional)</span>
                  <input
                    type="time"
                    value={trainerSessionFormLogoutTime}
                    onChange={(e) => setTrainerSessionFormLogoutTime(e.target.value)}
                  />
                </label>
              </div>
            )}

            <label className="form-field">
              <span>Note / Reason (optional)</span>
              <textarea
                rows={2}
                value={trainerSessionFormNote}
                onChange={(e) => setTrainerSessionFormNote(e.target.value)}
                placeholder="e.g. Scheduled Week Off, Sick Leave medical note…"
              />
            </label>

            <div className="form-actions">
              <button
                type="button"
                className="button"
                onClick={() => setTrainerSessionModalOpen(false)}
                disabled={savingTrainerSession}
              >
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={savingTrainerSession}>
                {savingTrainerSession ? "Saving…" : "Save Entry"}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

    {deletePreviewOpen && (
      <div
        className="modal-backdrop"
        style={{ zIndex: 80 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cloud-delete-preview-title"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) setDeletePreviewOpen(false);
        }}
      >
        <div
          className="modal bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 shadow-2xl rounded-2xl"
          style={{ maxWidth: "700px", width: "95%" }}
        >
          <div className="modal-heading pb-3 border-b border-slate-200 dark:border-slate-800">
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span
                className="portal-item-icon shrink-0"
                style={{ width: "40px", height: "40px", background: "#fee2e2", color: "#dc2626", borderRadius: "10px" }}
              >
                <Trash2 size={18} />
              </span>
              <div>
                <h2 id="cloud-delete-preview-title">Preview Cloud Files Before Deleting</h2>
                <p>Review the exact student-uploaded files that will be removed from Supabase Cloud Storage.</p>
              </div>
            </div>
            <button
              type="button"
              className="quiet-icon"
              onClick={() => !busy && setDeletePreviewOpen(false)}
              aria-label="Close preview modal"
            >
              <X size={18} />
            </button>
          </div>

          {deletePreviewError && (
            <div className="portal-alert error" role="alert" style={{ marginBottom: "12px" }}>
              {deletePreviewError}
            </div>
          )}

          {deletePreviewLoading ? (
            <div className="portal-loading" style={{ padding: "32px 16px" }}>
              Scanning cloud buckets and student submissions…
            </div>
          ) : !deletePreviewData || deletePreviewData.files.length === 0 ? (
            <div className="portal-empty compact rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40" style={{ padding: "32px 16px" }}>
              <CheckCircle2 size={26} style={{ color: "var(--green)" }} />
              <strong>Cloud student uploads are already clean</strong>
              <span>No student-uploaded files were found in cloud storage.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Summary Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge rose">
                    {deleteSelectedKeys.size} of {deletePreviewData.totalFilesCount} file(s) selected
                  </span>
                  <span className="badge blue">
                    Cloud Size: {deletePreviewData.totalPretty}
                  </span>
                  <span className="badge green">
                    Course Materials &amp; Grades Kept
                  </span>
                </div>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => {
                    if (deleteSelectedKeys.size === deletePreviewData.files.length) {
                      setDeleteSelectedKeys(new Set());
                    } else {
                      setDeleteSelectedKeys(new Set(deletePreviewData.files.map((f) => f.key)));
                    }
                  }}
                >
                  {deleteSelectedKeys.size === deletePreviewData.files.length ? "Unselect All" : "Select All"}
                </button>
              </div>

              {/* Scrollable File Preview List */}
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700/80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60">
                {deletePreviewData.files.map((item) => {
                  const checked = deleteSelectedKeys.has(item.key);
                  const studentNames = (item.studentIds || [])
                    .map((sid) => studentsById[sid]?.full_name || studentsById[sid]?.email)
                    .filter(Boolean);
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-3 px-4 py-3 text-xs cursor-pointer transition ${
                        checked
                          ? "bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/35"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50 opacity-75"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setDeleteSelectedKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.key)) next.delete(item.key);
                            else next.add(item.key);
                            return next;
                          });
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-rose-600"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-slate-100 break-all">
                            {item.fileName}
                          </span>
                          <span className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                            {item.sizePretty}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 break-all font-mono">
                          {item.bucket}/{item.path}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="inline-flex items-center rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/60 px-2 py-0.5 font-medium text-indigo-700 dark:text-indigo-300">
                            {studentNames.length > 0
                              ? `Student: ${studentNames.join(", ")}`
                              : "Orphaned cloud file (no linked submission)"}
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="form-actions pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              className="button"
              onClick={() => setDeletePreviewOpen(false)}
              disabled={busy}
            >
              Cancel
            </button>
            {deletePreviewData && deletePreviewData.files.length > 0 && (
              <button
                type="button"
                className="button danger"
                disabled={busy || deleteSelectedKeys.size === 0}
                onClick={handleConfirmDeleteStudentUploads}
              >
                <Trash2 size={14} />
                {busy
                  ? "Deleting from Cloud…"
                  : `Delete ${deleteSelectedKeys.size} File(s) from Cloud`}
              </button>
            )}
          </div>
        </div>
      </div>
    )}
  </div>;
}

export default AdminManagementView;
