import { PrismaClient, WeekStartDay } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';

if (!process.env.DATABASE_URL) {
  for (const candidate of [
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../../.env'),
  ]) {
    if (fs.existsSync(candidate)) {
      for (const line of fs.readFileSync(candidate, 'utf8').split(/\r?\n/)) {
        const match = line.match(/^\s*([^#][^=]+)=(.*)$/);
        if (match) {
          const key = match[1].trim();
          if (!process.env[key]) {
            process.env[key] = match[2].trim();
          }
        }
      }
      break;
    }
  }
}

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const timezone = process.env.ACADEMY_TIMEZONE || 'Asia/Kolkata';
  const weekStartRaw = (process.env.ACADEMY_WEEK_START_DAY || 'MONDAY').toUpperCase();
  const weekStartDay = Object.values(WeekStartDay).includes(weekStartRaw as WeekStartDay)
    ? (weekStartRaw as WeekStartDay)
    : WeekStartDay.MONDAY;

  // Idempotent seed for AcademyConfig ONLY.
  // Do not seed fake production users, payments, or unconfirmed business policies.
  await prisma.academyConfig.upsert({
    where: { singletonKey: 'DEFAULT' },
    update: {},
    create: {
      singletonKey: 'DEFAULT',
      academyName: 'Guinness Vijay Yoga Academy',
      timezone,
      weekStartDay,
      maxBookingsPerWeek: 3,
      bookingOpenDaysAhead: null, // TBD-06
      bookingCloseMinutesBefore: null, // TBD-06
      cancelFreeCutoffMinutes: null, // TBD-04
      jitsiJoinOpenMinutesBefore: null, // TBD-08
      jitsiJoinCloseMinutesAfter: null, // TBD-08
    },
  });

  console.log(`Seeded AcademyConfig (timezone=${timezone}, weekStartDay=${weekStartDay}).`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
