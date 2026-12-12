/**
 * Sanitize a base filename for use as product display name; dedupe within a batch.
 */

export function sanitizeDisplayName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 80) || "Product";
}

export function sanitizeFilenameBase(name: string): string {
  return sanitizeDisplayName(name.replace(/\.[^/.]+$/, "").trim());
}

/** First occurrence keeps the base name; duplicates get " (2)", " (3)", … */
export function dedupeDisplayNames(bases: string[]): string[] {
  const seen = new Map<string, number>();
  return bases.map((base) => {
    const k = base.toLowerCase();
    const c = (seen.get(k) || 0) + 1;
    seen.set(k, c);
    if (c === 1) return base;
    return `${base} (${c})`;
  });
}
