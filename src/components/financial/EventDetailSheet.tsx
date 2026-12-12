import { useState } from "react";
import { Lock, Pencil, RotateCcw, Send, Trash2 } from "lucide-react";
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
import { GiftRow } from "@/components/financial/GiftLog";
import { GoalRing } from "@/components/financial/GiftEvents";
import type { useGiftEvents } from "@/hooks/useGiftEvents";
import { getAccountOption } from "@/lib/accountOptions";
import { formatCents, OCCASION_LABELS, type Gift } from "@/lib/gifts";
import {
  eventAccountKey,
  eventOccasion,
  eventProgress,
  formatEventDay,
  isEventOpen,
  progressLine,
  type GiftEvent,
} from "@/lib/giftEvents";

interface EventDetailSheetProps {
  event: GiftEvent | null;
  onOpenChange: (open: boolean) => void;
  gifts: readonly Gift[];
  api: ReturnType<typeof useGiftEvents>;
  today: string;
  /** False after Flare+ lapses: the event stays readable and can be deleted. */
  canEdit: boolean;
  /** Present when the event can be shared (page on, Flare+). */
  onShare?: (event: GiftEvent) => void;
  onEdit: (event: GiftEvent) => void;
  onOpenGift: (gift: Gift) => void;
}

function statusLine(event: GiftEvent, open: boolean): string {
  if (!open) return "Ended. Family can still give on your gift page.";
  const closes = formatEventDay(event.closes_on);
  return closes ? `Open until ${closes}` : "Open until you close it";
}

export function EventDetailSheet({
  event,
  onOpenChange,
  gifts,
  api,
  today,
  canEdit,
  onShare,
  onEdit,
  onOpenGift,
}: EventDetailSheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!event) return null;

  const open = isEventOpen(event, today);
  const progress = eventProgress(event, gifts);
  const eventGifts = gifts.filter((g) => g.event_id === event.id);
  const account = eventAccountKey(event);
  const busy = api.close.isPending || api.reopen.isPending || api.remove.isPending;

  return (
    <Sheet open={!!event} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">{event.name}</SheetTitle>
          <SheetDescription>
            {[OCCASION_LABELS[eventOccasion(event)], formatEventDay(event.event_date)].filter(Boolean).join(" · ")}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-5">
          <div className="flex items-center gap-4">
            {progress.pct != null && <GoalRing pct={progress.pct} size="lg" />}
            <div className="min-w-0 space-y-0.5">
              <p className="text-base font-bold tabular-nums">{progressLine(progress)}</p>
              {progress.goalCents != null && (
                <p className="text-xs text-muted-foreground">
                  {progress.count} {progress.count === 1 ? "gift" : "gifts"} ·{" "}
                  {event.show_progress ? "Family sees this progress" : "Only you and your co-parent see this"}
                </p>
              )}
              {progress.pendingCents > 0 && (
                <p className="text-xs font-semibold text-foreground">
                  <span className="inline-block w-2 h-2 mr-1 rounded-full bg-accent" aria-hidden />
                  {formatCents(progress.pendingCents)} waiting for you to confirm
                </p>
              )}
              <p className="text-xs text-muted-foreground">{statusLine(event, open)}</p>
              {account && <p className="text-xs text-muted-foreground">For: {getAccountOption(account).name}</p>}
            </div>
          </div>

          {open && onShare && (
            <Button className="w-full touch-target" onClick={() => onShare(event)}>
              <Send className="w-4 h-4 mr-2" /> Share this event
            </Button>
          )}

          <div>
            <h3 className="text-sm font-semibold">Gifts for this event</h3>
            {eventGifts.length > 0 ? (
              <ul className="divide-y divide-border" aria-label={`Gifts for ${event.name}`}>
                {eventGifts.map((g) => (
                  <GiftRow key={g.id} gift={g} onOpen={onOpenGift} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground py-2">
                Gifts family leaves from this event's link show up here.
              </p>
            )}
          </div>

          {canEdit && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="touch-target" onClick={() => onEdit(event)}>
                <Pencil className="w-4 h-4 mr-2" /> Edit
              </Button>
              {open ? (
                <Button variant="outline" className="touch-target" disabled={busy} onClick={() => api.close.mutate(event)}>
                  <Lock className="w-4 h-4 mr-2" /> Close event
                </Button>
              ) : (
                <Button variant="outline" className="touch-target" disabled={busy} onClick={() => api.reopen.mutate(event)}>
                  <RotateCcw className="w-4 h-4 mr-2" /> Reopen
                </Button>
              )}
            </div>
          )}
          {!canEdit && (
            <p className="text-xs text-muted-foreground">Changing events is part of Flare+. Your events and gifts are kept.</p>
          )}

          <Button
            variant="ghost"
            className="w-full touch-target text-destructive"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="w-4 h-4 mr-2" /> Delete event
          </Button>
        </div>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this event?</AlertDialogTitle>
              <AlertDialogDescription>
                Gifts stay in your log. Its link opens your gift page without the event. This can't be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => api.remove.mutate(event, { onSuccess: () => onOpenChange(false) })}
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
