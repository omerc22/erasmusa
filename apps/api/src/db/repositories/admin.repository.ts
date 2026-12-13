import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { UuidSchema } from '@erasmus/shared';
import { DB_MANAGER_TOKEN } from '../rds-pool.js';
import type { DbQueryable, DbTransactionManager } from '../types.js';

const PgTimestampSchema = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid timestamp.');

const CountRowSchema = z.object({
  total: z.coerce.number().int().min(0),
});

const MatchStatusTypeLabelsSchema = z.object({
  labels: z.array(z.string()),
});

export type DbReportStatus =
  | 'open'
  | 'in_review'
  | 'resolved_action_taken'
  | 'dismissed';

export type DbAuditAction =
  | 'report_assigned'
  | 'report_resolved'
  | 'report_dismissed'
  | 'flag_created'
  | 'flag_cleared'
  | 'user_banned'
  | 'user_unbanned'
  | 'sos_acknowledged'
  | 'sos_resolved'
  | 'emergency_phone_disclosed';

export type DbAuditEntityType = 'user' | 'report' | 'flag' | 'ban' | 'sos_alert';

export const AdminReportQueryRowSchema = z.object({
  id: UuidSchema,
  reporter_user_id: UuidSchema,
  reporter_email: z.string().nullable(),
  reporter_first_name: z.string().nullable(),
  reporter_last_name: z.string().nullable(),
  reported_user_id: UuidSchema,
  reported_email: z.string().nullable(),
  reported_first_name: z.string().nullable(),
  reported_last_name: z.string().nullable(),
  reported_university_name: z.string().nullable(),
  reported_account_status: z.enum([
    'pending_edu_verification',
    'onboarding',
    'active',
    'suspended',
    'banned',
    'deleted',
  ]),
  reported_active_flag_count: z.coerce.number().int().min(0),
  reported_total_report_count: z.coerce.number().int().min(0),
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
  resolution_notes: z.string().nullable(),
  resolved_at: PgTimestampSchema.nullable(),
  created_at: PgTimestampSchema,
  updated_at: PgTimestampSchema,
});
export type AdminReportQueryRow = z.infer<typeof AdminReportQueryRowSchema>;

export const AdminUpdatedReportRowSchema = z.object({
  id: UuidSchema,
  reported_user_id: UuidSchema,
  status: z.enum(['open', 'in_review', 'resolved_action_taken', 'dismissed']),
  resolution_notes: z.string().nullable(),
  resolved_at: PgTimestampSchema.nullable(),
  updated_at: PgTimestampSchema,
});
export type AdminUpdatedReportRow = z.infer<typeof AdminUpdatedReportRowSchema>;

export const AdminFlagRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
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
export type AdminFlagRow = z.infer<typeof AdminFlagRowSchema>;

export const AdminBanRowSchema = z.object({
  id: UuidSchema,
  user_id: UuidSchema,
  ban_type: z.enum(['temporary', 'permanent']),
  reason: z.string(),
  expires_at: PgTimestampSchema.nullable(),
  created_at: PgTimestampSchema,
});
export type AdminBanRow = z.infer<typeof AdminBanRowSchema>;

export const AdminBannedUserQueryRowSchema = z.object({
  ban_id: UuidSchema,
  user_id: UuidSchema,
  user_email: z.string().nullable(),
  user_first_name: z.string().nullable(),
  user_last_name: z.string().nullable(),
  university_name: z.string().nullable(),
  ban_type: z.enum(['temporary', 'permanent']),
  reason: z.string(),
  expires_at: PgTimestampSchema.nullable(),
  created_at: PgTimestampSchema,
  admin_email: z.string().nullable(),
  admin_first_name: z.string().nullable(),
  admin_last_name: z.string().nullable(),
});
export type AdminBannedUserQueryRow = z.infer<
  typeof AdminBannedUserQueryRowSchema
>;

