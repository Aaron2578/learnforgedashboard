# LearnForge Dashboard — Complete System Documentation

**Project Name:** `learnforge-dashboard` (`v1.0.0`)  
**Type:** React + Vite Academic Administration, Assessment, Coding Lab & Learning Portal (Installable PWA)  
**Backend:** Supabase (PostgreSQL + Row-Level Security + Realtime + Storage + Deno Edge Functions)

---

## 1. High-Level Overview

LearnForge is a multi-role academic management and student learning platform built for technical training institutes (covering both IT Software/Analytics tracks and SAP Functional/ABAP tracks). It unifies student administration, encrypted credential management, course delivery, daily attendance, file storage governance, proctored assessments, interactive coding labs, and trainer feedback inside one installable web application.

```mermaid
flowchart LR
    Browser["Installable Web App (React 18 + Vite PWA)"] --> Auth["AuthGate Role Router"]
    Auth -->|"admin / superuser"| Admin["Admin Portal (App.jsx + Admin Views)"]
    Auth -->|"trainer"| Trainer["Trainer Portal (TrainerPortal.jsx)"]
    Auth -->|"student"| Student["Student Portal (StudentPortal.jsx)"]

    Admin & Trainer & Student --> SupaDB["Supabase Postgres + RLS + RPCs"]
    Admin & Trainer & Student --> SupaRT["Supabase Realtime"]
    Admin & Trainer & Student --> SupaStore["Supabase Storage (course-materials, assignment-files)"]

    Admin --> FnAdmin["Edge Fn: admin-actions"]
    Admin & Trainer --> FnCred["Edge Fn: student-credentials"]
    Student & Trainer & Admin --> FnRunner["Edge Fn: code-runner"]
    Student --> FnGrade["Edge Fn: grade-built-in-activity"]
```

---

## 2. Technology Stack

| Layer | Technologies Used |
| --- | --- |
| **Frontend Framework** | React `18.3.1`, React DOM `18.3.1`, Vite `6.0.5` |
| **Styling & UI** | Tailwind CSS `4.3.5` (`@tailwindcss/vite`), Custom CSS theme tokens, `lucide-react` `0.468.0` icons |
| **Code Lab Runtimes** | `@uiw/react-codemirror`, `@codemirror/lang-{python,java,cpp,sql,javascript,html,css}`, `@codemirror/theme-one-dark`, `sql.js`, `JSCPP`, `@live-codes/java-wasm`, `sucrase` |
| **PDF & Exports** | `jspdf` `4.2.1` (PDF Scorecards), custom CSV & Excel SpreadsheetML exporters |
| **Backend & Database** | `@supabase/supabase-js` `2.118.0`, PostgreSQL migrations, RLS policies, Deno Edge Functions |
| **PWA & Offline Shell** | `public/site.webmanifest`, `public/sw.js`, `public/offline.html`, PNG icons (`192x192`, `512x512`, maskable, `180x180`) |
| **Automated Testing** | `vitest` `5.1.2` (`npm test` runs `vitest run`) |

---

## 3. Project Folder Structure

```text
learnforgedashboard/
├── index.html                        # Pre-paint theme script, PWA meta & manifest links
├── package.json                      # Scripts (dev, build, preview, test, create:superuser)
├── vite.config.js                    # Vite build, chunk splitting & Node shims for JSCPP
├── vercel.json / netlify.toml        # SPA rewrites, security headers & /sw.js cache rules
├── public/
│   ├── sw.js                         # Service Worker (network-first navigation, static cache)
│   ├── offline.html                  # Offline fallback screen
│   ├── site.webmanifest              # Standalone app manifest & shortcuts
│   └── icons/                        # PNG launcher & Apple touch icons
├── scripts/
│   └── create-superuser.mjs          # Local admin/superuser provisioning script
├── src/
│   ├── main.jsx                      # App entry: ErrorBoundary, SavingOverlay, InstallAppBanner
│   ├── App.jsx                       # Admin shell, navigation, telemetry & portal preview switcher
│   ├── portal/
│   │   ├── AuthGate.jsx              # Split sign-in/sign-up screen & lazy role routing
│   │   ├── StudentPortal.jsx         # Student workspace (learning, labs, exams, submissions)
│   │   ├── TrainerPortal.jsx         # Trainer workspace (sessions, grading, attendance, quizzes)
│   │   ├── AdminManagementView.jsx   # Overview KPIs, students, trainers, courses, attendance, tasks
│   │   ├── AdminPortalView.jsx       # Assignments, tests, proctored evaluation & messaging
│   │   ├── AdminDriveView.jsx        # Materials Drive, syllabus, permission requests & uploads
│   │   └── sections/                 # Modular subcomponents (e.g., TrainerNotificationMenu.jsx)
│   ├── components/                   # Reusable modals, views, compiler, exam runner & PWA UI
│   └── lib/                          # Utilities, Supabase client, validation, storage & unit tests
└── supabase/
    ├── migrations/                   # 87 timestamped SQL schema, RLS & RPC migrations
    └── functions/                    # 4 Edge Functions (admin-actions, code-runner, etc.)
```

---

