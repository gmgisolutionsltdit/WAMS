-- The Mirror card migration's "Members view tasks" policy queries
-- public.tasks from inside its own USING expression (the EXISTS subquery
-- looking up mirrors of the current row) — evaluating that subquery
-- re-applies the very same SELECT policy to the same table, which Postgres
-- can't do without infinite recursion. Breaks every tasks query for every
-- user, not just mirror cards.
--
-- Fix: move that lookup into a SECURITY DEFINER function, same pattern as
-- can_view_project/is_project_member already use elsewhere in this schema —
-- queries made from inside a SECURITY DEFINER function run as the
-- function's owner, which (owning the table) bypasses RLS on it entirely,
-- so there's nothing left to recurse into.
CREATE OR REPLACE FUNCTION public.is_mirrored_and_viewable(_task_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks m
    WHERE m.mirror_of_task_id = _task_id AND public.can_view_project(_user_id, m.project_id)
  );
$$;

DROP POLICY IF EXISTS "Members view tasks" ON public.tasks;
CREATE POLICY "Members view tasks" ON public.tasks FOR SELECT TO authenticated USING (
  public.can_view_project(auth.uid(), project_id)
  OR assignee_id = auth.uid()
  OR public.is_mirrored_and_viewable(id, auth.uid())
);
