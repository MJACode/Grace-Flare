import { describe, expect, it } from "vitest";

import {
  MAX_VIDEO_BYTES,
  PER_PAGE_PER_DAY,
  PER_SUBMITTER_PER_HOUR,
  clientIp,
  corsHeadersFor,
  handleGiftPage,
  hmacHex,
  validateSubmission,
  eventIsOpen,
  type GiftEventRow,
  type GiftPageDeps,
  type GiftPageRow,
  type GiftPageStore,
  type NewGiftRow,
  type PendingGift,
} from "../../supabase/functions/_shared/giftPage";

// Locks the gift-page edge function contract (Baby Future Fund, spec 003),
// imported straight from supabase/functions/_shared (same pattern as
// requestFeature.server.test.ts). A fake store models gift_pages, gifts,
// owner_has_plus and the gift-videos bucket.

const TOKEN = "A".repeat(43);
const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const CHILD = "a1a1a1a1-0000-4000-8000-0000000000a1";
const PAGE_ID = "99999999-0000-4000-8000-000000000099";
const GIFT_ID = "11111111-1111-4111-8111-111111111111";
const ORIGIN = "https://graceflare.com";
const NOW = new Date("2026-12-10T12:00:00.000Z");
const EVENT_ID = "e1e1e1e1-0000-4000-8000-0000000000e1";
const OTHER_CHILD = "b1b1b1b1-0000-4000-8000-0000000000b1";

function event(over: Partial<GiftEventRow> = {}): GiftEventRow {
  return {
    id: EVENT_ID,
    child_id: CHILD,
    name: "Ava turns 1",
    occasion: "birthday",
    event_date: "2026-12-20",
    goal_cents: 50_000,
    show_progress: true,
    closes_on: "2027-01-19",
    closed_at: null,
    ...over,
  };
}

function page(over: Partial<GiftPageRow> = {}): GiftPageRow {
  return {
    id: PAGE_ID,
    child_id: CHILD,
    parent_id: OWNER,
    display_name: "Ava",
    note: "Saving for school",
    ways_to_give: [{ type: "ugift", value: "AB12-CD34", label: "NY 529" }, { type: "ask" }],
    is_active: true,
    ...over,
  };
}

function fakeStore(opts: {
  page?: GiftPageRow | null;
  plus?: boolean;
  mine?: number;
  total?: number;
  insertError?: string;
  gift?: PendingGift | null;
  stat?: { size: number; mimetype: string } | null;
  signFails?: boolean;
  /** Every event in the fake DB, any child. findEvent filters by child like the real query. */
  events?: GiftEventRow[];
  raised?: number;
  eventLookupFails?: boolean;
} = {}) {
  const inserted: NewGiftRow[] = [];
  const videoSets: Array<[string, string]> = [];
  const removed: string[] = [];
  const countCalls: Array<{ since: string; hash?: string }> = [];
  const eventLookups: Array<[string, string]> = [];
  const sumCalls: string[] = [];
  const store: GiftPageStore = {
    async findPageByToken(t) {
      return t === TOKEN ? (opts.page === undefined ? page() : opts.page) : null;
    },
    async ownerHasPlus() {
      return opts.plus ?? true;
    },
    async findEvent(id, childId) {
      eventLookups.push([id, childId]);
      if (opts.eventLookupFails) throw new Error("event_lookup_failed");
      return (opts.events ?? []).find((e) => e.id === id && e.child_id === childId) ?? null;
    },
    async sumReceived(id) {
      sumCalls.push(id);
      return opts.raised ?? 0;
    },
    async countSubmissions(_p, since, hash) {
      countCalls.push({ since, hash });
      return hash ? (opts.mine ?? 0) : (opts.total ?? 0);
    },
    async insertGift(row) {
      if (opts.insertError) return { error: opts.insertError };
      inserted.push(row);
      return { error: null };
    },
    async getGift() {
      return opts.gift ?? null;
    },
    async setVideo(id, status) {
      videoSets.push([id, status]);
      return { error: null };
    },
    async createSignedUploadUrl() {
      return opts.signFails ? null : { token: "signed-token" };
    },
    async statObject() {
      return opts.stat ?? null;
    },
    async removeObject(path) {
      removed.push(path);
    },
  };
  return { store, inserted, videoSets, removed, countCalls, eventLookups, sumCalls };
}