## 4. User Roles & Portal Capabilities

### A. Authentication & Role Routing (`src/portal/AuthGate.jsx`)
- Supports Sign In and Student Self-Registration (`profiles` role defaults to `student`, starting in pending state until approved by an administrator).
- Syncs newly entered passwords into the AES-GCM encrypted credential vault via `student-credentials`.
- Lazy-loads `App.jsx` (`admin` / `superuser`), `TrainerPortal.jsx` (`trainer`), and `StudentPortal.jsx` (`student`) via `lazyWithRetry.js` to keep startup bundles lightweight.

### B. Administrator / Superuser Portal
Admins access all operational modules from the collapsible sidebar and top search bar (`Ctrl/Cmd + K`), plus full preview switches for **Trainer Dashboard** and **Student Dashboard**:

1. **Overview (`AdminManagementView.jsx`)**: Real-time KPI summary cards with timestamp footers, active cohorts, pending requests badges, attendance summaries, and filtered drill-downs.
2. **Students & Trainers (`AdminManagementView.jsx`)**:
   - Create, batch-invite (up to 25 emails), approve/suspend, assign trainers, mark class completion (`set_student_classes_completed`), enable/disable trainer rating permissions, and delete accounts.
   - Partition students by cohort status (`Current`, `Remaining`, `Completed`).
3. **Credentials Vault (`AdminCredentialsView.jsx`)**: View `.edu.in` or login IDs, reveal decrypted passwords on demand, copy credentials, and reset passwords for students or trainers via `student-credentials`.
4. **Courses, Internships & Syllabus**: Manage IT (`TMIT*`), SAP (`TMSAP*`), and Internship (`TMINT*`) courses, link coursework items directly to courses, and upload syllabi.
5. **Notes, Tasks, Assignments & Tests (`CourseDrilldownShell.jsx`, `AdminWorkForms.jsx`, `AdminPortalView.jsx`)**:
   - Two-step drill-down UI: **Course Cards Grid → Course Workspace** segmented by Notes, Assignments, Tests, and Tasks.
   - **Assignments:** Attach question files/links, toggle Cloud Storage upload retention (`store_submission_in_storage`) and submission mode (`file`, `link`, `both`), target specific students, evaluate submissions, and record grades/feedback.
   - **Proctored Tests:** JSON MCQ exam builder or external test link, timer, pass percentage, webcam check toggle, tab-switch violation tracking, mark visibility toggle (`show_marks`), and attempt review/grading.
6. **Quiz & Activity (`ActivityQuizManager.jsx`, `StudentActivitySettings.jsx`)**:
   - Unified manager for **Activity Quizzes** (strict JSON validator requiring 1–50 items, unique `id`s, exact 3 options per item, and draft/publish state + live preview runner) and **Activity Settings** (enable/disable Activity tab, timer, pass threshold, camera, tab detection, result visibility).
7. **Drive, Files & Storage Governance (`AdminDriveView.jsx`, `AdminStorageView.jsx`)**:
   - Manage course materials, approve/revoke download permissions (`download_requests`, `assignment_download_permissions`), and inspect database storage usage (`get_database_storage_stats`).
   - Preview and selectively purge student-uploaded files (`storageCleanup.js`) while preserving official admin/trainer materials and question papers.
8. **Attendance, Calendar & Reports (`AdminCalendarView.jsx`, `AdminReportsView.jsx`, `AttendanceCalendar.jsx`)**:
   - Weekday (Mon–Sat) vs. Weekend (Sat–Sun) student schedules (`isScheduledAttendanceDay`), holiday tagging fallback (`[HOLIDAY]`), trainer check-in/out logs, leave tracking, and CSV/Excel SpreadsheetML exports.
9. **Festival Themes & Dark Mode (`festivalTheme.js`, `colorMode.js`)**:
   - Admin-controlled global campus themes stored in `campus_theme_settings`: `christmas`, `new_year`, `pongal`, `republic_day`, `holi`, `independence_day`, `diwali`, synced across all portals.

### C. Trainer Portal (`src/portal/TrainerPortal.jsx`)
- **Daily Session Tracker (`TrainerSessionToggleButton.jsx`)**: Clock in/out, view live running session timer, record Week Off / Leave notes, and view session history.
- **Coursework Management:** Publish and edit Notes, Tasks, Assignments, Materials, Tests, and Activity Quizzes linked to courses and assigned students.
- **Student Upload Alerts (`TrainerNotificationMenu.jsx`)**: Bell popover notifies trainers of student assignment uploads with 1-click navigation to **Materials & Drive → Student Upload**, synced cross-device via `portal_notification_reads`.
- **Gradebook & Attendance:** Mark daily attendance with holiday support, grade uploaded student work (`SubmissionEvaluationModal`), review exam attempts, and inspect public feedback reviews (`TrainerProfileReviewsModal.jsx`).

