import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import type { DbQueryable, DbTransactionManager } from '../types.js';
import {
  MatchCandidateRowSchema,
  MatchRowSchema,
  type MatchCandidateRow,
  type MatchRow,
} from './matching.repository.js';

export const MessageRowSchema = z.object({
  id: z.string().uuid(),
  match_id: z.string().uuid(),
  sender_user_id: z.string().uuid(),
  message_type: z.enum(['text', 'location_share']),
  body: z.string().nullable(),
  shared_location_label: z.string().nullable(),
  location_consent_confirmed: z.boolean(),
  location_expires_at: z.coerce.date().nullable(),
  read_at: z.coerce.date().nullable(),
  created_at: z.coerce.date(),
});
export type MessageRow = z.infer<typeof MessageRowSchema>;

const MatchSecurityRowSchema = MatchRowSchema.extend({
  is_blocked_or_banned: z.boolean(),
});
export type MatchSecurityRow = z.infer<typeof MatchSecurityRowSchema>;

const MatchListSummaryRowSchema = z.object({
  match_id: z.string().uuid(),
  last_message_type: z.enum(['text', 'location_share']).nullable(),
  last_message_body: z.string().nullable(),
  last_message_location_label: z.string().nullable(),
  last_message_at: z.coerce.date().nullable(),
  unread_count: z.coerce.number().int().min(0),
});

export interface MatchListRowBundle {
  readonly match: MatchRow;
  readonly viewer: MatchCandidateRow;
  readonly peer: MatchCandidateRow;
  readonly lastMessagePreview: string | null;
  readonly lastMessageAt: Date | null;
  readonly unreadCount: number;
}

