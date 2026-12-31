/**
 * Wraps Supabase queries in parallel loads so errors are logged with structured context
 * instead of silently disappearing when falling back to safe empty defaults.
 */
export function guardQueryResult(result, label, collector = null, fallbackData = []) {
  if (result && result.error) {
    const message = result.error.message || String(result.error);
    console.warn(`[LearnForge query warning] ${label}: ${message}`, result.error);
    if (Array.isArray(collector)) {
      collector.push({ label, message, code: result.error.code || null });
    }
    return {
      data: fallbackData,
      error: result.error,
    };
  }
  return result || { data: fallbackData, error: null };
}

/**
 * Formats non-empty query warnings into a concise banner message for administrators/trainers.
 */
export function formatQueryDiagnostics(warnings = [], prefix = "Some workspace data could not refresh") {
  if (!Array.isArray(warnings) || warnings.length === 0) return "";
  const names = Array.from(new Set(warnings.map((w) => w.label).filter(Boolean)));
  const preview = names.slice(0, 3).join(", ");
  const extra = names.length > 3 ? ` (+${names.length - 3} more)` : "";
  return `${prefix}: ${preview}${extra}.`;
}
