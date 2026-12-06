-- "Workspace" visibility used to mean literally what Trello's own
-- Workspace visibility means: every employee in the company can see (and
-- edit) the board automatically, no invite needed. Per request, that
-- company-wide auto-visibility is removed entirely — a board (private or
-- workspace) is only ever visible to its owner, admins, and whoever was
-- explicitly added via the Share button. The visibility column/UI stays
-- (still controls the Share button's own visibility client-side, and
-- still distinguishes who can edit vs just view among members), but it no
-- longer grants access to non-members on its own.
CREATE OR REPLACE FUNCTION public.can_view_project(_user_id UUID, _project_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_project_member(_user_id, _project_id)
    OR public.has_role(_user_id, 'admin')
    OR EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND owner_id = _user_id);
$$;

CREATE OR REPLACE FUNCTION public.can_edit_project(_user_id UUID, _project_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_project_member(_user_id, _project_id)
    OR public.has_role(_user_id, 'admin')
    OR EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND owner_id = _user_id);
$$;
