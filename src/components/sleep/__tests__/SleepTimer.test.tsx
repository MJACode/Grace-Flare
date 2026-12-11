import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SleepTimer from "@/components/sleep/SleepTimer";
import { defaultSleepTypeAt } from "@/lib/sleepTodo";

const h = vi.hoisted(() => ({
  active: null as Record<string, unknown> | null,
  elapsed: 0,
  plan: null as { bedtime_earliest: string | null } | null | undefined,
  start: vi.fn(async () => {}),
  cancel: vi.fn(async () => {}),
}));

vi.mock("@/hooks/useActiveSleep", () => ({
  useActiveSleep: () => ({
    active: h.active,
    isStale: false,
    start: { mutateAsync: h.start, isPending: false },
    pause: { mutate: vi.fn(), isPending: false },
    resume: { mutate: vi.fn(), isPending: false },
    stop: { mutateAsync: vi.fn(), isPending: false },
    cancel: { mutateAsync: h.cancel, isPending: false },
  }),
  useElapsedSeconds: () => h.elapsed,
}));
// Born 2026-05-01: 7 months on the test date, so the 6-9mo bracket (19:00 bedtime).
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({
    children: [{ id: "c1", date_of_birth: "2026-05-01", is_premature: false, due_date: null }],
    activeChild: null,
  }),
}));
vi.mock("@/hooks/useSleepPlan", () => ({ useSleepPlan: () => ({ data: h.plan }) }));
vi.mock("@/hooks/useTrackingSchedule", () => ({ useTrackingSchedule: () => ({ nightStartMin: null }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/components/logging/PastSessionSheet", () => ({
  PastSessionSheet: ({ open, title, saveLabel }: { open: boolean; title: string; saveLabel: string }) =>
    open ? (
      <div data-testid="past-sheet">
        {title} / {saveLabel}
      </div>
    ) : null,
}));

const at = (hh: number, mm: number) => new Date(2026, 11, 11, hh, mm);

const renderTimer = () =>
  render(<SleepTimer childId="c1" onManualSubmit={vi.fn(async () => {})} />);

beforeEach(() => {
  h.active = null;
  h.elapsed = 0;
  h.plan = null;
  h.start.mockClear();
  h.cancel.mockClear();
});

describe("SleepTimer discard", () => {
  const running = () => {
    h.active = { id: "s1", sleep_type: "night", started_at: new Date().toISOString(), paused_at: null };
  };

  it("asks before discarding a sleep that has run a minute or more", async () => {
    running();
    h.elapsed = 2 * 3600 + 14 * 60 + 9;
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Discard/ }));

    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText("Discard this sleep?")).toBeInTheDocument();
    expect(
      within(confirm).getByText(/The timer has been running 2h 14m\. Discarding\s+removes it without saving\./),
    ).toBeInTheDocument();
    const keep = within(confirm).getByRole("button", { name: "Keep timing" });
    expect(keep).toHaveFocus();

    fireEvent.click(keep);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("discards once the parent confirms", async () => {
    running();
    h.elapsed = 90;
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Discard/ }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Discard" }));

    await waitFor(() => expect(h.cancel).toHaveBeenCalledTimes(1));
  });

  it("doesn't re-open a stale confirm when the next sleep starts", async () => {
    running();
    h.elapsed = 600;
    const { rerender } = renderTimer();
    const again = () => rerender(<SleepTimer childId="c1" onManualSubmit={vi.fn(async () => {})} />);

    fireEvent.click(screen.getByRole("button", { name: /Discard/ }));
    await screen.findByRole("alertdialog");

    // Stopped on another device while the confirm was up.
    h.active = null;
    h.elapsed = 0;
    again();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    h.active = { id: "s2", sleep_type: "nap", started_at: new Date().toISOString(), paused_at: null };
    again();

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("discards straight away under a minute", async () => {
    running();
    h.elapsed = 59;
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Discard/ }));

    await waitFor(() => expect(h.cancel).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("SleepTimer default sleep type", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const startButton = () => screen.getByRole("button", { name: /Start (Nap|Sleep)/ });

  it("uses the plan's bedtime, not a fixed 18:00 cutoff", () => {
    vi.setSystemTime(at(18, 15));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();

    expect(startButton()).toHaveTextContent("Start Nap");
  });

  it("flips to Night on the minute bedtime arrives while the screen is open", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 19, 29, 40));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();
    expect(startButton()).toHaveTextContent("Start Nap");

    act(() => {
      vi.advanceTimersByTime(19_000);
    });
    expect(startButton()).toHaveTextContent("Start Nap");

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(startButton()).toHaveTextContent("Start Sleep");
  });

  it("re-reads the default when the parent comes back to the app", () => {
    vi.setSystemTime(at(19, 0));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();
    expect(startButton()).toHaveTextContent("Start Nap");

    // A backgrounded tab's timers can stall; the clock jumps without a tick.
    vi.setSystemTime(at(21, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(startButton()).toHaveTextContent("Start Sleep");
  });

  it("re-reads the default when the plan loads", () => {
    vi.setSystemTime(at(19, 15));
    h.plan = undefined;
    const { rerender } = renderTimer();
    // Bracket bedtime is 19:00 until the saved plan arrives.
    expect(startButton()).toHaveTextContent("Start Sleep");

    h.plan = { bedtime_earliest: "19:30" };
    rerender(<SleepTimer childId="c1" onManualSubmit={vi.fn(async () => {})} />);

    expect(startButton()).toHaveTextContent("Start Nap");
  });

  it("keeps the parent's own pick as the clock moves", () => {
    vi.setSystemTime(at(19, 29));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Night/ }));
    expect(startButton()).toHaveTextContent("Start Sleep");
    fireEvent.click(screen.getByRole("button", { name: /^Nap$/ }));

    act(() => {
      vi.advanceTimersByTime(5 * 60_000);
    });

    expect(startButton()).toHaveTextContent("Start Nap");
  });

  it("holds the past-sleep sheet's type steady across bedtime", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 19, 29, 30));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();

    fireEvent.click(screen.getByRole("button", { name: /Log earlier nap/ }));
    expect(screen.getByTestId("past-sheet")).toHaveTextContent("Log earlier nap / Save nap");

    act(() => {
      vi.advanceTimersByTime(2 * 60_000);
    });

    expect(screen.getByTestId("past-sheet")).toHaveTextContent("Log earlier nap / Save nap");
  });

  it("starts the type the coach's Start button would pick at the same moment", async () => {
    vi.setSystemTime(at(19, 29));
    h.plan = { bedtime_earliest: "19:30" };
    renderTimer();
    // The tick that would have flipped the label is late: the tap still lands
    // after bedtime, so it starts a night, as the coach would.
    vi.setSystemTime(at(19, 30));

    fireEvent.click(startButton());

    await vi.waitFor(() => expect(h.start).toHaveBeenCalledTimes(1));
    expect(h.start).toHaveBeenCalledWith({ sleep_type: "night", startedMinutesAgo: 0 });
    expect(defaultSleepTypeAt(at(19, 30), h.plan, 7, null)).toBe("night");
  });
});
