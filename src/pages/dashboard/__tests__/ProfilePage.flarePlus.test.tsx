import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import ProfilePage from "@/pages/dashboard/ProfilePage";

const state = vi.hoisted(() => ({
  isPremium: false,
  isEarlyAccess: false,
  planLoading: false,
  role: "owner" as string,
  roleResolved: true,
}));

const { Empty } = vi.hoisted(() => ({ Empty: () => null }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "parent-1", email: "parent@example.com" }, signOut: vi.fn() }),
}));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({
    children: [{ id: "child-1", name: "Ada Lovelace" }],
    activeChild: { id: "child-1", name: "Ada Lovelace" },
  }),
}));
vi.mock("@/hooks/usePremium", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/usePremium")>()),
  usePremium: () => ({
    isPremium: state.isPremium,
    isEarlyAccess: state.isEarlyAccess,
    isLoading: state.planLoading,
  }),
}));
vi.mock("@/hooks/useCurrentRole", () => ({
  useCurrentRoleQuery: () => ({ role: state.role, isResolved: state.roleResolved, caregiverCoach: false }),
}));
vi.mock("@/hooks/usePreferences", () => ({
  usePreferences: () => ({ prefs: { showNotifications: true, calmMode: false }, setPrefs: vi.fn() }),
}));
vi.mock("@/hooks/useTheme", () => ({ useTheme: () => ({ theme: "system", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useNotificationPrefs", () => ({
  useNotificationPrefs: () => ({
    prefs: { muted_categories: [], push_enabled: false, quiet_start: "21:00", quiet_end: "07:00", daily_cap: 3 },
    isReady: true,
    save: vi.fn(),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));
vi.mock("@/components/PediatricianExport", () => ({ default: Empty }));
vi.mock("@/components/ExportHistory", () => ({ default: Empty }));
vi.mock("@/components/PartnerManagement", () => ({ default: Empty }));
vi.mock("@/components/TrackingScheduleSettings", () => ({ TrackingScheduleSettings: Empty }));
vi.mock("@/components/PushNotificationSetting", () => ({ PushNotificationSetting: Empty }));
vi.mock("@/components/FeedbackDialog", () => ({ FeedbackDialog: Empty }));
vi.mock("@/components/OwnNameField", () => ({ OwnNameField: Empty }));

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ProfilePage />} />
          <Route path="/upgrade" element={<p>Upgrade page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const flarePlusRow = () => screen.queryByRole("link", { name: /^Flare\+/ });

beforeEach(() => {
  state.isPremium = false;
  state.isEarlyAccess = false;
  state.planLoading = false;
  state.role = "owner";
  state.roleResolved = true;
});

afterEach(() => {
  vi.useRealTimers();
});

const tipText = () => flarePlusRow()?.querySelector("p.text-xs")?.textContent;

describe("ProfilePage Flare+ row", () => {
  it("shows a free parent what Flare+ includes and links to /upgrade", () => {
    renderPage();
    const row = flarePlusRow();
    expect(row).toHaveTextContent("See everything Flare+ includes");
    fireEvent.click(row!);
    expect(screen.getByText("Upgrade page")).toBeInTheDocument();
  });

  it("shows an early-access parent a feature tip instead of a plan status", () => {
    state.isPremium = true;
    state.isEarlyAccess = true;
    renderPage();
    const row = flarePlusRow();
    expect(row).toHaveTextContent(/Tip: /);
    expect(row).not.toHaveTextContent("Free during early access");
    expect(row).not.toHaveTextContent("See everything Flare+ includes");
    fireEvent.click(row!);
    expect(screen.getByText("Upgrade page")).toBeInTheDocument();
  });

  it("shows a paying parent a feature tip too", () => {
    state.isPremium = true;
    renderPage();
    expect(flarePlusRow()).toHaveTextContent(/Tip: /);
    expect(flarePlusRow()).not.toHaveTextContent("Your plan is active");
  });

  it("keeps the same tip all day and moves on the next day", () => {
    state.isPremium = true;
    state.isEarlyAccess = true;
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(new Date(2026, 11, 10, 0, 5));
    const first = renderPage();
    const morning = tipText();
    expect(morning).toMatch(/^Tip: /);
    first.unmount();

    vi.setSystemTime(new Date(2026, 11, 10, 23, 55));
    const second = renderPage();
    expect(tipText()).toBe(morning);
    second.unmount();

    vi.setSystemTime(new Date(2026, 11, 11, 9, 0));
    renderPage();
    expect(tipText()).toMatch(/^Tip: /);
    expect(tipText()).not.toBe(morning);
  });

  it("is hidden from a caregiver", () => {
    state.role = "caregiver";
    renderPage();
    expect(flarePlusRow()).not.toBeInTheDocument();
  });

  it("waits for the role and the plan before showing", () => {
    state.roleResolved = false;
    const { unmount } = renderPage();
    expect(flarePlusRow()).not.toBeInTheDocument();
    unmount();

    state.roleResolved = true;
    state.planLoading = true;
    renderPage();
    expect(flarePlusRow()).not.toBeInTheDocument();
  });
});

describe("ProfilePage delete account", () => {
  it("names the gift page, gifts, messages and videos, and says to save videos first", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Privacy & account/ }));
    expect(screen.getByText(/including Baby Future Fund gifts and videos/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Delete Account/ }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("For each child you added");
    expect(dialog).toHaveTextContent("Baby Future Fund gift page, gifts, messages and videos");
    expect(dialog).toHaveTextContent("Any saved chat history goes too.");
    expect(dialog).toHaveTextContent("Save any gift videos to your phone first.");
    expect(screen.getByRole("button", { name: "Yes, delete everything" })).toBeInTheDocument();
  });
});
