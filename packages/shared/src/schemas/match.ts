import { z } from 'zod';
import { ApproximateLocationSchema } from './location.js';
import {
  DegreeLevelSchema,
  GoalInterestSchema,
  IsoDateTimeSchema,
  NameDisplayModeSchema,
  UserRoleSchema,
  UuidSchema,
} from './primitives.js';

export const MatchStatusSchema = z.enum([
  'searching',
  'proposed',
  'accepted_by_self',
  'accepted_mutual',
  'declined',
  'expired',
  'unmatched',
  'blocked',
]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

/**
 * Privacy-filtered match card returned to the client.
 * Exposes ONLY privacy-filtered display name, university, approximate location,
 * verified student status, and shared goals — never raw coordinates or contact PII.
 */
export const MatchCardSchema = z.strictObject({
  matchId: UuidSchema,
  peerUserId: UuidSchema,
  peerRole: UserRoleSchema,
  displayName: z.string().min(1).max(120),
  nameDisplayMode: NameDisplayModeSchema,
  universityName: z.string().min(1).max(160),
  degreeLevel: DegreeLevelSchema,
  isStudentVerified: z.boolean(),
  approximateLocation: ApproximateLocationSchema,
  goals: z.array(GoalInterestSchema).max(6),
  avatarUrl: z.url().nullable(),
  status: MatchStatusSchema,
  expiresAt: IsoDateTimeSchema.nullable(),
});
export type MatchCard = z.infer<typeof MatchCardSchema>;

export const ActiveMatchRequestSummarySchema = z.strictObject({
  requestId: UuidSchema,
  hostCity: z.string().min(1).max(120),
  hostUniversityId: UuidSchema.nullable(),
  status: z.enum(['searching', 'matched', 'expired', 'cancelled']),
  createdAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
});
export type ActiveMatchRequestSummary = z.infer<
  typeof ActiveMatchRequestSummarySchema
>;

export const MatchScreenFlowStateSchema = z.enum([
  'idle',
  'searching',
  'pending_accept',
  'accepted_mutual',
]);
export type MatchScreenFlowState = z.infer<typeof MatchScreenFlowStateSchema>;

/**
 * GET /api/v1/matches/current
 * Unified state for the minimal MatchScreen (`idle` | `searching` | `pending_accept` | `accepted_mutual`).
 */
export const MatchOverviewResponseSchema = z.strictObject({
  state: MatchScreenFlowStateSchema,
  targetCity: z.string().min(1).max(120).nullable(),
  targetUniversityName: z.string().min(1).max(160).nullable(),
  activeRequest: ActiveMatchRequestSummarySchema.nullable(),
  activeMatch: MatchCardSchema.nullable(),
});
export type MatchOverviewResponse = z.infer<typeof MatchOverviewResponseSchema>;

/**
 * POST /api/v1/matches/request
 */
export const CreateMatchRequestBodySchema = z.strictObject({
  hostCity: z.string().trim().min(2).max(120).optional(),
  hostUniversityId: UuidSchema.nullable().optional(),
  preferredGoals: z.array(GoalInterestSchema).max(6).optional(),
});
export type CreateMatchRequestBody = z.infer<
  typeof CreateMatchRequestBodySchema
>;

export const CreateMatchRequestResponseSchema = z.strictObject({
  matchedImmediately: z.boolean(),
  overview: MatchOverviewResponseSchema,
});
export type CreateMatchRequestResponse = z.infer<
  typeof CreateMatchRequestResponseSchema
>;

/**
 * POST /api/v1/matches/:matchId/decision
 */
export const MatchDecisionRequestSchema = z.strictObject({
  decision: z.enum(['accept', 'decline']),
});
export type MatchDecisionRequest = z.infer<typeof MatchDecisionRequestSchema>;

export const MatchDecisionResponseSchema = z.strictObject({
  matchId: UuidSchema,
  status: MatchStatusSchema,
  chatUnlocked: z.boolean(),
  overview: MatchOverviewResponseSchema,
});
export type MatchDecisionResponse = z.infer<typeof MatchDecisionResponseSchema>;

/**
 * POST /api/v1/matches/request/cancel
 */
export const CancelMatchRequestResponseSchema = z.strictObject({
  cancelled: z.literal(true),
  requestId: UuidSchema,
  overview: MatchOverviewResponseSchema,
});
export type CancelMatchRequestResponse = z.infer<
  typeof CancelMatchRequestResponseSchema
>;

/**
 * POST /api/v1/matches/:matchId/respond
 */
export const MatchRespondRequestSchema = z.strictObject({
  action: z.enum(['accept', 'decline']),
});
export type MatchRespondRequest = z.infer<typeof MatchRespondRequestSchema>;

export const MatchListItemSchema = z.strictObject({
  match: MatchCardSchema,
  lastMessagePreview: z.string().max(160).nullable(),
  lastMessageAt: IsoDateTimeSchema.nullable(),
  unreadCount: z.number().int().min(0),
});
export type MatchListItem = z.infer<typeof MatchListItemSchema>;

export const MatchesListResponseSchema = z.strictObject({
  matches: z.array(MatchListItemSchema),
});
export type MatchesListResponse = z.infer<typeof MatchesListResponseSchema>;
