import { Injectable } from '@nestjs/common';
import {
  AttendanceStatus,
  BookingStatus,
  ClassSessionStatus,
  MembershipStatus,
  NotificationStatus,
  RecordingStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../academy-config/academy-config.service';
import { JitsiTokenService } from '../live-classes/jitsi-token.service';

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academyConfig: AcademyConfigService,
    private readonly jitsi: JitsiTokenService,
  ) {}

  async getSummary() {
    const now = new Date();
    const config = await this.academyConfig.getConfig();
    const localNow = DateTime.fromJSDate(now, { zone: config.timezone });
    const todayStartUtc = localNow.startOf('day').toUTC().toJSDate();
    const todayEndUtc = localNow.endOf('day').toUTC().toJSDate();
    const sevenDaysAheadUtc = new Date(now.getTime() + 7 * 86_400_000);

    const [
      totalCustomers,
      activeMembers,
      activeInstructors,
      upcomingSessions,
      todaysSessions,
      upcomingBookings,
      attendanceGroups,
      membershipStatusGroups,
      activeMembershipsByPlan,
      plans,
      recentAudit,
      failedRecordingsCount,
      draftStartingSoonCount,
      queuedNotificationsCount,
    ] = await Promise.all([
      this.prisma.user.count({
        where: { role: UserRole.CUSTOMER, status: { not: UserStatus.DELETED } },
      }),
      this.prisma.userMembership.count({
        where: {
          status: MembershipStatus.ACTIVE,
          validFromUtc: { lte: now },
          validToUtc: { gte: now },
        },
      }),
      this.prisma.instructorProfile.count({
        where: { isActive: true },
      }),
      this.prisma.classSession.count({
        where: {
          status: ClassSessionStatus.PUBLISHED,
          startsAtUtc: { gte: now },
        },
      }),
      this.prisma.classSession.count({
        where: {
          status: { in: [ClassSessionStatus.PUBLISHED, ClassSessionStatus.DRAFT] },
          startsAtUtc: { gte: todayStartUtc, lte: todayEndUtc },
        },
      }),
      this.prisma.booking.count({
        where: {
          status: BookingStatus.CONFIRMED,
          session: { startsAtUtc: { gte: now } },
        },
      }),
      this.prisma.attendance.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.userMembership.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.userMembership.groupBy({
        by: ['planId'],
        where: { status: MembershipStatus.ACTIVE },
        _count: { _all: true },
      }),
      this.prisma.membershipPlan.findMany({
        select: { id: true, name: true },
      }),
      this.prisma.auditEvent.findMany({
        include: {
          actor: { select: { fullName: true } },
        },
        orderBy: { createdAtUtc: 'desc' },
        take: 12,
      }),
      this.prisma.classRecording.count({
        where: { status: RecordingStatus.FAILED },
      }),
      this.prisma.classSession.count({
        where: {
          status: ClassSessionStatus.DRAFT,
          startsAtUtc: { gte: now, lte: sevenDaysAheadUtc },
        },
      }),
      this.prisma.notificationLog.count({
        where: { status: NotificationStatus.QUEUED },
      }),
    ]);

    const attendanceOverview = {
      [AttendanceStatus.PRESENT]: 0,
      [AttendanceStatus.ABSENT]: 0,
      [AttendanceStatus.LATE]: 0,
      [AttendanceStatus.EXCUSED]: 0,
    };
    for (const g of attendanceGroups) {
      attendanceOverview[g.status] = g._count._all;
    }

    const byStatus: Record<string, number> = {};
    for (const g of membershipStatusGroups) {
      byStatus[g.status] = g._count._all;
    }

    const planNameById = new Map(plans.map((p) => [p.id, p.name]));
    const byPlan = activeMembershipsByPlan.map((g) => ({
      planId: g.planId,
      planName: planNameById.get(g.planId) ?? 'Unknown Plan',
      activeCount: g._count._all,
    }));

    const jitsiStatus = this.jitsi.getConfigurationStatus();
    const alerts: Array<{
      id: string;
      severity: 'info' | 'warning' | 'critical';
      title: string;
      message: string;
      href: string;
    }> = [];

    if (!jitsiStatus.configured) {
      alerts.push({
        id: 'jaas-unconfigured',
        severity: 'warning',
        title: '8x8 JaaS live video credentials not configured',
        message: 'Live class token issuance fails closed until JaaS App ID, key ID, and RS256 private key are supplied.',
        href: '/live-classes',
      });
    }
    if (failedRecordingsCount > 0) {
      alerts.push({
        id: 'failed-recordings',
        severity: 'critical',
        title: `${failedRecordingsCount} failed recording(s)`,
        message: 'One or more class recordings failed processing or storage verification.',
        href: '/live-classes',
      });
    }
    if (draftStartingSoonCount > 0) {
      alerts.push({
        id: 'draft-sessions-soon',
        severity: 'warning',
        title: `${draftStartingSoonCount} draft session(s) starting within 7 days`,
        message: 'Unpublished sessions are hidden from customers until published.',
        href: '/sessions',
      });
    }
    if (queuedNotificationsCount > 0) {
      alerts.push({
        id: 'queued-notifications',
        severity: 'info',
        title: `${queuedNotificationsCount} notification(s) queued`,
        message: 'Notification log entries are queued awaiting push delivery worker confirmation.',
        href: '/announcements',
      });
    }

    return {
      timezone: config.timezone,
      generatedAtUtc: now.toISOString(),
      metrics: {
        totalCustomers,
        activeMembers,
        activeInstructors,
        upcomingSessions,
        todaysSessions,
        upcomingBookings,
      },
      attendanceOverview,
      membershipStats: {
        byStatus,
        byPlan,
      },
      recentActivity: recentAudit.map((e) => ({
        id: e.id,
        actorRole: e.actorRole,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId,
        createdAtUtc: e.createdAtUtc.toISOString(),
        actorName: e.actor?.fullName ?? null,
      })),
      alerts,
    };
  }
}
