import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { GiftSection } from "@/components/financial/GiftSection";
import { deleteGiftDescription, type Gift } from "@/lib/gifts";
import type { GiftEvent } from "@/lib/giftEvents";

const state = vi.hoisted(() => ({
  hasPlus: true,
  gifts: [] as Gift[],
  updates: [] as unknown[],
  page: null as Record<string, unknown> | null,
  events: [] as GiftEvent[],
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  deletes: [] as string[],
  rpcs: [] as { name: string; args: Record<string, unknown> }[],
  userId: "owner-1",
  toast: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: state.userId }, session: null, loading: false, signOut: async () => {} }),
}));
vi.mock("@/hooks/use-toast", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-toast")>()),
  toast: state.toast,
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
      self.insert = (row: Record<string, unknown>) => {
        op = "insert";
        state.inserts.push({ table, row });
        return self;
      };
      self.delete = () => {
        op = "delete";
        state.deletes.push(table);
        return self;
      };
      self.maybeSingle = async () => ({ data: table === "gift_pages" ? state.page : null, error: null });
      self.then = (resolve: (v: unknown) => void) =>
        resolve(
          op === "select" && table === "gifts"
            ? { data: state.gifts, error: null }
            : op === "select" && table === "gift_events"
              ? { data: state.events, error: null }
              : op === "insert" || op === "delete"
                ? { data: [{ id: "new" }], error: null }
                : { data: [], error: null },
        );
      return self;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      state.page = {
        id: "p1", child_id: "c1", parent_id: "owner-1", token: "t".repeat(43), display_name: args.p_display_name,
        note: null, ways_to_give: args.p_ways_to_give, is_active: true,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      return { data: state.page, error: null };
    },
    storage: { from: () => ({}) },
  },
}));

function gift(overrides: Partial<Gift>): Gift {
  return {
    id: "g1", child_id: "c1", parent_id: "owner-1", gift_page_id: null, event_id: null, source: "manual",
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
      <GiftSection
        child={{ id: "c1", name: "Ada Lovelace", parent_id: "owner-1", date_of_birth: "2026-03-14" }}
        contributionUrl={contributionUrl}
      />
    </QueryClientProvider>,
  );
}

function event(overrides: Partial<GiftEvent>): GiftEvent {
  return {
    id: "e1", child_id: "c1", parent_id: "owner-1", occasion: "birthday", name: "Ada's party",
    event_date: null, goal_cents: null, show_progress: false, account_key: null, closes_on: null, closed_at: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    ...overrides,
  };
}

