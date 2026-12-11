import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import {
  isNightModeActive,
  resolveNightWindow,
  type NightModePreference,
} from "@/lib/nightMode";
import { resolveTrackingSchedule, type TrackingScheduleSource } from "@/lib/trackingDay";

const MINUTE_MS = 60_000;

type CachedChild = TrackingScheduleSource & { id: string };

function readActiveChildId(): string | null {
  try {
    return localStorage.getItem("active-child-id");
  } catch {
    return null;
  }
}

/** Whether the night palette should be on right now for this preference. */
export function useNightModeActive(pref: NightModePreference): boolean {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (pref !== "auto") return;
    const tick = () => setNow(new Date());
    tick();
    const interval = window.setInterval(tick, MINUTE_MS);
    // Timers are throttled or frozen while the app is backgrounded; a parent
    // reopening it at 3am should get the night palette on the first frame.
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pref]);

  // Peek at the ["children"] cache the dashboard keeps warm rather than
  // subscribing from the app root: an observer here would refetch on every
  // route (including /invite, which drops that query on purpose) even with
  // night mode off. A cold cache falls back to the default 20:00–06:00 window.
  // The child selection is re-read each tick because it is per-instance state
  // in useChildren that this root hook never sees change.
  const nightWindow = useMemo(() => {
    if (pref !== "auto") return null;
    const children = queryClient.getQueryData<CachedChild[]>(["children"]) ?? [];
    const id = readActiveChildId();
    const child = children.find((c) => c.id === id) ?? children[0] ?? null;
    return resolveNightWindow(resolveTrackingSchedule(child));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` re-reads the cache and stored selection
  }, [pref, queryClient, now]);

  return nightWindow ? isNightModeActive(pref, now, nightWindow) : pref === "on";
}
