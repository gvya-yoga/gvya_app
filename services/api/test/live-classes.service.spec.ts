import { ConfigService } from '@nestjs/config';
import {
  ClassMode,
  ClassSessionStatus,
  LiveRoomStatus,
  RecordingAccessScope,
  RecordingStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { generateKeyPairSync } from 'node:crypto';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';
import { DomainErrorCode } from '../src/common/errors/domain-exception';
import type { AppEnv } from '../src/config/env.schema';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../src/modules/academy-config/academy-config.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { JitsiTokenService } from '../src/modules/live-classes/jitsi-token.service';
import { LiveClassesService } from '../src/modules/live-classes/live-classes.service';
import {
  RecordingIngestionError,
  RecordingsService,
} from '../src/modules/live-classes/recordings.service';
import { S3StorageService } from '../src/modules/storage/s3-storage.service';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const TEST_PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const TEST_APP_ID = 'vpaas-magic-cookie-unit-tenant';
const TEST_KID = `${TEST_APP_ID}/key-1`;

const customer: AuthenticatedUser = {
  id: '11111111-1111-1111-1111-111111111111',
  externalAuthId: 'fb-cust',
  email: 'cust@example.invalid',
  fullName: 'Customer Test',
  role: UserRole.CUSTOMER,
  status: UserStatus.ACTIVE,
};

const suspendedCustomer: AuthenticatedUser = {
  ...customer,
  id: '22222222-2222-2222-2222-222222222222',
  status: UserStatus.SUSPENDED,
};

const instructor: AuthenticatedUser = {
  id: '33333333-3333-3333-3333-333333333333',
  externalAuthId: 'fb-inst',
  email: 'inst@example.invalid',
  fullName: 'Instructor Test',
  role: UserRole.INSTRUCTOR,
  status: UserStatus.ACTIVE,
};

const otherInstructor: AuthenticatedUser = {
  ...instructor,
  id: '44444444-4444-4444-4444-444444444444',
  externalAuthId: 'fb-inst-2',
};

describe('LiveClassesService & RecordingsService (security, auth & JaaS unit tests)', () => {
  const now = Date.now();
  const liveSession = {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    instructorId: instructor.id,
    mode: ClassMode.ONLINE,
    status: ClassSessionStatus.PUBLISHED,
    startsAtUtc: new Date(now - 5 * 60_000),
    endsAtUtc: new Date(now + 55 * 60_000),
    template: { title: 'Morning Hatha Live' },
    liveRoom: {
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      sessionId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      roomSlug: 'gvya-room-abc123',
      status: LiveRoomStatus.SCHEDULED,
      recordingEnabled: false,
      recordingConsentNotice: null,
      openedAtUtc: null,
      endedAtUtc: null,
    },
  };

  function makeJitsiConfig(overrides: Record<string, unknown> = {}) {
    const map: Record<string, unknown> = {
      NODE_ENV: 'test',
      JITSI_PROVIDER: 'JAAS',
      JITSI_SERVER_URL: 'https://8x8.vc',
      JITSI_DOMAIN: '8x8.vc',
      JITSI_APP_ID: TEST_APP_ID,
      JITSI_JWT_ALGORITHM: 'RS256',
      JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
      JITSI_JWT_KID: TEST_KID,
      JITSI_JWT_ISSUER: 'chat',
      JITSI_WEBHOOK_AUTH_TOKEN: 'test-webhook-auth-token',
      JITSI_WEBHOOK_SECRET: '',
      JITSI_WEBHOOK_TOLERANCE_SECONDS: 300,
      JITSI_TOKEN_TTL_SECONDS: 3600,
      JITSI_DEFAULT_JOIN_OPEN_MINUTES_BEFORE: 15,
      JITSI_DEFAULT_JOIN_CLOSE_MINUTES_AFTER: 30,
      JAAS_RECORDING_DOWNLOAD_ALLOWED_HOSTS: '',
      RECORDING_DEFAULT_RETENTION_DAYS: 90,
      RECORDING_INGEST_MAX_RETRIES: 0,
      ...overrides,
    };
    return {
      get: (k: string) => map[k],
    } as unknown as ConfigService<AppEnv, true>;
  }

  function makeLiveClassesService(prisma: PrismaService, configOverrides: Record<string, unknown> = {}) {
    const cfg = makeJitsiConfig(configOverrides);
    const recordings = new RecordingsService(
      prisma,
      { isConfigured: () => true } as unknown as S3StorageService,
      { record: jest.fn() } as unknown as AuditService,
      cfg,
    );
    return new LiveClassesService(
      prisma,
      {
        getConfig: jest.fn().mockResolvedValue({
          jitsiJoinOpenMinutesBefore: 15,
          jitsiJoinCloseMinutesAfter: 30,
        }),
      } as unknown as AcademyConfigService,
      new JitsiTokenService(cfg),
      recordings,
      { record: jest.fn() } as unknown as AuditService,
    );
  }

  it('exposes safe non-secret provider status metadata', async () => {
    const svc = makeLiveClassesService({} as PrismaService);
    const status = await svc.getProviderStatus();
    expect(status).toEqual({
      provider: 'JAAS',
      jitsiConfigured: true,
      algorithm: 'RS256',
      serverUrl: 'https://8x8.vc',
      appIdConfigured: true,
      kidConfigured: true,
      privateKeyConfigured: true,
      webhookConfigured: true,
      webhookAuthMode: 'AUTHORIZATION_HEADER',
    });
    expect(JSON.stringify(status)).not.toContain('test-webhook-auth-token');
    expect(JSON.stringify(status)).not.toContain('BEGIN PRIVATE KEY');
  });

  it('rejects suspended customer from receiving a meeting token', async () => {
    const prisma = { classSession: { findUnique: jest.fn() } } as unknown as PrismaService;
    const svc = makeLiveClassesService(prisma);

    await expect(svc.issueCustomerJoinToken(liveSession.id, suspendedCustomer)).rejects.toMatchObject({
      code: DomainErrorCode.FORBIDDEN,
    });
  });

  it('rejects unbooked customer from joining live class', async () => {
    const prisma = {
      classSession: { findUnique: jest.fn().mockResolvedValue(liveSession) },
      booking: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const svc = makeLiveClassesService(prisma);

    await expect(svc.issueCustomerJoinToken(liveSession.id, customer)).rejects.toMatchObject({
      code: DomainErrorCode.LIVE_CLASS_NOT_BOOKED,
    });
  });

  it('rejects unassigned instructor from hosting another instructor session', async () => {
    const prisma = {
      classSession: { findUnique: jest.fn().mockResolvedValue(liveSession) },
    } as unknown as PrismaService;
    const svc = makeLiveClassesService(prisma);

    await expect(
      svc.issueInstructorJoinToken(liveSession.id, otherInstructor),
    ).rejects.toMatchObject({ code: DomainErrorCode.FORBIDDEN });
  });

  it('never touches database or marks attendance when webhook auth fails', async () => {
    const jaasWebhookCreate = jest.fn();
    const attendanceUpsert = jest.fn();
    const prisma = {
      jaasWebhookEvent: { findUnique: jest.fn(), create: jaasWebhookCreate },
      attendance: { upsert: attendanceUpsert },
    } as unknown as PrismaService;
    const svc = makeLiveClassesService(prisma);

    const payload = {
      idempotencyKey: 'evt-unauth-1',
      eventType: 'PARTICIPANT_JOINED',
      fqn: `${TEST_APP_ID}/gvya-room-abc123`,
      data: { id: customer.id },
    };

    await expect(
      svc.handleWebhook(
        Buffer.from(JSON.stringify(payload)),
        { authorizationHeader: 'Bearer wrong-token' },
        payload,
      ),
    ).rejects.toMatchObject({ code: DomainErrorCode.WEBHOOK_SIGNATURE_INVALID });

    expect(jaasWebhookCreate).not.toHaveBeenCalled();
    expect(attendanceUpsert).not.toHaveBeenCalled();
  });

  it('rejects expired recording playback with RECORDING_EXPIRED and logs denial', async () => {
    const accessLogCreate = jest.fn().mockResolvedValue({});
    const prisma = {
      classRecording: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rec-1',
          sessionId: liveSession.id,
          accessScope: RecordingAccessScope.BOOKED_CUSTOMERS_ONLY,
          status: RecordingStatus.READY,
          availableFromUtc: new Date(now - 86_400_000),
          expiresAtUtc: new Date(now - 1000),
          session: { instructorId: instructor.id, startsAtUtc: liveSession.startsAtUtc },
          storageObject: { bucket: 'b', objectKey: 'k', contentType: 'video/mp4' },
        }),
      },
      booking: { findFirst: jest.fn().mockResolvedValue({ id: 'bk-1' }) },
      recordingAccessLog: { create: accessLogCreate },
    } as unknown as PrismaService;

    const svc = new RecordingsService(
      prisma,
      { isConfigured: () => true } as unknown as S3StorageService,
      { record: jest.fn() } as unknown as AuditService,
      makeJitsiConfig(),
    );

    await expect(svc.getAuthorizedPlaybackUrl('rec-1', customer)).rejects.toMatchObject({
      code: DomainErrorCode.RECORDING_EXPIRED,
    });
    expect(accessLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          granted: false,
          denyReason: 'RECORDING_EXPIRED',
        }),
      }),
    );
  });

  it('rejects unbooked customer recording playback with FORBIDDEN', async () => {
    const accessLogCreate = jest.fn().mockResolvedValue({});
    const prisma = {
      classRecording: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rec-2',
          sessionId: liveSession.id,
          accessScope: RecordingAccessScope.BOOKED_CUSTOMERS_ONLY,
          status: RecordingStatus.READY,
          availableFromUtc: new Date(now - 86_400_000),
          expiresAtUtc: new Date(now + 86_400_000),
          session: { instructorId: instructor.id, startsAtUtc: liveSession.startsAtUtc },
          storageObject: { bucket: 'b', objectKey: 'k', contentType: 'video/mp4' },
        }),
      },
      booking: { findFirst: jest.fn().mockResolvedValue(null) },
      recordingAccessLog: { create: accessLogCreate },
    } as unknown as PrismaService;

    const svc = new RecordingsService(
      prisma,
      { isConfigured: () => true } as unknown as S3StorageService,
      { record: jest.fn() } as unknown as AuditService,
      makeJitsiConfig(),
    );

    await expect(svc.getAuthorizedPlaybackUrl('rec-2', customer)).rejects.toMatchObject({
      code: DomainErrorCode.FORBIDDEN,
    });
    expect(accessLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          granted: false,
          denyReason: 'BOOKING_REQUIRED',
        }),
      }),
    );
  });

  it('blocks disallowed SSRF hosts and embedded credentials for RECORDING_UPLOADED links', async () => {
    const prisma = { classRecording: { findUnique: jest.fn() } } as unknown as PrismaService;
    const svc = new RecordingsService(
      prisma,
      { isConfigured: () => true, maxUploadBytes: 1024 * 1024 } as unknown as S3StorageService,
      { record: jest.fn() } as unknown as AuditService,
      makeJitsiConfig({ NODE_ENV: 'production' }),
    );

    for (const badUrl of [
      'http://169.254.169.254/latest/meta-data/',
      'https://evil-8x8.vc/recording.mp4',
      'https://user:pass@8x8.vc/recording.mp4',
      'http://8x8.vc/recording.mp4',
      'file:///etc/passwd',
    ]) {
      await expect(
        svc.ingestFromJaasWebhook({
          externalRecordingId: 'rec-ssrf-test',
          sessionId: liveSession.id,
          liveRoomId: liveSession.liveRoom.id,
          ownerUserId: instructor.id,
          sessionTitle: 'SSRF Test',
          preAuthenticatedLink: badUrl,
          recordedAtUtc: new Date(),
        }),
      ).rejects.toBeInstanceOf(RecordingIngestionError);
    }
  });

  it('rejects illegal recording status transitions (DELETED -> READY and READY without storageObject)', async () => {
    const prisma = {
      classRecording: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'rec-del',
            sessionId: liveSession.id,
            status: RecordingStatus.DELETED,
            storageObjectId: 'so-1',
            session: { id: liveSession.id, instructorId: instructor.id },
          })
          .mockResolvedValueOnce({
            id: 'rec-nostore',
            sessionId: liveSession.id,
            status: RecordingStatus.PROCESSING,
            storageObjectId: null,
            session: { id: liveSession.id, instructorId: instructor.id },
          }),
      },
    } as unknown as PrismaService;

    const svc = new RecordingsService(
      prisma,
      { isConfigured: () => true } as unknown as S3StorageService,
      { record: jest.fn() } as unknown as AuditService,
      makeJitsiConfig(),
    );

    await expect(
      svc.updateRecordingStatus('rec-del', { status: RecordingStatus.READY }, instructor),
    ).rejects.toMatchObject({ code: DomainErrorCode.CONFLICT });

    await expect(
      svc.updateRecordingStatus('rec-nostore', { status: RecordingStatus.READY }, instructor),
    ).rejects.toMatchObject({ code: DomainErrorCode.VALIDATION_ERROR });
  });
});
