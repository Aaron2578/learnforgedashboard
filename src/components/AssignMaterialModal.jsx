import React, { useState, useEffect, useMemo } from "react";
import {
  BookOpen, Check, Copy, ExternalLink, Eye, HardDrive,
  Link2, Lock, Plus, Search, Shield, ShieldCheck, Trash2,
  Unlock, Users, X
} from "lucide-react";
import { getDriveDocTypeLabel } from "../lib/driveUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

export default function AssignMaterialModal({
  material,
  courses,
  students,
  enrollments,
  materialRecipients,
  studentNotes = [],
  onClose,
  onAssignStudent,
  onRevokeStudent,
  onPreviewDoc,
}) {
  const [search, setSearch] = useState("");
  const [togglingStudentId, setTogglingStudentId] = useState(null);
  const [notice, setNotice] = useState("");

  useSavingOverlay(Boolean(togglingStudentId), "Updating material access…");

  const course = useMemo(() => {
    return courses.find((c) => c.id === material.course_id);
  }, [courses, material.course_id]);

  // Set of student IDs enrolled in this material's course
  const enrolledStudentIdSet = useMemo(() => {
    if (!material.course_id) return new Set();
    return new Set(
      enrollments
        .filter((e) => e.course_id === material.course_id)
        .map((e) => e.student_id)
    );
  }, [enrollments, material.course_id]);

  const enrolledStudentsCount = material.course_id
    ? students.filter((s) => enrolledStudentIdSet.has(s.id)).length
    : students.length;

  // Default to enrolled if any are enrolled, otherwise default to all
  const [filterMode, setFilterMode] = useState(() => {
    if (!material.course_id) return "all";
    const count = enrollments.filter((e) => e.course_id === material.course_id).length;
    return count > 0 ? "enrolled" : "all";
  });

  // Base set of assigned student IDs from both materialRecipients and studentNotes
  const baseAssignedIdSet = useMemo(() => {
    const set = new Set();
    const cleanTitle = (material.title || "").trim().toLowerCase();
    const cleanDrive = (material.drive_url || "").trim().toLowerCase();

    for (const mr of (materialRecipients || [])) {
      if (mr?.material_id === material.id && mr?.student_id) {
        set.add(String(mr.student_id).toLowerCase());
      }
    }
    for (const sn of (studentNotes || [])) {
      if (!sn?.student_id) continue;
      const snTitle = (sn.title || "").trim().toLowerCase();
      const snDrive = (sn.drive_url || "").trim().toLowerCase();
      const snBody = (sn.body || "").toLowerCase();

      const matchesMaterialId = sn.material_id && sn.material_id === material.id;
      const matchesTitle = cleanTitle && snTitle === cleanTitle;
      const matchesDriveUrl = cleanDrive && (snDrive === cleanDrive || snBody.includes(cleanDrive));

      if (matchesMaterialId || matchesTitle || matchesDriveUrl) {
        set.add(String(sn.student_id).toLowerCase());
      }
    }
    return set;
  }, [materialRecipients, studentNotes, material.id, material.title, material.drive_url]);

  // Local state for instant optimistic UI responses
  const [localAssignedSet, setLocalAssignedSet] = useState(() => new Set(baseAssignedIdSet));

  useEffect(() => {
    setLocalAssignedSet((prev) => {
      const next = new Set(prev);
      for (const id of baseAssignedIdSet) {
        next.add(id);
      }
      return next;
    });
  }, [baseAssignedIdSet]);

  const assignedStudentIdSet = localAssignedSet;

  // List of student objects currently assigned
  const assignedStudents = useMemo(() => {
    return students.filter((s) => assignedStudentIdSet.has(String(s.id).toLowerCase()));
  }, [students, assignedStudentIdSet]);

  // Filter students based on active tab and search query
  const displayedStudents = useMemo(() => {
    const term = search.trim().toLowerCase();

    return students.filter((s) => {
      const sId = String(s.id).toLowerCase();
      const isAssigned = assignedStudentIdSet.has(sId);
      const isEnrolled = enrolledStudentIdSet.has(s.id);

      // Filter by tab
      if (filterMode === "enrolled" && material.course_id && !isEnrolled) {
        return false;
      }
      if (filterMode === "assigned" && !isAssigned) {
        return false;
      }
      if (filterMode === "unassigned" && isAssigned) {
        return false;
      }

      // Filter by search query
      if (term) {
        const hay = `${s.full_name || ""} ${s.email || ""} ${s.timing || ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }

      return true;
    });
  }, [students, assignedStudentIdSet, enrolledStudentIdSet, filterMode, search, material.course_id]);

  const assignedCount = students.filter((s) => assignedStudentIdSet.has(String(s.id).toLowerCase())).length;
  const unassignedCount = Math.max(0, enrolledStudentsCount - assignedCount);

  const docType = material.drive_url ? getDriveDocTypeLabel(material.drive_url) : "PDF File";

  async function handleToggle(studentId, isCurrentlyAssigned) {
    const student = students.find((s) => s.id === studentId);
    const studentName = student?.full_name || student?.email || "Student";
    const sIdLower = String(studentId).toLowerCase();
    setTogglingStudentId(studentId);

    // Instant local UI state update
    setLocalAssignedSet((prev) => {
      const next = new Set(prev);
      if (isCurrentlyAssigned) {
        next.delete(sIdLower);
      } else {
        next.add(sIdLower);
      }
      return next;
    });

    try {
      if (isCurrentlyAssigned) {
        await onRevokeStudent(material, studentId);
        setNotice(`Access revoked from ${studentName}. Status changed to Not Assigned.`);
      } else {
        await onAssignStudent(material, studentId);
        setNotice(`✓ Assigned: ${studentName} — Status is now Assigned! Note is accessible in their student portal.`);
      }
      setTimeout(() => setNotice(""), 4500);
    } catch (err) {
      console.error("Toggle error:", err);
    } finally {
      setTogglingStudentId(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal assign-material-modal w-full max-w-[720px] max-h-[92dvh] overflow-y-auto p-4 sm:p-6"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="assign-modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
          <div style={{ display: "flex", gap: "12px", alignItems: "center", minWidth: 0, flex: 1 }}>
            <span
              className={`assign-modal-hero-icon ${material.drive_url ? "is-drive" : "is-file"}`}
            >
              {material.drive_url ? <HardDrive size={22} /> : <BookOpen size={22} />}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                {course ? (
                  <span className="course-code-badge" style={{ fontSize: "11.5px", fontWeight: 700 }}>
                    {course.code}
                  </span>
                ) : (
                  <span className="badge green" style={{ fontSize: "11px" }}>
                    Campus-wide
                  </span>
                )}
                <span className="badge-view-only material-doc-pill">
                  {material.category || docType}
                </span>
              </div>
              <h2 style={{ fontSize: "18px", margin: "4px 0 0", color: "var(--ink)", fontWeight: 700, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                {material.title}
              </h2>
              {course && (
                <small style={{ color: "var(--muted)", display: "block", marginTop: "2px" }}>
                  Subject: <strong>{course.name}</strong> ({course.code})
                </small>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <button
              type="button"
              className="button compact"
              onClick={() => onPreviewDoc(material)}
              title="Preview document in dashboard"
            >
              <Eye size={13} /> Preview
            </button>
            <button
              type="button"
              className="quiet-icon"
              onClick={onClose}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Notice alert */}
        {notice && (
          <div className="portal-alert success" style={{ marginBottom: "14px" }}>
            <Check size={14} /> {notice}
            <button type="button" onClick={() => setNotice("")}>Dismiss</button>
          </div>
        )}

        {/* Workflow Info Callout */}
        <div className="drive-callout-banner mb-4">
          <ShieldCheck size={18} className="shrink-0" />
          <div className="text-xs leading-relaxed">
            <strong>One-Time Upload, Individual Assignment:</strong> This note was uploaded once for Subject Code{" "}
            <strong>{course?.code || "Campus-wide"}</strong>. You can now grant or revoke access for each student separately below.
          </div>
        </div>

        {/* Stats Summary */}
        <div className="assign-stats-grid grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
          <div className="assign-stat-card neutral">
            <span>
              {material.course_id ? `Enrolled in ${course?.code || "Subject"}` : "Approved Students"}
            </span>
            <strong>{enrolledStudentsCount}</strong>
          </div>
          <div className="assign-stat-card assigned">
            <span>Assigned Access</span>
            <strong>
              {assignedCount} of {enrolledStudentsCount}
            </strong>
          </div>
          <div className="assign-stat-card unassigned">
            <span>Unassigned (Locked)</span>
            <strong>{unassignedCount}</strong>
          </div>
        </div>

        {/* Currently Assigned Students Quick Tray */}
        {assignedStudents.length > 0 && (
          <div className="assign-quick-tray">
            <div className="assign-quick-tray-head">
              <div className="flex items-center gap-1.5">
                <Users size={15} className="assign-quick-tray-icon" />
                <strong className="assign-quick-tray-title">
                  Assigned Students ({assignedStudents.length}):
                </strong>
              </div>
              <span className="material-assigned-status-pill">
                <Check size={11} strokeWidth={3} /> Status: Assigned
              </span>
            </div>

            <div className="assign-quick-tray-grid">
              {assignedStudents.map((s) => (
                <div key={s.id} className="material-assigned-student-row">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="material-assigned-avatar">
                      {(s.full_name || s.email).slice(0, 1).toUpperCase()}
                    </span>
                    <strong
                      className="material-assigned-name"
                      title={s.full_name || s.email}
                    >
                      {s.full_name || s.email}
                    </strong>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="material-assigned-check">
                      ✓ Assigned
                    </span>
                    <button
                      type="button"
                      className="quiet-icon danger-icon"
                      style={{ padding: "3px", borderRadius: "4px" }}
                      title={`Revoke access for ${s.full_name || s.email}`}
                      disabled={togglingStudentId === s.id}
                      onClick={() => handleToggle(s.id, true)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controls: Search and Filter Tabs */}
        <div className="assign-filter-toolbar" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
          {/* Filter Tabs */}
          <div className="source-toggle-tabs" style={{ margin: 0 }} role="group" aria-label="Student Audience Filter">
            {material.course_id && (
              <button
                type="button"
                className={`source-toggle-btn ${filterMode === "enrolled" ? "active" : ""}`}
                onClick={() => setFilterMode("enrolled")}
              >
                <BookOpen size={13} />
                <span>Enrolled in {course?.code || "Course"} ({enrolledStudentsCount})</span>
              </button>
            )}
            <button
              type="button"
              className={`source-toggle-btn ${filterMode === "all" ? "active" : ""}`}
              onClick={() => setFilterMode("all")}
            >
              <Users size={13} />
              <span>All Students ({students.length})</span>
            </button>
            <button
              type="button"
              className={`source-toggle-btn ${filterMode === "assigned" ? "active" : ""}`}
              onClick={() => setFilterMode("assigned")}
            >
              <Check size={13} />
              <span>Assigned ({assignedCount})</span>
            </button>
            <button
              type="button"
              className={`source-toggle-btn ${filterMode === "unassigned" ? "active" : ""}`}
              onClick={() => setFilterMode("unassigned")}
            >
              <Lock size={13} />
              <span>Unassigned ({unassignedCount})</span>
            </button>
          </div>

          {/* Search box */}
          <div className="assign-search-box" style={{ position: "relative", minWidth: 0, flex: "1 1 220px", maxWidth: "340px", width: "100%" }}>
            <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input
              type="text"
              placeholder="Search students by name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "6px 10px 6px 30px",
                borderRadius: "6px",
                border: "1px solid var(--line)",
                fontSize: "12.5px",
              }}
            />
          </div>
        </div>

        {/* Students List */}
        <div style={{ border: "1px solid var(--line)", borderRadius: "10px", overflow: "hidden" }}>
          {displayedStudents.length > 0 ? (
            <div style={{ maxHeight: "380px", overflowY: "auto" }}>
              {displayedStudents.map((student, idx) => {
                const isAssigned = assignedStudentIdSet.has(String(student.id).toLowerCase());
                const isEnrolled = enrolledStudentIdSet.has(student.id);
                const isToggling = togglingStudentId === student.id;

                return (
                  <div
                    key={student.id}
                    className={`assign-student-row ${isAssigned ? "is-assigned" : idx % 2 === 0 ? "is-even" : "is-odd"}`}
                    style={idx === displayedStudents.length - 1 ? { borderBottom: "none" } : undefined}
                  >
                    {/* Student Info */}
                    <div className="assign-student-info" style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                      <span
                        className={`student-avatar assign-student-avatar ${isAssigned ? "is-assigned" : ""}`}
                      >
                        {(student.full_name || student.email).slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <strong className="text-[13.5px] text-[var(--ink)] break-words">
                            {student.full_name || "Student"}
                          </strong>
                          {isEnrolled && (
                            <span
                              className="course-code-badge"
                              style={{ fontSize: "10px", padding: "1px 6px" }}
                              title={`Enrolled in ${course?.name || "Subject"}`}
                            >
                              {course?.code} Enrolled
                            </span>
                          )}
                          {student.timing && (
                            <span className="text-[11px] text-[var(--muted)]">
                              · {student.timing}
                            </span>
                          )}
                        </div>
                        <small className="text-[var(--muted)] text-xs block break-all">
                          {student.email}
                        </small>
                      </div>
                    </div>

                    {/* Access Status & Action Button */}
                    <div className="assign-student-actions">
                      <span
                        className={`assign-status-badge ${isAssigned ? "is-assigned" : "is-unassigned"}`}
                      >
                        {isAssigned ? (
                          <>
                            <Check size={12} strokeWidth={3} /> Status: Assigned
                          </>
                        ) : (
                          <>
                            <Lock size={12} /> Status: Not Assigned
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        className={`button compact assign-action-btn ${isAssigned ? "danger-outline" : "primary"}`}
                        disabled={isToggling}
                        onClick={() => handleToggle(student.id, isAssigned)}
                      >
                        {isToggling ? (
                          "Updating…"
                        ) : isAssigned ? (
                          <>
                            <Lock size={12} /> Revoke Access
                          </>
                        ) : (
                          <>
                            <Plus size={12} /> Assign to Student
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--muted)" }}>
              <Users size={24} style={{ margin: "0 auto 8px", opacity: 0.5 }} />
              <p style={{ margin: 0, fontSize: "13px" }}>
                {search ? "No students match your search filter." : "No students found in this view."}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
          <button type="button" className="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

