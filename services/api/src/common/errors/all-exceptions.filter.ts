import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { StructuredLogger } from '../logger/structured-logger.service';
import { DomainErrorCode, DomainException } from './domain-exception';

interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId: string;
    timestamp: string;
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: StructuredLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const response = ctx.getResponse<Response>();
    const requestId = request.requestId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = DomainErrorCode.INTERNAL_ERROR;
    let message = 'An unexpected error occurred.';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof DomainException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      code = DomainErrorCode.RATE_LIMITED;
      message = 'Too many requests. Please slow down and try again.';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (status === HttpStatus.BAD_REQUEST) {
        code = DomainErrorCode.VALIDATION_ERROR;
      } else if (status === HttpStatus.UNAUTHORIZED) {
        code = DomainErrorCode.UNAUTHENTICATED;
      } else if (status === HttpStatus.FORBIDDEN) {
        code = DomainErrorCode.FORBIDDEN;
      } else if (status === HttpStatus.NOT_FOUND) {
        code = DomainErrorCode.RESOURCE_NOT_FOUND;
      } else if (status === HttpStatus.CONFLICT) {
        code = DomainErrorCode.CONFLICT;
      }
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (Array.isArray(record.message)) {
          message = 'Request validation failed.';
          details = { validationErrors: record.message };
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = DomainErrorCode.CONFLICT;
        message = 'A record with the same unique identifier already exists.';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = DomainErrorCode.RESOURCE_NOT_FOUND;
        message = 'Requested resource was not found.';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        code = DomainErrorCode.VALIDATION_ERROR;
        message = 'Referenced entity does not exist.';
      }
    }

    if (status >= 500) {
      this.logger.error('Unhandled server exception', {
        requestId,
        method: request.method,
        path: request.url,
        status,
        errorName: exception instanceof Error ? exception.name : typeof exception,
        errorMessage: exception instanceof Error ? exception.message : String(exception),
      });
    } else {
      this.logger.warn('Request failed', {
        requestId,
        method: request.method,
        path: request.url,
        status,
        code,
      });
    }

    const payload: ErrorEnvelope = {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        requestId,
        timestamp: new Date().toISOString(),
      },
    };

    response.status(status).json(payload);
  }
}
