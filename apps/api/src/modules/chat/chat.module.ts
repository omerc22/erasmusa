import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { ChatRepository } from '../../db/repositories/chat.repository.js';
import { ChatController } from './chat.controller.js';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ChatController],
  providers: [ChatRepository, ChatService, ChatGateway],
  exports: [ChatService, ChatGateway],
})
export class ChatModule {}
