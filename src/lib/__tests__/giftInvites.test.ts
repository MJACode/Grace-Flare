import {
  cardFutureLine,
  cardHeadline,
  formatEventDate,
  INVITE_OCCASIONS,
  inviteLinkLine,
  inviteMailto,
  inviteShareText,
  inviteSubject,
  inviteTemplate,
  MAX_EVENT_NAME,
  MAX_INVITE_MESSAGE,
  inviteUrl,
} from "@/lib/giftInvites";
import { eventIdFromQuery, occasionFromQuery } from "@/lib/giftPageApi";
import { wrapLines } from "@/lib/giftInviteCard";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const PAGE = `https://graceflare.com/gift/${"a".repeat(43)}`;

describe("inviteUrl", () => {
  it("tags the page link with the occasion, and the public page reads it back", () => {
    for (const o of INVITE_OCCASIONS) {
      const url = inviteUrl(PAGE, o);
      expect(url).toBe(`${PAGE}?for=${o}`);
      expect(occasionFromQuery(new URL(url).searchParams.get("for"))).toBe(o);
    }
  });

  it("adds a saved event's id ahead of the occasion", () => {
    const id = "0b7e3c1a-1111-4222-8333-944455556666";
    const url = inviteUrl(PAGE, "birthday", id);
    expect(url).toBe(`${PAGE}?e=${id}&for=birthday`);
    expect(eventIdFromQuery(new URL(url).searchParams.get("e"))).toBe(id);
  });

  it("leaves the link alone for an unknown occasion", () => {
    expect(inviteUrl(PAGE, "wedding" as never)).toBe(PAGE);
  });
});

describe("formatEventDate", () => {
  it("reads yyyy-mm-dd as a local date", () => {
    expect(formatEventDate("2027-03-14")).toBe("Sunday, March 14");
  });
  it("ignores empty or impossible dates", () => {
    expect(formatEventDate("")).toBeNull();
    expect(formatEventDate(undefined)).toBeNull();
    expect(formatEventDate("2027-02-30")).toBeNull();
    expect(formatEventDate("March 14")).toBeNull();
  });
});

