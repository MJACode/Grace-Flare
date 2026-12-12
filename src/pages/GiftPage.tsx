// Public Baby Future Fund gift page (specs/003-future-fund, US3, FR-008–FR-010,
// FR-021). Logged out: relatives open /gift/:token from a parent's link, see
// how to give, and leave their name, amount, occasion, message and an optional
// video. Grace Flare never handles the money (FR-002).
//
// No analytics, tracking or sponsor code on this route (FR-016). The app-wide
// Google Fonts stylesheet still loads; with no-referrer it never sees the token.
// The token is the only credential, so the page is noindex and sends no referrer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Check, Copy, ExternalLink, Gift, Heart, Loader2 } from "lucide-react";
import { DollarInput } from "@/components/financial/DollarInput";
import { VideoRecorder, type RecordedVideo } from "@/components/gift/VideoRecorder";
import { formatCents, OCCASION_LABELS, parseDollars, type GiftOccasion } from "@/lib/gifts";
import type { GiftWay } from "@/lib/giftWays";
import { formatZelle, payHref, payNote } from "@/lib/giftPayLinks";
import { formatEventWeekday } from "@/lib/giftEvents";
import {
  GiftPageError,
  MAX_GIFT_MESSAGE,
  MAX_GIVER_NAME,
  describeGiftPageError,
  eventIdFromQuery,
  finalizeGift,
  loadGiftPage,
  occasionFromQuery,
  submitGift,
  uploadGiftVideo,
  type PublicGiftPage,
} from "@/lib/giftPageApi";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const AMOUNT_CHIPS = [25, 50, 100, 250];
const OCCASIONS = Object.keys(OCCASION_LABELS) as GiftOccasion[];

type Field = "giver_name" | "giver_email" | "amount_cents" | "message" | "video" | "adult";
type FieldErrors = Partial<Record<Field, string>>;

type Load = { kind: "loading" } | { kind: "open"; page: PublicGiftPage } | { kind: "closed" } | { kind: "error"; message: string };

type Sent =
  | { kind: "done" }
  // upload: the signed target while the file still needs sending; null once it
  // landed (retry only finalizes) or when no retry is possible (canRetry false).
  | { kind: "video_failed"; giftId: string; upload: { path: string; token: string } | null; canRetry: boolean };

/** Adds noindex and no-referrer meta tags while the page is mounted. */
function usePrivatePageMeta() {
  useEffect(() => {
    const tags = [
      Object.assign(document.createElement("meta"), { name: "robots", content: "noindex, nofollow" }),
      Object.assign(document.createElement("meta"), { name: "referrer", content: "no-referrer" }),
    ];
    tags.forEach((t) => document.head.appendChild(t));
    return () => tags.forEach((t) => t.remove());
  }, []);
}

/** Names the tab for the gift while the page is mounted, then puts the app's title back. */
function usePageTitle(title: string) {
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}

interface PayContext {
  cents: number | null;
  note: string;
}

function WayToGive({ way, cents, note }: { way: GiftWay } & PayContext) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const value = (way.value ?? "").trim();

  if (way.type === "ugift" || way.type === "zelle") {
    const isZelle = way.type === "zelle";
    const shown = isZelle ? formatZelle(value) : value;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(value);
        setCopied("copied");
        window.setTimeout(() => setCopied("idle"), 2000);
      } catch {
        setCopied("failed");
      }
    };
    return (
      <li className="rounded-xl border border-border p-3 space-y-2">
        <p className="text-sm font-semibold">{isZelle ? "Zelle" : "529 college savings"}</p>
        <p className="text-sm text-muted-foreground">
          {isZelle
            ? "Send with Zelle in your bank's app, to this email or phone."
            : `Give on the ${way.label}'s website with this gift code. The money goes straight into the savings plan.`}
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg bg-muted px-3 py-2 text-sm font-semibold tracking-wide break-all">{shown}</code>
          <Button
            type="button"
            variant="outline"
            className="touch-target"
            onClick={copy}
            aria-label={isZelle ? "Copy Zelle email or phone" : "Copy gift code"}
          >
            {copied === "copied" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </Button>
        </div>
        {cents != null && cents > 0 && (
          <p className="text-sm font-semibold">Amount: {formatCents(cents)}</p>
        )}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {copied === "copied"
            ? "Copied."
            : copied === "failed"
              ? `Couldn't copy. Press and hold the ${isZelle ? "email or phone" : "code"} to copy it.`
              : ""}
        </p>
      </li>
    );
  }

  const href = payHref(way, cents, note);
  if (href && (way.type === "venmo" || way.type === "paypal" || way.type === "cashapp")) {
    const handle = value.replace(/^[@$]/, "");
    const app = way.type === "venmo" ? "Venmo" : way.type === "paypal" ? "PayPal" : "Cash App";
    return (
      <li className="rounded-xl border border-border p-3 space-y-1.5">
        <Button asChild className="touch-target w-full">
          <a href={href} target="_blank" rel="noopener noreferrer">
            {cents != null && cents > 0 ? `Pay ${formatCents(cents)} with ${app}` : `Open ${app}`}
            <ExternalLink className="w-4 h-4 ml-1.5" aria-hidden />
          </a>
        </Button>
        <p className="text-sm text-muted-foreground text-center truncate">
          {way.type === "venmo" ? `@${handle}` : way.type === "paypal" ? `paypal.me/${handle}` : `$${handle}`}
        </p>
        {way.type !== "venmo" && (
          <p className="text-xs text-muted-foreground text-center">{app} won't fill in a note. You can add "{note}" there.</p>
        )}
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-border p-3">
      <p className="text-sm font-semibold">Ask the parents how to give</p>
      <p className="text-sm text-muted-foreground">They'll let you know the best way.</p>
    </li>
  );
}

