// Sends the second confirmation email for COPPA Verifiable Parental Consent
// under the email-plus methodology (16 CFR § 312.5(b)(2)(viii)).
//
// Flow:
//   1. Client (the Add Child gate) calls this function with the user's JWT.
//   2. We verify the user, look up their profile, and require:
//        - vpc_first_confirmation_at IS NOT NULL
//        - vpc_completed_at IS NULL
//        - for a Google / Apple account: data_consent_given_at IS NOT NULL
//          (see the consent_required check below)
//      No minimum dwell is enforced — the regulation does not specify one.
//   3. We mint a token, store only its sha256 hash on profiles.vpc_second_token,
//      and email the raw token to {APP_URL}/vpc-confirm?token=...
//   4. The user clicks the link. The /vpc-confirm route calls the
//      complete_vpc_second_confirmation() RPC, which validates the token and
//      stamps vpc_completed_at — unlocking child INSERTs.
//
// Resend is the email vendor. Set RESEND_API_KEY and VPC_FROM_EMAIL secrets
// on the Supabase project. APP_URL must point at the deployed frontend.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { VPC_WITHDRAW_CONSENT, vpcConsentEmailHtml } from "../_shared/emailTemplates.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const TOKEN_TTL_HOURS = 72;

// Accounts that must have recorded signup consent before email #2 goes out.
const SOCIAL_PROVIDERS = new Set(["google", "apple"]);
const SOCIAL_VPC_SOURCES = new Set(["google_oidc", "apple_oidc"]);

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Stored form of the token. The email still carries the raw token; the
// profile row stores only this hash, so a session that can read profiles
// cannot complete VPC without the inbox. Must match
// complete_vpc_second_confirmation (sha256: + hex).
async function hashToken(token: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Branded HTML body (copy lives in _shared/emailTemplates.ts; keep it in
// step with emailText below).
function emailHtml(confirmUrl: string): string {
  return vpcConsentEmailHtml(confirmUrl, TOKEN_TTL_HOURS);
}

function emailText(confirmUrl: string): string {
  return [
    "Confirm parental consent",
    "",
    "Before you can add a child profile to Grace Flare, U.S. children's-privacy law (COPPA) asks us to confirm a second time, on a separate click, that you are the parent or legal guardian.",
    "",
    `Confirm here: ${confirmUrl}`,
    "",
    VPC_WITHDRAW_CONSENT,
    "",
    `This link expires in ${TOKEN_TTL_HOURS} hours. If you didn't sign up for Grace Flare or didn't request this, ignore this email and we'll delete the pending account after 30 days.`,
    "",
    "Grace Flare LLC — children's-privacy questions: coppa@graceflare.com",
  ].join("\n");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "missing_authorization" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("VPC_FROM_EMAIL") ?? "Grace Flare <noreply@graceflare.com>";
    const appUrl = Deno.env.get("APP_URL") ?? "https://graceflare.com";

    if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "supabase_misconfigured" }, 500);
    if (!resendKey) return jsonResponse({ error: "resend_misconfigured" }, 500);

    // Verify the caller's identity using the user's JWT against a user-scoped client.
    const userClient = createClient(supabaseUrl, serviceKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return jsonResponse({ error: "unauthorized" }, 401);
    const userId = userData.user.id;
    const email = userData.user.email;
    if (!email) return jsonResponse({ error: "no_email_on_account" }, 400);

    // Service-role client for profile reads/writes.
    const admin = createClient(supabaseUrl, serviceKey);

    const { data: profile, error: profileErr } = await admin
      .from("profiles")
      .select("vpc_first_confirmation_at, vpc_first_confirmation_source, vpc_completed_at, data_consent_given_at")
      .eq("id", userId)
      .single();

    if (profileErr || !profile) return jsonResponse({ error: "profile_not_found" }, 404);

    if (profile.vpc_completed_at) {
      return jsonResponse({ ok: true, already_completed: true });
    }
    if (!profile.vpc_first_confirmation_at) {
      return jsonResponse({ error: "first_confirmation_required" }, 409);
    }

    // Google / Apple sign-ups can't carry the Terms/Privacy consent in signup
    // metadata; the client records it with record_signup_consent once signed
    // in. Don't send consent email #2 until that stamp exists.
    // Social = the account was CREATED with Google/Apple (app_metadata.provider
    // is the first provider and stays "email" after an email account links
    // Google), or step 1 came from a provider. Email accounts are never gated
    // here: pre-2026-10-13 profiles have NULL consent and must not be locked
    // out.
    const provider = String(userData.user.app_metadata?.provider ?? "");
    const isSocial =
      SOCIAL_PROVIDERS.has(provider) ||
      SOCIAL_VPC_SOURCES.has(String(profile.vpc_first_confirmation_source ?? ""));
    if (isSocial && !profile.data_consent_given_at) {
      return jsonResponse(
        {
          error: "consent_required",
          message: "Accept the Terms and Privacy Policy first, then try adding your child again.",
        },
        409,
      );
    }

    // No dwell check: 16 CFR § 312.5(b)(2)(viii) does not specify a minimum
    // delay between the two email confirmations. The regulatory "plus" step
    // is this confirmatory email (#2), sent after consent and separately
    // actionable. The typed-name attestation captured in the Add Child
    // direct-notice modal is extra assurance on top of that.

    const token = generateToken();
    const expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 60 * 60 * 1000).toISOString();

    const { error: updateErr } = await admin
      .from("profiles")
      .update({
        vpc_second_token: await hashToken(token),
        vpc_second_token_expires_at: expiresAt,
      })
      .eq("id", userId);

    if (updateErr) return jsonResponse({ error: "token_persist_failed" }, 500);

    const confirmUrl = `${appUrl}/vpc-confirm?token=${encodeURIComponent(token)}`;

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: "Confirm parental consent for Grace Flare",
        html: emailHtml(confirmUrl),
        text: emailText(confirmUrl),
      }),
    });

    if (!resp.ok) {
      const detail = await resp.text();
      console.error("resend_failed", resp.status, detail);
      return jsonResponse({ error: "email_send_failed" }, 502);
    }

    return jsonResponse({ ok: true, expires_at: expiresAt });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown_error";
    console.error("send-vpc-email error", message);
    return jsonResponse({ error: "internal_error" }, 500);
  }
});
