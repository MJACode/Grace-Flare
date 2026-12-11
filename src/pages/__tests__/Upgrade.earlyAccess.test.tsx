import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Upgrade from "@/pages/Upgrade";
import { FEATURE_GUIDE, PREMIUM_FEATURES, UPGRADE_FEATURES } from "@/hooks/usePremium";

const state = vi.hoisted(() => ({
  user: { id: "u-1" } as { id: string } | null,
  isPremium: true,
  isLoading: false,
}));

vi.mock("@/hooks/usePremium", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/usePremium")>()),
  usePremium: () => ({ isPremium: state.isPremium, isEarlyAccess: state.isPremium, isLoading: state.isLoading }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user }) }));

const PROMISE =
  "If Flare+ ever costs money, we'll tell you at least 30 days ahead in the app and by email, and you'll decide then whether to keep it.";
const FEATURE_KEYS = UPGRADE_FEATURES;
const HIDDEN = ["Guides library", "Unlimited log history"];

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
  state.isLoading = false;
});

describe("/upgrade during early access", () => {
  it("shows a Flare+ parent everything they have, linked to where it lives", () => {
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Everything in your Flare+" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Grace Flare" })).toBeInTheDocument();

    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(UPGRADE_FEATURES.length);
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

    for (const name of HIDDEN) expect(within(list).queryByText(name)).not.toBeInTheDocument();

    expect(container.textContent).toContain(PROMISE);
    expectNoPurchaseCopy(container);
  });

  it("links AI Assistant to its settings page", () => {
    renderUpgrade();
    expect(screen.getByRole("link", { name: /Connect your own AI assistant/ })).toHaveAttribute(
      "href",
      "/dashboard/ai-assistant",
    );
  });

  it("links the Activity Library to the Activities tab", () => {
    renderUpgrade();
    expect(screen.getByRole("link", { name: /Activity Library/ })).toHaveAttribute(
      "href",
      "/dashboard/milestones?tab=activities",
    );
  });

  it("holds the heading and list until a signed-in parent's plan loads", () => {
    state.isPremium = false;
    state.isLoading = true;
    renderUpgrade();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByText(/close and reopen/)).not.toBeInTheDocument();
    expect(screen.getByTestId("upgrade-plan-loading")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Grace Flare" })).toBeInTheDocument();
  });

  it("keeps the early-access copy and the full list for a parent whose plan hasn't loaded as Flare+", () => {
    state.isPremium = false;
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Flare+ is free during early access" })).toBeInTheDocument();
    expect(screen.getByText(/close and reopen Grace Flare/)).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(UPGRADE_FEATURES.length);
    expect(container.textContent).toContain(PROMISE);
    expectNoPurchaseCopy(container);
  });

  it("lists every feature without links when signed out", () => {
    state.user = null;
    state.isPremium = false;
    const { container } = renderUpgrade();
    expect(screen.getByRole("heading", { name: "Flare+ is free during early access" })).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(UPGRADE_FEATURES.length);
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    for (const name of HIDDEN) expect(within(list).queryByText(name)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expectNoPurchaseCopy(container);
  });
});
