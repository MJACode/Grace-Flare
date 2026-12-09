import { act, render, screen, waitFor } from "@testing-library/react";
import {
  dehydrate,
  hydrate,
  onlineManager,
  QueryClientProvider,
  useIsRestoring,
  type QueryClient,
} from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  native: false,
  user: { id: "user-a" } as { id: string } | null,
  getUser: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  beforeOnline: null as null | (() => Promise<void>),
  createPersister: vi.fn(),
  archived: [] as string[],
  archivedCheckFails: false,
  lookups: [] as Array<{ table: string; inIds?: unknown; not?: unknown[]; insert?: unknown }>,
  // Native-path storage controls.
  store: new Map<string, string>(),
  keysFail: false,
  readsFail: false,
  readsHang: false,
  readGate: null as null | Promise<void>,
  readStarted: false,
  restoreTimeoutMs: 50,
  appListeners: [] as Array<(s: { isActive: boolean }) => void>,
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => h.native },
  registerPlugin: () => ({ addListener: async () => ({ remove: async () => {} }) }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, loading: false }) }));
vi.mock("@/lib/networkStatus", () => ({
  setBeforeOnline: (fn: null | (() => Promise<void>)) => {
    h.beforeOnline = fn;
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const lookup: { table: string; inIds?: unknown; not?: unknown[]; insert?: unknown } = { table };
      h.lookups.push(lookup);
      const chain: Record<string, unknown> = {
        select: () => chain,
        in: (_col: string, ids: unknown) => ((lookup.inIds = ids), chain),
        not: (...args: unknown[]) => ((lookup.not = args), chain),
        insert: (row: unknown) => ((lookup.insert = row), chain),
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(
            h.archivedCheckFails
              ? { data: null, error: { message: "Failed to fetch" } }
              : { data: h.archived.map((id) => ({ id })), error: null },
          ).then(resolve),
      };
      return chain;
    },
    auth: { getUser: h.getUser, signOut: h.signOut, getSession: async () => ({ data: { session: { user: { id: "user-a" } } } }) },
  },
}));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: async (_event: string, cb: (s: { isActive: boolean }) => void) => {
      h.appListeners.push(cb);
      return { remove: async () => {} };
    },
  },
}));

const memoryStore = () => ({
  getItem: async (k: string) => {
    if (h.readsHang) return new Promise<string | null>(() => {});
    if (h.readGate) {
      h.readStarted = true;
      await h.readGate;
    }
    if (h.readsFail) throw new Error("Connection to Indexed Database server lost");
    return h.store.get(k) ?? null;
  },
  setItem: async (k: string, v: string) => void h.store.set(k, v),
  removeItem: async (k: string) => void h.store.delete(k),
  keys: async () => [...h.store.keys()],
});

vi.mock("@/lib/offlineCache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/offlineCache")>();
  return {
    ...actual,
    get RESTORE_TIMEOUT_MS() {
      return h.restoreTimeoutMs;
    },
    clearDeviceStore: (queryClient: QueryClient) => actual.clearDeviceStore(queryClient, memoryStore()),
    createOfflinePersister: (uid: string) => {
      h.createPersister(uid);
      return actual.createOfflinePersister(uid, memoryStore(), { readRetryDelayMs: 0 });
    },
    removeOtherUsersCaches: async () => {
      if (h.keysFail) throw new Error("Connection to Indexed Database server lost");
    },
  };
});

import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { OfflineQueryProvider } from "@/components/OfflineQueryProvider";
import { createAppQueryClient } from "@/lib/queryClient";
import { countUnsyncedWrites, submitOfflineLog } from "@/lib/offlineLogs";
import { offlineCacheKey } from "@/lib/offlineCache";

async function realCreatePersister(uid: string) {
  const actual = await vi.importActual<typeof import("@/lib/offlineCache")>("@/lib/offlineCache");
  return actual.createOfflinePersister(uid, memoryStore());
}

const insert = (childId: string, id: string) =>
  ({
    action: "insert",
    table: "diaper_logs",
    rowId: id,
    childId,
    ownerId: "user-a",
    row: { id, child_id: childId, parent_id: "user-a", logged_at: "2026-10-18T10:00:00.000Z", diaper_type: "wet" },
  }) as const;

function RestoreProbe() {
  return <span>{useIsRestoring() ? "restoring" : "ready"}</span>;
}

const tree = (client: QueryClient) => (
  <QueryClientProvider client={client}>
    <OfflineQueryProvider>
      <RestoreProbe />
    </OfflineQueryProvider>
  </QueryClientProvider>
);

function mount(client: QueryClient) {
  return render(tree(client));
}

