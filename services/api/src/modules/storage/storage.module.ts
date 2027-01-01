import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { S3StorageService } from './s3-storage.service';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';

@Module({
  imports: [AuditModule],
  controllers: [StorageController],
  providers: [S3StorageService, StorageService],
  exports: [S3StorageService, StorageService],
})
export class StorageModule {}
