import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '@erasmus/shared';
import { AppHttpException } from '../common/app-error.js';
import { AuthRepository } from '../db/repositories/auth.repository.js';
import { TokenService } from '../security/tokens.js';

export interface AuthenticatedPrincipal {
  readonly userId: string;
  readonly role: UserRole | null;
}

const requestPrincipals = new WeakMap<Request, AuthenticatedPrincipal>();

export function getAuthenticatedPrincipal(
  req: Request,
): AuthenticatedPrincipal | null {
  return requestPrincipals.get(req) ?? null;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/.exec(header.trim());
  return match?.[1] ?? null;
}

/**
 * Zero-trust JWT Access Token Guard:
 * 1. Verifies HS256 signature, issuer, audience, and expiry with Zod claim validation.
 * 2. Re-checks live user status in `core.users` so deleted/banned/suspended accounts
 *    immediately receive 401/403 even before a 15m JWT expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(TokenService)
    private readonly tokenService: TokenService,
    @Inject(AuthRepository)
    private readonly authRepo: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const rawToken = extractBearerToken(req);

    if (rawToken === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Missing or invalid authorization header.',
      );
    }

    const payload = this.tokenService.verifyAccessToken(rawToken);
    if (payload === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Access token is invalid or has expired.',
      );
    }

    const user = await this.authRepo.findUserById(payload.sub);
    if (user === null || user.account_status === 'deleted') {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Account session is no longer valid.',
      );
    }

    if (
      user.account_status === 'banned' ||
      user.account_status === 'suspended'
    ) {
      throw new AppHttpException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_RESTRICTED',
        'This account is currently restricted.',
      );
    }

    requestPrincipals.set(req, {
      userId: user.id,
      role: user.role,
    });

    return true;
  }
}
