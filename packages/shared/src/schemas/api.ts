import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './primitives.js';

/**
 * Canonical API error codes, including zero-trust 401/403 authorization responses.
 */
export const ApiErrorCodeSchema = z.enum([
  'UNAUTHORIZED',
  'FORBIDDEN',
  'ACCOUNT_RESTRICTED',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const FieldErrorsSchema = z.record(z.string(), z.array(z.string()));
export type FieldErrors = z.infer<typeof FieldErrorsSchema>;

export const ApiErrorSchema = z.strictObject({
  code: ApiErrorCodeSchema,
  message: z.string().min(1).max(500),
  fieldErrors: FieldErrorsSchema.optional(),
  requestId: z.string().min(1).max(128).optional(),
  timestamp: IsoDateTimeSchema.optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.strictObject({
    data: dataSchema,
    requestId: z.string().min(1).max(128).optional(),
  });
}

/**
 * Safe runtime parser for API responses.
 * Replaces forbidden `response.json() as Type` casts with Zod validation.
 */
export function parseWithSchema<T extends z.ZodType>(
  schema: T,
  payload: unknown,
): z.infer<T> {
  return schema.parse(payload);
}

/**
 * Validated deep link route parameters (e.g., Studid verification callback, match/chat links).
 */
export const StudidCallbackParamsSchema = z.strictObject({
  state: z.string().min(16).max(256),
  verificationId: z.string().min(1).max(128).optional(),
});
export type StudidCallbackParams = z.infer<typeof StudidCallbackParamsSchema>;

export const MatchDeepLinkParamsSchema = z.strictObject({
  matchId: UuidSchema,
});
export type MatchDeepLinkParams = z.infer<typeof MatchDeepLinkParamsSchema>;

export const ChatDeepLinkParamsSchema = z.strictObject({
  conversationId: UuidSchema,
});
export type ChatDeepLinkParams = z.infer<typeof ChatDeepLinkParamsSchema>;
