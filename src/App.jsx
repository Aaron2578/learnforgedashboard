import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Code2,
  Database,
  FileSpreadsheet,
  FileText,
  Gamepad2,
  GraduationCap,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Search,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import ToastPopup from "./components/ToastPopup.jsx";
import BackToTopButton from "./components/BackToTopButton.jsx";
import ColorModeToggle from "./components/ColorModeToggle.jsx";
import { InstallAppButton } from "./components/InstallAppBanner.jsx";
import FestivalBanner from "./components/FestivalBanner.jsx";
import LoadingSkeleton from "./components/LoadingSkeleton.jsx";
import { useFestivalTheme } from "./lib/festivalTheme.js";
import { getSubmissionFileName } from "./lib/driveUtils.js";
import { lazyWithRetry } from "./lib/lazyWithRetry.js";
import { loadReadNotificationKeys, markNotificationKeysRead } from "./lib/notificationSync.js";

const AdminPortalView = lazyWithRetry(() => import("./portal/AdminPortalView.jsx"));
const AdminManagementView = lazyWithRetry(() => import("./portal/AdminManagementView.jsx"));
const AdminDriveView = lazyWithRetry(() => import("./portal/AdminDriveView.jsx"));
const AdminCredentialsView = lazyWithRetry(() => import("./components/AdminCredentialsView.jsx"));
const AdminCalendarView = lazyWithRetry(() => import("./components/AdminCalendarView.jsx"));
const AdminReportsView = lazyWithRetry(() => import("./components/AdminReportsView.jsx"));
const AdminStorageView = lazyWithRetry(() => import("./components/AdminStorageView.jsx"));
const ActivityQuizManager = lazyWithRetry(() => import("./components/ActivityQuizManager.jsx"));
const TrainerPortal = lazyWithRetry(() => import("./portal/TrainerPortal.jsx"));
const StudentPortal = lazyWithRetry(() => import("./portal/StudentPortal.jsx"));
const OnlineCompiler = lazyWithRetry(() => import("./components/OnlineCompiler.jsx"));

const NAV_ITEMS = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Students", icon: Users },
  { label: "Trainers", icon: GraduationCap },
  { label: "Credentials", icon: KeyRound, adminOnly: true },
  { label: "Reviews", icon: Star },
  { label: "Courses", icon: BookOpen },
  { label: "Internships", icon: Briefcase },
  { label: "Syllabus", icon: FileText },
  { label: "Drive & Files", icon: HardDrive },
  { label: "Storage", icon: Database, adminOnly: true },
  { label: "Attendance", icon: ClipboardCheck },
  { label: "Tasks", icon: CheckCircle2 },
  { label: "Notes", icon: FileText },
  { label: "Reports", icon: BarChart3 },
  { label: "Assignments", icon: FileSpreadsheet },
  { label: "Tests", icon: CheckCircle2 },
  { group: "Instruction" },
  { label: "Code Lab", icon: Code2 },
  { label: "Trainer Dashboard", icon: GraduationCap },
  { label: "Student Dashboard", icon: BookOpen },
  { label: "Quiz & Activity", icon: Gamepad2, adminOnly: true },
  { group: "Community" },
  { label: "Calendar", icon: CalendarDays },
  { label: "Messages", icon: MessageSquare },
];

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading flex flex-col md:flex-row md:items-end md:justify-between gap-4">
      <div className="min-w-0">
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="heading-actions flex flex-wrap gap-2 w-full md:w-auto">{action}</div>}
    </div>
  );
}

function getInitialAdminView() {
  try {
    const hash = window.location.hash.replace("#", "").toLowerCase();
    if (hash) {
      if (hash === "student-credentials" || hash === "trainer-credentials" || hash === "credentials") {
        return "Credentials";
      }
      if (hash === "activity-quizzes" || hash === "activity-settings" || hash === "quiz-activity") {
        return "Quiz & Activity";
      }
      const match = NAV_ITEMS.find((item) => item.label && item.label.toLowerCase().replace(/[^a-z0-9]/g, "-") === hash);
      if (match) return match.label;
    }
    const saved = localStorage.getItem("admin_active_view");
    if (saved === "Student Credentials" || saved === "Trainer Credentials") {
      return "Credentials";
    }
    if (saved === "Activity Quizzes" || saved === "Activity Settings") {
      return "Quiz & Activity";
    }
    if (saved && NAV_ITEMS.some((item) => item.label === saved)) {
      return saved;
    }
  } catch {}
  return "Overview";
}

