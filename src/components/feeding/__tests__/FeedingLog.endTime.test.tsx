import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { format } from "date-fns";
import FeedingLog from "@/components/feeding/FeedingLog";
import type { ActiveFeedRow } from "@/hooks/useActiveFeed";

const minsAgo = (m: number) => new Date(Date.now() - m * 60 * 1000);
const START = minsAgo(60);
const END = minsAgo(40);

let activeRow: ActiveFeedRow | null = null;
// Read at render time, so a test can hold the timer's first start in flight.
let startPending = false;
// The row a tap on a side inserts; the mocked query returns it from then on.
let startedRow: ActiveFeedRow | null = null;
// Completed rows the history list shows, for the edit path.
let historyRows: Array<Record<string, unknown>> = [];
// What each label-scoped picker hands back when tapped.
const picks: Record<string, Date> = {};

const { writes } = vi.hoisted(() => ({
  writes: [] as Array<{ op: "update" | "insert"; payload: Record<string, unknown>; id?: string }>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const makeChain = () => {
    const state: { op?: "update" | "insert"; payload?: Record<string, unknown>; id?: string } = {};
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: string) => {
        if (col === "id") state.id = val;
        return chain;
      },
      neq: () => chain,
      is: () => chain,
      in: () => chain,
      gte: () => chain,
      lt: () => chain,
      order: () => chain,
      limit: () => chain,
      delete: () => chain,
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: null }),
      update: (payload: Record<string, unknown>) => {
        state.op = "update";
        state.payload = payload;
        return chain;
      },
      insert: (payload: Record<string, unknown>) => {
        state.op = "insert";
        state.payload = payload;
        return chain;
      },
      then: (resolve: (v: unknown) => unknown) => {
        if (state.op) writes.push({ op: state.op, payload: state.payload ?? {}, id: state.id });
        const data = state.op === "update" ? [{ id: state.id }] : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return chain;
  };
  return { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "parent-1" } } }, error: null }) }, from: () => makeChain() } };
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

// The wheels can't be driven from jsdom. Label-scoped testids keep the dialog's
// pickers apart from the past-feed sheet's own.
vi.mock("@/components/MobileDateTimePicker", () => ({
  MobileDateTimePicker: ({ value, onChange, label }: { value: Date; onChange: (d: Date) => void; label?: string }) => (
    <div>
      <span data-testid={`picker-${label}`}>{value.toISOString()}</span>
      <button type="button" data-testid={`set-${label}`} onClick={() => onChange(picks[label ?? ""])}>
        set {label}
      </button>
    </div>
  ),
}));

vi.mock("@/hooks/useLogHistory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useLogHistory")>();
  return {
    ...actual,
    useLogHistory: (...args: Parameters<typeof actual.useLogHistory>) => ({
      ...actual.useLogHistory(...args),
      logs: historyRows,
    }),
  };
});

vi.mock("@/hooks/useActiveFeed", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useActiveFeed")>();
  return {
    ...actual,
    useActiveFeed: () => ({
      active: activeRow,
      start: {
        mutateAsync: vi.fn(async () => {
          activeRow = startedRow ?? activeRow;
          return activeRow;
        }),
        isPending: startPending,
      },
      setSide: { mutateAsync: vi.fn(async () => {}) },
      adjust: { mutateAsync: vi.fn(async () => {}), isPending: false },
      cancel: { mutateAsync: vi.fn(async () => {}) },
    }),
  };
});

const liveRow = (feeding_type: "breast" | "bottle"): ActiveFeedRow =>
  ({
    id: `${feeding_type}-row`,
    child_id: "child-1",
    parent_id: "parent-1",
    feeding_type,
    logged_at: minsAgo(30).toISOString(),
    duration_minutes: null,
    side: feeding_type === "breast" ? "left" : null,
    active_side: feeding_type === "breast" ? "left" : null,
    side_started_at: feeding_type === "breast" ? minsAgo(30).toISOString() : null,
    source: "timer",
  }) as unknown as ActiveFeedRow;

