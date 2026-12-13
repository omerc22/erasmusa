import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  BuddyRatingSummarySchema,
  BuddyRatingTagSchema,
  CreateBuddyRatingResponseSchema,
  MatchHistoryItemSchema,
  MatchHistoryResponseSchema,
  ProfileStatsResponseSchema,
  type BuddyRatingTag,
  type CreateBuddyRatingRequest,
  type CreateBuddyRatingResponse,
  type MatchHistoryResponse,
  type ProfileStatsResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import { RatingsRepository } from '../../db/repositories/ratings.repository.js';
import { formatPrivacyDisplayName } from '../matching/matching.service.js';

const TAGS_HEADER_PREFIX = '[tags:';
const TAGS_HEADER_RE = /^\[tags:([a-z_,]+)\](?:\n([\s\S]*))?$/;

/**
 * Encodes optional compliment tags + optional short comment inside `core.buddy_ratings.comment`
 * (`<= 500` chars per `/database/schema.sql`), preserving strict schema compliance.
 */
export function encodeRatingComment(
  tags: readonly BuddyRatingTag[],
  comment?: string,
): string | null {
  const uniqueTags = Array.from(new Set(tags));
  const cleanComment = comment?.trim() ?? '';

  if (uniqueTags.length === 0) {
    return cleanComment.length > 0 ? cleanComment.slice(0, 500) : null;
  }

  const header = `${TAGS_HEADER_PREFIX}${uniqueTags.join(',')}]`;
  if (cleanComment.length === 0) {
    return header;
  }

  const maxCommentLen = Math.max(0, 500 - header.length - 1);
  return `${header}\n${cleanComment.slice(0, maxCommentLen)}`;
}

export function decodeRatingComment(raw: string | null): {
  readonly tags: readonly BuddyRatingTag[];
  readonly comment: string | null;
} {
  if (raw === null || raw.trim().length === 0) {
    return { tags: [], comment: null };
  }

  const match = TAGS_HEADER_RE.exec(raw);
  if (!match) {
    return { tags: [], comment: raw.trim().slice(0, 400) };
  }

  const rawTagList = match[1] ?? '';
  const parsedTags: BuddyRatingTag[] = [];
  for (const part of rawTagList.split(',')) {
    const validated = BuddyRatingTagSchema.safeParse(part.trim());
    if (validated.success && !parsedTags.includes(validated.data)) {
      parsedTags.push(validated.data);
    }
  }

  const body = (match[2] ?? '').trim();
  return {
    tags: parsedTags,
    comment: body.length > 0 ? body.slice(0, 400) : null,
  };
}

export function formatSemesterLabel(date: Date): string {
  const month = date.getUTCMonth(); // 0..11
  const year = date.getUTCFullYear();
  if (month >= 1 && month <= 6) {
    return `Spring ${year}`;
  }
  return `Fall ${year}`;
}

function isPgUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === '23505';
}

@Injectable()
export class RatingsService {
  constructor(
    @Inject(RatingsRepository)
    private readonly ratingsRepo: RatingsRepository,
  ) {}

  async submitRating(
    raterUserId: string,
    input: CreateBuddyRatingRequest,
  ): Promise<CreateBuddyRatingResponse> {
    const inserted = await this.ratingsRepo.withTransaction(async (tx) => {
      const match = await this.ratingsRepo.findMatchWithModerationContext(
        input.matchId,
        true,
        tx,
      );

      if (match === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Match not found.',
        );
      }

      const isIncoming = match.incoming_user_id === raterUserId;
      const isLocal = match.local_buddy_user_id === raterUserId;
      if (!isIncoming && !isLocal) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You are not a participant in this match.',
        );
      }