function deps(store: GiftPageStore, over: Partial<GiftPageDeps> = {}): GiftPageDeps {
  return {
    store,
    hashKey: "test-key",
    allowedOrigins: [ORIGIN],
    now: () => NOW,
    randomUUID: () => GIFT_ID,
    ...over,
  };
}

const get = (token: string | null) =>
  new Request(`https://fn.test/gift-page${token === null ? "" : `?token=${token}`}`, {
    headers: { origin: ORIGIN },
  });
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://fn.test/gift-page", {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": "203.0.113.7", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const submit = (over: Record<string, unknown> = {}) =>
  post({ action: "submit", token: TOKEN, giver_name: "Grandma Jo", amount_cents: 5000, message: "Love you", ...over });

describe("GET page", () => {
  it("returns only the public fields of an open page", async () => {
    const { store } = fakeStore();
    const res = await handleGiftPage(get(TOKEN), deps(store));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      page: {
        display_name: "Ava",
        note: "Saving for school",
        ways_to_give: [{ type: "ugift", value: "AB12-CD34", label: "NY 529" }, { type: "ask" }],
      },
      event: null,
    });
    expect(JSON.stringify(body)).not.toContain(OWNER);
    expect(JSON.stringify(body)).not.toContain(CHILD);
    expect(JSON.stringify(body)).not.toContain(PAGE_ID);
  });

  it.each([
    ["unknown token", fakeStore().store, "B".repeat(43)],
    ["malformed token", fakeStore().store, "short"],
    ["missing token", fakeStore().store, null],
    ["page turned off", fakeStore({ page: page({ is_active: false }) }).store, TOKEN],
    ["owner not on Flare+", fakeStore({ plus: false }).store, TOKEN],
  ])("%s looks the same: { closed: true }", async (_label, store, token) => {
    const res = await handleGiftPage(get(token as string | null), deps(store));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ closed: true });
  });
});

describe("GET page with an event (?e=)", () => {
  const getEvent = (e: string) =>
    new Request(`https://fn.test/gift-page?token=${TOKEN}&e=${encodeURIComponent(e)}`, { headers: { origin: ORIGIN } });

  it("returns the event with progress when the parent shows progress and set a goal", async () => {
    const f = fakeStore({ events: [event()], raised: 12_500 });
    const body = await (await handleGiftPage(getEvent(EVENT_ID), deps(f.store))).json();
    expect(body.event).toEqual({
      id: EVENT_ID,
      name: "Ava turns 1",
      occasion: "birthday",
      event_date: "2026-12-20",
      is_open: true,
      progress: { raised_cents: 12_500, goal_cents: 50_000 },
    });
    expect(f.eventLookups).toEqual([[EVENT_ID, CHILD]]);
    expect(f.sumCalls).toEqual([EVENT_ID]);
    expect(JSON.stringify(body)).not.toContain(CHILD);
    expect(body.page.display_name).toBe("Ava");
  });

  it("hides progress (and never sums gifts) unless show_progress is on", async () => {
    const f = fakeStore({ events: [event({ show_progress: false })], raised: 12_500 });
    const body = await (await handleGiftPage(getEvent(EVENT_ID), deps(f.store))).json();
    expect(body.event.progress).toBeNull();
    expect(JSON.stringify(body)).not.toContain("50000");
    expect(JSON.stringify(body)).not.toContain("12500");
    expect(f.sumCalls).toEqual([]);
  });

  it("hides progress when there is no goal, even with show_progress on", async () => {
    const f = fakeStore({ events: [event({ goal_cents: null })], raised: 12_500 });
    const body = await (await handleGiftPage(getEvent(EVENT_ID), deps(f.store))).json();
    expect(body.event.progress).toBeNull();
    expect(f.sumCalls).toEqual([]);
  });

  it.each([
    ["another child's event", [event({ child_id: OTHER_CHILD })], EVENT_ID],
    ["an unknown event id", [event()], "e2e2e2e2-0000-4000-8000-0000000000e2"],
    ["a malformed event id", [event()], "not-a-uuid"],
  ])("%s gives event: null and keeps the page open", async (_l, events, id) => {
    const f = fakeStore({ events });
    const res = await handleGiftPage(getEvent(id), deps(f.store));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.event).toBeNull();
    expect(body.page.display_name).toBe("Ava");
    expect(f.sumCalls).toEqual([]);
  });

  it("a store that ignores the child filter still can't leak another child's event", async () => {
    const f = fakeStore();
    f.store.findEvent = async () => event({ child_id: OTHER_CHILD });
    const body = await (await handleGiftPage(getEvent(EVENT_ID), deps(f.store))).json();
    expect(body.event).toBeNull();
  });

  it("an event lookup failure gives event: null, not a 500", async () => {
    const f = fakeStore({ eventLookupFails: true });
    const res = await handleGiftPage(getEvent(EVENT_ID), deps(f.store));
    expect(res.status).toBe(200);
    expect((await res.json()).event).toBeNull();
  });

  it.each([
    ["closed by the parent", event({ closed_at: "2026-12-01T00:00:00Z" })],
    ["past its closes_on date", event({ closes_on: "2026-12-09" })],
  ])("an event %s still shows, with is_open false", async (_l, ev) => {
    const body = await (await handleGiftPage(getEvent(EVENT_ID), deps(fakeStore({ events: [ev] }).store))).json();
    expect(body.event).toMatchObject({ id: EVENT_ID, is_open: false });
  });

  it("a closed page stays closed whatever the event", async () => {
    const f = fakeStore({ plus: false, events: [event()] });
    expect(await (await handleGiftPage(getEvent(EVENT_ID), deps(f.store))).json()).toEqual({ closed: true });
    expect(f.eventLookups).toEqual([]);
  });

  it("eventIsOpen matches the SQL rule, including the closes_on day itself", () => {
    expect(eventIsOpen({ closed_at: null, closes_on: null }, "2026-12-10")).toBe(true);
    expect(eventIsOpen({ closed_at: null, closes_on: "2026-12-10" }, "2026-12-10")).toBe(true);
    expect(eventIsOpen({ closed_at: null, closes_on: "2026-12-09" }, "2026-12-10")).toBe(false);
    expect(eventIsOpen({ closed_at: "2026-12-01T00:00:00Z", closes_on: null }, "2026-12-10")).toBe(false);
  });
});

