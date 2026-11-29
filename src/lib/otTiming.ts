/**
 * Client-side mirror of the DB's role-based overtime submission window
 * (enforce_overtime_submission_window, 20261129130000_overtime_role_based_submission_window.sql)
 * — gives an immediate, specific error instead of waiting on the DB
 * trigger's generic exception. The DB trigger is still the source of
 * truth; this only needs to agree closely enough to catch the common case
 * before a round trip.
 *
 *   - employee: must submit at least this many hours before the overtime
 *     itself starts (forward planning, not after the fact).
 *   - manager: may submit up to this many *working* days after the
 *     overtime date (their own weekend/holidays don't count against it).
 *   - admin: always allowed (checked by the caller via role, not here).
 */
import { classifyDay, weekendDaysFor, type WorkSchedule } from "./workSchedule";

export const OT_EMPLOYEE_MIN_HOURS_BEFORE = 3;
export const OT_MANAGER_MAX_WORKING_DAYS_AFTER = 2;

/** True once `dateISO`+`startTime` (HH:mm) is at least 3 hours in the future. */
export function isOtRequestTimelyForEmployee(
  dateISO: string,
  startTime: string,
  now: Date = new Date(),
): boolean {
  if (!dateISO || !startTime) return false;
  const [h, m] = startTime.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false;
  const start = new Date(`${dateISO}T00:00:00`);
  start.setHours(h, m, 0, 0);
  return start.getTime() - now.getTime() >= OT_EMPLOYEE_MIN_HOURS_BEFORE * 60 * 60 * 1000;
}

/** Count of working days strictly after `fromISO` and up to/including `toISO`. */
export function workingDaysBetween(
  fromISO: string,
  toISO: string,
  holidays: Map<string, string>,
  schedule?: WorkSchedule | null,
): number {
  const weekendDays = weekendDaysFor(schedule);
  let count = 0;
  const cur = new Date(`${fromISO}T00:00:00`);
  cur.setDate(cur.getDate() + 1);
  const to = new Date(`${toISO}T00:00:00`);
  while (cur <= to) {
    const iso = cur.toISOString().slice(0, 10);
    if (!classifyDay(iso, holidays, weekendDays).nonWorking) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

/** True when a manager's request for `dateISO` is still within the 2-working-day window. */
export function isOtRequestTimelyForManager(
  dateISO: string,
  holidays: Map<string, string>,
  schedule: WorkSchedule | null | undefined,
  now: Date = new Date(),
): boolean {
  const todayISO = now.toISOString().slice(0, 10);
  if (dateISO >= todayISO) return true;
  return workingDaysBetween(dateISO, todayISO, holidays, schedule) <= OT_MANAGER_MAX_WORKING_DAYS_AFTER;
}
