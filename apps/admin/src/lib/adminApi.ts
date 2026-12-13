import {
  AdminAnalyticsOverviewResponseSchema,
  AdminAuditLogsResponseSchema,
  AdminBannedUsersResponseSchema,
  AdminBanUserRequestSchema,
  AdminBanUserResponseSchema,
  AdminCreateFlagRequestSchema,
  AdminFlagResponseSchema,
  AdminLoginRequestSchema,
  AdminLogoutResponseSchema,
  AdminReportsListResponseSchema,
  AdminRevealSosContactsResponseSchema,
  AdminRuntimeSettingsResponseSchema,
  AdminSessionResponseSchema,
  AdminSosAlertsListResponseSchema,
  AdminUnbanUserResponseSchema,
  AdminUpdateReportRequestSchema,
  AdminUpdateReportResponseSchema,
  AdminUpdateRuntimeSettingsRequestSchema,
  AdminUpdateSosStatusRequestSchema,
  AdminUpdateSosStatusResponseSchema,
  ApiErrorSchema,
  type AdminAnalyticsOverviewResponse,
  type AdminAuditLogsResponse,
  type AdminBannedUsersResponse,
  type AdminBanUserInput,
  type AdminBanUserResponse,
  type AdminCreateFlagInput,
  type AdminFlagResponse,
  type AdminLoginRequest,
  type AdminLogoutResponse,
  type AdminReportCategory,
  type AdminReportsListResponse,
  type AdminReportStatus,
  type AdminRevealSosContactsResponse,
  type AdminRuntimeSettingsResponse,
  type AdminSessionResponse,
  type AdminSosAlertsListResponse,
  type AdminUnbanUserResponse,
  type AdminUpdateReportInput,
  type AdminUpdateReportResponse,
  type AdminUpdateRuntimeSettingsRequest,
  type AdminUpdateSosStatusInput,
  type AdminUpdateSosStatusResponse,
} from '@erasmus/shared';

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

function formatHostForUrl(host: string): string {
  const trimmed = host.trim();
  if (trimmed.includes(':') && !trimmed.startsWith('[')) {
    return `[${trimmed}]`;
  }
  return trimmed;
}

function resolveAdminApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    process.env.VITE_API_BASE_URL?.trim();
  if (configured && configured.length > 0) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${formatHostForUrl(window.location.hostname)}:3000`;
  }
  return 'http://localhost:3000';
}

async function readJsonSafely(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return null;
  }
}

interface SafeParseSchema<T> {
  safeParse(
    data: unknown,
  ): { readonly success: true; readonly data: T } | { readonly success: false };
}

async function adminRequest<T>(options: {
  readonly path: string;
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly responseSchema: SafeParseSchema<T>;
}): Promise<T> {
  const baseUrl = resolveAdminApiBaseUrl();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${options.path}`, {
      method: options.method,
      headers,
      credentials: 'include',
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
  } catch {
    throw new AdminApiError(
      0,
      'INTERNAL_ERROR',
      'Could not reach the API server. Verify it is running and try again.',
    );
  }

  const rawBody = await readJsonSafely(response);

  if (!response.ok) {
    const parsedErr = ApiErrorSchema.safeParse(rawBody);
    if (parsedErr.success) {
      throw new AdminApiError(
        response.status,
        parsedErr.data.code,
        parsedErr.data.message,
      );
    }
    throw new AdminApiError(
      response.status,
      response.status === 401
        ? 'UNAUTHORIZED'
        : response.status === 403
          ? 'FORBIDDEN'
          : 'INTERNAL_ERROR',
      'Request failed. Please try again.',
    );
  }

  const parsed = options.responseSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AdminApiError(
      502,
      'INTERNAL_ERROR',
      'Received an unexpected response format from the server.',
    );
  }

  return parsed.data;
}

