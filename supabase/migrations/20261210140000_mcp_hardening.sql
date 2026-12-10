-- MCP server hardening (PR #349 follow-up, founder-approved scope).
--
-- 1. Co-parent-only MCP reads (founder decision, 2026-12-10).
--    Only a child's owner (children.parent_id = auth.uid()) or an ACTIVE,
--    seat-entitled partner_access partner with role 'coparent' may read a
--    child through the external MCP server. Caregivers and viewers may not.
--    In-app access is unchanged: this migration touches no RLS policy and no
--    in-app access helper (can_access_child / can_write_child /
--    has_partner_access). The gate is two new helpers used ONLY by the MCP
--    surface:
--      - mcp_can_read_child(_child_id)  per-call gate (the `mcp` edge function's
--        tool dispatcher calls it before every child-scoped RPC)
--      - mcp_can_connect()              /oauth/approve gate (refuse to connect
--        a user who owns no child and co-parents none)
--    Both are SECURITY DEFINER so a caregiver's RLS view of partner_access
--    can't change the answer, and both are pinned to auth.uid() (no user-id
--    argument) so a caller can only ever ask about themselves.
--
-- 2. Explicit column allowlists (M2). The six `SELECT *` RPCs from
--    20260528000000_child_data_query_rpcs.sql returned whole rows, including
--    parent_id (a user UUID) and bookkeeping columns (created_at, source,
--    timer state). They are rewritten to return jsonb over explicit,
--    user-facing columns, the same pattern get_child_profile uses. Only the
--    `mcp` edge function calls these RPCs (grep of src/ and supabase/functions
--    on 2026-12-10: no other caller), so the app is unaffected.
--    list_accessible_children() is also filtered by mcp_can_read_child, so it
--    lists exactly the children the MCP tools will answer for.
--    The return type changes (SETOF row -> jsonb), which CREATE OR REPLACE
--    can't do, so each is DROP FUNCTION IF EXISTS (no CASCADE: fail loudly if
--    anything depends on them) then CREATE. SECURITY INVOKER is kept, so RLS
--    still applies underneath the MCP gate.
--
-- 3. Refresh-token rotation (M3). mcp_access_tokens gains:
--      - prev_refresh_hash: the hash of the refresh token this row last rotated
--        away from. Presenting it again is refresh-token reuse; the edge
--        function revokes the connection (OAuth 2.1 / RFC 9700 § 4.14.2).
--      - refresh_rotated_at: when that rotation happened. Re-presenting the
--        previous token within 30 s of it is treated as a lost response or a
--        concurrent refresh (invalid_grant, no revoke); later is reuse.
--      - grant_id: the authorization grant the row was minted from, so replay
--        of a consumed authorization code revokes the tokens it issued
--        (RFC 6749 § 4.1.2).
--
-- Grants: authenticated only. Since 20261008020000 new public functions get no
-- default EXECUTE, so every client-callable function below is granted
-- explicitly, after revoking from PUBLIC / anon.
--
-- Deletion: no new table. The two new columns live on mcp_access_tokens, which
-- already cascades from auth.users (20260528100000_mcp_oauth.sql), so
-- delete_user_account() / _purge_user_data() need no change.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
-- DROP FUNCTION IF EXISTS + CREATE, CREATE OR REPLACE. A re-run is a no-op.

-- ---------------------------------------------------------------------------
-- 1. MCP access helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mcp_can_read_child(_child_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.children c
    WHERE c.id = _child_id
      AND c.archived_at IS NULL
      AND (
        c.parent_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.partner_access pa
          WHERE pa.owner_id = c.parent_id
            AND pa.partner_id = auth.uid()
            AND pa.status = 'active'
            AND pa.role = 'coparent'
            AND public.partner_within_entitlement(c.parent_id, auth.uid())
        )
      )
  );
$$;

