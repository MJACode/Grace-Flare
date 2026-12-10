# Tasks: Baby Future Fund, Phase 1

Plan: [plan.md](plan.md). `[P]` = can run in parallel with the other `[P]` tasks in the same group.

## PR 1: Backend (requires review; touches child data and RLS)

- [x] T001 Migration `20261209200000_baby_future_fund_gifts.sql`: `gift_pages`, `gifts`, CHECKs, `parent_id`
      trigger, indexes on `(child_id, created_at desc)` and `gift_pages(token)`.
- [x] T002 Same migration: `can_use_gifting(child_id)` plus RLS (select and delete use `can_manage_child_finance`;
      insert and update also require Flare+). Revoke from PUBLIC and anon; grant to authenticated.
- [x] T003 Same migration: RPCs `upsert_gift_page`, `set_gift_page_active`, `rotate_gift_page_token` (token from
      `gen_random_bytes(32)`, validation of `ways_to_give`).
- [x] T004 Same migration: private `gift-videos` bucket plus `storage.objects` select and delete policies.
- [x] T005 Same migration: deletion is covered by FK cascades from `children` and `auth.users`, so
      `_purge_user_data` and `delete_user_account()` need no change (the 2026-05-24 lesson says don't redefine
      them). A new daily cron, `gifts-submitter-hash-expiry`, nulls `submitter_hash` after 7 days. End-of-file
      assertions, as in 20261206010000.
- [x] T006 [P] `_shared/storagePurge.ts`: add `gift-videos` to `USER_STORAGE_BUCKETS`, plus a test.
- [x] T007 [P] `_shared/pushNotify.ts`: `gift_received` copy (no names) and finance copy renamed to "Baby Future
      Fund", plus a test.
- [x] T008 Edge function `supabase/functions/gift-page/` with GET, submit and finalize, rate limits and CORS. Add
      `[functions.gift-page] verify_jwt = false` to `supabase/config.toml`.
- [x] T009 Tests (DB checks: `supabase/tests/gifts_rls/run.sh`, local Postgres 16, 53 checks; function:
      `src/test/giftPage.server.test.ts`):
      - (a) RLS: parent B can't read or write parent A's gifts or pages; a caregiver can't read them; a co-parent
        can.
      - (b) Flare+: a free owner can't insert or update but can still select and delete.
      - (c) The anon role can't select either table or call the RPCs.
      - (d) Edge function: an unknown, inactive or lapsed token returns the same `closed` response; the rate limit
        holds; finalize rejects oversized or wrong-type objects.
      - (e) Purge removes rows and videos.
- [x] T010 Apply the migration on live through the CI `migrate` job and confirm the objects exist (Constitution
      VIII).

## PR 2: App (Baby Future Fund section + disclosures)

Carried over from PR 1 (see the 2026-12-09 legal-review-log entry): add `gifts` and `gift_pages` to Export My Data,
and show "video didn't finish uploading" for gifts stuck in `pending` for more than 3 hours. Deleting a gift or
child from the app must remove its video through the Storage API first. All three are done in PR 2.

PR 2 ships gift-page setup behind `GIFT_PAGES_LIVE = false` (`src/lib/gifts.ts`) because the public page
doesn't exist until PR 3; the gift log, manual gifts, video viewing and saving are live. Mobbin references (T011):
GoHenry "Create a new link", GoFundMe quick share, Starling share-link sheet (setup sheet); Crate & Barrel Thank
You Manager, GoFundMe donations list (log). Links in the PR description.

- [x] T011 Mobbin references for the gift-page setup sheet and the gift log (iOS). Cite the links in the PR.
- [x] T012 [P] Rename Finance to "Baby Future Fund": `FinancialTab`, `QuickNavGrid` tile, More entry, onboarding
      interest label, notification-prefs category label, FAQ answers that mention "Finance".
- [x] T013 [P] Hooks `useGiftPage`, `useGifts` (one key root each, onError on every mutation, 0-row = failure).
- [x] T014 `GiftSection`, `GiftPageSheet` (create or edit, share sheet, turn off, rotate link, warning about Venmo
      and PayPal handles being visible).
- [x] T015 `GiftLog`, `GiftRow` (New badge, Received / Thanked / Moved, delete with plain-language confirm),
      `AddGiftDialog`, year total.
- [x] T016 `GiftVideoPlayer` (hidden until tapped, no autoplay; sets `viewed_at`), save to phone with Capacitor
      Share and Filesystem on iOS, download on web.
- [x] T017 `MoveGiftMoneyCard`: unmoved total plus the 529 plan's contribution link; disappears once everything
      is marked moved.
      PR 2 note: no plan link, because the app doesn't store which 529 plan a family uses; the card says to add
      the money from the plan's website. Revisit if the account finder starts recording the plan.
- [x] T018 Free parents: one `PremiumGate` card explaining gifting. Lapsed Flare+: the log stays readable,
      setup is disabled, and the page shows as closed.
- [x] T019 Disclosures (Constitution II), in this PR:
      - Privacy § 2: giver data and gift data.
      - Privacy § 5: the gift page is shared by your choice.
      - Privacy § 8: deletion covers gifts and videos.
      - Terms: giver content and acceptable use; givers must be adults.
      - FAQ: "How does gifting work?"
      - `/subprocessors`: confirm nothing changes.
      - A new `docs/legal-review-log.md` entry.
