import { act, render, renderHook, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/hooks/use-toast";
import { useDiaperQuickLog } from "@/hooks/useDiaperQuickLog";

const { submitLog } = vi.hoisted(() => ({ submitLog: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "parent-1" } }) }));
vi.mock("@/hooks/useOfflineSync", () => ({ useSubmitOfflineLog: () => submitLog }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));

function setup(onAddColor?: (row: { id: string }) => void, opts: { childId?: string } = { childId: "child-1" }) {
  const { childId } = opts;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<Toaster />);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useDiaperQuickLog({ childId, onAddColor }), { wrapper });
}

beforeEach(() => {
  act(() => toast({ title: "reset" }).dismiss());
  submitLog.mockReset();
  submitLog.mockResolvedValue("saved");
});

describe("useDiaperQuickLog", () => {
  it("inserts a row with no color or consistency for the active child", async () => {
    const { result } = setup();
    await act(() => result.current.mutateAsync("dirty"));
    const v = submitLog.mock.calls[0][0];
    expect(v).toMatchObject({ action: "insert", table: "diaper_logs", childId: "child-1" });
    expect(v.row).toMatchObject({ diaper_type: "dirty", color: null, consistency: null, parent_id: "parent-1" });
  });

  it("hands the inserted row to onAddColor from the toast", async () => {
    const onAddColor = vi.fn();
    const { result } = setup(onAddColor);
    act(() => result.current.mutate("both"));
    fireEvent.click(await screen.findByRole("button", { name: "Add color" }));
    expect(onAddColor).toHaveBeenCalledWith(expect.objectContaining({ id: submitLog.mock.calls[0][0].rowId }));
  });

  it("leaves 'Add color' off when no onAddColor is given", async () => {
    const { result } = setup();
    act(() => result.current.mutate("dirty"));
    await screen.findByText("Dirty diaper logged! 💩");
    expect(screen.queryByRole("button", { name: "Add color" })).toBeNull();
  });

  it("offers Undo on a wet log, which deletes the same row", async () => {
    const { result } = setup();
    act(() => result.current.mutate("wet"));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(submitLog).toHaveBeenCalledTimes(2));
    expect(submitLog.mock.calls[1][0]).toMatchObject({ action: "delete", rowId: submitLog.mock.calls[0][0].rowId });
  });

  it("maps an RLS denial to a sentence instead of Postgres text", async () => {
    submitLog.mockRejectedValue({ code: "42501", message: "new row violates row-level security policy" });
    const { result } = setup();
    act(() => result.current.mutate("wet"));
    expect(await screen.findByText("You don't have access to change this.")).toBeInTheDocument();
    expect(screen.queryByText(/row-level security/)).toBeNull();
  });

  it("does not write without a child", async () => {
    const { result } = setup(undefined, {});
    await act(async () => {
      await result.current.mutateAsync("wet").catch(() => {});
    });
    expect(submitLog).not.toHaveBeenCalled();
  });
});
