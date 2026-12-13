import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiEnvironment } from '@erasmus/config';
import {
  AdminBanUserRequestSchema,
  AdminCreateFlagRequestSchema,
  AdminLoginRequestSchema,
  AdminLogoutResponseSchema,
  AdminReportsQuerySchema,
  AdminUpdateReportRequestSchema,
  AdminUpdateRuntimeSettingsRequestSchema,
  AdminUpdateSosStatusRequestSchema,
  UuidSchema,
  type AdminAnalyticsOverviewResponse,
  type AdminAuditLogsResponse,
  type AdminBannedUsersResponse,
  type AdminBanUserResponse,
  type AdminFlagResponse,
  type AdminLogoutResponse,
  type AdminReportsListResponse,
  type AdminRevealSosContactsResponse,
  type AdminRuntimeSettingsResponse,
  type AdminSessionResponse,
  type AdminSosAlertsListResponse,
  type AdminUnbanUserResponse,
  type AdminUpdateReportResponse,
  type AdminUpdateSosStatusResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import { API_CONFIG_TOKEN } from '../../db/rds-pool.js';
import { RuntimeSettingsService } from '../../onboarding/runtime-settings.service.js';
import {
  ADMIN_SESSION_COOKIE_NAME,
  AdminAuthGuard,
  getAuthenticatedAdminPrincipal,
} from './admin-auth.guard.js';
import { AdminService } from './admin.service.js';

function resolveCookieSecure(req: Request, config: ApiEnvironment): boolean {
  if (config.ADMIN_COOKIE_SECURE !== undefined) {
    return config.ADMIN_COOKIE_SECURE;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.startsWith('https')) {
    return true;
  }
  return process.env.NODE_ENV === 'production';
}

function parseUuidOrThrow(raw: string, fieldName: string): string {
  const parsed = UuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppHttpException(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_ERROR',
      `Invalid ${fieldName} parameter.`,
    );
  }
  return parsed.data;
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    @Inject(AdminService)
    private readonly adminService: AdminService,
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<AdminSessionResponse> {
    const validated = AdminLoginRequestSchema.parse(body);
    const result = await this.adminService.loginAdmin(validated);

    res.cookie(ADMIN_SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: resolveCookieSecure(req, this.config),
      sameSite: 'strict',
      path: '/api/v1/admin',
      maxAge: result.expiresInSeconds * 1000,
    });

    return result.session;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): AdminLogoutResponse {
    res.clearCookie(ADMIN_SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: resolveCookieSecure(req, this.config),
      sameSite: 'strict',
      path: '/api/v1/admin',
    });

    return AdminLogoutResponseSchema.parse({ loggedOut: true });
  }

  @Get('me')
  @UseGuards(AdminAuthGuard)
  @HttpCode(HttpStatus.OK)
  async getMe(@Req() req: Request): Promise<AdminSessionResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    return this.adminService.getAdminSession(principal.adminId);
  }
}

@Controller('admin/moderation')
@UseGuards(AdminAuthGuard)
export class AdminModerationController {
  constructor(
    @Inject(AdminService)
    private readonly adminService: AdminService,
  ) {}

  @Get('reports')
  @HttpCode(HttpStatus.OK)
  async listReports(
    @Query() rawQuery: unknown,
  ): Promise<AdminReportsListResponse> {
    const query = AdminReportsQuerySchema.parse(rawQuery ?? {});
    return this.adminService.listReports(query);
  }

