import { useState } from "react";
import { BookOpen, HardDrive, Plus, X } from "lucide-react";
import ProctoredQuizConfigPanel from "./ProctoredQuizConfigPanel";
import { validateAndNormalizeQuizJson } from "../lib/quizUtils.js";

export function StudentRecipients({ students, selected, onChange }) {
  function toggle(id) {
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }
  function toggleAll() {
    if (selected.length === students.length) {
      onChange([]);
    } else {
      onChange(students.map((s) => s.id));
    }
  }
  const allSelected = students.length > 0 && selected.length === students.length;

  return (
    <fieldset className="admin-options">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
        <legend style={{ margin: 0 }}>Assign to approved students ({selected.length}/{students.length})</legend>
        {students.length > 0 && (
          <button type="button" className="button" style={{ minHeight: "26px", padding: "2px 8px", fontSize: "11px" }} onClick={toggleAll}>
            {allSelected ? "Deselect all" : "Select all students"}
          </button>
        )}
      </div>
      {students.map((student) => (
        <label className="admin-option" key={student.id}>
          <input type="checkbox" checked={selected.includes(student.id)} onChange={() => toggle(student.id)} />
          <span>{student.full_name || student.email}</span>
          <small>{student.email}</small>
        </label>
      ))}
      {!students.length && <p>There are no approved student accounts to assign this to yet.</p>}
    </fieldset>
  );
}

