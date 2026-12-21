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
 * Summarizes class completion counts across a student's enrollments (and profile-level completion).
 */
export function getStudentCompletionSummary(studentEnrollments = [], studentProfile = null) {
  const totalCount = studentEnrollments.length;
  const completedCount = studentEnrollments.filter((e) => Boolean(e?.is_completed)).length;
  const profileCompleted = Boolean(studentProfile?.classes_completed);
  const isPartialCompleted = completedCount > 0 && completedCount < totalCount;
  const isAllCompleted =
    totalCount > 0
      ? completedCount === totalCount || (!isPartialCompleted && profileCompleted)
      : profileCompleted;

  return {
    totalCount,
    completedCount,
    hasEnrollments: totalCount > 0,
    profileCompleted,
    isAllCompleted,
    isPartialCompleted,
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
  student = null,
  students = [],
}) {
  if (!studentId) return false;
  const studentProfile = student || students.find((s) => s.id === studentId) || null;
  const normalizedCourseId = courseId && courseId !== "all" ? courseId : null;

  if (normalizedCourseId) {
    const relevant = enrollments.filter(
      (e) => e.student_id === studentId && e.course_id === normalizedCourseId
    );
    if (relevant.length > 0) {
      return Boolean(relevant.every((e) => e.is_completed) || studentProfile?.classes_completed);
    }
    return Boolean(studentProfile?.classes_completed);
  }

  const relevant = enrollments.filter((e) => e.student_id === studentId);
  return getStudentCompletionSummary(relevant, studentProfile).isAllCompleted;
}

/**
 * Fetches student profiles cleanly with progressive fallback across optional columns
 * (`classes_completed`, `classes_completed_at`, `can_review_trainer`).
 */
export async function fetchStudentProfilesSafe(
  supabase,
  { approvedOnly = false, orderBy = "created_at", ascending = false } = {}
) {
  const buildQuery = (columns) => {
    let q = supabase.from("profiles").select(columns).eq("role", "student");
    if (approvedOnly) q = q.eq("is_approved", true);
    if (orderBy) q = q.order(orderBy, { ascending });
    return q;
  };

  let res = await buildQuery(
    "id, email, full_name, is_approved, timing, batch_type, trainer_id, can_review_trainer, classes_completed, classes_completed_at, created_at"
  );
  if (!res.error) return res;

  res = await buildQuery(
    "id, email, full_name, is_approved, timing, trainer_id, can_review_trainer, classes_completed, classes_completed_at, created_at"
  );
  if (!res.error) return res;

  res = await buildQuery(
    "id, email, full_name, is_approved, timing, trainer_id, can_review_trainer, created_at"
  );
  if (!res.error) return res;

  return buildQuery("id, email, full_name, is_approved, timing, trainer_id, created_at");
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
 * Updates class completion across `course_enrollments` and/or `profiles.classes_completed`
 * via the SECURITY DEFINER RPC first (handling Admins, Trainers, and 0-enrollment students),
 * falling back cleanly to direct table updates if the RPC migration hasn't been run yet.
 */
export async function updateEnrollmentClassCompletion({
  supabase,
  studentId,
  courseIds = null,
  completed = true,
}) {
  const nextCompleted = Boolean(completed);
  const completedAt = nextCompleted ? new Date().toISOString() : null;
  const singleOrAll = !Array.isArray(courseIds) || courseIds.length <= 1;

  if (singleOrAll) {
    try {
      const { error: rpcErr } = await supabase.rpc("set_student_classes_completed", {
        p_student_id: studentId,
        p_completed: nextCompleted,
        p_course_id: Array.isArray(courseIds) && courseIds.length === 1 ? courseIds[0] : null,
      });
      if (!rpcErr) {
        return { completed: nextCompleted, completedAt, data: [], error: null };
      }
    } catch {}
  }

  const runEnrollmentUpdate = async (payload, selectCols) => {
    let q = supabase
      .from("course_enrollments")
      .update(payload)
      .eq("student_id", studentId);

    if (Array.isArray(courseIds) && courseIds.length > 0) {
      q = q.in("course_id", courseIds);
    }

    return q.select(selectCols);
  };

  const enrollmentPayload = nextCompleted
    ? { is_completed: true, completed_at: completedAt, review_allowed: true }
    : { is_completed: false, completed_at: null };

  let { data, error: enrErr } = await runEnrollmentUpdate(
    enrollmentPayload,
    "course_id, student_id, is_completed, completed_at, review_allowed"
  );

  if (
    enrErr &&
    (enrErr.message?.includes("completed_at") ||
      enrErr.message?.includes("review_allowed") ||
      enrErr.code === "PGRST204" ||
      enrErr.code === "42703") &&
    !enrErr.message?.includes("is_completed")
  ) {
    const retry = await runEnrollmentUpdate(
      { is_completed: nextCompleted },
      "course_id, student_id, is_completed"
    );
    data = retry.data;
    enrErr = retry.error;
  }

  // Also sync student profile flag when updating all classes (or when student has 0 enrollments)
  let profileUpdated = false;
  let profileErr = null;
  if (!Array.isArray(courseIds) || courseIds.length === 0) {
    const profilePayload = nextCompleted
      ? {
          classes_completed: true,
          classes_completed_at: completedAt,
          can_review_trainer: true,
        }
      : {
          classes_completed: false,
          classes_completed_at: null,
        };
    const profRes = await supabase
      .from("profiles")
      .update(profilePayload)
      .eq("id", studentId)
      .select("id");
    profileErr = profRes.error;
    profileUpdated = !profRes.error && Array.isArray(profRes.data) && profRes.data.length > 0;
  }

  const enrollmentRowsUpdated = !enrErr && Array.isArray(data) && data.length > 0;
  let finalError = null;
  if (!enrollmentRowsUpdated && !profileUpdated) {
    if (enrErr) {
      finalError = enrErr;
    } else if (profileErr) {
      finalError = profileErr;
    } else {
      finalError = new Error(
        "Run migration 20261215000000_student_classes_completed_flag.sql (or enroll the student in a course) to mark classes completed."
      );
    }
  }

  return { completed: nextCompleted, completedAt, data: data ?? [], error: finalError };
}

/**
 * Splits students into three ordered groups:
 * 1) current: approved/active students enrolled in ongoing classes
 * 2) remaining: unapproved/pending students or students awaiting course enrollment
 * 3) completed: students whose classes are marked completed
 * Also returns `ordered` = [...current, ...remaining, ...completed].
 */
export function partitionStudentsByCompletion(students = [], getStudentEnrollments) {
  const current = [];
  const remaining = [];
  const completed = [];

  const byName = (a, b) =>
    String(a?.full_name || a?.email || "").localeCompare(
      String(b?.full_name || b?.email || ""),
      undefined,
      { sensitivity: "base" }
    );

  for (const student of students) {
    const studentEnrollments =
      typeof getStudentEnrollments === "function" ? getStudentEnrollments(student) : [];
    const comp = getStudentCompletionSummary(studentEnrollments, student);
    if (comp.isAllCompleted) {
      completed.push(student);
    } else if (student?.is_approved === false || studentEnrollments.length === 0) {
      remaining.push(student);
    } else {
      current.push(student);
    }
  }

  current.sort(byName);
  remaining.sort(byName);
  completed.sort(byName);

  return {
    current,
    remaining,
    completed,
    ordered: [...current, ...remaining, ...completed],
  };
}
