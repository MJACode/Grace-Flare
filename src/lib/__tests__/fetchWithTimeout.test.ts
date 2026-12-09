import { createClient } from "@supabase/supabase-js";
import {
  AUTH_FETCH_TIMEOUT_MS,
  SUPABASE_FETCH_TIMEOUT_MS,
  TIMEOUT_MESSAGE,
  createTimeoutFetch,
} from "@/lib/fetchWithTimeout";
import { TransientSyncError, classifyPostgrestError, isTransientError } from "@/lib/offlineLogs";

const BASE = "https://example.supabase.co";

// A request on a captive or weak network: no response, and it ignores abort.
const hangingFetch = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => new Promise<Response>(() => {}));

// A request that hangs until its signal aborts, like the real fetch.
const abortableFetch = vi.fn(
  (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, reject) => {
      if (init?.signal?.aborted) reject(init.signal.reason);
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }),
);

beforeEach(() => {
  vi.useFakeTimers();
  hangingFetch.mockClear();
  abortableFetch.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("createTimeoutFetch", () => {
  it.each([
    ["/rest/v1/sleep_logs?select=*", SUPABASE_FETCH_TIMEOUT_MS],
    ["/auth/v1/token?grant_type=refresh_token", AUTH_FETCH_TIMEOUT_MS],
  ])("fails %s like a dropped connection after %ims", async (path, ms) => {
    const timedFetch = createTimeoutFetch(hangingFetch);
    let settled = false;
    const pending = timedFetch(`${BASE}${path}`).finally(() => {
      settled = true;
    });
    const assertion = expect(pending).rejects.toSatisfy(
      (err: unknown) => err instanceof TypeError && (err as Error).message === TIMEOUT_MESSAGE,
    );
    await vi.advanceTimersByTimeAsync(ms - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
  });

  it("gives auth a shorter timeout than REST", () => {
    expect(AUTH_FETCH_TIMEOUT_MS).toBeLessThan(SUPABASE_FETCH_TIMEOUT_MS);
  });

  it("aborts the underlying request when it times out", async () => {
    const timedFetch = createTimeoutFetch(abortableFetch);
    const pending = timedFetch(`${BASE}/rest/v1/children`).catch((e) => e);
    await vi.advanceTimersByTimeAsync(SUPABASE_FETCH_TIMEOUT_MS);
    const err = await pending;
    expect(err).toBeInstanceOf(TypeError);
    expect(abortableFetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it("produces an error the offline queue treats as transient", async () => {
    const timedFetch = createTimeoutFetch(hangingFetch);
    const pending = timedFetch(`${BASE}/rest/v1/feeding_logs`).catch((e) => e);
    await vi.advanceTimersByTimeAsync(SUPABASE_FETCH_TIMEOUT_MS);
    expect(isTransientError(await pending)).toBe(true);
  });

  it.each(["/storage/v1/object/milestone-photos/a.jpg", "/functions/v1/briefing"])(
    "doesn't time out %s",
    async (path) => {
      const timedFetch = createTimeoutFetch(hangingFetch);
      let settled = false;
      void timedFetch(`${BASE}${path}`).finally(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(SUPABASE_FETCH_TIMEOUT_MS * 6);
      expect(settled).toBe(false);
      expect(hangingFetch.mock.calls[0][1]).toBeUndefined();
    },
  );

  it("passes a response through and stops the timer", async () => {
    const ok = new Response("[]", { status: 200 });
    const timedFetch = createTimeoutFetch(vi.fn(async () => ok));
    await expect(timedFetch(`${BASE}/rest/v1/children`)).resolves.toBe(ok);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still honours the caller's abort", async () => {
    const timedFetch = createTimeoutFetch(abortableFetch);
    const caller = new AbortController();
    const pending = timedFetch(`${BASE}/rest/v1/children`, { signal: caller.signal }).catch((e) => e);
    caller.abort();
    const err = await pending;
    expect((err as Error).name).toBe("AbortError");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the caller's abort wired while the body is read", async () => {
    let passed: AbortSignal | undefined;
    const timedFetch = createTimeoutFetch(
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        passed = init?.signal ?? undefined;
        return new Response("[]", { status: 200 });
      }),
    );
    const caller = new AbortController();
    await timedFetch(`${BASE}/rest/v1/children`, { signal: caller.signal });
    expect(passed?.aborted).toBe(false);
    caller.abort();
    expect(passed?.aborted).toBe(true);
  });

  it("honours a signal that was already aborted", async () => {
    const timedFetch = createTimeoutFetch(abortableFetch);
    const caller = new AbortController();
    caller.abort();
    const err = await timedFetch(`${BASE}/rest/v1/children`, { signal: caller.signal }).catch((e) => e);
    expect((err as Error).name).toBe("AbortError");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("a timed-out write through supabase-js", () => {
  it("comes back as status 0 and classifies as transient, so a queued log stays queued", async () => {
    const client = createClient(BASE, "anon", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createTimeoutFetch(hangingFetch) },
    });
    // The builder only fetches once it's awaited; then() starts it.
    const pending = client
      .from("sleep_logs")
      .insert({ id: "row-1" })
      .then((r) => r);
    await vi.advanceTimersByTimeAsync(SUPABASE_FETCH_TIMEOUT_MS * 2);
    expect(hangingFetch).toHaveBeenCalledTimes(1);
    const { error, status } = await pending;

    expect(status).toBe(0);
    expect(error).not.toBeNull();
    expect(classifyPostgrestError(error!, status)).toBeInstanceOf(TransientSyncError);
  });
});
