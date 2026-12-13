import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AdminAnalyticsOverviewResponseSchema,
  AdminAuditLogsResponseSchema,
  AdminBannedUsersResponseSchema,
  AdminBanUserResponseSchema,
  AdminFlagResponseSchema,
  AdminReportsListResponseSchema,
  AdminRevealSosContactsResponseSchema,
  AdminSessionResponseSchema,
  AdminSosAlertsListResponseSchema,
  AdminUnbanUserResponseSchema,
  AdminUpdateReportResponseSchema,
  AdminUpdateSosStatusResponseSchema,
  type AdminAnalyticsOverviewResponse,
  type AdminAuditLogsResponse,
  type AdminBannedUsersResponse,
  type AdminBanUserRequest,
  type AdminBanUserResponse,
  type AdminCreateFlagRequest,
  type AdminFlagResponse,
  type AdminLoginRequest,
  type AdminReportsListResponse,
  type AdminReportsQuery,
  type AdminReportStatus,
  type AdminRevealSosContactsResponse,
  type AdminSessionResponse,
  type AdminSosAlertsListResponse,
  type AdminSosCoordinates,
  type AdminUnbanUserResponse,
  type AdminUpdateReportRequest,
  type AdminUpdateReportResponse,
  type AdminUpdateSosStatusRequest,
  type AdminUpdateSosStatusResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import {
  AdminRepository,
  type DbAuditAction,
  type DbReportStatus,
} from '../../db/repositories/admin.repository.js';
import { AuthRepository } from '../../db/repositories/auth.repository.js';
import { PasswordService } from '../../security/password.js';
import { PhoneEncryptionService } from '../../security/phone-crypto.js';
import { TokenService } from '../../security/tokens.js';

const SOS_COORDS_RE = /Consented foreground GPS:\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/;

export function mapApiStatusToDbReportStatus(
  status: AdminReportStatus,
): DbReportStatus {
  switch (status) {
    case 'open':
      return 'open';
    case 'reviewing':
      return 'in_review';
    case 'resolved':
      return 'resolved_action_taken';
    case 'dismissed':
      return 'dismissed';
  }
}

export function mapDbStatusToApiReportStatus(
  status: DbReportStatus,
): AdminReportStatus {
  switch (status) {
    case 'open':
      return 'open';
    case 'in_review':
      return 'reviewing';
    case 'resolved_action_taken':
      return 'resolved';
    case 'dismissed':
      return 'dismissed';
  }
}

