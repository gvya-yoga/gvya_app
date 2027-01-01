import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateInstructorDto, UpsertInstructorDto } from './instructors.dto';
import { InstructorsService } from './instructors.service';

@ApiTags('instructors')
@ApiBearerAuth()
@Controller()
export class InstructorsController {
  constructor(private readonly service: InstructorsService) {}

  @Get('instructors')
  @ApiOperation({ summary: 'List active GVYA instructors (public-safe fields only)' })
  listActive() {
    return this.service.listActive();
  }

  @Get('admin/instructors')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all instructors and eligible users (ADMIN only)' })
  listAllAdmin() {
    return this.service.listAllAdmin();
  }

  @Get('admin/instructors/:userId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get instructor profile, assigned sessions & availability (ADMIN only)' })
  getDetail(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.service.getAdminInstructorDetail(userId);
  }

  @Post('admin/instructors')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create or update an instructor profile (ADMIN only, audited)' })
  upsert(
    @Body() dto: UpsertInstructorDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.upsertInstructor(dto, actor, req.requestId);
  }

  @Patch('admin/instructors/:userId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update instructor profile or activate/deactivate (ADMIN only, audited)' })
  update(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateInstructorDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateInstructor(userId, dto, actor, req.requestId);
  }
}
