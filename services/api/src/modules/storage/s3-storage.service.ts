import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AppEnv } from '../../config/env.schema';

function isConfiguredValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.toUpperCase().includes('CHANGE_ME');
}

function isRetryableS3Error(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as {
    name?: string;
    code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const status = e.$metadata?.httpStatusCode;
  if (status && (status === 429 || status >= 500)) {
    return true;
  }
  const code = e.code ?? e.name ?? '';
  return [
    'TimeoutError',
    'RequestTimeout',
    'NetworkingError',
    'ECONNRESET',
    'ECONNREFUSED',
    'ETIMEDOUT',
    'ServiceUnavailable',
    'SlowDown',
    'InternalError',
  ].includes(code);
}

@Injectable()
export class S3StorageService {
  private readonly client: S3Client | null;
  readonly bucket: string;
  readonly presignedTtlSeconds: number;
  readonly maxUploadBytes: number;
  readonly maxRetries: number;

  constructor(config: ConfigService<AppEnv, true>) {
    const endpoint = config.get('S3_ENDPOINT', { infer: true });
    const region = config.get('S3_REGION', { infer: true }) || 'us-east-1';
    this.bucket = config.get('S3_BUCKET', { infer: true });
    const accessKeyId = config.get('S3_ACCESS_KEY_ID', { infer: true });
    const secretAccessKey = config.get('S3_SECRET_ACCESS_KEY', { infer: true });
    const forcePathStyle = config.get('S3_FORCE_PATH_STYLE', { infer: true });
    this.presignedTtlSeconds = config.get('S3_PRESIGNED_URL_TTL_SECONDS', { infer: true });
    this.maxUploadBytes = config.get('RECORDING_MAX_UPLOAD_BYTES', { infer: true });
    this.maxRetries = config.get('RECORDING_INGEST_MAX_RETRIES', { infer: true }) ?? 3;

    if (
      isConfiguredValue(this.bucket) &&
      isConfiguredValue(accessKeyId) &&
      isConfiguredValue(secretAccessKey)
    ) {
      this.client = new S3Client({
        region,
        ...(isConfiguredValue(endpoint) ? { endpoint } : {}),
        forcePathStyle,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private assertClient(): S3Client {
    if (!this.client) {
      throw new Error('Private S3-compatible object storage is not configured.');
    }
    return this.client;
  }

  async withRetry<T>(
    operation: () => Promise<T>,
    options?: { maxRetries?: number; baseDelayMs?: number },
  ): Promise<T> {
    const maxRetries = options?.maxRetries ?? this.maxRetries;
    const baseDelayMs = options?.baseDelayMs ?? 200;
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (err) {
        lastError = err;
        if (attempt >= maxRetries || !isRetryableS3Error(err)) {
          throw err;
        }
        const delay = baseDelayMs * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    throw lastError;
  }

  async checkBucketConnectivity(bucket?: string): Promise<boolean> {
    const client = this.assertClient();
    const targetBucket = bucket ?? this.bucket;
    await client.send(new HeadBucketCommand({ Bucket: targetBucket }));
    return true;
  }

  async ensurePrivateBucket(bucket?: string): Promise<{ bucket: string; created: boolean }> {
    const client = this.assertClient();
    const targetBucket = bucket ?? this.bucket;
    try {
      await client.send(new HeadBucketCommand({ Bucket: targetBucket }));
      return { bucket: targetBucket, created: false };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      const name = (err as { name?: string })?.name;
      if (status !== 404 && name !== 'NotFound' && name !== 'NoSuchBucket') {
        throw err;
      }
      // Create private bucket (never grants public ACL/policy).
      await client.send(new CreateBucketCommand({ Bucket: targetBucket }));
      return { bucket: targetBucket, created: true };
    }
  }

  async uploadObject(params: {
    bucket?: string;
    objectKey: string;
    body: Buffer;
    contentType: string;
    maxRetries?: number;
  }): Promise<{ bucket: string; objectKey: string; sizeBytes: number; etag: string | null }> {
    const client = this.assertClient();
    const bucket = params.bucket ?? this.bucket;

    const result = await this.withRetry(
      () =>
        client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: params.objectKey,
            Body: params.body,
            ContentType: params.contentType,
            ContentLength: params.body.length,
          }),
        ),
      { maxRetries: params.maxRetries },
    );

    return {
      bucket,
      objectKey: params.objectKey,
      sizeBytes: params.body.length,
      etag: result.ETag ?? null,
    };
  }

  async headObject(params: {
    bucket?: string;
    objectKey: string;
  }): Promise<{
    bucket: string;
    objectKey: string;
    contentLength: number;
    contentType: string | null;
    etag: string | null;
  }> {
    const client = this.assertClient();
    const bucket = params.bucket ?? this.bucket;
    const head = await this.withRetry(() =>
      client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: params.objectKey,
        }),
      ),
    );
    return {
      bucket,
      objectKey: params.objectKey,
      contentLength: head.ContentLength ?? 0,
      contentType: head.ContentType ?? null,
      etag: head.ETag ?? null,
    };
  }

  async deleteObject(params: { bucket?: string; objectKey: string }): Promise<void> {
    const client = this.assertClient();
    const bucket = params.bucket ?? this.bucket;
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: params.objectKey,
      }),
    );
  }

  async createPresignedDownloadUrl(params: {
    bucket: string;
    objectKey: string;
    expiresInSeconds?: number;
  }): Promise<{ url: string; expiresAtUtc: string; expiresInSeconds: number }> {
    const client = this.assertClient();
    const expiresInSeconds = Math.min(
      Math.max(params.expiresInSeconds ?? this.presignedTtlSeconds, 60),
      3600,
    );
    const command = new GetObjectCommand({
      Bucket: params.bucket,
      Key: params.objectKey,
    });
    const url = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
    const expiresAtUtc = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
    return { url, expiresAtUtc, expiresInSeconds };
  }

  async createPresignedUploadUrl(params: {
    bucket?: string;
    objectKey: string;
    contentType: string;
    expiresInSeconds?: number;
  }): Promise<{ url: string; bucket: string; objectKey: string; expiresAtUtc: string; expiresInSeconds: number }> {
    const client = this.assertClient();
    const bucket = params.bucket ?? this.bucket;
    const expiresInSeconds = Math.min(
      Math.max(params.expiresInSeconds ?? this.presignedTtlSeconds, 60),
      1800,
    );
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: params.objectKey,
      ContentType: params.contentType,
    });
    const url = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
    const expiresAtUtc = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
    return { url, bucket, objectKey: params.objectKey, expiresAtUtc, expiresInSeconds };
  }
}
