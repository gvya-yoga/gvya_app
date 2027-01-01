import {
  BookingStatus,
  ClassSessionStatus,
  UserRole,
  UserStatus,
  WeekStartDay,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';
import { DomainErrorCode } from '../src/common/errors/domain-exception';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../src/modules/academy-config/academy-config.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { MembershipsService } from '../src/modules/memberships/memberships.service';

const customer: AuthenticatedUser = {
  id: '00000000-0000-0000-0000-000000000001',
  externalAuthId: 'fb-cust-1',
  email: 'cust@gvya.example',
  fullName: 'Customer One',
  role: UserRole.CUSTOMER,
  status: UserStatus.ACTIVE,
};

const futureStart = new Date(Date.now() + 2 * 86_400_000);
const futureEnd = new Date(futureStart.getTime() + 3_600_000);

function makeServiceHarness(overrides?: {
  weeklyCount?: number;
  sessionActiveCount?: number;
  capacity?: number;
  sessionStatus?: ClassSessionStatus;
  existingBooking?: { id: string } | null;
  existingIdempotency?: { requestHash: string; responseBodyJson: Record<string, unknown> } | null;
}) {
  const tx = {
    idempotencyKey: {
      findUnique: jest.fn().mockResolvedValue(overrides?.existingIdempotency ?? null),
      create: jest.fn().mockResolvedValue({}),
    },
    classSession: {
      findUnique: jest.fn().mockResolvedValue({
        id: '00000000-0000-0000-0000-0000000000aa',
        startsAtUtc: futureStart,
      }),
    },
    $executeRaw: jest.fn().mockResolvedValue(0),
    $queryRaw: jest
      .fn()
      // SELECT class_sessions FOR UPDATE
      .mockResolvedValueOnce([
        {
          id: '00000000-0000-0000-0000-0000000000aa',
          starts_at_utc: futureStart,
          ends_at_utc: futureEnd,
          capacity: overrides?.capacity ?? 10,
          status: overrides?.sessionStatus ?? ClassSessionStatus.PUBLISHED,
        },
      ]),
    booking: {
      findFirst: jest.fn().mockResolvedValue(overrides?.existingBooking ?? null),
      count: jest
        .fn()
        .mockResolvedValueOnce(overrides?.sessionActiveCount ?? 0)
        .mockResolvedValueOnce(overrides?.weeklyCount ?? 0),
      create: jest.fn().mockResolvedValue({
        id: 'booking-new-1',
        userId: customer.id,
        sessionId: '00000000-0000-0000-0000-0000000000aa',
        userMembershipId: 'mem-1',
        status: BookingStatus.CONFIRMED,
        academyWeekStartUtc: new Date('2026-12-27T18:30:00.000Z'),
        bookedAtUtc: new Date(),
        isCountedTowardWeeklyLimit: true,
      }),
    },
    membershipCreditLedger: {
      create: jest.fn().mockResolvedValue({}),
    },
  };

  const prisma = {
    $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  } as unknown as PrismaService;

  const academyConfig = {
    getConfig: jest.fn().mockResolvedValue({
      id: 'cfg-1',
      timezone: 'Asia/Kolkata',
      weekStartDay: WeekStartDay.MONDAY,
      maxBookingsPerWeek: 3,
      bookingOpenDaysAhead: null,
      bookingCloseMinutesBefore: null,
    }),
  } as unknown as AcademyConfigService;

  const memberships = {
    lockEligibleMembershipForSession: jest.fn().mockResolvedValue({
      id: 'mem-1',
      planId: 'plan-1',
      totalCredits: 12,
      creditBalance: 5,
    }),
  } as unknown as MembershipsService;

  const audit = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;

  return {
    service: new BookingsService(prisma, academyConfig, memberships, audit),
    tx,
    audit,
  };
}

describe('BookingsService (unit invariants)', () => {
  const sessionId = '00000000-0000-0000-0000-0000000000aa';

  it('rejects missing/short Idempotency-Key', async () => {
    const { service } = makeServiceHarness();
    await expect(service.createBooking(customer, sessionId, 'short')).rejects.toMatchObject({
      code: DomainErrorCode.IDEMPOTENCY_KEY_REQUIRED,
    });
  });

  it('returns cached response for matching idempotency key', async () => {
    const cached = { id: 'cached-booking', status: 'CONFIRMED' };
    const hash = createHash('sha256').update(JSON.stringify({ sessionId })).digest('hex');
    const { service, tx } = makeServiceHarness({
      existingIdempotency: { requestHash: hash, responseBodyJson: cached },
    });
    const res = await service.createBooking(customer, sessionId, 'idem-key-123456');
    expect(res).toEqual(cached);
    expect(tx.booking.create).not.toHaveBeenCalled();
  });

  it('throws IDEMPOTENCY_CONFLICT when same key is reused with different sessionId', async () => {
    const { service } = makeServiceHarness({
      existingIdempotency: { requestHash: 'different-hash', responseBodyJson: {} },
    });
    await expect(
      service.createBooking(customer, sessionId, 'idem-key-123456'),
    ).rejects.toMatchObject({
      code: DomainErrorCode.IDEMPOTENCY_CONFLICT,
    });
  });

  it('rejects booking when customer already reached 3 sessions in academy week', async () => {
    const { service } = makeServiceHarness({ weeklyCount: 3 });
    await expect(
      service.createBooking(customer, sessionId, 'idem-key-weekly-4'),
    ).rejects.toMatchObject({
      code: DomainErrorCode.BOOKING_WEEKLY_LIMIT_REACHED,
    });
  });

  it('rejects booking when session is at full capacity', async () => {
    const { service } = makeServiceHarness({ capacity: 10, sessionActiveCount: 10 });
    await expect(
      service.createBooking(customer, sessionId, 'idem-key-cap-full'),
    ).rejects.toMatchObject({
      code: DomainErrorCode.SESSION_CAPACITY_FULL,
    });
  });

  it('rejects duplicate active booking for same user and session', async () => {
    const { service } = makeServiceHarness({ existingBooking: { id: 'b-existing' } });
    await expect(
      service.createBooking(customer, sessionId, 'idem-key-dup-check'),
    ).rejects.toMatchObject({
      code: DomainErrorCode.BOOKING_DUPLICATE,
    });
  });

  it('creates booking, debits credit ledger, stores idempotency key, and audits', async () => {
    const { service, tx, audit } = makeServiceHarness();
    const res = await service.createBooking(customer, sessionId, 'idem-key-success-1', 'req-1');
    expect(res).toMatchObject({ status: BookingStatus.CONFIRMED });
    expect(tx.membershipCreditLedger.create).toHaveBeenCalledTimes(1);
    expect(tx.idempotencyKey.create).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BOOKING_CREATED' }),
      tx,
    );
  });
});
