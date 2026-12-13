import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  CreateSafetyReportResponseSchema,
  TriggerSosResponseSchema,
  UnmatchBlockResponseSchema,
  type CreateSafetyReportRequest,
  type CreateSafetyReportResponse,
  type SafetyReportCategory,
  type TriggerSosRequest,
  type TriggerSosResponse,
  type UnmatchBlockRequest,
  type UnmatchBlockResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import {
  SafetyRepository,
  type ModerationFlagSeverity,
  type ModerationReportReason,
} from '../../db/repositories/safety.repository.js';
import { MailerService } from '../../lib/mailer.js';
import { PhoneEncryptionService } from '../../security/phone-crypto.js';

export const REPORT_FLAG_THRESHOLD = 3;

const SEVERITY_RANK: Record<ModerationFlagSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export function mapSafetyCategoryToReportReason(
  category: SafetyReportCategory,
): ModerationReportReason {
  switch (category) {
    case 'harassment':
      return 'harassment';
    case 'fake_profile':
      return 'impersonation';
    case 'unsafe_behavior':
      return 'safety_threat';
    case 'spam':
      return 'spam';
    case 'other':
      return 'other';
  }
}

@Injectable()
export class SafetyService {
  constructor(
    @Inject(SafetyRepository)
    private readonly safetyRepo: SafetyRepository,
    @Inject(PhoneEncryptionService)
    private readonly phoneCrypto: PhoneEncryptionService,
    @Inject(MailerService)
    private readonly mailer: MailerService,
  ) {}

