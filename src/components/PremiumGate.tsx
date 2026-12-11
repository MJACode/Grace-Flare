import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import {
  usePremium,
  useChildOwnerPremium,
  type PremiumFeature,
  PREMIUM_FEATURES,
  FEATURE_HOOK,
  FLARE_PLUS_CTA,
} from "@/hooks/usePremium";
import { useChildren } from "@/hooks/useChildren";
import { useCurrentRoleQuery } from "@/hooks/useCurrentRole";

interface PremiumGateProps {
  feature: PremiumFeature;
  children: ReactNode;
  /** Optional label override (defaults to PREMIUM_FEATURES[feature]). */
  label?: string;
  /** Optional teaser body override (defaults to FEATURE_HOOK[feature].sub). */
  description?: string;
  /** Hide entirely on free tier (used for inline rows we don't want to tease). */
  hideOnFree?: boolean;
}

/**
 * Wraps premium content. On premium, renders children unchanged. On free tier,
 * replaces them with a compact teaser card that links to /upgrade — the
 * children are never rendered, blurred or otherwise.
 */
export function PremiumGate({
  feature,
  children,
  label,
  description,
  hideOnFree = false,
}: PremiumGateProps) {
  const { isPremium, isLoading } = usePremium();
  const { activeChild } = useChildren();
  const { role, isResolved, caregiverCoach } = useCurrentRoleQuery(activeChild?.id);
  // Only predictions inherit the family's plan: they're local math. Every other
  // feature calls an AI edge function billed against the caller's own sub.
  const inheritsFamilyPlan = feature === "predictions";
  // For a caregiver, predictions are the "sleep & feed coach": the owner turns
  // it on per seat and it runs on the owner's Flare+. The caregiver's own sub
  // doesn't count, so a parent who chose "Log only" gets log only.
  const caregiverCoachGate = inheritsFamilyPlan && isResolved && role === "caregiver";
  const { isChildOwnerPremium, isLoading: familyLoading } = useChildOwnerPremium(activeChild?.id, {
    enabled: inheritsFamilyPlan && (caregiverCoachGate ? caregiverCoach : !isLoading && !isPremium),
  });

  if (caregiverCoachGate) {
    // Never pitched to a caregiver: no upsell, and nothing while the owner's plan loads.
    return caregiverCoach && isChildOwnerPremium ? <>{children}</> : null;
  }

  // Nothing while the plan loads. Rendering children here would show a free
  // account the Flare+ content for a beat before the teaser replaces it. On
  // native the plan is in the persisted offline cache, so this only blanks on
  // first launch; on web it blanks briefly on every page load.
  if (isLoading || familyLoading) return null;
  if (isPremium || (inheritsFamilyPlan && isChildOwnerPremium)) return <>{children}</>;
  // A caregiver isn't the one who'd pay for Flare+, so never pitch it to them.
  if (hideOnFree || (isResolved && role === "caregiver")) return null;

  return (
    <Link
      to="/upgrade"
      state={{ feature }}
      className="touch-target block w-full rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left active:scale-[0.99] transition-transform"
    >
      <span className="flex items-center gap-2 mb-1">
        <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden />
        <span className="text-xs font-bold uppercase tracking-wide text-primary">
          {label ?? PREMIUM_FEATURES[feature]}
        </span>
      </span>
      <span className="block text-sm text-foreground/80 leading-snug">
        {description ?? FEATURE_HOOK[feature].sub}
      </span>
      <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
        {FLARE_PLUS_CTA} <span aria-hidden>→</span>
      </span>
    </Link>
  );
}
