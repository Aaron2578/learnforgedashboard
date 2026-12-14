// Shared course classification utilities for IT vs SAP tracks and Code & ABAP Lab access

const SAP_PATTERN = /\bSAP\b|FICO|\bMM\b|\bSD\b|ABAP|HANA|S\/4HANA|S4HANA/i;
const ABAP_PATTERN = /ABAP|S\/?4\s*HANA|S4HANA|\bHANA\b|FIORI|\bRAP\b|CDS/i;
const IT_PATTERN = /JAVA|PYTHON|REACT|WEB|SQL|CLOUD|NODE|FULL\s*STACK|DATA\s*ANALYTICS|POWER\s*BI|TABLEAU|MERN|TESTING|SELENIUM|JUNIT|C\+\+|\bC\s*(?:PROGRAMMING|LANG(?:UAGE)?)?\b|HTML|CSS|JAVASCRIPT|\bJS\b|SOFTWARE/i;
const INTERN_PATTERN = /\bINTERN(?:SHIP|S)?\b|INDUSTRIAL\s+TRAINING|APPRENTICE/i;

export function isInternshipCourse(course) {
  if (!course) return false;
  const dept = (course.department || "").trim().toUpperCase();
  const code = (course.code || "").trim().toUpperCase();
  const name = course.name || "";
  return (
    dept.includes("INTERN") ||
    code.startsWith("TMINT") ||
    code.startsWith("INT-") ||
    code.startsWith("INTERN") ||
    INTERN_PATTERN.test(name)
  );
}

export function isSapCourse(course) {
  if (!course) return false;
  const dept = (course.department || "").trim().toUpperCase();
  const code = (course.code || "").trim().toUpperCase();
  const name = course.name || "";
  if (dept === "SAP" || code.startsWith("TMSAP")) return true;
  if (dept === "IT" || code.startsWith("TMIT")) return false;
  return SAP_PATTERN.test(name);
}

export function isAbapLabCourse(course) {
  if (!course) return false;
  const text = `${course.code || ""} ${course.name || ""} ${course.description || ""}`;
  return ABAP_PATTERN.test(text);
}

export function isItCourse(course) {
  if (!course) return false;
  if (isSapCourse(course)) return false;
  const dept = (course.department || "").trim().toUpperCase();
  const code = (course.code || "").trim().toUpperCase();
  const name = course.name || "";
  return dept === "IT" || code.startsWith("TMIT") || IT_PATTERN.test(name);
}

export function isLabEligibleCourse(course) {
  return isItCourse(course) || isAbapLabCourse(course);
}

/**
 * Maps an enrolled IT or SAP ABAP course list to recommended default lab mode & highlighted tracks.
 */
export function getCourseLabRecommendations(coursesList = []) {
  const recommended = new Set();
  for (const course of coursesList) {
    const text = `${course.code || ""} ${course.name || ""} ${course.description || ""}`;
    if (isAbapLabCourse(course)) {
      recommended.add("sap-abap");
    }
    if (/PYTHON/i.test(text)) {
      recommended.add("python");
      if (/FULL\s*STACK/i.test(text)) {
        recommended.add("web");
        recommended.add("sql");
      }
    }
    if (/DATA\s*ANALYTICS|PANDAS|NUMPY|DATA\s*SCIENCE/i.test(text)) {
      recommended.add("data-analytics");
      recommended.add("python");
      recommended.add("sql");
      recommended.add("bi-studio");
    }
    if (/POWER\s*BI|TABLEAU|VISUALIZATION|\bBI\b/i.test(text)) {
      recommended.add("bi-studio");
      recommended.add("sql");
      recommended.add("data-analytics");
    }
    if (/JAVA/i.test(text)) {
      recommended.add("java");
      if (/FULL\s*STACK/i.test(text)) {
        recommended.add("web");
        recommended.add("react");
        recommended.add("sql");
      }
    }
    if (/\bC\+\+|CPP/i.test(text)) {
      recommended.add("cpp");
      recommended.add("c");
    } else if (/\bC\b|C\s+PROGRAMMING/i.test(text)) {
      recommended.add("c");
    }
    if (/SQL|MYSQL|POSTGRES|DATABASE/i.test(text)) {
      recommended.add("sql");
    }
    if (/MERN|REACT|FULL\s*STACK\s*(?:WEB|JS)/i.test(text)) {
      recommended.add("react");
      recommended.add("web");
      recommended.add("javascript");
      recommended.add("sql");
    }
    if (/HTML|CSS|WEB|JAVASCRIPT|NODE/i.test(text)) {
      recommended.add("web");
      recommended.add("javascript");
    }
    if (/TEST|QA|JUNIT|PYTEST|SELENIUM/i.test(text)) {
      recommended.add("testing");
      recommended.add("javascript");
      recommended.add("python");
      recommended.add("java");
    }
  }
  return Array.from(recommended);
}

