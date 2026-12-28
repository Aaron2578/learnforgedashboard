import React, { useState, useEffect, useMemo, useCallback, useId } from "react";
import {
  HardDrive,
  Plus,
  Search,
  FileText,
  Upload,
  Link2,
  Lock,
  Unlock,
  Check,
  X,
  Trash2,
  Clock,
  Shield,
  Eye,
  Download,
  AlertCircle,
  ExternalLink,
  BookOpen,
  Filter,
  CheckCircle2,
  Pencil,
  Users,
  GraduationCap,
  Copy,
  ShieldCheck,
  Award,
} from "lucide-react";
import SecureDocumentViewer from "../components/SecureDocumentViewer";
import SubmissionEvaluationModal from "../components/SubmissionEvaluationModal";
import EditMaterialModal from "../components/EditMaterialModal";
import AssignMaterialModal from "../components/AssignMaterialModal";
import { deleteStorageAttachment, getDriveDocTypeLabel, getDriveDownloadExportUrl, getSubmissionFileName, resolveStorageSignedUrl, triggerDocumentDownload } from "../lib/driveUtils.js";
import { matchesStudentQuery } from "../lib/exportUtils.js";
import { cleanAllFileStorage } from "../lib/storageCleanup.js";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const DOWNLOAD_REQUEST_RETENTION_DAYS = 30;
const DOWNLOAD_REQUEST_RETENTION_MS = DOWNLOAD_REQUEST_RETENTION_DAYS * 24 * 60 * 60 * 1000;

function isExpiredApprovedDownloadRequest(req, nowMs = Date.now()) {
  if (!req || req.status !== "approved" || req.request_hidden) return false;
  const acceptedAt = req.reviewed_at || req.requested_at;
  if (!acceptedAt) return false;
  const ts = new Date(acceptedAt).getTime();
  return Number.isFinite(ts) && nowMs - ts >= DOWNLOAD_REQUEST_RETENTION_MS;
}

