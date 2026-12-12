// Invite composer for a Baby Future Fund gift page (spec 003, User Story 6).
// The parent picks an occasion, edits a starting message, optionally adds an
// event name and date (a saved event's own occasion, name and date are fixed),
// a photo and a card design, and sends it from their own phone. Nothing here is saved or uploaded (FR-020, FR-022). GiftSection mounts
// this only while the sheet is open, so the photo, message and event details
// are dropped (and the photo's pixels released) when it closes.

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ImagePlus, Loader2, Mail, Send, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { OCCASION_LABELS, type GiftOccasion } from "@/lib/gifts";
import { eventOccasion, formatEventDay, type GiftEvent } from "@/lib/giftEvents";
import {
  INVITE_OCCASIONS,
  MAX_EVENT_NAME,
  MAX_INVITE_MESSAGE,
  inviteMailto,
  inviteShareText,
  inviteSubject,
  inviteTemplate,
  inviteUrl,
} from "@/lib/giftInvites";
import {
  CARD_DESIGNS,
  CARD_DESIGN_LABELS,
  loadPhoto,
  photoProblem,
  releasePhoto,
  renderInviteCard,
  type CardDesign,
  type CardPhoto,
} from "@/lib/giftInviteCard";
import { copyInviteText, shareInvite, InviteShareError } from "@/lib/giftInviteShare";

interface InviteComposerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The gift page's display name (what relatives already see) and link. */
  displayName: string;
  pageUrl: string;
  /** A saved event to invite to: uses its occasion, name and date, and links to it. */
  event?: Pick<GiftEvent, "id" | "occasion" | "name" | "event_date"> | null;
}

const DESIGN_SWATCH: Record<CardDesign, string> = {
  garden: "bg-[hsl(var(--invite-garden))]",
  sunrise: "bg-[hsl(var(--invite-sunrise))]",
  lullaby: "bg-[hsl(var(--invite-lullaby))]",
};

function shareErrorMessage(err: unknown): string {
  if (err instanceof InviteShareError && err.reason === "card_save") {
    return "We couldn't prepare the card on this phone. Try again, or send without a card.";
  }
  if (err instanceof InviteShareError && err.reason === "copy") {
    return "We couldn't copy the invite. Try Share again, or press and hold the message to copy it.";
  }
  return "We couldn't open sharing. Try again, or use Copy message.";
}

