import 'reflect-metadata';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type Express } from 'express';
import { NestFactory } from '@nestjs/core';
import { apiEnvironment } from '@erasmus/config';
import { AppModule } from './app.module.js';
import { DB_MANAGER_TOKEN } from './db/rds-pool.js';
import type { DbTransactionManager } from './db/types.js';
import { registerRootHealthRoute } from './health/root-health.js';
import { resolveDefaultCityPhotosDir } from './modules/cities/city-photo.service.js';
import {
  applyHttpSecurityHardening,
  isOriginAllowed,
} from './security/http-hardening.js';

function loadEnvFiles(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
  ];

  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }

  // Support shorthand aliases documented in deployment configs.
  if (!process.env.JWT_ACCESS_SECRET && process.env.JWT_SECRET) {
    process.env.JWT_ACCESS_SECRET = process.env.JWT_SECRET;
  }
  if (
    !process.env.PHONE_ENCRYPTION_KEY_BASE64 &&
    process.env.PHONE_ENCRYPTION_KEY
  ) {
    process.env.PHONE_ENCRYPTION_KEY_BASE64 = process.env.PHONE_ENCRYPTION_KEY;
  }
}

async function bootstrap() {
  loadEnvFiles();

  const parsedEnv = apiEnvironment.safeParse(process.env);
  if (!parsedEnv.success) {
    const missingFields = parsedEnv.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('\n  - ');
    process.stderr.write(
      `Invalid or missing environment configuration in .env:\n  - ${missingFields}\n`,
    );
    process.exit(1);
  }

  const config = parsedEnv.data;
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredOrigins = config.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const app = await NestFactory.create(AppModule.forRoot(config), {
    logger: ['error', 'warn'],
  });
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  expressApp.set('trust proxy', 1);
  applyHttpSecurityHardening(expressApp);

  const cityPhotosDir = resolveDefaultCityPhotosDir();
  mkdirSync(cityPhotosDir, { recursive: true });
  expressApp.use(
    '/static/city-photos',
    express.static(cityPhotosDir, {
      maxAge: '365d',
      immutable: true,
      etag: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  const avatarsDir = resolve(process.cwd(), 'uploads/avatars');
  mkdirSync(avatarsDir, { recursive: true });
  expressApp.use(
    '/static/avatars',
    express.static(avatarsDir, {
      maxAge: '1d',
      etag: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  const dbManager = app.get<DbTransactionManager>(DB_MANAGER_TOKEN);
  registerRootHealthRoute(expressApp, dbManager);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (
        isOriginAllowed(origin, {
          configuredOrigins,
          isProduction,
        })
      ) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  try {
    await app.listen(config.PORT, '::');
    process.stdout.write(
      `Erasmus Buddy API listening (IPv6 + IPv4 dual-stack) on port ${config.PORT} (http://[::1]:${config.PORT}/api/v1 & http://127.0.0.1:${config.PORT}/api/v1)\n`,
    );
  } catch {
    await app.listen(config.PORT, '0.0.0.0');
    process.stdout.write(
      `Erasmus Buddy API listening at http://127.0.0.1:${config.PORT}/api/v1\n`,
    );
  }
}

bootstrap().catch(() => {
  process.stderr.write('API startup failed.\n');
  process.exit(1);
});
