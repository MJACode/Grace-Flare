import type { Tables } from "@/integrations/supabase/types";

/** A gift as the app reads it: never the rate-limit submitter_hash. */
export type Gift = Omit<Tables<"gifts">, "submitter_hash">;

export type GiftOccasion = "birthday" | "holiday" | "baby_shower" | "just_because" | "other";

export const OCCASION_LABELS: Record<GiftOccasion, string> = {
  birthday: "Birthday",
  holiday: "Holiday",
  baby_shower: "Baby shower",
  just_because: "Just because",
  other: "Other",
};

export function isOccasion(v: unknown): v is GiftOccasion {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(OCCASION_LABELS, v);
}

/** A video that hasn't finished uploading after this long is treated as failed. */
export const STALE_PENDING_MS = 3 * 60 * 60 * 1000;

export type GiftVideoState = "none" | "uploading" | "failed" | "ready";

export function videoState(gift: Pick<Gift, "video_status" | "created_at">, now = Date.now()): GiftVideoState {
  if (gift.video_status === "ready") return "ready";
  if (gift.video_status === "pending") {
    return now - new Date(gift.created_at).getTime() > STALE_PENDING_MS ? "failed" : "uploading";
  }
  return "none";
}

/** "New" until a parent or co-parent opens the gift. Manual gifts are never new. */
export function isNewGift(gift: Pick<Gift, "source" | "viewed_at">): boolean {
  return gift.source === "page" && !gift.viewed_at;
}

/** A giver tapped "I sent it" on the gift page and the parent hasn't marked it Received. */
export function isAwaitingConfirm(gift: Pick<Gift, "source" | "received" | "moved">): boolean {
  return gift.source === "page" && !gift.received && !gift.moved;
}

export interface GiftSummary {
  /** Sum of received gifts this calendar year (local time). */
  yearTotalCents: number;
  /** Sum of received gifts not yet marked moved into the child's account. */
  unmovedCents: number;
  /** Sum of gifts from the gift page not yet marked received ("To confirm"). Not part of any total. */
  pendingCents: number;
  newCount: number;
  year: number;
}

/** The one place gift totals are computed (Constitution V). */
export function summarizeGifts(gifts: readonly Gift[], now = new Date()): GiftSummary {
  const year = now.getFullYear();
  let yearTotalCents = 0;
  let unmovedCents = 0;
  let pendingCents = 0;
  let newCount = 0;
  for (const g of gifts) {
    // Only money that has arrived counts (FR-011); a gift can be logged first.
    const cents = g.received ? g.amount_cents ?? 0 : 0;
    if (new Date(g.created_at).getFullYear() === year) yearTotalCents += cents;
    if (!g.moved) unmovedCents += cents;
    if (isAwaitingConfirm(g)) pendingCents += g.amount_cents ?? 0;
    if (isNewGift(g)) newCount += 1;
  }
  return { yearTotalCents, unmovedCents, pendingCents, newCount, year };
}

/** To do on the Fund home. Same rules as summarizeGifts, so counts and totals agree. */
export type GiftToDoKind = "confirm" | "thank" | "move";

export const GIFT_TODO_MATCH: Record<GiftToDoKind, (g: Gift) => boolean> = {
  // A giver tapped "I sent it"; only the parent can say the money arrived.
  confirm: isAwaitingConfirm,
  thank: (g) => g.received && !g.thanked,
  // The gifts behind summarizeGifts' unmovedCents.
  move: (g) => g.received && !g.moved && (g.amount_cents ?? 0) > 0,
};

export interface GiftToDoCounts {
  confirm: number;
  /** Distinct givers, so two gifts from Grandma read as one person to thank. */
  thank: number;
  moveCents: number;
}

export function giftToDoCounts(gifts: readonly Gift[], unmovedCents: number): GiftToDoCounts {
  const thankNames = new Set(gifts.filter(GIFT_TODO_MATCH.thank).map((g) => g.giver_name.trim().toLowerCase()));
  return {
    confirm: gifts.filter(GIFT_TODO_MATCH.confirm).length,
    thank: thankNames.size,
    moveCents: unmovedCents,
  };
}

export type GiftStatusKey = "received" | "thanked" | "moved";

/**
 * The change to save when a Track it box is ticked or cleared. Money that's in
 * the account has arrived, so Moved brings Received with it, and clearing
 * Received clears Moved.
 */
export function giftStatusPatch(
  gift: Pick<Gift, "received" | "moved">,
  key: GiftStatusKey,
  checked: boolean,
): Partial<Record<GiftStatusKey, boolean>> {
  if (key === "moved" && checked && !gift.received) return { moved: true, received: true };
  if (key === "received" && !checked && gift.moved) return { received: false, moved: false };
  return { [key]: checked };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function formatCents(cents: number): string {
  return cents % 100 === 0 ? usdWhole.format(cents / 100) : usd.format(cents / 100);
}

/** Parses "$1,250.50" style input into cents. Empty means "no amount". */
export function parseDollars(input: string): { cents: number | null } | { error: string } {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (cleaned === "") return { cents: null };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return { error: "Enter an amount like 50 or 25.50." };
  const cents = Math.round(Number(cleaned) * 100);
  if (cents > 10_000_000) return { error: "Amounts go up to $100,000." };
  return { cents };
}

/** Delete-confirmation copy: says the video goes too, and to save it first. */
export function deleteGiftDescription(gift: Pick<Gift, "giver_name" | "video_path">): string {
  return gift.video_path
    ? `This deletes ${gift.giver_name}'s gift, message and video from Grace Flare for you and your co-parent. Save the video to your phone first if you want to keep it. This can't be undone.`
    : `This deletes ${gift.giver_name}'s gift and message from Grace Flare for you and your co-parent. This can't be undone.`;
}

/**
 * Gift-page setup and sharing show in the app. The public /gift/:token page
 * shipped in PR 3; set false to hide setup again without a schema change.
 */
export const GIFT_PAGES_LIVE = true;
