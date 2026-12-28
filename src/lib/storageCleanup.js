import { parseStorageLocation } from "./driveUtils.js";

function formatPrettyBytes(bytes) {
  const num = Number(bytes || 0);
  if (num <= 0) return "0 bytes";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function listBucketObjectSizes(supabase, bucket, folder = "", sizeMap = new Map()) {
  try {
    const { data: items, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000 });
    if (error || !items) return sizeMap;
    for (const item of items) {
      const itemPath = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null || !item.metadata) {
        await listBucketObjectSizes(supabase, bucket, itemPath, sizeMap);
      } else {
        sizeMap.set(`${bucket}:${itemPath}`, {
          name: item.name,
          sizeBytes: Number(item.metadata?.size || 0),
          updatedAt: item.updated_at || item.created_at || null,
        });
      }
    }
  } catch (err) {
    console.warn(`Bucket scan warning (${bucket}):`, err);
  }
  return sizeMap;
}

/**
 * Scan student-uploaded files in assignment_submissions and assignment-files bucket
 * while sparing admin/trainer course_materials and assignments.question_file_path.
 */
async function scanStudentUploadedFiles(supabase) {
  if (!supabase) throw new Error("Supabase client is not available.");

  const preservedKeys = new Set();
  try {
    const [{ data: mats }, { data: assigns }] = await Promise.all([
      supabase.from("course_materials").select("file_path").not("file_path", "is", null),
      supabase.from("assignments").select("question_file_path").not("question_file_path", "is", null),
    ]);
    for (const row of mats ?? []) {
      if (!row?.file_path || row.file_path.startsWith("data:") || row.file_path.startsWith("http")) continue;
      const loc = parseStorageLocation(row.file_path, "course-materials");
      if (loc.cleanPath) preservedKeys.add(`${loc.bucket}:${loc.cleanPath}`);
    }
    for (const row of assigns ?? []) {
      if (!row?.question_file_path || row.question_file_path.startsWith("data:") || row.question_file_path.startsWith("http")) continue;
      const loc = parseStorageLocation(row.question_file_path, "course-materials");
      if (loc.cleanPath) preservedKeys.add(`${loc.bucket}:${loc.cleanPath}`);
    }
  } catch (err) {
    console.warn("Could not scan preserved material paths:", err);
  }

  const bucketSizes = await listBucketObjectSizes(supabase, "assignment-files");
  const { data: subs, error: subQueryErr } = await supabase
    .from("assignment_submissions")
    .select("id, student_id, assignment_id, file_path, submitted_at")
    .not("file_path", "is", null);

  if (subQueryErr) throw subQueryErr;

  const filesByKey = new Map();
  let extraCourseBucketNeeded = false;

  for (const sub of subs ?? []) {
    if (!sub?.file_path || sub.file_path.startsWith("data:") || sub.file_path.startsWith("http")) continue;
    const { bucket, cleanPath } = parseStorageLocation(sub.file_path, "assignment-files");
    if (!cleanPath) continue;
    const key = `${bucket}:${cleanPath}`;
    if (preservedKeys.has(key)) continue;
    if (bucket === "course-materials") extraCourseBucketNeeded = true;

    const existing = filesByKey.get(key);
    if (existing) {
      existing.submissionIds.push(sub.id);
      if (sub.student_id && !existing.studentIds.includes(sub.student_id)) {
        existing.studentIds.push(sub.student_id);
      }
    } else {
      const meta = bucketSizes.get(key);
      const rawName = cleanPath.split("/").pop() || cleanPath;
      filesByKey.set(key, {
        key,
        bucket,
        path: cleanPath,
        fileName: meta?.name || rawName,
        sizeBytes: meta?.sizeBytes || 0,
        sizePretty: formatPrettyBytes(meta?.sizeBytes || 0),
        submissionIds: [sub.id],
        studentIds: sub.student_id ? [sub.student_id] : [],
        submittedAt: sub.submitted_at || meta?.updatedAt || null,
        sourceType: "submission",
      });
    }
  }

  if (extraCourseBucketNeeded) {
    const courseSizes = await listBucketObjectSizes(supabase, "course-materials");
    for (const [key, item] of filesByKey.entries()) {
      if (item.bucket === "course-materials" && courseSizes.has(key)) {
        const meta = courseSizes.get(key);
        item.sizeBytes = meta.sizeBytes || 0;
        item.sizePretty = formatPrettyBytes(item.sizeBytes);
      }
    }
  }

  // Also include unreferenced orphan student uploads in assignment-files
  for (const [key, meta] of bucketSizes.entries()) {
    const cleanPath = key.slice("assignment-files:".length);
    const isPreservedPrefix = /^(assignment_questions|syllabus|materials)\//i.test(cleanPath);
    if (isPreservedPrefix || preservedKeys.has(key)) continue;
    if (!filesByKey.has(key)) {
      filesByKey.set(key, {
        key,
        bucket: "assignment-files",
        path: cleanPath,
        fileName: meta.name || cleanPath.split("/").pop() || cleanPath,
        sizeBytes: meta.sizeBytes || 0,
        sizePretty: formatPrettyBytes(meta.sizeBytes || 0),
        submissionIds: [],
        studentIds: [],
        submittedAt: meta.updatedAt || null,
        sourceType: "bucket_orphan",
      });
    }
  }

  const files = Array.from(filesByKey.values()).sort((a, b) => b.sizeBytes - a.sizeBytes);
  const totalBytes = files.reduce((sum, f) => sum + Number(f.sizeBytes || 0), 0);
  const totalSubmissionRefs = files.reduce((sum, f) => sum + f.submissionIds.length, 0);

  return {
    files,
    totalFilesCount: files.length,
    totalBytes,
    totalPretty: formatPrettyBytes(totalBytes),
    totalSubmissionRefs,
  };
}

