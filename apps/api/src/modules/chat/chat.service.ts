import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  ChatMessageSchema,
  MatchesListResponseSchema,
  MatchListItemSchema,
  PaginatedMessagesResponseSchema,
  type ChatMessage,
  type MatchesListResponse,
  type PaginatedMessagesQuery,
  type PaginatedMessagesResponse,
  type SendMessageRequest,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import {
  ChatRepository,
  type MatchSecurityRow,
  type MessageRow,
} from '../../db/repositories/chat.repository.js';
import { toPrivacyFilteredMatchCard } from '../matching/matching.service.js';

const StoredLocationCoordsSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export function toChatMessageDto(
  row: MessageRow,
  nowMs: number = Date.now(),
): ChatMessage {
  if (row.message_type === 'location_share') {
    let lat = 0;
    let lng = 0;
    if (row.body !== null) {
      try {
        const parsed = StoredLocationCoordsSchema.safeParse(
          JSON.parse(row.body),
        );
        if (parsed.success) {
          lat = parsed.data.lat;
          lng = parsed.data.lng;
        }
      } catch {
        // Ignore malformed legacy body; keep coordinates zeroed and mark expired.
      }
    }
    const expiresAt = row.location_expires_at ?? row.created_at;
    const isExpired = expiresAt.getTime() <= nowMs;

    return ChatMessageSchema.parse({
      id: row.id,
      matchId: row.match_id,
      senderUserId: row.sender_user_id,
      messageType: 'location_share',
      body: null,
      sharedLocation: {
        label: row.shared_location_label ?? 'Shared location',
        lat: isExpired ? 0 : lat,
        lng: isExpired ? 0 : lng,
        expiresAt: expiresAt.toISOString(),
        isExpired,
      },
      readAt: row.read_at ? row.read_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
    });
  }

  return ChatMessageSchema.parse({
    id: row.id,
    matchId: row.match_id,
    senderUserId: row.sender_user_id,
    messageType: 'text',
    body: row.body,
    sharedLocation: null,
    readAt: row.read_at ? row.read_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  });
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(ChatRepository)
    private readonly chatRepo: ChatRepository,
  ) {}

  async assertActiveChatParticipant(
    matchId: string,
    userId: string,
  ): Promise<MatchSecurityRow> {
    const match = await this.chatRepo.findMatchWithSecurity(matchId);
    if (match === null) {
      throw new AppHttpException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Match not found.',
      );
    }

    const isParticipant =
      match.incoming_user_id === userId || match.local_buddy_user_id === userId;
    if (!isParticipant) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'You are not a participant in this match.',
      );
    }

    if (match.is_blocked_or_banned) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Chat is unavailable due to a safety block or ban.',
      );
    }

    if (match.status !== 'accepted_mutual') {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Chat unlocks only after both matched users accept.',
      );
    }

    return match;
  }

  async listMatches(userId: string): Promise<MatchesListResponse> {
    const bundles = await this.chatRepo.listMatchesForUser(userId);
    const items = bundles.map((bundle) =>
      MatchListItemSchema.parse({
        match: toPrivacyFilteredMatchCard(
          bundle.match,
          userId,
          bundle.viewer,
          bundle.peer,
        ),
        lastMessagePreview: bundle.lastMessagePreview,
        lastMessageAt: bundle.lastMessageAt
          ? bundle.lastMessageAt.toISOString()
          : null,
        unreadCount: bundle.unreadCount,
      }),
    );

    return MatchesListResponseSchema.parse({ matches: items });
  }

  async getMessages(
    userId: string,
    matchId: string,
    query: PaginatedMessagesQuery,
  ): Promise<PaginatedMessagesResponse> {
    await this.assertActiveChatParticipant(matchId, userId);

    const { rows, hasMore } = await this.chatRepo.findMessagesPage(
      matchId,
      query.limit,
      query.cursor,
    );

    await this.chatRepo.markMessagesRead(matchId, userId);

    const messages = rows.map((row) => toChatMessageDto(row));
    const oldest = messages[0];

    return PaginatedMessagesResponseSchema.parse({
      matchId,
      messages,
      nextCursor: hasMore && oldest ? oldest.createdAt : null,
      hasMore,
    });
  }

  async sendMessage(
    userId: string,
    matchId: string,
    payload: SendMessageRequest,
  ): Promise<{
    readonly message: ChatMessage;
    readonly participantUserIds: readonly [string, string];
  }> {
    const match = await this.assertActiveChatParticipant(matchId, userId);

    const inserted =
      payload.messageType === 'text'
        ? await this.chatRepo.insertMessage({
            matchId,
            senderUserId: userId,
            messageType: 'text',
            body: payload.body,
            sharedLocationLabel: null,
            locationConsentConfirmed: false,
            locationExpiresAt: null,
          })
        : await this.chatRepo.insertMessage({
            matchId,
            senderUserId: userId,
            messageType: 'location_share',
            body: JSON.stringify({
              lat: Number(payload.lat.toFixed(5)),
              lng: Number(payload.lng.toFixed(5)),
            }),
            sharedLocationLabel: payload.sharedLocationLabel,
            locationConsentConfirmed: true,
            locationExpiresAt: new Date(
              Date.now() + payload.ttlMinutes * 60_000,
            ),
          });

    return {
      message: toChatMessageDto(inserted),
      participantUserIds: [match.incoming_user_id, match.local_buddy_user_id],
    };
  }
}
