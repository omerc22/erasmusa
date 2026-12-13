import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import {
  LoginRequestSchema,
  LogoutRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
} from '@erasmus/shared';
import { createZodBodyMiddleware } from '../common/zod-validation.middleware.js';
import { AuthRepository } from '../db/repositories/auth.repository.js';
import { MailerService } from '../lib/mailer.js';
import { PasswordService } from '../security/password.js';
import { PhoneEncryptionService } from '../security/phone-crypto.js';
import {
  LocalObjectStorageService,
  OBJECT_STORAGE_PORT,
} from '../security/storage.port.js';
import { TokenService } from '../security/tokens.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthRepository,
    MailerService,
    PasswordService,
    PhoneEncryptionService,
    TokenService,
    JwtAuthGuard,
    AuthService,
    {
      provide: OBJECT_STORAGE_PORT,
      useClass: LocalObjectStorageService,
    },
  ],
  exports: [
    AuthService,
    AuthRepository,
    JwtAuthGuard,
    PhoneEncryptionService,
    TokenService,
  ],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(createZodBodyMiddleware(RegisterRequestSchema))
      .forRoutes({ path: 'auth/register', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(LoginRequestSchema))
      .forRoutes({ path: 'auth/login', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(RefreshRequestSchema))
      .forRoutes({ path: 'auth/refresh', method: RequestMethod.POST });

    consumer
      .apply(createZodBodyMiddleware(LogoutRequestSchema))
      .forRoutes({ path: 'auth/logout', method: RequestMethod.POST });
  }
}
