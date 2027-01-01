import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole, UserStatus } from '@prisma/client';
import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  externalAuthId: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  status: UserStatus;
}

export type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser;
  requestId?: string;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new Error('CurrentUser decorator used without authenticated user context.');
    }
    return request.user;
  },
);
