import { formatCents, isNewGift, parseDollars, STALE_PENDING_MS, summarizeGifts, videoState, type Gift } from "@/lib/gifts";
import { giftWayError, parseWays, showsPublicHandle, toWaysPayload } from "@/lib/giftWays";

function gift(overrides: Partial<Gift> = {}): Gift {
  return {
    id: "g1",
    child_id: "c1",
    parent_id: "p1",
    gift_page_id: null,
    source: "manual",
    giver_name: "Rose",
    giver_email: null,
    amount_cents: null,
    occasion: null,
    message: null,
    video_path: null,
    video_status: "none",
    viewed_at: null,
    received: false,
    thanked: false,
    moved: false,
    created_at: "2026-06-01T12:00:00Z",
    updated_at: "2026-06-01T12:00:00Z",
    ...overrides,
  };
}

describe("summarizeGifts", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("totals this year's received gifts and every received gift not yet moved", () => {
    const s = summarizeGifts(
      [
        gift({ id: "a", amount_cents: 5000, received: true }),
        gift({ id: "b", amount_cents: 2550, received: true, moved: true }),
        gift({ id: "c", amount_cents: 10000, received: true, created_at: "2025-12-25T12:00:00Z" }),
        gift({ id: "d", amount_cents: null, received: true }),
        gift({ id: "e", source: "page", amount_cents: 99900, received: false }),
      ],
      now,
    );
    expect(s.year).toBe(2026);
    expect(s.yearTotalCents).toBe(7550);
    expect(s.unmovedCents).toBe(15000);
    expect(s.pendingCents).toBe(99900);
  });

  it("sums gifts waiting to be confirmed, only for gifts from the gift page", () => {
    const s = summarizeGifts(
      [
        gift({ id: "a", source: "page", amount_cents: 5000 }),
        gift({ id: "b", source: "manual", amount_cents: 2550 }),
        gift({ id: "c", source: "page", amount_cents: null }),
        gift({ id: "d", source: "page", amount_cents: 10000, received: true }),
        gift({ id: "m", source: "page", amount_cents: 4000, moved: true }),
      ],
      now,
    );
    expect(s.pendingCents).toBe(5000);
    expect(s.yearTotalCents).toBe(10000);
  });

  it("counts only unopened page gifts as new", () => {
    const s = summarizeGifts(
      [
        gift({ id: "a", source: "page" }),
        gift({ id: "b", source: "page", viewed_at: "2026-06-02T00:00:00Z" }),
        gift({ id: "c", source: "manual" }),
      ],
      now,
    );
    expect(s.newCount).toBe(1);
    expect(isNewGift(gift({ source: "manual" }))).toBe(false);
  });

  it("is all zeros with no gifts", () => {
    expect(summarizeGifts([], now)).toEqual({ yearTotalCents: 0, unmovedCents: 0, pendingCents: 0, newCount: 0, year: 2026 });
  });
});

describe("videoState", () => {
  const created = "2026-06-01T12:00:00Z";
  const t0 = new Date(created).getTime();

  it("shows uploading, then failed once a pending video is 3 hours old", () => {
    const g = gift({ video_status: "pending", created_at: created });
    expect(videoState(g, t0 + STALE_PENDING_MS - 1)).toBe("uploading");
    expect(videoState(g, t0 + STALE_PENDING_MS + 1)).toBe("failed");
  });

  it("passes ready and none through", () => {
    expect(videoState(gift({ video_status: "ready" }), t0 + 10 * STALE_PENDING_MS)).toBe("ready");
    expect(videoState(gift(), t0)).toBe("none");
  });
});

describe("money formatting", () => {
  it("formats whole and fractional dollars", () => {
    expect(formatCents(5000)).toBe("$50");
    expect(formatCents(2550)).toBe("$25.50");
    expect(formatCents(123456)).toBe("$1,234.56");
  });

  it("parses amounts and rejects bad input", () => {
    expect(parseDollars("")).toEqual({ cents: null });
    expect(parseDollars("$1,250.5")).toEqual({ cents: 125050 });
    expect(parseDollars("25")).toEqual({ cents: 2500 });
    expect(parseDollars("12.345")).toHaveProperty("error");
    expect(parseDollars("-5")).toHaveProperty("error");
    expect(parseDollars("100001")).toHaveProperty("error");
  });
});

describe("ways to give", () => {
  it("mirrors the database rules", () => {
    expect(giftWayError({ type: "ask" })).toBeNull();
    expect(giftWayError({ type: "venmo", value: "@rose-g" })).toBeNull();
    expect(giftWayError({ type: "venmo", value: "@ro" })).toMatch(/Venmo/);
    expect(giftWayError({ type: "paypal", value: "rose.g" })).toMatch(/PayPal/);
    expect(giftWayError({ type: "ugift", value: "AB12-CD34", label: "" })).toMatch(/plan's name/);
    expect(giftWayError({ type: "ugift", value: "AB12-CD34", label: "NY 529" })).toBeNull();
  });

  it("builds the payload in a fixed order with only the fields each type takes", () => {
    expect(
      toWaysPayload([
        { type: "ask", value: "x", label: "y" },
        { type: "venmo", value: " @rose-g ", label: "ignored" },
        { type: "ugift", value: "AB12", label: " NY 529 " },
      ]),
    ).toEqual([
      { type: "ugift", value: "AB12", label: "NY 529" },
      { type: "venmo", value: "@rose-g" },
      { type: "ask" },
    ]);
  });

  it("reads rows defensively and flags public handles", () => {
    const ways = parseWays([{ type: "paypal", value: "rose" }, { type: "crypto", value: "x" }, null]);
    expect(ways).toEqual([{ type: "paypal", value: "rose", label: null }]);
    expect(showsPublicHandle(ways)).toBe(true);
    expect(showsPublicHandle([{ type: "ask" }, { type: "ugift", value: "AB12", label: "NY" }])).toBe(false);
    expect(parseWays("nope")).toEqual([]);
  });
});
