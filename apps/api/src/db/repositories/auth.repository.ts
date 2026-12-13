import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { ConsentType, UserRole } from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import {
  CoreConsentLogRowSchema,
  CoreRefreshTokenRowSchema,
  CoreUserProfileRowSchema,
  CoreUserRowSchema,
  type CoreConsentLogRow,
  type CoreRefreshTokenRow,
  type CoreUserProfileRow,
  type CoreUserRow,
  type DbQueryable,
  type DbTransactionManager,
} from '../types.js';

export interface CreateUserInput {
  readonly email: string;
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly locale?: string;
}

export interface CreateConsentLogInput {
  readonly userId: string;
  readonly consentType: ConsentType;
  readonly policyVersion: string;
  readonly isGranted: boolean;
}

export interface CreateRefreshTokenInput {
  readonly userId: string;
  readonly familyId: string;
  readonly tokenHash: Buffer;
  readonly expiresAt: Date;
}

export interface HardDeleteResult {
  readonly deletedAt: Date;
  readonly avatarStorageKey: string | null;
}

const AvatarKeyRowSchema = z.object({
  avatar_storage_key: z.string().nullable(),
});

const DeletedAtRowSchema = z.object({
  deleted_at: z
    .union([z.date(), z.string()])
    .transform((value) => (value instanceof Date ? value : new Date(value))),
});