  @Patch('reports/:id')
  @HttpCode(HttpStatus.OK)
  async updateReport(
    @Req() req: Request,
    @Param('id') rawReportId: string,
    @Body() body: unknown,
  ): Promise<AdminUpdateReportResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const reportId = parseUuidOrThrow(rawReportId, 'reportId');
    const validated = AdminUpdateReportRequestSchema.parse(body);
    return this.adminService.updateReport(
      principal.adminId,
      reportId,
      validated,
    );
  }

  @Post('users/:userId/flag')
  @HttpCode(HttpStatus.CREATED)
  async flagUser(
    @Req() req: Request,
    @Param('userId') rawUserId: string,
    @Body() body: unknown,
  ): Promise<AdminFlagResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const userId = parseUuidOrThrow(rawUserId, 'userId');
    const validated = AdminCreateFlagRequestSchema.parse(body);
    return this.adminService.flagUser(principal.adminId, userId, validated);
  }

  @Post('users/:userId/ban')
  @HttpCode(HttpStatus.CREATED)
  async banUser(
    @Req() req: Request,
    @Param('userId') rawUserId: string,
    @Body() body: unknown,
  ): Promise<AdminBanUserResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const userId = parseUuidOrThrow(rawUserId, 'userId');
    const validated = AdminBanUserRequestSchema.parse(body);
    return this.adminService.banUser(principal.adminId, userId, validated);
  }

  @Delete('users/:userId/ban')
  @HttpCode(HttpStatus.OK)
  async unbanUser(
    @Req() req: Request,
    @Param('userId') rawUserId: string,
  ): Promise<AdminUnbanUserResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const userId = parseUuidOrThrow(rawUserId, 'userId');
    return this.adminService.unbanUser(principal.adminId, userId);
  }

  @Get('bans')
  @HttpCode(HttpStatus.OK)
  async listBans(
    @Query('q') search?: string,
  ): Promise<AdminBannedUsersResponse> {
    return this.adminService.listBannedUsers(
      typeof search === 'string' ? search : undefined,
    );
  }

  @Get('audit-logs')
  @HttpCode(HttpStatus.OK)
  async listAuditLogs(
    @Query('limit') rawLimit?: string,
  ): Promise<AdminAuditLogsResponse> {
    const parsedLimit = Number(rawLimit ?? 100);
    const safeLimit =
      Number.isFinite(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 250
        ? Math.floor(parsedLimit)
        : 100;
    return this.adminService.listAuditLogs(safeLimit);
  }
}

@Controller('admin/sos')
@UseGuards(AdminAuthGuard)
export class AdminSosController {
  constructor(
    @Inject(AdminService)
    private readonly adminService: AdminService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async listAlerts(): Promise<AdminSosAlertsListResponse> {
    return this.adminService.listSosAlerts();
  }

  @Post(':alertId/reveal-contacts')
  @HttpCode(HttpStatus.OK)
  async revealContacts(
    @Req() req: Request,
    @Param('alertId') rawAlertId: string,
  ): Promise<AdminRevealSosContactsResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const alertId = parseUuidOrThrow(rawAlertId, 'alertId');
    return this.adminService.revealSosEmergencyContacts(
      principal.adminId,
      alertId,
    );
  }

  @Patch(':alertId')
  @HttpCode(HttpStatus.OK)
  async updateAlert(
    @Req() req: Request,
    @Param('alertId') rawAlertId: string,
    @Body() body: unknown,
  ): Promise<AdminUpdateSosStatusResponse> {
    const principal = getAuthenticatedAdminPrincipal(req);
    if (principal === null) {
      throw new AppHttpException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Admin authentication required.',
      );
    }

    const alertId = parseUuidOrThrow(rawAlertId, 'alertId');
    const validated = AdminUpdateSosStatusRequestSchema.parse(body);
    return this.adminService.updateSosAlertStatus(
      principal.adminId,
      alertId,
      validated,
    );
  }
}

@Controller('admin/analytics')
@UseGuards(AdminAuthGuard)
export class AdminAnalyticsController {
  constructor(
    @Inject(AdminService)
    private readonly adminService: AdminService,
  ) {}

  @Get('overview')
  @HttpCode(HttpStatus.OK)
  async getOverview(): Promise<AdminAnalyticsOverviewResponse> {
    return this.adminService.getAnonymizedAnalyticsOverview();
  }
}

@Controller('admin/settings')
@UseGuards(AdminAuthGuard)
export class AdminSettingsController {
  constructor(
    @Inject(RuntimeSettingsService)
    private readonly runtimeSettings: RuntimeSettingsService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  getSettings(): AdminRuntimeSettingsResponse {
    return this.runtimeSettings.getSettings();
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  updateSettings(@Body() body: unknown): AdminRuntimeSettingsResponse {
    const validated = AdminUpdateRuntimeSettingsRequestSchema.parse(body);
    return this.runtimeSettings.setMasterTestLaEnabled(
      validated.masterTestLaEnabled,
    );
  }
}
