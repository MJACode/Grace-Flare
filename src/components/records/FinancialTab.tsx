import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useChildren } from "@/hooks/useChildren";
import { useCurrentRoleQuery } from "@/hooks/useCurrentRole";
import { useFinanceAccounts, type FinderAnswers } from "@/hooks/useFinanceAccounts";
import { useGifts } from "@/hooks/useGifts";
import { useChildOwnerPremium } from "@/hooks/usePremium";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AccountFinder } from "@/components/financial/AccountFinder";
import { AccountCard, NOT_ADVICE, SkippedAccountRow } from "@/components/financial/AccountCard";
import { AccountDetailsSheet } from "@/components/financial/AccountDetailsSheet";
import { GiftSection } from "@/components/financial/GiftSection";
import { GIFTABLE_ACCOUNTS, getAccountOption, type AccountKey } from "@/lib/accountOptions";
import {
  DEFAULT_ORDER,
  MAX_RECOMMENDATIONS,
  eligibilityDate,
  isTrumpEligible,
  rankAccounts,
} from "@/lib/accountFinder";
import { formatCents } from "@/lib/gifts";
import { cn } from "@/lib/utils";

type Child = NonNullable<ReturnType<typeof useChildren>["activeChild"]>;

export function FinancialTab() {
  const { activeChild } = useChildren();
  const { role, isResolved } = useCurrentRoleQuery(activeChild?.id);
  const finance = useFinanceAccounts(activeChild?.id);

  if (!activeChild) return null;

  if (isResolved && (role === "caregiver" || role === "viewer")) {
    return <p className="text-sm text-muted-foreground">Baby Future Fund is shared with parents and co-parents only.</p>;
  }

  const url529 = finance.details.get("529")?.contributionUrl ?? null;

  return (
    <div className="space-y-8">
      <GiftSection key={`gifts-${activeChild.id}`} child={activeChild} contributionUrl={url529} />
      <AccountsSection key={activeChild.id} child={activeChild} finance={finance} />
    </div>
  );
}

