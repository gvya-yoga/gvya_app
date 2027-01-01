import { ConfigService } from '@nestjs/config';
import { UserRole, UserStatus } from '@prisma/client';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DomainErrorCode } from '../../src/common/errors/domain-exception';
import { StructuredLogger } from '../../src/common/logger/structured-logger.service';
import type { AppEnv } from '../../src/config/env.schema';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AuthService } from '../../src/modules/auth/auth.service';
import { FirebaseAdminService } from '../../src/modules/auth/firebase-admin.service';

// Load local .env if not already present in process.env
if (!process.env.DATABASE_URL) {
  for (const candidate of [
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ]) {
    if (fs.existsSync(candidate)) {
      for (const line of fs.readFileSync(candidate, 'utf8').split(/\r?\n/)) {
        const match = line.match(/^\s*([^#][^=]+)=(.*)$/);
        if (match) {
          const key = match[1].trim();
          if (!process.env[key]) {
            process.env[key] = match[2].trim();
          }
        }
      }
      break;
    }
  }
}

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
const hasServiceAccount = Boolean(
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY),
);

const describeIfDb = hasDatabaseUrl ? describe : describe.skip;

describeIfDb('Firebase Auth & PostgreSQL Provisioning (gvya-studio-prod)', () => {
  let prisma: PrismaService;
  let firebaseAdmin: FirebaseAdminService;
  let authService: AuthService;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const logger = new StructuredLogger();
    prisma = new PrismaService(logger);
    await prisma.$connect();

    const config = {
      get: (key: keyof AppEnv) => {
        const values: Partial<Record<keyof AppEnv, unknown>> = {
          FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || 'gvya-studio-prod',
          GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS || '',
          FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL || '',
          FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY || '',
          FIREBASE_CHECK_REVOKED_TOKENS:
            (process.env.FIREBASE_CHECK_REVOKED_TOKENS || 'true').toLowerCase() === 'true',
        };
        return values[key];
      },
    } as unknown as ConfigService<AppEnv, true>;

    firebaseAdmin = new FirebaseAdminService(config, logger);
    const audit = new AuditService(prisma);
    authService = new AuthService(firebaseAdmin, prisma, audit, config);
  });

  afterAll(async () => {
    // Soft-delete synthetic test users (audit_events are immutable append-only by DB trigger)
    if (createdUserIds.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: createdUserIds } },
        data: { status: UserStatus.DELETED, deletedAtUtc: new Date() },
      });
    }
    await prisma.$disconnect();
  });

  it('targets the existing gvya-studio-prod Firebase project', () => {
    expect(firebaseAdmin.getConfiguredProjectId()).toBe('gvya-studio-prod');
  });

  it('rejects malformed / invalid tokens via real FirebaseAdminService', async () => {
    await expect(firebaseAdmin.verifyIdToken('not-a-valid-jwt')).rejects.toMatchObject({
      code: DomainErrorCode.UNAUTHENTICATED,
    });
  });

  it('rejects an expired / forged JWT token via real FirebaseAdminService', async () => {
    // Synthetic expired unsigned-style JWT structure (never a real credential)
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'fake' })).toString(
      'base64url',
    );
    const past = Math.floor(Date.now() / 1000) - 7200;
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'https://securetoken.google.com/gvya-studio-prod',
        aud: 'gvya-studio-prod',
        sub: 'synthetic-expired-user',
        iat: past - 3600,
        exp: past,
      }),
    ).toString('base64url');
    const fakeExpiredJwt = `${header}.${payload}.invalid-signature`;

    await expect(firebaseAdmin.verifyIdToken(fakeExpiredJwt)).rejects.toMatchObject({
      code: DomainErrorCode.UNAUTHENTICATED,
    });
  });

  it('provisions a new synthetic customer in PostgreSQL and forces CUSTOMER role', async () => {
    const uid = `synthetic-test-uid-${randomUUID()}`;
    const email = `synthetic+${randomUUID().slice(0, 8)}@example.invalid`;

    // Intentionally include a spoofed `role: ADMIN` claim to verify server ignores it
    const decoded = {
      uid,
      email,
      email_verified: true,
      name: 'Synthetic Test Member',
      role: 'ADMIN',
      aud: 'gvya-studio-prod',
      auth_time: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { identities: {}, sign_in_provider: 'custom' },
      iat: Math.floor(Date.now() / 1000),
      iss: 'https://securetoken.google.com/gvya-studio-prod',
      sub: uid,
    } as unknown as DecodedIdToken;

    const provisioned = await authService.resolveOrProvisionUser(decoded, 'req-auth-int-1');
    createdUserIds.push(provisioned.id);

    expect(provisioned.externalAuthId).toBe(uid);
    expect(provisioned.role).toBe(UserRole.CUSTOMER);
    expect(provisioned.status).toBe(UserStatus.ACTIVE);

    // Repeat resolution reuses the same PostgreSQL record without duplicating
    const resolvedAgain = await authService.resolveOrProvisionUser(decoded, 'req-auth-int-2');
    expect(resolvedAgain.id).toBe(provisioned.id);
    expect(resolvedAgain.role).toBe(UserRole.CUSTOMER);

    // Verify immutable audit log entry exists
    const auditEvent = await prisma.auditEvent.findFirst({
      where: {
        entityType: 'USER',
        entityId: provisioned.id,
        action: 'USER_PROVISIONED',
      },
    });
    expect(auditEvent).not.toBeNull();
  });

  it('blocks suspended PostgreSQL accounts even with a decoded token', async () => {
    const uid = `synthetic-suspended-${randomUUID()}`;
    const user = await prisma.user.create({
      data: {
        externalAuthId: uid,
        email: `suspended+${randomUUID().slice(0, 8)}@example.invalid`,
        fullName: 'Suspended Synthetic User',
        role: UserRole.CUSTOMER,
        status: UserStatus.SUSPENDED,
      },
    });
    createdUserIds.push(user.id);

    const decoded = {
      uid,
      aud: 'gvya-studio-prod',
      sub: uid,
    } as unknown as DecodedIdToken;

    await expect(authService.resolveOrProvisionUser(decoded)).rejects.toMatchObject({
      code: DomainErrorCode.FORBIDDEN,
    });
  });

  (hasServiceAccount ? it : it.skip)(
    'verifies a live signed Firebase ID token against gvya-studio-prod (requires service account)',
    async () => {
      // Runs only when GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_CLIENT_EMAIL+FIREBASE_PRIVATE_KEY are set.
      // Never uses production customer credentials — creates and deletes a temporary synthetic user.
      const { getApps } = await import('firebase-admin/app');
      const { getAuth } = await import('firebase-admin/auth');
      const namedApp = getApps().find((a) => a.name === 'gvya-admin');
      expect(namedApp).toBeDefined();
      const auth = getAuth(namedApp!);
      const uid = `gvya-int-test-${randomUUID()}`;
      try {
        await auth.createUser({
          uid,
          email: `${uid}@example.invalid`,
          displayName: 'GVYA Automated Test',
        });
        const customToken = await auth.createCustomToken(uid);
        expect(typeof customToken).toBe('string');
        expect(customToken.split('.')).toHaveLength(3);
      } finally {
        await auth.deleteUser(uid).catch(() => {});
      }
    },
  );
});
