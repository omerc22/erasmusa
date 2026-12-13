import {
  Controller,
  type DynamicModule,
  Get,
  Global,
  HttpStatus,
  Inject,
  Module,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { ApiEnvironment } from '@erasmus/config';
import { healthResponse } from '@erasmus/contracts';
import { AuthModule } from './auth/auth.module.js';
import { AppHttpException } from './common/app-error.js';
import { StructuredExceptionFilter } from './common/structured-exception.filter.js';
import {
  API_CONFIG_TOKEN,
  DB_MANAGER_TOKEN,
  RdsDatabaseService,
} from './db/rds-pool.js';
import type { DbTransactionManager } from './db/types.js';
import { MailerService } from './lib/mailer.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { ChatModule } from './modules/chat/chat.module.js';
import { CitiesModule } from './modules/cities/cities.module.js';
import { MatchingModule } from './modules/matching/matching.module.js';
import { RatingsModule } from './modules/ratings/ratings.module.js';
import { SafetyModule } from './modules/safety/safety.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { RuntimeSettingsService } from './onboarding/runtime-settings.service.js';
import { ProfileModule } from './profile/profile.module.js';
import { UniversitiesModule } from './universities/universities.module.js';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB_MANAGER_TOKEN)
    private readonly db: DbTransactionManager,
  ) {}

  @Get()
  get() {
    return healthResponse.parse({ status: 'ok' });
  }

  @Get('db')
  async getDbHealth() {
    try {
      await this.db.query('SELECT 1 AS ok');
      return { status: 'ok' as const, database: 'connected' as const };
    } catch {
      throw new AppHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'Database connection check failed. Verify DATABASE_URL, AWS RDS Security Group, and RDS CA certificate.',
      );
    }
  }
}

@Global()
@Module({})
export class DatabaseModule {
  static forRoot(config: ApiEnvironment): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: API_CONFIG_TOKEN,
          useValue: config,
        },
        RdsDatabaseService,
        RuntimeSettingsService,
        {
          provide: DB_MANAGER_TOKEN,
          useExisting: RdsDatabaseService,
        },
      ],
      exports: [
        API_CONFIG_TOKEN,
        DB_MANAGER_TOKEN,
        RdsDatabaseService,
        RuntimeSettingsService,
      ],
    };
  }
}

@Module({})
export class AppModule {
  static forRoot(config: ApiEnvironment): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config),
        AuthModule,
        OnboardingModule,
        ProfileModule,
        MatchingModule,
        ChatModule,
        CitiesModule,
        SafetyModule,
        RatingsModule,
        AdminModule,
        UniversitiesModule,
      ],
      controllers: [HealthController],
      providers: [
        MailerService,
        {
          provide: APP_FILTER,
          useClass: StructuredExceptionFilter,
        },
      ],
    };
  }
}
