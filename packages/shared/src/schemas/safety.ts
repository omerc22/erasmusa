import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './primitives.js';

export const SafetyReportCategorySchema = z.enum([
  'harassment',
  'fake_profile',
  'unsafe_behavior',
  'spam',
  'other',
]);
export type SafetyReportCategory = z.infer<typeof SafetyReportCategorySchema>;

export const CreateSafetyReportRequestSchema = z.strictObject({
  reported_user_id: UuidSchema,
  match_id: UuidSchema,
  category: SafetyReportCategorySchema,
  details: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});
export type CreateSafetyReportInput = z.input<
  typeof CreateSafetyReportRequestSchema
>;
export type CreateSafetyReportRequest = z.infer<
  typeof CreateSafetyReportRequestSchema
>;

export const CreateSafetyReportResponseSchema = z.strictObject({
  reportId: UuidSchema,
  status: z.enum(['open', 'in_review', 'resolved_action_taken', 'dismissed']),
  thresholdFlagged: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type CreateSafetyReportResponse = z.infer<
  typeof CreateSafetyReportResponseSchema
>;

export const UnmatchBlockRequestSchema = z.strictObject({
  match_id: UuidSchema,
  blocked_user_id: UuidSchema.optional(),
  reason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});
export type UnmatchBlockInput = z.input<typeof UnmatchBlockRequestSchema>;
export type UnmatchBlockRequest = z.infer<typeof UnmatchBlockRequestSchema>;

export const UnmatchBlockResponseSchema = z.strictObject({
  blocked: z.literal(true),
  matchId: UuidSchema,
  blockedUserId: UuidSchema,
  endedAt: IsoDateTimeSchema,
});
export type UnmatchBlockResponse = z.infer<typeof UnmatchBlockResponseSchema>;

export const TriggerSosRequestSchema = z.strictObject({
  match_id: UuidSchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  note: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
}).refine(
  (data) => (data.lat === undefined) === (data.lng === undefined),
  {
    message: 'Both lat and lng must be provided together when sharing SOS location.',
    path: ['lat'],
  },
);
export type TriggerSosInput = z.input<typeof TriggerSosRequestSchema>;
export type TriggerSosRequest = z.infer<typeof TriggerSosRequestSchema>;

export const TriggerSosResponseSchema = z.strictObject({
  sosAlertId: UuidSchema,
  status: z.enum(['active', 'acknowledged', 'resolved', 'false_alarm']),
  alertDispatched: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type TriggerSosResponse = z.infer<typeof TriggerSosResponseSchema>;
