import { ApiPropertyOptional } from '@nestjs/swagger';
import { WeekStartDay } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateAcademyConfigDto {
  @ApiPropertyOptional({ example: 'Guinness Vijay Yoga Academy' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  academyName?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ enum: WeekStartDay })
  @IsOptional()
  @IsEnum(WeekStartDay)
  weekStartDay?: WeekStartDay;

  @ApiPropertyOptional({ minimum: 1, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxBookingsPerWeek?: number;

  @ApiPropertyOptional({ nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  bookingOpenDaysAhead?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  bookingCloseMinutesBefore?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  cancelFreeCutoffMinutes?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  jitsiJoinOpenMinutesBefore?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  jitsiJoinCloseMinutesAfter?: number | null;
}
