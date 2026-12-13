import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  StudidVerificationStateSchema,
  UuidSchema,
  VerificationClientPlatformSchema,
  type StudidVerificationState,
  type UserRole,
  type VerificationClientPlatform,
} from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import {
  CoreUserRowSchema,
  type CoreUserRow,
  type DbQueryable,
  type DbTransactionManager,
  type LearningAgreementStatus,
} from '../types.js';

export type VerificationMetricOutcome =
  | 'initiated'
  | 'verified'
  | 'failed'
  | 'inconclusive'
  | 'expired';

export interface RecordVerificationMetricInput {
  readonly role: UserRole;
  readonly outcome: VerificationMetricOutcome;
  readonly universityId: string | null;
  readonly durationMs: number | null;
}

const PgTimestampSchema = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp.');

const PgByteaSchema = z.custom<Buffer>(
  (value) => Buffer.isBuffer(value),
  'Expected Buffer.',
);

export const UniversityEntityRowSchema = z.object({
  university_id: UuidSchema,
  entity_id: z.string(),
  display_name: z.string(),
  country_code: z.string().nullable(),
  city: z.string().nullable(),
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type UniversityEntityRow = z.infer<typeof UniversityEntityRowSchema>;

export const StudidVerificationRowSchema = z.object({
  verification_id: UuidSchema,
  user_id: UuidSchema,
  secret_token_encrypted: z.string().nullable(),
  callback_state_hash: PgByteaSchema,
  target_platform: VerificationClientPlatformSchema,
  status: z.enum([
    'pending',
    'verified',
    'rejected_not_student',
    'rejected_test_session',
    'rejected_duplicate_subject',
    'failed',
    'expired',
  ]),
  entity_id: z.string().nullable(),
  university_id: UuidSchema.nullable(),
  subject_digest: PgByteaSchema.nullable(),
  created_at: PgTimestampSchema,
  link_expires_at: PgTimestampSchema,
  expires_at: PgTimestampSchema,
  completed_at: PgTimestampSchema.nullable(),
});
export type StudidVerificationRow = z.infer<typeof StudidVerificationRowSchema>;

export interface CreateStudidVerificationInput {
  readonly verificationId: string;
  readonly userId: string;
  readonly secretTokenEncrypted: string;
  readonly callbackStateHash: Buffer;
  readonly targetPlatform: VerificationClientPlatform;
  readonly linkExpiresAt: Date;
  readonly expiresAt: Date;
}

export interface UpsertUniversityEntityInput {
  readonly candidateUniversityId: string;
  readonly entityId: string;
  readonly displayName: string;
  readonly countryCode: string | null;
  readonly city: string | null;
}

export interface CompleteStudidVerificationInput {
  readonly verificationId: string;
  readonly status: Exclude<StudidVerificationState, 'idle' | 'pending'>;
  readonly entityId: string | null;
  readonly universityId: string | null;
  readonly subjectDigest: Buffer | null;
}

const ClaimCheckRowSchema = z.object({
  user_id: UuidSchema,
});

@Injectable()
export class OnboardingRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async updateUserRole(
    userId: string,
    role: UserRole,
    executor: DbQueryable = this.db,
  ): Promise<CoreUserRow | null> {
    const result = await executor.query(
      `UPDATE core.users
       SET role = $2, updated_at = now()
       WHERE id = $1 AND account_status <> 'deleted'
       RETURNING
         id, email, password_hash, email_verified_at, role, account_status,
         locale, is_student_verified, university_id, verified_at, is_admin,
         created_at, updated_at, deleted_at`,
      [userId, role],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserRowSchema.parse(row);
  }

  async upsertUniversityEntity(
    input: UpsertUniversityEntityInput,
    executor: DbQueryable = this.db,
  ): Promise<UniversityEntityRow> {
    const result = await executor.query(
      `INSERT INTO core.university_entities (
        university_id, entity_id, display_name, country_code, city
      )
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (entity_id) DO UPDATE
      SET
        display_name = EXCLUDED.display_name,
        country_code = COALESCE(EXCLUDED.country_code, core.university_entities.country_code),
        city = COALESCE(EXCLUDED.city, core.university_entities.city),
        updated_at = now()
      RETURNING
        university_id, entity_id, display_name, country_code, city,
        created_at, updated_at`,
      [
        input.candidateUniversityId,
        input.entityId,
        input.displayName,
        input.countryCode,
        input.city,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to persist university entity mapping.');
    }
    return UniversityEntityRowSchema.parse(row);
  }

  async findUniversityEntityById(
    universityId: string,
    executor: DbQueryable = this.db,
  ): Promise<UniversityEntityRow | null> {
    const result = await executor.query(
      `SELECT
        university_id, entity_id, display_name, country_code, city,
        created_at, updated_at
       FROM core.university_entities
       WHERE university_id = $1
       LIMIT 1`,
      [universityId],
    );

    const row = result.rows[0];
    return row === undefined ? null : UniversityEntityRowSchema.parse(row);
  }

  async insertStudidVerification(
    input: CreateStudidVerificationInput,
    executor: DbQueryable = this.db,
  ): Promise<StudidVerificationRow> {
    const result = await executor.query(
      `INSERT INTO core.studid_verifications (
        verification_id, user_id, secret_token_encrypted, callback_state_hash,
        target_platform, status, link_expires_at, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
      RETURNING
        verification_id, user_id, secret_token_encrypted, callback_state_hash,
        target_platform, status, entity_id, university_id, subject_digest,
        created_at, link_expires_at, expires_at, completed_at`,
      [
        input.verificationId,
        input.userId,
        input.secretTokenEncrypted,
        input.callbackStateHash,
        input.targetPlatform,
        input.linkExpiresAt,
        input.expiresAt,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to create Studid verification session.');
    }
    return StudidVerificationRowSchema.parse(row);
  }

  async findStudidVerificationById(
    verificationId: string,
    executor: DbQueryable = this.db,
  ): Promise<StudidVerificationRow | null> {
    const result = await executor.query(
      `SELECT
        verification_id, user_id, secret_token_encrypted, callback_state_hash,
        target_platform, status, entity_id, university_id, subject_digest,
        created_at, link_expires_at, expires_at, completed_at
       FROM core.studid_verifications
       WHERE verification_id = $1
       LIMIT 1`,
      [verificationId],
    );

    const row = result.rows[0];
    return row === undefined ? null : StudidVerificationRowSchema.parse(row);
  }

  async findStudidVerificationByIdForUpdate(
    verificationId: string,
    executor: DbQueryable,
  ): Promise<StudidVerificationRow | null> {
    const result = await executor.query(
      `SELECT
        verification_id, user_id, secret_token_encrypted, callback_state_hash,
        target_platform, status, entity_id, university_id, subject_digest,
        created_at, link_expires_at, expires_at, completed_at
       FROM core.studid_verifications
       WHERE verification_id = $1
       FOR UPDATE`,
      [verificationId],
    );

    const row = result.rows[0];
    return row === undefined ? null : StudidVerificationRowSchema.parse(row);
  }

  async findLatestStudidVerificationForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<StudidVerificationRow | null> {
    const result = await executor.query(
      `SELECT
        verification_id, user_id, secret_token_encrypted, callback_state_hash,
        target_platform, status, entity_id, university_id, subject_digest,
        created_at, link_expires_at, expires_at, completed_at
       FROM core.studid_verifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : StudidVerificationRowSchema.parse(row);
  }

  async isSubjectClaimedByAnotherUser(
    entityId: string,
    subjectDigest: Buffer,
    currentUserId: string,
    executor: DbQueryable,
  ): Promise<boolean> {
    const result = await executor.query(
      `SELECT user_id
       FROM core.studid_verifications
       WHERE entity_id = $1
         AND subject_digest = $2
         AND status = 'verified'
         AND user_id <> $3
       LIMIT 1`,
      [entityId, subjectDigest, currentUserId],
    );

    const row = result.rows[0];
    if (row === undefined) {
      return false;
    }
    ClaimCheckRowSchema.parse(row);
    return true;
  }

  async completeStudidVerification(
    input: CompleteStudidVerificationInput,
    executor: DbQueryable,
  ): Promise<StudidVerificationRow> {
    const validatedStatus = StudidVerificationStateSchema.parse(input.status);
    const result = await executor.query(
      `UPDATE core.studid_verifications
       SET
         status = $2,
         secret_token_encrypted = NULL,
         entity_id = $3,
         university_id = $4,
         subject_digest = $5,
         completed_at = now()
       WHERE verification_id = $1
       RETURNING
         verification_id, user_id, secret_token_encrypted, callback_state_hash,
         target_platform, status, entity_id, university_id, subject_digest,
         created_at, link_expires_at, expires_at, completed_at`,
      [
        input.verificationId,
        validatedStatus,
        input.entityId,
        input.universityId,
        input.subjectDigest,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to finalize Studid verification session.');
    }
    return StudidVerificationRowSchema.parse(row);
  }

  /**
   * Marks the user as student-verified via Studid in `core.users` and updates
   * `core.user_profiles.home_university_name` if a profile row already exists.
   * KVKK/GDPR: persists ONLY `is_student_verified`, `university_id`, and `verified_at`.
   */
  async markStudentVerified(
    userId: string,
    universityId: string,
    universityName: string,
    executor: DbQueryable,
  ): Promise<CoreUserRow | null> {
    const userResult = await executor.query(
      `UPDATE core.users
       SET
         is_student_verified = TRUE,
         university_id = $2,
         verified_at = now(),
         email_verified_at = COALESCE(email_verified_at, now()),
         account_status = CASE
           WHEN account_status = 'pending_edu_verification' THEN 'onboarding'
           ELSE account_status
         END,
         updated_at = now()
       WHERE id = $1 AND account_status <> 'deleted'
       RETURNING
         id, email, password_hash, email_verified_at, role, account_status,
         locale, is_student_verified, university_id, verified_at, is_admin,
         created_at, updated_at, deleted_at`,
      [userId, universityId],
    );

    const updatedUser = userResult.rows[0];
    if (updatedUser === undefined) {
      return null;
    }

    await executor.query(
      `UPDATE core.user_profiles
       SET
         home_university_id = $2,
         home_university_name = $3,
         updated_at = now()
       WHERE user_id = $1`,
      [userId, universityId, universityName],
    );

    return CoreUserRowSchema.parse(updatedUser);
  }

  async updateLearningAgreement(
    userId: string,
    status: Extract<LearningAgreementStatus, 'deferred' | 'confirmed'>,
    hostUniversityId: string | null,
    hostUniversityName: string | null,
    hostCity: string | null,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.user_profiles
       SET
         learning_agreement_status = $2,
         host_university_id = $3,
         host_university_name = $4,
         host_city = $5,
         updated_at = now()
       WHERE user_id = $1`,
      [userId, status, hostUniversityId, hostUniversityName, hostCity],
    );
  }

  async recordVerificationMetric(
    input: RecordVerificationMetricInput,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `INSERT INTO analytics.verification_metrics (
        role, provider, outcome, university_id, duration_ms
      )
      VALUES ($1, 'studid', $2, $3, $4)`,
      [
        input.role,
        input.outcome,
        input.universityId,
        input.durationMs,
      ],
    );
  }
}
