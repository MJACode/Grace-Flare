import { useState, useEffect } from "react";
import { Navigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useGeoBlock } from "@/hooks/useGeoBlock";
import { peekPendingInvite } from "@/lib/partnerInvite";
import { hasSeenSignupConsent, markSignupConsentSeen, needsSignupConsentCheck } from "@/lib/signupConsent";
import {
  clearOAuthReturnProvider,
  isSocialAuthEnabled,
  isSocialProvider,
  peekOAuthReturnProvider,
  signInWithProvider,
  SOCIAL_PROVIDER_LABEL,
  type SocialProvider,
} from "@/lib/socialAuth";
import { OrDivider, SocialSignInButtons } from "@/components/SocialSignInButtons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Baby, Globe } from "lucide-react";

type View = "login" | "signup" | "forgot" | "pending";

// Email signups: recorded server-side by handle_new_user from signup metadata
// (no session exists yet under "Confirm email"). Google/Apple signups can't
// carry our metadata, so the version waits in localStorage under
// PENDING_CONSENT_KEY until a session exists, then record_signup_consent
// stamps it with the server's clock.
const DATA_CONSENT_VERSION = "1.0";
const PENDING_CONSENT_KEY = "pending_consent_version";
// A web OAuth round trip takes seconds; anything older is an abandoned attempt
// (e.g. Back from the provider page) and must not stamp a later account.
const PENDING_CONSENT_TTL_MS = 15 * 60 * 1000;

type ConsentGate = { userId: string; status: "needed" | "ok" };

function stashPendingConsent(provider: SocialProvider): void {
  localStorage.setItem(
    PENDING_CONSENT_KEY,
    JSON.stringify({ version: DATA_CONSENT_VERSION, provider, at: Date.now() }),
  );
}