function getInitialCredentialRole() {
  try {
    const hash = window.location.hash.replace("#", "").toLowerCase();
    if (hash === "trainer-credentials") return "trainer";
    const saved = localStorage.getItem("admin_active_view");
    if (saved === "Trainer Credentials") return "trainer";
  } catch {}
  return "student";
}

function App({ user, profile, supabase, onSignOut }) {
  useFestivalTheme();
  const [notifications, setNotifications] = useState([]);
  const readNotifKeysRef = useRef(new Set());
  const [activeView, setActiveView] = useState(getInitialAdminView);
  const [credentialRole, setCredentialRole] = useState(getInitialCredentialRole);
  const [query, setQuery] = useState("");
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [storageStats, setStorageStats] = useState(null);
  const [pendingDownloadsCount, setPendingDownloadsCount] = useState(0);
  const [ungradedUploadsCount, setUngradedUploadsCount] = useState(0);
  const notificationRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;

    const pushUploadNotification = async (submissionRow, showToastAlert = false) => {
      if (!submissionRow?.id || !submissionRow?.file_path) return;
      const notifId = `upload-${submissionRow.id}-${submissionRow.submitted_at || "v1"}`;
      const fileName = getSubmissionFileName(submissionRow.file_path, "Assignment file");

      let studentLabel = "A student";
      let assignmentLabel = "an assignment";
      try {
        const [stRes, asRes] = await Promise.all([
          submissionRow.student_id
            ? supabase.from("profiles").select("full_name, email").eq("id", submissionRow.student_id).maybeSingle()
            : Promise.resolve({ data: null }),
          submissionRow.assignment_id
            ? supabase.from("assignments").select("title").eq("id", submissionRow.assignment_id).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        if (stRes?.data) studentLabel = stRes.data.full_name || stRes.data.email || studentLabel;
        if (asRes?.data?.title) assignmentLabel = asRes.data.title;
      } catch {}

      const timeStr = submissionRow.submitted_at
        ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
            new Date(submissionRow.submitted_at)
          )
        : "Just now";

      setNotifications((current) => {
        if (current.some((n) => n.id === notifId)) return current;
        const nextNotif = {
          id: notifId,
          title: "Student File Uploaded",
          body: `${studentLabel} uploaded “${fileName}” for ${assignmentLabel}`,
          time: timeStr,
          read: readNotifKeysRef.current.has(notifId),
          targetView: "Drive & Files",
        };
        return [nextNotif, ...current].slice(0, 40);
      });

      if (showToastAlert) {
        setToast(`New upload: ${studentLabel} uploaded “${fileName}” to storage.`);
      }
    };

    const fetchTelemetry = () => {
      if (user?.id) {
        loadReadNotificationKeys(supabase, user.id, "admin_read_notif_ids").then((readSet) => {
          readNotifKeysRef.current = readSet;
          setNotifications((current) =>
            current.map((n) => (readSet.has(n.id) ? { ...n, read: true } : n))
          );
        });
      }
      supabase.rpc("get_database_storage_stats").then(({ data, error }) => {
        if (!error && data) setStorageStats(data);
      });
      supabase
        .from("download_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .then(({ count, error }) => {
          if (!error && typeof count === "number") setPendingDownloadsCount(count);
        });
      supabase
        .from("assignment_submissions")
        .select("id, assignment_id, student_id, file_path, submitted_at, graded_at")
        .not("file_path", "is", null)
        .order("submitted_at", { ascending: false })
        .limit(20)
        .then(({ data: uploadRows, error }) => {
          if (!error && Array.isArray(uploadRows)) {
            setUngradedUploadsCount(uploadRows.filter((u) => !u.graded_at).length);
            uploadRows.slice(0, 6).forEach((row) => {
              if (!row.graded_at) pushUploadNotification(row, false);
            });
          }
        });
    };

    fetchTelemetry();

    const channel = supabase
      .channel("app-telemetry-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "download_requests" }, () => fetchTelemetry())
      .on("postgres_changes", { event: "*", schema: "public", table: "assignment_submissions" }, (payload) => {
        fetchTelemetry();
        const row = payload?.new;
        if (
          row?.file_path &&
          (payload.eventType === "INSERT" || (payload.eventType === "UPDATE" && payload.old?.file_path !== row.file_path))
        ) {
          pushUploadNotification(row, true);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, activeView]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    function closePopover(event) {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) setNotificationOpen(false);
    }
    document.addEventListener("mousedown", closePopover);
    return () => document.removeEventListener("mousedown", closePopover);
  }, []);

  const searchLabel = {
    Overview: "Search students by ID, name, or email...",
    Students: "Search students by ID, name, or email...",
    Trainers: "Search trainers...",
    Credentials: "Search student or trainer ID, name, course, or timing...",
    Reviews: "Search student reviews, trainer, designation...",
    Courses: "Search courses...",
    Internships: "Search internships or interns...",
    Storage: "Search storage files, materials, submissions...",
    Attendance: "Search students...",
    Tasks: "Search tasks...",
    Notes: "Search notes...",
    Reports: "Search reports...",
    Assignments: "Search assignments...",
    Tests: "Search tests...",
    Calendar: "Search events...",
    Messages: "Search student messages...",
  }[activeView];

  function changeView(view) {
    let nextView = view;
    if (view === "Student Credentials") {
      setCredentialRole("student");
      nextView = "Credentials";
    } else if (view === "Trainer Credentials") {
      setCredentialRole("trainer");
      nextView = "Credentials";
    }
    setActiveView(nextView);
    try {
      localStorage.setItem("admin_active_view", nextView);
      window.location.hash = nextView.toLowerCase().replace(/[^a-z0-9]/g, "-");
    } catch {}
    setQuery("");
    setMobileNavOpen(false);
    setNotificationOpen(false);
  }

  function markAllRead() {
    const ids = notifications.map((item) => item.id).filter(Boolean);
    ids.forEach((id) => readNotifKeysRef.current.add(id));
    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
    void markNotificationKeysRead(supabase, user?.id, ids, "admin_read_notif_ids");
  }

  const isAdmin = profile?.role === "superuser" || profile?.role === "admin";
  const visibleNavItems = useMemo(() => NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin), [isAdmin]);

  function renderCredentials() {
    return (
      <AdminCredentialsView
        initialRole={credentialRole}
        supabase={supabase}
        profile={profile}
        query={query}
        onToast={setToast}
      />
    );
  }

  function renderReports() {
    return <AdminReportsView supabase={supabase} query={query} onToast={setToast} />;
  }

  function renderCalendar() {
    return <AdminCalendarView supabase={supabase} user={user} query={query} onToast={setToast} />;
  }

  function renderAdminPortalView() {
    return <AdminPortalView key={activeView} view={activeView} supabase={supabase} user={user} query={query} onToast={setToast} />;
  }

  function renderAdminManagementView() {
    return (
      <AdminManagementView
        key={activeView}
        view={activeView}
        supabase={supabase}
        user={user}
        query={query}
        onToast={setToast}
        onNavigate={changeView}
      />
    );
  }

  function renderAdminDriveView() {
    return <AdminDriveView key={activeView} supabase={supabase} user={user} query={query} onToast={setToast} />;
  }

  function renderStorageView() {
    return <AdminStorageView key={activeView} supabase={supabase} query={query} onToast={setToast} />;
  }

  function renderCodeLabView() {
    return (
      <>
        <PageHeading
          eyebrow="IT Practice Environment"
          title="Code Lab & Online Compiler"
          description="Practice and demonstrate Python, Java, C/C++, SQL, Data Analytics, React JSX, Web Dev, Unit Testing, and BI Visuals."
        />
        <OnlineCompiler roleLabel="Administrator" supabase={supabase} />
      </>
    );
  }

  function renderQuizAndActivity() {
    let initialSubTab = "quizzes";
    try {
      const hash = window.location.hash.replace("#", "").toLowerCase();
      const saved = localStorage.getItem("admin_active_view");
      if (hash === "activity-settings" || saved === "Activity Settings") {
        initialSubTab = "settings";
      }
    } catch {}
    return (
      <ActivityQuizManager
        supabase={supabase}
        user={user}
        canManageAll={isAdmin}
        showGlobalSettingsTab={true}
        initialSubTab={initialSubTab}
        onToast={setToast}
      />
    );
  }

  function renderTrainerPortalView() {
    return (
      <Suspense fallback={<main className="p-4 sm:p-8 max-w-6xl mx-auto"><LoadingSkeleton variant="overview" label="Loading Trainer Dashboard…" /></main>}>
        <TrainerPortal
          user={user}
          profile={profile}
          supabase={supabase}
          onSignOut={() => changeView("Overview")}
          onExitToAdmin={() => changeView("Overview")}
          isAdminPreview={true}
        />
      </Suspense>
    );
  }

  function renderStudentPortalView() {
    return (
      <Suspense fallback={<main className="p-4 sm:p-8 max-w-6xl mx-auto"><LoadingSkeleton variant="overview" label="Loading Student Dashboard…" /></main>}>
        <StudentPortal
          user={user}
          profile={profile}
          supabase={supabase}
          onSignOut={() => changeView("Overview")}
          onExitToAdmin={() => changeView("Overview")}
          isAdminPreview={true}
        />
      </Suspense>
    );
  }

  const viewContent = {
    Overview: renderAdminManagementView,
    Students: renderAdminManagementView,
    Trainers: renderAdminManagementView,
    Credentials: renderCredentials,
    Reviews: renderAdminManagementView,
    Courses: renderAdminManagementView,
    Internships: renderAdminManagementView,
    Syllabus: renderAdminManagementView,
    "Code Lab": renderCodeLabView,
    "Drive & Files": renderAdminDriveView,
    Storage: renderStorageView,
    Attendance: renderAdminManagementView,
    Tasks: renderAdminManagementView,
    Notes: renderAdminManagementView,
    "Trainer Dashboard": renderTrainerPortalView,
    "Student Dashboard": renderStudentPortalView,
    "Quiz & Activity": renderQuizAndActivity,
    Reports: renderReports,
    Calendar: renderCalendar,
    Assignments: renderAdminPortalView,
    Tests: renderAdminPortalView,
    Messages: renderAdminPortalView,
  };

  if (activeView === "Trainer Dashboard") {
    return renderTrainerPortalView();
  }
  if (activeView === "Student Dashboard") {
    return renderStudentPortalView();
  }

  return (
    <div className="app-shell admin-app">
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? "mobile-open" : ""}`} aria-label="Main navigation">
        {mobileNavOpen && (
          <button className="drawer-close icon-button" type="button" aria-label="Close navigation menu" onClick={() => setMobileNavOpen(false)}>
            <X size={16} />
          </button>
        )}
        <button className="brand" type="button" onClick={() => changeView("Overview")} aria-label="LearnForge home">
          <span className="brand-mark"><Sparkles size={21} /></span>
          <span className="brand-copy"><strong>LearnForge</strong><small>Learning together</small></span>
        </button>
        <nav className="side-nav">
          {visibleNavItems.map((item) => {
            const driveAlerts = pendingDownloadsCount + ungradedUploadsCount;
            return item.group ? (
              <div className="nav-label" key={item.group}>{item.group}</div>
            ) : (
              <button
                className={`nav-link ${activeView === item.label ? "active" : ""}`}
                type="button"
                key={item.label}
                onClick={() => changeView(item.label)}
                aria-current={activeView === item.label ? "page" : undefined}
                title={item.label}
              >
                <item.icon className="nav-icon" size={18} />
                <span>{item.label}</span>
                {item.label === "Drive & Files" && driveAlerts > 0 && (
                  <span className="nav-count" title={`${ungradedUploadsCount} student uploads, ${pendingDownloadsCount} download requests`}>
                    {driveAlerts}
                  </span>
                )}
                {item.label === "Assignments" && ungradedUploadsCount > 0 && (
                  <span className="nav-count" title={`${ungradedUploadsCount} ungraded student file upload(s)`}>
                    {ungradedUploadsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-spacer" />
        {storageStats && (
          <div
            className="sidebar-storage-badge"
            onClick={() => changeView("Storage")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") changeView("Storage");
            }}
            style={{ cursor: "pointer" }}
            title={`Database: ${storageStats.db_used_pretty} used of ${storageStats.db_quota_pretty} — Click to manage Storage`}
          >
            <div className="storage-badge-top">
              <span><Database size={13} /> Available space</span>
              <strong>{storageStats.db_available_pretty}</strong>
            </div>
            <div className="storage-meter">
              <div className="storage-meter-fill" style={{ width: `${Math.max(2, storageStats.db_used_percent)}%` }} />
            </div>
          </div>
        )}
        <div className="help-card">
          <span className="help-icon"><CircleAlert size={16} /></span>
          <strong>Need a hand?</strong>
          <p>Our support team is here to help you make the most of LearnForge.</p>
          <a href="mailto:support@learnforge.example">Contact support <ArrowRight size={12} /></a>
        </div>
        <div className="profile">
          <span className="profile-avatar">
            {(profile?.full_name || "AM").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
          </span>
          <span className="profile-copy">
            <strong>{profile?.full_name || "Administrator"}</strong>
            <small>Admin</small>
          </span>
        </div>
        <button className="signout-button" type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out">
          <LogOut size={15} /><span>Sign out</span>
        </button>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu icon-button" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Toggle navigation">
              <Menu size={18} />
            </button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{activeView}</strong></div>
          </div>
          <div className="top-actions">
            <label className="search-box">
              <Search size={15} />
              <input
                ref={searchInputRef}
                type="search"
                aria-label={searchLabel}
                placeholder={searchLabel}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  className="trainer-search-clear-btn"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  <X size={12} />
                </button>
              ) : (
                <kbd>⌘ K</kbd>
              )}
            </label>
            <InstallAppButton className="topbar-theme-btn" />
            <ColorModeToggle className="topbar-theme-btn" />
            <div className="notification-wrap" ref={notificationRef}>
              <button
                className="icon-button notification-button"
                type="button"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                aria-expanded={notificationOpen}
                onClick={() => setNotificationOpen((open) => !open)}
              >
                <Bell size={16} />
                {unreadCount > 0 && <span className="notification-dot" />}
              </button>
              {notificationOpen && (
                <div className="notification-popover">
                  <div className="popover-heading">
                    <strong>Notifications</strong>
                    <button type="button" onClick={markAllRead} disabled={!unreadCount}>Mark all read</button>
                  </div>
                  {notifications.map((item) => (
                    <div
                      className={`notification-item ${item.read ? "read" : ""}`}
                      key={item.id}
                      style={item.targetView ? { cursor: "pointer" } : undefined}
                      onClick={() => {
                        readNotifKeysRef.current.add(item.id);
                        setNotifications((current) =>
                          current.map((n) => (n.id === item.id ? { ...n, read: true } : n))
                        );
                        void markNotificationKeysRead(supabase, user?.id, [item.id], "admin_read_notif_ids");
                        if (item.targetView) changeView(item.targetView);
                      }}
                    >
                      <span className="notification-symbol"><Bell size={14} /></span>
                      <span><strong>{item.title}</strong><span>{item.body}</span><small>{item.time}</small></span>
                      {!item.read && <i className="unread-dot" />}
                    </div>
                  ))}
                  {!notifications.length && <div className="empty-state">You’re all caught up.</div>}
                </div>
              )}
            </div>
            <span className="top-avatar" title={profile?.email || user?.email}>
              {(profile?.full_name || "AM").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
            </span>
          </div>
        </header>

        <nav className="admin-mobile-quicknav" aria-label="Quick section navigation">
          {visibleNavItems.filter((item) => !item.group).map((item) => {
            const badgeCount =
              item.label === "Drive & Files"
                ? pendingDownloadsCount + ungradedUploadsCount
                : item.label === "Assignments"
                ? ungradedUploadsCount
                : 0;
            return (
              <button
                key={`admin-mobile-pill-${item.label}`}
                type="button"
                className={`admin-quicknav-pill ${activeView === item.label ? "active" : ""}`}
                onClick={() => changeView(item.label)}
                aria-current={activeView === item.label ? "page" : undefined}
              >
                <span className="festive-tab-icon"><item.icon size={14} /></span>
                <span>{item.label}</span>
                {badgeCount > 0 && <span className="admin-quicknav-badge">{badgeCount}</span>}
              </button>
            );
          })}
        </nav>

        <div className={`content ${activeView === "Code Lab" ? "code-lab-content" : ""}`} key={activeView}>
          {activeView !== "Trainer Portal" && activeView !== "Student Portal" && (
            <FestivalBanner role="admin" compact={true} showReminder={false} />
          )}
          <Suspense fallback={<LoadingSkeleton variant="overview" label={`Loading ${activeView}…`} />}>
            {(viewContent[activeView] || renderAdminManagementView)()}
          </Suspense>
        </div>
      </main>
      <ToastPopup message={toast} onDismiss={() => setToast("")} />
      <BackToTopButton />
    </div>
  );
}

export default App;
