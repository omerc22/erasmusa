import { Inject, Injectable } from '@nestjs/common';
import type {
  DegreeLevel,
  GoalInterest,
  NameDisplayMode,
} from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import {
  CoreConsentLogRowSchema,
  CoreUserProfileRowSchema,
  CoreUserRowSchema,
  type CoreConsentLogRow,
  type CoreUserProfileRow,
  type CoreUserRow,
  type DbQueryable,
  type DbTransactionManager,
  type LearningAgreementStatus,
} from '../types.js';

export interface UpdateEditableProfileInput {
  readonly userId: string;
  readonly goals: readonly GoalInterest[];
  readonly approximateDistrict: string | null;
  readonly nameDisplayMode: NameDisplayMode;
  readonly homePhoneEncrypted: string;
  readonly secondaryEmergencyPhoneEncrypted: string | null;
  readonly languages: readonly string[];
}

export interface UpsertOnboardingProfileInput {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly nameDisplayMode: NameDisplayMode;
  readonly age: number;
  readonly degreeLevel: DegreeLevel;
  readonly homeUniversityId: string | null;
  readonly homeUniversityName: string;
  readonly homeCity: string;
  readonly hostUniversityId: string | null;
  readonly hostUniversityName: string | null;
  readonly hostCity: string | null;
  readonly goals: readonly GoalInterest[];
  readonly languages: readonly string[];
  readonly homePhoneEncrypted: string;
  readonly secondaryEmergencyPhoneEncrypted: string | null;
  readonly learningAgreementStatus: LearningAgreementStatus;
}

@Injectable()
export class ProfileRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async upsertOnboardingProfile(
    input: UpsertOnboardingProfileInput,
    executor: DbQueryable,
  ): Promise<CoreUserProfileRow> {
    const result = await executor.query(
      `INSERT INTO core.user_profiles (
        user_id, first_name, last_name, name_display_mode, age, degree_level,
        home_university_id, home_university_name, home_city,
        host_university_id, host_university_name, host_city,
        goals, languages, home_phone_encrypted, secondary_emergency_phone_encrypted,
        learning_agreement_status
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9,
        $10, $11, $12,
        $13::core.goal_interest[], $14::text[], $15, $16,
        $17
      )
      ON CONFLICT (user_id) DO UPDATE
      SET
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        name_display_mode = EXCLUDED.name_display_mode,
        age = EXCLUDED.age,
        degree_level = EXCLUDED.degree_level,
        home_university_id = COALESCE(EXCLUDED.home_university_id, core.user_profiles.home_university_id),
        home_university_name = EXCLUDED.home_university_name,
        home_city = EXCLUDED.home_city,
        host_university_id = COALESCE(EXCLUDED.host_university_id, core.user_profiles.host_university_id),
        host_university_name = COALESCE(EXCLUDED.host_university_name, core.user_profiles.host_university_name),
        host_city = COALESCE(EXCLUDED.host_city, core.user_profiles.host_city),
        goals = EXCLUDED.goals,
        languages = EXCLUDED.languages,
        home_phone_encrypted = EXCLUDED.home_phone_encrypted,
        secondary_emergency_phone_encrypted = EXCLUDED.secondary_emergency_phone_encrypted,
        updated_at = now()
      RETURNING
        user_id, first_name, last_name, name_display_mode, age, degree_level,
        home_university_id, home_university_name, home_city,
        host_university_id, host_university_name, host_city,
        approximate_district, goals, languages, avatar_storage_key,
        avatar_exif_stripped, home_phone_encrypted,
        secondary_emergency_phone_encrypted, learning_agreement_status,
        is_available_for_matching, created_at, updated_at`,
      [
        input.userId,
        input.firstName,
        input.lastName,
        input.nameDisplayMode,
        input.age,
        input.degreeLevel,
        input.homeUniversityId,
        input.homeUniversityName,
        input.homeCity,
        input.hostUniversityId,
        input.hostUniversityName,
        input.hostCity,
        [...input.goals],
        [...input.languages],
        input.homePhoneEncrypted,
        input.secondaryEmergencyPhoneEncrypted,
        input.learningAgreementStatus,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to upsert user profile.');
    }
    return CoreUserProfileRowSchema.parse(row);
  }

  async setAvatarStorageKey(
    userId: string,
    avatarStorageKey: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.user_profiles
       SET
         avatar_storage_key = $2,
         avatar_exif_stripped = TRUE,
         updated_at = now()
       WHERE user_id = $1`,
      [userId, avatarStorageKey],
    );
  }

  async activateUserAccount(
    userId: string,
    executor: DbQueryable,
  ): Promise<CoreUserRow | null> {
    const result = await executor.query(
      `UPDATE core.users
       SET
         account_status = 'active',
         updated_at = now()
       WHERE id = $1
         AND account_status IN ('onboarding', 'active')
         AND is_student_verified = TRUE
       RETURNING
         id, email, password_hash, email_verified_at, role, account_status,
         locale, is_student_verified, university_id, verified_at, is_admin,
         created_at, updated_at, deleted_at`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserRowSchema.parse(row);
  }

  async updateEditableProfile(
    input: UpdateEditableProfileInput,
    executor: DbQueryable = this.db,
  ): Promise<CoreUserProfileRow | null> {
    const result = await executor.query(
      `UPDATE core.user_profiles
       SET
         goals = $2::core.goal_interest[],
         approximate_district = $3,
         name_display_mode = $4,
         home_phone_encrypted = $5,
         secondary_emergency_phone_encrypted = $6,
         languages = $7::text[],
         updated_at = now()
       WHERE user_id = $1
       RETURNING
         user_id, first_name, last_name, name_display_mode, age, degree_level,
         home_university_id, home_university_name, home_city,
         host_university_id, host_university_name, host_city,
         approximate_district, goals, languages, avatar_storage_key,
         avatar_exif_stripped, home_phone_encrypted,
         secondary_emergency_phone_encrypted, learning_agreement_status,
         is_available_for_matching, created_at, updated_at`,
      [
        input.userId,
        [...input.goals],
        input.approximateDistrict,
        input.nameDisplayMode,
        input.homePhoneEncrypted,
        input.secondaryEmergencyPhoneEncrypted,
        [...input.languages],
      ],
    );

    const row = result.rows[0];
    return row === undefined ? null : CoreUserProfileRowSchema.parse(row);
  }

  async findLatestConsentsByUserId(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<readonly CoreConsentLogRow[]> {
    const result = await executor.query(
      `SELECT DISTINCT ON (consent_type)
        id, user_id, consent_type, policy_version, is_granted, timestamp
       FROM core.consent_logs
       WHERE user_id = $1
       ORDER BY consent_type, timestamp DESC`,
      [userId],
    );

    return result.rows.map((row) => CoreConsentLogRowSchema.parse(row));
  }
}
