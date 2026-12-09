# Tasks: Baby Future Fund, Phase 1

Plan: [plan.md](plan.md). `[P]` = can run in parallel with the other `[P]` tasks in the same group.

## PR 1: Backend (requires review; touches child data and RLS)

- [ ] T001 Migration `20261210000000_baby_future_fund_gifts.sql`: `gift_pages`, `gifts`, CHECKs, `parent_id`
      trigger, indexes on `(child_id, created_at desc)` and `gift_pages(token)`.
- [ ] T002 Same migration: `can_use_gifting(child_id)` plus RLS (select and delete use `can_manage_child_finance`;
      insert and update also require Flare+). Revoke from PUBLIC and anon; grant to authenticated.
- [ ] T003 Same migration: RPCs `upsert_gift_page`, `set_gift_page_active`, `rotate_gift_page_token` (token from
      `gen_random_bytes(32)`, validation of `ways_to_give`).
- [ ] T004 Same migration: private `gift-videos` bucket plus `storage.objects` select and delete policies.
- [ ] T005 Same migration: add both tables to `_purge_user_data` and `delete_user_account()`. Null out
      `submitter_hash` after 7 days in the existing daily purge cron. End-of-file assertions, as in
      20261206010000.
- [ ] T006 [P] `_shared/storagePurge.ts`: add `gift-videos` to `USER_STORAGE_BUCKETS`, plus a test.
- [ ] T007 [P] `_shared/pushNotify.ts`: `gift_received` copy (no names) and finance copy renamed to "Baby Future
      Fund", plus a test.
- [ ] T008 Edge function `supabase/functions/gift-page/` with GET, submit and finalize, rate limits and CORS. Add
      `[functions.gift-page] verify_jwt = false` to `supabase/config.toml`.
- [ ] T009 Tests:
      - (a) RLS: parent B can't read or write parent A's gifts or pages; a caregiver can't read them; a co-parent
        can.
      - (b) Flare+: a free owner can't insert or update but can still select and delete.
      - (c) The anon role can't select either table or call the RPCs.
      - (d) Edge function: an unknown, inactive or lapsed token returns the same `closed` response; the rate limit
        holds; finalize rejects oversized or wrong-type objects.
      - (e) Purge removes rows and videos.
- [ ] T010 Apply the migration on live through the CI `migrate` job and confirm the objects exist (Constitution
      VIII).

## PR 2: App (Baby Future Fund section + disclosures)

- [ ] T011 Mobbin references for the gift-page setup sheet and the gift log (iOS). Cite the links in the PR.
- [ ] T012 [P] Rename Finance to "Baby Future Fund": `FinancialTab`, `QuickNavGrid` tile, More entry, onboarding
      interest label, notification-prefs category label, FAQ answers that mention "Finance".
- [ ] T013 [P] Hooks `useGiftPage`, `useGifts` (one key root each, onError on every mutation, 0-row = failure).
- [ ] T014 `GiftSection`, `GiftPageSheet` (create or edit, share sheet, turn off, rotate link, warning about Venmo
      and PayPal handles being visible).
- [ ] T015 `GiftLog`, `GiftRow` (New badge, Received / Thanked / Moved, delete with plain-language confirm),
      `AddGiftDialog`, year total.
- [ ] T016 `GiftVideoPlayer` (hidden until tapped, no autoplay; sets `viewed_at`), save to phone with Capacitor
      Share and Filesystem on iOS, download on web.
- [ ] T017 `MoveGiftMoneyCard`: unmoved total plus the 529 plan's contribution link; disappears once everything
      is marked moved.
- [ ] T018 Free parents: one `PremiumGate` card explaining gifting. Lapsed Flare+: the log stays readable,
      setup is disabled, and the page shows as closed.
- [ ] T019 Disclosures (Constitution II), in this PR:
      - Privacy § 2: giver data and gift data.
      - Privacy § 5: the gift page is shared by your choice.
      - Privacy § 8: deletion covers gifts and videos.
      - Terms: giver content and acceptable use; givers must be adults.
      - FAQ: "How does gifting work?"
      - `/subprocessors`: confirm nothing changes.
      - A new `docs/legal-review-log.md` entry.
- [ ] T020 Component tests: gift log totals, the lapsed-Flare+ state, delete confirmation copy.

## PR 3: Public gift page

- [ ] T021 Route `/gift/:token` in `App.tsx` (logged out), `GiftPage.tsx`: closed state, ways to give,
      submit form, thank-you state, plain error states (rate limited, closed, network, upload failed).
- [ ] T022 `VideoRecorder` (MediaRecorder with a 60-second cap, preview, re-record; falls back to a file picker
      with `capture`). Size check before upload.
- [ ] T023 Make sure no analytics, sponsor or tracking code loads on this route.
- [ ] T024 Tests: form validation, closed state, video too long or too large.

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
