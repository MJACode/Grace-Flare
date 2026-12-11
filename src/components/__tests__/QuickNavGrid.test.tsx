import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QuickNavGrid } from "@/components/QuickNavGrid";
import type { Preferences } from "@/hooks/usePreferences";

const h = vi.hoisted(() => ({
  role: { role: "owner", isResolved: true, caregiverCoach: false } as {
    role: string;
    isResolved: boolean;
    caregiverCoach: boolean;
  },
  diaperMutate: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  active: null as null | Record<string, unknown>,
  isStale: false,
  hookOptions: [] as { childId?: string }[],
  sleepType: vi.fn(),
  plan: { id: "plan-1" },
}));

vi.mock("@/hooks/useCurrentRole", () => ({ useCurrentRoleQuery: () => h.role }));
vi.mock("@/hooks/useDiaperQuickLog", () => ({
  useDiaperQuickLog: (opts: { childId?: string }) => {
    h.hookOptions.push(opts);
    return { mutate: h.diaperMutate, isPending: false };
  },
}));
vi.mock("@/hooks/useActiveSleep", () => ({
  useActiveSleep: () => ({
    active: h.active,
    isStale: h.isStale,
    start: { mutateAsync: h.start, isPending: false },
    stop: { mutateAsync: h.stop, isPending: false },
  }),
  useElapsedSeconds: () => 754,
}));
vi.mock("@/hooks/useActiveFeed", () => ({
  useActiveFeed: () => ({ active: null }),
  useSecondTicker: () => {},
  elapsedSecondsForSide: () => 0,
  elapsedSecondsBoth: () => 0,
  elapsedSecondsBottle: () => 0,
}));
vi.mock("@/hooks/useLastLogged", () => ({
  useLastLogged: () => ({ sleep: null, feeding: null, diaper: null, milestone: null }),
}));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({
    children: [{ id: "child-1", date_of_birth: "2026-06-01", is_premature: false, due_date: null }],
    activeChild: { id: "child-1" },
  }),
}));
vi.mock("@/hooks/useSleepPlan", () => ({ useSleepPlan: () => ({ data: h.plan }) }));
vi.mock("@/hooks/useTrackingSchedule", () => ({ useTrackingSchedule: () => ({ nightStartMin: 1170 }) }));
vi.mock("@/hooks/useSleepCoach", () => ({ sleepAgeMonths: () => 6 }));
vi.mock("@/lib/sleepTodo", () => ({ defaultSleepTypeAt: h.sleepType }));

function DiapersStub() {
  const state = useLocation().state as { editLogId?: string } | null;
  return <p>diapers page {state?.editLogId ?? ""}</p>;
}

const prefs = { homeQuickTiles: ["food", "sleep", "diaper", "milestone"] } as unknown as Preferences;

function renderGrid() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<QuickNavGrid childId="child-1" prefs={prefs} />} />
        <Route path="/dashboard/diapers" element={<DiapersStub />} />
        <Route path="/dashboard/sleep" element={<p>sleep page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  h.role = { role: "owner", isResolved: true, caregiverCoach: false };
  h.diaperMutate.mockReset();
  h.start.mockReset().mockResolvedValue({});
  h.stop.mockReset().mockResolvedValue(12);
  h.active = null;
  h.isStale = false;
  h.hookOptions = [];
  h.sleepType.mockReset().mockReturnValue("nap");
});

describe("QuickNavGrid quick actions", () => {
  it.each([
    ["Log wet diaper", "wet"],
    ["Log dirty diaper", "dirty"],
    ["Log wet and dirty diaper", "both"],
  ])("'%s' logs %s without leaving Home", (name, type) => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name }));
    expect(h.diaperMutate).toHaveBeenCalledWith(type);
    expect(screen.queryByText(/diapers page/)).toBeNull();
  });

  it("keeps action buttons out of the tile links", () => {
    renderGrid();
    for (const link of screen.getAllByRole("link")) {
      expect(link.querySelector("button")).toBeNull();
    }
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("still navigates when the tile body is tapped", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("link", { name: /Diaper/ }));
    expect(screen.getByText(/diapers page/)).toBeInTheDocument();
  });

  it("sends 'Add color' to the Diapers page with the new row's id", () => {
    renderGrid();
    const { onAddColor } = h.hookOptions[0] as { onAddColor: (row: { id: string }) => void };
    act(() => onAddColor({ id: "row-9" }));
    expect(screen.getByText("diapers page row-9")).toBeInTheDocument();
  });

  it("starts a sleep with the shared nap/night rule", async () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "Start sleep timer" }));
    await waitFor(() => expect(h.start).toHaveBeenCalledWith({ sleep_type: "nap" }));
    expect(screen.queryByText("sleep page")).toBeNull();
  });

  it("passes the plan, corrected age and night start to the nap/night rule", async () => {
    h.sleepType.mockReturnValue("night");
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "Start sleep timer" }));
    await waitFor(() => expect(h.start).toHaveBeenCalledWith({ sleep_type: "night" }));
    expect(h.sleepType).toHaveBeenCalledWith(expect.any(Date), h.plan, 6, 1170);
  });

  it("stops a running sleep and shows its elapsed time", async () => {
    h.active = { id: "s1", sleep_type: "nap", paused_at: null };
    renderGrid();
    expect(screen.getByText("12m")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop sleep timer" }));
    await waitFor(() => expect(h.stop).toHaveBeenCalled());
  });

  it("hides quick actions from viewers", () => {
    h.role = { role: "viewer", isResolved: true, caregiverCoach: false };
    renderGrid();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("hides quick actions until the role has resolved", () => {
    h.role = { role: "owner", isResolved: false, caregiverCoach: false };
    renderGrid();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps quick actions when a settled role's background refetch fails", () => {
    const view = renderGrid();
    h.role = { role: "owner", isResolved: false, caregiverCoach: false };
    view.rerender(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<QuickNavGrid childId="child-1" prefs={prefs} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Log wet diaper" })).toBeInTheDocument();
  });

  it("shows quick actions to co-parents", () => {
    h.role = { role: "coparent", isResolved: true, caregiverCoach: false };
    renderGrid();
    expect(screen.getByRole("button", { name: "Log wet diaper" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start sleep timer" })).toBeInTheDocument();
  });

  it("sends a forgotten (stale) timer to the Sleep page instead of stopping it", () => {
    h.active = { id: "s1", sleep_type: "night", paused_at: null };
    h.isStale = true;
    renderGrid();
    expect(screen.queryByRole("button", { name: "Stop sleep timer" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review the long-running sleep timer" }));
    expect(h.stop).not.toHaveBeenCalled();
    expect(screen.getByText("sleep page")).toBeInTheDocument();
  });

  it("offers no quick actions before a child is loaded", () => {
    h.role = { role: "owner", isResolved: false, caregiverCoach: false };
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <QuickNavGrid childId={undefined} prefs={prefs} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
