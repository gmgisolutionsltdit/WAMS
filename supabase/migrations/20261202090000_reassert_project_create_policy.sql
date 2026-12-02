-- "Create board" fails for plain employee accounts with a 42501
-- (insufficient_privilege) error on the projects insert, surfaced to the
-- user as a confusing "session expired" toast — even though the intended
-- rule (any authenticated user may insert a project with themselves as
-- owner_id) has been in place since the very first schema migration and
-- was never narrowed by any later one in this repo. That mismatch points
-- at the live policy/grants having drifted from what's committed here
-- (this project has already hit migration-chain drift once before — see
-- 20261129130000/140000/150000's fix chain). Re-assert both explicitly so
-- board creation is guaranteed to work for every role, independent of
-- whatever the live database currently has.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON public.projects TO authenticated;
GRANT SELECT, INSERT ON public.project_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_boards TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_labels TO authenticated;

DROP POLICY IF EXISTS "Authenticated can create projects" ON public.projects;
CREATE POLICY "Authenticated can create projects" ON public.projects FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id);