describe("submit", () => {
  it("saves a text gift as a page gift with a submitter hash and no video", async () => {
    const f = fakeStore();
    const res = await handleGiftPage(submit({ occasion: "birthday", giver_email: "jo@example.com" }), deps(f.store));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ gift_id: GIFT_ID });
    expect(f.inserted).toHaveLength(1);
    const row = f.inserted[0];
    expect(row).toMatchObject({
      id: GIFT_ID,
      child_id: CHILD,
      parent_id: OWNER,
      gift_page_id: PAGE_ID,
      event_id: null,
      source: "page",
      giver_name: "Grandma Jo",
      giver_email: "jo@example.com",
      amount_cents: 5000,
      occasion: "birthday",
      message: "Love you",
      video_path: null,
      video_status: "none",
    });
    expect(row.submitter_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.submitter_hash).not.toContain("203.0.113.7");
  });

  it("links the gift to an open event of the page's child", async () => {
    const f = fakeStore({ events: [event()] });
    const res = await handleGiftPage(submit({ event_id: EVENT_ID }), deps(f.store));
    expect(res.status).toBe(200);
    expect(f.inserted[0].event_id).toBe(EVENT_ID);
    expect(f.eventLookups).toEqual([[EVENT_ID, CHILD]]);
  });

  it.each([
    ["another child's event", { events: [event({ child_id: OTHER_CHILD })] }, EVENT_ID],
    ["a closed event", { events: [event({ closed_at: "2026-12-01T00:00:00Z" })] }, EVENT_ID],
    ["an event past closes_on", { events: [event({ closes_on: "2026-12-09" })] }, EVENT_ID],
    ["an unknown event", { events: [] }, EVENT_ID],
    ["a malformed id", { events: [event()] }, "x"],
    ["a non-string id", { events: [event()] }, 42],
    ["a failed lookup", { events: [event()], eventLookupFails: true }, EVENT_ID],
  ])("stores event_id null for %s, without an error", async (_l, opts, id) => {
    const f = fakeStore(opts);
    const res = await handleGiftPage(submit({ event_id: id }), deps(f.store));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ gift_id: GIFT_ID });
    expect(f.inserted).toHaveLength(1);
    expect(f.inserted[0].event_id).toBeNull();
  });

  it("accepts MediaRecorder MIME types with codec parameters", async () => {
    const f = fakeStore();
    const res = await handleGiftPage(submit({ video: { mime: "video/webm;codecs=vp8,opus", size: 1000 } }), deps(f.store));
    expect(res.status).toBe(200);
    expect(f.inserted[0].video_path).toBe(`${OWNER}/${CHILD}/${GIFT_ID}.webm`);
  });

  it("issues a signed upload for a video in the owner's folder", async () => {
    const f = fakeStore();
    const res = await handleGiftPage(submit({ video: { mime: "video/mp4", size: 20_000_000 } }), deps(f.store));
    expect(await res.json()).toEqual({
      gift_id: GIFT_ID,
      upload: { path: `${OWNER}/${CHILD}/${GIFT_ID}.mp4`, token: "signed-token" },
    });
    expect(f.inserted[0]).toMatchObject({ video_path: `${OWNER}/${CHILD}/${GIFT_ID}.mp4`, video_status: "pending" });
  });

  it("keeps the gift but drops the video when the signed upload can't be created", async () => {
    const f = fakeStore({ signFails: true });
    const res = await handleGiftPage(submit({ video: { mime: "video/webm", size: 1000 } }), deps(f.store));
    expect(await res.json()).toEqual({ gift_id: GIFT_ID, upload: null });
    expect(f.videoSets).toEqual([[GIFT_ID, "none"]]);
  });

  it.each([
    ["giver_name", { giver_name: "   " }],
    ["giver_name", { giver_name: "x".repeat(61) }],
    ["giver_email", { giver_email: "not-an-email" }],
    ["amount_cents", { amount_cents: -1 }],
    ["amount_cents", { amount_cents: 12.5 }],
    ["amount_cents", { amount_cents: "50" }],
    ["occasion", { occasion: "wedding" }],
    ["message", { message: "x".repeat(1001) }],
    ["video", { video: { mime: "video/avi", size: 10 } }],
    ["video", { video: { mime: "video/mp4", size: MAX_VIDEO_BYTES + 1 } }],
    ["video", { video: { mime: "video/mp4", size: 0 } }],
  ])("rejects a bad %s with 400 and saves nothing", async (field, over) => {
    const f = fakeStore();
    const res = await handleGiftPage(submit(over), deps(f.store));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid", field });
    expect(f.inserted).toHaveLength(0);
  });

  it("returns 410 for a closed page and saves nothing", async () => {
    const f = fakeStore({ plus: false });
    const res = await handleGiftPage(submit(), deps(f.store));
    expect(res.status).toBe(410);
    expect(f.inserted).toHaveLength(0);
  });

  it(`rate-limits at ${PER_SUBMITTER_PER_HOUR} per submitter per hour`, async () => {
    const f = fakeStore({ mine: PER_SUBMITTER_PER_HOUR });
    const res = await handleGiftPage(submit(), deps(f.store));
    expect(res.status).toBe(429);
    expect(f.inserted).toHaveLength(0);
    const hourly = f.countCalls.find((c) => c.hash);
    expect(hourly?.since).toBe("2026-12-10T11:00:00.000Z");
  });

  it(`rate-limits at ${PER_PAGE_PER_DAY} per page per day`, async () => {
    const f = fakeStore({ total: PER_PAGE_PER_DAY });
    const res = await handleGiftPage(submit(), deps(f.store));
    expect(res.status).toBe(429);
    expect(f.countCalls.find((c) => !c.hash)?.since).toBe("2026-12-09T12:00:00.000Z");
  });

  it("returns 500 save_failed when the insert fails", async () => {
    const f = fakeStore({ insertError: "boom" });
    const res = await handleGiftPage(submit(), deps(f.store));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "save_failed" });
  });

  it("rejects bodies that aren't JSON objects", async () => {
    const f = fakeStore();
    expect((await handleGiftPage(post("not json"), deps(f.store))).status).toBe(400);
    expect((await handleGiftPage(post([1, 2]), deps(f.store))).status).toBe(400);
    expect((await handleGiftPage(post({ action: "nope", token: TOKEN }), deps(f.store))).status).toBe(400);
  });
});

