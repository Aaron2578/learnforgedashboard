import { describe, expect, it } from "vitest";
import {
  DEFAULT_ACTIVITY_SETTINGS,
  getStrictSampleQuizJsonText,
  normalizeActivitySettings,
  validateActivityQuizJson,
} from "../activityQuizUtils.js";
import {
  computeCohortAttendanceRate,
  computeStudentAttendanceRate,
  isHolidayRecord,
  isScheduledAttendanceDay,
  normalizeAttendanceStatus,
  prepareAttendancePayload,
} from "../attendanceUtils.js";
import {
  getCourseLabRecommendations,
  isAttendanceLockedForStudent,
  isInternshipCourse,
  isItCourse,
  isSapCourse,
} from "../courseUtils.js";
import { csvCell, formatDurationSeconds } from "../exportUtils.js";
import { groupTaskRecords, isNoteRecord, isTaskRecord } from "../notesTasksUtils.js";
import { formatQueryDiagnostics, guardQueryResult } from "../queryDiagnostics.js";
import { detectStandaloneMode, shouldOfferPwaPrompt } from "../pwaInstall.js";
import { getSampleQuizJsonText, validateAndNormalizeQuizJson } from "../quizUtils.js";

describe("activityQuizUtils strict JSON validation", () => {
  it("accepts the built-in strict 3-option sample quiz", () => {
    const res = validateActivityQuizJson(getStrictSampleQuizJsonText());
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.quiz.questions).toHaveLength(3);
  });

  it("rejects empty text and syntax errors with line numbers", () => {
    expect(validateActivityQuizJson("").valid).toBe(false);
    const badSyntax = validateActivityQuizJson('{\n  "title": "Demo",\n  "questions": [\n');
    expect(badSyntax.valid).toBe(false);
    expect(badSyntax.errors[0].line).toBeGreaterThanOrEqual(1);
  });

  it("rejects questions without 3 options or duplicate ids", () => {
    const invalidJson = JSON.stringify({
      title: "Check Quiz",
      questions: [
        { id: "q1", question: "First?", options: ["A", "B"], correctIndex: 0 },
        { id: "q1", question: "Second?", options: ["X", "Y", "Z"], correctIndex: 1 },
      ],
    });
    const res = validateActivityQuizJson(invalidJson);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("clamps activity settings to safe bounds", () => {
    const norm = normalizeActivitySettings({
      timerMinutes: 999,
      passThreshold: -10,
      maxViolations: 0,
      cameraRequired: true,
    });
    expect(norm.timerMinutes).toBe(360);
    expect(norm.passThreshold).toBe(1);
    expect(norm.maxViolations).toBe(1);
    expect(norm.cameraRequired).toBe(true);
    expect(normalizeActivitySettings({}, true).enabled).toBe(true);
    expect(DEFAULT_ACTIVITY_SETTINGS.passThreshold).toBe(60);
  });
});

describe("quizUtils standard proctored test validation", () => {
  it("validates sample quiz JSON cleanly", () => {
    const res = validateAndNormalizeQuizJson(getSampleQuizJsonText());
    expect(res.valid).toBe(true);
    expect(res.questions).toHaveLength(5);
  });

  it("rejects non-array root without questions array", () => {
    const res = validateAndNormalizeQuizJson(JSON.stringify({ hello: "world" }));
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toContain("array of question objects");
  });
});

describe("attendanceUtils", () => {
  it("detects holiday records from status or [HOLIDAY] note tag", () => {
    expect(isHolidayRecord({ status: "holiday", note: "" })).toBe(true);
    expect(isHolidayRecord({ status: "present", note: "[HOLIDAY] Diwali" })).toBe(true);
    expect(isHolidayRecord({ status: "absent", note: "Sick leave" })).toBe(false);
  });

  it("prepares clean payloads for present/late/absent and tagged holidays", () => {
    expect(prepareAttendancePayload({ status: "holiday", note: "Pongal" })).toEqual({
      status: "holiday",
      note: "[HOLIDAY] Pongal",
    });
    expect(prepareAttendancePayload({ status: "late", note: "[HOLIDAY] Old tag" })).toEqual({
      status: "holiday",
      note: "[HOLIDAY] Old tag",
    });
    expect(prepareAttendancePayload({ status: "late", note: "Arrived 10m late" })).toEqual({
      status: "late",
      note: "Arrived 10m late",
    });
    expect(normalizeAttendanceStatus({ status: "present", note: "Campus Holiday" })).toBe("holiday");
  });

  it("computes student and cohort attendance ignoring holidays", () => {
    const records = [
      { student_id: "s1", status: "present" },
      { student_id: "s1", status: "late" },
      { student_id: "s1", status: "holiday" },
      { student_id: "s2", status: "absent" },
    ];
    expect(computeStudentAttendanceRate(records.slice(0, 3))).toBe(75);
    expect(computeCohortAttendanceRate(["s1", "s2"], records)).toBe(38);
  });

  it("respects weekday vs weekend scheduled attendance days", () => {
    const weekdayStudent = { batch_type: "weekday" };
    const weekendStudent = { batch_type: "weekend" };
    // 2026-12-28 is Monday, 2026-12-27 is Sunday
    expect(isScheduledAttendanceDay(weekdayStudent, "2026-12-28")).toBe(true);
    expect(isScheduledAttendanceDay(weekdayStudent, "2026-12-27")).toBe(false);
    expect(isScheduledAttendanceDay(weekendStudent, "2026-12-28")).toBe(false);
    expect(isScheduledAttendanceDay(weekendStudent, "2026-12-27")).toBe(true);
  });
});

describe("courseUtils classification and locks", () => {
  it("classifies SAP, IT, and Internship courses reliably", () => {
    expect(isSapCourse({ code: "TMSAP15", name: "SAP ABAP" })).toBe(true);
    expect(isItCourse({ code: "TMSAP15", name: "SAP ABAP" })).toBe(false);
    expect(isItCourse({ code: "TMIT01", name: "Python Full Stack" })).toBe(true);
    expect(isInternshipCourse({ code: "TMINT01", name: "Industrial Training" })).toBe(true);
  });

  it("maps enrolled IT tracks to expected Code Lab runtimes", () => {
    const rec = getCourseLabRecommendations([
      { code: "TMIT-06", name: "DATA ANALYST" },
      { code: "TMIT02", name: "Java Full Stack" },
    ]);
    expect(rec).toContain("python");
    expect(rec).toContain("sql");
    expect(rec).toContain("java");
    expect(rec).toContain("react");
  });

  it("locks attendance when all enrollments for student or course are marked completed", () => {
    expect(
      isAttendanceLockedForStudent({
        studentId: "s1",
        courseId: "c1",
        enrollments: [{ student_id: "s1", course_id: "c1", is_completed: true }],
      })
    ).toBe(true);
  });
});

describe("notesTasksUtils, exportUtils & queryDiagnostics", () => {
  it("routes tasks vs notes accurately and groups matching task rows", () => {
    const taskRow = { id: "1", title: "Lab 1", category: "Task", course_id: "c1", body: "Complete SQL" };
    const noteRow = { id: "2", title: "Class Notes", category: "Class Notes", course_id: "c1", body: "Slides" };
    expect(isTaskRecord(taskRow)).toBe(true);
    expect(isNoteRecord(noteRow)).toBe(true);
    expect(groupTaskRecords([taskRow, { ...taskRow, id: "3" }])).toHaveLength(1);
  });

  it("formats CSV cells and duration strings properly", () => {
    expect(csvCell('Hello "World"')).toBe('"Hello ""World"""');
    expect(formatDurationSeconds(3665)).toBe("1h 1m 5s");
    expect(formatDurationSeconds(null)).toBe("—");
  });

  it("collects structured query errors via guardQueryResult without crashing", () => {
    const warnings = [];
    const res = guardQueryResult({ data: null, error: { message: "permission denied", code: "42501" } }, "Assignments", warnings);
    expect(res.data).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(formatQueryDiagnostics(warnings)).toContain("Assignments");
  });
});

describe("pwaInstall readiness & prompt logic", () => {
  it("hides install prompt when already running standalone or dismissed recently", () => {
    const now = 1_700_000_000_000;
    expect(detectStandaloneMode({ navigator: { standalone: true } })).toBe(true);
    expect(shouldOfferPwaPrompt({ isInstalled: true, canInstall: true, isIos: false, dismissedAt: 0, now })).toBe(false);
    expect(shouldOfferPwaPrompt({ isInstalled: false, canInstall: true, isIos: false, dismissedAt: now - 1000, now })).toBe(false);
    expect(shouldOfferPwaPrompt({ isInstalled: false, canInstall: true, isIos: false, dismissedAt: 0, now })).toBe(true);
    expect(shouldOfferPwaPrompt({ isInstalled: false, canInstall: false, isIos: true, dismissedAt: 0, now })).toBe(true);
  });
});