const completedBreast = () => ({
  id: "done-row",
  child_id: "child-1",
  parent_id: "parent-1",
  feeding_type: "breast",
  side: "left",
  duration_minutes: 20,
  logged_at: START.toISOString(),
  source: "manual",
  amount_oz: null,
  amount_oz_left: null,
  amount_oz_right: null,
  food_description: null,
  food_category: null,
  food_slug: null,
  reaction_noted: false,
  reaction_description: null,
  notes: null,
});

const renderLog = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FeedingLog />
    </QueryClientProvider>,
  );

const openNewFeed = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /Log a feed/i }));
  await screen.findByText("Log a Feed");
};

const showTimes = async () => {
  const toggle = await screen.findByTestId("time-range-toggle");
  if (toggle.getAttribute("aria-expanded") === "false") fireEvent.click(toggle);
};

const setTimes = (start: Date, end: Date) => {
  picks.Started = start;
  picks.Ended = end;
  fireEvent.click(screen.getByTestId("set-Started"));
  fireEvent.click(screen.getByTestId("set-Ended"));
};

const savedInsert = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Save Feed" }));
  await waitFor(() => expect(writes.some((w) => w.op === "insert")).toBe(true));
  return writes.find((w) => w.op === "insert")!.payload;
};

const rerenderLog = (rerender: (ui: React.ReactElement) => void) =>
  rerender(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FeedingLog />
    </QueryClientProvider>,
  );

// A live nursing session's Started is read-only, so its time is read off the summary.
const summaryShowsStart = (iso: string) =>
  expect(screen.getByTestId("time-range-summary")).toHaveTextContent(format(new Date(iso), "h:mm a"));

const pickerTime = (label: string) => new Date(screen.getByTestId(`picker-${label}`).textContent ?? "").getTime();

