import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "@/hooks/use-toast";
import { isRlsViewerDenied } from "@/lib/handleRlsError";
import { isAccountKey, type AccountKey } from "@/lib/accountOptions";
import {
  isFinderGoal,
  readLocalCitizenSsn,
  writeLocalCitizenSsn,
  type CitizenSsn,
  type FinderGoal,
} from "@/lib/accountFinder";

export type FinanceSponsor = Tables<"finance_account_sponsors">;

export interface FinderAnswers {
  goal: FinderGoal;
  familyContributes: boolean;
  /** null when saved by the older two-question finder. */
  controlOk: boolean | null;
  /** Kept on this device only; "not_sure" where this device has no answer. */
  citizenSsn: CitizenSsn;
}

export interface AccountDetails {
  planName: string | null;
  giftCode: string | null;
  contributionUrl: string | null;
}

export type AccountDetailsInput = { accountKey: AccountKey } & AccountDetails;

interface StatusRow {
  key: AccountKey;
  status: "opened" | "skipped";
  details: AccountDetails;
}

interface StatusData {
  rows: StatusRow[];
  /** True while the redesign migration hasn't reached this database yet. */
  legacySchema: boolean;
}

export const financeKeys = {
  root: (childId: string | undefined) => ["finance", childId] as const,
  finder: (childId: string | undefined) => ["finance", childId, "finder"] as const,
  statuses: (childId: string | undefined) => ["finance", childId, "status"] as const,
  sponsors: (childId: string | undefined) => ["finance", childId, "sponsors"] as const,
};

const NO_ACCESS_MESSAGE = "Baby Future Fund is shared with parents and co-parents only.";

// RLS blocks surface two ways: 42501 on INSERT, or 0 rows with no error on
// UPDATE/DELETE. Both mean the same thing to a parent.
class NoRowsError extends Error {}

// Vercel can ship this build before the migration job adds the new columns.
// Reads of them fall back to the old select on an undefined-column error
// (42703 from Postgres, PGRST204 from PostgREST's schema cache) rather than
// breaking the tab. Remove once 20261210120000 is live everywhere.
function isUndefinedColumn(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "42703" || code === "PGRST204";
}

function describeError(err: unknown): string {
  if (isRlsViewerDenied(err) || err instanceof NoRowsError) return NO_ACCESS_MESSAGE;
  return "Check your connection and try again.";
}

