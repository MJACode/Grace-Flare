import { createContext, useContext, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { ThemeProvider } from "@/hooks/useTheme";
import ProfilePage from "@/pages/dashboard/ProfilePage";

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
  usePremium: () => ({ isPremium: false, isEarlyAccess: false, isLoading: false }),
}));
vi.mock("@/hooks/useCurrentRole", () => ({
  useCurrentRoleQuery: () => ({ role: "owner", isResolved: true, caregiverCoach: false }),
}));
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

// Radix Select doesn't open in jsdom; render each option as a button that
// calls onValueChange so the page's own value guard is exercised.
const SelectCtx = createContext<{ onValueChange?: (v: string) => void }>({});
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: { children: ReactNode; onValueChange?: (v: string) => void }) => (
    <SelectCtx.Provider value={{ onValueChange }}>{children}</SelectCtx.Provider>
  ),
  SelectTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
    const ctx = useContext(SelectCtx);
    return (
      <button type="button" onClick={() => ctx.onValueChange?.(value)}>
        {children}
      </button>
    );
  },
}));

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const storedPrefs = () => JSON.parse(localStorage.getItem("prefs_parent-1") ?? "{}");

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
});

describe("ProfilePage night mode control", () => {
  it("persists Always on, applies the night classes, and updates the summary", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Preferences/ }));

    expect(screen.getByText("Night mode")).toBeInTheDocument();
    expect(screen.getByText("Dims and warms the screen for night feeds.")).toBeInTheDocument();
    expect(screen.getByText("Matches your device")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Always on" }));

    expect(storedPrefs().nightMode).toBe("on");
    expect(document.documentElement.classList.contains("night")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(screen.getByText("Matches your device · Night mode on")).toBeInTheDocument();
  });

  it("shows the auto summary and drops the classes when set back to off", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Preferences/ }));

    fireEvent.click(screen.getByRole("button", { name: "Auto at night" }));
    expect(storedPrefs().nightMode).toBe("auto");
    expect(screen.getByText("Matches your device · Night mode at night")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(storedPrefs().nightMode).toBe("off");
    expect(document.documentElement.classList.contains("night")).toBe(false);
    expect(screen.getByText("Matches your device")).toBeInTheDocument();
  });
});
