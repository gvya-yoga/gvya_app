import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import {
  CurrentUser,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateRecordingDto,
  JitsiWebhookEventDto,
  ReportParticipantEventDto,
  UpdateLiveRoomSettingsDto,
  UpdateRecordingStatusDto,
} from './live-classes.dto';
import { LiveClassesService } from './live-classes.service';
import { RecordingsService } from './recordings.service';

@ApiTags('live-classes')
@Controller()
export class LiveClassesController {
  constructor(
    private readonly liveClasses: LiveClassesService,
    private readonly recordings: RecordingsService,
  ) {}

  @Get('live-classes/provider-status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check whether Jitsi deployment is configured (no secrets exposed)' })
  getProviderStatus() {
    return this.liveClasses.getProviderStatus();
  }

  @Get('live-classes/sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List upcoming and currently live online sessions with eligibility flags' })
  listOnlineSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.liveClasses.listCustomerOnlineSessions(user);
  }

  @Get('live-classes/sessions/:sessionId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get online session details, room status, and join eligibility' })
  getOnlineSessionDetails(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() viewer: AuthenticatedUser,
  ) {
    return this.liveClasses.getOnlineSessionDetails(sessionId, viewer);
  }

  @Get('live-classes/sessions/:sessionId/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get live room status and active participant count' })
  getRoomStatus(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() viewer: AuthenticatedUser,
  ) {
    return this.liveClasses.getRoomStatus(sessionId, viewer);
  }

  @Post('live-classes/sessions/:sessionId/token')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Issue short-lived Jitsi room JWT for an authorized booked customer (never moderator)',
  })
  issueCustomerToken(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.liveClasses.issueCustomerJoinToken(sessionId, user, req.requestId);
  }

  @Post('live-classes/sessions/:sessionId/events')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record idempotent client-reported join/leave/rejoin event (advisory)',
  })
  recordParticipantEvent(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: ReportParticipantEventDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.liveClasses.recordParticipantEvent(sessionId, dto, actor);
  }

  // ---- Instructor / Admin ----

  @Get('instructor/live-classes/sessions')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'List online sessions assigned to instructor (or all for ADMIN)' })
  listInstructorOnlineSessions(@CurrentUser() actor: AuthenticatedUser) {
    return this.liveClasses.listInstructorOnlineSessions(actor);
  }

  @Post('instructor/live-classes/sessions/:sessionId/host-token')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start/open room and issue moderator Jitsi JWT for assigned instructor' })
  issueHostToken(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.liveClasses.issueInstructorJoinToken(sessionId, actor, req.requestId);
  }

  @Post('instructor/live-classes/sessions/:sessionId/end')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End live class and close open participant intervals' })
  endSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.liveClasses.endLiveSession(sessionId, actor, req.requestId);
  }

  @Patch('instructor/live-classes/sessions/:sessionId/settings')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Update live room recording flag and consent notice' })
  updateRoomSettings(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: UpdateLiveRoomSettingsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.liveClasses.updateRoomSettings(sessionId, dto, actor, req.requestId);
  }

  @Get('instructor/live-classes/sessions/:sessionId/participants')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'View deduplicated live participants & attendance summary (minimal PII)' })
  getParticipants(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.liveClasses.getRoomParticipantsAndAttendance(sessionId, actor);
  }

  // ---- 8x8 JaaS Webhook (Authorization header and/or X-Jaas-Signature verified) ----

  @Public()
  @Post('live-classes/webhooks/jitsi')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({ name: 'Authorization', required: false, description: 'JaaS configured Authorization header' })
  @ApiHeader({ name: 'X-Jaas-Signature', required: false, description: 'JaaS HMAC-SHA256 signature (t=...,v1=...)' })
  @ApiOperation({ summary: 'Authoritative verified 8x8 JaaS webhook ingestion (room, participant, recording events)' })
  handleJitsiWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-jaas-signature') jaasSignature: string | undefined,
    @Body() dto: JitsiWebhookEventDto,
  ) {
    return this.liveClasses.handleWebhook(
      req.rawBody,
      {
        authorizationHeader: authorization,
        jaasSignatureHeader: jaasSignature,
      },
      dto,
    );
  }

  // ---- Recordings ----

  @Get('recordings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List recordings the authenticated user is authorized to access' })
  listRecordings(@CurrentUser() user: AuthenticatedUser) {
    return this.recordings.listAccessibleRecordings(user);
  }

  @Get('recordings/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get recording details and playback eligibility (no raw URL)' })
  getRecordingDetails(
    @Param('id', ParseUUIDPipe) recordingId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.recordings.getRecordingDetails(recordingId, user);
  }

  @Post('recordings/:id/playback-url')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Issue short-lived pre-signed playback URL after server-side entitlement & expiry checks',
  })
  getPlaybackUrl(
    @Param('id', ParseUUIDPipe) recordingId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.recordings.getAuthorizedPlaybackUrl(recordingId, user, req.requestId);
  }

  @Get('admin/live-classes/sessions/:sessionId/recordings')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List recording metadata for a session (ADMIN only, no permanent URLs)' })
  listSessionRecordings(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.recordings.listRecordingsForSessionAdmin(sessionId);
  }

  @Post('instructor/recordings')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create recording metadata entry for an assigned session' })
  createRecording(
    @Body() dto: CreateRecordingDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.recordings.createRecording(dto, actor, req.requestId);
  }

  @Patch('instructor/recordings/:id/status')
  @ApiBearerAuth()
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Update recording processing status (queues notification on READY)' })
  updateRecordingStatus(
    @Param('id', ParseUUIDPipe) recordingId: string,
    @Body() dto: UpdateRecordingStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.recordings.updateRecordingStatus(recordingId, dto, actor, req.requestId);
  }
}
