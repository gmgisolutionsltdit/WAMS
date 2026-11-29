-- Trello-style card Attachments: a link (pasted URL) or an uploaded file,
-- each shown with its own remove control, grouped under "Links" / "Files"
-- the same way Trello's own Attachments section does. Mirrors
-- task_checklists' own RLS shape — any board editor (owner/member/the
-- task's own assignee/admin) can add or remove one, same access level as
-- the rest of a card's details.
CREATE TABLE IF NOT EXISTS public.task_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('link', 'file')),
  url TEXT NOT NULL,
  name TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members view attachments" ON public.task_attachments;
CREATE POLICY "Members view attachments" ON public.task_attachments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.is_project_member(auth.uid(), t.project_id) OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);
DROP POLICY IF EXISTS "Members create attachments" ON public.task_attachments;
CREATE POLICY "Members create attachments" ON public.task_attachments FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.project_role_of(auth.uid(), t.project_id) IN ('owner','member') OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);
DROP POLICY IF EXISTS "Members delete attachments" ON public.task_attachments;
CREATE POLICY "Members delete attachments" ON public.task_attachments FOR DELETE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.project_role_of(auth.uid(), t.project_id) IN ('owner','member') OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);

ALTER TABLE public.task_attachments REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='task_attachments'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.task_attachments';
  END IF;
END$$;
