import { HttpStatus, Injectable } from '@nestjs/common';
import { BookingStatus, MembershipStatus, Prisma, UserRole } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { isValidIanaTimezone } from '../../common/utils/academy-week.util';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  AdminUpdateUserDto,
  ListUsersQueryDto,
  RegisterDeviceTokenDto,
  UpdateProfileDto,
} from './users.dto';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  emailVerified: true,
  phone: true,
  fullName: true,
  role: true,
  status: true,
  preferredDisplayTimezone: true,
  createdAtUtc: true,
  updatedAtUtc: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });
    if (!user) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'User not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return user;
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    if (
      dto.preferredDisplayTimezone !== undefined &&
      !isValidIanaTimezone(dto.preferredDisplayTimezone)
    ) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        `Invalid IANA timezone: ${dto.preferredDisplayTimezone}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.preferredDisplayTimezone !== undefined
          ? { preferredDisplayTimezone: dto.preferredDisplayTimezone }
          : {}),
      },
      select: SAFE_USER_SELECT,
    });
  }

  async registerDeviceToken(userId: string, dto: RegisterDeviceTokenDto) {
    return this.prisma.deviceToken.upsert({
      where: { fcmToken: dto.fcmToken },
      update: {
        userId,
        platform: dto.platform,
        lastSeenAtUtc: new Date(),
      },
      create: {
        userId,
        fcmToken: dto.fcmToken,
        platform: dto.platform,
      },
      select: {
        id: true,
        platform: true,
        lastSeenAtUtc: true,
      },
    });
  }

  async removeDeviceToken(userId: string, fcmToken: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({
      where: { userId, fcmToken },
    });
  }

  async listUsers(query: ListUsersQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.membershipStatus === 'NONE'
        ? { memberships: { none: {} } }
        : query.membershipStatus
          ? { memberships: { some: { status: query.membershipStatus } } }
          : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          ...SAFE_USER_SELECT,
          memberships: {
            orderBy: { validToUtc: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              validFromUtc: true,
              validToUtc: true,
              plan: { select: { id: true, name: true, code: true } },
            },
          },
          _count: {
            select: {
              bookings: {
                where: {
                  status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
                },
              },
            },
          },
        },
        orderBy: { createdAtUtc: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: items.map((u) => ({
        id: u.id,
        email: u.email,
        emailVerified: u.emailVerified,
        phone: u.phone,
        fullName: u.fullName,
        role: u.role,
        status: u.status,
        preferredDisplayTimezone: u.preferredDisplayTimezone,
        createdAtUtc: u.createdAtUtc,
        updatedAtUtc: u.updatedAtUtc,
        latestMembership: u.memberships[0] ?? null,
        activeBookingsCount: u._count.bookings,
      })),
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getAdminUserDetail(targetUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        ...SAFE_USER_SELECT,
        memberships: {
          include: { plan: true },
          orderBy: { validToUtc: 'desc' },
        },
        bookings: {
          include: {
            session: {
              include: {
                template: { select: { title: true, category: true, level: true } },
                instructor: { select: { id: true, fullName: true } },
              },
            },
            attendance: {
              select: {
                id: true,
                status: true,
                source: true,
                notes: true,
                markedAtUtc: true,
              },
            },
          },
          orderBy: { bookedAtUtc: 'desc' },
          take: 100,
        },
      },
    });

    if (!user) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'User not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const membershipsWithBalance = await Promise.all(
      user.memberships.map(async (m) => {
        if (m.plan.totalCredits === null) {
          return { ...m, creditBalance: null };
        }
        const agg = await this.prisma.membershipCreditLedger.aggregate({
          where: { userMembershipId: m.id },
          _sum: { delta: true },
        });
        return { ...m, creditBalance: agg._sum.delta ?? 0 };
      }),
    );

    const activeMembershipsCount = membershipsWithBalance.filter(
      (m) => m.status === MembershipStatus.ACTIVE,
    ).length;

    const attendanceHistory = user.bookings
      .filter((b) => b.attendance !== null)
      .map((b) => ({
        bookingId: b.id,
        sessionId: b.sessionId,
        sessionTitle: b.session.title ?? b.session.template?.title ?? 'Yoga Class',
        sessionStartsAtUtc: b.session.startsAtUtc,
        status: b.attendance!.status,
        source: b.attendance!.source,
        notes: b.attendance!.notes,
        markedAtUtc: b.attendance!.markedAtUtc,
      }));

    return {
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        preferredDisplayTimezone: user.preferredDisplayTimezone,
        createdAtUtc: user.createdAtUtc,
        updatedAtUtc: user.updatedAtUtc,
      },
      summary: {
        activeMembershipsCount,
        totalBookings: user.bookings.length,
        attendedCount: user.bookings.filter((b) => b.status === BookingStatus.ATTENDED).length,
      },
      memberships: membershipsWithBalance,
      bookings: user.bookings,
      attendanceHistory,
    };
  }

  async adminUpdateUser(
    targetUserId: string,
    dto: AdminUpdateUserDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    if (
      dto.preferredDisplayTimezone !== undefined &&
      dto.preferredDisplayTimezone !== '' &&
      !isValidIanaTimezone(dto.preferredDisplayTimezone)
    ) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        `Invalid IANA timezone: ${dto.preferredDisplayTimezone}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (targetUserId === actor.id && dto.status === 'SUSPENDED') {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Administrators cannot suspend their own account.',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!target) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Target user not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(dto.preferredDisplayTimezone !== undefined
            ? { preferredDisplayTimezone: dto.preferredDisplayTimezone.trim() || null }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
        select: SAFE_USER_SELECT,
      });

      const action =
        dto.status !== undefined && dto.status !== target.status
          ? dto.status === 'SUSPENDED'
            ? 'USER_SUSPENDED'
            : 'USER_REACTIVATED'
          : 'USER_PROFILE_UPDATED_BY_ADMIN';

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action,
          entityType: 'USER',
          entityId: targetUserId,
          metadata: {
            previousStatus: target.status,
            nextStatus: updated.status,
            reason: dto.reason ?? null,
            fieldsChanged: Object.keys(dto).filter((k) => k !== 'reason'),
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async updateUserRole(
    targetUserId: string,
    newRole: UserRole,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!target) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Target user not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: { role: newRole },
        select: SAFE_USER_SELECT,
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'USER_ROLE_UPDATED',
          entityType: 'USER',
          entityId: targetUserId,
          metadata: { previousRole: target.role, newRole },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }
}
