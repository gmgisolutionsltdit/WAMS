-- Leave Defaults on an employee's profile edits the org-wide annual_quota on
-- leave_types (every employee, same leave type). Admin also wants a way to
-- give one specific employee a different quota without changing everyone
-- else's — e.g. a senior employee gets 15 Casual Leave days while the
-- default stays 10. A per-employee override row, read only when present.

CREATE TABLE IF NOT EXISTS public.employee_leave_quotas (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  annual_quota NUMERIC NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, leave_type_id)
);
ALTER TABLE public.employee_leave_quotas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own or admin leave quota overrides" ON public.employee_leave_quotas;
CREATE POLICY "View own or admin leave quota overrides" ON public.employee_leave_quotas FOR SELECT TO authenticated USING (
  user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Admin manage leave quota overrides" ON public.employee_leave_quotas;
CREATE POLICY "Admin manage leave quota overrides" ON public.employee_leave_quotas FOR ALL TO authenticated USING (
  public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.has_role(auth.uid(), 'admin')
);

ALTER TABLE public.employee_leave_quotas REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='employee_leave_quotas'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.employee_leave_quotas';
  END IF;
END$$;