beforeEach(() => {
  activeRow = null;
  startPending = false;
  historyRows = [];
  startedRow = null;
  writes.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FeedingLog end time", () => {
  it("starts collapsed to a summary row", async () => {
    renderLog();
    await openNewFeed();
    expect(screen.getByTestId("time-range-summary")).toHaveTextContent(/^Started /);
    expect(screen.queryByTestId("picker-Started")).not.toBeInTheDocument();
  });

  it("breast: an Ended time sets the saved length and the timer face", async () => {
    renderLog();
    await openNewFeed();
    await showTimes();
    setTimes(START, END);

    expect(screen.getAllByText("20:00").length).toBeGreaterThan(0);
    expect(screen.getByTestId("time-range-summary")).toHaveTextContent("· 20m");

    const row = await savedInsert();
    expect(row.feeding_type).toBe("breast");
    expect(row.duration_minutes).toBe(20);
    expect(row.side).toBe("left");
    expect(row.logged_at).toBe(START.toISOString());
  });

  it("moving Started keeps the length and carries the end with it", async () => {
    renderLog();
    await openNewFeed();
    await showTimes();
    setTimes(START, END);

    picks.Started = minsAgo(90);
    fireEvent.click(screen.getByTestId("set-Started"));
    expect(screen.getByTestId("picker-Ended")).toHaveTextContent(
      new Date(picks.Started.getTime() + 20 * 60 * 1000).toISOString(),
    );

    const row = await savedInsert();
    expect(row.duration_minutes).toBe(20);
    expect(row.logged_at).toBe(picks.Started.toISOString());
  });

  it("an Ended before Started clears the length instead of going negative", async () => {
    renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    await showTimes();
    setTimes(START, minsAgo(80));

    const row = await savedInsert();
    expect(row.duration_minutes).toBeNull();
  });

  it("an Ended in the future is held at now", async () => {
    renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    await showTimes();
    setTimes(START, new Date(Date.now() + 30 * 60 * 1000));

    const row = await savedInsert();
    expect(row.duration_minutes).toBe(60);
  });

  it("bottle: an Ended time is saved as duration_minutes", async () => {
    renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    fireEvent.change(screen.getByPlaceholderText("4"), { target: { value: "3" } });
    await showTimes();
    setTimes(START, END);

    const row = await savedInsert();
    expect(row.feeding_type).toBe("bottle");
    expect(row.amount_oz).toBe(3);
    expect(row.duration_minutes).toBe(20);
    expect(row.logged_at).toBe(START.toISOString());
  });

  it("pump keeps a start-only row", async () => {
    renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "🧴 Pump" }));
    await showTimes();
    expect(screen.getByTestId("picker-Started")).toBeInTheDocument();
    expect(screen.queryByTestId("picker-Ended")).not.toBeInTheDocument();
  });

  it("hides Ended while a live bottle session is bound", async () => {
    activeRow = liveRow("bottle");
    renderLog();
    await screen.findByText("Log a Feed");
    await showTimes();

    await waitFor(() => expect(screen.getByTestId("picker-Started")).toHaveTextContent(activeRow!.logged_at));
    expect(screen.queryByTestId("picker-Ended")).not.toBeInTheDocument();
    expect(screen.getByTestId("time-range-summary")).toHaveTextContent(/^Started /);
  });

  it("locks Started while a live breast session is bound, pointing to Adjust times", async () => {
    activeRow = liveRow("breast");
    renderLog();
    await screen.findByText("Log a Feed");

    await waitFor(() => summaryShowsStart(activeRow!.logged_at));
    expect(screen.getByTestId("time-range-summary")).toHaveTextContent(/^Started /);
    expect(screen.queryByTestId("time-range-toggle")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit times" })).not.toBeInTheDocument();
    expect(screen.getByTestId("time-range-readonly-hint")).toHaveTextContent("Use Adjust times to change it");
    expect(screen.getByRole("button", { name: /Adjust times/ })).toBeInTheDocument();
  });

  it("hides an open time row's pickers while a breast start is in flight, and Edit returns after Reset", async () => {
    const { rerender } = renderLog();
    await openNewFeed();
    await showTimes();
    expect(screen.getByTestId("picker-Started")).toBeInTheDocument();

    startPending = true;
    rerenderLog(rerender);
    await waitFor(() => expect(screen.queryByTestId("picker-Started")).not.toBeInTheDocument());
    expect(screen.queryByTestId("time-range-toggle")).not.toBeInTheDocument();
    expect(screen.getByTestId("time-range-readonly-hint")).toBeInTheDocument();

    startPending = false;
    activeRow = liveRow("breast");
    rerenderLog(rerender);
    await waitFor(() => summaryShowsStart(activeRow!.logged_at));
    expect(screen.queryByTestId("time-range-toggle")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: /Reset/ }));
    activeRow = null;
    rerenderLog(rerender);

    expect(await screen.findByTestId("time-range-toggle")).toBeInTheDocument();
    expect(screen.queryByTestId("time-range-readonly-hint")).not.toBeInTheDocument();
    expect(screen.getByTestId("picker-Started")).toBeInTheDocument();
  });

  it("keeps Edit on a completed breast log being edited", async () => {
    historyRows = [completedBreast()];
    renderLog();
    fireEvent.click(await screen.findByRole("button", { name: /Edit breast feed, 20 min/ }));
    await screen.findByText("Edit Feed");

    expect(screen.getByTestId("time-range-toggle")).toBeInTheDocument();
    expect(screen.queryByTestId("time-range-readonly-hint")).not.toBeInTheDocument();
  });

  it("drops a live session's minutes along with its start when the form moves to Bottle", async () => {
    activeRow = liveRow("breast");
    renderLog();
    await screen.findByText("Log a Feed");
    await waitFor(() => summaryShowsStart(activeRow!.logged_at));
    await waitFor(() => expect(screen.getAllByText("30:00").length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    await showTimes();

    // The timer's 30 minutes aren't the parent's: kept against a fresh "now"
    // start they'd end the bottle half an hour in the future.
    await waitFor(() => expect(screen.getByTestId("picker-Ended")).toBeInTheDocument());
    expect(pickerTime("Ended")).toBeLessThanOrEqual(Date.now());
    expect(screen.getByTestId("time-range-summary")).not.toHaveTextContent("30m");

    // Nor do they resurface once there's room for them: an earlier Started
    // must not bring the timer's length back as the bottle's.
    picks.Started = minsAgo(60);
    fireEvent.click(screen.getByTestId("set-Started"));
    expect(screen.getByTestId("picker-Ended")).toHaveTextContent(picks.Started.toISOString());

    const row = await savedInsert();
    expect(row.feeding_type).toBe("bottle");
    expect(row.duration_minutes).toBeNull();
    expect(row.logged_at).toBe(picks.Started.toISOString());
  });

  it.each(["breast", "bottle"] as const)("moving Started later never puts the %s end in the future", async (type) => {
    renderLog();
    await openNewFeed();
    if (type === "bottle") fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    await showTimes();
    setTimes(minsAgo(30), minsAgo(10));

    picks.Started = minsAgo(5);
    fireEvent.click(screen.getByTestId("set-Started"));

    expect(pickerTime("Ended")).toBeLessThanOrEqual(Date.now());
    expect(screen.getByTestId("time-range-summary")).toHaveTextContent("· 5m");

    const row = await savedInsert();
    expect(row.logged_at).toBe(picks.Started.toISOString());
    expect(row.duration_minutes).toBe(5);
  });

  it("an Ended the parent set keeps a later watch bottle session from being overwritten", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const opened = new Date("2026-12-10T14:00:00.000Z");
    vi.setSystemTime(opened);
    const { rerender } = renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
    await showTimes();

    vi.setSystemTime(new Date(opened.getTime() + 30 * 60 * 1000));
    picks.Ended = new Date(opened.getTime() + 20 * 60 * 1000);
    fireEvent.click(screen.getByTestId("set-Ended"));

    activeRow = liveRow("bottle");
    rerenderLog(rerender);

    expect(screen.getByTestId("picker-Started")).toHaveTextContent(opened.toISOString());
    expect(screen.getByTestId("picker-Ended")).toBeInTheDocument();
    const row = await savedInsert();
    expect(writes.some((w) => w.op === "update")).toBe(false);
    expect(row.logged_at).toBe(opened.toISOString());
    expect(row.duration_minutes).toBe(20);
  });

  it("hides Ended while the timer's first start is in flight", async () => {
    const { rerender } = renderLog();
    await openNewFeed();
    await showTimes();
    expect(screen.getByTestId("picker-Ended")).toBeInTheDocument();

    startPending = true;
    rerenderLog(rerender);

    await waitFor(() => expect(screen.queryByTestId("picker-Ended")).not.toBeInTheDocument());
  });

  it("reopens with Started at the time it's reopened, not when it last closed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = new Date("2026-12-10T14:00:00.000Z");
    vi.setSystemTime(first);
    renderLog();
    await openNewFeed();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Log a Feed")).not.toBeInTheDocument());

    const later = new Date(first.getTime() + 2 * 60 * 60 * 1000);
    vi.setSystemTime(later);
    await openNewFeed();
    await showTimes();

    expect(screen.getByTestId("picker-Started")).toHaveTextContent(later.toISOString());
  });

  it.each(["breast", "bottle"] as const)(
    "a Started scrubbed past now and back keeps the %s length",
    async (type) => {
      renderLog();
      await openNewFeed();
      if (type === "bottle") fireEvent.click(screen.getByRole("button", { name: "🍼 Bottle" }));
      await showTimes();
      setTimes(START, END);

      // Each wheel commits as it settles, so Started can pass through the future
      // on the way to the hour the parent meant. Only the shown end is capped;
      // the length the parent set is still there when Started comes back.
      picks.Started = new Date(Date.now() + 60 * 60 * 1000);
      fireEvent.click(screen.getByTestId("set-Started"));
      picks.Started = START;
      fireEvent.click(screen.getByTestId("set-Started"));

      expect(screen.getByTestId("picker-Ended")).toHaveTextContent(END.toISOString());
      const row = await savedInsert();
      expect(row.duration_minutes).toBe(20);
      expect(row.logged_at).toBe(START.toISOString());
    },
  );

  it("a Started scrubbed past now and back keeps an edited breast log's length", async () => {
    historyRows = [completedBreast()];
    renderLog();
    fireEvent.click(await screen.findByRole("button", { name: /Edit breast feed, 20 min/ }));
    await screen.findByText("Edit Feed");
    await showTimes();

    picks.Started = new Date(Date.now() + 2 * 60 * 60 * 1000);
    fireEvent.click(screen.getByTestId("set-Started"));
    picks.Started = START;
    fireEvent.click(screen.getByTestId("set-Started"));

    fireEvent.click(screen.getByRole("button", { name: "Update Feed" }));
    await waitFor(() => expect(writes.some((w) => w.op === "update")).toBe(true));
    const update = writes.find((w) => w.op === "update")!;
    expect(update.id).toBe("done-row");
    expect(update.payload.duration_minutes).toBe(20);
  });

  it("a partner's session arriving mid-entry leaves the parent's length and side alone", async () => {
    const { rerender } = renderLog();
    await openNewFeed();
    await showTimes();
    setTimes(START, END);

    activeRow = liveRow("breast");
    rerenderLog(rerender);

    // The face keeps the parent's feed instead of counting the partner's, so
    // Ended stays theirs to correct.
    await waitFor(() => expect(screen.getAllByText("20:00").length).toBeGreaterThan(0));
    expect(screen.queryByText("30:00")).not.toBeInTheDocument();
    expect(screen.getByTestId("picker-Ended")).toHaveTextContent(END.toISOString());

    const row = await savedInsert();
    expect(writes.some((w) => w.op === "update")).toBe(false);
    expect(row.logged_at).toBe(START.toISOString());
    expect(row.duration_minutes).toBe(20);
  });

  it("a partner's session arriving after only Started was typed doesn't hand over its length or side", async () => {
    const { rerender } = renderLog();
    await openNewFeed();
    await showTimes();
    picks.Started = START;
    fireEvent.click(screen.getByTestId("set-Started"));

    activeRow = liveRow("breast");
    rerenderLog(rerender);
    await waitFor(() => expect(screen.getByTestId("picker-Ended")).toBeInTheDocument());

    const row = await savedInsert();
    expect(writes.some((w) => w.op === "update")).toBe(false);
    expect(row.logged_at).toBe(START.toISOString());
    expect(row.duration_minutes).toBeNull();
    expect(row.side).toBeNull();
  });

  it("the parent's own timer start still binds after they typed Started", async () => {
    renderLog();
    await openNewFeed();
    await showTimes();
    picks.Started = START;
    fireEvent.click(screen.getByTestId("set-Started"));

    startedRow = { ...liveRow("breast"), id: "my-row", logged_at: minsAgo(0).toISOString() } as ActiveFeedRow;
    fireEvent.click(screen.getByRole("button", { name: /Left/ }));

    await waitFor(() => summaryShowsStart(startedRow!.logged_at));
    expect(screen.queryByTestId("picker-Ended")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Feed" }));
    await waitFor(() => expect(writes.some((w) => w.op === "update")).toBe(true));
    expect(writes.find((w) => w.op === "update")!.id).toBe("my-row");
    expect(writes.some((w) => w.op === "insert")).toBe(false);
  });

  it("a declined partner session accepted after Reset is finalized with its own minutes and side", async () => {
    const { rerender } = renderLog();
    await openNewFeed();
    await showTimes();
    picks.Started = START;
    fireEvent.click(screen.getByTestId("set-Started"));

    activeRow = liveRow("breast");
    rerenderLog(rerender);
    await waitFor(() => expect(screen.getByTestId("picker-Ended")).toBeInTheDocument());
    picks.Ended = END;
    fireEvent.click(screen.getByTestId("set-Ended"));

    // Reset hands back a blank feed, so the running session is this form's to
    // finish now, and the face's pushes for it must reach the form.
    fireEvent.click(await screen.findByRole("button", { name: /Reset/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reset" }));
    await waitFor(() => summaryShowsStart(activeRow!.logged_at));

    fireEvent.click(screen.getByRole("button", { name: "Save Feed" }));
    await waitFor(() => expect(writes.some((w) => w.op === "update")).toBe(true));
    const update = writes.find((w) => w.op === "update")!;
    expect(update.id).toBe("breast-row");
    expect(update.payload.duration_minutes).toBe(30);
    expect(update.payload.side).toBe("left");
    expect(writes.some((w) => w.op === "insert")).toBe(false);
  });
});
