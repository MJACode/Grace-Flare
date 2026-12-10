// "Ways to give" on a Baby Future Fund gift page (spec 003). The rules mirror
// public.gift_ways_to_give_valid (20261209200000_baby_future_fund_gifts.sql,
// widened with cashapp and zelle in 20261210120000_future_fund_redesign.sql):
// the database is the authority, this only lets the form explain a problem
// before the save round-trip.

export type GiftWayType = "ugift" | "venmo" | "paypal" | "cashapp" | "zelle" | "ask";

export interface GiftWay {
  type: GiftWayType;
  value?: string | null;
  label?: string | null;
}

export const GIFT_WAY_ORDER: readonly GiftWayType[] = ["ugift", "venmo", "paypal", "cashapp", "zelle", "ask"];

export const GIFT_WAY_LABELS: Record<GiftWayType, string> = {
  ugift: "529 gift code",
  venmo: "Venmo",
  paypal: "PayPal.Me",
  cashapp: "Cash App",
  zelle: "Zelle",
  ask: "Ask me",
};

export const GIFT_WAY_HINTS: Record<GiftWayType, string> = {
  ugift: "The gift code from your 529 plan (for example Ugift). Relatives use it on the plan's own site.",
  venmo: "Your Venmo username. Anyone with the link will see it.",
  paypal: "The name after paypal.me/. Anyone with the link will see it.",
  cashapp: "Your $cashtag. Anyone with the link will see it.",
  zelle: "The email or phone your bank uses for Zelle. Anyone with the link will see it.",
  ask: "Relatives see \"Ask the parents how to give\" with no account details.",
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const PATTERNS: Record<Exclude<GiftWayType, "ask" | "zelle">, RegExp> = {
  ugift: /^[A-Za-z0-9-]{4,40}$/,
  venmo: /^@?[A-Za-z0-9_-]{5,30}$/,
  paypal: /^[A-Za-z0-9]{1,20}$/,
  // Stored without the "$" (normalizeWayValue strips it).
  cashapp: /^[A-Za-z][A-Za-z0-9_]{0,19}$/,
};

const ERRORS: Record<Exclude<GiftWayType, "ask">, string> = {
  ugift: "A gift code is 4 to 40 letters, numbers or dashes.",
  venmo: "A Venmo username is 5 to 30 letters, numbers, dashes or underscores.",
  paypal: "A PayPal.Me name is up to 20 letters or numbers.",
  cashapp: "A $cashtag starts with a letter and has up to 20 letters, numbers or underscores.",
  zelle: "Add the email or 10-digit U.S. phone number your bank uses for Zelle.",
};

function validZelle(v: string): boolean {
  return /^\d{10}$/.test(v) || (v.length <= 254 && EMAIL_RE.test(v));
}

/**
 * What gets saved for a way's value: trimmed; a Cash App "$" dropped; a Zelle
 * phone reduced to its 10 digits ("(555) 123-4567" and "+1 555 123 4567" both
 * become "5551234567"). Zelle emails are kept as typed.
 */
export function normalizeWayValue(type: GiftWayType, value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (type === "cashapp") return v.replace(/^\$/, "");
  if (type === "zelle" && !v.includes("@")) {
    const digits = v.replace(/\D/g, "");
    return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  }
  return v;
}

export function isGiftWayType(v: unknown): v is GiftWayType {
  return typeof v === "string" && (GIFT_WAY_ORDER as readonly string[]).includes(v);
}

/** Returns a plain-language problem with one way, or null when it's fine. */
export function giftWayError(way: GiftWay): string | null {
  if (way.type === "ask") return null;
  const value = normalizeWayValue(way.type, way.value);
  const ok = way.type === "zelle" ? validZelle(value) : PATTERNS[way.type].test(value);
  if (!ok) return ERRORS[way.type];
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
    const out: GiftWay = { type, value: normalizeWayValue(type, way.value) };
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

/** True when the page would show a Venmo, PayPal, Cash App or Zelle handle to anyone with the link. */
export function showsPublicHandle(ways: GiftWay[]): boolean {
  return ways.some((w) => w.type === "venmo" || w.type === "paypal" || w.type === "cashapp" || w.type === "zelle");
}
