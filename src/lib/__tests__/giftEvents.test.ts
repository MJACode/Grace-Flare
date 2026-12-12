import {
  defaultClosesOn,
  eventProgress,
  formatEventWeekday,
  formatGiftDay,
  isEventOpen,
  reopenClosesOn,
  suggestEventName,
  todayKey,
  closesBeforeToday,
} from "@/lib/giftEvents";
import type { Gift } from "@/lib/gifts";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

function gift(overrides: Partial<Gift> = {}): Gift {
  return {
    id: "g", child_id: "c1", parent_id: "p1", gift_page_id: null, event_id: "e1", source: "manual",
    giver_name: "Rose", giver_email: null, amount_cents: null, occasion: null, message: null,
    video_path: null, video_status: "none", viewed_at: null, received: false, thanked: false, moved: false,
    created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z",
    ...overrides,
  };
}

describe("isEventOpen", () => {
  const today = "2026-12-10";
  it("is open with no closing day and no close", () => {
    expect(isEventOpen({ closed_at: null, closes_on: null }, today)).toBe(true);
  });
  it("stays open through its closing day", () => {
    expect(isEventOpen({ closed_at: null, closes_on: "2026-12-10" }, today)).toBe(true);
    expect(isEventOpen({ closed_at: null, closes_on: "2026-12-09" }, today)).toBe(false);
  });
  it("is closed once the parent closes it, whatever the closing day", () => {
    expect(isEventOpen({ closed_at: "2026-12-01T00:00:00Z", closes_on: "2027-01-30" }, today)).toBe(false);
  });
});

describe("defaultClosesOn", () => {
  it("is 30 days after the date, across months and years", () => {
    expect(defaultClosesOn("2027-03-14")).toBe("2027-04-13");
    expect(defaultClosesOn("2026-12-25")).toBe("2027-01-24");
    expect(defaultClosesOn("2028-02-15")).toBe("2028-03-16");
  });
  it("is null with no date, so the event never closes on its own", () => {
    expect(defaultClosesOn(null)).toBeNull();
    expect(defaultClosesOn("")).toBeNull();
  });
});

describe("reopenClosesOn", () => {
  it("gives at least 30 more days from today for a past date", () => {
    expect(reopenClosesOn("2026-01-01", "2026-12-10")).toBe("2027-01-09");
  });
  it("keeps the date's own window when that's later", () => {
    expect(reopenClosesOn("2027-03-14", "2026-12-10")).toBe("2027-04-13");
  });
  it("stays open-ended with no date", () => {
    expect(reopenClosesOn(null, "2026-12-10")).toBeNull();
  });
});

describe("eventProgress", () => {
  it("counts only this event's gifts, received toward the goal and I-sent-it as pending", () => {
    const gifts = [
      gift({ id: "a", amount_cents: 2500, received: true }),
      gift({ id: "b", amount_cents: 5000, source: "page" }),
      gift({ id: "c", amount_cents: 9900, received: true, event_id: "other" }),
      gift({ id: "d", amount_cents: null, received: true }),
      gift({ id: "e", amount_cents: 1000, source: "page", received: true, moved: true }),
    ];
    expect(eventProgress({ id: "e1", goal_cents: 10000 }, gifts)).toEqual({
      receivedCents: 3500,
      pendingCents: 5000,
      count: 4,
      goalCents: 10000,
      pct: 35,
    });
  });
  it("keeps a thanked page gift in the waiting sum until it's received", () => {
    const gifts = [
      gift({ id: "a", amount_cents: 5000, source: "page" }),
      gift({ id: "b", amount_cents: 4000, source: "page", thanked: true }),
    ];
    expect(eventProgress({ id: "e1", goal_cents: null }, gifts)).toMatchObject({ receivedCents: 0, pendingCents: 9000, count: 2 });
  });
  it("caps the ring at 100% and rounds down", () => {
    expect(eventProgress({ id: "e1", goal_cents: 1000 }, [gift({ amount_cents: 5000, received: true })]).pct).toBe(100);
    expect(eventProgress({ id: "e1", goal_cents: 3000 }, [gift({ amount_cents: 1999, received: true })]).pct).toBe(66);
  });
  it("has no percentage without a goal", () => {
    const p = eventProgress({ id: "e1", goal_cents: null }, [gift({ amount_cents: 2500, received: true })]);
    expect(p.pct).toBeNull();
    expect(p.goalCents).toBeNull();
    expect(p.receivedCents).toBe(2500);
  });
});

