import { format, isValid, parseISO } from "date-fns";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function safeFormatDate(
  value: string | Date | null | undefined,
  fmt: string,
  fallback: string = "—"
): string {
  if (value === null || value === undefined || value === "") return fallback;
  // A bare "yyyy-MM-dd" (Postgres `date`) must be read as a local day: `new Date()`
  // treats it as UTC midnight, which is the previous evening in U.S. time zones.
  const d =
    value instanceof Date ? value : DATE_ONLY.test(value) ? parseISO(value) : new Date(value);
  if (!isValid(d)) {
    console.error("[safeFormatDate] invalid input:", value);
    return fallback;
  }
  return format(d, fmt);
}
