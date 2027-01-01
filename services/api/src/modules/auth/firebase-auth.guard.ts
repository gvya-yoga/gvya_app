import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { DomainErrorCode, DomainException } from '../../common/errors/domain-exception';
import { AuthService } from './auth.service';

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new DomainException(
        DomainErrorCode.UNAUTHENTICATED,
        'Missing or malformed Authorization Bearer header.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      throw new DomainException(
        DomainErrorCode.UNAUTHENTICATED,
        'Bearer token must not be empty.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    request.user = await this.authService.authenticateBearerToken(idToken, request.requestId);
    return true;
  }
}
