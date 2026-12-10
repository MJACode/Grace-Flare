import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { toast } from "@/hooks/use-toast";
import { giftKeys } from "@/hooks/useGifts";
import { isRlsViewerDenied } from "@/lib/handleRlsError";
import type { AccountKey } from "@/lib/accountOptions";
import type { GiftOccasion } from "@/lib/gifts";
import { defaultClosesOn, reopenClosesOn, todayKey, type GiftEvent } from "@/lib/giftEvents";

export const giftEventKeys = {
  root: (childId: string | undefined) => ["gift-events", childId] as const,
};

export const GIFT_EVENT_COLUMNS =
  "id, child_id, parent_id, occasion, name, event_date, goal_cents, show_progress, account_key, closes_on, closed_at, created_at, updated_at";

export interface GiftEventInput {
  occasion: GiftOccasion;
  name: string;
  /** YYYY-MM-DD or null. */
  eventDate: string | null;
  goalCents: number | null;
  showProgress: boolean;
  accountKey: AccountKey | null;
}

// RLS blocks surface as 42501 on INSERT and as 0 rows on UPDATE/DELETE.
class NoRowsError extends Error {}

const PLUS_COPY = "Events are part of Flare+, for parents and co-parents. Your events and gifts are kept.";

export function describeGiftEventError(err: unknown): string {
  if (isRlsViewerDenied(err)) return PLUS_COPY;
  if (err instanceof NoRowsError) {
    return "This event may have been deleted on another device, or Flare+ is off for this family. Your gifts are kept.";
  }
  if ((err as { code?: string } | null)?.code === "23514") {
    return "Check the name, date and goal, then try again.";
  }
  return "Check your connection and try again.";
}

export function useGiftEvents(childId: string | undefined) {
  const queryClient = useQueryClient();
  const key = giftEventKeys.root(childId);

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<GiftEvent[]> => {
      const { data, error } = await supabase
        .from("gift_events")
        .select(GIFT_EVENT_COLUMNS)
        .eq("child_id", childId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!childId,
  });

  const events = useMemo(() => query.data ?? [], [query.data]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });

  const replaceInCache = (row: GiftEvent) =>
    queryClient.setQueryData<GiftEvent[]>(key, (old) => (old ?? []).map((e) => (e.id === row.id ? row : e)));

  const writeUpdate = async (id: string, patch: TablesUpdate<"gift_events">): Promise<GiftEvent> => {
    const { data, error } = await supabase.from("gift_events").update(patch).eq("id", id).select(GIFT_EVENT_COLUMNS);
    if (error) throw error;
    if (!data?.length) throw new NoRowsError();
    return data[0];
  };

  const failed = (title: string) => (err: unknown) => {
    toast({ title, description: describeGiftEventError(err), variant: "destructive" });
    return invalidate();
  };

  const create = useMutation({
    mutationFn: async (input: GiftEventInput): Promise<GiftEvent> => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase
        .from("gift_events")
        .insert({
          child_id: childId,
          occasion: input.occasion,
          name: input.name.trim(),
          event_date: input.eventDate,
          goal_cents: input.goalCents,
          show_progress: input.showProgress,
          account_key: input.accountKey,
          closes_on: defaultClosesOn(input.eventDate),
        })
        .select(GIFT_EVENT_COLUMNS);
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
      return data[0];
    },
    onSuccess: () => {
      toast({ title: "Event saved" });
      return invalidate();
    },
    onError: failed("That event wasn't saved"),
  });

  const update = useMutation({
    mutationFn: async ({ event, input }: { event: GiftEvent; input: GiftEventInput }) => {
      const patch: TablesUpdate<"gift_events"> = {
        occasion: input.occasion,
        name: input.name.trim(),
        event_date: input.eventDate,
        goal_cents: input.goalCents,
        show_progress: input.showProgress,
        account_key: input.accountKey,
      };
      // Only a new date moves the closing day, so a reopened event stays open.
      if (input.eventDate !== event.event_date) patch.closes_on = defaultClosesOn(input.eventDate);
      return writeUpdate(event.id, patch);
    },
    onSuccess: (row) => {
      toast({ title: "Event saved" });
      replaceInCache(row);
    },
    onError: failed("That event wasn't saved"),
  });

  const close = useMutation({
    mutationFn: (event: GiftEvent) => writeUpdate(event.id, { closed_at: new Date().toISOString() }),
    onSuccess: (row) => {
      toast({ title: "Event closed", description: "Family can still leave a gift on your gift page." });
      replaceInCache(row);
    },
    onError: failed("That event didn't close"),
  });

  const reopen = useMutation({
    mutationFn: (event: GiftEvent) =>
      writeUpdate(event.id, { closed_at: null, closes_on: reopenClosesOn(event.event_date, todayKey()) }),
    onSuccess: (row) => {
      toast({ title: "Event reopened" });
      replaceInCache(row);
    },
    onError: failed("That event didn't reopen"),
  });

  const remove = useMutation({
    mutationFn: async (event: Pick<GiftEvent, "id">) => {
      const { data, error } = await supabase.from("gift_events").delete().eq("id", event.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Event deleted", description: "Its gifts stay in your log." });
      // gifts.event_id goes null on delete (ON DELETE SET NULL).
      void queryClient.invalidateQueries({ queryKey: giftKeys.root(childId) });
      return invalidate();
    },
    onError: (err) => {
      toast({
        title: "That event wasn't deleted",
        description:
          err instanceof NoRowsError || isRlsViewerDenied(err)
            ? "It may already be deleted on another device. Only parents and co-parents can delete events."
            : "Check your connection and try again.",
        variant: "destructive",
      });
      return invalidate();
    },
  });

  return {
    events,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    create,
    update,
    close,
    reopen,
    remove,
  };
}
