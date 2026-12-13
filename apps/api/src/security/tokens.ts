import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import type { ApiEnvironment } from '@erasmus/config';
import {
  AccessTokenPayloadSchema,
  AdminAccessTokenPayloadSchema,
  type AccessTokenPayload,
  type AdminAccessTokenPayload,
  type UserRole,
} from '@erasmus/shared';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

export interface SignedAccessToken {
  readonly accessToken: string;
  readonly expiresInSeconds: number;
}

export interface GeneratedRefreshToken {
  readonly rawToken: string;
  readonly tokenHash: Buffer;
  readonly expiresAt: Date;
}

@Injectable()
export class TokenService {
  constructor(
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
  ) {}

  signAccessToken(userId: string, role: UserRole | null): SignedAccessToken {
    const expiresInSeconds = this.config.JWT_ACCESS_TTL_SECONDS;
    const accessToken = jwt.sign(
      { role },
      this.config.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        subject: userId,
        issuer: this.config.JWT_ISSUER,
        audience: this.config.JWT_AUDIENCE,
        jwtid: randomUUID(),
        expiresIn: expiresInSeconds,
      },
    );

    return { accessToken, expiresInSeconds };
  }

  verifyAccessToken(token: string): AccessTokenPayload | null {
    try {
      const decoded = jwt.verify(token, this.config.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: this.config.JWT_ISSUER,
        audience: this.config.JWT_AUDIENCE,
      });

      const parsed = AccessTokenPayloadSchema.safeParse(decoded);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  signAdminAccessToken(adminUserId: string): SignedAccessToken {
    const expiresInSeconds = this.config.JWT_ADMIN_TTL_SECONDS;
    const accessToken = jwt.sign(
      { scope: 'admin' },
      this.config.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        subject: adminUserId,
        issuer: this.config.JWT_ISSUER,
        audience: this.config.JWT_ADMIN_AUDIENCE,
        jwtid: randomUUID(),
        expiresIn: expiresInSeconds,
      },
    );

    return { accessToken, expiresInSeconds };
  }

  verifyAdminAccessToken(token: string): AdminAccessTokenPayload | null {
    try {
      const decoded = jwt.verify(token, this.config.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: this.config.JWT_ISSUER,
        audience: this.config.JWT_ADMIN_AUDIENCE,
      });

      const parsed = AdminAccessTokenPayloadSchema.safeParse(decoded);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  generateRefreshToken(now: Date = new Date()): GeneratedRefreshToken {
    const rawToken = randomBytes(48).toString('base64url');
    const tokenHash = this.hashRefreshToken(rawToken);
    const expiresAt = new Date(
      now.getTime() + this.config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    return { rawToken, tokenHash, expiresAt };
  }

  hashRefreshToken(rawToken: string): Buffer {
    return createHash('sha256').update(rawToken, 'utf8').digest();
  }
}
