import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FeedingLog from "@/components/feeding/FeedingLog";

import type { ActiveFeedRow } from "@/hooks/useActiveFeed";

// Pin the clock to local midday. Fixtures are "N minutes/an hour ago"; just
// after midnight they'd fall under the collapsed "Yesterday" group and the
// tests couldn't find them (CI failed at 00:31 UTC on 2026-11-23). Only Date
// is faked, so timers, waitFor and promises behave normally.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 15, 12, 0, 0) });
});

type Filter = { col: string; op: "eq" | "neq"; val: unknown };
type Row = { id: string; feeding_type: string; logged_at: string; parent_id: string; child_id: string; amount_oz: number | null };

const { state } = vi.hoisted(() => ({
  state: {
    rows: [] as Row[],
    writes: [] as Array<{ op: "insert" | "update"; payload: Record<string, unknown> }>,
    feedingFilters: [] as Filter[][],
    active: null as ActiveFeedRow | null,
  },
}));

const row = (id: string, feeding_type: string, minutesAgo: number, amount_oz: number | null = null): Row => ({
  amount_oz,
  id,
  feeding_type,
  logged_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  parent_id: "parent-1",
  child_id: "child-1",
});

vi.mock("@/integrations/supabase/client", () => {
  const makeChain = (table: string) => {
    const s: { op?: "insert" | "update"; payload?: Record<string, unknown>; filters: Filter[] } = { filters: [] };
    const result = () => {
      if (s.op) {
        state.writes.push({ op: s.op, payload: s.payload ?? {} });
        return { data: s.op === "update" ? [{ id: "row" }] : [], error: null };
      }
      if (table !== "feeding_logs") return { data: [], error: null };
      state.feedingFilters.push(s.filters);
      const data = state.rows.filter((r) =>
        s.filters.every((f) => (f.op === "eq" ? r[f.col as keyof Row] === f.val : r[f.col as keyof Row] !== f.val)),
      );
      return { data, error: null, count: data.length };
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        if (col !== "child_id") s.filters.push({ col, op: "eq", val });
        return chain;
      },
      neq: (col: string, val: unknown) => {
        s.filters.push({ col, op: "neq", val });
        return chain;
      },
      is: () => chain,
      in: () => chain,
      gte: () => chain,
      lt: () => chain,
      order: () => chain,
      limit: () => chain,
      delete: () => chain,
      update: (payload: Record<string, unknown>) => {
        s.op = "update";
        s.payload = payload;
        return chain;
      },
      insert: (payload: Record<string, unknown>) => {
        s.op = "insert";
        s.payload = payload;
        return chain;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return chain;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "parent-1" } } }, error: null }) },
      from: (table: string) => makeChain(table),
    },
  };
});

vi.mock("@/hooks/use-toast", () => ({
  toast: vi.fn(),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn(), toasts: [] }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "parent-1" } }) }));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({ activeChild: { id: "child-1", name: "Rae", birth_date: "2026-01-01" } }),
}));
vi.mock("@/hooks/useLoggedByNames", () => ({ useLoggedByNames: () => ({}) }));
vi.mock("@/hooks/useDeleteWithUndo", () => ({
  useDeleteWithUndo: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/components/charts/SevenDayChart", () => ({ SevenDayChart: () => null }));
vi.mock("@/components/feeding/FeedCoachCard", () => ({ FeedCoachCard: () => null }));
vi.mock("@/components/MobileDateTimePicker", () => ({ MobileDateTimePicker: () => null }));
vi.mock("@/hooks/useActiveFeed", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useActiveFeed")>();
  return {
    ...actual,
    useActiveFeed: () => ({
      active: state.active,
      start: { mutateAsync: vi.fn(async () => state.active) },
      setSide: { mutateAsync: vi.fn(async () => {}) },
      adjust: { mutateAsync: vi.fn(async () => {}), isPending: false },
      cancel: { mutateAsync: vi.fn(async () => {}) },
    }),
  };
});

const renderLog = (mode: "milk" | "solids" = "milk") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FeedingLog mode={mode} />
    </QueryClientProvider>,
  );

const typeButtons = () =>
  within(screen.getByRole("dialog"))
    .getAllByRole("button")
    .filter((b) => /Breast|Bottle|Pump|Solid/.test(b.textContent ?? "") && b.hasAttribute("aria-pressed"));

const openSheet = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Add a feed" }));
  await screen.findByText("Log a Feed");
};

