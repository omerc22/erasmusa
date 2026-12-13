import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  StudidCallbackQuerySchema,
  StudidStartRequestSchema,
  StudidStatusQuerySchema,
  type StudidCallbackResponse,
  type StudidStartResponse,
  type StudidStatusResponse,
} from '@erasmus/shared';
import {
  getAuthenticatedPrincipal,
  JwtAuthGuard,
} from '../auth/jwt-auth.guard.js';
import { AppHttpException } from '../common/app-error.js';
import { formatZodFieldErrors } from '../common/zod-validation.middleware.js';
import { StudidVerificationService } from './studid.service.js';

function prefersJsonResponse(req: Request): boolean {
  const accept = req.headers.accept ?? '';
  return (
    accept.includes('application/json') && !accept.includes('text/html')
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderWebCallbackCompletionHtml(
  payload: StudidCallbackResponse,
): string {
  const verified = payload.is_student_verified;
  const accent = verified ? '#1F8A70' : '#E06D53';
  const tint = verified ? '#E2F5F0' : '#FCECE8';
  const statusLabel = verified ? 'VERIFIED STUDENT' : 'VERIFICATION INCOMPLETE';
  const heading = verified
    ? 'University verification complete'
    : 'Verification could not be completed';
  const institutionLine =
    payload.university_name !== null
      ? `<p class="inst">${escapeHtml(payload.university_name)}</p>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Erasmus Buddy — Studid Verification</title>
  <style>
    body {
      margin: 0;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #F4F7FA;
      color: #0F1B2D;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 460px;
      background: #FFFFFF;
      border: 1px solid #D8E2EE;
      border-radius: 4px;
      padding: 24px;
    }
    .badge {
      display: inline-block;
      font-family: "JetBrains Mono", monospace;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: ${accent};
      background: ${tint};
      border: 1px solid ${accent};
      border-radius: 2px;
      padding: 3px 8px;
      margin-bottom: 12px;
    }
    h1 {
      font-size: 20px;
      line-height: 26px;
      margin: 0 0 8px 0;
    }
    .inst {
      font-size: 15px;
      font-weight: 600;
      margin: 0 0 8px 0;
    }
    .msg {
      font-size: 14px;
      line-height: 20px;
      color: #4E627C;
      margin: 0 0 16px 0;
    }
    .hint {
      font-size: 13px;
      line-height: 18px;
      color: #0F1B2D;
      padding-top: 12px;
      border-top: 1px solid #D8E2EE;
      margin: 0 0 12px 0;
    }
    .attr {
      font-size: 11px;
      color: #4E627C;
      margin: 0;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">${statusLabel}</div>
    <h1>${escapeHtml(heading)}</h1>
    ${institutionLine}
    <p class="msg">${escapeHtml(payload.message)}</p>
    <p class="hint">You can close this tab and return to your open Erasmus Buddy window—it updates automatically.</p>
    <p class="attr">${escapeHtml(payload.attribution)}</p>
  </main>
  <script>
    (function () {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.focus();
        }
      } catch (_) {}
      setTimeout(function () {
        try { window.close(); } catch (_) {}
      }, 900);
    })();
  </script>
</body>
</html>`;
}

function resolveRequestOrigin(req: Request): string | undefined {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto;
  const proto = rawProto?.split(',')[0]?.trim() || req.protocol || 'http';

  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost ?? req.headers.host;
  const host = rawHost?.split(',')[0]?.trim();

  if (!host) {
    return undefined;
  }
  return `${proto}://${host}`;
}

@Controller('verification/studid')
export class StudidController {
  constructor(
    @Inject(StudidVerificationService)
    private readonly studidService: StudidVerificationService,
  ) {}

  @Post('start')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async start(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<StudidStartResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    const validated = StudidStartRequestSchema.parse(body ?? {});
    return this.studidService.start(
      principal.userId,
      validated,
      resolveRequestOrigin(req),
    );
  }

  /**
   * Browser callback endpoint hit by Studid after university SAML SSO login.
   * - JSON clients (`Accept: application/json`): returns structured JSON.
   * - Mobile browsers (`ios` / `android`): redirects (`302`) to `erasmus-buddy://studid-callback`.
   * - Web popup tab (`web`): renders a clean completion page that auto-closes back to
   *   the active Erasmus Buddy tab (preserving in-memory SecureStore session state).
   */
  @Get('callback')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  async callback(
    @Query() rawQuery: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const parsedQuery = StudidCallbackQuerySchema.safeParse(rawQuery);
    if (!parsedQuery.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid Studid callback parameters.',
        formatZodFieldErrors(parsedQuery.error),
      );
    }

    const { payload, targetPlatform } = await this.studidService.handleCallback(
      parsedQuery.data,
    );

    if (prefersJsonResponse(req)) {
      res.status(HttpStatus.OK).json(payload);
      return;
    }

    if (targetPlatform === 'web') {
      res
        .status(HttpStatus.OK)
        .type('text/html; charset=utf-8')
        .send(renderWebCallbackCompletionHtml(payload));
      return;
    }

    const clientTarget = this.studidService.buildClientRedirectUrl(
      targetPlatform,
      payload.verificationId,
      payload.verificationStatus,
    );

    res.redirect(HttpStatus.FOUND, clientTarget);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  @HttpCode(HttpStatus.OK)
  async getStatus(
    @Req() req: Request,
    @Query() rawQuery: unknown,
  ): Promise<StudidStatusResponse> {
    const principal = getAuthenticatedPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    const parsedQuery = StudidStatusQuerySchema.safeParse(rawQuery ?? {});
    if (!parsedQuery.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid verificationId query parameter.',
        formatZodFieldErrors(parsedQuery.error),
      );
    }

    return this.studidService.getStatus(
      principal.userId,
      parsedQuery.data.verificationId,
    );
  }
}
