-- Previous fix (20261202110000) added owner_id = _user_id into
-- can_view_project(), but that function checks it via a NESTED SELECT
-- against public.projects itself ("EXISTS (SELECT 1 FROM public.projects
-- WHERE id = _project_id AND ...)"). For the SELECT-policy check Postgres
-- runs to satisfy INSERT ... RETURNING, that nested self-select runs under
-- the same command's snapshot, which does not see the row this very
-- command is still inserting — a well-known RLS/MVCC gotcha distinct from
-- the plain command-visibility rule for separate statements. A policy
-- expression evaluated directly against the row's own columns (no
-- sub-select) doesn't have that problem, because it's evaluated as a
-- boolean test on the tuple itself, not a separate query.
--
-- So: put the owner_id check directly on the policy, ahead of
-- can_view_project(), instead of inside a function that re-queries the
-- table.
DROP POLICY IF EXISTS "Members view projects" ON public.projects;
CREATE POLICY "Members view projects" ON public.projects FOR SELECT TO authenticated USING (
  owner_id = auth.uid() OR public.can_view_project(auth.uid(), id)
);
