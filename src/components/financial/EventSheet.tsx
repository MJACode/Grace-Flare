import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DollarInput } from "@/components/financial/DollarInput";
import { describedBy, focusField } from "@/components/financial/formErrors";
import { OCCASION_ICONS } from "@/components/financial/occasionIcons";
import type { useGiftEvents } from "@/hooks/useGiftEvents";
import { useFinanceAccounts } from "@/hooks/useFinanceAccounts";
import { ACCOUNT_KEYS, getAccountOption, type AccountKey } from "@/lib/accountOptions";
import { OCCASION_LABELS, parseDollars, type GiftOccasion } from "@/lib/gifts";
import {
  MAX_EVENT_NAME,
  closesBeforeToday,
  eventAccountKey,
  eventOccasion,
  suggestEventName,
  todayKey,
  type GiftEvent,
} from "@/lib/giftEvents";

interface EventSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: ReturnType<typeof useGiftEvents>;
  child: { id: string; firstName: string; birthDate?: string | null };
  /** Present to edit an event instead of making one. */
  event?: GiftEvent | null;
  /** False when there's no gift page that's on: a new event needs one to share. */
  pageReady: boolean;
  /** Called after a save with whether the event is still open, so the list can show the right tab. */
  onSaved?: (stillOpen: boolean) => void;
  hasPage: boolean;
  onSetUpPage: () => void;
}

const OCCASIONS = Object.keys(OCCASION_LABELS) as GiftOccasion[];
const NO_ACCOUNT = "none";

