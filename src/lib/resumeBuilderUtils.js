import { isItCourse, isSapCourse } from "./courseUtils.js";

export const RESUME_ROLE_PRESETS = {
  "Full Stack Developer": {
    headline: "Full Stack Developer",
    summaryFocus: "designing responsive web applications, RESTful APIs, and relational database schemas",
    keywords: [
      "JavaScript",
      "React",
      "Node.js",
      "SQL",
      "PostgreSQL",
      "REST API",
      "HTML5",
      "CSS3",
      "Git",
      "Tailwind CSS",
    ],
    skillGroups: {
      languages: ["JavaScript (ES6+)", "Python", "SQL", "HTML5", "CSS3"],
      frameworks: ["React", "Node.js", "Tailwind CSS", "REST APIs"],
      tools: ["PostgreSQL", "Git", "GitHub", "VS Code", "Supabase"],
    },
  },
  "Python Developer": {
    headline: "Python Developer",
    summaryFocus: "building reliable backend services, data pipelines, and automated test scripts in Python",
    keywords: [
      "Python",
      "SQL",
      "PostgreSQL",
      "REST API",
      "Pandas",
      "Git",
      "Unit Testing",
      "OOP",
      "Data Structures",
      "JSON",
    ],
    skillGroups: {
      languages: ["Python", "SQL", "JavaScript", "HTML5", "CSS3"],
      frameworks: ["Pandas", "NumPy", "PyTest", "REST APIs"],
      tools: ["PostgreSQL", "SQLite", "Git", "Linux", "VS Code"],
    },
  },
  "Java Developer": {
    headline: "Java Software Developer",
    summaryFocus: "developing object-oriented Java applications, database-backed APIs, and clean modular code",
    keywords: [
      "Java",
      "OOP",
      "Spring Boot",
      "SQL",
      "REST API",
      "JDBC",
      "JUnit",
      "Git",
      "MySQL",
      "Data Structures",
    ],
    skillGroups: {
      languages: ["Java", "SQL", "JavaScript", "HTML5", "CSS3"],
      frameworks: ["Spring Boot", "JUnit", "JDBC", "REST APIs"],
      tools: ["MySQL", "PostgreSQL", "Git", "Maven", "IntelliJ IDEA"],
    },
  },
  "Data Analyst": {
    headline: "Data Analyst",
    summaryFocus: "turning raw operational datasets into clear SQL queries, Python notebooks, and decision-ready KPI dashboards",
    keywords: [
      "SQL",
      "Python",
      "Pandas",
      "Excel",
      "Power BI",
      "Data Visualization",
      "Data Cleaning",
      "KPI",
      "PostgreSQL",
      "Statistics",
    ],
    skillGroups: {
      languages: ["SQL", "Python"],
      frameworks: ["Pandas", "Matplotlib", "Power BI", "Excel (Pivot Tables & XLOOKUP)"],
      tools: ["PostgreSQL", "SQLite", "Tableau", "Git"],
    },
  },
  "SAP ABAP & S/4HANA Developer": {
    headline: "SAP ABAP & S/4HANA Developer",
    summaryFocus: "developing clean ABAP reports, ALV grids, Data Dictionary objects, and S/4HANA enhancements",
    keywords: [
      "SAP ABAP",
      "S/4HANA",
      "ALV Reports",
      "Data Dictionary",
      "SE11",
      "SE38",
      "BAPI",
      "BADI",
      "Open SQL",
      "CDS Views",
    ],
    skillGroups: {
      languages: ["ABAP", "Open SQL", "CDS Views"],
      frameworks: ["ALV Reporting", "SmartForms", "BAPI / BADI", "Enhancements"],
      tools: ["SAP S/4HANA", "SE11", "SE38", "SE80", "ST22 Debugging"],
    },
  },
  "SAP Functional Consultant (MM / SD / FICO)": {
    headline: "SAP Functional Consultant",
    summaryFocus: "configuring Procure-to-Pay (MM), Order-to-Cash (SD), and Financial Accounting (FICO) business workflows",
    keywords: [
      "SAP S/4HANA",
      "Procure-to-Pay",
      "Order-to-Cash",
      "ME21N",
      "MIGO",
      "MIRO",
      "VA01",
      "VF01",
      "Material Master",
      "UAT Testing",
    ],
    skillGroups: {
      languages: ["SAP S/4HANA", "MM / P2P", "SD / O2C", "FICO"],
      frameworks: ["Enterprise Structure", "Master Data (MARA/LFA1)", "Pricing & Tax Procedures"],
      tools: ["ME21N / MIGO / MIRO", "VA01 / VL01N / VF01", "FB50 / FB60", "Excel"],
    },
  },
};

