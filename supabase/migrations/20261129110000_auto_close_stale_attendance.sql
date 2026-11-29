-- If someone clocks in and never clocks out (forgets, loses connectivity,
-- the tab crashes, etc.), the session would otherwise stay "open"
-- indefinitely, which also blocks that person from clocking in again the
-- next day (handleClockIn refuses while an open session exists). Auto-close
-- any attendance_logs row left open for 10+ hours: clock_out is set to
-- exactly clock_in + 10 hours, total_hours = 10, and overtime_hours = 0 —
-- a forgotten clock-out is never treated as a verified extra-work claim,
-- so it can't silently inflate OT/salary the way the normal
-- computeDailyTotals formula (which needs that day's schedule/holiday
-- context) might. Any open break is cleared the same way a manual Close
-- already clears one; accumulated break_minutes is left untouched.
CREATE OR REPLACE FUNCTION public.auto_close_stale_attendance()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.attendance_logs
  SET
    clock_out = clock_in + interval '10 hours',
    total_hours = 10,
    overtime_hours = 0,
    break_start = NULL,
    break_end = NULL
  WHERE clock_in IS NOT NULL
    AND clock_out IS NULL
    AND clock_in < now() - interval '10 hours';
$$;

GRANT EXECUTE ON FUNCTION public.auto_close_stale_attendance() TO authenticated;

-- Try to enable pg_cron so stale sessions close themselves even if nobody
-- opens the app. Same best-effort pattern as the Trash Bin purge job —
-- never let this fail the whole deploy.
DO $$
BEGIN
  EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron';
EXCEPTION WHEN insufficient_privilege OR feature_not_supported THEN
  RAISE NOTICE 'pg_cron could not be enabled from this migration — enable it from the Supabase dashboard so stale attendance sessions auto-close on schedule.';
END $$;

-- Check every 15 minutes. Re-running this migration must not create a
-- second schedule for the same job name.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'auto-close-stale-attendance';
    PERFORM cron.schedule('auto-close-stale-attendance', '*/15 * * * *', 'SELECT public.auto_close_stale_attendance();');
  END IF;
END $$;
