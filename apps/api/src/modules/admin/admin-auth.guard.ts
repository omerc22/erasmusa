import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppHttpException } from '../../common/app-error.js';
import { AuthRepository } from '../../db/repositories/auth.repository.js';
import { TokenService } from '../../security/tokens.js';

export const ADMIN_SESSION_COOKIE_NAME = 'erasmusa_admin_session';

export interface AuthenticatedAdminPrincipal {
  readonly adminId: string;
  readonly email: string;
  readonly tokenId: string;
}

const ADMIN_PRINCIPAL_SYMBOL = Symbol('ERASMUS_ADMIN_PRINCIPAL');

type RequestWithAdminPrincipal = Request & {
  [ADMIN_PRINCIPAL_SYMBOL]?: AuthenticatedAdminPrincipal;
};

export function getAuthenticatedAdminPrincipal(
  request: Request,
): AuthenticatedAdminPrincipal | null {
  return (request as RequestWithAdminPrincipal)[ADMIN_PRINCIPAL_SYMBOL] ?? null;
}

export function extractCookieValue(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (typeof cookieHeader !== 'string' || cookieHeader.trim().length === 0) {
    return null;
  }

  const segments = cookieHeader.split(';');
  for (const segment of segments) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    if (name !== cookieName) {
      continue;
    }
    const rawValue = segment.slice(eqIndex + 1).trim();
    if (rawValue.length === 0) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

/**
 * Enforces strict admin RBAC on every `/api/v1/admin/*` route:
 * - Reads the HTTP-only `erasmusa_admin_session` cookie.
 * - Rejects standard student Bearer tokens with `403 Forbidden`.
 * - Re-verifies `core.users.is_admin = TRUE` and active status in RDS.
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    @Inject(TokenService)
    private readonly tokenService: TokenService,
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithAdminPrincipal>();

    const adminCookieToken = extractCookieValue(
      request.headers.cookie,
      ADMIN_SESSION_COOKIE_NAME,
    );

    if (adminCookieToken === null) {
      // Standard student Bearer token attempting to access admin routes -> explicit 403 Forbidden
      const authHeader = request.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
        const bearerMatch = /^Bearer\s+(\S+)$/.exec(authHeader.trim());
        if (
          bearerMatch?.[1] &&
          this.tokenService.verifyAccessToken(bearerMatch[1]) !== null
        ) {
          throw new AppHttpException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'Administrator privileges are required.',
          );
        }
      }

      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const payload = this.tokenService.verifyAdminAccessToken(adminCookieToken);
    if (payload === null) {
      // If someone stuffed a student JWT into the admin cookie, deny with 403
      if (this.tokenService.verifyAccessToken(adminCookieToken) !== null) {
        throw new AppHttpException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Administrator privileges are required.',
        );
      }

      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin session is invalid or has expired.',
      );
    }

    const user = await this.authRepo.findUserById(payload.sub);
    if (user === null || user.account_status === 'deleted' || user.email === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin account is unavailable.',
      );
    }

    if (!user.is_admin) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Administrator privileges are required.',
      );
    }

    if (
      user.account_status === 'banned' ||
      user.account_status === 'suspended'
    ) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This administrator account is currently restricted.',
      );
    }

    request[ADMIN_PRINCIPAL_SYMBOL] = {
      adminId: user.id,
      email: user.email,
      tokenId: payload.jti,
    };

    return true;
  }
}
