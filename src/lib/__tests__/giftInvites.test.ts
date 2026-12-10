import {
  cardFutureLine,
  cardHeadline,
  formatEventDate,
  INVITE_OCCASIONS,
  inviteMailto,
  inviteShareText,
  inviteTemplate,
  inviteUrl,
} from "@/lib/giftInvites";
import { occasionFromQuery } from "@/lib/giftPageApi";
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
    }
  });

  it("weaves in the event name and date", () => {
    const t = inviteTemplate({ name: "Ava", occasion: "birthday", eventName: "  Ava's   first birthday ", eventDate: "2027-03-14" });
    expect(t.startsWith("You're invited to Ava's first birthday on Sunday, March 14! We're celebrating Ava's birthday.")).toBe(true);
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
