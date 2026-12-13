import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './primitives.js';

/**
 * Fuzzed approximate location returned by the API for other users.
 *
 * SECURITY INVARIANT:
 * `z.strictObject` intentionally rejects any raw `lat`, `lng`, `latitude`, or `longitude`
 * fields if accidentally emitted by a serializer. Distance computation happens
 * server-side only; clients receive rounded kilometers or a district/campus label.
 */
export const ApproximateLocationSchema = z.strictObject({
  city: z.string().min(1).max(120),
  districtOrCampus: z.string().min(1).max(160).nullable(),
  roundedDistanceKm: z.number().int().min(0).max(500).nullable(),
});
export type ApproximateLocation = z.infer<typeof ApproximateLocationSchema>;

/**
 * Voluntary, scoped, expiring location share initiated explicitly inside an active chat.
 * Requires explicit per-action user consent and expires automatically.
 */
export const VoluntaryChatLocationShareSchema = z.strictObject({
  shareId: UuidSchema,
  conversationId: UuidSchema,
  senderUserId: UuidSchema,
  label: z.string().min(1).max(160),
  explicitConsentConfirmed: z.literal(true),
  sharedAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
});
export type VoluntaryChatLocationShare = z.infer<
  typeof VoluntaryChatLocationShareSchema
>;
