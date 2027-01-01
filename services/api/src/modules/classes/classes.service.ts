import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BookingStatus,
  ClassLevel,
  ClassMode,
  ClassSessionStatus,
  LiveEventSource,
  LiveRoomEventType,
  LiveRoomStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CreateClassSessionDto,
  CreateClassTemplateDto,
  ListAdminSessionsQueryDto,
  ListSessionsQueryDto,
  UpdateClassSessionDto,
  UpdateClassTemplateDto,
} from './classes.dto';

@Injectable()
export class ClassesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listPublishedSessions(query: ListSessionsQueryDto) {
    const where: Prisma.ClassSessionWhereInput = {
      status: ClassSessionStatus.PUBLISHED,
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.fromUtc || query.toUtc
        ? {
            startsAtUtc: {
              ...(query.fromUtc ? { gte: new Date(query.fromUtc) } : {}),
              ...(query.toUtc ? { lte: new Date(query.toUtc) } : {}),
            },
          }
        : {}),
      ...(query.level || query.category
        ? {
            template: {
              ...(query.level ? { level: query.level } : {}),
              ...(query.category ? { category: query.category } : {}),
            },
          }
        : {}),
    };

    const [sessions, total] = await Promise.all([
      this.prisma.classSession.findMany({
        where,
        include: {
          template: true,
          instructor: {
            select: { id: true, fullName: true },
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
        orderBy: { startsAtUtc: 'asc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.classSession.count({ where }),
    ]);

    return {
      items: sessions.map((s) => ({
        id: s.id,
        templateId: s.templateId,
        title: s.title ?? s.template?.title ?? 'Yoga Class',
        description: s.description ?? s.template?.description ?? null,
        category: s.category ?? s.template?.category ?? null,
        level: s.level ?? s.template?.level ?? ClassLevel.OPEN,
        mode: s.mode,
        locationLabel: s.locationLabel,
        instructor: s.instructor,
        startsAtUtc: s.startsAtUtc.toISOString(),
        endsAtUtc: s.endsAtUtc.toISOString(),
        capacity: s.capacity,
        bookedCount: s._count.bookings,
        remainingCapacity: Math.max(0, s.capacity - s._count.bookings),
        status: s.status,
      })),
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getSessionDetails(sessionId: string, viewer: AuthenticatedUser) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        template: true,
        instructor: { select: { id: true, fullName: true } },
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
    });

    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    if (
      session.status === ClassSessionStatus.DRAFT &&
      viewer.role === UserRole.CUSTOMER
    ) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const activeBooking = await this.prisma.booking.findFirst({
      where: {
        userId: viewer.id,
        sessionId: session.id,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
      },
      select: { id: true, status: true },
    });

    return {
      id: session.id,
      title: session.title ?? session.template?.title ?? 'Yoga Class',
      description: session.description ?? session.template?.description ?? null,
      category: session.category ?? session.template?.category ?? null,
      level: session.level ?? session.template?.level ?? ClassLevel.OPEN,
      mode: session.mode,
      locationLabel: session.locationLabel,
      instructor: session.instructor,
      startsAtUtc: session.startsAtUtc.toISOString(),
      endsAtUtc: session.endsAtUtc.toISOString(),
      capacity: session.capacity,
      bookedCount: session._count.bookings,
      remainingCapacity: Math.max(0, session.capacity - session._count.bookings),
      status: session.status,
      viewerBooking: activeBooking,
    };
  }

  async listInstructorSessions(instructorId: string) {
    return this.prisma.classSession.findMany({
      where: { instructorId },
      include: {
        template: true,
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
      orderBy: { startsAtUtc: 'asc' },
    });
  }

  async getSessionAttendees(sessionId: string, actor: AuthenticatedUser) {
    const session = await this.prisma.classSession.findUnique({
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
        'Instructors may only view attendees for their own assigned sessions.',
        HttpStatus.FORBIDDEN,
      );
    }

    // Minimal PII only: no email/phone/payment details exposed to instructors.
    const bookings = await this.prisma.booking.findMany({
      where: {
        sessionId,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED, BookingStatus.NO_SHOW] },
      },
      select: {
        id: true,
        status: true,
        bookedAtUtc: true,
        user: {
          select: {
            id: true,
            fullName: true,
          },
        },
        attendance: {
          select: { status: true, markedAtUtc: true },
        },
      },
      orderBy: { bookedAtUtc: 'asc' },
    });

    return { sessionId, attendees: bookings };
  }

  async createTemplate(
    dto: CreateClassTemplateDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const trimmedTitle = dto.title.trim();
    if (!trimmedTitle) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Template title is required.',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.classTemplate.findFirst({
        where: {
          title: { equals: trimmedTitle, mode: 'insensitive' },
          isActive: true,
        },
        select: { id: true, title: true },
      });
      if (existing) {
        throw new DomainException(
          DomainErrorCode.CONFLICT,
          `An active template named "${existing.title}" already exists.`,
          HttpStatus.CONFLICT,
        );
      }

      const template = await tx.classTemplate.create({
        data: {
          title: trimmedTitle,
          description: dto.description?.trim() || null,
          category: dto.category?.trim() || null,
          level: dto.level,
          defaultMode: dto.defaultMode,
          defaultDurationMinutes: dto.defaultDurationMinutes,
          defaultCapacity: dto.defaultCapacity,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'CLASS_TEMPLATE_CREATED',
          entityType: 'CLASS_TEMPLATE',
          entityId: template.id,
          metadata: { title: template.title },
          requestId: requestId ?? null,
        },
        tx,
      );

      return template;
    });
  }

  async createSession(
    dto: CreateClassSessionDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const startsAtUtc = new Date(dto.startsAtUtc);
    const endsAtUtc = new Date(dto.endsAtUtc);
    if (endsAtUtc <= startsAtUtc) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'endsAtUtc must be after startsAtUtc.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!dto.templateId && (!dto.title || !dto.title.trim())) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Provide either a templateId or a custom session title.',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const [template, instructor] = await Promise.all([
        dto.templateId
          ? tx.classTemplate.findUnique({ where: { id: dto.templateId } })
          : Promise.resolve(null),
        tx.user.findUnique({ where: { id: dto.instructorId } }),
      ]);

      if (dto.templateId && !template) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class template not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (!instructor || instructor.role === UserRole.CUSTOMER) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'Assigned instructor must exist and hold INSTRUCTOR or ADMIN role.',
          HttpStatus.BAD_REQUEST,
        );
      }

      // Copy/snapshot values as session overrides when provided so later template edits
      // or session edits never mutate each other.
      const session = await tx.classSession.create({
        data: {
          templateId: template?.id ?? null,
          title: dto.title?.trim() || template?.title || null,
          description:
            dto.description !== undefined
              ? dto.description.trim() || null
              : (template?.description ?? null),
          category:
            dto.category !== undefined
              ? dto.category.trim() || null
              : (template?.category ?? null),
          level: dto.level ?? template?.level ?? ClassLevel.OPEN,
          instructorId: instructor.id,
          mode: dto.mode ?? template?.defaultMode ?? ClassMode.ONLINE,
          locationLabel: dto.locationLabel?.trim() || null,
          startsAtUtc,
          endsAtUtc,
          capacity: dto.capacity,
          status: dto.status ?? ClassSessionStatus.DRAFT,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'CLASS_SESSION_CREATED',
          entityType: 'CLASS_SESSION',
          entityId: session.id,
          metadata: {
            templateId: session.templateId,
            title: session.title,
            instructorId: session.instructorId,
            startsAtUtc: session.startsAtUtc.toISOString(),
            capacity: session.capacity,
            status: session.status,
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return session;
    });
  }

  async listTemplatesAdmin(isActive?: boolean) {
    return this.prisma.classTemplate.findMany({
      where: isActive !== undefined ? { isActive } : undefined,
      include: { _count: { select: { sessions: true } } },
      orderBy: [{ isActive: 'desc' }, { createdAtUtc: 'desc' }],
    });
  }

  async getTemplateById(templateId: string) {
    const template = await this.prisma.classTemplate.findUnique({
      where: { id: templateId },
      include: { _count: { select: { sessions: true } } },
    });
    if (!template) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class template not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return template;
  }

  async updateTemplate(
    templateId: string,
    dto: UpdateClassTemplateDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.classTemplate.findUnique({ where: { id: templateId } });
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class template not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.classTemplate.update({
        where: { id: templateId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.level !== undefined ? { level: dto.level } : {}),
          ...(dto.defaultMode !== undefined ? { defaultMode: dto.defaultMode } : {}),
          ...(dto.defaultDurationMinutes !== undefined
            ? { defaultDurationMinutes: dto.defaultDurationMinutes }
            : {}),
          ...(dto.defaultCapacity !== undefined ? { defaultCapacity: dto.defaultCapacity } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action:
            dto.isActive === false
              ? 'CLASS_TEMPLATE_DEACTIVATED'
              : dto.isActive === true
                ? 'CLASS_TEMPLATE_ACTIVATED'
                : 'CLASS_TEMPLATE_UPDATED',
          entityType: 'CLASS_TEMPLATE',
          entityId: templateId,
          metadata: { changes: dto as unknown as Prisma.InputJsonValue },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async listAdminSessions(query: ListAdminSessionsQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.ClassSessionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.instructorId ? { instructorId: query.instructorId } : {}),
      ...(query.fromUtc || query.toUtc
        ? {
            startsAtUtc: {
              ...(query.fromUtc ? { gte: new Date(query.fromUtc) } : {}),
              ...(query.toUtc ? { lte: new Date(query.toUtc) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { category: { contains: search, mode: 'insensitive' } },
              { template: { title: { contains: search, mode: 'insensitive' } } },
              { template: { category: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [sessions, total] = await Promise.all([
      this.prisma.classSession.findMany({
        where,
        include: {
          template: true,
          instructor: { select: { id: true, fullName: true, email: true } },
          liveRoom: { select: { id: true, status: true, recordingEnabled: true } },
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
        orderBy: { startsAtUtc: 'asc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.classSession.count({ where }),
    ]);

    return {
      items: sessions.map((s) => ({
        id: s.id,
        templateId: s.templateId,
        templateTitle: s.template?.title ?? null,
        title: s.title ?? s.template?.title ?? 'Yoga Class',
        description: s.description ?? s.template?.description ?? null,
        category: s.category ?? s.template?.category ?? null,
        level: s.level ?? s.template?.level ?? ClassLevel.OPEN,
        mode: s.mode,
        locationLabel: s.locationLabel,
        instructor: s.instructor,
        startsAtUtc: s.startsAtUtc.toISOString(),
        endsAtUtc: s.endsAtUtc.toISOString(),
        capacity: s.capacity,
        bookedCount: s._count.bookings,
        remainingCapacity: Math.max(0, s.capacity - s._count.bookings),
        status: s.status,
        cancellationReason: s.cancellationReason,
        liveRoom: s.liveRoom,
      })),
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getSessionImpact(sessionId: string) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: sessionId },
      include: {
        template: { select: { title: true } },
        bookings: {
          where: { status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] } },
          select: {
            id: true,
            status: true,
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
    if (!session) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Class session not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return {
      sessionId: session.id,
      title: session.title ?? session.template?.title ?? 'Yoga Class',
      status: session.status,
      capacity: session.capacity,
      activeBookingsCount: session.bookings.length,
      affectedBookings: session.bookings,
    };
  }

  async updateSession(
    sessionId: string,
    dto: UpdateClassSessionDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existingRows = await tx.$queryRaw<
        Array<{ id: string; starts_at_utc: Date; ends_at_utc: Date; capacity: number; status: ClassSessionStatus }>
      >`SELECT id, starts_at_utc, ends_at_utc, capacity, status FROM class_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
      const existing = existingRows[0];
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class session not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const nextStarts = dto.startsAtUtc ? new Date(dto.startsAtUtc) : existing.starts_at_utc;
      const nextEnds = dto.endsAtUtc ? new Date(dto.endsAtUtc) : existing.ends_at_utc;
      if (nextEnds <= nextStarts) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'endsAtUtc must be after startsAtUtc.',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (dto.instructorId) {
        const instructor = await tx.user.findUnique({ where: { id: dto.instructorId } });
        if (!instructor || instructor.role === UserRole.CUSTOMER) {
          throw new DomainException(
            DomainErrorCode.VALIDATION_ERROR,
            'Assigned instructor must hold INSTRUCTOR or ADMIN role.',
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      if (dto.capacity !== undefined) {
        const activeCount = await tx.booking.count({
          where: {
            sessionId,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
          },
        });
        if (dto.capacity < activeCount) {
          throw new DomainException(
            DomainErrorCode.CONFLICT,
            `Cannot reduce capacity to ${dto.capacity} below ${activeCount} active booking(s).`,
            HttpStatus.CONFLICT,
            { activeBookingsCount: activeCount, requestedCapacity: dto.capacity },
          );
        }
      }

      const updated = await tx.classSession.update({
        where: { id: sessionId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() || null } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(dto.category !== undefined ? { category: dto.category.trim() || null } : {}),
          ...(dto.level !== undefined ? { level: dto.level } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.mode !== undefined ? { mode: dto.mode } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          ...(dto.instructorId !== undefined ? { instructorId: dto.instructorId } : {}),
          ...(dto.locationLabel !== undefined ? { locationLabel: dto.locationLabel } : {}),
          ...(dto.startsAtUtc !== undefined ? { startsAtUtc: nextStarts } : {}),
          ...(dto.endsAtUtc !== undefined ? { endsAtUtc: nextEnds } : {}),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'CLASS_SESSION_UPDATED',
          entityType: 'CLASS_SESSION',
          entityId: updated.id,
          metadata: { changes: dto as unknown as Prisma.InputJsonValue },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async cancelSession(
    sessionId: string,
    reason: string,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; status: ClassSessionStatus }>>`
        SELECT id, status FROM class_sessions WHERE id = ${sessionId}::uuid FOR UPDATE
      `;
      if (rows.length === 0) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Class session not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const session = await tx.classSession.update({
        where: { id: sessionId },
        data: {
          status: ClassSessionStatus.CANCELLED,
          cancellationReason: reason,
        },
      });

      // BR-004 baseline: academy cancellations free the weekly slot.
      // TBD-05: automatic credit restoration policy is pending GVYA confirmation.
      const affected = await tx.booking.updateMany({
        where: {
          sessionId,
          status: BookingStatus.CONFIRMED,
        },
        data: {
          status: BookingStatus.CANCELLED_BY_ACADEMY,
          cancelledAtUtc: new Date(),
          cancelledByUserId: actor.id,
          cancellationReason: reason,
          isCountedTowardWeeklyLimit: false,
        },
      });

      const liveRoom = await tx.liveRoom.findUnique({ where: { sessionId } });
      if (liveRoom && liveRoom.status !== LiveRoomStatus.CANCELLED) {
        const now = new Date();
        await tx.liveRoom.update({
          where: { id: liveRoom.id },
          data: { status: LiveRoomStatus.CANCELLED, endedAtUtc: now },
        });
        await tx.liveRoomEvent.create({
          data: {
            liveRoomId: liveRoom.id,
            userId: actor.id,
            eventType: LiveRoomEventType.ROOM_CANCELLED,
            source: LiveEventSource.INSTRUCTOR_ACTION,
            metadataJson: { reason },
            occurredAtUtc: now,
          },
        });
      }

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'CLASS_SESSION_CANCELLED',
          entityType: 'CLASS_SESSION',
          entityId: sessionId,
          metadata: { reason, cancelledBookingsCount: affected.count },
          requestId: requestId ?? null,
        },
        tx,
      );

      return { session, cancelledBookingsCount: affected.count };
    });
  }
}
