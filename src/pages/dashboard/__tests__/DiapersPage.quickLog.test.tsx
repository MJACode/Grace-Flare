import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DiapersPage from "@/pages/dashboard/DiapersPage";
import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/hooks/use-toast";

const { submitLog, submitResult, historyLogs } = vi.hoisted(() => ({
  submitLog: vi.fn(),
  submitResult: { current: "saved" as "saved" | "queued" },
  historyLogs: { current: [] as Record<string, unknown>[] },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "parent-1" } }),
}));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({
    activeChild: { id: "child-1", name: "Rae", parent_id: "parent-1" },
  }),
}));
vi.mock("@/hooks/useOfflineSync", () => ({
  useSubmitOfflineLog: () => submitLog,
  usePendingLogIds: () => new Set<string>(),
}));
vi.mock("@/hooks/useLoggedByNames", () => ({ useLoggedByNames: () => ({}) }));
vi.mock("@/hooks/useLogHistory", async () => {
  const { DEFAULT_TRACKING_SCHEDULE } = await import("@/lib/trackingDay");
  return {
    useLogHistory: () => ({
      logs: historyLogs.current,
      isLoading: false,
      isError: false,
      hasEarlier: false,
      truncated: false,
      showEarlier: vi.fn(),
      refetch: vi.fn(),
      schedule: DEFAULT_TRACKING_SCHEDULE,
    }),
  };
});
vi.mock("@/components/PageInstructions", () => ({
  PageInstructions: () => null,
}));
vi.mock("@/components/AddChildDialog", () => ({ AddChildDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  ["select", "eq", "order", "limit"].forEach((m) => (chain[m] = () => chain));
  chain.then = (resolve: (v: unknown) => unknown) =>
    resolve({ data: [], error: null });
  return { supabase: { from: () => chain } };
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DiapersPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // Toast state is module-level and TOAST_LIMIT is 1: replace-and-dismiss
  // clears the previous test's toast, whose action closes over an unmounted page.
  act(() => toast({ title: "reset" }).dismiss());
  submitLog.mockReset();
  submitLog.mockImplementation(async () => submitResult.current);
  submitResult.current = "saved";
  historyLogs.current = [];
});

const insertCall = () =>
  submitLog.mock.calls.find(([v]) => v.action === "insert")![0];

describe("DiapersPage quick-log", () => {
  it.each(["dirty", "both"] as const)(
    "writes no made-up color or consistency for %s",
    async (type) => {
      renderPage();
      fireEvent.click(
        screen.getByRole("button", {
          name: type === "dirty" ? "💩 Dirty" : "💧💩 Both",
        }),
      );
      await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(1));
      const v = insertCall();
      expect(v.row.color).toBeNull();
      expect(v.row.consistency).toBeNull();
      expect(v.row.diaper_type).toBe(type);
    },
  );

  it("offers 'Add color' on a dirty log, which edits the same row", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "💩 Dirty" }));
    const action = await screen.findByRole("button", { name: "Add color" });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    const insertedId = insertCall().rowId;
    fireEvent.click(action);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit Diaper Log")).toBeInTheDocument();
    // Required-field rule still applies: no color picked yet blocks the save.
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(
      await screen.findByText("Please fill in all required fields"),
    ).toBeInTheDocument();
    expect(submitLog).toHaveBeenCalledTimes(1);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Color: green" }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "loose" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(2));
    const update = submitLog.mock.calls[1][0];
    expect(update).toMatchObject({
      action: "update",
      table: "diaper_logs",
      rowId: insertedId,
      childId: "child-1",
      patch: { diaper_type: "dirty", color: "green", consistency: "loose" },
    });
  });

  it("still opens the edit dialog when the dirty log was queued offline", async () => {
    submitResult.current = "queued";
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "💧💩 Both" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add color" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit Diaper Log")).toBeInTheDocument();
  });

  it("offers Undo on a wet log, which deletes the just-inserted row", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "💧 Wet" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(screen.queryByRole("button", { name: "Add color" })).toBeNull();
    const insertedId = insertCall().rowId;
    fireEvent.click(undo);
    await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(2));
    expect(submitLog.mock.calls[1][0]).toEqual({
      action: "delete",
      table: "diaper_logs",
      rowId: insertedId,
      childId: "child-1",
    });
  });

  it("undoes a wet log that is still queued offline through the same queue", async () => {
    submitResult.current = "queued";
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "💧 Wet" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(2));
    expect(submitLog.mock.calls[1][0]).toMatchObject({
      action: "delete",
      rowId: insertCall().rowId,
    });
  });

  it("labels a dirty row with no color as 'Dirty diaper' in History", () => {
    historyLogs.current = [
      {
        id: "d1",
        child_id: "child-1",
        parent_id: "parent-1",
        diaper_type: "dirty",
        color: null,
        consistency: null,
        notes: null,
        flag_for_attention: false,
        logged_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        source: "manual",
      },
    ];
    renderPage();
    expect(screen.getByText("Dirty diaper")).toBeInTheDocument();
  });
});

describe("DiapersPage editLogId deep link", () => {
  it("opens the edit dialog for the row Home's 'Add color' points at", async () => {
    historyLogs.current = [
      {
        id: "from-home",
        child_id: "child-1",
        parent_id: "parent-1",
        diaper_type: "both",
        color: null,
        consistency: null,
        notes: null,
        flag_for_attention: false,
        logged_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        source: "manual",
      },
    ];
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[{ pathname: "/dashboard/diapers", state: { editLogId: "from-home" } }]}>
          <DiapersPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit Diaper Log")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Color: green" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "loose" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Update" }));
    await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(1));
    expect(submitLog.mock.calls[0][0]).toMatchObject({ action: "update", rowId: "from-home" });
  });
});
