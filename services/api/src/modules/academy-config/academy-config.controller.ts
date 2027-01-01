import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateAcademyConfigDto } from './academy-config.dto';
import { AcademyConfigService } from './academy-config.service';

@ApiTags('academy-config')
@ApiBearerAuth()
@Controller()
export class AcademyConfigController {
  constructor(private readonly service: AcademyConfigService) {}

  @Get('academy/config')
  @ApiOperation({ summary: 'Get academy schedule timezone and booking rules' })
  async getPublicConfig() {
    const cfg = await this.service.getConfig();
    return {
      academyName: cfg.academyName,
      timezone: cfg.timezone,
      weekStartDay: cfg.weekStartDay,
      maxBookingsPerWeek: cfg.maxBookingsPerWeek,
      bookingOpenDaysAhead: cfg.bookingOpenDaysAhead,
      bookingCloseMinutesBefore: cfg.bookingCloseMinutesBefore,
      cancelFreeCutoffMinutes: cfg.cancelFreeCutoffMinutes,
      jitsiJoinOpenMinutesBefore: cfg.jitsiJoinOpenMinutesBefore,
      jitsiJoinCloseMinutesAfter: cfg.jitsiJoinCloseMinutesAfter,
    };
  }

  @Patch('admin/academy/config')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update academy configuration (ADMIN only, audited)' })
  async updateConfig(
    @Body() dto: UpdateAcademyConfigDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateConfig(dto, actor, req.requestId);
  }
}
