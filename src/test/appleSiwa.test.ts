import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  APPLE_REVOKE_URL,
  APPLE_TOKEN_URL,
  AppleSiwaError,
  appleSubFromUser,
  buildAppleClientSecret,
  decodeJwtClaims,
  exchangeAuthorizationCode,
  readAppleSiwaConfig,
  revokeAppleLinkForUser,
  revokeRefreshToken,
  storeAppleTokenForUser,
  type AppleSiwaConfig,
  type SiwaStore,
} from "../../supabase/functions/_shared/appleSiwa";

// Sign in with Apple token capture + revoke, imported straight from
// supabase/functions/_shared (same pattern as apns.server.test.ts).

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function b64urlDecode(s: string): Uint8Array {
  return Uint8Array.from(Buffer.from(s, "base64url"));
}

function fakeIdToken(claims: Record<string, unknown>): string {
  return b64urlJson({ alg: "RS256" }) + "." + b64urlJson(claims) + ".sig";
}

let pem: string;
let publicKey: CryptoKey;
let config: AppleSiwaConfig;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const b64 = Buffer.from(der).toString("base64").replace(/(.{64})/g, "$1\n");
  pem = "-----BEGIN PRIVATE KEY-----\n" + b64 + "\n-----END PRIVATE KEY-----\n";
  publicKey = pair.publicKey;
  config = { teamId: "TEAM123456", keyId: "KEY1234567", keyPem: pem, clientId: "com.graceflare.app" };
});

function appleResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? "" : JSON.stringify(body), { status });
}

function formOf(init: RequestInit | undefined): URLSearchParams {
  return new URLSearchParams(String(init?.body));
}

describe("readAppleSiwaConfig", () => {
  it("returns null when the key or key id is missing", () => {
    expect(readAppleSiwaConfig(() => undefined)).toBeNull();
    const env: Record<string, string> = { APPLE_SIWA_KEY_ID: "id", APPLE_SIWA_TEAM_ID: "team" };
    expect(readAppleSiwaConfig((k) => env[k])).toBeNull();
  });

  it("defaults the client id to the bundle id and falls back to APNS_TEAM_ID", () => {
    const env: Record<string, string> = {
      APPLE_SIWA_KEY_ID: "id",
      APPLE_SIWA_PRIVATE_KEY: "pem",
      APNS_TEAM_ID: "team",
    };
    expect(readAppleSiwaConfig((k) => env[k])).toEqual({
      teamId: "team",
      keyId: "id",
      keyPem: "pem",
      clientId: "com.graceflare.app",
    });
    env.APPLE_SIWA_TEAM_ID = "other";
    env.APPLE_SIWA_CLIENT_ID = "com.example.web";
    expect(readAppleSiwaConfig((k) => env[k])).toMatchObject({ teamId: "other", clientId: "com.example.web" });
  });
});

describe("buildAppleClientSecret", () => {
  it("is an ES256 JWT with Apple's claims and a valid signature", async () => {
    const nowMs = 1_760_000_000_000;
    const jwt = await buildAppleClientSecret(config, nowMs);
    const [h, p, s] = jwt.split(".");

    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({
      iss: "TEAM123456",
      iat: 1_760_000_000,
      exp: 1_760_000_300,
      aud: "https://appleid.apple.com",
      sub: "com.graceflare.app",
    });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      b64urlDecode(s),
      new TextEncoder().encode(h + "." + p),
    );
    expect(ok).toBe(true);
  });
});

