import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import type { FieldErrors } from '@erasmus/shared';

export function formatZodFieldErrors(error: z.ZodError): FieldErrors {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    const existing = fieldErrors[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      fieldErrors[key] = [issue.message];
    }
  }

  return fieldErrors;
}

/**
 * Express/NestJS middleware that validates `req.body` with a strict Zod schema.
 * Rejects invalid payloads with a consistent `{ code, message, fieldErrors }` envelope.
 */
export function createZodBodyMiddleware<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(HttpStatus.BAD_REQUEST).json({
        code: 'VALIDATION_ERROR',
        message: 'Request body validation failed.',
        fieldErrors: formatZodFieldErrors(parsed.error),
      });
      return;
    }

    req.body = parsed.data;
    next();
  };
}
