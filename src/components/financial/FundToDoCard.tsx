import { ArrowRightLeft, ChevronRight, CircleCheck, ExternalLink, Heart, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCents, giftToDoCounts, type Gift, type GiftToDoKind } from "@/lib/gifts";

interface FundToDoCardProps {
  gifts: readonly Gift[];
  unmovedCents: number;
  childFirstName: string;
  /** The 529's saved contribution link, when the parent added one. */
  contributionUrl?: string | null;
  onSelect: (kind: GiftToDoKind) => void;
}

function Row({ icon: Icon, label, hint, onClick }: { icon: LucideIcon; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 py-2 text-left touch-target">
      <div className="w-9 h-9 rounded-xl bg-finance/15 flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4 text-finance" aria-hidden />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />
    </button>
  );
}

/** Confirm, thank, move: only the items that have something in them. Gone when there's nothing to do. */
export function FundToDoCard({ gifts, unmovedCents, childFirstName, contributionUrl, onSelect }: FundToDoCardProps) {
  const counts = giftToDoCounts(gifts, unmovedCents);
  if (!counts.confirm && !counts.thank && !counts.moveCents) return null;
  const link = contributionUrl?.startsWith("https://") ? contributionUrl : null;

  return (
    <section aria-labelledby="fund-todo-heading" className="space-y-2">
      <h3 id="fund-todo-heading" className="font-display font-bold text-base">To do</h3>
      <Card className="border-0">
        <CardContent className="px-4 py-1 divide-y divide-border">
          {counts.confirm > 0 && (
            <Row
              icon={CircleCheck}
              label={`Confirm ${counts.confirm} ${counts.confirm === 1 ? "gift" : "gifts"}`}
              hint="Mark each one Received once the money arrives."
              onClick={() => onSelect("confirm")}
            />
          )}
          {counts.thank > 0 && (
            <Row
              icon={Heart}
              label={`Thank ${counts.thank} ${counts.thank === 1 ? "person" : "people"}`}
              hint="Mark a gift Thanked after you say thank you."
              onClick={() => onSelect("thank")}
            />
          )}
          {counts.moveCents > 0 && (
            <div>
              <Row
                icon={ArrowRightLeft}
                label={`Move ${formatCents(counts.moveCents)} to an account`}
                hint={`Add it to ${childFirstName}'s 529 or savings account from your plan's website, then mark each gift Moved.`}
                onClick={() => onSelect("move")}
              />
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-12 inline-flex items-center gap-1 min-h-[48px] text-sm font-semibold text-primary hover:underline"
                >
                  Add it on your plan's site <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                </a>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
