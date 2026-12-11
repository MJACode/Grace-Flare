import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { PremiumGate } from "@/components/PremiumGate";
import { FEATURE_HOOK, FLARE_PLUS_CTA, PREMIUM_FEATURES, type PremiumFeature } from "@/hooks/usePremium";

const state = vi.hoisted(() => ({
  isPremium: false,
  role: "caregiver" as string,
  caregiverCoach: true,
  rpc: vi.fn(),
  planPending: false,
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "caregiver-1" } }) }));
vi.mock("@/hooks/useChildren", () => ({ useChildren: () => ({ activeChild: { id: "child-1" } }) }));
vi.mock("@/hooks/useCurrentRole", () => ({
  useCurrentRoleQuery: () => ({ role: state.role, isResolved: true, caregiverCoach: state.caregiverCoach }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const self: Record<string, unknown> = {
        maybeSingle: () =>
          state.planPending
            ? new Promise(() => {})
            : Promise.resolve({
                data: state.isPremium
                  ? { tier: "plus", status: "active", current_period_end: null, trial_ends_at: null }
                  : null,
                error: null,
              }),
      };
      self.select = () => self;
      self.eq = () => self;
      return self;
    },
    rpc: (...args: unknown[]) => state.rpc(...args),
  },
}));

function renderGate(feature: PremiumFeature, props: { description?: string } = {}) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route
            path="/"
            element={
              <PremiumGate feature={feature} {...props}>
                <p>Gated content</p>
              </PremiumGate>
            }
          />
          <Route path="/upgrade" element={<p>Upgrade page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.isPremium = false;
  state.role = "caregiver";
  state.caregiverCoach = true;
  state.rpc.mockReset();
  state.planPending = false;
});

describe("PremiumGate free-tier teaser", () => {
  beforeEach(() => {
    state.role = "owner";
    state.rpc.mockResolvedValue({ data: false, error: null });
  });

  it("shows a free parent the teaser card, never the gated content", async () => {
    renderGate("predictions");
    const teaser = await screen.findByRole("link", { name: new RegExp(FLARE_PLUS_CTA) });
    expect(teaser).toHaveTextContent(PREMIUM_FEATURES.predictions);
    expect(teaser).toHaveTextContent(FEATURE_HOOK.predictions.sub);
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
  });

  it("takes the parent to /upgrade when they tap the teaser", async () => {
    renderGate("cry-analysis");
    fireEvent.click(await screen.findByRole("link", { name: new RegExp(FLARE_PLUS_CTA) }));
    expect(await screen.findByText("Upgrade page")).toBeInTheDocument();
  });

  it("lets a description override the default teaser copy", async () => {
    renderGate("baby-signs", { description: "Custom pitch." });
    const teaser = await screen.findByRole("link", { name: new RegExp(FLARE_PLUS_CTA) });
    expect(teaser).toHaveTextContent("Custom pitch.");
    expect(teaser).not.toHaveTextContent(FEATURE_HOOK["baby-signs"].sub);
  });

  it("renders nothing while the plan is loading", async () => {
    state.planPending = true;
    renderGate("predictions");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the content, with no teaser, to a Flare+ parent", async () => {
    state.isPremium = true;
    renderGate("predictions");
    expect(await screen.findByText("Gated content")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("never pitches Flare+ to a free caregiver", async () => {
    state.role = "caregiver";
    renderGate("exports");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
  });
});

describe("PremiumGate family plan inheritance", () => {
  it("shows predictions to a free caregiver when the child's owner has Flare+", async () => {
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("predictions");
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("child_owner_is_premium", { _child_id: "child-1" }));
    await waitFor(() => expect(screen.getByText("Gated content")).toBeInTheDocument());
  });

  it("hides predictions from a free caregiver when the family is free", async () => {
    state.rpc.mockResolvedValue({ data: false, error: null });
    renderGate("predictions");
    await waitFor(() => expect(state.rpc).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Gated content")).not.toBeInTheDocument());
  });

  it("degrades to free, without retrying, when the RPC is missing", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "function not found", code: "PGRST202" } });
    renderGate("predictions");
    await waitFor(() => expect(screen.queryByText("Gated content")).not.toBeInTheDocument());
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("degrades to free, without retrying, when the RPC call throws", async () => {
    state.rpc.mockRejectedValue(new Error("network"));
    renderGate("predictions");
    await waitFor(() => expect(screen.queryByText("Gated content")).not.toBeInTheDocument());
    // Default react-query retry fires after ~1s; wait past it.
    await new Promise((r) => setTimeout(r, 1200));
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("does not let AI features inherit the family plan", async () => {
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("visit-prep-ai");
    await waitFor(() => expect(screen.queryByText("Gated content")).not.toBeInTheDocument());
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("skips the RPC for a premium user", async () => {
    state.isPremium = true;
    state.role = "owner";
    renderGate("predictions");
    await waitFor(() => expect(screen.getByText("Gated content")).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 0));
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe("PremiumGate caregiver sleep & feed coach", () => {
  it("hides predictions from a Log-only caregiver without checking the owner's plan", async () => {
    state.caregiverCoach = false;
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("predictions");
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
    expect(screen.queryByText(FLARE_PLUS_CTA)).not.toBeInTheDocument();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("follows the owner's choice even when the caregiver has their own Flare+", async () => {
    state.isPremium = true;
    state.caregiverCoach = false;
    renderGate("predictions");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
  });

  it("hides the coach from a subscribed caregiver when the owner's Flare+ has lapsed", async () => {
    state.isPremium = true;
    state.rpc.mockResolvedValue({ data: false, error: null });
    renderGate("predictions");
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("child_owner_is_premium", { _child_id: "child-1" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
  });

  it("shows the coach to a subscribed caregiver when it's on and the owner has Flare+", async () => {
    state.isPremium = true;
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("predictions");
    await waitFor(() => expect(screen.getByText("Gated content")).toBeInTheDocument());
  });

  it("leaves a co-parent's family-plan inheritance alone", async () => {
    state.role = "coparent";
    state.caregiverCoach = false;
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("predictions");
    await waitFor(() => expect(screen.getByText("Gated content")).toBeInTheDocument());
  });

  it("does not let the coach flag unlock other features for a caregiver", async () => {
    state.rpc.mockResolvedValue({ data: true, error: null });
    renderGate("exports");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Gated content")).not.toBeInTheDocument();
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
