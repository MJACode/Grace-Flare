-- Baby Future Fund redesign, PR 6 (backend half).
--
-- Specs: specs/003-future-fund/spec.md  "Founder Decisions (2026-12-10, redesign ...)"
--        specs/001-finance-account-finder/spec.md  "Amendment (2026-12-10 ...)"
-- Builds on 20261209200000_baby_future_fund_gifts.sql and
-- 20260930000000_finance_account_finder.sql.
--
-- What this changes
--   1. gift_ways_to_give_valid: two new ways to give.
--        cashapp  value = $cashtag WITHOUT the "$": a letter, then up to 19
--                 letters, digits or underscores (1-20 chars).
--        zelle    value = an email (<= 254 chars) or a 10-digit US phone,
--                 digits only. Zelle has no link, so the page shows the value.
--      Existing types are unchanged. With six types, a page may list up to 6
--      ways (was 4: one per type, no duplicates, same as before).
--      Mirrored client-side in src/lib/giftWays.ts.
--   2. child_account_status: one state per account. A row now means the
--      parent decided: status 'opened' (all existing rows) or 'skipped'
--      ("Not for us"). No row = "To look into". Opened accounts can carry the
--      details family needs to give to them: plan_name, gift_code (Ugift-style
--      code, same rule as the ugift way), contribution_url (https only).
--      opened_at keeps its name for compatibility; on a skipped row it is
--      when the parent decided.
--      The existing child_account_status_update policy (owner + in-entitlement
--      co-parent via can_manage_child_finance, USING and WITH CHECK) already
--      covers these columns; the assertions below pin that.
--      check-notifications suppresses a finance reminder when ANY row exists
--      for the account. That stays right for 'skipped' ("Not for us" means
--      don't remind me).
--   3. child_finance_finder: control_ok (comfortable with the child
--      controlling the money at 18-21), nullable so rows saved by the old
--      three-question finder stay valid. The finder's citizenship / SSN
--      question is deliberately NOT stored: a child's citizenship status is
--      CPRA sensitive personal information, so the app keeps that answer on
--      the device only (data minimization; QA on PR #347). The end-of-file
--      assertion fails the migration if a citizen_ssn column exists.
--   4. public.gift_events: saved events (birthday, shower, ...) with an
--      optional goal and linked account. One gift link per child; an event
--      is /gift/<token>?e=<event id>. "Open" = closed_at IS NULL AND
--      (closes_on IS NULL OR closes_on >= current_date). The app sets
--      closes_on = event_date + 30; NULL never auto-closes. Photos and invite
--      text are never stored (spec decision 4).
--      parent_id is the child OWNER, stamped by a trigger from children (the
--      client never chooses it).
--   5. gifts.event_id: optional link from a gift to an event of the SAME
--      child, enforced by a composite FK (event_id, child_id) ->
--      gift_events(id, child_id). ON DELETE SET NULL (event_id) clears only
--      event_id when an event is deleted, so the gift stays. Parents may move a
--      gift between their child's events; gifts_guard_write never listed
--      event_id as immutable, and its message is updated to say so.
--
-- Access
--   gift_events  SELECT, DELETE: can_manage_child_finance(child_id)
--                INSERT, UPDATE: can_use_gifting(child_id) (Flare+), UPDATE
--                with explicit WITH CHECK. Same split as gifts: a Flare+
--                lapse never hides or locks data the parent needs to read or
--                delete. Caregivers and viewers get nothing (finance tier).
--   The gift-page edge function (service_role) reads events to show them on
--   the public page; it never writes them.
--   anon: nothing. Explicit REVOKE on top of 20261009000000's default ACL.
--
-- Deletion: gift_events cascades from children(id) and auth.users(id), so
-- account delete, child delete and the inactive purge (_purge_user_data)
-- remove it with no change to _purge_user_data / delete_user_account
-- (lessons-backend 2026-05-24: do not redefine delete_user_account here).
-- gifts.event_id goes NULL when an event is deleted. The new columns on
-- child_account_status / child_finance_finder ride on their existing
-- children(id) cascades. Export My Data: src/lib/exportUserData.ts.
--
-- Idempotent: CREATE OR REPLACE / IF NOT EXISTS / DROP ... IF EXISTS + CREATE.
-- Ends with assertions so a partial apply fails the CI migrate transaction.


-- ---------------------------------------------------------------------------
-- 1. Ways to give: cashapp, zelle
-- ---------------------------------------------------------------------------

-- A JSON array of 1-6 objects, one per type, no duplicates.
--   {type:'ugift',   value:<529 gift code>, label:<plan name, required>}
--   {type:'venmo',   value:<@handle>,        label?}
--   {type:'paypal',  value:<paypal.me name>, label?}
--   {type:'cashapp', value:<cashtag, no $>,  label?}
--   {type:'zelle',   value:<email | 10-digit phone>, label?}
--   {type:'ask'}     "Ask me directly": no value
-- Only widens the previous rule, so every stored gift_pages row stays valid
-- under gift_pages_ways_valid.
CREATE OR REPLACE FUNCTION public.gift_ways_to_give_valid(w jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(w) = 'array'
     AND jsonb_array_length(w) BETWEEN 1 AND 6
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
           WHEN 'cashapp' THEN coalesce(e->>'value', '') ~ '^[A-Za-z][A-Za-z0-9_]{0,19}$'
           WHEN 'zelle' THEN
             coalesce(e->>'value', '') ~ '^[0-9]{10}$'
             OR (
               char_length(coalesce(e->>'value', '')) <= 254
               AND coalesce(e->>'value', '') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
             )
           WHEN 'ask' THEN e->'value' IS NULL OR jsonb_typeof(e->'value') = 'null'
           ELSE false
         END
       )
     );
$$;

REVOKE ALL ON FUNCTION public.gift_ways_to_give_valid(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_ways_to_give_valid(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. child_account_status: status + saved account details
-- ---------------------------------------------------------------------------

ALTER TABLE public.child_account_status
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'opened',
  ADD COLUMN IF NOT EXISTS plan_name text,
  ADD COLUMN IF NOT EXISTS gift_code text,
  ADD COLUMN IF NOT EXISTS contribution_url text;

ALTER TABLE public.child_account_status
  DROP CONSTRAINT IF EXISTS child_account_status_status_check,
  DROP CONSTRAINT IF EXISTS child_account_status_plan_name_check,
  DROP CONSTRAINT IF EXISTS child_account_status_gift_code_check,
  DROP CONSTRAINT IF EXISTS child_account_status_contribution_url_check;

ALTER TABLE public.child_account_status
  ADD CONSTRAINT child_account_status_status_check
    CHECK (status IN ('opened', 'skipped')),
  ADD CONSTRAINT child_account_status_plan_name_check
    CHECK (plan_name IS NULL OR char_length(btrim(plan_name)) BETWEEN 1 AND 60),
  ADD CONSTRAINT child_account_status_gift_code_check
    CHECK (gift_code IS NULL OR gift_code ~ '^[A-Za-z0-9-]{4,40}$'),
  -- https only, no whitespace (the app opens it as a link for family).
  ADD CONSTRAINT child_account_status_contribution_url_check
    CHECK (
      contribution_url IS NULL
      OR (char_length(contribution_url) <= 500 AND contribution_url ~ '^https://[^[:space:]]+$')
    );

COMMENT ON TABLE public.child_account_status IS
  'One row per (child, account type) the parent decided on: status opened '
  '("I opened this") or skipped ("Not for us"). No row = "To look into". '
  'Undo = DELETE the row. Opened rows may carry plan_name, gift_code and '
  'contribution_url so family can give to the account (spec 001 amendment '
  '2026-12-10). Any row suppresses the matching finance reminder in '
  'check-notifications. Cascade-deleted with children.';
COMMENT ON COLUMN public.child_account_status.opened_at IS
  'When the parent marked the account. For status skipped, when they chose "Not for us".';

-- ---------------------------------------------------------------------------
-- 3. child_finance_finder: one new tap-only answer (citizenship stays on-device)
-- ---------------------------------------------------------------------------

ALTER TABLE public.child_finance_finder
  ADD COLUMN IF NOT EXISTS control_ok boolean;

COMMENT ON COLUMN public.child_finance_finder.control_ok IS
  'Finder answer: comfortable with the child controlling the money at 18-21 '
  '(529 vs custodial). NULL = answered by the older finder.';

-- ---------------------------------------------------------------------------
-- 4. public.gift_events
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.gift_events (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id      uuid        NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  parent_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  occasion      text        NOT NULL,
  name          text        NOT NULL,
  event_date    date,
  goal_cents    integer,
  show_progress boolean     NOT NULL DEFAULT false,
  account_key   text,
  closes_on     date,
  closed_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- Target of gifts' composite FK (event must belong to the gift's child).
  CONSTRAINT gift_events_id_child_unique UNIQUE (id, child_id),
  CONSTRAINT gift_events_occasion_valid CHECK (
    occasion IN ('birthday', 'holiday', 'baby_shower', 'just_because', 'other')
  ),
  CONSTRAINT gift_events_name_len CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT gift_events_goal_range CHECK (goal_cents IS NULL OR goal_cents BETWEEN 1 AND 10000000),
  CONSTRAINT gift_events_account_key_valid CHECK (
    account_key IS NULL
    OR account_key IN ('trump', '529', 'ugma_utma', 'hysa', 'esa', 'custodial_roth')
  )
);

CREATE INDEX IF NOT EXISTS idx_gift_events_child_created ON public.gift_events (child_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gift_events_parent ON public.gift_events (parent_id);

DROP TRIGGER IF EXISTS update_gift_events_updated_at ON public.gift_events;
CREATE TRIGGER update_gift_events_updated_at
  BEFORE UPDATE ON public.gift_events
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

-- parent_id is always the child's owner, whoever writes (owner, co-parent or
-- service_role): the client never chooses it. For client roles, child_id,
-- parent_id and created_at never change after insert, and the server owns
-- created_at. SECURITY DEFINER so the owner lookup doesn't depend on the
-- caller's RLS view of children.
CREATE OR REPLACE FUNCTION public.gift_events_guard_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.child_id IS DISTINCT FROM OLD.child_id THEN
    SELECT c.parent_id INTO NEW.parent_id FROM public.children c WHERE c.id = NEW.child_id;
  END IF;

  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'gift_event_field_immutable'
      USING ERRCODE = 'check_violation',
            DETAIL = 'An event can''t move to another child.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.gift_events_guard_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gift_events_guard_write ON public.gift_events;
CREATE TRIGGER gift_events_guard_write
  BEFORE INSERT OR UPDATE ON public.gift_events
  FOR EACH ROW
  EXECUTE FUNCTION public.gift_events_guard_write();

ALTER TABLE public.gift_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gift_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gift_events TO authenticated;
GRANT ALL ON public.gift_events TO service_role;

DROP POLICY IF EXISTS gift_events_select ON public.gift_events;
CREATE POLICY gift_events_select ON public.gift_events
  FOR SELECT USING (public.can_manage_child_finance(child_id));

DROP POLICY IF EXISTS gift_events_delete ON public.gift_events;
CREATE POLICY gift_events_delete ON public.gift_events
  FOR DELETE USING (public.can_manage_child_finance(child_id));

-- parent_id is stamped by gift_events_guard_write before this check runs.
DROP POLICY IF EXISTS gift_events_insert ON public.gift_events;
CREATE POLICY gift_events_insert ON public.gift_events
  FOR INSERT WITH CHECK (public.can_use_gifting(child_id));

DROP POLICY IF EXISTS gift_events_update ON public.gift_events;
CREATE POLICY gift_events_update ON public.gift_events
  FOR UPDATE
  USING (public.can_use_gifting(child_id))
  WITH CHECK (public.can_use_gifting(child_id));

COMMENT ON TABLE public.gift_events IS
  'Baby Future Fund events (spec 003, decision 2026-12-10 #4): occasion, name, '
  'date, optional goal and linked account. Shared at /gift/<token>?e=<id>. '
  'Open = closed_at IS NULL AND (closes_on IS NULL OR closes_on >= current_date); '
  'the app sets closes_on = event_date + 30. Goal amounts reach the public page '
  'only when show_progress. No photos or invite text. Read/delete: '
  'can_manage_child_finance; insert/update: can_use_gifting (Flare+). '
  'parent_id is the child OWNER (trigger). Cascade-deleted with children or auth.users.';

-- ---------------------------------------------------------------------------
-- 5. gifts.event_id
-- ---------------------------------------------------------------------------

ALTER TABLE public.gifts ADD COLUMN IF NOT EXISTS event_id uuid;

-- Composite FK: the event must belong to the gift's child. MATCH SIMPLE, so a
-- NULL event_id skips the check. SET NULL (event_id) clears only event_id
-- (Postgres 15+; live is 17), so deleting an event keeps its gifts.
ALTER TABLE public.gifts DROP CONSTRAINT IF EXISTS gifts_event_same_child_fkey;
ALTER TABLE public.gifts
  ADD CONSTRAINT gifts_event_same_child_fkey
  FOREIGN KEY (event_id, child_id)
  REFERENCES public.gift_events (id, child_id)
  ON DELETE SET NULL (event_id);

CREATE INDEX IF NOT EXISTS idx_gifts_event ON public.gifts (event_id)
  WHERE event_id IS NOT NULL;

COMMENT ON COLUMN public.gifts.event_id IS
  'Optional gift_events row of the same child (composite FK). Set by the '
  'gift-page function when a giver used an open event link, or by a parent. '
  'Goes NULL when the event is deleted.';

-- Same guard as 20261209200000; only the DETAIL text changes to name event_id
-- among the columns a parent may edit. event_id was never in the immutable
-- list, so the FK's SET NULL (which runs with the parent's claims) passes.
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
            DETAIL = 'Only amount, occasion, event, received, thanked, moved and viewed_at can change on a gift.';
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

-- ---------------------------------------------------------------------------
-- 6. Assertions
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  _n int;
  _missing text[];
BEGIN
  -- New columns exist.
  SELECT array_agg(w.tbl || '.' || w.col) INTO _missing
  FROM (VALUES
    ('child_account_status', 'status'), ('child_account_status', 'plan_name'),
    ('child_account_status', 'gift_code'), ('child_account_status', 'contribution_url'),
    ('child_finance_finder', 'control_ok'),
    ('gifts', 'event_id')
  ) AS w(tbl, col)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = w.tbl AND c.column_name = w.col
  );
  IF _missing IS NOT NULL THEN
    RAISE EXCEPTION 'future_fund_redesign: missing columns %', _missing;
  END IF;

  -- Citizenship / SSN status is never stored server-side (on-device only).
  IF EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'child_finance_finder'
      AND c.column_name = 'citizen_ssn'
  ) THEN
    RAISE EXCEPTION 'future_fund_redesign: child_finance_finder.citizen_ssn must not exist';
  END IF;

  -- Ways: new types accepted, existing ones unchanged.
  IF NOT public.gift_ways_to_give_valid(
       '[{"type":"cashapp","value":"lulu_fund"},{"type":"zelle","value":"5551234567"}]'::jsonb)
     OR NOT public.gift_ways_to_give_valid('[{"type":"zelle","value":"me@example.com"}]'::jsonb)
     OR public.gift_ways_to_give_valid('[{"type":"cashapp","value":"$lulu"}]'::jsonb)
     OR public.gift_ways_to_give_valid('[{"type":"zelle","value":"555-123-4567"}]'::jsonb)
     OR NOT public.gift_ways_to_give_valid(
       '[{"type":"ugift","value":"AB12-CD34","label":"NY 529"},{"type":"venmo","value":"@grace-fam"},{"type":"paypal","value":"grace"},{"type":"ask"}]'::jsonb) THEN
    RAISE EXCEPTION 'future_fund_redesign: gift_ways_to_give_valid rules wrong';
  END IF;

  -- child_account_status keeps a parent/co-parent UPDATE path with WITH CHECK.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'child_account_status' AND cmd = 'UPDATE'
      AND qual LIKE '%can_manage_child_finance%' AND with_check LIKE '%can_manage_child_finance%'
  ) OR NOT has_table_privilege('authenticated', 'public.child_account_status', 'UPDATE') THEN
    RAISE EXCEPTION 'future_fund_redesign: child_account_status has no owner/co-parent UPDATE path';
  END IF;

  -- gift_events: RLS on, exactly the four per-command policies, no FOR ALL.
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.gift_events'::regclass) THEN
    RAISE EXCEPTION 'future_fund_redesign: RLS not enabled on gift_events';
  END IF;
  SELECT array_agg(w.pol) INTO _missing
  FROM (VALUES ('gift_events_select', 'SELECT'), ('gift_events_insert', 'INSERT'),
               ('gift_events_update', 'UPDATE'), ('gift_events_delete', 'DELETE')) AS w(pol, cmd)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = 'gift_events' AND p.policyname = w.pol AND p.cmd = w.cmd
  );
  IF _missing IS NOT NULL THEN
    RAISE EXCEPTION 'future_fund_redesign: missing gift_events policies %', _missing;
  END IF;
  SELECT count(*) INTO _n FROM pg_policies WHERE schemaname = 'public' AND tablename = 'gift_events';
  IF _n <> 4 THEN
    RAISE EXCEPTION 'future_fund_redesign: expected 4 policies on gift_events, found %', _n;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'gift_events'
      AND cmd = 'UPDATE' AND with_check LIKE '%can_use_gifting%'
  ) THEN
    RAISE EXCEPTION 'future_fund_redesign: gift_events UPDATE lacks WITH CHECK can_use_gifting';
  END IF;

  IF has_table_privilege('anon', 'public.gift_events', 'SELECT')
     OR has_table_privilege('anon', 'public.gift_events', 'INSERT') THEN
    RAISE EXCEPTION 'future_fund_redesign: anon can touch gift_events';
  END IF;
  IF has_function_privilege('anon', 'public.gift_events_guard_write()', 'EXECUTE') THEN
    RAISE EXCEPTION 'future_fund_redesign: anon can execute gift_events_guard_write';
  END IF;

  -- Cascades: gift_events from children and auth.users; gifts.event_id SET NULL.
  SELECT count(*) INTO _n FROM pg_constraint
  WHERE conrelid = 'public.gift_events'::regclass AND contype = 'f' AND confdeltype = 'c'
    AND confrelid IN ('public.children'::regclass, 'auth.users'::regclass);
  IF _n <> 2 THEN
    RAISE EXCEPTION 'future_fund_redesign: expected 2 ON DELETE CASCADE FKs on gift_events, found %', _n;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'gifts_event_same_child_fkey' AND conrelid = 'public.gifts'::regclass
      AND confrelid = 'public.gift_events'::regclass AND confdeltype = 'n'
  ) THEN
    RAISE EXCEPTION 'future_fund_redesign: gifts_event_same_child_fkey missing or not SET NULL';
  END IF;
END
$$;
