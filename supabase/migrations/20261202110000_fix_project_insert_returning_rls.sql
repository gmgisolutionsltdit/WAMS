-- Found it: this was never the INSERT policy. Postgres checks the table's
-- SELECT policy (USING) against the freshly-inserted row to build the
-- result for "INSERT ... RETURNING" — which is exactly what supabase-js
-- does for every .insert().select() call — and it does that check BEFORE
-- the AFTER INSERT trigger (add_project_owner_member, which adds the
-- creator to project_members) has run. So can_view_project() sees a brand
-- new project with no project_members row yet, for someone who isn't
-- admin and didn't pick "workspace"/"public" visibility, and fails it —
-- raising the exact same "new row violates row-level security policy for
-- table projects" message as a failed INSERT WITH CHECK would, regardless
-- of how permissive that INSERT policy actually is. That's why re-asserting
-- and then open-ing up the INSERT policy (20261202090000, 20261202100000)
-- never fixed it.
--
-- Fix at the source: a project's own owner_id can always see/edit it,
-- independent of whether their project_members row exists yet.
CREATE OR REPLACE FUNCTION public.can_view_project(_user_id UUID, _project_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_project_member(_user_id, _project_id)
    OR public.has_role(_user_id, 'admin')
    OR EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND (visibility <> 'private' OR owner_id = _user_id));
$$;

CREATE OR REPLACE FUNCTION public.can_edit_project(_user_id UUID, _project_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_project_member(_user_id, _project_id)
    OR public.has_role(_user_id, 'admin')
    OR EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND (visibility = 'workspace' OR owner_id = _user_id));
$$;
