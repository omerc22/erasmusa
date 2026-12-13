import { z } from 'zod';
import { EmailSchema, IsoDateTimeSchema, UuidSchema } from './primitives.js';

/**
 * Admin JWT claims — strictly isolated from student tokens (`scope: 'admin'`).
 */
export const AdminAccessTokenPayloadSchema = z.object({
  sub: UuidSchema,
  scope: z.literal('admin'),
  jti: UuidSchema,
  iat: z.number().int(),
  exp: z.number().int(),
  iss: z.string().min(1),
  aud: z.string().min(1),
});
export type AdminAccessTokenPayload = z.infer<
  typeof AdminAccessTokenPayloadSchema
>;

export const AdminLoginRequestSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1, 'Password is required.').max(128),
});
export type AdminLoginRequest = z.infer<typeof AdminLoginRequestSchema>;

export const AdminPrincipalProfileSchema = z.strictObject({
  id: UuidSchema,
  email: EmailSchema,
  displayName: z.string().min(1).max(160),
});
export type AdminPrincipalProfile = z.infer<typeof AdminPrincipalProfileSchema>;

export const AdminSessionResponseSchema = z.strictObject({
  authenticated: z.literal(true),
  admin: AdminPrincipalProfileSchema,
});
export type AdminSessionResponse = z.infer<typeof AdminSessionResponseSchema>;

export const AdminLogoutResponseSchema = z.strictObject({
  loggedOut: z.literal(true),
});
export type AdminLogoutResponse = z.infer<typeof AdminLogoutResponseSchema>;

/**
 * Moderation Reports (`moderation.user_reports`)
 */
export const AdminReportStatusSchema = z.enum([
  'open',
  'reviewing',
  'resolved',
  'dismissed',
]);
export type AdminReportStatus = z.infer<typeof AdminReportStatusSchema>;

export const AdminReportCategorySchema = z.enum([
  'harassment',
  'spam',
  'inappropriate_content',
  'impersonation',
  'safety_threat',
  'underage',
  'other',
]);
export type AdminReportCategory = z.infer<typeof AdminReportCategorySchema>;

