import { Inject, Injectable } from '@nestjs/common';
import {
  RegisterPushTokenResponseSchema,
  type RegisterPushTokenRequest,
  type RegisterPushTokenResponse,
} from '@erasmus/shared';
import { MatchingRepository } from '../../db/repositories/matching.repository.js';
import { MailerService } from '../../lib/mailer.js';

export const EXPO_PUSH_FETCH_TOKEN = Symbol('EXPO_PUSH_FETCH_TOKEN');

export type ExpoPushFetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

@Injectable()
export class PushNotificationsService {
  private readonly fetchFn: ExpoPushFetchLike;

  constructor(
    @Inject(MatchingRepository)
    private readonly matchingRepo: MatchingRepository,
    @Inject(MailerService)
    private readonly mailer: MailerService,
    @Inject(EXPO_PUSH_FETCH_TOKEN)
    fetchFn?: ExpoPushFetchLike,
  ) {
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
  }

  async registerPushToken(
    userId: string,
    input: RegisterPushTokenRequest,
  ): Promise<RegisterPushTokenResponse> {
    const saved = await this.matchingRepo.upsertPushToken(
      userId,
      input.expoPushToken,
      input.platform,
      input.deviceId,
    );

    return RegisterPushTokenResponseSchema.parse({
      registered: true,
      tokenId: saved.id,
    });
  }

  /**
   * Sends Expo Push Notifications + optional SMTP email alerts when a match
   * proposal is created. Never throws or logs PII on upstream push failure.
   */
  async notifyMatchProposed(input: {
    readonly incomingUserId: string;
    readonly incomingEmail: string | null;
    readonly incomingDisplayName: string;
    readonly localBuddyUserId: string;
    readonly localBuddyEmail: string | null;
    readonly localBuddyDisplayName: string;
    readonly hostCity: string;
    readonly matchId: string;
  }): Promise<void> {
    const tokens = await this.matchingRepo.findActivePushTokensForUsers([
      input.incomingUserId,
      input.localBuddyUserId,
    ]);

    const pushMessages = tokens.map((token) => {
      const isIncoming = token.user_id === input.incomingUserId;
      const peerLabel = isIncoming
        ? input.localBuddyDisplayName
        : input.incomingDisplayName;
      return {
        to: token.expo_push_token,
        sound: 'default',
        title: `New erasmusa match in ${input.hostCity}`,
        body: `Review ${peerLabel} and accept or decline.`,
        data: { matchId: input.matchId },
      };
    });

    if (pushMessages.length > 0) {
      try {
        await this.fetchFn('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(pushMessages),
        });
      } catch {
        // Non-fatal: push delivery failure must not roll back a committed match.
      }
    }

    const emailJobs: Array<Promise<unknown>> = [];
    if (input.incomingEmail !== null) {
      emailJobs.push(
        this.mailer
          .sendMatchFoundNotification({
            to: input.incomingEmail,
            hostCity: input.hostCity,
            peerDisplayName: input.localBuddyDisplayName,
          })
          .catch(() => undefined),
      );
    }
    if (input.localBuddyEmail !== null) {
      emailJobs.push(
        this.mailer
          .sendMatchFoundNotification({
            to: input.localBuddyEmail,
            hostCity: input.hostCity,
            peerDisplayName: input.incomingDisplayName,
          })
          .catch(() => undefined),
      );
    }

    if (emailJobs.length > 0) {
      await Promise.all(emailJobs);
    }
  }
}
