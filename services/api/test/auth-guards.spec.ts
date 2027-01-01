import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole, UserStatus } from '@prisma/client';
import { DomainErrorCode, DomainException } from '../src/common/errors/domain-exception';
import { AuthService } from '../src/modules/auth/auth.service';
import { FirebaseAuthGuard } from '../src/modules/auth/firebase-auth.guard';
import { RolesGuard } from '../src/modules/auth/roles.guard';

function makeContext(headers: Record<string, string>, user?: Record<string, unknown>): {
  ctx: ExecutionContext;
  request: { header: (name: string) => string | undefined; user?: unknown; requestId?: string };
} {
  const request = {
    requestId: 'req-test-1',
    user,
    header: (name: string) => headers[name.toLowerCase()],
  };
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

describe('FirebaseAuthGuard & RolesGuard', () => {
  it('allows @Public() routes without Authorization header', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(true),
    } as unknown as Reflector;
    const authService = { authenticateBearerToken: jest.fn() } as unknown as AuthService;
    const guard = new FirebaseAuthGuard(reflector, authService);
    const { ctx } = makeContext({});
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(authService.authenticateBearerToken).not.toHaveBeenCalled();
  });

  it('rejects missing Bearer token with 401 UNAUTHENTICATED', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const authService = { authenticateBearerToken: jest.fn() } as unknown as AuthService;
    const guard = new FirebaseAuthGuard(reflector, authService);
    const { ctx } = makeContext({});
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: DomainErrorCode.UNAUTHENTICATED,
    });
  });

  it('attaches verified PostgreSQL user to request', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const mockUser = {
      id: 'u-1',
      externalAuthId: 'fb-uid-1',
      email: 'member@gvya.example',
      fullName: 'Member',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
    };
    const authService = {
      authenticateBearerToken: jest.fn().mockResolvedValue(mockUser),
    } as unknown as AuthService;
    const guard = new FirebaseAuthGuard(reflector, authService);
    const { ctx, request } = makeContext({ authorization: 'Bearer valid-token' });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(authService.authenticateBearerToken).toHaveBeenCalledWith('valid-token', 'req-test-1');
    expect(request.user).toEqual(mockUser);
  });

  it('propagates expired/revoked token rejections', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const authService = {
      authenticateBearerToken: jest
        .fn()
        .mockRejectedValue(
          new DomainException(DomainErrorCode.UNAUTHENTICATED, 'Expired', 401),
        ),
    } as unknown as AuthService;
    const guard = new FirebaseAuthGuard(reflector, authService);
    const { ctx } = makeContext({ authorization: 'Bearer expired-token' });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: DomainErrorCode.UNAUTHENTICATED,
    });
  });

  it('RolesGuard blocks CUSTOMER from ADMIN route', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce([UserRole.ADMIN]), // roles
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { ctx } = makeContext({}, { role: UserRole.CUSTOMER });
    expect(() => guard.canActivate(ctx)).toThrow(DomainException);
  });

  it('RolesGuard allows ADMIN on ADMIN route', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([UserRole.ADMIN]),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { ctx } = makeContext({}, { role: UserRole.ADMIN });
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
