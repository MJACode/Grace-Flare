import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppLoadingScreen } from "@/components/AppLoadingScreen";
import {
  hasSeenSignupConsent,
  isSignupConsentExemptPath,
  markSignupConsentSeen,
  needsSignupConsentCheck,
} from "@/lib/signupConsent";

/**
 * A Google/Apple account is created before its owner agrees to the Terms; the
 * agreement card lives on /auth. This sends such a session back there from any
 * other route, so closing the app at the card and reopening can't skip it.
 */
export function SignupConsentGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  const userId = session?.user.id ?? null;
  const exempt = isSignupConsentExemptPath(location.pathname);
  const seen = userId !== null && hasSeenSignupConsent(userId);
  const check = !!session && !exempt && !seen && needsSignupConsentCheck(session);

  const consent = useQuery({
    queryKey: ["signup-consent", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("data_consent_given_at")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      const given = !!data?.data_consent_given_at;
      if (given) markSignupConsentSeen(userId!);
      return given;
    },
    enabled: check,
    // One attempt, like Auth.tsx: an offline failure must settle into the
    // card rather than leave the loading screen up while retries pause.
    retry: false,
    networkMode: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (!check || consent.data === true) return <>{children}</>;
  if (consent.isPending || consent.isFetching) return <AppLoadingScreen />;

  // A failed read is treated as "not agreed", matching Auth.tsx: the card asks
  // again, and for an account that already agreed its RPC is a no-op.
  try {
    localStorage.setItem("post_login_redirect", location.pathname + location.search);
  } catch {
    // Storage unavailable: Auth falls back to /dashboard.
  }
  return <Navigate to="/auth" replace />;
}
