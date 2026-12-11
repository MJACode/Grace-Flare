import { describe, expect, it } from "vitest";
import { lastBottleOz } from "@/lib/feedPrefill";

const row = (feeding_type: string, amount_oz: number | null, logged_at: string) => ({ feeding_type, amount_oz, logged_at });

describe("lastBottleOz", () => {
  it("returns null with no logs", () => {
    expect(lastBottleOz(undefined)).toBeNull();
    expect(lastBottleOz([])).toBeNull();
  });

  it("picks the latest bottle with an amount, whatever the input order", () => {
    expect(lastBottleOz([
      row("bottle", 3, "2026-12-10T08:00:00Z"),
      row("bottle", 4.5, "2026-12-10T12:00:00Z"),
      row("bottle", 2, "2026-12-10T10:00:00Z"),
    ])).toBe(4.5);
  });

  it("ignores solids, pumps and breast feeds, even when newer", () => {
    expect(lastBottleOz([
      row("bottle", 4, "2026-12-10T08:00:00Z"),
      row("pump", 6, "2026-12-10T09:00:00Z"),
      row("solid", 2, "2026-12-10T10:00:00Z"),
      row("breast", null, "2026-12-10T11:00:00Z"),
    ])).toBe(4);
  });

  it("skips bottles with no amount or zero", () => {
    expect(lastBottleOz([
      row("bottle", 5, "2026-12-10T08:00:00Z"),
      row("bottle", null, "2026-12-10T09:00:00Z"),
      row("bottle", 0, "2026-12-10T10:00:00Z"),
    ])).toBe(5);
  });

  it("returns null when only non-bottle feeds exist", () => {
    expect(lastBottleOz([row("pump", 3, "2026-12-10T08:00:00Z")])).toBeNull();
  });
});
