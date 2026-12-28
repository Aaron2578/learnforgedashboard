import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { fetchCourseEnrollmentsSafe, fetchStudentProfilesSafe } from "../lib/courseUtils.js";
import { downloadCsv, downloadExcel, formatStudentCode } from "../lib/exportUtils.js";
import { getFunctionErrorMessage } from "../lib/functionErrors.js";
import LoadingSkeleton from "./LoadingSkeleton.jsx";
import KpiTimestampFooter from "./KpiTimestampFooter.jsx";
import { useSavingOverlay } from "../lib/savingOverlay.js";

const DEFAULT_CREDENTIAL_PASSWORD = "LearnForge@123";

function formatAccountCode(account, savedCode, role) {
  if (savedCode && String(savedCode).trim()) return String(savedCode).trim();
  if (role === "trainer") {
    const raw = String(account?.id || "").replace(/-/g, "").slice(0, 8).toUpperCase();
    return raw ? `TRN-${raw}` : "TRN-USR";
  }
  return formatStudentCode(account, savedCode);
}

export default function AdminCredentialsView({
  supabase,
  profile,
  initialRole = "student",
  query = "",
  onToast = () => {},
}) {
  const isAdmin = profile?.role === "superuser" || profile?.role === "admin";
  const [targetRole, setTargetRole] = useState(initialRole === "trainer" ? "trainer" : "student");

  useEffect(() => {
    setTargetRole(initialRole === "trainer" ? "trainer" : "student");
  }, [initialRole]);

  const [accounts, setAccounts] = useState([]);
  const [metadataMap, setMetadataMap] = useState({});
  const [decryptedPasswords, setDecryptedPasswords] = useState({});
  const [coursesById, setCoursesById] = useState({});
  const [accountCoursesMap, setAccountCoursesMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [localSearch, setLocalSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // all | approved | pending
  const [courseFilter, setCourseFilter] = useState("all");
  const [revealAll, setRevealAll] = useState(false);
  const [revealedIds, setRevealedIds] = useState(() => new Set());
  const [revealingId, setRevealingId] = useState("");
  const [bulkRevealing, setBulkRevealing] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const [copiedFieldKey, setCopiedFieldKey] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState(() => new Date());

  // Edit / set password modal state
  const [editingAccount, setEditingAccount] = useState(null);
  const [formCode, setFormCode] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useSavingOverlay(saving, "Saving credentials…");

  const roleLabel = targetRole === "trainer" ? "Trainer" : "Student";
  const roleLabelPlural = targetRole === "trainer" ? "Trainers" : "Students";

  const loadData = useCallback(async () => {
    if (!supabase || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    setRevealAll(false);
    setRevealedIds(new Set());
    setDecryptedPasswords({});

    try {
      const profilesPromise =
        targetRole === "trainer"
          ? supabase
              .from("profiles")
              .select("id, email, full_name, is_approved, timing, created_at")
              .eq("role", "trainer")
              .order("full_name", { ascending: true })
          : fetchStudentProfilesSafe(supabase, { orderBy: "full_name", ascending: true });

      const [accountsRes, coursesRes, enrollmentsRes, vaultRes] = await Promise.all([
        profilesPromise,
        supabase.from("courses").select("id, name, code, trainer_id"),
        targetRole === "student" ? fetchCourseEnrollmentsSafe(supabase) : Promise.resolve({ data: [] }),
        supabase.functions.invoke("student-credentials", {
          body: { action: "list_metadata", targetRole },
        }),
      ]);

      if (accountsRes.error) throw accountsRes.error;
      setAccounts(accountsRes.data || []);

      const nextCoursesById = {};
      for (const c of coursesRes.data || []) {
        nextCoursesById[c.id] = c;
      }
      setCoursesById(nextCoursesById);

      const nextAccountCourses = {};
      if (targetRole === "trainer") {
        for (const c of coursesRes.data || []) {
          if (!c.trainer_id) continue;
          if (!nextAccountCourses[c.trainer_id]) nextAccountCourses[c.trainer_id] = [];
          nextAccountCourses[c.trainer_id].push(c);
        }
      } else {
        for (const enr of enrollmentsRes.data || []) {
          if (!nextAccountCourses[enr.student_id]) nextAccountCourses[enr.student_id] = [];
          const course = nextCoursesById[enr.course_id];
          if (course) nextAccountCourses[enr.student_id].push(course);
        }
      }
      setAccountCoursesMap(nextAccountCourses);

      if (vaultRes.error || vaultRes.data?.error) {
        const msg = vaultRes.error
          ? await getFunctionErrorMessage(vaultRes.error)
          : vaultRes.data?.error;
        throw new Error(msg || `Could not load ${targetRole} credentials.`);
      }

      setMetadataMap(vaultRes.data?.metadata || {});
      setLastUpdatedAt(new Date());
    } catch (err) {
      setLoadError(err?.message || `Failed to load ${targetRole} credentials.`);
    } finally {
      setLoading(false);
    }
  }, [supabase, isAdmin, targetRole]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!supabase || !isAdmin) return undefined;
    const vaultTable = targetRole === "trainer" ? "trainer_credentials" : "student_credentials";
    const channel = supabase
      .channel(`admin-${targetRole}-credentials-sync`)
      .on("postgres_changes", { event: "*", schema: "public", table: vaultTable }, () => {
        loadData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        loadData();
      })
      .subscribe();

    const onFocus = () => {
      if (document.visibilityState === "visible") loadData();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [supabase, isAdmin, targetRole, loadData]);

  const effectiveSearch = (localSearch || query || "").trim().toLowerCase();

  const courseOptions = useMemo(() => {
    return Object.values(coursesById).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [coursesById]);

  const enrichedRows = useMemo(() => {
    return accounts.map((account) => {
      const meta = metadataMap[account.id];
      const accountCode = formatAccountCode(account, meta?.code || meta?.studentCode, targetRole);
      const assignedCourses = accountCoursesMap[account.id] || [];
      const courseNames = assignedCourses.map((c) => c.name).filter(Boolean).join(", ");
      const hasPassword = Boolean(meta?.hasPassword);
      return {
        ...account,
        accountCode,
        hasPassword,
        decryptedPassword: decryptedPasswords[account.id] ?? "",
        credentialUpdatedAt: meta?.updatedAt || null,
        assignedCourses,
        courseNames,
      };
    });
  }, [accounts, metadataMap, accountCoursesMap, decryptedPasswords, targetRole]);

  const filteredRows = useMemo(() => {
    return enrichedRows.filter((row) => {
      if (statusFilter === "approved" && !row.is_approved) return false;
      if (statusFilter === "pending" && row.is_approved) return false;
      if (courseFilter !== "all") {
        const hasCourse = row.assignedCourses.some((c) => c.id === courseFilter);
        if (!hasCourse) return false;
      }
      if (!effectiveSearch) return true;
      const haystack = [
        row.accountCode,
        row.id,
        row.full_name,
        row.email,
        row.courseNames,
        row.timing,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (haystack.includes(effectiveSearch)) return true;
      const compactSearch = effectiveSearch.replace(/[\s-]+/g, "");
      return compactSearch.length >= 2 && haystack.replace(/[\s-]+/g, "").includes(compactSearch);
    });
  }, [enrichedRows, statusFilter, courseFilter, effectiveSearch]);

  const recordedCount = useMemo(
    () => enrichedRows.filter((r) => r.hasPassword).length,
    [enrichedRows]
  );

  const unsetAccounts = useMemo(
    () => enrichedRows.filter((r) => !r.hasPassword),
    [enrichedRows]
  );

  if (!isAdmin) {
    return (
      <section className="card data-panel full-panel">
        <div className="empty-state">
          <ShieldAlert size={28} />
          <h3>Restricted to Administrators</h3>
          <p>Only Campus Administrators can view or export login credentials.</p>
        </div>
      </section>
    );
  }

  function isRowRevealed(id) {
    return (revealAll || revealedIds.has(id)) && Boolean(decryptedPasswords[id]);
  }

  async function toggleRowReveal(row) {
    if (isRowRevealed(row.id)) {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setDecryptedPasswords((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      return;
    }

    setRevealingId(row.id);
    try {
      const { data, error } = await supabase.functions.invoke("student-credentials", {
        body: { action: "reveal_password", targetRole, userId: row.id },
      });
      if (error || data?.error) {
        const msg = error ? await getFunctionErrorMessage(error) : data?.error;
        throw new Error(msg || `Could not load ${targetRole} password.`);
      }
      setDecryptedPasswords((prev) => ({ ...prev, [row.id]: data.password || "" }));
      setRevealedIds((prev) => new Set(prev).add(row.id));
    } catch (err) {
      onToast(err?.message || "Failed to show password.");
    } finally {
      setRevealingId("");
    }
  }

  async function toggleAllReveal() {
    if (revealAll) {
      setRevealAll(false);
      setRevealedIds(new Set());
      setDecryptedPasswords({});
      return;
    }

    const idsToDecrypt = filteredRows.filter((r) => r.hasPassword).map((r) => r.id);
    if (!idsToDecrypt.length) {
      onToast("No set passwords match the current filter yet.");
      return;
    }

    setBulkRevealing(true);
    try {
      const { data, error } = await supabase.functions.invoke("student-credentials", {
        body: { action: "reveal_bulk", targetRole, userIds: idsToDecrypt },
      });
      if (error || data?.error) {
        const msg = error ? await getFunctionErrorMessage(error) : data?.error;
        throw new Error(msg || `Could not load ${targetRole} passwords.`);
      }
      setDecryptedPasswords(data.passwords || {});
      setRevealAll(true);
      setRevealedIds(new Set(Object.keys(data.passwords || {})));
    } catch (err) {
      onToast(err?.message || "Failed to show passwords.");
    } finally {
      setBulkRevealing(false);
    }
  }

  async function copyRowCredentials(row) {
    try {
      let plain = "";
      if (row.hasPassword) {
        if (decryptedPasswords[row.id]) {
          plain = decryptedPasswords[row.id];
        } else {
          const { data, error } = await supabase.functions.invoke("student-credentials", {
            body: { action: "reveal_password", targetRole, userId: row.id },
          });
          if (error || data?.error) {
            const msg = error ? await getFunctionErrorMessage(error) : data?.error;
            throw new Error(msg || "Could not load password to copy.");
          }
          plain = data.password || "";
        }
      }

      const text = `${roleLabel} ID: ${row.accountCode}\nName: ${row.full_name || roleLabel}\nEmail: ${row.email || ""}\nPassword: ${plain || "(Not set)"}`;
      await navigator.clipboard.writeText(text);
      setCopiedId(row.id);
      onToast(`Copied credentials for ${row.full_name || row.email}`);
      setTimeout(() => setCopiedId((prev) => (prev === row.id ? "" : prev)), 2000);
    } catch (err) {
      onToast(err?.message || "Could not copy credentials.");
    }
  }

  async function copyFieldValue(label, value, fieldKey, rowForPassword = null) {
    try {
      let textToCopy = String(value ?? "");
      if (rowForPassword && rowForPassword.hasPassword) {
        if (decryptedPasswords[rowForPassword.id]) {
          textToCopy = decryptedPasswords[rowForPassword.id];
        } else {
          const { data, error } = await supabase.functions.invoke("student-credentials", {
            body: { action: "reveal_password", targetRole, userId: rowForPassword.id },
          });
          if (error || data?.error) {
            const msg = error ? await getFunctionErrorMessage(error) : data?.error;
            throw new Error(msg || "Could not load password to copy.");
          }
          textToCopy = data.password || "";
          setDecryptedPasswords((prev) => ({ ...prev, [rowForPassword.id]: textToCopy }));
        }
      }
      if (!textToCopy) {
        onToast(`No ${label.toLowerCase()} available to copy.`);
        return;
      }
      await navigator.clipboard.writeText(textToCopy);
      setCopiedFieldKey(fieldKey);
      onToast(`Copied ${label}!`);
      setTimeout(() => setCopiedFieldKey((prev) => (prev === fieldKey ? "" : prev)), 1800);
    } catch (err) {
      onToast(err?.message || `Could not copy ${label.toLowerCase()}.`);
    }
  }

  function openEditModal(row) {
    setEditingAccount(row);
    setFormCode(row.accountCode || "");
    setFormPassword(row.hasPassword ? "" : DEFAULT_CREDENTIAL_PASSWORD);
    setShowModalPassword(false);
    setModalError("");
  }

  async function handleApplyDefaultToUnset() {
    if (!unsetAccounts.length) return;
    setBulkRevealing(true);
    try {
      const entries = unsetAccounts.map((row) => ({
        userId: row.id,
        code: row.accountCode,
        password: DEFAULT_CREDENTIAL_PASSWORD,
      }));
      const { data, error } = await supabase.functions.invoke("student-credentials", {
        body: { action: "bulk_set_passwords", targetRole, entries },
      });
      if (error || data?.error) {
        const msg = error ? await getFunctionErrorMessage(error) : data?.error;
        throw new Error(msg || "Could not assign default password.");
      }
      const updatedSet = new Set(data.updatedIds || []);
      const nextMeta = {};
      for (const id of updatedSet) {
        const match = entries.find((e) => e.userId === id);
        nextMeta[id] = {
          code: match?.code || null,
          hasPassword: true,
          updatedAt: new Date().toISOString(),
        };
      }
      setMetadataMap((prev) => ({ ...prev, ...nextMeta }));
      onToast(`Set default password (${DEFAULT_CREDENTIAL_PASSWORD}) for ${updatedSet.size} ${targetRole}(s).`);
    } catch (err) {
      onToast(err?.message || "Failed to apply default password.");
    } finally {
      setBulkRevealing(false);
    }
  }

  async function handleSaveCredential(event) {
    event.preventDefault();
    if (!editingAccount) return;
    if (!formPassword || formPassword.length < 6) {
      setModalError("Password must be at least 6 characters.");
      return;
    }

    setSaving(true);
    setModalError("");
    try {
      const { data, error } = await supabase.functions.invoke("student-credentials", {
        body: {
          action: "set_user_password",
          targetRole,
          userId: editingAccount.id,
          password: formPassword,
          code: formCode.trim(),
        },
      });
      if (error || data?.error) {
        const msg = error ? await getFunctionErrorMessage(error) : data?.error;
        throw new Error(msg || `Could not save ${targetRole} password.`);
      }

      setMetadataMap((prev) => ({
        ...prev,
        [editingAccount.id]: {
          code: formCode.trim() || prev[editingAccount.id]?.code || null,
          hasPassword: true,
          updatedAt: new Date().toISOString(),
        },
      }));
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(editingAccount.id);
        return next;
      });
      setDecryptedPasswords((prev) => {
        const next = { ...prev };
        delete next[editingAccount.id];
        return next;
      });

      onToast(`Password updated for ${editingAccount.full_name || editingAccount.email}`);
      setEditingAccount(null);
    } catch (err) {
      setModalError(err?.message || `Could not save ${targetRole} credentials.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearPassword(row) {
    if (!row?.id || !row.hasPassword) return;
    try {
      const { data, error } = await supabase.functions.invoke("student-credentials", {
        body: { action: "clear_password", targetRole, userId: row.id },
      });
      if (error || data?.error) {
        const msg = error ? await getFunctionErrorMessage(error) : data?.error;
        throw new Error(msg || "Could not remove stored password.");
      }
      setMetadataMap((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setDecryptedPasswords((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      onToast(`Removed stored password for ${row.full_name || row.email}`);
    } catch (err) {
      onToast(err?.message || "Could not remove stored password.");
    }
  }

  async function handleExport(format) {
    if (!filteredRows.length) {
      onToast(`No matching ${targetRole} credentials to export.`);
      return;
    }
    const idsWithPassword = filteredRows.filter((r) => r.hasPassword).map((r) => r.id);

    setBulkRevealing(true);
    try {
      let exportedPasswords = {};
      if (idsWithPassword.length > 0) {
        const { data, error } = await supabase.functions.invoke("student-credentials", {
          body: { action: "reveal_bulk", targetRole, userIds: idsWithPassword },
        });
        if (error || data?.error) {
          const msg = error ? await getFunctionErrorMessage(error) : data?.error;
          throw new Error(msg || `Could not load ${targetRole} credentials for export.`);
        }
        exportedPasswords = data.passwords || {};
      }

      const header = [
        `${roleLabel} ID`,
        "Full Name",
        "Email",
        "Course(s)",
        "Shift / Batch Timing",
        "Status",
        "Password",
        "Credential Updated",
      ];
      const body = filteredRows.map((row) => [
        row.accountCode,
        row.full_name || `Unnamed ${roleLabel}`,
        row.email || "",
        row.courseNames || "Unassigned",
        row.timing || "Default",
        row.is_approved ? "Approved" : "Pending",
        exportedPasswords[row.id] || (row.hasPassword ? "Unavailable" : "Not set"),
        row.credentialUpdatedAt ? new Date(row.credentialUpdatedAt).toLocaleString("en-IN") : "—",
      ]);
      const rows = [header, ...body];
      const stamp = new Date().toISOString().slice(0, 10);
      const prefix = targetRole === "trainer" ? "learnforge-trainer-credentials" : "learnforge-student-credentials";

      if (format === "csv") {
        downloadCsv(`${prefix}-${stamp}.csv`, rows);
        onToast(`Exported ${filteredRows.length} ${targetRole} credential row(s) to CSV.`);
      } else {
        downloadExcel(`${prefix}-${stamp}.xls`, `${roleLabel} Credentials`, rows);
        onToast(`Exported ${filteredRows.length} ${targetRole} credential row(s) to Excel.`);
      }
    } catch (err) {
      onToast(err?.message || "Export failed.");
    } finally {
      setBulkRevealing(false);
    }
  }

  return (
    <div className="admin-credentials-root">
      <div className="page-heading flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Admin Security Vault</div>
          <h1>Credentials</h1>
          <p>
            Manage Student and Trainer IDs, names, and login passwords in one place. Restricted strictly to Administrators.
          </p>
        </div>
        <div className="heading-actions credentials-heading-actions flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center gap-2 w-full xl:w-auto xl:justify-end">
          <div
            className="cal-view-switcher flex w-full lg:w-auto"
            role="group"
            aria-label="Credential directory type"
          >
            <button
              type="button"
              className={`cal-view-btn flex-1 lg:flex-none justify-center whitespace-nowrap ${
                targetRole === "student" ? "active" : ""
              }`}
              onClick={() => setTargetRole("student")}
            >
              <Users size={14} /> Student Credentials
            </button>
            <button
              type="button"
              className={`cal-view-btn flex-1 lg:flex-none justify-center whitespace-nowrap ${
                targetRole === "trainer" ? "active" : ""
              }`}
              onClick={() => setTargetRole("trainer")}
            >
              <GraduationCap size={14} /> Trainer Credentials
            </button>
          </div>
          <div className="credentials-export-grid grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            {unsetAccounts.length > 0 && (
              <button
                type="button"
                className="button col-span-2 sm:col-span-1 justify-center whitespace-nowrap"
                disabled={bulkRevealing}
                onClick={handleApplyDefaultToUnset}
                title={`Set default password (${DEFAULT_CREDENTIAL_PASSWORD}) for all unset ${roleLabelPlural.toLowerCase()}`}
              >
                <KeyRound size={14} /> Set Default Password ({unsetAccounts.length})
              </button>
            )}
            <button
              type="button"
              className="button col-span-2 sm:col-span-1 justify-center whitespace-nowrap"
              disabled={bulkRevealing}
              onClick={toggleAllReveal}
              title={revealAll ? "Hide all passwords" : "Show all passwords"}
            >
              {revealAll ? <EyeOff size={14} /> : <Eye size={14} />}
              {bulkRevealing ? "Loading…" : revealAll ? "Hide All Passwords" : "Show All Passwords"}
            </button>
            <button
              type="button"
              className="button justify-center whitespace-nowrap"
              disabled={bulkRevealing}
              onClick={() => handleExport("csv")}
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              className="button primary justify-center whitespace-nowrap"
              disabled={bulkRevealing}
              onClick={() => handleExport("excel")}
            >
              <FileSpreadsheet size={14} /> Export Excel
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="card form-error" style={{ padding: "14px 18px" }} role="alert">
          {loadError}
        </div>
      )}

      <div className="admin-mini-stats-row grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="card admin-mini-stat p-3.5 sm:p-4">
          <span>Total {roleLabelPlural}</span>
          <strong>{accounts.length}</strong>
          <KpiTimestampFooter updatedAt={lastUpdatedAt} />
        </div>
        <div className="card admin-mini-stat p-3.5 sm:p-4">
          <span>Passwords Set</span>
          <strong>{recordedCount}</strong>
          <KpiTimestampFooter updatedAt={lastUpdatedAt} />
        </div>
        <div className="card admin-mini-stat p-3.5 sm:p-4">
          <span>Matching Results</span>
          <strong>{filteredRows.length}</strong>
          <KpiTimestampFooter updatedAt={lastUpdatedAt} />
        </div>
        <div className="card admin-mini-stat p-3.5 sm:p-4">
          <span>Access Policy</span>
          <strong className="admin-mini-stat-badge">
            <ShieldCheck size={14} /> Admin Only
          </strong>
          <KpiTimestampFooter updatedAt={lastUpdatedAt} />
        </div>
      </div>

      <section className="card data-panel full-panel p-3.5 sm:p-5">
        <div className="admin-filter-bar grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5 mb-3">
          <label className="admin-filter-search w-full sm:col-span-2 lg:flex-1 lg:min-w-[220px]">
            <Search size={15} />
            <input
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder={`Search by ${roleLabel} ID, name, email, or course…`}
              aria-label={`Search ${targetRole} credentials`}
            />
          </label>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by approval status">
            {[
              { key: "all", label: `All (${accounts.length})` },
              { key: "approved", label: `Approved (${accounts.filter((a) => a.is_approved).length})` },
              { key: "pending", label: `Pending (${accounts.filter((a) => !a.is_approved).length})` },
            ].map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition border ${
                  statusFilter === pill.key
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <select
            className="admin-filter-select w-full lg:w-auto"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter by course"
          >
            <option value="all">All Courses</option>
            {courseOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.code ? `(${c.code})` : ""}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="button sm:col-span-2 lg:w-auto justify-center"
            onClick={loadData}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} /> Refresh
          </button>
        </div>

        {/* Mobile & Small Tablet Cards (< md) */}
        <div className="md:hidden">
          {loading ? (
            <LoadingSkeleton variant="cards" label={`Loading ${targetRole} credentials…`} />
          ) : filteredRows.length === 0 ? (
            <div className="py-8 text-center text-sm opacity-75">
              No {targetRole} credentials match the current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredRows.map((row) => {
                const revealed = isRowRevealed(row.id);
                const isDecryptingRow = revealingId === row.id;
                const codeKey = `${row.id}-code`;
                const emailKey = `${row.id}-email`;
                const passKey = `${row.id}-pass`;
                return (
                  <article key={row.id} className="cred-mobile-card">
                    <div className="cred-mobile-card-top">
                      <span className="inline-flex items-center gap-1">
                        <span className="cred-id-pill" title={row.id}>
                          {row.accountCode}
                        </span>
                        <button
                          type="button"
                          className="quiet-icon"
                          onClick={() => copyFieldValue(`${roleLabel} ID`, row.accountCode, codeKey)}
                          title={`Copy ${roleLabel} ID`}
                          aria-label={`Copy ${roleLabel} ID`}
                        >
                          {copiedFieldKey === codeKey ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      </span>
                      <span className={`badge ${row.is_approved ? "green" : "amber"}`}>
                        <i aria-hidden="true" />
                        {row.is_approved ? "Approved" : "Pending"}
                      </span>
                    </div>

                    <div className="cred-mobile-card-identity">
                      <strong>{row.full_name || `Unnamed ${roleLabel}`}</strong>
                      <div className="flex items-center gap-1 min-w-0">
                        <small className="truncate">{row.email || "—"}</small>
                        {row.email && (
                          <button
                            type="button"
                            className="quiet-icon shrink-0"
                            onClick={() => copyFieldValue("Email", row.email, emailKey)}
                            title="Copy email"
                            aria-label="Copy email"
                          >
                            {copiedFieldKey === emailKey ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="cred-student-cell">
                      {row.assignedCourses.length > 0 ? (
                        <div className="cred-course-list">
                          {row.assignedCourses.map((c) => (
                            <span key={c.id} className="cred-course-pill">
                              {c.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="cred-course-empty">No course assigned</span>
                      )}
                      {row.timing && (
                        <span className="cred-timing-pill mt-1">
                          <Clock3 size={12} />
                          <span>{row.timing}</span>
                        </span>
                      )}
                    </div>

                    <div className="cred-mobile-password-box">
                      <span className="cred-mobile-password-label">Password</span>
                      <div className="cred-password-cell min-w-0">
                        <code
                          className={`cred-password-value truncate max-w-[155px] ${
                            row.hasPassword ? "" : "is-empty"
                          }`}
                        >
                          {row.hasPassword
                            ? revealed
                              ? row.decryptedPassword
                              : "••••••••"
                            : "Not set"}
                        </code>
                        {row.hasPassword && (
                          <>
                            <button
                              type="button"
                              className="quiet-icon shrink-0"
                              disabled={isDecryptingRow}
                              onClick={() => toggleRowReveal(row)}
                              title={revealed ? "Hide password" : "Show password"}
                              aria-label={revealed ? "Hide password" : "Show password"}
                            >
                              {isDecryptingRow ? (
                                <RefreshCw size={14} className="spin-icon" />
                              ) : revealed ? (
                                <EyeOff size={15} />
                              ) : (
                                <Eye size={15} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="quiet-icon shrink-0"
                              onClick={() => copyFieldValue("Password", "", passKey, row)}
                              title="Copy password"
                              aria-label="Copy password"
                            >
                              {copiedFieldKey === passKey ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="cred-mobile-actions">
                      <button
                        type="button"
                        className="button compact flex-1 justify-center"
                        onClick={() => copyRowCredentials(row)}
                        title={`Copy ${targetRole} credentials`}
                      >
                        {copiedId === row.id ? <Check size={13} /> : <Copy size={13} />}
                        {copiedId === row.id ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        className="button compact primary flex-1 justify-center"
                        onClick={() => openEditModal(row)}
                        title={`Set or reset ${targetRole} password`}
                      >
                        <Pencil size={13} />
                        {row.hasPassword ? "Reset" : "Set Password"}
                      </button>
                      {row.hasPassword && (
                        <button
                          type="button"
                          className="button compact danger"
                          onClick={() => handleClearPassword(row)}
                          title="Remove stored password from list"
                          aria-label="Remove stored password"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop & Tablet Table (>= md) */}
        <div className="table-wrap hidden md:block">
          <table>
            <thead>
              <tr>
                <th>{roleLabel} ID</th>
                <th>{roleLabel} Name &amp; Email</th>
                <th>Course / Timing</th>
                <th>Status</th>
                <th>Password</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: "16px" }}>
                    <LoadingSkeleton variant="table" label={`Loading ${targetRole} credentials…`} />
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "32px" }}>
                    No {targetRole} credentials match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const revealed = isRowRevealed(row.id);
                  const isDecryptingRow = revealingId === row.id;
                  const codeKey = `${row.id}-code`;
                  const emailKey = `${row.id}-email`;
                  const passKey = `${row.id}-pass`;
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="inline-flex items-center gap-1.5">
                          <span className="cred-id-pill" title={row.id}>
                            {row.accountCode}
                          </span>
                          <button
                            type="button"
                            className="quiet-icon"
                            onClick={() => copyFieldValue(`${roleLabel} ID`, row.accountCode, codeKey)}
                            title={`Copy ${roleLabel} ID`}
                            aria-label={`Copy ${roleLabel} ID`}
                          >
                            {copiedFieldKey === codeKey ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="cred-student-cell">
                          <strong>{row.full_name || `Unnamed ${roleLabel}`}</strong>
                          <div className="inline-flex items-center gap-1">
                            <small>{row.email || "—"}</small>
                            {row.email && (
                              <button
                                type="button"
                                className="quiet-icon"
                                onClick={() => copyFieldValue("Email", row.email, emailKey)}
                                title="Copy email"
                                aria-label="Copy email"
                              >
                                {copiedFieldKey === emailKey ? <Check size={12} /> : <Copy size={12} />}
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="cred-student-cell cred-course-timing-cell">
                          {row.assignedCourses.length > 0 ? (
                            <div className="cred-course-list">
                              {row.assignedCourses.map((c) => (
                                <span key={c.id} className="cred-course-pill">
                                  {c.name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="cred-course-empty">No course assigned</span>
                          )}
                          {row.timing && (
                            <span className="cred-timing-pill">
                              <Clock3 size={12} />
                              <span>{row.timing}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${row.is_approved ? "green" : "amber"}`}>
                          <i aria-hidden="true" />
                          {row.is_approved ? "Approved" : "Pending"}
                        </span>
                      </td>
                      <td>
                        <div className="cred-password-cell">
                          <code className={`cred-password-value ${row.hasPassword ? "" : "is-empty"}`}>
                            {row.hasPassword
                              ? revealed
                                ? row.decryptedPassword
                                : "••••••••"
                              : "Not set"}
                          </code>
                          {row.hasPassword && (
                            <>
                              <button
                                type="button"
                                className="quiet-icon"
                                disabled={isDecryptingRow}
                                onClick={() => toggleRowReveal(row)}
                                title={revealed ? "Hide password" : "Show password"}
                                aria-label={revealed ? "Hide password" : "Show password"}
                              >
                                {isDecryptingRow ? (
                                  <RefreshCw size={14} className="spin-icon" />
                                ) : revealed ? (
                                  <EyeOff size={15} />
                                ) : (
                                  <Eye size={15} />
                                )}
                              </button>
                              <button
                                type="button"
                                className="quiet-icon"
                                onClick={() => copyFieldValue("Password", "", passKey, row)}
                                title="Copy password"
                                aria-label="Copy password"
                              >
                                {copiedFieldKey === passKey ? <Check size={12} /> : <Copy size={12} />}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="cred-row-actions">
                          <button
                            type="button"
                            className="button compact"
                            onClick={() => copyRowCredentials(row)}
                            title={`Copy ${targetRole} credentials`}
                          >
                            {copiedId === row.id ? <Check size={13} /> : <Copy size={13} />}
                            {copiedId === row.id ? "Copied" : "Copy"}
                          </button>
                          <button
                            type="button"
                            className="button compact primary"
                            onClick={() => openEditModal(row)}
                            title={`Set or reset ${targetRole} password`}
                          >
                            <Pencil size={13} />
                            {row.hasPassword ? "Reset" : "Set Password"}
                          </button>
                          {row.hasPassword && (
                            <button
                              type="button"
                              className="button compact danger"
                              onClick={() => handleClearPassword(row)}
                              title="Remove stored password from list"
                            >
                              <Trash2 size={13} />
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

      {editingAccount && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditingAccount(null);
          }}
        >
          <div className="modal w-full max-w-[480px] p-4 sm:p-6" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="portal-item-icon assignment shrink-0" style={{ width: "38px", height: "38px" }}>
                  <KeyRound size={18} />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate">Manage {roleLabel} Credential</h2>
                  <p className="truncate">{editingAccount.full_name || editingAccount.email}</p>
                </div>
              </div>
              <button
                type="button"
                className="quiet-icon shrink-0"
                onClick={() => !saving && setEditingAccount(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-form" onSubmit={handleSaveCredential}>
              <label className="form-field">
                <span>{roleLabel} ID / Code</span>
                <input
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  placeholder={targetRole === "trainer" ? "e.g. TRN-2026-001" : "e.g. LF-2026-001"}
                  maxLength={40}
                />
              </label>

              <label className="form-field">
                <span>Login Password (minimum 6 characters)</span>
                <div className="cred-modal-input-row">
                  <input
                    type={showModalPassword ? "text" : "password"}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    minLength={6}
                    required
                    placeholder={`Enter ${targetRole} password`}
                  />
                  <button
                    type="button"
                    className="button compact"
                    onClick={() => setShowModalPassword((prev) => !prev)}
                  >
                    {showModalPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>

              {modalError && (
                <div className="form-error" role="alert">
                  {modalError}
                </div>
              )}

              <div className="form-actions flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  className="button w-full sm:w-auto justify-center"
                  onClick={() => setEditingAccount(null)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="button primary w-full sm:w-auto justify-center" disabled={saving}>
                  <KeyRound size={14} /> {saving ? "Saving…" : "Save Credential"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
