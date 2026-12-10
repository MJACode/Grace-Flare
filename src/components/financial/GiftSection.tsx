import { useEffect, useState } from "react";
import { Gift as GiftIcon, Plus, Send, Settings2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PremiumGate } from "@/components/PremiumGate";
import { AddGiftDialog } from "@/components/financial/AddGiftDialog";
import { GiftDetailSheet } from "@/components/financial/GiftDetailSheet";
import { GiftLog } from "@/components/financial/GiftLog";
import { GiftPageSheet } from "@/components/financial/GiftPageSheet";
import { InviteComposer } from "@/components/financial/InviteComposer";
import { MoveGiftMoneyCard } from "@/components/financial/MoveGiftMoneyCard";
import { useChildOwnerPremium } from "@/hooks/usePremium";
import { useGiftPage, type GiftPage } from "@/hooks/useGiftPage";
import { useGifts } from "@/hooks/useGifts";
import { formatCents, GIFT_PAGES_LIVE, isNewGift, type Gift } from "@/lib/gifts";

interface GiftSectionProps {
  child: { id: string; name: string; parent_id: string };
  /** The 529's saved contribution link, for the "move gift money" card. */
  contributionUrl?: string | null;
}

function pageStatus(page: GiftPage, hasPlus: boolean): string {
  if (!hasPlus) return "Closed while Flare+ is off. Your gifts are kept.";
  return page.is_active ? "On. Anyone with the link can leave a gift." : "Off. The link shows the page as closed.";
}

/** Gifts from family (spec 003). Flare+; the log stays readable after a lapse. */
export function GiftSection({ child, contributionUrl }: GiftSectionProps) {
  const firstName = child.name.split(" ")[0] || child.name;
  const gifts = useGifts(child.id);
  const giftPage = useGiftPage(child.id);
  const { isChildOwnerPremium: hasPlus, isLoading: plusLoading } = useChildOwnerPremium(child.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pageSheetOpen, setPageSheetOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const selected = gifts.gifts.find((g) => g.id === selectedId) ?? null;
  const editing = gifts.gifts.find((g) => g.id === editingId) ?? null;
  const { summary } = gifts;
  // Invites only for a page that's on and while Flare+ is active (US6 scenario 5).
  const canInvite = GIFT_PAGES_LIVE && hasPlus && !!giftPage.page?.is_active;
  useEffect(() => {
    if (!canInvite) setInviteOpen(false);
  }, [canInvite]);

  const openGift = (gift: Gift) => {
    setSelectedId(gift.id);
    if (hasPlus && isNewGift(gift)) gifts.markViewed.mutate(gift.id);
  };

  if (gifts.isLoading || giftPage.isLoading || plusLoading) {
    return (
      <section className="space-y-3" aria-busy>
        <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
        <Skeleton className="h-24 rounded-2xl" />
      </section>
    );
  }

  if (gifts.isError || giftPage.isError) {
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
              }}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  const hasData = gifts.gifts.length > 0 || !!giftPage.page;

  // Free family with nothing saved: one card that explains gifting.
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

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg">Gifts for {firstName}</h2>
          {(summary.yearTotalCents > 0 || summary.newCount > 0 || summary.pendingCents > 0) && (
            <p className="text-sm text-muted-foreground">
              {[
                summary.yearTotalCents > 0 ? `${formatCents(summary.yearTotalCents)} received in ${summary.year}` : null,
                summary.newCount > 0 ? `${summary.newCount} new` : null,
                summary.pendingCents > 0 ? `${formatCents(summary.pendingCents)} to confirm` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        {hasPlus && (
          <Button variant="outline" size="sm" className="touch-target shrink-0" onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        )}
      </div>

      {GIFT_PAGES_LIVE && (giftPage.page || hasPlus) && (
        <Card className="border-0 bg-finance-bg">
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
              <Button variant="outline" className="touch-target w-full bg-background" onClick={() => setInviteOpen(true)}>
                <Send className="w-4 h-4 mr-2" /> Send an invite
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <MoveGiftMoneyCard unmovedCents={summary.unmovedCents} childFirstName={firstName} contributionUrl={contributionUrl} />

      {gifts.gifts.length > 0 ? (
        <Card className="border-0">
          <CardContent className="px-4 py-1">
            <GiftLog gifts={gifts.gifts} onOpen={openGift} />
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
          Adding and changing gifts is part of Flare+. Everything you've saved stays here.
        </p>
      )}

      <GiftDetailSheet
        gift={selected}
        onOpenChange={(o) => !o && setSelectedId(null)}
        api={gifts}
        canEdit={hasPlus}
        onEdit={(g) => setEditingId(g.id)}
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
        />
      )}
      {GIFT_PAGES_LIVE && hasPlus && (
        <GiftPageSheet open={pageSheetOpen} onOpenChange={setPageSheetOpen} api={giftPage} childFirstName={firstName} />
      )}
      {/* Mounted only while open, so nothing from an invite outlives the sheet (FR-022). */}
      {canInvite && giftPage.page && inviteOpen && (
        <InviteComposer
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          displayName={giftPage.page.display_name}
          pageUrl={giftPage.page.url}
        />
      )}
    </section>
  );
}
