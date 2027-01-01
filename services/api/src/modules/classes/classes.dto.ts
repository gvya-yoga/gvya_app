import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ClassLevel, ClassMode, ClassSessionStatus } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export class CreateClassTemplateDto {
  @ApiProperty()
  @IsString()
  @MaxLength(180)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: ClassLevel, default: ClassLevel.OPEN })
  @IsOptional()
  @IsEnum(ClassLevel)
  level?: ClassLevel;

  @ApiPropertyOptional({ enum: ClassMode, default: ClassMode.ONLINE })
  @IsOptional()
  @IsEnum(ClassMode)
  defaultMode?: ClassMode;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  defaultDurationMinutes!: number;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  defaultCapacity!: number;
}

export class CreateClassSessionDto {
  @ApiPropertyOptional({ description: 'Optional template UUID to link/autofill from' })
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ApiPropertyOptional({ description: 'Per-session title override (required when templateId is omitted)' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional({ description: 'Per-session description override' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: 'Per-session category override' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: ClassLevel, description: 'Per-session difficulty level override' })
  @IsOptional()
  @IsEnum(ClassLevel)
  level?: ClassLevel;

  @ApiProperty()
  @IsUUID()
  instructorId!: string;

  @ApiPropertyOptional({ enum: ClassMode })
  @IsOptional()
  @IsEnum(ClassMode)
  mode?: ClassMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  locationLabel?: string;

  @ApiProperty({ description: 'ISO-8601 UTC start timestamp' })
  @IsDateString()
  startsAtUtc!: string;

  @ApiProperty({ description: 'ISO-8601 UTC end timestamp' })
  @IsDateString()
  endsAtUtc!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  capacity!: number;

  @ApiPropertyOptional({ enum: ClassSessionStatus, default: ClassSessionStatus.DRAFT })
  @IsOptional()
  @IsEnum(ClassSessionStatus)
  status?: ClassSessionStatus;
}

export class UpdateClassTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: ClassLevel })
  @IsOptional()
  @IsEnum(ClassLevel)
  level?: ClassLevel;

  @ApiPropertyOptional({ enum: ClassMode })
  @IsOptional()
  @IsEnum(ClassMode)
  defaultMode?: ClassMode;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  defaultDurationMinutes?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  defaultCapacity?: number;

  @ApiPropertyOptional({ description: 'Activate or deactivate template' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateClassSessionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ enum: ClassLevel })
  @IsOptional()
  @IsEnum(ClassLevel)
  level?: ClassLevel;

  @ApiPropertyOptional({ enum: ClassSessionStatus })
  @IsOptional()
  @IsEnum(ClassSessionStatus)
  status?: ClassSessionStatus;

  @ApiPropertyOptional({ enum: ClassMode })
  @IsOptional()
  @IsEnum(ClassMode)
  mode?: ClassMode;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  locationLabel?: string;

  @ApiPropertyOptional({ description: 'ISO-8601 UTC start timestamp' })
  @IsOptional()
  @IsDateString()
  startsAtUtc?: string;

  @ApiPropertyOptional({ description: 'ISO-8601 UTC end timestamp' })
  @IsOptional()
  @IsDateString()
  endsAtUtc?: string;
}

export class ListAdminSessionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  fromUtc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  toUtc?: string;

  @ApiPropertyOptional({ enum: ClassSessionStatus })
  @IsOptional()
  @IsEnum(ClassSessionStatus)
  status?: ClassSessionStatus;

  @ApiPropertyOptional({ enum: ClassMode })
  @IsOptional()
  @IsEnum(ClassMode)
  mode?: ClassMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CancelClassSessionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class ListSessionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Inclusive UTC start filter' })
  @IsOptional()
  @IsDateString()
  fromUtc?: string;

  @ApiPropertyOptional({ description: 'Inclusive UTC end filter' })
  @IsOptional()
  @IsDateString()
  toUtc?: string;

  @ApiPropertyOptional({ enum: ClassMode })
  @IsOptional()
  @IsEnum(ClassMode)
  mode?: ClassMode;

  @ApiPropertyOptional({ enum: ClassLevel })
  @IsOptional()
  @IsEnum(ClassLevel)
  level?: ClassLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;
}
