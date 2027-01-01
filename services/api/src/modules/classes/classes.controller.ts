import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CancelClassSessionDto,
  CreateClassSessionDto,
  CreateClassTemplateDto,
  ListAdminSessionsQueryDto,
  ListSessionsQueryDto,
  UpdateClassSessionDto,
  UpdateClassTemplateDto,
} from './classes.dto';
import { ClassesService } from './classes.service';

@ApiTags('classes')
@ApiBearerAuth()
@Controller()
export class ClassesController {
  constructor(private readonly service: ClassesService) {}

  @Get('classes/sessions')
  @ApiOperation({ summary: 'Browse published class sessions with remaining capacity' })
  listPublished(@Query() query: ListSessionsQueryDto) {
    return this.service.listPublishedSessions(query);
  }

  @Get('classes/sessions/:id')
  @ApiOperation({ summary: 'Get class session details' })
  getSession(
    @Param('id', ParseUUIDPipe) sessionId: string,
    @CurrentUser() viewer: AuthenticatedUser,
  ) {
    return this.service.getSessionDetails(sessionId, viewer);
  }

  @Get('instructor/sessions')
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'List sessions assigned to current instructor' })
  listInstructorSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listInstructorSessions(user.id);
  }

  @Get('instructor/sessions/:id/attendees')
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Get minimal-PII attendee roster for assigned session' })
  getAttendees(
    @Param('id', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.getSessionAttendees(sessionId, actor);
  }

  @Get('admin/classes/templates')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all class templates (ADMIN only)' })
  listTemplatesAdmin(@Query('isActive') isActive?: string) {
    const activeFilter =
      isActive === 'true' ? true : isActive === 'false' ? false : undefined;
    return this.service.listTemplatesAdmin(activeFilter);
  }

  @Get('admin/classes/templates/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Retrieve a single class template for autofill (ADMIN only)' })
  getTemplateAdmin(@Param('id', ParseUUIDPipe) templateId: string) {
    return this.service.getTemplateById(templateId);
  }

  @Patch('admin/classes/templates/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update class template (ADMIN only, audited)' })
  updateTemplate(
    @Param('id', ParseUUIDPipe) templateId: string,
    @Body() dto: UpdateClassTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateTemplate(templateId, dto, actor, req.requestId);
  }

  @Get('admin/classes/sessions')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all class sessions across statuses (ADMIN only)' })
  listAdminSessions(@Query() query: ListAdminSessionsQueryDto) {
    return this.service.listAdminSessions(query);
  }

  @Get('admin/classes/sessions/:id/impact')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Preview active bookings impacted by editing/cancelling session (ADMIN only)' })
  getSessionImpact(@Param('id', ParseUUIDPipe) sessionId: string) {
    return this.service.getSessionImpact(sessionId);
  }

  @Post('admin/classes/templates')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create class template (ADMIN only, audited)' })
  createTemplate(
    @Body() dto: CreateClassTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createTemplate(dto, actor, req.requestId);
  }

  @Post('admin/classes/sessions')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Schedule a class session in UTC (ADMIN only, audited)' })
  createSession(
    @Body() dto: CreateClassSessionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createSession(dto, actor, req.requestId);
  }

  @Patch('admin/classes/sessions/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update or publish a class session (ADMIN only, audited)' })
  updateSession(
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: UpdateClassSessionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateSession(sessionId, dto, actor, req.requestId);
  }

  @Post('admin/classes/sessions/:id/cancel')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Cancel session and mark confirmed bookings CANCELLED_BY_ACADEMY' })
  cancelSession(
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: CancelClassSessionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancelSession(sessionId, dto.reason, actor, req.requestId);
  }
}
