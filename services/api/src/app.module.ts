import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { validateEnv, type AppEnv } from './config/env.schema';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AcademyConfigModule } from './modules/academy-config/academy-config.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { FirebaseAuthGuard } from './modules/auth/firebase-auth.guard';
import { RolesGuard } from './modules/auth/roles.guard';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ClassesModule } from './modules/classes/classes.module';
import { HealthModule } from './modules/health/health.module';
import { InstructorsModule } from './modules/instructors/instructors.module';
import { LiveClassesModule } from './modules/live-classes/live-classes.module';
import { MembershipsModule } from './modules/memberships/memberships.module';
import { StorageModule } from './modules/storage/storage.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => [
        {
          ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
          limit: config.get('THROTTLE_LIMIT', { infer: true }),
        },
      ],
    }),
    PrismaModule,
    RedisModule,
    AuditModule,
    AuthModule,
    HealthModule,
    UsersModule,
    AcademyConfigModule,
    InstructorsModule,
    MembershipsModule,
    ClassesModule,
    BookingsModule,
    StorageModule,
    LiveClassesModule,
    AnnouncementsModule,
    AdminDashboardModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
