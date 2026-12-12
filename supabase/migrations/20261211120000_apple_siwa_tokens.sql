-- Sign in with Apple: server-side refresh tokens, so deleting an account can
-- revoke the user's Apple link (App Store Review Guideline 5.1.1(v)).
--
-- Written by the apple-siwa-token edge function (service role) right after an
-- iOS Apple sign-in, read by delete-account and inactive-account-purge to call
-- Apple's /auth/revoke before the user is deleted. Nothing in the app ever
-- reads it: RLS is on with no policies and every client grant is revoked.
--
-- ON DELETE CASCADE removes the row with the auth user, so the token never
-- outlives the account. Idempotent: safe to run twice.

CREATE TABLE IF NOT EXISTS public.apple_siwa_tokens (
  user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  -- The client_id (bundle id for native sign-in) Apple issued the token to;
  -- /auth/revoke must be called as the same client.
  client_id     text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.apple_siwa_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.apple_siwa_tokens FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.apple_siwa_tokens IS
  'Apple Sign in with Apple refresh tokens, service role only. Used to revoke the Apple link on account deletion. Never expose to clients.';
