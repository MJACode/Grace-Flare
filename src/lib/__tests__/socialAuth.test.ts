import { createHash } from "node:crypto";

const h = vi.hoisted(() => ({
  native: false,
  signInWithOAuth: vi.fn(async (..._args: unknown[]) => ({ data: {}, error: null as Error | null })),
  signInWithIdToken: vi.fn(async (..._args: unknown[]) => ({ data: {}, error: null as Error | null })),
  initialize: vi.fn(async (..._args: unknown[]) => {}),
  invoke: vi.fn(async (..._args: unknown[]) => ({ data: { stored: true }, error: null as { message: string } | null })),
  login: vi.fn(async (..._args: unknown[]): Promise<unknown> => ({
    provider: "apple",
    result: { idToken: "apple-id-token" },
  })),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => h.native },
}));

vi.mock("@capgo/capacitor-social-login", () => ({
  SocialLogin: { initialize: h.initialize, login: h.login },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { signInWithOAuth: h.signInWithOAuth, signInWithIdToken: h.signInWithIdToken },
    functions: { invoke: h.invoke },
  },
}));

import {
  isSocialProviderAvailable,
  peekOAuthReturnProvider,
  resetSocialAuthForTests,
  signInWithProvider,
} from "@/lib/socialAuth";

const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

beforeEach(() => {
  vi.clearAllMocks();
  resetSocialAuthForTests();
  localStorage.clear();
  h.native = false;
  vi.unstubAllEnvs();
});

describe("signInWithProvider on the web", () => {
  it("redirects through Supabase OAuth back to /auth and marks the return", async () => {
    await expect(signInWithProvider("google")).resolves.toBe("redirecting");

    expect(h.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth` },
    });
    expect(peekOAuthReturnProvider()).toBe("google");
    expect(h.login).not.toHaveBeenCalled();
  });

  it("clears the return marker and rethrows when the redirect can't start", async () => {
    h.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: new Error("provider disabled") });

    await expect(signInWithProvider("apple")).rejects.toThrow("provider disabled");
    expect(peekOAuthReturnProvider()).toBeNull();
  });
});

describe("signInWithProvider on iOS", () => {
  beforeEach(() => {
    h.native = true;
  });

  it("Apple: sends the SHA-256 of the nonce to Apple and the raw nonce to Supabase", async () => {
    await expect(signInWithProvider("apple")).resolves.toBe("signed_in");

    const loginArgs = h.login.mock.calls[0][0] as { provider: string; options: { nonce: string } };
    expect(loginArgs.provider).toBe("apple");
    const idTokenArgs = h.signInWithIdToken.mock.calls[0][0] as { provider: string; token: string; nonce: string };
    expect(idTokenArgs).toMatchObject({ provider: "apple", token: "apple-id-token" });
    expect(idTokenArgs.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(loginArgs.options.nonce).toBe(sha256Hex(idTokenArgs.nonce));
    expect(h.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("Google: same nonce split, using the online ID token", async () => {
    vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", "ios-client");
    vi.stubEnv("VITE_GOOGLE_WEB_CLIENT_ID", "web-client");
    h.login.mockResolvedValueOnce({
      provider: "google",
      result: { responseType: "online", idToken: "google-id-token" },
    });

    await expect(signInWithProvider("google")).resolves.toBe("signed_in");

    expect(h.initialize).toHaveBeenCalledWith({
      apple: {},
      google: { iOSClientId: "ios-client", iOSServerClientId: "web-client", mode: "online" },
    });
    const loginArgs = h.login.mock.calls[0][0] as { options: { nonce: string } };
    const idTokenArgs = h.signInWithIdToken.mock.calls[0][0] as { provider: string; token: string; nonce: string };
    expect(idTokenArgs).toMatchObject({ provider: "google", token: "google-id-token" });
    expect(loginArgs.options.nonce).toBe(sha256Hex(idTokenArgs.nonce));
  });

  it("Apple: sends the one-time authorization code to apple-siwa-token so deletion can revoke the link", async () => {
    h.login.mockResolvedValueOnce({
      provider: "apple",
      result: { idToken: "apple-id-token", accessToken: { token: "apple-auth-code" } },
    });

    await expect(signInWithProvider("apple")).resolves.toBe("signed_in");

    await vi.waitFor(() =>
      expect(h.invoke).toHaveBeenCalledWith("apple-siwa-token", {
        method: "POST",
        body: { authorizationCode: "apple-auth-code" },
      }),
    );
  });

  it("Apple: prefers an explicit authorizationCode when the plugin returns one", async () => {
    h.login.mockResolvedValueOnce({
      provider: "apple",
      result: { idToken: "apple-id-token", accessToken: { token: "real-access-token" }, authorizationCode: "the-code" },
    });

    await signInWithProvider("apple");

    await vi.waitFor(() =>
      expect(h.invoke).toHaveBeenCalledWith("apple-siwa-token", {
        method: "POST",
        body: { authorizationCode: "the-code" },
      }),
    );
  });

  it("Apple: stays signed in when storing the code fails or throws", async () => {
    const appleWithCode = {
      provider: "apple",
      result: { idToken: "apple-id-token", accessToken: { token: "apple-auth-code" } },
    };
    h.login.mockResolvedValueOnce(appleWithCode).mockResolvedValueOnce(appleWithCode);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    h.invoke.mockResolvedValueOnce({ data: null, error: { message: "function down" } });
    await expect(signInWithProvider("apple")).resolves.toBe("signed_in");
    await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(1));

    h.invoke.mockRejectedValueOnce(new Error("offline"));
    await expect(signInWithProvider("apple")).resolves.toBe("signed_in");
    await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(2));

    logged.mockRestore();
  });

  it("does not store anything when Apple sends no code, or for Google, or when sign-in fails", async () => {
    await signInWithProvider("apple");

    vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", "ios-client");
    h.login.mockResolvedValueOnce({
      provider: "google",
      result: { responseType: "online", idToken: "google-id-token", accessToken: { token: "google-access" } },
    });
    await signInWithProvider("google");

    h.login.mockResolvedValueOnce({
      provider: "apple",
      result: { idToken: "apple-id-token", accessToken: { token: "apple-auth-code" } },
    });
    h.signInWithIdToken.mockResolvedValueOnce({ data: {}, error: new Error("bad token") });
    await expect(signInWithProvider("apple")).rejects.toThrow("bad token");

    expect(h.invoke).not.toHaveBeenCalled();
  });

  it("returns cancelled, without touching Supabase, when the parent closes the sheet", async () => {
    h.login.mockRejectedValueOnce(Object.assign(new Error("The user canceled"), { code: "USER_CANCELLED" }));

    await expect(signInWithProvider("apple")).resolves.toBe("cancelled");
    expect(h.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("initializes the plugin once across sign-ins", async () => {
    await signInWithProvider("apple");
    await signInWithProvider("apple");
    expect(h.initialize).toHaveBeenCalledTimes(1);
  });

  it("hides Google when no iOS client ID is configured", () => {
    vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", "");
    expect(isSocialProviderAvailable("google")).toBe(false);
    expect(isSocialProviderAvailable("apple")).toBe(true);
    vi.stubEnv("VITE_GOOGLE_IOS_CLIENT_ID", "ios-client");
    expect(isSocialProviderAvailable("google")).toBe(true);
  });
});
