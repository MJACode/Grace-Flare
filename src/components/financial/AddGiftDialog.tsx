import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DollarInput } from "@/components/financial/DollarInput";
import { describedBy, focusField } from "@/components/financial/formErrors";
import type { GiftPatch, useGifts } from "@/hooks/useGifts";
import { isOccasion, OCCASION_LABELS, parseDollars, type Gift, type GiftOccasion } from "@/lib/gifts";
import { eventOccasion, type GiftEvent } from "@/lib/giftEvents";

interface AddGiftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: ReturnType<typeof useGifts>;
  ownerId: string;
  /** Present to edit an existing gift instead of adding one (FR-012). */
  gift?: Gift | null;
  /** The child's events, offered as an optional "Event" pick. Omit (or pass none) to hide it. */
  events?: readonly GiftEvent[];
}

const NONE = "none";

function centsToInput(cents: number | null): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/**
 * Add a gift that came another way (a check, cash, or a direct 529 deposit),
 * or edit one. On a gift from the gift page, the giver's name and message are
 * their own words and stay as sent; amount and occasion can still change.
 */
export function AddGiftDialog({ open, onOpenChange, api, ownerId, gift, events = [] }: AddGiftDialogProps) {
  const editing = !!gift;
  const giverWordsLocked = gift?.source === "page";
  const [giverName, setGiverName] = useState("");
  const [amount, setAmount] = useState("");
  const [occasion, setOccasion] = useState<string>(NONE);
  const [message, setMessage] = useState("");
  const [eventId, setEventId] = useState<string>(NONE);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGiverName(gift?.giver_name ?? "");
    setAmount(centsToInput(gift?.amount_cents ?? null));
    setOccasion(gift && isOccasion(gift.occasion) ? gift.occasion : NONE);
    setMessage(gift?.message ?? "");
    setEventId(gift?.event_id ?? NONE);
    setShowErrors(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the dialog opens
  }, [open]);

  const parsed = parseDollars(amount);
  const amountError = "error" in parsed ? parsed.error : null;
  const nameError = giverName.trim().length === 0 ? "Add who it's from." : null;
  const pending = api.addManual.isPending || api.update.isPending;

  const submit = () => {
    if (nameError || "error" in parsed) {
      setShowErrors(true);
      focusField(nameError ? "gift-from" : "gift-amount");
      return;
    }
    const occasionValue = occasion === NONE ? null : (occasion as GiftOccasion);
    const eventValue = eventId === NONE ? null : eventId;
    const done = { onSuccess: () => onOpenChange(false) };

    if (gift) {
      const patch: GiftPatch = { amount_cents: parsed.cents, occasion: occasionValue };
      if (eventValue !== (gift.event_id ?? null)) patch.event_id = eventValue;
      if (!giverWordsLocked) {
        patch.giver_name = giverName.trim();
        patch.message = message.trim() || null;
      }
      api.update.mutate({ id: gift.id, patch }, done);
      return;
    }
    api.addManual.mutate(
      { ownerId, giverName, amountCents: parsed.cents, occasion: occasionValue, message, eventId: eventValue },
      done,
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display">{editing ? "Edit gift" : "Add a gift"}</DialogTitle>
          <DialogDescription>
            {giverWordsLocked
              ? `${gift?.giver_name}'s name and message stay as they sent them.`
              : editing
                ? "Fix anything that's not right."
                : "For a check, cash, or money someone put in the account directly."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!giverWordsLocked && (
            <div className="space-y-1.5">
              <Label htmlFor="gift-from">From</Label>
              <Input
                id="gift-from"
                value={giverName}
                maxLength={60}
                placeholder="Grandma Rose"
                aria-invalid={showErrors && !!nameError}
                aria-describedby={describedBy(showErrors && nameError && "gift-from-error")}
                onChange={(e) => setGiverName(e.target.value)}
              />
              {showErrors && nameError && <p id="gift-from-error" className="text-sm text-destructive">{nameError}</p>}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="gift-amount">Amount (optional)</Label>
            <DollarInput
              id="gift-amount"
              value={amount}
              placeholder="50"
              aria-invalid={showErrors && !!amountError}
              aria-describedby={describedBy(showErrors && amountError && "gift-amount-error")}
              onChange={(e) => setAmount(e.target.value)}
            />
            {showErrors && amountError && <p id="gift-amount-error" className="text-sm text-destructive">{amountError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gift-occasion">Occasion (optional)</Label>
            <Select value={occasion} onValueChange={setOccasion}>
              <SelectTrigger id="gift-occasion">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No occasion</SelectItem>
                {(Object.keys(OCCASION_LABELS) as GiftOccasion[]).map((o) => (
                  <SelectItem key={o} value={o}>{OCCASION_LABELS[o]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {events.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="gift-event">Event (optional)</Label>
              <Select
                value={eventId}
                onValueChange={(v) => {
                  setEventId(v);
                  const picked = events.find((e) => e.id === v);
                  if (picked && occasion === NONE) setOccasion(eventOccasion(picked));
                }}
              >
                <SelectTrigger id="gift-event">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No event</SelectItem>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {!giverWordsLocked && (
            <div className="space-y-1.5">
              <Label htmlFor="gift-note-manual">Note (optional)</Label>
              <Textarea id="gift-note-manual" rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
          )}
          {showErrors && (nameError || amountError) && (
            <p role="alert" className="text-sm text-destructive">
              {nameError ? "Add who it's from to save." : "Check the amount to save."}
            </p>
          )}
          <Button className="w-full touch-target" onClick={submit} disabled={pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Add gift"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
