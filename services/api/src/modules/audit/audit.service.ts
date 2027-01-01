import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export interface RecordAuditParams {
  actorUserId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  requestId?: string | null;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    params: RecordAuditParams,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.auditEvent.create({
      data: {
        actorUserId: params.actorUserId ?? null,
        actorRole: params.actorRole,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        metadataJson: params.metadata ?? {},
        requestId: params.requestId ?? null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  }

  async list(params: {
    entityType?: string;
    entityId?: string;
    actorUserId?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.AuditEventWhereInput = {
      ...(params.entityType ? { entityType: params.entityType } : {}),
      ...(params.entityId ? { entityId: params.entityId } : {}),
      ...(params.actorUserId ? { actorUserId: params.actorUserId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { createdAtUtc: 'desc' },
        skip: params.skip,
        take: params.take,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    return { items, total };
  }
}
