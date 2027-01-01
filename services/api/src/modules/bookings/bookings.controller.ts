import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CancelBookingDto,
  CreateBookingDto,
  ListAdminAttendanceQueryDto,
  ListAdminBookingsQueryDto,
  RecordAttendanceDto,
} from './bookings.dto';
import { BookingsService } from './bookings.service';

@ApiTags('bookings')
@ApiBearerAuth()
@Controller()
export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  @Get('bookings/me')
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: 'List own bookings (CUSTOMER only)' })
  getMyBookings(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyBookings(user.id);
  }

  @Get('bookings/me/weekly-summary')
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: 'Get current academy-week booking quota usage (max 3/week)' })
  getWeeklySummary(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyWeeklySummary(user.id);
  }

  @Post('bookings')
  @Roles(UserRole.CUSTOMER)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique client retry key (min 8 chars)' })
  @ApiOperation({ summary: 'Transactionally book a class session (PostgreSQL-enforced)' })
  createBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createBooking(user, dto.sessionId, idempotencyKey, req.requestId);
  }

  @Post('bookings/:id/cancel')
  @Roles(UserRole.CUSTOMER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel own booking (TBD-04 credit/quota policy preserved)' })
  cancelOwn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: CancelBookingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancelOwnBooking(user, bookingId, dto.reason, req.requestId);
  }

  @Post('instructor/sessions/:id/attendance')
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record attendance for assigned session (INSTRUCTOR/ADMIN)' })
  recordAttendance(
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: RecordAttendanceDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.recordAttendance(sessionId, dto, actor, req.requestId);
  }

  @Get('admin/bookings')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all bookings with filters and pagination (ADMIN only)' })
  listAdminBookings(@Query() query: ListAdminBookingsQueryDto) {
    return this.service.listAdminBookings(query);
  }

  @Get('admin/bookings/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get booking detail with attendance and credit ledger (ADMIN only)' })
  getAdminBookingDetail(@Param('id', ParseUUIDPipe) bookingId: string) {
    return this.service.getAdminBookingDetail(bookingId);
  }

  @Get('admin/attendance')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List attendance records across sessions (ADMIN only)' })
  listAdminAttendance(@Query() query: ListAdminAttendanceQueryDto) {
    return this.service.listAdminAttendance(query);
  }

  @Post('admin/bookings/:id/cancel')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel booking as academy admin (frees weekly slot, audited)' })
  cancelAdmin(
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: CancelBookingDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancelBookingAsAdmin(bookingId, actor, dto.reason, req.requestId);
  }
}