  async submitReport(
    reporterUserId: string,
    input: CreateSafetyReportRequest,
  ): Promise<CreateSafetyReportResponse> {
    if (input.reported_user_id === reporterUserId) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'You cannot submit a report against your own account.',
      );
    }

    const result = await this.safetyRepo.withTransaction(async (tx) => {
      const match = await this.safetyRepo.findMatchById(
        input.match_id,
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

      const isReporterParticipant =
        match.incoming_user_id === reporterUserId ||
        match.local_buddy_user_id === reporterUserId;
      if (!isReporterParticipant) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You are not a participant in this match.',
        );
      }

      const expectedPeerId =
        match.incoming_user_id === reporterUserId
          ? match.local_buddy_user_id
          : match.incoming_user_id;
      if (input.reported_user_id !== expectedPeerId) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Reported user does not belong to this match.',
        );
      }

      const reason = mapSafetyCategoryToReportReason(input.category);
      const report = await this.safetyRepo.insertUserReport(
        {
          reporterUserId,
          reportedUserId: input.reported_user_id,
          matchId: match.id,
          reason,
          details: input.details ?? null,
        },
        tx,
      );

      const openReportCount = await this.safetyRepo.countOpenReportsAgainstUser(
        input.reported_user_id,
        tx,
      );

      const isImmediateSafetyThreat = input.category === 'unsafe_behavior';
      const thresholdReached =
        isImmediateSafetyThreat || openReportCount >= REPORT_FLAG_THRESHOLD;

      if (thresholdReached) {
        const flagType = isImmediateSafetyThreat
          ? 'safety_watch'
          : 'automated_abuse';
        const desiredSeverity: ModerationFlagSeverity = isImmediateSafetyThreat
          ? openReportCount >= REPORT_FLAG_THRESHOLD
            ? 'critical'
            : 'high'
          : openReportCount >= REPORT_FLAG_THRESHOLD + 2
            ? 'critical'
            : 'high';
        const flagReason = isImmediateSafetyThreat
          ? `Safety watch triggered by unsafe behavior report (${openReportCount} open report(s)).`
          : `Automated abuse review triggered after ${openReportCount} open reports.`;

        const existingFlag = await this.safetyRepo.findActiveRiskFlagForUser(
          input.reported_user_id,
          flagType,
          tx,
        );

        if (existingFlag === null) {
          await this.safetyRepo.insertUserFlag(
            {
              userId: input.reported_user_id,
              flaggedByUserId: reporterUserId,
              flagType,
              severity: desiredSeverity,
              reason: flagReason,
            },
            tx,
          );
        } else {
          const nextSeverity =
            SEVERITY_RANK[desiredSeverity] > SEVERITY_RANK[existingFlag.severity]
              ? desiredSeverity
              : existingFlag.severity;
          await this.safetyRepo.escalateUserFlag(
            {
              flagId: existingFlag.id,
              severity: nextSeverity,
              reason: flagReason,
            },
            tx,
          );
        }
      }

      return { report, thresholdFlagged: thresholdReached };
    });

    return CreateSafetyReportResponseSchema.parse({
      reportId: result.report.id,
      status: result.report.status,
      thresholdFlagged: result.thresholdFlagged,
      createdAt: result.report.created_at.toISOString(),
    });
  }

  async unmatchAndBlock(
    actorUserId: string,
    input: UnmatchBlockRequest,
  ): Promise<UnmatchBlockResponse> {
    const outcome = await this.safetyRepo.withTransaction(async (tx) => {
      const match = await this.safetyRepo.findMatchById(
        input.match_id,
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

      const isParticipant =
        match.incoming_user_id === actorUserId ||
        match.local_buddy_user_id === actorUserId;
      if (!isParticipant) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You are not a participant in this match.',
        );
      }

      const peerUserId =
        match.incoming_user_id === actorUserId
          ? match.local_buddy_user_id
          : match.incoming_user_id;

      if (
        input.blocked_user_id !== undefined &&
        input.blocked_user_id !== peerUserId
      ) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Target user is not a participant in this match.',
        );
      }

      await this.safetyRepo.upsertActiveBlockFlag(
        {
          blockerUserId: actorUserId,
          blockedUserId: peerUserId,
          reason:
            input.reason ??
            `User unmatched and blocked peer from match ${match.id}.`,
        },
        tx,
      );

      const endedAt = await this.safetyRepo.endMatchesBetweenUsersAsBlocked(
        {
          userAId: actorUserId,
          userBId: peerUserId,
          endedByUserId: actorUserId,
        },
        tx,
      );

      const incomingContact = await this.safetyRepo.findSosProfileContact(
        match.incoming_user_id,
        tx,
      );
      const hostCity =
        incomingContact?.host_city ?? incomingContact?.home_city ?? 'Unknown';

      if (match.status !== 'unmatched' && match.status !== 'blocked') {
        await this.safetyRepo.recordUnmatchedAnalyticsEvent(
          {
            hostCity,
            hostUniversityId: null,
            roundedDistanceKm: match.rounded_distance_km,
          },
          tx,
        );
      }

      return {
        matchId: match.id,
        blockedUserId: peerUserId,
        endedAt,
      };
    });

    return UnmatchBlockResponseSchema.parse({
      blocked: true,
      matchId: outcome.matchId,
      blockedUserId: outcome.blockedUserId,
      endedAt: outcome.endedAt.toISOString(),
    });
  }

  /**
   * Logs an urgent row in `moderation.sos_alerts`, decrypts the triggering
   * user's emergency phone numbers server-side strictly for safety/authority
   * escalation via SMTP, and NEVER returns or logs decrypted numbers or coordinates.
   */
  async triggerSos(
    userId: string,
    input: TriggerSosRequest,
  ): Promise<TriggerSosResponse> {
    const context = await this.safetyRepo.withTransaction(async (tx) => {
      const match = await this.safetyRepo.findMatchById(
        input.match_id,
        false,
        tx,
      );
      if (match === null) {
        throw new AppHttpException(
          HttpStatus.NOT_FOUND,
          'NOT_FOUND',
          'Match not found.',
        );
      }

      const isParticipant =
        match.incoming_user_id === userId ||
        match.local_buddy_user_id === userId;
      if (!isParticipant) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'You are not a participant in this match.',
        );
      }

      const activeStatuses: readonly string[] = [
        'proposed',
        'accepted_by_incoming',
        'accepted_by_local',
        'accepted_mutual',
      ];
      if (!activeStatuses.includes(match.status)) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'SOS alerts for a match require an active match.',
        );
      }

      const peerUserId =
        match.incoming_user_id === userId
          ? match.local_buddy_user_id
          : match.incoming_user_id;

      const [callerProfile, peerProfile] = await Promise.all([
        this.safetyRepo.findSosProfileContact(userId, tx),
        this.safetyRepo.findSosProfileContact(peerUserId, tx),
      ]);

      if (callerProfile === null) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Complete student profile is required to trigger SOS.',
        );
      }

      const approximateCity =
        callerProfile.role === 'incoming'
          ? (callerProfile.host_city ?? callerProfile.home_city)
          : callerProfile.home_city;

      const coordinatesLabel =
        input.lat !== undefined && input.lng !== undefined
          ? `${input.lat.toFixed(5)}, ${input.lng.toFixed(5)}`
          : null;

      const noteSegments: string[] = [];
      if (input.note) {
        noteSegments.push(input.note);
      }
      if (coordinatesLabel !== null) {
        noteSegments.push(`Consented foreground GPS: ${coordinatesLabel}`);
      }
      const combinedNote =
        noteSegments.length > 0 ? noteSegments.join(' | ').slice(0, 1000) : null;

      const sosAlert = await this.safetyRepo.insertSosAlert(
        {
          triggeredByUserId: userId,
          matchId: match.id,
          approximateCity,
          approximateDistrict: callerProfile.approximate_district,
          note: combinedNote,
        },
        tx,
      );

      return {
        sosAlert,
        callerProfile,
        peerUserId,
        peerName: peerProfile
          ? `${peerProfile.first_name} ${peerProfile.last_name}`.trim()
          : 'Matched user',
        approximateCity,
        coordinatesLabel,
      };
    });

    const primaryEmergencyPhone = this.phoneCrypto.decryptPhone(
      context.callerProfile.home_phone_encrypted,
      userId,
    );
    const secondaryEmergencyPhone =
      context.callerProfile.secondary_emergency_phone_encrypted !== null
        ? this.phoneCrypto.decryptPhone(
            context.callerProfile.secondary_emergency_phone_encrypted,
            userId,
          )
        : null;

    let alertDispatched = false;
    try {
      const mailResult = await this.mailer.sendSosSafetyAlert({
        sosAlertId: context.sosAlert.id,
        triggeredByUserId: userId,
        triggeredByName: `${context.callerProfile.first_name} ${context.callerProfile.last_name}`.trim(),
        triggeredByEmail: context.callerProfile.email,
        matchId: input.match_id,
        peerUserId: context.peerUserId,
        peerName: context.peerName,
        approximateCity: context.approximateCity,
        approximateDistrict: context.callerProfile.approximate_district,
        coordinatesLabel: context.coordinatesLabel,
        primaryEmergencyPhone,
        secondaryEmergencyPhone,
        note: input.note ?? null,
        createdAtIso: context.sosAlert.created_at.toISOString(),
      });
      alertDispatched = mailResult.delivered;
    } catch {
      // Never fail recording the SOS alert in RDS if SMTP delivery encounters a transient error,
      // and never log decrypted phone numbers or SOS coordinates.
      alertDispatched = false;
    }

    return TriggerSosResponseSchema.parse({
      sosAlertId: context.sosAlert.id,
      status: context.sosAlert.status,
      alertDispatched,
      createdAt: context.sosAlert.created_at.toISOString(),
    });
  }
}