describe("exchangeAuthorizationCode", () => {
  it("posts the code to /auth/token and returns the refresh token", async () => {
    const fetchImpl = vi.fn(async () =>
      appleResponse(200, { refresh_token: "r-token", id_token: "id.tok.en", access_token: "a" })
    );
    const out = await exchangeAuthorizationCode(config, "the-code", fetchImpl as unknown as typeof fetch);

    expect(out).toEqual({ refreshToken: "r-token", idToken: "id.tok.en" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(APPLE_TOKEN_URL);
    expect(init.method).toBe("POST");
    const form = formOf(init);
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("code")).toBe("the-code");
    expect(form.get("client_id")).toBe("com.graceflare.app");
    expect(form.get("client_secret")?.split(".")).toHaveLength(3);
  });

  it("throws AppleSiwaError with Apple's error code, never the response body", async () => {
    const fetchImpl = vi.fn(async () =>
      appleResponse(400, { error: "invalid_grant", error_description: "secret detail" })
    );
    const err = await exchangeAuthorizationCode(config, "x", fetchImpl as unknown as typeof fetch).catch((e) => e);
    expect(err).toBeInstanceOf(AppleSiwaError);
    expect(err.code).toBe("invalid_grant");
    expect(err.httpStatus).toBe(400);
    expect(err.message).not.toContain("secret detail");
  });

  it("rejects a 200 without a refresh token", async () => {
    const fetchImpl = vi.fn(async () => appleResponse(200, { access_token: "a" }));
    await expect(exchangeAuthorizationCode(config, "x", fetchImpl as unknown as typeof fetch)).rejects.toMatchObject({
      code: "no_refresh_token",
    });
  });
});

describe("revokeRefreshToken", () => {
  it("posts the refresh token with token_type_hint=refresh_token", async () => {
    const fetchImpl = vi.fn(async () => appleResponse(200));
    await expect(revokeRefreshToken(config, "r-token", fetchImpl as unknown as typeof fetch)).resolves.toBe("revoked");

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(APPLE_REVOKE_URL);
    const form = formOf(init);
    expect(form.get("token")).toBe("r-token");
    expect(form.get("token_type_hint")).toBe("refresh_token");
    expect(form.get("client_id")).toBe("com.graceflare.app");
  });

  it("treats invalid_grant as already revoked and throws on anything else", async () => {
    const gone = vi.fn(async () => appleResponse(400, { error: "invalid_grant" }));
    await expect(revokeRefreshToken(config, "t", gone as unknown as typeof fetch)).resolves.toBe("already_revoked");

    const bad = vi.fn(async () => appleResponse(401, { error: "invalid_client" }));
    await expect(revokeRefreshToken(config, "t", bad as unknown as typeof fetch)).rejects.toMatchObject({
      code: "invalid_client",
      httpStatus: 401,
    });
  });
});

describe("decodeJwtClaims / appleSubFromUser", () => {
  it("reads claims and returns null for junk", () => {
    expect(decodeJwtClaims(fakeIdToken({ sub: "abc" }))).toEqual({ sub: "abc" });
    expect(decodeJwtClaims("nope")).toBeNull();
    expect(decodeJwtClaims("a.@@@.c")).toBeNull();
  });

  it("finds the Apple sub on the user's Apple identity only", () => {
    expect(appleSubFromUser({ identities: [{ provider: "google", identity_data: { sub: "g" } }] })).toBeNull();
    expect(appleSubFromUser({ identities: [] })).toBeNull();
    expect(appleSubFromUser({})).toBeNull();
    expect(appleSubFromUser({ identities: [{ provider: "apple", identity_data: { sub: "apple-sub" } }] })).toBe(
      "apple-sub",
    );
    expect(appleSubFromUser({ identities: [{ provider: "apple", provider_id: "pid" }] })).toBe("pid");
  });
});

type Row = { refresh_token: string; client_id: string };

function fakeStore(opts: { row?: Row | null; selectError?: string; upsertError?: string } = {}) {
  const upsert = vi.fn(async (_row: Record<string, unknown>, _o: { onConflict: string }) => ({
    error: opts.upsertError ? { message: opts.upsertError } : null,
  }));
  const eq = vi.fn((_c: string, _v: string) => ({
    maybeSingle: async () => ({
      data: opts.row ?? null,
      error: opts.selectError ? { message: opts.selectError } : null,
    }),
  }));
  const from = vi.fn((_table: string) => ({ select: (_cols: string) => ({ eq }), upsert }));
  return { store: { from } as unknown as SiwaStore, from, eq, upsert };
}

describe("storeAppleTokenForUser", () => {
  const appleUser = { id: "u1", identities: [{ provider: "apple", identity_data: { sub: "apple-sub" } }] };

  it("exchanges the code and upserts the refresh token for the signed-in user", async () => {
    const { store, from, upsert } = fakeStore();
    const fetchImpl = vi.fn(async () =>
      appleResponse(200, { refresh_token: "r-token", id_token: fakeIdToken({ sub: "apple-sub" }) })
    );

    const out = await storeAppleTokenForUser({
      admin: store,
      user: appleUser,
      code: "c",
      config,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      nowMs: 1_760_000_000_000,
    });

    expect(out).toBe("stored");
    expect(from).toHaveBeenCalledWith("apple_siwa_tokens");
    expect(upsert).toHaveBeenCalledWith(
      {
        user_id: "u1",
        refresh_token: "r-token",
        client_id: "com.graceflare.app",
        updated_at: new Date(1_760_000_000_000).toISOString(),
      },
      { onConflict: "user_id" },
    );
  });

  it("does not call Apple for a user without an Apple identity", async () => {
    const { store, upsert } = fakeStore();
    const fetchImpl = vi.fn();
    const out = await storeAppleTokenForUser({
      admin: store,
      user: { id: "u2", identities: [{ provider: "email" }] },
      code: "c",
      config,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out).toBe("not_apple_user");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("refuses a token whose Apple sub is not the user's Apple identity", async () => {
    const { store, upsert } = fakeStore();
    const fetchImpl = vi.fn(async () =>
      appleResponse(200, { refresh_token: "r", id_token: fakeIdToken({ sub: "someone-else" }) })
    );
    const out = await storeAppleTokenForUser({
      admin: store,
      user: appleUser,
      code: "c",
      config,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out).toBe("identity_mismatch");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("throws when the row can't be written", async () => {
    const { store } = fakeStore({ upsertError: "boom" });
    const fetchImpl = vi.fn(async () =>
      appleResponse(200, { refresh_token: "r", id_token: fakeIdToken({ sub: "apple-sub" }) })
    );
    await expect(
      storeAppleTokenForUser({
        admin: store,
        user: appleUser,
        code: "c",
        config,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "store_failed" });
  });
});

describe("revokeAppleLinkForUser", () => {
  const env: Record<string, string> = {
    APPLE_SIWA_KEY_ID: "KEY1234567",
    APPLE_SIWA_PRIVATE_KEY: "",
    APPLE_SIWA_TEAM_ID: "TEAM123456",
  };
  const getEnv = (k: string) => (k === "APPLE_SIWA_PRIVATE_KEY" ? pem : env[k]);

  it("revokes the stored token as the client it was issued to", async () => {
    const { store, eq } = fakeStore({ row: { refresh_token: "r-token", client_id: "com.graceflare.app" } });
    const fetchImpl = vi.fn(async () => appleResponse(200));

    const out = await revokeAppleLinkForUser({
      admin: store,
      uid: "u1",
      getEnv,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(out).toBe("revoked");
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    const form = formOf((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]);
    expect(form.get("token")).toBe("r-token");
    expect(form.get("client_id")).toBe("com.graceflare.app");
  });

  it("returns no_token without calling Apple, and logs only for Apple users", async () => {
    const { store } = fakeStore({ row: null });
    const fetchImpl = vi.fn();
    const log = vi.fn();

    expect(
      await revokeAppleLinkForUser({ admin: store, uid: "u1", getEnv, fetchImpl: fetchImpl as unknown as typeof fetch, log }),
    ).toBe("no_token");
    expect(log).not.toHaveBeenCalled();

    expect(
      await revokeAppleLinkForUser({
        admin: store,
        uid: "u1",
        isAppleUser: true,
        getEnv,
        fetchImpl: fetchImpl as unknown as typeof fetch,
        log,
      }),
    ).toBe("no_token");
    expect(log).toHaveBeenCalledWith("apple_revoke_no_token", { uid: "u1" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns not_configured when a token exists but the secrets are not set", async () => {
    const { store } = fakeStore({ row: { refresh_token: "r", client_id: "c" } });
    const fetchImpl = vi.fn();
    const out = await revokeAppleLinkForUser({
      admin: store,
      uid: "u1",
      getEnv: () => undefined,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      log: vi.fn(),
    });
    expect(out).toBe("not_configured");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never throws: Apple errors and lookup errors come back as failed, with no token in the log", async () => {
    const log = vi.fn();
    const { store } = fakeStore({ row: { refresh_token: "r-secret-token", client_id: "com.graceflare.app" } });
    const apple500 = vi.fn(async () => appleResponse(500, { error: "server_error" }));
    expect(
      await revokeAppleLinkForUser({ admin: store, uid: "u1", getEnv, fetchImpl: apple500 as unknown as typeof fetch, log }),
    ).toBe("failed");
    expect(log).toHaveBeenCalledWith("apple_revoke_failed", { uid: "u1", code: "server_error", httpStatus: 500 });
    expect(JSON.stringify(log.mock.calls)).not.toContain("r-secret-token");

    const network = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(
      await revokeAppleLinkForUser({ admin: store, uid: "u1", getEnv, fetchImpl: network as unknown as typeof fetch, log }),
    ).toBe("failed");

    const broken = fakeStore({ selectError: "relation does not exist" });
    expect(
      await revokeAppleLinkForUser({ admin: broken.store, uid: "u1", getEnv, log }),
    ).toBe("failed");
  });

  it("counts an already-revoked token as done", async () => {
    const { store } = fakeStore({ row: { refresh_token: "r", client_id: "com.graceflare.app" } });
    const gone = vi.fn(async () => appleResponse(400, { error: "invalid_grant" }));
    expect(
      await revokeAppleLinkForUser({ admin: store, uid: "u1", getEnv, fetchImpl: gone as unknown as typeof fetch }),
    ).toBe("already_revoked");
  });
});
