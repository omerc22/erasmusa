import { HttpException, type HttpStatus } from '@nestjs/common';
import type { ApiErrorCode, FieldErrors } from '@erasmus/shared';

export interface StructuredErrorPayload {
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly fieldErrors?: FieldErrors;
}

export class AppHttpException extends HttpException {
  readonly errorCode: ApiErrorCode;
  readonly fieldErrors: FieldErrors | undefined;

  constructor(
    status: HttpStatus,
    code: ApiErrorCode,
    message: string,
    fieldErrors?: FieldErrors,
  ) {
    const payload: StructuredErrorPayload =
      fieldErrors !== undefined
        ? { code, message, fieldErrors }
        : { code, message };
    super(payload, status);
    this.errorCode = code;
    this.fieldErrors = fieldErrors;
  }
}