export const adminApi = {
  login(input: AdminLoginRequest): Promise<AdminSessionResponse> {
    const validated = AdminLoginRequestSchema.parse(input);
    return adminRequest({
      path: '/api/v1/admin/auth/login',
      method: 'POST',
      body: validated,
      responseSchema: AdminSessionResponseSchema,
    });
  },

  logout(): Promise<AdminLogoutResponse> {
    return adminRequest({
      path: '/api/v1/admin/auth/logout',
      method: 'POST',
      responseSchema: AdminLogoutResponseSchema,
    });
  },

  getSession(): Promise<AdminSessionResponse> {
    return adminRequest({
      path: '/api/v1/admin/auth/me',
      method: 'GET',
      responseSchema: AdminSessionResponseSchema,
    });
  },

  listReports(params: {
    readonly status?: AdminReportStatus;
    readonly category?: AdminReportCategory;
    readonly page?: number;
    readonly limit?: number;
  }): Promise<AdminReportsListResponse> {
    const search = new URLSearchParams();
    if (params.status) search.set('status', params.status);
    if (params.category) search.set('category', params.category);
    search.set('page', String(params.page ?? 1));
    search.set('limit', String(params.limit ?? 25));

    return adminRequest({
      path: `/api/v1/admin/moderation/reports?${search.toString()}`,
      method: 'GET',
      responseSchema: AdminReportsListResponseSchema,
    });
  },

  updateReport(
    reportId: string,
    input: AdminUpdateReportInput,
  ): Promise<AdminUpdateReportResponse> {
    const validated = AdminUpdateReportRequestSchema.parse(input);
    return adminRequest({
      path: `/api/v1/admin/moderation/reports/${encodeURIComponent(reportId)}`,
      method: 'PATCH',
      body: validated,
      responseSchema: AdminUpdateReportResponseSchema,
    });
  },

  flagUser(
    userId: string,
    input: AdminCreateFlagInput,
  ): Promise<AdminFlagResponse> {
    const validated = AdminCreateFlagRequestSchema.parse(input);
    return adminRequest({
      path: `/api/v1/admin/moderation/users/${encodeURIComponent(userId)}/flag`,
      method: 'POST',
      body: validated,
      responseSchema: AdminFlagResponseSchema,
    });
  },

  banUser(
    userId: string,
    input: AdminBanUserInput,
  ): Promise<AdminBanUserResponse> {
    const validated = AdminBanUserRequestSchema.parse(input);
    return adminRequest({
      path: `/api/v1/admin/moderation/users/${encodeURIComponent(userId)}/ban`,
      method: 'POST',
      body: validated,
      responseSchema: AdminBanUserResponseSchema,
    });
  },

  unbanUser(userId: string): Promise<AdminUnbanUserResponse> {
    return adminRequest({
      path: `/api/v1/admin/moderation/users/${encodeURIComponent(userId)}/ban`,
      method: 'DELETE',
      responseSchema: AdminUnbanUserResponseSchema,
    });
  },

  listBannedUsers(query?: string): Promise<AdminBannedUsersResponse> {
    const qs = query && query.trim().length > 0 ? `?q=${encodeURIComponent(query.trim())}` : '';
    return adminRequest({
      path: `/api/v1/admin/moderation/bans${qs}`,
      method: 'GET',
      responseSchema: AdminBannedUsersResponseSchema,
    });
  },

  listAuditLogs(limit = 100): Promise<AdminAuditLogsResponse> {
    return adminRequest({
      path: `/api/v1/admin/moderation/audit-logs?limit=${limit}`,
      method: 'GET',
      responseSchema: AdminAuditLogsResponseSchema,
    });
  },

  listSosAlerts(): Promise<AdminSosAlertsListResponse> {
    return adminRequest({
      path: '/api/v1/admin/sos',
      method: 'GET',
      responseSchema: AdminSosAlertsListResponseSchema,
    });
  },

  revealSosContacts(alertId: string): Promise<AdminRevealSosContactsResponse> {
    return adminRequest({
      path: `/api/v1/admin/sos/${encodeURIComponent(alertId)}/reveal-contacts`,
      method: 'POST',
      responseSchema: AdminRevealSosContactsResponseSchema,
    });
  },

  updateSosStatus(
    alertId: string,
    input: AdminUpdateSosStatusInput,
  ): Promise<AdminUpdateSosStatusResponse> {
    const validated = AdminUpdateSosStatusRequestSchema.parse(input);
    return adminRequest({
      path: `/api/v1/admin/sos/${encodeURIComponent(alertId)}`,
      method: 'PATCH',
      body: validated,
      responseSchema: AdminUpdateSosStatusResponseSchema,
    });
  },

  getAnalyticsOverview(): Promise<AdminAnalyticsOverviewResponse> {
    return adminRequest({
      path: '/api/v1/admin/analytics/overview',
      method: 'GET',
      responseSchema: AdminAnalyticsOverviewResponseSchema,
    });
  },

  getSettings(): Promise<AdminRuntimeSettingsResponse> {
    return adminRequest({
      path: '/api/v1/admin/settings',
      method: 'GET',
      responseSchema: AdminRuntimeSettingsResponseSchema,
    });
  },

  updateSettings(
    input: AdminUpdateRuntimeSettingsRequest,
  ): Promise<AdminRuntimeSettingsResponse> {
    const validated = AdminUpdateRuntimeSettingsRequestSchema.parse(input);
    return adminRequest({
      path: '/api/v1/admin/settings',
      method: 'PATCH',
      body: validated,
      responseSchema: AdminRuntimeSettingsResponseSchema,
    });
  },
};