export function extractSosCoordinatesFromNote(
  note: string | null,
): AdminSosCoordinates | null {
  if (note === null) {
    return null;
  }
  const match = SOS_COORDS_RE.exec(note);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

function formatActorLabel(
  firstName: string | null,
  lastName: string | null,
  email: string | null,
  fallbackId: string,
): string {
  const full = `${firstName ?? ''} ${lastName ?? ''}`.trim();
  if (full.length > 0) {
    return email ? `${full} (${email})` : full;
  }
  return email ?? `User ${fallbackId.slice(0, 8)}`;
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(AdminRepository)
    private readonly adminRepo: AdminRepository,
    @Inject(PasswordService)
    private readonly passwordService: PasswordService,
    @Inject(TokenService)
    private readonly tokenService: TokenService,
    @Inject(PhoneEncryptionService)
    private readonly phoneCrypto: PhoneEncryptionService,
  ) {}

  async loginAdmin(input: AdminLoginRequest): Promise<{
    readonly session: AdminSessionResponse;
    readonly token: string;
    readonly expiresInSeconds: number;
  }> {
    const user = await this.authRepo.findUserByEmail(input.email);

    if (
      user === null ||
      user.account_status === 'deleted' ||
      user.password_hash === null ||
      user.email === null
    ) {
      await this.passwordService.verifyAgainstDummy(input.password);
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Invalid administrator credentials.',
      );
    }

    const validPassword = await this.passwordService.verifyPassword(
      user.password_hash,
      input.password,
    );
    if (!validPassword) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Invalid administrator credentials.',
      );
    }

    if (!user.is_admin) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Administrator privileges are required.',
      );
    }

    if (
      user.account_status === 'banned' ||
      user.account_status === 'suspended'
    ) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This administrator account is currently restricted.',
      );
    }

    const profile = await this.authRepo.findProfileByUserId(user.id);
    const signed = this.tokenService.signAdminAccessToken(user.id);
    const displayName = profile
      ? `${profile.first_name} ${profile.last_name}`.trim()
      : user.email;

    const session = AdminSessionResponseSchema.parse({
      authenticated: true,
      admin: {
        id: user.id,
        email: user.email,
        displayName,
      },
    });

    return {
      session,
      token: signed.accessToken,
      expiresInSeconds: signed.expiresInSeconds,
    };
  }

  async getAdminSession(adminId: string): Promise<AdminSessionResponse> {
    const user = await this.authRepo.findUserById(adminId);
    if (user === null || !user.is_admin || user.email === null) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Administrator privileges are required.',
      );
    }
    const profile = await this.authRepo.findProfileByUserId(user.id);
    const displayName = profile
      ? `${profile.first_name} ${profile.last_name}`.trim()
      : user.email;

    return AdminSessionResponseSchema.parse({
      authenticated: true,
      admin: {
        id: user.id,
        email: user.email,
        displayName,
      },
    });
  }

  async listReports(query: AdminReportsQuery): Promise<AdminReportsListResponse> {
    const offset = (query.page - 1) * query.limit;
    const { rows, total } = await this.adminRepo.listReports({
      ...(query.status !== undefined
        ? { status: mapApiStatusToDbReportStatus(query.status) }
        : {}),
      ...(query.category !== undefined ? { reason: query.category } : {}),
      limit: query.limit,
      offset,
    });

    const items = rows.map((row) => ({
      id: row.id,
      status: mapDbStatusToApiReportStatus(row.status),
      category: row.reason,
      details: row.details,
      matchId: row.match_id,
      reporterUserId: row.reporter_user_id,
      reporterLabel: formatActorLabel(
        row.reporter_first_name,
        row.reporter_last_name,
        row.reporter_email,
        row.reporter_user_id,
      ),
      reportedUserId: row.reported_user_id,
      reportedLabel: formatActorLabel(
        row.reported_first_name,
        row.reported_last_name,
        row.reported_email,
        row.reported_user_id,
      ),
      reportedUniversityName: row.reported_university_name,
      reportedAccountStatus: row.reported_account_status,
      reportedActiveFlagCount: row.reported_active_flag_count,
      reportedTotalReportCount: row.reported_total_report_count,
      resolutionNotes: row.resolution_notes,
      resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    }));

    return AdminReportsListResponseSchema.parse({
      items,
      total,
      page: query.page,
      limit: query.limit,
      hasMore: offset + items.length < total,
    });
  }

  async updateReport(
    adminId: string,
    reportId: string,
    input: AdminUpdateReportRequest,
  ): Promise<AdminUpdateReportResponse> {
    const dbStatus = mapApiStatusToDbReportStatus(input.status);
    const auditAction: DbAuditAction =
      dbStatus === 'resolved_action_taken'
        ? 'report_resolved'
        : dbStatus === 'dismissed'
          ? 'report_dismissed'
          : 'report_assigned';

    const outcome = await this.adminRepo.withTransaction(async (tx) => {
      const updated = await this.adminRepo.updateReportStatus(
        {
          reportId,
          adminId,
          dbStatus,
          resolutionNotes: input.notes ?? null,
        },
        tx,
      );

      if (updated === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Moderation report not found.',
        );
      }

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId: updated.reported_user_id,
          action: auditAction,
          entityType: 'report',
          entityId: updated.id,
          metadata: {
            status: input.status,
            has_notes: Boolean(input.notes),
          },
        },
        tx,
      );

      return { updated, auditLogId };
    });

    return AdminUpdateReportResponseSchema.parse({
      reportId: outcome.updated.id,
      status: mapDbStatusToApiReportStatus(outcome.updated.status),
      resolutionNotes: outcome.updated.resolution_notes,
      resolvedAt: outcome.updated.resolved_at
        ? outcome.updated.resolved_at.toISOString()
        : null,
      auditLogId: outcome.auditLogId,
    });
  }

  async flagUser(
    adminId: string,
    targetUserId: string,
    input: AdminCreateFlagRequest,
  ): Promise<AdminFlagResponse> {
    const target = await this.authRepo.findUserById(targetUserId);
    if (target === null || target.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Target user not found.',
      );
    }

    const outcome = await this.adminRepo.withTransaction(async (tx) => {
      const flag = await this.adminRepo.createOrEscalateFlag(
        {
          userId: targetUserId,
          adminId,
          flagType: input.flag_type,
          severity: input.severity,
          reason: input.reason,
        },
        tx,
      );

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId,
          action: 'flag_created',
          entityType: 'flag',
          entityId: flag.id,
          metadata: {
            flag_type: input.flag_type,
            severity: input.severity,
          },
        },
        tx,
      );

      return { flag, auditLogId };
    });

    return AdminFlagResponseSchema.parse({
      flagId: outcome.flag.id,
      userId: outcome.flag.user_id,
      flagType: input.flag_type,
      severity: outcome.flag.severity,
      status: outcome.flag.status,
      reason: outcome.flag.reason,
      auditLogId: outcome.auditLogId,
      createdAt: outcome.flag.created_at.toISOString(),
    });
  }

  async banUser(
    adminId: string,
    targetUserId: string,
    input: AdminBanUserRequest,
  ): Promise<AdminBanUserResponse> {
    if (targetUserId === adminId) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Administrators cannot ban their own account.',
      );
    }

    const target = await this.authRepo.findUserById(targetUserId);
    if (target === null || target.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Target user not found.',
      );
    }

    const expiresAt =
      input.ban_type === 'temporary' && input.expires_at
        ? new Date(input.expires_at)
        : null;

    if (expiresAt !== null && expiresAt.getTime() <= Date.now()) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Temporary ban expiration must be in the future.',
      );
    }

    const outcome = await this.adminRepo.withTransaction(async (tx) => {
      const enforcement = await this.adminRepo.insertBanAndEnforce(
        {
          userId: targetUserId,
          adminId,
          banType: input.ban_type,
          reason: input.reason,
          expiresAt,
          sourceReportId: input.source_report_id ?? null,
        },
        tx,
      );

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId,
          action: 'user_banned',
          entityType: 'ban',
          entityId: enforcement.ban.id,
          metadata: {
            ban_type: input.ban_type,
            expires_at: expiresAt ? expiresAt.toISOString() : null,
            revoked_tokens: enforcement.revokedTokensCount,
            cancelled_requests: enforcement.cancelledRequestsCount,
            blocked_matches: enforcement.blockedMatchesCount,
          },
        },
        tx,
      );

      return { ...enforcement, auditLogId };
    });

    return AdminBanUserResponseSchema.parse({
      banId: outcome.ban.id,
      userId: outcome.ban.user_id,
      banType: outcome.ban.ban_type,
      expiresAt: outcome.ban.expires_at
        ? outcome.ban.expires_at.toISOString()
        : null,
      revokedTokensCount: outcome.revokedTokensCount,
      cancelledRequestsCount: outcome.cancelledRequestsCount,
      blockedMatchesCount: outcome.blockedMatchesCount,
      auditLogId: outcome.auditLogId,
      createdAt: outcome.ban.created_at.toISOString(),
    });
  }

  async unbanUser(
    adminId: string,
    targetUserId: string,
  ): Promise<AdminUnbanUserResponse> {
    const outcome = await this.adminRepo.withTransaction(async (tx) => {
      const revoked = await this.adminRepo.revokeActiveBansForUser(
        targetUserId,
        adminId,
        tx,
      );

      if (revoked.revokedBansCount === 0) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'No active ban found for this user.',
        );
      }

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId,
          action: 'user_unbanned',
          entityType: revoked.primaryBanId ? 'ban' : 'user',
          entityId: revoked.primaryBanId ?? targetUserId,
          metadata: {
            revoked_bans_count: revoked.revokedBansCount,
          },
        },
        tx,
      );

      return { revokedBansCount: revoked.revokedBansCount, auditLogId };
    });

    return AdminUnbanUserResponseSchema.parse({
      unbanned: true,
      userId: targetUserId,
      revokedBansCount: outcome.revokedBansCount,
      auditLogId: outcome.auditLogId,
    });
  }

  async listBannedUsers(search?: string): Promise<AdminBannedUsersResponse> {
    const rows = await this.adminRepo.listActiveBans(search);
    const items = rows.map((row) => ({
      banId: row.ban_id,
      userId: row.user_id,
      userLabel: formatActorLabel(
        row.user_first_name,
        row.user_last_name,
        row.user_email,
        row.user_id,
      ),
      universityName: row.university_name,
      banType: row.ban_type,
      reason: row.reason,
      expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      bannedByLabel: formatActorLabel(
        row.admin_first_name,
        row.admin_last_name,
        row.admin_email,
        row.ban_id,
      ),
    }));

    return AdminBannedUsersResponseSchema.parse({
      items,
      total: items.length,
    });
  }

  async listAuditLogs(limit = 100): Promise<AdminAuditLogsResponse> {
    const rows = await this.adminRepo.listAuditLogs(limit);
    const items = rows.map((row) => ({
      id: row.id,
      actorAdminId: row.actor_admin_id,
      actorLabel: formatActorLabel(
        row.actor_first_name,
        row.actor_last_name,
        row.actor_email,
        row.actor_admin_id,
      ),
      targetUserId: row.target_user_id,
      action:
        row.action === 'emergency_phone_disclosed' &&
        row.metadata['event'] === 'sos_contacts_revealed'
          ? 'sos_contacts_revealed'
          : row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata,
      createdAt: row.created_at.toISOString(),
    }));

    return AdminAuditLogsResponseSchema.parse({
      items,
      total: items.length,
    });
  }

  /**
   * Lists SOS alerts without ever exposing decrypted emergency phone numbers.
   */
  async listSosAlerts(): Promise<AdminSosAlertsListResponse> {
    const rows = await this.adminRepo.listSosAlerts();
    const alerts = rows.map((row) => ({
      id: row.id,
      triggeredByUserId: row.triggered_by_user_id,
      studentLabel: formatActorLabel(
        row.student_first_name,
        row.student_last_name,
        row.student_email,
        row.triggered_by_user_id,
      ),
      universityName: row.university_name,
      matchId: row.match_id,
      approximateCity: row.approximate_city,
      approximateDistrict: row.approximate_district,
      note: row.note,
      coordinates: extractSosCoordinatesFromNote(row.note),
      status: row.status,
      acknowledgedAt: row.acknowledged_at
        ? row.acknowledged_at.toISOString()
        : null,
      resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
    }));

    const activeCount = alerts.filter(
      (alert) => alert.status === 'active' || alert.status === 'acknowledged',
    ).length;

    return AdminSosAlertsListResponseSchema.parse({ alerts, activeCount });
  }

  /**
   * Audited emergency contact disclosure for SOS escalation.
   * Writes an immutable row to `moderation.moderation_audit_logs` on every reveal.
   */
  async revealSosEmergencyContacts(
    adminId: string,
    alertId: string,
  ): Promise<AdminRevealSosContactsResponse> {
    const revealed = await this.adminRepo.withTransaction(async (tx) => {
      const source = await this.adminRepo.findSosAlertContactSource(
        alertId,
        tx,
      );
      if (source === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'SOS alert or student emergency profile not found.',
        );
      }

      const primaryEmergencyPhone = this.phoneCrypto.decryptPhone(
        source.home_phone_encrypted,
        source.user_id,
      );
      const secondaryEmergencyPhone =
        source.secondary_emergency_phone_encrypted !== null
          ? this.phoneCrypto.decryptPhone(
              source.secondary_emergency_phone_encrypted,
              source.user_id,
            )
          : null;

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId: source.user_id,
          action: 'emergency_phone_disclosed',
          entityType: 'sos_alert',
          entityId: alertId,
          metadata: {
            event: 'sos_contacts_revealed',
            alert_id: alertId,
          },
        },
        tx,
      );

      return {
        source,
        primaryEmergencyPhone,
        secondaryEmergencyPhone,
        auditLogId,
        revealedAt: new Date(),
      };
    });

    return AdminRevealSosContactsResponseSchema.parse({
      alertId: revealed.source.alert_id,
      userId: revealed.source.user_id,
      studentLabel: `${revealed.source.first_name} ${revealed.source.last_name}`.trim(),
      primaryEmergencyPhone: revealed.primaryEmergencyPhone,
      secondaryEmergencyPhone: revealed.secondaryEmergencyPhone,
      auditLogId: revealed.auditLogId,
      auditAction: 'sos_contacts_revealed',
      revealedAt: revealed.revealedAt.toISOString(),
    });
  }

  async updateSosAlertStatus(
    adminId: string,
    alertId: string,
    input: AdminUpdateSosStatusRequest,
  ): Promise<AdminUpdateSosStatusResponse> {
    const auditAction: DbAuditAction =
      input.status === 'acknowledged' ? 'sos_acknowledged' : 'sos_resolved';

    const outcome = await this.adminRepo.withTransaction(async (tx) => {
      const updated = await this.adminRepo.updateSosAlertStatus(
        {
          alertId,
          adminId,
          status: input.status,
          notes: input.notes ?? null,
        },
        tx,
      );

      if (updated === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'SOS alert not found.',
        );
      }

      const auditLogId = await this.adminRepo.insertAuditLog(
        {
          actorAdminId: adminId,
          targetUserId: updated.triggered_by_user_id,
          action: auditAction,
          entityType: 'sos_alert',
          entityId: updated.id,
          metadata: {
            status: input.status,
            has_notes: Boolean(input.notes),
          },
        },
        tx,
      );

      return { updated, auditLogId };
    });

    return AdminUpdateSosStatusResponseSchema.parse({
      alertId: outcome.updated.id,
      status: outcome.updated.status,
      note: outcome.updated.note,
      acknowledgedAt: outcome.updated.acknowledged_at
        ? outcome.updated.acknowledged_at.toISOString()
        : null,
      resolvedAt: outcome.updated.resolved_at
        ? outcome.updated.resolved_at.toISOString()
        : null,
      auditLogId: outcome.auditLogId,
    });
  }

  async getAnonymizedAnalyticsOverview(): Promise<AdminAnalyticsOverviewResponse> {
    const raw = await this.adminRepo.fetchAnonymizedAnalyticsOverview();

    let verifiedIncoming = 0;
    let verifiedLocalBuddy = 0;
    let totalInitiated = 0;
    let totalTerminalAttempts = 0;

    for (const row of raw.verificationBreakdown) {
      if (row.outcome === 'verified') {
        if (row.role === 'incoming') {
          verifiedIncoming += row.total;
        } else {
          verifiedLocalBuddy += row.total;
        }
        totalTerminalAttempts += row.total;
      } else if (row.outcome === 'initiated') {
        totalInitiated += row.total;
      } else {
        totalTerminalAttempts += row.total;
      }
    }

    const totalVerified = verifiedIncoming + verifiedLocalBuddy;
    const verificationDenominator =
      totalInitiated > 0 ? totalInitiated : totalTerminalAttempts;
    const verificationCompletionRate =
      verificationDenominator > 0
        ? Math.min(
            100,
            Math.round((totalVerified / verificationDenominator) * 1000) / 10,
          )
        : 0;

    const totalMatchRequests = raw.weeklyFunnel.reduce(
      (sum, row) => sum + row.requests,
      0,
    );
    const totalProposed = raw.weeklyFunnel.reduce(
      (sum, row) => sum + row.proposed,
      0,
    );
    const totalMutualMatches = raw.weeklyFunnel.reduce(
      (sum, row) => sum + row.mutual_matches,
      0,
    );

    const acceptanceDenominator =
      totalProposed > 0 ? totalProposed : totalMatchRequests;
    const matchAcceptanceRate =
      acceptanceDenominator > 0
        ? Math.min(
            100,
            Math.round((totalMutualMatches / acceptanceDenominator) * 1000) / 10,
          )
        : 0;

    const weeklyFunnel = raw.weeklyFunnel.map((row) => ({
      weekStart: row.week_start,
      requests: row.requests,
      proposed: row.proposed,
      mutualMatches: row.mutual_matches,
    }));

    const topHostCities = raw.topCities.map((row) => ({
      city: row.host_city,
      requests: row.requests,
      mutualMatches: row.mutual_matches,
      acceptanceRate:
        row.requests > 0
          ? Math.min(
              100,
              Math.round((row.mutual_matches / row.requests) * 1000) / 10,
            )
          : 0,
    }));

    return AdminAnalyticsOverviewResponseSchema.parse({
      verifiedStudents: {
        total: totalVerified,
        incoming: verifiedIncoming,
        localBuddy: verifiedLocalBuddy,
      },
      verificationCompletionRate,
      matchAcceptanceRate,
      totalMatchRequests,
      totalMutualMatches,
      weeklyFunnel,
      topHostCities,
      queueSummary: {
        openReports: raw.queueSummary.open_reports,
        inReviewReports: raw.queueSummary.in_review_reports,
        activeBans: raw.queueSummary.active_bans,
        activeSosAlerts: raw.queueSummary.active_sos_alerts,
      },
    });
  }
}
