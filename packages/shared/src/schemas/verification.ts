import { z } from 'zod';
import { AuthStateSchema } from './auth.js';
import {
  IsoDateTimeSchema,
  UserRoleSchema,
  UuidSchema,
} from './primitives.js';

export const STUDID_ATTRIBUTION =
  'Student verification powered by Studid' as const;

export const MAX_LEARNING_AGREEMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const VerificationClientPlatformSchema = z.enum([
  'ios',
  'android',
  'web',
]);
export type VerificationClientPlatform = z.infer<
  typeof VerificationClientPlatformSchema
>;

export const StudidVerificationStateSchema = z.enum([
  'idle',
  'pending',
  'verified',
  'rejected_not_student',
  'rejected_test_session',
  'rejected_duplicate_subject',
  'failed',
  'expired',
]);
export type StudidVerificationState = z.infer<
  typeof StudidVerificationStateSchema
>;

/**
 * PATCH /api/v1/onboarding/role
 */
export const UpdateRoleRequestSchema = z.strictObject({
  role: UserRoleSchema,
});
export type UpdateRoleRequest = z.infer<typeof UpdateRoleRequestSchema>;

export const UpdateRoleResponseSchema = z.strictObject({
  userId: UuidSchema,
  role: UserRoleSchema,
});
export type UpdateRoleResponse = z.infer<typeof UpdateRoleResponseSchema>;

/**
 * POST /api/v1/verification/studid/start
 * Initiates a Studid v2 SAML verification session server-side.
 * `secretToken` NEVER leaves the backend.
 */
export const StudidStartRequestSchema = z.strictObject({
  platform: VerificationClientPlatformSchema.default('web'),
});
export type StudidStartRequest = z.infer<typeof StudidStartRequestSchema>;
export type StudidStartRequestInput = z.input<typeof StudidStartRequestSchema>;

export const StudidStartResponseSchema = z.strictObject({
  verificationId: UuidSchema,
  authorizationUrl: z.url(),
  provider: z.literal('studid'),
  attribution: z.literal(STUDID_ATTRIBUTION),
  linkExpiresAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
  resendCooldownSeconds: z.number().int().min(0).max(600),
});
export type StudidStartResponse = z.infer<typeof StudidStartResponseSchema>;

/**
 * GET /api/v1/verification/studid/callback?state=...&verificationId=...
 */
export const StudidCallbackQuerySchema = z.object({
  verificationId: UuidSchema,
  state: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{32,128}$/i, 'Invalid callback state parameter.'),
});
export type StudidCallbackQuery = z.infer<typeof StudidCallbackQuerySchema>;

export const StudidCallbackResponseSchema = z.strictObject({
  verificationId: UuidSchema,
  verificationStatus: StudidVerificationStateSchema,
  is_student_verified: z.boolean(),
  university_id: UuidSchema.nullable(),
  university_name: z.string().min(1).max(200).nullable(),
  entity_id: z.string().min(1).max(512).nullable(),
  verified_at: IsoDateTimeSchema.nullable(),
  provider: z.literal('studid'),
  attribution: z.literal(STUDID_ATTRIBUTION),
  message: z.string().min(1).max(300),
});
export type StudidCallbackResponse = z.infer<
  typeof StudidCallbackResponseSchema
>;

/**
 * GET /api/v1/verification/studid/status
 */
export const StudidStatusQuerySchema = z.object({
  verificationId: UuidSchema.optional(),
});
export type StudidStatusQuery = z.infer<typeof StudidStatusQuerySchema>;

export const StudidStatusResponseSchema = z.strictObject({
  verificationId: UuidSchema.nullable(),
  verificationStatus: StudidVerificationStateSchema,
  is_student_verified: z.boolean(),
  university_id: UuidSchema.nullable(),
  university_name: z.string().min(1).max(200).nullable(),
  city: z.string().min(1).max(120).nullable(),
  entity_id: z.string().min(1).max(512).nullable(),
  verified_at: IsoDateTimeSchema.nullable(),
  provider: z.literal('studid'),
  attribution: z.literal(STUDID_ATTRIBUTION),
  resendCooldownSeconds: z.number().int().min(0).max(600),
  authState: AuthStateSchema.optional(),
});
export type StudidStatusResponse = z.infer<typeof StudidStatusResponseSchema>;

/**
 * POST /api/v1/onboarding/learning-agreement
 * Parses Learning Agreement PDF in-memory and IMMEDIATELY discards the PDF buffer.
 */
export const LaCandidateInstitutionSchema = z.strictObject({
  universityId: UuidSchema.nullable(),
  name: z.string().min(1).max(160),
  city: z.string().min(1).max(120).nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
});
export type LaCandidateInstitution = z.infer<
  typeof LaCandidateInstitutionSchema
>;

export const LaExtractResponseSchema = z.strictObject({
  parsedSuccessfully: z.boolean(),
  pdfDestroyed: z.literal(true),
  candidates: z.array(LaCandidateInstitutionSchema).max(5),
  fallbackReason: z.string().max(240).nullable(),
  isMasterTestBypass: z.boolean().default(false),
  allowAnyCityAndUniversity: z.boolean().default(false),
});
export type LaExtractResponse = z.infer<typeof LaExtractResponseSchema>;

/**
 * POST /api/v1/onboarding/learning-agreement/confirm
 */
export const LaConfirmRequestSchema = z
  .strictObject({
    action: z.enum(['confirm', 'defer']),
    hostUniversityId: UuidSchema.nullable().optional(),
    hostUniversityName: z.string().trim().min(2).max(160).nullable().optional(),
    hostCity: z.string().trim().min(2).max(120).nullable().optional(),
  })
  .refine(
    (data) =>
      data.action === 'defer' ||
      (typeof data.hostUniversityName === 'string' &&
        data.hostUniversityName.trim().length >= 2),
    {
      message: 'Select or enter your host university to confirm.',
      path: ['hostUniversityName'],
    },
  );
export type LaConfirmRequest = z.infer<typeof LaConfirmRequestSchema>;

export const LaConfirmResponseSchema = z.strictObject({
  learningAgreementStatus: z.enum(['deferred', 'confirmed']),
  hostUniversityId: UuidSchema.nullable(),
  hostUniversityName: z.string().nullable(),
  hostCity: z.string().nullable(),
  authState: AuthStateSchema,
});
export type LaConfirmResponse = z.infer<typeof LaConfirmResponseSchema>;
