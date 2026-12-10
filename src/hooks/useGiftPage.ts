import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "@/hooks/use-toast";
import { APP_URL } from "@/lib/appUrl";
import { parseWays, toWaysPayload, type GiftWay } from "@/lib/giftWays";

export type GiftPageRow = Tables<"gift_pages">;

export interface GiftPage extends Omit<GiftPageRow, "ways_to_give"> {
  ways: GiftWay[];
  url: string;
}

export interface GiftPageInput {
  displayName: string;
  note: string;
  ways: GiftWay[];
}

export const giftPageKeys = {
  root: (childId: string | undefined) => ["gift-page", childId] as const,
};

export function giftPageUrl(token: string): string {
  return `${APP_URL}/gift/${token}`;
}

function toGiftPage(row: GiftPageRow): GiftPage {
  const { ways_to_give, ...rest } = row;
  return { ...rest, ways: parseWays(ways_to_give), url: giftPageUrl(row.token) };
}

/** Plain-language reason for a failed gift-page write (Constitution VI). */
export function describeGiftPageError(err: unknown): string {
  const message = (err as { message?: string } | null)?.message ?? "";
  if (message.includes("gifting_not_allowed")) {
    return "Gift pages are part of Flare+, for parents and co-parents. Your page and gifts are kept.";
  }
  if (message.includes("invalid_ways_to_give")) return "One of the ways to give isn't valid. Check it and try again.";
  if (message.includes("gift_page_not_found")) return "This gift page no longer exists. Set it up again.";
  return "Check your connection and try again.";
}

export function useGiftPage(childId: string | undefined) {
  const queryClient = useQueryClient();
  const key = giftPageKeys.root(childId);

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<GiftPage | null> => {
      const { data, error } = await supabase.from("gift_pages").select("*").eq("child_id", childId!).maybeSingle();
      if (error) throw error;
      return data ? toGiftPage(data) : null;
    },
    enabled: !!childId,
  });

  // Every RPC returns the row it wrote, so the cache is set from the server's
  // answer rather than guessed.
  const setRow = (row: GiftPageRow | null) => {
    if (!row) throw new Error("gift_page_not_found");
    queryClient.setQueryData(key, toGiftPage(row));
  };

  const onError = (title: string) => (err: unknown) => {
    toast({ title, description: describeGiftPageError(err), variant: "destructive" });
  };

  const save = useMutation({
    mutationFn: async (input: GiftPageInput) => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase.rpc("upsert_gift_page", {
        p_child_id: childId,
        p_display_name: input.displayName.trim(),
        p_note: input.note.trim(),
        p_ways_to_give: toWaysPayload(input.ways) as unknown as GiftPageRow["ways_to_give"],
      });
      if (error) throw error;
      setRow(data);
    },
    onError: onError("Your gift page wasn't saved"),
  });

  const setActive = useMutation({
    mutationFn: async (active: boolean) => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase.rpc("set_gift_page_active", { p_child_id: childId, p_active: active });
      if (error) throw error;
      setRow(data);
      return active;
    },
    onSuccess: (active) => toast({ title: active ? "Your gift page is on" : "Your gift page is off" }),
    onError: onError("That didn't change"),
  });

  const rotate = useMutation({
    mutationFn: async () => {
      if (!childId) throw new Error("No child selected");
      const { data, error } = await supabase.rpc("rotate_gift_page_token", { p_child_id: childId });
      if (error) throw error;
      setRow(data);
    },
    onSuccess: () =>
      toast({ title: "New link ready", description: "The old link now shows the page as closed. Share the new one." }),
    onError: onError("Your link didn't change"),
  });

  return {
    page: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    save,
    setActive,
    rotate,
  };
}
