import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  CreateMatchRequestBodySchema,
  MatchDecisionRequestSchema,
  RegisterPushTokenRequestSchema,
} from '@erasmus/shared';
import { AuthModule } from '../../auth/auth.module.js';
import { createZodBodyMiddleware } from '../../common/zod-validation.middleware.js';
import { MatchingRepository } from '../../db/repositories/matching.repository.js';
import { MailerService } from '../../lib/mailer.js';
import { NotificationsController } from '../notifications/notifications.controller.js';
import {
  EXPO_PUSH_FETCH_TOKEN,
  PushNotificationsService,
} from '../notifications/notifications.service.js';
import { MatchingController } from './matching.controller.js';
import { MatchingService } from './matching.service.js';

@Module({
  imports: [AuthModule],
  controllers: [MatchingController, NotificationsController],
  providers: [
    MatchingRepository,
    MailerService,
    PushNotificationsService,
    MatchingService,
    {
      provide: EXPO_PUSH_FETCH_TOKEN,
      useValue: (url: string, init?: RequestInit) => fetch(url, init),
    },
  ],
  exports: [MatchingService, PushNotificationsService, MatchingRepository],
})
export class MatchingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(CreateMatchRequestBodySchema))
      .forRoutes({ path: 'matches/request', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(MatchDecisionRequestSchema))
      .forRoutes({
        path: 'matches/:matchId/decision',
        method: RequestMethod.POST,
      });

    consumer
      .apply(createZodBodyMiddleware(RegisterPushTokenRequestSchema))
      .forRoutes({ path: 'notifications/token', method: RequestMethod.POST });
  }
}
