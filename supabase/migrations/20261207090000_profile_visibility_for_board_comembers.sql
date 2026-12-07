-- The new multi-select card Assignee picker lists a board's own members
-- (project_members), but a plain employee's "profiles" visibility is
-- normally scoped to their management chain only (see
-- 20261025080000_fix_manager_profile_visibility.sql's own comment) — it
-- never covered "shares a board with me". So a board member whose profile
-- the viewer otherwise has no visibility into (e.g. the board's owner, an
-- admin outside their chain) silently disappeared from the Assignee list
-- even though they're a real member.
--
-- Additive SELECT policy, same approach as "Approvers can view requester
-- profiles" — RLS policies for the same command are OR'd, so this only
-- grants more visibility, never less.
CREATE OR REPLACE FUNCTION public.shares_project_with(_viewer_id UUID, _other_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members pm1
    JOIN public.project_members pm2 ON pm1.project_id = pm2.project_id
    WHERE pm1.user_id = _viewer_id AND pm2.user_id = _other_id
  );
$$;

DROP POLICY IF EXISTS "Board co-members can view profiles" ON public.profiles;
CREATE POLICY "Board co-members can view profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.shares_project_with(auth.uid(), id));
