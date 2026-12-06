-- Repair feedback screenshots: private bucket, owner-folder policies, and a
-- stored object PATH (never a URL) on public.feedback.
--
-- Why this exists: 20260407000003_feedback_screenshots.sql is recorded in
-- supabase_migrations.schema_migrations, but none of its objects exist on
-- live (no bucket, no INSERT policy, no feedback.screenshot_url column). Every
-- schema_migrations row before 20260502010000 has statements = NULL: those
-- early versions were stamped into the history table (CLI `migration repair`
-- style), not executed. 20260416000000's SELECT policy survives only because
-- that file was run by hand. So FeedbackDialog's upload has 403'd since April
-- (no bucket, no INSERT policy) and its insert of screenshot_url would 400.
-- This file is applied by the CI `migrate` job (Management API, as postgres),
-- which records statements and runs the SQL; it asserts its own objects at
-- the end so a partial apply fails loudly instead of being stamped.
--
-- Hosted-project permissions checked on live 2026-12-06 (read-only):
--   * postgres has INSERT/UPDATE on storage.buckets and BYPASSRLS.
--   * supautils.policy_grants lists storage.objects for postgres, so
--     CREATE/DROP POLICY on storage.objects works without table ownership.
--   * storage.buckets triggers only object to lifecycle_configuration* writes
--     by non-service roles and to SQL DELETE; this file writes neither.
--
-- Data: the bucket is PRIVATE. Screenshots are readable only by their
-- uploader (and service_role / dashboard). Account deletion and the inactive
-- purge already remove feedback-screenshots/{uid}/ (supabase/functions/
-- _shared/storagePurge.ts) and delete public.feedback rows (_purge_user_data).

-- 1. Bucket: private, 5 MB, images only. ON CONFLICT also corrects a bucket
--    that someone created as public by hand. Only these three columns are
--    touched on conflict (never name / lifecycle columns).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'feedback-screenshots',
  'feedback-screenshots',
  false,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. storage.objects policies: authenticated only, own top-level folder.
--    No UPDATE policy (the client uploads with upsert:false; nothing rewrites
--    an object). No anon or public policy.
--    Drop the 20260407000003 names too, in case they ever appear on a branch DB.
DROP POLICY IF EXISTS "Public read access for feedback screenshots" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload feedback screenshots" ON storage.objects;

DROP POLICY IF EXISTS "Users can upload own feedback screenshots" ON storage.objects;
CREATE POLICY "Users can upload own feedback screenshots"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'feedback-screenshots'
    AND (storage.foldername(name))[1] = (auth.uid())::text
  );

-- Recreated with the same name and predicate as 20260416000000 so this file
-- is self-contained.
DROP POLICY IF EXISTS "Users can view own feedback screenshots" ON storage.objects;
CREATE POLICY "Users can view own feedback screenshots"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'feedback-screenshots'
    AND (storage.foldername(name))[1] = (auth.uid())::text
  );

-- Lets FeedbackDialog remove its upload when the feedback row insert fails.
DROP POLICY IF EXISTS "Users can delete own feedback screenshots" ON storage.objects;
CREATE POLICY "Users can delete own feedback screenshots"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'feedback-screenshots'
    AND (storage.foldername(name))[1] = (auth.uid())::text
  );

-- 3. public.feedback.screenshot_path: object path inside the bucket,
--    "{user_id}/{file}". Must sit in the row owner's folder, so a row can't
--    point at someone else's object. Existing RLS is unchanged: INSERT
--    WITH CHECK (auth.uid() = user_id), SELECT own; no UPDATE/DELETE policy.
--    Table-level INSERT for authenticated (20261009000000 defaults) already
--    covers the new column.
ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS screenshot_path text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.feedback'::regclass
      AND conname = 'feedback_screenshot_path_check'
  ) THEN
    ALTER TABLE public.feedback
      ADD CONSTRAINT feedback_screenshot_path_check CHECK (
        screenshot_path IS NULL
        OR (
          starts_with(screenshot_path, user_id::text || '/')
          AND length(screenshot_path) BETWEEN 38 AND 255
          AND position('..' IN screenshot_path) = 0
        )
      );
  END IF;
END
$$;

COMMENT ON COLUMN public.feedback.screenshot_path IS
  'Object path in the private feedback-screenshots bucket ({user_id}/{file}). '
  'Never a URL. Purged with the account via storagePurge.ts.';

-- 4. Assertions: fail the migration (and the CI transaction) if anything
--    above did not land.
DO $$
DECLARE
  b record;
  missing text[];
BEGIN
  SELECT public, file_size_limit, allowed_mime_types INTO b
  FROM storage.buckets WHERE id = 'feedback-screenshots';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'feedback-screenshots bucket missing';
  END IF;
  IF b.public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'feedback-screenshots bucket is public';
  END IF;
  IF b.file_size_limit IS DISTINCT FROM 5242880 THEN
    RAISE EXCEPTION 'feedback-screenshots file_size_limit is %', b.file_size_limit;
  END IF;
  IF NOT (b.allowed_mime_types @> ARRAY['image/png','image/jpeg','image/webp','image/heic','image/heif','image/gif']
          AND b.allowed_mime_types <@ ARRAY['image/png','image/jpeg','image/webp','image/heic','image/heif','image/gif']) THEN
    RAISE EXCEPTION 'feedback-screenshots allowed_mime_types is %', b.allowed_mime_types;
  END IF;

  SELECT array_agg(want) INTO missing
  FROM (VALUES
    ('Users can upload own feedback screenshots', 'INSERT'),
    ('Users can view own feedback screenshots',   'SELECT'),
    ('Users can delete own feedback screenshots', 'DELETE')
  ) AS w(want, cmd)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND p.policyname = w.want AND p.cmd = w.cmd
      AND p.roles = ARRAY['authenticated']::name[]
  );
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'feedback-screenshots policies missing: %', missing;
  END IF;

  -- Every policy that mentions this bucket must be authenticated-only and
  -- must not be UPDATE / ALL.
  IF EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND (coalesce(p.qual, '') || coalesce(p.with_check, '')) LIKE '%feedback-screenshots%'
      AND (p.roles <> ARRAY['authenticated']::name[] OR p.cmd IN ('UPDATE', 'ALL'))
  ) THEN
    RAISE EXCEPTION 'unexpected feedback-screenshots policy (non-authenticated role or UPDATE/ALL)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'feedback'
      AND column_name = 'screenshot_path' AND data_type = 'text' AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'feedback.screenshot_path missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.feedback'::regclass
      AND conname = 'feedback_screenshot_path_check' AND contype = 'c' AND convalidated
  ) THEN
    RAISE EXCEPTION 'feedback_screenshot_path_check missing';
  END IF;
END
$$;
