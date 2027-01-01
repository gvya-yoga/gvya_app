import { Module } from '@nestjs/common';
import { AcademyConfigModule } from '../academy-config/academy-config.module';
import { AuditModule } from '../audit/audit.module';
import { StorageModule } from '../storage/storage.module';
import { JitsiTokenService } from './jitsi-token.service';
import { LiveClassesController } from './live-classes.controller';
import { LiveClassesService } from './live-classes.service';
import { RecordingsService } from './recordings.service';

@Module({
  imports: [AcademyConfigModule, AuditModule, StorageModule],
  controllers: [LiveClassesController],
  providers: [JitsiTokenService, LiveClassesService, RecordingsService],
  exports: [JitsiTokenService, LiveClassesService, RecordingsService],
})
export class LiveClassesModule {}
