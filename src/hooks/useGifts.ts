import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { toast } from "@/hooks/use-toast";
import { isRlsViewerDenied } from "@/lib/handleRlsError";
import { summarizeGifts, type Gift, type GiftOccasion } from "@/lib/gifts";
import { removeGiftVideo } from "@/lib/giftVideos";

export const giftKeys = {
  root: (childId: string | undefined) => ["gifts", childId] as const,
};

export interface ManualGiftInput {
  /** The child's owner (children.parent_id); RLS checks it matches. */
  ownerId: string;
  giverName: string;
  amountCents: number | null;
  occasion: GiftOccasion | null;
  message: string;
}

/**
 * What a parent may change (gifts_guard_write). giver_name and message only
 * on manual gifts: on page gifts they're the giver's own words.
 */
export type GiftPatch = Pick<
  TablesUpdate<"gifts">,
  "amount_cents" | "occasion" | "received" | "thanked" | "moved" | "giver_name" | "message"
>;

// Everything but submitter_hash, a 7-day rate-limit hash the app never needs.
// event_id is left out until the events UI (PR 7): this build can reach Vercel
// before the migration adds the column, and selecting it would 400 the log.
export const GIFT_COLUMNS =
  "id, child_id, parent_id, gift_page_id, source, giver_name, giver_email, amount_cents, occasion, message, video_path, video_status, viewed_at, received, thanked, moved, created_at, updated_at";

// RLS blocks surface as 42501 on INSERT and as 0 rows on UPDATE/DELETE.
class NoRowsError extends Error {}

export function describeGiftError(err: unknown): string {
  if (isRlsViewerDenied(err) || err instanceof NoRowsError) {
    return "Adding and changing gifts is part of Flare+, for parents and co-parents. Your gifts are kept.";
  }
  return "Check your connection and try again.";
}

export function useGifts(childId: string | undefined) {
  const queryClient = useQueryClient();
  const key = giftKeys.root(childId);

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Gift[]> => {
      const { data, error } = await supabase
        .from("gifts")
        .select(GIFT_COLUMNS)
        .eq("child_id", childId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!childId,
  });

  const gifts = useMemo(() => query.data ?? [], [query.data]);
  const summary = useMemo(() => summarizeGifts(gifts), [gifts]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });

  const replaceInCache = (row: Gift) =>
    queryClient.setQueryData<Gift[]>(key, (old) => (old ?? []).map((g) => (g.id === row.id ? row : g)));

  const addManual = useMutation({
    mutationFn: async (input: ManualGiftInput) => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase
        .from("gifts")
        .insert({
          child_id: childId,
          parent_id: input.ownerId,
          source: "manual",
          giver_name: input.giverName.trim(),
          amount_cents: input.amountCents,
          occasion: input.occasion,
          message: input.message.trim() || null,
          received: true,
        })
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Gift added" });
      return invalidate();
    },
    onError: (err) => toast({ title: "That gift wasn't added", description: describeGiftError(err), variant: "destructive" }),
  });

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: GiftPatch }) => {
      const { data, error } = await supabase.from("gifts").update(patch).eq("id", id).select(GIFT_COLUMNS);
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
      return data[0];
    },
    onSuccess: replaceInCache,
    onError: (err) => {
      toast({ title: "That didn't save", description: describeGiftError(err), variant: "destructive" });
      return invalidate();
    },
  });

  // Opening a gift clears "New". It needs Flare+ like any update, so a lapsed
  // parent keeps the badge; that's not worth an error toast.
  const markViewed = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("gifts")
        .update({ viewed_at: new Date().toISOString() })
        .eq("id", id)
        .is("viewed_at", null)
        .select(GIFT_COLUMNS);
      if (error) throw error;
      return data?.[0] ?? null;
    },
    onSuccess: (row) => {
      if (row) replaceInCache(row);
    },
    onError: (err) => console.warn("Could not mark gift viewed", err),
  });

  const remove = useMutation({
    mutationFn: async (gift: Pick<Gift, "id" | "video_path">) => {
      // Video first: once the row is gone nothing points at the object, and
      // storage.protect_delete means no SQL path can clean it up later.
      if (gift.video_path) await removeGiftVideo(gift.video_path);
      const { data, error } = await supabase.from("gifts").delete().eq("id", gift.id).select("id");
      if (error) throw error;
      if (!data?.length) throw new NoRowsError();
    },
    onSuccess: () => {
      toast({ title: "Gift deleted" });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      return invalidate();
    },
    onError: (err) => {
      toast({
        title: "That gift wasn't deleted",
        description: err instanceof NoRowsError || isRlsViewerDenied(err)
          ? "Only parents and co-parents can delete gifts."
          : "Check your connection and try again.",
        variant: "destructive",
      });
      return invalidate();
    },
  });

  return {
    gifts,
    summary,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    addManual,
    update,
    markViewed,
    remove,
  };
}
