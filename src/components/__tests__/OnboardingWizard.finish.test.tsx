import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { OnboardingWizard } from "@/components/OnboardingWizard";

const state = vi.hoisted(() => ({ navigate: vi.fn(), toast: vi.fn() }));

vi.mock("react-router-dom", () => ({ useNavigate: () => state.navigate }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: state.toast }));
vi.mock("@/lib/vpcGate", () => ({ checkAndRequestVpc: async () => ({ kind: "completed" }) }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (result: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "insert", "update", "eq"]) q[m] = () => q;
    q.maybeSingle = async () => result;
    q.single = async () => result;
    q.then = (resolve: (v: unknown) => void) => resolve({ error: null });
    return q;
  };
  return {
    supabase: {
      from: (table: string) =>
        table === "children"
          ? chain({ data: { id: "c1" }, error: null })
          : chain({ data: { coppa_direct_notice_acknowledged_at: "2026-11-01", has_partner: false }, error: null }),
    },
  };
});

function seedNewbornDraftAtStep5() {
  localStorage.setItem(
    "onboarding_draft_u1",
    JSON.stringify({
      step: 5,
      state: {
        name: "Ada",
        dob: format(subDays(new Date(), 3), "yyyy-MM-dd"),
        isPremature: false,
        dueDate: "",
        childInterests: [],
        temperament: null,
        interest: "developmental",
        retroactiveMilestones: {},
      },
    }),
  );
}

async function renderAtWelcome(client: QueryClient) {
  seedNewbornDraftAtStep5();
  render(
    <QueryClientProvider client={client}>
      <OnboardingWizard />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Finish setup" }));
  return screen.findByRole("button", { name: "See milestones" });
}

beforeEach(() => {
  localStorage.clear();
  state.navigate.mockClear();
  state.toast.mockClear();
});

describe("OnboardingWizard finish", () => {
  it("navigates straight to the CTA route when the new child is already cached", async () => {
    const client = new QueryClient();
    const cta = await renderAtWelcome(client);
    client.setQueryData(["children"], [{ id: "c1" }]);
    fireEvent.click(cta);
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith("/dashboard/milestones"));
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("toasts and stays put when the refetch leaves the new child out", async () => {
    const client = new QueryClient();
    client.setQueryDefaults(["children"], { queryFn: async () => [] });
    const cta = await renderAtWelcome(client);
    fireEvent.click(cta);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "We couldn't load Ada's profile" }),
      ),
    );
    expect(state.navigate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "See milestones" })).toHaveProperty("disabled", false);
  });

  it("gives up on a refetch that never settles and tells the parent what to do", async () => {
    const client = new QueryClient();
    client.setQueryDefaults(["children"], { queryFn: () => new Promise(() => {}) });
    client.setQueryData(["children"], []);
    const cta = await renderAtWelcome(client);
    vi.useFakeTimers();
    try {
      fireEvent.click(cta);
      expect(screen.getByRole("button", { name: "Loading..." })).toHaveProperty("disabled", true);
      await act(() => vi.advanceTimersByTimeAsync(8_000));
    } finally {
      vi.useRealTimers();
    }
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Check your connection and tap the button again." }),
    );
    expect(state.navigate).not.toHaveBeenCalled();
  });
});
