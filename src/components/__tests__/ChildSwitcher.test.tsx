import { render, screen } from "@testing-library/react";
import { ChildSwitcher } from "@/components/ChildSwitcher";

type Child = { id: string; name: string; date_of_birth: string; photo_url: string | null };

const h = vi.hoisted(() => ({ children: [] as Child[] }));

vi.mock("@/hooks/useChildren", () => ({
  useChildren: () => ({ children: h.children, activeChild: h.children[0], setSelectedChildId: vi.fn() }),
  getAge: () => "3 months",
  isAgeCorrected: () => false,
}));
vi.mock("@/components/AddChildDialog", () => ({ AddChildDialog: () => null }));

const child = (id: string, name: string): Child => ({ id, name, date_of_birth: "2026-08-01", photo_url: null });

function renderSwitcher(children: Child[]) {
  h.children = children;
  render(<ChildSwitcher />);
  const button = screen.getByRole("button", { name: new RegExp(`^${children[0].name}`) });
  const name = Array.from(button.querySelectorAll("span")).find((s) => s.textContent === children[0].name)!;
  const avatar = button.querySelector("span.rounded-full")!;
  return { button, name, avatar };
}

describe("ChildSwitcher header pill", () => {
  it("multi-child: drops the avatar and narrows padding from 360–419px, hides the name below 360px", () => {
    const { button, name, avatar } = renderSwitcher([child("a", "Charlotte"), child("b", "Mary Kate")]);
    expect(button).toHaveAccessibleName("Charlotte, switch child");
    expect(avatar).toHaveClass("min-[360px]:max-[419px]:hidden");
    expect(button).toHaveClass("min-[360px]:max-[419px]:px-2");
    expect(name).toHaveClass("max-[359px]:sr-only");
    expect(name).not.toHaveClass("hidden");
  });

  it("single child: drops the avatar from 360–419px and hides the name below 360px, keeping full padding", () => {
    const { button, name, avatar } = renderSwitcher([child("a", "Demo Baby")]);
    expect(button).toHaveAccessibleName("Demo Baby");
    expect(avatar).toHaveClass("min-[360px]:max-[419px]:hidden");
    expect(button).not.toHaveClass("min-[360px]:max-[419px]:px-2");
    expect(name).toHaveClass("max-[359px]:sr-only");
    expect(name).not.toHaveClass("hidden");
  });
});
