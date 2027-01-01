import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { StructuredLogger } from '../../common/logger/structured-logger.service';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly logger: StructuredLogger) {
    super({
      log: ['warn', 'error'],
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_STARTUP_CONNECTIONS === 'true') {
      return;
    }
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL via Prisma.');
    } catch (error) {
      this.logger.error('Failed to connect to PostgreSQL on startup.', {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Disconnected from PostgreSQL.');
  }

  async ping(): Promise<boolean> {
    await this.$queryRaw`SELECT 1`;
    return true;
  }
}
