import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useDeleteWithUndo } from "@/hooks/useDeleteWithUndo";
import { useSubmitOfflineLog } from "@/hooks/useOfflineSync";
import { getErrorMessage, rlsErrorToast } from "@/lib/handleRlsError";
import { QUEUED_TOAST_DESCRIPTION, newLogId } from "@/lib/offlineLogs";
import type { Tables } from "@/integrations/supabase/types";

export type DiaperLogRow = Tables<"diaper_logs">;
export type QuickDiaperType = "wet" | "dirty" | "both";

const TOAST_TITLES: Record<QuickDiaperType, string> = {
  wet: "Wet diaper logged! 💧",
  dirty: "Dirty diaper logged! 💩",
  both: "Wet + dirty logged! 💧💩",
};

interface UseDiaperQuickLogOptions {
  childId: string | undefined;
  /** Called by the toast's "Add color" action on a dirty or both log. Omit to hide the action. */
  onAddColor?: (row: DiaperLogRow) => void;
}

export function useDiaperQuickLog({ childId, onAddColor }: UseDiaperQuickLogOptions) {
  const { user } = useAuth();
  const submitLog = useSubmitOfflineLog();
  const deleteLog = useDeleteWithUndo<DiaperLogRow>({
    table: "diaper_logs",
    invalidateKeys: [["diaper-logs"], ["activity-feed"]],
  });

  return useMutation({
    // The diaper itself queues offline; this wrapper must not pause with it.
    networkMode: "always",
    mutationFn: async (type: QuickDiaperType) => {
      if (!childId || !user) throw new Error("Pick a child first, then try again.");
      // One tap can't know the stool's color or consistency, so leave them
      // empty rather than record a guess; "Add color" on the toast fills them in.
      const row = {
        id: newLogId(),
        color: null,
        consistency: null,
        notes: null,
        flag_for_attention: false,
        logged_at: new Date().toISOString(),
        child_id: childId,
        parent_id: user.id,
        diaper_type: type,
      };
      const result = await submitLog({ action: "insert", table: "diaper_logs", rowId: row.id, childId: row.child_id, row });
      // Columns the insert leaves to their defaults are filled in so the row
      // can go straight into an edit dialog / the undo delete.
      const inserted: DiaperLogRow = { ...row, source: "manual", created_at: row.logged_at };
      return { result, row: inserted };
    },
    onSuccess: ({ result, row }, type) => {
      const action =
        type === "wet" ? (
          <ToastAction altText="Undo logging this wet diaper" className="touch-target" onClick={() => deleteLog.mutate(row)}>
            Undo
          </ToastAction>
        ) : onAddColor ? (
          <ToastAction altText="Add color and consistency to this diaper" className="touch-target" onClick={() => onAddColor(row)}>
            Add color
          </ToastAction>
        ) : undefined;
      toast({
        title: TOAST_TITLES[type],
        ...(result === "queued" ? { description: QUEUED_TOAST_DESCRIPTION } : {}),
        ...(action ? { action } : {}),
      });
    },
    onError: (err) => {
      const rls = rlsErrorToast(err);
      toast({
        title: rls?.title ?? "Couldn't log diaper",
        description: rls?.description ?? getErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    },
  });
}
