-- The "Owners update projects" policy (previous migration) lets a member
-- promoted to the project_members "owner" role update the whole projects
-- row, not just visibility — the UI only ever calls changeVisibility, but
-- nothing in RLS stopped a direct API/REST call from that same member
-- reassigning owner_id to themselves (or anyone), handing them the real,
-- un-revocable ownership the Share dialog was never meant to grant.
-- A trigger is simpler and more robust here than reshaping the RLS policy
-- (RLS's WITH CHECK only sees the new row, not the old one, so comparing
-- old vs. new owner_id needs OLD/NEW, which only a trigger has).
CREATE OR REPLACE FUNCTION public.prevent_member_owner_reassign()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF NOT (auth.uid() = OLD.owner_id OR public.has_role(auth.uid(), 'admin')) THEN
      RAISE EXCEPTION 'Only the current project owner or an admin can transfer ownership';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_member_owner_reassign ON public.projects;
CREATE TRIGGER trg_prevent_member_owner_reassign
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.prevent_member_owner_reassign();
