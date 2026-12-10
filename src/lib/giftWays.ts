// "Ways to give" on a Baby Future Fund gift page (spec 003). The rules mirror
// public.gift_ways_to_give_valid in 20261209200000_baby_future_fund_gifts.sql:
// the database is the authority, this only lets the form explain a problem
// before the save round-trip.

export type GiftWayType = "ugift" | "venmo" | "paypal" | "ask";

export interface GiftWay {
  type: GiftWayType;
  value?: string | null;
  label?: string | null;
}

export const GIFT_WAY_ORDER: readonly GiftWayType[] = ["ugift", "venmo", "paypal", "ask"];

export const GIFT_WAY_LABELS: Record<GiftWayType, string> = {
  ugift: "529 gift code",
  venmo: "Venmo",
  paypal: "PayPal.Me",
  ask: "Ask me",
};

export const GIFT_WAY_HINTS: Record<GiftWayType, string> = {
  ugift: "The gift code from your 529 plan (for example Ugift). Relatives use it on the plan's own site.",
  venmo: "Your Venmo username. Anyone with the link will see it.",
  paypal: "The name after paypal.me/. Anyone with the link will see it.",
  ask: "Relatives see \"Ask the parents how to give\" with no account details.",
};

const PATTERNS: Record<Exclude<GiftWayType, "ask">, RegExp> = {
  ugift: /^[A-Za-z0-9-]{4,40}$/,
  venmo: /^@?[A-Za-z0-9_-]{5,30}$/,
  paypal: /^[A-Za-z0-9]{1,20}$/,
};

const ERRORS: Record<Exclude<GiftWayType, "ask">, string> = {
  ugift: "A gift code is 4 to 40 letters, numbers or dashes.",
  venmo: "A Venmo username is 5 to 30 letters, numbers, dashes or underscores.",
  paypal: "A PayPal.Me name is up to 20 letters or numbers.",
};

export function isGiftWayType(v: unknown): v is GiftWayType {
  return typeof v === "string" && (GIFT_WAY_ORDER as readonly string[]).includes(v);
}

/** Returns a plain-language problem with one way, or null when it's fine. */
export function giftWayError(way: GiftWay): string | null {
  if (way.type === "ask") return null;
  const value = (way.value ?? "").trim();
  if (!PATTERNS[way.type].test(value)) return ERRORS[way.type];
  if (way.type === "ugift") {
    const label = (way.label ?? "").trim();
    if (label.length < 1 || label.length > 60) return "Add the plan's name, like \"NY 529 Direct Plan\".";
  }
  return null;
}

/** Normalises the form's ways into what upsert_gift_page accepts. */
export function toWaysPayload(ways: GiftWay[]): GiftWay[] {
  return GIFT_WAY_ORDER.flatMap((type) => {
    const way = ways.find((w) => w.type === type);
    if (!way) return [];
    if (type === "ask") return [{ type }];
    const out: GiftWay = { type, value: (way.value ?? "").trim() };
    if (type === "ugift") out.label = (way.label ?? "").trim();
    return [out];
  });
}

/** Reads ways_to_give from a row, dropping anything this version doesn't know. */
export function parseWays(json: unknown): GiftWay[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (!isGiftWayType(r.type)) return [];
    return [{
      type: r.type,
      value: typeof r.value === "string" ? r.value : null,
      label: typeof r.label === "string" ? r.label : null,
    }];
  });
}

/** True when the page would show a Venmo or PayPal handle to anyone with the link. */
export function showsPublicHandle(ways: GiftWay[]): boolean {
  return ways.some((w) => w.type === "venmo" || w.type === "paypal");
}
