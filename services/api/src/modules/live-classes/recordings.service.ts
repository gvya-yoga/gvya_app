import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BookingStatus,
  MembershipStatus,
  NotificationChannel,
  NotificationStatus,
  RecordingAccessScope,
  RecordingStatus,
  StorageVisibility,
  UserRole,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { ALLOWED_RECORDING_MIME_TYPES } from '../storage/storage.dto';
import { CreateRecordingDto, UpdateRecordingStatusDto } from './live-classes.dto';

const MIME_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const EXT_TO_MIME: Record<string, (typeof ALLOWED_RECORDING_MIME_TYPES)[number]> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const DEFAULT_ALLOWED_DOWNLOAD_SUFFIXES = [
  '8x8.vc',
  'jitsi.net',
  'amazonaws.com',
  'oraclecloud.com',
];

const ALLOWED_STATUS_TRANSITIONS: Record<RecordingStatus, readonly RecordingStatus[]> = {
  [RecordingStatus.PENDING]: [
    RecordingStatus.PENDING,
    RecordingStatus.PROCESSING,
    RecordingStatus.READY,
    RecordingStatus.FAILED,
    RecordingStatus.EXPIRED,
    RecordingStatus.DELETED,
  ],
  [RecordingStatus.PROCESSING]: [
    RecordingStatus.PROCESSING,
    RecordingStatus.READY,
    RecordingStatus.FAILED,
    RecordingStatus.EXPIRED,
    RecordingStatus.DELETED,
  ],
  [RecordingStatus.READY]: [
    RecordingStatus.READY,
    RecordingStatus.EXPIRED,
    RecordingStatus.DELETED,
  ],
  [RecordingStatus.FAILED]: [
    RecordingStatus.FAILED,
    RecordingStatus.PENDING,
    RecordingStatus.PROCESSING,
    RecordingStatus.DELETED,
  ],
  [RecordingStatus.EXPIRED]: [RecordingStatus.EXPIRED, RecordingStatus.DELETED],
  [RecordingStatus.DELETED]: [RecordingStatus.DELETED],
};

export interface IngestJaasRecordingParams {
  externalRecordingId: string;
  sessionId: string;
  liveRoomId: string;
  ownerUserId: string;
  sessionTitle: string;
  preAuthenticatedLink: string;
  recordedAtUtc: Date;
  durationSeconds?: number | null;
  requestId?: string;
}

export interface IngestJaasRecordingResult {
  recordingId: string;
  storageObjectId: string | null;
  status: RecordingStatus;
  deduplicated: boolean;
  sizeBytes?: number;
  notificationsQueued?: number;
}

export class RecordingIngestionError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code: DomainErrorCode = DomainErrorCode.STORAGE_UNAVAILABLE,
    readonly httpStatus: HttpStatus = retryable
      ? HttpStatus.BAD_GATEWAY
      : HttpStatus.UNPROCESSABLE_ENTITY,
  ) {
    super(message);
    this.name = 'RecordingIngestionError';
  }
}

@Injectable()
export class RecordingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3StorageService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  private isHostnameAllowedForDownload(hostname: string, nodeEnv: string): boolean {
    const host = hostname.toLowerCase();
    if (nodeEnv === 'test' && (host === '127.0.0.1' || host === 'localhost')) {
      return true;
    }