let client: QueryClient;
beforeEach(() => {
  h.native = false;
  h.user = { id: "user-a" };
  h.beforeOnline = null;
  h.getUser.mockReset();
  h.signOut.mockClear();
  h.createPersister.mockClear();
  h.archived = [];
  h.archivedCheckFails = false;
  h.lookups = [];
  h.store = new Map();
  h.keysFail = false;
  h.readsFail = false;
  h.readsHang = false;
  h.readGate = null;
  h.readStarted = false;
  h.restoreTimeoutMs = 50;
  h.appListeners = [];
  client = createAppQueryClient();
  onlineManager.setOnline(false);
});
afterEach(() => onlineManager.setOnline(true));

describe("OfflineQueryProvider", () => {
  it("never replays or shows the previous account's data after an account change", async () => {
    const view = mount(client);
    await submitOfflineLog(client, insert("child-1", "row-1"));
    client.setQueryData(["children"], [{ id: "child-1" }]);
    expect(countUnsyncedWrites(client)).toBe(1);

    h.user = { id: "user-b" };
    view.rerender(
      <QueryClientProvider client={client}>
        <OfflineQueryProvider>
          <span />
        </OfflineQueryProvider>
      </QueryClientProvider>,
    );

    expect(countUnsyncedWrites(client)).toBe(0);
    expect(client.getQueryData(["children"])).toBeUndefined();
  });

  it.each([
    ["session_not_found (missing session)", () => new AuthSessionMissingError()],
    ["user_not_found", () => new AuthApiError("User not found", 404, "user_not_found")],
  ])("wipes everything when the account is gone on reconnect: %s", async (_label, makeError) => {
    mount(client);
    await submitOfflineLog(client, insert("child-1", "row-1"));
    h.getUser.mockResolvedValue({ data: { user: null }, error: makeError() });

    await act(async () => {
      await h.beforeOnline?.();
    });

    expect(countUnsyncedWrites(client)).toBe(0);
    expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    ["the server can't be reached", () => new AuthRetryableFetchError("Failed to fetch", 0)],
    ["bad_jwt (skewed clock / rotated key)", () => new AuthApiError("invalid JWT", 403, "bad_jwt")],
  ])("keeps the queue when %s", async (_label, makeError) => {
    mount(client);
    await submitOfflineLog(client, insert("child-1", "row-1"));
    h.getUser.mockResolvedValue({ data: { user: null }, error: makeError() });

    await act(async () => {
      await h.beforeOnline?.();
    });

    expect(countUnsyncedWrites(client)).toBe(1);
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("drops a child's queued writes when a fresh children fetch no longer returns it", async () => {
    mount(client);
    client.setQueryData(["children"], [{ id: "child-1" }, { id: "child-2" }]);
    await submitOfflineLog(client, insert("child-1", "row-1"));
    await submitOfflineLog(client, insert("child-2", "row-2"));

    // A real fetch (not a manual setQueryData) says child-1 is gone.
    await act(async () => {
      await client.fetchQuery({ queryKey: ["children"], queryFn: async () => [{ id: "child-2" }], networkMode: "always" });
    });

    await waitFor(() => expect(countUnsyncedWrites(client)).toBe(1));
    // Asked through the app's own (RLS-bound) client, about exactly the missing child.
    expect(h.lookups).toContainEqual({ table: "children", inIds: ["child-1"], not: ["archived_at", "is", null] });
  });

  it.each([
    ["was archived on another device", () => (h.archived = ["child-1"])],
    ["can't be checked", () => (h.archivedCheckFails = true)],
  ])("keeps a child's queued writes when the child %s", async (_label, setup) => {
    setup();
    mount(client);
    client.setQueryData(["children"], [{ id: "child-1" }, { id: "child-2" }]);
    await submitOfflineLog(client, insert("child-1", "row-1"));

    await act(async () => {
      await client.fetchQuery({ queryKey: ["children"], queryFn: async () => [{ id: "child-2" }], networkMode: "always" });
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(countUnsyncedWrites(client)).toBe(1);
  });

  it("prunes a child that only existed in the restored cache", async () => {
    mount(client);
    // The restored cache, exactly as the persister hydrates it.
    const previousSession = createAppQueryClient();
    previousSession.setQueryData(["children"], [{ id: "child-1" }]);
    act(() => hydrate(client, dehydrate(previousSession)));
    await submitOfflineLog(client, insert("child-1", "row-1"));

    await act(async () => {
      await client.fetchQuery({ queryKey: ["children"], queryFn: async () => [], networkMode: "always", staleTime: 0 });
    });

    await waitFor(() => expect(countUnsyncedWrites(client)).toBe(0));
  });

  describe("on the native app", () => {
    beforeEach(() => {
      h.native = true;
    });

    async function seedStoreWithQueuedWrite() {
      const before = createAppQueryClient();
      await submitOfflineLog(before, insert("child-1", "row-1"));
      await (await realCreatePersister("user-a")).flush(before);
      before.getMutationCache().clear();
    }

    it("still restores when listing the stores fails, and never overwrites them with an empty cache", async () => {
      await seedStoreWithQueuedWrite();
      h.keysFail = true;
      mount(client);

      await waitFor(() => expect(countUnsyncedWrites(client)).toBe(1));
      await act(() => new Promise((r) => setTimeout(r, 1100)));
      expect(h.store.get(offlineCacheKey("user-a"))).toContain("row-1");
    });

    it("keeps unsynced logs on the phone when the session ends on its own, and replays them on sign-in", async () => {
      await seedStoreWithQueuedWrite();
      const view = mount(client);
      await waitFor(() => expect(countUnsyncedWrites(client)).toBe(1));

      // supabase-js fires SIGNED_OUT after a failed refresh (e.g. a reused token).
      h.user = null;
      view.rerender(tree(client));
      expect(countUnsyncedWrites(client)).toBe(0);
      await act(() => new Promise((r) => setTimeout(r, 1100)));
      expect(h.store.get(offlineCacheKey("user-a"))).toContain("row-1");

      h.getUser.mockResolvedValue({ data: { user: { id: "user-a" } }, error: null });
      onlineManager.setOnline(true);
      h.user = { id: "user-a" };
      view.rerender(tree(client));

      await waitFor(() =>
        expect(h.lookups).toContainEqual(expect.objectContaining({ table: "diaper_logs", insert: expect.objectContaining({ id: "row-1" }) })),
      );
      await waitFor(() => expect(countUnsyncedWrites(client)).toBe(0));
      // Let the throttled save land here rather than in the next test's store.
      await act(() => new Promise((r) => setTimeout(r, 1100)));
    });

    it("drops a restore that lands after the session ended", async () => {
      const previousSession = createAppQueryClient();
      await submitOfflineLog(previousSession, insert("child-1", "row-1"));
      previousSession.setQueryData(["children"], [{ id: "child-1" }]);
      await (await realCreatePersister("user-a")).flush(previousSession);
      previousSession.getMutationCache().clear();
      // A slow read, not a hung one: the restore timeout mustn't be what drops it.
      h.restoreTimeoutMs = 60_000;
      let finishRead!: () => void;
      h.readGate = new Promise<void>((resolve) => (finishRead = resolve));

      const view = mount(client);
      await waitFor(() => expect(h.readStarted).toBe(true));
      // supabase-js signs user-a out while the store read is still pending.
      h.user = null;
      view.rerender(tree(client));
      await act(async () => {
        finishRead();
        await new Promise((r) => setTimeout(r, 0));
      });

      expect(countUnsyncedWrites(client)).toBe(0);
      expect(client.getQueryData(["children"])).toBeUndefined();
    });

    it("opens without the cache when IndexedDB hangs, and leaves the store on disk alone", async () => {
      await seedStoreWithQueuedWrite();
      h.readsHang = true;
      mount(client);

      expect(screen.getByText("restoring")).toBeTruthy();
      await waitFor(() => expect(screen.getByText("ready")).toBeTruthy());

      await submitOfflineLog(client, insert("child-1", "row-2"));
      await act(async () => {
        h.appListeners[0]?.({ isActive: false });
        await new Promise((r) => setTimeout(r, 1100));
      });
      const stored = h.store.get(offlineCacheKey("user-a"));
      expect(stored).toContain("row-1");
      expect(stored).not.toContain("row-2");
    });

    it("releases held taps when the restore fails", async () => {
      h.readsFail = true;
      mount(client);
      const result = await submitOfflineLog(client, insert("child-1", "row-2"));
      expect(result).toBe("queued");
    });

    it("writes the store to disk when the app goes to the background", async () => {
      mount(client);
      await waitFor(() => expect(h.appListeners).toHaveLength(1));
      await submitOfflineLog(client, insert("child-1", "row-3"));
      h.store.clear();

      await act(async () => {
        h.appListeners[0]({ isActive: false });
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(h.store.get(offlineCacheKey("user-a"))).toContain("row-3");
    });
  });

  it("does not persist anything on the web", () => {
    h.native = false;
    mount(client);
    expect(h.createPersister).not.toHaveBeenCalled();
  });
});