export function AdminAssignmentForm({ onCancel, onCreate, busy, students, courses = [], defaultCourseId = "" }) {
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(defaultCourseId || "");
  const [description, setDescription] = useState("");
  const [due, setDue] = useState("");
  const [questionFile, setQuestionFile] = useState(null);
  const [questionUrl, setQuestionUrl] = useState("");
  const [submissionMode, setSubmissionMode] = useState("both");
  const [storeSubmissionInStorage, setStoreSubmissionInStorage] = useState(true);
  const [recipientIds, setRecipientIds] = useState(() => students.map((s) => s.id));

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form
        className="modal edit-course-modal assignment-modal w-full max-w-[620px] max-h-[92dvh] overflow-y-auto p-4 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-assignment-modal-title"
        onSubmit={(event) => {
          event.preventDefault();
          onCreate({
            title: title.trim(),
            courseId: courseId || null,
            description: description.trim(),
            due,
            recipientIds,
            questionFile,
            questionUrl: questionUrl.trim(),
            storeSubmissionInStorage,
            submissionMode,
          });
        }}
      >
        <div className="modal-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px", flexShrink: 0 }}>
              <BookOpen size={18} />
            </span>
            <div className="min-w-0">
              <h2 id="add-assignment-modal-title">Publish Assignment</h2>
              <p>Attach question papers, enable Cloud Storage student uploads, and assign students.</p>
            </div>
          </div>
          <button type="button" className="quiet-icon" onClick={onCancel} disabled={busy} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <label className="form-field">
          <span>Assignment Title *</span>
          <input required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Lab report: cell structure" />
        </label>

        {courses.length > 0 && (
          <label className="form-field" style={{ marginTop: "12px" }}>
            <span>Link to Course</span>
            <select value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">Unlinked / General (No Course)</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code ? `${course.code} · ` : ""}{course.name || "Untitled Course"}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="form-field" style={{ marginTop: "12px" }}>
          <span>Instructions</span>
          <textarea rows={4} maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Explain what students need to submit." />
        </label>

        <label className="form-field" style={{ marginTop: "12px" }}>
          <span>Due Date &amp; Time (optional)</span>
          <input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} />
        </label>

        <label className="form-field" style={{ marginTop: "12px" }}>
          <span>Question Paper / Attachment (PDF, DOCX, etc. — optional)</span>
          <input
            type="file"
            accept=".pdf,.doc,.docx,.txt,.ppt,.pptx,.xls,.xlsx,.csv,.zip,.png,.jpg,.jpeg,.webp"
            onChange={(event) => setQuestionFile(event.target.files?.[0] || null)}
          />
          {questionFile && (
            <div className="assignment-modal-file-note">
              <span>Attached: <strong>{questionFile.name}</strong></span>
              <button type="button" className="button compact" onClick={() => setQuestionFile(null)}>Clear</button>
            </div>
          )}
        </label>

        <label className="form-field" style={{ marginTop: "12px" }}>
          <span>External Question / Reference Link (optional)</span>
          <input
            type="url"
            value={questionUrl}
            onChange={(event) => setQuestionUrl(event.target.value)}
            placeholder="https://drive.google.com/..."
          />
        </label>

        <div className="assignment-modal-storage-box" style={{ marginTop: "14px" }}>
          <div className="assignment-modal-storage-head">
            <HardDrive size={15} className="shrink-0" />
            <div>
              <strong>Student Upload &amp; Cloud Storage Option</strong>
              <small>Save student submitted files in our cloud storage and notify admins/trainers when uploaded.</small>
            </div>
          </div>
          <label className="assignment-storage-check">
            <input
              type="checkbox"
              checked={storeSubmissionInStorage}
              onChange={(e) => {
                const checked = e.target.checked;
                setStoreSubmissionInStorage(checked);
                if (!checked) setSubmissionMode("link");
                else if (submissionMode === "link") setSubmissionMode("both");
              }}
            />
            <span>Store student uploaded assignment files in our Storage</span>
          </label>
          <label className="form-field" style={{ marginTop: "8px" }}>
            <span>Allowed Student Submission Type</span>
            <select
              value={submissionMode}
              onChange={(e) => {
                const mode = e.target.value;
                setSubmissionMode(mode);
                setStoreSubmissionInStorage(mode !== "link");
              }}
            >
              <option value="both">File Upload (Store in Cloud Storage) or URL Link</option>
              <option value="file">File Upload Only (Required in Cloud Storage)</option>
              <option value="link">External Link / Text Only (Do Not Store Files)</option>
            </select>
          </label>
        </div>

        <div style={{ marginTop: "14px" }}>
          <StudentRecipients students={students} selected={recipientIds} onChange={setRecipientIds} />
        </div>

        <div className="modal-actions assignment-modal-footer">
          <div />
          <div className="assignment-modal-footer-right">
            <button className="button" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
            <button className="button primary" type="submit" disabled={busy}>
              <Plus size={14} /> {busy ? "Publishing…" : "Publish Assignment"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function AdminTestForm({ onCancel, onCreate, busy, students, courses = [], defaultCourseId = "" }) {
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(defaultCourseId || "");
  const [description, setDescription] = useState("");
  const [testType, setTestType] = useState("built_in");
  const [externalUrl, setExternalUrl] = useState("");
  const [rawJson, setRawJson] = useState("");
  const [proctorSettings, setProctorSettings] = useState({
    durationMinutes: 30,
    requireCamera: false,
    allowCameraOff: false,
    trackTabSwitches: true,
    maxTabSwitches: 3,
    passingPercentage: 50,
    showMarks: true,
  });
  const [due, setDue] = useState("");
  const [recipientIds, setRecipientIds] = useState(() => students.map((s) => s.id));
  const [localError, setLocalError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    setLocalError("");

    let questions = [];
    if (testType === "built_in") {
      const check = validateAndNormalizeQuizJson(rawJson);
      if (!check.valid) {
        setLocalError(check.errors[0] || "Fix JSON validation errors before publishing.");
        return;
      }
      questions = check.questions;
    }

    onCreate({
      title: title.trim(),
      courseId: courseId || null,
      description: description.trim(),
      testType,
      externalUrl: externalUrl.trim(),
      questions,
      proctoring: proctorSettings,
      due,
      recipientIds,
    });
  }

  return (
    <form className="card admin-create-form" onSubmit={handleSubmit}>
      <div className="panel-heading"><div><h2>Create a test</h2><p>Configure a proctored JSON quiz with webcam/tab rules, or attach an external test link.</p></div></div>
      {localError && <div className="portal-alert error" style={{ marginBottom: "12px" }}>{localError}<button type="button" onClick={() => setLocalError("")}>Dismiss</button></div>}
      <label className="form-field"><span>Test title</span><input required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Biology chapter 1 proctored quiz" /></label>
      {courses.length > 0 && (
        <label className="form-field">
          <span>Link to Course</span>
          <select value={courseId} onChange={(event) => setCourseId(event.target.value)}>
            <option value="">Unlinked / General (No Course)</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code ? `${course.code} · ` : ""}{course.name || "Untitled Course"}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="form-field"><span>Instructions</span><textarea rows="2" maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional instructions for students" /></label>
      <label className="form-field"><span>Test delivery method</span><select value={testType} onChange={(event) => setTestType(event.target.value)}><option value="built_in">Proctored Built-in Quiz (JSON Question Bank)</option><option value="external">External test link (Google Forms / LMS)</option></select></label>
      {testType === "external" ? <label className="form-field"><span>External test URL</span><input type="url" required pattern="https://.*" value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} placeholder="https://…" /></label> : (
        <ProctoredQuizConfigPanel
          rawJson={rawJson}
          onRawJsonChange={(val) => {
            setLocalError("");
            setRawJson(val);
          }}
          settings={proctorSettings}
          onSettingsChange={setProctorSettings}
        />
      )}
      <label className="form-field"><span>Due date (optional)</span><input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} /></label>
      <StudentRecipients students={students} selected={recipientIds} onChange={setRecipientIds} />
      <div className="form-actions"><button className="button" type="button" onClick={onCancel}>Cancel</button><button className="button primary" disabled={busy}><Plus size={14} />{busy ? "Publishing…" : "Publish test"}</button></div>
    </form>
  );
}
