import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RetroactiveMilestoneCatchUp } from "@/components/onboarding/RetroactiveMilestoneCatchUp";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const query = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "lte"]) q[m] = () => q;
    q.then = (resolve: (v: unknown) => void) => resolve({ data, error: null });
    return q;
  };
  return {
    supabase: {
      from: (table: string) =>
        table === "speech_categories"
          ? query([{ id: "c1", name: "Motor", sort_order: 1 }])
          : query([
              { id: "m1", category_id: "c1", title: "Rolls over" },
              { id: "m2", category_id: "c1", title: "Sits up" },
            ]),
    },
  };
});
vi.mock("@/components/milestones/MilestoneCategoryGroup", () => ({
  MilestoneCategoryGroup: ({ onStatusChange }: { onStatusChange: (id: string, s: string) => void }) => (
    <div>
      <button onClick={() => onStatusChange("m1", "achieved")}>mark m1</button>
      <button onClick={() => onStatusChange("m2", "emerging")}>mark m2</button>
    </div>
  ),
}));

function Parent({ onMarks }: { onMarks: (m: Record<string, string>) => void }) {
  const [, setMarks] = useState<Record<string, string>>({});
  return (
    <RetroactiveMilestoneCatchUp
      childId="child-1"
      childName="Ada"
      ageMonths={6}
      onMarksChange={(m) => {
        setMarks(m);
        onMarks(m);
      }}
      onDone={() => {}}
    />
  );
}

describe("RetroactiveMilestoneCatchUp marks", () => {
  it("bubbles every mark to the parent without updating it during render", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onMarks = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Parent onMarks={onMarks} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "mark m1" }));
    fireEvent.click(screen.getByRole("button", { name: "mark m2" }));

    await waitFor(() => expect(onMarks).toHaveBeenCalledTimes(2));
    expect(onMarks).toHaveBeenLastCalledWith({ m1: "achieved", m2: "emerging" });
    expect(screen.getByRole("button", { name: "Save 1 milestone" })).toBeTruthy();
    const renderWarnings = errorSpy.mock.calls.filter((args) =>
      String(args[0]).includes("Cannot update a component"),
    );
    expect(renderWarnings).toHaveLength(0);
    errorSpy.mockRestore();
  });
});