function StepHeading({ n, id, children }: { n?: number; id: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {n != null && (
        <span aria-hidden className="w-7 h-7 shrink-0 rounded-full bg-primary text-primary-foreground text-sm font-bold flex items-center justify-center">
          {n}
        </span>
      )}
      <h2 id={id} className="font-display text-lg font-bold">{children}</h2>
    </div>
  );
}

function WaysToGive({ ways, cents, note, step }: { ways: GiftWay[]; step?: number } & PayContext) {
  return (
    <section aria-labelledby="ways-heading" className="space-y-3">
      <div className="space-y-1">
        <StepHeading n={step} id="ways-heading">{step ? "Send it" : "Ways to give"}</StepHeading>
        {step != null && (
          <p className="text-sm text-muted-foreground">
            After you send, come back to this page to add your name and a note.
          </p>
        )}
      </div>
      <ul className="space-y-2">
        {(ways.length ? ways : [{ type: "ask" } as GiftWay]).map((w) => (
          <WayToGive key={w.type} way={w} cents={cents} note={note} />
        ))}
      </ul>
      {step == null && (
        <p className="text-xs text-muted-foreground">
          You give directly through these options. Grace Flare never handles the money.
        </p>
      )}
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main className="max-w-lg mx-auto px-4 py-8 space-y-6">{children}</main>
      <footer className="max-w-lg mx-auto px-4 pb-10 text-center text-xs text-muted-foreground space-x-3">
        <span>Made with Grace Flare</span>
        <Link to="/privacy" className="underline">Privacy</Link>
        <Link to="/terms" className="underline">Terms</Link>
      </footer>
    </div>
  );
}

