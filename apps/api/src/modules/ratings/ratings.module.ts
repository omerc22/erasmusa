import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { CreateBuddyRatingRequestSchema } from '@erasmus/shared';
import { AuthModule } from '../../auth/auth.module.js';
import { createZodBodyMiddleware } from '../../common/zod-validation.middleware.js';
import { RatingsRepository } from '../../db/repositories/ratings.repository.js';
import {
  MatchHistoryController,
  RatingsController,
} from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';

@Module({
  imports: [AuthModule],
  controllers: [RatingsController, MatchHistoryController],
  providers: [RatingsRepository, RatingsService],
  exports: [RatingsService, RatingsRepository],
})
export class RatingsModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(CreateBuddyRatingRequestSchema))
      .forRoutes({ path: 'ratings', method: RequestMethod.POST });
  }
}