describe("inviteTemplate", () => {
  it("has a warm starting message for every occasion, with no amounts", () => {
    for (const occasion of INVITE_OCCASIONS) {
      const t = inviteTemplate({ name: "Ava", occasion });
      expect(t).toContain("Ava");
      expect(t).toMatch(/saving for Ava's future/);
      expect(t).not.toMatch(/\$\d/);
      expect(t).not.toMatch(/undefined|null/);
      expect(t).toMatch(/the link below/);
      expect(t).toContain("The link opens Ava's gift page on Grace Flare. Gifts go straight to us, never through the app.");
      expect(t.endsWith("No gift needed. Your love means the most.")).toBe(true);
    }
  });

  it("fits the message cap with the longest name, event name and date", () => {
    const name = "W".repeat(40);
    const eventName = "W".repeat(MAX_EVENT_NAME);
    for (const occasion of INVITE_OCCASIONS) {
      // The longest weekday and month names.
      expect(inviteTemplate({ name, occasion, eventName, eventDate: "2027-09-22" }).length).toBeLessThanOrEqual(MAX_INVITE_MESSAGE);
      expect(inviteTemplate({ name, occasion, eventDate: "2027-09-22" }).length).toBeLessThanOrEqual(MAX_INVITE_MESSAGE);
    }
  });

  it("weaves in the event name and date", () => {
    const t = inviteTemplate({ name: "Ava", occasion: "birthday", eventName: "  Ava's   first birthday ", eventDate: "2027-03-14" });
    expect(t.startsWith("You're invited to Ava's first birthday on Sunday, March 14! Instead of more things")).toBe(true);
  });

  it("mentions the date without an event name", () => {
    expect(inviteTemplate({ name: "Ava", occasion: "birthday", eventDate: "2027-03-14" })).toMatch(
      /^We're celebrating Ava's birthday on Sunday, March 14!/,
    );
    expect(inviteTemplate({ name: "Ava", occasion: "baby_shower", eventDate: "2027-03-14" })).toMatch(
      /The shower is on Sunday, March 14\./,
    );
  });
});

describe("inviteSubject", () => {
  it("leads with the event when there is one, else a note from the family", () => {
    expect(inviteSubject({ name: "Ava", eventName: "  Ava's 1st   birthday " })).toBe("Ava's 1st birthday");
    expect(inviteSubject({ name: "Ava", eventName: "  " })).toBe("A note from Ava's family");
    expect(inviteSubject({ name: "Ava" })).toBe("A note from Ava's family");
  });
  it("says what the link is and where the money goes", () => {
    expect(inviteLinkLine(" Ava ")).toBe("The link opens Ava's gift page on Grace Flare. Gifts go straight to us, never through the app.");
  });
});

describe("card text", () => {
  it("uses the event name as the headline, else one per occasion", () => {
    expect(cardHeadline({ name: "Ava", occasion: "birthday", eventName: "Ava turns 1" })).toBe("Ava turns 1");
    expect(cardHeadline({ name: "Ava", occasion: "birthday" })).toBe("Ava's birthday");
    expect(cardHeadline({ name: "Ava", occasion: "baby_shower" })).toBe("Welcome, Ava");
    expect(cardFutureLine("Ava")).toBe("Give to Ava's future");
  });

  it("wraps and truncates long headlines", () => {
    const measure = (s: string) => s.length * 10;
    expect(wrapLines(measure, "one two three", 1000, 2)).toEqual(["one two three"]);
    expect(wrapLines(measure, "aaaa bbbb cccc dddd", 90, 2)).toEqual(["aaaa bbbb", "cccc dddd"]);
    expect(wrapLines(measure, "aaaa bbbb cccc dddd eeee", 90, 2)).toEqual(["aaaa bbbb", "cccc…"]);
    expect(wrapLines(measure, "supercalifragilistic", 50, 2)).toEqual(["supercalifragilistic"]);
  });
});

describe("share text", () => {
  it("puts the tagged link after the message", () => {
    expect(inviteShareText(" Hi! ", "https://x/y")).toBe("Hi!\n\nhttps://x/y");
    expect(inviteShareText("", "https://x/y")).toBe("https://x/y");
  });
  it("builds a mailto with no recipient", () => {
    expect(inviteMailto("A gift for Ava", "Hi & bye\nhttps://x/y?for=birthday")).toBe(
      "mailto:?subject=A%20gift%20for%20Ava&body=Hi%20%26%20bye%0Ahttps%3A%2F%2Fx%2Fy%3Ffor%3Dbirthday",
    );
  });
});

describe("card drawing", () => {
  function fakeCtx() {
    const texts: string[] = [];
    const ctx = new Proxy(
      { texts, measureText: (s: string) => ({ width: s.length * 20 }), fillText: (s: string) => texts.push(s) },
      { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => undefined), set: () => true },
    );
    return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
  }
  const palette = { shadow: "s", ink: "i", inkSoft: "k", paper: "p", accent: "a", background: "b" };

  it("prints the headline, date, future line and credit, and never a link", async () => {
    const { drawCard } = await import("@/lib/giftInviteCard");
    const { ctx, texts } = fakeCtx();
    drawCard(ctx, { name: "Ava", occasion: "birthday", eventName: "Party", eventDate: "2027-03-14", design: "garden" }, palette);
    expect(texts).toEqual(["Party", "Sunday, March 14", "Give to Ava's future", "Made with Grace Flare"]);
    expect(texts.join(" ")).not.toMatch(/http|gift\//);
  });

  it("checks photo files", async () => {
    const { photoProblem } = await import("@/lib/giftInviteCard");
    expect(photoProblem({ type: "image/heic", size: 5e6 })).toBeNull();
    expect(photoProblem({ type: "application/pdf", size: 1 })).toMatch(/Choose a photo/);
    expect(photoProblem({ type: "image/jpeg", size: 31 * 1024 * 1024 })).toMatch(/over 30 MB/);
  });
});
