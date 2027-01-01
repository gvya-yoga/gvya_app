import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { StructuredLogger } from '../../common/logger/structured-logger.service';
import type { AppEnv } from '../../config/env.schema';

@Injectable()
export class FirebaseAdminService {
  private app: App | null = null;
  private auth: Auth | null = null;
  private readonly projectId: string;
  private readonly checkRevoked: boolean;

  constructor(
    private readonly config: ConfigService<AppEnv, true>,
    private readonly logger: StructuredLogger,
  ) {
    this.projectId = this.config.get('FIREBASE_PROJECT_ID', { infer: true });
    this.checkRevoked = this.config.get('FIREBASE_CHECK_REVOKED_TOKENS', { infer: true });
  }

  private getAuthClient(): Auth {
    if (this.auth) {
      return this.auth;
    }

    const existing = getApps().find((a) => a.name === 'gvya-admin');
    if (existing) {
      this.app = existing;
      this.auth = getAuth(existing);
      return this.auth;
    }

    const clientEmail = this.config.get('FIREBASE_CLIENT_EMAIL', { infer: true });
    const privateKeyRaw = this.config.get('FIREBASE_PRIVATE_KEY', { infer: true });
    const credentialsPath = this.config.get('GOOGLE_APPLICATION_CREDENTIALS', { infer: true });

    if (clientEmail && privateKeyRaw) {
      const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
      this.app = initializeApp(
        {
          credential: cert({
            projectId: this.projectId,
            clientEmail,
            privateKey,
          }),
          projectId: this.projectId,
        },
        'gvya-admin',
      );
      this.logger.log('Initialized Firebase Admin SDK with explicit env credentials.', {
        projectId: this.projectId,
      });
    } else if (credentialsPath) {
      this.app = initializeApp(
        {
          credential: applicationDefault(),
          projectId: this.projectId,
        },
        'gvya-admin',
      );
      this.logger.log('Initialized Firebase Admin SDK with GOOGLE_APPLICATION_CREDENTIALS.', {
        projectId: this.projectId,
      });
    } else {
      // Allow projectId-only init for environments using GCP workload identity or public JWKS token verification.
      this.app = initializeApp(
        {
          projectId: this.projectId,
        },
        'gvya-admin',
      );
      this.logger.warn(
        'Firebase Admin SDK initialized without service-account credentials; revocation checks require ADC or service-account env vars.',
        { projectId: this.projectId },
      );
    }

    this.auth = getAuth(this.app);
    return this.auth;
  }

  getConfiguredProjectId(): string {
    return this.projectId;
  }

  async verifyIdToken(idToken: string): Promise<DecodedIdToken> {
    try {
      const auth = this.getAuthClient();
      const decoded = await auth.verifyIdToken(idToken, this.checkRevoked);
      return decoded;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';

      if (code === 'auth/id-token-expired') {
        throw new DomainException(
          DomainErrorCode.UNAUTHENTICATED,
          'Authentication token has expired.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      if (code === 'auth/id-token-revoked') {
        throw new DomainException(
          DomainErrorCode.UNAUTHENTICATED,
          'Authentication token has been revoked.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      if (code === 'auth/user-disabled') {
        throw new DomainException(
          DomainErrorCode.FORBIDDEN,
          'This account has been disabled.',
          HttpStatus.FORBIDDEN,
        );
      }

      this.logger.warn('Firebase token verification failed', { firebaseErrorCode: code || 'unknown' });
      throw new DomainException(
        DomainErrorCode.UNAUTHENTICATED,
        'Invalid authentication token.',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