REVOKE EXECUTE ON FUNCTION public.mcp_can_read_child(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_can_read_child(uuid) TO authenticated;

COMMENT ON FUNCTION public.mcp_can_read_child(uuid) IS
  'MCP-only read gate: true when the caller owns the (non-archived) child or is '
  'an active, seat-entitled co-parent of its owner. Caregivers and viewers get '
  'false. Pinned to auth.uid(); SECURITY DEFINER so partner_access RLS cannot '
  'change the answer. Not used by in-app RLS.';

CREATE OR REPLACE FUNCTION public.mcp_can_connect()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1
      FROM public.children c
      WHERE c.parent_id = auth.uid()
        AND c.archived_at IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.partner_access pa
      JOIN public.children c
        ON c.parent_id = pa.owner_id
       AND c.archived_at IS NULL
      WHERE pa.partner_id = auth.uid()
        AND pa.status = 'active'
        AND pa.role = 'coparent'
        AND public.partner_within_entitlement(pa.owner_id, auth.uid())
    )
  );
$$;

REVOKE EXECUTE ON FUNCTION public.mcp_can_connect() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_can_connect() TO authenticated;

COMMENT ON FUNCTION public.mcp_can_connect() IS
  'MCP-only: true when the caller has at least one child mcp_can_read_child '
  'would allow (owns one, or co-parents one). /oauth/approve refuses to connect '
  'an AI assistant otherwise. Pinned to auth.uid().';

-- ---------------------------------------------------------------------------
-- 2. Explicit-column rewrites of the SELECT * RPCs
-- ---------------------------------------------------------------------------

-- 2a. list_accessible_children() — MCP-scoped (co-parent-only) child list.
DROP FUNCTION IF EXISTS public.list_accessible_children();

CREATE FUNCTION public.list_accessible_children()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'gender', c.gender,
    'date_of_birth', c.date_of_birth,
    'age_in_days', (current_date - c.date_of_birth)::int,
    'is_premature', c.is_premature,
    'is_expected', c.is_expected,
    'due_date', c.due_date,
    'next_appointment', c.next_appointment
  ) ORDER BY c.created_at ASC), '[]'::jsonb)
  FROM public.children c
  WHERE c.archived_at IS NULL
    AND public.mcp_can_read_child(c.id);
$$;

REVOKE EXECUTE ON FUNCTION public.list_accessible_children() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_accessible_children() TO authenticated;

COMMENT ON FUNCTION public.list_accessible_children() IS
  'MCP surface: jsonb array of the non-archived children the caller may read '
  'through MCP (owned + active entitled co-parent; never caregiver/viewer). '
  'Explicit user-facing columns only: no parent_id or bookkeeping columns.';

-- 2b. get_recent_sleep(_child_id, _hours)
DROP FUNCTION IF EXISTS public.get_recent_sleep(uuid, int);

