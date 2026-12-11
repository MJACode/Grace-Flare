// Handler for the `gift-page` edge function: the logged-out side of Baby
// Future Fund (specs/003-future-fund). Relatives open /gift/:token, see how to
// give, and leave a name, amount, occasion, message and optional video.
//
// Lives in _shared with no Deno or remote imports so vitest can load it
// directly (src/test/giftPage.server.test.ts). index.ts only wires in
// supabase-js (service role), Deno.env and crypto.
//
// verify_jwt = false (supabase/config.toml): callers have no account. The
// page token is the only credential. The function runs as service_role and
// returns or accepts exactly the public fields below; the anon role has no
// access to gift tables, functions or the gift-videos bucket.
//
// Contract
//   GET  ?token=T[&e=EVENT_ID]
//     200 { page: { display_name, note, ways_to_give }, event }
//         event = { id, name, occasion, event_date, is_open,
//                   progress: { raised_cents, goal_cents } | null }
//         or null: no `e`, a malformed id, an unknown id, or another child's
//         event all look the same (never reveals whether an id exists).
//         progress is non-null only when the parent turned on show_progress
//         AND set a goal; raised_cents counts only gifts on this event that
//         the parent marked received (a giver's "I sent it" doesn't count).
//         A closed event still shows (is_open false); the page stays open.
//     200 { closed: true }   unknown token, page turned off, or owner not on
//                            Flare+. All three look the same on purpose.
//   POST { action: "submit", token, giver_name, giver_email?, amount_cents?,
//          occasion?, message?, video?: { mime, size }, event_id? }
//     event_id is kept only when it is an OPEN event of the page's child;
//     anything else is stored as null without an error.
//     200 { gift_id }                          no video
//     200 { gift_id, upload: { path, token } } video: upload with
//                                              storage.uploadToSignedUrl
//                                              (valid 2 hours), then finalize
//     400 { error: "invalid", field }
//     410 { error: "closed" }
//     429 { error: "rate_limited" }
//     500 { error: "save_failed" }
//   POST { action: "finalize", token, gift_id }
//     200 { video: "ready" | "failed" }
//     404 { error: "not_found" }  gift isn't a pending video on this page
//
// Rate limits (per page): 5 submissions per submitter per hour, 50 per day.
// The submitter is HMAC-SHA256(service role key, ip|page id); the raw IP is
// never stored, and the hash is nulled after 7 days by the
// gifts-submitter-hash-expiry cron.
//
// Logging: page ids and status codes only. Never giver names, emails,
// messages or IPs.

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const PER_SUBMITTER_PER_HOUR = 5;
export const PER_PAGE_PER_DAY = 50;
export const FINALIZE_WINDOW_MS = 3 * 60 * 60 * 1000;

export const VIDEO_TYPES: Readonly<Record<string, string>> = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
});

export const OCCASIONS = ["birthday", "holiday", "baby_shower", "just_because", "other"] as const;
export type Occasion = (typeof OCCASIONS)[number];

export type WayToGive =
  | { type: "ugift"; value: string; label: string }
  | { type: "venmo"; value: string; label?: string | null }
  | { type: "paypal"; value: string; label?: string | null }
  | { type: "cashapp"; value: string; label?: string | null }
  | { type: "zelle"; value: string; label?: string | null }
  | { type: "ask"; label?: string | null };

export type GiftPageRow = {
  id: string;
  child_id: string;
  parent_id: string;
  display_name: string;
  note: string | null;
  ways_to_give: WayToGive[];
  is_active: boolean;
};

/** Columns of public.gift_events the public page needs. */
export type GiftEventRow = {
  id: string;
  child_id: string;
  name: string;
  occasion: Occasion;
  event_date: string | null;
  goal_cents: number | null;
  show_progress: boolean;
  closes_on: string | null;
  closed_at: string | null;
};

export type PublicGiftEvent = {
  id: string;
  name: string;
  occasion: Occasion;
  event_date: string | null;
  is_open: boolean;
  progress: { raised_cents: number; goal_cents: number } | null;
};

