import { z } from 'zod';

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ACADEMY_TIMEZONE: z.string().min(1).default('Asia/Kolkata'),
  ACADEMY_WEEK_START_DAY: z
    .enum(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'])
    .default('MONDAY'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3001,http://localhost:8080'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  REDIS_HOST: z.string().min(1).default('localhost'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_URL: z.string().optional(),

  FIREBASE_PROJECT_ID: z.string().min(1).default('gvya-studio-prod'),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  FIREBASE_CHECK_REVOKED_TOKENS: booleanFromEnv.default(true),
  // Optional server-side comma-separated allowlist of emails provisioned as ADMIN on first Firebase sign-in
  ADMIN_BOOTSTRAP_EMAILS: z.string().optional().default(''),

  THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
  THROTTLE_BOOKING_LIMIT: z.coerce.number().int().min(1).default(20),

  SWAGGER_ENABLED: booleanFromEnv.default(true),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // Live Classes: 8x8 JaaS (server-side only; never expose private keys or webhook credentials to clients)
  JITSI_PROVIDER: z.enum(['JAAS']).default('JAAS'),
  JITSI_SERVER_URL: z.string().optional().default('https://8x8.vc'),
  JITSI_DOMAIN: z.string().optional().default('8x8.vc'),
  JITSI_APP_ID: z.string().optional().default(''),
  JITSI_JWT_ALGORITHM: z.enum(['RS256']).default('RS256'),
  JITSI_JWT_SECRET: z.string().optional().default(''),
  JITSI_JWT_PRIVATE_KEY: z.string().optional().default(''),
  JITSI_JWT_KID: z.string().optional().default(''),
  JITSI_JWT_ISSUER: z.string().optional().default('chat'),
  // JaaS webhook auth: Authorization header token and/or X-Jaas-Signature HMAC-SHA256 secret
  JITSI_WEBHOOK_AUTH_TOKEN: z.string().optional().default(''),
  JITSI_WEBHOOK_SECRET: z.string().optional().default(''),
  JITSI_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  JITSI_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(14400).default(3600),
  // Configurable TBD-08 fallback when AcademyConfig columns are null
  JITSI_DEFAULT_JOIN_OPEN_MINUTES_BEFORE: z.coerce.number().int().min(0).max(180).default(15),
  JITSI_DEFAULT_JOIN_CLOSE_MINUTES_AFTER: z.coerce.number().int().min(0).max(240).default(30),
  // Optional comma-separated additional HTTPS host allowlist for JaaS RECORDING_UPLOADED links
  JAAS_RECORDING_DOWNLOAD_ALLOWED_HOSTS: z.string().optional().default(''),

  // Private S3-compatible object storage (recordings)
  S3_ENDPOINT: z.string().optional().default(''),
  S3_REGION: z.string().optional().default('us-east-1'),
  S3_BUCKET: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_FORCE_PATH_STYLE: booleanFromEnv.default(true),
  S3_PRESIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(300),
  RECORDING_MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).default(2 * 1024 * 1024 * 1024),
  RECORDING_DEFAULT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
  RECORDING_INGEST_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(3),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
