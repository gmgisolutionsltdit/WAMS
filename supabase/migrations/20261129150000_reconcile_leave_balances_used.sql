-- leave_balances.used is a plain running total debited by application code
-- (Approvals.tsx's applyLeaveBalance) rather than derived from
-- leave_requests, so any bug or data cleanup along the way (deleted
-- approved requests before 20261114130000's revert-on-delete trigger
-- existed, a manual fix, etc.) can leave it permanently out of sync with
-- reality — exactly what surfaced as an employee's Leave Management card
-- showing leave "used" with no matching row in their own request history.
--
-- Reconcile every existing leave_balances row directly from the current,
-- authoritative set of approved leave_requests, rather than trying to
-- trace back what specifically went wrong — the one-time
-- 20261114130000 fix explicitly skipped a backfill because no reliable
-- signal survives a delete to find past over-counts; recomputing from
-- today's real approved requests sidesteps that entirely.
UPDATE public.leave_balances b
SET used = COALESCE(r.total, 0)
FROM (
  SELECT
    user_id,
    leave_type_id,
    EXTRACT(YEAR FROM start_date)::int AS year,
    SUM(total_days) AS total
  FROM public.leave_requests
  WHERE status = 'approved'
  GROUP BY user_id, leave_type_id, EXTRACT(YEAR FROM start_date)::int
) r
WHERE r.user_id = b.user_id AND r.leave_type_id = b.leave_type_id AND r.year = b.year;

-- A balance row with no approved requests at all for its year (the join
-- above never matches it) still needs resetting to 0 — it's exactly the
-- "used shows a number but history has nothing" case.
UPDATE public.leave_balances b
SET used = 0
WHERE used <> 0
  AND NOT EXISTS (
    SELECT 1 FROM public.leave_requests r
    WHERE r.user_id = b.user_id
      AND r.leave_type_id = b.leave_type_id
      AND r.status = 'approved'
      AND EXTRACT(YEAR FROM r.start_date)::int = b.year
  );
