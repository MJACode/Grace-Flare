import { act, render, screen } from "@testing-library/react";
import { onlineManager, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useChildren", () => ({ useChildren: () => ({ children: [{ id: "c1", name: "Lulu" }] }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-a" } }) }));

import { OfflineSyncBanner } from "@/components/OfflineSyncBanner";
import { createOfflinePersister } from "@/lib/offlineCache";
import { createAppQueryClient } from "@/lib/queryClient";
import { submitOfflineLog } from "@/lib/offlineLogs";

const KEEP_OPEN = "Keep the app open until your logs upload.";

const memoryStore = () => {
  const store = new Map<string, string>();
  return {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
    keys: async () => [...store.keys()],
  };
};

const queueLog = (client: QueryClient) =>
  submitOfflineLog(client, {
    action: "insert",
    table: "diaper_logs",
    rowId: "row-1",
    childId: "c1",
    ownerId: "user-a",
    row: { id: "row-1", child_id: "c1", parent_id: "user-a", logged_at: "2026-12-09T10:00:00.000Z", diaper_type: "wet" },
  });

function renderBanner(client: QueryClient) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OfflineSyncBanner />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let client: QueryClient;
beforeEach(() => {
  client = createAppQueryClient();
  onlineManager.setOnline(false);
});
afterEach(() => onlineManager.setOnline(true));

describe("OfflineSyncBanner when this phone's store can't be read", () => {
  it("asks you to keep the app open while logs are waiting", async () => {
    const persister = createOfflinePersister("user-a", memoryStore());
    act(() => persister.markReadFailed());
    renderBanner(client);
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();

    await act(async () => {
      await queueLog(client);
    });
    expect(await screen.findByText(KEEP_OPEN)).toBeInTheDocument();
  });

  it("says nothing extra when the store is readable", async () => {
    createOfflinePersister("user-a", memoryStore());
    renderBanner(client);
    await act(async () => {
      await queueLog(client);
    });
    // Mutation-state updates reach the banner on the next tick.
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(screen.queryByText(KEEP_OPEN)).toBeNull();
    expect(screen.getByText(/You're offline/)).toBeInTheDocument();
  });
});
