import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  PaginatedMessagesQuerySchema,
  SendMessageRequestSchema,
  SendMessageResponseSchema,
  UuidSchema,
  type MatchesListResponse,
  type PaginatedMessagesResponse,
  type SendMessageResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../../auth/jwt-auth.guard.js';
import { AppHttpException } from '../../common/app-error.js';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

@Controller('matches')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(
    @Inject(ChatService)
    private readonly chatService: ChatService,
    @Inject(ChatGateway)
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async listMatches(@Req() req: Request): Promise<MatchesListResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    return this.chatService.listMatches(principal.userId);
  }

  @Get(':matchId/messages')
  @HttpCode(HttpStatus.OK)
  async getMessages(
    @Req() req: Request,
    @Param('matchId') rawMatchId: string,
    @Query() rawQuery: unknown,
  ): Promise<PaginatedMessagesResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsedId = UuidSchema.safeParse(rawMatchId);
    if (!parsedId.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid matchId parameter.',
      );
    }

    const query = PaginatedMessagesQuerySchema.parse(rawQuery ?? {});
    return this.chatService.getMessages(
      principal.userId,
      parsedId.data,
      query,
    );
  }

  @Post(':matchId/messages')
  @HttpCode(HttpStatus.CREATED)
  async sendMessage(
    @Req() req: Request,
    @Param('matchId') rawMatchId: string,
    @Body() body: unknown,
  ): Promise<SendMessageResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsedId = UuidSchema.safeParse(rawMatchId);
    if (!parsedId.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid matchId parameter.',
      );
    }

    const payload = SendMessageRequestSchema.parse(body);
    const result = await this.chatService.sendMessage(
      principal.userId,
      parsedId.data,
      payload,
    );
    this.chatGateway.broadcastNewMessage(
      result.participantUserIds,
      result.message,
    );

    return SendMessageResponseSchema.parse({ message: result.message });
  }
}
