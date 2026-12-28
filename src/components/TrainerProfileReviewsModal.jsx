import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Send,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  formatReviewerMeta,
  getExtendedConsentFeedback,
  getReviewTimestamp,
  reviewMatchesTrainer,
  sortReviewsNewestFirst,
} from "../lib/reviewUtils";
import { useSavingOverlay } from "../lib/savingOverlay.js";

function StarRow({ rating = 0, size = 15, interactive = false, hoverRating = 0, onHover, onSelect }) {
  const display = hoverRating || rating;
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
      {[1, 2, 3, 4, 5].map((num) => {
        const filled = num <= display;
        return (
          <button
            key={num}
            type="button"
            disabled={!interactive}
            onClick={() => interactive && onSelect && onSelect(num)}
            onMouseEnter={() => interactive && onHover && onHover(num)}
            onMouseLeave={() => interactive && onHover && onHover(0)}
            aria-label={interactive ? `Rate ${num} out of 5 stars` : `${rating} out of 5 stars`}
            style={{
              background: "transparent",
              border: 0,
              padding: interactive ? "2px" : 0,
              cursor: interactive ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              color: filled ? "#f59e0b" : "#cbd5e1",
              transition: "transform 0.12s ease",
              transform: interactive && hoverRating === num ? "scale(1.15)" : "scale(1)",
            }}
          >
            <Star size={size} fill={filled ? "#f59e0b" : "none"} />
          </button>
        );
      })}
    </div>
  );
}

export { StarRow };