/**
 * Preview all student-uploaded files that will be deleted from Supabase Cloud Storage.
 */
export async function previewStudentUploadedFiles(supabase) {
  return scanStudentUploadedFiles(supabase);
}

/**
 * Purge ONLY student-uploaded files from Supabase Storage & assignment_submissions
 * so cloud storage is freed without deleting admin/trainer course materials or question sheets.
 */
export async function cleanStudentUploadedFiles(supabase, options = {}) {
  const scan = await scanStudentUploadedFiles(supabase);
  const selectedKeySet = Array.isArray(options?.keys)
    ? new Set(options.keys)
    : options?.keys instanceof Set
    ? options.keys
    : null;

  const targetFiles = selectedKeySet
    ? scan.files.filter((f) => selectedKeySet.has(f.key))
    : scan.files;

  let removedFilesCount = 0;
  let freedBytes = 0;
  const byBucket = new Map();
  const submissionIdsToClear = [];

  for (const file of targetFiles) {
    if (!byBucket.has(file.bucket)) byBucket.set(file.bucket, []);
    byBucket.get(file.bucket).push(file.path);
    submissionIdsToClear.push(...file.submissionIds);
    freedBytes += Number(file.sizeBytes || 0);
  }

  for (const [bucket, paths] of byBucket.entries()) {
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { data: removed, error: remErr } = await supabase.storage.from(bucket).remove(chunk);
      if (!remErr) {
        removedFilesCount += Array.isArray(removed) ? removed.length : chunk.length;
      }
    }
  }

  let clearedSubmissionsCount = 0;
  const uniqueSubIds = Array.from(new Set(submissionIdsToClear));
  if (uniqueSubIds.length > 0) {
    for (let i = 0; i < uniqueSubIds.length; i += 200) {
      const chunk = uniqueSubIds.slice(i, i + 200);
      const { data: updatedSubs, error: clearErr } = await supabase
        .from("assignment_submissions")
        .update({ file_path: null })
        .in("id", chunk)
        .select("id");
      if (clearErr) throw clearErr;
      clearedSubmissionsCount += updatedSubs?.length ?? 0;
    }
  } else if (!selectedKeySet) {
    const { data: updatedSubs, error: clearErr } = await supabase
      .from("assignment_submissions")
      .update({ file_path: null })
      .not("file_path", "is", null)
      .select("id");
    if (clearErr) throw clearErr;
    clearedSubmissionsCount = updatedSubs?.length ?? 0;
  }

  return {
    success: true,
    removedFilesCount,
    clearedSubmissionsCount,
    freedBytes,
    freedPretty: formatPrettyBytes(freedBytes),
  };
}

/**
 * Clean & purge attached file storage from Supabase Storage and DB tables
 */
