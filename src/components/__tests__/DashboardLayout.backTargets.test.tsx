import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";

const CHILD = { id: "c1", name: "Ada", date_of_birth: "2026-05-01" };

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: {}, loading: false, user: { id: "u1", user_metadata: {} } }),
}));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({ children: [CHILD], activeChild: CHILD, isLoading: false }),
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

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route path="*" element={<div>page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("DashboardLayout back links", () => {
  it.each([
    ["/dashboard/signs", "Milestones", "/dashboard/milestones"],
    ["/dashboard/child-context", "Profile", "/dashboard/profile"],
    ["/dashboard/new-baby", "More", "/dashboard/more"],
    ["/dashboard/analytics", "More", "/dashboard/more"],
  ])("%s goes back to %s", (path, label, to) => {
    renderAt(path);
    expect(screen.getByRole("link", { name: `Back to ${label}` }).getAttribute("href")).toBe(to);
  });

  it("names the header Profile link", () => {
    renderAt("/dashboard/sleep");
    expect(screen.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe("/dashboard/profile");
  });
});
