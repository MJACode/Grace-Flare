import { useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Clock, Play, Square } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { QUICK_TILES, type QuickTile } from "@/lib/homeSections";
import type { Preferences } from "@/hooks/usePreferences";
import { useActiveSleep, useElapsedSeconds } from "@/hooks/useActiveSleep";
import {
  useActiveFeed,
  useSecondTicker,
  elapsedSecondsForSide,
  elapsedSecondsBoth,
  elapsedSecondsBottle,
} from "@/hooks/useActiveFeed";
import { useLastLogged } from "@/hooks/useLastLogged";
import { useCurrentRoleQuery } from "@/hooks/useCurrentRole";
import { useDiaperQuickLog, type QuickDiaperType } from "@/hooks/useDiaperQuickLog";
import { useChildren } from "@/hooks/useChildren";
import { useSleepPlan } from "@/hooks/useSleepPlan";
import { useTrackingSchedule } from "@/hooks/useTrackingSchedule";
import { sleepAgeMonths } from "@/hooks/useSleepCoach";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { defaultSleepTypeAt } from "@/lib/sleepTodo";
import { getErrorMessage, rlsErrorToast } from "@/lib/handleRlsError";
import type {
  LastFeeding,
  LastSleep,
  LastDiaper,
  LastMilestone,
} from "@/hooks/useLastLogged";
import { formatElapsed, formatAgo } from "@/lib/formatDuration";

// Total in-progress seconds for a running feed, mirroring ActiveSessionBanner.
function feedElapsedSeconds(feed: NonNullable<ReturnType<typeof useActiveFeed>["active"]>): number {
  if (feed.feeding_type === "breast") {
    return elapsedSecondsForSide(feed, "left") + elapsedSecondsForSide(feed, "right");
  }
  if (feed.feeding_type === "pump") {
    // "Both" pumps in parallel — the shared segment is counted in both sides,
    // so subtract it once to avoid double-counting.
    return (
      elapsedSecondsForSide(feed, "left") +
      elapsedSecondsForSide(feed, "right") -
      elapsedSecondsBoth(feed)
    );
  }
  return elapsedSecondsBottle(feed);
}

const DIAPER_ACTIONS: { type: QuickDiaperType; label: string; className: string }[] = [
  { type: "wet", label: "Wet", className: "bg-diapers/15 hover:bg-diapers/25 text-diapers" },
  { type: "dirty", label: "Dirty", className: "bg-diapers hover:bg-diapers/90 text-white" },
  { type: "both", label: "Both", className: "bg-diapers/40 hover:bg-diapers/50 text-diapers" },
];

function DiaperQuickActions({ childId }: { childId: string | undefined }) {
  const navigate = useNavigate();
  const quickLog = useDiaperQuickLog({
    childId,
    onAddColor: (row) => navigate("/dashboard/diapers", { state: { editLogId: row.id } }),
  });
  return (
    // Half a phone-width tile can't hold three 48px targets side by side
    // (they overlap at 320–390px), so Both takes its own row.
    <div className="grid grid-cols-2 gap-1.5">
      {DIAPER_ACTIONS.map((a) => (
        <Button
          key={a.type}
          type="button"
          size="sm"
          onClick={() => quickLog.mutate(a.type)}
          disabled={quickLog.isPending}
          aria-label={a.type === "both" ? "Log wet and dirty diaper" : `Log ${a.type} diaper`}
          className={cn("touch-target px-1 font-bold", a.type === "both" && "col-span-2", a.className)}
        >
          {a.label}
        </Button>
      ))}
    </div>
  );
}

type ActiveSleepApi = ReturnType<typeof useActiveSleep>;

