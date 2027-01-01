import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { StructuredLogger } from './common/logger/structured-logger.service';
import type { AppEnv } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  const logger = app.get(StructuredLogger);
  app.useLogger(logger);

  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const port = config.get('API_PORT', { infer: true });
  const originsRaw = config.get('CORS_ALLOWED_ORIGINS', { infer: true });
  const allowedOrigins = originsRaw
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  app.use(helmet());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Request-Id',
      'X-Jaas-Signature',
      'X-Jitsi-Signature',
    ],
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('GVYA Backend API')
      .setDescription('Guinness Vijay Yoga Academy — Modular Monolith API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
    logger.log(`Swagger docs enabled at /api/docs`);
  }

  await app.listen(port);
  logger.log(`GVYA API listening on port ${port}`, {
    env: config.get('NODE_ENV', { infer: true }),
    firebaseProjectId: config.get('FIREBASE_PROJECT_ID', { infer: true }),
  });
}

bootstrap().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', message: 'Fatal bootstrap error', error: error instanceof Error ? error.message : String(error) })}\n`,
  );
  process.exit(1);
});
