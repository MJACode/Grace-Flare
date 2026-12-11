import { parseHHmm } from "@/lib/sleepPlan";
import { clockMinutes, EARLY_MORNING, NIGHT_START_FALLBACK } from "@/lib/sleepTodo";
import type { TrackingSchedule } from "@/lib/trackingDay";

export type NightModePreference = "off" | "auto" | "on";

export const NIGHT_MODE_PREFERENCES: readonly NightModePreference[] = ["off", "auto", "on"];

export function isNightModePreference(value: unknown): value is NightModePreference {
  return typeof value === "string" && (NIGHT_MODE_PREFERENCES as readonly string[]).includes(value);
}

export interface NightWindow {
  /** Minutes since local midnight the window opens. */
  startMin: number;
  /** Minutes since local midnight the window closes (exclusive). */
  endMin: number;
}

const NOON_MIN = 12 * 60;

/**
 * The family's night: their tracking-schedule night start to their day start.
 * A day start of midnight is the unset default rather than a wake time, so it
 * (and anything past noon) falls back to 06:00.
 */
export function resolveNightWindow(
  schedule: Pick<TrackingSchedule, "dayStartMin" | "nightStartMin"> | null | undefined,
): NightWindow {
  const startMin = schedule?.nightStartMin ?? parseHHmm(NIGHT_START_FALLBACK);
  const dayStart = schedule?.dayStartMin ?? 0;
  const endMin = dayStart > 0 && dayStart <= NOON_MIN ? dayStart : parseHHmm(EARLY_MORNING);
  if (startMin === endMin) {
    return { startMin: parseHHmm(NIGHT_START_FALLBACK), endMin: parseHHmm(EARLY_MORNING) };
  }
  return { startMin, endMin };
}

export function isWithinNightWindow(now: Date, window: NightWindow): boolean {
  const min = clockMinutes(now);
  const { startMin, endMin } = window;
  return startMin > endMin
    ? min >= startMin || min < endMin
    : min >= startMin && min < endMin;
}

export function isNightModeActive(
  pref: NightModePreference,
  now: Date,
  window: NightWindow,
): boolean {
  if (pref === "on") return true;
  if (pref === "auto") return isWithinNightWindow(now, window);
  return false;
}
