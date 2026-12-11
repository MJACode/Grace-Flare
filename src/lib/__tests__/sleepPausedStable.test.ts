import { describe, expect, it } from "vitest";
import { ongoingSleepElapsedSeconds } from "@/lib/sleepPatterns";

describe("ongoingSleepElapsedSeconds while paused", () => {
  // Start and pause land on different sub-second offsets — the normal case
  // for real taps.
  const row = {
    started_at: "2026-12-09T15:00:00.200Z",
    paused_at: "2026-12-09T15:10:00.800Z",
    paused_accumulated_seconds: 0,
  };

  it("holds the same value no matter when the screen re-renders", () => {
    const values = new Set<number>();
    for (let ms = 0; ms < 1000; ms += 50) {
      values.add(ongoingSleepElapsedSeconds(row, new Date(`2026-12-09T16:08:00.${String(ms).padStart(3, "0")}Z`)));
    }
    values.add(ongoingSleepElapsedSeconds(row, new Date("2026-12-10T09:00:00.999Z")));
    expect([...values]).toEqual([600]);
  });

  it("subtracts earlier paused time from the frozen value", () => {
    expect(ongoingSleepElapsedSeconds({ ...row, paused_accumulated_seconds: 120 }, new Date("2026-12-09T18:00:00Z"))).toBe(480);
  });
});
