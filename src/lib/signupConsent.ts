import type { Session } from "@supabase/supabase-js";
import { isSocialProvider } from "@/lib/socialAuth";

// Consent can't be withdrawn short of deleting the account (which retires the
// uid), so once the server has confirmed it this device never needs to ask
// again, including on an offline launch.
const CONSENT_SEEN_PREFIX = "consent_ok:";

/** Email/password accounts consent inside the signup form; only Google/Apple accounts can exist without it. */
export function needsSignupConsentCheck(session: Session): boolean {
  return isSocialProvider(session.user.app_metadata?.provider);
}

export function hasSeenSignupConsent(userId: string): boolean {
  try {
    return localStorage.getItem(CONSENT_SEEN_PREFIX + userId) === "1";
  } catch {
    return false;
  }
}

export function markSignupConsentSeen(userId: string): void {
  try {
    localStorage.setItem(CONSENT_SEEN_PREFIX + userId, "1");
  } catch {
    // Storage unavailable: the gate reads the profile again next launch.
  }
}

// Reachable without Terms consent: sign-in itself, the documents being agreed
// to, the rights and consent-confirmation forms, and links opened by people
// who may not have an account yet.
const EXEMPT_PATHS = new Set([
  "/auth",
  "/reset-password",
  "/privacy",
  "/terms",
  "/faq",
  "/subprocessors",
  "/rights-request",
  "/vpc-confirm",
]);
const EXEMPT_PREFIXES = ["/invite/", "/gift/"];

export function isSignupConsentExemptPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return EXEMPT_PATHS.has(path) || EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix));
}
