import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { UuidSchema } from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import type { DbQueryable, DbTransactionManager } from '../types.js';
import {
  MatchRowSchema,
  type MatchRow,
} from './matching.repository.js';

const PgTimestampSchema = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp.');

export type ModerationReportReason =
  | 'harassment'
  | 'spam'
  | 'inappropriate_content'
  | 'impersonation'
  | 'safety_threat'
  | 'underage'
  | 'other';

export type ModerationFlagType =
  | 'user_block'
  | 'automated_abuse'
  | 'verification_review'
  | 'safety_watch';

export type ModerationFlagSeverity = 'low' | 'medium' | 'high' | 'critical';

export const UserReportRowSchema = z.object({
  id: UuidSchema,
  reporter_user_id: UuidSchema,
  reported_user_id: UuidSchema,
  match_id: UuidSchema.nullable(),
  reason: z.enum([
    'harassment',
    'spam',
    'inappropriate_content',
    'impersonation',
    'safety_threat',
    'underage',
    'other',
  ]),
  details: z.string().nullable(),
  status: z.enum(['open', 'in_review', 'resolved_action_taken', 'dismissed']),
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type UserReportRow = z.infer<typeof UserReportRowSchema>;

export const UserFlagRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  flagged_by_user_id: UuidSchema.nullable(),
  flag_type: z.enum([
    'user_block',
    'automated_abuse',
    'verification_review',
    'safety_watch',
  ]),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  status: z.enum(['active', 'cleared']),
  reason: z.string(),
  created_at: PgTimestampSchema,
});
export type UserFlagRow = z.infer<typeof UserFlagRowSchema>;

export const SosAlertRowSchema = z.object({
  id: UuidSchema,
  triggered_by_user_id: UuidSchema,
  match_id: UuidSchema.nullable(),
  approximate_city: z.string(),
  approximate_district: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(['active', 'acknowledged', 'resolved', 'false_alarm']),
  created_at: PgTimestampSchema,
});
export type SosAlertRow = z.infer<typeof SosAlertRowSchema>;

export const SosProfileContactRowSchema = z.object({
  user_id: UuidSchema,
  email: z.string().nullable(),
  role: z.enum(['incoming', 'local_buddy']).nullable(),
  first_name: z.string(),
  last_name: z.string(),
  home_city: z.string(),
  host_city: z.string().nullable(),
  approximate_district: z.string().nullable(),
  home_phone_encrypted: z.string(),
  secondary_emergency_phone_encrypted: z.string().nullable(),
});
export type SosProfileContactRow = z.infer<typeof SosProfileContactRowSchema>;

const MatchStatusTypeLabelsSchema = z.object({
  labels: z.array(z.string()),
});

const CountRowSchema = z.object({
  total: z.coerce.number().int().min(0),
});