function SleepQuickAction({ childId, sleep }: { childId: string | undefined; sleep: ActiveSleepApi }) {
  const { active, start, stop, isStale } = sleep;
  const navigate = useNavigate();
  const { children } = useChildren();
  const child = children.find((c) => c.id === childId);
  const { data: plan } = useSleepPlan(childId ?? null);
  const schedule = useTrackingSchedule(child);

  const handleStart = async () => {
    // Read at the tap, same rule as SleepTimer, so a tap past bedtime starts a night.
    const sleepType = defaultSleepTypeAt(
      new Date(),
      plan ?? null,
      child ? sleepAgeMonths(child) : 0,
      schedule.nightStartMin,
    );
    try {
      await start.mutateAsync({ sleep_type: sleepType });
      toast({ title: sleepType === "nap" ? "Nap timer running ☀️" : "Sleep timer running 🌙" });
    } catch (err) {
      const msg = getErrorMessage(err);
      const rls = rlsErrorToast(err);
      if (msg.includes("one_active_sleep_per_child")) {
        toast({ title: "Already tracking", description: "A sleep is already running on another device." });
      } else {
        toast({
          title: rls?.title ?? "Couldn't start sleep",
          description: rls?.description ?? (msg || "Please try again."),
          variant: "destructive",
        });
      }
    }
  };

  const handleStop = async () => {
    const type = active?.sleep_type;
    try {
      const minutes = await stop.mutateAsync();
      if (typeof minutes === "number") {
        toast({ title: type === "nap" ? "Nap logged! ☀️" : "Sleep logged! 🌙" });
      }
    } catch (err) {
      const rls = rlsErrorToast(err);
      toast({
        title: rls?.title ?? "Couldn't stop sleep",
        description: rls?.description ?? getErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    }
  };

  // A timer left running past 12h is probably forgotten: one tap here would
  // log the whole stretch, so send the parent to the Sleep page, where
  // SleepTimer asks "Still sleeping? Confirm or discard."
  if (active && isStale) {
    return (
      <Button
        type="button"
        size="sm"
        onClick={() => navigate("/dashboard/sleep")}
        aria-label="Review the long-running sleep timer"
        className="touch-target w-full bg-sleep/15 hover:bg-sleep/25 text-sleep font-bold"
      >
        Still sleeping?
      </Button>
    );
  }
  if (active) {
    return (
      <Button
        type="button"
        size="sm"
        onClick={handleStop}
        disabled={stop.isPending}
        aria-label="Stop sleep timer"
        className="touch-target w-full bg-sleep hover:bg-sleep/90 text-white font-bold"
      >
        <Square aria-hidden /> Stop
      </Button>
    );
  }
  return (
    <Button
      type="button"
      size="sm"
      onClick={handleStart}
      disabled={start.isPending || !childId}
      aria-label="Start sleep timer"
      className="touch-target w-full bg-sleep/15 hover:bg-sleep/25 text-sleep font-bold"
    >
      <Play aria-hidden /> Start
    </Button>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const DIAPER_LABELS: Record<string, string> = { both: "Mixed", wet: "Wet", dirty: "Dirty" };

type CardContent = {
  icon?: LucideIcon;
  primary: string;
  primaryClamp?: boolean;
  secondary?: string;
  live: boolean;
};

function sleepContent(activeSleep: ReturnType<typeof useActiveSleep>["active"], sleepElapsed: number, last: LastSleep | null): CardContent {
  if (activeSleep) {
    const paused = !!activeSleep.paused_at;
    return {
      icon: Clock,
      primary: formatElapsed(sleepElapsed),
      secondary: paused ? "Paused" : "In progress",
      live: !paused,
    };
  }
  if (last) {
    const duration = last.duration_minutes
      ? formatElapsed(last.duration_minutes * 60)
      : null;
    const type = last.sleep_type ?? "";
    const primary = duration
      ? `${duration}${type ? ` ${type}` : ""}`
      : "Last slept";
    return { primary, secondary: formatAgo(last.at), live: false };
  }
  return { primary: "Tap to log sleep", live: false };
}

function foodContent(activeFeed: ReturnType<typeof useActiveFeed>["active"], last: LastFeeding | null): CardContent {
  if (activeFeed) {
    const elapsed = feedElapsedSeconds(activeFeed);
    // Mirror FeedStrip's predicate exactly so the two surfaces never disagree.
    const paused = !activeFeed.active_side && elapsed > 0;
    return {
      icon: Clock,
      primary: formatElapsed(elapsed),
      secondary: paused ? "Paused" : "Feeding…",
      live: !paused,
    };
  }
  if (last) {
    const type = last.feeding_type ? capitalize(last.feeding_type) : "Fed";
    let primary = type;
    if (last.amount_oz != null) primary = `${type} · ${last.amount_oz} oz`;
    else if (last.duration_minutes != null) primary = `${type} · ${last.duration_minutes}m`;
    return { primary, secondary: formatAgo(last.at), live: false };
  }
  return { primary: "Tap to log a feed", live: false };
}

function diaperContent(last: LastDiaper | null): CardContent {
  if (last) {
    const type = last.diaper_type ?? "";
    const primary = DIAPER_LABELS[type] ?? (type ? capitalize(type) : "Changed");
    return { primary, secondary: formatAgo(last.at), live: false };
  }
  return { primary: "Tap to log a change", live: false };
}

function milestoneContent(last: LastMilestone | null): CardContent {
  if (last && last.name) {
    return { primary: last.name, primaryClamp: true, secondary: formatAgo(last.at), live: false };
  }
  return { primary: "Log a first milestone", live: false };
}

// prefs is Dashboard's usePreferences instance — hook instances don't sync
// state with each other, so a local instance here would go stale when the
// Customize sheet writes through Dashboard's.
export function QuickNavGrid({ childId, prefs }: { childId: string | undefined; prefs: Preferences }) {
  const sleep = useActiveSleep(childId);
  const activeSleep = sleep.active;
  const { active: activeFeed } = useActiveFeed(childId);
  const sleepElapsed = useElapsedSeconds(activeSleep);
  useSecondTicker(!!activeFeed && !!activeFeed.active_side);
  const last = useLastLogged(childId);
  const { role, isResolved } = useCurrentRoleQuery(childId);
  const hideFinance = isResolved && (role === "caregiver" || role === "viewer");
  // Viewers can't write logs (can_write_child), and the role defaults to owner
  // until the query settles, so wait for it before offering a write. Once it
  // has settled for this child, keep the actions through a failed background
  // refetch (the cached role stays) so an offline owner can still queue logs.
  const roleSettledFor = useRef<string | undefined>(undefined);
  if (isResolved) roleSettledFor.current = childId;
  const canLog = !!childId && (isResolved || roleSettledFor.current === childId) && role !== "viewer";

  const tiles = prefs.homeQuickTiles
    .map((id) => QUICK_TILES.find((t) => t.id === id))
    .filter((t): t is QuickTile => !!t && !(hideFinance && t.id === "financial"));

  const contentFor = (tile: QuickTile): CardContent => {
    switch (tile.id) {
      case "sleep":
        return sleepContent(activeSleep, sleepElapsed, last.sleep);
      case "food":
        return foodContent(activeFeed, last.feeding);
      case "diaper":
        return diaperContent(last.diaper);
      case "milestone":
        return milestoneContent(last.milestone);
      default:
        return { primary: tile.hint, live: false };
    }
  };

  if (tiles.length === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-3 p-3.5">
      {tiles.map((item) => {
        const content = contentFor(item);
        const HeadIcon = content.icon ?? item.icon;
        const action =
          !canLog ? null
          : item.id === "diaper" ? <DiaperQuickActions childId={childId} />
          : item.id === "sleep" ? <SleepQuickAction childId={childId} sleep={sleep} />
          : null;
        const link = (
          <Link
            key={item.id}
            to={item.path}
            className={cn(
              "flex flex-col items-start justify-start gap-2 p-4 rounded-2xl border-0 active:scale-[0.97] transition-transform touch-target",
              action ? "flex-1 pb-2" : item.tile,
            )}
          >
            <div className="flex items-center gap-2 w-full">
              <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", item.chip)}>
                <HeadIcon className="w-5 h-5" strokeWidth={2} />
              </div>
              <span className={cn("text-sm font-semibold", item.labelColor)}>{item.label}</span>
              {content.live && (
                <span className={cn("w-2 h-2 rounded-full animate-pulse ml-auto", item.dot)} aria-hidden />
              )}
            </div>
            <div className="w-full">
              <p className={cn("text-base font-semibold text-foreground tabular-nums", content.primaryClamp && "line-clamp-1")}>
                {content.primary}
              </p>
              {content.secondary && (
                <p className="text-xs text-muted-foreground">{content.secondary}</p>
              )}
            </div>
          </Link>
        );
        if (!action) return link;
        // The action sits beside the link, not inside it: a button nested in an
        // <a> is invalid HTML and its tap would also navigate.
        return (
          <div key={item.id} className={cn("flex flex-col rounded-2xl", item.tile)}>
            {link}
            <div className="px-2 pb-2">{action}</div>
          </div>
        );
      })}
    </div>
  );
}