CREATE FUNCTION public.get_recent_sleep(
  _child_id uuid,
  _hours int DEFAULT 48
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'started_at', s.started_at,
    'ended_at', s.ended_at,
    'duration_minutes', s.duration_minutes,
    'sleep_type', s.sleep_type,
    'quality', s.quality,
    'notes', s.notes
  ) ORDER BY s.started_at DESC), '[]'::jsonb)
  FROM public.sleep_logs s
  WHERE s.child_id = _child_id
    AND s.started_at >= now() - make_interval(
      hours => LEAST(GREATEST(COALESCE(_hours, 48), 1), 720)
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_recent_sleep(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_sleep(uuid, int) TO authenticated;

COMMENT ON FUNCTION public.get_recent_sleep(uuid, int) IS
  'Sleep entries for a child in the last N hours (default 48, clamped 1-720), '
  'newest first, as a jsonb array of user-facing columns. RLS-bound.';

-- 2c. get_recent_feeds(_child_id, _hours)
DROP FUNCTION IF EXISTS public.get_recent_feeds(uuid, int);

CREATE FUNCTION public.get_recent_feeds(
  _child_id uuid,
  _hours int DEFAULT 48
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'logged_at', f.logged_at,
    'feeding_type', f.feeding_type,
    'side', f.side,
    'duration_minutes', f.duration_minutes,
    'duration_minutes_left', f.duration_minutes_left,
    'duration_minutes_right', f.duration_minutes_right,
    'amount_oz', f.amount_oz,
    'amount_oz_left', f.amount_oz_left,
    'amount_oz_right', f.amount_oz_right,
    'food_description', f.food_description,
    'food_category', f.food_category,
    'food_slug', f.food_slug,
    'reaction_noted', f.reaction_noted,
    'reaction_description', f.reaction_description,
    'notes', f.notes
  ) ORDER BY f.logged_at DESC), '[]'::jsonb)
  FROM public.feeding_logs f
  WHERE f.child_id = _child_id
    AND f.logged_at >= now() - make_interval(
      hours => LEAST(GREATEST(COALESCE(_hours, 48), 1), 720)
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_recent_feeds(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_feeds(uuid, int) TO authenticated;

COMMENT ON FUNCTION public.get_recent_feeds(uuid, int) IS
  'Feeding entries for a child in the last N hours (default 48, clamped 1-720), '
  'newest first, as a jsonb array of user-facing columns. RLS-bound.';

-- 2d. get_recent_diapers(_child_id, _hours)
DROP FUNCTION IF EXISTS public.get_recent_diapers(uuid, int);

CREATE FUNCTION public.get_recent_diapers(
  _child_id uuid,
  _hours int DEFAULT 48
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'logged_at', d.logged_at,
    'diaper_type', d.diaper_type,
    'color', d.color,
    'consistency', d.consistency,
    'flag_for_attention', d.flag_for_attention,
    'notes', d.notes
  ) ORDER BY d.logged_at DESC), '[]'::jsonb)
  FROM public.diaper_logs d
  WHERE d.child_id = _child_id
    AND d.logged_at >= now() - make_interval(
      hours => LEAST(GREATEST(COALESCE(_hours, 48), 1), 720)
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_recent_diapers(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_diapers(uuid, int) TO authenticated;

COMMENT ON FUNCTION public.get_recent_diapers(uuid, int) IS
  'Diaper entries for a child in the last N hours (default 48, clamped 1-720), '
  'newest first, as a jsonb array of user-facing columns. RLS-bound.';

-- 2e. get_growth(_child_id)
DROP FUNCTION IF EXISTS public.get_growth(uuid);

CREATE FUNCTION public.get_growth(_child_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'logged_at', w.logged_at,
    'weight_oz', w.weight_oz,
    'length_cm', w.length_cm,
    'head_circumference_cm', w.head_circumference_cm,
    'is_pediatrician_visit', w.is_pediatrician_visit,
    'notes', w.notes
  ) ORDER BY w.logged_at ASC), '[]'::jsonb)
  FROM public.weight_logs w
  WHERE w.child_id = _child_id;
$$;