      if (match.is_blocked_or_banned || match.has_moderation_report) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Ratings are unavailable for blocked or reported matches.',
        );
      }

      const isEligibleStatus =
        match.status === 'accepted_mutual' ||
        (match.status === 'unmatched' && match.matched_at !== null);
      if (!isEligibleStatus) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Only mutually accepted or completed matches can be rated.',
        );
      }

      const existing = await this.ratingsRepo.findRatingByMatchId(match.id, tx);
      if (existing !== null) {
        if (existing.rater_user_id === raterUserId) {
          throw new AppHttpException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'You have already submitted a rating for this match.',
          );
        }
        throw new AppHttpException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'A rating has already been recorded for this match.',
        );
      }

      const ratedUserId = isIncoming
        ? match.local_buddy_user_id
        : match.incoming_user_id;

      const encodedComment = encodeRatingComment(input.tags, input.comment);

      try {
        return await this.ratingsRepo.insertBuddyRating(
          {
            matchId: match.id,
            raterUserId,
            ratedBuddyUserId: ratedUserId,
            score: input.score,
            comment: encodedComment,
          },
          tx,
        );
      } catch (err) {
        if (isPgUniqueViolation(err)) {
          throw new AppHttpException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'You have already submitted a rating for this match.',
          );
        }
        throw err;
      }
    });

    const decoded = decodeRatingComment(inserted.comment);

    return CreateBuddyRatingResponseSchema.parse({
      ratingId: inserted.id,
      matchId: inserted.match_id,
      ratedUserId: inserted.rated_buddy_user_id,
      score: inserted.score,
      tags: [...decoded.tags],
      comment: decoded.comment,
      createdAt: inserted.created_at.toISOString(),
    });
  }

  async getProfileStats(userId: string): Promise<ProfileStatsResponse> {
    const row = await this.ratingsRepo.computeProfileStats(userId);
    return ProfileStatsResponseSchema.parse({
      studentsHelpedCount: row.students_helped_count,
      completedMatchesCount: row.completed_matches_count,
      ratingsCount: row.ratings_count,
      averageRating: row.ratings_count > 0 ? row.average_rating : null,
    });
  }

  async getMatchHistory(userId: string): Promise<MatchHistoryResponse> {
    const [rows, statsRow] = await Promise.all([
      this.ratingsRepo.listHistoryMatchesForUser(userId),
      this.ratingsRepo.computeProfileStats(userId),
    ]);

    const matches = rows.map((row) => {
      const referenceDate = row.matched_at ?? row.match_created_at;
      const hasRatingRecord =
        row.rating_id !== null &&
        row.rating_rater_user_id !== null &&
        row.rating_score !== null &&
        row.rating_created_at !== null;

      const hasSubmittedRating =
        hasRatingRecord && row.rating_rater_user_id === userId;

      // Never expose raw review data of blocked/reported/banned users.
      const canExposeReview =
        hasRatingRecord && !row.has_moderation_restriction;

      let receivedRating = null;
      let givenRating = null;

      if (
        canExposeReview &&
        row.rating_id !== null &&
        row.rating_score !== null &&
        row.rating_created_at !== null
      ) {
        const decoded = decodeRatingComment(row.rating_comment);
        const summary = BuddyRatingSummarySchema.parse({
          ratingId: row.rating_id,
          score: row.rating_score,
          tags: [...decoded.tags],
          comment: decoded.comment,
          createdAt: row.rating_created_at.toISOString(),
        });

        if (row.rating_rated_user_id === userId) {
          receivedRating = summary;
        } else if (row.rating_rater_user_id === userId) {
          givenRating = summary;
        }
      }

      const city =
        row.peer_role === 'incoming'
          ? (row.peer_host_city ?? row.peer_home_city)
          : row.peer_home_city;

      return MatchHistoryItemSchema.parse({
        matchId: row.match_id,
        peerUserId: row.peer_user_id,
        peerRole: row.peer_role,
        displayName: formatPrivacyDisplayName(
          row.peer_first_name,
          row.peer_last_name,
          row.peer_name_display_mode,
        ),
        homeUniversityName: row.peer_home_university_name,
        city,
        avatarUrl:
          row.peer_avatar_storage_key !== null
            ? `https://media.erasmusa.local/${row.peer_avatar_storage_key}`
            : null,
        status: row.match_status === 'accepted_mutual' ? 'active' : 'completed',
        matchedAt: referenceDate.toISOString(),
        endedAt: row.ended_at ? row.ended_at.toISOString() : null,
        semesterLabel: formatSemesterLabel(referenceDate),
        canRate: !hasRatingRecord && !row.has_moderation_restriction,
        hasSubmittedRating,
        receivedRating,
        givenRating,
      });
    });

    const stats = ProfileStatsResponseSchema.parse({
      studentsHelpedCount: statsRow.students_helped_count,
      completedMatchesCount: statsRow.completed_matches_count,
      ratingsCount: statsRow.ratings_count,
      averageRating:
        statsRow.ratings_count > 0 ? statsRow.average_rating : null,
    });

    return MatchHistoryResponseSchema.parse({ matches, stats });
  }
}
