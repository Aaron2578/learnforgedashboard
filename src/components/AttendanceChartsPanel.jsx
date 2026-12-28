import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarCheck2,
  PieChart,
  TrendingUp,
} from "lucide-react";
import {
  getStudentBatchType,
  isHolidayRecord,
  normalizeAttendanceStatus,
} from "../lib/attendanceUtils.js";

const RANGE_OPTIONS = [
  { key: "7d", label: "7D", days: 7 },
  { key: "14d", label: "14D", days: 14 },
  { key: "30d", label: "30D", days: 30 },
];

function getIsoDaysBack(daysCount) {
  const list = [];
  const today = new Date();
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    list.push({
      iso: `${yyyy}-${mm}-${dd}`,
      shortLabel: new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(d),
    });
  }
  return list;
}

/**
 * Multi-chart Attendance Analytics Suite:
 * 1) Daily Attendance % Line/Area Chart
 * 2) Daily Headcount Stacked Bar Chart (Present / Late / Absent / Holiday)
 * 3) Status Distribution Donut Chart
 * 4) Weekday vs Weekend & Course Attendance Comparison Bars
 */
export default function AttendanceChartsPanel({
  records = [],
  students = [],
  courses = [],
  onOpenAttendance = null,
}) {
  const [rangeKey, setRangeKey] = useState("14d");
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState(null);
  const [hoveredStackIdx, setHoveredStackIdx] = useState(null);

  const daysCount = RANGE_OPTIONS.find((r) => r.key === rangeKey)?.days || 14;

  const studentMap = useMemo(() => {
    const map = new Map();
    for (const s of students) {
      if (s?.id) map.set(s.id, s);
    }
    return map;
  }, [students]);

  const courseMap = useMemo(() => {
    const map = new Map();
    for (const c of courses) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [courses]);

  const analytics = useMemo(() => {
    const days = getIsoDaysBack(daysCount);
    const byDate = new Map();
    for (const d of days) {
      byDate.set(d.iso, { ...d, present: 0, late: 0, absent: 0, holiday: 0, markedTotal: 0, anyTotal: 0 });
    }

    let sumPresent = 0;
    let sumLate = 0;
    let sumAbsent = 0;
    let sumHoliday = 0;

    const batchStats = {
      weekday: { attended: 0, total: 0 },
      weekend: { attended: 0, total: 0 },
    };
    const courseStats = new Map();

    for (const rec of records) {
      const dIso = String(rec.attendance_date || "").slice(0, 10);
      const bucket = byDate.get(dIso);
      if (!bucket) continue;

      bucket.anyTotal += 1;
      if (isHolidayRecord(rec.status, rec.note)) {
        bucket.holiday += 1;
        sumHoliday += 1;
        continue;
      }

      const norm = normalizeAttendanceStatus(rec.status);
      const isAttended = norm === "present" || norm === "late";
      if (norm === "present") {
        bucket.present += 1;
        sumPresent += 1;
      } else if (norm === "late") {
        bucket.late += 1;
        sumLate += 1;
      } else {
        bucket.absent += 1;
        sumAbsent += 1;
      }
      bucket.markedTotal += 1;

      // Batch comparison
      const stu = studentMap.get(rec.student_id);
      const batchType = getStudentBatchType(stu) === "weekend" ? "weekend" : "weekday";
      batchStats[batchType].total += 1;
      if (isAttended) batchStats[batchType].attended += 1;

      // Course comparison
      const cid = rec.course_id || "__unassigned__";
      if (!courseStats.has(cid)) {
        const cObj = courseMap.get(cid);
        courseStats.set(cid, {
          id: cid,
          label: cObj ? `${cObj.code ? `${cObj.code} · ` : ""}${cObj.name}` : "General Session",
          attended: 0,
          total: 0,
        });
      }
      const cEntry = courseStats.get(cid);
      cEntry.total += 1;
      if (isAttended) cEntry.attended += 1;
    }

    const dailySeries = Array.from(byDate.values()).map((item) => {
      const attended = item.present + item.late;
      const pct = item.markedTotal > 0 ? Math.round((attended / item.markedTotal) * 100) : null;
      return { ...item, attended, pct };
    });

    const maxStackCount = Math.max(1, ...dailySeries.map((d) => d.present + d.late + d.absent + d.holiday));
    const totalMarked = sumPresent + sumLate + sumAbsent;
    const totalAll = totalMarked + sumHoliday;
    const avgPct = totalMarked > 0 ? Math.round(((sumPresent + sumLate) / totalMarked) * 100) : 0;

    const statusSegments = [
      { key: "present", label: "Present", count: sumPresent, color: "#10b981" },
      { key: "late", label: "Late", count: sumLate, color: "#f59e0b" },
      { key: "absent", label: "Absent", count: sumAbsent, color: "#f43f5e" },
      { key: "holiday", label: "Holiday / Off", count: sumHoliday, color: "#38bdf8" },
    ].filter((s) => s.count > 0);

    const courseRateRows = Array.from(courseStats.values())
      .map((c) => ({
        ...c,
        pct: c.total > 0 ? Math.round((c.attended / c.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const weekdayPct = batchStats.weekday.total > 0 ? Math.round((batchStats.weekday.attended / batchStats.weekday.total) * 100) : 0;
    const weekendPct = batchStats.weekend.total > 0 ? Math.round((batchStats.weekend.attended / batchStats.weekend.total) * 100) : 0;

    return {
      dailySeries,
      maxStackCount,
      totalMarked,
      totalAll,
      avgPct,
      statusSegments,
      courseRateRows,
      batchStats,
      weekdayPct,
      weekendPct,
    };
  }, [records, daysCount, studentMap, courseMap]);

  // Trend Line Geometry
  const svgW = 540;
  const svgH = 185;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const { linePath, areaPath, trendPts } = useMemo(() => {
    const s = analytics.dailySeries;
    const n = s.length;
    const pts = s.map((item, idx) => {
      const x = n <= 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
      const y = padT + plotH - ((item.pct ?? 0) / 100) * plotH;
      return { ...item, idx, x, y };
    });
    const active = pts.filter((p) => p.pct !== null);
    if (!active.length) return { linePath: "", areaPath: "", trendPts: pts };
    const l = active.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const baseY = (padT + plotH).toFixed(1);
    const a = `${l} L${active[active.length - 1].x.toFixed(1)},${baseY} L${active[0].x.toFixed(1)},${baseY} Z`;
    return { linePath: l, areaPath: a, trendPts: pts };
  }, [analytics.dailySeries, plotW, plotH]);

  const hoveredTrend = hoveredTrendIdx !== null ? trendPts[hoveredTrendIdx] : null;
  const hoveredStack = hoveredStackIdx !== null ? analytics.dailySeries[hoveredStackIdx] : null;

  // Donut Ring Geometry
  const r = 44;
  const circ = 2 * Math.PI * r;
  let donutOffset = 0;

  return (
    <section className="space-y-4" aria-label="Attendance Analytics Suite">
      {/* Shared Range Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <CalendarCheck2 size={16} />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Attendance Analytics
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {analytics.totalMarked} student marks · {analytics.avgPct}% avg rate (Last {daysCount} days)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setRangeKey(opt.key);
                  setHoveredTrendIdx(null);
                  setHoveredStackIdx(null);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  rangeKey === opt.key
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {onOpenAttendance && (
            <button type="button" onClick={onOpenAttendance} className="button compact">
              Attendance <ArrowUpRight size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Charts Grid Row 1: Line Trend + Stacked Headcount Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Attendance Rate Line + Area */}
        <article className="card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <TrendingUp size={15} className="text-indigo-600 dark:text-indigo-400" />
              <span>Daily Attendance Rate (%)</span>
            </div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              {hoveredTrend
                ? hoveredTrend.pct !== null
                  ? `${hoveredTrend.shortLabel}: ${hoveredTrend.pct}%`
                  : `${hoveredTrend.shortLabel}: Off / No data`
                : `Avg ${analytics.avgPct}%`}
            </span>
          </div>

          {analytics.totalMarked === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No attendance marks in the last {daysCount} days.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-44 select-none"
              role="img"
              aria-label="Daily Attendance Rate Line Chart"
              onMouseLeave={() => setHoveredTrendIdx(null)}
            >
              <defs>
                <linearGradient id="attPanelArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0, 25, 50, 75, 100].map((v) => {
                const y = padT + plotH - (v / 100) * plotH;
                return (
                  <g key={v}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray={v === 0 ? undefined : "3 3"}
                    />
                    <text x={padL - 5} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                      {v}%
                    </text>
                  </g>
                );
              })}
              {areaPath && <path d={areaPath} fill="url(#attPanelArea)" />}
              {linePath && <path d={linePath} fill="none" stroke="#4f46e5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
              {trendPts.map((p, idx) => {
                const step = daysCount <= 7 ? 1 : daysCount <= 14 ? 2 : 5;
                const colW = plotW / Math.max(1, trendPts.length);
                return (
                  <g key={p.iso} onMouseEnter={() => setHoveredTrendIdx(idx)} style={{ cursor: "pointer" }}>
                    <rect x={p.x - colW / 2} y={padT} width={colW} height={plotH} fill="transparent" />
                    {p.pct !== null && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={hoveredTrendIdx === idx ? 5 : 3}
                        fill={hoveredTrendIdx === idx ? "#10b981" : "#4f46e5"}
                        stroke="#fff"
                        strokeWidth="1.5"
                      />
                    )}
                    {(idx % step === 0 || idx === trendPts.length - 1) && (
                      <text x={p.x} y={svgH - 6} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px]">
                        {p.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </article>

        {/* Chart 2: Daily Headcount Stacked Bar Chart */}
        <article className="card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <BarChart3 size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span>Daily Status Stacked Breakdown</span>
            </div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              {hoveredStack
                ? `${hoveredStack.shortLabel}: ${hoveredStack.present}P · ${hoveredStack.late}L · ${hoveredStack.absent}A · ${hoveredStack.holiday}H`
                : "Present · Late · Absent · Holiday"}
            </span>
          </div>

          {analytics.totalAll === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No attendance activity in the last {daysCount} days.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-44 select-none"
              role="img"
              aria-label="Daily Status Stacked Bar Chart"
              onMouseLeave={() => setHoveredStackIdx(null)}
            >
              {[0, 0.5, 1].map((frac) => {
                const y = padT + plotH - frac * plotH;
                const val = Math.round(frac * analytics.maxStackCount);
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray={frac === 0 ? undefined : "3 3"}
                    />
                    <text x={padL - 5} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                      {val}
                    </text>
                  </g>
                );
              })}

              {analytics.dailySeries.map((d, idx) => {
                const n = analytics.dailySeries.length;
                const slotW = plotW / Math.max(1, n);
                const barW = Math.max(5, Math.min(20, slotW - 4));
                const cx = n <= 1 ? padL + plotW / 2 : padL + (idx / (n - 1)) * plotW;
                const scale = plotH / analytics.maxStackCount;

                const hP = d.present * scale;
                const hL = d.late * scale;
                const hA = d.absent * scale;
                const hH = d.holiday * scale;
                let curY = padT + plotH;

                const step = daysCount <= 7 ? 1 : daysCount <= 14 ? 2 : 5;
                return (
                  <g key={`stk-${d.iso}`} onMouseEnter={() => setHoveredStackIdx(idx)} style={{ cursor: "pointer" }}>
                    <rect x={cx - slotW / 2} y={padT} width={slotW} height={plotH} fill="transparent" />
                    {hP > 0 && <rect x={cx - barW / 2} y={(curY -= hP)} width={barW} height={hP} rx={1.5} fill="#10b981" opacity={hoveredStackIdx === idx ? 1 : 0.88} />}
                    {hL > 0 && <rect x={cx - barW / 2} y={(curY -= hL)} width={barW} height={hL} rx={1.5} fill="#f59e0b" opacity={hoveredStackIdx === idx ? 1 : 0.88} />}
                    {hA > 0 && <rect x={cx - barW / 2} y={(curY -= hA)} width={barW} height={hA} rx={1.5} fill="#f43f5e" opacity={hoveredStackIdx === idx ? 1 : 0.88} />}
                    {hH > 0 && <rect x={cx - barW / 2} y={(curY -= hH)} width={barW} height={hH} rx={1.5} fill="#38bdf8" opacity={hoveredStackIdx === idx ? 1 : 0.88} />}
                    {(idx % step === 0 || idx === n - 1) && (
                      <text x={cx} y={svgH - 6} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px]">
                        {d.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </article>
      </div>

      {/* Charts Grid Row 2: Status Mix Donut + Batch & Course Attendance Rate Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 3: Attendance Status Donut */}
        <article className="card p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <PieChart size={15} className="text-sky-600 dark:text-sky-400" />
            <span>Status Distribution ({analytics.totalAll} logs)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[128px_1fr] items-center gap-4">
            <div className="relative h-28 w-28 mx-auto">
              <svg viewBox="0 0 112 112" className="h-28 w-28 -rotate-90" role="img" aria-label="Attendance Status Donut">
                <circle cx="56" cy="56" r={r} fill="none" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeWidth="14" />
                {analytics.statusSegments.map((seg) => {
                  const frac = seg.count / Math.max(1, analytics.totalAll);
                  const dash = frac * circ;
                  const off = -donutOffset;
                  donutOffset += dash;
                  return (
                    <circle
                      key={seg.key}
                      cx="56"
                      cy="56"
                      r={r}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="14"
                      strokeDasharray={`${dash} ${circ - dash}`}
                      strokeDashoffset={off}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-none">
                  {analytics.avgPct}%
                </span>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  Present
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { label: "Present", key: "present", color: "#10b981" },
                { label: "Late", key: "late", color: "#f59e0b" },
                { label: "Absent", key: "absent", color: "#f43f5e" },
                { label: "Holiday / Off", key: "holiday", color: "#38bdf8" },
              ].map((meta) => {
                const seg = analytics.statusSegments.find((s) => s.key === meta.key);
                const cnt = seg?.count || 0;
                const pct = analytics.totalAll > 0 ? Math.round((cnt / analytics.totalAll) * 100) : 0;
                return (
                  <div key={meta.key} className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                      <span className="font-medium truncate">{meta.label}</span>
                    </div>
                    <div className="mt-1 font-mono font-bold text-slate-900 dark:text-slate-100">
                      {cnt} <span className="text-[11px] font-normal opacity-70">({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </article>

        {/* Chart 4: Batch & Course-Wise Attendance Comparison */}
        <article className="card p-4 space-y-3">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Batch &amp; Course Attendance Rates
          </div>

          <div className="space-y-2.5 text-xs">
            {[
              { label: "Weekday Batch (Mon–Fri)", pct: analytics.weekdayPct, total: analytics.batchStats.weekday.total, color: "#4f46e5" },
              { label: "Weekend Batch (Sat–Sun)", pct: analytics.weekendPct, total: analytics.batchStats.weekend.total, color: "#8b5cf6" },
            ].map((b) => (
              <div key={b.label} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{b.label}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {b.pct}% ({b.total} marks)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-500" style={{ width: `${b.pct}%`, backgroundColor: b.color }} />
                </div>
              </div>
            ))}

            {analytics.courseRateRows.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                {analytics.courseRateRows.map((c) => {
                  const barColor = c.pct >= 80 ? "#10b981" : c.pct >= 60 ? "#f59e0b" : "#f43f5e";
                  return (
                    <div key={c.id} className="space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300" title={c.label}>
                          {c.label}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {c.pct}% ({c.attended}/{c.total})
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${c.pct}%`, backgroundColor: barColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
