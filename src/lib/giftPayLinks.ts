// Filled-in payment links for the public gift page (spec 003, founder decision
// 2026-12-10 #1). Givers pick an amount first; Venmo and PayPal then open with
// it already entered. Grace Flare never handles the money: these are plain
// links to the giver's own app.

import type { GiftOccasion } from "@/lib/gifts";
import type { GiftWay } from "@/lib/giftWays";

const MAX_NOTE = 60;

const NOTE_PREFIX: Record<GiftOccasion, string> = {
  birthday: "Birthday gift",
  baby_shower: "Baby shower gift",
  holiday: "Holiday gift",
  just_because: "Gift",
  other: "Gift",
};

/** The payment note, e.g. "Birthday gift for Lulu". */
export function payNote(displayName: string, occasion: GiftOccasion | null): string {
  const name = displayName.trim().replace(/\s+/g, " ");
  const prefix = occasion ? NOTE_PREFIX[occasion] : "Gift";
  const note = name ? `${prefix} for ${name}` : prefix;
  // Cut by code point: a UTF-16 slice can split an emoji, and encodeURIComponent
  // throws on half a surrogate pair.
  const chars = Array.from(note);
  return chars.length > MAX_NOTE ? chars.slice(0, MAX_NOTE).join("").trimEnd() : note;
}

/** "50" for whole dollars, otherwise "25.50". No symbol or separators. */
export function payAmount(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

// encodeURIComponent leaves ' ( ) * ! alone; some in-app browsers mangle them.
function encodeStrict(s: string): string {
  return encodeURIComponent(s).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** A link that opens Venmo, PayPal or Cash App with the amount (and, for Venmo, the note) filled in. */
export function payHref(way: GiftWay, cents: number | null, note: string): string | null {
  const handle = (way.value ?? "").trim().replace(/^@/, "");
  if (!handle) return null;
  const amount = cents != null && cents > 0 ? payAmount(cents) : null;
  if (way.type === "venmo") {
    const amountPart = amount ? `&amount=${amount}` : "";
    return `https://venmo.com/${encodeStrict(handle)}?txn=pay${amountPart}&note=${encodeStrict(note)}`;
  }
  if (way.type === "paypal") {
    // PayPal.Me can't carry a note, and a currency suffix misbehaves in the PayPal app.
    return `https://paypal.me/${encodeStrict(handle)}${amount ? `/${amount}` : ""}`;
  }
  if (way.type === "cashapp") {
    // cash.app/$tag/25 opens Cash App with the amount; it can't carry a note.
    const tag = handle.replace(/^\$/, "");
    return `https://cash.app/$${encodeStrict(tag)}${amount ? `/${amount}` : ""}`;
  }
  return null;
}

/** "(555) 123-4567" for a 10-digit Zelle phone; emails are shown as saved. */
export function formatZelle(value: string): string {
  const v = value.trim();
  return /^\d{10}$/.test(v) ? `(${v.slice(0, 3)}) ${v.slice(3, 6)}-${v.slice(6)}` : v;
}
