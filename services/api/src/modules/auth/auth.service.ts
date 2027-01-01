import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole, UserStatus } from '@prisma/client';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FirebaseAdminService } from './firebase-admin.service';

@Injectable()
export class AuthService {
  private readonly adminBootstrapEmails: Set<string>;

  constructor(
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    config: ConfigService<AppEnv, true>,
  ) {
    const raw = config.get('ADMIN_BOOTSTRAP_EMAILS', { infer: true }) || '';
    this.adminBootstrapEmails = new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0),
    );
  }

  async authenticateBearerToken(idToken: string, requestId?: string): Promise<AuthenticatedUser> {
    const decoded = await this.firebaseAdmin.verifyIdToken(idToken);
    return this.resolveOrProvisionUser(decoded, requestId);
  }

  /**
   * Maps a verified Firebase ID token to an internal PostgreSQL User record.
   * New accounts are ALWAYS provisioned as CUSTOMER — never trusting client roles or claims.
   */
  async resolveOrProvisionUser(
    decoded: DecodedIdToken,
    requestId?: string,
  ): Promise<AuthenticatedUser> {
    const uid = decoded.uid;
    const normalizedEmail = decoded.email ? decoded.email.trim().toLowerCase() : null;

    let user = await this.prisma.user.findUnique({
      where: { externalAuthId: uid },
      select: {
        id: true,
        externalAuthId: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      const displayName =
        typeof decoded.name === 'string' && decoded.name.trim().length > 0
          ? decoded.name.trim().slice(0, 200)
          : normalizedEmail?.split('@')[0] || 'GVYA Member';
      const isAllowlistedAdmin =
        normalizedEmail !== null && this.adminBootstrapEmails.has(normalizedEmail);
      const initialRole = isAllowlistedAdmin ? UserRole.ADMIN : UserRole.CUSTOMER;

      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            externalAuthId: uid,
            email: normalizedEmail,
            emailVerified: Boolean(decoded.email_verified),
            phone: typeof decoded.phone_number === 'string' ? decoded.phone_number : null,
            fullName: displayName,
            role: initialRole,
            status: UserStatus.ACTIVE,
          },
          select: {
            id: true,
            externalAuthId: true,
            email: true,
            fullName: true,
            role: true,
            status: true,
          },
        });

        await this.audit.record(
          {
            actorUserId: created.id,
            actorRole: created.role,
            action: isAllowlistedAdmin
              ? 'USER_PROVISIONED_ADMIN_ALLOWLIST'
              : 'USER_PROVISIONED',
            entityType: 'USER',
            entityId: created.id,
            metadata: { provider: 'firebase', emailVerified: Boolean(decoded.email_verified) },
            requestId: requestId ?? null,
          },
          tx,
        );

        return created;
      });
    } else if (
      normalizedEmail !== null &&
      this.adminBootstrapEmails.has(normalizedEmail) &&
      user.role !== UserRole.ADMIN
    ) {
      user = await this.prisma.$transaction(async (tx) => {
        const promoted = await tx.user.update({
          where: { id: user!.id },
          data: { role: UserRole.ADMIN },
          select: {
            id: true,
            externalAuthId: true,
            email: true,
            fullName: true,
            role: true,
            status: true,
          },
        });
        await this.audit.record(
          {
            actorUserId: promoted.id,
            actorRole: promoted.role,
            action: 'USER_PROMOTED_ADMIN_ALLOWLIST',
            entityType: 'USER',
            entityId: promoted.id,
            metadata: { previousRole: user!.role },
            requestId: requestId ?? null,
          },
          tx,
        );
        return promoted;
      });
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Account is not active.',
        HttpStatus.FORBIDDEN,
      );
    }

    return user;
  }
}