describe("suggestEventName", () => {
  it("names the birthday the child is turning in the event's year", () => {
    expect(suggestEventName("birthday", "Lulu", { birthDate: "2026-03-14", eventDate: "2027-03-14" })).toBe("Lulu's 1st birthday");
    expect(suggestEventName("birthday", "Lulu", { birthDate: "2025-03-14", eventDate: "2027-03-10" })).toBe("Lulu's 2nd birthday");
    expect(suggestEventName("birthday", "Lulu", { birthDate: "2024-03-14", eventDate: "2027-03-10" })).toBe("Lulu's 3rd birthday");
    expect(suggestEventName("birthday", "Lulu", { birthDate: "2016-03-14", eventDate: "2027-03-10" })).toBe("Lulu's 11th birthday");
  });
  it("leaves the number out without both dates", () => {
    expect(suggestEventName("birthday", "Lulu")).toBe("Lulu's birthday");
    expect(suggestEventName("birthday", "Lulu", { birthDate: "2026-03-14" })).toBe("Lulu's birthday");
  });
  it("has a name for every occasion, within 60 characters", () => {
    expect(suggestEventName("baby_shower", "Lulu")).toBe("Lulu's baby shower");
    expect(suggestEventName("holiday", "Lulu")).toBe("Lulu's holidays");
    expect(suggestEventName("just_because", "Lulu")).toBe("For Lulu");
    expect(suggestEventName("other", "x".repeat(80)).length).toBe(60);
  });
});

describe("todayKey", () => {
  it("uses the UTC day, like the gift-page function", () => {
    expect(todayKey(new Date("2026-12-10T23:30:00Z"))).toBe("2026-12-10");
    expect(todayKey(new Date("2026-12-11T01:30:00Z"))).toBe("2026-12-11");
  });
});

describe("closesBeforeToday", () => {
  it("flags a date more than 30 days ago", () => {
    expect(closesBeforeToday("2026-11-01", "2026-12-10")).toBe(true);
    expect(closesBeforeToday("2026-11-10", "2026-12-10")).toBe(false);
    expect(closesBeforeToday(null, "2026-12-10")).toBe(false);
  });
});

describe("formatEventWeekday", () => {
  const now = new Date(2026, 11, 11);

  it("leaves the year off in the current year", () => {
    expect(formatEventWeekday("2026-12-25", now)).toBe("Friday, December 25");
  });

  it("adds the year for any other year", () => {
    expect(formatEventWeekday("2027-03-14", now)).toBe("Sunday, March 14, 2027");
    expect(formatEventWeekday("2025-03-14", now)).toBe("Friday, March 14, 2025");
  });

  it("returns null without a real date", () => {
    expect(formatEventWeekday(null, now)).toBeNull();
    expect(formatEventWeekday(undefined, now)).toBeNull();
    expect(formatEventWeekday("March 14", now)).toBeNull();
    expect(formatEventWeekday("2027-02-30", now)).toBeNull();
  });
});

describe("formatGiftDay", () => {
  const now = new Date(2026, 11, 11);

  it("leaves the year off in the current year", () => {
    expect(formatGiftDay("2026-12-03T12:00:00Z", now)).toBe("Dec 3");
    expect(formatGiftDay(new Date(2026, 0, 9), now)).toBe("Jan 9");
  });

  it("adds the year for any other year", () => {
    expect(formatGiftDay("2025-12-03T12:00:00Z", now)).toBe("Dec 3, 2025");
  });

  it("returns an empty string for a timestamp it can't read", () => {
    expect(formatGiftDay("not a date", now)).toBe("");
  });
});
