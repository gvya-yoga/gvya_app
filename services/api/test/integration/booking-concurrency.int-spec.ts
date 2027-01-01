import { ConfigService } from '@nestjs/config';
import {
  ClassSessionStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
  WeekStartDay,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { StructuredLogger } from '../../src/common/logger/structured-logger.service';
import type { AppEnv } from '../../src/config/env.schema';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import { RedisService } from '../../src/infrastructure/redis/redis.service';
import { AcademyConfigService } from '../../src/modules/academy-config/academy-config.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { BookingsService } from '../../src/modules/bookings/bookings.service';
import { MembershipsService } from '../../src/modules/memberships/memberships.service';

// Load local .env if DATABASE_URL is not already exported in the shell
if (!process.env.DATABASE_URL) {
  for (const candidate of [
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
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

/**
 * REAL PostgreSQL + Redis integration & concurrency test suite.
 * Requires DATABASE_URL and REDIS_HOST/REDIS_PORT pointing to isolated test services
 * with Prisma migrations applied (`prisma migrate deploy`).
 *
 * Run via: npm run api:test:int
 */
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
const describeIfDb = hasDatabaseUrl ? describe : describe.skip;

describeIfDb('Booking Foundation — Real PostgreSQL & Redis Concurrency', () => {
  let prisma: PrismaService;
  let redis: RedisService;
  let bookings: BookingsService;
  let logger: StructuredLogger;

  beforeAll(async () => {
    logger = new StructuredLogger();
    prisma = new PrismaService(logger);
    await prisma.$connect();

    const configService = {
      get: (key: keyof AppEnv) => {
        const defaults: Partial<Record<keyof AppEnv, unknown>> = {
          ACADEMY_TIMEZONE: 'Asia/Kolkata',
          ACADEMY_WEEK_START_DAY: 'MONDAY',
          REDIS_HOST: process.env.REDIS_HOST ?? 'localhost',
          REDIS_PORT: Number(process.env.REDIS_PORT ?? 6379),
          REDIS_PASSWORD: process.env.REDIS_PASSWORD ?? '',
          REDIS_URL: process.env.REDIS_URL,
        };
        return defaults[key];
      },
    } as unknown as ConfigService<AppEnv, true>;

    redis = new RedisService(configService, logger);
    const audit = new AuditService(prisma);
    const academyConfig = new AcademyConfigService(prisma, configService, audit);
    const memberships = new MembershipsService(prisma, audit);
    bookings = new BookingsService(prisma, academyConfig, memberships, audit);

    await prisma.academyConfig.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: { timezone: 'Asia/Kolkata', weekStartDay: WeekStartDay.MONDAY, maxBookingsPerWeek: 3 },
      create: {
        singletonKey: 'DEFAULT',
        timezone: 'Asia/Kolkata',
        weekStartDay: WeekStartDay.MONDAY,
        maxBookingsPerWeek: 3,
      },
    });
  });

  afterAll(async () => {
    await redis.onModuleDestroy();
    await prisma.$disconnect();
  });

  async function seedFixture() {
    const instructor = await prisma.user.create({
      data: {
        externalAuthId: `int-inst-${randomUUID()}`,
        fullName: 'Integration Instructor',
        role: UserRole.INSTRUCTOR,
        status: UserStatus.ACTIVE,
      },
    });

    const plan = await prisma.membershipPlan.create({
      data: {
        code: `INT_PLAN_${randomUUID().slice(0, 8)}`,
        name: 'Integration Unlimited',
        durationDays: 30,
        totalCredits: null,
        priceMinor: 100000,
        currency: 'INR',
      },
    });

    const template = await prisma.classTemplate.create({
      data: {
        title: 'Integration Hatha',
        defaultDurationMinutes: 60,
        defaultCapacity: 10,
      },
    });

    return { instructor, plan, template };
  }

  async function seedCustomerWithMembership(planId: string) {
    const user = await prisma.user.create({
      data: {
        externalAuthId: `int-cust-${randomUUID()}`,
        fullName: 'Integration Customer',
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
      },
    });

    await prisma.userMembership.create({
      data: {
        userId: user.id,
        planId,
        status: MembershipStatus.ACTIVE,
        validFromUtc: new Date(Date.now() - 86_400_000),
        validToUtc: new Date(Date.now() + 30 * 86_400_000),
      },
    });

    return {
      id: user.id,
      externalAuthId: user.externalAuthId,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
    };
  }

  it('connects to real Redis', async () => {
    await expect(redis.ping()).resolves.toBe(true);
  });

  it('enforces max 3 bookings per academy week under 6 parallel requests', async () => {
    const { instructor, plan, template } = await seedFixture();
    const customer = await seedCustomerWithMembership(plan.id);

    // 6 distinct sessions inside the same future academy week
    const base = Date.now() + 14 * 86_400_000;
    const baseMonday = new Date(base);
    baseMonday.setUTCHours(10, 0, 0, 0);

    const sessions = await Promise.all(
      Array.from({ length: 6 }, (_, i) => {
        const start = new Date(baseMonday.getTime() + i * 3_600_000);
        const end = new Date(start.getTime() + 3_000_000);
        return prisma.classSession.create({
          data: {
            templateId: template.id,
            instructorId: instructor.id,
            startsAtUtc: start,
            endsAtUtc: end,
            capacity: 10,
            status: ClassSessionStatus.PUBLISHED,
          },
        });
      }),
    );

    const results = await Promise.allSettled(
      sessions.map((s) =>
        bookings.createBooking(customer, s.id, `race-week-${randomUUID()}`),
      ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(3);
    expect(failed).toHaveLength(3);
  });

  it('enforces session capacity under 8 parallel bookings for 2 seats', async () => {
    const { instructor, plan, template } = await seedFixture();
    const customers = await Promise.all(
      Array.from({ length: 8 }, () => seedCustomerWithMembership(plan.id)),
    );

    const start = new Date(Date.now() + 21 * 86_400_000);
    const end = new Date(start.getTime() + 3_600_000);
    const session = await prisma.classSession.create({
      data: {
        templateId: template.id,
        instructorId: instructor.id,
        startsAtUtc: start,
        endsAtUtc: end,
        capacity: 2,
        status: ClassSessionStatus.PUBLISHED,
      },
    });

    const results = await Promise.allSettled(
      customers.map((c) =>
        bookings.createBooking(c, session.id, `race-cap-${randomUUID()}`),
      ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(2);
    expect(failed).toHaveLength(6);
  });

  it('prevents duplicate active bookings under parallel distinct idempotency keys', async () => {
    const { instructor, plan, template } = await seedFixture();
    const customer = await seedCustomerWithMembership(plan.id);

    const start = new Date(Date.now() + 28 * 86_400_000);
    const end = new Date(start.getTime() + 3_600_000);
    const session = await prisma.classSession.create({
      data: {
        templateId: template.id,
        instructorId: instructor.id,
        startsAtUtc: start,
        endsAtUtc: end,
        capacity: 10,
        status: ClassSessionStatus.PUBLISHED,
      },
    });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        bookings.createBooking(customer, session.id, `race-dup-${randomUUID()}`),
      ),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    expect(succeeded).toHaveLength(1);
  });
});
