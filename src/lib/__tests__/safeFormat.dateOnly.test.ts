import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { safeFormatDate } from "@/lib/safeFormat";

// Postgres `date` columns arrive as "yyyy-MM-dd". In U.S. time zones,
// `new Date("2026-05-15")` is UTC midnight = the evening of May 14.
describe("safeFormatDate with date-only strings", () => {
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/Los_Angeles";
  });
  afterAll(() => {
    process.env.TZ = originalTz;
  });

  it("shows the stored calendar day, not the day before", () => {
    expect(safeFormatDate("2026-05-15", "MMM d, yyyy")).toBe("May 15, 2026");
  });

  it("still formats full timestamps as instants", () => {
    expect(safeFormatDate("2026-05-15T18:30:00Z", "MMM d, h:mm a")).toBe("May 15, 11:30 AM");
  });

  it("falls back on empty and invalid input", () => {
    expect(safeFormatDate(null, "MMM d")).toBe("—");
    expect(safeFormatDate("not a date", "MMM d")).toBe("—");
  });
});