export const AdminAuditLogRowSchema = z.object({
  id: UuidSchema,
  actor_admin_id: UuidSchema,
  actor_email: z.string().nullable(),
  actor_first_name: z.string().nullable(),
  actor_last_name: z.string().nullable(),
  target_user_id: UuidSchema.nullable(),
  action: z.string(),
  entity_type: z.enum(['user', 'report', 'flag', 'ban', 'sos_alert']),
  entity_id: UuidSchema,
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: PgTimestampSchema,
});
export type AdminAuditLogRow = z.infer<typeof AdminAuditLogRowSchema>;

export const AdminSosAlertQueryRowSchema = z.object({
  id: UuidSchema,
  triggered_by_user_id: UuidSchema,
  student_first_name: z.string().nullable(),
  student_last_name: z.string().nullable(),
  student_email: z.string().nullable(),
  university_name: z.string().nullable(),
  match_id: UuidSchema.nullable(),
  approximate_city: z.string(),
  approximate_district: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(['active', 'acknowledged', 'resolved', 'false_alarm']),
  acknowledged_at: PgTimestampSchema.nullable(),
  resolved_at: PgTimestampSchema.nullable(),
  created_at: PgTimestampSchema,
});
export type AdminSosAlertQueryRow = z.infer<typeof AdminSosAlertQueryRowSchema>;

export const AdminSosRevealSourceRowSchema = z.object({
  alert_id: UuidSchema,
  user_id: UuidSchema,
  first_name: z.string(),
  last_name: z.string(),
  home_phone_encrypted: z.string(),
  secondary_emergency_phone_encrypted: z.string().nullable(),
});
export type AdminSosRevealSourceRow = z.infer<
  typeof AdminSosRevealSourceRowSchema
>;

export const AdminUpdatedSosRowSchema = z.object({
  id: UuidSchema,
  triggered_by_user_id: UuidSchema,
  status: z.enum(['active', 'acknowledged', 'resolved', 'false_alarm']),
  note: z.string().nullable(),
  acknowledged_at: PgTimestampSchema.nullable(),
  resolved_at: PgTimestampSchema.nullable(),
});
export type AdminUpdatedSosRow = z.infer<typeof AdminUpdatedSosRowSchema>;

const VerificationRoleOutcomeRowSchema = z.object({
  role: z.enum(['incoming', 'local_buddy']),
  outcome: z.enum(['initiated', 'verified', 'failed', 'inconclusive', 'expired']),
  total: z.coerce.number().int().min(0),
});

const WeeklyFunnelRowSchema = z.object({
  week_start: z.union([z.date(), z.string()]).transform((v) =>
    v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10),
  ),
  requests: z.coerce.number().int().min(0),
  proposed: z.coerce.number().int().min(0),
  mutual_matches: z.coerce.number().int().min(0),
});

const CityFunnelRowSchema = z.object({
  host_city: z.string(),
  requests: z.coerce.number().int().min(0),
  mutual_matches: z.coerce.number().int().min(0),
});

const QueueSummaryRowSchema = z.object({
  open_reports: z.coerce.number().int().min(0),
  in_review_reports: z.coerce.number().int().min(0),
  active_bans: z.coerce.number().int().min(0),
  active_sos_alerts: z.coerce.number().int().min(0),
});