export type NewGiftRow = {
  id: string;
  child_id: string;
  parent_id: string;
  gift_page_id: string;
  event_id: string | null;
  source: "page";
  giver_name: string;
  giver_email: string | null;
  amount_cents: number | null;
  occasion: Occasion | null;
  message: string | null;
  video_path: string | null;
  video_status: "none" | "pending";
  submitter_hash: string;
};

export type PendingGift = {
  id: string;
  gift_page_id: string | null;
  video_path: string | null;
  video_status: "none" | "pending" | "ready";
  created_at: string;
};

/** Everything the handler needs from Supabase, so tests can fake it. */
export interface GiftPageStore {
  findPageByToken(token: string): Promise<GiftPageRow | null>;
  ownerHasPlus(ownerId: string): Promise<boolean>;
  /** The event with this id IF it belongs to `childId`, else null. */
  findEvent(eventId: string, childId: string): Promise<GiftEventRow | null>;
  /** Sum of amount_cents of gifts on this event with received = true. */
  sumReceived(eventId: string): Promise<number>;
  /** Gifts on this page created at or after `sinceIso`, optionally for one submitter. */
  countSubmissions(pageId: string, sinceIso: string, submitterHash?: string): Promise<number>;
  insertGift(row: NewGiftRow): Promise<{ error: string | null }>;
  getGift(id: string): Promise<PendingGift | null>;
  setVideo(id: string, status: "ready" | "none"): Promise<{ error: string | null }>;
  createSignedUploadUrl(path: string): Promise<{ token: string } | null>;
  statObject(path: string): Promise<{ size: number; mimetype: string } | null>;
  removeObject(path: string): Promise<void>;
}

export interface GiftPageDeps {
  store: GiftPageStore;
  /** Secret used to hash submitters (the service role key in production). */
  hashKey: string;
  allowedOrigins: string[];
  now?: () => Date;
  randomUUID?: () => string;
  log?: (msg: string) => void;
}

export function corsHeadersFor(origin: string | null, allowed: string[]): Record<string, string> {
  const allow = origin && allowed.includes(origin) ? origin : (allowed[0] ?? "null");
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

/** "video/webm;codecs=vp8,opus" -> "video/webm" (MediaRecorder blob types carry codecs). */
export function baseMime(m: string): string {
  return m.split(";")[0].trim().toLowerCase();
}

// cf-connecting-ip first: Cloudflare sets it at the edge and a client can't
// forge it. The first X-Forwarded-For hop is client-controlled where a proxy
// appends, so it is only a fallback. Which header the Supabase edge gateway
// sets reliably is to be confirmed on live (legal-review-log 2026-12-09,
// follow-up 1); the 50-per-page-per-day cap holds either way.
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0].trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function hmacHex(key: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(data));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The public fields of a page; never ids, owner or child. (The upload path
 * returned by submit does carry ids: uploadToSignedUrl needs it, and the
 * signed token already encodes it.) */
export function publicPage(p: GiftPageRow) {
  return { display_name: p.display_name, note: p.note, ways_to_give: p.ways_to_give };
}

/** YYYY-MM-DD in UTC, the same calendar day as Postgres current_date on Supabase. */
export function utcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Mirrors the SQL definition: closed_at IS NULL AND (closes_on IS NULL OR closes_on >= current_date). */
export function eventIsOpen(e: Pick<GiftEventRow, "closed_at" | "closes_on">, today: string): boolean {
  return e.closed_at === null && (e.closes_on === null || e.closes_on >= today);
}

/**
 * The event for `raw` if it is a well-formed id of an event of this page's
 * child, else null. A lookup failure also gives null: the event is extra, so
 * it must never cost a giver the page or their gift.
 */