// Radix Switch and Select measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  state.hasPlus = true;
  state.gifts = [];
  state.updates = [];
  state.page = null;
  state.events = [];
  state.inserts = [];
  state.deletes = [];
  state.rpcs = [];
  state.userId = "owner-1";
  state.toast.mockReset();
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
    expect(await screen.findByText(`Confirmed gifts in ${new Date().getFullYear()}`)).toBeInTheDocument();
    expect(screen.getByText("$75", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("$50 ready to move to an account")).toBeInTheDocument();
    expect(screen.queryByText(/waiting for you to confirm/)).not.toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getByText("Rose")).toBeInTheDocument();
    expect(within(log).getByText("Sam")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("labels an unconfirmed page gift To confirm and keeps it out of the received total", async () => {
    state.gifts = [
      gift({ id: "a", giver_name: "Rose", amount_cents: 5000, source: "page", viewed_at: new Date().toISOString() }),
      gift({ id: "b", giver_name: "Sam", amount_cents: 2500 }),
      gift({ id: "c", giver_name: "Lee", amount_cents: 1000, source: "page", received: true, viewed_at: new Date().toISOString() }),
    ];
    renderSection();
    expect(await screen.findByText("$50 waiting for you to confirm")).toBeInTheDocument();
    expect(screen.getByText("$10", { selector: "p" })).toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getByRole("button", { name: /Rose/ })).toHaveTextContent("To confirm");
    expect(within(log).getByRole("button", { name: /Sam/ })).toHaveTextContent("Expected");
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
    expect(await screen.findByText("Move $50 to an account")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /plan's site/ })).not.toBeInTheDocument();
  });

  it("shows one Flare+ card to a free family with nothing saved", async () => {
    state.hasPlus = false;
    renderSection();
    expect(await screen.findByTestId("premium-gate")).toHaveTextContent(/Share one link with family/);
    expect(screen.queryByRole("button", { name: /Add/ })).not.toBeInTheDocument();
  });

  it("tells a free co-parent whose plan turns gifting on, with no upgrade card", async () => {
    state.hasPlus = false;
    state.userId = "co-parent-1";
    renderSection();
    expect(
      await screen.findByText("Gifts for Ada are part of Flare+. They turn on when the parent who added Ada has Flare+."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("premium-gate")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the log readable after Flare+ lapses, without Add or tracking changes", async () => {
    state.hasPlus = false;
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 5000, source: "page" })];
    renderSection();
    expect(await screen.findByText("Rose")).toBeInTheDocument();
    expect(screen.queryByTestId("premium-gate")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Everything you've saved stays here/)).toBeInTheDocument();
    expect(screen.queryByText("To do")).not.toBeInTheDocument();
    expect(screen.queryByText("Events")).not.toBeInTheDocument();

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

describe("Track it", () => {
  it("marks a gift Received too when Moved is ticked first", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 20000 })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Rose/ }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Moved/ }));
    await waitFor(() => expect(state.updates).toEqual([{ moved: true, received: true }]));
  });

  it("clears Moved when Received is unticked on a moved gift", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 20000, received: true, moved: true })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Rose/ }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Received/ }));
    await waitFor(() => expect(state.updates).toEqual([{ received: false, moved: false }]));
  });

  it("ticks a box once when its words are tapped", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Rose", amount_cents: 20000, received: true })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Rose/ }));
    fireEvent.click(await screen.findByText(/You've said thank you/));
    await waitFor(() => expect(state.updates).toEqual([{ thanked: true }]));
  });

  it("says what a waiting page gift needs, and keeps it To confirm after Thanked", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Jo", source: "page", viewed_at: "2026-01-01T00:00:00Z" })];
    const { unmount } = renderSection();
    expect(await screen.findByRole("button", { name: /Confirm 1 gift/ })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("list", { name: "Gifts" })).getByRole("button", { name: /Jo/ }));
    expect(await screen.findByText("Tick Received once you see the money.")).toBeInTheDocument();
    unmount();

    state.gifts = [gift({ id: "a", giver_name: "Jo", amount_cents: 4000, source: "page", thanked: true, viewed_at: "2026-01-01T00:00:00Z" })];
    renderSection();
    expect(await screen.findByRole("button", { name: /Confirm 1 gift/ })).toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getByRole("button", { name: /Jo/ })).toHaveTextContent("To confirm");
    fireEvent.click(within(log).getByRole("button", { name: /Jo/ }));
    expect(await screen.findByText("Tick Received once you see the money.")).toBeInTheDocument();
  });

  it("drops the Received line once a page gift is received", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Jo", source: "page", received: true, viewed_at: "2026-01-01T00:00:00Z" })];
    renderSection();
    fireEvent.click(within(await screen.findByRole("list", { name: "Gifts" })).getByRole("button", { name: /Jo/ }));
    await screen.findByRole("checkbox", { name: /Thanked/ });
    expect(screen.queryByText("Tick Received once you see the money.")).not.toBeInTheDocument();
  });
});

