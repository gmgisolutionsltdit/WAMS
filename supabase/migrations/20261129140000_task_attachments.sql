-- Trello-style card Attachments: a link (pasted URL) or an uploaded file,
-- each shown with its own remove control, grouped under "Links" / "Files"
-- the same way Trello's own Attachments section does. Mirrors
-- task_checklists' own RLS shape — any board editor (owner/member/the
-- task's own assignee/admin) can add or remove one, same access level as
-- the rest of a card's details.
--
-- Named task_card_attachments, not task_attachments — a table of that
-- name already existed from the original schema (20260427145911), a
-- different, never-wired-up file-upload feature (uploader_id/file_path/
-- file_name columns, no "link" support). CREATE TABLE IF NOT EXISTS
-- against that name silently no-op'd and this migration's own policies
-- then failed referencing columns (created_by) that table doesn't have.
-- Clean up the one policy that did get created on the wrong table
-- before creating the real one under its own name.
DROP POLICY IF EXISTS "Members view attachments" ON public.task_attachments;
DROP POLICY IF EXISTS "Members create attachments" ON public.task_attachments;
DROP POLICY IF EXISTS "Members delete attachments" ON public.task_attachments;

CREATE TABLE IF NOT EXISTS public.task_card_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('link', 'file')),
  url TEXT NOT NULL,
  name TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.task_card_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members view card attachments" ON public.task_card_attachments;
CREATE POLICY "Members view card attachments" ON public.task_card_attachments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.is_project_member(auth.uid(), t.project_id) OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);
DROP POLICY IF EXISTS "Members create card attachments" ON public.task_card_attachments;
CREATE POLICY "Members create card attachments" ON public.task_card_attachments FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.project_role_of(auth.uid(), t.project_id) IN ('owner','member') OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);
DROP POLICY IF EXISTS "Members delete card attachments" ON public.task_card_attachments;
CREATE POLICY "Members delete card attachments" ON public.task_card_attachments FOR DELETE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND (public.project_role_of(auth.uid(), t.project_id) IN ('owner','member') OR t.assignee_id = auth.uid() OR public.has_role(auth.uid(),'admin')))
);

ALTER TABLE public.task_card_attachments REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='task_card_attachments'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.task_card_attachments';
  END IF;
END$$;
