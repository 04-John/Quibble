/**
 * A short, loggable description of an error. A wrapped error (a database driver's "Failed query: …"
 * carries the SQL text first and the real reason in `cause`) leads with its innermost cause, so the
 * reason survives truncation.
 */
export function errorText(e: unknown, max = 200): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let i = 0; cur !== undefined && cur !== null && i < 4; i++) {
    const err = cur as { message?: unknown; code?: unknown; cause?: unknown };
    const msg = typeof err.message === "string" ? err.message : String(cur);
    parts.unshift(typeof err.code === "string" ? `${err.code}: ${msg}` : msg);
    cur = err.cause;
  }
  return parts.join(" <- ").slice(0, max);
}
