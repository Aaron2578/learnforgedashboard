import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileText,
  FolderOpen,
  Layers,
  Link2,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const MODULE_THEMES = {
  notes: {
    label: "Notes",
    singular: "Note",
    icon: FileText,
    pillBg: "bg-blue-50 text-blue-700 ring-1 ring-blue-600/20 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-500/30",
    iconBg: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300",
    accentBar: "#3b82f6",
  },
  assignments: {
    label: "Assignments",
    singular: "Assignment",
    icon: BookOpen,
    pillBg: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30",
    iconBg: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300",
    accentBar: "#f59e0b",
  },
  tests: {
    label: "Tests",
    singular: "Test",
    icon: ClipboardList,
    pillBg: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30",
    iconBg: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300",
    accentBar: "#e11d48",
  },
  tasks: {
    label: "Tasks",
    singular: "Task",
    icon: CheckCircle2,
    pillBg: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30",
    iconBg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300",
    accentBar: "#10b981",
  },
};

const COURSE_ACCENTS = [
  "#4f46e5",
  "#0ea5e9",
  "#f59e0b",
  "#10b981",
  "#ec4899",
  "#8b5cf6",
];

export const GENERAL_COURSE_BUCKET_ID = "__general__";
export const ALL_COURSES_BUCKET_ID = "__all__";

export function filterItemsByCourseSelection(items = [], selectedCourseId, getCourseId = (item) => item?.course_id) {
  if (!selectedCourseId || selectedCourseId === ALL_COURSES_BUCKET_ID) return items;
  if (selectedCourseId === GENERAL_COURSE_BUCKET_ID) {
    return items.filter((item) => !getCourseId(item));
  }
  return items.filter((item) => getCourseId(item) === selectedCourseId);
}

/**
 * Reusable Two-Step Course Drill-Down Shell for Notes, Assignments, Tests, and Tasks.
 * - Level 1 (selectedCourseId === null): Stylish Course Cards grid showing item counts & progress per course.
 * - Level 2 (selectedCourseId !== null): Breadcrumb + Course Hero Header + children rendered for that course.
 */
