import { z } from 'zod';
import {
  ConsentTypeSchema,
  DegreeLevelSchema,
  GoalInterestSchema,
  NameDisplayModeSchema,
  UserRoleSchema,
  UuidSchema,
} from '@erasmus/shared';

/**
 * Runtime coercion helper for PostgreSQL TIMESTAMPTZ values returned by `pg`
 * (which may arrive as Date objects or ISO strings depending on type parsers).
 */
const PgTimestampSchema = z
  .union([z.date(), z.iso.datetime({ offset: true }), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp from PostgreSQL.');

const PgByteaSchema = z.custom<Buffer>(
  (value) => Buffer.isBuffer(value),
  'Expected Buffer for PostgreSQL BYTEA column.',
);

/**
 * `node-postgres` returns custom PostgreSQL enum arrays (e.g. `core.goal_interest[]`)
 * as raw literal strings like `"{city_tour,social,campus}"` rather than JS arrays.
 */
function parsePgEnumArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '{}' || trimmed.length === 0) {
      return [];
    }
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed
        .slice(1, -1)
        .split(',')
        .map((item) => item.replace(/^"|"$/g, '').trim())
        .filter((item) => item.length > 0);
    }
  }
  return [];
}

export const AccountStatusSchema = z.enum([
  'pending_edu_verification',
  'onboarding',
  'active',
  'suspended',
  'banned',
  'deleted',
]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const LearningAgreementStatusSchema = z.enum([
  'deferred',
  'uploaded',
  'extracted',
  'confirmed',
  'purged',
]);
export type LearningAgreementStatus = z.infer<typeof LearningAgreementStatusSchema>;

/**
 * Strict row mapping for `core.users` from `/database/schema.sql`.
 */
export const CoreUserRowSchema = z.object({
  id: UuidSchema,
  email: z.string().nullable(),
  password_hash: z.string().nullable(),
  email_verified_at: PgTimestampSchema.nullable(),
  role: UserRoleSchema.nullable(),
  account_status: AccountStatusSchema,
  locale: z.string(),
  is_student_verified: z.boolean(),
  university_id: UuidSchema.nullable(),
  verified_at: PgTimestampSchema.nullable(),
  is_admin: z.boolean(),
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
  deleted_at: PgTimestampSchema.nullable(),
});
export type CoreUserRow = z.infer<typeof CoreUserRowSchema>;

/**
 * Strict row mapping for `core.user_profiles` from `/database/schema.sql`.
 */
export const CoreUserProfileRowSchema = z.object({
  user_id: UuidSchema,
  first_name: z.string(),
  last_name: z.string(),
  name_display_mode: NameDisplayModeSchema,
  age: z.number().int(),
  degree_level: DegreeLevelSchema,
  home_university_id: UuidSchema.nullable(),
  home_university_name: z.string(),
  home_city: z.string(),
  host_university_id: UuidSchema.nullable(),
  host_university_name: z.string().nullable(),
  host_city: z.string().nullable(),
  approximate_district: z.string().nullable(),
  goals: z.preprocess(parsePgEnumArray, z.array(GoalInterestSchema)),
  languages: z.array(z.string()),
  avatar_storage_key: z.string().nullable(),
  avatar_exif_stripped: z.boolean(),
  home_phone_encrypted: z.string(),
  secondary_emergency_phone_encrypted: z.string().nullable(),
  learning_agreement_status: LearningAgreementStatusSchema,
  is_available_for_matching: z.boolean(),
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type CoreUserProfileRow = z.infer<typeof CoreUserProfileRowSchema>;

/**
 * Strict row mapping for `core.consent_logs` from `/database/schema.sql`.
 */
export const CoreConsentLogRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  consent_type: ConsentTypeSchema,
  policy_version: z.string(),
  is_granted: z.boolean(),
  timestamp: PgTimestampSchema,
});
export type CoreConsentLogRow = z.infer<typeof CoreConsentLogRowSchema>;

/**
 * Strict row mapping for `core.refresh_tokens` from `/database/schema.sql`.
 */
export const CoreRefreshTokenRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  family_id: UuidSchema,
  token_hash: PgByteaSchema,
  expires_at: PgTimestampSchema,
  revoked_at: PgTimestampSchema.nullable(),
  replaced_by_token_id: UuidSchema.nullable(),
  created_at: PgTimestampSchema,
});
export type CoreRefreshTokenRow = z.infer<typeof CoreRefreshTokenRowSchema>;

export interface QueryResultLike {
  readonly rows: readonly unknown[];
  readonly rowCount: number | null;
}

export interface DbQueryable {
  query(sql: string, params?: readonly unknown[]): Promise<QueryResultLike>;
}

export interface DbTransactionManager extends DbQueryable {
  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T>;
}
