-- Trello's "Mirror card": a card that lives on its own list/board but
-- always shows the original card's title/description/labels/priority/due
-- date/assignee/checklist, and opens the original's own detail dialog when
-- clicked — rather than being a frozen snapshot like Copy card.
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS mirror_of_task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE;

-- A mirror can't itself be mirrored (keeps "open the original" a single hop).
CREATE OR REPLACE FUNCTION public.prevent_mirror_of_mirror()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.mirror_of_task_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.tasks WHERE id = NEW.mirror_of_task_id AND mirror_of_task_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot mirror a card that is itself a mirror.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_mirror_of_mirror ON public.tasks;
CREATE TRIGGER trg_prevent_mirror_of_mirror BEFORE INSERT OR UPDATE OF mirror_of_task_id ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mirror_of_mirror();

-- A mirror card's board can be one the viewer has access to while the
-- original card's own board is one they don't — e.g. a manager mirrors a
-- card from an admin-only board onto the shared team board. Whoever can see
-- a mirror pointing at a task must also be able to read that original task,
-- so its title/description/labels etc. can actually be displayed.
DROP POLICY IF EXISTS "Members view tasks" ON public.tasks;
CREATE POLICY "Members view tasks" ON public.tasks FOR SELECT TO authenticated USING (
  public.can_view_project(auth.uid(), project_id)
  OR assignee_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.tasks m
    WHERE m.mirror_of_task_id = tasks.id AND public.can_view_project(auth.uid(), m.project_id)
  )
);
