import { Injectable, LoggerService } from '@nestjs/common';

const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'password',
  'token',
  'idtoken',
  'jwt',
  'privatekey',
  'secret',
  'razorpay_key_secret',
  'razorpay_webhook_secret',
  'jitsi_jwt_private_key',
  'jitsi_jwt_secret',
  'jitsi_webhook_secret',
  'jitsi_webhook_auth_token',
  'x-jaas-signature',
  'x-jitsi-signature',
  's3_access_key_id',
  's3_secret_access_key',
  'preauthenticatedlink',
  'playbackurl',
  'uploadurl',
  'fcmtoken',
]);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redact);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redact(v);
      }
    }
    return out;
  }
  return value;
}

@Injectable()
export class StructuredLogger implements LoggerService {
  private write(level: 'debug' | 'info' | 'warn' | 'error', message: string, meta?: unknown): void {
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      message,
    };
    if (meta !== undefined) {
      entry.meta = typeof meta === 'object' ? redact(meta) : meta;
    }
    const line = JSON.stringify(entry);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  log(message: string, meta?: unknown): void {
    this.write('info', message, meta);
  }

  debug(message: string, meta?: unknown): void {
    this.write('debug', message, meta);
  }

  warn(message: string, meta?: unknown): void {
    this.write('warn', message, meta);
  }

  error(message: string, meta?: unknown): void {
    this.write('error', message, meta);
  }
}
