/**
 * SQLite timestamps come out of D1 as "YYYY-MM-DD HH:MM:SS" in UTC with no
 * timezone marker. `new Date("2026-12-10 00:05:20")` parses that as LOCAL
 * time, which is hours off in any non-UTC timezone — and a wrong start time
 * turns "time remaining" into "12 hours". Normalise to an explicit UTC
 * instant before parsing.
 */
export function parseDbTimestamp(
  value: string | Date | null | undefined,
): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = value.trim();
  if (!raw) return null;

  // "2026-12-10 00:05:20" -> "2026-12-10T00:05:20Z"
  const normalised = raw.includes("T")
    ? raw
    : `${raw.replace(" ", "T")}${raw.endsWith("Z") ? "" : "Z"}`;
  const parsed = new Date(normalised);
  if (!Number.isNaN(parsed.getTime())) return parsed;

  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}
