-- A project_members row can already carry role = 'owner' (the enum always
-- allowed it), and the Share dialog now lets a board owner promote another
-- member to it, meant to grant the same board-settings rights (chiefly
-- changing Visibility) as the actual projects.owner_id — without handing
-- over that column itself. The "Owners update projects" UPDATE policy only
-- ever checked auth.uid() = owner_id (or a global admin), so a promoted
-- member's update would still be rejected by RLS even with the UI control
-- enabled. Extend the policy to also allow project_role_of(...) = 'owner'.

DROP POLICY IF EXISTS "Owners update projects" ON public.projects;
CREATE POLICY "Owners update projects" ON public.projects FOR UPDATE TO authenticated USING (
  auth.uid() = owner_id
  OR public.has_role(auth.uid(), 'admin')
  OR public.project_role_of(auth.uid(), id) = 'owner'
) WITH CHECK (
  auth.uid() = owner_id
  OR public.has_role(auth.uid(), 'admin')
  OR public.project_role_of(auth.uid(), id) = 'owner'
);
