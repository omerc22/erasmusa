import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  LaConfirmRequestSchema,
  StudidStartRequestSchema,
  UpdateRoleRequestSchema,
} from '@erasmus/shared';
import { AuthModule } from '../auth/auth.module.js';
import { createZodBodyMiddleware } from '../common/zod-validation.middleware.js';
import { OnboardingRepository } from '../db/repositories/onboarding.repository.js';
import { StudidSecretCryptoService } from '../verification/secret-token-crypto.js';
import {
  STUDID_HTTP_FETCH_TOKEN,
  StudidProxyClient,
} from '../verification/studid.client.js';
import { StudidController } from '../verification/studid.controller.js';
import { StudidVerificationService } from '../verification/studid.service.js';
import {
  LaPdfParserService,
  PDF_TEXT_EXTRACTOR_PORT,
  PdfParseTextExtractor,
} from './la-pdf-parser.js';
import { OnboardingController } from './onboarding.controller.js';
import { OnboardingService } from './onboarding.service.js';

@Module({
  imports: [AuthModule],
  controllers: [StudidController, OnboardingController],
  providers: [
    OnboardingRepository,
    StudidSecretCryptoService,
    StudidProxyClient,
    StudidVerificationService,
    LaPdfParserService,
    OnboardingService,
    {
      provide: STUDID_HTTP_FETCH_TOKEN,
      useValue: (url: string, init?: RequestInit) => fetch(url, init),
    },
    {
      provide: PDF_TEXT_EXTRACTOR_PORT,
      useClass: PdfParseTextExtractor,
    },
  ],
  exports: [StudidVerificationService, OnboardingService, OnboardingRepository],
})
export class OnboardingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(UpdateRoleRequestSchema))
      .forRoutes({ path: 'onboarding/role', method: RequestMethod.PATCH });

    consumer
      .apply(createZodBodyMiddleware(LaConfirmRequestSchema))
      .forRoutes({
        path: 'onboarding/learning-agreement/confirm',
        method: RequestMethod.POST,
      });

    consumer
      .apply(createZodBodyMiddleware(StudidStartRequestSchema))
      .forRoutes({
        path: 'verification/studid/start',
        method: RequestMethod.POST,
      });
  }
}
