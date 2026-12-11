import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FeedingLog from "@/components/feeding/FeedingLog";
import { toast } from "@/hooks/use-toast";
import type { ReactElement } from "react";
import type { ActiveFeedRow } from "@/hooks/useActiveFeed";

// R11b: Undo on the save toast for a new feed.
// Pin the clock to local midday. Fixtures are "N minutes/an hour ago"; just
// after midnight they'd fall under the collapsed "Yesterday" group and the
// tests couldn't find them (CI failed at 00:31 UTC on 2026-11-23). Only Date
// is faked, so timers, waitFor and promises behave normally.
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 15, 12, 0, 0) });
});

type Filter = { col: string; op: "eq" | "neq"; val: unknown };
type Row = { id: string; feeding_type: string; logged_at: string; parent_id: string; child_id: string };

const { state } = vi.hoisted(() => ({
  state: {
    rows: [] as Row[],
    writes: [] as Array<{ op: "insert" | "update"; payload: Record<string, unknown> }>,
    feedingFilters: [] as Filter[][],
    active: null as ActiveFeedRow | null,
  },
}));

const row = (id: string, feeding_type: string, minutesAgo: number): Row => ({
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
const deleteMutate = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useDeleteWithUndo", () => ({
  useDeleteWithUndo: () => ({ mutate: deleteMutate, isPending: false }),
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


type ToastArg = { title?: string; description?: string; action?: ReactElement<{ onClick: () => void; className?: string; children?: unknown }> };
const lastToast = () => {
  const calls = vi.mocked(toast).mock.calls;
  return calls[calls.length - 1]?.[0] as unknown as ToastArg;
};

beforeEach(() => {
  state.rows = [];
  state.writes.length = 0;
  state.feedingFilters.length = 0;
  state.active = null;
  vi.mocked(toast).mockClear();
  deleteMutate.mockClear();
  localStorage.clear();
});

describe("FeedingLog save toast Undo", () => {
  it("offers Undo after a new feed, and Undo deletes that row through the shared delete path", async () => {
    renderLog();
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    fireEvent.change(screen.getByPlaceholderText("4"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Feed" }));
    await waitFor(() => expect(lastToast()?.title).toBe("Feed logged! 🍼"));

    const inserted = state.writes.find((w) => w.op === "insert")?.payload;
    expect(inserted?.id).toEqual(expect.any(String));
    const action = lastToast().action!;
    expect(action).toBeDefined();
    expect(action.props.children).toBe("Undo");
    expect(action.props.className).toContain("touch-target");

    action.props.onClick();
    expect(deleteMutate).toHaveBeenCalledTimes(1);
    expect(deleteMutate.mock.calls[0][0]).toEqual(
      expect.objectContaining({ id: inserted!.id, child_id: "child-1", feeding_type: "bottle", amount_oz: 4 }),
    );
  });

  it("offers no Undo after editing a feed", async () => {
    state.rows = [{ ...row("b1", "bottle", 30), amount_oz: 3 } as Row];
    renderLog();
    fireEvent.click(await screen.findByRole("button", { name: /Edit bottle feed/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Update Feed" }));
    await waitFor(() => expect(lastToast()?.title).toBe("Feed updated! ✏️"));
    expect(state.writes.some((w) => w.op === "update")).toBe(true);
    expect(lastToast().action).toBeUndefined();
  });

  it("offers no Undo after logging solids, whose allergen and avoid-list writes the feed row anchors", async () => {
    renderLog("solids");
    fireEvent.click(await screen.findByRole("button", { name: "Log solids" }));
    await screen.findByText("Log solids", { selector: "h2" });
    fireEvent.click(screen.getByRole("button", { name: "Save solids" }));
    await waitFor(() => expect(lastToast()?.title).toBe("Solids logged! 🥣"));
    expect(state.writes.some((w) => w.op === "insert")).toBe(true);
    expect(lastToast().action).toBeUndefined();
  });
});
