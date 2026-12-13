import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  CreateSafetyReportRequestSchema,
  TriggerSosRequestSchema,
  UnmatchBlockRequestSchema,
} from '@erasmus/shared';
import { AuthModule } from '../../auth/auth.module.js';
import { createZodBodyMiddleware } from '../../common/zod-validation.middleware.js';
import { SafetyRepository } from '../../db/repositories/safety.repository.js';
import { MailerService } from '../../lib/mailer.js';
import { SafetyController } from './safety.controller.js';
import { SafetyService } from './safety.service.js';

@Module({
  imports: [AuthModule],
  controllers: [SafetyController],
  providers: [SafetyRepository, MailerService, SafetyService],
  exports: [SafetyService, SafetyRepository],
})
export class SafetyModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(CreateSafetyReportRequestSchema))
      .forRoutes({ path: 'safety/report', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(UnmatchBlockRequestSchema))
      .forRoutes({ path: 'safety/unmatch-block', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(TriggerSosRequestSchema))
      .forRoutes({ path: 'safety/sos', method: RequestMethod.POST });
  }
}
