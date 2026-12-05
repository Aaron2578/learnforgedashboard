/**
 * Shared helpers for matching, formatting, and sorting trainer feedback & reviews.
 */

export function getReviewTimestamp(review) {
  return review?.reviewed_at || review?.updated_at || review?.created_at || null;
}

export function reviewMatchesTrainer(review, trainer) {
  if (!review || !trainer) return false;
  if (review.trainer_id && trainer.id && review.trainer_id === trainer.id) {
    return true;
  }

  // Fallback match for seeded / imported reviews not yet linked by UUID
  const revTrainerName = (review.trainer_name || "").trim().toLowerCase();
  if (!revTrainerName || review.trainer_id) return false;

  const tName = (trainer.full_name || "").trim().toLowerCase();
  const tEmail = (trainer.email || "").trim().toLowerCase();
  return (
    (tName && (tName.includes(revTrainerName) || revTrainerName.includes(tName))) ||
    (tEmail && tEmail.includes(revTrainerName))
  );
}

export function sortReviewsNewestFirst(list = []) {
  return [...list].sort(
    (a, b) => new Date(getReviewTimestamp(b) || 0) - new Date(getReviewTimestamp(a) || 0)
  );
}

export function formatReviewerMeta(review) {
  const parts = [];
  const degree = (review?.degree || "").trim();
  const designation = (review?.designation || "").trim();
  if (degree && degree !== "-") parts.push(degree);
  if (designation && designation !== "-") parts.push(designation);
  return parts.join(" · ");
}

export function getExtendedConsentFeedback(review) {
  const consent = (review?.dashboard_consent || "").trim();
  if (!consent) return "";
  // Show extra praise written in the consent column when it isn't just a short yes/ok confirmation
  const normalized = consent.toLowerCase().replace(/[.,!?\s]/g, "");
  const shortAffirmatives = new Set([
    "yes",
    "yessure",
    "sure",
    "yesofcourse",
    "ofcourseyoucanuse",
    "yescanuse",
    "ok",
    "okay",
  ]);
  if (shortAffirmatives.has(normalized) || consent.length <= 24) {
    return "";
  }
  return consent;
}
