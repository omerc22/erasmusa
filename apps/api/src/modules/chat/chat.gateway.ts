import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocket, WebSocketServer } from 'ws';
import {
  WsClientEventSchema,
  WsServerEventSchema,
  type ChatMessage,
  type WsServerEvent,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import { AuthRepository } from '../../db/repositories/auth.repository.js';
import { TokenService } from '../../security/tokens.js';
import { ChatService } from './chat.service.js';

interface HttpUpgradeServer {
  on(
    event: 'upgrade',
    listener: (
      request: IncomingMessage,
      socket: Duplex,
      head: Buffer,
    ) => void,
  ): void;
}

function extractWsToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(\S+)$/.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1];
    }
  }

  if (typeof req.url === 'string') {
    const parsedUrl = new URL(req.url, 'http://localhost');
    const queryToken = parsedUrl.searchParams.get('token');
    if (queryToken && queryToken.trim().length > 0) {
      return queryToken.trim();
    }
  }

  return null;
}

@Injectable()
export class ChatGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly socketsByUser = new Map<string, Set<WebSocket>>();

  constructor(
    @Inject(HttpAdapterHost)
    private readonly httpAdapterHost: HttpAdapterHost,
    @Inject(TokenService)
    private readonly tokenService: TokenService,
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
    @Inject(ChatService)
    private readonly chatService: ChatService,
  ) {}

  onApplicationBootstrap(): void {
    const httpServer = this.httpAdapterHost.httpAdapter?.getHttpServer() as
      | HttpUpgradeServer
      | undefined;

    if (!httpServer || typeof httpServer.on !== 'function') {
      return;
    }

    httpServer.on('upgrade', (request, socket, head) => {
      void this.handleUpgrade(request, socket, head);
    });
  }

  onModuleDestroy(): void {
    for (const userSockets of this.socketsByUser.values()) {
      for (const client of userSockets) {
        client.close(1001, 'Server shutting down');
      }
    }
    this.socketsByUser.clear();
    this.wss.close();
  }

  async handleUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname !== '/api/v1/ws/chat' && pathname !== '/ws/chat') {
      socket.destroy();
      return;
    }

    const token = extractWsToken(request);
    const payload =
      token !== null ? this.tokenService.verifyAccessToken(token) : null;
    if (payload === null) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const user = await this.authRepo.findUserById(payload.sub);
    if (
      user === null ||
      user.account_status === 'deleted' ||
      user.account_status === 'suspended'
    ) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.attachClient(user.id, ws);
    });
  }

  attachClient(userId: string, ws: WebSocket): void {
    const existing = this.socketsByUser.get(userId) ?? new Set<WebSocket>();
    existing.add(ws);
    this.socketsByUser.set(userId, existing);

    this.sendEvent(ws, { event: 'connected', userId });

    ws.on('message', (raw) => {
      void this.handleIncomingFrame(userId, ws, raw.toString());
    });

    ws.on('close', () => {
      const set = this.socketsByUser.get(userId);
      if (!set) {
        return;
      }
      set.delete(ws);
      if (set.size === 0) {
        this.socketsByUser.delete(userId);
      }
    });
  }

  async handleIncomingFrame(
    userId: string,
    ws: WebSocket,
    rawText: string,
  ): Promise<void> {
    let json: unknown;
    try {
      json = JSON.parse(rawText);
    } catch {
      this.sendEvent(ws, {
        event: 'error',
        code: 'INVALID_JSON',
        message: 'WebSocket frame must be valid JSON.',
      });
      return;
    }

    const parsed = WsClientEventSchema.safeParse(json);
    if (!parsed.success) {
      this.sendEvent(ws, {
        event: 'error',
        code: 'VALIDATION_ERROR',
        message: 'Invalid WebSocket event payload.',
      });
      return;
    }

    try {
      switch (parsed.data.event) {
        case 'ping': {
          this.sendEvent(ws, { event: 'pong' });
          return;
        }
        case 'join_match': {
          await this.chatService.assertActiveChatParticipant(
            parsed.data.matchId,
            userId,
          );
          this.sendEvent(ws, {
            event: 'joined_match',
            matchId: parsed.data.matchId,
          });
          return;
        }
        case 'send_message': {
          const result = await this.chatService.sendMessage(
            userId,
            parsed.data.matchId,
            parsed.data.payload,
          );
          this.broadcastNewMessage(result.participantUserIds, result.message);
          return;
        }
      }
    } catch (err) {
      if (err instanceof AppHttpException) {
        this.sendEvent(ws, {
          event: 'error',
          code: String(err.getStatus()),
          message: err.message,
        });
        return;
      }
      this.sendEvent(ws, {
        event: 'error',
        code: 'INTERNAL_ERROR',
        message: 'Unable to process chat event.',
      });
    }
  }

  broadcastNewMessage(
    participantUserIds: readonly [string, string],
    message: ChatMessage,
  ): void {
    const frame: WsServerEvent = { event: 'new_message', message };
    for (const participantId of participantUserIds) {
      const sockets = this.socketsByUser.get(participantId);
      if (!sockets) {
        continue;
      }
      for (const client of sockets) {
        this.sendEvent(client, frame);
      }
    }
  }

  private sendEvent(ws: WebSocket, event: WsServerEvent): void {
    if (ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const validated = WsServerEventSchema.parse(event);
    ws.send(JSON.stringify(validated));
  }
}