export function InviteComposer({ open, onOpenChange, displayName, pageUrl, event }: InviteComposerProps) {
  const [picked, setPicked] = useState<GiftOccasion>("just_because");
  const occasion = event ? eventOccasion(event) : picked;
  const [eventName, setEventName] = useState(event?.name ?? "");
  const [eventDate, setEventDate] = useState(event?.event_date ?? "");
  const [message, setMessage] = useState(() =>
    inviteTemplate({
      name: displayName,
      occasion,
      eventName: event?.name,
      eventDate: event?.event_date ?? undefined,
    }),
  );
  const [edited, setEdited] = useState(false);
  const [photo, setPhoto] = useState<CardPhoto | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const photoRequest = useRef(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [design, setDesign] = useState<CardDesign | null>("garden");
  const [card, setCard] = useState<Blob | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copiedNote, setCopiedNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const details = useMemo(
    () => ({ name: displayName, occasion, eventName, eventDate }),
    [displayName, occasion, eventName, eventDate],
  );
  const suggested = useMemo(() => inviteTemplate(details), [details]);
  const eventId = event?.id ?? null;
  const url = useMemo(() => inviteUrl(pageUrl, occasion, eventId), [pageUrl, occasion, eventId]);

  // Release the photo's pixels when it's replaced and when the sheet closes.
  useEffect(() => () => releasePhoto(photo), [photo]);
  useEffect(
    () => () => {
      photoRequest.current++;
    },
    [],
  );

  // The message follows the template until the parent edits it.
  useEffect(() => {
    if (!edited) setMessage(suggested);
  }, [suggested, edited]);

  // Re-draw the card (debounced) whenever its inputs change.
  useEffect(() => {
    if (!open || !design) {
      setCard(null);
      return;
    }
    let cancelled = false;
    setRendering(true);
    const t = window.setTimeout(async () => {
      try {
        const blob = await renderInviteCard({ ...details, design, photo });
        if (!cancelled) {
          setCard(blob);
          setCardError(null);
        }
      } catch {
        if (!cancelled) {
          setCard(null);
          setCardError("We couldn't draw the card on this phone. You can still send the invite without it.");
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, design, details, photo]);

  useEffect(() => {
    if (!card) {
      setCardUrl(null);
      return;
    }
    const u = URL.createObjectURL(card);
    setCardUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [card]);

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) {
      setPhotoError(problem);
      return;
    }
    // Only the latest pick counts, however long each takes to decode.
    const request = ++photoRequest.current;
    setPhotoLoading(true);
    setPhotoError(null);
    try {
      const loaded = await loadPhoto(file);
      if (request !== photoRequest.current) {
        releasePhoto(loaded);
        return;
      }
      setPhoto(loaded);
    } catch {
      if (request === photoRequest.current) setPhotoError("We couldn't open that photo. Try another one.");
    } finally {
      if (request === photoRequest.current) setPhotoLoading(false);
    }
  };

  const text = inviteShareText(message, url);
  const title = inviteSubject({ name: displayName, eventName });
  const tooLong = message.length > MAX_INVITE_MESSAGE;
  const cardPending = !!design && (photoLoading || rendering || (!card && !cardError));

  const handleShare = async () => {
    setSharing(true);
    setCopiedNote(null);
    try {
      const result = await shareInvite({ title, text, card: design ? card : null });
      if (result === "copied") {
        setCopiedNote(
          design && card
            ? "Invite copied and card saved to your downloads. Paste the message into an email or text and attach the card."
            : "Invite copied. Paste it into an email or text.",
        );
      } else if (result === "sharedTextCopied") {
        setCopiedNote("Your message and link are copied too. If the app only sent the card, paste them in.");
      } else if (result === "unavailable") {
        setCopiedNote("Sharing didn't open here. Use Copy message or Email instead.");
      }
    } catch (err) {
      toast({ title: "Couldn't send the invite", description: shareErrorMessage(err), variant: "destructive" });
    } finally {
      setSharing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await copyInviteText(text);
      setCopiedNote("Message and link copied.");
    } catch {
      toast({ title: "Couldn't copy", description: "Press and hold the message to copy it.", variant: "destructive" });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[92vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">Send an invite</SheetTitle>
          <SheetDescription>
            Make an invite with your gift link and send it from your phone. Grace Flare doesn't send or save it.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-5">
          {!event && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold mb-2">Occasion</legend>
              <div className="flex flex-wrap gap-2">
                {INVITE_OCCASIONS.map((o) => (
                  <Button
                    key={o}
                    type="button"
                    variant={occasion === o ? "default" : "outline"}
                    className="touch-target rounded-full"
                    aria-pressed={occasion === o}
                    onClick={() => setPicked(o)}
                  >
                    {OCCASION_LABELS[o]}
                  </Button>
                ))}
              </div>
            </fieldset>
          )}

          {event ? (
            <div className="rounded-xl bg-muted p-3 space-y-0.5">
              <p className="text-sm font-semibold break-words">{event.name}</p>
              {formatEventDay(event.event_date) && (
                <p className="text-sm text-muted-foreground">{formatEventDay(event.event_date)}</p>
              )}
              <p className="text-xs text-muted-foreground">To change these, edit the event.</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invite-event">Event name (optional)</Label>
                <Input
                  id="invite-event"
                  value={eventName}
                  maxLength={MAX_EVENT_NAME}
                  placeholder={`${displayName}'s birthday party`}
                  onChange={(e) => setEventName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-date">Date (optional)</Label>
                <Input id="invite-date" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="invite-message">Message</Label>
              <span id="invite-message-count" className={`text-xs tabular-nums ${tooLong ? "text-destructive" : "text-muted-foreground"}`}>
                {message.length}/{MAX_INVITE_MESSAGE}
              </span>
            </div>
            <Textarea
              id="invite-message"
              rows={6}
              value={message}
              aria-invalid={tooLong}
              aria-describedby="invite-message-count invite-message-hint"
              onChange={(e) => {
                setMessage(e.target.value);
                setEdited(true);
              }}
            />
            <div className="flex items-center justify-between gap-2">
              <p id="invite-message-hint" className="text-xs text-muted-foreground">
                {tooLong ? `Keep the message to ${MAX_INVITE_MESSAGE} characters. ` : ""}Your gift link is added at the end.
              </p>
              {edited && message !== suggested && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="touch-target text-sm"
                  onClick={() => setEdited(false)}
                >
                  Use suggested message
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold">Card</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Card design">
              {CARD_DESIGNS.map((d) => (
                <Button
                  key={d}
                  type="button"
                  variant={design === d ? "default" : "outline"}
                  className="touch-target rounded-full"
                  aria-pressed={design === d}
                  onClick={() => setDesign(d)}
                >
                  <span className={`w-4 h-4 rounded-full mr-2 ${DESIGN_SWATCH[d]}`} aria-hidden />
                  {CARD_DESIGN_LABELS[d]}
                </Button>
              ))}
              <Button
                type="button"
                variant={design === null ? "default" : "outline"}
                className="touch-target rounded-full"
                aria-pressed={design === null}
                onClick={() => setDesign(null)}
              >
                No card
              </Button>
            </div>

            {design && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onPhoto}
                  data-testid="invite-photo-file"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="touch-target"
                    disabled={photoLoading}
                    onClick={() => fileRef.current?.click()}
                  >
                    {photoLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ImagePlus className="w-4 h-4 mr-2" />}
                    {photoLoading ? "Opening photo…" : photo ? "Change photo" : "Add a photo"}
                  </Button>
                  {photo && !photoLoading && (
                    <Button type="button" variant="ghost" className="touch-target" onClick={() => setPhoto(null)}>
                      <X className="w-4 h-4 mr-1" /> Remove
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">Your photo stays on this phone. It's never uploaded.</p>
                {photoError && <p role="alert" className="text-xs text-destructive">{photoError}</p>}

                <div className="rounded-2xl bg-muted p-3">
                  {cardUrl ? (
                    <img
                      src={cardUrl}
                      alt={`Invite card preview: ${CARD_DESIGN_LABELS[design]} design`}
                      className={`w-full max-w-xs mx-auto rounded-xl transition-opacity ${rendering ? "opacity-60" : ""}`}
                    />
                  ) : cardError ? (
                    <p role="alert" className="text-sm text-destructive p-4 text-center">{cardError}</p>
                  ) : (
                    <div className="aspect-[4/5] w-full max-w-xs mx-auto flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="space-y-2 pb-2">
            {cardPending && (
              <p role="status" className="text-xs text-muted-foreground">
                {photoLoading ? "Adding your photo to the card…" : "Drawing your card…"}
              </p>
            )}
            <Button className="touch-target w-full" onClick={handleShare} disabled={sharing || tooLong || cardPending}>
              {sharing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Share invite
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="touch-target" onClick={handleCopy} disabled={tooLong}>
                <Copy className="w-4 h-4 mr-2" /> Copy message
              </Button>
              {tooLong ? (
                <Button variant="outline" className="touch-target" disabled>
                  <Mail className="w-4 h-4 mr-2" /> Email
                </Button>
              ) : (
                <Button asChild variant="outline" className="touch-target">
                  <a href={inviteMailto(title, text)}>
                    <Mail className="w-4 h-4 mr-2" /> Email
                  </a>
                </Button>
              )}
            </div>
            <p
              className={copiedNote ? "text-sm text-muted-foreground flex items-start gap-1.5" : "sr-only"}
              aria-live="polite"
            >
              {copiedNote && (
                <>
                  <Check className="w-4 h-4 mt-0.5 text-primary shrink-0" aria-hidden /> {copiedNote}
                </>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {event
                ? `The link opens your gift page for ${event.name}, so gifts from it are grouped with this event.`
                : `The link opens your gift page with "${OCCASION_LABELS[occasion]}" already picked. Relatives can change it.`}
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
