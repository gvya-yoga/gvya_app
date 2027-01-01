import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Process liveness probe' })
  live() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe verifying PostgreSQL and Redis connectivity' })
  async ready() {
    const checks: Record<'postgres' | 'redis', 'up' | 'down'> = {
      postgres: 'down',
      redis: 'down',
    };

    try {
      await this.prisma.ping();
      checks.postgres = 'up';
    } catch {
      checks.postgres = 'down';
    }

    try {
      const ok = await this.redis.ping();
      checks.redis = ok ? 'up' : 'down';
    } catch {
      checks.redis = 'down';
    }

    if (checks.postgres !== 'up' || checks.redis !== 'up') {
      throw new DomainException(
        DomainErrorCode.INTERNAL_ERROR,
        'One or more critical dependencies are unavailable.',
        HttpStatus.SERVICE_UNAVAILABLE,
        checks,
      );
    }

    return {
      status: 'ready',
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
