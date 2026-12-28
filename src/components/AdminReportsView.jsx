import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  CalendarCheck,
  CalendarPlus,
  Clock3,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { cleanAttendanceNote, normalizeAttendanceStatus } from "../lib/attendanceUtils.js";
import KpiTimestampFooter from "./KpiTimestampFooter.jsx";
import { useSavingOverlay } from "../lib/savingOverlay.js";
import { fetchCourseEnrollmentsSafe, fetchStudentProfilesSafe } from "../lib/courseUtils.js";
import { downloadCsv, downloadExcel, formatDurationSeconds, formatStudentCode, getStudentSearchText } from "../lib/exportUtils.js";
import {
  TRAINER_SESSION_STATUSES,
  computeTrainerSessionSeconds,
  formatClockTime,
  formatReadableDay,
  getSessionDayIso,
  getTrainerSessionStatusMeta,
  toLocalDateIso,
} from "../lib/trainerSessionUtils.js";

const noop = () => {};

function isMissingTableError(error) {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function toTimeInputValue(isoTimestamp) {
  if (!isoTimestamp) return "";
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return "";
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function ExportButtons({ onCsv, onExcel, count }) {
  return (
    <div className="report-export-actions grid grid-cols-2 sm:inline-flex gap-2 w-full sm:w-auto">
      <button
        type="button"
        className="button compact justify-center min-h-[38px] w-full sm:w-auto"
        onClick={onCsv}
        title={`Export ${count} rows to CSV`}
      >
        <Download size={14} /> <span>Export CSV</span>
      </button>
      <button
        type="button"
        className="button compact primary justify-center min-h-[38px] w-full sm:w-auto"
        onClick={onExcel}
        title={`Export ${count} rows to Excel`}
      >
        <FileSpreadsheet size={14} /> <span>Export Excel</span>
      </button>
    </div>
  );
}

export default function AdminReportsView({ supabase, query = "", onToast = noop }) {
  const [activeSection, setActiveSection] = useState("all"); // all | sessions | attendance | progress
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [sessionsTableMissing, setSessionsTableMissing] = useState(false);

  // Raw datasets
  const [sessions, setSessions] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  // (a) Trainer Session filters & Admin Entry modal
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionTrainerFilter, setSessionTrainerFilter] = useState("all");
  const [sessionStatusFilter, setSessionStatusFilter] = useState("all");
  const [sessionDateFrom, setSessionDateFrom] = useState("");
  const [sessionDateTo, setSessionDateTo] = useState("");
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState("");
  const [sessionFormTrainerId, setSessionFormTrainerId] = useState("");
  const [sessionFormDate, setSessionFormDate] = useState(() => toLocalDateIso());
  const [sessionFormStatus, setSessionFormStatus] = useState("week_off");
  const [sessionFormLoginTime, setSessionFormLoginTime] = useState("");
  const [sessionFormLogoutTime, setSessionFormLogoutTime] = useState("");
  const [sessionFormNote, setSessionFormNote] = useState("");
  const [savingSessionEntry, setSavingSessionEntry] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState("");

  useSavingOverlay(savingSessionEntry, "Saving trainer session…");

  // (b) Student Attendance filters
  const [attSearch, setAttSearch] = useState("");
  const [attStudentFilter, setAttStudentFilter] = useState("all");
  const [attCourseFilter, setAttCourseFilter] = useState("all");
  const [attStatusFilter, setAttStatusFilter] = useState("all");
  const [attDateFrom, setAttDateFrom] = useState("");
  const [attDateTo, setAttDateTo] = useState("");

  // (c) Batch Progress filters
  const [batchSearch, setBatchSearch] = useState("");
  const [batchDeptFilter, setBatchDeptFilter] = useState("all");
  const [batchTrainerFilter, setBatchTrainerFilter] = useState("all");
  const [batchScheduleFilter, setBatchScheduleFilter] = useState("all");

  const loadReportsData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const [
        trainersRes,
        studentsRes,
        coursesRes,
        enrollmentsRes,
        attendanceRes,
        assignmentsRes,
        submissionsRes,
        sessionsRes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email, timing, is_approved")
          .eq("role", "trainer")
          .order("full_name", { ascending: true }),
        fetchStudentProfilesSafe(supabase, { orderBy: "full_name", ascending: true }),
        supabase
          .from("courses")
          .select("id, name, code, department, instructor, trainer_id, schedule")
          .order("name", { ascending: true }),
        fetchCourseEnrollmentsSafe(supabase),
        supabase
          .from("attendance_records")
          .select("id, student_id, course_id, attendance_date, status, note")
          .order("attendance_date", { ascending: false })
          .limit(1000),
        supabase.from("assignments").select("id, course_id, title").then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from("assignment_submissions")
          .select("id, assignment_id, student_id, grade, submitted_at")
          .then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from("trainer_sessions")
          .select("id, trainer_id, attendance_date, session_status, note, login_at, logout_at, duration_seconds, marked_by, user_agent")
          .order("attendance_date", { ascending: false })
          .order("login_at", { ascending: false, nullsFirst: false })
          .limit(500),
      ]);

      if (trainersRes.error) throw trainersRes.error;
      if (studentsRes.error) throw studentsRes.error;
      if (coursesRes.error) throw coursesRes.error;

      setTrainers(trainersRes.data || []);
      setStudents(studentsRes.data || []);
      setCourses(coursesRes.data || []);
      setEnrollments(enrollmentsRes.data || []);
      setAttendanceRecords(attendanceRes.data || []);
      setAssignments(assignmentsRes.data || []);
      setSubmissions(submissionsRes.data || []);

      if (sessionsRes.error) {
        if (isMissingTableError(sessionsRes.error)) {
          setSessionsTableMissing(true);
          setSessions([]);
          onToast("Trainer session reporting is unavailable because the trainer_sessions table is missing. Apply the latest database migration to enable it.");
        } else {
          throw sessionsRes.error;
        }
      } else {
        setSessionsTableMissing(false);
        setSessions(sessionsRes.data || []);
      }
    } catch (err) {
      setLoadError(err?.message || "Failed to load report datasets.");
    } finally {
      setLoading(false);
    }
  }, [supabase, onToast]);

  useEffect(() => {
    loadReportsData();
  }, [loadReportsData]);

  useEffect(() => {
    if (!supabase) return undefined;
    const channel = supabase
      .channel("admin-reports-trainer-sessions")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trainer_sessions" },
        () => {
          loadReportsData();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, loadReportsData]);

  const trainerById = useMemo(
    () => Object.fromEntries(trainers.map((t) => [t.id, t])),
    [trainers]
  );
  const studentById = useMemo(
    () => Object.fromEntries(students.map((s) => [s.id, s])),
    [students]
  );
  const courseById = useMemo(
    () => Object.fromEntries(courses.map((c) => [c.id, c])),
    [courses]
  );

  const globalQuery = query.trim().toLowerCase();

  // (a) Enriched & Filtered Trainer Sessions
  const enrichedSessions = useMemo(() => {
    return sessions
      .map((s) => {
        const trainer = trainerById[s.trainer_id];
        const statusMeta = getTrainerSessionStatusMeta(s);
        const durationSec = computeTrainerSessionSeconds(s);
        const dayIso = getSessionDayIso(s);
        return {
          ...s,
          trainerName: trainer?.full_name || "Trainer",
          trainerEmail: trainer?.email || "—",
          durationSec,
          durationLabel: durationSec !== null ? formatDurationSeconds(durationSec) : "—",
          isActive: statusMeta.isActive,
          isLeave: statusMeta.isLeave,
          statusKey: statusMeta.id,
          statusLabel: statusMeta.label,
          statusBadge: statusMeta.badge,
          dayIso,
        };
      })
      .sort((a, b) => {
        const dayCmp = String(b.dayIso || "").localeCompare(String(a.dayIso || ""));
        if (dayCmp !== 0) return dayCmp;
        return String(b.login_at || "").localeCompare(String(a.login_at || ""));
      });
  }, [sessions, trainerById]);

  const filteredSessions = useMemo(() => {
    const term = (sessionSearch || globalQuery).trim().toLowerCase();
    return enrichedSessions.filter((row) => {
      if (sessionTrainerFilter !== "all" && row.trainer_id !== sessionTrainerFilter) return false;
      if (sessionStatusFilter === "active") {
        if (!row.isActive) return false;
      } else if (sessionStatusFilter !== "all" && row.statusKey !== sessionStatusFilter) {
        return false;
      }
      if (sessionDateFrom && row.dayIso && row.dayIso < sessionDateFrom) return false;
      if (sessionDateTo && row.dayIso && row.dayIso > sessionDateTo) return false;
      if (!term) return true;
      const hay = `${row.trainerName} ${row.trainerEmail} ${row.statusLabel} ${row.note || ""} ${row.dayIso}`.toLowerCase();
      return hay.includes(term);
    });
  }, [
    enrichedSessions,
    sessionSearch,
    globalQuery,
    sessionTrainerFilter,
    sessionStatusFilter,
    sessionDateFrom,
    sessionDateTo,
  ]);

  // (b) Enriched & Filtered Student Attendance Logs
  const enrichedAttendance = useMemo(() => {
    return attendanceRecords.map((rec) => {
      const student = studentById[rec.student_id];
      const course = courseById[rec.course_id];
      const normalizedStatus = normalizeAttendanceStatus(rec);
      const noteClean = cleanAttendanceNote(rec.note);
      const enrollmentMatch = enrollments.find(
        (e) => e.student_id === rec.student_id && e.course_id === rec.course_id
      );
      const classCompleted = Boolean(student?.classes_completed || enrollmentMatch?.is_completed);
      return {
        ...rec,
        studentName: student?.full_name || "Student",
        studentEmail: student?.email || "",
        studentCode: student ? formatStudentCode(student) : "",
        studentSearchMeta: student ? getStudentSearchText(student) : String(rec.student_id || ""),
        studentTiming: student?.timing || "Default",
        courseName: course?.name || "General / Campus",
        courseCode: course?.code || "",
        normalizedStatus,
        noteClean,
        classCompleted,
      };
    });
  }, [attendanceRecords, studentById, courseById, enrollments]);

  const filteredAttendance = useMemo(() => {
    const term = (attSearch || globalQuery).trim().toLowerCase();
    const compactTerm = term.replace(/[\s-]+/g, "");
    return enrichedAttendance.filter((row) => {
      if (attStudentFilter !== "all" && row.student_id !== attStudentFilter) return false;
      if (attCourseFilter !== "all" && row.course_id !== attCourseFilter) return false;
      if (attStatusFilter !== "all" && row.normalizedStatus !== attStatusFilter) return false;
      if (attDateFrom && row.attendance_date < attDateFrom) return false;
      if (attDateTo && row.attendance_date > attDateTo) return false;
      if (!term) return true;
      const hay = [
        row.studentName,
        row.studentEmail,
        row.studentCode,
        row.studentSearchMeta,
        row.courseName,
        row.courseCode,
        row.normalizedStatus,
        row.noteClean,
        row.attendance_date,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(term) || (compactTerm.length >= 2 && hay.includes(compactTerm));
    });
  }, [
    enrichedAttendance,
    attSearch,
    globalQuery,
    attStudentFilter,
    attCourseFilter,
    attStatusFilter,
    attDateFrom,
    attDateTo,
  ]);

  // (c) Enriched & Filtered Batch Progress
  const departmentOptions = useMemo(() => {
    const set = new Set();
    for (const c of courses) {
      if (c.department) set.add(c.department);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [courses]);

  const scheduleOptions = useMemo(() => {
    const set = new Set();
    for (const c of courses) {
      if (c.schedule) set.add(c.schedule);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [courses]);

  const batchProgressRows = useMemo(() => {
    return courses.map((course) => {
      const courseEnrollments = enrollments.filter((e) => e.course_id === course.id);
      const enrolledStudents = courseEnrollments
        .map((e) => studentById[e.student_id])
        .filter(Boolean);
      const enrolledIds = new Set(courseEnrollments.map((e) => e.student_id));
      const enrolledCount = enrolledIds.size;

      const completedCount = courseEnrollments.filter((e) => {
        const stu = studentById[e.student_id];
        return Boolean(e.is_completed || stu?.classes_completed);
      }).length;
      const completionRate = enrolledCount
        ? Math.round((completedCount / enrolledCount) * 100)
        : 0;

      // Attendance rate for this course (or its students)
      const courseAtt = attendanceRecords.filter(
        (a) => a.course_id === course.id || (!a.course_id && enrolledIds.has(a.student_id))
      );
      const scoredAtt = courseAtt.filter((a) => normalizeAttendanceStatus(a) !== "holiday");
      const presentOrLate = scoredAtt.filter((a) => {
        const st = normalizeAttendanceStatus(a);
        return st === "present" || st === "late";
      }).length;
      const attendanceRate = scoredAtt.length
        ? Math.round((presentOrLate / scoredAtt.length) * 100)
        : null;

      // Assignments & submissions
      const courseAssignments = assignments.filter((a) => a.course_id === course.id);
      const assignmentIds = new Set(courseAssignments.map((a) => a.id));
      const courseSubs = submissions.filter(
        (sub) => assignmentIds.has(sub.assignment_id) && enrolledIds.has(sub.student_id)
      );
      const expectedSubs = courseAssignments.length * enrolledCount;
      const taskRate =
        expectedSubs > 0 ? Math.min(100, Math.round((courseSubs.length / expectedSubs) * 100)) : null;

      const trainer = course.trainer_id ? trainerById[course.trainer_id] : null;
      const trainerName = trainer?.full_name || course.instructor || "Unassigned";

      return {
        id: course.id,
        courseName: course.name || "Untitled Course",
        courseCode: course.code || "—",
        department: course.department || "General",
        schedule: course.schedule || "Flexible Timing",
        trainerId: course.trainer_id || "",
        trainerName,
        enrolledCount,
        approvedCount: enrolledStudents.filter((s) => s.is_approved).length,
        completedCount,
        completionRate,
        attendanceSessions: scoredAtt.length,
        attendanceRate,
        assignmentsCount: courseAssignments.length,
        submissionsCount: courseSubs.length,
        taskRate,
      };
    });
  }, [courses, enrollments, studentById, attendanceRecords, assignments, submissions, trainerById]);

  const filteredBatchProgress = useMemo(() => {
    const term = (batchSearch || globalQuery).trim().toLowerCase();
    return batchProgressRows.filter((row) => {
      if (batchDeptFilter !== "all" && row.department !== batchDeptFilter) return false;
      if (batchTrainerFilter !== "all" && row.trainerId !== batchTrainerFilter) return false;
      if (batchScheduleFilter !== "all" && row.schedule !== batchScheduleFilter) return false;
      if (!term) return true;
      const hay = [row.courseName, row.courseCode, row.department, row.schedule, row.trainerName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(term);
    });
  }, [batchProgressRows, batchSearch, globalQuery, batchDeptFilter, batchTrainerFilter, batchScheduleFilter]);

  function openSessionModal(existingRow = null) {
    if (existingRow) {
      setEditingSessionId(existingRow.id);
      setSessionFormTrainerId(existingRow.trainer_id || "");
      setSessionFormDate(existingRow.dayIso || toLocalDateIso());
      setSessionFormStatus(existingRow.session_status || "present");
      setSessionFormLoginTime(toTimeInputValue(existingRow.login_at));
      setSessionFormLogoutTime(toTimeInputValue(existingRow.logout_at));
      setSessionFormNote(existingRow.note || "");
    } else {
      setEditingSessionId("");
      setSessionFormTrainerId(sessionTrainerFilter !== "all" ? sessionTrainerFilter : trainers[0]?.id || "");
      setSessionFormDate(toLocalDateIso());
      setSessionFormStatus("week_off");
      setSessionFormLoginTime("");
      setSessionFormLogoutTime("");
      setSessionFormNote("");
    }
    setSessionModalOpen(true);
  }

  async function handleSaveAdminTrainerSession(e) {
    e.preventDefault();
    if (!sessionFormTrainerId || !sessionFormDate || savingSessionEntry) return;
    setSavingSessionEntry(true);
    try {
      const cfg = TRAINER_SESSION_STATUSES.find((s) => s.id === sessionFormStatus);
      const isLeaveOnly = Boolean(cfg?.isLeave);
      const loginIso = !isLeaveOnly && sessionFormLoginTime
        ? new Date(`${sessionFormDate}T${sessionFormLoginTime}`).toISOString()
        : null;
      const logoutIso = !isLeaveOnly && sessionFormLogoutTime
        ? new Date(`${sessionFormDate}T${sessionFormLogoutTime}`).toISOString()
        : null;
      const durationSeconds =
        loginIso && logoutIso
          ? Math.max(0, Math.round((new Date(logoutIso).getTime() - new Date(loginIso).getTime()) / 1000))
          : null;

      const { data: userData } = await supabase.auth.getUser();
      const payload = {
        trainer_id: sessionFormTrainerId,
        attendance_date: sessionFormDate,
        session_status: sessionFormStatus,
        note: sessionFormNote.trim(),
        login_at: loginIso,
        logout_at: logoutIso,
        duration_seconds: durationSeconds,
        marked_by: userData?.user?.id || null,
      };
      if (editingSessionId) {
        const { error: updErr } = await supabase
          .from("trainer_sessions")
          .update(payload)
          .eq("id", editingSessionId);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from("trainer_sessions").insert(payload);
        if (insErr) throw insErr;
      }

      setSessionModalOpen(false);
      setEditingSessionId("");
      setSessionFormNote("");
      setSessionFormLoginTime("");
      setSessionFormLogoutTime("");
      onToast(`${cfg?.label || "Attendance"} ${editingSessionId ? "updated" : "saved"} for ${formatReadableDay(sessionFormDate)}.`);
      await loadReportsData();
    } catch (err) {
      onToast(err?.message || "Failed to save trainer attendance entry.");
    } finally {
      setSavingSessionEntry(false);
    }
  }

  async function handleDeleteTrainerSession(rowId) {
    if (!rowId || deletingSessionId) return;
    setDeletingSessionId(rowId);
    try {
      const { error: delErr } = await supabase.from("trainer_sessions").delete().eq("id", rowId);
      if (delErr) throw delErr;
      setSessions((prev) => prev.filter((item) => item.id !== rowId));
      onToast("Trainer session/attendance entry removed.");
    } catch (err) {
      onToast(err?.message || "Failed to delete entry.");
    } finally {
      setDeletingSessionId("");
    }
  }

  // Export handlers (respecting exact current filters)
  function getSessionsExportRows() {
    const header = ["Date", "Trainer Name", "Trainer Email", "Status", "Login Time", "Logout Time", "Session Duration", "Note"];
    const body = filteredSessions.map((r) => [
      r.dayIso || "—",
      r.trainerName,
      r.trainerEmail,
      r.statusLabel,
      r.login_at ? formatClockTime(r.login_at) : "—",
      r.logout_at ? formatClockTime(r.logout_at) : r.isActive ? "Active now" : "—",
      r.durationLabel,
      r.note || "—",
    ]);
    return [header, ...body];
  }

  function getAttendanceExportRows() {
    const header = ["Date", "Student Name", "Student Email", "Batch / Timing", "Course", "Status", "Class Progress", "Note"];
    const body = filteredAttendance.map((r) => [
      r.attendance_date,
      r.studentName,
      r.studentEmail,
      r.studentTiming,
      r.courseName,
      r.normalizedStatus.toUpperCase(),
      r.classCompleted ? "Classes Completed" : "In Progress",
      r.noteClean || "—",
    ]);
    return [header, ...body];
  }

  function getBatchProgressExportRows() {
    const header = [
      "Course / Batch",
      "Code",
      "Department",
      "Schedule",
      "Trainer",
      "Enrolled Students",
      "Classes Completed",
      "Completion %",
      "Attendance %",
      "Submissions",
    ];
    const body = filteredBatchProgress.map((r) => [
      r.courseName,
      r.courseCode,
      r.department,
      r.schedule,
      r.trainerName,
      r.enrolledCount,
      r.completedCount,
      `${r.completionRate}%`,
      r.attendanceRate === null ? "No logs" : `${r.attendanceRate}%`,
      r.assignmentsCount ? `${r.submissionsCount} / ${r.assignmentsCount * Math.max(1, r.enrolledCount)}` : "0 assignments",
    ]);
    return [header, ...body];
  }

  function exportDataset(kind, format) {
    const stamp = new Date().toISOString().slice(0, 10);
    let rows = [];
    let fileBase = "";
    let sheetName = "";
    if (kind === "sessions") {
      if (!filteredSessions.length) return onToast("No filtered trainer sessions to export.");
      rows = getSessionsExportRows();
      fileBase = `trainer-session-logs-${stamp}`;
      sheetName = "Trainer Sessions";
    } else if (kind === "attendance") {
      if (!filteredAttendance.length) return onToast("No filtered attendance logs to export.");
      rows = getAttendanceExportRows();
      fileBase = `student-attendance-logs-${stamp}`;
      sheetName = "Attendance Logs";
    } else {
      if (!filteredBatchProgress.length) return onToast("No filtered batch progress rows to export.");
      rows = getBatchProgressExportRows();
      fileBase = `batch-progress-report-${stamp}`;
      sheetName = "Batch Progress";
    }

    if (format === "csv") {
      downloadCsv(`${fileBase}.csv`, rows);
      onToast(`Downloaded ${rows.length - 1} row(s) as CSV.`);
    } else {
      downloadExcel(`${fileBase}.xls`, sheetName, rows);
      onToast(`Downloaded ${rows.length - 1} row(s) as Excel.`);
    }
  }

  const showSessions = activeSection === "all" || activeSection === "sessions";
  const showAttendance = activeSection === "all" || activeSection === "attendance";
  const showProgress = activeSection === "all" || activeSection === "progress";

  const activeTrainerSessionsCount = enrichedSessions.filter((s) => s.isActive).length;
  const overallAvgAttendance = useMemo(() => {
    const scored = enrichedAttendance.filter((a) => a.normalizedStatus !== "holiday");
    if (!scored.length) return 0;
    const ok = scored.filter((a) => a.normalizedStatus === "present" || a.normalizedStatus === "late").length;
    return Math.round((ok / scored.length) * 100);
  }, [enrichedAttendance]);

  return (
    <div className="admin-reports-root">
      <div className="page-heading flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Analytics &amp; Exports</div>
          <h1>Reports</h1>
          <p>
            Filterable logs and operational progress across trainer sessions, student attendance, and batch completion.
          </p>
        </div>
        <div className="heading-actions reports-heading-actions flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full xl:w-auto xl:justify-end">
          <div
            className="reports-section-switcher grid grid-cols-2 sm:inline-grid sm:grid-cols-4 gap-1.5 w-full sm:w-auto"
            role="group"
            aria-label="Report section switcher"
          >
            <button
              type="button"
              className={`reports-section-btn ${activeSection === "all" ? "active" : ""}`}
              onClick={() => setActiveSection("all")}
            >
              <Layers size={14} className="shrink-0" />
              <span>All Reports</span>
            </button>
            <button
              type="button"
              className={`reports-section-btn ${activeSection === "sessions" ? "active" : ""}`}
              onClick={() => setActiveSection("sessions")}
            >
              <Clock3 size={14} className="shrink-0" />
              <span>Trainer Sessions</span>
            </button>
            <button
              type="button"
              className={`reports-section-btn ${activeSection === "attendance" ? "active" : ""}`}
              onClick={() => setActiveSection("attendance")}
            >
              <CalendarCheck size={14} className="shrink-0" />
              <span>Attendance</span>
            </button>
            <button
              type="button"
              className={`reports-section-btn ${activeSection === "progress" ? "active" : ""}`}
              onClick={() => setActiveSection("progress")}
            >
              <BarChart3 size={14} className="shrink-0" />
              <span>Batch Progress</span>
            </button>
          </div>
          <button
            type="button"
            className="button primary justify-center whitespace-nowrap min-h-[40px] w-full sm:w-auto"
            onClick={loadReportsData}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} /> Refresh
          </button>
        </div>
      </div>

      {loadError && (
        <div className="card form-error" style={{ padding: "14px 18px" }} role="alert">
          {loadError}
        </div>
      )}

      {/* Summary KPI strip */}
      <div className="reports-kpi-grid grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="card admin-mini-stat storage-kpi-card">
          <span>Logged Trainer Sessions</span>
          <strong>{sessions.length}</strong>
          <KpiTimestampFooter />
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <span>Currently Active Trainers</span>
          <strong>{activeTrainerSessionsCount}</strong>
          <KpiTimestampFooter />
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <span>Attendance Log Entries</span>
          <strong>{attendanceRecords.length}</strong>
          <KpiTimestampFooter />
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <span>Campus Avg Attendance</span>
          <strong>{overallAvgAttendance}%</strong>
          <KpiTimestampFooter />
        </div>
      </div>

      {/* (a) Trainer Login/Logout & Session Duration Table */}
      {showSessions && (
        <section className="card data-panel full-panel report-section-card">
          <div className="panel-heading report-panel-header flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2>(a) Trainer Daily Attendance, Sessions &amp; Leave Logs</h2>
              <p>Tracks everyday trainer login/logout timestamps, duration, Week Off, Sick Leave, Casual Leave, and Half Day logs.</p>
            </div>
            <div className="report-session-header-actions flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                className="button compact justify-center min-h-[38px] w-full sm:w-auto"
                onClick={() => openSessionModal(null)}
              >
                <CalendarPlus size={14} /> <span>Mark Week Off / Leave</span>
              </button>
              <ExportButtons
                count={filteredSessions.length}
                onCsv={() => exportDataset("sessions", "csv")}
                onExcel={() => exportDataset("sessions", "excel")}
              />
            </div>
          </div>

          {sessionsTableMissing && (
            <div className="admin-warning-banner" role="status" style={{ marginBottom: "14px" }}>
              <ShieldAlert size={18} />
              <div>
                <strong>Trainer session tracking table not created yet</strong>
                <p>
                  Apply <code>supabase/migrations/20261216000000_credentials_calendar_and_trainer_sessions.sql</code> in Supabase to automatically record trainer login/logout timestamps.
                </p>
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <span className="badge green">Present: {filteredSessions.filter((r) => r.statusKey === "present").length}</span>
            <span className="badge rose">Leave: {filteredSessions.filter((r) => r.statusKey === "leave").length}</span>
            <span className="badge blue">Week Off: {filteredSessions.filter((r) => r.statusKey === "week_off").length}</span>
            <span className="badge rose">Sick Leave: {filteredSessions.filter((r) => r.statusKey === "sick_leave").length}</span>
            <span className="badge amber">Casual Leave: {filteredSessions.filter((r) => r.statusKey === "casual_leave").length}</span>
            <span className="badge amber">Half Day / Permission: {filteredSessions.filter((r) => r.statusKey === "half_day" || r.statusKey === "permission").length}</span>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-4">
            <label className="admin-filter-search w-full sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
              <Search size={15} />
              <input
                type="search"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Search trainer name or email…"
              />
            </label>
            <select
              className="admin-filter-select"
              value={sessionTrainerFilter}
              onChange={(e) => setSessionTrainerFilter(e.target.value)}
              aria-label="Filter trainer sessions by trainer"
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
              value={sessionStatusFilter}
              onChange={(e) => setSessionStatusFilter(e.target.value)}
              aria-label="Filter trainer sessions by status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Now</option>
              {TRAINER_SESSION_STATUSES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
            <input
              type="date"
              className="admin-filter-date"
              value={sessionDateFrom}
              onChange={(e) => setSessionDateFrom(e.target.value)}
              title="From login date"
              aria-label="Session from date"
            />
            <input
              type="date"
              className="admin-filter-date"
              value={sessionDateTo}
              onChange={(e) => setSessionDateTo(e.target.value)}
              title="To login date"
              aria-label="Session to date"
            />
          </div>

          {/* Mobile cards for (a) Trainer Daily Attendance, Sessions & Leave Logs */}
          <div className="md:hidden grid grid-cols-1 gap-3">
            {loading ? (
              <div className="storage-mobile-card text-center py-6">
                <span className="loading-inline">
                  <span className="loading-spinner sm" aria-hidden="true" />
                  Loading trainer session logs…
                </span>
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="storage-mobile-card text-center py-6 text-sm text-slate-500 dark:text-slate-400">
                No trainer attendance or leave logs recorded for the current filter.
              </div>
            ) : (
              filteredSessions.map((row) => (
                <article key={`m-sess-${row.id}`} className="storage-mobile-card report-mobile-card">
                  <div className="storage-mobile-head">
                    <div className="min-w-0">
                      <strong className="storage-mobile-subtitle block truncate">{row.trainerName}</strong>
                      <small className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {formatReadableDay(row.dayIso)} · {row.trainerEmail}
                      </small>
                    </div>
                    <span className={`badge shrink-0 ${row.statusBadge}`}>{row.statusLabel}</span>
                  </div>
                  <div className="storage-mobile-metrics report-mobile-metrics-3">
                    <div>
                      <span>Login</span>
                      <strong>{row.login_at ? formatClockTime(row.login_at) : "—"}</strong>
                    </div>
                    <div>
                      <span>Logout</span>
                      <strong>
                        {row.logout_at
                          ? formatClockTime(row.logout_at)
                          : row.isActive
                          ? "Active"
                          : "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Duration</span>
                      <strong>{row.durationSec !== null ? row.durationLabel : "—"}</strong>
                    </div>
                  </div>
                  {row.note ? (
                    <div className="report-mobile-note">
                      <span>Note:</span> {row.note}
                    </div>
                  ) : null}
                  <div className="storage-mobile-actions grid grid-cols-2 gap-2 pt-2.5">
                    <button
                      type="button"
                      className="button compact report-action-btn w-full justify-center min-h-[40px]"
                      onClick={() => openSessionModal(row)}
                      title="Edit status, times, or note"
                      aria-label={`Edit ${row.trainerName} entry`}
                    >
                      <Pencil size={15} /> <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="button compact danger report-action-btn w-full justify-center min-h-[40px]"
                      disabled={deletingSessionId === row.id}
                      onClick={() => handleDeleteTrainerSession(row.id)}
                      title="Delete this log entry"
                      aria-label={`Delete ${row.trainerName} entry`}
                    >
                      <Trash2 size={15} />{" "}
                      <span>{deletingSessionId === row.id ? "Deleting…" : "Delete"}</span>
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Trainer</th>
                  <th>Status</th>
                  <th>Login Time</th>
                  <th>Logout Time</th>
                  <th>Session Duration</th>
                  <th>Note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: "28px" }}>
                      <span className="loading-inline">
                        <span className="loading-spinner sm" aria-hidden="true" />
                        Loading trainer session logs…
                      </span>
                    </td>
                  </tr>
                ) : filteredSessions.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: "28px" }}>
                      No trainer attendance or leave logs recorded for the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredSessions.map((row) => (
                    <tr key={row.id}>
                      <td><strong>{formatReadableDay(row.dayIso)}</strong></td>
                      <td>
                        <div className="cred-student-cell">
                          <strong>{row.trainerName}</strong>
                          <small>{row.trainerEmail}</small>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${row.statusBadge}`}>
                          {row.statusLabel}
                        </span>
                      </td>
                      <td>{row.login_at ? formatClockTime(row.login_at) : "—"}</td>
                      <td>
                        {row.logout_at
                          ? formatClockTime(row.logout_at)
                          : row.isActive
                          ? "Still signed in"
                          : "—"}
                      </td>
                      <td>
                        {row.durationSec !== null ? (
                          <span className="report-duration-chip">
                            <Clock3 size={12} /> {row.durationLabel}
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
                            onClick={() => openSessionModal(row)}
                            title="Edit status, times, or note"
                            aria-label="Edit log entry"
                          >
                            <Pencil size={14} /> <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            className="button compact danger trainer-row-action-btn"
                            disabled={deletingSessionId === row.id}
                            onClick={() => handleDeleteTrainerSession(row.id)}
                            title="Delete this log entry"
                            aria-label="Delete log entry"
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
      )}

      {/* (b) Student Attendance Logs Table */}
      {showAttendance && (
        <section className="card data-panel full-panel report-section-card">
          <div className="panel-heading report-panel-header flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2>(b) Student Attendance Logs</h2>
              <p>Daily student attendance status across courses and batches ({filteredAttendance.length} records).</p>
            </div>
            <ExportButtons
              count={filteredAttendance.length}
              onCsv={() => exportDataset("attendance", "csv")}
              onExcel={() => exportDataset("attendance", "excel")}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <span className="badge green">Present: {filteredSessions.filter((r) => r.statusKey === "present").length}</span>
            <span className="badge rose">Leave: {filteredSessions.filter((r) => r.statusKey === "leave").length}</span>
            <span className="badge blue">Week Off: {filteredSessions.filter((r) => r.statusKey === "week_off").length}</span>
            <span className="badge rose">Sick Leave: {filteredSessions.filter((r) => r.statusKey === "sick_leave").length}</span>
            <span className="badge amber">Casual Leave: {filteredSessions.filter((r) => r.statusKey === "casual_leave").length}</span>
            <span className="badge amber">Half Day / Permission: {filteredSessions.filter((r) => r.statusKey === "half_day" || r.statusKey === "permission").length}</span>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-4">
            <label className="admin-filter-search w-full sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
              <Search size={15} />
              <input
                type="search"
                value={attSearch}
                onChange={(e) => setAttSearch(e.target.value)}
                placeholder="Search student, course, note, or date…"
              />
            </label>
            <select
              className="admin-filter-select"
              value={attStudentFilter}
              onChange={(e) => setAttStudentFilter(e.target.value)}
              aria-label="Filter attendance by student"
            >
              <option value="all">All Students</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name || s.email}
                </option>
              ))}
            </select>
            <select
              className="admin-filter-select"
              value={attCourseFilter}
              onChange={(e) => setAttCourseFilter(e.target.value)}
              aria-label="Filter attendance by course"
            >
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter attendance by status">
              {[
                { key: "all", label: "All", dot: "bg-indigo-500" },
                { key: "present", label: "Present", dot: "bg-emerald-500" },
                { key: "absent", label: "Absent", dot: "bg-rose-500" },
                { key: "late", label: "Late", dot: "bg-amber-400" },
                { key: "holiday", label: "Holiday", dot: "bg-purple-500" },
              ].map((pill) => {
                const active = attStatusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setAttStatusFilter(pill.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : pill.dot}`} aria-hidden="true" />
                    <span>{pill.label}</span>
                  </button>
                );
              })}
            </div>
            <input
              type="date"
              className="admin-filter-date"
              value={attDateFrom}
              onChange={(e) => setAttDateFrom(e.target.value)}
              aria-label="Attendance from date"
            />
            <input
              type="date"
              className="admin-filter-date"
              value={attDateTo}
              onChange={(e) => setAttDateTo(e.target.value)}
              aria-label="Attendance to date"
            />
          </div>

          {/* Mobile cards for (b) Student Attendance Logs */}
          <div className="md:hidden grid grid-cols-1 gap-3">
            {loading ? (
              <div className="storage-mobile-card text-center py-6">
                <span className="loading-inline">
                  <span className="loading-spinner sm" aria-hidden="true" />
                  Loading attendance logs…
                </span>
              </div>
            ) : filteredAttendance.length === 0 ? (
              <div className="storage-mobile-card text-center py-6 text-sm text-slate-500 dark:text-slate-400">
                No attendance records match the selected filters.
              </div>
            ) : (
              filteredAttendance.slice(0, 250).map((row) => {
                const badgeClass =
                  row.normalizedStatus === "present"
                    ? "green"
                    : row.normalizedStatus === "late"
                    ? "amber"
                    : row.normalizedStatus === "absent"
                    ? "rose"
                    : "blue";
                return (
                  <article key={`m-att-${row.id}`} className="storage-mobile-card report-mobile-card">
                    <div className="storage-mobile-head">
                      <div className="min-w-0">
                        <strong className="storage-mobile-subtitle block truncate">{row.studentName}</strong>
                        <small className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {row.attendance_date}
                          {row.studentTiming ? ` · ${row.studentTiming}` : ""}
                        </small>
                      </div>
                      <span className={`badge shrink-0 ${badgeClass}`}>
                        {row.normalizedStatus.toUpperCase()}
                      </span>
                    </div>
                    <div className="storage-mobile-metrics">
                      <div>
                        <span>Course / Batch</span>
                        <strong>
                          {row.courseName}
                          {row.courseCode ? ` (${row.courseCode})` : ""}
                        </strong>
                      </div>
                      <div>
                        <span>Class Status</span>
                        <strong>{row.classCompleted ? "Class Completed" : "Active"}</strong>
                      </div>
                    </div>
                    {row.noteClean ? (
                      <div className="report-mobile-note">
                        <span>Note:</span> {row.noteClean}
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Student</th>
                  <th>Course / Batch</th>
                  <th>Attendance Status</th>
                  <th>Class Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "28px" }}>
                      <span className="loading-inline">
                        <span className="loading-spinner sm" aria-hidden="true" />
                        Loading attendance logs…
                      </span>
                    </td>
                  </tr>
                ) : filteredAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "28px" }}>
                      No attendance records match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredAttendance.slice(0, 250).map((row) => {
                    const badgeClass =
                      row.normalizedStatus === "present"
                        ? "green"
                        : row.normalizedStatus === "late"
                        ? "amber"
                        : row.normalizedStatus === "absent"
                        ? "rose"
                        : "blue";
                    return (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.attendance_date}</strong>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <strong>{row.studentName}</strong>
                            <small>{row.studentTiming}</small>
                          </div>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <span>{row.courseName}</span>
                            {row.courseCode && <small>{row.courseCode}</small>}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${badgeClass}`}>
                            {row.normalizedStatus.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${row.classCompleted ? "green" : "blue"}`}>
                            {row.classCompleted ? "Class Completed" : "Active"}
                          </span>
                        </td>
                        <td style={{ maxWidth: "240px" }}>{row.noteClean || "—"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* (c) Batch Progress Table */}
      {showProgress && (
        <section className="card data-panel full-panel report-section-card">
          <div className="panel-heading report-panel-header flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2>(c) Batch &amp; Course Progress</h2>
              <p>Enrollment totals, class completion progress, attendance averages, and assignment velocity.</p>
            </div>
            <ExportButtons
              count={filteredBatchProgress.length}
              onCsv={() => exportDataset("progress", "csv")}
              onExcel={() => exportDataset("progress", "excel")}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <span className="badge green">Present: {filteredSessions.filter((r) => r.statusKey === "present").length}</span>
            <span className="badge rose">Leave: {filteredSessions.filter((r) => r.statusKey === "leave").length}</span>
            <span className="badge blue">Week Off: {filteredSessions.filter((r) => r.statusKey === "week_off").length}</span>
            <span className="badge rose">Sick Leave: {filteredSessions.filter((r) => r.statusKey === "sick_leave").length}</span>
            <span className="badge amber">Casual Leave: {filteredSessions.filter((r) => r.statusKey === "casual_leave").length}</span>
            <span className="badge amber">Half Day / Permission: {filteredSessions.filter((r) => r.statusKey === "half_day" || r.statusKey === "permission").length}</span>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-4">
            <label className="admin-filter-search w-full sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
              <Search size={15} />
              <input
                type="search"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search batch, course code, trainer…"
              />
            </label>
            <select
              className="admin-filter-select"
              value={batchDeptFilter}
              onChange={(e) => setBatchDeptFilter(e.target.value)}
              aria-label="Filter batch progress by department"
            >
              <option value="all">All Departments</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <select
              className="admin-filter-select"
              value={batchTrainerFilter}
              onChange={(e) => setBatchTrainerFilter(e.target.value)}
              aria-label="Filter batch progress by trainer"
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
              value={batchScheduleFilter}
              onChange={(e) => setBatchScheduleFilter(e.target.value)}
              aria-label="Filter batch progress by schedule"
            >
              <option value="all">All Schedules</option>
              {scheduleOptions.map((sch) => (
                <option key={sch} value={sch}>
                  {sch}
                </option>
              ))}
            </select>
          </div>

          {/* Mobile cards for (c) Batch & Course Progress */}
          <div className="md:hidden grid grid-cols-1 gap-3">
            {loading ? (
              <div className="storage-mobile-card text-center py-6">
                <span className="loading-inline">
                  <span className="loading-spinner sm" aria-hidden="true" />
                  Calculating batch progress…
                </span>
              </div>
            ) : filteredBatchProgress.length === 0 ? (
              <div className="storage-mobile-card text-center py-6 text-sm text-slate-500 dark:text-slate-400">
                No courses or batches match the current filter.
              </div>
            ) : (
              filteredBatchProgress.map((row) => (
                <article key={`m-batch-${row.id}`} className="storage-mobile-card report-mobile-card">
                  <div className="storage-mobile-head">
                    <div className="min-w-0">
                      <strong className="storage-mobile-subtitle block truncate">{row.courseName}</strong>
                      <small className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {row.courseCode} · {row.department}
                      </small>
                    </div>
                    <span className="report-duration-chip shrink-0">
                      <Users size={12} /> {row.enrolledCount}
                    </span>
                  </div>
                  <div className="storage-mobile-metrics">
                    <div>
                      <span>Trainer</span>
                      <strong>{row.trainerName}</strong>
                    </div>
                    <div>
                      <span>Schedule</span>
                      <strong>{row.schedule}</strong>
                    </div>
                  </div>
                  <div className="report-progress-cell">
                    <div className="report-progress-meta">
                      <strong>Class Completion: {row.completionRate}%</strong>
                      <small>
                        {row.completedCount}/{row.enrolledCount} done
                      </small>
                    </div>
                    <div className="report-progress-track">
                      <div
                        className="report-progress-fill"
                        style={{ width: `${row.completionRate}%` }}
                      />
                    </div>
                  </div>
                  <div className="storage-mobile-metrics">
                    <div>
                      <span>Attendance Rate</span>
                      <strong>
                        {row.attendanceRate === null
                          ? "No logs"
                          : `${row.attendanceRate}% (${row.attendanceSessions} logs)`}
                      </strong>
                    </div>
                    <div>
                      <span>Assignments</span>
                      <strong>
                        {row.assignmentsCount} task{row.assignmentsCount === 1 ? "" : "s"} ·{" "}
                        {row.submissionsCount} sub{row.taskRate !== null ? ` (${row.taskRate}%)` : ""}
                      </strong>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th>Batch / Course</th>
                  <th>Schedule &amp; Trainer</th>
                  <th>Enrolled</th>
                  <th>Class Completion</th>
                  <th>Attendance Rate</th>
                  <th>Assignments</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "28px" }}>
                      <span className="loading-inline">
                        <span className="loading-spinner sm" aria-hidden="true" />
                        Calculating batch progress…
                      </span>
                    </td>
                  </tr>
                ) : filteredBatchProgress.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "28px" }}>
                      No courses or batches match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredBatchProgress.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="cred-student-cell">
                          <strong>{row.courseName}</strong>
                          <small>
                            {row.courseCode} · {row.department}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="cred-student-cell">
                          <span>{row.trainerName}</span>
                          <small>{row.schedule}</small>
                        </div>
                      </td>
                      <td>
                        <span className="report-duration-chip">
                          <Users size={12} /> {row.enrolledCount}
                        </span>
                      </td>
                      <td>
                        <div className="report-progress-cell">
                          <div className="report-progress-meta">
                            <strong>{row.completionRate}%</strong>
                            <small>
                              {row.completedCount}/{row.enrolledCount} done
                            </small>
                          </div>
                          <div className="report-progress-track">
                            <div
                              className="report-progress-fill"
                              style={{ width: `${row.completionRate}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        {row.attendanceRate === null ? (
                          <span className="badge blue">No logs</span>
                        ) : (
                          <span
                            className={`badge ${
                              row.attendanceRate >= 80
                                ? "green"
                                : row.attendanceRate >= 60
                                ? "amber"
                                : "rose"
                            }`}
                          >
                            {row.attendanceRate}% ({row.attendanceSessions} logs)
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="cred-student-cell">
                          <span>
                            {row.assignmentsCount} task{row.assignmentsCount === 1 ? "" : "s"}
                          </span>
                          <small>
                            {row.submissionsCount} submission{row.submissionsCount === 1 ? "" : "s"}
                            {row.taskRate !== null ? ` (${row.taskRate}%)` : ""}
                          </small>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {sessionModalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingSessionEntry) setSessionModalOpen(false);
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
                  <h2>{editingSessionId ? "Edit Trainer Attendance / Leave" : "Mark Trainer Week Off / Leave"}</h2>
                  <p>Record or update Week Off, Sick Leave, Casual Leave, Half Day, Permission, or Present entry.</p>
                </div>
              </div>
              <button
                type="button"
                className="quiet-icon"
                onClick={() => !savingSessionEntry && setSessionModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-form" onSubmit={handleSaveAdminTrainerSession}>
              <label className="form-field">
                <span>Trainer *</span>
                <select
                  required
                  value={sessionFormTrainerId}
                  onChange={(e) => setSessionFormTrainerId(e.target.value)}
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
                  value={sessionFormDate}
                  onChange={(e) => setSessionFormDate(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span>Status / Type *</span>
                <select
                  required
                  value={sessionFormStatus}
                  onChange={(e) => setSessionFormStatus(e.target.value)}
                >
                  {TRAINER_SESSION_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>

              {!TRAINER_SESSION_STATUSES.find((s) => s.id === sessionFormStatus)?.isLeave && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "12px" }}>
                  <label className="form-field">
                    <span>Login Time (optional)</span>
                    <input
                      type="time"
                      value={sessionFormLoginTime}
                      onChange={(e) => setSessionFormLoginTime(e.target.value)}
                    />
                  </label>
                  <label className="form-field">
                    <span>Logout Time (optional)</span>
                    <input
                      type="time"
                      value={sessionFormLogoutTime}
                      onChange={(e) => setSessionFormLogoutTime(e.target.value)}
                    />
                  </label>
                </div>
              )}

              <label className="form-field">
                <span>Note / Reason (optional)</span>
                <textarea
                  rows={2}
                  value={sessionFormNote}
                  onChange={(e) => setSessionFormNote(e.target.value)}
                  placeholder="e.g. Approved Sunday week off, Sick leave medical note…"
                />
              </label>

              <div className="form-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setSessionModalOpen(false)}
                  disabled={savingSessionEntry}
                >
                  Cancel
                </button>
                <button type="submit" className="button primary" disabled={savingSessionEntry}>
                  {savingSessionEntry ? "Saving…" : "Save Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
