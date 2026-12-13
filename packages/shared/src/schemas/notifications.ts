import { z } from 'zod';
import { UuidSchema } from './primitives.js';

export const PushPlatformSchema = z.enum(['ios', 'android', 'web']);
export type PushPlatform = z.infer<typeof PushPlatformSchema>;

/**
 * POST /api/v1/notifications/token
 */
export const RegisterPushTokenRequestSchema = z.strictObject({
  expoPushToken: z
    .string()
    .trim()
    .min(10, 'Invalid Expo push token.')
    .max(256),
  platform: PushPlatformSchema,
  deviceId: z.string().trim().min(2).max(128),
});
export type RegisterPushTokenRequest = z.infer<
  typeof RegisterPushTokenRequestSchema
>;

export const RegisterPushTokenResponseSchema = z.strictObject({
  registered: z.literal(true),
  tokenId: UuidSchema,
});
export type RegisterPushTokenResponse = z.infer<
  typeof RegisterPushTokenResponseSchema
>;
