/**
 * Reusable pulsing gray loading skeletons to replace blank loading boxes while Supabase fetches data.
 */
export default function LoadingSkeleton({ variant = "cards", label = "Loading records…" }) {
  if (variant === "table") {
    return (
      <div className="card p-4 sm:p-5 space-y-3" role="status" aria-label={label}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-5 w-44 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="flex gap-2">
            <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="space-y-2.5 pt-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="grid grid-cols-12 items-center gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800"
            >
              <div className="col-span-4 flex items-center gap-2.5">
                <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
                <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="col-span-3 h-3.5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="col-span-2 h-5 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="col-span-3 h-3.5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  if (variant === "overview") {
    return (
      <div className="space-y-4" role="status" aria-label={label}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-8 w-8 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="h-7 w-16 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-36 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="card p-5 space-y-3">
              <div className="h-5 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label={label}>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="h-5 w-20 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="h-5 w-24 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="h-5 w-3/4 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-7 w-20 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