@Injectable()
export class AuthRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async findUserByEmail(
    normalizedEmail: string,
    executor: DbQueryable = this.db,
  ): Promise<CoreUserRow | null> {
    const result = await executor.query(
      `SELECT
        id, email, password_hash, email_verified_at, role, account_status,
        locale, is_student_verified, university_id, verified_at, is_admin,
        created_at, updated_at, deleted_at
       FROM core.users
       WHERE email = $1
       LIMIT 1`,
      [normalizedEmail],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserRowSchema.parse(row);
  }

  async findUserById(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<CoreUserRow | null> {
    const result = await executor.query(
      `SELECT
        id, email, password_hash, email_verified_at, role, account_status,
        locale, is_student_verified, university_id, verified_at, is_admin,
        created_at, updated_at, deleted_at
       FROM core.users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserRowSchema.parse(row);
  }

  async findProfileByUserId(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<CoreUserProfileRow | null> {
    const result = await executor.query(
      `SELECT
        user_id, first_name, last_name, name_display_mode, age, degree_level,
        home_university_id, home_university_name, home_city,
        host_university_id, host_university_name, host_city,
        approximate_district, goals, languages, avatar_storage_key,
        avatar_exif_stripped, home_phone_encrypted,
        secondary_emergency_phone_encrypted, learning_agreement_status,
        is_available_for_matching, created_at, updated_at
       FROM core.user_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserProfileRowSchema.parse(row);
  }

  async createUser(
    input: CreateUserInput,
    executor: DbQueryable,
  ): Promise<CoreUserRow> {
    const result = await executor.query(
      `INSERT INTO core.users (
        email, password_hash, role, account_status, locale
      )
      VALUES ($1, $2, $3, 'pending_edu_verification', $4)
      RETURNING
        id, email, password_hash, email_verified_at, role, account_status,
        locale, is_student_verified, university_id, verified_at, is_admin,
        created_at, updated_at, deleted_at`,
      [input.email, input.passwordHash, input.role, input.locale ?? 'en'],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to create user record in core.users.');
    }
    return CoreUserRowSchema.parse(row);
  }

  async insertConsentLogs(
    entries: readonly CreateConsentLogInput[],
    executor: DbQueryable,
  ): Promise<readonly CoreConsentLogRow[]> {
    const inserted: CoreConsentLogRow[] = [];

    for (const entry of entries) {
      const result = await executor.query(
        `INSERT INTO core.consent_logs (
          user_id, consent_type, policy_version, is_granted
        )
        VALUES ($1, $2, $3, $4)
        RETURNING id, user_id, consent_type, policy_version, is_granted, timestamp`,
        [
          entry.userId,
          entry.consentType,
          entry.policyVersion,
          entry.isGranted,
        ],
      );

      const row = result.rows[0];
      if (row === undefined) {
        throw new Error('Failed to write immutable entry to core.consent_logs.');
      }
      inserted.push(CoreConsentLogRowSchema.parse(row));
    }

    return inserted;
  }

  async insertRefreshToken(
    input: CreateRefreshTokenInput,
    executor: DbQueryable,
  ): Promise<CoreRefreshTokenRow> {
    const result = await executor.query(
      `INSERT INTO core.refresh_tokens (
        user_id, family_id, token_hash, expires_at
      )
      VALUES ($1, $2, $3, $4)
      RETURNING
        id, user_id, family_id, token_hash, expires_at,
        revoked_at, replaced_by_token_id, created_at`,
      [input.userId, input.familyId, input.tokenHash, input.expiresAt],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to persist refresh token in core.refresh_tokens.');
    }
    return CoreRefreshTokenRowSchema.parse(row);
  }

  async findRefreshTokenForUpdate(
    tokenHash: Buffer,
    executor: DbQueryable,
  ): Promise<CoreRefreshTokenRow | null> {
    const result = await executor.query(
      `SELECT
        id, user_id, family_id, token_hash, expires_at,
        revoked_at, replaced_by_token_id, created_at
       FROM core.refresh_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreRefreshTokenRowSchema.parse(row);
  }

  async markRefreshTokenRotated(
    oldTokenId: string,
    newTokenId: string,
    executor: DbQueryable,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.refresh_tokens
       SET revoked_at = now(), replaced_by_token_id = $2
       WHERE id = $1`,
      [oldTokenId, newTokenId],
    );
  }

  async revokeRefreshTokenFamily(
    familyId: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE family_id = $1`,
      [familyId],
    );
  }

  /**
   * Real Hard Delete / Anonymization transaction aligned with `/database/schema.sql`:
   * 1. Reads `avatar_storage_key` so object storage photo can be purged.
   * 2. Hard-deletes `core.push_tokens`, `core.refresh_tokens`, and `core.user_profiles`.
   * 3. Irreversibly anonymizes PII and credentials in `core.users` (`account_status = 'deleted'`),
   *    preserving foreign-key integrity with `moderation.*` audit/safety records.
   */
  async hardDeleteAccount(
    userId: string,
    executor: DbQueryable,
  ): Promise<HardDeleteResult | null> {
    const profileResult = await executor.query(
      `SELECT avatar_storage_key
       FROM core.user_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId],
    );
    const avatarStorageKey =
      profileResult.rows[0] === undefined
        ? null
        : AvatarKeyRowSchema.parse(profileResult.rows[0]).avatar_storage_key;

    await executor.query(`DELETE FROM core.push_tokens WHERE user_id = $1`, [
      userId,
    ]);
    await executor.query(`DELETE FROM core.refresh_tokens WHERE user_id = $1`, [
      userId,
    ]);
    await executor.query(`DELETE FROM core.user_profiles WHERE user_id = $1`, [
      userId,
    ]);

    const userUpdate = await executor.query(
      `UPDATE core.users
       SET
         email = NULL,
         password_hash = NULL,
         email_verified_at = NULL,
         role = NULL,
         is_student_verified = FALSE,
         university_id = NULL,
         verified_at = NULL,
         account_status = 'deleted',
         deleted_at = now(),
         updated_at = now()
       WHERE id = $1 AND account_status <> 'deleted'
       RETURNING deleted_at`,
      [userId],
    );

    const updatedRow = userUpdate.rows[0];
    if (updatedRow === undefined) {
      return null;
    }

    const { deleted_at: deletedAt } = DeletedAtRowSchema.parse(updatedRow);
    return { deletedAt, avatarStorageKey };
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.users
       SET password_hash = $2, updated_at = now()
       WHERE id = $1 AND account_status <> 'deleted'`,
      [userId, passwordHash],
    );
  }

  async revokeAllRefreshTokensForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.refresh_tokens
       SET revoked_at = now()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId],
    );
  }
}
