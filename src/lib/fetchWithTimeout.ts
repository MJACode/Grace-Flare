export const SUPABASE_FETCH_TIMEOUT_MS = 10_000;
// Shorter for auth: if a refresh times out after the server already rotated
// the token, the retry usually still lands inside GoTrue's default 10 s
// refresh_token_reuse_interval instead of failing as a reused token.
export const AUTH_FETCH_TIMEOUT_MS = 8_000;

// Storage uploads and edge functions (AI generation) legitimately run longer.
const TIMEOUTS: ReadonlyArray<[path: string, ms: number]> = [
  ["/rest/v1/", SUPABASE_FETCH_TIMEOUT_MS],
  ["/auth/v1/", AUTH_FETCH_TIMEOUT_MS],
];

// Must stay a TypeError matched by NETWORK_MESSAGE in offlineLogs: that is how
// a dropped connection fails, so a timed-out queued write stays queued. An
// AbortError/TimeoutError would read as a permanent sync failure.
export const TIMEOUT_MESSAGE = "Network request timed out";

function requestPath(input: RequestInfo | URL): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(url, "http://localhost").pathname;
  } catch {
    return "";
  }
}

/**
 * Wraps fetch so Supabase REST and auth requests give up when no response
 * arrives in time. With weak signal or captive Wi-Fi, iOS reports "connected"
 * and a request can hang for a minute or more; supabase-js has no timeout of
 * its own. The timeout covers waiting for the response headers.
 */
export function createTimeoutFetch(baseFetch: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  return (input, init) => {
    const path = requestPath(input);
    const timeoutMs = TIMEOUTS.find(([prefix]) => path.startsWith(prefix))?.[1];
    if (timeoutMs === undefined) return baseFetch(input, init);

    const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const controller = new AbortController();
    const onCallerAbort = () => controller.abort(callerSignal?.reason);
    if (callerSignal?.aborted) onCallerAbort();
    else callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

    let timer: ReturnType<typeof setTimeout> | undefined;
    // Raced rather than relying on the abort alone, so a fetch that ignores
    // its signal still can't hang the caller.
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new TypeError(TIMEOUT_MESSAGE));
        controller.abort();
      }, timeoutMs);
    });

    // The caller's abort stays wired after the headers arrive, so it can
    // still cancel reading the body; it's a once listener on their signal.
    return Promise.race([baseFetch(input, { ...init, signal: controller.signal }), timeout]).then(
      (response) => {
        clearTimeout(timer);
        return response;
      },
      (err) => {
        clearTimeout(timer);
        callerSignal?.removeEventListener("abort", onCallerAbort);
        throw err;
      },
    );
  };
}
