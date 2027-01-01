import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
  CreateAnnouncementDto,
  ListAnnouncementsQueryDto,
  UpdateAnnouncementDto,
} from './announcements.dto';
import { AnnouncementsService } from './announcements.service';

@ApiTags('announcements')
@ApiBearerAuth()
@Controller('admin/announcements')
@Roles(UserRole.ADMIN)
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @Get()
  @ApiOperation({ summary: 'List academy announcements (ADMIN only)' })
  list(@Query() query: ListAnnouncementsQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get announcement detail (ADMIN only)' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getById(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create announcement draft or scheduled announcement (ADMIN only, audited)' })
  create(
    @Body() dto: CreateAnnouncementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.create(dto, actor, req.requestId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update announcement (ADMIN only, audited)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAnnouncementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.update(id, dto, actor, req.requestId);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish announcement and queue notification log entries (ADMIN only, audited)' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.publish(id, actor, req.requestId);
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unpublish announcement (ADMIN only, audited)' })
  unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.unpublish(id, actor, req.requestId);
  }
}
