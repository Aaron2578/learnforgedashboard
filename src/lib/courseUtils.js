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
