import {
  HttpStatus,
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import cron, { type ScheduledTask } from 'node-cron';
import {
  CancelMatchRequestResponseSchema,
  CreateMatchRequestResponseSchema,
  MatchCardSchema,
  MatchDecisionResponseSchema,
  MatchOverviewResponseSchema,
  type CancelMatchRequestResponse,
  type CreateMatchRequestBody,
  type CreateMatchRequestResponse,
  type GoalInterest,
  type MatchCard,
  type MatchDecisionRequest,
  type MatchDecisionResponse,
  type MatchOverviewResponse,
  type MatchStatus,
  type NameDisplayMode,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import {
  MatchingRepository,
  type MatchCandidateRow,
  type MatchRequestRow,
  type MatchRow,
} from '../../db/repositories/matching.repository.js';
import type { DbQueryable } from '../../db/types.js';
import { PushNotificationsService } from '../notifications/notifications.service.js';

/**
 * Formats a matched user's name strictly according to their privacy setting:
 * - `full` -> `"Ayşe Yılmaz"`
 * - `first` (`first_only`) -> `"Ayşe"`
 * - `initials` -> `"A. Y."`
 */
export function formatPrivacyDisplayName(
  firstName: string,
  lastName: string,
  mode: NameDisplayMode,
): string {
  const first = firstName.trim();
  const last = lastName.trim();

  switch (mode) {
    case 'full':
      return `${first} ${last}`.trim();
    case 'first':
      return first;
    case 'initials': {
      const fInit = first.charAt(0).toUpperCase();
      const lInit = last.charAt(0).toUpperCase();
      return lInit ? `${fInit}. ${lInit}.` : `${fInit}.`;
    }
  }
}

export function computeSharedGoals(
  goalsA: readonly GoalInterest[],
  goalsB: readonly GoalInterest[],
): readonly GoalInterest[] {
  const setB = new Set(goalsB);
  return goalsA.filter((goal) => setB.has(goal));
}

/**
 * Server-side candidate ranking & approximate distance computation.
 * Never exposes raw coordinates.
 */
export function scoreAndRankCandidate(
  incoming: MatchCandidateRow,
  preferredGoals: readonly GoalInterest[],
  targetUniversityId: string | null,
  candidate: MatchCandidateRow,
): { readonly score: number; readonly roundedDistanceKm: number } {
  let score = 10;

  if (
    targetUniversityId !== null &&
    candidate.home_university_id === targetUniversityId
  ) {
    score += 50;
  }

  const goalsSource =
    preferredGoals.length > 0 ? preferredGoals : incoming.goals;
  const shared = computeSharedGoals(goalsSource, candidate.goals);
  score += shared.length * 15;

  const sameDistrict =
    incoming.approximate_district !== null &&
    candidate.approximate_district !== null &&
    incoming.approximate_district.trim().toLowerCase() ===
      candidate.approximate_district.trim().toLowerCase();

  if (sameDistrict) {
    score += 20;
  }

  const roundedDistanceKm = sameDistrict
    ? 2
    : candidate.home_university_id === targetUniversityId &&
        targetUniversityId !== null
      ? 3
      : 5;

  return { score, roundedDistanceKm };
}

function mapMatchStatusForViewer(
  row: MatchRow,
  viewerIsIncoming: boolean,
): MatchStatus {
  switch (row.status) {
    case 'proposed':
      return 'proposed';
    case 'accepted_by_incoming':
      return viewerIsIncoming ? 'accepted_by_self' : 'proposed';
    case 'accepted_by_local':
      return viewerIsIncoming ? 'proposed' : 'accepted_by_self';
    case 'accepted_mutual':
      return 'accepted_mutual';
    case 'declined':
      return 'declined';
    case 'expired':
      return 'expired';
    case 'unmatched':
      return 'unmatched';
    case 'blocked':
      return 'blocked';
  }
}

export function toPrivacyFilteredMatchCard(
  match: MatchRow,
  viewerUserId: string,
  viewer: MatchCandidateRow,
  peer: MatchCandidateRow,
): MatchCard {
  const viewerIsIncoming = match.incoming_user_id === viewerUserId;
  const shared = computeSharedGoals(viewer.goals, peer.goals);
  const goalsToShow = shared.length > 0 ? shared : peer.goals.slice(0, 3);
  const universityName =
    peer.role === 'incoming'
      ? (peer.host_university_name ?? peer.home_university_name)
      : peer.home_university_name;

  return MatchCardSchema.parse({
    matchId: match.id,
    peerUserId: peer.user_id,
    peerRole: peer.role,
    displayName: formatPrivacyDisplayName(
      peer.first_name,
      peer.last_name,
      peer.name_display_mode,
    ),
    nameDisplayMode: peer.name_display_mode,
    universityName,
    degreeLevel: peer.degree_level,
    isStudentVerified: peer.is_student_verified,
    approximateLocation: {
      city: peer.role === 'incoming' ? (peer.host_city ?? peer.home_city) : peer.home_city,
      districtOrCampus: peer.approximate_district,
      roundedDistanceKm: match.rounded_distance_km,
    },
    goals: [...goalsToShow],
    avatarUrl:
      peer.avatar_storage_key !== null
        ? `https://media.erasmusa.local/${peer.avatar_storage_key}`
        : null,
    status: mapMatchStatusForViewer(match, viewerIsIncoming),
    expiresAt: match.proposal_expires_at.toISOString(),
  });
}

@Injectable()
export class MatchingService implements OnModuleInit, OnModuleDestroy {
  private cronTask: ScheduledTask | null = null;

  constructor(
    @Inject(MatchingRepository)
    private readonly matchingRepo: MatchingRepository,
    @Inject(PushNotificationsService)
    private readonly notifications: PushNotificationsService,
  ) {}

  onModuleInit(): void {
    // Runs every 5 minutes to process waiting 7-day requests and expire stale ones.
    if (process.env.NODE_ENV !== 'test') {
      this.cronTask = cron.schedule('*/5 * * * *', () => {
        void this.runScheduledSweep().catch(() => undefined);
      });
    }
  }

  onModuleDestroy(): void {
    if (this.cronTask !== null) {
      this.cronTask.stop();
      this.cronTask = null;
    }
  }

  async getOverview(userId: string): Promise<MatchOverviewResponse> {
    const profile = await this.matchingRepo.findCandidateProfileByUserId(userId);
    if (profile === null) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Complete profile setup before using matching.',
      );
    }

    const targetCity =
      profile.role === 'incoming'
        ? (profile.host_city ?? profile.home_city)
        : profile.home_city;
    const targetUniversityName =
      profile.role === 'incoming'
        ? (profile.host_university_name ?? profile.home_university_name)
        : profile.home_university_name;

    const liveMatch = await this.matchingRepo.findLiveMatchForUser(userId);
    if (liveMatch !== null) {
      const peerId =
        liveMatch.incoming_user_id === userId
          ? liveMatch.local_buddy_user_id
          : liveMatch.incoming_user_id;
      const peer = await this.matchingRepo.findCandidateProfileByUserId(peerId);

      if (peer !== null) {
        const card = toPrivacyFilteredMatchCard(
          liveMatch,
          userId,
          profile,
          peer,
        );
        return MatchOverviewResponseSchema.parse({
          state:
            liveMatch.status === 'accepted_mutual'
              ? 'accepted_mutual'
              : 'pending_accept',
          targetCity,
          targetUniversityName,
          activeRequest: null,
          activeMatch: card,
        });
      }
    }

    const activeReq =
      profile.role === 'incoming'
        ? await this.matchingRepo.findActiveSearchingRequestForUser(userId)
        : null;

    if (activeReq !== null) {
      return MatchOverviewResponseSchema.parse({
        state: 'searching',
        targetCity: activeReq.host_city,
        targetUniversityName,
        activeRequest: {
          requestId: activeReq.id,
          hostCity: activeReq.host_city,
          hostUniversityId: activeReq.host_university_id,
          status: activeReq.status,
          createdAt: activeReq.created_at.toISOString(),
          expiresAt: activeReq.expires_at.toISOString(),
        },
        activeMatch: null,
      });
    }

    if (profile.role === 'local_buddy' && profile.is_available_for_matching) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      return MatchOverviewResponseSchema.parse({
        state: 'searching',
        targetCity: profile.home_city,
        targetUniversityName: profile.home_university_name,
        activeRequest: {
          requestId: userId,
          hostCity: profile.home_city,
          hostUniversityId: profile.home_university_id,
          status: 'searching',
          createdAt: now.toISOString(),
          expiresAt: expiresAt.toISOString(),
        },
        activeMatch: null,
      });
    }

    return MatchOverviewResponseSchema.parse({
      state: 'idle',
      targetCity,
      targetUniversityName,
      activeRequest: null,
      activeMatch: null,
    });
  }

  async requestMatch(
    userId: string,
    body: CreateMatchRequestBody,
  ): Promise<CreateMatchRequestResponse> {
    const profile = await this.matchingRepo.findCandidateProfileByUserId(userId);
    if (profile === null || !profile.is_student_verified) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Verified student profile is required to request a match.',
      );
    }

    if (profile.role === 'local_buddy') {
      await this.matchingRepo.setBuddyAvailability(userId, true);
      await this.runScheduledSweep();
      const overview = await this.getOverview(userId);
      return CreateMatchRequestResponseSchema.parse({
        matchedImmediately:
          overview.state === 'pending_accept' ||
          overview.state === 'accepted_mutual',
        overview,
      });
    }

    const existingMatch = await this.matchingRepo.findLiveMatchForUser(userId);
    if (existingMatch !== null) {
      const overview = await this.getOverview(userId);
      return CreateMatchRequestResponseSchema.parse({
        matchedImmediately: true,
        overview,
      });
    }

    const hostCity = (
      body.hostCity ??
      profile.host_city ??
      profile.home_city
    ).trim();
    const hostUniversityId =
      body.hostUniversityId ?? profile.host_university_id ?? null;
    const preferredGoals =
      body.preferredGoals && body.preferredGoals.length > 0
        ? body.preferredGoals
        : profile.goals;

    const outcome = await this.matchingRepo.withTransaction(async (tx) => {
      let activeReq =
        await this.matchingRepo.findActiveSearchingRequestForUser(userId, tx);

      if (activeReq === null) {
        activeReq = await this.matchingRepo.createMatchRequest(
          userId,
          hostCity,
          hostUniversityId,
          preferredGoals,
          tx,
        );

        await this.matchingRepo.recordMatchEvent(
          {
            eventType: 'request_created',
            hostCity,
            hostUniversityId,
            roundedDistanceKm: null,
            timeToMatchSeconds: null,
            sharedGoalCount: preferredGoals.length,
          },
          tx,
        );
      }

      const proposed = await this.attemptInstantPairForRequest(
        activeReq,
        profile,
        tx,
      );
      return { activeReq, proposed };
    });

    if (outcome.proposed !== null) {
      await this.notifications.notifyMatchProposed({
        incomingUserId: profile.user_id,
        incomingEmail: profile.email,
        incomingDisplayName: formatPrivacyDisplayName(
          profile.first_name,
          profile.last_name,
          profile.name_display_mode,
        ),
        localBuddyUserId: outcome.proposed.buddy.user_id,
        localBuddyEmail: outcome.proposed.buddy.email,
        localBuddyDisplayName: formatPrivacyDisplayName(
          outcome.proposed.buddy.first_name,
          outcome.proposed.buddy.last_name,
          outcome.proposed.buddy.name_display_mode,
        ),
        hostCity: outcome.activeReq.host_city,
        matchId: outcome.proposed.match.id,
      });
    }

    const overview = await this.getOverview(userId);
    return CreateMatchRequestResponseSchema.parse({
      matchedImmediately: outcome.proposed !== null,
      overview,
    });
  }

  async cancelActiveRequest(
    userId: string,
  ): Promise<CancelMatchRequestResponse> {
    const profile = await this.matchingRepo.findCandidateProfileByUserId(userId);
    if (profile?.role === 'local_buddy') {
      await this.matchingRepo.setBuddyAvailability(userId, false);
      const overview = await this.getOverview(userId);
      return CancelMatchRequestResponseSchema.parse({
        cancelled: true,
        requestId: userId,
        overview,
      });
    }

    const activeReq =
      await this.matchingRepo.findActiveSearchingRequestForUser(userId);
    if (activeReq === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'No active search request found to cancel.',
      );
    }

    await this.matchingRepo.markMatchRequestStatus(activeReq.id, 'cancelled');
    const overview = await this.getOverview(userId);

    return CancelMatchRequestResponseSchema.parse({
      cancelled: true,
      requestId: activeReq.id,
      overview,
    });
  }

  async decideOnMatch(
    userId: string,
    matchId: string,
    input: MatchDecisionRequest,
  ): Promise<MatchDecisionResponse> {
    const updated = await this.matchingRepo.withTransaction(async (tx) => {
      const match = await this.matchingRepo.findMatchByIdForUpdate(matchId, tx);
      if (match === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Match not found.',
        );
      }

      const isIncoming = match.incoming_user_id === userId;
      const isLocal = match.local_buddy_user_id === userId;
      if (!isIncoming && !isLocal) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You are not a participant in this match.',
        );
      }

      if (
        match.status === 'declined' ||
        match.status === 'expired' ||
        match.status === 'unmatched' ||
        match.status === 'blocked'
      ) {
        throw new AppHttpException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'This match is no longer active.',
        );
      }

      const now = new Date();
      const incomingDecision = isIncoming
        ? input.decision
        : match.incoming_decision;
      const incomingDecidedAt = isIncoming
        ? now
        : match.incoming_decided_at;
      const localBuddyDecision = isLocal
        ? input.decision
        : match.local_buddy_decision;
      const localBuddyDecidedAt = isLocal
        ? now
        : match.local_buddy_decided_at;

      let nextStatus: MatchRow['status'] = match.status;
      let matchedAt: Date | null = match.matched_at;

      if (input.decision === 'decline') {
        nextStatus = 'declined';
      } else if (
        incomingDecision === 'accept' &&
        localBuddyDecision === 'accept'
      ) {
        nextStatus = 'accepted_mutual';
        matchedAt = now;
      } else if (incomingDecision === 'accept') {
        nextStatus = 'accepted_by_incoming';
      } else if (localBuddyDecision === 'accept') {
        nextStatus = 'accepted_by_local';
      }

      const savedMatch = await this.matchingRepo.updateMatchDecision(
        {
          matchId: match.id,
          status: nextStatus,
          incomingDecision,
          incomingDecidedAt,
          localBuddyDecision,
          localBuddyDecidedAt,
          matchedAt,
        },
        tx,
      );

      const incomingProfile =
        await this.matchingRepo.findCandidateProfileByUserId(
          match.incoming_user_id,
          tx,
        );
      const hostCity =
        incomingProfile?.host_city ?? incomingProfile?.home_city ?? 'Unknown';

      if (nextStatus === 'accepted_mutual') {
        await this.matchingRepo.recordMatchEvent(
          {
            eventType: 'match_accepted_mutual',
            hostCity,
            hostUniversityId: incomingProfile?.host_university_id ?? null,
            roundedDistanceKm: savedMatch.rounded_distance_km,
            timeToMatchSeconds: Math.max(
              0,
              Math.floor(
                (now.getTime() - savedMatch.created_at.getTime()) / 1000,
              ),
            ),
            sharedGoalCount: incomingProfile?.goals.length ?? 0,
          },
          tx,
        );
      } else if (nextStatus === 'declined') {
        await this.matchingRepo.markMatchRequestStatus(
          match.match_request_id,
          'searching',
          tx,
        );
        await this.matchingRepo.setBuddyAvailability(
          match.local_buddy_user_id,
          !isLocal,
          tx,
        );
        await this.matchingRepo.recordMatchEvent(
          {
            eventType: 'match_declined',
            hostCity,
            hostUniversityId: incomingProfile?.host_university_id ?? null,
            roundedDistanceKm: savedMatch.rounded_distance_km,
            timeToMatchSeconds: null,
            sharedGoalCount: 0,
          },
          tx,
        );
      }

      return savedMatch;
    });

    const overview = await this.getOverview(userId);
    const viewerIsIncoming = updated.incoming_user_id === userId;

    return MatchDecisionResponseSchema.parse({
      matchId: updated.id,
      status: mapMatchStatusForViewer(updated, viewerIsIncoming),
      chatUnlocked: updated.status === 'accepted_mutual',
      overview,
    });
  }

  /**
   * Weekly continuous background matcher sweep:
   * 1. Expires 7-day requests past `expires_at` and logs `match_expired`.
   * 2. Pairs waiting `searching` requests with newly available `local_buddy` users.
   */
  async runScheduledSweep(): Promise<{
    readonly expiredCount: number;
    readonly matchedCount: number;
  }> {
    const expired = await this.matchingRepo.expireStaleSearchingRequests();
    for (const req of expired) {
      await this.matchingRepo.recordMatchEvent({
        eventType: 'match_expired',
        hostCity: req.host_city,
        hostUniversityId: req.host_university_id,
        roundedDistanceKm: null,
        timeToMatchSeconds: null,
        sharedGoalCount: req.preferred_goals.length,
      });
    }

    const searching = await this.matchingRepo.findSearchingRequestsForSweep();
    let matchedCount = 0;

    for (const req of searching) {
      const incoming = await this.matchingRepo.findCandidateProfileByUserId(
        req.incoming_user_id,
      );
      if (incoming === null) {
        continue;
      }

      const proposed = await this.matchingRepo.withTransaction((tx) =>
        this.attemptInstantPairForRequest(req, incoming, tx),
      );

      if (proposed !== null) {
        matchedCount += 1;
        await this.notifications.notifyMatchProposed({
          incomingUserId: incoming.user_id,
          incomingEmail: incoming.email,
          incomingDisplayName: formatPrivacyDisplayName(
            incoming.first_name,
            incoming.last_name,
            incoming.name_display_mode,
          ),
          localBuddyUserId: proposed.buddy.user_id,
          localBuddyEmail: proposed.buddy.email,
          localBuddyDisplayName: formatPrivacyDisplayName(
            proposed.buddy.first_name,
            proposed.buddy.last_name,
            proposed.buddy.name_display_mode,
          ),
          hostCity: req.host_city,
          matchId: proposed.match.id,
        });
      }
    }

    return { expiredCount: expired.length, matchedCount };
  }

  private async attemptInstantPairForRequest(
    request: MatchRequestRow,
    incoming: MatchCandidateRow,
    tx: DbQueryable,
  ): Promise<{
    readonly match: MatchRow;
    readonly buddy: MatchCandidateRow;
  } | null> {
    const candidates = await this.matchingRepo.findEligibleLocalBuddies(
      incoming.user_id,
      request.host_city,
      tx,
    );

    if (candidates.length === 0) {
      await this.matchingRepo.touchMatchRequestEvaluated(request.id, tx);
      return null;
    }

    const ranked = candidates
      .map((buddy) => ({
        buddy,
        ...scoreAndRankCandidate(
          incoming,
          request.preferred_goals,
          request.host_university_id,
          buddy,
        ),
      }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (best === undefined) {
      return null;
    }

    const match = await this.matchingRepo.createProposedMatch(
      {
        matchRequestId: request.id,
        incomingUserId: incoming.user_id,
        localBuddyUserId: best.buddy.user_id,
        roundedDistanceKm: best.roundedDistanceKm,
      },
      tx,
    );

    await this.matchingRepo.markMatchRequestStatus(request.id, 'matched', tx);

    const sharedGoalCount = computeSharedGoals(
      request.preferred_goals.length > 0
        ? request.preferred_goals
        : incoming.goals,
      best.buddy.goals,
    ).length;

    await this.matchingRepo.recordMatchEvent(
      {
        eventType: 'match_proposed',
        hostCity: request.host_city,
        hostUniversityId: request.host_university_id,
        roundedDistanceKm: best.roundedDistanceKm,
        timeToMatchSeconds: Math.max(
          0,
          Math.floor((Date.now() - request.created_at.getTime()) / 1000),
        ),
        sharedGoalCount,
      },
      tx,
    );

    return { match, buddy: best.buddy };
  }
}
