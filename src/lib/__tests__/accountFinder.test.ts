import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CITIZEN_SSN_ANSWERS,
  clearLocalCitizenSsn,
  FINDER_GOALS,
  TRUMP_BIRTH_END,
  TRUMP_BIRTH_START,
  eligibilityDate,
  isCitizenSsn,
  isTrumpEligible,
  rankAccounts,
  readLocalCitizenSsn,
  writeLocalCitizenSsn,
  type CitizenSsn,
  type FinderGoal,
  type RankInput,
} from "@/lib/accountFinder";
import { ACCOUNT_KEYS, ACCOUNT_OPTIONS } from "@/lib/accountOptions";
import type { Tables } from "@/integrations/supabase/types";

describe("isTrumpEligible", () => {
  it.each([
    ["2024-12-31", false],
    ["2025-01-01", true],
    ["2026-03-01", true],
    ["2028-12-31", true],
    ["2029-01-01", false],
  ])("%s → %s", (date, expected) => {
    expect(isTrumpEligible(date)).toBe(expected);
  });

  it("reads the calendar date of a timestamp without shifting timezones", () => {
    expect(isTrumpEligible("2025-01-01T00:30:00-08:00")).toBe(true);
    expect(isTrumpEligible("2024-12-31T23:30:00+14:00")).toBe(false);
  });

  it("is false for missing or malformed dates", () => {
    expect(isTrumpEligible(null)).toBe(false);
    expect(isTrumpEligible(undefined)).toBe(false);
    expect(isTrumpEligible("")).toBe(false);
    expect(isTrumpEligible("next spring")).toBe(false);
  });

  it("uses the window the reminder job mirrors", () => {
    expect(TRUMP_BIRTH_START).toBe("2025-01-01");
    expect(TRUMP_BIRTH_END).toBe("2028-12-31");
  });
});

describe("eligibilityDate", () => {
  it("uses the due date for an expected child", () => {
    expect(eligibilityDate({ is_expected: true, due_date: "2027-02-01", date_of_birth: "2027-01-15" })).toBe(
      "2027-02-01",
    );
  });

  it("uses date of birth for a born child, even with a due date on file", () => {
    expect(eligibilityDate({ is_expected: false, due_date: "2025-01-10", date_of_birth: "2024-12-20" })).toBe(
      "2024-12-20",
    );
  });

  it("falls back to date of birth when an expected child has no due date", () => {
    expect(eligibilityDate({ is_expected: true, due_date: null, date_of_birth: "2026-05-01" })).toBe("2026-05-01");
  });

  it("makes an expected child eligible via the due date", () => {
    const date = eligibilityDate({ is_expected: true, due_date: "2026-12-01", date_of_birth: "2024-12-01" });
    expect(rank({ eligibilityDate: date })[0]).toBe("trump");
  });
});

const ELIGIBLE = "2026-03-01";
const INELIGIBLE = "2024-06-01";

function input(overrides: Partial<RankInput> = {}): RankInput {
  return {
    eligibilityDate: ELIGIBLE,
    goal: "education",
    controlOk: true,
    citizenSsn: "yes",
    childName: "Lulu",
    ...overrides,
  };
}

const rank = (overrides: Partial<RankInput> = {}) => rankAccounts(input(overrides)).map((r) => r.key);

