import { DEFAULT_RESUME_DECLARATION, stripUnsafeAtsCharacters } from "./resumeBuilderUtils.js";

function cleanPdfLine(value) {
  return stripUnsafeAtsCharacters(value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function safeFileSlug(name = "Student") {
  return (
    String(name || "Student")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "student"
  );
}

/**
 * Generates a 100% ATS-parseable, single-column executive PDF resume using selectable
 * standard Helvetica vector typography (no rasterized screenshots or multi-column traps).
 */
export async function downloadAtsResumePdf(resume = {}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "letter",
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4 mm
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bottomMargin = 14;
  let y = 16;

  function ensureRoom(neededHeight = 8) {
    if (y + neededHeight > pageHeight - bottomMargin) {
      doc.addPage();
      y = 16;
    }
  }

  function drawSectionHeading(title) {
    ensureRoom(10);
    y += 2.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39);
    doc.text(title.toUpperCase(), marginX, y);
    y += 1.6;
    doc.setDrawColor(55, 65, 81);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4.2;
  }

  function drawWrappedParagraph(text, { fontSize = 9.6, style = "normal", color = [31, 41, 55], lineHeight = 4.3, indent = 0 } = {}) {
    const cleaned = cleanPdfLine(text);
    if (!cleaned) return;
    doc.setFont("helvetica", style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(cleaned, contentWidth - indent);
    for (const line of lines) {
      ensureRoom(lineHeight + 1);
      doc.text(line, marginX + indent, y);
      y += lineHeight;
    }
  }

  function drawBullet(text) {
    const cleaned = cleanPdfLine(text).replace(/^[-*]\s*/, "");
    if (!cleaned) return;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(31, 41, 55);
    const indent = 4.5;
    const lines = doc.splitTextToSize(cleaned, contentWidth - indent);
    lines.forEach((line, idx) => {
      ensureRoom(4.3);
      if (idx === 0) {
        doc.text("-", marginX + 1.2, y);
      }
      doc.text(line, marginX + indent, y);
      y += 4.2;
    });
  }

  // ===== 1. EXECUTIVE HEADER (CLEAN CENTERED HUMAN LAYOUT) =====
  const fullName = cleanPdfLine(resume.fullName || "Candidate Name");
  const headline = cleanPdfLine(resume.headline || resume.targetRole || "");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(fullName.toUpperCase(), pageWidth / 2, y, { align: "center" });
  y += 5.4;

  if (headline) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.2);
    doc.setTextColor(55, 65, 81);
    doc.text(headline, pageWidth / 2, y, { align: "center" });
    y += 4.8;
  }

  const contactParts = [
    resume.location,
    resume.phone,
    resume.email,
    resume.linkedin,
    resume.github,
  ]
    .map(cleanPdfLine)
    .filter(Boolean);

  if (contactParts.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    const contactLine = contactParts.join("  |  ");
    const wrappedContact = doc.splitTextToSize(contactLine, contentWidth);
    for (const cLine of wrappedContact) {
      doc.text(cLine, pageWidth / 2, y, { align: "center" });
      y += 4;
    }
  }
  y += 1;

  // ===== 2. PROFESSIONAL SUMMARY =====
  if (cleanPdfLine(resume.summary)) {
    drawSectionHeading("Professional Summary");
    drawWrappedParagraph(resume.summary);
    y += 1;
  }

  // ===== 3. TECHNICAL SKILLS =====
  const skillLines = [
    { label: "Languages", items: resume.skillGroups?.languages || [] },
    { label: "Frameworks & Libraries", items: resume.skillGroups?.frameworks || [] },
    { label: "Tools & Databases", items: resume.skillGroups?.tools || [] },
  ].filter((g) => Array.isArray(g.items) && g.items.some((s) => cleanPdfLine(s)));

  if (skillLines.length > 0) {
    drawSectionHeading("Technical Skills");
    for (const group of skillLines) {
      const joined = group.items.map(cleanPdfLine).filter(Boolean).join(", ");
      const prefix = `${group.label}: `;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      const prefixW = doc.getTextWidth(prefix);
      ensureRoom(4.5);
      doc.setTextColor(17, 24, 39);
      doc.text(prefix, marginX, y);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(31, 41, 55);
      const remainingLines = doc.splitTextToSize(joined, contentWidth - prefixW);
      remainingLines.forEach((line, idx) => {
        if (idx === 0) {
          doc.text(line, marginX + prefixW, y);
        } else {
          y += 4.2;
          ensureRoom(4.3);
          doc.text(line, marginX + 2, y);
        }
      });
      y += 4.4;
    }
    y += 0.5;
  }

  // ===== 4. EXPERIENCE =====
  const validExp = (resume.experience || []).filter((e) => cleanPdfLine(e?.role) || cleanPdfLine(e?.company));
  if (validExp.length > 0) {
    drawSectionHeading("Experience");
    for (const item of validExp) {
      ensureRoom(12);
      const role = cleanPdfLine(item.role || "");
      const company = cleanPdfLine(item.company || "");
      const location = cleanPdfLine(item.location || "");
      const duration = cleanPdfLine(item.duration || "");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(role || company, marginX, y);

      if (duration) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.2);
        doc.setTextColor(75, 85, 99);
        doc.text(duration, pageWidth - marginX, y, { align: "right" });
      }
      y += 4.2;

      const subLine = [role ? company : "", location].filter(Boolean).join(" — ");
      if (subLine) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9.2);
        doc.setTextColor(55, 65, 81);
        doc.text(subLine, marginX, y);
        y += 4.3;
      }

      for (const bullet of item.bullets || []) {
        drawBullet(bullet);
      }
      y += 1.6;
    }
  }

  // ===== 5. PROJECTS =====
  const validProjects = (resume.projects || []).filter((p) => cleanPdfLine(p?.name));
  if (validProjects.length > 0) {
    drawSectionHeading("Projects");
    for (const proj of validProjects) {
      ensureRoom(11);
      const pName = cleanPdfLine(proj.name);
      const tech = cleanPdfLine(proj.techStack || "");
      const link = cleanPdfLine(proj.link || "");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(pName, marginX, y);

      if (link) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.8);
        doc.setTextColor(75, 85, 99);
        doc.text(link, pageWidth - marginX, y, { align: "right" });
      }
      y += 4.2;

      if (tech) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9);
        doc.setTextColor(55, 65, 81);
        doc.text(`Technologies: ${tech}`, marginX, y);
        y += 4.2;
      }

      for (const bullet of proj.bullets || []) {
        drawBullet(bullet);
      }
      y += 1.6;
    }
  }

  // ===== 6. EDUCATION =====
  const validEdu = (resume.education || []).filter((ed) => cleanPdfLine(ed?.degree) || cleanPdfLine(ed?.institution));
  if (validEdu.length > 0) {
    drawSectionHeading("Education");
    for (const ed of validEdu) {
      ensureRoom(10);
      const degree = cleanPdfLine(ed.degree || "");
      const inst = cleanPdfLine(ed.institution || "");
      const year = cleanPdfLine(ed.year || "");
      const score = cleanPdfLine(ed.score || "");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.8);
      doc.setTextColor(15, 23, 42);
      doc.text(degree || inst, marginX, y);

      if (year) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.2);
        doc.setTextColor(75, 85, 99);
        doc.text(year, pageWidth - marginX, y, { align: "right" });
      }
      y += 4.1;

      const metaLine = [degree ? inst : "", score].filter(Boolean).join("  |  ");
      if (metaLine) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.2);
        doc.setTextColor(55, 65, 81);
        doc.text(metaLine, marginX, y);
        y += 4.4;
      }
    }
    y += 1;
  }

  // ===== 7. CERTIFICATIONS =====
  const validCerts = (resume.certifications || []).map(cleanPdfLine).filter(Boolean);
  if (validCerts.length > 0) {
    drawSectionHeading("Certifications & Training");
    for (const cert of validCerts) {
      drawBullet(cert);
    }
  }

  // ===== 8. DECLARATION =====
  const showDeclaration = resume.includeDeclaration !== false;
  const declarationBody = cleanPdfLine(
    typeof resume.declarationText === "string"
      ? resume.declarationText
      : DEFAULT_RESUME_DECLARATION
  );
  if (showDeclaration && declarationBody) {
    drawSectionHeading("Declaration");
    drawWrappedParagraph(declarationBody);
    y += 3;
    ensureRoom(8);
    const placeText = cleanPdfLine(resume.location || "");
    if (placeText) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.2);
      doc.setTextColor(75, 85, 99);
      doc.text(`Place: ${placeText}`, marginX, y);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.8);
    doc.setTextColor(15, 23, 42);
    doc.text(fullName, pageWidth - marginX, y, { align: "right" });
    y += 5;
  }

  const filename = `${safeFileSlug(fullName)}-ats-resume.pdf`;
  doc.save(filename);
  return filename;
}