async function eventFor(
  store: GiftPageStore,
  page: GiftPageRow,
  raw: unknown,
  log: (m: string) => void,
): Promise<GiftEventRow | null> {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toLowerCase();
  if (!UUID_RE.test(id)) return null;
  try {
    const ev = await store.findEvent(id, page.child_id);
    // Re-check the child here too, so a store that ignored childId can't leak.
    return ev && ev.id === id && ev.child_id === page.child_id ? ev : null;
  } catch {
    log(`gift-page: event lookup failed page=${page.id}`);
    return null;
  }
}

async function publicEvent(
  store: GiftPageStore,
  ev: GiftEventRow,
  today: string,
  log: (m: string) => void,
): Promise<PublicGiftEvent> {
  let progress: PublicGiftEvent["progress"] = null;
  if (ev.show_progress && ev.goal_cents !== null) {
    try {
      progress = { raised_cents: await store.sumReceived(ev.id), goal_cents: ev.goal_cents };
    } catch {
      log(`gift-page: event progress failed event=${ev.id}`);
    }
  }
  return {
    id: ev.id,
    name: ev.name,
    occasion: ev.occasion,
    event_date: ev.event_date,
    is_open: eventIsOpen(ev, today),
    progress,
  };
}

type Validated =
  | {
      ok: true;
      giver_name: string;
      giver_email: string | null;
      amount_cents: number | null;
      occasion: Occasion | null;
      message: string | null;
      video: { mime: string; ext: string } | null;
    }
  | { ok: false; field: string };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function optText(v: unknown): string | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t === "" ? null : t;
}

export function validateSubmission(body: Record<string, unknown>): Validated {
  const name = typeof body.giver_name === "string" ? body.giver_name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 1 || name.length > 60) return { ok: false, field: "giver_name" };

  const email = optText(body.giver_email);
  if (email === undefined || (email !== null && (email.length > 254 || !EMAIL_RE.test(email)))) {
    return { ok: false, field: "giver_email" };
  }

  let amount: number | null = null;
  if (body.amount_cents !== undefined && body.amount_cents !== null) {
    const a = body.amount_cents;
    if (typeof a !== "number" || !Number.isInteger(a) || a < 0 || a > 10_000_000) {
      return { ok: false, field: "amount_cents" };
    }
    amount = a;
  }

  let occasion: Occasion | null = null;
  if (body.occasion !== undefined && body.occasion !== null) {
    if (typeof body.occasion !== "string" || !(OCCASIONS as readonly string[]).includes(body.occasion)) {
      return { ok: false, field: "occasion" };
    }
    occasion = body.occasion as Occasion;
  }

  const message = optText(body.message);
  if (message === undefined || (message !== null && message.length > 1000)) return { ok: false, field: "message" };

  let video: { mime: string; ext: string } | null = null;
  if (body.video !== undefined && body.video !== null) {
    const v = body.video as { mime?: unknown; size?: unknown };
    const mime = typeof v.mime === "string" ? baseMime(v.mime) : "";
    const ext = VIDEO_TYPES[mime];
    if (!ext || typeof v.size !== "number" || !(v.size > 0) || v.size > MAX_VIDEO_BYTES) {
      return { ok: false, field: "video" };
    }
    video = { mime, ext };
  }

  return { ok: true, giver_name: name, giver_email: email, amount_cents: amount, occasion, message, video };
}

/** Active page whose owner has Flare+, or null ("closed"). */
async function openPage(store: GiftPageStore, token: unknown): Promise<GiftPageRow | null> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  const page = await store.findPageByToken(token);
  if (!page || !page.is_active) return null;
  if (!(await store.ownerHasPlus(page.parent_id))) return null;
  return page;
}

