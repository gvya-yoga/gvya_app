import {
  Body,
  Controller,
  Delete,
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
  AdminUpdateUserDto,
  ListUsersQueryDto,
  RegisterDeviceTokenDto,
  UpdateProfileDto,
  UpdateUserRoleDto,
} from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('users/me')
  @ApiOperation({ summary: 'Get authenticated user profile and authoritative role' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user.id);
  }

  @Patch('users/me')
  @ApiOperation({ summary: 'Update own profile (role is never writable by client)' })
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateMe(user.id, dto);
  }

  @Post('users/me/device-tokens')
  @ApiOperation({ summary: 'Register or refresh an FCM device token for current user' })
  registerDeviceToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterDeviceTokenDto,
  ) {
    return this.usersService.registerDeviceToken(user.id, dto);
  }

  @Delete('users/me/device-tokens/:token')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an FCM device token belonging to current user' })
  async removeDeviceToken(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
  ): Promise<void> {
    await this.usersService.removeDeviceToken(user.id, token);
  }

  @Get('admin/users')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List and search users (ADMIN only)' })
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.listUsers(query);
  }

  @Get('admin/users/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get customer/user detail with memberships, bookings & attendance (ADMIN only)' })
  getAdminUserDetail(@Param('id', ParseUUIDPipe) targetUserId: string) {
    return this.usersService.getAdminUserDetail(targetUserId);
  }

  @Patch('admin/users/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Edit permitted profile fields or suspend/reactivate user (ADMIN only, audited)' })
  adminUpdateUser(
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body() dto: AdminUpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.usersService.adminUpdateUser(targetUserId, dto, actor, req.requestId);
  }

  @Patch('admin/users/:id/role')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update user role (ADMIN only, audited)' })
  updateRole(
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.usersService.updateUserRole(targetUserId, dto.role, actor, req.requestId);
  }
}
