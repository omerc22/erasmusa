import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorCode } from '@erasmus/shared';
import { AppHttpException, type StructuredErrorPayload } from './app-error.js';

function mapStatusToErrorCode(status: number): ApiErrorCode {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'VALIDATION_ERROR';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'RATE_LIMITED';
    default:
      return 'INTERNAL_ERROR';
  }
}

function isPgUndefinedTableError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42P01'
  );
}

@Catch()
export class StructuredExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof AppHttpException) {
      const payload: StructuredErrorPayload =
        exception.fieldErrors !== undefined
          ? {
              code: exception.errorCode,
              message: exception.message,
              fieldErrors: exception.fieldErrors,
            }
          : {
              code: exception.errorCode,
              message: exception.message,
            };
      response.status(exception.getStatus()).json(payload);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload: StructuredErrorPayload = {
        code: mapStatusToErrorCode(status),
        message:
          status >= 500
            ? 'An unexpected internal error occurred.'
            : exception.message,
      };
      response.status(status).json(payload);
      return;
    }

    if (isPgUndefinedTableError(exception)) {
      const migrationHint: StructuredErrorPayload = {
        code: 'INTERNAL_ERROR',
        message:
          'Required database table is missing. Apply pending SQL migrations (pnpm db:migrate:studid -- --confirm).',
      };
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json(migrationHint);
      return;
    }

    // Never leak internal error details, SQL queries, tokens, or PII.
    const fallback: StructuredErrorPayload = {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(fallback);
  }
}
