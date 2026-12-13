import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  NameDisplayModeSchema,
  UserRoleSchema,
  UuidSchema,
} from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import type { DbQueryable, DbTransactionManager } from '../types.js';
import { MatchRowSchema } from './matching.repository.js';

const PgTimestampSchema = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp.');

export const BuddyRatingRowSchema = z.object({
  id: UuidSchema,
  match_id: UuidSchema,
  rater_user_id: UuidSchema,
  rated_buddy_user_id: UuidSchema,
  score: z.coerce.number().int().min(1).max(5),
  comment: z.string().nullable(),
  created_at: PgTimestampSchema,
});
export type BuddyRatingRow = z.infer<typeof BuddyRatingRowSchema>;

export const MatchRatingEligibilityRowSchema = MatchRowSchema.extend({
  is_blocked_or_banned: z.boolean(),
  has_moderation_report: z.boolean(),
});
export type MatchRatingEligibilityRow = z.infer<
  typeof MatchRatingEligibilityRowSchema
>;

export const MatchHistoryQueryRowSchema = z.object({
  match_id: UuidSchema,
  match_status: z.enum([
    'proposed',
    'accepted_by_incoming',
    'accepted_by_local',
    'accepted_mutual',
    'declined',
    'expired',
    'unmatched',
    'blocked',
  ]),
  matched_at: PgTimestampSchema.nullable(),
  ended_at: PgTimestampSchema.nullable(),
  match_created_at: PgTimestampSchema,
  peer_user_id: UuidSchema,
  peer_role: UserRoleSchema,
  peer_first_name: z.string(),
  peer_last_name: z.string(),
  peer_name_display_mode: NameDisplayModeSchema,
  peer_home_university_name: z.string(),
  peer_home_city: z.string(),
  peer_host_city: z.string().nullable(),
  peer_avatar_storage_key: z.string().nullable(),
  has_moderation_restriction: z.boolean(),
  rating_id: UuidSchema.nullable(),
  rating_rater_user_id: UuidSchema.nullable(),
  rating_rated_user_id: UuidSchema.nullable(),
  rating_score: z.coerce.number().int().min(1).max(5).nullable(),
  rating_comment: z.string().nullable(),
  rating_created_at: PgTimestampSchema.nullable(),
});
export type MatchHistoryQueryRow = z.infer<typeof MatchHistoryQueryRowSchema>;

export const ProfileStatsRowSchema = z.object({
  students_helped_count: z.coerce.number().int().min(0),
  completed_matches_count: z.coerce.number().int().min(0),
  ratings_count: z.coerce.number().int().min(0),
  average_rating: z
    .union([z.number(), z.string(), z.null()])
    .transform((value) => {
      if (value === null) {
        return null;
      }
      const num = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(num) ? Math.round(num * 10) / 10 : null;
    }),
});
export type ProfileStatsRow = z.infer<typeof ProfileStatsRowSchema>;

