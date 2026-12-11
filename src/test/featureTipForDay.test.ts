import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FEATURE_GUIDE, featureTipForDay, type PremiumFeature } from "@/hooks/usePremium";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));

const TIPS = (Object.keys(FEATURE_GUIDE) as PremiumFeature[])
  .map((key) => FEATURE_GUIDE[key].tip)
  .filter((tip): tip is string => tip !== null);

const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/New_York";
});
afterAll(() => {
  process.env.TZ = originalTz;
});

describe("featureTipForDay", () => {
  it("holds one tip for the whole local day", () => {
    expect(featureTipForDay(new Date(2026, 11, 10, 0, 0))).toBe(featureTipForDay(new Date(2026, 11, 10, 23, 59)));
  });

  it("moves to the next tip at local midnight", () => {
    const today = TIPS.indexOf(featureTipForDay(new Date(2026, 11, 10, 23, 59)));
    const tomorrow = TIPS.indexOf(featureTipForDay(new Date(2026, 11, 11, 0, 0)));
    expect(tomorrow).toBe((today + 1) % TIPS.length);
  });

  it("steps one tip per day across spring-forward and fall-back", () => {
    for (const [y, m, d] of [
      [2026, 2, 7],
      [2026, 2, 8],
      [2026, 9, 31],
      [2026, 10, 1],
    ]) {
      const late = new Date(y, m, d, 23, 30);
      const next = new Date(y, m, d + 1, 0, 30);
      expect(featureTipForDay(new Date(y, m, d, 0, 30))).toBe(featureTipForDay(late));
      expect(TIPS.indexOf(featureTipForDay(next))).toBe((TIPS.indexOf(featureTipForDay(late)) + 1) % TIPS.length);
    }
  });

  it("cycles through every tip and never names a feature without a place", () => {
    const seen = new Set<string>();
    for (let i = 0; i < TIPS.length; i++) seen.add(featureTipForDay(new Date(2026, 0, 1 + i, 12)));
    expect(seen).toEqual(new Set(TIPS));
    for (const key of Object.keys(FEATURE_GUIDE) as PremiumFeature[]) {
      const { tip, where } = FEATURE_GUIDE[key];
      if (tip !== null) expect(where).not.toBeNull();
    }
  });
});
