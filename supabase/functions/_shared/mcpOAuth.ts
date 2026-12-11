// Pure validation helpers for the `mcp` edge function's OAuth endpoints.
//
// No Deno or network imports, so vitest can exercise them directly
// (src/test/mcpHardening.server.test.ts). Every check here runs BEFORE any
// database work, and every rejection uses a fixed message: request values are
// never echoed back to the caller.

export const MCP_SCOPE = "child:read";

// RFC 7591 registration limits (M4).
export const MAX_REGISTER_BODY_BYTES = 16 * 1024;
export const MAX_REDIRECT_URIS = 5;
export const MAX_REDIRECT_URI_LENGTH = 512;
export const MAX_CLIENT_NAME_LENGTH = 64;
export const DEFAULT_CLIENT_NAME = "MCP Client";

// A connection can be refreshed for at most this long after it was first
// issued; after that the user re-approves in Grace Flare (M3).
export const REFRESH_ABSOLUTE_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

// A refresh token presented again within this window of its own rotation is
// treated as a lost response or a concurrent refresh from the legitimate
// client: plain invalid_grant, no revoke. Later than this it is reuse and the
// connection is revoked.
export const REFRESH_REUSE_GRACE_MS = 30 * 1000;

export function isWithinRefreshReuseGrace(
  rotatedAt: string | null | undefined,
  nowMs: number,
): boolean {
  if (!rotatedAt) return false;
  const t = new Date(rotatedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return nowMs - t >= 0 && nowMs - t <= REFRESH_REUSE_GRACE_MS;
}

// RFC 7636 § 4.1: code_verifier = 43*128 unreserved characters.
const CODE_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
// RFC 7636 § 4.2: S256 challenge = base64url(SHA-256(verifier)), no padding,
// which is always exactly 43 characters.
const S256_CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

export function isValidCodeVerifier(v: unknown): v is string {
  return typeof v === "string" && CODE_VERIFIER_RE.test(v);
}

export function isValidS256Challenge(c: unknown): c is string {
  return typeof c === "string" && S256_CHALLENGE_RE.test(c);
}

// The only scope this server grants is child:read. Absent or blank means the
// default. Anything else (including extra scopes) is invalid_scope.
export function normalizeScope(raw: unknown): string | null {
  if (raw === undefined || raw === null) return MCP_SCOPE;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === MCP_SCOPE) return MCP_SCOPE;
  return null;
}

// Trim, drop control characters, cap at 64. Blank -> the generic default.
export function sanitizeClientName(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_CLIENT_NAME;
  const cleaned = Array.from(raw)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join("")
    .trim();
  if (!cleaned) return DEFAULT_CLIENT_NAME;
  return Array.from(cleaned).slice(0, MAX_CLIENT_NAME_LENGTH).join("").trim();
}

export function isAllowedRedirectUri(uri: unknown): uri is string {
  if (typeof uri !== "string") return false;
  if (uri.length === 0 || uri.length > MAX_REDIRECT_URI_LENGTH) return false;
  // RFC 6749 § 3.1.2: the redirection endpoint MUST NOT include a fragment.
  if (uri.includes("#")) return false;
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  if (parsed.protocol === "https:") return true;
  return (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  );
}

export type RegistrationResult =
  | { ok: true; redirectUris: string[]; clientName: string }
  | { ok: false; error: string; description: string };

export function validateRegistration(body: unknown): RegistrationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error: "invalid_client_metadata",
      description: "Body must be a JSON object.",
    };
  }
  const b = body as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > MAX_REDIRECT_URIS
  ) {
    return {
      ok: false,
      error: "invalid_redirect_uri",
      description:
        `redirect_uris must be an array of 1 to ${MAX_REDIRECT_URIS} URIs.`,
    };
  }
  for (const u of uris) {
    if (!isAllowedRedirectUri(u)) {
      return {
        ok: false,
        error: "invalid_redirect_uri",
        description:
          `Each redirect_uri must be an https:// (or http://localhost) URI of at most ${MAX_REDIRECT_URI_LENGTH} characters, without a fragment.`,
      };
    }
  }
  return {
    ok: true,
    redirectUris: uris as string[],
    clientName: sanitizeClientName(b.client_name),
  };
}

/**
 * The route after the function name. Hosted Supabase hands the function a
 * pathname that starts with `/mcp` (the function's name), e.g. `/mcp/oauth/register`
 * or, through the Vercel `/mcp` rewrite, `/mcp/mcp`. Local `supabase functions
 * serve` and some proxies pass `/functions/v1/mcp/...`. Strip whichever prefix is
 * present, exactly once, so `/mcp/mcp` resolves to the MCP endpoint `/mcp`.
 */
export function routeSuffix(pathname: string): string {
  let p = pathname;
  for (const prefix of ["/functions/v1/mcp", "/mcp"]) {
    if (p === prefix || p.startsWith(prefix + "/")) {
      p = p.slice(prefix.length);
      break;
    }
  }
  if (!p.startsWith("/")) p = "/" + p;
  if (p.length > 1 && p.endsWith("/")) p = p.replace(/\/+$/, "");
  return p;
}