export async function cleanAllFileStorage(supabase) {
  if (!supabase) throw new Error("Supabase client is not available.");

  let removedFilesCount = 0;
  let clearedMaterialsCount = 0;
  let clearedSubmissionsCount = 0;

  // 1. Remove specific files referenced in course_materials
  try {
    const { data: mats } = await supabase
      .from("course_materials")
      .select("id, file_path")
      .not("file_path", "is", null);

    if (mats && mats.length > 0) {
      for (const mat of mats) {
        if (!mat.file_path || mat.file_path.startsWith("data:") || mat.file_path.startsWith("http")) continue;
        let bucket = "course-materials";
        let cleanPath = mat.file_path.replace(/^course-materials:|^assignment-files:/, "");
        if (mat.file_path.startsWith("assignment-files:")) bucket = "assignment-files";
        try {
          const { error: remErr } = await supabase.storage.from(bucket).remove([cleanPath]);
          if (!remErr) removedFilesCount++;
        } catch (e) {
          console.warn("Storage removal warning for material file:", cleanPath, e);
        }
      }
    }
  } catch (err) {
    console.warn("Table scan for course_materials files:", err);
  }

  // 2. Remove specific files referenced in assignment_submissions
  try {
    const { data: subs } = await supabase
      .from("assignment_submissions")
      .select("id, file_path")
      .not("file_path", "is", null);

    if (subs && subs.length > 0) {
      for (const sub of subs) {
        if (!sub.file_path || sub.file_path.startsWith("data:") || sub.file_path.startsWith("http")) continue;
        let bucket = "assignment-files";
        let cleanPath = sub.file_path.replace(/^course-materials:|^assignment-files:/, "");
        if (sub.file_path.startsWith("course-materials:")) bucket = "course-materials";
        try {
          const { error: remErr } = await supabase.storage.from(bucket).remove([cleanPath]);
          if (!remErr) removedFilesCount++;
        } catch (e) {
          console.warn("Storage removal warning for submission file:", cleanPath, e);
        }
      }
    }
  } catch (err) {
    console.warn("Table scan for assignment_submissions files:", err);
  }

  // 3. Helper to recursively list and purge all files inside a bucket
  async function purgeBucketRecursively(bucketName, folder = "") {
    try {
      const { data: items, error } = await supabase.storage.from(bucketName).list(folder, { limit: 1000 });
      if (error || !items) return;

      for (const item of items) {
        const itemPath = folder ? `${folder}/${item.name}` : item.name;
        if (item.id === null || !item.metadata) {
          // Folder: recurse into subfolder
          await purgeBucketRecursively(bucketName, itemPath);
        } else {
          // File: delete
          const { error: delErr } = await supabase.storage.from(bucketName).remove([itemPath]);
          if (!delErr) removedFilesCount++;
        }
      }

      // Also batch-remove top-level items if any remain
      const topLevelPaths = items.map((i) => (folder ? `${folder}/${i.name}` : i.name));
      if (topLevelPaths.length > 0) {
        await supabase.storage.from(bucketName).remove(topLevelPaths);
      }
    } catch (e) {
      console.warn(`Purge bucket ${bucketName} error:`, e);
    }
  }

  await purgeBucketRecursively("course-materials");
  await purgeBucketRecursively("assignment-files");

  // 4. Nullify file_path and reset file_size in course_materials
  try {
    const { data, error } = await supabase
      .from("course_materials")
      .update({ file_path: null, file_size: 0 })
      .not("file_path", "is", null);

    if (!error) clearedMaterialsCount = data?.length ?? 1;
  } catch (err) {
    console.warn("Table cleanup for course_materials:", err);
  }

  // 5. Nullify file_path in assignment_submissions
  try {
    const { data, error } = await supabase
      .from("assignment_submissions")
      .update({ file_path: null })
      .not("file_path", "is", null);

    if (!error) clearedSubmissionsCount = data?.length ?? 1;
  } catch (err) {
    console.warn("Table cleanup for assignment_submissions:", err);
  }

  // 6. Invoke SQL RPC if configured in Supabase
  try {
    await supabase.rpc("clean_database_file_storage");
  } catch (rpcErr) {
    console.warn("RPC clean_database_file_storage not found or failed:", rpcErr);
  }

  return {
    success: true,
    removedFilesCount,
    clearedMaterialsCount,
    clearedSubmissionsCount,
  };
}
