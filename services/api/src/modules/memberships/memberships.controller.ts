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
  AdjustCreditsDto,
  CreateMembershipPlanDto,
  GrantMembershipDto,
  ListAdminMembershipsQueryDto,
  UpdateMembershipPlanDto,
  UpdateMembershipStatusDto,
} from './memberships.dto';
import { MembershipsService } from './memberships.service';

@ApiTags('memberships')
@ApiBearerAuth()
@Controller()
export class MembershipsController {
  constructor(private readonly service: MembershipsService) {}

  @Get('membership-plans')
  @ApiOperation({ summary: 'List active published membership plans' })
  listPlans() {
    return this.service.listActivePlans();
  }

  @Get('memberships/me')
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: 'List authenticated customer memberships and credit balance' })
  getMyMemberships(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyMemberships(user.id);
  }

  @Get('memberships/me/:id/credits')
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: 'View append-only credit ledger for own membership' })
  getMyCreditLedger(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) membershipId: string,
  ) {
    return this.service.getMyCreditLedger(user.id, membershipId);
  }

  @Get('admin/membership-plans')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all membership plans including inactive (ADMIN only)' })
  listAllPlansAdmin() {
    return this.service.listAllPlansAdmin();
  }

  @Get('admin/memberships')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List customer memberships with credit balances (ADMIN only)' })
  listAdminMemberships(@Query() query: ListAdminMembershipsQueryDto) {
    return this.service.listAdminMemberships(query);
  }

  @Get('admin/memberships/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get membership detail and immutable credit ledger (ADMIN only)' })
  getAdminMembershipDetail(@Param('id', ParseUUIDPipe) membershipId: string) {
    return this.service.getAdminMembershipDetail(membershipId);
  }

  @Patch('admin/memberships/:id/status')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update membership status (ACTIVE/SUSPENDED/CANCELLED, audited)' })
  updateMembershipStatus(
    @Param('id', ParseUUIDPipe) membershipId: string,
    @Body() dto: UpdateMembershipStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateMembershipStatus(membershipId, dto, actor, req.requestId);
  }

  @Post('admin/membership-plans')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create membership plan (ADMIN only, audited)' })
  createPlan(
    @Body() dto: CreateMembershipPlanDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createPlan(dto, actor, req.requestId);
  }

  @Patch('admin/membership-plans/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update or deactivate membership plan (ADMIN only, audited)' })
  updatePlan(
    @Param('id', ParseUUIDPipe) planId: string,
    @Body() dto: UpdateMembershipPlanDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updatePlan(planId, dto, actor, req.requestId);
  }

  @Post('admin/memberships/grant')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Manually grant an active membership (ADMIN only, audited)' })
  grantMembership(
    @Body() dto: GrantMembershipDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.grantMembership(dto, actor, req.requestId);
  }

  @Post('admin/memberships/:id/adjust-credits')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Append an admin credit adjustment entry (ADMIN only, audited)' })
  adjustCredits(
    @Param('id', ParseUUIDPipe) membershipId: string,
    @Body() dto: AdjustCreditsDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.adjustCredits(membershipId, dto, actor, req.requestId);
  }
}
