import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SignupConsentGate } from "@/components/SignupConsentGate";

const h = vi.hoisted(() => ({
  session: null as unknown,
  read: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: h.session, loading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: h.from } }));

const sessionFor = (provider: string) => ({ user: { id: "u-1", app_metadata: { provider }, user_metadata: {} } });

function renderAt(path: string) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SignupConsentGate>
          <Routes>
            <Route path="/auth" element={<div>auth page</div>} />
            <Route path="/dashboard/sleep" element={<div>sleep page</div>} />
            <Route path="/privacy" element={<div>privacy page</div>} />
            <Route path="/invite/:code" element={<div>invite page</div>} />
          </Routes>
        </SignupConsentGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.session = null;
  h.read.mockResolvedValue({ data: { data_consent_given_at: null }, error: null });
  h.from.mockImplementation(() => ({
    select: () => ({ eq: () => ({ maybeSingle: h.read }) }),
  }));
});

describe("SignupConsentGate", () => {
  it("sends a Google session without consent to /auth and keeps the destination", async () => {
    h.session = sessionFor("google");
    renderAt("/dashboard/sleep?tab=naps");

    expect(screen.getByText("Loading...")).toBeTruthy();
    expect(await screen.findByText("auth page")).toBeTruthy();
    expect(screen.queryByText("sleep page")).toBeNull();
    expect(localStorage.getItem("post_login_redirect")).toBe("/dashboard/sleep?tab=naps");
    expect(h.from).toHaveBeenCalledWith("profiles");
  });

  it("lets an Apple session with consent through and remembers it on the device", async () => {
    h.session = sessionFor("apple");
    h.read.mockResolvedValue({ data: { data_consent_given_at: "2026-12-01T00:00:00Z" }, error: null });
    renderAt("/dashboard/sleep");

    expect(await screen.findByText("sleep page")).toBeTruthy();
    expect(localStorage.getItem("consent_ok:u-1")).toBe("1");
    expect(localStorage.getItem("post_login_redirect")).toBeNull();
  });

  it("treats a failed read as not agreed", async () => {
    h.session = sessionFor("google");
    h.read.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
    renderAt("/dashboard/sleep");

    expect(await screen.findByText("auth page")).toBeTruthy();
  });

  it("makes no profile query for an email session", () => {
    h.session = sessionFor("email");
    renderAt("/dashboard/sleep");

    expect(screen.getByText("sleep page")).toBeTruthy();
    expect(h.from).not.toHaveBeenCalled();
  });

  it("lets an offline launch through once consent has been seen on this device", () => {
    h.session = sessionFor("google");
    h.read.mockRejectedValue(new TypeError("Failed to fetch"));
    localStorage.setItem("consent_ok:u-1", "1");
    renderAt("/dashboard/sleep");

    expect(screen.getByText("sleep page")).toBeTruthy();
    expect(h.from).not.toHaveBeenCalled();
  });

  it("doesn't reuse another account's flag", async () => {
    h.session = sessionFor("google");
    localStorage.setItem("consent_ok:someone-else", "1");
    renderAt("/dashboard/sleep");

    expect(await screen.findByText("auth page")).toBeTruthy();
  });

  it.each(["/privacy", "/invite/abc123", "/auth"])("leaves %s reachable without consent", (path) => {
    h.session = sessionFor("google");
    renderAt(path);

    expect(screen.queryByText("Loading...")).toBeNull();
    expect(h.from).not.toHaveBeenCalled();
  });

  it("passes signed-out visitors through to the route's own handling", () => {
    renderAt("/dashboard/sleep");

    expect(screen.getByText("sleep page")).toBeTruthy();
    expect(h.from).not.toHaveBeenCalled();
  });
});