describe("finalize", () => {
  const pending = (over: Partial<PendingGift> = {}): PendingGift => ({
    id: GIFT_ID,
    gift_page_id: PAGE_ID,
    video_path: `${OWNER}/${CHILD}/${GIFT_ID}.mp4`,
    video_status: "pending",
    created_at: "2026-12-10T11:50:00.000Z",
    ...over,
  });
  const finalize = () => post({ action: "finalize", token: TOKEN, gift_id: GIFT_ID });

  it("marks a correctly uploaded video ready", async () => {
    const f = fakeStore({ gift: pending(), stat: { size: 5_000_000, mimetype: "video/mp4" } });
    const res = await handleGiftPage(finalize(), deps(f.store));
    expect(await res.json()).toEqual({ video: "ready" });
    expect(f.videoSets).toEqual([[GIFT_ID, "ready"]]);
  });

  it("finalize accepts a stored MIME type with codec parameters", async () => {
    const f = fakeStore({ gift: pending({ video_path: `${OWNER}/${CHILD}/${GIFT_ID}.webm` }), stat: { size: 10, mimetype: "video/webm;codecs=vp9" } });
    expect(await (await handleGiftPage(finalize(), deps(f.store))).json()).toEqual({ video: "ready" });
  });

  it.each([
    ["missing object", null],
    ["oversized object", { size: MAX_VIDEO_BYTES + 1, mimetype: "video/mp4" }],
    ["type doesn't match the extension", { size: 10, mimetype: "video/webm" }],
  ])("%s: removes it and clears the video", async (_l, stat) => {
    const f = fakeStore({ gift: pending(), stat });
    const res = await handleGiftPage(finalize(), deps(f.store));
    expect(await res.json()).toEqual({ video: "failed" });
    expect(f.videoSets).toEqual([[GIFT_ID, "none"]]);
    expect(f.removed).toEqual(stat ? [`${OWNER}/${CHILD}/${GIFT_ID}.mp4`] : []);
  });

  it.each([
    ["a gift from another page", pending({ gift_page_id: "88888888-0000-4000-8000-000000000088" })],
    ["a gift that's already ready", pending({ video_status: "ready" })],
    ["a gift without a video", pending({ video_status: "none", video_path: null })],
    ["a gift older than the upload window", pending({ created_at: "2026-12-10T08:00:00.000Z" })],
  ])("404s for %s", async (_l, gift) => {
    const f = fakeStore({ gift, stat: { size: 10, mimetype: "video/mp4" } });
    const res = await handleGiftPage(finalize(), deps(f.store));
    expect(res.status).toBe(404);
    expect(f.videoSets).toHaveLength(0);
  });
});

