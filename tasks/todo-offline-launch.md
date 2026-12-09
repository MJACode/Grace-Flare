# Offline launch — open the app with bad or no signal (Dec 2026)

Trigger: founder report (2026-12-09): "I need to get into the app for timers and
logging feeds and sleep mostly. Without service I feel like the app keeps trying
to load." Offline logging itself shipped in #309; this fixes getting *into* it.

## Root cause
`DashboardLayout` shows the full-screen "Loading..." until `useAuth().loading`
is false. `useAuth` waits on `supabase.auth.getSession()`, which waits for
supabase-js to initialise. If the stored access token has expired (about an hour
after last use), initialising refreshes it over the network:

- **No signal:** `_refreshAccessToken` retries a failing fetch with backoff for
  up to `AUTO_REFRESH_TICK_DURATION_MS` (30 s) before giving up. So that's ~30 s
  of "Loading..." even in airplane mode.
- **Weak signal / captive Wi-Fi:** iOS reports "connected", and no Supabase
  request has a timeout, so each attempt hangs until WebKit gives up (60 s+).
  The same applies to every query the screens fire.

The existing `readStoredSession()` fallback only kicks in *after* that wait.

## Plan
- [x] **Auth: open from the stored session (native only).** On the native app,
      if `readStoredSession()` finds a session, set it and `loading=false`
      straight away; let supabase-js's own events update it afterwards.
      `SIGNED_OUT` still clears it. The account-deleted check (`checkAccount`
      before queued writes replay) is unchanged.
- [x] **Network timeout on Supabase calls.** Wrap the client's `fetch` with a
      timeout (REST + auth ~10 s). It must fail like a dropped connection
      (`TypeError`, matched by `isTransientError`), so a timed-out log write
      stays queued and never lands in "couldn't sync". Storage uploads and
      edge functions are exempt (they can take longer).
- [x] **No flash of onboarding during cache restore.** Check that
      `DashboardLayout` doesn't treat "children not restored yet" as "no
      children".
- [x] **QA fixes (cd67a67 review).** An automatic sign-out (`SIGNED_OUT` with
      no tap) clears memory only and keeps the persisted store, so unsynced
      logs replay on the next sign-in. Auth requests time out at 8 s (REST stays
      10 s). The cache restore is time-boxed at 5 s and marks the store
      read-failed. The caller's abort stays wired through the body read.
      Legal log entry 2026-12-09.
- [x] **QA round 2 (031b759).** A restore still reading when its session ends
      is cancelled, so it can't hydrate into the next account, and a late key
      listing can't delete the next account's store. While the store is
      unreadable and logs are waiting, the sync banner says "Keep the app open
      until your logs upload."
- [ ] Tests for each, then QA.

## Out of scope
- Web/PWA offline (no persisted cache on the web, by design: Privacy § 10).
- Health Records / milestones offline (#308 "later" list).
- Persisted data list unchanged, so no Privacy policy change.

## Review
_(filled in after ship)_
