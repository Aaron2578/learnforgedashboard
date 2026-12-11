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
