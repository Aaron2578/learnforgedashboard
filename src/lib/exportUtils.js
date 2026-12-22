// Shared CSV and Excel SpreadsheetML export utilities

export function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function downloadCsv(filename, rows) {
  const safeName = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Exports rows as an Excel-compatible SpreadsheetML (.xls) file with a bold header row.
 */
export function downloadExcel(filename, sheetName, rows) {
  const base = filename.replace(/\.(csv|xlsx?|xml)$/i, "");
  const safeSheet = escapeXml(String(sheetName || "Report").slice(0, 31) || "Report");
  const xmlRows = rows
    .map((row, rowIndex) => {
      const styleAttr = rowIndex === 0 ? ' ss:StyleID="Header"' : "";
      const cells = row
        .map((cell) => {
          const isNumeric = typeof cell === "number" && Number.isFinite(cell);
          const type = isNumeric ? "Number" : "String";
          return `<Cell${styleAttr}><Data ss:Type="${type}">${escapeXml(cell)}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cells}</Row>`;
    })
    .join("");

  const workbook = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#4F46E5" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${safeSheet}">
  <Table>${xmlRows}</Table>
 </Worksheet>
</Workbook>`;

  const url = URL.createObjectURL(new Blob([workbook], { type: "application/vnd.ms-excel;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${base}.xls`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function formatDurationSeconds(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(Number(totalSeconds))) {
    return "—";
  }
  const secs = Math.max(0, Math.round(Number(totalSeconds)));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  if (hours > 0) return `${hours}h ${mins}m ${remSecs}s`;
  if (mins > 0) return `${mins}m ${remSecs}s`;
  return `${remSecs}s`;
}

export function formatStudentCode(student, savedCode) {
  if (savedCode && String(savedCode).trim()) return String(savedCode).trim();
  const raw = String(student?.id || "").replace(/-/g, "").slice(0, 8).toUpperCase();
  return raw ? `LF-${raw}` : "LF-STU";
}

export function getStudentSearchText(student, savedCode = "", extraFields = []) {
  const autoCode = formatStudentCode(student);
  const customCode = savedCode || student?.student_code || "";
  const rawId = String(student?.id || "");
  const compactId = rawId.replace(/-/g, "");
  const compactAutoCode = autoCode.replace(/[\s-]+/g, "");
  const compactCustomCode = String(customCode).replace(/[\s-]+/g, "");
  return [
    student?.full_name,
    student?.name,
    student?.email,
    autoCode,
    compactAutoCode,
    customCode,
    compactCustomCode,
    rawId,
    compactId,
    ...extraFields,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function matchesStudentQuery(student, queryText, savedCode = "", extraFields = []) {
  const q = String(queryText || "").trim().toLowerCase();
  if (!q) return true;
  const haystack = getStudentSearchText(student, savedCode, extraFields);
  if (haystack.includes(q)) return true;
  const compactQ = q.replace(/[\s-]+/g, "");
  return compactQ.length >= 2 && haystack.includes(compactQ);
}
