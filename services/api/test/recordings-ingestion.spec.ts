import { ConfigService } from '@nestjs/config';
import { RecordingStatus, StorageVisibility } from '@prisma/client';
import { createServer, type Server } from 'node:http';
import type { AppEnv } from '../src/config/env.schema';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AuditService } from '../src/modules/audit/audit.service';
import {
  RecordingIngestionError,
  RecordingsService,
} from '../src/modules/live-classes/recordings.service';
import { S3StorageService } from '../src/modules/storage/s3-storage.service';

describe('RecordingsService.ingestFromJaasWebhook (pipeline & validation unit tests)', () => {
  let server: Server;
  let baseUrl: string;
  let failOnce = false;
  const sampleMp4 = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url?.startsWith('/good.mp4')) {
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': sampleMp4.length.toString(),
        });
        res.end(sampleMp4);
        return;
      }
      if (req.url?.startsWith('/flaky.mp4')) {
        if (failOnce) {
          failOnce = false;
          res.writeHead(503);
          res.end('temporary error');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': sampleMp4.length.toString(),
        });
        res.end(sampleMp4);
        return;
      }
      if (req.url?.startsWith('/bad-mime.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html>not a video</html>');
        return;
      }
      if (req.url?.startsWith('/too-big.mp4')) {
        const big = Buffer.alloc(4096, 1);
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': big.length.toString(),
        });
        res.end(big);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function makeConfig(overrides: Record<string, unknown> = {}) {
    const map: Record<string, unknown> = {
      NODE_ENV: 'test',
      RECORDING_DEFAULT_RETENTION_DAYS: 90,
      RECORDING_INGEST_MAX_RETRIES: 2,
      JAAS_RECORDING_DOWNLOAD_ALLOWED_HOSTS: '',
      ...overrides,
    };
    return { get: (k: string) => map[k] } as unknown as ConfigService<AppEnv, true>;
  }

  function makeMockPrisma() {
    let recState: Record<string, unknown> | null = null;
    const notifications: Array<Record<string, unknown>> = [];
    const auditEvents: Array<Record<string, unknown>> = [];
    const storageObjects: Array<Record<string, unknown>> = [];

    const tx = {
      storageObject: {
        create: jest.fn(async ({ data }) => {
          const row = { id: 'so-1', ...data };
          storageObjects.push(row);
          return row;
        }),
      },
      classRecording: {
        update: jest.fn(async ({ data }) => {
          recState = { ...(recState ?? {}), ...data };
          return recState;
        }),
      },
      booking: {
        findMany: jest.fn(async () => [{ userId: 'u-1' }, { userId: 'u-2' }]),
      },
      notificationLog: {
        createMany: jest.fn(async ({ data }) => {
          notifications.push(...data);
          return { count: data.length };
        }),
      },
    };

    const prisma = {
      classRecording: {
        findUnique: jest.fn(async () => recState),
        create: jest.fn(async ({ data }) => {
          recState = { id: 'rec-1', ...data };
          return recState;
        }),
        update: jest.fn(async ({ data }) => {
          recState = { ...(recState ?? {}), ...data };
          return recState;
        }),
      },
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
      __state: () => ({ recState, notifications, auditEvents, storageObjects }),
    };

    const audit = {
      record: jest.fn(async (entry: Record<string, unknown>) => {
        auditEvents.push(entry);
      }),
    } as unknown as AuditService;

    return { prisma: prisma as unknown as PrismaService & { __state: typeof prisma.__state }, audit };
  }

  it('downloads temp link, uploads to private storage, verifies size, marks READY, queues notifications, and omits temp URL', async () => {
    const { prisma, audit } = makeMockPrisma();
    const s3 = {
      isConfigured: () => true,
      maxUploadBytes: 10 * 1024 * 1024,
      ensurePrivateBucket: jest.fn(async () => ({ bucket: 'gvya-private', created: false })),
      uploadObject: jest.fn(async ({ bucket, objectKey, body }) => ({
        bucket,
        objectKey,
        sizeBytes: body.length,
        etag: 'etag-1',
      })),
      headObject: jest.fn(async ({ bucket, objectKey }) => ({
        bucket,
        objectKey,
        contentLength: sampleMp4.length,
        contentType: 'video/mp4',
        etag: 'etag-1',
      })),
      deleteObject: jest.fn(async () => undefined),
    } as unknown as S3StorageService;

    const svc = new RecordingsService(prisma, s3, audit, makeConfig());
    const tempLink = `${baseUrl}/good.mp4?sig=ultra-secret-temp-signature`;

    const res = await svc.ingestFromJaasWebhook({
      externalRecordingId: 'ext-rec-1',
      sessionId: 'ses-1',
      liveRoomId: 'room-1',
      ownerUserId: 'inst-1',
      sessionTitle: 'Evening Pranayama',
      preAuthenticatedLink: tempLink,
      recordedAtUtc: new Date('2027-01-01T00:00:00Z'),
      durationSeconds: 1800,
    });

    expect(res).toMatchObject({
      recordingId: 'rec-1',
      storageObjectId: 'so-1',
      status: RecordingStatus.READY,
      deduplicated: false,
      sizeBytes: sampleMp4.length,
      notificationsQueued: 2,
    });

    const state = prisma.__state();
    expect(state.storageObjects[0].visibility).toBe(StorageVisibility.PRIVATE);
    expect(state.notifications).toHaveLength(2);
    expect(state.notifications[0].templateKey).toBe('RECORDING_AVAILABLE');
    // Ensure temporary JaaS URL is NEVER persisted anywhere
    const safeStringify = (v: unknown) =>
      JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? val.toString() : val));
    expect(safeStringify(state.recState)).not.toContain('ultra-secret-temp-signature');
    expect(safeStringify(state.storageObjects)).not.toContain('ultra-secret-temp-signature');
    expect(safeStringify(state.auditEvents)).not.toContain('ultra-secret-temp-signature');

    // Duplicate delivery deduplicates without re-uploading
    const dup = await svc.ingestFromJaasWebhook({
      externalRecordingId: 'ext-rec-1',
      sessionId: 'ses-1',
      liveRoomId: 'room-1',
      ownerUserId: 'inst-1',
      sessionTitle: 'Evening Pranayama',
      preAuthenticatedLink: tempLink,
      recordedAtUtc: new Date('2027-01-01T00:00:00Z'),
    });
    expect(dup.deduplicated).toBe(true);
    expect(s3.uploadObject).toHaveBeenCalledTimes(1);
  });

  it('retries transient HTTP 503 download failures and succeeds', async () => {
    failOnce = true;
    const { prisma, audit } = makeMockPrisma();
    const s3 = {
      isConfigured: () => true,
      maxUploadBytes: 10 * 1024 * 1024,
      ensurePrivateBucket: jest.fn(async () => ({ bucket: 'gvya-private', created: false })),
      uploadObject: jest.fn(async ({ bucket, objectKey, body }) => ({
        bucket,
        objectKey,
        sizeBytes: body.length,
        etag: 'etag-1',
      })),
      headObject: jest.fn(async ({ bucket, objectKey }) => ({
        bucket,
        objectKey,
        contentLength: sampleMp4.length,
        contentType: 'video/mp4',
        etag: 'etag-1',
      })),
      deleteObject: jest.fn(async () => undefined),
    } as unknown as S3StorageService;

    const svc = new RecordingsService(prisma, s3, audit, makeConfig());
    const res = await svc.ingestFromJaasWebhook({
      externalRecordingId: 'ext-rec-retry',
      sessionId: 'ses-1',
      liveRoomId: 'room-1',
      ownerUserId: 'inst-1',
      sessionTitle: 'Flaky Network Class',
      preAuthenticatedLink: `${baseUrl}/flaky.mp4`,
      recordedAtUtc: new Date(),
    });
    expect(res.status).toBe(RecordingStatus.READY);
  });

  it('rejects disallowed MIME types and oversized recordings, marking status FAILED', async () => {
    const { prisma, audit } = makeMockPrisma();
    const s3 = {
      isConfigured: () => true,
      maxUploadBytes: 1024,
      ensurePrivateBucket: jest.fn(),
      uploadObject: jest.fn(),
      headObject: jest.fn(),
      deleteObject: jest.fn(),
    } as unknown as S3StorageService;

    const svc = new RecordingsService(prisma, s3, audit, makeConfig({ RECORDING_INGEST_MAX_RETRIES: 0 }));

    await expect(
      svc.ingestFromJaasWebhook({
        externalRecordingId: 'ext-rec-mime',
        sessionId: 'ses-1',
        liveRoomId: 'room-1',
        ownerUserId: 'inst-1',
        sessionTitle: 'Bad Mime',
        preAuthenticatedLink: `${baseUrl}/bad-mime.html`,
        recordedAtUtc: new Date(),
      }),
    ).rejects.toBeInstanceOf(RecordingIngestionError);
    expect(prisma.__state().recState?.status).toBe(RecordingStatus.FAILED);
    expect(s3.uploadObject).not.toHaveBeenCalled();

    await expect(
      svc.ingestFromJaasWebhook({
        externalRecordingId: 'ext-rec-size',
        sessionId: 'ses-1',
        liveRoomId: 'room-1',
        ownerUserId: 'inst-1',
        sessionTitle: 'Too Big',
        preAuthenticatedLink: `${baseUrl}/too-big.mp4`,
        recordedAtUtc: new Date(),
      }),
    ).rejects.toBeInstanceOf(RecordingIngestionError);
    expect(s3.uploadObject).not.toHaveBeenCalled();
  });

  it('cleans up uploaded object and marks FAILED when storage verification fails', async () => {
    const { prisma, audit } = makeMockPrisma();
    const deleteObject = jest.fn(async () => undefined);
    const s3 = {
      isConfigured: () => true,
      maxUploadBytes: 10 * 1024 * 1024,
      ensurePrivateBucket: jest.fn(async () => ({ bucket: 'gvya-private', created: false })),
      uploadObject: jest.fn(async ({ bucket, objectKey, body }) => ({
        bucket,
        objectKey,
        sizeBytes: body.length,
        etag: 'etag-1',
      })),
      // Simulate truncated/corrupted object in storage
      headObject: jest.fn(async ({ bucket, objectKey }) => ({
        bucket,
        objectKey,
        contentLength: 1,
        contentType: 'video/mp4',
        etag: 'etag-1',
      })),
      deleteObject,
    } as unknown as S3StorageService;

    const svc = new RecordingsService(prisma, s3, audit, makeConfig());
    await expect(
      svc.ingestFromJaasWebhook({
        externalRecordingId: 'ext-rec-corrupt',
        sessionId: 'ses-1',
        liveRoomId: 'room-1',
        ownerUserId: 'inst-1',
        sessionTitle: 'Corrupt Upload',
        preAuthenticatedLink: `${baseUrl}/good.mp4`,
        recordedAtUtc: new Date(),
      }),
    ).rejects.toBeInstanceOf(RecordingIngestionError);
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(prisma.__state().recState?.status).toBe(RecordingStatus.FAILED);
  });
});
