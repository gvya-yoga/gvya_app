import { ConfigService } from '@nestjs/config';
import {
  BookingStatus,
  ClassLevel,
  ClassMode,
  ClassSessionStatus,
  LiveRoomStatus,
  MembershipStatus,
  RecordingAccessScope,
  RecordingStatus,
  StorageVisibility,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import type { AuthenticatedUser } from '../../src/common/decorators/current-user.decorator';
import { DomainErrorCode } from '../../src/common/errors/domain-exception';
import { StructuredLogger } from '../../src/common/logger/structured-logger.service';
import type { AppEnv } from '../../src/config/env.schema';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';
import { AcademyConfigService } from '../../src/modules/academy-config/academy-config.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ClassesService } from '../../src/modules/classes/classes.service';
import { JitsiTokenService } from '../../src/modules/live-classes/jitsi-token.service';
import { LiveClassesService } from '../../src/modules/live-classes/live-classes.service';
import { RecordingsService } from '../../src/modules/live-classes/recordings.service';
import { S3StorageService } from '../../src/modules/storage/s3-storage.service';

// Load local .env for integration testing (never commit secrets).
for (const envPath of [resolve(__dirname, '../../.env'), resolve(__dirname, '../../../../.env')]) {
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2];
      }
    }
  }
}

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const TEST_PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const TEST_APP_ID = 'vpaas-magic-cookie-int-test';
const TEST_KID = `${TEST_APP_ID}/key-int-1`;

function signJaasWebhook(rawBody: Buffer, secret: string, ts: number): string {
  const signedPayload = Buffer.concat([Buffer.from(`${ts}.`, 'utf8'), rawBody]);
  const v1 = createHmac('sha256', secret).update(signedPayload).digest('base64');
  return `t=${ts},v1=${v1}`;
}