@Injectable()
export class SafetyRepository {
  private supportsBlockedMatchStatusCache: boolean | null = null;

  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async findMatchById(
    matchId: string,
    forUpdate = false,
    executor: DbQueryable = this.db,
  ): Promise<MatchRow | null> {
    const lockClause = forUpdate ? 'FOR UPDATE' : '';
    const result = await executor.query(
      `SELECT
        id, match_request_id, incoming_user_id, local_buddy_user_id, status,
        incoming_decision, incoming_decided_at,
        local_buddy_decision, local_buddy_decided_at,
        rounded_distance_km, matched_at, ended_at, ended_by_user_id,
        proposal_expires_at, created_at, updated_at
       FROM core.matches
       WHERE id = $1
       ${lockClause}`,
      [matchId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchRowSchema.parse(row);
  }

  async insertUserReport(
    input: {
      readonly reporterUserId: string;
      readonly reportedUserId: string;
      readonly matchId: string;
      readonly reason: ModerationReportReason;
      readonly details: string | null;
    },
    executor: DbQueryable,
  ): Promise<UserReportRow> {
    const result = await executor.query(
      `INSERT INTO moderation.user_reports (
        reporter_user_id, reported_user_id, match_id, reason, details
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING
        id, reporter_user_id, reported_user_id, match_id,
        reason, details, status, created_at, updated_at`,
      [
        input.reporterUserId,
        input.reportedUserId,
        input.matchId,
        input.reason,
        input.details,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to insert moderation report.');
    }
    return UserReportRowSchema.parse(row);
  }

  async countOpenReportsAgainstUser(
    reportedUserId: string,
    executor: DbQueryable,
  ): Promise<number> {
    const result = await executor.query(
      `SELECT COUNT(*)::int AS total
       FROM moderation.user_reports
       WHERE reported_user_id = $1
         AND status IN ('open', 'in_review')`,
      [reportedUserId],
    );

    const row = result.rows[0];
    return row === undefined ? 0 : CountRowSchema.parse(row).total;
  }

  async findActiveRiskFlagForUser(
    userId: string,
    flagType: 'automated_abuse' | 'safety_watch',
    executor: DbQueryable,
  ): Promise<UserFlagRow | null> {
    const result = await executor.query(
      `SELECT
        id, user_id, flagged_by_user_id, flag_type,
        severity, status, reason, created_at
       FROM moderation.user_flags
       WHERE user_id = $1
         AND flag_type = $2
         AND status = 'active'
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, flagType],
    );

    const row = result.rows[0];
    return row === undefined ? null : UserFlagRowSchema.parse(row);
  }

  async insertUserFlag(
    input: {
      readonly userId: string;
      readonly flaggedByUserId: string | null;
      readonly flagType: ModerationFlagType;
      readonly severity: ModerationFlagSeverity;
      readonly reason: string;
    },
    executor: DbQueryable,
  ): Promise<UserFlagRow> {
    const result = await executor.query(
      `INSERT INTO moderation.user_flags (
        user_id, flagged_by_user_id, flag_type, severity, status, reason
      )
      VALUES ($1, $2, $3, $4, 'active', $5)
      RETURNING
        id, user_id, flagged_by_user_id, flag_type,
        severity, status, reason, created_at`,
      [
        input.userId,
        input.flaggedByUserId,
        input.flagType,
        input.severity,
        input.reason,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to insert moderation user flag.');
    }
    return UserFlagRowSchema.parse(row);
  }

  async escalateUserFlag(
    input: {
      readonly flagId: string;
      readonly severity: ModerationFlagSeverity;
      readonly reason: string;
    },
    executor: DbQueryable,
  ): Promise<UserFlagRow> {
    const result = await executor.query(
      `UPDATE moderation.user_flags
       SET severity = $2, reason = $3
       WHERE id = $1
       RETURNING
         id, user_id, flagged_by_user_id, flag_type,
         severity, status, reason, created_at`,
      [input.flagId, input.severity, input.reason],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to escalate moderation user flag.');
    }
    return UserFlagRowSchema.parse(row);
  }

  async upsertActiveBlockFlag(
    input: {
      readonly blockerUserId: string;
      readonly blockedUserId: string;
      readonly reason: string;
    },
    executor: DbQueryable,
  ): Promise<UserFlagRow> {
    const existing = await executor.query(
      `SELECT
        id, user_id, flagged_by_user_id, flag_type,
        severity, status, reason, created_at
       FROM moderation.user_flags
       WHERE flagged_by_user_id = $1
         AND user_id = $2
         AND flag_type = 'user_block'
         AND status = 'active'
       LIMIT 1`,
      [input.blockerUserId, input.blockedUserId],
    );

    const existingRow = existing.rows[0];
    if (existingRow !== undefined) {
      return UserFlagRowSchema.parse(existingRow);
    }

    return this.insertUserFlag(
      {
        userId: input.blockedUserId,
        flaggedByUserId: input.blockerUserId,
        flagType: 'user_block',
        severity: 'medium',
        reason: input.reason,
      },
      executor,
    );
  }

  private async supportsBlockedMatchStatus(
    executor: DbQueryable,
  ): Promise<boolean> {
    if (this.supportsBlockedMatchStatusCache !== null) {
      return this.supportsBlockedMatchStatusCache;
    }

    const result = await executor.query(
      `SELECT COALESCE(array_agg(e.enumlabel::text), ARRAY[]::text[]) AS labels
       FROM pg_type t
       INNER JOIN pg_namespace n ON n.oid = t.typnamespace
       INNER JOIN pg_enum e ON e.enumtypid = t.oid
       WHERE n.nspname = 'core' AND t.typname = 'match_status'`,
    );

    const first = result.rows[0];
    if (first === undefined) {
      this.supportsBlockedMatchStatusCache = false;
      return false;
    }
    const parsed = MatchStatusTypeLabelsSchema.safeParse(first);
    const supported = parsed.success && parsed.data.labels.includes('blocked');
    this.supportsBlockedMatchStatusCache = supported;
    return supported;
  }

  async endMatchesBetweenUsersAsBlocked(
    input: {
      readonly userAId: string;
      readonly userBId: string;
      readonly endedByUserId: string;
    },
    executor: DbQueryable,
  ): Promise<Date> {
    const useBlockedEnum = await this.supportsBlockedMatchStatus(executor);
    const targetStatus: 'blocked' | 'unmatched' = useBlockedEnum
      ? 'blocked'
      : 'unmatched';

    const result = await executor.query(
      `UPDATE core.matches
       SET
         status = $4,
         ended_at = COALESCE(ended_at, now()),
         ended_by_user_id = COALESCE(ended_by_user_id, $3),
         updated_at = now()
       WHERE (
         (incoming_user_id = $1 AND local_buddy_user_id = $2)
         OR (incoming_user_id = $2 AND local_buddy_user_id = $1)
       )
       RETURNING ended_at`,
      [input.userAId, input.userBId, input.endedByUserId, targetStatus],
    );

    const first = result.rows[0] as { ended_at?: unknown } | undefined;
    if (first?.ended_at !== undefined) {
      return PgTimestampSchema.parse(first.ended_at);
    }
    return new Date();
  }

  async findSosProfileContact(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<SosProfileContactRow | null> {
    const result = await executor.query(
      `SELECT
        u.id AS user_id,
        u.email,
        u.role,
        p.first_name,
        p.last_name,
        p.home_city,
        p.host_city,
        p.approximate_district,
        p.home_phone_encrypted,
        p.secondary_emergency_phone_encrypted
       FROM core.users u
       INNER JOIN core.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1
         AND u.account_status <> 'deleted'
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return row === undefined ? null : SosProfileContactRowSchema.parse(row);
  }

  async insertSosAlert(
    input: {
      readonly triggeredByUserId: string;
      readonly matchId: string;
      readonly approximateCity: string;
      readonly approximateDistrict: string | null;
      readonly note: string | null;
    },
    executor: DbQueryable,
  ): Promise<SosAlertRow> {
    const result = await executor.query(
      `INSERT INTO moderation.sos_alerts (
        triggered_by_user_id, match_id, approximate_city, approximate_district, note, status
      )
      VALUES ($1, $2, $3, $4, $5, 'active')
      RETURNING
        id, triggered_by_user_id, match_id, approximate_city,
        approximate_district, note, status, created_at`,
      [
        input.triggeredByUserId,
        input.matchId,
        input.approximateCity,
        input.approximateDistrict,
        input.note,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to insert SOS alert.');
    }
    return SosAlertRowSchema.parse(row);
  }

  async recordUnmatchedAnalyticsEvent(
    input: {
      readonly hostCity: string;
      readonly hostUniversityId: string | null;
      readonly roundedDistanceKm: number | null;
    },
    executor: DbQueryable,
  ): Promise<void> {
    await executor.query(
      `INSERT INTO analytics.match_events (
        event_type, host_city, host_university_id,
        rounded_distance_km, time_to_match_seconds, shared_goal_count
      )
      VALUES ('match_unmatched', $1, $2, $3, NULL, 0)`,
      [input.hostCity, input.hostUniversityId, input.roundedDistanceKm],
    );
  }
}
