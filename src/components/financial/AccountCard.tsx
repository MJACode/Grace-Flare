import { useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ExternalLink, Pencil } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import type { AccountOption } from "@/lib/accountOptions";
import type { AccountDetails, FinanceSponsor } from "@/hooks/useFinanceAccounts";

export const NOT_ADVICE =
  "Educational, not financial or tax advice. For your situation, check with a tax professional or financial advisor.";

interface AccountCardProps {
  option: AccountOption;
  opened: boolean;
  /** False until the opened-status query has loaded, so the toggle never flips under the parent's thumb. */
  statusReady: boolean;
  busy: boolean;
  onMarkOpened: () => void;
  /** Omitted while "Not for us" can't be saved yet. */
  onSkip?: () => void;
  onUndo: () => void;
  sponsor: FinanceSponsor | undefined;
  sponsorsSettled: boolean;
  /** A short callout under the name, e.g. the $1,000 claim for an eligible child. */
  highlight?: ReactNode;
  /** The finder's one-line reason for this account's place in the list. */
  reason?: string;
  /** Present when this card is one of the finder's top picks. */
  recommendation?: { why: string; showFamilyLine: boolean };
  /** Saved "how family can give" details, on an opened account. */
  details?: AccountDetails;
  /** Present when family details can be added or edited for this account. */
  onEditDetails?: () => void;
}