@Injectable()
export class ChatRepository {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  async findMatchWithSecurity(
    matchId: string,
    executor: DbQueryable = this.db,
  ): Promise<MatchSecurityRow | null> {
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
        ) AS is_blocked_or_banned
       FROM core.matches m
       WHERE m.id = $1
       LIMIT 1`,
      [matchId],
    );

    const row = result.rows[0];
    return row ? MatchSecurityRowSchema.parse(row) : null;
  }

  async findMessagesPage(
    matchId: string,
    limit: number,
    cursor?: string,
    executor: DbQueryable = this.db,
  ): Promise<{ readonly rows: readonly MessageRow[]; readonly hasMore: boolean }> {
    const fetchLimit = limit + 1;
    const params: unknown[] = [matchId, fetchLimit];
    const cursorClause = cursor ? 'AND created_at < $3' : '';
    if (cursor) {
      params.push(cursor);
    }

    const result = await executor.query(
      `SELECT
        id, match_id, sender_user_id, message_type, body,
        shared_location_label, location_consent_confirmed,
        location_expires_at, read_at, created_at
       FROM core.messages
       WHERE match_id = $1 ${cursorClause}
       ORDER BY created_at DESC
       LIMIT $2`,
      params,
    );

    const parsed = result.rows.map((r) => MessageRowSchema.parse(r));
    const hasMore = parsed.length > limit;
    const pageRows = (hasMore ? parsed.slice(0, limit) : parsed).reverse();
    return { rows: pageRows, hasMore };
  }

  async markMessagesRead(
    matchId: string,
    readerUserId: string,
    executor: DbQueryable = this.db,
  ): Promise<void> {
    await executor.query(
      `UPDATE core.messages
       SET read_at = now()
       WHERE match_id = $1
         AND sender_user_id <> $2
         AND read_at IS NULL`,
      [matchId, readerUserId],
    );
  }

  async insertMessage(
    input: {
      readonly matchId: string;
      readonly senderUserId: string;
      readonly messageType: 'text' | 'location_share';
      readonly body: string | null;
      readonly sharedLocationLabel: string | null;
      readonly locationConsentConfirmed: boolean;
      readonly locationExpiresAt: Date | null;
    },
    executor: DbQueryable = this.db,
  ): Promise<MessageRow> {
    const result = await executor.query(
      `INSERT INTO core.messages (
        match_id, sender_user_id, message_type, body,
        shared_location_label, location_consent_confirmed, location_expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING
        id, match_id, sender_user_id, message_type, body,
        shared_location_label, location_consent_confirmed,
        location_expires_at, read_at, created_at`,
      [
        input.matchId,
        input.senderUserId,
        input.messageType,
        input.body,
        input.sharedLocationLabel,
        input.locationConsentConfirmed,
        input.locationExpiresAt,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to insert chat message.');
    }
    return MessageRowSchema.parse(row);
  }

  async listMatchesForUser(
    userId: string,
    executor: DbQueryable = this.db,
  ): Promise<readonly MatchListRowBundle[]> {
    const matchesResult = await executor.query(
      `SELECT
        m.id, m.match_request_id, m.incoming_user_id, m.local_buddy_user_id,
        m.status, m.incoming_decision, m.incoming_decided_at,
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
       LIMIT 50`,
      [userId],
    );

    const matchRows = matchesResult.rows.map((r) => MatchRowSchema.parse(r));
    if (matchRows.length === 0) {
      return [];
    }

    const matchIds = matchRows.map((m) => m.id);
    const userIds = Array.from(
      new Set(
        matchRows.flatMap((m) => [m.incoming_user_id, m.local_buddy_user_id]),
      ),
    );

    const [profilesResult, summariesResult] = await Promise.all([
      executor.query(
        `SELECT
          u.id AS user_id, u.email, u.role, u.is_student_verified,
          p.first_name, p.last_name, p.name_display_mode, p.degree_level,
          p.home_university_id, p.home_university_name, p.home_city,
          p.host_university_id, p.host_university_name, p.host_city,
          p.approximate_district, p.goals, p.avatar_storage_key,
          p.is_available_for_matching
         FROM core.users u
         INNER JOIN core.user_profiles p ON p.user_id = u.id
         WHERE u.id = ANY($1::uuid[])`,
        [userIds],
      ),
      executor.query(
        `SELECT
          m.id AS match_id,
          lm.message_type AS last_message_type,
          lm.body AS last_message_body,
          lm.shared_location_label AS last_message_location_label,
          lm.created_at AS last_message_at,
          COALESCE(uc.unread_count, 0)::int AS unread_count
         FROM core.matches m
         LEFT JOIN LATERAL (
           SELECT message_type, body, shared_location_label, created_at
           FROM core.messages
           WHERE match_id = m.id
           ORDER BY created_at DESC
           LIMIT 1
         ) lm ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS unread_count
           FROM core.messages
           WHERE match_id = m.id
             AND sender_user_id <> $2
             AND read_at IS NULL
         ) uc ON TRUE
         WHERE m.id = ANY($1::uuid[])`,
        [matchIds, userId],
      ),
    ]);

    const profileMap = new Map<string, MatchCandidateRow>();
    for (const row of profilesResult.rows) {
      const parsed = MatchCandidateRowSchema.parse(row);
      profileMap.set(parsed.user_id, parsed);
    }

    const summaryMap = new Map<
      string,
      z.infer<typeof MatchListSummaryRowSchema>
    >();
    for (const row of summariesResult.rows) {
      const parsed = MatchListSummaryRowSchema.parse(row);
      summaryMap.set(parsed.match_id, parsed);
    }

    const bundles: MatchListRowBundle[] = [];
    for (const match of matchRows) {
      const peerId =
        match.incoming_user_id === userId
          ? match.local_buddy_user_id
          : match.incoming_user_id;
      const viewer = profileMap.get(userId);
      const peer = profileMap.get(peerId);
      if (!viewer || !peer) {
        continue;
      }
      const summary = summaryMap.get(match.id);
      let lastMessagePreview: string | null = null;
      if (summary?.last_message_type === 'location_share') {
        lastMessagePreview = summary.last_message_location_label ?? null;
      } else if (summary?.last_message_body) {
        lastMessagePreview = summary.last_message_body.slice(0, 160);
      }

      bundles.push({
        match,
        viewer,
        peer,
        lastMessagePreview,
        lastMessageAt: summary?.last_message_at ?? null,
        unreadCount: summary?.unread_count ?? 0,
      });
    }

    return bundles;
  }
}
