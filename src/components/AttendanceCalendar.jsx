import React, { useState, useMemo } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CheckCircle2,
  Download,
  XCircle,
  AlertCircle,
  Plus,
  Pencil,
  Trash2,
  Users,
  GraduationCap,
  Filter,
  List,
  Lock,
  Search,
  Sparkles,
} from "lucide-react";
import { isHolidayRecord, normalizeAttendanceStatus, cleanAttendanceNote, computeCohortAttendanceRate, getStudentBatchType, getBatchScheduleLabel, isScheduledAttendanceDay, isWeekendStudentOffDay } from "../lib/attendanceUtils.js";
import { isAttendanceLockedForStudent } from "../lib/courseUtils.js";
import { downloadCsv, formatStudentCode, matchesStudentQuery } from "../lib/exportUtils.js";

const DAYS_OF_WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function padZero(num) {
  return String(num).padStart(2, "0");
}

function formatDateString(year, month, day) {
  return `${year}-${padZero(month + 1)}-${padZero(day)}`;
}

export default function AttendanceCalendar({
  records = [],
  students = [],
  courses = [],
  enrollments = [],
  studentId = null,
  isAdmin = false,
  onEditRecord,
  onDeleteRecord,
  onAddRecord,
  onToast = null,
}) {
  const today = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDate] = useState(() =>
    formatDateString(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const [viewMode, setViewMode] = useState("calendar"); // 'calendar' | 'list'
  const [selectedStudentFilter, setSelectedStudentFilter] = useState("all");
  const [selectedCourseFilter, setSelectedCourseFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusPillFilter, setStatusPillFilter] = useState("all"); // all | present | absent | pending | late | holiday

  const studentsById = useMemo(
    () => Object.fromEntries(students.map((s) => [s.id, s])),
    [students]
  );
  const coursesById = useMemo(
    () => Object.fromEntries(courses.map((c) => [c.id, c])),
    [courses]
  );

  // Month navigation
  function handlePrevMonth() {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  }

  function handleToday() {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(formatDateString(now.getFullYear(), now.getMonth(), now.getDate()));
  }

  const activeStudents = useMemo(() => {
    if (!isAdmin) return students;
    return students.filter(
      (s) =>
        !isAttendanceLockedForStudent({
          enrollments,
          studentId: s.id,
          courseId: selectedCourseFilter === "all" ? null : selectedCourseFilter,
          student: s,
          students,
        })
    );
  }, [isAdmin, students, enrollments, selectedCourseFilter]);

  const activeStudentIdsSet = useMemo(
    () => new Set(activeStudents.map((s) => s.id)),
    [activeStudents]
  );

  // Filter records by student (excluding class-completed students for Admin Attendance tab), course, search, and status pill
  const baseScopedRecords = useMemo(() => {
    const q = searchQuery.trim();
    return records.filter((r) => {
      if (isAdmin && !activeStudentIdsSet.has(r.student_id)) {
        return false;
      }
      if (selectedStudentFilter !== "all" && r.student_id !== selectedStudentFilter) {
        return false;
      }
      if (selectedCourseFilter !== "all" && r.course_id !== selectedCourseFilter) {
        return false;
      }
      if (q) {
        const student = studentsById[r.student_id];
        const course = coursesById[r.course_id];
        const extra = [course?.name || "", course?.code || "", r.attendance_date || "", cleanAttendanceNote(r.note) || ""];
        const matched = student
          ? matchesStudentQuery(student, q, "", extra)
          : extra.join(" ").toLowerCase().includes(q.toLowerCase());
        if (!matched) return false;
      }
      return true;
    });
  }, [records, isAdmin, activeStudentIdsSet, selectedStudentFilter, selectedCourseFilter, searchQuery, studentsById, coursesById]);

  const filteredRecords = useMemo(() => {
    if (statusPillFilter === "all" || statusPillFilter === "pending") return baseScopedRecords;
    return baseScopedRecords.filter((r) => normalizeAttendanceStatus(r) === statusPillFilter);
  }, [baseScopedRecords, statusPillFilter]);

  const pendingStudentsForSelectedDate = useMemo(() => {
    if (!isAdmin) return [];
    const markedIdsOnDate = new Set(
      records
        .filter((r) => r.attendance_date === selectedDate && (selectedCourseFilter === "all" || r.course_id === selectedCourseFilter))
        .map((r) => r.student_id)
    );
    const q = searchQuery.trim();
    return activeStudents.filter((s) => {
      if (selectedStudentFilter !== "all" && s.id !== selectedStudentFilter) return false;
      if (!isScheduledAttendanceDay(s, selectedDate)) return false;
      if (markedIdsOnDate.has(s.id)) return false;
      if (q && !matchesStudentQuery(s, q)) return false;
      return true;
    });
  }, [isAdmin, activeStudents, records, selectedDate, selectedCourseFilter, selectedStudentFilter, searchQuery]);

  // Map of records by 'YYYY-MM-DD'
  const recordsByDate = useMemo(() => {
    const map = new Map();
    filteredRecords.forEach((record) => {
      const dateKey = record.attendance_date;
      if (!map.has(dateKey)) {
        map.set(dateKey, []);
      }
      map.get(dateKey).push(record);
    });
    return map;
  }, [filteredRecords]);

  // Attendance metrics for the active filter & viewed month
  const metrics = useMemo(() => {
    const monthPrefix = `${currentYear}-${padZero(currentMonth + 1)}-`;
    const monthRecords = filteredRecords.filter((r) =>
      String(r.attendance_date || "").startsWith(monthPrefix)
    );
    const metricSource = monthRecords.length > 0 ? monthRecords : filteredRecords;
    let present = 0;
    let absent = 0;
    let late = 0;
    let holiday = 0;
    metricSource.forEach((r) => {
      const status = normalizeAttendanceStatus(r);
      if (status === "present") present++;
      else if (status === "absent") absent++;
      else if (status === "late") late++;
      else if (status === "holiday") holiday++;
    });
    const scopedStudentIds =
      selectedStudentFilter !== "all"
        ? [selectedStudentFilter]
        : isAdmin
        ? activeStudents.map((s) => s.id)
        : studentId
        ? [studentId]
        : [];
    const rate = computeCohortAttendanceRate(scopedStudentIds, metricSource);
    return { present, absent, late, holiday, total: metricSource.length, rate };
  }, [filteredRecords, currentYear, currentMonth, selectedStudentFilter, isAdmin, activeStudents, studentId]);

  // Calendar matrix calculation
  const calendarCells = useMemo(() => {
    const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();
    const daysInCurrentMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    const cells = [];

    // Prev month overflow days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i;
      const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
      const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;
      cells.push({
        day,
        dateKey: formatDateString(prevYear, prevMonth, day),
        isCurrentMonth: false,
      });
    }

    // Current month days
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      cells.push({
        day,
        dateKey: formatDateString(currentYear, currentMonth, day),
        isCurrentMonth: true,
      });
    }

    // Next month overflow days to complete 35 or 42 grid cells
    const remaining = 7 - (cells.length % 7);
    if (remaining < 7) {
      for (let day = 1; day <= remaining; day++) {
        const nextMonth = currentMonth === 11 ? 0 : currentMonth + 1;
        const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
        cells.push({
          day,
          dateKey: formatDateString(nextYear, nextMonth, day),
          isCurrentMonth: false,
        });
      }
    }

    return cells;
  }, [currentYear, currentMonth]);

  const selectedDateRecords = recordsByDate.get(selectedDate) || [];
  const todayKey = formatDateString(today.getFullYear(), today.getMonth(), today.getDate());
  const activeFilteredStudentId = studentId || (selectedStudentFilter !== "all" ? selectedStudentFilter : null);
  const activeFilteredStudentObj = activeFilteredStudentId ? studentsById[activeFilteredStudentId] : null;
  const filteredStudentCompleted = Boolean(
    activeFilteredStudentId &&
    isAttendanceLockedForStudent({
      enrollments,
      studentId: activeFilteredStudentId,
      courseId: selectedCourseFilter,
      students,
    })
  );
  const filteredStudentWeekendOff = Boolean(
    activeFilteredStudentObj && isWeekendStudentOffDay(activeFilteredStudentObj, selectedDate)
  );
  const filteredStudentOffSchedule = Boolean(
    activeFilteredStudentObj && !isScheduledAttendanceDay(activeFilteredStudentObj, selectedDate) && !filteredStudentWeekendOff
  );

  function renderDayRecordBadge(record) {
    const st = normalizeAttendanceStatus(record);
    const student = studentsById[record.student_id];
    const name = student?.full_name || student?.email?.split("@")[0] || "Student";
    const course = coursesById[record.course_id];
    const displayNote = cleanAttendanceNote(record.note);

    return (
      <div
        key={record.id}
        className={`cal-status-chip ${st}`}
        title={`${name} - ${st.toUpperCase()}${course ? ` (${course.code})` : ""}${displayNote ? `: ${displayNote}` : ""}`}
      >
        <span className="cal-chip-dot" />
        <span className="cal-chip-label">
          {st === "holiday" ? "HOLIDAY" : (isAdmin ? `${name.split(" ")[0]}: ${st}` : st)}
        </span>
      </div>
    );
  }

  return (
    <div className="attendance-calendar-root">
      {/* Top Controls & Filter Bar */}
      <div className="attendance-cal-toolbar card">
        <div className="cal-month-nav">
          <button
            type="button"
            className="button compact icon-button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <h2 className="cal-month-title">
            {MONTH_NAMES[currentMonth]} {currentYear}
          </h2>
          <button
            type="button"
            className="button compact icon-button"
            onClick={handleNextMonth}
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="button compact"
            onClick={handleToday}
            style={{ marginLeft: "6px" }}
          >
            Today
          </button>
        </div>

        {/* Filters */}
        <div className="cal-filter-group flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {isAdmin && activeStudents.length > 0 && (
            <div className="cal-select-wrap">
              <Users size={13} className="select-icon" />
              <select
                value={activeStudents.some((s) => s.id === selectedStudentFilter) ? selectedStudentFilter : "all"}
                onChange={(e) => setSelectedStudentFilter(e.target.value)}
                className="cal-select"
                aria-label="Filter by student"
              >
                <option value="all">Active Students ({activeStudents.length})</option>
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.email} · {getBatchScheduleLabel(s)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {courses.length > 0 && (
            <div className="cal-select-wrap">
              <GraduationCap size={13} className="select-icon" />
              <select
                value={selectedCourseFilter}
                onChange={(e) => setSelectedCourseFilter(e.target.value)}
                className="cal-select"
                aria-label="Filter by course"
              >
                <option value="all">All Courses ({courses.length})</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Quick Search */}
          <label className="search-box min-w-[200px] flex-1 lg:max-w-[260px]" style={{ margin: 0 }}>
            <Search size={14} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, or course…"
              aria-label="Search attendance by student name or ID"
            />
          </label>

          {/* One-Click CSV Download */}
          <button
            type="button"
            className="button compact"
            onClick={() => {
              if (statusPillFilter === "pending" && isAdmin) {
                if (!pendingStudentsForSelectedDate.length) {
                  onToast?.("No pending attendance rows to export.");
                  return;
                }
                const header = ["Date", "Student ID", "Student Name", "Email", "Schedule", "Status"];
                const rows = pendingStudentsForSelectedDate.map((s) => [
                  selectedDate,
                  formatStudentCode(s),
                  s.full_name || "Student",
                  s.email || "",
                  getBatchScheduleLabel(s),
                  "Pending",
                ]);
                downloadCsv(`learnforge-attendance-pending-${selectedDate}.csv`, [header, ...rows]);
                onToast?.(`Exported ${rows.length} pending attendance row(s) to CSV.`);
                return;
              }
              if (!filteredRecords.length) {
                onToast?.("No matching attendance records to export.");
                return;
              }
              const header = ["Date", "Student ID", "Student Name", "Email", "Course", "Status", "Note"];
              const rows = filteredRecords.map((r) => {
                const st = studentsById[r.student_id];
                const course = coursesById[r.course_id];
                return [
                  r.attendance_date || "",
                  formatStudentCode(st || { id: r.student_id }),
                  st?.full_name || st?.email || "Student",
                  st?.email || "",
                  course ? `${course.code} · ${course.name}` : "Campus-wide",
                  normalizeAttendanceStatus(r).toUpperCase(),
                  cleanAttendanceNote(r.note) || "",
                ];
              });
              downloadCsv(`learnforge-attendance-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
              onToast?.(`Exported ${rows.length} attendance record(s) to CSV.`);
            }}
            title="Download filtered attendance table as CSV"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>

          {/* View Mode Toggle */}
          <div className="cal-view-toggle">
            <button
              type="button"
              className={`toggle-btn ${viewMode === "calendar" ? "active" : ""}`}
              onClick={() => setViewMode("calendar")}
              title="Calendar Grid View"
            >
              <CalendarIcon size={14} />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              className={`toggle-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => setViewMode("list")}
              title="List View"
            >
              <List size={14} />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Clickable Status Filter Pills */}
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter attendance by status">
        {[
          { key: "all", label: "All", count: baseScopedRecords.length, dot: "bg-indigo-500" },
          { key: "present", label: "Present", count: baseScopedRecords.filter((r) => normalizeAttendanceStatus(r) === "present").length, dot: "bg-emerald-500" },
          { key: "absent", label: "Absent", count: baseScopedRecords.filter((r) => normalizeAttendanceStatus(r) === "absent").length, dot: "bg-rose-500" },
          ...(isAdmin ? [{ key: "pending", label: `Pending (${selectedDate})`, count: pendingStudentsForSelectedDate.length, dot: "bg-amber-500" }] : []),
          { key: "late", label: "Late", count: baseScopedRecords.filter((r) => normalizeAttendanceStatus(r) === "late").length, dot: "bg-amber-400" },
          { key: "holiday", label: "Holiday", count: baseScopedRecords.filter((r) => normalizeAttendanceStatus(r) === "holiday").length, dot: "bg-purple-500" },
        ].map((pill) => {
          const active = statusPillFilter === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setStatusPillFilter(pill.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : pill.dot}`} aria-hidden="true" />
              <span>{pill.label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Metrics Summary Strip */}
      <div className="attendance-cal-metrics">
        <div className="cal-metric-chip present">
          <CheckCircle2 size={15} />
          <span>Present: <strong>{metrics.present}</strong></span>
        </div>
        <div className="cal-metric-chip absent">
          <XCircle size={15} />
          <span>Absent: <strong>{metrics.absent}</strong></span>
        </div>
        <div className="cal-metric-chip late">
          <AlertCircle size={15} />
          <span>Late: <strong>{metrics.late}</strong></span>
        </div>
        <div className="cal-metric-chip holiday">
          <Sparkles size={15} />
          <span>Holiday: <strong>{metrics.holiday}</strong></span>
        </div>
        <div className="cal-metric-chip rate">
          <Clock3 size={15} />
          <span>{MONTH_NAMES[currentMonth].slice(0, 3)} Attendance: <strong>{metrics.rate}%</strong></span>
        </div>
      </div>

      {filteredStudentCompleted && (
        <div className="card cal-completed-banner">
          <div className="cal-completed-banner-text">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>Class Completed — Attendance marking is closed for this selection.</span>
          </div>
          <span className="badge green" style={{ fontSize: "11px" }}>
            <Lock size={11} /> Locked
          </span>
        </div>
      )}

      {viewMode === "calendar" ? (
        <>
          {/* Main Calendar Grid */}
          <div className="attendance-cal-card card">
            {/* Days Header */}
            <div className="cal-grid-header">
              {DAYS_OF_WEEK.map((day) => (
                <div key={day} className="cal-header-cell">
                  {day}
                </div>
              ))}
            </div>

            {/* Days Body */}
            <div className="cal-grid-body">
              {calendarCells.map((cell) => {
                const dayRecords = recordsByDate.get(cell.dateKey) || [];
                const isSelected = selectedDate === cell.dateKey;
                const isToday = todayKey === cell.dateKey;

                return (
                  <div
                    key={cell.dateKey}
                    className={`cal-day-cell ${cell.isCurrentMonth ? "" : "other-month"} ${isSelected ? "selected" : ""} ${isToday ? "today" : ""}`}
                    onClick={() => setSelectedDate(cell.dateKey)}
                    tabIndex={0}
                    role="button"
                    aria-label={`${cell.dateKey}, ${dayRecords.length} attendance records`}
                  >
                    <div className="cal-day-header">
                      <span className={`cal-day-num ${isToday ? "today-badge" : ""}`}>
                        {cell.day}
                      </span>
                      {dayRecords.length > 0 && (
                        <span className="cal-records-count">
                          {dayRecords.length}
                        </span>
                      )}
                    </div>

                    <div className="cal-day-content">
                      {dayRecords.slice(0, 3).map(renderDayRecordBadge)}
                      {dayRecords.length > 3 && (
                        <div className="cal-more-chip">
                          +{dayRecords.length - 3} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Day Inspector Sheet */}
          <div className="cal-day-inspector card">
            <div className="panel-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span className="portal-item-icon test">
                  <CalendarIcon size={16} />
                </span>
                <div>
                  <h3>
                    Attendance for {new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(new Date(`${selectedDate}T12:00:00`))}
                  </h3>
                  <small style={{ color: "var(--muted)" }}>
                    {selectedDateRecords.length} student record{selectedDateRecords.length === 1 ? "" : "s"} on this date
                  </small>
                </div>
              </div>

              {isAdmin && onAddRecord && (
                <div className="cal-inspector-head-actions">
                  <button
                    type="button"
                    className="button compact cal-holiday-btn"
                    disabled={filteredStudentCompleted}
                    onClick={() => onAddRecord(selectedDate, "holiday", activeFilteredStudentId || "", selectedCourseFilter !== "all" ? selectedCourseFilter : "")}
                    title={filteredStudentCompleted ? "Class completed — attendance locked" : "Mark this date as a Holiday"}
                  >
                    <Sparkles size={13} />
                    <span>Declare Holiday</span>
                  </button>
                  <button
                    type="button"
                    className="button primary compact cal-mark-btn"
                    disabled={filteredStudentCompleted || filteredStudentOffSchedule}
                    onClick={() =>
                      onAddRecord(
                        selectedDate,
                        filteredStudentWeekendOff ? "holiday" : "present",
                        activeFilteredStudentId || "",
                        selectedCourseFilter !== "all" ? selectedCourseFilter : ""
                      )
                    }
                    title={
                      filteredStudentCompleted
                        ? "Class completed — attendance locked"
                        : filteredStudentWeekendOff
                        ? "Weekend batch student off-day (Mon–Fri) — click to mark Holiday due to Weekend"
                        : filteredStudentOffSchedule
                        ? `Off-schedule day for ${getBatchScheduleLabel(activeFilteredStudentObj)}`
                        : "Mark attendance for this date"
                    }
                  >
                    {filteredStudentCompleted ? <Lock size={13} /> : <Plus size={13} />}
                    <span>
                      {filteredStudentCompleted
                        ? "Class Completed"
                        : filteredStudentWeekendOff
                        ? "Mark Holiday (Weekend)"
                        : filteredStudentOffSchedule
                        ? "Off-Schedule Day"
                        : "Mark Attendance"}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {selectedDateRecords.length > 0 ? (
              <div className="cal-inspector-list">
                {selectedDateRecords.map((record) => {
                  const student = studentsById[record.student_id];
                  const course = coursesById[record.course_id];
                  const st = normalizeAttendanceStatus(record);
                  const displayNote = cleanAttendanceNote(record.note);
                  const isRowCompleted = isAttendanceLockedForStudent({
                    enrollments,
                    studentId: record.student_id,
                    courseId: record.course_id,
                    student,
                    students,
                  });

                  return (
                    <div className={`cal-inspector-row is-${st}`} key={record.id}>
                      <div className="inspector-student">
                        <span className="student-avatar">
                          {(student?.full_name || student?.email || "ST")
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((p) => p[0])
                            .join("")
                            .toUpperCase()}
                        </span>
                        <div className="inspector-student-copy">
                          <strong>{student?.full_name || student?.email || "Student"}</strong>
                          <small>{student?.email || ""}</small>
                        </div>
                      </div>

                      <div className="inspector-course">
                        <span className="course-code-badge">
                          {course ? course.code : "Campus-wide"}
                        </span>
                        <span className="inspector-course-name">{course ? course.name : "General Class"}</span>
                        {isRowCompleted && (
                          <span className="badge green" style={{ fontSize: "10.5px", padding: "2px 6px" }}>
                            <CheckCircle2 size={10} /> Class Completed
                          </span>
                        )}
                      </div>

                      <div className="inspector-status">
                        <span className={`cohort-status-pill cal-status-pill is-${st}`}>
                          {st === "present" ? <CheckCircle2 size={13} /> : st === "absent" ? <XCircle size={13} /> : st === "holiday" ? <Sparkles size={13} /> : <AlertCircle size={13} />}
                          <span>{st === "holiday" ? "HOLIDAY" : st.toUpperCase()}</span>
                        </span>
                      </div>

                      {displayNote && (
                        <div className={`inspector-note ${st === "holiday" ? "is-holiday" : ""}`} title={displayNote}>
                          {st === "holiday" && <Sparkles size={12} className="shrink-0" />}
                          <span>Note: {displayNote}</span>
                        </div>
                      )}

                      {isAdmin && (
                        <div className="inspector-actions">
                          {isRowCompleted ? (
                            <span className="badge green cal-locked-pill" title="Class completed — attendance locked">
                              <Lock size={11} /> Locked
                            </span>
                          ) : onEditRecord ? (
                            <button
                              type="button"
                              className="button compact"
                              onClick={() => onEditRecord(record)}
                              title="Edit record"
                            >
                              <Pencil size={12} />
                              <span>Edit</span>
                            </button>
                          ) : null}
                          {onDeleteRecord && (
                            <button
                              type="button"
                              className="button compact danger"
                              onClick={() => onDeleteRecord(record)}
                              title="Delete record"
                            >
                              <Trash2 size={12} />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="cal-inspector-empty">
                <Clock3 size={20} />
                <span>No attendance records logged for this date.</span>
                {isAdmin && onAddRecord && !filteredStudentCompleted && !filteredStudentOffSchedule && (
                  <button
                    type="button"
                    className="button compact"
                    onClick={() => onAddRecord(selectedDate, "present", activeFilteredStudentId || "", selectedCourseFilter !== "all" ? selectedCourseFilter : "")}
                    style={{ marginTop: "8px" }}
                  >
                    <Plus size={12} /> Record Attendance for {selectedDate}
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        /* Tabular List View */
        <div className="card cal-list-panel p-3.5 sm:p-4">
          {statusPillFilter === "pending" && isAdmin ? (
            pendingStudentsForSelectedDate.length > 0 ? (
              <div className="cal-inspector-list">
                {pendingStudentsForSelectedDate.map((student) => (
                  <div className="cal-inspector-row" key={student.id}>
                    <div className="cal-list-date-chip">
                      <CalendarIcon size={13} className="shrink-0" />
                      <span>{selectedDate}</span>
                    </div>
                    <div className="inspector-student">
                      <span className="student-avatar">
                        {(student.full_name || student.email || "ST")
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      <div className="inspector-student-copy">
                        <strong>{student.full_name || student.email || "Student"}</strong>
                        <small>{formatStudentCode(student)} · {student.email || ""}</small>
                      </div>
                    </div>
                    <div className="inspector-status">
                      <span className="badge amber"><i aria-hidden="true" /> Pending</span>
                    </div>
                    {onAddRecord && (
                      <div className="inspector-actions">
                        <button
                          type="button"
                          className="button compact primary"
                          onClick={() => onAddRecord(selectedDate, "present", student.id, selectedCourseFilter !== "all" ? selectedCourseFilter : "")}
                        >
                          <Plus size={12} /> Mark
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="cal-empty-day" style={{ padding: "28px" }}>
                <CheckCircle2 size={18} />
                <span>All scheduled students have attendance marked for {selectedDate}.</span>
              </div>
            )
          ) : filteredRecords.length > 0 ? (
            <div className="cal-inspector-list">
              {filteredRecords.map((record) => {
                const student = studentsById[record.student_id];
                const course = coursesById[record.course_id];
                const st = normalizeAttendanceStatus(record);
                const displayNote = cleanAttendanceNote(record.note);
                const isRowCompleted = isAttendanceLockedForStudent({
                  enrollments,
                  studentId: record.student_id,
                  courseId: record.course_id,
                  student,
                  students,
                });

                return (
                  <div className={`cal-inspector-row is-${st}`} key={record.id}>
                    <div className="cal-list-date-chip">
                      <CalendarIcon size={13} className="shrink-0" />
                      <span>{record.attendance_date}</span>
                    </div>

                    <div className="inspector-student">
                      <span className="student-avatar">
                        {(student?.full_name || student?.email || "ST")
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      <div className="inspector-student-copy">
                        <strong>{student?.full_name || student?.email || "Student"}</strong>
                        <small>{student?.email || ""}</small>
                      </div>
                    </div>

                    <div className="inspector-course">
                      <span className="course-code-badge">
                        {course ? course.code : "General"}
                      </span>
                      <span className="inspector-course-name">{course ? course.name : "Campus-wide"}</span>
                      {isRowCompleted && (
                        <span className="badge green" style={{ fontSize: "10.5px", padding: "2px 6px" }}>
                          <CheckCircle2 size={10} /> Class Completed
                        </span>
                      )}
                    </div>

                    <div className="inspector-status">
                      <span className={`cohort-status-pill cal-status-pill is-${st}`}>
                        {st === "present" ? <CheckCircle2 size={13} /> : st === "holiday" ? <Sparkles size={13} /> : st === "absent" ? <XCircle size={13} /> : <AlertCircle size={13} />}
                        <span>{st.toUpperCase()}</span>
                      </span>
                    </div>

                    {displayNote && (
                      <div className={`inspector-note ${st === "holiday" ? "is-holiday" : ""}`} title={displayNote}>
                        {st === "holiday" && <Sparkles size={12} className="shrink-0" />}
                        <span>Note: {displayNote}</span>
                      </div>
                    )}

                    {isAdmin && (
                      <div className="inspector-actions">
                        {isRowCompleted ? (
                          <span className="badge green cal-locked-pill" title="Class completed — attendance locked">
                            <Lock size={11} /> Locked
                          </span>
                        ) : onEditRecord ? (
                          <button
                            type="button"
                            className="button compact"
                            onClick={() => onEditRecord(record)}
                          >
                            <Pencil size={12} />
                            <span>Edit</span>
                          </button>
                        ) : null}
                        {onDeleteRecord && (
                          <button
                            type="button"
                            className="button compact danger"
                            onClick={() => onDeleteRecord(record)}
                          >
                            <Trash2 size={12} />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="admin-no-submissions">
              <Clock3 size={18} />
              <span>No attendance records found matching filters.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

