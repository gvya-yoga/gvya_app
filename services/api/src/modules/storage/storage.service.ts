import { HttpStatus, Injectable } from '@nestjs/common';
import { BookingStatus, StorageVisibility, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { S3StorageService } from './s3-storage.service';
import { PresignUploadDto } from './storage.dto';

const MIME_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

@Injectable()
export class StorageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3StorageService,
    private readonly audit: AuditService,
  ) {}

  isConfigured(): boolean {
    return this.s3.isConfigured();
  }

  async presignRecordingUpload(
    dto: PresignUploadDto,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    if (!this.s3.isConfigured()) {
      throw new DomainException(
        DomainErrorCode.STORAGE_UNAVAILABLE,
        'Private object storage is not configured.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    if (dto.sizeBytes > this.s3.maxUploadBytes) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        `File size exceeds maximum allowed limit (${this.s3.maxUploadBytes} bytes).`,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (dto.sessionId) {
      const session = await this.prisma.classSession.findUnique({
        where: { id: dto.sessionId },
        select: { id: true, instructorId: true },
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
          'Instructors may only upload recordings for their own assigned sessions.',
          HttpStatus.FORBIDDEN,
        );
      }
    } else if (actor.role !== UserRole.ADMIN) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'sessionId is required for instructor uploads.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const ext = MIME_TO_EXT[dto.contentType] ?? 'mp4';
    const prefix = dto.sessionId ? `recordings/${dto.sessionId}` : 'recordings/general';
    // Server-generated object key eliminates path traversal risks.
    const objectKey = `${prefix}/${randomUUID()}.${ext}`;

    const presigned = await this.s3.createPresignedUploadUrl({
      objectKey,
      contentType: dto.contentType,
    });

    const storageObject = await this.prisma.$transaction(async (tx) => {
      const created = await tx.storageObject.create({
        data: {
          bucket: presigned.bucket,
          objectKey: presigned.objectKey,
          contentType: dto.contentType,
          sizeBytes: BigInt(dto.sizeBytes),
          visibility: StorageVisibility.PRIVATE,
          ownerUserId: actor.id,
          sessionId: dto.sessionId ?? null,
        },
      });

      await this.audit.record(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'STORAGE_UPLOAD_PRESIGNED',
          entityType: 'STORAGE_OBJECT',
          entityId: created.id,
          metadata: {
            contentType: dto.contentType,
            sizeBytes: dto.sizeBytes,
            sessionId: dto.sessionId ?? null,
          },
          requestId: requestId ?? null,
        },
        tx,
      );

      return created;
    });

    return {
      storageObjectId: storageObject.id,
      uploadUrl: presigned.url,
      contentType: dto.contentType,
      expiresAtUtc: presigned.expiresAtUtc,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  }

  async createAuthorizedDownloadUrl(
    storageObjectId: string,
    actor: AuthenticatedUser,
    requestId?: string,
  ) {
    if (!this.s3.isConfigured()) {
      throw new DomainException(
        DomainErrorCode.STORAGE_UNAVAILABLE,
        'Private object storage is not configured.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const obj = await this.prisma.storageObject.findUnique({
      where: { id: storageObjectId },
      include: {
        session: { select: { id: true, instructorId: true } },
        recording: { select: { id: true, status: true, expiresAtUtc: true, accessScope: true } },
      },
    });
    if (!obj) {
      throw new DomainException(
        DomainErrorCode.RESOURCE_NOT_FOUND,
        'Storage object not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    let allowed = actor.role === UserRole.ADMIN || obj.ownerUserId === actor.id;
    if (!allowed && actor.role === UserRole.INSTRUCTOR && obj.session?.instructorId === actor.id) {
      allowed = true;
    }
    if (!allowed && actor.role === UserRole.CUSTOMER && obj.sessionId && !obj.recording) {
      const booking = await this.prisma.booking.findFirst({
        where: {
          userId: actor.id,
          sessionId: obj.sessionId,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ATTENDED] },
        },
        select: { id: true },
      });
      allowed = booking !== null;
    }

    if (!allowed) {
      throw new DomainException(
        DomainErrorCode.FORBIDDEN,
        'Use the recordings playback endpoint or verify session entitlement.',
        HttpStatus.FORBIDDEN,
      );
    }

    const signed = await this.s3.createPresignedDownloadUrl({
      bucket: obj.bucket,
      objectKey: obj.objectKey,
    });

    await this.audit.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'STORAGE_DOWNLOAD_PRESIGNED',
      entityType: 'STORAGE_OBJECT',
      entityId: obj.id,
      metadata: { expiresAtUtc: signed.expiresAtUtc },
      requestId: requestId ?? null,
    });

    return {
      storageObjectId: obj.id,
      downloadUrl: signed.url,
      contentType: obj.contentType,
      expiresAtUtc: signed.expiresAtUtc,
      expiresInSeconds: signed.expiresInSeconds,
    };
  }
}