@Injectable()
export class AdminRepository {
  private supportsBlockedMatchStatusCache: boolean | null = null;

  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    return this.db.withTransaction(work);
  }

  async insertAuditLog(
    input: {
      readonly actorAdminId: string;
      readonly targetUserId: string | null;
      readonly action: DbAuditAction;
      readonly entityType: DbAuditEntityType;
      readonly entityId: string;
      readonly metadata?: Record<string, unknown>;
    },
    executor: DbQueryable,
  ): Promise<string> {
    const result = await executor.query(
      `INSERT INTO moderation.moderation_audit_logs (
        actor_admin_id, target_user_id, action, entity_type, entity_id, metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      RETURNING id`,
      [
        input.actorAdminId,
        input.targetUserId,
        input.action,
        input.entityType,
        input.entityId,
        JSON.stringify(input.metadata ?? {}),
      ],
    );

    const row = result.rows[0] as { id?: unknown } | undefined;
    return UuidSchema.parse(row?.id);
  }

  async listReports(
    filters: {
      readonly status?: DbReportStatus;
      readonly reason?: string;
      readonly limit: number;
      readonly offset: number;
    },
    executor: DbQueryable = this.db,
  ): Promise<{ readonly rows: readonly AdminReportQueryRow[]; readonly total: number }> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.status !== undefined) {
      params.push(filters.status);
      conditions.push(`r.status = $${params.length}`);
    }
    if (filters.reason !== undefined) {
      params.push(filters.reason);
      conditions.push(`r.reason = $${params.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await executor.query(
      `SELECT COUNT(*)::int AS total
       FROM moderation.user_reports r
       ${whereClause}`,
      params,
    );
    const total =
      countResult.rows[0] === undefined
        ? 0
        : CountRowSchema.parse(countResult.rows[0]).total;

    const listParams = [...params, filters.limit, filters.offset];
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const rowsResult = await executor.query(
      `SELECT
        r.id,
        r.reporter_user_id,
        ru.email AS reporter_email,
        rp.first_name AS reporter_first_name,
        rp.last_name AS reporter_last_name,
        r.reported_user_id,
        tu.email AS reported_email,
        tp.first_name AS reported_first_name,
        tp.last_name AS reported_last_name,
        tp.home_university_name AS reported_university_name,
        tu.account_status AS reported_account_status,
        (
          SELECT COUNT(*)::int FROM moderation.user_flags f
          WHERE f.user_id = r.reported_user_id AND f.status = 'active'
        ) AS reported_active_flag_count,
        (
          SELECT COUNT(*)::int FROM moderation.user_reports r2
          WHERE r2.reported_user_id = r.reported_user_id
        ) AS reported_total_report_count,
        r.match_id,
        r.reason,
        r.details,
        r.status,
        r.resolution_notes,
        r.resolved_at,
        r.created_at,
        r.updated_at
       FROM moderation.user_reports r
       INNER JOIN core.users ru ON ru.id = r.reporter_user_id
       LEFT JOIN core.user_profiles rp ON rp.user_id = ru.id
       INNER JOIN core.users tu ON tu.id = r.reported_user_id
       LEFT JOIN core.user_profiles tp ON tp.user_id = tu.id
       ${whereClause}
       ORDER BY
         CASE r.status
           WHEN 'open' THEN 0
           WHEN 'in_review' THEN 1
           ELSE 2
         END ASC,
         r.created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      listParams,
    );

    return {
      rows: rowsResult.rows.map((row) => AdminReportQueryRowSchema.parse(row)),
      total,
    };
  }

  async updateReportStatus(
    input: {
      readonly reportId: string;
      readonly adminId: string;
      readonly dbStatus: DbReportStatus;
      readonly resolutionNotes: string | null;
    },
    executor: DbQueryable,
  ): Promise<AdminUpdatedReportRow | null> {
    const isResolved =
      input.dbStatus === 'resolved_action_taken' ||
      input.dbStatus === 'dismissed';

    const result = await executor.query(
      `UPDATE moderation.user_reports
       SET
         status = $2,
         assigned_admin_id = $3,
         resolution_notes = COALESCE($4, resolution_notes),
         resolved_at = CASE WHEN $5::boolean THEN COALESCE(resolved_at, now()) ELSE NULL END,
         updated_at = now()
       WHERE id = $1
       RETURNING id, reported_user_id, status, resolution_notes, resolved_at, updated_at`,
      [
        input.reportId,
        input.dbStatus,
        input.adminId,
        input.resolutionNotes,
        isResolved,
      ],
    );

    const row = result.rows[0];
    return row === undefined ? null : AdminUpdatedReportRowSchema.parse(row);
  }

  async createOrEscalateFlag(
    input: {
      readonly userId: string;
      readonly adminId: string;
      readonly flagType: 'automated_abuse' | 'verification_review' | 'safety_watch';
      readonly severity: 'low' | 'medium' | 'high' | 'critical';
      readonly reason: string;
    },
    executor: DbQueryable,
  ): Promise<AdminFlagRow> {
    const result = await executor.query(
      `INSERT INTO moderation.user_flags (
        user_id, flagged_by_user_id, flag_type, severity, status, reason
      )
      VALUES ($1, $2, $3, $4, 'active', $5)
      RETURNING id, user_id, flag_type, severity, status, reason, created_at`,
      [
        input.userId,
        input.adminId,
        input.flagType,
        input.severity,
        input.reason,
      ],
    );

    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('Failed to insert moderation flag.');
    }
    return AdminFlagRowSchema.parse(row);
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

  async insertBanAndEnforce(
    input: {
      readonly userId: string;
      readonly adminId: string;
      readonly banType: 'temporary' | 'permanent';
      readonly reason: string;
      readonly expiresAt: Date | null;
      readonly sourceReportId: string | null;
    },
    executor: DbQueryable,
  ): Promise<{
    readonly ban: AdminBanRow;
    readonly revokedTokensCount: number;
    readonly cancelledRequestsCount: number;
    readonly blockedMatchesCount: number;
  }> {
    const banResult = await executor.query(
      `INSERT INTO moderation.user_bans (
        user_id, banned_by_admin_id, ban_type, reason, source_report_id, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, user_id, ban_type, reason, expires_at, created_at`,
      [
        input.userId,
        input.adminId,
        input.banType,
        input.reason,
        input.sourceReportId,
        input.expiresAt,
      ],
    );

    const banRow = banResult.rows[0];
    if (banRow === undefined) {
      throw new Error('Failed to create ban record.');
    }
    const ban = AdminBanRowSchema.parse(banRow);

    await executor.query(
      `UPDATE core.users
       SET account_status = 'banned', updated_at = now()
       WHERE id = $1 AND account_status <> 'deleted'`,
      [input.userId],
    );

    const tokensRes = await executor.query(
      `UPDATE core.refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [input.userId],
    );

    const requestsRes = await executor.query(
      `UPDATE core.match_requests
       SET status = 'cancelled', updated_at = now()
       WHERE incoming_user_id = $1 AND status = 'searching'`,
      [input.userId],
    );

    const useBlockedEnum = await this.supportsBlockedMatchStatus(executor);
    const matchTargetStatus: 'blocked' | 'unmatched' = useBlockedEnum
      ? 'blocked'
      : 'unmatched';

    const matchesRes = await executor.query(
      `UPDATE core.matches
       SET
         status = $3,
         ended_at = COALESCE(ended_at, now()),
         ended_by_user_id = COALESCE(ended_by_user_id, $2),
         updated_at = now()
       WHERE (incoming_user_id = $1 OR local_buddy_user_id = $1)
         AND status IN ('proposed', 'accepted_by_incoming', 'accepted_by_local', 'accepted_mutual')`,
      [input.userId, input.adminId, matchTargetStatus],
    );

    return {
      ban,
      revokedTokensCount: tokensRes.rowCount ?? 0,
      cancelledRequestsCount: requestsRes.rowCount ?? 0,
      blockedMatchesCount: matchesRes.rowCount ?? 0,
    };
  }

  async revokeActiveBansForUser(
    userId: string,
    adminId: string,
    executor: DbQueryable,
  ): Promise<{ readonly revokedBansCount: number; readonly primaryBanId: string | null }> {
    const result = await executor.query(
      `UPDATE moderation.user_bans
       SET revoked_at = now(), revoked_by_admin_id = $2
       WHERE user_id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [userId, adminId],
    );

    await executor.query(
      `UPDATE core.users
       SET account_status = 'active', updated_at = now()
       WHERE id = $1 AND account_status = 'banned'`,
      [userId],
    );

    const first = result.rows[0] as { id?: unknown } | undefined;
    return {
      revokedBansCount: result.rowCount ?? result.rows.length,
      primaryBanId: first?.id !== undefined ? UuidSchema.parse(first.id) : null,
    };
  }

  async listActiveBans(
    search?: string,
    executor: DbQueryable = this.db,
  ): Promise<readonly AdminBannedUserQueryRow[]> {
    const trimmed = search?.trim() ?? '';
    const params: unknown[] = [];
    const searchClause =
      trimmed.length > 0
        ? `AND (
            COALESCE(u.email, '') ILIKE $1
            OR COALESCE(p.first_name, '') ILIKE $1
            OR COALESCE(p.last_name, '') ILIKE $1
            OR b.reason ILIKE $1
          )`
        : '';
    if (trimmed.length > 0) {
      params.push(`%${trimmed}%`);
    }

    const result = await executor.query(
      `SELECT
        b.id AS ban_id,
        b.user_id,
        u.email AS user_email,
        p.first_name AS user_first_name,
        p.last_name AS user_last_name,
        p.home_university_name AS university_name,
        b.ban_type,
        b.reason,
        b.expires_at,
        b.created_at,
        au.email AS admin_email,
        ap.first_name AS admin_first_name,
        ap.last_name AS admin_last_name
       FROM moderation.user_bans b
       INNER JOIN core.users u ON u.id = b.user_id
       LEFT JOIN core.user_profiles p ON p.user_id = u.id
       INNER JOIN core.users au ON au.id = b.banned_by_admin_id
       LEFT JOIN core.user_profiles ap ON ap.user_id = au.id
       WHERE b.revoked_at IS NULL
         AND (b.expires_at IS NULL OR b.expires_at > now())
         ${searchClause}
       ORDER BY b.created_at DESC
       LIMIT 100`,
      params,
    );

    return result.rows.map((row) => AdminBannedUserQueryRowSchema.parse(row));
  }

  async listAuditLogs(
    limit = 100,
    executor: DbQueryable = this.db,
  ): Promise<readonly AdminAuditLogRow[]> {
    const result = await executor.query(
      `SELECT
        l.id,
        l.actor_admin_id,
        au.email AS actor_email,
        ap.first_name AS actor_first_name,
        ap.last_name AS actor_last_name,
        l.target_user_id,
        l.action,
        l.entity_type,
        l.entity_id,
        l.metadata,
        l.created_at
       FROM moderation.moderation_audit_logs l
       INNER JOIN core.users au ON au.id = l.actor_admin_id
       LEFT JOIN core.user_profiles ap ON ap.user_id = au.id
       ORDER BY l.created_at DESC
       LIMIT $1`,
      [limit],
    );

    return result.rows.map((row) => AdminAuditLogRowSchema.parse(row));
  }

  async listSosAlerts(
    executor: DbQueryable = this.db,
  ): Promise<readonly AdminSosAlertQueryRow[]> {
    const result = await executor.query(
      `SELECT
        s.id,
        s.triggered_by_user_id,
        p.first_name AS student_first_name,
        p.last_name AS student_last_name,
        u.email AS student_email,
        p.home_university_name AS university_name,
        s.match_id,
        s.approximate_city,
        s.approximate_district,
        s.note,
        s.status,
        s.acknowledged_at,
        s.resolved_at,
        s.created_at
       FROM moderation.sos_alerts s
       INNER JOIN core.users u ON u.id = s.triggered_by_user_id
       LEFT JOIN core.user_profiles p ON p.user_id = u.id
       ORDER BY
         CASE s.status
           WHEN 'active' THEN 0
           WHEN 'acknowledged' THEN 1
           ELSE 2
         END ASC,
         s.created_at DESC
       LIMIT 100`,
    );

    return result.rows.map((row) => AdminSosAlertQueryRowSchema.parse(row));
  }

  async findSosAlertContactSource(
    alertId: string,
    executor: DbQueryable,
  ): Promise<AdminSosRevealSourceRow | null> {
    const result = await executor.query(
      `SELECT
        s.id AS alert_id,
        p.user_id,
        p.first_name,
        p.last_name,
        p.home_phone_encrypted,
        p.secondary_emergency_phone_encrypted
       FROM moderation.sos_alerts s
       INNER JOIN core.user_profiles p ON p.user_id = s.triggered_by_user_id
       WHERE s.id = $1
       LIMIT 1`,
      [alertId],
    );

    const row = result.rows[0];
    return row === undefined ? null : AdminSosRevealSourceRowSchema.parse(row);
  }

  async updateSosAlertStatus(
    input: {
      readonly alertId: string;
      readonly adminId: string;
      readonly status: 'acknowledged' | 'resolved' | 'false_alarm';
      readonly notes: string | null;
    },
    executor: DbQueryable,
  ): Promise<AdminUpdatedSosRow | null> {
    const isResolved =
      input.status === 'resolved' || input.status === 'false_alarm';

    const result = await executor.query(
      `UPDATE moderation.sos_alerts
       SET
         status = $2,
         acknowledged_by_admin_id = COALESCE(acknowledged_by_admin_id, $3),
         acknowledged_at = COALESCE(acknowledged_at, now()),
         resolved_by_admin_id = CASE WHEN $5::boolean THEN $3 ELSE resolved_by_admin_id END,
         resolved_at = CASE WHEN $5::boolean THEN COALESCE(resolved_at, now()) ELSE resolved_at END,
         note = CASE
           WHEN $4::text IS NULL THEN note
           WHEN note IS NULL OR btrim(note) = '' THEN $4
           ELSE left(note || ' | Admin note: ' || $4, 1000)
         END
       WHERE id = $1
       RETURNING id, triggered_by_user_id, status, note, acknowledged_at, resolved_at`,
      [input.alertId, input.status, input.adminId, input.notes, isResolved],
    );

    const row = result.rows[0];
    return row === undefined ? null : AdminUpdatedSosRowSchema.parse(row);
  }

  /**
   * Queries ONLY `analytics.*` tables and views — ZERO raw PII.
   */
  async fetchAnonymizedAnalyticsOverview(
    executor: DbQueryable = this.db,
  ): Promise<{
    readonly verificationBreakdown: readonly z.infer<
      typeof VerificationRoleOutcomeRowSchema
    >[];
    readonly weeklyFunnel: readonly z.infer<typeof WeeklyFunnelRowSchema>[];
    readonly topCities: readonly z.infer<typeof CityFunnelRowSchema>[];
    readonly queueSummary: z.infer<typeof QueueSummaryRowSchema>;
  }> {
    const [verifRes, weeklyRes, cityRes, queueRes] = await Promise.all([
      executor.query(
        `SELECT role, outcome, COUNT(*)::int AS total
         FROM analytics.verification_metrics
         GROUP BY role, outcome`,
      ),
      executor.query(
        `SELECT
          date_trunc('week', occurred_at)::date AS week_start,
          COUNT(*) FILTER (WHERE event_type = 'request_created')::int AS requests,
          COUNT(*) FILTER (WHERE event_type = 'match_proposed')::int AS proposed,
          COUNT(*) FILTER (WHERE event_type = 'match_accepted_mutual')::int AS mutual_matches
         FROM analytics.match_events
         WHERE occurred_at >= now() - INTERVAL '8 weeks'
         GROUP BY date_trunc('week', occurred_at)::date
         ORDER BY week_start ASC`,
      ),
      executor.query(
        `SELECT
          host_city,
          COUNT(*) FILTER (WHERE event_type = 'request_created')::int AS requests,
          COUNT(*) FILTER (WHERE event_type = 'match_accepted_mutual')::int AS mutual_matches
         FROM analytics.match_events
         GROUP BY host_city
         ORDER BY requests DESC, mutual_matches DESC
         LIMIT 10`,
      ),
      executor.query(
        `SELECT open_reports, in_review_reports, active_bans, active_sos_alerts
         FROM analytics.v_moderation_queue_summary`,
      ),
    ]);

    const queueRow = queueRes.rows[0];

    return {
      verificationBreakdown: verifRes.rows.map((r) =>
        VerificationRoleOutcomeRowSchema.parse(r),
      ),
      weeklyFunnel: weeklyRes.rows.map((r) => WeeklyFunnelRowSchema.parse(r)),
      topCities: cityRes.rows.map((r) => CityFunnelRowSchema.parse(r)),
      queueSummary:
        queueRow === undefined
          ? {
              open_reports: 0,
              in_review_reports: 0,
              active_bans: 0,
              active_sos_alerts: 0,
            }
          : QueueSummaryRowSchema.parse(queueRow),
    };
  }
}
