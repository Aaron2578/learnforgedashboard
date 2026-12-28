import { useState } from "react";
import { GraduationCap, X, Clock3, Trash2 } from "lucide-react";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const TIMING_PRESETS = [
  "Full Time (09:30 AM - 06:30 PM)",
  "Morning (09:30 AM - 01:30 PM)",
  "Afternoon (01:30 PM - 06:30 PM)",
  "Evening (05:00 PM - 09:00 PM)",
];

export default function EditTrainerModal({ trainer, isOwnProfile = false, onClose, onSave, onDelete }) {
  const [fullName, setFullName] = useState(trainer.full_name || "");
  const [timing, setTiming] = useState(trainer.timing || "");
  const [isApproved, setIsApproved] = useState(trainer.is_approved !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(saving, "Saving trainer details…");

  async function handleSubmit(event) {
    event.preventDefault();
    if (!fullName.trim()) {
      setError("Trainer full name is required.");
      return;
    }
    setSaving(true);
    setError("");

    try {
      const payload = {
        full_name: fullName.trim(),
        timing: timing.trim(),
      };
      if (!isOwnProfile) {
        payload.is_approved = isApproved;
      }
      await onSave(trainer.id, payload);
    } catch (err) {
      setError(err.message || "Failed to update trainer profile.");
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
      <div className="modal edit-trainer-modal w-full max-w-[540px] max-h-[92dvh] overflow-y-auto p-4 sm:p-6" role="dialog" aria-modal="true">
        <div className="modal-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              className="portal-item-icon"
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <GraduationCap size={20} />
            </span>
            <div>
              <h2>Edit Trainer Profile</h2>
              <p>Update instructor name, shift timing, and account status.</p>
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
              value={trainer.email || ""}
              className="edit-trainer-email-input"
            />
          </label>

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>Trainer Full Name *</span>
            <input
              type="text"
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Gayathri Vijay"
            />
          </label>

          <label className="form-field" style={{ marginTop: "14px" }}>
            <span>Shift / Working Hours</span>
            <input
              type="text"
              maxLength={100}
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              placeholder="e.g. Full Time (09:30 AM - 06:30 PM)"
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
              {TIMING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`button compact edit-trainer-preset-btn ${timing === preset ? "is-selected" : ""}`}
                  onClick={() => setTiming(preset)}
                >
                  <Clock3 size={11} /> {preset.split(" ")[0]} ({preset.match(/\((.*?)\)/)?.[1] || preset})
                </button>
              ))}
            </div>
          </label>

          {!isOwnProfile && (
            <div className={`edit-trainer-status-box ${isApproved ? "is-active" : "is-suspended"}`}>
              <label className="edit-trainer-status-label">
                <input
                  type="checkbox"
                  checked={isApproved}
                  onChange={(e) => setIsApproved(e.target.checked)}
                />
                <span>Account Active (Allowed to sign in &amp; instruct students)</span>
              </label>
              <small className="edit-trainer-status-hint">
                {isApproved
                  ? "Active: Instructor can access their trainer portal, courses, and assigned students."
                  : "Suspended: Instructor account is paused and cannot sign in."}
              </small>
            </div>
          )}

          <div className="modal-actions edit-trainer-modal-actions">
            {onDelete && !isOwnProfile ? (
              <button
                type="button"
                className="button danger-icon edit-trainer-delete-btn"
                onClick={() => {
                  if (window.confirm(`Are you sure you want to delete trainer ${trainer.full_name || trainer.email}?`)) {
                    onDelete(trainer);
                    onClose();
                  }
                }}
              >
                <Trash2 size={13} /> Delete Trainer
              </button>
            ) : <div className="edit-trainer-actions-spacer" />}

            <div className="edit-trainer-modal-actions-right">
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