- [x] T020 Component tests: gift log totals, the lapsed-Flare+ state, delete confirmation copy.

## PR 3: Public gift page

Carried over from PR 2: flip `GIFT_PAGES_LIVE` to true; check the global Storage upload limit against 100 MB
(consider TUS); verify the edge gateway's client-IP header on live; sweep abandoned `pending` uploads (backend
follow-ups 4, 5, 7).

- [x] T021 Route `/gift/:token` in `App.tsx` (logged out), `GiftPage.tsx`: closed state, ways to give,
      submit form, thank-you state, plain error states (rate limited, closed, network, upload failed).
- [x] T022 `VideoRecorder` (MediaRecorder with a 60-second cap, preview, re-record; falls back to a file picker
      with `capture`). Size check before upload.
- [x] T023 Make sure no analytics, sponsor or tracking code loads on this route.
- [x] T024 Tests: form validation, closed state, video too long or too large.

PR 3 additions (founder decisions 2026-12-10):

- [x] T024a Read `?for=` on `/gift/:token`, accept only the fixed occasions, pre-select it in the form.
- [x] T024b `GiftPageSheet`: display name starts blank (FR-024).
- [x] T024c Giver assent: "You must be 18 or older. By sending, you agree to the Terms and Privacy Policy." with an
      18+ checkbox; `noindex` on the route; enforce the 60-second video cap client-side.
- [x] T024d Flip `GIFT_PAGES_LIVE` to true.

PR 3 notes. T023: no analytics, tracking or sponsor SDK exists anywhere in the app (`index.html`, `src`,
`package.json`), and `/gift/:token` renders no sponsor or account-finder content. The app-wide Google Fonts
stylesheet still loads (no referrer is sent; self-hosting is a follow-up). `vercel.json` sends
`X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store` on `/gift/*`, and the page
adds the matching meta tags. `robots.txt` stays open on purpose: a crawler blocked there never sees `noindex` and
can still list the bare URL. The 60-second cap: recording stops itself at 60 seconds, and a chosen file over 60
seconds, or whose length the browser can't read, is refused. The server checks type and size only. Mobbin
references: Uber "Customize your gift", Postmates gift note and video, Cash App "Contribute to" (form);
Instagram, TikTok and Snapchat camera timers (recorder). The giver-removal runbook is `docs/runbook-gift-removal.md`.

## PR 4: Invites (User Story 6)

- [x] T030 Mobbin references: invitation composer and card/template picker (iOS). Cite in the PR.
- [x] T031 `src/lib/giftInvites.ts`: occasion templates, `inviteUrl(token, occasion)`, message builder. Unit tests.
- [x] T032 `InviteComposer` sheet: occasion chips, editable message, event name and date, photo picker, design picker,
      live preview. Offered only when the gift page is active and Flare+.
- [x] T033 Card renderer (canvas, 1080×1350, 3 brand designs, photo downscaled, EXIF dropped by re-encode).
- [x] T034 Share: iOS share sheet with card file + text + link (cache file deleted after); web: Web Share with files,
      else download card + `mailto:`, else copy. Every failure explained (Constitution VI).
- [x] T035 Tests: templates, tagged URL, composer gating, share fallbacks. Legal-review-log entry confirming no new
      collection (photo stays on device).

PR 4 notes. Mobbin references: Givingli and Apple Invites (card layout: centred title, date, soft shapes), Partiful
and Peerspace (composer: event name, date, message, preview, send). The photo is picked with a plain
`<input type="file" accept="image/*">` (the iOS photo picker in the app), so no camera plugin is added. Card colors
are `--invite-*` tokens in `index.css`, set only in `:root` so the card looks the same in dark mode. Card output is
JPEG (smaller than PNG for photos). "No card" is offered because the card is optional (FR-019). On web, when the
browser can't attach files to Web Share, the text is copied and the card downloaded, rather than sharing text alone
and silently dropping the card.
QA fixes: the photo is downscaled once on load (1,000 px), and stale picks are ignored and released. Share waits while a
photo opens or the card draws. The composer is mounted only while open. One canvas is reused for renders (iOS
canvas-memory cap). Fonts get 2 s and the render 8 s before an explained failure. On iOS the text is also copied when
a card is shared (WhatsApp keeps only the image). A failed Web Share points to Copy or Email instead of copying after
the tap has expired.

## Verify (before showing to real users)

- [ ] T025 End to end on a preview:
      1. Create a page.
      2. Open the link logged out on an iPhone.
      3. Submit a text gift and a 30-second video gift.
      4. Confirm the parent's notification and log.
      5. Save the video to the phone.
      6. Turn the page off and confirm it shows as closed.
      7. Rotate the link and confirm the old link is closed.
- [ ] T026 Delete the test child, then the test account, and confirm 0 rows in `gifts` and `gift_pages` and no
      objects under `gift-videos/{uid}/`. Log the result in `docs/legal-review-log.md`.
- [ ] T027 `qa` agent review of each PR; run `npm run typecheck`, `npm test` and `npm run lint:baseline`.