describe("rankAccounts", () => {
  const CONTROL: Array<boolean | null> = [true, false, null];
  const SSN: Array<CitizenSsn | null> = [...CITIZEN_SSN_ANSWERS, null];
  const DATES = ["2024-12-31", "2025-01-01", "2028-12-31", "2029-01-01", null];

  function* everyInput(): Generator<RankInput> {
    for (const goal of FINDER_GOALS)
      for (const controlOk of CONTROL)
        for (const citizenSsn of SSN)
          for (const eligibilityDate of DATES) yield input({ goal, controlOk, citizenSsn, eligibilityDate });
  }

  it("returns every account exactly once, each with a one-line reason", () => {
    for (const i of everyInput()) {
      const out = rankAccounts(i);
      expect(out.map((r) => r.key).sort()).toEqual([...ACCOUNT_KEYS].sort());
      for (const r of out) {
        expect(r.reason.length).toBeGreaterThan(0);
        expect(r.reason).not.toMatch(/\n/);
      }
    }
  });

  it.each<[string, Partial<RankInput>, string[]]>([
    ["education", { goal: "education" }, ["trump", "529", "esa", "hysa", "ugma_utma", "custodial_roth"]],
    ["anything", { goal: "anything" }, ["trump", "ugma_utma", "529", "hysa", "esa", "custodial_roth"]],
    ["not sure", { goal: "not_sure" }, ["trump", "529", "hysa", "ugma_utma", "esa", "custodial_roth"]],
    [
      "anything, rather keep control",
      { goal: "anything", controlOk: false },
      ["trump", "529", "hysa", "esa", "ugma_utma", "custodial_roth"],
    ],
    [
      "not sure, rather keep control",
      { goal: "not_sure", controlOk: false },
      ["trump", "529", "hysa", "esa", "ugma_utma", "custodial_roth"],
    ],
    ["anything, control not sure", { goal: "anything", controlOk: null }, ["trump", "ugma_utma", "529", "hysa", "esa", "custodial_roth"]],
    ["outside the birth window", { eligibilityDate: INELIGIBLE }, ["529", "esa", "hysa", "ugma_utma", "custodial_roth", "trump"]],
    ["no SSN", { citizenSsn: "no" }, ["529", "esa", "hysa", "ugma_utma", "custodial_roth", "trump"]],
  ])("%s", (_label, overrides, expected) => {
    expect(rank(overrides)).toEqual(expected);
  });

  it("puts the Trump Account first only when eligible by date and the SSN answer isn't no", () => {
    for (const i of everyInput()) {
      const first = rankAccounts(i)[0].key === "trump";
      expect(first).toBe(isTrumpEligible(i.eligibilityDate) && i.citizenSsn !== "no");
    }
  });

  it("mentions the Social Security number when the citizenship answer is unsure or missing", () => {
    for (const citizenSsn of ["not_sure", null] as const) {
      const trump = rankAccounts(input({ citizenSsn })).find((r) => r.key === "trump")!;
      expect(trump.reason).toMatch(/Social Security number/);
      expect(trump.reason).toMatch(/Lulu/);
    }
    expect(rankAccounts(input({ citizenSsn: "yes" }))[0].reason).toBe("May qualify for a $1,000 Treasury deposit.");
  });

  it("explains a lowered custodial account with who takes control", () => {
    const utma = rankAccounts(input({ goal: "anything", controlOk: false })).find((r) => r.key === "ugma_utma")!;
    expect(utma.reason).toBe("Lulu takes control at 18–21.");
  });

  it("treats older saved answers (null) like not sure", () => {
    for (const goal of FINDER_GOALS) {
      expect(rank({ goal, controlOk: null, citizenSsn: null })).toEqual(rank({ goal, controlOk: null, citizenSsn: "not_sure" }));
    }
  });

  it("covers every goal and only ranks accounts that have content", () => {
    const known = new Set(ACCOUNT_OPTIONS.map((o) => o.key));
    for (const goal of FINDER_GOALS) rank({ goal }).forEach((key) => expect(known.has(key)).toBe(true));
  });

  it("reads citizenship answers strictly", () => {
    expect(isCitizenSsn("yes")).toBe(true);
    expect(isCitizenSsn("maybe")).toBe(false);
    expect(isCitizenSsn(null)).toBe(false);
  });
});

describe("rankAccounts is independent of sponsors (FR-008)", () => {
  type Sponsor = Tables<"finance_account_sponsors">;
  const sponsor = (account_key: string, firm: string): Sponsor =>
    ({
      id: `${account_key}-${firm}`,
      account_key,
      firm_name: firm,
      cta_label: `Open with ${firm}`,
      cta_url: `https://example.com/${firm}`,
      disclosure: null,
      is_active: true,
    }) as Sponsor;

  const sponsorFixtures: Sponsor[][] = [
    [],
    [sponsor("ugma_utma", "Acme")],
    [sponsor("529", "Acme"), sponsor("hysa", "Beta"), sponsor("esa", "Gamma")],
    ACCOUNT_OPTIONS.map((o) => sponsor(o.key, "Everyone")),
  ];

  it("accepts only the finder input — no sponsor argument", () => {
    expect(rankAccounts.length).toBe(1);
  });

  it("returns identical output with any sponsor configuration in scope", () => {
    const goals: FinderGoal[] = [...FINDER_GOALS];
    for (const goal of goals) {
      for (const controlOk of [true, false, null]) {
        for (const date of ["2024-12-31", "2026-03-01", "2029-01-01"]) {
          const baseline = rankAccounts(input({ goal, controlOk, eligibilityDate: date }));
          for (const sponsors of sponsorFixtures) {
            // Passing extra fields must not change anything either.
            const withSponsors = { ...input({ goal, controlOk, eligibilityDate: date }), sponsors } as unknown as RankInput;
            expect(rankAccounts(withSponsors)).toEqual(baseline);
          }
        }
      }
    }
  });
});

describe("citizenship answer on this device", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("round-trips per child under its own key", () => {
    writeLocalCitizenSsn("c1", "yes");
    writeLocalCitizenSsn("c2", "no");
    expect(localStorage.getItem("gf.finder.citizenSsn.c1")).toBe("yes");
    expect(readLocalCitizenSsn("c1")).toBe("yes");
    expect(readLocalCitizenSsn("c2")).toBe("no");
  });

  it("reads a missing or unreadable value as not sure", () => {
    expect(readLocalCitizenSsn("c1")).toBe("not_sure");
    localStorage.setItem("gf.finder.citizenSsn.c1", "maybe");
    expect(readLocalCitizenSsn("c1")).toBe("not_sure");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(readLocalCitizenSsn("c1")).toBe("not_sure");
  });

  it("doesn't throw when storage refuses the write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => writeLocalCitizenSsn("c1", "yes")).not.toThrow();
  });
});

describe("clearLocalCitizenSsn", () => {
  it("removes every child's answer and leaves other keys", () => {
    writeLocalCitizenSsn("c1", "yes");
    writeLocalCitizenSsn("c2", "no");
    localStorage.setItem("other.key", "keep");
    clearLocalCitizenSsn();
    expect(readLocalCitizenSsn("c1")).toBe("not_sure");
    expect(readLocalCitizenSsn("c2")).toBe("not_sure");
    expect(localStorage.getItem("other.key")).toBe("keep");
    localStorage.removeItem("other.key");
  });
});
