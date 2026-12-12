import { ChevronRight, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { OCCASION_ICONS } from "@/components/financial/occasionIcons";
import type { Gift } from "@/lib/gifts";
import { eventOccasion, eventProgress, formatEventDay, isEventOpen, progressLine, type GiftEvent } from "@/lib/giftEvents";

export function GoalRing({ pct, size = "sm" }: { pct: number; size?: "sm" | "lg" }) {
  const arc = "M18 2.0845a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831";
  return (
    <div
      role="img"
      aria-label={`${pct}% of the goal`}
      className={cn("relative shrink-0", size === "lg" ? "w-24 h-24" : "w-12 h-12")}
    >
      <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36" aria-hidden>
        <path d={arc} fill="none" stroke="hsl(var(--finance) / 0.2)" strokeWidth="3.5" />
        {pct > 0 && (
          <path
            d={arc}
            fill="none"
            stroke="hsl(var(--finance))"
            strokeWidth="3.5"
            strokeDasharray={`${pct}, 100`}
            strokeLinecap="round"
          />
        )}
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center font-bold text-foreground tabular-nums",
          size === "lg" ? "text-lg" : "text-xs",
        )}
      >
        {pct}%
      </span>
    </div>
  );
}

interface EventCardProps {
  event: GiftEvent;
  gifts: readonly Gift[];
  onOpen: (event: GiftEvent) => void;
  /** Absent when the event can't be shared (page off, event closed, or Flare+ off). */
  onShare?: (event: GiftEvent) => void;
}

export function EventCard({ event, gifts, onOpen, onShare }: EventCardProps) {
  const Icon = OCCASION_ICONS[eventOccasion(event)];
  const progress = eventProgress(event, gifts);
  const day = formatEventDay(event.event_date);
  return (
    <li className="rounded-2xl bg-card flex items-center gap-2 pl-3 pr-2">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="flex-1 min-w-0 flex items-center gap-3 py-3 text-left touch-target"
      >
        <div className="w-10 h-10 rounded-xl bg-finance/15 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-finance" aria-hidden />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{event.name}</p>
          {day && <p className="text-xs text-muted-foreground">{day}</p>}
          <p className="text-xs text-muted-foreground truncate">{progressLine(progress)}</p>
        </div>
        {progress.pct != null && <GoalRing pct={progress.pct} />}
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />
      </button>
      {onShare && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="touch-target shrink-0 text-primary"
          aria-label={`Share ${event.name}`}
          onClick={() => onShare(event)}
        >
          <Send className="w-4 h-4" />
        </Button>
      )}
    </li>
  );
}

interface EventsListProps {
  events: readonly GiftEvent[];
  gifts: readonly Gift[];
  today: string;
  tab: "active" | "past";
  onTabChange: (tab: "active" | "past") => void;
  onOpen: (event: GiftEvent) => void;
  /** Present when sharing is possible (page on and Flare+). */
  onShare?: (event: GiftEvent) => void;
  /** Present for Flare+ parents. */
  onNew?: () => void;
}

/** Events, Active and Past, on the Fund home (spec 003, decision 2026-12-10 #6). */
export function EventsList({ events, gifts, today, tab, onTabChange, onOpen, onShare, onNew }: EventsListProps) {
  const active = events.filter((e) => isEventOpen(e, today));
  const past = events.filter((e) => !isEventOpen(e, today));
  const shown = tab === "active" ? active : past;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display font-bold text-base">Events</h3>
        {onNew && (
          <Button variant="outline" size="sm" className="touch-target shrink-0" onClick={onNew}>
            <Plus className="w-4 h-4 mr-1" /> New event
          </Button>
        )}
      </div>

      {events.length > 0 && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Show events">
          {(
            [
              ["active", `Active (${active.length})`],
              ["past", `Past (${past.length})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => onTabChange(value)}
              className={cn(
                "touch-target rounded-lg text-sm font-semibold transition-colors",
                tab === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {shown.length > 0 ? (
        <ul className="space-y-2" aria-label={tab === "active" ? "Active events" : "Past events"}>
          {shown.map((e) => (
            <EventCard key={e.id} event={e} gifts={gifts} onOpen={onOpen} onShare={tab === "active" ? onShare : undefined} />
          ))}
        </ul>
      ) : (
        <Card className="border-0">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">
              {events.length === 0
                ? onNew
                  ? "Make an event for a birthday, holiday or shower. Share its link and see what family gives for it."
                  : "Events you made show up here."
                : tab === "active"
                  ? onNew
                    ? "Tap New event to plan the next one."
                    : "Active events show up here."
                  : "Events move here 30 days after their date, or when you close them."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