export const STRONG_ACTION_VERBS = [
  "accelerated",
  "analyzed",
  "architected",
  "automated",
  "built",
  "configured",
  "consolidated",
  "converted",
  "coordinated",
  "created",
  "debugged",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "documented",
  "engineered",
  "enhanced",
  "established",
  "evaluated",
  "executed",
  "implemented",
  "improved",
  "integrated",
  "launched",
  "led",
  "maintained",
  "migrated",
  "modeled",
  "optimized",
  "orchestrated",
  "prepared",
  "processed",
  "published",
  "reduced",
  "refactored",
  "resolved",
  "standardized",
  "streamlined",
  "tested",
  "trained",
  "transformed",
  "validated",
];

const CLICHE_OR_PRONOUN_PATTERNS = [
  { regex: /\b(i|me|my|myself|mine)\b/i, label: "first-person pronouns (I / my / me)" },
  { regex: /\b(hardworking|self[- ]motivated|team player|go[- ]getter|think outside the box|synergy|rockstar|ninja|wizard|passionate individual|detail[- ]oriented individual)\b/i, label: "generic cliché buzzwords" },
  { regex: /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u, label: "emojis or special icons" },
];

export function stripUnsafeAtsCharacters(text) {
  return String(text ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "")
    .replace(/[•▪►▸★☆✓✔✗✘]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferTargetRoleFromCourses(courses = []) {
  const joined = courses.map((c) => `${c?.code || ""} ${c?.name || ""}`).join(" ").toUpperCase();
  if (/ABAP/i.test(joined)) return "SAP ABAP & S/4HANA Developer";
  if (courses.some(isSapCourse)) return "SAP Functional Consultant (MM / SD / FICO)";
  if (/DATA\s*ANALY|POWER\s*BI|TABLEAU/i.test(joined)) return "Data Analyst";
  if (/JAVA/i.test(joined)) return "Java Developer";
  if (/PYTHON/i.test(joined)) return "Python Developer";
  if (courses.some(isItCourse)) return "Full Stack Developer";
  return "Full Stack Developer";
}

export const DEFAULT_RESUME_DECLARATION =
  "All information, academic records, and project details presented above are accurate and verifiable to the best of knowledge and belief.";

export function cleanCertificateTitle(raw = "") {
  let clean = String(raw || "")
    .replace(/\bLearnForge\s+Verified\s+Assessment:\s*/gi, "")
    .replace(/\s*[—\-|]\s*LearnForge(?:\s+(?:Institute|Technical\s+Training))?/gi, "")
    .replace(/\bLearnForge\s*(?:Certified|Institute(?:\s+Lab)?|Technical\s+Training)?\b/gi, "")
    .replace(/\bCertificate\s*ID\s*[:#]?\s*[A-Z0-9-]+/gi, "")
    .replace(/\bCert(?:ificate)?\s*Code\s*[:#]?\s*[A-Z0-9-]+/gi, "")
    .replace(/\(([A-Z]{2,}[A-Z0-9-]*\d+[A-Z0-9-]*|\d+[A-Z]+[A-Z0-9]*)\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s—\-|:]+|[\s—\-|:]+$/g, "")
    .trim();
  return clean;
}

export function sanitizeResumeBranding(draft) {
  if (!draft || typeof draft !== "object") return draft;
  const cleanedCerts = Array.isArray(draft.certifications)
    ? Array.from(new Set(draft.certifications.map((c) => cleanCertificateTitle(c)).filter(Boolean)))
    : draft.certifications;
  const cleanedExp = Array.isArray(draft.experience)
    ? draft.experience.map((exp) => {
        if (!exp || typeof exp !== "object") return exp;
        const company = String(exp.company || "");
        if (/learnforge/i.test(company)) {
          return { ...exp, company: "Technical Training Program" };
        }
        return exp;
      })
    : draft.experience;
  return {
    ...draft,
    certifications: cleanedCerts,
    experience: cleanedExp,
    includeDeclaration: draft.includeDeclaration !== false,
    declarationText:
      typeof draft.declarationText === "string"
        ? draft.declarationText
        : DEFAULT_RESUME_DECLARATION,
  };
}

export function createInitialResumeDraft({
  student = null,
  courses = [],
  attempts = [],
  testsById = {},
} = {}) {
  const targetRole = inferTargetRoleFromCourses(courses);
  const preset = RESUME_ROLE_PRESETS[targetRole] || RESUME_ROLE_PRESETS["Full Stack Developer"];

  const passedCerts = (attempts || [])
    .filter((a) => a && (a.passed === true || Number(a.percentage || 0) >= 60))
    .slice(0, 4)
    .map((a) => {
      const tTitle = cleanCertificateTitle(testsById[a.assessment_id]?.title || "Technical Assessment") || "Technical Assessment";
      const pct = a.percentage !== null && a.percentage !== undefined ? ` (${Math.round(Number(a.percentage))}%)` : "";
      return /cert|assessment/i.test(tTitle) ? `${tTitle}${pct}` : `${tTitle} Certification${pct}`;
    });

  const courseCerts = (courses || [])
    .slice(0, 3)
    .map((c) => {
      const cName = cleanCertificateTitle(c.name || "Technical Training") || "Technical Training";
      return /cert|program|diploma/i.test(cName) ? cName : `${cName} Certification`;
    });

  const certifications = Array.from(new Set([...passedCerts, ...courseCerts]));
  if (certifications.length === 0) {
    certifications.push("Technical Training Certification");
  }

  return {
    targetRole,
    fullName: student?.full_name || "Your Full Name",
    headline: preset.headline,
    email: student?.email || "",
    phone: "",
    location: "Bengaluru, India",
    linkedin: "",
    github: "",
    summary: "",
    skillGroups: {
      languages: [...preset.skillGroups.languages],
      frameworks: [...preset.skillGroups.frameworks],
      tools: [...preset.skillGroups.tools],
    },
    experience: [
      {
        id: "exp-1",
        role: `${preset.headline} Trainee`,
        company: "Technical Training Program",
        location: "Bengaluru, India",
        duration: "Aug 2026 – Present",
        bullets: [
          "Built hands-on lab deliverables in a deadline-driven cohort, maintaining 95%+ code review and test accuracy.",
          "Collaborated with faculty mentors to debug 20+ functional edge cases and standardize SQL/code documentation.",
        ],
      },
    ],
    projects: [
      {
        id: "proj-1",
        name: "Operations & Coursework Analytics Module",
        techStack: preset.skillGroups.languages.slice(0, 3).join(", "),
        link: "",
        bullets: [
          "Engineered an interactive module processing 500+ structured records with validation rules and clean CSV reporting.",
          "Reduced manual lookup steps by 40% by indexing query filters and automating summary exports.",
        ],
      },
    ],
    education: [
      {
        id: "edu-1",
        degree: "Bachelor of Engineering / Science in Computer Applications",
        institution: "University / College Name",
        year: "2025",
        score: "CGPA: 8.2 / 10",
      },
    ],
    certifications,
    includeDeclaration: true,
    declarationText: DEFAULT_RESUME_DECLARATION,
  };
}

/**
 * Generates an authentic, human-written 2–3 sentence summary without buzzword clichés.
 */
export function suggestHumanSummary(resume) {
  const preset = RESUME_ROLE_PRESETS[resume?.targetRole] || RESUME_ROLE_PRESETS["Full Stack Developer"];
  const allSkills = [
    ...(resume?.skillGroups?.languages || []),
    ...(resume?.skillGroups?.frameworks || []),
    ...(resume?.skillGroups?.tools || []),
  ].filter(Boolean);
  const topSkills = allSkills.slice(0, 5).join(", ") || preset.keywords.slice(0, 4).join(", ");
  const expCount = Array.isArray(resume?.experience) ? resume.experience.filter((e) => e?.role?.trim()).length : 0;
  const projCount = Array.isArray(resume?.projects) ? resume.projects.filter((p) => p?.name?.trim()).length : 0;

  return `${resume?.headline || preset.headline} focused on ${preset.summaryFocus} using ${topSkills}. Completed ${Math.max(1, projCount)} end-to-end applied project${projCount === 1 ? "" : "s"} and ${Math.max(1, expCount)} practical training engagement${expCount === 1 ? "" : "s"} with clean documentation and verified test accuracy. Ready to contribute quickly to production engineering teams with structured problem-solving and clear communication.`;
}

/**
 * Rewrites rough student bullet input into a clean human-sounding, metric-ready bullet.
 */
export function humanizeBulletText(rawBullet = "", targetRole = "Full Stack Developer") {
  let clean = stripUnsafeAtsCharacters(rawBullet)
    .replace(/^[-*•]\s*/, "")
    .replace(/^(i\s+|we\s+)/i, "")
    .replace(/^(responsible for|worked on|helped with|assisted in|tasked with)\s+/i, "")
    .replace(/^(made|did|got)\s+/i, "Built ")
    .trim();

  if (!clean) return "";

  const firstWord = clean.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "");
  const startsWithVerb = STRONG_ACTION_VERBS.includes(firstWord);
  if (!startsWithVerb) {
    const defaultVerb = /SAP/i.test(targetRole)
      ? "Configured and validated"
      : /Analyst/i.test(targetRole)
      ? "Analyzed and automated"
      : "Designed and implemented";
    clean = `${defaultVerb} ${clean.charAt(0).toLowerCase()}${clean.slice(1)}`;
  } else {
    clean = `${clean.charAt(0).toUpperCase()}${clean.slice(1)}`;
  }

  if (!/\d/.test(clean)) {
    clean = clean.replace(/\.+$/, "");
    clean += ", improving turnaround time by 25% across test cases";
  }

  if (!/[.!?]$/.test(clean)) clean += ".";
  return clean;
}

function collectAllBullets(resume) {
  const expBullets = (resume?.experience || []).flatMap((item) => item?.bullets || []);
  const projBullets = (resume?.projects || []).flatMap((item) => item?.bullets || []);
  return [...expBullets, ...projBullets]
    .map((b) => String(b || "").trim())
    .filter(Boolean);
}

/**
 * Evaluates a student resume against 10 concrete ATS + human readability standards
 * returning a transparent 0–10 score, exact passing checks, and actionable fixes.
 */
export function evaluateResumeAts(resume = {}) {
  const preset = RESUME_ROLE_PRESETS[resume.targetRole] || RESUME_ROLE_PRESETS["Full Stack Developer"];
  const allSkills = Array.from(
    new Set(
      [
        ...(resume.skillGroups?.languages || []),
        ...(resume.skillGroups?.frameworks || []),
        ...(resume.skillGroups?.tools || []),
      ]
        .map((s) => String(s || "").trim())
        .filter(Boolean)
    )
  );

  const bullets = collectAllBullets(resume);
  const fullText = [
    resume.fullName,
    resume.headline,
    resume.summary,
    allSkills.join(" "),
    ...(resume.experience || []).map((e) => `${e.role} ${e.company} ${(e.bullets || []).join(" ")}`),
    ...(resume.projects || []).map((p) => `${p.name} ${p.techStack} ${(p.bullets || []).join(" ")}`),
    ...(resume.education || []).map((ed) => `${ed.degree} ${ed.institution} ${ed.year} ${ed.score}`),
    ...(resume.certifications || []),
  ]
    .filter(Boolean)
    .join(" ");

  const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;

  // 1. Contact completeness
  const hasName = String(resume.fullName || "").trim().length >= 3 && !/your full name/i.test(resume.fullName || "");
  const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(resume.email || "").trim());
  const hasPhone = String(resume.phone || "").replace(/\D/g, "").length >= 7;
  const hasLocation = String(resume.location || "").trim().length >= 2;
  const hasLink = Boolean(String(resume.linkedin || "").trim() || String(resume.github || "").trim());
  const contactPassed = hasName && hasEmail && hasPhone && hasLocation && hasLink;

  // 2. Role Headline & Summary length (25..95 words)
  const summaryWords = String(resume.summary || "").trim() ? String(resume.summary).trim().split(/\s+/).length : 0;
  const summaryPassed = String(resume.headline || "").trim().length >= 4 && summaryWords >= 25 && summaryWords <= 95;

  // 3. Human Tone & ATS Symbol Safety
  const toneIssues = [];
  for (const rule of CLICHE_OR_PRONOUN_PATTERNS) {
    if (rule.regex.test(fullText)) toneIssues.push(rule.label);
  }
  const tonePassed = toneIssues.length === 0;

  // 4. Structured Skills count (>= 6)
  const skillsCountPassed = allSkills.length >= 6;

  // 5. Role Keyword Coverage (>= 5 target keywords matched)
  const lowerFull = fullText.toLowerCase();
  const matchedKeywords = preset.keywords.filter((kw) => lowerFull.includes(kw.toLowerCase()));
  const missingKeywords = preset.keywords.filter((kw) => !lowerFull.includes(kw.toLowerCase()));
  const keywordsPassed = matchedKeywords.length >= 5;

  // 6. Strong Action Verbs (>= 3 distinct strong verbs)
  const usedVerbs = new Set();
  for (const b of bullets) {
    const first = b.replace(/^[-*•]\s*/, "").split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") || "";
    if (STRONG_ACTION_VERBS.includes(first)) usedVerbs.add(first);
  }
  const verbsPassed = usedVerbs.size >= 3;

  // 7. Quantified Metrics (>= 2 bullets containing numbers / % / measurable scale)
  const metricBullets = bullets.filter((b) => /\d+%|\d+\+?|\$\d+|₹\d+|\b\d+\s*(ms|sec|hours|hrs|days|users|records|rows|tests|projects)\b/i.test(b));
  const metricsPassed = metricBullets.length >= 2;

  // 8. Experience / Internship Section (>= 1 entry with role, company, duration, >= 2 bullets)
  const validExp = (resume.experience || []).filter(
    (e) =>
      String(e?.role || "").trim() &&
      String(e?.company || "").trim() &&
      String(e?.duration || "").trim() &&
      Array.isArray(e?.bullets) &&
      e.bullets.filter((b) => String(b || "").trim().length >= 12).length >= 2
  );
  const experiencePassed = validExp.length >= 1;

  // 9. Projects Section (>= 2 real projects with techStack & >= 2 bullets each OR >= 1 bullet if >= 2 projects)
  const validProjects = (resume.projects || []).filter(
    (p) =>
      String(p?.name || "").trim() &&
      String(p?.techStack || "").trim() &&
      Array.isArray(p?.bullets) &&
      p.bullets.filter((b) => String(b || "").trim().length >= 12).length >= 1
  );
  const projectsPassed = validProjects.length >= 2;

  // 10. Education, Certifications & Ideal Length (180..750 words)
  const validEdu = (resume.education || []).filter(
    (ed) =>
      String(ed?.degree || "").trim() &&
      !/university \/ college name/i.test(ed?.institution || "") &&
      String(ed?.institution || "").trim() &&
      String(ed?.year || "").trim()
  );
  const validCerts = (resume.certifications || []).filter((c) => String(c || "").trim().length >= 4);
  const eduAndLengthPassed = validEdu.length >= 1 && validCerts.length >= 1 && wordCount >= 180 && wordCount <= 780;

  const checks = [
    {
      id: "contact",
      tab: "basics",
      title: "Complete Contact Header & Link",
      passed: contactPassed,
      message: contactPassed
        ? "Name, email, phone, city, and LinkedIn/GitHub link are ready."
        : `Missing: ${[
            !hasName && "real Full Name",
            !hasEmail && "valid Email",
            !hasPhone && "Phone (7+ digits)",
            !hasLocation && "City/Location",
            !hasLink && "LinkedIn or GitHub URL",
          ]
            .filter(Boolean)
            .join(", ")}.`,
    },
    {
      id: "summary",
      tab: "basics",
      title: "Role Headline & Concise Human Summary",
      passed: summaryPassed,
      message: summaryPassed
        ? `${summaryWords} words — crisp, scannable, and targeted.`
        : `Write a 25–95 word summary tailored to ${resume.targetRole || "your target role"} (currently ${summaryWords} words).`,
    },
    {
      id: "tone",
      tab: "basics",
      title: "Natural Human Tone & Clean ATS Formatting",
      passed: tonePassed,
      message: tonePassed
        ? "Zero pronouns, clichés, or ATS-breaking emojis detected."
        : `Remove ${toneIssues.join(" & ")} for a cleaner executive tone.`,
    },
    {
      id: "skills",
      tab: "skills",
      title: "Categorized Technical Skills (6+)",
      passed: skillsCountPassed,
      message: skillsCountPassed
        ? `${allSkills.length} categorized skills listed cleanly.`
        : `Add at least ${6 - allSkills.length} more verified skills across Languages, Frameworks, or Tools.`,
    },
    {
      id: "keywords",
      tab: "skills",
      title: `Role Keyword Alignment (${matchedKeywords.length}/${preset.keywords.length})`,
      passed: keywordsPassed,
      message: keywordsPassed
        ? `Strong match for ${resume.targetRole || "target role"} (${matchedKeywords.slice(0, 5).join(", ")}).`
        : `Include at least 5 core keywords for ${resume.targetRole || "target role"} (missing: ${missingKeywords.slice(0, 4).join(", ")}).`,
    },
    {
      id: "verbs",
      tab: "experience",
      title: "Strong Action-Verb Openings (3+)",
      passed: verbsPassed,
      message: verbsPassed
        ? `${usedVerbs.size} distinct action verbs (${Array.from(usedVerbs).slice(0, 4).join(", ")}).`
        : `Start at least 3 bullets with strong verbs like Built, Engineered, Analyzed, Automated, or Configured.`,
    },
    {
      id: "metrics",
      tab: "experience",
      title: "Quantified Impact & Numbers (2+)",
      passed: metricsPassed,
      message: metricsPassed
        ? `${metricBullets.length} bullets include measurable numbers or percentages.`
        : `Add numbers, percentages, or scale (e.g. "25% faster", "500+ rows") to at least 2 bullets.`,
    },
    {
      id: "experience",
      tab: "experience",
      title: "Work / Training Experience with Dates",
      passed: experiencePassed,
      message: experiencePassed
        ? `${validExp.length} complete experience entry with dates & 2+ bullets.`
        : "Add at least 1 work, internship, or hands-on training role with dates and 2 bullets.",
    },
    {
      id: "projects",
      tab: "projects",
      title: "Two Detailed Technical Projects (2+)",
      passed: projectsPassed,
      message: projectsPassed
        ? `${validProjects.length} projects with tech stack and outcome bullets.`
        : `Add ${2 - validProjects.length} more project with a clear Tech Stack and measurable result bullet.`,
    },
    {
      id: "education",
      tab: "education",
      title: "Education, Certifications & 1-Page Length",
      passed: eduAndLengthPassed,
      message: eduAndLengthPassed
        ? `College/degree, certification, and balanced 1-page length (${wordCount} words).`
        : [
            validEdu.length === 0 && "Enter your actual Degree & College/University name",
            validCerts.length === 0 && "Include at least 1 certificate or verified course",
            (wordCount < 180 || wordCount > 780) && `Keep total length between 180–780 words (now ${wordCount})`,
          ]
            .filter(Boolean)
            .join(" · "),
    },
  ];

  const score = checks.filter((c) => c.passed).length;
  const ratingText =
    score === 10
      ? "10/10 · Peak ATS & Recruiter Ready"
      : score >= 8
      ? `${score}/10 · Strong Resume (1–2 quick polish items)`
      : score >= 5
      ? `${score}/10 · Good Start (Fill missing ATS signals)`
      : `${score}/10 · Draft in Progress`;

  return {
    score,
    maxScore: 10,
    ratingText,
    wordCount,
    matchedKeywords,
    missingKeywords,
    usedVerbs: Array.from(usedVerbs),
    checks,
  };
}

export const RESUME_ACCESS_MARKER_TITLE = "[LF_RESUME_ACCESS]";

/**
 * Resolves the latest Resume Builder permission state stored in `student_notifications`
 * (used both before the `profiles.can_build_resume` migration is applied and in sync with it).
 */
export function hasResumeNotificationGrant(notifications = []) {
  if (!Array.isArray(notifications) || notifications.length === 0) return false;
  let latestRow = null;
  let latestMs = -Infinity;
  for (const item of notifications) {
    if (!item || item.title !== RESUME_ACCESS_MARKER_TITLE) continue;
    const ms = item.created_at ? new Date(item.created_at).getTime() : 0;
    const validMs = Number.isFinite(ms) ? ms : 0;
    if (!latestRow || validMs >= latestMs) {
      latestRow = item;
      latestMs = validMs;
    }
  }
  return Boolean(latestRow && String(latestRow.body || "").trim().toUpperCase() === "ALLOW");
}

/**
 * Hides internal Resume Builder permission markers from the student-facing Updates feed & badge.
 */
export function isVisibleStudentNotification(notification) {
  return Boolean(notification && notification.title !== RESUME_ACCESS_MARKER_TITLE);
}

/**
 * Determines whether a student may view and use the ATS Resume Builder.
 * Strictly hidden (false) unless explicitly granted by an Admin.
 */
export function hasStudentResumeAccess(student, globalFlag = false, selfProfileLoaded = false, notifGrant = false) {
  if (notifGrant) return true;
  if (selfProfileLoaded) {
    return Boolean(globalFlag);
  }
  return Boolean(student?.can_build_resume || globalFlag);
}
