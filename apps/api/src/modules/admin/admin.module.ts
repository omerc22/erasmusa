import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  AdminBanUserRequestSchema,
  AdminCreateFlagRequestSchema,
  AdminLoginRequestSchema,
  AdminUpdateReportRequestSchema,
  AdminUpdateRuntimeSettingsRequestSchema,
  AdminUpdateSosStatusRequestSchema,
} from '@erasmus/shared';
import { AuthModule } from '../../auth/auth.module.js';
import { createZodBodyMiddleware } from '../../common/zod-validation.middleware.js';
import { AdminRepository } from '../../db/repositories/admin.repository.js';
import { PasswordService } from '../../security/password.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import {
  AdminAnalyticsController,
  AdminAuthController,
  AdminModerationController,
  AdminSettingsController,
  AdminSosController,
} from './admin.controllers.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [AuthModule],
  controllers: [
    AdminAuthController,
    AdminModerationController,
    AdminSosController,
    AdminAnalyticsController,
    AdminSettingsController,
  ],
  providers: [AdminRepository, PasswordService, AdminAuthGuard, AdminService],
  exports: [AdminService, AdminRepository, AdminAuthGuard],
})
export class AdminModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(AdminLoginRequestSchema))
      .forRoutes({ path: 'admin/auth/login', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(AdminUpdateReportRequestSchema))
      .forRoutes({
        path: 'admin/moderation/reports/:id',
        method: RequestMethod.PATCH,
      });

    consumer
      .apply(createZodBodyMiddleware(AdminCreateFlagRequestSchema))
      .forRoutes({
        path: 'admin/moderation/users/:userId/flag',
        method: RequestMethod.POST,
      });

    consumer
      .apply(createZodBodyMiddleware(AdminBanUserRequestSchema))
      .forRoutes({
        path: 'admin/moderation/users/:userId/ban',
        method: RequestMethod.POST,
      });

    consumer
      .apply(createZodBodyMiddleware(AdminUpdateSosStatusRequestSchema))
      .forRoutes({
        path: 'admin/sos/:alertId',
        method: RequestMethod.PATCH,
      });

    consumer
      .apply(createZodBodyMiddleware(AdminUpdateRuntimeSettingsRequestSchema))
      .forRoutes({
        path: 'admin/settings',
        method: RequestMethod.PATCH,
      });
  }
}