REVOKE EXECUTE ON FUNCTION public.get_growth(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_growth(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_growth(uuid) IS
  'All growth measurements for a child, oldest first, as a jsonb array of '
  'user-facing columns. RLS-bound.';

-- 2f. get_vaccinations(_child_id, _upcoming_only)
DROP FUNCTION IF EXISTS public.get_vaccinations(uuid, boolean);

CREATE FUNCTION public.get_vaccinations(
  _child_id uuid,
  _upcoming_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'vaccine_name', v.vaccine_name,
    'date_administered', v.date_administered,
    'next_due_date', v.next_due_date,
    'provider_name', v.provider_name,
    'declined', v.declined,
    'lot_number', v.lot_number
  ) ORDER BY COALESCE(v.next_due_date, v.date_administered) ASC NULLS LAST), '[]'::jsonb)
  FROM public.vaccinations v
  WHERE v.child_id = _child_id
    AND (
      NOT COALESCE(_upcoming_only, false)
      OR (v.next_due_date IS NOT NULL AND v.next_due_date >= current_date)
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_vaccinations(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vaccinations(uuid, boolean) TO authenticated;

COMMENT ON FUNCTION public.get_vaccinations(uuid, boolean) IS
  'Vaccinations for a child as a jsonb array of user-facing columns, ordered by '
  'next_due_date (fallback date_administered). _upcoming_only=true keeps rows '
  'with next_due_date >= today. RLS-bound.';

-- ---------------------------------------------------------------------------
-- 3. Refresh-token rotation bookkeeping on mcp_access_tokens
-- ---------------------------------------------------------------------------
ALTER TABLE public.mcp_access_tokens
  ADD COLUMN IF NOT EXISTS prev_refresh_hash text;

ALTER TABLE public.mcp_access_tokens
  ADD COLUMN IF NOT EXISTS refresh_rotated_at timestamptz;

ALTER TABLE public.mcp_access_tokens
  ADD COLUMN IF NOT EXISTS grant_id uuid
    REFERENCES public.mcp_authorization_grants(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_mcp_access_tokens_prev_refresh_hash
  ON public.mcp_access_tokens (prev_refresh_hash)
  WHERE prev_refresh_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mcp_access_tokens_grant_id
  ON public.mcp_access_tokens (grant_id)
  WHERE grant_id IS NOT NULL;

COMMENT ON COLUMN public.mcp_access_tokens.prev_refresh_hash IS
  'SHA-256 of the refresh token this row last rotated away from. Presenting it '
  'again is refresh-token reuse and revokes the connection.';
COMMENT ON COLUMN public.mcp_access_tokens.refresh_rotated_at IS
  'When the refresh token was last rotated. A prev_refresh_hash match within '
  '30 seconds of this is a retry (invalid_grant, no revoke), not reuse.';
COMMENT ON COLUMN public.mcp_access_tokens.grant_id IS
  'Authorization grant this connection was minted from. Replaying that '
  'consumed code revokes the connection.';

-- ---------------------------------------------------------------------------
-- 4. Assertions: fail the migration rather than report success on drift.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  _fn text;
BEGIN
  FOREACH _fn IN ARRAY ARRAY[
    'public.mcp_can_read_child(uuid)',
    'public.mcp_can_connect()',
    'public.list_accessible_children()',
    'public.get_recent_sleep(uuid, integer)',
    'public.get_recent_feeds(uuid, integer)',
    'public.get_recent_diapers(uuid, integer)',
    'public.get_growth(uuid)',
    'public.get_vaccinations(uuid, boolean)'
  ] LOOP
    IF NOT has_function_privilege('authenticated', _fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'mcp_hardening: authenticated lacks EXECUTE on %', _fn;
    END IF;
    IF has_function_privilege('anon', _fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'mcp_hardening: anon has EXECUTE on %', _fn;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('list_accessible_children', 'get_recent_sleep',
                        'get_recent_feeds', 'get_recent_diapers',
                        'get_growth', 'get_vaccinations')
      AND (p.prosecdef OR p.proretset OR p.prorettype <> 'jsonb'::regtype)
  ) THEN
    RAISE EXCEPTION 'mcp_hardening: a rewritten RPC is not SECURITY INVOKER returning jsonb';
  END IF;

  IF position('''coparent''' IN (
    SELECT prosrc FROM pg_proc WHERE oid = 'public.mcp_can_read_child(uuid)'::regprocedure
  )) = 0 THEN
    RAISE EXCEPTION 'mcp_hardening: mcp_can_read_child lost its coparent gate';
  END IF;

  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'mcp_access_tokens'
        AND column_name IN ('prev_refresh_hash', 'refresh_rotated_at', 'grant_id')) <> 3 THEN
    RAISE EXCEPTION 'mcp_hardening: mcp_access_tokens rotation columns missing';
  END IF;
END;
$$;
