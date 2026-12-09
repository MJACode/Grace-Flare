import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

type Listener = (event: string, session: unknown) => void;

const h = vi.hoisted(() => ({
  native: true,
  listener: null as null | ((event: string, session: unknown) => void),
  resolveGetSession: null as null | ((session: unknown) => void),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => h.native, getPlatform: () => (h.native ? "ios" : "web") },
}));
vi.mock("@capacitor/push-notifications", () => ({ PushNotifications: {} }));
vi.mock("@/lib/pushNotifications", () => ({ unregisterPush: async () => {} }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: Listener) => {
        h.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      // Never settles on its own: supabase-js stuck refreshing an expired token
      // with no signal.
      getSession: () =>
        new Promise((resolve) => {
          h.resolveGetSession = (session) => resolve({ data: { session }, error: null });
        }),
      signOut: async () => ({ error: null }),
    },
  },
}));

import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { AUTH_STORAGE_KEY } from "@/lib/offlineCache";

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
const stored = { access_token: "expired", refresh_token: "r", user: { id: "u1" } };

beforeEach(() => {
  h.native = true;
  h.listener = null;
  h.resolveGetSession = null;
});
afterEach(() => localStorage.clear());

describe("native launch with a stored session", () => {
  beforeEach(() => localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored)));

  it("opens on the first render without waiting for supabase-js", () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(false);
    expect(result.current.user?.id).toBe("u1");
  });

  it("keeps the stored session when getSession resolves empty offline", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(async () => h.resolveGetSession?.(null));
    await act(async () => h.listener?.("INITIAL_SESSION", null));
    expect(result.current.user?.id).toBe("u1");
    expect(result.current.loading).toBe(false);
  });

  it("takes supabase-js's refreshed session once it arrives", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    const refreshed = { ...stored, access_token: "fresh" };
    await act(async () => h.listener?.("TOKEN_REFRESHED", refreshed));
    expect(result.current.session?.access_token).toBe("fresh");
  });

  it("still signs out on SIGNED_OUT", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(async () => h.listener?.("SIGNED_OUT", null));
    expect(result.current.user).toBeNull();
  });
});

describe("native launch with nothing stored", () => {
  it("waits for supabase-js as before", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
    await act(async () => h.resolveGetSession?.(null));
    expect(result.current.loading).toBe(false);
    expect(result.current.user).toBeNull();
  });
});

describe("web", () => {
  it("ignores a stored session and waits for supabase-js", async () => {
    h.native = false;
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
    expect(result.current.user).toBeNull();

    await act(async () => h.resolveGetSession?.(null));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });
});
