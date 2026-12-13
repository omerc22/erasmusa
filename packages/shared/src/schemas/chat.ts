import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './primitives.js';

export const ChatMessageTypeSchema = z.enum(['text', 'location_share']);
export type ChatMessageType = z.infer<typeof ChatMessageTypeSchema>;

export const SharedChatLocationSchema = z.strictObject({
  label: z.string().min(1).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  expiresAt: IsoDateTimeSchema,
  isExpired: z.boolean(),
});
export type SharedChatLocation = z.infer<typeof SharedChatLocationSchema>;

export const ChatMessageSchema = z.strictObject({
  id: UuidSchema,
  matchId: UuidSchema,
  senderUserId: UuidSchema,
  messageType: ChatMessageTypeSchema,
  body: z.string().min(1).max(2000).nullable(),
  sharedLocation: SharedChatLocationSchema.nullable(),
  readAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const PaginatedMessagesQuerySchema = z.strictObject({
  cursor: IsoDateTimeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type PaginatedMessagesQuery = z.infer<
  typeof PaginatedMessagesQuerySchema
>;

export const PaginatedMessagesResponseSchema = z.strictObject({
  matchId: UuidSchema,
  messages: z.array(ChatMessageSchema),
  nextCursor: IsoDateTimeSchema.nullable(),
  hasMore: z.boolean(),
});
export type PaginatedMessagesResponse = z.infer<
  typeof PaginatedMessagesResponseSchema
>;

export const SendTextMessageRequestSchema = z.strictObject({
  messageType: z.literal('text'),
  body: z.string().trim().min(1).max(2000),
});
export type SendTextMessageRequest = z.infer<
  typeof SendTextMessageRequestSchema
>;

export const SendLocationMessageRequestSchema = z.strictObject({
  messageType: z.literal('location_share'),
  sharedLocationLabel: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  consentConfirmed: z.literal(true),
  ttlMinutes: z.number().int().min(5).max(120).default(30),
});
export type SendLocationMessageRequest = z.infer<
  typeof SendLocationMessageRequestSchema
>;

export const SendMessageRequestSchema = z.discriminatedUnion('messageType', [
  SendTextMessageRequestSchema,
  SendLocationMessageRequestSchema,
]);
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const SendMessageResponseSchema = z.strictObject({
  message: ChatMessageSchema,
});
export type SendMessageResponse = z.infer<typeof SendMessageResponseSchema>;

export const WsClientEventSchema = z.discriminatedUnion('event', [
  z.strictObject({
    event: z.literal('join_match'),
    matchId: UuidSchema,
  }),
  z.strictObject({
    event: z.literal('send_message'),
    matchId: UuidSchema,
    payload: SendMessageRequestSchema,
  }),
  z.strictObject({
    event: z.literal('ping'),
  }),
]);
export type WsClientEvent = z.infer<typeof WsClientEventSchema>;

export const WsServerEventSchema = z.discriminatedUnion('event', [
  z.strictObject({
    event: z.literal('connected'),
    userId: UuidSchema,
  }),
  z.strictObject({
    event: z.literal('joined_match'),
    matchId: UuidSchema,
  }),
  z.strictObject({
    event: z.literal('new_message'),
    message: ChatMessageSchema,
  }),
  z.strictObject({
    event: z.literal('error'),
    code: z.string(),
    message: z.string(),
  }),
  z.strictObject({
    event: z.literal('pong'),
  }),
]);
export type WsServerEvent = z.infer<typeof WsServerEventSchema>;
