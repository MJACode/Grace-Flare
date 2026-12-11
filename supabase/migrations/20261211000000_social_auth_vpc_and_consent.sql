-- AUTH / COPPA / LEGAL: Sign in with Google + Apple (web OAuth and native iOS
-- signInWithIdToken). Plan: tasks/todo-social-auth.md (founder-approved
-- 2026-12-10), amended after legal review (2026-12-11).
--
-- NEEDS OWNER APPROVAL BEFORE MERGE. Merging applies this file to production
-- (deploy-functions.yml -> migrate job, which wraps the file in BEGIN/COMMIT,
-- so any RAISE EXCEPTION below rolls the whole file back).
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, guarded ADD CONSTRAINT, backfill
-- limited to NULL rows, CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS +
-- CREATE, REVOKE/GRANT, assertions. A re-run is a no-op.
--
-- ---------------------------------------------------------------------------
-- 0. Step-1 provenance: profiles.vpc_first_confirmation_source
-- ---------------------------------------------------------------------------
-- Records HOW email-plus VPC step 1 was satisfied, so the dated record kept
-- for the FTC shows the method, not just the time:
--   'email_link'  - the parent clicked Supabase's confirmation link (or the
--                   account's first provider is 'email'; see linking below).
--   'google_oidc' - Google said the email is verified (email_verified claim).
--   'apple_oidc'  - Apple said the email is verified (email_verified claim).
-- Backfill: every existing row with vpc_first_confirmation_at set gets
-- 'email_link'. Live 2026-12-11: 6 profiles, all provider 'email'; 4 have step
-- 1 set (from the confirmation link or the 20260507000000 backfill from
-- auth.users.email_confirmed_at, which is the same evidence).
-- Server-only: protect_profile_server_columns guards it like the other vpc_*
-- columns (redefined below; everything 20261206000000 guards is kept).
-- Included in the data export (src/lib/exportUserData.ts).
--
-- ---------------------------------------------------------------------------
-- 1. VPC step 1 for social sign-ups.
-- ---------------------------------------------------------------------------
-- Founder decision (2026-12-10): an email address verified by Google or Apple
-- counts as email-plus VPC step 1. Steps 2 (typed-name signature,
-- sign_coppa_direct_notice) and 3 (email #2, send-vpc-email +
-- complete_vpc_second_confirmation) are unchanged.
--
-- How Supabase Auth writes a new Google / Apple user (GoTrue source,
-- github.com/supabase/auth master, read 2026-12-11):
--   internal/api/external.go createAccountFromExternalIdentity, CreateAccount
--   branch: signupNewUser() INSERTs auth.users with email_confirmed_at NULL,
--   raw_app_meta_data.provider = the provider (signup.go ToUserModel) and
--   raw_user_meta_data = the provider claims, including email_verified as a
--   JSON boolean (provider.go Claims, structs tag "email_verified"; structs.Map
--   keeps false). Then, "if decision.CandidateEmail.Verified ||
--   config.Mailer.Autoconfirm", user.Confirm(tx) (models/user.go) runs
--   UpdateOnly(confirmation_token, email_confirmed_at) and only AFTERWARDS
--   merges email_verified = true into raw_user_meta_data. Otherwise it sends a
--   confirmation email (sets confirmation_sent_at) and the user is confirmed
--   later when they click it.
--   signInWithIdToken goes through the same function (token_oidc.go).
-- So the write order today is INSERT (unconfirmed) then UPDATE OF
-- email_confirmed_at, and sync_email_confirmation_to_vpc does the stamping. At
-- the moment that trigger fires, raw_user_meta_data still holds the
-- provider's own email_verified claim, so the trigger can tell a
-- provider-verified email from a confirmed one. handle_new_user keeps an
-- equivalent branch in case GoTrue ever INSERTs a user already confirmed. Both
-- orders produce the same source.
--
-- Source rules (identical in both functions; the trigger only stamps when it
-- also sets vpc_first_confirmation_at via COALESCE, never overwriting):
--   provider 'google' / 'apple', non-blank email, email_verified = 'true'
--     -> 'google_oidc' / 'apple_oidc'.
--   provider 'google' / 'apple' WITHOUT a verified claim:
--     - confirmation_sent_at IS NOT NULL (GoTrue mailed a link and the user
--       clicked it) -> 'email_link';
--     - confirmation_sent_at IS NULL -> NO step-1 credit at all. This is the
--       Autoconfirm ("Confirm email" OFF) case where GoTrue confirms an
--       unverified provider email with no link; nothing verified it, so the
--       account fails closed at 'first_pending'.
--   any other provider ('email', or anything new) -> 'email_link', unchanged
--     from the live trigger.
-- email_verified: ->> renders JSON true as 'true'; a string "true" also
-- matches. Applied to Apple as well as Google (stricter than the original
-- brief, at no cost: Apple's claim is present on every Apple sign-in).
--
-- Account linking (founder decision B: accept Supabase automatic linking).
-- Supabase docs (Identity Linking, "Automatic linking"): "when a new identity
-- can be linked to an existing user, Supabase Auth will remove any other
-- unconfirmed identities linked to an existing user." In the source, the
-- LinkAccount branch merges the provider claims into raw_user_meta_data; if
-- the existing user is unconfirmed, RemoveUnconfirmedIdentities drops the
-- email identity and resets raw_app_meta_data.provider to the remaining
-- (verified) provider BEFORE Confirm runs. So an unconfirmed email account
-- that links a verified Google account is recorded as 'google_oidc', which is
-- what actually verified it. A CONFIRMED email account that links Google
-- keeps provider 'email' (providers ordered by identity created_at) and its
-- step 1 is already set, so nothing changes.
--
-- Live definitions read via pg_get_functiondef on 2026-12-11:
-- handle_new_user is identical to 20261013000000_signup_consent_stamp.sql and
-- sync_email_confirmation_to_vpc to 20260507000000_vpc_email_plus.sql. All
-- existing behaviour is preserved (id, email, full_name, data_consent_* copy;
-- COALESCE stamping of vpc_method / vpc_first_confirmation_at). Both are
-- owner postgres, SECURITY DEFINER, search_path = public.
--
-- Email/password signups are unchanged: provider 'email' never takes a social
-- branch. With "Confirm email" ON they insert with email_confirmed_at NULL and
-- get step 1 ('email_link') from the UPDATE trigger on link #1.
--
-- protect_profile_server_columns rejects non-NULL vpc_* on a non-server INSERT
-- or UPDATE unless current_user is postgres / supabase_admin / service_role.
-- handle_new_user, sync_email_confirmation_to_vpc and record_signup_consent
-- are SECURITY DEFINER owned by postgres, so current_user inside them is
-- postgres and their writes are exempt. Asserted below (owner checks).
--
-- Side effect worth knowing: Supabase copies Google's profile into
-- raw_user_meta_data, including full_name, so the existing full_name copy now
-- stores the Google account name for Google sign-ups. Apple usually supplies
-- no name in metadata, so full_name stays NULL there.
--
-- ---------------------------------------------------------------------------
-- 2. Signup consent for social sign-ups (record_signup_consent RPC).
-- ---------------------------------------------------------------------------
-- signInWithOAuth / signInWithIdToken cannot carry our data_consent_version
-- signup metadata, so handle_new_user leaves data_consent_* NULL for these
-- accounts. The Terms/Privacy checkbox gates the social buttons; the client
-- calls this RPC once a session exists. send-vpc-email refuses to send VPC
-- email #2 to a social account whose consent is still NULL.
--
-- public.record_signup_consent(p_version text) RETURNS boolean
--   * SECURITY DEFINER, search_path = public, owner postgres.
--   * Acts only on the caller's own profile (id = auth.uid()).
--   * Version allowlist: only '1.0' (DATA_CONSENT_VERSION in
--     src/pages/Auth.tsx). Anything else, including blank / NULL, raises
--     22023. BUMP THIS ALLOWLIST IN THE SAME PR AS THE CLIENT CONSTANT, or
--     every social sign-up's consent call fails.
--   * Stamps data_consent_version and data_consent_given_at = now() (server
--     time) ONLY WHERE data_consent_given_at IS NULL. Never overwrites: the
--     first consent is the legal record.
--   * Returns true if it stamped, false if a stamp already existed (or there
--     is no profile row). Signed out raises 42501.
--   * EXECUTE: authenticated only (default EXECUTE is off since
--     20261008020000; revoke from PUBLIC/anon/authenticated, grant
--     authenticated).
--
-- Reading the stamp needs no RPC: the client SELECTs its own profile's
-- data_consent_given_at under the live "Users can view own profile" policy
-- (SELECT USING auth.uid() = id; RLS enabled; authenticated has SELECT on the
-- column; verified on live 2026-12-11).
--
-- ---------------------------------------------------------------------------
-- Signup paths checked (supersedes the note in 20261013000000):
--   * Email + password: Auth.tsx supabase.auth.signUp, consent version +
--     full_name in options.data -> handle_new_user stamps consent; VPC step 1
--     ('email_link') from sync_email_confirmation_to_vpc on confirmation.
--   * Web OAuth: Auth.tsx supabase.auth.signInWithOAuth({ provider: 'google'
--     | 'apple' }), returns via the existing ?code= exchange on /auth ->
--     sync_email_confirmation_to_vpc (or handle_new_user, if ever inserted
--     confirmed) stamps VPC step 1 ('google_oidc' / 'apple_oidc');
--     consent via record_signup_consent after the session exists.
--   * Native iOS: Apple / Google native sign-in plugins ->
--     supabase.auth.signInWithIdToken({ provider: 'apple' | 'google', token,
--     nonce }) -> same as web OAuth (raw_app_meta_data.provider is 'apple' /
--     'google' for IdToken sign-ins too).
--   * Partner invitees use whichever of the above they choose (AcceptInvite
--     -> /auth).
--   * No OTP / magic-link / anonymous signup exists in src/** or
--     supabase/functions/**.
-- Any new provider (e.g. 'azure', 'github') gets NO VPC step-1 credit until it
-- is explicitly added below with a founder/legal decision.

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 0. Column, constraint, backfill
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS vpc_first_confirmation_source text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_vpc_first_confirmation_source_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_vpc_first_confirmation_source_check
      CHECK (vpc_first_confirmation_source IS NULL
             OR vpc_first_confirmation_source IN ('email_link', 'google_oidc', 'apple_oidc'));
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.vpc_first_confirmation_source IS
  'How email-plus VPC step 1 was satisfied: email_link (confirmation link, or an account whose first provider is email), google_oidc / apple_oidc (email_verified claim from Google / Apple at confirmation). Server-only.';

UPDATE public.profiles
SET vpc_first_confirmation_source = 'email_link'
WHERE vpc_first_confirmation_at IS NOT NULL
  AND vpc_first_confirmation_source IS NULL;

-- ---------------------------------------------------------------------------
-- 0b. Guard the new column (everything 20261206000000 guards is kept).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_server_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Every guarded column defaults to NULL; only the server may set them.
    IF NEW.vpc_method IS NOT NULL
       OR NEW.vpc_first_confirmation_at IS NOT NULL
       OR NEW.vpc_first_confirmation_source IS NOT NULL
       OR NEW.vpc_second_confirmation_at IS NOT NULL
       OR NEW.vpc_completed_at IS NOT NULL
       OR NEW.vpc_second_token IS NOT NULL
       OR NEW.vpc_second_token_expires_at IS NOT NULL
       OR NEW.inactive_purge_warned_at IS NOT NULL
       OR NEW.data_consent_given_at IS NOT NULL
       OR NEW.data_consent_version IS NOT NULL
       OR NEW.coppa_direct_notice_acknowledged_at IS NOT NULL
       OR NEW.coppa_attestation_signed_name IS NOT NULL
       OR NEW.coppa_attestation_signed_at IS NOT NULL
       OR NEW.coppa_attestation_ip IS NOT NULL
       OR NEW.coppa_direct_notice_version IS NOT NULL
    THEN
      RAISE EXCEPTION 'profile server columns are read-only';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.vpc_method IS DISTINCT FROM OLD.vpc_method
     OR NEW.vpc_first_confirmation_at IS DISTINCT FROM OLD.vpc_first_confirmation_at
     OR NEW.vpc_first_confirmation_source IS DISTINCT FROM OLD.vpc_first_confirmation_source
     OR NEW.vpc_second_confirmation_at IS DISTINCT FROM OLD.vpc_second_confirmation_at
     OR NEW.vpc_completed_at IS DISTINCT FROM OLD.vpc_completed_at
     OR NEW.vpc_second_token IS DISTINCT FROM OLD.vpc_second_token
     OR NEW.vpc_second_token_expires_at IS DISTINCT FROM OLD.vpc_second_token_expires_at
     OR NEW.inactive_purge_warned_at IS DISTINCT FROM OLD.inactive_purge_warned_at
     OR NEW.data_consent_given_at IS DISTINCT FROM OLD.data_consent_given_at
     OR NEW.data_consent_version IS DISTINCT FROM OLD.data_consent_version
     OR NEW.coppa_direct_notice_acknowledged_at IS DISTINCT FROM OLD.coppa_direct_notice_acknowledged_at
     OR NEW.coppa_attestation_signed_name IS DISTINCT FROM OLD.coppa_attestation_signed_name
     OR NEW.coppa_attestation_signed_at IS DISTINCT FROM OLD.coppa_attestation_signed_at
     OR NEW.coppa_attestation_ip IS DISTINCT FROM OLD.coppa_attestation_ip
     OR NEW.coppa_direct_notice_version IS DISTINCT FROM OLD.coppa_direct_notice_version
  THEN
    RAISE EXCEPTION 'profile server columns are read-only';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.protect_profile_server_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_profile_server_columns ON public.profiles;
CREATE TRIGGER protect_profile_server_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_server_columns();

-- ---------------------------------------------------------------------------
-- 0c. sync_email_confirmation_to_vpc: also record the source, using the
--     rules in the header. Stamping logic otherwise identical to the live
--     definition (20260507000000).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_email_confirmation_to_vpc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _provider text := NEW.raw_app_meta_data->>'provider';
  _source   text;
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
     AND (OLD.email_confirmed_at IS NULL OR OLD.email_confirmed_at IS DISTINCT FROM NEW.email_confirmed_at) THEN
    IF _provider IN ('google', 'apple') THEN
      IF nullif(btrim(NEW.email), '') IS NOT NULL
         AND NEW.raw_user_meta_data->>'email_verified' = 'true' THEN
        _source := _provider || '_oidc';
      ELSIF NEW.confirmation_sent_at IS NOT NULL THEN
        _source := 'email_link';
      ELSE
        -- Confirmed with neither a provider-verified email nor a mailed link
        -- (GoTrue Autoconfirm): no step-1 credit. Fail closed.
        RETURN NEW;
      END IF;
    ELSE
      _source := 'email_link';
    END IF;

    UPDATE public.profiles
    SET
      vpc_method = COALESCE(vpc_method, 'email-plus'),
      vpc_first_confirmation_at = COALESCE(vpc_first_confirmation_at, NEW.email_confirmed_at),
      vpc_first_confirmation_source = COALESCE(vpc_first_confirmation_source, _source)
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_email_confirmation_to_vpc() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. handle_new_user
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _consent_version text := left(nullif(btrim(NEW.raw_user_meta_data->>'data_consent_version'), ''), 32);
  _full_name       text := left(nullif(btrim(NEW.raw_user_meta_data->>'full_name'), ''), 200);
  _provider        text := NEW.raw_app_meta_data->>'provider';
  -- VPC step 1 credit for a provider-verified email (Google / Apple only).
  -- Anything that is not positively verified leaves step 1 NULL (fail closed).
  -- Today GoTrue inserts unconfirmed and sync_email_confirmation_to_vpc
  -- stamps; this covers an insert that is already confirmed. Same rules.
  _vpc_source      text := CASE
    WHEN NEW.email_confirmed_at IS NULL
      OR nullif(btrim(NEW.email), '') IS NULL
      OR coalesce(NEW.raw_user_meta_data->>'email_verified', '') <> 'true' THEN NULL
    WHEN _provider IN ('google', 'apple') THEN _provider || '_oidc'
    ELSE NULL
  END;
BEGIN
  INSERT INTO public.profiles (
    id, email, full_name, data_consent_version, data_consent_given_at,
    vpc_method, vpc_first_confirmation_at, vpc_first_confirmation_source
  )
  VALUES (
    NEW.id,
    NEW.email,
    _full_name,
    _consent_version,
    CASE WHEN _consent_version IS NOT NULL THEN now() END,
    CASE WHEN _vpc_source IS NOT NULL THEN 'email-plus' END,
    CASE WHEN _vpc_source IS NOT NULL THEN NEW.email_confirmed_at END,
    _vpc_source
  );
  RETURN NEW;
END;
$$;

-- Trigger function: no client EXECUTE (keeps 20261008020000's end state).
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. record_signup_consent
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_signup_consent(p_version text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_version text := btrim(coalesce(p_version, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again to continue.'
      USING ERRCODE = '42501';
  END IF;

  -- Allowlist of consent versions the app has shipped. Must be bumped in the
  -- same PR as DATA_CONSENT_VERSION in src/pages/Auth.tsx.
  IF v_version NOT IN ('1.0') THEN
    RAISE EXCEPTION 'This version of the Terms is out of date. Refresh the app and try again.'
      USING ERRCODE = '22023';
  END IF;

  -- First consent wins. The WHERE makes concurrent calls safe: only one
  -- UPDATE can match the NULL stamp.
  UPDATE public.profiles
  SET data_consent_version = v_version,
      data_consent_given_at = now()
  WHERE id = v_uid
    AND data_consent_given_at IS NULL;

  RETURN FOUND;
END;
$$;

COMMENT ON FUNCTION public.record_signup_consent(text) IS
  'Stamps the caller''s Terms/Privacy signup consent (data_consent_version, data_consent_given_at = server now()) for Google/Apple sign-ups, which cannot carry signup metadata. Version allowlist (currently 1.0) must match DATA_CONSENT_VERSION in Auth.tsx. Never overwrites: true if it stamped, false if a stamp already existed. Raises 42501 when signed out, 22023 on a version not in the allowlist.';

-- Default EXECUTE is off since 20261008020000; grant explicitly.
REVOKE EXECUTE ON FUNCTION public.record_signup_consent(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_signup_consent(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Assertions. Any failure rolls the file back.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  _hnu oid := 'public.handle_new_user()'::regprocedure;
  _sync oid := 'public.sync_email_confirmation_to_vpc()'::regprocedure;
  _guard oid := 'public.protect_profile_server_columns()'::regprocedure;
  _rsc oid := 'public.record_signup_consent(text)'::regprocedure;
  _src text;
  _fn oid;
BEGIN
  -- Column + constraint + backfill.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'vpc_first_confirmation_source'
  ) THEN
    RAISE EXCEPTION 'social_auth: vpc_first_confirmation_source column missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_vpc_first_confirmation_source_check'
  ) THEN
    RAISE EXCEPTION 'social_auth: vpc_first_confirmation_source CHECK missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE vpc_first_confirmation_at IS NOT NULL
      AND vpc_first_confirmation_source IS NULL
  ) THEN
    RAISE EXCEPTION 'social_auth: backfill left step-1 rows without a source';
  END IF;

  -- Guard trigger covers the new column and still fires BEFORE INSERT OR UPDATE.
  SELECT prosrc INTO _src FROM pg_proc WHERE oid = _guard;
  IF position('NEW.vpc_first_confirmation_source IS NOT NULL' IN _src) = 0
     OR position('NEW.vpc_first_confirmation_source IS DISTINCT FROM OLD.vpc_first_confirmation_source' IN _src) = 0
     OR position('coppa_direct_notice_version' IN _src) = 0
     OR position('data_consent_given_at' IN _src) = 0 THEN
    RAISE EXCEPTION 'social_auth: protect_profile_server_columns does not guard every server column';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.profiles'::regclass
      AND tgname = 'protect_profile_server_columns'
      AND tgenabled <> 'D'
      AND (tgtype & 2) <> 0 AND (tgtype & 4) <> 0 AND (tgtype & 16) <> 0
  ) THEN
    RAISE EXCEPTION 'social_auth: protect_profile_server_columns trigger not BEFORE INSERT OR UPDATE';
  END IF;

  -- handle_new_user keeps everything 20261013000000 did, plus the VPC branch.
  SELECT prosrc INTO _src FROM pg_proc WHERE oid = _hnu;
  IF position('raw_user_meta_data->>''data_consent_version''' IN _src) = 0
     OR position('data_consent_given_at' IN _src) = 0
     OR position('raw_user_meta_data->>''full_name''' IN _src) = 0 THEN
    RAISE EXCEPTION 'social_auth: handle_new_user lost the consent / full_name copy';
  END IF;
  IF position('raw_app_meta_data->>''provider''' IN _src) = 0
     OR position('raw_user_meta_data->>''email_verified''' IN _src) = 0
     OR position('vpc_first_confirmation_source' IN _src) = 0 THEN
    RAISE EXCEPTION 'social_auth: handle_new_user does not stamp VPC step 1 for social sign-ups';
  END IF;

  SELECT prosrc INTO _src FROM pg_proc WHERE oid = _sync;
  IF position('''email_link''' IN _src) = 0
     OR position('raw_user_meta_data->>''email_verified''' IN _src) = 0
     OR position('confirmation_sent_at' IN _src) = 0
     OR position('vpc_first_confirmation_source = COALESCE(vpc_first_confirmation_source' IN _src) = 0 THEN
    RAISE EXCEPTION 'social_auth: sync_email_confirmation_to_vpc does not apply the source rules';
  END IF;

  -- Writers must be SECURITY DEFINER owned by postgres (guard exemption).
  FOREACH _fn IN ARRAY ARRAY[_hnu, _sync, _rsc] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc
      WHERE oid = _fn AND prosecdef
        AND proconfig @> ARRAY['search_path=public']
        AND pg_get_userbyid(proowner) IN ('postgres', 'supabase_admin')
    ) THEN
      RAISE EXCEPTION 'social_auth: % must be SECURITY DEFINER, search_path pinned, owned by postgres', _fn::regprocedure;
    END IF;
  END LOOP;

  -- Trigger functions: not client-executable.
  FOREACH _fn IN ARRAY ARRAY[_hnu, _sync, _guard] LOOP
    IF has_function_privilege('anon', _fn, 'EXECUTE')
       OR has_function_privilege('authenticated', _fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'social_auth: % is client-executable', _fn::regprocedure;
    END IF;
  END LOOP;

  -- Both auth.users triggers still in place.
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'auth.users'::regclass AND tgfoid = _hnu AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'social_auth: no enabled auth.users trigger calls handle_new_user';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'auth.users'::regclass AND tgfoid = _sync AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'social_auth: sync_email_confirmation_to_vpc_trigger missing or disabled';
  END IF;

  -- record_signup_consent: authenticated only, allowlisted.
  IF NOT has_function_privilege('authenticated', _rsc, 'EXECUTE')
     OR has_function_privilege('anon', _rsc, 'EXECUTE') THEN
    RAISE EXCEPTION 'social_auth: record_signup_consent must be executable by authenticated only';
  END IF;
  SELECT prosrc INTO _src FROM pg_proc WHERE oid = _rsc;
  IF position('NOT IN (''1.0'')' IN _src) = 0 THEN
    RAISE EXCEPTION 'social_auth: record_signup_consent version allowlist missing';
  END IF;
END $$;
