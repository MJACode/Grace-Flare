import { formatZelle, payAmount, payHref, payNote } from "@/lib/giftPayLinks";

describe("payNote", () => {
  it.each([
    ["birthday", "Birthday gift for Lulu"],
    ["baby_shower", "Baby shower gift for Lulu"],
    ["holiday", "Holiday gift for Lulu"],
    ["just_because", "Gift for Lulu"],
    ["other", "Gift for Lulu"],
    [null, "Gift for Lulu"],
  ] as const)("%s", (occasion, expected) => {
    expect(payNote("  Lulu ", occasion)).toBe(expected);
  });

  it("caps long names at 60 characters", () => {
    const note = payNote("A".repeat(100), "birthday");
    expect(note.length).toBeLessThanOrEqual(60);
    expect(note.startsWith("Birthday gift for A")).toBe(true);
  });
});

describe("payNote truncation", () => {
  it("never splits an emoji, so the Venmo link still builds", () => {
    const note = payNote("A".repeat(38) + "🎂", "baby_shower");
    expect(Array.from(note).length).toBeLessThanOrEqual(60);
    const href = payHref({ type: "venmo", value: "rosie-fund" }, 5000, note);
    expect(() => new URL(href!)).not.toThrow();
  });
});

describe("payAmount", () => {
  it.each([
    [5000, "50"],
    [2550, "25.50"],
    [2505, "25.05"],
    [125000, "1250"],
    [1, "0.01"],
  ])("%i cents is %s", (cents, expected) => {
    expect(payAmount(cents)).toBe(expected);
  });
});

describe("payHref", () => {
  const venmo = { type: "venmo" as const, value: "@rosie-fund" };
  const paypal = { type: "paypal" as const, value: "RosieFund" };

  it("fills in a Venmo whole-dollar amount and note, without the @", () => {
    expect(payHref(venmo, 5000, "Birthday gift for Lulu")).toBe(
      "https://venmo.com/rosie-fund?txn=pay&amount=50&note=Birthday%20gift%20for%20Lulu",
    );
  });

  it("fills in a Venmo decimal amount", () => {
    expect(payHref(venmo, 2550, "Gift")).toContain("amount=25.50");
  });

  it.each([null, 0])("leaves the Venmo amount out for %s", (cents) => {
    expect(payHref(venmo, cents, "Gift for Lulu")).toBe("https://venmo.com/rosie-fund?txn=pay&note=Gift%20for%20Lulu");
  });

  it("encodes apostrophes, spaces and ampersands in the note", () => {
    const href = payHref(venmo, null, "Gift for Lu & Mo's baby")!;
    expect(href).toContain("note=Gift%20for%20Lu%20%26%20Mo%27s%20baby");
    expect(new URL(href).searchParams.get("note")).toBe("Gift for Lu & Mo's baby");
    expect(new URL(href).searchParams.get("txn")).toBe("pay");
  });

  it("adds the PayPal amount as a path segment with no currency", () => {
    expect(payHref(paypal, 5000, "ignored")).toBe("https://paypal.me/RosieFund/50");
    expect(payHref(paypal, 2550, "ignored")).toBe("https://paypal.me/RosieFund/25.50");
  });

  it.each([null, 0])("leaves the PayPal amount out for %s", (cents) => {
    expect(payHref(paypal, cents, "ignored")).toBe("https://paypal.me/RosieFund");
  });

  it("returns null for ways without a link", () => {
    expect(payHref({ type: "ugift", value: "ABCD-1234", label: "NY 529" }, 5000, "x")).toBeNull();
    expect(payHref({ type: "ask" }, 5000, "x")).toBeNull();
    expect(payHref({ type: "zelle", value: "5551234567" }, 5000, "x")).toBeNull();
    expect(payHref({ type: "cashapp" }, 5000, "x")).toBeNull();
    expect(payHref({ type: "venmo", value: "  " }, 5000, "x")).toBeNull();
  });

  it("adds the Cash App amount after the $cashtag, with or without a saved $", () => {
    expect(payHref({ type: "cashapp", value: "RosieFund" }, 5000, "x")).toBe("https://cash.app/$RosieFund/50");
    expect(payHref({ type: "cashapp", value: "$RosieFund" }, 2550, "x")).toBe("https://cash.app/$RosieFund/25.50");
    expect(payHref({ type: "cashapp", value: "RosieFund" }, null, "x")).toBe("https://cash.app/$RosieFund");
  });
});

describe("formatZelle", () => {
  it("formats a 10-digit phone and leaves an email alone", () => {
    expect(formatZelle("5551234567")).toBe("(555) 123-4567");
    expect(formatZelle("rosie@example.com")).toBe("rosie@example.com");
  });
});
