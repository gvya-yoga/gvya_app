import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type AcademyConfig } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { isValidIanaTimezone } from '../../common/utils/academy-week.util';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateAcademyConfigDto } from './academy-config.dto';

@Injectable()
export class AcademyConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly audit: AuditService,
  ) {}

  async getConfig(tx?: Prisma.TransactionClient): Promise<AcademyConfig> {
    const db = tx ?? this.prisma;
    const existing = await db.academyConfig.findUnique({
      where: { singletonKey: 'DEFAULT' },
    });
    if (existing) {
      return existing;
    }

    // Lazily bootstrap singleton config using environment defaults if seed has not yet run.
    return db.academyConfig.create({
      data: {
        singletonKey: 'DEFAULT',
        timezone: this.config.get('ACADEMY_TIMEZONE', { infer: true }),
        weekStartDay: this.config.get('ACADEMY_WEEK_START_DAY', { infer: true }),
        maxBookingsPerWeek: 3,
      },
    });
  }

  async updateConfig(
    dto: UpdateAcademyConfigDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ): Promise<AcademyConfig> {
    if (dto.timezone !== undefined && !isValidIanaTimezone(dto.timezone)) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        `Invalid IANA timezone identifier: ${dto.timezone}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const current = await this.getConfig();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.academyConfig.update({
        where: { id: current.id },
        data: {
          ...(dto.academyName !== undefined ? { academyName: dto.academyName.trim() } : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
          ...(dto.weekStartDay !== undefined ? { weekStartDay: dto.weekStartDay } : {}),
          ...(dto.maxBookingsPerWeek !== undefined
            ? { maxBookingsPerWeek: dto.maxBookingsPerWeek }
            : {}),
          ...(dto.bookingOpenDaysAhead !== undefined
            ? { bookingOpenDaysAhead: dto.bookingOpenDaysAhead }
            : {}),
          ...(dto.bookingCloseMinutesBefore !== undefined
            ? { bookingCloseMinutesBefore: dto.bookingCloseMinutesBefore }
            : {}),
          ...(dto.cancelFreeCutoffMinutes !== undefined
            ? { cancelFreeCutoffMinutes: dto.cancelFreeCutoffMinutes }
            : {}),
          ...(dto.jitsiJoinOpenMinutesBefore !== undefined
            ? { jitsiJoinOpenMinutesBefore: dto.jitsiJoinOpenMinutesBefore }
            : {}),
          ...(dto.jitsiJoinCloseMinutesAfter !== undefined
            ? { jitsiJoinCloseMinutesAfter: dto.jitsiJoinCloseMinutesAfter }
            : {}),
          updatedByUserId: actor.id,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ACADEMY_CONFIG_UPDATED',
          entityType: 'ACADEMY_CONFIG',
          entityId: updated.id,
          metadata: { changes: dto as unknown as Prisma.InputJsonValue },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }
}