export const AdminReportsQuerySchema = z.strictObject({
  status: AdminReportStatusSchema.optional(),
  category: AdminReportCategorySchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminReportItemSchema = z.strictObject({
  id: UuidSchema,
  status: AdminReportStatusSchema,
  category: AdminReportCategorySchema,
  details: z.string().nullable(),
  matchId: UuidSchema.nullable(),
  reporterUserId: UuidSchema,
  reporterLabel: z.string().min(1).max(160),
  reportedUserId: UuidSchema,
  reportedLabel: z.string().min(1).max(160),
  reportedUniversityName: z.string().max(160).nullable(),
  reportedAccountStatus: z.enum([
    'pending_edu_verification',
    'onboarding',
    'active',
    'suspended',
    'banned',
    'deleted',
  ]),
  reportedActiveFlagCount: z.number().int().min(0),
  reportedTotalReportCount: z.number().int().min(0),
  resolutionNotes: z.string().nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type AdminReportItem = z.infer<typeof AdminReportItemSchema>;

export const AdminReportsListResponseSchema = z.strictObject({
  items: z.array(AdminReportItemSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});
export type AdminReportsListResponse = z.infer<
  typeof AdminReportsListResponseSchema
>;

export const AdminUpdateReportRequestSchema = z.strictObject({
  status: AdminReportStatusSchema,
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});
export type AdminUpdateReportInput = z.input<
  typeof AdminUpdateReportRequestSchema
>;
export type AdminUpdateReportRequest = z.infer<
  typeof AdminUpdateReportRequestSchema
>;

export const AdminUpdateReportResponseSchema = z.strictObject({
  reportId: UuidSchema,
  status: AdminReportStatusSchema,
  resolutionNotes: z.string().nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
  auditLogId: UuidSchema,
});
export type AdminUpdateReportResponse = z.infer<
  typeof AdminUpdateReportResponseSchema
>;

/**
 * Moderation User Flags (`moderation.user_flags`)
 */
export const AdminFlagTypeSchema = z.enum([
  'automated_abuse',
  'verification_review',
  'safety_watch',
]);
export type AdminFlagType = z.infer<typeof AdminFlagTypeSchema>;

export const AdminFlagSeveritySchema = z.enum([
  'low',
  'medium',
  'high',
  'critical',
]);
export type AdminFlagSeverity = z.infer<typeof AdminFlagSeveritySchema>;

export const AdminCreateFlagRequestSchema = z.strictObject({
  flag_type: AdminFlagTypeSchema.default('safety_watch'),
  severity: AdminFlagSeveritySchema.default('high'),
  reason: z.string().trim().min(3).max(1000),
});
export type AdminCreateFlagInput = z.input<typeof AdminCreateFlagRequestSchema>;
export type AdminCreateFlagRequest = z.infer<
  typeof AdminCreateFlagRequestSchema
>;

export const AdminFlagResponseSchema = z.strictObject({
  flagId: UuidSchema,
  userId: UuidSchema,
  flagType: AdminFlagTypeSchema,
  severity: AdminFlagSeveritySchema,
  status: z.enum(['active', 'cleared']),
  reason: z.string(),
  auditLogId: UuidSchema,
  createdAt: IsoDateTimeSchema,
});
export type AdminFlagResponse = z.infer<typeof AdminFlagResponseSchema>;

/**
 * Moderation User Bans (`moderation.user_bans`)
 */
export const AdminBanTypeSchema = z.enum(['temporary', 'permanent']);
export type AdminBanType = z.infer<typeof AdminBanTypeSchema>;

export const AdminBanUserRequestSchema = z
  .strictObject({
    ban_type: AdminBanTypeSchema.default('permanent'),
    reason: z.string().trim().min(3).max(1000),
    expires_at: IsoDateTimeSchema.nullable().optional(),
    source_report_id: UuidSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      (data.ban_type === 'temporary' &&
        data.expires_at !== undefined &&
        data.expires_at !== null) ||
      (data.ban_type === 'permanent' &&
        (data.expires_at === undefined || data.expires_at === null)),
    {
      message:
        'Temporary bans require expires_at; permanent bans must omit expires_at.',
      path: ['expires_at'],
    },
  );
export type AdminBanUserInput = z.input<typeof AdminBanUserRequestSchema>;
export type AdminBanUserRequest = z.infer<typeof AdminBanUserRequestSchema>;

export const AdminBanUserResponseSchema = z.strictObject({
  banId: UuidSchema,
  userId: UuidSchema,
  banType: AdminBanTypeSchema,
  expiresAt: IsoDateTimeSchema.nullable(),
  revokedTokensCount: z.number().int().min(0),
  cancelledRequestsCount: z.number().int().min(0),
  blockedMatchesCount: z.number().int().min(0),
  auditLogId: UuidSchema,
  createdAt: IsoDateTimeSchema,
});
export type AdminBanUserResponse = z.infer<typeof AdminBanUserResponseSchema>;

export const AdminUnbanUserResponseSchema = z.strictObject({
  unbanned: z.literal(true),
  userId: UuidSchema,
  revokedBansCount: z.number().int().min(0),
  auditLogId: UuidSchema,
});
export type AdminUnbanUserResponse = z.infer<
  typeof AdminUnbanUserResponseSchema
>;

export const AdminBannedUserItemSchema = z.strictObject({
  banId: UuidSchema,
  userId: UuidSchema,
  userLabel: z.string().min(1).max(160),
  universityName: z.string().max(160).nullable(),
  banType: AdminBanTypeSchema,
  reason: z.string(),
  expiresAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  bannedByLabel: z.string().min(1).max(160),
});
export type AdminBannedUserItem = z.infer<typeof AdminBannedUserItemSchema>;

export const AdminBannedUsersResponseSchema = z.strictObject({
  items: z.array(AdminBannedUserItemSchema),
  total: z.number().int().min(0),
});
export type AdminBannedUsersResponse = z.infer<
  typeof AdminBannedUsersResponseSchema
>;

/**
 * Moderation Audit Logs (`moderation.moderation_audit_logs`)
 */
export const AdminAuditLogItemSchema = z.strictObject({
  id: UuidSchema,
  actorAdminId: UuidSchema,
  actorLabel: z.string().min(1).max(160),
  targetUserId: UuidSchema.nullable(),
  action: z.string().min(1).max(64),
  entityType: z.enum(['user', 'report', 'flag', 'ban', 'sos_alert']),
  entityId: UuidSchema,
  metadata: z.record(z.string(), z.unknown()),
  createdAt: IsoDateTimeSchema,
});
export type AdminAuditLogItem = z.infer<typeof AdminAuditLogItemSchema>;

export const AdminAuditLogsResponseSchema = z.strictObject({
  items: z.array(AdminAuditLogItemSchema),
  total: z.number().int().min(0),
});
export type AdminAuditLogsResponse = z.infer<
  typeof AdminAuditLogsResponseSchema
>;

/**
 * Phase 11: SOS Emergency Response (`moderation.sos_alerts`)
 * List endpoint NEVER exposes decrypted phone numbers.
 */
export const AdminSosStatusSchema = z.enum([
  'active',
  'acknowledged',
  'resolved',
  'false_alarm',
]);
export type AdminSosStatus = z.infer<typeof AdminSosStatusSchema>;

export const AdminSosCoordinatesSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type AdminSosCoordinates = z.infer<typeof AdminSosCoordinatesSchema>;

export const AdminSosAlertItemSchema = z.strictObject({
  id: UuidSchema,
  triggeredByUserId: UuidSchema,
  studentLabel: z.string().min(1).max(160),
  universityName: z.string().max(160).nullable(),
  matchId: UuidSchema.nullable(),
  approximateCity: z.string().min(1).max(120),
  approximateDistrict: z.string().max(160).nullable(),
  note: z.string().nullable(),
  coordinates: AdminSosCoordinatesSchema.nullable(),
  status: AdminSosStatusSchema,
  acknowledgedAt: IsoDateTimeSchema.nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AdminSosAlertItem = z.infer<typeof AdminSosAlertItemSchema>;

export const AdminSosAlertsListResponseSchema = z.strictObject({
  alerts: z.array(AdminSosAlertItemSchema),
  activeCount: z.number().int().min(0),
});
export type AdminSosAlertsListResponse = z.infer<
  typeof AdminSosAlertsListResponseSchema
>;

export const AdminRevealSosContactsResponseSchema = z.strictObject({
  alertId: UuidSchema,
  userId: UuidSchema,
  studentLabel: z.string().min(1).max(160),
  primaryEmergencyPhone: z.string().min(1).max(32),
  secondaryEmergencyPhone: z.string().min(1).max(32).nullable(),
  auditLogId: UuidSchema,
  auditAction: z.literal('sos_contacts_revealed'),
  revealedAt: IsoDateTimeSchema,
});
export type AdminRevealSosContactsResponse = z.infer<
  typeof AdminRevealSosContactsResponseSchema
>;

export const AdminUpdateSosStatusRequestSchema = z.strictObject({
  status: z.enum(['acknowledged', 'resolved', 'false_alarm']),
  notes: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});
export type AdminUpdateSosStatusInput = z.input<
  typeof AdminUpdateSosStatusRequestSchema
>;
export type AdminUpdateSosStatusRequest = z.infer<
  typeof AdminUpdateSosStatusRequestSchema
>;

export const AdminUpdateSosStatusResponseSchema = z.strictObject({
  alertId: UuidSchema,
  status: AdminSosStatusSchema,
  note: z.string().nullable(),
  acknowledgedAt: IsoDateTimeSchema.nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
  auditLogId: UuidSchema,
});
export type AdminUpdateSosStatusResponse = z.infer<
  typeof AdminUpdateSosStatusResponseSchema
>;

/**
 * Phase 11: Anonymized Analytics (`analytics.*` — ZERO RAW PII)
 */
export const AdminAnalyticsWeeklyRowSchema = z.strictObject({
  weekStart: z.string().min(1).max(32),
  requests: z.number().int().min(0),
  proposed: z.number().int().min(0),
  mutualMatches: z.number().int().min(0),
});
export type AdminAnalyticsWeeklyRow = z.infer<
  typeof AdminAnalyticsWeeklyRowSchema
>;

export const AdminAnalyticsCityRowSchema = z.strictObject({
  city: z.string().min(1).max(120),
  requests: z.number().int().min(0),
  mutualMatches: z.number().int().min(0),
  acceptanceRate: z.number().min(0).max(100),
});
export type AdminAnalyticsCityRow = z.infer<typeof AdminAnalyticsCityRowSchema>;

export const AdminAnalyticsOverviewResponseSchema = z.strictObject({
  verifiedStudents: z.strictObject({
    total: z.number().int().min(0),
    incoming: z.number().int().min(0),
    localBuddy: z.number().int().min(0),
  }),
  verificationCompletionRate: z.number().min(0).max(100),
  matchAcceptanceRate: z.number().min(0).max(100),
  totalMatchRequests: z.number().int().min(0),
  totalMutualMatches: z.number().int().min(0),
  weeklyFunnel: z.array(AdminAnalyticsWeeklyRowSchema),
  topHostCities: z.array(AdminAnalyticsCityRowSchema),
  queueSummary: z.strictObject({
    openReports: z.number().int().min(0),
    inReviewReports: z.number().int().min(0),
    activeBans: z.number().int().min(0),
    activeSosAlerts: z.number().int().min(0),
  }),
});
export type AdminAnalyticsOverviewResponse = z.infer<
  typeof AdminAnalyticsOverviewResponseSchema
>;

/**
 * Phase 13: Runtime Admin Settings (e.g., toggleable Master Test LA PDF bypass)
 */
export const AdminRuntimeSettingsResponseSchema = z.strictObject({
  masterTestLaEnabled: z.boolean(),
  masterTestLaConfigured: z.boolean(),
  envDefaultEnabled: z.boolean(),
});
export type AdminRuntimeSettingsResponse = z.infer<
  typeof AdminRuntimeSettingsResponseSchema
>;

export const AdminUpdateRuntimeSettingsRequestSchema = z.strictObject({
  masterTestLaEnabled: z.boolean(),
});
export type AdminUpdateRuntimeSettingsRequest = z.infer<
  typeof AdminUpdateRuntimeSettingsRequestSchema
>;
