import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
import { PresignUploadDto } from './storage.dto';
import { StorageService } from './storage.service';

@ApiTags('storage')
@ApiBearerAuth()
@Controller('storage')
export class StorageController {
  constructor(private readonly service: StorageService) {}

  @Post('presign-upload')
  @Roles(UserRole.INSTRUCTOR, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Generate short-lived pre-signed PUT URL for private recording upload',
  })
  presignUpload(
    @Body() dto: PresignUploadDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.presignRecordingUpload(dto, actor, req.requestId);
  }

  @Get('objects/:id/download-url')
  @ApiOperation({
    summary: 'Generate short-lived pre-signed GET URL for an authorized private object',
  })
  downloadUrl(
    @Param('id', ParseUUIDPipe) storageObjectId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createAuthorizedDownloadUrl(storageObjectId, actor, req.requestId);
  }
}