    const extraRaw = this.config.get('JAAS_RECORDING_DOWNLOAD_ALLOWED_HOSTS', { infer: true }) ?? '';
    const extraHosts = extraRaw
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h.length > 0);

    const suffixes = [...DEFAULT_ALLOWED_DOWNLOAD_SUFFIXES, ...extraHosts];
    return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  }

  private validateDownloadUrl(rawUrl: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new RecordingIngestionError(
        'Recording download URL is malformed.',
        false,
        DomainErrorCode.VALIDATION_ERROR,
      );
    }

    const nodeEnv = this.config.get('NODE_ENV', { infer: true }) ?? 'development';
    const isHttpAllowed =
      nodeEnv === 'test' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

    if (parsed.protocol !== 'https:' && !(isHttpAllowed && parsed.protocol === 'http:')) {
      throw new RecordingIngestionError(
        'Recording download URL must use HTTPS.',
        false,
        DomainErrorCode.VALIDATION_ERROR,
      );
    }
    if (parsed.username || parsed.password) {
      throw new RecordingIngestionError(
        'Recording download URL must not contain embedded credentials.',
        false,
        DomainErrorCode.VALIDATION_ERROR,
      );
    }
    if (!this.isHostnameAllowedForDownload(parsed.hostname, nodeEnv)) {
      throw new RecordingIngestionError(
        'Recording download URL host is not in the allowed JaaS storage allowlist.',
        false,
        DomainErrorCode.VALIDATION_ERROR,
      );
    }
    return parsed;
  }

  private resolveAllowedMimeType(
    contentTypeHeader: string | null,
    url: URL,
  ): (typeof ALLOWED_RECORDING_MIME_TYPES)[number] {
    const normalized = contentTypeHeader?.split(';')[0].trim().toLowerCase() ?? '';
    if ((ALLOWED_RECORDING_MIME_TYPES as readonly string[]).includes(normalized)) {
      return normalized as (typeof ALLOWED_RECORDING_MIME_TYPES)[number];
    }

    if (normalized === '' || normalized === 'application/octet-stream' || normalized === 'binary/octet-stream') {
      const extMatch = url.pathname.toLowerCase().match(/\.([a-z0-9]+)$/);
      if (extMatch && EXT_TO_MIME[extMatch[1]]) {
        return EXT_TO_MIME[extMatch[1]];
      }
    }

    throw new RecordingIngestionError(
      `Unsupported recording MIME type: ${normalized || 'unknown'}.`,
      false,
      DomainErrorCode.VALIDATION_ERROR,
    );
  }

  private async downloadRecordingWithValidation(rawUrl: string): Promise<{
    buffer: Buffer;
    contentType: (typeof ALLOWED_RECORDING_MIME_TYPES)[number];
    ext: string;
  }> {
    const maxRetries = this.config.get('RECORDING_INGEST_MAX_RETRIES', { infer: true }) ?? 3;
    const maxBytes = this.s3.maxUploadBytes;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        let currentUrl = this.validateDownloadUrl(rawUrl);
        let response: Response | null = null;

        // Follow up to 3 redirects manually so every hop passes SSRF allowlist validation.
        for (let hops = 0; hops < 4; hops++) {
          const res = await fetch(currentUrl.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: AbortSignal.timeout(60_000),
          });
          if (res.status >= 300 && res.status < 400) {
            const location = res.headers.get('location');
            if (!location) {
              throw new RecordingIngestionError('Recording download redirect missing Location header.', false);
            }
            currentUrl = this.validateDownloadUrl(new URL(location, currentUrl).toString());
            continue;
          }
          response = res;
          break;
        }

        if (!response) {
          throw new RecordingIngestionError('Too many redirects while downloading recording.', false);
        }

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          throw new RecordingIngestionError(
            `Temporary recording download failed with HTTP ${response.status}.`,
            retryable,
            DomainErrorCode.STORAGE_UNAVAILABLE,
          );
        }

        const contentType = this.resolveAllowedMimeType(
          response.headers.get('content-type'),
          currentUrl,
        );
        const contentLengthRaw = response.headers.get('content-length');
        if (contentLengthRaw) {
          const declaredBytes = Number(contentLengthRaw);
          if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
            throw new RecordingIngestionError(
              `Recording file exceeds maximum allowed size (${maxBytes} bytes).`,
              false,
              DomainErrorCode.VALIDATION_ERROR,
            );
          }
        }

        if (!response.body) {
          throw new RecordingIngestionError('Recording download response body is empty.', false);
        }

        const reader = response.body.getReader();
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
              await reader.cancel();
              throw new RecordingIngestionError(
                `Recording file exceeds maximum allowed size (${maxBytes} bytes).`,
                false,
                DomainErrorCode.VALIDATION_ERROR,
              );
            }
            chunks.push(Buffer.from(value));
          }
        }

        if (totalBytes === 0) {
          throw new RecordingIngestionError(
            'Downloaded recording file is empty.',
            false,
            DomainErrorCode.VALIDATION_ERROR,
          );
        }

        return {
          buffer: Buffer.concat(chunks, totalBytes),
          contentType,
          ext: MIME_TO_EXT[contentType] ?? 'mp4',
        };
      } catch (err) {
        lastError = err;
        if (err instanceof RecordingIngestionError && !err.retryable) {
          throw err;
        }
        if (attempt >= maxRetries) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 200 * Math.pow(2, attempt)));
      }
    }

    if (lastError instanceof RecordingIngestionError) {
      throw lastError;
    }
    throw new RecordingIngestionError(
      'Failed to download recording from temporary provider link.',
      true,
      DomainErrorCode.STORAGE_UNAVAILABLE,
    );
  }

  /**
   * Connects JaaS RECORDING_UPLOADED events to private S3/MinIO storage.
   * Downloads the temporary preAuthenticatedLink immediately, validates MIME/size,
   * uploads to private object storage, verifies with HeadObject, transitions status
   * to READY, and queues customer notifications. NEVER stores preAuthenticatedLink.
   */
  async ingestFromJaasWebhook(
    params: IngestJaasRecordingParams,
  ): Promise<IngestJaasRecordingResult> {
    if (!this.s3.isConfigured()) {
      throw new RecordingIngestionError(
        'Private recording storage is not configured.',
        true,
        DomainErrorCode.STORAGE_UNAVAILABLE,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    // 1. Validate temporary link BEFORE mutating recording state.
    this.validateDownloadUrl(params.preAuthenticatedLink);

    // 2. Resolve or create recording idempotently using externalRecordingId.
    const defaultRetention = this.config.get('RECORDING_DEFAULT_RETENTION_DAYS', {
      infer: true,
    });
    let recording = await this.prisma.classRecording.findUnique({
      where: { externalRecordingId: params.externalRecordingId },
    });

    if (recording && recording.status === RecordingStatus.READY && recording.storageObjectId) {
      return {
        recordingId: recording.id,
        storageObjectId: recording.storageObjectId,
        status: RecordingStatus.READY,
        deduplicated: true,
      };
    }

    if (!recording) {
      recording = await this.prisma.classRecording.create({
        data: {
          sessionId: params.sessionId,
          liveRoomId: params.liveRoomId,
          externalRecordingId: params.externalRecordingId,
          title: `${params.sessionTitle} — Recording`.slice(0, 200),
          accessScope: RecordingAccessScope.BOOKED_CUSTOMERS_ONLY,
          status: RecordingStatus.PROCESSING,
          durationSeconds: params.durationSeconds ?? null,
          recordedAtUtc: params.recordedAtUtc,
          retentionDays: defaultRetention,
        },
      });
    } else if (recording.status === RecordingStatus.DELETED) {
      return {
        recordingId: recording.id,
        storageObjectId: recording.storageObjectId,
        status: RecordingStatus.DELETED,
        deduplicated: true,
      };
    } else {
      recording = await this.prisma.classRecording.update({
        where: { id: recording.id },
        data: {
          status: RecordingStatus.PROCESSING,
          failureReason: null,
        },
      });
    }

    let uploadedObjectKey: string | null = null;
    let uploadedBucket: string | null = null;

    try {
      // 3. Download immediately from temporary JaaS URL with MIME/size validation & retries.
      const media = await this.downloadRecordingWithValidation(params.preAuthenticatedLink);

      // 4. Ensure private bucket exists and upload with server-generated key.
      const bucketInfo = await this.s3.ensurePrivateBucket();
      uploadedBucket = bucketInfo.bucket;
      uploadedObjectKey = `recordings/${params.sessionId}/${randomUUID()}.${media.ext}`;

      await this.s3.uploadObject({
        bucket: uploadedBucket,
        objectKey: uploadedObjectKey,
        body: media.buffer,
        contentType: media.contentType,
      });

      // 5. Verify stored object integrity via HeadObject.
      const verified = await this.s3.headObject({
        bucket: uploadedBucket,
        objectKey: uploadedObjectKey,
      });
      if (verified.contentLength !== media.buffer.length) {
        throw new RecordingIngestionError(
          `Stored recording size mismatch (expected ${media.buffer.length}, got ${verified.contentLength}).`,
          true,
          DomainErrorCode.STORAGE_UNAVAILABLE,
        );
      }

      // 6. Persist StorageObject, mark ClassRecording READY, queue notifications, write audit event.
      const availableFrom = new Date();
      const retentionDays = recording.retentionDays ?? defaultRetention;
      const expiresAt = new Date(availableFrom.getTime() + retentionDays * 86_400_000);

      const finalized = await this.prisma.$transaction(async (tx) => {
        const storageObj = await tx.storageObject.create({
          data: {
            bucket: uploadedBucket!,
            objectKey: uploadedObjectKey!,
            contentType: media.contentType,
            sizeBytes: BigInt(media.buffer.length),
            visibility: StorageVisibility.PRIVATE,
            ownerUserId: params.ownerUserId,
            sessionId: params.sessionId,
          },
        });

        const updatedRecording = await tx.classRecording.update({
          where: { id: recording!.id },
          data: {
            status: RecordingStatus.READY,
            storageObjectId: storageObj.id,
            durationSeconds: params.durationSeconds ?? recording!.durationSeconds,
            recordedAtUtc: params.recordedAtUtc,
            availableFromUtc: availableFrom,
            expiresAtUtc: expiresAt,
            failureReason: null,
          },
        });

        const bookings = await tx.booking.findMany({
          where: {
            sessionId: params.sessionId,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
          },
          select: { userId: true },
        });
        if (bookings.length > 0) {
          await tx.notificationLog.createMany({
            data: bookings.map((b) => ({
              userId: b.userId,
              channel: NotificationChannel.FCM,
              templateKey: 'RECORDING_AVAILABLE',
              status: NotificationStatus.QUEUED,
            })),
          });
        }

        await this.audit.record(
          {
            actorUserId: null,
            actorRole: 'SYSTEM_WEBHOOK',
            action: 'RECORDING_INGESTED_FROM_JAAS',
            entityType: 'CLASS_RECORDING',
            entityId: updatedRecording.id,
            metadata: {
              sessionId: params.sessionId,
              storageObjectId: storageObj.id,
              contentType: media.contentType,
              sizeBytes: media.buffer.length,
              notificationsQueued: bookings.length,
            },
            requestId: params.requestId ?? null,
          },
          tx,
        );

        return {
          recordingId: updatedRecording.id,
          storageObjectId: storageObj.id,
          status: updatedRecording.status,
          sizeBytes: media.buffer.length,
          notificationsQueued: bookings.length,
        };
      });

      return {
        ...finalized,
        deduplicated: false,
      };
    } catch (err) {
      // Best-effort cleanup of orphaned S3 object if upload succeeded before a DB error.
      if (uploadedBucket && uploadedObjectKey) {
        try {
          await this.s3.deleteObject({ bucket: uploadedBucket, objectKey: uploadedObjectKey });
        } catch {
          // Swallow cleanup error so original failure is preserved.
        }
      }

      const safeReason =
        err instanceof RecordingIngestionError
          ? err.message
          : 'Private object storage upload failed during recording ingestion.';

      await this.prisma.classRecording.update({
        where: { id: recording.id },
        data: {
          status: RecordingStatus.FAILED,
          failureReason: safeReason.slice(0, 1000),
        },
      });

      if (err instanceof RecordingIngestionError) {
        throw err;
      }
      throw new RecordingIngestionError(safeReason, true, DomainErrorCode.STORAGE_UNAVAILABLE);
    }
  }

  private async isUserEntitled(
    recording: {
      id: string;
      sessionId: string;
      accessScope: RecordingAccessScope;
      session: { instructorId: string; startsAtUtc: Date };
    },
    user: AuthenticatedUser,
  ): Promise<{ entitled: boolean; reason: string | null }> {
    if (user.role === UserRole.ADMIN) {
      return { entitled: true, reason: null };
    }
    if (
      user.role === UserRole.INSTRUCTOR &&
      recording.session.instructorId === user.id
    ) {
      return { entitled: true, reason: null };
    }
    if (recording.accessScope === RecordingAccessScope.INSTRUCTOR_ADMIN_ONLY) {
      return { entitled: false, reason: 'INSTRUCTOR_ADMIN_ONLY' };
    }
    if (recording.accessScope === RecordingAccessScope.ACTIVE_MEMBERS) {
      const membership = await this.prisma.userMembership.findFirst({
        where: {
          userId: user.id,
          status: MembershipStatus.ACTIVE,
          validToUtc: { gte: new Date() },
        },
        select: { id: true },
      });
      return membership
        ? { entitled: true, reason: null }
        : { entitled: false, reason: 'MEMBERSHIP_REQUIRED' };
    }

    // Default strictest rule: BOOKED_CUSTOMERS_ONLY
    const booking = await this.prisma.booking.findFirst({
      where: {
        userId: user.id,
        sessionId: recording.sessionId,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED, BookingStatus.NO_SHOW] },
      },
      select: { id: true },
    });
    return booking
      ? { entitled: true, reason: null }
      : { entitled: false, reason: 'BOOKING_REQUIRED' };
  }

  private evaluateAvailability(
    recording: {
      status: RecordingStatus;
      storageObjectId: string | null;
      availableFromUtc: Date | null;
      expiresAtUtc: Date | null;
    },
    now: Date,
  ): {
    effectiveStatus: RecordingStatus;
    isPlayable: boolean;
    unavailableReason: string | null;
  } {
    if (recording.status === RecordingStatus.DELETED) {
      return {
        effectiveStatus: RecordingStatus.DELETED,
        isPlayable: false,
        unavailableReason: 'This recording has been removed.',
      };
    }
    if (recording.status === RecordingStatus.FAILED) {
      return {
        effectiveStatus: RecordingStatus.FAILED,
        isPlayable: false,
        unavailableReason: 'Recording processing failed.',
      };
    }
    if (
      recording.status === RecordingStatus.EXPIRED ||
      (recording.expiresAtUtc && recording.expiresAtUtc <= now)
    ) {
      return {
        effectiveStatus: RecordingStatus.EXPIRED,
        isPlayable: false,
        unavailableReason: 'This recording has expired and is no longer available.',
      };
    }
    if (
      recording.status === RecordingStatus.PENDING ||
      recording.status === RecordingStatus.PROCESSING
    ) {
      return {
        effectiveStatus: recording.status,
        isPlayable: false,
        unavailableReason: 'This recording is still being processed.',
      };
    }
    if (recording.availableFromUtc && recording.availableFromUtc > now) {
      return {
        effectiveStatus: RecordingStatus.PROCESSING,
        isPlayable: false,
        unavailableReason: 'This recording is not yet available for playback.',
      };
    }
    if (!recording.storageObjectId) {
      return {
        effectiveStatus: RecordingStatus.PENDING,
        isPlayable: false,
        unavailableReason: 'Recording media file is not yet attached.',
      };
    }
    if (!this.s3.isConfigured()) {
      return {
        effectiveStatus: recording.status,
        isPlayable: false,
        unavailableReason: 'Private recording storage is not configured.',
      };
    }
    return {
      effectiveStatus: RecordingStatus.READY,
      isPlayable: true,
      unavailableReason: null,
    };
  }

  async listRecordingsForSessionAdmin(sessionId: string) {
    const items = await this.prisma.classRecording.findMany({
      where: { sessionId },
      include: {
        storageObject: {
          select: { id: true, contentType: true, sizeBytes: true, visibility: true },
        },
      },
      orderBy: { createdAtUtc: 'desc' },
    });
    return items.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      title: r.title,
      description: r.description,
      status: r.status,
      accessScope: r.accessScope,
      durationSeconds: r.durationSeconds,
      failureReason: r.failureReason,
      recordedAtUtc: r.recordedAtUtc?.toISOString() ?? null,
      availableFromUtc: r.availableFromUtc?.toISOString() ?? null,
      expiresAtUtc: r.expiresAtUtc?.toISOString() ?? null,
      retentionDays: r.retentionDays,
      storageObject: r.storageObject
        ? {
            id: r.storageObject.id,
            contentType: r.storageObject.contentType,
            sizeBytes: r.storageObject.sizeBytes.toString(),
            visibility: r.storageObject.visibility,
          }
        : null,
    }));
  }

  async listAccessibleRecordings(user: AuthenticatedUser) {
    const now = new Date();
    const recordings = await this.prisma.classRecording.findMany({
      where: { status: { not: RecordingStatus.DELETED } },
      include: {
        session: {
          include: {
            template: { select: { title: true, category: true, level: true } },
            instructor: { select: { id: true, fullName: true } },
          },
        },
      },
      orderBy: [{ recordedAtUtc: 'desc' }, { createdAtUtc: 'desc' }],
      take: 100,
    });

    const visible: Array<Record<string, unknown>> = [];
    for (const r of recordings) {
      const entitlement = await this.isUserEntitled(r, user);
      if (!entitlement.entitled) continue;

      const availability = this.evaluateAvailability(r, now);
      visible.push({
        id: r.id,
        sessionId: r.sessionId,
        sessionTitle: r.session.title ?? r.session.template?.title ?? 'Yoga Class',
        category: r.session.category ?? r.session.template?.category ?? null,
        level: r.session.level ?? r.session.template?.level ?? 'OPEN',
        instructor: r.session.instructor,
        title: r.title,
        description: r.description,
        status: availability.effectiveStatus,
        accessScope: r.accessScope,
        durationSeconds: r.durationSeconds,
        recordedAtUtc: r.recordedAtUtc?.toISOString() ?? null,
        availableFromUtc: r.availableFromUtc?.toISOString() ?? null,
        expiresAtUtc: r.expiresAtUtc?.toISOString() ?? null,
        canPlay: availability.isPlayable,
        unavailableReason: availability.unavailableReason,
      });
    }

    return {
      storageConfigured: this.s3.isConfigured(),
      items: visible,
    };
  }

  async getRecordingDetails(recordingId: string, user: AuthenticatedUser) {
    const now = new Date();
    const r = await this.prisma.classRecording.findUnique({
      where: { id: recordingId },
      include: {
        session: {
          include: {
            template: { select: { title: true, category: true, level: true } },
            instructor: { select: { id: true, fullName: true } },
          },
        },
      },
    });
    if (!r || r.status === RecordingStatus.DELETED) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Recording not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const entitlement = await this.isUserEntitled(r, user);
    if (!entitlement.entitled) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'You are not authorized to access this session recording.',
        HttpStatus.FORBIDDEN,
      );
    }

    const availability = this.evaluateAvailability(r, now);
    return {
      id: r.id,
      sessionId: r.sessionId,
      sessionTitle: r.session.title ?? r.session.template?.title ?? 'Yoga Class',
      category: r.session.category ?? r.session.template?.category ?? null,
      level: r.session.level ?? r.session.template?.level ?? 'OPEN',
      instructor: r.session.instructor,
      title: r.title,
      description: r.description,
      status: availability.effectiveStatus,
      accessScope: r.accessScope,
      durationSeconds: r.durationSeconds,
      recordedAtUtc: r.recordedAtUtc?.toISOString() ?? null,
      availableFromUtc: r.availableFromUtc?.toISOString() ?? null,
      expiresAtUtc: r.expiresAtUtc?.toISOString() ?? null,
      canPlay: availability.isPlayable,
      unavailableReason: availability.unavailableReason,
      storageConfigured: this.s3.isConfigured(),
    };
  }

  async getAuthorizedPlaybackUrl(
    recordingId: string,
    user: AuthenticatedUser,
    requestId?: string,
  ) {
    const now = new Date();
    const r = await this.prisma.classRecording.findUnique({
      where: { id: recordingId },
      include: {
        session: { select: { instructorId: true, startsAtUtc: true } },
        storageObject: { select: { bucket: true, objectKey: true, contentType: true } },
      },
    });

    if (!r || r.status === RecordingStatus.DELETED) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Recording not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const entitlement = await this.isUserEntitled(r, user);
    if (!entitlement.entitled) {
      await this.prisma.recordingAccessLog.create({
        data: {
          recordingId: r.id,
          userId: user.id,
          granted: false,
          denyReason: entitlement.reason,
          requestId: requestId ?? null,
        },
      });
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'You are not authorized to play this recording.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (
      r.status === RecordingStatus.EXPIRED ||
      (r.expiresAtUtc && r.expiresAtUtc <= now)
    ) {
      await this.prisma.recordingAccessLog.create({
        data: {
          recordingId: r.id,
          userId: user.id,
          granted: false,
          denyReason: 'RECORDING_EXPIRED',
          requestId: requestId ?? null,
        },
      });
      throw new DomainException(
        DomainErrorCode.RECORDING_EXPIRED,
        'This recording has expired and is no longer available.',
        HttpStatus.GONE,
      );
    }

    if (r.status !== RecordingStatus.READY || !r.storageObject) {
      await this.prisma.recordingAccessLog.create({
        data: {
          recordingId: r.id,
          userId: user.id,
          granted: false,
          denyReason: `STATUS_${r.status}`,
          requestId: requestId ?? null,
        },
      });
      throw new DomainException(
        DomainErrorCode.RECORDING_NOT_READY,
        r.status === RecordingStatus.FAILED
          ? 'Recording processing failed.'
          : 'This recording is not yet ready for playback.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    if (r.availableFromUtc && r.availableFromUtc > now) {
      throw new DomainException(
        DomainErrorCode.RECORDING_NOT_READY,
        'This recording is not yet available for playback.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    if (!this.s3.isConfigured()) {
      throw new DomainException(
        DomainErrorCode.STORAGE_UNAVAILABLE,
        'Private recording storage is not configured.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const signed = await this.s3.createPresignedDownloadUrl({
      bucket: r.storageObject.bucket,
      objectKey: r.storageObject.objectKey,
    });

    await this.prisma.recordingAccessLog.create({
      data: {
        recordingId: r.id,
        userId: user.id,
        granted: true,
        signedUrlExpiresAtUtc: new Date(signed.expiresAtUtc),
        requestId: requestId ?? null,
      },
    });

    // Note: Signed playback URL is never written to application logs.
    return {
      recordingId: r.id,
      playbackUrl: signed.url,
      contentType: r.storageObject.contentType,
      expiresAtUtc: signed.expiresAtUtc,
      expiresInSeconds: signed.expiresInSeconds,
    };
  }

  async createRecording(
    dto: CreateRecordingDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const session = await this.prisma.classSession.findUnique({
      where: { id: dto.sessionId },
      include: { liveRoom: { select: { id: true } } },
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
        'Instructors may only manage recordings for their own assigned sessions.',
        HttpStatus.FORBIDDEN,
      );
    }

    const defaultRetention = this.config.get('RECORDING_DEFAULT_RETENTION_DAYS', {
      infer: true,
    });
    const retentionDays = dto.retentionDays ?? defaultRetention;
    const availableFrom = dto.availableFromUtc ? new Date(dto.availableFromUtc) : new Date();
    const expiresAt = dto.expiresAtUtc
      ? new Date(dto.expiresAtUtc)
      : new Date(availableFrom.getTime() + retentionDays * 86_400_000);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.classRecording.create({
        data: {
          sessionId: session.id,
          liveRoomId: session.liveRoom?.id ?? null,
          storageObjectId: dto.storageObjectId ?? null,
          title: dto.title.trim(),
          description: dto.description ?? null,
          accessScope: dto.accessScope ?? RecordingAccessScope.BOOKED_CUSTOMERS_ONLY,
          status: dto.status ?? RecordingStatus.PENDING,
          durationSeconds: dto.durationSeconds ?? null,
          recordedAtUtc: dto.recordedAtUtc ? new Date(dto.recordedAtUtc) : null,
          availableFromUtc: availableFrom,
          expiresAtUtc: expiresAt,
          retentionDays,
          createdByUserId: actor.id,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'RECORDING_CREATED',
          entityType: 'CLASS_RECORDING',
          entityId: created.id,
          metadata: {
            sessionId: session.id,
            status: created.status,
            accessScope: created.accessScope,
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return created;
    });
  }

  async updateRecordingStatus(
    recordingId: string,
    dto: UpdateRecordingStatusDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    const existing = await this.prisma.classRecording.findUnique({
      where: { id: recordingId },
      include: { session: { select: { id: true, instructorId: true } } },
    });
    if (!existing) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Recording not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (actor.role === UserRole.INSTRUCTOR && existing.session.instructorId !== actor.id) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Instructors may only update recordings for their own assigned sessions.',
        HttpStatus.FORBIDDEN,
      );
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
    if (!allowedNext.includes(dto.status)) {
      throw new DomainException(
        DomainErrorCode.CONFLICT,
        `Invalid recording status transition from ${existing.status} to ${dto.status}.`,
        HttpStatus.CONFLICT,
      );
    }

    const nextStorageObjectId = dto.storageObjectId ?? existing.storageObjectId;
    if (dto.status === RecordingStatus.READY && !nextStorageObjectId) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Recording cannot transition to READY without an attached private storage object.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.classRecording.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          ...(dto.storageObjectId !== undefined
            ? { storageObjectId: dto.storageObjectId }
            : {}),
          ...(dto.durationSeconds !== undefined
            ? { durationSeconds: dto.durationSeconds }
            : {}),
          ...(dto.failureReason !== undefined
            ? { failureReason: dto.failureReason }
            : {}),
          ...(dto.availableFromUtc !== undefined
            ? { availableFromUtc: new Date(dto.availableFromUtc) }
            : {}),
          ...(dto.expiresAtUtc !== undefined
            ? { expiresAtUtc: new Date(dto.expiresAtUtc) }
            : {}),
        },
      });

      // Queue notification log entries for booked customers when recording becomes READY.
      if (
        existing.status !== RecordingStatus.READY &&
        updated.status === RecordingStatus.READY
      ) {
        const bookings = await tx.booking.findMany({
          where: {
            sessionId: existing.sessionId,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
          },
          select: { userId: true },
        });
        if (bookings.length > 0) {
          await tx.notificationLog.createMany({
            data: bookings.map((b) => ({
              userId: b.userId,
              channel: NotificationChannel.FCM,
              templateKey: 'RECORDING_AVAILABLE',
              status: NotificationStatus.QUEUED,
            })),
          });
        }
      }

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'RECORDING_STATUS_UPDATED',
          entityType: 'CLASS_RECORDING',
          entityId: updated.id,
          metadata: { from: existing.status, to: updated.status },
          requestId: requestId ?? null,
        },
        tx,
      );

      return updated;
    });
  }
}
