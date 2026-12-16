export const TASK_CATEGORY_OPTIONS = [
  "Task",
  "Practice Data Sets",
  "Projects",
  "Homework",
  "Lab Exercise",
  "Lab Assignment",
  "Internship Task",
];

export const NOTE_CATEGORY_OPTIONS = [
  "Class Notes",
  "Lecture Notes",
  "Study Guide",
  "Revision Sheet",
  "Exam Prep",
  "Assignment Guidance",
];

const TASK_CATEGORY_SET = new Set([
  "task",
  "tasks",
  "homework",
  "projects",
  "project",
  "lab exercise",
  "lab assignment",
  "practice data sets",
  "practice",
  "internship task",
]);

const NOTE_CATEGORY_SET = new Set([
  "class notes",
  "lecture notes",
  "study guide",
  "assignment guidance",
  "revision sheet",
  "exam prep",
  "notes",
  "note",
  "materials",
  "syllabus",
]);

/**
 * Determine whether a `student_notes` row belongs in the Tasks session (`true`)
 * or the Notes session (`false`).
 */
export function isTaskRecord(record) {
  if (!record) return false;
  if (record.material_id) return false;
  const cat = String(record.category || "").trim().toLowerCase();
  if (TASK_CATEGORY_SET.has(cat)) return true;
  if (NOTE_CATEGORY_SET.has(cat)) return false;
  if (record.due_at) return true;
  return false;
}

/**
 * Determine whether a `student_notes` row belongs in the Notes session.
 */
export function isNoteRecord(record) {
  return !isTaskRecord(record);
}

/**
 * Group per-student task rows with identical task metadata into single task cards.
 */
export function groupTaskRecords(records = []) {
  const groupsMap = new Map();
  for (const row of records) {
    if (!row) continue;
    const dueKey = row.due_at ? String(row.due_at).slice(0, 16) : "";
    const key = [
      String(row.title || "").trim().toLowerCase(),
      row.course_id || "",
      String(row.category || "").trim().toLowerCase(),
      dueKey,
      String(row.drive_url || "").trim().toLowerCase(),
      String(row.body || "").trim(),
    ].join("::");

    if (!groupsMap.has(key)) {
      groupsMap.set(key, {
        groupKey: key,
        primary: row,
        items: [],
        newestAt: row.created_at || "",
      });
    }
    const g = groupsMap.get(key);
    g.items.push(row);
    if (row.created_at && String(row.created_at) > String(g.newestAt || "")) {
      g.newestAt = row.created_at;
    }
  }

  return Array.from(groupsMap.values())
    .map((g) => {
      const completedCount = g.items.filter((item) => item.status === "completed").length;
      const assignedCount = g.items.length - completedCount;
      const studentIds = Array.from(new Set(g.items.map((item) => item.student_id).filter(Boolean)));
      return {
        ...g,
        ids: g.items.map((item) => item.id),
        studentIds,
        completedCount,
        assignedCount,
        allCompleted: g.items.length > 0 && completedCount === g.items.length,
      };
    })
    .sort((a, b) => String(b.newestAt || "").localeCompare(String(a.newestAt || "")));
}
