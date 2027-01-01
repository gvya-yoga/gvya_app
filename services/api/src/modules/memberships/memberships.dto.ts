import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MembershipStatus } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export class CreateMembershipPlanDto {
  @ApiProperty({ example: 'MONTHLY_SADHANA' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  durationDays!: number;

  @ApiPropertyOptional({ nullable: true, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  totalCredits?: number | null;

  @ApiProperty({ description: 'Price in integer minor units (e.g. paise)', minimum: 0 })
  @IsInt()
  @Min(0)
  priceMinor!: number;

  @ApiPropertyOptional({ default: 'INR' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;
}

export class UpdateMembershipPlanDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class GrantMembershipDto {
  @ApiProperty()
  @IsUUID()
  userId!: string;

  @ApiProperty()
  @IsUUID()
  planId!: string;

  @ApiPropertyOptional({ description: 'ISO-8601 UTC start timestamp' })
  @IsOptional()
  @IsDateString()
  validFromUtc?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  note!: string;
}

export class AdjustCreditsDto {
  @ApiProperty({ description: 'Non-zero integer delta (+ grant, - debit)' })
  @IsInt()
  @NotEquals(0)
  delta!: number;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  note!: string;
}

export class UpdateMembershipStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED', 'CANCELLED'] })
  @IsIn(['ACTIVE', 'SUSPENDED', 'CANCELLED'])
  status!: 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class ListAdminMembershipsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: MembershipStatus })
  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