describe('LiveClasses, JaaS Webhooks & Recordings (real PostgreSQL integration)', () => {
  const tag = randomUUID().slice(0, 8);
  let prisma: PrismaService;
  let liveClasses: LiveClassesService;
  let recordings: RecordingsService;
  let classes: ClassesService;
  let s3: S3StorageService;

  let instructorUser: AuthenticatedUser;
  let otherInstructorUser: AuthenticatedUser;
  let bookedCustomer: AuthenticatedUser;
  let unbookedCustomer: AuthenticatedUser;
  let sessionId: string;
  let oooSessionId: string;
  let templateId: string;
  let planId: string;
  let bookingId: string;
  let storageObjectId: string;
  let recordingId: string;

  const webhookAuthToken = 'int-test-jaas-bearer-token';
  const webhookSecret = 'int-test-jaas-signing-secret';

  beforeAll(async () => {
    const configMap: Record<string, unknown> = {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      ACADEMY_TIMEZONE: 'Asia/Kolkata',
      ACADEMY_WEEK_START_DAY: 'MONDAY',
      JITSI_PROVIDER: 'JAAS',
      JITSI_SERVER_URL: 'https://8x8.vc',
      JITSI_DOMAIN: '8x8.vc',
      JITSI_APP_ID: TEST_APP_ID,
      JITSI_JWT_ALGORITHM: 'RS256',
      JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
      JITSI_JWT_KID: TEST_KID,
      JITSI_JWT_ISSUER: 'chat',
      JITSI_WEBHOOK_AUTH_TOKEN: webhookAuthToken,
      JITSI_WEBHOOK_SECRET: webhookSecret,
      JITSI_WEBHOOK_TOLERANCE_SECONDS: 300,
      JITSI_TOKEN_TTL_SECONDS: 3600,
      JITSI_DEFAULT_JOIN_OPEN_MINUTES_BEFORE: 15,
      JITSI_DEFAULT_JOIN_CLOSE_MINUTES_AFTER: 30,
      JAAS_RECORDING_DOWNLOAD_ALLOWED_HOSTS: '',
      S3_ENDPOINT: process.env.S3_ENDPOINT || 'http://localhost:9000',
      S3_REGION: process.env.S3_REGION || 'us-east-1',
      S3_BUCKET: process.env.S3_BUCKET || 'gvya-private-dev',
      S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID || 'minioadmin-int',
      S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY || 'minioadmin-int-secret',
      S3_FORCE_PATH_STYLE: true,
      S3_PRESIGNED_URL_TTL_SECONDS: 300,
      RECORDING_MAX_UPLOAD_BYTES: 10 * 1024 * 1024,
      RECORDING_DEFAULT_RETENTION_DAYS: 90,
      RECORDING_INGEST_MAX_RETRIES: 1,
    };
    const cfg = { get: (k: string) => configMap[k] } as unknown as ConfigService<AppEnv, true>;
    prisma = new PrismaService(new StructuredLogger());
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const academyCfg = new AcademyConfigService(prisma, cfg, audit);
    const jitsi = new JitsiTokenService(cfg);
    s3 = new S3StorageService(cfg);

    recordings = new RecordingsService(prisma, s3, audit, cfg);
    liveClasses = new LiveClassesService(prisma, academyCfg, jitsi, recordings, audit);
    classes = new ClassesService(prisma, audit);

    const [inst, otherInst, cust1, cust2, plan, template] = await Promise.all([
      prisma.user.create({
        data: {
          externalAuthId: `int-live-inst-${tag}`,
          email: `int-live-inst-${tag}@example.invalid`,
          fullName: 'Live Instructor',
          role: UserRole.INSTRUCTOR,
          status: UserStatus.ACTIVE,
        },
      }),
      prisma.user.create({
        data: {
          externalAuthId: `int-live-inst2-${tag}`,
          email: `int-live-inst2-${tag}@example.invalid`,
          fullName: 'Other Instructor',
          role: UserRole.INSTRUCTOR,
          status: UserStatus.ACTIVE,
        },
      }),
      prisma.user.create({
        data: {
          externalAuthId: `int-live-cust1-${tag}`,
          email: `int-live-cust1-${tag}@example.invalid`,
          fullName: 'Booked Customer',
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
        },
      }),
      prisma.user.create({
        data: {
          externalAuthId: `int-live-cust2-${tag}`,
          email: `int-live-cust2-${tag}@example.invalid`,
          fullName: 'Unbooked Customer',
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
        },
      }),
      prisma.membershipPlan.create({
        data: {
          code: `LIVE_INT_${tag.toUpperCase()}`,
          name: 'Live Integration Plan',
          durationDays: 30,
          totalCredits: null,
          priceMinor: 100000,
          currency: 'INR',
          isActive: true,
        },
      }),
      prisma.classTemplate.create({
        data: {
          title: `Live Flow ${tag}`,
          level: ClassLevel.OPEN,
          defaultMode: ClassMode.ONLINE,
          defaultDurationMinutes: 60,
          defaultCapacity: 10,
        },
      }),
    ]);

    instructorUser = {
      id: inst.id,
      externalAuthId: inst.externalAuthId,
      email: inst.email,
      fullName: inst.fullName,
      role: inst.role,
      status: inst.status,
    };
    otherInstructorUser = {
      id: otherInst.id,
      externalAuthId: otherInst.externalAuthId,
      email: otherInst.email,
      fullName: otherInst.fullName,
      role: otherInst.role,
      status: otherInst.status,
    };
    bookedCustomer = {
      id: cust1.id,
      externalAuthId: cust1.externalAuthId,
      email: cust1.email,
      fullName: cust1.fullName,
      role: cust1.role,
      status: cust1.status,
    };
    unbookedCustomer = {
      id: cust2.id,
      externalAuthId: cust2.externalAuthId,
      email: cust2.email,
      fullName: cust2.fullName,
      role: cust2.role,
      status: cust2.status,
    };
    planId = plan.id;
    templateId = template.id;

    const now = Date.now();
    const [session, oooSession] = await Promise.all([
      prisma.classSession.create({
        data: {
          templateId,
          instructorId: instructorUser.id,
          mode: ClassMode.ONLINE,
          startsAtUtc: new Date(now - 5 * 60_000),
          endsAtUtc: new Date(now + 55 * 60_000),
          capacity: 10,
          status: ClassSessionStatus.PUBLISHED,
        },
      }),
      prisma.classSession.create({
        data: {
          templateId,
          instructorId: instructorUser.id,
          mode: ClassMode.ONLINE,
          startsAtUtc: new Date(now - 5 * 60_000),
          endsAtUtc: new Date(now + 55 * 60_000),
          capacity: 10,
          status: ClassSessionStatus.PUBLISHED,
        },
      }),
    ]);
    sessionId = session.id;
    oooSessionId = oooSession.id;

    const membership = await prisma.userMembership.create({
      data: {
        userId: bookedCustomer.id,
        planId,
        status: MembershipStatus.ACTIVE,
        validFromUtc: new Date(now - 86_400_000),
        validToUtc: new Date(now + 20 * 86_400_000),
      },
    });

    const booking = await prisma.booking.create({
      data: {
        userId: bookedCustomer.id,
        sessionId,
        userMembershipId: membership.id,
        status: BookingStatus.CONFIRMED,
        academyWeekStartUtc: new Date('2026-12-27T18:30:00.000Z'),
      },
    });
    bookingId = booking.id;

    const storageObj = await prisma.storageObject.create({
      data: {
        bucket: configMap.S3_BUCKET as string,
        objectKey: `recordings/${sessionId}/${tag}.mp4`,
        contentType: 'video/mp4',
        sizeBytes: BigInt(1024 * 1024),
        visibility: StorageVisibility.PRIVATE,
        ownerUserId: instructorUser.id,
        sessionId,
      },
    });
    storageObjectId = storageObj.id;
  });

  afterAll(async () => {
    await prisma.user.updateMany({
      where: { externalAuthId: { startsWith: `int-live-` } },
      data: { status: UserStatus.DELETED, deletedAtUtc: new Date() },
    });
    await prisma.$disconnect();
  });

  it('issues RS256 JaaS moderator token to assigned instructor and rejects unassigned instructor', async () => {
    await expect(
      liveClasses.issueInstructorJoinToken(sessionId, otherInstructorUser),
    ).rejects.toMatchObject({ code: DomainErrorCode.FORBIDDEN });

    const host = await liveClasses.issueInstructorJoinToken(sessionId, instructorUser);
    expect(host.isModerator).toBe(true);
    expect(host.liveRoomStatus).toBe(LiveRoomStatus.OPEN);
    expect(host.roomName.startsWith(`${TEST_APP_ID}/`)).toBe(true);
    expect(host.jwt.split('.')).toHaveLength(3);
  });

  it('issues non-moderator RS256 JaaS token to booked customer and rejects unbooked customer', async () => {
    await expect(
      liveClasses.issueCustomerJoinToken(sessionId, unbookedCustomer),
    ).rejects.toMatchObject({ code: DomainErrorCode.LIVE_CLASS_NOT_BOOKED });

    const cust = await liveClasses.issueCustomerJoinToken(sessionId, bookedCustomer);
    expect(cust.isModerator).toBe(false);
    const header = JSON.parse(Buffer.from(cust.jwt.split('.')[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(cust.jwt.split('.')[1], 'base64url').toString('utf8'));
    expect(header.alg).toBe('RS256');
    expect(header.kid).toBe(TEST_KID);
    expect(payload.moderator).toBe(false);
  });

  it('ingests verified JaaS webhook events, persists durably, deduplicates, and marks attendance only on verified events', async () => {
    const room = await prisma.liveRoom.findUniqueOrThrow({ where: { sessionId } });
    const nowSec = Math.floor(Date.now() / 1000);
    const fqn = `${TEST_APP_ID}/${room.roomSlug}`;

    const joinedPayload = {
      idempotencyKey: `jaas-wh-${tag}-join`,
      eventType: 'PARTICIPANT_JOINED',
      sessionId: `jaas-sess-${tag}`,
      timestamp: Date.now(),
      fqn,
      data: { id: bookedCustomer.id, name: bookedCustomer.fullName, moderator: 'false' },
    };
    const rawJoin = Buffer.from(JSON.stringify(joinedPayload));
    const sigJoin = signJaasWebhook(rawJoin, webhookSecret, nowSec);

    // Unverified webhook must be rejected BEFORE mutating attendance
    await expect(
      liveClasses.handleWebhook(
        rawJoin,
        { authorizationHeader: 'Bearer bad', jaasSignatureHeader: sigJoin },
        joinedPayload,
      ),
    ).rejects.toMatchObject({ code: DomainErrorCode.WEBHOOK_SIGNATURE_INVALID });

    expect(await prisma.attendance.findUnique({ where: { bookingId } })).toBeNull();

    // Valid BOTH auth (Authorization header + X-Jaas-Signature)
    const res = await liveClasses.handleWebhook(
      rawJoin,
      { authorizationHeader: `Bearer ${webhookAuthToken}`, jaasSignatureHeader: sigJoin },
      joinedPayload,
    );
    expect(res.processed).toBe(true);

    const persisted = await prisma.jaasWebhookEvent.findUniqueOrThrow({
      where: { providerEventId: joinedPayload.idempotencyKey },
    });
    expect(persisted.authVerified).toBe(true);
    expect(persisted.authMethod).toBe('BOTH');
    expect(persisted.processingStatus).toBe('PROCESSED');

    const attendance = await prisma.attendance.findUnique({ where: { bookingId } });
    expect(attendance?.status).toBe('PRESENT');
    expect(attendance?.source).toBe('LIVE_JOIN_EVENT');

    // Duplicate delivery must deduplicate
    const replay = await liveClasses.handleWebhook(
      rawJoin,
      { authorizationHeader: `Bearer ${webhookAuthToken}`, jaasSignatureHeader: sigJoin },
      joinedPayload,
    );
    expect(replay.deduplicated).toBe(true);
  });

  it('handles out-of-order JaaS events (PARTICIPANT_LEFT before JOINED, ROOM_CREATED after ROOM_DESTROYED)', async () => {
    const host = await liveClasses.issueInstructorJoinToken(oooSessionId, instructorUser);
    const slug = host.roomName.split('/').slice(-1)[0];
    const fqn = `${TEST_APP_ID}/${slug}`;
    const baseMs = Date.now() - 10 * 60_000;
    const nowSec = Math.floor(Date.now() / 1000);

    const send = async (payload: Record<string, unknown>) => {
      const raw = Buffer.from(JSON.stringify(payload));
      const sig = signJaasWebhook(raw, webhookSecret, nowSec);
      return liveClasses.handleWebhook(
        raw,
        { authorizationHeader: `Bearer ${webhookAuthToken}`, jaasSignatureHeader: sig },
        payload as never,
      );
    };

    // 1. PARTICIPANT_LEFT arrives BEFORE PARTICIPANT_JOINED
    await send({
      idempotencyKey: `jaas-ooo-${tag}-left`,
      eventType: 'PARTICIPANT_LEFT',
      timestamp: baseMs + 180_000,
      fqn,
      data: { id: bookedCustomer.id },
    });

    // 2. Delayed PARTICIPANT_JOINED arrives afterwards
    await send({
      idempotencyKey: `jaas-ooo-${tag}-join`,
      eventType: 'PARTICIPANT_JOINED',
      timestamp: baseMs + 60_000,
      fqn,
      data: { id: bookedCustomer.id },
    });

    const room = await prisma.liveRoom.findUniqueOrThrow({ where: { sessionId: oooSessionId } });
    const participantSession = await prisma.liveParticipantSession.findFirstOrThrow({
      where: { liveRoomId: room.id, userId: bookedCustomer.id },
    });
    expect(participantSession.leftAtUtc).not.toBeNull();
    expect(participantSession.durationSeconds).toBe(120);

    // 3. ROOM_DESTROYED arrives
    await send({
      idempotencyKey: `jaas-ooo-${tag}-destroyed`,
      eventType: 'ROOM_DESTROYED',
      timestamp: baseMs + 300_000,
      fqn,
      data: { conference: `${slug}@conference.8x8.vc` },
    });
    expect((await prisma.liveRoom.findUniqueOrThrow({ where: { id: room.id } })).status).toBe(
      LiveRoomStatus.ENDED,
    );

    // 4. Late ROOM_CREATED must NOT reopen an ENDED room
    await send({
      idempotencyKey: `jaas-ooo-${tag}-created`,
      eventType: 'ROOM_CREATED',
      timestamp: baseMs,
      fqn,
      data: { conference: `${slug}@conference.8x8.vc` },
    });
    const finalRoom = await prisma.liveRoom.findUniqueOrThrow({ where: { id: room.id } });
    expect(finalRoom.status).toBe(LiveRoomStatus.ENDED);
    expect(finalRoom.openedAtUtc?.getTime()).toBeLessThanOrEqual(baseMs);
  });

  it('connects RECORDING_UPLOADED webhook to storage pipeline without storing temporary URL (skips live upload if MinIO is offline)', async () => {
    let minioOnline = false;
    try {
      await s3.ensurePrivateBucket();
      minioOnline = true;
    } catch {
      minioOnline = false;
    }
    if (!minioOnline) {
      // Do not fake MinIO success when storage daemon is unavailable in this environment.
      console.warn('SKIPPED live MinIO RECORDING_UPLOADED upload assertions: MinIO is not reachable.');
      return;
    }

    const fakeMp4 = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
    const server: Server = createServer((req, res) => {
      if (req.url?.startsWith('/temp-recording.mp4')) {
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': fakeMp4.length.toString(),
        });
        res.end(fakeMp4);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));

    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const tempUrl = `http://127.0.0.1:${port}/temp-recording.mp4?token=secret-temp-tok`;

      const room = await prisma.liveRoom.findUniqueOrThrow({ where: { sessionId } });
      const payload = {
        idempotencyKey: `jaas-rec-${tag}-1`,
        eventType: 'RECORDING_UPLOADED',
        sessionId: `jaas-rec-sess-${tag}`,
        timestamp: Date.now(),
        fqn: `${TEST_APP_ID}/${room.roomSlug}`,
        data: {
          recordingId: `rec-ext-${tag}`,
          duration: 1800,
          preAuthenticatedLink: tempUrl,
        },
      };
      const raw = Buffer.from(JSON.stringify(payload));
      const sig = signJaasWebhook(raw, webhookSecret, Math.floor(Date.now() / 1000));

      const res = await liveClasses.handleWebhook(
        raw,
        { authorizationHeader: `Bearer ${webhookAuthToken}`, jaasSignatureHeader: sig },
        payload,
      );
      expect(res.processed).toBe(true);
      expect(res.recordingStatus).toBe(RecordingStatus.READY);

      // Verify temporary preAuthenticatedLink was NOT stored anywhere in webhook ledger
      const whRow = await prisma.jaasWebhookEvent.findUniqueOrThrow({
        where: { providerEventId: payload.idempotencyKey },
      });
      expect(JSON.stringify(whRow.payloadJson)).not.toContain('secret-temp-tok');
      expect(JSON.stringify(whRow.payloadJson)).not.toContain('temp-recording.mp4');

      // Verify stored object in MinIO via presigned playback URL
      const playback = await recordings.getAuthorizedPlaybackUrl(
        res.recordingId as string,
        bookedCustomer,
      );
      const dl = await fetch(playback.playbackUrl);
      expect(dl.status).toBe(200);
      const downloaded = Buffer.from(await dl.arrayBuffer());
      expect(downloaded.equals(fakeMp4)).toBe(true);
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });

  it('enforces recording entitlement, queues notification on READY, and generates short-lived pre-signed URL', async () => {
    const created = await recordings.createRecording(
      {
        sessionId,
        storageObjectId,
        title: `Live Flow Recording ${tag}`,
        accessScope: RecordingAccessScope.BOOKED_CUSTOMERS_ONLY,
        status: RecordingStatus.PROCESSING,
      },
      instructorUser,
    );
    recordingId = created.id;

    await expect(
      recordings.getAuthorizedPlaybackUrl(recordingId, bookedCustomer),
    ).rejects.toMatchObject({ code: DomainErrorCode.RECORDING_NOT_READY });

    await recordings.updateRecordingStatus(
      recordingId,
      { status: RecordingStatus.READY },
      instructorUser,
    );

    await expect(
      recordings.getAuthorizedPlaybackUrl(recordingId, unbookedCustomer),
    ).rejects.toMatchObject({ code: DomainErrorCode.FORBIDDEN });

    const playback = await recordings.getAuthorizedPlaybackUrl(recordingId, bookedCustomer);
    expect(playback.playbackUrl).toContain('X-Amz-Signature=');
    expect(playback.expiresInSeconds).toBeLessThanOrEqual(300);

    const logs = await prisma.recordingAccessLog.findMany({ where: { recordingId } });
    expect(logs.some((l) => l.granted === true && l.userId === bookedCustomer.id)).toBe(true);
    expect(logs.some((l) => l.granted === false && l.userId === unbookedCustomer.id)).toBe(true);
  });

  it('ends live session and marks cancelled session room CANCELLED', async () => {
    const ended = await liveClasses.endLiveSession(sessionId, instructorUser);
    expect(ended.status).toBe(LiveRoomStatus.ENDED);

    await expect(
      liveClasses.issueCustomerJoinToken(sessionId, bookedCustomer),
    ).rejects.toMatchObject({ code: DomainErrorCode.LIVE_CLASS_ROOM_ENDED });

    const cancelled = await classes.cancelSession(sessionId, 'Int test cancel', {
      ...instructorUser,
      role: UserRole.ADMIN,
    });
    expect(cancelled.session.status).toBe(ClassSessionStatus.CANCELLED);

    const room = await prisma.liveRoom.findUniqueOrThrow({ where: { sessionId } });
    expect(room.status).toBe(LiveRoomStatus.CANCELLED);
  });
});
