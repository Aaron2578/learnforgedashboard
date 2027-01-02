import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderGit2,
  GraduationCap,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  User,
  Wand2,
} from "lucide-react";
import {
  DEFAULT_RESUME_DECLARATION,
  RESUME_ROLE_PRESETS,
  createInitialResumeDraft,
  evaluateResumeAts,
  humanizeBulletText,
  sanitizeResumeBranding,
  suggestHumanSummary,
} from "../lib/resumeBuilderUtils.js";
import { downloadAtsResumePdf } from "../lib/resumePdf.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const FORM_TABS = [
  { id: "basics", label: "Basics", icon: User },
  { id: "skills", label: "Skills", icon: Sparkles },
  { id: "experience", label: "Experience", icon: Briefcase },
  { id: "projects", label: "Projects", icon: FolderGit2 },
  { id: "education", label: "Education", icon: GraduationCap },
];

function getStorageKey(studentId) {
  return `learnforge_resume_draft_${studentId || "guest"}`;
}

function splitCommaList(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function StudentResumeBuilder({
  student = null,
  courses = [],
  attempts = [],
  tests = [],
}) {
  const studentId = student?.id || student?.email || "guest";
  const testsById = useMemo(
    () => Object.fromEntries((tests || []).map((t) => [t.id, t])),
    [tests]
  );

  const [resume, setResume] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(getStorageKey(studentId)) || "null");
      if (saved && typeof saved === "object" && saved.fullName) {
        return sanitizeResumeBranding(saved);
      }
    } catch {}
    const initial = createInitialResumeDraft({ student, courses, attempts, testsById });
    initial.summary = suggestHumanSummary(initial);
    return initial;
  });

  const [activeFormTab, setActiveFormTab] = useState("basics");
  const [mobilePane, setMobilePane] = useState("edit");
  const [savingDraft, setSavingDraft] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useSavingOverlay(
    savingDraft || exportingPdf,
    exportingPdf ? "Generating selectable ATS PDF…" : "Saving resume draft…"
  );

  // Update contact/cert defaults gently if student changed in Admin Preview
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(getStorageKey(studentId)) || "null");
      if (saved && typeof saved === "object" && saved.fullName) {
        setResume(sanitizeResumeBranding(saved));
        return;
      }
    } catch {}
    const fresh = createInitialResumeDraft({ student, courses, attempts, testsById });
    fresh.summary = suggestHumanSummary(fresh);
    setResume(fresh);
  }, [studentId]);

  const ats = useMemo(() => evaluateResumeAts(resume), [resume]);
  const preset = RESUME_ROLE_PRESETS[resume.targetRole] || RESUME_ROLE_PRESETS["Full Stack Developer"];

  function updateField(key, value) {
    setResume((prev) => ({ ...prev, [key]: value }));
  }

  function applyTargetRole(roleKey) {
    const nextPreset = RESUME_ROLE_PRESETS[roleKey];
    if (!nextPreset) return;
    setResume((prev) => {
      const updated = {
        ...prev,
        targetRole: roleKey,
        headline: nextPreset.headline,
      };
      return updated;
    });
    setNotice(`Target role updated to "${roleKey}". Add any missing keywords shown in the ATS panel!`);
  }

  function syncCoursesAndCerts() {
    const fresh = createInitialResumeDraft({ student, courses, attempts, testsById });
    setResume((prev) => {
      const cleanedPrev = sanitizeResumeBranding(prev);
      const mergedCerts = Array.from(new Set([...(fresh.certifications || []), ...(cleanedPrev.certifications || [])]));
      const mergedLangs = Array.from(new Set([...(cleanedPrev.skillGroups?.languages || []), ...(fresh.skillGroups?.languages || [])]));
      return {
        ...cleanedPrev,
        fullName: cleanedPrev.fullName && !/your full name/i.test(cleanedPrev.fullName) ? cleanedPrev.fullName : fresh.fullName,
        email: cleanedPrev.email || fresh.email,
        skillGroups: {
          ...cleanedPrev.skillGroups,
          languages: mergedLangs,
        },
        certifications: mergedCerts,
      };
    });
    setNotice("Synced enrolled courses and passing assessments into your resume!");
  }

  function addMissingKeyword(keyword) {
    setResume((prev) => {
      const existing = new Set([
        ...(prev.skillGroups?.languages || []),
        ...(prev.skillGroups?.frameworks || []),
        ...(prev.skillGroups?.tools || []),
      ].map((s) => s.toLowerCase()));
      if (existing.has(keyword.toLowerCase())) return prev;
      return {
        ...prev,
        skillGroups: {
          ...prev.skillGroups,
          frameworks: [...(prev.skillGroups?.frameworks || []), keyword],
        },
      };
    });
  }

  function updateSkillGroup(groupKey, commaText) {
    setResume((prev) => ({
      ...prev,
      skillGroups: {
        ...(prev.skillGroups || {}),
        [groupKey]: splitCommaList(commaText),
      },
    }));
  }

  function handleSaveDraft() {
    setSavingDraft(true);
    try {
      localStorage.setItem(getStorageKey(studentId), JSON.stringify(resume));
      setNotice(`Resume saved cleanly! Current ATS Tracker Score: ${ats.score}/10.`);
    } catch (err) {
      setError(err?.message || "Could not save resume draft locally.");
    } finally {
      window.setTimeout(() => setSavingDraft(false), 380);
    }
  }

  function handleResetToCourseTemplate() {
    const fresh = createInitialResumeDraft({ student, courses, attempts, testsById });
    fresh.summary = suggestHumanSummary(fresh);
    setResume(fresh);
    setNotice("Reset resume editor to clean course template.");
  }

  function handleFillCompleteExample() {
    const rolePreset = preset;
    setResume((prev) => {
      const populated = {
        ...prev,
        fullName: prev.fullName && !/your full name/i.test(prev.fullName) ? prev.fullName : (student?.full_name || "Aarav Sharma"),
        email: prev.email || student?.email || "aarav.sharma@example.com",
        phone: prev.phone || "+91 98765 43210",
        location: prev.location || "Bengaluru, India",
        linkedin: prev.linkedin || "linkedin.com/in/aarav-sharma-dev",
        github: prev.github || "github.com/aarav-sharma",
        headline: rolePreset.headline,
        skillGroups: {
          languages: Array.from(new Set([...rolePreset.skillGroups.languages, ...rolePreset.keywords.slice(0, 3)])),
          frameworks: Array.from(new Set([...rolePreset.skillGroups.frameworks, ...rolePreset.keywords.slice(3, 7)])),
          tools: Array.from(new Set([...rolePreset.skillGroups.tools, ...rolePreset.keywords.slice(7)])),
        },
        experience: [
          {
            id: "exp-1",
            role: `${rolePreset.headline} Trainee`,
            company: "Technical Training Program",
            location: prev.location || "Bengaluru, India",
            duration: "Jun 2026 – Present",
            bullets: [
              `Engineered 6+ practical modules using ${rolePreset.keywords.slice(0, 3).join(", ")}, maintaining 96% functional test accuracy.`,
              "Automated validation checks and query indexing workflows, cutting manual review turnaround by 35%.",
            ],
          },
        ],
        projects: [
          {
            id: "proj-1",
            name: "Enterprise Operations & Reporting Portal",
            techStack: rolePreset.keywords.slice(0, 4).join(", "),
            link: "github.com/aarav-sharma/ops-portal",
            bullets: [
              "Built an end-to-end data processing and export pipeline handling 1,200+ structured records cleanly.",
              "Implemented role-based validation checks that eliminated 40% of recurring manual entry errors.",
            ],
          },
          {
            id: "proj-2",
            name: "Automated KPI & Attendance Tracker",
            techStack: rolePreset.keywords.slice(2, 6).join(", "),
            link: "github.com/aarav-sharma/kpi-tracker",
            bullets: [
              "Designed normalized relational tables and summary views reducing dashboard query latency by 45%.",
              "Delivered automated CSV/PDF exports verified across 15+ user acceptance scenarios.",
            ],
          },
        ],
        education: [
          {
            id: "edu-1",
            degree: "B.E. in Computer Science & Engineering",
            institution: "Anna University / Visvesvaraya Technological Institute",
            year: "2025",
            score: "CGPA: 8.4 / 10",
          },
        ],
      };
      populated.summary = suggestHumanSummary(populated);
      return populated;
    });
    setNotice("Applied complete 10/10 ATS structure — replace any sample names, college, or links with your real details!");
  }

  async function handleDownloadPdf() {
    setExportingPdf(true);
    setError("");
    try {
      const filename = await downloadAtsResumePdf(resume);
      setNotice(`Downloaded "${filename}" (${ats.score}/10 ATS Score · 100% selectable text PDF).`);
    } catch (err) {
      setError(err?.message || "Could not generate resume PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  function updateArrayItem(listKey, index, patch) {
    setResume((prev) => {
      const list = Array.isArray(prev[listKey]) ? [...prev[listKey]] : [];
      list[index] = { ...list[index], ...patch };
      return { ...prev, [listKey]: list };
    });
  }

  function addArrayItem(listKey, template) {
    setResume((prev) => ({
      ...prev,
      [listKey]: [...(prev[listKey] || []), template],
    }));
  }

  function removeArrayItem(listKey, index) {
    setResume((prev) => ({
      ...prev,
      [listKey]: (prev[listKey] || []).filter((_, idx) => idx !== index),
    }));
  }

  function humanizeEntryBullets(listKey, index) {
    const entry = resume[listKey]?.[index];
    if (!entry) return;
    const polished = (entry.bullets || [])
      .map((b) => humanizeBulletText(b, resume.targetRole))
      .filter(Boolean);
    updateArrayItem(listKey, index, { bullets: polished });
    setNotice("Polished bullet phrasing with active verbs & impact phrasing! Review numbers to match your exact work.");
  }

  const allSkillsPreview = [
    { label: "Languages", items: resume.skillGroups?.languages || [] },
    { label: "Frameworks & Libraries", items: resume.skillGroups?.frameworks || [] },
    { label: "Tools & Databases", items: resume.skillGroups?.tools || [] },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="resume-builder-root">
      {/* Top Toolbar */}
      <div className="card resume-toolbar-card">
        <div className="resume-toolbar-left">
          <div className="resume-toolbar-title-wrap">
            <span className="portal-item-icon" style={{ background: "#eef2ff", color: "#4f46e5", width: "38px", height: "38px" }}>
              <FileCheck2 size={18} />
            </span>
            <div>
              <strong>Human-Crafted ATS Resume Builder</strong>
              <small>Single-column selectable PDF • Built to score 10/10 on Workday, Greenhouse &amp; Naukri ATS</small>
            </div>
          </div>

          <label className="resume-role-select-wrap">
            <span>Target Role:</span>
            <select
              value={resume.targetRole}
              onChange={(e) => applyTargetRole(e.target.value)}
            >
              {Object.keys(RESUME_ROLE_PRESETS).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="resume-toolbar-actions">
          <button type="button" className="button compact" onClick={syncCoursesAndCerts} title="Pull your enrolled courses and passed assessments">
            <Award size={13} />
            <span>Sync Courses</span>
          </button>
          <button type="button" className="button compact" onClick={handleFillCompleteExample} title="Fill realistic sample bullets to see 10/10 formatting">
            <Wand2 size={13} />
            <span>10/10 Example</span>
          </button>
          <button type="button" className="button compact" onClick={handleSaveDraft}>
            <Save size={13} />
            <span>Save Draft</span>
          </button>
          <button type="button" className="button primary compact" onClick={handleDownloadPdf} disabled={exportingPdf}>
            <Download size={13} />
            <span>{exportingPdf ? "Generating…" : "Download ATS PDF"}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="portal-alert success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>Dismiss</button>
        </div>
      )}
      {error && (
        <div className="portal-alert error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      {/* Mobile View Switcher */}
      <div className="resume-mobile-switch lg:hidden">
        <button
          type="button"
          className={`button compact ${mobilePane === "edit" ? "primary" : ""}`}
          onClick={() => setMobilePane("edit")}
        >
          <FileText size={13} /> Edit Inputs
        </button>
        <button
          type="button"
          className={`button compact ${mobilePane === "preview" ? "primary" : ""}`}
          onClick={() => setMobilePane("preview")}
        >
          <Eye size={13} /> ATS Score ({ats.score}/10) &amp; Preview
        </button>
      </div>

      <div className="resume-workspace-grid grid grid-cols-1 lg:grid-cols-[1.02fr_1.08fr] gap-5">
        {/* LEFT COLUMN: STUDENT INPUT FORMS */}
        <section className={`card panel resume-editor-panel ${mobilePane === "preview" ? "hidden lg:block" : ""}`}>
          <nav className="resume-form-tabs" aria-label="Resume sections">
            {FORM_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`resume-form-tab ${activeFormTab === tab.id ? "active" : ""}`}
                onClick={() => setActiveFormTab(tab.id)}
              >
                <tab.icon size={14} />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>

          {activeFormTab === "basics" && (
            <div className="resume-form-section">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="form-field">
                  <span>Full Name *</span>
                  <input value={resume.fullName} onChange={(e) => updateField("fullName", e.target.value)} placeholder="e.g. Priya Nair" />
                </label>
                <label className="form-field">
                  <span>Target Headline *</span>
                  <input value={resume.headline} onChange={(e) => updateField("headline", e.target.value)} placeholder="e.g. Full Stack Developer" />
                </label>
                <label className="form-field">
                  <span>Email Address *</span>
                  <input type="email" value={resume.email} onChange={(e) => updateField("email", e.target.value)} placeholder="name@example.com" />
                </label>
                <label className="form-field">
                  <span>Phone Number *</span>
                  <input value={resume.phone} onChange={(e) => updateField("phone", e.target.value)} placeholder="+91 98765 43210" />
                </label>
                <label className="form-field">
                  <span>City, Country *</span>
                  <input value={resume.location} onChange={(e) => updateField("location", e.target.value)} placeholder="Bengaluru, India" />
                </label>
                <label className="form-field">
                  <span>LinkedIn URL / Handle *</span>
                  <input value={resume.linkedin} onChange={(e) => updateField("linkedin", e.target.value)} placeholder="linkedin.com/in/your-name" />
                </label>
              </div>
              <label className="form-field" style={{ marginTop: "10px" }}>
                <span>GitHub / Portfolio Link (optional)</span>
                <input value={resume.github} onChange={(e) => updateField("github", e.target.value)} placeholder="github.com/your-username" />
              </label>

              <div className="resume-label-row" style={{ marginTop: "14px" }}>
                <span className="form-field-label">Professional Summary (25–95 words, third-person human style)</span>
                <button
                  type="button"
                  className="button compact"
                  onClick={() => updateField("summary", suggestHumanSummary(resume))}
                >
                  <Wand2 size={12} /> Auto-Write Human Summary
                </button>
              </div>
              <textarea
                rows={4}
                className="resume-textarea"
                value={resume.summary}
                onChange={(e) => updateField("summary", e.target.value)}
                placeholder="Write a crisp 2–3 sentence summary without 'I' or 'my'..."
              />
            </div>
          )}

          {activeFormTab === "skills" && (
            <div className="resume-form-section">
              <p className="resume-section-hint">
                Separate skills with commas. Keeping skills grouped helps both human recruiters and ATS keyword parsers read them clearly.
              </p>
              <label className="form-field">
                <span>Languages / Core Modules</span>
                <input
                  value={(resume.skillGroups?.languages || []).join(", ")}
                  onChange={(e) => updateSkillGroup("languages", e.target.value)}
                  placeholder="Python, SQL, JavaScript, HTML5, CSS3"
                />
              </label>
              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Frameworks, Libraries &amp; Functional Topics</span>
                <input
                  value={(resume.skillGroups?.frameworks || []).join(", ")}
                  onChange={(e) => updateSkillGroup("frameworks", e.target.value)}
                  placeholder="React, Node.js, Pandas, REST APIs"
                />
              </label>
              <label className="form-field" style={{ marginTop: "12px" }}>
                <span>Tools, Databases &amp; Platforms</span>
                <input
                  value={(resume.skillGroups?.tools || []).join(", ")}
                  onChange={(e) => updateSkillGroup("tools", e.target.value)}
                  placeholder="PostgreSQL, Git, GitHub, Power BI"
                />
              </label>

              {ats.missingKeywords.length > 0 && (
                <div className="resume-keyword-helper" style={{ marginTop: "16px" }}>
                  <strong>Click to add missing ATS keywords for {resume.targetRole}:</strong>
                  <div className="resume-keyword-pills">
                    {ats.missingKeywords.map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        className="resume-keyword-pill"
                        onClick={() => addMissingKeyword(kw)}
                      >
                        <Plus size={12} /> {kw}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeFormTab === "experience" && (
            <div className="resume-form-section">
              <div className="resume-label-row">
                <span className="form-field-label">Experience, Internships &amp; Training Labs</span>
                <button
                  type="button"
                  className="button compact"
                  onClick={() =>
                    addArrayItem("experience", {
                      id: `exp-${Date.now()}`,
                      role: `${resume.headline || "Software"} Intern`,
                      company: "",
                      location: resume.location || "India",
                      duration: "Jun 2026 – Present",
                      bullets: ["Built core features and automated validation tests improving accuracy by 30%."],
                    })
                  }
                >
                  <Plus size={13} /> Add Role
                </button>
              </div>

              {(resume.experience || []).map((exp, idx) => (
                <div className="resume-repeat-card" key={exp.id || idx}>
                  <div className="resume-repeat-head">
                    <strong>Experience #{idx + 1}</strong>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button type="button" className="button compact" onClick={() => humanizeEntryBullets("experience", idx)}>
                        <Wand2 size={12} /> Polish Bullets
                      </button>
                      {(resume.experience || []).length > 1 && (
                        <button type="button" className="button danger compact" onClick={() => removeArrayItem("experience", idx)} aria-label="Delete experience">
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="form-field">
                      <span>Role Title *</span>
                      <input value={exp.role} onChange={(e) => updateArrayItem("experience", idx, { role: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Company / Institute *</span>
                      <input value={exp.company} onChange={(e) => updateArrayItem("experience", idx, { company: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Location</span>
                      <input value={exp.location} onChange={(e) => updateArrayItem("experience", idx, { location: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Dates *</span>
                      <input value={exp.duration} onChange={(e) => updateArrayItem("experience", idx, { duration: e.target.value })} placeholder="May 2026 – Present" />
                    </label>
                  </div>
                  <label className="form-field" style={{ marginTop: "8px" }}>
                    <span>Achievement Bullets (1 per line — start with strong action verbs + numbers)</span>
                    <textarea
                      rows={3}
                      value={(exp.bullets || []).join("\n")}
                      onChange={(e) => updateArrayItem("experience", idx, { bullets: e.target.value.split("\n") })}
                    />
                  </label>
                </div>
              ))}
            </div>
          )}

          {activeFormTab === "projects" && (
            <div className="resume-form-section">
              <div className="resume-label-row">
                <span className="form-field-label">Technical &amp; Academic Projects (Add 2+ for 10/10 ATS)</span>
                <button
                  type="button"
                  className="button compact"
                  onClick={() =>
                    addArrayItem("projects", {
                      id: `proj-${Date.now()}`,
                      name: "",
                      techStack: (resume.skillGroups?.languages || []).slice(0, 3).join(", "),
                      link: "",
                      bullets: [
                        "Designed and built end-to-end workflows handling 300+ test records cleanly.",
                      ],
                    })
                  }
                >
                  <Plus size={13} /> Add Project
                </button>
              </div>

              {(resume.projects || []).map((proj, idx) => (
                <div className="resume-repeat-card" key={proj.id || idx}>
                  <div className="resume-repeat-head">
                    <strong>Project #{idx + 1}</strong>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button type="button" className="button compact" onClick={() => humanizeEntryBullets("projects", idx)}>
                        <Wand2 size={12} /> Polish Bullets
                      </button>
                      {(resume.projects || []).length > 1 && (
                        <button type="button" className="button danger compact" onClick={() => removeArrayItem("projects", idx)} aria-label="Delete project">
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="form-field">
                      <span>Project Name *</span>
                      <input value={proj.name} onChange={(e) => updateArrayItem("projects", idx, { name: e.target.value })} placeholder="e.g. Sales Analytics Pipeline" />
                    </label>
                    <label className="form-field">
                      <span>Tech Stack *</span>
                      <input value={proj.techStack} onChange={(e) => updateArrayItem("projects", idx, { techStack: e.target.value })} placeholder="Python, SQL, Power BI" />
                    </label>
                  </div>
                  <label className="form-field" style={{ marginTop: "8px" }}>
                    <span>GitHub / Live URL (optional)</span>
                    <input value={proj.link} onChange={(e) => updateArrayItem("projects", idx, { link: e.target.value })} placeholder="github.com/user/project" />
                  </label>
                  <label className="form-field" style={{ marginTop: "8px" }}>
                    <span>Project Bullets (1 per line)</span>
                    <textarea
                      rows={3}
                      value={(proj.bullets || []).join("\n")}
                      onChange={(e) => updateArrayItem("projects", idx, { bullets: e.target.value.split("\n") })}
                    />
                  </label>
                </div>
              ))}
            </div>
          )}

          {activeFormTab === "education" && (
            <div className="resume-form-section">
              <div className="resume-label-row">
                <span className="form-field-label">Education &amp; Degrees</span>
                <button
                  type="button"
                  className="button compact"
                  onClick={() =>
                    addArrayItem("education", {
                      id: `edu-${Date.now()}`,
                      degree: "",
                      institution: "",
                      year: "2026",
                      score: "",
                    })
                  }
                >
                  <Plus size={13} /> Add Education
                </button>
              </div>

              {(resume.education || []).map((ed, idx) => (
                <div className="resume-repeat-card" key={ed.id || idx}>
                  <div className="resume-repeat-head">
                    <strong>Degree #{idx + 1}</strong>
                    {(resume.education || []).length > 1 && (
                      <button type="button" className="button danger compact" onClick={() => removeArrayItem("education", idx)} aria-label="Delete education">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="form-field">
                      <span>Degree / Program *</span>
                      <input value={ed.degree} onChange={(e) => updateArrayItem("education", idx, { degree: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>College / University *</span>
                      <input value={ed.institution} onChange={(e) => updateArrayItem("education", idx, { institution: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Graduation Year *</span>
                      <input value={ed.year} onChange={(e) => updateArrayItem("education", idx, { year: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>CGPA / Percentage</span>
                      <input value={ed.score} onChange={(e) => updateArrayItem("education", idx, { score: e.target.value })} />
                    </label>
                  </div>
                </div>
              ))}

              <label className="form-field" style={{ marginTop: "14px" }}>
                <span>Certifications &amp; Completed Courses (1 per line)</span>
                <textarea
                  rows={4}
                  value={(resume.certifications || []).join("\n")}
                  onChange={(e) => updateField("certifications", e.target.value.split("\n"))}
                  placeholder="Certified Python Full Stack Developer"
                />
              </label>

              <div className="resume-entry-card" style={{ marginTop: "14px" }}>
                <div className="resume-entry-head">
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer", fontWeight: 700, fontSize: "13px" }}>
                    <input
                      type="checkbox"
                      checked={resume.includeDeclaration !== false}
                      onChange={(e) => updateField("includeDeclaration", e.target.checked)}
                    />
                    <span>Include Declaration with Name ({resume.fullName || "Candidate Name"})</span>
                  </label>
                </div>
                {resume.includeDeclaration !== false && (
                  <label className="form-field">
                    <span>Declaration Statement</span>
                    <textarea
                      rows={3}
                      value={
                        typeof resume.declarationText === "string"
                          ? resume.declarationText
                          : DEFAULT_RESUME_DECLARATION
                      }
                      onChange={(e) => updateField("declarationText", e.target.value)}
                      placeholder={DEFAULT_RESUME_DECLARATION}
                    />
                  </label>
                )}
              </div>

              <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="button compact" onClick={handleResetToCourseTemplate}>
                  <RotateCcw size={12} /> Reset to Course Template
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: LIVE 10/10 ATS TRACKER + EXECUTIVE PAPER PREVIEW */}
        <section className={`resume-preview-col ${mobilePane === "edit" ? "hidden lg:flex" : "flex"}`}>
          {/* Live ATS Tracker Card */}
          <article className="card panel resume-ats-card">
            <div className="resume-ats-head">
              <div>
                <div className="eyebrow">Live ATS Compatibility Tracker</div>
                <h3>{ats.ratingText}</h3>
              </div>
              <div className={`resume-ats-score-badge ${ats.score === 10 ? "perfect" : ats.score >= 8 ? "strong" : "building"}`}>
                <strong>{ats.score}</strong>
                <span>/ 10</span>
              </div>
            </div>

            <div className="resume-ats-bar-track" aria-hidden="true">
              <div
                className={`resume-ats-bar-fill ${ats.score === 10 ? "perfect" : ats.score >= 8 ? "strong" : "building"}`}
                style={{ width: `${(ats.score / 10) * 100}%` }}
              />
            </div>

            <div className="resume-ats-checklist">
              {ats.checks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`resume-ats-check-item ${item.passed ? "pass" : "warn"}`}
                  onClick={() => {
                    setActiveFormTab(item.tab);
                    setMobilePane("edit");
                  }}
                  title={`Click to edit ${item.tab} section`}
                >
                  <span className="resume-ats-check-icon">
                    {item.passed ? <Check size={13} /> : <AlertCircle size={13} />}
                  </span>
                  <span className="resume-ats-check-copy">
                    <strong>{item.title}</strong>
                    <small>{item.message}</small>
                  </span>
                </button>
              ))}
            </div>
          </article>

          {/* Realistic Single-Column Human Resume Paper Sheet */}
          <article className="resume-paper-frame" aria-label="Live human-style resume preview">
            <div className="resume-paper-label-bar">
              <span>Live Single-Column ATS Paper Preview ({ats.wordCount} words)</span>
              <span>100% Selectable PDF Output</span>
            </div>

            <div className="resume-paper-sheet">
              <header className="rp-header">
                <h1>{resume.fullName || "YOUR FULL NAME"}</h1>
                {resume.headline && <div className="rp-headline">{resume.headline}</div>}
                <div className="rp-contact">
                  {[resume.location, resume.phone, resume.email, resume.linkedin, resume.github]
                    .filter((v) => String(v || "").trim())
                    .join("  |  ")}
                </div>
              </header>

              {String(resume.summary || "").trim() && (
                <section className="rp-section">
                  <h2>Professional Summary</h2>
                  <p className="rp-summary">{resume.summary}</p>
                </section>
              )}

              {allSkillsPreview.length > 0 && (
                <section className="rp-section">
                  <h2>Technical Skills</h2>
                  <div className="rp-skills">
                    {allSkillsPreview.map((group) => (
                      <div key={group.label}>
                        <strong>{group.label}:</strong> {group.items.join(", ")}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {(resume.experience || []).some((e) => e?.role?.trim() || e?.company?.trim()) && (
                <section className="rp-section">
                  <h2>Experience</h2>
                  {(resume.experience || [])
                    .filter((e) => e?.role?.trim() || e?.company?.trim())
                    .map((exp, idx) => (
                      <div className="rp-entry" key={exp.id || idx}>
                        <div className="rp-entry-top">
                          <strong>{exp.role || exp.company}</strong>
                          <span>{exp.duration}</span>
                        </div>
                        {(exp.company || exp.location) && (
                          <div className="rp-entry-sub">
                            {[exp.role ? exp.company : "", exp.location].filter(Boolean).join(" — ")}
                          </div>
                        )}
                        <ul>
                          {(exp.bullets || [])
                            .map((b) => String(b || "").trim())
                            .filter(Boolean)
                            .map((b, bIdx) => (
                              <li key={bIdx}>{b}</li>
                            ))}
                        </ul>
                      </div>
                    ))}
                </section>
              )}

              {(resume.projects || []).some((p) => p?.name?.trim()) && (
                <section className="rp-section">
                  <h2>Projects</h2>
                  {(resume.projects || [])
                    .filter((p) => p?.name?.trim())
                    .map((proj, idx) => (
                      <div className="rp-entry" key={proj.id || idx}>
                        <div className="rp-entry-top">
                          <strong>{proj.name}</strong>
                          <span>{proj.link}</span>
                        </div>
                        {proj.techStack && (
                          <div className="rp-entry-sub">Technologies: {proj.techStack}</div>
                        )}
                        <ul>
                          {(proj.bullets || [])
                            .map((b) => String(b || "").trim())
                            .filter(Boolean)
                            .map((b, bIdx) => (
                              <li key={bIdx}>{b}</li>
                            ))}
                        </ul>
                      </div>
                    ))}
                </section>
              )}

              {(resume.education || []).some((ed) => ed?.degree?.trim() || ed?.institution?.trim()) && (
                <section className="rp-section">
                  <h2>Education</h2>
                  {(resume.education || [])
                    .filter((ed) => ed?.degree?.trim() || ed?.institution?.trim())
                    .map((ed, idx) => (
                      <div className="rp-entry" key={ed.id || idx}>
                        <div className="rp-entry-top">
                          <strong>{ed.degree || ed.institution}</strong>
                          <span>{ed.year}</span>
                        </div>
                        <div className="rp-entry-sub">
                          {[ed.degree ? ed.institution : "", ed.score].filter(Boolean).join("  |  ")}
                        </div>
                      </div>
                    ))}
                </section>
              )}

              {(resume.certifications || []).some((c) => String(c || "").trim()) && (
                <section className="rp-section">
                  <h2>Certifications &amp; Training</h2>
                  <ul>
                    {(resume.certifications || [])
                      .map((c) => String(c || "").trim())
                      .filter(Boolean)
                      .map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                  </ul>
                </section>
              )}

              {resume.includeDeclaration !== false &&
                String(
                  typeof resume.declarationText === "string"
                    ? resume.declarationText
                    : DEFAULT_RESUME_DECLARATION
                ).trim() && (
                  <section className="rp-section rp-declaration">
                    <h2>Declaration</h2>
                    <p className="rp-summary">
                      {String(
                        typeof resume.declarationText === "string"
                          ? resume.declarationText
                          : DEFAULT_RESUME_DECLARATION
                      ).trim()}
                    </p>
                    <div className="rp-declaration-sign">
                      <span>{resume.location ? `Place: ${resume.location}` : ""}</span>
                      <strong>{resume.fullName || "Candidate Name"}</strong>
                    </div>
                  </section>
                )}
            </div>
          </article>
        </section>
      </div>
    </div>
  );
}
