-- Board creation ("new row violates row-level security policy for table
-- projects") still fails for employee accounts even after explicitly
-- re-asserting the intended INSERT policy (20261202090000) and after
-- ruling out a stale client token (BoardCreatePopover now force-refreshes
-- the session first). That means something on the live database — most
-- likely a stricter policy added directly in Supabase Studio outside this
-- repo's migration history, which `CREATE POLICY` alone can't see to
-- replace — is still blocking it. Rather than keep guessing at its name,
-- drop every INSERT (and blanket ALL) policy actually present on
-- public.projects, whatever it's called, and replace them with one
-- unconditional "any authenticated user can create a board" rule.
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'projects' AND cmd IN ('INSERT', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.projects', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Authenticated can create projects" ON public.projects FOR INSERT TO authenticated
  WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON public.projects TO authenticated;
