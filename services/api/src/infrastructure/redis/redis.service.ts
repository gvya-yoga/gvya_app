import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { StructuredLogger } from '../../common/logger/structured-logger.service';
import type { AppEnv } from '../../config/env.schema';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(
    config: ConfigService<AppEnv, true>,
    private readonly logger: StructuredLogger,
  ) {
    const redisUrl = config.get('REDIS_URL', { infer: true });
    if (redisUrl && redisUrl.length > 0) {
      this.client = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
      });
    } else {
      this.client = new Redis({
        host: config.get('REDIS_HOST', { infer: true }),
        port: config.get('REDIS_PORT', { infer: true }),
        password: config.get('REDIS_PASSWORD', { infer: true }) || undefined,
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
      });
    }

    this.client.on('error', (error) => {
      this.logger.warn('Redis client error', { errorMessage: error.message });
    });
  }

  async ping(): Promise<boolean> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    }
    const pong = await this.client.ping();
    return pong === 'PONG';
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end' && this.client.status !== 'wait') {
      await this.client.quit();
      this.logger.log('Disconnected from Redis.');
    }
  }
}
