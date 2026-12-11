import { Capacitor } from "@capacitor/core";
import { SocialLogin } from "@capgo/capacitor-social-login";
import { supabase } from "@/integrations/supabase/client";

export type SocialProvider = "apple" | "google";

export const SOCIAL_PROVIDER_LABEL: Record<SocialProvider, string> = {
  apple: "Apple",
  google: "Google",
};

// Set before a web OAuth redirect so /auth can tell a failed provider return
// apart from a failed email-confirmation link.
const OAUTH_RETURN_KEY = "oauth_return_provider";

/**
 * Ships dark: the buttons only render once provider setup is done and
 * VITE_SOCIAL_AUTH_ENABLED is exactly "true". The consent gate for an existing
 * social session does not depend on this.
 */
export function isSocialAuthEnabled(): boolean {
  return import.meta.env.VITE_SOCIAL_AUTH_ENABLED === "true";
}

export function isSocialProvider(value: unknown): value is SocialProvider {
  return value === "apple" || value === "google";
}

/** Google on iOS needs its own client ID; without one the button would only ever fail. */
export function isSocialProviderAvailable(provider: SocialProvider): boolean {
  if (provider === "google" && Capacitor.isNativePlatform()) {
    return !!import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID;
  }
  return true;
}

/** The provider stashed before a web OAuth redirect, if this page load is its return. */
export function peekOAuthReturnProvider(): SocialProvider | null {
  try {
    const value = localStorage.getItem(OAUTH_RETURN_KEY);
    return isSocialProvider(value) ? value : null;
  } catch {
    // Storage unavailable: fall back to the generic return copy.
    return null;
  }
}

export function clearOAuthReturnProvider(): void {
  try {
    localStorage.removeItem(OAUTH_RETURN_KEY);
  } catch {
    // Nothing to clear.
  }
}

export type SocialSignInResult = "redirecting" | "signed_in" | "cancelled";

export async function signInWithProvider(provider: SocialProvider): Promise<SocialSignInResult> {
  if (!Capacitor.isNativePlatform()) {
    localStorage.setItem(OAUTH_RETURN_KEY, provider);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth` },
    });
    if (error) {
      localStorage.removeItem(OAUTH_RETURN_KEY);
      throw error;
    }
    return "redirecting";
  }

  // The iOS WebView only navigates to app-bound domains, so the provider's web
  // sign-in page can't load. The native sheet returns an ID token instead.
  await initializeNative();
  // Apple and Google both put the nonce we send into the ID token as-is;
  // Supabase hashes the raw nonce and compares, so they get the hash.
  const rawNonce = randomNonce();
  const hashedNonce = await sha256Hex(rawNonce);

  let idToken: string | null;
  try {
    if (provider === "apple") {
      const { result } = await SocialLogin.login({
        provider: "apple",
        options: { scopes: ["email", "name"], nonce: hashedNonce },
      });
      idToken = result.idToken;
    } else {
      const { result } = await SocialLogin.login({
        provider: "google",
        options: { scopes: ["email", "profile"], nonce: hashedNonce },
      });
      idToken = result.responseType === "online" ? result.idToken : null;
    }
  } catch (err) {
    if ((err as { code?: string } | null)?.code === "USER_CANCELLED") return "cancelled";
    throw err;
  }

  if (!idToken) {
    throw new Error(`${SOCIAL_PROVIDER_LABEL[provider]} didn't return a sign-in token.`);
  }

  const { error } = await supabase.auth.signInWithIdToken({ provider, token: idToken, nonce: rawNonce });
  if (error) throw error;
  return "signed_in";
}

let nativeInit: Promise<void> | null = null;

function initializeNative(): Promise<void> {
  nativeInit ??= SocialLogin.initialize({
    apple: {},
    ...(import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID
      ? {
          google: {
            iOSClientId: import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID,
            iOSServerClientId: import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID,
            mode: "online" as const,
          },
        }
      : {}),
  }).catch((err) => {
    nativeInit = null;
    throw err;
  });
  return nativeInit;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomNonce(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

/** Test-only: drops the memoised native initialize. */
export function resetSocialAuthForTests(): void {
  nativeInit = null;
}