beforeEach(() => {
  state.rows = [];
  state.writes.length = 0;
  state.feedingFilters.length = 0;
  state.active = null;
  localStorage.clear();
});

const amountInput = () => screen.getByLabelText("Amount (oz)") as HTMLInputElement;

const waitForLogs = () => waitFor(() => expect(state.feedingFilters.length).toBeGreaterThan(1));

describe("FeedingLog bottle amount prefill", () => {
  it("opens on Bottle with the last bottle's amount and says so", async () => {
    state.rows = [row("b1", "bottle", 30, 4), row("p1", "pump", 10, 6), row("b0", "bottle", 300, 3)];
    renderLog();
    await waitForLogs();
    await openSheet();
    await waitFor(() => expect(typeButtons()[0]).toHaveAttribute("aria-pressed", "true"));
    expect(typeButtons()[0]).toHaveTextContent("Bottle");
    expect(amountInput().value).toBe("4");
    expect(amountInput()).toHaveAttribute("inputmode", "decimal");
    expect(screen.getByText("Same as last bottle")).toBeInTheDocument();

    fireEvent.change(amountInput(), { target: { value: "5" } });
    expect(screen.queryByText("Same as last bottle")).not.toBeInTheDocument();
  });

  it("leaves the amount empty with no earlier bottle", async () => {
    state.rows = [row("p1", "pump", 10, 6)];
    renderLog();
    await waitForLogs();
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    expect(amountInput().value).toBe("");
    expect(amountInput()).toHaveAttribute("placeholder", "4");
    expect(screen.queryByText("Same as last bottle")).not.toBeInTheDocument();
  });

  it("fills the amount when switching to Bottle, and never fills pump", async () => {
    state.rows = [row("br1", "breast", 10), row("br2", "breast", 60), row("b1", "bottle", 120, 3.5)];
    renderLog();
    await waitForLogs();
    await openSheet();
    await waitFor(() => expect(typeButtons()[0]).toHaveTextContent("Breast"));
    fireEvent.click(screen.getByRole("button", { name: "🧴 Pump" }));
    const dialog = screen.getByRole("dialog");
    const pumpInputs = within(dialog).getAllByPlaceholderText("0") as HTMLInputElement[];
    expect(pumpInputs.map((i) => i.value)).toEqual(["", ""]);
    pumpInputs.forEach((i) => expect(i).toHaveAttribute("inputmode", "decimal"));
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    expect(amountInput().value).toBe("3.5");
  });

  it("keeps an amount the parent already typed when switching back to Bottle", async () => {
    state.rows = [row("b1", "bottle", 30, 4)];
    renderLog();
    await waitForLogs();
    await openSheet();
    fireEvent.change(amountInput(), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "🧴 Pump" }));
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    expect(amountInput().value).toBe("6");
  });

  it("drops the prefilled amount when the parent switches to Breast and saves", async () => {
    state.rows = [row("b1", "bottle", 30, 4)];
    renderLog();
    await waitForLogs();
    await openSheet();
    await waitFor(() => expect(amountInput().value).toBe("4"));
    fireEvent.click(screen.getByRole("button", { name: "🤱 Breast" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Feed" }));
    await waitFor(() => expect(state.writes.some((w) => w.op === "insert")).toBe(true));
    expect(state.writes.find((w) => w.op === "insert")?.payload).toEqual(
      expect.objectContaining({ feeding_type: "breast", amount_oz: null }),
    );
  });

  it("shows a bottle's own amount when editing it", async () => {
    state.rows = [row("b1", "bottle", 30, 4), row("b0", "bottle", 120, 2)];
    renderLog();
    await waitForLogs();
    fireEvent.click(await screen.findByRole("button", { name: /Edit bottle feed, 2 oz/ }));
    await screen.findByText("Edit Feed");
    expect(amountInput().value).toBe("2");
    expect(screen.queryByText("Same as last bottle")).not.toBeInTheDocument();
  });
});
