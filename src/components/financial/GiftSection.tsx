import { useEffect, useMemo, useRef, useState } from "react";
import { Gift as GiftIcon, Plus, Send, Settings2, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PremiumGate } from "@/components/PremiumGate";
import { AddGiftDialog } from "@/components/financial/AddGiftDialog";
import { EventDetailSheet } from "@/components/financial/EventDetailSheet";
import { EventSheet } from "@/components/financial/EventSheet";
import { EventsList } from "@/components/financial/GiftEvents";
import { FundToDoCard } from "@/components/financial/FundToDoCard";
import { GiftDetailSheet } from "@/components/financial/GiftDetailSheet";
import { GiftLog } from "@/components/financial/GiftLog";
import { GiftPageSheet } from "@/components/financial/GiftPageSheet";
import { InviteComposer } from "@/components/financial/InviteComposer";
import { useAuth } from "@/hooks/useAuth";
import { useChildOwnerPremium } from "@/hooks/usePremium";
import { useGiftEvents } from "@/hooks/useGiftEvents";
import { useGiftPage, type GiftPage } from "@/hooks/useGiftPage";
import { useGifts } from "@/hooks/useGifts";
import {
  formatCents,
  GIFT_PAGES_LIVE,
  GIFT_TODO_MATCH,
  isNewGift,
  type Gift,
  type GiftToDoKind,
} from "@/lib/gifts";
import { isEventOpen, todayKey, type GiftEvent } from "@/lib/giftEvents";

interface GiftSectionProps {
  child: { id: string; name: string; parent_id: string; date_of_birth?: string | null };
  /** The 529's saved contribution link, for the "move gift money" to-do. */
  contributionUrl?: string | null;
}

/** The log shows this many before "Show all". */
const LOG_PREVIEW = 5;

const FILTER_LABELS: Record<GiftToDoKind, string> = {
  confirm: "To confirm",
  thank: "To thank",
  move: "To move",
};

function pageStatus(page: GiftPage, hasPlus: boolean): string {
  if (!hasPlus) return "Closed while Flare+ is off. Your gifts are kept.";
  return page.is_active ? "On. Anyone with the link can leave a gift." : "Off. The link shows the page as closed.";
}

/**
 * The Baby Future Fund home for gifts (spec 003, decision 2026-12-10 #6): fund
 * total, gift page, events, to do, then every gift. Flare+; the log and events
 * stay readable after a lapse.
 */
