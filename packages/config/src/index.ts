import { z } from 'zod';

const postgresUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value.startsWith('postgres://') || value.startsWith('postgresql://'),
    'DATABASE_URL must be a valid PostgreSQL connection URI.',
  )
  .refine((value) => {
    try {
      const parsed = new URL(value);
      const sslMode = parsed.searchParams.get('sslmode');
      return sslMode === null || sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full';
    } catch {
      return false;
    }
  }, 'DATABASE_URL must enforce SSL (sslmode=require or stricter) for AWS RDS.');

function isValidBase64Of32Bytes(value: string): boolean {
  // 32 bytes = 256 bits: 42 chars (252 bits) + 43rd char (4 data bits + 2 zero bits) + '='.
  // Base64 indices divisible by 4 (bottom 2 bits 00) are A,E,I,M,Q,U,Y,c,g,k,o,s,w,0,4,8.
  return /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(value);
}

const aes256KeyBase64Schema = z
  .string()
  .trim()
  .refine(
    isValidBase64Of32Bytes,
    'PHONE_ENCRYPTION_KEY_BASE64 must be standard base64 decoding to exactly 32 bytes (256-bit AES key).',
  );

export const apiEnvironment = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: postgresUrlSchema,
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  DATABASE_CA_CERT_PEM: z.string().min(1).optional(),
  DATABASE_CA_CERT_PATH: z.string().min(1).optional(),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:8081,http://127.0.0.1:8081,http://[::1]:8081,http://localhost:3001,http://127.0.0.1:3001,http://[::1]:3001'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters.'),
  JWT_ISSUER: z.string().min(1).default('erasmus-buddy-api'),
  JWT_AUDIENCE: z.string().min(1).default('erasmus-buddy-mobile'),
  JWT_ADMIN_AUDIENCE: z.string().min(1).default('erasmus-buddy-admin'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(900),
  JWT_ADMIN_TTL_SECONDS: z.coerce.number().int().min(300).max(28800).default(7200),
  ADMIN_COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) =>
      value === undefined ? undefined : value === 'true',
    ),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  PHONE_ENCRYPTION_KEY_BASE64: aes256KeyBase64Schema,
  STUDID_API_BASE_URL: z
    .url()
    .default('https://api.studid.io'),
  STUDID_SERVICE_NAME: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .default('erasmusa'),
  STUDID_CALLBACK_URL: z.url().optional(),
  STUDID_MOBILE_RETURN_URL: z
    .string()
    .trim()
    .min(1)
    .default('erasmusa://studid-callback'),
  STUDID_WEB_RETURN_URL: z
    .url()
    .default('http://localhost:8081/pending'),
  STUDID_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(30000)
    .default(8000),
  STUDID_ALLOW_MULTI_ACCOUNT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  SMTP_FROM: z.string().trim().min(1).default('erasmusa <no-reply@erasmusa.app>'),
  SAFETY_ALERT_EMAIL: z
    .string()
    .trim()
    .email()
    .default('safety@erasmusa.app'),
  PEXELS_API_KEY: z.string().trim().min(1).optional(),
  MASTER_TEST_LA_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  MASTER_TEST_LA_SHA256: z
    .string()
    .trim()
    .regex(
      /^[a-fA-F0-9]{64}$/,
      'MASTER_TEST_LA_SHA256 must be a 64-character SHA-256 hex digest.',
    )
    .optional()
    .transform((value) => (value ? value.toLowerCase() : undefined)),
});

export type ApiEnvironment = z.infer<typeof apiEnvironment>;
