import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  createPrivateKey,
  createSign,
  createHash,
  timingSafeEqual,
  type KeyObject,
} from 'node:crypto';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import type { AppEnv } from '../../config/env.schema';

export interface IssueJitsiJwtParams {
  roomSlug: string;
  userId: string;
  displayName: string;
  email?: string | null;
  isModerator: boolean;
  recordingEnabled: boolean;
  notBeforeUtc: Date;
  expiresAtUtc: Date;
}

export interface IssuedJitsiToken {
  provider: 'JAAS';
  serverUrl: string;
  domain: string;
  roomName: string;
  jwt: string;
  algorithm: 'RS256';
  expiresAtUtc: string;
  notBeforeUtc: string;
}

export type WebhookAuthMode = 'NONE' | 'AUTHORIZATION_HEADER' | 'JAAS_SIGNATURE' | 'BOTH';

export interface JaasProviderStatus {
  provider: 'JAAS';
  configured: boolean;
  algorithm: 'RS256';
  serverUrl: string | null;
  appIdConfigured: boolean;
  kidConfigured: boolean;
  privateKeyConfigured: boolean;
  webhookConfigured: boolean;
  webhookAuthMode: WebhookAuthMode;
}

export interface JaasWebhookAuthResult {
  verified: true;
  authMethod: Exclude<WebhookAuthMode, 'NONE'>;
}

function isConfiguredValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.toUpperCase().includes('CHANGE_ME');
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Constant-time string comparison via SHA-256 digests so comparison length
 * never leaks secret length via timing side channels.
 */
function safeEqualString(expected: string, actual: string): boolean {
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  const actualDigest = createHash('sha256').update(actual, 'utf8').digest();
  return timingSafeEqual(expectedDigest, actualDigest);
}

function parseJaasSignatureHeader(
  header: string,
): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of header.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 't' && /^\d+$/.test(val)) {
      timestamp = Number(val);
    } else if (key === 'v1' && val.length > 0) {
      signatures.push(val);
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return null;
  }
  return { timestamp, signatures };
}

