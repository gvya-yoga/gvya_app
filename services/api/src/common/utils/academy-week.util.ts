import { WeekStartDay } from '@prisma/client';
import { DateTime } from 'luxon';

const LUXON_WEEKDAY: Record<WeekStartDay, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
};

export interface AcademyWeekBounds {
  weekStartUtc: Date;
  weekEndUtc: Date;
  timezone: string;
  weekStartDay: WeekStartDay;
}

/**
 * Validates that a string is a recognized IANA timezone identifier.
 */
export function isValidIanaTimezone(timezone: string): boolean {
  if (!timezone || timezone.trim().length === 0) return false;
  return DateTime.now().setZone(timezone).isValid;
}

/**
 * Computes the half-open academy week interval [weekStartUtc, weekEndUtc) in UTC
 * for a given UTC instant using the academy's configured IANA timezone and week start day.
 *
 * DST-safe via Luxon IANA zone arithmetic.
 */
export function getAcademyWeekBoundsUtc(
  instantUtc: Date,
  timezone: string,
  weekStartDay: WeekStartDay,
): AcademyWeekBounds {
  if (!isValidIanaTimezone(timezone)) {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }

  const local = DateTime.fromJSDate(instantUtc, { zone: 'utc' }).setZone(timezone);
  const startOfDayLocal = local.startOf('day');
  const targetWeekday = LUXON_WEEKDAY[weekStartDay];
  const diffDays = (startOfDayLocal.weekday - targetWeekday + 7) % 7;

  const weekStartLocal = startOfDayLocal.minus({ days: diffDays }).startOf('day');
  const weekEndLocal = weekStartLocal.plus({ days: 7 }).startOf('day');

  return {
    weekStartUtc: weekStartLocal.toUTC().toJSDate(),
    weekEndUtc: weekEndLocal.toUTC().toJSDate(),
    timezone,
    weekStartDay,
  };
}
