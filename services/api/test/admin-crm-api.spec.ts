import {
  AttendanceStatus,
  AnnouncementAudience,
  AnnouncementStatus,
  BookingStatus,
  ClassSessionStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';
import { DomainErrorCode } from '../src/common/errors/domain-exception';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../src/modules/academy-config/academy-config.service';
import { AdminDashboardService } from '../src/modules/admin-dashboard/admin-dashboard.service';
import { AnnouncementsService } from '../src/modules/announcements/announcements.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { ClassesService } from '../src/modules/classes/classes.service';
import { JitsiTokenService } from '../src/modules/live-classes/jitsi-token.service';
import { MembershipsService } from '../src/modules/memberships/memberships.service';
import { UsersService } from '../src/modules/users/users.service';

const admin: AuthenticatedUser = {
  id: '99999999-9999-9999-9999-999999999999',
  externalAuthId: 'fb-admin',
  email: 'admin@example.invalid',
  fullName: 'Academy Admin',
  role: UserRole.ADMIN,
  status: UserStatus.ACTIVE,
};

describe('Phase 8 Admin CRM Backend Endpoints (unit tests)', () => {
  it('prevents an admin from suspending their own account', async () => {
    const prisma = {} as PrismaService;
    const svc = new UsersService(prisma, { record: jest.fn() } as unknown as AuditService);

    await expect(
      svc.adminUpdateUser(admin.id, { status: 'SUSPENDED' }, admin),
    ).rejects.toMatchObject({ code: DomainErrorCode.VALIDATION_ERROR });
  });

  it('prevents reducing session capacity below active bookings count', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'ses-1',
          starts_at_utc: new Date('2027-01-10T10:00:00Z'),
          ends_at_utc: new Date('2027-01-10T11:00:00Z'),
          capacity: 10,
          status: ClassSessionStatus.PUBLISHED,
        },
      ]),
      booking: { count: jest.fn().mockResolvedValue(6) },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new ClassesService(prisma, { record: jest.fn() } as unknown as AuditService);

    await expect(svc.updateSession('ses-1', { capacity: 4 }, admin)).rejects.toMatchObject({
      code: DomainErrorCode.CONFLICT,
    });
  });

  it('maps LATE attendance status to ATTENDED booking status and records ADMIN_OVERRIDE source', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const bookingUpdate = jest.fn().mockResolvedValue({});
    const auditRecord = jest.fn().mockResolvedValue({});
    const tx = {
      classSession: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ses-1', instructorId: 'inst-1' }),
      },
      booking: {
        findFirst: jest.fn().mockResolvedValue({ id: 'bk-1', status: BookingStatus.CONFIRMED }),
        update: bookingUpdate,
      },
      attendance: { upsert },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new BookingsService(
      prisma,
      {} as AcademyConfigService,
      {} as MembershipsService,
      { record: auditRecord } as unknown as AuditService,
    );

    const res = await svc.recordAttendance(
      'ses-1',
      { records: [{ bookingId: 'bk-1', status: AttendanceStatus.LATE, notes: 'Joined 10m late' }] },
      admin,
    );
    expect(res.records[0]).toEqual({
      bookingId: 'bk-1',
      attendanceStatus: AttendanceStatus.LATE,
      bookingStatus: BookingStatus.ATTENDED,
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ source: 'ADMIN_OVERRIDE', status: 'LATE' }),
      }),
    );
    expect(auditRecord).toHaveBeenCalled();
  });

  it('publishes announcements with QUEUED notification logs and never claims SENT delivery', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const update = jest.fn().mockResolvedValue({
      id: 'ann-1',
      title: 'Studio Update',
      status: AnnouncementStatus.PUBLISHED,
      audience: AnnouncementAudience.ACTIVE_MEMBERS,
      queuedNotificationsCount: 2,
    });
    const tx = {
      announcement: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ann-1',
          status: AnnouncementStatus.DRAFT,
          audience: AnnouncementAudience.ACTIVE_MEMBERS,
        }),
        update,
      },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'u-1' }, { id: 'u-2' }]),
      },
      notificationLog: { createMany },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const svc = new AnnouncementsService(prisma, { record: jest.fn() } as unknown as AuditService);

    const res = await svc.publish('ann-1', admin);
    expect(res.queuedNotifications).toBe(2);
    expect(res.deliveryNote).toContain('QUEUED');
    expect(createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ status: 'QUEUED', channel: 'FCM' }),
      ]),
    });
  });

  it('builds real dashboard metrics and operational alerts without hardcoded counts', async () => {
    const prisma = {
      user: { count: jest.fn().mockResolvedValue(42) },
      userMembership: {
        count: jest.fn().mockResolvedValue(18),
        groupBy: jest
          .fn()
          .mockResolvedValueOnce([{ status: MembershipStatus.ACTIVE, _count: { _all: 18 } }])
          .mockResolvedValueOnce([{ planId: 'plan-1', _count: { _all: 18 } }]),
      },
      instructorProfile: { count: jest.fn().mockResolvedValue(4) },
      classSession: {
        count: jest
          .fn()
          .mockResolvedValueOnce(11) // upcoming
          .mockResolvedValueOnce(2) // today
          .mockResolvedValueOnce(1), // draft soon
      },
      booking: { count: jest.fn().mockResolvedValue(27) },
      attendance: {
        groupBy: jest.fn().mockResolvedValue([
          { status: AttendanceStatus.PRESENT, _count: { _all: 15 } },
          { status: AttendanceStatus.LATE, _count: { _all: 3 } },
        ]),
      },
      membershipPlan: { findMany: jest.fn().mockResolvedValue([{ id: 'plan-1', name: 'Monthly' }]) },
      auditEvent: { findMany: jest.fn().mockResolvedValue([]) },
      classRecording: { count: jest.fn().mockResolvedValue(1) },
      notificationLog: { count: jest.fn().mockResolvedValue(5) },
    } as unknown as PrismaService;

    const svc = new AdminDashboardService(
      prisma,
      { getConfig: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }) } as unknown as AcademyConfigService,
      { getConfigurationStatus: () => ({ configured: false }) } as unknown as JitsiTokenService,
    );

    const summary = await svc.getSummary();
    expect(summary.metrics).toEqual({
      totalCustomers: 42,
      activeMembers: 18,
      activeInstructors: 4,
      upcomingSessions: 11,
      todaysSessions: 2,
      upcomingBookings: 27,
    });
    expect(summary.attendanceOverview).toEqual({
      PRESENT: 15,
      ABSENT: 0,
      LATE: 3,
      EXCUSED: 0,
    });
    expect(summary.alerts.map((a) => a.id)).toEqual(
      expect.arrayContaining(['jaas-unconfigured', 'failed-recordings', 'draft-sessions-soon', 'queued-notifications']),
    );
  });
});
