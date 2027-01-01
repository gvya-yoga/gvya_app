import { Global, Module } from '@nestjs/common';
import { StructuredLogger } from '../../common/logger/structured-logger.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, StructuredLogger],
  exports: [PrismaService, StructuredLogger],
})
export class PrismaModule {}