describe("Gift page setup", () => {
  it("closes after the first save and points to Send an invite", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Set up" }));
    fireEvent.change(await screen.findByLabelText("Name on the page"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Create gift page" }));
    await waitFor(() => expect(state.rpcs).toHaveLength(1));
    await waitFor(() => expect(screen.queryByLabelText("Name on the page")).not.toBeInTheDocument());
    expect(state.toast).toHaveBeenCalledWith({ title: "Your gift page is ready", description: "Tap Send an invite to share it." });
    expect(await screen.findByRole("button", { name: /Send an invite/ })).toBeInTheDocument();
  });

  it("names the missing field, links the error to it and moves focus there", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Set up" }));
    const name = await screen.findByLabelText("Name on the page");
    fireEvent.click(screen.getByRole("button", { name: "Create gift page" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Add a name for the page to finish.");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/Add the name relatives will see\./);
    await waitFor(() => expect(name).toHaveFocus());
    expect(state.rpcs).toEqual([]);
  });

  it("labels each way's field and points at the one that needs a fix", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Set up" }));
    fireEvent.change(await screen.findByLabelText("Name on the page"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("switch", { name: "Venmo" }));
    const venmo = screen.getByLabelText("Venmo username");
    fireEvent.click(screen.getByRole("button", { name: "Create gift page" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your Venmo details to finish.");
    expect(venmo).toHaveAttribute("aria-invalid", "true");
    expect(venmo).toHaveAccessibleDescription();
    await waitFor(() => expect(venmo).toHaveFocus());
  });

  it("asks for the 529 plan name when the gift code is fine", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Set up" }));
    fireEvent.change(await screen.findByLabelText("Name on the page"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("switch", { name: "529 gift code" }));
    fireEvent.change(screen.getByLabelText("Gift code"), { target: { value: "AB12-CD" } });
    const plan = screen.getByLabelText("Plan name");
    fireEvent.click(screen.getByRole("button", { name: "Create gift page" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Add your 529 plan name to finish.");
    expect(plan).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(plan).toHaveFocus());
  });
});

describe("adding a gift", () => {
  it("shows a fixed $ and explains a bad amount at the field", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.change(await screen.findByLabelText("From"), { target: { value: "Rose" } });
    const amount = screen.getByLabelText("Amount (optional)");
    expect(amount.parentElement).toHaveTextContent("$");
    fireEvent.change(amount, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Add gift" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the amount to save.");
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription("Enter an amount like 50 or 25.50.");
    await waitFor(() => expect(amount).toHaveFocus());
    expect(state.inserts).toEqual([]);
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

describe("To do", () => {
  it("lists only the items with something in them, and filters the log to one", async () => {
    state.gifts = [
      gift({ id: "a", giver_name: "Rose", amount_cents: 5000, source: "page", viewed_at: "2026-01-01T00:00:00Z" }),
      gift({ id: "b", giver_name: "Sam", amount_cents: 2500, source: "page", viewed_at: "2026-01-01T00:00:00Z" }),
      gift({ id: "c", giver_name: "Lee", amount_cents: 1000, received: true }),
      gift({ id: "d", giver_name: "lee ", amount_cents: 500, received: true }),
      gift({ id: "e", giver_name: "Kim", amount_cents: 700, received: true, thanked: true, moved: true }),
      // Logged by the parent before it arrived: not a giver's "I sent it", so nothing to confirm.
      gift({ id: "f", giver_name: "Max", amount_cents: 300 }),
    ];
    renderSection();
    expect(await screen.findByRole("button", { name: /Confirm 2 gifts/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thank 1 person/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Move \$15 to an account/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm 2 gifts/ }));
    expect(await screen.findByText("To confirm (2)")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 gifts: to confirm.")).toHaveAttribute("role", "status");
    await waitFor(() => expect(screen.getByRole("heading", { name: "All gifts" })).toHaveFocus());
    const log = screen.getByRole("list", { name: "Gifts" });
    expect(within(log).getAllByRole("button").map((b) => b.textContent)).toEqual([
      expect.stringContaining("Rose"),
      expect.stringContaining("Sam"),
    ]);
    fireEvent.click(screen.getByRole("button", { name: /Show all gifts/ }));
    expect(within(screen.getByRole("list", { name: "Gifts" })).getAllByRole("button")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Show all 6 gifts" })).toBeInTheDocument();
  });

  it("hides rows with nothing to do and the card when everything is done", async () => {
    state.gifts = [gift({ id: "a", giver_name: "Lee", amount_cents: 1000, received: true, thanked: true })];
    const { unmount } = renderSection();
    expect(await screen.findByRole("button", { name: /Move \$10 to an account/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Confirm \d/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Thank \d/ })).not.toBeInTheDocument();
    unmount();

    state.gifts = [gift({ id: "a", amount_cents: 1000, received: true, thanked: true, moved: true })];
    renderSection();
    await screen.findByText("All gifts");
    expect(screen.queryByText("To do")).not.toBeInTheDocument();
  });

  it("collapses a long log behind Show all", async () => {
    state.gifts = Array.from({ length: 7 }, (_, i) => gift({ id: `g${i}`, giver_name: `Giver ${i}`, moved: true }));
    renderSection();
    const log = await screen.findByRole("list", { name: "Gifts" });
    expect(within(log).getAllByRole("button")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show all 7 gifts" }));
    expect(within(screen.getByRole("list", { name: "Gifts" })).getAllByRole("button")).toHaveLength(7);
  });
});

describe("Events", () => {
  it("makes an event with progress hidden from family and closing 30 days after its date", async () => {
    state.page = page();
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /New event/ }));
    const name = (await screen.findByLabelText("Name")) as HTMLInputElement;
    expect(name.value).toBe("Ada's birthday");
    expect(screen.getByRole("button", { name: "Birthday" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("Date (optional)"), { target: { value: "2027-03-14" } });
    expect(name.value).toBe("Ada's 1st birthday");

    const goal = screen.getByLabelText("Goal (optional)");
    expect(goal.parentElement).toHaveTextContent("$");
    fireEvent.change(goal, { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the goal to save.");
    expect(goal).toHaveAccessibleDescription("Enter an amount like 50 or 25.50.");
    await waitFor(() => expect(goal).toHaveFocus());
    expect(state.inserts).toEqual([]);

    const progress = screen.getByRole("switch", { name: /Show progress to family/ });
    expect(progress).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Goal (optional)"), { target: { value: "500" } });
    expect(progress).not.toBeDisabled();
    expect(progress).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Family sees how close you are to the goal. Off by default.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(state.inserts).toHaveLength(1));
    expect(state.inserts[0]).toEqual({
      table: "gift_events",
      row: {
        child_id: "c1",
        occasion: "birthday",
        name: "Ada's 1st birthday",
        event_date: "2027-03-14",
        goal_cents: 50000,
        show_progress: false,
        account_key: null,
        closes_on: "2027-04-13",
      },
    });
  });

  it("keeps the parent's own name when the occasion changes, and never closes an undated event", async () => {
    state.page = page();
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /New event/ }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Grandma's visit" } });
    fireEvent.click(screen.getByRole("button", { name: "Just because" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Grandma's visit");
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(state.inserts).toHaveLength(1));
    expect(state.inserts[0].row).toMatchObject({ occasion: "just_because", name: "Grandma's visit", event_date: null, closes_on: null });
  });

  it("asks for a gift page before the first event", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /New event/ }));
    expect(await screen.findByText(/Set up your gift page first/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set up gift page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save event" })).not.toBeInTheDocument();
  });

  it("shows received money against the goal on the card, without counting I-sent-it gifts", async () => {
    state.events = [
      event({ id: "e1", name: "First birthday", goal_cents: 10000 }),
      event({ id: "e2", name: "Holidays", occasion: "holiday" }),
    ];
    state.gifts = [
      gift({ id: "a", event_id: "e1", amount_cents: 2500, received: true }),
      gift({ id: "b", event_id: "e1", amount_cents: 5000, source: "page", viewed_at: "2026-01-01T00:00:00Z" }),
      gift({ id: "c", event_id: "e2", amount_cents: 2000, received: true }),
    ];
    renderSection();
    const list = await screen.findByRole("list", { name: "Active events" });
    const first = within(list).getByRole("button", { name: /First birthday/ });
    expect(first).toHaveTextContent("$25 of $100");
    expect(within(first).getByRole("img", { name: "25% of the goal" })).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: /Holidays/ })).toHaveTextContent("$20 received · 1 gift");
  });

  it("moves closed events to Past, without a Share button", async () => {
    state.page = page();
    state.events = [
      event({ id: "e1", name: "Shower", closed_at: "2026-11-01T00:00:00Z" }),
      event({ id: "e2", name: "Old birthday", closes_on: "2020-01-01" }),
      event({ id: "e3", name: "Next birthday" }),
    ];
    renderSection();
    expect(await screen.findByRole("button", { name: "Active (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Share Next birthday" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Past (2)" }));
    const past = screen.getByRole("list", { name: "Past events" });
    expect(within(past).getByText("Shower")).toBeInTheDocument();
    expect(within(past).getByText("Old birthday")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Share / })).not.toBeInTheDocument();
  });

  it("shares an event with the invite composer, linking to the event", async () => {
    state.page = page();
    state.events = [event({ id: "e1", name: "Ada's party", occasion: "baby_shower", event_date: "2027-03-14" })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Share Ada's party" }));
    expect(await screen.findByText("To change these, edit the event.")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("Mar 14, 2027")).toBeInTheDocument();
    expect(screen.queryByLabelText("Event name (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Date (optional)")).not.toBeInTheDocument();
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toMatch(/^You're invited to Ada's party on Sunday, March 14!/);
    expect(screen.queryByRole("group", { name: "Occasion" })).not.toBeInTheDocument();
    const email = screen.getByRole("link", { name: /Email/ });
    expect(email.getAttribute("href")).toContain(encodeURIComponent(`/gift/${"t".repeat(43)}?e=e1&for=baby_shower`));
    expect(email.getAttribute("href")).toContain(`subject=${encodeURIComponent("Ada's party")}&`);
  });

  it("keeps events readable after Flare+ lapses, with delete but no changes", async () => {
    state.hasPlus = false;
    state.page = page();
    state.events = [event({ id: "e1", name: "Ada's party" })];
    renderSection();
    expect(await screen.findByText("Events")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New event/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Share / })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ada's party/ }));
    expect(await screen.findByText(/Changing events is part of Flare\+/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Close event/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Delete event/ })).toBeInTheDocument();
  });

  it("deletes an event after a plain-language confirm, and closes or reopens it", async () => {
    state.page = page();
    state.events = [event({ id: "e1", name: "Ada's party" })];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /^Ada's party/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Close event/ }));
    await waitFor(() => expect(state.updates).toHaveLength(1));
    expect(state.updates[0]).toHaveProperty("closed_at");

    fireEvent.click(screen.getByRole("button", { name: /Delete event/ }));
    expect(await screen.findByText(/Gifts stay in your log/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(state.deletes).toEqual(["gift_events"]));
  });

  it("names the event on a gift row", async () => {
    state.events = [event({ id: "e1", name: "Ada's party" })];
    state.gifts = [gift({ id: "a", giver_name: "Rose", event_id: "e1", moved: true })];
    renderSection();
    const log = await screen.findByRole("list", { name: "Gifts" });
    expect(within(log).getByRole("button", { name: /Rose/ })).toHaveTextContent("Ada's party");
  });
});
