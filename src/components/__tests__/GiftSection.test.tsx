import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { GiftSection } from "@/components/financial/GiftSection";
import { deleteGiftDescription, type Gift } from "@/lib/gifts";

const state = vi.hoisted(() => ({
  hasPlus: true,
  gifts: [] as Gift[],
  updates: [] as unknown[],
  page: null as Record<string, unknown> | null,
}));

vi.mock("@/hooks/usePremium", () => ({
  useChildOwnerPremium: () => ({ isChildOwnerPremium: state.hasPlus, isLoading: false }),
}));
vi.mock("@/components/PremiumGate", () => ({
  PremiumGate: ({ description }: { description?: string }) => <div data-testid="premium-gate">{description}</div>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let op = "select";
      const self: Record<string, unknown> = {};
      self.select = () => self;
      self.eq = () => self;
      self.is = () => self;
      self.order = () => self;
      self.update = (patch: unknown) => {
        op = "update";
        state.updates.push(patch);
        return self;
      };
      self.maybeSingle = async () => ({ data: table === "gift_pages" ? state.page : null, error: null });
      self.then = (resolve: (v: unknown) => void) =>
        resolve(
          table === "gifts" && op === "select"
            ? { data: state.gifts, error: null }
            : { data: [], error: null },
        );
      return self;
    },
    storage: { from: () => ({}) },
  },
}));

function gift(overrides: Partial<Gift>): Gift {
  return {
    id: "g1", child_id: "c1", parent_id: "owner-1", gift_page_id: null, source: "manual",
    giver_name: "Rose", giver_email: null, amount_cents: null, occasion: null, message: null,
    video_path: null, video_status: "none", viewed_at: null, received: false, thanked: false, moved: false,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function renderSection(contributionUrl?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GiftSection child={{ id: "c1", name: "Ada Lovelace", parent_id: "owner-1" }} contributionUrl={contributionUrl} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.hasPlus = true;
  state.gifts = [];
  state.updates = [];
  state.page = null;
});

function page(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1", child_id: "c1", parent_id: "owner-1", token: "t".repeat(43), display_name: "Ada",
    note: null, ways_to_give: [{ type: "ask" }], is_active: true,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("GiftSection", () => {
  it("shows the year total, unmoved total and the log", async () => {
    state.gifts = [
      gift({ id: "a", giver_name: "Rose", amount_cents: 5000, received: true }),
      gift({ id: "b", giver_name: "Sam", amount_cents: 2500, received: true, moved: true }),
      gift({ id: "c", giver_name: "Lee", amount_cents: 1000 }),
    ];
    renderSection();
    expect(await screen.findByText(/\$75 received in/)).toBeInTheDocument();
    expect(screen.getByText("$50 to move")).toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getByText("Rose")).toBeInTheDocument();
    expect(within(log).getByText("Sam")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add/ })).toBeInTheDocument();
  });

  it("labels an unconfirmed page gift To confirm and keeps it out of the received total", async () => {
    state.gifts = [
      gift({ id: "a", giver_name: "Rose", amount_cents: 5000, source: "page", viewed_at: new Date().toISOString() }),
      gift({ id: "b", giver_name: "Sam", amount_cents: 2500 }),
      gift({ id: "c", giver_name: "Lee", amount_cents: 1000, source: "page", received: true, viewed_at: new Date().toISOString() }),
    ];
    renderSection();
    expect(await screen.findByText(`$10 received in ${new Date().getFullYear()} · $50 to confirm`)).toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getByRole("button", { name: /Rose/ })).toHaveTextContent("To confirm");
    expect(within(log).getByRole("button", { name: /Sam/ })).toHaveTextContent("Not received yet");
    expect(within(log).getByRole("button", { name: /Lee/ })).toHaveTextContent("Received");
  });

  it("links the move-money card to the 529's saved contribution page", async () => {
    state.gifts = [gift({ id: "a", amount_cents: 5000, received: true })];
    renderSection("https://ugift529.com/x");
    const link = await screen.findByRole("link", { name: /Add it on your plan's site/ });
    expect(link).toHaveAttribute("href", "https://ugift529.com/x");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows no plan link without a saved contribution page", async () => {
    state.gifts = [gift({ id: "a", amount_cents: 5000, received: true })];
    renderSection();
    expect(await screen.findByText("$50 to move")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /plan's site/ })).not.toBeInTheDocument();
  });

  it("shows one Flare+ card to a free family with nothing saved", async () => {
    state.hasPlus = false;
    renderSection();
    expect(await screen.findByTestId("premium-gate")).toHaveTextContent(/Share one link with family/);
    expect(screen.queryByRole("button", { name: /Add/ })).not.toBeInTheDocument();
  });

  it("keeps the log readable after Flare+ lapses, without Add or tracking changes", async () => {
    state.hasPlus = false;
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 5000, source: "page" })];
    renderSection();
    expect(await screen.findByText("Rose")).toBeInTheDocument();
    expect(screen.queryByTestId("premium-gate")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Everything you've saved stays here/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Rose/ }));
    await waitFor(() => expect(screen.getByText(/Changing gifts is part of Flare\+/)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Edit gift/ })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Received/ })).toBeDisabled();
    // Opening a gift doesn't try to clear "New" without Flare+.
    expect(state.updates).toEqual([]);
  });

  it("marks a new page gift viewed when a Flare+ parent opens it", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", source: "page" })];
    renderSection();
    expect(await screen.findByText("New")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Rose/ }));
    await waitFor(() => expect(state.updates).toHaveLength(1));
    expect(state.updates[0]).toHaveProperty("viewed_at");
  });
});

