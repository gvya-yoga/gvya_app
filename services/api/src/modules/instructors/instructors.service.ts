import { HttpStatus, Injectable } from '@nestjs/common';
import { BookingStatus, ClassSessionStatus, UserRole } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateInstructorDto, UpsertInstructorDto } from './instructors.dto';

@Injectable()
export class InstructorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listActive() {
    return this.prisma.instructorProfile.findMany({
      where: { isActive: true },
      select: {
        id: true,
        userId: true,
        bio: true,
        specialties: true,
        isActive: true,
        user: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: { createdAtUtc: 'asc' },
    });
  }

  async listAllAdmin() {
    const now = new Date();
    const [profiles, usersWithRole] = await Promise.all([
      this.prisma.instructorProfile.findMany({
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              role: true,
              status: true,
              _count: {
                select: {
                  instructedSessions: true,
                },
              },
              instructedSessions: {
                where: {
                  status: { in: [ClassSessionStatus.PUBLISHED, ClassSessionStatus.DRAFT] },
                  endsAtUtc: { gte: now },
                },
                select: { id: true, startsAtUtc: true, endsAtUtc: true, status: true },
                orderBy: { startsAtUtc: 'asc' },
                take: 5,
              },
            },
          },
        },
        orderBy: { createdAtUtc: 'desc' },
      }),
      this.prisma.user.findMany({
        where: { role: { in: [UserRole.INSTRUCTOR, UserRole.ADMIN] } },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          instructorProfile: { select: { id: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
    ]);

    return {
      items: profiles.map((p) => ({
        id: p.id,
        userId: p.userId,
        bio: p.bio,
        specialties: p.specialties,
        isActive: p.isActive,
        createdAtUtc: p.createdAtUtc,
        updatedAtUtc: p.updatedAtUtc,
        user: {
          id: p.user.id,
          fullName: p.user.fullName,
          email: p.user.email,
          phone: p.user.phone,
          role: p.user.role,
          status: p.user.status,
        },
        totalSessionsCount: p.user._count.instructedSessions,
        upcomingSessions: p.user.instructedSessions,
      })),
      eligibleUsers: usersWithRole
        .filter((u) => !u.instructorProfile)
        .map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          status: u.status,
        })),
    };
  }

  async getAdminInstructorDetail(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        instructorProfile: true,
        instructedSessions: {
          include: {
            template: { select: { title: true, category: true, level: true } },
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
          orderBy: { startsAtUtc: 'desc' },
          take: 50,
        },
      },
    });

    if (!user || (user.role === UserRole.CUSTOMER && !user.instructorProfile)) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Instructor not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    return user;
  }

  async updateInstructor(
    userId: string,
    dto: UpdateInstructorDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Instructor user not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (user.role === UserRole.CUSTOMER) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'User must hold INSTRUCTOR or ADMIN role.',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (dto.fullName !== undefined || dto.phone !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          },
        });
      }

      const profile = await tx.instructorProfile.upsert({
        where: { userId },
        update: {
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(dto.specialties !== undefined ? { specialties: dto.specialties } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        create: {
          userId,
          bio: dto.bio ?? null,
          specialties: dto.specialties ?? [],
          isActive: dto.isActive ?? true,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action:
            dto.isActive === false
              ? 'INSTRUCTOR_DEACTIVATED'
              : dto.isActive === true
                ? 'INSTRUCTOR_ACTIVATED'
                : 'INSTRUCTOR_PROFILE_UPDATED',
          entityType: 'INSTRUCTOR',
          entityId: profile.id,
          metadata: { targetUserId: userId, fieldsChanged: Object.keys(dto) },
          requestId: requestId ?? null,
        },
        tx,
      );

      return profile;
    });
  }

  async upsertInstructor(
    dto: UpsertInstructorDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: dto.userId } });
      if (!user) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'User not found for instructor profile.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (user.role === UserRole.CUSTOMER) {
        throw new DomainException(
          DomainErrorCode.VALIDATION_ERROR,
          'User must have INSTRUCTOR or ADMIN role before creating an instructor profile.',
          HttpStatus.BAD_REQUEST,
        );
      }

      const profile = await tx.instructorProfile.upsert({
        where: { userId: dto.userId },
        update: {
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(dto.specialties !== undefined ? { specialties: dto.specialties } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        create: {
          userId: dto.userId,
          bio: dto.bio ?? null,
          specialties: dto.specialties ?? [],
          isActive: dto.isActive ?? true,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'INSTRUCTOR_PROFILE_UPSERTED',
          entityType: 'INSTRUCTOR',
          entityId: profile.id,
          metadata: { targetUserId: dto.userId, isActive: profile.isActive },
          requestId: requestId ?? null,
        },
        tx,
      );

      return profile;
    });
  }
}
