import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Auth from "@/pages/Auth";

const h = vi.hoisted(() => ({
  session: null as unknown,
  geo: { blocked: false, loading: false },
  signInWithProvider: vi.fn(async (..._args: unknown[]) => "signed_in"),
  rpc: vi.fn(async (..._args: unknown[]) => ({ data: true, error: null as { message: string } | null })),
  profile: { data_consent_given_at: null as string | null },
  from: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: h.session, loading: false, signOut: vi.fn() }),
}));
vi.mock("@/hooks/useGeoBlock", () => ({ useGeoBlock: () => h.geo }));
vi.mock("@/lib/partnerInvite", () => ({ peekPendingInvite: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/socialAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/socialAuth")>()),
  isSocialProviderAvailable: () => true,
  signInWithProvider: h.signInWithProvider,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { exchangeCodeForSession: vi.fn() }, rpc: h.rpc, from: h.from },
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const sessionFor = (provider: string) => ({ user: { id: "u-1", app_metadata: { provider }, user_metadata: {} } });

function renderAuth() {
  return render(
    <MemoryRouter initialEntries={["/auth"]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const stash = (provider: string, at = Date.now()) =>
  localStorage.setItem("pending_consent_version", JSON.stringify({ version: "1.0", provider, at }));
const stashed = () => JSON.parse(localStorage.getItem("pending_consent_version") ?? "null");

const apple = () => screen.getByRole("button", { name: "Continue with Apple" });
const google = () => screen.getByRole("button", { name: "Continue with Google" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_SOCIAL_AUTH_ENABLED", "true");
  localStorage.clear();
  h.session = null;
  h.geo = { blocked: false, loading: false };
  h.profile = { data_consent_given_at: null };
  h.from.mockImplementation(() => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.profile, error: null }) }) }),
  }));
});

describe("Auth social buttons", () => {
  it("signup: Apple sits above Google and both wait for the Terms checkbox", async () => {
    renderAuth();
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    const [first, second] = screen.getAllByRole("button", { name: /^Continue with/ });
    expect(first).toHaveTextContent("Continue with Apple");
    expect(second).toHaveTextContent("Continue with Google");
    expect(apple()).toBeDisabled();
    expect(google()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Create Account" })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(apple()).toBeEnabled();
    expect(google()).toBeEnabled();

    fireEvent.click(apple());
    await waitFor(() => expect(h.signInWithProvider).toHaveBeenCalledWith("apple"));
    expect(stashed()).toMatchObject({ version: "1.0", provider: "apple", at: expect.any(Number) });
  });

  it("login: buttons work without a checkbox and carry no consent", async () => {
    stash("google");
    renderAuth();

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(google()).toBeEnabled();
    fireEvent.click(google());
    await waitFor(() => expect(h.signInWithProvider).toHaveBeenCalledWith("google"));
    expect(localStorage.getItem("pending_consent_version")).toBeNull();
  });

  it("a cancelled native sheet clears the consent stash", async () => {
    h.signInWithProvider.mockResolvedValueOnce("cancelled");
    renderAuth();
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(apple());

    await waitFor(() => expect(apple()).toBeEnabled());
    expect(localStorage.getItem("pending_consent_version")).toBeNull();
  });

  it("Back restoring the page from the bfcache clears the stuck spinner", async () => {
    h.signInWithProvider.mockResolvedValueOnce("redirecting");
    renderAuth();
    fireEvent.click(apple());
    await waitFor(() => expect(h.signInWithProvider).toHaveBeenCalled());
    expect(apple()).toBeDisabled();

    fireEvent(window, Object.assign(new Event("pageshow"), { persisted: false }));
    expect(apple()).toBeDisabled();
    fireEvent(window, Object.assign(new Event("pageshow"), { persisted: true }));
    await waitFor(() => expect(apple()).toBeEnabled());
  });

  it("an email/password login clears a leftover stash", async () => {
    stash("google");
    renderAuth();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "pat@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(localStorage.getItem("pending_consent_version")).toBeNull();
  });

  it("geo-blocked: hidden on login and on signup", () => {
    h.geo = { blocked: true, loading: false };
    renderAuth();
    expect(screen.queryByRole("button", { name: /^Continue with/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(screen.getByText("Not yet in your region")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Continue with/ })).not.toBeInTheDocument();
  });

  it("hidden on login while the region check is still running", () => {
    h.geo = { blocked: false, loading: true };
    renderAuth();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Continue with/ })).not.toBeInTheDocument();
  });
});

