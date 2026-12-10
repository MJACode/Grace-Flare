import {
  GiftPageError,
  describeGiftPageError,
  eventIdFromQuery,
  finalizeGift,
  loadGiftPage,
  occasionFromQuery,
  submitGift,
} from "@/lib/giftPageApi";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const TOKEN = "a".repeat(43);
const fetchMock = vi.fn();

function reply(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("occasionFromQuery", () => {
  it("accepts only the fixed list", () => {
    expect(occasionFromQuery("birthday")).toBe("birthday");
    expect(occasionFromQuery("baby_shower")).toBe("baby_shower");
    expect(occasionFromQuery("wedding")).toBeNull();
    expect(occasionFromQuery("constructor")).toBeNull();
    expect(occasionFromQuery("toString")).toBeNull();
    expect(occasionFromQuery(null)).toBeNull();
  });
});

describe("loadGiftPage", () => {
  it("treats a malformed token as closed without calling the server", async () => {
    await expect(loadGiftPage("short")).resolves.toEqual({ kind: "closed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the public page with known ways only", async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, {
        page: {
          display_name: "Rosie",
          note: "  ",
          ways_to_give: [{ type: "venmo", value: "@rosie-fund" }, { type: "crypto", value: "x" }],
        },
      }),
    );
    const res = await loadGiftPage(TOKEN);
    expect(res).toEqual({
      kind: "open",
      page: { display_name: "Rosie", note: null, ways: [{ type: "venmo", value: "@rosie-fund", label: null }], event: null },
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(`/functions/v1/gift-page?token=${TOKEN}`);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("&e=");
  });

  const EVENT_ID = "e1e1e1e1-0000-4000-8000-0000000000e1";
  const pageWith = (event: unknown) =>
    reply(200, { page: { display_name: "Rosie", note: null, ways_to_give: [{ type: "ask" }] }, event });

  it("sends the event id and returns the event with progress", async () => {
    fetchMock.mockReturnValueOnce(
      pageWith({
        id: EVENT_ID,
        name: "Rosie turns 1",
        occasion: "birthday",
        event_date: "2026-12-20",
        is_open: true,
        progress: { raised_cents: 12500, goal_cents: 50000 },
      }),
    );
    const res = await loadGiftPage(TOKEN, EVENT_ID.toUpperCase());
    expect(String(fetchMock.mock.calls[0][0])).toContain(`token=${TOKEN}&e=${EVENT_ID}`);
    expect(res.kind === "open" && res.page.event).toEqual({
      id: EVENT_ID,
      name: "Rosie turns 1",
      occasion: "birthday",
      event_date: "2026-12-20",
      is_open: true,
      progress: { raised_cents: 12500, goal_cents: 50000 },
    });
  });

  it("returns an event without progress when the server hides it", async () => {
    fetchMock.mockReturnValueOnce(
      pageWith({ id: EVENT_ID, name: "Holidays", occasion: "holiday", event_date: null, is_open: false, progress: null }),
    );
    const res = await loadGiftPage(TOKEN, EVENT_ID);
    expect(res.kind === "open" && res.page.event).toEqual({
      id: EVENT_ID,
      name: "Holidays",
      occasion: "holiday",
      event_date: null,
      is_open: false,
      progress: null,
    });
  });

  it.each([
    ["null", null],
    ["missing name", { id: EVENT_ID, occasion: "birthday", is_open: true }],
    ["unknown occasion", { id: EVENT_ID, name: "x", occasion: "wedding", is_open: true }],
    ["an array", []],
  ])("treats a %s event as no event", async (_l, event) => {
    fetchMock.mockReturnValueOnce(pageWith(event));
    const res = await loadGiftPage(TOKEN, EVENT_ID);
    expect(res.kind === "open" && res.page.event).toBeNull();
  });

  it("drops malformed progress instead of showing a bad bar", async () => {
    fetchMock.mockReturnValueOnce(
      pageWith({ id: EVENT_ID, name: "x", occasion: "other", is_open: true, progress: { raised_cents: -1, goal_cents: 0 } }),
    );
    const res = await loadGiftPage(TOKEN, EVENT_ID);
    expect(res.kind === "open" && res.page.event?.progress).toBeNull();
  });

  it("never sends a malformed event id", async () => {
    fetchMock.mockReturnValueOnce(pageWith(null));
    await loadGiftPage(TOKEN, "1 OR 1=1");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("&e=");
    expect(eventIdFromQuery("not-an-id")).toBeNull();
    expect(eventIdFromQuery(null)).toBeNull();
    expect(eventIdFromQuery(` ${EVENT_ID} `)).toBe(EVENT_ID);
  });

  it("returns closed when the server says so", async () => {
    fetchMock.mockReturnValueOnce(reply(200, { closed: true }));
    await expect(loadGiftPage(TOKEN)).resolves.toEqual({ kind: "closed" });
  });

  it("reports a dropped connection as a network error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await loadGiftPage(TOKEN).catch((e) => e);
    expect(err).toBeInstanceOf(GiftPageError);
    expect(err.kind).toBe("network");
  });
});

describe("submitGift", () => {
  it("sends the submission and returns the upload target", async () => {
    fetchMock.mockReturnValueOnce(reply(200, { gift_id: "g1", upload: { path: "o/c/g1.mp4", token: "t" } }));
    const res = await submitGift(TOKEN, { giver_name: "Nana", video: { mime: "video/mp4", size: 10 } });
    expect(res).toEqual({ giftId: "g1", upload: { path: "o/c/g1.mp4", token: "t" } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      action: "submit",
      token: TOKEN,
      giver_name: "Nana",
      video: { mime: "video/mp4", size: 10 },
    });
  });

  it("sends the event id with the gift", async () => {
    fetchMock.mockReturnValueOnce(reply(200, { gift_id: "g1" }));
    await submitGift(TOKEN, { giver_name: "Nana", event_id: "e1e1e1e1-0000-4000-8000-0000000000e1" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ event_id: "e1e1e1e1-0000-4000-8000-0000000000e1" });
  });

  it.each([
    [410, {}, "closed", undefined],
    [429, {}, "rate_limited", undefined],
    [400, { error: "invalid", field: "giver_email" }, "invalid", "giver_email"],
    [500, { error: "save_failed" }, "server", undefined],
  ])("maps HTTP %i to %s", async (status, body, kind, field) => {
    fetchMock.mockReturnValueOnce(reply(status, body));
    const err = await submitGift(TOKEN, { giver_name: "Nana" }).catch((e) => e);
    expect(err).toBeInstanceOf(GiftPageError);
    expect(err.kind).toBe(kind);
    expect(err.field).toBe(field);
    expect(describeGiftPageError(err)).toMatch(/\S/);
  });
});

describe("finalizeGift", () => {
  it("reads the video result", async () => {
    fetchMock.mockReturnValueOnce(reply(200, { video: "ready" }));
    await expect(finalizeGift(TOKEN, "g1")).resolves.toBe("ready");
    fetchMock.mockReturnValueOnce(reply(200, { video: "failed" }));
    await expect(finalizeGift(TOKEN, "g1")).resolves.toBe("failed");
  });
});
