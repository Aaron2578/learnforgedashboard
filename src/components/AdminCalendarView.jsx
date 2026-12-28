import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Filter,
  List,
  MapPin,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useSavingOverlay } from "../lib/savingOverlay.js";

export const CALENDAR_CATEGORIES = [
  { id: "Class Session", label: "Class Session", color: "#4f46e5", bg: "#eef2ff", border: "#c7d2fe", darkColor: "#a5b4fc", darkBg: "rgba(99, 102, 241, 0.2)", darkBorder: "rgba(129, 140, 248, 0.38)" },
  { id: "Lab Session", label: "Lab Session", color: "#0284c7", bg: "#e0f2fe", border: "#bae6fd", darkColor: "#7dd3fc", darkBg: "rgba(14, 165, 233, 0.18)", darkBorder: "rgba(56, 189, 248, 0.38)" },
  { id: "Exam / Assessment", label: "Exam / Assessment", color: "#dc2626", bg: "#fee2e2", border: "#fecaca", darkColor: "#fca5a5", darkBg: "rgba(239, 68, 68, 0.18)", darkBorder: "rgba(248, 113, 113, 0.38)" },
  { id: "Academic Deadline", label: "Academic Deadline", color: "#d97706", bg: "#fef3c7", border: "#fde68a", darkColor: "#fcd34d", darkBg: "rgba(245, 158, 11, 0.18)", darkBorder: "rgba(251, 191, 36, 0.38)" },
  { id: "Workshop / Seminar", label: "Workshop / Seminar", color: "#7c3aed", bg: "#f3e8ff", border: "#ddd6fe", darkColor: "#d8b4fe", darkBg: "rgba(168, 85, 247, 0.2)", darkBorder: "rgba(192, 132, 252, 0.38)" },
  { id: "Faculty Meeting", label: "Faculty Meeting", color: "#059669", bg: "#d1fae5", border: "#a7f3d0", darkColor: "#6ee7b7", darkBg: "rgba(16, 185, 129, 0.18)", darkBorder: "rgba(52, 211, 153, 0.38)" },
  { id: "Campus Event", label: "Campus Event", color: "#334155", bg: "#f1f5f9", border: "#cbd5e1", darkColor: "#cbd5e1", darkBg: "rgba(148, 163, 184, 0.16)", darkBorder: "rgba(148, 163, 184, 0.35)" },
  { id: "Holiday", label: "Holiday", color: "#db2777", bg: "#fce7f3", border: "#fbcfe8", darkColor: "#f9a8d4", darkBg: "rgba(236, 72, 153, 0.18)", darkBorder: "rgba(244, 114, 182, 0.38)" },
];

const CATEGORY_MAP = Object.fromEntries(CALENDAR_CATEGORIES.map((c) => [c.id, c]));

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const noop = () => {};

function toIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeEventIsoDate(rawDate) {
  if (!rawDate) return toIsoDate(new Date());
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  // Handle short strings like "Oct 16"
  const parts = str.split(/\s+/);
  if (parts.length >= 2) {
    const monthIdx = SHORT_MONTHS.findIndex((m) => m.toLowerCase() === parts[0].slice(0, 3).toLowerCase());
    const dayNum = parseInt(parts[1], 10);
    if (monthIdx >= 0 && Number.isFinite(dayNum)) {
      const year = new Date().getFullYear();
      return `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return toIsoDate(parsed);
  return toIsoDate(new Date());
}

function getCategoryStyle(categoryName) {
  return CATEGORY_MAP[categoryName] || CATEGORY_MAP["Campus Event"];
}

function getMondayOfWeek(dateObj) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatReadableDate(isoStr) {
  const [y, m, d] = isoStr.split("-").map(Number);
  if (!y || !m || !d) return isoStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function isMissingTableError(error) {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

const DEFAULT_FALLBACK_EVENTS = [
  {
    id: "evt-1",
    title: "Midterm Review",
    event_date: toIsoDate(new Date()),
    event_time: "09:00 AM",
    location: "Room 304 · Main Hall",
    category: "Exam / Assessment",
    trainer_id: "",
    trainer_name: "Faculty Panel",
    batch: "Morning (09:30 AM - 01:30 PM)",
    description: "Scheduled midterm evaluation and coursework review.",
  },
  {
    id: "evt-2",
    title: "Campus Hiring Drive",
    event_date: toIsoDate(new Date(Date.now() + 2 * 86400000)),
    event_time: "01:00 PM",
    location: "Auditorium B",
    category: "Campus Event",
    trainer_id: "",
    trainer_name: "Placement Cell",
    batch: "All Batches",
    description: "Pre-placement orientation and technical interviews.",
  },
  {
    id: "evt-3",
    title: "SAP & Full Stack Lab Sprint",
    event_date: toIsoDate(new Date(Date.now() + 4 * 86400000)),
    event_time: "10:00 AM",
    location: "Innovation Lab 2",
    category: "Lab Session",
    trainer_id: "",
    trainer_name: "",
    batch: "Full Time (09:30 AM - 06:30 PM)",
    description: "Hands-on coding & ABAP project workshop.",
  },
];

const CALENDAR_STORAGE_KEY = "learnforge_admin_calendar_events_v2";

export default function AdminCalendarView({
  supabase,
  user,
  query = "",
  onToast = noop,
}) {
  const [viewMode, setViewMode] = useState("month"); // "month" | "week" | "agenda"
  const [cursorDate, setCursorDate] = useState(() => new Date());

  const [events, setEvents] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [usingLocalOnly, setUsingLocalOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const [localSearch, setLocalSearch] = useState("");
  const [trainerFilter, setTrainerFilter] = useState("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Modal state for creating/editing an event
  const [editingEvent, setEditingEvent] = useState(null);
  const [saving, setSaving] = useState(false);

  useSavingOverlay(saving, "Saving calendar schedule…");

  const loadCalendarData = useCallback(async () => {
    setLoading(true);
    try {
      const storedRaw = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
      const localStored = storedRaw ? JSON.parse(storedRaw) : null;

      if (!supabase) {
        setEvents(localStored || DEFAULT_FALLBACK_EVENTS);
        setUsingLocalOnly(true);
        setLoading(false);
        return;
      }

      const [trainersRes, studentsRes, coursesRes, eventsRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email, timing")
          .eq("role", "trainer")
          .order("full_name", { ascending: true }),
        supabase
          .from("profiles")
          .select("timing")
          .eq("role", "student")
          .not("timing", "is", null),
        supabase.from("courses").select("id, name, schedule, trainer_id"),
        supabase.from("campus_events").select("*").order("event_date", { ascending: true }),
      ]);

      const trainerList = trainersRes.data || [];
      setTrainers(trainerList);

      const trainerLookup = Object.fromEntries(trainerList.map((t) => [t.id, t]));

      const batchSet = new Set([
        "All Batches",
        "Full Time (09:30 AM - 06:30 PM)",
        "Morning (09:30 AM - 01:30 PM)",
        "Afternoon (01:30 PM - 06:30 PM)",
        "Evening (05:00 PM - 07:00 PM)",
      ]);
      for (const s of studentsRes.data || []) {
        if (s.timing && s.timing.trim()) batchSet.add(s.timing.trim());
      }
      for (const c of coursesRes.data || []) {
        if (c.schedule && c.schedule.trim()) batchSet.add(c.schedule.trim());
        if (c.name && c.name.trim()) batchSet.add(c.name.trim());
      }

      if (eventsRes.error) {
        if (isMissingTableError(eventsRes.error)) {
          setUsingLocalOnly(true);
          onToast("Shared calendar events are unavailable because the campus_events table is missing. Apply the latest database migration to enable shared calendar storage.");
          const fallbackList = (localStored || DEFAULT_FALLBACK_EVENTS).map((e) => ({
            ...e,
            event_date: normalizeEventIsoDate(e.event_date || e.date),
          }));
          setEvents(fallbackList);
          for (const ev of fallbackList) {
            if (ev.batch) batchSet.add(ev.batch);
          }
        } else {
          throw eventsRes.error;
        }
      } else {
        setUsingLocalOnly(false);
        const rows = (eventsRes.data || []).map((ev) => ({
          ...ev,
          event_date: normalizeEventIsoDate(ev.event_date),
          trainer_name:
            ev.trainer_name ||
            (ev.trainer_id ? trainerLookup[ev.trainer_id]?.full_name || "" : ""),
        }));
        setEvents(rows);
        for (const ev of rows) {
          if (ev.batch) batchSet.add(ev.batch);
        }
      }

      setBatches(Array.from(batchSet).sort((a, b) => a.localeCompare(b)));
    } catch (err) {
      onToast(err?.message || "Could not load calendar events.");
    } finally {
      setLoading(false);
    }
  }, [supabase, onToast]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  // Persist local copy when in fallback mode
  useEffect(() => {
    if (usingLocalOnly && events.length >= 0) {
      try {
        window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(events));
      } catch {}
    }
  }, [usingLocalOnly, events]);

  const effectiveSearch = (localSearch || query || "").trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    return events
      .filter((ev) => {
        if (categoryFilter !== "all" && (ev.category || "Campus Event") !== categoryFilter) {
          return false;
        }
        if (trainerFilter !== "all") {
          const matchesTrainerId = ev.trainer_id === trainerFilter;
          const selectedTrainer = trainers.find((t) => t.id === trainerFilter);
          const matchesTrainerName =
            selectedTrainer &&
            (ev.trainer_name || "").toLowerCase() === (selectedTrainer.full_name || "").toLowerCase();
          if (!matchesTrainerId && !matchesTrainerName && trainerFilter !== "unassigned") return false;
          if (trainerFilter === "unassigned" && (ev.trainer_id || ev.trainer_name)) return false;
        }
        if (batchFilter !== "all") {
          if ((ev.batch || "") !== batchFilter) return false;
        }
        if (!effectiveSearch) return true;
        const text = [
          ev.title,
          ev.location,
          ev.category,
          ev.trainer_name,
          ev.batch,
          ev.description,
          ev.event_date,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return text.includes(effectiveSearch);
      })
      .sort((a, b) => {
        const dCmp = (a.event_date || "").localeCompare(b.event_date || "");
        if (dCmp !== 0) return dCmp;
        return (a.event_time || "").localeCompare(b.event_time || "");
      });
  }, [events, categoryFilter, trainerFilter, batchFilter, effectiveSearch, trainers]);

  const eventsByDate = useMemo(() => {
    const map = {};
    for (const ev of filteredEvents) {
      const key = normalizeEventIsoDate(ev.event_date);
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [filteredEvents]);

  const todayIso = toIsoDate(new Date());

  const monthGridDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startMonday = getMondayOfWeek(firstOfMonth);
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const cellDate = new Date(startMonday.getFullYear(), startMonday.getMonth(), startMonday.getDate() + i);
      cells.push({
        date: cellDate,
        iso: toIsoDate(cellDate),
        inCurrentMonth: cellDate.getMonth() === month,
      });
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const startMonday = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startMonday.getFullYear(), startMonday.getMonth(), startMonday.getDate() + i);
      return {
        date: d,
        iso: toIsoDate(d),
        label: WEEKDAYS[i],
        dayNum: d.getDate(),
        monthShort: SHORT_MONTHS[d.getMonth()],
      };
    });
  }, [cursorDate]);

  const periodLabel = useMemo(() => {
    if (viewMode === "month") {
      return `${MONTH_NAMES[cursorDate.getMonth()]} ${cursorDate.getFullYear()}`;
    }
    if (viewMode === "week") {
      const start = weekDays[0]?.date;
      const end = weekDays[6]?.date;
      if (!start || !end) return "";
      const startStr = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
      const endStr = `${SHORT_MONTHS[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
      return `${startStr} – ${endStr}`;
    }
    return `Schedule Agenda (${filteredEvents.length} events)`;
  }, [viewMode, cursorDate, weekDays, filteredEvents.length]);

  function navigatePeriod(direction) {
    setCursorDate((prev) => {
      if (viewMode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
      }
      if (viewMode === "week") {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + direction * 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
    });
  }

  function openCreateModal(defaultIsoDate = todayIso) {
    setEditingEvent({
      isNew: true,
      title: "",
      event_date: defaultIsoDate,
      event_time: "10:00 AM",
      location: "",
      category: "Class Session",
      trainer_id: trainerFilter !== "all" && trainerFilter !== "unassigned" ? trainerFilter : "",
      trainer_name: "",
      batch: batchFilter !== "all" ? batchFilter : "All Batches",
      description: "",
    });
  }

  function openEditModal(ev) {
    setEditingEvent({
      ...ev,
      isNew: false,
      event_date: normalizeEventIsoDate(ev.event_date),
    });
  }

  async function handleSaveEvent(e) {
    e.preventDefault();
    if (!editingEvent?.title?.trim()) return;
    setSaving(true);
    try {
      const matchedTrainer = trainers.find((t) => t.id === editingEvent.trainer_id);
      const payload = {
        title: editingEvent.title.trim(),
        event_date: normalizeEventIsoDate(editingEvent.event_date),
        event_time: (editingEvent.event_time || "").trim(),
        location: (editingEvent.location || "").trim(),
        category: editingEvent.category || "Class Session",
        trainer_id: editingEvent.trainer_id || null,
        trainer_name: matchedTrainer?.full_name || (editingEvent.trainer_name || "").trim(),
        batch: (editingEvent.batch || "").trim(),
        description: (editingEvent.description || "").trim(),
        created_by: user?.id || null,
      };

      if (usingLocalOnly || !supabase) {
        if (editingEvent.isNew) {
          const newItem = { ...payload, id: `local-${Date.now()}` };
          setEvents((prev) => [...prev, newItem]);
          onToast(`Added "${payload.title}" to Calendar.`);
        } else {
          setEvents((prev) =>
            prev.map((item) => (item.id === editingEvent.id ? { ...item, ...payload } : item))
          );
          onToast(`Updated "${payload.title}".`);
        }
        setEditingEvent(null);
        return;
      }

      if (editingEvent.isNew) {
        const { data, error } = await supabase
          .from("campus_events")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;
        setEvents((prev) => [...prev, data]);
        onToast(`Added "${payload.title}" to Calendar.`);
      } else {
        const { data, error } = await supabase
          .from("campus_events")
          .update(payload)
          .eq("id", editingEvent.id)
          .select("*")
          .single();
        if (error) throw error;
        setEvents((prev) => prev.map((item) => (item.id === editingEvent.id ? data : item)));
        onToast(`Updated "${payload.title}".`);
      }
      setEditingEvent(null);
    } catch (err) {
      onToast(err?.message || "Failed to save calendar event.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEvent(ev) {
    if (!ev?.id) return;
    setSaving(true);
    try {
      if (!usingLocalOnly && supabase) {
        const { error } = await supabase.from("campus_events").delete().eq("id", ev.id);
        if (error) throw error;
      }
      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      onToast(`Removed "${ev.title}".`);
      setEditingEvent(null);
    } catch (err) {
      onToast(err?.message || "Failed to remove event.");
    } finally {
      setSaving(false);
    }
  }

  function clearFilters() {
    setLocalSearch("");
    setTrainerFilter("all");
    setBatchFilter("all");
    setCategoryFilter("all");
  }

  const hasActiveFilters =
    Boolean(localSearch) ||
    trainerFilter !== "all" ||
    batchFilter !== "all" ||
    categoryFilter !== "all";

  return (
    <div className="admin-calendar-root">
      <div className="page-heading flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">Academic Schedule</div>
          <h1>Calendar</h1>
          <p>
            Month, Week, and Agenda planning with color-coded categories, trainer assignments, and batch filters.
          </p>
        </div>
        <div className="heading-actions calendar-heading-actions flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-2 w-full lg:w-auto">
          <div className="cal-view-switcher grid grid-cols-3 md:flex md:flex-nowrap w-full md:w-auto" role="group" aria-label="Calendar view mode">
            <button
              type="button"
              className={`cal-view-btn justify-center ${viewMode === "month" ? "active" : ""}`}
              onClick={() => setViewMode("month")}
            >
              <CalendarDays size={14} /> Month
            </button>
            <button
              type="button"
              className={`cal-view-btn justify-center ${viewMode === "week" ? "active" : ""}`}
              onClick={() => setViewMode("week")}
            >
              <CalendarIcon size={14} /> Week
            </button>
            <button
              type="button"
              className={`cal-view-btn justify-center ${viewMode === "agenda" ? "active" : ""}`}
              onClick={() => setViewMode("agenda")}
            >
              <List size={14} /> Agenda
            </button>
          </div>
          <button type="button" className="button primary w-full md:w-auto justify-center" onClick={() => openCreateModal(todayIso)}>
            <Plus size={14} /> Add event
          </button>
        </div>
      </div>

      {/* Filters & Category Legend */}
      <section className="card cal-controls-card">
        <div className="cal-filter-row grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:flex xl:flex-wrap xl:items-center gap-2.5">
          <label className="admin-filter-search w-full sm:col-span-2 lg:col-span-1 xl:flex-1 xl:min-w-[220px]">
            <Search size={15} />
            <input
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search events, locations, trainers…"
              aria-label="Search calendar events"
            />
          </label>

          <select
            className="admin-filter-select"
            value={trainerFilter}
            onChange={(e) => setTrainerFilter(e.target.value)}
            aria-label="Filter events by trainer"
          >
            <option value="all">All Trainers</option>
            <option value="unassigned">Unassigned / General</option>
            {trainers.map((t) => (
              <option key={t.id} value={t.id}>
                Trainer: {t.full_name || t.email}
              </option>
            ))}
          </select>

          <select
            className="admin-filter-select"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            aria-label="Filter events by batch"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b} value={b}>
                Batch: {b}
              </option>
            ))}
          </select>

          <select
            className="admin-filter-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter events by category"
          >
            <option value="all">All Categories</option>
            {CALENDAR_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button type="button" className="button compact" onClick={clearFilters}>
              <Filter size={13} /> Clear Filters
            </button>
          )}
        </div>

        {/* Category Color Pills */}
        <div className="cal-category-legend" aria-label="Event category color filter">
          {CALENDAR_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={`cal-cat-pill ${active ? "is-selected" : ""}`}
                style={{
                  "--cat-color": cat.color,
                  "--cat-bg": cat.bg,
                  "--cat-border": cat.border,
                  "--cat-dark-color": cat.darkColor,
                  "--cat-dark-bg": cat.darkBg,
                  "--cat-dark-border": cat.darkBorder,
                }}
                onClick={() => setCategoryFilter((prev) => (prev === cat.id ? "all" : cat.id))}
              >
                <span className="cal-cat-dot" />
                {cat.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Calendar Container */}
      <section className="card data-panel full-panel cal-board-panel">
        <div className="cal-toolbar">
          <div className="cal-nav-group">
            <button
              type="button"
              className="button compact"
              onClick={() => navigatePeriod(-1)}
              aria-label="Previous period"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="button compact"
              onClick={() => setCursorDate(new Date())}
            >
              Today
            </button>
            <button
              type="button"
              className="button compact"
              onClick={() => navigatePeriod(1)}
              aria-label="Next period"
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <h2 className="cal-period-title">{periodLabel}</h2>
          <span className="cal-count-pill">
            {filteredEvents.length} {filteredEvents.length === 1 ? "event" : "events"}
          </span>
        </div>

        {loading ? (
          <div className="portal-loading">
            Loading schedule…
          </div>
        ) : viewMode === "month" ? (
          <div className="cal-month-wrap">
            <div className="cal-weekdays-row">
              {WEEKDAYS.map((day) => (
                <div key={day} className="cal-weekday-cell">
                  {day}
                </div>
              ))}
            </div>
            <div className="cal-month-grid">
              {monthGridDays.map((cell) => {
                const dayEvents = eventsByDate[cell.iso] || [];
                const isToday = cell.iso === todayIso;
                return (
                  <div
                    key={cell.iso}
                    className={`cal-day-cell ${cell.inCurrentMonth ? "" : "is-muted"} ${
                      isToday ? "is-today" : ""
                    }`}
                    onDoubleClick={() => openCreateModal(cell.iso)}
                  >
                    <div className="cal-day-header">
                      <span className={`cal-day-number ${isToday ? "today-badge" : ""}`}>
                        {cell.date.getDate()}
                      </span>
                      <button
                        type="button"
                        className="cal-quick-add"
                        onClick={() => openCreateModal(cell.iso)}
                        title={`Add event on ${cell.iso}`}
                        aria-label={`Add event on ${cell.iso}`}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                    <div className="cal-day-events">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const style = getCategoryStyle(ev.category);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className="cal-event-chip"
                            style={{
                              "--cat-color": style.color,
                              "--cat-bg": style.bg,
                              "--cat-dark-color": style.darkColor,
                              "--cat-dark-bg": style.darkBg,
                            }}
                            onClick={() => openEditModal(ev)}
                            title={`${ev.title}${ev.event_time ? ` · ${ev.event_time}` : ""}${
                              ev.trainer_name ? ` · ${ev.trainer_name}` : ""
                            }`}
                          >
                            <span className="cal-chip-time">{ev.event_time || ""}</span>
                            <span className="cal-chip-title">{ev.title}</span>
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <button
                          type="button"
                          className="cal-more-link"
                          onClick={() => {
                            setCursorDate(cell.date);
                            setViewMode("week");
                          }}
                        >
                          +{dayEvents.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewMode === "week" ? (
          <div className="cal-week-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7 gap-3">
            {weekDays.map((day) => {
              const dayEvents = eventsByDate[day.iso] || [];
              const isToday = day.iso === todayIso;
              return (
                <div key={day.iso} className={`cal-week-col ${isToday ? "is-today" : ""}`}>
                  <div className="cal-week-col-header">
                    <div>
                      <span className="cal-week-day-name">{day.label}</span>
                      <strong className="cal-week-day-num">
                        {day.monthShort} {day.dayNum}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="cal-quick-add"
                      onClick={() => openCreateModal(day.iso)}
                      title={`Add event on ${day.iso}`}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <div className="cal-week-events">
                    {dayEvents.length === 0 ? (
                      <div className="cal-week-empty">No events</div>
                    ) : (
                      dayEvents.map((ev) => {
                        const style = getCategoryStyle(ev.category);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className="cal-week-card"
                            style={{
                              "--cat-color": style.color,
                              "--cat-bg": style.bg,
                              "--cat-dark-color": style.darkColor,
                              "--cat-dark-bg": style.darkBg,
                            }}
                            onClick={() => openEditModal(ev)}
                          >
                            <span className="cal-week-cat">
                              {ev.category || "Campus Event"}
                            </span>
                            <strong>{ev.title}</strong>
                            {ev.event_time && (
                              <small>
                                <Clock3 size={11} /> {ev.event_time}
                              </small>
                            )}
                            {ev.trainer_name && (
                              <small>
                                <UserCheck size={11} /> {ev.trainer_name}
                              </small>
                            )}
                            {ev.batch && (
                              <small>
                                <Users size={11} /> {ev.batch}
                              </small>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="empty-state" style={{ padding: "40px 20px" }}>
            <CalendarDays size={26} />
            <h3>No events match the selected filters</h3>
            <p>Try clearing filters or click Add event to create a session or deadline.</p>
          </div>
        ) : (
          <div className="cal-agenda-list">
            {filteredEvents.map((ev) => {
              const style = getCategoryStyle(ev.category);
              const iso = normalizeEventIsoDate(ev.event_date);
              const [, mNum, dNum] = iso.split("-").map(Number);
              const monthLabel = SHORT_MONTHS[(mNum || 1) - 1] || "Jan";
              return (
                <article
                  key={ev.id}
                  className="cal-agenda-item"
                  style={{
                    "--cat-color": style.color,
                    "--cat-dark-color": style.darkColor,
                  }}
                >
                  <div
                    className="cal-agenda-date"
                    style={{
                      "--cat-color": style.color,
                      "--cat-bg": style.bg,
                      "--cat-dark-color": style.darkColor,
                      "--cat-dark-bg": style.darkBg,
                    }}
                  >
                    <strong>{dNum || "01"}</strong>
                    <span>{monthLabel}</span>
                  </div>
                  <div className="cal-agenda-body">
                    <div className="cal-agenda-title-row">
                      <h3>{ev.title}</h3>
                      <span
                        className="cal-agenda-cat-badge"
                        style={{
                          "--cat-color": style.color,
                          "--cat-bg": style.bg,
                          "--cat-border": style.border,
                          "--cat-dark-color": style.darkColor,
                          "--cat-dark-bg": style.darkBg,
                          "--cat-dark-border": style.darkBorder,
                        }}
                      >
                        {ev.category || "Campus Event"}
                      </span>
                    </div>
                    {ev.description && <p className="cal-agenda-desc">{ev.description}</p>}
                    <div className="cal-agenda-meta">
                      <span>
                        <CalendarIcon size={13} /> {formatReadableDate(iso)}
                      </span>
                      {ev.event_time && (
                        <span>
                          <Clock3 size={13} /> {ev.event_time}
                        </span>
                      )}
                      {ev.location && (
                        <span>
                          <MapPin size={13} /> {ev.location}
                        </span>
                      )}
                      {ev.trainer_name && (
                        <span>
                          <UserCheck size={13} /> {ev.trainer_name}
                        </span>
                      )}
                      {ev.batch && (
                        <span>
                          <Users size={13} /> {ev.batch}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="cal-agenda-actions">
                    <button
                      type="button"
                      className="button compact"
                      onClick={() => openEditModal(ev)}
                    >
                      <Pencil size={13} /> Edit
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {editingEvent && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditingEvent(null);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: "560px" }}>
            <div className="modal-heading">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="portal-item-icon assignment" style={{ width: "38px", height: "38px" }}>
                  <CalendarDays size={18} />
                </span>
                <div>
                  <h2>{editingEvent.isNew ? "Add Calendar Event" : "Edit Calendar Event"}</h2>
                  <p>Assign category, trainer, and batch schedule details.</p>
                </div>
              </div>
              <button
                type="button"
                className="quiet-icon"
                onClick={() => !saving && setEditingEvent(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-form" onSubmit={handleSaveEvent}>
              <label className="form-field">
                <span>Event Title *</span>
                <input
                  required
                  value={editingEvent.title || ""}
                  onChange={(e) => setEditingEvent((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. SAP ABAP Module Assessment"
                />
              </label>

              <div className="cal-modal-grid grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="form-field">
                  <span>Category *</span>
                  <select
                    value={editingEvent.category || "Class Session"}
                    onChange={(e) => setEditingEvent((p) => ({ ...p, category: e.target.value }))}
                  >
                    {CALENDAR_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Date *</span>
                  <input
                    type="date"
                    required
                    value={editingEvent.event_date || todayIso}
                    onChange={(e) => setEditingEvent((p) => ({ ...p, event_date: e.target.value }))}
                  />
                </label>

                <label className="form-field">
                  <span>Time</span>
                  <input
                    value={editingEvent.event_time || ""}
                    onChange={(e) => setEditingEvent((p) => ({ ...p, event_time: e.target.value }))}
                    placeholder="e.g. 10:00 AM - 12:00 PM"
                  />
                </label>

                <label className="form-field">
                  <span>Location / Meeting Link</span>
                  <input
                    value={editingEvent.location || ""}
                    onChange={(e) => setEditingEvent((p) => ({ ...p, location: e.target.value }))}
                    placeholder="e.g. Room 204 / Zoom"
                  />
                </label>

                <label className="form-field">
                  <span>Trainer</span>
                  <select
                    value={editingEvent.trainer_id || ""}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const found = trainers.find((t) => t.id === nextId);
                      setEditingEvent((p) => ({
                        ...p,
                        trainer_id: nextId,
                        trainer_name: found?.full_name || "",
                      }));
                    }}
                  >
                    <option value="">General / All Trainers</option>
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name || t.email}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Batch / Timing</span>
                  <input
                    list="cal-batch-options"
                    value={editingEvent.batch || ""}
                    onChange={(e) => setEditingEvent((p) => ({ ...p, batch: e.target.value }))}
                    placeholder="Select or type batch..."
                  />
                  <datalist id="cal-batch-options">
                    {batches.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </label>
              </div>

              <label className="form-field">
                <span>Notes / Description</span>
                <textarea
                  rows={3}
                  value={editingEvent.description || ""}
                  onChange={(e) => setEditingEvent((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional agenda, topics covered, or instructions…"
                />
              </label>

              <div className="form-actions" style={{ justifyContent: "space-between" }}>
                <div>
                  {!editingEvent.isNew && (
                    <button
                      type="button"
                      className="button danger"
                      onClick={() => handleDeleteEvent(editingEvent)}
                      disabled={saving}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="button"
                    onClick={() => setEditingEvent(null)}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="button primary" disabled={saving}>
                    <Tag size={14} /> {saving ? "Saving…" : editingEvent.isNew ? "Save Event" : "Update Event"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
