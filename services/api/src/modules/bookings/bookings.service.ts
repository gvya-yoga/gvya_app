import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AttendanceSource,
  AttendanceStatus,
  BookingStatus,
  ClassSessionStatus,
  CreditLedgerReason,
  Prisma,
  UserRole,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { getAcademyWeekBoundsUtc } from '../../common/utils/academy-week.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../academy-config/academy-config.service';
import { AuditService } from '../audit/audit.service';
import { MembershipsService } from '../memberships/memberships.service';
import {
  ListAdminAttendanceQueryDto,
  ListAdminBookingsQueryDto,
  RecordAttendanceDto,
} from './bookings.dto';

const IDEMPOTENCY_SCOPE_BOOKING = 'BOOKING_CREATE';
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academyConfig: AcademyConfigService,
    private readonly memberships: MembershipsService,
    private readonly audit: AuditService,
  ) {}

  async getMyBookings(userId: string) {
    return this.prisma.booking.findMany({
      where: { userId },
      include: {
        session: {
          include: {
            template: { select: { title: true, category: true, level: true } },
            instructor: { select: { id: true, fullName: true } },
          },
        },
        attendance: { select: { status: true, markedAtUtc: true } },
      },
      orderBy: { bookedAtUtc: 'desc' },
    });
  }

  async getMyWeeklySummary(userId: string, referenceInstantUtc = new Date()) {
    const config = await this.academyConfig.getConfig();
    const bounds = getAcademyWeekBoundsUtc(
      referenceInstantUtc,
      config.timezone,
      config.weekStartDay,
    );

    const used = await this.prisma.booking.count({
      where: {
        userId,
        isCountedTowardWeeklyLimit: true,
        academyWeekStartUtc: {
          gte: bounds.weekStartUtc,
          lt: bounds.weekEndUtc,
        },
      },
    });

    return {
      timezone: bounds.timezone,
      weekStartDay: bounds.weekStartDay,
      weekStartUtc: bounds.weekStartUtc.toISOString(),
      weekEndUtc: bounds.weekEndUtc.toISOString(),
      limit: config.maxBookingsPerWeek,
      used,
      remaining: Math.max(0, config.maxBookingsPerWeek - used),
    };
  }

  /**
   * Authoritative, transactional booking creation enforced by PostgreSQL:
   *  1. Idempotency check (`UNIQUE (scope, key, user_id)` + SHA-256 requestHash)
   *  2. Canonical lock order (deadlock-free):
   *       a) pg_advisory_xact_lock(hashtextextended(userId:weekStartUtc, 0))
   *       b) SELECT ... FROM class_sessions WHERE id = $1 FOR UPDATE
   *       c) SELECT ... FROM user_memberships ... FOR UPDATE OF um
   *  3. Duplicate booking prevention (explicit check + partial unique index backup)
   *  4. Capacity enforcement (COUNT active < session.capacity)
   *  5. Weekly quota enforcement (COUNT counted in [weekStartUtc, weekEndUtc) < maxBookingsPerWeek)
   *  6. Atomic credit ledger debit (when plan has finite totalCredits)
   *  7. Immutable audit event
   */
  async createBooking(
    user: AuthenticatedUser,
    sessionId: string,
    idempotencyKey: string,
    requestId?: string,
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new DomainException(
        DomainErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        'A valid Idempotency-Key header (min 8 characters) is required.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const normalizedKey = idempotencyKey.trim();
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ sessionId }))
      .digest('hex');

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // 1. Check idempotency key first
          const existingKey = await tx.idempotencyKey.findUnique({
            where: {
              scope_key_userId: {
                scope: IDEMPOTENCY_SCOPE_BOOKING,
                key: normalizedKey,
                userId: user.id,
              },
            },
          });
          if (existingKey) {
            if (existingKey.requestHash !== requestHash) {
              throw new DomainException(
                DomainErrorCode.IDEMPOTENCY_CONFLICT,
                'Idempotency-Key was already used with a different booking payload.',
                HttpStatus.CONFLICT,
              );
            }
            return existingKey.responseBodyJson as Record<string, unknown>;
          }

          // 2. Load academy config & session start timestamp to compute academy week key
          const config = await this.academyConfig.getConfig(tx);
          const sessionPreview = await tx.classSession.findUnique({
            where: { id: sessionId },
            select: { id: true, startsAtUtc: true },
          });
          if (!sessionPreview) {
            throw new DomainException(
              DomainErrorCode.RESOURCE_NOT_FOUND,
              'Class session not found.',
              HttpStatus.NOT_FOUND,
            );
          }

          const weekBounds = getAcademyWeekBoundsUtc(
            sessionPreview.startsAtUtc,
            config.timezone,
            config.weekStartDay,
          );

          // 3a. Lock 1: per-(user, academyWeek) transaction-scoped advisory lock
          const lockKey = `${user.id}:${weekBounds.weekStartUtc.toISOString()}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

          // 3b. Lock 2: lock class_sessions row FOR UPDATE
          const sessionRows = await tx.$queryRaw<
            Array<{
              id: string;
              starts_at_utc: Date;
              ends_at_utc: Date;
              capacity: number;
              status: ClassSessionStatus;
            }>
          >`
            SELECT id, starts_at_utc, ends_at_utc, capacity, status
            FROM class_sessions
            WHERE id = ${sessionId}::uuid
            FOR UPDATE
          `;
          const session = sessionRows[0];
          if (!session) {
            throw new DomainException(
              DomainErrorCode.RESOURCE_NOT_FOUND,
              'Class session not found.',
              HttpStatus.NOT_FOUND,
            );
          }

          const now = new Date();
          if (session.status !== ClassSessionStatus.PUBLISHED) {
            throw new DomainException(
              DomainErrorCode.SESSION_NOT_BOOKABLE,
              'This class session is not open for booking.',
              HttpStatus.UNPROCESSABLE_ENTITY,
            );
          }
          if (session.starts_at_utc <= now) {
            throw new DomainException(
              DomainErrorCode.SESSION_NOT_BOOKABLE,
              'This class session has already started or ended.',
              HttpStatus.UNPROCESSABLE_ENTITY,
            );
          }

          // Optional TBD-06 booking windows (enforced only when configured in AcademyConfig)
          if (config.bookingOpenDaysAhead !== null) {
            const latestAllowed = new Date(
              now.getTime() + config.bookingOpenDaysAhead * 86_400_000,
            );
            if (session.starts_at_utc > latestAllowed) {
              throw new DomainException(
                DomainErrorCode.SESSION_NOT_BOOKABLE,
                'This class session is not yet open for booking.',
                HttpStatus.UNPROCESSABLE_ENTITY,
              );
            }
          }
          if (config.bookingCloseMinutesBefore !== null) {
            const closeAt = new Date(
              session.starts_at_utc.getTime() - config.bookingCloseMinutesBefore * 60_000,
            );
            if (now >= closeAt) {
              throw new DomainException(
                DomainErrorCode.SESSION_NOT_BOOKABLE,
                'The booking window for this session has closed.',
                HttpStatus.UNPROCESSABLE_ENTITY,
              );
            }
          }

          // 3c. Lock 3: lock eligible active membership FOR UPDATE
          const membership = await this.memberships.lockEligibleMembershipForSession(
            tx,
            user.id,
            session.starts_at_utc,
          );

          // 4. Duplicate active booking check (backed by partial unique index uq_bookings_active_user_session)
          const existingActive = await tx.booking.findFirst({
            where: {
              userId: user.id,
              sessionId: session.id,
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
            },
            select: { id: true },
          });
          if (existingActive) {
            throw new DomainException(
              DomainErrorCode.BOOKING_DUPLICATE,
              'You already have an active booking for this session.',
              HttpStatus.CONFLICT,
            );
          }

          // 5. Capacity enforcement (strictly inside session row lock)
          const activeSessionCount = await tx.booking.count({
            where: {
              sessionId: session.id,
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
            },
          });
          if (activeSessionCount >= session.capacity) {
            throw new DomainException(
              DomainErrorCode.SESSION_CAPACITY_FULL,
              'This class session is at full capacity.',
              HttpStatus.CONFLICT,
              { capacity: session.capacity },
            );
          }

          // 6. Weekly academy limit enforcement (strictly inside user/week advisory lock)
          const weeklyCount = await tx.booking.count({
            where: {
              userId: user.id,
              isCountedTowardWeeklyLimit: true,
              academyWeekStartUtc: {
                gte: weekBounds.weekStartUtc,
                lt: weekBounds.weekEndUtc,
              },
            },
          });
          if (weeklyCount >= config.maxBookingsPerWeek) {
            throw new DomainException(
              DomainErrorCode.BOOKING_WEEKLY_LIMIT_REACHED,
              `Maximum of ${config.maxBookingsPerWeek} sessions per academy week has been reached.`,
              HttpStatus.CONFLICT,
              {
                academyWeekStartUtc: weekBounds.weekStartUtc.toISOString(),
                limit: config.maxBookingsPerWeek,
                currentCount: weeklyCount,
              },
            );
          }

          // 7. Create booking
          const booking = await tx.booking.create({
            data: {
              userId: user.id,
              sessionId: session.id,
              userMembershipId: membership.id,
              status: BookingStatus.CONFIRMED,
              academyWeekStartUtc: weekBounds.weekStartUtc,
              isCountedTowardWeeklyLimit: true,
            },
          });

          // 8. Append credit debit if plan is finite-credit based (TBD-02)
          if (membership.totalCredits !== null) {
            await tx.membershipCreditLedger.create({
              data: {
                userMembershipId: membership.id,
                bookingId: booking.id,
                delta: -1,
                reason: CreditLedgerReason.BOOKING_DEBIT,
                note: 'Class booking debit',
                createdByUserId: user.id,
              },
            });
          }

          const responsePayload = {
            id: booking.id,
            userId: booking.userId,
            sessionId: booking.sessionId,
            userMembershipId: booking.userMembershipId,
            status: booking.status,
            academyWeekStartUtc: booking.academyWeekStartUtc.toISOString(),
            bookedAtUtc: booking.bookedAtUtc.toISOString(),
            isCountedTowardWeeklyLimit: booking.isCountedTowardWeeklyLimit,
          };

          // 9. Save idempotency record
          await tx.idempotencyKey.create({
            data: {
              scope: IDEMPOTENCY_SCOPE_BOOKING,
              key: normalizedKey,
              userId: user.id,
              requestHash,
              responseStatus: HttpStatus.CREATED,
              responseBodyJson: responsePayload,
              expiresAtUtc: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
            },
          });

          await this.audit.record(
            {
              actorUserId: user.id,
              actorRole: user.role,
              action: 'BOOKING_CREATED',
              entityType: 'BOOKING',
              entityId: booking.id,
              metadata: {
                sessionId: session.id,
                academyWeekStartUtc: weekBounds.weekStartUtc.toISOString(),
              },
              requestId: requestId ?? null,
            },
            tx,
          );

          return responsePayload;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          timeout: 10_000,
        },
      );
    } catch (error) {
      if (error instanceof DomainException) {
        throw error;
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainException(
          DomainErrorCode.BOOKING_DUPLICATE,
          'Duplicate booking or idempotency key conflict detected.',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  /**
   * Customer booking cancellation.
   * Preserves TBD-04: does not invent free-cancellation credit refund or weekly-slot release
   * rules until GVYA confirms them.
   */
  async cancelOwnBooking(
    user: AuthenticatedUser,
    bookingId: string,
    reason?: string,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, userId: user.id },
      });
      if (!booking) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Booking not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new DomainException(
          DomainErrorCode.CANCELLATION_NOT_ALLOWED,
          `Cannot cancel a booking in status ${booking.status}.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.CANCELLED_BY_CUSTOMER,
          cancelledAtUtc: new Date(),
          cancelledByUserId: user.id,
          cancellationReason: reason ?? null,
          // TBD-04: weekly-quota release & credit restoration pending academy confirmation.
        },
      });

      await this.audit.record(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'BOOKING_CANCELLED_BY_CUSTOMER',
          entityType: 'BOOKING',
          entityId: booking.id,
          metadata: { reason: reason ?? null },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async cancelBookingAsAdmin(
    bookingId: string,
    actor: AuthenticatedUser,
    reason?: string,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({ where: { id: bookingId } });
      if (!booking) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Booking not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new DomainException(
          DomainErrorCode.CANCELLATION_NOT_ALLOWED,
          `Cannot cancel a booking in status ${booking.status}.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.CANCELLED_BY_ACADEMY,
          cancelledAtUtc: new Date(),
          cancelledByUserId: actor.id,
          cancellationReason: reason ?? null,
          isCountedTowardWeeklyLimit: false,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'BOOKING_CANCELLED_BY_ACADEMY',
          entityType: 'BOOKING',
          entityId: booking.id,
          metadata: { reason: reason ?? null },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async listAdminBookings(query: ListAdminBookingsQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.BookingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.sessionId ? { sessionId: query.sessionId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.fromUtc || query.toUtc
        ? {
            session: {
              startsAtUtc: {
                ...(query.fromUtc ? { gte: new Date(query.fromUtc) } : {}),
                ...(query.toUtc ? { lte: new Date(query.toUtc) } : {}),
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { user: { fullName: { contains: search, mode: 'insensitive' } } },
              { user: { email: { contains: search, mode: 'insensitive' } } },
              { session: { template: { title: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          session: {
            include: {
              template: { select: { title: true, category: true, level: true } },
              instructor: { select: { id: true, fullName: true } },
            },
          },
          attendance: {
            select: { status: true, source: true, notes: true, markedAtUtc: true },
          },
          userMembership: {
            select: {
              id: true,
              status: true,
              plan: { select: { name: true, code: true } },
            },
          },
        },
        orderBy: { bookedAtUtc: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      items,
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getAdminBookingDetail(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, status: true } },
        session: {
          include: {
            template: true,
            instructor: { select: { id: true, fullName: true } },
          },
        },
        attendance: true,
        creditLedgerEntries: { orderBy: { createdAtUtc: 'desc' } },
        userMembership: { include: { plan: true } },
      },
    });
    if (!booking) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Booking not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return booking;
  }

  async listAdminAttendance(query: ListAdminAttendanceQueryDto) {
    const where: Prisma.AttendanceWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.sessionId ? { booking: { sessionId: query.sessionId } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        include: {
          markedBy: { select: { id: true, fullName: true, role: true } },
          booking: {
            select: {
              id: true,
              status: true,
              user: { select: { id: true, fullName: true, email: true } },
              session: {
                select: {
                  id: true,
                  title: true,
                  startsAtUtc: true,
                  mode: true,
                  template: { select: { title: true } },
                  instructor: { select: { id: true, fullName: true } },
                },
              },
            },
          },
        },
        orderBy: { markedAtUtc: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.attendance.count({ where }),
    ]);

    return {
      items,
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async recordAttendance(
    sessionId: string,
    dto: RecordAttendanceDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.classSession.findUnique({
        where: { id: sessionId },
        select: { id: true, instructorId: true },
      });
      if (!session) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class session not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (actor.role === UserRole.INSTRUCTOR && session.instructorId !== actor.id) {
        throw new DomainException(
          DomainErrorCode.FORBIDDEN,
          'Instructors may only record attendance for their own assigned sessions.',
          HttpStatus.FORBIDDEN,
        );
      }

      const updated: Array<{ bookingId: string; attendanceStatus: AttendanceStatus; bookingStatus: BookingStatus }> = [];

      for (const item of dto.records) {
        const booking = await tx.booking.findFirst({
          where: { id: item.bookingId, sessionId },
        });
        if (!booking) {
          throw new DomainException(
            DomainErrorCode.RESOURCE_NOT_FOUND,
            `Booking ${item.bookingId} not found in session.`,
            HttpStatus.NOT_FOUND,
          );
        }

        const nextBookingStatus =
          item.status === AttendanceStatus.PRESENT || item.status === AttendanceStatus.LATE
            ? BookingStatus.ATTENDED
            : item.status === AttendanceStatus.ABSENT
              ? BookingStatus.NO_SHOW
              : booking.status;

        await tx.attendance.upsert({
          where: { bookingId: booking.id },
          update: {
            status: item.status,
            notes: item.notes ?? null,
            source:
              actor.role === UserRole.ADMIN
                ? AttendanceSource.ADMIN_OVERRIDE
                : AttendanceSource.INSTRUCTOR_MANUAL,
            markedByUserId: actor.id,
            markedAtUtc: new Date(),
          },
          create: {
            bookingId: booking.id,
            status: item.status,
            notes: item.notes ?? null,
            source:
              actor.role === UserRole.ADMIN
                ? AttendanceSource.ADMIN_OVERRIDE
                : AttendanceSource.INSTRUCTOR_MANUAL,
            markedByUserId: actor.id,
          },
        });

        await tx.booking.update({
          where: { id: booking.id },
          data: { status: nextBookingStatus },
        });

        updated.push({
          bookingId: booking.id,
          attendanceStatus: item.status,
          bookingStatus: nextBookingStatus,
        });
      }

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ATTENDANCE_RECORDED',
          entityType: 'CLASS_SESSION',
          entityId: sessionId,
          metadata: { count: updated.length },
          requestId: requestId ?? null,
        },
        tx,
      );

      return { sessionId, records: updated };
    });
  }
}
