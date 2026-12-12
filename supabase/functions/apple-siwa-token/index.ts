// Stores the Sign in with Apple refresh token for the signed-in user.
//
// The iOS app calls this right after Apple sign-in with the one-time
// authorization code Apple returned. We exchange it at Apple's /auth/token
// endpoint and keep the refresh token server-side in public.apple_siwa_tokens
// (RLS on, no client policies). It is used only to revoke the Apple link when
// the account is deleted: see _shared/appleSiwa.ts and delete-account.
//
// Ships dark: until the APPLE_SIWA_* secrets are set this answers 200
// { stored: false, reason: "not_configured" } and the app carries on.
//
// Required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY
// (set by Supabase), plus the secrets listed in _shared/appleSiwa.ts.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AppleSiwaError,
  readAppleSiwaConfig,
  type SiwaStore,
  storeAppleTokenForUser,
} from "../_shared/appleSiwa.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Apple authorization codes are short opaque strings; anything huge is junk.
const MAX_CODE_LENGTH = 2048;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return jsonResponse({ error: "missing_authorization" }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user?.id) {
    return jsonResponse({ error: "unauthenticated" }, 401);
  }

  let code: unknown;
  try {
    code = (await req.json())?.authorizationCode;
  } catch {
    return jsonResponse({ error: "invalid_body" }, 400);
  }
  if (typeof code !== "string" || !code || code.length > MAX_CODE_LENGTH) {
    return jsonResponse({ error: "invalid_authorization_code" }, 400);
  }

  const config = readAppleSiwaConfig();
  if (!config) return jsonResponse({ stored: false, reason: "not_configured" });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const result = await storeAppleTokenForUser({
      admin: admin as unknown as SiwaStore,
      user: userData.user,
      code,
      config,
    });
    return jsonResponse({ stored: result === "stored", reason: result === "stored" ? undefined : result });
  } catch (err) {
    // Never log the code or any token. Apple's short error code is enough.
    const apple = err instanceof AppleSiwaError ? err : null;
    console.error("apple-siwa-token failed", userData.user.id, apple?.code ?? "unexpected", apple?.httpStatus ?? null);
    return jsonResponse({ stored: false, reason: "apple_exchange_failed", code: apple?.code }, 502);
  }
});
