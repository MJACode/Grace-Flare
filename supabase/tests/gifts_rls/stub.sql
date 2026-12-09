-- Minimal stand-in for the live Supabase schema the gifts migration touches.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto SCHEMA extensions;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT current_setting('request.jwt.claims', true)::jsonb->>'role' $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;

CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
  $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO anon, authenticated, service_role;

CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid serial PRIMARY KEY, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS int LANGUAGE sql AS
  $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS
  $$ DELETE FROM cron.job WHERE jobname = n RETURNING true $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
-- 20261009000000_default_table_privileges: authenticated gets DML, anon nothing.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;
-- Hosted default: new functions executable by anon/authenticated (the lesson).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

CREATE FUNCTION public.update_updated_at() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TABLE public.children (id uuid PRIMARY KEY, parent_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, name text);
CREATE TABLE public.partner_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid, partner_id uuid, role text, status text, label text, created_at timestamptz DEFAULT now());
CREATE TABLE public.subscriptions (user_id uuid PRIMARY KEY, tier text, status text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, child_id uuid REFERENCES public.children(id) ON DELETE CASCADE, message text, type text, created_at timestamptz DEFAULT now());

CREATE FUNCTION public.partner_within_entitlement(o uuid, p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.owner_has_plus(o uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
  $$ SELECT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = o AND s.tier = 'plus' AND s.status IN ('active','trialing')) $$;
REVOKE EXECUTE ON FUNCTION public.owner_has_plus(uuid) FROM anon, authenticated;

-- Verbatim from 20261008010000_role_permissions.sql
CREATE OR REPLACE FUNCTION public.can_manage_child_finance(p_child_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.children WHERE id = p_child_id AND parent_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.children c
      JOIN public.partner_access pa ON pa.owner_id = c.parent_id
      WHERE c.id = p_child_id AND pa.partner_id = auth.uid() AND pa.status = 'active'
        AND pa.role = 'coparent' AND public.partner_within_entitlement(c.parent_id, auth.uid())
    )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_child_finance(uuid) FROM PUBLIC, anon;
