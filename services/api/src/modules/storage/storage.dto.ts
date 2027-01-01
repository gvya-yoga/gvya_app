import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export const ALLOWED_RECORDING_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export class PresignUploadDto {
  @ApiPropertyOptional({ description: 'Optional class session UUID this upload belongs to' })
  @IsOptional()
  @IsUUID()
  sessionId?: string;

  @ApiProperty({ enum: ALLOWED_RECORDING_MIME_TYPES })
  @IsIn(ALLOWED_RECORDING_MIME_TYPES)
  contentType!: (typeof ALLOWED_RECORDING_MIME_TYPES)[number];

  @ApiProperty({ description: 'File size in bytes', minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(5 * 1024 * 1024 * 1024)
  sizeBytes!: number;
}
