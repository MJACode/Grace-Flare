type FeedAmountRow = {
  feeding_type: string;
  amount_oz: number | null;
  logged_at: string;
};

/** The amount of the most recent bottle with an amount, or null if there is none. */
export function lastBottleOz(logs: readonly FeedAmountRow[] | null | undefined): number | null {
  let latest: FeedAmountRow | null = null;
  for (const log of logs ?? []) {
    if (log.feeding_type !== "bottle" || !log.amount_oz || log.amount_oz <= 0) continue;
    if (!latest || new Date(log.logged_at).getTime() > new Date(latest.logged_at).getTime()) latest = log;
  }
  return latest?.amount_oz ?? null;
}
