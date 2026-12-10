import { useState } from "react";
import { format } from "date-fns";
import { Pencil, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { GiftVideoPlayer } from "@/components/financial/GiftVideoPlayer";
import type { useGifts } from "@/hooks/useGifts";
import { deleteGiftDescription, formatCents, isOccasion, OCCASION_LABELS, videoState, type Gift } from "@/lib/gifts";

type GiftsApi = ReturnType<typeof useGifts>;

interface GiftDetailSheetProps {
  gift: Gift | null;
  onOpenChange: (open: boolean) => void;
  api: GiftsApi;
  /** False when the owner's Flare+ has lapsed: the gift stays readable but can't change. */
  canEdit: boolean;
  onEdit: (gift: Gift) => void;
}

const STATUS_FIELDS = [
  { key: "received", label: "Received", hint: "The money arrived" },
  { key: "thanked", label: "Thanked", hint: "You've said thank you" },
  { key: "moved", label: "Moved", hint: "It's in your child's account" },
] as const;

export function GiftDetailSheet({ gift, onOpenChange, api, canEdit, onEdit }: GiftDetailSheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!gift) return null;

  const video = videoState(gift);
  const occasion = isOccasion(gift.occasion) ? OCCASION_LABELS[gift.occasion] : null;

  return (
    <Sheet open={!!gift} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">From {gift.giver_name}</SheetTitle>
          <SheetDescription>
            {[
              gift.amount_cents != null ? formatCents(gift.amount_cents) : null,
              occasion,
              format(new Date(gift.created_at), "MMM d, yyyy"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-5">
          {gift.message && (
            <blockquote className="rounded-2xl bg-muted p-4 text-sm whitespace-pre-wrap break-words">{gift.message}</blockquote>
          )}

          {video === "ready" && gift.video_path && (
            <GiftVideoPlayer path={gift.video_path} giverName={gift.giver_name} />
          )}
          {video === "uploading" && (
            <p className="text-sm text-muted-foreground">{gift.giver_name}'s video is still uploading. Check back soon.</p>
          )}
          {video === "failed" && (
            <p className="text-sm text-muted-foreground">
              {gift.giver_name}'s video didn't finish uploading, so there's no video to show. Their message is above.
            </p>
          )}

          {gift.source === "page" && gift.giver_email && (
            <p className="text-xs text-muted-foreground break-all">Email: {gift.giver_email}</p>
          )}

          <fieldset className="space-y-1" disabled={!canEdit || api.update.isPending}>
            <legend className="text-sm font-semibold mb-1">Track it</legend>
            {STATUS_FIELDS.map(({ key, label, hint }) => (
              <div key={key} className="flex items-center gap-3 touch-target">
                <Checkbox
                  id={`gift-${key}`}
                  checked={gift[key]}
                  onCheckedChange={(v) => api.update.mutate({ id: gift.id, patch: { [key]: v === true } })}
                />
                <Label htmlFor={`gift-${key}`} className="text-sm">
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted-foreground font-normal"> · {hint}</span>
                </Label>
              </div>
            ))}
            {!canEdit && (
              <p className="text-xs text-muted-foreground">Changing gifts is part of Flare+. Your gifts are kept.</p>
            )}
          </fieldset>

          {canEdit && (
            <Button variant="outline" className="w-full touch-target" onClick={() => onEdit(gift)}>
              <Pencil className="w-4 h-4 mr-2" /> Edit gift
            </Button>
          )}

          <Button
            variant="ghost"
            className="w-full touch-target text-destructive"
            onClick={() => setConfirmDelete(true)}
            disabled={api.remove.isPending}
          >
            <Trash2 className="w-4 h-4 mr-2" /> Delete gift
          </Button>
        </div>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this gift?</AlertDialogTitle>
              <AlertDialogDescription>{deleteGiftDescription(gift)}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => api.remove.mutate(gift, { onSuccess: () => onOpenChange(false) })}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