function centsToInput(cents: number | null): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** Make or edit an event (spec 003, decision 2026-12-10 #4). Flare+. */
export function EventSheet({ open, onOpenChange, api, child, event, pageReady, hasPage, onSetUpPage, onSaved }: EventSheetProps) {
  const editing = !!event;
  const finance = useFinanceAccounts(child.id);
  const [occasion, setOccasion] = useState<GiftOccasion>("birthday");
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [date, setDate] = useState("");
  const [goal, setGoal] = useState("");
  const [showProgress, setShowProgress] = useState(false);
  const [account, setAccount] = useState<string>(NO_ACCOUNT);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOccasion(event ? eventOccasion(event) : "birthday");
    setName(event?.name ?? "");
    setNameEdited(!!event);
    setDate(event?.event_date ?? "");
    setGoal(centsToInput(event?.goal_cents ?? null));
    setShowProgress(event?.show_progress ?? false);
    setAccount(event ? eventAccountKey(event) ?? NO_ACCOUNT : NO_ACCOUNT);
    setShowErrors(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the sheet opens
  }, [open]);

  // The name follows the occasion and date until the parent types their own.
  const suggested = suggestEventName(occasion, child.firstName, { birthDate: child.birthDate, eventDate: date || null });
  const shownName = nameEdited ? name : suggested;

  const parsedGoal = parseDollars(goal);
  const goalCents = "cents" in parsedGoal ? parsedGoal.cents : null;
  const goalError = "error" in parsedGoal ? parsedGoal.error : goalCents === 0 ? "Enter a goal above $0, or leave it empty." : null;
  const nameError = shownName.trim().length === 0 ? "Give the event a name." : null;
  const pending = api.create.isPending || api.update.isPending;

  // Only opened accounts, plus the one already linked if it's since been undone.
  const linked = event ? eventAccountKey(event) : null;
  const accountChoices = ACCOUNT_KEYS.filter((k) => finance.opened.has(k) || k === linked);

  const submit = () => {
    if (nameError || goalError) {
      setShowErrors(true);
      focusField(nameError ? "event-name" : "event-goal");
      return;
    }
    const input = {
      occasion,
      name: shownName.trim(),
      eventDate: date || null,
      goalCents: goalCents || null,
      showProgress: showProgress && !!goalCents,
      accountKey: account === NO_ACCOUNT ? null : (account as AccountKey),
    };
    const done = {
      onSuccess: () => {
        onSaved?.(!closesBeforeToday(input.eventDate, todayKey()));
        onOpenChange(false);
      },
    };
    if (event) api.update.mutate({ event, input }, done);
    else api.create.mutate(input, done);
  };

  const needsPage = !editing && !pageReady;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[92vh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display">{editing ? "Edit event" : "New event"}</SheetTitle>
          <SheetDescription>
            {needsPage
              ? "Events share your gift page's link."
              : "Family sees the event's name and date on your gift page. Gifts for it are grouped here."}
          </SheetDescription>
        </SheetHeader>

        {needsPage ? (
          <div className="mt-5 space-y-3">
            <p className="text-sm">
              {hasPage
                ? "Turn on your gift page first, then make an event to share."
                : "Set up your gift page first. It takes a minute, then you can make an event to share."}
            </p>
            <Button className="w-full touch-target" onClick={onSetUpPage}>
              {hasPage ? "Manage gift page" : "Set up gift page"}
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-5 pb-2">
            <fieldset>
              <legend className="text-sm font-semibold mb-2">Occasion</legend>
              <div className="grid grid-cols-3 gap-2">
                {OCCASIONS.map((o) => {
                  const Icon = OCCASION_ICONS[o];
                  const selected = occasion === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setOccasion(o)}
                      className={cn(
                        "min-h-[72px] rounded-xl border p-2 flex flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors",
                        selected ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      <Icon className={cn("w-5 h-5", selected ? "text-primary" : "text-muted-foreground")} aria-hidden />
                      {OCCASION_LABELS[o]}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <Label htmlFor="event-name">Name</Label>
              <Input
                id="event-name"
                value={shownName}
                maxLength={MAX_EVENT_NAME}
                aria-invalid={showErrors && !!nameError}
                aria-describedby={describedBy(showErrors && nameError && "event-name-error")}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameEdited(true);
                }}
              />
              {showErrors && nameError && <p id="event-name-error" className="text-sm text-destructive">{nameError}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-date">Date (optional)</Label>
              <Input id="event-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                {!date
                  ? "With no date, it stays open until you close it."
                  : closesBeforeToday(date, todayKey())
                    ? "This date is more than 30 days ago, so the event goes straight to Past. You can reopen it there."
                    : "The event closes 30 days after this date. You can reopen it."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-goal">Goal (optional)</Label>
              <DollarInput
                id="event-goal"
                value={goal}
                placeholder="500"
                aria-invalid={showErrors && !!goalError}
                aria-describedby={describedBy(showErrors && goalError && "event-goal-error")}
                onChange={(e) => setGoal(e.target.value)}
              />
              {showErrors && goalError && <p id="event-goal-error" className="text-sm text-destructive">{goalError}</p>}
            </div>

            <div className="flex items-center justify-between gap-3 touch-target">
              <Label
                htmlFor="event-progress"
                className={cn("flex-1 self-stretch flex flex-col justify-center gap-0.5", goalCents && "cursor-pointer")}
              >
                <span className="text-sm font-semibold">Show progress to family</span>
                <span className="text-xs text-muted-foreground font-normal">
                  {goalCents
                    ? "Family sees how close you are to the goal. Off by default."
                    : "Add a goal to turn this on. Off by default."}
                </span>
              </Label>
              <Switch
                id="event-progress"
                checked={showProgress && !!goalCents}
                disabled={!goalCents}
                onCheckedChange={setShowProgress}
              />
            </div>

            <div className="space-y-1.5">
              {accountChoices.length > 0 ? (
                <Label htmlFor="event-account">Which account is it for? (optional)</Label>
              ) : (
                <p className="text-sm font-semibold">Which account is it for? (optional)</p>
              )}
              {accountChoices.length > 0 ? (
                <Select value={account} onValueChange={setAccount}>
                  <SelectTrigger id="event-account">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_ACCOUNT}>Not set</SelectItem>
                    {accountChoices.map((k) => (
                      <SelectItem key={k} value={k}>{getAccountOption(k).name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Mark an account as opened in Accounts below to pick it here.
                </p>
              )}
            </div>

            {showErrors && (nameError || goalError) && (
              <p role="alert" className="text-sm text-destructive">
                {nameError ? "Add a name for the event to save." : "Check the goal to save."}
              </p>
            )}
            <Button className="w-full touch-target" onClick={submit} disabled={pending}>
              {pending ? "Saving…" : editing ? "Save changes" : "Save event"}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