/**
 * Summarizes class completion counts across a student's enrollments.
 */
export function getStudentCompletionSummary(studentEnrollments = []) {
  const totalCount = studentEnrollments.length;
  const completedCount = studentEnrollments.filter((e) => Boolean(e?.is_completed)).length;
  return {
    totalCount,
    completedCount,
    hasEnrollments: totalCount > 0,
    isAllCompleted: totalCount > 0 && completedCount === totalCount,
    isPartialCompleted: completedCount > 0 && completedCount < totalCount,
  };
}

/**
 * Returns true if attendance marking should be disabled because the student's
 * class (or all of their enrolled classes when courseId is unset/'all') is completed.
 */
export function isAttendanceLockedForStudent({
  enrollments = [],
  studentId,
  courseId = null,
}) {
  if (!studentId) return false;
  const normalizedCourseId = courseId && courseId !== "all" ? courseId : null;
  const relevant = normalizedCourseId
    ? enrollments.filter((e) => e.student_id === studentId && e.course_id === normalizedCourseId)
    : enrollments.filter((e) => e.student_id === studentId);
  return getStudentCompletionSummary(relevant).isAllCompleted;
}

/**
 * Fetches `course_enrollments` without requesting a non-existent `id` column
 * (the table uses composite primary key `(course_id, student_id)`), falling back
 * progressively if optional completion columns have not been migrated yet.
 */
export async function fetchCourseEnrollmentsSafe(supabase, studentId = null) {
  const buildQuery = (columns) => {
    let q = supabase.from("course_enrollments").select(columns);
    if (studentId) q = q.eq("student_id", studentId);
    return q;
  };

  let res = await buildQuery("course_id, student_id, is_completed, completed_at, review_allowed");
  if (!res.error) return res;

  res = await buildQuery("course_id, student_id, is_completed");
  if (!res.error) return res;

  res = await buildQuery("course_id, student_id");
  return res;
}

/**
 * Updates `is_completed` and `completed_at` on `course_enrollments` for a student
 * (either for specific courseIds or across all of the student's enrollments).
 */
export async function updateEnrollmentClassCompletion({
  supabase,
  studentId,
  courseIds = null,
  completed = true,
}) {
  const nextCompleted = Boolean(completed);
  const completedAt = nextCompleted ? new Date().toISOString() : null;

  const runUpdate = async (payload, selectCols) => {
    let q = supabase
      .from("course_enrollments")
      .update(payload)
      .eq("student_id", studentId);

    if (Array.isArray(courseIds) && courseIds.length > 0) {
      q = q.in("course_id", courseIds);
    }

    return q.select(selectCols);
  };

  let { data, error } = await runUpdate(
    { is_completed: nextCompleted, completed_at: completedAt },
    "course_id, student_id, is_completed, completed_at"
  );

  if (
    error &&
    (error.message?.includes("completed_at") || error.code === "PGRST204" || error.code === "42703") &&
    !error.message?.includes("is_completed")
  ) {
    const retry = await runUpdate(
      { is_completed: nextCompleted },
      "course_id, student_id, is_completed"
    );
    data = retry.data;
    error = retry.error;
  }

  if (!error && (!Array.isArray(data) || data.length === 0)) {
    error = new Error("No matching enrolled course rows were updated. Check course enrollment or permissions.");
  }

  return { completed: nextCompleted, completedAt, data: data ?? [], error };
}