export default function AdminDriveView({ supabase, user, query = "", onToast = () => {} }) {
  const [activeTab, setActiveTab] = useState("materials"); // 'materials' | 'student_uploads' | 'requests'
  const [materials, setMaterials] = useState([]);
  const [studentUploads, setStudentUploads] = useState([]);
  const [assignmentsList, setAssignmentsList] = useState([]);
  const [courses, setCourses] = useState([]);
  const [downloadRequests, setDownloadRequests] = useState([]);
  const [students, setStudents] = useState({});
  const [enrollments, setEnrollments] = useState([]);
  const [materialRecipients, setMaterialRecipients] = useState([]);
  const [studentNotes, setStudentNotes] = useState([]);
  const [studentsList, setStudentsList] = useState([]);
  const [formSelectedStudentIds, setFormSelectedStudentIds] = useState([]);
  const [formStudentSearch, setFormStudentSearch] = useState("");
  const [recipientOption, setRecipientOption] = useState("all_enrolled");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useSavingOverlay(busy, "Saving drive files & settings…");
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [assigningMaterial, setAssigningMaterial] = useState(null);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState("all");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("all");
  const [requestFilter, setRequestFilter] = useState("all"); // 'all' | 'pending' | 'approved' | 'revoked'

  // Secure viewer state
  const [viewingMaterial, setViewingMaterial] = useState(null);
  const [evaluatingSubmission, setEvaluatingSubmission] = useState(null);

  // New Material Form
  const [formSource, setFormSource] = useState("upload"); // 'upload' | 'drive'
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("Class Notes");
  const [formCourseId, setFormCourseId] = useState("");
  const [formDriveUrl, setFormDriveUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [grantDownloadsOnAssign, setGrantDownloadsOnAssign] = useState(false);

  useEffect(() => {
    loadData(true);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel("admin-drive-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "download_requests" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "course_materials" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "material_recipients" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "student_notes" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "course_enrollments" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_submissions" }, () => loadData(false))
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  async function loadData(forceLoading = false) {
    if (forceLoading || (!materials.length && !downloadRequests.length)) {
      setLoading(true);
    }
    setError("");

    try {
      const [materialsRes, coursesRes, requestsRes, profilesRes, enrollmentsRes, materialRecipientsRes, studentNotesRes, studentUploadsRes, assignmentsRes] = await Promise.all([
        supabase
          .from("course_materials")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("courses")
          .select("id, name, code, department")
          .order("code"),
        supabase
          .from("download_requests")
          .select("*")
          .order("requested_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("id, full_name, email, role, is_approved, timing")
          .order("full_name"),
        supabase
          .from("course_enrollments")
          .select("course_id, student_id")
          .then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from("material_recipients")
          .select("material_id, student_id")
          .then((r) => r.error ? { data: [] } : r),
        supabase
          .from("student_notes")
          .select("id, student_id, course_id, title, body, material_id, drive_url")
          .then(async (r) => {
            if (r.error && (r.error.message?.includes("drive_url") || r.error.message?.includes("material_id") || r.error.code === "PGRST204" || r.error.code === "42703")) {
              const fb = await supabase.from("student_notes").select("id, student_id, course_id, title, body");
              return fb.error ? { data: [] } : fb;
            }
            return r.error ? { data: [] } : r;
          }),
        supabase
          .from("assignment_submissions")
          .select("id, assignment_id, student_id, file_path, submission_type, submission_link, submitted_at, grade, feedback, graded_at, status, answer_text")
          .not("file_path", "is", null)
          .order("submitted_at", { ascending: false })
          .then(async (r) => {
            if (r.error) {
              const fb = await supabase
                .from("assignment_submissions")
                .select("id, assignment_id, student_id, file_path, submitted_at, grade, feedback, graded_at, answer_text")
                .not("file_path", "is", null)
                .order("submitted_at", { ascending: false });
              return fb.error ? { data: [] } : fb;
            }
            return r;
          }),
        supabase
          .from("assignments")
          .select("id, title, course_id, total_marks, description, due_at")
          .then(async (r) => {
            if (r.error) {
              const fb = await supabase.from("assignments").select("id, title, course_id, description, due_at");
              return fb.error ? { data: [] } : fb;
            }
            return r;
          }),
      ]);

      if (materialsRes.error) throw materialsRes.error;
      if (coursesRes.error) throw coursesRes.error;
      if (requestsRes.error) throw requestsRes.error;
      if (profilesRes.error) throw profilesRes.error;

      const rawRequests = requestsRes.data || [];
      const expiredApprovedRequests = rawRequests.filter((r) => isExpiredApprovedDownloadRequest(r));
      let activeRequests = rawRequests;

      if (expiredApprovedRequests.length > 0) {
        const expiredIds = expiredApprovedRequests.map((r) => r.id).filter(Boolean);
        const expiredIdSet = new Set(expiredIds);
        const nowIso = new Date().toISOString();
        activeRequests = rawRequests.map((r) =>
          expiredIdSet.has(r.id) ? { ...r, request_hidden: true, reason: "", archived_at: nowIso } : r
        );
        if (expiredIds.length > 0) {
          try {
            const { error: cleanupErr } = await supabase
              .from("download_requests")
              .update({
                request_hidden: true,
                reason: "",
                archived_at: nowIso,
              })
              .in("id", expiredIds);
            if (!cleanupErr) {
              onToast(
                `Cleared ${expiredIds.length} accepted request message${expiredIds.length === 1 ? "" : "s"} older than ${DOWNLOAD_REQUEST_RETENTION_DAYS} days (download permissions preserved).`
              );
            } else {
              console.warn("Expired download request auto-cleanup warning:", cleanupErr.message);
            }
          } catch (cleanupEx) {
            console.warn("Expired download request auto-cleanup exception:", cleanupEx);
          }
        }
      }

      setMaterials(materialsRes.data || []);
      setCourses(coursesRes.data || []);
      setDownloadRequests(activeRequests);
      setStudents(
        Object.fromEntries((profilesRes.data || []).map((p) => [p.id, p]))
      );
      const approvedStudents = (profilesRes.data || []).filter((p) => p.role === "student" && p.is_approved !== false);
      setStudentsList(approvedStudents);
      setEnrollments(enrollmentsRes?.data || []);
      setMaterialRecipients(materialRecipientsRes?.data || []);
      setStudentNotes(studentNotesRes?.data || []);
      setStudentUploads(studentUploadsRes?.data || []);
      setAssignmentsList(assignmentsRes?.data || []);
    } catch (err) {
      console.error("Error loading drive materials:", err);
      setError(err.message || "Could not load drive files.");
    } finally {
      setLoading(false);
    }
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Failed to read file into memory."));
      reader.readAsDataURL(file);
    });
  }

  async function uploadFileToSupabase(file) {
    const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const path = `materials/${Date.now()}_${cleanName}`;
    const contentType = file.type || "application/pdf";

    // 1. Try uploading to 'course-materials' bucket
    try {
      const { error: err1 } = await supabase.storage
        .from("course-materials")
        .upload(path, file, { contentType, upsert: false });
      if (!err1) {
        return { path: `course-materials:${path}`, size: file.size, type: contentType, name: file.name };
      }
      console.warn("Storage upload to 'course-materials' failed, trying fallback:", err1.message);
    } catch (e) {
      console.warn("course-materials bucket error:", e);
    }

    // 2. Try uploading to 'assignment-files' bucket
    try {
      const { error: err2 } = await supabase.storage
        .from("assignment-files")
        .upload(path, file, { contentType, upsert: false });
      if (!err2) {
        return { path: `assignment-files:${path}`, size: file.size, type: contentType, name: file.name };
      }
      console.warn("Storage upload to 'assignment-files' failed:", err2.message);
    } catch (e) {
      console.warn("assignment-files bucket error:", e);
    }

    // 3. Fallback: If file <= 12MB, store directly as Base64 Data URL so upload never fails
    if (file.size <= 12 * 1024 * 1024) {
      const dataUrl = await readFileAsDataURL(file);
      return { path: dataUrl, size: file.size, type: contentType, name: file.name };
    }

    throw new Error("File could not be uploaded to cloud storage. Please ensure the 'course-materials' storage bucket is enabled or use a Google Drive link.");
  }

  async function resolveMaterialUrl(filePath) {
    return resolveStorageSignedUrl(supabase, filePath, "", "course-materials");
  }

  async function handleCreateMaterial(e) {
    e.preventDefault();
    if (!formTitle.trim()) {
      setError("Please enter a title for the material.");
      return;
    }

    setBusy(true);
    setError("");
    const shouldGrantDownloadsOnAssign = grantDownloadsOnAssign;

    try {
      let uploadedFilePath = null;
      let originalFileName = null;
      let fileSize = 0;
      let fileType = "application/pdf";
      let cleanDriveUrl = null;

      if (formSource === "upload") {
        if (!selectedFile) {
          setError("Please select a file to upload.");
          setBusy(false);
          return;
        }

        const uploaded = await uploadFileToSupabase(selectedFile);
        uploadedFilePath = uploaded.path;
        originalFileName = uploaded.name;
        fileSize = uploaded.size;
        fileType = uploaded.type;
      } else {
        let rawUrl = formDriveUrl.trim();
        if (!rawUrl) {
          setError("Please provide a Google Drive or document link.");
          setBusy(false);
          return;
        }

        // Auto-fix URL if missing protocol
        if (!/^https?:\/\//i.test(rawUrl)) {
          rawUrl = `https://${rawUrl}`;
        }

        try {
          new URL(rawUrl);
        } catch {
          setError("Please provide a valid web link or Google Drive URL.");
          setBusy(false);
          return;
        }

        cleanDriveUrl = rawUrl;
      }

      const { data: insertedMat, error: insertError } = await supabase.from("course_materials").insert({
        title: formTitle.trim(),
        description: formDescription.trim(),
        category: formCategory,
        course_id: formCourseId || null,
        file_path: uploadedFilePath,
        file_name: originalFileName,
        file_size: fileSize,
        file_type: fileType,
        drive_url: cleanDriveUrl,
        created_by: user?.id || null,
      }).select().single();

      if (insertError) throw insertError;

      const courseObj = courses.find((c) => c.id === formCourseId);
      const subjectLabel = courseObj ? `${courseObj.code}` : "Campus-wide";

      onToast(`"${formTitle.trim()}" uploaded once for ${subjectLabel}! You can now assign it to students separately.`);
      setShowAddModal(false);
      resetForm();
      await loadData();

      // Immediately open student assignment modal so admin can pick students one by one
      if (insertedMat) {
        setAssigningMaterial({
          ...insertedMat,
          grantDownloadsOnAssign: shouldGrantDownloadsOnAssign,
        });
      }
    } catch (err) {
      console.error("Failed to add material:", err);
      setError(err.message || "Failed to add material.");
    } finally {
      setBusy(false);
    }
  }

  const getAssignedStudentsForMaterial = useCallback((mat) => {
    if (!mat?.id) return [];
    const studentIdSet = new Set();
    const cleanTitle = (mat.title || "").trim().toLowerCase();
    const cleanDrive = (mat.drive_url || "").trim().toLowerCase();

    // 1. From materialRecipients table
    for (const mr of (materialRecipients || [])) {
      if (mr?.material_id === mat.id && mr?.student_id) {
        studentIdSet.add(mr.student_id);
      }
    }

    // 2. From studentNotes table
    for (const sn of (studentNotes || [])) {
      if (!sn?.student_id) continue;
      const snTitle = (sn.title || "").trim().toLowerCase();
      const snDrive = (sn.drive_url || "").trim().toLowerCase();
      const snBody = (sn.body || "").toLowerCase();

      const matchesMaterialId = sn.material_id && sn.material_id === mat.id;
      const matchesTitle = cleanTitle && snTitle === cleanTitle;
      const matchesDriveUrl = cleanDrive && (snDrive === cleanDrive || snBody.includes(cleanDrive));

      if (matchesMaterialId || matchesTitle || matchesDriveUrl) {
        studentIdSet.add(sn.student_id);
      }
    }

    return Array.from(studentIdSet)
      .map((sid) => students[sid])
      .filter(Boolean);
  }, [materialRecipients, studentNotes, students]);

  async function handleAssignStudent(material, studentId) {
    try {
      // 1. Optimistically update local state immediately so UI updates with 0 lag
      setMaterialRecipients((prev) => [
        ...prev.filter((mr) => !(mr.material_id === material.id && mr.student_id === studentId)),
        { material_id: material.id, student_id: studentId },
      ]);
      setStudentNotes((prev) => [
        ...prev.filter((sn) => !(sn.material_id === material.id && sn.student_id === studentId)),
        {
          id: `temp-${Date.now()}`,
          student_id: studentId,
          course_id: material.course_id || null,
          title: material.title,
          material_id: material.id,
          drive_url: material.drive_url || null,
        },
      ]);

      // 2. Insert into material_recipients (safely, won't break if table doesn't exist)
      try {
        await supabase.from("material_recipients").upsert(
          { material_id: material.id, student_id: studentId },
          { onConflict: "material_id,student_id" }
        );
      } catch (mrErr) {
        console.warn("material_recipients upsert note:", mrErr);
      }

      // 3. Always mirror to student_notes so student sees it in their portal
      try {
        const bodyWithDrive = material.drive_url
          ? `${material.description || ""}\n\nDrive Link: ${material.drive_url}`.trim()
          : (material.description || `Course study material: ${material.title}`);

        let { error: insertErr } = await supabase.from("student_notes").insert({
          student_id: studentId,
          course_id: material.course_id || null,
          title: material.title,
          body: bodyWithDrive,
          drive_url: material.drive_url || null,
          material_id: material.id,
          created_by: user?.id || null,
        });

        if (insertErr) {
          const { error: fallbackInsertErr } = await supabase.from("student_notes").insert({
            student_id: studentId,
            course_id: material.course_id || null,
            title: material.title,
            body: bodyWithDrive,
            created_by: user?.id || null,
          });
          if (fallbackInsertErr) throw fallbackInsertErr;
        }
      } catch (snErr) {
        throw new Error(`Could not assign note to student: ${snErr.message}`);
      }

      if (material.grantDownloadsOnAssign) {
        const now = new Date().toISOString();
        const adminNotes = "Download access granted by administrator during note import.";
        const { data: existingRequest, error: existingRequestError } = await supabase
          .from("download_requests")
          .select("id")
          .eq("student_id", studentId)
          .eq("material_id", material.id)
          .maybeSingle();
        if (existingRequestError) throw existingRequestError;

        const requestData = {
          status: "approved",
          reason: "Download access granted by administrator.",
          admin_notes: adminNotes,
          reviewed_by: user?.id || null,
          reviewed_at: now,
        };
        const { data: approvedRequest, error: approvalError } = existingRequest
          ? await supabase
              .from("download_requests")
              .update(requestData)
              .eq("id", existingRequest.id)
              .select()
              .single()
          : await supabase
              .from("download_requests")
              .insert({
                ...requestData,
                student_id: studentId,
                material_id: material.id,
              })
              .select()
              .single();
        if (approvalError) throw approvalError;
        setDownloadRequests((prev) => [
          approvedRequest,
          ...prev.filter((request) => request.id !== approvedRequest.id),
        ]);
      }

      const studentName = students[studentId]?.full_name || students[studentId]?.email || "Student";
      onToast(
        material.grantDownloadsOnAssign
          ? `✓ "${material.title}" assigned to ${studentName}; download access granted.`
          : `✓ Assigned: Access to "${material.title}" granted to ${studentName}!`
      );
      await loadData(false);
    } catch (err) {
      console.error("Assign error:", err);
      setError(`Could not assign material: ${err.message}`);
    }
  }

  async function handleRevokeStudent(material, studentId) {
    try {
      // 1. Optimistically update local state immediately
      setMaterialRecipients((prev) =>
        prev.filter((mr) => !(mr.material_id === material.id && mr.student_id === studentId))
      );
      setStudentNotes((prev) =>
        prev.filter(
          (sn) =>
            !(
              sn.student_id === studentId &&
              (sn.material_id === material.id ||
                sn.title?.trim().toLowerCase() === material.title?.trim().toLowerCase())
            )
        )
      );

      // 2. Delete from material_recipients
      try {
        await supabase
          .from("material_recipients")
          .delete()
          .eq("material_id", material.id)
          .eq("student_id", studentId);
      } catch (mrErr) {
        console.warn("material_recipients delete note:", mrErr);
      }

      // 3. Delete from student_notes by material_id and by title
      try {
        await supabase
          .from("student_notes")
          .delete()
          .eq("student_id", studentId)
          .eq("material_id", material.id);
      } catch (snErr) {
        console.warn("student_notes delete note:", snErr);
      }

      try {
        await supabase
          .from("student_notes")
          .delete()
          .eq("student_id", studentId)
          .eq("title", material.title);
      } catch (snErr2) {
        console.warn("student_notes delete by title note:", snErr2);
      }

      const studentName = students[studentId]?.full_name || students[studentId]?.email || "Student";
      onToast(`Access revoked from ${studentName}.`);
      await loadData(false);
    } catch (err) {
      console.error("Revoke error:", err);
      setError(`Could not revoke material: ${err.message}`);
    }
  }

  function resetForm() {
    setFormTitle("");
    setFormDescription("");
    setFormCategory("Class Notes");
    setFormCourseId("");
    setFormDriveUrl("");
    setSelectedFile(null);
    setGrantDownloadsOnAssign(false);
    setFormSource("upload");
    setFormSelectedStudentIds([]);
    setFormStudentSearch("");
    setRecipientOption("all_enrolled");
  }

  async function handleDeleteMaterial(material) {
    if (!window.confirm(`Delete “${material.title}”? This will remove student access and cannot be undone.`)) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      if (material.file_path && !material.file_path.startsWith("data:")) {
        let bucket = "course-materials";
        let cleanPath = material.file_path;
        if (material.file_path.startsWith("course-materials:")) {
          cleanPath = material.file_path.replace("course-materials:", "");
        } else if (material.file_path.startsWith("assignment-files:")) {
          bucket = "assignment-files";
          cleanPath = material.file_path.replace("assignment-files:", "");
        }
        await supabase.storage.from(bucket).remove([cleanPath]);
      }

      const { error: deleteError } = await supabase
        .from("course_materials")
        .delete()
        .eq("id", material.id);

      if (deleteError) throw deleteError;

      onToast("Material deleted.");
      await loadData();
    } catch (err) {
      console.error("Delete error:", err);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCleanFileStorage() {
    if (!window.confirm("Are you sure you want to clear and purge all attached files from database storage? This will delete stored files from cloud storage and reset attached file paths to 0 bytes.")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await cleanAllFileStorage(supabase);
      onToast("Database file storage cleaned successfully! File attached storage is now 0 bytes.");
      await loadData();
    } catch (err) {
      setError("Failed to clean file storage: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStudentUpload(submission) {
    if (!submission?.file_path) return;
    if (!window.confirm("Manually delete this student's uploaded file? The file will be permanently removed from cloud storage.")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      try {
        await deleteStorageAttachment(supabase, submission.file_path, "assignment-files");
      } catch (stErr) {
        console.warn("Storage removal warning:", stErr);
      }
      const { error: dbErr } = await supabase
        .from("assignment_submissions")
        .update({ file_path: null })
        .eq("id", submission.id);

      if (dbErr) throw dbErr;
      onToast("Student uploaded file deleted manually.");
      await loadData(false);
    } catch (err) {
      setError("Could not delete student file: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function updateMaterial(materialId, data) {
    setBusy(true);
    setError("");
    try {
      let cleanDriveUrl = data.driveUrl?.trim() || null;
      if (cleanDriveUrl && !/^https?:\/\//i.test(cleanDriveUrl)) {
        cleanDriveUrl = `https://${cleanDriveUrl}`;
      }

      let updatePayload = {
        title: data.title.trim(),
        description: data.description.trim(),
        category: data.category,
        course_id: data.courseId || null,
        drive_url: cleanDriveUrl,
      };

      if (data.replacementFile) {
        const uploaded = await uploadFileToSupabase(data.replacementFile);
        updatePayload.file_path = uploaded.path;
        updatePayload.file_name = uploaded.name;
        updatePayload.file_size = uploaded.size;
        updatePayload.file_type = uploaded.type;
      }

      const { error: updateError } = await supabase
        .from("course_materials")
        .update(updatePayload)
        .eq("id", materialId);

      if (updateError) throw updateError;

      onToast(`Material “${data.title}” updated successfully.`);
      setEditingMaterial(null);
      await loadData();
    } catch (err) {
      setError(`Could not update material: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewRequest(requestId, newStatus, studentName) {
    setBusy(true);
    setError("");

    // Find the request record before updating
    const targetReq = (downloadRequests || []).find((r) => r.id === requestId);

    // Optimistically update the local state for instant responsiveness
    setDownloadRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: newStatus,
              reviewed_at: new Date().toISOString(),
              reviewed_by: user?.id,
              admin_notes: `Status set to ${newStatus} by admin on ${new Date().toLocaleDateString()}`,
            }
          : r
      )
    );

    try {
      let persistedRow = null;
      try {
        const { data: rpcRow, error: reviewError } = await supabase.rpc("review_download_request", {
          p_request_id: requestId,
          p_status: newStatus,
          p_notes: `Status set to ${newStatus} by admin on ${new Date().toLocaleDateString()}`,
        });
        if (!reviewError && rpcRow) {
          persistedRow = Array.isArray(rpcRow) ? rpcRow[0] : rpcRow;
        } else if (reviewError) {
          console.warn("review_download_request RPC error, attempting direct table update:", reviewError.message);
        }
      } catch (rpcErr) {
        console.warn("review_download_request RPC exception, attempting direct table update:", rpcErr.message);
      }

      // If RPC failed or returned nothing, fall back to direct table update and verify a row actually updated
      if (!persistedRow) {
        const { data: updatedRow, error: updateError } = await supabase
          .from("download_requests")
          .update({
            status: newStatus,
            reviewed_at: new Date().toISOString(),
            reviewed_by: user?.id,
            admin_notes: `Status set to ${newStatus} by admin on ${new Date().toLocaleDateString()}`,
          })
          .eq("id", requestId)
          .select()
          .maybeSingle();

        if (updateError) throw updateError;
        if (!updatedRow) {
          throw new Error("Could not update download request in database (0 rows affected). Check staff permissions or run migration 20261205000004_fix_download_requests_sync_and_realtime.sql.");
        }
        persistedRow = updatedRow;
      }

      if (persistedRow) {
        setDownloadRequests((prev) =>
          prev.map((r) => (r.id === requestId ? { ...r, ...persistedRow } : r))
        );
      }

      // Send a notification to the student so their portal receives an alert and instant realtime wakeup
      if (targetReq?.student_id) {
        const material = materials.find((m) => m.id === targetReq.material_id);
        const linkedNote = targetReq.note_id ? studentNotes.find((n) => n.id === targetReq.note_id) : null;
        const matTitle = material?.title || linkedNote?.title || "Course Material";
        try {
          await supabase.from("student_notifications").insert({
            student_id: targetReq.student_id,
            title:
              newStatus === "approved"
                ? "Download Access Approved"
                : newStatus === "revoked"
                ? "Download Access Revoked"
                : "Download Request Declined",
            body:
              newStatus === "approved"
                ? `Your download request for “${matTitle}” has been approved! You can now download it directly from your Notes or Drive & Files.`
                : `Your download request for “${matTitle}” was ${newStatus}.`,
          });
        } catch (notifErr) {
          console.warn("Notification insert warning:", notifErr);
        }
      }

      const actionLabel =
        newStatus === "approved"
          ? `Download approved for ${studentName}.`
          : newStatus === "revoked"
          ? `Download access revoked for ${studentName}.`
          : `Request declined.`;

      onToast(actionLabel);
      await loadData();
    } catch (err) {
      console.error("Review request error:", err);
      setError(`Could not update request: ${err.message}`);
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDownloadRequest(req, studentLabel = "this student", materialLabel = "this file") {
    if (!req?.id) return;
    const isApproved = req.status === "approved";
    const promptMsg = isApproved
      ? `Delete the download request message from ${studentLabel} for "${materialLabel}"? Permitted note/file download access will remain active.`
      : `Delete the download request from ${studentLabel} for "${materialLabel}"? This will permanently remove the record.`;
    if (!window.confirm(promptMsg)) {
      return;
    }

    setBusy(true);
    setError("");

    const previousRequests = downloadRequests;
    const nowIso = new Date().toISOString();
    setDownloadRequests((prev) =>
      isApproved
        ? prev.map((r) => (r.id === req.id ? { ...r, request_hidden: true, reason: "", archived_at: nowIso } : r))
        : prev.filter((r) => r.id !== req.id)
    );

    try {
      const { error: rpcErr } = await supabase.rpc("delete_download_request_message", {
        p_request_id: req.id,
      });

      if (rpcErr) {
        if (isApproved) {
          const { error: archiveErr } = await supabase
            .from("download_requests")
            .update({
              request_hidden: true,
              reason: "",
              archived_at: nowIso,
            })
            .eq("id", req.id);
          if (archiveErr) throw archiveErr;
        } else {
          const { error: deleteErr } = await supabase
            .from("download_requests")
            .delete()
            .eq("id", req.id);
          if (deleteErr) throw deleteErr;
        }
      }

      onToast(
        isApproved
          ? "Download request message deleted. Permitted download access remains active."
          : "Download request deleted."
      );
    } catch (err) {
      console.error("Delete download request error:", err);
      setDownloadRequests(previousRequests);
      setError(`Could not delete download request: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenViewer(material) {
    try {
      let previewUrl = material.drive_url || "";
      let downloadUrl = material.drive_url ? (getDriveDownloadExportUrl(material.drive_url) || material.drive_url) : "";

      if (material.file_path) {
        const resolved = await resolveMaterialUrl(material.file_path);
        if (resolved) {
          previewUrl = resolved;
          downloadUrl = resolved;
        }
      }

      if (!previewUrl && !material.description) {
        throw new Error(
          material.file_path
            ? "The uploaded file could not be found in cloud storage (it may have been cleared). Click Edit to re-upload it or attach a Google Drive link."
            : "No preview URL could be generated for this material."
        );
      }

      setViewingMaterial({
        title: material.title,
        subtitle: material.category + (material.course_id ? ` · ${courses.find((c) => c.id === material.course_id)?.code || ""}` : " · Campus-wide"),
        url: previewUrl,
        directDownloadUrl: downloadUrl,
        filePath: material.file_path || "",
        fileName: material.file_name || material.file_path || material.title || "",
        fileType: material.file_type || "",
        bodyText: material.description || "",
      });
    } catch (err) {
      setError(`Could not open file preview: ${err.message}`);
    }
  }

  // Filtered materials
  const term = query.trim().toLowerCase();
  const filteredMaterials = materials.filter((m) => {
    if (selectedCategoryFilter !== "all" && m.category !== selectedCategoryFilter) {
      return false;
    }
    if (!term) return true;
    const course = courses.find((c) => c.id === m.course_id);
    return (
      m.title.toLowerCase().includes(term) ||
      m.description?.toLowerCase().includes(term) ||
      m.category.toLowerCase().includes(term) ||
      course?.name.toLowerCase().includes(term) ||
      course?.code.toLowerCase().includes(term)
    );
  });

  // Filtered requests (hidden/deleted approved messages stay hidden while download access remains active)
  const visibleRequests = downloadRequests.filter((r) => !r.request_hidden);
  const pendingRequestsCount = visibleRequests.filter((r) => r.status === "pending").length;
  const filteredRequests = visibleRequests.filter((r) => {
    if (requestFilter !== "all" && r.status !== requestFilter) return false;
    if (!term) return true;
    const student = students[r.student_id];
    const material = materials.find((m) => m.id === r.material_id);
    const linkedNote = r.note_id ? studentNotes.find((n) => n.id === r.note_id) : null;
    const extra = [material?.title || "", linkedNote?.title || "", r.reason || ""];
    return student
      ? matchesStudentQuery(student, term, "", extra)
      : extra.join(" ").toLowerCase().includes(term);
  });

  // Filtered student uploaded files enriched with assignment + course info
  const enrichedStudentUploads = useMemo(() => {
    return studentUploads.map((sub) => {
      const student = students[sub.student_id];
      const assignment = assignmentsList.find((a) => a.id === sub.assignment_id);
      const course = courses.find((c) => c.id === assignment?.course_id) || null;
      return {
        sub,
        student,
        assignment,
        course,
        courseId: course?.id || null,
        cleanFileName: getSubmissionFileName(sub.file_path, "Submitted File"),
        maxMarks: Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100,
      };
    });
  }, [studentUploads, students, assignmentsList, courses]);

  const filteredStudentUploads = useMemo(() => {
    return studentUploads.filter((sub) => {
      if (!term) return true;
      const student = students[sub.student_id];
      const assignment = assignmentsList.find((a) => a.id === sub.assignment_id);
      const course = courses.find((c) => c.id === assignment?.course_id);
      const rawFileName = sub.file_path || "";
      const extra = [assignment?.title || "", course?.code || "", course?.name || "", rawFileName];
      return student
        ? matchesStudentQuery(student, term, "", extra)
        : extra.join(" ").toLowerCase().includes(term);
    });
  }, [studentUploads, students, assignmentsList, courses, term]);

  const filteredUploadsForSubjectView = useMemo(() => {
    if (selectedCategoryFilter !== "all" && selectedCategoryFilter !== "Student Uploads") {
      return [];
    }
    return enrichedStudentUploads.filter(({ sub, student, assignment, course, cleanFileName }) => {
      if (!term) return true;
      const extra = [assignment?.title || "", course?.code || "", course?.name || "", cleanFileName, sub.file_path || ""];
      return student
        ? matchesStudentQuery(student, term, "", extra)
        : extra.join(" ").toLowerCase().includes(term);
    });
  }, [enrichedStudentUploads, selectedCategoryFilter, term]);

  // Distinct courses with materials, student uploads, or matching subject filter
  const displayedCourseGroups = useMemo(() => {
    const groups = [];

    courses.forEach((course) => {
      if (selectedSubjectFilter !== "all" && selectedSubjectFilter !== course.id) {
        return;
      }
      const items =
        selectedCategoryFilter === "Student Uploads"
          ? []
          : filteredMaterials.filter((m) => m.course_id === course.id);
      const uploads = filteredUploadsForSubjectView.filter((u) => u.courseId === course.id);
      if (items.length > 0 || uploads.length > 0 || selectedSubjectFilter === course.id) {
        const enrolledCount = enrollments.filter((e) => e.course_id === course.id).length;
        groups.push({ course, items, uploads, enrolledCount });
      }
    });

    // Campus-wide / General materials & unlinked student uploads
    if (selectedSubjectFilter === "all" || selectedSubjectFilter === "campus") {
      const campusItems =
        selectedCategoryFilter === "Student Uploads"
          ? []
          : filteredMaterials.filter((m) => !m.course_id);
      const campusUploads = filteredUploadsForSubjectView.filter((u) => !u.courseId);
      if (campusItems.length > 0 || campusUploads.length > 0 || selectedSubjectFilter === "campus") {
        groups.push({ course: null, items: campusItems, uploads: campusUploads, enrolledCount: studentsList.length });
      }
    }

    return groups;
  }, [courses, filteredMaterials, filteredUploadsForSubjectView, selectedSubjectFilter, selectedCategoryFilter, enrollments, studentsList]);

  return (
    <div className="admin-drive-view">
      <div className="page-heading flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Cloud Drive &amp; Files</div>
          <h1>Drive Materials &amp; Subject Notes</h1>
          <p>
            Upload study materials and Drive links once per Subject Code. Assign and permit access to each student separately.
          </p>
        </div>
        <div className="heading-actions grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            className="button danger justify-center"
            type="button"
            onClick={handleCleanFileStorage}
            disabled={busy}
            title="Purge all attached files from database storage"
          >
            <Trash2 size={14} />
            <span>Clear DB File Storage</span>
          </button>
          <button
            className="button primary justify-center"
            type="button"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={15} />
            <span>Upload Note / Drive Material</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="portal-alert error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      {/* Tabs navigation */}
      <div className="portal-tabs" role="tablist">
        <button
          className={`portal-tab ${activeTab === "materials" ? "active" : ""}`}
          type="button"
          role="tab"
          aria-selected={activeTab === "materials"}
          onClick={() => setActiveTab("materials")}
        >
          <span className="festive-tab-icon"><HardDrive size={15} className="shrink-0" /></span>
          <span className="portal-tab-label">Materials by Subject Code</span>
          <span className="portal-tab-count-chip">{materials.length}</span>
        </button>

        <button
          className={`portal-tab ${activeTab === "student_uploads" ? "active" : ""}`}
          type="button"
          role="tab"
          aria-selected={activeTab === "student_uploads"}
          onClick={() => setActiveTab("student_uploads")}
        >
          <span className="festive-tab-icon"><Upload size={15} className="shrink-0" /></span>
          <span className="portal-tab-label">Student Uploaded Files</span>
          <span className="portal-tab-count-chip">{studentUploads.length}</span>
        </button>

        <button
          className={`portal-tab ${activeTab === "requests" ? "active" : ""}`}
          type="button"
          role="tab"
          aria-selected={activeTab === "requests"}
          onClick={() => setActiveTab("requests")}
        >
          <span className="festive-tab-icon"><Lock size={15} className="shrink-0" /></span>
          <span className="portal-tab-label">Student Download Requests</span>
          {pendingRequestsCount > 0 ? (
            <span className="nav-count shrink-0">{pendingRequestsCount}</span>
          ) : (
            <span className="portal-tab-count-chip">{visibleRequests.length}</span>
          )}
        </button>
      </div>

      {loading ? (
        <div className="card portal-loading">Loading secure drive materials…</div>
      ) : activeTab === "materials" ? (
        <section className="admin-materials-section">
          {/* Workflow Callout Banner */}
          <div className="drive-callout-banner">
            <ShieldCheck size={14} className="shrink-0" />
            <span>
              <strong>Organized by Subject Code:</strong> Notes and student files grouped under each subject.
            </span>
          </div>

          {/* Subject Code Filter Bar */}
          <div className="course-session-tabs flex flex-wrap items-center gap-2 mb-5">
            <button
              type="button"
              className={`course-session-tab ${selectedSubjectFilter === "all" ? "active" : ""}`}
              onClick={() => setSelectedSubjectFilter("all")}
            >
              <span>All Subject Codes</span>
              <span className="course-session-pill">
                {(selectedCategoryFilter === "Student Uploads" ? 0 : filteredMaterials.length) + filteredUploadsForSubjectView.length}
              </span>
            </button>
            {courses.map((course) => {
              const matCount = materials.filter((m) => m.course_id === course.id).length;
              const upCount = enrichedStudentUploads.filter((u) => u.courseId === course.id).length;
              const count = matCount + upCount;
              return (
                <button
                  key={course.id}
                  type="button"
                  className={`course-session-tab ${selectedSubjectFilter === course.id ? "active" : ""}`}
                  onClick={() => setSelectedSubjectFilter(course.id)}
                >
                  <span style={{ fontWeight: 700 }}>{course.code}</span>
                  <span className="course-session-pill">{count}</span>
                </button>
              );
            })}
            {(materials.some((m) => !m.course_id) || enrichedStudentUploads.some((u) => !u.courseId)) && (
              <button
                type="button"
                className={`course-session-tab ${selectedSubjectFilter === "campus" ? "active" : ""}`}
                onClick={() => setSelectedSubjectFilter("campus")}
              >
                <span>Campus-wide</span>
                <span className="course-session-pill">
                  {materials.filter((m) => !m.course_id).length + enrichedStudentUploads.filter((u) => !u.courseId).length}
                </span>
              </button>
            )}
          </div>

          {/* File Type / Category Filter Bar */}
          <div className="drive-type-filter-bar flex flex-wrap items-center gap-2 mb-5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1 whitespace-nowrap">
              <Filter size={13} />
              File Type:
            </span>
            {["all", "Student Uploads", "Class Notes", "Materials", "Practice Data Sets", "Projects", "Task", "Syllabus", "Study Guide", "Other"].map((cat) => {
              const label = cat === "all" ? "All Types" : cat;
              const count =
                cat === "all"
                  ? materials.length + enrichedStudentUploads.length
                  : cat === "Student Uploads"
                    ? enrichedStudentUploads.length
                    : materials.filter((m) => m.category === cat).length;
              if (cat !== "all" && count === 0) return null;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`drive-cat-pill whitespace-nowrap ${selectedCategoryFilter === cat ? "is-active" : ""}`}
                  onClick={() => setSelectedCategoryFilter(cat)}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>

          {displayedCourseGroups.length ? (
            <div className="subject-materials-container grid gap-6">
              {displayedCourseGroups.map(({ course, items, uploads = [], enrolledCount }) => (
                <div
                  key={course?.id || "campus"}
                  className="subject-code-group p-4 sm:p-5"
                >
                  {/* Subject Code Header */}
                  <div
                    className="subject-group-header"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "16px",
                      paddingBottom: "12px",
                      borderBottom: "1px solid var(--line)",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      {course ? (
                        <span className="course-code-badge" style={{ fontSize: "14px", fontWeight: 700, padding: "4px 10px" }}>
                          {course.code}
                        </span>
                      ) : (
                        <span className="badge green" style={{ fontSize: "13px", padding: "4px 10px" }}>
                          Campus-wide / General
                        </span>
                      )}
                      <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "var(--ink)" }}>
                        {course ? course.name : "General Study Materials & Uploads"}
                      </h2>
                      {course?.department && (
                        <span className="course-dept-badge">{course.department}</span>
                      )}
                      <span className="course-session-pill drive-notes-count-pill">
                        {items.length} Note{items.length === 1 ? "" : "s"}
                      </span>
                      {uploads.length > 0 && (
                        <span className="badge green" style={{ fontSize: "11.5px", fontWeight: 650 }}>
                          {uploads.length} Student Upload{uploads.length === 1 ? "" : "s"}
                        </span>
                      )}
                      {course && (
                        <small style={{ color: "var(--muted)", fontSize: "12.5px" }}>
                          · {enrolledCount} Students Enrolled
                        </small>
                      )}
                    </div>

                    <button
                      type="button"
                      className="button compact primary subject-group-upload-btn"
                      style={{ fontSize: "12px" }}
                      onClick={() => {
                        setFormCourseId(course?.id || "");
                        setShowAddModal(true);
                      }}
                    >
                      <Plus size={13} /> Upload for {course ? course.code : "General"}
                    </button>
                  </div>

                  {/* Grid of Materials for this Subject Code */}
                  {items.length > 0 ? (
                    <div className="materials-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {items.map((item) => {
                        const isDrive = !!item.drive_url;
                        const assignedStudentsForThisMat = getAssignedStudentsForMaterial(item);
                        const assignedCount = assignedStudentsForThisMat.length;
                        const docType = item.drive_url ? getDriveDocTypeLabel(item.drive_url) : "PDF File";
                        const requestCount = downloadRequests.filter((r) => r.material_id === item.id).length;

                        return (
                          <article
                            className={`card material-card ${isDrive ? "material-card-drive" : "material-card-pdf"}`}
                            key={item.id}
                          >
                            <div className="material-card-top-body min-w-0">
                              <div className="material-card-header">
                                <span className={`material-icon ${isDrive ? "drive" : "pdf"}`}>
                                  {isDrive ? <Link2 size={18} /> : <FileText size={18} />}
                                </span>
                                <div className="material-card-badges">
                                  <span className="badge gray">{item.category}</span>
                                  {course ? (
                                    <span className="badge blue">{course.code}</span>
                                  ) : (
                                    <span className="badge green">Campus-wide</span>
                                  )}
                                </div>
                              </div>

                              <h3 className="material-title">{item.title}</h3>
                              {item.description && (
                                <p className="material-desc">{item.description}</p>
                              )}

                              <div className="material-meta">
                                {item.file_path ? (
                                  <span className="material-approved-note">
                                    <Unlock size={12} /> Download Approved (Default)
                                  </span>
                                ) : (
                                  <span>
                                    <Shield size={12} /> View-only in dashboard
                                  </span>
                                )}
                                {item.file_size > 0 && (
                                  <span>{(item.file_size / (1024 * 1024)).toFixed(1)} MB</span>
                                )}
                                {isDrive && (
                                  <span className="badge-view-only material-doc-pill">
                                    <HardDrive size={11} /> {docType}
                                  </span>
                                )}
                                {requestCount > 0 && (
                                  <span className="material-requests-pill">
                                    <Lock size={12} /> {requestCount} download request{requestCount === 1 ? "" : "s"}
                                  </span>
                                )}
                              </div>

                              {/* Assigned Students & Status Section */}
                              {assignedStudentsForThisMat.length > 0 ? (
                                <div className="material-assigned-box">
                                  <div className="material-assigned-head">
                                    <span className="material-assigned-title">
                                      <Users size={13} />
                                      Assigned Students ({assignedStudentsForThisMat.length})
                                    </span>
                                    <span className="material-assigned-status-pill">
                                      <Check size={11} strokeWidth={3} /> Status: Assigned
                                    </span>
                                  </div>

                                  {/* List of Assigned Student Names and Status */}
                                  <div className="material-assigned-list">
                                    {assignedStudentsForThisMat.slice(0, 4).map((stud) => (
                                      <div key={stud.id} className="material-assigned-student-row">
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <span className="material-assigned-avatar">
                                            {(stud.full_name || stud.email).slice(0, 1).toUpperCase()}
                                          </span>
                                          <strong
                                            className="material-assigned-name"
                                            title={stud.full_name || stud.email}
                                          >
                                            {stud.full_name || stud.email}
                                          </strong>
                                        </div>
                                        <span className="material-assigned-check">
                                          ✓ Assigned
                                        </span>
                                      </div>
                                    ))}

                                    {assignedStudentsForThisMat.length > 4 && (
                                      <button
                                        type="button"
                                        className="material-assigned-more-btn"
                                        onClick={() => setAssigningMaterial(item)}
                                      >
                                        <span>+{assignedStudentsForThisMat.length - 4} more assigned student(s)</span>
                                        <span className="underline">(View all)</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="material-unassigned-box">
                                  <span className="material-unassigned-label">
                                    <Users size={13} />
                                    No students assigned yet
                                  </span>
                                  <span className="material-unassigned-status">
                                    Status: Not Assigned
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Actions Toolbar */}
                            <div className="material-actions material-actions-stacked">
                              {/* Primary Action Button: Assign to Students */}
                              <button
                                className={`button primary material-assign-cta ${assignedCount > 0 ? "is-assigned" : "is-unassigned"}`}
                                type="button"
                                onClick={() => setAssigningMaterial(item)}
                                title={`Assign "${item.title}" to students separately`}
                              >
                                <Users size={14} />
                                <span>
                                  {assignedCount > 0
                                    ? `Manage Assigned Students (${assignedCount})`
                                    : `Assign to Students`}
                                </span>
                              </button>

                              <div className="material-file-actions">
                                <button
                                  className="button compact material-sub-btn"
                                  type="button"
                                  onClick={() => handleOpenViewer(item)}
                                  title="Preview note in dashboard viewer"
                                >
                                  <Eye size={13} /> Preview
                                </button>

                                {(item.file_path || item.drive_url) && (
                                  <button
                                    className="button compact material-sub-btn"
                                    type="button"
                                    onClick={() =>
                                      triggerDocumentDownload(
                                        supabase,
                                        item.file_path,
                                        item.file_name || `${item.title || "material"}`,
                                        item.drive_url || ""
                                      ).catch((err) => setError(`Download failed: ${err.message}`))
                                    }
                                    title="Download material file"
                                  >
                                    <Download size={13} /> Download
                                  </button>
                                )}

                                {item.drive_url && (
                                  <a
                                    className="button compact material-sub-btn"
                                    href={item.drive_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open directly in Google Drive"
                                  >
                                    <ExternalLink size={13} /> Drive
                                  </a>
                                )}
                              </div>

                              <div className="material-manage-actions">
                                <button
                                  className="button compact material-manage-btn"
                                  type="button"
                                  onClick={() => setEditingMaterial(item)}
                                  title="Edit material details"
                                  aria-label={`Edit ${item.title}`}
                                >
                                  <Pencil size={13} /> Edit
                                </button>

                                <button
                                  className="button compact danger material-manage-btn"
                                  type="button"
                                  aria-label={`Delete ${item.title}`}
                                  title="Delete material"
                                  disabled={busy}
                                  onClick={() => handleDeleteMaterial(item)}
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : uploads.length === 0 ? (
                    <div className="drive-subject-empty">
                      <FileText size={24} style={{ color: "var(--muted)", margin: "0 auto 6px" }} />
                      <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                        No notes or materials uploaded yet for <strong>{course?.code}</strong>.
                      </p>
                      <button
                        type="button"
                        className="button compact primary"
                        style={{ marginTop: "10px" }}
                        onClick={() => {
                          setFormCourseId(course?.id || "");
                          setShowAddModal(true);
                        }}
                      >
                        <Plus size={12} /> Upload First Note for {course?.code}
                      </button>
                    </div>
                  ) : null}

                  {/* Student Uploaded Files for this Subject Code */}
                  {uploads.length > 0 && (
                    <div className={`subject-student-uploads-block ${items.length > 0 ? "has-divider-gap" : ""}`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap pb-2.5 mb-3.5 border-b border-[var(--line)]">
                        <div className="flex items-center gap-2">
                          <Upload size={15} className="text-emerald-600 dark:text-emerald-400" />
                          <h3 className="m-0 text-sm font-bold text-[var(--ink)]">
                            Student Uploaded Files ({uploads.length})
                          </h3>
                        </div>
                        <button
                          type="button"
                          className="text-link text-xs"
                          onClick={() => setActiveTab("student_uploads")}
                        >
                          Open Full Student Uploads Table
                        </button>
                      </div>

                      <div className="materials-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {uploads.map(({ sub, student, assignment, course: upCourse, cleanFileName, maxMarks }) => {
                          const studentInitial = (student?.full_name || student?.email || "S").slice(0, 1).toUpperCase();
                          return (
                            <article key={`subj-up-${sub.id}`} className="card material-card subject-student-upload-card">
                              <div className="material-card-top-body min-w-0">
                                <div className="material-card-header">
                                  <span className="material-icon pdf">
                                    <Upload size={17} />
                                  </span>
                                  <div className="material-card-badges">
                                    <span className="badge green">Student Upload</span>
                                    {sub.grade !== null && sub.grade !== undefined ? (
                                      <span className="badge blue">
                                        {sub.grade}/{maxMarks} pts
                                      </span>
                                    ) : (
                                      <span className="badge amber">Pending Review</span>
                                    )}
                                  </div>
                                </div>

                                <h3 className="material-title">{cleanFileName}</h3>
                                <p className="material-desc">
                                  {assignment?.title || "Coursework Assignment"}
                                </p>

                                <div className="subject-upload-student-row mt-2.5">
                                  <span className="student-avatar shrink-0" style={{ width: "26px", height: "26px", fontSize: "11px" }}>
                                    {studentInitial}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <strong className="block text-xs truncate">{student?.full_name || "Student"}</strong>
                                    <small className="block text-[11px] truncate opacity-75">
                                      {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(sub.submitted_at))}
                                    </small>
                                  </div>
                                </div>
                              </div>

                              <div className="material-actions material-actions-stacked">
                                <button
                                  type="button"
                                  className="button primary w-full justify-center"
                                  onClick={() =>
                                    setEvaluatingSubmission({
                                      assignment: assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 },
                                      student: student || { id: sub.student_id, full_name: "Student", email: "" },
                                      submission: sub,
                                      course: upCourse || course,
                                    })
                                  }
                                >
                                  <Eye size={14} /> View &amp; Evaluate
                                </button>
                                <div className="material-manage-actions">
                                  <button
                                    type="button"
                                    className="button compact material-manage-btn"
                                    onClick={() =>
                                      triggerDocumentDownload(
                                        supabase,
                                        sub.file_path,
                                        cleanFileName,
                                        sub.submission_link || "",
                                        "assignment-files"
                                      ).catch((err) => setError(err?.message || "Could not download file."))
                                    }
                                  >
                                    <Download size={13} /> Download
                                  </button>
                                  <button
                                    type="button"
                                    className="button compact danger material-manage-btn"
                                    disabled={busy}
                                    onClick={() => handleDeleteStudentUpload(sub)}
                                    title="Delete student uploaded file"
                                    aria-label={`Delete ${cleanFileName}`}
                                  >
                                    <Trash2 size={13} /> Delete
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="card portal-empty">
              <HardDrive size={24} />
              <strong>No materials found</strong>
              <span>
                {materials.length
                  ? "Try a different search term or subject code filter."
                  : "Upload a PDF or add a Google Drive link to make it securely viewable in the student dashboard."}
              </span>
            </div>
          )}
        </section>
      ) : activeTab === "student_uploads" ? (
        /* Student Uploaded Files Tab */
        <section className="admin-student-uploads-section">
          <div className="student-admin-toolbar" style={{ marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>Student Uploaded Files ({studentUploads.length})</h2>
              <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
                View coursework files uploaded by students. Admins can view documents and delete them manually from cloud storage.
              </p>
            </div>
          </div>

          {filteredStudentUploads.length ? (
            <>
              <div className="requests-table-container admin-desktop-table w-full overflow-x-auto">
              <table className="requests-table">
                <thead>
                  <tr>
                    <th>STUDENT</th>
                    <th>ASSIGNMENT / COURSE</th>
                    <th>UPLOADED FILE</th>
                    <th>SUBMISSION DATE</th>
                    <th>STATUS / GRADE</th>
                    <th style={{ textAlign: "right" }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudentUploads.map((sub) => {
                    const student = students[sub.student_id];
                    const assignment = assignmentsList.find((a) => a.id === sub.assignment_id);
                    const course = courses.find((c) => c.id === assignment?.course_id);
                    const cleanFileName = getSubmissionFileName(sub.file_path, "Submitted File");
                    const studentInitial = (student?.full_name || student?.email || "S").slice(0, 1).toUpperCase();
                    const maxMarks = Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100;

                    return (
                      <tr key={sub.id}>
                        <td>
                          <div className="request-student-cell">
                            <span className="student-avatar">{studentInitial}</span>
                            <div>
                              <strong>{student?.full_name || "Student"}</strong>
                              <small>{student?.email || "No email"}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong style={{ fontSize: "13px" }}>{assignment?.title || "Coursework Assignment"}</strong>
                          {course && (
                            <small style={{ display: "block", color: "var(--muted)" }}>
                              {course.code} · {course.name}
                            </small>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <FileText size={15} style={{ color: "var(--blue)" }} />
                            <span style={{ fontSize: "13px", fontWeight: 600 }}>{cleanFileName}</span>
                          </div>
                          <small style={{ color: "var(--muted)", fontSize: "11px" }}>{sub.submission_type || "File Upload"}</small>
                        </td>
                        <td>
                          <small style={{ color: "var(--muted)" }}>
                            {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(sub.submitted_at))}
                          </small>
                        </td>
                        <td>
                          {sub.grade !== null && sub.grade !== undefined ? (
                            <span className="badge green" style={{ fontSize: "11px", fontWeight: 700 }}>
                              Grade: {sub.grade} / {maxMarks} pts
                            </span>
                          ) : (
                            <span className="badge amber" style={{ fontSize: "11px" }}>
                              Pending Evaluation
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px", alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <button
                              className="button primary compact"
                              type="button"
                              onClick={() => setEvaluatingSubmission({
                                assignment: assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 },
                                student: student || { id: sub.student_id, full_name: "Student", email: "" },
                                submission: sub,
                                course,
                              })}
                              title="View submitted document and evaluate"
                            >
                              <Eye size={12} /> View &amp; Evaluate
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              onClick={() =>
                                triggerDocumentDownload(
                                  supabase,
                                  sub.file_path,
                                  cleanFileName,
                                  sub.submission_link || "",
                                  "assignment-files"
                                ).catch((err) => setError(err?.message || "Could not download file."))
                              }
                              title={`Download ${cleanFileName}`}
                            >
                              <Download size={12} /> Download
                            </button>
                            <button
                              className="button compact danger"
                              type="button"
                              onClick={() => handleDeleteStudentUpload(sub)}
                              disabled={busy}
                              title="Manually delete student uploaded file"
                            >
                              <Trash2 size={12} /> Delete Manually
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>

              {/* Mobile Card View for Student Uploaded Files (<= 768px) */}
              <div className="admin-mobile-list">
                {filteredStudentUploads.map((sub) => {
                  const student = students[sub.student_id];
                  const assignment = assignmentsList.find((a) => a.id === sub.assignment_id);
                  const course = courses.find((c) => c.id === assignment?.course_id);
                  const cleanFileName = getSubmissionFileName(sub.file_path, "Submitted File");
                  const studentInitial = (student?.full_name || student?.email || "S").slice(0, 1).toUpperCase();
                  const maxMarks = Number(assignment?.total_marks) > 0 ? Number(assignment.total_marks) : 100;

                  return (
                    <article key={`mob-up-${sub.id}`} className="card admin-mobile-card">
                      <div className="admin-mobile-card-head">
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                          <span className="student-avatar" style={{ width: "36px", height: "36px", fontSize: "13px", flexShrink: 0 }}>{studentInitial}</span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong style={{ fontSize: "14px", display: "block", color: "var(--ink)" }}>{student?.full_name || "Student"}</strong>
                            <small style={{ color: "var(--muted)", fontSize: "11.5px", wordBreak: "break-all" }}>{student?.email || "No email"}</small>
                          </div>
                        </div>
                        {sub.grade !== null && sub.grade !== undefined ? (
                          <span className="badge green" style={{ fontSize: "11px", fontWeight: 700 }}>
                            {sub.grade} / {maxMarks} pts
                          </span>
                        ) : (
                          <span className="badge amber" style={{ fontSize: "11px" }}>Pending Evaluation</span>
                        )}
                      </div>

                      <div style={{ fontSize: "12.5px" }}>
                        <strong style={{ color: "var(--ink)" }}>{assignment?.title || "Coursework Assignment"}</strong>
                        {course && <span style={{ color: "var(--muted)", marginLeft: "6px" }}>({course.code})</span>}
                      </div>

                      <div className="drive-mobile-file-box">
                        <FileText size={14} style={{ color: "var(--blue)", flexShrink: 0 }} />
                        <span style={{ fontWeight: 600, overflowWrap: "anywhere", flex: 1 }}>{cleanFileName}</span>
                        <small style={{ color: "var(--muted)", flexShrink: 0 }}>
                          {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(sub.submitted_at))}
                        </small>
                      </div>

                      <div className="admin-mobile-card-actions">
                        <button
                          className="button primary compact"
                          type="button"
                          onClick={() => setEvaluatingSubmission({
                            assignment: assignment || { id: sub.assignment_id, title: "Coursework Assignment", total_marks: 100 },
                            student: student || { id: sub.student_id, full_name: "Student", email: "" },
                            submission: sub,
                            course,
                          })}
                        >
                          <Eye size={12} /> View &amp; Evaluate
                        </button>
                        <button
                          className="button compact"
                          type="button"
                          onClick={() =>
                            triggerDocumentDownload(
                              supabase,
                              sub.file_path,
                              cleanFileName,
                              sub.submission_link || "",
                              "assignment-files"
                            ).catch((err) => setError(err?.message || "Could not download file."))
                          }
                        >
                          <Download size={12} /> Download
                        </button>
                        <button
                          className="button compact danger"
                          type="button"
                          onClick={() => handleDeleteStudentUpload(sub)}
                          disabled={busy}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="card portal-empty">
              <Upload size={24} />
              <strong>No student uploaded files</strong>
              <span>
                {studentUploads.length
                  ? "No files match your search filter."
                  : "When students upload files for assignments or coursework, they will appear here and can be deleted manually."}
              </span>
            </div>
          )}
        </section>
      ) : (
        /* Requests Management Tab */
        <section className="admin-requests-section">
          <div className="student-admin-toolbar flex flex-wrap items-center justify-between gap-2.5">
            <div className="form-actions admin-requests-filter" role="group" aria-label="Filter download requests">
              {[
                ["all", "All Requests"],
                ["pending", "Pending Approval"],
                ["approved", "Approved"],
                ["revoked", "Revoked"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`button ${requestFilter === key ? "primary" : ""}`}
                  onClick={() => setRequestFilter(key)}
                >
                  {label}
                  {key === "pending" && pendingRequestsCount > 0 ? ` (${pendingRequestsCount})` : ""}
                </button>
              ))}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <Clock size={13} />
              Accepted request messages auto-clear after {DOWNLOAD_REQUEST_RETENTION_DAYS} days (permitted downloads stay active).
            </span>
          </div>

          {filteredRequests.length ? (
            <>
              <div className="requests-table-container admin-desktop-table w-full overflow-x-auto">
              <table className="requests-table">
                <thead>
                  <tr>
                    <th>STUDENT</th>
                    <th>MATERIAL / FILE</th>
                    <th>STUDENT REASON</th>
                    <th>DATE REQUESTED</th>
                    <th>STATUS</th>
                    <th>ACTION / ACCESS CONTROL</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((req) => {
                    const student = students[req.student_id];
                    const material = materials.find((m) => m.id === req.material_id);
                    const linkedNote = req.note_id ? studentNotes.find((n) => n.id === req.note_id) : null;
                    const studentInitial = (student?.full_name || student?.email || "S").slice(0, 1).toUpperCase();

                    return (
                      <tr key={req.id}>
                        <td>
                          <div className="admin-student">
                            <span className="student-avatar">{studentInitial}</span>
                            <span>
                              <strong>{student?.full_name || "Student"}</strong>
                              <small>{student?.email}</small>
                            </span>
                          </div>
                        </td>

                        <td>
                          <strong>{material?.title || linkedNote?.title || "Course Material"}</strong>
                          <br />
                          <small className="muted">{material?.category || (linkedNote ? "Student Note" : "File")}</small>
                        </td>

                        <td>
                          <span className="request-reason-text">
                            {req.reason || "—"}
                          </span>
                        </td>

                        <td>
                          <small>
                            {new Intl.DateTimeFormat("en", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(req.requested_at))}
                          </small>
                        </td>

                        <td>
                          <span className={`portal-status ${req.status}`}>
                            {req.status === "approved"
                              ? "Approved"
                              : req.status === "revoked"
                              ? "Revoked"
                              : req.status === "rejected"
                              ? "Declined"
                              : "Pending Approval"}
                          </span>
                        </td>

                        <td>
                          <div className="request-action-buttons">
                            {req.status === "pending" ? (
                              <>
                                <button
                                  className="button primary compact"
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleReviewRequest(req.id, "approved", student?.full_name || student?.email)
                                  }
                                >
                                  <Check size={13} /> Approve
                                </button>
                                <button
                                  className="button compact"
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleReviewRequest(req.id, "rejected", student?.full_name || student?.email)
                                  }
                                >
                                  Decline
                                </button>
                              </>
                            ) : req.status === "approved" ? (
                              <button
                                className="button danger-outline compact"
                                type="button"
                                disabled={busy}
                                title="Instantly revoke download permission from this student"
                                onClick={() =>
                                  handleReviewRequest(req.id, "revoked", student?.full_name || student?.email)
                                }
                              >
                                <Lock size={13} /> Revoke Access
                              </button>
                            ) : (
                              <button
                                className="button compact"
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleReviewRequest(req.id, "approved", student?.full_name || student?.email)
                                }
                              >
                                <Unlock size={13} /> Grant Access
                              </button>
                            )}
                            <button
                              className="button compact danger"
                              type="button"
                              disabled={busy}
                              title="Manually delete this download request"
                              onClick={() =>
                                handleDeleteDownloadRequest(
                                  req,
                                  student?.full_name || student?.email || "Student",
                                  material?.title || linkedNote?.title || "Course Material"
                                )
                              }
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>

              {/* Mobile Card View for Download Requests (<= 768px) */}
              <div className="admin-mobile-list">
                {filteredRequests.map((req) => {
                  const student = students[req.student_id];
                  const material = materials.find((m) => m.id === req.material_id);
                  const linkedNote = req.note_id ? studentNotes.find((n) => n.id === req.note_id) : null;
                  const studentInitial = (student?.full_name || student?.email || "S").slice(0, 1).toUpperCase();

                  return (
                    <article key={`mob-req-${req.id}`} className="card admin-mobile-card">
                      <div className="admin-mobile-card-head">
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                          <span className="student-avatar" style={{ width: "36px", height: "36px", fontSize: "13px", flexShrink: 0 }}>{studentInitial}</span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong style={{ fontSize: "14px", display: "block", color: "var(--ink)" }}>{student?.full_name || "Student"}</strong>
                            <small style={{ color: "var(--muted)", fontSize: "11.5px", wordBreak: "break-all" }}>{student?.email}</small>
                          </div>
                        </div>
                        <span className={`portal-status ${req.status}`}>
                          {req.status === "approved"
                            ? "Approved"
                            : req.status === "revoked"
                            ? "Revoked"
                            : req.status === "rejected"
                            ? "Declined"
                            : "Pending Approval"}
                        </span>
                      </div>

                      <div className="drive-mobile-file-box block">
                        <strong style={{ fontSize: "13px", display: "block", color: "var(--ink)" }}>{material?.title || linkedNote?.title || "Course Material"}</strong>
                        <small style={{ color: "var(--muted)", fontSize: "11.5px" }}>
                          {material?.category || (linkedNote ? "Student Note" : "File")} · {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(req.requested_at))}
                        </small>
                        {req.reason && (
                          <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--ink-soft)" }}>{req.reason}</p>
                        )}
                      </div>

                      <div className="admin-mobile-card-actions">
                        {req.status === "pending" ? (
                          <>
                            <button
                              className="button primary compact"
                              type="button"
                              disabled={busy}
                              onClick={() => handleReviewRequest(req.id, "approved", student?.full_name || student?.email)}
                            >
                              <Check size={13} /> Approve
                            </button>
                            <button
                              className="button compact"
                              type="button"
                              disabled={busy}
                              onClick={() => handleReviewRequest(req.id, "rejected", student?.full_name || student?.email)}
                            >
                              Decline
                            </button>
                          </>
                        ) : req.status === "approved" ? (
                          <button
                            className="button danger-outline compact"
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewRequest(req.id, "revoked", student?.full_name || student?.email)}
                          >
                            <Lock size={13} /> Revoke Access
                          </button>
                        ) : (
                          <button
                            className="button compact"
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewRequest(req.id, "approved", student?.full_name || student?.email)}
                          >
                            <Unlock size={13} /> Grant Access
                          </button>
                        )}
                        <button
                          className="button compact danger"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleDeleteDownloadRequest(
                              req,
                              student?.full_name || student?.email || "Student",
                              material?.title || linkedNote?.title || "Course Material"
                            )
                          }
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="card portal-empty">
              <Lock size={22} />
              <strong>No download requests match this filter</strong>
              <span>When students request permission to download a file, their request will appear here for your approval.</span>
            </div>
          )}
        </section>
      )}

      {/* Add PDF / Drive Material Modal */}
      {showAddModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <h2>Add Material or Drive Link</h2>
                <p>Upload a PDF document or connect a Google Drive / Docs / Test link.</p>
              </div>
              <button
                className="quiet-icon"
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateMaterial}>
              {/* Source Switch: File Upload vs Google Drive URL */}
              <div className="source-toggle-tabs" role="group">
                <button
                  type="button"
                  className={`source-toggle-btn ${formSource === "upload" ? "active" : ""}`}
                  onClick={() => setFormSource("upload")}
                >
                  <Upload size={14} />
                  <span>Upload PDF / File</span>
                </button>
                <button
                  type="button"
                  className={`source-toggle-btn ${formSource === "drive" ? "active" : ""}`}
                  onClick={() => setFormSource("drive")}
                >
                  <Link2 size={14} />
                  <span>Google Drive / Link</span>
                </button>
              </div>

              <label className="form-field">
                <span>Document / Material Title *</span>
                <input
                  type="text"
                  required
                  maxLength={180}
                  placeholder="e.g. Calculus Chapter 4 Notes, Midterm Practice Test"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                />
              </label>

              <div className="form-row-2">
                <label className="form-field">
                  <span>Category</span>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                  >
                    <option value="Class Notes">Class Notes</option>
                    <option value="Materials">Materials</option>
                    <option value="Practice Data Sets">Practice Data Sets</option>
                    <option value="Projects">Projects</option>
                    <option value="Task">Task</option>
                    <option value="Syllabus">Syllabus</option>
                    <option value="Study Guide">Study Guide</option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Subject / Course Code</span>
                  <select
                    value={formCourseId}
                    onChange={(e) => setFormCourseId(e.target.value)}
                  >
                    <option value="">General / Campus-wide</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        [{course.code}] {course.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="drive-callout-banner mb-3.5">
                <ShieldCheck size={16} className="shrink-0" />
                <span className="text-xs">
                  <strong>Upload Once, Assign Separately:</strong> Upload your note or Drive link once under this Subject Code. After saving, you will immediately be able to assign it to each student separately.
                </span>
              </div>

              {formSource === "upload" ? (
                <div className="form-field">
                  <span>Upload PDF or Document File *</span>
                  <label className={`file-drop drive-file-drop ${selectedFile ? "has-file" : ""}`}>
                    <Upload size={28} className="drive-file-drop-icon mb-2" />
                    {selectedFile ? (
                      <div>
                        <strong className="drive-file-drop-title block text-sm">
                          ✓ {selectedFile.name}
                        </strong>
                        <span className="drive-file-drop-sub inline-block text-xs mt-1">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to choose a different file
                        </span>
                      </div>
                    ) : (
                      <div>
                        <strong className="drive-file-drop-title block text-sm">
                          Click to browse or drag &amp; drop a file here
                        </strong>
                        <span className="drive-file-drop-sub inline-block text-xs mt-1">
                          Supports PDF, DOC, DOCX, XLS, PPT, TXT (up to 50 MB)
                        </span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setSelectedFile(file);
                        if (file && !formTitle.trim()) {
                          const cleanTitle = file.name
                            .replace(/\.[^/.]+$/, "")
                            .replace(/[-_]/g, " ")
                            .replace(/\b\w/g, (c) => c.toUpperCase());
                          setFormTitle(cleanTitle);
                        }
                      }}
                    />
                  </label>
                  {selectedFile && (
                    <button
                      type="button"
                      className="self-end bg-transparent border-0 text-rose-500 dark:text-rose-400 text-xs cursor-pointer py-1 mt-1"
                      onClick={() => setSelectedFile(null)}
                    >
                      Clear selected file
                    </button>
                  )}
                  <small className="muted" style={{ display: "block", marginTop: "6px" }}>
                    Files are stored securely with in-dashboard protected preview.
                  </small>
                </div>
              ) : (
                <label className="form-field">
                  <span>Google Drive / Cloud Document Link *</span>
                  <input
                    type="url"
                    required
                    placeholder="https://drive.google.com/file/d/... or https://docs.google.com/..."
                    value={formDriveUrl}
                    onChange={(e) => setFormDriveUrl(e.target.value)}
                  />
                  <small className="muted" style={{ display: "block", marginTop: "6px" }}>
                    Paste any Google Drive file link, Google Doc, Sheet, Slide, or Google Forms test link. LearnForge automatically converts it into a protected in-dashboard embed!
                  </small>
                  <div className="drive-callout-banner mt-2 mb-0 text-xs">
                    <span>
                      💡 <strong>Sharing tip:</strong> In Google Drive, right-click your file → <strong>Share</strong> → set <em>General access</em> to <strong>&ldquo;Anyone with the link&rdquo; (Viewer)</strong>. This allows students to view it seamlessly without Google&apos;s sign-in barrier.
                    </span>
                  </div>
                </label>
              )}

              <label className="form-field">
                <span>Description or Study Instructions (optional)</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Instructions for students when reviewing this material..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                />
              </label>

              <div className="security-notice-callout">
                <Shield size={15} />
                <span>
                  <strong>Student Protection Active:</strong> Students can preview this file in the dashboard. You can grant downloads to assigned students now, or review their download requests later.
                </span>
              </div>

              <label className="assignment-storage-check" style={{ marginTop: "12px" }}>
                <input
                  type="checkbox"
                  checked={grantDownloadsOnAssign}
                  onChange={(event) => setGrantDownloadsOnAssign(event.target.checked)}
                />
                <span>
                  <strong>Grant download access when I assign this note</strong>
                  <small>After saving, each student you assign in the next step will be able to download it immediately.</small>
                </span>
              </label>

              <div className="form-actions">
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setShowAddModal(false);
                    resetForm();
                  }}
                >
                  Cancel
                </button>
                <button className="button primary" type="submit" disabled={busy}>
                  {busy ? "Saving to Drive…" : "Save Material"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-Dashboard Secure Document Viewer Modal */}
      {viewingMaterial && (
        <SecureDocumentViewer
          title={viewingMaterial.title}
          subtitle={viewingMaterial.subtitle}
          url={viewingMaterial.url}
          directDownloadUrl={viewingMaterial.directDownloadUrl}
          fileName={viewingMaterial.fileName}
          fileType={viewingMaterial.fileType}
          bodyText={viewingMaterial.bodyText}
          userEmail={user.email}
          isSuperuser={true}
          onDownload={() => {
            triggerDocumentDownload(
              supabase,
              viewingMaterial.filePath,
              viewingMaterial.fileName || viewingMaterial.title || "material",
              viewingMaterial.url || ""
            ).catch((err) => setError(`Download failed: ${err.message}`));
          }}
          onClose={() => setViewingMaterial(null)}
        />
      )}

      {editingMaterial && (
        <EditMaterialModal
          material={editingMaterial}
          courses={courses}
          onClose={() => setEditingMaterial(null)}
          onSave={updateMaterial}
          onDelete={handleDeleteMaterial}
        />
      )}

      {assigningMaterial && (
        <AssignMaterialModal
          material={assigningMaterial}
          courses={courses}
          students={studentsList}
          enrollments={enrollments}
          materialRecipients={materialRecipients}
          studentNotes={studentNotes}
          onClose={() => setAssigningMaterial(null)}
          onAssignStudent={handleAssignStudent}
          onRevokeStudent={handleRevokeStudent}
          onPreviewDoc={handleOpenViewer}
        />
      )}

      {evaluatingSubmission && (
        <SubmissionEvaluationModal
          supabase={supabase}
          assignment={evaluatingSubmission.assignment}
          student={evaluatingSubmission.student}
          submission={evaluatingSubmission.submission}
          course={evaluatingSubmission.course}
          evaluatorRole="Administrator"
          onClose={() => setEvaluatingSubmission(null)}
          onSaved={(savedRow) => {
            onToast(
              `Evaluation (${savedRow.grade}/${evaluatingSubmission.assignment?.total_marks || 100}) saved for ${
                evaluatingSubmission.student?.full_name || evaluatingSubmission.student?.email || "Student"
              }.`
            );
            setEvaluatingSubmission(null);
            loadData(false);
          }}
        />
      )}
    </div>
  );
}

