import type { Express, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';

export interface CorsAllowlistOptions {
  readonly configuredOrigins: readonly string[];
  readonly isProduction: boolean;
}

const LOCAL_DEV_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|\[[0-9a-f:]+\])(:\d+)?$/i;

const DEV_TUNNEL_ORIGIN_RE =
  /^https:\/\/[a-z0-9-]+\.(trycloudflare\.com|exp\.direct)$/i;

/**
 * Strict CORS allowlist evaluator:
 * - Production: ONLY explicitly configured origins (never wildcard `*` or local dev hosts).
 * - Development: configured origins plus localhost/LAN/Expo dev tunnels.
 */
export function isOriginAllowed(
  origin: string | undefined,
  options: CorsAllowlistOptions,
): boolean {
  if (origin === undefined) {
    return true;
  }

  const cleanConfigured = options.configuredOrigins
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item !== '*');

  if (cleanConfigured.includes(origin)) {
    return true;
  }

  if (options.isProduction) {
    return false;
  }

  return (
    LOCAL_DEV_ORIGIN_RE.test(origin) || DEV_TUNNEL_ORIGIN_RE.test(origin)
  );
}

function createApiRateLimiter(maxRequests: number, windowMs: number): RequestHandler {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS',
    message: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment and try again.',
    },
  });
}

/**
 * Applies Helmet security headers and targeted express-rate-limit policies
 * across authentication, Studid verification, SOS, and admin login endpoints.
 */
export function applyHttpSecurityHardening(expressApp: Express): void {
  expressApp.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: {
        maxAge: 31_536_000,
        includeSubDomains: true,
      },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  const fifteenMinutesMs = 15 * 60 * 1000;

  expressApp.use('/api/v1/auth', createApiRateLimiter(30, fifteenMinutesMs));
  expressApp.use(
    '/api/v1/verification/studid/start',
    createApiRateLimiter(20, fifteenMinutesMs),
  );
  expressApp.use(
    '/api/v1/verification/studid/status',
    createApiRateLimiter(180, fifteenMinutesMs),
  );
  expressApp.use(
    '/api/v1/safety/sos',
    createApiRateLimiter(10, fifteenMinutesMs),
  );
  expressApp.use(
    '/api/v1/admin/auth/login',
    createApiRateLimiter(10, fifteenMinutesMs),
  );
}