function clearPendingConsent(): void {
  try {
    localStorage.removeItem(PENDING_CONSENT_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Reads and always clears the stash. Returns the consent version only when it
 * was ticked for this session's provider within the last 15 minutes.
 */
function takePendingConsent(sessionProvider: SocialProvider, now: number = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(PENDING_CONSENT_KEY);
    clearPendingConsent();
    if (!raw) return null;
    const { version, provider, at } = JSON.parse(raw) as { version?: unknown; provider?: unknown; at?: unknown };
    if (typeof version !== "string" || !version || provider !== sessionProvider || typeof at !== "number") {
      return null;
    }
    return now - at >= 0 && now - at < PENDING_CONSENT_TTL_MS ? version : null;
  } catch {
    // Unavailable storage or a malformed value: the inline card asks instead.
    return null;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "An unexpected error occurred.";
}

function toastReturnError(error: string, errorCode: string | null, provider: SocialProvider | null) {
  if (errorCode === "otp_expired") {
    toast.error("That email link has expired.", {
      description: "Sign in below, or sign up again with the same email to get a new link.",
    });
    return;
  }
  // The parent closed or declined the provider's sign-in page.
  if (provider && error === "access_denied") return;
  if (provider) {
    toast.error(`We couldn't sign you in with ${SOCIAL_PROVIDER_LABEL[provider]}.`, {
      description: "Try again, or use your email and password below.",
    });
    return;
  }
  toast.error("We couldn't finish signing you in.", {
    description: "Open the link from your email again, or sign in below.",
  });
}

export default function Auth() {
  const { session, loading, signOut } = useAuth();
  const geo = useGeoBlock();
  const [view, setView] = useState<View>("login");
  const [verifying, setVerifying] = useState(
    () => !!new URLSearchParams(window.location.search).get("code")
  );
  const [socialPending, setSocialPending] = useState<SocialProvider | null>(null);
  const [consentGate, setConsentGate] = useState<ConsentGate | null>(null);
  const [recordingConsent, setRecordingConsent] = useState(false);
  const socialEnabled = isSocialAuthEnabled();

  useEffect(() => {
    // With social auth off, this effect must behave exactly as it did before it shipped.
    const socialOn = isSocialAuthEnabled();
    const search = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const returnProvider = socialOn ? peekOAuthReturnProvider() : null;

    const returnError = socialOn ? search.get("error") ?? hash.get("error") : null;
    if (returnError) {
      clearOAuthReturnProvider();
      clearPendingConsent();
      toastReturnError(returnError, search.get("error_code") ?? hash.get("error_code"), returnProvider);
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }

    const code = search.get("code");
    if (!code) return;
    clearOAuthReturnProvider();
    supabase.auth.exchangeCodeForSession(code).then(async ({ error }) => {
      // supabase-js already exchanges a same-browser ?code= while it
      // initialises, so this explicit exchange fails whenever that one
      // succeeded. A session means the parent is signed in: nothing to say.
      const signedIn = !error || (socialOn && !!(await supabase.auth.getSession()).data.session);
      if (!signedIn && returnProvider) {
        clearPendingConsent();
        toast.error(`We couldn't finish signing you in with ${SOCIAL_PROVIDER_LABEL[returnProvider]}.`, {
          description: `Tap Continue with ${SOCIAL_PROVIDER_LABEL[returnProvider]} to try again.`,
        });
      } else if (!signedIn) {
        // Supabase's /verify endpoint already flipped email_confirmed_at before
        // redirecting here, so the email is confirmed even when this exchange
        // fails. The common cause is the link being opened on a different
        // browser than the one that initiated signup (e.g. Gmail's in-app
        // browser): PKCE's code_verifier lives in localStorage on the original
        // device, so the exchange can't complete on the opener. Telling the
        // user the link "expired" is wrong and scary — point them at sign-in.
        toast.success("Email confirmed! Please sign in below to continue.");
      }
      setVerifying(false);
      window.history.replaceState({}, "", window.location.pathname);
    });
  }, []);

  // Back from the provider page can restore this page from the bfcache with the
  // spinner still set; nothing is in flight any more.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSocialPending(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const userId = session?.user.id;
  const sessionProvider = session?.user.app_metadata?.provider;
  useEffect(() => {
    if (!userId) return;
    if (!isSocialProvider(sessionProvider)) {
      clearPendingConsent();
      return;
    }
    const pendingVersion = takePendingConsent(sessionProvider);
    let cancelled = false;
    (async () => {
      if (pendingVersion) {
        const { error } = await supabase.rpc("record_signup_consent", { p_version: pendingVersion });
        if (cancelled) return;
        if (!error) {
          markSignupConsentSeen(userId);
          setConsentGate({ userId, status: "ok" });
          return;
        }
        toast.error("We couldn't save your agreement to the Terms.", {
          description: `Tick the box and tap Continue to try again. (${error.message})`,
        });
        setConsentGate({ userId, status: "needed" });
        return;
      }
      // Seen on this device before: lets an offline launch through.
      if (hasSeenSignupConsent(userId)) {
        setConsentGate({ userId, status: "ok" });
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("data_consent_given_at")
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;
      // A failed read shows the card rather than letting an unconsented
      // account through; for an account that already agreed, the RPC is a no-op.
      const agreed = !error && !!data?.data_consent_given_at;
      if (agreed) markSignupConsentSeen(userId);
      setConsentGate({ userId, status: agreed ? "ok" : "needed" });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, sessionProvider]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (view !== "pending") return;
    setResendCooldown(60);
  }, [view]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleResend = async () => {
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      if (error) {
        if (error.message.toLowerCase().includes("rate limit")) {
          toast.error("Too many emails sent — please wait a few minutes before trying again.");
        } else {
          toast.error(error.message);
        }
      } else {
        toast.success("Confirmation email resent! Check your inbox.");
        setResendCooldown(60);
      }
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setResending(false);
    }
  };

  const handleSocial = async (provider: SocialProvider) => {
    setSocialPending(provider);
    let redirecting = false;
    try {
      if (view === "signup" && agreedToTerms) {
        stashPendingConsent(provider);
      } else {
        clearPendingConsent();
      }
      const result = await signInWithProvider(provider);
      redirecting = result === "redirecting";
      if (result === "cancelled") clearPendingConsent();
    } catch (err) {
      clearPendingConsent();
      toast.error(`We couldn't sign you in with ${SOCIAL_PROVIDER_LABEL[provider]}.`, {
        description: `Try again, or use your email and password below. (${errorMessage(err)})`,
      });
    } finally {
      // A web redirect is leaving the page; keep the spinner until it does.
      if (!redirecting) setSocialPending(null);
    }
  };

  const handleRecordConsent = async () => {
    if (!userId) return;
    setRecordingConsent(true);
    try {
      const { error } = await supabase.rpc("record_signup_consent", { p_version: DATA_CONSENT_VERSION });
      if (error) throw error;
      clearPendingConsent();
      markSignupConsentSeen(userId);
      setConsentGate({ userId, status: "ok" });
    } catch (err) {
      toast.error("We couldn't save your agreement to the Terms.", {
        description: `Check your connection and tap Continue again. (${errorMessage(err)})`,
      });
    } finally {
      setRecordingConsent(false);
    }
  };

  if (loading || verifying) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">
          {!verifying
            ? "Loading..."
            : socialEnabled && peekOAuthReturnProvider()
            ? "Signing you in…"
            : "Verifying your email…"}
        </div>
      </div>
    );
  }

  if (session) {
    const gate =
      consentGate?.userId === session.user.id
        ? consentGate.status
        : needsSignupConsentCheck(session)
        ? "checking"
        : "ok";
    if (gate === "checking") {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="animate-pulse text-muted-foreground">Signing you in…</div>
        </div>
      );
    }
    if (gate === "needed") {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background px-4">
          <Card className="w-full max-w-md">
            <CardHeader className="text-center space-y-2">
              <div className="mx-auto w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
                <Baby className="w-6 h-6 text-primary" />
              </div>
              <CardTitle className="font-display text-2xl">One last step</CardTitle>
              <CardDescription>Agree to the Terms and Privacy Policy to finish setting up your account.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {geo.blocked ? (
                <RegionUnavailable />
              ) : geo.loading ? (
                <div className="flex flex-col items-center gap-3 py-6">
                  <div className="animate-pulse text-xs text-muted-foreground">Checking availability…</div>
                </div>
              ) : (
                <>
                  <ConsentFields
                    heading="Before you continue:"
                    checked={agreedToTerms}
                    onCheckedChange={setAgreedToTerms}
                  />
                  <Button
                    className="w-full min-h-[48px]"
                    disabled={!agreedToTerms || recordingConsent}
                    onClick={handleRecordConsent}
                  >
                    {recordingConsent ? "Saving…" : "Continue"}
                  </Button>
                </>
              )}
              <p className="text-center text-sm text-muted-foreground">
                Not you?{" "}
                <button
                  onClick={() => void signOut()}
                  className="touch-target min-h-[48px] min-w-[48px] text-primary font-medium hover:underline"
                >
                  Sign out
                </button>
              </p>
            </CardContent>
          </Card>
        </div>
      );
    }
    const metadataInvite = session.user.user_metadata?.pending_invite;
    const pendingInvite =
      peekPendingInvite() ?? (typeof metadataInvite === "string" && metadataInvite ? metadataInvite : null);
    if (pendingInvite) {
      return <Navigate to={`/invite/${encodeURIComponent(pendingInvite)}`} replace />;
    }
    // localStorage (not sessionStorage) so the deep link survives a Capacitor
    // WebView cold-start, same as the pending_invite deep-link pattern.
    const postLoginRedirect = localStorage.getItem("post_login_redirect");
    if (postLoginRedirect) {
      localStorage.removeItem("post_login_redirect");
      return <Navigate to={postLoginRedirect} replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    // An email/password attempt supersedes any abandoned Google/Apple one.
    if (view === "login" || view === "signup") clearPendingConsent();

    try {
      if (view === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Welcome back!");
      } else if (view === "signup") {
        const pendingInviteCode = peekPendingInvite();
        const { data: signUpData, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth`,
            data: {
              full_name: fullName,
              data_consent_version: DATA_CONSENT_VERSION,
              ...(pendingInviteCode ? { pending_invite: pendingInviteCode } : {}),
            },
          },
        });
        if (error) throw error;
        // First half of COPPA email-plus VPC. Requires Supabase Auth's "Confirm
        // email" setting to be ON; when it is, signUpData.session is null and we
        // flip to the "pending" view. The auth.users trigger
        // sync_email_confirmation_to_vpc mirrors email_confirmed_at into
        // profiles.vpc_first_confirmation_at when the parent clicks the link.
        if (!signUpData.session) {
          setView("pending");
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Check your email for a password reset link.");
        setView("login");
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "An error occurred";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const isGeoBlocked = view === "signup" && geo.blocked;
  // Hidden while the region check runs too: a first Google/Apple sign-in
  // creates an account, so it must not be offered before the geo-block answers.
  const showSocial = socialEnabled && (view === "login" || view === "signup") && !geo.blocked && !geo.loading;

  const titles: Record<View, string> = {
    login: "Welcome back",
    signup: isGeoBlocked ? "Not yet in your region" : "Create your account",
    forgot: "Reset your password",
    pending: "Check your inbox",
  };

  const descriptions: Record<View, string> = {
    login: "Sign in to your Grace Flare dashboard",
    signup: isGeoBlocked
      ? "Grace Flare is not currently available in the EEA or UK."
      : "Start tracking your baby's growth and speech development",
    forgot: "Enter your email and we'll send you a reset link.",
    pending: `We sent a confirmation link to ${email}. Click it to activate your account.`,
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
            <Baby className="w-6 h-6 text-primary" />
          </div>
          <CardTitle className="font-display text-2xl">{titles[view]}</CardTitle>
          <CardDescription>{descriptions[view]}</CardDescription>
        </CardHeader>
        <CardContent>
          {view === "pending" ? (
            <div className="text-center space-y-4">
              {resendCooldown > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Didn't get it? You can resend in{" "}
                  <span className="tabular-nums font-medium text-foreground">{resendCooldown}s</span>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Didn't get it?{" "}
                  <button
                    onClick={handleResend}
                    disabled={resending}
                    className="text-primary font-medium hover:underline disabled:opacity-50"
                  >
                    {resending ? "Sending…" : "Send again"}
                  </button>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Already have an account with this email?{" "}
                <button
                  onClick={() => setView("login")}
                  className="text-primary font-medium hover:underline"
                >
                  Log in instead
                </button>
              </p>
              <p className="text-xs text-muted-foreground">
                Wrong email?{" "}
                <button
                  onClick={() => setView("signup")}
                  className="text-primary font-medium hover:underline"
                >
                  Start over
                </button>
              </p>
            </div>
          ) : view === "signup" && geo.blocked ? (
            <div className="text-center space-y-4">
              <RegionUnavailable />
              <button
                onClick={() => setView("login")}
                className="text-xs text-primary font-medium hover:underline"
              >
                Already have an account? Sign in
              </button>
            </div>
          ) : view === "signup" && geo.loading ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="animate-pulse text-xs text-muted-foreground">Checking availability…</div>
            </div>
          ) : (
          <>
          <div className="space-y-4">
          {/* With social sign-in on, the checkbox moves above the buttons it gates. */}
          {socialEnabled && view === "signup" && (
            <ConsentFields
              heading="Before you create an account:"
              checked={agreedToTerms}
              onCheckedChange={setAgreedToTerms}
            />
          )}
          {showSocial && (
            <>
              <SocialSignInButtons
                disabled={view === "signup" && !agreedToTerms}
                pending={socialPending}
                onSelect={handleSocial}
              />
              <OrDivider />
            </>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            {view === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  required
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            {view !== "forgot" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {view === "login" && (
                    <button
                      type="button"
                      onClick={() => setView("forgot")}
                      className="text-xs text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={8}
                />
                {view === "signup" && (
                  <p className="text-xs text-muted-foreground">Minimum 8 characters.</p>
                )}
              </div>
            )}
            {!socialEnabled && view === "signup" && (
              <ConsentFields
                heading="Before you create an account:"
                checked={agreedToTerms}
                onCheckedChange={setAgreedToTerms}
              />
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={submitting || (view === "signup" && !agreedToTerms)}
            >
              {submitting
                ? "Please wait..."
                : view === "login"
                ? "Sign In"
                : view === "signup"
                ? "Create Account"
                : "Send Reset Link"}
            </Button>
          </form>
          </div>
          <div className="mt-4 text-center text-sm text-muted-foreground">
            {view === "forgot" ? (
              <>
                Remembered it?{" "}
                <button
                  onClick={() => setView("login")}
                  className="text-primary font-medium hover:underline"
                >
                  Back to sign in
                </button>
              </>
            ) : view === "login" ? (
              <>
                Don't have an account?{" "}
                <button
                  onClick={() => setView("signup")}
                  className="text-primary font-medium hover:underline"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  onClick={() => setView("login")}
                  className="text-primary font-medium hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
          </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ConsentFields({
  heading,
  checked,
  onCheckedChange,
}: {
  heading: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <>
      <div className="rounded-lg bg-muted/50 border p-3 space-y-1.5 text-xs text-muted-foreground">
        <p className="font-medium text-foreground/80">{heading}</p>
        <ul className="space-y-1 list-disc pl-4">
          <li>Grace Flare is <strong className="text-foreground/70">not a medical service</strong>. AI responses are informational only — always consult your child's doctor for medical questions.</li>
          <li>Your child's name, age, and activity logs are sent to our <strong className="text-foreground/70">AI provider</strong> to generate briefings, insights, and suggestions. Your data is never used to train AI models.</li>
          <li>You must be the <strong className="text-foreground/70">parent or legal guardian</strong> of any child whose data you add (required under COPPA).</li>
          <li>You can <strong className="text-foreground/70">export or delete</strong> all your data at any time from your profile.</li>
        </ul>
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox
          id="terms"
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          className="mt-0.5"
        />
        <Label htmlFor="terms" className="text-xs text-muted-foreground font-normal leading-snug cursor-pointer">
          I agree to the{" "}
          <Link to="/terms" target="_blank" className="text-primary underline">Terms of Service</Link>
          {" "}and{" "}
          <Link to="/privacy" target="_blank" className="text-primary underline">Privacy Policy</Link>
          , and confirm I am the parent or legal guardian of any child whose data I add.
        </Label>
      </div>
    </>
  );
}

function RegionUnavailable() {
  return (
    <div className="text-center space-y-4">
      <div className="mx-auto w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <Globe className="w-5 h-5 text-muted-foreground" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">Not yet available in your region</p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Grace Flare is not currently offered in the European Economic Area or the
          United Kingdom. We're working on it. In the meantime,{" "}
          <a href="mailto:support@graceflare.com" className="text-primary underline">
            let us know
          </a>{" "}
          if you'd like to be notified when we launch in your country.
        </p>
      </div>
    </div>
  );
}
