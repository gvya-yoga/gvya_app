import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AnnouncementAudience,
  AnnouncementStatus,
  MembershipStatus,
  NotificationChannel,
  NotificationStatus,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CreateAnnouncementDto,
  ListAnnouncementsQueryDto,
  UpdateAnnouncementDto,
} from './announcements.dto';

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListAnnouncementsQueryDto) {
    const where: Prisma.AnnouncementWhereInput = {
      ...(query.status ? { status: query.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.announcement.findMany({
        where,
        include: {
          createdBy: { select: { id: true, fullName: true, role: true } },
        },
        orderBy: { createdAtUtc: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.announcement.count({ where }),
    ]);

    return {
      items,
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getById(id: string) {
    const item = await this.prisma.announcement.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });
    if (!item) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Announcement not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return item;
  }

  async create(
    dto: CreateAnnouncementDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const scheduledFor = dto.scheduledForUtc ? new Date(dto.scheduledForUtc) : null;
    if (scheduledFor && scheduledFor <= new Date()) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'scheduledForUtc must be in the future.',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({
        data: {
          title: dto.title.trim(),
          body: dto.body.trim(),
          audience: dto.audience ?? AnnouncementAudience.ALL_CUSTOMERS,
          status: scheduledFor ? AnnouncementStatus.SCHEDULED : AnnouncementStatus.DRAFT,
          scheduledForUtc: scheduledFor,
          createdByUserId: actor.id,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ANNOUNCEMENT_CREATED',
          entityType: 'ANNOUNCEMENT',
          entityId: created.id,
          metadata: { status: created.status, audience: created.audience },
          requestId: requestId ?? null,
        },
        tx,
      );

      return created;
    });
  }

  async update(
    id: string,
    dto: UpdateAnnouncementDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.announcement.findUnique({ where: { id } });
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Announcement not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const scheduledFor =
        dto.scheduledForUtc === null
          ? null
          : dto.scheduledForUtc !== undefined
            ? new Date(dto.scheduledForUtc)
            : undefined;

      const updated = await tx.announcement.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
          ...(dto.audience !== undefined ? { audience: dto.audience } : {}),
          ...(scheduledFor !== undefined
            ? {
                scheduledForUtc: scheduledFor,
                ...(existing.status === AnnouncementStatus.DRAFT ||
                existing.status === AnnouncementStatus.SCHEDULED
                  ? {
                      status: scheduledFor
                        ? AnnouncementStatus.SCHEDULED
                        : AnnouncementStatus.DRAFT,
                    }
                  : {}),
              }
            : {}),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ANNOUNCEMENT_UPDATED',
          entityType: 'ANNOUNCEMENT',
          entityId: id,
          metadata: { fieldsChanged: Object.keys(dto) },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Publishes an announcement and queues NotificationLog rows (`status: QUEUED`).
   * Does NOT claim notifications were delivered (`SENT`) — FCM delivery worker is separate.
   */
  async publish(id: string, actor: AuthenticatedUser, requestId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.announcement.findUnique({ where: { id } });
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Announcement not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      if (existing.status === AnnouncementStatus.PUBLISHED) {
        return { announcement: existing, queuedNotifications: 0, deliveryNote: 'Already published.' };
      }

      const recipientWhere: Prisma.UserWhereInput = { status: UserStatus.ACTIVE };
      if (existing.audience === AnnouncementAudience.ALL_CUSTOMERS) {
        recipientWhere.role = UserRole.CUSTOMER;
      } else if (existing.audience === AnnouncementAudience.ACTIVE_MEMBERS) {
        recipientWhere.role = UserRole.CUSTOMER;
        recipientWhere.memberships = { some: { status: MembershipStatus.ACTIVE } };
      } else if (existing.audience === AnnouncementAudience.INSTRUCTORS) {
        recipientWhere.role = UserRole.INSTRUCTOR;
      }

      const recipients = await tx.user.findMany({
        where: recipientWhere,
        select: { id: true },
        take: 1000,
      });

      if (recipients.length > 0) {
        await tx.notificationLog.createMany({
          data: recipients.map((r) => ({
            userId: r.id,
            channel: NotificationChannel.FCM,
            templateKey: `ANNOUNCEMENT:${existing.id.slice(0, 8)}`,
            status: NotificationStatus.QUEUED,
          })),
        });
      }

      const updated = await tx.announcement.update({
        where: { id },
        data: {
          status: AnnouncementStatus.PUBLISHED,
          publishedAtUtc: new Date(),
          queuedNotificationsCount: { increment: recipients.length },
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ANNOUNCEMENT_PUBLISHED',
          entityType: 'ANNOUNCEMENT',
          entityId: id,
          metadata: {
            audience: existing.audience,
            queuedNotifications: recipients.length,
            note: 'Notification entries are QUEUED; actual FCM delivery requires active FCM dispatch worker.',
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return {
        announcement: updated,
        queuedNotifications: recipients.length,
        deliveryNote:
          'Queued in notification_logs (status: QUEUED). Push delivery is not confirmed until processed by the FCM dispatcher.',
      };
    });
  }

  async unpublish(id: string, actor: AuthenticatedUser, requestId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.announcement.findUnique({ where: { id } });
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Announcement not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.announcement.update({
        where: { id },
        data: {
          status: AnnouncementStatus.UNPUBLISHED,
          unpublishedAtUtc: new Date(),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ANNOUNCEMENT_UNPUBLISHED',
          entityType: 'ANNOUNCEMENT',
          entityId: id,
          metadata: { previousStatus: existing.status },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }
}
