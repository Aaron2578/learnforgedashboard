// Utility helpers for Attendance records & Holiday handling
// Provides full zero-error backward compatibility if the database constraint
// has not yet been migrated in Supabase.

export const HOLIDAY_TAG = "[HOLIDAY]";

/**
 * Checks whether an attendance record represents a Holiday.
 * Handles both native 'holiday' status and the fallback '[HOLIDAY]' note tag.
 */
export function isHolidayRecord(record) {
  if (!record) return false;
  const status = String(record.status || "").toLowerCase().trim();
  const note = String(record.note || "").trim();
  return (
    status === "holiday" ||
    note.startsWith(HOLIDAY_TAG) ||
    note.includes(HOLIDAY_TAG) ||
    note.toLowerCase() === "campus holiday" ||
    note.toLowerCase().startsWith("campus holiday")
  );
}

/**
 * Normalizes any attendance record status to one of:
 * 'present' | 'late' | 'absent' | 'holiday'
 */
export function normalizeAttendanceStatus(record) {
  if (!record) return "present";
  if (isHolidayRecord(record)) return "holiday";
  const st = String(record.status || "present").toLowerCase().trim();
  if (st === "late") return "late";
  if (st === "absent") return "absent";
  return "present";
}

/**
 * Cleans internal tags like [HOLIDAY] from the note body for display.
 */
export function cleanAttendanceNote(note) {
  if (!note) return "";
  return String(note).replace(/\[HOLIDAY\]\s*/gi, "").trim();
}

/**
 * Prepares an attendance record payload before database insertion/update.
 */
export function prepareAttendancePayload(rawRecord) {
  const rawStatus = String(rawRecord.status || "present").toLowerCase().trim();
  const isHoliday = rawStatus === "holiday" || isHolidayRecord(rawRecord);

  if (isHoliday) {
    const cleanNote = cleanAttendanceNote(rawRecord.note);
    return {
      ...rawRecord,
      status: "holiday",
      note: cleanNote ? `${HOLIDAY_TAG} ${cleanNote}` : `${HOLIDAY_TAG} Campus Holiday`,
    };
  }

  return {
    ...rawRecord,
    status: rawStatus === "late" ? "late" : rawStatus === "absent" ? "absent" : "present",
    note: cleanAttendanceNote(rawRecord.note),
  };
}

/**
 * Inserts one or multiple attendance records into Supabase.
 * If the database check constraint rejects 'holiday', transparently
 * falls back to status 'present' + note '[HOLIDAY] ...' with zero user friction.
 */
export async function insertAttendanceWithFallback(supabase, records) {
  const list = Array.isArray(records) ? records : [records];
  const prepared = list.map(prepareAttendancePayload);

  // Attempt direct insert with status 'holiday'
  const { error, data } = await supabase.from("attendance_records").insert(prepared);

  if (!error) {
    return { data, error: null, fallbackApplied: false };
  }

  // If check constraint failed on status (e.g. database only allows 'present','late','absent')
  const isConstraintViolation =
    error.message?.includes("attendance_records_status_check") ||
    error.code === "23514" ||
    error.details?.includes("attendance_records_status_check");

  if (isConstraintViolation) {
    // Graceful fallback: change 'holiday' to 'present' with [HOLIDAY] tag in note
    const fallbackRecords = prepared.map((rec) => {
      if (rec.status === "holiday") {
        const cleanNote = cleanAttendanceNote(rec.note);
        return {
          ...rec,
          status: "present",
          note: cleanNote ? `${HOLIDAY_TAG} ${cleanNote}` : `${HOLIDAY_TAG} Campus Holiday`,
        };
      }
      return rec;
    });

    const retryResult = await supabase.from("attendance_records").insert(fallbackRecords);
    if (retryResult.error) {
      throw retryResult.error;
    }
    return { data: retryResult.data, error: null, fallbackApplied: true };
  }

  throw error;
}

/**
 * Updates an attendance record in Supabase with automatic holiday fallback.
 */
export async function updateAttendanceWithFallback(supabase, recordId, rawPayload) {
  const prepared = prepareAttendancePayload(rawPayload);

  const { error, data } = await supabase
    .from("attendance_records")
    .update(prepared)
    .eq("id", recordId);

  if (!error) {
    return { data, error: null, fallbackApplied: false };
  }

  const isConstraintViolation =
    error.message?.includes("attendance_records_status_check") ||
    error.code === "23514" ||
    error.details?.includes("attendance_records_status_check");

  if (isConstraintViolation) {
    const fallbackPayload = {
      ...prepared,
      status: prepared.status === "holiday" ? "present" : prepared.status,
      note:
        prepared.status === "holiday"
          ? prepared.note && prepared.note.includes(HOLIDAY_TAG)
            ? prepared.note
            : `${HOLIDAY_TAG} ${prepared.note || "Campus Holiday"}`.trim()
          : prepared.note,
    };

    const retryResult = await supabase
      .from("attendance_records")
      .update(fallbackPayload)
      .eq("id", recordId);

    if (retryResult.error) throw retryResult.error;
    return { data: retryResult.data, error: null, fallbackApplied: true };
  }

  throw error;
}