function AccountsSection({ child, finance }: { child: Child; finance: ReturnType<typeof useFinanceAccounts> }) {
  const firstName = child.name.split(" ")[0] || child.name;
  const isExpected = child.is_expected ?? false;
  const eligibleOn = eligibilityDate(child);
  const trumpEligible = isTrumpEligible(eligibleOn);
  const gifts = useGifts(child.id);
  const { isChildOwnerPremium: hasPlus } = useChildOwnerPremium(child.id);

  const [editing, setEditing] = useState(false);
  // Shown straight away so the list never waits on the save round-trip.
  const [answered, setAnswered] = useState<FinderAnswers | null>(null);
  const [skippedOpen, setSkippedOpen] = useState(false);
  const [detailsFor, setDetailsFor] = useState<AccountKey | null>(null);

  if (finance.finderLoading) {
    return <p className="text-sm text-muted-foreground">Loading your accounts…</p>;
  }

  const lastAnswers = answered ?? finance.finder;
  const answers = editing ? null : lastAnswers;
  const ranked = answers
    ? rankAccounts({
        eligibilityDate: eligibleOn,
        goal: answers.goal,
        controlOk: answers.controlOk,
        citizenSsn: answers.citizenSsn,
        childName: firstName,
      })
    : DEFAULT_ORDER.map((key) => ({ key, reason: undefined }));

  const toLookInto = ranked.filter((r) => !finance.opened.has(r.key) && !finance.skipped.has(r.key));
  const opened = ranked.filter((r) => finance.opened.has(r.key));
  const skipped = ranked.filter((r) => finance.skipped.has(r.key));
  const busy =
    finance.markOpened.isPending || finance.markSkipped.isPending || finance.restore.isPending;

  const complete = (next: FinderAnswers) => {
    setAnswered(next);
    setEditing(false);
    finance.saveFinder.mutate(next);
  };

  const markOpened = (key: AccountKey) =>
    finance.markOpened.mutate(key, {
      onSuccess: () => {
        if (finance.redesignReady && GIFTABLE_ACCOUNTS.includes(key)) setDetailsFor(key);
      },
    });

  const trumpHighlight = (isOpened: boolean) => {
    if (!isOpened) {
      return trumpEligible && answers?.citizenSsn !== "no" ? "$1,000 Treasury deposit" : undefined;
    }
    const showTotal = hasPlus || gifts.gifts.length > 0;
    return (
      <>
        <p>
          {showTotal
            ? `Family gifts this year: ${formatCents(gifts.summary.yearTotalCents)} recorded of the $5,000 cap`
            : "Family can add up to $5,000 a year in total"}
        </p>
        <p className="text-xs font-normal text-muted-foreground">
          {showTotal ? "A guide. Gifts made outside Grace Flare aren't counted." : "A guide to the yearly cap."}
        </p>
      </>
    );
  };

  const renderCard = (entry: { key: AccountKey; reason?: string }, index: number) => {
    const key = entry.key;
    const isOpened = finance.opened.has(key);
    const option = getAccountOption(key);
    const recommended = !!answers && !isOpened && index < MAX_RECOMMENDATIONS;
    return (
      <AccountCard
        key={key}
        option={option}
        opened={isOpened}
        statusReady={finance.statusesReady}
        busy={busy}
        onMarkOpened={() => markOpened(key)}
        onSkip={finance.redesignReady ? () => finance.markSkipped.mutate(key) : undefined}
        onUndo={() => finance.restore.mutate(key)}
        // Sponsors show only on the neutral, unranked list (before the finder is
        // answered). Once ranked, every card is a finder result, and Privacy says
        // sponsored links never appear there (founder decision 2026-12-10).
        // Gated on lastAnswers so they stay hidden while answers are being changed.
        sponsor={lastAnswers ? undefined : finance.sponsors.get(key)}
        sponsorsSettled={finance.sponsorsSettled}
        highlight={key === "trump" ? trumpHighlight(isOpened) : undefined}
        reason={entry.reason}
        recommendation={
          recommended ? { why: option.why, showFamilyLine: answers?.familyContributes ?? false } : undefined
        }
        details={finance.details.get(key)}
        onEditDetails={
          isOpened && finance.redesignReady && GIFTABLE_ACCOUNTS.includes(key) ? () => setDetailsFor(key) : undefined
        }
      />
    );
  };

  const decided = opened.length + skipped.length;

  return (
    <section className="space-y-4" aria-label={`Accounts for ${firstName}`}>
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg">Accounts for {firstName}</h2>
            {finance.statusesReady && (
              <p className="text-sm text-muted-foreground">
                {decided} of {ranked.length} decided
              </p>
            )}
          </div>
          {answers && (
            <Button
              variant="ghost"
              className="touch-target shrink-0 text-primary"
              onClick={() => setEditing(true)}
            >
              Change answers
            </Button>
          )}
        </div>
        {answers && (
          <p className="text-sm text-muted-foreground">
            {isExpected
              ? "Sorted using only your due date and your four answers, not your income, taxes or state. You can open these once your baby is born."
              : `Sorted using only ${firstName}'s birthday and your four answers, not your income, taxes or state.`}
          </p>
        )}
      </div>

      {!answers && (
        <AccountFinder
          childName={firstName}
          isExpected={isExpected}
          onComplete={complete}
          onCancel={editing && lastAnswers ? () => setEditing(false) : undefined}
        />
      )}

      {toLookInto.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">To look into</h3>
          {toLookInto.map(renderCard)}
        </div>
      )}

      {opened.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">Opened</h3>
          {opened.map((entry) => renderCard(entry, Infinity))}
        </div>
      )}

      {skipped.length > 0 && (
        <Collapsible open={skippedOpen} onOpenChange={setSkippedOpen}>
          <CollapsibleTrigger className="flex items-center justify-between w-full touch-target">
            <span className="font-semibold text-sm">Not for us ({skipped.length})</span>
            <ChevronDown
              className={cn("w-4 h-4 text-muted-foreground transition-transform duration-200", skippedOpen && "rotate-180")}
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 pt-1">
            {skipped.map(({ key }) => (
              <SkippedAccountRow
                key={key}
                option={getAccountOption(key)}
                disabled={busy || !finance.statusesReady}
                onRestore={() => finance.restore.mutate(key)}
              />
            ))}
          </CollapsibleContent>
        </Collapsible>
      )}

      <p className="text-xs text-muted-foreground">{NOT_ADVICE}</p>

      <AccountDetailsSheet
        accountKey={detailsFor}
        accountName={detailsFor ? getAccountOption(detailsFor).name : ""}
        initial={detailsFor ? finance.details.get(detailsFor) : undefined}
        saving={finance.saveDetails.isPending}
        onOpenChange={(o) => !o && setDetailsFor(null)}
        onSave={(details) =>
          detailsFor &&
          finance.saveDetails.mutate({ accountKey: detailsFor, ...details }, { onSuccess: () => setDetailsFor(null) })
        }
      />
    </section>
  );
}