export default function GiftPage() {
  usePrivatePageMeta();
  const { token = "" } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const presetOccasion = useMemo(() => occasionFromQuery(params.get("for")), [params]);
  const linkEventId = useMemo(() => eventIdFromQuery(params.get("e")), [params]);

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [occasion, setOccasion] = useState<GiftOccasion | null>(presetOccasion);
  const [message, setMessage] = useState("");
  const [video, setVideo] = useState<RecordedVideo | null>(null);
  const [adult, setAdult] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "saving" | "uploading">("idle");
  const [sent, setSent] = useState<Sent | null>(null);
  const [recorderBusy, setRecorderBusy] = useState(false);
  const thanksRef = useRef<HTMLHeadingElement>(null);
  usePageTitle(load.kind === "open" ? `A gift for ${load.page.display_name}` : "Gift page");

  useEffect(() => {
    if (sent) thanksRef.current?.focus();
  }, [sent]);

  const fetchPage = useCallback(async () => {
    setLoad({ kind: "loading" });
    try {
      const res = await loadGiftPage(token, linkEventId);
      // An open event's link hides the occasion chips, so the event's own occasion is the one saved.
      if (res.kind === "open" && res.page.event && (res.page.event.is_open || !presetOccasion)) {
        setOccasion(res.page.event.occasion);
      }
      setLoad(res.kind === "open" ? { kind: "open", page: res.page } : { kind: "closed" });
    } catch (e) {
      setLoad({ kind: "error", message: describeGiftPageError(e) });
    }
  }, [token, linkEventId, presetOccasion]);

  useEffect(() => {
    fetchPage();
  }, [fetchPage]);

  const setAmountError = (message: string | undefined) =>
    setErrors((prev) => {
      if (prev.amount_cents === message) return prev;
      const next = { ...prev };
      if (message) next.amount_cents = message;
      else delete next.amount_cents;
      return next;
    });

  // The amount is checked when the field is left, so the message never flashes mid-typing.
  const checkAmount = () => {
    const parsed = parseDollars(amount);
    setAmountError("error" in parsed ? parsed.error : undefined);
  };

  const changeAmount = (next: string) => {
    setAmount(next);
    if (errors.amount_cents && !("error" in parseDollars(next))) setAmountError(undefined);
  };

  const validate = (): { errors: FieldErrors; cents: number | null } => {
    const e: FieldErrors = {};
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed) e.giver_name = "Add your name so the family knows who it's from.";
    else if (trimmed.length > MAX_GIVER_NAME) e.giver_name = `Names can be up to ${MAX_GIVER_NAME} characters.`;
    const em = email.trim();
    if (em && (em.length > 254 || !EMAIL_RE.test(em))) e.giver_email = "That email doesn't look right.";
    const parsed = parseDollars(amount);
    let cents: number | null = null;
    if ("error" in parsed) e.amount_cents = parsed.error;
    else cents = parsed.cents;
    if (message.trim().length > MAX_GIFT_MESSAGE) e.message = `Messages can be up to ${MAX_GIFT_MESSAGE} characters.`;
    if (!adult) e.adult = "Please confirm you're 18 or older.";
    return { errors: e, cents };
  };

  // Upload (if the file still needs sending), then finalize. A retry after the
  // upload landed only finalizes: the signed URL won't take the same path twice.
  const uploadAndFinalize = async (giftId: string, upload: { path: string; token: string } | null, v: RecordedVideo) => {
    setStep("uploading");
    let pending = upload;
    try {
      if (pending) {
        await uploadGiftVideo(pending, v.blob, v.mime);
        pending = null;
      }
      const result = await finalizeGift(token, giftId);
      setSent(result === "ready" ? { kind: "done" } : { kind: "video_failed", giftId, upload: null, canRetry: false });
    } catch (err) {
      const closed = err instanceof GiftPageError && err.kind === "closed";
      setSent({ kind: "video_failed", giftId, upload: pending, canRetry: !closed });
    } finally {
      setStep("idle");
    }
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    const { errors: e, cents } = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setFormError("Check the highlighted fields.");
      const first = (["amount_cents", "giver_name", "giver_email", "message", "adult"] as Field[]).find((f) => e[f]);
      const id = { giver_name: "giver-name", giver_email: "giver-email", amount_cents: "gift-amount", message: "gift-message", adult: "giver-adult", video: "" }[first ?? "video"];
      if (id) window.setTimeout(() => document.getElementById(id)?.focus(), 0);
      return;
    }
    setStep("saving");
    // An ended event still shows, but new gifts aren't added to it.
    const event = load.kind === "open" && load.page.event?.is_open ? load.page.event : null;
    try {
      const res = await submitGift(token, {
        giver_name: name.trim().replace(/\s+/g, " "),
        giver_email: email.trim() || null,
        amount_cents: cents,
        occasion,
        message: message.trim() || null,
        video: video ? { mime: video.mime, size: video.blob.size } : null,
        ...(event ? { event_id: event.id } : {}),
      });
      if (video && res.upload) {
        await uploadAndFinalize(res.giftId, res.upload, video);
      } else if (video) {
        // The server saved the note but couldn't take the video.
        setSent({ kind: "video_failed", giftId: res.giftId, upload: null, canRetry: false });
        setStep("idle");
      } else {
        setSent({ kind: "done" });
        setStep("idle");
      }
    } catch (err) {
      setStep("idle");
      if (err instanceof GiftPageError && err.kind === "closed") {
        setLoad({ kind: "closed" });
        return;
      }
      if (err instanceof GiftPageError && err.kind === "invalid" && err.field) {
        const f = err.field as Field;
        setErrors({ [f]: f === "video" ? "That video can't be sent. Try a shorter one." : "This needs another look." });
      }
      setFormError(describeGiftPageError(err));
    }
  };

  if (load.kind === "loading") {
    return (
      <Shell>
        <div aria-busy="true" aria-label="Loading gift page" className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </Shell>
    );
  }

  if (load.kind === "error") {
    return (
      <Shell>
        <Card>
          <CardContent className="p-6 space-y-4 text-center">
            <p className="text-sm" role="alert">{load.message}</p>
            <Button className="touch-target" onClick={fetchPage}>Try again</Button>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  if (load.kind === "closed") {
    return (
      <Shell>
        <Card>
          <CardContent className="p-6 space-y-2 text-center">
            <Gift className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden />
            <h1 className="font-display text-xl font-bold">This gift page isn't open</h1>
            <p className="text-sm text-muted-foreground">
              The link may be old, or the family has turned the page off. Check with them for a new link.
            </p>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  const page = load.page;
  const liveAmount = parseDollars(amount);
  const pay: PayContext = {
    cents: "cents" in liveAmount ? liveAmount.cents : null,
    note: payNote(page.display_name, occasion),
  };

  if (sent) {
    return (
      <Shell>
        <Card>
          <CardContent className="p-6 space-y-3 text-center">
            <Heart className="w-8 h-8 mx-auto text-primary" aria-hidden />
            <h1 ref={thanksRef} tabIndex={-1} className="font-display text-xl font-bold outline-none">Thank you!</h1>
            <p className="text-sm text-muted-foreground">
              {page.display_name}'s family will see your note and confirm your gift when it arrives.
            </p>
            {sent.kind === "video_failed" && (
              <div className="rounded-xl bg-muted p-3 space-y-2 text-left" role="alert">
                <p className="text-sm">Your note was sent, but your video didn't upload.</p>
                {sent.canRetry && video ? (
                  <Button
                    className="touch-target w-full"
                    disabled={step === "uploading"}
                    onClick={() => uploadAndFinalize(sent.giftId, sent.upload, video)}
                  >
                    {step === "uploading" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
                    Try the video again
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">You can send the video to the parents another way.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        <WaysToGive ways={page.ways} {...pay} />
        <p className="text-xs text-center text-muted-foreground">
          If you haven't sent the money yet, use one of the ways above.
        </p>
      </Shell>
    );
  }

  const busy = step !== "idle";
  // "I sent it" only makes sense when the page offers a way to pay.
  const canPay = page.ways.some((w) => w.type === "ugift" || w.type === "zelle" || payHref(w, null, "") !== null);
  const describedBy = (f: Field) => (errors[f] ? `${f}-error` : undefined);

  return (
    <Shell>
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Baby Future Fund</p>
        {page.event ? (
          <>
            <h1 className="font-display text-2xl font-bold">{page.event.name}</h1>
            <p className="text-sm text-muted-foreground">
              {[`A gift for ${page.display_name}`, formatEventWeekday(page.event.event_date)].filter(Boolean).join(" · ")}
            </p>
          </>
        ) : (
          <h1 className="font-display text-2xl font-bold">A gift for {page.display_name}</h1>
        )}
        <p className="text-sm text-muted-foreground">
          {page.display_name}'s family set up this page for gifts toward {page.display_name}'s future. You give straight
          to them with the options below. Grace Flare never handles the money.
        </p>
        {page.event?.progress && (
          <div className="space-y-1.5 pt-1">
            <p className="text-sm font-semibold tabular-nums">
              {formatCents(page.event.progress.raised_cents)} of {formatCents(page.event.progress.goal_cents)}
            </p>
            <Progress
              value={Math.min(100, Math.floor((page.event.progress.raised_cents / page.event.progress.goal_cents) * 100))}
              aria-label={`${formatCents(page.event.progress.raised_cents)} of ${formatCents(page.event.progress.goal_cents)} goal`}
              className="h-2 bg-muted"
            />
          </div>
        )}
        {page.event && !page.event.is_open && (
          <p className="rounded-xl bg-muted p-3 text-sm">
            This event has ended. You can still leave a gift for {page.display_name}.
          </p>
        )}
        {page.note && (
          <blockquote className="rounded-xl bg-muted p-4 text-sm whitespace-pre-line">{page.note}</blockquote>
        )}
      </header>

      {/* Outside the form so Enter in the amount field doesn't submit the note. */}
      <section aria-labelledby="amount-heading" className="space-y-4">
        <div className="space-y-1">
          <StepHeading n={1} id="amount-heading">How much would you like to give?</StepHeading>
          <p className="text-sm text-muted-foreground">Optional. This helps the family keep track.</p>
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
            {AMOUNT_CHIPS.map((d) => (
              <Button key={d} type="button" variant={amount === String(d) ? "default" : "outline"}
                className="touch-target rounded-full" aria-pressed={amount === String(d)} onClick={() => changeAmount(String(d))}>
                ${d}
              </Button>
            ))}
          </div>
          <Label htmlFor="gift-amount" className="block pt-1.5">Amount</Label>
          <DollarInput id="gift-amount" placeholder="0" value={amount}
            aria-invalid={!!errors.amount_cents} aria-describedby={describedBy("amount_cents")}
            onChange={(e) => changeAmount(e.target.value)} onBlur={checkAmount} />
          {errors.amount_cents && <p id="amount_cents-error" className="text-sm text-destructive">{errors.amount_cents}</p>}
        </div>

        {!page.event?.is_open && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium mb-1.5">Occasion (optional)</legend>
            <div className="flex flex-wrap gap-2">
              {OCCASIONS.map((o) => (
                <Button key={o} type="button" variant={occasion === o ? "default" : "outline"}
                  className="touch-target rounded-full" aria-pressed={occasion === o}
                  onClick={() => setOccasion(occasion === o ? null : o)}>
                  {OCCASION_LABELS[o]}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
      </section>

      <WaysToGive ways={page.ways} step={2} {...pay} />

      <form onSubmit={onSubmit} noValidate className="space-y-5" aria-labelledby="note-heading">
        <div className="space-y-1">
          <StepHeading n={3} id="note-heading">Tell the family</StepHeading>
          <p className="text-sm text-muted-foreground">So the family knows who it's from and can thank you.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="giver-name">Your name</Label>
          <Input id="giver-name" value={name} maxLength={MAX_GIVER_NAME + 10} autoComplete="name"
            aria-invalid={!!errors.giver_name} aria-describedby={describedBy("giver_name")} onChange={(e) => setName(e.target.value)} />
          {errors.giver_name && <p id="giver_name-error" className="text-sm text-destructive">{errors.giver_name}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="giver-email">Your email (optional)</Label>
          <Input id="giver-email" type="email" inputMode="email" value={email} autoComplete="email"
            aria-invalid={!!errors.giver_email} aria-describedby={describedBy("giver_email")} onChange={(e) => setEmail(e.target.value)} />
          <p className="text-xs text-muted-foreground">Only the parents see this. We never email you.</p>
          {errors.giver_email && <p id="giver_email-error" className="text-sm text-destructive">{errors.giver_email}</p>}
        </div>


        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="gift-message">Message (optional)</Label>
            <span className="text-xs text-muted-foreground tabular-nums">{message.length}/{MAX_GIFT_MESSAGE}</span>
          </div>
          <Textarea id="gift-message" rows={4} value={message} maxLength={MAX_GIFT_MESSAGE}
            aria-invalid={!!errors.message} aria-describedby={describedBy("message")} onChange={(e) => setMessage(e.target.value)} />
          {errors.message && <p id="message-error" className="text-sm text-destructive">{errors.message}</p>}
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium">Video message (optional)</p>
          <VideoRecorder value={video} onChange={setVideo} disabled={busy} onBusyChange={setRecorderBusy} />
          {errors.video && <p className="text-sm text-destructive">{errors.video}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-start gap-3">
            <Checkbox id="giver-adult" checked={adult} onCheckedChange={(c) => setAdult(c === true)}
              aria-invalid={!!errors.adult} aria-describedby={describedBy("adult")} className="mt-0.5" />
            <Label htmlFor="giver-adult" className="text-sm font-normal leading-snug">
              I'm 18 or older. By sending, I agree to the{" "}
              <Link to="/terms" target="_blank" className="underline">Terms</Link> and{" "}
              <Link to="/privacy" target="_blank" className="underline">Privacy Policy</Link>.
            </Label>
          </div>
          {errors.adult && <p id="adult-error" className="text-sm text-destructive">{errors.adult}</p>}
        </div>

        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

        {recorderBusy && <p className="text-sm text-muted-foreground">Finish or cancel your video to send.</p>}
        <Button type="submit" className="touch-target w-full" disabled={busy || recorderBusy}>
          {busy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
          {step === "uploading" ? "Uploading your video…" : step === "saving" ? "Sending…" : canPay ? "I sent it · Send my note" : "Send my note"}
        </Button>
        <p className="text-xs text-muted-foreground text-center">The family confirms when it arrives.</p>
      </form>
    </Shell>
  );
}
