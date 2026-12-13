import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  ProfileOnboardingRequestSchema,
  ProfileUpdateRequestSchema,
  UpdateConsentsRequestSchema,
} from '@erasmus/shared';
import { AuthModule } from '../auth/auth.module.js';
import { createZodBodyMiddleware } from '../common/zod-validation.middleware.js';
import { ProfileRepository } from '../db/repositories/profile.repository.js';
import { RatingsModule } from '../modules/ratings/ratings.module.js';
import {
  AVATAR_STORAGE_PORT,
  AvatarSanitizerService,
  LocalAvatarStorageService,
} from './avatar-sanitizer.js';
import { ConsentsController } from './consents.controller.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [AuthModule, RatingsModule],
  controllers: [ProfileController, ConsentsController],
  providers: [
    ProfileRepository,
    AvatarSanitizerService,
    ProfileService,
    {
      provide: AVATAR_STORAGE_PORT,
      useClass: LocalAvatarStorageService,
    },
  ],
  exports: [ProfileService, ProfileRepository],
})
export class ProfileModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(ProfileOnboardingRequestSchema))
      .forRoutes({ path: 'profile/onboarding', method: RequestMethod.PUT });

    consumer
      .apply(createZodBodyMiddleware(ProfileUpdateRequestSchema))
      .forRoutes({ path: 'profile', method: RequestMethod.PATCH });

    consumer
      .apply(createZodBodyMiddleware(UpdateConsentsRequestSchema))
      .forRoutes({ path: 'consents', method: RequestMethod.PATCH });
  }
}
