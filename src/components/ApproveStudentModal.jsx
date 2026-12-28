import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  GraduationCap,
  KeyRound,
  Link2,
  Mail,
  Plus,
  Search,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { getFunctionErrorMessage } from "../lib/functionErrors.js";
import { getStudentBatchType } from "../lib/attendanceUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const TIMING_PRESETS = [
  "Full Time (09:30 AM - 06:30 PM)",
  "Morning (09:30 AM - 01:30 PM)",
  "Afternoon (01:30 PM - 06:30 PM)",
  "Evening (05:00 PM - 07:00 PM)",
];

export default function ApproveStudentModal({
  student,
  courses = [],
  trainers = [],
  existingCourseIds = [],
  supabase,
  onCreateCourse,
  onConfirmApprove,
  onOpenAccessModal,
  onClose,
  onToast = () => {},
}) {
  const [step, setStep] = useState("assign"); // "assign" | "credentials"
  const [timing, setTiming] = useState(student.timing || "");
  const [batchType, setBatchType] = useState(() => getStudentBatchType(student));
  const [trainerId, setTrainerId] = useState(student.trainer_id || "");
  const [selectedCourseIds, setSelectedCourseIds] = useState(() =>
    Array.from(new Set(existingCourseIds || []))
  );
  const [courseSearch, setCourseSearch] = useState("");
  const [showNewCourseForm, setShowNewCourseForm] = useState(false);

  // Manual inline course creation fields
  const [newCourseName, setNewCourseName] = useState("");
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseDept, setNewCourseDept] = useState("");
  const [newCourseTrainerId, setNewCourseTrainerId] = useState(student.trainer_id || "");
  const [creatingCourse, setCreatingCourse] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(saving || creatingCourse, creatingCourse ? "Creating course…" : "Saving student approval…");

  // Credentials state (Step 2)
  const [approvedCourses, setApprovedCourses] = useState([]);
  const [inviteLink, setInviteLink] = useState("");
  const [loadingLink, setLoadingLink] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [sendingNotice, setSendingNotice] = useState(false);
  const [noticeSent, setNoticeSent] = useState(false);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) =>
      `${c.name || ""} ${c.code || ""} ${c.department || ""} ${c.instructor || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [courses, courseSearch]);

  function toggleCourse(courseId) {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  }

  async function handleCreateCourseInline() {
    if (!newCourseName.trim() || !newCourseCode.trim()) {
      setError("Please enter both Course Name and Course Code.");
      return;
    }
    setCreatingCourse(true);
    setError("");
    try {
      const matchedTrainer = trainers.find((t) => t.id === newCourseTrainerId);
      const created = await onCreateCourse({
        name: newCourseName.trim(),
        code: newCourseCode.trim().toUpperCase(),
        department: newCourseDept.trim(),
        trainer_id: newCourseTrainerId || null,
        instructor: matchedTrainer ? (matchedTrainer.full_name || matchedTrainer.email) : "",
      });
      if (created?.id) {
        setSelectedCourseIds((prev) => Array.from(new Set([...prev, created.id])));
        setNewCourseName("");
        setNewCourseCode("");
        setNewCourseDept("");
        setShowNewCourseForm(false);
        onToast(`Course "${created.code} · ${created.name}" created and selected.`);
      }
    } catch (err) {
      setError(err.message || "Could not create course.");
    } finally {
      setCreatingCourse(false);
    }
  }

  const fetchStudentCredentialsLink = async () => {
    if (!supabase || !student?.email) return;
    setLoadingLink(true);
    setLinkError("");
    try {
      const { data, error: fnErr } = await supabase.functions.invoke("admin-actions", {
        body: {
          action: "get_invite_link",
          email: student.email,
          appUrl: window.location.origin,
        },
      });
      if (fnErr || data?.error) {
        throw new Error(fnErr ? await getFunctionErrorMessage(fnErr) : data.error);
      }
      if (data?.actionLink) {
        setInviteLink(data.actionLink);
      }
    } catch (err) {
      setLinkError(err.message || "Could not generate direct sign-in link.");
    } finally {
      setLoadingLink(false);
    }
  };

  useEffect(() => {
    if (step === "credentials" && approvedCourses.length > 0 && !inviteLink && !loadingLink) {
      fetchStudentCredentialsLink();
    }
  }, [step, approvedCourses.length]);

  async function handleApproveSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onConfirmApprove(student, {
        timing: timing.trim(),
        batch_type: batchType,
        trainer_id: trainerId || null,
        courseIds: selectedCourseIds,
      });
      const assigned = courses.filter((c) => selectedCourseIds.includes(c.id));
      setApprovedCourses(assigned);
      setStep("credentials");
    } catch (err) {
      setError(err.message || "Failed to approve student.");
    } finally {
      setSaving(false);
    }
  }

  function buildCredentialsSummaryText() {
    const courseLines = approvedCourses.map((c) => `  • ${c.code} - ${c.name}`).join("\n");
    return [
      "========================================",
      " LearnForge - Student Access Credentials",
      "========================================",
      `Student:    ${student.full_name || "Student"}`,
      `Email:      ${student.email}`,
      `Portal URL: ${window.location.origin}`,
      ...(timing ? [`Timing:     ${timing}`] : []),
      "Assigned Courses:",
      courseLines || "  • General Portal Access",
      ...(inviteLink ? ["", `Direct Sign-In Link:\n${inviteLink}`] : []),
      "========================================",
      "Sign in with your registered email & password",
      "(or use the direct sign-in link above) to",
      "access your courses, syllabus, and materials.",
    ].join("\n");
  }

  async function handleCopyAllCredentials() {
    try {
      await navigator.clipboard.writeText(buildCredentialsSummaryText());
      setCopiedCreds(true);
      onToast(`Credentials copied for ${student.email}!`);
      setTimeout(() => setCopiedCreds(false), 3000);
    } catch {
      setError("Could not copy credentials to clipboard.");
    }
  }

  async function handleSendCredentialsNotification() {
    if (!supabase) return;
    setSendingNotice(true);
    setError("");
    const courseNames = approvedCourses.map((c) => `${c.code} (${c.name})`).join(", ");
    const subject = "Your LearnForge Courses & Portal Access Are Ready";
    const body = [
      `Hello ${student.full_name || "Student"},`,
      "",
      `Your LearnForge account (${student.email}) has been approved and you have been enrolled in: ${courseNames}.`,
      `Portal URL: ${window.location.origin}`,
      ...(inviteLink ? ["", `Direct Sign-In Link: ${inviteLink}`] : []),
      "",
      "Sign in to access your syllabus, assignments, tests, and study materials.",
    ].join("\n");

    try {
      const { data, error: fnErr } = await supabase.functions.invoke("admin-actions", {
        body: {
          action: "notify_students",
          studentIds: [student.id],
          subject,
          body,
        },
      });
      if (fnErr || data?.error) {
        // Fallback to direct notification insert if edge function is unavailable
        const { error: insertErr } = await supabase.from("student_notifications").insert({
          student_id: student.id,
          title: subject,
          body,
        });
        if (insertErr) throw insertErr;
        onToast(`In-app course access notification sent to ${student.email}.`);
      } else if (data?.emailSent > 0) {
        onToast(`Credentials & course notice emailed to ${student.email}!`);
      } else {
        onToast(`Course access notification & credentials sent to ${student.email}'s portal.`);
      }
      setNoticeSent(true);
    } catch (err) {
      setError(err.message || "Failed to send access notification.");
    } finally {
      setSendingNotice(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "620px" }}>
        <div className="modal-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
            <span
              className="portal-item-icon"
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "10px",
                background: step === "credentials" && approvedCourses.length > 0
                  ? "linear-gradient(135deg, #16a34a, #15803d)"
                  : "linear-gradient(135deg, #4f46e5, #4338ca)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {step === "credentials" ? <KeyRound size={20} /> : <GraduationCap size={20} />}
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: "18px" }}>
                {step === "assign"
                  ? "Accept Student & Assign Courses"
                  : approvedCourses.length > 0
                  ? "Student Approved & Credentials Ready"
                  : "Student Approved (No Courses Added Yet)"}
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
                {student.full_name || "Student"} · {student.email}
              </p>
            </div>
          </div>
          <button type="button" className="quiet-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="portal-alert error" style={{ marginBottom: "14px" }}>
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>Dismiss</button>
          </div>
        )}

        {step === "assign" ? (
          <form onSubmit={handleApproveSubmit}>
            {/* Timing & Trainer Configuration */}
            <div className="form-grid-2" style={{ gap: "12px", marginBottom: "14px" }}>
              <label className="form-field">
                <span>Class / Batch Timing (Optional)</span>
                <input
                  type="text"
                  maxLength={100}
                  value={timing}
                  onChange={(e) => setTiming(e.target.value)}
                  placeholder="e.g. Full Time (09:30 AM - 06:30 PM)"
                />
              </label>

              <label className="form-field">
                <span>Assigned Trainer (Optional)</span>
                <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
                  <option value="">Unassigned (Select later)</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name || t.email} {t.timing ? `(${t.timing})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "16px" }}>
              {TIMING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="button compact"
                  style={{
                    fontSize: "11px",
                    padding: "3px 8px",
                    background: timing === preset ? "#eff6ff" : "#f8fafc",
                    borderColor: timing === preset ? "#93c5fd" : "#e2e8f0",
                    color: timing === preset ? "#1d4ed8" : "#475569",
                    fontWeight: timing === preset ? 700 : 500,
                  }}
                  onClick={() => setTiming(preset)}
                >
                  <Clock3 size={11} /> {preset}
                </button>
              ))}
            </div>

            <div className="form-field" style={{ marginBottom: "16px" }}>
              <span>Batch Schedule (Attendance Days) *</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                {[
                  { id: "weekday", label: "Weekday Batch", sub: "Classes & Attendance: Mon – Sat" },
                  { id: "weekend", label: "Weekend Batch", sub: "Classes & Attendance: Sat & Sun" },
                ].map((opt) => {
                  const active = batchType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`button ${active ? "primary" : ""}`}
                      onClick={() => setBatchType(opt.id)}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        padding: "8px 12px",
                        height: "auto",
                        textAlign: "left",
                        background: active ? undefined : "#f8fafc",
                        borderColor: active ? undefined : "#cbd5e1",
                        color: active ? undefined : "var(--ink)",
                      }}
                    >
                      <strong style={{ fontSize: "12.5px", display: "flex", alignItems: "center", gap: "5px" }}>
                        <CalendarCheck size={13} /> {opt.label}
                      </strong>
                      <small style={{ fontSize: "11px", opacity: active ? 0.9 : 0.72, fontWeight: 500 }}>
                        {opt.sub}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Manual Course Entry / Selection */}
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "10px",
                padding: "14px",
                background: "#f8fafc",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: "10px",
                }}
              >
                <div>
                  <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                    <BookOpen size={15} style={{ color: "#4f46e5" }} />
                    Manually Select or Enter Courses
                  </strong>
                  <small style={{ color: "var(--muted)", fontSize: "11.5px", display: "block" }}>
                    No courses are added automatically. Pick courses or create one manually below.
                  </small>
                </div>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => setShowNewCourseForm((v) => !v)}
                  style={{ fontSize: "12px" }}
                >
                  {showNewCourseForm ? <><X size={12} /> Cancel New Course</> : <><Plus size={12} /> Enter New Course</>}
                </button>
              </div>

              {showNewCourseForm && (
                <div
                  style={{
                    padding: "12px",
                    background: "#ffffff",
                    border: "1px solid #c7d2fe",
                    borderRadius: "8px",
                    marginBottom: "12px",
                  }}
                >
                  <strong style={{ fontSize: "12.5px", color: "#3730a3", display: "block", marginBottom: "8px" }}>
                    Create &amp; Enter New Course Manually
                  </strong>
                  <div className="form-grid-2" style={{ gap: "8px" }}>
                    <label className="form-field">
                      <span>Course Name *</span>
                      <input
                        type="text"
                        maxLength={150}
                        value={newCourseName}
                        onChange={(e) => setNewCourseName(e.target.value)}
                        placeholder="e.g. Full Stack Python"
                      />
                    </label>
                    <label className="form-field">
                      <span>Course Code *</span>
                      <input
                        type="text"
                        maxLength={40}
                        value={newCourseCode}
                        onChange={(e) => setNewCourseCode(e.target.value)}
                        placeholder="e.g. TMIT01"
                      />
                    </label>
                    <label className="form-field">
                      <span>Department</span>
                      <input
                        type="text"
                        maxLength={100}
                        value={newCourseDept}
                        onChange={(e) => setNewCourseDept(e.target.value)}
                        placeholder="e.g. IT or SAP"
                      />
                    </label>
                    <label className="form-field">
                      <span>Instructor / Trainer</span>
                      <select
                        value={newCourseTrainerId}
                        onChange={(e) => setNewCourseTrainerId(e.target.value)}
                      >
                        <option value="">Select trainer (optional)</option>
                        {trainers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.full_name || t.email}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "10px" }}>
                    <button
                      type="button"
                      className="button primary compact"
                      disabled={creatingCourse || !newCourseName.trim() || !newCourseCode.trim()}
                      onClick={handleCreateCourseInline}
                    >
                      <Plus size={13} /> {creatingCourse ? "Creating…" : "Create & Select Course"}
                    </button>
                  </div>
                </div>
              )}

              <label className="search-box" style={{ background: "#ffffff", marginBottom: "10px" }}>
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search available courses by name or code..."
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                />
              </label>

              <div
                style={{
                  maxHeight: "200px",
                  overflowY: "auto",
                  display: "grid",
                  gap: "6px",
                  paddingRight: "2px",
                }}
              >
                {filteredCourses.map((course) => {
                  const checked = selectedCourseIds.includes(course.id);
                  return (
                    <label
                      key={course.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        padding: "8px 10px",
                        background: checked ? "#eef2ff" : "#ffffff",
                        border: `1px solid ${checked ? "#818cf8" : "#e2e8f0"}`,
                        borderRadius: "8px",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCourse(course.id)}
                          style={{ width: "16px", height: "16px", accentColor: "#4f46e5", cursor: "pointer" }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span className="course-code-badge" style={{ fontSize: "10.5px" }}>{course.code}</span>
                            <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{course.name}</strong>
                          </div>
                          {course.instructor && (
                            <small style={{ fontSize: "11px", color: "var(--muted)", display: "block" }}>
                              Faculty: {course.instructor} {course.department ? `· ${course.department}` : ""}
                            </small>
                          )}
                        </div>
                      </div>
                      {checked && (
                        <span className="badge green" style={{ fontSize: "10.5px", flexShrink: 0 }}>
                          <Check size={10} /> Selected
                        </span>
                      )}
                    </label>
                  );
                })}
                {filteredCourses.length === 0 && (
                  <div style={{ padding: "16px", textAlign: "center", color: "var(--muted)", fontSize: "12.5px" }}>
                    No matching courses found. Click &ldquo;+ Enter New Course&rdquo; above to add one manually.
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                marginTop: "14px",
                padding: "10px 12px",
                borderRadius: "8px",
                background: selectedCourseIds.length > 0 ? "#f0fdf4" : "#fffbeb",
                border: `1px solid ${selectedCourseIds.length > 0 ? "#bbf7d0" : "#fde68a"}`,
                fontSize: "12px",
                color: selectedCourseIds.length > 0 ? "#166534" : "#92400e",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <ShieldCheck size={16} style={{ flexShrink: 0 }} />
              <span>
                {selectedCourseIds.length > 0
                  ? `${selectedCourseIds.length} course${selectedCourseIds.length === 1 ? "" : "s"} selected. Once approved, access credentials and content unlock will be ready immediately.`
                  : "0 courses selected. You can accept this student now and manually add courses later; credentials unlock once courses are added."}
              </span>
            </div>

            <div className="modal-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "20px" }}>
              <button type="button" className="button" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={saving}>
                <Check size={14} />
                {saving
                  ? "Approving…"
                  : selectedCourseIds.length > 0
                  ? `Accept & Add ${selectedCourseIds.length} Course${selectedCourseIds.length === 1 ? "" : "s"}`
                  : "Accept Student (Add Courses Later)"}
              </button>
            </div>
          </form>
        ) : (
          <div>
            {approvedCourses.length > 0 ? (
              <>
                <div
                  style={{
                    padding: "14px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "10px",
                    marginBottom: "16px",
                    color: "#166534",
                    fontSize: "13px",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Courses Assigned &amp; Portal Approved!</strong>
                    <div style={{ fontSize: "12px", marginTop: "2px" }}>
                      {student.full_name || student.email} now has access to their enrolled course content. Share the credentials below.
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "14px",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div>
                    <small style={{ fontSize: "11px", color: "var(--muted)", textTransform: "uppercase", fontWeight: 700 }}>
                      Enrolled Courses ({approvedCourses.length})
                    </small>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "5px" }}>
                      {approvedCourses.map((c) => (
                        <span key={c.id} className="course-code-badge">
                          {c.code} · {c.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: "grid", gap: "6px", fontSize: "13px" }}>
                    <div>
                      <span style={{ color: "var(--muted)" }}>Portal URL: </span>
                      <strong>{window.location.origin}</strong>
                    </div>
                    <div>
                      <span style={{ color: "var(--muted)" }}>Login Email: </span>
                      <strong>{student.email}</strong>
                    </div>
                    <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                      Students who registered with a password can log in with their email &amp; password, or use the 1-click sign-in link below.
                    </small>
                  </div>

                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "10px" }}>
                    <small style={{ fontSize: "11px", color: "var(--muted)", textTransform: "uppercase", fontWeight: 700, display: "block", marginBottom: "6px" }}>
                      Direct Sign-In Credential Link
                    </small>
                    {loadingLink ? (
                      <div style={{ fontSize: "12.5px", color: "var(--muted)" }}>Generating secure sign-in link…</div>
                    ) : inviteLink ? (
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <input
                          type="text"
                          readOnly
                          value={inviteLink}
                          style={{
                            flex: 1,
                            fontSize: "12px",
                            padding: "6px 10px",
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            background: "#ffffff",
                            color: "var(--ink)",
                          }}
                        />
                        <button
                          type="button"
                          className="button compact"
                          onClick={async () => {
                            await navigator.clipboard.writeText(inviteLink);
                            onToast(`Sign-in link copied for ${student.email}!`);
                          }}
                        >
                          <Link2 size={13} /> Copy Link
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontSize: "12px", color: "#b45309", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                        <span>{linkError || "Sign-in link unavailable; student can log in using their registered email & password."}</span>
                        <button type="button" className="button compact" onClick={fetchStudentCredentialsLink}>
                          Retry Link
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="modal-actions"
                  style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "10px", marginTop: "20px" }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button type="button" className="button primary" onClick={handleCopyAllCredentials}>
                      {copiedCreds ? <><Check size={14} /> Copied!</> : <><Copy size={14} /> Copy Credentials</>}
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={sendingNotice || noticeSent}
                      onClick={handleSendCredentialsNotification}
                    >
                      {noticeSent ? (
                        <><CheckCircle2 size={14} /> Notice Sent</>
                      ) : (
                        <><Send size={14} /> {sendingNotice ? "Sending…" : "Send Credentials Notice"}</>
                      )}
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    {onOpenAccessModal && (
                      <button
                        type="button"
                        className="button"
                        onClick={() => {
                          onClose();
                          onOpenAccessModal(student);
                        }}
                      >
                        <ShieldCheck size={14} /> Permissions &amp; Notes
                      </button>
                    )}
                    <button type="button" className="button" onClick={onClose}>
                      Done
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  style={{
                    padding: "16px",
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    borderRadius: "10px",
                    color: "#92400e",
                    fontSize: "13px",
                    lineHeight: 1.5,
                  }}
                >
                  <strong>Account Approved Without Courses</strong>
                  <p style={{ margin: "6px 0 0" }}>
                    {student.full_name || student.email} has been accepted with <strong>0 courses enrolled</strong>.
                    Course content and access credentials will be ready once you manually add at least one course.
                  </p>
                </div>

                <div className="modal-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "20px" }}>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setStep("assign")}
                  >
                    <Plus size={14} /> Add Courses Now
                  </button>
                  <button type="button" className="button" onClick={onClose}>
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
