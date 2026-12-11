import { useId, useState } from "react";
import { format, isSameDay, isToday } from "date-fns";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileDateTimePicker } from "@/components/MobileDateTimePicker";
import { formatDurationShort, formatOverlapRange } from "@/lib/sessionAnchor";
import { cn } from "@/lib/utils";

interface TimeRangeFieldProps {
  startAt: Date;
  onStartChange: (startAt: Date) => void;
  /** Omit (or pass null) for a start-only entry. */
  endAt?: Date | null;
  /** Without it the row has no "Ended" picker. */
  onEndChange?: (endAt: Date) => void;
  startLabel?: string;
  endLabel?: string;
  defaultExpanded?: boolean;
  /** Locks the row to its summary and shows this in place of Edit, naming where the times can be changed. */
  readOnlyHint?: string;
  className?: string;
}

function dayPart(d: Date): string {
  return isToday(d) ? "Today" : format(d, "EEE, MMM d");
}

function timeRangeSummary(startAt: Date, endAt: Date | null | undefined): string {
  const durationMin = endAt ? Math.round((endAt.getTime() - startAt.getTime()) / 60_000) : 0;
  // An end before the start is the form's error to explain, but the row still
  // shows both times so the parent can see which one is off.
  if (endAt && durationMin < 0) return `${dayPart(startAt)} · ${formatOverlapRange(startAt, endAt)}`;
  if (!endAt || durationMin === 0) {
    return isToday(startAt)
      ? `Started ${format(startAt, "h:mm a")}`
      : `Started ${format(startAt, "EEE, MMM d")}, ${format(startAt, "h:mm a")}`;
  }
  // An end on another calendar day never renders as a bare time — "6:20 AM"
  // alone reads as this morning.
  const range = isSameDay(startAt, endAt)
    ? formatOverlapRange(startAt, endAt)
    : `${format(startAt, "h:mm a")} to ${format(endAt, "EEE h:mm a")}`;
  return `${dayPart(startAt)} · ${range} · ${formatDurationShort(durationMin)}`;
}

export function TimeRangeField({
  startAt,
  onStartChange,
  endAt,
  onEndChange,
  startLabel = "Started",
  endLabel = "Ended",
  defaultExpanded = false,
  readOnlyHint,
  className,
}: TimeRangeFieldProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = useId();
  const showEnd = !!onEndChange && !!endAt;
  // Hidden, not collapsed: a lock can last a single render (a session the form
  // declines), and collapsing would close the row the parent was typing in.
  const showPickers = expanded && !readOnlyHint;

  return (
    <div className={cn("space-y-3", className)} data-testid="time-range-field">
      <div className={cn("flex min-h-[48px] items-center gap-2 rounded-xl bg-muted/60 pl-4", readOnlyHint ? "pr-4" : "pr-1")}>
        <p className="min-w-0 flex-1 text-left text-sm font-semibold text-foreground" data-testid="time-range-summary">
          {timeRangeSummary(startAt, showEnd ? endAt : null)}
        </p>
        {readOnlyHint ? (
          <p className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground" data-testid="time-range-readonly-hint">
            {readOnlyHint}
          </p>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="touch-target shrink-0 gap-1.5 text-sm font-semibold"
            aria-expanded={expanded}
            aria-controls={expanded ? panelId : undefined}
            data-testid="time-range-toggle"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Check aria-hidden className="h-4 w-4" /> : <Pencil aria-hidden className="h-4 w-4" />}
            {expanded ? (
              "Done"
            ) : (
              <>
                Edit<span className="sr-only"> times</span>
              </>
            )}
          </Button>
        )}
      </div>
      {showPickers && (
        <div id={panelId} className="space-y-4">
          <MobileDateTimePicker value={startAt} onChange={onStartChange} maxDate={new Date()} label={startLabel} />
          {showEnd && (
            <MobileDateTimePicker
              value={endAt}
              onChange={onEndChange}
              minDate={startAt}
              maxDate={new Date()}
              label={endLabel}
            />
          )}
        </div>
      )}
    </div>
  );
}
