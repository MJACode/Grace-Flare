-- Baby Future Fund, Phase 1: gift pages + gift log (spec 003).
--
-- Spec:  specs/003-future-fund/spec.md   (founder-approved 2026-12-09)
-- Plan:  specs/003-future-fund/plan.md   (merged as #335)
--
-- What this adds
--   1. can_use_gifting(child_id): can_manage_child_finance(child_id) AND the
--      child's owner has Flare+ (owner_has_plus). Gifting is Flare+; the
--      account finder and account list stay free (founder, 2026-12-09).
--   2. public.gift_pages: one public gift page per child. The page's `token`
--      is the only credential for the logged-out /gift/:token page. Written
--      ONLY through the RPCs in section 4 (no INSERT/UPDATE policy).
--   3. public.gifts: the gift log. Gifts from the public page are inserted by
--      the `gift-page` edge function (service_role); parents add gifts by
--      hand (source 'manual') and toggle received / thanked / moved through
--      RLS. A guard trigger keeps the giver's own words and the video
--      immutable for client roles.
--   4. RPCs upsert_gift_page / set_gift_page_active / rotate_gift_page_token,
--      authenticated only.
--   5. Notification: AFTER INSERT on gifts (source 'page') writes an in-app
--      'gift_received' row for the owner and every active, in-entitlement
--      co-parent (same recipient rule as notify_caregiver_note). In-app only
--      for now; push copy exists in _shared/pushNotify.ts for when a push
--      path is wired up. notifications.gift_id cascades, so deleting a gift
--      deletes the copies of the giver's name.
--   6. Private Storage bucket `gift-videos`, paths
--      {owner_uid}/{child_id}/{gift_id}.{ext}. SELECT/DELETE for the owner and
--      co-parents; no INSERT policy (uploads use signed upload URLs issued by
--      the edge function). The {owner_uid}/ prefix puts it under the existing
--      account-delete / inactive-purge Storage sweep (storagePurge.ts).
--   7. Daily cron nulls gifts.submitter_hash after 7 days (rate limiting only).
--
-- Access (Constitution VII; parity with child_finance_finder /
-- child_account_status, which use can_manage_child_finance):
--   gift_pages  SELECT, DELETE: can_manage_child_finance(child_id)
--               INSERT, UPDATE: none (RPCs only)
--   gifts       SELECT, DELETE: can_manage_child_finance(child_id)
--               INSERT: can_use_gifting(child_id), source 'manual' only,
--                       parent_id bound to the child's owner, no video,
--                       no submitter_hash
--               UPDATE: can_use_gifting(child_id) USING and WITH CHECK
--   SELECT and DELETE deliberately skip the Flare+ check: if Flare+ lapses the
--   parent keeps reading, downloading and deleting everything (spec FR-003b,
--   Constitution IV). The public page closes because the edge function checks
--   owner_has_plus on every request.
--   anon: no table, function or storage access. Hosted Supabase's default ACL
--   gives new public FUNCTIONS to anon (20261008020000 lesson), so every new
--   function revokes from PUBLIC, anon explicitly. New tables get
--   authenticated-only grants from 20261009000000_default_table_privileges;
--   the explicit REVOKE ... FROM anon below is belt and braces.
--
-- Deletion: both tables cascade from children(id) and auth.users(id), so
-- _purge_user_data / delete_user_account need no edit (2026-05-24 lesson: do
-- NOT redefine delete_user_account here). Videos: storagePurge.ts sweeps
-- gift-videos/{uid}/ on account delete and inactive purge. Deleting a single
-- gift or child from the app removes the video through the Storage API first
-- (storage.protect_delete blocks SQL deletes from storage.objects).
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP ... IF EXISTS +
-- CREATE / ON CONFLICT. Ends with assertions so a partial apply fails the
-- CI migrate transaction.


-- ---------------------------------------------------------------------------
-- 1. Helpers: can_use_gifting, ways-to-give validation, token generator
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_use_gifting(p_child_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.can_manage_child_finance(p_child_id)
    AND EXISTS (
      SELECT 1 FROM public.children c
      WHERE c.id = p_child_id
        AND public.owner_has_plus(c.parent_id)
    ),
    false
  );
$$;

COMMENT ON FUNCTION public.can_use_gifting(uuid) IS
  'True when auth.uid() can manage the child''s finance (owner or active, '
  'in-entitlement co-parent) AND the child''s owner holds Flare+ '
  '(owner_has_plus). Gates every gifting write. Reads (SELECT/DELETE) use '
  'can_manage_child_finance only, so a Flare+ lapse never hides data.';

REVOKE ALL ON FUNCTION public.can_use_gifting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_gifting(uuid) TO authenticated, service_role;

-- Ways to give: a JSON array of 1-4 objects, one per type, no duplicates.
--   {type:'ugift',  value:<529 gift code>, label:<plan name, required>}
--   {type:'venmo',  value:<@handle>,       label?}
--   {type:'paypal', value:<paypal.me name>, label?}
--   {type:'ask'}    "Ask me directly": no value
-- Used by the table CHECK, so service_role writes are validated too.
CREATE OR REPLACE FUNCTION public.gift_ways_to_give_valid(w jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(w) = 'array'
     AND jsonb_array_length(w) BETWEEN 1 AND 4
     AND (SELECT count(DISTINCT e->>'type') FROM jsonb_array_elements(w) e) = jsonb_array_length(w)
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(w) e
       WHERE NOT (
         jsonb_typeof(e) = 'object'
         AND (e->'label' IS NULL OR jsonb_typeof(e->'label') = 'null'
              OR (jsonb_typeof(e->'label') = 'string' AND char_length(e->>'label') <= 60))
         AND CASE e->>'type'
           WHEN 'ugift' THEN coalesce(e->>'value', '') ~ '^[A-Za-z0-9-]{4,40}$'
                             AND char_length(btrim(coalesce(e->>'label', ''))) BETWEEN 1 AND 60
           WHEN 'venmo' THEN coalesce(e->>'value', '') ~ '^@?[A-Za-z0-9_-]{5,30}$'
           WHEN 'paypal' THEN coalesce(e->>'value', '') ~ '^[A-Za-z0-9]{1,20}$'
           WHEN 'ask' THEN e->'value' IS NULL OR jsonb_typeof(e->'value') = 'null'
           ELSE false
         END
       )
     );
$$;

REVOKE ALL ON FUNCTION public.gift_ways_to_give_valid(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_ways_to_give_valid(jsonb) TO authenticated, service_role;

-- 256-bit token, base64url without padding (43 chars).
CREATE OR REPLACE FUNCTION public.new_gift_page_token()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
$$;

REVOKE ALL ON FUNCTION public.new_gift_page_token() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. public.gift_pages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.gift_pages (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id      uuid        NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  parent_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token         text        NOT NULL,
  display_name  text        NOT NULL,
  note          text,
  ways_to_give  jsonb       NOT NULL,
  is_active     boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  rotated_at    timestamptz,
  CONSTRAINT gift_pages_one_per_child UNIQUE (child_id),
  CONSTRAINT gift_pages_token_unique UNIQUE (token),
  CONSTRAINT gift_pages_token_shape CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
  CONSTRAINT gift_pages_display_name_len CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 40),
  CONSTRAINT gift_pages_note_len CHECK (note IS NULL OR char_length(note) <= 280),
  CONSTRAINT gift_pages_ways_valid CHECK (public.gift_ways_to_give_valid(ways_to_give))
);

CREATE INDEX IF NOT EXISTS idx_gift_pages_parent ON public.gift_pages (parent_id);

DROP TRIGGER IF EXISTS update_gift_pages_updated_at ON public.gift_pages;
CREATE TRIGGER update_gift_pages_updated_at
  BEFORE UPDATE ON public.gift_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.gift_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gift_pages FROM anon;

DROP POLICY IF EXISTS gift_pages_select ON public.gift_pages;
CREATE POLICY gift_pages_select ON public.gift_pages
  FOR SELECT USING (public.can_manage_child_finance(child_id));

DROP POLICY IF EXISTS gift_pages_delete ON public.gift_pages;
CREATE POLICY gift_pages_delete ON public.gift_pages
  FOR DELETE USING (public.can_manage_child_finance(child_id));

COMMENT ON TABLE public.gift_pages IS
  'Baby Future Fund public gift page, one per child (spec 003). token is the '
  'only credential for the logged-out /gift/:token page, read solely by the '
  'gift-page edge function (service_role). Written only through '
  'upsert_gift_page / set_gift_page_active / rotate_gift_page_token. '
  'parent_id is the child OWNER. Cascade-deleted with children or auth.users.';

-- ---------------------------------------------------------------------------
-- 3. public.gifts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.gifts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id        uuid        NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  parent_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gift_page_id    uuid        REFERENCES public.gift_pages(id) ON DELETE SET NULL,
  source          text        NOT NULL,
  giver_name      text        NOT NULL,
  giver_email     text,
  amount_cents    integer,
  occasion        text,
  message         text,
  video_path      text,
  video_status    text        NOT NULL DEFAULT 'none',
  viewed_at       timestamptz,
  received        boolean     NOT NULL DEFAULT false,
  thanked         boolean     NOT NULL DEFAULT false,
  moved           boolean     NOT NULL DEFAULT false,
  submitter_hash  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gifts_source_valid CHECK (source IN ('page', 'manual')),
  CONSTRAINT gifts_giver_name_len CHECK (char_length(btrim(giver_name)) BETWEEN 1 AND 60),
  CONSTRAINT gifts_giver_email_shape CHECK (
    giver_email IS NULL
    OR (char_length(giver_email) <= 254 AND giver_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  CONSTRAINT gifts_amount_range CHECK (amount_cents IS NULL OR amount_cents BETWEEN 0 AND 10000000),
  CONSTRAINT gifts_occasion_valid CHECK (
    occasion IS NULL OR occasion IN ('birthday', 'holiday', 'baby_shower', 'just_because', 'other')
  ),
  CONSTRAINT gifts_message_len CHECK (message IS NULL OR char_length(message) <= 1000),
  CONSTRAINT gifts_video_status_valid CHECK (video_status IN ('none', 'pending', 'ready')),
  -- A video lives at {owner}/{child}/{gift}.{ext} in gift-videos, so a row can
  -- never point at another family's object.
  CONSTRAINT gifts_video_path_shape CHECK (
    (video_path IS NULL AND video_status = 'none')
    OR (
      video_status IN ('pending', 'ready')
      AND video_path IN (
        parent_id::text || '/' || child_id::text || '/' || id::text || '.mp4',
        parent_id::text || '/' || child_id::text || '/' || id::text || '.webm',
        parent_id::text || '/' || child_id::text || '/' || id::text || '.mov'
      )
    )
  ),
  CONSTRAINT gifts_manual_has_no_page_data CHECK (
    source = 'page' OR (video_path IS NULL AND submitter_hash IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_gifts_child_created ON public.gifts (child_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gifts_parent ON public.gifts (parent_id);
CREATE INDEX IF NOT EXISTS idx_gifts_page_created ON public.gifts (gift_page_id, created_at DESC)
  WHERE gift_page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gifts_submitter_hash_created ON public.gifts (created_at)
  WHERE submitter_hash IS NOT NULL;

DROP TRIGGER IF EXISTS update_gifts_updated_at ON public.gifts;
CREATE TRIGGER update_gifts_updated_at
  BEFORE UPDATE ON public.gifts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

-- Write guard for client roles (authenticated). service_role (the gift-page
-- edge function) and postgres (cron, migrations) pass through.
--   * child_id, parent_id, source, video_path, video_status, submitter_hash
--     and created_at never change from the client; gift_page_id only to NULL
--     (page deleted, gifts kept).
--   * On a gift that came from the public page, the giver's own words
--     (giver_name, giver_email, message) are immutable too. Parents may set
--     amount and occasion, and toggle received / thanked / moved / viewed_at.
CREATE OR REPLACE FUNCTION public.gifts_guard_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  -- Client INSERT (manual gifts; gifts_insert already pins source, page,
  -- video and hash): the server owns the timestamps (lessons-backend
  -- 2026-10-14).
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     -- gift_page_id may only go to NULL: that is the FK's ON DELETE SET NULL
     -- when a parent deletes the page, which runs with the parent's claims.
     OR (NEW.gift_page_id IS NOT NULL AND NEW.gift_page_id IS DISTINCT FROM OLD.gift_page_id)
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.video_path IS DISTINCT FROM OLD.video_path
     OR NEW.video_status IS DISTINCT FROM OLD.video_status
     OR NEW.submitter_hash IS DISTINCT FROM OLD.submitter_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'gift_field_immutable'
      USING ERRCODE = 'check_violation',
            DETAIL = 'Only amount, occasion, received, thanked, moved and viewed_at can change on a gift.';
  END IF;

  IF OLD.source = 'page' AND (
       NEW.giver_name IS DISTINCT FROM OLD.giver_name
       OR NEW.giver_email IS DISTINCT FROM OLD.giver_email
       OR NEW.message IS DISTINCT FROM OLD.message
     ) THEN
    RAISE EXCEPTION 'gift_giver_words_immutable'
      USING ERRCODE = 'check_violation',
            DETAIL = 'A giver''s name, email and message can''t be edited; delete the gift instead.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gifts_guard_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gifts_guard_write ON public.gifts;
CREATE TRIGGER gifts_guard_write
  BEFORE INSERT OR UPDATE ON public.gifts
  FOR EACH ROW
  EXECUTE FUNCTION public.gifts_guard_write();

ALTER TABLE public.gifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gifts FROM anon;

DROP POLICY IF EXISTS gifts_select ON public.gifts;
CREATE POLICY gifts_select ON public.gifts
  FOR SELECT USING (public.can_manage_child_finance(child_id));

DROP POLICY IF EXISTS gifts_delete ON public.gifts;
CREATE POLICY gifts_delete ON public.gifts
  FOR DELETE USING (public.can_manage_child_finance(child_id));

-- Parents add gifts by hand only. Page gifts come from the edge function.
DROP POLICY IF EXISTS gifts_insert ON public.gifts;
CREATE POLICY gifts_insert ON public.gifts
  FOR INSERT WITH CHECK (
    public.can_use_gifting(child_id)
    AND source = 'manual'
    AND gift_page_id IS NULL
    AND video_path IS NULL
    AND submitter_hash IS NULL
    AND EXISTS (
      SELECT 1 FROM public.children c
      WHERE c.id = gifts.child_id AND c.parent_id = gifts.parent_id
    )
  );

DROP POLICY IF EXISTS gifts_update ON public.gifts;
CREATE POLICY gifts_update ON public.gifts
  FOR UPDATE
  USING (public.can_use_gifting(child_id))
  WITH CHECK (public.can_use_gifting(child_id));

COMMENT ON TABLE public.gifts IS
  'Baby Future Fund gift log (spec 003). source page = submitted on the public '
  'gift page by the gift-page edge function (service_role); source manual = '
  'added by a parent. Read/delete: can_manage_child_finance; insert/update: '
  'can_use_gifting (Flare+). gifts_guard_write keeps identity, video and the '
  'giver''s words immutable for clients. submitter_hash is for rate limiting '
  'only and is nulled after 7 days (cron gifts-submitter-hash-expiry). '
  'parent_id is the child OWNER. Cascade-deleted with children or auth.users.';

-- ---------------------------------------------------------------------------
-- 4. Gift page RPCs (authenticated only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.upsert_gift_page(
  p_child_id uuid,
  p_display_name text,
  p_note text,
  p_ways_to_give jsonb
)
RETURNS public.gift_pages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner uuid;
  _row public.gift_pages;
BEGIN
  IF NOT public.can_use_gifting(p_child_id) THEN
    RAISE EXCEPTION 'gifting_not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.gift_ways_to_give_valid(p_ways_to_give) THEN
    RAISE EXCEPTION 'invalid_ways_to_give' USING ERRCODE = 'check_violation';
  END IF;

  SELECT c.parent_id INTO _owner FROM public.children c WHERE c.id = p_child_id;

  INSERT INTO public.gift_pages (child_id, parent_id, token, display_name, note, ways_to_give)
  VALUES (
    p_child_id,
    _owner,
    public.new_gift_page_token(),
    btrim(p_display_name),
    nullif(btrim(coalesce(p_note, '')), ''),
    p_ways_to_give
  )
  ON CONFLICT (child_id) DO UPDATE
    SET display_name = EXCLUDED.display_name,
        note         = EXCLUDED.note,
        ways_to_give = EXCLUDED.ways_to_give
  RETURNING * INTO _row;

  RETURN _row;
END;
$$;

-- Turning a page off needs only finance access (a lapsed family can still
-- close it); turning it on needs Flare+.
CREATE OR REPLACE FUNCTION public.set_gift_page_active(p_child_id uuid, p_active boolean)
RETURNS public.gift_pages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.gift_pages;
BEGIN
  IF p_active IS NULL THEN
    RAISE EXCEPTION 'active_required' USING ERRCODE = 'null_value_not_allowed';
  END IF;
  IF p_active AND NOT public.can_use_gifting(p_child_id) THEN
    RAISE EXCEPTION 'gifting_not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT p_active AND NOT coalesce(public.can_manage_child_finance(p_child_id), false) THEN
    RAISE EXCEPTION 'gifting_not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.gift_pages SET is_active = p_active
  WHERE child_id = p_child_id
  RETURNING * INTO _row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_page_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN _row;
END;
$$;

-- New token: the old link stops working immediately.
CREATE OR REPLACE FUNCTION public.rotate_gift_page_token(p_child_id uuid)
RETURNS public.gift_pages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.gift_pages;
BEGIN
  IF NOT public.can_use_gifting(p_child_id) THEN
    RAISE EXCEPTION 'gifting_not_allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.gift_pages
     SET token = public.new_gift_page_token(),
         rotated_at = now()
   WHERE child_id = p_child_id
  RETURNING * INTO _row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_page_not_found' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN _row;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_gift_page(uuid, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_gift_page_active(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rotate_gift_page_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_gift_page(uuid, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_gift_page_active(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_gift_page_token(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. In-app notification for gifts from the public page
-- ---------------------------------------------------------------------------

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS gift_id uuid
  REFERENCES public.gifts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS notifications_gift_id_idx
  ON public.notifications (gift_id)
  WHERE gift_id IS NOT NULL;

COMMENT ON COLUMN public.notifications.gift_id IS
  'Set only on type ''gift_received'' rows: the gift whose giver name the '
  'message copies. ON DELETE CASCADE so the copy never outlives the gift.';

-- Recipients: the child's owner and every active, in-entitlement co-parent
-- (same rule as notify_caregiver_note). Never blocks the gift insert.
CREATE OR REPLACE FUNCTION public.notify_gift_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _who text;
  _for text;
  _msg text;
BEGIN
  _who := left(regexp_replace(btrim(NEW.giver_name), '\s+', ' ', 'g'), 40);
  SELECT gp.display_name INTO _for FROM public.gift_pages gp WHERE gp.id = NEW.gift_page_id;
  _msg := CASE
    WHEN _for IS NULL THEN _who || ' left a gift.'
    ELSE _who || ' left a gift for ' || _for || '.'
  END;

  INSERT INTO public.notifications (user_id, child_id, message, type, gift_id)
  SELECT r.user_id, NEW.child_id, _msg, 'gift_received', NEW.id
  FROM (
    SELECT NEW.parent_id AS user_id
    UNION
    SELECT pa.partner_id
    FROM public.partner_access pa
    WHERE pa.owner_id = NEW.parent_id
      AND pa.role = 'coparent'
      AND pa.status = 'active'
      AND public.partner_within_entitlement(NEW.parent_id, pa.partner_id)
  ) r;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_gift_received failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_gift_received() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gifts_notify_received ON public.gifts;
CREATE TRIGGER gifts_notify_received
  AFTER INSERT ON public.gifts
  FOR EACH ROW
  WHEN (NEW.source = 'page')
  EXECUTE FUNCTION public.notify_gift_received();

-- ---------------------------------------------------------------------------
-- 6. Storage: private gift-videos bucket
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gift-videos',
  'gift-videos',
  false,
  104857600,
  ARRAY['video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path {owner}/{child}/{gift}.{ext}: the second folder is the child id. The
-- regex guard keeps a malformed name from raising on the uuid cast.
DROP POLICY IF EXISTS "Family can view gift videos" ON storage.objects;
CREATE POLICY "Family can view gift videos"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'gift-videos'
    AND (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.can_manage_child_finance(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS "Family can delete gift videos" ON storage.objects;
CREATE POLICY "Family can delete gift videos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'gift-videos'
    AND (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.can_manage_child_finance(((storage.foldername(name))[2])::uuid)
  );

-- ---------------------------------------------------------------------------
-- 7. Expire submitter_hash after 7 days
-- ---------------------------------------------------------------------------

DO $cron$
BEGIN
  PERFORM cron.unschedule('gifts-submitter-hash-expiry')
  FROM cron.job WHERE jobname = 'gifts-submitter-hash-expiry';
EXCEPTION WHEN undefined_function THEN
  NULL;
END
$cron$;

SELECT cron.schedule(
  'gifts-submitter-hash-expiry',
  '25 3 * * *',
  $job$UPDATE public.gifts SET submitter_hash = NULL WHERE submitter_hash IS NOT NULL AND created_at < now() - interval '7 days'$job$
);

-- ---------------------------------------------------------------------------
-- 8. Assertions
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  b record;
  _n int;
  _missing text[];
BEGIN
  SELECT public, file_size_limit, allowed_mime_types INTO b
  FROM storage.buckets WHERE id = 'gift-videos';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift-videos bucket missing';
  END IF;
  IF b.public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'gift-videos bucket is public';
  END IF;
  IF b.file_size_limit IS DISTINCT FROM 104857600 THEN
    RAISE EXCEPTION 'gift-videos file_size_limit is %', b.file_size_limit;
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.gift_pages'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.gifts'::regclass) THEN
    RAISE EXCEPTION 'RLS not enabled on gift_pages / gifts';
  END IF;

  SELECT array_agg(w.pol) INTO _missing
  FROM (VALUES
    ('gift_pages', 'gift_pages_select'), ('gift_pages', 'gift_pages_delete'),
    ('gifts', 'gifts_select'), ('gifts', 'gifts_delete'),
    ('gifts', 'gifts_insert'), ('gifts', 'gifts_update')
  ) AS w(tbl, pol)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = w.tbl AND p.policyname = w.pol
  );
  IF _missing IS NOT NULL THEN
    RAISE EXCEPTION 'missing policies: %', _missing;
  END IF;

  SELECT count(*) INTO _n FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'gift_pages' AND cmd IN ('INSERT', 'UPDATE', 'ALL');
  IF _n <> 0 THEN
    RAISE EXCEPTION 'gift_pages must have no INSERT/UPDATE policy, found %', _n;
  END IF;

  IF has_table_privilege('anon', 'public.gift_pages', 'SELECT')
     OR has_table_privilege('anon', 'public.gifts', 'SELECT') THEN
    RAISE EXCEPTION 'anon can read gift tables';
  END IF;

  IF has_function_privilege('anon', 'public.upsert_gift_page(uuid,text,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.set_gift_page_active(uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.rotate_gift_page_token(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.can_use_gifting(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon can execute a gifting function';
  END IF;

  SELECT count(*) INTO _n FROM cron.job WHERE jobname = 'gifts-submitter-hash-expiry';
  IF _n <> 1 THEN
    RAISE EXCEPTION 'expected 1 gifts-submitter-hash-expiry cron job, found %', _n;
  END IF;
END
$$;