export default function CourseDrilldownShell({
  moduleKey = "notes",
  courses = [],
  fallbackCourses = [],
  items = [],
  selectedCourseId = null,
  onSelectCourse,
  getCourseId = (item) => item?.course_id || null,
  getItemDone = null,
  searchQuery = "",
  generalTitle = "General / Campus-wide",
  generalSubtitle = "Shared items not tied to a single course",
  emptyCoursesTitle = "No courses available",
  emptyCoursesDescription = "Items will appear grouped by course once courses are added.",
  onLinkUnlinkedToCourse = null,
  children,
}) {
  const [linkCourseId, setLinkCourseId] = useState("");
  const [linkingCourse, setLinkingCourse] = useState(false);

  useSavingOverlay(linkingCourse, "Linking to course…");

  const theme = MODULE_THEMES[moduleKey] || MODULE_THEMES.notes;
  const ModuleIcon = theme.icon;
  const canLinkGeneral = typeof onLinkUnlinkedToCourse === "function" && courses.length > 0;

  async function handleLinkGeneralItems(itemsToLink) {
    if (!linkCourseId || !itemsToLink?.length || !onLinkUnlinkedToCourse || linkingCourse) return;
    setLinkingCourse(true);
    try {
      await onLinkUnlinkedToCourse(linkCourseId, itemsToLink);
      setLinkCourseId("");
    } finally {
      setLinkingCourse(false);
    }
  }

  // Group items by course_id (plus optional General bucket for items without a course_id)
  const itemsByCourse = new Map();
  const generalItems = [];
  for (const item of items) {
    const cid = getCourseId(item);
    if (!cid) {
      generalItems.push(item);
    } else {
      if (!itemsByCourse.has(cid)) itemsByCourse.set(cid, []);
      itemsByCourse.get(cid).push(item);
    }
  }

  const courseEntries = courses.map((course, idx) => {
    const courseItems = itemsByCourse.get(course.id) || [];
    const doneCount = getItemDone ? courseItems.filter(getItemDone).length : null;
    const progress =
      doneCount !== null && courseItems.length > 0
        ? Math.round((doneCount / courseItems.length) * 100)
        : null;
    return {
      id: course.id,
      title: course.name || course.title || "Untitled Course",
      code: course.code || "COURSE",
      batch: course.schedule || course.department || "Active Cohort",
      instructor: course.instructor || "Assigned Instructor",
      accent: COURSE_ACCENTS[idx % COURSE_ACCENTS.length],
      items: courseItems,
      doneCount,
      progress,
    };
  });

  // Include orphan course_id items if course record is missing from primary `courses` array
  const knownCourseIds = new Set(courses.map((c) => c.id));
  const fallbackById = new Map((fallbackCourses || []).map((c) => [c.id, c]));
  let fallbackColorIdx = courses.length;
  for (const [cid, list] of itemsByCourse.entries()) {
    if (!knownCourseIds.has(cid)) {
      const resolvedCourse = fallbackById.get(cid);
      const doneCount = getItemDone ? list.filter(getItemDone).length : null;
      const progress =
        doneCount !== null && list.length > 0
          ? Math.round((doneCount / list.length) * 100)
          : null;
      if (resolvedCourse) {
        courseEntries.push({
          id: cid,
          title: resolvedCourse.name || resolvedCourse.title || "Untitled Course",
          code: resolvedCourse.code || "COURSE",
          batch: resolvedCourse.schedule || resolvedCourse.department || "Active Cohort",
          instructor: resolvedCourse.instructor || "Assigned Instructor",
          accent: COURSE_ACCENTS[fallbackColorIdx % COURSE_ACCENTS.length],
          items: list,
          doneCount,
          progress,
        });
        fallbackColorIdx += 1;
      } else {
        courseEntries.push({
          id: cid,
          title: moduleKey === "notes" ? "Assigned Cross-Course Notes" : "Shared Course Materials",
          code: "ASSIGNED",
          batch: "Assigned directly to you",
          instructor: "Assigned Faculty",
          accent: theme.accentBar,
          items: list,
          doneCount,
          progress,
        });
      }
    }
  }

  if (generalItems.length > 0) {
    const doneCount = getItemDone ? generalItems.filter(getItemDone).length : null;
    const displayGeneralTitle =
      canLinkGeneral && generalTitle === "General / Campus-wide"
        ? "Unlinked Items (No Course)"
        : generalTitle;
    const displayGeneralSubtitle =
      canLinkGeneral && generalSubtitle === "Shared items not tied to a single course"
        ? "Not linked to a course yet — assign below"
        : generalSubtitle;
    courseEntries.push({
      id: GENERAL_COURSE_BUCKET_ID,
      title: displayGeneralTitle,
      code: canLinkGeneral ? "UNLINKED" : "CAMPUS",
      batch: displayGeneralSubtitle,
      instructor: canLinkGeneral ? "Unassigned" : "All Faculty",
      accent: theme.accentBar,
      items: generalItems,
      doneCount,
      progress:
        doneCount !== null && generalItems.length > 0
          ? Math.round((doneCount / generalItems.length) * 100)
          : null,
    });
  }

  // Filter course cards when global search is typed on Level 1
  const q = searchQuery.trim().toLowerCase();
  const visibleCards = courseEntries.filter((entry) => {
    if (!q) return true;
    const courseMatch = `${entry.title} ${entry.code} ${entry.batch} ${entry.instructor}`.toLowerCase().includes(q);
    if (courseMatch) return true;
    return entry.items.some((item) =>
      `${item.title || ""} ${item.description || ""} ${item.body || ""} ${item.category || ""}`.toLowerCase().includes(q)
    );
  });

  // Sort cards with items first so populated courses stand out
  const sortedCards = [...visibleCards].sort((a, b) => b.items.length - a.items.length);

  // LEVEL 2: Course Workspace Drill-down
  if (selectedCourseId) {
    const selectedEntry =
      selectedCourseId === ALL_COURSES_BUCKET_ID
        ? {
            id: ALL_COURSES_BUCKET_ID,
            title: `All ${theme.label}`,
            code: "ALL COURSES",
            batch: `${courseEntries.length} Course${courseEntries.length === 1 ? "" : "s"}`,
            instructor: "Combined View",
            accent: theme.accentBar,
            items,
          }
        : courseEntries.find((c) => c.id === selectedCourseId) || {
            id: selectedCourseId,
            title: "Selected Course",
            code: "COURSE",
            batch: "",
            instructor: "",
            accent: theme.accentBar,
            items: filterItemsByCourseSelection(items, selectedCourseId, getCourseId),
          };

    return (
      <div className="space-y-4">
        {/* Breadcrumb + Hero Header */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="h-1.5 w-full" style={{ backgroundColor: selectedEntry.accent }} />
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onSelectCourse?.(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40"
              >
                <ArrowLeft size={14} /> Back to Courses
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {selectedEntry.code}
                  </span>
                  <h2 className="truncate text-base font-bold text-slate-900 dark:text-white">
                    {selectedEntry.title}
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {selectedEntry.batch}
                  {selectedEntry.instructor ? ` · ${selectedEntry.instructor}` : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {selectedEntry.id === GENERAL_COURSE_BUCKET_ID && canLinkGeneral && selectedEntry.items.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 dark:border-amber-500/30 dark:bg-amber-950/30">
                  <select
                    aria-label="Select course to link all unlinked items"
                    value={linkCourseId}
                    onChange={(e) => setLinkCourseId(e.target.value)}
                    disabled={linkingCourse}
                    className="max-w-[200px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select course to link…</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.code ? `${course.code} · ` : ""}{course.name || course.title || "Untitled Course"}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!linkCourseId || linkingCourse}
                    onClick={() => handleLinkGeneralItems(selectedEntry.items)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Link2 size={12} />
                    {linkingCourse ? "Linking…" : "Link All"}
                  </button>
                </div>
              )}
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${theme.pillBg}`}>
                <ModuleIcon size={13} />
                {selectedEntry.items.length} {selectedEntry.items.length === 1 ? theme.singular : theme.label}
              </span>
            </div>
          </div>
        </div>

        {/* Drill-down module content */}
        {children}
      </div>
    );
  }

  // LEVEL 1: Course Cards Grid
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 text-xs">
          <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${theme.iconBg}`}>
            <ModuleIcon size={16} />
          </span>
          <div>
            <strong className="block text-sm font-bold text-slate-900 dark:text-white">
              Select a Course to View {theme.label}
            </strong>
            <span className="text-slate-500 dark:text-slate-400">
              {sortedCards.length} course{sortedCards.length === 1 ? "" : "s"} · {items.length} total {items.length === 1 ? theme.singular.toLowerCase() : theme.label.toLowerCase()}
            </span>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => onSelectCourse?.(ALL_COURSES_BUCKET_ID)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Layers size={13} /> View All {theme.label} ({items.length})
          </button>
        )}
      </div>

      {sortedCards.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
            <FolderOpen size={22} />
          </span>
          <strong className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
            {q ? `No courses matched "${searchQuery}"` : emptyCoursesTitle}
          </strong>
          <span className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {q ? "Try searching by another course code, title, or topic keyword." : emptyCoursesDescription}
          </span>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {sortedCards.map((card) => {
            const count = card.items.length;
            return (
              <article
                key={card.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectCourse?.(card.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectCourse?.(card.id);
                  }
                }}
                aria-label={`Open ${card.title} ${theme.label}`}
                className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: card.accent }} />

                <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {card.code}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${theme.pillBg}`}>
                        <ModuleIcon size={11} />
                        {count} {count === 1 ? theme.singular : theme.label}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-bold leading-snug text-slate-900 transition group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                      {card.title}
                    </h3>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{card.batch}</span>
                      {card.instructor && (
                        <span className="inline-flex items-center gap-1">
                          · <UserCheck size={11} /> {card.instructor}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {card.id === GENERAL_COURSE_BUCKET_ID && canLinkGeneral && count > 0 && (
                      <div
                        className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-500/30 dark:bg-amber-950/30"
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          <Link2 size={12} />
                          <span>Link to a course</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Select course for ${card.title}`}
                            value={linkCourseId}
                            onChange={(e) => setLinkCourseId(e.target.value)}
                            disabled={linkingCourse}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            <option value="">Choose course…</option>
                            {courses.map((course) => (
                              <option key={course.id} value={course.id}>
                                {course.code ? `${course.code} · ` : ""}{course.name || course.title || "Untitled Course"}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!linkCourseId || linkingCourse}
                            onClick={() => handleLinkGeneralItems(card.items)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Link2 size={12} />
                            {linkingCourse ? "Linking…" : "Link"}
                          </button>
                        </div>
                      </div>
                    )}

                    {card.progress !== null && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-slate-500 dark:text-slate-400">Completion</span>
                          <span className="tabular-nums text-slate-800 dark:text-slate-200">{card.progress}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${card.progress}%`, backgroundColor: card.accent }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      <span>
                        {count > 0 ? `Open ${theme.label}` : `No ${theme.label.toLowerCase()} yet · Open`}
                      </span>
                      <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
