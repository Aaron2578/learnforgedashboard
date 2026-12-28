import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  Send,
  X,
} from "lucide-react";
import { getEmbedUrl } from "./SecureDocumentViewer.jsx";
import {
  downloadStorageBlob,
  getSubmissionFileName,
  getSubmissionMimeType,
  resolveStorageSignedUrl,
  triggerDocumentDownload,
} from "../lib/driveUtils.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

function getFileExtension(text = "") {
  const clean = text.split(/[?#]/)[0].trim().toLowerCase();
  const match = clean.match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "";
}

function isNonInlineOfficeOrArchive(nameOrUrl = "", mimeType = "") {
  const ext = getFileExtension(nameOrUrl);
  if (["doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip", "rar", "7z", "tar"].includes(ext)) {
    return true;
  }
  return /msword|wordprocessingml|spreadsheetml|presentationml|application\/zip|x-zip/i.test(mimeType || "");
}

function isImageFile(nameOrUrl = "", mimeType = "") {
  const ext = getFileExtension(nameOrUrl);
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) return true;
  return /^image\//i.test(mimeType || "");
}

function isPdfFile(nameOrUrl = "", mimeType = "") {
  const ext = getFileExtension(nameOrUrl);
  if (ext === "pdf") return true;
  return /application\/pdf/i.test(mimeType || "");
}

function isPlainTextFile(nameOrUrl = "", mimeType = "") {
  const ext = getFileExtension(nameOrUrl);
  if (["txt", "md", "csv", "json", "py", "js", "html", "css", "sql"].includes(ext)) return true;
  return /^text\//i.test(mimeType || "");
}

function formatDate(val, fallback = "Not submitted") {
  if (!val) return fallback;
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return fallback;
    return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return fallback;
  }
}

