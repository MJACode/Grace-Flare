import { render, screen } from "@testing-library/react";
import { IsRestoringProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";

const state = vi.hoisted(() => ({ children: [] as { id: string; name: string; date_of_birth: string }[] }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: {}, loading: false, user: { id: "u1", user_metadata: {} } }),
}));
// While restoring, react-query reports isLoading false with no data.
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({ children: state.children, activeChild: state.children[0] ?? null, isLoading: false }),
}));
vi.mock("@/hooks/useCurrentRole", () => ({ useCurrentRole: () => "owner" }));
vi.mock("@/hooks/usePreferences", () => ({
  usePreferences: () => ({ prefs: { hiddenHomeSections: [], showNotifications: false }, setPrefs: vi.fn() }),
}));
vi.mock("@/components/BottomTabBar", () => ({ BottomTabBar: () => <nav>tabs</nav> }));
const { Empty } = vi.hoisted(() => ({ Empty: () => null }));
vi.mock("@/components/ChildSwitcher", () => ({ ChildSwitcher: Empty }));
vi.mock("@/components/NotificationBell", () => ({ NotificationBell: Empty }));
vi.mock("@/pages/CaregiverHome", () => ({ default: Empty }));
vi.mock("@/components/ActiveSessionBanner", () => ({ ActiveSessionBanner: Empty }));
vi.mock("@/components/OfflineSyncBanner", () => ({ OfflineSyncBanner: Empty }));
vi.mock("@/components/VisitPrepCard", () => ({ VisitPrepCard: Empty }));

function renderSleep(isRestoring: boolean) {
  return render(
    <IsRestoringProvider value={isRestoring}>
      <MemoryRouter initialEntries={["/dashboard/sleep"]}>
        <Routes>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<div>home or onboarding</div>} />
            <Route path="sleep" element={<div>sleep page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </IsRestoringProvider>,
  );
}

const CHILD = { id: "c1", name: "Ada", date_of_birth: "2026-05-01" };

beforeEach(() => {
  state.children = [];
});

describe("DashboardLayout during the offline cache restore", () => {
  it("shows loading instead of redirecting to onboarding", () => {
    renderSleep(true);
    expect(screen.getByText("Loading...")).toBeTruthy();
    expect(screen.queryByText("home or onboarding")).toBeNull();
  });

  it("opens the requested screen once the restored children are in", () => {
    state.children = [CHILD];
    renderSleep(false);
    expect(screen.getByText("sleep page")).toBeTruthy();
  });
});
