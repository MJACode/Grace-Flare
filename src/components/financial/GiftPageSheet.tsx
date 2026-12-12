import { useEffect, useState } from "react";
import { AlertTriangle, Copy, Link2, RefreshCw, Share2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import type { useGiftPage } from "@/hooks/useGiftPage";
import {
  GIFT_WAY_HINTS,
  GIFT_WAY_LABELS,
  GIFT_WAY_ORDER,
  giftWayError,
  showsPublicHandle,
  type GiftWay,
  type GiftWayType,
} from "@/lib/giftWays";
import { copyGiftLink, shareGiftPage } from "@/lib/giftShare";
import { describedBy, focusField } from "@/components/financial/formErrors";
import { cn } from "@/lib/utils";

type GiftPageApi = ReturnType<typeof useGiftPage>;

interface GiftPageSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: GiftPageApi;
  childFirstName: string;
}

type WayDraft = Record<GiftWayType, { on: boolean; value: string; label: string }>;

function draftFrom(ways: GiftWay[]): WayDraft {
  const draft = {} as WayDraft;
  for (const type of GIFT_WAY_ORDER) {
    const w = ways.find((x) => x.type === type);
    draft[type] = { on: !!w, value: w?.value ?? "", label: w?.label ?? "" };
  }
  return draft;
}

const NOTE_MAX = 280;

const VALUE_INPUT: Record<Exclude<GiftWayType, "ask">, { label: string; placeholder: string }> = {
  ugift: { label: "Gift code", placeholder: "From your plan, for example Ugift" },
  venmo: { label: "Venmo username", placeholder: "@username" },
  paypal: { label: "PayPal.Me name", placeholder: "name" },
  cashapp: { label: "Cash App $cashtag", placeholder: "$cashtag" },
  zelle: { label: "Email or phone for Zelle", placeholder: "" },
};

