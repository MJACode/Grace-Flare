import {
  GiftPageError,
  describeGiftPageError,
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
      page: { display_name: "Rosie", note: null, ways: [{ type: "venmo", value: "@rosie-fund", label: null }] },
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(`/functions/v1/gift-page?token=${TOKEN}`);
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