/**
 * Computes a single student's attendance rate % from their records (ignoring holidays).
 */
export function computeStudentAttendanceRate(records = []) {
  let present = 0;
  let late = 0;
  let absent = 0;
  for (const r of records) {
    const st = normalizeAttendanceStatus(r);
    if (st === "present") present++;
    else if (st === "late") late++;
    else if (st === "absent") absent++;
  }
  const workingDays = present + late + absent;
  return workingDays > 0 ? Math.round(((present + late * 0.5) / workingDays) * 100) : 100;
}

/**
 * Computes a fair per-student average attendance rate across a cohort/student list,
 * so a single student with many historical absent rows does not unfairly skew the whole class.
 */
export function computeCohortAttendanceRate(studentIds = [], records = []) {
  const byStudent = new Map();
  for (const r of records) {
    if (!r?.student_id) continue;
    const st = normalizeAttendanceStatus(r);
    if (st === "holiday") continue;
    if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, []);
    byStudent.get(r.student_id).push(r);
  }
  const targetIds = Array.isArray(studentIds) && studentIds.length > 0
    ? studentIds.filter((id) => byStudent.has(id))
    : Array.from(byStudent.keys());

  if (targetIds.length === 0) return 100;
  const totalPct = targetIds.reduce(
    (sum, sid) => sum + computeStudentAttendanceRate(byStudent.get(sid) || []),
    0
  );
  return Math.round(totalPct / targetIds.length);
}

/**
 * Resolves a student's batch type ('weekday' or 'weekend').
 */
export function getStudentBatchType(student) {
  const explicit = String(student?.batch_type || "").toLowerCase().trim();
  if (explicit === "weekend" || explicit === "weekday") return explicit;
  const timing = String(student?.timing || "").toLowerCase();
  if (timing.includes("weekend") || timing.includes("sat") && timing.includes("sun")) {
    return "weekend";
  }
  return "weekday";
}

/**
 * Human-readable batch schedule label.
 */
export function getBatchScheduleLabel(batchTypeOrStudent) {
  const type =
    typeof batchTypeOrStudent === "string"
      ? String(batchTypeOrStudent).toLowerCase().trim() === "weekend"
        ? "weekend"
        : "weekday"
      : getStudentBatchType(batchTypeOrStudent);
  return type === "weekend" ? "Weekend (Sat–Sun)" : "Weekday (Mon–Sat)";
}

/**
 * Parses a YYYY-MM-DD date string safely at local noon and returns 0 (Sun) .. 6 (Sat), or -1 if invalid.
 */
export function getDayOfWeekFromIso(dateIso) {
  if (!dateIso) return -1;
  const str = String(dateIso).slice(0, 10);
  const d = new Date(`${str}T12:00:00`);
  if (Number.isNaN(d.getTime())) return -1;
  return d.getDay();
}

/**
 * Checks whether a student has scheduled class/attendance on the given YYYY-MM-DD date:
 * - 'weekday' students: Monday to Saturday (1..6); Sunday (0) is off.
 * - 'weekend' students: Saturday & Sunday (6, 0); Monday to Friday (1..5) are off.
 */
export function isScheduledAttendanceDay(student, dateIso) {
  const dow = getDayOfWeekFromIso(dateIso);
  if (dow < 0) return true;
  const batchType = getStudentBatchType(student);
  if (batchType === "weekend") {
    return dow === 0 || dow === 6;
  }
  return dow >= 1 && dow <= 6;
}

/**
 * Returns true when a Weekend Batch (Sat-Sun) student is viewed on Monday-Friday.
 */
export function isWeekendStudentOffDay(student, dateIso) {
  return getStudentBatchType(student) === "weekend" && !isScheduledAttendanceDay(student, dateIso);
}

/**
 * Default holiday note for an off-schedule day based on student batch type.
 */
export function getDefaultOffDayHolidayNote(student, dateIso) {
  if (isWeekendStudentOffDay(student, dateIso)) {
    return "Holiday due to Weekend";
  }
  return "Campus Holiday";
}



