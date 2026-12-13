import { z } from 'zod';
import { CURRENT_POLICY_VERSION } from './consent.js';
import {
  AdultAgeSchema,
  DegreeLevelSchema,
  EmailSchema,
  GoalInterestSchema,
  IsoDateTimeSchema,
  NameDisplayModeSchema,
  UserRoleSchema,
  UuidSchema,
} from './primitives.js';

/**
 * Minimal student verification metadata retained after Studid verification.
 * KVKK/GDPR rule: uploaded verification documents/IDs are destroyed immediately
 * once verified; only these non-document status fields are persisted.
 */
export const StudentVerificationRecordSchema = z.strictObject({
  is_student_verified: z.boolean(),
  university_id: UuidSchema.nullable(),
  verified_at: IsoDateTimeSchema.nullable(),
});
export type StudentVerificationRecord = z.infer<
  typeof StudentVerificationRecordSchema
>;

export const OnboardingStepSchema = z.enum([
  'role_selection',
  'learning_agreement',
  'profile_setup',
  'consents',
]);
export type OnboardingStep = z.infer<typeof OnboardingStepSchema>;

/**
 * User who has verified email/student status and is completing onboarding.
 */
export const PartialUserSchema = z.strictObject({
  id: UuidSchema,
  email: EmailSchema,
  role: UserRoleSchema.nullable(),
  is_student_verified: z.boolean(),
  university_id: UuidSchema.nullable(),
  verified_at: IsoDateTimeSchema.nullable(),
  homeUniversityName: z.string().min(1).max(160).nullable(),
  homeCityName: z.string().min(1).max(120).nullable(),
  hostUniversityId: UuidSchema.nullable(),
  hostUniversityName: z.string().min(1).max(160).nullable(),
  hostCityName: z.string().min(1).max(120).nullable(),
  learningAgreementDeferred: z.boolean(),
  nextOnboardingStep: OnboardingStepSchema,
});
export type PartialUser = z.infer<typeof PartialUserSchema>;

/**
 * Fully verified, onboarded adult student account.
 */
export const VerifiedUserSchema = z.strictObject({
  id: UuidSchema,
  email: EmailSchema,
  role: UserRoleSchema,
  is_student_verified: z.literal(true),
  university_id: UuidSchema,
  verified_at: IsoDateTimeSchema,
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  nameDisplayMode: NameDisplayModeSchema,
  age: AdultAgeSchema,
  degreeLevel: DegreeLevelSchema,
  homeUniversityId: UuidSchema,
  homeUniversityName: z.string().min(1).max(160),
  homeCityName: z.string().min(1).max(120),
  hostUniversityId: UuidSchema.nullable(),
  hostUniversityName: z.string().min(1).max(160).nullable(),
  hostCityName: z.string().min(1).max(120).nullable(),
  goals: z.array(GoalInterestSchema).min(1).max(6),
  avatarUrl: z.url().nullable(),
});
export type VerifiedUser = z.infer<typeof VerifiedUserSchema>;

/**
 * Auth State Machine — Strict Discriminated Union.
 */
export const AuthStateSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('unauthenticated'),
  }),
  z.strictObject({
    status: z.literal('pending_edu_verification'),
  }),
  z.strictObject({
    status: z.literal('onboarding'),
    user: PartialUserSchema,
  }),
  z.strictObject({
    status: z.literal('authenticated'),
    user: VerifiedUserSchema,
  }),
]);
export type AuthState = z.infer<typeof AuthStateSchema>;

/**
 * Password policy for student-email authentication (hashed with Argon2id server-side).
 */
export const PasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/[0-9]/, 'Password must include at least one digit.');

export const PolicyVersionSchema = z.string().trim().min(1).max(64);

/**
 * POST /api/v1/auth/register
 * KVKK / GDPR:
 * - `privacy_notice_read` MUST be `true`.
 * - Optional explicit consents default to `false`.
 * - Declining `marketing_opt_in` MUST NOT block registration.
 */
export const RegisterRequestSchema = z.strictObject({
  email: EmailSchema,
  password: PasswordSchema,
  role: UserRoleSchema,
  policy_version: PolicyVersionSchema.default(CURRENT_POLICY_VERSION),
  privacy_notice_read: z.literal(true, {
    error: 'Privacy Information Notice must be read before registration.',
  }),
  explicit_location_matching: z.boolean().default(false),
  explicit_cross_border_transfer: z.boolean().default(false),
  marketing_opt_in: z.boolean().default(false),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;
export type RegisterRequestInput = z.input<typeof RegisterRequestSchema>;

export const RegisterResponseSchema = z.strictObject({
  userId: UuidSchema,
  role: UserRoleSchema,
  authState: AuthStateSchema,
  accessToken: z.string().min(1),
  refreshToken: z.string().min(32),
  expiresInSeconds: z.number().int().positive(),
});
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

/**
 * POST /api/v1/auth/login
 */
export const LoginRequestSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1, 'Password is required.').max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.strictObject({
  userId: UuidSchema,
  role: UserRoleSchema.nullable(),
  authState: AuthStateSchema,
  accessToken: z.string().min(1),
  refreshToken: z.string().min(32),
  expiresInSeconds: z.number().int().positive(),
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

/**
 * POST /api/v1/auth/refresh
 */
export const RefreshRequestSchema = z.strictObject({
  refreshToken: z.string().min(32).max(512),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const RefreshResponseSchema = z.strictObject({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(32),
  expiresInSeconds: z.number().int().positive(),
});
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

/**
 * POST /api/v1/auth/logout
 */
export const LogoutRequestSchema = z.strictObject({
  refreshToken: z.string().min(32).max(512),
});
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>;

export const LogoutResponseSchema = z.strictObject({
  revoked: z.literal(true),
});
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;

/**
 * POST /api/v1/auth/forgot-password
 */
export const ForgotPasswordRequestSchema = z.strictObject({
  email: EmailSchema,
});
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ForgotPasswordResponseSchema = z.strictObject({
  sent: z.literal(true),
});
export type ForgotPasswordResponse = z.infer<
  typeof ForgotPasswordResponseSchema
>;

/**
 * POST /api/v1/auth/reset-password
 */
export const ResetPasswordRequestSchema = z.strictObject({
  email: EmailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
  newPassword: z
    .string()
    .min(12, 'Password must be at least 12 characters.')
    .max(128, 'Password must be at most 128 characters.')
    .refine(
      (pw) => /[a-zA-Z]/.test(pw) && /\d/.test(pw),
      'Password must include both letters and digits.',
    ),
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const ResetPasswordResponseSchema = z.strictObject({
  reset: z.literal(true),
});
export type ResetPasswordResponse = z.infer<typeof ResetPasswordResponseSchema>;

/**
 * DELETE /api/v1/auth/account
 */
export const DeleteAccountResponseSchema = z.strictObject({
  deleted: z.literal(true),
  deletedAt: IsoDateTimeSchema,
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>;

/**
 * Verified JWT access token claims (runtime-validated, zero type assertions).
 */
export const AccessTokenPayloadSchema = z.object({
  sub: UuidSchema,
  role: UserRoleSchema.nullable(),
  jti: UuidSchema,
  iat: z.number().int(),
  exp: z.number().int(),
  iss: z.string().min(1),
  aud: z.string().min(1),
});
export type AccessTokenPayload = z.infer<typeof AccessTokenPayloadSchema>;
