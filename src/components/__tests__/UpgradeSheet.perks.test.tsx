import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { UpgradeSheet } from "@/components/UpgradeSheet";
import {
  FEATURE_GUIDE,
  FEATURE_HOOK,
  FLARE_PLUS_HIGHLIGHTS,
  PREMIUM_FEATURES,
  type PremiumFeature,
} from "@/hooks/usePremium";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));

const KEYS = Object.keys(PREMIUM_FEATURES) as PremiumFeature[];

function allCopy(): string[] {
  return KEYS.flatMap((key) => [
    PREMIUM_FEATURES[key],
    FEATURE_HOOK[key].headline,
    FEATURE_HOOK[key].sub,
    FEATURE_GUIDE[key].description,
    FEATURE_GUIDE[key].tip ?? "",
  ]);
}

describe("Flare+ perk copy", () => {
  it("lists the highlights by their PREMIUM_FEATURES names in UpgradeSheet", () => {
    render(
      <MemoryRouter>
        <UpgradeSheet open onOpenChange={() => {}} feature="cry-analysis" />
      </MemoryRouter>,
    );
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(FLARE_PLUS_HIGHLIGHTS.map((key) => PREMIUM_FEATURES[key]));
  });

  it("calls the cry feature Cry insights everywhere", () => {
    expect(PREMIUM_FEATURES["cry-analysis"]).toBe("Cry insights");
    for (const text of allCopy()) expect(text).not.toMatch(/cry clues/i);
  });

  it("never pitches partner sync, log edits or history as paid", () => {
    for (const key of KEYS) {
      for (const text of [PREMIUM_FEATURES[key], FEATURE_GUIDE[key].description]) {
        expect(text).not.toMatch(/sync|history|edit/i);
      }
    }
    const seats = FEATURE_HOOK["multi-caregiver"].sub;
    expect(seats).toMatch(/free plan includes one partner seat, synced live/);
  });

  it("has a feature key for AI Assistant", () => {
    expect(FEATURE_GUIDE["ai-assistant"].route).toBe("/dashboard/ai-assistant");
  });
});
