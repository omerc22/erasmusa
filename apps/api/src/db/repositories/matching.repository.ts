import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  DegreeLevelSchema,
  GoalInterestSchema,
  NameDisplayModeSchema,
  PushPlatformSchema,
  UserRoleSchema,
  UuidSchema,
  type GoalInterest,
  type PushPlatform,
} from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import type { DbQueryable, DbTransactionManager } from '../types.js';

const PgTimestampSchema = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp.');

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

export const MatchRequestRowSchema = z.object({
  id: UuidSchema,
  incoming_user_id: UuidSchema,
  host_city: z.string(),
  host_university_id: UuidSchema.nullable(),
  preferred_goals: z.preprocess(parsePgEnumArray, z.array(GoalInterestSchema)),
  status: z.enum(['searching', 'matched', 'expired', 'cancelled']),
  last_evaluated_at: PgTimestampSchema.nullable(),
  expires_at: PgTimestampSchema,
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type MatchRequestRow = z.infer<typeof MatchRequestRowSchema>;

export const MatchRowSchema = z.object({
  id: UuidSchema,
  match_request_id: UuidSchema,
  incoming_user_id: UuidSchema,
  local_buddy_user_id: UuidSchema,
  status: z.enum([
    'proposed',
    'accepted_by_incoming',
    'accepted_by_local',
    'accepted_mutual',
    'declined',
    'expired',
    'unmatched',
    'blocked',
  ]),
  incoming_decision: z.enum(['accept', 'decline']).nullable(),
  incoming_decided_at: PgTimestampSchema.nullable(),
  local_buddy_decision: z.enum(['accept', 'decline']).nullable(),
  local_buddy_decided_at: PgTimestampSchema.nullable(),
  rounded_distance_km: z.number().int().nullable(),
  matched_at: PgTimestampSchema.nullable(),
  ended_at: PgTimestampSchema.nullable(),
  ended_by_user_id: UuidSchema.nullable(),
  proposal_expires_at: PgTimestampSchema,
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type MatchRow = z.infer<typeof MatchRowSchema>;

export const MatchCandidateRowSchema = z.object({
  user_id: UuidSchema,
  email: z.string().nullable(),
  role: UserRoleSchema,
  is_student_verified: z.boolean(),
  first_name: z.string(),
  last_name: z.string(),
  name_display_mode: NameDisplayModeSchema,
  degree_level: DegreeLevelSchema,
  home_university_id: UuidSchema.nullable(),
  home_university_name: z.string(),
  home_city: z.string(),
  host_university_id: UuidSchema.nullable(),
  host_university_name: z.string().nullable(),
  host_city: z.string().nullable(),
  approximate_district: z.string().nullable(),
  goals: z.preprocess(parsePgEnumArray, z.array(GoalInterestSchema)),
  avatar_storage_key: z.string().nullable(),
  is_available_for_matching: z.boolean().default(false),
});
export type MatchCandidateRow = z.infer<typeof MatchCandidateRowSchema>;

export const PushTokenRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  expo_push_token: z.string(),
  platform: PushPlatformSchema,
  device_id: z.string(),
  is_active: z.boolean(),
});
export type PushTokenRow = z.infer<typeof PushTokenRowSchema>;

export type MatchAnalyticsEventType =
  | 'request_created'
  | 'match_proposed'
  | 'match_accepted_mutual'
  | 'match_declined'
  | 'match_expired'
  | 'match_unmatched';

@Injectable()
export class MatchingRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async findActiveSearchingRequestForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<MatchRequestRow | null> {
    const result = await executor.query(
      `SELECT
        id, incoming_user_id, host_city, host_university_id, preferred_goals,
        status, last_evaluated_at, expires_at, created_at, updated_at
       FROM core.match_requests
       WHERE incoming_user_id = $1
         AND status = 'searching'
         AND expires_at > now()
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchRequestRowSchema.parse(row);
  }

  async createMatchRequest(
    incomingUserId: string,
    hostCity: string,
    hostUniversityId: string | null,
    preferredGoals: readonly GoalInterest[],
    executor: DbQueryable,
  ): Promise<MatchRequestRow> {
    const result = await executor.query(
      `INSERT INTO core.match_requests (
        incoming_user_id, host_city, host_university_id, preferred_goals,
        status, expires_at
      )
      VALUES ($1, $2, $3, $4::core.goal_interest[], 'searching', now() + INTERVAL '7 days')
      RETURNING
        id, incoming_user_id, host_city, host_university_id, preferred_goals,
        status, last_evaluated_at, expires_at, created_at, updated_at`,
      [incomingUserId, hostCity, hostUniversityId, [...preferredGoals]],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to create match request.');
    }
    return MatchRequestRowSchema.parse(row);
  }

  async markMatchRequestStatus(
    requestId: string,
    status: 'searching' | 'matched' | 'expired' | 'cancelled',
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.match_requests
       SET status = $2, last_evaluated_at = now(), updated_at = now()
       WHERE id = $1`,
      [requestId, status],
    );
  }

  async touchMatchRequestEvaluated(
    requestId: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.match_requests
       SET last_evaluated_at = now(), updated_at = now()
       WHERE id = $1`,
      [requestId],
    );
  }

  async findLiveMatchForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<MatchRow | null> {
    const result = await executor.query(
      `SELECT
        m.id, m.match_request_id, m.incoming_user_id, m.local_buddy_user_id, m.status,
        m.incoming_decision, m.incoming_decided_at,
        m.local_buddy_decision, m.local_buddy_decided_at,
        m.rounded_distance_km, m.matched_at, m.ended_at, m.ended_by_user_id,
        m.proposal_expires_at, m.created_at, m.updated_at
       FROM core.matches m
       WHERE (m.incoming_user_id = $1 OR m.local_buddy_user_id = $1)
         AND m.status IN ('proposed', 'accepted_by_incoming', 'accepted_by_local', 'accepted_mutual')
         AND NOT EXISTS (
           SELECT 1 FROM moderation.user_flags uf
           WHERE uf.flag_type = 'user_block'
             AND uf.status = 'active'
             AND (
               (uf.flagged_by_user_id = m.incoming_user_id AND uf.user_id = m.local_buddy_user_id)
               OR (uf.flagged_by_user_id = m.local_buddy_user_id AND uf.user_id = m.incoming_user_id)
             )
         )
       ORDER BY m.updated_at DESC
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchRowSchema.parse(row);
  }

  async findMatchByIdForUpdate(
    matchId: string,
    executor: DbQueryable,
  ): Promise<MatchRow | null> {
    const result = await executor.query(
      `SELECT
        id, match_request_id, incoming_user_id, local_buddy_user_id, status,
        incoming_decision, incoming_decided_at,
        local_buddy_decision, local_buddy_decided_at,
        rounded_distance_km, matched_at, ended_at, ended_by_user_id,
        proposal_expires_at, created_at, updated_at
       FROM core.matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchRowSchema.parse(row);
  }

  async findCandidateProfileByUserId(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<MatchCandidateRow | null> {
    const result = await executor.query(
      `SELECT
        u.id AS user_id,
        u.email,
        u.role,
        u.is_student_verified,
        p.first_name,
        p.last_name,
        p.name_display_mode,
        p.degree_level,
        p.home_university_id,
        p.home_university_name,
        p.home_city,
        p.host_university_id,
        p.host_university_name,
        p.host_city,
        p.approximate_district,
        p.goals,
        p.avatar_storage_key,
        p.is_available_for_matching
       FROM core.users u
       INNER JOIN core.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND u.account_status <> 'deleted'
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchCandidateRowSchema.parse(row);
  }

  /**
   * Finds eligible, verified, non-banned, non-blocked `local_buddy` candidates
   * in the target `hostCity` who are not already matched/declined with `incomingUserId`.
   */
  async findEligibleLocalBuddies(
    incomingUserId: string,
    hostCity: string,
    executor: DbQueryable,
  ): Promise<readonly MatchCandidateRow[]> {
    const result = await executor.query(
      `SELECT
        u.id AS user_id,
        u.email,
        u.role,
        u.is_student_verified,
        p.first_name,
        p.last_name,
        p.name_display_mode,
        p.degree_level,
        p.home_university_id,
        p.home_university_name,
        p.home_city,
        p.host_university_id,
        p.host_university_name,
        p.host_city,
        p.approximate_district,
        p.goals,
        p.avatar_storage_key
       FROM core.users u
       INNER JOIN core.user_profiles p ON p.user_id = u.id
       WHERE u.role = 'local_buddy'
         AND u.account_status = 'active'
         AND u.is_student_verified = TRUE
         AND u.id <> $1
         AND p.is_available_for_matching = TRUE
         AND lower(btrim(p.home_city)) = lower(btrim($2))
         AND NOT EXISTS (
           SELECT 1 FROM moderation.user_bans b
           WHERE b.user_id = u.id
             AND b.revoked_at IS NULL
             AND (b.expires_at IS NULL OR b.expires_at > now())
         )
         AND NOT EXISTS (
           SELECT 1 FROM moderation.user_flags f
           WHERE f.flag_type = 'user_block'
             AND f.status = 'active'
             AND (
               (f.flagged_by_user_id = $1 AND f.user_id = u.id)
               OR (f.flagged_by_user_id = u.id AND f.user_id = $1)
             )
         )
         AND NOT EXISTS (
           SELECT 1 FROM core.matches m
           WHERE m.incoming_user_id = $1
             AND m.local_buddy_user_id = u.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM core.matches m2
           WHERE m2.local_buddy_user_id = u.id
             AND m2.status IN ('proposed', 'accepted_by_incoming', 'accepted_by_local', 'accepted_mutual')
         )
       LIMIT 50`,
      [incomingUserId, hostCity],
    );

    return result.rows.map((row) => MatchCandidateRowSchema.parse(row));
  }

  async createProposedMatch(
    input: {
      readonly matchRequestId: string;
      readonly incomingUserId: string;
      readonly localBuddyUserId: string;
      readonly roundedDistanceKm: number | null;
    },
    executor: DbQueryable,
  ): Promise<MatchRow> {
    const result = await executor.query(
      `INSERT INTO core.matches (
        match_request_id, incoming_user_id, local_buddy_user_id,
        status, rounded_distance_km, proposal_expires_at
      )
      VALUES ($1, $2, $3, 'proposed', $4, now() + INTERVAL '48 hours')
      RETURNING
        id, match_request_id, incoming_user_id, local_buddy_user_id, status,
        incoming_decision, incoming_decided_at,
        local_buddy_decision, local_buddy_decided_at,
        rounded_distance_km, matched_at, ended_at, ended_by_user_id,
        proposal_expires_at, created_at, updated_at`,
      [
        input.matchRequestId,
        input.incomingUserId,
        input.localBuddyUserId,
        input.roundedDistanceKm,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to create proposed match.');
    }
    return MatchRowSchema.parse(row);
  }

  async updateMatchDecision(
    input: {
      readonly matchId: string;
      readonly status: MatchRow['status'];
      readonly incomingDecision: 'accept' | 'decline' | null;
      readonly incomingDecidedAt: Date | null;
      readonly localBuddyDecision: 'accept' | 'decline' | null;
      readonly localBuddyDecidedAt: Date | null;
      readonly matchedAt: Date | null;
    },
    executor: DbQueryable,
  ): Promise<MatchRow> {
    const result = await executor.query(
      `UPDATE core.matches
       SET
         status = $2,
         incoming_decision = $3,
         incoming_decided_at = $4,
         local_buddy_decision = $5,
         local_buddy_decided_at = $6,
         matched_at = $7,
         updated_at = now()
       WHERE id = $1
       RETURNING
         id, match_request_id, incoming_user_id, local_buddy_user_id, status,
         incoming_decision, incoming_decided_at,
         local_buddy_decision, local_buddy_decided_at,
         rounded_distance_km, matched_at, ended_at, ended_by_user_id,
         proposal_expires_at, created_at, updated_at`,
      [
        input.matchId,
        input.status,
        input.incomingDecision,
        input.incomingDecidedAt,
        input.localBuddyDecision,
        input.localBuddyDecidedAt,
        input.matchedAt,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to update match decision.');
    }
    return MatchRowSchema.parse(row);
  }

  async findSearchingRequestsForSweep(
    executor: DbQueryable = this.db,
  ): Promise<readonly MatchRequestRow[]> {
    const result = await executor.query(
      `SELECT
        id, incoming_user_id, host_city, host_university_id, preferred_goals,
        status, last_evaluated_at, expires_at, created_at, updated_at
       FROM core.match_requests
       WHERE status = 'searching' AND expires_at > now()
       ORDER BY created_at ASC
       LIMIT 100`,
    );

    return result.rows.map((row) => MatchRequestRowSchema.parse(row));
  }

  async expireStaleSearchingRequests(
    executor: DbQueryable = this.db,
  ): Promise<readonly MatchRequestRow[]> {
    const result = await executor.query(
      `UPDATE core.match_requests
       SET status = 'expired', updated_at = now()
       WHERE status = 'searching' AND expires_at <= now()
       RETURNING
         id, incoming_user_id, host_city, host_university_id, preferred_goals,
         status, last_evaluated_at, expires_at, created_at, updated_at`,
    );

    return result.rows.map((row) => MatchRequestRowSchema.parse(row));
  }

  async setBuddyAvailability(
    userId: string,
    available: boolean,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.user_profiles
       SET is_available_for_matching = $2, updated_at = now()
       WHERE user_id = $1`,
      [userId, available],
    );
  }

  async upsertPushToken(
    userId: string,
    expoPushToken: string,
    platform: PushPlatform,
    deviceId: string,
    executor: DbQueryable = this.db,
  ): Promise<PushTokenRow> {
    const result = await executor.query(
      `INSERT INTO core.push_tokens (
        user_id, expo_push_token, platform, device_id, is_active, last_used_at
      )
      VALUES ($1, $2, $3, $4, TRUE, now())
      ON CONFLICT (expo_push_token) DO UPDATE
      SET
        user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        device_id = EXCLUDED.device_id,
        is_active = TRUE,
        last_used_at = now(),
        updated_at = now()
      RETURNING id, user_id, expo_push_token, platform, device_id, is_active`,
      [userId, expoPushToken, platform, deviceId],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to register push token.');
    }
    return PushTokenRowSchema.parse(row);
  }

  async findActivePushTokensForUsers(
    userIds: readonly string[],
    executor: DbQueryable = this.db,
  ): Promise<readonly PushTokenRow[]> {
    if (userIds.length === 0) {
      return [];
    }
    const result = await executor.query(
      `SELECT id, user_id, expo_push_token, platform, device_id, is_active
       FROM core.push_tokens
       WHERE user_id = ANY($1::uuid[]) AND is_active = TRUE`,
      [[...userIds]],
    );
    return result.rows.map((row) => PushTokenRowSchema.parse(row));
  }

  /**
   * Appends an anonymized event to `analytics.match_events` (zero raw PII).
   */
  async recordMatchEvent(
    input: {
      readonly eventType: MatchAnalyticsEventType;
      readonly hostCity: string;
      readonly hostUniversityId: string | null;
      readonly roundedDistanceKm: number | null;
      readonly timeToMatchSeconds: number | null;
      readonly sharedGoalCount: number;
    },
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `INSERT INTO analytics.match_events (
        event_type, host_city, host_university_id,
        rounded_distance_km, time_to_match_seconds, shared_goal_count
      )
      VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        input.eventType,
        input.hostCity,
        input.hostUniversityId,
        input.roundedDistanceKm,
        input.timeToMatchSeconds,
        input.sharedGoalCount,
      ],
    );
  }
}
