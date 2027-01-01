import { HttpStatus, Injectable } from '@nestjs/common';
import { CreditLedgerReason, MembershipStatus, Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  AdjustCreditsDto,
  CreateMembershipPlanDto,
  GrantMembershipDto,
  ListAdminMembershipsQueryDto,
  UpdateMembershipPlanDto,
  UpdateMembershipStatusDto,
} from './memberships.dto';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listActivePlans() {
    return this.prisma.membershipPlan.findMany({
      where: { isActive: true },
      orderBy: { priceMinor: 'asc' },
    });
  }

  async listAllPlansAdmin() {
    const plans = await this.prisma.membershipPlan.findMany({
      include: {
        _count: {
          select: {
            memberships: { where: { status: MembershipStatus.ACTIVE } },
          },
        },
      },
      orderBy: [{ isActive: 'desc' }, { priceMinor: 'asc' }],
    });
    return plans.map((p) => ({
      ...p,
      activeSubscribersCount: p._count.memberships,
    }));
  }

  async listAdminMemberships(query: ListAdminMembershipsQueryDto) {
    const search = query.search?.trim();
    const where: Prisma.UserMembershipWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(search
        ? {
            OR: [
              { user: { fullName: { contains: search, mode: 'insensitive' } } },
              { user: { email: { contains: search, mode: 'insensitive' } } },
              { plan: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.userMembership.findMany({
        where,
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, status: true } },
          plan: true,
        },
        orderBy: { createdAtUtc: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.userMembership.count({ where }),
    ]);

    const withBalances = await Promise.all(
      items.map(async (m) => ({
        ...m,
        creditBalance:
          m.plan.totalCredits === null ? null : await this.getCreditBalance(m.id),
      })),
    );

    return {
      items: withBalances,
      pagination: { page: query.page, limit: query.limit, total },
    };
  }

  async getAdminMembershipDetail(membershipId: string) {
    const membership = await this.prisma.userMembership.findUnique({
      where: { id: membershipId },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, status: true } },
        plan: true,
        creditLedger: {
          include: {
            createdBy: { select: { id: true, fullName: true, role: true } },
          },
          orderBy: { createdAtUtc: 'desc' },
        },
      },
    });
    if (!membership) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Membership not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const creditBalance =
      membership.plan.totalCredits === null
        ? null
        : await this.getCreditBalance(membership.id);
    return { ...membership, creditBalance };
  }

  async updateMembershipStatus(
    membershipId: string,
    dto: UpdateMembershipStatusDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userMembership.findUnique({ where: { id: membershipId } });
      if (!existing) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Membership not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.userMembership.update({
        where: { id: membershipId },
        data: { status: dto.status },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'MEMBERSHIP_STATUS_UPDATED',
          entityType: 'USER_MEMBERSHIP',
          entityId: membershipId,
          metadata: {
            previousStatus: existing.status,
            nextStatus: dto.status,
            reason: dto.reason,
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }

  async getMyMemberships(userId: string) {
    const memberships = await this.prisma.userMembership.findMany({
      where: { userId },
      include: { plan: true },
      orderBy: { validToUtc: 'desc' },
    });

    const balances = await Promise.all(
      memberships.map(async (m) => {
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

    return balances;
  }

  async getMyCreditLedger(userId: string, membershipId: string) {
    const membership = await this.prisma.userMembership.findFirst({
      where: { id: membershipId, userId },
    });
    if (!membership) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Membership not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    return this.prisma.membershipCreditLedger.findMany({
      where: { userMembershipId: membershipId },
      orderBy: { createdAtUtc: 'desc' },
    });
  }

  async getCreditBalance(userMembershipId: string, tx?: Prisma.TransactionClient): Promise<number> {
    const db = tx ?? this.prisma;
    const agg = await db.membershipCreditLedger.aggregate({
      where: { userMembershipId },
      _sum: { delta: true },
    });
    return agg._sum.delta ?? 0;
  }

  /**
   * Finds and locks an eligible active membership covering `sessionStartUtc`.
   * Must be called inside a booking transaction AFTER locking `class_sessions`
   * to maintain canonical lock order (advisory -> class_sessions -> user_memberships).
   */
  async lockEligibleMembershipForSession(
    tx: Prisma.TransactionClient,
    userId: string,
    sessionStartUtc: Date,
  ): Promise<{ id: string; planId: string; totalCredits: number | null; creditBalance: number | null }> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; plan_id: string; total_credits: number | null }>
    >`
      SELECT um.id, um.plan_id, mp.total_credits
      FROM user_memberships um
      INNER JOIN membership_plans mp ON mp.id = um.plan_id
      WHERE um.user_id = ${userId}::uuid
        AND um.status = 'ACTIVE'
        AND um.valid_from_utc <= ${sessionStartUtc}
        AND um.valid_to_utc >= ${sessionStartUtc}
      ORDER BY um.valid_to_utc ASC
      LIMIT 1
      FOR UPDATE OF um
    `;

    const membership = rows[0];
    if (!membership) {
      throw new DomainException(
        DomainErrorCode.MEMBERSHIP_INVALID,
        'No active membership covers this session start time.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    if (membership.total_credits !== null) {
      const balance = await this.getCreditBalance(membership.id, tx);
      if (balance <= 0) {
        throw new DomainException(
          DomainErrorCode.MEMBERSHIP_INSUFFICIENT_CREDITS,
          'Active membership has no remaining class credits.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      return {
        id: membership.id,
        planId: membership.plan_id,
        totalCredits: membership.total_credits,
        creditBalance: balance,
      };
    }

    return {
      id: membership.id,
      planId: membership.plan_id,
      totalCredits: null,
      creditBalance: null,
    };
  }

  async createPlan(
    dto: CreateMembershipPlanDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.membershipPlan.create({
        data: {
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          description: dto.description ?? null,
          durationDays: dto.durationDays,
          totalCredits: dto.totalCredits ?? null,
          priceMinor: dto.priceMinor,
          currency: (dto.currency ?? 'INR').toUpperCase(),
          isActive: true,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'MEMBERSHIP_PLAN_CREATED',
          entityType: 'MEMBERSHIP_PLAN',
          entityId: plan.id,
          metadata: { code: plan.code, priceMinor: plan.priceMinor, currency: plan.currency },
          requestId: requestId ?? null,
        },
        tx,
      );

      return plan;
    });
  }

  async updatePlan(
    planId: string,
    dto: UpdateMembershipPlanDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.membershipPlan.update({
        where: { id: planId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'MEMBERSHIP_PLAN_UPDATED',
          entityType: 'MEMBERSHIP_PLAN',
          entityId: plan.id,
          metadata: { changes: dto as unknown as Prisma.InputJsonValue },
          requestId: requestId ?? null,
        },
        tx,
      );

      return plan;
    });
  }

  async grantMembership(
    dto: GrantMembershipDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [user, plan] = await Promise.all([
        tx.user.findUnique({ where: { id: dto.userId } }),
        tx.membershipPlan.findUnique({ where: { id: dto.planId } }),
      ]);

      if (!user) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Target user not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (!plan) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Membership plan not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const validFromUtc = dto.validFromUtc ? new Date(dto.validFromUtc) : new Date();
      const validToUtc = new Date(validFromUtc.getTime() + plan.durationDays * 86_400_000);

      const membership = await tx.userMembership.create({
        data: {
          userId: user.id,
          planId: plan.id,
          status: MembershipStatus.ACTIVE,
          validFromUtc,
          validToUtc,
        },
      });

      if (plan.totalCredits !== null) {
        await tx.membershipCreditLedger.create({
          data: {
            userMembershipId: membership.id,
            delta: plan.totalCredits,
            reason: CreditLedgerReason.PLAN_GRANT,
            note: dto.note,
            createdByUserId: actor.id,
          },
        });
      }

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'MEMBERSHIP_GRANTED',
          entityType: 'USER_MEMBERSHIP',
          entityId: membership.id,
          metadata: { userId: user.id, planId: plan.id, note: dto.note },
          requestId: requestId ?? null,
        },
        tx,
      );

      return membership;
    });
  }

  async adjustCredits(
    membershipId: string,
    dto: AdjustCreditsDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM user_memberships WHERE id = ${membershipId}::uuid FOR UPDATE
      `;
      if (rows.length === 0) {
        throw new DomainException(
          DomainErrorCode.RESOURCE_NOT_FOUND,
          'Membership not found.',
          HttpStatus.NOT_FOUND,
        );
      }

      const entry = await tx.membershipCreditLedger.create({
        data: {
          userMembershipId: membershipId,
          delta: dto.delta,
          reason: CreditLedgerReason.ADMIN_ADJUSTMENT,
          note: dto.note,
          createdByUserId: actor.id,
        },
      });

      const newBalance = await this.getCreditBalance(membershipId, tx);

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'MEMBERSHIP_CREDITS_ADJUSTED',
          entityType: 'USER_MEMBERSHIP',
          entityId: membershipId,
          metadata: { delta: dto.delta, newBalance, note: dto.note },
          requestId: requestId ?? null,
        },
        tx,
      );

      return { entry, newBalance };
    });
  }
}
