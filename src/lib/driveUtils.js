/**
 * Utility functions for Google Drive, Google Docs, Sheets, Slides, and cloud documents
 */

export function extractDriveUrl(text) {
  if (!text || typeof text !== "string") return "";
  const match = text.match(/https?:\/\/(?:[a-zA-Z0-9-]+\.)*(?:drive\.google\.com|docs\.google\.com|forms\.gle)[^\s"')\]]+/i);
  return match ? match[0] : "";
}

export function cleanNoteBody(text, driveUrl) {
  if (!text) return "";
  if (!driveUrl) return text;
  // Strip out "Drive Link: <url>" or just "<url>" and clean up whitespace
  const escaped = driveUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cleaned = text
    .replace(new RegExp(`(?:Google\\s*)?Drive\\s*Link:\\s*${escaped}`, "gi"), "")
    .replace(new RegExp(escaped, "gi"), "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned;
}

export function isDriveUrl(url) {
  if (!url || typeof url !== "string") return false;
  return /drive\.google\.com|docs\.google\.com|forms\.gle/i.test(url.trim());
}

export function getDriveDocTypeLabel(url) {
  if (!url) return "Document";
  const lower = url.toLowerCase();
  if (lower.includes("docs.google.com/document")) return "Google Doc";
  if (lower.includes("docs.google.com/presentation")) return "Google Slides";
  if (lower.includes("docs.google.com/spreadsheets")) return "Google Sheets";
  if (lower.includes("docs.google.com/forms") || lower.includes("forms.gle")) return "Google Form";
  if (lower.includes("folders/")) return "Google Drive Folder";
  if (lower.includes(".pdf") || lower.includes("file/d/")) return "Google Drive Document";
  return "Google Drive Document";
}

export function getDriveDownloadExportUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();

  // Google Doc -> PDF
  const docMatch = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  if (docMatch) return `https://docs.google.com/document/d/${docMatch[1]}/export?format=pdf`;

  // Google Spreadsheets -> PDF
  const sheetMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (sheetMatch) return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=pdf`;

  // Google Presentation -> PDF
  const presMatch = trimmed.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/i);
  if (presMatch) return `https://docs.google.com/presentation/d/${presMatch[1]}/export/pdf`;

  // Google Drive File preview / open?id= / uc?id= -> direct download
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) return `https://drive.google.com/uc?export=download&id=${fileMatch[1]}`;

  const queryMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  if (queryMatch) return `https://drive.google.com/uc?export=download&id=${queryMatch[1]}`;

  return trimmed;
}

export function getSubmissionFileName(filePath, fallback = "Submitted Document") {
  if (!filePath || typeof filePath !== "string") return fallback;
  if (filePath.startsWith("data:")) {
    const mimeMatch = filePath.match(/^data:([^;,]+)/i);
    const mime = mimeMatch ? mimeMatch[1].toLowerCase() : "";
    const extMap = {
      "application/pdf": "pdf",
      "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/vnd.ms-excel": "xls",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
      "application/vnd.ms-powerpoint": "ppt",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
      "application/zip": "zip",
      "application/x-zip-compressed": "zip",
      "text/plain": "txt",
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    };
    const ext = extMap[mime] || "";
    return ext ? `${fallback}.${ext}` : fallback;
  }
  const clean = filePath.split(/[?#]/)[0];
  const rawName = clean.split("/").pop() || fallback;
  const stripped = rawName.replace(/^[a-f0-9-]{36}[-_]?/i, "").replace(/^\d{10,14}_/, "");
  return stripped || rawName;
}

export function getSubmissionMimeType(filePath) {
  if (!filePath || typeof filePath !== "string") return "";
  if (filePath.startsWith("data:")) {
    const mimeMatch = filePath.match(/^data:([^;,]+)/i);
    return mimeMatch ? mimeMatch[1] : "";
  }
  return "";
}

export function parseStorageLocation(filePath, defaultBucket = "course-materials") {
  if (!filePath || typeof filePath !== "string") {
    return { bucket: defaultBucket || "course-materials", cleanPath: "" };
  }
  let bucket = defaultBucket || "course-materials";
  let cleanPath = filePath.trim();
  if (cleanPath.startsWith("course-materials:")) {
    bucket = "course-materials";
    cleanPath = cleanPath.slice("course-materials:".length);
  } else if (cleanPath.startsWith("assignment-files:")) {
    bucket = "assignment-files";
    cleanPath = cleanPath.slice("assignment-files:".length);
  } else if (cleanPath.startsWith("course-materials/")) {
    bucket = "course-materials";
    cleanPath = cleanPath.slice("course-materials/".length);
  } else if (cleanPath.startsWith("assignment-files/")) {
    bucket = "assignment-files";
    cleanPath = cleanPath.slice("assignment-files/".length);
  }
  cleanPath = cleanPath.replace(/^\/+/, "");
  return { bucket, cleanPath };
}

function parseSupabaseStorageObjectUrl(value) {
  const match = value.match(/^https?:\/\/[^/]+\/storage\/v1\/object\/(sign|public|authenticated)\/([^/?#]+)\/([^?#]+)/i);
  if (!match) return null;

  function decodePathSegment(segment) {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  }

  return {
    accessType: match[1].toLowerCase(),
    bucket: decodePathSegment(match[2]),
    cleanPath: match[3].split("/").map(decodePathSegment).join("/"),
  };
}

export async function downloadStorageBlob(supabase, filePath, defaultBucket = "assignment-files") {
  if (!supabase || !filePath) {
    return { blob: null, errorMessage: "No storage path specified." };
  }
  const { bucket, cleanPath } = parseStorageLocation(filePath, defaultBucket);
  if (!cleanPath) {
    return { blob: null, errorMessage: "Empty storage path." };
  }
  const otherBucket = bucket === "course-materials" ? "assignment-files" : "course-materials";
  let lastErr = "";

  for (const targetBucket of [bucket, otherBucket]) {
    try {
      const { data, error } = await supabase.storage.from(targetBucket).download(cleanPath);
      if (!error && data) {
        return { blob: data, errorMessage: "" };
      }
      if (error?.message) lastErr = error.message;
    } catch (err) {
      if (err?.message) lastErr = err.message;
    }
  }
  return { blob: null, errorMessage: lastErr || "File could not be retrieved from storage." };
}

export async function resolveStorageSignedUrl(supabase, filePath, fallbackUrl = "", defaultBucket = "course-materials") {
  const finalUrl = fallbackUrl || "";
  if (!filePath) return finalUrl;

  if (filePath.startsWith("data:")) {
    return filePath;
  }

  const storedUrlLocation = /^https?:\/\//i.test(filePath) ? parseSupabaseStorageObjectUrl(filePath) : null;
  if (/^https?:\/\//i.test(filePath) && !storedUrlLocation) return filePath;
  if (storedUrlLocation?.accessType === "public") return filePath;

  const { bucket, cleanPath } = storedUrlLocation || parseStorageLocation(filePath, defaultBucket);
  if (!cleanPath) return finalUrl;

  try {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(cleanPath, 3600);
    if (!error && data?.signedUrl) return data.signedUrl;

    const otherBucket = bucket === "course-materials" ? "assignment-files" : "course-materials";
    const { data: fallbackData } = await supabase.storage.from(otherBucket).createSignedUrl(cleanPath, 3600);
    if (fallbackData?.signedUrl) return fallbackData.signedUrl;
  } catch (err) {
    console.warn("Could not resolve signed storage URL:", err?.message || err);
  }

  if (storedUrlLocation) {
    const externalFallback = fallbackUrl && fallbackUrl !== filePath && !parseSupabaseStorageObjectUrl(fallbackUrl)
      ? fallbackUrl
      : "";
    return externalFallback;
  }

  return finalUrl;
}

const MAX_QUESTION_FILE_SIZE = 20 * 1024 * 1024;

export async function uploadDocumentAttachment(supabase, file, prefix = "assignment_questions") {
  if (!file) return null;
  if (file.size > MAX_QUESTION_FILE_SIZE) {
    throw new Error("Question attachment must be 20 MB or smaller.");
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const objectPath = `${prefix}/${Date.now()}_${safeName}`;

  const extMapMime = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
    txt: "text/plain",
    csv: "text/csv",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
  };
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const contentType = file.type || extMapMime[ext] || "application/pdf";

  const { error: primaryErr } = await supabase.storage
    .from("course-materials")
    .upload(objectPath, file, { contentType, upsert: false });

  if (!primaryErr) {
    return {
      filePath: `course-materials:${objectPath}`,
      fileName: file.name,
      fileType: contentType,
    };
  }

  // Fallback to assignment-files bucket if course-materials rejects
  const { error: fallbackErr } = await supabase.storage
    .from("assignment-files")
    .upload(objectPath, file, { contentType, upsert: false });

  if (!fallbackErr) {
    return {
      filePath: `assignment-files:${objectPath}`,
      fileName: file.name,
      fileType: contentType,
    };
  }

  // Fallback: if <= 12 MB, store inline data URL so uploads never drop silently
  if (file.size <= 12 * 1024 * 1024) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Failed to read file into memory."));
      reader.readAsDataURL(file);
    });
    return {
      filePath: dataUrl,
      fileName: file.name,
      fileType: contentType,
    };
  }

  throw new Error(primaryErr.message || fallbackErr.message || "File upload failed.");
}

function saveBlobDownload(blob, downloadName) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = downloadName || "document";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

function getDownloadName(fileName, filePath) {
  const requestedName = fileName?.trim();
  const pathName = getSubmissionFileName(filePath, "document");
  if (!requestedName) return pathName;
  if (/\.[a-z0-9]{1,8}$/i.test(requestedName)) return requestedName;
  const extension = pathName.match(/(\.[a-z0-9]{1,8})$/i)?.[1];
  return extension ? `${requestedName}${extension}` : requestedName;
}

export async function triggerDocumentDownload(supabase, filePath, fileName = "", fallbackUrl = "", defaultBucket = "course-materials") {
  const targetName = getDownloadName(fileName, filePath);
  const isStoragePath = Boolean(filePath && !/^https?:\/\//i.test(filePath) && !/^data:/i.test(filePath));

  if (isStoragePath) {
    const { blob, errorMessage } = await downloadStorageBlob(supabase, filePath, defaultBucket);
    if (blob) {
      saveBlobDownload(blob, targetName);
      return;
    }

    const url = await resolveStorageSignedUrl(supabase, filePath, fallbackUrl, defaultBucket);
    if (!url) {
      throw new Error(
        /not found/i.test(errorMessage || "")
          ? "This uploaded file was not found in cloud storage (it may have been cleared). Please re-upload it or attach a Google Drive link."
          : (errorMessage || "No download link could be generated for this file.")
      );
    }

    if (url.startsWith("data:")) {
      const response = await fetch(url);
      saveBlobDownload(await response.blob(), targetName);
      return;
    }

    if (/supabase\.co\/storage\/v1\/object\//i.test(url)) {
      try {
        const response = await fetch(url);
        if (response.ok) {
          saveBlobDownload(await response.blob(), targetName);
          return;
        }
      } catch {}
    }

    const finalDownloadUrl = isDriveUrl(url) ? getDriveDownloadExportUrl(url) : url;
    window.open(finalDownloadUrl || url, "_blank", "noopener,noreferrer");
    return;
  }

  const url = await resolveStorageSignedUrl(supabase, filePath, fallbackUrl, defaultBucket);
  if (!url) throw new Error("No download link could be generated for this file.");

  if (url.startsWith("data:")) {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      saveBlobDownload(blob, targetName);
      return;
    } catch {
      const link = document.createElement("a");
      link.href = url;
      link.download = targetName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
  }

  if (/supabase\.co\/storage\/v1\/object\//i.test(url)) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        saveBlobDownload(blob, targetName);
        return;
      }
    } catch {}
  }

  const finalDownloadUrl = isDriveUrl(url) ? getDriveDownloadExportUrl(url) : url;
  window.open(finalDownloadUrl || url, "_blank", "noopener,noreferrer");
}

/**
 * Remove a stored file from its Supabase Storage bucket (assignment-files or course-materials).
 */
export async function deleteStorageAttachment(supabase, filePath, defaultBucket = "assignment-files") {
  if (!supabase || !filePath || typeof filePath !== "string") return false;
  if (filePath.startsWith("data:") || /^https?:\/\//i.test(filePath)) return true;

  const { bucket, cleanPath } = parseStorageLocation(filePath, defaultBucket);
  if (!cleanPath) return false;

  const bucketsToTry = [bucket, bucket === "assignment-files" ? "course-materials" : "assignment-files"];
  for (const targetBucket of bucketsToTry) {
    try {
      const { error } = await supabase.storage.from(targetBucket).remove([cleanPath]);
      if (!error) return true;
    } catch {}
  }
  return false;
}

/**
 * Generate a UUID v4 safely across HTTPS, LAN HTTP, and older browsers where crypto.randomUUID is unavailable.
 */
export function generateSafeUuid() {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch {}
  const rand = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${Date.now().toString(16).padStart(8, "0").slice(-8)}-${rand()}-4${rand().slice(1)}-8${rand().slice(1)}-${rand()}${rand()}${rand()}`;
}



