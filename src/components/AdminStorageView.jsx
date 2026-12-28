import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckSquare,
  Code2,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  HardDrive,
  Layers,
  RefreshCw,
  Search,
  Square,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { getSubmissionFileName, parseStorageLocation, resolveStorageSignedUrl, triggerDocumentDownload } from "../lib/driveUtils.js";
import { cleanAllFileStorage } from "../lib/storageCleanup.js";

const TABLE_CONFIGS = [
  { name: "profiles", label: "Users & Profiles", pk: ["id"], orderBy: "created_at", protectedDeleteNotice: "Admin/Superuser profiles are protected." },
  { name: "courses", label: "Courses & Internships", pk: ["id"], orderBy: "created_at" },
  { name: "course_enrollments", label: "Course Enrollments", pk: ["course_id", "student_id"] },
  { name: "course_materials", label: "Course Materials & Drive Links", pk: ["id"], orderBy: "created_at" },
  { name: "material_recipients", label: "Material Permissions", pk: ["material_id", "student_id"] },
  { name: "assignments", label: "Assignments", pk: ["id"], orderBy: "created_at" },
  { name: "assignment_recipients", label: "Assignment Recipients", pk: ["assignment_id", "student_id"] },
  { name: "assignment_submissions", label: "Assignment Submissions", pk: ["id"], orderBy: "submitted_at" },
  { name: "assessments", label: "Assessments / Exams", pk: ["id"], orderBy: "created_at" },
  { name: "assessment_questions", label: "Exam Questions", pk: ["id"], orderBy: "created_at" },
  { name: "assessment_recipients", label: "Exam Permissions", pk: ["assessment_id", "student_id"] },
  { name: "assessment_attempts", label: "Exam Attempts & Scores", pk: ["id"], orderBy: "submitted_at" },
  { name: "attendance_records", label: "Attendance Records", pk: ["id"], orderBy: "attendance_date" },
  { name: "student_notes", label: "Student Notes & Tasks", pk: ["id"], orderBy: "created_at" },
  { name: "student_notifications", label: "Student Notifications", pk: ["id"], orderBy: "created_at" },
  { name: "download_requests", label: "Download Requests", pk: ["id"], orderBy: "created_at" },
  { name: "conversations", label: "Message Threads", pk: ["id"], orderBy: "created_at" },
  { name: "messages", label: "Direct Messages", pk: ["id"], orderBy: "created_at" },
  { name: "trainer_students", label: "Trainer-Student Links", pk: ["trainer_id", "student_id"] },
  { name: "trainer_reviews", label: "Trainer Reviews", pk: ["id"], orderBy: "created_at" },
  { name: "trainer_sessions", label: "Trainer Login Sessions", pk: ["id"], orderBy: "login_at" },
  { name: "campus_events", label: "Campus Calendar Events", pk: ["id"], orderBy: "event_date" },
  { name: "student_credentials", label: "Encrypted Student Credentials", pk: ["student_id"], orderBy: "updated_at", readOnlyDirect: true },
  { name: "trainer_credentials", label: "Encrypted Trainer Credentials", pk: ["trainer_id"], orderBy: "updated_at", readOnlyDirect: true },
];

const TABLE_CONFIG_MAP = Object.fromEntries(TABLE_CONFIGS.map((t) => [t.name, t]));

const CLEARABLE_TABLES = new Set([
  "attendance_records",
  "student_notifications",
  "download_requests",
  "trainer_sessions",
  "campus_events",
  "messages",
  "conversations",
  "student_notes",
  "assignment_submissions",
  "assessment_attempts",
  "trainer_reviews",
  "course_materials",
]);

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = num;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function estimateDataUriBytes(dataUri) {
  if (!dataUri || typeof dataUri !== "string" || !dataUri.startsWith("data:")) return 0;
  const commaIdx = dataUri.indexOf(",");
  if (commaIdx === -1) return dataUri.length;
  const payload = dataUri.slice(commaIdx + 1);
  if (dataUri.slice(0, commaIdx).includes(";base64")) {
    return Math.round((payload.length * 3) / 4);
  }
  return payload.length;
}

