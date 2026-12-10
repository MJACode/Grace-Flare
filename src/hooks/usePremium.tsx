import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type Tier = "free" | "plus";
export type Status = "inactive" | "trialing" | "active" | "past_due" | "canceled" | "expired";

interface Subscription {
  tier: Tier;
  status: Status;
  current_period_end: string | null;
  trial_ends_at: string | null;
}

/**
 * v1 ships Flare+ free to every account (subscriptions.provider = 'early_access')
 * with no purchase flow. While true, no surface shows a price, a trial, or a
 * purchase button; /upgrade renders the early-access state. Flip to false when
 * in-app purchase lands and the paid paywall comes back as it was.
 */
export const FLARE_PLUS_EARLY_ACCESS = true;

/** Label for the small "see what Flare+ adds" CTAs on gated cards. */
export const FLARE_PLUS_CTA = FLARE_PLUS_EARLY_ACCESS ? "See Flare+" : "Try free for 7 days";

/**
 * Single source of truth for premium gating.
 *
 * `isPremium` is true when the user has an active or trialing Flare+ sub.
 * Cached for 5 min — webhooks invalidate via `queryClient.invalidateQueries(["subscription"])`.
 */
export function usePremium() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery<Subscription | null>({
    queryKey: ["subscription", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subscriptions")
        .select("tier, status, current_period_end, trial_ends_at")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as Subscription | null) ?? null;
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  const sub = data ?? { tier: "free" as Tier, status: "inactive" as Status, current_period_end: null, trial_ends_at: null };
  const isPremium = sub.tier === "plus" && (sub.status === "active" || sub.status === "trialing");
  const isTrialing = sub.status === "trialing";

  return {
    isPremium,
    isTrialing,
    // Not keyed on provider: comp accounts are Flare+ with provider NULL, and
    // no premium account should see paid-plan wording while the flag is on.
    isEarlyAccess: FLARE_PLUS_EARLY_ACCESS && isPremium,
    tier: sub.tier,
    status: sub.status,
    trialEndsAt: sub.trial_ends_at ? new Date(sub.trial_ends_at) : null,
    periodEndsAt: sub.current_period_end ? new Date(sub.current_period_end) : null,
    isLoading,
  };
}

/**
 * True when the child's owner has Flare+ and the caller can access the child —
 * lets a caregiver on a paying family see client-side premium surfaces.
 * `subscriptions` RLS is own-row only, so usePremium() can't answer this.
 *
 * Any failure (including the RPC not existing yet because the frontend
 * deployed ahead of the migration) resolves to false, once, without retrying.
 */
export function useChildOwnerPremium(childId: string | undefined, { enabled = true }: { enabled?: boolean } = {}) {
  const { user } = useAuth();
  const { data, isLoading } = useQuery<boolean>({
    queryKey: ["child-premium", user?.id, childId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("child_owner_is_premium", { _child_id: childId! });
      if (error) return false;
      return data === true;
    },
    enabled: enabled && !!user && !!childId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  return { isChildOwnerPremium: data === true, isLoading };
}

/**
 * Premium feature flags. Centralizing these makes it trivial to add a feature
 * to the paywall (or remove it during a promo) without grepping the codebase.
 */
export const PREMIUM_FEATURES = {
  "predictions": "Nap & feed predictions",
  "cry-analysis": "Cry clues",
  "growth-analytics": "Detailed growth analytics",
  "multi-caregiver": "Up to four partner seats",
  "expert-library": "Guides library",
  "unlimited-history": "Unlimited log history",
  "exports": "PDF reports & exports",
  "speech-class": "Speech Class — guided weekly practice",
  "visit-prep-ai": "Unlimited AI visit prep",
  "activity-library": "Activity Library & weekly play plans",
  "baby-signs": "Sign Language — ASL-based program",
  "meal-plan": "Weekly solids meal plans",
  "gifting": "Gift page & gift log",
} as const;

export type PremiumFeature = keyof typeof PREMIUM_FEATURES;

/** Per-feature pitch: UpgradeSheet leads with it, PremiumGate's teaser reuses `sub`. */
export const FEATURE_HOOK: Record<PremiumFeature, { headline: string; sub: string }> = {
  "predictions": {
    headline: "Know when she'll need her next nap.",
    sub: "Your baby's next nap and feed, estimated from your own logs. The more you log, the sharper it gets.",
  },
  "cry-analysis": {
    headline: "What is she trying to tell you?",
    sub: "Hints from the sound of your baby's cry — could be hunger, tiredness, or discomfort. You know your baby best.",
  },
  "growth-analytics": {
    headline: "Full WHO percentile charts.",
    sub: "WHO growth percentiles (birth–2 yrs), growth trends, and PDFs to share at checkups.",
  },
  "multi-caregiver": {
    headline: "Bring your sitter in too.",
    sub: "Your free plan includes one person beyond you. Flare+ makes room for four — co-parent, nanny, or grandparents — synced in real time.",
  },
  "expert-library": {
    headline: "Guides for the questions you actually have.",
    sub: "Sleep, feeding, and milestones — searchable, ad-free.",
  },
  "unlimited-history": {
    headline: "Every entry, forever.",
    sub: "Flare+ keeps your full log history in view.",
  },
  "exports": {
    headline: "Checkup-ready in one tap.",
    sub: "Generate PDF reports for pediatrician visits with all logs and notes.",
  },
  "speech-class": {
    headline: "A weekly speech practice plan, built for your baby.",
    sub: "Flare+ turns your Word Journal into a guided 7-day plan — one small activity a day, tuned to her age.",
  },
  "visit-prep-ai": {
    headline: "Walk into every checkup with your questions ready.",
    sub: "Flare+ drafts pediatrician questions from your baby's actual sleep, feeding, and growth data — for every visit, as many times as you need.",
  },
  "activity-library": {
    headline: "Know exactly what to play today.",
    sub: "50+ age-matched activities across motor, language, thinking, social, and sensory play — plus a weekly play plan built for your baby.",
  },
  "baby-signs": {
    headline: "Talk with your baby before they can talk.",
    sub: "A staged, ASL-based sign program — 20 signs from MILK to THANK YOU, with progress tracking for every sign your baby learns.",
  },
  "meal-plan": {
    headline: "Fresh meal ideas every week.",
    sub: "Flare+ builds a new weekly plan of solids ideas, matched to your baby's age, feeding style, and the allergens you've introduced.",
  },
  "gifting": {
    headline: "Let family give to your baby's future.",
    sub: "Share one link. Family leaves a message or a short video and sees how to give, and you track every gift until it's in your child's account.",
  },
};
