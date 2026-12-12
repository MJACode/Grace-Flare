// Sign in with Apple: token capture and revocation.
//
// Why: App Store Review Guideline 5.1.1(v) + Apple's account-deletion guidance
// say an app that offers Sign in with Apple must revoke the user's Apple token
// when the account is deleted. Deleting our rows alone leaves Grace Flare in
// the person's "Apps Using Apple ID" list with an active link.
//
// Flow:
//   1. iOS sign-in hands us a one-time authorization code (valid ~5 min).
//      apple-siwa-token exchanges it at Apple's /auth/token endpoint and keeps
//      the refresh token server-side in public.apple_siwa_tokens (RLS on, no
//      client access).
//   2. delete-account and inactive-account-purge call revokeAppleLinkForUser
//      before they delete the user. It posts the stored refresh token to
//      /auth/revoke. A missing token, missing secrets or an Apple error never
//      blocks the deletion; the outcome is logged and returned instead.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   APPLE_SIWA_KEY_ID       Key ID of a .p8 key with "Sign in with Apple" enabled
//   APPLE_SIWA_PRIVATE_KEY  contents of that AuthKey_XXXXXXXXXX.p8 (PKCS#8 PEM).
//                           Real newlines or literal "\n" escapes both work.
//   APPLE_SIWA_TEAM_ID      optional, falls back to APNS_TEAM_ID
//   APPLE_SIWA_CLIENT_ID    optional, the app's bundle id; defaults to com.graceflare.app
//
// No Deno or remote imports: WebCrypto + fetch only, so this runs in the edge
// runtime and under vitest (src/test/appleSiwa.test.ts).

import { pemToDer } from "./apns.ts";

export const APPLE_AUDIENCE = "https://appleid.apple.com";
export const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
export const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
export const DEFAULT_APPLE_CLIENT_ID = "com.graceflare.app";
export const APPLE_TOKENS_TABLE = "apple_siwa_tokens";

// Apple accepts a client secret for up to 6 months. We mint one per call, so
// keep it short.
const CLIENT_SECRET_TTL_SEC = 5 * 60;

type EnvGetter = (key: string) => string | undefined;

function denoEnv(): EnvGetter {
  const d = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno;
  return (k) => d?.env.get(k);
}

export type AppleSiwaConfig = {
  teamId: string;
  keyId: string;
  keyPem: string;
  clientId: string;
};

/** Reads the config from env. Returns null when a required secret is missing. */
export function readAppleSiwaConfig(get: EnvGetter = denoEnv()): AppleSiwaConfig | null {
  const keyPem = get("APPLE_SIWA_PRIVATE_KEY")?.trim();
  const keyId = get("APPLE_SIWA_KEY_ID")?.trim();
  const teamId = (get("APPLE_SIWA_TEAM_ID") ?? get("APNS_TEAM_ID"))?.trim();
  if (!keyPem || !keyId || !teamId) return null;
  return {
    teamId,
    keyId,
    keyPem,
    clientId: get("APPLE_SIWA_CLIENT_ID")?.trim() || DEFAULT_APPLE_CLIENT_ID,
  };
}

// --- Errors -----------------------------------------------------------------

/** Apple said no. Carries Apple's short error code, never a token or secret. */
export class AppleSiwaError extends Error {
  constructor(readonly code: string, readonly httpStatus: number | null) {
    super("apple_siwa_" + code);
    this.name = "AppleSiwaError";
  }
}

// --- Client secret (ES256 JWT) ------------------------------------------------

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlJson(value: unknown): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

function base64UrlDecodeToString(part: string): string {
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * The client_secret Apple wants on /auth/token and /auth/revoke: an ES256 JWT
 * signed with the Sign in with Apple key. iss = Team ID, sub = client_id (the
 * bundle id for native sign-in), aud = https://appleid.apple.com.
 */
export async function buildAppleClientSecret(
  config: AppleSiwaConfig,
  nowMs: number = Date.now(),
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(config.keyPem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const iat = Math.floor(nowMs / 1000);
  const signingInput = base64UrlJson({ alg: "ES256", kid: config.keyId }) + "." +
    base64UrlJson({
      iss: config.teamId,
      iat,
      exp: iat + CLIENT_SECRET_TTL_SEC,
      aud: APPLE_AUDIENCE,
      sub: config.clientId,
    });
  // WebCrypto's ECDSA output is already the raw r||s form JWS requires.
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signingInput),
  );
  return signingInput + "." + base64UrlEncode(new Uint8Array(sig));
}

/** Claims of a JWT, without verifying the signature. Only for tokens Apple just handed us over TLS. */
export function decodeJwtClaims(jwt: string): Record<string, unknown> | null {
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const parsed = JSON.parse(base64UrlDecodeToString(part));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// --- Apple REST calls -------------------------------------------------------

async function postForm(
  url: string,
  params: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; status: number; json: Record<string, unknown> | null }> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") json = parsed as Record<string, unknown>;
  } catch {
    // Apple's revoke success body is empty.
  }
  return { ok: res.ok, status: res.status, json };
}

function appleErrorCode(json: Record<string, unknown> | null): string {
  const code = json?.error;
  return typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : "unknown";
}

export type AppleTokenExchange = { refreshToken: string; idToken: string | null };

