// Saved events for the Baby Future Fund (spec 003, decision 2026-12-10 #4):
// an occasion, a name, an optional date, goal and account. Shared as
// /gift/<token>?e=<event id>. Photos and invite text are never stored.

import { addDays, differenceInCalendarYears, format, isValid, parseISO } from "date-fns";
import type { Tables } from "@/integrations/supabase/types";
import { isAccountKey, type AccountKey } from "@/lib/accountOptions";
import { MAX_EVENT_NAME } from "@/lib/giftInvites";
import { formatCents, isAwaitingConfirm, isOccasion, type Gift, type GiftOccasion } from "@/lib/gifts";

export { MAX_EVENT_NAME };

export type GiftEvent = Tables<"gift_events">;

/** Days after its date that an event closes on its own. */
export const EVENT_CLOSE_AFTER_DAYS = 30;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Today as YYYY-MM-DD in UTC. The gift-page function decides "open" with the
 * UTC date (`utcDate` in _shared/giftPage.ts), so the app must too, or the
 * last day reads Active in-app while the public page already says Ended.
 */
export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** True when an event with this date would already be closed the day it's saved. */
export function closesBeforeToday(eventDate: string | null, today: string): boolean {
  const closesOn = defaultClosesOn(eventDate);
  return closesOn !== null && closesOn < today;
}

function plusDays(dateKey: string, days: number): string {
  return format(addDays(parseISO(dateKey), days), "yyyy-MM-dd");
}

/** Mirrors the SQL rule: closed_at IS NULL AND (closes_on IS NULL OR closes_on >= today). */
export function isEventOpen(event: Pick<GiftEvent, "closed_at" | "closes_on">, today: string): boolean {
  return event.closed_at === null && (event.closes_on === null || event.closes_on >= today);
}

/** An event closes 30 days after its date; with no date it stays open until the parent closes it. */
export function defaultClosesOn(eventDate: string | null): string | null {
  return eventDate && DATE_RE.test(eventDate) ? plusDays(eventDate, EVENT_CLOSE_AFTER_DAYS) : null;
}

/** Reopening gives family at least another 30 days, or keeps the date's own window if that's later. */
export function reopenClosesOn(eventDate: string | null, today: string): string | null {
  const fromDate = defaultClosesOn(eventDate);
  if (!fromDate) return null;
  const fromToday = plusDays(today, EVENT_CLOSE_AFTER_DAYS);
  return fromDate > fromToday ? fromDate : fromToday;
}

export interface EventProgress {
  /** Gifts on this event the parent marked received (the same rule the public page uses). */
  receivedCents: number;
  /** "I sent it" gifts still waiting for the parent to confirm. Not counted toward the goal. */
  pendingCents: number;
  count: number;
  goalCents: number | null;
  /** 0-100, rounded down; null without a goal. */
  pct: number | null;
}

export function eventProgress(event: Pick<GiftEvent, "id" | "goal_cents">, gifts: readonly Gift[]): EventProgress {
  let receivedCents = 0;
  let pendingCents = 0;
  let count = 0;
  for (const g of gifts) {
    if (g.event_id !== event.id) continue;
    count += 1;
    if (g.received) receivedCents += g.amount_cents ?? 0;
    else if (isAwaitingConfirm(g)) pendingCents += g.amount_cents ?? 0;
  }
  const goalCents = event.goal_cents && event.goal_cents > 0 ? event.goal_cents : null;
  const pct = goalCents ? Math.min(100, Math.floor((receivedCents / goalCents) * 100)) : null;
  return { receivedCents, pendingCents, count, goalCents, pct };
}

/** "$120 of $500" with a goal, else "$120 received · 3 gifts". */
export function progressLine(p: EventProgress): string {
  if (p.goalCents) return `${formatCents(p.receivedCents)} of ${formatCents(p.goalCents)}`;
  return `${formatCents(p.receivedCents)} received · ${p.count} ${p.count === 1 ? "gift" : "gifts"}`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** A starting name the parent can change: "Lulu's 1st birthday", "Lulu's baby shower". */
export function suggestEventName(
  occasion: GiftOccasion,
  firstName: string,
  opts: { birthDate?: string | null; eventDate?: string | null } = {},
): string {
  const name = firstName.trim().replace(/\s+/g, " ");
  let suggestion: string;
  switch (occasion) {
    case "birthday": {
      const { birthDate, eventDate } = opts;
      const turning =
        birthDate && eventDate && DATE_RE.test(birthDate) && DATE_RE.test(eventDate)
          ? differenceInCalendarYears(parseISO(eventDate), parseISO(birthDate))
          : 0;
      suggestion = turning >= 1 && turning <= 25 ? `${name}'s ${ordinal(turning)} birthday` : `${name}'s birthday`;
      break;
    }
    case "holiday":
      suggestion = `${name}'s holidays`;
      break;
    case "baby_shower":
      suggestion = `${name}'s baby shower`;
      break;
    default:
      suggestion = `For ${name}`;
  }
  return suggestion.slice(0, MAX_EVENT_NAME);
}

/** "Mar 14, 2027", read as a local date. */
export function formatEventDay(dateKey: string | null): string | null {
  return dateKey && DATE_RE.test(dateKey) ? format(parseISO(dateKey), "MMM d, yyyy") : null;
}

/** "Sunday, March 14" this year, "Sunday, March 14, 2027" in any other year. Read as a local date. */
export function formatEventWeekday(dateKey: string | null | undefined, now: Date = new Date()): string | null {
  if (!dateKey || !DATE_RE.test(dateKey)) return null;
  const day = parseISO(dateKey);
  if (!isValid(day)) return null;
  return format(day, day.getFullYear() === now.getFullYear() ? "EEEE, MMMM d" : "EEEE, MMMM d, yyyy");
}

/** A gift's day from its timestamp, in local time: "Dec 3" this year, "Dec 3, 2025" in any other year. */
export function formatGiftDay(timestamp: string | Date, now: Date = new Date()): string {
  const day = typeof timestamp === "string" ? parseISO(timestamp) : timestamp;
  if (!isValid(day)) return "";
  return format(day, day.getFullYear() === now.getFullYear() ? "MMM d" : "MMM d, yyyy");
}

export function eventOccasion(event: Pick<GiftEvent, "occasion">): GiftOccasion {
  return isOccasion(event.occasion) ? event.occasion : "other";
}

export function eventAccountKey(event: Pick<GiftEvent, "account_key">): AccountKey | null {
  return event.account_key && isAccountKey(event.account_key) ? event.account_key : null;
}