@Injectable()
export class JitsiTokenService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  private parsePrivateKey(rawPrivateKey: string | undefined): KeyObject | null {
    if (!isConfiguredValue(rawPrivateKey)) return null;
    try {
      const normalized = rawPrivateKey!.trim().replace(/\\n/g, '\n');
      const key = createPrivateKey(normalized);
      return key.asymmetricKeyType === 'rsa' ? key : null;
    } catch {
      return null;
    }
  }

  private isValidJaasKid(appId: string | undefined, kid: string | undefined): boolean {
    if (!isConfiguredValue(appId) || !isConfiguredValue(kid)) return false;
    const trimmedAppId = appId!.trim();
    const trimmedKid = kid!.trim();
    // 8x8 JaaS requires kid in the format "<appId>/<keyId>"
    if (!trimmedKid.startsWith(`${trimmedAppId}/`)) return false;
    const keySuffix = trimmedKid.slice(trimmedAppId.length + 1).trim();
    return keySuffix.length > 0 && !keySuffix.includes('/');
  }

  getWebhookAuthMode(): WebhookAuthMode {
    const hasAuthToken = isConfiguredValue(this.config.get('JITSI_WEBHOOK_AUTH_TOKEN', { infer: true }));
    const hasSecret = isConfiguredValue(this.config.get('JITSI_WEBHOOK_SECRET', { infer: true }));
    if (hasAuthToken && hasSecret) return 'BOTH';
    if (hasAuthToken) return 'AUTHORIZATION_HEADER';
    if (hasSecret) return 'JAAS_SIGNATURE';
    return 'NONE';
  }

  getConfigurationStatus(): JaasProviderStatus {
    const rawServerUrl = this.config.get('JITSI_SERVER_URL', { infer: true });
    const domain = this.config.get('JITSI_DOMAIN', { infer: true });
    const appId = this.config.get('JITSI_APP_ID', { infer: true });
    const kid = this.config.get('JITSI_JWT_KID', { infer: true });
    const rawPrivateKey = this.config.get('JITSI_JWT_PRIVATE_KEY', { infer: true });

    const serverUrl = this.resolveServerUrl(rawServerUrl, domain);
    const appIdConfigured = isConfiguredValue(appId);
    const kidConfigured = this.isValidJaasKid(appId, kid);
    const privateKeyConfigured = this.parsePrivateKey(rawPrivateKey) !== null;
    const webhookAuthMode = this.getWebhookAuthMode();

    return {
      provider: 'JAAS',
      configured:
        Boolean(serverUrl) && appIdConfigured && kidConfigured && privateKeyConfigured,
      algorithm: 'RS256',
      serverUrl,
      appIdConfigured,
      kidConfigured,
      privateKeyConfigured,
      webhookConfigured: webhookAuthMode !== 'NONE',
      webhookAuthMode,
    };
  }

  getTokenTtlSeconds(): number {
    return this.config.get('JITSI_TOKEN_TTL_SECONDS', { infer: true });
  }

  getDefaultJoinOpenMinutesBefore(): number {
    return this.config.get('JITSI_DEFAULT_JOIN_OPEN_MINUTES_BEFORE', { infer: true });
  }

  getDefaultJoinCloseMinutesAfter(): number {
    return this.config.get('JITSI_DEFAULT_JOIN_CLOSE_MINUTES_AFTER', { infer: true });
  }

  issueRoomToken(params: IssueJitsiJwtParams): IssuedJitsiToken {
    const rawServerUrl = this.config.get('JITSI_SERVER_URL', { infer: true });
    const domain = this.config.get('JITSI_DOMAIN', { infer: true });
    const rawAppId = this.config.get('JITSI_APP_ID', { infer: true });
    const issuer = this.config.get('JITSI_JWT_ISSUER', { infer: true }) || 'chat';
    const rawKid = this.config.get('JITSI_JWT_KID', { infer: true });
    const rawPrivateKey = this.config.get('JITSI_JWT_PRIVATE_KEY', { infer: true });

    const serverUrl = this.resolveServerUrl(rawServerUrl, domain);
    if (!serverUrl || !isConfiguredValue(rawAppId)) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_UNAVAILABLE,
        '8x8 JaaS live class provider is not configured for this environment.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const appId = rawAppId.trim();
    if (!this.isValidJaasKid(appId, rawKid)) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_UNAVAILABLE,
        '8x8 JaaS JWT key ID (JITSI_JWT_KID) is missing or does not match "<JITSI_APP_ID>/<keyId>".',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const privateKey = this.parsePrivateKey(rawPrivateKey);
    if (!privateKey) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_UNAVAILABLE,
        '8x8 JaaS RS256 private signing key is missing or invalid.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const kid = rawKid.trim();
    const iat = Math.floor(Date.now() / 1000);
    const nbf = Math.min(iat, Math.floor(params.notBeforeUtc.getTime() / 1000));
    const maxExp = iat + this.getTokenTtlSeconds();
    const exp = Math.min(Math.floor(params.expiresAtUtc.getTime() / 1000), maxExp);
    if (exp <= iat) {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_WINDOW_CLOSED,
        'The joining window for this live class has ended.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const parsedDomain = new URL(serverUrl).host;
    // 8x8 JaaS requires "<appId>/<roomSlug>" on the client SDK while JWT carries roomSlug.
    const clientRoomName = `${appId}/${params.roomSlug}`;

    const header: Record<string, string> = {
      alg: 'RS256',
      typ: 'JWT',
      kid,
    };

    const payload: Record<string, unknown> = {
      aud: 'jitsi',
      iss: issuer.trim() || 'chat',
      sub: appId,
      room: params.roomSlug,
      iat,
      nbf,
      exp,
      moderator: params.isModerator,
      context: {
        user: {
          id: params.userId,
          name: params.displayName,
          ...(params.email ? { email: params.email } : {}),
          moderator: params.isModerator ? 'true' : 'false',
          affiliation: params.isModerator ? 'owner' : 'member',
        },
        features: {
          recording: params.isModerator && params.recordingEnabled ? 'true' : 'false',
          livestreaming: 'false',
          'screen-sharing': params.isModerator ? 'true' : 'false',
          'outbound-call': 'false',
          'inbound-call': 'false',
          'sip-outbound-call': 'false',
          'sip-inbound-call': 'false',
          transcription: 'false',
        },
      },
    };

    const encodedHeader = base64UrlEncode(JSON.stringify(header));
    const encodedPayload = base64UrlEncode(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(privateKey);

    const jwt = `${signingInput}.${base64UrlEncode(signature)}`;

    return {
      provider: 'JAAS',
      serverUrl,
      domain: parsedDomain,
      roomName: clientRoomName,
      jwt,
      algorithm: 'RS256',
      expiresAtUtc: new Date(exp * 1000).toISOString(),
      notBeforeUtc: new Date(nbf * 1000).toISOString(),
    };
  }

  /**
   * Verifies incoming 8x8 JaaS webhooks using the authentication mechanism(s)
   * configured for this deployment:
   * - Static Authorization header (`JITSI_WEBHOOK_AUTH_TOKEN`): matches `Authorization`
   *   header verbatim if token starts with `Bearer `/`Basic `, otherwise matches `Bearer <token>`.
   * - Cryptographic `X-Jaas-Signature` header (`JITSI_WEBHOOK_SECRET`): format
   *   `t=<unix_seconds>,v1=<base64_hmac_sha256>` computed over `<t>.<rawBody>`,
   *   with replay-window validation (`JITSI_WEBHOOK_TOLERANCE_SECONDS`).
   *
   * If both are configured, BOTH must verify. If neither is configured, fails closed (503).
   * Never accepts legacy X-Jitsi-Signature headers as interchangeable with JaaS auth.
   */
  verifyJaasWebhookAuth(params: {
    rawBody: Buffer | undefined;
    authorizationHeader: string | undefined;
    jaasSignatureHeader: string | undefined;
    nowSeconds?: number;
  }): JaasWebhookAuthResult {
    const mode = this.getWebhookAuthMode();
    if (mode === 'NONE') {
      throw new DomainException(
        DomainErrorCode.LIVE_CLASS_UNAVAILABLE,
        'JaaS webhook authentication is not configured.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    if (mode === 'AUTHORIZATION_HEADER' || mode === 'BOTH') {
      const configuredToken = this.config.get('JITSI_WEBHOOK_AUTH_TOKEN', { infer: true }).trim();
      const expectedHeader = /^(Bearer|Basic)\s+/i.test(configuredToken)
        ? configuredToken
        : `Bearer ${configuredToken}`;
      const receivedHeader = params.authorizationHeader?.trim() ?? '';

      if (!receivedHeader || !safeEqualString(expectedHeader, receivedHeader)) {
        throw new DomainException(
          DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          'Missing or invalid webhook Authorization header.',
          HttpStatus.UNAUTHORIZED,
        );
      }
    }

    if (mode === 'JAAS_SIGNATURE' || mode === 'BOTH') {
      const webhookSecret = this.config.get('JITSI_WEBHOOK_SECRET', { infer: true }).trim();
      const toleranceSeconds = this.config.get('JITSI_WEBHOOK_TOLERANCE_SECONDS', { infer: true });

      if (!params.rawBody || params.rawBody.length === 0 || !params.jaasSignatureHeader) {
        throw new DomainException(
          DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          'Missing raw request body or X-Jaas-Signature header.',
          HttpStatus.UNAUTHORIZED,
        );
      }

      const parsed = parseJaasSignatureHeader(params.jaasSignatureHeader);
      if (!parsed) {
        throw new DomainException(
          DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          'Malformed X-Jaas-Signature header.',
          HttpStatus.UNAUTHORIZED,
        );
      }

      const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
      if (Math.abs(nowSeconds - parsed.timestamp) > toleranceSeconds) {
        throw new DomainException(
          DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          'X-Jaas-Signature timestamp is outside the allowed tolerance window.',
          HttpStatus.UNAUTHORIZED,
        );
      }

      const signedPayload = Buffer.concat([
        Buffer.from(`${parsed.timestamp}.`, 'utf8'),
        params.rawBody,
      ]);
      const expectedBase64 = createHmac('sha256', webhookSecret)
        .update(signedPayload)
        .digest('base64');

      const matched = parsed.signatures.some((sig) => safeEqualString(expectedBase64, sig));
      if (!matched) {
        throw new DomainException(
          DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          'Invalid X-Jaas-Signature header.',
          HttpStatus.UNAUTHORIZED,
        );
      }
    }

    return {
      verified: true,
      authMethod: mode,
    };
  }

  private resolveServerUrl(rawServerUrl: string, rawDomain: string): string | null {
    const candidate = isConfiguredValue(rawServerUrl)
      ? rawServerUrl.trim()
      : isConfiguredValue(rawDomain)
        ? rawDomain.trim()
        : '';
    if (!candidate) return null;
    const withScheme = candidate.startsWith('http://') || candidate.startsWith('https://')
      ? candidate
      : `https://${candidate}`;
    try {
      const parsed = new URL(withScheme);
      // Reject public meet.jit.si because GVYA requires JWT-authenticated 8x8 JaaS.
      if (parsed.hostname.toLowerCase() === 'meet.jit.si') {
        return null;
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
      }
      return withScheme.replace(/\/+$/, '');
    } catch {
      return null;
    }
  }
}