### D. Student Portal (`src/portal/StudentPortal.jsx`)
- **Course-Isolated Learning Hub:** Sees enrolled courses, assigned notes/tasks, syllabus PDFs (strictly filtered to enrolled courses), downloadable materials (via permission approval flow), and real-time updates/messages.
- **Assignments & Auto-Lock on File Submit:** Upload coursework files up to 10 MB into `assignment-files` storage (`<student_id>/<assignment_id>/...`), submit links, or submit directly from **Code Lab**. Uploaded files close the assignment for student tampering while keeping it viewable.
- **Proctored Exams & PDF Scorecards (`ProctoredExamRunner.jsx`, `scoreCardPdf.js`):** Real-time countdown timer, tab-switch counter, optional camera feed check, instant score display (when enabled), and generated PDF scorecard (`LF-CERT-*`).
- **IT Code Lab (`OnlineCompiler.jsx`):**
  - Restricted to IT/Data/Web/Programming tracks (course recommendations via `getCourseLabRecommendations`).
  - Supports **11 interactive modes**: `python`, `java`, `c`, `cpp`, `sql`, `data-analytics`, `bi-studio`, `web`, `react`, `javascript`, and `testing`.
  - Features starter templates, dark/light CodeMirror editor, Stdin input, CSV dataset analytics & matplotlib charts, SQLite WASM schema browser, live sandboxed Web/React preview, Full View mode, and **Submit to Assignment**.
- **SAP & Activity Practice (`StudentActivityView.jsx`):**
  - 5 built-in 8-question SAP activities (`transaction-codes`, `process-flow`, `data-detective`, `abap-logic`, `module-match`) graded server-side via the `grade-built-in-activity` Edge Function (answer keys are stripped from client JS).
  - Admin/Trainer custom JSON activity quizzes graded server-side via the `submit_activity_quiz_attempt` RPC.

---

## 5. Supabase Backend & Security Model

### Edge Functions (`supabase/functions/`)
1. **`admin-actions`**: Authenticated admin operations (invite/create/approve students, delete accounts, send assignment/test reminder emails via SendGrid if configured).
2. **`student-credentials`**: AES-GCM encrypted password storage (`PASSWORD_ENCRYPTION_KEY`), credential reveal, and admin/trainer password reset.
3. **`code-runner`**: Authenticated cloud execution relay supporting C, C++, Java, Python, JavaScript, and SQL.
4. **`grade-built-in-activity`**: Authenticated JWT-verified grading endpoint holding canonical answers for the 5 built-in SAP activities.

### Database Highlights (`supabase/migrations/`)
- **Core Tables:** `profiles`, `courses`, `course_enrollments`, `trainer_students`, `trainer_sessions`, `attendance_records`, `student_notes`, `course_materials`, `material_recipients`, `download_requests`, `assignments`, `assignment_recipients`, `assignment_download_permissions`, `assignment_submissions`, `assessments`, `assessment_recipients`, `assessment_attempts`, `conversations`, `messages`, `student_notifications`, `portal_notification_reads`, `trainer_reviews`, `campus_theme_settings`, `student_activity_quizzes`, `student_activity_quiz_attempts`.
- **Key Safeguards:**
  - `student_assessment_questions` view and `submit_activity_quiz_attempt` RPC prevent exposing answer keys on student-facing reads.
  - RLS check constraints enforce per-student file ownership in `assignment-files` storage paths and admin/trainer role scoping.
  - Query diagnostic helper (`src/lib/queryDiagnostics.js`) logs and reports failed data queries instead of silently dropping errors.

---

## 6. Installable Progressive Web App (PWA)

- **Manifest & Icons:** Configured via `public/site.webmanifest` and PNG icons (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`).
- **Service Worker (`public/sw.js`):** Caches the app shell and static hashed bundles while bypassing Supabase REST/Auth/Realtime/Edge Function traffic and serving `public/offline.html` if the network is unreachable.
- **Install & Update UI (`src/lib/pwaInstall.js`, `src/components/InstallAppBanner.jsx`):** Captures `beforeinstallprompt` for 1-click desktop/Android installation, shows a Safari **Add to Home Screen** guide on iOS/iPadOS, displays header `Install App` buttons across portals, and notifies users when a new deployed version is ready.

---

## 7. Setup, Environment & Verification Commands

### Environment Variables (`.env.local`)
- `VITE_SUPABASE_URL` — Public Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Public publishable/anon key
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPERUSER_PASSWORD` — Local setup script only (`npm run create:superuser`), remove service-role key before deployment.

### Commands
| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite development server (`--host` for LAN testing) |
| `npm test` | Run Vitest unit suite (`17 passed (17)` verified in `src/lib/__tests__/learnforge.test.js`) |
| `npm run build` | Build optimized & code-split production bundle into `dist/` |
| `npm run preview` | Preview built PWA locally with Service Worker active |
| `npm run create:superuser` | Provision the primary superuser account locally |

### Pending Production Sync Items (When Deploying Latest Changes)
1. Push SQL migration `supabase/migrations/20261231000000_cross_device_notifications.sql` so `portal_notification_reads` syncs across devices.
2. Deploy Edge Function `supabase/functions/grade-built-in-activity` so built-in SAP activities grade against the server endpoint.
3. If camera-proctored exams are enabled on Vercel, change `camera=()` to `camera=(self)` inside `vercel.json` `Permissions-Policy`.