function formatResourceSubtitle(raw) {
  if (!raw) return "—";
  const str = String(raw).trim();
  if (str.startsWith("data:")) {
    const mimeMatch = str.match(/^data:([^;,]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : "data";
    const approxBytes = estimateDataUriBytes(str);
    return `Inline ${mime} (${formatBytes(approxBytes)})`;
  }
  if (str.length > 110) return `${str.slice(0, 108)}…`;
  return str;
}

function sanitizeRowForInspect(row) {
  if (!row || typeof row !== "object") return row;
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "string" && v.length > 400) {
      clean[k] = `${v.slice(0, 120)}… [${v.length.toLocaleString()} chars]`;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

async function listBucketFilesRecursively(supabase, bucketName, folder = "") {
  const files = [];
  const { data: items, error } = await supabase.storage
    .from(bucketName)
    .list(folder, { limit: 1000, sortBy: { column: "created_at", order: "desc" } });
  if (error || !Array.isArray(items)) return files;

  for (const item of items) {
    if (!item?.name || item.name === ".emptyFolderPlaceholder") continue;
    const itemPath = folder ? `${folder}/${item.name}` : item.name;
    if (item.id === null || !item.metadata) {
      const nested = await listBucketFilesRecursively(supabase, bucketName, itemPath);
      files.push(...nested);
    } else {
      files.push({
        bucket: bucketName,
        path: itemPath,
        name: item.name,
        size: Number(item.metadata?.size || 0),
        mimeType: item.metadata?.mimetype || "",
        createdAt: item.created_at || item.updated_at || null,
      });
    }
  }
  return files;
}

function buildRowKey(tableName, row, idx) {
  const cfg = TABLE_CONFIG_MAP[tableName];
  if (cfg?.pk?.length) {
    const parts = cfg.pk.map((col) => row[col]).filter((v) => v !== undefined && v !== null);
    if (parts.length === cfg.pk.length) return `${tableName}:${parts.join("|")}`;
  }
  return `${tableName}:idx-${idx}`;
}

function summarizeDbRow(tableName, row, lookUps) {
  const { profilesById, coursesById, assignmentsById, assessmentsById } = lookUps;
  const person = (id) => {
    const p = id ? profilesById[id] : null;
    return p ? `${p.full_name || p.email} (${p.role})` : id || "";
  };
  const course = (id) => {
    const c = id ? coursesById[id] : null;
    return c ? `${c.name}${c.code ? ` (${c.code})` : ""}` : id || "";
  };

  let primary = row.title || row.name || row.full_name || row.subject || row.action || row.email || row.id || "Record";
  let secondary = "";

  switch (tableName) {
    case "profiles":
      primary = row.full_name || row.email || row.id;
      secondary = `${row.email || ""} · role: ${row.role} · ${row.is_approved ? "Approved" : "Pending"}`;
      break;
    case "courses":
      primary = `${row.name || "Course"} ${row.code ? `(${row.code})` : ""}`;
      secondary = `${row.department || "General"} · ${row.schedule || "Flexible"}`;
      break;
    case "course_enrollments":
      primary = person(row.student_id);
      secondary = `Course: ${course(row.course_id)}${row.is_completed ? " · Completed" : ""}`;
      break;
    case "attendance_records":
      primary = `${row.attendance_date || ""} · ${person(row.student_id)}`;
      secondary = `Status: ${String(row.status || "").toUpperCase()} · ${course(row.course_id)} ${row.note ? `· ${row.note}` : ""}`;
      break;
    case "student_notes":
      primary = row.title || "Note / Task";
      secondary = `${person(row.student_id)} · ${row.category || "Note"} ${row.drive_url ? `· ${row.drive_url}` : ""}`;
      break;
    case "assignment_submissions":
      primary = assignmentsById[row.assignment_id]?.title || row.assignment_id;
      secondary = `${person(row.student_id)} · ${row.file_path || row.file_url || (row.answer_text ? row.answer_text.slice(0, 60) : "Submitted")}`;
      break;
    case "assessment_attempts":
      primary = assessmentsById[row.assessment_id]?.title || row.assessment_id;
      secondary = `${person(row.student_id)} · Score: ${row.score ?? 0}/${row.max_score ?? 0}`;
      break;
    case "messages":
      primary = (row.body || row.content || "Message").slice(0, 80);
      secondary = `Sender: ${person(row.sender_id)}`;
      break;
    case "trainer_sessions":
      primary = person(row.trainer_id);
      secondary = `Login: ${row.login_at ? new Date(row.login_at).toLocaleString("en-IN") : "—"} · Logout: ${row.logout_at ? new Date(row.logout_at).toLocaleString("en-IN") : "Active"}`;
      break;
    case "student_credentials":
      primary = row.email || person(row.student_id);
      secondary = `Code: ${row.student_code || "Auto"} · Encrypted (AES-256-GCM)`;
      break;
    case "course_materials":
      primary = row.title || "Course Material";
      secondary = `${row.category || "Material"} · ${course(row.course_id)} · ${formatResourceSubtitle(row.drive_url || row.file_path || row.description)}`;
      break;
    default: {
      const ignored = new Set(["id", "created_at", "updated_at", "encrypted_password"]);
      const pairs = Object.entries(row)
        .filter(([k, v]) => !ignored.has(k) && v !== null && v !== "" && typeof v !== "object")
        .slice(0, 4)
        .map(([k, v]) => `${k}: ${formatResourceSubtitle(String(v)).slice(0, 50)}`);
      secondary = pairs.join(" · ");
      break;
    }
  }

  const timestamp = row.created_at || row.updated_at || row.submitted_at || row.login_at || row.attendance_date || row.event_date || null;
  return { primary, secondary, timestamp };
}

export default function AdminStorageView({ supabase, query = "", onToast = () => {} }) {
  const [sectionTab, setSectionTab] = useState("tables"); // tables | explorer | files | student_uploads
  const [localSearch, setLocalSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Stats & DB breakdown
  const [storageStats, setStorageStats] = useState(null);
  const [dbTables, setDbTables] = useState([]);
  const [dbBuckets, setDbBuckets] = useState([]);

  // Lookup maps for human-readable summaries
  const [courses, setCourses] = useState([]);
  const [profilesById, setProfilesById] = useState({});
  const [assignmentsById, setAssignmentsById] = useState({});
  const [assessmentsById, setAssessmentsById] = useState({});

  // Explorer state (any DB table)
  const [selectedTable, setSelectedTable] = useState("course_materials");
  const [tableRows, setTableRows] = useState([]);
  const [loadingTable, setLoadingTable] = useState(false);
  const [tableError, setTableError] = useState("");
  const [inspectingRow, setInspectingRow] = useState(null);

  // Files & Media tab state
  const [fileCategory, setFileCategory] = useState("all"); // all | bucket | material | submission | note
  const [bucketFilter, setBucketFilter] = useState("all");
  const [bucketFiles, setBucketFiles] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [notes, setNotes] = useState([]);

  // Selection & deletion state
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [busyDeleting, setBusyDeleting] = useState(false);
  const [confirmModal, setConfirmModal] = useState(null); // { mode: 'db_rows' | 'clear_table' | 'files' | 'purge_buckets', payload }

  const loadStorageOverview = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const [
        statsRes,
        breakdownRes,
        coursesRes,
        profilesRes,
        assignmentsRes,
        assessmentsRes,
        materialsRes,
        submissionsRes,
        notesRes,
        matBucketFiles,
        assignBucketFiles,
      ] = await Promise.all([
        supabase.rpc("get_database_storage_stats").then((r) => (r.error ? null : r.data)),
        supabase.rpc("admin_get_db_storage_breakdown").then((r) => (r.error ? null : r.data)),
        supabase.from("courses").select("id, name, code").order("name", { ascending: true }),
        supabase.from("profiles").select("id, full_name, email, role"),
        supabase.from("assignments").select("id, title, course_id").then((r) => (r.error ? { data: [] } : r)),
        supabase.from("assessments").select("id, title, course_id").then((r) => (r.error ? { data: [] } : r)),
        supabase.from("course_materials").select("*").order("created_at", { ascending: false }),
        supabase
          .from("assignment_submissions")
          .select("id, assignment_id, student_id, file_path, submitted_at")
          .order("submitted_at", { ascending: false })
          .then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from("student_notes")
          .select("id, student_id, course_id, title, drive_url, material_id, category, created_at")
          .order("created_at", { ascending: false })
          .then((r) => (r.error ? { data: [] } : r)),
        listBucketFilesRecursively(supabase, "course-materials"),
        listBucketFilesRecursively(supabase, "assignment-files"),
      ]);

      setStorageStats(statsRes);
      setDbTables(breakdownRes?.tables || []);
      setDbBuckets(breakdownRes?.buckets || []);
      setCourses(coursesRes.data || []);

      const profMap = {};
      for (const p of profilesRes.data || []) profMap[p.id] = p;
      setProfilesById(profMap);

      const assignMap = {};
      for (const a of assignmentsRes.data || []) assignMap[a.id] = a;
      setAssignmentsById(assignMap);

      const assessMap = {};
      for (const ex of assessmentsRes.data || []) assessMap[ex.id] = ex;
      setAssessmentsById(assessMap);

      setMaterials(materialsRes.data || []);
      setSubmissions(submissionsRes.data || []);
      setNotes(notesRes.data || []);
      setBucketFiles([...matBucketFiles, ...assignBucketFiles]);
      setSelectedKeys(new Set());
    } catch (err) {
      setLoadError(err?.message || "Failed to load database & storage usage.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const loadTableRecords = useCallback(
    async (tableName) => {
      if (!supabase || !tableName) return;
      setLoadingTable(true);
      setTableError("");
      setSelectedKeys(new Set());
      try {
        const cfg = TABLE_CONFIG_MAP[tableName];
        // Mask encrypted_password column when reading student_credentials metadata
        const cols =
          tableName === "student_credentials"
            ? "student_id, student_code, email, created_at, updated_at"
            : tableName === "trainer_credentials"
            ? "trainer_id, trainer_code, email, created_at, updated_at"
            : "*";
        let q = supabase.from(tableName).select(cols).limit(300);
        if (cfg?.orderBy) {
          q = q.order(cfg.orderBy, { ascending: false });
        }
        const { data, error } = await q;
        if (error) {
          // Fallback without order if column differs on older schema
          const retry = await supabase.from(tableName).select(cols).limit(300);
          if (retry.error) throw retry.error;
          setTableRows(retry.data || []);
        } else {
          setTableRows(data || []);
        }
      } catch (err) {
        setTableError(err?.message || `Could not load rows from ${tableName}.`);
        setTableRows([]);
      } finally {
        setLoadingTable(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    loadStorageOverview();
  }, [loadStorageOverview]);

  useEffect(() => {
    if (sectionTab === "explorer") {
      loadTableRecords(selectedTable);
    }
  }, [sectionTab, selectedTable, loadTableRecords]);

  const coursesById = useMemo(
    () => Object.fromEntries(courses.map((c) => [c.id, c])),
    [courses]
  );

  const lookUps = useMemo(
    () => ({ profilesById, coursesById, assignmentsById, assessmentsById }),
    [profilesById, coursesById, assignmentsById, assessmentsById]
  );

  const effectiveSearch = (localSearch || query || "").trim().toLowerCase();

  // Filtered DB table breakdown
  const filteredDbTables = useMemo(() => {
    if (!effectiveSearch) return dbTables;
    return dbTables.filter((t) => {
      const label = TABLE_CONFIG_MAP[t.table_name]?.label || "";
      return `${t.table_name} ${label}`.toLowerCase().includes(effectiveSearch);
    });
  }, [dbTables, effectiveSearch]);

  const totalDbRows = useMemo(
    () => dbTables.reduce((sum, t) => sum + Number(t.row_count || 0), 0),
    [dbTables]
  );

  const totalTableBytes = useMemo(
    () => dbTables.reduce((sum, t) => sum + Number(t.total_bytes || 0), 0),
    [dbTables]
  );

  // Filtered explorer rows
  const filteredExplorerRows = useMemo(() => {
    return tableRows
      .map((row, idx) => ({
        row,
        key: buildRowKey(selectedTable, row, idx),
        summary: summarizeDbRow(selectedTable, row, lookUps),
      }))
      .filter(({ row, summary }) => {
        if (!effectiveSearch) return true;
        const text = `${summary.primary} ${summary.secondary} ${JSON.stringify(row)}`.toLowerCase();
        return text.includes(effectiveSearch);
      });
  }, [tableRows, selectedTable, lookUps, effectiveSearch]);

  // Unified Files & Media resources
  const allFileResources = useMemo(() => {
    const items = [];
    for (const file of bucketFiles) {
      const linkedMaterial = materials.find((m) => {
        if (!m.file_path) return false;
        const parsed = parseStorageLocation(m.file_path, "course-materials");
        return parsed.bucket === file.bucket && parsed.path === file.path;
      });
      const linkedSubmission = submissions.find((s) => {
        if (!s.file_path) return false;
        const parsed = parseStorageLocation(s.file_path, "assignment-files");
        return parsed.bucket === file.bucket && parsed.path === file.path;
      });
      const linkedAssignment = linkedSubmission ? assignmentsById[linkedSubmission.assignment_id] : null;
      const linkedStudent = linkedSubmission ? profilesById[linkedSubmission.student_id] : null;
      const courseId = linkedMaterial?.course_id || linkedAssignment?.course_id || "";
      const course = courseId ? coursesById[courseId] : null;

      items.push({
        key: `bucket:${file.bucket}:${file.path}`,
        kind: "bucket",
        kindLabel: `Bucket (${file.bucket})`,
        bucket: file.bucket,
        path: file.path,
        title: file.name,
        subtitle: file.path,
        courseName: course?.name || "Storage Bucket",
        ownerName: linkedStudent?.full_name || linkedStudent?.email || (linkedMaterial ? "Admin / Trainer" : "Stored Object"),
        sizeBytes: file.size || 0,
        sizeLabel: formatBytes(file.size || 0),
        createdAt: file.createdAt,
        linkedMaterialId: linkedMaterial?.id || null,
        linkedSubmissionId: linkedSubmission?.id || null,
      });
    }

    for (const mat of materials) {
      const course = mat.course_id ? coursesById[mat.course_id] : null;
      const rawPath = mat.file_path || "";
      const isDataUri = rawPath.startsWith("data:");
      const isStorageFile = Boolean(rawPath && !isDataUri && !rawPath.startsWith("http"));
      const parsed = isStorageFile ? parseStorageLocation(rawPath, "course-materials") : null;
      const resolvedSize = Number(mat.file_size || 0) || (isDataUri ? estimateDataUriBytes(rawPath) : 0);
      items.push({
        key: `material:${mat.id}`,
        kind: "material",
        kindLabel: mat.category || "Course Material",
        id: mat.id,
        bucket: parsed?.bucket || "",
        path: parsed?.path || "",
        externalUrl: mat.drive_url || (isDataUri || rawPath.startsWith("http") ? rawPath : ""),
        isDataUri,
        title: mat.title || "Untitled Material",
        subtitle: formatResourceSubtitle(mat.drive_url || rawPath || mat.description || "Course resource"),
        courseName: course?.name || "General",
        ownerName: "Course Material",
        sizeBytes: resolvedSize,
        sizeLabel: resolvedSize > 0 ? formatBytes(resolvedSize) : isStorageFile ? "Bucket File" : "Link / Doc",
        createdAt: mat.created_at,
      });
    }

    for (const sub of submissions) {
      if (!sub.file_path) continue;
      const student = profilesById[sub.student_id];
      const assignment = assignmentsById[sub.assignment_id];
      const course = assignment?.course_id ? coursesById[assignment.course_id] : null;
      const isDataUri = sub.file_path.startsWith("data:");
      const parsed = !isDataUri && !sub.file_path.startsWith("http")
        ? parseStorageLocation(sub.file_path, "assignment-files")
        : null;
      items.push({
        key: `submission:${sub.id}`,
        kind: "submission",
        kindLabel: "Student Attachment",
        id: sub.id,
        bucket: parsed?.bucket || "",
        path: parsed?.path || "",
        externalUrl: isDataUri || sub.file_path.startsWith("http") ? sub.file_path : "",
        isDataUri,
        title: assignment?.title ? `${assignment.title} — Submission` : "Student File Submission",
        subtitle: formatResourceSubtitle(sub.file_path),
        courseName: course?.name || "Assignment",
        ownerName: student?.full_name || student?.email || "Student",
        sizeBytes: isDataUri ? estimateDataUriBytes(sub.file_path) : 0,
        sizeLabel: isDataUri ? formatBytes(estimateDataUriBytes(sub.file_path)) : "Bucket File",
        createdAt: sub.submitted_at,
      });
    }

    for (const note of notes) {
      if (!note.drive_url && !note.material_id) continue;
      const student = profilesById[note.student_id];
      const course = note.course_id ? coursesById[note.course_id] : null;
      items.push({
        key: `note:${note.id}`,
        kind: "note",
        kindLabel: note.category || "Note Resource",
        id: note.id,
        externalUrl: note.drive_url || "",
        title: note.title || "Shared Note",
        subtitle: note.drive_url || "Linked note",
        courseName: course?.name || "General",
        ownerName: student?.full_name || student?.email || "Student",
        sizeBytes: 0,
        sizeLabel: note.drive_url ? "Drive Link" : "DB Note",
        createdAt: note.created_at,
      });
    }

    return items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }, [bucketFiles, materials, submissions, notes, coursesById, profilesById, assignmentsById]);

  const filteredFileResources = useMemo(() => {
    return allFileResources.filter((item) => {
      if (fileCategory !== "all" && item.kind !== fileCategory) return false;
      if (bucketFilter !== "all" && item.bucket !== bucketFilter) return false;
      if (!effectiveSearch) return true;
      return `${item.title} ${item.subtitle} ${item.kindLabel} ${item.courseName} ${item.ownerName}`
        .toLowerCase()
        .includes(effectiveSearch);
    });
  }, [allFileResources, fileCategory, bucketFilter, effectiveSearch]);

  const studentUploadedFiles = useMemo(() => {
    const items = [];
    const seenBucketPaths = new Set();

    for (const sub of submissions) {
      if (!sub.file_path) continue;
      const student = profilesById[sub.student_id];
      const assignment = assignmentsById[sub.assignment_id];
      const course = assignment?.course_id ? coursesById[assignment.course_id] : null;
      const isDataUri = sub.file_path.startsWith("data:");
      const isExternalUrl = !isDataUri && sub.file_path.startsWith("http");
      const parsed = !isDataUri && !isExternalUrl
        ? parseStorageLocation(sub.file_path, "assignment-files")
        : null;
      const bucketObj = parsed
        ? bucketFiles.find((f) => f.bucket === parsed.bucket && f.path === parsed.path)
        : null;

      if (parsed?.bucket && parsed?.path) {
        seenBucketPaths.add(`${parsed.bucket}:${parsed.path}`);
      }

      const resolvedBytes = bucketObj?.size || (isDataUri ? estimateDataUriBytes(sub.file_path) : 0);
      const cleanName = bucketObj?.name || getSubmissionFileName(sub.file_path, "student-upload");

      items.push({
        key: `student-sub:${sub.id}`,
        kind: "submission",
        id: sub.id,
        bucket: parsed?.bucket || "",
        path: parsed?.path || "",
        externalUrl: isDataUri || isExternalUrl ? sub.file_path : "",
        isDataUri,
        fileName: cleanName,
        title: assignment?.title || cleanName,
        subtitle: formatResourceSubtitle(sub.file_path),
        courseName: course?.name || "Assignment",
        studentName: student?.full_name || student?.email || "Student",
        studentEmail: student?.email || "",
        sizeBytes: resolvedBytes,
        sizeLabel: resolvedBytes > 0 ? formatBytes(resolvedBytes) : isExternalUrl ? "External Link" : "Stored File",
        createdAt: sub.submitted_at || bucketObj?.createdAt,
      });
    }

    for (const file of bucketFiles) {
      if (file.bucket !== "assignment-files") continue;
      if (String(file.path || "").startsWith("assignment_questions/")) continue;
      if (seenBucketPaths.has(`${file.bucket}:${file.path}`)) continue;

      const folderStudentId = String(file.path || "").split("/")[0];
      const student = profilesById[folderStudentId];
      items.push({
        key: `student-bucket:${file.bucket}:${file.path}`,
        kind: "bucket",
        bucket: file.bucket,
        path: file.path,
        fileName: file.name,
        title: file.name,
        subtitle: file.path,
        courseName: "Assignment Bucket",
        studentName: student?.full_name || student?.email || "Student",
        studentEmail: student?.email || "",
        sizeBytes: file.size || 0,
        sizeLabel: formatBytes(file.size || 0),
        createdAt: file.createdAt,
      });
    }

    return items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }, [submissions, bucketFiles, profilesById, assignmentsById, coursesById]);

  const filteredStudentUploads = useMemo(() => {
    if (!effectiveSearch) return studentUploadedFiles;
    return studentUploadedFiles.filter((item) =>
      `${item.fileName} ${item.title} ${item.subtitle} ${item.courseName} ${item.studentName} ${item.studentEmail}`
        .toLowerCase()
        .includes(effectiveSearch)
    );
  }, [studentUploadedFiles, effectiveSearch]);

  function toggleAllStudentUploadsSelection() {
    const keys = filteredStudentUploads.map((r) => r.key);
    const allSel = keys.length > 0 && keys.every((k) => selectedKeys.has(k));
    setSelectedKeys(allSel ? new Set() : new Set(keys));
  }

  function toggleSelection(key) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllExplorerSelection() {
    const keys = filteredExplorerRows
      .filter(({ row }) => !(selectedTable === "profiles" && (row.role === "superuser" || row.role === "admin")))
      .map((r) => r.key);
    const allSel = keys.length > 0 && keys.every((k) => selectedKeys.has(k));
    setSelectedKeys(allSel ? new Set() : new Set(keys));
  }

  function toggleAllFileSelection() {
    const keys = filteredFileResources.map((r) => r.key);
    const allSel = keys.length > 0 && keys.every((k) => selectedKeys.has(k));
    setSelectedKeys(allSel ? new Set() : new Set(keys));
  }

  async function handleOpenFile(item) {
    try {
      if (item.externalUrl?.startsWith("data:")) {
        await triggerDocumentDownload(item.externalUrl, item.title || "resource");
        return;
      }
      if (item.externalUrl && item.externalUrl.startsWith("http")) {
        window.open(item.externalUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (item.bucket && item.path) {
        const signed = await resolveStorageSignedUrl(supabase, `${item.bucket}:${item.path}`, item.bucket);
        if (!signed) return onToast("Could not generate download link.");
        await triggerDocumentDownload(signed, item.title);
      }
    } catch (err) {
      onToast(err?.message || "Unable to open file.");
    }
  }

  async function deleteDbRow(tableName, row) {
    const cfg = TABLE_CONFIG_MAP[tableName];
    if (!cfg) throw new Error(`Unknown table ${tableName}`);
    if (tableName === "profiles" && (row.role === "superuser" || row.role === "admin")) {
      throw new Error("Admin / superuser profiles cannot be deleted here.");
    }
    if (cfg.readOnlyDirect) {
      const isTrainerCred = tableName === "trainer_credentials";
      const { error } = await supabase.functions.invoke("student-credentials", {
        body: {
          action: "clear_password",
          targetRole: isTrainerCred ? "trainer" : "student",
          userId: isTrainerCred ? row.trainer_id : row.student_id,
        },
      });
      if (error) throw error;
      return;
    }

    // If deleting a course_material or submission, clean storage object too (skip inline data: URIs)
    if (tableName === "course_materials" && row.file_path && !row.file_path.startsWith("data:") && !row.file_path.startsWith("http")) {
      const parsed = parseStorageLocation(row.file_path, "course-materials");
      if (parsed.path) await supabase.storage.from(parsed.bucket).remove([parsed.path]).catch(() => {});
    }
    if (tableName === "assignment_submissions" && row.file_path && !row.file_path.startsWith("data:") && !row.file_path.startsWith("http")) {
      const parsed = parseStorageLocation(row.file_path, "assignment-files");
      if (parsed.path) await supabase.storage.from(parsed.bucket).remove([parsed.path]).catch(() => {});
    }

    let q = supabase.from(tableName).delete();
    for (const pkCol of cfg.pk) {
      q = q.eq(pkCol, row[pkCol]);
    }
    const { error } = await q;
    if (error) throw error;
  }

  async function deleteFileItem(item) {
    if (item.kind === "bucket") {
      const { error } = await supabase.storage.from(item.bucket).remove([item.path]);
      if (error) throw error;
      if (item.linkedMaterialId) {
        await supabase.from("course_materials").update({ file_path: null, file_size: 0 }).eq("id", item.linkedMaterialId);
      }
      if (item.linkedSubmissionId) {
        await supabase.from("assignment_submissions").update({ file_path: null }).eq("id", item.linkedSubmissionId);
      }
      return;
    }
    if (item.kind === "material") {
      if (item.bucket && item.path) await supabase.storage.from(item.bucket).remove([item.path]).catch(() => {});
      await supabase.from("material_recipients").delete().eq("material_id", item.id).then(() => {});
      const { error } = await supabase.from("course_materials").delete().eq("id", item.id);
      if (error) throw error;
      return;
    }
    if (item.kind === "submission") {
      if (item.bucket && item.path) await supabase.storage.from(item.bucket).remove([item.path]).catch(() => {});
      const { error } = await supabase.from("assignment_submissions").update({ file_path: null }).eq("id", item.id);
      if (error) throw error;
      return;
    }
    if (item.kind === "note") {
      const { error } = await supabase.from("student_notes").delete().eq("id", item.id);
      if (error) throw error;
    }
  }

  async function handleConfirmAction() {
    if (!confirmModal) return;
    setBusyDeleting(true);
    try {
      if (confirmModal.mode === "db_rows") {
        for (const item of confirmModal.items) {
          await deleteDbRow(selectedTable, item.row);
        }
        onToast(`Deleted ${confirmModal.items.length} record(s) from ${selectedTable}.`);
        await loadTableRecords(selectedTable);
        await loadStorageOverview();
      } else if (confirmModal.mode === "clear_table") {
        const tbl = confirmModal.tableName;
        if (tbl === "course_materials" || tbl === "assignment_submissions") {
          await cleanAllFileStorage(supabase);
        }
        const cfg = TABLE_CONFIG_MAP[tbl];
        const firstPk = cfg?.pk?.[0] || "id";
        const { error } = await supabase.from(tbl).delete().not(firstPk, "is", null);
        if (error) throw error;
        onToast(`Cleared all rows from ${tbl}.`);
        await loadStorageOverview();
        if (sectionTab === "explorer" && selectedTable === tbl) await loadTableRecords(tbl);
      } else if (confirmModal.mode === "files") {
        for (const item of confirmModal.items) {
          await deleteFileItem(item);
        }
        onToast(`Deleted ${confirmModal.items.length} file resource(s).`);
        await loadStorageOverview();
      } else if (confirmModal.mode === "purge_buckets") {
        const res = await cleanAllFileStorage(supabase);
        onToast(`Purged ${res.removedFilesCount} storage file(s).`);
        await loadStorageOverview();
      } else if (confirmModal.mode === "clear_student_uploads") {
        for (const item of confirmModal.items || []) {
          await deleteFileItem(item);
        }
        onToast(`Deleted ${confirmModal.items?.length || 0} student uploaded file(s).`);
        await loadStorageOverview();
      }
      setConfirmModal(null);
      setSelectedKeys(new Set());
    } catch (err) {
      onToast(err?.message || "Delete operation failed.");
    } finally {
      setBusyDeleting(false);
    }
  }

  const bucketTotalBytes = useMemo(
    () => bucketFiles.reduce((sum, f) => sum + Number(f.size || 0), 0),
    [bucketFiles]
  );

  return (
    <div className="admin-storage-root">
      <div className="page-heading flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Database &amp; Media Storage Explorer</div>
          <h1>Storage</h1>
          <p>
            Inspect everything stored across all {dbTables.length} PostgreSQL tables and storage buckets, preview records, and delete unwanted data.
          </p>
        </div>
        <div className="heading-actions storage-heading-actions flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center gap-2.5 w-full xl:w-auto xl:justify-end">
          <div
            className="storage-section-switcher grid grid-cols-1 sm:grid-cols-2 lg:inline-grid lg:grid-cols-4 gap-1.5 w-full lg:w-auto"
            role="group"
            aria-label="Storage section view"
          >
            <button
              type="button"
              className={`storage-section-btn ${sectionTab === "tables" ? "active" : ""}`}
              onClick={() => {
                setSectionTab("tables");
                setSelectedKeys(new Set());
              }}
            >
              <Database size={14} className="shrink-0" />
              <span>All DB Tables ({dbTables.length})</span>
            </button>
            <button
              type="button"
              className={`storage-section-btn ${sectionTab === "explorer" ? "active" : ""}`}
              onClick={() => {
                setSectionTab("explorer");
                setSelectedKeys(new Set());
              }}
            >
              <Table2 size={14} className="shrink-0" />
              <span>Browse DB Records</span>
            </button>
            <button
              type="button"
              className={`storage-section-btn ${sectionTab === "student_uploads" ? "active" : ""}`}
              onClick={() => {
                setSectionTab("student_uploads");
                setSelectedKeys(new Set());
              }}
            >
              <Upload size={14} className="shrink-0" />
              <span>Student Uploads ({studentUploadedFiles.length})</span>
            </button>
            <button
              type="button"
              className={`storage-section-btn ${sectionTab === "files" ? "active" : ""}`}
              onClick={() => {
                setSectionTab("files");
                setSelectedKeys(new Set());
              }}
            >
              <FolderOpen size={14} className="shrink-0" />
              <span>Files &amp; Media ({allFileResources.length})</span>
            </button>
          </div>
          <button
            type="button"
            className="button primary justify-center whitespace-nowrap min-h-[40px] w-full lg:w-auto"
            onClick={loadStorageOverview}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} /> Refresh
          </button>
        </div>
      </div>

      {loadError && (
        <div className="card form-error" style={{ padding: "14px 18px" }} role="alert">
          {loadError}
        </div>
      )}

      {/* Usage Metrics */}
      <div className="storage-kpi-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="card admin-mini-stat storage-kpi-card">
          <div>
            <span>Database Space Used</span>
            <strong>{storageStats ? `${storageStats.db_used_pretty} / ${storageStats.db_quota_pretty}` : "—"}</strong>
          </div>
          {storageStats && (
            <div className="report-progress-track m-0">
              <div
                className="report-progress-fill"
                style={{ width: `${Math.min(100, Math.max(2, Number(storageStats.db_used_percent || 0)))}%` }}
              />
            </div>
          )}
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <div>
            <span>Available DB Space</span>
            <strong>{storageStats?.db_available_pretty || "—"}</strong>
          </div>
          <small className="storage-kpi-sub">PostgreSQL free quota</small>
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <div>
            <span>Total Records in DB</span>
            <strong>{totalDbRows.toLocaleString()}</strong>
          </div>
          <small className="storage-kpi-sub">{dbTables.length} public tables</small>
        </div>
        <div className="card admin-mini-stat storage-kpi-card">
          <div>
            <span>Uploaded Bucket Storage</span>
            <strong>{formatBytes(storageStats?.file_used_bytes || bucketTotalBytes)}</strong>
          </div>
          <small className="storage-kpi-sub">
            {bucketFiles.length} file(s) across {dbBuckets.length || 2} buckets
          </small>
        </div>
      </div>

      {/* SECTION 1: COMPLETE POSTGRES TABLE STORAGE BREAKDOWN */}
      {sectionTab === "tables" && (
        <>
          <section className="card data-panel full-panel p-3.5 sm:p-5">
            <div className="panel-heading report-panel-header flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2>All Database Tables &amp; Disk Footprint</h2>
                <p>Live exact row count and disk usage (table + indexes) for every table in Supabase.</p>
              </div>
              <label className="admin-filter-search admin-storage-table-search w-full md:w-[300px] md:flex-none">
                <Search size={15} className="shrink-0" />
                <input
                  type="search"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Filter table name…"
                  aria-label="Filter database tables"
                />
              </label>
            </div>

            {/* Mobile Card List (< md) */}
            <div className="md:hidden">
              {loading ? (
                <div className="py-8 text-center">
                  <span className="loading-inline">
                    <span className="loading-spinner sm" aria-hidden="true" />
                    Scanning PostgreSQL catalog…
                  </span>
                </div>
              ) : filteredDbTables.length === 0 ? (
                <div className="py-8 text-center text-sm opacity-75">
                  No tables match your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredDbTables.map((tbl) => {
                    const cfg = TABLE_CONFIG_MAP[tbl.table_name];
                    const pct = totalTableBytes > 0 ? Math.round((Number(tbl.total_bytes || 0) / totalTableBytes) * 100) : 0;
                    const isClearable = CLEARABLE_TABLES.has(tbl.table_name) && Number(tbl.row_count) > 0;
                    return (
                      <article key={`mob-tbl-${tbl.table_name}`} className="storage-mobile-card">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="cred-id-pill">{tbl.table_name}</span>
                          <span className="report-duration-chip">{tbl.total_pretty} · {pct}%</span>
                        </div>
                        <div className="storage-mobile-subtitle">{cfg?.label || "Database Table"}</div>
                        <div className="report-progress-track">
                          <div className="report-progress-fill" style={{ width: `${Math.max(2, pct)}%` }} />
                        </div>
                        <div className="storage-mobile-metrics">
                          <div>
                            <span>Rows</span>
                            <strong>{Number(tbl.row_count || 0).toLocaleString()}</strong>
                          </div>
                          <div>
                            <span>Data</span>
                            <strong>{formatBytes(tbl.table_bytes)}</strong>
                          </div>
                          <div>
                            <span>Indexes</span>
                            <strong>{formatBytes(tbl.index_bytes)}</strong>
                          </div>
                        </div>
                        <div className="storage-mobile-actions">
                          <button
                            type="button"
                            className="button compact primary flex-1 justify-center"
                            onClick={() => {
                              setSelectedTable(tbl.table_name);
                              setSectionTab("explorer");
                              setLocalSearch("");
                            }}
                          >
                            <Eye size={13} /> View Records
                          </button>
                          {isClearable && (
                            <button
                              type="button"
                              className="button compact danger-outline justify-center"
                              onClick={() =>
                                setConfirmModal({
                                  mode: "clear_table",
                                  tableName: tbl.table_name,
                                  rowCount: tbl.row_count,
                                })
                              }
                            >
                              <Trash2 size={13} /> Clear
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="table-wrap hidden md:block">
              <table>
                <thead>
                  <tr>
                    <th>Table</th>
                    <th>Description</th>
                    <th>Exact Rows</th>
                    <th>Table Data</th>
                    <th>Indexes</th>
                    <th>Total Size</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: "32px" }}>
                        <span className="loading-inline">
                          <span className="loading-spinner sm" aria-hidden="true" />
                          Scanning PostgreSQL catalog…
                        </span>
                      </td>
                    </tr>
                  ) : filteredDbTables.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: "32px" }}>
                        No tables match your search.
                      </td>
                    </tr>
                  ) : (
                    filteredDbTables.map((tbl) => {
                      const cfg = TABLE_CONFIG_MAP[tbl.table_name];
                      const pct = totalTableBytes > 0 ? Math.round((Number(tbl.total_bytes || 0) / totalTableBytes) * 100) : 0;
                      const isClearable = CLEARABLE_TABLES.has(tbl.table_name) && Number(tbl.row_count) > 0;
                      return (
                        <tr key={tbl.table_name}>
                          <td>
                            <span className="cred-id-pill">{tbl.table_name}</span>
                          </td>
                          <td>{cfg?.label || "Database Table"}</td>
                          <td>
                            <strong>{Number(tbl.row_count || 0).toLocaleString()}</strong>
                          </td>
                          <td>{formatBytes(tbl.table_bytes)}</td>
                          <td>{formatBytes(tbl.index_bytes)}</td>
                          <td>
                            <div className="report-progress-cell">
                              <div className="report-progress-meta">
                                <strong>{tbl.total_pretty}</strong>
                                <small>{pct}%</small>
                              </div>
                              <div className="report-progress-track">
                                <div className="report-progress-fill" style={{ width: `${Math.max(2, pct)}%` }} />
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="cred-row-actions">
                              <button
                                type="button"
                                className="button compact primary"
                                onClick={() => {
                                  setSelectedTable(tbl.table_name);
                                  setSectionTab("explorer");
                                  setLocalSearch("");
                                }}
                              >
                                <Eye size={13} /> View Records
                              </button>
                              {isClearable && (
                                <button
                                  type="button"
                                  className="button compact danger-outline"
                                  onClick={() =>
                                    setConfirmModal({
                                      mode: "clear_table",
                                      tableName: tbl.table_name,
                                      rowCount: tbl.row_count,
                                    })
                                  }
                                  title={`Delete all rows from ${tbl.table_name}`}
                                >
                                  <Trash2 size={13} /> Clear
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card data-panel full-panel p-3.5 sm:p-5">
            <div className="panel-heading report-panel-header">
              <div>
                <h2>Supabase Storage Buckets</h2>
                <p>Binary file containers (`course-materials` and `assignment-files`).</p>
              </div>
              <button
                type="button"
                className="button compact"
                onClick={() => setSectionTab("files")}
              >
                <FolderOpen size={13} /> Browse All Files
              </button>
            </div>

            {/* Mobile Bucket Cards (< md) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
              {(dbBuckets.length ? dbBuckets : [
                { bucket_id: "course-materials", public: false, file_count: 0, total_pretty: "0 bytes" },
                { bucket_id: "assignment-files", public: false, file_count: 0, total_pretty: "0 bytes" },
              ]).map((b) => (
                <article key={`mob-bkt-${b.bucket_id}`} className="storage-mobile-card">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="cred-id-pill">{b.bucket_id}</span>
                    <span className={`badge ${b.public ? "amber" : "blue"}`}>{b.public ? "Public" : "Private RLS"}</span>
                  </div>
                  <div className="storage-mobile-metrics cols-2">
                    <div>
                      <span>Files</span>
                      <strong>{b.file_count}</strong>
                    </div>
                    <div>
                      <span>Total Size</span>
                      <strong>{b.total_pretty}</strong>
                    </div>
                  </div>
                  <div className="storage-mobile-actions">
                    <button
                      type="button"
                      className="button compact w-full justify-center"
                      onClick={() => {
                        setBucketFilter(b.bucket_id);
                        setFileCategory("bucket");
                        setSectionTab("files");
                      }}
                    >
                      <FolderOpen size={13} /> Open Bucket
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <div className="table-wrap hidden md:block">
              <table>
                <thead>
                  <tr>
                    <th>Bucket ID</th>
                    <th>Visibility</th>
                    <th>File Count</th>
                    <th>Total Size</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(dbBuckets.length ? dbBuckets : [
                    { bucket_id: "course-materials", public: false, file_count: 0, total_pretty: "0 bytes" },
                    { bucket_id: "assignment-files", public: false, file_count: 0, total_pretty: "0 bytes" },
                  ]).map((b) => (
                    <tr key={b.bucket_id}>
                      <td><span className="cred-id-pill">{b.bucket_id}</span></td>
                      <td><span className={`badge ${b.public ? "amber" : "blue"}`}>{b.public ? "Public" : "Private RLS"}</span></td>
                      <td><strong>{b.file_count}</strong></td>
                      <td>{b.total_pretty}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="button compact"
                          onClick={() => {
                            setBucketFilter(b.bucket_id);
                            setFileCategory("bucket");
                            setSectionTab("files");
                          }}
                        >
                          <FolderOpen size={13} /> Open Bucket
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* SECTION 2: INTERACTIVE DB RECORD EXPLORER (EVERY TABLE) */}
      {sectionTab === "explorer" && (
        <section className="card data-panel full-panel">
          <div className="panel-heading report-panel-header">
            <div>
              <h2>DB Record Browser — <code>public.{selectedTable}</code></h2>
              <p>Inspect and delete individual records stored in any table (up to 300 newest rows shown).</p>
            </div>
            <div className="heading-actions">
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  className="button danger"
                  disabled={busyDeleting}
                  onClick={() =>
                    setConfirmModal({
                      mode: "db_rows",
                      items: filteredExplorerRows.filter((r) => selectedKeys.has(r.key)),
                    })
                  }
                >
                  <Trash2 size={14} /> Delete Selected ({selectedKeys.size})
                </button>
              )}
              <button
                type="button"
                className="button"
                onClick={() => loadTableRecords(selectedTable)}
                disabled={loadingTable}
              >
                <RefreshCw size={14} className={loadingTable ? "spin-icon" : ""} /> Reload Table
              </button>
            </div>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-4">
            <select
              className="admin-filter-select w-full sm:w-auto lg:min-w-[240px]"
              style={{ fontWeight: 700 }}
              value={selectedTable}
              onChange={(e) => setSelectedTable(e.target.value)}
              aria-label="Select database table to inspect"
            >
              {TABLE_CONFIGS.map((t) => {
                const stat = dbTables.find((d) => d.table_name === t.name);
                return (
                  <option key={t.name} value={t.name}>
                    {t.label} ({t.name}) {stat ? `— ${stat.row_count} rows` : ""}
                  </option>
                );
              })}
            </select>

            <label className="admin-filter-search w-full lg:flex-1">
              <Search size={15} className="shrink-0" />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder={`Filter records in ${selectedTable}…`}
                aria-label="Search records in selected table"
              />
            </label>
          </div>

          {tableError && (
            <div className="form-error" style={{ marginBottom: "14px" }} role="alert">
              {tableError}
            </div>
          )}

          {/* Mobile Record Explorer Cards (< md) */}
          <div className="md:hidden">
            {loadingTable ? (
              <div className="py-8 text-center">
                <span className="loading-inline">
                  <span className="loading-spinner sm" aria-hidden="true" />
                  Loading records from <code>{selectedTable}</code>…
                </span>
              </div>
            ) : filteredExplorerRows.length === 0 ? (
              <div className="py-8 text-center text-sm opacity-75">
                No records found in <code>{selectedTable}</code>.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredExplorerRows.map(({ row, key, summary }) => {
                  const isProtected =
                    selectedTable === "profiles" && (row.role === "superuser" || row.role === "admin");
                  const checked = selectedKeys.has(key);
                  return (
                    <article key={`mob-exp-${key}`} className="storage-mobile-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <strong className="block text-sm font-semibold break-words">
                            {String(summary.primary || "Record").slice(0, 120)}
                          </strong>
                          <small className="block text-xs opacity-75 break-words mt-0.5">
                            {summary.secondary || "—"}
                          </small>
                        </div>
                        {!isProtected ? (
                          <button
                            type="button"
                            className="quiet-icon shrink-0"
                            onClick={() => toggleSelection(key)}
                            aria-label="Select row"
                          >
                            {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                          </button>
                        ) : (
                          <span className="badge blue shrink-0">Protected</span>
                        )}
                      </div>
                      {summary.timestamp && (
                        <small className="text-[11.5px] opacity-75">
                          {new Date(summary.timestamp).toLocaleString("en-IN")}
                        </small>
                      )}
                      <div className="storage-mobile-actions">
                        <button
                          type="button"
                          className="button compact flex-1 justify-center"
                          onClick={() => setInspectingRow({ table: selectedTable, row })}
                        >
                          <Code2 size={13} /> Inspect
                        </button>
                        {!isProtected && (
                          <button
                            type="button"
                            className="button compact danger flex-1 justify-center"
                            onClick={() =>
                              setConfirmModal({
                                mode: "db_rows",
                                items: [{ row, key, summary }],
                              })
                            }
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "36px" }}>
                    <button
                      type="button"
                      className="quiet-icon"
                      onClick={toggleAllExplorerSelection}
                      aria-label="Select all deletable records"
                    >
                      <CheckSquare size={16} />
                    </button>
                  </th>
                  <th>Record Summary</th>
                  <th>Timestamp</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingTable ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "32px" }}>
                      <span className="loading-inline">
                        <span className="loading-spinner sm" aria-hidden="true" />
                        Loading records from <code>{selectedTable}</code>…
                      </span>
                    </td>
                  </tr>
                ) : filteredExplorerRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "32px" }}>
                      No records found in <code>{selectedTable}</code>.
                    </td>
                  </tr>
                ) : (
                  filteredExplorerRows.map(({ row, key, summary }) => {
                    const isProtected =
                      selectedTable === "profiles" && (row.role === "superuser" || row.role === "admin");
                    const checked = selectedKeys.has(key);
                    return (
                      <tr key={key}>
                        <td>
                          {!isProtected && (
                            <button
                              type="button"
                              className="quiet-icon"
                              onClick={() => toggleSelection(key)}
                              aria-label="Select row"
                            >
                              {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                            </button>
                          )}
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <strong>{String(summary.primary || "Record").slice(0, 120)}</strong>
                            <small style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
                              {summary.secondary || "—"}
                            </small>
                          </div>
                        </td>
                        <td>
                          {summary.timestamp
                            ? new Date(summary.timestamp).toLocaleString("en-IN")
                            : "—"}
                        </td>
                        <td>
                          <div className="cred-row-actions">
                            <button
                              type="button"
                              className="button compact"
                              onClick={() => setInspectingRow({ table: selectedTable, row })}
                              title="Inspect full database row fields"
                            >
                              <Code2 size={13} /> Inspect
                            </button>
                            {!isProtected ? (
                              <button
                                type="button"
                                className="button compact danger"
                                onClick={() =>
                                  setConfirmModal({
                                    mode: "db_rows",
                                    items: [{ row, key, summary }],
                                  })
                                }
                              >
                                <Trash2 size={13} /> Delete
                              </button>
                            ) : (
                              <span className="badge blue">Protected</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 3: FILES & ATTACHMENTS */}
      {sectionTab === "files" && (
        <section className="card data-panel full-panel">
          <div className="panel-heading report-panel-header">
            <div>
              <h2>Uploaded Bucket Files, Materials &amp; Attachments</h2>
              <p>Inspect and remove binary files, PDFs, assignments, or Drive resources.</p>
            </div>
            <div className="heading-actions">
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  className="button danger"
                  disabled={busyDeleting}
                  onClick={() =>
                    setConfirmModal({
                      mode: "files",
                      items: filteredFileResources.filter((r) => selectedKeys.has(r.key)),
                    })
                  }
                >
                  <Trash2 size={14} /> Delete Selected ({selectedKeys.size})
                </button>
              )}
              {bucketFiles.length > 0 && (
                <button
                  type="button"
                  className="button danger-outline"
                  onClick={() => setConfirmModal({ mode: "purge_buckets" })}
                >
                  <AlertTriangle size={14} /> Purge All Bucket Files
                </button>
              )}
            </div>
          </div>

          <div className="cal-view-switcher flex flex-wrap w-full lg:w-auto mb-3.5" style={{ marginBottom: "14px" }}>
            <button
              type="button"
              className={`cal-view-btn flex-1 sm:flex-none justify-center ${fileCategory === "all" ? "active" : ""}`}
              onClick={() => setFileCategory("all")}
            >
              <Layers size={14} /> All ({allFileResources.length})
            </button>
            <button
              type="button"
              className={`cal-view-btn flex-1 sm:flex-none justify-center ${fileCategory === "bucket" ? "active" : ""}`}
              onClick={() => setFileCategory("bucket")}
            >
              <FolderOpen size={14} /> Bucket Files ({bucketFiles.length})
            </button>
            <button
              type="button"
              className={`cal-view-btn flex-1 sm:flex-none justify-center ${fileCategory === "material" ? "active" : ""}`}
              onClick={() => setFileCategory("material")}
            >
              <BookOpen size={14} /> Materials ({materials.length})
            </button>
            <button
              type="button"
              className={`cal-view-btn flex-1 sm:flex-none justify-center ${fileCategory === "submission" ? "active" : ""}`}
              onClick={() => setFileCategory("submission")}
            >
              <Upload size={14} /> Student Attachments ({allFileResources.filter((r) => r.kind === "submission").length})
            </button>
            <button
              type="button"
              className={`cal-view-btn flex-1 sm:flex-none justify-center ${fileCategory === "note" ? "active" : ""}`}
              onClick={() => setFileCategory("note")}
            >
              <FileText size={14} /> Notes &amp; Links ({allFileResources.filter((r) => r.kind === "note").length})
            </button>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-4">
            <label className="admin-filter-search w-full sm:col-span-2 lg:flex-1 lg:min-w-[220px]">
              <Search size={15} />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search file name, URL, course, or owner…"
              />
            </label>
            <select
              className="admin-filter-select"
              value={bucketFilter}
              onChange={(e) => setBucketFilter(e.target.value)}
            >
              <option value="all">All Buckets / Sources</option>
              <option value="course-materials">course-materials</option>
              <option value="assignment-files">assignment-files</option>
            </select>
          </div>

          {/* Mobile Files & Media Cards (< md) */}
          <div className="md:hidden">
            {filteredFileResources.length === 0 ? (
              <div className="py-8 text-center text-sm opacity-75">
                No files or media attachments match the filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredFileResources.map((item) => {
                  const checked = selectedKeys.has(item.key);
                  const canOpen = Boolean((item.bucket && item.path) || item.externalUrl);
                  return (
                    <article key={`mob-file-${item.key}`} className="storage-mobile-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className={`badge ${item.kind === "material" ? "green" : item.kind === "submission" ? "amber" : "blue"} mb-1.5`}>
                            {item.kindLabel}
                          </span>
                          <strong className="block text-sm font-semibold break-words">{item.title}</strong>
                          <small className="block text-xs opacity-75 break-all mt-0.5">{item.subtitle || "—"}</small>
                        </div>
                        <button type="button" className="quiet-icon shrink-0" onClick={() => toggleSelection(item.key)} aria-label="Select file">
                          {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs opacity-80">
                        <span>{item.courseName}</span>
                        <span>· {item.ownerName}</span>
                        <span className="report-duration-chip"><HardDrive size={12} /> {item.sizeLabel}</span>
                      </div>
                      <div className="storage-mobile-actions">
                        {canOpen && (
                          <button type="button" className="button compact flex-1 justify-center" onClick={() => handleOpenFile(item)}>
                            {item.externalUrl ? <ExternalLink size={13} /> : <Download size={13} />}
                            {item.externalUrl ? "Open" : "Download"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="button compact danger flex-1 justify-center"
                          onClick={() => setConfirmModal({ mode: "files", items: [item] })}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "36px" }}>
                    <button type="button" className="quiet-icon" onClick={toggleAllFileSelection}>
                      <CheckSquare size={16} />
                    </button>
                  </th>
                  <th>Resource</th>
                  <th>Type</th>
                  <th>Course &amp; Owner</th>
                  <th>Size</th>
                  <th>Added</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredFileResources.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "32px" }}>
                      No files or media attachments match the filter.
                    </td>
                  </tr>
                ) : (
                  filteredFileResources.map((item) => {
                    const checked = selectedKeys.has(item.key);
                    const canOpen = Boolean((item.bucket && item.path) || item.externalUrl);
                    return (
                      <tr key={item.key}>
                        <td>
                          <button type="button" className="quiet-icon" onClick={() => toggleSelection(item.key)}>
                            {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                          </button>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <strong>{item.title}</strong>
                            <small style={{ whiteSpace: "normal", wordBreak: "break-all" }}>{item.subtitle || "—"}</small>
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${item.kind === "material" ? "green" : item.kind === "submission" ? "amber" : "blue"}`}>
                            {item.kindLabel}
                          </span>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <span>{item.courseName}</span>
                            <small>{item.ownerName}</small>
                          </div>
                        </td>
                        <td><span className="report-duration-chip"><HardDrive size={12} /> {item.sizeLabel}</span></td>
                        <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-IN") : "—"}</td>
                        <td>
                          <div className="cred-row-actions">
                            {canOpen && (
                              <button type="button" className="button compact" onClick={() => handleOpenFile(item)}>
                                {item.externalUrl ? <ExternalLink size={13} /> : <Download size={13} />}
                                {item.externalUrl ? "Open" : "Download"}
                              </button>
                            )}
                            <button
                              type="button"
                              className="button compact danger"
                              onClick={() => setConfirmModal({ mode: "files", items: [item] })}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 4: DEDICATED STUDENT UPLOADED FILES */}
      {sectionTab === "student_uploads" && (
        <section className="card data-panel full-panel">
          <div className="panel-heading report-panel-header">
            <div>
              <h2>Student Uploaded Files (Separate Bucket)</h2>
              <p>
                Student assignment uploads stored in <code>assignment-files</code>. Files stay saved until an admin manually deletes them.
              </p>
            </div>
            <div className="heading-actions">
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  className="button danger"
                  disabled={busyDeleting}
                  onClick={() =>
                    setConfirmModal({
                      mode: "files",
                      items: filteredStudentUploads.filter((r) => selectedKeys.has(r.key)),
                    })
                  }
                >
                  <Trash2 size={14} /> Delete Selected ({selectedKeys.size})
                </button>
              )}
              {studentUploadedFiles.length > 0 && (
                <button
                  type="button"
                  className="button danger-outline"
                  disabled={busyDeleting}
                  onClick={() =>
                    setConfirmModal({
                      mode: "clear_student_uploads",
                      items: studentUploadedFiles,
                    })
                  }
                >
                  <Trash2 size={14} /> Clear All Student Uploads
                </button>
              )}
            </div>
          </div>

          <div className="admin-filter-bar grid grid-cols-1 lg:flex lg:items-center gap-2.5 mb-4">
            <label className="admin-filter-search w-full lg:flex-1">
              <Search size={15} />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search student name, email, assignment, or file name…"
              />
            </label>
          </div>

          {/* Mobile Student Uploads Cards (< md) */}
          <div className="md:hidden">
            {filteredStudentUploads.length === 0 ? (
              <div className="py-8 text-center text-sm opacity-75">
                No student uploaded files found.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredStudentUploads.map((item) => {
                  const checked = selectedKeys.has(item.key);
                  const canOpen = Boolean((item.bucket && item.path) || item.externalUrl);
                  return (
                    <article key={`mob-stu-up-${item.key}`} className="storage-mobile-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="badge amber mb-1.5">
                            {item.bucket || "Student Upload"}
                          </span>
                          <strong className="block text-sm font-semibold break-words">{item.fileName}</strong>
                          <small className="block text-xs opacity-75 break-words mt-0.5">
                            {item.title} · {item.courseName}
                          </small>
                          <small className="block text-xs opacity-75 break-all mt-0.5">
                            {item.studentName}{item.studentEmail ? ` (${item.studentEmail})` : ""}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="quiet-icon shrink-0"
                          onClick={() => toggleSelection(item.key)}
                          aria-label="Select student upload"
                        >
                          {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs opacity-80">
                        <span className="report-duration-chip"><HardDrive size={12} /> {item.sizeLabel}</span>
                        <span>
                          {item.createdAt ? new Date(item.createdAt).toLocaleString("en-IN") : "—"}
                        </span>
                      </div>
                      <div className="storage-mobile-actions">
                        {canOpen && (
                          <button type="button" className="button compact flex-1 justify-center" onClick={() => handleOpenFile(item)}>
                            {item.externalUrl && !item.isDataUri ? <ExternalLink size={13} /> : <Download size={13} />}
                            {item.externalUrl && !item.isDataUri ? "Open" : "Download"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="button compact danger flex-1 justify-center"
                          onClick={() => setConfirmModal({ mode: "files", items: [item] })}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "36px" }}>
                    <button type="button" className="quiet-icon" onClick={toggleAllStudentUploadsSelection} aria-label="Select all student uploads">
                      <CheckSquare size={16} />
                    </button>
                  </th>
                  <th>File &amp; Assignment</th>
                  <th>Student</th>
                  <th>Bucket</th>
                  <th>Size</th>
                  <th>Submitted</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudentUploads.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "32px" }}>
                      No student uploaded files found.
                    </td>
                  </tr>
                ) : (
                  filteredStudentUploads.map((item) => {
                    const checked = selectedKeys.has(item.key);
                    const canOpen = Boolean((item.bucket && item.path) || item.externalUrl);
                    return (
                      <tr key={item.key}>
                        <td>
                          <button type="button" className="quiet-icon" onClick={() => toggleSelection(item.key)} aria-label="Select student upload">
                            {checked ? <CheckSquare size={16} /> : <Square size={16} />}
                          </button>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <strong>{item.fileName}</strong>
                            <small>{item.title} · {item.courseName}</small>
                          </div>
                        </td>
                        <td>
                          <div className="cred-student-cell">
                            <strong>{item.studentName}</strong>
                            {item.studentEmail && <small>{item.studentEmail}</small>}
                          </div>
                        </td>
                        <td>
                          <span className="badge amber">{item.bucket || "inline"}</span>
                        </td>
                        <td>
                          <span className="report-duration-chip"><HardDrive size={12} /> {item.sizeLabel}</span>
                        </td>
                        <td>
                          {item.createdAt ? new Date(item.createdAt).toLocaleString("en-IN") : "—"}
                        </td>
                        <td>
                          <div className="cred-row-actions">
                            {canOpen && (
                              <button type="button" className="button compact" onClick={() => handleOpenFile(item)}>
                                {item.externalUrl && !item.isDataUri ? <ExternalLink size={13} /> : <Download size={13} />}
                                {item.externalUrl && !item.isDataUri ? "Open" : "Download"}
                              </button>
                            )}
                            <button
                              type="button"
                              className="button compact danger"
                              onClick={() => setConfirmModal({ mode: "files", items: [item] })}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Inspect Full DB Row Modal */}
      {inspectingRow && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectingRow(null);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "620px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px" }}>
                  <Code2 size={18} />
                </span>
                <div>
                  <h2>Record Details</h2>
                  <p>Table: <code>public.{inspectingRow.table}</code></p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => setInspectingRow(null)}>
                <X size={18} />
              </button>
            </div>
            <pre className="storage-json-pre">{JSON.stringify(sanitizeRowForInspect(inspectingRow.row), null, 2)}</pre>
            <div className="form-actions" style={{ marginTop: "14px" }}>
              <button type="button" className="button primary" onClick={() => setInspectingRow(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmModal && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 80 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyDeleting) setConfirmModal(null);
          }}
        >
          <div
            className="modal bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 shadow-2xl rounded-2xl"
            role="dialog"
            aria-modal="true"
            style={{
              maxWidth:
                confirmModal.mode === "clear_student_uploads" || confirmModal.mode === "files"
                  ? "620px"
                  : "480px",
              width: "95%",
            }}
          >
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  className="portal-item-icon"
                  style={{ width: "38px", height: "38px", background: "#fee2e2", color: "#dc2626" }}
                >
                  <Trash2 size={18} />
                </span>
                <div>
                  <h2>
                    {confirmModal.mode === "clear_table"
                      ? `Clear ${confirmModal.tableName}?`
                      : confirmModal.mode === "purge_buckets"
                      ? "Purge All Bucket Files?"
                      : confirmModal.mode === "clear_student_uploads"
                      ? `Delete All ${confirmModal.items?.length || 0} Student Upload(s)?`
                      : `Delete ${confirmModal.items?.length || 1} Item(s)?`}
                  </h2>
                  <p>
                    {confirmModal.mode === "clear_table"
                      ? `Deletes all ${confirmModal.rowCount} row(s) from public.${confirmModal.tableName}.`
                      : confirmModal.mode === "purge_buckets"
                      ? "Removes all uploaded files from course-materials & assignment-files storage buckets."
                      : confirmModal.mode === "clear_student_uploads"
                      ? "Manually removes all student uploaded assignment files from storage and clears their submission file paths. Course materials are not affected."
                      : "This action permanently deletes the selected item(s) from Supabase."}
                  </p>
                </div>
              </div>
              <button type="button" className="quiet-icon" onClick={() => !busyDeleting && setConfirmModal(null)}>
                <X size={18} />
              </button>
            </div>

            {(confirmModal.mode === "clear_student_uploads" || confirmModal.mode === "files") &&
              Array.isArray(confirmModal.items) &&
              confirmModal.items.length > 0 && (
                <div className="my-3 max-h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700/80 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-xs">
                  {confirmModal.items.map((item, idx) => (
                    <div key={item.key || item.id || idx} className="px-3.5 py-2.5 flex items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-slate-900 dark:text-slate-100 break-all">
                          {item.name || item.title || item.path || "File"}
                        </div>
                        {item.bucket && item.path && (
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                            {item.bucket}/{item.path}
                          </div>
                        )}
                        {item.studentName && (
                          <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                            Student: {item.studentName}
                          </div>
                        )}
                      </div>
                      <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                        {item.sizePretty || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}

            <div className="form-actions">
              <button type="button" className="button" onClick={() => setConfirmModal(null)} disabled={busyDeleting}>
                Cancel
              </button>
              <button type="button" className="button danger" onClick={handleConfirmAction} disabled={busyDeleting}>
                <Trash2 size={14} /> {busyDeleting ? "Deleting…" : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
