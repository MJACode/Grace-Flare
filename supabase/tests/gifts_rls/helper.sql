-- can_manage_child_finance as live has it. Loaded right after
-- 20260930000000_finance_account_finder.sql, which defines an older version
-- without the seat gate.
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