function detailsSummary(details: AccountDetails | undefined): string | null {
  if (!details) return null;
  const parts = [
    details.planName,
    details.giftCode ? "gift code saved" : null,
    details.contributionUrl ? "contribution link saved" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export function AccountCard({
  option,
  opened,
  statusReady,
  busy,
  onMarkOpened,
  onSkip,
  onUndo,
  sponsor,
  sponsorsSettled,
  highlight,
  reason,
  recommendation,
  details,
  onEditDetails,
}: AccountCardProps) {
  const [explainerOpen, setExplainerOpen] = useState(false);
  const Icon = option.icon;
  const saved = detailsSummary(details);

  return (
    <Card className={cn("border-0", recommendation ? "bg-finance-bg" : "bg-card")}>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-finance/15 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5 text-finance" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm flex flex-wrap items-center gap-x-2">
              {option.name}
              {opened && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  Opened <CheckCircle2 className="w-4 h-4 text-finance" aria-hidden />
                </span>
              )}
            </p>
            {highlight && <div className="text-sm font-semibold text-foreground mt-0.5">{highlight}</div>}
            {reason && <p className="text-sm mt-0.5">{reason}</p>}
            <p className="text-xs text-muted-foreground mt-0.5">{option.summary}</p>
          </div>
        </div>

        {recommendation && (
          <div className="space-y-2 text-sm">
            <p className="leading-relaxed">{recommendation.why}</p>
            <div>
              <p className="text-xs font-semibold text-muted-foreground">What you'll need</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {option.whatYouNeed.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <p>
              <span className="text-xs font-semibold text-muted-foreground">Time to open: </span>
              {option.timeToOpen}
            </p>
            {recommendation.showFamilyLine && (
              <p>
                <span className="text-xs font-semibold text-muted-foreground">Family can help: </span>
                {option.familyLine}
              </p>
            )}
          </div>
        )}

        {/* The neutral link always shows (FR-017); the sponsor only on list cards, before the account is opened (FR-017a). */}
        <OpenAction option={option} sponsor={!recommendation && !opened && sponsorsSettled ? sponsor : undefined} />

        {opened ? (
          <div className="space-y-1">
            {(saved || onEditDetails) && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3">
                <p className="text-sm min-w-0 truncate py-2">
                  {saved ?? <span className="text-muted-foreground">Add how family can give to it</span>}
                </p>
                {onEditDetails && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="touch-target shrink-0 text-primary"
                    aria-label={saved ? `Edit ${option.name} details` : `Add ${option.name} details`}
                    onClick={onEditDetails}
                  >
                    <Pencil className="w-4 h-4" /> {saved ? "Edit" : "Add"}
                  </Button>
                )}
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="touch-target text-muted-foreground -ml-2"
              disabled={busy || !statusReady}
              onClick={onUndo}
            >
              Undo
            </Button>
          </div>
        ) : (
          <div className={cn("grid gap-2", onSkip && "grid-cols-2")}>
            <Button
              className="touch-target"
              aria-label={`I opened this: ${option.name}`}
              disabled={busy || !statusReady}
              onClick={onMarkOpened}
            >
              I opened this
            </Button>
            {onSkip && (
              <Button
                variant="ghost"
                className="touch-target"
                aria-label={`Not for us: ${option.name}`}
                disabled={busy || !statusReady}
                onClick={onSkip}
              >
                Not for us
              </Button>
            )}
          </div>
        )}

        <Collapsible open={explainerOpen} onOpenChange={setExplainerOpen}>
          <CollapsibleTrigger className="flex items-center justify-between w-full touch-target text-sm font-semibold text-foreground">
            How it works
            <ChevronDown
              className={cn("w-4 h-4 text-finance transition-transform duration-200", explainerOpen && "rotate-180")}
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 pt-1 text-sm">
            <ExplainerRow label="What it's for">{option.explainer.whatItsFor}</ExplainerRow>
            <ExplainerRow label="Key 2026 figures">
              <ul className="list-disc pl-5 space-y-0.5">
                {option.explainer.figures.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </ExplainerRow>
            <ExplainerRow label="Who controls the money">{option.explainer.control}</ExplainerRow>
            <ExplainerRow label="Keep in mind">{option.explainer.keepInMind}</ExplainerRow>
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Sources</p>
              <ul className="space-y-0.5">
                {option.sources.map((s) => (
                  <li key={s.url + s.label}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[48px] text-sm font-semibold text-primary hover:underline"
                    >
                      {s.label} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-muted-foreground">{NOT_ADVICE}</p>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}

function ExplainerRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

// The sponsor URL is used verbatim: nothing about the child, the account or the
// device is appended (spec FR-016). The Trump Account never carries a sponsor:
// the deposit is free to claim from the government.
function OpenAction({ option, sponsor }: { option: AccountOption; sponsor: FinanceSponsor | undefined }) {
  const howToOpen = (
    <Button asChild variant="secondary" className="w-full touch-target">
      <a href={option.howToOpen.url} target="_blank" rel="noopener noreferrer">
        How to open <ExternalLink />
      </a>
    </Button>
  );
  if (!sponsor || option.key === "trump") return howToOpen;

  const firm = sponsor.firm_name;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button asChild variant="outline" className="flex-1 min-w-0 touch-target">
          <a
            href={sponsor.cta_url}
            target="_blank"
            rel="noopener noreferrer sponsored"
            aria-label={`${sponsor.cta_label}, ad, opens ${firm} website`}
          >
            <span className="truncate">{sponsor.cta_label}</span> <ExternalLink />
          </a>
        </Button>
        <span className="shrink-0 rounded-md border border-border px-2 py-1 text-xs font-semibold text-foreground">
          Ad
        </span>
      </div>
      <p className="text-xs text-muted-foreground leading-snug">
        {`Paid ad from ${firm}. Grace Flare is paid for this placement and hasn't reviewed ${firm} or its products. Investing involves risk, including possible loss of money. Ads never change which accounts we suggest.` +
          (sponsor.disclosure ? " " + sponsor.disclosure : "")}
      </p>
      {howToOpen}
    </div>
  );
}

/** A "Not for us" account, inside the collapsed group. */
export function SkippedAccountRow({
  option,
  disabled,
  onRestore,
}: {
  option: AccountOption;
  disabled: boolean;
  onRestore: () => void;
}) {
  const Icon = option.icon;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-card px-4 py-1">
      <Icon className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden />
      <p className="flex-1 min-w-0 text-sm font-semibold truncate">{option.name}</p>
      <Button
        variant="ghost"
        size="sm"
        className="touch-target shrink-0 text-primary"
        aria-label={`Bring back ${option.name}`}
        disabled={disabled}
        onClick={onRestore}
      >
        Bring back
      </Button>
    </div>
  );
}
