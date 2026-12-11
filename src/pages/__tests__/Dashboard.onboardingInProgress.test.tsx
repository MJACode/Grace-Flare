import { render, screen, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";
import Dashboard from "@/pages/Dashboard";
import { setOnboardingInProgress } from "@/hooks/useOnboardingInProgress";

const state = vi.hoisted(() => ({ children: [] as { id: string; name: string; date_of_birth: string }[] }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: {}, loading: false, user: { id: "u1", user_metadata: {} } }),
}));
vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({ children: state.children, activeChild: state.children[0] ?? null, isLoading: false }),
  getAge: () => "6 months",
}));
vi.mock("@/hooks/useCurrentRole", () => ({ useCurrentRole: () => "owner" }));
vi.mock("@/hooks/usePreferences", () => ({
  usePreferences: () => ({ prefs: { hiddenHomeSections: [], showNotifications: false }, setPrefs: vi.fn() }),
}));
vi.mock("@/hooks/usePartnerLogToast", () => ({ usePartnerLogToast: () => {} }));
vi.mock("@/components/OnboardingWizard", () => ({ OnboardingWizard: () => <div>wizard</div> }));
vi.mock("@/components/BottomTabBar", () => ({ BottomTabBar: () => <nav>tabs</nav> }));
const { Empty } = vi.hoisted(() => ({ Empty: () => null }));
vi.mock("@/components/ChildSwitcher", () => ({ ChildSwitcher: Empty }));
vi.mock("@/components/NotificationBell", () => ({ NotificationBell: Empty }));
vi.mock("@/pages/CaregiverHome", () => ({ default: Empty }));
vi.mock("@/components/ActiveSessionBanner", () => ({ ActiveSessionBanner: Empty }));
vi.mock("@/components/OfflineSyncBanner", () => ({ OfflineSyncBanner: Empty }));
vi.mock("@/components/VisitPrepCard", () => ({ VisitPrepCard: Empty }));
vi.mock("@/components/SleepCoachCard", () => ({ SleepCoachCard: Empty }));
vi.mock("@/components/feeding/FeedCoachCard", () => ({ FeedCoachCard: Empty }));
vi.mock("@/components/LeapCard", () => ({ LeapCard: Empty }));
vi.mock("@/components/QuickNavGrid", () => ({ QuickNavGrid: () => <div>home</div> }));
vi.mock("@/components/TodayCard", () => ({ TodayCard: Empty }));
vi.mock("@/components/CustomizeHomeSheet", () => ({ CustomizeHomeSheet: Empty }));
vi.mock("@/components/FamilyNamePrompt", () => ({ FamilyNamePrompt: Empty }));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="milestones" element={<div>milestones page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const CHILD = { id: "c1", name: "Ada", date_of_birth: "2026-05-01" };

beforeEach(() => {
  state.children = [];
  setOnboardingInProgress(false);
});

describe("onboarding in progress after the child row exists", () => {
  it("keeps the wizard and hides the app chrome once the new child is in the cache", () => {
    state.children = [CHILD];
    setOnboardingInProgress(true);
    renderAt("/dashboard");
    expect(screen.getByText("wizard")).toBeTruthy();
    expect(screen.queryByText("tabs")).toBeNull();
  });

  it("shows home once the wizard releases onboarding", () => {
    state.children = [CHILD];
    setOnboardingInProgress(true);
    renderAt("/dashboard");
    act(() => setOnboardingInProgress(false));
    expect(screen.queryByText("wizard")).toBeNull();
    expect(screen.getByText("home")).toBeTruthy();
    expect(screen.getByText("tabs")).toBeTruthy();
  });

  it("lets the finish CTA's route through once onboarding is released with the child cached", () => {
    state.children = [CHILD];
    renderAt("/dashboard/milestones");
    expect(screen.getByText("milestones page")).toBeTruthy();
  });

  it("redirects any other route back to the wizard while onboarding is held", () => {
    state.children = [CHILD];
    setOnboardingInProgress(true);
    renderAt("/dashboard/milestones");
    expect(screen.getByText("wizard")).toBeTruthy();
  });

  it("still redirects a childless user to the wizard", () => {
    renderAt("/dashboard/milestones");
    expect(screen.getByText("wizard")).toBeTruthy();
    expect(screen.queryByText("milestones page")).toBeNull();
  });
});