export default function TrainerProfileReviewsModal({
  trainer,
  courses = [],
  reviews = [],
  studentCount = null,
  currentStudentId = "",
  currentStudentName = "",
  defaultCourseName = "",
  canReview = false,
  reviewLockedReason = "",
  isOwnProfile = false,
  isAdmin = false,
  assignedStudents = [],
  onToggleStudentReview,
  onAllowAllStudentsReview,
  onLockAllStudentsReview,
  togglingPermissionId = "",
  onEditProfile,
  onSubmitReview,
  onUpdateReview = null,
  onDeleteReview,
  reviewsTableMissing = false,
  hideTrainerContact = false,
  oneTimeSubmitted = false,
  onCopyReviewsSql,
  onClose,
}) {
  const isStudentView = !isAdmin && !isOwnProfile;

  const trainerReviews = useMemo(
    () =>
      sortReviewsNewestFirst(
        reviews.filter(
          (r) => reviewMatchesTrainer(r, trainer) && (!isStudentView || r.can_use_on_dashboard !== false)
        )
      ),
    [reviews, trainer, isStudentView]
  );

  const myExistingReview = useMemo(
    () => (currentStudentId ? trainerReviews.find((r) => r.student_id === currentStudentId) : null),
    [trainerReviews, currentStudentId]
  );

  const [studentName, setStudentName] = useState(myExistingReview?.student_name || currentStudentName || "");
  const [designation, setDesignation] = useState(myExistingReview?.designation || "");
  const [degree, setDegree] = useState(myExistingReview?.degree || "");
  const [courseName, setCourseName] = useState(myExistingReview?.course_name || defaultCourseName || "");
  const [rating, setRating] = useState(myExistingReview?.rating || 5);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewText, setReviewText] = useState(myExistingReview?.review_text || "");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [editingReviewId, setEditingReviewId] = useState("");
  const [editDraft, setEditDraft] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(saving || savingEdit, "Saving review…");

  useEffect(() => {
    setStudentName(myExistingReview?.student_name || currentStudentName || "");
    setDesignation(myExistingReview?.designation || "");
    setDegree(myExistingReview?.degree || "");
    setCourseName(myExistingReview?.course_name || defaultCourseName || "");
    setRating(myExistingReview?.rating || 5);
    setReviewText(myExistingReview?.review_text || "");
  }, [
    trainer?.id,
    myExistingReview?.id,
    myExistingReview?.student_name,
    myExistingReview?.designation,
    myExistingReview?.degree,
    myExistingReview?.course_name,
    myExistingReview?.rating,
    myExistingReview?.review_text,
    currentStudentName,
    defaultCourseName,
  ]);

  if (!trainer) return null;

  const showTrainerContact = !hideTrainerContact && (isAdmin || isOwnProfile);
  const studentAlreadySubmitted = Boolean(oneTimeSubmitted || (isStudentView && myExistingReview));

  const avgRating = trainerReviews.length
    ? (trainerReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / trainerReviews.length).toFixed(1)
    : "0.0";

  const trainerCourses = courses.filter(
    (c) =>
      c.trainer_id === trainer.id ||
      (trainer.full_name && c.instructor && c.instructor.toLowerCase().trim() === trainer.full_name.toLowerCase().trim()) ||
      (trainer.email && c.instructor && c.instructor.toLowerCase().trim() === trainer.email.toLowerCase().trim())
  );

  async function handleSaveReview(e) {
    e.preventDefault();
    if (!onSubmitReview) return;
    if (studentAlreadySubmitted) {
      setError("You have already submitted a review for this trainer. Only one review is allowed.");
      return;
    }
    if (!studentName.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (!designation.trim()) {
      setError("Please enter your designation.");
      return;
    }
    if (!degree.trim()) {
      setError("Please enter your degree or qualification.");
      return;
    }
    if (!courseName.trim()) {
      setError("Please enter your course.");
      return;
    }
    if (!rating || rating < 1 || rating > 5) {
      setError("Please select a star rating from 1 to 5.");
      return;
    }
    if (!reviewText.trim()) {
      setError("Please enter your review feedback.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSubmitReview({
        trainerId: trainer.id,
        studentId: currentStudentId,
        studentName: studentName.trim(),
        designation: designation.trim(),
        degree: degree.trim(),
        courseName: courseName.trim(),
        rating,
        reviewText: reviewText.trim(),
      });
    } catch (err) {
      setError(err.message || "Could not save your review.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(review) {
    if (!onDeleteReview) return;
    if (isAdmin && !window.confirm(`Delete review by "${review.student_name || "Student"}"?`)) {
      return;
    }
    setDeletingId(review.id);
    setError("");
    try {
      await onDeleteReview(review.id);
      if (editingReviewId === review.id) {
        setEditingReviewId("");
        setEditDraft(null);
      }
      if (review.student_id === currentStudentId) {
        setRating(5);
        setReviewText("");
      }
    } catch (err) {
      setError(err.message || "Could not remove review.");
    } finally {
      setDeletingId("");
    }
  }

  function startEditReview(rev) {
    setEditingReviewId(rev.id);
    setEditDraft({
      studentName: rev.student_name || "",
      designation: rev.designation || "",
      degree: rev.degree || "",
      courseName: rev.course_name || "",
      rating: Number(rev.rating) || 5,
      hoverRating: 0,
      reviewText: rev.review_text || "",
      canUseOnDashboard: rev.can_use_on_dashboard !== false,
    });
    setError("");
  }

  async function handleSaveAdminEdit(e, rev) {
    e.preventDefault();
    if (!onUpdateReview || !editDraft) return;
    if (
      !String(editDraft.studentName || "").trim() ||
      !String(editDraft.designation || "").trim() ||
      !String(editDraft.degree || "").trim() ||
      !String(editDraft.courseName || "").trim() ||
      !String(editDraft.reviewText || "").trim()
    ) {
      setError("All review fields (Name, Designation, Degree / Qualification, Course, and Feedback) are required.");
      return;
    }
    setSavingEdit(true);
    setError("");
    try {
      await onUpdateReview(rev, editDraft);
      setEditingReviewId("");
      setEditDraft(null);
    } catch (err) {
      setError(err.message || "Could not update review.");
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal trainer-profile-reviews-modal w-full max-w-[660px] max-h-[90dvh] overflow-y-auto p-4 sm:p-6" role="dialog" aria-modal="true">
        {/* Header */}
        <div className="modal-heading" style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
            <span
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
                color: "#ffffff",
                display: "grid",
                placeItems: "center",
                fontWeight: 800,
                fontSize: "18px",
                flexShrink: 0,
              }}
            >
              {(trainer.full_name || (showTrainerContact ? trainer.email : "") || "TR").slice(0, 2).toUpperCase()}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "19px" }}>{trainer.full_name || "Instructor"}</h2>
                <span className="badge blue" style={{ fontSize: "11px" }}>
                  <GraduationCap size={11} /> Trainer / Instructor
                </span>
              </div>
              {showTrainerContact && (trainer.email || trainer.timing) && (
                <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--muted)", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  {trainer.email && <span><Mail size={12} style={{ verticalAlign: "-2px" }} /> {trainer.email}</span>}
                  {trainer.timing && (
                    <span>{trainer.email ? "· " : ""}<Clock3 size={12} style={{ verticalAlign: "-2px" }} /> {trainer.timing}</span>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="trainer-modal-header-actions">
            {isOwnProfile && onEditProfile && (
              <button
                type="button"
                className="button compact trainer-modal-edit-btn"
                onClick={() => {
                  onClose();
                  onEditProfile();
                }}
              >
                <Pencil size={12} /> Edit Profile
              </button>
            )}
            <button type="button" className="quiet-icon" onClick={onClose} aria-label="Close trainer profile">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Courses, Student Count & Rating Summary */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
            gap: "12px",
            marginBottom: "18px",
          }}
        >
          <div className="trainer-modal-summary-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "11px", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
                Trainer Rating
              </span>
              {studentCount !== null && studentCount !== undefined && (
                <span className="badge blue" style={{ fontSize: "11px", padding: "2px 8px" }}>
                  <Users size={11} /> {studentCount} Student{studentCount === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "6px" }}>
              <strong style={{ fontSize: "26px", color: "var(--ink)", lineHeight: 1 }}>{avgRating}</strong>
              <div>
                <StarRow rating={Math.round(Number(avgRating))} size={15} />
                <div style={{ fontSize: "11.5px", color: "var(--muted)", marginTop: "2px" }}>
                  {trainerReviews.length} review{trainerReviews.length === 1 ? "" : "s"}
                </div>
              </div>
            </div>
          </div>

          <div className="trainer-modal-summary-card">
            <span style={{ fontSize: "11px", textTransform: "uppercase", fontWeight: 700, color: "var(--muted)" }}>
              Assigned Courses ({trainerCourses.length})
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
              {trainerCourses.length > 0 ? (
                trainerCourses.map((c) => (
                  <span key={c.id} className="course-code-badge" style={{ fontSize: "11px" }}>
                    <BookOpen size={10} /> {c.code} · {c.name}
                  </span>
                ))
              ) : (
                <span style={{ fontSize: "12px", color: "var(--muted)", fontStyle: "italic" }}>
                  General Instruction &amp; Mentoring
                </span>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="portal-alert error" style={{ marginBottom: "14px" }}>
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>Dismiss</button>
          </div>
        )}

        {reviewsTableMissing && (
          <div
            className="portal-alert"
            style={{
              marginBottom: "14px",
              background: "#fffbeb",
              borderColor: "#fde68a",
              color: "#92400e",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "8px",
            }}
          >
            <span>
              <strong>Database Setup Needed:</strong> The <code>trainer_reviews</code> table is not created yet in Supabase. Run migration <code>20261205000003_trainer_reviews_extended_and_seed_aaron.sql</code> in Supabase SQL Editor to create the table and load Aaron&apos;s reviews.
            </span>
            {onCopyReviewsSql && (
              <button type="button" className="button compact" onClick={onCopyReviewsSql}>
                Copy Setup SQL
              </button>
            )}
          </div>
        )}

        {isStudentView && studentAlreadySubmitted && !reviewsTableMissing && (
          <div
            className="portal-alert"
            style={{
              marginBottom: "16px",
              background: "#f0fdf4",
              borderColor: "#bbf7d0",
              color: "#166534",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <CheckCircle2 size={15} style={{ color: "#16a34a", flexShrink: 0 }} />
            <span>
              <strong>Review Submitted:</strong> You have already submitted your review for this trainer (one-time review only).
            </span>
          </div>
        )}

        {!canReview && !isOwnProfile && !isAdmin && !studentAlreadySubmitted && reviewLockedReason && !reviewsTableMissing && (
          <div
            className="portal-alert"
            style={{
              marginBottom: "16px",
              background: "#f8fafc",
              borderColor: "#cbd5e1",
              color: "#334155",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <Lock size={15} style={{ color: "#4f46e5", flexShrink: 0 }} />
            <span>
              <strong>Rating &amp; Feedback Locked:</strong> {reviewLockedReason}
            </span>
          </div>
        )}

        {/* Admin Control: Allow / Lock Student Rating & Feedback */}
        {isAdmin && onToggleStudentReview && assignedStudents.length > 0 && (
          <div
            style={{
              padding: "14px 16px",
              background: "#f8fafc",
              border: "1px solid #cbd5e1",
              borderRadius: "10px",
              marginBottom: "18px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
              <div>
                <strong style={{ fontSize: "13px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Star size={14} style={{ color: "#f59e0b" }} />
                  Student Rating &amp; Feedback Permissions ({assignedStudents.filter((s) => s._reviewUnlocked).length}/{assignedStudents.length} allowed)
                </strong>
                <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                  Allow students to send their star rating and feedback for {trainer.full_name || "this trainer"}.
                </small>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                {onAllowAllStudentsReview && assignedStudents.some((s) => !s._reviewUnlocked) && (
                  <button
                    type="button"
                    className="button primary compact"
                    disabled={Boolean(togglingPermissionId)}
                    onClick={() => onAllowAllStudentsReview(assignedStudents)}
                  >
                    <CheckCircle2 size={12} /> Turn All ON
                  </button>
                )}
                {onLockAllStudentsReview && assignedStudents.some((s) => s._reviewUnlocked) && (
                  <button
                    type="button"
                    className="button compact"
                    disabled={Boolean(togglingPermissionId)}
                    onClick={() => onLockAllStudentsReview(assignedStudents)}
                    style={{
                      background: "#fef2f2",
                      color: "#b91c1c",
                      borderColor: "#fecaca",
                    }}
                  >
                    <Lock size={12} /> Turn All OFF
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))", gap: "8px", maxHeight: "170px", overflowY: "auto" }}>
              {assignedStudents.map((s) => {
                const allowed = Boolean(s._reviewUnlocked);
                const isBusy = togglingPermissionId === s.id || togglingPermissionId === "all";
                return (
                  <div
                    key={s.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "6px 10px",
                      background: "#ffffff",
                      border: `1px solid ${allowed ? "#86efac" : "#e2e8f0"}`,
                      borderRadius: "8px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: "12px", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.full_name || "Student"}
                      </strong>
                      <small style={{ fontSize: "10.5px", color: "var(--muted)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.email}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="button compact"
                      disabled={isBusy}
                      onClick={() => onToggleStudentReview(s, !allowed)}
                      style={{
                        fontSize: "11px",
                        padding: "3px 8px",
                        minHeight: "26px",
                        flexShrink: 0,
                        background: allowed ? "#dcfce7" : "#fefce8",
                        color: allowed ? "#166534" : "#92400e",
                        borderColor: allowed ? "#86efac" : "#fde68a",
                      }}
                    >
                      {allowed ? "Rating: ON ✓" : "Rating: OFF"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Student Review Submission Form */}
        {canReview && !reviewsTableMissing && !studentAlreadySubmitted && (
          <form
            onSubmit={handleSaveReview}
            style={{
              padding: "14px 16px",
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              borderRadius: "10px",
              marginBottom: "18px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
              <strong style={{ fontSize: "13.5px", color: "#312e81", display: "flex", alignItems: "center", gap: "6px" }}>
                <MessageSquare size={15} />
                {myExistingReview ? "Update Your Review for This Trainer" : "Share Your Review for This Trainer"}
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <StarRow
                  rating={rating}
                  hoverRating={hoverRating}
                  onHover={setHoverRating}
                  onSelect={setRating}
                  size={19}
                  interactive={true}
                />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#4338ca" }}>{rating}/5</span>
              </div>
            </div>

            <div className="form-grid-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5" style={{ marginBottom: "10px" }}>
              <label className="form-field" style={{ margin: 0 }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Student / Reviewer Name *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Enter your full name"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  style={{
                    padding: "8px 11px",
                    borderRadius: "8px",
                    border: "1px solid #c7d2fe",
                    background: "#ffffff",
                    fontSize: "13px",
                  }}
                />
              </label>
              <label className="form-field" style={{ margin: 0 }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Designation *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. College Student, Software Developer, Intern"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  style={{
                    padding: "8px 11px",
                    borderRadius: "8px",
                    border: "1px solid #c7d2fe",
                    background: "#ffffff",
                    fontSize: "13px",
                  }}
                />
              </label>
              <label className="form-field" style={{ margin: 0 }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Degree / Qualification *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="e.g. B.E., MBA"
                  value={degree}
                  onChange={(e) => setDegree(e.target.value)}
                  style={{
                    padding: "8px 11px",
                    borderRadius: "8px",
                    border: "1px solid #c7d2fe",
                    background: "#ffffff",
                    fontSize: "13px",
                  }}
                />
              </label>
              <label className="form-field" style={{ margin: 0 }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81" }}>Course *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. DATA ANALYST, SAP ABAP, Python"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  style={{
                    padding: "8px 11px",
                    borderRadius: "8px",
                    border: "1px solid #c7d2fe",
                    background: "#ffffff",
                    fontSize: "13px",
                  }}
                />
              </label>
            </div>

            <label className="form-field" style={{ margin: 0 }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#312e81", marginBottom: "4px" }}>Review Feedback *</span>
              <textarea
                rows={3}
                maxLength={600}
                required
                placeholder={`Share your feedback about ${trainer.full_name || "your trainer"}'s teaching, clarity, and support...`}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid #c7d2fe",
                  background: "#ffffff",
                  fontSize: "13px",
                  resize: "vertical",
                }}
              />
            </label>

            <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: "8px", marginTop: "10px" }}>
              {myExistingReview && onDeleteReview && (
                <button
                  type="button"
                  className="button compact danger-icon"
                  disabled={deletingId === myExistingReview.id}
                  onClick={() => handleDelete(myExistingReview)}
                >
                  <Trash2 size={13} /> Delete My Review
                </button>
              )}
              <button
                type="submit"
                className="button primary compact"
                disabled={saving || !studentName.trim() || !designation.trim() || !degree.trim() || !courseName.trim() || !reviewText.trim()}
              >
                <Send size={13} /> {saving ? "Saving…" : myExistingReview ? "Update Review" : "Submit Review"}
              </button>
            </div>
          </form>
        )}

        {/* Student Reviews Feed */}
        <div>
          <strong style={{ fontSize: "13.5px", color: "var(--ink)", display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" }}>
            <Star size={15} style={{ color: "#f59e0b" }} />
            Student Reviews ({trainerReviews.length})
          </strong>

          {trainerReviews.length > 0 ? (
            <div style={{ display: "grid", gap: "10px" }}>
              {trainerReviews.map((rev) => {
                const isMine = Boolean(currentStudentId && rev.student_id === currentStudentId);
                const reviewerMeta = formatReviewerMeta(rev);
                const extraPraise = getExtendedConsentFeedback(rev);
                const revDate = getReviewTimestamp(rev);
                const canDeleteCard = Boolean(onDeleteReview && isAdmin);
                const canEditCard = Boolean(isAdmin && onUpdateReview);
                const isEditingCard = editingReviewId === rev.id && editDraft;
                return (
                  <div
                    key={rev.id}
                    style={{
                      padding: "12px 14px",
                      background: isMine ? "#f8fafc" : "#ffffff",
                      border: `1px solid ${isMine ? "#93c5fd" : "#e2e8f0"}`,
                      borderRadius: "10px",
                    }}
                  >
                    {isEditingCard ? (
                      <form onSubmit={(e) => handleSaveAdminEdit(e, rev)} style={{ display: "grid", gap: "10px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <strong style={{ fontSize: "13px", color: "var(--ink)" }}>Edit Student Review</strong>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <StarRow
                              rating={editDraft.rating}
                              hoverRating={editDraft.hoverRating || 0}
                              onHover={(val) => setEditDraft((prev) => ({ ...prev, hoverRating: val }))}
                              onSelect={(val) => setEditDraft((prev) => ({ ...prev, rating: val }))}
                              size={17}
                              interactive={true}
                            />
                            <span style={{ fontSize: "12px", fontWeight: 700, color: "#92400e" }}>{editDraft.rating}/5</span>
                          </div>
                        </div>

                        <div className="form-grid-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="form-field" style={{ margin: 0 }}>
                            <span style={{ fontSize: "11.5px", fontWeight: 700 }}>Name *</span>
                            <input
                              type="text"
                              required
                              maxLength={120}
                              value={editDraft.studentName}
                              onChange={(e) => setEditDraft((prev) => ({ ...prev, studentName: e.target.value }))}
                            />
                          </label>
                          <label className="form-field" style={{ margin: 0 }}>
                            <span style={{ fontSize: "11.5px", fontWeight: 700 }}>Designation *</span>
                            <input
                              type="text"
                              required
                              maxLength={120}
                              placeholder="e.g. Software Developer, Intern"
                              value={editDraft.designation}
                              onChange={(e) => setEditDraft((prev) => ({ ...prev, designation: e.target.value }))}
                            />
                          </label>
                          <label className="form-field" style={{ margin: 0 }}>
                            <span style={{ fontSize: "11.5px", fontWeight: 700 }}>Degree / Qualification *</span>
                            <input
                              type="text"
                              required
                              maxLength={80}
                              placeholder="e.g. B.E., MBA"
                              value={editDraft.degree}
                              onChange={(e) => setEditDraft((prev) => ({ ...prev, degree: e.target.value }))}
                            />
                          </label>
                          <label className="form-field" style={{ margin: 0 }}>
                            <span style={{ fontSize: "11.5px", fontWeight: 700 }}>Course Name *</span>
                            <input
                              type="text"
                              required
                              maxLength={120}
                              placeholder="e.g. Python, SAP ABAP"
                              value={editDraft.courseName}
                              onChange={(e) => setEditDraft((prev) => ({ ...prev, courseName: e.target.value }))}
                            />
                          </label>
                        </div>

                        <label className="form-field" style={{ margin: 0 }}>
                          <span style={{ fontSize: "11.5px", fontWeight: 700 }}>Feedback *</span>
                          <textarea
                            rows={3}
                            required
                            maxLength={1000}
                            value={editDraft.reviewText}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, reviewText: e.target.value }))}
                          />
                        </label>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={Boolean(editDraft.canUseOnDashboard)}
                              onChange={(e) => setEditDraft((prev) => ({ ...prev, canUseOnDashboard: e.target.checked }))}
                            />
                            <span>Approved for Dashboard Showcase</span>
                          </label>
                          <div style={{ display: "flex", gap: "8px" }}>
                            <button
                              type="button"
                              className="button compact"
                              disabled={savingEdit}
                              onClick={() => {
                                setEditingReviewId("");
                                setEditDraft(null);
                              }}
                            >
                              Cancel
                            </button>
                            <button type="submit" className="button primary compact" disabled={savingEdit}>
                              <CheckCircle2 size={13} /> {savingEdit ? "Saving…" : "Save Changes"}
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                        <span
                          className="student-avatar"
                          style={{ width: "30px", height: "30px", fontSize: "11px", flexShrink: 0 }}
                        >
                          {(rev.student_name || "S").slice(0, 1).toUpperCase()}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <div className="lf-review-name-row">
                              <strong style={{ fontSize: "13px", color: "var(--ink)" }}>
                                {rev.student_name || "Student"}
                              </strong>
                              <span className="lf-review-verified-icon" title="Authorised & Verified Review" aria-label="Authorised & Verified Review">
                                <BadgeCheck size={14} />
                              </span>
                            </div>
                            {rev.course_name && (
                              <span className="course-code-badge" style={{ fontSize: "10px", padding: "1px 6px" }}>
                                <BookOpen size={9} /> {rev.course_name}
                              </span>
                            )}
                            {rev.can_use_on_dashboard && (
                              <span className="badge green" style={{ fontSize: "10px", padding: "1px 6px" }} title="Approved for dashboard showcase">
                                <CheckCircle2 size={10} /> Dashboard Approved
                              </span>
                            )}
                            {isMine && (
                              <span className="badge blue" style={{ fontSize: "10px" }}>
                                <UserCheck size={10} /> Your Review
                              </span>
                            )}
                          </div>
                          <small style={{ fontSize: "11px", color: "var(--muted)", display: "block", marginTop: "2px" }}>
                            {reviewerMeta ? `${reviewerMeta} · ` : ""}
                            {revDate ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(revDate)) : ""}
                            {isAdmin && rev.reviewer_email ? ` · ${rev.reviewer_email}` : ""}
                          </small>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <StarRow rating={rev.rating} size={14} />
                        {canEditCard && (
                          <button
                            type="button"
                            className="quiet-icon"
                            onClick={() => startEditReview(rev)}
                            title="Edit review"
                            aria-label="Edit review"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {canDeleteCard && (
                          <button
                            type="button"
                            className="quiet-icon danger-icon"
                            disabled={deletingId === rev.id}
                            onClick={() => handleDelete(rev)}
                            title="Delete review"
                            aria-label="Delete review"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {rev.review_text && (
                      <p className="lf-review-text">
                        {rev.review_text}
                      </p>
                    )}
                    {extraPraise && (
                      <p className="lf-review-extra">
                        &ldquo;{extraPraise}&rdquo;
                      </p>
                    )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card portal-empty trainer-modal-empty">
              <Star size={22} />
              <strong>No reviews yet</strong>
              <span>
                {canReview
                  ? "Be the first student to share a review for this trainer."
                  : "Student reviews submitted for this trainer will appear here."}
              </span>
            </div>
          )}
        </div>

        <div className="modal-actions" style={{ display: "flex", justifyContent: "flex-end", marginTop: "18px" }}>
          <button type="button" className="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
