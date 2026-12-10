import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useGifts } from "@/hooks/useGifts";

const calls = vi.hoisted(() => ({ order: [] as string[], videoFails: false, rows: [{ id: "g1" }] as { id: string }[] }));

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/giftVideos", () => ({
  removeGiftVideo: async (path: string) => {
    calls.order.push(`video:${path}`);
    if (calls.videoFails) throw new Error("storage down");
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let op = "select";
      const self: Record<string, unknown> = {};
      self.select = () => self;
      self.order = () => self;
      self.eq = () => self;
      self.delete = () => {
        op = "delete";
        calls.order.push("row");
        return self;
      };
      self.then = (resolve: (v: unknown) => void) =>
        resolve(op === "delete" ? { data: calls.rows, error: null } : { data: [], error: null });
      return self;
    },
  },
}));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useGifts("c1"), { wrapper });
}

beforeEach(() => {
  calls.order = [];
  calls.videoFails = false;
  calls.rows = [{ id: "g1" }];
});

describe("useGifts.remove", () => {
  it("removes the video before the row", async () => {
    const { result } = setup();
    await act(() => result.current.remove.mutateAsync({ id: "g1", video_path: "o/c/g1.mp4" }));
    expect(calls.order).toEqual(["video:o/c/g1.mp4", "row"]);
  });

  it("keeps the row when the video can't be removed", async () => {
    calls.videoFails = true;
    const { result } = setup();
    let error: unknown;
    await act(async () => {
      error = await result.current.remove.mutateAsync({ id: "g1", video_path: "o/c/g1.mp4" }).catch((e: unknown) => e);
    });
    expect(error).toEqual(new Error("storage down"));
    expect(calls.order).toEqual(["video:o/c/g1.mp4"]);
  });

  it("treats zero deleted rows as a failure", async () => {
    calls.rows = [];
    const { result } = setup();
    let error: unknown;
    await act(async () => {
      error = await result.current.remove.mutateAsync({ id: "g1", video_path: null }).catch((e: unknown) => e);
    });
    expect(error).toBeInstanceOf(Error);
    expect(calls.order).toEqual(["row"]);
  });
});
