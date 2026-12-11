import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MorePage from "@/pages/dashboard/MorePage";

const state = vi.hoisted(() => ({
  role: "owner" as string | null,
  isResolved: true,
  isPremium: false,
}));

vi.mock("@/hooks/usePremium", () => ({ usePremium: () => ({ isPremium: state.isPremium }) }));
vi.mock("@/hooks/useChildren", () => ({ useChildren: () => ({ activeChild: { id: "c1" } }) }));
vi.mock("@/hooks/useCurrentRole", () => ({
  useCurrentRoleQuery: () => ({ role: state.role, isResolved: state.isResolved }),
}));

function renderMore() {
  return render(
    <MemoryRouter>
      <MorePage />
    </MemoryRouter>,
  );
}

function rowLabels(group: string) {
  const section = screen.getByRole("region", { name: group });
  return within(section)
    .getAllByRole("link")
    .map((a) => a.querySelector("p")?.firstChild?.textContent);
}

beforeEach(() => {
  state.role = "owner";
  state.isResolved = true;
  state.isPremium = false;
});

describe("MorePage groups", () => {
  it("renders the four labelled groups in order with their rows", () => {
    renderMore();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Records", "Growth & development", "Insights", "Account"]);
    expect(rowLabels("Records")).toEqual(["Baby Future Fund", "Medical", "Early Intervention", "New baby checklist"]);
    expect(rowLabels("Growth & development")).toEqual(["Growth", "Developmental leaps", "Vitamins"]);
    expect(rowLabels("Insights")).toEqual(["Weekly insights", "Trends", "Cry insights"]);
    expect(rowLabels("Account")).toEqual(["Profile", "AI Assistant"]);
  });

  it("links New baby checklist and Trends to their orphaned routes", () => {
    renderMore();
    expect(screen.getByRole("link", { name: /New baby checklist/ }).getAttribute("href")).toBe("/dashboard/new-baby");
    expect(screen.getByRole("link", { name: /Trends/ }).getAttribute("href")).toBe("/dashboard/analytics");
  });

  it("marks only Cry insights and AI Assistant as Flare+ for free users", () => {
    renderMore();
    const flagged = screen
      .getAllByRole("link")
      .filter((a) => within(a).queryByText("Flare+"))
      .map((a) => a.getAttribute("href"));
    expect(flagged).toEqual(["/dashboard/cry-analyzer", "/dashboard/ai-assistant"]);
  });

  it("keeps every row a touch target", () => {
    renderMore();
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("touch-target");
    }
  });

  it.each(["caregiver", "viewer"])("hides Baby Future Fund from a %s", (role) => {
    state.role = role;
    renderMore();
    expect(screen.queryByText("Baby Future Fund")).toBeNull();
    expect(rowLabels("Records")).toEqual(["Medical", "Early Intervention", "New baby checklist"]);
  });

  it("shows Baby Future Fund to a co-parent", () => {
    state.role = "coparent";
    renderMore();
    expect(screen.getByText("Baby Future Fund")).toBeTruthy();
  });
});