describe("editing a gift", () => {
  it("lets a parent fix a manual gift's amount, name and note", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 5000, received: true, message: "Love you" })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Rose/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Edit gift/ }));
    const amount = await screen.findByLabelText("Amount (optional)");
    expect(amount).toHaveValue("50");
    fireEvent.change(amount, { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "Grandma Rose" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(state.updates).toHaveLength(1));
    expect(state.updates[0]).toEqual({ amount_cents: 50000, occasion: null, giver_name: "Grandma Rose", message: "Love you" });
  });

  it("keeps a page gift's name and message as the giver sent them", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", source: "page", viewed_at: "2026-01-01T00:00:00Z", message: "Hi" })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Rose/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Edit gift/ }));
    expect(await screen.findByText(/name and message stay as they sent them/)).toBeInTheDocument();
    expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount (optional)"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(state.updates).toHaveLength(1));
    expect(state.updates[0]).toEqual({ amount_cents: 2500, occasion: null });
  });
});

describe("deleteGiftDescription", () => {
  it("warns that the video goes too and to save it first", () => {
    expect(deleteGiftDescription({ giver_name: "Rose", video_path: "o/c/g.mp4" })).toBe(
      "This deletes Rose's gift, message and video from Grace Flare for you and your co-parent. Save the video to your phone first if you want to keep it. This can't be undone.",
    );
  });

  it("is shorter when there's no video", () => {
    expect(deleteGiftDescription({ giver_name: "Rose", video_path: null })).toBe(
      "This deletes Rose's gift and message from Grace Flare for you and your co-parent. This can't be undone.",
    );
  });

  describe("Send an invite", () => {
    it("is offered when the page is on and Flare+ is active, and nothing stays after closing", async () => {
      state.page = page();
      renderSection();
      fireEvent.click(await screen.findByRole("button", { name: /Send an invite/ }));
      const message = (await screen.findByLabelText("Message")) as HTMLTextAreaElement;
      fireEvent.change(message, { target: { value: "Private words" } });
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      await waitFor(() => expect(screen.queryByLabelText("Message")).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: /Send an invite/ }));
      expect(((await screen.findByLabelText("Message")) as HTMLTextAreaElement).value).not.toBe("Private words");
    });

    it("isn't offered when the page is off", async () => {
      state.page = page({ is_active: false });
      renderSection();
      expect(await screen.findByText(/Off\. The link shows the page as closed/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Send an invite/ })).not.toBeInTheDocument();
    });

    it("isn't offered without Flare+", async () => {
      state.hasPlus = false;
      state.page = page();
      renderSection();
      expect(await screen.findByText(/Closed while Flare\+ is off/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Send an invite/ })).not.toBeInTheDocument();
    });

    it("isn't offered before a page exists", async () => {
      renderSection();
      expect(await screen.findByRole("button", { name: "Set up" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Send an invite/ })).not.toBeInTheDocument();
    });
  });
});
