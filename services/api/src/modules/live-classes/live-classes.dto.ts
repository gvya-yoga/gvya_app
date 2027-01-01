import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RecordingAccessScope, RecordingStatus } from '@prisma/client';
import {
  Allow,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class ReportParticipantEventDto {
  @ApiProperty({ enum: ['JOINED', 'LEFT', 'REJOINED'] })
  @IsIn(['JOINED', 'LEFT', 'REJOINED'])
  eventType!: 'JOINED' | 'LEFT' | 'REJOINED';

  @ApiProperty({ description: 'Client-generated idempotency UUID for deduplicating events' })
  @IsString()
  @MaxLength(128)
  clientEventId!: string;

  @ApiPropertyOptional({ description: 'Optional ISO-8601 UTC event timestamp (defaults to server time)' })
  @IsOptional()
  @IsDateString()
  occurredAtUtc?: string;
}

export class UpdateLiveRoomSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recordingEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  recordingConsentNotice?: string;
}

export class CreateRecordingDto {
  @ApiProperty()
  @IsUUID()
  sessionId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  storageObjectId?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: RecordingAccessScope, default: RecordingAccessScope.BOOKED_CUSTOMERS_ONLY })
  @IsOptional()
  @IsEnum(RecordingAccessScope)
  accessScope?: RecordingAccessScope;

  @ApiPropertyOptional({ enum: RecordingStatus, default: RecordingStatus.PENDING })
  @IsOptional()
  @IsEnum(RecordingStatus)
  status?: RecordingStatus;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  durationSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  recordedAtUtc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  availableFromUtc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiresAtUtc?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  retentionDays?: number;
}

export class UpdateRecordingStatusDto {
  @ApiProperty({ enum: RecordingStatus })
  @IsEnum(RecordingStatus)
  status!: RecordingStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  storageObjectId?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  durationSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  failureReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  availableFromUtc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiresAtUtc?: string;
}

export const SUPPORTED_JAAS_WEBHOOK_EVENTS = [
  'ROOM_CREATED',
  'PARTICIPANT_JOINED',
  'PARTICIPANT_LEFT',
  'ROOM_DESTROYED',
  'RECORDING_UPLOADED',
] as const;

export type SupportedJaasWebhookEvent = (typeof SUPPORTED_JAAS_WEBHOOK_EVENTS)[number];

/**
 * Matches the official 8x8 JaaS webhook envelope while allowing future
 * JaaS metadata fields inside `data` without failing global ValidationPipe.
 */
export class JitsiWebhookEventDto {
  @ApiProperty({ description: 'Unique JaaS idempotencyKey (GUID) for deduplication' })
  @IsString()
  @MaxLength(128)
  idempotencyKey!: string;

  @ApiPropertyOptional({ description: '8x8 JaaS customerId' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  customerId?: string;

  @ApiPropertyOptional({ description: '8x8 JaaS appId' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  appId?: string;

  @ApiProperty({ description: '8x8 JaaS event type', enum: SUPPORTED_JAAS_WEBHOOK_EVENTS })
  @IsString()
  @MaxLength(64)
  eventType!: string;

  @ApiPropertyOptional({ description: '8x8 JaaS meeting sessionId' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @ApiPropertyOptional({ description: 'Event Unix timestamp in milliseconds (or seconds)' })
  @IsOptional()
  @IsNumber()
  timestamp?: number;

  @ApiPropertyOptional({ description: 'Fully qualified room name: <appId>/<roomSlug>' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fqn?: string;

  @ApiPropertyOptional({ description: 'Event-specific JaaS payload data' })
  @IsOptional()
  @IsObject()
  @Allow()
  data?: Record<string, unknown>;
}
