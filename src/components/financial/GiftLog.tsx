import { format } from "date-fns";
import { Check, ChevronRight, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCents, isNewGift, videoState, type Gift } from "@/lib/gifts";

interface GiftLogProps {
  gifts: readonly Gift[];
  onOpen: (gift: Gift) => void;
}

function statusLine(gift: Gift): string {
  if (gift.moved) return "Moved";
  // A giver tapped "I sent it"; only the parent can say the money arrived.
  if (!gift.received && gift.source === "page") return "To confirm";
  if (gift.thanked) return "Thanked";
  if (gift.received) return "Received";
  return "Not received yet";
}

export function GiftRow({ gift, onOpen }: { gift: Gift; onOpen: (gift: Gift) => void }) {
  const fresh = isNewGift(gift);
  const hasVideo = videoState(gift) === "ready";
  const status = statusLine(gift);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(gift)}
        className="w-full flex items-center gap-3 py-3 text-left touch-target"
      >
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold flex items-center gap-2 min-w-0">
            <span className="truncate">{gift.giver_name}</span>
            {fresh && (
              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">New</span>
            )}
            {hasVideo && <Video className="w-4 h-4 shrink-0 text-muted-foreground" aria-label="Has a video" />}
          </p>
          <p className="text-xs text-muted-foreground">
            {format(new Date(gift.created_at), "MMM d")} ·{" "}
            <span
              className={cn(
                gift.moved && "text-finance font-semibold",
                status === "To confirm" && "text-accent font-semibold",
              )}
            >
              {gift.moved && <Check className="inline w-3 h-3 mr-0.5" />}
              {status}
            </span>
          </p>
        </div>
        {gift.amount_cents != null && (
          <span className="text-sm font-semibold tabular-nums">{formatCents(gift.amount_cents)}</span>
        )}
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>
    </li>
  );
}

export function GiftLog({ gifts, onOpen }: GiftLogProps) {
  return (
    <ul className="divide-y divide-border" aria-label="Gifts">
      {gifts.map((g) => (
        <GiftRow key={g.id} gift={g} onOpen={onOpen} />
      ))}
    </ul>
  );
}
