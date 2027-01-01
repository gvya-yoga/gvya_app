import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, createVerify, generateKeyPairSync } from 'node:crypto';
import type { AppEnv } from '../src/config/env.schema';
import { DomainErrorCode } from '../src/common/errors/domain-exception';
import { JitsiTokenService } from '../src/modules/live-classes/jitsi-token.service';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const TEST_PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const TEST_APP_ID = 'vpaas-magic-cookie-test-tenant';
const TEST_KID = `${TEST_APP_ID}/key-1`;

function makeConfig(overrides: Partial<AppEnv>): ConfigService<AppEnv, true> {
  const values: Record<string, unknown> = {
    JITSI_PROVIDER: 'JAAS',
    JITSI_SERVER_URL: 'https://8x8.vc',
    JITSI_DOMAIN: '8x8.vc',
    JITSI_APP_ID: '',
    JITSI_JWT_ALGORITHM: 'RS256',
    JITSI_JWT_SECRET: '',
    JITSI_JWT_PRIVATE_KEY: '',
    JITSI_JWT_KID: '',
    JITSI_JWT_ISSUER: 'chat',
    JITSI_WEBHOOK_AUTH_TOKEN: '',
    JITSI_WEBHOOK_SECRET: '',
    JITSI_WEBHOOK_TOLERANCE_SECONDS: 300,
    JITSI_TOKEN_TTL_SECONDS: 3600,
    JITSI_DEFAULT_JOIN_OPEN_MINUTES_BEFORE: 15,
    JITSI_DEFAULT_JOIN_CLOSE_MINUTES_AFTER: 30,
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<AppEnv, true>;
}

function decodeJwtPart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

function signJaasWebhook(rawBody: Buffer, secret: string, timestamp: number): string {
  const signedPayload = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
  const v1 = createHmac('sha256', secret).update(signedPayload).digest('base64');
  return `t=${timestamp},v1=${v1}`;
}

describe('JitsiTokenService (8x8 JaaS)', () => {
  const now = Date.now();
  const baseParams = {
    roomSlug: 'gvya-test-room-001',
    userId: '11111111-1111-1111-1111-111111111111',
    displayName: 'Test Practitioner',
    email: 'test@example.invalid',
    isModerator: false,
    recordingEnabled: false,
    notBeforeUtc: new Date(now - 60_000),
    expiresAtUtc: new Date(now + 1800_000),
  };

  it('fails closed when JaaS App ID, kid, or private key is missing or contains placeholders', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_APP_ID: 'CHANGE_ME',
        JITSI_JWT_KID: 'CHANGE_ME',
        JITSI_JWT_PRIVATE_KEY: 'CHANGE_ME',
      }),
    );

    const status = svc.getConfigurationStatus();
    expect(status.provider).toBe('JAAS');
    expect(status.configured).toBe(false);
    expect(status.appIdConfigured).toBe(false);
    expect(status.kidConfigured).toBe(false);
    expect(status.privateKeyConfigured).toBe(false);
    expect(status.webhookConfigured).toBe(false);
    expect(status.webhookAuthMode).toBe('NONE');

    expect(() => svc.issueRoomToken(baseParams)).toThrow(
      expect.objectContaining({ code: DomainErrorCode.LIVE_CLASS_UNAVAILABLE }),
    );
  });

  it('fails closed when kid does not match <appId>/<keyId> format', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_APP_ID: TEST_APP_ID,
        JITSI_JWT_KID: 'wrong-tenant/key-1',
        JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
      }),
    );

    expect(svc.getConfigurationStatus().kidConfigured).toBe(false);
    expect(svc.getConfigurationStatus().configured).toBe(false);
    expect(() => svc.issueRoomToken(baseParams)).toThrow(
      expect.objectContaining({ code: DomainErrorCode.LIVE_CLASS_UNAVAILABLE }),
    );
  });

  it('fails closed when RSA private key is malformed', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_APP_ID: TEST_APP_ID,
        JITSI_JWT_KID: TEST_KID,
        JITSI_JWT_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\ninvalid\n-----END PRIVATE KEY-----',
      }),
    );

    expect(svc.getConfigurationStatus().privateKeyConfigured).toBe(false);
    expect(svc.getConfigurationStatus().configured).toBe(false);
    expect(() => svc.issueRoomToken(baseParams)).toThrow(
      expect.objectContaining({ code: DomainErrorCode.LIVE_CLASS_UNAVAILABLE }),
    );
  });

  it('rejects public meet.jit.si when 8x8 JaaS JWT auth is required', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_SERVER_URL: 'https://meet.jit.si',
        JITSI_APP_ID: TEST_APP_ID,
        JITSI_JWT_KID: TEST_KID,
        JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
      }),
    );

    expect(svc.getConfigurationStatus().configured).toBe(false);
    expect(() => svc.issueRoomToken(baseParams)).toThrow(
      expect.objectContaining({ code: DomainErrorCode.LIVE_CLASS_UNAVAILABLE }),
    );
  });

  it('issues verifiable RS256 customer and instructor JaaS JWTs with correct kid, room naming, permissions, and short TTL', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_SERVER_URL: 'https://8x8.vc',
        JITSI_APP_ID: TEST_APP_ID,
        JITSI_JWT_KID: TEST_KID,
        // Also verify escaped newline PEM handling (common in .env files)
        JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM.replace(/\n/g, '\\n'),
        JITSI_TOKEN_TTL_SECONDS: 900,
      }),
    );

    const status = svc.getConfigurationStatus();
    expect(status).toMatchObject({
      provider: 'JAAS',
      configured: true,
      algorithm: 'RS256',
      serverUrl: 'https://8x8.vc',
      appIdConfigured: true,
      kidConfigured: true,
      privateKeyConfigured: true,
    });
    // Ensure no secret keys appear in provider status payload
    expect(JSON.stringify(status)).not.toContain('BEGIN PRIVATE KEY');

    // Customer token (always non-moderator, recording disabled)
    const cust = svc.issueRoomToken({
      ...baseParams,
      isModerator: false,
      recordingEnabled: true,
    });
    expect(cust.provider).toBe('JAAS');
    expect(cust.algorithm).toBe('RS256');
    expect(cust.serverUrl).toBe('https://8x8.vc');
    expect(cust.domain).toBe('8x8.vc');
    expect(cust.roomName).toBe(`${TEST_APP_ID}/${baseParams.roomSlug}`);

    const [ch, cp, cs] = cust.jwt.split('.');
    const custVerifier = createVerify('RSA-SHA256');
    custVerifier.update(`${ch}.${cp}`);
    custVerifier.end();
    expect(custVerifier.verify(publicKey, Buffer.from(cs, 'base64url'))).toBe(true);

    const custHeader = decodeJwtPart(ch);
    const custPayload = decodeJwtPart(cp);
    expect(custHeader).toMatchObject({ alg: 'RS256', typ: 'JWT', kid: TEST_KID });
    expect(custPayload.aud).toBe('jitsi');
    expect(custPayload.iss).toBe('chat');
    expect(custPayload.sub).toBe(TEST_APP_ID);
    expect(custPayload.room).toBe(baseParams.roomSlug);
    expect(custPayload.moderator).toBe(false);
    expect((custPayload.exp as number) - (custPayload.iat as number)).toBeLessThanOrEqual(900);
    const custContext = custPayload.context as {
      user: Record<string, string>;
      features: Record<string, string>;
    };
    expect(custContext.user.id).toBe(baseParams.userId);
    expect(custContext.user.name).toBe(baseParams.displayName);
    expect(custContext.user.moderator).toBe('false');
    expect(custContext.user.affiliation).toBe('member');
    expect(custContext.features.recording).toBe('false');
    expect(custContext.features['screen-sharing']).toBe('false');

    // Instructor token (moderator=true, recording enabled when session allows)
    const host = svc.issueRoomToken({
      ...baseParams,
      isModerator: true,
      recordingEnabled: true,
    });
    const [hh, hp, hs] = host.jwt.split('.');
    const hostVerifier = createVerify('RSA-SHA256');
    hostVerifier.update(`${hh}.${hp}`);
    hostVerifier.end();
    expect(hostVerifier.verify(publicKey, Buffer.from(hs, 'base64url'))).toBe(true);

    const hostPayload = decodeJwtPart(hp);
    expect(hostPayload.moderator).toBe(true);
    const hostContext = hostPayload.context as {
      user: Record<string, string>;
      features: Record<string, string>;
    };
    expect(hostContext.user.moderator).toBe('true');
    expect(hostContext.user.affiliation).toBe('owner');
    expect(hostContext.features.recording).toBe('true');
    expect(hostContext.features['screen-sharing']).toBe('true');
  });

  it('rejects expired join windows', () => {
    const svc = new JitsiTokenService(
      makeConfig({
        JITSI_APP_ID: TEST_APP_ID,
        JITSI_JWT_KID: TEST_KID,
        JITSI_JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
      }),
    );

    expect(() =>
      svc.issueRoomToken({
        ...baseParams,
        notBeforeUtc: new Date(now - 3_600_000),
        expiresAtUtc: new Date(now - 60_000),
      }),
    ).toThrow(expect.objectContaining({ code: DomainErrorCode.LIVE_CLASS_WINDOW_CLOSED }));
  });

  describe('verifyJaasWebhookAuth', () => {
    const rawBody = Buffer.from(
      JSON.stringify({ idempotencyKey: 'evt-1', eventType: 'PARTICIPANT_JOINED' }),
    );

    it('fails closed with 503 when neither Authorization token nor X-Jaas-Signature secret is configured', () => {
      const svc = new JitsiTokenService(makeConfig({}));
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: 'Bearer anything',
          jaasSignatureHeader: undefined,
        }),
      ).toThrow(
        expect.objectContaining({
          code: DomainErrorCode.LIVE_CLASS_UNAVAILABLE,
          status: HttpStatus.SERVICE_UNAVAILABLE,
        }),
      );
    });

    it('verifies static Bearer Authorization header and rejects missing/wrong tokens', () => {
      const svc = new JitsiTokenService(
        makeConfig({ JITSI_WEBHOOK_AUTH_TOKEN: 'jaas-static-webhook-token-xyz' }),
      );
      expect(svc.getConfigurationStatus().webhookAuthMode).toBe('AUTHORIZATION_HEADER');

      const ok = svc.verifyJaasWebhookAuth({
        rawBody,
        authorizationHeader: 'Bearer jaas-static-webhook-token-xyz',
        jaasSignatureHeader: undefined,
      });
      expect(ok).toEqual({ verified: true, authMethod: 'AUTHORIZATION_HEADER' });

      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: 'Bearer wrong-token',
          jaasSignatureHeader: undefined,
        }),
      ).toThrow(
        expect.objectContaining({
          code: DomainErrorCode.WEBHOOK_SIGNATURE_INVALID,
          status: HttpStatus.UNAUTHORIZED,
        }),
      );

      // Missing Authorization header must fail even if legacy X-Jitsi-Signature existed
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: undefined,
          jaasSignatureHeader: undefined,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));
    });

    it('verifies Basic Authorization header verbatim when configured with Basic scheme', () => {
      const svc = new JitsiTokenService(
        makeConfig({ JITSI_WEBHOOK_AUTH_TOKEN: 'Basic Z3Z5YTp0ZXN0c2VjcmV0' }),
      );
      const ok = svc.verifyJaasWebhookAuth({
        rawBody,
        authorizationHeader: 'Basic Z3Z5YTp0ZXN0c2VjcmV0',
        jaasSignatureHeader: undefined,
      });
      expect(ok).toEqual({ verified: true, authMethod: 'AUTHORIZATION_HEADER' });
    });

    it('verifies X-Jaas-Signature (t=...,v1=...) and enforces replay timestamp tolerance', () => {
      const secret = 'jaas-endpoint-signing-secret';
      const nowSeconds = Math.floor(Date.now() / 1000);
      const svc = new JitsiTokenService(
        makeConfig({ JITSI_WEBHOOK_SECRET: secret, JITSI_WEBHOOK_TOLERANCE_SECONDS: 300 }),
      );
      expect(svc.getConfigurationStatus().webhookAuthMode).toBe('JAAS_SIGNATURE');

      const validHeader = signJaasWebhook(rawBody, secret, nowSeconds);
      expect(
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: undefined,
          jaasSignatureHeader: validHeader,
          nowSeconds,
        }),
      ).toEqual({ verified: true, authMethod: 'JAAS_SIGNATURE' });

      // Tampered raw body rejected
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody: Buffer.from('{"idempotencyKey":"evt-tampered"}'),
          authorizationHeader: undefined,
          jaasSignatureHeader: validHeader,
          nowSeconds,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));

      // Stale timestamp outside 300s window rejected
      const staleHeader = signJaasWebhook(rawBody, secret, nowSeconds - 600);
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: undefined,
          jaasSignatureHeader: staleHeader,
          nowSeconds,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));

      // Legacy raw-hex HMAC signature (X-Jitsi-Signature format) is NOT interchangeable
      const legacyHex = createHmac('sha256', secret).update(rawBody).digest('hex');
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: undefined,
          jaasSignatureHeader: legacyHex,
          nowSeconds,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));
    });

    it('requires BOTH headers when both Authorization token and X-Jaas-Signature secret are configured', () => {
      const secret = 'jaas-both-secret';
      const token = 'jaas-both-token';
      const nowSeconds = Math.floor(Date.now() / 1000);
      const svc = new JitsiTokenService(
        makeConfig({ JITSI_WEBHOOK_AUTH_TOKEN: token, JITSI_WEBHOOK_SECRET: secret }),
      );
      expect(svc.getConfigurationStatus().webhookAuthMode).toBe('BOTH');

      const sig = signJaasWebhook(rawBody, secret, nowSeconds);

      expect(
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: `Bearer ${token}`,
          jaasSignatureHeader: sig,
          nowSeconds,
        }),
      ).toEqual({ verified: true, authMethod: 'BOTH' });

      // Missing signature fails
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: `Bearer ${token}`,
          jaasSignatureHeader: undefined,
          nowSeconds,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));

      // Missing Authorization fails
      expect(() =>
        svc.verifyJaasWebhookAuth({
          rawBody,
          authorizationHeader: undefined,
          jaasSignatureHeader: sig,
          nowSeconds,
        }),
      ).toThrow(expect.objectContaining({ status: HttpStatus.UNAUTHORIZED }));
    });
  });
});
