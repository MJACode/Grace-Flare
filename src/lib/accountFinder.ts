import { ACCOUNT_KEYS, type AccountKey } from "@/lib/accountOptions";

// Trump Account $1,000 Treasury deposit window, inclusive, compared as ISO
// calendar-date strings so a birthday never shifts across a timezone.
// KEEP IN SYNC with supabase/functions/check-notifications/index.ts
export const TRUMP_BIRTH_START = "2025-01-01";
export const TRUMP_BIRTH_END = "2028-12-31";

export const FINDER_GOALS = ["education", "anything", "not_sure"] as const;
export type FinderGoal = (typeof FINDER_GOALS)[number];

export const CITIZEN_SSN_ANSWERS = ["yes", "no", "not_sure"] as const;
export type CitizenSsn = (typeof CITIZEN_SSN_ANSWERS)[number];

export function isFinderGoal(value: string): value is FinderGoal {
  return (FINDER_GOALS as readonly string[]).includes(value);
}

export function isCitizenSsn(value: unknown): value is CitizenSsn {
  return typeof value === "string" && (CITIZEN_SSN_ANSWERS as readonly string[]).includes(value);
}

// The citizenship answer never leaves the device (data minimization), so a
// co-parent's phone or a reinstall reads "not_sure".
const citizenSsnKey = (childId: string) => `gf.finder.citizenSsn.${childId}`;

export function readLocalCitizenSsn(childId: string): CitizenSsn {
  try {
    const value = localStorage.getItem(citizenSsnKey(childId));
    return isCitizenSsn(value) ? value : "not_sure";
  } catch {
    // Storage unavailable (private mode): rank as if unanswered.
    return "not_sure";
  }
}

export function writeLocalCitizenSsn(childId: string, value: CitizenSsn): void {
  try {
    localStorage.setItem(citizenSsnKey(childId), value);
  } catch {
    // Storage unavailable: this session still ranks from the in-memory answer.
  }
}

/** Removes every child's citizenship answer from this device (sign-out, account deletion). */
export function clearLocalCitizenSsn(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("gf.finder.citizenSsn.")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Storage unavailable: nothing was saved.
  }
}

/** How many of the top "to look into" accounts get the full recommendation block. */
export const MAX_RECOMMENDATIONS = 2;

export function isTrumpEligible(dateIso: string | null | undefined): boolean {
  if (!dateIso) return false;
  const day = dateIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day >= TRUMP_BIRTH_START && day <= TRUMP_BIRTH_END;
}

export function eligibilityDate(child: {
  is_expected?: boolean | null;
  due_date?: string | null;
  date_of_birth: string;
}): string {
  return child.is_expected && child.due_date ? child.due_date : child.date_of_birth;
}

export interface RankInput {
  eligibilityDate: string | null;
  goal: FinderGoal;
  /** null = answered by the older finder; treated as "not sure". */
  controlOk: boolean | null;
  /** null is treated as "not sure". */
  citizenSsn: CitizenSsn | null;
  childName: string;
}

export interface RankedAccount {
  key: AccountKey;
  reason: string;
}

const BASE_ORDER: Record<FinderGoal, AccountKey[]> = {
  education: ["529", "esa", "hysa", "ugma_utma", "custodial_roth"],
  anything: ["ugma_utma", "529", "hysa", "esa", "custodial_roth"],
  not_sure: ["529", "hysa", "ugma_utma", "esa", "custodial_roth"],
};

function trumpReason(input: RankInput, eligible: boolean): string {
  if (!isTrumpEligible(input.eligibilityDate)) {
    return "No $1,000 deposit for this birth date, but family can still add to one.";
  }
  if (!eligible) return "Needs a Social Security number, so it's not one for now.";
  if (input.citizenSsn === "yes") return "May qualify for a $1,000 Treasury deposit.";
  return `May qualify for a $1,000 Treasury deposit if ${input.childName} is a U.S. citizen with a Social Security number.`;
}

function reasonFor(key: Exclude<AccountKey, "trump">, input: RankInput): string {
  const name = input.childName;
  const controlNo = input.controlOk === false;
  switch (key) {
    case "529":
      return input.goal === "education" || input.goal === "not_sure" || controlNo
        ? "Grows tax-free for school, and you stay in control."
        : "Grows tax-free if it's spent on school, and you stay in control.";
    case "ugma_utma":
      if (controlNo) return `${name} takes control at 18–21.`;
      return input.goal === "anything"
        ? `Money for anything, invested for ${name}. ${name} takes control at 18–21.`
        : `Works for more than school. ${name} takes control at 18–21.`;
    case "hysa":
      return "Simple, insured cash for gifts and costs in the next few years.";
    case "esa":
      return "Tax-free for school, with a $2,000-a-year limit.";
    case "custodial_roth":
      return controlNo
        ? `Only once ${name} earns money, and ${name} takes control at 18–21.`
        : `Only once ${name} earns money from a job.`;
  }
}

/**
 * Every account, best fit first, each with a one-line reason.
 * Takes no sponsor input by design (spec FR-008): which accounts we suggest,
 * and their order, must never depend on who pays for a link.
 */
export function rankAccounts(input: RankInput): RankedAccount[] {
  const order = [...BASE_ORDER[input.goal]];
  if (input.controlOk === false) {
    for (const key of ["ugma_utma", "custodial_roth"] as const) {
      order.splice(order.indexOf(key), 1);
      order.push(key);
    }
  }
  const trumpFits = isTrumpEligible(input.eligibilityDate) && input.citizenSsn !== "no";
  const ranked: RankedAccount[] = order.map((key) => ({ key, reason: reasonFor(key as Exclude<AccountKey, "trump">, input) }));
  const trump = { key: "trump" as const, reason: trumpReason(input, trumpFits) };
  return trumpFits ? [trump, ...ranked] : [...ranked, trump];
}

/** The list order before the finder is answered. */
export const DEFAULT_ORDER: readonly AccountKey[] = ACCOUNT_KEYS;