/** POST /auth/token with grant_type=authorization_code. */
export async function exchangeAuthorizationCode(
  config: AppleSiwaConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<AppleTokenExchange> {
  const res = await postForm(APPLE_TOKEN_URL, {
    client_id: config.clientId,
    client_secret: await buildAppleClientSecret(config, nowMs),
    code,
    grant_type: "authorization_code",
  }, fetchImpl);
  const refreshToken = res.json?.refresh_token;
  if (!res.ok || typeof refreshToken !== "string" || !refreshToken) {
    throw new AppleSiwaError(res.ok ? "no_refresh_token" : appleErrorCode(res.json), res.status);
  }
  const idToken = res.json?.id_token;
  return { refreshToken, idToken: typeof idToken === "string" ? idToken : null };
}

/**
 * POST /auth/revoke for a refresh token. Returns "already_revoked" when Apple
 * says the token is no longer valid (the user already removed the app in
 * their Apple ID settings), which is the outcome we want anyway.
 */
export async function revokeRefreshToken(
  config: AppleSiwaConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<"revoked" | "already_revoked"> {
  const res = await postForm(APPLE_REVOKE_URL, {
    client_id: config.clientId,
    client_secret: await buildAppleClientSecret(config, nowMs),
    token: refreshToken,
    token_type_hint: "refresh_token",
  }, fetchImpl);
  if (res.ok) return "revoked";
  const code = appleErrorCode(res.json);
  if (code === "invalid_grant") return "already_revoked";
  throw new AppleSiwaError(code, res.status);
}

// --- Token store ------------------------------------------------------------

/** The slice of the supabase-js service-role client these helpers use. */
export type SiwaStore = {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): PromiseLike<{
          data: { refresh_token: string; client_id: string } | null;
          error: { message: string } | null;
        }>;
      };
    };
    upsert(
      row: Record<string, unknown>,
      options: { onConflict: string },
    ): PromiseLike<{ error: { message: string } | null }>;
  };
};

type Logger = (event: string, detail: Record<string, unknown>) => void;

const defaultLog: Logger = (event, detail) => console.warn(event, JSON.stringify(detail));

/** The Apple "sub" of a Supabase user's Apple identity, or null when they have none. */
export function appleSubFromUser(
  user: { identities?: { provider?: string; provider_id?: string; identity_data?: Record<string, unknown> | null }[] | null },
): string | null {
  const identity = user.identities?.find((i) => i.provider === "apple");
  if (!identity) return null;
  const sub = identity.identity_data?.sub ?? identity.provider_id;
  return typeof sub === "string" && sub ? sub : null;
}

export type StoreAppleTokenResult = "stored" | "not_apple_user" | "identity_mismatch";

/**
 * Exchanges the one-time authorization code and stores the refresh token for
 * the signed-in user. The id_token Apple returns must carry the same "sub" as
 * the user's Apple identity, so a code can only ever be stored against the
 * account it signed in. Throws AppleSiwaError when Apple rejects the exchange.
 */
export async function storeAppleTokenForUser(deps: {
  admin: SiwaStore;
  user: { id: string; identities?: Parameters<typeof appleSubFromUser>[0]["identities"] };
  code: string;
  config: AppleSiwaConfig;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<StoreAppleTokenResult> {
  const expectedSub = appleSubFromUser(deps.user);
  if (!expectedSub) return "not_apple_user";

  const exchange = await exchangeAuthorizationCode(
    deps.config,
    deps.code,
    deps.fetchImpl ?? fetch,
    deps.nowMs,
  );
  const claims = exchange.idToken ? decodeJwtClaims(exchange.idToken) : null;
  if (!claims || claims.sub !== expectedSub) return "identity_mismatch";

  const { error } = await deps.admin.from(APPLE_TOKENS_TABLE).upsert({
    user_id: deps.user.id,
    refresh_token: exchange.refreshToken,
    client_id: deps.config.clientId,
    updated_at: new Date(deps.nowMs ?? Date.now()).toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw new AppleSiwaError("store_failed", null);
  return "stored";
}

export type AppleRevokeOutcome =
  | "revoked"
  | "already_revoked"
  | "no_token"
  | "not_configured"
  | "failed";

/**
 * Revokes the user's Sign in with Apple link, if we hold a token for it. Never
 * throws: deletion must go ahead whatever happens here. Call it BEFORE the
 * user row is deleted (the token row goes with it).
 */
export async function revokeAppleLinkForUser(deps: {
  admin: SiwaStore;
  uid: string;
  /** True when the user has an Apple identity, so a missing token is worth a log line. */
  isAppleUser?: boolean;
  getEnv?: EnvGetter;
  fetchImpl?: typeof fetch;
  log?: Logger;
}): Promise<AppleRevokeOutcome> {
  const log = deps.log ?? defaultLog;
  try {
    const { data, error } = await deps.admin
      .from(APPLE_TOKENS_TABLE)
      .select("refresh_token, client_id")
      .eq("user_id", deps.uid)
      .maybeSingle();
    if (error) {
      log("apple_revoke_lookup_failed", { uid: deps.uid, message: error.message });
      return "failed";
    }
    if (!data) {
      // Apple users who signed in before token capture shipped have nothing to
      // revoke here. Say so, so the gap is visible. Email users are silent.
      if (deps.isAppleUser) log("apple_revoke_no_token", { uid: deps.uid });
      return "no_token";
    }

    const config = readAppleSiwaConfig(deps.getEnv);
    if (!config) {
      log("apple_revoke_not_configured", { uid: deps.uid });
      return "not_configured";
    }
    // Revoke as the client the token was issued to.
    const outcome = await revokeRefreshToken(
      { ...config, clientId: data.client_id },
      data.refresh_token,
      deps.fetchImpl ?? fetch,
    );
    return outcome;
  } catch (err) {
    log("apple_revoke_failed", {
      uid: deps.uid,
      code: err instanceof AppleSiwaError ? err.code : "unexpected",
      httpStatus: err instanceof AppleSiwaError ? err.httpStatus : null,
    });
    return "failed";
  }
}
