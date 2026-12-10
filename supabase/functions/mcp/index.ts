// Remote MCP server for Grace Flare child data.
//
// Lets a customer connect THEIR OWN Claude (Claude.ai / Claude Desktop custom
// connector / Claude Code) and read their child's data over the MCP
// 2025-11-25 Streamable HTTP transport, gated by OAuth 2.1 (PKCE S256, RFC 8707
// resource binding). This server is the OAuth *resource server* AND, for
// convenience, hosts the authorization-server endpoints (register / authorize /
// approve / token). MCP access tokens are opaque random strings stored hashed —
// they are NOT JWTs. On tools/call we mint a 60s HS256 *user* JWT to build a
// user-scoped Supabase client so the Stage 1 SECURITY INVOKER RPCs run with RLS.
//
// Reachable two ways, both routed on the path SUFFIX so either works:
//   - directly:        /functions/v1/mcp/<suffix>
//   - via Vercel:       /<suffix>  (rewritten to the above in vercel.json)
// Suffixes: /.well-known/oauth-protected-resource (also .../mcp, RFC 9728
//           path-suffixed form), /.well-known/oauth-authorization-server,
//           /oauth/register, /oauth/authorize, /oauth/client, /oauth/approve,
//           /oauth/token, /mcp
//
// Who can connect: only a parent who owns a child or an active, entitled
// co-parent (mcp_can_connect / mcp_can_read_child, migration
// 20261210140000_mcp_hardening.sql). Caregivers and viewers cannot.
//
// Rate limiting: none yet (no shared mechanism exists in this codebase).
// Follow-up: per-IP limits on /oauth/register and /oauth/token.
//
// Deploy with --no-verify-jwt: discovery + register + most of the OAuth flow
// are unauthenticated or use their own bearer scheme.
//
// MANUAL PREREQUISITES (see also mintUserJwt.ts):
//   - JWT_SECRET edge-function secret (NOT auto-injected; Supabase reserves
//     the `SUPABASE_` prefix, so it CANNOT be SUPABASE_JWT_SECRET). Value is
//     the project's JWT signing secret from Dashboard -> Project Settings ->
//     API -> JWT Settings -> "JWT Secret".
//   - APP_URL edge-function secret (already set; send-vpc-email uses it).
//     REQUIRED: every endpoint fails closed with 500 if it is unset, because
//     the issuer / resource URLs must never be derived from request headers.
//
// Logging discipline: never log token values, code values, or tool result
// payloads. Method names + user_id only.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  dispatchChildDataTool,
  toMcpTools,
} from "../_shared/childDataTools.ts";
import { mintUserJwt } from "../_shared/mintUserJwt.ts";
import {
  isValidCodeVerifier,
  isWithinRefreshReuseGrace,
  isValidS256Challenge,
  MAX_REGISTER_BODY_BYTES,
  MCP_SCOPE,
  normalizeScope,
  REFRESH_ABSOLUTE_LIFETIME_MS,
  sanitizeClientName,
  validateRegistration,
} from "../_shared/mcpOAuth.ts";

// ---------------------------------------------------------------------------
// Constants / config
// ---------------------------------------------------------------------------
const PROTOCOL_VERSION = "2025-11-25";
const SERVER_NAME = "Grace Flare";
const SERVER_VERSION = "1.0.0";
const SCOPE = MCP_SCOPE;
const ACCESS_TOKEN_TTL_SECONDS = 3600; // 1h
const CODE_TTL_MS = 10 * 60 * 1000; // 10 min

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

// Canonical origin, from the APP_URL secret only. Fails closed (null -> 500)
// when it is unset: deriving the issuer / resource from Origin or Host headers
// would let a caller choose the audience its tokens are bound to.
function resolveOrigin(): string | null {
  const appUrl = Deno.env.get("APP_URL")?.trim();
  if (!appUrl) return null;
  return appUrl.replace(/\/+$/, "");
}

// ---------------------------------------------------------------------------
// Crypto helpers
// ---------------------------------------------------------------------------
function randomToken(byteLen = 32): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return base64UrlFromBytes(bytes);
}

