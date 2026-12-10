import { ArrowRightLeft, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatCents } from "@/lib/gifts";

interface MoveGiftMoneyCardProps {
  unmovedCents: number;
  childFirstName: string;
  /** The 529's saved contribution link, when the parent added one. */
  contributionUrl?: string | null;
}

/** Nudge to move gift money into the child's account. Gone once every gift is marked Moved. */
export function MoveGiftMoneyCard({ unmovedCents, childFirstName, contributionUrl }: MoveGiftMoneyCardProps) {
  if (unmovedCents <= 0) return null;
  const link = contributionUrl?.startsWith("https://") ? contributionUrl : null;
  return (
    <Card className="border-0">
      <CardContent className="p-4 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-finance/15 flex items-center justify-center shrink-0">
          <ArrowRightLeft className="w-5 h-5 text-finance" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{formatCents(unmovedCents)} to move</p>
          <p className="text-xs text-muted-foreground">
            Add it to {childFirstName}'s 529 or savings account from your plan's website, then open each gift and
            mark it Moved.
          </p>
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 min-h-[48px] text-sm font-semibold text-primary hover:underline"
            >
              Add it on your plan's site <ExternalLink className="w-3.5 h-3.5" aria-hidden />
            </a>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
