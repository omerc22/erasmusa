import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  RegisterPushTokenRequestSchema,
  type RegisterPushTokenResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../../auth/jwt-auth.guard.js';
import { AppHttpException } from '../../common/app-error.js';
import { PushNotificationsService } from './notifications.service.js';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    @Inject(PushNotificationsService)
    private readonly notificationsService: PushNotificationsService,
  ) {}

  @Post('token')
  @HttpCode(HttpStatus.OK)
  async registerToken(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<RegisterPushTokenResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const validated = RegisterPushTokenRequestSchema.parse(body);
    return this.notificationsService.registerPushToken(
      principal.userId,
      validated,
    );
  }
}
