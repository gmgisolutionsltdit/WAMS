-- Overtime submission timing used to be one flat rule for everyone: the
-- same 48-hour ("up to 2 calendar days back") retro lock as attendance and
-- leave. Replaced with two role-based rules, specific to overtime requests:
--   - employee: must submit at least 3 hours before the overtime itself
--     starts (forward planning, not after the fact) — needs a start time,
--     so overtime_requests gains a start_time column the client now fills
--     in whenever it's in Start/End time mode.
--   - manager: may submit up to 2 *working* days after the overtime date
--     (holidays/weekends for that manager's own wing/schedule don't count
--     against the window, unlike the old flat calendar-day rule).
--   - admin: unchanged — always bypasses, same as before.
-- All times are judged in Asia/Dhaka wall-clock terms, same convention as
-- the office-time-change and attendance-date fixes elsewhere in this repo.

ALTER TABLE public.overtime_requests ADD COLUMN IF NOT EXISTS start_time time;

-- Was `_date` a day `_user_id` was expected to work: not their own
-- schedule's weekend, and not a holiday for their wing (NULL/empty
-- wing_names means a holiday applies to every wing).
CREATE OR REPLACE FUNCTION public.is_working_day(_user_id uuid, _date date)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _user_id
        AND EXTRACT(DOW FROM _date)::int = ANY (COALESCE(p.working_days, ARRAY[0, 1, 2, 3, 4]))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.holidays h
      WHERE h.holiday_date = _date
        AND (
          h.wing_names IS NULL OR array_length(h.wing_names, 1) IS NULL
          OR h.wing_names && ARRAY[(SELECT p.company_wing::text FROM public.profiles p WHERE p.id = _user_id)]
        )
    );
$$;

-- Count of `_user_id`'s working days strictly after `_from` and up to and
-- including `_to`.
CREATE OR REPLACE FUNCTION public.working_days_between(_user_id uuid, _from date, _to date)
RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := _from + 1;
  n int := 0;
BEGIN
  WHILE d <= _to LOOP
    IF public.is_working_day(_user_id, d) THEN
      n := n + 1;
    END IF;
    d := d + 1;
  END LOOP;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_overtime_submission_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
BEGIN
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  IF public.has_role(auth.uid(), 'manager'::public.app_role) THEN
    IF NEW.date < _today AND public.working_days_between(NEW.user_id, NEW.date, _today) > 2 THEN
      RAISE EXCEPTION 'Overtime requests must be submitted within 2 working days.';
    END IF;
    RETURN NEW;
  END IF;

  -- Plain employee: forward-planned only, at least 3 hours ahead of the
  -- overtime's own start time.
  IF NEW.start_time IS NULL THEN
    RAISE EXCEPTION 'Overtime requests need a start time, submitted at least 3 hours before overtime begins.';
  END IF;
  IF ((NEW.date::timestamp + NEW.start_time) AT TIME ZONE 'Asia/Dhaka') - now() < interval '3 hours' THEN
    RAISE EXCEPTION 'Overtime requests must be submitted at least 3 hours before overtime begins.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_48h_window_overtime ON public.overtime_requests;
DROP TRIGGER IF EXISTS trg_overtime_submission_window ON public.overtime_requests;
CREATE TRIGGER trg_overtime_submission_window
  BEFORE INSERT ON public.overtime_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_overtime_submission_window();
