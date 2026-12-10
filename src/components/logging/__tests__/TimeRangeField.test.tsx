import { render, screen, fireEvent } from "@testing-library/react";
import { TimeRangeField } from "@/components/logging/TimeRangeField";

const at = (h: number, m: number, day = new Date()) => {
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
};

// A Thursday well in the past, so it never reads as "Today".
const THU = new Date(2026, 10, 5);

const summary = () => screen.getByTestId("time-range-summary").textContent;
const toggle = () => screen.getByTestId("time-range-toggle");

describe("TimeRangeField", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(23, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("starts collapsed to one summary row with an Edit button", () => {
    render(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} endAt={at(21, 27)} onEndChange={vi.fn()} />);

    expect(summary()).toBe("Today · 9:12 to 9:27 PM · 15m");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Edit times" })).toBeInTheDocument();
    expect(screen.queryByText("Started")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("names the day when the start isn't today", () => {
    render(<TimeRangeField startAt={at(9, 12, THU)} onStartChange={vi.fn()} endAt={at(9, 40, THU)} onEndChange={vi.fn()} />);
    expect(summary()).toBe("Thu, Nov 5 · 9:12 to 9:40 AM · 28m");
  });

  it("never prints a bare end time on another day", () => {
    const next = new Date(2026, 10, 6);
    render(<TimeRangeField startAt={at(19, 30, THU)} onStartChange={vi.fn()} endAt={at(6, 15, next)} onEndChange={vi.fn()} />);
    expect(summary()).toBe("Thu, Nov 5 · 7:30 PM to Fri 6:15 AM · 10h 45m");
  });

  it("shows only the start when there is no end, or no length yet", () => {
    const { rerender } = render(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} />);
    expect(summary()).toBe("Started 9:12 PM");

    rerender(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} endAt={at(21, 12)} onEndChange={vi.fn()} />);
    expect(summary()).toBe("Started 9:12 PM");

    rerender(<TimeRangeField startAt={at(9, 12, THU)} onStartChange={vi.fn()} />);
    expect(summary()).toBe("Started Thu, Nov 5, 9:12 AM");
  });

  it("expands in place to the Started and Ended pickers, and Done collapses it", () => {
    render(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} endAt={at(21, 27)} onEndChange={vi.fn()} />);

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Started")).toBeInTheDocument();
    expect(screen.getByText("Ended")).toBeInTheDocument();
    // The summary stays put above the pickers and keeps tracking them.
    expect(summary()).toBe("Today · 9:12 to 9:27 PM · 15m");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("Started")).not.toBeInTheDocument();
  });

  it("has no Ended picker without an end handler", () => {
    render(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} endAt={at(21, 27)} defaultExpanded />);
    expect(screen.getByText("Started")).toBeInTheDocument();
    expect(screen.queryByText("Ended")).not.toBeInTheDocument();
    expect(summary()).toBe("Started 9:12 PM");
  });

  it("uses the caller's labels and hands picks to the matching handler", () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();
    render(
      <TimeRangeField
        startAt={at(21, 12)}
        onStartChange={onStart}
        endAt={at(21, 27)}
        onEndChange={onEnd}
        startLabel="Start Time"
        endLabel="End Time"
        defaultExpanded
      />,
    );
    expect(screen.getByText("Start Time")).toBeInTheDocument();
    expect(screen.getByText("End Time")).toBeInTheDocument();

    const [, endMinute] = screen.getAllByRole("spinbutton", { name: "Minute" });
    fireEvent.keyDown(endMinute, { key: "ArrowDown" });
    expect(onEnd).toHaveBeenCalledWith(at(21, 28));
    expect(onStart).not.toHaveBeenCalled();
  });

  it("read-only shows the summary and the hint, with no Edit button", () => {
    render(<TimeRangeField startAt={at(21, 12)} onStartChange={vi.fn()} readOnlyHint="Use Adjust times to change it" />);

    expect(summary()).toBe("Started 9:12 PM");
    expect(screen.getByText("Use Adjust times to change it")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("hides the pickers while read-only, so edits can't land", () => {
    const onStart = vi.fn();
    const { rerender } = render(<TimeRangeField startAt={at(21, 12)} onStartChange={onStart} />);
    fireEvent.click(toggle());
    expect(screen.getByText("Started")).toBeInTheDocument();

    rerender(<TimeRangeField startAt={at(21, 12)} onStartChange={onStart} readOnlyHint="Use Adjust times to change it" />);
    expect(screen.queryByText("Started")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();

    rerender(<TimeRangeField startAt={at(21, 12)} onStartChange={onStart} />);
    expect(toggle()).toBeInTheDocument();
  });
});
