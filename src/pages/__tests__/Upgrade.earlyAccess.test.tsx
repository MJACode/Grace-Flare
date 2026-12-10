import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Upgrade from "@/pages/Upgrade";
import { FEATURE_GUIDE, PREMIUM_FEATURES, type PremiumFeature } from "@/hooks/usePremium";

const state = vi.hoisted(() => ({
  user: { id: "u-1" } as { id: string } | null,
  isPremium: true,
}));

vi.mock("@/hooks/usePremium", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/usePremium")>()),
  usePremium: () => ({ isPremium: state.isPremium, isEarlyAccess: state.isPremium, isLoading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user }) }));

const PROMISE =
  "If Flare+ ever costs money, we'll tell you at least 30 days ahead in the app and by email, and you'll decide then whether to keep it.";
const FEATURE_KEYS = Object.keys(PREMIUM_FEATURES) as PremiumFeature[];

function renderUpgrade() {
  return render(
    <MemoryRouter>
      <Upgrade />
    </MemoryRouter>,
  );
}

function expectNoPurchaseCopy(container: HTMLElement) {
  const text = container.textContent ?? "";
  expect(text).not.toMatch(/\$\d/);
  expect(text).not.toMatch(/trial|subscribe|per month|per year/i);
}

beforeEach(() => {
  state.user = { id: "u-1" };
  state.isPremium = true;
});

describe("/upgrade during early access", () => {
  it("shows a Flare+ parent everything they have, linked to where it lives", () => {
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Everything in your Flare+" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Grace Flare" })).toBeInTheDocument();

    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(13);
    for (const key of FEATURE_KEYS) {
      expect(within(list).getByText(PREMIUM_FEATURES[key])).toBeInTheDocument();
    }

    const routed = FEATURE_KEYS.filter((key) => FEATURE_GUIDE[key].route);
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(routed.length);
    for (const key of routed) {
      const link = links.find((a) => a.textContent?.includes(PREMIUM_FEATURES[key]));
      expect(link).toHaveAttribute("href", FEATURE_GUIDE[key].route);
    }

    expect(container.textContent).toContain(PROMISE);
    expectNoPurchaseCopy(container);
  });

  it("keeps the early-access copy and the full list for a parent whose plan hasn't loaded as Flare+", () => {
    state.isPremium = false;
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Flare+ is free during early access" })).toBeInTheDocument();
    expect(screen.getByText(/close and reopen Grace Flare/)).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(13);
    expect(container.textContent).toContain(PROMISE);
    expectNoPurchaseCopy(container);
  });

  it("lists every feature without links when signed out", () => {
    state.user = null;
    state.isPremium = false;
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Flare+ is free during early access" })).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(13);
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expectNoPurchaseCopy(container);
  });
});
