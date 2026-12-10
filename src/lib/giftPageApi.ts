// Client for the logged-out Baby Future Fund gift page (specs/003-future-fund).
// Talks to the `gift-page` edge function (contract in
// supabase/functions/_shared/giftPage.ts). The page token is the only
// credential; nothing here needs or sends a user session.

import { supabase } from "@/integrations/supabase/client";
import { GIFT_VIDEO_BUCKET } from "@/lib/giftVideos";
import { parseWays, type GiftWay } from "@/lib/giftWays";
import { isOccasion, type GiftOccasion as Occasion } from "@/lib/gifts";

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL ?? "https://ieuznbvvwdvhtirzwkly.supabase.co"}/functions/v1/gift-page`;

export const GIFT_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const GIFT_EVENT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_GIFT_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_GIFT_VIDEO_SECONDS = 60;
export const GIFT_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const MAX_GIVER_NAME = 60;
export const MAX_GIFT_MESSAGE = 1000;
export const MAX_GIFT_DOLLARS = 100_000;

/** An event shared as /gift/<token>?e=<id> (spec 003, decision 2026-12-10 #4). */
export interface PublicGiftEvent {
  id: string;
  name: string;
  occasion: Occasion;
  /** YYYY-MM-DD, or null when the parent didn't set a date. */
  event_date: string | null;
  /** False once the parent closed it or 30 days after its date. The page stays open. */
  is_open: boolean;
  /** Only when the parent turned on "Show progress to family" and set a goal. */
  progress: { raised_cents: number; goal_cents: number } | null;
}

export interface PublicGiftPage {
  display_name: string;
  note: string | null;
  ways: GiftWay[];
  /** The event from the link's ?e=, or null (none, unknown, or not this child's). */
  event: PublicGiftEvent | null;
}

export type LoadResult = { kind: "open"; page: PublicGiftPage } | { kind: "closed" };

export type GiftSubmission = {
  giver_name: string;
  giver_email?: string | null;
  amount_cents?: number | null;
  occasion?: Occasion | null;
  message?: string | null;
  video?: { mime: string; size: number } | null;
  /** The event from the link. The server keeps it only if it is open and this child's. */
  event_id?: string | null;
};

/** Why a request failed, in terms the page can explain. */
export type GiftPageErrorKind = "invalid" | "closed" | "rate_limited" | "network" | "server";

export class GiftPageError extends Error {
  constructor(public kind: GiftPageErrorKind, public field?: string) {
    super(kind === "invalid" && field ? `invalid:${field}` : kind);
    this.name = "GiftPageError";
  }
}

/** "video/webm;codecs=vp8,opus" -> "video/webm". */
export function baseVideoMime(m: string): string {
  return m.split(";")[0].trim().toLowerCase();
}

export function isAllowedVideoType(m: string): boolean {
  return (GIFT_VIDEO_TYPES as readonly string[]).includes(baseVideoMime(m));
}

/** `?for=birthday` from an invite link. Anything off the fixed list is ignored. */
export function occasionFromQuery(v: string | null): Occasion | null {
  return v && isOccasion(v) ? v : null;
}

async function call(init: RequestInit & { query?: string }): Promise<Response> {
  const { query, ...rest } = init;
  try {
    return await fetch(query ? `${FUNCTION_URL}?${query}` : FUNCTION_URL, {
      ...rest,
      headers: { "Content-Type": "application/json", ...(rest.headers ?? {}) },
    });
  } catch {
    throw new GiftPageError("network");
  }
}

async function errorFrom(res: Response): Promise<GiftPageError> {
  if (res.status === 410) return new GiftPageError("closed");
  if (res.status === 429) return new GiftPageError("rate_limited");
  if (res.status === 400) {
    const body = await res.json().catch(() => null);
    return new GiftPageError("invalid", typeof body?.field === "string" ? body.field : undefined);
  }
  return new GiftPageError("server");
}

const isCents = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Reads the event defensively: anything malformed is treated as no event. */
export function parseGiftEvent(raw: unknown): PublicGiftEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== "string" || typeof e.name !== "string" || !isOccasion(e.occasion)) return null;
  const p = e.progress as Record<string, unknown> | null | undefined;
  const progress =
    p && typeof p === "object" && isCents(p.raised_cents) && isCents(p.goal_cents) && p.goal_cents > 0
      ? { raised_cents: p.raised_cents, goal_cents: p.goal_cents }
      : null;
  return {
    id: e.id,
    name: e.name,
    occasion: e.occasion,
    event_date: typeof e.event_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.event_date) ? e.event_date : null,
    is_open: e.is_open === true,
    progress,
  };
}

/** `?e=` from a gift link; anything that isn't an event id is ignored. */
export function eventIdFromQuery(v: string | null): string | null {
  return v && GIFT_EVENT_ID_RE.test(v.trim()) ? v.trim().toLowerCase() : null;
}

export async function loadGiftPage(token: string, eventId?: string | null): Promise<LoadResult> {
  if (!GIFT_TOKEN_RE.test(token)) return { kind: "closed" };
  const e = eventIdFromQuery(eventId ?? null);
  const query = `token=${encodeURIComponent(token)}${e ? `&e=${e}` : ""}`;
  const res = await call({ method: "GET", query });
  if (!res.ok) throw await errorFrom(res);
  const body = await res.json().catch(() => null);
  if (body?.closed === true) return { kind: "closed" };
  const p = body?.page;
  if (!p || typeof p.display_name !== "string") throw new GiftPageError("server");
  return {
    kind: "open",
    page: {
      display_name: p.display_name,
      note: typeof p.note === "string" && p.note.trim() ? p.note : null,
      ways: parseWays(p.ways_to_give),
      event: parseGiftEvent(body?.event),
    },
  };
}

export async function submitGift(
  token: string,
  gift: GiftSubmission,
): Promise<{ giftId: string; upload: { path: string; token: string } | null }> {
  const res = await call({ method: "POST", body: JSON.stringify({ action: "submit", token, ...gift }) });
  if (!res.ok) throw await errorFrom(res);
  const body = await res.json().catch(() => null);
  if (typeof body?.gift_id !== "string") throw new GiftPageError("server");
  const up = body.upload;
  return {
    giftId: body.gift_id,
    upload: up && typeof up.path === "string" && typeof up.token === "string" ? { path: up.path, token: up.token } : null,
  };
}

/** Uploads the video to the signed URL from submit. Throws on failure. */
export async function uploadGiftVideo(upload: { path: string; token: string }, file: Blob, mime: string): Promise<void> {
  const { error } = await supabase.storage
    .from(GIFT_VIDEO_BUCKET)
    .uploadToSignedUrl(upload.path, upload.token, file, { contentType: baseVideoMime(mime) });
  if (error) throw new GiftPageError("network");
}

export async function finalizeGift(token: string, giftId: string): Promise<"ready" | "failed"> {
  const res = await call({ method: "POST", body: JSON.stringify({ action: "finalize", token, gift_id: giftId }) });
  if (!res.ok) throw await errorFrom(res);
  const body = await res.json().catch(() => null);
  return body?.video === "ready" ? "ready" : "failed";
}

/** Plain-language copy for each failure (constitution VI: say what happened). */
export function describeGiftPageError(e: unknown): string {
  const kind = e instanceof GiftPageError ? e.kind : "server";
  switch (kind) {
    case "closed":
      return "This gift page isn't taking gifts right now. Check with the parents.";
    case "rate_limited":
      return "This gift page has had a lot of gifts in a short time. Please try again later.";
    case "network":
      return "We couldn't reach Grace Flare. Check your connection and try again.";
    case "invalid":
      return "Something in the form needs another look.";
    default:
      return "Something went wrong on our side. Please try again in a few minutes.";
  }
}
