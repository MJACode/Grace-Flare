import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { FLARE_PLUS_EARLY_ACCESS } from "@/hooks/usePremium";
import { MCP_READ_CATEGORIES } from "@/lib/mcpReadCategories";
import { redirectHostInfo } from "@/lib/mcpKnownHosts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, ShieldCheck, AlertTriangle, Lock } from "lucide-react";

const MCP_FUNCTION_URL =
  "https://ieuznbvvwdvhtirzwkly.supabase.co/functions/v1/mcp";
const APPROVE_URL = `${MCP_FUNCTION_URL}/oauth/approve`;
const CLIENT_INFO_URL = `${MCP_FUNCTION_URL}/oauth/client`;

export default function McpConsentPage() {
  const { session, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUpgrade, setNeedsUpgrade] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  // Who is asking: the registered client_name, returned only for a registered
  // (client_id, redirect_uri) pair. The host shown is parsed from the same
  // redirect_uri this page posts to /oauth/approve, so it is where the code goes.
  const infoClientId = params.get("client_id");
  const infoRedirectUri = params.get("redirect_uri");
  const clientInfo = useQuery({
    queryKey: ["mcp-client-info", infoClientId, infoRedirectUri],
    enabled: !!infoClientId && !!infoRedirectUri,
    retry: false,
    staleTime: Infinity,
    queryFn: async (): Promise<{ client_name: string }> => {
      const url = new URL(CLIENT_INFO_URL);
      url.searchParams.set("client_id", infoClientId ?? "");
      url.searchParams.set("redirect_uri", infoRedirectUri ?? "");
      let res: Response;
      try {
        res = await fetch(url.toString());
      } catch {
        throw new Error("unreachable");
      }
      // 400 = not a registered client + redirect pair. Anything else that
      // fails (5xx, bad JSON) is treated as "couldn't reach us", retryable.
      if (res.status === 400) throw new Error("unknown_client");
      const payload = await res.json().catch(() => null);
      if (!res.ok || typeof payload?.client_name !== "string") {
        throw new Error("unreachable");
      }
      return { client_name: payload.client_name.trim().slice(0, 64) };
    },
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading…</div>
      </div>
    );
  }

  if (!session) {
    // Preserve the full consent deep link (all OAuth query params) so Auth
    // returns the user to this exact URL after they sign in. localStorage (not
    // sessionStorage) so it survives a Capacitor WebView cold-start — the assistant
    // hands the user an external deep link, exactly the case the pending_invite
    // pattern uses localStorage for.
    try {
      localStorage.setItem("post_login_redirect", location.pathname + location.search);
    } catch {}
    return <Navigate to="/auth" replace />;
  }

  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const codeChallenge = params.get("code_challenge");
  const codeChallengeMethod = params.get("code_challenge_method");
  const state = params.get("state");
  const scope = params.get("scope");
  const resource = params.get("resource");

  const redirectInfo = redirectHostInfo(redirectUri);
  const missingRequired = !clientId || !redirectUri || !redirectInfo;
  const clientUnverified =
    clientInfo.isError && clientInfo.error?.message === "unknown_client";
  const clientUnreachable = clientInfo.isError && !clientUnverified;

  // Children are not named here: MCP serves only children the user owns or
  // co-parents, and useChildren() also includes caregiver-only children.

  // https, or http only for localhost. The edge function already checks this
  // for registered clients; the page checks again because it navigates itself.
  const isSafeWebRedirect = (uri: string): boolean => {
    try {
      const u = new URL(uri);
      return (
        u.protocol === "https:" ||
        (u.protocol === "http:" &&
          (u.hostname === "localhost" || u.hostname === "127.0.0.1"))
      );
    } catch {
      return false;
    }
  };

  const handleApprove = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setError("Your session expired. Please sign in again and retry the connection.");
        setSubmitting(false);
        return;
      }
      const res = await fetch(APPROVE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          client_id: clientId,
          redirect_uri: redirectUri,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          state,
          scope,
          resource,
        }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        // Flare+ gate from the edge function — render an upgrade CTA instead of
        // a plain error toast so the next step is obvious.
        if (
          res.status === 403 &&
          payload?.error === "access_denied" &&
          typeof payload?.error_description === "string" &&
          payload.error_description.includes("Flare+")
        ) {
          setNeedsUpgrade(true);
          setSubmitting(false);
          return;
        }
        const description =
          payload?.error_description ||
          "We couldn't complete the connection. Close this window and try adding the connector in your AI assistant again.";
        setError(description);
        setSubmitting(false);
        return;
      }
      const { redirect } = await res.json();
      if (typeof redirect !== "string" || !isSafeWebRedirect(redirect)) {
        setError("We couldn't complete the connection. Close this window and try adding the connector in your AI assistant again.");
        setSubmitting(false);
        return;
      }
      window.location.href = redirect;
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "We couldn't reach Grace Flare. Check your connection and try again.";
      setError(message);
      setSubmitting(false);
    }
  };

  const handleDeny = () => {
    if (redirectUri && isSafeWebRedirect(redirectUri)) {
      const denyUrl = new URL(redirectUri);
      denyUrl.searchParams.set("error", "access_denied");
      if (state) denyUrl.searchParams.set("state", state);
      window.location.href = denyUrl.toString();
      return;
    }
    // No safe redirect target — don't open-redirect; show an in-page cancelled state.
    setCancelled(true);
  };

  if (needsUpgrade) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
              <Lock className="w-6 h-6 text-primary" />
            </div>
            <CardTitle className="font-display text-2xl">Flare+ unlocks this</CardTitle>
            <CardDescription>
              {FLARE_PLUS_EARLY_ACCESS
                ? `Connecting your own AI assistant to Grace Flare is part of Flare+, free during early access. Your assistant can then read your tracked logs over a secure, read-only connection — revoke any time.`
                : `Connecting your own AI assistant to Grace Flare is part of Flare+. Upgrade once and your assistant can read your tracked logs over a secure, read-only connection — revoke any time.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              className="w-full touch-target"
              onClick={() => navigate("/upgrade")}
            >
              See Flare+
            </Button>
            <Button
              variant="outline"
              className="w-full touch-target"
              onClick={handleDeny}
            >
              Not now
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (cancelled) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 bg-muted rounded-xl flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-muted-foreground" />
            </div>
            <CardTitle className="font-display text-2xl">Connection cancelled</CardTitle>
            <CardDescription>
              No access was granted. You can close this tab and return to your AI assistant.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (clientUnreachable && !missingRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 bg-destructive/10 rounded-xl flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-destructive" />
            </div>
            <CardTitle className="font-display text-2xl">Couldn't reach Grace Flare</CardTitle>
            <CardDescription>Check your connection and try again.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              className="w-full touch-target"
              onClick={() => clientInfo.refetch()}
              disabled={clientInfo.isFetching}
            >
              {clientInfo.isFetching ? "Trying again…" : "Try again"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (missingRequired || clientUnverified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 bg-destructive/10 rounded-xl flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-destructive" />
            </div>
            <CardTitle className="font-display text-2xl">This link is incomplete</CardTitle>
            <CardDescription>
              We couldn't read the connection details from your AI assistant. Start over by adding
              the Grace Flare connector in your assistant again, then follow the sign-in link it gives you.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-primary" />
          </div>
          <CardTitle className="font-display text-2xl">Connect your AI assistant to Grace Flare</CardTitle>
          <CardDescription>
            {clientInfo.data ? (
              <>
                <strong className="text-foreground">{clientInfo.data.client_name}</strong> at{" "}
                <strong className="text-foreground">{redirectInfo?.host}</strong> wants to read{" "}
                your baby's logs.
              </>
            ) : (
              "Checking which app is asking…"
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {redirectInfo && !redirectInfo.recognized && (
            <div className="rounded-lg bg-warning/10 border border-warning/40 p-3 flex gap-2">
              <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-foreground leading-relaxed">
                We don't recognise this app. Only approve if you started this connection yourself.
              </p>
            </div>
          )}
          <div className="rounded-lg bg-muted/50 border p-3 space-y-2">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" /> Read-only access
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              This connection is read-only — your assistant cannot add, change, or delete your records through it.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MCP_READ_CATEGORIES.map((cat) => (
                <span
                  key={cat.label}
                  className="text-xs font-semibold bg-background rounded-full px-2 py-1 text-foreground/80"
                >
                  {cat.label}
                </span>
              ))}
            </div>
          </div>

          {/* LEGAL: reviewed copy */}
          <p className="text-xs text-muted-foreground leading-relaxed">
            When you approve, your child's data is sent to <strong>your own AI assistant</strong>{" "}
            (for example Claude, ChatGPT or Grok) and handled under your agreement with the company that
            provides it (for example Anthropic, OpenAI or xAI).{" "}
            <strong>
              Depending on your settings with that company, it may be used to train their AI. Check your
              assistant's data-training setting before you approve.
            </strong>{" "}
            This is separate from Grace Flare's in-app AI features and from how Grace Flare itself uses
            Anthropic. Once your child's data is in your assistant, Grace Flare can't control or delete it,
            so deleting data in Grace Flare won't remove copies already read into it. You can revoke this
            connection any time at Profile → AI Assistant.
          </p>

          {error && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-3">
              <p className="text-xs text-destructive leading-relaxed">{error}</p>
            </div>
          )}

          <div className="space-y-2">
            <Button
              className="w-full touch-target"
              onClick={handleApprove}
              disabled={submitting || !clientInfo.data}
            >
              {submitting ? "Connecting…" : "Approve access"}
            </Button>
            <Button
              variant="outline"
              className="w-full touch-target"
              onClick={handleDeny}
              disabled={submitting}
            >
              Deny
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
