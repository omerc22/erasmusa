import { z } from 'zod';
import {
  IsoDateTimeSchema,
  UserRoleSchema,
  UuidSchema,
} from './primitives.js';

export const BuddyRatingTagSchema = z.enum([
  'helpful',
  'friendly',
  'great_local_tips',
  'responsive',
]);
export type BuddyRatingTag = z.infer<typeof BuddyRatingTagSchema>;

export const CreateBuddyRatingRequestSchema = z.strictObject({
  matchId: UuidSchema,
  score: z.number().int().min(1).max(5),
  tags: z
    .array(BuddyRatingTagSchema)
    .max(4)
    .optional()
    .default([])
    .transform((items) => Array.from(new Set(items))),
  comment: z
    .string()
    .trim()
    .max(400)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});
export type CreateBuddyRatingInput = z.input<
  typeof CreateBuddyRatingRequestSchema
>;
export type CreateBuddyRatingRequest = z.infer<
  typeof CreateBuddyRatingRequestSchema
>;

export const BuddyRatingSummarySchema = z.strictObject({
  ratingId: UuidSchema,
  score: z.number().int().min(1).max(5),
  tags: z.array(BuddyRatingTagSchema).max(4),
  comment: z.string().max(400).nullable(),
  createdAt: IsoDateTimeSchema,
});
export type BuddyRatingSummary = z.infer<typeof BuddyRatingSummarySchema>;

export const CreateBuddyRatingResponseSchema = z.strictObject({
  ratingId: UuidSchema,
  matchId: UuidSchema,
  ratedUserId: UuidSchema,
  score: z.number().int().min(1).max(5),
  tags: z.array(BuddyRatingTagSchema).max(4),
  comment: z.string().max(400).nullable(),
  createdAt: IsoDateTimeSchema,
});
export type CreateBuddyRatingResponse = z.infer<
  typeof CreateBuddyRatingResponseSchema
>;

export const ProfileStatsResponseSchema = z.strictObject({
  studentsHelpedCount: z.number().int().min(0),
  completedMatchesCount: z.number().int().min(0),
  ratingsCount: z.number().int().min(0),
  averageRating: z.number().min(1).max(5).nullable(),
});
export type ProfileStatsResponse = z.infer<typeof ProfileStatsResponseSchema>;

export const MatchHistoryStatusSchema = z.enum(['active', 'completed']);
export type MatchHistoryStatus = z.infer<typeof MatchHistoryStatusSchema>;

export const MatchHistoryItemSchema = z.strictObject({
  matchId: UuidSchema,
  peerUserId: UuidSchema,
  peerRole: UserRoleSchema,
  displayName: z.string().min(1).max(120),
  homeUniversityName: z.string().min(1).max(160),
  city: z.string().min(1).max(120),
  avatarUrl: z.url().nullable(),
  status: MatchHistoryStatusSchema,
  matchedAt: IsoDateTimeSchema,
  endedAt: IsoDateTimeSchema.nullable(),
  semesterLabel: z.string().min(1).max(40),
  canRate: z.boolean(),
  hasSubmittedRating: z.boolean(),
  receivedRating: BuddyRatingSummarySchema.nullable(),
  givenRating: BuddyRatingSummarySchema.nullable(),
});
export type MatchHistoryItem = z.infer<typeof MatchHistoryItemSchema>;

export const MatchHistoryResponseSchema = z.strictObject({
  matches: z.array(MatchHistoryItemSchema),
  stats: ProfileStatsResponseSchema,
});
export type MatchHistoryResponse = z.infer<typeof MatchHistoryResponseSchema>;