describe("Auth with VITE_SOCIAL_AUTH_ENABLED off", () => {
  it.each([undefined, "", "false", "1"])("renders no social buttons for %s", (flag) => {
    vi.stubEnv("VITE_SOCIAL_AUTH_ENABLED", flag as string);
    renderAuth();
    expect(screen.queryByRole("button", { name: /^Continue with/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(screen.queryByRole("button", { name: /^Continue with/ })).not.toBeInTheDocument();
    // Today's layout: the Terms checkbox sits inside the form, after the password.
    const form = screen.getByRole("button", { name: "Create Account" }).closest("form")!;
    expect(form).toContainElement(screen.getByRole("checkbox"));
    expect(
      screen.getByLabelText("Password").compareDocumentPosition(screen.getByRole("checkbox")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("still sends a Google session without consent to the inline card", async () => {
    vi.stubEnv("VITE_SOCIAL_AUTH_ENABLED", "");
    h.session = sessionFor("google");
    renderAuth();
    expect(await screen.findByRole("button", { name: "Continue" })).toBeDisabled();
  });
});

describe("Auth consent after a social sign-in", () => {
  it("records the stashed consent version and continues to the dashboard", async () => {
    stash("apple");
    h.session = sessionFor("apple");
    renderAuth();

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith("record_signup_consent", { p_version: "1.0" });
    expect(localStorage.getItem("pending_consent_version")).toBeNull();
    expect(h.from).not.toHaveBeenCalled();
  });

  it("an email/password session with a stale stash makes no RPC call and clears it", async () => {
    stash("google");
    h.session = sessionFor("email");
    renderAuth();

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.from).not.toHaveBeenCalled();
    await waitFor(() => expect(localStorage.getItem("pending_consent_version")).toBeNull());
  });

  it("ignores a stash ticked for the other provider", async () => {
    stash("apple");
    h.session = sessionFor("google");
    renderAuth();

    expect(await screen.findByRole("button", { name: "Continue" })).toBeDisabled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem("pending_consent_version")).toBeNull();
  });

  it("ignores a stash older than 15 minutes", async () => {
    stash("google", Date.now() - 16 * 60 * 1000);
    h.session = sessionFor("google");
    renderAuth();

    expect(await screen.findByRole("button", { name: "Continue" })).toBeDisabled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem("pending_consent_version")).toBeNull();
  });

  it("the consent card's Sign out is a full-size touch target", async () => {
    h.session = sessionFor("google");
    renderAuth();
    await screen.findByRole("button", { name: "Continue" });
    expect(screen.getByRole("button", { name: "Sign out" })).toHaveClass("min-h-[48px]");
  });

  it("a new Google account with no consent stamp must tick the Terms inline first", async () => {
    h.session = sessionFor("google");
    renderAuth();

    const continueBtn = await screen.findByRole("button", { name: "Continue" });
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
    expect(continueBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(continueBtn);

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith("record_signup_consent", { p_version: "1.0" });
  });

  it("uses the same Terms + Privacy wording and links as signup", async () => {
    h.session = sessionFor("apple");
    renderAuth();
    await screen.findByRole("button", { name: "Continue" });

    expect(screen.getByText(/I agree to the/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  });

  it("geo-blocked: shows the region copy instead of the checkbox", async () => {
    h.geo = { blocked: true, loading: false };
    h.session = sessionFor("google");
    renderAuth();

    expect(await screen.findByText("Not yet available in your region")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("a returning Google account that already consented goes straight through", async () => {
    h.profile = { data_consent_given_at: "2026-12-01T00:00:00Z" };
    h.session = sessionFor("google");
    renderAuth();

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("remembers consent on the device after Continue", async () => {
    h.session = sessionFor("google");
    renderAuth();

    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(localStorage.getItem("consent_ok:u-1")).toBe("1");
  });

  it("consent already seen on this device passes without a profile read (offline launch)", async () => {
    localStorage.setItem("consent_ok:u-1", "1");
    h.session = sessionFor("google");
    renderAuth();

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.from).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns to the destination the route gate stashed once consent is given", async () => {
    localStorage.setItem("post_login_redirect", "/dashboard/sleep");
    h.session = sessionFor("apple");
    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard/sleep" element={<div>Sleep</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Sleep")).toBeInTheDocument();
    expect(localStorage.getItem("post_login_redirect")).toBeNull();
  });

  it("email/password sessions keep today's path: no profile query, no RPC", async () => {
    h.session = sessionFor("email");
    renderAuth();

    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
    expect(h.from).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
