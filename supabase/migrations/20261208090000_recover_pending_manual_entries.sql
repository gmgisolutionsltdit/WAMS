-- #376 (merged 2026-11-30T11:04:20Z, reverted by #397) made admin manual
-- time entries sit in Pending Approvals instead of applying immediately.
-- Nobody noticed they needed approving, so every admin manual entry
-- submitted during that window never got its own attendance_logs row and
-- vanished from the employee's own Attendance History. Bulk-approve
-- whatever is still stuck pending from that window now, through the
-- existing apply_manual_time_request trigger (same path a normal approval
-- takes), so the matching attendance_logs row gets created correctly for
-- every affected employee, not just one.
UPDATE public.manual_time_requests
SET status = 'approved'
WHERE status = 'pending'
  AND created_at >= '2026-11-30T11:00:00Z';