export function useFinanceAccounts(childId: string | undefined) {
  const queryClient = useQueryClient();

  const finderQuery = useQuery({
    queryKey: financeKeys.finder(childId),
    queryFn: async (): Promise<FinderAnswers | null> => {
      const full = await supabase
        .from("child_finance_finder")
        .select("goal, family_contributes, control_ok")
        .eq("child_id", childId!)
        .maybeSingle();
      if (full.error && !isUndefinedColumn(full.error)) throw full.error;
      if (!full.error) {
        const data = full.data;
        if (!data || !isFinderGoal(data.goal)) return null;
        return {
          goal: data.goal,
          familyContributes: data.family_contributes,
          controlOk: data.control_ok,
          citizenSsn: readLocalCitizenSsn(childId!),
        };
      }
      const { data, error } = await supabase
        .from("child_finance_finder")
        .select("goal, family_contributes")
        .eq("child_id", childId!)
        .maybeSingle();
      if (error) throw error;
      if (!data || !isFinderGoal(data.goal)) return null;
      return {
        goal: data.goal,
        familyContributes: data.family_contributes,
        controlOk: null,
        citizenSsn: readLocalCitizenSsn(childId!),
      };
    },
    enabled: !!childId,
  });

  const statusQuery = useQuery({
    queryKey: financeKeys.statuses(childId),
    queryFn: async (): Promise<StatusData> => {
      const full = await supabase
        .from("child_account_status")
        .select("account_key, status, plan_name, gift_code, contribution_url")
        .eq("child_id", childId!);
      if (full.error && !isUndefinedColumn(full.error)) throw full.error;
      if (!full.error) {
        const rows = (full.data ?? []).flatMap((r): StatusRow[] =>
          isAccountKey(r.account_key)
            ? [{
                key: r.account_key,
                status: r.status === "skipped" ? "skipped" : "opened",
                details: { planName: r.plan_name, giftCode: r.gift_code, contributionUrl: r.contribution_url },
              }]
            : [],
        );
        return { rows, legacySchema: false };
      }
      const { data, error } = await supabase
        .from("child_account_status")
        .select("account_key")
        .eq("child_id", childId!);
      if (error) throw error;
      const rows = (data ?? []).flatMap((r): StatusRow[] =>
        isAccountKey(r.account_key)
          ? [{ key: r.account_key, status: "opened", details: { planName: null, giftCode: null, contributionUrl: null } }]
          : [],
      );
      return { rows, legacySchema: true };
    },
    enabled: !!childId,
  });

  const sponsorQuery = useQuery({
    queryKey: financeKeys.sponsors(childId),
    queryFn: async (): Promise<FinanceSponsor[]> => {
      const { data, error } = await supabase
        .from("finance_account_sponsors")
        .select("*")
        .eq("is_active", true);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!childId,
    staleTime: 10 * 60_000,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: financeKeys.root(childId) });

  const saveFinder = useMutation({
    mutationFn: async (answers: FinderAnswers) => {
      if (!childId) throw new Error("No child selected");
      writeLocalCitizenSsn(childId, answers.citizenSsn);
      const base = { child_id: childId, goal: answers.goal, family_contributes: answers.familyContributes };
      let { data, error } = await supabase
        .from("child_finance_finder")
        .upsert({ ...base, control_ok: answers.controlOk }, { onConflict: "child_id" })
        .select("child_id");
      if (error && isUndefinedColumn(error)) {
        ({ data, error } = await supabase
          .from("child_finance_finder")
          .upsert(base, { onConflict: "child_id" })
          .select("child_id"));
      }
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: invalidate,
    onError: (err) => {
      toast({
        title: "Your answers weren't saved",
        description: `Your results are still below. ${describeError(err)} Tap Change answers to save them again.`,
        variant: "destructive",
      });
    },
  });

  const saveError = (err: unknown) => {
    toast({ title: "That didn't save", description: describeError(err), variant: "destructive" });
  };

  const setStatus = async (accountKey: AccountKey, status: "opened" | "skipped") => {
    if (!childId) throw new Error("No child selected");
    // Details belong to an opened account; switching state starts clean.
    const { data, error } = await supabase
      .from("child_account_status")
      .upsert(
        {
          child_id: childId,
          account_key: accountKey,
          status,
          opened_at: new Date().toISOString(),
          plan_name: null,
          gift_code: null,
          contribution_url: null,
        },
        { onConflict: "child_id,account_key" },
      )
      .select("account_key");
    if (error) throw error;
    if (!data?.length) throw new NoRowsError();
  };

  const markOpened = useMutation({
    mutationFn: async (accountKey: AccountKey) => {
      if (!statusQuery.data?.legacySchema) return setStatus(accountKey, "opened");
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase
        .from("child_account_status")
        .upsert({ child_id: childId, account_key: accountKey }, { onConflict: "child_id,account_key" })
        .select("account_key");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Marked as opened" });
      return invalidate();
    },
    onError: saveError,
  });

  const markSkipped = useMutation({
    mutationFn: (accountKey: AccountKey) => setStatus(accountKey, "skipped"),
    onSuccess: () => {
      toast({ title: "Moved to Not for us", description: "Tap Bring back any time." });
      return invalidate();
    },
    onError: saveError,
  });

  const restore = useMutation({
    mutationFn: async (accountKey: AccountKey) => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase
        .from("child_account_status")
        .delete()
        .eq("child_id", childId)
        .eq("account_key", accountKey)
        .select("account_key");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Moved back to To look into" });
      return invalidate();
    },
    onError: saveError,
  });

  const saveDetails = useMutation({
    mutationFn: async ({ accountKey, planName, giftCode, contributionUrl }: AccountDetailsInput) => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase
        .from("child_account_status")
        .update({ plan_name: planName, gift_code: giftCode, contribution_url: contributionUrl })
        .eq("child_id", childId)
        .eq("account_key", accountKey)
        .eq("status", "opened")
        .select("account_key");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Saved for family" });
      return invalidate();
    },
    onError: (err) => {
      // 0 rows here usually means the account was undone or moved to Not for
      // us on another device, not an access problem.
      if (err instanceof NoRowsError) {
        toast({
          title: "Details weren't saved",
          description: "This account changed on another device. Refresh and try again.",
          variant: "destructive",
        });
        return invalidate();
      }
      saveError(err);
    },
  });

  const { opened, skipped, details } = useMemo(() => {
    const opened = new Set<AccountKey>();
    const skipped = new Set<AccountKey>();
    const details = new Map<AccountKey, AccountDetails>();
    for (const row of statusQuery.data?.rows ?? []) {
      if (row.status === "skipped") {
        skipped.add(row.key);
      } else {
        opened.add(row.key);
        details.set(row.key, row.details);
      }
    }
    return { opened, skipped, details };
  }, [statusQuery.data]);

  const sponsors = useMemo(() => {
    const byKey = new Map<AccountKey, FinanceSponsor>();
    for (const s of sponsorQuery.data ?? []) {
      if (isAccountKey(s.account_key) && s.cta_url.startsWith("https://")) byKey.set(s.account_key, s);
    }
    return byKey;
  }, [sponsorQuery.data]);

  return {
    finder: finderQuery.data ?? null,
    finderLoading: finderQuery.isLoading,
    opened,
    skipped,
    details,
    statusesReady: statusQuery.isSuccess,
    /** False until the redesign migration is live: hide "Not for us" and saved details. */
    redesignReady: statusQuery.data ? !statusQuery.data.legacySchema : false,
    sponsors,
    // A failed sponsor fetch falls back to the neutral "How to open" link.
    sponsorsSettled: !sponsorQuery.isLoading,
    saveFinder,
    markOpened,
    markSkipped,
    restore,
    saveDetails,
  };
}