export async function handleGiftPage(req: Request, deps: GiftPageDeps): Promise<Response> {
  const cors = corsHeadersFor(req.headers.get("origin"), deps.allowedOrigins);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  const { store } = deps;

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  try {
    if (req.method === "GET") {
      const params = new URL(req.url).searchParams;
      const page = await openPage(store, params.get("token"));
      if (!page) return json(200, { closed: true });
      const ev = await eventFor(store, page, params.get("e"), log);
      const event = ev ? await publicEvent(store, ev, utcDate(now()), log) : null;
      return json(200, { page: publicPage(page), event });
    }

    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json(400, { error: "invalid", field: "body" });
      body = parsed as Record<string, unknown>;
    } catch {
      return json(400, { error: "invalid", field: "body" });
    }

    if (body.action === "submit") {
      const v = validateSubmission(body);
      if ("field" in v) return json(400, { error: "invalid", field: v.field });

      const page = await openPage(store, body.token);
      if (!page) return json(410, { error: "closed" });

      const hash = await hmacHex(deps.hashKey, `${clientIp(req)}|${page.id}`);
      const t = now().getTime();
      const [mine, total, ev] = await Promise.all([
        store.countSubmissions(page.id, new Date(t - 60 * 60 * 1000).toISOString(), hash),
        store.countSubmissions(page.id, new Date(t - 24 * 60 * 60 * 1000).toISOString()),
        eventFor(store, page, body.event_id, log),
      ]);
      if (mine >= PER_SUBMITTER_PER_HOUR || total >= PER_PAGE_PER_DAY) {
        log(`gift-page: rate limited page=${page.id}`);
        return json(429, { error: "rate_limited" });
      }

      const id = (deps.randomUUID ?? (() => crypto.randomUUID()))();
      const videoPath = v.video ? `${page.parent_id}/${page.child_id}/${id}.${v.video.ext}` : null;
      const ins = await store.insertGift({
        id,
        child_id: page.child_id,
        parent_id: page.parent_id,
        gift_page_id: page.id,
        // Closed or foreign events are dropped, not rejected: the gift still counts.
        event_id: ev && eventIsOpen(ev, utcDate(now())) ? ev.id : null,
        source: "page",
        giver_name: v.giver_name,
        giver_email: v.giver_email,
        amount_cents: v.amount_cents,
        occasion: v.occasion,
        message: v.message,
        video_path: videoPath,
        video_status: videoPath ? "pending" : "none",
        submitter_hash: hash,
      });
      if (ins.error) {
        log(`gift-page: insert failed page=${page.id}`);
        return json(500, { error: "save_failed" });
      }

      if (!videoPath) return json(200, { gift_id: id });

      const signed = await store.createSignedUploadUrl(videoPath);
      if (!signed) {
        // Keep the written gift; drop the video so the row doesn't stay pending.
        await store.setVideo(id, "none");
        log(`gift-page: signed upload failed page=${page.id}`);
        return json(200, { gift_id: id, upload: null });
      }
      return json(200, { gift_id: id, upload: { path: videoPath, token: signed.token } });
    }

    if (body.action === "finalize") {
      const page = await openPage(store, body.token);
      if (!page) return json(410, { error: "closed" });
      if (typeof body.gift_id !== "string" || !UUID_RE.test(body.gift_id)) return json(404, { error: "not_found" });

      const gift = await store.getGift(body.gift_id);
      if (
        !gift ||
        gift.gift_page_id !== page.id ||
        gift.video_status !== "pending" ||
        !gift.video_path ||
        now().getTime() - new Date(gift.created_at).getTime() > FINALIZE_WINDOW_MS
      ) {
        return json(404, { error: "not_found" });
      }

      const stat = await store.statObject(gift.video_path);
      const ext = gift.video_path.split(".").pop();
      const ok =
        !!stat && stat.size > 0 && stat.size <= MAX_VIDEO_BYTES && VIDEO_TYPES[baseMime(stat.mimetype)] === ext;
      if (!ok) {
        if (stat) await store.removeObject(gift.video_path);
        await store.setVideo(gift.id, "none");
        return json(200, { video: "failed" });
      }
      const upd = await store.setVideo(gift.id, "ready");
      if (upd.error) return json(500, { error: "save_failed" });
      return json(200, { video: "ready" });
    }

    return json(400, { error: "invalid", field: "action" });
  } catch (e) {
    log(`gift-page: unexpected ${e instanceof Error ? e.name : "error"}`);
    return json(500, { error: "server_error" });
  }
}
