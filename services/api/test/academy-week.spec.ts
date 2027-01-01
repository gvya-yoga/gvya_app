import { WeekStartDay } from '@prisma/client';
import { getAcademyWeekBoundsUtc, isValidIanaTimezone } from '../src/common/utils/academy-week.util';

describe('academy-week utility', () => {
  it('validates IANA timezones accurately', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('UTC')).toBe(true);
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('Not/A_Zone')).toBe(false);
    expect(isValidIanaTimezone('')).toBe(false);
  });

  it('separates Sunday 23:30 IST and Monday 00:30 IST into different MONDAY-start weeks', () => {
    // 2026-12-27 23:30 IST = 2026-12-27T18:00:00Z
    const sundayNightIst = new Date('2026-12-27T18:00:00.000Z');
    // 2026-12-28 00:30 IST = 2026-12-27T19:00:00Z (same UTC date!)
    const mondayMorningIst = new Date('2026-12-27T19:00:00.000Z');

    const w1 = getAcademyWeekBoundsUtc(sundayNightIst, 'Asia/Kolkata', WeekStartDay.MONDAY);
    const w2 = getAcademyWeekBoundsUtc(mondayMorningIst, 'Asia/Kolkata', WeekStartDay.MONDAY);

    // Week 1 started Mon 2026-12-21 00:00 IST = 2026-12-20T18:30:00Z
    expect(w1.weekStartUtc.toISOString()).toBe('2026-12-20T18:30:00.000Z');
    expect(w1.weekEndUtc.toISOString()).toBe('2026-12-27T18:30:00.000Z');

    // Week 2 started Mon 2026-12-28 00:00 IST = 2026-12-27T18:30:00Z
    expect(w2.weekStartUtc.toISOString()).toBe('2026-12-27T18:30:00.000Z');
    expect(w2.weekEndUtc.toISOString()).toBe('2027-01-03T18:30:00.000Z');
    expect(w1.weekStartUtc.getTime()).not.toBe(w2.weekStartUtc.getTime());
  });

  it('handles SUNDAY-start weeks', () => {
    const sundayMorningIst = new Date('2026-12-27T04:00:00.000Z'); // 09:30 IST Sunday
    const bounds = getAcademyWeekBoundsUtc(sundayMorningIst, 'Asia/Kolkata', WeekStartDay.SUNDAY);
    expect(bounds.weekStartUtc.toISOString()).toBe('2026-12-26T18:30:00.000Z');
  });

  it('handles DST transitions safely for America/New_York', () => {
    // DST ends in US on Sunday 2026-11-01 (Monday week spans 7 local days = 169h? No, week of Oct 26..Nov 2 spans fall-back!)
    const duringFallBackWeek = new Date('2026-10-28T15:00:00.000Z');
    const bounds = getAcademyWeekBoundsUtc(
      duringFallBackWeek,
      'America/New_York',
      WeekStartDay.MONDAY,
    );
    const hours = (bounds.weekEndUtc.getTime() - bounds.weekStartUtc.getTime()) / 3_600_000;
    expect(hours).toBe(169);
  });

  it('throws on invalid timezone', () => {
    expect(() =>
      getAcademyWeekBoundsUtc(new Date(), 'Mars/Olympus', WeekStartDay.MONDAY),
    ).toThrow(/Invalid IANA timezone/);
  });
});