export function GiftPageSheet({ open, onOpenChange, api, childFirstName }: GiftPageSheetProps) {
  const { page } = api;
  const [displayName, setDisplayName] = useState("");
  const [note, setNote] = useState("");
  const [ways, setWays] = useState<WayDraft>(() => draftFrom([{ type: "ask" }]));
  const [showErrors, setShowErrors] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);

  // Reset the form each time the sheet opens, from the saved page if any.
  useEffect(() => {
    if (!open) return;
    setDisplayName(page?.display_name ?? "");
    setNote(page?.note ?? "");
    setWays(draftFrom(page?.ways ?? [{ type: "ask" }]));
    setShowErrors(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open
  }, [open]);

  const chosen: GiftWay[] = GIFT_WAY_ORDER.filter((t) => ways[t].on).map((type) => ({
    type,
    value: ways[type].value,
    label: ways[type].label,
  }));
  const nameError =
    displayName.trim().length === 0 ? "Add the name relatives will see." : displayName.trim().length > 40 ? "Keep the name to 40 characters." : null;
  const waysError = chosen.length === 0 ? "Choose at least one way to give." : null;
  const wayErrors = Object.fromEntries(chosen.map((w) => [w.type, giftWayError(w)])) as Partial<Record<GiftWayType, string | null>>;
  const badWay = chosen.find((w) => wayErrors[w.type]);
  // A 529 way has two fields; the plan name is the problem only once the code is fine.
  const planNameAtFault = (w: GiftWay) => w.type === "ugift" && giftWayError({ ...w, label: "ok" }) === null;
  const firstProblem = nameError
    ? { fieldId: "gift-display-name", summary: "Add a name for the page to finish." }
    : waysError
      ? { fieldId: `way-${GIFT_WAY_ORDER[0]}`, summary: "Choose a way to give to finish." }
      : badWay
        ? planNameAtFault(badWay)
          ? { fieldId: "way-ugift-plan", summary: "Add your 529 plan name to finish." }
          : { fieldId: `way-${badWay.type}-value`, summary: `Check your ${GIFT_WAY_LABELS[badWay.type]} details to finish.` }
        : null;

  const handleSave = () => {
    if (firstProblem) {
      setShowErrors(true);
      focusField(firstProblem.fieldId);
      return;
    }
    // useGiftPage.save runs toWaysPayload, which applies normalizeWayValue
    // (drops a Cash App "$", reduces a Zelle phone to 10 digits).
    api.save.mutate(
      { displayName, note, ways: chosen },
      {
        onSuccess: () => {
          toast({
            title: page ? "Gift page saved" : "Your gift page is ready",
            description: page ? undefined : "Tap Send an invite to share it.",
          });
          onOpenChange(false);
        },
      },
    );
  };

  const handleShare = async () => {
    if (!page) return;
    try {
      const result = await shareGiftPage(page.display_name, page.url);
      if (result === "copied") toast({ title: "Link copied", description: "Paste it into a message to family." });
    } catch {
      toast({ title: "Couldn't open sharing", description: "Use Copy link instead.", variant: "destructive" });
    }
  };

  const handleCopy = async () => {
    if (!page) return;
    try {
      await copyGiftLink(page.url);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "Couldn't copy the link", description: "Press and hold the link to copy it.", variant: "destructive" });
    }
  };

  const setWay = (type: GiftWayType, patch: Partial<WayDraft[GiftWayType]>) =>
    setWays((prev) => ({ ...prev, [type]: { ...prev[type], ...patch } }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[90vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">{page ? "Gift page" : "Set up a gift page"}</SheetTitle>
          <SheetDescription>
            Family opens the link, leaves a message or a short video, and sees how to give. Money never goes through
            Grace Flare.
          </SheetDescription>
        </SheetHeader>

        {page && (
          <section className="mt-5 space-y-3 rounded-2xl bg-finance-bg p-4" aria-label="Your link">
            <div className="flex items-center gap-2 min-w-0">
              <Link2 className="w-4 h-4 text-finance shrink-0" />
              <p className="text-sm font-semibold truncate select-all" title={page.url}>
                {page.url.replace(/^https?:\/\//, "")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={handleShare} disabled={!page.is_active} className="touch-target">
                <Share2 className="w-4 h-4 mr-2" /> Share
              </Button>
              <Button variant="outline" onClick={handleCopy} disabled={!page.is_active} className="touch-target">
                <Copy className="w-4 h-4 mr-2" /> Copy link
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3 touch-target">
              <Label
                htmlFor="gift-page-active"
                className={cn("text-sm flex-1 self-stretch flex flex-col justify-center", !api.setActive.isPending && "cursor-pointer")}
              >
                <span className="font-semibold block">Page is {page.is_active ? "on" : "off"}</span>
                <span className="text-xs text-muted-foreground font-normal">
                  {page.is_active ? "Anyone with the link can leave a gift." : "The link shows the page as closed."}
                </span>
              </Label>
              <Switch
                id="gift-page-active"
                checked={page.is_active}
                disabled={api.setActive.isPending}
                onCheckedChange={(v) => api.setActive.mutate(v)}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="touch-target px-0 text-muted-foreground"
              onClick={() => setConfirmRotate(true)}
              disabled={api.rotate.isPending}
            >
              <RefreshCw className="w-4 h-4 mr-2" /> Get a new link
            </Button>
          </section>
        )}

        <div className="mt-5 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="gift-display-name">Name on the page</Label>
            <Input
              id="gift-display-name"
              value={displayName}
              maxLength={40}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-invalid={showErrors && !!nameError}
              aria-describedby={describedBy("gift-display-name-hint", showErrors && nameError && "gift-display-name-error")}
            />
            <p id="gift-display-name-hint" className="text-xs text-muted-foreground">
              Anyone with the link sees this. A first name or nickname is enough.
            </p>
            {showErrors && nameError && <p id="gift-display-name-error" className="text-sm text-destructive">{nameError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gift-note">Note to family (optional)</Label>
            <Textarea
              id="gift-note"
              value={note}
              maxLength={NOTE_MAX}
              rows={3}
              placeholder={`We're saving for ${displayName.trim() || childFirstName}'s future. Thank you!`}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="text-xs text-muted-foreground text-right">{note.length}/{NOTE_MAX}</p>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold mb-1">Ways to give</legend>
            {GIFT_WAY_ORDER.map((type) => {
              const draft = ways[type];
              const err = showErrors ? wayErrors[type] : null;
              const planAtFault = !!err && planNameAtFault({ type, value: draft.value, label: draft.label });
              const errorId = err ? `way-${type}-error` : undefined;
              return (
                <div key={type} className="rounded-2xl border border-border px-3 pb-3 pt-1 space-y-2">
                  <div className="flex items-center justify-between gap-3 touch-target">
                    <Label htmlFor={`way-${type}`} className="text-sm font-semibold flex-1 self-stretch flex items-center cursor-pointer">
                      {GIFT_WAY_LABELS[type]}
                    </Label>
                    <Switch
                      id={`way-${type}`}
                      checked={draft.on}
                      onCheckedChange={(on) => setWay(type, { on })}
                      aria-describedby={showErrors && waysError ? "gift-ways-error" : undefined}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">{GIFT_WAY_HINTS[type]}</p>
                  {draft.on && type !== "ask" && (
                    <div className="space-y-2">
                      {type === "ugift" && (
                        <div className="space-y-1.5">
                          <Label htmlFor="way-ugift-plan">Plan name</Label>
                          <Input
                            id="way-ugift-plan"
                            placeholder="Like NY 529 Direct Plan"
                            value={draft.label}
                            maxLength={60}
                            aria-invalid={planAtFault}
                            aria-describedby={planAtFault ? errorId : undefined}
                            onChange={(e) => setWay(type, { label: e.target.value })}
                          />
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor={`way-${type}-value`}>{VALUE_INPUT[type].label}</Label>
                        <Input
                          id={`way-${type}-value`}
                          placeholder={VALUE_INPUT[type].placeholder || undefined}
                          value={draft.value}
                          inputMode={type === "zelle" ? "email" : undefined}
                          autoCapitalize="none"
                          autoCorrect="off"
                          aria-invalid={!!err && !planAtFault}
                          aria-describedby={err && !planAtFault ? errorId : undefined}
                          onChange={(e) => setWay(type, { value: e.target.value })}
                        />
                      </div>
                      {err && <p id={errorId} className="text-sm text-destructive">{err}</p>}
                    </div>
                  )}
                </div>
              );
            })}
            {showErrors && waysError && <p id="gift-ways-error" className="text-sm text-destructive">{waysError}</p>}
          </fieldset>

          {showsPublicHandle(chosen) && (
            <div className="flex gap-2 rounded-2xl bg-warning/10 p-3 text-sm" role="note">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <p>
                Your Venmo, PayPal, Cash App or Zelle details will be visible to anyone who has the link. Share it only with people you
                trust, and get a new link if it spreads further.
              </p>
            </div>
          )}

          {showErrors && firstProblem && <p role="alert" className="text-sm text-destructive">{firstProblem.summary}</p>}
          <Button className="w-full touch-target" onClick={handleSave} disabled={api.save.isPending}>
            {api.save.isPending ? "Saving…" : page ? "Save changes" : "Create gift page"}
          </Button>
        </div>

        <AlertDialog open={confirmRotate} onOpenChange={setConfirmRotate}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Get a new link?</AlertDialogTitle>
              <AlertDialogDescription>
                The link you've shared will stop working and show the page as closed. Gifts you've already received
                stay in your log.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep this link</AlertDialogCancel>
              <AlertDialogAction onClick={() => api.rotate.mutate()}>Get a new link</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
