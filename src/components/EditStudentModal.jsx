import { useState } from "react";
import { Users, X, Clock3, CalendarCheck } from "lucide-react";
import { getStudentBatchType } from "../lib/attendanceUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const STUDENT_TIMING_PRESETS = [
  "Full Time (09:30 AM - 06:30 PM)",
  "Morning (09:30 AM - 01:30 PM)",
  "Afternoon (01:30 PM - 06:30 PM)",
  "Morning Batch (10:00 AM - 12:00 PM)",
  "Evening (05:00 PM - 07:00 PM)",
];

export default function EditStudentModal({ student, trainers = [], onClose, onSave, onDelete }) {
  const [fullName, setFullName] = useState(student.full_name || "");
  const [timing, setTiming] = useState(student.timing || "");
  const [batchType, setBatchType] = useState(() => getStudentBatchType(student));
  const [trainerId, setTrainerId] = useState(student.trainer_id || "");
  const [isApproved, setIsApproved] = useState(Boolean(student.is_approved));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(saving, "Saving student details…");

  async function handleSubmit(event) {
    event.preventDefault();
    if (!fullName.trim()) {
      setError("Full name is required.");
      return;
    }
    setSaving(true);
    setError("");

    try {
      await onSave(student.id, {
        full_name: fullName.trim(),
        timing: timing.trim(),
        batch_type: batchType,
        is_approved: isApproved,
        trainer_id: trainerId || null,
      });
    } catch (err) {
      setError(err.message || "Failed to update student profile.");
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px" }}>
              <Users size={18} />
            </span>
            <div>
              <h2>Edit Student Profile</h2>
              <p>Update student name, access status, and account settings.</p>
            </div>
          </div>
          <button type="button" className="quiet-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="portal-alert error" style={{ marginBottom: "16px" }}>
            {error}
            <button type="button" onClick={() => setError("")}>Dismiss</button>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Email Address (Account Identifier)</span>
            <input
              type="email"
              disabled
              value={student.email}
              style={{ background: "#f8fafc", color: "var(--muted)" }}
            />
          </label>

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>Full Name *</span>
            <input
              type="text"
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Alex Johnson"
            />
          </label>

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>Class / Batch Timing</span>
            <input
              type="text"
              maxLength={100}
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              placeholder="e.g. Full Time (09:30 AM - 06:30 PM)"
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
              {STUDENT_TIMING_PRESETS.map((preset) => (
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
            <small style={{ display: "block", marginTop: "4px", color: "var(--muted)", fontSize: "11.5px" }}>
              Set this student's individual lecture or batch time. Appears on their dashboard.
            </small>
          </label>

          <div className="form-field" style={{ marginTop: "14px" }}>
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

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>Assigned Trainer / Instructor</span>
            <select
              value={trainerId}
              onChange={(e) => setTrainerId(e.target.value)}
            >
              <option value="">Unassigned (No Trainer Assigned)</option>
              {trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name || t.email} {t.timing ? `(${t.timing})` : ""}
                </option>
              ))}
            </select>
            <small style={{ display: "block", marginTop: "3px", color: "var(--muted)", fontSize: "11.5px" }}>
              The assigned trainer can supervise this student, take attendance, and assign tasks.
            </small>
          </label>

          <div style={{ marginTop: "18px", padding: "12px 14px", background: "#f8fafc", borderRadius: "8px", border: "1px solid var(--line)" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}>
              <input
                type="checkbox"
                checked={isApproved}
                onChange={(e) => setIsApproved(e.target.checked)}
                style={{ width: "16px", height: "16px", cursor: "pointer" }}
              />
              <span>Account Approved for Portal Access</span>
            </label>
            <small style={{ display: "block", marginTop: "4px", color: "var(--muted)", fontSize: "12px", marginLeft: "26px" }}>
              When approved, the student can sign in to view courses, assignments, and test scores.
            </small>
          </div>

          <div
            className="modal-actions"
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "24px" }}
          >
            {onDelete ? (
              <button
                type="button"
                className="button danger-icon"
                style={{ color: "var(--red)", borderColor: "rgba(239, 68, 68, 0.3)" }}
                onClick={() => {
                  onDelete(student);
                  onClose();
                }}
              >
                Delete Account
              </button>
            ) : <div />}

            <div style={{ display: "flex", gap: "10px" }}>
              <button type="button" className="button" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={saving}>
                {saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

