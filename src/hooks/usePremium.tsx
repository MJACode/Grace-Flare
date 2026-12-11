import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Bot,
  Carrot,
  Ear,
  FileText,
  Gift,
  Hand,
  LineChart,
  MessageCircle,
  Sparkles,
  Stethoscope,
  ToyBrick,
  Users,
  type LucideIcon,
} from "lucide-react";
import { SOLIDS_PATH } from "@/lib/feedingRoutes";
import { SIGNS_PROGRAM_ENABLED } from "@/lib/signsPromo";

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
 * Display name of every Flare+ feature: /upgrade, the paywall, UpgradeSheet and
 * PremiumGate all read it. Partner access, log edits and history are never
 * paywalled, so no name or copy here may imply basic partner sync is paid.
 */
export const PREMIUM_FEATURES = {
  "predictions": "Nap & feed predictions",
  "cry-analysis": "Cry insights",
  "growth-analytics": "Detailed growth analytics",
  "multi-caregiver": "Up to four partner seats",
  "exports": "PDF reports & exports",
  "ai-assistant": "Connect your own AI assistant",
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
    sub: "Your free plan includes one partner seat, synced live. Flare+ makes room for four: a co-parent, nanny, or grandparents.",
  },
  "exports": {
    headline: "Checkup-ready in one tap.",
    sub: "Generate PDF reports for pediatrician visits with all logs and notes.",
  },
  "ai-assistant": {
    headline: "Ask your own AI about your baby's day.",
    sub: "Connect Claude, ChatGPT or Grok so it can read your tracked logs over a secure, read-only connection.",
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

export interface FeatureGuideEntry {
  icon: LucideIcon;
  /** One line on what it does, written for a parent who already has it. */
  description: string;
  /** Where it lives, in the app's own nav words. Null when it has no single place. */
  where: string | null;
  route: string | null;
  /** Profile's daily tip. Null keeps the feature out of the rotation. */
  tip: string | null;
  /** False hides it from /upgrade: not built yet, or listing it would imply a free-plan limit that doesn't exist. */
  showOnUpgrade: boolean;
}

/** What each Flare+ feature is and where to find it: /upgrade's list and Profile's tip. */
export const FEATURE_GUIDE: Record<PremiumFeature, FeatureGuideEntry> = {
  "predictions": {
    icon: Sparkles,
    description: "Your baby's next nap and feed, estimated from your own logs.",
    where: "Home",
    route: "/dashboard",
    tip: "Tip: Nap and feed predictions show in Sleep Coach and Feed Coach",
    showOnUpgrade: true,
  },
  "cry-analysis": {
    icon: Ear,
    description: "Hints from the sound of your baby's cry: hunger, tiredness, or discomfort.",
    where: "More → Cry insights",
    route: "/dashboard/cry-analyzer",
    tip: "Tip: Get a hint about a cry under More → Cry insights",
    showOnUpgrade: true,
  },
  "growth-analytics": {
    icon: LineChart,
    description: "WHO growth percentiles (birth–2 yrs) and growth trends over time.",
    where: "More → Growth",
    route: "/dashboard/growth",
    tip: "Tip: Growth percentiles are under More → Growth",
    showOnUpgrade: true,
  },
  "multi-caregiver": {
    icon: Users,
    description: "Room for up to four people beyond you, like a co-parent, nanny, or grandparents. Your free plan includes one.",
    where: "Profile → Partner Access",
    route: "/dashboard/profile",
    tip: "Tip: Invite a co-parent or sitter under Profile → Partner Access",
    showOnUpgrade: true,
  },
  "exports": {
    icon: FileText,
    description: FEATURE_HOOK["exports"].sub,
    where: "Profile → Custom Report",
    route: "/dashboard/profile",
    tip: "Tip: PDF reports for checkups are under Profile → Custom Report",
    showOnUpgrade: true,
  },
  "ai-assistant": {
    icon: Bot,
    description: FEATURE_HOOK["ai-assistant"].sub,
    where: "More → AI Assistant",
    route: "/dashboard/ai-assistant",
    tip: "Tip: Connect Claude, ChatGPT or Grok under More → AI Assistant",
    showOnUpgrade: true,
  },
  "speech-class": {
    icon: MessageCircle,
    description: "A guided 7-day plan built from your Word Journal, one small activity a day, from 9 months.",
    where: "Milestones",
    route: "/dashboard/milestones",
    tip: "Tip: Speech Class opens under Milestones from 9 months",
    showOnUpgrade: true,
  },
  "visit-prep-ai": {
    icon: Stethoscope,
    description: "Pediatrician questions drafted from your baby's sleep, feeding, and growth logs, for every visit.",
    where: "The stethoscope at the top of any screen",
    route: null,
    tip: "Tip: Visit prep is the stethoscope button at the top of the screen",
    showOnUpgrade: true,
  },
  "activity-library": {
    icon: ToyBrick,
    description: FEATURE_HOOK["activity-library"].sub,
    where: "Milestones → Activities",
    route: "/dashboard/milestones?tab=activities",
    tip: "Tip: The Activity Library is under Milestones → Activities",
    showOnUpgrade: true,
  },
  "baby-signs": SIGNS_PROGRAM_ENABLED
    ? {
        icon: Hand,
        description: FEATURE_HOOK["baby-signs"].sub,
        where: "Milestones → Activities → Sign Language",
        route: "/dashboard/signs",
        tip: "Tip: Sign Language is under Milestones → Activities",
        showOnUpgrade: true,
      }
    : {
        icon: Hand,
        description: "An ASL-based sign program, coming soon to Flare+.",
        where: null,
        route: null,
        tip: null,
        showOnUpgrade: true,
      },
  "meal-plan": {
    icon: Carrot,
    description: "A new plan of solids ideas each week, matched to your baby's age, feeding style, and the allergens you've introduced.",
    where: "Food → Solids",
    route: SOLIDS_PATH,
    tip: "Tip: Weekly meal plans are under Food → Solids",
    showOnUpgrade: true,
  },
  "gifting": {
    icon: Gift,
    description: "Share one link so family can leave a message and give, then track every gift until it's in your child's account.",
    where: "More → Baby Future Fund",
    route: "/dashboard/financial",
    tip: "Tip: Your gift page is under More → Baby Future Fund",
    showOnUpgrade: true,
  },
};

/** The features /upgrade lists, in PREMIUM_FEATURES order. */
export const UPGRADE_FEATURES = (Object.keys(FEATURE_GUIDE) as PremiumFeature[]).filter(
  (key) => FEATURE_GUIDE[key].showOnUpgrade,
);

/** The short list UpgradeSheet and the paid paywall lead with, in this order. */
export const FLARE_PLUS_HIGHLIGHTS: PremiumFeature[] = [
  "predictions",
  "visit-prep-ai",
  "cry-analysis",
  "growth-analytics",
  "exports",
  "multi-caregiver",
];

const FEATURE_TIPS = (Object.keys(FEATURE_GUIDE) as PremiumFeature[])
  .map((key) => FEATURE_GUIDE[key].tip)
  .filter((tip): tip is string => tip !== null);

/** One tip per local calendar day, so it holds steady within a day and across re-renders. */
export function featureTipForDay(date: Date): string {
  const localDay = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return FEATURE_TIPS[localDay % FEATURE_TIPS.length];
}