function randomClientId(): string {
  // Prefix makes them identifiable in logs/tables; suffix is random hex.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return (
    "gf-" +
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

function base64UrlFromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")).join("");
}

// PKCE: code_challenge = base64url(SHA-256(code_verifier)).
async function pkceChallengeFromVerifier(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64UrlFromBytes(new Uint8Array(digest));
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------
function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

function oauthError(error: string, description: string, status = 400) {
  return jsonResponse({ error, error_description: description }, status);
}

function rpcEnvelope(
  id: unknown,
  result: unknown | undefined,
  error: { code: number; message: string } | undefined,
) {
  const env: Record<string, unknown> = { jsonrpc: "2.0", id: id ?? null };
  if (error) env.error = error;
  else env.result = result;
  return env;
}

// 401 for the /mcp endpoint with the RFC 9728 resource-metadata pointer.
function unauthorizedMcp(origin: string) {
  return new Response(
    JSON.stringify(rpcEnvelope(null, undefined, {
      code: -32001,
      message: "Unauthorized",
    })),
    {
      status: 401,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "WWW-Authenticate":
          `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Supabase clients
// ---------------------------------------------------------------------------
function adminClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ---------------------------------------------------------------------------
// Path routing: match on the suffix after the function name so both the direct
// /functions/v1/mcp/... path and the Vercel-rewritten apex path resolve.
// ---------------------------------------------------------------------------
function routeSuffix(pathname: string): string {
  // Strip a leading /functions/v1/mcp if present (direct invocation).
  let p = pathname;
  const fnPrefix = "/functions/v1/mcp";
  if (p.startsWith(fnPrefix)) p = p.slice(fnPrefix.length);
  // Normalize trailing slash, ensure leading slash.
  if (!p.startsWith("/")) p = "/" + p;
  if (p.length > 1 && p.endsWith("/")) p = p.replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

// ===========================================================================
// Handlers
// ===========================================================================

// --- Discovery: RFC 9728 protected-resource metadata ----------------------
function handleProtectedResourceMetadata(origin: string) {
  return jsonResponse({
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: [SCOPE],
  });
}

// --- Discovery: RFC 8414 authorization-server metadata --------------------
function handleAuthServerMetadata(origin: string) {
  return jsonResponse({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    // Public PKCE clients only: no client secrets are issued or accepted.
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  });
}

// --- RFC 7591 Dynamic Client Registration ---------------------------------
// Limits (M4): body <= 16 KB, 1-5 redirect_uris each <= 512 chars with no
// fragment, client_name trimmed to 64 chars. Every client is registered as a
// public PKCE client (token_endpoint_auth_method "none") whatever it asks for;
// RFC 7591 § 3.2.1 lets the server replace requested metadata values.
// Redirect hosts are deliberately NOT allowlisted here (that would break
// untested assistants); the consent page warns on unrecognised hosts instead.
async function handleRegister(req: Request) {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_REGISTER_BODY_BYTES) {
    return oauthError("invalid_client_metadata", "Registration body is too large.", 413);
  }
  // Stream the body with a hard cap so a chunked (no Content-Length) body is
  // bounded too: stop reading as soon as it passes 16 KB.
  let raw: string;
  try {
    const capped = await readBodyCapped(req, MAX_REGISTER_BODY_BYTES);
    if (capped === null) {
      return oauthError("invalid_client_metadata", "Registration body is too large.", 413);
    }
    raw = new TextDecoder().decode(capped);
  } catch {
    return oauthError("invalid_client_metadata", "Could not read the request body.");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return oauthError("invalid_client_metadata", "Body must be JSON.");
  }

  const v = validateRegistration(body);
  if (!v.ok) return oauthError(v.error, v.description);

  const clientId = randomClientId();
  const admin = adminClient();
  const { error } = await admin.from("mcp_clients").insert({
    client_id: clientId,
    client_secret_hash: null,
    client_name: v.clientName,
    redirect_uris: v.redirectUris,
    token_endpoint_auth_method: "none",
  });
  if (error) {
    console.error("register: insert failed", error.message);
    return oauthError("server_error", "Could not register client.", 500);
  }

  return jsonResponse(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: v.clientName,
      redirect_uris: v.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPE,
    },
    201,
  );
}

// Reads a request body up to maxBytes. Returns null (and cancels the stream)
// as soon as the body exceeds the cap.
async function readBodyCapped(
  req: Request,
  maxBytes: number,
): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

// Looks up a registered client and checks redirect_uri is one of its exact
// registered URIs. Returns null for an unknown client or a mismatch.
async function findClientForRedirect(
  clientId: string,
  redirectUri: string,
): Promise<{ client_id: string; client_name: string } | null> {
  if (!clientId || !redirectUri) return null;
  const { data: client, error } = await adminClient()
    .from("mcp_clients")
    .select("client_id, client_name, redirect_uris")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) {
    console.error("client lookup failed", error.message);
    return null;
  }
  if (
    !client ||
    !Array.isArray(client.redirect_uris) ||
    !client.redirect_uris.includes(redirectUri)
  ) {
    return null;
  }
  return { client_id: client.client_id, client_name: client.client_name };
}

// --- GET /oauth/authorize -> validate + 302 to SPA consent route -----------
async function handleAuthorize(req: Request, origin: string) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const resource = q.get("resource");
  const RESOURCE = `${origin}/mcp`;

  const responseType = q.get("response_type");
  const clientId = q.get("client_id") ?? "";
  const redirectUri = q.get("redirect_uri") ?? "";
  const codeChallenge = q.get("code_challenge");
  const codeChallengeMethod = q.get("code_challenge_method") ?? "S256";
  const state = q.get("state") ?? "";

  // Validate the client + redirect_uri first so we know whether we can safely
  // redirect errors back to the client.
  if (!clientId) {
    return oauthError("invalid_request", "client_id is required.");
  }
  const client = await findClientForRedirect(clientId, redirectUri);
  if (!client) {
    // Unknown client or untrusted redirect_uri -> must NOT redirect.
    return oauthError(
      "invalid_request",
      "Unknown client, or redirect_uri does not match a registered URI.",
    );
  }

  // From here errors are redirected back to the (validated) redirect_uri.
  const redirectError = (error: string, description: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", error);
    u.searchParams.set("error_description", description);
    if (state) u.searchParams.set("state", state);
    return Response.redirect(u.toString(), 302);
  };

  if (responseType !== "code") {
    return redirectError("unsupported_response_type", "response_type must be code.");
  }
  if (codeChallengeMethod !== "S256") {
    return redirectError("invalid_request", "code_challenge_method must be S256.");
  }
  if (!isValidS256Challenge(codeChallenge)) {
    return redirectError(
      "invalid_request",
      "code_challenge is required and must be a base64url S256 challenge (PKCE).",
    );
  }
  const scope = normalizeScope(q.get("scope"));
  if (!scope) {
    return redirectError("invalid_scope", `The only supported scope is ${SCOPE}.`);
  }
  // RFC 8707 resource: must equal our canonical resource when present.
  if (resource && resource !== RESOURCE) {
    return redirectError(
      "invalid_target",
      "resource does not match this server's canonical resource URL.",
    );
  }

  // Hand off to the SPA consent page (the API origin has no user session;
  // the SPA does). The consent page looks up the client's registered name via
  // GET /oauth/client, then calls /oauth/approve with the user's JWT.
  const consent = new URL(`${origin}/settings/connect-claude/consent`);
  consent.searchParams.set("client_id", clientId);
  consent.searchParams.set("redirect_uri", redirectUri);
  consent.searchParams.set("code_challenge", codeChallenge);
  consent.searchParams.set("code_challenge_method", "S256");
  if (state) consent.searchParams.set("state", state);
  consent.searchParams.set("scope", scope);
  consent.searchParams.set("resource", RESOURCE);

  return Response.redirect(consent.toString(), 302);
}

// --- GET /oauth/client?client_id=&redirect_uri= (H1) -----------------------
// Lets the consent page show WHO is asking: the registered client_name and the
// redirect host, but only for a registered (client_id, redirect_uri) pair, so
// a hand-crafted consent URL can't put a trusted name on an untrusted client.
// Unauthenticated: client_ids are random, and the response holds nothing the
// client didn't register itself.
async function handleClientInfo(req: Request) {
  const q = new URL(req.url).searchParams;
  const clientId = q.get("client_id") ?? "";
  const redirectUri = q.get("redirect_uri") ?? "";
  const client = await findClientForRedirect(clientId, redirectUri);
  if (!client) {
    return oauthError(
      "invalid_request",
      "Unknown client, or redirect_uri does not match a registered URI.",
    );
  }
  return jsonResponse(
    {
      client_name: sanitizeClientName(client.client_name),
      redirect_host: new URL(redirectUri).host,
    },
    200,
    { "Cache-Control": "no-store" },
  );
}

// --- POST /oauth/approve (Bearer = user's Supabase JWT) --------------------
// Confused-deputy mitigation: the authorization code is created ONLY here,
// after an explicit, authenticated, per-authorization user approval from the
// SPA consent page — never from a silently-replayed cookie/session consent.
const NOT_A_COPARENT_MESSAGE =
  "Only a parent or co-parent can connect an AI assistant.";

async function handleApprove(req: Request, origin: string) {
  const RESOURCE = `${origin}/mcp`;
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return oauthError("invalid_token", "Missing Authorization bearer.", 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return oauthError("invalid_token", "Invalid or expired session.", 401);
  }
  const userId = userData.user.id;

  // Co-parent-only (founder decision 2026-12-10): the user must own a child or
  // be an active, entitled co-parent of one. Caregivers and viewers can't
  // connect. Evaluated with the USER's client so the helper sees auth.uid().
  const { data: canConnect, error: connectErr } = await userClient.rpc(
    "mcp_can_connect",
  );
  if (connectErr) {
    console.error("approve: mcp_can_connect failed", connectErr.message);
    return oauthError("server_error", "Could not check your access.", 500);
  }
  if (canConnect !== true) {
    return oauthError("access_denied", NOT_A_COPARENT_MESSAGE, 403);
  }

  // Flare+ gate: connecting an external AI assistant (Claude, ChatGPT, Grok)
  // is a premium-tier feature, checked on the connecting user's own
  // subscription. Only NEW grants are blocked here — existing access tokens
  // keep working so the user isn't yanked offline mid-billing-cycle. A
  // co-parent is not auto-elevated by the owner's Flare+ and must connect
  // from their own paid account.
  const admin = adminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("tier, status")
    .eq("user_id", userId)
    .maybeSingle();
  const isPremium =
    sub?.tier === "plus" && (sub?.status === "active" || sub?.status === "trialing");
  if (!isPremium) {
    return oauthError(
      "access_denied",
      `Connecting an AI assistant requires Flare+. Upgrade at ${origin}/upgrade to enable this connection.`,
      403,
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return oauthError("invalid_request", "Body must be a JSON object.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return oauthError("invalid_request", "Body must be JSON.");
  }

  const clientId = typeof body.client_id === "string" ? body.client_id : "";
  const redirectUri = typeof body.redirect_uri === "string" ? body.redirect_uri : "";
  const codeChallenge = body.code_challenge;
  const codeChallengeMethod = body.code_challenge_method ?? "S256";
  const state = typeof body.state === "string" ? body.state : "";
  const scope = normalizeScope(body.scope);
  const resource = body.resource == null ? RESOURCE : body.resource;

  if (!clientId || !redirectUri) {
    return oauthError("invalid_request", "client_id and redirect_uri are required.");
  }
  if (codeChallengeMethod !== "S256") {
    return oauthError("invalid_request", "code_challenge_method must be S256.");
  }
  if (!isValidS256Challenge(codeChallenge)) {
    return oauthError("invalid_request", "code_challenge must be a base64url S256 challenge.");
  }
  if (!scope) {
    return oauthError("invalid_scope", `The only supported scope is ${SCOPE}.`);
  }
  if (resource !== RESOURCE) {
    return oauthError(
      "invalid_target",
      "resource must match this server's canonical resource URL.",
    );
  }

  // Re-validate client + redirect_uri. The consent page displays the host of
  // this same redirect_uri, so what the parent saw is where the code goes.
  const client = await findClientForRedirect(clientId, redirectUri);
  if (!client) {
    return oauthError("invalid_request", "Unknown client or redirect_uri mismatch.");
  }

  const code = randomToken(32);
  const codeHash = await sha256Hex(code);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();

  const { error: insErr } = await admin.from("mcp_authorization_grants").insert({
    code_hash: codeHash,
    client_id: clientId,
    user_id: userId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    scope,
    resource: RESOURCE,
    expires_at: expiresAt,
  });
  if (insErr) {
    console.error("approve: grant insert failed", insErr.message);
    return oauthError("server_error", "Could not create authorization.", 500);
  }

  console.log("approve: granted for user", userId, "client", clientId);

  const redirect = new URL(redirectUri);
  redirect.searchParams.set("code", code);
  if (state) redirect.searchParams.set("state", state);
  return jsonResponse({ redirect: redirect.toString() });
}

// --- POST /oauth/token -----------------------------------------------------
async function handleToken(req: Request, origin: string) {
  const RESOURCE = `${origin}/mcp`;
  // Token requests are application/x-www-form-urlencoded per OAuth 2.1, but
  // accept JSON too for tolerance.
  let params: URLSearchParams;
  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const j = await req.json();
      if (!j || typeof j !== "object" || Array.isArray(j)) {
        return oauthError("invalid_request", "Could not parse request body.");
      }
      params = new URLSearchParams(
        Object.entries(j as Record<string, unknown>)
          .filter(([, v]) => typeof v === "string")
          .map(([k, v]) => [k, v as string]),
      );
    } else {
      params = new URLSearchParams(await req.text());
    }
  } catch {
    return oauthError("invalid_request", "Could not parse request body.");
  }

  const grantType = params.get("grant_type");
  const admin = adminClient();

  if (grantType === "authorization_code") {
    const code = params.get("code") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const clientId = params.get("client_id") ?? "";
    const codeVerifier = params.get("code_verifier") ?? "";
    const resource = params.get("resource") ?? "";

    if (!code || !redirectUri || !clientId || !codeVerifier) {
      return oauthError(
        "invalid_request",
        "code, redirect_uri, client_id and code_verifier are required.",
      );
    }
    if (!isValidCodeVerifier(codeVerifier)) {
      return oauthError("invalid_request", "code_verifier is malformed (RFC 7636).");
    }

    const codeHash = await sha256Hex(code);
    const { data: grant } = await admin
      .from("mcp_authorization_grants")
      .select("*")
      .eq("code_hash", codeHash)
      .maybeSingle();

    if (!grant) {
      return oauthError("invalid_grant", "Unknown authorization code.");
    }
    if (grant.consumed_at) {
      // RFC 6749 § 4.1.2: a replayed code SHOULD revoke every token issued
      // from it — the code may have leaked and the first redemption may have
      // been the attacker's.
      const { error: revokeErr } = await admin
        .from("mcp_access_tokens")
        .update({ revoked_at: new Date().toISOString() })
        .eq("grant_id", grant.id)
        .is("revoked_at", null);
      if (revokeErr) {
        console.error("token: code-replay revoke failed", revokeErr.message);
      } else {
        console.warn("token: authorization code replayed; connection revoked", grant.user_id);
      }
      return oauthError("invalid_grant", "Authorization code already used.");
    }
    if (new Date(grant.expires_at).getTime() < Date.now()) {
      return oauthError("invalid_grant", "Authorization code expired.");
    }
    if (grant.client_id !== clientId) {
      return oauthError("invalid_grant", "client_id mismatch.");
    }
    if (grant.redirect_uri !== redirectUri) {
      return oauthError("invalid_grant", "redirect_uri mismatch.");
    }
    // RFC 8707: resource must match the grant (and our canonical resource).
    if (resource && resource !== grant.resource) {
      return oauthError("invalid_target", "resource mismatch.");
    }
    if (grant.resource !== RESOURCE) {
      return oauthError("invalid_target", "resource is not this server.");
    }

    // PKCE verification: base64url(SHA-256(verifier)) === stored challenge.
    const computed = await pkceChallengeFromVerifier(codeVerifier);
    if (computed !== grant.code_challenge) {
      return oauthError("invalid_grant", "PKCE verification failed.");
    }

    // Atomically consume the code (one-time use). The guard `consumed_at IS
    // NULL` makes this safe under concurrent /oauth/token calls: Postgres
    // serializes the row UPDATEs, so exactly one request claims the row and
    // any racing request matches zero rows. We only mint tokens if we won the
    // claim — never issue two token sets for the same code.
    const { data: claimed, error: claimErr } = await admin
      .from("mcp_authorization_grants")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", grant.id)
      .is("consumed_at", null)
      .select("id");
    if (claimErr) {
      console.error("token: code consume failed", claimErr.message);
      return oauthError("server_error", "Could not consume authorization code.", 500);
    }
    if (!claimed || claimed.length === 0) {
      return oauthError("invalid_grant", "Authorization code already used.");
    }

    // Copy client_name for the revoke UI.
    const { data: client } = await admin
      .from("mcp_clients")
      .select("client_name")
      .eq("client_id", clientId)
      .maybeSingle();

    const accessToken = randomToken(32);
    const refreshToken = randomToken(32);
    const tokenHash = await sha256Hex(accessToken);
    const refreshHash = await sha256Hex(refreshToken);
    const expiresAt = new Date(
      Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();

    const { error: tokErr } = await admin.from("mcp_access_tokens").insert({
      token_hash: tokenHash,
      refresh_hash: refreshHash,
      client_id: clientId,
      client_name: client?.client_name
        ? sanitizeClientName(client.client_name)
        : null,
      user_id: grant.user_id,
      scope: grant.scope ?? SCOPE,
      resource: grant.resource,
      expires_at: expiresAt,
      grant_id: grant.id,
    });
    if (tokErr) {
      console.error("token: access token insert failed", tokErr.message);
      return oauthError("server_error", "Could not issue token.", 500);
    }

    return jsonResponse({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: grant.scope ?? SCOPE,
    });
  }

  if (grantType === "refresh_token") {
    const refreshToken = params.get("refresh_token") ?? "";
    const clientId = params.get("client_id") ?? "";
    if (!refreshToken || !clientId) {
      return oauthError("invalid_request", "refresh_token and client_id are required.");
    }
    const refreshHash = await sha256Hex(refreshToken);
    const nowIso = new Date().toISOString();

    const { data: row } = await admin
      .from("mcp_access_tokens")
      .select("id, client_id, user_id, scope, revoked_at, created_at")
      .eq("refresh_hash", refreshHash)
      .maybeSingle();

    if (!row) {
      // Reuse detection (OAuth 2.1 / RFC 9700 § 4.14.2): a refresh token this
      // connection already rotated away from is being presented again. Either
      // the client or an attacker holds a stale copy; we can't tell which, so
      // the whole connection is revoked and the parent re-approves.
      // Exception: within 30s of the rotation it is almost certainly the
      // legitimate client retrying after a lost response, or a concurrent
      // refresh. That gets plain invalid_grant with no revoke.
      const { data: reused } = await admin
        .from("mcp_access_tokens")
        .select("id, user_id, refresh_rotated_at")
        .eq("prev_refresh_hash", refreshHash)
        .limit(1)
        .maybeSingle();
      if (reused && !isWithinRefreshReuseGrace(reused.refresh_rotated_at, Date.now())) {
        await admin
          .from("mcp_access_tokens")
          .update({ revoked_at: nowIso })
          .eq("id", reused.id)
          .is("revoked_at", null);
        console.warn("token: refresh token reuse; connection revoked", reused.user_id);
      }
      return oauthError("invalid_grant", "Invalid refresh token.");
    }
    if (row.revoked_at) {
      return oauthError("invalid_grant", "Invalid refresh token.");
    }
    if (row.client_id !== clientId) {
      return oauthError("invalid_grant", "Invalid refresh token.");
    }
    if (
      Date.now() - new Date(row.created_at).getTime() >
        REFRESH_ABSOLUTE_LIFETIME_MS
    ) {
      // Absolute 90-day lifetime: retire the connection so the revoke UI shows
      // it as ended; the parent reconnects from their assistant.
      await admin
        .from("mcp_access_tokens")
        .update({ revoked_at: nowIso })
        .eq("id", row.id)
        .is("revoked_at", null);
      return oauthError("invalid_grant", "This connection has expired. Reconnect from your AI assistant.");
    }

    // Rotate atomically: the UPDATE only matches while refresh_hash is still
    // the presented token, so two concurrent refreshes can't both succeed.
    const newAccess = randomToken(32);
    const newRefresh = randomToken(32);
    const newTokenHash = await sha256Hex(newAccess);
    const newRefreshHash = await sha256Hex(newRefresh);
    const expiresAt = new Date(
      Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();

    const { data: rotated, error: updErr } = await admin
      .from("mcp_access_tokens")
      .update({
        token_hash: newTokenHash,
        refresh_hash: newRefreshHash,
        prev_refresh_hash: refreshHash,
        refresh_rotated_at: nowIso,
        expires_at: expiresAt,
      })
      .eq("id", row.id)
      .eq("refresh_hash", refreshHash)
      .is("revoked_at", null)
      .select("id");
    if (updErr) {
      console.error("token: refresh rotation failed", updErr.message);
      return oauthError("server_error", "Could not rotate token.", 500);
    }
    if (!rotated || rotated.length === 0) {
      return oauthError("invalid_grant", "Invalid refresh token.");
    }

    return jsonResponse({
      access_token: newAccess,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: newRefresh,
      scope: row.scope ?? SCOPE,
    });
  }

  return oauthError("unsupported_grant_type", "Unsupported grant_type.");
}

// --- POST /mcp (Streamable HTTP JSON-RPC) ----------------------------------
interface ResolvedToken {
  user_id: string;
  id: string;
}

// Mcp-Session-Id is a random opaque identifier. It is NOT a security
// boundary and is not verified: every request is authenticated by its own
// bearer token, and no server-side state hangs off the session id.
function makeSessionId(): string {
  return randomToken(16);
}

async function handleMcpPost(req: Request, origin: string): Promise<Response> {
  const RESOURCE = `${origin}/mcp`;

  // Bearer auth.
  const authHeader = req.headers.get("Authorization") ?? "";
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!m) return unauthorizedMcp(origin);
  const bearer = m[1].trim();

  const admin = adminClient();
  const tokenHash = await sha256Hex(bearer);
  const { data: tokenRow } = await admin
    .from("mcp_access_tokens")
    .select("id, user_id, resource, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (
    !tokenRow ||
    tokenRow.revoked_at ||
    new Date(tokenRow.expires_at).getTime() < Date.now() ||
    tokenRow.resource !== RESOURCE // RFC 8707 audience check
  ) {
    return unauthorizedMcp(origin);
  }

  const resolved: ResolvedToken = {
    user_id: tokenRow.user_id,
    id: tokenRow.id,
  };

  // Stamp last_used_at (best effort; don't block the response on it).
  admin
    .from("mcp_access_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", resolved.id)
    .then(() => {}, () => {});

  // Parse JSON-RPC. Arrays (batch) rejected with a clear error in v1.
  let rpc: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (Array.isArray(parsed)) {
      return jsonResponse(
        rpcEnvelope(null, undefined, {
          code: -32600,
          message: "Batch requests are not supported.",
        }),
      );
    }
    if (!parsed || typeof parsed !== "object") {
      return jsonResponse(
        rpcEnvelope(null, undefined, {
          code: -32600,
          message: "Invalid request.",
        }),
      );
    }
    rpc = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse(
      rpcEnvelope(null, undefined, {
        code: -32700,
        message: "Parse error.",
      }),
    );
  }

  const method = typeof rpc.method === "string" ? rpc.method : "";
  const id = rpc.id;
  const params =
    rpc.params && typeof rpc.params === "object" && !Array.isArray(rpc.params)
      ? (rpc.params as Record<string, unknown>)
      : {};
  const isNotification = id === undefined; // JSON-RPC notification has no id.

  console.log("mcp:", method.slice(0, 64), "user", resolved.user_id);

  // notifications/initialized -> 202 no body.
  if (method === "notifications/initialized" || isNotification) {
    return new Response(null, { status: 202, headers: corsHeaders });
  }

  // initialize -> issue a session id bound to the user.
  if (method === "initialize") {
    const sessionId = makeSessionId();
    return jsonResponse(
      rpcEnvelope(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      }, undefined),
      200,
      { "Mcp-Session-Id": sessionId },
    );
  }

  // Non-initialize methods require the session id once it has been issued.
  const sessionHeader = req.headers.get("mcp-session-id");
  if (!sessionHeader) {
    return jsonResponse(
      rpcEnvelope(id, undefined, {
        code: -32600,
        message: "Missing Mcp-Session-Id header.",
      }),
    );
  }

  if (method === "tools/list") {
    return jsonResponse(
      rpcEnvelope(id, { tools: toMcpTools() }, undefined),
    );
  }

  if (method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = params.arguments;
    if (!name) {
      return jsonResponse(
        rpcEnvelope(id, undefined, {
          code: -32602,
          message: "tools/call requires a tool name.",
        }),
      );
    }

    let jwt: string;
    try {
      jwt = await mintUserJwt(resolved.user_id, 60);
    } catch (err) {
      console.error("tools/call: mintUserJwt failed", (err as Error).message);
      return jsonResponse(
        rpcEnvelope(id, undefined, {
          code: -32603,
          message: "Internal error.",
        }),
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userSb = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const r = await dispatchChildDataTool(userSb, name, args);
    return jsonResponse(
      rpcEnvelope(id, {
        content: [{ type: "text", text: r.content }],
        isError: !!r.is_error,
      }, undefined),
    );
  }

  // Unknown method. The method name is not echoed back.
  return jsonResponse(
    rpcEnvelope(id, undefined, {
      code: -32601,
      message: "Method not found.",
    }),
  );
}

// ===========================================================================
// Router
// ===========================================================================
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const origin = resolveOrigin();
  if (!origin) {
    console.error("mcp: APP_URL is not set; refusing to serve");
    return jsonResponse({ error: "server_error" }, 500);
  }
  const suffix = routeSuffix(new URL(req.url).pathname);

  try {
    // Discovery (GET).
    if (
      (suffix === "/.well-known/oauth-protected-resource" ||
        suffix === "/.well-known/oauth-protected-resource/mcp") &&
      req.method === "GET"
    ) {
      return handleProtectedResourceMetadata(origin);
    }
    if (
      suffix === "/.well-known/oauth-authorization-server" &&
      req.method === "GET"
    ) {
      return handleAuthServerMetadata(origin);
    }

    // OAuth endpoints.
    if (suffix === "/oauth/register" && req.method === "POST") {
      return await handleRegister(req);
    }
    if (suffix === "/oauth/authorize" && req.method === "GET") {
      return await handleAuthorize(req, origin);
    }
    if (suffix === "/oauth/client" && req.method === "GET") {
      return await handleClientInfo(req);
    }
    if (suffix === "/oauth/approve" && req.method === "POST") {
      return await handleApprove(req, origin);
    }
    if (suffix === "/oauth/token" && req.method === "POST") {
      return await handleToken(req, origin);
    }

    // MCP Streamable HTTP endpoint.
    if (suffix === "/mcp") {
      if (req.method === "POST") return await handleMcpPost(req, origin);
      if (req.method === "DELETE") {
        // Best-effort session termination. We hold no server-side session
        // state (the session id is random and unverified), so just acknowledge.
        return new Response(null, { status: 200, headers: corsHeaders });
      }
      if (req.method === "GET") {
        // No server-initiated SSE in v1 (spec-allowed for tool-only servers).
        return new Response("Method Not Allowed", {
          status: 405,
          headers: corsHeaders,
        });
      }
    }

    return jsonResponse({ error: "not_found" }, 404);
  } catch (err) {
    console.error("mcp router error", (err as Error).message);
    return jsonResponse({ error: "internal_error" }, 500);
  }
});
