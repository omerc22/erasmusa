import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './primitives.js';

export const CURRENT_POLICY_VERSION = '2026-12-v1' as const;

/**
 * KVKK / GDPR Consent Types:
 * - information_notice: required read acknowledgment (separate from opt-ins)
 * - location_matching: unchecked explicit opt-in
 * - marketing: unchecked explicit opt-in (declining MUST NOT block signup)
 * - cross_border_transfer: unchecked explicit opt-in
 */
export const ConsentTypeSchema = z.enum([
  'information_notice',
  'location_matching',
  'marketing',
  'cross_border_transfer',
]);
export type ConsentType = z.infer<typeof ConsentTypeSchema>;

/**
 * Immutable consent log entry matching:
 * consent_logs (user_id, consent_type, policy_version, is_granted, timestamp)
 */
export const ConsentLogEntrySchema = z.strictObject({
  user_id: UuidSchema,
  consent_type: ConsentTypeSchema,
  policy_version: z.string().min(1).max(64),
  is_granted: z.boolean(),
  timestamp: IsoDateTimeSchema,
});
export type ConsentLogEntry = z.infer<typeof ConsentLogEntrySchema>;

/**
 * Signup consent payload enforcing KVKK/GDPR separation:
 * - Information notice must be acknowledged (`true`).
 * - Optional explicit consents default to `false` and marketing refusal never blocks signup.
 */
export const SignupConsentSubmissionSchema = z.strictObject({
  policy_version: z.string().min(1).max(64),
  information_notice_read: z.literal(true),
  location_matching_granted: z.boolean(),
  marketing_granted: z.boolean(),
  cross_border_transfer_granted: z.boolean(),
});
export type SignupConsentSubmission = z.infer<
  typeof SignupConsentSubmissionSchema
>;

export const ConsentStatusItemSchema = z.strictObject({
  consent_type: ConsentTypeSchema,
  is_granted: z.boolean(),
  policy_version: z.string().min(1).max(64),
  updated_at: IsoDateTimeSchema.nullable(),
});
export type ConsentStatusItem = z.infer<typeof ConsentStatusItemSchema>;

/**
 * GET /api/v1/consents & PATCH /api/v1/consents response
 */
export const ConsentsResponseSchema = z.strictObject({
  policy_version: z.string().min(1).max(64),
  information_notice_read: z.boolean(),
  explicit_location_matching: z.boolean(),
  explicit_cross_border_transfer: z.boolean(),
  marketing_opt_in: z.boolean(),
  consents: z.array(ConsentStatusItemSchema),
});
export type ConsentsResponse = z.infer<typeof ConsentsResponseSchema>;

/**
 * PATCH /api/v1/consents
 * Appends a new immutable row to `core.consent_logs` for every updated preference.
 */
export const UpdateConsentsRequestSchema = z
  .strictObject({
    policy_version: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(CURRENT_POLICY_VERSION),
    marketing_opt_in: z.boolean().optional(),
    explicit_location_matching: z.boolean().optional(),
    explicit_cross_border_transfer: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.marketing_opt_in !== undefined ||
      data.explicit_location_matching !== undefined ||
      data.explicit_cross_border_transfer !== undefined,
    {
      message: 'Provide at least one consent preference to update.',
    },
  );
export type UpdateConsentsInput = z.input<typeof UpdateConsentsRequestSchema>;
export type UpdateConsentsRequest = z.infer<typeof UpdateConsentsRequestSchema>;