export function GiftSection({ child, contributionUrl }: GiftSectionProps) {
  const firstName = child.name.split(" ")[0] || child.name;
  const gifts = useGifts(child.id);
  const giftPage = useGiftPage(child.id);
  const giftEvents = useGiftEvents(child.id);
  const { isChildOwnerPremium: hasPlus, isLoading: plusLoading } = useChildOwnerPremium(child.id);
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pageSheetOpen, setPageSheetOpen] = useState(false);
  // "page" = the general invite; an event id = that event's invite.
  const [inviteFor, setInviteFor] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [eventTab, setEventTab] = useState<"active" | "past">("active");
  const [eventSheet, setEventSheet] = useState<{ eventId: string | null } | null>(null);
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  const [filter, setFilter] = useState<GiftToDoKind | null>(null);
  const [showAll, setShowAll] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const logHeadingRef = useRef<HTMLHeadingElement>(null);

  const today = todayKey();
  const selected = gifts.gifts.find((g) => g.id === selectedId) ?? null;
  const editing = gifts.gifts.find((g) => g.id === editingId) ?? null;
  const openEvent = giftEvents.events.find((e) => e.id === openEventId) ?? null;
  const editingEvent = eventSheet?.eventId ? giftEvents.events.find((e) => e.id === eventSheet.eventId) ?? null : null;
  const inviteEvent = inviteFor && inviteFor !== "page" ? giftEvents.events.find((e) => e.id === inviteFor) ?? null : null;
  const { summary } = gifts;
  const eventNames = useMemo(() => new Map(giftEvents.events.map((e) => [e.id, e.name])), [giftEvents.events]);

  // Invites only for a page that's on and while Flare+ is active (US6 scenario 5).
  const canInvite = GIFT_PAGES_LIVE && hasPlus && !!giftPage.page?.is_active;
  useEffect(() => {
    if (!canInvite) setInviteFor(null);
  }, [canInvite]);

  const openGift = (gift: Gift) => {
    setSelectedId(gift.id);
    if (hasPlus && isNewGift(gift)) gifts.markViewed.mutate(gift.id);
  };

  // One sheet at a time: Radix focus traps fight when two are open.
  const fromEventSheet = (next: () => void) => {
    setOpenEventId(null);
    next();
  };

  const shareEvent = (event: GiftEvent) => {
    if (!canInvite || !isEventOpen(event, today)) return;
    fromEventSheet(() => setInviteFor(event.id));
  };

  const selectToDo = (kind: GiftToDoKind) => {
    setFilter(kind);
    window.setTimeout(() => {
      logHeadingRef.current?.focus({ preventScroll: true });
      logRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }, 0);
  };

  if (gifts.isLoading || giftPage.isLoading || giftEvents.isLoading || plusLoading) {
    return (
      <>
        <section className="space-y-3" aria-busy>
          <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
          <Skeleton className="h-24 rounded-2xl" />
        </section>
        <p className="sr-only" role="status">Loading gifts…</p>
      </>
    );
  }

  if (gifts.isError || giftPage.isError || giftEvents.isError) {
    return (
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
        <Card className="border-0">
          <CardContent className="p-4 space-y-3">
            <p className="text-sm">Your gifts didn't load. Check your connection and try again.</p>
            <Button
              variant="outline"
              className="touch-target"
              onClick={() => {
                void gifts.refetch();
                void giftPage.refetch();
                void giftEvents.refetch();
              }}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  const hasData = gifts.gifts.length > 0 || !!giftPage.page || giftEvents.events.length > 0;

  // Free family with nothing saved: one card that explains gifting. Only the
  // parent who added the child can turn it on, so only they get the Flare+ link.
  if (!hasPlus && !hasData && user && user.id !== child.parent_id) {
    return (
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
        <Card className="border-0">
          <CardContent className="p-4">
            <p className="text-sm">
              Gifts for {firstName} are part of Flare+. They turn on when the parent who added {firstName} has Flare+.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  if (!hasPlus && !hasData) {
    return (
      <section className="space-y-3">
        <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
        <PremiumGate
          feature="gifting"
          description={`Share one link with family. They leave a message or a short video and see how to give to ${firstName}'s future, and you keep track of every gift.`}
        >
          <p className="text-sm text-muted-foreground">
            Gifting turns on when the parent who added {firstName} has Flare+.
          </p>
        </PremiumGate>
      </section>
    );
  }

  const filtered = filter ? gifts.gifts.filter(GIFT_TODO_MATCH[filter]) : gifts.gifts;
  const logGifts = filter || showAll ? filtered : filtered.slice(0, LOG_PREVIEW);

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>

        <Card className="border-0 bg-finance-bg">
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-semibold text-muted-foreground">Confirmed gifts in {summary.year}</p>
            <p className="text-3xl font-bold tabular-nums">{formatCents(summary.yearTotalCents)}</p>
            {summary.pendingCents > 0 && (
              <p className="text-sm text-muted-foreground">{formatCents(summary.pendingCents)} waiting for you to confirm</p>
            )}
            {summary.unmovedCents > 0 && (
              <p className="text-sm text-muted-foreground">{formatCents(summary.unmovedCents)} ready to move to an account</p>
            )}
          </CardContent>
        </Card>

        {GIFT_PAGES_LIVE && (giftPage.page || hasPlus) && (
          <Card className="border-0">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-finance/15 flex items-center justify-center shrink-0">
                  <GiftIcon className="w-5 h-5 text-finance" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">Gift page</p>
                  <p className="text-xs text-muted-foreground">
                    {giftPage.page ? pageStatus(giftPage.page, hasPlus) : "One link for family to leave a gift and a message."}
                  </p>
                </div>
                {hasPlus && (
                  <Button size="sm" className="touch-target shrink-0" onClick={() => setPageSheetOpen(true)}>
                    {giftPage.page ? <><Settings2 className="w-4 h-4 mr-1" /> Manage</> : "Set up"}
                  </Button>
                )}
              </div>
              {canInvite && (
                <Button variant="outline" className="touch-target w-full" onClick={() => setInviteFor("page")}>
                  <Send className="w-4 h-4 mr-2" /> Send an invite
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {GIFT_PAGES_LIVE && (hasPlus || giftEvents.events.length > 0) && (
        <EventsList
          events={giftEvents.events}
          gifts={gifts.gifts}
          today={today}
          tab={eventTab}
          onTabChange={setEventTab}
          onOpen={(e) => setOpenEventId(e.id)}
          onShare={canInvite ? shareEvent : undefined}
          onNew={hasPlus ? () => setEventSheet({ eventId: null }) : undefined}
        />
      )}

      {hasPlus && (
        <FundToDoCard
          gifts={gifts.gifts}
          unmovedCents={summary.unmovedCents}
          childFirstName={firstName}
          contributionUrl={contributionUrl}
          onSelect={selectToDo}
        />
      )}

      <div ref={logRef} className="space-y-3 scroll-mt-4">
        <div className="flex items-center justify-between gap-3">
          <h3 ref={logHeadingRef} tabIndex={-1} className="font-display font-bold text-base focus:outline-none">
            All gifts
          </h3>
          {hasPlus && (
            <Button variant="outline" size="sm" className="touch-target shrink-0" onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4 mr-1" /> Add
            </Button>
          )}
        </div>

        <p className="sr-only" role="status">
          {filter
            ? `Showing ${filtered.length} ${filtered.length === 1 ? "gift" : "gifts"}: ${FILTER_LABELS[filter].toLowerCase()}.`
            : ""}
        </p>
        {filter && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted pl-3">
            <p className="text-sm font-semibold">
              {FILTER_LABELS[filter]} ({filtered.length})
            </p>
            <Button variant="ghost" size="sm" className="touch-target" onClick={() => setFilter(null)}>
              <X className="w-4 h-4 mr-1" /> Show all gifts
            </Button>
          </div>
        )}

        {gifts.gifts.length > 0 ? (
          <Card className="border-0">
            <CardContent className="px-4 py-1">
              {logGifts.length > 0 ? (
                <GiftLog gifts={logGifts} onOpen={openGift} eventNames={eventNames} />
              ) : (
                <p className="text-sm text-muted-foreground py-3">All done here.</p>
              )}
              {!filter && filtered.length > LOG_PREVIEW && (
                <Button variant="ghost" className="touch-target w-full text-primary" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${filtered.length} gifts`}
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <p className="text-sm text-muted-foreground">
            {GIFT_PAGES_LIVE
              ? "Gifts from family show up here. Share your gift page, or tap Add for a check or cash gift."
              : "Tap Add to keep track of a check, cash, or money someone put in the account."}
          </p>
        )}

        {!hasPlus && (
          <p className="text-xs text-muted-foreground">
            Adding and changing gifts and events is part of Flare+. Everything you've saved stays here.
          </p>
        )}
      </div>

      <GiftDetailSheet
        gift={selected}
        onOpenChange={(o) => !o && setSelectedId(null)}
        api={gifts}
        canEdit={hasPlus}
        onEdit={(g) => setEditingId(g.id)}
      />
      <EventDetailSheet
        event={openEvent}
        onOpenChange={(o) => !o && setOpenEventId(null)}
        gifts={gifts.gifts}
        api={giftEvents}
        today={today}
        canEdit={hasPlus}
        onShare={canInvite ? shareEvent : undefined}
        onEdit={(e) => fromEventSheet(() => setEventSheet({ eventId: e.id }))}
        onOpenGift={(g) => fromEventSheet(() => openGift(g))}
      />
      {hasPlus && (
        <AddGiftDialog
          open={addOpen || !!editing}
          onOpenChange={(o) => {
            if (o) return;
            setAddOpen(false);
            setEditingId(null);
          }}
          api={gifts}
          ownerId={child.parent_id}
          gift={editing}
          events={giftEvents.events}
        />
      )}
      {hasPlus && (
        <EventSheet
          open={!!eventSheet}
          onOpenChange={(o) => !o && setEventSheet(null)}
          api={giftEvents}
          child={{ id: child.id, firstName, birthDate: child.date_of_birth }}
          event={editingEvent}
          pageReady={!!giftPage.page?.is_active}
          onSaved={(stillOpen) => setEventTab(stillOpen ? "active" : "past")}
          hasPage={!!giftPage.page}
          onSetUpPage={() => {
            setEventSheet(null);
            setPageSheetOpen(true);
          }}
        />
      )}
      {GIFT_PAGES_LIVE && hasPlus && (
        <GiftPageSheet open={pageSheetOpen} onOpenChange={setPageSheetOpen} api={giftPage} childFirstName={firstName} />
      )}
      {/* Mounted only while open, so nothing from an invite outlives the sheet (FR-022). */}
      {canInvite && giftPage.page && inviteFor && (inviteFor === "page" || inviteEvent) && (
        <InviteComposer
          key={inviteFor}
          open
          onOpenChange={(o) => !o && setInviteFor(null)}
          displayName={giftPage.page.display_name}
          pageUrl={giftPage.page.url}
          event={inviteEvent}
        />
      )}
    </section>
  );
}
