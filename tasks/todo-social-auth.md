# Sign in with Google + Apple

Founder decisions (2026-12-10):
- **VPC step 1:** the provider's verified email counts as step 1. Steps 2 (typed-name signature) and 3 (email #2) are unchanged.
- **Consent:** the Terms/Privacy checkbox gates the social buttons. A server-side RPC stamps consent using the server's `now()`.
- **Platforms:** web and native iOS.

## Findings that shape the build
1. **Social sign-ups would be stuck at Add Child forever.** `sync_email_confirmation_to_vpc` fires only on `AFTER UPDATE OF email_confirmed_at`. Supabase inserts OAuth users with `email_confirmed_at` already set, so the trigger never fires, `vpc_first_confirmation_at` stays NULL, and `vpcGate` returns `first_pending`.
2. **Consent can't travel in signup metadata.** `signInWithOAuth` can't send our `data_consent_version`; for these users `raw_user_meta_data` comes from Google or Apple. So `handle_new_user` won't stamp consent for them.
3. **Social sign-in skips the geo-block.** The block only hides the email signup form, and a first Google/Apple sign-in creates an account.
4. **Apple "Hide My Email".** VPC email #2 goes to an `@privaterelay.appleid.com` address. It's only delivered if our Resend sending domain is registered with Apple's Private Email Relay.
5. **App Store guideline 4.8.** Offering Google on iOS requires Sign in with Apple too, so both have to ship together.

## Plan
### Backend (`backend` agent) — 1 migration, so you approve the merge
- [ ] `handle_new_user`: when `NEW.email_confirmed_at` is set at insert and the provider is `google` or `apple`, stamp `vpc_first_confirmation_at = NEW.email_confirmed_at` and `vpc_method = 'email-plus'`. The provider is recorded in `raw_app_meta_data.provider`.
- [ ] New RPC `record_signup_consent(p_version text)`, authenticated only. It stamps `data_consent_version` + `data_consent_given_at = now()` **only if they are NULL**, so it never overwrites.
- [ ] Update the "signup paths checked" note.

### Frontend (`frontend` agent)
- [ ] Mobbin references for the social-button layout (iOS) before writing JSX.
- [ ] `Auth.tsx` signup view: "Continue with Apple" and "Continue with Google" above the email form, with an "or" divider. Disabled until the Terms checkbox is ticked; hidden when `geo.blocked`.
- [ ] Before redirecting, store `pending_consent_version` in localStorage. After a session exists, call `record_signup_consent` and clear it.
- [ ] Web: `signInWithOAuth({ provider, options: { redirectTo: origin + '/auth' } })`. The existing `?code=` exchange already handles the return.
- [ ] iOS: native Apple sign-in through `@capacitor-community/apple-sign-in`, then `signInWithIdToken` with a nonce. Google through a native plugin with `signInWithIdToken`, so no web redirect (`limitsNavigationsToAppBoundDomains` blocks one). Exact plugin to be confirmed by the researcher.
- [ ] Login view: see open question A.

### QA + legal
- [ ] `legal` agent reviews the VPC step-1 equivalence and the Privacy § changes. Google and Apple receive no child data; they are identity providers only, not subprocessors, but Privacy should mention them.
- [ ] Add an entry to `docs/legal-review-log.md`.
- [ ] `qa` reviews each part. Type-check, tests, lint.

### Founder manual steps (I can't do these from here)
- [ ] Google Cloud: OAuth client IDs (web + iOS), with the Supabase callback URL authorized.
- [ ] Apple Developer: Services ID, Sign in with Apple key, the capability on the app ID, and the Resend domain registered in Private Email Relay.
- [ ] Account deletion must revoke the Apple link (Guideline 5.1.1(v)): set Supabase function secrets `APPLE_SIWA_KEY_ID` and `APPLE_SIWA_PRIVATE_KEY` (the Sign in with Apple `.p8`; Team ID reuses `APNS_TEAM_ID`, client id defaults to `com.graceflare.app`). Do this BEFORE turning on `VITE_SOCIAL_AUTH_ENABLED` / `APPLE_SIGN_IN_ENABLED`. Code: `_shared/appleSiwa.ts`, `apple-siwa-token`, `delete-account`, `inactive-account-purge`. Web (OAuth) Apple sign-ups are not covered yet.
- [ ] Supabase → Auth → Providers: enable Google and Apple, paste the IDs and secrets, and add the iOS client ID to the authorized client IDs.
- [ ] Xcode: add the Sign in with Apple capability and the Google URL scheme in Info.plist.

## Decisions (founder, 2026-12-10)
A. Approved: buttons on login AND signup; new account without consent stamp sees inline Terms checkbox before continuing.
B. Approved: accept Supabase automatic identity linking.
Founder said "approve and merge": merge after CI + QA pass (includes the migration).

## Open questions (resolved above)
A. **Login view.** A first-time user who taps Google on the *login* screen creates an account without consent. Recommended: show the buttons on login too. If the resulting profile has no consent stamp, show the Terms checkbox inline and record consent before continuing. Alternative: buttons on signup only, so returning users switch tabs.
B. **Account linking.** An existing email+password user who taps Google with the same address: Supabase links it automatically when the email is verified. Recommended: accept this.
