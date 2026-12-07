-- overtime_requests already gained start_time (20261129130000, for the
-- employee submission-window rule), but the matching End Time the employee
-- types in the same Start/End time form was never actually saved — the
-- client only persisted start_time. Admin's Pending Approvals had no way to
-- show either one, or when the request was actually submitted.
ALTER TABLE public.overtime_requests ADD COLUMN IF NOT EXISTS end_time time;