describe("helpers", () => {
  it("CORS echoes an allowed origin and never a foreign one", () => {
    expect(corsHeadersFor(ORIGIN, [ORIGIN])["Access-Control-Allow-Origin"]).toBe(ORIGIN);
    expect(corsHeadersFor("https://evil.example", [ORIGIN])["Access-Control-Allow-Origin"]).toBe(ORIGIN);
  });

  it("answers preflight with 204", async () => {
    const res = await handleGiftPage(
      new Request("https://fn.test/gift-page", { method: "OPTIONS", headers: { origin: ORIGIN } }),
      deps(fakeStore().store),
    );
    expect(res.status).toBe(204);
  });

  it("prefers cf-connecting-ip over a client-supplied x-forwarded-for", () => {
    const req = new Request("https://fn.test", {
      headers: { "cf-connecting-ip": "192.0.2.9", "x-forwarded-for": "198.51.100.1" },
    });
    expect(clientIp(req)).toBe("192.0.2.9");
  });

  it("falls back to the first x-forwarded-for address", () => {
    const req = new Request("https://fn.test", { headers: { "x-forwarded-for": "198.51.100.1, 10.0.0.1" } });
    expect(clientIp(req)).toBe("198.51.100.1");
    expect(clientIp(new Request("https://fn.test"))).toBe("unknown");
  });

  it("hashes the same submitter differently per page", async () => {
    const a = await hmacHex("k", "203.0.113.7|page-a");
    const b = await hmacHex("k", "203.0.113.7|page-b");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it("trims and collapses the giver's name", () => {
    const v = validateSubmission({ giver_name: "  Grandma   Jo " });
    expect(v).toMatchObject({ ok: true, giver_name: "Grandma Jo", message: null, video: null });
  });
});