@Injectable()
export class RatingsRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async findMatchWithModerationContext(
    matchId: string,
    forUpdate = false,
    executor: DbQueryable = this.db,
  ): Promise<MatchRatingEligibilityRow | null> {
    const lockClause = forUpdate ? 'FOR UPDATE OF m' : '';
    const result = await executor.query(
      `SELECT
        m.id, m.match_request_id, m.incoming_user_id, m.local_buddy_user_id,
        m.status, m.incoming_decision, m.incoming_decided_at,
        m.local_buddy_decision, m.local_buddy_decided_at,
        m.rounded_distance_km, m.matched_at, m.ended_at, m.ended_by_user_id,
        m.proposal_expires_at, m.created_at, m.updated_at,
        (
          EXISTS (
            SELECT 1 FROM moderation.user_bans ub
            WHERE ub.user_id IN (m.incoming_user_id, m.local_buddy_user_id)
              AND ub.revoked_at IS NULL
              AND (ub.expires_at IS NULL OR ub.expires_at > now())
          )
          OR EXISTS (
            SELECT 1 FROM moderation.user_flags uf
            WHERE uf.flag_type = 'user_block'
              AND uf.status = 'active'
              AND (
                (uf.flagged_by_user_id = m.incoming_user_id AND uf.user_id = m.local_buddy_user_id)
                OR (uf.flagged_by_user_id = m.local_buddy_user_id AND uf.user_id = m.incoming_user_id)
              )
          )
        ) AS is_blocked_or_banned,
        EXISTS (
          SELECT 1 FROM moderation.user_reports ur
          WHERE ur.status IN ('open', 'in_review', 'resolved_action_taken')
            AND (
              (ur.reporter_user_id = m.incoming_user_id AND ur.reported_user_id = m.local_buddy_user_id)
              OR (ur.reporter_user_id = m.local_buddy_user_id AND ur.reported_user_id = m.incoming_user_id)
            )
        ) AS has_moderation_report
       FROM core.matches m
       WHERE m.id = $1
       ${lockClause}`,
      [matchId],
    );

    const row = result.rows[0];
    return row === undefined ? null : MatchRatingEligibilityRowSchema.parse(row);
  }

  async findRatingByMatchId(
    matchId: string,
    executor: DbQueryable = this.db,
  ): Promise<BuddyRatingRow | null> {
    const result = await executor.query(
      `SELECT
        id, match_id, rater_user_id, rated_buddy_user_id,
        score, comment, created_at
       FROM core.buddy_ratings
       WHERE match_id = $1
       LIMIT 1`,
      [matchId],
    );

    const row = result.rows[0];
    return row === undefined ? null : BuddyRatingRowSchema.parse(row);
  }

  async insertBuddyRating(
    input: {
      readonly matchId: string;
      readonly raterUserId: string;
      readonly ratedBuddyUserId: string;
      readonly score: number;
      readonly comment: string | null;
    },
    executor: DbQueryable,
  ): Promise<BuddyRatingRow> {
    const result = await executor.query(
      `INSERT INTO core.buddy_ratings (
        match_id, rater_user_id, rated_buddy_user_id, score, comment
      )
      VALUES ($1, $2, $3, $4, $5)
      RETURNING
        id, match_id, rater_user_id, rated_buddy_user_id,
        score, comment, created_at`,
      [
        input.matchId,
        input.raterUserId,
        input.ratedBuddyUserId,
        input.score,
        input.comment,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to insert buddy rating.');
    }
    return BuddyRatingRowSchema.parse(row);
  }

  /**
   * Lists accepted and completed matches for `userId`, excluding blocked pairs
   * and flagging reported/banned peers so raw review data is never exposed.
   */
  async listHistoryMatchesForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<readonly MatchHistoryQueryRow[]> {
    const result = await executor.query(
      `SELECT
        m.id AS match_id,
        m.status AS match_status,
        m.matched_at,
        m.ended_at,
        m.created_at AS match_created_at,
        peer_u.id AS peer_user_id,
        peer_u.role AS peer_role,
        peer_p.first_name AS peer_first_name,
        peer_p.last_name AS peer_last_name,
        peer_p.name_display_mode AS peer_name_display_mode,
        peer_p.home_university_name AS peer_home_university_name,
        peer_p.home_city AS peer_home_city,
        peer_p.host_city AS peer_host_city,
        peer_p.avatar_storage_key AS peer_avatar_storage_key,
        (
          EXISTS (
            SELECT 1 FROM moderation.user_bans ub
            WHERE ub.user_id = peer_u.id
              AND ub.revoked_at IS NULL
              AND (ub.expires_at IS NULL OR ub.expires_at > now())
          )
          OR EXISTS (
            SELECT 1 FROM moderation.user_reports ur
            WHERE ur.status IN ('open', 'in_review', 'resolved_action_taken')
              AND (
                (ur.reporter_user_id = $1 AND ur.reported_user_id = peer_u.id)
                OR (ur.reporter_user_id = peer_u.id AND ur.reported_user_id = $1)
                OR ur.reported_user_id = peer_u.id
              )
          )
        ) AS has_moderation_restriction,
        br.id AS rating_id,
        br.rater_user_id AS rating_rater_user_id,
        br.rated_buddy_user_id AS rating_rated_user_id,
        br.score AS rating_score,
        br.comment AS rating_comment,
        br.created_at AS rating_created_at
       FROM core.matches m
       INNER JOIN core.users peer_u
         ON peer_u.id = CASE
           WHEN m.incoming_user_id = $1 THEN m.local_buddy_user_id
           ELSE m.incoming_user_id
         END
       INNER JOIN core.user_profiles peer_p
         ON peer_p.user_id = peer_u.id
       LEFT JOIN core.buddy_ratings br
         ON br.match_id = m.id
       WHERE (m.incoming_user_id = $1 OR m.local_buddy_user_id = $1)
         AND peer_u.account_status <> 'deleted'
         AND (
           m.status = 'accepted_mutual'
           OR (m.status = 'unmatched' AND m.matched_at IS NOT NULL)
         )
         AND NOT EXISTS (
           SELECT 1 FROM moderation.user_flags uf
           WHERE uf.flag_type = 'user_block'
             AND uf.status = 'active'
             AND (
               (uf.flagged_by_user_id = m.incoming_user_id AND uf.user_id = m.local_buddy_user_id)
               OR (uf.flagged_by_user_id = m.local_buddy_user_id AND uf.user_id = m.incoming_user_id)
             )
         )
       ORDER BY COALESCE(m.ended_at, m.matched_at, m.created_at) DESC
       LIMIT 100`,
      [userId],
    );

    return result.rows.map((row) => MatchHistoryQueryRowSchema.parse(row));
  }

  /**
   * Computes server-side students helped count and average rating for `userId`,
   * excluding blocked, banned, or reported users' ratings.
   */
  async computeProfileStats(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<ProfileStatsRow> {
    const result = await executor.query(
      `SELECT
        (
          SELECT COUNT(*)::int
          FROM core.matches m
          WHERE (m.incoming_user_id = $1 OR m.local_buddy_user_id = $1)
            AND (
              m.status = 'accepted_mutual'
              OR (m.status = 'unmatched' AND m.matched_at IS NOT NULL)
            )
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_flags uf
              WHERE uf.flag_type = 'user_block'
                AND uf.status = 'active'
                AND (
                  (uf.flagged_by_user_id = m.incoming_user_id AND uf.user_id = m.local_buddy_user_id)
                  OR (uf.flagged_by_user_id = m.local_buddy_user_id AND uf.user_id = m.incoming_user_id)
                )
            )
        ) AS students_helped_count,
        (
          SELECT COUNT(*)::int
          FROM core.matches m
          WHERE (m.incoming_user_id = $1 OR m.local_buddy_user_id = $1)
            AND m.status = 'unmatched'
            AND m.matched_at IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_flags uf
              WHERE uf.flag_type = 'user_block'
                AND uf.status = 'active'
                AND (
                  (uf.flagged_by_user_id = m.incoming_user_id AND uf.user_id = m.local_buddy_user_id)
                  OR (uf.flagged_by_user_id = m.local_buddy_user_id AND uf.user_id = m.incoming_user_id)
                )
            )
        ) AS completed_matches_count,
        (
          SELECT COUNT(*)::int
          FROM core.buddy_ratings br
          WHERE br.rated_buddy_user_id = $1
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_flags uf
              WHERE uf.flag_type = 'user_block'
                AND uf.status = 'active'
                AND (
                  (uf.flagged_by_user_id = $1 AND uf.user_id = br.rater_user_id)
                  OR (uf.flagged_by_user_id = br.rater_user_id AND uf.user_id = $1)
                )
            )
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_bans ub
              WHERE ub.user_id = br.rater_user_id
                AND ub.revoked_at IS NULL
                AND (ub.expires_at IS NULL OR ub.expires_at > now())
            )
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_reports ur
              WHERE ur.status IN ('open', 'in_review', 'resolved_action_taken')
                AND (
                  (ur.reporter_user_id = $1 AND ur.reported_user_id = br.rater_user_id)
                  OR (ur.reporter_user_id = br.rater_user_id AND ur.reported_user_id = $1)
                  OR ur.reported_user_id = br.rater_user_id
                )
            )
        ) AS ratings_count,
        (
          SELECT ROUND(AVG(br.score)::numeric, 1)
          FROM core.buddy_ratings br
          WHERE br.rated_buddy_user_id = $1
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_flags uf
              WHERE uf.flag_type = 'user_block'
                AND uf.status = 'active'
                AND (
                  (uf.flagged_by_user_id = $1 AND uf.user_id = br.rater_user_id)
                  OR (uf.flagged_by_user_id = br.rater_user_id AND uf.user_id = $1)
                )
            )
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_bans ub
              WHERE ub.user_id = br.rater_user_id
                AND ub.revoked_at IS NULL
                AND (ub.expires_at IS NULL OR ub.expires_at > now())
            )
            AND NOT EXISTS (
              SELECT 1 FROM moderation.user_reports ur
              WHERE ur.status IN ('open', 'in_review', 'resolved_action_taken')
                AND (
                  (ur.reporter_user_id = $1 AND ur.reported_user_id = br.rater_user_id)
                  OR (ur.reporter_user_id = br.rater_user_id AND ur.reported_user_id = $1)
                  OR ur.reported_user_id = br.rater_user_id
                )
            )
        ) AS average_rating`,
      [userId],
    );

    const row = result.rows[0];
    if (row === undefined) {
      return {
        students_helped_count: 0,
        completed_matches_count: 0,
        ratings_count: 0,
        average_rating: null,
      };
    }
    return ProfileStatsRowSchema.parse(row);
  }
}
