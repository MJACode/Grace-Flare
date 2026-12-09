import { useEffect, useRef, useState, type ReactNode } from "react";
import { IsRestoringProvider, onlineManager, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { App } from "@capacitor/app";
import { useAuth } from "@/hooks/useAuth";
import { setBeforeOnline } from "@/lib/networkStatus";
import { supabase } from "@/integrations/supabase/client";
import { holdWritesForRestore, pruneChildren } from "@/lib/offlineLogs";
import { clearUnsavedReactionFoods } from "@/lib/unsavedReactionFoods";
import {
  OFFLINE_CACHE_BUSTER,
  RESTORE_TIMEOUT_MS,
  checkAccount,
  clearForRemovedAccount,
  createOfflinePersister,
  dehydrateOptions,
  idbStorage,
  isOfflinePersistenceEnabled,
  removeOtherUsersCaches,
} from "@/lib/offlineCache";

/**
 * The children query hides archived children, but archiving on another
 * device isn't a reason to drop this phone's queued logs for that child —
 * only deletion or lost access is. If the check can't run, prune nothing.
 */
async function pruneUnlessArchived(queryClient: QueryClient, childIds: string[]) {
  const { data, error } = await supabase
    .from("children")
    .select("id")
    .in("id", childIds)
    .not("archived_at", "is", null);
  if (error) return;
  const archived = new Set((data ?? []).map((c) => c.id));
  pruneChildren(queryClient, childIds.filter((id) => !archived.has(id)));
}

async function resumeQueue(queryClient: QueryClient) {
  if (!onlineManager.isOnline()) return;
  if ((await checkAccount()) === "gone") {
    await clearForRemovedAccount(queryClient);
    return;
  }
  await queryClient.resumePausedMutations();
}

/**
 * Keys the device store to the signed-in user: restores that user's persisted
 * cache and queued writes (native only), wipes on any account change, checks
 * the account still exists before queued writes replay, and drops everything
 * held for a child the server stops returning.
 */
export function OfflineQueryProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  const persist = isOfflinePersistenceEnabled();
  const [restoredUid, setRestoredUid] = useState<string | null>(null);
  const lastUid = useRef<string | null>(null);

  // Queued writes and cached rows belong to the account that made them; the
  // next account on this device must never see or replay them. Memory is
  // dropped here; the restore below removes another account's persisted store.
  // A session that ended on its own (a failed token refresh, a remote
  // sign-out) keeps this account's store, so unsynced logs replay when the
  // same account signs back in. Signing out yourself, Delete Account and a
  // removed account wipe it through clearDeviceStore instead.
  useEffect(() => {
    if (loading) return;
    const previous = lastUid.current;
    lastUid.current = uid;
    if (!previous || previous === uid) return;
    queryClient.getMutationCache().clear();
    queryClient.clear();
    clearUnsavedReactionFoods();
    if (!uid) setRestoredUid(null);
  }, [uid, loading, queryClient]);

  useEffect(() => {
    if (!persist || loading || !uid) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const persister = createOfflinePersister(uid);
    const releaseWrites = holdWritesForRestore();
    void (async () => {
      const restore = async () => {
        try {
          // A listing that lands after this session ended must not delete the
          // next account's store.
          await removeOtherUsersCaches(uid, {
            ...idbStorage,
            removeItem: async (key) => {
              if (!cancelled) await idbStorage.removeItem(key);
            },
          });
        } catch (err) {
          // Listing keys can fail when iOS drops the IndexedDB connection. Other
          // accounts' stores are never read under this uid, so carry on and
          // restore this one — skipping it would let the first save overwrite
          // this account's queued writes with an empty cache.
          console.error("couldn't list offline stores", err);
        }
        if (cancelled) return;
        try {
          await persistQueryClientRestore({
            queryClient,
            persister,
            // Queued writes never expire; cached reads are trimmed to 7 days in
            // prepareRestoredClient instead.
            maxAge: Infinity,
            buster: OFFLINE_CACHE_BUSTER,
          });
        } catch (err) {
          console.error("offline cache restore failed", err);
        }
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<true>((resolve) => {
        timer = setTimeout(() => resolve(true), RESTORE_TIMEOUT_MS);
      });
      try {
        if (await Promise.race([restore().then(() => false), timedOut])) {
          // Open without the cache rather than sit on "Loading...", and leave
          // the unread store (and the queued writes in it) alone.
          console.error("offline cache restore timed out");
          if (!cancelled) persister.markReadFailed();
        }
      } finally {
        clearTimeout(timer);
        releaseWrites();
      }
      if (cancelled) return;
      const unsubscribePersist = persistQueryClientSubscribe({
        queryClient,
        persister,
        buster: OFFLINE_CACHE_BUSTER,
        dehydrateOptions,
      });
      // Saves are throttled to once a second; a log tapped just before the
      // app is swiped away must already be on disk.
      const appState = App.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) void persister.flush(queryClient);
      });
      unsubscribe = () => {
        unsubscribePersist();
        void appState.then((handle) => handle.remove());
      };
      setRestoredUid(uid);
      void resumeQueue(queryClient);
    })();
    return () => {
      cancelled = true;
      persister.cancelRestore();
      releaseWrites();
      unsubscribe?.();
    };
  }, [persist, loading, uid, queryClient]);

  useEffect(() => {
    if (!uid) return;
    setBeforeOnline(async () => {
      if ((await checkAccount()) === "gone") await clearForRemovedAccount(queryClient);
    });
    return () => setBeforeOnline(null);
  }, [uid, queryClient]);

  useEffect(() => {
    let known = new Set<string>();
    const collect = (data: unknown) => {
      if (Array.isArray(data)) data.forEach((c: { id?: unknown }) => typeof c.id === "string" && known.add(c.id));
    };
    collect(queryClient.getQueryData(["children"]));
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.query.queryKey.length !== 1 || event.query.queryKey[0] !== "children") return;
      if (event.type !== "added" && event.type !== "updated") return;
      const data = event.query.state.data;
      // A restored (hydrated) cache arrives as "added"; only a real fetch counts
      // as the server's answer.
      if (event.type === "updated" && event.action.type === "success" && !event.action.manual && Array.isArray(data)) {
        // A fresh server answer is the truth about which children this
        // account can still see.
        const current = new Set(data.map((c: { id: string }) => c.id));
        const removed = [...known].filter((id) => !current.has(id));
        known = current;
        if (removed.length > 0) void pruneUnlessArchived(queryClient, removed);
      } else {
        collect(data);
      }
    });
  }, [queryClient]);

  const isRestoring = persist && (loading || (uid !== null && restoredUid !== uid));
  return <IsRestoringProvider value={isRestoring}>{children}</IsRestoringProvider>;
}