export default function SubmissionEvaluationModal({
  supabase,
  assignment,
  student,
  submission,
  course = null,
  evaluatorRole = "Instructor",
  onSaved = () => {},
  onClose = () => {},
}) {
  const maxMarks = Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100;
  const [grade, setGrade] = useState(
    submission?.grade !== null && submission?.grade !== undefined ? String(submission.grade) : ""
  );
  const [feedback, setFeedback] = useState(submission?.feedback || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(saving, "Saving evaluation…");
  const [downloading, setDownloading] = useState(false);

  const [resolvedUrl, setResolvedUrl] = useState("");
  const [blobUrl, setBlobUrl] = useState("");
  const [textPreview, setTextPreview] = useState("");
  const [resolvedMime, setResolvedMime] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [reloadSeq, setReloadSeq] = useState(0);

  const filePath = submission?.file_path || "";
  const linkUrl =
    submission?.submission_link ||
    (submission?.submission_type === "Link" ? submission?.answer_text : "") ||
    "";
  const fileName = filePath ? getSubmissionFileName(filePath, "Student_Submission") : "";
  const initialMime = filePath ? getSubmissionMimeType(filePath) : "";

  useEffect(() => {
    setGrade(
      submission?.grade !== null && submission?.grade !== undefined ? String(submission.grade) : ""
    );
    setFeedback(submission?.feedback || "");
    setError("");
  }, [submission?.id, submission?.grade, submission?.feedback]);

  useEffect(() => {
    let active = true;
    let createdBlobUrl = "";
    const controller = new AbortController();

    async function handleLoadedBlob(rawBlob, hintMime = "") {
      const effectiveMime = isPdfFile(fileName, hintMime || rawBlob.type)
        ? "application/pdf"
        : (hintMime || rawBlob.type || "application/octet-stream").split(";")[0];

      if (isNonInlineOfficeOrArchive(fileName, effectiveMime) || effectiveMime === "application/octet-stream") {
        if (active) setResolvedMime(effectiveMime);
        return;
      }

      if (isPlainTextFile(fileName, effectiveMime)) {
        const text = await rawBlob.text();
        if (active) {
          setResolvedMime(effectiveMime);
          setTextPreview(text.slice(0, 50000));
        }
        return;
      }

      const typedBlob =
        rawBlob.type === effectiveMime ? rawBlob : new Blob([rawBlob], { type: effectiveMime });
      createdBlobUrl = URL.createObjectURL(typedBlob);
      if (active) {
        setResolvedMime(effectiveMime);
        setBlobUrl(createdBlobUrl);
      }
    }

    async function loadPreview() {
      setResolvedUrl("");
      setBlobUrl("");
      setTextPreview("");
      setResolvedMime(initialMime);
      setPreviewError("");

      if (!filePath && !linkUrl) return;

      setLoadingPreview(true);
      try {
        const targetUrl = filePath
          ? await resolveStorageSignedUrl(supabase, filePath, linkUrl, "assignment-files")
          : linkUrl;

        if (!active) return;

        if (!targetUrl && filePath && !filePath.startsWith("http") && !filePath.startsWith("data:")) {
          const { blob, errorMessage } = await downloadStorageBlob(supabase, filePath, "assignment-files");
          if (!active) return;
          if (blob) {
            await handleLoadedBlob(blob, initialMime);
            return;
          }
          setPreviewError(errorMessage || "File could not be retrieved from storage.");
          return;
        }

        if (!targetUrl) {
          setPreviewError("No preview link could be generated for this submission.");
          return;
        }

        setResolvedUrl(targetUrl);

        if (targetUrl.startsWith("data:")) {
          const parts = targetUrl.split(",");
          const mimeMatch = parts[0].match(/:(.*?);/);
          const mime = mimeMatch ? mimeMatch[1] : initialMime || "application/pdf";
          const rawData = parts[1] || "";
          let blob;
          if (/;base64/i.test(parts[0])) {
            const byteString = atob(rawData.replace(/\s/g, ""));
            const ab = new ArrayBuffer(byteString.length);
            const ia = new Uint8Array(ab);
            for (let i = 0; i < byteString.length; i += 1) {
              ia[i] = byteString.charCodeAt(i);
            }
            blob = new Blob([ab], { type: mime });
          } else {
            blob = new Blob([decodeURIComponent(rawData)], { type: mime });
          }
          await handleLoadedBlob(blob, mime);
          return;
        }

        if (/supabase\.co\/storage\/v1\/object\//i.test(targetUrl)) {
          if (isNonInlineOfficeOrArchive(fileName || targetUrl, initialMime)) {
            return;
          }
          try {
            const res = await fetch(targetUrl, { signal: controller.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const rawBlob = await res.blob();
            const serverType = res.headers.get("content-type") || rawBlob.type || initialMime || "";
            await handleLoadedBlob(rawBlob, serverType);
            return;
          } catch (fetchErr) {
            if (fetchErr?.name === "AbortError") return;
            const { blob, errorMessage } = await downloadStorageBlob(supabase, filePath, "assignment-files");
            if (!active) return;
            if (blob) {
              await handleLoadedBlob(blob, initialMime);
              return;
            }
            console.warn("Falling back to signed URL in iframe:", errorMessage || fetchErr?.message);
          }
        }
      } catch (err) {
        if (err?.name !== "AbortError") {
          console.warn("Submission preview warning:", err?.message || err);
          if (active) setPreviewError(err?.message || "Could not preview submitted file.");
        }
      } finally {
        if (active) setLoadingPreview(false);
      }
    }

    loadPreview();

    return () => {
      active = false;
      controller.abort();
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [supabase, filePath, linkUrl, fileName, initialMime, reloadSeq]);

  const effectiveName = fileName || resolvedUrl || linkUrl || "";
  const isOfficeDoc =
    Boolean(filePath) &&
    (isNonInlineOfficeOrArchive(effectiveName, resolvedMime) || resolvedMime === "application/octet-stream");
  const isImage = Boolean(filePath) && !isOfficeDoc && isImageFile(effectiveName, resolvedMime);
  const isPdf = Boolean(filePath) && isPdfFile(effectiveName, resolvedMime);
  const activePreviewUrl = blobUrl || resolvedUrl;
  const embedUrl = !isOfficeDoc && !textPreview && !previewError && activePreviewUrl ? getEmbedUrl(activePreviewUrl, isPdf) : "";

  async function handleDownload() {
    if (!filePath && !linkUrl) return;
    setDownloading(true);
    setError("");
    try {
      await triggerDocumentDownload(
        supabase,
        filePath,
        fileName || `${student?.full_name || "student"}-submission`,
        linkUrl,
        "assignment-files"
      );
    } catch (err) {
      setError(err?.message || "Could not download submitted file.");
    } finally {
      setDownloading(false);
    }
  }

  function handleOpenNewTab() {
    const target = blobUrl || resolvedUrl || linkUrl;
    if (target) {
      window.open(target, "_blank", "noopener,noreferrer");
    }
  }

  async function handleSaveEvaluation(event) {
    event.preventDefault();
    const numericGrade = Number(grade);
    if (grade === "" || !Number.isFinite(numericGrade) || numericGrade < 0 || numericGrade > maxMarks) {
      setError(`Please enter a valid score between 0 and ${maxMarks}.`);
      return;
    }

    setSaving(true);
    setError("");
    try {
      const payload = {
        assignment_id: assignment.id,
        student_id: student.id,
        grade: numericGrade,
        feedback: feedback.trim() || null,
        graded_at: new Date().toISOString(),
        answer_text: submission?.answer_text || `${evaluatorRole} Evaluation`,
        submission_type: submission?.submission_type || (linkUrl ? "Link" : "File"),
        submission_link: submission?.submission_link || null,
        file_path: submission?.file_path || null,
        status: "Completed",
        submitted_at: submission?.submitted_at || new Date().toISOString(),
      };
      if (submission?.id) {
        payload.id = submission.id;
      }

      const { data: savedRow, error: saveErr } = await supabase
        .from("assignment_submissions")
        .upsert(payload, { onConflict: "assignment_id,student_id" })
        .select()
        .single();

      if (saveErr) throw saveErr;
      onSaved(savedRow || payload);
    } catch (err) {
      setError(err?.message || "Could not save evaluation.");
    } finally {
      setSaving(false);
    }
  }

  const numericPreview = Number(grade);
  const pct =
    grade !== "" && Number.isFinite(numericPreview) && maxMarks > 0
      ? Math.round((numericPreview / maxMarks) * 100)
      : null;

  return (
    <div
      className="secure-viewer-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Evaluate submission: ${assignment?.title || "Assignment"}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="secure-viewer-container w-full max-w-[1260px] h-full sm:h-[min(92vh,920px)]">
        <header className="secure-viewer-header flex flex-wrap items-center justify-between gap-2.5 p-3 sm:px-5">
          <div className="secure-viewer-header-info">
            <span className="secure-shield-badge" style={{ background: "#f0fdf4", color: "#15803d" }}>
              <Award size={15} />
              <span>Submission Review &amp; Evaluation</span>
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 className="secure-viewer-title">
                {assignment?.title || "Assignment Submission"}
              </h2>
              <p className="secure-viewer-subtitle">
                {student?.full_name || "Student"} ({student?.email || "No email"})
                {course ? ` · ${course.code}` : ""}
                {submission?.submitted_at ? ` · Submitted ${formatDate(submission.submitted_at)}` : " · Pending upload"}
              </p>
            </div>
          </div>

          <div className="secure-viewer-actions flex flex-wrap items-center gap-2">
            {filePath && (
              <button
                className="button primary compact"
                type="button"
                onClick={handleDownload}
                disabled={downloading}
              >
                <Download size={13} />
                <span>{downloading ? "Downloading…" : "Download File"}</span>
              </button>
            )}
            {(resolvedUrl || linkUrl) && !isOfficeDoc && (
              <button
                className="button compact"
                type="button"
                onClick={handleOpenNewTab}
              >
                <ExternalLink size={13} />
                <span>Open in New Tab</span>
              </button>
            )}
            <button
              className="quiet-icon secure-close-btn"
              type="button"
              onClick={onClose}
              aria-label="Close submission evaluator"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="eval-modal-body">
          {/* Left Pane: Submitted Document / Link / Written Answer Preview */}
          <div className="eval-preview-pane">
            {loadingPreview ? (
              <div className="secure-viewer-empty" style={{ flex: 1 }}>
                <span className="compiler-spinner" style={{ width: "26px", height: "26px" }} />
                <strong>Loading submitted document…</strong>
                <p>Preparing preview of {fileName || "student submission"}.</p>
              </div>
            ) : textPreview ? (
              <div style={{ flex: 1, overflow: "auto", padding: "20px", background: "#0f172a", color: "#e2e8f0" }}>
                <div style={{ marginBottom: "10px", fontSize: "12px", color: "#94a3b8", fontWeight: 600 }}>
                  {fileName}
                </div>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", lineHeight: 1.55 }}>
                  {textPreview}
                </pre>
              </div>
            ) : isOfficeDoc ? (
              <div className="secure-viewer-empty" style={{ flex: 1 }}>
                <FileText size={34} />
                <strong>{fileName || "Attached Document"}</strong>
                <p style={{ maxWidth: "420px" }}>
                  Word, Excel, PowerPoint, and archive files cannot be rendered natively inside the browser frame. Download the file to review it locally, then enter your evaluation on the right.
                </p>
                <button className="button primary" type="button" onClick={handleDownload} disabled={downloading}>
                  <Download size={14} /> {downloading ? "Downloading…" : "Download Submitted File"}
                </button>
              </div>
            ) : isImage && activePreviewUrl ? (
              <div style={{ flex: 1, minHeight: 0, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: "18px", overflow: "auto", background: "#0f172a" }}>
                <img
                  src={activePreviewUrl}
                  alt={fileName || "Submitted document"}
                  style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: "8px" }}
                />
              </div>
            ) : embedUrl ? (
              <iframe
                src={embedUrl}
                title={fileName || "Student Submission Preview"}
                className="secure-viewer-frame"
                allow="autoplay; encrypted-media; fullscreen"
                loading="eager"
              />
            ) : filePath ? (
              <div className="secure-viewer-empty" style={{ flex: 1 }}>
                <AlertCircle size={32} />
                <strong>{fileName || "Submitted File"}</strong>
                <p style={{ maxWidth: "440px" }}>
                  {previewError
                    ? `Could not load inline preview: ${previewError}`
                    : "Preview is unavailable for this file format."}
                </p>
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center" }}>
                  <button className="button primary" type="button" onClick={handleDownload} disabled={downloading}>
                    <Download size={14} /> {downloading ? "Downloading…" : "Download File"}
                  </button>
                  <button className="button" type="button" onClick={() => setReloadSeq((n) => n + 1)}>
                    Retry Preview
                  </button>
                </div>
              </div>
            ) : (
              <div className="secure-viewer-empty" style={{ flex: 1 }}>
                {submission ? <FileText size={32} /> : <Clock3 size={32} />}
                <strong>
                  {submission?.answer_text === "(File attachment)" || submission?.answer_text === "(File removed by administrator)" || submission?.answer_text === "(File removed by trainer)"
                    ? "No stored file is currently available"
                    : submission
                    ? "No file attachment attached"
                    : "No file submitted yet"}
                </strong>
                <p style={{ maxWidth: "420px" }}>
                  {submission?.answer_text && submission.answer_text !== "(File attachment)"
                    ? "Review the student's written remarks in the evaluation panel, or record an in-class evaluation."
                    : submission
                    ? "No file is stored for this submission yet (or a previous file was cleared). The student can upload/re-upload from their Assignments tab, or you can enter an evaluation on the right."
                    : "The student has not uploaded a file yet. You can still record an in-person / offline grade and feedback."}
                </p>
              </div>
            )}
          </div>

          {/* Right Pane: Student Notes + Evaluation Form */}
          <aside className="eval-form-pane">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
              <span className={`badge ${submission?.graded_at ? "green" : submission ? "blue" : "amber"}`} style={{ fontSize: "11.5px", fontWeight: 700 }}>
                {submission?.graded_at
                  ? `Evaluated · ${submission.grade}/${maxMarks}`
                  : submission
                  ? `Submitted (${submission.submission_type || (filePath ? "File" : "Text")})`
                  : "Pending Submission"}
              </span>
              {fileName && (
                <span style={{ fontSize: "11.5px", color: "var(--muted)", fontWeight: 600, wordBreak: "break-all" }}>
                  {fileName}
                </span>
              )}
            </div>

            {linkUrl && (
              <div style={{ padding: "10px 12px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px" }}>
                <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#1e40af", marginBottom: "4px" }}>
                  Submitted URL Link
                </div>
                <a
                  href={linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: "12px", color: "#1d4ed8", wordBreak: "break-all", display: "inline-flex", alignItems: "center", gap: "5px" }}
                >
                  <ExternalLink size={12} /> {linkUrl}
                </a>
              </div>
            )}

            {submission?.answer_text && submission.answer_text !== "(File attachment)" && submission.submission_type !== "Link" && (
              <div style={{ padding: "10px 12px", background: "#f8fafc", border: "1px solid var(--line)", borderRadius: "8px" }}>
                <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--ink)", marginBottom: "4px" }}>
                  Student Response / Remarks
                </div>
                <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink)", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                  {submission.answer_text}
                </p>
              </div>
            )}

            <form onSubmit={handleSaveEvaluation} style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "4px" }}>
              {error && (
                <div className="portal-alert error" role="alert" style={{ margin: 0 }}>
                  <AlertCircle size={14} />
                  <span>{error}</span>
                </div>
              )}

              <label className="form-field">
                <span>
                  Score (out of {maxMarks}){pct !== null ? ` · ${pct}%` : ""}
                </span>
                <input
                  type="number"
                  min="0"
                  max={maxMarks}
                  step="0.5"
                  required
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  placeholder={`0 - ${maxMarks}`}
                />
              </label>

              <label className="form-field">
                <span>Evaluation Feedback / Remarks</span>
                <textarea
                  rows={5}
                  maxLength={2000}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Write constructive feedback on the student's submitted document..."
                />
              </label>

              {submission?.graded_at && (
                <small style={{ color: "#15803d", display: "flex", alignItems: "center", gap: "5px", fontSize: "11.5px" }}>
                  <CheckCircle2 size={13} /> Last evaluated {formatDate(submission.graded_at)}
                </small>
              )}

              <div className="form-actions" style={{ marginTop: "6px" }}>
                <button className="button" type="button" onClick={onClose} disabled={saving}>
                  Close
                </button>
                <button className="button primary" type="submit" disabled={saving}>
                  <Send size={13} />
                  <span>{saving ? "Saving…" : submission?.graded_at ? "Update Evaluation" : "Save Evaluation"}</span>
                </button>
              </div>
            </form>
          </aside>
        </div>
      </div>
    </div>
  );
}
